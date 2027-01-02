"""Sensor entities for Meltem units.

This platform exposes read-only measurements. Which sensors a unit gets follows
from the profile selected for it during setup.
"""

from __future__ import annotations

import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass
from datetime import UTC, datetime
from operator import attrgetter
from typing import Final, Literal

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
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util import dt as dt_util

from .coercion import opt_int_or_none, opt_str
from .const import GATEWAY_REQUIRED_ROOM_ENTITY
from .coordinator import MeltemDataUpdateCoordinator
from .coordinator import building_physics as _building_physics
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
    MoldRiskAssessment,
    room_air_change_rate,
    room_dew_point,
    room_heat_loss_power,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
    room_heat_recovery_power,
)
from .gateway_connection import gateway_connection_from_data
from .gateway_pairing import evaluate_gateway_clock
from .modbus_helpers import MeltemModbusError
from .models import (
    GatewayClockStatus,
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
from .units import GatewayAggregate, GatewayAggregateKey, gateway_aggregate
from .ventilation_concept import VentilationConceptEvaluation

__all__ = [
    "AIR_CHANGE_RATE_DESCRIPTION",
    "APP_SETUP_CODE_DESCRIPTION",
    "CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS",
    "GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS",
    "GATEWAY_CLOCK_STATUS_OPTIONS",
    "GATEWAY_DIN_COVERAGE_DESCRIPTION",
    "GATEWAY_SENSOR_DESCRIPTIONS",
    "LAST_FILTER_CHANGE_DESCRIPTION",
    "MODBUS_DEVICE_PATH_DESCRIPTION",
    "MODBUS_SLAVE_ID_DESCRIPTION",
    "MOLD_RISK_DESCRIPTION",
    "PARALLEL_UPDATES",
    "ROOM_DIAGNOSTIC_DESCRIPTIONS",
    "SENSOR_DESCRIPTIONS",
    "MeltemAirChangeRateSensor",
    "MeltemCumulativeGatewayDiagnosticSensor",
    "MeltemGatewayAggregateSensor",
    "MeltemGatewayAggregateSensorDescription",
    "MeltemGatewayDiagnosticSensor",
    "MeltemGatewayDinCoverageSensor",
    "MeltemGatewaySensorDescription",
    "MeltemLastFilterChangeSensor",
    "MeltemModbusDevicePathSensor",
    "MeltemModbusSlaveSensor",
    "MeltemMoldRiskSensor",
    "MeltemRoomAppSetupCodeSensor",
    "MeltemRoomDiagnosticSensor",
    "MeltemSensorDescription",
    "MeltemSensorEntity",
    "async_setup_entry",
]

_LOGGER = logging.getLogger(__name__)
_SECONDS_PER_DAY: Final = 86_400
GATEWAY_CLOCK_STATUS_OPTIONS: Final[list[str]] = [
    "synced",
    "no_ntp",
    "tz_mismatch",
    "clock_drift",
]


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

MOLD_RISK_DESCRIPTION = SensorEntityDescription(
    key="mold_risk",
    device_class=SensorDeviceClass.ENUM,
    options=["low", "elevated", "high"],
    state_class=None,
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)

AIR_CHANGE_RATE_DESCRIPTION = SensorEntityDescription(
    key="air_change_rate",
    native_unit_of_measurement="h⁻¹",
    state_class=SensorStateClass.MEASUREMENT,
    suggested_display_precision=2,
    entity_registry_enabled_default=False,
)

GATEWAY_DIN_COVERAGE_DESCRIPTION = SensorEntityDescription(
    key="gateway_din_ventilation_coverage",
    native_unit_of_measurement=PERCENTAGE,
    state_class=SensorStateClass.MEASUREMENT,
    suggested_display_precision=0,
    entity_registry_enabled_default=False,
)

LAST_FILTER_CHANGE_DESCRIPTION = SensorEntityDescription(
    key="last_filter_change",
    device_class=SensorDeviceClass.TIMESTAMP,
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)


@dataclass(frozen=True, slots=True)
class _GatewayDiagnosticState:
    """Snapshot of one gateway diagnostic sensor's value and attributes."""

    value: int | float | str | datetime | None
    attributes: Mapping[str, object] | None = None


@dataclass(frozen=True, kw_only=True)
class MeltemGatewaySensorDescription(SensorEntityDescription):
    """Describe a locally derived or on-demand gateway diagnostic."""

    state_fn: Callable[[MeltemDataUpdateCoordinator], _GatewayDiagnosticState]
    optional_read_key: str | None = None
    requires_gateway_available: bool = False
    entity_category: EntityCategory | None = EntityCategory.DIAGNOSTIC
    entity_registry_enabled_default: bool = False


@dataclass(frozen=True, kw_only=True)
class MeltemGatewayAggregateSensorDescription(SensorEntityDescription):
    """Describe a house-wide gateway aggregate derived from all capable units."""

    aggregate_key: GatewayAggregateKey
    entity_category: EntityCategory | None = None
    entity_registry_enabled_default: bool = True


def _gateway_transport_metric(
    value_key: Literal["mean_response_time_ms", "request_success_rate"],
) -> Callable[[MeltemDataUpdateCoordinator], _GatewayDiagnosticState]:
    def _read(coordinator: MeltemDataUpdateCoordinator) -> _GatewayDiagnosticState:
        diagnostics = coordinator.client.transport_diagnostics()
        return _GatewayDiagnosticState(
            diagnostics.get(value_key),
            {
                "sample_count": diagnostics.get("request_sample_count"),
                "window_seconds": diagnostics.get("request_window_seconds"),
            },
        )

    return _read


def _gateway_last_answer(coordinator: MeltemDataUpdateCoordinator) -> _GatewayDiagnosticState:
    timestamp = coordinator.client.transport_diagnostics().get("last_answer_timestamp")
    return _GatewayDiagnosticState(
        None if timestamp is None else datetime.fromtimestamp(timestamp, tz=UTC)
    )


def _gateway_uptime_days(coordinator: MeltemDataUpdateCoordinator) -> _GatewayDiagnosticState:
    uptime = opt_int_or_none(coordinator.optional_gateway_value("uptime"))
    return _GatewayDiagnosticState(None if uptime is None else uptime / _SECONDS_PER_DAY)


def _gateway_utc_clock(coordinator: MeltemDataUpdateCoordinator) -> _GatewayDiagnosticState:
    clock = coordinator.optional_gateway_value("utc_clock")
    return _GatewayDiagnosticState(clock if isinstance(clock, datetime) else None)


def _gateway_clock_status(coordinator: MeltemDataUpdateCoordinator) -> _GatewayDiagnosticState:
    clock_status = coordinator.gateway_clock_status
    if not isinstance(clock_status, GatewayClockStatus):
        return _GatewayDiagnosticState(None)
    tz_name = opt_str(getattr(coordinator.hass.config, "time_zone", None)) or "UTC"
    sampled_at = coordinator.gateway_clock_read_at_utc
    try:
        evaluation = evaluate_gateway_clock(
            clock_status,
            tz_name=tz_name,
            now_utc=dt_util.utcnow(),
            sampled_at_utc=sampled_at if isinstance(sampled_at, datetime) else None,
        )
    except ValueError:
        return _GatewayDiagnosticState(
            None,
            {
                "drift_seconds": None,
                "dst_type": clock_status.dst_type,
                "tz_offset_minutes": clock_status.tz_offset_minutes,
                "expected_dst_type": None,
                "expected_tz_offset_minutes": None,
                "dst_rule_supported": False,
            },
        )
    return _GatewayDiagnosticState(
        evaluation.state,
        {
            "drift_seconds": evaluation.drift_seconds,
            "dst_type": clock_status.dst_type,
            "tz_offset_minutes": clock_status.tz_offset_minutes,
            "expected_dst_type": evaluation.expected.dst_type,
            "expected_tz_offset_minutes": evaluation.expected.tz_offset_minutes,
            "dst_rule_supported": evaluation.dst_rule_supported,
        },
    )


def _gateway_connected_devices(
    coordinator: MeltemDataUpdateCoordinator,
) -> _GatewayDiagnosticState:
    return _GatewayDiagnosticState(
        opt_int_or_none(coordinator.optional_gateway_value("connected_devices"))
    )


def _gateway_rf_state(
    getter: Callable[[GatewayRfStatistics], int | float | None],
) -> Callable[[MeltemDataUpdateCoordinator], _GatewayDiagnosticState]:
    def _read(coordinator: MeltemDataUpdateCoordinator) -> _GatewayDiagnosticState:
        statistics = coordinator.optional_gateway_value("rf_statistics")
        return _GatewayDiagnosticState(
            getter(statistics) if isinstance(statistics, GatewayRfStatistics) else None
        )

    return _read


def _room_airflow_balance(state: RoomState) -> int | None:
    if state.supply_air_flow is None or state.extract_air_flow is None:
        return None
    return state.supply_air_flow - state.extract_air_flow


GATEWAY_SENSOR_DESCRIPTIONS: tuple[MeltemGatewaySensorDescription, ...] = (
    MeltemGatewaySensorDescription(
        key="gateway_uptime",
        optional_read_key="uptime",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.DAYS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=1,
        state_fn=_gateway_uptime_days,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_utc_clock",
        optional_read_key="utc_clock",
        device_class=SensorDeviceClass.TIMESTAMP,
        state_fn=_gateway_utc_clock,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_clock_status",
        device_class=SensorDeviceClass.ENUM,
        options=GATEWAY_CLOCK_STATUS_OPTIONS,
        state_class=None,
        requires_gateway_available=True,
        state_fn=_gateway_clock_status,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_connected_devices",
        optional_read_key="connected_devices",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        state_fn=_gateway_connected_devices,
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_messages_current_hour",
        optional_read_key="rf_statistics",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        state_fn=_gateway_rf_state(lambda stats: stats.messages_current_hour),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_messages_previous_hour",
        optional_read_key="rf_statistics",
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        state_fn=_gateway_rf_state(lambda stats: stats.messages_previous_hour),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_load_current_hour",
        optional_read_key="rf_statistics",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        state_fn=_gateway_rf_state(lambda stats: stats.load_current_hour),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_rf_load_previous_hour",
        optional_read_key="rf_statistics",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=2,
        state_fn=_gateway_rf_state(lambda stats: stats.load_previous_hour),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_response_time",
        device_class=SensorDeviceClass.DURATION,
        native_unit_of_measurement=UnitOfTime.MILLISECONDS,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        state_fn=_gateway_transport_metric("mean_response_time_ms"),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_success_rate",
        native_unit_of_measurement=PERCENTAGE,
        state_class=SensorStateClass.MEASUREMENT,
        suggested_display_precision=0,
        state_fn=_gateway_transport_metric("request_success_rate"),
    ),
    MeltemGatewaySensorDescription(
        key="gateway_last_answer",
        device_class=SensorDeviceClass.TIMESTAMP,
        state_fn=_gateway_last_answer,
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
        entity_registry_enabled_default=False,
        value_fn=_room_airflow_balance,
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
        key="dew_point_extract_air",
        device_class=SensorDeviceClass.TEMPERATURE,
        state_class=SensorStateClass.MEASUREMENT,
        native_unit_of_measurement=UnitOfTemperature.CELSIUS,
        suggested_display_precision=1,
        entity_registry_enabled_default=False,
        extra_read_groups=("temperature",),
        value_fn=room_dew_point,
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
    if gateway_has_entity(coordinator.rooms, GATEWAY_DIN_COVERAGE_DESCRIPTION.key):
        entities.append(MeltemGatewayDinCoverageSensor(coordinator, entry.entry_id))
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
        if room_has_entity(room, MOLD_RISK_DESCRIPTION.key):
            room_entities.append(MeltemMoldRiskSensor(coordinator, room))
        if room_has_entity(room, AIR_CHANGE_RATE_DESCRIPTION.key):
            room_entities.append(MeltemAirChangeRateSensor(coordinator, room))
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
        if room_has_entity(room, LAST_FILTER_CHANGE_DESCRIPTION.key):
            room_entities.append(MeltemLastFilterChangeSensor(coordinator, room))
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


class _MeltemStaticRoomSensor(MeltemEntity, SensorEntity):
    """Room diagnostic sensor whose value is not driven by periodic room polls."""

    @property
    def available(self) -> bool:
        return True

    async def async_added_to_hass(self) -> None:
        """Skip subscribing to periodic room polls."""
        await SensorEntity.async_added_to_hass(self)


class MeltemLastFilterChangeSensor(_MeltemStaticRoomSensor):
    """Expose the timestamp of the most recent auto-detected filter change."""

    entity_description = LAST_FILTER_CHANGE_DESCRIPTION
    _unrecorded_attributes = frozenset(
        {"previous_remaining_days", "new_remaining_days", "history_count"}
    )

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            self.coordinator.async_add_filter_maintenance_listener(self._handle_filter_update)
        )

    @callback
    def _handle_filter_update(self) -> None:
        self.async_write_ha_state()

    @property
    def native_value(self) -> datetime | None:
        store = self.coordinator.filter_maintenance
        return store.last_change_datetime(self.room.key) if store is not None else None

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        store = self.coordinator.filter_maintenance
        if store is None or (last := store.last_change(self.room.key)) is None:
            return None
        return {
            "previous_remaining_days": last.previous_remaining_days,
            "new_remaining_days": last.new_remaining_days,
            "history_count": len(store.history(self.room.key)),
        }


class MeltemRoomAppSetupCodeSensor(_MeltemStaticRoomSensor):
    """Read the app setup code once, only while the diagnostic is enabled."""

    entity_description = APP_SETUP_CODE_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)
        self._setup_code: str | None = room.app_setup_code
        self._removed = False

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self._removed = False
        task = self.hass.async_create_task(self._async_read_setup_code(), "Meltem app setup code")

        @callback
        def cancel_setup_code_read() -> None:
            self._removed = True
            task.cancel()

        self.async_on_remove(cancel_setup_code_read)

    async def _async_read_setup_code(self) -> None:
        try:
            setup_code = await self.coordinator.async_read_room_app_setup_code(self.room.key)
        except MeltemModbusError as err:
            _LOGGER.debug("Optional app setup code read failed for %s: %s", self.room.key, err)
            return
        if self._removed or setup_code is None or setup_code == self._setup_code:
            return
        self._setup_code = setup_code
        self.async_write_ha_state()

    @property
    def native_value(self) -> str | None:
        return self._setup_code


class MeltemGatewayDiagnosticSensor(MeltemGatewayEntity, SensorEntity):
    """Expose local diagnostics and optionally polled gateway registers."""

    entity_description: MeltemGatewaySensorDescription
    # Rolling-window sample counts and clock drift metadata need not be stored in recorder.
    _unrecorded_attributes = frozenset(
        {
            "sample_count",
            "window_seconds",
            "drift_seconds",
            "dst_type",
            "tz_offset_minutes",
            "expected_dst_type",
            "expected_tz_offset_minutes",
            "dst_rule_supported",
        }
    )

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        entry_id: str,
        description: MeltemGatewaySensorDescription,
    ) -> None:
        super().__init__(coordinator, entry_id, description.key)
        self.entity_description = description
        self._cached_state: _GatewayDiagnosticState | None = None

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

    def _state(self) -> _GatewayDiagnosticState:
        if self._cached_state is not None:
            return self._cached_state
        return self.entity_description.state_fn(self.coordinator)

    @callback
    def _async_write_ha_state(self) -> None:
        self._cached_state = self.entity_description.state_fn(self.coordinator)
        try:
            super()._async_write_ha_state()
        finally:
            self._cached_state = None

    @property
    def available(self) -> bool:
        if self.entity_description.optional_read_key is not None:
            return self._state().value is not None
        if self.entity_description.requires_gateway_available:
            return self.coordinator.last_update_success
        return super().available

    @property
    def native_value(self) -> int | float | str | datetime | None:
        return self._state().value

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        return self._state().attributes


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
        self._cached_aggregate: GatewayAggregate | None = None

    def _aggregate(self) -> GatewayAggregate:
        if self._cached_aggregate is not None:
            return self._cached_aggregate
        return gateway_aggregate(self.coordinator, self.entity_description.aggregate_key)

    def _has_relevant_room_update(self) -> bool:
        if not self.coordinator.last_update_success or not self.coordinator.rooms:
            return True
        required_entity = GATEWAY_REQUIRED_ROOM_ENTITY.get(self.entity_description.key)
        return any(
            self.coordinator.room_updated(room.key)
            for room in self.coordinator.rooms
            if required_entity is None or room_has_entity(room, required_entity)
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self._has_relevant_room_update():
            return
        super()._handle_coordinator_update()

    @callback
    def _async_write_ha_state(self) -> None:
        self._cached_aggregate = gateway_aggregate(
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


class MeltemModbusSlaveSensor(_MeltemStaticRoomSensor):
    """Representation of one room's configured Modbus slave ID."""

    entity_description = MODBUS_SLAVE_ID_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)
        self._attr_native_value = room.slave


class MeltemModbusDevicePathSensor(MeltemGatewayBaseEntity, SensorEntity):
    """Representation of the gateway connection for one config entry."""

    entity_description = MODBUS_DEVICE_PATH_DESCRIPTION

    def __init__(self, entry: MeltemIntegrationConfigEntry) -> None:
        super().__init__(entry.entry_id, self.entity_description.key)
        self._attr_native_value = gateway_connection_from_data(entry.data).unique_id


def _mold_risk_signature(
    available: bool,
    assessment: MoldRiskAssessment | None,
) -> tuple[bool, str | None, str | None, bool | None]:
    """Return the low-churn signature that merits a recorder state write."""

    if not available or assessment is None:
        return (available, None, None, None)
    return (available, assessment.level, assessment.basis, assessment.extract_air_moving)


class MeltemMoldRiskSensor(MeltemEntity, SensorEntity):
    """Expose indoor mold risk from extract air and optional surface temperature."""

    entity_description = MOLD_RISK_DESCRIPTION
    _extra_read_groups = ("temperature",)
    _unrecorded_attributes = frozenset(
        {
            "dew_point_c",
            "surface_relative_humidity",
            "dew_point_margin_k",
            "extract_air_moving",
        }
    )

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)
        self._cached_assessment: MoldRiskAssessment | None = None
        self._assessment_cached = False
        self._last_signature: tuple[bool, str | None, str | None, bool | None] | None = None

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            self.coordinator.async_add_building_physics_listener(self._handle_physics_update)
        )

    def _compute_assessment(self) -> MoldRiskAssessment | None:
        return _building_physics.room_mold_risk(self.coordinator, self.room.key)

    @callback
    def _async_refresh_if_changed(self) -> None:
        available = self.available
        assessment = self._compute_assessment() if available else None
        signature = _mold_risk_signature(available, assessment)
        if signature == self._last_signature:
            return
        self._cached_assessment = assessment
        self._assessment_cached = True
        try:
            self.async_write_ha_state()
        finally:
            self._cached_assessment = None
            self._assessment_cached = False
        self._last_signature = signature

    @callback
    def _handle_physics_update(self) -> None:
        self._async_refresh_if_changed()

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.room_updated(self.room.key):
            return
        self._async_update_device_registry_versions()
        self._async_refresh_if_changed()

    def _assessment(self) -> MoldRiskAssessment | None:
        if self._assessment_cached:
            return self._cached_assessment
        return self._compute_assessment()

    @callback
    def _async_write_ha_state(self) -> None:
        if self._assessment_cached:
            super()._async_write_ha_state()
            return
        available = self.available
        assessment = self._compute_assessment() if available else None
        self._cached_assessment = assessment
        self._assessment_cached = True
        try:
            super()._async_write_ha_state()
        finally:
            self._cached_assessment = None
            self._assessment_cached = False
        self._last_signature = _mold_risk_signature(available, assessment)

    @property
    def native_value(self) -> str | None:
        assessment = self._assessment()
        return assessment.level if assessment is not None else None

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        assessment = self._assessment()
        if assessment is None:
            return None
        return {
            "basis": assessment.basis,
            "dew_point_c": round(assessment.dew_point_c, 1) + 0.0,
            "surface_relative_humidity": (
                round(assessment.surface_relative_humidity, 1) + 0.0
                if assessment.surface_relative_humidity is not None
                else None
            ),
            "dew_point_margin_k": (
                round(assessment.dew_point_margin_k, 1) + 0.0
                if assessment.dew_point_margin_k is not None
                else None
            ),
            "extract_air_moving": assessment.extract_air_moving,
        }


class MeltemAirChangeRateSensor(MeltemEntity, SensorEntity):
    """Expose estimated room air change rate when room volume is configured."""

    entity_description = AIR_CHANGE_RATE_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            self.coordinator.async_add_building_physics_listener(self._handle_physics_update)
        )

    @callback
    def _handle_physics_update(self) -> None:
        self.async_write_ha_state()

    @property
    def native_value(self) -> float | None:
        return room_air_change_rate(
            self.room_state,
            self.coordinator.room_volume_m3(self.room.key),
        )


def _din_coverage_signature(
    evaluation: VentilationConceptEvaluation | None,
) -> tuple[object, ...]:
    """Return the non-timer DIN coverage signature that merits a recorder state write."""

    if evaluation is None:
        return (None,)
    targets = evaluation.targets
    return (
        evaluation.nominal_coverage_pct,
        evaluation.level_reached,
        evaluation.covers_moisture_protection,
        evaluation.covers_nominal,
        evaluation.under_ventilation_hint,
        targets.source,
        targets.area_outside_standard_range,
        targets.moisture_protection_m3h,
        targets.reduced_m3h,
        targets.nominal_m3h,
        targets.intensive_m3h,
        evaluation.total_room_volume_m3,
        evaluation.house_air_change_rate,
    )


class MeltemGatewayDinCoverageSensor(MeltemGatewayEntity, SensorEntity):
    """Expose whole-home DIN 1946-6 nominal ventilation coverage in percent."""

    entity_description = GATEWAY_DIN_COVERAGE_DESCRIPTION
    _unrecorded_attributes = frozenset(
        {
            "moisture_protection_m3h",
            "reduced_m3h",
            "nominal_m3h",
            "intensive_m3h",
            "moisture_protection_coverage_pct",
            "current_airflow_m3h",
            "below_moisture_protection_hours",
            "total_room_volume_m3",
            "house_air_change_rate",
        }
    )

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, entry_id: str) -> None:
        super().__init__(coordinator, entry_id, self.entity_description.key)
        self._cached_evaluation: VentilationConceptEvaluation | None = None
        self._evaluation_cached = False
        self._last_signature: tuple[object, ...] | None = None

    async def async_added_to_hass(self) -> None:
        # Register change-gated refreshes instead of unconditional timer writes so
        # routine 10 s ticks and elapsed-hour increments do not churn the recorder.
        await CoordinatorEntity.async_added_to_hass(self)
        self.async_on_remove(
            self.coordinator.async_add_diagnostic_listener(self._async_refresh_if_changed)
        )
        self.async_on_remove(
            self.coordinator.async_add_building_physics_listener(self._handle_physics_update)
        )

    def _compute_evaluation(self) -> VentilationConceptEvaluation | None:
        evaluation = self.coordinator.ventilation_concept_evaluation()
        return evaluation if isinstance(evaluation, VentilationConceptEvaluation) else None

    @callback
    def _async_refresh_if_changed(self) -> None:
        evaluation = self._compute_evaluation()
        signature = _din_coverage_signature(evaluation)
        if signature == self._last_signature:
            return
        self._cached_evaluation = evaluation
        self._evaluation_cached = True
        try:
            self.async_write_ha_state()
        finally:
            self._cached_evaluation = None
            self._evaluation_cached = False
        self._last_signature = signature

    @callback
    def _handle_physics_update(self) -> None:
        self._async_refresh_if_changed()

    @callback
    def _handle_coordinator_update(self) -> None:
        self._async_refresh_if_changed()

    def _evaluation(self) -> VentilationConceptEvaluation | None:
        if self._evaluation_cached:
            return self._cached_evaluation
        return self._compute_evaluation()

    @callback
    def _async_write_ha_state(self) -> None:
        if self._evaluation_cached:
            super()._async_write_ha_state()
            return
        evaluation = self._compute_evaluation()
        self._cached_evaluation = evaluation
        self._evaluation_cached = True
        try:
            super()._async_write_ha_state()
        finally:
            self._cached_evaluation = None
            self._evaluation_cached = False
        self._last_signature = _din_coverage_signature(evaluation)

    @property
    def native_value(self) -> float | None:
        evaluation = self._evaluation()
        return evaluation.nominal_coverage_pct if evaluation is not None else None

    @property
    def extra_state_attributes(self) -> Mapping[str, object] | None:
        evaluation = self._evaluation()
        if evaluation is None:
            return None
        targets = evaluation.targets
        return {
            "source": targets.source,
            "level_reached": evaluation.level_reached,
            "covers_moisture_protection": evaluation.covers_moisture_protection,
            "covers_nominal": evaluation.covers_nominal,
            "under_ventilation_hint": evaluation.under_ventilation_hint,
            "area_outside_standard_range": targets.area_outside_standard_range,
            "moisture_protection_m3h": targets.moisture_protection_m3h,
            "reduced_m3h": targets.reduced_m3h,
            "nominal_m3h": targets.nominal_m3h,
            "intensive_m3h": targets.intensive_m3h,
            "moisture_protection_coverage_pct": evaluation.moisture_protection_coverage_pct,
            "current_airflow_m3h": evaluation.current_airflow_m3h,
            "below_moisture_protection_hours": (
                round(evaluation.below_moisture_protection_hours, 1) + 0.0
                if evaluation.below_moisture_protection_hours is not None
                else None
            ),
            "total_room_volume_m3": evaluation.total_room_volume_m3,
            "house_air_change_rate": evaluation.house_air_change_rate,
        }
