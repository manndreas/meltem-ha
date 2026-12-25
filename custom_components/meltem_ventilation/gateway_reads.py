"""Optional values read through the gateway only while a consumer needs them."""

from __future__ import annotations

import asyncio
import itertools
import logging
import math
import time
from collections.abc import Callable, Coroutine, Iterator, Mapping
from datetime import UTC, datetime
from types import MappingProxyType
from typing import Any, NamedTuple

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
from .models import CoordinatorClient, GatewayRfStatistics, RoomConfig
from .new_units import NEW_UNIT_CHECK_FIRST_DELAY_SECONDS, NEW_UNIT_CHECK_SECONDS, NewUnitIssue

_LOGGER = logging.getLogger(__name__)


class OptionalReadResult(NamedTuple):
    """Outcome of one optional-read sweep under the gateway lock."""

    gateway_updated: bool
    room_keys: set[str]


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
        self._retry_seconds = min(retry_seconds, refresh_seconds)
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

    def seconds_until_due(self) -> float | None:
        """Return how long until the next read, or ``None`` while disabled."""

        return self._next_due - time.monotonic() if self.enabled else None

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

    def schedule_retry(self, delay: float) -> None:
        """Move the next read earlier when an immediate post-write readback failed."""

        if self.enabled:
            self._next_due = min(self._next_due, time.monotonic() + max(0.0, delay))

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
            if self._disable_generation == generation:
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
            self._failures = min(self._failures + 1, self._max_failures)
            delay = min(self._refresh_seconds, self._retry_seconds * 2 ** (self._failures - 1))
            _LOGGER.debug(
                "Optional gateway %s read failed, retrying in %.0f s: %s", self.name, delay, err
            )
        finally:
            self._task = None
            if self.enabled and self._disable_generation != generation:
                delay = self._first_read_delay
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
    ) -> None:
        self._hass = hass
        self._client = client_getter
        self._rooms_by_key = rooms_by_key
        self._on_toggle = on_toggle
        self._on_external_input_value = on_external_input_value

        async def _read_utc_clock() -> datetime:
            seconds = await self._client().async_read_gateway_utc_clock()
            return datetime.fromtimestamp(seconds, tz=UTC)

        unit_list = OptionalGatewayRead[list[int]](
            hass,
            "unit list",
            lambda: self._client().discover_gateway_units(
                DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END, strict=True
            ),
            refresh_seconds=NEW_UNIT_CHECK_SECONDS,
            stale_seconds=2 * NEW_UNIT_CHECK_SECONDS,
            first_read_delay=NEW_UNIT_CHECK_FIRST_DELAY_SECONDS,
            on_value=lambda units: new_unit_issue.update(
                units, (room.slave for room in rooms_getter())
            ),
        )
        unit_list.set_enabled("new_unit_issue", True)
        self.gateway_reads: Mapping[str, OptionalGatewayRead[Any]] = MappingProxyType(
            {
                "uptime": OptionalGatewayRead[int](
                    hass,
                    "uptime",
                    lambda: self._client().async_read_gateway_uptime(),
                    refresh_seconds=GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
                    stale_seconds=GATEWAY_DIAGNOSTIC_STALE_SECONDS,
                ),
                "utc_clock": OptionalGatewayRead[datetime](
                    hass,
                    "UTC clock",
                    _read_utc_clock,
                    refresh_seconds=GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
                    stale_seconds=GATEWAY_DIAGNOSTIC_STALE_SECONDS,
                ),
                "connected_devices": OptionalGatewayRead[int](
                    hass,
                    "device count",
                    lambda: self._client().async_read_gateway_node_count(),
                    refresh_seconds=GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
                    stale_seconds=GATEWAY_DIAGNOSTIC_STALE_SECONDS,
                ),
                "rf_statistics": OptionalGatewayRead[GatewayRfStatistics](
                    hass,
                    "RF statistics",
                    lambda: self._client().async_read_gateway_rf_statistics(),
                    refresh_seconds=GATEWAY_DIAGNOSTIC_REFRESH_SECONDS,
                    stale_seconds=GATEWAY_DIAGNOSTIC_STALE_SECONDS,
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
            callback_fn = self._on_external_input_value

            def _notify_external_input(value: int, rk: str = room_key, sk: str = key) -> None:
                if callback_fn is not None:
                    callback_fn(rk, sk, value)

            read = self.room_reads[read_key] = OptionalGatewayRead[int](
                self._hass,
                f"{room_key} {key}",
                lambda: self._client().async_read_external_input_setting(room, key),
                refresh_seconds=EXTERNAL_INPUT_REFRESH_SECONDS,
                stale_seconds=EXTERNAL_INPUT_STALE_SECONDS,
                on_value=None if callback_fn is None else _notify_external_input,
                clear_on_disable=True,
            )
        self.set_enabled(read, key, enabled)

    def external_input_value(self, room_key: str, key: str) -> int | None:
        read = self.room_reads.get((room_key, key))
        return read.value if read is not None and read.enabled else None

    def store_external_input_value(self, room_key: str, key: str, value: int) -> bool:
        """Store a post-write readback value; return whether ``on_external_input_value`` ran."""

        read = self.room_reads.get((room_key, key))
        if read is None:
            return False
        read.store_value(value)
        return self._on_external_input_value is not None

    def schedule_external_input_retry(self, room_key: str, key: str, delay: float) -> None:
        read = self.room_reads.get((room_key, key))
        if read is not None and read.enabled:
            read.schedule_retry(delay)
            self._on_toggle()

    def _all_reads(self) -> Iterator[OptionalGatewayRead[Any]]:
        return itertools.chain(self.gateway_reads.values(), self.room_reads.values())

    def next_due_seconds(self, seconds: float, *, tick_seconds: float) -> float:
        for read in self._all_reads():
            if (due_in := read.seconds_until_due()) is not None:
                seconds = min(seconds, max(tick_seconds, due_in))
        return seconds

    async def async_read_due(self, on_read: Callable[[], None]) -> OptionalReadResult:
        gateway_updated = False
        for read in self.gateway_reads.values():
            if await read.async_read_if_due():
                on_read()
                gateway_updated = True
        due_reads = [
            (due, room_key, read)
            for (room_key, _key), read in self.room_reads.items()
            if (due := read.seconds_until_due()) is not None and due <= 0
        ]
        for _, room_key, read in sorted(due_reads, key=lambda item: item[0]):
            if await read.async_read_if_due():
                on_read()
                return OptionalReadResult(gateway_updated, {room_key})
        return OptionalReadResult(gateway_updated, set())

    def shutdown(self) -> None:
        for read in self._all_reads():
            for consumer in read.consumers:
                read.set_enabled(consumer, False)
