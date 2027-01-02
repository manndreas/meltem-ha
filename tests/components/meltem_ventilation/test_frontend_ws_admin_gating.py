"""Tests for frontend WebSocket admin gating, zero-Modbus reads, and filter/quota actions."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest
from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONF_PORT,
    DOMAIN,
    WriteStatus,
)
from custom_components.meltem_ventilation.filter_maintenance import FilterMaintenanceStore
from custom_components.meltem_ventilation.frontend import (
    async_notify_frontend_update,
    subscriptions,
)
from custom_components.meltem_ventilation.frontend.const import (
    WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.subscriptions import (
    FRONTEND_TOPIC_DIAGNOSTICS,
)
from custom_components.meltem_ventilation.frontend.ws_api import (
    register_ws_commands,
)
from custom_components.meltem_ventilation.identifiers import room_identifier
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
)

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    ws_call,
    ws_subscribe,
)
from ._frontend_ws_helpers import (
    _assert_no_subscription_leaks,
    _flush_coalesced,
    _stop_listener_count,
)
from .common import FakeCoordinatorClient, with_fresh_read_groups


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
        stop_listeners_before = _stop_listener_count(hass)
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
            WriteStatus.FAILED,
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

        # Push subscriptions preserve per-connection is_admin gating in both directions.
        non_admin_sub_conn, unsub_non_admin = ws_subscribe(
            hass, sub_cmd, conn=non_admin_conn, msg_id=100, **extra
        )
        admin_sub_conn, unsub_admin = ws_subscribe(
            hass, sub_cmd, conn=admin_conn, msg_id=101, **extra
        )
        assert _extract_unit(non_admin_sub_conn.events[-1][1])["write_status_detail"] is None
        admin_sub_detail = _extract_unit(admin_sub_conn.events[-1][1])["write_status_detail"]
        assert admin_sub_detail == admin_detail
        unsub_non_admin()
        unsub_admin()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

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
            room_identifier("slave_2"), entry.entry_id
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
            "slave_2",
            "control_setting:humidity_starting_point",
            WriteStatus.MISMATCH,
            actual_value=55,
        )
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:co2_starting_point", 800, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "control_setting:co2_starting_point",
            WriteStatus.FAILED,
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

        # user missing is_admin attribute, non-bool truthy is_admin (str/int), and explicit
        # is_admin=False all fail closed for system_health.
        no_attr_conn = FakeWsConnection()
        no_attr_conn.user = SimpleNamespace()
        str_truthy_conn = FakeWsConnection()
        str_truthy_conn.user = SimpleNamespace(is_admin="false")
        int_truthy_conn = FakeWsConnection()
        int_truthy_conn.user = SimpleNamespace(is_admin=1)
        for conn in (
            no_attr_conn,
            str_truthy_conn,
            int_truthy_conn,
            FakeWsConnection(is_admin=False),
        ):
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
        assert "/dev/serial/by-id/usb-meltem" not in co2_de["write_status_detail"]

        health_admin = ws_call(hass, WS_TYPE_SYSTEM_HEALTH, is_admin=True, language="en")
        assert health_admin["integration_url"] == f"/config/integrations/integration/{DOMAIN}"
        assert health_admin["repairs_url"] == "/config/repairs"
        assert (
            health_admin["gateway"]["device_url"]
            == f"/config/devices/device/{coord.gateway_device_id}"
        )
        assert health_admin["gateway"]["last_job_error"] is not None
        assert "/dev/serial/by-id/usb-meltem" not in health_admin["gateway"]["last_job_error"]
        assert health_admin["cumulative"]["reset_button_entity_id"] is not None
        assert health_admin["cumulative"]["any_enabled"] is True
        living_health = next(u for u in health_admin["units"] if u["key"] == "slave_2")
        bath_health = next(u for u in health_admin["units"] if u["key"] == "slave_3")
        assert living_health["device_url"] == f"/config/devices/device/{living_dev.id}"
        assert living_health["error_status"] is True
        assert "error_status" in living_health["entities"]
        assert bath_health["error_status"] is None

    async def test_subscription_rechecks_admin_permissions_on_live_push(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_gateway_entities(hass, entry, [("button", "gateway_reset_diagnostics")])
        coord._last_job_error = MeltemModbusError("port /dev/serial/by-id/usb-meltem failed")

        conn = FakeWsConnection(is_admin=True)
        _, unsub = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH, conn=conn, msg_id=1)
        initial = conn.events[-1][1]
        assert initial["integration_url"] is not None
        assert initial["repairs_url"] is not None
        assert initial["gateway"]["device_url"] is not None
        assert initial["gateway"]["last_job_error"] is not None
        assert "/dev/serial/by-id/usb-meltem" not in initial["gateway"]["last_job_error"]
        assert initial["cumulative"]["reset_button_entity_id"] is not None

        # Simulate Home Assistant revoking admin rights on an active connection.
        conn.user.is_admin = False
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, topic=FRONTEND_TOPIC_DIAGNOSTICS
        )
        await _flush_coalesced()

        assert len(conn.events) == 2
        revoked = conn.events[-1][1]
        assert revoked["integration_url"] is None
        assert revoked["repairs_url"] is None
        assert revoked["gateway"]["device_url"] is None
        assert revoked["gateway"]["last_job_error"] is None
        assert revoked["cumulative"]["reset_button_entity_id"] is None
        unsub()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_all_widget_builders_perform_zero_modbus_io(self, hass: HomeAssistant) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ws_call(hass, WS_TYPE_DASHBOARD_CONFIG)
        ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, view="room", unit="slave_2")
        ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, section="house")
        ws_call(hass, WS_TYPE_HOUSE_OVERVIEW)
        ws_call(hass, WS_TYPE_ROOM_OVERVIEW, unit="slave_2")
        ws_call(hass, WS_TYPE_CROSS_VENTILATION)
        ws_call(hass, WS_TYPE_CLIMATE_HISTORY_META, scope="house")
        ws_call(hass, WS_TYPE_CLIMATE_HISTORY_META, scope="room", unit="slave_2")
        ws_call(hass, WS_TYPE_CLIMATE_MATRIX)
        ws_call(hass, WS_TYPE_UNIT_SETTINGS, unit="slave_2")
        ws_call(hass, WS_TYPE_FILTER_MAINTENANCE)
        ws_call(hass, WS_TYPE_SYSTEM_HEALTH)
        await hass.async_block_till_done()

        client = coord.client
        assert isinstance(client, FakeCoordinatorClient)
        assert client.disconnect_calls == 0
        assert client.discover_calls == []
        assert client.probe_calls == []
        assert client.read_calls == []
        assert client.target_read_calls == []
        assert client.uptime_calls == 0
        assert client.gateway_mac_calls == 0
        assert client.utc_clock_calls == 0
        assert client.node_count_calls == 0
        assert client.rf_statistics_calls == 0
        assert client.external_input_calls == []
        assert client.write_level_calls == []
        assert client.write_unbalanced_calls == []
        assert client.write_operating_mode_calls == []
        assert client.write_preset_mode_calls == []
        assert client.clear_intensive_calls == []
        assert client.write_control_setting_calls == []
        assert client.write_external_input_calls == []

    async def test_filter_maintenance_ws_action_handlers(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        register_ws_commands(hass)
        ack_handler, ack_schema = hass.data[WS_DOMAIN][WS_TYPE_ACKNOWLEDGE_FILTER_CHECK]

        # 1. Unloaded integration returns not_loaded cleanly.
        admin_conn = FakeWsConnection(is_admin=True)
        ack_handler(
            hass,
            admin_conn,
            ack_schema({"id": 1, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors == [
            (1, "not_loaded", "Meltem integration is not loaded"),
        ]

        # 2. Loaded integration with a FilterMaintenanceStore.
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        living_state = with_fresh_read_groups(
            RoomState(days_until_filter_change=140, filter_change_due=False),
            "filter",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": living_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        coord.filter_maintenance = store

        # Non-admin raises Unauthorized without modifying store.
        user_conn = FakeWsConnection(is_admin=False)
        with pytest.raises(Unauthorized):
            ack_handler(
                hass,
                user_conn,
                ack_schema({"id": 3, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
            )

        # Invalid unit (unknown or whitespace-only) returns invalid_unit.
        for msg_id, bad_unit in ((5, "nonexistent"), (6, "   ")):
            ack_handler(
                hass,
                admin_conn,
                ack_schema(
                    {"id": msg_id, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": bad_unit}
                ),
            )
        await hass.async_block_till_done()
        assert admin_conn.errors[-2:] == [
            (5, "invalid_unit", "Meltem unit not found"),
            (6, "invalid_unit", "Meltem unit not found"),
        ]

        # Admin acknowledge succeeds and persists acknowledgement.
        ack_handler(
            hass,
            admin_conn,
            ack_schema({"id": 9, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "Living"}),
        )
        await hass.async_block_till_done()
        ack_res = admin_conn.results[-1]
        assert ack_res[0] == 9
        assert ack_res[1]["acknowledged"] is True
        assert ack_res[1]["unit_key"] == "slave_2"
        assert isinstance(ack_res[1]["acknowledged_at"], str) and ack_res[1]["acknowledged_at"]
        assert store.is_check_acknowledged("slave_2") is True

        # Closed store raises HomeAssistantError and maps cleanly to store_unavailable.
        store.close()
        ack_handler(
            hass,
            admin_conn,
            ack_schema({"id": 10, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors[-1] == (
            10,
            "store_unavailable",
            "Filter maintenance store is closed",
        )

        # Coordinator ServiceValidationError maps to invalid_input; HomeAssistantError to store_unavailable.
        async def _raise_validation(*_args: object, **_kwargs: object) -> object:
            raise ServiceValidationError("Bad unit")

        async def _raise_unavailable(*_args: object, **_kwargs: object) -> object:
            raise HomeAssistantError("Store unavailable")

        monkeypatch.setattr(coord, "async_acknowledge_filter_check", _raise_validation)
        ack_handler(
            hass,
            admin_conn,
            ack_schema({"id": 14, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors[-1] == (14, "invalid_input", "Bad unit")

        monkeypatch.setattr(coord, "async_acknowledge_filter_check", _raise_unavailable)
        ack_handler(
            hass,
            admin_conn,
            ack_schema({"id": 16, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors[-1] == (16, "store_unavailable", "Store unavailable")

    async def test_admin_ws_commands_and_subscription_quota_localize_errors(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
    ) -> None:
        from custom_components.meltem_ventilation.frontend import subscriptions, ws_api
        from custom_components.meltem_ventilation.frontend.const import (
            WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
        )

        register_ws_commands(hass)
        start_handler, start_schema = hass.data[WS_DOMAIN][WS_TYPE_START_SELF_TEST]
        cancel_handler, cancel_schema = hass.data[WS_DOMAIN][WS_TYPE_CANCEL_SELF_TEST]
        ack_handler, ack_schema = hass.data[WS_DOMAIN][WS_TYPE_ACKNOWLEDGE_FILTER_CHECK]
        sub_handler, sub_schema = hass.data[WS_DOMAIN][WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW]

        # 1. Defense-in-depth non-admin guards localize unauthorized errors in DE and EN.
        non_admin = FakeWsConnection(is_admin=False)
        raw_start = getattr(ws_api._ws_handle_start_self_test, "__wrapped__")
        raw_cancel = getattr(ws_api._ws_handle_cancel_self_test, "__wrapped__")
        raw_ack = getattr(ws_api._ws_handle_acknowledge_filter_check, "__wrapped__")
        raw_start(
            hass,
            non_admin,
            start_schema({"id": 1, "type": WS_TYPE_START_SELF_TEST, "language": "de"}),
        )
        raw_cancel(
            hass,
            non_admin,
            cancel_schema({"id": 2, "type": WS_TYPE_CANCEL_SELF_TEST, "language": "de"}),
        )
        raw_ack(
            hass,
            non_admin,
            ack_schema(
                {
                    "id": 3,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "language": "de",
                }
            ),
        )
        await hass.async_block_till_done()
        assert non_admin.errors == [
            (1, "unauthorized", "Nicht autorisiert"),
            (2, "unauthorized", "Nicht autorisiert"),
            (3, "unauthorized", "Nicht autorisiert"),
        ]

        # 2. Unloaded integration localizes not_loaded in German (via message language or hass.config.language).
        admin_conn = FakeWsConnection(is_admin=True)
        cancel_handler(
            hass,
            admin_conn,
            cancel_schema({"id": 30, "type": WS_TYPE_CANCEL_SELF_TEST, "language": "de"}),
        )
        assert admin_conn.results[-1] == (30, {"cancelled": False})
        start_handler(
            hass,
            admin_conn,
            start_schema({"id": 4, "type": WS_TYPE_START_SELF_TEST, "language": "de"}),
        )
        ack_handler(
            hass,
            admin_conn,
            ack_schema(
                {
                    "id": 5,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "language": "de",
                }
            ),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors == [
            (4, "not_loaded", "Die Meltem-Integration ist nicht geladen"),
            (5, "not_loaded", "Die Meltem-Integration ist nicht geladen"),
        ]

        # 3. Loaded integration localizes invalid_unit, translated keys, empty/default errors, and unexpected errors.
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        hass.config.language = "de"
        cancel_handler(
            hass,
            admin_conn,
            cancel_schema({"id": 6, "type": WS_TYPE_CANCEL_SELF_TEST, "language": "de"}),
        )
        assert admin_conn.results[-1] == (6, {"cancelled": False})

        start_handler(
            hass,
            admin_conn,
            start_schema(
                {
                    "id": 7,
                    "type": WS_TYPE_START_SELF_TEST,
                    "unit": "unknown",
                    "language": "de",
                }
            ),
        )
        ack_handler(
            hass,
            admin_conn,
            ack_schema(
                {
                    "id": 8,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "unknown",
                    "language": "de",
                }
            ),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors[-2:] == [
            (7, "invalid_unit", "Meltem-Gerät nicht gefunden"),
            (8, "invalid_unit", "Meltem-Gerät nicht gefunden"),
        ]

        def _raise_no_units(*_args: object, **_kwargs: object) -> list[str]:
            raise ServiceValidationError(
                "No valid units",
                translation_domain=DOMAIN,
                translation_key="no_valid_units",
            )

        def _raise_already_running(*_args: object, **_kwargs: object) -> list[str]:
            raise HomeAssistantError(
                "Already running",
                translation_domain=DOMAIN,
                translation_key="self_test_already_running",
            )

        def _raise_start_unexpected(*_args: object, **_kwargs: object) -> list[str]:
            raise RuntimeError("secret-modbus-stacktrace")

        monkeypatch.setattr(coord.self_test, "start_background", _raise_no_units)
        start_handler(
            hass,
            admin_conn,
            start_schema({"id": 9, "type": WS_TYPE_START_SELF_TEST, "language": "de"}),
        )
        monkeypatch.setattr(coord.self_test, "start_background", _raise_already_running)
        start_handler(
            hass,
            admin_conn,
            start_schema({"id": 10, "type": WS_TYPE_START_SELF_TEST, "language": "de"}),
        )
        monkeypatch.setattr(coord.self_test, "start_background", _raise_start_unexpected)
        with caplog.at_level("ERROR"):
            start_handler(
                hass,
                admin_conn,
                start_schema({"id": 11, "type": WS_TYPE_START_SELF_TEST, "language": "de"}),
            )
        assert admin_conn.errors[-3:] == [
            (9, "invalid_unit", "Keine gültigen Meltem-Geräte eingerichtet"),
            (10, "already_running", "Selbsttest läuft bereits"),
            (11, "unknown_error", "Unbekannter Fehler"),
        ]
        assert "secret-modbus-stacktrace" not in admin_conn.errors[-1][2]
        assert WS_TYPE_START_SELF_TEST in caplog.text

        # Empty HomeAssistantError and matching EN default localize cleanly in DE; unexpected errors are redacted.
        async def _raise_default_store_msg(*_args: object, **_kwargs: object) -> object:
            raise HomeAssistantError("Filter maintenance store is unavailable")

        async def _raise_empty_validation(*_args: object, **_kwargs: object) -> object:
            raise ServiceValidationError("")

        async def _raise_ack_unexpected(*_args: object, **_kwargs: object) -> object:
            raise RuntimeError("internal-fs-path")

        monkeypatch.setattr(coord, "async_acknowledge_filter_check", _raise_default_store_msg)
        ack_handler(
            hass,
            admin_conn,
            ack_schema(
                {
                    "id": 12,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "language": "de",
                }
            ),
        )
        await hass.async_block_till_done()
        monkeypatch.setattr(coord, "async_acknowledge_filter_check", _raise_empty_validation)
        ack_handler(
            hass,
            admin_conn,
            ack_schema(
                {
                    "id": 13,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "language": "de",
                }
            ),
        )
        await hass.async_block_till_done()
        monkeypatch.setattr(coord, "async_acknowledge_filter_check", _raise_ack_unexpected)
        with caplog.at_level("ERROR"):
            ack_handler(
                hass,
                admin_conn,
                ack_schema(
                    {
                        "id": 14,
                        "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                        "unit": "slave_2",
                        "language": "de",
                    }
                ),
            )
            await hass.async_block_till_done()
        assert admin_conn.errors[-3:] == [
            (12, "store_unavailable", "Filterwartungsspeicher ist nicht verfügbar"),
            (13, "invalid_input", "Ungültige Eingabe"),
            (14, "unknown_error", "Unbekannter Fehler"),
        ]
        assert "internal-fs-path" not in admin_conn.errors[-1][2]
        assert WS_TYPE_ACKNOWLEDGE_FILTER_CHECK in caplog.text

        # Connection secrets (serial path and TCP host:port) inside HomeAssistantError
        # and unexpected Exception messages are redacted for both start_self_test and
        # acknowledge_filter_check.
        secret_serial = "/dev/serial/by-id/usb-meltem-secret-99"
        secret_host = "192.168.77.88"
        secret_entry, secret_coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
            entry_id="secret-redaction-entry",
            port=secret_serial,
        )
        hass.config_entries.async_update_entry(
            secret_entry,
            data={
                CONF_CONNECTION_TYPE: "rtu_over_tcp",
                CONF_HOST: secret_host,
                CONF_NETWORK_PORT: 5025,
                CONF_PORT: secret_serial,
            },
        )
        redaction_conn = FakeWsConnection(is_admin=True)

        def _raise_start_secret_ha(*_args: object, **_kwargs: object) -> list[str]:
            raise HomeAssistantError(f"Gateway busy on {secret_host}:5025 ({secret_serial})")

        def _raise_start_secret_val(*_args: object, **_kwargs: object) -> list[str]:
            raise ServiceValidationError(f"Bad unit on {secret_host} via {secret_serial}")

        def _raise_start_secret_exc(*_args: object, **_kwargs: object) -> list[str]:
            raise RuntimeError(f"Crash on {secret_host}:5025 {secret_serial}")

        async def _raise_ack_secret_ha(*_args: object, **_kwargs: object) -> object:
            raise HomeAssistantError(f"Filter store error for {secret_host}:5025 ({secret_serial})")

        async def _raise_ack_secret_exc(*_args: object, **_kwargs: object) -> object:
            raise RuntimeError(f"Ack crash on {secret_host}:5025 {secret_serial}")

        monkeypatch.setattr(secret_coord.self_test, "start_background", _raise_start_secret_ha)
        start_handler(
            hass,
            redaction_conn,
            start_schema(
                {
                    "id": 101,
                    "type": WS_TYPE_START_SELF_TEST,
                    "entry_id": secret_entry.entry_id,
                    "language": "en",
                }
            ),
        )
        monkeypatch.setattr(secret_coord.self_test, "start_background", _raise_start_secret_val)
        start_handler(
            hass,
            redaction_conn,
            start_schema(
                {
                    "id": 102,
                    "type": WS_TYPE_START_SELF_TEST,
                    "entry_id": secret_entry.entry_id,
                    "language": "en",
                }
            ),
        )
        monkeypatch.setattr(secret_coord.self_test, "start_background", _raise_start_secret_exc)
        start_handler(
            hass,
            redaction_conn,
            start_schema(
                {
                    "id": 103,
                    "type": WS_TYPE_START_SELF_TEST,
                    "entry_id": secret_entry.entry_id,
                    "language": "en",
                }
            ),
        )
        monkeypatch.setattr(secret_coord, "async_acknowledge_filter_check", _raise_ack_secret_ha)
        ack_handler(
            hass,
            redaction_conn,
            ack_schema(
                {
                    "id": 104,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "entry_id": secret_entry.entry_id,
                    "language": "en",
                }
            ),
        )
        await hass.async_block_till_done()
        monkeypatch.setattr(secret_coord, "async_acknowledge_filter_check", _raise_ack_secret_exc)
        ack_handler(
            hass,
            redaction_conn,
            ack_schema(
                {
                    "id": 105,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "entry_id": secret_entry.entry_id,
                    "language": "en",
                }
            ),
        )
        await hass.async_block_till_done()

        assert [err[:2] for err in redaction_conn.errors] == [
            (101, "already_running"),
            (102, "invalid_unit"),
            (103, "unknown_error"),
            (104, "store_unavailable"),
            (105, "unknown_error"),
        ]
        for _msg_id, _code, err_text in redaction_conn.errors:
            assert secret_host not in err_text
            assert secret_serial not in err_text
        assert "REDACTED" in redaction_conn.errors[0][2]
        assert "REDACTED" in redaction_conn.errors[1][2]
        assert "REDACTED" in redaction_conn.errors[3][2]

        # 4. Per-connection subscription quota localizes in DE (message language and hass.config.language).
        monkeypatch.setattr(subscriptions, "MAX_SUBSCRIPTIONS_PER_CONNECTION", 1)
        quota_conn = FakeWsConnection(is_admin=True)
        sub_handler(
            hass,
            quota_conn,
            sub_schema({"id": 20, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, "language": "de"}),
        )
        sub_handler(
            hass,
            quota_conn,
            sub_schema({"id": 21, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, "language": "de"}),
        )
        sub_handler(
            hass,
            quota_conn,
            sub_schema({"id": 22, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, "language": "en"}),
        )
        assert quota_conn.errors == [
            (
                21,
                "too_many_subscriptions",
                "Maximale Anzahl an Meltem-Abonnements pro Verbindung erreicht",
            ),
            (
                22,
                "too_many_subscriptions",
                "Maximum Meltem subscriptions per connection reached",
            ),
        ]
        for unsub in quota_conn.subscriptions.values():
            unsub()
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_ws_ack_filter_check_not_loaded_and_unredacted_error_without_entry_id(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from custom_components.meltem_ventilation.frontend.ws_api import _send_ws_action_error

        room = RoomConfig(key="slave_2", name="Living", profile="ii_plain", slave=2)
        entry, coordinator = attach_loaded_entry(
            hass,
            rooms=[room],
            states={"slave_2": with_fresh_read_groups(RoomState(), "flow", "flow_control")},
        )
        register_ws_commands(hass)
        handlers = hass.data[WS_DOMAIN]
        ack_handler, ack_schema = handlers[WS_TYPE_ACKNOWLEDGE_FILTER_CHECK]

        # Coordinator without a callable async_acknowledge_filter_check returns not_loaded.
        conn = FakeWsConnection(is_admin=True)
        monkeypatch.setattr(coordinator, "async_acknowledge_filter_check", None)
        ack_handler(
            hass,
            conn,
            ack_schema(
                {
                    "id": 301,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "entry_id": entry.entry_id,
                    "language": "en",
                }
            ),
        )
        await hass.async_block_till_done()
        assert conn.errors and conn.errors[0][:2] == (301, "not_loaded")

        # _send_ws_action_error with HomeAssistantError and entry_id=None skips entry redaction.
        _send_ws_action_error(
            hass,
            conn,  # type: ignore[arg-type]
            {"id": 302, "language": "en"},
            "store_unavailable",
            command="meltem_ventilation/test",
            err=HomeAssistantError("Custom failure detail"),
            entry_id=None,
        )
        assert conn.errors[-1] == (302, "store_unavailable", "Custom failure detail")

        # start_self_test maps non-self-test exclusive errors to action_failed (not already_running).
        start_handler, start_schema = handlers[WS_TYPE_START_SELF_TEST]
        monkeypatch.setattr(
            coordinator.self_test,
            "start_background",
            lambda *_a, **_kw: (_ for _ in ()).throw(
                HomeAssistantError(
                    translation_domain=DOMAIN, translation_key="pairing_already_running"
                )
            ),
        )
        start_handler(
            hass,
            conn,
            start_schema({"id": 303, "type": WS_TYPE_START_SELF_TEST, "language": "en"}),
        )
        assert conn.errors[-1][:2] == (303, "action_failed")
        await hass.config_entries.async_unload(entry.entry_id)
