"""Tests for the gateway retry policy shared by all units on one link."""

from __future__ import annotations

import asyncio
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock

import pytest
from modbus_connection import (
    ClientClosedError,
    GatewayPathUnavailableError,
    GatewayTargetError,
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusProtocolError,
    ModbusTimeoutError,
    ModbusUnit,
    ServerDeviceBusyError,
)
from modbus_connection.mock import MockModbusConnection

from custom_components.meltem_ventilation.const import (
    GATEWAY_SOFT_RESET_CODE,
    REGISTER_GATEWAY_CREATE_NODE,
    REGISTER_GATEWAY_REMOVE_NODE,
    REGISTER_GATEWAY_SOFT_RESET,
    REGISTER_RF_COMM_STATUS,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_WRITE_ID,
    REQUEST_GAP_SECONDS,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    TAG_ID_AVAILABLE_SENSORS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.device import PolicyUnit, TransportPolicy
from custom_components.meltem_ventilation.device.transport import (
    COMMUNICATION_WINDOW_SECONDS,
    PRIORITY_LOW,
    PRIORITY_NORMAL,
    PRIORITY_WRITE,
    ReadQuarantinedError,
)

_RETRY_DELAY = 5.0
_SILENT = ModbusTimeoutError("silent")


def _policy(
    link_quiet_seconds: float,
    *,
    on_request: Callable[[str], None] | None = None,
    on_link_recycle: Callable[[], None] | None = None,
) -> TransportPolicy:
    return TransportPolicy(
        disconnect_after_timeouts=3,
        link_quiet_seconds=link_quiet_seconds,
        connection_retry_delay=_RETRY_DELAY,
        on_request=on_request,
        on_link_recycle=on_link_recycle,
    )


@pytest.fixture(name="clock", autouse=True)
def clock_fixture(monkeypatch: pytest.MonkeyPatch, sleeps: list[float]) -> SimpleNamespace:
    clock = SimpleNamespace(now=100.0)
    monkeypatch.setattr(
        "custom_components.meltem_ventilation.device.transport.time",
        SimpleNamespace(monotonic=lambda: clock.now),
    )

    async def _sleep(seconds: float) -> None:
        sleeps.append(seconds)
        clock.now += seconds
        await asyncio.sleep(0)

    monkeypatch.setattr("custom_components.meltem_ventilation.device.transport.async_sleep", _sleep)
    return clock


@pytest.fixture(name="policy")
def policy_fixture(clock: SimpleNamespace) -> TransportPolicy:
    # No quiet window, so the timeout count alone decides.
    return _policy(link_quiet_seconds=0)


@pytest.fixture(name="quiet_policy")
def quiet_policy_fixture(clock: SimpleNamespace) -> TransportPolicy:
    return _policy(link_quiet_seconds=10)


async def _run(
    policy: TransportPolicy, async_unit: AsyncMock, operation: Callable[..., Awaitable[object]]
) -> object:
    return await policy.run(async_unit, 2, operation, 41020, 2, is_read=True)


async def _run_failing(
    policy: TransportPolicy,
    async_unit: AsyncMock,
    operation: AsyncMock,
    *,
    times: int = 1,
    start_unit_id: int = 2,
    expected: type[Exception] | tuple[type[Exception], ...] = ModbusTimeoutError,
) -> None:
    for offset in range(times):
        with pytest.raises(expected):
            await policy.run(async_unit, start_unit_id + offset, operation, 41020, 2, is_read=True)


class TestRetry:
    @pytest.mark.parametrize(
        "error",
        [
            GatewayPathUnavailableError(),
            GatewayTargetError(),
        ],
        ids=["gateway-path-unavailable", "silent-unit-behind-the-gateway"],
    )
    async def test_an_unanswered_request_is_retried_once(
        self, policy: TransportPolicy, async_unit: AsyncMock, error: Exception
    ) -> None:
        operation = AsyncMock(side_effect=[error, [30, 30]])

        assert await _run(policy, async_unit, operation) == [30, 30]
        assert operation.await_count == 2

    @pytest.mark.parametrize(
        "error",
        [
            GatewayPathUnavailableError(),
            GatewayTargetError(),
        ],
        ids=["gateway-path-unavailable", "silent-unit-behind-the-gateway"],
    )
    async def test_an_unanswered_request_raises_after_single_retry(
        self, policy: TransportPolicy, async_unit: AsyncMock, error: Exception
    ) -> None:
        operation = AsyncMock(side_effect=[error, error])

        with pytest.raises(type(error)):
            await _run(policy, async_unit, operation)
        assert operation.await_count == 2

    async def test_a_timeout_is_not_retried(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        operation = AsyncMock(side_effect=_SILENT)

        await _run_failing(policy, async_unit, operation)

        assert operation.await_count == 1

    async def test_a_lost_read_link_is_not_retried(
        self, policy: TransportPolicy, async_unit: AsyncMock, sleeps: list[float]
    ) -> None:
        operation = AsyncMock(side_effect=[ModbusConnectionError("gone"), [1]])

        with pytest.raises(ModbusConnectionError):
            await _run(policy, async_unit, operation)
        assert sleeps == []
        assert operation.await_count == 1

    async def test_a_lost_write_link_is_retried_once_after_connection_delay(
        self, policy: TransportPolicy, async_unit: AsyncMock, sleeps: list[float]
    ) -> None:
        operation = AsyncMock(side_effect=[ModbusConnectionError("gone"), None])

        await policy.run(async_unit, 2, operation, 41120, 3, is_read=False)
        assert sleeps == [_RETRY_DELAY]
        assert operation.await_count == 2

    async def test_a_lost_write_link_raises_after_single_retry(
        self, policy: TransportPolicy, async_unit: AsyncMock, sleeps: list[float]
    ) -> None:
        operation = AsyncMock(side_effect=ModbusConnectionError("gone"))

        with pytest.raises(ModbusConnectionError):
            await policy.run(async_unit, 2, operation, 41120, 3, is_read=False)
        assert sleeps == [_RETRY_DELAY]
        assert operation.await_count == 2

    @pytest.mark.parametrize(
        "error",
        [ModbusTimeoutError("silent"), ModbusProtocolError("garbled")],
        ids=["timeout", "protocol-error"],
    )
    async def test_an_unanswered_write_is_retried_once(
        self, policy: TransportPolicy, async_unit: AsyncMock, sleeps: list[float], error: Exception
    ) -> None:
        operation = AsyncMock(side_effect=[error, None])

        await policy.run(async_unit, 2, operation, 41120, 3, is_read=False)
        assert sleeps == []
        assert operation.await_count == 2

        failing = AsyncMock(side_effect=error)
        with pytest.raises(type(error)):
            await policy.run(async_unit, 2, failing, 41120, 3, is_read=False)
        assert sleeps == []
        assert failing.await_count == 2

    async def test_shutdown_fails_fast_and_unblocks_queued_callers(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        assert not policy.closed
        in_flight = asyncio.Event()
        release = asyncio.Event()

        async def _slow_read(*_args: object) -> list[int]:
            in_flight.set()
            await release.wait()
            return [1]

        first = asyncio.create_task(_run(policy, async_unit, _slow_read))
        queued: asyncio.Task[object] | None = None
        try:
            await asyncio.wait_for(in_flight.wait(), 5)

            queued_op = AsyncMock(return_value=[2])
            queued = asyncio.create_task(_run(policy, async_unit, queued_op))
            await asyncio.sleep(0)

            policy.shutdown()
            assert policy.closed
            # A new caller fails immediately without waiting for the in-flight request.
            with pytest.raises(ClientClosedError):
                await asyncio.wait_for(_run(policy, async_unit, AsyncMock(return_value=[3])), 1)

            release.set()
            assert await asyncio.wait_for(first, 1) == [1]
            with pytest.raises(ClientClosedError):
                await asyncio.wait_for(queued, 1)
            queued_op.assert_not_awaited()
        finally:
            release.set()
            for task in (first, queued):
                if task is not None and not task.done():
                    task.cancel()
            await asyncio.gather(
                *(task for task in (first, queued) if task is not None),
                return_exceptions=True,
            )

    async def test_sleep_error_propagates_without_leaking_tasks(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        async def _broken_sleep(_seconds: float) -> None:
            raise RuntimeError("sleep failed")

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _broken_sleep
        )
        operation = AsyncMock(side_effect=[ModbusConnectionError("gone"), None])
        tasks_before = asyncio.all_tasks()

        with pytest.raises(RuntimeError, match="sleep failed"):
            await policy.run(async_unit, 2, operation, 41120, 3, is_read=False)
        assert operation.await_count == 1
        assert asyncio.all_tasks() == tasks_before

    async def test_write_retry_delay_wakes_immediately_on_shutdown(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        sleeping = asyncio.Event()
        never_finishes = asyncio.Event()

        async def _sleep(_seconds: float) -> None:
            sleeping.set()
            await never_finishes.wait()

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _sleep
        )
        operation = AsyncMock(side_effect=[ModbusConnectionError("gone"), None])
        tasks_before = asyncio.all_tasks()
        task = asyncio.create_task(policy.run(async_unit, 2, operation, 41120, 3, is_read=False))
        try:
            await asyncio.wait_for(sleeping.wait(), 5)
            policy.shutdown()
            with pytest.raises(ClientClosedError):
                await asyncio.wait_for(task, 1)
            assert asyncio.all_tasks() == tasks_before
        finally:
            never_finishes.set()
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        assert operation.await_count == 1

    async def test_write_retry_skips_delay_when_shutdown_during_failed_attempt(
        self,
        async_unit: AsyncMock,
        sleeps: list[float],
    ) -> None:
        outcomes: list[str] = []
        policy = _policy(0, on_request=outcomes.append)
        attempts = 0

        async def _fail_and_shutdown(*_args: object) -> None:
            nonlocal attempts
            attempts += 1
            policy.shutdown()
            raise ModbusConnectionError("gone")

        with pytest.raises(ClientClosedError):
            await policy.run(async_unit, 2, _fail_and_shutdown, 41120, 3, is_read=False)
        assert attempts == 1
        assert sleeps == []
        assert outcomes == []

    @pytest.mark.parametrize(
        "error",
        [ModbusConnectionError("gone"), ModbusTimeoutError("silent")],
        ids=["connection-error", "timeout"],
    )
    async def test_read_is_not_retried_even_if_clock_passes_recovery_window(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        monkeypatch: pytest.MonkeyPatch,
        error: Exception,
    ) -> None:
        # Make each monotonic clock read jump past the recovery pause so the
        # quarantine deadline has already elapsed before run() finishes.
        step = TRANSPORT_READ_RECOVERY_SECONDS + 1.0

        def _jumping_monotonic() -> float:
            clock.now += step
            return float(clock.now)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=_jumping_monotonic),
        )
        operation = AsyncMock(side_effect=error)

        with pytest.raises(type(error)):
            await _run(policy, async_unit, operation)

        assert operation.await_count == 1
        assert policy.read_quarantined(2)
        assert not policy.read_delayed(2)

    async def test_a_closed_link_is_not_retried(
        self, policy: TransportPolicy, async_unit: AsyncMock, sleeps: list[float]
    ) -> None:
        operation = AsyncMock(side_effect=ClientClosedError("closed"))

        await _run_failing(policy, async_unit, operation, expected=ClientClosedError)

        assert operation.await_count == 1
        assert sleeps == []

    @pytest.mark.parametrize(
        "error",
        [IllegalDataAddressError(), ServerDeviceBusyError()],
        ids=["illegal-address", "busy"],
    )
    async def test_an_exception_response_is_not_retried(
        self, policy: TransportPolicy, async_unit: AsyncMock, error: Exception
    ) -> None:
        operation = AsyncMock(side_effect=error)

        await _run_failing(policy, async_unit, operation, expected=type(error))

        assert operation.await_count == 1


class TestDelayedReadResponses:
    async def test_unanswered_read_recovers_after_a_bounded_pause(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        operation = AsyncMock(side_effect=[_SILENT, [60]])
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, operation, 41121, 1, is_read=True)
        assert operation.await_count == 1
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS - 0.1
        with pytest.raises(ReadQuarantinedError, match="quarantined"):
            await policy.run(async_unit, 2, operation, 41027, 1, is_read=True)
        assert operation.await_count == 1
        neighbour = AsyncMock(return_value=[90])
        assert await policy.run(async_unit, 3, neighbour, 41027, 1, is_read=True) == [90]
        assert policy.read_quarantined(2)
        assert policy.read_delayed(2)
        clock.now += 0.1
        assert policy.read_quarantined(2)
        assert not policy.read_delayed(2)
        assert await policy.run(async_unit, 2, operation, 41027, 1, is_read=True) == [60]
        assert not policy.read_quarantined(2)

    async def test_writes_and_bridge_rf_reads_do_not_clear_read_quarantine(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, AsyncMock(side_effect=_SILENT), 41121, 1, is_read=True)
        assert policy.read_delayed(2)

        # Writes are neither blocked by read quarantine nor clear it.
        write_op = AsyncMock(return_value=None)
        await policy.run(async_unit, 2, write_op, 41120, 3, is_read=False)
        write_op.assert_awaited_once()
        assert policy.read_quarantined(2)
        assert policy.read_delayed(2)

        # After the recovery pause, bridge-local 401xx reads still do not clear unit quarantine.
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        assert not policy.read_delayed(2)
        assert await policy.run(
            async_unit, 2, AsyncMock(return_value=[0]), REGISTER_RF_COMM_STATUS, 1, is_read=True
        ) == [0]
        assert policy.read_quarantined(2)
        assert policy.seconds_since_read_answer(2) is None

    async def test_gateway_target_error_is_retried_after_recovery_pause_expires(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, AsyncMock(side_effect=_SILENT), 41121, 1, is_read=True)
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        assert policy.read_quarantined(2)
        assert not policy.read_delayed(2)
        operation = AsyncMock(side_effect=[GatewayTargetError(), [60]])

        assert await policy.run(async_unit, 2, operation, 41027, 1, is_read=True) == [60]
        assert operation.await_count == 2
        assert not policy.read_quarantined(2)

    async def test_repeated_timeout_restarts_recovery_pause(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        operation = AsyncMock(side_effect=[_SILENT, _SILENT, [90]])
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, operation, 41027, 1, is_read=True)
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, operation, 41027, 1, is_read=True)
        with pytest.raises(ReadQuarantinedError, match="quarantined"):
            await policy.run(async_unit, 2, operation, 41027, 1, is_read=True)
        assert operation.await_count == 2
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        assert await policy.run(async_unit, 2, operation, 41027, 1, is_read=True) == [90]
        assert not policy.read_quarantined(2)

    @pytest.mark.parametrize(
        "error",
        [
            ModbusTimeoutError("silent"),
            ModbusProtocolError("bad frame"),
            ModbusConnectionError("gone"),
            asyncio.CancelledError(),
        ],
    )
    async def test_failed_or_cancelled_read_quarantines_unit(
        self, policy: TransportPolicy, async_unit: AsyncMock, error: BaseException
    ) -> None:
        failing = AsyncMock(side_effect=error)
        with pytest.raises(type(error)):
            await policy.run(async_unit, 2, failing, 41121, 1, is_read=True)
        assert failing.await_count == 1
        operation = AsyncMock(return_value=[90])
        with pytest.raises(ReadQuarantinedError, match="quarantined"):
            await policy.run(async_unit, 2, operation, 41027, 1, is_read=True)
        operation.assert_not_awaited()
        assert policy.read_quarantined(2)
        assert policy.read_delayed(2)

    async def test_cancelled_write_does_not_quarantine_reads(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        with pytest.raises(asyncio.CancelledError):
            await policy.run(
                async_unit,
                2,
                AsyncMock(side_effect=asyncio.CancelledError()),
                41120,
                3,
                is_read=False,
            )
        assert not policy.read_quarantined(2)
        assert await policy.run(
            async_unit, 2, AsyncMock(return_value=[90]), 41027, 1, is_read=True
        ) == [90]

    async def test_read_delayed_handles_negative_monotonic_clock(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        clock.now = -10.0
        assert not policy.read_delayed(2)
        assert await policy.run(
            async_unit, 2, AsyncMock(return_value=[42]), 41027, 1, is_read=True
        ) == [42]

    async def test_shutdown_before_synchronization_keeps_previous_success_time(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        await policy.run(async_unit, 2, AsyncMock(return_value=[60]), 41121, 1, is_read=True)
        clock.now += 1
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, AsyncMock(side_effect=_SILENT), 41121, 1, is_read=True)
        policy.shutdown()
        with pytest.raises(ClientClosedError):
            await policy.run(async_unit, 2, AsyncMock(return_value=[90]), 41027, 1, is_read=True)
        assert policy.seconds_since_read_answer(2) == 1
        assert policy.read_quarantined(2)


class TestCommunicationMetrics:
    @pytest.mark.parametrize("exception_reply", [False, True])
    async def test_last_answer_timestamp_tracks_valid_replies_only(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        exception_reply: bool,
    ) -> None:
        assert policy.diagnostics()["last_answer_timestamp"] is None
        before = datetime.now(UTC).timestamp()
        if exception_reply:
            await _run_failing(
                policy,
                async_unit,
                AsyncMock(side_effect=IllegalDataAddressError()),
                expected=IllegalDataAddressError,
            )
        else:
            await _run(policy, async_unit, AsyncMock(return_value=[1]))
        timestamp = policy.diagnostics()["last_answer_timestamp"]
        assert timestamp is not None
        assert before <= timestamp <= datetime.now(UTC).timestamp()
        clock.now += 60
        await _run_failing(policy, async_unit, AsyncMock(side_effect=_SILENT))
        diagnostics = policy.diagnostics()
        assert diagnostics["last_answer_timestamp"] == timestamp
        assert diagnostics["seconds_since_any_answer"] == 60.0

    async def test_retries_count_separately_without_rate_wait_in_latency(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        sleeps: list[float],
    ) -> None:
        policy.update_request_rate(0.5)
        attempts = 0

        async def read(*args: object) -> list[int]:
            nonlocal attempts
            attempts += 1
            clock.now += 0.2
            if attempts == 1:
                raise GatewayTargetError()
            return [1]

        assert await _run(policy, async_unit, read) == [1]
        assert sleeps == pytest.approx([1.8])
        diagnostics = policy.diagnostics()
        assert diagnostics["request_sample_count"] == 2
        assert diagnostics["request_success_rate"] == 50.0
        assert diagnostics["mean_response_time_ms"] == pytest.approx(200.0)

    @pytest.mark.parametrize(
        "error",
        [GatewayTargetError(), GatewayPathUnavailableError()],
        ids=["gateway-target", "gateway-path-unavailable"],
    )
    async def test_request_observer_sees_each_retry_outcome(
        self, async_unit: AsyncMock, error: Exception
    ) -> None:
        outcomes: list[str] = []
        policy = _policy(0, on_request=outcomes.append)
        operation = AsyncMock(side_effect=[error, [1]])

        assert await _run(policy, async_unit, operation) == [1]

        assert outcomes == ["modbus_exception", "success"]
        assert operation.await_count == 2

    @pytest.mark.parametrize(
        ("error", "expected_outcome"),
        [
            (IllegalDataAddressError(), "modbus_exception"),
            (ModbusTimeoutError("silent"), "no_answer"),
            (ModbusProtocolError("bad frame"), "no_answer"),
            (ModbusConnectionError("gone"), "no_answer"),
            (ValueError("unexpected"), "other"),
        ],
        ids=["modbus-exception", "timeout", "protocol-error", "connection-error", "other"],
    )
    async def test_request_observer_classifies_error_outcomes(
        self, async_unit: AsyncMock, error: Exception, expected_outcome: str
    ) -> None:
        outcomes: list[str] = []
        policy = _policy(0, on_request=outcomes.append)

        await _run_failing(
            policy,
            async_unit,
            AsyncMock(side_effect=error),
            expected=type(error),
        )

        assert outcomes == [expected_outcome]

    async def test_request_observer_failure_does_not_change_transport_result(
        self, async_unit: AsyncMock
    ) -> None:
        def fail_observer(_outcome: str) -> None:
            raise RuntimeError("diagnostics unavailable")

        policy = _policy(0, on_request=fail_observer)

        assert await _run(policy, async_unit, AsyncMock(return_value=[1])) == [1]

    async def test_exception_reply_proves_connectivity_but_is_not_success(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        assert policy.answered_requests == 0
        await _run_failing(
            policy,
            async_unit,
            AsyncMock(side_effect=IllegalDataAddressError()),
            expected=IllegalDataAddressError,
        )
        assert policy.answered_requests == 1
        diagnostics = policy.diagnostics()
        assert diagnostics["request_success_rate"] == 0.0
        assert diagnostics["mean_response_time_ms"] is None
        assert diagnostics["seconds_since_any_answer"] == 0.0

    async def test_window_expires_without_new_requests(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        assert policy.diagnostics()["request_success_rate"] is None
        await _run(policy, async_unit, AsyncMock(return_value=[1]))
        clock.now += COMMUNICATION_WINDOW_SECONDS - 0.1
        assert policy.diagnostics()["request_sample_count"] == 1
        clock.now += 0.1
        diagnostics = policy.diagnostics()
        assert diagnostics["request_window_seconds"] == COMMUNICATION_WINDOW_SECONDS
        assert diagnostics["request_sample_count"] == 0
        assert diagnostics["request_success_rate"] is None
        assert diagnostics["mean_response_time_ms"] is None

    @pytest.mark.parametrize("error", [asyncio.CancelledError(), ClientClosedError("closed")])
    async def test_shutdown_and_cancellation_do_not_create_samples(
        self, async_unit: AsyncMock, error: BaseException
    ) -> None:
        outcomes: list[str] = []
        policy = _policy(0, on_request=outcomes.append)
        with pytest.raises(type(error)):
            await _run(policy, async_unit, AsyncMock(side_effect=error))
        assert policy.diagnostics()["request_sample_count"] == 0
        assert outcomes == []


class TestReadRequestRate:
    @pytest.mark.parametrize("rate", [0.5, 3.0, 10.0])
    async def test_reads_share_one_limit_across_slaves(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace, rate: float
    ) -> None:
        policy.update_request_rate(rate)
        starts: list[float] = []

        async def _read(*args: object) -> list[int]:
            starts.append(clock.now)
            return [30, 30]

        for slave in (2, 3, 2):
            await policy.run(async_unit, slave, _read, 41020, 2, is_read=True)

        assert starts == pytest.approx([100.0, 100.0 + 1 / rate, 100.0 + 2 / rate])

    @pytest.mark.parametrize(
        ("error", "second_start"),
        [
            (GatewayTargetError(), 102.0),
            (GatewayPathUnavailableError(), 102.0),
        ],
    )
    async def test_retries_also_take_a_read_slot(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        error: Exception,
        second_start: float,
    ) -> None:
        policy.update_request_rate(0.5)
        starts: list[float] = []

        async def _read(*args: object) -> list[int]:
            starts.append(clock.now)
            if len(starts) == 1:
                raise error
            return [1]

        assert await policy.run(async_unit, 2, _read, 41020, 1, is_read=True) == [1]
        assert starts == pytest.approx([100.0, second_start])

    async def test_slow_connect_does_not_allow_a_wire_burst(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        policy.update_request_rate(2.0)
        completions: list[float] = []

        async def _read(*args: object) -> list[int]:
            clock.now += 1.0
            completions.append(clock.now)
            return [1]

        await policy.run(async_unit, 2, _read, 41020, 1, is_read=True)
        await policy.run(async_unit, 3, _read, 41020, 1, is_read=True)

        assert completions == pytest.approx([101.0, 102.0 + REQUEST_GAP_SECONDS])

    async def test_start_to_start_pacing_preserves_hardware_quiet_floor(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        sleeps: list[float],
    ) -> None:
        # At 4.0 req/s (250 ms interval) with a 115 ms wire reply, start-to-start
        # pacing waits only 135 ms (above the 100 ms hardware floor).
        policy.update_request_rate(4.0)
        starts: list[float] = []

        async def _slow_reply(*_args: object) -> list[int]:
            starts.append(clock.now)
            clock.now += 0.115
            return [1]

        await policy.run(async_unit, 2, _slow_reply, 41100, 7, is_read=True)
        await policy.run(async_unit, 3, _slow_reply, 41100, 7, is_read=True)

        assert starts == pytest.approx([100.0, 100.25])
        assert sleeps == pytest.approx([0.135])

        # At 8.0 req/s (125 ms interval) with a 115 ms wire reply, start-to-start
        # would leave only 10 ms quiet time; the 100 ms hardware floor wins.
        sleeps.clear()
        starts.clear()
        policy.update_request_rate(8.0)
        clock.now = 200.0
        await policy.run(async_unit, 2, _slow_reply, 41100, 7, is_read=True)
        await policy.run(async_unit, 3, _slow_reply, 41100, 7, is_read=True)

        assert starts == pytest.approx([200.0, 200.115 + REQUEST_GAP_SECONDS])
        assert sleeps == pytest.approx([REQUEST_GAP_SECONDS])

    async def test_priority_gate_runs_writes_and_reads_ahead_of_optional_bursts(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
    ) -> None:
        holder_entered = asyncio.Event()
        release_holder = asyncio.Event()
        order: list[str] = []

        async def _holder(*_args: object) -> list[int]:
            holder_entered.set()
            await release_holder.wait()
            order.append("holder")
            return [0]

        async def _record(label: str) -> Callable[..., Awaitable[list[int]]]:
            async def _op(*_args: object) -> list[int]:
                order.append(label)
                return [1]

            return _op

        async def _run_optional(label: str) -> list[int]:
            with policy.optional_reads():
                assert policy.in_optional_reads
                op = await _record(label)
                return await policy.run(async_unit, 2, op, 41027, 1, is_read=True)

        holder_task = asyncio.create_task(
            policy.run(async_unit, 2, _holder, 41020, 2, is_read=True)
        )
        await asyncio.wait_for(holder_entered.wait(), 5)

        opt_1 = asyncio.create_task(_run_optional("optional_1"))
        opt_2 = asyncio.create_task(_run_optional("optional_2"))
        await asyncio.sleep(0)
        flow_read = asyncio.create_task(
            policy.run(
                async_unit,
                2,
                await _record("airflow"),
                41020,
                2,
                is_read=True,
                priority=PRIORITY_NORMAL,
            )
        )
        user_write = asyncio.create_task(
            policy.run(
                async_unit,
                2,
                await _record("write"),
                41120,
                3,
                is_read=False,
                priority=PRIORITY_WRITE,
            )
        )
        explicit_low = asyncio.create_task(
            policy.run(
                async_unit,
                2,
                await _record("optional_3"),
                41027,
                1,
                is_read=True,
                priority=PRIORITY_LOW,
            )
        )
        await asyncio.sleep(0)

        release_holder.set()
        await asyncio.gather(holder_task, opt_1, opt_2, flow_read, user_write, explicit_low)
        assert not policy.in_optional_reads
        assert order == ["holder", "write", "airflow", "optional_1", "optional_2", "optional_3"]

    async def test_priority_gate_cancelled_waiter_passes_ownership_cleanly(
        self,
        policy: TransportPolicy,
    ) -> None:
        gate = policy._operation_lock
        await gate.acquire(PRIORITY_NORMAL)

        cancelled_while_queued = asyncio.create_task(gate.acquire(PRIORITY_NORMAL))
        cancelled_at_wake = asyncio.create_task(gate.acquire(PRIORITY_WRITE))
        survivor = asyncio.create_task(gate.acquire(PRIORITY_LOW))
        await asyncio.sleep(0)

        # Cancel one waiter while queued; cancel the write waiter right after ownership transfers.
        cancelled_while_queued.cancel()
        with pytest.raises(asyncio.CancelledError):
            await cancelled_while_queued

        gate.release()
        cancelled_at_wake.cancel()
        with pytest.raises(asyncio.CancelledError):
            await cancelled_at_wake

        await asyncio.wait_for(survivor, 5)
        gate.release()

    async def test_concurrent_reads_do_not_claim_the_same_slot(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        policy.update_request_rate(2.0)
        starts: list[float] = []

        async def _read(*args: object) -> list[int]:
            starts.append(clock.now)
            await asyncio.sleep(0)
            return [1]

        await asyncio.wait_for(
            asyncio.gather(
                *(
                    policy.run(async_unit, slave, _read, 41020, 1, is_read=True)
                    for slave in (2, 3, 4)
                )
            ),
            5,
        )

        assert starts == pytest.approx([100.0, 100.5, 101.0])

    async def test_writes_do_not_wait_for_read_slots(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        sleeps: list[float],
    ) -> None:
        policy.update_request_rate(0.5)
        await _run(policy, async_unit, AsyncMock(return_value=[1]))
        for register in (41120, 41121, 41132):
            await policy.run(async_unit, 2, AsyncMock(), register, 0, is_read=False)
        assert sleeps == []

        await _run(policy, async_unit, AsyncMock(return_value=[1]))

        assert sleeps == [2.0]

    async def test_rate_change_is_applied_to_an_already_waiting_read(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        policy.update_request_rate(2.0)
        await _run(policy, async_unit, AsyncMock(return_value=[1]))
        waits: list[float] = []

        async def _sleep(seconds: float) -> None:
            waits.append(seconds)
            clock.now += seconds
            policy.update_request_rate(0.5)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _sleep
        )

        await _run(policy, async_unit, AsyncMock(return_value=[1]))

        assert waits == [0.5, 1.5]
        assert clock.now == 102.0

    @pytest.mark.parametrize("shutdown", [False, True], ids=["cancel", "shutdown"])
    async def test_waiting_read_does_not_run_after_cancellation_or_shutdown(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        clock: SimpleNamespace,
        monkeypatch: pytest.MonkeyPatch,
        shutdown: bool,
    ) -> None:
        policy.update_request_rate(2.0)
        await _run(policy, async_unit, AsyncMock(return_value=[1]))
        waiting = asyncio.Event()
        resume = asyncio.Event()

        async def _sleep(seconds: float) -> None:
            waiting.set()
            await resume.wait()
            clock.now += seconds

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _sleep
        )
        operation = AsyncMock(return_value=[1])
        tasks_before = asyncio.all_tasks()
        task = asyncio.create_task(_run(policy, async_unit, operation))
        try:
            await asyncio.wait_for(waiting.wait(), 5)
            if shutdown:
                policy.shutdown()
                # Wakes immediately without waiting for the sleep to complete.
                with pytest.raises(ClientClosedError):
                    await asyncio.wait_for(task, 1)
                assert asyncio.all_tasks() == tasks_before
            else:
                task.cancel()
                with pytest.raises(asyncio.CancelledError):
                    await asyncio.wait_for(task, 5)
                assert asyncio.all_tasks() == tasks_before
                clock.now += 1.0
                assert await _run(policy, async_unit, AsyncMock(return_value=[1])) == [1]
        finally:
            resume.set()
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)
        operation.assert_not_awaited()

    @pytest.mark.parametrize("rate", [0.0, -1.0, float("nan"), float("inf"), True, 10**400])
    def test_invalid_rate_is_rejected(self, policy: TransportPolicy, rate: float) -> None:
        with pytest.raises(ValueError, match="positive and finite"):
            policy.update_request_rate(rate)


class TestLinkRecycling:
    @pytest.mark.parametrize(
        "error",
        [ModbusTimeoutError("silent"), ModbusProtocolError("garbled")],
        ids=["timeout", "protocol-error"],
    )
    async def test_consecutive_timeouts_drop_the_link(
        self, policy: TransportPolicy, async_unit: AsyncMock, error: Exception
    ) -> None:
        operation = AsyncMock(side_effect=error)

        await _run_failing(policy, async_unit, operation, times=3, expected=type(error))
        async_unit.disconnect.assert_awaited_once()
        diagnostics = policy.diagnostics()
        assert diagnostics["consecutive_timeouts"] == 0
        assert diagnostics["link_recycles"] == 1

    async def test_an_answer_resets_the_timeout_count(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        for slave in (2, 4, 6):
            with pytest.raises(ModbusTimeoutError):
                await policy.run(
                    async_unit, slave, AsyncMock(side_effect=_SILENT), 41020, 2, is_read=True
                )
            await policy.run(
                async_unit, slave + 1, AsyncMock(return_value=[1]), 41020, 2, is_read=True
            )

        async_unit.disconnect.assert_not_awaited()
        assert policy.diagnostics()["consecutive_timeouts"] == 0

    async def test_an_answering_gateway_does_not_count_as_a_dead_link(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        operation = AsyncMock(side_effect=GatewayTargetError())

        await _run_failing(policy, async_unit, operation, times=3, expected=GatewayTargetError)

        async_unit.disconnect.assert_not_awaited()
        assert policy.diagnostics()["consecutive_timeouts"] == 0

    async def test_a_failing_disconnect_is_not_raised(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        async_unit.disconnect.side_effect = ModbusConnectionError("already gone")
        operation = AsyncMock(side_effect=[_SILENT] * 3 + [[1]])

        await _run_failing(policy, async_unit, operation, times=3)

        async_unit.disconnect.assert_awaited_once()
        assert policy.diagnostics()["link_recycles"] == 1
        assert await policy.run(async_unit, 5, operation, 41020, 2, is_read=True) == [1]

    async def test_timeout_after_shutdown_does_not_recycle_the_link(
        self, policy: TransportPolicy, async_unit: AsyncMock
    ) -> None:
        await _run_failing(policy, async_unit, AsyncMock(side_effect=_SILENT), times=2)

        async def _timeout_after_shutdown(*_args: object) -> list[int]:
            policy.shutdown()
            raise _SILENT

        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 4, _timeout_after_shutdown, 41020, 2, is_read=True)

        async_unit.disconnect.assert_not_awaited()
        assert policy.diagnostics()["link_recycles"] == 0


class TestQuietWindow:
    async def test_a_recent_answer_keeps_the_link_up(
        self, quiet_policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        """Other units answered a moment ago, so the silent one is the problem."""
        await _run(quiet_policy, async_unit, AsyncMock(return_value=[1]))
        clock.now += 9.9

        await _run_failing(quiet_policy, async_unit, AsyncMock(side_effect=_SILENT), times=3)

        async_unit.disconnect.assert_not_awaited()
        assert quiet_policy.diagnostics()["consecutive_timeouts"] == 3
        assert quiet_policy.diagnostics()["link_recycles"] == 0

    async def test_a_fresh_link_is_not_recycled_at_once(
        self, quiet_policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        clock.now += 9.9
        await _run_failing(quiet_policy, async_unit, AsyncMock(side_effect=_SILENT), times=3)

        async_unit.disconnect.assert_not_awaited()
        assert quiet_policy.diagnostics()["consecutive_timeouts"] == 3
        assert quiet_policy.diagnostics()["link_recycles"] == 0

    async def test_a_link_quiet_for_the_whole_window_is_recycled_once(
        self, quiet_policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        clock.now += 10.0

        await _run_failing(quiet_policy, async_unit, AsyncMock(side_effect=_SILENT), times=3)

        async_unit.disconnect.assert_awaited_once()
        assert quiet_policy.diagnostics()["link_recycles"] == 1
        assert quiet_policy.diagnostics()["consecutive_timeouts"] == 0

        # Recycling starts a new quiet window, so the next timeouts wait for it.
        clock.now += 9.9
        await _run_failing(
            quiet_policy, async_unit, AsyncMock(side_effect=_SILENT), times=3, start_unit_id=5
        )
        async_unit.disconnect.assert_awaited_once()
        assert quiet_policy.diagnostics()["link_recycles"] == 1
        assert quiet_policy.diagnostics()["consecutive_timeouts"] == 3

    async def test_link_recycle_observer_is_notified_once(
        self, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        recycles: list[int] = []
        policy = _policy(10, on_link_recycle=lambda: recycles.append(1))
        clock.now += 10.0

        await _run_failing(policy, async_unit, AsyncMock(side_effect=_SILENT), times=3)

        async_unit.disconnect.assert_awaited_once()
        assert recycles == [1]
        assert policy.diagnostics()["link_recycles"] == 1

    async def test_link_recycle_observer_failure_does_not_prevent_disconnect(
        self, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        def fail_observer() -> None:
            raise RuntimeError("diagnostics unavailable")

        policy = _policy(10, on_link_recycle=fail_observer)
        clock.now += 10.0

        await _run_failing(policy, async_unit, AsyncMock(side_effect=_SILENT), times=3)

        async_unit.disconnect.assert_awaited_once()
        assert policy.diagnostics()["link_recycles"] == 1

    async def test_an_exception_response_proves_the_link_is_alive(
        self, quiet_policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        clock.now += 10.0
        operation = AsyncMock(
            side_effect=[_SILENT] * 2 + [IllegalDataAddressError()] + [_SILENT] * 4
        )

        await _run_failing(
            quiet_policy,
            async_unit,
            operation,
            times=7,
            expected=(ModbusTimeoutError, IllegalDataAddressError),
        )

        assert operation.await_count == 7
        async_unit.disconnect.assert_not_awaited()
        assert quiet_policy.diagnostics()["link_recycles"] == 0


class TestReadAnswerAge:
    async def test_only_answered_reads_count(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        assert policy.seconds_since_read_answer(2) is None
        assert policy.diagnostics()["seconds_since_any_answer"] is None

        await policy.run(async_unit, 2, AsyncMock(), 41120, 1, is_read=False)
        assert policy.seconds_since_read_answer(2) is None
        assert policy.diagnostics()["seconds_since_any_answer"] == 0.0

        await policy.run(
            async_unit, 2, AsyncMock(return_value=[0]), REGISTER_RF_COMM_STATUS, 1, is_read=True
        )
        assert policy.seconds_since_read_answer(2) is None
        assert policy.diagnostics()["seconds_since_any_answer"] == 0.0

        await _run(policy, async_unit, AsyncMock(return_value=[1, 2]))
        assert policy.seconds_since_read_answer(2) == 0.0
        clock.now += 2.5
        assert policy.seconds_since_read_answer(2) == 2.5
        assert policy.seconds_since_read_answer(3) is None


class TestPolicyUnit:
    async def test_register_requests_go_through_the_policy(self, policy: TransportPolicy) -> None:
        link = MockModbusConnection()
        mock_unit = link.for_unit(2)
        mock_unit.holding[41020] = [30, 31]
        unit = PolicyUnit(mock_unit, 2, policy)

        assert await unit.read_holding_registers(41020, 2) == [30, 31]
        await unit.write_register(41120, 3)
        await unit.write_registers(42000, [50, 10])

        assert mock_unit.holding[41120] == 3
        assert mock_unit.holding[42000] == 50
        assert mock_unit.holding[42001] == 10
        assert policy.answered_requests == 3
        assert policy.seconds_since_read_answer(2) == 0.0

    async def test_allowlisted_lifecycle_and_timing_methods_are_delegated(
        self, policy: TransportPolicy
    ) -> None:
        raw_unit = MagicMock(spec=ModbusUnit)
        raw_unit.connected = True
        raw_unit.disconnect = AsyncMock()

        def _unsub() -> None:
            return None

        raw_unit.on_connection_lost.return_value = _unsub
        unit = PolicyUnit(raw_unit, 4, policy)

        unit.set_message_spacing(0.1)
        unit.require_timeout(2.5)
        unit.require_connect_delay(0.5)
        returned_unsub = unit.on_connection_lost(_unsub)
        await unit.disconnect()

        assert unit.unit_id == 4
        assert unit.connected is True
        raw_unit.set_message_spacing.assert_called_once_with(0.1)
        raw_unit.require_timeout.assert_called_once_with(2.5)
        raw_unit.require_connect_delay.assert_called_once_with(0.5)
        raw_unit.on_connection_lost.assert_called_once_with(_unsub)
        assert returned_unsub is _unsub
        raw_unit.disconnect.assert_awaited_once()

    @pytest.mark.parametrize(
        ("unit_id", "register", "value"),
        [
            (2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE),
            (2, REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD),
            (1, REGISTER_GATEWAY_CREATE_NODE, 3),
            (1, REGISTER_GATEWAY_REMOVE_NODE, 3),
            (1, REGISTER_GATEWAY_SOFT_RESET, GATEWAY_SOFT_RESET_CODE),
        ],
        ids=[
            "schedule-delete",
            "schedule-add",
            "gateway-create-node",
            "gateway-remove-node",
            "gateway-soft-reset",
        ],
    )
    @pytest.mark.parametrize(
        "error",
        [
            ModbusTimeoutError("silent"),
            ModbusProtocolError("garbled"),
            ModbusConnectionError("gone"),
            GatewayTargetError(),
        ],
        ids=["timeout", "protocol", "connection", "gateway-target"],
    )
    async def test_non_idempotent_command_writes_never_retry(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        sleeps: list[float],
        unit_id: int,
        register: int,
        value: int,
        error: Exception,
    ) -> None:
        async_unit.write_register = AsyncMock(side_effect=error)
        policy_unit = PolicyUnit(async_unit, unit_id, policy)

        with pytest.raises(type(error)):
            await policy_unit.write_register(register, value)

        assert async_unit.write_register.await_count == 1
        assert sleeps == []

    async def test_multi_register_write_touching_non_idempotent_command_never_retries(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        sleeps: list[float],
    ) -> None:
        async_unit.write_registers = AsyncMock(side_effect=ModbusTimeoutError("silent"))
        unit = PolicyUnit(async_unit, 2, policy)

        with pytest.raises(ModbusTimeoutError):
            await unit.write_registers(REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_DELETE])

        assert async_unit.write_registers.await_count == 1
        assert sleeps == []

    async def test_run_shielded_completes_cleanup_despite_caller_cancellation(
        self, policy: TransportPolicy
    ) -> None:
        assert await policy.run_shielded(AsyncMock(return_value="ok")) == "ok"

        started = asyncio.Event()
        release = asyncio.Event()
        finished = False

        async def _cleanup() -> str:
            nonlocal finished
            started.set()
            await release.wait()
            finished = True
            return "cleaned"

        caller = asyncio.create_task(policy.run_shielded(_cleanup))
        await asyncio.wait_for(started.wait(), 5)
        caller.cancel()
        await asyncio.sleep(0)
        caller.cancel()
        assert finished is False
        release.set()
        with pytest.raises(asyncio.CancelledError):
            await asyncio.wait_for(caller, 5)
        assert finished is True

        # A cancelled shielded operation whose inner coroutine fails still re-raises CancelledError.
        started2 = asyncio.Event()
        release2 = asyncio.Event()

        async def _failing_cleanup() -> None:
            started2.set()
            await release2.wait()
            raise RuntimeError("cleanup boom")

        caller2 = asyncio.create_task(policy.run_shielded(_failing_cleanup))
        await asyncio.wait_for(started2.wait(), 5)
        caller2.cancel()
        await asyncio.sleep(0)
        release2.set()
        with pytest.raises(asyncio.CancelledError):
            await asyncio.wait_for(caller2, 5)

        # Without caller cancellation, inner exceptions propagate normally.
        with pytest.raises(RuntimeError, match="uncancelled boom"):
            await policy.run_shielded(AsyncMock(side_effect=RuntimeError("uncancelled boom")))

    @pytest.mark.parametrize(
        "error",
        [
            ModbusConnectionError("gone"),
            GatewayTargetError(),
            ModbusTimeoutError("silent"),
        ],
    )
    async def test_no_retry_suppresses_retries_and_sleeps_on_write(
        self,
        policy: TransportPolicy,
        async_unit: AsyncMock,
        sleeps: list[float],
        error: Exception,
    ) -> None:
        async_unit.write_register = AsyncMock(side_effect=error)
        policy_unit = PolicyUnit(async_unit, 2, policy)

        with pytest.raises(type(error)):
            await policy_unit.write_register(41120, 3, no_retry=True)

        assert async_unit.write_register.await_count == 1
        assert sleeps == []

    async def test_write_registers_paces_when_touching_paced_registers(
        self, policy: TransportPolicy, sleeps: list[float]
    ) -> None:
        policy.update_request_rate(2.0)  # 0.5 s spacing
        link = MockModbusConnection()
        gw_unit = PolicyUnit(link.for_unit(1), 1, policy)

        await gw_unit.write_registers(43000, [0xC874, 0x0001])
        await gw_unit.write_registers(43002, [0x1234, 0x0000])

        assert sleeps == [0.5]
        assert link.for_unit(1).holding[43000] == 0xC874
        assert link.for_unit(1).holding[43001] == 0x0001
        assert link.for_unit(1).holding[43002] == 0x1234
        assert link.for_unit(1).holding[43003] == 0x0000

    async def test_clear_read_quarantine_and_clear_unit_state(
        self, policy: TransportPolicy, async_unit: AsyncMock, clock: SimpleNamespace
    ) -> None:
        # Quarantine two units and record a last-read answer on unit 2.
        await policy.run(async_unit, 2, AsyncMock(return_value=[10]), 41020, 1, is_read=True)
        assert policy.seconds_since_read_answer(2) == 0.0
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 1, AsyncMock(side_effect=_SILENT), 41019, 2, is_read=True)
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 2, AsyncMock(side_effect=_SILENT), 41020, 1, is_read=True)
        assert policy.read_quarantined(1)
        assert policy.read_quarantined(2)

        # Clearing a single unit leaves other units quarantined.
        policy.clear_read_quarantine(1)
        assert not policy.read_quarantined(1)
        assert policy.read_quarantined(2)

        # clear_unit_state clears both quarantine and last-read timestamp for that unit.
        policy.clear_unit_state(2)
        assert not policy.read_quarantined(2)
        assert policy.seconds_since_read_answer(2) is None

        # clear_read_quarantine(None) clears every quarantined unit at once.
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 1, AsyncMock(side_effect=_SILENT), 41019, 2, is_read=True)
        with pytest.raises(ModbusTimeoutError):
            await policy.run(async_unit, 3, AsyncMock(side_effect=_SILENT), 41020, 1, is_read=True)
        policy.clear_read_quarantine()
        assert not policy.read_quarantined(1)
        assert not policy.read_quarantined(3)
        del clock

    @pytest.mark.parametrize("bad_unit_id", [0, -1, 248, True, False, "1", 1.0])
    def test_policy_unit_rejects_invalid_unit_ids(
        self, policy: TransportPolicy, bad_unit_id: object
    ) -> None:
        raw_unit = MockModbusConnection().for_unit(1)
        with pytest.raises(ValueError, match="between 1 and 247"):
            PolicyUnit(raw_unit, bad_unit_id, policy)  # type: ignore[arg-type]

    @pytest.mark.parametrize(
        "attr_name",
        [
            "mask_write_register",
            "read_write_registers",
            "write_coil",
            "write_coils",
            "write_file_record",
            "read_input_registers",
            "read_coils",
            "read_discrete_inputs",
            "read_file_record",
            "read_fifo_queue",
            "read_exception_status",
            "get_comm_event_counter",
            "get_comm_event_log",
            "report_server_id",
            "read_device_identification",
            "diagnostics",
            "_client",
            "_conn",
            "client",
            "connection",
            "execute_pdu",
        ],
    )
    def test_policy_unit_blocks_non_allowlisted_attributes_fail_closed(
        self, policy: TransportPolicy, attr_name: str
    ) -> None:
        raw_unit = MockModbusConnection().for_unit(1)
        setattr(raw_unit, "_client", object())
        setattr(raw_unit, "_conn", object())
        setattr(raw_unit, "execute_pdu", lambda *_args: None)
        gw_unit = PolicyUnit(raw_unit, 1, policy)
        assert not hasattr(gw_unit, attr_name)
        with pytest.raises(AttributeError):
            getattr(gw_unit, attr_name)

    async def test_policy_unit_slave_1_bounds_and_type_guards(
        self, policy: TransportPolicy
    ) -> None:
        gw_unit = PolicyUnit(MockModbusConnection().for_unit(1), 1, policy)

        # Read guard: non-strict-int, count < 1, negative/overflow address, forbidden cloud range.
        for bad_addr, bad_count in (
            (True, 1),
            (41019, True),
            (41019, 0),
            (41019, -2),
            (-1, 1),
            (0xFFFF, 2),
            (41030, 1),
            (41025, 10),
        ):
            with pytest.raises(ValueError):
                await gw_unit.read_holding_registers(bad_addr, bad_count)

        # Single write guard: non-strict-int, out-of-range u16, non-allowlist, bad reset/DST/node.
        for bad_addr, bad_val in (
            (True, 0),
            (41000, 0),
            (41021, True),
            (41021, -1),
            (41021, 0x10000),
            (41021, 99),
            (41107, 56789),
            (REGISTER_GATEWAY_CREATE_NODE, 1),
            (REGISTER_GATEWAY_CREATE_NODE, 17),
            (REGISTER_GATEWAY_REMOVE_NODE, 1),
            (REGISTER_GATEWAY_REMOVE_NODE, 17),
        ):
            with pytest.raises(ValueError):
                await gw_unit.write_register(bad_addr, bad_val)

        # Multi-write guard: non-strict-int, empty, overflow, bad value, reset/non-allowlist/DST.
        bad_multi: tuple[tuple[int, list[int]], ...] = (
            (True, [0]),
            (43000, []),
            (-1, [0]),
            (0xFFFF, [0, 1]),
            (43000, [True]),
            (43000, [-1]),
            (43000, [0x10000]),
            (41107, [12345]),
            (43000, [0, 0, 0, 0, 0, 0, 0]),
            (41021, [99, 60]),
            (REGISTER_GATEWAY_CREATE_NODE, [1]),
        )
        for bad_addr, bad_vals in bad_multi:
            with pytest.raises(ValueError):
                await gw_unit.write_registers(bad_addr, bad_vals)

    async def test_policy_unit_enforces_unit_tag_allowlist_on_slaves_2_to_16(
        self, policy: TransportPolicy
    ) -> None:
        link = MockModbusConnection()
        unit = PolicyUnit(link.for_unit(2), 2, policy)

        # Readable tag selector allows user tags and Tag 33, rejects forbidden/bool tag IDs.
        await unit.write_register(REGISTER_TAG_READ_SELECTOR, 11)
        await unit.write_register(REGISTER_TAG_READ_SELECTOR, TAG_ID_AVAILABLE_SENSORS)
        for bad_tag in (0, 60110, True):
            with pytest.raises(ValueError, match="readable tag allowlist"):
                await unit.write_register(REGISTER_TAG_READ_SELECTOR, bad_tag)

        # Writable tag ID allows user tags only, rejects Tag 33 and forbidden/bool tag IDs.
        await unit.write_register(REGISTER_TAG_WRITE_ID, 11)
        await unit.write_registers(REGISTER_TAG_WRITE_ID, [11, 0, 30, 0])
        for bad_write_tag in (TAG_ID_AVAILABLE_SENSORS, 0, 60110, True):
            with pytest.raises(ValueError, match="writable user tag allowlist"):
                await unit.write_register(REGISTER_TAG_WRITE_ID, bad_write_tag)
            with pytest.raises(ValueError, match="writable user tag allowlist"):
                await unit.write_registers(REGISTER_TAG_WRITE_ID, [bad_write_tag, 0, 0, 0])
