"""Public facade for Meltem Modbus in-memory WebSocket widget payload builders.

All builders read strictly from coordinator memory and Home Assistant registries;
they never issue Modbus requests or enable optional on-demand polling.
"""

from __future__ import annotations

from ._widget_common import (
    EntryEntityIndex,
    has_enabled_external_input_entities,
    resolve_entry_entity_index,
    resolve_loaded_coordinator,
    resolve_room,
    resolve_unit_entity_ids,
    room_view_path,
)
from .widgets_climate import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
)
from .widgets_config import (
    build_device_config_hub_response,
    build_unit_schedule_response,
    build_unit_settings_response,
)
from .widgets_maintenance import (
    build_filter_maintenance_response,
    build_system_health_response,
)
from .widgets_overview import (
    build_cross_ventilation_response,
    build_house_overview_response,
    build_room_overview_response,
)

__all__ = [
    "EntryEntityIndex",
    "build_climate_history_meta_response",
    "build_climate_matrix_response",
    "build_cross_ventilation_response",
    "build_device_config_hub_response",
    "build_filter_maintenance_response",
    "build_house_overview_response",
    "build_room_overview_response",
    "build_system_health_response",
    "build_unit_schedule_response",
    "build_unit_settings_response",
    "has_enabled_external_input_entities",
    "resolve_entry_entity_index",
    "resolve_loaded_coordinator",
    "resolve_room",
    "resolve_unit_entity_ids",
    "room_view_path",
]
