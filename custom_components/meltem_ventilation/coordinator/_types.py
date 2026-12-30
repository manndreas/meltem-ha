"""Shared internal types, constants, and timer helpers for the coordinator package."""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Final

from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback

from ..modbus_helpers import MeltemModbusError
from ..models import ReadJobOutcome, RefreshPlan, RoomState

__all__ = [
    "CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL",
    "LOCAL_DIAGNOSTIC_REFRESH_INTERVAL",
    "ROOM_SILENT_AFTER_SECONDS",
    "ROOM_UNAVAILABLE_AFTER_FAILURES",
    "_BRIDGE_LOCAL_READ_GROUPS",
    "_JobRunResult",
    "_RoomReadResult",
    "_SharedTimerListeners",
]

ROOM_UNAVAILABLE_AFTER_FAILURES: Final = 3
# The slowest job runs hourly, but the airflow job polls every 10 s, so a unit
# that answers nothing for this long is genuinely silent.
ROOM_SILENT_AFTER_SECONDS: Final = 120.0
# How often diagnostics that age without a read, such as connectivity, refresh.
LOCAL_DIAGNOSTIC_REFRESH_INTERVAL: Final = timedelta(seconds=10)
CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL: Final = timedelta(seconds=60)

# Bridge-local 401xx RF diagnostics answer from the gateway cache even while
# the ventilation unit itself is powered off or out of RF range.
_BRIDGE_LOCAL_READ_GROUPS: Final[frozenset[str]] = frozenset(
    ("rf_last_seen", *RefreshPlan.only(refresh_rf_diagnostics=True).read_groups())
)


@dataclass(slots=True, frozen=True)
class _RoomReadResult:
    """Outcome of reading one room's register groups before caller bookkeeping."""

    state: RoomState
    outcome: ReadJobOutcome | None
    error: MeltemModbusError | None
    attempted: bool
    succeeded: bool


@dataclass(slots=True, frozen=True)
class _JobRunResult:
    """Outcome of running one scheduled room poll job."""

    states: dict[str, RoomState]
    error: MeltemModbusError | None
    attempted: bool
    # Only timeouts and lost links count towards the gateway backoff; a unit
    # that answers with an exception response proves the link works.
    link_failure: bool


class _SharedTimerListeners:
    """Share one periodic Home Assistant timer across registered callbacks."""

    def __init__(
        self,
        hass: HomeAssistant,
        interval: timedelta,
        *,
        on_tick: CALLBACK_TYPE | None = None,
    ) -> None:
        self._hass = hass
        self._interval = interval
        self._on_tick = on_tick
        self._listeners: dict[object, CALLBACK_TYPE] = {}
        self._remove_timer: CALLBACK_TYPE | None = None

    @callback
    def add(self, update_callback: CALLBACK_TYPE) -> CALLBACK_TYPE:
        from . import async_track_time_interval

        key = object()
        self._listeners[key] = update_callback
        if self._remove_timer is None:
            self._remove_timer = async_track_time_interval(
                self._hass,
                self._refresh,
                self._interval,
                cancel_on_shutdown=True,
            )

        @callback
        def remove_listener() -> None:
            self._listeners.pop(key, None)
            if not self._listeners and self._remove_timer is not None:
                self._remove_timer()
                self._remove_timer = None

        return remove_listener

    @callback
    def shutdown(self) -> None:
        """Cancel any active shared timer and drop all registered listeners."""

        self._listeners.clear()
        if self._remove_timer is not None:
            self._remove_timer()
            self._remove_timer = None

    @callback
    def _refresh(self, _now: datetime) -> None:
        for update_callback in tuple(self._listeners.values()):
            update_callback()
        if self._on_tick is not None:
            self._on_tick()
