"""Sensor entities for Meltem units.

This platform exposes read-only measurements. Which sensors a unit gets follows
from the profile selected for it during setup.
"""

# Home Assistant types entity state as cached_property; like Home Assistant Core,
# these entities override it with plain properties computed from coordinator data.
# pyright: reportIncompatibleVariableOverride=false
from __future__ import annotations

import asyncio
import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from operator import attrgetter
from typing import TypeIs

from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntity,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import (
    PERCENTAGE,
    SIGNAL_STRENGTH_DECIBELS_MILLIWATT,
    EntityCategory,
    UnitOfDensity,
    UnitOfPower,
    UnitOfRatio,
    UnitOfTemperature,
    UnitOfTime,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MeltemDataUpdateCoordinator
from .entity import (
    MeltemEntity,
    MeltemGatewayBaseEntity,
    MeltemGatewayEntity,
    MeltemRoomDiagnosticEntity,
    async_add_room_entities,
    gateway_has_entity,
    room_has_entity,
)
from .environment import (
    room_heat_loss_power,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
    room_heat_recovery_power,
)
from .gateway_connection import gateway_connection_from_data
from .modbus_helpers import MeltemModbusError
from .models import (
    GatewayRfStatistics,
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
)
from .thermal_energy import (
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    THERMAL_ENERGY_DESCRIPTIONS,
    MeltemGatewayHeatRecoveryEnergySensor,
    MeltemHeatRecoveryEnergySensor,
)

_LOGGER = logging.getLogger(__name__)


@dataclass(frozen=True, kw_only=True)
class MeltemSensorDescription(SensorEntityDescription):
    """Describe a Meltem sensor."""

    value_fn: Callable[[RoomState], int | float | None] | None = None
    extra_state_attributes_fn: Callable[[RoomState], Mapping[str, object] | None] | None = None
    extra_read_groups: tuple[str, ...] = ()
    requires_room_available: bool = True


MODBUS_SLAVE_ID_DESCRIPTION = SensorEntityDescription(
    key="modbus_slave_id",
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)

MODBUS_DEVICE_PATH_DESCRIPTION = SensorEntityDescription(
    key="modbus_device_path",
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)

APP_SETUP_CODE_DESCRIPTION = SensorEntityDescription(
    key="app_setup_code",
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)


@dataclass(frozen=True, kw_only=True)
class MeltemGatewaySensorDescription(SensorEntityDescription):
    """Describe a locally derived or on-demand gateway diagnostic."""

    value_fn: Callable[[MeltemDataUpdateCoordinator], int | float | datetime | None]
    extra_state_attributes_fn: (
        Callable[[MeltemDataUpdateCoordinator], Mapping[str, object] | None] | None
    ) = None
    optional_read_key: str | None = None
    entity_category: EntityCategory | None = EntityCategory.DIAGNOSTIC
    entity_registry_enabled_default: bool = False


@dataclass(frozen=True, kw_only=True)
class MeltemGatewayAggregateSensorDescription(SensorEntityDescription):
    """Describe a house-wide gateway aggregate derived from all capable units."""

    aggregate_key: str
    entity_category: EntityCategory | None = None
    entity_registry_enabled_default: bool = True


@dataclass(frozen=True)
class _GatewayAggregate:
    value: int | float | None
    attributes: dict[str, object]


@dataclass(frozen=True, slots=True)
class _GatewayAggregateSpec:
    read_groups: tuple[str, ...]
    room_value: Callable[[RoomConfig, RoomState], int | float | None]
    only_supported_entity: str | None = None


def _is_int(value: object) -> TypeIs[int]:
    return isinstance(value, int) and not isinstance(value, bool)


def _int_field(room: RoomConfig, state: RoomState, key: str) -> int | None:
    if not room.supports(key):
        return None
    value = getattr(state, key, None)
    return value if _is_int(value) else None


def _room_airflow_delta(room: RoomConfig, state: RoomState) -> int | None:
    supply = _int_field(room, state, "supply_air_flow")
    extract = _int_field(room, state, "extract_air_flow")
    return None if supply is None or extract is None else supply - extract


_GATEWAY_AGGREGATE_SPECS: dict[str, _GatewayAggregateSpec] = {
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


def _gateway_aggregate(coordinator: MeltemDataUpdateCoordinator, key: str) -> _GatewayAggregate:
    spec = _GATEWAY_AGGREGATE_SPECS[key]
    update_ok = coordinator.last_update_success
    values: list[int | float] = []
    unknown_units: dict[str, str] = {}
    for room in coordinator.rooms:
        if spec.only_supported_entity is not None and not room_has_entity(
            room, spec.only_supported_entity
        ):
            continue
        state = coordinator.safe_data.get(room.key)
        value = None if state is None else spec.room_value(room, state)
        if (
            not update_ok
            or value is None
            or not coordinator.room_available(room.key)
            or not all(
                coordinator.read_group_available(room.key, group) for group in spec.read_groups
            )
        ):
            unknown_units[room.key] = coordinator.unit_display_name(room)
            continue
        values.append(value)
    complete = bool(values) and not unknown_units
    return _GatewayAggregate(
        sum(values) if complete else None,
        {"complete": complete, "unknown_units": unknown_units},
    )


def _gateway_transport_sample_attributes(
    coordinator: MeltemDataUpdateCoordinator,
) -> dict[str, object]:
    diagnostics = coordinator.client.transport_diagnostics()
    return {
        "sample_count": diagnostics["request_sample_count"],
        "window_seconds": diagnostics["request_window_seconds"],
    }


def _gateway_last_answer(coordinator: MeltemDataUpdateCoordinator) -> datetime | None:
    timestamp = coordinator.client.transport_diagnostics()["last_answer_timestamp"]
    return None if timestamp is None else datetime.fromtimestamp(timestamp, tz=UTC)


def _gateway_uptime_days(coordinator: MeltemDataUpdateCoordinator) -> float | None:
    uptime = coordinator.optional_gateway_value("uptime")
    return None if not isinstance(uptime, int) else uptime / 86_400


def _gateway_utc_clock(coordinator: MeltemDataUpdateCoordinator) -> datetime | None:
    clock = coordinator.optional_gateway_value("utc_clock")
    return clock if isinstance(clock, datetime) else None


def _gateway_connected_devices(coordinator: MeltemDataUpdateCoordinator) -> int | None:
    count = coordinator.optional_gateway_value("connected_devices")
    return count if isinstance(count, int) else None


def _gateway_rf_value(coordinator: MeltemDataUpdateCoordinator, key: str) -> int | float | None:
    statistics = coordinator.optional_gateway_value("rf_statistics")
    if not isinstance(statistics, GatewayRfStatistics):
        return None
    value: int | float | None = getattr(statistics, key)
    return value


GATEWAY_SENSOR_DESCRIPTIONS: tuple[MeltemGatewaySensorDescription, ...] = (
    MeltemGatewaySensorDescription(
        key="gateway_uptime",
        optional_read_key="uptime",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.DAYS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        value_fn=_gateway_uptime_days,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_utc_clock",
        optional_read_key="utc_clock",
        device_class=SensorDeviceClass.TIMESTAMP,
        value_fn=_gateway_utc_clock,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_connected_devices",
        optional_read_key="connected_devices",
        entity_registry_enabled_default=True,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=_gateway_connected_devices,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_messages_current_hour",
        optional_read_key="rf_statistics",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda coordinator: _gateway_rf_value(coordinator, "messages_current_hour"),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_messages_previous_hour",
        optional_read_key="rf_statistics",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda coordinator: _gateway_rf_value(coordinator, "messages_previous_hour"),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_load_current_hour",
        optional_read_key="rf_statistics",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda coordinator: _gateway_rf_value(coordinator, "load_current_hour"),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_load_previous_hour",
        optional_read_key="rf_statistics",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        value_fn=lambda coordinator: _gateway_rf_value(coordinator, "load_previous_hour"),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_response_time",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.MILLISECONDS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda coordinator: coordinator.client.transport_diagnostics()[
            "mean_response_time_ms"
        ],
        extra_state_attributes_fn=_gateway_transport_sample_attributes,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_success_rate",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        value_fn=lambda coordinator: coordinator.client.transport_diagnostics()[
            "request_success_rate"
        ],
        extra_state_attributes_fn=_gateway_transport_sample_attributes,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_last_answer",
        device_class=SensorDeviceClass.TIMESTAMP,
        value_fn=_gateway_last_answer,
    ),
)

GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS: tuple[MeltemGatewayAggregateSensorDescription, ...] = (
    MeltemGatewayAggregateSensorDescription(
        key="gateway_supply_air_flow",
        aggregate_key="supply_air_flow",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
        state_class=SensorStateClass.MEASUREMENT,
    ),
    MeltemGatewayAggregateSensorDescription(
        key="gateway_extract_air_flow",
        aggregate_key="extract_air_flow",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
        state_class=SensorStateClass.MEASUREMENT,
    ),
    MeltemGatewayAggregateSensorDescription(
        key="gateway_airflow_delta",
        aggregate_key="airflow_delta",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    MeltemGatewayAggregateSensorDescription(
        key="gateway_heat_recovery_power",
        aggregate_key="heat_recovery_power",
        entity_registry_enabled_default=False,
        device_class=SensorDeviceClass.POWER,
        native_unit_of_measurement=UnitOfPower.WATT,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
    MeltemGatewayAggregateSensorDescription(
        key="gateway_heat_loss_power",
        aggregate_key="heat_loss_power",
        entity_registry_enabled_default=False,
        device_class=SensorDeviceClass.POWER,
        native_unit_of_measurement=UnitOfPower.WATT,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
    ),
)

CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS: tuple[SensorEntityDescription, ...] = tuple(
    SensorEntityDescription(
        key=key,
        state_class=SensorStateClass.TOTAL_INCREASING,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        suggested_display_precision=0,
    )
    for key in (
        "gateway_modbus_attempts_total",
        "gateway_modbus_failures_total",
        "gateway_link_recycles_total",
        "gateway_failed_read_groups_total",
        "gateway_write_issues_total",
    )
)


SENSOR_DESCRIPTIONS: tuple[MeltemSensorDescription, ...] = (
    MeltemSensorDescription(
        key="airflow_balance",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
        value_fn=lambda state: (
            state.supply_air_flow - state.extract_air_flow
            if state.supply_air_flow is not None and state.extract_air_flow is not None
            else None
        ),
    ),
    MeltemSensorDescription(
        key="exhaust_temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        suggested_display_precision=1,
    ),
    MeltemSensorDescription(
        key="outdoor_air_temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        suggested_display_precision=1,
    ),
    MeltemSensorDescription(
        key="extract_air_temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        suggested_display_precision=1,
    ),
    MeltemSensorDescription(
        key="supply_air_temperature",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        suggested_display_precision=1,
    ),
    MeltemSensorDescription(
        key="humidity_extract_air",
        device_class=SensorDeviceClass.HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
    ),
    MeltemSensorDescription(
        key="humidity_supply_air",
        device_class=SensorDeviceClass.HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
    ),
    MeltemSensorDescription(
        key="absolute_humidity_extract_air",
        device_class=SensorDeviceClass.ABSOLUTE_HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfDensity.GRAMS_PER_CUBIC_METER,
        suggested_display_precision=1,
        entity_registry_enabled_default=False,
        extra_read_groups=("temperature",),
    ),
    MeltemSensorDescription(
        key="absolute_humidity_supply_air",
        device_class=SensorDeviceClass.ABSOLUTE_HUMIDITY,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfDensity.GRAMS_PER_CUBIC_METER,
        suggested_display_precision=1,
        entity_registry_enabled_default=False,
        extra_read_groups=("temperature",),
    ),
    MeltemSensorDescription(
        key="heat_recovery_efficiency",
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=PERCENTAGE,
        suggested_display_precision=1,
        extra_read_groups=("flow",),
        value_fn=room_heat_recovery_efficiency,
        extra_state_attributes_fn=lambda state: {
            "calculation_status": room_heat_recovery_efficiency_status(state)
        },
    ),
    MeltemSensorDescription(
        key="heat_recovery_power",
        device_class=SensorDeviceClass.POWER,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfPower.WATT,
        suggested_display_precision=0,
        entity_registry_enabled_default=False,
        extra_read_groups=("flow",),
        value_fn=room_heat_recovery_power,
    ),
    MeltemSensorDescription(
        key="heat_loss_power",
        device_class=SensorDeviceClass.POWER,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfPower.WATT,
        suggested_display_precision=0,
        entity_registry_enabled_default=False,
        extra_read_groups=("flow",),
        value_fn=room_heat_loss_power,
    ),
    MeltemSensorDescription(
        key="co2_extract_air",
        device_class=SensorDeviceClass.CO2,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfRatio.PARTS_PER_MILLION,
    ),
    # The app's register map is the only source for the next two; no reading
    # from a sensor-equipped unit has been captured yet (docs/dev/MELTEM.md).
    MeltemSensorDescription(
        key="co2_supply_air",
        device_class=SensorDeviceClass.CO2,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfRatio.PARTS_PER_MILLION,
        entity_registry_enabled_default=False,
    ),
    MeltemSensorDescription(
        key="voc_extract_air",
        device_class=SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfRatio.PARTS_PER_MILLION,
        entity_registry_enabled_default=False,
    ),
    MeltemSensorDescription(
        key="voc_supply_air",
        device_class=SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfRatio.PARTS_PER_MILLION,
    ),
    MeltemSensorDescription(
        key="extract_air_flow",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
    ),
    MeltemSensorDescription(
        key="supply_air_flow",
        device_class=SensorDeviceClass.VOLUME_FLOW_RATE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
    ),
    MeltemSensorDescription(
        key="days_until_filter_change",
        device_class=SensorDeviceClass.DURATION,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTime.DAYS,
        entity_category=EntityCategory.DIAGNOSTIC,
    ),
    MeltemSensorDescription(
        key="operating_hours",
        device_class=SensorDeviceClass.DURATION,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfTime.HOURS,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
    ),
    MeltemSensorDescription(
        key="fan_motor_hours",
        device_class=SensorDeviceClass.DURATION,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfTime.HOURS,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
    ),
    MeltemSensorDescription(
        key="rf_last_seen_age_seconds",
        device_class=SensorDeviceClass.DURATION,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTime.SECONDS,
        suggested_display_precision=0,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        requires_room_available=False,
    ),
    MeltemSensorDescription(
        key="rf_signal_strength",
        device_class=SensorDeviceClass.SIGNAL_STRENGTH,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=SIGNAL_STRENGTH_DECIBELS_MILLIWATT,
        suggested_display_precision=0,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        requires_room_available=False,
    ),
)

ROOM_DIAGNOSTIC_DESCRIPTIONS: tuple[SensorEntityDescription, ...] = (
    SensorEntityDescription(
        key="last_successful_update",
        device_class=SensorDeviceClass.TIMESTAMP,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
    ),
)


# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem sensor entities."""

    coordinator = entry.runtime_data.coordinator

    entities: list[SensorEntity] = [MeltemModbusDevicePathSensor(entry)]
    entities.extend(
        MeltemGatewayDiagnosticSensor(coordinator, entry.entry_id, description)
        for description in GATEWAY_SENSOR_DESCRIPTIONS
        if gateway_has_entity(coordinator.rooms, description.key)
    )
    entities.extend(
        MeltemGatewayAggregateSensor(coordinator, entry.entry_id, description)
        for description in GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS
        if gateway_has_entity(coordinator.rooms, description.key)
    )
    entities.extend(
        MeltemGatewayHeatRecoveryEnergySensor(coordinator, entry.entry_id, description)
        for description in GATEWAY_THERMAL_ENERGY_DESCRIPTIONS
        if gateway_has_entity(coordinator.rooms, description.key)
    )
    entities.extend(
        MeltemCumulativeGatewayDiagnosticSensor(coordinator, entry.entry_id, description)
        for description in CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS
    )
    async_add_entities(entities)

    def entities_of(room: RoomConfig) -> list[SensorEntity]:
        room_entities: list[SensorEntity] = []
        if room_has_entity(room, MODBUS_SLAVE_ID_DESCRIPTION.key):
            room_entities.append(MeltemModbusSlaveSensor(coordinator, room))
        if room_has_entity(room, APP_SETUP_CODE_DESCRIPTION.key):
            room_entities.append(MeltemRoomAppSetupCodeSensor(coordinator, room))
        room_entities.extend(
            MeltemSensorEntity(coordinator, room, description)
            for description in SENSOR_DESCRIPTIONS
            if room_has_entity(room, description.key)
        )
        room_entities.extend(
            MeltemHeatRecoveryEnergySensor(coordinator, room, description)
            for description in THERMAL_ENERGY_DESCRIPTIONS
            if room_has_entity(room, description.key)
        )
        room_entities.extend(
            MeltemRoomDiagnosticSensor(coordinator, room, description)
            for description in ROOM_DIAGNOSTIC_DESCRIPTIONS
            if room_has_entity(room, description.key)
        )
        return room_entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class MeltemSensorEntity(MeltemEntity, SensorEntity):
    """Representation of one Meltem sensor."""

    entity_description: MeltemSensorDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: MeltemSensorDescription,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description
        self._requires_room_available = description.requires_room_available
        self._extra_read_groups = description.extra_read_groups
        self._value_fn: Callable[[RoomState], int | float | None] = (
            description.value_fn or attrgetter(description.key)
        )

    @property
    def native_value(self) -> int | float | None:
        return self._value_fn(self.room_state)

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        if self.entity_description.extra_state_attributes_fn is None:
            return None
        return self.entity_description.extra_state_attributes_fn(self.room_state)


class MeltemRoomDiagnosticSensor(MeltemRoomDiagnosticEntity, SensorEntity):
    """Expose the last successful room read through outages."""

    entity_description: SensorEntityDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: SensorEntityDescription,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description

    @property
    def native_value(self) -> datetime | None:
        return self.coordinator.last_successful_room_update(self.room.key)


class MeltemRoomAppSetupCodeSensor(MeltemEntity, SensorEntity):
    """Read the app setup code once, only while the diagnostic is enabled."""

    entity_description = APP_SETUP_CODE_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)
        self._setup_code: str | None = room.app_setup_code

    @property
    def available(self) -> bool:
        return True

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        task = self.hass.async_create_task(self._async_read_setup_code(), "Meltem app setup code")

        def cancel_setup_code_read() -> None:
            task.cancel()

        self.async_on_remove(cancel_setup_code_read)

    async def _async_read_setup_code(self) -> None:
        try:
            setup_code = await self.coordinator.async_read_room_app_setup_code(self.room.key)
        except asyncio.CancelledError:
            raise
        except MeltemModbusError as err:
            _LOGGER.debug("Optional app setup code read failed for %s: %s", self.room.key, err)
            return
        if setup_code is not None or self._setup_code is None:
            self._setup_code = setup_code
        self.async_write_ha_state()

    @property
    def native_value(self) -> str | None:
        return self._setup_code


class MeltemGatewayDiagnosticSensor(MeltemGatewayEntity, SensorEntity):
    """Expose local diagnostics and optionally polled gateway registers."""

    entity_description: MeltemGatewaySensorDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        entry_id: str,
        description: MeltemGatewaySensorDescription,
    ) -> None:
        super().__init__(coordinator, entry_id, description.key)
        self.entity_description = description

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        if (read_key := self.entity_description.optional_read_key) is not None:
            consumer = self.entity_description.key
            self.coordinator.set_optional_gateway_read_enabled(read_key, consumer, True)
            self.async_on_remove(
                lambda: self.coordinator.set_optional_gateway_read_enabled(
                    read_key, consumer, False
                )
            )

    @property
    def available(self) -> bool:
        if self.entity_description.optional_read_key is not None:
            return self.native_value is not None
        return super().available

    @property
    def native_value(self) -> int | float | datetime | None:
        return self.entity_description.value_fn(self.coordinator)

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        if self.entity_description.extra_state_attributes_fn is None:
            return None
        return self.entity_description.extra_state_attributes_fn(self.coordinator)


class MeltemGatewayAggregateSensor(MeltemGatewayEntity, SensorEntity):
    """Expose a house-wide aggregate summed across all capable units."""

    entity_description: MeltemGatewayAggregateSensorDescription
    _unrecorded_attributes = frozenset({"unknown_units"})

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        entry_id: str,
        description: MeltemGatewayAggregateSensorDescription,
    ) -> None:
        super().__init__(coordinator, entry_id, description.key)
        self.entity_description = description
        self._cached_aggregate: _GatewayAggregate | None = None

    def _aggregate(self) -> _GatewayAggregate:
        if self._cached_aggregate is not None:
            return self._cached_aggregate
        return _gateway_aggregate(self.coordinator, self.entity_description.aggregate_key)

    @callback
    def _async_write_ha_state(self) -> None:
        self._cached_aggregate = _gateway_aggregate(
            self.coordinator, self.entity_description.aggregate_key
        )
        try:
            super()._async_write_ha_state()
        finally:
            self._cached_aggregate = None

    @property
    def native_value(self) -> int | float | None:
        return self._aggregate().value

    @property
    def extra_state_attributes(self) -> Mapping[str, object]:
        return self._aggregate().attributes


class MeltemCumulativeGatewayDiagnosticSensor(MeltemGatewayBaseEntity, SensorEntity):
    """Expose persisted counters without writing a recorder state per Modbus job."""

    _unrecorded_attributes = frozenset(
        {
            "failures_by_category",
            "successful_attempts",
            "by_room_and_group",
            "by_room_category_and_command",
        }
    )

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        entry_id: str,
        description: SensorEntityDescription,
    ) -> None:
        super().__init__(entry_id, description.key)
        self.coordinator = coordinator
        self.entity_description = description
        self._last_reported_signature: tuple[int, str | None] | None = None

    def _signature(self) -> tuple[int, str | None]:
        diagnostics = self.coordinator.cumulative_diagnostics
        return (
            self.native_value,
            None if diagnostics is None else diagnostics.period_started_at,
        )

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self._last_reported_signature = self._signature()
        self.async_on_remove(
            self.coordinator.async_add_cumulative_diagnostic_listener(
                self._async_refresh_if_changed
            )
        )

    @callback
    def _async_refresh_if_changed(self) -> None:
        signature = self._signature()
        if signature == self._last_reported_signature:
            return
        self._last_reported_signature = signature
        self.async_write_ha_state()

    @property
    def native_value(self) -> int:
        diagnostics = self.coordinator.cumulative_diagnostics
        if diagnostics is None:
            return 0
        return diagnostics.sensor_value(self.entity_description.key)

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        diagnostics = self.coordinator.cumulative_diagnostics
        if diagnostics is None:
            return None
        return diagnostics.sensor_attributes(self.entity_description.key)


class MeltemModbusSlaveSensor(MeltemEntity, SensorEntity):
    """Representation of one room's configured Modbus slave ID."""

    entity_description = MODBUS_SLAVE_ID_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, MODBUS_SLAVE_ID_DESCRIPTION.key)
        self._attr_native_value = room.slave

    @property
    def available(self) -> bool:
        return True


class MeltemModbusDevicePathSensor(MeltemGatewayBaseEntity, SensorEntity):
    """Representation of the gateway connection for one config entry."""

    entity_description = MODBUS_DEVICE_PATH_DESCRIPTION

    def __init__(self, entry: MeltemIntegrationConfigEntry) -> None:
        super().__init__(entry.entry_id, self.entity_description.key)
        self._attr_native_value = gateway_connection_from_data(entry.data).unique_id
