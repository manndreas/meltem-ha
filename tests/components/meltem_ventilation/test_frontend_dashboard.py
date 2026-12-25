"""Tests for frontend Lovelace dashboard, view, and section strategy builders."""

from __future__ import annotations

from unittest.mock import patch

from homeassistant.core import HomeAssistant

from custom_components.meltem_ventilation.frontend import (
    build_dashboard_config,
    build_section_config,
    build_view_config,
)
from custom_components.meltem_ventilation.frontend.const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
)
from custom_components.meltem_ventilation.frontend.widgets import (
    EntryEntityIndex,
    resolve_entry_entity_index,
    room_view_path,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState

from ._frontend_helpers import (
    attach_loaded_entry,
    register_unit_entities,
    set_coordinator_rooms,
)


class TestDashboardLayouts:
    async def test_unloaded_and_zero_unit_fallbacks(self, hass: HomeAssistant) -> None:
        # Unloaded integration returns calm empty fallbacks without errors.
        assert build_dashboard_config(hass)["views"][0]["path"] == "overview"
        assert build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH)["path"] == (
            CROSS_VENTILATION_VIEW_PATH
        )
        assert build_view_config(hass, view=CLIMATE_VIEW_PATH)["sections"][0]["cards"][0][
            "type"
        ] == ("markdown")
        assert build_view_config(hass, view=MAINTENANCE_VIEW_PATH)["sections"][0]["cards"][0][
            "type"
        ] == ("markdown")
        assert build_section_config(hass, section="house")["cards"][0]["type"] == "markdown"

        # Loaded coordinator with 0 configured units keeps system_health section visible.
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        _entry, coord = attach_loaded_entry(
            hass, rooms=[living], states={}, transport_diag={"seconds_since_any_answer": 1.0}
        )
        set_coordinator_rooms(coord, [])
        empty_dash = build_dashboard_config(hass, language="en")
        assert [v["path"] for v in empty_dash["views"]] == ["overview", MAINTENANCE_VIEW_PATH]
        assert empty_dash["views"][0]["sections"][0]["cards"][0]["type"] == "markdown"
        assert (
            build_section_config(hass, section="system_health")["cards"][0]["type"]
            == "custom:meltem-system-health-card"
        )
        assert build_section_config(hass, section="filters")["cards"][0]["type"] == "markdown"
        assert build_section_config(hass, section="house")["cards"][0]["type"] == "markdown"

    async def test_single_plain_unit_overview_and_maintenance(self, hass: HomeAssistant) -> None:
        office = RoomConfig(key="slave_5", name="Office", profile="ii_plain", slave=5)
        attach_loaded_entry(hass, rooms=[office], states={"slave_5": RoomState()})

        # Room with registered entities (and even without) builds clean custom room card section.
        assert build_section_config(hass, section="room", unit="slave_5")["cards"][0]["type"] == (
            "custom:meltem-room-card"
        )

        # Single-unit overview renders 2-column room + chart layout with no redundant subview.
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

        # Standalone History view and 1-unit Cross-Vent view fallback.
        plain_climate = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert plain_climate["title"] == "History"
        assert plain_climate["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-climate-chart-card"
        )
        assert plain_climate["sections"][0]["cards"][0]["scope"] == "room"
        cv_single = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        assert "subview" not in cv_single
        assert cv_single["show_icon_and_title"] is True
        assert cv_single["sections"][0]["cards"][0]["type"] == "markdown"

    async def test_single_hrv_unit_overview_and_standalone_strategies(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # Single HRV unit: 2-column room layout directly on Overview, no redundant Climate tab.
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

        # Direct view strategies work without emitting dead room links.
        assert build_view_config(hass, view="room", unit="slave_2")["subview"] is True
        single_climate = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in single_climate["sections"][0]["cards"][0]
        assert "chart_sync_enabled" not in single_climate["sections"][0]["cards"][0]
        single_maint = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in single_maint["sections"][0]["cards"][0]
        assert "room_navigation_enabled" not in single_maint["sections"][1]["cards"][0]

    async def test_two_unit_overview_and_cross_vent_subview_vs_standalone(
        self, hass: HomeAssistant
    ) -> None:
        zulu = RoomConfig(key="slave_2", name="Zulu", profile="ii_fc", slave=2)
        alpha = RoomConfig(key="slave_3", name="Alpha", profile="ii_f", slave=3)
        attach_loaded_entry(
            hass,
            rooms=[zulu, alpha],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            transport_diag={"seconds_since_any_answer": 1.0},
        )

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

    async def test_plain_multi_unit_history_view_and_airflow_cross_vent_chart(
        self, hass: HomeAssistant
    ) -> None:
        plain_a = RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5)
        plain_b = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)
        attach_loaded_entry(
            hass,
            rooms=[plain_a, plain_b],
            states={"slave_5": RoomState(), "slave_6": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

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

    async def test_multi_unit_full_dashboard_room_views_maintenance_and_sections(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={r.key: RoomState() for r in rooms},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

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
        # overview + climate + maintenance + cross-vent subview + 3 room subviews
        assert len(full_dash["views"]) == 7

        # Room subview for climate unit vs plain unit vs plain unit with external input enabled.
        room_view = build_view_config(hass, view="room", unit="slave_2")
        assert room_view["subview"] is True
        assert room_view["path"] == "room-slave-2"
        assert [c["type"] for c in room_view["sections"][0]["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-unit-settings-card",
        ]
        assert room_view["sections"][0]["cards"][0]["layout"] == "full"
        assert room_view["sections"][0]["cards"][0]["kpi_mode"] == "air_quality"
        assert "show_kpis" not in room_view["sections"][0]["cards"][0]
        assert room_view["sections"][0]["cards"][1]["show_profile_badge"] is False
        assert room_view["sections"][0]["cards"][1]["show_unit_badge"] is False
        assert [c["type"] for c in room_view["sections"][1]["cards"]] == [
            "custom:meltem-heat-recovery-card",
            "custom:meltem-climate-chart-card",
        ]
        assert room_view["sections"][1]["cards"][0]["show_unit_badge"] is False
        assert room_view["sections"][1]["cards"][1]["show_profile_badge"] is False
        assert room_view["sections"][1]["cards"][1]["compact_title"] is True

        plain_room_view = build_view_config(hass, view="room", unit="slave_4")
        assert [c["type"] for c in plain_room_view["sections"][0]["cards"]] == [
            "custom:meltem-room-card"
        ]
        assert "show_kpis" not in plain_room_view["sections"][0]["cards"][0]
        assert "kpi_mode" not in plain_room_view["sections"][0]["cards"][0]
        assert [c["type"] for c in plain_room_view["sections"][1]["cards"]] == [
            "custom:meltem-climate-chart-card"
        ]

        register_unit_entities(hass, entry, "slave_4", [("number", "external_input_level")])
        coord.set_external_input_enabled("slave_4", "external_input_level", True)
        plain_with_ext = build_view_config(hass, view="room", unit="slave_4")
        assert [c["type"] for c in plain_with_ext["sections"][0]["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-unit-settings-card",
        ]

        # Maintenance view splits filters + logbook (left) and system health (right);
        # without logbook entities it keeps a balanced 2-column split.
        full_dash_en = build_dashboard_config(hass, language="en")
        dash_maint = next(v for v in full_dash_en["views"] if v["path"] == MAINTENANCE_VIEW_PATH)
        assert dash_maint["sections"][0]["cards"][0]["type"] == (
            "custom:meltem-filter-maintenance-card"
        )
        assert dash_maint["sections"][0]["cards"][0]["room_navigation_enabled"] is True
        assert dash_maint["sections"][0]["cards"][1]["type"] == "logbook"
        assert dash_maint["sections"][0]["cards"][1]["title"] == "System & fault log"
        assert dash_maint["sections"][0]["cards"][1]["name_detail"] == "auto"
        assert dash_maint["sections"][1]["cards"][0]["type"] == "custom:meltem-system-health-card"
        assert dash_maint["sections"][1]["cards"][0]["room_navigation_enabled"] is True

        standalone_maint = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in standalone_maint["sections"][0]["cards"][0]
        assert "room_navigation_enabled" not in standalone_maint["sections"][1]["cards"][0]

        with patch(
            "custom_components.meltem_ventilation.frontend.dashboard.resolve_entry_entity_index",
            return_value=EntryEntityIndex(
                gateway={},
                units={room.key: {} for room in coord.rooms},
                unit_device_ids={room.key: None for room in coord.rooms},
            ),
        ):
            no_logbook = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
            assert len(no_logbook["sections"]) == 2
            assert [c["type"] for c in no_logbook["sections"][0]["cards"]] == [
                "custom:meltem-filter-maintenance-card"
            ]
            assert [c["type"] for c in no_logbook["sections"][1]["cards"]] == [
                "custom:meltem-system-health-card"
            ]

        # View & section strategy routes (including unknown-unit markdown fallbacks).
        assert build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH)["path"] == (
            CROSS_VENTILATION_VIEW_PATH
        )
        assert build_view_config(hass, view=CLIMATE_VIEW_PATH)["path"] == CLIMATE_VIEW_PATH
        assert build_view_config(hass, view="overview")["path"] == "overview"
        assert build_view_config(hass, view="room", unit="nope")["path"] == "overview"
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
        room_sec = build_section_config(hass, section="room", unit="slave_2")["cards"][0]
        assert room_sec["type"] == "custom:meltem-room-card"
        assert "navigation_path" not in room_sec
        assert build_section_config(hass, section="room", unit="nope")["cards"][0]["type"] == (
            "markdown"
        )
        house_sec = build_section_config(hass, section="house")["cards"][0]
        assert house_sec["type"] == "custom:meltem-house-control-card"
        assert "room_navigation_enabled" not in house_sec
        assert "cross_ventilation_path" not in house_sec
        filter_sec = build_section_config(hass, section="filters")["cards"][0]
        assert filter_sec["type"] == "custom:meltem-filter-maintenance-card"
        assert "room_navigation_enabled" not in filter_sec
        health_sec = build_section_config(hass, section="system_health")["cards"][0]
        assert health_sec["type"] == "custom:meltem-system-health-card"
        assert "room_navigation_enabled" not in health_sec
        # Legacy removed "maintenance" section falls back to house card.
        assert (
            build_section_config(hass, section="maintenance")["cards"][0]["type"]
            == "custom:meltem-house-control-card"
        )

    async def test_climate_view_scaling_and_matrix_threshold(self, hass: HomeAssistant) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        office = RoomConfig(key="slave_4", name="Office", profile="ii_fc_voc", slave=4)
        kids = RoomConfig(key="slave_5", name="Kids", profile="ii_f", slave=5)
        bath = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)

        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_6": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # 1 climate + 1 plain: 2-col HRV + chart on Climate view; single-room temp chart on Cross-Vent.
        dash_1c = build_dashboard_config(hass, language="en")
        dash_1c_climate = next(v for v in dash_1c["views"] if v["path"] == CLIMATE_VIEW_PATH)
        assert dash_1c_climate["sections"][0]["cards"][0]["room_navigation_enabled"] is True
        assert dash_1c_climate["sections"][0]["cards"][0]["chart_sync_enabled"] is True
        standalone_1c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in standalone_1c["sections"][0]["cards"][0]
        assert standalone_1c["sections"][0]["cards"][0]["chart_sync_enabled"] is True
        assert standalone_1c["sections"][1]["cards"][0]["type"] == (
            "custom:meltem-climate-chart-card"
        )
        cv_1c = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        assert "subview" not in cv_1c
        assert cv_1c["show_icon_and_title"] is True
        assert cv_1c["sections"][1]["cards"][0]["scope"] == "room"
        assert cv_1c["sections"][1]["cards"][0]["unit"] == "slave_2"
        assert cv_1c["sections"][1]["cards"][0]["default_metric"] == "temp"

        # 2 climate rooms: 2 HRV cards below chart; room_navigation_enabled only in full dashboard.
        set_coordinator_rooms(
            coord, [living, office], {"slave_2": RoomState(), "slave_4": RoomState()}
        )
        dash_2c = next(
            v
            for v in build_dashboard_config(hass, language="en")["views"]
            if v["path"] == CLIMATE_VIEW_PATH
        )
        dash_2c_hrv = [
            s["cards"][0]
            for s in dash_2c["sections"][1:]
            if s["cards"][0]["type"] == "custom:meltem-heat-recovery-card"
        ]
        assert len(dash_2c_hrv) == 2
        assert all(
            c["room_navigation_enabled"] is True and c["chart_sync_enabled"] is True
            for c in dash_2c_hrv
        )
        standalone_2c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        standalone_2c_hrv = [s["cards"][0] for s in standalone_2c["sections"][1:]]
        assert all(
            "room_navigation_enabled" not in c and c["chart_sync_enabled"] is True
            for c in standalone_2c_hrv
        )

        # 3 climate + 1 plain (4 total, 3 climate): 3 columns, NO climate-matrix-card.
        set_coordinator_rooms(
            coord,
            [living, bedroom, office, bath],
            {r.key: RoomState() for r in (living, bedroom, office, bath)},
        )
        dash_3c = next(
            v
            for v in build_dashboard_config(hass, language="en")["views"]
            if v["path"] == CLIMATE_VIEW_PATH
        )
        assert dash_3c["title"] == "Climate & HRV"
        assert dash_3c["max_columns"] == 3
        assert dash_3c["sections"][0]["column_span"] == 3
        card_types_3c = [s["cards"][0]["type"] for s in dash_3c["sections"]]
        assert "custom:meltem-climate-matrix-card" not in card_types_3c
        assert card_types_3c.count("custom:meltem-heat-recovery-card") == 3
        standalone_3c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert standalone_3c["max_columns"] == 3
        assert all(
            "room_navigation_enabled" not in s["cards"][0]
            and s["cards"][0]["chart_sync_enabled"] is True
            for s in standalone_3c["sections"][1:]
        )

        # 4 climate + 1 plain: climate-matrix-card appears below full-span house chart.
        set_coordinator_rooms(
            coord,
            [living, bedroom, office, kids, bath],
            {r.key: RoomState() for r in (living, bedroom, office, kids, bath)},
        )
        dash_4c = next(
            v
            for v in build_dashboard_config(hass, language="en")["views"]
            if v["path"] == CLIMATE_VIEW_PATH
        )
        assert dash_4c["max_columns"] == 3
        assert dash_4c["sections"][0]["column_span"] == 3
        top_chart = dash_4c["sections"][0]["cards"][0]
        assert top_chart["type"] == "custom:meltem-climate-chart-card"
        assert top_chart["scope"] == "house"
        assert top_chart["default_metric"] == "temp"
        assert top_chart["show_unit_selector"] is True
        matrix_sec = dash_4c["sections"][1]
        assert matrix_sec["column_span"] == 3
        assert matrix_sec["cards"][0]["type"] == "custom:meltem-climate-matrix-card"
        assert matrix_sec["cards"][0]["room_navigation_enabled"] is True
        hrv_secs = dash_4c["sections"][2:]
        assert len(hrv_secs) == 4
        assert all(s["cards"][0]["type"] == "custom:meltem-heat-recovery-card" for s in hrv_secs)

        standalone_4c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        assert "room_navigation_enabled" not in standalone_4c["sections"][1]["cards"][0]
        assert all(
            "room_navigation_enabled" not in s["cards"][0] for s in standalone_4c["sections"][2:]
        )

    async def test_overview_tile_layout_threshold_at_seven_units(self, hass: HomeAssistant) -> None:
        rooms = [
            RoomConfig(key=f"slave_{idx}", name=f"Room {idx}", profile="ii_fc", slave=idx)
            for idx in range(2, 9)
        ]
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms[:6],
            states={r.key: RoomState() for r in rooms[:6]},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        ov_six = build_dashboard_config(hass, language="en")["views"][0]
        six_cards = [sec["cards"][0] for sec in ov_six["sections"][1:]]
        assert len(six_cards) == 6
        assert all(c["layout"] == "compact" and c["kpi_mode"] == "overview" for c in six_cards)

        set_coordinator_rooms(coord, rooms, {r.key: RoomState() for r in rooms})
        ov_seven = build_dashboard_config(hass, language="en")["views"][0]
        assert ov_seven["max_columns"] == 3
        seven_cards = [sec["cards"][0] for sec in ov_seven["sections"][1:]]
        assert len(seven_cards) == 7
        assert all(
            c["layout"] == "tile" and c["kpi_mode"] == "overview" and "navigation_path" in c
            for c in seven_cards
        )

        # Standalone overview view strategy uses tile layout too, omitting dead relative links.
        standalone_ov = build_view_config(hass, view="overview", language="en")
        assert "cross_ventilation_path" not in standalone_ov["sections"][0]["cards"][0]
        assert "room_navigation_enabled" not in standalone_ov["sections"][0]["cards"][0]
        assert all(
            "navigation_path" not in sec["cards"][0] for sec in standalone_ov["sections"][1:]
        )

    def test_room_view_path_ascii_slugification_and_collision_disambiguation(self) -> None:
        assert room_view_path("slave_2") == "room-slave-2"
        assert room_view_path("büro_süd") == "room-buro-sud"
        colliding_rooms = (
            RoomConfig(key="living_room", name="Living 1", profile="ii_plain", slave=2),
            RoomConfig(key="living-room", name="Living 2", profile="ii_plain", slave=3),
        )
        assert room_view_path("living_room", rooms=colliding_rooms, slave=2) == "room-living-room-2"
        assert room_view_path("living-room", rooms=colliding_rooms, slave=3) == "room-living-room-3"

    async def test_whitespace_language_and_unit_fallbacks_and_bcp47_normalization(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3),
        ]
        attach_loaded_entry(
            hass,
            rooms=rooms,
            states={r.key: RoomState() for r in rooms},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        hass.config.language = "de"

        # Whitespace-only language override falls back to hass.config.language instead of "en".
        assert build_dashboard_config(hass, language="   ")["title"] == "Meltem Lüftung"
        assert build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="  ")["title"] == (
            "Wartung & System"
        )
        assert build_section_config(hass, section="room", unit="missing", language=" ")["cards"][0][
            "title"
        ] == ("Keine Meltem-Geräte eingerichtet")

        # BCP-47 regional tag normalizes cleanly; unsupported locale falls back to English.
        assert build_dashboard_config(hass, language="de-AT")["title"] == "Meltem Lüftung"
        assert build_dashboard_config(hass, language="fr-FR")["title"] == "Meltem Ventilation"

        # Whitespace-only unit on multi-room climate_chart resolves to house chart like unit=None.
        blank_chart = build_section_config(hass, section="climate_chart", unit="   ")["cards"][0]
        assert blank_chart["type"] == "custom:meltem-climate-chart-card"
        assert blank_chart["scope"] == "house"
        assert blank_chart["show_unit_selector"] is True

    async def test_dashboard_reuses_single_entity_index_pass_for_plain_rooms(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
            RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5),
        ]
        entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={r.key: RoomState() for r in rooms},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        register_unit_entities(hass, entry, "slave_4", [("number", "external_input_level")])
        coord.set_external_input_enabled("slave_4", "external_input_level", True)

        with patch(
            "custom_components.meltem_ventilation.frontend.dashboard.resolve_entry_entity_index",
            wraps=resolve_entry_entity_index,
        ) as spy_index:
            dash = build_dashboard_config(hass, language="en")

        assert spy_index.call_count == 1
        bath_view = next(v for v in dash["views"] if v["path"] == "room-slave-4")
        hall_view = next(v for v in dash["views"] if v["path"] == "room-slave-5")
        assert [c["type"] for c in bath_view["sections"][0]["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-unit-settings-card",
        ]
        assert [c["type"] for c in hall_view["sections"][0]["cards"]] == ["custom:meltem-room-card"]

    async def test_dashboard_colliding_room_slugs_match_overview_links_and_subviews(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="living_room", name="Living North", profile="ii_plain", slave=2),
            RoomConfig(key="living-room", name="Living South", profile="ii_f", slave=3),
        ]
        attach_loaded_entry(
            hass,
            rooms=rooms,
            states={r.key: RoomState() for r in rooms},
            transport_diag={"seconds_since_any_answer": 1.0},
        )

        dash = build_dashboard_config(hass, language="en")
        ov_paths = [sec["cards"][0]["navigation_path"] for sec in dash["views"][0]["sections"][1:]]
        subview_paths = [
            view["path"] for view in dash["views"] if view.get("path", "").startswith("room-")
        ]
        assert ov_paths == ["room-living-room-2", "room-living-room-3"]
        assert subview_paths == ov_paths

    async def test_multi_entry_isolation_and_mutable_grid_options_safety(
        self, hass: HomeAssistant
    ) -> None:
        gw1_rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
        ]
        gw2_room = RoomConfig(key="gw2_office", name="Office", profile="ii_plain", slave=2)
        attach_loaded_entry(
            hass,
            rooms=gw1_rooms,
            states={r.key: RoomState() for r in gw1_rooms},
            entry_id="dash-gw-1",
            port="/dev/serial/by-id/usb-dash-gw1",
        )
        entry2, _coord2 = attach_loaded_entry(
            hass,
            rooms=[gw2_room],
            states={"gw2_office": RoomState()},
            entry_id="dash-gw-2",
            port="/dev/serial/by-id/usb-dash-gw2",
        )

        # Explicit entry_id scopes the full dashboard to entry 2 (single plain unit layout).
        gw2_dash = build_dashboard_config(hass, entry_id=entry2.entry_id, language="en")
        assert [v["path"] for v in gw2_dash["views"]] == ["overview", MAINTENANCE_VIEW_PATH]
        assert gw2_dash["views"][0]["sections"][0]["cards"][0]["unit"] == "gw2_office"

        # Unknown entry_id falls back cleanly to empty overview without leaking entry 1.
        missing_dash = build_dashboard_config(hass, entry_id="missing-entry", language="en")
        assert [v["path"] for v in missing_dash["views"]] == ["overview"]
        assert missing_dash["views"][0]["sections"][0]["cards"][0]["type"] == "markdown"

        # Section strategy resolves a room on the second gateway by display name.
        gw2_sec = build_section_config(hass, section="room", unit="Office", language="en")
        assert gw2_sec["cards"][0]["unit"] == "gw2_office"

        # Returned card configs own independent grid_options dicts.
        gw1_dash = build_dashboard_config(hass, entry_id="dash-gw-1", language="en")
        first_card = gw1_dash["views"][0]["sections"][0]["cards"][0]
        second_card = gw1_dash["views"][0]["sections"][1]["cards"][0]
        first_card["grid_options"]["columns"] = 6
        assert second_card["grid_options"]["columns"] == "full"
