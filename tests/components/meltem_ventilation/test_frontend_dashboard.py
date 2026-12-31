"""Tests for frontend Lovelace dashboard, view, and section strategy builders."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import MappingProxyType
from typing import Final
from unittest.mock import patch

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.frontend import (
    build_dashboard_config,
    build_section_config,
    build_view_config,
)
from custom_components.meltem_ventilation.frontend.const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    DASHBOARD_ICON,
    DEVICE_CONFIG_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
    SETTINGS_VIEW_PATH,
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

_COMMON_CARD_KEYS: Final[frozenset[str]] = frozenset({"type", "show_header", "grid_options"})
_ALLOWED_CARD_KEYS: Final[Mapping[str, frozenset[str]]] = MappingProxyType(
    {
        "custom:meltem-house-control-card": _COMMON_CARD_KEYS
        | {"cross_ventilation_path", "room_navigation_enabled", "compact_alerts"},
        "custom:meltem-room-card": _COMMON_CARD_KEYS
        | {"unit", "layout", "kpi_mode", "navigation_path"},
        "custom:meltem-cross-ventilation-card": _COMMON_CARD_KEYS,
        "custom:meltem-heat-recovery-card": _COMMON_CARD_KEYS
        | {"unit", "show_unit_badge", "room_navigation_enabled", "chart_sync_enabled"},
        "custom:meltem-climate-chart-card": _COMMON_CARD_KEYS
        | {
            "scope",
            "default_metric",
            "default_house_temp_mode",
            "default_range",
            "unit",
            "show_unit_selector",
            "show_profile_badge",
            "compact_title",
        },
        "custom:meltem-climate-matrix-card": _COMMON_CARD_KEYS | {"room_navigation_enabled"},
        "custom:meltem-unit-settings-card": _COMMON_CARD_KEYS
        | {"unit", "entry_id", "show_profile_badge", "show_unit_badge", "sync_selected_unit"},
        "custom:meltem-schedule-card": _COMMON_CARD_KEYS
        | {"unit", "entry_id", "show_profile_badge", "show_unit_badge", "sync_selected_unit"},
        "custom:meltem-device-config-hub-card": _COMMON_CARD_KEYS
        | {"entry_id", "room_navigation_enabled"},
        "custom:meltem-integration-settings-card": _COMMON_CARD_KEYS | {"entry_id"},
        "custom:meltem-filter-maintenance-card": _COMMON_CARD_KEYS | {"room_navigation_enabled"},
        "custom:meltem-system-health-card": _COMMON_CARD_KEYS
        | {"room_navigation_enabled", "device_config_path"},
    }
)
_VIEW_BASE_KEYS: Final[frozenset[str]] = frozenset(
    {"title", "path", "icon", "type", "max_columns", "sections"}
)
_MARKDOWN_CARD_KEYS: Final[frozenset[str]] = frozenset({"type", "title", "content", "grid_options"})
_LOGBOOK_CARD_KEYS: Final[frozenset[str]] = frozenset(
    {"type", "title", "hours_to_show", "name_detail", "entities", "grid_options"}
)
_UNIT_REQUIRED_CARDS: Final[frozenset[str]] = frozenset(
    {
        "custom:meltem-room-card",
        "custom:meltem-heat-recovery-card",
        "custom:meltem-unit-settings-card",
        "custom:meltem-schedule-card",
    }
)


def _attach_rooms(
    hass: HomeAssistant,
    rooms: Sequence[RoomConfig],
    *,
    entry_id: str = "meltem-frontend-entry",
    port: str = "/dev/serial/by-id/usb-meltem",
) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator]:
    """Attach a loaded entry whose rooms all start with empty baseline states."""

    return attach_loaded_entry(
        hass,
        rooms=rooms,
        states={room.key: RoomState() for room in rooms},
        entry_id=entry_id,
        port=port,
    )


def _set_rooms(coordinator: MeltemDataUpdateCoordinator, rooms: Sequence[RoomConfig]) -> None:
    """Replace coordinator rooms with empty baseline states."""

    set_coordinator_rooms(coordinator, rooms, {room.key: RoomState() for room in rooms})


def _expected_card(card_type: str, **options: object) -> dict[str, object]:
    """Build the exact Lovelace config dict expected for one Meltem custom card."""

    return {
        "type": f"custom:{card_type}",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
        **options,
    }


def _view_by_path[V: Mapping[str, object]](views: Sequence[V], path: str) -> V:
    """Return the unique Lovelace view with ``path``."""

    matches = [view for view in views if view.get("path") == path]
    assert len(matches) == 1, f"Expected unique view {path!r}, found {len(matches)}"
    return matches[0]


def _assert_valid_custom_card(card: Mapping[str, object], card_type: str) -> None:
    allowed = _ALLOWED_CARD_KEYS.get(card_type)
    assert allowed is not None, f"Unexpected custom card type: {card_type!r}"
    assert set(card) <= allowed, f"Unexpected keys on {card_type}: {set(card) - allowed}"
    assert card["show_header"] is True
    assert card["grid_options"] == {"columns": "full", "rows": "auto"}

    if card_type in _UNIT_REQUIRED_CARDS:
        assert isinstance(card.get("unit"), str) and card["unit"]

    if card_type == "custom:meltem-climate-chart-card":
        scope = card["scope"]
        assert scope in {"room", "house"}
        assert card["default_metric"] in {"airflow", "temp"}
        if "default_house_temp_mode" in card:
            assert card["default_house_temp_mode"] in {"summary", "rooms"}
            assert scope == "house"
        assert card["default_range"] == "24h"
        if scope == "room":
            assert isinstance(card.get("unit"), str) and card["unit"]
        else:
            assert "unit" not in card
    elif card_type == "custom:meltem-room-card":
        assert card["layout"] in {"full", "compact", "tile"}
        if "kpi_mode" in card:
            assert card["kpi_mode"] in {"all", "overview", "air_quality", "none"}


def _assert_valid_card(card: object) -> None:
    assert isinstance(card, Mapping)
    assert all(value is not None for value in card.values()), f"Card leaked None: {card!r}"
    card_type = card.get("type")
    assert isinstance(card_type, str)

    if card_type.startswith("custom:"):
        _assert_valid_custom_card(card, card_type)
        return
    if card_type == "markdown":
        assert set(card) == _MARKDOWN_CARD_KEYS
        assert isinstance(card["title"], str) and card["title"]
        assert isinstance(card["content"], str) and card["content"]
        assert card["grid_options"] == {"columns": "full"}
        return
    if card_type == "logbook":
        assert set(card) == _LOGBOOK_CARD_KEYS
        assert isinstance(card["title"], str) and card["title"]
        assert card["hours_to_show"] == 24
        assert card["name_detail"] == "auto"
        entities = card["entities"]
        assert isinstance(entities, list) and entities
        assert all(isinstance(entity_id, str) and entity_id for entity_id in entities)
        assert card["grid_options"] == {"columns": "full", "rows": "auto"}
        return
    raise AssertionError(f"Unexpected card type: {card_type!r}")


def _assert_valid_section(section: object, *, max_columns: int | None = None) -> None:
    assert isinstance(section, Mapping)
    assert set(section) <= {"type", "cards", "column_span"}
    assert section["type"] == "grid"
    if "column_span" in section:
        span = section["column_span"]
        assert isinstance(span, int) and not isinstance(span, bool) and span > 1
        if max_columns is not None:
            assert span <= max_columns
    cards = section["cards"]
    assert isinstance(cards, list) and cards
    for card in cards:
        _assert_valid_card(card)


def _assert_valid_view(view: object) -> None:
    assert isinstance(view, Mapping)
    assert view.get("type") == "sections"
    assert isinstance(view.get("title"), str) and view["title"]
    assert isinstance(view.get("path"), str) and view["path"]
    icon = view.get("icon")
    assert isinstance(icon, str) and icon.startswith("mdi:")
    max_columns = view.get("max_columns")
    assert isinstance(max_columns, int) and not isinstance(max_columns, bool)
    assert max_columns in {2, 3}

    if "subview" in view:
        assert set(view) <= _VIEW_BASE_KEYS | {"subview", "back_path"}
        assert view["subview"] is True
        if "back_path" in view:
            assert isinstance(view["back_path"], str) and view["back_path"]
    else:
        assert set(view) == _VIEW_BASE_KEYS | {"show_icon_and_title"}
        assert view["show_icon_and_title"] is True

    sections = view["sections"]
    assert isinstance(sections, list) and sections
    for section in sections:
        _assert_valid_section(section, max_columns=max_columns)


def _assert_valid_dashboard(dashboard: object) -> None:
    assert isinstance(dashboard, Mapping)
    assert set(dashboard) == {"title", "views"}
    assert isinstance(dashboard["title"], str) and dashboard["title"]
    views = dashboard["views"]
    assert isinstance(views, list) and views
    paths: list[str] = []
    top_level_paths: set[str] = set()
    subview_paths: set[str] = set()
    for view in views:
        _assert_valid_view(view)
        path = view["path"]
        paths.append(path)
        if view.get("subview") is True:
            subview_paths.add(path)
        else:
            top_level_paths.add(path)
    assert len(paths) == len(set(paths)), f"Duplicate view paths: {paths}"

    # Every relative link, back_path, or room-navigation toggle must resolve to real views.
    room_subview_paths = {path for path in subview_paths if path.startswith("room-")}
    for view in views:
        if "back_path" in view:
            assert view["back_path"] in top_level_paths, (
                f"Subview {view['path']!r} has missing back_path {view['back_path']!r}"
            )
        for section in view["sections"]:
            for card in section["cards"]:
                for link_key in (
                    "navigation_path",
                    "cross_ventilation_path",
                    "device_config_path",
                ):
                    if link_key in card:
                        assert card[link_key] in subview_paths, (
                            f"Card {card['type']!r} links to missing subview {card[link_key]!r}"
                        )
                if card.get("room_navigation_enabled") is True:
                    assert room_subview_paths, (
                        f"Card {card['type']!r} enables room navigation without room subviews"
                    )


class TestDashboardLayouts:
    async def test_unloaded_and_zero_unit_fallbacks(self, hass: HomeAssistant) -> None:
        # Unloaded integration returns calm empty fallbacks without errors.
        assert DASHBOARD_ICON == "mdi:fan"
        unloaded_dash = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(unloaded_dash)
        assert unloaded_dash["title"] == "Meltem Ventilation"
        assert [v["path"] for v in unloaded_dash["views"]] == [OVERVIEW_VIEW_PATH]
        assert unloaded_dash["views"][0]["icon"] == "mdi:home-outline"
        assert unloaded_dash["views"][0]["sections"][0]["cards"][0]["type"] == "markdown"
        assert (
            unloaded_dash["views"][0]["sections"][0]["cards"][0]["title"]
            == "No Meltem units configured"
        )

        for view_name, expected_path in (
            (OVERVIEW_VIEW_PATH, OVERVIEW_VIEW_PATH),
            (CROSS_VENTILATION_VIEW_PATH, CROSS_VENTILATION_VIEW_PATH),
            (CLIMATE_VIEW_PATH, CLIMATE_VIEW_PATH),
            (MAINTENANCE_VIEW_PATH, MAINTENANCE_VIEW_PATH),
            (DEVICE_CONFIG_VIEW_PATH, DEVICE_CONFIG_VIEW_PATH),
            ("room", OVERVIEW_VIEW_PATH),
        ):
            view = build_view_config(hass, view=view_name, unit="slave_2", language="en")
            _assert_valid_view(view)
            assert view["path"] == expected_path
            assert "subview" not in view
            assert view["sections"][0]["cards"][0]["type"] == "markdown"

        for sec_name in ("house", "system_health"):
            sec = build_section_config(hass, section=sec_name, language="en")
            _assert_valid_section(sec)
            assert sec["cards"][0]["type"] == "markdown"

        # Loaded coordinator with 0 configured units mounts house-control + system health + settings.
        empty_entry, _empty_coord = _attach_rooms(hass, [])
        empty_dash = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(empty_dash)
        assert [v["path"] for v in empty_dash["views"]] == [
            OVERVIEW_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            SETTINGS_VIEW_PATH,
        ]
        assert empty_dash["views"][0]["sections"][0]["column_span"] == 2
        assert empty_dash["views"][0]["sections"][0]["cards"] == [
            _expected_card("meltem-house-control-card", compact_alerts=True)
        ]
        empty_maint = empty_dash["views"][1]
        assert len(empty_maint["sections"]) == 3
        assert empty_maint["sections"][0]["cards"] == [
            _expected_card("meltem-filter-maintenance-card")
        ]
        assert empty_maint["sections"][1]["cards"] == [_expected_card("meltem-system-health-card")]
        assert empty_maint["sections"][2]["column_span"] == 2
        empty_logbook = empty_maint["sections"][2]["cards"][0]
        assert empty_logbook["type"] == "logbook"
        assert empty_logbook["entities"] == [
            resolve_entry_entity_index(hass, empty_entry.entry_id, ()).gateway[
                "gateway_connectivity"
            ]
        ]
        empty_settings = empty_dash["views"][2]
        assert "subview" not in empty_settings
        assert len(empty_settings["sections"]) == 1
        assert empty_settings["sections"][0]["column_span"] == 2
        assert empty_settings["sections"][0]["cards"] == [
            _expected_card("meltem-integration-settings-card")
        ]

        for view_name in (CLIMATE_VIEW_PATH, CROSS_VENTILATION_VIEW_PATH):
            empty_view = build_view_config(hass, view=view_name, language="en")
            _assert_valid_view(empty_view)
            assert empty_view["sections"][0]["cards"][0]["type"] == "markdown"

        for settings_alias in (SETTINGS_VIEW_PATH, DEVICE_CONFIG_VIEW_PATH):
            empty_settings_view = build_view_config(hass, view=settings_alias, language="en")
            _assert_valid_view(empty_settings_view)
            assert empty_settings_view["path"] == settings_alias
            assert empty_settings_view["sections"][0]["cards"] == [
                _expected_card("meltem-integration-settings-card")
            ]

        health_sec = build_section_config(hass, section="system_health", language="en")
        _assert_valid_section(health_sec)
        assert health_sec["cards"] == [_expected_card("meltem-system-health-card")]

        int_settings_sec = build_section_config(hass, section="integration_settings", language="en")
        _assert_valid_section(int_settings_sec)
        assert int_settings_sec["cards"] == [_expected_card("meltem-integration-settings-card")]

        for sec_name in ("filters", "house", "climate_chart", "room"):
            empty_sec = build_section_config(hass, section=sec_name, language="en")
            _assert_valid_section(empty_sec)
            assert empty_sec["cards"][0]["type"] == "markdown"

    async def test_single_plain_unit_overview_and_maintenance(self, hass: HomeAssistant) -> None:
        office = RoomConfig(key="slave_5", name="Office", profile="ii_plain", slave=5)
        _attach_rooms(hass, [office])

        # Room and climate_chart sections resolve both explicit unit and single-unit default.
        for unit_arg in ("slave_5", None):
            room_sec = build_section_config(hass, section="room", unit=unit_arg, language="en")
            _assert_valid_section(room_sec)
            assert room_sec["cards"] == [
                _expected_card("meltem-room-card", unit="slave_5", layout="full")
            ]

        default_chart_sec = build_section_config(hass, section="climate_chart", language="en")
        _assert_valid_section(default_chart_sec)
        assert default_chart_sec["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_5",
                default_metric="airflow",
                default_range="24h",
            )
        ]

        # Single-unit overview renders 2-column room + chart + unit settings + schedule layout.
        single_dash = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(single_dash)
        assert [v["path"] for v in single_dash["views"]] == [
            OVERVIEW_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            SETTINGS_VIEW_PATH,
        ]
        overview = single_dash["views"][0]
        assert overview["max_columns"] == 2
        assert len(overview["sections"]) == 4
        assert overview["sections"][0]["cards"] == [
            _expected_card("meltem-room-card", unit="slave_5", layout="full")
        ]
        assert "column_span" not in overview["sections"][1]
        assert overview["sections"][1]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_5",
                default_metric="airflow",
                default_range="24h",
                show_profile_badge=False,
                compact_title=True,
            )
        ]
        assert overview["sections"][2]["cards"] == [
            _expected_card(
                "meltem-unit-settings-card",
                unit="slave_5",
                show_profile_badge=False,
                show_unit_badge=False,
            )
        ]
        assert overview["sections"][3]["cards"] == [
            _expected_card(
                "meltem-schedule-card",
                unit="slave_5",
                show_unit_badge=False,
            )
        ]
        maint = single_dash["views"][1]
        assert len(maint["sections"]) == 3
        assert maint["sections"][0]["cards"] == [_expected_card("meltem-filter-maintenance-card")]
        assert maint["sections"][1]["cards"] == [_expected_card("meltem-system-health-card")]
        assert maint["sections"][2]["column_span"] == 2
        assert maint["sections"][2]["cards"][0]["type"] == "logbook"

        settings_view = single_dash["views"][2]
        assert "subview" not in settings_view
        assert "back_path" not in settings_view
        assert settings_view["icon"] == "mdi:cog-outline"
        assert settings_view["max_columns"] == 2
        assert settings_view["sections"][0]["column_span"] == 2
        assert settings_view["sections"][0]["cards"] == [
            _expected_card("meltem-integration-settings-card")
        ]
        assert settings_view["sections"][1]["column_span"] == 2
        assert settings_view["sections"][1]["cards"] == [
            _expected_card("meltem-device-config-hub-card")
        ]
        assert settings_view["sections"][2]["cards"] == [
            _expected_card("meltem-unit-settings-card", unit="slave_5", sync_selected_unit=True)
        ]
        assert settings_view["sections"][3]["cards"] == [
            _expected_card("meltem-schedule-card", unit="slave_5", sync_selected_unit=True)
        ]

        # Standalone History, Cross-Vent fallback, and implicit single-unit standalone room view.
        plain_climate = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(plain_climate)
        assert plain_climate["title"] == "History"
        assert plain_climate["icon"] == "mdi:chart-areaspline"
        assert plain_climate["sections"][0]["column_span"] == 2
        assert plain_climate["sections"][0]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_5",
                default_metric="airflow",
                default_range="24h",
            )
        ]

        cv_single = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        _assert_valid_view(cv_single)
        assert "subview" not in cv_single
        assert cv_single["icon"] == "mdi:swap-horizontal-bold"
        assert cv_single["sections"][0]["cards"][0]["type"] == "markdown"

        default_room_view = build_view_config(hass, view="room", language="en")
        _assert_valid_view(default_room_view)
        assert "subview" not in default_room_view
        assert default_room_view["show_icon_and_title"] is True
        assert default_room_view["path"] == "room-slave-5"
        assert default_room_view["title"] == "Office"

    async def test_single_hrv_unit_overview_and_standalone_strategies(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        _attach_rooms(hass, [living])

        # Single HRV unit: 2-column room layout directly on Overview, plus Settings tab.
        single_hrv_dash = build_dashboard_config(hass, language="de")
        _assert_valid_dashboard(single_hrv_dash)
        assert single_hrv_dash["title"] == "Meltem Lüftung"
        assert [v["path"] for v in single_hrv_dash["views"]] == [
            OVERVIEW_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            SETTINGS_VIEW_PATH,
        ]
        ov_sections = single_hrv_dash["views"][0]["sections"]
        assert len(ov_sections) == 5
        assert ov_sections[0]["cards"] == [
            _expected_card(
                "meltem-room-card", unit="slave_2", layout="full", kpi_mode="air_quality"
            )
        ]
        assert ov_sections[1]["cards"] == [
            _expected_card("meltem-heat-recovery-card", unit="slave_2", show_unit_badge=False)
        ]
        assert ov_sections[2]["column_span"] == 2
        assert ov_sections[2]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_2",
                default_metric="airflow",
                default_range="24h",
                show_profile_badge=False,
                compact_title=True,
            )
        ]
        assert ov_sections[3]["cards"] == [
            _expected_card(
                "meltem-unit-settings-card",
                unit="slave_2",
                show_profile_badge=False,
                show_unit_badge=False,
            )
        ]
        assert ov_sections[4]["cards"] == [
            _expected_card(
                "meltem-schedule-card",
                unit="slave_2",
                show_unit_badge=False,
            )
        ]

        # Maintenance omits room_navigation_enabled when there are no room subviews.
        maint_single = single_hrv_dash["views"][1]
        assert maint_single["sections"][0]["cards"] == [
            _expected_card("meltem-filter-maintenance-card")
        ]
        assert maint_single["sections"][1]["cards"] == [_expected_card("meltem-system-health-card")]
        assert maint_single["sections"][2]["column_span"] == 2
        assert maint_single["sections"][2]["cards"][0]["type"] == "logbook"

        # Direct view strategies work as standalone top-level tabs without dead room links.
        room_view = build_view_config(hass, view="room", unit="slave_2", language="en")
        _assert_valid_view(room_view)
        assert "subview" not in room_view
        assert room_view["show_icon_and_title"] is True
        assert room_view["path"] == "room-slave-2"
        assert room_view["title"] == "Living"
        assert room_view["icon"] == DASHBOARD_ICON

        single_climate = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(single_climate)
        assert single_climate["title"] == "Climate"
        assert single_climate["sections"][0]["cards"] == [
            _expected_card("meltem-heat-recovery-card", unit="slave_2")
        ]
        assert single_climate["sections"][1]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_2",
                default_metric="temp",
                default_range="24h",
            )
        ]

        single_maint = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
        _assert_valid_view(single_maint)
        assert single_maint["title"] == "System"
        assert single_maint["sections"][0]["cards"] == [
            _expected_card("meltem-filter-maintenance-card")
        ]
        assert single_maint["sections"][1]["cards"] == [_expected_card("meltem-system-health-card")]
        assert single_maint["sections"][2]["column_span"] == 2
        assert single_maint["sections"][2]["cards"][0]["type"] == "logbook"

    async def test_two_unit_overview_and_cross_vent_subview_vs_standalone(
        self, hass: HomeAssistant
    ) -> None:
        zulu = RoomConfig(key="slave_2", name="Zulu", profile="ii_fc", slave=2)
        alpha = RoomConfig(key="slave_3", name="Alpha", profile="ii_f", slave=3)
        _attach_rooms(hass, [zulu, alpha])

        dash_two = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_two)
        ov_two = dash_two["views"][0]
        assert ov_two["max_columns"] == 2
        assert ov_two["sections"][0]["column_span"] == 2
        assert ov_two["sections"][0]["cards"] == [
            _expected_card(
                "meltem-house-control-card",
                cross_ventilation_path=CROSS_VENTILATION_VIEW_PATH,
                room_navigation_enabled=True,
                compact_alerts=True,
            )
        ]

        # Default room sorting (floor_and_name) sorts alphabetically when no floors are set.
        assert [s["cards"][0] for s in ov_two["sections"][1:]] == [
            _expected_card(
                "meltem-room-card",
                unit="slave_3",
                layout="compact",
                kpi_mode="overview",
                navigation_path="room-slave-3",
            ),
            _expected_card(
                "meltem-room-card",
                unit="slave_2",
                layout="compact",
                kpi_mode="overview",
                navigation_path="room-slave-2",
            ),
        ]

        cv_dash = _view_by_path(dash_two["views"], CROSS_VENTILATION_VIEW_PATH)
        assert cv_dash["subview"] is True
        assert cv_dash["back_path"] == OVERVIEW_VIEW_PATH
        assert [s["cards"][0] for s in cv_dash["sections"]] == [
            _expected_card("meltem-cross-ventilation-card"),
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="temp",
                default_house_temp_mode="rooms",
                default_range="24h",
                show_unit_selector=True,
            ),
        ]

        cv_standalone = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        _assert_valid_view(cv_standalone)
        assert "subview" not in cv_standalone
        assert "back_path" not in cv_standalone
        assert cv_standalone["sections"] == cv_dash["sections"]

    async def test_plain_multi_unit_history_view_and_airflow_cross_vent_chart(
        self, hass: HomeAssistant
    ) -> None:
        plain_a = RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5)
        plain_b = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)
        _attach_rooms(hass, [plain_a, plain_b])

        plain_multi_de = build_dashboard_config(hass, language="de")
        _assert_valid_dashboard(plain_multi_de)
        assert [v["path"] for v in plain_multi_de["views"]] == [
            OVERVIEW_VIEW_PATH,
            CLIMATE_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            SETTINGS_VIEW_PATH,
            CROSS_VENTILATION_VIEW_PATH,
            "room-slave-6",
            "room-slave-5",
        ]
        history_view = plain_multi_de["views"][1]
        assert history_view["title"] == "Verlauf"
        assert history_view["max_columns"] == 2
        assert history_view["sections"][0]["column_span"] == 2
        assert history_view["sections"][0]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="airflow",
                default_range="24h",
                show_unit_selector=True,
            )
        ]

        plain_cv = plain_multi_de["views"][4]
        assert plain_cv["subview"] is True
        assert plain_cv["back_path"] == OVERVIEW_VIEW_PATH
        assert plain_cv["sections"][1]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="airflow",
                default_range="24h",
                show_unit_selector=True,
            )
        ]

    async def test_multi_unit_full_dashboard_layout_and_views(self, hass: HomeAssistant) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        _attach_rooms(hass, rooms)

        full_dash = build_dashboard_config(hass, language="de")
        _assert_valid_dashboard(full_dash)
        assert full_dash["title"] == "Meltem Lüftung"
        # overview + climate + maintenance + settings + cross-vent + 3 room subviews (sorted A-Z)
        assert [v["path"] for v in full_dash["views"]] == [
            OVERVIEW_VIEW_PATH,
            CLIMATE_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            SETTINGS_VIEW_PATH,
            CROSS_VENTILATION_VIEW_PATH,
            "room-slave-4",
            "room-slave-3",
            "room-slave-2",
        ]

        overview, climate, maintenance, settings_view, cross_vent = full_dash["views"][:5]
        assert overview["title"] == "Übersicht"
        assert overview["icon"] == "mdi:home-outline"
        assert overview["max_columns"] == 3
        assert overview["sections"][0]["column_span"] == 3
        assert overview["sections"][0]["cards"] == [
            _expected_card(
                "meltem-house-control-card",
                cross_ventilation_path=CROSS_VENTILATION_VIEW_PATH,
                room_navigation_enabled=True,
                compact_alerts=True,
            )
        ]
        room_cards = [s["cards"][0] for s in overview["sections"][1:]]
        assert [c["unit"] for c in room_cards] == ["slave_4", "slave_3", "slave_2"]
        assert all(c["layout"] == "compact" and c["kpi_mode"] == "overview" for c in room_cards)

        assert climate["title"] == "Klima"
        assert climate["icon"] == "mdi:chart-areaspline"
        assert climate["max_columns"] == 2
        assert climate["sections"][0]["column_span"] == 2
        assert climate["sections"][0]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="temp",
                default_range="24h",
                show_unit_selector=True,
            )
        ]
        assert climate["sections"][1]["column_span"] == 2
        assert climate["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card", room_navigation_enabled=True)
        ]
        assert [s["cards"][0]["unit"] for s in climate["sections"][2:]] == ["slave_3", "slave_2"]

        assert maintenance["title"] == "Wartung"
        assert maintenance["icon"] == "mdi:wrench-cog"

        assert settings_view["title"] == "Einstellungen"
        assert settings_view["icon"] == "mdi:cog-outline"
        assert "subview" not in settings_view
        assert "back_path" not in settings_view
        assert settings_view["max_columns"] == 2
        assert settings_view["sections"][0]["column_span"] == 2
        assert settings_view["sections"][0]["cards"] == [
            _expected_card("meltem-integration-settings-card")
        ]
        assert settings_view["sections"][1]["column_span"] == 2
        assert settings_view["sections"][1]["cards"] == [
            _expected_card("meltem-device-config-hub-card", room_navigation_enabled=True)
        ]
        assert settings_view["sections"][2]["cards"] == [
            _expected_card("meltem-unit-settings-card", unit="slave_4", sync_selected_unit=True)
        ]
        assert settings_view["sections"][3]["cards"] == [
            _expected_card("meltem-schedule-card", unit="slave_4", sync_selected_unit=True)
        ]

        assert cross_vent["title"] == "Querlüftung"
        assert cross_vent["icon"] == "mdi:swap-horizontal-bold"
        assert cross_vent["subview"] is True
        assert cross_vent["back_path"] == OVERVIEW_VIEW_PATH
        assert [s["cards"][0] for s in cross_vent["sections"]] == [
            _expected_card("meltem-cross-ventilation-card"),
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="temp",
                default_house_temp_mode="rooms",
                default_range="24h",
                show_unit_selector=True,
            ),
        ]

        room_subviews = full_dash["views"][5:]
        assert [v["title"] for v in room_subviews] == ["Bath", "Bedroom", "Living Room"]
        assert all(
            v["subview"] is True and "back_path" not in v and v["icon"] == DASHBOARD_ICON
            for v in room_subviews
        )

    async def test_room_subview_for_climate_plain_and_external_input_units(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        entry, coord = _attach_rooms(hass, rooms)

        # Climate unit places telemetry (Room -> HRV -> History) ahead of Unit settings & Schedule.
        climate_view = build_view_config(hass, view="room", unit="slave_2")
        _assert_valid_view(climate_view)
        assert "subview" not in climate_view
        assert climate_view["show_icon_and_title"] is True
        assert climate_view["path"] == "room-slave-2"
        assert len(climate_view["sections"]) == 5
        assert climate_view["sections"][0]["cards"] == [
            _expected_card(
                "meltem-room-card", unit="slave_2", layout="full", kpi_mode="air_quality"
            )
        ]
        assert climate_view["sections"][1]["cards"] == [
            _expected_card("meltem-heat-recovery-card", unit="slave_2", show_unit_badge=False)
        ]
        assert climate_view["sections"][2]["column_span"] == 2
        assert climate_view["sections"][2]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_2",
                default_metric="airflow",
                default_range="24h",
                show_profile_badge=False,
                compact_title=True,
            )
        ]
        assert climate_view["sections"][3]["cards"] == [
            _expected_card(
                "meltem-unit-settings-card",
                unit="slave_2",
                show_profile_badge=False,
                show_unit_badge=False,
            )
        ]
        assert climate_view["sections"][4]["cards"] == [
            _expected_card(
                "meltem-schedule-card",
                unit="slave_2",
                show_unit_badge=False,
            )
        ]

        # Plain unit omits HRV but still exposes unit settings and weekly schedule.
        plain_view = build_view_config(hass, view="room", unit="slave_4")
        _assert_valid_view(plain_view)
        assert len(plain_view["sections"]) == 4
        assert plain_view["sections"][0]["cards"] == [
            _expected_card("meltem-room-card", unit="slave_4", layout="full")
        ]
        assert "column_span" not in plain_view["sections"][1]
        assert plain_view["sections"][1]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_4",
                default_metric="airflow",
                default_range="24h",
                show_profile_badge=False,
                compact_title=True,
            )
        ]
        assert plain_view["sections"][2]["cards"] == [
            _expected_card(
                "meltem-unit-settings-card",
                unit="slave_4",
                show_profile_badge=False,
                show_unit_badge=False,
            )
        ]
        assert plain_view["sections"][3]["cards"] == [
            _expected_card(
                "meltem-schedule-card",
                unit="slave_4",
                show_unit_badge=False,
            )
        ]

        # External-input entity registration leaves the 4-section plain room layout intact.
        disabled_map = register_unit_entities(
            hass,
            entry,
            "slave_4",
            [("number", "external_input_level")],
            disabled_by=er.RegistryEntryDisabler.INTEGRATION,
        )
        plain_disabled_ext = build_view_config(hass, view="room", unit="slave_4")
        _assert_valid_view(plain_disabled_ext)
        assert len(plain_disabled_ext["sections"]) == 4
        er.async_get(hass).async_update_entity(
            disabled_map["external_input_level"].entity_id,
            disabled_by=None,
        )
        coord.set_external_input_enabled("slave_4", "external_input_level", True)
        plain_enabled_ext = build_view_config(hass, view="room", unit="slave_4")
        _assert_valid_view(plain_enabled_ext)
        assert len(plain_enabled_ext["sections"]) == 4

    async def test_maintenance_view_logbook_entities_and_empty_entity_fallback(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        entry, coord = _attach_rooms(hass, rooms)
        register_unit_entities(hass, entry, "slave_2", [("binary_sensor", "data_health")])

        entity_index = resolve_entry_entity_index(hass, entry.entry_id, ("slave_2", "slave_4"))
        expected_logbook_entities = [
            entity_index.gateway["gateway_connectivity"],
            entity_index.units["slave_4"]["connectivity"],
            entity_index.units["slave_4"]["error_status"],
            entity_index.units["slave_4"]["filter_change_due"],
            entity_index.units["slave_2"]["connectivity"],
            entity_index.units["slave_2"]["error_status"],
            entity_index.units["slave_2"]["filter_change_due"],
            entity_index.units["slave_2"]["data_health"],
        ]

        full_dash_en = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(full_dash_en)
        dash_maint = _view_by_path(full_dash_en["views"], MAINTENANCE_VIEW_PATH)
        assert len(dash_maint["sections"]) == 3
        assert dash_maint["sections"][0]["cards"] == [
            _expected_card("meltem-filter-maintenance-card", room_navigation_enabled=True)
        ]
        assert dash_maint["sections"][1]["cards"] == [
            _expected_card(
                "meltem-system-health-card",
                room_navigation_enabled=True,
            )
        ]
        assert dash_maint["sections"][2]["column_span"] == 2
        assert dash_maint["sections"][2]["cards"] == [
            {
                "type": "logbook",
                "title": "System & fault log",
                "hours_to_show": 24,
                "name_detail": "auto",
                "entities": expected_logbook_entities,
                "grid_options": {"columns": "full", "rows": "auto"},
            }
        ]

        standalone_maint = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
        _assert_valid_view(standalone_maint)
        assert len(standalone_maint["sections"]) == 3
        assert standalone_maint["sections"][0]["cards"] == [
            _expected_card("meltem-filter-maintenance-card")
        ]
        assert standalone_maint["sections"][1]["cards"] == [
            _expected_card("meltem-system-health-card")
        ]
        assert standalone_maint["sections"][2]["column_span"] == 2
        assert standalone_maint["sections"][2]["cards"][0]["entities"] == expected_logbook_entities

        # Without logbook entities it keeps a balanced 2-column split.
        with patch(
            "custom_components.meltem_ventilation.frontend.dashboard.resolve_entry_entity_index",
            return_value=EntryEntityIndex(
                gateway={},
                units={room.key: {} for room in coord.rooms},
                unit_device_ids={room.key: None for room in coord.rooms},
            ),
        ):
            no_logbook = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="en")
            _assert_valid_view(no_logbook)
            assert len(no_logbook["sections"]) == 2
            assert no_logbook["sections"][0]["cards"] == [
                _expected_card("meltem-filter-maintenance-card")
            ]
            assert no_logbook["sections"][1]["cards"] == [
                _expected_card("meltem-system-health-card")
            ]

    async def test_view_and_section_strategy_routes_and_fallbacks(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        _attach_rooms(hass, rooms)

        # Standalone view routes (including unknown/missing unit and unknown view fallbacks).
        for view_name, unit_arg, expected_path in (
            (CROSS_VENTILATION_VIEW_PATH, None, CROSS_VENTILATION_VIEW_PATH),
            (CLIMATE_VIEW_PATH, None, CLIMATE_VIEW_PATH),
            (MAINTENANCE_VIEW_PATH, None, MAINTENANCE_VIEW_PATH),
            (DEVICE_CONFIG_VIEW_PATH, None, DEVICE_CONFIG_VIEW_PATH),
            (OVERVIEW_VIEW_PATH, None, OVERVIEW_VIEW_PATH),
            ("room", "nope", OVERVIEW_VIEW_PATH),
            ("room", None, OVERVIEW_VIEW_PATH),
            ("unknown", None, OVERVIEW_VIEW_PATH),
        ):
            view = build_view_config(hass, view=view_name, unit=unit_arg, language="en")
            _assert_valid_view(view)
            assert view["path"] == expected_path
            assert "subview" not in view

        # Valid section strategies emit exact card configs without dashboard-only nav links.
        for section_name, unit_arg, expected_card in (
            ("hrv", "slave_2", _expected_card("meltem-heat-recovery-card", unit="slave_2")),
            (
                "climate_chart",
                "slave_2",
                _expected_card(
                    "meltem-climate-chart-card",
                    scope="room",
                    unit="slave_2",
                    default_metric="airflow",
                    default_range="24h",
                ),
            ),
            (
                "climate_chart",
                None,
                _expected_card(
                    "meltem-climate-chart-card",
                    scope="house",
                    default_metric="airflow",
                    default_range="24h",
                    show_unit_selector=True,
                ),
            ),
            (
                "unit_settings",
                "slave_2",
                _expected_card("meltem-unit-settings-card", unit="slave_2"),
            ),
            (
                "schedule",
                "slave_2",
                _expected_card("meltem-schedule-card", unit="slave_2"),
            ),
            (
                "room",
                "slave_2",
                _expected_card("meltem-room-card", unit="slave_2", layout="full"),
            ),
            ("cross_ventilation", None, _expected_card("meltem-cross-ventilation-card")),
            ("climate_matrix", None, _expected_card("meltem-climate-matrix-card")),
            ("device_config_hub", None, _expected_card("meltem-device-config-hub-card")),
            ("house", None, _expected_card("meltem-house-control-card")),
            ("filters", None, _expected_card("meltem-filter-maintenance-card")),
            ("system_health", None, _expected_card("meltem-system-health-card")),
            # Legacy removed "maintenance" section falls back to house card.
            ("maintenance", None, _expected_card("meltem-house-control-card")),
        ):
            sec = build_section_config(hass, section=section_name, unit=unit_arg, language="en")
            _assert_valid_section(sec)
            assert sec["cards"] == [expected_card]

        # Room-scoped sections with unknown or omitted multi-unit target fall back to markdown.
        for section_name, unit_arg in (
            ("hrv", "nope"),
            ("hrv", None),
            ("climate_chart", "nope"),
            ("unit_settings", "nope"),
            ("unit_settings", None),
            ("schedule", "nope"),
            ("schedule", None),
            ("room", "nope"),
            ("room", None),
        ):
            fallback_sec = build_section_config(
                hass, section=section_name, unit=unit_arg, language="en"
            )
            _assert_valid_section(fallback_sec)
            assert fallback_sec["cards"][0]["type"] == "markdown"

    async def test_climate_view_scaling_and_matrix_threshold(self, hass: HomeAssistant) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        office = RoomConfig(key="slave_4", name="Office", profile="ii_fc_voc", slave=4)
        kids = RoomConfig(key="slave_5", name="Kids", profile="ii_f", slave=5)
        guest = RoomConfig(key="slave_7", name="Guest", profile="ii_fc", slave=7)
        bath = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)

        _entry, coord = _attach_rooms(hass, [living, bath])

        # 1 climate + 1 plain: full-width house chart above 1 HRV card on Climate; rooms mode on CV.
        dash_1c = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_1c)
        dash_1c_climate = _view_by_path(dash_1c["views"], CLIMATE_VIEW_PATH)
        assert dash_1c_climate["max_columns"] == 2
        expected_1c_chart = _expected_card(
            "meltem-climate-chart-card",
            scope="house",
            default_metric="temp",
            default_range="24h",
            show_unit_selector=True,
        )
        assert dash_1c_climate["sections"][0]["column_span"] == 2
        assert dash_1c_climate["sections"][0]["cards"] == [expected_1c_chart]
        assert dash_1c_climate["sections"][1]["column_span"] == 2
        assert dash_1c_climate["sections"][1]["cards"] == [
            _expected_card(
                "meltem-heat-recovery-card",
                unit="slave_2",
                room_navigation_enabled=True,
                chart_sync_enabled=True,
            )
        ]

        standalone_1c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(standalone_1c)
        assert standalone_1c["sections"][0]["column_span"] == 2
        assert standalone_1c["sections"][0]["cards"] == [expected_1c_chart]
        assert standalone_1c["sections"][1]["column_span"] == 2
        assert standalone_1c["sections"][1]["cards"] == [
            _expected_card("meltem-heat-recovery-card", unit="slave_2", chart_sync_enabled=True)
        ]

        cv_1c = build_view_config(hass, view=CROSS_VENTILATION_VIEW_PATH, language="en")
        _assert_valid_view(cv_1c)
        assert "subview" not in cv_1c
        assert cv_1c["sections"][1]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="temp",
                default_house_temp_mode="rooms",
                default_range="24h",
                show_unit_selector=True,
            )
        ]

        # Single-unit climate installation (1 room total) stays in 2-col room scope.
        _set_rooms(coord, [living])
        standalone_single = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(standalone_single)
        assert standalone_single["sections"][0]["cards"] == [
            _expected_card("meltem-heat-recovery-card", unit="slave_2")
        ]
        assert standalone_single["sections"][1]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="room",
                unit="slave_2",
                default_metric="temp",
                default_range="24h",
            )
        ]

        # 2 climate rooms: 2-col house temp chart + climate matrix + 2 HRV cards.
        _set_rooms(coord, [living, office])
        dash_2c_full = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_2c_full)
        dash_2c = _view_by_path(dash_2c_full["views"], CLIMATE_VIEW_PATH)
        assert dash_2c["max_columns"] == 2
        assert dash_2c["sections"][0]["column_span"] == 2
        assert dash_2c["sections"][1]["column_span"] == 2
        assert dash_2c["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card", room_navigation_enabled=True)
        ]
        assert [s["cards"][0] for s in dash_2c["sections"][2:]] == [
            _expected_card(
                "meltem-heat-recovery-card",
                unit="slave_2",
                room_navigation_enabled=True,
                chart_sync_enabled=True,
            ),
            _expected_card(
                "meltem-heat-recovery-card",
                unit="slave_4",
                room_navigation_enabled=True,
                chart_sync_enabled=True,
            ),
        ]
        standalone_2c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(standalone_2c)
        assert standalone_2c["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card")
        ]
        assert [s["cards"][0] for s in standalone_2c["sections"][2:]] == [
            _expected_card("meltem-heat-recovery-card", unit="slave_2", chart_sync_enabled=True),
            _expected_card("meltem-heat-recovery-card", unit="slave_4", chart_sync_enabled=True),
        ]

        # 3 climate + 1 plain (4 total -> 2x2 overview; 3 climate -> 3-col chart + matrix + 3 HRV).
        _set_rooms(coord, [living, bedroom, office, bath])
        dash_3c_full = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_3c_full)
        assert dash_3c_full["views"][0]["max_columns"] == 2
        assert dash_3c_full["views"][0]["sections"][0]["column_span"] == 2
        dash_3c = _view_by_path(dash_3c_full["views"], CLIMATE_VIEW_PATH)
        assert dash_3c["title"] == "Climate"
        assert dash_3c["max_columns"] == 3
        assert dash_3c["sections"][0]["column_span"] == 3
        assert dash_3c["sections"][1]["column_span"] == 3
        assert dash_3c["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card", room_navigation_enabled=True)
        ]
        card_types_3c = [s["cards"][0]["type"] for s in dash_3c["sections"]]
        assert card_types_3c.count("custom:meltem-heat-recovery-card") == 3
        standalone_3c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(standalone_3c)
        assert standalone_3c["max_columns"] == 3
        assert standalone_3c["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card")
        ]
        assert all(
            "room_navigation_enabled" not in s["cards"][0]
            and s["cards"][0]["chart_sync_enabled"] is True
            for s in standalone_3c["sections"][2:]
        )

        # 4 climate + 1 plain: chart + matrix only (omits redundant N x HRV wall); 4 cards -> 2 col.
        _set_rooms(coord, [living, bedroom, office, kids, bath])
        dash_4c_full = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_4c_full)
        assert dash_4c_full["views"][0]["max_columns"] == 3
        dash_4c = _view_by_path(dash_4c_full["views"], CLIMATE_VIEW_PATH)
        assert dash_4c["max_columns"] == 2
        assert len(dash_4c["sections"]) == 2
        assert dash_4c["sections"][0]["column_span"] == 2
        assert dash_4c["sections"][0]["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="temp",
                default_range="24h",
                show_unit_selector=True,
            )
        ]
        assert dash_4c["sections"][1]["column_span"] == 2
        assert dash_4c["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card", room_navigation_enabled=True)
        ]

        standalone_4c = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(standalone_4c)
        assert len(standalone_4c["sections"]) == 2
        assert standalone_4c["sections"][1]["cards"] == [
            _expected_card("meltem-climate-matrix-card")
        ]

        # 5 climate rooms: stays 2 columns consistently when HRV wall is omitted.
        _set_rooms(coord, [living, bedroom, office, kids, guest])
        dash_5c_full = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_5c_full)
        dash_5c = _view_by_path(dash_5c_full["views"], CLIMATE_VIEW_PATH)
        assert dash_5c["max_columns"] == 2
        assert len(dash_5c["sections"]) == 2
        assert dash_5c["sections"][0]["column_span"] == 2
        assert dash_5c["sections"][1]["column_span"] == 2

    async def test_overview_tile_layout_threshold_at_seven_units(self, hass: HomeAssistant) -> None:
        rooms = [
            RoomConfig(key=f"slave_{idx}", name=f"Room {idx}", profile="ii_fc", slave=idx)
            for idx in range(2, 9)
        ]
        _entry, coord = _attach_rooms(hass, rooms[:2])

        # Grid columns avoid a 3+1 orphan row at 4 cards (2, 3, 2, 3, 3, 3 for 2..7 units).
        for count, expected_cols in ((2, 2), (3, 3), (4, 2), (5, 3), (6, 3)):
            _set_rooms(coord, rooms[:count])
            dash_n = build_dashboard_config(hass, language="en")
            _assert_valid_dashboard(dash_n)
            ov_n = dash_n["views"][0]
            assert ov_n["max_columns"] == expected_cols
            assert ov_n["sections"][0]["column_span"] == expected_cols

        dash_six = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_six)
        ov_six = dash_six["views"][0]
        assert ov_six["max_columns"] == 3
        assert ov_six["sections"][0]["column_span"] == 3
        six_cards = [sec["cards"][0] for sec in ov_six["sections"][1:]]
        assert len(six_cards) == 6
        assert all(c["layout"] == "compact" and c["kpi_mode"] == "overview" for c in six_cards)

        _set_rooms(coord, rooms)
        dash_seven = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash_seven)
        ov_seven = dash_seven["views"][0]
        assert ov_seven["max_columns"] == 3
        seven_cards = [sec["cards"][0] for sec in ov_seven["sections"][1:]]
        assert len(seven_cards) == 7
        assert all(
            c["layout"] == "tile" and c["kpi_mode"] == "overview" and "navigation_path" in c
            for c in seven_cards
        )

        # Standalone overview view strategy uses tile layout too, omitting dead relative links.
        standalone_ov = build_view_config(hass, view=OVERVIEW_VIEW_PATH, language="en")
        _assert_valid_view(standalone_ov)
        assert standalone_ov["max_columns"] == 3
        assert standalone_ov["sections"][0]["cards"] == [
            _expected_card("meltem-house-control-card", compact_alerts=True)
        ]
        standalone_cards = [sec["cards"][0] for sec in standalone_ov["sections"][1:]]
        assert len(standalone_cards) == 7
        assert all(
            c["layout"] == "tile" and c["kpi_mode"] == "overview" and "navigation_path" not in c
            for c in standalone_cards
        )

    def test_room_view_path_ascii_slugification_and_collision_disambiguation(self) -> None:
        assert room_view_path("slave_2") == "room-slave-2"
        assert room_view_path("büro_süd") == "room-buro-sud"
        assert room_view_path("") == "room-unit"
        colliding_rooms = (
            RoomConfig(key="living_room", name="Living 1", profile="ii_plain", slave=2),
            RoomConfig(key="living-room", name="Living 2", profile="ii_plain", slave=3),
        )
        assert room_view_path("living_room", rooms=colliding_rooms, slave=2) == "room-living-room-2"
        assert room_view_path("living-room", rooms=colliding_rooms, slave=3) == "room-living-room-3"
        assert room_view_path("living_room", rooms=colliding_rooms) == "room-living-room-2"
        assert room_view_path("living-room", rooms=colliding_rooms) == "room-living-room-3"

    async def test_whitespace_language_and_unit_fallbacks_and_bcp47_normalization(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3),
        ]
        _attach_rooms(hass, rooms)
        hass.config.language = "de"

        # Whitespace-only language override falls back to hass.config.language instead of "en".
        ws_dash = build_dashboard_config(hass, language="   ")
        _assert_valid_dashboard(ws_dash)
        assert ws_dash["title"] == "Meltem Lüftung"
        ws_maint = build_view_config(hass, view=MAINTENANCE_VIEW_PATH, language="  ")
        _assert_valid_view(ws_maint)
        assert ws_maint["title"] == "Wartung"
        ws_missing_sec = build_section_config(hass, section="room", unit="missing", language=" ")
        _assert_valid_section(ws_missing_sec)
        assert ws_missing_sec["cards"][0]["title"] == "Keine Meltem-Geräte eingerichtet"

        # BCP-47 regional tag normalizes cleanly; unsupported locale falls back to English.
        de_at_dash = build_dashboard_config(hass, language="de-AT")
        _assert_valid_dashboard(de_at_dash)
        assert de_at_dash["title"] == "Meltem Lüftung"
        fr_dash = build_dashboard_config(hass, language="fr-FR")
        _assert_valid_dashboard(fr_dash)
        assert fr_dash["title"] == "Meltem Ventilation"

        # Whitespace-only unit behaves like unit=None across sections and views.
        blank_chart_sec = build_section_config(hass, section="climate_chart", unit="   ")
        _assert_valid_section(blank_chart_sec)
        assert blank_chart_sec["cards"] == [
            _expected_card(
                "meltem-climate-chart-card",
                scope="house",
                default_metric="airflow",
                default_range="24h",
                show_unit_selector=True,
            )
        ]

        blank_room_sec = build_section_config(hass, section="room", unit="   ")
        _assert_valid_section(blank_room_sec)
        assert blank_room_sec["cards"][0]["type"] == "markdown"

        blank_room_view = build_view_config(hass, view="room", unit="   ")
        _assert_valid_view(blank_room_view)
        assert blank_room_view["path"] == OVERVIEW_VIEW_PATH

    async def test_dashboard_reuses_single_entity_index_pass_for_plain_rooms(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
            RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5),
        ]
        entry, coord = _attach_rooms(hass, rooms)
        register_unit_entities(hass, entry, "slave_4", [("number", "external_input_level")])
        coord.set_external_input_enabled("slave_4", "external_input_level", True)

        with patch(
            "custom_components.meltem_ventilation.frontend.dashboard.resolve_entry_entity_index",
            wraps=resolve_entry_entity_index,
        ) as spy_index:
            dash = build_dashboard_config(hass, language="en")

        _assert_valid_dashboard(dash)
        assert spy_index.call_count == 1
        bath_view = _view_by_path(dash["views"], "room-slave-4")
        hall_view = _view_by_path(dash["views"], "room-slave-5")
        assert [c["type"] for s in bath_view["sections"] for c in s["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-climate-chart-card",
            "custom:meltem-unit-settings-card",
            "custom:meltem-schedule-card",
        ]
        assert [c["type"] for s in hall_view["sections"] for c in s["cards"]] == [
            "custom:meltem-room-card",
            "custom:meltem-climate-chart-card",
            "custom:meltem-unit-settings-card",
            "custom:meltem-schedule-card",
        ]

    async def test_dashboard_colliding_room_slugs_match_overview_links_and_subviews(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key="living_room", name="Living North", profile="ii_plain", slave=2),
            RoomConfig(key="living-room", name="Living South", profile="ii_f", slave=3),
        ]
        _attach_rooms(hass, rooms)

        dash = build_dashboard_config(hass, language="en")
        _assert_valid_dashboard(dash)
        ov_paths = [sec["cards"][0]["navigation_path"] for sec in dash["views"][0]["sections"][1:]]
        room_subviews = [view for view in dash["views"] if view.get("path", "").startswith("room-")]
        assert ov_paths == ["room-living-room-2", "room-living-room-3"]
        assert [view["path"] for view in room_subviews] == ov_paths
        assert [view["title"] for view in room_subviews] == ["Living North", "Living South"]

    async def test_multi_entry_isolation_and_mutable_grid_options_safety(
        self, hass: HomeAssistant
    ) -> None:
        gw1_rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
        ]
        gw2_room = RoomConfig(key="gw2_office", name="Office", profile="ii_plain", slave=2)
        _attach_rooms(
            hass,
            gw1_rooms,
            entry_id="dash-gw-1",
            port="/dev/serial/by-id/usb-dash-gw1",
        )
        entry2, _coord2 = _attach_rooms(
            hass,
            [gw2_room],
            entry_id="dash-gw-2",
            port="/dev/serial/by-id/usb-dash-gw2",
        )

        # Explicit entry_id scopes the full dashboard to entry 2 (single plain unit layout).
        gw2_dash = build_dashboard_config(hass, entry_id=entry2.entry_id, language="en")
        _assert_valid_dashboard(gw2_dash)
        assert [v["path"] for v in gw2_dash["views"]] == [
            OVERVIEW_VIEW_PATH,
            MAINTENANCE_VIEW_PATH,
            SETTINGS_VIEW_PATH,
        ]
        assert gw2_dash["views"][0]["sections"][0]["cards"][0]["unit"] == "gw2_office"
        # Multi-entry setups pin entry_id on Integration Settings, Hub, Unit Settings, and Schedule cards.
        assert gw2_dash["views"][2]["sections"][0]["cards"][0]["entry_id"] == entry2.entry_id
        assert gw2_dash["views"][2]["sections"][1]["cards"][0]["entry_id"] == entry2.entry_id
        assert gw2_dash["views"][2]["sections"][2]["cards"][0]["entry_id"] == entry2.entry_id
        assert gw2_dash["views"][2]["sections"][3]["cards"][0]["entry_id"] == entry2.entry_id

        # Unknown entry_id falls back cleanly to empty responses without leaking entry 1.
        missing_dash = build_dashboard_config(hass, entry_id="missing-entry", language="en")
        _assert_valid_dashboard(missing_dash)
        assert [v["path"] for v in missing_dash["views"]] == [OVERVIEW_VIEW_PATH]
        assert missing_dash["views"][0]["sections"][0]["cards"][0]["type"] == "markdown"

        missing_view = build_view_config(
            hass, view=CLIMATE_VIEW_PATH, entry_id="missing-entry", language="en"
        )
        _assert_valid_view(missing_view)
        assert missing_view["sections"][0]["cards"][0]["type"] == "markdown"

        missing_sec = build_section_config(
            hass, section="house", entry_id="missing-entry", language="en"
        )
        _assert_valid_section(missing_sec)
        assert missing_sec["cards"][0]["type"] == "markdown"

        # Section and view strategies resolve a room on the second gateway by display name.
        gw2_sec = build_section_config(hass, section="room", unit="Office", language="en")
        _assert_valid_section(gw2_sec)
        assert gw2_sec["cards"] == [
            _expected_card("meltem-room-card", unit="gw2_office", layout="full")
        ]

        gw2_view = build_view_config(hass, view="room", unit="Office", language="en")
        _assert_valid_view(gw2_view)
        assert "subview" not in gw2_view
        assert gw2_view["show_icon_and_title"] is True
        assert gw2_view["path"] == "room-gw2-office"
        assert gw2_view["sections"][0]["cards"][0]["unit"] == "gw2_office"

        # Returned card configs own independent grid_options dicts.
        gw1_dash = build_dashboard_config(hass, entry_id="dash-gw-1", language="en")
        _assert_valid_dashboard(gw1_dash)
        first_card = gw1_dash["views"][0]["sections"][0]["cards"][0]
        second_card = gw1_dash["views"][0]["sections"][1]["cards"][0]
        first_card["grid_options"]["columns"] = 6
        assert second_card["grid_options"]["columns"] == "full"

    async def test_climate_view_with_four_climate_rooms_omits_per_room_hrv_grid(
        self, hass: HomeAssistant
    ) -> None:
        rooms = [
            RoomConfig(key=f"slave_{slave}", name=f"Room {slave}", profile="ii_fc", slave=slave)
            for slave in (2, 3, 4, 5)
        ]
        _attach_rooms(hass, rooms)

        climate_view = build_view_config(hass, view=CLIMATE_VIEW_PATH, language="en")
        _assert_valid_view(climate_view)
        card_types = [section["cards"][0]["type"] for section in climate_view["sections"]]
        assert card_types == [
            "custom:meltem-climate-chart-card",
            "custom:meltem-climate-matrix-card",
        ]
