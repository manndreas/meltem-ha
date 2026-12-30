"""Optional values read through the gateway only while a consumer needs them."""

from __future__ import annotations

import asyncio
import itertools
import logging
import math
import operator
import time
from collections.abc import Callable, Coroutine, Iterator, Mapping
from datetime import UTC, datetime
from functools import partial
from types import MappingProxyType
from typing import Any, Final, NamedTuple

from homeassistant.core import HomeAssistant

from .const import (
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    EXTERNAL_INPUT_REFRESH_SECONDS,
    EXTERNAL_INPUT_REGISTERS,
    EXTERNAL_INPUT_STALE_SECONDS,
    GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
    GATEWAY_DIAGNOSTIC_STALE_SECONDS,
    OPTIONAL_READ_RETRY_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from .modbus_helpers import MeltemModbusError, MeltemReadQuarantinedError
from .models import CoordinatorClient, RoomConfig
from .new_units import NEW_UNIT_CHECK_FIRST_DELAY_SECONDS, NEW_UNIT_CHECK_SECONDS, NewUnitIssue

__all__ = [
    "EMPTY_OPTIONAL_READ_RESULT",
    "OnDemandReads",
    "OptionalGatewayRead",
    "OptionalReadResult",
]

_LOGGER = logging.getLogger(__name__)


class OptionalReadResult(NamedTuple):
    """Outcome of one optional-read sweep under the gateway lock."""

    gateway_updated: bool
    room_keys: frozenset[str]


EMPTY_OPTIONAL_READ_RESULT: Final = OptionalReadResult(False, frozenset())


class OptionalGatewayRead[T]:
    """One optional value, read only while at least one consumer needs it.

    Its read runs in the coordinator's poll tick under the gateway lock, and
    disabling the last consumer cancels a read that is still waiting. A failed
    read is retried after ``retry_seconds``, doubling with each further failure
    up to the regular ``refresh_seconds``, so one refused request does not hide
    a rarely refreshed value until its next regular read.
    """

    def __init__(
        self,
        hass: HomeAssistant,
        name: str,
        read: Callable[[], Coroutine[Any, Any, T]],
        *,
        refresh_seconds: float,
        stale_seconds: float,
        retry_seconds: float = OPTIONAL_READ_RETRY_SECONDS,
        first_read_delay: float = 0.0,
        on_value: Callable[[T], object] | None = None,
        clear_on_disable: bool = False,
    ) -> None:
        self._hass = hass
        self.name = name
        self._read = read
        self._refresh_seconds = refresh_seconds
        self._stale_seconds = stale_seconds
        self._retry_seconds = min(max(0.0, retry_seconds), refresh_seconds)
        # Doublings until a retry waits the full refresh interval; capping the
        # failure count there keeps the power of two from overflowing a float.
        self._max_failures = 1 + (
            math.ceil(math.log2(refresh_seconds / self._retry_seconds))
            if self._retry_seconds > 0
            else 0
        )
        self._failures = 0
        self._first_read_delay = first_read_delay
        self._on_value = on_value
        self._clear_on_disable = clear_on_disable
        self._consumers: set[str] = set()
        self._next_due = 0.0
        self._value: T | None = None
        self._read_at: float | None = None
        self._task: asyncio.Task[T] | None = None
        self._disable_generation = 0

    @property
    def consumers(self) -> frozenset[str]:
        """Return the entities that currently need this value."""

        return frozenset(self._consumers)

    @property
    def enabled(self) -> bool:
        """Return whether the value is read at all."""

        return bool(self._consumers)

    @property
    def reading(self) -> bool:
        """Return whether a read is in flight."""

        return self._task is not None

    @property
    def value(self) -> T | None:
        """Return the last value only while its observation is recent."""

        if self._read_at is None or time.monotonic() - self._read_at > self._stale_seconds:
            return None
        return self._value

    def set_enabled(self, consumer: str, enabled: bool) -> bool:
        """Add or remove one consumer; return whether reading started or stopped."""

        was_enabled = self.enabled
        if enabled:
            self._consumers.add(consumer)
        else:
            self._consumers.discard(consumer)
        if was_enabled == self.enabled:
            return False
        if self.enabled:
            self._next_due = time.monotonic() + self._first_read_delay
        else:
            self._disable_generation += 1
            self._failures = 0
            if self._clear_on_disable:
                self._value = None
                self._read_at = None
            if self._task is not None:
                self._task.cancel()
        return True

    def seconds_until_due(self, *, now: float | None = None) -> float | None:
        """Return how long until the next read, or ``None`` while disabled."""

        if not self.enabled:
            return None
        current = time.monotonic() if now is None else now
        return self._next_due - current

    def _record_value(self, value: T, *, now: float) -> None:
        self._value = value
        self._read_at = now
        self._failures = 0
        if self._on_value is not None:
            self._on_value(value)

    def store_value(self, value: T) -> None:
        """Record a freshly read value from an immediate post-write readback."""

        now = time.monotonic()
        self._record_value(value, now=now)
        self._next_due = now + self._refresh_seconds

    def schedule_retry(self, delay: float) -> bool:
        """Move the next read earlier; return whether its due time moved."""

        if not self.enabled:
            return False
        due_at = time.monotonic() + max(0.0, delay)
        if due_at >= self._next_due:
            return False
        self._next_due = due_at
        return True

    def _is_external_cancel(self, generation: int) -> bool:
        if self._disable_generation == generation:
            return True
        current = asyncio.current_task()
        return current is not None and current.cancelling() > 0

    def _next_retry_delay(self) -> float:
        self._failures = min(self._failures + 1, self._max_failures)
        return min(self._refresh_seconds, self._retry_seconds * 2 ** (self._failures - 1))

    async def async_read_if_due(self) -> bool:
        """Read the value if it is due; the caller holds the gateway lock."""

        if not self.enabled or time.monotonic() < self._next_due:
            return False
        generation = self._disable_generation
        task = self._hass.async_create_task(self._read(), f"Meltem gateway {self.name}")
        self._task = task
        delay = self._refresh_seconds
        attempted = True
        try:
            value = await task
            if self._disable_generation == generation:
                self._record_value(value, now=time.monotonic())
        except asyncio.CancelledError:
            if self._is_external_cancel(generation):
                delay = TRANSPORT_READ_RECOVERY_SECONDS
                raise
            attempted = False
        except MeltemReadQuarantinedError as err:
            attempted = False
            delay = TRANSPORT_READ_RECOVERY_SECONDS
            _LOGGER.debug(
                "Optional gateway %s read skipped while reads are paused, retrying in %.0f s: %s",
                self.name,
                delay,
                err,
            )
        except MeltemModbusError as err:
            if self._disable_generation == generation:
                delay = self._next_retry_delay()
                _LOGGER.debug(
                    "Optional gateway %s read failed, retrying in %.0f s: %s",
                    self.name,
                    delay,
                    err,
                )
        finally:
            self._task = None
            if self._disable_generation == generation:
                self._next_due = time.monotonic() + delay
        return attempted


class OnDemandReads:
    """Manage all optional gateway-level and per-room on-demand reads."""

    def __init__(
        self,
        hass: HomeAssistant,
        client_getter: Callable[[], CoordinatorClient],
        rooms_getter: Callable[[], list[RoomConfig]],
        rooms_by_key: Mapping[str, RoomConfig],
        new_unit_issue: NewUnitIssue,
        on_toggle: Callable[[], None],
        on_external_input_value: Callable[[str, str, int], object] | None = None,
        pause_during_pairing: Callable[[], bool] | None = None,
        reserved_slave_getter: Callable[[], int | None] | None = None,
        is_room_unbound: Callable[[str], bool] | None = None,
    ) -> None:
        self._hass = hass
        self._client = client_getter
        self._rooms_by_key = rooms_by_key
        self._on_toggle = on_toggle
        self._on_external_input_value = on_external_input_value
        self._pause_during_pairing = pause_during_pairing
        self._reserved_slave_getter = reserved_slave_getter
        self._is_room_unbound_fn = is_room_unbound

        async def _read_utc_clock() -> datetime:
            seconds = await self._client().async_read_gateway_utc_clock()
            return datetime.fromtimestamp(seconds, tz=UTC)

        def _diagnostic_read[T](
            name: str,
            read: Callable[[], Coroutine[Any, Any, T]],
        ) -> OptionalGatewayRead[T]:
            return OptionalGatewayRead[T](
                hass,
                name,
                read,
                refresh_seconds=GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
                stale_seconds=GATEWAY_DIAGNOSTIC_STALE_SECONDS,
            )

        def _on_unit_list(units: list[int]) -> None:
            configured: set[int] = {room.slave for room in rooms_getter()}
            if (
                self._reserved_slave_getter is not None
                and (reserved := self._reserved_slave_getter()) is not None
            ):
                configured.add(reserved)
            new_unit_issue.update(units, configured)

        unit_list = OptionalGatewayRead[list[int]](
            hass,
            "unit list",
            lambda: self._client().discover_gateway_units(
                DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END, strict=True
            ),
            refresh_seconds=NEW_UNIT_CHECK_SECONDS,
            stale_seconds=2 * NEW_UNIT_CHECK_SECONDS,
            first_read_delay=NEW_UNIT_CHECK_FIRST_DELAY_SECONDS,
            on_value=_on_unit_list,
        )
        unit_list.set_enabled("new_unit_issue", True)
        self.gateway_reads: Mapping[str, OptionalGatewayRead[Any]] = MappingProxyType(
            {
                "uptime": _diagnostic_read(
                    "uptime", lambda: self._client().async_read_gateway_uptime()
                ),
                "utc_clock": _diagnostic_read("UTC clock", _read_utc_clock),
                "connected_devices": _diagnostic_read(
                    "device count", lambda: self._client().async_read_gateway_node_count()
                ),
                "rf_statistics": _diagnostic_read(
                    "RF statistics", lambda: self._client().async_read_gateway_rf_statistics()
                ),
                "unit_list": unit_list,
            }
        )
        self.room_reads: dict[tuple[str, str], OptionalGatewayRead[int]] = {}

    def set_enabled(self, read: OptionalGatewayRead[Any], consumer: str, enabled: bool) -> None:
        if read.set_enabled(consumer, enabled):
            self._on_toggle()

    def set_external_input_enabled(self, room_key: str, key: str, enabled: bool) -> None:
        room = self._rooms_by_key[room_key]
        if key not in EXTERNAL_INPUT_REGISTERS or not room.supports(key):
            raise ValueError(f"Unsupported external input setting {key!r} for {room_key}")
        read_key = (room_key, key)
        read = self.room_reads.get(read_key)
        if read is None:
            if not enabled:
                return
            read = self.room_reads[read_key] = OptionalGatewayRead[int](
                self._hass,
                f"{room_key} {key}",
                lambda: self._client().async_read_external_input_setting(room, key),
                refresh_seconds=EXTERNAL_INPUT_REFRESH_SECONDS,
                stale_seconds=EXTERNAL_INPUT_STALE_SECONDS,
                on_value=(
                    None
                    if self._on_external_input_value is None
                    else partial(self._on_external_input_value, room_key, key)
                ),
                clear_on_disable=True,
            )
        self.set_enabled(read, key, enabled)

    def external_input_value(self, room_key: str, key: str) -> int | None:
        read = self.room_reads.get((room_key, key))
        return read.value if read is not None and read.enabled else None

    def store_external_input_value(self, room_key: str, key: str, value: int) -> bool:
        """Store a post-write readback value; return whether ``on_external_input_value`` ran."""

        read = self.room_reads.get((room_key, key))
        if read is None or not read.enabled:
            return False
        read.store_value(value)
        return self._on_external_input_value is not None

    def schedule_external_input_retry(self, room_key: str, key: str, delay: float) -> None:
        read = self.room_reads.get((room_key, key))
        if read is not None and read.schedule_retry(delay):
            self._on_toggle()

    def _all_reads(self) -> Iterator[OptionalGatewayRead[Any]]:
        return itertools.chain(self.gateway_reads.values(), self.room_reads.values())

    def _is_paused_for_pairing(self) -> bool:
        return self._pause_during_pairing is not None and self._pause_during_pairing()

    def _is_room_unbound(self, room_key: str) -> bool:
        return self._is_room_unbound_fn is not None and self._is_room_unbound_fn(room_key)

    def next_due_seconds(self, seconds: float, *, tick_seconds: float) -> float:
        now = time.monotonic()
        paused = self._is_paused_for_pairing()
        for key, read in self.gateway_reads.items():
            if paused and key == "unit_list":
                continue
            if (due_in := read.seconds_until_due(now=now)) is not None:
                seconds = min(seconds, max(tick_seconds, due_in))
        if not paused:
            for (room_key, _key), read in self.room_reads.items():
                if self._is_room_unbound(room_key):
                    continue
                if (due_in := read.seconds_until_due(now=now)) is not None:
                    seconds = min(seconds, max(tick_seconds, due_in))
        return seconds

    async def async_read_due(self, on_read: Callable[[], None]) -> OptionalReadResult:
        paused = self._is_paused_for_pairing()
        gateway_updated = False
        for key, read in self.gateway_reads.items():
            if paused and key == "unit_list":
                continue
            if await read.async_read_if_due():
                on_read()
                gateway_updated = True
        if paused:
            return OptionalReadResult(gateway_updated, frozenset())
        now = time.monotonic()
        due_reads = [
            (due, room_key, read)
            for (room_key, _key), read in self.room_reads.items()
            if not self._is_room_unbound(room_key)
            and (due := read.seconds_until_due(now=now)) is not None
            and due <= 0
        ]
        for _, room_key, read in sorted(due_reads, key=operator.itemgetter(0)):
            if await read.async_read_if_due():
                on_read()
                return OptionalReadResult(gateway_updated, frozenset((room_key,)))
        if gateway_updated:
            return OptionalReadResult(True, frozenset())
        return EMPTY_OPTIONAL_READ_RESULT

    def shutdown(self) -> None:
        for read in self._all_reads():
            for consumer in read.consumers:
                read.set_enabled(consumer, False)
