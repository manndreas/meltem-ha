"""Pure-Python Lovelace ``sections`` dashboard generator for Meltem Modbus."""

from __future__ import annotations

from typing import TYPE_CHECKING, Any

from homeassistant.core import HomeAssistant

from ..const import HUMIDITY_PROFILES
from ..i18n import normalize_language, t
from ..models import RoomConfig

if TYPE_CHECKING:
    from ..coordinator import MeltemDataUpdateCoordinator
from .const import OVERVIEW_VIEW_PATH
from .widgets import (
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
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    lang: str,
) -> dict[str, Any]:
    gw_entities = resolve_gateway_entity_ids(hass, coordinator.entry_id)
    cards: list[dict[str, Any]] = [
        {
            "type": "heading",
            "heading": t(lang, "dashboard.section_house"),
            "heading_style": "title",
            "icon": "mdi:home-thermometer-outline",
        }
    ]
    for key in (
        "gateway_supply_air_flow",
        "gateway_extract_air_flow",
        "gateway_airflow_delta",
        "gateway_connectivity",
    ):
        if (entity_id := gw_entities.get(key)) is not None:
            cards.append(
                {
                    "type": "tile",
                    "entity": entity_id,
                    "grid_options": {"columns": 6, "rows": 1},
                }
            )
    return {
        "type": "grid",
        "cards": cards,
    }


def _room_section(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> dict[str, Any]:
    entities = resolve_unit_entity_ids(hass, coordinator.entry_id, room.key)
    cards: list[dict[str, Any]] = [
        {
            "type": "heading",
            "heading": coordinator.unit_display_name(room),
            "heading_style": "title",
            "icon": "mdi:air-filter",
        }
    ]
    for fan_key in ("supply_level", "extract_level"):
        if (entity_id := entities.get(fan_key)) is not None:
            cards.append(
                {
                    "type": "tile",
                    "entity": entity_id,
                    "features": [{"type": "fan-speed"}],
                    "grid_options": {"columns": 6, "rows": 2},
                }
            )
    for switch_key in ("link_airflow", "intensive"):
        if (entity_id := entities.get(switch_key)) is not None:
            cards.append(
                {
                    "type": "tile",
                    "entity": entity_id,
                    "grid_options": {"columns": 6, "rows": 1},
                }
            )
    for select_key in ("preset_mode", "operation_mode"):
        if (entity_id := entities.get(select_key)) is not None:
            cards.append(
                {
                    "type": "tile",
                    "entity": entity_id,
                    "features": [{"type": "select-options"}],
                    "grid_options": {"columns": 6, "rows": 2},
                }
            )
    sensor_entities: list[str] = [
        entities[key]
        for key in (
            "extract_air_temperature",
            "supply_air_temperature",
            "outdoor_air_temperature",
            "humidity_extract_air",
            "co2_extract_air",
            "heat_recovery_efficiency",
            "dehumidification_possible",
            "days_until_filter_change",
        )
        if key in entities
    ]
    if sensor_entities:
        cards.append(
            {
                "type": "entities",
                "grid_options": {"columns": "full"},
                "entities": sensor_entities,
            }
        )
    return {
        "type": "grid",
        "cards": cards,
    }


def _overview_view(
    hass: HomeAssistant,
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

    sections: list[dict[str, Any]] = [_house_section(hass, coordinator, lang)]
    sections.extend(_room_section(hass, coordinator, room) for room in coordinator.rooms)
    return {
        "title": t(lang, "dashboard.view_overview"),
        "path": OVERVIEW_VIEW_PATH,
        "icon": "mdi:air-filter",
        "type": "sections",
        "max_columns": 3 if len(coordinator.rooms) >= 3 else 2,
        "sections": sections,
    }


def _room_subview(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
) -> dict[str, Any]:
    return {
        "title": coordinator.unit_display_name(room),
        "path": room_view_path(room.key),
        "icon": "mdi:air-filter",
        "subview": True,
        "type": "sections",
        "max_columns": 2 if room.profile in HUMIDITY_PROFILES else 1,
        "sections": [_room_section(hass, coordinator, room)],
    }


def build_dashboard_config(
    hass: HomeAssistant,
    *,
    language: str | None = None,
) -> dict[str, Any]:
    """Build the complete Lovelace ``sections`` dashboard configuration."""

    lang = normalize_language(language or hass.config.language)
    coordinator = resolve_loaded_coordinator(hass)
    views: list[dict[str, Any]] = [_overview_view(hass, coordinator, lang)]
    if coordinator is not None:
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
    if view == "room" and coordinator is not None:
        room = resolve_room(hass, coordinator, unit=unit)
        if room is not None:
            return _room_subview(hass, coordinator, room)
    return _overview_view(hass, coordinator, lang)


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
    if section == "room":
        room = resolve_room(hass, coordinator, unit=unit)
        if room is not None:
            return _room_section(hass, coordinator, room)
        return _empty_section(lang)
    return _house_section(hass, coordinator, lang)
