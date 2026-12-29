"""Tests for frontend i18n, static asset registration, sidebar panel, and entity-registry sync."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections.abc import Awaitable, Callable, Iterator, Sequence
from contextlib import contextmanager
from dataclasses import dataclass, field
from pathlib import Path
from types import MappingProxyType, SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock, MagicMock, patch

import orjson
import pytest
from homeassistant.components import frontend as ha_frontend
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL, UrlManager
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA, MODE_YAML
from homeassistant.config_entries import (
    SIGNAL_CONFIG_ENTRY_CHANGED,
    ConfigEntryChange,
    ConfigEntryDisabler,
    ConfigEntryState,
)
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CALLBACK_TYPE, CoreState, EventBus, HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import DATA_DISPATCHER, async_dispatcher_send
from homeassistant.util.event_type import EventType
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import frontend as meltem_frontend
from custom_components.meltem_ventilation import i18n
from custom_components.meltem_ventilation.const import CONF_SHOW_SIDEBAR_DASHBOARD, DOMAIN
from custom_components.meltem_ventilation.frontend import (
    MeltemLovelaceDashboard,
    async_setup_frontend,
    async_sync_sidebar_dashboard,
    register_entity_registry_sync,
)
from custom_components.meltem_ventilation.frontend import panel as frontend_panel
from custom_components.meltem_ventilation.frontend.const import (
    DASHBOARD_ICON,
    DASHBOARD_URL_PATH,
    FRONTEND_CHUNKS_STATIC_URL,
    FRONTEND_STATIC_URL,
)
from custom_components.meltem_ventilation.frontend.panel import (
    _read_manifest_version,
    async_register_static_assets,
)
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState

from ._frontend_helpers import attach_loaded_entry


@dataclass(slots=True)
class _FakeLovelaceData:
    """Minimal Lovelace runtime store exposing the ``dashboards`` registry."""

    dashboards: dict[str, object] = field(default_factory=dict)


@dataclass(slots=True)
class _ExtraModuleUrls:
    """Real Home Assistant ``UrlManager`` paired with its recorded add events."""

    manager: UrlManager
    added: list[str]


@dataclass(slots=True)
class _FakeSidebarPanels:
    """In-memory stand-in for Home Assistant's built-in sidebar panel registry."""

    panels: set[str]
    register_panel: MagicMock
    remove_panel: MagicMock


def _install_lovelace_data(
    hass: HomeAssistant,
    dashboards: dict[str, object] | None = None,
) -> _FakeLovelaceData:
    """Attach a minimal Lovelace dashboard store to ``hass.data``."""

    lovelace_data = _FakeLovelaceData(dashboards=dict(dashboards) if dashboards is not None else {})
    cast(dict[object, object], hass.data)[LOVELACE_DATA] = lovelace_data
    return lovelace_data


def _enable_extra_module_urls(hass: HomeAssistant) -> _ExtraModuleUrls:
    """Attach a real Home Assistant ``UrlManager`` for extra frontend module URLs."""

    added: list[str] = []

    def _on_change(action: str, url: str) -> None:
        if action == "added":
            added.append(url)

    manager = UrlManager(_on_change, [])
    hass.data[DATA_EXTRA_MODULE_URL] = manager
    return _ExtraModuleUrls(manager=manager, added=added)


def _stub_http(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    *,
    side_effect: Callable[[Sequence[StaticPathConfig]], Awaitable[None]] | None = None,
) -> AsyncMock:
    """Attach a stub HTTP component restored automatically on teardown."""

    register_static_paths = AsyncMock(side_effect=side_effect)
    monkeypatch.setattr(
        hass,
        "http",
        SimpleNamespace(async_register_static_paths=register_static_paths),
    )
    return register_static_paths


@contextmanager
def _fake_sidebar_panels() -> Iterator[_FakeSidebarPanels]:
    """Patch HA frontend panel helpers with an isolated in-memory panel set."""

    panels: set[str] = set()

    def _register_panel(*_args: object, **kwargs: object) -> None:
        panels.add(str(kwargs["frontend_url_path"]))

    def _remove_panel(_hass: HomeAssistant, url_path: str) -> None:
        panels.discard(url_path)

    with (
        patch.object(
            ha_frontend,
            "async_panel_exists",
            side_effect=lambda _hass, path: path in panels,
        ),
        patch.object(
            ha_frontend,
            "async_register_built_in_panel",
            side_effect=_register_panel,
        ) as register_panel,
        patch.object(
            ha_frontend,
            "async_remove_panel",
            side_effect=_remove_panel,
        ) as remove_panel,
    ):
        yield _FakeSidebarPanels(
            panels=panels,
            register_panel=register_panel,
            remove_panel=remove_panel,
        )


def _assert_sidebar_panel_registered(
    register_panel: MagicMock,
    hass: HomeAssistant,
    *,
    title: str = "Meltem",
    update: bool = False,
) -> None:
    """Assert that the Meltem sidebar Lovelace panel was registered with expected options."""

    register_panel.assert_called_once_with(
        hass,
        "lovelace",
        sidebar_title=title,
        sidebar_icon=DASHBOARD_ICON,
        frontend_url_path=DASHBOARD_URL_PATH,
        config={"mode": MODE_YAML},
        require_admin=False,
        show_in_sidebar=True,
        update=update,
    )


@contextmanager
def _hass_stopping(hass: HomeAssistant) -> Iterator[None]:
    """Temporarily switch ``hass`` into ``CoreState.stopping`` and restore prior state."""

    previous_state = hass.state
    hass.set_state(CoreState.stopping)
    try:
        yield
    finally:
        hass.set_state(previous_state)


async def _drain_registry_sync(hass: HomeAssistant) -> None:
    """Flush pending HA bus events and one-tick deferred ``loop.call_soon`` callbacks."""

    await hass.async_block_till_done()
    await asyncio.sleep(0)


def _dispatcher_listener_count(hass: HomeAssistant, signal: object) -> int:
    """Return active HA dispatcher listener count for ``signal``."""

    dispatchers = hass.data.get(DATA_DISPATCHER)
    if not isinstance(dispatchers, dict):
        return 0
    listeners = dispatchers.get(signal)
    return len(listeners) if isinstance(listeners, dict) else 0


def _bus_listener_count(hass: HomeAssistant, event_type: EventType[Any] | str) -> int:
    """Return active HA event bus listener count for ``event_type``."""

    return hass.bus.async_listeners().get(event_type, 0)


class TestI18n:
    def test_locale_loading_and_normalization(self) -> None:
        assert i18n.available_locales() == ("en", "de")
        assert i18n.normalize_language(None) == "en"
        assert i18n.normalize_language("") == "en"
        assert i18n.normalize_language("   ") == "en"
        assert i18n.normalize_language("en") == "en"
        assert i18n.normalize_language("de") == "de"
        assert i18n.normalize_language("DE") == "de"
        assert i18n.normalize_language(" de_CH ") == "de"
        assert i18n.normalize_language("de-AT") == "de"
        assert i18n.normalize_language("de-Latn-DE") == "de"
        assert i18n.normalize_language("en-US") == "en"
        assert i18n.normalize_language("fr-FR") == "en"
        assert i18n.t("de", "dashboard.view_overview") == "Übersicht"
        assert i18n.t("en", "alerts.unit_error_title", unit="Living") == "Living: Device error"
        assert i18n.t("en", "alerts.unit_error_title", unit="{braces}") == "{braces}: Device error"
        assert i18n.t("de", "house_card.title") == "Gesamtlüftung"
        assert i18n.t("en", "common_ui.mode_manual") == "Manual"
        assert i18n.format_percent("en", 60) == "60%"
        assert i18n.format_percent("de", 60) == "60\u00a0%"
        assert i18n.format_percent("de-AT", 42) == "42\u00a0%"
        assert i18n.format_percent("fr", 15) == "15%"

        # Runtime catalogs are deep-frozen and omit JS-only card sections.
        assert isinstance(i18n._CATALOGS, MappingProxyType)
        assert isinstance(i18n._CATALOGS["en"], MappingProxyType)
        assert isinstance(i18n._CATALOGS["en"]["dashboard"], MappingProxyType)
        with pytest.raises(TypeError):
            cast(dict[str, object], i18n._CATALOGS)["fr"] = {}
        with pytest.raises(TypeError):
            cast(dict[str, object], i18n._CATALOGS["en"]["dashboard"])["title"] = "Mutated"

        raw_en = json.loads((i18n._LOCALE_DIR / "en.json").read_text(encoding="utf-8"))
        assert i18n._JS_ONLY_CARD_SECTIONS <= set(raw_en)
        for js_section in i18n._JS_ONLY_CARD_SECTIONS:
            assert js_section not in i18n._CATALOGS["en"]
            assert js_section not in i18n._CATALOGS["de"]
        assert i18n._freeze_value(["a", {"b": 1}]) == ("a", MappingProxyType({"b": 1}))

        for missing_key in (
            "",
            "does.not.exist",
            "dashboard",
            "dashboard.title.extra",
            "room_card.power_off",
        ):
            with pytest.raises(KeyError):
                i18n.t("en", missing_key)
        with pytest.raises(KeyError):
            i18n.t("de", "does.not.exist")

    def test_catalog_loading_bcp47_subtags_and_default_fallback(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        (tmp_path / "en.json").write_text(
            json.dumps(
                {
                    "dashboard": {"title": "English", "only_en": "Fallback"},
                    "room_card": {"power_off": "Filtered out"},
                    "items": ["a", {"k": "v"}],
                }
            ),
            encoding="utf-8",
        )
        (tmp_path / "de.json").write_text(
            json.dumps(
                {
                    "dashboard": {"title": "Deutsch", "only_en": None},
                }
            ),
            encoding="utf-8",
        )
        (tmp_path / "zh_Hans.json").write_text(
            json.dumps({"dashboard": {"title": "简体中文"}}),
            encoding="utf-8",
        )
        (tmp_path / "invalid.json").write_text(json.dumps(["not", "a", "dict"]), encoding="utf-8")

        loaded = i18n._load_catalogs(tmp_path)
        assert set(loaded) == {"en", "de", "zh-hans"}
        assert "room_card" not in loaded["en"]
        assert loaded["en"]["items"] == ("a", MappingProxyType({"k": "v"}))

        monkeypatch.setattr(i18n, "_CATALOGS", loaded)
        assert i18n.normalize_language("zh-Hans-CN") == "zh-hans"
        assert i18n.normalize_language("zh_Hans") == "zh-hans"
        assert i18n.t("zh-Hans-CN", "dashboard.title") == "简体中文"
        # Missing key or non-string leaf in non-default locale falls back to DEFAULT_LOCALE.
        assert i18n.t("zh-Hans", "dashboard.only_en") == "Fallback"
        assert i18n.t("de", "dashboard.only_en") == "Fallback"
        with pytest.raises(KeyError):
            i18n.t("de", "dashboard.missing_everywhere")


class TestFrontendInit:
    def test_public_exports_are_sorted_and_resolvable(self) -> None:
        exports = meltem_frontend.__all__
        assert exports == sorted(exports)
        assert len(exports) == len(set(exports))
        for name in exports:
            assert hasattr(meltem_frontend, name)

    async def test_concurrent_setup_serializes_registration_and_static_assets(
        self, hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        started = asyncio.Event()
        release = asyncio.Event()
        register_calls = 0

        async def _slow_register_static_paths(_paths: Sequence[StaticPathConfig]) -> None:
            nonlocal register_calls
            register_calls += 1
            started.set()
            await release.wait()

        _stub_http(hass, monkeypatch, side_effect=_slow_register_static_paths)
        extra_urls = _enable_extra_module_urls(hass)
        chunks_dir = tmp_path / "chunks"
        chunks_dir.mkdir()

        with (
            patch.object(
                meltem_frontend,
                "register_ws_commands",
                wraps=register_ws_commands,
            ) as reg_ws,
            patch.object(
                meltem_frontend,
                "register_entity_registry_sync",
                wraps=register_entity_registry_sync,
            ) as reg_er,
            patch.object(frontend_panel, "_CHUNKS_DIR", chunks_dir),
        ):
            first = asyncio.create_task(async_setup_frontend(hass))
            second: asyncio.Task[None] | None = None
            try:
                await started.wait()
                second = asyncio.create_task(async_setup_frontend(hass))
                await asyncio.sleep(0)
                assert not second.done()
            finally:
                release.set()
                tasks = [first] if second is None else [first, second]
                await asyncio.gather(*tasks)
            await async_setup_frontend(hass)

        assert register_calls == 1
        reg_ws.assert_called_once_with(hass)
        reg_er.assert_called_once_with(hass)
        assert len(extra_urls.added) == 1
        assert extra_urls.added[0].startswith(
            f"{FRONTEND_STATIC_URL}?v={_read_manifest_version()}-"
        )

    async def test_partial_setup_failure_retries_only_unfinished_steps(
        self, hass: HomeAssistant
    ) -> None:
        # Failure in the first step leaves nothing marked registered.
        with (
            patch.object(
                meltem_frontend,
                "register_ws_commands",
                side_effect=[RuntimeError("ws failed"), None],
            ) as reg_ws,
            patch.object(
                meltem_frontend,
                "_register_lifecycle_listener",
                side_effect=[RuntimeError("lifecycle failed"), MagicMock()],
            ) as reg_lifecycle,
            patch.object(
                meltem_frontend,
                "register_entity_registry_sync",
                side_effect=[RuntimeError("er failed"), MagicMock()],
            ) as reg_er,
            patch.object(
                meltem_frontend,
                "async_register_static_assets",
                new=AsyncMock(
                    side_effect=[OSError("static failed"), asyncio.CancelledError(), None]
                ),
            ) as reg_static,
        ):
            with pytest.raises(RuntimeError, match="ws failed"):
                await async_setup_frontend(hass)
            reg_lifecycle.assert_not_called()
            reg_er.assert_not_called()
            reg_static.assert_not_awaited()

            # Second attempt registers WS once, then fails on lifecycle listener.
            with pytest.raises(RuntimeError, match="lifecycle failed"):
                await async_setup_frontend(hass)
            assert reg_ws.call_count == 2
            assert reg_lifecycle.call_count == 1
            reg_er.assert_not_called()
            reg_static.assert_not_awaited()

            # Third attempt skips WS, finishes lifecycle, then fails on ER sync.
            with pytest.raises(RuntimeError, match="er failed"):
                await async_setup_frontend(hass)
            assert reg_ws.call_count == 2
            assert reg_lifecycle.call_count == 2
            assert reg_er.call_count == 1
            reg_static.assert_not_awaited()

            # Fourth attempt finishes ER sync, then fails on static assets.
            with pytest.raises(OSError, match="static failed"):
                await async_setup_frontend(hass)
            assert reg_ws.call_count == 2
            assert reg_lifecycle.call_count == 2
            assert reg_er.call_count == 2
            assert reg_static.await_count == 1

            # Cancellation during static asset registration releases the lock for a later retry.
            with pytest.raises(asyncio.CancelledError):
                await async_setup_frontend(hass)
            assert reg_static.await_count == 2

            # Final retry only invokes static asset registration and completes cleanly.
            await async_setup_frontend(hass)
            assert reg_ws.call_count == 2
            assert reg_lifecycle.call_count == 2
            assert reg_er.call_count == 2
            assert reg_static.await_count == 3

    async def test_lifecycle_listener_filters_events_and_coalesces_unloaded_states(
        self, hass: HomeAssistant
    ) -> None:
        await async_setup_frontend(hass)
        foreign_entry = MockConfigEntry(domain="other_domain", entry_id="foreign-1")
        meltem_a = MockConfigEntry(domain=DOMAIN, entry_id="meltem-a")
        meltem_b = MockConfigEntry(domain=DOMAIN, entry_id="meltem-b")

        with patch.object(
            meltem_frontend,
            "async_sync_sidebar_dashboard",
            new=AsyncMock(),
        ) as sync_sidebar:
            # Foreign domain, non-UPDATED changes, and active/in-progress states are ignored.
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, foreign_entry
            )
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.ADDED, meltem_a
            )
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.REMOVED, meltem_a
            )
            for active_state in (
                ConfigEntryState.LOADED,
                ConfigEntryState.SETUP_IN_PROGRESS,
                ConfigEntryState.UNLOAD_IN_PROGRESS,
            ):
                meltem_a.mock_state(hass, active_state)
                async_dispatcher_send(
                    hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, meltem_a
                )
            await hass.async_block_till_done()
            sync_sidebar.assert_not_awaited()

            # Signals arriving while Home Assistant is stopping are ignored.
            meltem_a.mock_state(hass, ConfigEntryState.NOT_LOADED)
            with _hass_stopping(hass):
                async_dispatcher_send(
                    hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, meltem_a
                )
                await asyncio.sleep(0)
            sync_sidebar.assert_not_awaited()

            # Every terminal/unloaded entry state schedules a sidebar sync.
            for unloaded_state in (
                ConfigEntryState.NOT_LOADED,
                ConfigEntryState.SETUP_ERROR,
                ConfigEntryState.SETUP_RETRY,
                ConfigEntryState.FAILED_UNLOAD,
                ConfigEntryState.MIGRATION_ERROR,
            ):
                meltem_a.mock_state(hass, unloaded_state)
                async_dispatcher_send(
                    hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, meltem_a
                )
                await hass.async_block_till_done()
                sync_sidebar.assert_awaited_once_with(hass)
                sync_sidebar.reset_mock()

            # Multiple unloaded updates within one loop turn coalesce into a single sync.
            meltem_a.mock_state(hass, ConfigEntryState.NOT_LOADED)
            meltem_b.mock_state(hass, ConfigEntryState.SETUP_ERROR)
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, meltem_a
            )
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, meltem_b
            )
            await hass.async_block_till_done()
            sync_sidebar.assert_awaited_once_with(hass)

    async def test_lifecycle_listener_skips_reload_transition_and_stopping_before_flush(
        self, hass: HomeAssistant
    ) -> None:
        await async_setup_frontend(hass)
        reloading = MockConfigEntry(domain=DOMAIN, entry_id="meltem-reload")
        unloaded = MockConfigEntry(domain=DOMAIN, entry_id="meltem-unloaded")

        with patch.object(
            meltem_frontend,
            "async_sync_sidebar_dashboard",
            new=AsyncMock(),
        ) as sync_sidebar:
            # Reloads transition NOT_LOADED -> SETUP_IN_PROGRESS within the same loop turn;
            # the deferred flush must not tear down the sidebar panel mid-reload.
            reloading.mock_state(hass, ConfigEntryState.NOT_LOADED)
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, reloading
            )
            reloading.mock_state(hass, ConfigEntryState.SETUP_IN_PROGRESS)
            await hass.async_block_till_done()
            sync_sidebar.assert_not_awaited()

            # If Home Assistant starts stopping before the deferred flush runs, skip sync.
            unloaded.mock_state(hass, ConfigEntryState.NOT_LOADED)
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, unloaded
            )
            with _hass_stopping(hass):
                await asyncio.sleep(0)
            sync_sidebar.assert_not_awaited()

            # Mixed turn: one entry reloads while another stays unloaded -> sync still runs once.
            reloading.mock_state(hass, ConfigEntryState.NOT_LOADED)
            unloaded.mock_state(hass, ConfigEntryState.NOT_LOADED)
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, reloading
            )
            async_dispatcher_send(
                hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, unloaded
            )
            reloading.mock_state(hass, ConfigEntryState.SETUP_IN_PROGRESS)
            await hass.async_block_till_done()
            sync_sidebar.assert_awaited_once_with(hass)

    async def test_stop_teardown_detaches_all_listeners_cancels_handles_and_resets_state(
        self, hass: HomeAssistant
    ) -> None:
        lovelace_data = _install_lovelace_data(hass)
        dash = MeltemLovelaceDashboard(hass, DASHBOARD_URL_PATH, {"title": "Meltem"})
        lovelace_data.dashboards[DASHBOARD_URL_PATH] = dash

        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, _coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})
        ent_reg = er.async_get(hass)
        meltem_ent = ent_reg.async_get_entity_id(
            "fan", DOMAIN, room_entity_unique_id(entry.entry_id, room.key, "supply_level")
        )
        assert meltem_ent is not None
        dev_reg = dr.async_get(hass)
        meltem_dev = dev_reg.async_get_device_by_identifier(
            room_identifier(room.key), entry.entry_id
        )
        assert meltem_dev is not None
        area_reg = ar.async_get(hass)
        living_area = area_reg.async_create("Living")
        dev_reg.async_update_device(meltem_dev.id, area_id=living_area.id)
        await _drain_registry_sync(hass)

        stop_before = _bus_listener_count(hass, EVENT_HOMEASSISTANT_STOP)
        er_before = _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED))
        dr_before = _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED))
        ar_before = _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED))
        disp_before = _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED)

        with patch.object(
            meltem_frontend, "register_ws_commands", wraps=register_ws_commands
        ) as reg_ws:
            await async_setup_frontend(hass)
            await async_setup_frontend(hass)

            state = meltem_frontend._setup_state(hass)
            original_lock = state.lock
            assert state.ws_registered is True
            assert state.lifecycle_unsub is not None
            assert state.entity_registry_unsub is not None
            assert state.stop_unsub is not None
            assert _bus_listener_count(hass, EVENT_HOMEASSISTANT_STOP) == stop_before + 1
            assert _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED)) == er_before + 1
            assert _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED)) == dr_before + 1
            assert _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED)) == ar_before + 1
            assert _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED) == disp_before + 1

            unloaded = MockConfigEntry(domain=DOMAIN, entry_id="stop-unloaded")
            unloaded.mock_state(hass, ConfigEntryState.NOT_LOADED)

            with (
                patch.object(
                    meltem_frontend, "async_sync_sidebar_dashboard", new=AsyncMock()
                ) as sync_sidebar,
                patch.object(dash, "notify_updated") as notify_dash,
                patch.object(frontend_panel, "async_notify_frontend_update") as notify_fe,
            ):
                # Arm BOTH deferred call_soon handles synchronously, then fire HA stop.
                async_dispatcher_send(
                    hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, unloaded
                )
                hass.bus.async_fire(
                    str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                    {"action": "update", "entity_id": meltem_ent, "changes": {"name": "Pending"}},
                )
                hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
                await _drain_registry_sync(hass)

                sync_sidebar.assert_not_awaited()
                notify_dash.assert_not_called()
                notify_fe.assert_not_called()

                # All 4 listeners + stop listener are removed and setup state is reset cleanly.
                assert _bus_listener_count(hass, EVENT_HOMEASSISTANT_STOP) == 0
                assert _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED)) == er_before
                assert _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED)) == dr_before
                assert _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED)) == ar_before
                assert _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED) == disp_before
                assert state.lifecycle_unsub is None
                assert state.entity_registry_unsub is None
                assert state.stop_unsub is None
                assert state.ws_registered is True
                assert state.lock is original_lock

                # Events fired after stop do not trigger any callbacks.
                async_dispatcher_send(
                    hass, SIGNAL_CONFIG_ENTRY_CHANGED, ConfigEntryChange.UPDATED, unloaded
                )
                hass.bus.async_fire(
                    str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                    {"action": "update", "entity_id": meltem_ent, "changes": {"name": "After"}},
                )
                hass.bus.async_fire(
                    str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                    {
                        "action": "update",
                        "device_id": meltem_dev.id,
                        "changes": {"name_by_user": "After"},
                    },
                )
                hass.bus.async_fire(
                    str(ar.EVENT_AREA_REGISTRY_UPDATED),
                    {"action": "update", "area_id": living_area.id},
                )
                await _drain_registry_sync(hass)
                sync_sidebar.assert_not_awaited()
                notify_dash.assert_not_called()
                notify_fe.assert_not_called()

            # Re-running setup while running re-attaches listeners without re-registering WS.
            await async_setup_frontend(hass)
            reg_ws.assert_called_once_with(hass)
            assert state.lifecycle_unsub is not None
            assert state.entity_registry_unsub is not None
            assert state.stop_unsub is not None
            assert _bus_listener_count(hass, EVENT_HOMEASSISTANT_STOP) == 1
            assert _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED)) == er_before + 1
            assert _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED)) == dr_before + 1
            assert _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED)) == ar_before + 1
            assert _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED) == disp_before + 1

            hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
            await _drain_registry_sync(hass)
            assert _bus_listener_count(hass, EVENT_HOMEASSISTANT_STOP) == 0

    async def test_setup_frontend_skips_when_stopping_and_rolls_back_bind_failures(
        self, hass: HomeAssistant
    ) -> None:
        # 1) Already stopping -> setup exits without registering anything.
        with (
            _hass_stopping(hass),
            patch.object(meltem_frontend, "register_ws_commands") as reg_ws,
            patch.object(meltem_frontend, "_register_lifecycle_listener") as reg_lifecycle,
            patch.object(meltem_frontend, "register_entity_registry_sync") as reg_er,
            patch.object(
                meltem_frontend, "async_register_static_assets", new=AsyncMock()
            ) as reg_static,
        ):
            await async_setup_frontend(hass)

        reg_ws.assert_not_called()
        reg_lifecycle.assert_not_called()
        reg_er.assert_not_called()
        reg_static.assert_not_awaited()

        # 2) Failing to bind the HA stop listener rolls back the newly created lifecycle unsub.
        lifecycle_unsub = MagicMock()
        with (
            patch.object(
                meltem_frontend, "_register_lifecycle_listener", return_value=lifecycle_unsub
            ),
            patch.object(
                EventBus, "async_listen_once", side_effect=RuntimeError("stop bind failed")
            ),
            pytest.raises(RuntimeError, match="stop bind failed"),
        ):
            await async_setup_frontend(hass)

        lifecycle_unsub.assert_called_once_with()
        state = meltem_frontend._setup_state(hass)
        assert state.lifecycle_unsub is None
        assert state.stop_unsub is None

        # 3) Partial failure after lifecycle attaches still tears down lifecycle on HA stop.
        partial_lifecycle_unsub = MagicMock()
        with (
            patch.object(
                meltem_frontend,
                "_register_lifecycle_listener",
                return_value=partial_lifecycle_unsub,
            ),
            patch.object(
                meltem_frontend,
                "register_entity_registry_sync",
                side_effect=RuntimeError("er failed"),
            ),
            pytest.raises(RuntimeError, match="er failed"),
        ):
            await async_setup_frontend(hass)

        assert state.lifecycle_unsub is partial_lifecycle_unsub
        assert state.entity_registry_unsub is None
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await _drain_registry_sync(hass)
        partial_lifecycle_unsub.assert_called_once_with()
        assert state.lifecycle_unsub is None
        assert state.stop_unsub is None

        # 4) Lifecycle unsub callback is idempotent even with no pending call_soon handle.
        disp_before = _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED)
        direct_unsub = meltem_frontend._register_lifecycle_listener(hass)
        assert _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED) == disp_before + 1
        direct_unsub()
        direct_unsub()
        assert _dispatcher_listener_count(hass, SIGNAL_CONFIG_ENTRY_CHANGED) == disp_before


class TestFrontendPanelAndStaticAssets:
    async def test_setup_frontend_is_idempotent_and_registers_assets(
        self, hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        register_static_paths = _stub_http(hass, monkeypatch)
        extra_urls = _enable_extra_module_urls(hass)
        chunks_dir = tmp_path / "chunks"
        chunks_dir.mkdir()

        with patch.object(frontend_panel, "_CHUNKS_DIR", chunks_dir):
            await async_setup_frontend(hass)
            await async_setup_frontend(hass)

        register_static_paths.assert_awaited_once_with(
            [
                StaticPathConfig(
                    FRONTEND_STATIC_URL,
                    str(frontend_panel._JS_FILE),
                    cache_headers=False,
                ),
                StaticPathConfig(
                    FRONTEND_CHUNKS_STATIC_URL,
                    str(chunks_dir),
                    cache_headers=True,
                ),
            ]
        )
        expected_digest = hashlib.sha256(frontend_panel._JS_FILE.read_bytes()).hexdigest()[:8]
        expected_url = f"{FRONTEND_STATIC_URL}?v={_read_manifest_version()}-{expected_digest}"
        assert extra_urls.added == [expected_url]
        assert extra_urls.manager.urls == frozenset({expected_url})

    async def test_register_static_assets_handles_missing_http_and_chunks(
        self, hass: HomeAssistant, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(hass, "http", None)
        await async_register_static_assets(hass)
        assert not hass.data.get(frontend_panel._STATIC_PATHS_REGISTERED_KEY)

        monkeypatch.setattr(hass, "http", SimpleNamespace())
        await async_register_static_assets(hass)
        assert not hass.data.get(frontend_panel._STATIC_PATHS_REGISTERED_KEY)

        register_static_paths = _stub_http(hass, monkeypatch)
        with patch.object(frontend_panel, "_CHUNKS_DIR", tmp_path / "absent"):
            await async_register_static_assets(hass)

        register_static_paths.assert_awaited_once_with(
            [
                StaticPathConfig(
                    FRONTEND_STATIC_URL,
                    str(frontend_panel._JS_FILE),
                    cache_headers=False,
                ),
            ]
        )

    async def test_dashboard_config_wrapper_methods(self, hass: HomeAssistant) -> None:
        dash = MeltemLovelaceDashboard(hass, DASHBOARD_URL_PATH, {"title": "Meltem"})
        assert dash.mode == MODE_YAML
        info = await dash.async_get_info()
        assert info == {"mode": MODE_YAML, "views": 1}

        expected_config = {
            "title": "Meltem",
            "strategy": {"type": f"custom:{DASHBOARD_URL_PATH}"},
        }
        loaded = await dash.async_load(False)
        assert loaded == expected_config
        # Mutating the returned config must not corrupt subsequent loads.
        loaded["strategy"]["extra"] = True
        assert await dash.async_load(True) == expected_config

        frag = await dash.async_json(False)
        assert orjson.loads(orjson.dumps(frag)) == expected_config

        with patch.object(dash, "_config_updated") as updated:
            dash.notify_updated()
        updated.assert_called_once()

    async def test_entity_registry_sync_coalesces_and_filters_updates(
        self, hass: HomeAssistant
    ) -> None:
        lovelace_data = _install_lovelace_data(hass)
        dash = MeltemLovelaceDashboard(hass, DASHBOARD_URL_PATH, {"title": "Meltem"})
        lovelace_data.dashboards[DASHBOARD_URL_PATH] = dash

        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, _coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})
        ent_reg = er.async_get(hass)
        meltem_ent = ent_reg.async_get_entity_id(
            "fan", DOMAIN, room_entity_unique_id(entry.entry_id, room.key, "supply_level")
        )
        assert meltem_ent is not None
        other_ent = ent_reg.async_get_or_create("sensor", "other_domain", "other_uid")

        register_entity_registry_sync(hass)

        with (
            patch.object(dash, "notify_updated") as notify_dash,
            patch.object(frontend_panel, "async_notify_frontend_update") as notify_fe,
        ):
            # Ignored: non-update action, irrelevant/malformed changes, non-string/unknown entity,
            # and foreign platform.
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "create", "entity_id": meltem_ent, "changes": {"name": "X"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": {"icon": "mdi:fan"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": ["name"]},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": 123, "changes": {"name": "X"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": "fan.nonexistent", "changes": {"name": "X"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": other_ent.entity_id, "changes": {"name": "Y"}},
            )
            await _drain_registry_sync(hass)
            notify_dash.assert_not_called()
            notify_fe.assert_not_called()

            # Coalesced: rapid Meltem ER updates trigger a single dashboard + frontend refresh.
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": {"disabled_by": None}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": {"name": "Living Air"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": {"entity_id": "fan.old"}},
            )
            await _drain_registry_sync(hass)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")
            notify_dash.reset_mock()
            notify_fe.reset_mock()

            # Device registry rename & area sync: filters irrelevant/foreign devices and coalesces.
            area_reg = ar.async_get(hass)
            living_area = area_reg.async_create("Wohnzimmer")
            other_area = area_reg.async_create("Keller")
            dev_reg = dr.async_get(hass)
            meltem_dev = dev_reg.async_get_device_by_identifier(
                room_identifier(room.key), entry.entry_id
            )
            assert meltem_dev is not None
            other_dev = dev_reg.async_get_or_create(
                config_entry_id=entry.entry_id,
                identifiers={("other_domain", "dev_1")},
                name="Foreign",
            )
            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {"action": "create", "device_id": meltem_dev.id, "changes": {"name_by_user": "A"}},
            )
            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {"action": "update", "device_id": meltem_dev.id, "changes": {"sw_version": "2.0"}},
            )
            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {"action": "update", "device_id": 123, "changes": {"name_by_user": "A"}},
            )
            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {
                    "action": "update",
                    "device_id": "nonexistent-device",
                    "changes": {"name_by_user": "A"},
                },
            )
            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {"action": "update", "device_id": other_dev.id, "changes": {"name_by_user": "B"}},
            )
            dev_reg.async_update_device(other_dev.id, area_id=other_area.id)
            hass.bus.async_fire(
                str(ar.EVENT_AREA_REGISTRY_UPDATED),
                {"action": "create", "area_id": living_area.id},
            )
            hass.bus.async_fire(
                str(ar.EVENT_AREA_REGISTRY_UPDATED),
                {"action": "update", "area_id": 123},
            )
            # Updating an area that only contains a foreign device must not trigger a refresh.
            area_reg.async_update(other_area.id, name="Keller Neu")
            await _drain_registry_sync(hass)
            notify_dash.assert_not_called()
            notify_fe.assert_not_called()

            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {
                    "action": "update",
                    "device_id": meltem_dev.id,
                    "changes": {"name_by_user": "Old Name"},
                },
            )
            hass.bus.async_fire(
                str(dr.EVENT_DEVICE_REGISTRY_UPDATED),
                {"action": "update", "device_id": meltem_dev.id, "changes": {"name": "Living"}},
            )
            await _drain_registry_sync(hass)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")
            notify_dash.reset_mock()
            notify_fe.reset_mock()

            # Assigning a Meltem device to an area and renaming that area refresh the dashboard.
            dev_reg.async_update_device(meltem_dev.id, area_id=living_area.id)
            await _drain_registry_sync(hass)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")
            notify_dash.reset_mock()
            notify_fe.reset_mock()

            area_reg.async_update(living_area.id, name="Wohnzimmer Neu")
            await _drain_registry_sync(hass)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")

    async def test_sidebar_dashboard_lifecycle_and_safety_guards(self, hass: HomeAssistant) -> None:
        # Without LOVELACE_DATA it returns cleanly.
        await async_sync_sidebar_dashboard(hass)

        lovelace_data = _install_lovelace_data(hass)
        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, _coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})

        with _fake_sidebar_panels() as sidebar:
            await async_sync_sidebar_dashboard(hass)
            dash = lovelace_data.dashboards[DASHBOARD_URL_PATH]
            assert isinstance(dash, MeltemLovelaceDashboard)
            assert DASHBOARD_URL_PATH in sidebar.panels
            _assert_sidebar_panel_registered(sidebar.register_panel, hass, update=False)
            sidebar.register_panel.reset_mock()

            # Refresh existing dashboard triggers notify_updated via loop.call_soon.
            with patch.object(dash, "notify_updated") as notify:
                await async_sync_sidebar_dashboard(hass)
                await asyncio.sleep(0)
            notify.assert_called_once()

            # During UNLOAD_IN_PROGRESS reload the sidebar panel stays registered without
            # firing a mid-unload refresh broadcast that could flash an empty dashboard.
            entry.mock_state(hass, ConfigEntryState.UNLOAD_IN_PROGRESS)
            with patch.object(dash, "notify_updated") as notify_reload:
                await async_sync_sidebar_dashboard(hass, unloading_entry_id=entry.entry_id)
                await asyncio.sleep(0)
            assert DASHBOARD_URL_PATH in lovelace_data.dashboards
            sidebar.remove_panel.assert_not_called()
            notify_reload.assert_not_called()

            # Turning off the option removes both dashboard and panel.
            entry.mock_state(hass, ConfigEntryState.LOADED)
            hass.config_entries.async_update_entry(
                entry, options={CONF_SHOW_SIDEBAR_DASHBOARD: False}
            )
            await async_sync_sidebar_dashboard(hass)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            assert DASHBOARD_URL_PATH not in sidebar.panels
            sidebar.remove_panel.assert_called_once_with(hass, DASHBOARD_URL_PATH)

            # Never clobber a user-defined dashboard or foreign panel.
            hass.config_entries.async_update_entry(
                entry, options={CONF_SHOW_SIDEBAR_DASHBOARD: True}
            )
            user_dashboard = object()
            lovelace_data.dashboards[DASHBOARD_URL_PATH] = user_dashboard
            await async_sync_sidebar_dashboard(hass)
            assert lovelace_data.dashboards[DASHBOARD_URL_PATH] is user_dashboard
            sidebar.register_panel.assert_not_called()

            lovelace_data.dashboards.clear()
            sidebar.panels.add(DASHBOARD_URL_PATH)
            await async_sync_sidebar_dashboard(hass)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            sidebar.register_panel.assert_not_called()

    async def test_register_static_assets_serializes_concurrent_calls_and_staged_readiness(
        self,
        hass: HomeAssistant,
        tmp_path: Path,
        caplog: pytest.LogCaptureFixture,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        register_static_paths = _stub_http(hass, monkeypatch)

        # First: concurrent callers while only http is ready register static paths once.
        with patch.object(
            frontend_panel,
            "_read_bundle_metadata",
            return_value=frontend_panel._BundleMetadata(
                version_token="6.0.2-deadbeef",
                has_js_file=True,
                has_chunks_dir=False,
            ),
        ) as read_meta:
            await asyncio.gather(
                async_register_static_assets(hass),
                async_register_static_assets(hass),
            )
        read_meta.assert_called_once()
        register_static_paths.assert_awaited_once_with(
            [
                StaticPathConfig(
                    FRONTEND_STATIC_URL,
                    str(frontend_panel._JS_FILE),
                    cache_headers=False,
                ),
            ]
        )
        assert not hass.data.get(frontend_panel._EXTRA_JS_REGISTERED_KEY)

        # Next: DATA_EXTRA_MODULE_URL becomes ready later and bundle file is missing.
        extra_urls = _enable_extra_module_urls(hass)
        missing_js = tmp_path / "missing-strategy.js"
        with (
            caplog.at_level(logging.WARNING),
            patch.object(frontend_panel, "_JS_FILE", missing_js),
        ):
            await async_register_static_assets(hass)
            # Finally: subsequent call hits the fast path and performs no extra work.
            await async_register_static_assets(hass)

        register_static_paths.assert_awaited_once()
        expected_fallback_url = f"{FRONTEND_STATIC_URL}?v={_read_manifest_version()}"
        assert extra_urls.added == [expected_fallback_url]
        assert "is missing" in caplog.text

    async def test_entity_registry_sync_handles_missing_lovelace_multi_entry_and_stopping(
        self, hass: HomeAssistant
    ) -> None:
        room_1 = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        room_2 = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        entry_1, _ = attach_loaded_entry(
            hass,
            rooms=[room_1],
            states={"slave_2": RoomState()},
            entry_id="entry-1",
            port="/dev/serial/by-id/gw-1",
        )
        entry_2, _ = attach_loaded_entry(
            hass,
            rooms=[room_2],
            states={"slave_3": RoomState()},
            entry_id="entry-2",
            port="/dev/serial/by-id/gw-2",
        )
        ent_reg = er.async_get(hass)
        ent_1 = ent_reg.async_get_entity_id(
            "fan", DOMAIN, room_entity_unique_id(entry_1.entry_id, room_1.key, "supply_level")
        )
        ent_2 = ent_reg.async_get_entity_id(
            "fan", DOMAIN, room_entity_unique_id(entry_2.entry_id, room_2.key, "supply_level")
        )
        assert ent_1 is not None
        assert ent_2 is not None

        register_entity_registry_sync(hass)

        with patch.object(frontend_panel, "async_notify_frontend_update") as notify_fe:
            # Missing LOVELACE_DATA + two entries in one tick => unscoped (entry_id=None) refresh.
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": ent_1, "changes": {"name": "A"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": ent_2, "changes": {"name": "B"}},
            )
            await _drain_registry_sync(hass)
            notify_fe.assert_called_once_with(hass, entry_id=None, topic="config")
            notify_fe.reset_mock()

            # LOVELACE_DATA present without a MeltemLovelaceDashboard still notifies frontend.
            _install_lovelace_data(hass, dashboards={DASHBOARD_URL_PATH: object()})
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": ent_1, "changes": {"name": "C"}},
            )
            await _drain_registry_sync(hass)
            notify_fe.assert_called_once_with(hass, entry_id=entry_1.entry_id, topic="config")
            notify_fe.reset_mock()

            # While Home Assistant is stopping, queued sync flushes are suppressed.
            with _hass_stopping(hass):
                hass.bus.async_fire(
                    str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                    {"action": "update", "entity_id": ent_1, "changes": {"name": "D"}},
                )
                await _drain_registry_sync(hass)
                notify_fe.assert_not_called()

    async def test_sidebar_dashboard_edge_cases_title_update_teardown_race_and_entry_states(
        self, hass: HomeAssistant
    ) -> None:
        lovelace_data = _install_lovelace_data(hass)
        room_1 = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry_1, _ = attach_loaded_entry(
            hass,
            rooms=[room_1],
            states={"slave_2": RoomState()},
            entry_id="entry-1",
            port="/dev/serial/by-id/gw-1",
        )

        with _fake_sidebar_panels() as sidebar:
            # Do not create a brand-new panel while the only entry is mid-unload.
            entry_1.mock_state(hass, ConfigEntryState.UNLOAD_IN_PROGRESS)
            await async_sync_sidebar_dashboard(hass, unloading_entry_id=entry_1.entry_id)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            sidebar.register_panel.assert_not_called()

            # SETUP_IN_PROGRESS with runtime_data attached registers the sidebar panel.
            entry_1.mock_state(hass, ConfigEntryState.SETUP_IN_PROGRESS)
            await async_sync_sidebar_dashboard(hass)
            dash = lovelace_data.dashboards[DASHBOARD_URL_PATH]
            assert isinstance(dash, MeltemLovelaceDashboard)
            _assert_sidebar_panel_registered(sidebar.register_panel, hass, update=False)
            sidebar.register_panel.reset_mock()

            # Stale dashboard title triggers an in-place panel update (`update=True`).
            entry_1.mock_state(hass, ConfigEntryState.LOADED)
            assert dash.config is not None
            dash.config["title"] = "Outdated"
            await async_sync_sidebar_dashboard(hass)
            await asyncio.sleep(0)
            assert dash.config["title"] == "Meltem"
            _assert_sidebar_panel_registered(sidebar.register_panel, hass, update=True)
            sidebar.register_panel.reset_mock()

            # Same-turn teardown cancels deferred notification when dashboard is popped first.
            with patch.object(dash, "notify_updated") as notify:
                await async_sync_sidebar_dashboard(hass)
                lovelace_data.dashboards.pop(DASHBOARD_URL_PATH)
                await asyncio.sleep(0)
            notify.assert_not_called()

            # Stopping HA also suppresses deferred dashboard notification.
            lovelace_data.dashboards[DASHBOARD_URL_PATH] = dash
            with patch.object(dash, "notify_updated") as notify:
                await async_sync_sidebar_dashboard(hass)
                with _hass_stopping(hass):
                    await asyncio.sleep(0)
            notify.assert_not_called()

            # FAILED_UNLOAD with stale runtime_data still attached removes dashboard and panel.
            entry_1.mock_state(hass, ConfigEntryState.FAILED_UNLOAD)
            await async_sync_sidebar_dashboard(hass)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            assert DASHBOARD_URL_PATH not in sidebar.panels
            sidebar.remove_panel.assert_called_once_with(hass, DASHBOARD_URL_PATH)
            sidebar.remove_panel.reset_mock()

            # Removing when nothing (or a user-defined dashboard) exists does not call remove_panel.
            user_dash = object()
            lovelace_data.dashboards[DASHBOARD_URL_PATH] = user_dash
            await async_sync_sidebar_dashboard(hass)
            assert lovelace_data.dashboards[DASHBOARD_URL_PATH] is user_dash
            sidebar.remove_panel.assert_not_called()
            lovelace_data.dashboards.clear()

            # Disabled entry (even during UNLOAD_IN_PROGRESS) tears down our dashboard;
            # if the panel was already absent, async_remove_panel is not called.
            entry_1.mock_state(hass, ConfigEntryState.LOADED)
            await async_sync_sidebar_dashboard(hass)
            assert isinstance(lovelace_data.dashboards[DASHBOARD_URL_PATH], MeltemLovelaceDashboard)
            sidebar.panels.clear()
            entry_1.mock_state(hass, ConfigEntryState.UNLOAD_IN_PROGRESS)
            entry_1.disabled_by = ConfigEntryDisabler.USER
            await async_sync_sidebar_dashboard(hass, unloading_entry_id=entry_1.entry_id)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            sidebar.remove_panel.assert_not_called()

            # Re-enable entry_1 and test multi-entry reload + remove behavior.
            entry_1.disabled_by = None
            entry_1.mock_state(hass, ConfigEntryState.LOADED)
            room_2 = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
            entry_2, _ = attach_loaded_entry(
                hass,
                rooms=[room_2],
                states={"slave_3": RoomState()},
                entry_id="entry-2",
                port="/dev/serial/by-id/gw-2",
            )
            await async_sync_sidebar_dashboard(hass)
            dash = lovelace_data.dashboards[DASHBOARD_URL_PATH]
            assert isinstance(dash, MeltemLovelaceDashboard)

            # While entry_2 is reloading, panel stays up and mid-reload broadcast is suppressed.
            entry_2.mock_state(hass, ConfigEntryState.UNLOAD_IN_PROGRESS)
            with patch.object(dash, "notify_updated") as notify:
                await async_sync_sidebar_dashboard(hass, unloading_entry_id=entry_2.entry_id)
                await asyncio.sleep(0)
            notify.assert_not_called()

            # Removing entry_2 keeps the panel (entry_1 is loaded) and refreshes the dashboard.
            entry_2.mock_state(hass, ConfigEntryState.LOADED)
            with patch.object(dash, "notify_updated") as notify:
                await async_sync_sidebar_dashboard(hass, removing_entry_id=entry_2.entry_id)
                await asyncio.sleep(0)
            assert DASHBOARD_URL_PATH in lovelace_data.dashboards
            notify.assert_called_once()

            # Removing the last remaining entry removes dashboard and panel cleanly.
            hass.config_entries.async_update_entry(
                entry_2, options={CONF_SHOW_SIDEBAR_DASHBOARD: False}
            )
            await async_sync_sidebar_dashboard(hass, removing_entry_id=entry_1.entry_id)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            assert DASHBOARD_URL_PATH not in sidebar.panels
            sidebar.remove_panel.assert_called_once_with(hass, DASHBOARD_URL_PATH)

    def test_read_manifest_version_defensive_fallbacks(
        self,
        tmp_path: Path,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        default_version = _read_manifest_version()
        assert default_version != "0"
        assert default_version == default_version.strip()

        with caplog.at_level(logging.WARNING, logger=frontend_panel.__name__):
            assert _read_manifest_version(tmp_path / "missing.json") == "0"
            assert _read_manifest_version(tmp_path) == "0"

            bad_json = tmp_path / "bad.json"
            bad_json.write_text("{not-json", encoding="utf-8")
            assert _read_manifest_version(bad_json) == "0"

            bad_utf8 = tmp_path / "bad_utf8.json"
            bad_utf8.write_bytes(b"\xff\xfe")
            assert _read_manifest_version(bad_utf8) == "0"

        assert len(caplog.records) == 4

        for idx, payload in enumerate(
            (
                "[]",
                '"1.0.0"',
                "42",
                "null",
                "{}",
                '{"version": null}',
                '{"version": 123}',
                '{"version": true}',
                '{"version": ""}',
                '{"version": "   \\t\\n"}',
            )
        ):
            candidate = tmp_path / f"invalid_{idx}.json"
            candidate.write_text(payload, encoding="utf-8")
            assert _read_manifest_version(candidate) == "0"

        padded = tmp_path / "valid.json"
        padded.write_text('{"version": "  6.4.0-rc.1  "}', encoding="utf-8")
        assert _read_manifest_version(padded) == "6.4.0-rc.1"

    async def test_register_static_assets_guards_missing_and_unreadable_js_bundle(
        self,
        hass: HomeAssistant,
        tmp_path: Path,
        caplog: pytest.LogCaptureFixture,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        manifest = tmp_path / "manifest.json"
        manifest.write_text('{"version": "6.5.0"}', encoding="utf-8")
        js_file = tmp_path / "meltem-ventilation-strategy.js"
        missing_chunks = tmp_path / "no_chunks"

        # Explicit None under DATA_EXTRA_MODULE_URL with no http skips executor work.
        monkeypatch.setattr(hass, "http", None)
        cast(dict[object, object], hass.data)[DATA_EXTRA_MODULE_URL] = None
        with patch.object(frontend_panel, "_read_bundle_metadata") as meta_spy:
            await async_register_static_assets(hass)
        meta_spy.assert_not_called()

        # Missing JS bundle and chunks dir: skips static path registration and leaves flag unset.
        register_static_paths = _stub_http(hass, monkeypatch)
        extra_urls = _enable_extra_module_urls(hass)
        with (
            caplog.at_level(logging.WARNING, logger=frontend_panel.__name__),
            patch.object(frontend_panel, "_MANIFEST_FILE", manifest),
            patch.object(frontend_panel, "_JS_FILE", js_file),
            patch.object(frontend_panel, "_CHUNKS_DIR", missing_chunks),
        ):
            await async_register_static_assets(hass)

        register_static_paths.assert_not_awaited()
        assert not hass.data.get(frontend_panel._STATIC_PATHS_REGISTERED_KEY)
        assert hass.data.get(frontend_panel._EXTRA_JS_REGISTERED_KEY) is True
        assert extra_urls.added == [f"{FRONTEND_STATIC_URL}?v=6.5.0"]
        assert "is missing" in caplog.text

        # Once JS file appears on disk, retry registers static JS route without duplicating extra JS.
        js_file.write_bytes(b"export const strategy = true;\n")
        with (
            patch.object(frontend_panel, "_MANIFEST_FILE", manifest),
            patch.object(frontend_panel, "_JS_FILE", js_file),
            patch.object(frontend_panel, "_CHUNKS_DIR", missing_chunks),
        ):
            await async_register_static_assets(hass)

        assert hass.data.get(frontend_panel._STATIC_PATHS_REGISTERED_KEY) is True
        register_static_paths.assert_awaited_once_with(
            [
                StaticPathConfig(
                    FRONTEND_STATIC_URL,
                    str(js_file),
                    cache_headers=False,
                )
            ]
        )
        assert len(extra_urls.added) == 1

        # Unreadable JS file (OSError on read_bytes) skips JS static route while serving chunks.
        hass.data.pop(frontend_panel._STATIC_PATHS_REGISTERED_KEY, None)
        register_static_paths.reset_mock()
        chunks_dir = tmp_path / "chunks"
        chunks_dir.mkdir()
        caplog.clear()
        with (
            caplog.at_level(logging.WARNING, logger=frontend_panel.__name__),
            patch.object(frontend_panel, "_MANIFEST_FILE", manifest),
            patch.object(frontend_panel, "_JS_FILE", js_file),
            patch.object(frontend_panel, "_CHUNKS_DIR", chunks_dir),
            patch.object(Path, "read_bytes", side_effect=PermissionError("denied")),
        ):
            await async_register_static_assets(hass)

        assert hass.data.get(frontend_panel._STATIC_PATHS_REGISTERED_KEY) is True
        register_static_paths.assert_awaited_once_with(
            [
                StaticPathConfig(
                    FRONTEND_CHUNKS_STATIC_URL,
                    str(chunks_dir),
                    cache_headers=True,
                )
            ]
        )
        assert "Failed reading Meltem frontend bundle" in caplog.text

    async def test_register_entity_registry_sync_unsub_and_partial_failure_rollback(
        self, hass: HomeAssistant
    ) -> None:
        er_before = _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED))
        dr_before = _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED))
        ar_before = _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED))

        # Direct unsub is idempotent even when no flush is queued.
        unsub = register_entity_registry_sync(hass)
        assert _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED)) == er_before + 1
        assert _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED)) == dr_before + 1
        assert _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED)) == ar_before + 1
        unsub()
        unsub()
        assert _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED)) == er_before
        assert _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED)) == dr_before
        assert _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED)) == ar_before

        # Partial failure on the second listener rolls back the first cleanly.
        real_listen = EventBus.async_listen
        listen_calls = 0

        def _fail_second_listen(
            bus: EventBus,
            event_type: EventType[Any] | str,
            listener: Any,
        ) -> CALLBACK_TYPE:
            nonlocal listen_calls
            listen_calls += 1
            if listen_calls == 2:
                raise RuntimeError("device listen boom")
            return real_listen(bus, event_type, listener)

        with (
            patch.object(EventBus, "async_listen", autospec=True, side_effect=_fail_second_listen),
            pytest.raises(RuntimeError, match="device listen boom"),
        ):
            register_entity_registry_sync(hass)

        assert _bus_listener_count(hass, str(er.EVENT_ENTITY_REGISTRY_UPDATED)) == er_before
        assert _bus_listener_count(hass, str(dr.EVENT_DEVICE_REGISTRY_UPDATED)) == dr_before
        assert _bus_listener_count(hass, str(ar.EVENT_AREA_REGISTRY_UPDATED)) == ar_before

    async def test_sidebar_dashboard_rolls_back_on_panel_registration_failure(
        self, hass: HomeAssistant
    ) -> None:
        lovelace_data = _install_lovelace_data(hass)
        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})

        with _fake_sidebar_panels() as sidebar:
            # 1) Initial registration failure pops the newly created dashboard entry.
            sidebar.register_panel.side_effect = RuntimeError("panel boom")
            with pytest.raises(RuntimeError, match="panel boom"):
                await async_sync_sidebar_dashboard(hass)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            assert DASHBOARD_URL_PATH not in sidebar.panels

            # 2) Subsequent retry succeeds cleanly.
            def _register_ok(*_args: object, **kwargs: object) -> None:
                sidebar.panels.add(str(kwargs["frontend_url_path"]))

            sidebar.register_panel.side_effect = _register_ok
            await async_sync_sidebar_dashboard(hass)
            dash = lovelace_data.dashboards[DASHBOARD_URL_PATH]
            assert isinstance(dash, MeltemLovelaceDashboard)
            assert DASHBOARD_URL_PATH in sidebar.panels

            # 3) Update failure on an existing dashboard keeps the dashboard and old title intact,
            # and does not schedule a refresh notification.
            assert dash.config is not None
            dash.config["title"] = "Outdated"
            sidebar.register_panel.side_effect = RuntimeError("update boom")
            with (
                patch.object(dash, "notify_updated") as notify,
                pytest.raises(RuntimeError, match="update boom"),
            ):
                await async_sync_sidebar_dashboard(hass)
            await asyncio.sleep(0)
            assert lovelace_data.dashboards[DASHBOARD_URL_PATH] is dash
            assert dash.config["title"] == "Outdated"
            notify.assert_not_called()

            # 4) Retrying update after failure clears updates title and refreshes cleanly.
            sidebar.register_panel.side_effect = _register_ok
            with patch.object(dash, "notify_updated") as notify:
                await async_sync_sidebar_dashboard(hass)
                await asyncio.sleep(0)
            assert dash.config["title"] == "Meltem"
            notify.assert_called_once()
