"""The units of a gateway, each stored as a config subentry."""

from __future__ import annotations

from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass
from types import MappingProxyType
from typing import TYPE_CHECKING, Any, Final, Literal

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigEntryState,
    ConfigSubentry,
    ConfigSubentryData,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import floor_registry as fr

from .coercion import coerce_optional_int, opt_int_or_none, opt_str
from .const import (
    CONF_NAME_IS_DEVICE_NAME,
    CONF_PROFILE,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DEFAULT_ROOM_SORT_MODE,
    ROOM_SORT_MODES,
    SUBENTRY_TYPE_UNIT,
    RoomSortMode,
)
from .environment import room_heat_loss_power, room_heat_recovery_power
from .identifiers import room_identifier
from .modbus_helpers import supported_entity_keys_for_profile
from .models import MeltemRuntimeData, RoomConfig, RoomState, room_has_entity

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "UNIT_DATA_KEYS",
    "GatewayAggregate",
    "GatewayAggregateKey",
    "coordinator_stopping",
    "device_area_name",
    "device_display_name",
    "device_floor_info",
    "gateway_aggregate",
    "loaded_coordinator",
    "parse_room_order",
    "parse_room_sort_mode",
    "resolve_unit_display_name",
    "room_config",
    "sort_rooms",
    "unit_data",
    "unit_rooms",
    "unit_subentries",
    "unit_subentry",
    "unit_subentry_data",
]

type GatewayAggregateKey = Literal[
    "supply_air_flow",
    "extract_air_flow",
    "airflow_delta",
    "heat_recovery_power",
    "heat_loss_power",
]

# Unit facts kept in a subentry's data; the name is the subentry title.
UNIT_DATA_KEYS: Final[tuple[str, ...]] = (
    CONF_UNIT_KEY,
    CONF_SLAVE,
    CONF_PROFILE,
    "preview",
    "product_id",
    "app_setup_code",
    CONF_NAME_IS_DEVICE_NAME,
)


def unit_data(room: Mapping[str, Any]) -> dict[str, Any]:
    """Return the subentry data of one unit, without its name or unset values.

    Older releases stored more keys per unit, such as its entity keys; the
    entities now follow from the profile, so those are dropped.
    """

    return {key: value for key in UNIT_DATA_KEYS if (value := room.get(key)) is not None}


def unit_subentry_data(room: Mapping[str, Any]) -> ConfigSubentryData:
    """Return a new unit subentry; the Modbus address is unique per gateway."""

    return ConfigSubentryData(
        data=unit_data(room),
        subentry_type=SUBENTRY_TYPE_UNIT,
        title=str(room["name"]),
        unique_id=str(room[CONF_SLAVE]),
    )


def unit_subentry(room: Mapping[str, Any], *, clear_unique_id: bool = False) -> ConfigSubentry:
    """Build a ``ConfigSubentry`` for one unit."""

    subentry = unit_subentry_data(room)
    return ConfigSubentry(
        data=MappingProxyType(subentry["data"]),
        subentry_type=subentry["subentry_type"],
        title=subentry["title"],
        unique_id=None if clear_unique_id else subentry["unique_id"],
    )


def coordinator_stopping(coordinator: object) -> bool:
    """Return whether ``coordinator`` is unloading or has stopped polling."""

    # Compare with ``is True`` so mock doubles with auto-created attributes are not
    # mistaken for shutting-down coordinators.
    return (
        getattr(coordinator, "is_unloading", False) is True
        or getattr(coordinator, "polling_stopped", False) is True
    )


def loaded_coordinator(entry: ConfigEntry[Any] | None) -> MeltemDataUpdateCoordinator | None:
    """Return the running coordinator of a loaded config entry, else ``None``."""

    if entry is None or entry.state is not ConfigEntryState.LOADED:
        return None
    runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
    if runtime_data is None:
        return None
    coordinator = runtime_data.coordinator
    if coordinator_stopping(coordinator):
        return None
    return coordinator


def unit_subentries(entry: ConfigEntry[Any]) -> list[ConfigSubentry]:
    """Return the unit subentries of an entry, ordered by Modbus address."""

    return sorted(
        entry.get_subentries_of_type(SUBENTRY_TYPE_UNIT),
        key=lambda subentry: int(subentry.data[CONF_SLAVE]),
    )


def unit_rooms(entry: ConfigEntry[Any]) -> dict[int, dict[str, Any]]:
    """Return every unit's data and name by Modbus address."""

    return {
        int(subentry.data[CONF_SLAVE]): {**subentry.data, "name": subentry.title}
        for subentry in unit_subentries(entry)
    }


def room_config(subentry: ConfigSubentry) -> RoomConfig:
    """Build one unit whose entities follow from its profile.

    Deriving them on load keeps older entries complete when a release adds
    entities, without probing the gateway or rewriting the entry.
    """

    data = subentry.data
    profile = str(data[CONF_PROFILE])
    return RoomConfig(
        key=str(data[CONF_UNIT_KEY]),
        name=subentry.title,
        profile=profile,
        slave=int(data[CONF_SLAVE]),
        preview=opt_str(data.get("preview")),
        product_id=coerce_optional_int(data.get("product_id")),
        app_setup_code=opt_str(data.get("app_setup_code")),
        supported_entity_keys=frozenset(supported_entity_keys_for_profile(profile)),
        subentry_id=subentry.subentry_id,
        name_is_device_name=data.get(CONF_NAME_IS_DEVICE_NAME) is True,
    )


def device_display_name(
    device: dr.DeviceEntry | dr.ChildDeviceEntry | None,
    fallback: str,
) -> str:
    """Return the user-visible device name (custom name, registry name, or fallback)."""

    if device is not None and (name := opt_str(device.name_by_user) or opt_str(device.name)):
        return name
    return fallback


def device_area_name(
    hass: HomeAssistant,
    device: dr.DeviceEntry | dr.ChildDeviceEntry | None,
) -> str | None:
    """Return the trimmed Home Assistant area name assigned to ``device``, or ``None``."""

    if device is None or not device.area_id:
        return None
    area = ar.async_get(hass).async_get_area(device.area_id)
    return opt_str(area.name) if area is not None else None


def device_floor_info(
    hass: HomeAssistant,
    device: dr.DeviceEntry | dr.ChildDeviceEntry | None,
) -> tuple[int | None, str | None]:
    """Return ``(floor_level, floor_name)`` for ``device``'s assigned HA area, if any."""

    if device is None or not device.area_id:
        return None, None
    area = ar.async_get(hass).async_get_area(device.area_id)
    if area is None or not area.floor_id:
        return None, None
    floor = fr.async_get(hass).async_get_floor(area.floor_id)
    if floor is None:
        return None, None
    return floor.level, opt_str(floor.name)


def parse_room_sort_mode(raw: object) -> RoomSortMode:
    """Return a valid room sort mode, defaulting to ``DEFAULT_ROOM_SORT_MODE``."""

    if isinstance(raw, str):
        for mode in ROOM_SORT_MODES:
            if raw == mode:
                return mode
    return DEFAULT_ROOM_SORT_MODE


def parse_room_order(raw: object) -> tuple[str, ...]:
    """Return deduplicated non-empty room keys from a raw custom-order sequence."""

    if not isinstance(raw, Sequence) or isinstance(raw, (str, bytes, bytearray)):
        return ()
    cleaned = [key for item in raw if (key := opt_str(item)) is not None]
    return tuple(dict.fromkeys(cleaned))


def sort_rooms(
    hass: HomeAssistant,
    entry_id: str,
    rooms: Sequence[RoomConfig],
    *,
    sort_mode: RoomSortMode | str | None = None,
    custom_order: Sequence[str] | None = None,
) -> list[RoomConfig]:
    """Return ``rooms`` sorted in deterministic UI display order."""

    if not rooms:
        return []
    mode = parse_room_sort_mode(sort_mode)
    if mode == "slave":
        return sorted(rooms, key=lambda room: (room.slave, room.key))

    display_names = {
        room.key: resolve_unit_display_name(hass, entry_id, rooms, room).casefold()
        for room in rooms
    }
    if mode == "name":
        return sorted(rooms, key=lambda room: (display_names[room.key], room.slave, room.key))

    dev_reg = dr.async_get(hass)

    def _floor_sort_key(room: RoomConfig) -> tuple[int, int, str, str, int, str]:
        device = dev_reg.async_get_device_by_identifier(room_identifier(room.key), entry_id)
        level, floor_name = device_floor_info(hass, device)
        if level is not None:
            return (
                0,
                level,
                (floor_name or "").casefold(),
                display_names[room.key],
                room.slave,
                room.key,
            )
        if floor_name is not None:
            return (1, 0, floor_name.casefold(), display_names[room.key], room.slave, room.key)
        return (2, 0, "", display_names[room.key], room.slave, room.key)

    if mode == "floor_and_name":
        return sorted(rooms, key=_floor_sort_key)

    order_index = {key: idx for idx, key in enumerate(parse_room_order(custom_order))}

    def _custom_sort_key(
        room: RoomConfig,
    ) -> tuple[int, int, tuple[int, int, str, str, int, str]]:
        if (idx := order_index.get(room.key)) is not None:
            return (0, idx, (0, 0, "", "", 0, ""))
        return (1, 0, _floor_sort_key(room))

    return sorted(rooms, key=_custom_sort_key)


def resolve_unit_display_name(
    hass: HomeAssistant,
    entry_id: str,
    rooms: Sequence[RoomConfig],
    target: RoomConfig,
) -> str:
    """Return the user-visible display name for ``target``, incorporating HA areas.

    When a unit is assigned to a Home Assistant Area whose name does not already
    appear in the device name:

    - If multiple units on the same gateway share the same generic device name
      (for example ``"Lüftung"`` or ``"Ventilation"``) and ``target`` is the sole
      unit in its area, return the area name directly for a clean room label.
    - Otherwise return ``"{area} · {device}"`` so both room context and any
      custom device name stay visible.
    """

    dev_reg = dr.async_get(hass)
    target_device = dev_reg.async_get_device_by_identifier(room_identifier(target.key), entry_id)
    base_name = device_display_name(target_device, target.name)
    if target_device is None or (area_name := device_area_name(hass, target_device)) is None:
        return base_name

    base_folded = base_name.casefold()
    if area_name.casefold() in base_folded:
        return base_name

    target_area_id = target_device.area_id
    shared_base_name = False
    for room in rooms:
        if room.key == target.key:
            continue
        other_dev = dev_reg.async_get_device_by_identifier(room_identifier(room.key), entry_id)
        if other_dev is not None and other_dev.area_id == target_area_id:
            return f"{area_name} · {base_name}"
        if (
            not shared_base_name
            and device_display_name(other_dev, room.name).casefold() == base_folded
        ):
            shared_base_name = True

    return area_name if shared_base_name else f"{area_name} · {base_name}"


@dataclass(frozen=True, slots=True)
class GatewayAggregate:
    """Aggregated gateway-level measurement across all eligible units."""

    value: int | float | None
    attributes: dict[str, object]


@dataclass(frozen=True, slots=True)
class _GatewayAggregateSpec:
    read_groups: tuple[str, ...]
    room_value: Callable[[RoomConfig, RoomState], int | float | None]
    only_supported_entity: str | None = None


def _int_field(room: RoomConfig, state: RoomState, key: str) -> int | None:
    if not room.supports(key):
        return None
    return opt_int_or_none(getattr(state, key, None))


def _room_airflow_delta(room: RoomConfig, state: RoomState) -> int | None:
    supply = _int_field(room, state, "supply_air_flow")
    extract = _int_field(room, state, "extract_air_flow")
    return None if supply is None or extract is None else supply - extract


_GATEWAY_AGGREGATE_SPECS: Final[Mapping[GatewayAggregateKey, _GatewayAggregateSpec]] = (
    MappingProxyType(
        {
            "supply_air_flow": _GatewayAggregateSpec(
                read_groups=("flow",),
                room_value=lambda room, state: _int_field(room, state, "supply_air_flow"),
            ),
            "extract_air_flow": _GatewayAggregateSpec(
                read_groups=("flow",),
                room_value=lambda room, state: _int_field(room, state, "extract_air_flow"),
            ),
            "airflow_delta": _GatewayAggregateSpec(
                read_groups=("flow",),
                room_value=_room_airflow_delta,
            ),
            "heat_recovery_power": _GatewayAggregateSpec(
                read_groups=("temperature", "flow"),
                room_value=lambda _room, state: room_heat_recovery_power(state),
                only_supported_entity="heat_recovery_power",
            ),
            "heat_loss_power": _GatewayAggregateSpec(
                read_groups=("temperature", "flow"),
                room_value=lambda _room, state: room_heat_loss_power(state),
                only_supported_entity="heat_loss_power",
            ),
        }
    )
)


def gateway_aggregate(
    coordinator: MeltemDataUpdateCoordinator,
    key: GatewayAggregateKey,
) -> GatewayAggregate:
    """Aggregate one house-wide metric across all eligible, available units."""

    spec = _GATEWAY_AGGREGATE_SPECS[key]
    update_ok = coordinator.last_update_success
    values: list[int | float] = []
    unknown_units: dict[str, str] = {}
    for room in coordinator.rooms:
        if spec.only_supported_entity is not None and not room_has_entity(
            room, spec.only_supported_entity
        ):
            continue
        if (
            not update_ok
            or not coordinator.room_available(room.key)
            or not all(
                coordinator.read_group_available(room.key, group) for group in spec.read_groups
            )
            or (state := coordinator.safe_data.get(room.key)) is None
            or (value := spec.room_value(room, state)) is None
        ):
            unknown_units[room.key] = coordinator.unit_display_name(room)
            continue
        values.append(value)
    complete = bool(values) and not unknown_units
    return GatewayAggregate(
        sum(values) if complete else None,
        {"complete": complete, "unknown_units": unknown_units},
    )
