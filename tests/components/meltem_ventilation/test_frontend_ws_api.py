"""Tests for frontend WebSocket commands, schemas, push subscriptions, and admin gating."""

from __future__ import annotations

import asyncio
import inspect
from collections.abc import Callable, Mapping
from dataclasses import replace
from types import SimpleNamespace
from typing import Any, cast

import probatio as vol
import pytest
from homeassistant.components import websocket_api
from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CoreState, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.dispatcher import DATA_DISPATCHER, async_dispatcher_connect
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONF_PORT,
    DOMAIN,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator.device_config import (
    CopyDeviceSettingsUnitResult,
    CopyScheduleUnitResult,
)
from custom_components.meltem_ventilation.filter_maintenance import FilterMaintenanceStore
from custom_components.meltem_ventilation.frontend import (
    async_notify_frontend_update,
    subscriptions,
)
from custom_components.meltem_ventilation.frontend.const import (
    SIGNAL_FRONTEND_UPDATE,
    WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CANCEL_UNIT_PAIRING,
    WS_TYPE_CLEAR_SCHEDULE,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_COMPLETE_UNIT_PAIRING,
    WS_TYPE_COPY_DEVICE_SETTINGS,
    WS_TYPE_COPY_SCHEDULE,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_DELETE_SCHEDULE_POINT,
    WS_TYPE_DEVICE_CONFIG_HUB,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_REBOOT_GATEWAY,
    WS_TYPE_REFRESH_SCHEDULE,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SAVE_SCHEDULE_POINT,
    WS_TYPE_SET_UNIT_SETTINGS,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_START_UNIT_PAIRING,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYNC_DEVICE_SETTINGS,
    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNBIND_UNIT,
    WS_TYPE_UNIT_SCHEDULE,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.subscriptions import (
    ALL_SUBSCRIPTION_TOPICS,
    FRONTEND_TOPIC_CONFIG,
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_ROOM,
    FrontendUpdateTopic,
    subscribe_widget_payload,
)
from custom_components.meltem_ventilation.frontend.widgets import resolve_unit_entity_ids
from custom_components.meltem_ventilation.frontend.ws_api import (
    WIDGET_COMMAND_SPECS,
    register_ws_commands,
)
from custom_components.meltem_ventilation.identifiers import room_identifier
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
    ScheduleSwitchPoint,
)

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
    """Drain zero-delay ``call_later(0, ...)`` callbacks deterministically."""
    await asyncio.sleep(0)
    await asyncio.sleep(0)


def _subscribe_payload(
    hass: HomeAssistant,
    conn: FakeWsConnection,
    msg_id: int,
    *,
    build_payload: Callable[[], Mapping[str, object]],
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS,
    scope_to_room: bool = True,
) -> None:
    """Invoke ``subscribe_widget_payload`` with a ``FakeWsConnection`` test double."""
    subscribe_widget_payload(
        hass,
        cast(websocket_api.ActiveConnection, conn),
        msg_id,
        build_payload=build_payload,
        topics=topics,
        scope_to_room=scope_to_room,
    )


def _stop_listener_count(hass: HomeAssistant) -> int:
    """Return the active ``EVENT_HOMEASSISTANT_STOP`` listener count on ``hass.bus``."""
    return hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)


def _assert_no_subscription_leaks(hass: HomeAssistant, expected_stop_listeners: int) -> None:
    """Verify neither dispatcher nor HA-stop listeners remain attached."""
    assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})
    assert _stop_listener_count(hass) == expected_stop_listeners


def _without_server_clock(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Return ``payload`` without the volatile ``server_now_utc`` timestamp."""
    return {key: value for key, value in payload.items() if key != "server_now_utc"}


class TestSubscriptions:
    @pytest.fixture(autouse=True)
    def _zero_coalesce_delay(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)

    async def test_subscription_deduplicates_semantic_updates(self, hass: HomeAssistant) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        conn = FakeWsConnection()
        tick = {"count": 0, "flow": 30}

        def _build() -> dict[str, object]:
            tick["count"] += 1
            return {
                "entry_id": "e1",
                "unit_key": "slave_2",
                "server_now_utc": f"2026-12-22T20:00:0{tick['count']}+00:00",
                "supply_level": tick["flow"],
            }

        _subscribe_payload(
            hass,
            conn,
            1,
            build_payload=_build,
            topics=frozenset({FRONTEND_TOPIC_ROOM}),
        )
        assert conn.results == [(1, None)]
        assert len(conn.events) == 1
        assert conn.events[0][0] == 1
        assert conn.events[0][1]["supply_level"] == 30
        assert tick["count"] == 1

        # Non-matching topic / entry / room do not even schedule a rebuild.
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_DIAGNOSTICS)
        async_notify_frontend_update(hass, entry_id="other", topic=FRONTEND_TOPIC_ROOM)
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_9", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert tick["count"] == 1
        assert len(conn.events) == 1

        # Matching signal rebuilds, but volatile-only server_now_utc change pushes nothing.
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert tick["count"] == 2
        assert len(conn.events) == 1

        # Semantic change pushes updated payload.
        tick["flow"] = 50
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_CONFIG)
        await _flush_coalesced()
        assert tick["count"] == 3
        assert len(conn.events) == 2
        assert conn.events[1][1]["supply_level"] == 50

        # Unsubscribe cancels pending flushes cleanly, removes all listeners, and is idempotent.
        tick["flow"] = 70
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        conn.subscriptions[1]()
        conn.subscriptions[1]()
        await _flush_coalesced()
        assert tick["count"] == 3
        assert len(conn.events) == 2
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_tolerates_builder_and_send_errors(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        calls = 0
        payload_value = 1

        def _flaky_build() -> dict[str, object]:
            nonlocal calls
            calls += 1
            if calls == 2:
                raise RuntimeError("boom")
            return {"entry_id": "e1", "value": payload_value}

        conn = FakeWsConnection()
        _subscribe_payload(hass, conn, 1, build_payload=_flaky_build)
        assert calls == 1
        assert len(conn.events) == 1

        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert calls == 2
        assert len(conn.events) == 1

        # Send failure on push does not crash loop and does not advance the semantic digest,
        # so retrying the same semantic value delivers once transport recovers.
        payload_value = 3
        conn._fail_send = True
        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert calls == 3
        assert len(conn.events) == 1

        conn._fail_send = False
        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert calls == 4
        assert len(conn.events) == 2
        assert conn.events[1][1]["value"] == 3
        conn.subscriptions[1]()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_coalesces_rapid_signals_into_single_build(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        conn = FakeWsConnection()
        builds = 0
        flow = 30

        def _build() -> dict[str, object]:
            nonlocal builds
            builds += 1
            return {"entry_id": "e1", "unit_key": "slave_2", "supply_level": flow}

        _subscribe_payload(hass, conn, 1, build_payload=_build)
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
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_cleans_up_on_initial_send_failure(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        builds = 0

        def _build() -> dict[str, object]:
            nonlocal builds
            builds += 1
            return {"entry_id": "e1", "value": builds}

        conn = FakeWsConnection(fail_send=True)
        with pytest.raises(RuntimeError, match="socket closed"):
            _subscribe_payload(hass, conn, 1, build_payload=_build)

        assert 1 not in conn.subscriptions
        _assert_no_subscription_leaks(hass, stop_listeners_before)

        async_notify_frontend_update(hass, entry_id="e1")
        await _flush_coalesced()
        assert builds == 1

    async def test_duplicate_msg_id_cleans_up_prior_subscription_and_quota(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        conn = FakeWsConnection()
        first_builds = 0
        second_builds = 0

        def _first() -> dict[str, object]:
            nonlocal first_builds
            first_builds += 1
            return {"entry_id": "e1", "owner": "first", "n": first_builds}

        def _second() -> dict[str, object]:
            nonlocal second_builds
            second_builds += 1
            return {"entry_id": "e1", "owner": "second", "n": second_builds}

        _subscribe_payload(hass, conn, 42, build_payload=_first)
        assert subscriptions._active_subscription_count(cast(Any, conn)) == 1
        assert len(hass.data[DATA_DISPATCHER][SIGNAL_FRONTEND_UPDATE]) == 1

        # Arm a coalescing timer on the first subscription, then overwrite the same msg_id.
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        _subscribe_payload(hass, conn, 42, build_payload=_second)
        await _flush_coalesced()

        assert first_builds == 1
        assert second_builds == 1
        assert subscriptions._active_subscription_count(cast(Any, conn)) == 1
        assert len(hass.data[DATA_DISPATCHER][SIGNAL_FRONTEND_UPDATE]) == 1
        assert _stop_listener_count(hass) == stop_listeners_before + 1

        # Subsequent signals push only to the replacement subscription.
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        await _flush_coalesced()
        assert first_builds == 1
        assert second_builds == 2
        assert conn.events[-1] == (42, {"entry_id": "e1", "owner": "second", "n": 2})

        # A broken stale unsub callback on the same msg_id is isolated without breaking setup.
        def _broken_unsub() -> None:
            raise RuntimeError("stale unsub failed")

        conn.subscriptions[42]()
        conn.subscriptions[42] = _broken_unsub
        _subscribe_payload(hass, conn, 42, build_payload=_second)
        assert subscriptions._active_subscription_count(cast(Any, conn)) == 1
        assert len(hass.data[DATA_DISPATCHER][SIGNAL_FRONTEND_UPDATE]) == 1

        # Replacing msg_id while HA is stopping still detaches the previous active subscription.
        hass.set_state(CoreState.stopping)
        try:
            _subscribe_payload(hass, conn, 42, build_payload=_second)
        finally:
            hass.set_state(CoreState.running)
        assert subscriptions._active_subscription_count(cast(Any, conn)) == 0
        _assert_no_subscription_leaks(hass, stop_listeners_before)

        # Replacing msg_id when initial send fails tears down both old and new subscriptions.
        _subscribe_payload(hass, conn, 42, build_payload=_first)
        conn._fail_send = True
        with pytest.raises(RuntimeError, match="socket closed"):
            _subscribe_payload(hass, conn, 42, build_payload=_second)
        assert 42 not in conn.subscriptions
        assert subscriptions._active_subscription_count(cast(Any, conn)) == 0
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_stops_cleanly_on_ha_shutdown_and_when_already_stopping(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        conn = FakeWsConnection()
        builds = 0

        def _build() -> dict[str, object]:
            nonlocal builds
            builds += 1
            return {"entry_id": "e1", "value": builds}

        _subscribe_payload(hass, conn, 1, build_payload=_build)
        assert _stop_listener_count(hass) == stop_listeners_before + 1
        # Arm a zero-delay coalesced timer without yielding, then fire HA stop synchronously.
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)

        # Firing EVENT_HOMEASSISTANT_STOP cancels the armed timer and detaches listeners.
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()
        await _flush_coalesced()
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})
        assert builds == 1

        # Subsequent unsubscribe from connection teardown is a clean no-op without warnings.
        caplog.clear()
        conn.subscriptions[1]()
        assert not caplog.records

        # Subscribing while HA is already stopping sends the initial payload without leaking listeners.
        stop_listeners_after_stop = _stop_listener_count(hass)
        conn2 = FakeWsConnection()
        hass.set_state(CoreState.stopping)
        try:
            _subscribe_payload(hass, conn2, 2, build_payload=_build)
            assert conn2.results == [(2, None)]
            assert len(conn2.events) == 1
            _assert_no_subscription_leaks(hass, stop_listeners_after_stop)
            async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
            await _flush_coalesced()
            assert builds == 2
            conn2.subscriptions[2]()
        finally:
            hass.set_state(CoreState.running)

    async def test_subscription_isolates_digest_errors_and_supports_unscoped_rooms(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        bad_conn = FakeWsConnection()
        good_conn = FakeWsConnection()
        bad_calls = 0
        good_value = 1

        def _bad_digest_build() -> dict[str, object]:
            nonlocal bad_calls
            bad_calls += 1
            if bad_calls == 2:
                # Mixed key types raise TypeError under sort_keys=True inside _payload_digest.
                return {"entry_id": "e1", "broken": {1: "a", "b": 2}}
            return {"entry_id": "e1", "v": bad_calls}

        def _unscoped_room_build() -> dict[str, object]:
            return {
                "entry_id": "e1",
                "unit_key": "slave_2",
                "value": good_value,
            }

        _subscribe_payload(hass, bad_conn, 1, build_payload=_bad_digest_build)
        _subscribe_payload(
            hass,
            good_conn,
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
        assert bad_calls == 2
        assert len(bad_conn.events) == 1
        assert len(good_conn.events) == 2
        assert good_conn.events[-1][1]["value"] == 2
        bad_conn.subscriptions[1]()
        good_conn.subscriptions[2]()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_normalizes_blank_scope_and_acquires_scope_dynamically(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        dyn_conn = FakeWsConnection()
        dyn_state: dict[str, object] = {"entry_id": "  ", "unit_key": "", "value": 1}
        _subscribe_payload(hass, dyn_conn, 1, build_payload=lambda: dict(dyn_state))

        dyn_state = {"entry_id": "e1", "unit_key": "slave_2", "value": 2}
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(dyn_conn.events) == 2
        assert dyn_conn.events[-1][1]["value"] == 2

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

        # Matching e1/slave_2 still delivers subsequent updates.
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(dyn_conn.events) == 3
        assert dyn_conn.events[-1][1]["value"] == 3
        dyn_conn.subscriptions[1]()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_aborts_push_on_reentrant_unsubscribe(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        reent_conn = FakeWsConnection()
        reent_calls = 0

        def _reentrant_build() -> dict[str, object]:
            nonlocal reent_calls
            reent_calls += 1
            if reent_calls == 2:
                reent_conn.subscriptions[1]()
            return {"entry_id": "e1", "value": reent_calls}

        _subscribe_payload(hass, reent_conn, 1, build_payload=_reentrant_build)
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        await _flush_coalesced()
        assert reent_calls == 2
        assert len(reent_conn.events) == 1
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_subscription_skips_scheduling_when_unsubscribed_mid_dispatch(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        snap_conn = FakeWsConnection()
        snap_builds = 0
        armed = False

        def _snap_build() -> dict[str, object]:
            nonlocal snap_builds
            snap_builds += 1
            return {"entry_id": "e1", "value": snap_builds}

        @callback
        def _kill_subscription(*_args: object) -> None:
            if armed:
                snap_conn.subscriptions[1]()

        unsub_killer = async_dispatcher_connect(hass, SIGNAL_FRONTEND_UPDATE, _kill_subscription)
        try:
            _subscribe_payload(hass, snap_conn, 1, build_payload=_snap_build)
            # Warm HA's lazy dispatcher HassJob cache with a non-matching signal so removing the
            # subscriber mid-dispatch on the next signal does not re-insert its entry into the map.
            async_notify_frontend_update(hass, entry_id="other", topic=FRONTEND_TOPIC_ROOM)
            armed = True
            async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
            await _flush_coalesced()
        finally:
            unsub_killer()
        assert snap_builds == 1
        assert len(snap_conn.events) == 1
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    @pytest.mark.parametrize(
        ("sub_cmd", "params", "state_update"),
        [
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
    async def test_climate_subscriptions_receive_diagnostics_gateway_updates(
        self,
        hass: HomeAssistant,
        sub_cmd: str,
        params: dict[str, Any],
        state_update: dict[str, Any],
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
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
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag=transport_diag,
        )
        conn, unsub = ws_subscribe(hass, sub_cmd, **params)
        assert len(conn.events) == 1
        assert conn.events[0][1]["gateway_connected"] is True

        # Gateway disconnect broadcast via FRONTEND_TOPIC_DIAGNOSTICS pushes immediately.
        transport_diag["seconds_since_any_answer"] = 180.0
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key=None, topic=FRONTEND_TOPIC_DIAGNOSTICS
        )
        await _flush_coalesced()
        assert len(conn.events) == 2
        assert conn.events[1][1]["gateway_connected"] is False

        # Room state updates continue to push on FRONTEND_TOPIC_ROOM.
        coord.data["slave_2"] = replace(state, **state_update)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await _flush_coalesced()
        assert len(conn.events) == 3
        unsub()
        unsub()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_coordinator_broadcasts_unscoped_diagnostics_on_gateway_connected_transition(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40), "flow"
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag=transport_diag,
        )
        signals: list[tuple[str | None, str | None, str]] = []

        @callback
        def _record(entry_id: str | None, room_key: str | None = None, topic: str = "all") -> None:
            signals.append((entry_id, room_key, topic))

        unsub_sig = async_dispatcher_connect(hass, SIGNAL_FRONTEND_UPDATE, _record)
        bath_conn, unsub_bath = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, msg_id=10, unit="slave_3"
        )
        try:
            # First update initializes None -> True (emits unscoped diagnostics).
            coord._notify_room_listeners("slave_2")
            assert (entry.entry_id, None, FRONTEND_TOPIC_DIAGNOSTICS) in signals

            # Steady connected state does not emit redundant diagnostics broadcasts.
            signals.clear()
            coord._notify_room_listeners("slave_2")
            assert all(topic != FRONTEND_TOPIC_DIAGNOSTICS for _, _, topic in signals)

            # Transition True -> False broadcasts unscoped diagnostics so slave_3 receives it too.
            signals.clear()
            transport_diag["seconds_since_any_answer"] = 180.0
            coord._notify_room_listeners("slave_2")
            assert (entry.entry_id, None, FRONTEND_TOPIC_DIAGNOSTICS) in signals
            await _flush_coalesced()
            assert bath_conn.events[-1][1]["gateway_connected"] is False

            # Steady disconnected state does not repeat diagnostics broadcast.
            signals.clear()
            coord._notify_room_listeners("slave_2")
            assert all(topic != FRONTEND_TOPIC_DIAGNOSTICS for _, _, topic in signals)

            # Transition False -> True broadcasts unscoped diagnostics immediately.
            signals.clear()
            transport_diag["seconds_since_any_answer"] = 1.0
            coord._notify_room_listeners("slave_2")
            assert (entry.entry_id, None, FRONTEND_TOPIC_DIAGNOSTICS) in signals
            await _flush_coalesced()
            assert bath_conn.events[-1][1]["gateway_connected"] is True
        finally:
            unsub_bath()
            unsub_sig()

    async def test_room_scoping_on_registered_widget_subscriptions(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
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
        hum_setting = next(
            f
            for f in settings_conn.events[-1][1]["humidity_settings"]
            if f["key"] == "humidity_starting_point"
        )
        assert hum_setting["value"] == 60
        unsub_room()
        unsub_settings()
        unsub_meta()
        _assert_no_subscription_leaks(hass, stop_listeners_before)


class TestWsCommandsAndSchemas:
    async def test_all_ws_commands_registered_and_removed_commands_absent(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        expected_commands = {
            WS_TYPE_DASHBOARD_CONFIG,
            WS_TYPE_START_SELF_TEST,
            WS_TYPE_CANCEL_SELF_TEST,
            WS_TYPE_START_UNIT_PAIRING,
            WS_TYPE_CANCEL_UNIT_PAIRING,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            WS_TYPE_UNBIND_UNIT,
            WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
            WS_TYPE_REBOOT_GATEWAY,
            WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            WS_TYPE_SET_UNIT_SETTINGS,
            WS_TYPE_SYNC_DEVICE_SETTINGS,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            WS_TYPE_REFRESH_SCHEDULE,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            WS_TYPE_DELETE_SCHEDULE_POINT,
            WS_TYPE_CLEAR_SCHEDULE,
            WS_TYPE_COPY_SCHEDULE,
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
            WS_TYPE_UNIT_SCHEDULE,
            WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
            WS_TYPE_DEVICE_CONFIG_HUB,
            WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
            WS_TYPE_FILTER_MAINTENANCE,
            WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
            WS_TYPE_SYSTEM_HEALTH,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
        }
        meltem_commands = {cmd for cmd in ws_handlers if cmd.startswith(f"{DOMAIN}/")}
        assert meltem_commands == expected_commands
        assert "meltem_ventilation/maintenance_overview" not in ws_handlers
        assert "meltem_ventilation/subscribe_maintenance_overview" not in ws_handlers
        assert "meltem_ventilation/log_filter_change" not in ws_handlers

    async def test_widget_command_specs_match_builder_signatures_and_schemas(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        seen_commands = {
            WS_TYPE_DASHBOARD_CONFIG,
            WS_TYPE_START_SELF_TEST,
            WS_TYPE_CANCEL_SELF_TEST,
            WS_TYPE_START_UNIT_PAIRING,
            WS_TYPE_CANCEL_UNIT_PAIRING,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            WS_TYPE_UNBIND_UNIT,
            WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
            WS_TYPE_REBOOT_GATEWAY,
            WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            WS_TYPE_SET_UNIT_SETTINGS,
            WS_TYPE_SYNC_DEVICE_SETTINGS,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            WS_TYPE_REFRESH_SCHEDULE,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            WS_TYPE_DELETE_SCHEDULE_POINT,
            WS_TYPE_CLEAR_SCHEDULE,
            WS_TYPE_COPY_SCHEDULE,
        }

        ack_schema = ws_handlers[WS_TYPE_ACKNOWLEDGE_FILTER_CHECK][1]
        assert (
            ack_schema(
                {
                    "id": 1,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "entry_id": "e1",
                }
            )["type"]
            == WS_TYPE_ACKNOWLEDGE_FILTER_CHECK
        )
        with pytest.raises(vol.Invalid):
            ack_schema({"id": 1, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK})

        start_schema = ws_handlers[WS_TYPE_START_SELF_TEST][1]
        assert (
            start_schema(
                {"id": 1, "type": WS_TYPE_START_SELF_TEST, "entry_id": "e1", "unit": "slave_2"}
            )["type"]
            == WS_TYPE_START_SELF_TEST
        )
        with pytest.raises(vol.Invalid):
            start_schema({"id": 1, "type": WS_TYPE_START_SELF_TEST, "unknown": "x"})

        cancel_schema = ws_handlers[WS_TYPE_CANCEL_SELF_TEST][1]
        assert (
            cancel_schema({"id": 1, "type": WS_TYPE_CANCEL_SELF_TEST, "entry_id": "e1"})["type"]
            == WS_TYPE_CANCEL_SELF_TEST
        )
        with pytest.raises(vol.Invalid):
            cancel_schema({"id": 1, "type": WS_TYPE_CANCEL_SELF_TEST, "unit": "slave_2"})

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
            assert not spec.scope_to_room or spec.include_unit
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
                valid_msg: dict[str, object] = {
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

        meltem_commands = {cmd for cmd in ws_handlers if cmd.startswith(f"{DOMAIN}/")}
        assert seen_commands == meltem_commands

    async def test_climate_history_meta_schema_validates_scope(self, hass: HomeAssistant) -> None:
        register_ws_commands(hass)
        for cmd_type in (WS_TYPE_CLIMATE_HISTORY_META, WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META):
            meta_schema = hass.data[WS_DOMAIN][cmd_type][1]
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
        de_overview = ws_call(
            hass, WS_TYPE_DASHBOARD_CONFIG, msg_id=5, view="overview", language="de"
        )
        assert "views" in full
        assert whitespace_full == full
        assert "sections" in view
        assert view["title"] == "Living"
        assert section["type"] == "grid"
        assert "sections" not in section
        assert section["cards"][0]["type"] == "custom:meltem-house-control-card"
        assert de_overview["title"] == "Übersicht"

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
            (
                WS_TYPE_UNIT_SCHEDULE,
                WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
                {"unit": "slave_2"},
                "unit_key",
                "slave_2",
            ),
            (
                WS_TYPE_DEVICE_CONFIG_HUB,
                WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
                {},
                "found",
                True,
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
        expected_val: object,
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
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
        assert _without_server_clock(conn.events[-1][1]) == _without_server_clock(result)
        unsub()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_multi_gateway_ws_commands_resolve_second_gateway(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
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
        _assert_no_subscription_leaks(hass, stop_listeners_before)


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
            WS_TYPE_CANCEL_SELF_TEST,
            WS_TYPE_START_SELF_TEST,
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

    async def test_device_config_ws_mutations_and_error_paths(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            port="/dev/serial/by-id/usb-secret-port",
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        admin_conn = FakeWsConnection(is_admin=True)

        async def _call(msg_id: int, cmd_type: str, **payload: object) -> None:
            handler, schema = ws_handlers[cmd_type]
            handler(hass, admin_conn, schema({"id": msg_id, "type": cmd_type, **payload}))
            await hass.async_block_till_done()

        # Schema validation checks on new mutations.
        set_schema = ws_handlers[WS_TYPE_SET_UNIT_SETTINGS][1]
        for bad_settings in (
            {},
            {"   ": 1},
            {"bad\nkey": 1},
            {"keypad_low_airflow": float("nan")},
            {"keypad_low_airflow": "20"},
            {f"k{i}": i for i in range(65)},
        ):
            with pytest.raises(vol.Invalid):
                set_schema(
                    {
                        "id": 1,
                        "type": WS_TYPE_SET_UNIT_SETTINGS,
                        "unit": "slave_2",
                        "settings": bad_settings,
                    }
                )
        sync_schema = ws_handlers[WS_TYPE_SYNC_DEVICE_SETTINGS][1]
        with pytest.raises(vol.Invalid):
            sync_schema({"id": 1, "type": WS_TYPE_SYNC_DEVICE_SETTINGS, "include_schedule": "yes"})
        copy_settings_schema = ws_handlers[WS_TYPE_COPY_DEVICE_SETTINGS][1]
        bad_copy_cases: tuple[dict[str, object], ...] = (
            {"target_units": "slave_3"},
            {"target_units": []},
            {"target_units": ["slave_3"], "groups": "keypad"},
            {"target_units": ["slave_3"], "groups": []},
            {"target_units": ["slave_3"], "groups": ["nonexistent"]},
        )
        for bad_copy in bad_copy_cases:
            with pytest.raises(vol.Invalid):
                copy_settings_schema(
                    {
                        "id": 1,
                        "type": WS_TYPE_COPY_DEVICE_SETTINGS,
                        "source_unit": "slave_2",
                        **bad_copy,
                    }
                )
        save_schema = ws_handlers[WS_TYPE_SAVE_SCHEDULE_POINT][1]
        for bad_save in (
            {"days": [], "hour": 7, "minute": 0, "mode": "low"},
            {"days": [7], "hour": 7, "minute": 0, "mode": "low"},
            {"days": [0], "hour": 24, "minute": 0, "mode": "low"},
            {"days": [0], "hour": 7, "minute": 60, "mode": "low"},
            {"days": [0], "hour": 7, "minute": 0, "mode": "bogus"},
            {"days": [0], "hour": 7, "minute": 0, "mode": "manual", "supply_airflow": True},
        ):
            with pytest.raises(vol.Invalid):
                save_schema(
                    {"id": 1, "type": WS_TYPE_SAVE_SCHEDULE_POINT, "unit": "slave_2", **bad_save}
                )

        # 1. set_unit_settings: success, invalid unit, HomeAssistantError, unexpected error.
        async def _fake_set(room_key: str, settings: Mapping[str, object]) -> dict[str, object]:
            assert room_key == "slave_2"
            return dict(settings)

        monkeypatch.setattr(coord, "async_set_unit_settings", _fake_set)
        await _call(
            1,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="slave_2",
            settings={
                "keypad_low_airflow": 15,
                "temperature_program_min_supply_temp": 18.5,
                "standby_close_flaps": True,
            },
        )
        assert admin_conn.results[-1] == (
            1,
            {
                "unit_key": "slave_2",
                "applied": {
                    "keypad_low_airflow": 15,
                    "temperature_program_min_supply_temp": 18.5,
                    "standby_close_flaps": True,
                },
            },
        )

        await _call(
            2,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="missing",
            settings={"keypad_low_airflow": 15},
            language="de",
        )
        assert admin_conn.errors[-1] == (2, "invalid_unit", "Meltem-Gerät nicht gefunden")

        async def _raise_ha_err(*_args: object, **_kwargs: object) -> object:
            raise HomeAssistantError("Write failed on /dev/serial/by-id/usb-secret-port")

        monkeypatch.setattr(coord, "async_set_unit_settings", _raise_ha_err)
        await _call(
            3,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="slave_2",
            settings={"keypad_low_airflow": 15},
        )
        assert admin_conn.errors[-1][0] == 3
        assert admin_conn.errors[-1][1] == "action_failed"
        assert "usb-secret-port" not in admin_conn.errors[-1][2]

        async def _raise_boom(*_args: object, **_kwargs: object) -> object:
            raise RuntimeError("boom /dev/serial/by-id/usb-secret-port")

        monkeypatch.setattr(coord, "async_set_unit_settings", _raise_boom)
        with caplog.at_level("ERROR"):
            await _call(
                4,
                WS_TYPE_SET_UNIT_SETTINGS,
                unit="slave_2",
                settings={"keypad_low_airflow": 15},
                language="de",
            )
        assert admin_conn.errors[-1] == (4, "unknown_error", "Unbekannter Fehler")

        # 2. sync_device_settings: whole-house + secret redaction + malformed fallback.
        async def _fake_sync(
            *, unit: str | None = None, include_schedule: bool = False
        ) -> dict[str, object]:
            assert unit is None
            assert include_schedule is True
            return {
                "synced_rooms": ["slave_2", "slave_3"],
                "synced_tags": 14,
                "synced_schedules": 2,
                "errors": {"slave_3": "Timeout on /dev/serial/by-id/usb-secret-port"},
            }

        monkeypatch.setattr(coord, "async_sync_device_settings", _fake_sync)
        await _call(5, WS_TYPE_SYNC_DEVICE_SETTINGS, include_schedule=True)
        sync_res = cast(dict[str, Any], admin_conn.results[-1][1])
        assert sync_res["synced_rooms"] == ["slave_2", "slave_3"]
        assert sync_res["synced_tags"] == 14
        assert sync_res["synced_schedules"] == 2
        assert "usb-secret-port" not in sync_res["errors"]["slave_3"]

        async def _fake_sync_unit(
            *, unit: str | None = None, include_schedule: bool = False
        ) -> dict[str, object]:
            assert unit == "slave_2"
            assert include_schedule is False
            return {"synced_rooms": "bad", "synced_tags": True, "synced_schedules": None}

        monkeypatch.setattr(coord, "async_sync_device_settings", _fake_sync_unit)
        await _call(6, WS_TYPE_SYNC_DEVICE_SETTINGS, unit="slave_2", include_schedule=False)
        assert admin_conn.results[-1][1] == {
            "synced_rooms": [],
            "synced_tags": 0,
            "synced_schedules": 0,
            "errors": {},
        }

        # 3. copy_device_settings: group filter, deduplication, invalid target, self-target.
        copy_calls: list[tuple[str, list[str], list[str] | None]] = []

        async def _fake_copy_settings(
            source_key: str,
            target_keys: list[str],
            *,
            setting_keys: list[str] | None = None,
        ) -> list[CopyDeviceSettingsUnitResult]:
            copy_calls.append((source_key, list(target_keys), setting_keys))
            return [
                CopyDeviceSettingsUnitResult(
                    room_key=target_keys[0],
                    copied=("keypad_low_airflow",),
                    skipped=("keypad_medium_airflow",),
                    clamped=(),
                    unsupported=("keypad_key4_supply_airflow",),
                    aborted=False,
                )
            ]

        monkeypatch.setattr(coord, "async_copy_device_settings", _fake_copy_settings)
        await _call(
            7,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_3", "slave_3"],
            groups=["keypad"],
        )
        assert copy_calls[-1][0] == "slave_2"
        assert copy_calls[-1][1] == ["slave_3"]
        assert copy_calls[-1][2] is not None and "keypad_low_airflow" in copy_calls[-1][2]
        copy_res = cast(dict[str, Any], admin_conn.results[-1][1])
        assert copy_res["results"][0]["unit"] == "slave_3"

        await _call(
            71,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_3"],
        )
        assert copy_calls[-1][2] is None

        await _call(
            8,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_2"],
            language="de",
        )
        assert admin_conn.errors[-1] == (
            8,
            "invalid_input",
            "Quell- und Zielgerät dürfen nicht identisch sein",
        )

        await _call(
            9,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["missing"],
        )
        assert admin_conn.errors[-1][1] == "invalid_unit"
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_schedule_ws_mutations_and_error_paths(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        admin_conn = FakeWsConnection(is_admin=True)

        async def _call(msg_id: int, cmd_type: str, **payload: object) -> None:
            handler, schema = ws_handlers[cmd_type]
            handler(hass, admin_conn, schema({"id": msg_id, "type": cmd_type, **payload}))
            await hass.async_block_till_done()

        pt = ScheduleSwitchPoint(
            slot=0,
            day_of_week=1,
            hour=7,
            minute=30,
            mode="manual",
            supply_airflow=40,
            extract_airflow=40,
        )

        async def _fake_refresh(room_key: str) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            return [pt]

        monkeypatch.setattr(coord, "async_refresh_schedule", _fake_refresh)
        await _call(10, WS_TYPE_REFRESH_SCHEDULE, unit="slave_2")
        assert admin_conn.results[-1][1]["points"] == [
            {
                "slot": 0,
                "day_of_week": 1,
                "hour": 7,
                "minute": 30,
                "mode": "manual",
                "supply_airflow": 40,
                "extract_airflow": 40,
            }
        ]

        added_batches: list[list[ScheduleSwitchPoint]] = []

        async def _fake_add(
            room_key: str, points: list[ScheduleSwitchPoint]
        ) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            added_batches.append(list(points))
            return [pt]

        edited_calls: list[tuple[int, ScheduleSwitchPoint, tuple[int, int, int] | None]] = []

        async def _fake_edit(
            room_key: str,
            slot: int,
            point: ScheduleSwitchPoint,
            *,
            expected_timestamp: tuple[int, int, int] | None = None,
        ) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            edited_calls.append((slot, point, expected_timestamp))
            return [point]

        monkeypatch.setattr(coord, "async_add_schedule_points", _fake_add)
        monkeypatch.setattr(coord, "async_edit_schedule_point", _fake_edit)

        await _call(
            11,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            days=[0, 2],
            hour=7,
            minute=0,
            mode="low",
        )
        assert [p.day_of_week for p in added_batches[-1]] == [0, 2]

        await _call(
            12,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            days=[1],
            hour=8,
            minute=15,
            mode="manual",
            supply_airflow=45,
            extract_airflow=45,
            expected_day=1,
            expected_hour=7,
            expected_minute=30,
        )
        assert edited_calls[-1][0] == 0
        assert edited_calls[-1][2] == (1, 7, 30)

        await _call(
            13,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            days=[0, 1],
            hour=8,
            minute=0,
            mode="low",
            language="de",
        )
        assert admin_conn.errors[-1] == (
            13,
            "invalid_input",
            "Beim Bearbeiten eines Schaltpunkts muss genau ein Wochentag angegeben werden",
        )

        await _call(
            14,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            days=[1],
            hour=8,
            minute=0,
            mode="low",
            expected_day=1,
            language="en",
        )
        assert admin_conn.errors[-1] == (
            14,
            "invalid_input",
            "Provide expected day, hour, and minute together",
        )

        deleted_calls: list[tuple[int, tuple[int, int, int] | None]] = []

        async def _fake_delete(
            room_key: str,
            slot: int,
            *,
            expected_timestamp: tuple[int, int, int] | None = None,
        ) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            deleted_calls.append((slot, expected_timestamp))
            return []

        monkeypatch.setattr(coord, "async_delete_schedule_point", _fake_delete)
        await _call(
            15,
            WS_TYPE_DELETE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            expected_day=1,
            expected_hour=8,
            expected_minute=15,
        )
        assert deleted_calls[-1] == (0, (1, 8, 15))
        assert admin_conn.results[-1][1]["points"] == []

        await _call(
            16,
            WS_TYPE_DELETE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            expected_hour=8,
        )
        assert admin_conn.errors[-1][1] == "invalid_input"

        async def _fake_clear(room_key: str) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            return []

        monkeypatch.setattr(coord, "async_clear_schedule", _fake_clear)
        await _call(17, WS_TYPE_CLEAR_SCHEDULE, unit="slave_2")
        assert admin_conn.results[-1][1]["points"] == []

        async def _fake_copy_schedule(
            source_key: str, target_keys: list[str]
        ) -> list[CopyScheduleUnitResult]:
            assert source_key == "slave_2"
            assert target_keys == ["slave_3"]
            return [
                CopyScheduleUnitResult(
                    room_key="slave_3",
                    copied_count=2,
                    skipped=False,
                    warnings=("co2_control",),
                    rearmed=True,
                    aborted=False,
                )
            ]

        monkeypatch.setattr(coord, "async_copy_schedule", _fake_copy_schedule)
        await _call(
            18,
            WS_TYPE_COPY_SCHEDULE,
            source_unit="slave_2",
            target_units=["slave_3", "slave_3"],
        )
        assert admin_conn.results[-1][1] == {
            "source_unit": "slave_2",
            "results": [
                {
                    "unit": "slave_3",
                    "copied_count": 2,
                    "skipped": False,
                    "warnings": ["co2_control"],
                    "rearmed": True,
                    "aborted": False,
                }
            ],
        }
        await _call(
            19,
            WS_TYPE_COPY_SCHEDULE,
            source_unit="slave_2",
            target_units=["slave_2"],
        )
        assert admin_conn.errors[-1][1] == "invalid_input"
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_gateway_pairing_and_management_ws_commands(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from datetime import UTC, datetime
        from unittest.mock import AsyncMock

        from custom_components.meltem_ventilation.gateway_pairing import (
            PairingCompletionInfo,
            PairingSnapshot,
        )
        from custom_components.meltem_ventilation.models import GatewayClockStatus
        from custom_components.meltem_ventilation.units import unit_subentry

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=30, extract_air_flow=30)},
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        admin_conn = FakeWsConnection(is_admin=True)

        async def _call(msg_id: int, cmd_type: str, **fields: Any) -> None:
            handler, schema = ws_handlers[cmd_type]
            handler(hass, admin_conn, schema({"id": msg_id, "type": cmd_type, **fields}))
            await hass.async_block_till_done()

        # Schema bounds checks for unit name; pairing_code is validated in the handler without
        # echoing raw secrets in errors or logs.
        complete_schema = ws_handlers[WS_TYPE_COMPLETE_UNIT_PAIRING][1]
        with pytest.raises(vol.Invalid):
            complete_schema(
                {
                    "id": 1,
                    "type": WS_TYPE_COMPLETE_UNIT_PAIRING,
                    "name": "   ",
                    "profile": "ii_plain",
                }
            )

        secret_oversized = "VMD-22RPS44?RSECRET99?" + ("X" * 300)
        await _call(
            90,
            WS_TYPE_START_UNIT_PAIRING,
            mode="p2p",
            pairing_code=123456789,
            entry_id=entry.entry_id,
        )
        assert admin_conn.errors[-1][0] == 90
        assert admin_conn.errors[-1][1] == "invalid_input"
        assert "123456789" not in admin_conn.errors[-1][2]

        await _call(
            91,
            WS_TYPE_START_UNIT_PAIRING,
            mode="p2p",
            pairing_code=secret_oversized,
            entry_id=entry.entry_id,
        )
        assert admin_conn.errors[-1][0] == 91
        assert admin_conn.errors[-1][1] == "invalid_input"
        assert "RSECRET99" not in admin_conn.errors[-1][2]
        assert secret_oversized not in admin_conn.errors[-1][2]

        # Control characters in pairing_code are rejected with localized format error without echoing.
        from custom_components.meltem_ventilation.i18n import t

        for msg_id, bad_ctrl_code in (
            (92, "VMD-22RPS44?RCTRL01\x00"),
            (93, "VMD-22RPS44?RCTRL02\n"),
            (94, "VMD-22RPS44?RCTRL03\x7f"),
        ):
            await _call(
                msg_id,
                WS_TYPE_START_UNIT_PAIRING,
                mode="p2p",
                pairing_code=bad_ctrl_code,
                entry_id=entry.entry_id,
            )
            assert admin_conn.errors[-1][0] == msg_id
            assert admin_conn.errors[-1][1] == "invalid_input"
            assert "RCTRL" not in admin_conn.errors[-1][2]
            assert admin_conn.errors[-1][2] == t("en", "ws_errors.pairing_code_invalid_format")

        started_iso = datetime(2026, 12, 30, 12, 0, 0, tzinfo=UTC).isoformat()
        pass2_iso = datetime(2026, 12, 30, 12, 0, 45, tzinfo=UTC).isoformat()
        start_mock = AsyncMock(
            return_value=PairingSnapshot(
                status="running",
                mode="p2p",
                series_choice="auto",
                current_pass=1,
                total_passes=2,
                slave=3,
                started_at=started_iso,
            )
        )
        monkeypatch.setattr(coord, "async_start_unit_pairing", start_mock)
        await _call(
            1,
            WS_TYPE_START_UNIT_PAIRING,
            mode="p2p",
            pairing_code="VMD-22RPS44?R0A1B2C",
            series="auto",
            target_slave=3,
            entry_id=entry.entry_id,
        )
        assert admin_conn.results[-1][0] == 1
        res_start = admin_conn.results[-1][1]
        assert res_start["status"] == "running"
        assert res_start["slave"] == 3
        # Falls back to started_at + 45 s when pass_started_at is None.
        assert res_start["expires_at_utc"] == "2026-12-30T12:00:45+00:00"

        # When pass_started_at is present (e.g. pass 2), expires_at_utc uses pass_started_at + 45 s.
        start_mock.return_value = PairingSnapshot(
            status="running",
            mode="p2p",
            series_choice="auto",
            current_pass=2,
            total_passes=2,
            slave=3,
            started_at=started_iso,
            pass_started_at=pass2_iso,
        )
        await _call(
            92,
            WS_TYPE_START_UNIT_PAIRING,
            mode="broadcast",
            entry_id=entry.entry_id,
        )
        assert admin_conn.results[-1][1]["expires_at_utc"] == "2026-12-30T12:01:30+00:00"

        cancel_mock = AsyncMock(return_value=PairingSnapshot(status="cancelled", slave=3))
        monkeypatch.setattr(coord, "async_cancel_unit_pairing", cancel_mock)
        await _call(2, WS_TYPE_CANCEL_UNIT_PAIRING, entry_id=entry.entry_id)
        assert admin_conn.results[-1][1]["status"] == "cancelled"
        assert admin_conn.results[-1][1]["expires_at_utc"] is None

        # Series mismatch on complete_unit_pairing is rejected via coordinator._build_paired_unit_room.
        coord.pairing._snapshot = PairingSnapshot(
            status="awaiting_completion",
            slave=3,
            detected_series="m_wrg_ii",
        )
        coord.pairing._pending_completion = PairingCompletionInfo(
            slave=3,
            detected_series="m_wrg_ii",
            product_id=116852,
            sw_version=2584,
            sw_build_date="2022-12-07",
            app_setup_code="R0A1B2C",
        )
        await _call(
            3,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            name="Office",
            profile="s_plain",
            entry_id=entry.entry_id,
        )
        assert admin_conn.errors[-1] == (
            3,
            "invalid_input",
            "Select a valid Meltem unit model profile",
        )

        fake_sub = unit_subentry(
            {"key": "slave_3", "name": "Office", "slave": 3, "profile": "ii_fc"}
        )
        complete_mock = AsyncMock(return_value=fake_sub)
        monkeypatch.setattr(coord, "async_complete_unit_pairing", complete_mock)
        await _call(
            4,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            name="  Office  ",
            profile="ii_fc",
            entry_id=entry.entry_id,
        )
        assert admin_conn.results[-1] == (
            4,
            {"unit_key": "slave_3", "slave": 3, "name": "Office", "reloading": True},
        )
        complete_mock.assert_awaited_once_with(name="Office", profile="ii_fc")

        # Unbind existing subentry (remove_from_ha=True -> removed_from_ha & reloading True)
        # and unbind without removing from HA (remove_from_ha=False -> False).
        unbind_mock = AsyncMock()
        monkeypatch.setattr(coord, "async_unbind_unit", unbind_mock)
        await _call(5, WS_TYPE_UNBIND_UNIT, slave=2, remove_from_ha=True, entry_id=entry.entry_id)
        assert admin_conn.results[-1] == (
            5,
            {"slave": 2, "removed_from_ha": True, "reloading": True},
        )
        await _call(6, WS_TYPE_UNBIND_UNIT, slave=2, remove_from_ha=False, entry_id=entry.entry_id)
        assert admin_conn.results[-1] == (
            6,
            {"slave": 2, "removed_from_ha": False, "reloading": False},
        )

        # Sync gateway time settings returns evaluated clock summary.
        hass.config.time_zone = "Europe/Berlin"
        now_ts = int(dt_util.utcnow().timestamp())
        sync_tz_mock = AsyncMock(
            return_value=GatewayClockStatus(
                utc_timestamp=now_ts,
                local_timestamp=now_ts + 3600,
                uptime_seconds=400,
                dst_type=4,
                tz_offset_minutes=60,
            )
        )
        monkeypatch.setattr(coord, "async_sync_gateway_time_settings", sync_tz_mock)
        await _call(7, WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS, entry_id=entry.entry_id)
        tz_res = admin_conn.results[-1][1]
        assert tz_res["dst_type"] == 4
        assert tz_res["tz_offset_minutes"] == 60
        assert tz_res["dst_rule_supported"] is True

        # Soft-reboot gateway returns { rebooted: True }.
        reboot_mock = AsyncMock()
        monkeypatch.setattr(coord, "async_soft_reboot_gateway", reboot_mock)
        await _call(8, WS_TYPE_REBOOT_GATEWAY, entry_id=entry.entry_id)
        assert admin_conn.results[-1] == (8, {"rebooted": True})
        reboot_mock.assert_awaited_once()

        # Blank/whitespace entry_id is rejected on mutation commands.
        await _call(9, WS_TYPE_REBOOT_GATEWAY, entry_id="   ")
        assert admin_conn.errors[-1][0] == 9
        assert admin_conn.errors[-1][1] == "invalid_input"

        # Multiple loaded gateways require explicit entry_id for gateway mutations.
        entry2, _coord2 = attach_loaded_entry(
            hass,
            rooms=[RoomConfig(key="slave_2", name="Other", profile="ii_plain", slave=2)],
            states={},
            entry_id="second-gw-entry",
        )
        try:
            for idx, cmd_type in enumerate(
                (
                    WS_TYPE_REBOOT_GATEWAY,
                    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
                    WS_TYPE_CANCEL_UNIT_PAIRING,
                    WS_TYPE_START_SELF_TEST,
                    WS_TYPE_CANCEL_SELF_TEST,
                ),
                start=100,
            ):
                await _call(idx, cmd_type)
                assert admin_conn.errors[-1][0] == idx
                assert admin_conn.errors[-1][1] == "invalid_input"
            # Explicit entry_id still succeeds with multiple gateways loaded.
            await _call(110, WS_TYPE_REBOOT_GATEWAY, entry_id=entry.entry_id)
            assert admin_conn.results[-1] == (110, {"rebooted": True})
        finally:
            await hass.config_entries.async_unload(entry2.entry_id)
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_set_unit_settings_and_subscription_push_work_with_disabled_entities(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from homeassistant.helpers import entity_registry as er

        from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
        from custom_components.meltem_ventilation.models import ReadJobOutcome, RoomRead

        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.coordinator.async_sleep",
            lambda _seconds: asyncio.sleep(0),
        )
        register_ws_commands(hass)

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        initial_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                operation_mode="automatic",
                humidity_starting_point=60,
                humidity_min_level=20,
                humidity_max_level=80,
                co2_starting_point=800,
                co2_min_level=20,
                co2_max_level=90,
            ),
            "flow",
            "flow_control",
            "control_settings",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": initial_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ts = dt_util.utcnow()
        coord.device_config.store.set_tag(
            "slave_2", "keypad_low_airflow", 15, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_2", "standby_close_flaps", True, synced_at=ts, debounce=False
        )

        # Explicitly disable device, control, and external-input entities in the registry.
        ent_reg = er.async_get(hass)
        for domain, key in (
            ("number", "keypad_low_airflow"),
            ("switch", "standby_close_flaps"),
            ("number", "humidity_starting_point"),
            ("number", "external_input_level"),
        ):
            ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, "slave_2", key),
                config_entry=entry,
                disabled_by=er.RegistryEntryDisabler.USER,
            )

        written_tags: list[tuple[int, object]] = []
        written_controls: list[tuple[str, int]] = []
        current_hum_start = 60

        async def _write_device_setting(_room: RoomConfig, tag_id: int, value: object) -> object:
            written_tags.append((tag_id, value))
            return value

        async def _write_control_setting(_room: RoomConfig, setting_key: str, value: int) -> int:
            nonlocal current_hum_start
            written_controls.append((setting_key, value))
            if setting_key == "humidity_starting_point":
                current_hum_start = value
            return value

        async def _read_room(
            _room: RoomConfig,
            previous_state: RoomState | None = None,
            _refresh_plan: object = None,
            **_kwargs: object,
        ) -> RoomRead:
            base = previous_state or initial_state
            now = dt_util.utcnow()
            updated = replace(base, humidity_starting_point=current_hum_start).with_read_health(
                "control_settings", ReadHealth(last_attempt=now, last_successful_read=now)
            )
            return RoomRead(
                state=updated,
                outcome=ReadJobOutcome(
                    attempted_groups=frozenset({"control_settings"}),
                    recorded_groups=frozenset({"control_settings"}),
                    answered=True,
                    value_groups=frozenset({"control_settings"}),
                    unit_success_groups=frozenset({"control_settings"}),
                ),
            )

        monkeypatch.setattr(coord.client, "write_device_setting", _write_device_setting)
        monkeypatch.setattr(coord.client, "write_control_setting", _write_control_setting)
        monkeypatch.setattr(coord.client, "read_room", _read_room)

        # Subscribe to unit_settings as admin before writing.
        sub_conn = FakeWsConnection(is_admin=True)
        _, unsub = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SETTINGS, conn=sub_conn, msg_id=1, unit="slave_2"
        )
        initial = sub_conn.events[-1][1]
        assert initial["can_manage"] is True
        assert initial["device_settings"]["keypad_low_airflow"]["enabled"] is True
        assert initial["device_settings"]["keypad_low_airflow"]["entity_id"] is None
        assert initial["device_switches"]["standby_close_flaps"]["enabled"] is True
        assert initial["device_switches"]["standby_close_flaps"]["entity_id"] is None
        assert initial["humidity_settings"][0]["enabled"] is True
        assert initial["humidity_settings"][0]["entity_id"] is None
        assert initial["external_input_enabled"] is False

        # Admin write via set_unit_settings succeeds and pushes updated values to subscriber.
        admin_conn = FakeWsConnection(is_admin=True)
        handler, schema = hass.data[WS_DOMAIN][WS_TYPE_SET_UNIT_SETTINGS]
        msg = schema(
            {
                "id": 2,
                "type": WS_TYPE_SET_UNIT_SETTINGS,
                "unit": "slave_2",
                "settings": {
                    "keypad_low_airflow": 20,
                    "standby_close_flaps": False,
                    "humidity_starting_point": 65,
                },
            }
        )
        handler(hass, admin_conn, msg)
        await hass.async_block_till_done()
        await _flush_coalesced()

        assert admin_conn.results[-1] == (
            2,
            {
                "unit_key": "slave_2",
                "applied": {
                    "keypad_low_airflow": 20,
                    "standby_close_flaps": False,
                    "humidity_starting_point": 65,
                },
            },
        )
        assert len(written_tags) == 2
        assert written_controls == [("humidity_starting_point", 65)]
        assert len(sub_conn.events) >= 2
        latest = sub_conn.events[-1][1]
        assert latest["device_settings"]["keypad_low_airflow"]["value"] == 20
        assert latest["device_settings"]["keypad_low_airflow"]["entity_id"] is None
        assert latest["device_settings"]["keypad_low_airflow"]["write_status"] == "confirmed"
        assert latest["device_switches"]["standby_close_flaps"]["value"] is False
        assert latest["device_switches"]["standby_close_flaps"]["entity_id"] is None
        assert latest["humidity_settings"][0]["value"] == 65
        assert latest["humidity_settings"][0]["entity_id"] is None
        assert latest["humidity_settings"][0]["write_status"] == "confirmed"
        assert latest["external_input_enabled"] is False

        # Non-admin write stays rejected as unauthorized.
        user_conn = FakeWsConnection(is_admin=False)
        with pytest.raises(Unauthorized):
            handler(hass, user_conn, msg)

        unsub()
        await hass.config_entries.async_unload(entry.entry_id)
