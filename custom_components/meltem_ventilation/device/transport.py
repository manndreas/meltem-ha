"""Retry policy for every Meltem unit reached through one gateway link."""

from __future__ import annotations

import asyncio
import logging
import math
import time
from collections import deque
from collections.abc import Awaitable, Callable
from datetime import UTC, datetime
from typing import Any, Literal

from modbus_connection import (
    ClientClosedError,
    GatewayPathUnavailableError,
    GatewayTargetError,
    ModbusConnectionError,
    ModbusExceptionError,
    ModbusProtocolError,
    ModbusTimeoutError,
    ModbusUnit,
)

from ..const import BRIDGE_RF_REGISTERS, TRANSPORT_READ_RECOVERY_SECONDS

_LOGGER = logging.getLogger(__name__)

async_sleep = asyncio.sleep

# The gateway answered for a unit behind it that did not.
_GATEWAY_TARGET_ERRORS = (GatewayTargetError, GatewayPathUnavailableError)
NO_ANSWER_ERRORS = (ModbusTimeoutError, ModbusProtocolError)
COMMUNICATION_WINDOW_SECONDS = 300.0
RequestOutcome = Literal["success", "no_answer", "modbus_exception", "other"]


class ReadQuarantinedError(ModbusProtocolError):
    """A read was not sent because an earlier response may still arrive."""


class TransportPolicy:
    """Quarantine uncertain reads and retry eligible requests once.

    One policy is shared by all units on a gateway link. The link is recycled
    after a run of timeouts only if no request got any answer for a while, so
    silent units do not count as a dead link while their neighbours answer.
    """

    def __init__(
        self,
        *,
        disconnect_after_timeouts: int,
        link_quiet_seconds: float,
        connection_retry_delay: float,
        on_request: Callable[[RequestOutcome], None] | None = None,
        on_link_recycle: Callable[[], None] | None = None,
    ) -> None:
        self._disconnect_after_timeouts = disconnect_after_timeouts
        self._link_quiet_seconds = link_quiet_seconds
        self._connection_retry_delay = connection_retry_delay
        self._on_request = on_request
        self._on_link_recycle = on_link_recycle
        self._consecutive_timeouts = 0
        # Creating the policy and recycling the link both start a quiet window.
        self._quiet_since = time.monotonic()
        self._last_answer_at: float | None = None
        self._last_answer_timestamp: float | None = None
        self._answered_requests = 0
        self._last_read_answer: dict[int, float] = {}
        self._link_recycles = 0
        self._operation_lock = asyncio.Lock()
        self._unanswered_reads: dict[int, float] = {}
        self._read_interval = 0.0
        self._last_read_finished: float | None = None
        self._closed = False
        self._closed_event = asyncio.Event()
        self._request_samples: deque[tuple[float, float | None]] = deque(maxlen=10000)

    def update_request_rate(self, max_requests_per_second: float) -> None:
        """Limit read attempts across every unit sharing this policy."""

        if not math.isfinite(max_requests_per_second) or max_requests_per_second <= 0:
            raise ValueError("The maximum read request rate must be positive and finite")
        self._read_interval = 1.0 / max_requests_per_second

    @property
    def closed(self) -> bool:
        """Return whether ``shutdown()`` has been called."""

        return self._closed

    def shutdown(self) -> None:
        """Reject requests still waiting for a read slot or retry delay."""

        self._closed = True
        self._closed_event.set()

    async def _sleep_until_closed(self, seconds: float) -> None:
        """Sleep for ``seconds`` unless ``shutdown()`` wakes the waiter early."""

        if self._closed:
            return
        sleep_task: asyncio.Task[Any] = asyncio.create_task(async_sleep(seconds))
        closed_task: asyncio.Task[Any] = asyncio.create_task(self._closed_event.wait())
        try:
            done, pending = await asyncio.wait(
                (sleep_task, closed_task), return_when=asyncio.FIRST_COMPLETED
            )
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            if sleep_task in done:
                sleep_task.result()
        except BaseException:
            for task in (sleep_task, closed_task):
                task.cancel()
            await asyncio.gather(sleep_task, closed_task, return_exceptions=True)
            raise

    @property
    def answered_requests(self) -> int:
        """Return the number of requests that received a valid response."""

        return self._answered_requests

    def read_quarantined(self, unit_id: int) -> bool:
        """Return whether an unanswered read has not yet been cleared by a unit response."""

        return unit_id in self._unanswered_reads

    def read_delayed(self, unit_id: int) -> bool:
        """Return whether the unit's recovery pause is still active."""

        return time.monotonic() < self._unanswered_reads.get(unit_id, 0.0)

    async def _wait_for_read_slot(self) -> None:
        """Space individual Modbus read telegrams from completion to start.

        Complements the coordinator's start-to-start job pacing by throttling
        multi-block room reads, retries, and raw tool reads on the wire.
        """

        while self._last_read_finished is not None and not self._closed:
            remaining = self._last_read_finished + self._read_interval - time.monotonic()
            if remaining <= 0:
                return
            await self._sleep_until_closed(remaining)

    def seconds_since_read_answer(self, unit_id: int) -> float | None:
        """Return the age of the last successful register read for one unit."""

        answered_at = self._last_read_answer.get(unit_id)
        if answered_at is None:
            return None
        return time.monotonic() - answered_at

    def diagnostics(self) -> dict[str, float | int | None]:
        """Return the link health counters."""

        self._prune_samples(time.monotonic())
        durations = [duration for _, duration in self._request_samples if duration is not None]
        return {
            "consecutive_timeouts": self._consecutive_timeouts,
            "link_recycles": self._link_recycles,
            "last_answer_timestamp": self._last_answer_timestamp,
            "seconds_since_any_answer": (
                None
                if self._last_answer_at is None
                else round(time.monotonic() - self._last_answer_at, 1)
            ),
            "request_sample_count": len(self._request_samples),
            "request_window_seconds": COMMUNICATION_WINDOW_SECONDS,
            "request_success_rate": (
                100.0 * len(durations) / len(self._request_samples)
                if self._request_samples
                else None
            ),
            "mean_response_time_ms": sum(durations) / len(durations) if durations else None,
        }

    def _prune_samples(self, now: float) -> None:
        while (
            self._request_samples
            and self._request_samples[0][0] <= now - COMMUNICATION_WINDOW_SECONDS
        ):
            self._request_samples.popleft()

    def _record_request(self, started_at: float, *, success: bool) -> None:
        finished_at = time.monotonic()
        self._prune_samples(finished_at)
        self._request_samples.append(
            (finished_at, (finished_at - started_at) * 1000.0 if success else None)
        )

    @staticmethod
    def _request_outcome(error: Exception) -> RequestOutcome:
        if isinstance(error, ModbusExceptionError):
            return "modbus_exception"
        if isinstance(error, (*NO_ANSWER_ERRORS, ModbusConnectionError)):
            return "no_answer"
        return "other"

    def _notify_request(self, outcome: RequestOutcome) -> None:
        if self._on_request is None or self._closed:
            return
        try:
            self._on_request(outcome)
        except Exception:
            _LOGGER.exception("Failed to record cumulative Modbus request diagnostics")

    def _notify_link_recycle(self) -> None:
        if self._on_link_recycle is None or self._closed:
            return
        try:
            self._on_link_recycle()
        except Exception:
            _LOGGER.exception("Failed to record cumulative Modbus link diagnostics")

    async def run[T](
        self,
        unit: ModbusUnit,
        unit_id: int,
        operation: Callable[..., Awaitable[T]],
        *args: Any,
        is_read: bool,
    ) -> T:
        """Run one request under the shared policy and quarantine unanswered reads."""

        async with self._operation_lock:
            if is_read:
                self._ensure_read_allowed(unit_id)
            try:
                result = await self._attempt(unit, unit_id, operation, *args, is_read=is_read)
            except ClientClosedError:
                raise
            except ModbusConnectionError:
                if is_read:
                    raise
                await self._sleep_until_closed(self._connection_retry_delay)
                result = await self._attempt(unit, unit_id, operation, *args, is_read=is_read)
            except _GATEWAY_TARGET_ERRORS:
                result = await self._attempt(unit, unit_id, operation, *args, is_read=is_read)
            except NO_ANSWER_ERRORS:
                if is_read:
                    raise
                result = await self._attempt(unit, unit_id, operation, *args, is_read=is_read)

            if is_read and (not args or args[0] not in BRIDGE_RF_REGISTERS):
                self._unanswered_reads.pop(unit_id, None)
                self._last_read_answer[unit_id] = time.monotonic()
            return result

    def _ensure_read_allowed(self, unit_id: int) -> None:
        if self._closed:
            raise ClientClosedError("The Meltem gateway client was shut down")
        if self.read_delayed(unit_id):
            raise ReadQuarantinedError(
                f"Unit {unit_id} is quarantined after an unanswered register read"
            )

    def _quarantine_read(self, unit_id: int) -> None:
        self._unanswered_reads[unit_id] = time.monotonic() + TRANSPORT_READ_RECOVERY_SECONDS

    async def _record_attempt_failure(
        self, unit: ModbusUnit, unit_id: int, started_at: float, err: Exception, *, is_read: bool
    ) -> None:
        if is_read and isinstance(err, (*NO_ANSWER_ERRORS, ModbusConnectionError)):
            self._quarantine_read(unit_id)
        self._record_request(started_at, success=False)
        self._notify_request(self._request_outcome(err))
        if isinstance(err, ModbusExceptionError):
            self._link_answered()
        elif isinstance(err, NO_ANSWER_ERRORS):
            await self._count_timeout(unit)

    async def _attempt[T](
        self,
        unit: ModbusUnit,
        unit_id: int,
        operation: Callable[..., Awaitable[T]],
        *args: Any,
        is_read: bool,
    ) -> T:
        """Run one serialized request and update link health."""

        if is_read:
            await self._wait_for_read_slot()
        if self._closed:
            raise ClientClosedError("The Meltem gateway client was shut down")
        started_at = time.monotonic()
        try:
            result = await operation(*args)
        except asyncio.CancelledError:
            if is_read:
                self._quarantine_read(unit_id)
            raise
        except ClientClosedError:
            raise
        except Exception as err:
            await self._record_attempt_failure(unit, unit_id, started_at, err, is_read=is_read)
            raise
        else:
            self._record_request(started_at, success=True)
            self._notify_request("success")
            self._link_answered()
            return result
        finally:
            if is_read:
                # Completion-based spacing also covers a slow connect
                # or time spent waiting inside the underlying link.
                self._last_read_finished = time.monotonic()

    def _link_answered(self) -> None:
        self._answered_requests += 1
        self._consecutive_timeouts = 0
        self._quiet_since = self._last_answer_at = time.monotonic()
        self._last_answer_timestamp = datetime.now(UTC).timestamp()

    async def _count_timeout(self, unit: ModbusUnit) -> None:
        self._consecutive_timeouts += 1
        if self._consecutive_timeouts < self._disconnect_after_timeouts:
            return
        quiet_for = time.monotonic() - self._quiet_since
        if quiet_for < self._link_quiet_seconds:
            return
        _LOGGER.info(
            "Recycling the Meltem gateway link after %s timeouts and %.0f s without any answer",
            self._consecutive_timeouts,
            quiet_for,
        )
        self._consecutive_timeouts = 0
        self._quiet_since = time.monotonic()
        self._link_recycles += 1
        self._notify_link_recycle()
        try:
            await unit.disconnect()
        except ModbusConnectionError as err:
            _LOGGER.debug("Dropping the Meltem gateway link failed: %s", err)


class PolicyUnit:
    """A ``ModbusUnit`` whose register requests follow a ``TransportPolicy``."""

    def __init__(self, unit: ModbusUnit, unit_id: int, policy: TransportPolicy) -> None:
        self._unit = unit
        self._unit_id = unit_id
        self._policy = policy

    def __getattr__(self, name: str) -> Any:
        return getattr(self._unit, name)

    @property
    def unit_id(self) -> int:
        """The Modbus unit ID this handle talks to."""

        return self._unit_id

    @property
    def connected(self) -> bool:
        return self._unit.connected

    async def read_holding_registers(self, address: int, count: int) -> list[int]:
        return await self._run(self._unit.read_holding_registers, address, count, is_read=True)

    async def write_register(self, address: int, value: int) -> None:
        await self._run(self._unit.write_register, address, value, is_read=False)

    async def write_registers(self, address: int, values: list[int]) -> None:
        await self._run(self._unit.write_registers, address, values, is_read=False)

    async def _run[T](self, operation: Callable[..., Awaitable[T]], *args: Any, is_read: bool) -> T:
        return await self._policy.run(self._unit, self._unit_id, operation, *args, is_read=is_read)
