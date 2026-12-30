"""Lovelace sidebar dashboard and static asset registration for Meltem Modbus."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final, override

from homeassistant.components import frontend
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL, add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA, MODE_YAML
from homeassistant.components.lovelace.dashboard import LovelaceConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.json import cached_json_fragment, json_fragment
from homeassistant.util.hass_dict import HassKey

from ..const import (
    CONF_SHOW_SIDEBAR_DASHBOARD,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
    DOMAIN,
)
from ..i18n import t
from .const import (
    DASHBOARD_ICON,
    DASHBOARD_URL_PATH,
    FRONTEND_CHUNKS_STATIC_URL,
    FRONTEND_STATIC_URL,
)
from .dashboard import build_dashboard_config
from .subscriptions import async_notify_frontend_update

if TYPE_CHECKING:
    from homeassistant.components.lovelace import LovelaceData

__all__ = [
    "MeltemLovelaceDashboard",
    "async_register_static_assets",
    "async_sync_sidebar_dashboard",
    "register_entity_registry_sync",
]

_LOGGER = logging.getLogger(__name__)
_FALLBACK_VERSION: Final = "0"

_FRONTEND_DIR = Path(__file__).resolve().parent
_MANIFEST_FILE = _FRONTEND_DIR.parent / "manifest.json"
_BUNDLE_DIR = _FRONTEND_DIR / "bundle"
_JS_FILE = _BUNDLE_DIR / "meltem-ventilation-strategy.js"
_CHUNKS_DIR = _BUNDLE_DIR / "chunks"
_ASSET_REG_LOCK_KEY: HassKey[asyncio.Lock] = HassKey(
    "meltem_ventilation_frontend_asset_registration_lock"
)
_STATIC_PATHS_REGISTERED_KEY: HassKey[bool] = HassKey(
    "meltem_ventilation_frontend_static_paths_registered"
)
_EXTRA_JS_REGISTERED_KEY: HassKey[bool] = HassKey("meltem_ventilation_frontend_extra_js_registered")
_ER_SYNC_FIELDS: Final[frozenset[str]] = frozenset({"disabled_by", "name", "entity_id"})
_DR_SYNC_FIELDS: Final[frozenset[str]] = frozenset({"name_by_user", "name", "area_id"})
_ACTIVE_ENTRY_STATES: Final[frozenset[ConfigEntryState]] = frozenset(
    {ConfigEntryState.LOADED, ConfigEntryState.SETUP_IN_PROGRESS}
)
# Delegate sidebar dashboard rendering to `ll-strategy-dashboard-meltem-ventilation` so every
# connected browser builds views in its own Home Assistant profile language (`hass.locale.language`).
_SIDEBAR_STRATEGY_CONFIG: Final[dict[str, Any]] = {
    "title": "Meltem",
    "strategy": {"type": f"custom:{DASHBOARD_URL_PATH}"},
}
_SIDEBAR_STRATEGY_JSON: Final[json_fragment] = cached_json_fragment(_SIDEBAR_STRATEGY_CONFIG)


@dataclass(frozen=True, slots=True)
class _BundleMetadata:
    """Filesystem probe results collected off the event loop for static asset setup."""

    version_token: str
    has_js_file: bool
    has_chunks_dir: bool


def _read_manifest_version(manifest_path: Path | None = None) -> str:
    """Read integration version from ``manifest.json`` inside an executor thread."""

    path = manifest_path if manifest_path is not None else _MANIFEST_FILE
    try:
        raw: object = json.loads(path.read_text(encoding="utf-8"))
    except OSError, ValueError:
        _LOGGER.warning("Failed reading integration manifest at %s", path)
        return _FALLBACK_VERSION
    if not isinstance(raw, dict):
        return _FALLBACK_VERSION
    version: object = raw.get("version")
    if not isinstance(version, str):
        return _FALLBACK_VERSION
    cleaned = version.strip()
    return cleaned or _FALLBACK_VERSION


def _read_bundle_metadata() -> _BundleMetadata:
    """Read cache-busting token (version + bundle hash) and asset presence in an executor."""

    version_token = _read_manifest_version()
    has_js_file = False
    if _JS_FILE.is_file():
        try:
            digest = hashlib.sha256(_JS_FILE.read_bytes()).hexdigest()[:8]
        except OSError:
            _LOGGER.warning(
                "Failed reading Meltem frontend bundle at %s; custom cards may not load",
                _JS_FILE,
                exc_info=True,
            )
        else:
            version_token = f"{version_token}-{digest}"
            has_js_file = True
    else:
        _LOGGER.warning(
            "Meltem frontend bundle %s is missing; custom cards may not load",
            _JS_FILE,
        )
    return _BundleMetadata(
        version_token=version_token,
        has_js_file=has_js_file,
        has_chunks_dir=_CHUNKS_DIR.is_dir(),
    )


class MeltemLovelaceDashboard(LovelaceConfig):
    """Auto-updating Python-backed Lovelace dashboard registered in the HA sidebar."""

    @property
    @override
    def mode(self) -> str:
        """Return Lovelace configuration mode."""

        # MODE_YAML makes HA treat the Python-backed dashboard as read-only in the UI.
        return MODE_YAML

    @override
    async def async_get_info(self) -> dict[str, Any]:
        """Return dashboard metadata summary."""

        config = build_dashboard_config(self.hass)
        return {"mode": self.mode, "views": len(config.get("views", []))}

    @override
    async def async_load(self, force: bool) -> dict[str, Any]:
        """Return the client-side Lovelace strategy envelope for per-user language rendering."""

        del force
        return {
            "title": _SIDEBAR_STRATEGY_CONFIG["title"],
            "strategy": dict(_SIDEBAR_STRATEGY_CONFIG["strategy"]),
        }

    @override
    async def async_json(self, force: bool) -> json_fragment:
        """Return JSON-serialized Lovelace strategy envelope fragment."""

        del force
        return _SIDEBAR_STRATEGY_JSON

    @callback
    def notify_updated(self) -> None:
        """Broadcast Lovelace update event so open browser tabs refresh immediately."""

        self._config_updated()


async def async_register_static_assets(hass: HomeAssistant) -> None:
    """Register static frontend bundle paths and the extra Lovelace JS module URL."""

    if hass.data.get(_STATIC_PATHS_REGISTERED_KEY) and hass.data.get(_EXTRA_JS_REGISTERED_KEY):
        return

    lock = hass.data.setdefault(_ASSET_REG_LOCK_KEY, asyncio.Lock())
    async with lock:
        need_static = not hass.data.get(_STATIC_PATHS_REGISTERED_KEY)
        need_extra_js = not hass.data.get(_EXTRA_JS_REGISTERED_KEY)
        http = getattr(hass, "http", None)
        static_http = (
            http
            if need_static and http is not None and hasattr(http, "async_register_static_paths")
            else None
        )
        can_register_extra_js = need_extra_js and hass.data.get(DATA_EXTRA_MODULE_URL) is not None
        if static_http is None and not can_register_extra_js:
            return

        metadata = await hass.async_add_executor_job(_read_bundle_metadata)

        if static_http is not None:
            # Entrypoint JS disables HTTP caching (cache-busted via ?v=); content-hashed chunks
            # under /chunks/ are immutable and safe to cache aggressively.
            static_paths: list[StaticPathConfig] = []
            if metadata.has_js_file:
                static_paths.append(
                    StaticPathConfig(
                        FRONTEND_STATIC_URL,
                        str(_JS_FILE),
                        cache_headers=False,
                    )
                )
            if metadata.has_chunks_dir:
                static_paths.append(
                    StaticPathConfig(
                        FRONTEND_CHUNKS_STATIC_URL,
                        str(_CHUNKS_DIR),
                        cache_headers=True,
                    )
                )
            if static_paths:
                await static_http.async_register_static_paths(static_paths)
                hass.data[_STATIC_PATHS_REGISTERED_KEY] = True

        if can_register_extra_js:
            add_extra_js_url(hass, f"{FRONTEND_STATIC_URL}?v={metadata.version_token}")
            hass.data[_EXTRA_JS_REGISTERED_KEY] = True


@callback
def _notify_dashboard_if_registered(hass: HomeAssistant) -> None:
    """Broadcast a Lovelace refresh when the sidebar dashboard is still owned by Meltem."""

    if hass.is_stopping:
        return
    lovelace_data = hass.data.get(LOVELACE_DATA)
    if lovelace_data is None:
        return
    current = lovelace_data.dashboards.get(DASHBOARD_URL_PATH)
    if isinstance(current, MeltemLovelaceDashboard):
        current.notify_updated()


def _is_meltem_device(device: dr.AnyDeviceEntry) -> bool:
    """Return whether ``device`` carries a Meltem domain identifier."""

    return any(dom == DOMAIN for dom, _ in device.identifiers)


def _matching_update_id(
    data: Mapping[str, Any],
    id_key: str,
    sync_fields: frozenset[str],
) -> str | None:
    """Return the updated registry item ID when ``data`` is a relevant update event."""

    if (
        data.get("action") != "update"
        or not isinstance(item_id := data.get(id_key), str)
        or not isinstance(changes := data.get("changes"), Mapping)
        or sync_fields.isdisjoint(changes)
    ):
        return None
    return item_id


def _entity_sync_entry_id(hass: HomeAssistant, data: Mapping[str, Any]) -> tuple[bool, str | None]:
    """Return ``(matched, config_entry_id)`` when an entity registry event warrants a refresh."""

    entity_id = _matching_update_id(data, "entity_id", _ER_SYNC_FIELDS)
    if entity_id is None:
        return False, None
    reg_entry = er.async_get(hass).async_get(entity_id)
    if reg_entry is None or reg_entry.platform != DOMAIN:
        return False, None
    return True, reg_entry.config_entry_id


def _device_sync_entry_id(hass: HomeAssistant, data: Mapping[str, Any]) -> tuple[bool, str | None]:
    """Return ``(matched, config_entry_id)`` when a device registry change warrants a refresh."""

    device_id = _matching_update_id(data, "device_id", _DR_SYNC_FIELDS)
    if device_id is None:
        return False, None
    device = dr.async_get(hass).async_get(device_id)
    if device is None or not _is_meltem_device(device):
        return False, None
    return True, device.config_entry_id


def _area_sync_entry_ids(hass: HomeAssistant, data: Mapping[str, Any]) -> set[str]:
    """Return matching config entry IDs when a referenced HA area is updated."""

    if data.get("action") != "update" or not isinstance(area_id := data.get("area_id"), str):
        return set()
    dev_reg = dr.async_get(hass)
    return {
        device.config_entry_id
        for device in dr.async_entries_for_area(dev_reg, area_id)
        if _is_meltem_device(device)
    }


def _attach_registry_listeners(
    hass: HomeAssistant,
    on_entity: Callable[[Event[er.EventEntityRegistryUpdatedData]], None],
    on_device: Callable[[Event[dr.EventDeviceRegistryUpdatedData]], None],
    on_area: Callable[[Event[ar.EventAreaRegistryUpdatedData]], None],
) -> list[CALLBACK_TYPE]:
    """Attach ER/DR/AR bus listeners atomically, rolling back prior listeners on error."""

    unsubs: list[CALLBACK_TYPE] = []
    try:
        unsubs.append(hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, on_entity))
        unsubs.append(hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, on_device))
        unsubs.append(hass.bus.async_listen(ar.EVENT_AREA_REGISTRY_UPDATED, on_area))
    except BaseException:
        while unsubs:
            unsubs.pop()()
        raise
    return unsubs


def register_entity_registry_sync(hass: HomeAssistant) -> CALLBACK_TYPE:
    """Refresh the sidebar dashboard when Meltem entities, devices, or areas change."""

    pending_handle: asyncio.Handle | None = None
    pending_entry_ids: set[str | None] = set()

    @callback
    def _flush_er_sync() -> None:
        nonlocal pending_handle
        pending_handle = None
        entry_ids = set(pending_entry_ids)
        pending_entry_ids.clear()
        if hass.is_stopping:
            return
        _notify_dashboard_if_registered(hass)
        scoped_entry = next(iter(entry_ids)) if len(entry_ids) == 1 else None
        async_notify_frontend_update(hass, entry_id=scoped_entry, topic="config")

    @callback
    def _schedule_sync(entry_id: str | None) -> None:
        nonlocal pending_handle
        pending_entry_ids.add(entry_id)
        if pending_handle is None:
            pending_handle = hass.loop.call_soon(_flush_er_sync)

    @callback
    def _on_entity_registry_updated(
        event: Event[er.EventEntityRegistryUpdatedData],
    ) -> None:
        matched, entry_id = _entity_sync_entry_id(hass, event.data)
        if matched:
            _schedule_sync(entry_id)

    @callback
    def _on_device_registry_updated(
        event: Event[dr.EventDeviceRegistryUpdatedData],
    ) -> None:
        matched, entry_id = _device_sync_entry_id(hass, event.data)
        if matched:
            _schedule_sync(entry_id)

    @callback
    def _on_area_registry_updated(
        event: Event[ar.EventAreaRegistryUpdatedData],
    ) -> None:
        for entry_id in _area_sync_entry_ids(hass, event.data):
            _schedule_sync(entry_id)

    unsubs = _attach_registry_listeners(
        hass,
        _on_entity_registry_updated,
        _on_device_registry_updated,
        _on_area_registry_updated,
    )

    @callback
    def _unsub() -> None:
        nonlocal pending_handle
        if pending_handle is not None:
            pending_handle.cancel()
            pending_handle = None
        pending_entry_ids.clear()
        while unsubs:
            unsubs.pop()()

    return _unsub


def _sidebar_candidate_entries(
    hass: HomeAssistant,
    *,
    unloading_entry_id: str | None,
    removing_entry_id: str | None,
) -> tuple[list[ConfigEntry[Any]], list[ConfigEntry[Any]]]:
    """Split eligible Meltem config entries into loaded and mid-reload candidates."""

    # Keep an enabled unloading entry while UNLOAD_IN_PROGRESS so reloads (such as rescanning
    # units) do not flicker or tear down the sidebar panel; removals and disables exclude it.
    loaded: list[ConfigEntry[Any]] = []
    reloading: list[ConfigEntry[Any]] = []
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.entry_id == removing_entry_id or entry.disabled_by is not None:
            continue
        if entry.state is ConfigEntryState.UNLOAD_IN_PROGRESS:
            reloading.append(entry)
        elif (
            entry.entry_id != unloading_entry_id
            and entry.state in _ACTIVE_ENTRY_STATES
            and getattr(entry, "runtime_data", None) is not None
        ):
            loaded.append(entry)
    return loaded, reloading


@callback
def _ensure_sidebar_dashboard(
    hass: HomeAssistant,
    lovelace_data: LovelaceData,
    *,
    has_loaded: bool,
    is_reloading: bool,
) -> None:
    """Register or refresh the Meltem sidebar dashboard without clobbering foreign owners."""

    existing = lovelace_data.dashboards.get(DASHBOARD_URL_PATH)
    # Never clobber a user-defined Lovelace dashboard or foreign panel at this URL path.
    if existing is not None and not isinstance(existing, MeltemLovelaceDashboard):
        return
    panel_exists = frontend.async_panel_exists(hass, DASHBOARD_URL_PATH)
    if existing is None and (panel_exists or not has_loaded):
        return

    sidebar_title = t(hass.config.language, "dashboard.sidebar_title")
    created = existing is None
    needs_panel_register = not panel_exists
    existing_config: dict[str, Any] | None = None
    if isinstance(existing, MeltemLovelaceDashboard):
        if existing.config is not None and existing.config.get("title") != sidebar_title:
            existing_config = existing.config
            needs_panel_register = True
    else:
        lovelace_data.dashboards[DASHBOARD_URL_PATH] = MeltemLovelaceDashboard(
            hass,
            DASHBOARD_URL_PATH,
            {
                "title": sidebar_title,
                "icon": DASHBOARD_ICON,
                "show_in_sidebar": True,
                "require_admin": False,
            },
        )

    if needs_panel_register:
        try:
            frontend.async_register_built_in_panel(
                hass,
                "lovelace",
                sidebar_title=sidebar_title,
                sidebar_icon=DASHBOARD_ICON,
                frontend_url_path=DASHBOARD_URL_PATH,
                config={"mode": MODE_YAML},
                require_admin=False,
                show_in_sidebar=True,
                update=panel_exists,
            )
        except BaseException:
            if created:
                lovelace_data.dashboards.pop(DASHBOARD_URL_PATH, None)
            raise

    if existing_config is not None:
        existing_config["title"] = sidebar_title

    # Suppress mid-unload broadcasts during config-entry reloads to prevent empty flashes.
    if not created and has_loaded and not is_reloading:
        # Defer until panel sync finishes; re-check in case teardown won the same turn.
        hass.loop.call_soon(_notify_dashboard_if_registered, hass)


@callback
def _remove_sidebar_dashboard(hass: HomeAssistant, lovelace_data: LovelaceData) -> None:
    """Remove the Meltem sidebar dashboard and panel when owned by this integration."""

    existing = lovelace_data.dashboards.get(DASHBOARD_URL_PATH)
    if isinstance(existing, MeltemLovelaceDashboard):
        lovelace_data.dashboards.pop(DASHBOARD_URL_PATH, None)
        if frontend.async_panel_exists(hass, DASHBOARD_URL_PATH):
            frontend.async_remove_panel(hass, DASHBOARD_URL_PATH)


async def async_sync_sidebar_dashboard(
    hass: HomeAssistant,
    *,
    unloading_entry_id: str | None = None,
    removing_entry_id: str | None = None,
) -> None:
    """Register, refresh, or remove the built-in Meltem sidebar dashboard."""

    lovelace_data = hass.data.get(LOVELACE_DATA)
    if lovelace_data is None:
        return

    loaded_candidates, reloading_candidates = _sidebar_candidate_entries(
        hass,
        unloading_entry_id=unloading_entry_id,
        removing_entry_id=removing_entry_id,
    )
    want_sidebar = any(
        bool(
            entry.options.get(
                CONF_SHOW_SIDEBAR_DASHBOARD,
                DEFAULT_SHOW_SIDEBAR_DASHBOARD,
            )
        )
        for entry in (*loaded_candidates, *reloading_candidates)
    )
    if want_sidebar:
        _ensure_sidebar_dashboard(
            hass,
            lovelace_data,
            has_loaded=bool(loaded_candidates),
            is_reloading=bool(reloading_candidates),
        )
        return

    _remove_sidebar_dashboard(hass, lovelace_data)
