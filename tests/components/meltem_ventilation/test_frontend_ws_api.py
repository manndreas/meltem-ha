"""Tests for frontend WebSocket commands, schemas, push subscriptions, and admin gating."""

from __future__ import annotations

import asyncio
import inspect
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import probatio as vol
import pytest
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CoreState, HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.dispatcher import DATA_DISPATCHER, async_dispatcher_connect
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
    SIGNAL_FRONTEND_UPDATE,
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
from custom_components.meltem_ventilation.frontend.ws_api import (
    WIDGET_COMMAND_SPECS,
    register_ws_commands,
)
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

        # Send failure on push does not crash loop and recovers on next signal.
        conn._fail_send = True
        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert len(conn.events) == 1

        conn._fail_send = False
        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert len(conn.events) == 2
        assert conn.events[1][1]["value"] == 4
        conn.subscriptions[1]()

    async def test_subscription_coalesces_rapid_signals_into_single_build(
        self, hass: HomeAssistant
    ) -> None:
        conn = FakeWsConnection()
        builds = 0
        flow = 30

        def _build() -> dict[str, Any]:
            nonlocal builds
            builds += 1
            return {"entry_id": "e1", "unit_key": "slave_2", "supply_level": flow}

        subscribe_widget_payload(hass, conn, 1, build_payload=_build)  # type: ignore[arg-type]
        assert builds == 1

        flow = 45
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        flow = 60
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_CONFIG)
        await _flush_coalesced()

        assert builds == 2
        assert len(conn.events) == 2
        assert conn.events[-1][1]["supply_level"] == 60
        conn.subscriptions[1]()

    async def test_subscription_cleans_up_on_initial_send_failure(
        self, hass: HomeAssistant
    ) -> None:
        builds = 0

        def _build() -> dict[str, Any]:
            nonlocal builds
            builds += 1
            return {"entry_id": "e1", "value": builds}

        conn = FakeWsConnection(fail_send=True)
        with pytest.raises(RuntimeError, match="socket closed"):
            subscribe_widget_payload(hass, conn, 1, build_payload=_build)  # type: ignore[arg-type]

        assert 1 not in conn.subscriptions
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})

        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert builds == 1

    async def test_subscription_stops_cleanly_on_ha_shutdown_and_when_already_stopping(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        # Use a positive delay so the pending timer is still armed when HA stops.
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 10.0)
        conn = FakeWsConnection()
        builds = 0

        def _build() -> dict[str, Any]:
            nonlocal builds
            builds += 1
            return {"entry_id": "e1", "value": builds}

        subscribe_widget_payload(hass, conn, 1, build_payload=_build)  # type: ignore[arg-type]
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)

        # Firing EVENT_HOMEASSISTANT_STOP cancels the armed timer and detaches listeners.
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})
        assert builds == 1

        # Subsequent unsubscribe from connection teardown is a clean no-op without warnings.
        caplog.clear()
        conn.subscriptions[1]()
        assert not caplog.records

        # Subscribing while HA is already stopping sends the initial payload without leaking listeners.
        conn2 = FakeWsConnection()
        hass.set_state(CoreState.stopping)
        try:
            subscribe_widget_payload(hass, conn2, 2, build_payload=_build)  # type: ignore[arg-type]
            assert conn2.results == [(2, None)]
            assert len(conn2.events) == 1
            assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})
            conn2.subscriptions[2]()
        finally:
            hass.set_state(CoreState.running)

    async def test_subscription_error_isolation_scoping_and_reentrant_unsubscribe(
        self, hass: HomeAssistant
    ) -> None:
        # 1. Error isolation across multiple subscribers + digest failure tolerance + scope_to_room=False.
        bad_conn = FakeWsConnection()
        good_conn = FakeWsConnection()
        bad_calls = 0
        good_value = 1

        def _bad_digest_build() -> dict[str, Any]:
            nonlocal bad_calls
            bad_calls += 1
            if bad_calls == 2:
                # Mixed key types raise TypeError under sort_keys=True inside _payload_digest.
                return {"entry_id": "e1", "broken": {1: "a", "b": 2}}
            return {"entry_id": "e1", "v": bad_calls}

        def _unscoped_room_build() -> dict[str, Any]:
            return {
                "entry_id": "e1",
                "unit_key": "slave_2",
                "value": good_value,
            }

        subscribe_widget_payload(hass, bad_conn, 1, build_payload=_bad_digest_build)  # type: ignore[arg-type]
        subscribe_widget_payload(
            hass,
            good_conn,  # type: ignore[arg-type]
            2,
            build_payload=_unscoped_room_build,
            scope_to_room=False,
        )

        # Updating a different room still reaches scope_to_room=False even when unit_key is set,
        # and is isolated from the failing digest in subscriber 1.
        good_value = 2
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_3", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(bad_conn.events) == 1
        assert len(good_conn.events) == 2
        assert good_conn.events[-1][1]["value"] == 2
        bad_conn.subscriptions[1]()
        good_conn.subscriptions[2]()

        # 2. Empty/whitespace scope strings normalize to unscoped and dynamically acquire scope later.
        dyn_conn = FakeWsConnection()
        dyn_state: dict[str, Any] = {"entry_id": "  ", "unit_key": "", "value": 1}
        subscribe_widget_payload(hass, dyn_conn, 3, build_payload=lambda: dict(dyn_state))  # type: ignore[arg-type]
        dyn_state = {"entry_id": "e1", "unit_key": "slave_2", "value": 2}
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(dyn_conn.events) == 2

        # Once scoped to e1/slave_2, updates for e2 or slave_9 are ignored.
        dyn_state = {"entry_id": "e1", "unit_key": "slave_2", "value": 3}
        async_notify_frontend_update(
            hass, entry_id="e2", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_9", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(dyn_conn.events) == 2
        dyn_conn.subscriptions[3]()

        # 3. Re-entrant unsubscribe during build_payload aborts push cleanly.
        reent_conn = FakeWsConnection()
        reent_calls = 0

        def _reentrant_build() -> dict[str, Any]:
            nonlocal reent_calls
            reent_calls += 1
            if reent_calls == 2:
                reent_conn.subscriptions[4]()
            return {"entry_id": "e1", "value": reent_calls}

        subscribe_widget_payload(hass, reent_conn, 4, build_payload=_reentrant_build)  # type: ignore[arg-type]
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        await _flush_coalesced()
        assert len(reent_conn.events) == 1

        # 4. Unsubscribing another subscriber mid-dispatcher snapshot prevents late scheduling.
        snap_conn = FakeWsConnection()
        snap_builds = 0

        def _snap_build() -> dict[str, Any]:
            nonlocal snap_builds
            snap_builds += 1
            return {"entry_id": "e1", "value": snap_builds}

        unsub_killer = async_dispatcher_connect(
            hass,
            SIGNAL_FRONTEND_UPDATE,
            lambda *_args: snap_conn.subscriptions[5](),
        )
        subscribe_widget_payload(hass, snap_conn, 5, build_payload=_snap_build)  # type: ignore[arg-type]
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        await _flush_coalesced()
        unsub_killer()
        assert snap_builds == 1
        assert len(snap_conn.events) == 1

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

    async def test_room_scoping_on_registered_widget_subscriptions(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, humidity_starting_point=55),
            "flow",
            "control_settings",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        room_conn, unsub_room = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, msg_id=1, unit="slave_2"
        )
        settings_conn, unsub_settings = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SETTINGS, msg_id=2, unit="slave_2"
        )
        meta_conn, unsub_meta = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
            msg_id=3,
            scope="room",
            unit="slave_2",
        )
        assert len(room_conn.events) == 1
        assert len(settings_conn.events) == 1
        assert len(meta_conn.events) == 1

        # Sibling room changes: room_overview & unit_settings ignore it, while
        # climate_history_meta (scope="room") updates available_units across all rooms.
        coord.room_runtime("slave_3").read_failures = 3
        coord.data["slave_2"] = replace(
            living_state, supply_air_flow=55, extract_air_flow=55, humidity_starting_point=60
        )
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_3", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(room_conn.events) == 1
        assert len(settings_conn.events) == 1
        assert len(meta_conn.events) == 2
        bath_opt = next(
            u for u in meta_conn.events[-1][1]["available_units"] if u["key"] == "slave_3"
        )
        assert bath_opt["available"] is False

        # Own-room signal flushes room_overview and unit_settings.
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(room_conn.events) == 2
        assert room_conn.events[-1][1]["supply_level"] == 55
        assert len(settings_conn.events) == 2
        unsub_room()
        unsub_settings()
        unsub_meta()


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

    async def test_widget_command_specs_match_builder_signatures_and_schemas(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        seen_commands = {WS_TYPE_DASHBOARD_CONFIG}

        dash_schema = ws_handlers[WS_TYPE_DASHBOARD_CONFIG][1]
        assert (
            dash_schema(
                {
                    "id": 1,
                    "type": WS_TYPE_DASHBOARD_CONFIG,
                    "language": "de",
                    "entry_id": "e1",
                    "view": "room",
                    "section": "house",
                    "unit": "slave_2",
                }
            )["type"]
            == WS_TYPE_DASHBOARD_CONFIG
        )
        with pytest.raises(vol.Invalid):
            dash_schema({"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG, "unknown": "x"})
        with pytest.raises(vol.Invalid):
            dash_schema({"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG, "language": 123})

        for spec in WIDGET_COMMAND_SPECS:
            assert spec.ws_type not in seen_commands
            assert spec.subscribe_type not in seen_commands
            assert spec.ws_type != spec.subscribe_type
            seen_commands.update({spec.ws_type, spec.subscribe_type})

            # Keep declarative flags strictly aligned with each builder's signature so
            # admin-gated or room-targeted builders can never drift out of sync.
            builder_params = set(inspect.signature(spec.builder).parameters) - {"hass"}
            expected_params = {"language", "entry_id"}
            if spec.include_unit:
                expected_params.add("unit")
            if spec.include_entity_id:
                expected_params.add("entity_id")
            if spec.include_scope:
                expected_params.add("scope")
            if spec.pass_is_admin:
                expected_params.add("is_admin")
            assert builder_params == expected_params, spec.ws_type

            for cmd_type in (spec.ws_type, spec.subscribe_type):
                schema = ws_handlers[cmd_type][1]
                valid_msg: dict[str, Any] = {
                    "id": 1,
                    "type": cmd_type,
                    "language": "de",
                    "entry_id": "e1",
                }
                if spec.include_unit:
                    valid_msg["unit"] = "slave_2"
                if spec.include_entity_id:
                    valid_msg["entity_id"] = "fan.living"
                if spec.include_scope:
                    valid_msg["scope"] = "room"
                assert schema(valid_msg)["type"] == cmd_type

                with pytest.raises(vol.Invalid):
                    schema({"id": 1, "type": cmd_type, "unexpected": "x"})
                with pytest.raises(vol.Invalid):
                    schema({"id": 1, "type": cmd_type, "language": None})
                if not spec.include_unit:
                    with pytest.raises(vol.Invalid):
                        schema({"id": 1, "type": cmd_type, "unit": "slave_2"})
                if not spec.include_entity_id:
                    with pytest.raises(vol.Invalid):
                        schema({"id": 1, "type": cmd_type, "entity_id": "fan.living"})
                if not spec.include_scope:
                    with pytest.raises(vol.Invalid):
                        schema({"id": 1, "type": cmd_type, "scope": "room"})

    async def test_climate_history_meta_schema_validates_scope(self, hass: HomeAssistant) -> None:
        register_ws_commands(hass)
        for cmd_type in (WS_TYPE_CLIMATE_HISTORY_META, WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META):
            meta_schema = hass.data["websocket_api"][cmd_type][1]
            assert meta_schema({"id": 1, "type": cmd_type, "scope": "room"})["scope"] == "room"
            assert meta_schema({"id": 2, "type": cmd_type, "scope": "house"})["scope"] == "house"
            with pytest.raises(vol.Invalid):
                meta_schema({"id": 3, "type": cmd_type, "scope": "invalid"})

    async def test_dashboard_config_ws_command_dispatches_full_view_and_section(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(hass, rooms=[living], states={"slave_2": RoomState()})

        full = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=1)
        whitespace_full = ws_call(
            hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=2, view="   ", section="  ", language="  "
        )
        view = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=3, view="room")
        section = ws_call(hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=4, section="house", view="room")
        assert "views" in full
        assert "views" in whitespace_full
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

        # user missing is_admin attribute, non-bool truthy is_admin, and explicit is_admin=False
        # all fail closed for system_health.
        no_attr_conn = FakeWsConnection()
        no_attr_conn.user = SimpleNamespace()
        non_bool_conn = FakeWsConnection()
        non_bool_conn.user = SimpleNamespace(is_admin="false")
        for conn in (no_attr_conn, non_bool_conn, FakeWsConnection(is_admin=False)):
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

    async def test_subscription_rechecks_admin_permissions_on_live_push(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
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
        assert initial["gateway"]["last_job_error"] is not None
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
