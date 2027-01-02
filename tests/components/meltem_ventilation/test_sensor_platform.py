"""Tests for sensor entity creation, native values, and availability."""

from __future__ import annotations

import asyncio
import math
import sys
from collections.abc import Callable, Iterable
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from typing import cast
from unittest.mock import MagicMock, PropertyMock, call, create_autospec, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorExtraStoredData,
    SensorStateClass,
)
from homeassistant.const import (
    PERCENTAGE,
    EntityCategory,
    UnitOfDensity,
    UnitOfEnergy,
    UnitOfTemperature,
    UnitOfTime,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC, DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.typing import Undefined
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import entity as entity_module
from custom_components.meltem_ventilation.const import CONF_PORT, DOMAIN
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.entity import MeltemEntity
from custom_components.meltem_ventilation.filter_maintenance import FilterMaintenanceStore
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    GatewayClockStatus,
    GatewayRfStatistics,
    MeltemRuntimeData,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.sensor import (
    AIR_CHANGE_RATE_DESCRIPTION,
    CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_CLOCK_STATUS_OPTIONS,
    GATEWAY_DIN_COVERAGE_DESCRIPTION,
    GATEWAY_SENSOR_DESCRIPTIONS,
    LAST_FILTER_CHANGE_DESCRIPTION,
    MOLD_RISK_DESCRIPTION,
    PARALLEL_UPDATES,
    ROOM_DIAGNOSTIC_DESCRIPTIONS,
    SENSOR_DESCRIPTIONS,
    MeltemAirChangeRateSensor,
    MeltemCumulativeGatewayDiagnosticSensor,
    MeltemGatewayAggregateSensor,
    MeltemGatewayDiagnosticSensor,
    MeltemGatewayDinCoverageSensor,
    MeltemLastFilterChangeSensor,
    MeltemModbusDevicePathSensor,
    MeltemModbusSlaveSensor,
    MeltemMoldRiskSensor,
    MeltemRoomAppSetupCodeSensor,
    MeltemRoomDiagnosticSensor,
    MeltemSensorEntity,
    async_setup_entry,
)
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION,
    GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION,
    HEAT_LOSS_ENERGY_DESCRIPTION,
    HEAT_RECOVERY_ENERGY_DESCRIPTION,
    HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS,
    MeltemGatewayHeatRecoveryEnergySensor,
    MeltemHeatRecoveryEnergySensor,
    MeltemThermalEnergySensorDescription,
)
from custom_components.meltem_ventilation.units import GatewayAggregate
from custom_components.meltem_ventilation.ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
)

from .common import TEST_ENTRY_ID, FakeCoordinatorClient, mock_coordinator, with_fresh_read_groups

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_ROOM = RoomConfig(
    key="unit_1",
    name="Living Room",
    profile="ii_fc_voc",
    slave=2,
    preview="VOC",
    product_id=116852,
)
# 40 m3/h * 0.34 * 15 K = 204 W heat recovery; 40 * 0.34 * 5 K = 68 W heat loss.
_THERMAL_STATE_1 = RoomState(
    outdoor_air_temperature=0.0,
    extract_air_temperature=20.0,
    supply_air_temperature=15.0,
    supply_air_flow=40,
    extract_air_flow=40,
)
# 30 m3/h * 0.34 * 10 K = 102 W heat recovery; 30 * 0.34 * 5 K = 51 W heat loss.
_THERMAL_STATE_2 = RoomState(
    outdoor_air_temperature=5.0,
    extract_air_temperature=20.0,
    supply_air_temperature=15.0,
    supply_air_flow=30,
    extract_air_flow=30,
)
_SENSORS = {description.key: description for description in SENSOR_DESCRIPTIONS}
_GATEWAY_SENSORS = {description.key: description for description in GATEWAY_SENSOR_DESCRIPTIONS}
_GATEWAY_AGGREGATES = {
    description.key: description for description in GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS
}


def _coordinator(
    state: RoomState | None = None,
    *,
    read_group_fresh: bool = True,
) -> MagicMock:
    return mock_coordinator(
        data={} if state is None else {"unit_1": state},
        read_group_fresh=read_group_fresh,
    )


def _mock_client() -> MagicMock:
    return cast(MagicMock, create_autospec(MeltemModbusClient, instance=True))


def _sensor(key: str, state: RoomState | None = None) -> MeltemSensorEntity:
    return MeltemSensorEntity(_coordinator(state), _ROOM, _SENSORS[key])


def _run_on_remove(entity: Entity) -> None:
    while entity._on_remove:
        entity._on_remove.pop()()


def _sync_device_registry_versions(
    sensor: MeltemSensorEntity,
    hass: HomeAssistant,
    *,
    sw_version: str | None = None,
    hw_version: str | None = None,
) -> MagicMock:
    sensor.hass = hass
    registry = cast(MagicMock, create_autospec(dr.DeviceRegistry, instance=True))
    device_entry = SimpleNamespace(id="device-1", sw_version=sw_version, hw_version=hw_version)
    with (
        patch.object(
            MeltemEntity,
            "device_entry",
            new_callable=PropertyMock,
            return_value=device_entry,
        ),
        patch("custom_components.meltem_ventilation.entity.dr.async_get", return_value=registry),
        patch.object(sensor, "async_write_ha_state") as write_state,
    ):
        sensor._handle_coordinator_update()
    write_state.assert_called_once_with()
    return registry


def _thermal_gateway_coordinator() -> tuple[MagicMock, RoomConfig]:
    room_f = RoomConfig(key="unit_2", name="Bedroom", profile="ii_f", slave=3)
    room_plain = RoomConfig(key="unit_3", name="Hallway", profile="ii_plain", slave=4)
    coordinator = _coordinator()
    coordinator.rooms = [_ROOM, room_f, room_plain]
    coordinator.data = {
        "unit_1": _THERMAL_STATE_1,
        "unit_2": _THERMAL_STATE_2,
        "unit_3": RoomState(supply_air_flow=50, extract_air_flow=50),
    }
    return coordinator, room_plain


# ---------------------------------------------------------------------------
#  Entity creation and metadata
# ---------------------------------------------------------------------------


class TestSensorEntityCreation:
    @pytest.mark.parametrize(
        "key", ["absolute_humidity_extract_air", "absolute_humidity_supply_air"]
    )
    def test_absolute_humidity_sensors_are_disabled_by_default(self, key: str) -> None:
        sensor = _sensor(key)
        assert sensor.entity_registry_enabled_default is False
        assert sensor.state_class is SensorStateClass.MEASUREMENT
        assert sensor.device_class is SensorDeviceClass.ABSOLUTE_HUMIDITY
        assert sensor.native_unit_of_measurement == UnitOfDensity.GRAMS_PER_CUBIC_METER

    @pytest.mark.parametrize("gateway_mac", [None, "02:00:00:00:00:01"])
    def test_gateway_device_info_optional_mac(self, gateway_mac: str | None) -> None:
        info = entity_module.gateway_device_info("gateway-entry", gateway_mac)

        assert isinstance(info, DeviceInfo)
        assert info.identifiers == {(DOMAIN, "gateway-entry")}
        if gateway_mac is None:
            assert info.connections is Undefined
        else:
            assert info.connections == {(CONNECTION_NETWORK_MAC, gateway_mac)}

    @pytest.mark.parametrize("gateway_device_id", [None, "gateway-device"])
    def test_room_device_info_optional_gateway(self, gateway_device_id: str | None) -> None:
        coordinator = _coordinator(RoomState(software_version=42))
        coordinator.gateway_device_id = gateway_device_id
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS["exhaust_temperature"])

        info = sensor.device_info

        assert isinstance(info, DeviceInfo)
        assert info.identifiers == {(DOMAIN, "unit_1")}
        assert info.sw_version == "42"
        if gateway_device_id is None:
            assert info.via_device_id is Undefined
        else:
            assert info.via_device_id == gateway_device_id

    def test_room_device_info_uses_the_complete_new_device_name(self) -> None:
        room = replace(
            _ROOM,
            name="Meltem M-WRG-II (R000001)",
            name_is_device_name=True,
            app_setup_code="R000001",
        )
        sensor = MeltemSensorEntity(_coordinator(), room, _SENSORS["exhaust_temperature"])
        info = sensor.device_info

        assert info.name == "Meltem M-WRG-II (R000001)"
        assert info.model == "M-WRG-II (O/VOC-AUL)"
        assert info.manufacturer == "Meltem"
        assert info.serial_number is Undefined
        assert _sensor("exhaust_temperature").device_info.name == "Meltem Modbus Living Room"

    def test_room_device_info_leaves_sw_version_undefined_before_hours_read(self) -> None:
        info = _sensor("exhaust_temperature", RoomState(software_version=None)).device_info
        assert info.sw_version is Undefined
        assert "sw_version" not in info.as_dict()

    def test_async_add_room_entities_skips_empty_rooms_and_scopes_subentry_id(self) -> None:
        room_a = replace(_ROOM, key="unit_1", subentry_id="sub-1")
        room_b = replace(_ROOM, key="unit_2", subentry_id="sub-2")
        coordinator = _coordinator()
        coordinator.rooms = [room_a, room_b]
        sensor = MeltemSensorEntity(coordinator, room_b, _SENSORS["exhaust_temperature"])
        add_entities = MagicMock()

        entity_module.async_add_room_entities(
            coordinator,
            add_entities,
            lambda room: [sensor] if room.key == "unit_2" else [],
        )

        add_entities.assert_called_once_with([sensor], config_subentry_id="sub-2")

    async def test_cumulative_gateway_counter_metadata_value_and_attributes(
        self, hass: HomeAssistant
    ) -> None:
        diagnostics = await CumulativeDiagnostics.async_create(hass, "sensor-entry")
        try:
            diagnostics.record_request("success")
            diagnostics.record_request("no_answer")
            coordinator = _coordinator()
            coordinator.cumulative_diagnostics = diagnostics
            description = next(
                item
                for item in CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS
                if item.key == "gateway_modbus_failures_total"
            )
            entity = MeltemCumulativeGatewayDiagnosticSensor(
                coordinator,
                "sensor-entry",
                description,
            )

            assert entity.unique_id == f"{DOMAIN}_sensor-entry_gateway_modbus_failures_total"
            assert entity.should_poll is False
            assert entity.native_value == 1
            assert entity.state_class is SensorStateClass.TOTAL_INCREASING
            assert entity.entity_category is EntityCategory.DIAGNOSTIC
            assert entity.entity_registry_enabled_default is False
            assert entity.extra_state_attributes == {
                "period_started_at": diagnostics.period_started_at,
                "failures_by_category": {
                    "no_answer": 1,
                    "modbus_exception": 0,
                    "other": 0,
                },
                "successful_attempts": 1,
            }
            assert entity._unrecorded_attributes == frozenset(
                {
                    "failures_by_category",
                    "successful_attempts",
                    "by_room_and_group",
                    "by_room_category_and_command",
                }
            )
        finally:
            await diagnostics.async_flush()
            diagnostics.close()

    async def test_cumulative_gateway_counter_skips_unchanged_refreshes_and_updates_on_reset(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to("2026-11-02T12:00:00+00:00")
        diagnostics = await CumulativeDiagnostics.async_create(hass, "sensor-entry")
        coordinator = _coordinator()
        coordinator.cumulative_diagnostics = diagnostics
        callbacks: list[Callable[[], None]] = []

        def _register(cb: Callable[[], None]) -> Callable[[], None]:
            callbacks.append(cb)
            remove_reset = diagnostics.add_reset_listener(cb)

            def _remove() -> None:
                callbacks.remove(cb)
                remove_reset()

            return _remove

        coordinator.async_add_cumulative_diagnostic_listener.side_effect = _register
        description = next(
            item
            for item in CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS
            if item.key == "gateway_modbus_failures_total"
        )
        entity = MeltemCumulativeGatewayDiagnosticSensor(
            coordinator,
            "sensor-entry",
            description,
        )
        try:
            await entity.async_added_to_hass()
            assert len(callbacks) == 1
            refresh_cb = callbacks[0]

            with patch.object(entity, "async_write_ha_state") as write_state:
                # Successful attempts increment, but failure count and period are unchanged.
                diagnostics.record_request("success")
                refresh_cb()
                write_state.assert_not_called()

                # An actual failure changes native_value and writes state.
                diagnostics.record_request("no_answer")
                refresh_cb()
                assert write_state.call_count == 1

                # Resetting counters changes period_started_at and writes immediately,
                # even when a counter was already zero before the reset.
                freezer.tick(timedelta(seconds=1))
                await diagnostics.async_reset()
                assert write_state.call_count == 2
                freezer.tick(timedelta(seconds=1))
                await diagnostics.async_reset()
                assert write_state.call_count == 3
        finally:
            _run_on_remove(entity)
            diagnostics.close()
        assert callbacks == []

    @pytest.mark.parametrize(
        ("key", "value", "unit", "state_class"),
        [
            ("rf_last_seen_age_seconds", 50, "s", SensorStateClass.MEASUREMENT),
            ("rf_signal_strength", -43, "dBm", SensorStateClass.MEASUREMENT),
            ("fan_motor_hours", 38423, "h", SensorStateClass.TOTAL_INCREASING),
        ],
    )
    def test_optional_room_diagnostic_metadata_and_value(
        self, key: str, value: int, unit: str, state_class: SensorStateClass
    ) -> None:
        state = RoomState(
            fan_motor_hours=38423, rf_last_seen_age_seconds=50, rf_signal_strength=-43
        )
        entity = _sensor(key, state)
        assert entity.native_value == value
        assert entity.native_unit_of_measurement == unit
        assert entity.state_class == state_class
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is False

    def test_gateway_diagnostics_remain_visible_without_modbus_requests(self) -> None:
        coordinator = _coordinator()
        coordinator.last_update_success = False
        client = coordinator.client = _mock_client()
        client.transport_diagnostics.return_value = {"last_answer_timestamp": 1792580112}

        entity = MeltemGatewayDiagnosticSensor(
            coordinator, "gateway-entry", _GATEWAY_SENSORS["gateway_last_answer"]
        )

        assert entity.unique_id == f"{DOMAIN}_gateway-entry_gateway_last_answer"
        info = entity.device_info
        assert isinstance(info, DeviceInfo)
        assert info.as_dict() == {
            "identifiers": {(DOMAIN, "gateway-entry")},
            "manufacturer": "Meltem",
            "model": "M-WRG-GW",
            "name": "Meltem Gateway M-WRG-GW",
        }
        assert entity.available is True
        assert entity.native_value == datetime.fromtimestamp(1792580112, tz=UTC)
        assert entity.device_class is SensorDeviceClass.TIMESTAMP
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is False
        assert client.mock_calls == [call.transport_diagnostics()]

    def test_gateway_uptime_is_reported_in_days(self) -> None:
        coordinator = _coordinator()
        coordinator.optional_gateway_value.return_value = 129_600

        entity = MeltemGatewayDiagnosticSensor(
            coordinator, "gateway-entry", _GATEWAY_SENSORS["gateway_uptime"]
        )

        assert entity.native_value == 1.5
        assert entity.native_unit_of_measurement == UnitOfTime.DAYS
        assert entity.device_class is SensorDeviceClass.DURATION
        assert entity.suggested_display_precision == 1

    def test_gateway_diagnostic_display_precision(self) -> None:
        assert _GATEWAY_SENSORS["gateway_rf_load_current_hour"].suggested_display_precision == 2
        assert _GATEWAY_SENSORS["gateway_rf_load_previous_hour"].suggested_display_precision == 2
        assert _GATEWAY_SENSORS["gateway_response_time"].suggested_display_precision == 0
        assert _GATEWAY_SENSORS["gateway_success_rate"].suggested_display_precision == 0

    def test_modbus_slave_sensor_metadata_and_value(self) -> None:
        coordinator = _coordinator()
        entity = MeltemModbusSlaveSensor(coordinator, _ROOM)

        assert entity.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_modbus_slave_id"
        assert entity.native_value == 2
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is False
        assert entity.available is True

        coordinator.last_update_success = False
        coordinator.room_available.return_value = False
        assert entity.available is True

    def test_modbus_device_path_sensor_metadata_and_value(self) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            data={CONF_PORT: "/dev/serial/by-id/test-gateway"},
        )
        entity = MeltemModbusDevicePathSensor(entry)

        assert entity.unique_id == f"{DOMAIN}_{entry.entry_id}_modbus_device_path"
        assert entity.should_poll is False
        assert entity.native_value == "/dev/serial/by-id/test-gateway"
        assert entity.entity_category is EntityCategory.DIAGNOSTIC
        assert entity.entity_registry_enabled_default is False

    def test_identity_follows_the_description(self) -> None:
        sensor = _sensor("extract_air_flow")

        assert sensor.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_extract_air_flow"
        assert sensor.translation_key == "extract_air_flow"
        assert sensor.has_entity_name is True

    def test_device_info(self) -> None:
        coordinator = _coordinator(RoomState(software_version=42))
        coordinator.gateway_device_id = "gateway-device"
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS["exhaust_temperature"])

        info = sensor.device_info

        assert info.identifiers == {(DOMAIN, "unit_1")}
        assert info.manufacturer == "Meltem"
        assert info.name == "Meltem Modbus Living Room"
        assert info.sw_version == "42"
        assert info.hw_version == "116852"
        assert info.model_id == "VMD-22RPS44"
        assert info.serial_number is Undefined
        assert info.via_device_id == "gateway-device"

    def test_device_info_uses_structured_unit_identity(self) -> None:
        room = RoomConfig(
            key="unit_1",
            name="Living Room",
            profile="ii_fc_voc",
            slave=2,
            preview="VOC",
            product_id=116852,
            app_setup_code="R000001",
        )
        sensor = MeltemSensorEntity(_coordinator(), room, _SENSORS["exhaust_temperature"])

        info = sensor.device_info
        assert info.hw_version == "116852"
        assert info.identifiers == {
            (DOMAIN, "unit_1"),
            (DOMAIN, "app_setup_code:R000001"),
        }
        assert info.serial_number is Undefined

    @pytest.mark.parametrize(
        ("product_id", "model_id"),
        [
            (116819, "VMD-22RES22"),
            (116852, "VMD-22RPS44"),
            (123456, None),
            (None, None),
        ],
    )
    def test_device_info_preserves_profile_and_raw_product_id(
        self, product_id: int | None, model_id: str | None
    ) -> None:
        room = RoomConfig(
            key="unit_1", name="Living Room", profile="s_fc", slave=2, product_id=product_id
        )
        sensor = MeltemSensorEntity(_coordinator(), room, _SENSORS["exhaust_temperature"])

        info = sensor.device_info
        assert info.model == "M-WRG-S (-FC)"
        assert info.model_id == model_id
        assert info.hw_version == (str(product_id) if product_id is not None else None)

    @pytest.mark.parametrize(
        ("key", "device_class", "unit"),
        [
            (
                "extract_air_flow",
                SensorDeviceClass.VOLUME_FLOW_RATE,
                UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
            ),
            (
                "supply_air_flow",
                SensorDeviceClass.VOLUME_FLOW_RATE,
                UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR,
            ),
            ("co2_extract_air", SensorDeviceClass.CO2, "ppm"),
            (
                "absolute_humidity_extract_air",
                SensorDeviceClass.ABSOLUTE_HUMIDITY,
                UnitOfDensity.GRAMS_PER_CUBIC_METER,
            ),
            (
                "absolute_humidity_supply_air",
                SensorDeviceClass.ABSOLUTE_HUMIDITY,
                UnitOfDensity.GRAMS_PER_CUBIC_METER,
            ),
        ],
    )
    def test_device_class_and_unit_come_from_the_description(
        self, key: str, device_class: SensorDeviceClass, unit: str
    ) -> None:
        sensor = _sensor(key)

        assert sensor.device_class == device_class
        assert sensor.native_unit_of_measurement == unit

    def test_coordinator_update_pushes_versions_to_the_device_registry(
        self, hass: HomeAssistant
    ) -> None:
        sensor = _sensor("exhaust_temperature", RoomState(software_version=42))
        registry = _sync_device_registry_versions(sensor, hass)

        registry.async_update_device.assert_called_once_with(
            "device-1", sw_version="42", hw_version="116852"
        )

    def test_coordinator_update_skips_device_registry_when_versions_match(
        self, hass: HomeAssistant
    ) -> None:
        sensor = _sensor("exhaust_temperature", RoomState(software_version=42))
        registry = _sync_device_registry_versions(
            sensor, hass, sw_version="42", hw_version="116852"
        )

        registry.async_update_device.assert_not_called()

    def test_coordinator_update_preserves_persisted_sw_version_before_hours_read(
        self, hass: HomeAssistant
    ) -> None:
        sensor = _sensor("exhaust_temperature", RoomState(software_version=None))
        registry = _sync_device_registry_versions(
            sensor, hass, sw_version="42", hw_version="116852"
        )

        registry.async_update_device.assert_not_called()

    def test_coordinator_update_pushes_hw_or_sw_version_without_wiping_the_other(
        self, hass: HomeAssistant
    ) -> None:
        sensor_hw_only = _sensor("exhaust_temperature", RoomState(software_version=None))
        registry = _sync_device_registry_versions(
            sensor_hw_only, hass, sw_version="42", hw_version=None
        )
        registry.async_update_device.assert_called_once_with(
            "device-1", sw_version=Undefined, hw_version="116852"
        )

        room_no_product = replace(_ROOM, product_id=None)
        sensor_sw_only = MeltemSensorEntity(
            _coordinator(RoomState(software_version=42)),
            room_no_product,
            _SENSORS["exhaust_temperature"],
        )
        registry = _sync_device_registry_versions(
            sensor_sw_only, hass, sw_version=None, hw_version="116852"
        )
        registry.async_update_device.assert_called_once_with(
            "device-1", sw_version="42", hw_version=Undefined
        )

    @pytest.mark.parametrize("updated", [False, True])
    def test_update_for_another_unit_is_skipped(self, hass: HomeAssistant, updated: bool) -> None:
        coordinator = _coordinator(RoomState(software_version=42))
        coordinator.room_updated.return_value = updated
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS["exhaust_temperature"])
        sensor.hass = hass

        with patch.object(sensor, "async_write_ha_state") as write_state:
            sensor._handle_coordinator_update()

        coordinator.room_updated.assert_called_once_with("unit_1")
        assert write_state.called is updated


# ---------------------------------------------------------------------------
#  Gateway diagnostics and aggregates
# ---------------------------------------------------------------------------


class TestGatewayDiagnostics:
    @pytest.mark.parametrize(
        ("key", "expected"),
        [
            ("gateway_supply_air_flow", 60),
            ("gateway_extract_air_flow", 45),
            ("gateway_airflow_delta", 15),
        ],
    )
    def test_aggregates_and_incomplete_data(self, key: str, expected: int) -> None:
        coordinator = _coordinator()
        coordinator.rooms = [
            _ROOM,
            RoomConfig(key="unit_2", name="Other", profile="ii_plain", slave=3),
        ]
        coordinator.data = {
            "unit_1": RoomState(supply_air_flow=0, extract_air_flow=15),
            "unit_2": RoomState(supply_air_flow=60, extract_air_flow=30),
        }
        entity = MeltemGatewayAggregateSensor(coordinator, "entry", _GATEWAY_AGGREGATES[key])
        assert entity.native_value == expected
        assert entity.extra_state_attributes == {"complete": True, "unknown_units": {}}

        coordinator.read_group_available.side_effect = lambda room, group: room != "unit_2"
        assert entity.native_value is None
        assert entity.extra_state_attributes == {
            "complete": False,
            "unknown_units": {"unit_2": "Other"},
        }

    def test_totals_are_independent_per_direction(self) -> None:
        coordinator = _coordinator(RoomState(supply_air_flow=0, extract_air_flow=None))
        coordinator.rooms = [_ROOM]
        supply = MeltemGatewayAggregateSensor(
            coordinator, "entry", _GATEWAY_AGGREGATES["gateway_supply_air_flow"]
        )
        extract = MeltemGatewayAggregateSensor(
            coordinator, "entry", _GATEWAY_AGGREGATES["gateway_extract_air_flow"]
        )
        assert supply.native_value == 0
        assert extract.native_value is None
        delta = MeltemGatewayAggregateSensor(
            coordinator, "entry", _GATEWAY_AGGREGATES["gateway_airflow_delta"]
        )
        assert delta.native_value is None

    @pytest.mark.parametrize(
        "key",
        ["gateway_supply_air_flow", "gateway_extract_air_flow", "gateway_airflow_delta"],
    )
    def test_no_rooms_is_unknown(self, key: str) -> None:
        coordinator = _coordinator()
        coordinator.rooms = []
        entity = MeltemGatewayAggregateSensor(coordinator, "entry", _GATEWAY_AGGREGATES[key])
        assert entity.native_value is None
        assert entity.extra_state_attributes == {"complete": False, "unknown_units": {}}

    def test_airflow_delta_unions_unknown_units_from_both_directions(self) -> None:
        coordinator = _coordinator()
        coordinator.rooms = [
            _ROOM,
            RoomConfig(key="unit_2", name="Other", profile="ii_plain", slave=3),
        ]
        coordinator.data = {
            "unit_1": RoomState(supply_air_flow=30, extract_air_flow=None),
            "unit_2": RoomState(supply_air_flow=None, extract_air_flow=20),
        }
        entity = MeltemGatewayAggregateSensor(
            coordinator, "entry", _GATEWAY_AGGREGATES["gateway_airflow_delta"]
        )

        assert entity.native_value is None
        assert entity.extra_state_attributes == {
            "complete": False,
            "unknown_units": {"unit_1": "Living Room", "unit_2": "Other"},
        }

    def test_airflow_delta_metadata(self) -> None:
        description = _GATEWAY_AGGREGATES["gateway_airflow_delta"]

        assert description.native_unit_of_measurement == UnitOfVolumeFlowRate.CUBIC_METERS_PER_HOUR
        assert description.state_class == SensorStateClass.MEASUREMENT
        assert description.entity_registry_enabled_default is True
        assert description.entity_category is None

    @pytest.mark.parametrize(
        ("key", "transport_key", "value"),
        [
            ("gateway_last_answer", "last_answer_timestamp", None),
            ("gateway_last_answer", "last_answer_timestamp", 0.0),
        ],
    )
    def test_transport_values(self, key: str, transport_key: str, value: float | None) -> None:
        coordinator = _coordinator()
        coordinator.client = _mock_client()
        coordinator.client.transport_diagnostics.return_value = {transport_key: value}
        entity = MeltemGatewayDiagnosticSensor(coordinator, "entry", _GATEWAY_SENSORS[key])

        expected = None if value is None else datetime.fromtimestamp(value, tz=UTC)
        assert entity.native_value == expected
        assert entity.extra_state_attributes is None

    @pytest.mark.parametrize(
        "key",
        [
            "gateway_supply_air_flow",
            "gateway_extract_air_flow",
            "gateway_airflow_delta",
            "gateway_heat_recovery_power",
            "gateway_heat_loss_power",
        ],
    )
    def test_aggregates_report_unknown_when_coordinator_update_failed(self, key: str) -> None:
        coordinator = _coordinator(_THERMAL_STATE_1)
        coordinator.rooms = [_ROOM]
        coordinator.last_update_success = False
        entity = MeltemGatewayAggregateSensor(coordinator, "entry", _GATEWAY_AGGREGATES[key])

        assert entity.native_value is None
        assert entity.extra_state_attributes == {
            "complete": False,
            "unknown_units": {"unit_1": "Living Room"},
        }

    @pytest.mark.parametrize(
        "key",
        ["gateway_supply_air_flow", "gateway_extract_air_flow", "gateway_airflow_delta"],
    )
    def test_aggregates_ignore_bool_airflow_values(self, key: str) -> None:
        coordinator = _coordinator(
            RoomState(
                supply_air_flow=True,
                extract_air_flow=False,
            )
        )
        coordinator.rooms = [_ROOM]
        entity = MeltemGatewayAggregateSensor(coordinator, "entry", _GATEWAY_AGGREGATES[key])

        assert entity.native_value is None
        assert entity.extra_state_attributes == {
            "complete": False,
            "unknown_units": {"unit_1": "Living Room"},
        }

    @pytest.mark.parametrize(
        ("key", "metric_key", "metric_value"),
        [
            ("gateway_response_time", "mean_response_time_ms", 42.5),
            ("gateway_success_rate", "request_success_rate", 95.0),
        ],
    )
    def test_transport_diagnostic_writes_use_single_consistent_snapshot(
        self, key: str, metric_key: str, metric_value: float
    ) -> None:
        coordinator = _coordinator()
        coordinator.client = _mock_client()
        coordinator.client.transport_diagnostics.side_effect = [
            {
                metric_key: metric_value,
                "request_sample_count": 5,
                "request_window_seconds": 300.0,
            },
            {
                metric_key: None,
                "request_sample_count": 0,
                "request_window_seconds": 300.0,
            },
        ]
        entity = MeltemGatewayDiagnosticSensor(coordinator, "entry", _GATEWAY_SENSORS[key])
        observed: list[tuple[object, object]] = []

        def _capture_state(self: MeltemGatewayDiagnosticSensor) -> None:
            observed.append((self.native_value, self.extra_state_attributes))

        with patch.object(
            Entity, "_async_write_ha_state", autospec=True, side_effect=_capture_state
        ):
            entity._async_write_ha_state()

        assert coordinator.client.transport_diagnostics.call_count == 1
        assert observed == [
            (metric_value, {"sample_count": 5, "window_seconds": 300.0}),
        ]
        # Cache is cleared after the write so later reads observe the updated diagnostics.
        assert entity.native_value is None

    def test_optional_gateway_diagnostic_write_shares_snapshot_across_availability_and_value(
        self,
    ) -> None:
        coordinator = _coordinator()
        coordinator.optional_gateway_value.side_effect = [86_400, None]
        entity = MeltemGatewayDiagnosticSensor(
            coordinator, "entry", _GATEWAY_SENSORS["gateway_uptime"]
        )
        observed: list[tuple[bool, object]] = []

        def _capture_state(self: MeltemGatewayDiagnosticSensor) -> None:
            observed.append((self.available, self.native_value))

        with patch.object(
            Entity, "_async_write_ha_state", autospec=True, side_effect=_capture_state
        ):
            entity._async_write_ha_state()

        assert coordinator.optional_gateway_value.call_count == 1
        assert observed == [(True, 1.0)]
        assert entity.available is False

    def test_rf_gateway_sensors_handle_present_and_missing_statistics(self) -> None:
        coordinator = _coordinator()
        stats = GatewayRfStatistics(12, 34, 0.5, 0.25)
        expected_by_key = {
            "gateway_rf_messages_current_hour": 12,
            "gateway_rf_messages_previous_hour": 34,
            "gateway_rf_load_current_hour": 0.5,
            "gateway_rf_load_previous_hour": 0.25,
        }
        for key, expected in expected_by_key.items():
            entity = MeltemGatewayDiagnosticSensor(coordinator, "entry", _GATEWAY_SENSORS[key])
            coordinator.optional_gateway_value.return_value = None
            assert entity.available is False
            assert entity.native_value is None

            coordinator.optional_gateway_value.return_value = stats
            assert entity.available is True
            assert entity.native_value == expected

    def test_transport_diagnostics_missing_keys_default_to_none(self) -> None:
        coordinator = _coordinator()
        coordinator.client = _mock_client()
        coordinator.client.transport_diagnostics.return_value = {}
        entity = MeltemGatewayDiagnosticSensor(
            coordinator, "entry", _GATEWAY_SENSORS["gateway_response_time"]
        )

        assert entity.native_value is None
        assert entity.extra_state_attributes == {"sample_count": None, "window_seconds": None}

    def test_gateway_utc_clock_and_connected_devices_handle_valid_and_invalid_values(self) -> None:
        coordinator = _coordinator()
        clock_entity = MeltemGatewayDiagnosticSensor(
            coordinator, "entry", _GATEWAY_SENSORS["gateway_utc_clock"]
        )
        moment = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
        coordinator.optional_gateway_value.return_value = moment
        assert clock_entity.available is True
        assert clock_entity.native_value == moment

        for invalid_clock in (None, 1792580112, "2026-11-02T12:00:00Z"):
            coordinator.optional_gateway_value.return_value = invalid_clock
            assert clock_entity.available is False
            assert clock_entity.native_value is None

        devices_entity = MeltemGatewayDiagnosticSensor(
            coordinator, "entry", _GATEWAY_SENSORS["gateway_connected_devices"]
        )
        coordinator.optional_gateway_value.return_value = 6
        assert devices_entity.available is True
        assert devices_entity.native_value == 6

        for invalid_count in (None, True, "6"):
            coordinator.optional_gateway_value.return_value = invalid_count
            assert devices_entity.available is False
            assert devices_entity.native_value is None

    def test_gateway_clock_status_sensor_evaluates_sync_states_and_availability(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to("2026-01-15T12:00:00+00:00")
        hass.config.time_zone = "Europe/Berlin"
        now_utc = dt_util.utcnow()
        now_ts = int(now_utc.timestamp())

        coordinator = _coordinator()
        coordinator.hass = hass
        coordinator.gateway_clock_status = None
        coordinator.gateway_clock_read_at_utc = None

        desc = _GATEWAY_SENSORS["gateway_clock_status"]
        assert desc.device_class is SensorDeviceClass.ENUM
        assert (
            desc.options
            == GATEWAY_CLOCK_STATUS_OPTIONS
            == [
                "synced",
                "no_ntp",
                "tz_mismatch",
                "clock_drift",
            ]
        )
        assert desc.state_class is None
        assert desc.entity_category is EntityCategory.DIAGNOSTIC
        assert desc.entity_registry_enabled_default is False

        entity = MeltemGatewayDiagnosticSensor(coordinator, "entry", desc)
        # Before first clock read: available=True, native_value=None (HA "unknown").
        assert entity.available is True
        assert entity.native_value is None
        assert entity.extra_state_attributes is None

        # Synced EU clock (winter CET = +60 min, EU DST = 4).
        coordinator.gateway_clock_status = GatewayClockStatus(
            utc_timestamp=now_ts,
            local_timestamp=now_ts + 3600,
            uptime_seconds=1000,
            dst_type=4,
            tz_offset_minutes=60,
        )
        coordinator.gateway_clock_read_at_utc = now_utc
        assert entity.available is True
        assert entity.native_value == "synced"
        attrs = entity.extra_state_attributes
        assert attrs is not None
        assert attrs["drift_seconds"] == 0
        assert attrs["dst_type"] == 4
        assert attrs["tz_offset_minutes"] == 60
        assert attrs["dst_rule_supported"] is True
        assert set(attrs) <= entity._unrecorded_attributes

        # Drifted UTC clock (> 120 s).
        coordinator.gateway_clock_status = GatewayClockStatus(
            utc_timestamp=now_ts + 300,
            local_timestamp=now_ts + 300 + 3600,
            uptime_seconds=1000,
            dst_type=4,
            tz_offset_minutes=60,
        )
        assert entity.native_value == "clock_drift"
        assert entity.extra_state_attributes is not None
        assert entity.extra_state_attributes["drift_seconds"] == 300

        # Timezone / DST mismatch.
        coordinator.gateway_clock_status = GatewayClockStatus(
            utc_timestamp=now_ts,
            local_timestamp=now_ts,
            uptime_seconds=1000,
            dst_type=0,
            tz_offset_minutes=0,
        )
        assert entity.native_value == "tz_mismatch"

        # No NTP lock.
        coordinator.gateway_clock_status = GatewayClockStatus(
            utc_timestamp=None,
            local_timestamp=None,
            uptime_seconds=1000,
            dst_type=4,
            tz_offset_minutes=60,
        )
        assert entity.native_value == "no_ntp"

        # Unsupported timezone falls back cleanly to unknown (None).
        hass.config.time_zone = "Invalid/Timezone"
        assert entity.native_value is None
        assert entity.extra_state_attributes is not None
        assert entity.extra_state_attributes["dst_rule_supported"] is False

        # Gateway offline marks clock status unavailable.
        hass.config.time_zone = "Europe/Berlin"
        coordinator.last_update_success = False
        assert entity.available is False

    async def test_optional_gateway_diagnostic_toggles_read_on_add_and_remove(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = _coordinator()
        optional_entity = MeltemGatewayDiagnosticSensor(
            coordinator, "entry", _GATEWAY_SENSORS["gateway_uptime"]
        )
        optional_entity.hass = hass
        try:
            await optional_entity.async_added_to_hass()
            coordinator.set_optional_gateway_read_enabled.assert_called_once_with(
                "uptime", "gateway_uptime", True
            )
        finally:
            _run_on_remove(optional_entity)
        assert coordinator.set_optional_gateway_read_enabled.call_args_list == [
            call("uptime", "gateway_uptime", True),
            call("uptime", "gateway_uptime", False),
        ]

        coordinator.set_optional_gateway_read_enabled.reset_mock()
        local_entity = MeltemGatewayDiagnosticSensor(
            coordinator, "entry", _GATEWAY_SENSORS["gateway_response_time"]
        )
        local_entity.hass = hass
        try:
            await local_entity.async_added_to_hass()
        finally:
            _run_on_remove(local_entity)
        coordinator.set_optional_gateway_read_enabled.assert_not_called()

    def test_gateway_aggregate_writes_use_single_consistent_snapshot(self) -> None:
        coordinator = _coordinator()
        coordinator.rooms = [_ROOM]
        entity = MeltemGatewayAggregateSensor(
            coordinator, "entry", _GATEWAY_AGGREGATES["gateway_supply_air_flow"]
        )
        snapshots = [
            GatewayAggregate(45, {"complete": True, "unknown_units": {}}),
            GatewayAggregate(None, {"complete": False, "unknown_units": {"unit_1": "Living Room"}}),
        ]
        observed: list[tuple[object, object]] = []

        def _capture_state(self: MeltemGatewayAggregateSensor) -> None:
            observed.append((self.native_value, self.extra_state_attributes))

        with (
            patch(
                "custom_components.meltem_ventilation.sensor.gateway_aggregate",
                side_effect=snapshots,
            ) as aggregate_mock,
            patch.object(
                Entity, "_async_write_ha_state", autospec=True, side_effect=_capture_state
            ),
        ):
            entity._async_write_ha_state()
            assert aggregate_mock.call_count == 1
            assert observed == [(45, {"complete": True, "unknown_units": {}})]
            # Cache is cleared after the write so subsequent reads recompute fresh data.
            assert entity.native_value is None
            assert aggregate_mock.call_count == 2

        with (
            patch(
                "custom_components.meltem_ventilation.sensor.gateway_aggregate",
                side_effect=snapshots,
            ) as aggregate_mock,
            patch.object(
                Entity,
                "_async_write_ha_state",
                autospec=True,
                side_effect=RuntimeError("write failed"),
            ),
        ):
            with pytest.raises(RuntimeError, match="write failed"):
                entity._async_write_ha_state()
            # Cache is cleared even if writing state raises.
            assert entity.native_value is None
            assert aggregate_mock.call_count == 2

    def test_gateway_aggregate_skips_irrelevant_room_updates(self) -> None:
        room_f = RoomConfig(key="unit_1", name="Living Room", profile="ii_f", slave=2)
        room_plain = RoomConfig(key="unit_2", name="Hallway", profile="ii_plain", slave=3)
        coordinator = _coordinator()
        coordinator.rooms = [room_f, room_plain]
        entity = MeltemGatewayAggregateSensor(
            coordinator, "entry", _GATEWAY_AGGREGATES["gateway_heat_recovery_power"]
        )

        with patch.object(entity, "async_write_ha_state") as write_state:
            # Plain-room updates do not affect thermal power aggregates.
            coordinator.room_updated.side_effect = lambda rk: rk == "unit_2"
            entity._handle_coordinator_update()
            write_state.assert_not_called()

            # Updates for a capable room do refresh the aggregate.
            coordinator.room_updated.side_effect = lambda rk: rk == "unit_1"
            entity._handle_coordinator_update()
            assert write_state.call_count == 1

            # Coordinator failures always propagate even if room_updated is False.
            coordinator.last_update_success = False
            coordinator.room_updated.side_effect = lambda _rk: False
            entity._handle_coordinator_update()
            assert write_state.call_count == 2


# ---------------------------------------------------------------------------
#  Room diagnostics and native values
# ---------------------------------------------------------------------------


class TestRoomDiagnostics:
    def test_timestamp_stays_visible_without_live_data(self) -> None:
        coordinator = _coordinator()
        coordinator.last_update_success = False
        timestamp = dt_util.utcnow()
        coordinator.last_successful_room_update.return_value = timestamp
        description = next(
            item for item in ROOM_DIAGNOSTIC_DESCRIPTIONS if item.key == "last_successful_update"
        )
        entity = MeltemRoomDiagnosticSensor(coordinator, _ROOM, description)
        assert entity.native_value == timestamp
        assert entity.available is True
        coordinator.last_successful_room_update.assert_called_once_with("unit_1")


class TestSensorNativeValue:
    @pytest.mark.parametrize(
        ("supply", "extract", "expected"),
        [(30, 40, -10), (0, 0, 0), (40, 30, 10), (None, 30, None), (30, None, None)],
    )
    def test_balance_requires_both_directions(
        self, supply: int | None, extract: int | None, expected: int | None
    ) -> None:
        coordinator = _coordinator(RoomState(supply_air_flow=supply, extract_air_flow=extract))
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS["airflow_balance"])
        assert sensor.native_value == expected
        coordinator.read_group_available.return_value = False
        assert sensor.available is False

    @pytest.mark.parametrize(
        ("key", "state", "expected"),
        [
            pytest.param("exhaust_temperature", RoomState(exhaust_temperature=22.5), 22.5),
            pytest.param("humidity_extract_air", RoomState(humidity_extract_air=55), 55),
            pytest.param(
                "absolute_humidity_extract_air",
                RoomState(absolute_humidity_extract_air=8.64),
                8.64,
            ),
            pytest.param(
                "absolute_humidity_supply_air",
                RoomState(absolute_humidity_supply_air=7.21),
                7.21,
            ),
            pytest.param("co2_extract_air", RoomState(co2_extract_air=800), 800),
            pytest.param("voc_supply_air", RoomState(voc_supply_air=120), 120),
            pytest.param(
                "extract_air_flow", RoomState(extract_air_flow=65, supply_air_flow=70), 65
            ),
            pytest.param("operating_hours", RoomState(operating_hours=12345), 12345),
            pytest.param("days_until_filter_change", RoomState(days_until_filter_change=90), 90),
            pytest.param("exhaust_temperature", RoomState(), None, id="not-read-yet"),
            pytest.param("exhaust_temperature", None, None, id="room-missing"),
        ],
    )
    def test_native_value_comes_from_the_room_state(
        self, key: str, state: RoomState | None, expected: float | None
    ) -> None:
        assert _sensor(key, state).native_value == expected

    def test_value_follows_the_coordinator_data(self) -> None:
        sensor = _sensor("extract_air_flow", RoomState(extract_air_flow=10))
        assert sensor.native_value == 10

        sensor.coordinator.data = {"unit_1": RoomState(extract_air_flow=80)}
        with patch.object(sensor, "async_write_ha_state") as write_state:
            sensor._handle_coordinator_update()

        write_state.assert_called_once_with()
        assert sensor.native_value == 80


# ---------------------------------------------------------------------------
#  Availability
# ---------------------------------------------------------------------------


class TestSensorAvailability:
    @pytest.mark.parametrize(
        ("key", "stale_group", "available"),
        [
            ("supply_air_flow", "flow", False),
            ("exhaust_temperature", "flow", True),
            ("exhaust_temperature", "temperature", False),
            ("exhaust_temperature", "air_quality", True),
            ("humidity_extract_air", "temperature", True),
            ("humidity_extract_air", "air_quality", False),
            ("absolute_humidity_extract_air", "temperature", False),
            ("absolute_humidity_extract_air", "air_quality", False),
            ("absolute_humidity_extract_air", "flow", True),
        ],
    )
    def test_sensor_follows_the_freshness_of_its_own_read_group(
        self, key: str, stale_group: str, available: bool
    ) -> None:
        state = RoomState(
            supply_air_flow=30,
            exhaust_temperature=22.5,
            humidity_extract_air=55,
            absolute_humidity_extract_air=8.6,
        )
        sensor = _sensor(key, state)
        with patch.object(
            sensor.coordinator,
            "read_group_available",
            side_effect=lambda _room_key, group: group != stale_group,
        ):
            assert sensor.available is available
            # A stale value stays readable; only its availability changes.
            assert sensor.native_value is not None
            assert sensor.native_value == getattr(state, key)

    @pytest.mark.parametrize(
        ("key", "group"),
        [
            ("rf_last_seen_age_seconds", "rf_last_seen"),
            ("rf_signal_strength", "rf_signal"),
        ],
    )
    def test_bridge_local_rf_sensors_stay_available_during_unit_rf_outage(
        self, key: str, group: str
    ) -> None:
        state = RoomState(rf_last_seen_age_seconds=360, rf_signal_strength=-78)
        coordinator = _coordinator(state)
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS[key])
        coordinator.room_available.return_value = False

        assert sensor.available is True
        assert sensor.native_value == getattr(state, key)

        coordinator.read_group_available.side_effect = lambda _rk, grp: grp != group
        assert sensor.available is False

        coordinator.read_group_available.side_effect = None
        coordinator.last_update_success = False
        assert sensor.available is False


class TestHeatRecoverySensors:
    @pytest.mark.parametrize(
        "key",
        ["heat_recovery_efficiency", "heat_recovery_power", "heat_loss_power"],
    )
    @pytest.mark.parametrize(
        ("temp_available", "flow_available", "expected"),
        [
            (True, True, True),
            (False, True, False),
            (True, False, False),
        ],
    )
    def test_derived_heat_sensors_require_both_temperature_and_flow_groups(
        self,
        key: str,
        temp_available: bool,
        flow_available: bool,
        expected: bool,
    ) -> None:
        state = RoomState(
            outdoor_air_temperature=4.0,
            extract_air_temperature=21.5,
            supply_air_temperature=19.0,
            supply_air_flow=40,
            extract_air_flow=40,
        )
        sensor = _sensor(key, state)
        availability = {"temperature": temp_available, "flow": flow_available}
        with patch.object(
            sensor.coordinator,
            "read_group_available",
            side_effect=lambda _room_key, group: availability[group],
        ):
            assert sensor.available is expected
        assert sensor.native_value is not None

    @pytest.mark.parametrize(
        ("description", "expected_delta"),
        [
            # 40 m3/h * 0.34 * 15 K = 204 W; over 60 s -> 0.0034 kWh.
            (HEAT_RECOVERY_ENERGY_DESCRIPTION, 0.0034),
            # 40 m3/h * 0.34 * 5 K = 68 W; over 60 s -> 0.001133 kWh.
            (HEAT_LOSS_ENERGY_DESCRIPTION, 0.0011),
        ],
    )
    async def test_thermal_energy_restores_and_integrates_fresh_samples(
        self,
        hass: HomeAssistant,
        freezer: FrozenDateTimeFactory,
        description: MeltemThermalEnergySensorDescription,
        expected_delta: float,
    ) -> None:
        freezer.move_to("2026-11-02T12:00:00+00:00")
        coordinator = _coordinator(_THERMAL_STATE_1)
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, description)
        sensor.hass = hass
        assert sensor.entity_registry_enabled_default is False

        with (
            patch.object(
                sensor,
                "async_get_last_sensor_data",
                return_value=SensorExtraStoredData(
                    native_value=1.25, native_unit_of_measurement="kWh"
                ),
            ),
            patch.object(sensor, "async_write_ha_state"),
        ):
            await sensor.async_added_to_hass()
            assert sensor.native_value == 1.25
            assert sensor.available is True

            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            after_first = 1.25 + expected_delta
            assert sensor.native_value == pytest.approx(after_first, abs=1e-4)

            # Outage gap (> 180 s) does not integrate stale power across the gap.
            freezer.tick(timedelta(minutes=10))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_first, abs=1e-4)

            # Updates for another unit are ignored.
            coordinator.room_updated.return_value = False
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_first, abs=1e-4)

            # Missing power and stale read groups reset the integration baseline cleanly.
            coordinator.room_updated.return_value = True
            coordinator.data = {"unit_1": RoomState()}
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_first, abs=1e-4)

            coordinator.data = {"unit_1": _THERMAL_STATE_1}
            coordinator.read_group_fresh.return_value = False
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_first, abs=1e-4)

            # Returning fresh data only re-seeds the baseline; the following interval integrates.
            coordinator.read_group_fresh.return_value = True
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_first, abs=1e-4)

            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_first + expected_delta, abs=1e-4)

            coordinator.read_group_available.side_effect = lambda _rk, grp: grp != "flow"
            assert sensor.available is False

    async def test_heat_recovery_energy_ignores_invalid_restored_values(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = _coordinator(read_group_fresh=False)
        for invalid in (
            (-0.5, UnitOfEnergy.KILO_WATT_HOUR),
            (True, UnitOfEnergy.KILO_WATT_HOUR),
            ("unknown", UnitOfEnergy.KILO_WATT_HOUR),
            (math.nan, UnitOfEnergy.KILO_WATT_HOUR),
            (math.inf, UnitOfEnergy.KILO_WATT_HOUR),
            (Decimal("-1.0"), UnitOfEnergy.KILO_WATT_HOUR),
            (1e308, UnitOfEnergy.TERA_WATT_HOUR),
            (1.5, "W"),
            (1.5, "invalid_unit"),
            None,
        ):
            sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM)
            sensor.hass = hass
            restored = (
                None
                if invalid is None
                else SensorExtraStoredData(
                    native_value=invalid[0],
                    native_unit_of_measurement=invalid[1],
                )
            )
            with patch.object(sensor, "async_get_last_sensor_data", return_value=restored):
                await sensor.async_added_to_hass()
            assert sensor.native_value == 0.0
            assert math.copysign(1.0, sensor.native_value) == 1.0

    @pytest.mark.parametrize(
        ("native_value", "unit", "expected_kwh"),
        [
            (Decimal("1.5"), UnitOfEnergy.KILO_WATT_HOUR, 1.5),
            (2.25, None, 2.25),
            (1250, UnitOfEnergy.WATT_HOUR, 1.25),
            (3.6, UnitOfEnergy.MEGA_JOULE, 1.0),
        ],
    )
    async def test_heat_recovery_energy_restores_decimal_and_converts_energy_units(
        self,
        hass: HomeAssistant,
        native_value: float | int | Decimal,
        unit: str | None,
        expected_kwh: float,
    ) -> None:
        coordinator = _coordinator(read_group_fresh=False)
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM)
        sensor.hass = hass
        restored = SensorExtraStoredData(native_value=native_value, native_unit_of_measurement=unit)
        with patch.object(sensor, "async_get_last_sensor_data", return_value=restored):
            await sensor.async_added_to_hass()
        assert sensor.native_value == pytest.approx(expected_kwh, abs=1e-4)

    async def test_thermal_energy_restores_before_subscribing_to_updates(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = _coordinator(_THERMAL_STATE_1)
        coordinator.rooms = [_ROOM]

        room_sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM)
        room_sensor.hass = hass
        observed_room_value: list[float] = []

        def _record_room(*_args: object, **_kwargs: object) -> Callable[[], None]:
            observed_room_value.append(room_sensor.native_value)
            return lambda: None

        coordinator.async_add_listener.side_effect = _record_room
        with patch.object(
            room_sensor,
            "async_get_last_sensor_data",
            return_value=SensorExtraStoredData(
                native_value=42.5, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
            ),
        ):
            await room_sensor.async_added_to_hass()
        assert observed_room_value == [42.5]

        gateway_sensor = MeltemGatewayHeatRecoveryEnergySensor(coordinator, "gateway-entry")
        gateway_sensor.hass = hass
        observed_gateway_values: list[float] = []

        def _record_gateway(*_args: object, **_kwargs: object) -> Callable[[], None]:
            observed_gateway_values.append(gateway_sensor.native_value)
            return lambda: None

        coordinator.async_add_listener.side_effect = _record_gateway
        coordinator.async_add_diagnostic_listener.side_effect = _record_gateway
        with patch.object(
            gateway_sensor,
            "async_get_last_sensor_data",
            return_value=SensorExtraStoredData(
                native_value=99.25, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
            ),
        ):
            await gateway_sensor.async_added_to_hass()
        assert observed_gateway_values == [99.25]
        coordinator.async_add_diagnostic_listener.assert_not_called()

    async def test_thermal_energy_uses_monotonic_clock_and_rejects_invalid_power(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        clock.now = 1000.0
        power_value: list[float | None] = [204.0]
        description = replace(
            HEAT_RECOVERY_ENERGY_DESCRIPTION,
            power_fn=lambda _state: power_value[0],
        )
        coordinator = _coordinator(RoomState(supply_air_flow=40))
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, description)
        sensor.hass = hass

        with (
            patch.object(
                sensor,
                "async_get_last_sensor_data",
                return_value=SensorExtraStoredData(
                    native_value=1.0, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
                ),
            ),
            patch.object(sensor, "async_write_ha_state"),
        ):
            await sensor.async_added_to_hass()
            assert sensor.native_value == 1.0

            # Monotonic time advances by 60 s -> +0.0034 kWh.
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            # Negative, NaN, inf, and bool power samples reset the integrator without decreasing.
            for bad_power in (-50.0, math.nan, math.inf, True):
                power_value[0] = bad_power
                clock.now += 30.0
                sensor._handle_coordinator_update()
                assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            # First valid reading after reset only seeds a fresh baseline (no gap spike).
            power_value[0] = 204.0
            clock.now += 30.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            # Coordinator outage or unavailable room resets baseline and skips integration.
            coordinator.room_available.return_value = False
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            coordinator.room_available.return_value = True
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            coordinator.last_update_success = False
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            coordinator.last_update_success = True
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0068, abs=1e-4)

    @pytest.mark.parametrize(
        ("key", "expected_total"),
        [
            # 40 * 0.34 * 15 (204 W) + 30 * 0.34 * 10 (102 W) = 306 W.
            ("gateway_heat_recovery_power", 306.0),
            # 40 * 0.34 * 5 (68 W) + 30 * 0.34 * 5 (51 W) = 119 W.
            ("gateway_heat_loss_power", 119.0),
        ],
    )
    def test_gateway_thermal_power_sums_capable_units_and_tracks_incomplete_data(
        self,
        key: str,
        expected_total: float,
    ) -> None:
        coordinator, room_plain = _thermal_gateway_coordinator()
        entity = MeltemGatewayAggregateSensor(coordinator, "entry", _GATEWAY_AGGREGATES[key])
        assert entity.entity_registry_enabled_default is False

        assert entity.native_value == pytest.approx(expected_total)
        assert entity.extra_state_attributes == {"complete": True, "unknown_units": {}}

        # A stale flow or temperature group on one capable unit marks the total incomplete.
        coordinator.read_group_available.side_effect = lambda rk, grp: (
            not (rk == "unit_2" and grp == "flow")
        )
        assert entity.native_value is None
        assert entity.extra_state_attributes == {
            "complete": False,
            "unknown_units": {"unit_2": "Bedroom"},
        }

        # With only plain units, no capable unit exists so the total stays None.
        coordinator.rooms = [room_plain]
        assert entity.native_value is None
        assert entity.extra_state_attributes == {"complete": False, "unknown_units": {}}

    @pytest.mark.parametrize(
        ("description", "first_delta", "both_delta"),
        [
            # unit_1: +204 W * 60 s = +0.0034; unit_2: +102 W * 60 s = +0.0017 -> +0.0051.
            (GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION, 0.0034, 0.0051),
            # unit_1: +68 W * 60 s = +0.001133; unit_2: +51 W * 60 s = +0.00085 -> +0.001983.
            (GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION, 0.0011, 0.002),
        ],
    )
    async def test_gateway_thermal_energy_integrates_staggered_capable_units(
        self,
        hass: HomeAssistant,
        freezer: FrozenDateTimeFactory,
        description: MeltemThermalEnergySensorDescription,
        first_delta: float,
        both_delta: float,
    ) -> None:
        freezer.move_to("2026-11-02T12:00:00+00:00")
        coordinator, _ = _thermal_gateway_coordinator()
        sensor = MeltemGatewayHeatRecoveryEnergySensor(coordinator, "gateway-entry", description)
        sensor.hass = hass
        assert sensor.entity_registry_enabled_default is False

        with (
            patch.object(
                sensor,
                "async_get_last_sensor_data",
                return_value=SensorExtraStoredData(
                    native_value=2.0, native_unit_of_measurement="kWh"
                ),
            ),
            patch.object(sensor, "async_write_ha_state") as write_state,
        ):
            await sensor.async_added_to_hass()
            assert sensor.native_value == 2.0
            assert sensor.available is True

            # Only plain unit updated -> gateway energy skips writing state.
            coordinator.room_updated.side_effect = lambda rk: rk == "unit_3"
            freezer.tick(timedelta(seconds=30))
            sensor._handle_coordinator_update()
            write_state.assert_not_called()

            # Staggered update of unit_1 after 60 s.
            coordinator.room_updated.side_effect = lambda rk: rk == "unit_1"
            freezer.tick(timedelta(seconds=30))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(2.0 + first_delta, abs=1e-4)
            assert write_state.call_count == 1

            # Staggered update of unit_2 at 60 s while unit_1 is stale -> unit_2 still integrates.
            coordinator.room_updated.side_effect = lambda rk: rk in {"unit_1", "unit_2"}
            coordinator.read_group_fresh.side_effect = lambda rk, _grp: rk == "unit_2"
            coordinator.read_group_available.side_effect = lambda rk, _grp: rk == "unit_2"
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(2.0 + both_delta, abs=1e-4)
            assert sensor.available is True

            # Missing room data resets that unit's integrator cleanly.
            coordinator.data = {"unit_2": RoomState()}
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(2.0 + both_delta, abs=1e-4)

            # When all capable units become unavailable or coordinator fails, available is False.
            coordinator.read_group_available.side_effect = None
            coordinator.read_group_available.return_value = False
            assert sensor.available is False

            # Coordinator failure resets integrators and still writes unavailable state.
            coordinator.last_update_success = False
            assert sensor.available is False
            write_calls_before = write_state.call_count
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert write_state.call_count == write_calls_before + 1
            assert sensor.native_value == pytest.approx(2.0 + both_delta, abs=1e-4)

            # Unavailable room resets that room's integrator without integrating stale power.
            coordinator.last_update_success = True
            coordinator.read_group_available.return_value = True
            coordinator.read_group_fresh.side_effect = None
            coordinator.read_group_fresh.return_value = True
            coordinator.room_available.return_value = False
            coordinator.data = {"unit_1": _THERMAL_STATE_1}
            assert sensor.available is False
            coordinator.room_updated.side_effect = lambda rk: rk == "unit_1"
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(2.0 + both_delta, abs=1e-4)

    async def test_thermal_energy_trapezoidal_rule_gap_boundaries_and_overflow_guards(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        clock.now = 1000.0
        power_value: list[float | None] = [100.0]
        description = replace(
            HEAT_RECOVERY_ENERGY_DESCRIPTION,
            power_fn=lambda _state: power_value[0],
        )
        coordinator = _coordinator(RoomState(supply_air_flow=40))
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, description)
        sensor.hass = hass

        with (
            patch.object(
                sensor,
                "async_get_last_sensor_data",
                return_value=SensorExtraStoredData(
                    native_value=-0.0, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
                ),
            ),
            patch.object(sensor, "async_write_ha_state"),
        ):
            await sensor.async_added_to_hass()
            assert sensor.native_value == 0.0
            assert math.copysign(1.0, sensor.native_value) == 1.0

            # Varying power uses the trapezoidal average: (100 + 300) / 2 = 200 W over 60 s.
            power_value[0] = 300.0
            clock.now += 60.0
            sensor._handle_coordinator_update()
            expected = 200.0 * 60.0 / 3_600_000.0
            assert sensor.native_value == round(expected, 4)

            # Exact max-gap boundary still integrates: (300 + 100) / 2 = 200 W over 180 s.
            power_value[0] = 100.0
            clock.now += HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS
            sensor._handle_coordinator_update()
            expected += 200.0 * HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS / 3_600_000.0
            assert sensor.native_value == round(expected, 4)

            # Exceeding max-gap skips integration across the gap and re-seeds the baseline.
            power_value[0] = 360.0
            clock.now += HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS + 0.001
            sensor._handle_coordinator_update()
            assert sensor.native_value == round(expected, 4)

            # Next fresh sample after the gap integrates from the re-seeded baseline.
            clock.now += 60.0
            sensor._handle_coordinator_update()
            expected += 360.0 * 60.0 / 3_600_000.0
            assert sensor.native_value == round(expected, 4)

            # Zero and backward clock steps skip integration without losing accumulated energy.
            power_value[0] = 180.0
            sensor._handle_coordinator_update()
            clock.now -= 5.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == round(expected, 4)

            # Sub-0.0001 kWh increments accumulate without rounding loss across short ticks.
            # 18 W * 10 s = 0.00005 kWh; 4 ticks add +0.0002 kWh cleanly.
            before_small = sensor.native_value
            power_value[0] = 18.0
            sensor._handle_coordinator_update()
            for _ in range(4):
                clock.now += 10.0
                sensor._handle_coordinator_update()
            expected += 18.0 * 40.0 / 3_600_000.0
            assert sensor.native_value == round(expected, 4)
            assert sensor.native_value > before_small

            # Non-finite monotonic timestamp resets the integrator safely.
            clock.now = math.nan
            sensor._handle_coordinator_update()
            clock.now = 5000.0
            power_value[0] = 360.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == round(expected, 4)

            # Restore payload retains accumulated kWh even while the entity is unavailable.
            coordinator.read_group_available.return_value = False
            assert sensor.available is False
            assert sensor.extra_restore_state_data == SensorExtraStoredData(
                native_value=sensor.native_value,
                native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
            )

        # Large finite power does not overflow intermediate trapezoidal sums, and
        # adding onto sys.float_info.max keeps native_value finite.
        extreme = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, description)
        extreme.hass = hass
        coordinator.read_group_available.return_value = True
        clock.now = 100.0
        power_value[0] = 1e308
        with (
            patch.object(
                extreme,
                "async_get_last_sensor_data",
                return_value=SensorExtraStoredData(
                    native_value=sys.float_info.max,
                    native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
                ),
            ),
            patch.object(extreme, "async_write_ha_state"),
        ):
            await extreme.async_added_to_hass()
            clock.now += 60.0
            extreme._handle_coordinator_update()
            assert math.isfinite(extreme.native_value)
            assert extreme.native_value == sys.float_info.max

        finite_large = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, description)
        finite_large.hass = hass
        clock.now = 100.0
        power_value[0] = 1e308
        with (
            patch.object(finite_large, "async_get_last_sensor_data", return_value=None),
            patch.object(finite_large, "async_write_ha_state"),
        ):
            await finite_large.async_added_to_hass()
            clock.now += 60.0
            finite_large._handle_coordinator_update()
            assert math.isfinite(finite_large.native_value)
            assert finite_large.native_value == pytest.approx(
                1e308 * (60.0 / 3_600_000.0), rel=1e-12
            )

    async def test_gateway_thermal_energy_uses_energy_entity_capability_key(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        # Room supports heat_recovery_energy/heat_loss_energy without the power keys;
        # gateway energy capability must align with GATEWAY_REQUIRED_ROOM_ENTITY.
        energy_only_room = RoomConfig(
            key="unit_energy",
            name="Study",
            profile="ii_f",
            slave=5,
            supported_entity_keys=frozenset({"heat_recovery_energy", "heat_loss_energy"}),
        )
        coordinator = _coordinator()
        coordinator.rooms = [energy_only_room]
        coordinator.data = {"unit_energy": _THERMAL_STATE_1}

        clock.now = 100.0
        for description, expected_delta in (
            (GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION, 0.0034),
            (GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION, 0.0011),
        ):
            sensor = MeltemGatewayHeatRecoveryEnergySensor(
                coordinator, "gateway-entry", description
            )
            sensor.hass = hass
            with (
                patch.object(sensor, "async_get_last_sensor_data", return_value=None),
                patch.object(sensor, "async_write_ha_state"),
            ):
                await sensor.async_added_to_hass()
                assert sensor.available is True
                clock.now += 60.0
                sensor._handle_coordinator_update()
                assert sensor.native_value == pytest.approx(expected_delta, abs=1e-4)

    async def test_heat_loss_energy_handles_one_sided_airflow_without_dropping_total(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        one_sided = replace(_THERMAL_STATE_1, extract_air_flow=0)
        coordinator = _coordinator(_THERMAL_STATE_1)
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, HEAT_LOSS_ENERGY_DESCRIPTION)
        sensor.hass = hass
        clock.now = 100.0

        with (
            patch.object(
                sensor,
                "async_get_last_sensor_data",
                return_value=SensorExtraStoredData(
                    native_value=3.0, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
                ),
            ),
            patch.object(sensor, "async_write_ha_state"),
        ):
            await sensor.async_added_to_hass()
            clock.now += 60.0
            sensor._handle_coordinator_update()
            after_balanced = sensor.native_value
            assert after_balanced == pytest.approx(3.0011, abs=1e-4)

            # One-sided airflow yields heat_loss_power == None: total and availability stay intact.
            coordinator.data = {"unit_1": one_sided}
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.available is True
            assert sensor.native_value == after_balanced

            # Returning to balanced airflow seeds a new baseline without integrating across the gap.
            coordinator.data = {"unit_1": _THERMAL_STATE_1}
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == after_balanced

            # Integration resumes cleanly on the next balanced sample.
            clock.now += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(after_balanced + 0.0011, abs=1e-4)

    def test_heat_recovery_efficiency_extra_state_attributes(self) -> None:
        ok_state = RoomState(
            outdoor_air_temperature=4.0,
            extract_air_temperature=21.5,
            supply_air_temperature=19.0,
            supply_air_flow=40,
            extract_air_flow=40,
        )
        assert _sensor("heat_recovery_efficiency", ok_state).extra_state_attributes == {
            "calculation_status": "ok"
        }
        assert _sensor("heat_recovery_efficiency", RoomState()).extra_state_attributes == {
            "calculation_status": "missing_readings"
        }
        assert _sensor("exhaust_temperature", ok_state).extra_state_attributes is None


class TestSensorEdgeFallbacks:
    def test_cumulative_gateway_sensor_falls_back_when_diagnostics_absent(self) -> None:
        coordinator = mock_coordinator()
        coordinator.cumulative_diagnostics = None
        entity = MeltemCumulativeGatewayDiagnosticSensor(
            coordinator, TEST_ENTRY_ID, CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS[0]
        )

        assert entity.native_value == 0
        assert entity.extra_state_attributes is None

    async def test_static_room_sensors_do_not_subscribe_to_poll_updates(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = mock_coordinator()
        slave_sensor = MeltemModbusSlaveSensor(coordinator, _ROOM)
        slave_sensor.hass = hass
        await slave_sensor.async_added_to_hass()

        code_sensor = MeltemRoomAppSetupCodeSensor(coordinator, _ROOM)
        code_sensor.hass = hass
        coordinator.async_read_room_app_setup_code.return_value = None
        try:
            await code_sensor.async_added_to_hass()
            await hass.async_block_till_done()
        finally:
            _run_on_remove(code_sensor)

        coordinator.async_add_listener.assert_not_called()
        coordinator.async_read_room_app_setup_code.assert_awaited_once_with("unit_1")

    async def test_app_setup_code_sensor_updates_only_on_change_and_handles_removal(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = mock_coordinator()
        room = RoomConfig(
            key="unit_1",
            name="Unit 1",
            profile="ii_plain",
            slave=2,
            app_setup_code="R000042",
        )
        sensor = MeltemRoomAppSetupCodeSensor(coordinator, room)
        with patch.object(sensor, "async_write_ha_state") as write_state:
            # None, unchanged setup code, or Modbus failure skips redundant state writes.
            coordinator.async_read_room_app_setup_code.return_value = None
            await sensor._async_read_setup_code()
            assert sensor.native_value == "R000042"
            write_state.assert_not_called()

            coordinator.async_read_room_app_setup_code.return_value = "R000042"
            await sensor._async_read_setup_code()
            write_state.assert_not_called()

            coordinator.async_read_room_app_setup_code.side_effect = MeltemModbusError("timeout")
            await sensor._async_read_setup_code()
            assert sensor.native_value == "R000042"
            write_state.assert_not_called()

            # A newly observed code updates the entity and writes state once.
            coordinator.async_read_room_app_setup_code.side_effect = None
            coordinator.async_read_room_app_setup_code.return_value = "R000099"
            await sensor._async_read_setup_code()
            assert sensor.native_value == "R000099"
            write_state.assert_called_once()

            # Concurrent removal before the awaited read completes suppresses state writes.
            write_state.reset_mock()
            read_started = asyncio.Event()
            release_read = asyncio.Event()

            async def _slow_read(_room_key: str) -> str:
                read_started.set()
                await release_read.wait()
                return "R000100"

            coordinator.async_read_room_app_setup_code.side_effect = _slow_read
            sensor.hass = hass
            try:
                await sensor.async_added_to_hass()
                await read_started.wait()
            finally:
                _run_on_remove(sensor)
                release_read.set()
                await hass.async_block_till_done()
            assert sensor.native_value == "R000099"
            write_state.assert_not_called()

            # Even if removal happens right after await resolves, _removed blocks writes.
            sensor._removed = True
            coordinator.async_read_room_app_setup_code.side_effect = None
            coordinator.async_read_room_app_setup_code.return_value = "R000101"
            await sensor._async_read_setup_code()
            assert sensor.native_value == "R000099"
            write_state.assert_not_called()

        coordinator.async_read_room_app_setup_code.side_effect = asyncio.CancelledError
        with pytest.raises(asyncio.CancelledError):
            await sensor._async_read_setup_code()

    async def test_async_setup_entry_respects_room_supported_entity_keys(
        self, hass: HomeAssistant
    ) -> None:
        assert PARALLEL_UPDATES == 0
        coordinator = mock_coordinator()
        coordinator.rooms = [
            RoomConfig(
                key="unit_1",
                name="Unit 1",
                profile="ii_plain",
                slave=2,
                supported_entity_keys=frozenset({"exhaust_temperature"}),
                subentry_id="sub-1",
            ),
            RoomConfig(
                key="unit_2",
                name="Unit 2",
                profile="ii_f",
                slave=3,
                supported_entity_keys=frozenset(
                    {
                        "modbus_slave_id",
                        "app_setup_code",
                        "heat_recovery_energy",
                        "last_successful_update",
                    }
                ),
                subentry_id="sub-2",
            ),
        ]
        entry = MockConfigEntry(domain=DOMAIN, data={CONF_PORT: "/dev/ttyACM0"})
        entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
        added: list[tuple[list[Entity], str | None]] = []

        def _add_entities(
            new_entities: Iterable[Entity],
            update_before_add: bool = False,
            *,
            config_subentry_id: str | None = None,
        ) -> None:
            assert update_before_add is False
            added.append((list(new_entities), config_subentry_id))

        await async_setup_entry(hass, entry, _add_entities)

        gateway_batches = [batch for batch, subentry_id in added if subentry_id is None]
        assert len(gateway_batches) == 1
        gateway_keys = {entity.entity_description.key for entity in gateway_batches[0]}
        assert {
            "modbus_device_path",
            "gateway_uptime",
            "gateway_supply_air_flow",
            "gateway_heat_recovery_energy",
            "gateway_modbus_attempts_total",
        } <= gateway_keys
        assert "gateway_heat_recovery_power" not in gateway_keys
        assert "gateway_heat_loss_energy" not in gateway_keys

        room_batches_by_subentry = {
            subentry_id: batch for batch, subentry_id in added if subentry_id is not None
        }
        assert set(room_batches_by_subentry) == {"sub-1", "sub-2"}
        assert [entity.entity_description.key for entity in room_batches_by_subentry["sub-1"]] == [
            "exhaust_temperature"
        ]
        assert [
            (entity.entity_description.key, type(entity))
            for entity in room_batches_by_subentry["sub-2"]
        ] == [
            ("modbus_slave_id", MeltemModbusSlaveSensor),
            ("app_setup_code", MeltemRoomAppSetupCodeSensor),
            ("heat_recovery_energy", MeltemHeatRecoveryEnergySensor),
            ("last_successful_update", MeltemRoomDiagnosticSensor),
        ]


class TestBuildingPhysicsSensors:
    def test_dew_point_extract_air_metadata_value_and_availability(self) -> None:
        state = RoomState(extract_air_temperature=21.0, humidity_extract_air=60)
        coordinator = _coordinator(state)
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS["dew_point_extract_air"])

        assert sensor.entity_registry_enabled_default is False
        assert sensor.device_class is SensorDeviceClass.TEMPERATURE
        assert sensor.state_class is SensorStateClass.MEASUREMENT
        assert sensor.native_unit_of_measurement == UnitOfTemperature.CELSIUS
        assert sensor.suggested_display_precision == 1
        assert sensor.available is True
        assert sensor.native_value == pytest.approx(12.9, abs=0.1)

        # Requires both air_quality and temperature read groups.
        coordinator.read_group_available.side_effect = lambda _room, group: group != "temperature"
        assert sensor.available is False

        assert _sensor("dew_point_extract_air", RoomState()).native_value is None

    def test_mold_risk_extract_air_fallback_and_metadata(self) -> None:
        assert MOLD_RISK_DESCRIPTION.device_class is SensorDeviceClass.ENUM
        assert MOLD_RISK_DESCRIPTION.options == ["low", "elevated", "high"]
        assert MOLD_RISK_DESCRIPTION.state_class is None
        assert MOLD_RISK_DESCRIPTION.entity_category is EntityCategory.DIAGNOSTIC
        assert MOLD_RISK_DESCRIPTION.entity_registry_enabled_default is False

        coordinator = _coordinator(
            RoomState(
                extract_air_temperature=21.0,
                humidity_extract_air=76,
                extract_air_flow=30,
            )
        )
        coordinator.room_surface_temperature.return_value = None
        sensor = MeltemMoldRiskSensor(coordinator, _ROOM)

        assert sensor.available is True
        assert sensor.native_value == "high"
        assert sensor.extra_state_attributes == {
            "basis": "extract_air",
            "dew_point_c": 16.6,
            "surface_relative_humidity": None,
            "dew_point_margin_k": None,
            "extract_air_moving": True,
        }

        coordinator.data = {"unit_1": RoomState()}
        assert sensor.native_value is None
        assert sensor.extra_state_attributes is None

    async def test_mold_risk_external_surface_sensor_unit_conversion_and_live_updates(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            data={CONF_PORT: "/dev/ttyACM0"},
            options={
                CONF_SURFACE_TEMPERATURE_ENTITIES: {
                    "unit_1": "sensor.outer_wall_temp",
                }
            },
        )
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[_ROOM],
            max_requests_per_second=4.0,
        )
        coordinator.refresh_building_physics_options()
        coordinator.async_set_updated_data(
            {
                "unit_1": with_fresh_read_groups(
                    RoomState(
                        extract_air_temperature=21.0,
                        humidity_extract_air=55,
                        extract_air_flow=35,
                    ),
                    "air_quality",
                    "temperature",
                    "flow",
                )
            }
        )
        sensor = MeltemMoldRiskSensor(coordinator, _ROOM)
        sensor.hass = hass
        try:
            with patch.object(sensor, "async_write_ha_state") as write_state:
                await sensor.async_added_to_hass()

                # No state yet -> falls back cleanly to extract_air.
                assert sensor.native_value == "low"
                attrs_initial = sensor.extra_state_attributes
                assert attrs_initial is not None
                assert attrs_initial["basis"] == "extract_air"

                # Set cold surface temperature in °C -> triggers live update and escalates to high.
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "12.5",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS},
                )
                await hass.async_block_till_done()
                assert write_state.call_count == 1
                assert sensor.native_value == "high"
                attrs_celsius = sensor.extra_state_attributes
                assert attrs_celsius is not None
                assert attrs_celsius["basis"] == "surface_temperature"
                assert attrs_celsius["dew_point_margin_k"] == pytest.approx(0.9, abs=0.2)

                # °F value (68 °F == 20 °C) converts to °C and lowers risk back to low.
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "68.0",
                    {"unit_of_measurement": UnitOfTemperature.FAHRENHEIT},
                )
                await hass.async_block_till_done()
                assert write_state.call_count == 2
                assert coordinator.room_surface_temperature("unit_1") == pytest.approx(20.0)
                assert sensor.native_value == "low"
                attrs_fahrenheit = sensor.extra_state_attributes
                assert attrs_fahrenheit is not None
                assert attrs_fahrenheit["basis"] == "surface_temperature"

                # Kelvin value (286.15 K == 13.0 °C) converts to °C; single sample is smoothed
                # by in-memory hysteresis until a second sample confirms escalation to high.
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "286.15",
                    {"unit_of_measurement": UnitOfTemperature.KELVIN},
                )
                await hass.async_block_till_done()
                assert coordinator.room_surface_temperature("unit_1") == pytest.approx(13.0)
                assert sensor.native_value == "low"

                # A second cold-surface sample confirms escalation to high.
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "286.05",
                    {"unit_of_measurement": UnitOfTemperature.KELVIN},
                )
                await hass.async_block_till_done()
                assert sensor.native_value == "high"

                # Unavailable sensor state falls back to extract_air.
                hass.states.async_set("sensor.outer_wall_temp", "unavailable")
                await hass.async_block_till_done()
                assert coordinator.room_surface_temperature("unit_1") is None
                attrs_unavailable = sensor.extra_state_attributes
                assert attrs_unavailable is not None
                assert attrs_unavailable["basis"] == "extract_air"

                # Invalid non-temperature units, unitless non-temperature sensors, and
                # out-of-range temperatures are rejected safely.
                hass.states.async_set(
                    "sensor.outer_wall_temp", "55.0", {"unit_of_measurement": "%"}
                )
                assert coordinator.room_surface_temperature("unit_1") is None

                hass.states.async_set("sensor.outer_wall_temp", "18.0", {})
                assert coordinator.room_surface_temperature("unit_1") is None

                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "18.0",
                    {"device_class": SensorDeviceClass.TEMPERATURE},
                )
                assert coordinator.room_surface_temperature("unit_1") == pytest.approx(18.0)

                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "-60.0",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS},
                )
                assert coordinator.room_surface_temperature("unit_1") is None

                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "120.0",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS},
                )
                assert coordinator.room_surface_temperature("unit_1") is None

                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "nan",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS},
                )
                assert coordinator.room_surface_temperature("unit_1") is None

                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "18.0",
                    {"device_class": SensorDeviceClass.TEMPERATURE},
                )
                with patch.object(
                    hass.config,
                    "units",
                    SimpleNamespace(temperature_unit="invalid"),
                ):
                    assert coordinator.room_surface_temperature("unit_1") is None

                # Rebinding building physics unsubscribes prior surface listeners and skips
                # unknown or plain-profile rooms cleanly.
                hass.config_entries.async_update_entry(
                    entry,
                    options={
                        CONF_SURFACE_TEMPERATURE_ENTITIES: {
                            "unit_1": "sensor.outer_wall_temp",
                            "unknown_room": "sensor.other_wall",
                        }
                    },
                )
                coordinator.refresh_building_physics_options()

                # Attribute-only updates on the surface sensor do not trigger redundant writes.
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "19.0",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS, "battery": 90},
                )
                await hass.async_block_till_done()
                write_state.reset_mock()
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "19.0",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS, "battery": 89},
                )
                await hass.async_block_till_done()
                assert write_state.call_count == 0

                # Surface sensor updates firing while unloading are ignored cleanly.
                coordinator._unloading = True
                hass.states.async_set(
                    "sensor.outer_wall_temp",
                    "12.0",
                    {"unit_of_measurement": UnitOfTemperature.CELSIUS},
                )
                await hass.async_block_till_done()
                assert write_state.call_count == 0
                coordinator._unloading = False
        finally:
            _run_on_remove(sensor)
            await coordinator.async_shutdown()

    def test_mold_risk_gates_extract_air_flow_on_flow_group_and_signature_gates_ticks(
        self,
    ) -> None:
        coordinator = _coordinator(
            RoomState(
                extract_air_temperature=21.0,
                humidity_extract_air=55,
                extract_air_flow=35,
            )
        )
        coordinator.room_surface_temperature.return_value = None
        coordinator.read_group_available.side_effect = lambda _room, group: group != "flow"
        sensor = MeltemMoldRiskSensor(coordinator, _ROOM)

        # When flow group is unavailable, extract_air_moving is None (not stale True).
        attrs = sensor.extra_state_attributes
        assert attrs is not None
        assert attrs["extract_air_moving"] is None

        # Signature gating skips redundant state writes on small 0.1 °C temperature ticks.
        coordinator.read_group_available.side_effect = None
        coordinator.read_group_available.return_value = True
        with patch.object(sensor, "async_write_ha_state") as write_state:
            # Updates belonging to a different unit are ignored.
            coordinator.room_updated.return_value = False
            sensor._handle_coordinator_update()
            write_state.assert_not_called()
            coordinator.room_updated.return_value = True

            sensor._handle_coordinator_update()
            assert write_state.call_count == 1
            coordinator.data = {
                "unit_1": RoomState(
                    extract_air_temperature=21.1,
                    humidity_extract_air=55,
                    extract_air_flow=35,
                )
            }
            sensor._handle_coordinator_update()
            assert write_state.call_count == 1
            # Single-sample humidity spike is damped by hysteresis (no flapping write).
            coordinator.data = {
                "unit_1": RoomState(
                    extract_air_temperature=21.1,
                    humidity_extract_air=76,
                    extract_air_flow=35,
                )
            }
            sensor._handle_coordinator_update()
            assert write_state.call_count == 1
            assert sensor.native_value == "low"

            # A second consecutive high reading confirms escalation and triggers a state write.
            coordinator.data = {
                "unit_1": RoomState(
                    extract_air_temperature=21.1,
                    humidity_extract_air=77,
                    extract_air_flow=35,
                )
            }
            sensor._handle_coordinator_update()
            assert write_state.call_count == 2
            assert sensor.native_value == "high"

            # Boundary jitter within the 2% RH deadband (74%) stays high without flapping.
            coordinator.data = {
                "unit_1": RoomState(
                    extract_air_temperature=21.1,
                    humidity_extract_air=74,
                    extract_air_flow=35,
                )
            }
            sensor._handle_coordinator_update()
            assert write_state.call_count == 2
            assert sensor.native_value == "high"

    async def test_air_change_rate_sensor_computes_and_updates_on_option_change(
        self, hass: HomeAssistant
    ) -> None:
        assert AIR_CHANGE_RATE_DESCRIPTION.native_unit_of_measurement == "h⁻¹"
        assert AIR_CHANGE_RATE_DESCRIPTION.state_class is SensorStateClass.MEASUREMENT
        assert AIR_CHANGE_RATE_DESCRIPTION.suggested_display_precision == 2
        assert AIR_CHANGE_RATE_DESCRIPTION.entity_registry_enabled_default is False

        entry = MockConfigEntry(domain=DOMAIN, data={CONF_PORT: "/dev/ttyACM0"})
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[_ROOM],
            max_requests_per_second=4.0,
        )
        coordinator.async_set_updated_data(
            {
                "unit_1": with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=45),
                    "flow",
                )
            }
        )
        sensor = MeltemAirChangeRateSensor(coordinator, _ROOM)
        sensor.hass = hass
        try:
            with patch.object(sensor, "async_write_ha_state") as write_state:
                await sensor.async_added_to_hass()
                assert sensor.native_value is None

                hass.config_entries.async_update_entry(
                    entry, options={CONF_ROOM_VOLUMES: {"unit_1": 30.0}}
                )
                coordinator.refresh_building_physics_options()
                assert write_state.call_count == 1
                assert sensor.native_value == pytest.approx(1.5)
        finally:
            _run_on_remove(sensor)
            await coordinator.async_shutdown()

    async def test_gateway_din_coverage_sensor_live_updates_and_under_ventilation(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        assert GATEWAY_DIN_COVERAGE_DESCRIPTION.native_unit_of_measurement == PERCENTAGE
        assert GATEWAY_DIN_COVERAGE_DESCRIPTION.state_class is SensorStateClass.MEASUREMENT
        assert GATEWAY_DIN_COVERAGE_DESCRIPTION.suggested_display_precision == 0
        assert GATEWAY_DIN_COVERAGE_DESCRIPTION.entity_registry_enabled_default is False
        assert GATEWAY_DIN_COVERAGE_DESCRIPTION.entity_category is None

        clock.now = 1000.0

        entry = MockConfigEntry(domain=DOMAIN, data={CONF_PORT: "/dev/ttyACM0"})
        entry.add_to_hass(hass)
        room_2 = RoomConfig(key="unit_2", name="Bedroom", profile="ii_plain", slave=3)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[_ROOM, room_2],
            max_requests_per_second=4.0,
        )
        sensor = MeltemGatewayDinCoverageSensor(coordinator, entry.entry_id)
        sensor.hass = hass
        try:
            with patch.object(sensor, "async_write_ha_state") as write_state:
                await sensor.async_added_to_hass()

                # Unconfigured concept reports None.
                assert sensor.native_value is None
                assert sensor.extra_state_attributes is None

                # Configure 100 m² high insulation + room volumes for all rooms.
                hass.config_entries.async_update_entry(
                    entry,
                    options={
                        CONF_LIVING_AREA_M2: 100.0,
                        CONF_DIN_INSULATION_LEVEL: "high",
                        CONF_ROOM_VOLUMES: {"unit_1": 60.0, "unit_2": 40.0},
                    },
                )
                coordinator.refresh_building_physics_options()
                assert write_state.call_count == 1
                # Totals incomplete before flow reads -> nominal coverage None, targets visible.
                assert sensor.native_value is None
                attrs = sensor.extra_state_attributes
                assert attrs is not None
                assert attrs["nominal_m3h"] == 106.0
                assert attrs["moisture_protection_m3h"] == 32.0
                assert attrs["current_airflow_m3h"] is None
                assert attrs["total_room_volume_m3"] == 100.0
                assert attrs["house_air_change_rate"] is None

                # Supply 10 + 10 = 20 m³/h < FL (32.0) starts under-ventilation timer.
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(supply_air_flow=10, extract_air_flow=10),
                            "flow",
                            monotonic=clock.now,
                        ),
                        "unit_2": with_fresh_read_groups(
                            RoomState(supply_air_flow=10, extract_air_flow=10),
                            "flow",
                            monotonic=clock.now,
                        ),
                    }
                )
                assert sensor.native_value == pytest.approx(18.9)
                attrs = sensor.extra_state_attributes
                assert attrs is not None
                assert attrs["level_reached"] == "below_moisture_protection"
                assert attrs["under_ventilation_hint"] is False
                assert attrs["house_air_change_rate"] == pytest.approx(0.2)

                # Intermediate elapsed-hour ticks below 6 h do not churn state writes.
                write_state.reset_mock()
                clock.now += 1.0 * 3600.0
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(supply_air_flow=10, extract_air_flow=10),
                            "flow",
                            monotonic=clock.now,
                        ),
                        "unit_2": with_fresh_read_groups(
                            RoomState(supply_air_flow=10, extract_air_flow=10),
                            "flow",
                            monotonic=clock.now,
                        ),
                    }
                )
                assert write_state.call_count == 0

                # Advance past 6.0 hours while still below FL -> under_ventilation_hint flips True.
                clock.now += 5.5 * 3600.0
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(supply_air_flow=10, extract_air_flow=10),
                            "flow",
                            monotonic=clock.now,
                        ),
                        "unit_2": with_fresh_read_groups(
                            RoomState(supply_air_flow=10, extract_air_flow=10),
                            "flow",
                            monotonic=clock.now,
                        ),
                    }
                )
                assert write_state.call_count == 1
                attrs = sensor.extra_state_attributes
                assert attrs is not None
                assert attrs["under_ventilation_hint"] is True
                assert attrs["below_moisture_protection_hours"] == pytest.approx(6.5)

                # Increase airflow above nominal (60 + 60 = 120 m³/h) -> clears timer & hint.
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(supply_air_flow=60, extract_air_flow=60),
                            "flow",
                            monotonic=clock.now,
                        ),
                        "unit_2": with_fresh_read_groups(
                            RoomState(supply_air_flow=60, extract_air_flow=60),
                            "flow",
                            monotonic=clock.now,
                        ),
                    }
                )
                assert sensor.native_value == pytest.approx(113.2)
                attrs = sensor.extra_state_attributes
                assert attrs is not None
                assert attrs["level_reached"] == "nominal"
                assert attrs["covers_nominal"] is True
                assert attrs["under_ventilation_hint"] is False
                assert attrs["below_moisture_protection_hours"] is None

            # Exercise both uncached and cached _async_write_ha_state paths directly.
            sensor.entity_id = "sensor.meltem_gateway_din_ventilation_coverage"
            with patch.object(Entity, "_async_write_ha_state") as super_write:
                sensor._async_write_ha_state()
                assert super_write.call_count == 1
                assert sensor.native_value == pytest.approx(113.2)

                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(supply_air_flow=30, extract_air_flow=30),
                            "flow",
                            monotonic=clock.now,
                        ),
                        "unit_2": with_fresh_read_groups(
                            RoomState(supply_air_flow=30, extract_air_flow=30),
                            "flow",
                            monotonic=clock.now,
                        ),
                    }
                )
                assert super_write.call_count == 2
                assert sensor.native_value == pytest.approx(56.6)

            # Defensive guard: missing room state even if availability checks pass returns incomplete.
            coordinator.data = {}
            with (
                patch.object(coordinator, "room_available", return_value=True),
                patch.object(coordinator, "read_group_available", return_value=True),
            ):
                assert coordinator._whole_home_airflow_totals() == (None, None, False)
        finally:
            _run_on_remove(sensor)
            await coordinator.async_shutdown()


class TestLastFilterChangeSensor:
    async def test_last_filter_change_stays_available_offline_and_skips_diagnostic_timer(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        freezer.move_to("2026-10-15T09:30:00+00:00")
        entry = MockConfigEntry(domain=DOMAIN, data={CONF_PORT: "/dev/ttyACM0"})
        entry.add_to_hass(hass)
        store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=FakeCoordinatorClient(),
            rooms=[_ROOM],
            max_requests_per_second=4.0,
            filter_maintenance=store,
        )
        sensor = MeltemLastFilterChangeSensor(coordinator, _ROOM)
        sensor.hass = hass

        assert sensor.entity_description is LAST_FILTER_CHANGE_DESCRIPTION
        assert sensor.unique_id == f"{DOMAIN}_{entry.entry_id}_unit_1_last_filter_change"
        assert sensor.translation_key == "last_filter_change"
        assert sensor.device_class is SensorDeviceClass.TIMESTAMP
        assert sensor.state_class is None
        assert sensor.entity_category is EntityCategory.DIAGNOSTIC
        assert sensor.entity_registry_enabled_default is False
        assert sensor._unrecorded_attributes == frozenset(
            {"previous_remaining_days", "new_remaining_days", "history_count"}
        )

        try:
            with (
                patch.object(sensor, "async_write_ha_state") as write_state,
                patch.object(
                    coordinator,
                    "async_add_diagnostic_listener",
                    wraps=coordinator.async_add_diagnostic_listener,
                ) as diag_listener_spy,
            ):
                await sensor.async_added_to_hass()
                diag_listener_spy.assert_not_called()

                # Stays available even before any poll or during an outage.
                coordinator.last_update_success = False
                assert sensor.available is True
                assert sensor.native_value is None
                assert sensor.extra_state_attributes is None

                # Auto-detected reset via coordinator updates sensor immediately.
                coordinator.last_update_success = True
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(days_until_filter_change=80), "filter"
                        )
                    }
                )
                write_state.reset_mock()
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(days_until_filter_change=365), "filter"
                        )
                    }
                )
                # Confirm the upward jump on a second consecutive reading to reject single-sample glitches.
                coordinator.async_set_updated_data(
                    {
                        "unit_1": with_fresh_read_groups(
                            RoomState(days_until_filter_change=365), "filter"
                        )
                    }
                )
                assert write_state.call_count == 1
                assert sensor.native_value == datetime(2026, 10, 15, 9, 30, tzinfo=UTC)
                assert sensor.extra_state_attributes == {
                    "previous_remaining_days": 80,
                    "new_remaining_days": 365,
                    "history_count": 1,
                }
        finally:
            _run_on_remove(sensor)
            await coordinator.async_shutdown()
