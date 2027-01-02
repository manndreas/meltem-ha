"""Persistent per-gateway store for saved cross-ventilation presets."""

from __future__ import annotations

import logging
import re
import uuid
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from typing import Any, ClassVar, Final

from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .coercion import (
    is_strict_int,
    normalize_datetime_utc,
    normalize_iso_utc,
    valid_room_key,
)
from .const import DOMAIN
from .debounced_store import DebouncedJsonStore

__all__ = [
    "MAX_CROSS_VENT_FAVORITES",
    "MAX_FAVORITE_FLOW",
    "MAX_FAVORITE_ID_LENGTH",
    "MAX_FAVORITE_NAME_LENGTH",
    "MIN_FAVORITE_FLOW",
    "SAVE_DELAY_SECONDS",
    "SAVE_INTERVAL_SECONDS",
    "STORAGE_KEY_PREFIX",
    "STORAGE_VERSION",
    "CrossVentFavorite",
    "CrossVentFavoritesStore",
]

_LOGGER = logging.getLogger(__name__)

STORAGE_VERSION: Final = 1
STORAGE_KEY_PREFIX: Final = f"{DOMAIN}_cross_vent_favorites"
SAVE_DELAY_SECONDS: Final = 5.0
SAVE_INTERVAL_SECONDS: Final = 5.0
MAX_CROSS_VENT_FAVORITES: Final = 10
MAX_FAVORITE_NAME_LENGTH: Final = 64
MAX_FAVORITE_ID_LENGTH: Final = 64
MIN_FAVORITE_FLOW: Final = 1
MAX_FAVORITE_FLOW: Final = 100

_CONTROL_CHAR_RE: Final = re.compile(r"[\x00-\x1f\x7f]")


@dataclass(frozen=True, slots=True)
class CrossVentFavorite:
    """One validated cross-ventilation favorite persisted per config entry."""

    id: str
    name: str
    supply_rooms: tuple[str, ...]
    extract_rooms: tuple[str, ...]
    flow: int
    created_at: str

    def to_dict(self) -> dict[str, Any]:
        """Serialize this favorite to a JSON/WS wire dictionary."""

        return {
            "id": self.id,
            "name": self.name,
            "supply_rooms": list(self.supply_rooms),
            "extract_rooms": list(self.extract_rooms),
            "flow": self.flow,
            "created_at": self.created_at,
        }


def _validate_name(raw: object) -> str:
    if not isinstance(raw, str):
        raise ServiceValidationError("Favorite name must be a non-empty string")
    cleaned = raw.strip()
    if not cleaned:
        raise ServiceValidationError("Favorite name must not be empty")
    if len(cleaned) > MAX_FAVORITE_NAME_LENGTH:
        raise ServiceValidationError(
            f"Favorite name must be at most {MAX_FAVORITE_NAME_LENGTH} characters"
        )
    if _CONTROL_CHAR_RE.search(cleaned):
        raise ServiceValidationError("Favorite name must not contain control characters")
    return cleaned


def _validate_favorite_id(raw: object) -> str:
    if not isinstance(raw, str):
        raise ServiceValidationError("Favorite ID must be a non-empty string")
    cleaned = raw.strip()
    if not cleaned or len(cleaned) > MAX_FAVORITE_ID_LENGTH:
        raise ServiceValidationError("Favorite ID is empty or exceeds maximum length")
    if any(ch.isspace() or not ch.isprintable() for ch in cleaned):
        raise ServiceValidationError("Favorite ID contains invalid characters")
    return cleaned


def _validate_room_keys(
    raw: object,
    *,
    field: str,
    valid_room_keys: frozenset[str] | None,
) -> tuple[str, ...]:
    if not isinstance(raw, Sequence) or isinstance(raw, (str, bytes, bytearray)):
        raise ServiceValidationError(f"{field} must be a list of room keys")
    seen: set[str] = set()
    cleaned: list[str] = []
    for item in raw:
        if not valid_room_key(item):
            raise ServiceValidationError(f"Invalid room key in {field}: {item!r}")
        if valid_room_keys is not None and item not in valid_room_keys:
            raise ServiceValidationError(f"Unknown room key in {field}: {item!r}")
        if item not in seen:
            seen.add(item)
            cleaned.append(item)
    if not cleaned:
        raise ServiceValidationError(f"{field} must contain at least one room")
    return tuple(cleaned)


def _validate_flow(raw: object) -> int:
    if not is_strict_int(raw) or not (MIN_FAVORITE_FLOW <= raw <= MAX_FAVORITE_FLOW):
        raise ServiceValidationError(
            f"Flow must be an integer between {MIN_FAVORITE_FLOW} and {MAX_FAVORITE_FLOW}"
        )
    return raw


def _parse_stored_favorite(raw: object) -> CrossVentFavorite | None:
    if not isinstance(raw, Mapping):
        return None
    try:
        fav_id = _validate_favorite_id(raw.get("id"))
        name = _validate_name(raw.get("name"))
        supply = _validate_room_keys(
            raw.get("supply_rooms"),
            field="supply_rooms",
            valid_room_keys=None,
        )
        extract = _validate_room_keys(
            raw.get("extract_rooms"),
            field="extract_rooms",
            valid_room_keys=None,
        )
        flow = _validate_flow(raw.get("flow"))
    except ServiceValidationError:
        return None
    if set(supply) & set(extract):
        return None
    created_at = normalize_iso_utc(raw.get("created_at"))
    if created_at is None:
        created_at = dt_util.utcnow().isoformat()
    return CrossVentFavorite(
        id=fav_id,
        name=name,
        supply_rooms=supply,
        extract_rooms=extract,
        flow=flow,
        created_at=created_at,
    )


def _load_favorites(stored: Mapping[str, Any] | None) -> list[CrossVentFavorite]:
    if not isinstance(stored, Mapping):
        return []
    raw_items = stored.get("favorites")
    if not isinstance(raw_items, list):
        return []
    loaded: list[CrossVentFavorite] = []
    seen_ids: set[str] = set()
    for item in raw_items:
        parsed = _parse_stored_favorite(item)
        if parsed is None or parsed.id in seen_ids:
            continue
        seen_ids.add(parsed.id)
        loaded.append(parsed)
        if len(loaded) >= MAX_CROSS_VENT_FAVORITES:
            break
    return loaded


class CrossVentFavoritesStore(DebouncedJsonStore):
    """Persist up to 10 validated cross-ventilation favorites per config entry."""

    _STORAGE_VERSION: ClassVar[int] = STORAGE_VERSION
    _STORAGE_KEY_PREFIX: ClassVar[str] = STORAGE_KEY_PREFIX
    _SAVE_DELAY_SECONDS: ClassVar[float] = SAVE_DELAY_SECONDS
    _SAVE_INTERVAL_SECONDS: ClassVar[float] = SAVE_INTERVAL_SECONDS
    _STORE_LOG_LABEL: ClassVar[str] = "Meltem cross-ventilation favorites"
    _STORE_LOGGER: ClassVar[logging.Logger] = _LOGGER

    def __init__(
        self,
        store: Store[dict[str, Any]] | None,
        stored: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(store)
        self._favorites: list[CrossVentFavorite] = _load_favorites(stored)

    @classmethod
    def in_memory(cls) -> CrossVentFavoritesStore:
        """Create a non-persistent in-memory store for lightweight coordinator tests."""

        return cls(None, None)

    def close(self) -> None:
        """Stop accepting late mutations or scheduling delayed saves after unload."""

        self._closed = True

    def favorites(self) -> tuple[CrossVentFavorite, ...]:
        """Return an immutable snapshot of all persisted favorites."""

        return tuple(self._favorites)

    def get(self, favorite_id: str) -> CrossVentFavorite | None:
        """Return one favorite by its ID, or ``None`` if not present."""

        for favorite in self._favorites:
            if favorite.id == favorite_id:
                return favorite
        return None

    async def async_save_favorite(
        self,
        *,
        name: str,
        supply_rooms: Sequence[str],
        extract_rooms: Sequence[str],
        flow: int,
        favorite_id: str | None = None,
        valid_room_keys: Iterable[str] | None = None,
        now: datetime | None = None,
    ) -> CrossVentFavorite:
        """Validate, create or update one favorite, and flush immediately to storage."""

        if self._closed:
            raise HomeAssistantError("Cross-ventilation favorites store is closed")

        allowed = frozenset(valid_room_keys) if valid_room_keys is not None else None
        cleaned_name = _validate_name(name)
        cleaned_supply = _validate_room_keys(
            supply_rooms, field="supply_rooms", valid_room_keys=allowed
        )
        cleaned_extract = _validate_room_keys(
            extract_rooms, field="extract_rooms", valid_room_keys=allowed
        )
        if set(cleaned_supply) & set(cleaned_extract):
            raise ServiceValidationError(
                "Supply and extract rooms must not overlap in a cross-ventilation favorite"
            )
        cleaned_flow = _validate_flow(flow)
        explicit_id = _validate_favorite_id(favorite_id) if favorite_id is not None else None

        existing_idx: int | None = None
        if explicit_id is not None:
            existing_idx = next(
                (idx for idx, fav in enumerate(self._favorites) if fav.id == explicit_id),
                None,
            )
        else:
            existing_idx = next(
                (
                    idx
                    for idx, fav in enumerate(self._favorites)
                    if fav.name.casefold() == cleaned_name.casefold()
                ),
                None,
            )

        if existing_idx is None and len(self._favorites) >= MAX_CROSS_VENT_FAVORITES:
            raise ServiceValidationError(
                f"Cannot store more than {MAX_CROSS_VENT_FAVORITES} cross-ventilation favorites"
            )

        if existing_idx is not None:
            previous = self._favorites[existing_idx]
            resolved_id = previous.id
            created_at = previous.created_at
        else:
            resolved_id = explicit_id if explicit_id is not None else uuid.uuid4().hex[:12]
            created_at = normalize_datetime_utc(now, now_factory=dt_util.utcnow)

        saved = CrossVentFavorite(
            id=resolved_id,
            name=cleaned_name,
            supply_rooms=cleaned_supply,
            extract_rooms=cleaned_extract,
            flow=cleaned_flow,
            created_at=created_at,
        )
        if existing_idx is not None:
            self._favorites[existing_idx] = saved
        else:
            self._favorites.append(saved)

        self._dirty = True
        await self.async_flush()
        return saved

    async def async_delete_favorite(self, favorite_id: str) -> bool:
        """Delete one favorite by ID and flush immediately; return whether it existed."""

        if self._closed:
            raise HomeAssistantError("Cross-ventilation favorites store is closed")
        cleaned_id = _validate_favorite_id(favorite_id)
        for idx, favorite in enumerate(self._favorites):
            if favorite.id == cleaned_id:
                del self._favorites[idx]
                self._dirty = True
                await self.async_flush()
                return True
        return False

    def prune_unknown_rooms(self, valid_room_keys: Iterable[str]) -> bool:
        """Drop deleted room keys from favorites, removing any favorite without both sides."""

        if self._closed or not self._favorites:
            return False
        allowed = frozenset(valid_room_keys)
        updated: list[CrossVentFavorite] = []
        changed = False
        for favorite in self._favorites:
            supply = tuple(key for key in favorite.supply_rooms if key in allowed)
            extract = tuple(key for key in favorite.extract_rooms if key in allowed)
            if not supply or not extract:
                changed = True
                continue
            if supply != favorite.supply_rooms or extract != favorite.extract_rooms:
                changed = True
                updated.append(
                    CrossVentFavorite(
                        id=favorite.id,
                        name=favorite.name,
                        supply_rooms=supply,
                        extract_rooms=extract,
                        flow=favorite.flow,
                        created_at=favorite.created_at,
                    )
                )
            else:
                updated.append(favorite)
        if changed:
            self._favorites = updated
            self._dirty = True
            self._schedule_save()
        return changed

    def _serialize_data(self) -> dict[str, Any]:
        return {"favorites": [favorite.to_dict() for favorite in self._favorites]}
