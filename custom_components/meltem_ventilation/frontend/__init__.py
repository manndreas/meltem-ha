"""Built-in Lovelace dashboard strategy and frontend helpers for Meltem Modbus."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass, field
from typing import Any, Final

from homeassistant.config_entries import (
    SIGNAL_CONFIG_ENTRY_CHANGED,
    ConfigEntry,
    ConfigEntryChange,
    ConfigEntryState,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util.hass_dict import HassKey

from ..const import DOMAIN
from .dashboard import (
    build_dashboard_config,
    build_section_config,
    build_view_config,
)
from .panel import (
    MeltemLovelaceDashboard,
    async_register_static_assets,
    async_sync_sidebar_dashboard,
    register_entity_registry_sync,
)
from .subscriptions import async_notify_frontend_update
from .widgets import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_settings_response,
)
from .ws_api import register_ws_commands

__all__ = [
    "MeltemLovelaceDashboard",
    "async_notify_frontend_update",
    "async_setup_frontend",
    "async_sync_sidebar_dashboard",
    "build_climate_history_meta_response",
    "build_climate_matrix_response",
    "build_cross_ventilation_response",
    "build_dashboard_config",
    "build_filter_maintenance_response",
    "build_house_overview_response",
    "build_room_overview_response",
    "build_section_config",
    "build_system_health_response",
    "build_unit_settings_response",
    "build_view_config",
    "register_entity_registry_sync",
]


@dataclass(slots=True)
class _FrontendSetupState:
    """Per-Home Assistant instance frontend registration flags and setup lock."""

    lock: asyncio.Lock = field(default_factory=asyncio.Lock)
    ws_registered: bool = False
    lifecycle_listener_registered: bool = False
    entity_registry_sync_registered: bool = False


_SETUP_STATE_KEY: Final[HassKey[_FrontendSetupState]] = HassKey(
    "meltem_ventilation_frontend_setup_state"
)
_UNLOADED_SYNC_STATES: Final[frozenset[ConfigEntryState]] = frozenset(
    {
        ConfigEntryState.NOT_LOADED,
        ConfigEntryState.SETUP_ERROR,
        ConfigEntryState.SETUP_RETRY,
        ConfigEntryState.FAILED_UNLOAD,
        ConfigEntryState.MIGRATION_ERROR,
    }
)


def _setup_state(hass: HomeAssistant) -> _FrontendSetupState:
    """Return or initialize the per-instance frontend setup state."""

    state = hass.data.get(_SETUP_STATE_KEY)
    if state is None:
        state = _FrontendSetupState()
        hass.data[_SETUP_STATE_KEY] = state
    return state


@callback
def _register_lifecycle_listener(hass: HomeAssistant) -> None:
    """Sync the sidebar dashboard once a Meltem config entry settles into an unloaded state."""

    pending = False
    pending_entries: dict[str, ConfigEntry[Any]] = {}

    @callback
    def _flush_sidebar_sync() -> None:
        nonlocal pending
        pending = False
        entries = list(pending_entries.values())
        pending_entries.clear()
        if hass.is_stopping or not any(entry.state in _UNLOADED_SYNC_STATES for entry in entries):
            return
        hass.async_create_task(
            async_sync_sidebar_dashboard(hass),
            name="meltem_sync_sidebar_dashboard",
        )

    @callback
    def _on_config_entry_changed(change: ConfigEntryChange, entry: ConfigEntry[Any]) -> None:
        nonlocal pending
        if (
            hass.is_stopping
            or entry.domain != DOMAIN
            or change is not ConfigEntryChange.UPDATED
            or entry.state not in _UNLOADED_SYNC_STATES
        ):
            return
        # Defer by one loop tick so a reload (NOT_LOADED -> SETUP_IN_PROGRESS in the same
        # turn) does not tear down and flicker the sidebar panel mid-reload.
        pending_entries[entry.entry_id] = entry
        if not pending:
            pending = True
            hass.loop.call_soon(_flush_sidebar_sync)

    async_dispatcher_connect(hass, SIGNAL_CONFIG_ENTRY_CHANGED, _on_config_entry_changed)


async def async_setup_frontend(hass: HomeAssistant) -> None:
    """Register WebSocket commands, static frontend assets, and lifecycle hooks idempotently."""

    state = _setup_state(hass)
    async with state.lock:
        if not state.ws_registered:
            register_ws_commands(hass)
            state.ws_registered = True

        if not state.lifecycle_listener_registered:
            _register_lifecycle_listener(hass)
            state.lifecycle_listener_registered = True

        if not state.entity_registry_sync_registered:
            register_entity_registry_sync(hass)
            state.entity_registry_sync_registered = True

        await async_register_static_assets(hass)
