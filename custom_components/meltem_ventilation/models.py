"""Shared lightweight models used across the Meltem integration.

The runtime deliberately passes small dataclasses around instead of dicts so
the coordinator, entities, and Modbus client can share a stable contract.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass, fields, replace
from datetime import datetime
from types import MappingProxyType
from typing import TYPE_CHECKING, Final, Literal, NamedTuple, Never, Protocol

from .coercion import is_finite_number
from .const import (
    ALWAYS_POLLED_SUPPORTED_READ_GROUPS,
    CO2_PROFILES,
    DATA_HEALTH_ENTITY_KEY,
    ENTITY_PROFILES,
    GATEWAY_SILENT_AFTER_SECONDS,
    HUMIDITY_PROFILES,
    OPERATION_MODE_AUTOMATIC,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_HUMIDITY_CONTROL,
    READ_FAILURE_THRESHOLD,
    READ_GROUP_ENTITY_KEYS,
    LevelWriteFallback,
    WriteStatus,
)

if TYPE_CHECKING:
    from homeassistant.config_entries import ConfigEntry

    from .coordinator import MeltemDataUpdateCoordinator

__all__ = [
    "EMPTY_READ_HEALTH",
    "EMPTY_ROOM_STATE",
    "CoordinatorClient",
    "DeviceSettingValue",
    "GatewayClockStatus",
    "GatewayIdentityInfo",
    "GatewayRfStatistics",
    "MeltemIntegrationConfigEntry",
    "MeltemRuntimeData",
    "ReadHealth",
    "ReadJobOutcome",
    "RefreshPlan",
    "RoomConfig",
    "RoomRead",
    "RoomReadError",
    "RoomRuntime",
    "RoomState",
    "ScheduleSwitchPoint",
    "UnitProbeResult",
    "WriteConfirmation",
    "WriteStatus",
    "WriteValue",
    "gateway_connected",
    "read_group_active_for",
    "room_has_entity",
    "sensor_control_options",
]

# A mode or preset name, a level, a decimal setting, a flag, or a supply/extract level pair.
type WriteValue = str | int | float | bool | tuple[int, int]
# Normalized value of one persistent device setting tag.
type DeviceSettingValue = int | float | bool

_EMPTY_MAPPING: Final[Mapping[str, Never]] = MappingProxyType({})
_MISSING: Final = object()


@dataclass(slots=True, frozen=True)
class ScheduleSwitchPoint:
    """One weekly time-program switchpoint stored on a Meltem unit."""

    slot: int
    day_of_week: int
    hour: int
    minute: int
    mode: str
    supply_airflow: int | None = None
    extract_airflow: int | None = None

    def to_dict(self) -> dict[str, int | str | None]:
        """Serialize this switchpoint to a JSON-compatible dictionary."""

        return {
            "slot": self.slot,
            "day_of_week": self.day_of_week,
            "hour": self.hour,
            "minute": self.minute,
            "mode": self.mode,
            "supply_airflow": self.supply_airflow,
            "extract_airflow": self.extract_airflow,
        }


@dataclass(slots=True, frozen=True)
class GatewayIdentityInfo:
    """Hardware and firmware identity registers reported by the gateway."""

    product_id: int | None = None
    software_version: int | None = None
    oem_number: int | None = None
    software_build_date: str | None = None
    product_name: str | None = None


@dataclass(slots=True, frozen=True)
class GatewayClockStatus:
    """Live clock, uptime, DST mode, and timezone offset read from the gateway."""

    utc_timestamp: int | None
    local_timestamp: int | None
    uptime_seconds: int | None
    dst_type: int
    tz_offset_minutes: int


@dataclass(slots=True, frozen=True)
class GatewayRfStatistics:
    """Gateway RF message buckets and load percentages."""

    messages_current_hour: int
    messages_previous_hour: int
    load_current_hour: float | None
    load_previous_hour: float | None


@dataclass(slots=True, frozen=True)
class UnitProbeResult:
    """Identity and capability data collected by the setup-time probe."""

    profile: str
    preview: str | None
    product_id: int | None = None
    app_setup_code: str | None = None
    is_ghost_node: bool = False


@dataclass(slots=True, frozen=True)
class RoomConfig:
    """Configuration for one Meltem room/unit."""

    key: str
    name: str
    profile: str
    slave: int
    preview: str | None = None
    # ``None`` means every entity; set ones come from the selected profile.
    supported_entity_keys: frozenset[str] | None = None
    product_id: int | None = None
    app_setup_code: str | None = None
    # The config subentry the unit is stored in; its entities and device belong to it.
    subentry_id: str | None = None
    name_is_device_name: bool = False

    def supports(self, entity_key: str) -> bool:
        """Return whether this unit has one entity."""

        return self.supported_entity_keys is None or entity_key in self.supported_entity_keys

    def supports_any(self, entity_keys: Iterable[str]) -> bool:
        """Return whether this unit has any of these entities."""

        if self.supported_entity_keys is None:
            return next(iter(entity_keys), _MISSING) is not _MISSING
        return not self.supported_entity_keys.isdisjoint(entity_keys)


def read_group_active_for(
    room: RoomConfig,
    group_key: str,
    *,
    disabled_entities: frozenset[str] = frozenset(),
) -> bool:
    """Return whether ``group_key`` should be polled for ``room``."""

    entity_keys = READ_GROUP_ENTITY_KEYS[group_key]
    if not disabled_entities or group_key in ALWAYS_POLLED_SUPPORTED_READ_GROUPS:
        return room.supports_any(entity_keys)
    return room.supports_any(entity_keys - disabled_entities)


def room_has_entity(room: RoomConfig, entity_key: str) -> bool:
    """Return whether an entity exists for one room.

    This is the only rule for it: the platforms create exactly these entities,
    and setup removes registry entries of every other one.
    """

    if entity_key == DATA_HEALTH_ENTITY_KEY:
        return room.supports_any(("supply_air_flow", "extract_air_flow"))
    profiles = ENTITY_PROFILES.get(entity_key)
    if profiles is not None and room.profile not in profiles:
        return False
    return room.supports(entity_key)


def sensor_control_options(room: RoomConfig) -> list[str]:
    """Return the active sensor-control modes supported by one room."""

    if not room_has_entity(room, "operation_mode"):
        return []
    options: list[str] = []
    if room.profile in HUMIDITY_PROFILES:
        options.append(OPERATION_MODE_HUMIDITY_CONTROL)
    if room.profile in CO2_PROFILES:
        options.extend((OPERATION_MODE_CO2_CONTROL, OPERATION_MODE_AUTOMATIC))
    return options


def gateway_connected(
    transport_diagnostics: Mapping[str, float | int | None],
) -> bool | None:
    """Return whether the gateway answered recently based on transport diagnostics."""

    age = transport_diagnostics.get("seconds_since_any_answer")
    if not is_finite_number(age):
        return None
    return age <= GATEWAY_SILENT_AFTER_SECONDS


@dataclass(slots=True, frozen=True)
class ReadHealth:
    """Freshness and failure state for one polled data group."""

    last_attempt: datetime | None = None
    last_successful_read: datetime | None = None
    consecutive_failures: int = 0
    last_error: str | None = None
    # A timeout says nothing about the unit's answer, unlike an exception response.
    last_error_timed_out: bool = False
    # ``time.monotonic()`` of the last successful read; ages it across wall-clock jumps.
    last_success_monotonic: float | None = None

    def failed(self, attempted_at: datetime, error: str, *, timed_out: bool = False) -> ReadHealth:
        """Return this health after one more failed read."""

        return ReadHealth(
            last_attempt=attempted_at,
            last_successful_read=self.last_successful_read,
            consecutive_failures=min(self.consecutive_failures + 1, READ_FAILURE_THRESHOLD),
            last_error=error,
            last_error_timed_out=timed_out,
            last_success_monotonic=self.last_success_monotonic,
        )


EMPTY_READ_HEALTH = ReadHealth()


@dataclass(slots=True, frozen=True)
class ReadJobOutcome:
    """What one room read sent, and how each read group of its plan fared.

    Only groups the room supports appear here.
    """

    # Groups a request was sent for, including ones skipped mid-read.
    attempted_groups: frozenset[str] = frozenset()
    # Groups whose read health this read updated, as a success or a failure.
    recorded_groups: frozenset[str] = frozenset()
    # First error of each recorded group that failed.
    errors: Mapping[str, str] = _EMPTY_MAPPING
    # Whether any request got a valid response, including an exception response.
    answered: bool = False
    # Groups that yielded a usable value from the unit itself.
    value_groups: frozenset[str] = frozenset()
    # Groups with a component the unit itself answered.
    unit_success_groups: frozenset[str] = frozenset()
    # Sensor fields that answered with a "no sensor" placeholder, and ones with a value.
    missing_sensor_values: frozenset[str] = frozenset()
    sensor_values: frozenset[str] = frozenset()

    def __post_init__(self) -> None:
        if not isinstance(self.errors, MappingProxyType):
            object.__setattr__(
                self,
                "errors",
                MappingProxyType(dict(self.errors)) if self.errors else _EMPTY_MAPPING,
            )


@dataclass(slots=True, frozen=True)
class RoomReadError:
    """The most recent failed read job of one unit."""

    message: str
    at: datetime


@dataclass(slots=True)
class RoomRuntime:
    """Per-unit state the coordinator keeps besides the polled ``RoomState``.

    Pending display values live in ``OptimisticOverlay`` and write outcomes in
    ``WriteConfirmations``; everything else the coordinator tracks for a unit is
    here, instead of in parallel dicts keyed by the room key.
    """

    room: RoomConfig
    # Consecutive read jobs without a usable answer from the unit.
    read_failures: int = 0
    # The most recent failed read job, kept after the unit recovers.
    last_read_error: RoomReadError | None = None
    # Whether the unit's change to unavailable has been logged.
    unavailable_logged: bool = False
    # Whether the set-side target read failed last time, so a streak logs once.
    target_read_failing: bool = False
    # Mode-group and airflow-group health when a flow write was interrupted; a
    # later read of the group the levels come from clears it.
    uncertain_flow: tuple[ReadHealth, ReadHealth] | None = None
    # Fallback of the last fan write and the mode-group health it was made at.
    level_fallback: tuple[LevelWriteFallback, ReadHealth] | None = None
    # Whether directional fan controls write balanced airflow.
    linked_airflow: bool = False
    # Whether the unit may still hold intensive registers: set when a read
    # reports intensive ventilation, cleared once the integration has zeroed
    # them. The unit keeps them after the override runs out, and nothing is
    # known about them after a restart, so it starts as set.
    intensive_registers_set: bool = True
    # Whether register 41126 may still hold a sticky scheduler command latch:
    # set whenever write_time_program sends 41126 = 1 or 3, cleared once a
    # normal non-schedule mode commit zeroes 41126 = 0 alongside 41132 = 0.
    scheduler_register_set: bool = False


@dataclass(slots=True, frozen=True)
class WriteConfirmation:
    """Outcome of one requested write and its device readback."""

    expected_value: WriteValue
    started_at: datetime
    status: WriteStatus = WriteStatus.PENDING
    actual_value: WriteValue | None = None
    last_error: str | None = None
    issue_counted: bool = False
    # Read health of the confirming group when the write was accepted. Only a
    # later read changes it, so the order does not depend on the wall clock.
    baseline: ReadHealth = EMPTY_READ_HEALTH
    # ``time.monotonic()`` when the write was recorded; ages it across wall-clock jumps.
    started_monotonic: float | None = None
    # Pre-write readback value and short grace window so a single stale gateway
    # cache read right after APPLY does not flash a false-positive mismatch.
    pre_write_value: WriteValue | None = None
    mismatch_grace_seconds: float = 0.0


@dataclass(slots=True, frozen=True)
class RoomState:
    """Polled state for one Meltem room/unit."""

    exhaust_temperature: float | None = None
    outdoor_air_temperature: float | None = None
    extract_air_temperature: float | None = None
    supply_air_temperature: float | None = None
    humidity_extract_air: int | None = None
    humidity_supply_air: int | None = None
    absolute_humidity_extract_air: float | None = None
    absolute_humidity_supply_air: float | None = None
    co2_extract_air: int | None = None
    co2_supply_air: int | None = None
    voc_extract_air: int | None = None
    voc_supply_air: int | None = None
    extract_air_flow: int | None = None
    supply_air_flow: int | None = None

    error_status: bool | None = None
    filter_change_due: bool | None = None
    frost_protection_active: bool | None = None
    rf_comm_status: bool | None = None
    device_fault: bool | None = None
    value_error_status: bool | None = None

    operation_mode: str | None = None
    preset_mode: str | None = None
    intensive_active: bool | None = None
    external_override_active: bool | None = None
    time_program_active: bool | None = None
    mode_status_raw: tuple[int, ...] | None = None
    target_level: int | None = None
    balanced_target_readback: int | None = None
    extract_target_level: int | None = None

    days_until_filter_change: int | None = None
    operating_hours: int | None = None
    fan_motor_hours: int | None = None
    rf_last_seen_age_seconds: int | None = None
    rf_signal_strength: int | None = None
    software_version: int | None = None

    humidity_starting_point: int | None = None
    humidity_min_level: int | None = None
    humidity_max_level: int | None = None
    co2_starting_point: int | None = None
    co2_min_level: int | None = None
    co2_max_level: int | None = None

    group_read_health: tuple[tuple[str, ReadHealth], ...] = ()

    @property
    def has_data(self) -> bool:
        """Return whether any value has been read yet."""

        return any(getattr(self, name) is not None for name in _ROOM_VALUE_FIELDS)

    def read_health_for(self, group_key: str) -> ReadHealth:
        """Return the last recorded health for one read group."""

        for key, health in self.group_read_health:
            if key == group_key:
                return health
        return EMPTY_READ_HEALTH

    def with_read_health(self, group_key: str, health: ReadHealth) -> RoomState:
        """Return a copy with one group's health replaced."""

        return self.with_read_health_updates({group_key: health})

    def with_read_health_updates(self, updates: Mapping[str, ReadHealth]) -> RoomState:
        """Return a copy with multiple groups' health replaced in one pass."""

        if not updates:
            return self
        group_health = dict(self.group_read_health)
        group_health.update(updates)
        return replace(self, group_read_health=tuple(sorted(group_health.items())))

    def without_read_health(self, *group_keys: str) -> RoomState:
        """Return a copy with the specified read groups removed from health tracking."""

        if not group_keys or not self.group_read_health:
            return self
        drop = set(group_keys)
        remaining = tuple(entry for entry in self.group_read_health if entry[0] not in drop)
        if len(remaining) == len(self.group_read_health):
            return self
        return replace(self, group_read_health=remaining)


# Bridge-local 401xx fields come from the gateway even when the unit itself has
# never answered over RF, so they do not count as real unit data.
_NON_UNIT_DATA_FIELDS: frozenset[str] = frozenset(
    {
        "group_read_health",
        "mode_status_raw",
        "rf_comm_status",
        "device_fault",
        "value_error_status",
        "rf_last_seen_age_seconds",
        "rf_signal_strength",
    }
)
_ROOM_VALUE_FIELDS: tuple[str, ...] = tuple(
    item.name for item in fields(RoomState) if item.name not in _NON_UNIT_DATA_FIELDS
)
EMPTY_ROOM_STATE = RoomState()


class RoomRead(NamedTuple):
    """The state after one room read and what that read did."""

    state: RoomState
    outcome: ReadJobOutcome


@dataclass(slots=True, frozen=True)
class RefreshPlan:
    """Describe which groups should be refreshed in the current scheduler tick."""

    refresh_airflow: bool = True
    refresh_temperatures: bool = True
    refresh_environment: bool = True
    refresh_status: bool = True
    refresh_filter: bool = True
    refresh_operating_hours: bool = True
    refresh_rf_diagnostics: bool = True
    refresh_control_settings: bool = True

    @classmethod
    def only(
        cls,
        *,
        refresh_airflow: bool = False,
        refresh_temperatures: bool = False,
        refresh_environment: bool = False,
        refresh_status: bool = False,
        refresh_filter: bool = False,
        refresh_operating_hours: bool = False,
        refresh_rf_diagnostics: bool = False,
        refresh_control_settings: bool = False,
    ) -> RefreshPlan:
        """Return a plan that refreshes only the specified groups.

        Example::

            RefreshPlan.only(refresh_airflow=True)
        """

        return cls(
            refresh_airflow=refresh_airflow,
            refresh_temperatures=refresh_temperatures,
            refresh_environment=refresh_environment,
            refresh_status=refresh_status,
            refresh_filter=refresh_filter,
            refresh_operating_hours=refresh_operating_hours,
            refresh_rf_diagnostics=refresh_rf_diagnostics,
            refresh_control_settings=refresh_control_settings,
        )

    def read_groups(self) -> tuple[str, ...]:
        """Return the read-health groups this plan refreshes."""

        groups: list[str] = []
        if self.refresh_airflow:
            groups.extend(("flow", "flow_control", "intensive"))
        if self.refresh_status:
            groups.extend(("status", "rf_last_seen"))
        if self.refresh_temperatures:
            groups.append("temperature")
        if self.refresh_environment:
            groups.append("air_quality")
        if self.refresh_filter:
            groups.append("filter")
        if self.refresh_operating_hours:
            groups.extend(("hours", "fan_hours"))
        if self.refresh_rf_diagnostics:
            groups.extend(("rf_signal", "device_fault", "value_error"))
        if self.refresh_control_settings:
            groups.append("control_settings")
        return tuple(groups)

    def read_groups_for(
        self,
        room: RoomConfig,
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> tuple[str, ...]:
        """Return the read-health groups of this plan that ``room`` polls."""

        return tuple(
            group_key
            for group_key in self.read_groups()
            if read_group_active_for(room, group_key, disabled_entities=disabled_entities)
        )


@dataclass(slots=True)
class MeltemRuntimeData:
    """Runtime objects kept for a config entry."""

    coordinator: MeltemDataUpdateCoordinator
    # The port and units setup used; a change to them needs a reload.
    setup_snapshot: Mapping[str, object] = _EMPTY_MAPPING
    reload_scheduled: bool = False


type MeltemIntegrationConfigEntry = ConfigEntry[MeltemRuntimeData]


class CoordinatorClient(Protocol):
    """Runtime Modbus client contract consumed by the coordinator."""

    async def async_disconnect_gateway(self) -> None: ...

    async def async_read_gateway_uptime(self) -> int: ...

    async def async_read_gateway_mac(self) -> str: ...

    async def async_read_gateway_utc_clock(self) -> int: ...

    async def async_read_gateway_node_count(self) -> int: ...

    async def async_read_gateway_rf_statistics(self) -> GatewayRfStatistics: ...

    async def async_read_gateway_identity(self) -> GatewayIdentityInfo: ...

    async def async_read_gateway_clock_status(self) -> GatewayClockStatus: ...

    async def async_write_gateway_time_settings(
        self, dst_type: int, tz_offset_minutes: int
    ) -> None: ...

    async def async_soft_reboot_gateway(self) -> None: ...

    async def async_abort_gateway_binding(self) -> None: ...

    async def async_write_binding_product_id(self, product_id: int) -> None: ...

    async def async_write_binding_serial(self, serial: int) -> None: ...

    async def async_create_gateway_node(self, slave: int) -> None: ...

    async def async_start_gateway_binding(
        self, slave: int, *, mode: Literal["p2p", "broadcast"]
    ) -> None: ...

    async def async_remove_gateway_node(self, slave: int) -> None: ...

    async def async_read_gateway_binding_status(self) -> int: ...

    async def async_read_unit_received_product_id(self, slave: int) -> int | None: ...

    async def async_read_unit_software_version(self, slave: int) -> int | None: ...

    async def async_read_unit_software_build_date(self, slave: int) -> str | None: ...

    async def async_read_unit_app_setup_code(self, slave: int) -> str | None: ...

    async def async_read_diagnostic_tag(self, room: RoomConfig, tag_id: int) -> int: ...

    def clear_slave_state(self, slave: int) -> None: ...

    def clear_after_gateway_reboot(self) -> None: ...

    async def async_read_room_app_setup_code(self, room: RoomConfig) -> str | None: ...

    async def async_read_external_input_setting(self, room: RoomConfig, key: str) -> int: ...

    async def async_write_external_input_setting(
        self, room: RoomConfig, key: str, value: int
    ) -> int: ...

    def seconds_since_successful_read(self, slave: int) -> float | None: ...

    def read_quarantined(self, slave: int) -> bool: ...

    def transport_diagnostics(self) -> Mapping[str, float | int | None]: ...

    async def discover_gateway_units(
        self, start: int, end: int, *, strict: bool = False
    ) -> list[int]: ...

    async def probe_slave_details(self, slave: int) -> UnitProbeResult: ...

    async def read_room(
        self,
        room: RoomConfig,
        previous_state: RoomState,
        refresh_plan: RefreshPlan,
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> RoomRead: ...

    async def read_balanced_target_readback(self, room: RoomConfig) -> int | None: ...

    async def write_level(
        self,
        room: RoomConfig,
        level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None: ...

    async def write_unbalanced_levels(
        self,
        room: RoomConfig,
        supply_level: int,
        extract_level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None: ...

    async def write_operating_mode(
        self,
        room: RoomConfig,
        operation_mode: str,
        balanced_level: int,
        extract_level: int,
        *,
        clear_intensive: bool = False,
        clear_stale_scheduler: bool = False,
    ) -> None: ...

    async def write_preset_mode(
        self,
        room: RoomConfig,
        preset_mode: str,
        *,
        clear_stale_scheduler: bool = False,
    ) -> None: ...

    async def clear_intensive(
        self,
        room: RoomConfig,
        *,
        base_state: RoomState | None = None,
        clear_stale_scheduler: bool = False,
    ) -> None: ...

    async def write_time_program(
        self,
        room: RoomConfig,
        enabled: bool,
        *,
        clear_stale_intensive: bool = False,
    ) -> None: ...

    async def write_control_setting(
        self, room: RoomConfig, setting_key: str, value: int
    ) -> int: ...

    def staged_tag_id(self, slave: int) -> int | None: ...

    async def read_device_setting(self, room: RoomConfig, tag_id: int) -> DeviceSettingValue: ...

    async def write_device_setting(
        self, room: RoomConfig, tag_id: int, value: DeviceSettingValue
    ) -> DeviceSettingValue: ...

    async def read_schedule_slot(
        self, room: RoomConfig, slot: int
    ) -> ScheduleSwitchPoint | None: ...

    async def add_schedule_point(self, room: RoomConfig, point: ScheduleSwitchPoint) -> None: ...

    async def edit_schedule_point(
        self,
        room: RoomConfig,
        slot: int,
        point: ScheduleSwitchPoint,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> None: ...

    async def delete_schedule_point(
        self,
        room: RoomConfig,
        slot: int,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> None: ...

    async def clear_schedule(self, room: RoomConfig) -> None: ...

    def update_request_rate(self, max_requests_per_second: float) -> None: ...

    def shutdown(self) -> None: ...
