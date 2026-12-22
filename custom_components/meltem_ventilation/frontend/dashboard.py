"""Pure-Python Lovelace ``sections`` dashboard generator for Meltem Modbus."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.core import HomeAssistant

from ..const import HUMIDITY_PROFILES
from ..i18n import normalize_language, t
from ..models import RoomConfig

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator
from .const import CROSS_VENTILATION_VIEW_PATH, OVERVIEW_VIEW_PATH
from .widgets import (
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
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-house-control-card",
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if include_cross_ventilation_link:
        card["cross_ventilation_path"] = CROSS_VENTILATION_VIEW_PATH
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


def _hrv_section(room: RoomConfig) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            {
                "type": "custom:meltem-heat-recovery-card",
                "unit": room.key,
                "show_header": True,
                "grid_options": {"columns": "full", "rows": "auto"},
            }
        ],
    }


def _room_card_config(
    room: RoomConfig,
    *,
    layout: str = "compact",
    include_navigation: bool = True,
) -> dict[str, Any]:
    card: dict[str, Any] = {
        "type": "custom:meltem-room-card",
        "unit": room.key,
        "layout": layout,
        "show_header": True,
        "grid_options": {"columns": "full", "rows": "auto"},
    }
    if include_navigation:
        card["navigation_path"] = room_view_path(room.key)
    return card


def _room_section(
    room: RoomConfig,
    *,
    layout: str = "compact",
    include_navigation: bool = True,
) -> dict[str, Any]:
    return {
        "type": "grid",
        "cards": [
            _room_card_config(
                room,
                layout=layout,
                include_navigation=include_navigation,
            )
        ],
    }


def _room_detail_extra_section(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> dict[str, Any] | None:
    entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    sensor_entities: list[str] = [
        entities[key]
        for key in (
            "extract_air_temperature",
            "supply_air_temperature",
            "outdoor_air_temperature",
            "exhaust_temperature",
            "humidity_extract_air",
            "humidity_supply_air",
            "co2_extract_air",
            "heat_recovery_efficiency",
            "dehumidification_possible",
            "days_until_filter_change",
        )
        if key in entities
    ]
    if not sensor_entities:
        return None
    return {
        "type": "grid",
        "cards": [
            {
                "type": "entities",
                "grid_options": {"columns": "full"},
                "entities": sensor_entities,
            }
        ],
    }


def _overview_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
) -> dict[str, Any]:
    if coordinator is None or not coordinator.rooms:
        return {
            "title": t(lang, "dashboard.view_overview"),
            "path": OVERVIEW_VIEW_PATH,
            "icon": "mdi:air-filter",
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
            "type": "sections",
            "max_columns": 2,
            "sections": [
                _room_section(only_room, layout="full", include_navigation=True),
            ],
        }

    max_columns = 3 if len(coordinator.rooms) >= 3 else 2
    sections: list[dict[str, Any]] = [
        _house_section(
            column_span=max_columns,
            include_cross_ventilation_link=len(coordinator.rooms) >= 2,
        )
    ]
    sections.extend(
        _room_section(room, layout="compact", include_navigation=True) for room in coordinator.rooms
    )
    return {
        "title": t(lang, "dashboard.view_overview"),
        "path": OVERVIEW_VIEW_PATH,
        "icon": "mdi:air-filter",
        "type": "sections",
        "max_columns": max_columns,
        "sections": sections,
    }


def _cross_ventilation_view(
    coordinator: MeltemDataUpdateCoordinator | None,
    lang: str,
) -> dict[str, Any]:
    sections = (
        [_cross_ventilation_section(column_span=2)]
        if coordinator is not None and len(coordinator.rooms) >= 2
        else [_empty_section(lang)]
    )
    return {
        "title": t(lang, "dashboard.view_cross_ventilation"),
        "path": CROSS_VENTILATION_VIEW_PATH,
        "icon": "mdi:swap-horizontal-bold",
        "type": "sections",
        "max_columns": 2,
        "sections": sections,
    }


def _room_subview(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> dict[str, Any]:
    sections: list[dict[str, Any]] = [
        _room_section(room, layout="full", include_navigation=False),
    ]
    if room.profile in HUMIDITY_PROFILES:
        sections.append(_hrv_section(room))
    elif (extra := _room_detail_extra_section(hass, coordinator, room)) is not None:
        sections.append(extra)
    return {
        "title": coordinator.unit_display_name(room),
        "path": room_view_path(room.key),
        "icon": "mdi:air-filter",
        "subview": True,
        "type": "sections",
        "max_columns": 2 if len(sections) > 1 else 1,
        "sections": sections,
    }


def build_dashboard_config(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> dict[str, Any]:
    """Build the complete Lovelace ``sections`` dashboard configuration."""

    lang = normalize_language(language or hass.config.language)
    coordinator = resolve_loaded_coordinator(hass)
    views: list[dict[str, Any]] = [_overview_view(coordinator, lang)]
    if coordinator is not None:
        if len(coordinator.rooms) >= 2:
            views.append(_cross_ventilation_view(coordinator, lang))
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
        return _cross_ventilation_view(coordinator, lang)
    if view == "room" and coordinator is not None:
        room = resolve_room(hass, coordinator, unit=unit)
        if room is not None:
            return _room_subview(hass, coordinator, room)
    return _overview_view(coordinator, lang)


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
    if coordinator is None or not coordinator.rooms:
        return _empty_section(lang)
    if section == "cross_ventilation":
        return _cross_ventilation_section()
    if section == "hrv":
        room = resolve_room(hass, coordinator, unit=unit)
        if room is not None:
            return _hrv_section(room)
        return _empty_section(lang)
    if section == "room":
        room = resolve_room(hass, coordinator, unit=unit)
        if room is not None:
            return _room_section(room, layout="full", include_navigation=True)
        return _empty_section(lang)
    return _house_section(include_cross_ventilation_link=len(coordinator.rooms) >= 2)
