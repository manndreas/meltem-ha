"""Filter lifecycle tracking, check reminders, heating-season hints, and change history."""

from __future__ import annotations

import logging
from collections.abc import Callable, Iterable, Mapping
from dataclasses import dataclass
from datetime import datetime, timedelta
from typing import Any, ClassVar, Final, Literal

from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .coercion import (
    is_strict_int,
    normalize_datetime_utc,
    normalize_iso_utc,
    parse_iso_utc,
    valid_room_key,
)
from .const import DOMAIN
from .debounced_store import DebouncedJsonStore

__all__ = [
    "CONF_FILTER_CHECK_DAYS",
    "CONF_FILTER_CHECK_MODE",
    "CONF_FILTER_HEATING_SEASON_HINT",
    "DEFAULT_FILTER_CHECK_DAYS",
    "DEFAULT_FILTER_CHECK_MODE",
    "DEFAULT_FILTER_HEATING_SEASON_HINT",
    "FILTER_CHECK_MODES",
    "HEATING_SEASON_HINT_MONTHS",
    "HEATING_SEASON_MAX_REMAINING_DAYS",
    "MAX_FILTER_CHECK_DAYS",
    "MAX_HISTORY_PER_UNIT",
    "MAX_PLAUSIBLE_FILTER_DAYS",
    "MAX_STORED_UNITS",
    "MIN_FILTER_CHECK_DAYS",
    "RESET_DETECT_MIN_JUMP_DAYS",
    "RESET_DETECT_MIN_NEW_DAYS",
    "SAVE_DELAY_SECONDS",
    "SAVE_INTERVAL_SECONDS",
    "STORAGE_KEY_PREFIX",
    "STORAGE_VERSION",
    "WINTER_DUE_MONTHS",
    "FilterChangeRecord",
    "FilterCheckConfig",
    "FilterCheckMode",
    "FilterMaintenanceStore",
    "UnitFilterLifecycle",
    "detect_filter_reset",
    "is_filter_check_recommended",
    "is_heating_season_hint_active",
]

_LOGGER = logging.getLogger(__name__)

CONF_FILTER_CHECK_MODE: Final = "filter_check_mode"
CONF_FILTER_CHECK_DAYS: Final = "filter_check_days"
CONF_FILTER_HEATING_SEASON_HINT: Final = "filter_heating_season_hint"

type FilterCheckMode = Literal["off", "half_year", "custom"]

FILTER_CHECK_MODES: Final[tuple[FilterCheckMode, ...]] = ("off", "half_year", "custom")
DEFAULT_FILTER_CHECK_MODE: Final[FilterCheckMode] = "half_year"
DEFAULT_FILTER_CHECK_DAYS: Final = 182
MIN_FILTER_CHECK_DAYS: Final = 30
MAX_FILTER_CHECK_DAYS: Final = 330
DEFAULT_FILTER_HEATING_SEASON_HINT: Final = True

MAX_PLAUSIBLE_FILTER_DAYS: Final = 400
RESET_DETECT_MIN_JUMP_DAYS: Final = 30
RESET_DETECT_MIN_NEW_DAYS: Final = 200
_RESET_CONFIRMATION_MAX_DELTA_DAYS: Final = 7
MAX_HISTORY_PER_UNIT: Final = 20
MAX_STORED_UNITS: Final = 256

STORAGE_VERSION: Final = 1
STORAGE_KEY_PREFIX: Final = f"{DOMAIN}_filter_maintenance"
SAVE_DELAY_SECONDS: Final = 10.0
SAVE_INTERVAL_SECONDS: Final = 60.0

HEATING_SEASON_HINT_MONTHS: Final[frozenset[int]] = frozenset({9, 10})
WINTER_DUE_MONTHS: Final[frozenset[int]] = frozenset({11, 12, 1, 2, 3})
HEATING_SEASON_MAX_REMAINING_DAYS: Final = 212


@dataclass(frozen=True, slots=True)
class FilterCheckConfig:
    """User-configured filter inspection reminder and heating-season hint settings."""

    mode: FilterCheckMode = DEFAULT_FILTER_CHECK_MODE
    threshold_days: int = DEFAULT_FILTER_CHECK_DAYS
    heating_season_hint: bool = DEFAULT_FILTER_HEATING_SEASON_HINT

    @property
    def effective_threshold_days(self) -> int | None:
        """Return the active reminder threshold in days, or None when reminders are off."""

        if self.mode == "off":
            return None
        if self.mode == "half_year":
            return DEFAULT_FILTER_CHECK_DAYS
        return self.threshold_days

    @classmethod
    def from_options(cls, options: Mapping[str, object] | None) -> FilterCheckConfig:
        """Parse and validate filter check settings from config-entry options."""

        if not isinstance(options, Mapping):
            return cls()

        mode = _parse_filter_check_mode(options.get(CONF_FILTER_CHECK_MODE))
        raw_days = options.get(CONF_FILTER_CHECK_DAYS)
        threshold_days = (
            raw_days
            if is_strict_int(raw_days)
            and MIN_FILTER_CHECK_DAYS <= raw_days <= MAX_FILTER_CHECK_DAYS
            else DEFAULT_FILTER_CHECK_DAYS
        )
        raw_hint = options.get(CONF_FILTER_HEATING_SEASON_HINT)
        heating_season_hint = (
            raw_hint if isinstance(raw_hint, bool) else DEFAULT_FILTER_HEATING_SEASON_HINT
        )
        return cls(
            mode=mode,
            threshold_days=threshold_days,
            heating_season_hint=heating_season_hint,
        )


@dataclass(frozen=True, slots=True)
class FilterChangeRecord:
    """One auto-detected filter replacement event for a ventilation unit."""

    changed_at: str
    previous_remaining_days: int | None = None
    new_remaining_days: int | None = None


@dataclass(frozen=True, slots=True)
class UnitFilterLifecycle:
    """Persisted filter lifecycle state and change history for one unit."""

    last_observed_days: int | None = None
    check_acknowledged_at: str | None = None
    check_acknowledged_days: int | None = None
    history: tuple[FilterChangeRecord, ...] = ()


_EMPTY_LIFECYCLE: Final = UnitFilterLifecycle()


def detect_filter_reset(previous_days: int | None, new_days: int | None) -> bool:
    """Return True when remaining filter days jump upward like a physical filter reset."""

    if not is_strict_int(previous_days) or not is_strict_int(new_days):
        return False
    if not (0 <= previous_days <= MAX_PLAUSIBLE_FILTER_DAYS):
        return False
    if not (0 <= new_days <= MAX_PLAUSIBLE_FILTER_DAYS):
        return False
    return (
        new_days - previous_days >= RESET_DETECT_MIN_JUMP_DAYS
        and new_days >= RESET_DETECT_MIN_NEW_DAYS
    )


def is_filter_check_recommended(
    *,
    days_until_filter_change: int | None,
    filter_change_due: bool | None,
    config: FilterCheckConfig,
    acknowledged: bool,
) -> bool | None:
    """Return whether an intermediate filter check is recommended, or None if unknown."""

    threshold = config.effective_threshold_days
    if threshold is None or filter_change_due is True:
        return False
    if not is_strict_int(days_until_filter_change) or not (
        0 <= days_until_filter_change <= MAX_PLAUSIBLE_FILTER_DAYS
    ):
        return None
    if days_until_filter_change == 0 or acknowledged:
        return False
    return days_until_filter_change <= threshold


def is_heating_season_hint_active(
    *,
    days_until_filter_change: int | None,
    filter_change_due: bool | None,
    config: FilterCheckConfig,
    now: datetime,
) -> bool:
    """Return True during early autumn when filter replacement falls in winter months."""

    if not config.heating_season_hint or filter_change_due is True:
        return False
    if now.month not in HEATING_SEASON_HINT_MONTHS:
        return False
    if not is_strict_int(days_until_filter_change):
        return False
    if not (0 < days_until_filter_change <= HEATING_SEASON_MAX_REMAINING_DAYS):
        return False
    due_date = now + timedelta(days=days_until_filter_change)
    return due_date.month in WINTER_DUE_MONTHS


class FilterMaintenanceStore(DebouncedJsonStore):
    """Persist per-unit filter lifecycle state and maintenance history in HA storage."""

    _STORAGE_VERSION: ClassVar[int] = STORAGE_VERSION
    _STORAGE_KEY_PREFIX: ClassVar[str] = STORAGE_KEY_PREFIX
    _SAVE_DELAY_SECONDS: ClassVar[float] = SAVE_DELAY_SECONDS
    _SAVE_INTERVAL_SECONDS: ClassVar[float] = SAVE_INTERVAL_SECONDS
    _STORE_LOG_LABEL: ClassVar[str] = "Meltem filter maintenance data"
    _STORE_LOGGER: ClassVar[logging.Logger] = _LOGGER

    def __init__(self, store: Store[dict[str, Any]], stored: Mapping[str, Any] | None) -> None:
        super().__init__(store)
        self._listeners: dict[object, Callable[[str | None], None]] = {}
        self._units: dict[str, UnitFilterLifecycle] = _load_units(stored)
        self._pending_reset_days: dict[str, int] = {}
        self._pending_zero_rooms: set[str] = set()

    def add_listener(self, listener: Callable[[str | None], None]) -> Callable[[], None]:
        """Call ``listener(room_key)`` when filter lifecycle state changes."""

        if self._closed:
            return lambda: None

        token = object()
        self._listeners[token] = listener

        def remove() -> None:
            self._listeners.pop(token, None)

        return remove

    def close(self) -> None:
        """Stop accepting late updates or scheduling delayed saves after unload."""

        self._closed = True
        self._listeners.clear()
        self._pending_reset_days.clear()
        self._pending_zero_rooms.clear()

    def _confirm_zero_sample(
        self,
        room_key: str,
        previous_days: int | None,
        filter_change_due: bool | None,
    ) -> bool:
        """Return True when a ``0``-day reading is corroborated or confirmed twice."""

        if filter_change_due is False:
            self._pending_zero_rooms.discard(room_key)
            self._pending_reset_days.pop(room_key, None)
            return False
        if previous_days in (0, 1) or filter_change_due is True:
            self._pending_zero_rooms.discard(room_key)
            return True
        self._pending_reset_days.pop(room_key, None)
        if room_key not in self._pending_zero_rooms:
            self._pending_zero_rooms.add(room_key)
            return False
        self._pending_zero_rooms.discard(room_key)
        return True

    def _confirm_reset_sample(self, room_key: str, days: int) -> bool:
        """Require two consecutive consistent reset samples before logging a change."""

        pending = self._pending_reset_days.get(room_key)
        if pending is None or abs(days - pending) > _RESET_CONFIRMATION_MAX_DELTA_DAYS:
            self._pending_reset_days[room_key] = days
            return False
        self._pending_reset_days.pop(room_key, None)
        return True

    def observe_days(
        self,
        room_key: str,
        days: int | None,
        *,
        now: datetime | None = None,
        filter_change_due: bool | None = None,
    ) -> bool:
        """Observe reported remaining filter days and detect confirmed filter resets.

        Single-sample glitches (such as a transient ``0`` followed by ``240``,
        or an isolated upward spike) are filtered by requiring two consecutive
        corroborated samples before recording a reset or adopting an unexpected
        ``0``-day reading.
        """

        if self._closed or not is_strict_int(days) or not (0 <= days <= MAX_PLAUSIBLE_FILTER_DAYS):
            return False

        unit = self._units.get(room_key, _EMPTY_LIFECYCLE)
        previous_days = unit.last_observed_days

        if days == 0:
            if not self._confirm_zero_sample(room_key, previous_days, filter_change_due):
                return False
        else:
            self._pending_zero_rooms.discard(room_key)

        if detect_filter_reset(previous_days, days):
            if not self._confirm_reset_sample(room_key, days):
                return False
            record = FilterChangeRecord(
                changed_at=normalize_datetime_utc(now, now_factory=dt_util.utcnow),
                previous_remaining_days=previous_days,
                new_remaining_days=days,
            )
            self._units[room_key] = UnitFilterLifecycle(
                last_observed_days=days,
                check_acknowledged_at=None,
                check_acknowledged_days=None,
                history=(record, *unit.history)[:MAX_HISTORY_PER_UNIT],
            )
            self._dirty = True
            self._schedule_save()
            self._notify_listeners(room_key)
            return True

        self._pending_reset_days.pop(room_key, None)
        ack_cleared = (
            unit.check_acknowledged_at is not None
            and unit.check_acknowledged_days is not None
            and days > unit.check_acknowledged_days
        )
        if days != previous_days or ack_cleared:
            self._units[room_key] = UnitFilterLifecycle(
                last_observed_days=days,
                check_acknowledged_at=None if ack_cleared else unit.check_acknowledged_at,
                check_acknowledged_days=None if ack_cleared else unit.check_acknowledged_days,
                history=unit.history,
            )
            self._dirty = True
            self._schedule_save()
            if ack_cleared:
                self._notify_listeners(room_key)

        return False

    async def async_acknowledge_check(
        self,
        room_key: str,
        *,
        current_days: int | None = None,
        threshold_days: int | None = None,
        now: datetime | None = None,
    ) -> str:
        """Record an intermediate filter check acknowledgement and flush immediately."""

        if self._closed:
            raise HomeAssistantError("Filter maintenance store is closed")

        parsed_days = _opt_plausible_days(current_days)
        unit = self._units.get(room_key, _EMPTY_LIFECYCLE)
        ack_days = parsed_days if parsed_days is not None else unit.last_observed_days
        if unit.check_acknowledged_at is not None and self.is_check_acknowledged(
            room_key,
            threshold_days=threshold_days,
            current_days=ack_days,
        ):
            if ack_days is None or unit.check_acknowledged_days is not None:
                return unit.check_acknowledged_at

        now_iso = normalize_datetime_utc(now, now_factory=dt_util.utcnow)
        self._units[room_key] = UnitFilterLifecycle(
            last_observed_days=unit.last_observed_days,
            check_acknowledged_at=now_iso,
            check_acknowledged_days=ack_days,
            history=unit.history,
        )
        self._dirty = True
        try:
            await self.async_flush()
        finally:
            self._notify_listeners(room_key)
        return now_iso

    def prune_unknown_rooms(self, valid_room_keys: Iterable[str]) -> bool:
        """Remove stored lifecycle state for rooms no longer configured."""

        if self._closed:
            return False
        allowed = set(valid_room_keys)
        for key in list(self._pending_reset_days):
            if key not in allowed:
                del self._pending_reset_days[key]
        self._pending_zero_rooms.intersection_update(allowed)
        stale = [key for key in self._units if key not in allowed]
        if not stale:
            return False
        for key in stale:
            del self._units[key]
        self._dirty = True
        self._schedule_save()
        return True

    def unit_lifecycle(self, room_key: str) -> UnitFilterLifecycle:
        """Return the immutable lifecycle snapshot for one unit."""

        return self._units.get(room_key, _EMPTY_LIFECYCLE)

    def is_check_acknowledged(
        self,
        room_key: str,
        *,
        threshold_days: int | None = None,
        current_days: int | None = None,
    ) -> bool:
        """Return True if the unit's current check reminder has been acknowledged."""

        unit = self.unit_lifecycle(room_key)
        if unit.check_acknowledged_at is None:
            return False
        ack_days = unit.check_acknowledged_days
        if ack_days is not None:
            if (
                is_strict_int(current_days)
                and 0 <= current_days <= MAX_PLAUSIBLE_FILTER_DAYS
                and current_days > ack_days
            ):
                return False
            if is_strict_int(threshold_days) and ack_days > threshold_days:
                return False
        return True

    def last_change(self, room_key: str) -> FilterChangeRecord | None:
        """Return the most recent recorded filter change for one unit, if any."""

        history = self.unit_lifecycle(room_key).history
        return history[0] if history else None

    def last_change_datetime(self, room_key: str) -> datetime | None:
        """Return the UTC timestamp of the most recent recorded filter change."""

        latest = self.last_change(room_key)
        return parse_iso_utc(latest.changed_at, require_tz=True) if latest is not None else None

    def history(self, room_key: str) -> tuple[FilterChangeRecord, ...]:
        """Return recorded filter changes for one unit, newest first."""

        return self.unit_lifecycle(room_key).history

    def diagnostics(
        self,
        valid_room_keys: Iterable[str] | None = None,
    ) -> dict[str, object]:
        """Return a detached, privacy-safe per-room lifecycle summary."""

        allowed = set(valid_room_keys) if valid_room_keys is not None else None
        summary: dict[str, object] = {}
        for room_key, unit in self._units.items():
            if allowed is not None and room_key not in allowed:
                continue
            latest = unit.history[0] if unit.history else None
            summary[room_key] = {
                "last_observed_days": unit.last_observed_days,
                "check_acknowledged_at": unit.check_acknowledged_at,
                "history_count": len(unit.history),
                "last_changed_at": latest.changed_at if latest is not None else None,
            }
        return summary

    def _notify_listeners(self, room_key: str | None) -> None:
        for listener in tuple(self._listeners.values()):
            try:
                listener(room_key)
            except Exception:
                _LOGGER.exception("Failed to notify filter maintenance listener")

    def _serialize_data(self) -> dict[str, Any]:
        return {
            "units": {
                room_key: {
                    "last_observed_days": unit.last_observed_days,
                    "check_acknowledged_at": unit.check_acknowledged_at,
                    "check_acknowledged_days": unit.check_acknowledged_days,
                    "history": [
                        {
                            "changed_at": record.changed_at,
                            "previous_remaining_days": record.previous_remaining_days,
                            "new_remaining_days": record.new_remaining_days,
                        }
                        for record in unit.history
                    ],
                }
                for room_key, unit in self._units.items()
            }
        }


def _parse_filter_check_mode(value: object) -> FilterCheckMode:
    match value:
        case "off" | "half_year" | "custom":
            return value
        case _:
            return DEFAULT_FILTER_CHECK_MODE


def _opt_plausible_days(value: object) -> int | None:
    return value if is_strict_int(value) and 0 <= value <= MAX_PLAUSIBLE_FILTER_DAYS else None


def _load_record(value: object) -> FilterChangeRecord | None:
    if not isinstance(value, Mapping):
        return None
    changed_at = normalize_iso_utc(value.get("changed_at"), require_tz=True)
    if changed_at is None:
        return None
    return FilterChangeRecord(
        changed_at=changed_at,
        previous_remaining_days=_opt_plausible_days(value.get("previous_remaining_days")),
        new_remaining_days=_opt_plausible_days(value.get("new_remaining_days")),
    )


def _load_unit(value: object) -> UnitFilterLifecycle | None:
    if not isinstance(value, Mapping):
        return None
    last_observed_days = _opt_plausible_days(value.get("last_observed_days"))
    check_acknowledged_at = normalize_iso_utc(value.get("check_acknowledged_at"), require_tz=True)
    check_acknowledged_days = (
        _opt_plausible_days(value.get("check_acknowledged_days"))
        if check_acknowledged_at is not None
        else None
    )
    raw_history = value.get("history")
    records: list[FilterChangeRecord] = []
    if isinstance(raw_history, list):
        for item in raw_history[: MAX_HISTORY_PER_UNIT * 4]:
            record = _load_record(item)
            if record is not None:
                records.append(record)
                if len(records) == MAX_HISTORY_PER_UNIT:
                    break

    if last_observed_days is None and check_acknowledged_at is None and not records:
        return None
    return UnitFilterLifecycle(
        last_observed_days=last_observed_days,
        check_acknowledged_at=check_acknowledged_at,
        check_acknowledged_days=check_acknowledged_days,
        history=tuple(records),
    )


def _load_units(stored: Mapping[str, Any] | None) -> dict[str, UnitFilterLifecycle]:
    if not isinstance(stored, Mapping):
        return {}
    raw_units = stored.get("units")
    if not isinstance(raw_units, Mapping):
        return {}
    units: dict[str, UnitFilterLifecycle] = {}
    inspected = 0
    max_inspected = MAX_STORED_UNITS * 4
    for raw_key, raw_unit in raw_units.items():
        if len(units) >= MAX_STORED_UNITS or inspected >= max_inspected:
            break
        inspected += 1
        room_key = valid_room_key(raw_key)
        if room_key is None:
            continue
        loaded = _load_unit(raw_unit)
        if loaded is not None:
            units[room_key] = loaded
    return units
