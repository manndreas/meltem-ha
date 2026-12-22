"""Tests for Meltem frontend infrastructure, i18n, WebSocket API, panel, and codegen tools."""

from __future__ import annotations

import asyncio
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock, MagicMock, patch

import orjson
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
    build_dashboard_config,
    build_house_overview_response,
    build_room_overview_response,
    build_section_config,
    build_view_config,
)
from custom_components.meltem_ventilation.frontend.const import (
    DASHBOARD_URL_PATH,
    FRONTEND_STATIC_URL,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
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
    opt_str,
    resolve_entity_id,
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

    def __init__(self, *, fail_send: bool = False) -> None:
        self.subscriptions: dict[int, Any] = {}
        self.results: list[tuple[int, Any]] = []
        self.events: list[tuple[int, Any]] = []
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
    def test_locale_loading_normalization_and_formatting(self) -> None:
        assert i18n.available_locales() == ("en", "de")
        assert i18n.normalize_language(None) == "en"
        assert i18n.normalize_language("de-AT") == "de"
        assert i18n.normalize_language("fr-FR") == "en"
        assert i18n.t("de", "dashboard.view_overview") == "Übersicht"
        assert i18n.t("en", "alerts.unit_error_title", unit="Living") == "Living: Device error"
        assert i18n.t_or("de", "missing.key", "Fallback {v}", v=3) == "Fallback 3"
        assert i18n.t_or("en", "dashboard.sidebar_title", "X") == "Meltem"
        assert "retry" in i18n.t_section("de", "common_ui")
        assert i18n.format_number(12.0, "en") == "12"
        assert i18n.format_number(12.5, "de") == "12,5"
        assert i18n.format_number(12.56, "de", decimals=1) == "12,6"

        with pytest.raises(KeyError):
            i18n.t("en", "does.not.exist")
        with pytest.raises(KeyError):
            i18n.t_section("en", "dashboard.title")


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
        assert add_js.call_args.args[1] == f"{FRONTEND_STATIC_URL}?v={_read_manifest_version()}"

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
        assert loaded["views"][0]["path"] == "overview"
        frag = await dash.async_json(False)
        assert b"overview" in orjson.dumps(frag)
        with patch.object(dash, "_config_updated") as updated:
            dash.notify_updated()
        updated.assert_called_once()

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

            # During UNLOAD_IN_PROGRESS reload the sidebar panel stays registered (no flicker).
            entry.mock_state(hass, ConfigEntryState.UNLOAD_IN_PROGRESS)
            await async_sync_sidebar_dashboard(hass, unloading_entry_id=entry.entry_id)
            assert DASHBOARD_URL_PATH in lovelace_data.dashboards
            rem_panel.assert_not_called()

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
    async def test_subscription_deduplicates_and_omits_unchanged_labels(
        self, hass: HomeAssistant
    ) -> None:
        conn = _FakeWsConnection()
        tick = {"count": 0, "flow": 30, "label": "Retry"}

        def _build() -> dict[str, Any]:
            tick["count"] += 1
            return {
                "entry_id": "e1",
                "unit_key": "slave_2",
                "server_now_utc": f"2026-12-22T20:00:0{tick['count']}+00:00",
                "supply_level": tick["flow"],
                "labels": {"retry": tick["label"]},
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
        assert conn.events[0][1]["labels"] == {"retry": "Retry"}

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

        # Semantic change pushes without repeating unchanged static labels.
        tick["flow"] = 50
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_CONFIG)
        await asyncio.sleep(0.08)
        assert len(conn.events) == 2
        assert conn.events[1][1]["supply_level"] == 50
        assert "labels" not in conn.events[1][1]

        # Changed labels are re-sent.
        tick["label"] = "Erneut"
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        await asyncio.sleep(0.08)
        assert len(conn.events) == 3
        assert conn.events[2][1]["labels"] == {"retry": "Erneut"}

        # Unsubscribe cancels pending flushes cleanly.
        tick["flow"] = 70
        async_notify_frontend_update(hass, entry_id="e1", topic=FRONTEND_TOPIC_ROOM)
        conn.subscriptions[1]()
        await asyncio.sleep(0.08)
        assert len(conn.events) == 3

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
        empty_room = build_room_overview_response(hass, unit="slave_2")
        assert empty_room["found"] is False
        assert build_dashboard_config(hass)["views"][0]["path"] == "overview"
        assert build_section_config(hass, section="house")["cards"][0]["type"] == "markdown"

        now = hass.loop.time()
        del now
        from homeassistant.util import dt as dt_util

        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            frost_protection_active=True,
            error_status=True,
            filter_change_due=True,
            days_until_filter_change=0,
        )
        for group in ("flow", "flow_control", "intensive", "status", "filter"):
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
        coord._runtimes["slave_3"].read_failures = 3  # noqa: SLF001
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )

        house = build_house_overview_response(hass, language="en")
        assert house["found"] is True
        assert house["gateway_connected"] is False
        assert house["configured_unit_count"] == 3
        assert house["totals_complete"] is False
        assert len(house["unknown_units"]) == 2
        codes = {a["code"] for a in house["alerts"]}
        assert {"gateway_offline", "unit_offline", "unit_error", "unit_frost", "unit_filter"} <= (
            codes
        )

        # Room lookup by key, name, device_id, entity_id, and missing
        by_name = build_room_overview_response(hass, unit="living room")
        assert by_name["found"] is True
        assert by_name["write_status"] == "pending"
        assert by_name["unit_key"] == "slave_2"
        supply_eid = resolve_entity_id(hass, f"{DOMAIN}_{_entry.entry_id}_slave_2_supply_level")
        assert supply_eid is not None
        by_eid = build_room_overview_response(hass, entity_id=supply_eid)
        assert by_eid["unit_key"] == "slave_2"
        dev_id = house["units"][0]["device_id"]
        assert dev_id is not None
        assert build_room_overview_response(hass, unit=dev_id)["unit_key"] == "slave_2"
        assert build_room_overview_response(hass, unit="nonexistent")["found"] is False
        assert build_room_overview_response(hass)["found"] is False
        assert build_room_overview_response(hass, entity_id="sensor.missing")["found"] is False
        assert resolve_entity_id(hass, "missing-uid") is None
        assert build_room_overview_response(hass, unit="slave_3")["write_status"] is None

        # Single-unit default resolution, gateway connected, complete totals, and empty registries
        unloaded = MockConfigEntry(domain=DOMAIN, title="Unloaded", data={CONF_PORT: "/dev/null"})
        unloaded.add_to_hass(hass)
        single_room = RoomConfig(key="slave_5", name="Office", profile="ii_plain", slave=5)
        single_state = RoomState(supply_air_flow=30, extract_air_flow=30).with_read_health(
            "flow", fresh
        )
        coord.rooms = [single_room]
        coord._rooms_by_key = {single_room.key: single_room}  # noqa: SLF001
        coord._runtimes[single_room.key] = coord._runtimes["slave_2"]  # noqa: SLF001
        coord.data = {single_room.key: single_state}
        coord.client.transport_diagnostics = lambda: {}  # type: ignore[method-assign]
        assert build_house_overview_response(hass, language="en")["gateway_connected"] is None
        coord.client.transport_diagnostics = lambda: {"seconds_since_any_answer": 5.0}  # type: ignore[method-assign]
        single_house = build_house_overview_response(hass, language="en")
        assert single_house["gateway_connected"] is True
        assert single_house["totals_complete"] is True
        assert single_house["total_airflow_balance"] == 0
        assert build_room_overview_response(hass)["unit_key"] == "slave_5"
        with patch.object(coord, "unit_display_name", return_value="Renamed Office"):
            assert build_room_overview_response(hass, unit="renamed office")["unit_key"] == (
                "slave_5"
            )
        # Room with no registered entities still builds clean empty section cards.
        assert build_section_config(hass, section="room", unit="slave_5")["cards"][0]["type"] == (
            "heading"
        )
        # Restore multi-room coordinator for subsequent assertions
        coord.rooms = rooms
        coord._rooms_by_key = {r.key: r for r in rooms}  # noqa: SLF001
        coord.data = {"slave_2": living_state, "slave_3": offline_state, "slave_4": RoomState()}

        # Dashboard, view, and section strategies
        full_dash = build_dashboard_config(hass, language="de")
        assert full_dash["title"] == "Meltem Lüftung"
        assert full_dash["views"][0]["max_columns"] == 3
        assert len(full_dash["views"]) == 4  # overview + 3 room subviews
        room_view = build_view_config(hass, view="room", unit="slave_2")
        assert room_view["subview"] is True
        assert room_view["path"] == "room-slave-2"
        assert build_view_config(hass, view="overview")["path"] == "overview"
        assert build_section_config(hass, section="room", unit="slave_2")["cards"][0]["heading"]
        assert build_section_config(hass, section="room", unit="nope")["cards"][0]["type"] == (
            "markdown"
        )
        assert build_section_config(hass, section="house")["cards"][0]["type"] == "heading"

        # Register and invoke WebSocket handlers
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
        for cmd in (
            WS_TYPE_DASHBOARD_CONFIG,
            WS_TYPE_HOUSE_OVERVIEW,
            WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
            WS_TYPE_ROOM_OVERVIEW,
            WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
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

        sub_handler = ws_handlers[WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW][0]
        sub_handler(
            hass,
            conn,
            {"id": 5, "type": WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, "unit": "slave_2"},
        )
        assert 5 in conn.subscriptions
        conn.subscriptions[5]()


class TestFrontendCodegenTools:
    def test_ws_types_and_translations_scripts_are_in_sync(self) -> None:
        assert generate_ws_types.main(["--check"]) == 0
        assert sync_translations.main(["--check"]) == 0
