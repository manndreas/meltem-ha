"""Tests for frontend WebSocket commands, schemas, push subscriptions, and admin gating."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import probatio as vol
import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.frontend import (
    async_notify_frontend_update,
    build_climate_history_meta_response,
    build_filter_maintenance_response,
    build_system_health_response,
    build_unit_settings_response,
    subscriptions,
)
from custom_components.meltem_ventilation.frontend.const import (
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.subscriptions import (
    FRONTEND_TOPIC_CONFIG,
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_ROOM,
    subscribe_widget_payload,
)
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import ReadHealth, RoomConfig, RoomState

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    ws_call,
    ws_subscribe,
)
from .common import FakeCoordinatorClient, with_fresh_read_groups


async def _flush_coalesced() -> None:
    """Drain zero-delay `call_later(0, ...)` callbacks deterministically."""
    await asyncio.sleep(0)
    await asyncio.sleep(0)


class TestSubscriptions:
    @pytest.fixture(autouse=True)
    def _zero_coalesce_delay(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)

    async def test_subscription_deduplicates_semantic_updates(self, hass: HomeAssistant) -> None:
        conn = FakeWsConnection()
        tick = {"count": 0, "flow": 30}

        def _build() -> dict[str, Any]:
            tick["count"] += 1
            return {
                "entry_id": "e1",
                "unit_key": "slave_2",
                "server_now_utc": f"2026-12-22T20:00:0{tick['count']}+00:00",
                "supply_level": tick["flow"],
            }

        subscribe_widget_payload(
            hass,
            conn,  # type: ignore[arg-type]
            1,
            build_payload=_build,
            topics=frozenset({FRONTEND_TOPIC_ROOM}),
        )
        assert conn.results == [(1, None)]
        assert len(conn.events) == 1
        assert conn.events[0][1]["supply_level"] == 30

        # Non-matching topic / entry / room are ignored.
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_DIAGNOSTICS)
        async_notify_frontend_update(hass, entry_id="other", topic=FRONTEND_TOPIC_ROOM)
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_9", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(conn.events) == 1

        # Matching signal with only volatile server_now_utc changed pushes nothing.
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(conn.events) == 1

        # Semantic change pushes updated payload.
        tick["flow"] = 50
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_CONFIG)
        await _flush_coalesced()
        assert len(conn.events) == 2
        assert conn.events[1][1]["supply_level"] == 50

        # Unsubscribe cancels pending flushes cleanly and is idempotent.
        tick["flow"] = 70
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        conn.subscriptions[1]()
        conn.subscriptions[1]()
        await _flush_coalesced()
        assert len(conn.events) == 2

    async def test_subscription_tolerates_builder_and_send_errors(
        self, hass: HomeAssistant
    ) -> None:
        calls = 0

        def _flaky_build() -> dict[str, Any]:
            nonlocal calls
            calls += 1
            if calls == 2:
                raise RuntimeError("boom")
            return {"entry_id": "e1", "value": calls}

        conn = FakeWsConnection()
        subscribe_widget_payload(hass, conn, 1, build_payload=_flaky_build)  # type: ignore[arg-type]
        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert len(conn.events) == 1

        # Send failure on push does not crash loop.
        conn._fail_send = True
        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert len(conn.events) == 1
        conn.subscriptions[1]()

    @pytest.mark.parametrize(
        ("sub_cmd", "params", "state_update"),
        [
            pytest.param(
                WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
                {},
                {"days_until_filter_change": 50},
                id="filter-maintenance",
            ),
            pytest.param(
                WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
                {"scope": "house"},
                {"supply_air_flow": 60, "extract_air_flow": 60},
                id="climate-history",
            ),
            pytest.param(
                WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
                {},
                {"co2_extract_air": 920},
                id="climate-matrix",
            ),
        ],
    )
    async def test_room_topic_subscriptions_ignore_diagnostics_signals(
        self,
        hass: HomeAssistant,
        sub_cmd: str,
        params: dict[str, Any],
        state_update: dict[str, Any],
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                co2_extract_air=840,
                days_until_filter_change=120,
            ),
            "flow",
            "air_quality",
            "filter",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        conn, unsub = ws_subscribe(hass, sub_cmd, **params)
        assert len(conn.events) == 1

        coord.data["slave_2"] = replace(state, **state_update)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_DIAGNOSTICS
        )
        await _flush_coalesced()
        assert len(conn.events) == 1

        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(conn.events) == 2
        unsub()
        unsub()


class TestWsCommandsAndSchemas:
    async def test_all_ws_commands_registered_and_removed_commands_absent(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        for cmd in (
            WS_TYPE_DASHBOARD_CONFIG,
            WS_TYPE_HOUSE_OVERVIEW,
            WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
            WS_TYPE_ROOM_OVERVIEW,
            WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
            WS_TYPE_CROSS_VENTILATION,
            WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
            WS_TYPE_CLIMATE_HISTORY_META,
            WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
            WS_TYPE_CLIMATE_MATRIX,
            WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
            WS_TYPE_UNIT_SETTINGS,
            WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
            WS_TYPE_FILTER_MAINTENANCE,
            WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
            WS_TYPE_SYSTEM_HEALTH,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
        ):
            assert cmd in ws_handlers
        assert "meltem_ventilation/maintenance_overview" not in ws_handlers
        assert "meltem_ventilation/subscribe_maintenance_overview" not in ws_handlers

    @pytest.mark.parametrize(
        "cmd",
        [
            WS_TYPE_HOUSE_OVERVIEW,
            WS_TYPE_ROOM_OVERVIEW,
            WS_TYPE_CROSS_VENTILATION,
            WS_TYPE_CLIMATE_MATRIX,
            WS_TYPE_FILTER_MAINTENANCE,
            WS_TYPE_SYSTEM_HEALTH,
        ],
    )
    async def test_ws_schemas_validate_standard_commands(
        self, hass: HomeAssistant, cmd: str
    ) -> None:
        register_ws_commands(hass)
        schema = hass.data["websocket_api"][cmd][1]
        validated = schema({"id": 1, "type": cmd, "language": "de"})
        assert validated["type"] == cmd

    async def test_climate_history_meta_schema_validates_scope(self, hass: HomeAssistant) -> None:
        register_ws_commands(hass)
        meta_schema = hass.data["websocket_api"][WS_TYPE_CLIMATE_HISTORY_META][1]
        assert (
            meta_schema({"id": 2, "type": WS_TYPE_CLIMATE_HISTORY_META, "scope": "house"})["scope"]
            == "house"
        )
        with pytest.raises(vol.Invalid):
            meta_schema({"id": 3, "type": WS_TYPE_CLIMATE_HISTORY_META, "scope": "invalid"})

    async def test_dashboard_config_ws_command_dispatches_full_view_and_section(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(hass, rooms=[living], states={"slave_2": RoomState()})

        full = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=1)
        view = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=2, view="room")
        section = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=3, section="house")
        assert "views" in full
        assert "sections" in view
        assert "cards" in section

    @pytest.mark.parametrize(
        ("cmd", "sub_cmd", "params", "expected_key", "expected_val"),
        [
            (
                WS_TYPE_HOUSE_OVERVIEW,
                WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
                {"language": "de"},
                "language",
                "de",
            ),
            (
                WS_TYPE_ROOM_OVERVIEW,
                WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
                {"unit": "slave_2"},
                "unit_key",
                "slave_2",
            ),
            (
                WS_TYPE_CROSS_VENTILATION,
                WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
                {"language": "de"},
                "found",
                True,
            ),
            (
                WS_TYPE_CLIMATE_HISTORY_META,
                WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
                {"scope": "room", "unit": "slave_2"},
                "unit_key",
                "slave_2",
            ),
            (
                WS_TYPE_CLIMATE_MATRIX,
                WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
                {"language": "en"},
                "found",
                True,
            ),
            (
                WS_TYPE_UNIT_SETTINGS,
                WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
                {"unit": "slave_2"},
                "unit_key",
                "slave_2",
            ),
            (WS_TYPE_FILTER_MAINTENANCE, WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE, {}, "found", True),
            (WS_TYPE_SYSTEM_HEALTH, WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH, {}, "found", True),
        ],
    )
    async def test_one_shot_and_subscribe_commands_cover_all_widgets(
        self,
        hass: HomeAssistant,
        cmd: str,
        sub_cmd: str,
        params: dict[str, Any],
        expected_key: str,
        expected_val: Any,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        result = ws_call(hass, cmd, **params)
        assert result[expected_key] == expected_val

        conn, unsub = ws_subscribe(hass, sub_cmd, msg_id=10, **params)
        assert conn.events[-1][1][expected_key] == expected_val
        unsub()

    async def test_multi_gateway_ws_commands_resolve_second_gateway(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.frontend.widgets import resolve_unit_entity_ids

        gw1_room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        gw2_room = RoomConfig(key="gw2_office", name="Office", profile="ii_fc", slave=2)
        attach_loaded_entry(
            hass,
            rooms=[gw1_room],
            states={"slave_2": RoomState()},
            entry_id="ws-gw-1",
            port="/dev/serial/by-id/usb-ws-gw1",
        )
        entry2, _coord2 = attach_loaded_entry(
            hass,
            rooms=[gw2_room],
            states={"gw2_office": RoomState()},
            entry_id="ws-gw-2",
            port="/dev/serial/by-id/usb-ws-gw2",
        )
        gw2_ent = resolve_unit_entity_ids(hass, entry2.entry_id, "gw2_office")["supply_level"]

        assert (
            ws_call(hass, WS_TYPE_ROOM_OVERVIEW, entity_id=gw2_ent)["entry_id"] == entry2.entry_id
        )
        assert (
            ws_call(hass, WS_TYPE_UNIT_SETTINGS, unit="gw2_office")["entry_id"] == entry2.entry_id
        )
        assert (
            ws_call(hass, WS_TYPE_CLIMATE_HISTORY_META, scope="room", entity_id=gw2_ent)["entry_id"]
            == entry2.entry_id
        )
        assert (
            ws_call(hass, WS_TYPE_HOUSE_OVERVIEW, entry_id=entry2.entry_id)["entry_id"]
            == entry2.entry_id
        )
        assert (
            ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, view="room", unit="gw2_office")["title"]
            == "Office"
        )

        conn, unsub = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, msg_id=20, entity_id=gw2_ent
        )
        assert conn.events[-1][1]["entry_id"] == entry2.entry_id
        assert conn.events[-1][1]["unit_key"] == "gw2_office"
        unsub()


class TestWsAdminGatingAndZeroModbus:
    @pytest.mark.parametrize(
        ("ws_cmd", "sub_cmd", "extra"),
        [
            (WS_TYPE_HOUSE_OVERVIEW, WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, {}),
            (WS_TYPE_ROOM_OVERVIEW, WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, {"unit": "slave_2"}),
            (WS_TYPE_CROSS_VENTILATION, WS_TYPE_SUBSCRIBE_CROSS_VENTILATION, {}),
        ],
    )
    async def test_non_admin_and_missing_user_fail_closed_for_write_details(
        self,
        hass: HomeAssistant,
        ws_cmd: str,
        sub_cmd: str,
        extra: dict[str, Any],
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (45, 45), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "airflow_levels",
            "failed",
            error="Modbus timeout on /dev/serial/by-id/usb-meltem slave 2",
        )

        non_admin_conn = FakeWsConnection(is_admin=False)
        no_user_conn = FakeWsConnection(is_admin=False)
        no_user_conn.user = None
        admin_conn = FakeWsConnection(is_admin=True)

        non_admin_res = ws_call(hass, ws_cmd, conn=non_admin_conn, **extra)
        no_user_res = ws_call(hass, ws_cmd, conn=no_user_conn, **extra)
        admin_res = ws_call(hass, ws_cmd, conn=admin_conn, **extra)

        def _extract_unit(payload: dict[str, Any]) -> dict[str, Any]:
            if ws_cmd == WS_TYPE_ROOM_OVERVIEW:
                return payload
            unit: dict[str, Any] = next(u for u in payload["units"] if u["key"] == "slave_2")
            return unit

        assert _extract_unit(non_admin_res)["write_status"] == "failed"
        assert _extract_unit(non_admin_res)["write_status_detail"] is None
        assert _extract_unit(no_user_res)["write_status_detail"] is None
        admin_detail = _extract_unit(admin_res)["write_status_detail"]
        assert admin_detail is not None
        assert "/dev/serial/by-id/usb-meltem" not in admin_detail

        # Push subscriptions preserve per-connection is_admin gating.
        sub_conn, unsub = ws_subscribe(hass, sub_cmd, conn=non_admin_conn, msg_id=100, **extra)
        assert _extract_unit(sub_conn.events[-1][1])["write_status_detail"] is None
        unsub()

    async def test_non_admin_and_missing_user_fail_closed_for_system_health_and_unit_settings(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                operation_mode="manual",
                error_status=True,
                humidity_starting_point=55,
                co2_starting_point=750,
                humidity_extract_air=52,
                co2_extract_air=820,
            ),
            "flow",
            "flow_control",
            "status",
            "air_quality",
            "control_settings",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        living_dev = dr.async_get(hass).async_get_device_by_identifier(
            (DOMAIN, "slave_2"), entry.entry_id
        )
        assert living_dev is not None
        register_gateway_entities(hass, entry, [("button", "gateway_reset_diagnostics")])
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "humidity_extract_air"),
                ("sensor", "co2_extract_air"),
                ("number", "humidity_starting_point"),
                ("number", "co2_starting_point"),
            ],
        )
        coord._last_job_error = MeltemModbusError("port /dev/serial/by-id/usb-meltem failed")
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:humidity_starting_point", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:humidity_starting_point", "mismatch", actual_value=55
        )
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:co2_starting_point", 800, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "control_setting:co2_starting_point",
            "failed",
            error="raw bus failure on /dev/serial/by-id/usb-meltem",
        )

        # user=None fails closed for unit_settings (hides device_url & raw failed error, keeps safe mismatch).
        anon_conn = FakeWsConnection()
        anon_conn.user = None
        us_anon = ws_call(
            hass, WS_TYPE_UNIT_SETTINGS, conn=anon_conn, unit="slave_2", language="en"
        )
        assert us_anon["device_url"] is None
        hum_f = next(
            f for f in us_anon["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        co2_f = next(f for f in us_anon["co2_settings"] if f["key"] == "co2_starting_point")
        assert hum_f["write_status"] == "mismatch"
        assert hum_f["write_status_detail"] == "Expected 60%, unit reported 55%."
        assert co2_f["write_status"] == "failed"
        assert co2_f["write_status_detail"] is None
        assert {
            "connectivity",
            "operation_mode",
            "humidity_extract_air",
            "co2_extract_air",
        } <= set(us_anon["entities"])

        # user missing is_admin attribute and explicit is_admin=False both fail closed for system_health.
        no_attr_conn = FakeWsConnection()
        no_attr_conn.user = SimpleNamespace()
        for conn in (no_attr_conn, FakeWsConnection(is_admin=False)):
            health = ws_call(hass, WS_TYPE_SYSTEM_HEALTH, conn=conn, language="de")
            assert health["integration_url"] is None
            assert health["repairs_url"] is None
            assert health["gateway"]["device_url"] is None
            assert health["gateway"]["last_job_error"] is None
            assert all(u["device_url"] is None for u in health["units"])
            assert health["cumulative"]["reset_button_entity_id"] is None
            assert "gateway_reset_diagnostics" not in health["cumulative"]["entities"]
            assert health["cumulative"]["any_enabled"] is False

        # Admin connection receives URLs, reset button, redacted errors, and error_status.
        us_admin = ws_call(
            hass, WS_TYPE_UNIT_SETTINGS, is_admin=True, unit="slave_2", language="de"
        )
        assert us_admin["device_url"] == f"/config/devices/device/{living_dev.id}"
        hum_de = next(
            f for f in us_admin["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        co2_de = next(f for f in us_admin["co2_settings"] if f["key"] == "co2_starting_point")
        assert hum_de["write_status_detail"] == "Erwartet: 60\u00a0%, Gerät meldet: 55\u00a0%."
        assert co2_de["write_status_detail"] is not None

        health_admin = ws_call(hass, WS_TYPE_SYSTEM_HEALTH, is_admin=True, language="en")
        assert health_admin["cumulative"]["reset_button_entity_id"] is not None
        assert health_admin["cumulative"]["any_enabled"] is True
        living_health = next(u for u in health_admin["units"] if u["key"] == "slave_2")
        bath_health = next(u for u in health_admin["units"] if u["key"] == "slave_3")
        assert living_health["error_status"] is True
        assert "error_status" in living_health["entities"]
        assert bath_health["error_status"] is None

    async def test_all_widget_builders_perform_zero_modbus_io(self, hass: HomeAssistant) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ws_call(hass, WS_TYPE_HOUSE_OVERVIEW)
        ws_call(hass, WS_TYPE_ROOM_OVERVIEW, unit="slave_2")
        ws_call(hass, WS_TYPE_CROSS_VENTILATION)
        ws_call(hass, WS_TYPE_CLIMATE_MATRIX)
        build_climate_history_meta_response(hass, scope="house")
        build_unit_settings_response(hass, unit="slave_2")
        build_filter_maintenance_response(hass)
        build_system_health_response(hass)

        client = coord.client
        assert isinstance(client, FakeCoordinatorClient)
        assert client.read_calls == []
        assert client.uptime_calls == 0
        assert client.node_count_calls == 0
        assert client.rf_statistics_calls == 0
        assert client.external_input_calls == []
        assert client.write_level_calls == []
        assert client.write_unbalanced_calls == []
        assert client.write_operating_mode_calls == []
