"""Shared assertion and overlay helpers for frontend widget tests."""

from __future__ import annotations

import math
from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager

from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator

from .common import clear_optimistic_levels, set_optimistic_levels


def _assert_positive_zero(value: float | None) -> None:
    """Assert ``value`` is canonical positive ``0.0`` (not ``-0.0`` or ``None``)."""

    assert value is not None
    assert value == 0.0
    assert math.copysign(1.0, value) > 0


def _by_key[T: Mapping[str, object]](items: Sequence[T], key: str) -> T:
    """Return the unique mapping in ``items`` whose ``key`` equals ``key``."""

    matches = [item for item in items if item["key"] == key]
    assert len(matches) == 1, f"Expected one item with key {key!r}, found {len(matches)}"
    return matches[0]


def _by_name[T: Mapping[str, object]](items: Sequence[T], name: str) -> T:
    """Return the unique mapping in ``items`` whose ``name`` equals ``name``."""

    matches = [item for item in items if item["name"] == name]
    assert len(matches) == 1, f"Expected one item with name {name!r}, found {len(matches)}"
    return matches[0]


@contextmanager
def _optimistic_levels(
    coordinator: MeltemDataUpdateCoordinator,
    levels_by_room: Mapping[str, tuple[int, int]],
) -> Iterator[None]:
    """Seed optimistic airflow overlays and guarantee timer teardown on exit."""

    for room_key, levels in levels_by_room.items():
        set_optimistic_levels(coordinator, room_key, levels)
    try:
        yield
    finally:
        for room_key in levels_by_room:
            clear_optimistic_levels(coordinator, room_key)
