"""Lovelace sidebar dashboard and static asset registration for Meltem Modbus."""

from __future__ import annotations

import hashlib
import json
from collections.abc import Mapping
from pathlib import Path
from typing import Any, Final, override

from homeassistant.components import frontend
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL, add_extra_js_url
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA, MODE_YAML
from homeassistant.components.lovelace.dashboard import LovelaceConfig
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import Event, HomeAssistant, callback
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

_FRONTEND_DIR = Path(__file__).resolve().parent
_BUNDLE_DIR = _FRONTEND_DIR / "bundle"
_JS_FILE = _BUNDLE_DIR / "meltem-ventilation-strategy.js"
_CHUNKS_DIR = _BUNDLE_DIR / "chunks"
_STATIC_PATHS_REGISTERED_KEY: HassKey[bool] = HassKey(
    "meltem_ventilation_frontend_static_paths_registered"
)
_EXTRA_JS_REGISTERED_KEY: HassKey[bool] = HassKey("meltem_ventilation_frontend_extra_js_registered")
_ER_SYNC_FIELDS: Final[frozenset[str]] = frozenset({"disabled_by", "name", "entity_id"})
_DR_SYNC_FIELDS: Final[frozenset[str]] = frozenset({"name_by_user", "name", "area_id"})
# Delegate sidebar dashboard rendering to `ll-strategy-dashboard-meltem-ventilation` so every
# connected browser builds views in its own Home Assistant profile language (`hass.locale.language`).
_SIDEBAR_STRATEGY_CONFIG: Final[dict[str, Any]] = {
    "title": "Meltem",
    "strategy": {"type": f"custom:{DASHBOARD_URL_PATH}"},
}


def _read_manifest_version() -> str:
    """Read integration version from ``manifest.json`` inside an executor thread."""

    return str(
        json.loads((_FRONTEND_DIR.parent / "manifest.json").read_text(encoding="utf-8")).get(
            "version", "0"
        )
    )


def _read_bundle_metadata() -> tuple[str, bool]:
    """Read cache-busting token (version + bundle hash) and chunks presence in an executor."""

    manifest_version = _read_manifest_version()
    digest = ""
    if _JS_FILE.is_file():
        digest = hashlib.sha256(_JS_FILE.read_bytes()).hexdigest()[:8]
    token = f"{manifest_version}-{digest}" if digest else manifest_version
    return token, _CHUNKS_DIR.is_dir()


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
        return cached_json_fragment(_SIDEBAR_STRATEGY_CONFIG)

    @callback
    def notify_updated(self) -> None:
        """Broadcast Lovelace update event so open browser tabs refresh immediately."""

        self._config_updated()


async def async_register_static_assets(hass: HomeAssistant) -> None:
    """Register static frontend bundle paths and the extra Lovelace JS module URL."""

    need_static = not hass.data.get(_STATIC_PATHS_REGISTERED_KEY)
    need_extra_js = not hass.data.get(_EXTRA_JS_REGISTERED_KEY)
    if not need_static and not need_extra_js:
        return

    http = getattr(hass, "http", None)
    can_register_static = (
        need_static and http is not None and hasattr(http, "async_register_static_paths")
    )
    can_register_extra_js = need_extra_js and DATA_EXTRA_MODULE_URL in hass.data
    if not can_register_static and not can_register_extra_js:
        return

    version_token, has_chunks_dir = await hass.async_add_executor_job(_read_bundle_metadata)

    if can_register_static and http is not None:
        # Entrypoint JS disables HTTP caching (cache-busted via ?v=); content-hashed chunks
        # under /chunks/ are immutable and safe to cache aggressively.
        static_paths = [
            StaticPathConfig(
                FRONTEND_STATIC_URL,
                str(_JS_FILE),
                cache_headers=False,
            ),
        ]
        if has_chunks_dir:
            static_paths.append(
                StaticPathConfig(
                    FRONTEND_CHUNKS_STATIC_URL,
                    str(_CHUNKS_DIR),
                    cache_headers=True,
                )
            )
        await http.async_register_static_paths(static_paths)
        hass.data[_STATIC_PATHS_REGISTERED_KEY] = True

    if can_register_extra_js:
        add_extra_js_url(hass, f"{FRONTEND_STATIC_URL}?v={version_token}")
        hass.data[_EXTRA_JS_REGISTERED_KEY] = True


def _entity_sync_entry_id(hass: HomeAssistant, data: Mapping[str, Any]) -> tuple[bool, str | None]:
    """Return ``(matched, config_entry_id)`` when an entity registry event warrants a refresh."""

    changes = data.get("changes")
    entity_id = data.get("entity_id")
    if (
        data.get("action") != "update"
        or not isinstance(changes, dict)
        or not (set(changes) & _ER_SYNC_FIELDS)
        or not isinstance(entity_id, str)
    ):
        return False, None
    reg_entry = er.async_get(hass).async_get(entity_id)
    if reg_entry is None or reg_entry.platform != DOMAIN:
        return False, None
    return True, reg_entry.config_entry_id


def _device_sync_entry_id(hass: HomeAssistant, data: Mapping[str, Any]) -> tuple[bool, str | None]:
    """Return ``(matched, config_entry_id)`` when a device registry rename warrants a refresh."""

    changes = data.get("changes")
    device_id = data.get("device_id")
    if (
        data.get("action") != "update"
        or not isinstance(changes, dict)
        or not (set(changes) & _DR_SYNC_FIELDS)
        or not isinstance(device_id, str)
    ):
        return False, None
    device = dr.async_get(hass).async_get(device_id)
    if device is None or not any(dom == DOMAIN for dom, _ in device.identifiers):
        return False, None
    return True, device.config_entry_id


def _area_sync_entry_ids(hass: HomeAssistant, data: Mapping[str, Any]) -> set[str | None]:
    """Return matching config entry IDs when a referenced HA area is updated."""

    area_id = data.get("area_id")
    if data.get("action") != "update" or not isinstance(area_id, str):
        return set()
    dev_reg = dr.async_get(hass)
    return {
        device.config_entry_id
        for device in dr.async_entries_for_area(dev_reg, area_id)
        if any(dom == DOMAIN for dom, _ in device.identifiers)
    }


def register_entity_registry_sync(hass: HomeAssistant) -> None:
    """Refresh the sidebar dashboard when Meltem entities, devices, or areas change."""

    pending = False
    pending_entry_ids: set[str | None] = set()

    @callback
    def _flush_er_sync() -> None:
        nonlocal pending
        pending = False
        entry_ids = set(pending_entry_ids)
        pending_entry_ids.clear()
        lovelace_data = hass.data.get(LOVELACE_DATA)
        if lovelace_data is not None:
            current = lovelace_data.dashboards.get(DASHBOARD_URL_PATH)
            if isinstance(current, MeltemLovelaceDashboard):
                current.notify_updated()
        scoped_entry = next(iter(entry_ids)) if len(entry_ids) == 1 else None
        async_notify_frontend_update(hass, entry_id=scoped_entry, topic="config")

    @callback
    def _schedule_sync(entry_id: str | None) -> None:
        nonlocal pending
        pending_entry_ids.add(entry_id)
        if not pending:
            pending = True
            hass.loop.call_soon(_flush_er_sync)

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

    hass.bus.async_listen(er.EVENT_ENTITY_REGISTRY_UPDATED, _on_entity_registry_updated)
    hass.bus.async_listen(dr.EVENT_DEVICE_REGISTRY_UPDATED, _on_device_registry_updated)
    hass.bus.async_listen(ar.EVENT_AREA_REGISTRY_UPDATED, _on_area_registry_updated)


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
        if (
            entry.entry_id == unloading_entry_id
            and entry.state is ConfigEntryState.UNLOAD_IN_PROGRESS
        ):
            reloading.append(entry)
        elif (
            entry.entry_id != unloading_entry_id
            and getattr(entry, "runtime_data", None) is not None
        ):
            loaded.append(entry)
    return loaded, reloading


async def async_sync_sidebar_dashboard(
    hass: HomeAssistant,
    *,
    unloading_entry_id: str | None = None,
    removing_entry_id: str | None = None,
) -> None:
    """Register, refresh, or remove the built-in Meltem sidebar dashboard."""

    if LOVELACE_DATA not in hass.data:
        return

    lovelace_data = hass.data[LOVELACE_DATA]
    loaded_candidates, reloading_candidates = _sidebar_candidate_entries(
        hass,
        unloading_entry_id=unloading_entry_id,
        removing_entry_id=removing_entry_id,
    )
    candidate_entries = [*loaded_candidates, *reloading_candidates]
    want_sidebar = any(
        bool(
            entry.options.get(
                CONF_SHOW_SIDEBAR_DASHBOARD,
                DEFAULT_SHOW_SIDEBAR_DASHBOARD,
            )
        )
        for entry in candidate_entries
    )
    reloading_unloaded = bool(reloading_candidates)
    has_loaded_candidate = bool(loaded_candidates)

    existing = lovelace_data.dashboards.get(DASHBOARD_URL_PATH)
    if want_sidebar:
        # Never clobber a user-defined Lovelace dashboard or foreign panel at this URL path.
        if existing is not None and not isinstance(existing, MeltemLovelaceDashboard):
            return
        panel_exists = frontend.async_panel_exists(hass, DASHBOARD_URL_PATH)
        if existing is None and panel_exists:
            return
        sidebar_title = t(hass.config.language, "dashboard.sidebar_title")
        needs_panel_register = not panel_exists
        if isinstance(existing, MeltemLovelaceDashboard):
            if existing.config is not None and existing.config.get("title") != sidebar_title:
                existing.config["title"] = sidebar_title
                needs_panel_register = True
            # Suppress mid-unload broadcasts during config-entry reloads to prevent empty flashes.
            if has_loaded_candidate and not reloading_unloaded:

                @callback
                def _notify_if_still_registered() -> None:
                    current = lovelace_data.dashboards.get(DASHBOARD_URL_PATH)
                    if isinstance(current, MeltemLovelaceDashboard):
                        current.notify_updated()

                # Defer until panel sync finishes; re-check in case teardown won the same turn.
                hass.loop.call_soon(_notify_if_still_registered)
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
            needs_panel_register = True
        if needs_panel_register:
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
        return

    if isinstance(existing, MeltemLovelaceDashboard):
        lovelace_data.dashboards.pop(DASHBOARD_URL_PATH, None)
        if frontend.async_panel_exists(hass, DASHBOARD_URL_PATH):
            frontend.async_remove_panel(hass, DASHBOARD_URL_PATH)
