"""Service actions for the Meltem Modbus integration."""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from typing import Any, Final

import probatio as vol
from homeassistant.const import Platform
from homeassistant.core import (
    HomeAssistant,
    ServiceCall,
    ServiceResponse,
    SupportsResponse,
    callback,
)
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.target import TargetSelection, async_extract_referenced_entity_ids
from homeassistant.helpers.typing import VolDictType
from homeassistant.util import slugify
from homeassistant.util.yaml import dump as dump_yaml

from .const import DOMAIN, profile_max_airflow
from .coordinator import MeltemDataUpdateCoordinator
from .frontend.const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
)
from .frontend.dashboard import build_dashboard_config, build_view_config
from .frontend.widgets import resolve_loaded_coordinator, resolve_room
from .i18n import available_locales, normalize_language
from .models import EMPTY_ROOM_STATE, RoomConfig
from .units import loaded_coordinator

SERVICE_SET_AIRFLOW: Final = "set_airflow"
SERVICE_SET_CROSS_VENTILATION: Final = "set_cross_ventilation"
SERVICE_EXPORT_DASHBOARD_CONFIG: Final = "export_dashboard_config"

ATTR_SUPPLY_AIRFLOW: Final = "supply_airflow"
ATTR_EXTRACT_AIRFLOW: Final = "extract_airflow"
ATTR_SUPPLY_DEVICES: Final = "supply_devices"
ATTR_EXTRACT_DEVICES: Final = "extract_devices"
ATTR_AIRFLOW: Final = "airflow"
ATTR_BALANCE_AIRFLOW: Final = "balance_airflow"
ATTR_FORMAT: Final = "format"
ATTR_LANGUAGE: Final = "language"
ATTR_VIEW: Final = "view"
ATTR_UNIT: Final = "unit"

_EXPORT_FORMATS: Final = ("yaml", "json")
_EXPORT_LANGUAGES: Final = available_locales()
_EXPORT_VIEWS: Final = (
    OVERVIEW_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    CLIMATE_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    "room",
)


def _coerce_int(value: Any) -> int:
    if isinstance(value, bool):
        raise vol.Invalid("Expected an integer airflow value")
    if isinstance(value, int):
        return value
    if isinstance(value, (float, str)):
        try:
            numeric = float(value)
        except (ValueError, OverflowError) as err:
            raise vol.Invalid("Expected an integer airflow value") from err
        if math.isfinite(numeric) and numeric.is_integer():
            return int(numeric)
    raise vol.Invalid("Expected an integer airflow value")


_SET_AIRFLOW_FIELDS: VolDictType = {
    **cv.TARGET_SERVICE_FIELDS,
    vol.Required(ATTR_SUPPLY_AIRFLOW): _coerce_int,
    vol.Required(ATTR_EXTRACT_AIRFLOW): _coerce_int,
}
SET_AIRFLOW_SCHEMA: Final = vol.Schema(_SET_AIRFLOW_FIELDS)

_SET_CROSS_VENTILATION_FIELDS: VolDictType = {
    vol.Required(ATTR_SUPPLY_DEVICES): vol.All(cv.ensure_list, [cv.string]),
    vol.Required(ATTR_EXTRACT_DEVICES): vol.All(cv.ensure_list, [cv.string]),
    vol.Required(ATTR_AIRFLOW): _coerce_int,
    vol.Optional(ATTR_BALANCE_AIRFLOW, default=True): cv.boolean,
}
SET_CROSS_VENTILATION_SCHEMA: Final = vol.Schema(_SET_CROSS_VENTILATION_FIELDS)

_EXPORT_DASHBOARD_CONFIG_FIELDS: VolDictType = {
    vol.Optional(ATTR_FORMAT, default="yaml"): vol.In(_EXPORT_FORMATS),
    vol.Optional(ATTR_LANGUAGE): vol.In(_EXPORT_LANGUAGES),
    vol.Optional(ATTR_VIEW): vol.In(_EXPORT_VIEWS),
    vol.Optional(ATTR_UNIT): cv.string,
}
EXPORT_DASHBOARD_CONFIG_SCHEMA: Final = vol.Schema(_EXPORT_DASHBOARD_CONFIG_FIELDS)


@dataclass(slots=True, frozen=True)
class _ResolvedUnit:
    coordinator: MeltemDataUpdateCoordinator
    room: RoomConfig
    display_name: str


def _loaded_coordinators(hass: HomeAssistant) -> dict[str, MeltemDataUpdateCoordinator]:
    coordinators: dict[str, MeltemDataUpdateCoordinator] = {}
    for entry in hass.config_entries.async_entries(DOMAIN):
        if (coordinator := loaded_coordinator(entry)) is not None:
            coordinators[entry.entry_id] = coordinator
    return coordinators


def _coordinator_for_device(
    device: dr.DeviceEntry | dr.ChildDeviceEntry | None,
    coordinators: dict[str, MeltemDataUpdateCoordinator],
) -> MeltemDataUpdateCoordinator | None:
    if device is None or device.config_entry_id is None:
        return None
    return coordinators.get(device.config_entry_id)


def _unit_for_coordinator_device(
    device: dr.DeviceEntry | dr.ChildDeviceEntry,
    coordinator: MeltemDataUpdateCoordinator,
) -> _ResolvedUnit | None:
    for id_domain, key in device.identifiers:
        if id_domain != DOMAIN:
            continue
        room = coordinator.room_config(key)
        if room is not None:
            display_name = device.name_by_user or device.name or room.name
            return _ResolvedUnit(coordinator=coordinator, room=room, display_name=display_name)
    return None


def _unit_for_device(
    device: dr.DeviceEntry | dr.ChildDeviceEntry | None,
    coordinators: dict[str, MeltemDataUpdateCoordinator],
) -> _ResolvedUnit | None:
    coordinator = _coordinator_for_device(device, coordinators)
    if device is None or coordinator is None:
        return None
    return _unit_for_coordinator_device(device, coordinator)


def _collect_target_device_ids(
    hass: HomeAssistant,
    selection: TargetSelection,
    excluded_devices: set[str],
) -> set[str]:
    selected = async_extract_referenced_entity_ids(hass, selection)
    ent_reg = er.async_get(hass)
    device_ids = set(selected.referenced_devices)
    for entity_id in selected.referenced | selected.indirectly_referenced:
        entry = ent_reg.async_get(entity_id)
        if (
            entry is not None
            and entry.platform == DOMAIN
            and entry.domain == Platform.FAN
            and entry.device_id is not None
            and entry.device_id not in excluded_devices
        ):
            device_ids.add(entry.device_id)
    return device_ids


def _add_gateway_rooms(
    dev_reg: dr.DeviceRegistry,
    coordinator: MeltemDataUpdateCoordinator,
    excluded_devices: set[str],
    resolved: dict[tuple[str, str], _ResolvedUnit],
) -> None:
    for room in coordinator.rooms:
        unit_dev = dev_reg.async_get_device_by_identifier((DOMAIN, room.key), coordinator.entry_id)
        if unit_dev is not None and unit_dev.id in excluded_devices:
            continue
        display_name = (
            (unit_dev.name_by_user or unit_dev.name or room.name)
            if unit_dev is not None
            else room.name
        )
        resolved[(coordinator.entry_id, room.key)] = _ResolvedUnit(
            coordinator=coordinator, room=room, display_name=display_name
        )


def _resolve_target_units(hass: HomeAssistant, call: ServiceCall) -> list[_ResolvedUnit]:
    selection = TargetSelection(call.data)
    if not selection.has_any_target:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )

    excluded_devices = (
        async_extract_referenced_entity_ids(
            hass, selection.exclude, primary_entities_only=False
        ).referenced_devices
        if selection.exclude is not None
        else set()
    )
    dev_reg = dr.async_get(hass)
    coordinators = _loaded_coordinators(hass)
    resolved: dict[tuple[str, str], _ResolvedUnit] = {}
    for device_id in _collect_target_device_ids(hass, selection, excluded_devices):
        device = dev_reg.async_get(device_id)
        coordinator = _coordinator_for_device(device, coordinators)
        if device is None or coordinator is None:
            continue
        if (
            device_id in selection.device_ids
            and (DOMAIN, coordinator.entry_id) in device.identifiers
        ):
            _add_gateway_rooms(dev_reg, coordinator, excluded_devices, resolved)
        elif (unit := _unit_for_coordinator_device(device, coordinator)) is not None:
            resolved[(unit.coordinator.entry_id, unit.room.key)] = unit

    if not resolved:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )
    return sorted(resolved.values(), key=lambda item: (item.coordinator.entry_id, item.room.slave))


def _resolve_device_list(
    hass: HomeAssistant,
    device_ids: list[str],
) -> list[_ResolvedUnit]:
    if not device_ids:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )

    dev_reg = dr.async_get(hass)
    coordinators = _loaded_coordinators(hass)
    seen: set[tuple[str, str]] = set()
    units: list[_ResolvedUnit] = []
    for device_id in device_ids:
        device = dev_reg.async_get(device_id)
        unit = _unit_for_device(device, coordinators)
        if unit is None:
            label = (
                device_id if device is None else (device.name_by_user or device.name or device_id)
            )
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_unit_device",
                translation_placeholders={"device": label},
            )
        identity = (unit.coordinator.entry_id, unit.room.key)
        if identity not in seen:
            seen.add(identity)
            units.append(unit)
    return units


def _validate_airflow_range(
    unit: _ResolvedUnit,
    value: int,
    *,
    minimum: int,
) -> None:
    maximum = profile_max_airflow(unit.room.profile)
    if not minimum <= value <= maximum:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="airflow_out_of_range",
            translation_placeholders={
                "unit": unit.display_name,
                "minimum": str(minimum),
                "maximum": str(maximum),
                "value": str(value),
            },
        )


def _distribute_airflow(total: int, capacities: list[int]) -> list[int]:
    """Split ``total`` across units so their integer sum equals ``total``.

    Any remainder m³/h is assigned to higher-capacity units first (preserving
    input order on ties) so mixed M-WRG-S / M-WRG-II groups do not depend on
    selection order.
    """

    count = len(capacities)
    base, remainder = divmod(total, count)
    flows = [base] * count
    order = sorted(range(count), key=lambda index: (-capacities[index], index))
    for index in order[:remainder]:
        flows[index] += 1
    return flows


async def _async_apply_airflow_writes(writes: list[tuple[_ResolvedUnit, int, int]]) -> None:
    """Apply sequential airflow writes and report earlier updates on partial failure."""

    updated: list[str] = []
    for unit, supply_airflow, extract_airflow in writes:
        try:
            await unit.coordinator.async_set_airflow(unit.room.key, supply_airflow, extract_airflow)
        except HomeAssistantError as err:
            if updated:
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="partial_write_failed",
                    translation_placeholders={
                        "unit": unit.display_name,
                        "updated_units": ", ".join(updated),
                    },
                ) from err
            raise
        updated.append(unit.display_name)


async def _async_handle_set_airflow(hass: HomeAssistant, call: ServiceCall) -> None:
    units = _resolve_target_units(hass, call)
    supply_airflow: int = call.data[ATTR_SUPPLY_AIRFLOW]
    extract_airflow: int = call.data[ATTR_EXTRACT_AIRFLOW]

    for unit in units:
        _validate_airflow_range(unit, supply_airflow, minimum=0)
        _validate_airflow_range(unit, extract_airflow, minimum=0)

    await _async_apply_airflow_writes([(unit, supply_airflow, extract_airflow) for unit in units])


async def _async_handle_set_cross_ventilation(hass: HomeAssistant, call: ServiceCall) -> None:
    supply_units = _resolve_device_list(hass, call.data[ATTR_SUPPLY_DEVICES])
    extract_units = _resolve_device_list(hass, call.data[ATTR_EXTRACT_DEVICES])
    airflow: int = call.data[ATTR_AIRFLOW]
    balance_airflow: bool = call.data[ATTR_BALANCE_AIRFLOW]

    supply_identities = {(u.coordinator.entry_id, u.room.key) for u in supply_units}
    for unit in extract_units:
        if (unit.coordinator.entry_id, unit.room.key) in supply_identities:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="overlapping_cross_ventilation_units",
                translation_placeholders={"unit": unit.display_name},
            )

    for unit in (*supply_units, *extract_units):
        if airflow < 1:
            _validate_airflow_range(unit, airflow, minimum=1)
        state = unit.coordinator.safe_data.get(unit.room.key, EMPTY_ROOM_STATE)
        if (
            unit.coordinator.read_group_available(unit.room.key, "status")
            and state.frost_protection_active is True
        ):
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="cross_ventilation_frost_protection",
                translation_placeholders={"unit": unit.display_name},
            )

    if balance_airflow:
        total_flow = max(len(supply_units), len(extract_units)) * airflow
        supply_flows = _distribute_airflow(
            total_flow, [profile_max_airflow(unit.room.profile) for unit in supply_units]
        )
        extract_flows = _distribute_airflow(
            total_flow, [profile_max_airflow(unit.room.profile) for unit in extract_units]
        )
    else:
        supply_flows = [airflow] * len(supply_units)
        extract_flows = [airflow] * len(extract_units)

    for unit, flow in (
        *zip(supply_units, supply_flows, strict=True),
        *zip(extract_units, extract_flows, strict=True),
    ):
        _validate_airflow_range(unit, flow, minimum=1)

    await _async_apply_airflow_writes(
        [
            *((unit, flow, 0) for unit, flow in zip(supply_units, supply_flows, strict=True)),
            *((unit, 0, flow) for unit, flow in zip(extract_units, extract_flows, strict=True)),
        ]
    )


def _handle_export_dashboard_config(hass: HomeAssistant, call: ServiceCall) -> ServiceResponse:
    """Export the generated Lovelace dashboard (or one view) as editable YAML or JSON."""

    export_format: str = call.data[ATTR_FORMAT]
    language_arg = call.data.get(ATTR_LANGUAGE)
    resolved_lang = normalize_language(
        language_arg if isinstance(language_arg, str) else hass.config.language
    )
    view_arg = call.data.get(ATTR_VIEW)
    unit_raw = call.data.get(ATTR_UNIT)
    unit = unit_raw.strip() if isinstance(unit_raw, str) and unit_raw.strip() else None

    if isinstance(view_arg, str):
        resolved_room_key: str | None = None
        if view_arg == "room":
            coordinator = resolve_loaded_coordinator(hass)
            if coordinator is None:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="no_valid_units",
                )
            room = resolve_room(hass, coordinator, unit=unit)
            if room is None:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="no_valid_units",
                )
            resolved_room_key = room.key
        config = build_view_config(
            hass, view=view_arg, unit=resolved_room_key or unit, language=resolved_lang
        )
        slug_raw = (
            f"room-{resolved_room_key}" if view_arg == "room" and resolved_room_key else view_arg
        )
        safe_slug = slugify(slug_raw, separator="-")
        stem = f"meltem-ventilation-{safe_slug or 'view'}"
    else:
        config = build_dashboard_config(hass, language=resolved_lang)
        stem = "meltem-ventilation-dashboard"

    if export_format == "json":
        content = json.dumps(config, indent=2, ensure_ascii=False)
        ext = "json"
    else:
        content = dump_yaml(config)
        ext = "yaml"

    return {
        "format": export_format,
        "language": resolved_lang,
        "filename": f"{stem}.{ext}",
        "config": config,
        "content": content,
    }


@callback
def async_register_services(hass: HomeAssistant) -> None:
    """Register integration-level service actions once."""

    async def handle_set_airflow(call: ServiceCall) -> None:
        await _async_handle_set_airflow(hass, call)

    async def handle_set_cross_ventilation(call: ServiceCall) -> None:
        await _async_handle_set_cross_ventilation(hass, call)

    async def handle_export_dashboard_config(call: ServiceCall) -> ServiceResponse:
        return _handle_export_dashboard_config(hass, call)

    if not hass.services.has_service(DOMAIN, SERVICE_SET_AIRFLOW):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            handle_set_airflow,
            schema=SET_AIRFLOW_SCHEMA,
        )
    if not hass.services.has_service(DOMAIN, SERVICE_SET_CROSS_VENTILATION):
        hass.services.async_register(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            handle_set_cross_ventilation,
            schema=SET_CROSS_VENTILATION_SCHEMA,
        )
    if not hass.services.has_service(DOMAIN, SERVICE_EXPORT_DASHBOARD_CONFIG):
        hass.services.async_register(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            handle_export_dashboard_config,
            schema=EXPORT_DASHBOARD_CONFIG_SCHEMA,
            supports_response=SupportsResponse.ONLY,
        )
