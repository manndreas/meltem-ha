"""Persistent local cache for Meltem device settings tags and weekly schedules.

Cached values live strictly outside ``RoomState`` and ``READ_GROUP_ENTITY_KEYS``
so offline units are never falsely marked available at startup. Saves during
background trickle are coalesced over ``SAVE_DELAY_SECONDS``; explicit writes
and schedule mutations persist immediately via :meth:`DeviceConfigStore.async_save_now`.
"""

from __future__ import annotations

import logging
import re
import time
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from types import MappingProxyType
from typing import Any, Final

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .coercion import ensure_utc, is_finite_number, is_strict_int, normalize_iso_utc
from .const import DOMAIN, SCHEDULE_MAX_SLOTS
from .device_settings import DEVICE_SETTINGS_BY_KEY, DeviceSettingSpec
from .diagnostics import SecretTarget, redact_error
from .modbus_helpers import MeltemModbusError
from .models import DeviceSettingValue, RoomConfig, ScheduleSwitchPoint
from .schedule import SCHEDULE_MODE_PROFILES, validate_schedule_point

__all__ = [
    "MAX_ROOM_KEY_LENGTH",
    "MAX_STORED_ROOMS",
    "SAVE_DELAY_SECONDS",
    "SAVE_INTERVAL_SECONDS",
    "STORAGE_KEY_PREFIX",
    "STORAGE_VERSION",
    "DeviceConfigStore",
    "RoomDeviceConfig",
]

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION: Final = 1
STORAGE_KEY_PREFIX: Final = f"{DOMAIN}_device_config"
SAVE_DELAY_SECONDS: Final = 5.0
SAVE_INTERVAL_SECONDS: Final = 5.0
MAX_STORED_ROOMS: Final = 256
MAX_ROOM_KEY_LENGTH: Final = 64

_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f]")
_EMPTY_TAGS: Final[Mapping[str, DeviceSettingValue]] = MappingProxyType({})
_EMPTY_TIMESTAMPS: Final[Mapping[str, str]] = MappingProxyType({})
# Profile that accepts all weekly schedule modes during profile-agnostic load validation.
_ALL_SCHEDULE_MODES_PROFILE: Final = "ii_fc_voc"


@dataclass(frozen=True, slots=True)
class RoomDeviceConfig:
    """Immutable persisted device-setting and schedule cache for one room."""

    tags: Mapping[str, DeviceSettingValue] = _EMPTY_TAGS
    tags_synced_at: Mapping[str, str] = _EMPTY_TIMESTAMPS
    schedule: tuple[ScheduleSwitchPoint, ...] = ()
    schedule_synced_at: str | None = None


_EMPTY_ROOM_CONFIG: Final = RoomDeviceConfig()


def _make_room_config(
    tags: Mapping[str, DeviceSettingValue],
    tags_synced_at: Mapping[str, str],
    schedule: Sequence[ScheduleSwitchPoint],
    schedule_synced_at: str | None,
) -> RoomDeviceConfig:
    return RoomDeviceConfig(
        tags=MappingProxyType(dict(tags)) if tags else _EMPTY_TAGS,
        tags_synced_at=MappingProxyType(dict(tags_synced_at))
        if tags_synced_at
        else _EMPTY_TIMESTAMPS,
        schedule=tuple(schedule),
        schedule_synced_at=schedule_synced_at,
    )


class DeviceConfigStore:
    """Persist per-room device setting tags and weekly schedules in HA storage."""

    def __init__(
        self,
        store: Store[dict[str, Any]] | None,
        stored: Mapping[str, Any] | None,
    ) -> None:
        self._store = store
        self._last_save_scheduled_at: float | None = None
        self._save_pending = False
        self._dirty = False
        self._closed = False
        self._rooms: dict[str, RoomDeviceConfig] = _load_rooms(stored)

    @staticmethod
    def _create_store(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
        return Store(hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry_id}")

    @classmethod
    async def async_create(cls, hass: HomeAssistant, entry_id: str) -> DeviceConfigStore:
        """Load persisted device configuration data, tolerating missing or corrupt storage."""

        store = cls._create_store(hass, entry_id)
        try:
            stored = await store.async_load()
        except Exception:
            _LOGGER.exception("Could not load Meltem device configuration cache; starting fresh")
            stored = None
        if stored is not None and not isinstance(stored, Mapping):
            _LOGGER.warning("Ignoring malformed Meltem device configuration cache")
            stored = None
        return cls(store, stored)

    @classmethod
    def in_memory(cls) -> DeviceConfigStore:
        """Create a non-persistent in-memory cache for lightweight coordinator tests."""

        return cls(None, None)

    @classmethod
    async def async_remove(cls, hass: HomeAssistant, entry_id: str) -> None:
        """Remove persisted device configuration data when the config entry is deleted."""

        await cls._create_store(hass, entry_id).async_remove()

    def close(self) -> None:
        """Stop accepting late updates or scheduling delayed saves after unload."""

        self._closed = True

    async def async_flush(self) -> None:
        """Persist pending device configuration changes immediately."""

        if not self._dirty or self._store is None:
            self._dirty = False
            return
        self._last_save_scheduled_at = time.monotonic()
        data = self._stored_data()
        try:
            await self._store.async_save(data)
        except BaseException:
            self._dirty = True
            raise

    async def async_save_now(self) -> None:
        """Flush any dirty or debounced changes immediately."""

        if self._closed or self._store is None:
            return
        if not self._dirty and not self._save_pending:
            return
        self._dirty = True
        await self.async_flush()

    def schedule_save_if_dirty(self) -> None:
        """Schedule a debounced save when unpersisted changes remain."""

        if self._dirty:
            self._schedule_save()

    def prune_for_rooms(self, rooms: Iterable[RoomConfig]) -> bool:
        """Remove unknown rooms and drop tags or schedule points incompatible with room profiles."""

        if self._closed:
            return False
        profiles = {room.key: room.profile for room in rooms}
        changed = False
        for room_key in list(self._rooms):
            profile = profiles.get(room_key)
            if profile is None:
                del self._rooms[room_key]
                changed = True
                continue
            current = self._rooms[room_key]
            pruned = _prune_room_for_profile(current, profile)
            if pruned == current:
                continue
            changed = True
            if _room_config_is_empty(pruned):
                del self._rooms[room_key]
            else:
                self._rooms[room_key] = pruned
        if changed:
            self._dirty = True
            self._schedule_save()
        return changed

    def room_config(self, room_key: str) -> RoomDeviceConfig:
        """Return the immutable cached device config snapshot for one room."""

        return self._rooms.get(room_key, _EMPTY_ROOM_CONFIG)

    def tag_value(self, room_key: str, key: str) -> DeviceSettingValue | None:
        """Return one cached device setting value, or ``None`` if unsynced."""

        return self.room_config(room_key).tags.get(key)

    def tag_synced_at(self, room_key: str, key: str) -> str | None:
        """Return the ISO-8601 UTC sync timestamp for one cached tag, if present."""

        return self.room_config(room_key).tags_synced_at.get(key)

    def room_tags(self, room_key: str) -> Mapping[str, DeviceSettingValue]:
        """Return a read-only view of all cached tag values for one room."""

        return self.room_config(room_key).tags

    def room_tags_synced_at(self, room_key: str) -> Mapping[str, str]:
        """Return a read-only view of per-tag UTC sync timestamps for one room."""

        return self.room_config(room_key).tags_synced_at

    def room_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Return a detached list of cached weekly schedule switchpoints for one room."""

        return list(self.room_config(room_key).schedule)

    def room_schedule_synced_at(self, room_key: str) -> str | None:
        """Return the ISO-8601 UTC sync timestamp of one room's cached schedule."""

        return self.room_config(room_key).schedule_synced_at

    def set_tag(
        self,
        room_key: str,
        key: str,
        value: DeviceSettingValue,
        *,
        synced_at: datetime | None = None,
        debounce: bool = True,
    ) -> str:
        """Cache one synced or written device setting value and its UTC timestamp."""

        iso_ts = _normalize_datetime_utc(synced_at)
        if self._closed or key not in DEVICE_SETTINGS_BY_KEY:
            return iso_ts
        current = self._rooms.get(room_key, _EMPTY_ROOM_CONFIG)
        next_tags = dict(current.tags)
        next_tags[key] = value
        next_synced = dict(current.tags_synced_at)
        next_synced[key] = iso_ts
        self._rooms[room_key] = _make_room_config(
            next_tags,
            next_synced,
            current.schedule,
            current.schedule_synced_at,
        )
        self._dirty = True
        if debounce:
            self._schedule_save()
        return iso_ts

    def remove_tag(self, room_key: str, key: str) -> bool:
        """Purge one cached tag and its timestamp (for example after ``0x02``/``0x03``)."""

        if self._closed:
            return False
        current = self._rooms.get(room_key)
        if current is None or (key not in current.tags and key not in current.tags_synced_at):
            return False
        next_tags = dict(current.tags)
        next_tags.pop(key, None)
        next_synced = dict(current.tags_synced_at)
        next_synced.pop(key, None)
        updated = _make_room_config(
            next_tags,
            next_synced,
            current.schedule,
            current.schedule_synced_at,
        )
        if _room_config_is_empty(updated):
            del self._rooms[room_key]
        else:
            self._rooms[room_key] = updated
        self._dirty = True
        self._schedule_save()
        return True

    def set_schedule(
        self,
        room_key: str,
        points: Sequence[ScheduleSwitchPoint],
        *,
        synced_at: datetime | None = None,
        debounce: bool = True,
    ) -> str:
        """Cache one room's full weekly schedule and its UTC sync timestamp."""

        iso_ts = _normalize_datetime_utc(synced_at)
        if self._closed:
            return iso_ts
        current = self._rooms.get(room_key, _EMPTY_ROOM_CONFIG)
        self._rooms[room_key] = _make_room_config(
            current.tags,
            current.tags_synced_at,
            points,
            iso_ts,
        )
        self._dirty = True
        if debounce:
            self._schedule_save()
        return iso_ts

    def invalidate_schedule_sync(self, room_key: str) -> None:
        """Clear a room's schedule sync timestamp so stale slots resync immediately."""

        if self._closed:
            return
        current = self._rooms.get(room_key)
        if current is None or current.schedule_synced_at is None:
            return
        updated = _make_room_config(
            current.tags,
            current.tags_synced_at,
            current.schedule,
            None,
        )
        if _room_config_is_empty(updated):
            del self._rooms[room_key]
        else:
            self._rooms[room_key] = updated
        self._dirty = True
        self._schedule_save()

    def diagnostics(
        self,
        *,
        valid_room_keys: Iterable[str] | None = None,
        unsupported_tags: Mapping[str, Iterable[str]] | None = None,
        last_errors: Mapping[str, str | None] | None = None,
        secrets: SecretTarget = (),
    ) -> dict[str, object]:
        """Return a detached, JSON-safe, redacted per-room device config summary."""

        if valid_room_keys is not None:
            room_keys = list(dict.fromkeys(valid_room_keys))
        else:
            all_keys: set[str] = set(self._rooms)
            if unsupported_tags is not None:
                all_keys.update(unsupported_tags)
            if last_errors is not None:
                all_keys.update(last_errors)
            room_keys = sorted(all_keys)

        summary: dict[str, object] = {}
        for room_key in room_keys:
            cfg = self._rooms.get(room_key, _EMPTY_ROOM_CONFIG)
            raw_unsupported = (
                unsupported_tags.get(room_key, ()) if unsupported_tags is not None else ()
            )
            raw_error = last_errors.get(room_key) if last_errors is not None else None
            summary[room_key] = {
                "tags": dict(cfg.tags),
                "tags_synced_at": dict(cfg.tags_synced_at),
                "schedule_count": len(cfg.schedule),
                "schedule_synced_at": cfg.schedule_synced_at,
                "unsupported_tags": sorted(raw_unsupported),
                "last_error": redact_error(raw_error, secrets),
            }
        return summary

    def _schedule_save(self) -> None:
        if self._closed or self._store is None:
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
        self._dirty = False
        return {
            "version": STORAGE_VERSION,
            "rooms": {
                room_key: {
                    "tags": dict(cfg.tags),
                    "tags_synced_at": dict(cfg.tags_synced_at),
                    "schedule": [_serialize_switchpoint(point) for point in cfg.schedule],
                    "schedule_synced_at": cfg.schedule_synced_at,
                }
                for room_key, cfg in self._rooms.items()
            },
        }


def _room_config_is_empty(cfg: RoomDeviceConfig) -> bool:
    return not cfg.tags and not cfg.schedule and cfg.schedule_synced_at is None


def _prune_room_for_profile(cfg: RoomDeviceConfig, profile: str) -> RoomDeviceConfig:
    kept_tags: dict[str, DeviceSettingValue] = {}
    for key, value in cfg.tags.items():
        spec = DEVICE_SETTINGS_BY_KEY.get(key)
        if spec is not None and profile in spec.profiles:
            kept_tags[key] = value
    kept_synced = {key: ts for key, ts in cfg.tags_synced_at.items() if key in kept_tags}
    kept_schedule = tuple(
        point for point in cfg.schedule if profile in SCHEDULE_MODE_PROFILES.get(point.mode, ())
    )
    schedule_dropped = len(kept_schedule) != len(cfg.schedule)
    # Dropping incompatible schedule points invalidates slot indices until the next sync.
    next_schedule_synced = None if schedule_dropped else cfg.schedule_synced_at
    if (
        len(kept_tags) == len(cfg.tags)
        and len(kept_synced) == len(cfg.tags_synced_at)
        and not schedule_dropped
    ):
        return cfg
    return _make_room_config(kept_tags, kept_synced, kept_schedule, next_schedule_synced)


def _normalize_datetime_utc(value: datetime | None) -> str:
    return ensure_utc(value if value is not None else dt_util.utcnow()).isoformat()


def _valid_room_key(value: object) -> str | None:
    if (
        isinstance(value, str)
        and 0 < len(value) <= MAX_ROOM_KEY_LENGTH
        and not _CONTROL_CHAR_RE.search(value)
    ):
        return value
    return None


def _serialize_switchpoint(point: ScheduleSwitchPoint) -> dict[str, object]:
    return {
        "slot": point.slot,
        "day_of_week": point.day_of_week,
        "hour": point.hour,
        "minute": point.minute,
        "mode": point.mode,
        "supply_airflow": point.supply_airflow,
        "extract_airflow": point.extract_airflow,
    }


def _validate_loaded_tag_value(
    spec: DeviceSettingSpec, raw_value: object
) -> DeviceSettingValue | None:
    if spec.domain == "switch":
        return raw_value if isinstance(raw_value, bool) else None
    if spec.scale > 1:
        if not is_finite_number(raw_value):
            return None
        scaled = float(raw_value) * spec.scale
        raw_int = round(scaled)
        if abs(scaled - raw_int) > 1e-6 or not spec.read_min_raw <= raw_int <= spec.read_max_raw:
            return None
        return raw_int / float(spec.scale)
    if is_strict_int(raw_value) and spec.read_min_raw <= raw_value <= spec.read_max_raw:
        return raw_value
    return None


def _load_switchpoint(raw_point: object) -> ScheduleSwitchPoint | None:
    if not isinstance(raw_point, Mapping):
        return None
    slot = raw_point.get("slot")
    day_of_week = raw_point.get("day_of_week")
    hour = raw_point.get("hour")
    minute = raw_point.get("minute")
    mode = raw_point.get("mode")
    supply = raw_point.get("supply_airflow")
    extract = raw_point.get("extract_airflow")
    if (
        not is_strict_int(slot)
        or not is_strict_int(day_of_week)
        or not is_strict_int(hour)
        or not is_strict_int(minute)
        or not isinstance(mode, str)
    ):
        return None
    if supply is not None and not is_strict_int(supply):
        return None
    if extract is not None and not is_strict_int(extract):
        return None
    point = ScheduleSwitchPoint(
        slot=slot,
        day_of_week=day_of_week,
        hour=hour,
        minute=minute,
        mode=mode,
        supply_airflow=supply,
        extract_airflow=extract,
    )
    try:
        validate_schedule_point(point, profile=_ALL_SCHEDULE_MODES_PROFILE)
    except MeltemModbusError:
        return None
    return point


def _load_tags(
    raw_room: Mapping[str, Any],
) -> tuple[dict[str, DeviceSettingValue], dict[str, str], bool]:
    corrupt = False
    tags: dict[str, DeviceSettingValue] = {}
    raw_tags = raw_room.get("tags")
    if raw_tags is not None:
        if not isinstance(raw_tags, Mapping):
            corrupt = True
        else:
            for key, raw_val in raw_tags.items():
                if not isinstance(key, str) or (spec := DEVICE_SETTINGS_BY_KEY.get(key)) is None:
                    corrupt = True
                    continue
                validated = _validate_loaded_tag_value(spec, raw_val)
                if validated is None:
                    corrupt = True
                    continue
                tags[key] = validated

    synced_at: dict[str, str] = {}
    raw_synced = raw_room.get("tags_synced_at")
    if raw_synced is not None:
        if not isinstance(raw_synced, Mapping):
            corrupt = True
        else:
            for key, raw_ts in raw_synced.items():
                if not isinstance(key, str) or key not in tags:
                    continue
                parsed = normalize_iso_utc(raw_ts, require_tz=True)
                if parsed is None:
                    corrupt = True
                    continue
                synced_at[key] = parsed
    return tags, synced_at, corrupt


def _load_schedule(
    raw_room: Mapping[str, Any],
) -> tuple[tuple[ScheduleSwitchPoint, ...], str | None, bool]:
    raw_schedule = raw_room.get("schedule")
    if raw_schedule is None:
        return (), normalize_iso_utc(raw_room.get("schedule_synced_at"), require_tz=True), False
    if not isinstance(raw_schedule, list) or len(raw_schedule) > SCHEDULE_MAX_SLOTS:
        return (), None, True
    points: list[ScheduleSwitchPoint] = []
    for item in raw_schedule:
        point = _load_switchpoint(item)
        if point is None:
            return (), None, True
        points.append(point)
    schedule_synced_at = normalize_iso_utc(raw_room.get("schedule_synced_at"), require_tz=True)
    return tuple(points), schedule_synced_at, False


def _load_rooms(stored: Mapping[str, Any] | None) -> dict[str, RoomDeviceConfig]:
    if not isinstance(stored, Mapping):
        return {}
    raw_rooms = stored.get("rooms")
    if raw_rooms is None:
        return {}
    if not isinstance(raw_rooms, Mapping):
        _LOGGER.warning("Ignoring malformed Meltem device configuration rooms map")
        return {}
    rooms: dict[str, RoomDeviceConfig] = {}
    corrupt_found = False
    inspected = 0
    max_inspected = MAX_STORED_ROOMS * 4
    for raw_key, raw_room in raw_rooms.items():
        if len(rooms) >= MAX_STORED_ROOMS or inspected >= max_inspected:
            break
        inspected += 1
        room_key = _valid_room_key(raw_key)
        if room_key is None or not isinstance(raw_room, Mapping):
            corrupt_found = True
            continue
        tags, tags_synced_at, tags_corrupt = _load_tags(raw_room)
        schedule, schedule_synced_at, schedule_corrupt = _load_schedule(raw_room)
        corrupt_found |= tags_corrupt or schedule_corrupt
        cfg = _make_room_config(tags, tags_synced_at, schedule, schedule_synced_at)
        if not _room_config_is_empty(cfg):
            rooms[room_key] = cfg
    if corrupt_found:
        _LOGGER.warning(
            "Recovered Meltem device configuration cache after ignoring malformed persisted entries"
        )
    return rooms
