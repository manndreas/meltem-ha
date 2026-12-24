"""Tests for Meltem frontend infrastructure, i18n, WebSocket API, panel, and codegen tools."""

from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock, MagicMock, patch

import orjson
import probatio as vol
import pytest
from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL
from homeassistant.components.lovelace.const import LOVELACE_DATA, MODE_YAML
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import i18n
from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    DOMAIN,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.frontend import (
    MeltemLovelaceDashboard,
    async_notify_frontend_update,
    async_setup_frontend,
    async_sync_sidebar_dashboard,
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_dashboard_config,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_section_config,
    build_system_health_response,
    build_unit_settings_response,
    build_view_config,
    register_entity_registry_sync,
)
from custom_components.meltem_ventilation.frontend.const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    DASHBOARD_URL_PATH,
    FRONTEND_STATIC_URL,
    MAINTENANCE_VIEW_PATH,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.panel import (
    _read_manifest_version,
    async_register_static_assets,
)
from custom_components.meltem_ventilation.frontend.subscriptions import (
    FRONTEND_TOPIC_CONFIG,
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_ROOM,
    subscribe_widget_payload,
)
from custom_components.meltem_ventilation.frontend.widgets import (
    EntryEntityIndex,
    opt_str,
    resolve_room,
    resolve_unit_entity_ids,
    room_view_path,
)
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.models import (
    MeltemRuntimeData,
    ReadHealth,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.units import unit_subentry_data
from tools import generate_ws_types, sync_translations

from .common import FakeCoordinatorClient


class _FakeWsConnection:
    """Minimal ActiveConnection stub capturing WS replies, events, and unsubscribes."""

    def __init__(self, *, fail_send: bool = False, is_admin: bool = True) -> None:
        self.subscriptions: dict[int, Any] = {}
        self.results: list[tuple[int, Any]] = []
        self.events: list[tuple[int, Any]] = []
        self.user: Any = SimpleNamespace(is_admin=is_admin)
        self._fail_send = fail_send

    def send_result(self, msg_id: int, result: Any = None) -> None:
        self.results.append((msg_id, result))

    def send_message(self, message: dict[str, Any]) -> None:
        if self._fail_send:
            raise RuntimeError("socket closed")
        self.events.append((message["id"], message["event"]))


def _attach_loaded_entry(
    hass: HomeAssistant,
    *,
    rooms: list[RoomConfig],
    states: dict[str, RoomState],
    options: dict[str, Any] | None = None,
    transport_diag: dict[str, float | int | None] | None = None,
) -> tuple[MockConfigEntry, Any]:
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem Gateway M-WRG-GW",
        entry_id="meltem-frontend-entry",
        unique_id="/dev/serial/by-id/usb-meltem",
        data={CONF_PORT: "/dev/serial/by-id/usb-meltem"},
        options=options or {},
        subentries_data=[
            unit_subentry_data(
                {
                    "key": room.key,
                    "name": room.name,
                    "slave": room.slave,
                    "profile": room.profile,
                }
            )
            for room in rooms
        ],
        version=2,
    )
    entry.add_to_hass(hass)
    entry.mock_state(hass, ConfigEntryState.LOADED)

    client = FakeCoordinatorClient()
    if transport_diag is not None:
        client.transport_diagnostics = lambda: transport_diag  # type: ignore[method-assign]
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=rooms,
        max_requests_per_second=4.0,
    )
    coordinator.data = dict(states)
    coordinator.last_update_success = True
    entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)

    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)
    gw_dev = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, entry.entry_id)},
        name="Meltem Gateway M-WRG-GW",
    )
    for gw_key, domain in (
        ("gateway_supply_air_flow", "sensor"),
        ("gateway_extract_air_flow", "sensor"),
        ("gateway_airflow_delta", "sensor"),
        ("gateway_connectivity", "binary_sensor"),
    ):
        ent_reg.async_get_or_create(
            domain,
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_{gw_key}",
            config_entry=entry,
            device_id=gw_dev.id,
        )

    for room in rooms:
        unit_dev = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, room.key)},
            name=room.name,
        )
        for key, domain in (
            ("supply_level", "fan"),
            ("extract_level", "fan"),
            ("link_airflow", "switch"),
            ("intensive", "switch"),
            ("preset_mode", "select"),
            ("operation_mode", "select"),
            ("extract_air_temperature", "sensor"),
            ("days_until_filter_change", "sensor"),
            ("connectivity", "binary_sensor"),
            ("error_status", "binary_sensor"),
            ("frost_protection_active", "binary_sensor"),
            ("filter_change_due", "binary_sensor"),
        ):
            ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_{room.key}_{key}",
                config_entry=entry,
                device_id=unit_dev.id,
            )

    return entry, coordinator


class TestI18n:
    def test_locale_loading_and_normalization(self) -> None:
        assert i18n.available_locales() == ("en", "de")
        assert i18n.normalize_language(None) == "en"
        assert i18n.normalize_language("de-AT") == "de"
        assert i18n.normalize_language("fr-FR") == "en"
        assert i18n.t("de", "dashboard.view_overview") == "Übersicht"
        assert i18n.t("en", "alerts.unit_error_title", unit="Living") == "Living: Device error"

        with pytest.raises(KeyError):
            i18n.t("en", "does.not.exist")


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
        entry, _coord = _attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})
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

    async def test_sidebar_dashboard_lifecycle_and_safety_guards(self, hass: HomeAssistant) -> None:
        # Without LOVELACE_DATA it returns cleanly.
        await async_sync_sidebar_dashboard(hass)

        lovelace_data = SimpleNamespace(dashboards={})
        cast(dict[Any, Any], hass.data)[LOVELACE_DATA] = lovelace_data
        room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, _coord = _attach_loaded_entry(hass, rooms=[room], states={"slave_2": RoomState()})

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


class TestSubscriptionsAndWebSockets:
    async def test_subscription_deduplicates_semantic_updates(self, hass: HomeAssistant) -> None:
        conn = _FakeWsConnection()
        tick = {"count": 0, "flow": 30}

        def _build() -> dict[str, Any]:
            tick["count"] += 1
            return {
                "entry_id": "e1",
                "unit_key": "slave_2",
                "server_now_utc": f"2026-12-22T20:00:0{tick['count']}+00:00",
                "supply_level": tick["flow"],
            }

        subscribe_widget_payload(
            hass,
            conn,  # type: ignore[arg-type]
            1,
            build_payload=_build,
            topics=frozenset({FRONTEND_TOPIC_ROOM}),
        )
        assert conn.results == [(1, None)]
        assert len(conn.events) == 1
        assert conn.events[0][1]["supply_level"] == 30

        # Non-matching topic / entry / room are ignored.
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_DIAGNOSTICS)
        async_notify_frontend_update(hass, entry_id="other", topic=FRONTEND_TOPIC_ROOM)
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_9", topic=FRONTEND_TOPIC_ROOM
        )
        await asyncio.sleep(0.08)
        assert len(conn.events) == 1

        # Matching signal with only volatile server_now_utc changed pushes nothing.
        async_notify_frontend_update(
            hass, entry_id="e1", room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await asyncio.sleep(0.08)
        assert len(conn.events) == 1

        # Semantic change pushes updated payload.
        tick["flow"] = 50
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_CONFIG)
        await asyncio.sleep(0.08)
        assert len(conn.events) == 2
        assert conn.events[1][1]["supply_level"] == 50

        # Unsubscribe cancels pending flushes cleanly.
        tick["flow"] = 70
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        conn.subscriptions[1]()
        await asyncio.sleep(0.08)
        assert len(conn.events) == 2

    async def test_subscription_tolerates_builder_and_send_errors(
        self, hass: HomeAssistant
    ) -> None:
        calls = 0

        def _flaky_build() -> dict[str, Any]:
            nonlocal calls
            calls += 1
            if calls == 2:
                raise RuntimeError("boom")
            return {"entry_id": "e1", "value": calls}

        conn = _FakeWsConnection()
        subscribe_widget_payload(hass, conn, 1, build_payload=_flaky_build)  # type: ignore[arg-type]
        async_notify_frontend_update(hass, entry_id="e1")
        await asyncio.sleep(0.08)
        assert len(conn.events) == 1

        # Send failure on push does not crash loop.
        conn._fail_send = True
        async_notify_frontend_update(hass, entry_id="e1")
        await asyncio.sleep(0.08)
        assert len(conn.events) == 1
        conn.subscriptions[1]()

    async def test_widgets_dashboard_and_ws_commands(self, hass: HomeAssistant) -> None:
        assert opt_str("  hi  ") == "hi"
        assert opt_str("   ") is None
        assert opt_str(123) is None
        assert room_view_path("slave_2") == "room-slave-2"

        # Empty / unloaded state
        empty_house = build_house_overview_response(hass, language="de")
        assert empty_house["found"] is False
        assert empty_house["language"] == "de"
        assert empty_house["outdoor_air_temperature"] is None
        assert empty_house["outdoor_temperature_entity_id"] is None
        empty_room = build_room_overview_response(hass, unit="slave_2")
        assert empty_room["found"] is False
        assert empty_room["supports_hrv"] is False
        empty_cv = build_cross_ventilation_response(hass, language="de")
        assert empty_cv["found"] is False
        assert empty_cv["language"] == "de"
        assert build_dashboard_config(hass)["views"][0]["path"] == "overview"
        assert build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH)["path"] == (
            CROSS_VENTILATION_VIEW_PATH
        )
        assert build_section_config(hass, section="house")["cards"][0]["type"] == "markdown"

        now = hass.loop.time()
        del now
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            outdoor_air_temperature=7.4,
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            frost_protection_active=True,
            error_status=True,
            filter_change_due=True,
            days_until_filter_change=0,
        )
        for group in ("flow", "flow_control", "intensive", "status", "filter", "temperature"):
            living_state = living_state.with_read_health(group, fresh)

        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        failed_health = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        offline_state = RoomState().with_read_health("flow", failed_health)
        _entry, coord = _attach_loaded_entry(
            hass,
            rooms=rooms,
            states={
                "slave_2": living_state,
                "slave_3": offline_state,
                "slave_4": RoomState(),
            },
            transport_diag={"seconds_since_any_answer": 99.0},
        )
        coord._runtimes["slave_3"].read_failures = 3
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )

        house = build_house_overview_response(hass, language="en")
        assert house["found"] is True
        assert house["gateway_connected"] is False
        assert house["configured_unit_count"] == 3
        assert house["totals_complete"] is False
        assert len(house["unknown_units"]) == 2
        assert house["outdoor_air_temperature"] == 7.4
        assert house["outdoor_temperature_entity_id"] == resolve_unit_entity_ids(
            hass, _entry.entry_id, "slave_2"
        ).get("outdoor_air_temperature")
        codes = {a["code"] for a in house["alerts"]}
        assert {"gateway_offline", "unit_offline", "unit_error", "unit_frost", "unit_filter"} <= (
            codes
        )

        # Room lookup by key, name, device_id, entity_id, and missing
        by_name = build_room_overview_response(hass, unit="living room")
        assert by_name["found"] is True
        assert by_name["write_status"] == "pending"
        assert by_name["unit_key"] == "slave_2"
        supply_eid = resolve_unit_entity_ids(hass, _entry.entry_id, "slave_2").get("supply_level")
        assert supply_eid is not None
        by_eid = build_room_overview_response(hass, entity_id=supply_eid)
        assert by_eid["unit_key"] == "slave_2"
        dev_id = house["units"][0]["device_id"]
        assert dev_id is not None
        assert build_room_overview_response(hass, unit=dev_id)["unit_key"] == "slave_2"
        assert build_room_overview_response(hass, unit="nonexistent")["found"] is False
        assert build_room_overview_response(hass)["found"] is False
        assert build_room_overview_response(hass, entity_id="sensor.missing")["found"] is False
        assert build_room_overview_response(hass, unit="slave_3")["write_status"] is None

        # Single-unit default resolution, gateway connected, complete totals, and empty registries
        unloaded = MockConfigEntry(domain=DOMAIN, title="Unloaded", data={CONF_PORT: "/dev/null"})
        unloaded.add_to_hass(hass)
        single_room = RoomConfig(key="slave_5", name="Office", profile="ii_plain", slave=5)
        single_state = RoomState(supply_air_flow=30, extract_air_flow=30).with_read_health(
            "flow", fresh
        )
        coord.rooms = [single_room]
        coord._rooms_by_key = {single_room.key: single_room}
        coord._runtimes[single_room.key] = coord._runtimes["slave_2"]
        coord.data = {single_room.key: single_state}
        coord.client.transport_diagnostics = lambda: {}
        assert build_house_overview_response(hass, language="en")["gateway_connected"] is None
        coord.client.transport_diagnostics = lambda: {"seconds_since_any_answer": 5.0}
        single_house = build_house_overview_response(hass, language="en")
        assert single_house["gateway_connected"] is True
        assert single_house["totals_complete"] is True
        assert single_house["total_airflow_balance"] == 0
        assert single_house["outdoor_air_temperature"] is None
        assert single_house["outdoor_temperature_entity_id"] is None
        assert build_room_overview_response(hass)["unit_key"] == "slave_5"
        with patch.object(coord, "unit_display_name", return_value="Renamed Office"):
            assert build_room_overview_response(hass, unit="renamed office")["unit_key"] == (
                "slave_5"
            )
        # Room with no registered entities still builds clean custom room card section.
        assert build_section_config(hass, section="room", unit="slave_5")["cards"][0]["type"] == (
            "custom:meltem-room-card"
        )
        # Single-unit overview renders the 2-column room layout directly with no redundant subview.
        single_dash = build_dashboard_config(hass, language="en")
        assert [v["path"] for v in single_dash["views"]] == ["overview", MAINTENANCE_VIEW_PATH]
        assert single_dash["views"][0]["max_columns"] == 2
        assert len(single_dash["views"][0]["sections"]) == 2
        assert [c["type"] for c in single_dash["views"][0]["sections"][0]["cards"]] == [
            "custom:meltem-room-card"
        ]
        assert single_dash["views"][0]["sections"][0]["cards"][0]["layout"] == "full"
        assert "navigation_path" not in single_dash["views"][0]["sections"][0]["cards"][0]
        assert [c["type"] for c in single_dash["views"][0]["sections"][1]["cards"]] == [
            "custom:meltem-climate-chart-card"
        ]
        assert single_dash["views"][0]["sections"][1]["cards"][0]["compact_title"] is True
        assert "room_navigation_enabled" not in single_dash["views"][1]["sections"][0]["cards"][0]
        # Restore multi-room coordinator for subsequent assertions
        coord.rooms = rooms
        coord._rooms_by_key = {r.key: r for r in rooms}
        coord.data = {"slave_2": living_state, "slave_3": offline_state, "slave_4": RoomState()}

        # Dashboard, view, and section strategies
        full_dash = build_dashboard_config(hass, language="de")
        assert full_dash["title"] == "Meltem Lüftung"
        assert full_dash["views"][0]["max_columns"] == 3
        assert full_dash["views"][0]["show_icon_and_title"] is True
        assert full_dash["views"][1]["show_icon_and_title"] is True
        assert full_dash["views"][2]["show_icon_and_title"] is True
        assert full_dash["views"][0]["sections"][0]["column_span"] == 3
        assert full_dash["views"][0]["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-house-control-card"
        )
        assert (
            full_dash["views"][0]["sections"][0]["cards"][0]["cross_ventilation_path"]
            == CROSS_VENTILATION_VIEW_PATH
        )
        assert full_dash["views"][0]["sections"][0]["cards"][0]["room_navigation_enabled"] is True
        assert full_dash["views"][0]["sections"][1]["cards"][0]["type"] == (
            "custom:meltem-room-card"
        )
        assert full_dash["views"][0]["sections"][1]["cards"][0]["layout"] == "compact"
        assert full_dash["views"][0]["sections"][1]["cards"][0]["kpi_mode"] == "overview"
        assert full_dash["views"][1]["path"] == CLIMATE_VIEW_PATH
        assert full_dash["views"][1]["title"] == "Klima & WRG"
        assert full_dash["views"][1]["max_columns"] == 2
        assert full_dash["views"][1]["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-climate-chart-card"
        )
        assert full_dash["views"][2]["path"] == MAINTENANCE_VIEW_PATH
        assert full_dash["views"][3]["path"] == CROSS_VENTILATION_VIEW_PATH
        assert full_dash["views"][3]["subview"] is True
        assert "show_icon_and_title" not in full_dash["views"][3]
        assert full_dash["views"][3]["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-cross-ventilation-card"
        )
        cv_chart = full_dash["views"][3]["sections"][1]["cards"][0]
        assert cv_chart["type"] == "custom:meltem-climate-chart-card"
        assert cv_chart["scope"] == "house"
        assert "unit" not in cv_chart
        assert cv_chart["default_metric"] == "temp"
        assert cv_chart["show_unit_selector"] is True
        assert (
            len(full_dash["views"]) == 7
        )  # overview + climate + maintenance + cross-vent subview + 3 room subviews
        room_view = build_view_config(hass, view="room", unit="slave_2")
        assert room_view["subview"] is True
        assert room_view["path"] == "room-slave-2"
        assert room_view["sections"][0]["cards"][0]["type"] == "custom:meltem-room-card"
        assert room_view["sections"][0]["cards"][0]["layout"] == "full"
        assert room_view["sections"][0]["cards"][0]["kpi_mode"] == "air_quality"
        assert "show_kpis" not in room_view["sections"][0]["cards"][0]
        assert room_view["sections"][0]["cards"][1]["type"] == "custom:meltem-unit-settings-card"
        assert room_view["sections"][0]["cards"][1]["show_profile_badge"] is False
        assert room_view["sections"][0]["cards"][1]["show_unit_badge"] is False
        assert len(room_view["sections"][0]["cards"]) == 2
        assert room_view["sections"][1]["cards"][0]["type"] == "custom:meltem-heat-recovery-card"
        assert room_view["sections"][1]["cards"][0]["show_unit_badge"] is False
        assert room_view["sections"][1]["cards"][1]["type"] == "custom:meltem-climate-chart-card"
        assert room_view["sections"][1]["cards"][1]["show_profile_badge"] is False
        assert room_view["sections"][1]["cards"][1]["compact_title"] is True
        assert len(room_view["sections"][1]["cards"]) == 2
        plain_room_view = build_view_config(hass, view="room", unit="slave_4")
        assert [c["type"] for c in plain_room_view["sections"][0]["cards"]] == [
            "custom:meltem-room-card"
        ]
        assert "show_kpis" not in plain_room_view["sections"][0]["cards"][0]
        assert "kpi_mode" not in plain_room_view["sections"][0]["cards"][0]
        assert [c["type"] for c in plain_room_view["sections"][1]["cards"]] == [
            "custom:meltem-climate-chart-card"
        ]
        assert build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH)["path"] == (
            CROSS_VENTILATION_VIEW_PATH
        )
        assert build_view_config(hass, view=CLIMATE_VIEW_PATH)["path"] == CLIMATE_VIEW_PATH
        assert build_view_config(hass, view="overview")["path"] == "overview"
        assert build_section_config(hass, section="cross_ventilation")["cards"][0]["type"] == (
            "custom:meltem-cross-ventilation-card"
        )
        assert build_section_config(hass, section="hrv", unit="slave_2")["cards"][0]["type"] == (
            "custom:meltem-heat-recovery-card"
        )
        assert build_section_config(hass, section="hrv", unit="nope")["cards"][0]["type"] == (
            "markdown"
        )
        assert build_section_config(hass, section="climate_chart", unit="slave_2")["cards"][0][
            "type"
        ] == ("custom:meltem-climate-chart-card")
        assert build_section_config(hass, section="climate_chart")["cards"][0]["scope"] == "house"
        assert build_section_config(hass, section="climate_chart", unit="nope")["cards"][0][
            "type"
        ] == ("markdown")
        assert build_section_config(hass, section="climate_matrix")["cards"][0]["type"] == (
            "custom:meltem-climate-matrix-card"
        )
        assert build_section_config(hass, section="unit_settings", unit="slave_2")["cards"][0][
            "type"
        ] == ("custom:meltem-unit-settings-card")
        assert build_section_config(hass, section="unit_settings", unit="nope")["cards"][0][
            "type"
        ] == ("markdown")
        room_section_card = build_section_config(hass, section="room", unit="slave_2")["cards"][0]
        assert room_section_card["type"] == "custom:meltem-room-card"
        assert "navigation_path" not in room_section_card
        assert build_section_config(hass, section="room", unit="nope")["cards"][0]["type"] == (
            "markdown"
        )
        house_section_card = build_section_config(hass, section="house")["cards"][0]
        assert house_section_card["type"] == "custom:meltem-house-control-card"
        assert "room_navigation_enabled" not in house_section_card
        assert "cross_ventilation_path" not in house_section_card

        # Register and invoke WebSocket handlers
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        for cmd in (
            WS_TYPE_DASHBOARD_CONFIG,
            WS_TYPE_HOUSE_OVERVIEW,
            WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
            WS_TYPE_ROOM_OVERVIEW,
            WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
            WS_TYPE_CROSS_VENTILATION,
            WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
            WS_TYPE_CLIMATE_HISTORY_META,
            WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
            WS_TYPE_UNIT_SETTINGS,
            WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
        ):
            assert cmd in ws_handlers

        conn = _FakeWsConnection()
        dash_handler = ws_handlers[WS_TYPE_DASHBOARD_CONFIG][0]
        dash_handler(hass, conn, {"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG})
        dash_handler(hass, conn, {"id": 2, "type": WS_TYPE_DASHBOARD_CONFIG, "view": "room"})
        dash_handler(hass, conn, {"id": 3, "type": WS_TYPE_DASHBOARD_CONFIG, "section": "house"})
        assert len(conn.results) == 3

        house_handler = ws_handlers[WS_TYPE_HOUSE_OVERVIEW][0]
        house_handler(hass, conn, {"id": 4, "type": WS_TYPE_HOUSE_OVERVIEW, "language": "de"})
        assert conn.results[-1][1]["language"] == "de"

        cv_handler = ws_handlers[WS_TYPE_CROSS_VENTILATION][0]
        cv_handler(hass, conn, {"id": 6, "type": WS_TYPE_CROSS_VENTILATION, "language": "de"})
        assert conn.results[-1][1]["found"] is True
        assert len(conn.results[-1][1]["units"]) == 3

        sub_handler = ws_handlers[WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW][0]
        sub_handler(
            hass,
            conn,
            {"id": 5, "type": WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, "unit": "slave_2"},
        )
        assert 5 in conn.subscriptions
        conn.subscriptions[5]()

        cv_sub_handler = ws_handlers[WS_TYPE_SUBSCRIBE_CROSS_VENTILATION][0]
        cv_sub_handler(
            hass,
            conn,
            {"id": 7, "type": WS_TYPE_SUBSCRIBE_CROSS_VENTILATION, "language": "en"},
        )
        assert 7 in conn.subscriptions
        conn.subscriptions[7]()

    async def test_phase2_cross_vent_thermal_alerts_and_telemetry(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        voc_room = RoomConfig(key="slave_2", name="Living", profile="ii_fc_voc", slave=2)
        bath_room = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)

        voc_state = RoomState(
            supply_air_flow=50,
            extract_air_flow=0,
            extract_air_temperature=22.0,
            supply_air_temperature=19.5,
            outdoor_air_temperature=5.0,
            humidity_extract_air=55,
            humidity_supply_air=42,
            absolute_humidity_extract_air=10.6,
            absolute_humidity_supply_air=7.1,
            co2_extract_air=920,
            voc_supply_air=310,
            voc_extract_air=420,
            operation_mode="unbalanced",
            device_fault=True,
            value_error_status=True,
            days_until_filter_change=25,
            filter_change_due=False,
        )
        for group in (
            "flow",
            "flow_control",
            "intensive",
            "status",
            "temperature",
            "air_quality",
            "filter",
            "device_fault",
            "value_error",
        ):
            voc_state = voc_state.with_read_health(group, fresh)

        bath_state = RoomState(
            supply_air_flow=0,
            extract_air_flow=50,
            operation_mode="unbalanced",
        ).with_read_health("flow", fresh)

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[voc_room, bath_room],
            states={"slave_2": voc_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 3.0},
        )
        # Register optional enabled entities on room & gateway to exercise opt-in telemetry.
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        gw_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry.entry_id), entry.entry_id)
        room_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert gw_dev is not None and room_dev is not None

        for key in ("voc_extract_air", "device_fault", "value_error_status"):
            ent_reg.async_get_or_create(
                "sensor" if key == "voc_extract_air" else "binary_sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=room_dev.id,
            )
        for gw_key in (
            "gateway_heat_recovery_power",
            "gateway_heat_recovery_energy",
            "gateway_heat_loss_power",
            "gateway_heat_loss_energy",
        ):
            ent = ent_reg.async_get_or_create(
                "sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_{gw_key}",
                config_entry=entry,
                device_id=gw_dev.id,
            )
            if gw_key == "gateway_heat_recovery_energy":
                hass.states.async_set(ent.entity_id, "12.4")
            elif gw_key == "gateway_heat_loss_energy":
                hass.states.async_set(ent.entity_id, "bad-value")
            elif gw_key == "gateway_heat_loss_power":
                hass.states.async_set(ent.entity_id, "140.0")

        # Mark data_health stale on slave_2 and record a failed write with error detail.
        stale = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        coord.data["slave_2"] = voc_state.with_read_health("hours", stale)
        coord.write_confirmations.record_pending(
            "slave_2", "operation_mode", "automatic", baseline=fresh
        )
        coord.write_confirmations.set_status("slave_2", "operation_mode", "failed", error="busy")
        coord.write_confirmations.record_pending("slave_2", "preset_mode", "high", baseline=fresh)
        coord.write_confirmations.set_status(
            "slave_2", "preset_mode", "confirmed", actual_value="high"
        )

        house = build_house_overview_response(hass, language="en")
        assert house["max_common_airflow"] == 97
        assert house["active_cross_ventilation"] == {
            "active": True,
            "supply_units": ["Living"],
            "extract_units": ["Bath"],
            "supply_flow": 50,
            "extract_flow": 50,
        }
        assert house["heat_recovery_energy_kwh"] == 12.4
        assert house["heat_loss_energy_kwh"] is None
        assert house["heat_loss_power_w"] == 140.0
        # Fallback in-memory power returns 0.0 when one-sided flow has 0 W recovery.
        assert house["heat_recovery_power_w"] == 0.0
        alert_codes = {a["code"] for a in house["alerts"]}
        assert {"unit_device_fault", "unit_value_error", "unit_data_health"} <= alert_codes

        room_payload = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_payload["device_id"] == room_dev.id
        assert room_payload["write_status"] == "failed"
        assert room_payload["write_status_detail"] == "busy"
        assert room_payload["sensor_control_options"] == [
            "humidity_control",
            "co2_control",
            "automatic",
        ]
        assert room_payload["preset_options"] == ["low", "medium", "high"]
        assert room_payload["supports_voc"] is True
        assert room_payload["co2_extract_air"] == 920
        assert room_payload["voc_supply_air"] == 310
        assert room_payload["voc_extract_air"] == 420
        assert room_payload["dehumidification_possible"] is True
        assert room_payload["heat_recovery_status"] == "fans_stopped"
        assert room_payload["heat_recovery_efficiency"] is None

        # Balanced flow yields finite HRV efficiency and disables active cross-ventilation.
        balanced_voc = voc_state.with_read_health("flow", fresh)
        from dataclasses import replace

        balanced_voc = replace(balanced_voc, supply_air_flow=40, extract_air_flow=40)
        coord.data["slave_2"] = balanced_voc
        coord.data["slave_3"] = replace(bath_state, supply_air_flow=35, extract_air_flow=35)
        room_balanced = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_balanced["heat_recovery_status"] == "ok"
        assert room_balanced["heat_recovery_efficiency"] is not None
        assert build_house_overview_response(hass)["active_cross_ventilation"]["active"] is False
        # Pending cross-ventilation levels also trigger the active banner immediately.
        coord._writes.levels_overlay.set("slave_2", (45, 0))
        coord._writes.levels_overlay.set("slave_3", (0, 45))
        pending_cv = build_house_overview_response(hass)["active_cross_ventilation"]
        assert pending_cv["active"] is True
        assert pending_cv["supply_flow"] == 45
        assert pending_cv["extract_flow"] == 45
        coord._writes.levels_overlay.clear("slave_2")
        coord._writes.levels_overlay.clear("slave_3")

        # Missing temperature group reports missing_readings HRV status when unit is available.
        coord.data["slave_2"] = RoomState(supply_air_flow=40, extract_air_flow=40).with_read_health(
            "flow", fresh
        )
        missing_hrv = build_room_overview_response(hass, unit="slave_2", language="en")
        assert missing_hrv["heat_recovery_status"] == "missing_readings"
        assert build_house_overview_response(hass)["heat_recovery_power_w"] is None

        # Plain profile without operation_mode / preset_mode / HRV sensors.
        plain_only = RoomConfig(
            key="slave_6",
            name="Storage",
            profile="s_plain",
            slave=6,
            supported_entity_keys=frozenset({"supply_level", "extract_level"}),
        )
        coord.rooms.append(plain_only)
        coord._rooms_by_key[plain_only.key] = plain_only
        coord._runtimes[plain_only.key] = coord._runtimes["slave_2"]
        coord.data[plain_only.key] = RoomState()
        plain_payload = build_room_overview_response(hass, unit="slave_6", language="en")
        assert plain_payload["sensor_control_options"] == []
        assert plain_payload["preset_options"] == []
        assert plain_payload["heat_recovery_status"] is None

        # Unloaded update_success=False returns None for optional thermal power fallback.
        coord.last_update_success = False
        assert build_house_overview_response(hass)["heat_recovery_power_w"] is None

    async def test_phase3_cross_vent_and_room_hrv_opt_in_telemetry(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.util import dt as dt_util

        from custom_components.meltem_ventilation.services import _distribute_airflow

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)

        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            outdoor_air_temperature=4.5,
            extract_air_temperature=21.5,
            supply_air_temperature=19.5,
            exhaust_temperature=6.7,
            humidity_extract_air=52,
            humidity_supply_air=38,
            co2_extract_air=800,
            frost_protection_active=True,
        )
        for grp in ("flow", "status", "temperature", "air_quality"):
            living_state = living_state.with_read_health(grp, fresh)
        bath_state = RoomState(
            supply_air_flow=35,
            extract_air_flow=35,
            exhaust_temperature=9.0,
        ).with_read_health("flow", fresh)

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # Disabled-by-default room thermal sensors stay strictly opt-in (None).
        room_default = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_default["supports_hrv"] is True
        assert room_default["exhaust_temperature"] == 6.7
        assert room_default["heat_recovery_power_w"] is None
        assert room_default["heat_recovery_energy_kwh"] is None
        assert room_default["heat_loss_power_w"] is None
        assert room_default["heat_loss_energy_kwh"] is None

        # Enable room thermal entities -> power falls back to in-memory math, energy reads HA state.
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        room_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert room_dev is not None
        for key in (
            "heat_recovery_power",
            "heat_recovery_energy",
            "heat_loss_power",
            "heat_loss_energy",
        ):
            ent = ent_reg.async_get_or_create(
                "sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=room_dev.id,
            )
            if key == "heat_recovery_energy":
                hass.states.async_set(ent.entity_id, "18.4")
            elif key == "heat_loss_power":
                hass.states.async_set(ent.entity_id, "27.5")

        room_enabled = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_enabled["heat_recovery_power_w"] == 204.0
        assert room_enabled["heat_recovery_energy_kwh"] == 18.4
        assert room_enabled["heat_loss_power_w"] == 27.5
        assert room_enabled["heat_loss_energy_kwh"] is None

        # When temperature read group is missing, fallback thermal power is None.
        coord.data["slave_2"] = RoomState(supply_air_flow=40, extract_air_flow=40).with_read_health(
            "flow", fresh
        )
        assert build_room_overview_response(hass, unit="slave_2")["heat_recovery_power_w"] is None
        coord.data["slave_2"] = living_state

        # Cross-ventilation studio payload reflects frost lock, climate context, and max_common.
        cv = build_cross_ventilation_response(hass, language="de")
        assert cv["found"] is True
        assert cv["max_common_airflow"] == 97
        assert cv["outdoor_air_temperature"] == 4.5
        assert cv["gateway_connected"] is True
        assert cv["units"][0]["frost_protection_active"] is True
        assert cv["units"][0]["extract_air_temperature"] == 21.5
        assert cv["units"][0]["humidity_extract_air"] == 52
        assert cv["units"][0]["co2_extract_air"] == 800
        assert cv["units"][1]["extract_air_temperature"] is None
        assert cv["units"][1]["humidity_extract_air"] is None
        assert cv["units"][1]["co2_extract_air"] is None

        # Verify shared parity vectors matching frontend/tests/cross_vent_card.test.ts.
        assert _distribute_airflow(91, [97, 100]) == [45, 46]
        assert _distribute_airflow(91, [100, 97]) == [46, 45]
        assert _distribute_airflow(100, [97, 97, 97]) == [34, 33, 33]
        assert _distribute_airflow(195, [97, 100]) == [97, 98]
        assert _distribute_airflow(101, [97, 100, 100]) == [33, 34, 34]

    async def test_phase4_climate_chart_and_unit_settings(self, hass: HomeAssistant) -> None:
        from homeassistant.util import dt as dt_util

        # Unloaded integration returns calm found=False payloads without touching Modbus.
        assert build_climate_history_meta_response(hass)["found"] is False
        assert build_climate_history_meta_response(hass, scope="house")["scope"] == "house"
        assert build_unit_settings_response(hass)["found"] is False
        assert build_view_config(hass, view=CLIMATE_VIEW_PATH)["sections"][0]["cards"][0][
            "type"
        ] == ("markdown")

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)

        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=35,
            outdoor_air_temperature=4.5,
            extract_air_temperature=21.5,
            supply_air_temperature=19.5,
            exhaust_temperature=6.7,
            humidity_extract_air=54,
            humidity_supply_air=40,
            co2_extract_air=860,
            humidity_starting_point=60,
            humidity_min_level=20,
            humidity_max_level=70,
            co2_starting_point=800,
            co2_min_level=20,
            co2_max_level=80,
        )
        for grp in ("flow", "temperature", "air_quality", "control_settings"):
            living_state = living_state.with_read_health(grp, fresh)
        bath_state = RoomState(supply_air_flow=30, extract_air_flow=30).with_read_health(
            "flow", fresh
        )

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        living_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        bath_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_3"), entry.entry_id)
        assert living_dev is not None and bath_dev is not None

        for key in (
            "supply_air_flow",
            "extract_air_flow",
            "supply_air_temperature",
            "outdoor_air_temperature",
            "co2_extract_air",
            "humidity_extract_air",
            "heat_recovery_efficiency",
        ):
            ent_reg.async_get_or_create(
                "sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
            )
        for key in (
            "humidity_starting_point",
            "humidity_min_level",
            "humidity_max_level",
            "co2_starting_point",
            "co2_min_level",
            "co2_max_level",
        ):
            ent_reg.async_get_or_create(
                "number",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
            )

        # Multi-unit default chart scope resolves to house with complete live totals.
        house_meta = build_climate_history_meta_response(hass, language="de")
        assert house_meta["found"] is True
        assert house_meta["scope"] == "house"
        assert house_meta["live"]["supply_air_flow"] == 70.0
        assert house_meta["live"]["extract_air_flow"] == 65.0
        assert house_meta["live"]["airflow_balance"] == 5.0
        assert "supply_air_flow" in house_meta["entities"]
        assert len(house_meta["available_units"]) == 2

        # Room scope resolves entity map, live readings, and thresholds.
        room_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_2", language="en"
        )
        assert room_meta["found"] is True
        assert room_meta["scope"] == "room"
        assert room_meta["humidity_starting_point"] == 60
        assert room_meta["co2_starting_point"] == 800
        assert room_meta["live"]["co2_extract_air"] == 860.0
        assert room_meta["live"]["heat_recovery_efficiency"] is not None
        assert build_climate_history_meta_response(hass, scope="room", unit="missing")["found"] is (
            False
        )

        # Unit settings payload surfaces curves, write confirmation, and strictly opt-in external input.
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:humidity_starting_point", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:humidity_starting_point", "confirmed", actual_value=60
        )
        coord._optional_reads.store_external_input_value("slave_2", "external_input_level", 70)

        settings_default = build_unit_settings_response(hass, unit="slave_2", language="en")
        assert settings_default["found"] is True
        assert settings_default["operation_mode"] is None
        assert settings_default["supports_humidity_control"] is True
        assert settings_default["supports_co2_control"] is True
        assert settings_default["device_url"] == f"/config/devices/device/{living_dev.id}"
        assert settings_default["humidity_settings"][0]["value"] == 60
        assert settings_default["humidity_settings"][0]["write_status"] == "confirmed"
        # External input stays strictly opt-in (disabled -> value hidden even if cached).
        assert settings_default["external_input_enabled"] is False
        assert settings_default["external_input_settings"][0]["value"] is None

        # Enabling one external input entity on plain unit exposes it & adds settings card to room subview.
        ent_reg.async_get_or_create(
            "number",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_slave_3_external_input_level",
            config_entry=entry,
            device_id=bath_dev.id,
        )
        coord.set_external_input_enabled("slave_3", "external_input_level", True)
        coord._optional_reads.store_external_input_value("slave_3", "external_input_level", 60)
        coord.write_confirmations.record_pending(
            "slave_3", "external_input:external_input_level", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_3", "external_input:external_input_level", "failed", error="bus busy"
        )
        bath_settings = build_unit_settings_response(hass, unit="slave_3", language="en")
        assert bath_settings["supports_humidity_control"] is False
        assert bath_settings["external_input_enabled"] is True
        assert bath_settings["external_input_settings"][0]["value"] == 60
        assert bath_settings["external_input_settings"][0]["write_status"] == "failed"
        assert bath_settings["external_input_settings"][0]["write_status_detail"] == "bus busy"

        bath_subview = build_view_config(hass, view="room", unit="slave_3")
        assert [c["type"] for c in bath_subview["sections"][0]["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-unit-settings-card",
        ]

        # Single climate-capable unit builds 2-column HRV + Climate Chart view:
        # full dashboard enables room_navigation_enabled & chart_sync_enabled; standalone view keeps chart_sync only.
        full_dash_one_climate = build_dashboard_config(hass, language="en")
        dash_one_climate = next(
            v for v in full_dash_one_climate["views"] if v["path"] == CLIMATE_VIEW_PATH
        )
        dash_hrv_card = dash_one_climate["sections"][0]["cards"][0]
        assert dash_hrv_card["type"] == "custom:meltem-heat-recovery-card"
        assert dash_hrv_card["room_navigation_enabled"] is True
        assert dash_hrv_card["chart_sync_enabled"] is True
        one_climate_view = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        hrv_card = one_climate_view["sections"][0]["cards"][0]
        assert hrv_card["type"] == "custom:meltem-heat-recovery-card"
        assert "room_navigation_enabled" not in hrv_card
        assert hrv_card["chart_sync_enabled"] is True
        assert one_climate_view["sections"][1]["cards"][0]["type"] == (
            "custom:meltem-climate-chart-card"
        )

        # Plain-only coordinator builds a History view with house/room airflow chart.
        coord.rooms = [bath]
        coord._rooms_by_key = {bath.key: bath}
        plain_climate = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert plain_climate["title"] == "History"
        assert plain_climate["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-climate-chart-card"
        )
        assert plain_climate["sections"][0]["cards"][0]["scope"] == "room"
        # Single-unit default climate_history_meta resolves to that room directly.
        assert build_climate_history_meta_response(hass)["scope"] == "room"
        # Missing flow marks house totals incomplete (None).
        coord.rooms = [living, bath]
        coord._rooms_by_key = {living.key: living, bath.key: bath}
        coord.data["slave_3"] = RoomState()
        assert (
            build_climate_history_meta_response(hass, scope="house")["live"]["supply_air_flow"]
            is None
        )

        # Exercise Phase 4 WS commands + subscriptions.
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        conn = _FakeWsConnection()
        ws_handlers[WS_TYPE_CLIMATE_HISTORY_META][0](
            hass,
            conn,
            {"id": 11, "type": WS_TYPE_CLIMATE_HISTORY_META, "scope": "room", "unit": "slave_2"},
        )
        assert conn.results[-1][1]["unit_key"] == "slave_2"
        ws_handlers[WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META][0](
            hass,
            conn,
            {"id": 12, "type": WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META, "scope": "house"},
        )
        assert 12 in conn.subscriptions
        conn.subscriptions[12]()

        ws_handlers[WS_TYPE_UNIT_SETTINGS][0](
            hass,
            conn,
            {"id": 13, "type": WS_TYPE_UNIT_SETTINGS, "unit": "slave_2"},
        )
        assert conn.results[-1][1]["unit_key"] == "slave_2"
        ws_handlers[WS_TYPE_SUBSCRIBE_UNIT_SETTINGS][0](
            hass,
            conn,
            {"id": 14, "type": WS_TYPE_SUBSCRIBE_UNIT_SETTINGS, "unit": "slave_2"},
        )
        assert 14 in conn.subscriptions
        conn.subscriptions[14]()

    async def test_climate_chart_voc_operation_mode_and_multi_climate_view(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        office = RoomConfig(key="slave_5", name="Office", profile="ii_fc_voc", slave=5)

        living_state = RoomState(
            supply_air_flow=40, extract_air_flow=40, operation_mode="manual"
        ).with_read_health("flow", fresh)
        office_state = RoomState(
            supply_air_flow=35,
            extract_air_flow=35,
            operation_mode="co2_control",
            voc_supply_air=420,
            voc_extract_air=390,
        )
        for grp in ("flow", "flow_control", "air_quality"):
            office_state = office_state.with_read_health(grp, fresh)

        entry, _coord = _attach_loaded_entry(
            hass,
            rooms=[living, office],
            states={"slave_2": living_state, "slave_5": office_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        office_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_5"), entry.entry_id)
        assert office_dev is not None
        ent_reg.async_get_or_create(
            "sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_slave_5_voc_supply_air",
            config_entry=entry,
            device_id=office_dev.id,
        )

        voc_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_5", language="en"
        )
        assert voc_meta["operation_mode"] == "co2_control"
        assert voc_meta["live"]["voc_supply_air"] == 420.0
        # Disabled-by-default voc_extract_air stays strictly opt-in until registered/enabled.
        assert "voc_extract_air" not in voc_meta["live"]
        assert "voc_supply_air" in voc_meta["entities"]

        # Enabling voc_extract_air exposes it cleanly in live & entities.
        ent_reg.async_get_or_create(
            "sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_slave_5_voc_extract_air",
            config_entry=entry,
            device_id=office_dev.id,
        )
        voc_meta_both = build_climate_history_meta_response(
            hass, scope="room", unit="slave_5", language="en"
        )
        assert voc_meta_both["live"]["voc_extract_air"] == 390.0

        # Multi-climate view sets room_navigation_enabled & chart_sync_enabled on HRV cards in full dashboard,
        # while standalone view strategy omits dead relative room navigation.
        full_dash_climate = build_dashboard_config(hass, language="en")
        dash_climate_view = next(
            v for v in full_dash_climate["views"] if v["path"] == CLIMATE_VIEW_PATH
        )
        dash_hrv_cards = [
            sec["cards"][0]
            for sec in dash_climate_view["sections"][1:]
            if sec["cards"][0]["type"] == "custom:meltem-heat-recovery-card"
        ]
        assert len(dash_hrv_cards) == 2
        assert all(c["room_navigation_enabled"] is True for c in dash_hrv_cards)
        assert all(c["chart_sync_enabled"] is True for c in dash_hrv_cards)

        climate_view = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        hrv_cards = [
            sec["cards"][0]
            for sec in climate_view["sections"][1:]
            if sec["cards"][0]["type"] == "custom:meltem-heat-recovery-card"
        ]
        assert len(hrv_cards) == 2
        assert all("room_navigation_enabled" not in c for c in hrv_cards)
        assert all(c["chart_sync_enabled"] is True for c in hrv_cards)

    async def test_filter_maintenance_system_health_and_dashboard(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.helpers.dispatcher import async_dispatcher_connect
        from homeassistant.util import dt as dt_util

        from custom_components.meltem_ventilation.const import (
            CONF_CONNECTION_TYPE,
            CONF_HOST,
            CONF_NETWORK_PORT,
            CONNECTION_MODBUS_TCP,
            CONNECTION_RTU_OVER_TCP,
        )
        from custom_components.meltem_ventilation.cumulative_diagnostics import (
            CumulativeDiagnostics,
        )
        from custom_components.meltem_ventilation.frontend.const import SIGNAL_FRONTEND_UPDATE
        from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
        from custom_components.meltem_ventilation.models import (
            GatewayRfStatistics,
            RoomReadError,
        )

        # Unloaded integration returns found=False and empty maintenance view cleanly.
        unloaded_filters = build_filter_maintenance_response(hass, language="de")
        assert unloaded_filters["found"] is False
        assert unloaded_filters["filters"] == []
        unloaded_health = build_system_health_response(hass, language="de")
        assert unloaded_health["found"] is False
        assert unloaded_health["gateway"] is None
        assert unloaded_health["cumulative"]["any_enabled"] is False
        assert (
            build_view_config(hass, view=MAINTENANCE_VIEW_PATH)["sections"][0]["cards"][0]["type"]
            == "markdown"
        )

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        port_path = "/dev/serial/by-id/usb-meltem"
        stale_health = ReadHealth(
            last_attempt=ts,
            last_successful_read=None,
            consecutive_failures=3,
            last_error=f"Timeout on {port_path} R00A002",
            last_error_timed_out=False,
        )
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_f", slave=3)
        hall = RoomConfig(key="slave_4", name="Hall", profile="ii_plain", slave=4)

        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            days_until_filter_change=140,
            filter_change_due=False,
            operating_hours=1200,
            fan_motor_hours=1100,
            rf_signal_strength=-43,
            rf_last_seen_age_seconds=12,
            rf_comm_status=False,
            device_fault=False,
            value_error_status=False,
        )
        for grp in (
            "flow",
            "status",
            "filter",
            "hours",
            "fan_hours",
            "rf_last_seen",
            "rf_signal",
            "device_fault",
            "value_error",
        ):
            living_state = living_state.with_read_health(grp, fresh)

        bath_state = (
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                days_until_filter_change=0,
                filter_change_due=True,
            )
            .with_read_health("flow", fresh)
            .with_read_health("filter", fresh)
            .with_read_health("temperature", stale_health)
        )

        hall_state = RoomState(supply_air_flow=20, extract_air_flow=20).with_read_health(
            "flow", fresh
        )

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bath, hall],
            states={"slave_2": living_state, "slave_3": bath_state, "slave_4": hall_state},
            transport_diag={
                "seconds_since_any_answer": 3.0,
                "last_answer_timestamp": ts.timestamp(),
                "mean_response_time_ms": 44.6,
                "request_success_rate": 98.7,
                "request_sample_count": 50,
                "consecutive_timeouts": 1,
                "link_recycles": 2,
            },
        )
        coord._last_job_error = MeltemModbusError(f"Lost {port_path} R00A002")
        coord._scheduler.backoff_seconds = 15.0
        coord.room_runtime("slave_3").last_read_error = RoomReadError(
            f"Error on {port_path} R00A003", ts
        )
        coord.write_confirmations.record_pending(
            "slave_3", "airflow_levels", (30, 30), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_3", "airflow_levels", "failed", error=f"Port {port_path} busy"
        )
        coord.write_confirmations.record_pending("slave_3", "preset_mode", "low", baseline=fresh)
        coord.write_confirmations.set_status(
            "slave_3", "preset_mode", "confirmed", actual_value="low"
        )

        # Populate optional gateway caches; disabled-by-default ones must stay hidden until enabled.
        coord.optional_gateway_reads["connected_devices"].store_value(3)
        coord.optional_gateway_reads["uptime"].store_value(86_400 * 10)
        coord.optional_gateway_reads["rf_statistics"].store_value(
            GatewayRfStatistics(25, 19, 0.35, 0.22)
        )
        cum = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        cum.record_request("success")
        cum.record_request("no_answer")
        coord.cumulative_diagnostics = cum

        # Before enabling optional entities: opt-in gateway, unit, filter hours, and cumulative metrics stay None.
        filters_default = build_filter_maintenance_response(hass, language="en")
        assert filters_default["found"] is True
        assert "gateway" not in filters_default
        assert [f["name"] for f in filters_default["filters"]] == [
            "Bath",
            "Living",
            "Hall",
        ]
        assert filters_default["filters"][1]["operating_hours"] is None
        assert filters_default["filters"][1]["fan_motor_hours"] is None

        health_default = build_system_health_response(hass, language="en")
        assert health_default["found"] is True
        assert "filters" not in health_default
        assert health_default["gateway"] is not None
        gw_default = health_default["gateway"]
        assert gw_default["connected"] is True
        assert gw_default["connection_type"] == "serial"
        assert gw_default["mean_response_time_ms"] == 44.6
        assert gw_default["request_success_rate"] == 98.7
        assert gw_default["backoff_seconds"] == 15.0
        assert gw_default["last_job_error"] is not None
        assert port_path not in gw_default["last_job_error"]
        assert "R00A002" not in gw_default["last_job_error"]
        assert gw_default["uptime_days"] is None
        assert gw_default["rf_load_current_hour"] is None
        assert gw_default["rf_messages_current_hour"] is None
        assert gw_default["reported_device_count"] is None
        assert health_default["cumulative"]["any_enabled"] is False
        assert health_default["cumulative"]["modbus_attempts_total"] is None
        assert health_default["units"][0]["rf_signal_strength"] is None
        # Redaction applies to room errors, read-group errors, and write errors.
        bath_unit = next(u for u in health_default["units"] if u["key"] == "slave_3")
        assert bath_unit["last_room_error"] is not None
        assert port_path not in bath_unit["last_room_error"]
        assert "R00A003" not in bath_unit["last_room_error"]
        assert [w["status"] for w in bath_unit["recent_writes"]] == ["failed", "confirmed"]
        assert bath_unit["recent_writes"][0]["last_error"] is not None
        assert port_path not in bath_unit["recent_writes"][0]["last_error"]

        # Without logbook entities registered, maintenance view keeps balanced 2-column split.
        with patch(
            "custom_components.meltem_ventilation.frontend.dashboard.resolve_entry_entity_index",
            return_value=EntryEntityIndex(
                gateway={},
                units={room.key: {} for room in coord.rooms},
                unit_device_ids={room.key: None for room in coord.rooms},
            ),
        ):
            no_logbook_view = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
            assert len(no_logbook_view["sections"]) == 2
            assert (
                no_logbook_view["sections"][0]["cards"][0]["type"]
                == "custom:meltem-filter-maintenance-card"
            )
            assert len(no_logbook_view["sections"][0]["cards"]) == 1
            assert (
                no_logbook_view["sections"][1]["cards"][0]["type"]
                == "custom:meltem-system-health-card"
            )
            assert len(no_logbook_view["sections"][1]["cards"]) == 1

        # Enable optional gateway, unit, and cumulative entities in registry -> now surfaced.
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        gw_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry.entry_id), entry.entry_id)
        living_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert gw_dev is not None and living_dev is not None

        for key in (
            "gateway_connected_devices",
            "gateway_uptime",
            "gateway_rf_load_current_hour",
            "gateway_rf_messages_current_hour",
            "gateway_modbus_attempts_total",
            "gateway_modbus_failures_total",
            "gateway_link_recycles_total",
            "gateway_failed_read_groups_total",
            "gateway_write_issues_total",
        ):
            ent_reg.async_get_or_create(
                "sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_{key}",
                config_entry=entry,
                device_id=gw_dev.id,
            )
        ent_reg.async_get_or_create(
            "button",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_gateway_reset_diagnostics",
            config_entry=entry,
            device_id=gw_dev.id,
        )
        for domain_name, key in (
            ("sensor", "operating_hours"),
            ("sensor", "fan_motor_hours"),
            ("sensor", "rf_signal_strength"),
            ("sensor", "rf_last_seen_age_seconds"),
            ("binary_sensor", "rf_comm_status"),
            ("binary_sensor", "device_fault"),
            ("binary_sensor", "value_error_status"),
            ("binary_sensor", "connectivity"),
        ):
            ent_reg.async_get_or_create(
                domain_name,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
            )

        filters_opt = build_filter_maintenance_response(hass, language="de")
        living_filter = next(f for f in filters_opt["filters"] if f["name"] == "Living")
        assert living_filter["operating_hours"] == 1200
        assert living_filter["fan_motor_hours"] == 1100

        health_opt = build_system_health_response(hass, language="de")
        assert health_opt["gateway"] is not None
        assert health_opt["gateway"]["reported_device_count"] == 3
        assert health_opt["gateway"]["uptime_days"] == 10.0
        assert health_opt["gateway"]["rf_load_current_hour"] == 0.35
        assert health_opt["gateway"]["rf_messages_current_hour"] == 25
        assert health_opt["cumulative"]["any_enabled"] is True
        assert health_opt["cumulative"]["modbus_attempts_total"] == 2
        assert health_opt["cumulative"]["modbus_failures_total"] == 1
        assert health_opt["cumulative"]["reset_button_entity_id"] is not None
        living_unit = next(u for u in health_opt["units"] if u["key"] == "slave_2")
        assert living_unit["rf_signal_strength"] == -43
        assert living_unit["rf_last_seen_age_seconds"] == 12
        assert living_unit["rf_comm_status"] is False
        assert living_unit["device_fault"] is False
        assert living_unit["value_error_status"] is False

        # Resetting cumulative counters broadcasts a diagnostics update signal for WS cards.
        topics: list[str] = []
        unsub = async_dispatcher_connect(
            hass,
            SIGNAL_FRONTEND_UPDATE,
            lambda _eid, _rk, topic: topics.append(topic),
        )
        await coord.async_reset_cumulative_diagnostics()
        await hass.async_block_till_done()
        unsub()
        assert "diagnostics" in topics
        assert build_system_health_response(hass)["cumulative"]["modbus_attempts_total"] == 0

        # Connection type mapping covers RTU-over-TCP and Modbus TCP.
        hass.config_entries.async_update_entry(
            entry,
            data={
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "192.0.2.10",
                CONF_NETWORK_PORT: 5020,
            },
        )
        gw_rtu = build_system_health_response(hass)["gateway"]
        assert gw_rtu is not None and gw_rtu["connection_type"] == "rtu_over_tcp"
        hass.config_entries.async_update_entry(
            entry,
            data={
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "192.0.2.10",
                CONF_NETWORK_PORT: 502,
            },
        )
        gw_tcp = build_system_health_response(hass)["gateway"]
        assert gw_tcp is not None and gw_tcp["connection_type"] == "modbus_tcp"

        # Dashboard config, view, and section builders split filters + logbook (left) and system health (right).
        full_dash = build_dashboard_config(hass, language="en")
        view_paths = [v["path"] for v in full_dash["views"]]
        assert MAINTENANCE_VIEW_PATH in view_paths
        dash_maint_view = next(v for v in full_dash["views"] if v["path"] == MAINTENANCE_VIEW_PATH)
        assert dash_maint_view["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-filter-maintenance-card"
        )
        assert dash_maint_view["sections"][0]["cards"][0]["room_navigation_enabled"] is True
        assert dash_maint_view["sections"][0]["cards"][1]["type"] == "logbook"
        assert dash_maint_view["sections"][0]["cards"][1]["title"] == "System & fault log"
        assert dash_maint_view["sections"][0]["cards"][1]["name_detail"] == "device"
        assert dash_maint_view["sections"][1]["cards"][0]["type"] == (
            "custom:meltem-system-health-card"
        )
        assert dash_maint_view["sections"][1]["cards"][0]["room_navigation_enabled"] is True

        # Standalone maintenance view & sections omit relative room subview links.
        maint_view = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
        assert maint_view["path"] == MAINTENANCE_VIEW_PATH
        assert maint_view["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-filter-maintenance-card"
        )
        assert "room_navigation_enabled" not in maint_view["sections"][0]["cards"][0]
        assert maint_view["sections"][1]["cards"][0]["type"] == "custom:meltem-system-health-card"
        assert "room_navigation_enabled" not in maint_view["sections"][1]["cards"][0]
        filter_section_card = build_section_config(hass, section="filters")["cards"][0]
        assert filter_section_card["type"] == "custom:meltem-filter-maintenance-card"
        assert "room_navigation_enabled" not in filter_section_card
        health_section_card = build_section_config(hass, section="system_health")["cards"][0]
        assert health_section_card["type"] == "custom:meltem-system-health-card"
        assert "room_navigation_enabled" not in health_section_card

        # Single-unit maintenance view omits room_navigation_enabled on both cards.
        orig_rooms = coord.rooms
        coord.rooms = (living,)
        single_maint = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in single_maint["sections"][0]["cards"][0]
        assert "room_navigation_enabled" not in single_maint["sections"][1]["cards"][0]
        coord.rooms = orig_rooms

        # WS commands for filter_maintenance & system_health (one-shot + subscribe + topic isolation).
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        conn = _FakeWsConnection()
        ws_handlers[WS_TYPE_FILTER_MAINTENANCE][0](
            hass,
            conn,
            {"id": 14, "type": WS_TYPE_FILTER_MAINTENANCE},
        )
        assert conn.results[-1][1]["found"] is True
        ws_handlers[WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE][0](
            hass,
            conn,
            {"id": 15, "type": WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE},
        )
        assert 15 in conn.subscriptions
        # Filter subscription ignores diagnostics-only signals (no unnecessary rebuilds).
        events_before = len(conn.events)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, topic=FRONTEND_TOPIC_DIAGNOSTICS
        )
        await asyncio.sleep(0.08)
        assert len(conn.events) == events_before
        conn.subscriptions[15]()
        conn.subscriptions[15]()

        ws_handlers[WS_TYPE_SYSTEM_HEALTH][0](
            hass,
            conn,
            {"id": 16, "type": WS_TYPE_SYSTEM_HEALTH},
        )
        assert conn.results[-1][1]["found"] is True
        ws_handlers[WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH][0](
            hass,
            conn,
            {"id": 17, "type": WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH},
        )
        assert 17 in conn.subscriptions
        conn.subscriptions[17]()
        # Unsubscribe is idempotent.
        conn.subscriptions[17]()

    async def test_hardening_redaction_prefix_collision_units_slugs_and_non_admin(
        self, hass: HomeAssistant
    ) -> None:
        from datetime import timedelta

        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        room_a = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        room_b = RoomConfig(key="slave_2_2", name="Office", profile="ii_f", slave=3)
        state_a = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            extract_air_temperature=21.0,
            supply_air_temperature=19.0,
            outdoor_air_temperature=5.0,
            operation_mode="manual",
        )
        for group in ("flow", "flow_control", "intensive", "status", "temperature", "air_quality"):
            state_a = state_a.with_read_health(group, fresh)

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[room_a, room_b],
            states={"slave_2": state_a, "slave_2_2": state_a},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        hass.config_entries.async_update_entry(
            entry, data={CONF_PORT: "/dev/serial/by-id/usb-secret-gw"}
        )

        # 1. Prefix collision: slave_2_2 entities must not bleed into slave_2.
        ent_a = resolve_unit_entity_ids(hass, entry.entry_id, "slave_2")
        assert all(not key.startswith("2_") for key in ent_a)
        assert "supply_level" in ent_a

        # 2. Redaction in room_overview & unit_settings write_status_detail.
        secret_err = "port /dev/serial/by-id/usb-secret-gw failed for R00A123"
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "airflow_levels", "failed", error=secret_err
        )
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:humidity_starting_point", 55, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:humidity_starting_point", "failed", error=secret_err
        )

        room_payload = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_payload["write_status"] == "failed"
        assert room_payload["write_status_detail"] is not None
        assert "usb-secret-gw" not in room_payload["write_status_detail"]
        assert "R00A123" not in room_payload["write_status_detail"]

        settings_payload = build_unit_settings_response(hass, unit="slave_2", language="en")
        hum_start = next(
            f
            for f in settings_payload["humidity_settings"]
            if f["key"] == "humidity_starting_point"
        )
        assert hum_start["write_status_detail"] is not None
        assert "usb-secret-gw" not in hum_start["write_status_detail"]
        assert "R00A123" not in hum_start["write_status_detail"]

        # 3. Expired write failures (> WRITE_HEALTH_RETENTION_SECONDS) no longer pin room status.
        from dataclasses import replace

        old = coord.write_confirmations.by_room["slave_2"]["airflow_levels"]
        coord.write_confirmations.by_room["slave_2"]["airflow_levels"] = replace(
            old, started_at=ts - timedelta(seconds=900)
        )
        expired_room = build_room_overview_response(hass, unit="slave_2", language="en")
        assert expired_room["write_status"] is None

        # 4. Customized HA display units (kW / Wh) convert accurately to W / kWh.
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        room_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert room_dev is not None
        pwr_ent = ent_reg.async_get_or_create(
            "sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_slave_2_heat_recovery_power",
            config_entry=entry,
            device_id=room_dev.id,
        )
        nrg_ent = ent_reg.async_get_or_create(
            "sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_slave_2_heat_recovery_energy",
            config_entry=entry,
            device_id=room_dev.id,
        )
        hass.states.async_set(pwr_ent.entity_id, "0.25", {"unit_of_measurement": "kW"})
        hass.states.async_set(nrg_ent.entity_id, "1500", {"unit_of_measurement": "Wh"})
        converted = build_room_overview_response(hass, unit="slave_2", language="en")
        assert converted["heat_recovery_power_w"] == 250.0
        assert converted["heat_recovery_energy_kwh"] == 1.5

        # 5. Invalid entity_id does not fall back to a single room.
        single_coord = coord
        single_coord.rooms = (room_a,)
        assert resolve_room(hass, single_coord, entity_id="sensor.nonexistent") is None
        single_coord.rooms = (room_a, room_b)

        # 6. ASCII slugification & collision disambiguation in room_view_path.
        colliding_rooms = (
            RoomConfig(key="living_room", name="Living 1", profile="ii_plain", slave=2),
            RoomConfig(key="living-room", name="Living 2", profile="ii_plain", slave=3),
        )
        assert room_view_path("büro_süd") == "room-buro-sud"
        assert room_view_path("living_room", rooms=colliding_rooms, slave=2) == "room-living-room-2"
        assert room_view_path("living-room", rooms=colliding_rooms, slave=3) == "room-living-room-3"

        # 7. Non-admin WS user receives redacted system health without admin URLs/errors.
        coord._last_job_error = secret_err
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        non_admin_conn = _FakeWsConnection(is_admin=False)
        ws_handlers[WS_TYPE_SYSTEM_HEALTH][0](
            hass,
            non_admin_conn,
            {"id": 21, "type": WS_TYPE_SYSTEM_HEALTH},
        )
        health_non_admin = non_admin_conn.results[-1][1]
        assert health_non_admin["integration_url"] is None
        assert health_non_admin["repairs_url"] is None
        assert health_non_admin["gateway"]["device_url"] is None
        assert health_non_admin["gateway"]["last_job_error"] is None
        assert all(u["device_url"] is None for u in health_non_admin["units"])

    async def test_ap1_ws_admin_fail_closed_error_status_write_details_pending_and_topics(
        self, hass: HomeAssistant
    ) -> None:
        from dataclasses import replace
        from datetime import timedelta

        from homeassistant.util import dt as dt_util

        from custom_components.meltem_ventilation.const import (
            WRITE_CONFIRMATION_TIMEOUT_SECONDS,
        )

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)

        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=True,
            error_status=True,
            humidity_starting_point=55,
            co2_starting_point=750,
            humidity_extract_air=52,
            co2_extract_air=820,
        )
        for group in (
            "flow",
            "flow_control",
            "intensive",
            "status",
            "air_quality",
            "control_settings",
        ):
            living_state = living_state.with_read_health(group, fresh)
        bath_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode="manual",
        )
        for group in ("flow", "flow_control"):
            bath_state = bath_state.with_read_health(group, fresh)

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        gw_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry.entry_id), entry.entry_id)
        living_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert gw_dev is not None and living_dev is not None

        # Register gateway reset button (only) + humidity/co2 sensors and control numbers.
        ent_reg.async_get_or_create(
            "button",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_gateway_reset_diagnostics",
            config_entry=entry,
            device_id=gw_dev.id,
        )
        for domain_name, key in (
            ("sensor", "humidity_extract_air"),
            ("sensor", "co2_extract_air"),
            ("number", "humidity_starting_point"),
            ("number", "co2_starting_point"),
        ):
            ent_reg.async_get_or_create(
                domain_name,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
            )

        # 1. Fail-closed admin check + unit_settings & maintenance cumulative reset gating.
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:humidity_starting_point", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:humidity_starting_point", "mismatch", actual_value=55
        )
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:co2_starting_point", 800, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "control_setting:co2_starting_point",
            "failed",
            error="raw bus failure on /dev/serial/by-id/usb-meltem",
        )

        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]

        # Connection with user=None fails closed (non-admin).
        anon_conn = _FakeWsConnection()
        anon_conn.user = None
        ws_handlers[WS_TYPE_UNIT_SETTINGS][0](
            hass,
            anon_conn,
            {"id": 31, "type": WS_TYPE_UNIT_SETTINGS, "unit": "slave_2", "language": "en"},
        )
        us_anon = anon_conn.results[-1][1]
        assert us_anon["device_url"] is None
        hum_f = next(
            f for f in us_anon["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        co2_f = next(f for f in us_anon["co2_settings"] if f["key"] == "co2_starting_point")
        assert hum_f["write_status"] == "mismatch"
        assert hum_f["write_status_detail"] == "Expected 60%, unit reported 55%."
        assert co2_f["write_status"] == "failed"
        assert co2_f["write_status_detail"] is None
        assert {
            "connectivity",
            "operation_mode",
            "humidity_extract_air",
            "co2_extract_air",
        } <= set(us_anon["entities"])

        # Connection with user missing is_admin attribute also fails closed.
        no_attr_conn = _FakeWsConnection()
        no_attr_conn.user = SimpleNamespace()
        ws_handlers[WS_TYPE_SYSTEM_HEALTH][0](
            hass,
            no_attr_conn,
            {"id": 32, "type": WS_TYPE_SYSTEM_HEALTH, "language": "de"},
        )
        health_anon = no_attr_conn.results[-1][1]
        assert health_anon["integration_url"] is None
        assert health_anon["cumulative"]["reset_button_entity_id"] is None
        assert "gateway_reset_diagnostics" not in health_anon["cumulative"]["entities"]
        assert health_anon["cumulative"]["any_enabled"] is False

        # Admin connection receives device_url, reset button, and error_status (MT-1).
        admin_conn = _FakeWsConnection(is_admin=True)
        ws_handlers[WS_TYPE_UNIT_SETTINGS][0](
            hass,
            admin_conn,
            {"id": 33, "type": WS_TYPE_UNIT_SETTINGS, "unit": "slave_2", "language": "de"},
        )
        us_admin = admin_conn.results[-1][1]
        assert us_admin["device_url"] == f"/config/devices/device/{living_dev.id}"
        hum_de = next(
            f for f in us_admin["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        co2_de = next(f for f in us_admin["co2_settings"] if f["key"] == "co2_starting_point")
        assert hum_de["write_status_detail"] == "Erwartet: 60\u00a0%, Gerät meldet: 55\u00a0%."
        assert co2_de["write_status_detail"] is not None

        ws_handlers[WS_TYPE_SYSTEM_HEALTH][0](
            hass,
            admin_conn,
            {"id": 34, "type": WS_TYPE_SYSTEM_HEALTH, "language": "en"},
        )
        health_admin = admin_conn.results[-1][1]
        assert health_admin["cumulative"]["reset_button_entity_id"] is not None
        assert health_admin["cumulative"]["any_enabled"] is True
        living_health = next(u for u in health_admin["units"] if u["key"] == "slave_2")
        bath_health = next(u for u in health_admin["units"] if u["key"] == "slave_3")
        assert living_health["error_status"] is True
        assert "error_status" in living_health["entities"]
        assert bath_health["error_status"] is None
        hum_write = next(
            w
            for w in living_health["recent_writes"]
            if w["write_key"] == "control_setting:humidity_starting_point"
        )
        assert hum_write["last_error"] == "Expected 60%, unit reported 55%."

        # Expired setting write confirmation is pruned cleanly (US-6).
        old_setting = coord.write_confirmations.by_room["slave_2"][
            "control_setting:humidity_starting_point"
        ]
        coord.write_confirmations.by_room["slave_2"]["control_setting:humidity_starting_point"] = (
            replace(old_setting, started_at=ts - timedelta(seconds=900))
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:co2_starting_point", "mismatch", actual_value=750
        )
        us_expired = build_unit_settings_response(hass, unit="slave_2", language="en")
        hum_exp = next(
            f for f in us_expired["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        co2_mm = next(f for f in us_expired["co2_settings"] if f["key"] == "co2_starting_point")
        assert hum_exp["write_status"] is None
        assert hum_exp["write_status_detail"] is None
        assert co2_mm["write_status"] == "mismatch"
        assert co2_mm["write_status_detail"] == "Expected 800\u00a0ppm, unit reported 750\u00a0ppm."

        # 2. Room, House, and Cross-Vent write_status_detail synthesis (mismatch & timeout).
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "airflow_levels", "mismatch", actual_value=(30, 30)
        )
        room_mm_en = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_mm_en["write_status"] == "mismatch"
        assert (
            room_mm_en["write_status_detail"]
            == "Expected 40\u00a0m³/h, unit reported 30\u00a0m³/h."
        )
        assert room_mm_en["write_status_at"] is not None
        room_mm_de = build_room_overview_response(hass, unit="slave_2", language="de")
        assert (
            room_mm_de["write_status_detail"]
            == "Erwartet: 40\u00a0m³/h, Gerät meldet: 30\u00a0m³/h."
        )

        # Unbalanced airflow + intensive boolean + operation_mode string mismatch formatting.
        coord.write_confirmations.set_status(
            "slave_2", "airflow_levels", "mismatch", actual_value=(50, 0)
        )
        assert (
            build_room_overview_response(hass, unit="slave_2", language="en")["write_status_detail"]
            == "Expected 40\u00a0m³/h, unit reported 50/0\u00a0m³/h."
        )
        coord.write_confirmations.by_room["slave_2"].pop("airflow_levels")
        coord.write_confirmations.record_pending("slave_2", "intensive", True, baseline=fresh)
        coord.write_confirmations.set_status("slave_2", "intensive", "mismatch", actual_value=False)
        assert (
            build_room_overview_response(hass, unit="slave_2", language="de")["write_status_detail"]
            == "Erwartet: Ein, Gerät meldet: Aus."
        )
        coord.write_confirmations.by_room["slave_2"].pop("intensive")
        coord.write_confirmations.record_pending(
            "slave_2", "operation_mode", "automatic", baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "operation_mode", "mismatch", actual_value="manual"
        )
        assert (
            build_room_overview_response(hass, unit="slave_2", language="en")["write_status_detail"]
            == "Expected Auto, unit reported Manual."
        )

        # Timeout-unconfirmed write synthesizes localized timeout detail.
        coord.write_confirmations.by_room["slave_2"].pop("operation_mode")
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (45, 45), baseline=fresh
        )
        timed_out = coord.write_confirmations.by_room["slave_2"]["airflow_levels"]
        coord.write_confirmations.by_room["slave_2"]["airflow_levels"] = replace(
            timed_out,
            started_at=ts - timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS + 10),
            started_monotonic=None,
        )
        room_to_en = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_to_en["write_status"] == "unconfirmed"
        assert room_to_en["write_status_detail"] == "No confirming readback received in time."

        # 3. House & Room pending airflow write: no stale preset leak, derived mode, counts.
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (0, 0), baseline=fresh
        )
        coord._writes.levels_overlay.set("slave_2", (0, 0))
        coord._writes.presets_overlay.clear("slave_2")
        coord._writes.intensive_overlay.clear("slave_2")
        house_off = build_house_overview_response(hass, language="en")
        assert house_off["pending_unit_count"] == 1
        assert house_off["write_issue_unit_count"] == 0
        assert house_off["total_supply_air_flow"] == 30
        assert house_off["total_extract_air_flow"] == 30
        living_house = next(u for u in house_off["units"] if u["key"] == "slave_2")
        assert living_house["operation_mode"] == "off"
        assert living_house["preset_mode"] is None
        assert living_house["intensive_active"] is False
        assert living_house["write_status"] == "pending"

        room_off = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_off["level_source"] == "pending"
        assert room_off["operation_mode"] == "off"
        assert room_off["preset_mode"] is None
        assert room_off["intensive_active"] is False

        # Pending balanced non-zero write derives "manual" and preserves intensive_active.
        coord._writes.levels_overlay.set("slave_2", (55, 55))
        house_man = build_house_overview_response(hass, language="en")
        living_man = next(u for u in house_man["units"] if u["key"] == "slave_2")
        assert living_man["operation_mode"] == "manual"
        assert living_man["preset_mode"] is None
        assert living_man["intensive_active"] is True

        # Pending unbalanced write derives "unbalanced" and propagates to cross_ventilation.
        coord._writes.levels_overlay.set("slave_2", (50, 0))
        coord.write_confirmations.set_status(
            "slave_2", "airflow_levels", "mismatch", actual_value=(40, 40)
        )
        house_unbal = build_house_overview_response(hass, language="en")
        assert house_unbal["write_issue_unit_count"] == 1
        assert (
            next(u for u in house_unbal["units"] if u["key"] == "slave_2")["operation_mode"]
            == "unbalanced"
        )
        cv = build_cross_ventilation_response(hass, language="en")
        assert "gateway_connectivity" in cv["gateway_entities"]
        cv_living = next(u for u in cv["units"] if u["key"] == "slave_2")
        assert cv_living["level_source"] == "pending"
        assert cv_living["write_status"] == "mismatch"
        assert (
            cv_living["write_status_detail"] == "Expected 0\u00a0m³/h, unit reported 40\u00a0m³/h."
        )
        assert {"supply_level", "extract_level", "frost_protection_active", "connectivity"} <= set(
            cv_living["entities"]
        )
        coord._writes.levels_overlay.clear("slave_2")

        # 4. Climate chart subscription ignores diagnostics-only topic updates (CC-12).
        chart_conn = _FakeWsConnection(is_admin=True)
        ws_handlers[WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META][0](
            hass,
            chart_conn,
            {"id": 40, "type": WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META, "scope": "house"},
        )
        assert len(chart_conn.events) == 1
        coord.data["slave_2"] = replace(living_state, supply_air_flow=60, extract_air_flow=60)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_DIAGNOSTICS
        )
        await asyncio.sleep(0.08)
        assert len(chart_conn.events) == 1
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await asyncio.sleep(0.08)
        assert len(chart_conn.events) == 2
        chart_conn.subscriptions[40]()

    async def test_ap2_dashboard_single_hrv_plain_multi_and_three_climate_views(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        office = RoomConfig(key="slave_4", name="Office", profile="ii_fc_voc", slave=4)
        plain_a = RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5)
        plain_b = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)

        _entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # 1. Single HRV unit: 2-column room layout directly on Overview, no redundant subview or Climate tab.
        single_hrv_dash = build_dashboard_config(hass, language="de")
        assert [v["path"] for v in single_hrv_dash["views"]] == ["overview", MAINTENANCE_VIEW_PATH]
        ov_sections = single_hrv_dash["views"][0]["sections"]
        assert len(ov_sections) == 2
        assert [c["type"] for c in ov_sections[0]["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-unit-settings-card",
        ]
        assert ov_sections[0]["cards"][0]["layout"] == "full"
        assert ov_sections[0]["cards"][0]["kpi_mode"] == "air_quality"
        assert "navigation_path" not in ov_sections[0]["cards"][0]
        assert ov_sections[0]["cards"][1]["show_profile_badge"] is False
        assert ov_sections[0]["cards"][1]["show_unit_badge"] is False
        assert [c["type"] for c in ov_sections[1]["cards"]] == [
            "custom:meltem-heat-recovery-card",
            "custom:meltem-climate-chart-card",
        ]
        assert ov_sections[1]["cards"][0]["show_unit_badge"] is False
        assert ov_sections[1]["cards"][1]["compact_title"] is True
        assert ov_sections[1]["cards"][1]["show_profile_badge"] is False
        # Maintenance omits room_navigation_enabled when there are no room subviews.
        maint_single = single_hrv_dash["views"][1]
        assert "room_navigation_enabled" not in maint_single["sections"][0]["cards"][0]
        assert "room_navigation_enabled" not in maint_single["sections"][1]["cards"][0]
        # Direct view strategies still work for single-unit setups without emitting dead room links.
        single_room_strategy = build_view_config(hass, view="room", unit="slave_2")
        assert single_room_strategy["subview"] is True
        single_climate_strategy = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in single_climate_strategy["sections"][0]["cards"][0]
        assert "chart_sync_enabled" not in single_climate_strategy["sections"][0]["cards"][0]

        # 2. Multi-unit plain-only setup: History tab ("Verlauf"/"History") + airflow cross-vent chart.
        coord.rooms = [plain_a, plain_b]
        coord._rooms_by_key = {r.key: r for r in coord.rooms}
        coord.data = {r.key: RoomState() for r in coord.rooms}
        plain_multi_de = build_dashboard_config(hass, language="de")
        assert [v["path"] for v in plain_multi_de["views"]] == [
            "overview",
            CLIMATE_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            CROSS_VENTILATION_VIEW_PATH,
            "room-slave-5",
            "room-slave-6",
        ]
        history_view = plain_multi_de["views"][1]
        assert history_view["title"] == "Verlauf"
        assert history_view["max_columns"] == 2
        assert history_view["sections"][0]["column_span"] == 2
        history_chart = history_view["sections"][0]["cards"][0]
        assert history_chart["scope"] == "house"
        assert history_chart["default_metric"] == "airflow"
        assert history_chart["show_unit_selector"] is True
        plain_cv = plain_multi_de["views"][3]
        assert plain_cv["subview"] is True
        plain_cv_chart = plain_cv["sections"][1]["cards"][0]
        assert plain_cv_chart["scope"] == "room"
        assert plain_cv_chart["unit"] == "slave_5"
        assert plain_cv_chart["default_metric"] == "airflow"
        assert plain_cv_chart["show_unit_selector"] is True

        # 3. Three+ climate-capable units: 3-column Climate & HRV view with full-span chart.
        coord.rooms = [living, bedroom, office]
        coord._rooms_by_key = {r.key: r for r in coord.rooms}
        coord.data = {r.key: RoomState() for r in coord.rooms}
        dash_3 = build_dashboard_config(hass, language="en")
        dash_climate_3 = next(v for v in dash_3["views"] if v["path"] == CLIMATE_VIEW_PATH)
        assert dash_climate_3["title"] == "Climate & HRV"
        assert dash_climate_3["max_columns"] == 3
        assert dash_climate_3["sections"][0]["column_span"] == 3
        dash_hrv_cards = [sec["cards"][0] for sec in dash_climate_3["sections"][1:]]
        assert len(dash_hrv_cards) == 3
        assert all(c["type"] == "custom:meltem-heat-recovery-card" for c in dash_hrv_cards)
        assert all(c["room_navigation_enabled"] is True for c in dash_hrv_cards)
        assert all(c["chart_sync_enabled"] is True for c in dash_hrv_cards)

        climate_3 = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert climate_3["max_columns"] == 3
        hrv_cards = [sec["cards"][0] for sec in climate_3["sections"][1:]]
        assert all("room_navigation_enabled" not in c for c in hrv_cards)
        assert all(c["chart_sync_enabled"] is True for c in hrv_cards)

    async def test_ap3_house_and_cross_vent_sensor_mode_targets(self, hass: HomeAssistant) -> None:
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        office = RoomConfig(key="slave_3", name="Office", profile="ii_fc_voc", slave=3)
        bedroom = RoomConfig(key="slave_4", name="Bedroom", profile="ii_f", slave=4)
        bath = RoomConfig(key="slave_5", name="Bath", profile="s_plain", slave=5)

        living_state = (
            RoomState(supply_air_flow=35, extract_air_flow=35, operation_mode="automatic")
            .with_read_health("flow", fresh)
            .with_read_health("flow_control", fresh)
        )
        office_state = (
            RoomState(supply_air_flow=35, extract_air_flow=35, operation_mode="manual")
            .with_read_health("flow", fresh)
            .with_read_health("flow_control", fresh)
        )
        bedroom_state = (
            RoomState(supply_air_flow=30, extract_air_flow=0, operation_mode="unbalanced")
            .with_read_health("flow", fresh)
            .with_read_health("flow_control", fresh)
        )
        bath_state = (
            RoomState(supply_air_flow=0, extract_air_flow=30, operation_mode="unbalanced")
            .with_read_health("flow", fresh)
            .with_read_health("flow_control", fresh)
        )

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, office, bedroom, bath],
            states={
                "slave_2": living_state,
                "slave_3": office_state,
                "slave_4": bedroom_state,
                "slave_5": bath_state,
            },
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        # Disable operation_mode on office to confirm disabled entities are excluded cleanly.
        ent_reg = er.async_get(hass)
        office_mode_eid = ent_reg.async_get_entity_id(
            "select", DOMAIN, f"{DOMAIN}_{entry.entry_id}_slave_3_operation_mode"
        )
        assert office_mode_eid is not None
        ent_reg.async_update_entity(office_mode_eid, disabled_by=er.RegistryEntryDisabler.USER)

        house = build_house_overview_response(hass, language="en")
        house_by_key = {u["key"]: u for u in house["units"]}
        assert house_by_key["slave_2"]["default_sensor_mode"] == "automatic"
        assert house_by_key["slave_2"]["operation_mode_entity_id"] is not None
        assert house_by_key["slave_3"]["default_sensor_mode"] is None
        assert house_by_key["slave_3"]["operation_mode_entity_id"] is None
        assert house_by_key["slave_4"]["default_sensor_mode"] == "humidity_control"
        assert house_by_key["slave_4"]["operation_mode_entity_id"] is not None
        # Plain unit exposes neither operation_mode_entity_id nor default_sensor_mode.
        assert house_by_key["slave_5"]["default_sensor_mode"] is None
        assert house_by_key["slave_5"]["operation_mode_entity_id"] is None

        # Re-enable office operation_mode -> ii_fc_voc maps to automatic.
        ent_reg.async_update_entity(office_mode_eid, disabled_by=None)
        cv = build_cross_ventilation_response(hass, language="en")
        cv_by_key = {u["key"]: u for u in cv["units"]}
        assert cv_by_key["slave_2"]["operation_mode"] == "automatic"
        assert cv_by_key["slave_2"]["default_sensor_mode"] == "automatic"
        assert cv_by_key["slave_2"]["operation_mode_entity_id"] is not None
        assert cv_by_key["slave_3"]["operation_mode"] == "manual"
        assert cv_by_key["slave_3"]["default_sensor_mode"] == "automatic"
        assert cv_by_key["slave_3"]["operation_mode_entity_id"] == office_mode_eid
        assert cv_by_key["slave_4"]["operation_mode"] == "unbalanced"
        assert cv_by_key["slave_4"]["default_sensor_mode"] == "humidity_control"
        assert cv_by_key["slave_5"]["operation_mode"] == "unbalanced"
        assert cv_by_key["slave_5"]["default_sensor_mode"] is None
        assert cv_by_key["slave_5"]["operation_mode_entity_id"] is None

        # Pending optimistic unbalanced write derives operation_mode="unbalanced" in cross-vent too.
        coord._writes.levels_overlay.set("slave_2", (40, 0))
        cv_pending = build_cross_ventilation_response(hass, language="en")
        assert next(u for u in cv_pending["units"] if u["key"] == "slave_2")["operation_mode"] == (
            "unbalanced"
        )
        coord._writes.levels_overlay.clear("slave_2")

    async def test_ap5_dashboard_overview_tile_threshold(self, hass: HomeAssistant) -> None:
        rooms = [
            RoomConfig(key=f"slave_{idx}", name=f"Room {idx}", profile="ii_fc", slave=idx)
            for idx in range(2, 9)
        ]
        _entry, coord = _attach_loaded_entry(
            hass,
            rooms=rooms[:6],
            states={r.key: RoomState() for r in rooms[:6]},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        ov_six = build_dashboard_config(hass, language="en")["views"][0]
        six_cards = [sec["cards"][0] for sec in ov_six["sections"][1:]]
        assert len(six_cards) == 6
        assert all(c["layout"] == "compact" for c in six_cards)
        assert all(c["kpi_mode"] == "overview" for c in six_cards)

        coord.rooms = rooms
        coord._rooms_by_key = {r.key: r for r in rooms}
        coord.data = {r.key: RoomState() for r in rooms}
        ov_seven = build_dashboard_config(hass, language="en")["views"][0]
        assert ov_seven["max_columns"] == 3
        seven_cards = [sec["cards"][0] for sec in ov_seven["sections"][1:]]
        assert len(seven_cards) == 7
        assert all(c["layout"] == "tile" for c in seven_cards)
        assert all(c["kpi_mode"] == "overview" for c in seven_cards)
        assert all("navigation_path" in c for c in seven_cards)

        # Standalone overview view strategy uses tile layout too, but omits dead relative links.
        standalone_ov = build_view_config(hass, view="overview", language="en")
        assert "cross_ventilation_path" not in standalone_ov["sections"][0]["cards"][0]
        assert "room_navigation_enabled" not in standalone_ov["sections"][0]["cards"][0]
        assert all(
            "navigation_path" not in sec["cards"][0] for sec in standalone_ov["sections"][1:]
        )

    async def test_ap6_multi_room_chart_thermal_abs_humidity_and_climate_matrix(
        self, hass: HomeAssistant
    ) -> None:
        from dataclasses import replace

        from homeassistant.util import dt as dt_util

        # Unloaded integration returns clean found=False for climate_matrix and empty compare_units.
        empty_matrix = build_climate_matrix_response(hass, language="de")
        assert empty_matrix["found"] is False
        assert empty_matrix["units"] == []
        assert build_climate_history_meta_response(hass, scope="house")["compare_units"] == []

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        office = RoomConfig(key="slave_4", name="Office", profile="ii_fc_voc", slave=4)
        kids = RoomConfig(key="slave_5", name="Kids", profile="ii_f", slave=5)
        bath = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)

        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            operation_mode="automatic",
            outdoor_air_temperature=4.0,
            extract_air_temperature=21.6,
            supply_air_temperature=19.4,
            exhaust_temperature=6.5,
            humidity_extract_air=55,
            humidity_supply_air=38,
            absolute_humidity_extract_air=10.4,
            absolute_humidity_supply_air=6.4,
            co2_extract_air=840,
            frost_protection_active=False,
        )
        bedroom_state = RoomState(
            supply_air_flow=35,
            extract_air_flow=25,
            operation_mode="unbalanced",
            outdoor_air_temperature=4.4,
            extract_air_temperature=19.8,
            supply_air_temperature=17.9,
            humidity_extract_air=50,
            humidity_supply_air=39,
            absolute_humidity_extract_air=8.5,
            absolute_humidity_supply_air=6.0,
            frost_protection_active=True,
        )
        office_state = RoomState(
            supply_air_flow=50,
            extract_air_flow=50,
            operation_mode="co2_control",
            intensive_active=True,
            outdoor_air_temperature=4.0,
            extract_air_temperature=22.4,
            supply_air_temperature=20.1,
            humidity_extract_air=48,
            humidity_supply_air=37,
            co2_extract_air=1280,
            voc_supply_air=420,
            voc_extract_air=390,
        )
        kids_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode="humidity_control",
            outdoor_air_temperature=4.0,
            extract_air_temperature=20.5,
            supply_air_temperature=18.6,
            humidity_extract_air=52,
            humidity_supply_air=40,
        )
        bath_state = RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual")

        for grp in ("flow", "flow_control", "status", "temperature", "air_quality", "intensive"):
            living_state = living_state.with_read_health(grp, fresh)
            bedroom_state = bedroom_state.with_read_health(grp, fresh)
            office_state = office_state.with_read_health(grp, fresh)
            kids_state = kids_state.with_read_health(grp, fresh)
        bath_state = bath_state.with_read_health("flow", fresh).with_read_health(
            "flow_control", fresh
        )

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bedroom, office, kids, bath],
            states={
                "slave_2": living_state,
                "slave_3": bedroom_state,
                "slave_4": office_state,
                "slave_5": kids_state,
                "slave_6": bath_state,
            },
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        gw_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry.entry_id), entry.entry_id)
        assert gw_dev is not None

        for room_key, extra_keys in (
            (
                "slave_2",
                (
                    "supply_air_flow",
                    "extract_air_flow",
                    "outdoor_air_temperature",
                    "humidity_extract_air",
                    "absolute_humidity_extract_air",
                    "absolute_humidity_supply_air",
                    "dehumidification_possible",
                    "co2_extract_air",
                    "heat_recovery_efficiency",
                ),
            ),
            (
                "slave_3",
                (
                    "humidity_extract_air",
                    "absolute_humidity_extract_air",
                    "heat_recovery_efficiency",
                ),
            ),
            (
                "slave_4",
                (
                    "humidity_extract_air",
                    "co2_extract_air",
                    "voc_supply_air",
                    "voc_extract_air",
                    "heat_recovery_efficiency",
                ),
            ),
            (
                "slave_5",
                ("humidity_extract_air",),
            ),
        ):
            dev = dev_reg.async_get_device_by_identifier((DOMAIN, room_key), entry.entry_id)
            assert dev is not None
            for key in extra_keys:
                domain_name = "binary_sensor" if key == "dehumidification_possible" else "sensor"
                ent_reg.async_get_or_create(
                    domain_name,
                    DOMAIN,
                    f"{DOMAIN}_{entry.entry_id}_{room_key}_{key}",
                    config_entry=entry,
                    device_id=dev.id,
                )

        # 1. House chart metadata exposes compare_units (only climate rooms, skipping s_plain)
        #    and keeps opt-in gateway thermal power strictly hidden until enabled.
        house_meta = build_climate_history_meta_response(hass, scope="house", language="en")
        assert house_meta["found"] is True
        assert house_meta["scope"] == "house"
        assert [u["key"] for u in house_meta["compare_units"]] == [
            "slave_2",
            "slave_3",
            "slave_4",
            "slave_5",
        ]
        compare_keys = {key for u in house_meta["compare_units"] for key in u["entities"]}
        assert {
            "humidity_extract_air",
            "co2_extract_air",
            "voc_supply_air",
            "heat_recovery_efficiency",
        } <= compare_keys
        assert "heat_recovery_power" not in house_meta["entities"]
        assert "heat_loss_power" not in house_meta["entities"]

        living_cmp = house_meta["compare_units"][0]
        assert living_cmp["live"]["extract_air_temperature"] == 21.6
        assert living_cmp["live"]["humidity_extract_air"] == 55.0
        assert living_cmp["live"]["absolute_humidity_extract_air"] is not None
        assert living_cmp["live"]["co2_extract_air"] == 840.0
        assert living_cmp["live"]["heat_recovery_efficiency"] is not None
        office_cmp = house_meta["compare_units"][2]
        assert office_cmp["live"]["voc_supply_air"] == 420.0
        assert office_cmp["live"]["voc_extract_air"] == 390.0

        # Disable all compare entities on kids -> kids omitted from compare_units cleanly.
        for key in ("extract_air_temperature", "humidity_extract_air"):
            eid = ent_reg.async_get_entity_id(
                "sensor", DOMAIN, f"{DOMAIN}_{entry.entry_id}_slave_5_{key}"
            )
            assert eid is not None
            ent_reg.async_update_entity(eid, disabled_by=er.RegistryEntryDisabler.USER)
        house_after_disable = build_climate_history_meta_response(hass, scope="house")
        assert [u["key"] for u in house_after_disable["compare_units"]] == [
            "slave_2",
            "slave_3",
            "slave_4",
        ]
        for key in ("extract_air_temperature", "humidity_extract_air"):
            eid = ent_reg.async_get_entity_id(
                "sensor", DOMAIN, f"{DOMAIN}_{entry.entry_id}_slave_5_{key}"
            )
            assert eid is not None
            ent_reg.async_update_entity(eid, disabled_by=None)

        # 2. Room scope exposes absolute_humidity_* when enabled and keeps thermal power opt-in.
        room_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_2", language="en"
        )
        assert room_meta["compare_units"] == []
        assert "absolute_humidity_extract_air" in room_meta["entities"]
        assert "absolute_humidity_supply_air" in room_meta["entities"]
        assert room_meta["live"]["absolute_humidity_extract_air"] is not None
        assert room_meta["live"]["absolute_humidity_supply_air"] is not None
        assert "heat_recovery_power" not in room_meta["entities"]
        assert "heat_loss_power" not in room_meta["entities"]

        # Enable opt-in room & gateway thermal power entities -> automatically surfaced!
        living_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert living_dev is not None
        for key in ("heat_recovery_power", "heat_loss_power"):
            ent_reg.async_get_or_create(
                "sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
            )
        for gw_key in ("gateway_heat_recovery_power", "gateway_heat_loss_power"):
            ent = ent_reg.async_get_or_create(
                "sensor",
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_{gw_key}",
                config_entry=entry,
                device_id=gw_dev.id,
            )
            hass.states.async_set(ent.entity_id, "480.0" if "recovery" in gw_key else "62.0")

        room_thermal = build_climate_history_meta_response(hass, scope="room", unit="slave_2")
        assert "heat_recovery_power" in room_thermal["entities"]
        assert "heat_loss_power" in room_thermal["entities"]
        assert room_thermal["live"]["heat_recovery_power"] is not None
        assert room_thermal["live"]["heat_loss_power"] is not None

        house_thermal = build_climate_history_meta_response(hass, scope="house")
        assert "heat_recovery_power" in house_thermal["entities"]
        assert "heat_loss_power" in house_thermal["entities"]
        assert house_thermal["live"]["heat_recovery_power"] == 480.0
        assert house_thermal["live"]["heat_loss_power"] == 62.0

        # 3. Climate matrix payload & WS commands (one-shot + room-topic push subscription).
        matrix = build_climate_matrix_response(hass, language="de")
        assert matrix["found"] is True
        assert matrix["outdoor_air_temperature"] == 4.1
        assert matrix["outdoor_temperature_entity_id"] is not None
        assert [u["key"] for u in matrix["units"]] == [
            "slave_2",
            "slave_3",
            "slave_4",
            "slave_5",
            "slave_6",
        ]
        m_living = matrix["units"][0]
        assert m_living["extract_air_temperature"] == 21.6
        assert m_living["humidity_extract_air"] == 55
        assert m_living["dehumidification_possible"] is True
        assert m_living["co2_extract_air"] == 840
        assert m_living["heat_recovery_efficiency"] is not None
        assert m_living["heat_recovery_power_w"] is not None
        m_office = matrix["units"][2]
        assert m_office["intensive_active"] is True
        assert m_office["voc_supply_air"] == 420
        assert m_office["voc_extract_air"] == 390
        assert m_office["heat_recovery_power_w"] is None
        m_bath = matrix["units"][4]
        assert m_bath["extract_air_temperature"] is None
        assert m_bath["dehumidification_possible"] is None

        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        conn = _FakeWsConnection(is_admin=True)
        ws_handlers[WS_TYPE_CLIMATE_MATRIX][0](
            hass, conn, {"id": 60, "type": WS_TYPE_CLIMATE_MATRIX, "language": "en"}
        )
        assert conn.results[-1][1]["found"] is True
        assert len(conn.results[-1][1]["units"]) == 5

        ws_handlers[WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX][0](
            hass, conn, {"id": 61, "type": WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX}
        )
        assert len(conn.events) == 1
        coord.data["slave_2"] = replace(living_state, co2_extract_air=920)
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_DIAGNOSTICS
        )
        await asyncio.sleep(0.08)
        assert len(conn.events) == 1
        async_notify_frontend_update(
            hass, entry_id=entry.entry_id, room_key="slave_2", topic=FRONTEND_TOPIC_ROOM
        )
        await asyncio.sleep(0.08)
        assert len(conn.events) == 2
        conn.subscriptions[61]()

        # 4. Dashboard: 4+ climate rooms include climate-matrix-card below house multi-room chart;
        #    cross-vent with 1 climate + 1 plain uses single-room temp chart.
        dash_4 = build_dashboard_config(hass, language="en")
        dash_climate_4 = next(v for v in dash_4["views"] if v["path"] == CLIMATE_VIEW_PATH)
        assert dash_climate_4["max_columns"] == 3
        assert dash_climate_4["sections"][0]["column_span"] == 3
        top_chart = dash_climate_4["sections"][0]["cards"][0]
        assert top_chart["type"] == "custom:meltem-climate-chart-card"
        assert top_chart["scope"] == "house"
        assert top_chart["default_metric"] == "temp"
        assert top_chart["show_unit_selector"] is True
        matrix_sec = dash_climate_4["sections"][1]
        assert matrix_sec["column_span"] == 3
        assert matrix_sec["cards"][0]["type"] == "custom:meltem-climate-matrix-card"
        assert matrix_sec["cards"][0]["room_navigation_enabled"] is True
        hrv_secs = dash_climate_4["sections"][2:]
        assert len(hrv_secs) == 4
        assert all(s["cards"][0]["type"] == "custom:meltem-heat-recovery-card" for s in hrv_secs)

        standalone_climate_4 = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in standalone_climate_4["sections"][1]["cards"][0]
        assert all(
            "room_navigation_enabled" not in s["cards"][0]
            for s in standalone_climate_4["sections"][2:]
        )

        # With 1 climate + 1 plain room, cross-vent uses single-room temp chart (not house compare).
        coord.rooms = [living, bath]
        coord._rooms_by_key = {r.key: r for r in coord.rooms}
        cv_one_climate = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        assert "subview" not in cv_one_climate
        assert cv_one_climate["show_icon_and_title"] is True
        cv_one_chart = cv_one_climate["sections"][1]["cards"][0]
        assert cv_one_chart["scope"] == "room"
        assert cv_one_chart["unit"] == "slave_2"
        assert cv_one_chart["default_metric"] == "temp"

    async def test_fix_a_non_admin_ws_gating_allowlists_and_zero_modbus(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3)
        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            extract_air_temperature=21.5,
            supply_air_temperature=19.8,
            outdoor_air_temperature=7.0,
            humidity_extract_air=52,
            humidity_supply_air=42,
            co2_extract_air=760,
            operation_mode="manual",
            intensive_active=False,
            frost_protection_active=False,
        )
        for grp in ("flow", "flow_control", "intensive", "status", "temperature", "air_quality"):
            living_state = living_state.with_read_health(grp, fresh)
        bath_state = RoomState(supply_air_flow=30, extract_air_flow=30).with_read_health(
            "flow", fresh
        )

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        gw_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry.entry_id), entry.entry_id)
        living_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert gw_dev is not None and living_dev is not None

        # Register both allowed and admin-only/diagnostic gateway & unit entities (all enabled).
        ent_reg.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_gateway_connectivity",
            config_entry=entry,
            device_id=gw_dev.id,
        )
        ent_reg.async_get_or_create(
            "button",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_gateway_reset_diagnostics",
            config_entry=entry,
            device_id=gw_dev.id,
        )
        ent_reg.async_get_or_create(
            "sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_modbus_device_path",
            config_entry=entry,
            device_id=gw_dev.id,
        )
        for domain, key in (
            ("number", "supply_level"),
            ("number", "extract_level"),
            ("select", "operation_mode"),
            ("switch", "intensive"),
            ("binary_sensor", "frost_protection_active"),
            ("binary_sensor", "connectivity"),
            ("sensor", "supply_air_flow"),
            ("sensor", "extract_air_flow"),
            ("sensor", "extract_air_temperature"),
            ("sensor", "supply_air_temperature"),
            ("sensor", "outdoor_air_temperature"),
            ("sensor", "humidity_extract_air"),
            ("sensor", "humidity_supply_air"),
            ("sensor", "co2_extract_air"),
            ("sensor", "app_setup_code"),
            ("sensor", "modbus_slave_id"),
        ):
            ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
            )

        # Record a failed write confirmation with a raw bus error on living.
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (45, 45), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "airflow_levels",
            "failed",
            error="Modbus timeout on /dev/serial/by-id/usb-meltem slave 2",
        )

        # Allowlist checks: sensitive diagnostic entity IDs never leak into house/room payloads.
        house_payload = build_house_overview_response(hass, is_admin=False)
        assert "gateway_connectivity" in house_payload["gateway_entities"]
        assert "gateway_reset_diagnostics" not in house_payload["gateway_entities"]
        assert "modbus_device_path" not in house_payload["gateway_entities"]

        room_payload = build_room_overview_response(hass, unit="slave_2", is_admin=False)
        assert "supply_level" in room_payload["entities"]
        assert "app_setup_code" not in room_payload["entities"]
        assert "modbus_slave_id" not in room_payload["entities"]

        # Fallback _watchKey entity coverage for climate_matrix & cross_ventilation.
        matrix_payload = build_climate_matrix_response(hass, language="en")
        matrix_living = next(u for u in matrix_payload["units"] if u["key"] == "slave_2")
        for expected_key in (
            "operation_mode",
            "intensive",
            "frost_protection_active",
            "supply_level",
            "extract_level",
            "supply_air_temperature",
            "humidity_supply_air",
            "outdoor_air_temperature",
        ):
            assert expected_key in matrix_living["entities"]

        cv_payload = build_cross_ventilation_response(hass, language="en", is_admin=False)
        cv_living = next(u for u in cv_payload["units"] if u["key"] == "slave_2")
        for expected_key in (
            "supply_level",
            "extract_level",
            "supply_air_flow",
            "extract_air_flow",
            "frost_protection_active",
            "connectivity",
            "extract_air_temperature",
            "outdoor_air_temperature",
            "humidity_extract_air",
            "co2_extract_air",
        ):
            assert expected_key in cv_living["entities"]

        # WS one-shot & subscribe admin gating for house_overview, room_overview, cross_ventilation.
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        non_admin_conn = _FakeWsConnection(is_admin=False)
        no_user_conn = _FakeWsConnection(is_admin=False)
        no_user_conn.user = None
        admin_conn = _FakeWsConnection(is_admin=True)

        for idx, (ws_cmd, sub_cmd, extra) in enumerate(
            (
                (WS_TYPE_HOUSE_OVERVIEW, WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, {}),
                (WS_TYPE_ROOM_OVERVIEW, WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, {"unit": "slave_2"}),
                (WS_TYPE_CROSS_VENTILATION, WS_TYPE_SUBSCRIBE_CROSS_VENTILATION, {}),
            ),
            start=1,
        ):
            ws_handlers[ws_cmd][0](hass, non_admin_conn, {"id": idx, "type": ws_cmd, **extra})
            ws_handlers[ws_cmd][0](hass, no_user_conn, {"id": idx, "type": ws_cmd, **extra})
            ws_handlers[ws_cmd][0](hass, admin_conn, {"id": idx, "type": ws_cmd, **extra})
            non_admin_res = non_admin_conn.results[-1][1]
            no_user_res = no_user_conn.results[-1][1]
            admin_res = admin_conn.results[-1][1]

            if ws_cmd == WS_TYPE_ROOM_OVERVIEW:
                assert non_admin_res["write_status"] == "failed"
                assert non_admin_res["write_status_detail"] is None
                assert no_user_res["write_status_detail"] is None
                assert admin_res["write_status_detail"] is not None
                assert "/dev/serial/by-id/usb-meltem" not in admin_res["write_status_detail"]
            else:
                na_u = next(u for u in non_admin_res["units"] if u["key"] == "slave_2")
                nu_u = next(u for u in no_user_res["units"] if u["key"] == "slave_2")
                ad_u = next(u for u in admin_res["units"] if u["key"] == "slave_2")
                assert na_u["write_status"] == "failed"
                assert na_u["write_status_detail"] is None
                assert nu_u["write_status_detail"] is None
                assert ad_u["write_status_detail"] is not None
                assert "/dev/serial/by-id/usb-meltem" not in ad_u["write_status_detail"]

            # Push subscriptions also preserve per-connection is_admin gating.
            sub_id = 100 + idx
            ws_handlers[sub_cmd][0](hass, non_admin_conn, {"id": sub_id, "type": sub_cmd, **extra})
            sub_event = non_admin_conn.events[-1][1]
            if ws_cmd == WS_TYPE_ROOM_OVERVIEW:
                assert sub_event["write_status_detail"] is None
            else:
                sub_u = next(u for u in sub_event["units"] if u["key"] == "slave_2")
                assert sub_u["write_status_detail"] is None
            non_admin_conn.subscriptions[sub_id]()

        # Zero Modbus client calls across all 8 WS payload builders.
        build_climate_history_meta_response(hass, scope="house")
        build_unit_settings_response(hass, unit="slave_2")
        build_filter_maintenance_response(hass)
        build_system_health_response(hass)
        client = coord.client
        assert client.read_calls == []
        assert client.uptime_calls == 0
        assert client.node_count_calls == 0
        assert client.rf_statistics_calls == 0
        assert client.external_input_calls == []
        assert client.write_level_calls == []
        assert client.write_unbalanced_calls == []
        assert client.write_operating_mode_calls == []

    async def test_fix_a_opt_in_disabled_by_integration_and_house_humidity_meta(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.util import dt as dt_util

        from custom_components.meltem_ventilation.cumulative_diagnostics import (
            CumulativeDiagnostics,
        )
        from custom_components.meltem_ventilation.models import GatewayRfStatistics

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            outdoor_air_temperature=5.0,
            extract_air_temperature=22.0,
            supply_air_temperature=20.0,
            humidity_extract_air=50,
            humidity_supply_air=40,
            operating_hours=1234,
            fan_motor_hours=456,
            days_until_filter_change=120,
            filter_change_due=False,
        )
        for grp in ("flow", "temperature", "air_quality", "filter", "hours", "fan_hours"):
            living_state = living_state.with_read_health(grp, fresh)
        bedroom_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            outdoor_air_temperature=5.0,
            extract_air_temperature=20.0,
            supply_air_temperature=18.5,
        )
        for grp in ("flow", "temperature"):
            bedroom_state = bedroom_state.with_read_health(grp, fresh)

        entry, coord = _attach_loaded_entry(
            hass,
            rooms=[living, bedroom],
            states={"slave_2": living_state, "slave_3": bedroom_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        coord.optional_gateway_reads["uptime"].store_value(86_400 * 12)
        coord.optional_gateway_reads["rf_statistics"].store_value(
            GatewayRfStatistics(120, 90, 1.5, 1.1)
        )
        cum = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        cum.record_request("success")
        coord.cumulative_diagnostics = cum
        coord._optional_reads.store_external_input_value("slave_2", "external_input_level", 55)

        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)
        gw_dev = dev_reg.async_get_device_by_identifier((DOMAIN, entry.entry_id), entry.entry_id)
        living_dev = dev_reg.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
        assert gw_dev is not None and living_dev is not None

        # Enabled baseline temperature entity (without humidity entities enabled).
        ent_reg.async_get_or_create(
            "sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_slave_2_extract_air_temperature",
            config_entry=entry,
            device_id=living_dev.id,
        )

        # Register opt-in gateway & unit entities with disabled_by=INTEGRATION (HA runtime state).
        opt_gw_entries: dict[str, er.RegistryEntry] = {}
        for domain, key in (
            ("sensor", "gateway_heat_recovery_power"),
            ("sensor", "gateway_heat_loss_power"),
            ("sensor", "gateway_uptime"),
            ("sensor", "gateway_rf_load_current_hour"),
            ("sensor", "gateway_modbus_attempts_total"),
            ("button", "gateway_reset_diagnostics"),
        ):
            opt_gw_entries[key] = ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_{key}",
                config_entry=entry,
                device_id=gw_dev.id,
                disabled_by=er.RegistryEntryDisabler.INTEGRATION,
            )

        opt_unit_entries: dict[str, er.RegistryEntry] = {}
        for domain, key in (
            ("sensor", "heat_recovery_power"),
            ("sensor", "operating_hours"),
            ("sensor", "fan_motor_hours"),
            ("sensor", "absolute_humidity_extract_air"),
            ("sensor", "absolute_humidity_supply_air"),
            ("number", "external_input_level"),
        ):
            opt_unit_entries[key] = ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_slave_2_{key}",
                config_entry=entry,
                device_id=living_dev.id,
                disabled_by=er.RegistryEntryDisabler.INTEGRATION,
            )

        # While disabled_by=INTEGRATION, every opt-in gateway & unit field stays None/hidden.
        house_disabled = build_house_overview_response(hass)
        assert house_disabled["heat_recovery_power_w"] is None
        assert house_disabled["heat_loss_power_w"] is None
        assert "gateway_heat_recovery_power" not in house_disabled["gateway_entities"]

        health_disabled = build_system_health_response(hass, is_admin=True)
        assert health_disabled["gateway"] is not None
        assert health_disabled["gateway"]["uptime_days"] is None
        assert health_disabled["gateway"]["rf_load_current_hour"] is None
        assert health_disabled["cumulative"]["any_enabled"] is False
        assert health_disabled["cumulative"]["reset_button_entity_id"] is None

        filters_disabled = build_filter_maintenance_response(hass)
        living_filter_dis = next(f for f in filters_disabled["filters"] if f["name"] == "Living")
        assert living_filter_dis["operating_hours"] is None
        assert living_filter_dis["fan_motor_hours"] is None

        room_disabled = build_room_overview_response(hass, unit="slave_2")
        assert room_disabled["heat_recovery_power_w"] is None
        assert "heat_recovery_power" not in room_disabled["entities"]

        settings_disabled = build_unit_settings_response(hass, unit="slave_2")
        assert settings_disabled["external_input_enabled"] is False

        # Minor #9: disabled absolute_humidity_extract_air stays absent from house compare entities.
        house_meta_temp_only = build_climate_history_meta_response(hass, scope="house")
        assert all(
            "humidity_extract_air" not in u["entities"]
            and "absolute_humidity_extract_air" not in u["entities"]
            for u in house_meta_temp_only["compare_units"]
        )

        # Re-enable every opt-in entity and verify live visibility.
        for reg_entry in (*opt_gw_entries.values(), *opt_unit_entries.values()):
            ent_reg.async_update_entity(reg_entry.entity_id, disabled_by=None)

        gw_hr_eid = opt_gw_entries["gateway_heat_recovery_power"].entity_id
        hass.states.async_set(gw_hr_eid, "245.6", {"unit_of_measurement": "W"})

        house_enabled = build_house_overview_response(hass)
        assert house_enabled["heat_recovery_power_w"] == 245.6
        assert "gateway_heat_recovery_power" in house_enabled["gateway_entities"]

        # Nit #7: _optional_house_thermal_power returns None when coordinator.last_update_success is False
        # even if HA state still retains the old reading.
        coord.last_update_success = False
        assert build_house_overview_response(hass)["heat_recovery_power_w"] is None
        coord.last_update_success = True

        health_enabled = build_system_health_response(hass, is_admin=True)
        assert health_enabled["gateway"] is not None
        assert health_enabled["gateway"]["uptime_days"] == 12.0
        assert health_enabled["gateway"]["rf_load_current_hour"] == 1.5
        assert health_enabled["cumulative"]["any_enabled"] is True
        assert health_enabled["cumulative"]["reset_button_entity_id"] is not None

        filters_enabled = build_filter_maintenance_response(hass)
        living_filter_en = next(f for f in filters_enabled["filters"] if f["name"] == "Living")
        assert living_filter_en["operating_hours"] == 1234
        assert living_filter_en["fan_motor_hours"] == 456

        room_enabled = build_room_overview_response(hass, unit="slave_2")
        assert room_enabled["heat_recovery_power_w"] is not None

        settings_enabled = build_unit_settings_response(hass, unit="slave_2")
        assert settings_enabled["external_input_enabled"] is True

        # Minor #9: enabling absolute_humidity_extract_air surfaces it in house compare entities.
        house_meta_abs = build_climate_history_meta_response(hass, scope="house")
        assert any(
            "absolute_humidity_extract_air" in u["entities"]
            for u in house_meta_abs["compare_units"]
        )

    async def test_fix_a_strategies_boundaries_ws_schemas_and_edge_cases(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        zulu = RoomConfig(key="slave_2", name="Zulu", profile="ii_fc", slave=2)
        alpha = RoomConfig(key="slave_3", name="Alpha", profile="ii_f", slave=3)
        bravo = RoomConfig(key="slave_4", name="Bravo", profile="ii_fc_voc", slave=4)
        plain = RoomConfig(key="slave_5", name="Plain", profile="s_plain", slave=5)

        # 1. Loaded coordinator with 0 configured rooms: system_health section stays visible;
        #    filters/house sections and dashboard overview return clean empty fallbacks.
        _entry, coord = _attach_loaded_entry(
            hass,
            rooms=[zulu, alpha, bravo, plain],
            states={},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        coord.rooms = []
        coord._rooms_by_key = {}
        empty_dash = build_dashboard_config(hass, language="en")
        assert [v["path"] for v in empty_dash["views"]] == ["overview", MAINTENANCE_VIEW_PATH]
        assert empty_dash["views"][0]["sections"][0]["cards"][0]["type"] == "markdown"
        assert (
            build_section_config(hass, section="system_health")["cards"][0]["type"]
            == "custom:meltem-system-health-card"
        )
        assert build_section_config(hass, section="filters")["cards"][0]["type"] == "markdown"
        assert build_section_config(hass, section="house")["cards"][0]["type"] == "markdown"
        assert build_climate_matrix_response(hass)["units"] == []
        assert build_filter_maintenance_response(hass)["filters"] == []
        assert build_system_health_response(hass)["units"] == []

        # 2. 1-unit cross-vent view strategy returns empty markdown with show_icon_and_title (not subview).
        coord.rooms = [zulu]
        coord._rooms_by_key = {zulu.key: zulu}
        coord.data = {zulu.key: RoomState()}
        cv_single = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        assert "subview" not in cv_single
        assert cv_single["show_icon_and_title"] is True
        assert cv_single["sections"][0]["cards"][0]["type"] == "markdown"

        # 3. 2-unit overview layout (max_columns=2, compact, overview KPIs) + cross-vent subview vs standalone.
        coord.rooms = [zulu, alpha]
        coord._rooms_by_key = {r.key: r for r in coord.rooms}
        coord.data = {r.key: RoomState() for r in coord.rooms}
        dash_two = build_dashboard_config(hass, language="en")
        ov_two = dash_two["views"][0]
        assert ov_two["max_columns"] == 2
        assert ov_two["sections"][0]["cards"][0]["cross_ventilation_path"] == (
            CROSS_VENTILATION_VIEW_PATH
        )
        assert ov_two["sections"][0]["cards"][0]["room_navigation_enabled"] is True
        two_room_cards = [s["cards"][0] for s in ov_two["sections"][1:]]
        assert all(c["layout"] == "compact" and c["kpi_mode"] == "overview" for c in two_room_cards)
        assert all("navigation_path" in c for c in two_room_cards)
        cv_dash = next(v for v in dash_two["views"] if v["path"] == CROSS_VENTILATION_VIEW_PATH)
        assert cv_dash["subview"] is True
        assert "show_icon_and_title" not in cv_dash
        cv_standalone = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        assert "subview" not in cv_standalone
        assert cv_standalone["show_icon_and_title"] is True

        # 4. 3 climate + 1 plain (4 total rooms, 3 climate): NO climate_matrix (threshold counts climate_rooms).
        zulu_state = (
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                extract_air_temperature=22.0,
                humidity_extract_air=55,
                co2_extract_air=820,
                filter_change_due=True,
                days_until_filter_change=5,
            )
            .with_read_health("flow", fresh)
            .with_read_health("filter", fresh)
        )
        alpha_state = (
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                extract_air_temperature=21.0,
                humidity_extract_air=50,
                filter_change_due=False,
                days_until_filter_change=0,
            )
            .with_read_health("flow", fresh)
            .with_read_health("filter", fresh)
        )
        bravo_state = (
            RoomState(
                supply_air_flow=25,
                extract_air_flow=25,
                extract_air_temperature=20.0,
                humidity_extract_air=48,
                filter_change_due=False,
                days_until_filter_change=25,
            )
            .with_read_health("flow", fresh)
            .with_read_health("filter", fresh)
        )
        plain_state = (
            RoomState(
                supply_air_flow=20,
                extract_air_flow=20,
                filter_change_due=False,
                days_until_filter_change=None,
            )
            .with_read_health("flow", fresh)
            .with_read_health("filter", fresh)
        )

        coord.rooms = [zulu, alpha, bravo, plain]
        coord._rooms_by_key = {r.key: r for r in coord.rooms}
        coord.data = {
            "slave_2": zulu_state,
            "slave_3": alpha_state,
            "slave_4": bravo_state,
            "slave_5": plain_state,
        }
        dash_3c1p = build_dashboard_config(hass, language="en")
        climate_3c1p = next(v for v in dash_3c1p["views"] if v["path"] == CLIMATE_VIEW_PATH)
        assert climate_3c1p["max_columns"] == 3
        climate_card_types = [s["cards"][0]["type"] for s in climate_3c1p["sections"]]
        assert "custom:meltem-climate-matrix-card" not in climate_card_types
        assert climate_card_types.count("custom:meltem-heat-recovery-card") == 3

        # 5. Filter sort bucket: both filter_change_due=True ("Zulu") and days<=0 ("Alpha") sort
        #    alphabetically together in the due bucket ahead of days=25 ("Bravo") and None ("Plain").
        filt = build_filter_maintenance_response(hass)
        assert [f["name"] for f in filt["filters"]] == ["Alpha", "Zulu", "Bravo", "Plain"]

        # 6. Climate matrix edge cases: offline unit, pending optimistic airflow, stale temperature/aq.
        #    Note: zulu/alpha/bravo only have "flow" & "filter" fresh (temperature/air_quality stale).
        coord._runtimes["slave_4"].read_failures = 3
        coord._writes.levels_overlay.set("slave_2", (60, 0))
        matrix_edge = build_climate_matrix_response(hass)
        m_zulu = next(u for u in matrix_edge["units"] if u["key"] == "slave_2")
        m_bravo = next(u for u in matrix_edge["units"] if u["key"] == "slave_4")
        # Pending optimistic unbalanced airflow derives operation_mode="unbalanced" while stale temp/aq stay None.
        assert m_zulu["supply_air_flow"] == 60
        assert m_zulu["extract_air_flow"] == 0
        assert m_zulu["operation_mode"] == "unbalanced"
        assert m_zulu["extract_air_temperature"] is None
        assert m_zulu["humidity_extract_air"] is None
        assert m_zulu["co2_extract_air"] is None
        # Offline unit exposes all live metrics as None.
        assert m_bravo["available"] is False
        assert m_bravo["supply_air_flow"] is None
        assert m_bravo["extract_air_temperature"] is None
        assert m_bravo["heat_recovery_efficiency"] is None
        coord._writes.levels_overlay.clear("slave_2")
        coord._runtimes["slave_4"].read_failures = 0

        # 7. AP 4 WS removal & Voluptuous WS schema validation.
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        assert "meltem_ventilation/maintenance_overview" not in ws_handlers
        assert "meltem_ventilation/subscribe_maintenance_overview" not in ws_handlers
        assert (
            build_section_config(hass, section="maintenance")["cards"][0]["type"]
            == "custom:meltem-house-control-card"
        )
        for cmd in (
            WS_TYPE_HOUSE_OVERVIEW,
            WS_TYPE_ROOM_OVERVIEW,
            WS_TYPE_CROSS_VENTILATION,
            WS_TYPE_CLIMATE_MATRIX,
            WS_TYPE_FILTER_MAINTENANCE,
            WS_TYPE_SYSTEM_HEALTH,
        ):
            schema = ws_handlers[cmd][1]
            validated = schema({"id": 1, "type": cmd, "language": "de"})
            assert validated["type"] == cmd
        meta_schema = ws_handlers[WS_TYPE_CLIMATE_HISTORY_META][1]
        assert (
            meta_schema({"id": 2, "type": WS_TYPE_CLIMATE_HISTORY_META, "scope": "house"})["scope"]
            == "house"
        )
        with pytest.raises(vol.Invalid):
            meta_schema({"id": 3, "type": WS_TYPE_CLIMATE_HISTORY_META, "scope": "invalid"})


class TestFrontendCodegenTools:
    def test_ws_types_and_translations_scripts_are_in_sync(self) -> None:
        assert generate_ws_types.main(["--check"]) == 0
        assert sync_translations.main(["--check"]) == 0
