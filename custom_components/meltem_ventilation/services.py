"""Service actions for the Meltem Modbus integration."""

from __future__ import annotations

import json
import logging
from collections.abc import Callable, Coroutine, Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

import probatio as vol
from homeassistant.const import ENTITY_MATCH_ALL, Platform
from homeassistant.core import (
    Context,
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
from homeassistant.helpers.target import (
    TargetSelection,
    async_extract_excluded_entity_ids,
    async_extract_referenced_entity_ids,
)
from homeassistant.helpers.typing import VolDictType
from homeassistant.util.json import JsonValueType
from homeassistant.util.yaml import dump as dump_yaml

from .coercion import CONTROL_CHAR_RE, is_finite_number, is_strict_int, opt_str
from .const import DOMAIN, SCHEDULE_MAX_SLOTS, profile_max_airflow
from .coordinator import MeltemDataUpdateCoordinator
from .device_settings import DeviceSettingGroup, device_settings_for_profile
from .diagnostics import connection_secrets, redact_error
from .entity import async_require_admin_user
from .frontend.const import (
    CLIMATE_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    DEVICE_CONFIG_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    OVERVIEW_VIEW_PATH,
    SETTINGS_VIEW_PATH,
)
from .frontend.dashboard import build_dashboard_config, build_view_config
from .frontend.widgets import resolve_loaded_coordinator, resolve_room, room_view_path
from .i18n import available_locales, normalize_language
from .identifiers import gateway_identifier, room_identifier
from .models import EMPTY_ROOM_STATE, RoomConfig, ScheduleSwitchPoint
from .schedule import SCHEDULE_MODE_PROFILES
from .units import device_display_name, loaded_coordinator

__all__ = [
    "ATTR_AIRFLOW",
    "ATTR_BALANCE_AIRFLOW",
    "ATTR_DAYS",
    "ATTR_ENTRY_ID",
    "ATTR_EXPECTED_DAY",
    "ATTR_EXPECTED_HOUR",
    "ATTR_EXPECTED_MINUTE",
    "ATTR_EXTRACT_AIRFLOW",
    "ATTR_EXTRACT_DEVICES",
    "ATTR_FORMAT",
    "ATTR_GROUPS",
    "ATTR_HOUR",
    "ATTR_INCLUDE_SCHEDULE",
    "ATTR_LANGUAGE",
    "ATTR_MINUTE",
    "ATTR_MODE",
    "ATTR_REFRESH",
    "ATTR_SLOT",
    "ATTR_SOURCE_UNIT",
    "ATTR_SUPPLY_AIRFLOW",
    "ATTR_SUPPLY_DEVICES",
    "ATTR_TARGET_UNITS",
    "ATTR_UNIT",
    "ATTR_VIEW",
    "SERVICE_ACKNOWLEDGE_FILTER_CHECK",
    "SERVICE_CANCEL_SELF_TEST",
    "SERVICE_CLEAR_SCHEDULE",
    "SERVICE_COPY_DEVICE_SETTINGS",
    "SERVICE_COPY_SCHEDULE",
    "SERVICE_DELETE_SCHEDULE_POINT",
    "SERVICE_EXPORT_DASHBOARD_CONFIG",
    "SERVICE_GET_SCHEDULE",
    "SERVICE_REBOOT_GATEWAY",
    "SERVICE_RUN_SELF_TEST",
    "SERVICE_SET_AIRFLOW",
    "SERVICE_SET_CROSS_VENTILATION",
    "SERVICE_SET_SCHEDULE_POINT",
    "SERVICE_SYNC_DEVICE_SETTINGS",
    "SERVICE_SYNC_GATEWAY_TIME_SETTINGS",
    "async_register_services",
]

SERVICE_SET_AIRFLOW: Final = "set_airflow"
SERVICE_SET_CROSS_VENTILATION: Final = "set_cross_ventilation"
SERVICE_EXPORT_DASHBOARD_CONFIG: Final = "export_dashboard_config"
SERVICE_RUN_SELF_TEST: Final = "run_self_test"
SERVICE_CANCEL_SELF_TEST: Final = "cancel_self_test"
SERVICE_ACKNOWLEDGE_FILTER_CHECK: Final = "acknowledge_filter_check"
SERVICE_SYNC_DEVICE_SETTINGS: Final = "sync_device_settings"
SERVICE_COPY_DEVICE_SETTINGS: Final = "copy_device_settings"
SERVICE_GET_SCHEDULE: Final = "get_schedule"
SERVICE_SET_SCHEDULE_POINT: Final = "set_schedule_point"
SERVICE_DELETE_SCHEDULE_POINT: Final = "delete_schedule_point"
SERVICE_CLEAR_SCHEDULE: Final = "clear_schedule"
SERVICE_COPY_SCHEDULE: Final = "copy_schedule"
SERVICE_REBOOT_GATEWAY: Final = "reboot_gateway"
SERVICE_SYNC_GATEWAY_TIME_SETTINGS: Final = "sync_gateway_time_settings"

ATTR_ENTRY_ID: Final = "entry_id"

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
ATTR_INCLUDE_SCHEDULE: Final = "include_schedule"
ATTR_SOURCE_UNIT: Final = "source_unit"
ATTR_TARGET_UNITS: Final = "target_units"
ATTR_GROUPS: Final = "groups"
ATTR_REFRESH: Final = "refresh"
ATTR_DAYS: Final = "days"
ATTR_HOUR: Final = "hour"
ATTR_MINUTE: Final = "minute"
ATTR_MODE: Final = "mode"
ATTR_SLOT: Final = "slot"
ATTR_EXPECTED_DAY: Final = "expected_day"
ATTR_EXPECTED_HOUR: Final = "expected_hour"
ATTR_EXPECTED_MINUTE: Final = "expected_minute"

_DEVICE_SETTING_GROUPS: Final[tuple[DeviceSettingGroup, ...]] = (
    "intensive",
    "keypad",
    "cross_air",
    "standby",
    "interval",
    "temperature",
    "night",
    "two_sensor",
)
_SCHEDULE_MODES: Final[tuple[str, ...]] = tuple(SCHEDULE_MODE_PROFILES)

_EXPORT_FORMATS: Final = ("yaml", "json")
_EXPORT_LANGUAGES: Final = available_locales()
_EXPORT_VIEWS: Final = (
    OVERVIEW_VIEW_PATH,
    CROSS_VENTILATION_VIEW_PATH,
    CLIMATE_VIEW_PATH,
    MAINTENANCE_VIEW_PATH,
    SETTINGS_VIEW_PATH,
    DEVICE_CONFIG_VIEW_PATH,
    "room",
)
_MAX_CROSS_VENTILATION_DEVICES: Final = 128
_MAX_IDENTIFIER_LENGTH: Final = 256
_LOGGER = logging.getLogger(__name__)


def _bounded_text(max_length: int) -> Callable[[Any], str]:
    def _validate(value: Any) -> str:
        text = cv.string(value)
        if len(text) > max_length:
            raise vol.Invalid(f"Value exceeds maximum length of {max_length} characters")
        if CONTROL_CHAR_RE.search(text):
            raise vol.Invalid("Value must not contain control characters")
        return text

    return _validate


_bounded_service_string = _bounded_text(_MAX_IDENTIFIER_LENGTH)


def _coerce_int(value: Any) -> int:
    if is_strict_int(value):
        return value
    if isinstance(value, (float, str)):
        try:
            numeric = float(value)
        except ValueError as err:
            raise vol.Invalid("Expected an integer airflow value") from err
        if is_finite_number(numeric) and numeric.is_integer():
            return int(numeric)
    raise vol.Invalid("Expected an integer airflow value")


_SET_AIRFLOW_FIELDS: VolDictType = {
    **cv.TARGET_SERVICE_FIELDS,
    vol.Required(ATTR_SUPPLY_AIRFLOW): _coerce_int,
    vol.Required(ATTR_EXTRACT_AIRFLOW): _coerce_int,
}
_SET_AIRFLOW_SCHEMA: Final = vol.Schema(_SET_AIRFLOW_FIELDS)

_SET_CROSS_VENTILATION_FIELDS: VolDictType = {
    vol.Required(ATTR_SUPPLY_DEVICES): vol.All(
        cv.ensure_list,
        vol.Length(max=_MAX_CROSS_VENTILATION_DEVICES),
        [_bounded_service_string],
    ),
    vol.Required(ATTR_EXTRACT_DEVICES): vol.All(
        cv.ensure_list,
        vol.Length(max=_MAX_CROSS_VENTILATION_DEVICES),
        [_bounded_service_string],
    ),
    vol.Required(ATTR_AIRFLOW): _coerce_int,
    vol.Optional(ATTR_BALANCE_AIRFLOW, default=True): cv.boolean,
}
_SET_CROSS_VENTILATION_SCHEMA: Final = vol.Schema(_SET_CROSS_VENTILATION_FIELDS)

_EXPORT_DASHBOARD_CONFIG_FIELDS: VolDictType = {
    vol.Optional(ATTR_FORMAT, default="yaml"): vol.In(_EXPORT_FORMATS),
    vol.Optional(ATTR_LANGUAGE): vol.In(_EXPORT_LANGUAGES),
    vol.Optional(ATTR_VIEW): vol.In(_EXPORT_VIEWS),
    vol.Optional(ATTR_UNIT): _bounded_service_string,
    vol.Optional(ATTR_ENTRY_ID): _bounded_service_string,
}
_EXPORT_DASHBOARD_CONFIG_SCHEMA: Final = vol.Schema(_EXPORT_DASHBOARD_CONFIG_FIELDS)

_RUN_SELF_TEST_FIELDS: VolDictType = {
    vol.Optional(ATTR_UNIT): _bounded_service_string,
    vol.Optional(ATTR_ENTRY_ID): _bounded_service_string,
}
_RUN_SELF_TEST_SCHEMA: Final = vol.Schema(_RUN_SELF_TEST_FIELDS)


def _coerce_weekday(value: Any) -> int:
    day = _coerce_int(value)
    if not 0 <= day <= 6:
        raise vol.Invalid("Expected a weekday index between 0 and 6")
    return day


_ACKNOWLEDGE_FILTER_CHECK_FIELDS: VolDictType = {
    vol.Required(ATTR_UNIT): _bounded_service_string,
}
_ACKNOWLEDGE_FILTER_CHECK_SCHEMA: Final = vol.Schema(_ACKNOWLEDGE_FILTER_CHECK_FIELDS)

_SYNC_DEVICE_SETTINGS_FIELDS: VolDictType = {
    vol.Optional(ATTR_UNIT): _bounded_service_string,
    vol.Optional(ATTR_INCLUDE_SCHEDULE, default=True): cv.boolean,
    vol.Optional(ATTR_ENTRY_ID): _bounded_service_string,
}
_SYNC_DEVICE_SETTINGS_SCHEMA: Final = vol.Schema(_SYNC_DEVICE_SETTINGS_FIELDS)

_COPY_DEVICE_SETTINGS_FIELDS: VolDictType = {
    vol.Required(ATTR_SOURCE_UNIT): _bounded_service_string,
    vol.Required(ATTR_TARGET_UNITS): vol.All(
        cv.ensure_list,
        vol.Length(max=_MAX_CROSS_VENTILATION_DEVICES),
        [_bounded_service_string],
    ),
    vol.Optional(ATTR_GROUPS): vol.All(
        cv.ensure_list,
        vol.Length(min=1, max=len(_DEVICE_SETTING_GROUPS)),
        [vol.In(_DEVICE_SETTING_GROUPS)],
    ),
    vol.Optional(ATTR_ENTRY_ID): _bounded_service_string,
}
_COPY_DEVICE_SETTINGS_SCHEMA: Final = vol.Schema(_COPY_DEVICE_SETTINGS_FIELDS)

_GET_SCHEDULE_FIELDS: VolDictType = {
    vol.Required(ATTR_UNIT): _bounded_service_string,
    vol.Optional(ATTR_REFRESH, default=False): cv.boolean,
}
_GET_SCHEDULE_SCHEMA: Final = vol.Schema(_GET_SCHEDULE_FIELDS)

_SET_SCHEDULE_POINT_FIELDS: VolDictType = {
    vol.Required(ATTR_UNIT): _bounded_service_string,
    vol.Required(ATTR_DAYS): vol.All(
        cv.ensure_list,
        vol.Length(min=1, max=7),
        [_coerce_weekday],
    ),
    vol.Required(ATTR_HOUR): vol.All(_coerce_int, vol.Range(min=0, max=23)),
    vol.Required(ATTR_MINUTE): vol.All(_coerce_int, vol.Range(min=0, max=59)),
    vol.Required(ATTR_MODE): vol.In(_SCHEDULE_MODES),
    vol.Optional(ATTR_SUPPLY_AIRFLOW): vol.All(_coerce_int, vol.Range(min=0, max=100)),
    vol.Optional(ATTR_EXTRACT_AIRFLOW): vol.All(_coerce_int, vol.Range(min=0, max=100)),
    vol.Optional(ATTR_SLOT): vol.All(_coerce_int, vol.Range(min=0, max=SCHEDULE_MAX_SLOTS - 1)),
    vol.Optional(ATTR_EXPECTED_DAY): _coerce_weekday,
    vol.Optional(ATTR_EXPECTED_HOUR): vol.All(_coerce_int, vol.Range(min=0, max=23)),
    vol.Optional(ATTR_EXPECTED_MINUTE): vol.All(_coerce_int, vol.Range(min=0, max=59)),
}
_SET_SCHEDULE_POINT_SCHEMA: Final = vol.Schema(_SET_SCHEDULE_POINT_FIELDS)

_DELETE_SCHEDULE_POINT_FIELDS: VolDictType = {
    vol.Required(ATTR_UNIT): _bounded_service_string,
    vol.Required(ATTR_SLOT): vol.All(_coerce_int, vol.Range(min=0, max=SCHEDULE_MAX_SLOTS - 1)),
    vol.Optional(ATTR_EXPECTED_DAY): _coerce_weekday,
    vol.Optional(ATTR_EXPECTED_HOUR): vol.All(_coerce_int, vol.Range(min=0, max=23)),
    vol.Optional(ATTR_EXPECTED_MINUTE): vol.All(_coerce_int, vol.Range(min=0, max=59)),
}
_DELETE_SCHEDULE_POINT_SCHEMA: Final = vol.Schema(_DELETE_SCHEDULE_POINT_FIELDS)

_CLEAR_SCHEDULE_FIELDS: VolDictType = {
    vol.Required(ATTR_UNIT): _bounded_service_string,
}
_CLEAR_SCHEDULE_SCHEMA: Final = vol.Schema(_CLEAR_SCHEDULE_FIELDS)

_COPY_SCHEDULE_FIELDS: VolDictType = {
    vol.Required(ATTR_SOURCE_UNIT): _bounded_service_string,
    vol.Required(ATTR_TARGET_UNITS): vol.All(
        cv.ensure_list,
        vol.Length(max=_MAX_CROSS_VENTILATION_DEVICES),
        [_bounded_service_string],
    ),
    vol.Optional(ATTR_ENTRY_ID): _bounded_service_string,
}
_COPY_SCHEDULE_SCHEMA: Final = vol.Schema(_COPY_SCHEDULE_FIELDS)

_GATEWAY_ENTRY_FIELDS: VolDictType = {
    vol.Optional(ATTR_ENTRY_ID): _bounded_service_string,
}
_CANCEL_SELF_TEST_SCHEMA: Final = vol.Schema(_GATEWAY_ENTRY_FIELDS)
_REBOOT_GATEWAY_SCHEMA: Final = vol.Schema(_GATEWAY_ENTRY_FIELDS)
_SYNC_GATEWAY_TIME_SETTINGS_SCHEMA: Final = vol.Schema(_GATEWAY_ENTRY_FIELDS)


@dataclass(slots=True, frozen=True)
class _ResolvedUnit:
    coordinator: MeltemDataUpdateCoordinator
    room: RoomConfig
    display_name: str

    @property
    def identity(self) -> tuple[str, str]:
        return (self.coordinator.entry_id, self.room.key)

    @classmethod
    def from_room(
        cls,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
    ) -> _ResolvedUnit:
        return cls(
            coordinator=coordinator,
            room=room,
            display_name=coordinator.unit_display_name(room),
        )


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
            return _ResolvedUnit.from_room(coordinator, room)
    return None


def _unit_for_device(
    device: dr.DeviceEntry | dr.ChildDeviceEntry | None,
    coordinators: dict[str, MeltemDataUpdateCoordinator],
) -> _ResolvedUnit | None:
    coordinator = _coordinator_for_device(device, coordinators)
    if device is None or coordinator is None:
        return None
    return _unit_for_coordinator_device(device, coordinator)


def _meltem_fan_device_id(ent_reg: er.EntityRegistry, entity_id: str) -> str | None:
    """Return the owning device ID when ``entity_id`` is a Meltem fan entity."""

    entry = ent_reg.async_get(entity_id)
    if (
        entry is not None
        and entry.platform == DOMAIN
        and entry.domain == Platform.FAN
        and entry.device_id is not None
    ):
        return entry.device_id
    return None


def _resolve_exclusions(
    hass: HomeAssistant,
    selection: TargetSelection,
    dev_reg: dr.DeviceRegistry,
    coordinators: dict[str, MeltemDataUpdateCoordinator],
) -> tuple[set[str], set[str]]:
    """Return ``(excluded_device_ids, excluded_gateway_entry_ids)`` for an exclude block."""

    if selection.exclude is None:
        return set(), set()

    excluded = async_extract_referenced_entity_ids(
        hass, selection.exclude, primary_entities_only=False
    )
    excluded_devices = set(excluded.referenced_devices)
    ent_reg = er.async_get(hass)
    for entity_id in async_extract_excluded_entity_ids(hass, selection):
        if (device_id := _meltem_fan_device_id(ent_reg, entity_id)) is not None:
            excluded_devices.add(device_id)

    excluded_gateways: set[str] = set()
    for device_id in selection.exclude.device_ids:
        device = dev_reg.async_get(device_id)
        coordinator = _coordinator_for_device(device, coordinators)
        if (
            device is not None
            and coordinator is not None
            and gateway_identifier(coordinator.entry_id) in device.identifiers
        ):
            excluded_gateways.add(coordinator.entry_id)

    return excluded_devices, excluded_gateways


def _collect_target_device_ids(
    hass: HomeAssistant,
    selection: TargetSelection,
    excluded_devices: set[str],
) -> set[str]:
    selected = async_extract_referenced_entity_ids(hass, selection)
    ent_reg = er.async_get(hass)
    device_ids = selected.referenced_devices - excluded_devices
    for entity_id in selected.referenced | selected.indirectly_referenced:
        device_id = _meltem_fan_device_id(ent_reg, entity_id)
        if device_id is not None and device_id not in excluded_devices:
            device_ids.add(device_id)
    return device_ids


def _add_gateway_rooms(
    dev_reg: dr.DeviceRegistry,
    coordinator: MeltemDataUpdateCoordinator,
    excluded_devices: set[str],
    resolved: dict[tuple[str, str], _ResolvedUnit],
) -> None:
    for room in coordinator.rooms:
        unit_dev = dev_reg.async_get_device_by_identifier(
            room_identifier(room.key), coordinator.entry_id
        )
        if unit_dev is not None and unit_dev.id in excluded_devices:
            continue
        unit = _ResolvedUnit.from_room(coordinator, room)
        resolved[unit.identity] = unit


def _resolve_target_units(hass: HomeAssistant, call: ServiceCall) -> list[_ResolvedUnit]:
    selection = TargetSelection(call.data)
    if not selection.has_any_target:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )

    dev_reg = dr.async_get(hass)
    coordinators = _loaded_coordinators(hass)
    excluded_devices, excluded_gateways = _resolve_exclusions(
        hass, selection, dev_reg, coordinators
    )
    resolved: dict[tuple[str, str], _ResolvedUnit] = {}
    if ENTITY_MATCH_ALL in selection.entity_ids:
        for coord in coordinators.values():
            if coord.entry_id not in excluded_gateways:
                _add_gateway_rooms(dev_reg, coord, excluded_devices, resolved)
    else:
        for device_id in _collect_target_device_ids(hass, selection, excluded_devices):
            device = dev_reg.async_get(device_id)
            coordinator = _coordinator_for_device(device, coordinators)
            if device is None or coordinator is None or coordinator.entry_id in excluded_gateways:
                continue
            if (
                device_id in selection.device_ids
                and gateway_identifier(coordinator.entry_id) in device.identifiers
            ):
                _add_gateway_rooms(dev_reg, coordinator, excluded_devices, resolved)
            elif (unit := _unit_for_coordinator_device(device, coordinator)) is not None:
                resolved[unit.identity] = unit

    if not resolved:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )
    return sorted(resolved.values(), key=lambda item: (item.coordinator.entry_id, item.room.slave))


def _resolve_device_list(
    dev_reg: dr.DeviceRegistry,
    coordinators: dict[str, MeltemDataUpdateCoordinator],
    device_ids: list[str],
) -> list[_ResolvedUnit]:
    if not device_ids:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )

    seen: set[tuple[str, str]] = set()
    units: list[_ResolvedUnit] = []
    for device_id in device_ids:
        device = dev_reg.async_get(device_id)
        unit = _unit_for_device(device, coordinators)
        if unit is None:
            label = device_display_name(device, device_id)
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_unit_device",
                translation_placeholders={"device": label},
            )
        if unit.identity not in seen:
            seen.add(unit.identity)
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


def _ensure_frost_protection_allows_split(unit: _ResolvedUnit) -> None:
    """Reject unbalanced airflow writes while frost protection is active.

    Fail-safe: if the last known frost-protection reading is ``True`` (even if
    the status group later became stale), block split writes until a fresh
    status read confirms frost protection has cleared.
    """

    state = unit.coordinator.safe_data.get(unit.room.key, EMPTY_ROOM_STATE)
    if state.frost_protection_active is True:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="cross_ventilation_frost_protection",
            translation_placeholders={"unit": unit.display_name},
        )


def _ensure_unit_online(unit: _ResolvedUnit) -> None:
    """Reject cross-ventilation before any write when a participating unit is offline."""

    if not unit.coordinator.last_update_success or not unit.coordinator.room_available(
        unit.room.key
    ):
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_unit_device",
            translation_placeholders={"device": unit.display_name},
        )


def _snapshot_previous_airflow(unit: _ResolvedUnit) -> tuple[int, int]:
    """Capture a unit's pre-cross-ventilation airflow for best-effort rollback."""

    supply, extract = unit.coordinator.effective_levels(unit.room.key)
    state = unit.coordinator.safe_data.get(unit.room.key, EMPTY_ROOM_STATE)
    resolved_supply = supply if supply is not None else state.supply_air_flow
    resolved_extract = extract if extract is not None else state.extract_air_flow
    if resolved_supply is not None and resolved_extract is not None:
        return (resolved_supply, resolved_extract)
    return (0, 0)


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


async def _async_apply_cross_ventilation_writes(
    writes: list[tuple[_ResolvedUnit, int, int]],
) -> None:
    """Apply cross-ventilation writes with best-effort rollback on partial failure."""

    applied: list[tuple[_ResolvedUnit, tuple[int, int]]] = []
    for unit, supply_airflow, extract_airflow in writes:
        previous = _snapshot_previous_airflow(unit)
        try:
            await unit.coordinator.async_set_airflow(unit.room.key, supply_airflow, extract_airflow)
        except HomeAssistantError as err:
            if not applied:
                raise
            unreverted: list[str] = []
            for prev_unit, (prev_supply, prev_extract) in reversed(applied):
                try:
                    await prev_unit.coordinator.async_set_airflow(
                        prev_unit.room.key, prev_supply, prev_extract
                    )
                except HomeAssistantError as rollback_err:
                    _LOGGER.warning(
                        "Failed to roll back cross-ventilation write on %s: %s",
                        prev_unit.display_name,
                        rollback_err,
                    )
                    unreverted.append(prev_unit.display_name)
            if unreverted:
                unreverted.reverse()
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="partial_write_failed",
                    translation_placeholders={
                        "unit": unit.display_name,
                        "updated_units": ", ".join(unreverted),
                    },
                ) from err
            raise
        applied.append((unit, previous))


async def _async_handle_set_airflow(hass: HomeAssistant, call: ServiceCall) -> None:
    units = _resolve_target_units(hass, call)
    supply_airflow: int = call.data[ATTR_SUPPLY_AIRFLOW]
    extract_airflow: int = call.data[ATTR_EXTRACT_AIRFLOW]
    is_split = supply_airflow != extract_airflow

    for unit in units:
        _validate_airflow_range(unit, supply_airflow, minimum=0)
        _validate_airflow_range(unit, extract_airflow, minimum=0)
        if is_split:
            _ensure_frost_protection_allows_split(unit)

    await _async_apply_airflow_writes([(unit, supply_airflow, extract_airflow) for unit in units])


async def _async_handle_set_cross_ventilation(hass: HomeAssistant, call: ServiceCall) -> None:
    dev_reg = dr.async_get(hass)
    coordinators = _loaded_coordinators(hass)
    supply_units = _resolve_device_list(dev_reg, coordinators, call.data[ATTR_SUPPLY_DEVICES])
    extract_units = _resolve_device_list(dev_reg, coordinators, call.data[ATTR_EXTRACT_DEVICES])
    airflow: int = call.data[ATTR_AIRFLOW]
    balance_airflow: bool = call.data[ATTR_BALANCE_AIRFLOW]

    supply_identities = {unit.identity for unit in supply_units}
    for unit in extract_units:
        if unit.identity in supply_identities:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="overlapping_cross_ventilation_units",
                translation_placeholders={"unit": unit.display_name},
            )

    if airflow < 1:
        _validate_airflow_range(supply_units[0], airflow, minimum=1)

    for unit in (*supply_units, *extract_units):
        _ensure_unit_online(unit)
        _ensure_frost_protection_allows_split(unit)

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

    await _async_apply_cross_ventilation_writes(
        [
            *((unit, flow, 0) for unit, flow in zip(supply_units, supply_flows, strict=True)),
            *((unit, 0, flow) for unit, flow in zip(extract_units, extract_flows, strict=True)),
        ]
    )


async def _async_require_admin_user(hass: HomeAssistant, context: Context) -> None:
    """Require an admin user when an authenticated user invokes an admin-only service."""

    await async_require_admin_user(hass, context)


def _resolve_optional_entry_coordinator(
    hass: HomeAssistant, call: ServiceCall
) -> MeltemDataUpdateCoordinator | None:
    """Resolve an explicit ``entry_id`` when provided, or return ``None`` if omitted."""

    if ATTR_ENTRY_ID not in call.data:
        return None
    entry_id = opt_str(call.data[ATTR_ENTRY_ID])
    coordinator = _loaded_coordinators(hass).get(entry_id) if entry_id is not None else None
    if coordinator is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="gateway_not_loaded",
        )
    return coordinator


def _resolve_entry_id_for_export(
    hass: HomeAssistant,
    scoped: MeltemDataUpdateCoordinator | None,
) -> str | None:
    """Return the single target entry_id for a whole-dashboard or non-room view export."""

    if scoped is not None:
        return scoped.entry_id
    loaded = _loaded_coordinators(hass)
    if len(loaded) > 1:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="gateway_entry_id_required",
        )
    return next(iter(loaded)) if loaded else None


def _resolve_room_or_raise(
    hass: HomeAssistant,
    coordinator: MeltemDataUpdateCoordinator,
    unit: str,
) -> RoomConfig:
    room = resolve_room(hass, coordinator, unit=unit)
    if room is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_unit_device",
            translation_placeholders={"device": unit},
        )
    return room


def _resolve_single_loaded_coordinator(hass: HomeAssistant) -> MeltemDataUpdateCoordinator:
    loaded = _loaded_coordinators(hass)
    if not loaded:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )
    if len(loaded) > 1:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="gateway_entry_id_required",
        )
    return next(iter(loaded.values()))


async def _async_handle_export_dashboard_config(
    hass: HomeAssistant, call: ServiceCall
) -> ServiceResponse:
    """Export the generated Lovelace dashboard (or one view) as editable YAML or JSON."""

    await _async_require_admin_user(hass, call.context)
    export_format: str = call.data[ATTR_FORMAT]
    language_arg: str | None = call.data.get(ATTR_LANGUAGE)
    resolved_lang = normalize_language(language_arg or hass.config.language)
    view_arg = call.data.get(ATTR_VIEW)
    unit = opt_str(call.data.get(ATTR_UNIT))
    scoped = _resolve_optional_entry_coordinator(hass, call)

    if isinstance(view_arg, str):
        resolved_room_key: str | None = None
        slug = view_arg
        if view_arg == "room":
            coordinator = (
                scoped if scoped is not None else resolve_loaded_coordinator(hass, unit=unit)
            )
            room = resolve_room(hass, coordinator, unit=unit) if coordinator is not None else None
            if coordinator is None or room is None:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="no_valid_units",
                )
            resolved_room_key = room.key
            resolved_entry_id: str | None = coordinator.entry_id
            slug = room_view_path(room.key, rooms=coordinator.rooms, slave=room.slave)
        else:
            resolved_entry_id = _resolve_entry_id_for_export(hass, scoped)
        config = build_view_config(
            hass,
            view=view_arg,
            unit=resolved_room_key or unit,
            entry_id=resolved_entry_id,
            language=resolved_lang,
        )
        stem = f"meltem-ventilation-{slug}"
    else:
        resolved_entry_id = _resolve_entry_id_for_export(hass, scoped)
        config = build_dashboard_config(hass, entry_id=resolved_entry_id, language=resolved_lang)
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


async def _async_handle_run_self_test(hass: HomeAssistant, call: ServiceCall) -> ServiceResponse:
    """Run a sequential airflow self-test on one or all configured Meltem units."""

    await _async_require_admin_user(hass, call.context)
    scoped = _resolve_optional_entry_coordinator(hass, call)
    unit = opt_str(call.data.get(ATTR_UNIT))

    if scoped is not None:
        coordinator = scoped
        room_keys: list[str] | None = (
            [_resolve_room_or_raise(hass, coordinator, unit).key] if unit is not None else None
        )
    elif unit is not None:
        coordinator_opt = resolve_loaded_coordinator(hass, unit=unit)
        if coordinator_opt is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="no_valid_units",
            )
        coordinator = coordinator_opt
        room_keys = [_resolve_room_or_raise(hass, coordinator, unit).key]
    else:
        coordinator = _resolve_single_loaded_coordinator(hass)
        room_keys = None

    snapshot = await coordinator.self_test.async_run(room_keys)
    entry = hass.config_entries.async_get_entry(coordinator.entry_id)
    secrets = connection_secrets(entry.data) if entry is not None else ()
    return coordinator.self_test.serialize_for_service(
        snapshot,
        redact_error=lambda message: redact_error(message, secrets),
    )


async def _async_handle_cancel_self_test(hass: HomeAssistant, call: ServiceCall) -> ServiceResponse:
    """Request cooperative cancellation of an active unit self-test on a gateway."""

    await _async_require_admin_user(hass, call.context)
    coordinator = _resolve_gateway_coordinator(hass, call)
    cancelled = coordinator.self_test.cancel()
    return {
        "entry_id": coordinator.entry_id,
        "cancelled": cancelled,
        "status": coordinator.self_test.snapshot().status,
    }


def _resolve_single_unit(
    hass: HomeAssistant,
    raw_unit: str,
    *,
    preferred_entry_id: str | None = None,
) -> tuple[MeltemDataUpdateCoordinator, RoomConfig]:
    """Resolve one unit reference (device ID, room key, or name) across loaded entries."""

    unit = opt_str(raw_unit)
    if unit is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )
    if preferred_entry_id is not None:
        preferred_coord = resolve_loaded_coordinator(hass, entry_id=preferred_entry_id)
        if (
            preferred_coord is not None
            and (preferred_room := resolve_room(hass, preferred_coord, unit=unit)) is not None
        ):
            return preferred_coord, preferred_room
    coordinator = resolve_loaded_coordinator(hass, unit=unit)
    if coordinator is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )
    room = resolve_room(hass, coordinator, unit=unit)
    if room is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_unit_device",
            translation_placeholders={"device": unit},
        )
    return coordinator, room


def _resolve_unit_list(
    hass: HomeAssistant,
    raw_units: Sequence[str],
    *,
    source: _ResolvedUnit | None = None,
) -> list[_ResolvedUnit]:
    """Resolve a non-empty list of unit references across loaded coordinators."""

    if not raw_units:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="no_valid_units",
        )
    preferred_entry_id = source.coordinator.entry_id if source is not None else None
    seen: set[tuple[str, str]] = set()
    units: list[_ResolvedUnit] = []
    for raw_unit in raw_units:
        coordinator, room = _resolve_single_unit(
            hass, raw_unit, preferred_entry_id=preferred_entry_id
        )
        unit = _ResolvedUnit.from_room(coordinator, room)
        if source is not None:
            if unit.identity == source.identity:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="source_equals_target_unit",
                    translation_placeholders={"unit": unit.display_name},
                )
            if unit.coordinator.entry_id != source.coordinator.entry_id:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="invalid_unit_device",
                    translation_placeholders={"device": unit.display_name},
                )
        if unit.identity not in seen:
            seen.add(unit.identity)
            units.append(unit)
    return units


def _serialize_schedule_point(point: ScheduleSwitchPoint) -> dict[str, JsonValueType]:
    return {**point.to_dict()}


def _parse_expected_timestamp(data: Mapping[str, Any]) -> tuple[int, int, int] | None:
    day = data.get(ATTR_EXPECTED_DAY)
    hour = data.get(ATTR_EXPECTED_HOUR)
    minute = data.get(ATTR_EXPECTED_MINUTE)
    if day is None and hour is None and minute is None:
        return None
    if day is None or hour is None or minute is None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="incomplete_expected_timestamp",
        )
    return (int(day), int(hour), int(minute))


def _redact_sync_errors(
    hass: HomeAssistant, entry_id: str, raw_errors: object
) -> dict[str, JsonValueType]:
    if not isinstance(raw_errors, Mapping):
        return {}
    entry = hass.config_entries.async_get_entry(entry_id)
    secrets = connection_secrets(entry.data) if entry is not None else ()
    return {str(key): redact_error(str(msg), secrets) for key, msg in raw_errors.items()}


def _extract_sync_counts(
    raw: Mapping[str, object],
) -> tuple[list[str], int, int]:
    raw_rooms = raw.get("synced_rooms")
    rooms = [str(item) for item in raw_rooms] if isinstance(raw_rooms, list) else []
    raw_tags = raw.get("synced_tags")
    tags = raw_tags if is_strict_int(raw_tags) else 0
    raw_schedules = raw.get("synced_schedules")
    schedules = raw_schedules if is_strict_int(raw_schedules) else 0
    return rooms, tags, schedules


async def _async_handle_acknowledge_filter_check(hass: HomeAssistant, call: ServiceCall) -> None:
    """Acknowledge the current intermediate filter inspection reminder for one unit."""

    await _async_require_admin_user(hass, call.context)
    coordinator, room = _resolve_single_unit(hass, call.data[ATTR_UNIT])
    await coordinator.async_acknowledge_filter_check(room.key)


def _resolve_copy_source_and_targets(
    hass: HomeAssistant, call: ServiceCall
) -> tuple[_ResolvedUnit, list[_ResolvedUnit]]:
    """Resolve source and target units for copy services, honoring optional ``entry_id``."""

    scoped = _resolve_optional_entry_coordinator(hass, call)
    if scoped is not None:
        source_raw = opt_str(call.data[ATTR_SOURCE_UNIT])
        if source_raw is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="no_valid_units",
            )
        source_room = _resolve_room_or_raise(hass, scoped, source_raw)
        source_coord = scoped
    else:
        source_coord, source_room = _resolve_single_unit(hass, call.data[ATTR_SOURCE_UNIT])
    source = _ResolvedUnit.from_room(source_coord, source_room)
    targets = _resolve_unit_list(hass, call.data[ATTR_TARGET_UNITS], source=source)
    return source, targets


async def _async_handle_sync_device_settings(
    hass: HomeAssistant, call: ServiceCall
) -> ServiceResponse:
    """Queue and run a paced device-settings (and optional schedule) sync."""

    await _async_require_admin_user(hass, call.context)
    scoped = _resolve_optional_entry_coordinator(hass, call)
    unit = opt_str(call.data.get(ATTR_UNIT))
    include_schedule: bool = call.data[ATTR_INCLUDE_SCHEDULE]

    if scoped is not None:
        coordinator = scoped
        target_unit: str | None = (
            _resolve_room_or_raise(hass, coordinator, unit).key if unit is not None else None
        )
    elif unit is not None:
        coordinator, room = _resolve_single_unit(hass, unit)
        target_unit = room.key
    else:
        coordinator = _resolve_single_loaded_coordinator(hass)
        target_unit = None

    raw = await coordinator.async_sync_device_settings(
        unit=target_unit, include_schedule=include_schedule
    )
    rooms, tags, schedules = _extract_sync_counts(raw)
    synced_rooms = rooms if target_unit is not None else sorted(dict.fromkeys(rooms))
    return {
        "synced_rooms": list[JsonValueType](synced_rooms),
        "synced_tags": tags,
        "synced_schedules": schedules,
        "errors": _redact_sync_errors(hass, coordinator.entry_id, raw.get("errors")),
    }


async def _async_handle_copy_device_settings(
    hass: HomeAssistant, call: ServiceCall
) -> ServiceResponse:
    """Copy persistent device settings from one unit to one or more target units."""

    await _async_require_admin_user(hass, call.context)
    source, targets = _resolve_copy_source_and_targets(hass, call)
    source_coord = source.coordinator
    source_room = source.room

    groups: list[str] | None = call.data.get(ATTR_GROUPS)
    setting_keys: list[str] | None = None
    if groups is not None:
        group_set = frozenset(groups)
        setting_keys = [
            spec.key
            for spec in device_settings_for_profile(source_room.profile)
            if spec.group in group_set
        ]

    results = await source_coord.async_copy_device_settings(
        source_room.key,
        [target.room.key for target in targets],
        setting_keys=setting_keys,
    )
    return {
        "source_unit": source_room.key,
        "results": [
            {
                "unit": res.room_key,
                "copied": list(res.copied),
                "skipped": list(res.skipped),
                "clamped": list(res.clamped),
                "unsupported": list(res.unsupported),
                "aborted": res.aborted,
            }
            for res in results
        ],
    }


async def _async_handle_get_schedule(hass: HomeAssistant, call: ServiceCall) -> ServiceResponse:
    """Return a unit's cached (or freshly refreshed) weekly schedule."""

    refresh: bool = call.data[ATTR_REFRESH]
    if refresh:
        await _async_require_admin_user(hass, call.context)
    coordinator, room = _resolve_single_unit(hass, call.data[ATTR_UNIT])
    points = (
        await coordinator.async_refresh_schedule(room.key)
        if refresh
        else coordinator.room_schedule(room.key)
    )
    optimistic = coordinator.optimistic_time_program(room.key)
    state = coordinator.safe_data.get(room.key, EMPTY_ROOM_STATE)
    active = (
        optimistic
        if optimistic is not None
        else (
            state.time_program_active
            if coordinator.read_group_fresh(room.key, "flow_control")
            else None
        )
    )
    return {
        "unit": room.key,
        "active": active,
        "synced_at": coordinator.room_schedule_synced_at(room.key),
        "points": [_serialize_schedule_point(point) for point in points],
    }


async def _async_handle_set_schedule_point(
    hass: HomeAssistant, call: ServiceCall
) -> ServiceResponse:
    """Add or edit weekly schedule switchpoints with atomic multi-day validation."""

    await _async_require_admin_user(hass, call.context)
    days: list[int] = call.data[ATTR_DAYS]
    slot: int | None = call.data.get(ATTR_SLOT)
    if slot is not None and len(days) != 1:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="schedule_edit_single_day",
        )
    expected_timestamp = _parse_expected_timestamp(call.data)
    coordinator, room = _resolve_single_unit(hass, call.data[ATTR_UNIT])

    hour: int = call.data[ATTR_HOUR]
    minute: int = call.data[ATTR_MINUTE]
    mode: str = call.data[ATTR_MODE]
    supply_airflow: int | None = call.data.get(ATTR_SUPPLY_AIRFLOW)
    extract_airflow: int | None = call.data.get(ATTR_EXTRACT_AIRFLOW)

    if slot is not None:
        point = ScheduleSwitchPoint(
            slot=slot,
            day_of_week=days[0],
            hour=hour,
            minute=minute,
            mode=mode,
            supply_airflow=supply_airflow,
            extract_airflow=extract_airflow,
        )
        points = await coordinator.async_edit_schedule_point(
            room.key, slot, point, expected_timestamp=expected_timestamp
        )
    else:
        new_points = [
            ScheduleSwitchPoint(
                slot=0,
                day_of_week=day,
                hour=hour,
                minute=minute,
                mode=mode,
                supply_airflow=supply_airflow,
                extract_airflow=extract_airflow,
            )
            for day in days
        ]
        points = await coordinator.async_add_schedule_points(room.key, new_points)

    return {
        "unit": room.key,
        "synced_at": coordinator.room_schedule_synced_at(room.key),
        "points": [_serialize_schedule_point(point) for point in points],
    }


async def _async_handle_delete_schedule_point(
    hass: HomeAssistant, call: ServiceCall
) -> ServiceResponse:
    """Delete one weekly schedule switchpoint by slot index."""

    await _async_require_admin_user(hass, call.context)
    expected_timestamp = _parse_expected_timestamp(call.data)
    coordinator, room = _resolve_single_unit(hass, call.data[ATTR_UNIT])
    slot: int = call.data[ATTR_SLOT]
    points = await coordinator.async_delete_schedule_point(
        room.key, slot, expected_timestamp=expected_timestamp
    )
    return {
        "unit": room.key,
        "synced_at": coordinator.room_schedule_synced_at(room.key),
        "points": [_serialize_schedule_point(point) for point in points],
    }


async def _async_handle_clear_schedule(hass: HomeAssistant, call: ServiceCall) -> ServiceResponse:
    """Clear all weekly schedule switchpoints on one unit."""

    await _async_require_admin_user(hass, call.context)
    coordinator, room = _resolve_single_unit(hass, call.data[ATTR_UNIT])
    points = await coordinator.async_clear_schedule(room.key)
    return {
        "unit": room.key,
        "synced_at": coordinator.room_schedule_synced_at(room.key),
        "points": [_serialize_schedule_point(point) for point in points],
    }


async def _async_handle_copy_schedule(hass: HomeAssistant, call: ServiceCall) -> ServiceResponse:
    """Copy a unit's weekly schedule to one or more target units."""

    await _async_require_admin_user(hass, call.context)
    source, targets = _resolve_copy_source_and_targets(hass, call)
    source_coord = source.coordinator
    source_room = source.room

    results = await source_coord.async_copy_schedule(
        source_room.key, [target.room.key for target in targets]
    )
    return {
        "source_unit": source_room.key,
        "results": [
            {
                "unit": res.room_key,
                "copied_count": res.copied_count,
                "skipped": res.skipped,
                "warnings": list(res.warnings),
                "rearmed": res.rearmed,
                "aborted": res.aborted,
            }
            for res in results
        ],
    }


def _resolve_gateway_coordinator(
    hass: HomeAssistant, call: ServiceCall
) -> MeltemDataUpdateCoordinator:
    """Resolve the target loaded gateway coordinator strictly for gateway mutations."""

    loaded = _loaded_coordinators(hass)
    if ATTR_ENTRY_ID in call.data:
        entry_id = opt_str(call.data[ATTR_ENTRY_ID])
        coordinator = loaded.get(entry_id) if entry_id is not None else None
        if coordinator is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="gateway_not_loaded",
            )
        return coordinator

    if not loaded:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="gateway_not_loaded",
        )
    if len(loaded) > 1:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="gateway_entry_id_required",
        )
    return next(iter(loaded.values()))


async def _async_handle_reboot_gateway(hass: HomeAssistant, call: ServiceCall) -> None:
    """Perform an admin-only non-destructive soft-reboot of the Meltem gateway."""

    await _async_require_admin_user(hass, call.context)
    coordinator = _resolve_gateway_coordinator(hass, call)
    await coordinator.async_soft_reboot_gateway()


async def _async_handle_sync_gateway_time_settings(
    hass: HomeAssistant, call: ServiceCall
) -> ServiceResponse:
    """Synchronize the Meltem gateway's DST mode and timezone offset with Home Assistant."""

    await _async_require_admin_user(hass, call.context)
    coordinator = _resolve_gateway_coordinator(hass, call)
    status = await coordinator.async_sync_gateway_time_settings()
    return {
        "entry_id": coordinator.entry_id,
        "dst_type": status.dst_type,
        "tz_offset_minutes": status.tz_offset_minutes,
        "utc_timestamp": status.utc_timestamp,
        "local_timestamp": status.local_timestamp,
        "uptime_seconds": status.uptime_seconds,
    }


type _ServiceHandler = Callable[[HomeAssistant, ServiceCall], Coroutine[Any, Any, ServiceResponse]]


@dataclass(frozen=True, slots=True)
class _ServiceRegistration:
    name: str
    handler: _ServiceHandler
    schema: vol.Schema
    supports_response: SupportsResponse = SupportsResponse.NONE


_SERVICE_REGISTRATIONS: Final[tuple[_ServiceRegistration, ...]] = (
    _ServiceRegistration(SERVICE_SET_AIRFLOW, _async_handle_set_airflow, _SET_AIRFLOW_SCHEMA),
    _ServiceRegistration(
        SERVICE_SET_CROSS_VENTILATION,
        _async_handle_set_cross_ventilation,
        _SET_CROSS_VENTILATION_SCHEMA,
    ),
    _ServiceRegistration(
        SERVICE_EXPORT_DASHBOARD_CONFIG,
        _async_handle_export_dashboard_config,
        _EXPORT_DASHBOARD_CONFIG_SCHEMA,
        SupportsResponse.ONLY,
    ),
    _ServiceRegistration(
        SERVICE_RUN_SELF_TEST,
        _async_handle_run_self_test,
        _RUN_SELF_TEST_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_CANCEL_SELF_TEST,
        _async_handle_cancel_self_test,
        _CANCEL_SELF_TEST_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_ACKNOWLEDGE_FILTER_CHECK,
        _async_handle_acknowledge_filter_check,
        _ACKNOWLEDGE_FILTER_CHECK_SCHEMA,
    ),
    _ServiceRegistration(
        SERVICE_SYNC_DEVICE_SETTINGS,
        _async_handle_sync_device_settings,
        _SYNC_DEVICE_SETTINGS_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_COPY_DEVICE_SETTINGS,
        _async_handle_copy_device_settings,
        _COPY_DEVICE_SETTINGS_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_GET_SCHEDULE,
        _async_handle_get_schedule,
        _GET_SCHEDULE_SCHEMA,
        SupportsResponse.ONLY,
    ),
    _ServiceRegistration(
        SERVICE_SET_SCHEDULE_POINT,
        _async_handle_set_schedule_point,
        _SET_SCHEDULE_POINT_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_DELETE_SCHEDULE_POINT,
        _async_handle_delete_schedule_point,
        _DELETE_SCHEDULE_POINT_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_CLEAR_SCHEDULE,
        _async_handle_clear_schedule,
        _CLEAR_SCHEDULE_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_COPY_SCHEDULE,
        _async_handle_copy_schedule,
        _COPY_SCHEDULE_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
    _ServiceRegistration(
        SERVICE_REBOOT_GATEWAY,
        _async_handle_reboot_gateway,
        _REBOOT_GATEWAY_SCHEMA,
    ),
    _ServiceRegistration(
        SERVICE_SYNC_GATEWAY_TIME_SETTINGS,
        _async_handle_sync_gateway_time_settings,
        _SYNC_GATEWAY_TIME_SETTINGS_SCHEMA,
        SupportsResponse.OPTIONAL,
    ),
)


def _bind_handler(
    hass: HomeAssistant, handler: _ServiceHandler
) -> Callable[[ServiceCall], Coroutine[Any, Any, ServiceResponse]]:
    async def _wrapped(call: ServiceCall) -> ServiceResponse:
        return await handler(hass, call)

    return _wrapped


@callback
def async_register_services(hass: HomeAssistant) -> None:
    """Register integration-level service actions once."""

    for spec in _SERVICE_REGISTRATIONS:
        if not hass.services.has_service(DOMAIN, spec.name):
            hass.services.async_register(
                DOMAIN,
                spec.name,
                _bind_handler(hass, spec.handler),
                schema=spec.schema,
                supports_response=spec.supports_response,
            )
