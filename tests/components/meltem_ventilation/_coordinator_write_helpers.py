"""Shared helpers for coordinator write and confirmation tests."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from datetime import datetime
from typing import Final
from unittest.mock import AsyncMock

from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import Event, HomeAssistant

from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
    WriteConfirmation,
)

from ._coordinator_test_helpers import (
    build_coordinator,
    read_ok,
)
from .common import (
    FakeCoordinatorClient,
)
from .common import (
    with_fresh_read_groups as _with_fresh_read_groups,
)

_WRITE_CONTROLLER_LOGGER: Final = "custom_components.meltem_ventilation.write_controller"


def _build_coordinator(
    hass: HomeAssistant, rooms: list[RoomConfig]
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient]:
    coordinator, client = build_coordinator(hass, rooms_list=rooms)

    async def _shutdown(_event: Event) -> None:
        await coordinator.async_shutdown()

    hass.bus.async_listen_once(EVENT_HOMEASSISTANT_STOP, _shutdown)
    return coordinator, client


def _cancelled() -> AsyncMock:
    return AsyncMock(side_effect=asyncio.CancelledError)


def _confirmation(
    coordinator: MeltemDataUpdateCoordinator, write_key: str, room_key: str = "unit_1"
) -> WriteConfirmation:
    confirmation = coordinator.write_confirmations.get(room_key, write_key)
    assert confirmation is not None
    return confirmation


def _fresh(state: RoomState) -> dict[str, RoomState]:
    return {"unit_1": _with_fresh_read_groups(state, "flow", "flow_control")}


def _control_settings_read_at(read_at: datetime) -> tuple[tuple[str, ReadHealth], ...]:
    return (("control_settings", read_ok(read_at)),)


def _control_level_state(family: str, minimum: int, maximum: int) -> RoomState:
    if family == "humidity":
        return RoomState(humidity_min_level=minimum, humidity_max_level=maximum)
    if family == "co2":
        return RoomState(co2_min_level=minimum, co2_max_level=maximum)
    raise AssertionError(f"Unexpected control family: {family}")


def _set_control_level(state: RoomState, setting_key: str, value: int) -> RoomState:
    if setting_key == "humidity_min_level":
        return replace(state, humidity_min_level=value)
    if setting_key == "humidity_max_level":
        return replace(state, humidity_max_level=value)
    if setting_key == "co2_min_level":
        return replace(state, co2_min_level=value)
    if setting_key == "co2_max_level":
        return replace(state, co2_max_level=value)
    raise AssertionError(f"Unexpected control setting: {setting_key}")


def _control_level_range(state: RoomState, family: str) -> tuple[int | None, int | None]:
    if family == "humidity":
        return state.humidity_min_level, state.humidity_max_level
    if family == "co2":
        return state.co2_min_level, state.co2_max_level
    raise AssertionError(f"Unexpected control family: {family}")
