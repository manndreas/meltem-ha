"""Tests for the per-gateway cross-ventilation favorites store."""

from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from custom_components.meltem_ventilation.cross_vent_favorites_store import (
    MAX_CROSS_VENT_FAVORITES,
    CrossVentFavorite,
    CrossVentFavoritesStore,
)


async def test_load_save_update_delete_and_reload_persistence(hass: HomeAssistant) -> None:
    """Favorites persist across reloads, update in place, and delete cleanly."""

    entry_id = "entry_cross_vent_1"
    store = await CrossVentFavoritesStore.async_create(hass, entry_id)
    assert store.favorites() == ()

    saved = await store.async_save_favorite(
        name="  Summer Flush  ",
        supply_rooms=["living", "living", "office"],
        extract_rooms=["bath"],
        flow=65,
        valid_room_keys={"living", "office", "bath"},
        now=datetime(2026, 6, 1, 12, 0, tzinfo=UTC),
    )
    assert isinstance(saved, CrossVentFavorite)
    assert saved.name == "Summer Flush"
    assert saved.supply_rooms == ("living", "office")
    assert saved.extract_rooms == ("bath",)
    assert saved.flow == 65
    assert saved.created_at == "2026-06-01T12:00:00+00:00"
    assert store.get(saved.id) == saved

    # Case-insensitive name match updates in place and keeps original ID and created_at.
    updated_by_name = await store.async_save_favorite(
        name="summer flush",
        supply_rooms=["office"],
        extract_rooms=["bath"],
        flow=80,
        valid_room_keys={"living", "office", "bath"},
    )
    assert updated_by_name.id == saved.id
    assert updated_by_name.created_at == saved.created_at
    assert updated_by_name.flow == 80
    assert len(store.favorites()) == 1

    # Explicit ID updates name and rooms in place.
    renamed = await store.async_save_favorite(
        name="Evening Cool",
        supply_rooms=["living"],
        extract_rooms=["bath"],
        flow=50,
        favorite_id=saved.id,
        valid_room_keys={"living", "office", "bath"},
    )
    assert renamed.id == saved.id
    assert renamed.name == "Evening Cool"
    assert renamed.to_dict() == {
        "id": saved.id,
        "name": "Evening Cool",
        "supply_rooms": ["living"],
        "extract_rooms": ["bath"],
        "flow": 50,
        "created_at": saved.created_at,
    }

    # Reload from disk and verify exact recovery.
    reloaded = await CrossVentFavoritesStore.async_create(hass, entry_id)
    assert reloaded.favorites() == (renamed,)

    # Deleting non-existent ID returns False; deleting existing ID persists removal.
    assert await reloaded.async_delete_favorite("missing_id") is False
    assert await reloaded.async_delete_favorite(saved.id) is True
    assert reloaded.favorites() == ()

    reloaded_empty = await CrossVentFavoritesStore.async_create(hass, entry_id)
    assert reloaded_empty.favorites() == ()

    await CrossVentFavoritesStore.async_remove(hass, entry_id)


async def test_validation_rules_and_max_favorites_cap() -> None:
    """Validation rejects bad names, overlapping/unknown rooms, invalid flows, and >10 items."""

    store = CrossVentFavoritesStore.in_memory()
    rooms = frozenset({"r1", "r2", "r3"})

    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="   ", supply_rooms=["r1"], extract_rooms=["r2"], flow=40, valid_room_keys=rooms
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="x" * 65,
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=40,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="Bad\nName",
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=40,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="Overlap",
            supply_rooms=["r1", "r2"],
            extract_rooms=["r2"],
            flow=40,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="Unknown",
            supply_rooms=["r9"],
            extract_rooms=["r2"],
            flow=40,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="EmptyExtract",
            supply_rooms=["r1"],
            extract_rooms=[],
            flow=40,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="BoolFlow",
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=True,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="ZeroFlow",
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=0,
            valid_room_keys=rooms,
        )
    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="BadId",
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=40,
            favorite_id="bad id with space",
            valid_room_keys=rooms,
        )

    for idx in range(MAX_CROSS_VENT_FAVORITES):
        await store.async_save_favorite(
            name=f"Preset {idx}",
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=30 + idx,
            valid_room_keys=rooms,
        )
    assert len(store.favorites()) == MAX_CROSS_VENT_FAVORITES

    with pytest.raises(ServiceValidationError):
        await store.async_save_favorite(
            name="Overflow",
            supply_rooms=["r1"],
            extract_rooms=["r2"],
            flow=50,
            valid_room_keys=rooms,
        )


async def test_prune_unknown_rooms_corrupt_load_and_closed_guards() -> None:
    """Pruning drops deleted rooms, corrupt storage rows are skipped, and closed stores refuse writes."""

    corrupt_payload: dict[str, Any] = {
        "favorites": [
            "not-a-dict",
            {
                "id": "dup_1",
                "name": "Valid One",
                "supply_rooms": ["r1", "r2"],
                "extract_rooms": ["r3"],
                "flow": 55,
                "created_at": "2026-01-01T00:00:00Z",
            },
            {
                "id": "dup_1",
                "name": "Duplicate ID Ignored",
                "supply_rooms": ["r1"],
                "extract_rooms": ["r3"],
                "flow": 50,
            },
            {
                "id": "overlap_bad",
                "name": "Overlap Ignored",
                "supply_rooms": ["r1"],
                "extract_rooms": ["r1"],
                "flow": 50,
            },
            {
                "id": "keep_two",
                "name": "Drop When Emptied",
                "supply_rooms": ["r2"],
                "extract_rooms": ["r3"],
                "flow": 45,
                "created_at": "not-a-date",
            },
        ]
    }
    store = CrossVentFavoritesStore(None, corrupt_payload)
    assert [fav.id for fav in store.favorites()] == ["dup_1", "keep_two"]

    # Prune r2: dup_1 trims supply_rooms to ("r1",), keep_two loses its only supply room and is dropped.
    assert store.prune_unknown_rooms({"r1", "r3"}) is True
    assert len(store.favorites()) == 1
    assert store.favorites()[0].id == "dup_1"
    assert store.favorites()[0].supply_rooms == ("r1",)
    assert store.prune_unknown_rooms({"r1", "r3"}) is False

    store.close()
    assert store.prune_unknown_rooms({"r1"}) is False
    with pytest.raises(HomeAssistantError):
        await store.async_save_favorite(
            name="After Close", supply_rooms=["r1"], extract_rooms=["r3"], flow=40
        )
    with pytest.raises(HomeAssistantError):
        await store.async_delete_favorite("dup_1")
