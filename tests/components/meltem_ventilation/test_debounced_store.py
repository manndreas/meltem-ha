"""Tests for serialized flushing, close safety, and schema migration in ``DebouncedJsonStore``."""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Mapping
from typing import Any, ClassVar
from unittest.mock import AsyncMock, MagicMock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store

from custom_components.meltem_ventilation.debounced_store import (
    DebouncedJsonStore,
    StorageMigrationHook,
)

_LOGGER = logging.getLogger(__name__)


class _SampleStore(DebouncedJsonStore):
    _STORAGE_VERSION: ClassVar[int] = 1
    _STORAGE_KEY_PREFIX: ClassVar[str] = "meltem_ventilation_test_store"
    _SAVE_DELAY_SECONDS: ClassVar[float] = 5.0
    _SAVE_INTERVAL_SECONDS: ClassVar[float] = 5.0
    _STORE_LOG_LABEL: ClassVar[str] = "test debounced store"
    _STORE_LOGGER: ClassVar[logging.Logger] = _LOGGER

    def __init__(
        self,
        store: Store[dict[str, Any]] | None,
        stored: Mapping[str, Any] | None = None,
    ) -> None:
        super().__init__(store, stored)
        self.items: dict[str, Any] = dict(stored) if isinstance(stored, Mapping) else {}

    def set_value(self, key: str, value: Any, *, debounce: bool = True) -> None:
        if self._closed:
            return
        self.items[key] = value
        self._dirty = True
        if debounce:
            self._schedule_save()

    def _serialize_data(self) -> dict[str, Any]:
        return dict(self.items)


class _SampleStoreV2(_SampleStore):
    _STORAGE_VERSION: ClassVar[int] = 2


class _ClassHookStoreV2(_SampleStoreV2):
    @staticmethod
    def _migrate(old_major: int, old_minor: int, old_data: dict[str, Any]) -> dict[str, Any]:
        return {**old_data, "migrated_from": f"{old_major}.{old_minor}", "class_hook": True}

    _MIGRATION_HOOK: ClassVar[StorageMigrationHook | None] = _migrate


class _AlwaysFlushStore(_SampleStore):
    _FLUSH_ONLY_IF_DIRTY: ClassVar[bool] = False


def _mock_store() -> MagicMock:
    store = MagicMock(spec=Store)
    store.async_load = AsyncMock(return_value=None)
    store.async_save = AsyncMock()
    store.async_delay_save = MagicMock()
    store.async_remove = AsyncMock()
    return store


class TestDebouncedStoreConcurrency:
    async def test_concurrent_flushes_serialize_and_preserve_latest_snapshot(self) -> None:
        raw = _mock_store()
        first_entered = asyncio.Event()
        release_first = asyncio.Event()
        saved_snapshots: list[dict[str, Any]] = []
        active_saves = 0
        max_concurrent_saves = 0

        async def _save(data: dict[str, Any]) -> None:
            nonlocal active_saves, max_concurrent_saves
            active_saves += 1
            max_concurrent_saves = max(max_concurrent_saves, active_saves)
            try:
                saved_snapshots.append(dict(data))
                if len(saved_snapshots) == 1:
                    first_entered.set()
                    await release_first.wait()
            finally:
                active_saves -= 1

        raw.async_save = AsyncMock(side_effect=_save)
        store = _SampleStore(raw)
        store.set_value("step", 1, debounce=False)

        flush_1 = asyncio.create_task(store.async_flush())
        await asyncio.wait_for(first_entered.wait(), 5)

        # Mutate and enqueue a second flush while flush_1 holds _flush_lock.
        store.set_value("step", 2, debounce=True)
        flush_2 = asyncio.create_task(store.async_flush())
        await asyncio.sleep(0)

        release_first.set()
        await asyncio.gather(flush_1, flush_2)

        assert max_concurrent_saves == 1
        assert saved_snapshots == [{"step": 1}, {"step": 2}]
        assert store._dirty is False
        assert store._save_pending is False

    async def test_async_close_serializes_with_in_flight_flush_and_stops_future_writes(
        self,
    ) -> None:
        raw = _mock_store()
        first_entered = asyncio.Event()
        release_first = asyncio.Event()
        saved_snapshots: list[dict[str, Any]] = []

        async def _save(data: dict[str, Any]) -> None:
            saved_snapshots.append(dict(data))
            if len(saved_snapshots) == 1:
                first_entered.set()
                await release_first.wait()

        raw.async_save = AsyncMock(side_effect=_save)
        store = _SampleStore(raw)
        store.set_value("count", 1, debounce=False)

        flush_task = asyncio.create_task(store.async_flush())
        await asyncio.wait_for(first_entered.wait(), 5)
        store.set_value("count", 2, debounce=True)
        close_task = asyncio.create_task(store.async_close())
        await asyncio.sleep(0)

        release_first.set()
        await asyncio.gather(flush_task, close_task)

        assert saved_snapshots == [{"count": 1}, {"count": 2}]
        # Closing blocks subsequent writes and a repeated async_close is a no-op.
        store.set_value("count", 3, debounce=True)
        await store.async_close()
        assert len(saved_snapshots) == 2

    async def test_always_flush_store_async_close_is_idempotent(self) -> None:
        raw = _mock_store()
        store = _AlwaysFlushStore(raw)
        await store.async_close()
        await store.async_close()
        assert raw.async_save.await_count == 1

    async def test_failed_flush_restores_dirty_and_clears_pending_for_retry(self) -> None:
        raw = _mock_store()
        raw.async_save = AsyncMock(side_effect=[OSError("disk busy"), None])
        store = _SampleStore(raw)
        store.set_value("k", "v", debounce=True)
        assert store._save_pending is True

        with pytest.raises(OSError, match="disk busy"):
            await store.async_flush()
        assert store._dirty is True
        assert store._save_pending is False

        await store.async_flush()
        assert store._dirty is False
        assert raw.async_save.await_count == 2


class TestDebouncedStoreMigration:
    @staticmethod
    def _seed_v1_storage(
        hass_storage: dict[str, Any], entry_id: str, payload: dict[str, Any]
    ) -> None:
        key = f"{_SampleStore._STORAGE_KEY_PREFIX}_{entry_id}"
        hass_storage[key] = {
            "version": 1,
            "minor_version": 1,
            "key": key,
            "data": payload,
        }

    async def test_sync_and_async_migration_hooks_upgrade_persisted_data(
        self, hass: HomeAssistant, hass_storage: dict[str, Any]
    ) -> None:
        self._seed_v1_storage(hass_storage, "sync-mig", {"legacy": 42})
        self._seed_v1_storage(hass_storage, "async-mig", {"legacy": 99})
        self._seed_v1_storage(hass_storage, "class-mig", {"legacy": 7})

        def _sync_hook(old_major: int, old_minor: int, old_data: dict[str, Any]) -> dict[str, Any]:
            return {"upgraded": old_data["legacy"] * 2, "from": f"{old_major}.{old_minor}"}

        async def _async_hook(
            old_major: int, old_minor: int, old_data: dict[str, Any]
        ) -> dict[str, Any]:
            await asyncio.sleep(0)
            return {"upgraded": old_data["legacy"] + 1, "from": f"{old_major}.{old_minor}"}

        sync_store = await _SampleStoreV2.async_create(hass, "sync-mig", migration_hook=_sync_hook)
        assert sync_store.items == {"upgraded": 84, "from": "1.1"}

        async_store = await _SampleStoreV2.async_create(
            hass, "async-mig", migration_hook=_async_hook
        )
        assert async_store.items == {"upgraded": 100, "from": "1.1"}

        class_store = await _ClassHookStoreV2.async_create(hass, "class-mig")
        assert class_store.items == {"legacy": 7, "migrated_from": "1.1", "class_hook": True}

    async def test_missing_migration_hook_logs_and_recovers_cleanly(
        self,
        hass: HomeAssistant,
        hass_storage: dict[str, Any],
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        self._seed_v1_storage(hass_storage, "no-hook", {"legacy": 1})
        with caplog.at_level(logging.ERROR):
            store = await _SampleStoreV2.async_create(hass, "no-hook")
        assert store.items == {}
        assert "Could not load test debounced store" in caplog.text
