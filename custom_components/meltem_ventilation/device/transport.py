"""Retry policy for every Meltem unit reached through one gateway link."""

from __future__ import annotations

import asyncio
import contextvars
import heapq
import logging
import time
from collections import deque
from collections.abc import Awaitable, Callable, Iterator
from contextlib import contextmanager
from datetime import UTC, datetime
from typing import Any, Final, Literal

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

from ..coercion import is_finite_number, is_strict_int
from ..const import (
    ALLOWED_GATEWAY_DST_TYPES,
    ALLOWED_USER_TAG_IDS,
    BRIDGE_RF_REGISTERS,
    DEFAULT_GATEWAY_DEVICE_ID,
    GATEWAY_SOFT_RESET_CODE,
    MAX_UNIT_SLAVE,
    MIN_UNIT_SLAVE,
    PACED_WRITE_REGISTERS,
    READ_ONLY_DIAGNOSTIC_TAG_IDS,
    REGISTER_GATEWAY_BINDING_COMMAND,
    REGISTER_GATEWAY_BINDING_PRODUCT_ID,
    REGISTER_GATEWAY_BINDING_SERIAL,
    REGISTER_GATEWAY_CREATE_NODE,
    REGISTER_GATEWAY_DST_TYPE,
    REGISTER_GATEWAY_REMOVE_NODE,
    REGISTER_GATEWAY_SOFT_RESET,
    REGISTER_GATEWAY_TZ_OFFSET,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_WRITE_ID,
    REQUEST_GAP_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)

__all__ = [
    "COMMUNICATION_WINDOW_SECONDS",
    "NO_ANSWER_ERRORS",
    "PRIORITY_LOW",
    "PRIORITY_NORMAL",
    "PRIORITY_WRITE",
    "PolicyUnit",
    "ReadQuarantinedError",
    "RequestOutcome",
    "TransportPolicy",
    "async_sleep",
]

_LOGGER = logging.getLogger(__name__)

async_sleep = asyncio.sleep

# Request scheduling priorities on the shared gateway link (lower runs first).
PRIORITY_WRITE: Final = 0
PRIORITY_NORMAL: Final = 1
PRIORITY_LOW: Final = 2

# The gateway answered for a unit behind it that did not.
_GATEWAY_TARGET_ERRORS = (GatewayTargetError, GatewayPathUnavailableError)
NO_ANSWER_ERRORS = (ModbusTimeoutError, ModbusProtocolError)
COMMUNICATION_WINDOW_SECONDS = 300.0
RequestOutcome = Literal["success", "no_answer", "modbus_exception", "other"]

# Cloud / credential register block on slave 1 that must never be read.
_GATEWAY_FORBIDDEN_READ_START = 41030
_GATEWAY_FORBIDDEN_READ_END = 41098

# Strict compile-time allowlist of writable holding registers on slave 1.
_ALLOWED_GATEWAY_WRITE_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_GATEWAY_DST_TYPE,
        REGISTER_GATEWAY_TZ_OFFSET,
        REGISTER_GATEWAY_SOFT_RESET,
        REGISTER_GATEWAY_BINDING_PRODUCT_ID,
        REGISTER_GATEWAY_BINDING_PRODUCT_ID + 1,
        REGISTER_GATEWAY_BINDING_SERIAL,
        REGISTER_GATEWAY_BINDING_SERIAL + 1,
        REGISTER_GATEWAY_BINDING_COMMAND,
        REGISTER_GATEWAY_CREATE_NODE,
        REGISTER_GATEWAY_REMOVE_NODE,
    }
)

# Command registers whose writes have non-idempotent side effects on the
# gateway or ventilation unit and must never be automatically retried after a
# lost response (in addition to slave-1 soft reset on 41107).
_NON_IDEMPOTENT_COMMAND_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_SCHEDULE_COMMAND,
        REGISTER_GATEWAY_CREATE_NODE,
        REGISTER_GATEWAY_REMOVE_NODE,
    }
)

_ALLOWED_TAG_READ_IDS: Final[frozenset[int]] = ALLOWED_USER_TAG_IDS | READ_ONLY_DIAGNOSTIC_TAG_IDS


class ReadQuarantinedError(ModbusProtocolError):
    """A read was not sent because an earlier response may still arrive."""


class _PriorityGate:
    """Async mutual-exclusion gate waking the highest-priority waiter first.

    Ties within the same priority preserve FIFO arrival order. Cancelled
    waiters never lose wake-ups or leak ownership.
    """

    __slots__ = ("_locked", "_seq", "_waiters")

    def __init__(self) -> None:
        self._locked = False
        self._seq = 0
        self._waiters: list[tuple[int, int, asyncio.Future[None]]] = []

    def _has_live_waiters(self) -> bool:
        while self._waiters and self._waiters[0][2].done():
            heapq.heappop(self._waiters)
        return bool(self._waiters)

    async def acquire(self, priority: int) -> None:
        if not self._locked and not self._has_live_waiters():
            self._locked = True
            return
        loop = asyncio.get_running_loop()
        fut: asyncio.Future[None] = loop.create_future()
        self._seq += 1
        heapq.heappush(self._waiters, (priority, self._seq, fut))
        try:
            await fut
        except BaseException:
            if not fut.done():
                fut.cancel()
            elif not fut.cancelled():
                # Ownership was handed over before cancellation arrived.
                self.release()
            raise

    def release(self) -> None:
        while self._waiters:
            _, _, fut = heapq.heappop(self._waiters)
            if not fut.done():
                fut.set_result(None)
                return
        self._locked = False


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
        self._operation_lock = _PriorityGate()
        self._unanswered_reads: dict[int, float] = {}
        self._read_interval = 0.0
        self._last_read_started: float | None = None
        self._last_read_finished: float | None = None
        self._closed_event = asyncio.Event()
        self._request_samples: deque[tuple[float, float | None]] = deque(maxlen=10000)
        self._selector_write_depth: contextvars.ContextVar[int] = contextvars.ContextVar(
            f"meltem_selector_write_depth_{id(self)}", default=0
        )
        self._optional_read_depth: contextvars.ContextVar[int] = contextvars.ContextVar(
            f"meltem_optional_read_depth_{id(self)}", default=0
        )

    def update_request_rate(self, max_requests_per_second: float) -> None:
        """Limit read attempts across every unit sharing this policy."""

        if not is_finite_number(max_requests_per_second) or max_requests_per_second <= 0:
            raise ValueError("The maximum read request rate must be positive and finite")
        self._read_interval = 1.0 / max_requests_per_second

    @property
    def closed(self) -> bool:
        """Return whether ``shutdown()`` has been called."""

        return self._closed_event.is_set()

    def shutdown(self) -> None:
        """Reject requests still waiting for a read slot or retry delay."""

        self._closed_event.set()

    def _ensure_open(self) -> None:
        if self.closed:
            raise ClientClosedError("The Meltem gateway client was shut down")

    async def _sleep_until_closed(self, seconds: float) -> None:
        """Sleep for ``seconds`` unless ``shutdown()`` wakes the waiter early."""

        if self.closed:
            return
        sleep_task: asyncio.Task[Any] = asyncio.create_task(async_sleep(seconds))
        closed_task: asyncio.Task[Any] = asyncio.create_task(self._closed_event.wait())
        try:
            done, _ = await asyncio.wait(
                (sleep_task, closed_task), return_when=asyncio.FIRST_COMPLETED
            )
        finally:
            for task in (sleep_task, closed_task):
                task.cancel()
            await asyncio.gather(sleep_task, closed_task, return_exceptions=True)
        if sleep_task in done:
            sleep_task.result()

    async def async_sleep(self, seconds: float) -> None:
        """Sleep for ``seconds`` unless ``shutdown()`` wakes the waiter early."""

        self._ensure_open()
        await self._sleep_until_closed(seconds)
        self._ensure_open()

    async def run_shielded[T](self, operation: Callable[[], Awaitable[T]]) -> T:
        """Run ``operation`` to completion even if the caller task is cancelled.

        Any caller cancellation is deferred until ``operation`` finishes and
        then re-raised so protocol cleanup cannot be cut short mid-flight.
        """

        async def _run_op() -> T:
            return await operation()

        task: asyncio.Task[T] = asyncio.create_task(_run_op())
        cancelled = False
        while not task.done():
            try:
                await asyncio.wait({task})
            except asyncio.CancelledError:
                cancelled = True
        if cancelled:
            if not task.cancelled():
                task.exception()
            raise asyncio.CancelledError
        return task.result()

    @contextmanager
    def selector_writes(self) -> Iterator[None]:
        """Mark FC 0x06 writes inside this block as quarantined, paced read selectors."""

        token = self._selector_write_depth.set(self._selector_write_depth.get() + 1)
        try:
            yield
        finally:
            self._selector_write_depth.reset(token)

    @property
    def in_selector_writes(self) -> bool:
        """Return whether FC 0x06 writes currently run under read-selector protection."""

        return self._selector_write_depth.get() > 0

    @contextmanager
    def optional_reads(self) -> Iterator[None]:
        """Run optional/background requests at low priority behind writes and airflow polls."""

        token = self._optional_read_depth.set(self._optional_read_depth.get() + 1)
        try:
            yield
        finally:
            self._optional_read_depth.reset(token)

    @property
    def in_optional_reads(self) -> bool:
        """Return whether requests currently execute at low optional-read priority."""

        return self._optional_read_depth.get() > 0

    @property
    def answered_requests(self) -> int:
        """Return the number of requests that received a valid response."""

        return self._answered_requests

    def read_quarantined(self, unit_id: int) -> bool:
        """Return whether an unanswered read has not yet been cleared by a unit response."""

        return unit_id in self._unanswered_reads

    def read_delayed(self, unit_id: int) -> bool:
        """Return whether the unit's recovery pause is still active."""

        deadline = self._unanswered_reads.get(unit_id)
        return deadline is not None and time.monotonic() < deadline

    def clear_read_quarantine(self, unit_id: int | None = None) -> None:
        """Clear pending read-recovery quarantine for one unit or all units."""

        if unit_id is None:
            self._unanswered_reads.clear()
        else:
            self._unanswered_reads.pop(unit_id, None)

    def clear_unit_state(self, unit_id: int) -> None:
        """Clear per-unit read quarantine and last-read timestamp for one unit."""

        self._unanswered_reads.pop(unit_id, None)
        self._last_read_answer.pop(unit_id, None)

    async def _wait_for_read_slot(self) -> None:
        """Space paced Modbus telegrams start-to-start with a completion-to-start floor.

        Targets ``1 / max_requests_per_second`` between consecutive request
        starts while always preserving at least ``REQUEST_GAP_SECONDS`` of
        quiet wire time after the previous request finishes.
        """

        while self._last_read_finished is not None and self._read_interval > 0 and not self.closed:
            now = time.monotonic()
            start_interval_wait = (
                self._last_read_started + self._read_interval - now
                if self._last_read_started is not None
                else 0.0
            )
            completion_floor_wait = self._last_read_finished + REQUEST_GAP_SECONDS - now
            remaining = max(start_interval_wait, completion_floor_wait)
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

        now = time.monotonic()
        self._prune_samples(now)
        durations = [duration for _, duration in self._request_samples if duration is not None]
        sample_count = len(self._request_samples)
        return {
            "consecutive_timeouts": self._consecutive_timeouts,
            "link_recycles": self._link_recycles,
            "last_answer_timestamp": self._last_answer_timestamp,
            "seconds_since_any_answer": (
                None if self._last_answer_at is None else round(now - self._last_answer_at, 1)
            ),
            "request_sample_count": sample_count,
            "request_window_seconds": COMMUNICATION_WINDOW_SECONDS,
            "request_success_rate": (
                100.0 * len(durations) / sample_count if sample_count else None
            ),
            "mean_response_time_ms": sum(durations) / len(durations) if durations else None,
        }

    def _prune_samples(self, now: float) -> None:
        cutoff = now - COMMUNICATION_WINDOW_SECONDS
        while self._request_samples and self._request_samples[0][0] <= cutoff:
            self._request_samples.popleft()

    def _record_request(self, started_at: float, finished_at: float, *, success: bool) -> None:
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
        if self._on_request is None or self.closed:
            return
        try:
            self._on_request(outcome)
        except Exception:
            _LOGGER.exception("Failed to record cumulative Modbus request diagnostics")

    def _notify_link_recycle(self) -> None:
        if self._on_link_recycle is None:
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
        check_quarantine: bool = False,
        pace: bool = False,
        no_retry: bool = False,
        priority: int | None = None,
    ) -> T:
        """Run one request under the shared policy and quarantine unanswered reads."""

        enforce_quarantine = is_read or check_quarantine
        enforce_pace = is_read or pace
        effective_priority = self._resolve_priority(
            priority=priority,
            is_read=is_read,
            check_quarantine=check_quarantine,
        )
        self._ensure_open()
        await self._operation_lock.acquire(effective_priority)
        try:
            self._ensure_open()
            if enforce_quarantine and self.read_delayed(unit_id):
                raise ReadQuarantinedError(
                    f"Unit {unit_id} is quarantined after an unanswered register read"
                )
            result = await self._run_with_retries(
                unit,
                unit_id,
                operation,
                *args,
                enforce_pace=enforce_pace,
                enforce_quarantine=enforce_quarantine,
                no_retry=no_retry,
            )

            # Bridge-local 401xx RF registers are answered by the gateway, not the unit.
            if is_read and (not args or args[0] not in BRIDGE_RF_REGISTERS):
                self._unanswered_reads.pop(unit_id, None)
                self._last_read_answer[unit_id] = time.monotonic()
            return result
        finally:
            self._operation_lock.release()

    def _resolve_priority(
        self,
        *,
        priority: int | None,
        is_read: bool,
        check_quarantine: bool,
    ) -> int:
        if priority is not None:
            return priority
        if self.in_optional_reads:
            return PRIORITY_LOW
        if not is_read and not check_quarantine:
            return PRIORITY_WRITE
        return PRIORITY_NORMAL

    async def _run_with_retries[T](
        self,
        unit: ModbusUnit,
        unit_id: int,
        operation: Callable[..., Awaitable[T]],
        *args: Any,
        enforce_pace: bool,
        enforce_quarantine: bool,
        no_retry: bool,
    ) -> T:
        try:
            return await self._attempt(
                unit,
                unit_id,
                operation,
                *args,
                pace=enforce_pace,
                quarantine_on_failure=enforce_quarantine,
            )
        except ClientClosedError:
            raise
        except ModbusConnectionError:
            if enforce_quarantine or no_retry:
                raise
            await self._sleep_until_closed(self._connection_retry_delay)
        except _GATEWAY_TARGET_ERRORS:
            if no_retry:
                raise
        except NO_ANSWER_ERRORS:
            if enforce_quarantine or no_retry:
                raise
        return await self._attempt(
            unit,
            unit_id,
            operation,
            *args,
            pace=enforce_pace,
            quarantine_on_failure=enforce_quarantine,
        )

    def _quarantine_read(self, unit_id: int, now: float) -> None:
        self._unanswered_reads[unit_id] = now + TRANSPORT_READ_RECOVERY_SECONDS

    async def _record_attempt_failure(
        self,
        unit: ModbusUnit,
        unit_id: int,
        started_at: float,
        err: Exception,
        *,
        quarantine_on_failure: bool,
    ) -> None:
        finished_at = time.monotonic()
        if quarantine_on_failure and isinstance(err, (*NO_ANSWER_ERRORS, ModbusConnectionError)):
            self._quarantine_read(unit_id, finished_at)
        self._record_request(started_at, finished_at, success=False)
        self._notify_request(self._request_outcome(err))
        if isinstance(err, ModbusExceptionError):
            self._link_answered(finished_at)
        elif isinstance(err, NO_ANSWER_ERRORS):
            await self._count_timeout(unit, finished_at)

    async def _attempt[T](
        self,
        unit: ModbusUnit,
        unit_id: int,
        operation: Callable[..., Awaitable[T]],
        *args: Any,
        pace: bool,
        quarantine_on_failure: bool,
    ) -> T:
        """Run one serialized request and update link health."""

        if pace:
            await self._wait_for_read_slot()
        self._ensure_open()
        started_at = time.monotonic()
        if pace:
            self._last_read_started = started_at
        try:
            result = await operation(*args)
        except asyncio.CancelledError:
            if quarantine_on_failure:
                self._quarantine_read(unit_id, time.monotonic())
            raise
        except ClientClosedError:
            raise
        except Exception as err:
            await self._record_attempt_failure(
                unit,
                unit_id,
                started_at,
                err,
                quarantine_on_failure=quarantine_on_failure,
            )
            raise
        else:
            finished_at = time.monotonic()
            self._record_request(started_at, finished_at, success=True)
            self._notify_request("success")
            self._link_answered(finished_at)
            return result
        finally:
            if pace:
                # Record completion time to enforce the inter-frame quiet floor
                # even after slow connects or long wire responses.
                self._last_read_finished = time.monotonic()

    def _link_answered(self, now: float) -> None:
        self._answered_requests += 1
        self._consecutive_timeouts = 0
        self._quiet_since = self._last_answer_at = now
        self._last_answer_timestamp = datetime.now(UTC).timestamp()

    async def _count_timeout(self, unit: ModbusUnit, now: float) -> None:
        if self.closed:
            return
        self._consecutive_timeouts += 1
        if self._consecutive_timeouts < self._disconnect_after_timeouts:
            return
        quiet_for = now - self._quiet_since
        if quiet_for < self._link_quiet_seconds:
            return
        _LOGGER.info(
            "Recycling the Meltem gateway link after %s timeouts and %.0f s without any answer",
            self._consecutive_timeouts,
            quiet_for,
        )
        self._consecutive_timeouts = 0
        self._quiet_since = now
        self._link_recycles += 1
        self._notify_link_recycle()
        try:
            await unit.disconnect()
        except ModbusConnectionError as err:
            _LOGGER.debug("Dropping the Meltem gateway link failed: %s", err)


class PolicyUnit:
    """Fail-closed ``ModbusUnit`` facade enforcing transport policy and register guardrails.

    Only the explicitly allowlisted public ``ModbusUnit`` lifecycle, timing,
    and holding-register methods are exposed; unguarded raw Modbus operations
    and internal transport handles on the wrapped unit are never delegated.
    """

    def __init__(self, unit: ModbusUnit, unit_id: int, policy: TransportPolicy) -> None:
        if not is_strict_int(unit_id) or not 1 <= unit_id <= 247:
            raise ValueError(
                f"Modbus unit ID must be an integer between 1 and 247, got {unit_id!r}"
            )
        self._unit = unit
        self._unit_id = unit_id
        self._policy = policy

    @property
    def unit_id(self) -> int:
        """The Modbus unit ID this handle talks to."""

        return self._unit_id

    @property
    def connected(self) -> bool:
        return self._unit.connected

    async def disconnect(self) -> None:
        """Drop the underlying link; the next request establishes a new one."""

        await self._unit.disconnect()

    def on_connection_lost(self, callback: Callable[[], None]) -> Callable[[], None]:
        """Register a callback fired when the link drops; returns an unsubscribe."""

        return self._unit.on_connection_lost(callback)

    def require_connect_delay(self, seconds: float | None) -> None:
        """Ask the link for a pause of at least ``seconds`` after it opens."""

        self._unit.require_connect_delay(seconds)

    def require_timeout(self, seconds: float | None) -> None:
        """Ask the link for a per-request timeout of at least ``seconds``."""

        self._unit.require_timeout(seconds)

    def set_message_spacing(self, seconds: float) -> None:
        """Keep the link quiet for ``seconds`` before and after this unit's requests."""

        self._unit.set_message_spacing(seconds)

    def _guard_slave_1_read(self, address: int, count: int) -> None:
        if self._unit_id != DEFAULT_GATEWAY_DEVICE_ID:
            return
        if not is_strict_int(address) or not is_strict_int(count):
            raise ValueError("Gateway read address and count must be integers")
        if count < 1 or address < 0 or address + count - 1 > 0xFFFF:
            raise ValueError(
                f"Gateway read range {address}..{address + count - 1} is out of bounds"
            )
        end = address + count - 1
        if address <= _GATEWAY_FORBIDDEN_READ_END and end >= _GATEWAY_FORBIDDEN_READ_START:
            raise ValueError(
                f"Reading forbidden gateway register range {address}..{end} is blocked"
            )

    @staticmethod
    def _validate_slave_1_register_value(address: int, value: int) -> None:
        if not is_strict_int(value) or not 0 <= value <= 0xFFFF:
            raise ValueError("Gateway register write value must be an unsigned 16-bit integer")
        if address == REGISTER_GATEWAY_DST_TYPE and value not in ALLOWED_GATEWAY_DST_TYPES:
            raise ValueError(f"Unsupported gateway DST type value {value!r}")
        if address in {REGISTER_GATEWAY_CREATE_NODE, REGISTER_GATEWAY_REMOVE_NODE} and not (
            MIN_UNIT_SLAVE <= value <= MAX_UNIT_SLAVE
        ):
            raise ValueError(
                f"Gateway node slave address must be between {MIN_UNIT_SLAVE} and "
                f"{MAX_UNIT_SLAVE}, got {value!r}"
            )

    @staticmethod
    def _validate_unit_tag_write(address: int, value: int) -> None:
        if address == REGISTER_TAG_READ_SELECTOR and (
            not is_strict_int(value) or value not in _ALLOWED_TAG_READ_IDS
        ):
            raise ValueError(f"Tag ID {value!r} is not in the readable tag allowlist")
        if address == REGISTER_TAG_WRITE_ID and (
            not is_strict_int(value) or value not in ALLOWED_USER_TAG_IDS
        ):
            raise ValueError(f"Tag ID {value!r} is not in the writable user tag allowlist")

    def _guard_write_single(self, address: int, value: int) -> None:
        if self._unit_id != DEFAULT_GATEWAY_DEVICE_ID:
            self._validate_unit_tag_write(address, value)
            return
        if not is_strict_int(address) or address not in _ALLOWED_GATEWAY_WRITE_REGISTERS:
            raise ValueError(f"Writing gateway register {address!r} is not allowed")
        if address == REGISTER_GATEWAY_SOFT_RESET and (
            not is_strict_int(value) or value != GATEWAY_SOFT_RESET_CODE
        ):
            raise ValueError(
                "Only the gateway soft-reboot code is permitted on the gateway reset register"
            )
        self._validate_slave_1_register_value(address, value)

    def _guard_write_multi(self, address: int, values: list[int]) -> None:
        if self._unit_id != DEFAULT_GATEWAY_DEVICE_ID:
            if is_strict_int(address):
                for offset, value in enumerate(values):
                    self._validate_unit_tag_write(address + offset, value)
            return
        if not is_strict_int(address):
            raise ValueError(f"Writing gateway register {address!r} is not allowed")
        if not values:
            raise ValueError("Empty multi-register write on gateway is not allowed")
        end = address + len(values) - 1
        if address < 0 or end > 0xFFFF:
            raise ValueError(f"Gateway write range {address}..{end} is out of bounds")
        if address <= REGISTER_GATEWAY_SOFT_RESET <= end:
            raise ValueError(
                "Multi-register writes touching the gateway reset register are forbidden"
            )
        for offset, value in enumerate(values):
            reg = address + offset
            if reg not in _ALLOWED_GATEWAY_WRITE_REGISTERS:
                raise ValueError(f"Writing gateway register {reg!r} is not allowed")
            self._validate_slave_1_register_value(reg, value)

    async def read_holding_registers(self, address: int, count: int) -> list[int]:
        self._guard_slave_1_read(address, count)
        return await self._run(self._unit.read_holding_registers, address, count, is_read=True)

    async def write_register(
        self,
        address: int,
        value: int,
        *,
        check_quarantine: bool = False,
        pace: bool = False,
        no_retry: bool = False,
    ) -> None:
        self._guard_write_single(address, value)
        selector = check_quarantine or self._policy.in_selector_writes
        paced = pace or selector or address in PACED_WRITE_REGISTERS
        effective_no_retry = (
            no_retry
            or address in _NON_IDEMPOTENT_COMMAND_REGISTERS
            or (
                self._unit_id == DEFAULT_GATEWAY_DEVICE_ID
                and address == REGISTER_GATEWAY_SOFT_RESET
            )
        )
        await self._run(
            self._unit.write_register,
            address,
            value,
            is_read=False,
            check_quarantine=selector,
            pace=paced,
            no_retry=effective_no_retry,
        )

    async def write_registers(
        self,
        address: int,
        values: list[int],
        *,
        pace: bool = False,
        no_retry: bool = False,
    ) -> None:
        self._guard_write_multi(address, values)
        regs = range(address, address + len(values))
        paced = pace or any(reg in PACED_WRITE_REGISTERS for reg in regs)
        effective_no_retry = no_retry or any(
            reg in _NON_IDEMPOTENT_COMMAND_REGISTERS for reg in regs
        )
        await self._run(
            self._unit.write_registers,
            address,
            values,
            is_read=False,
            pace=paced,
            no_retry=effective_no_retry,
        )

    async def _run[T](
        self,
        operation: Callable[..., Awaitable[T]],
        *args: Any,
        is_read: bool,
        check_quarantine: bool = False,
        pace: bool = False,
        no_retry: bool = False,
    ) -> T:
        return await self._policy.run(
            self._unit,
            self._unit_id,
            operation,
            *args,
            is_read=is_read,
            check_quarantine=check_quarantine,
            pace=pace,
            no_retry=no_retry,
        )
