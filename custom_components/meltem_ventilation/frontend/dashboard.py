"""Pure-Python Lovelace ``sections`` dashboard generator for Meltem Modbus."""

from __future__ import annotations

from collections.abc import Sequence
from typing import TYPE_CHECKING, Any

from homeassistant.core import HomeAssistant
from homeassistant.helpers import entity_registry as er

from ..const import HUMIDITY_PROFILES
from ..i18n import normalize_language, t
from ..models import RoomConfig

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator
from .const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
)
from .widgets import (
    has_enabled_external_input_entities,
    resolve_gateway_entity_ids,
    resolve_loaded_coordinator,
    resolve_room,
    resolve_unit_entity_ids,
    room_view_path,
)


def _empty_section(lang: str) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            {
                "type": "markdown",
                "title": t(lang, "dashboard.empty_title"),
                "content": t(lang, "dashboard.empty_body"),
                "grid_options": {"columns": "full"},
            }
        ],
    }


def _house_section(
    *,
    column_span: int | None = None,
    include_cross_ventilation_link: bool = False,
    include_room_navigation: bool = False,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-house-control-card",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if include_cross_ventilation_link:
        card["cross_ventilation_path"] = CROSS_VENTILATION_VIEW_PATH
    if include_room_navigation:
        card["room_navigation_enabled"] = True
    section: dict[str, Any] = {
        "type": "grid",
        "cards": [card],
    }
    if column_span is not None and column_span > 1:
        section["column_span"] = column_span
    return section


def _cross_ventilation_section(*, column_span: int | None = None) -> dict[str, Any]:
    section: dict[str, Any] = {
        "type": "grid",
        "cards": [
            {
                "type": "custom:meltem-cross-ventilation-card",
                "show_header": True,
                "grid_options": {"columns": "full", "rows": "auto"},
            }
        ],
    }
    if column_span is not None and column_span > 1:
        section["column_span"] = column_span
    return section


def _hrv_card_config(
    room: RoomConfig,
    *,
    show_unit_badge: bool = True,
    room_navigation_enabled: bool = False,
    chart_sync_enabled: bool = False,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-heat-recovery-card",
        "unit": room.key,
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if not show_unit_badge:
        card["show_unit_badge"] = False
    if room_navigation_enabled:
        card["room_navigation_enabled"] = True
    if chart_sync_enabled:
        card["chart_sync_enabled"] = True
    return card


def _hrv_section(
    room: RoomConfig,
    *,
    room_navigation_enabled: bool = False,
    chart_sync_enabled: bool = False,
) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            _hrv_card_config(
                room,
                room_navigation_enabled=room_navigation_enabled,
                chart_sync_enabled=chart_sync_enabled,
            )
        ],
    }


def _climate_chart_card_config(
    *,
    scope: str = "room",
    unit: str | None = None,
    default_metric: str = "airflow",
    show_unit_selector: bool = False,
    show_profile_badge: bool = True,
    compact_title: bool = False,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-climate-chart-card",
        "scope": scope,
        "default_metric": default_metric,
        "default_range": "24h",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if unit is not None:
        card["unit"] = unit
    if show_unit_selector:
        card["show_unit_selector"] = True
    if not show_profile_badge:
        card["show_profile_badge"] = False
    if compact_title:
        card["compact_title"] = True
    return card


def _climate_chart_section(
    *,
    scope: str = "room",
    unit: str | None = None,
    default_metric: str = "airflow",
    show_unit_selector: bool = False,
    column_span: int | None = None,
) -> dict[str, Any]:
    section: dict[str, Any] = {
        "type": "grid",
        "cards": [
            _climate_chart_card_config(
                scope=scope,
                unit=unit,
                default_metric=default_metric,
                show_unit_selector=show_unit_selector,
            )
        ],
    }
    if column_span is not None and column_span > 1:
        section["column_span"] = column_span
    return section


def _unit_settings_card_config(
    room: RoomConfig,
    *,
    show_profile_badge: bool = True,
    show_unit_badge: bool = True,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-unit-settings-card",
        "unit": room.key,
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if not show_profile_badge:
        card["show_profile_badge"] = False
    if not show_unit_badge:
        card["show_unit_badge"] = False
    return card


def _unit_settings_section(room: RoomConfig) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [_unit_settings_card_config(room)],
    }


def _filter_maintenance_card_config(
    *,
    include_room_navigation: bool = False,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-filter-maintenance-card",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if include_room_navigation:
        card["room_navigation_enabled"] = True
    return card


def _filter_maintenance_section(
    *,
    include_room_navigation: bool = False,
) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            _filter_maintenance_card_config(
                include_room_navigation=include_room_navigation,
            )
        ],
    }


def _system_health_card_config(
    *,
    include_room_navigation: bool = False,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-system-health-card",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if include_room_navigation:
        card["room_navigation_enabled"] = True
    return card


def _system_health_section(
    *,
    include_room_navigation: bool = False,
) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            _system_health_card_config(
                include_room_navigation=include_room_navigation,
            )
        ],
    }


def _climate_matrix_card_config(
    *,
    include_room_navigation: bool = False,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-climate-matrix-card",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if include_room_navigation:
        card["room_navigation_enabled"] = True
    return card


def _climate_matrix_section(
    *,
    include_room_navigation: bool = False,
    column_span: int | None = None,
) -> dict[str, Any]:
    section: dict[str, Any] = {
        "type": "grid",
        "cards": [
            _climate_matrix_card_config(
                include_room_navigation=include_room_navigation,
            )
        ],
    }
    if column_span is not None and column_span > 1:
        section["column_span"] = column_span
    return section


_OVERVIEW_TILE_THRESHOLD = 7
_CLIMATE_MATRIX_THRESHOLD = 4

_MAINTENANCE_LOGBOOK_ROOM_KEYS: tuple[str, ...] = (
    "connectivity",
    "error_status",
    "filter_change_due",
    "data_health",
)


def _maintenance_logbook_card_config(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    lang: str,
) -> dict[str, Any] | None:
    tracked: list[str] = []
    entry_entities = er.async_entries_for_config_entry(er.async_get(hass), coordinator.entry_id)
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id, entries=entry_entities)
    if (gw_conn := gw_entities.get("gateway_connectivity")) is not None:
        tracked.append(gw_conn)
    for room in coordinator.rooms:
        room_entities = resolve_unit_entity_ids(
            hass, coordinator.entry_id, room.key, entries=entry_entities
        )
        for key in _MAINTENANCE_LOGBOOK_ROOM_KEYS:
            if (entity_id := room_entities.get(key)) is not None:
                tracked.append(entity_id)
    if not tracked:
        return None
    return {
        "type": "logbook",
        "title": t(lang, "dashboard.logbook_maintenance_title"),
        "hours_to_show": 24,
        "name_detail": "device",
        "entities": tracked,
        "grid_options": {"columns": "full", "rows": "auto"},
    }


def _room_card_config(
    room: RoomConfig,
    *,
    rooms: Sequence[RoomConfig] | None = None,
    layout: str = "compact",
    include_navigation: bool = True,
    kpi_mode: str | None = None,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-room-card",
        "unit": room.key,
        "layout": layout,
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if kpi_mode is not None:
        card["kpi_mode"] = kpi_mode
    if include_navigation:
        card["navigation_path"] = room_view_path(room.key, rooms=rooms, slave=room.slave)
    return card


def _room_section(
    room: RoomConfig,
    *,
    rooms: Sequence[RoomConfig] | None = None,
    layout: str = "compact",
    include_navigation: bool = True,
    kpi_mode: str | None = None,
) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            _room_card_config(
                room,
                rooms=rooms,
                layout=layout,
                include_navigation=include_navigation,
                kpi_mode=kpi_mode,
            )
        ],
    }


def _room_detail_sections(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> list[dict[str, Any]]:
    has_hrv = room.profile in HUMIDITY_PROFILES
    primary_cards: list[dict[str, Any]] = [
        _room_card_config(
            room,
            layout="full",
            include_navigation=False,
            kpi_mode="air_quality" if has_hrv else None,
        ),
    ]
    if has_hrv or has_enabled_external_input_entities(hass, coordinator.entry_id, room.key):
        primary_cards.append(
            _unit_settings_card_config(room, show_profile_badge=False, show_unit_badge=False)
        )

    secondary_cards: list[dict[str, Any]] = []
    if has_hrv:
        secondary_cards.append(_hrv_card_config(room, show_unit_badge=False))
    secondary_cards.append(
        _climate_chart_card_config(
            scope="room",
            unit=room.key,
            default_metric="airflow",
            show_profile_badge=False,
            compact_title=True,
        )
    )

    return [
        {"type": "grid", "cards": primary_cards},
        {"type": "grid", "cards": secondary_cards},
    ]


def _overview_view(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    include_subview_links: bool = False,
) -> dict[str, Any]:
    if coordinator is None or not coordinator.rooms:
        return {
            "title": t(lang, "dashboard.view_overview"),
            "path": OVERVIEW_VIEW_PATH,
            "icon": "mdi:air-filter",
            "show_icon_and_title": True,
            "type": "sections",
            "max_columns": 2,
            "sections": [_empty_section(lang)],
        }

    if len(coordinator.rooms) == 1:
        only_room = coordinator.rooms[0]
        return {
            "title": t(lang, "dashboard.view_overview"),
            "path": OVERVIEW_VIEW_PATH,
            "icon": "mdi:air-filter",
            "show_icon_and_title": True,
            "type": "sections",
            "max_columns": 2,
            "sections": _room_detail_sections(hass, coordinator, only_room),
        }

    max_columns = 3 if len(coordinator.rooms) >= 3 else 2
    room_layout = "tile" if len(coordinator.rooms) >= _OVERVIEW_TILE_THRESHOLD else "compact"
    sections: list[dict[str, Any]] = [
        _house_section(
            column_span=max_columns,
            include_cross_ventilation_link=include_subview_links,
            include_room_navigation=include_subview_links,
        )
    ]
    sections.extend(
        _room_section(
            room,
            rooms=coordinator.rooms,
            layout=room_layout,
            include_navigation=include_subview_links,
            kpi_mode="overview",
        )
        for room in coordinator.rooms
    )
    return {
        "title": t(lang, "dashboard.view_overview"),
        "path": OVERVIEW_VIEW_PATH,
        "icon": "mdi:air-filter",
        "show_icon_and_title": True,
        "type": "sections",
        "max_columns": max_columns,
        "sections": sections,
    }


def _cross_ventilation_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    subview: bool = False,
) -> dict[str, Any]:
    if coordinator is not None and len(coordinator.rooms) >= 2:
        climate_rooms = [room for room in coordinator.rooms if room.profile in HUMIDITY_PROFILES]
        if len(climate_rooms) >= 2:
            chart_section = _climate_chart_section(
                scope="house",
                default_metric="temp",
                show_unit_selector=True,
            )
        else:
            chart_room = climate_rooms[0] if climate_rooms else coordinator.rooms[0]
            chart_section = _climate_chart_section(
                scope="room",
                unit=chart_room.key,
                default_metric="temp" if climate_rooms else "airflow",
                show_unit_selector=True,
            )
        sections = [
            _cross_ventilation_section(),
            chart_section,
        ]
    else:
        sections = [_empty_section(lang)]
    view: dict[str, Any] = {
        "title": t(lang, "dashboard.view_cross_ventilation"),
        "path": CROSS_VENTILATION_VIEW_PATH,
        "icon": "mdi:swap-horizontal-bold",
        "type": "sections",
        "max_columns": 2,
        "sections": sections,
    }
    if subview:
        view["subview"] = True
    else:
        view["show_icon_and_title"] = True
    return view


def _climate_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    include_subview_links: bool = False,
) -> dict[str, Any]:
    title = t(lang, "dashboard.view_climate")
    max_columns = 2
    if coordinator is None or not coordinator.rooms:
        sections = [_empty_section(lang)]
    else:
        has_multi_rooms = len(coordinator.rooms) >= 2
        allow_room_nav = include_subview_links and has_multi_rooms
        climate_rooms = [room for room in coordinator.rooms if room.profile in HUMIDITY_PROFILES]
        if not climate_rooms:
            title = t(lang, "dashboard.view_history")
            first_room = coordinator.rooms[0]
            sections = [
                _climate_chart_section(
                    scope="house" if has_multi_rooms else "room",
                    unit=None if has_multi_rooms else first_room.key,
                    default_metric="airflow",
                    show_unit_selector=has_multi_rooms,
                    column_span=2,
                )
            ]
        elif len(climate_rooms) == 1:
            only_climate = climate_rooms[0]
            sections = [
                _hrv_section(
                    only_climate,
                    room_navigation_enabled=allow_room_nav,
                    chart_sync_enabled=has_multi_rooms,
                ),
                _climate_chart_section(
                    scope="room",
                    unit=only_climate.key,
                    default_metric="temp",
                    show_unit_selector=has_multi_rooms,
                ),
            ]
        else:
            max_columns = 3 if len(climate_rooms) >= 3 else 2
            sections = [
                _climate_chart_section(
                    scope="house",
                    default_metric="temp",
                    show_unit_selector=True,
                    column_span=max_columns,
                ),
            ]
            if len(climate_rooms) >= _CLIMATE_MATRIX_THRESHOLD:
                sections.append(
                    _climate_matrix_section(
                        include_room_navigation=allow_room_nav,
                        column_span=max_columns,
                    )
                )
            sections.extend(
                _hrv_section(
                    room,
                    room_navigation_enabled=allow_room_nav,
                    chart_sync_enabled=True,
                )
                for room in climate_rooms
            )
    return {
        "title": title,
        "path": CLIMATE_VIEW_PATH,
        "icon": "mdi:chart-areaspline",
        "show_icon_and_title": True,
        "type": "sections",
        "max_columns": max_columns,
        "sections": sections,
    }


def _maintenance_view(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
    *,
    include_subview_links: bool = False,
) -> dict[str, Any]:
    if coordinator is None:
        sections = [_empty_section(lang)]
    else:
        allow_room_nav = include_subview_links and len(coordinator.rooms) >= 2
        logbook_card = _maintenance_logbook_card_config(hass, coordinator, lang)
        left_cards: list[dict[str, Any]] = [
            _filter_maintenance_card_config(
                include_room_navigation=allow_room_nav,
            )
        ]
        if logbook_card is not None:
            left_cards.append(logbook_card)
        sections = [
            {"type": "grid", "cards": left_cards},
            _system_health_section(
                include_room_navigation=allow_room_nav,
            ),
        ]
    return {
        "title": t(lang, "dashboard.view_maintenance"),
        "path": MAINTENANCE_VIEW_PATH,
        "icon": "mdi:wrench-cog",
        "show_icon_and_title": True,
        "type": "sections",
        "max_columns": 2,
        "sections": sections,
    }


def _room_subview(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> dict[str, Any]:
    return {
        "title": coordinator.unit_display_name(room),
        "path": room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave),
        "icon": "mdi:air-filter",
        "subview": True,
        "type": "sections",
        "max_columns": 2,
        "sections": _room_detail_sections(hass, coordinator, room),
    }


def build_dashboard_config(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> dict[str, Any]:
    """Build the complete Lovelace ``sections`` dashboard configuration."""

    lang = normalize_language(language or hass.config.language)
    coordinator = resolve_loaded_coordinator(hass)
    views: list[dict[str, Any]] = [
        _overview_view(hass, coordinator, lang, include_subview_links=True)
    ]
    if coordinator is not None:
        if len(coordinator.rooms) >= 2:
            views.append(_climate_view(coordinator, lang, include_subview_links=True))
        views.append(_maintenance_view(hass, coordinator, lang, include_subview_links=True))
        if len(coordinator.rooms) >= 2:
            views.append(_cross_ventilation_view(coordinator, lang, subview=True))
            views.extend(_room_subview(hass, coordinator, room) for room in coordinator.rooms)
    return {
        "title": t(lang, "dashboard.title"),
        "views": views,
    }


def build_view_config(
    hass: HomeAssistant,
    *,
    view: str = OVERVIEW_VIEW_PATH,
    unit: str | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """Build a single Lovelace view for the Meltem view strategy."""

    lang = normalize_language(language or hass.config.language)
    coordinator = resolve_loaded_coordinator(hass)
    if view == CROSS_VENTILATION_VIEW_PATH:
        return _cross_ventilation_view(coordinator, lang, subview=False)
    if view == CLIMATE_VIEW_PATH:
        return _climate_view(coordinator, lang, include_subview_links=False)
    if view == MAINTENANCE_VIEW_PATH:
        return _maintenance_view(hass, coordinator, lang, include_subview_links=False)
    if view == "room" and coordinator is not None:
        room = resolve_room(hass, coordinator, unit=unit)
        if room is not None:
            return _room_subview(hass, coordinator, room)
    return _overview_view(hass, coordinator, lang, include_subview_links=False)


def _room_scoped_section_config(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    *,
    section: str,
    unit: str | None,
    lang: str,
) -> dict[str, Any]:
    room = resolve_room(hass, coordinator, unit=unit)
    if section == "climate_chart":
        if room is not None:
            return _climate_chart_section(scope="room", unit=room.key, default_metric="airflow")
        if unit is None and len(coordinator.rooms) >= 2:
            return _climate_chart_section(
                scope="house", default_metric="airflow", show_unit_selector=True
            )
        return _empty_section(lang)
    if room is None:
        return _empty_section(lang)
    if section == "hrv":
        return _hrv_section(room)
    if section == "unit_settings":
        return _unit_settings_section(room)
    return _room_section(room, rooms=coordinator.rooms, layout="full", include_navigation=False)


def build_section_config(
    hass: HomeAssistant,
    *,
    section: str = "house",
    unit: str | None = None,
    language: str | None = None,
) -> dict[str, Any]:
    """Build a single Lovelace section for the Meltem section strategy."""

    lang = normalize_language(language or hass.config.language)
    coordinator = resolve_loaded_coordinator(hass)
    if coordinator is None:
        return _empty_section(lang)
    if section == "system_health":
        return _system_health_section()
    if not coordinator.rooms:
        return _empty_section(lang)
    if section == "cross_ventilation":
        return _cross_ventilation_section()
    if section == "climate_matrix":
        return _climate_matrix_section()
    if section == "filters":
        return _filter_maintenance_section()
    if section in ("hrv", "climate_chart", "unit_settings", "room"):
        return _room_scoped_section_config(hass, coordinator, section=section, unit=unit, lang=lang)
    return _house_section(include_cross_ventilation_link=False, include_room_navigation=False)
