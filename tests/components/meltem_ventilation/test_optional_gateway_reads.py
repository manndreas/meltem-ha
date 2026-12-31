"""Tests for optional gateway and external-input reads on the coordinator."""

from __future__ import annotations

import asyncio
from contextlib import suppress
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Final, Never
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import issue_registry as ir
from homeassistant.util import dt as dt_util
from modbus_connection import ModbusTimeoutError

from custom_components.meltem_ventilation.const import (
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    EXTERNAL_INPUT_REFRESH_SECONDS,
    EXTERNAL_INPUT_STALE_SECONDS,
    GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
    GATEWAY_DIAGNOSTIC_STALE_SECONDS,
    OPTIONAL_READ_RETRY_SECONDS,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTERNAL_INPUT_LEVEL,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_MODE_STATUS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.coordinator import (
    ROOM_UNAVAILABLE_AFTER_FAILURES,
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.gateway_reads import (
    OnDemandReads,
    OptionalGatewayRead,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    MeltemReadQuarantinedError,
)
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomState,
)
from custom_components.meltem_ventilation.new_units import (
    NEW_UNIT_CHECK_FIRST_DELAY_SECONDS,
    NEW_UNIT_CHECK_SECONDS,
    NewUnitIssue,
)
from custom_components.meltem_ventilation.write_confirmation import EXTERNAL_INPUT_WRITE_PREFIX

from ._coordinator_test_helpers import (
    ROOM_1 as _ROOM_1,
)
from ._coordinator_test_helpers import (
    ROOM_2 as _ROOM_2,
)
from ._coordinator_test_helpers import (
    build_polling_coordinator as _build,
)
from ._coordinator_test_helpers import (
    due_job as _due_job,
)
from ._coordinator_test_helpers import (
    read_ok as _read_ok,
)
from ._coordinator_test_helpers import (
    real_client_coordinator,
)
from ._coordinator_test_helpers import (
    set_jobs_due as _set_jobs_due,
)
from ._coordinator_test_helpers import (
    with_health as _with_health,
)
from ._coordinator_test_helpers import (
    write_status as _write_status,
)
from .common import (
    TEST_GATEWAY_MAC as _TEST_GATEWAY_MAC,
)
from .common import (
    make_read_result as _read_result,
)
from .common import (
    run_job,
    run_tick,
    skip_startup,
    transport_failure_count,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")

_EXTERNAL_INPUT_LEVEL_WRITE: Final = f"{EXTERNAL_INPUT_WRITE_PREFIX}external_input_level"


def _park_room_jobs(
    coordinator: MeltemDataUpdateCoordinator,
    clock: SimpleNamespace,
    *,
    seed_data: bool = True,
    disable_unit_list: bool = False,
) -> None:
    """Seed room state and defer regular poll jobs so only optional reads are due."""

    if seed_data:
        coordinator.data = {room.key: RoomState(target_level=30) for room in coordinator.rooms}
    skip_startup(coordinator)
    _set_jobs_due(coordinator, clock.now + 99_999)
    if disable_unit_list:
        coordinator.set_optional_gateway_read_enabled("unit_list", "new_unit_issue", False)


async def _assert_disable_or_shutdown_cancels_gateway_read(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    *,
    read_key: str,
    consumer: str,
    client_method: str,
    shutdown: bool,
) -> None:
    """Assert that disabling or shutting down cancels an in-flight optional gateway read."""

    coordinator, client = _build(hass)
    started = asyncio.Event()
    cancelled = asyncio.Event()

    async def wait_for_response() -> Never:
        started.set()
        try:
            await asyncio.Future()
        except asyncio.CancelledError:
            cancelled.set()
            raise
        raise AssertionError("unreachable")

    monkeypatch.setattr(client, client_method, wait_for_response)
    coordinator.set_optional_gateway_read_enabled(read_key, consumer, True)
    refresh = asyncio.create_task(run_tick(coordinator))
    try:
        await started.wait()
        assert coordinator._gateway_lock.locked()
        if shutdown:
            await coordinator.async_shutdown()
        else:
            coordinator.set_optional_gateway_read_enabled(read_key, consumer, False)
        result = await refresh
        assert cancelled.is_set()
        assert result["unit_1"].target_level == 42
        assert not coordinator._gateway_lock.locked()
        read = coordinator.optional_gateway_reads[read_key]
        assert not read.consumers
        assert not read.enabled
        assert not read.reading
        assert coordinator.optional_gateway_value(read_key) is None
    finally:
        if not refresh.done():
            refresh.cancel()
            with suppress(asyncio.CancelledError):
                await refresh
        await coordinator.async_shutdown()


async def test_gateway_mac_read_holds_shared_lock(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> None:
    coordinator, client = _build(hass)
    original_read = client.async_read_gateway_mac

    async def assert_lock_held() -> str:
        assert coordinator._gateway_lock.locked()
        return await original_read()

    monkeypatch.setattr(client, "async_read_gateway_mac", assert_lock_held)

    assert await coordinator.async_read_gateway_mac() == _TEST_GATEWAY_MAC
    assert client.gateway_mac_calls == 1
    assert not coordinator._gateway_lock.locked()
    await coordinator.async_shutdown()


class TestGatewayRfStatistics:
    async def test_the_gateway_unit_list_is_checked_for_units_not_set_up(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        coordinator, client = _build(hass)
        discover = AsyncMock(return_value=[2, 3])
        monkeypatch.setattr(client, "discover_gateway_units", discover)
        _park_room_jobs(coordinator, clock)
        issue_id = f"new_units_{coordinator.entry_id}"
        issues = ir.async_get(hass)

        await run_tick(coordinator)
        # The first check waits until the startup reads are through.
        discover.assert_not_awaited()

        clock.now += NEW_UNIT_CHECK_FIRST_DELAY_SECONDS
        await run_tick(coordinator)

        discover.assert_awaited_once_with(
            DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END, strict=True
        )
        issue = issues.async_get_issue(DOMAIN, issue_id)
        assert issue is not None
        assert issue.translation_placeholders == {"count": "1", "addresses": "3"}

        clock.now += NEW_UNIT_CHECK_SECONDS - 1
        await run_tick(coordinator)
        assert discover.await_count == 1

        await coordinator.async_shutdown()
        # Unloading keeps the issue, so a user's "ignore" survives a reload.
        assert issues.async_get_issue(DOMAIN, issue_id) is not None

    async def test_a_failed_unit_list_check_keeps_an_ignored_issue(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        coordinator, client = _build(hass)
        discover = AsyncMock(return_value=[2, 3])
        monkeypatch.setattr(client, "discover_gateway_units", discover)
        _park_room_jobs(coordinator, clock)
        issue_id = f"new_units_{coordinator.entry_id}"
        clock.now += NEW_UNIT_CHECK_FIRST_DELAY_SECONDS
        await run_tick(coordinator)
        ir.async_ignore_issue(hass, DOMAIN, issue_id, True)

        # The next check fails, for example because the gateway does not answer.
        discover.side_effect = MeltemModbusError("no answer")
        clock.now += NEW_UNIT_CHECK_SECONDS
        await run_tick(coordinator)
        assert discover.await_count == 2
        issue = ir.async_get(hass).async_get_issue(DOMAIN, issue_id)
        assert issue is not None
        assert issue.dismissed_version is not None

        # A failed check is retried well before the next hourly check.
        discover.side_effect = None
        clock.now += OPTIONAL_READ_RETRY_SECONDS
        await run_tick(coordinator)
        assert discover.await_count == 3
        issue = ir.async_get(hass).async_get_issue(DOMAIN, issue_id)
        assert issue is not None
        assert issue.dismissed_version is not None
        await coordinator.async_shutdown()

    async def test_shared_optional_reads_and_staleness(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        expected = GatewayRfStatistics(75, 147, 0.260866672, 0.035489265)
        await coordinator.async_refresh()
        assert client.rf_statistics_calls == 0
        assert coordinator.optional_gateway_value("rf_statistics") is None

        coordinator.set_optional_gateway_read_enabled("rf_statistics", "messages", True)
        coordinator.set_optional_gateway_read_enabled("rf_statistics", "load", True)
        await coordinator.async_refresh()
        assert client.rf_statistics_calls == 1
        assert coordinator.optional_gateway_value("rf_statistics") == expected

        coordinator.set_optional_gateway_read_enabled("rf_statistics", "messages", False)
        clock.now += GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        await coordinator.async_refresh()
        assert client.rf_statistics_calls == 2

        client.rf_statistics_error = MeltemModbusError("RF statistics unavailable")
        clock.now += GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        await coordinator.async_refresh()
        assert client.rf_statistics_calls == 3
        assert coordinator.optional_gateway_value("rf_statistics") == expected
        assert coordinator.last_update_success
        assert coordinator.room_available("unit_1")

        clock.now += GATEWAY_DIAGNOSTIC_STALE_SECONDS - GATEWAY_DIAGNOSTIC_REFRESH_SECONDS + 1
        assert coordinator.optional_gateway_value("rf_statistics") is None
        coordinator.set_optional_gateway_read_enabled("rf_statistics", "load", False)
        await coordinator.async_refresh()
        assert client.rf_statistics_calls == 3
        await coordinator.async_shutdown()

    async def test_gateway_only_optional_read_tick_emits_diagnostics_ws_update(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, _client = _build(hass)
        _park_room_jobs(coordinator, clock)
        coordinator.set_optional_gateway_read_enabled("uptime", "sensor", True)

        with patch(
            "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
        ) as notify_fe:
            await coordinator.async_refresh()
            notify_fe.assert_called_once_with(
                hass, entry_id=coordinator.entry_id, topic="diagnostics"
            )
            notify_fe.reset_mock()

            # An idle tick where no gateway or room read is due emits nothing.
            await coordinator.async_refresh()
            notify_fe.assert_not_called()

        await coordinator.async_shutdown()

    @pytest.mark.parametrize("shutdown", [False, True])
    async def test_disable_or_shutdown_cancels_read(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, shutdown: bool
    ) -> None:
        await _assert_disable_or_shutdown_cancels_gateway_read(
            hass,
            monkeypatch,
            read_key="rf_statistics",
            consumer="messages",
            client_method="async_read_gateway_rf_statistics",
            shutdown=shutdown,
        )


class TestExternalInputDiagnostics:
    async def test_only_enabled_settings_are_read_one_per_tick(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        original_read = client.async_read_external_input_setting

        async def read_with_lock(room: RoomConfig, key: str) -> int:
            assert coordinator._gateway_lock.locked()
            return await original_read(room, key)

        monkeypatch.setattr(client, "async_read_external_input_setting", read_with_lock)
        _park_room_jobs(coordinator, clock, disable_unit_list=True)
        await coordinator.async_refresh()
        assert not client.external_input_calls
        assert coordinator.optional_room_reads == {}

        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        coordinator.set_external_input_enabled("unit_1", "external_input_on_delay", True)
        coordinator.set_external_input_enabled("unit_2", "external_input_run_on", True)
        for expected_count in range(1, 4):
            clock.now += 1
            await coordinator.async_refresh()
            assert len(client.external_input_calls) == expected_count
        assert client.external_input_calls == [
            ("unit_1", "external_input_level"),
            ("unit_1", "external_input_on_delay"),
            ("unit_2", "external_input_run_on"),
        ]
        assert coordinator.external_input_value("unit_1", "external_input_level") == 60
        coordinator.set_external_input_enabled("unit_1", "external_input_level", False)
        assert coordinator.external_input_value("unit_1", "external_input_level") is None
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        assert coordinator.external_input_value("unit_1", "external_input_level") is None
        clock.now += 1
        await coordinator.async_refresh()
        assert client.external_input_calls[-1] == ("unit_1", "external_input_level")
        await coordinator.async_shutdown()

    async def test_failure_is_isolated_and_value_expires(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        _park_room_jobs(coordinator, clock, disable_unit_list=True)
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        await coordinator.async_refresh()
        assert coordinator.external_input_value("unit_1", "external_input_level") == 60

        client.external_input_error = MeltemModbusError("unsupported")
        clock.now += EXTERNAL_INPUT_REFRESH_SECONDS
        await coordinator.async_refresh()
        assert len(client.external_input_calls) == 2
        assert coordinator.last_update_success
        assert coordinator.external_input_value("unit_1", "external_input_level") == 60
        clock.now += EXTERNAL_INPUT_STALE_SECONDS - EXTERNAL_INPUT_REFRESH_SECONDS + 1
        assert coordinator.external_input_value("unit_1", "external_input_level") is None
        await coordinator.async_shutdown()

    async def test_a_failed_first_read_is_retried_with_a_growing_delay(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        _park_room_jobs(coordinator, clock, disable_unit_list=True)
        # Units answered these registers with Acknowledge during radio warm-up.
        client.external_input_error = MeltemModbusError("acknowledge")
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        await coordinator.async_refresh()
        assert len(client.external_input_calls) == 1

        for retry_after in (OPTIONAL_READ_RETRY_SECONDS, 2 * OPTIONAL_READ_RETRY_SECONDS):
            calls = len(client.external_input_calls)
            clock.now += retry_after - 1
            await coordinator.async_refresh()
            assert len(client.external_input_calls) == calls
            clock.now += 1
            await coordinator.async_refresh()
            assert len(client.external_input_calls) == calls + 1

        client.external_input_error = None
        calls = len(client.external_input_calls)
        clock.now += 4 * OPTIONAL_READ_RETRY_SECONDS - 1
        await coordinator.async_refresh()
        assert len(client.external_input_calls) == calls
        clock.now += 1
        await coordinator.async_refresh()
        assert len(client.external_input_calls) == calls + 1
        assert coordinator.external_input_value("unit_1", "external_input_level") == 60
        # After a success the regular hourly refresh applies again.
        calls = len(client.external_input_calls)
        clock.now += EXTERNAL_INPUT_REFRESH_SECONDS - 1
        await coordinator.async_refresh()
        assert len(client.external_input_calls) == calls
        await coordinator.async_shutdown()

    async def test_a_permanently_refused_read_keeps_retrying_at_the_refresh_interval(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        read = AsyncMock(side_effect=MeltemModbusError("refused"))
        optional = OptionalGatewayRead(
            hass, "uptime", read, refresh_seconds=60.0, stale_seconds=120.0, retry_seconds=5.0
        )
        optional.set_enabled("sensor", True)

        # More than 1024 failures, where an uncapped 2**n no longer fits a float.
        delays: list[float | None] = []
        for _ in range(1100):
            assert await optional.async_read_if_due()
            delays.append(optional.seconds_until_due())
            clock.now += 60.0

        assert read.await_count == 1100
        assert delays[:5] == pytest.approx([5.0, 10.0, 20.0, 40.0, 60.0])
        assert delays[4:] == pytest.approx([60.0] * (len(delays) - 4))

    async def test_cancelling_poll_task_cancels_inner_optional_read_before_releasing_lock(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        _park_room_jobs(coordinator, clock)
        started = asyncio.Event()
        cancelled = asyncio.Event()
        lock_held_on_cancel = False

        async def wait_forever() -> int:
            nonlocal lock_held_on_cancel
            started.set()
            try:
                await asyncio.Future()
            except asyncio.CancelledError:
                lock_held_on_cancel = coordinator._gateway_lock.locked()
                cancelled.set()
                raise
            return 0

        monkeypatch.setattr(client, "async_read_gateway_uptime", wait_forever)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)

        refresh = asyncio.create_task(run_tick(coordinator))
        try:
            await started.wait()
            refresh.cancel()
            with pytest.raises(asyncio.CancelledError):
                await refresh

            assert cancelled.is_set()
            assert lock_held_on_cancel
            assert not coordinator._gateway_lock.locked()
            uptime = coordinator.optional_gateway_reads["uptime"]
            assert not uptime.reading
            assert uptime.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)
        finally:
            if not refresh.done():
                refresh.cancel()
                with suppress(asyncio.CancelledError):
                    await refresh
            await coordinator.async_shutdown()

    async def test_outer_cancellation_is_propagated_even_after_concurrent_disable(
        self, hass: HomeAssistant
    ) -> None:
        started = asyncio.Event()

        async def wait_forever() -> int:
            started.set()
            await asyncio.Future()
            return 0

        optional = OptionalGatewayRead(
            hass,
            "uptime",
            wait_forever,
            refresh_seconds=60.0,
            stale_seconds=120.0,
        )
        optional.set_enabled("sensor", True)

        task = asyncio.create_task(optional.async_read_if_due())
        try:
            await started.wait()
            optional.set_enabled("sensor", False)
            task.cancel()

            with pytest.raises(asyncio.CancelledError):
                await task
            assert not optional.reading
            assert not optional.enabled
        finally:
            if not task.done():
                task.cancel()
                with suppress(asyncio.CancelledError):
                    await task

    async def test_failed_optional_read_ignores_error_after_concurrent_disable(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        calls = 0

        async def fail_after_disable() -> int:
            nonlocal calls
            calls += 1
            if calls == 1:
                optional.set_enabled("sensor", False)
            raise MeltemModbusError("timeout")

        optional = OptionalGatewayRead(
            hass,
            "external",
            fail_after_disable,
            refresh_seconds=3600.0,
            stale_seconds=7200.0,
            retry_seconds=OPTIONAL_READ_RETRY_SECONDS,
        )
        optional.set_enabled("sensor", True)
        assert await optional.async_read_if_due() is True
        assert optional.seconds_until_due() is None

        # Re-enabling starts with a fresh failure count, not doubled backoff.
        optional.set_enabled("sensor", True)
        assert await optional.async_read_if_due() is True
        assert optional.seconds_until_due() == pytest.approx(OPTIONAL_READ_RETRY_SECONDS)

    async def test_completed_optional_read_ignores_result_after_concurrent_disable(
        self, hass: HomeAssistant
    ) -> None:
        observed: list[int] = []

        async def read_and_disable() -> int:
            optional.set_enabled("sensor", False)
            return 99

        optional = OptionalGatewayRead(
            hass,
            "uptime",
            read_and_disable,
            refresh_seconds=60.0,
            stale_seconds=120.0,
            on_value=observed.append,
            clear_on_disable=True,
        )
        optional.set_enabled("sensor", True)

        await optional.async_read_if_due()

        assert not optional.enabled
        assert optional.seconds_until_due() is None
        assert optional.value is None
        assert observed == []

    async def test_disabling_optional_read_resets_failure_backoff(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        read = AsyncMock(side_effect=MeltemModbusError("refused"))
        optional = OptionalGatewayRead(
            hass,
            "uptime",
            read,
            refresh_seconds=3600.0,
            stale_seconds=7200.0,
            retry_seconds=OPTIONAL_READ_RETRY_SECONDS,
        )
        optional.set_enabled("sensor", True)
        for attempt in range(3):
            if attempt:
                clock.now += 4000.0
            assert await optional.async_read_if_due() is True
        assert optional.seconds_until_due() == pytest.approx(4 * OPTIONAL_READ_RETRY_SECONDS)

        optional.set_enabled("sensor", False)
        optional.set_enabled("sensor", True)
        assert await optional.async_read_if_due() is True

        assert optional.seconds_until_due() == pytest.approx(OPTIONAL_READ_RETRY_SECONDS)

    async def test_quarantined_optional_reads_retry_shortly_and_do_not_starve_siblings(
        self, hass: HomeAssistant, clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        _park_room_jobs(coordinator, clock, disable_unit_list=True)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        client.uptime_error = MeltemReadQuarantinedError("paused")
        coordinator._scheduler.last_read_started = clock.now - 10.0

        await coordinator.async_refresh()

        uptime = coordinator.optional_gateway_reads["uptime"]
        assert uptime.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)
        # Skipped quarantined read does not pollute rate spacing.
        assert coordinator._scheduler.last_read_started == clock.now - 10.0

        # Sibling external-input read on unit_2 still runs when unit_1 is quarantined.
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", False)
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        clock.now += 0.1
        coordinator.set_external_input_enabled("unit_2", "external_input_level", True)
        orig_read = client.async_read_external_input_setting

        async def _read_room(room: RoomConfig, key: str) -> int:
            if room.key == "unit_1":
                raise MeltemReadQuarantinedError("unit 1 paused")
            return await orig_read(room, key)

        monkeypatch.setattr(client, "async_read_external_input_setting", _read_room)
        await coordinator.async_refresh()

        assert coordinator.external_input_value("unit_1", "external_input_level") is None
        assert coordinator.external_input_value("unit_2", "external_input_level") == 60
        assert coordinator.optional_room_reads[
            ("unit_1", "external_input_level")
        ].seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)
        await coordinator.async_shutdown()

    async def test_optional_read_updates_its_room_alongside_another_rooms_job(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
        client.fresh_read_groups = ("flow", "flow_control")
        _park_room_jobs(coordinator, clock)
        next(job for job in coordinator.poll_jobs if job.room_key == "unit_1").next_due = clock.now
        coordinator.set_external_input_enabled("unit_2", "external_input_level", True)
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )

        await coordinator.async_refresh()

        assert seen == [(True, True)]
        assert client.external_input_calls == [("unit_2", "external_input_level")]
        await coordinator.async_shutdown()

    async def test_disabling_and_reenabling_during_a_read_retries_immediately(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        _park_room_jobs(coordinator, clock)
        started = asyncio.Event()
        calls = 0

        async def read(_room: RoomConfig, _key: str) -> int:
            nonlocal calls
            calls += 1
            if calls == 1:
                started.set()
                await asyncio.Future()
            return 60

        monkeypatch.setattr(client, "async_read_external_input_setting", read)
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        refresh = asyncio.create_task(coordinator.async_refresh())
        try:
            await started.wait()
            coordinator.set_external_input_enabled("unit_1", "external_input_level", False)
            coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
            await refresh

            assert coordinator.last_update_success
            assert calls == 1
            assert coordinator.external_input_value("unit_1", "external_input_level") is None
            assert coordinator.optional_room_reads[
                ("unit_1", "external_input_level")
            ].seconds_until_due() == pytest.approx(0.0)
            await coordinator.async_refresh()
            assert calls == 2
            assert coordinator.external_input_value("unit_1", "external_input_level") == 60
        finally:
            if not refresh.done():
                refresh.cancel()
                with suppress(asyncio.CancelledError):
                    await refresh
            await coordinator.async_shutdown()

    async def test_write_external_input_confirms_and_updates_cached_value(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, allow_writes=True)
        _park_room_jobs(coordinator, clock)
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)

        await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 46)

        assert client.write_external_input_calls == [("unit_1", "external_input_level", 46)]
        assert coordinator.external_input_value("unit_1", "external_input_level") == 50
        outcome = coordinator.write_confirmations.attributes("unit_1")[_EXTERNAL_INPUT_LEVEL_WRITE]
        assert isinstance(outcome, dict)
        assert outcome["status"] == "confirmed"
        assert outcome["expected_value"] == 50
        assert outcome["actual_value"] == 50
        await coordinator.async_shutdown()

    async def test_write_external_input_recovers_after_readback_error_or_mismatch(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, allow_writes=True)
        _park_room_jobs(coordinator, clock, disable_unit_list=True)
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        await coordinator.async_refresh()
        external_read = coordinator.optional_room_reads[("unit_1", "external_input_level")]
        assert external_read.seconds_until_due() == pytest.approx(EXTERNAL_INPUT_REFRESH_SECONDS)

        # Readback failure marks unconfirmed and pulls the hourly read in to an early retry.
        client.external_input_error = MeltemModbusError("acknowledge")
        await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 40)
        assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "unconfirmed"
        assert external_read.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)

        # Next background optional read confirms the write once the unit answers.
        client.external_input_error = None
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        await coordinator.async_refresh()
        assert coordinator.external_input_value("unit_1", "external_input_level") == 40
        assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "confirmed"

        # Mismatched device readback marks mismatch and schedules an early retry.
        monkeypatch.setattr(client, "async_read_external_input_setting", AsyncMock(return_value=70))
        await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 40)
        assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "mismatch"
        assert coordinator.external_input_value("unit_1", "external_input_level") == 70
        assert external_read.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)
        await coordinator.async_shutdown()

    async def test_write_external_input_handles_failure_and_cancellation(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass, allow_writes=True)
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
        external_read = coordinator.optional_room_reads[("unit_1", "external_input_level")]

        external_read.store_value(30)
        monkeypatch.setattr(
            client,
            "async_write_external_input_setting",
            AsyncMock(side_effect=MeltemModbusError("bus error")),
        )
        with pytest.raises(HomeAssistantError):
            await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 40)
        assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "failed"
        assert external_read.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)

        # Send cancellation records normalized expected value (46 -> 50) and schedules early retry.
        external_read.store_value(30)
        monkeypatch.setattr(
            client,
            "async_write_external_input_setting",
            AsyncMock(side_effect=asyncio.CancelledError),
        )
        with pytest.raises(asyncio.CancelledError):
            await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 46)
        confirmation = coordinator.write_confirmations.get("unit_1", _EXTERNAL_INPUT_LEVEL_WRITE)
        assert confirmation is not None
        assert confirmation.status == "unconfirmed"
        assert confirmation.expected_value == 50
        assert external_read.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)

        # Readback cancellation after write succeeded notifies listeners and schedules early retry.
        monkeypatch.setattr(
            client, "async_write_external_input_setting", AsyncMock(return_value=50)
        )
        monkeypatch.setattr(
            client,
            "async_read_external_input_setting",
            AsyncMock(side_effect=asyncio.CancelledError),
        )
        external_read.store_value(30)
        updates: list[None] = []
        coordinator.async_add_listener(lambda: updates.append(None))
        with pytest.raises(asyncio.CancelledError):
            await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 50)
        assert updates == [None]
        readback_confirmation = coordinator.write_confirmations.get(
            "unit_1", _EXTERNAL_INPUT_LEVEL_WRITE
        )
        assert readback_confirmation is not None
        assert readback_confirmation.status == "pending"
        assert external_read.seconds_until_due() == pytest.approx(TRANSPORT_READ_RECOVERY_SECONDS)

        # Programming errors during send propagate without notifying or rescheduling.
        updates.clear()
        external_read.store_value(30)
        monkeypatch.setattr(
            client,
            "async_write_external_input_setting",
            AsyncMock(side_effect=TypeError("bad arg")),
        )
        with pytest.raises(TypeError, match="bad arg"):
            await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 50)
        assert updates == []
        assert external_read.seconds_until_due() == pytest.approx(EXTERNAL_INPUT_REFRESH_SECONDS)
        await coordinator.async_shutdown()

    async def test_write_external_input_during_read_pause_stays_pending_and_confirms_without_read(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, clock: SimpleNamespace
    ) -> None:
        # Direct write without an enabled OptionalGatewayRead still confirms on readback.
        direct_coordinator, _ = _build(hass, allow_writes=True)
        try:
            await direct_coordinator.async_set_external_input_setting(
                "unit_1", "external_input_level", 60
            )
            assert _write_status(direct_coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "confirmed"
        finally:
            await direct_coordinator.async_shutdown()

        # Real transport quarantine: immediate readback is skipped without counting a write issue.
        cumulative = await CumulativeDiagnostics.async_create(hass, "read-pause-entry")
        async with real_client_coordinator(
            hass,
            _ROOM_1,
            max_requests_per_second=100.0,
            port="/dev/ttyACM0",
            cumulative_diagnostics=cumulative,
        ) as (coordinator, client, link, _):
            unit = link.for_unit(_ROOM_1.slave)
            unit.holding[REGISTER_EXTERNAL_INPUT_LEVEL] = 60
            _park_room_jobs(coordinator, clock, seed_data=False, disable_unit_list=True)
            coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
            await coordinator.async_refresh()
            assert coordinator.external_input_value("unit_1", "external_input_level") == 60

            unit.fail_read(REGISTER_EXHAUST_AIR_TEMPERATURE, ModbusTimeoutError("silent"))
            await client.read_room(
                _ROOM_1, RoomState(), RefreshPlan.only(refresh_temperatures=True)
            )
            assert client.read_quarantined(_ROOM_1.slave)
            clock.now += 1.0
            await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 40)

            assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "pending"
            assert cumulative.write_issues == 0

            clock.now += TRANSPORT_READ_RECOVERY_SECONDS
            await coordinator.async_refresh()
            assert coordinator.external_input_value("unit_1", "external_input_level") == 40
            assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "confirmed"


class TestGatewayConnectedDevices:
    async def test_gateway_count_is_independent_of_configured_rooms(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        await coordinator.async_refresh()
        assert client.node_count_calls == 0
        assert coordinator.optional_gateway_value("connected_devices") is None

        coordinator.set_optional_gateway_read_enabled(
            "connected_devices", "gateway_connected_devices", True
        )
        await coordinator.async_refresh()
        assert len(coordinator.rooms) == 1
        assert coordinator.optional_gateway_value("connected_devices") == 6
        assert client.node_count_calls == 1

        clock.now += 1
        await coordinator.async_refresh()
        assert client.node_count_calls == 1

        clock.now += GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        client.node_count = 0
        await coordinator.async_refresh()
        assert coordinator.optional_gateway_value("connected_devices") == 0
        assert client.node_count_calls == 2

        clock.now += GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        client.node_count_error = MeltemModbusError("count unavailable")
        await coordinator.async_refresh()
        assert client.node_count_calls == 3
        assert coordinator.optional_gateway_value("connected_devices") == 0
        assert coordinator.last_update_success
        assert coordinator.room_available("unit_1")

        clock.now += GATEWAY_DIAGNOSTIC_STALE_SECONDS - GATEWAY_DIAGNOSTIC_REFRESH_SECONDS + 1
        assert coordinator.optional_gateway_value("connected_devices") is None
        coordinator.set_optional_gateway_read_enabled(
            "connected_devices", "gateway_connected_devices", False
        )
        await coordinator.async_refresh()
        assert client.node_count_calls == 3
        await coordinator.async_shutdown()

    @pytest.mark.parametrize("shutdown", [False, True])
    async def test_disable_or_shutdown_cancels_count_read(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, shutdown: bool
    ) -> None:
        await _assert_disable_or_shutdown_cancels_gateway_read(
            hass,
            monkeypatch,
            read_key="connected_devices",
            consumer="gateway_connected_devices",
            client_method="async_read_gateway_node_count",
            shutdown=shutdown,
        )


class TestGatewayUptime:
    @pytest.mark.parametrize("shutdown", [False, True])
    async def test_disable_or_shutdown_cancels_pending_optional_read(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, shutdown: bool
    ) -> None:
        await _assert_disable_or_shutdown_cancels_gateway_read(
            hass,
            monkeypatch,
            read_key="uptime",
            consumer="gateway_uptime",
            client_method="async_read_gateway_uptime",
            shutdown=shutdown,
        )

    async def test_disabled_by_default(self, hass: HomeAssistant) -> None:
        coordinator, client = _build(hass)
        await coordinator.async_refresh()
        assert client.uptime_calls == 0
        assert coordinator.optional_gateway_value("uptime") is None
        await coordinator.async_shutdown()

    async def test_due_reads_and_failure_isolation(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        await coordinator.async_refresh()
        assert coordinator.optional_gateway_value("uptime") == 123
        assert client.uptime_calls == 1

        clock.now += 1.0
        await coordinator.async_refresh()
        assert client.uptime_calls == 1
        clock.now += GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        client.uptime_error = MeltemModbusError("unsupported uptime register")
        await coordinator.async_refresh()
        assert client.uptime_calls == 2
        assert coordinator.last_update_success
        assert coordinator.room_available("unit_1")
        assert coordinator.optional_gateway_value("uptime") == 123

        clock.now += GATEWAY_DIAGNOSTIC_STALE_SECONDS - GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        assert coordinator.optional_gateway_value("uptime") is None
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", False)
        await coordinator.async_refresh()
        assert client.uptime_calls == 2
        await coordinator.async_shutdown()


class TestGatewayUtcClock:
    async def test_disabled_by_default(self, hass: HomeAssistant) -> None:
        coordinator, client = _build(hass)
        await coordinator.async_refresh()
        assert client.utc_clock_calls == 0
        assert coordinator.optional_gateway_value("utc_clock") is None
        await coordinator.async_shutdown()

    async def test_due_reads_are_independent_and_become_stale(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build(hass)
        await hass.config.async_update(time_zone="Europe/Berlin")
        coordinator.set_optional_gateway_read_enabled("utc_clock", "gateway_utc_clock", True)
        await coordinator.async_refresh()
        expected = datetime.fromtimestamp(1792580112, tz=UTC)
        observed = coordinator.optional_gateway_value("utc_clock")
        assert observed is not None
        assert observed == expected
        assert observed.utcoffset() == timedelta(0)
        assert client.utc_clock_calls == 1
        assert client.uptime_calls == 0

        clock.now += 1
        await coordinator.async_refresh()
        assert client.utc_clock_calls == 1
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        client.utc_clock_error = MeltemModbusError("clock unavailable")
        clock.now += GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        await coordinator.async_refresh()
        assert client.utc_clock_calls == 2
        assert coordinator.optional_gateway_value("utc_clock") == expected
        assert coordinator.optional_gateway_value("uptime") == 123
        assert coordinator.last_update_success
        assert coordinator.room_available("unit_1")

        clock.now += GATEWAY_DIAGNOSTIC_STALE_SECONDS - GATEWAY_DIAGNOSTIC_REFRESH_SECONDS
        assert coordinator.optional_gateway_value("utc_clock") is None
        coordinator.set_optional_gateway_read_enabled("utc_clock", "gateway_utc_clock", False)
        await coordinator.async_refresh()
        assert client.utc_clock_calls == 2
        await coordinator.async_shutdown()

    async def test_invalid_clock_keeps_successful_room_updates(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        async with real_client_coordinator(hass, _ROOM_1) as (coordinator, _client, link, _):
            gateway = link.for_unit(1)
            gateway.holding[REGISTER_GATEWAY_UTC_CLOCK] = [0xFFFF, 0xFFFF]
            link.for_unit(_ROOM_1.slave).holding.update(
                {REGISTER_EXTRACT_AIR_FLOW: [75, 75], REGISTER_MODE_STATUS: [3, 150, 0]}
            )
            coordinator.data = {"unit_1": RoomState(supply_air_flow=30, extract_air_flow=30)}
            skip_startup(coordinator)
            coordinator.poll_jobs = [_due_job("flow")]
            coordinator.set_optional_gateway_read_enabled("utc_clock", "gateway_utc_clock", True)

            await coordinator.async_refresh()

            assert coordinator.last_update_success
            assert coordinator.room_available("unit_1")
            assert coordinator.safe_data["unit_1"].supply_air_flow == 75
            assert coordinator.safe_data["unit_1"].target_level == 75
            assert coordinator.optional_gateway_value("utc_clock") is None
            assert transport_failure_count(coordinator) == 0
            assert coordinator.backoff_seconds is None

            gateway.holding[REGISTER_GATEWAY_UTC_CLOCK] = [0x5678, 0x1234]
            clock.now += OPTIONAL_READ_RETRY_SECONDS
            await coordinator.async_refresh()

            assert coordinator.last_update_success
            assert coordinator.optional_gateway_value("utc_clock") == datetime.fromtimestamp(
                0x12345678, tz=UTC
            )

    async def test_uptime_failure_does_not_prevent_clock_read(self, hass: HomeAssistant) -> None:
        coordinator, client = _build(hass)
        client.uptime_error = MeltemModbusError("uptime unavailable")
        coordinator.set_optional_gateway_read_enabled("uptime", "gateway_uptime", True)
        coordinator.set_optional_gateway_read_enabled("utc_clock", "gateway_utc_clock", True)
        await coordinator.async_refresh()
        assert coordinator.optional_gateway_value("utc_clock") is not None
        assert coordinator.optional_gateway_value("uptime") is None
        assert client.utc_clock_calls == client.uptime_calls == 1
        assert coordinator.last_update_success
        await coordinator.async_shutdown()

    @pytest.mark.parametrize("shutdown", [False, True])
    async def test_disable_or_shutdown_cancels_pending_read(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, shutdown: bool
    ) -> None:
        await _assert_disable_or_shutdown_cancels_gateway_read(
            hass,
            monkeypatch,
            read_key="utc_clock",
            consumer="gateway_utc_clock",
            client_method="async_read_gateway_utc_clock",
            shutdown=shutdown,
        )


@pytest.mark.parametrize("timed_out", [False, True])
async def test_rf_diagnostic_rejections_do_not_mark_room_unavailable(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch, timed_out: bool
) -> None:
    coordinator, client = _build(hass)
    state = RoomState(target_level=42)

    rf_groups = ("rf_last_seen", "rf_signal", "device_fault", "value_error")

    async def fail_rf_reads(*_args: object, **_kwargs: object) -> RoomRead:
        health = ReadHealth().failed(dt_util.utcnow(), "unsupported RF read", timed_out=timed_out)
        return _read_result(
            _with_health(state, rf_groups, health),
            failed=dict.fromkeys(rf_groups, "unsupported RF read"),
            answered=not timed_out,
        )

    monkeypatch.setattr(client, "read_room", fail_rf_reads)
    for _attempt in range(ROOM_UNAVAILABLE_AFTER_FAILURES):
        coordinator.async_set_updated_data(
            await run_job(coordinator, {"unit_1": state}, _due_job("rf"))
        )
    assert coordinator.room_available("unit_1") is (not timed_out)
    assert coordinator.room_runtime("unit_1").read_failures == (
        ROOM_UNAVAILABLE_AFTER_FAILURES if timed_out else 0
    )
    await coordinator.async_shutdown()


async def test_room_diagnostic_values_are_isolated(hass: HomeAssistant) -> None:
    coordinator, client = _build(hass, _ROOM_1, _ROOM_2)
    assert coordinator.room_connectivity("unit_1") is None
    assert coordinator.room_connectivity("unit_2") is None
    assert coordinator.last_successful_room_update("unit_1") is None

    # A single failed startup attempt keeps unit_1 initializing (connectivity unknown).
    client.fail_rooms.add("unit_1")
    await coordinator.async_refresh()
    assert coordinator.room_initializing("unit_1") is True
    assert coordinator.room_connectivity("unit_1") is None
    assert coordinator.room_connectivity("unit_2") is None

    # Reaching the failure threshold ends initialization and flips connectivity to False.
    coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
    assert coordinator.room_initializing("unit_1") is False
    assert coordinator.room_connectivity("unit_1") is False
    assert coordinator.room_connectivity("unit_2") is None
    coordinator.room_runtime("unit_1").read_failures = 0

    now = dt_util.utcnow()
    first = RoomState(target_level=30).with_read_health("flow", _read_ok(now))
    second = RoomState(target_level=40).with_read_health(
        "flow", _read_ok(now + timedelta(seconds=1))
    )
    coordinator.async_set_updated_data({"unit_1": first, "unit_2": second})
    assert coordinator.room_connectivity("unit_1") is True
    assert coordinator.room_connectivity("unit_2") is True
    assert coordinator.last_successful_room_update("unit_1") == now
    assert coordinator.last_successful_room_update("unit_2") == now + timedelta(seconds=1)
    coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
    assert coordinator.room_connectivity("unit_1") is False
    assert coordinator.room_connectivity("unit_2") is True
    assert coordinator.last_successful_room_update("unit_1") == now
    await coordinator.async_shutdown()


async def test_last_successful_room_update_ignores_bridge_local_rf_groups(
    hass: HomeAssistant,
) -> None:
    coordinator, _ = _build(hass)
    t0 = dt_util.utcnow()
    t1 = t0 + timedelta(seconds=60)
    t2 = t0 + timedelta(seconds=120)

    bridge_only = _with_health(
        RoomState(),
        ("rf_last_seen", "rf_signal", "device_fault", "value_error"),
        _read_ok(t1),
    )
    coordinator.async_set_updated_data({"unit_1": bridge_only})
    assert coordinator.last_successful_room_update("unit_1") is None

    with_flow = bridge_only.with_read_health("flow", _read_ok(t0))
    coordinator.async_set_updated_data({"unit_1": with_flow})
    assert coordinator.last_successful_room_update("unit_1") == t0

    # Unit-backed optional groups such as fan_hours still count as a real unit response.
    with_fan_hours = with_flow.with_read_health("fan_hours", _read_ok(t2))
    coordinator.async_set_updated_data({"unit_1": with_fan_hours})
    assert coordinator.last_successful_room_update("unit_1") == t2
    await coordinator.async_shutdown()


async def test_external_input_guards_for_unsupported_or_disabled_reads(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    coordinator, client = _build(hass, allow_writes=True)
    on_toggle = MagicMock()
    on_value = MagicMock()
    on_demand = OnDemandReads(
        hass,
        lambda: client,
        lambda: [_ROOM_1],
        {_ROOM_1.key: _ROOM_1},
        NewUnitIssue(hass, "guard-entry"),
        on_toggle,
        on_external_input_value=on_value,
    )

    with pytest.raises(ValueError, match="Unsupported external input setting"):
        coordinator.set_external_input_enabled("unit_1", "not_a_setting", True)

    # Disabling a never-enabled external input read or scheduling a retry while missing is a no-op.
    on_demand.set_external_input_enabled("unit_1", "external_input_level", False)
    assert ("unit_1", "external_input_level") not in on_demand.room_reads
    assert on_demand.store_external_input_value("unit_1", "external_input_level", 50) is False
    on_demand.schedule_external_input_retry("unit_1", "external_input_level", 5.0)
    on_toggle.assert_not_called()
    on_value.assert_not_called()

    # Already due now, so scheduling a later retry does not move next_due or trigger a toggle.
    on_demand.set_external_input_enabled("unit_1", "external_input_level", True)
    on_toggle.reset_mock()
    read = on_demand.room_reads[("unit_1", "external_input_level")]
    assert read.schedule_retry(5.0) is False
    on_demand.schedule_external_input_retry("unit_1", "external_input_level", 5.0)
    on_toggle.assert_not_called()

    # Disabling an existing read ignores post-write cache stores and retry reschedules.
    on_demand.set_external_input_enabled("unit_1", "external_input_level", False)
    on_toggle.reset_mock()
    assert read.schedule_retry(5.0) is False
    on_demand.schedule_external_input_retry("unit_1", "external_input_level", 5.0)
    assert on_demand.store_external_input_value("unit_1", "external_input_level", 50) is False
    on_toggle.assert_not_called()
    on_value.assert_not_called()
    # Re-enabling still waits for a fresh read instead of surfacing a value cached while disabled.
    on_demand.set_external_input_enabled("unit_1", "external_input_level", True)
    assert on_demand.external_input_value("unit_1", "external_input_level") is None

    # A direct write while disabled still confirms via WriteController without caching on the read.
    coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
    coordinator.set_external_input_enabled("unit_1", "external_input_level", False)
    await coordinator.async_set_external_input_setting("unit_1", "external_input_level", 40)
    assert _write_status(coordinator, _EXTERNAL_INPUT_LEVEL_WRITE) == "confirmed"
    coordinator.set_external_input_enabled("unit_1", "external_input_level", True)
    assert coordinator.external_input_value("unit_1", "external_input_level") is None
    on_demand.shutdown()
    await coordinator.async_shutdown()
