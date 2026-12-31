"""Shared debounced Home Assistant JSON storage base class."""

from __future__ import annotations

import logging
import time
from collections.abc import Mapping
from typing import Any, ClassVar, Self

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

__all__ = [
    "DebouncedJsonStore",
]


class DebouncedJsonStore:
    """Unify debounced HA ``Store`` persistence, dirty-flag rollback, and tolerant loading."""

    _STORAGE_VERSION: ClassVar[int]
    _STORAGE_KEY_PREFIX: ClassVar[str]
    _SAVE_DELAY_SECONDS: ClassVar[float]
    _SAVE_INTERVAL_SECONDS: ClassVar[float]
    _STORE_LOG_LABEL: ClassVar[str]
    _STORE_LOGGER: ClassVar[logging.Logger]
    _FLUSH_ONLY_IF_DIRTY: ClassVar[bool] = True

    def __init__(
        self,
        store: Store[dict[str, Any]] | None,
        stored: Mapping[str, Any] | None = None,
    ) -> None:
        del stored
        self._store = store
        self._last_save_scheduled_at: float | None = None
        self._save_pending = False
        self._dirty = False
        self._closed = False

    @classmethod
    def _create_store(cls, hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
        return Store(hass, cls._STORAGE_VERSION, f"{cls._STORAGE_KEY_PREFIX}_{entry_id}")

    @classmethod
    async def async_create(cls, hass: HomeAssistant, entry_id: str) -> Self:
        """Load persisted store data, tolerating missing or malformed storage."""

        store = cls._create_store(hass, entry_id)
        try:
            stored = await store.async_load()
        except Exception:
            cls._STORE_LOGGER.exception("Could not load %s; starting fresh", cls._STORE_LOG_LABEL)
            stored = None
        if stored is not None and not isinstance(stored, Mapping):
            cls._STORE_LOGGER.warning("Ignoring malformed %s", cls._STORE_LOG_LABEL)
            stored = None
        return cls(store, stored)

    @classmethod
    async def async_remove(cls, hass: HomeAssistant, entry_id: str) -> None:
        """Remove persisted store data when its config entry is deleted."""

        await cls._create_store(hass, entry_id).async_remove()

    def _serialize_data(self) -> dict[str, Any]:  # pragma: no cover
        """Return the JSON-serializable payload for persistence."""

        raise NotImplementedError

    def _stored_data(self) -> dict[str, Any]:
        self._save_pending = False
        self._dirty = False
        return self._serialize_data()

    async def async_flush(self) -> None:
        """Persist pending changes immediately, restoring ``_dirty`` if saving fails."""

        if self._store is None or (self._FLUSH_ONLY_IF_DIRTY and not self._dirty):
            self._dirty = False
            return
        self._last_save_scheduled_at = time.monotonic()
        data = self._stored_data()
        try:
            await self._store.async_save(data)
        except BaseException:
            self._dirty = True
            raise

    def _schedule_save(self) -> None:
        if self._closed or self._store is None:
            return
        now = time.monotonic()
        if (
            self._save_pending
            and self._last_save_scheduled_at is not None
            and now - self._last_save_scheduled_at < self._SAVE_INTERVAL_SECONDS
        ):
            return
        delay = self._SAVE_DELAY_SECONDS
        if self._last_save_scheduled_at is not None:
            delay = max(
                self._SAVE_DELAY_SECONDS,
                self._SAVE_INTERVAL_SECONDS - (now - self._last_save_scheduled_at),
            )
        self._last_save_scheduled_at = now + delay - self._SAVE_DELAY_SECONDS
        self._save_pending = True
        self._store.async_delay_save(self._stored_data, delay)
