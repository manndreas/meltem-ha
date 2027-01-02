"""Filter inspection reminders, lifecycle store observation, and acknowledgements."""

from __future__ import annotations

from typing import TYPE_CHECKING

from homeassistant.core import CALLBACK_TYPE, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from ..const import DOMAIN
from ..filter_maintenance import (
    FilterCheckConfig,
    is_filter_check_recommended,
    is_heating_season_hint_active,
)
from ..frontend.subscriptions import FRONTEND_TOPIC_FILTERS
from ..models import EMPTY_ROOM_STATE

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "async_acknowledge_filter_check",
    "async_add_filter_maintenance_listener",
    "filter_check_config",
    "filter_check_recommended",
    "filter_heating_season_hint",
    "notify_filter_maintenance_listeners",
    "observe_filter_maintenance",
    "on_filter_maintenance_store_changed",
    "refresh_filter_maintenance_options",
]


def filter_check_config(coordinator: MeltemDataUpdateCoordinator) -> FilterCheckConfig:
    """Return the parsed filter inspection reminder and heating-season hint settings."""
    return FilterCheckConfig.from_options(coordinator._entry.options)


def observe_filter_maintenance(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Feed freshly observed filter remaining days into the lifecycle store."""
    store = coordinator.filter_maintenance
    if store is None or not coordinator.last_update_success:
        return
    data = coordinator.safe_data
    for room in coordinator.rooms:
        if not coordinator.room_available(room.key) or not coordinator.read_group_available(
            room.key, "filter"
        ):
            continue
        state = data.get(room.key, EMPTY_ROOM_STATE)
        store.observe_days(room.key, state.days_until_filter_change)


@callback
def on_filter_maintenance_store_changed(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str | None,
) -> None:
    """Notify entity and frontend listeners after filter maintenance state changes."""
    from . import async_notify_frontend_update

    coordinator._notify_filter_maintenance_listeners()
    async_notify_frontend_update(
        coordinator.hass,
        entry_id=coordinator._entry_id,
        room_key=room_key,
        topic=FRONTEND_TOPIC_FILTERS,
    )


@callback
def notify_filter_maintenance_listeners(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Invoke all registered filter-maintenance listeners."""
    for update_callback in tuple(coordinator._filter_maintenance_listeners.values()):
        update_callback()


@callback
def async_add_filter_maintenance_listener(
    coordinator: MeltemDataUpdateCoordinator,
    update_callback: CALLBACK_TYPE,
) -> CALLBACK_TYPE:
    """Register a callback notified when filter lifecycle state or options change."""
    key = object()
    coordinator._filter_maintenance_listeners[key] = update_callback

    @callback
    def remove_listener() -> None:
        coordinator._filter_maintenance_listeners.pop(key, None)

    return remove_listener


@callback
def refresh_filter_maintenance_options(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Notify filter maintenance listeners after live option updates."""
    coordinator._notify_filter_maintenance_listeners()


def filter_check_recommended(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> bool | None:
    """Return whether an intermediate filter check is recommended for ``room_key``."""
    if (
        not coordinator.last_update_success
        or not coordinator.room_available(room_key)
        or not coordinator.read_group_available(room_key, "filter")
    ):
        return None
    state = coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE)
    cfg = coordinator.filter_check_config()
    days = state.days_until_filter_change
    ack = (
        coordinator.filter_maintenance.is_check_acknowledged(
            room_key,
            threshold_days=cfg.effective_threshold_days,
            current_days=days,
        )
        if coordinator.filter_maintenance is not None
        else False
    )
    return is_filter_check_recommended(
        days_until_filter_change=days,
        filter_change_due=state.filter_change_due,
        config=cfg,
        acknowledged=ack,
    )


def filter_heating_season_hint(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> bool:
    """Return whether the autumn pre-heating-season filter hint is active."""
    if (
        not coordinator.last_update_success
        or not coordinator.room_available(room_key)
        or not coordinator.read_group_available(room_key, "filter")
    ):
        return False
    state = coordinator.safe_data.get(room_key, EMPTY_ROOM_STATE)
    return is_heating_season_hint_active(
        days_until_filter_change=state.days_until_filter_change,
        filter_change_due=state.filter_change_due,
        config=coordinator.filter_check_config(),
        now=dt_util.now(),
    )


async def async_acknowledge_filter_check(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> str:
    """Acknowledge the current filter inspection reminder for ``room_key``."""
    if coordinator.room_config(room_key) is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_unit_device",
            translation_placeholders={"device": room_key},
        )
    if coordinator.filter_maintenance is None:
        raise HomeAssistantError("Filter maintenance store is unavailable")
    current_days: int | None = None
    if (
        coordinator.last_update_success
        and coordinator.room_available(room_key)
        and coordinator.read_group_available(room_key, "filter")
    ):
        current_days = coordinator.safe_data.get(
            room_key, EMPTY_ROOM_STATE
        ).days_until_filter_change
    return await coordinator.filter_maintenance.async_acknowledge_check(
        room_key,
        current_days=current_days,
        threshold_days=coordinator.filter_check_config().effective_threshold_days,
    )
