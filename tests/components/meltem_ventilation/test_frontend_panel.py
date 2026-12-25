"""Tests for frontend i18n, static asset registration, sidebar panel, and entity-registry sync."""

from __future__ import annotations

import asyncio
import json
from pathlib import Path
from types import MappingProxyType, SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock, MagicMock, patch

import orjson
import pytest
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL
from homeassistant.components.lovelace.const import LOVELACE_DATA, MODE_YAML
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

from custom_components.meltem_ventilation import i18n
from custom_components.meltem_ventilation.const import CONF_SHOW_SIDEBAR_DASHBOARD, DOMAIN
from custom_components.meltem_ventilation.frontend import (
    MeltemLovelaceDashboard,
    async_setup_frontend,
    async_sync_sidebar_dashboard,
    register_entity_registry_sync,
)
from custom_components.meltem_ventilation.frontend.const import (
    DASHBOARD_URL_PATH,
    FRONTEND_STATIC_URL,
)
from custom_components.meltem_ventilation.frontend.panel import (
    _read_manifest_version,
    async_register_static_assets,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState

from ._frontend_helpers import attach_loaded_entry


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
            cast(dict[str, Any], i18n._CATALOGS)["fr"] = {}
        with pytest.raises(TypeError):
            cast(dict[str, Any], i18n._CATALOGS["en"]["dashboard"])["title"] = "Mutated"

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


class TestFrontendPanelAndStaticAssets:
    async def test_setup_frontend_is_idempotent_and_registers_assets(
        self, hass: HomeAssistant, tmp_path: Path
    ) -> None:
        hass.http = MagicMock()
        hass.http.async_register_static_paths = AsyncMock()
        cast(dict[Any, Any], hass.data)[DATA_EXTRA_MODULE_URL] = set()
        chunks_dir = tmp_path / "chunks"
        chunks_dir.mkdir()

        with (
            patch(
                "custom_components.meltem_ventilation.frontend.panel._CHUNKS_DIR",
                chunks_dir,
            ),
            patch("custom_components.meltem_ventilation.frontend.panel.add_extra_js_url") as add_js,
        ):
            await async_setup_frontend(hass)
            await async_setup_frontend(hass)

        hass.http.async_register_static_paths.assert_awaited_once()
        registered = hass.http.async_register_static_paths.await_args.args[0]
        assert len(registered) == 2
        add_js.assert_called_once()
        registered_url = add_js.call_args.args[1]
        assert registered_url.startswith(f"{FRONTEND_STATIC_URL}?v={_read_manifest_version()}-")

    async def test_register_static_assets_handles_missing_http_and_chunks(
        self, hass: HomeAssistant, tmp_path: Path
    ) -> None:
        hass.http = None  # type: ignore[assignment]
        await async_register_static_assets(hass)

        hass.http = MagicMock()
        hass.http.async_register_static_paths = AsyncMock()
        with patch(
            "custom_components.meltem_ventilation.frontend.panel._CHUNKS_DIR",
            tmp_path / "absent",
        ):
            await async_register_static_assets(hass)
        registered = hass.http.async_register_static_paths.await_args.args[0]
        assert len(registered) == 1

    async def test_dashboard_config_wrapper_methods(self, hass: HomeAssistant) -> None:
        dash = MeltemLovelaceDashboard(hass, DASHBOARD_URL_PATH, {"title": "Meltem"})
        assert dash.mode == MODE_YAML
        info = await dash.async_get_info()
        assert info == {"mode": MODE_YAML, "views": 1}
        loaded = await dash.async_load(False)
        assert loaded == {
            "title": "Meltem",
            "strategy": {"type": f"custom:{DASHBOARD_URL_PATH}"},
        }
        frag = await dash.async_json(False)
        assert f"custom:{DASHBOARD_URL_PATH}".encode() in orjson.dumps(frag)
        with patch.object(dash, "_config_updated") as updated:
            dash.notify_updated()
        updated.assert_called_once()

    async def test_entity_registry_sync_coalesces_and_filters_updates(
        self, hass: HomeAssistant
    ) -> None:
        lovelace_data = SimpleNamespace(dashboards={})
        cast(dict[Any, Any], hass.data)[LOVELACE_DATA] = lovelace_data
        dash = MeltemLovelaceDashboard(hass, DASHBOARD_URL_PATH, {"title": "Meltem"})
        lovelace_data.dashboards[DASHBOARD_URL_PATH] = dash

        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, _coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})
        ent_reg = er.async_get(hass)
        meltem_ent = ent_reg.async_get_entity_id(
            "fan", DOMAIN, f"{DOMAIN}_{entry.entry_id}_slave_2_supply_level"
        )
        assert meltem_ent is not None
        other_ent = ent_reg.async_get_or_create("sensor", "other_domain", "other_uid")

        register_entity_registry_sync(hass)

        with (
            patch.object(dash, "notify_updated") as notify_dash,
            patch(
                "custom_components.meltem_ventilation.frontend.panel.async_notify_frontend_update"
            ) as notify_fe,
        ):
            # Ignored: non-update action, irrelevant field, non-string entity_id, foreign platform.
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
                {"action": "update", "entity_id": 123, "changes": {"name": "X"}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": other_ent.entity_id, "changes": {"name": "Y"}},
            )
            await hass.async_block_till_done()
            await asyncio.sleep(0)
            notify_dash.assert_not_called()
            notify_fe.assert_not_called()

            # Coalesced: two rapid Meltem ER updates trigger a single dashboard + frontend refresh.
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": {"disabled_by": None}},
            )
            hass.bus.async_fire(
                str(er.EVENT_ENTITY_REGISTRY_UPDATED),
                {"action": "update", "entity_id": meltem_ent, "changes": {"name": "Living Air"}},
            )
            await hass.async_block_till_done()
            await asyncio.sleep(0)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")
            notify_dash.reset_mock()
            notify_fe.reset_mock()

            # Device registry rename & area sync: filters irrelevant/foreign devices and coalesces updates.
            area_reg = ar.async_get(hass)
            living_area = area_reg.async_create("Wohnzimmer")
            other_area = area_reg.async_create("Keller")
            dev_reg = dr.async_get(hass)
            meltem_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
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
                {"action": "update", "device_id": other_dev.id, "changes": {"name_by_user": "B"}},
            )
            hass.bus.async_fire(
                str(ar.EVENT_AREA_REGISTRY_UPDATED),
                {"action": "create", "area_id": living_area.id},
            )
            hass.bus.async_fire(
                str(ar.EVENT_AREA_REGISTRY_UPDATED),
                {"action": "update", "area_id": other_area.id},
            )
            await hass.async_block_till_done()
            await asyncio.sleep(0)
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
            await hass.async_block_till_done()
            await asyncio.sleep(0)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")
            notify_dash.reset_mock()
            notify_fe.reset_mock()

            # Assigning a Meltem device to an area and renaming that area refresh the dashboard.
            dev_reg.async_update_device(meltem_dev.id, area_id=living_area.id)
            await hass.async_block_till_done()
            await asyncio.sleep(0)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")
            notify_dash.reset_mock()
            notify_fe.reset_mock()

            area_reg.async_update(living_area.id, name="Wohnzimmer Neu")
            await hass.async_block_till_done()
            await asyncio.sleep(0)
            notify_dash.assert_called_once()
            notify_fe.assert_called_once_with(hass, entry_id=entry.entry_id, topic="config")

    async def test_sidebar_dashboard_lifecycle_and_safety_guards(self, hass: HomeAssistant) -> None:
        # Without LOVELACE_DATA it returns cleanly.
        await async_sync_sidebar_dashboard(hass)

        lovelace_data = SimpleNamespace(dashboards={})
        cast(dict[Any, Any], hass.data)[LOVELACE_DATA] = lovelace_data
        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, _coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})

        panels: set[str] = set()

        def _register_panel(*_args: Any, **kwargs: Any) -> None:
            panels.add(str(kwargs["frontend_url_path"]))

        def _remove_panel(_hass: Any, url_path: str) -> None:
            panels.discard(url_path)

        with (
            patch(
                "custom_components.meltem_ventilation.frontend.panel.frontend.async_panel_exists",
                side_effect=lambda _h, p: p in panels,
            ),
            patch(
                "custom_components.meltem_ventilation.frontend.panel.frontend.async_register_built_in_panel",
                side_effect=_register_panel,
            ) as reg_panel,
            patch(
                "custom_components.meltem_ventilation.frontend.panel.frontend.async_remove_panel",
                side_effect=_remove_panel,
            ) as rem_panel,
        ):
            await async_sync_sidebar_dashboard(hass)
            assert isinstance(lovelace_data.dashboards[DASHBOARD_URL_PATH], MeltemLovelaceDashboard)
            reg_panel.assert_called_once()

            # Refresh existing dashboard triggers notify_updated via loop.call_soon.
            dash = lovelace_data.dashboards[DASHBOARD_URL_PATH]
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
            rem_panel.assert_not_called()
            notify_reload.assert_not_called()

            # Turning off the option removes both dashboard and panel.
            entry.mock_state(hass, ConfigEntryState.LOADED)
            hass.config_entries.async_update_entry(
                entry, options={CONF_SHOW_SIDEBAR_DASHBOARD: False}
            )
            await async_sync_sidebar_dashboard(hass)
            assert DASHBOARD_URL_PATH not in lovelace_data.dashboards
            rem_panel.assert_called_once_with(hass, DASHBOARD_URL_PATH)

            # Never clobber a user-defined dashboard or foreign panel.
            hass.config_entries.async_update_entry(
                entry, options={CONF_SHOW_SIDEBAR_DASHBOARD: True}
            )
            lovelace_data.dashboards[DASHBOARD_URL_PATH] = object()
            await async_sync_sidebar_dashboard(hass)
            assert not isinstance(
                lovelace_data.dashboards[DASHBOARD_URL_PATH], MeltemLovelaceDashboard
            )
            lovelace_data.dashboards.clear()

        with (
            patch(
                "custom_components.meltem_ventilation.frontend.panel.frontend.async_panel_exists",
                return_value=True,
            ),
            patch(
                "custom_components.meltem_ventilation.frontend.panel.frontend.async_register_built_in_panel"
            ) as reg_panel,
        ):
            await async_sync_sidebar_dashboard(hass)
            reg_panel.assert_not_called()
