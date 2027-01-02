"""Tests for frontend WebSocket push subscriptions, command schemas, and registry."""

from __future__ import annotations

import inspect
from dataclasses import replace
from typing import Any, cast

import probatio as vol
import pytest
from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CoreState, HomeAssistant, callback
from homeassistant.helpers.dispatcher import DATA_DISPATCHER, async_dispatcher_connect

from custom_components.meltem_ventilation.const import (
    DOMAIN,
)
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
    WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
    WS_TYPE_DELETE_SCHEDULE_POINT,
    WS_TYPE_DEVICE_CONFIG_HUB,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_INTEGRATION_SETTINGS,
    WS_TYPE_REBOOT_GATEWAY,
    WS_TYPE_REFRESH_SCHEDULE,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    WS_TYPE_SAVE_SCHEDULE_POINT,
    WS_TYPE_SET_INTEGRATION_SETTINGS,
    WS_TYPE_SET_UNIT_SETTINGS,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_START_UNIT_PAIRING,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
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
    FRONTEND_TOPIC_CLIMATE,
    FRONTEND_TOPIC_CONFIG,
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_FILTERS,
    FRONTEND_TOPIC_FLOW,
    FRONTEND_TOPIC_GATEWAY,
    FRONTEND_TOPIC_HEALTH,
    FRONTEND_TOPIC_ROOM,
    FRONTEND_TOPIC_SCHEDULE,
    FRONTEND_TOPIC_SETTINGS,
    get_frontend_broker,
)
from custom_components.meltem_ventilation.frontend.widgets import resolve_unit_entity_ids
from custom_components.meltem_ventilation.frontend.ws_api import (
    STATIC_WS_COMMANDS,
    WIDGET_COMMAND_SPECS,
    AccessLevel,
    register_ws_commands,
)
from custom_components.meltem_ventilation.models import (
    RoomConfig,
    RoomState,
)

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    ws_call,
    ws_subscribe,
)
from ._frontend_ws_helpers import (
    _assert_no_subscription_leaks,
    _flush_coalesced,
    _stop_listener_count,
    _subscribe_payload,
    _without_server_clock,
)
from .common import with_fresh_read_groups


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
                "today_minute_of_day": 1200 + tick["count"],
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

    async def test_fine_grained_topics_isolate_ten_second_airflow_polls(
        self, hass: HomeAssistant
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        # At least 10 of 11 widget specs must use narrowed topic sets instead of ALL_SUBSCRIPTION_TOPICS.
        narrowed = [spec for spec in WIDGET_COMMAND_SPECS if spec.topics != ALL_SUBSCRIPTION_TOPICS]
        assert len(narrowed) >= 10

        non_flow_widgets = {
            WS_TYPE_SYSTEM_HEALTH,
            WS_TYPE_INTEGRATION_SETTINGS,
            WS_TYPE_UNIT_SETTINGS,
            WS_TYPE_UNIT_SCHEDULE,
            WS_TYPE_DEVICE_CONFIG_HUB,
            WS_TYPE_FILTER_MAINTENANCE,
        }
        for spec in WIDGET_COMMAND_SPECS:
            if spec.ws_type in non_flow_widgets:
                assert FRONTEND_TOPIC_FLOW not in spec.topics, spec.ws_type

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                days_until_filter_change=120,
                humidity_starting_point=55,
                error_status=False,
            ),
            "flow",
            "status",
            "filter",
            "control_settings",
        )
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag=transport_diag,
        )

        # Subscribe to airflow-dependent AND airflow-isolated widgets.
        house_conn, unsub_house = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, msg_id=1)
        health_conn, unsub_health = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH, conn=FakeWsConnection(is_admin=True), msg_id=2
        )
        int_conn, unsub_int = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
            conn=FakeWsConnection(is_admin=True),
            msg_id=3,
        )
        settings_conn, unsub_settings = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SETTINGS, msg_id=4, unit="slave_2"
        )
        sched_conn, unsub_sched = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE, msg_id=5, unit="slave_2"
        )
        hub_conn, unsub_hub = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB, msg_id=6)
        filter_conn, unsub_filter = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE, msg_id=7
        )

        # Mutate state across domains, then emit ONLY a 10 s FLOW poll signal.
        coord.data["slave_2"] = replace(
            state,
            supply_air_flow=60,
            extract_air_flow=60,
            days_until_filter_change=90,
            humidity_starting_point=65,
            error_status=True,
        )
        coord.device_config.store.set_tag("slave_2", "intensive_airflow", 90, debounce=False)
        coord.device_config.store.set_schedule("slave_2", (), debounce=False)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_FLOW
        )
        await _flush_coalesced()

        assert len(house_conn.events) == 2
        assert len(health_conn.events) == 1
        assert len(int_conn.events) == 1
        assert len(settings_conn.events) == 1
        assert len(sched_conn.events) == 1
        assert len(hub_conn.events) == 1
        assert len(filter_conn.events) == 1

        # FILTERS signal wakes filter_maintenance (and house), NOT settings/schedule/health.
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_FILTERS
        )
        await _flush_coalesced()
        assert len(filter_conn.events) == 2
        assert len(settings_conn.events) == 1
        assert len(sched_conn.events) == 1
        assert len(health_conn.events) == 1

        # SETTINGS signal wakes unit_settings & device_config_hub, NOT schedule or health.
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_SETTINGS
        )
        await _flush_coalesced()
        assert len(settings_conn.events) == 2
        assert len(hub_conn.events) == 2
        assert len(sched_conn.events) == 1
        assert len(health_conn.events) == 1

        # SCHEDULE signal wakes unit_schedule without waking health.
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_SCHEDULE
        )
        await _flush_coalesced()
        assert len(sched_conn.events) == 2
        assert len(health_conn.events) == 1

        # HEALTH signal wakes system_health and integration_settings.
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_HEALTH
        )
        await _flush_coalesced()
        assert len(health_conn.events) == 2
        assert len(int_conn.events) == 1  # Semantic digest unchanged on integration_settings.

        # GATEWAY signal reaches every widget when gateway state changes.
        assert FRONTEND_TOPIC_CLIMATE not in health_conn.events[-1][1]
        assert FRONTEND_TOPIC_GATEWAY in next(
            spec.topics for spec in WIDGET_COMMAND_SPECS if spec.ws_type == WS_TYPE_SYSTEM_HEALTH
        )
        assert FRONTEND_TOPIC_SCHEDULE in next(
            spec.topics for spec in WIDGET_COMMAND_SPECS if spec.ws_type == WS_TYPE_UNIT_SCHEDULE
        )

        for unsub in (
            unsub_house,
            unsub_health,
            unsub_int,
            unsub_settings,
            unsub_sched,
            unsub_hub,
            unsub_filter,
        ):
            unsub()
        _assert_no_subscription_leaks(hass, stop_listeners_before)

    async def test_frontend_broker_coalesces_cross_client_builds_and_isolates_admin_roles(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        stop_listeners_before = _stop_listener_count(hass)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40), "flow", "status"
        )
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag=transport_diag,
        )
        coord._last_job_error = None

        # Spy on build_system_health_response via the registered spec builder.
        health_spec = next(
            spec for spec in WIDGET_COMMAND_SPECS if spec.ws_type == WS_TYPE_SYSTEM_HEALTH
        )
        original_builder = health_spec.builder
        build_calls: list[tuple[bool, str | None]] = []

        def _counting_builder(hass_arg: HomeAssistant, **kwargs: Any) -> dict[str, Any]:
            build_calls.append((bool(kwargs.get("is_admin")), kwargs.get("language")))
            return cast(dict[str, Any], original_builder(hass_arg, **kwargs))

        patched_specs = tuple(
            replace(spec, builder=_counting_builder)
            if spec.ws_type == WS_TYPE_SYSTEM_HEALTH
            else spec
            for spec in WIDGET_COMMAND_SPECS
        )
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.frontend.ws_api.WIDGET_COMMAND_SPECS",
            patched_specs,
        )
        hass.data.get(WS_DOMAIN, {}).pop(WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH, None)

        # 3 non-admin EN tabs + 2 admin EN tabs + 1 non-admin DE tab = 6 clients, 3 shared streams!
        user_en_1, unsub_u1 = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
            conn=FakeWsConnection(is_admin=False),
            msg_id=1,
            language="en",
        )
        user_en_2, unsub_u2 = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
            conn=FakeWsConnection(is_admin=False),
            msg_id=2,
            language="en",
        )
        user_en_3, unsub_u3 = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
            conn=FakeWsConnection(is_admin=False),
            msg_id=3,
            language="en",
        )
        admin_en_1, unsub_a1 = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
            conn=FakeWsConnection(is_admin=True),
            msg_id=4,
            language="en",
        )
        admin_en_2, unsub_a2 = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
            conn=FakeWsConnection(is_admin=True),
            msg_id=5,
            language="en",
        )
        user_de_1, unsub_de = ws_subscribe(
            hass,
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
            conn=FakeWsConnection(is_admin=False),
            msg_id=6,
            language="de",
        )

        broker = get_frontend_broker(hass, entry.entry_id)
        assert broker.entry_id == entry.entry_id
        assert broker.subscriber_count == 6
        assert broker.stream_count == 3

        # Mutate state and fire a single HEALTH broadcast -> builds ONCE per unique stream (3, not 6!).
        build_calls.clear()
        coord.data["slave_2"] = replace(state, error_status=True)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_HEALTH
        )
        await _flush_coalesced()

        assert len(build_calls) == 3
        assert build_calls.count((False, "en")) == 1
        assert build_calls.count((True, "en")) == 1
        assert build_calls.count((False, "de")) == 1

        # All 6 tabs received the push with strict admin vs non-admin separation.
        for conn in (user_en_1, user_en_2, user_en_3, user_de_1):
            assert len(conn.events) == 2
            assert conn.events[-1][1]["integration_url"] is None
            assert conn.events[-1][1]["can_manage_gateway"] is False
        for conn in (admin_en_1, admin_en_2):
            assert len(conn.events) == 2
            assert conn.events[-1][1]["integration_url"] is not None
            assert conn.events[-1][1]["can_manage_gateway"] is True

        # Revoking admin on admin_en_1 migrates ONLY admin_en_1 to the non-admin stream.
        admin_en_1.user.is_admin = False
        coord.data["slave_2"] = replace(state, error_status=False)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_HEALTH
        )
        await _flush_coalesced()
        assert admin_en_1.events[-1][1]["can_manage_gateway"] is False
        assert admin_en_2.events[-1][1]["can_manage_gateway"] is True
        assert broker.stream_count == 3

        # Dead socket auto-unsubscribes after repeated send failures without harming sibling tabs.
        user_en_3._fail_send = True
        for idx in range(subscriptions._MAX_CONSECUTIVE_SEND_FAILURES):
            transport_diag["consecutive_timeouts"] = idx + 1
            async_notify_frontend_update(
                hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_HEALTH
            )
            await _flush_coalesced()
        assert 3 not in user_en_3.subscriptions
        assert broker.subscriber_count == 5
        assert len(user_en_1.events) > 2

        for unsub in (unsub_u1, unsub_u2, unsub_u3, unsub_a1, unsub_a2, unsub_de):
            unsub()
        _assert_no_subscription_leaks(hass, stop_listeners_before)


class TestWsCommandsAndSchemas:
    async def test_all_ws_commands_registered_and_removed_commands_absent(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        expected_commands = {
            WS_TYPE_DASHBOARD_CONFIG,
            WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
            WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
            WS_TYPE_START_SELF_TEST,
            WS_TYPE_CANCEL_SELF_TEST,
            WS_TYPE_START_UNIT_PAIRING,
            WS_TYPE_CANCEL_UNIT_PAIRING,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            WS_TYPE_UNBIND_UNIT,
            WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
            WS_TYPE_REBOOT_GATEWAY,
            WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            WS_TYPE_SET_INTEGRATION_SETTINGS,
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
            WS_TYPE_INTEGRATION_SETTINGS,
            WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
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
            WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
            WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
            WS_TYPE_START_SELF_TEST,
            WS_TYPE_CANCEL_SELF_TEST,
            WS_TYPE_START_UNIT_PAIRING,
            WS_TYPE_CANCEL_UNIT_PAIRING,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            WS_TYPE_UNBIND_UNIT,
            WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
            WS_TYPE_REBOOT_GATEWAY,
            WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            WS_TYPE_SET_INTEGRATION_SETTINGS,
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

        # Verify declarative AccessLevel specs align with require_admin property.
        for static_spec in STATIC_WS_COMMANDS:
            assert static_spec.require_admin is (static_spec.access_level is AccessLevel.ADMIN)
        for widget_spec in WIDGET_COMMAND_SPECS:
            assert widget_spec.require_admin is (widget_spec.access_level is AccessLevel.ADMIN)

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
