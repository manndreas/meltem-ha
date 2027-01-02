"""Pure-Python Lovelace ``sections`` dashboard generator for Meltem Modbus."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, Final, Literal

from homeassistant.core import HomeAssistant

from ..coercion import opt_str
from ..const import DOMAIN, HUMIDITY_PROFILES
from ..i18n import t
from ..models import RoomConfig
from ..units import loaded_coordinator
from ._widget_common import coordinator_ordered_rooms, resolve_language
from .const import (
    CARD_TYPE_CLIMATE_CHART,
    CARD_TYPE_CLIMATE_MATRIX,
    CARD_TYPE_CROSS_VENTILATION,
    CARD_TYPE_DEVICE_CONFIG_HUB,
    CARD_TYPE_FILTER_MAINTENANCE,
    CARD_TYPE_HEAT_RECOVERY,
    CARD_TYPE_HOUSE_CONTROL,
    CARD_TYPE_INTEGRATION_SETTINGS,
    CARD_TYPE_ROOM,
    CARD_TYPE_SCHEDULE,
    CARD_TYPE_SYSTEM_HEALTH,
    CARD_TYPE_UNIT_SETTINGS,
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    DASHBOARD_ICON,
    DEVICE_CONFIG_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
    SETTINGS_VIEW_PATH,
)
from .widgets import (
    resolve_entry_entity_index,
    resolve_loaded_coordinator,
    resolve_room,
    room_view_path,
)

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator
    from .schemas import ClimateChartScope
    from .widgets import EntryEntityIndex

__all__ = [
    "build_dashboard_config",
    "build_section_config",
    "build_view_config",
]

type _RoomCardLayout = Literal["full", "compact", "tile"]
type _RoomKpiMode = Literal["all", "overview", "air_quality", "none"]
type _ChartDefaultMetric = Literal["airflow", "temp"]
type _HouseTempMode = Literal["summary", "rooms"]

_OVERVIEW_TILE_THRESHOLD: Final = 7
_CLIMATE_MATRIX_THRESHOLD: Final = 2
_CLIMATE_HRV_GRID_MAX_ROOMS: Final = 3
_OVERVIEW_VIEW_ICON: Final = "mdi:home-outline"

_MAINTENANCE_LOGBOOK_ROWS: Final = 8
_MAINTENANCE_LOGBOOK_ROOM_KEYS: Final[tuple[str, ...]] = (
    "connectivity",
    "error_status",
    "filter_change_due",
    "data_health",
)

_SIMPLE_SECTIONS: Final[Mapping[str, str]] = MappingProxyType(
    {
        "system_health": CARD_TYPE_SYSTEM_HEALTH,
        "integration_settings": CARD_TYPE_INTEGRATION_SETTINGS,
        "cross_ventilation": CARD_TYPE_CROSS_VENTILATION,
        "climate_matrix": CARD_TYPE_CLIMATE_MATRIX,
        "filters": CARD_TYPE_FILTER_MAINTENANCE,
        "device_config_hub": CARD_TYPE_DEVICE_CONFIG_HUB,
    }
)

_ROOM_SCOPED_SECTIONS: Final[frozenset[str]] = frozenset(
    {"hrv", "climate_chart", "unit_settings", "schedule", "room"}
)

_EMPTY_ENTITIES: Final[Mapping[str, str]] = MappingProxyType({})


def _is_climate_room(room: RoomConfig) -> bool:
    return room.profile in HUMIDITY_PROFILES


def _grid_columns(card_count: int) -> int:
    """Choose 2 or 3 Lovelace columns without leaving a 3+1 orphan row at 4 cards."""

    return 2 if card_count <= 2 or card_count == 4 else 3


def _custom_card(
    card_type: str,
    *,
    grid_columns: int | Literal["full"] = "full",
    **options: Any,
) -> dict[str, Any]:
    return {
        "type": card_type,
        "show_header": True,
        "grid_options": {"columns": grid_columns, "rows": "auto"},
        **{key: value for key, value in options.items() if value is not None},
    }


def _grid_section(
    *cards: dict[str, Any],
    column_span: int | None = None,
) -> dict[str, Any]:
    section: dict[str, Any] = {"type": "grid", "cards": list(cards)}
    if column_span is not None and column_span > 1:
        section["column_span"] = column_span
    return section


def _sections_view(
    *,
    title: str,
    path: str,
    icon: str,
    sections: list[dict[str, Any]],
    max_columns: int = 2,
    subview: bool = False,
    back_path: str | None = None,
) -> dict[str, Any]:
    view: dict[str, Any] = {
        "title": title,
        "path": path,
        "icon": icon,
        "type": "sections",
        "max_columns": max_columns,
        "sections": sections,
    }
    if subview:
        view["subview"] = True
        if back_path is not None:
            view["back_path"] = back_path
    else:
        view["show_icon_and_title"] = True
    return view


def _empty_section(lang: str) -> dict[str, Any]:
    return _grid_section(
        {
            "type": "markdown",
            "title": t(lang, "dashboard.empty_title"),
            "content": t(lang, "dashboard.empty_body"),
            "grid_options": {"columns": "full"},
        }
    )


def _nav_card(card_type: str, *, include_room_navigation: bool = False) -> dict[str, Any]:
    return _custom_card(
        card_type,
        room_navigation_enabled=True if include_room_navigation else None,
    )


def _hrv_card_config(
    room: RoomConfig,
    *,
    show_unit_badge: bool = True,
    room_navigation_enabled: bool = False,
    chart_sync_enabled: bool = False,
) -> dict[str, Any]:
    return _custom_card(
        CARD_TYPE_HEAT_RECOVERY,
        unit=room.key,
        show_unit_badge=False if not show_unit_badge else None,
        room_navigation_enabled=True if room_navigation_enabled else None,
        chart_sync_enabled=True if chart_sync_enabled else None,
    )


def _climate_chart_card_config(
    *,
    scope: ClimateChartScope = "room",
    unit: str | None = None,
    default_metric: _ChartDefaultMetric = "airflow",
    default_house_temp_mode: _HouseTempMode | None = None,
    show_unit_selector: bool = False,
    show_profile_badge: bool = True,
    compact_title: bool = False,
) -> dict[str, Any]:
    return _custom_card(
        CARD_TYPE_CLIMATE_CHART,
        scope=scope,
        default_metric=default_metric,
        default_house_temp_mode=default_house_temp_mode,
        default_range="24h",
        unit=unit,
        show_unit_selector=True if show_unit_selector else None,
        show_profile_badge=False if not show_profile_badge else None,
        compact_title=True if compact_title else None,
    )


def _unit_settings_card_config(
    room: RoomConfig,
    *,
    entry_id: str | None = None,
    show_profile_badge: bool = True,
    show_unit_badge: bool = True,
    sync_selected_unit: bool = False,
) -> dict[str, Any]:
    return _custom_card(
        CARD_TYPE_UNIT_SETTINGS,
        unit=room.key,
        entry_id=entry_id,
        show_profile_badge=False if not show_profile_badge else None,
        show_unit_badge=False if not show_unit_badge else None,
        sync_selected_unit=True if sync_selected_unit else None,
    )


def _schedule_card_config(
    room: RoomConfig,
    *,
    entry_id: str | None = None,
    show_unit_badge: bool = True,
    sync_selected_unit: bool = False,
) -> dict[str, Any]:
    return _custom_card(
        CARD_TYPE_SCHEDULE,
        unit=room.key,
        entry_id=entry_id,
        show_unit_badge=False if not show_unit_badge else None,
        sync_selected_unit=True if sync_selected_unit else None,
    )


def _room_card_config(
    room: RoomConfig,
    *,
    rooms: Sequence[RoomConfig] | None = None,
    layout: _RoomCardLayout = "compact",
    include_navigation: bool = True,
    include_settings_link: bool = False,
    kpi_mode: _RoomKpiMode | None = None,
    grid_columns: int | Literal["full"] = "full",
) -> dict[str, Any]:
    return _custom_card(
        CARD_TYPE_ROOM,
        grid_columns=grid_columns,
        unit=room.key,
        layout=layout,
        kpi_mode=kpi_mode,
        navigation_path=(
            room_view_path(room.key, rooms=rooms, slave=room.slave) if include_navigation else None
        ),
        settings_path=SETTINGS_VIEW_PATH if include_settings_link else None,
    )


def _maintenance_logbook_card_config(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    lang: str,
    *,
    entity_index: EntryEntityIndex | None = None,
) -> dict[str, Any] | None:
    tracked: list[str] = []
    ordered_rooms = coordinator_ordered_rooms(coordinator)
    resolved_index = (
        entity_index
        if entity_index is not None
        else resolve_entry_entity_index(
            hass, coordinator.entry_id, (room.key for room in ordered_rooms)
        )
    )
    if (gw_conn := resolved_index.gateway.get("gateway_connectivity")) is not None:
        tracked.append(gw_conn)
    for room in ordered_rooms:
        room_entities = resolved_index.units.get(room.key, _EMPTY_ENTITIES)
        for key in _MAINTENANCE_LOGBOOK_ROOM_KEYS:
            if (entity_id := room_entities.get(key)) is not None:
                tracked.append(entity_id)
    if not tracked:
        return None
    return {
        "type": "logbook",
        "title": t(lang, "dashboard.logbook_maintenance_title"),
        "hours_to_show": 24,
        "name_detail": "auto",
        "entities": tracked,
        # A fixed row count gives the native logbook a usable scrolling height (about 8 entries);
        # with ``rows: auto`` it collapses to roughly two visible entries.
        "grid_options": {"columns": "full", "rows": _MAINTENANCE_LOGBOOK_ROWS},
    }


def _room_detail_sections(
    room: RoomConfig,
    *,
    include_settings_link: bool = False,
) -> list[dict[str, Any]]:
    has_hrv = _is_climate_room(room)
    # Keep live controls and HRV on row 1 above a full-width history chart on
    # climate units, or a symmetric 2-column Room + History row on plain units.
    # Device settings and weekly schedules live centrally in the Settings tab.
    sections: list[dict[str, Any]] = [
        _grid_section(
            _room_card_config(
                room,
                layout="full",
                include_navigation=False,
                include_settings_link=include_settings_link,
                kpi_mode="air_quality" if has_hrv else None,
            )
        )
    ]
    if has_hrv:
        sections.append(_grid_section(_hrv_card_config(room, show_unit_badge=False)))
    sections.append(
        _grid_section(
            _climate_chart_card_config(
                scope="room",
                unit=room.key,
                default_metric="airflow",
                show_profile_badge=False,
                compact_title=True,
            ),
            column_span=2 if has_hrv else None,
        )
    )

    return sections


def _overview_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    include_subview_links: bool = False,
) -> dict[str, Any]:
    max_columns = 2
    ordered_rooms = coordinator_ordered_rooms(coordinator) if coordinator is not None else []
    if coordinator is None:
        sections = [_empty_section(lang)]
    elif not ordered_rooms:
        sections = [
            _grid_section(
                _custom_card(
                    CARD_TYPE_HOUSE_CONTROL,
                    room_navigation_enabled=True if include_subview_links else None,
                    compact_alerts=True,
                ),
                column_span=max_columns,
            )
        ]
    elif len(ordered_rooms) == 1:
        sections = _room_detail_sections(
            ordered_rooms[0],
            include_settings_link=include_subview_links,
        )
    else:
        use_tiles = len(ordered_rooms) >= _OVERVIEW_TILE_THRESHOLD
        max_columns = 2 if use_tiles else _grid_columns(len(ordered_rooms))
        house_section = _grid_section(
            _custom_card(
                CARD_TYPE_HOUSE_CONTROL,
                cross_ventilation_path=(
                    CROSS_VENTILATION_VIEW_PATH if include_subview_links else None
                ),
                room_navigation_enabled=True if include_subview_links else None,
                compact_alerts=True,
            ),
            column_span=max_columns,
        )
        if use_tiles:
            # Group 7–16 room tiles into a shared multi-column section (2 tiles per section
            # column -> 4 tiles/row across max_columns=2) to eliminate orphan 1-card sections.
            tile_cards = [
                _room_card_config(
                    room,
                    rooms=ordered_rooms,
                    layout="tile",
                    include_navigation=include_subview_links,
                    include_settings_link=include_subview_links,
                    kpi_mode="overview",
                    grid_columns=6,
                )
                for room in ordered_rooms
            ]
            sections = [house_section, _grid_section(*tile_cards, column_span=max_columns)]
        else:
            sections = [
                house_section,
                *(
                    _grid_section(
                        _room_card_config(
                            room,
                            rooms=ordered_rooms,
                            layout="compact",
                            include_navigation=include_subview_links,
                            include_settings_link=include_subview_links,
                            kpi_mode="overview",
                        )
                    )
                    for room in ordered_rooms
                ),
            ]
    return _sections_view(
        title=t(lang, "dashboard.view_overview"),
        path=OVERVIEW_VIEW_PATH,
        icon=_OVERVIEW_VIEW_ICON,
        max_columns=max_columns,
        sections=sections,
    )


def _cross_ventilation_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    subview: bool = False,
) -> dict[str, Any]:
    if coordinator is not None and len(coordinator.rooms) >= 2:
        climate_rooms = [room for room in coordinator.rooms if _is_climate_room(room)]
        if climate_rooms:
            chart_card = _climate_chart_card_config(
                scope="house",
                default_metric="temp",
                default_house_temp_mode="rooms",
                show_unit_selector=True,
            )
        else:
            chart_card = _climate_chart_card_config(
                scope="house",
                default_metric="airflow",
                show_unit_selector=True,
            )
        sections = [
            _grid_section(_custom_card(CARD_TYPE_CROSS_VENTILATION)),
            _grid_section(chart_card),
        ]
    else:
        sections = [_empty_section(lang)]
    return _sections_view(
        title=t(lang, "dashboard.view_cross_ventilation"),
        path=CROSS_VENTILATION_VIEW_PATH,
        icon="mdi:swap-horizontal-bold",
        sections=sections,
        subview=subview,
        back_path=OVERVIEW_VIEW_PATH if subview else None,
    )


def _multi_climate_sections(
    climate_rooms: Sequence[RoomConfig],
    *,
    max_columns: int,
    allow_room_nav: bool,
) -> list[dict[str, Any]]:
    sections: list[dict[str, Any]] = []
    if len(climate_rooms) >= _CLIMATE_MATRIX_THRESHOLD:
        sections.append(
            _grid_section(
                _nav_card(
                    CARD_TYPE_CLIMATE_MATRIX,
                    include_room_navigation=allow_room_nav,
                ),
                column_span=max_columns,
            )
        )
    # At 4+ climate rooms the matrix already offers 1-tap drill-down to each room's full HRV card.
    if len(climate_rooms) <= _CLIMATE_HRV_GRID_MAX_ROOMS:
        sections.extend(
            _grid_section(
                _hrv_card_config(
                    room,
                    room_navigation_enabled=allow_room_nav,
                    chart_sync_enabled=True,
                )
            )
            for room in climate_rooms
        )
    sections.append(
        _grid_section(
            _climate_chart_card_config(
                scope="house",
                default_metric="temp",
                show_unit_selector=True,
            ),
            column_span=max_columns,
        )
    )
    return sections


def _climate_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    include_subview_links: bool = False,
) -> dict[str, Any]:
    title = t(lang, "dashboard.view_climate")
    max_columns = 2
    ordered_rooms = coordinator_ordered_rooms(coordinator) if coordinator is not None else []
    if coordinator is None or not ordered_rooms:
        sections = [_empty_section(lang)]
    else:
        has_multi_rooms = len(ordered_rooms) >= 2
        allow_room_nav = include_subview_links and has_multi_rooms
        climate_rooms = [room for room in ordered_rooms if _is_climate_room(room)]
        if not climate_rooms:
            title = t(lang, "dashboard.view_history")
            sections = [
                _grid_section(
                    _climate_chart_card_config(
                        scope="house" if has_multi_rooms else "room",
                        unit=None if has_multi_rooms else ordered_rooms[0].key,
                        default_metric="airflow",
                        show_unit_selector=has_multi_rooms,
                    ),
                    column_span=2,
                )
            ]
        elif len(climate_rooms) == 1:
            only_climate = climate_rooms[0]
            if has_multi_rooms:
                sections = [
                    _grid_section(
                        _hrv_card_config(
                            only_climate,
                            room_navigation_enabled=allow_room_nav,
                            chart_sync_enabled=True,
                        ),
                        column_span=max_columns,
                    ),
                    _grid_section(
                        _climate_chart_card_config(
                            scope="house",
                            default_metric="temp",
                            show_unit_selector=True,
                        ),
                        column_span=max_columns,
                    ),
                ]
            else:
                sections = [
                    _grid_section(
                        _hrv_card_config(
                            only_climate,
                            room_navigation_enabled=False,
                            chart_sync_enabled=False,
                        )
                    ),
                    _grid_section(
                        _climate_chart_card_config(
                            scope="room",
                            unit=only_climate.key,
                            default_metric="temp",
                            show_unit_selector=False,
                        )
                    ),
                ]
        else:
            max_columns = (
                _grid_columns(len(climate_rooms))
                if len(climate_rooms) <= _CLIMATE_HRV_GRID_MAX_ROOMS
                else 2
            )
            sections = _multi_climate_sections(
                climate_rooms,
                max_columns=max_columns,
                allow_room_nav=allow_room_nav,
            )
    return _sections_view(
        title=title,
        path=CLIMATE_VIEW_PATH,
        icon="mdi:chart-areaspline",
        max_columns=max_columns,
        sections=sections,
    )


def _maintenance_view(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    include_subview_links: bool = False,
    entity_index: EntryEntityIndex | None = None,
) -> dict[str, Any]:
    if coordinator is None:
        sections = [_empty_section(lang)]
    else:
        allow_room_nav = include_subview_links and len(coordinator.rooms) >= 2
        # Keep Filters and System Health side-by-side on desktop and above Logbook on mobile.
        sections = [
            _grid_section(
                _nav_card(CARD_TYPE_FILTER_MAINTENANCE, include_room_navigation=allow_room_nav)
            ),
            _grid_section(
                _custom_card(
                    CARD_TYPE_SYSTEM_HEALTH,
                    room_navigation_enabled=True if allow_room_nav else None,
                    settings_path=SETTINGS_VIEW_PATH if include_subview_links else None,
                )
            ),
        ]
        if (
            logbook_card := _maintenance_logbook_card_config(
                hass, coordinator, lang, entity_index=entity_index
            )
        ) is not None:
            sections.append(_grid_section(logbook_card, column_span=2))
    return _sections_view(
        title=t(lang, "dashboard.view_maintenance"),
        path=MAINTENANCE_VIEW_PATH,
        icon="mdi:wrench-cog",
        sections=sections,
    )


def _settings_view(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    path: str = SETTINGS_VIEW_PATH,
    subview: bool = False,
    include_subview_links: bool = False,
) -> dict[str, Any]:
    if coordinator is None:
        sections = [_empty_section(lang)]
    else:
        loaded_count = sum(
            1
            for entry in hass.config_entries.async_entries(DOMAIN)
            if loaded_coordinator(entry) is not None
        )
        hub_entry_id = coordinator.entry_id if loaded_count > 1 else None
        ordered_rooms = coordinator_ordered_rooms(coordinator)
        allow_room_nav = include_subview_links and len(ordered_rooms) >= 2
        sections = [
            _grid_section(
                _custom_card(
                    CARD_TYPE_INTEGRATION_SETTINGS,
                    entry_id=hub_entry_id,
                    layout="workspace",
                    room_navigation_enabled=True if allow_room_nav else None,
                ),
                column_span=2,
            ),
        ]
    return _sections_view(
        title=t(lang, "dashboard.view_settings"),
        path=path,
        icon="mdi:cog-outline",
        max_columns=2,
        sections=sections,
        subview=subview,
        back_path=MAINTENANCE_VIEW_PATH if subview else None,
    )


def _room_subview(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    *,
    subview: bool = True,
    include_settings_link: bool = False,
) -> dict[str, Any]:
    return _sections_view(
        title=coordinator.unit_display_name(room),
        path=room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        icon=DASHBOARD_ICON,
        sections=_room_detail_sections(room, include_settings_link=include_settings_link),
        subview=subview,
    )


def build_dashboard_config(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """Build the complete Lovelace ``sections`` dashboard configuration."""

    lang = resolve_language(hass, language)
    coordinator = resolve_loaded_coordinator(hass, entry_id=entry_id)
    if coordinator is None:
        return {
            "title": t(lang, "dashboard.title"),
            "views": [_overview_view(None, lang, include_subview_links=True)],
        }

    # Resolve gateway and all room entities once across overview and maintenance views.
    ordered_rooms = coordinator_ordered_rooms(coordinator)
    entity_index = resolve_entry_entity_index(
        hass, coordinator.entry_id, (room.key for room in ordered_rooms)
    )
    has_multi_rooms = len(ordered_rooms) >= 2
    views: list[dict[str, Any]] = [
        _overview_view(
            coordinator,
            lang,
            include_subview_links=True,
        )
    ]
    if has_multi_rooms:
        views.append(_climate_view(coordinator, lang, include_subview_links=True))
    views.append(
        _maintenance_view(
            hass,
            coordinator,
            lang,
            include_subview_links=True,
            entity_index=entity_index,
        )
    )
    views.append(
        _settings_view(
            hass,
            coordinator,
            lang,
            subview=False,
            include_subview_links=True,
        )
    )
    if has_multi_rooms:
        views.append(_cross_ventilation_view(coordinator, lang, subview=True))
    if has_multi_rooms:
        views.extend(
            _room_subview(coordinator, room, include_settings_link=True) for room in ordered_rooms
        )
    return {
        "title": t(lang, "dashboard.title"),
        "views": views,
    }


def build_view_config(
    hass: HomeAssistant,
    *,
    view: str = OVERVIEW_VIEW_PATH,
    unit: str | None = None,
    entry_id: str | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """Build a single Lovelace view for the Meltem view strategy."""

    lang = resolve_language(hass, language)
    cleaned_unit = opt_str(unit)
    coordinator = resolve_loaded_coordinator(hass, unit=cleaned_unit, entry_id=entry_id)
    if view == CROSS_VENTILATION_VIEW_PATH:
        return _cross_ventilation_view(coordinator, lang, subview=False)
    if view == CLIMATE_VIEW_PATH:
        return _climate_view(coordinator, lang, include_subview_links=False)
    if view == MAINTENANCE_VIEW_PATH:
        return _maintenance_view(hass, coordinator, lang, include_subview_links=False)
    if view in (SETTINGS_VIEW_PATH, DEVICE_CONFIG_VIEW_PATH):
        return _settings_view(
            hass,
            coordinator,
            lang,
            path=view,
            subview=False,
            include_subview_links=False,
        )
    if view == "room" and coordinator is not None:
        room = resolve_room(hass, coordinator, unit=cleaned_unit)
        if room is not None:
            return _room_subview(coordinator, room, subview=False)
    return _overview_view(coordinator, lang, include_subview_links=False)


def _room_scoped_section_config(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    section: str,
    unit: str | None,
    lang: str,
) -> dict[str, Any]:
    room = resolve_room(coordinator.hass, coordinator, unit=unit)
    if section == "climate_chart":
        if room is not None:
            return _grid_section(
                _climate_chart_card_config(scope="room", unit=room.key, default_metric="airflow")
            )
        if unit is None and len(coordinator.rooms) >= 2:
            return _grid_section(
                _climate_chart_card_config(
                    scope="house", default_metric="airflow", show_unit_selector=True
                )
            )
        return _empty_section(lang)
    if room is None:
        return _empty_section(lang)
    if section == "hrv":
        return _grid_section(_hrv_card_config(room))
    if section == "unit_settings":
        return _grid_section(_unit_settings_card_config(room))
    if section == "schedule":
        return _grid_section(_schedule_card_config(room))
    return _grid_section(_room_card_config(room, layout="full", include_navigation=False))


def build_section_config(
    hass: HomeAssistant,
    *,
    section: str = "house",
    unit: str | None = None,
    entry_id: str | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """Build a single Lovelace section for the Meltem section strategy."""

    lang = resolve_language(hass, language)
    cleaned_unit = opt_str(unit)
    coordinator = resolve_loaded_coordinator(hass, unit=cleaned_unit, entry_id=entry_id)
    if coordinator is None:
        return _empty_section(lang)
    if section in ("system_health", "integration_settings"):
        return _grid_section(_custom_card(_SIMPLE_SECTIONS[section]))
    if not coordinator.rooms:
        return _empty_section(lang)
    if (card_type := _SIMPLE_SECTIONS.get(section)) is not None:
        return _grid_section(_custom_card(card_type))
    if section in _ROOM_SCOPED_SECTIONS:
        return _room_scoped_section_config(
            coordinator, section=section, unit=cleaned_unit, lang=lang
        )
    return _grid_section(_custom_card(CARD_TYPE_HOUSE_CONTROL))
