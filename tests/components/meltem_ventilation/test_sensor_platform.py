"""Tests for sensor entity creation, native values, and availability."""

from __future__ import annotations

import asyncio
import math
from collections.abc import Callable
from dataclasses import replace
from datetime import UTC, datetime, timedelta
from decimal import Decimal
from types import SimpleNamespace
from typing import Any
from unittest.mock import MagicMock, PropertyMock, call, patch

import pytest
from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorExtraStoredData,
    SensorStateClass,
)
from homeassistant.const import (
    EntityCategory,
    UnitOfDensity,
    UnitOfEnergy,
    UnitOfTime,
    UnitOfVolumeFlowRate,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers.device_registry import CONNECTION_NETWORK_MAC, DeviceInfo
from homeassistant.helpers.typing import Undefined
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import entity as entity_module
from custom_components.meltem_ventilation.const import CONF_PORT, DOMAIN
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.entity import MeltemEntity
from custom_components.meltem_ventilation.models import (
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.sensor import (
    CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_SENSOR_DESCRIPTIONS,
    ROOM_DIAGNOSTIC_DESCRIPTIONS,
    SENSOR_DESCRIPTIONS,
    MeltemCumulativeGatewayDiagnosticSensor,
    MeltemGatewayAggregateSensor,
    MeltemGatewayDiagnosticSensor,
    MeltemModbusDevicePathSensor,
    MeltemModbusSlaveSensor,
    MeltemRoomAppSetupCodeSensor,
    MeltemRoomDiagnosticSensor,
    MeltemSensorEntity,
)
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION,
    GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION,
    HEAT_LOSS_ENERGY_DESCRIPTION,
    HEAT_RECOVERY_ENERGY_DESCRIPTION,
    MeltemGatewayHeatRecoveryEnergySensor,
    MeltemHeatRecoveryEnergySensor,
)

from .common import TEST_ENTRY_ID, mock_coordinator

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
_SENSORS = {description.key: description for description in SENSOR_DESCRIPTIONS}
_GATEWAY_SENSORS = {description.key: description for description in GATEWAY_SENSOR_DESCRIPTIONS}
_GATEWAY_AGGREGATES = {
    description.key: description for description in GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS
}


def _coordinator(state: RoomState | None = None) -> MagicMock:
    coordinator = mock_coordinator()
    coordinator.last_update_success = True
    coordinator.room_available.return_value = True
    coordinator.read_group_for_entity.side_effect = (
        MeltemDataUpdateCoordinator.read_group_for_entity
    )
    coordinator.read_group_available.return_value = True
    coordinator.data = {} if state is None else {"unit_1": state}
    type(coordinator).safe_data = property(
        lambda self: self.data if isinstance(self.data, dict) else {}
    )
    return coordinator


def _sensor(key: str, state: RoomState | None = None) -> MeltemSensorEntity:
    return MeltemSensorEntity(_coordinator(state), _ROOM, _SENSORS[key])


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
        sensor = _sensor("exhaust_temperature", RoomState(software_version=42))
        setattr(sensor.coordinator, "gateway_device_id", gateway_device_id)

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

    async def test_cumulative_gateway_counter_metadata_value_and_attributes(
        self, hass: HomeAssistant
    ) -> None:
        diagnostics = await CumulativeDiagnostics.async_create(hass, "sensor-entry")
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

    async def test_cumulative_gateway_counter_skips_unchanged_refreshes_and_updates_on_reset(
        self, hass: HomeAssistant
    ) -> None:
        from unittest.mock import patch

        diagnostics = await CumulativeDiagnostics.async_create(hass, "sensor-entry")
        coordinator = _coordinator()
        coordinator.cumulative_diagnostics = diagnostics
        callbacks: list[object] = []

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
        await entity.async_added_to_hass()
        assert len(callbacks) == 1
        refresh_cb = callbacks[0]
        assert callable(refresh_cb)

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
            await diagnostics.async_reset()
            assert write_state.call_count == 2
            await diagnostics.async_reset()
            assert write_state.call_count == 3

        for remove in entity._on_remove or []:
            remove()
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
        client = coordinator.client = MagicMock()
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
        descriptions = {description.key: description for description in GATEWAY_SENSOR_DESCRIPTIONS}

        assert descriptions["gateway_rf_load_current_hour"].suggested_display_precision == 2
        assert descriptions["gateway_rf_load_previous_hour"].suggested_display_precision == 2
        assert descriptions["gateway_response_time"].suggested_display_precision == 0
        assert descriptions["gateway_success_rate"].suggested_display_precision == 0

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
        sensor = _sensor("exhaust_temperature", RoomState(software_version=42))
        setattr(sensor.coordinator, "gateway_device_id", "gateway-device")

        info = sensor.device_info

        assert info.identifiers == {(DOMAIN, "unit_1")}
        assert info.manufacturer == "Meltem"
        name = info.name
        assert isinstance(name, str)
        assert "Living Room" in name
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
        sensor.hass = hass
        registry = MagicMock()

        with (
            patch.object(
                MeltemEntity,
                "device_entry",
                new_callable=PropertyMock,
                return_value=SimpleNamespace(id="device-1"),
            ),
            patch(
                "custom_components.meltem_ventilation.entity.dr.async_get",
                return_value=registry,
            ),
            patch(
                "homeassistant.helpers.update_coordinator.BaseCoordinatorEntity"
                "._handle_coordinator_update"
            ),
        ):
            sensor._handle_coordinator_update()

        registry.async_update_device.assert_called_once_with(
            "device-1", sw_version="42", hw_version="116852"
        )

    def test_coordinator_update_skips_device_registry_when_versions_match(
        self, hass: HomeAssistant
    ) -> None:
        sensor = _sensor("exhaust_temperature", RoomState(software_version=42))
        sensor.hass = hass
        registry = MagicMock()

        with (
            patch.object(
                MeltemEntity,
                "device_entry",
                new_callable=PropertyMock,
                return_value=SimpleNamespace(id="device-1", sw_version="42", hw_version="116852"),
            ),
            patch(
                "custom_components.meltem_ventilation.entity.dr.async_get",
                return_value=registry,
            ),
            patch(
                "homeassistant.helpers.update_coordinator.BaseCoordinatorEntity"
                "._handle_coordinator_update"
            ),
        ):
            sensor._handle_coordinator_update()

        registry.async_update_device.assert_not_called()

    def test_coordinator_update_preserves_persisted_sw_version_before_hours_read(
        self, hass: HomeAssistant
    ) -> None:
        sensor = _sensor("exhaust_temperature", RoomState(software_version=None))
        sensor.hass = hass
        registry = MagicMock()

        with (
            patch.object(
                MeltemEntity,
                "device_entry",
                new_callable=PropertyMock,
                return_value=SimpleNamespace(id="device-1", sw_version="42", hw_version="116852"),
            ),
            patch(
                "custom_components.meltem_ventilation.entity.dr.async_get",
                return_value=registry,
            ),
            patch(
                "homeassistant.helpers.update_coordinator.BaseCoordinatorEntity"
                "._handle_coordinator_update"
            ),
        ):
            sensor._handle_coordinator_update()

        registry.async_update_device.assert_not_called()

    def test_coordinator_update_pushes_hw_or_sw_version_without_wiping_the_other(
        self, hass: HomeAssistant
    ) -> None:
        sensor_hw_only = _sensor("exhaust_temperature", RoomState(software_version=None))
        sensor_hw_only.hass = hass
        registry = MagicMock()

        with (
            patch.object(
                MeltemEntity,
                "device_entry",
                new_callable=PropertyMock,
                return_value=SimpleNamespace(id="device-1", sw_version="42", hw_version=None),
            ),
            patch(
                "custom_components.meltem_ventilation.entity.dr.async_get",
                return_value=registry,
            ),
            patch(
                "homeassistant.helpers.update_coordinator.BaseCoordinatorEntity"
                "._handle_coordinator_update"
            ),
        ):
            sensor_hw_only._handle_coordinator_update()

        registry.async_update_device.assert_called_once_with(
            "device-1", sw_version=Undefined, hw_version="116852"
        )

        registry.reset_mock()
        room_no_product = replace(_ROOM, product_id=None)
        sensor_sw_only = MeltemSensorEntity(
            _coordinator(RoomState(software_version=42)),
            room_no_product,
            _SENSORS["exhaust_temperature"],
        )
        sensor_sw_only.hass = hass

        with (
            patch.object(
                MeltemEntity,
                "device_entry",
                new_callable=PropertyMock,
                return_value=SimpleNamespace(id="device-1", sw_version=None, hw_version="116852"),
            ),
            patch(
                "custom_components.meltem_ventilation.entity.dr.async_get",
                return_value=registry,
            ),
            patch(
                "homeassistant.helpers.update_coordinator.BaseCoordinatorEntity"
                "._handle_coordinator_update"
            ),
        ):
            sensor_sw_only._handle_coordinator_update()

        registry.async_update_device.assert_called_once_with(
            "device-1", sw_version="42", hw_version=Undefined
        )

    @pytest.mark.parametrize("updated", [False, True])
    def test_update_for_another_unit_is_skipped(self, hass: HomeAssistant, updated: bool) -> None:
        coordinator = _coordinator(RoomState(software_version=42))
        coordinator.room_updated.return_value = updated
        sensor = MeltemSensorEntity(coordinator, _ROOM, _SENSORS["exhaust_temperature"])
        sensor.hass = hass

        with patch(
            "homeassistant.helpers.update_coordinator.BaseCoordinatorEntity"
            "._handle_coordinator_update"
        ) as write_state:
            sensor._handle_coordinator_update()

        coordinator.room_updated.assert_called_once_with("unit_1")
        assert write_state.called is updated


# ---------------------------------------------------------------------------
#  Native value from room state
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
            "unit_1": RoomState(
                error_status=True, filter_change_due=False, supply_air_flow=0, extract_air_flow=15
            ),
            "unit_2": RoomState(
                error_status=False, filter_change_due=False, supply_air_flow=60, extract_air_flow=30
            ),
        }
        entity = MeltemGatewayAggregateSensor(coordinator, "entry", _GATEWAY_AGGREGATES[key])
        assert entity.native_value == expected
        attributes = entity.extra_state_attributes
        assert attributes is not None
        assert attributes["complete"] is True

        coordinator.read_group_available.side_effect = lambda room, group: room != "unit_2"
        assert entity.native_value is None
        attributes = entity.extra_state_attributes
        assert attributes is not None
        assert attributes["complete"] is False
        assert attributes["unknown_units"] == {"unit_2": "Other"}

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
        coordinator.client = MagicMock()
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
        coordinator = _coordinator(
            RoomState(
                outdoor_air_temperature=0.0,
                extract_air_temperature=20.0,
                supply_air_temperature=15.0,
                supply_air_flow=40,
                extract_air_flow=40,
            )
        )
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
        [(30, 40, -10), (0, 0, 0), (40, 30, 10), (None, 30, None)],
    )
    def test_balance_requires_both_directions(
        self, supply: int | None, extract: int, expected: int | None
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
        with patch.object(sensor, "async_write_ha_state"):
            sensor._handle_coordinator_update()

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
        state = RoomState(supply_air_flow=30, exhaust_temperature=22.5)
        sensor = _sensor(key, state)
        with patch.object(
            sensor.coordinator,
            "read_group_available",
            side_effect=lambda _room_key, group: group != stale_group,
        ):
            assert sensor.available is available
        # A stale value stays readable; only its availability changes.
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
        self, hass: HomeAssistant, freezer: Any, description: Any, expected_delta: float
    ) -> None:
        freezer.move_to("2026-11-02T12:00:00+00:00")
        state = RoomState(
            outdoor_air_temperature=0.0,
            extract_air_temperature=20.0,
            supply_air_temperature=15.0,
            supply_air_flow=40,
            extract_air_flow=40,
        )
        coordinator = _coordinator(state)
        coordinator.room_updated.return_value = True
        coordinator.read_group_fresh.return_value = True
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
            assert sensor.native_value == pytest.approx(1.25 + expected_delta, abs=1e-4)

            # Outage gap (> 180 s) does not integrate stale power across the gap.
            freezer.tick(timedelta(minutes=10))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.25 + expected_delta, abs=1e-4)

            # Updates for another unit are ignored.
            coordinator.room_updated.return_value = False
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.25 + expected_delta, abs=1e-4)

            # Missing power or stale read groups reset the integration baseline cleanly.
            coordinator.room_updated.return_value = True
            coordinator.data = {"unit_1": RoomState()}
            sensor._handle_coordinator_update()
            coordinator.read_group_fresh.return_value = False
            sensor._handle_coordinator_update()
            coordinator.read_group_available.side_effect = lambda _rk, grp: grp != "flow"
            assert sensor.available is False

    async def test_heat_recovery_energy_ignores_invalid_restored_values(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = _coordinator()
        coordinator.read_group_fresh.return_value = False
        for invalid in (
            (-0.5, UnitOfEnergy.KILO_WATT_HOUR),
            (True, UnitOfEnergy.KILO_WATT_HOUR),
            ("unknown", UnitOfEnergy.KILO_WATT_HOUR),
            (math.nan, UnitOfEnergy.KILO_WATT_HOUR),
            (math.inf, UnitOfEnergy.KILO_WATT_HOUR),
            (Decimal("-1.0"), UnitOfEnergy.KILO_WATT_HOUR),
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
        coordinator = _coordinator()
        coordinator.read_group_fresh.return_value = False
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM)
        sensor.hass = hass
        restored = SensorExtraStoredData(native_value=native_value, native_unit_of_measurement=unit)
        with patch.object(sensor, "async_get_last_sensor_data", return_value=restored):
            await sensor.async_added_to_hass()
        assert sensor.native_value == pytest.approx(expected_kwh, abs=1e-4)

    async def test_thermal_energy_restores_before_subscribing_to_updates(
        self, hass: HomeAssistant
    ) -> None:
        state = RoomState(
            outdoor_air_temperature=0.0,
            extract_air_temperature=20.0,
            supply_air_temperature=15.0,
            supply_air_flow=40,
            extract_air_flow=40,
        )
        coordinator = _coordinator(state)
        coordinator.rooms = [_ROOM]
        coordinator.read_group_fresh.return_value = True

        room_sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM)
        room_sensor.hass = hass
        observed_room_value: list[float] = []

        def _record_room(*_args: Any, **_kwargs: Any) -> Callable[[], None]:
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

        def _record_gateway(*_args: Any, **_kwargs: Any) -> Callable[[], None]:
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
        assert observed_gateway_values == [99.25, 99.25]

    async def test_thermal_energy_uses_monotonic_clock_and_rejects_invalid_power(
        self, hass: HomeAssistant
    ) -> None:
        monotonic_now = [1000.0]
        power_value: list[float | None] = [204.0]
        description = replace(
            HEAT_RECOVERY_ENERGY_DESCRIPTION,
            power_fn=lambda _state: power_value[0],
        )
        coordinator = _coordinator(RoomState(supply_air_flow=40))
        coordinator.room_updated.return_value = True
        coordinator.read_group_fresh.return_value = True
        sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM, description)
        sensor.hass = hass

        with (
            patch(
                "custom_components.meltem_ventilation.thermal_energy.time.monotonic",
                side_effect=lambda: monotonic_now[0],
            ),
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
            monotonic_now[0] += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            # Negative, NaN, inf, and bool power samples reset the integrator without decreasing.
            for bad_power in (-50.0, math.nan, math.inf, True):
                power_value[0] = bad_power
                monotonic_now[0] += 30.0
                sensor._handle_coordinator_update()
                assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            # First valid reading after reset only seeds a fresh baseline (no gap spike).
            power_value[0] = 204.0
            monotonic_now[0] += 30.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            # Coordinator outage or unavailable room resets baseline and skips integration.
            coordinator.room_available.return_value = False
            monotonic_now[0] += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            coordinator.room_available.return_value = True
            monotonic_now[0] += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

            coordinator.last_update_success = False
            monotonic_now[0] += 60.0
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(1.0034, abs=1e-4)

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
        room_f = RoomConfig(key="unit_2", name="Bedroom", profile="ii_f", slave=3)
        room_plain = RoomConfig(key="unit_3", name="Hallway", profile="ii_plain", slave=4)
        coordinator = _coordinator()
        coordinator.rooms = [_ROOM, room_f, room_plain]
        coordinator.data = {
            "unit_1": RoomState(
                outdoor_air_temperature=0.0,
                extract_air_temperature=20.0,
                supply_air_temperature=15.0,
                supply_air_flow=40,
                extract_air_flow=40,
            ),
            "unit_2": RoomState(
                outdoor_air_temperature=5.0,
                extract_air_temperature=20.0,
                supply_air_temperature=15.0,
                supply_air_flow=30,
                extract_air_flow=30,
            ),
            "unit_3": RoomState(supply_air_flow=50, extract_air_flow=50),
        }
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
        freezer: Any,
        description: Any,
        first_delta: float,
        both_delta: float,
    ) -> None:
        freezer.move_to("2026-11-02T12:00:00+00:00")
        room_f = RoomConfig(key="unit_2", name="Bedroom", profile="ii_f", slave=3)
        room_plain = RoomConfig(key="unit_3", name="Hallway", profile="ii_plain", slave=4)
        coordinator = _coordinator()
        coordinator.rooms = [_ROOM, room_f, room_plain]
        coordinator.data = {
            "unit_1": RoomState(
                outdoor_air_temperature=0.0,
                extract_air_temperature=20.0,
                supply_air_temperature=15.0,
                supply_air_flow=40,
                extract_air_flow=40,
            ),
            "unit_2": RoomState(
                outdoor_air_temperature=5.0,
                extract_air_temperature=20.0,
                supply_air_temperature=15.0,
                supply_air_flow=30,
                extract_air_flow=30,
            ),
            "unit_3": RoomState(supply_air_flow=50, extract_air_flow=50),
        }
        coordinator.read_group_fresh.return_value = True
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
            coordinator.data = {
                "unit_1": RoomState(
                    outdoor_air_temperature=0.0,
                    extract_air_temperature=20.0,
                    supply_air_temperature=15.0,
                    supply_air_flow=40,
                    extract_air_flow=40,
                )
            }
            coordinator.room_updated.side_effect = lambda rk: rk == "unit_1"
            freezer.tick(timedelta(seconds=60))
            sensor._handle_coordinator_update()
            assert sensor.native_value == pytest.approx(2.0 + both_delta, abs=1e-4)


class TestSensorEdgeFallbacks:
    def test_cumulative_gateway_sensor_falls_back_when_diagnostics_absent(self) -> None:
        coordinator = mock_coordinator()
        coordinator.cumulative_diagnostics = None
        entity = MeltemCumulativeGatewayDiagnosticSensor(
            coordinator, TEST_ENTRY_ID, CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS[0]
        )

        assert entity.native_value == 0
        assert entity.extra_state_attributes is None

    async def test_app_setup_code_sensor_preserves_prior_value_and_propagates_cancel(self) -> None:
        coordinator = mock_coordinator()
        room = RoomConfig(
            key="unit_1",
            name="Unit 1",
            profile="ii_plain",
            slave=2,
            app_setup_code="R000042",
        )
        sensor = MeltemRoomAppSetupCodeSensor(coordinator, room)
        coordinator.async_read_room_app_setup_code.return_value = None
        with patch.object(sensor, "async_write_ha_state") as write_state:
            await sensor._async_read_setup_code()
            assert sensor.native_value == "R000042"
            write_state.assert_called_once()

        coordinator.async_read_room_app_setup_code.side_effect = asyncio.CancelledError
        with pytest.raises(asyncio.CancelledError):
            await sensor._async_read_setup_code()
