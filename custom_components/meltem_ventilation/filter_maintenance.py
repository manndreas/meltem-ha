"""Filter lifecycle tracking, check reminders, heating-season hints, and change history."""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Final, Literal

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .coercion import is_strict_int
from .const import DOMAIN

_LOGGER = logging.getLogger(__name__)

CONF_FILTER_CHECK_MODE: Final = "filter_check_mode"
CONF_FILTER_CHECK_DAYS: Final = "filter_check_days"
CONF_FILTER_HEATING_SEASON_HINT: Final = "filter_heating_season_hint"

type FilterCheckMode = Literal["off", "half_year", "custom"]
type FilterChangeSource = Literal["auto_detected", "manual"]

FILTER_CHECK_MODES: Final[tuple[FilterCheckMode, ...]] = ("off", "half_year", "custom")
DEFAULT_FILTER_CHECK_MODE: Final[FilterCheckMode] = "half_year"
DEFAULT_FILTER_CHECK_DAYS: Final = 182
MIN_FILTER_CHECK_DAYS: Final = 30
MAX_FILTER_CHECK_DAYS: Final = 330
DEFAULT_FILTER_HEATING_SEASON_HINT: Final = True

RESET_DETECT_MIN_JUMP_DAYS: Final = 30
RESET_DETECT_MIN_NEW_DAYS: Final = 200
MAX_HISTORY_PER_UNIT: Final = 20
MAX_ARTICLE_NUMBER_LENGTH: Final = 32
MAX_NOTE_LENGTH: Final = 200

STORAGE_VERSION: Final = 1
STORAGE_KEY_PREFIX: Final = f"{DOMAIN}_filter_maintenance"
SAVE_DELAY_SECONDS: Final = 10.0
SAVE_INTERVAL_SECONDS: Final = 60.0

HEATING_SEASON_HINT_MONTHS: Final[frozenset[int]] = frozenset({9, 10})
WINTER_DUE_MONTHS: Final[frozenset[int]] = frozenset({11, 12, 1, 2, 3})
HEATING_SEASON_MAX_REMAINING_DAYS: Final = 185

_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f]")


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
    """One recorded filter replacement event for a ventilation unit."""

    changed_at: str
    source: FilterChangeSource
    previous_remaining_days: int | None = None
    new_remaining_days: int | None = None
    article_number: str | None = None
    note: str | None = None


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
    if previous_days < 0 or new_days < 0:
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
    if not is_strict_int(days_until_filter_change) or days_until_filter_change < 0:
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


def sanitize_article_number(value: str | None) -> str | None:
    """Validate and normalize an optional filter article number."""

    return _sanitize_text(value, field_name="article_number", max_length=MAX_ARTICLE_NUMBER_LENGTH)


def sanitize_note(value: str | None) -> str | None:
    """Validate and normalize an optional filter change note."""

    return _sanitize_text(value, field_name="note", max_length=MAX_NOTE_LENGTH)


class FilterMaintenanceStore:
    """Persist per-unit filter lifecycle state and maintenance history in HA storage."""

    def __init__(self, store: Store[dict[str, Any]], stored: Mapping[str, Any] | None) -> None:
        self._store = store
        self._last_save_scheduled_at: float | None = None
        self._save_pending = False
        self._closed = False
        self._listeners: dict[object, Callable[[str | None], None]] = {}
        self._units: dict[str, UnitFilterLifecycle] = _load_units(stored)

    @staticmethod
    def _create_store(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
        return Store(hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry_id}")

    @classmethod
    async def async_create(cls, hass: HomeAssistant, entry_id: str) -> FilterMaintenanceStore:
        """Load persisted filter maintenance data, tolerating missing or malformed storage."""

        store = cls._create_store(hass, entry_id)
        try:
            stored = await store.async_load()
        except Exception:
            _LOGGER.exception("Could not load Meltem filter maintenance data; starting fresh")
            stored = None
        if stored is not None and not isinstance(stored, Mapping):
            _LOGGER.warning("Ignoring malformed Meltem filter maintenance data")
            stored = None
        return cls(store, stored)

    @classmethod
    async def async_remove(cls, hass: HomeAssistant, entry_id: str) -> None:
        """Remove persisted filter maintenance data when the config entry is deleted."""

        await cls._create_store(hass, entry_id).async_remove()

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

    async def async_flush(self) -> None:
        """Persist the latest filter maintenance snapshot immediately."""

        self._last_save_scheduled_at = time.monotonic()
        await self._store.async_save(self._stored_data())

    def observe_days(
        self,
        room_key: str,
        days: int | None,
        *,
        now: datetime | None = None,
    ) -> bool:
        """Observe reported remaining filter days and detect automatic filter resets."""

        if self._closed or not is_strict_int(days) or days < 0:
            return False

        unit = self._units.get(room_key, _EMPTY_LIFECYCLE)
        previous_days = unit.last_observed_days

        if detect_filter_reset(previous_days, days):
            record = FilterChangeRecord(
                changed_at=_normalize_datetime_utc(now),
                source="auto_detected",
                previous_remaining_days=previous_days,
                new_remaining_days=days,
            )
            self._units[room_key] = UnitFilterLifecycle(
                last_observed_days=days,
                check_acknowledged_at=None,
                check_acknowledged_days=None,
                history=(record, *unit.history)[:MAX_HISTORY_PER_UNIT],
            )
            self._schedule_save()
            self._notify_listeners(room_key)
            return True

        if days != previous_days:
            self._units[room_key] = UnitFilterLifecycle(
                last_observed_days=days,
                check_acknowledged_at=unit.check_acknowledged_at,
                check_acknowledged_days=unit.check_acknowledged_days,
                history=unit.history,
            )
            self._schedule_save()

        return False

    async def async_acknowledge_check(
        self,
        room_key: str,
        *,
        current_days: int | None = None,
        now: datetime | None = None,
    ) -> str:
        """Record an intermediate filter check acknowledgement and flush immediately."""

        if self._closed:
            return ""

        now_iso = _normalize_datetime_utc(now)
        ack_days = _opt_non_negative_int(current_days)
        unit = self._units.get(room_key, _EMPTY_LIFECYCLE)
        self._units[room_key] = UnitFilterLifecycle(
            last_observed_days=unit.last_observed_days,
            check_acknowledged_at=now_iso,
            check_acknowledged_days=ack_days,
            history=unit.history,
        )
        try:
            await self.async_flush()
        finally:
            self._notify_listeners(room_key)
        return now_iso

    async def async_log_filter_change(
        self,
        room_key: str,
        *,
        changed_at: datetime | None = None,
        article_number: str | None = None,
        note: str | None = None,
        annotate_latest: bool = False,
        current_days: int | None = None,
        now: datetime | None = None,
    ) -> FilterChangeRecord:
        """Record a manual filter change or annotate the latest history entry."""

        clean_article = sanitize_article_number(article_number)
        clean_note = sanitize_note(note)
        if self._closed:
            raise RuntimeError("Filter maintenance store is closed")

        unit = self._units.get(room_key, _EMPTY_LIFECYCLE)
        if annotate_latest and unit.history:
            latest = unit.history[0]
            record = FilterChangeRecord(
                changed_at=latest.changed_at,
                source=latest.source,
                previous_remaining_days=latest.previous_remaining_days,
                new_remaining_days=latest.new_remaining_days,
                article_number=clean_article,
                note=clean_note,
            )
            self._units[room_key] = UnitFilterLifecycle(
                last_observed_days=unit.last_observed_days,
                check_acknowledged_at=unit.check_acknowledged_at,
                check_acknowledged_days=unit.check_acknowledged_days,
                history=(record, *unit.history[1:]),
            )
        else:
            record = FilterChangeRecord(
                changed_at=_normalize_datetime_utc(changed_at, fallback=now),
                source="manual",
                previous_remaining_days=_opt_non_negative_int(current_days),
                new_remaining_days=None,
                article_number=clean_article,
                note=clean_note,
            )
            self._units[room_key] = UnitFilterLifecycle(
                last_observed_days=unit.last_observed_days,
                check_acknowledged_at=None,
                check_acknowledged_days=None,
                history=(record, *unit.history)[:MAX_HISTORY_PER_UNIT],
            )

        try:
            await self.async_flush()
        finally:
            self._notify_listeners(room_key)
        return record

    def unit_lifecycle(self, room_key: str) -> UnitFilterLifecycle:
        """Return the immutable lifecycle snapshot for one unit."""

        return self._units.get(room_key, _EMPTY_LIFECYCLE)

    def is_check_acknowledged(self, room_key: str) -> bool:
        """Return True if the unit's current check reminder has been acknowledged."""

        return self.unit_lifecycle(room_key).check_acknowledged_at is not None

    def last_change(self, room_key: str) -> FilterChangeRecord | None:
        """Return the most recent recorded filter change for one unit, if any."""

        history = self.unit_lifecycle(room_key).history
        return history[0] if history else None

    def last_change_datetime(self, room_key: str) -> datetime | None:
        """Return the UTC timestamp of the most recent recorded filter change."""

        latest = self.last_change(room_key)
        return datetime.fromisoformat(latest.changed_at) if latest is not None else None

    def history(self, room_key: str) -> tuple[FilterChangeRecord, ...]:
        """Return recorded filter changes for one unit, newest first."""

        return self.unit_lifecycle(room_key).history

    def diagnostics(self) -> dict[str, object]:
        """Return a detached, privacy-safe per-room summary without free-text notes."""

        summary: dict[str, object] = {}
        for room_key, unit in self._units.items():
            latest = unit.history[0] if unit.history else None
            summary[room_key] = {
                "last_observed_days": unit.last_observed_days,
                "check_acknowledged_at": unit.check_acknowledged_at,
                "history_count": len(unit.history),
                "last_changed_at": latest.changed_at if latest is not None else None,
                "last_change_source": latest.source if latest is not None else None,
                "last_change_article_number": (
                    latest.article_number if latest is not None else None
                ),
            }
        return summary

    def _notify_listeners(self, room_key: str | None) -> None:
        for listener in tuple(self._listeners.values()):
            try:
                listener(room_key)
            except Exception:
                _LOGGER.exception("Failed to notify filter maintenance listener")

    def _schedule_save(self) -> None:
        if self._closed:
            return
        now = time.monotonic()
        if (
            self._save_pending
            and self._last_save_scheduled_at is not None
            and now - self._last_save_scheduled_at < SAVE_INTERVAL_SECONDS
        ):
            return
        delay = SAVE_DELAY_SECONDS
        if self._last_save_scheduled_at is not None:
            delay = max(
                SAVE_DELAY_SECONDS,
                SAVE_INTERVAL_SECONDS - (now - self._last_save_scheduled_at),
            )
        self._last_save_scheduled_at = now + delay - SAVE_DELAY_SECONDS
        self._save_pending = True
        self._store.async_delay_save(self._stored_data, delay)

    def _stored_data(self) -> dict[str, Any]:
        self._save_pending = False
        return {
            "units": {
                room_key: {
                    "last_observed_days": unit.last_observed_days,
                    "check_acknowledged_at": unit.check_acknowledged_at,
                    "check_acknowledged_days": unit.check_acknowledged_days,
                    "history": [
                        {
                            "changed_at": record.changed_at,
                            "source": record.source,
                            "previous_remaining_days": record.previous_remaining_days,
                            "new_remaining_days": record.new_remaining_days,
                            "article_number": record.article_number,
                            "note": record.note,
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


def _parse_change_source(value: object) -> FilterChangeSource | None:
    match value:
        case "auto_detected" | "manual":
            return value
        case _:
            return None


def _opt_non_negative_int(value: object) -> int | None:
    return value if is_strict_int(value) and value >= 0 else None


def _sanitize_text(value: str | None, *, field_name: str, max_length: int) -> str | None:
    if value is None:
        return None
    if _CONTROL_CHAR_RE.search(value):
        raise ValueError(f"{field_name} must not contain control characters")
    cleaned = value.strip()
    if not cleaned:
        return None
    if len(cleaned) > max_length:
        raise ValueError(f"{field_name} must be at most {max_length} characters")
    return cleaned


def _load_sanitized_text(value: object, *, max_length: int) -> str | None:
    if not isinstance(value, str):
        return None
    try:
        return _sanitize_text(value, field_name="stored_field", max_length=max_length)
    except ValueError:
        return None


def _valid_timestamp_or_none(value: object) -> str | None:
    if isinstance(value, str):
        try:
            parsed = datetime.fromisoformat(value)
            if parsed.tzinfo is not None:
                return parsed.astimezone(UTC).isoformat()
        except ValueError, OverflowError:
            pass
    return None


def _normalize_datetime_utc(value: datetime | None, *, fallback: datetime | None = None) -> str:
    moment = (
        value if value is not None else (fallback if fallback is not None else dt_util.utcnow())
    )
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=UTC)
    else:
        moment = moment.astimezone(UTC)
    return moment.isoformat()


def _load_record(value: object) -> FilterChangeRecord | None:
    if not isinstance(value, Mapping):
        return None
    changed_at = _valid_timestamp_or_none(value.get("changed_at"))
    source = _parse_change_source(value.get("source"))
    if changed_at is None or source is None:
        return None
    return FilterChangeRecord(
        changed_at=changed_at,
        source=source,
        previous_remaining_days=_opt_non_negative_int(value.get("previous_remaining_days")),
        new_remaining_days=_opt_non_negative_int(value.get("new_remaining_days")),
        article_number=_load_sanitized_text(
            value.get("article_number"), max_length=MAX_ARTICLE_NUMBER_LENGTH
        ),
        note=_load_sanitized_text(value.get("note"), max_length=MAX_NOTE_LENGTH),
    )


def _load_unit(value: object) -> UnitFilterLifecycle | None:
    if not isinstance(value, Mapping):
        return None
    last_observed_days = _opt_non_negative_int(value.get("last_observed_days"))
    check_acknowledged_at = _valid_timestamp_or_none(value.get("check_acknowledged_at"))
    check_acknowledged_days = (
        _opt_non_negative_int(value.get("check_acknowledged_days"))
        if check_acknowledged_at is not None
        else None
    )
    raw_history = value.get("history")
    records: list[FilterChangeRecord] = []
    if isinstance(raw_history, list):
        for item in raw_history:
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
    for room_key, raw_unit in raw_units.items():
        if not isinstance(room_key, str) or not room_key:
            continue
        loaded = _load_unit(raw_unit)
        if loaded is not None:
            units[room_key] = loaded
    return units
