"""Tests for thermal energy recorder throttling and sub-Wh precision retention."""

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import patch

import pytest
from homeassistant.components.sensor import SensorExtraStoredData
from homeassistant.const import UnitOfEnergy
from homeassistant.core import HomeAssistant

from custom_components.meltem_ventilation.models import RoomConfig, RoomState
from custom_components.meltem_ventilation.thermal_energy import (
    ENERGY_PUBLISH_MAX_INTERVAL_SECONDS,
    ENERGY_PUBLISH_MIN_DELTA_KWH,
    GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION,
    GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION,
    HEAT_LOSS_ENERGY_DESCRIPTION,
    HEAT_RECOVERY_ENERGY_DESCRIPTION,
    MeltemGatewayHeatRecoveryEnergySensor,
    MeltemHeatRecoveryEnergySensor,
)

from .common import mock_coordinator

_ROOM_1 = RoomConfig(key="unit_1", name="Living Room", profile="ii_fc", slave=2)
_ROOM_2 = RoomConfig(key="unit_2", name="Bedroom", profile="ii_f", slave=3)

# 40 m³/h * 0.34 * 15 K = 204 W heat recovery; 40 * 0.34 * 5 K = 68 W heat loss.
_THERMAL_STATE = RoomState(
    outdoor_air_temperature=0.0,
    extract_air_temperature=20.0,
    supply_air_temperature=15.0,
    supply_air_flow=40,
    extract_air_flow=40,
)
# Low power: 10 m³/h * 0.34 * 5 K = 17 W heat recovery (0.00425 kWh per 15 min).
_LOW_POWER_STATE = RoomState(
    outdoor_air_temperature=15.0,
    extract_air_temperature=20.0,
    supply_air_temperature=20.0,
    supply_air_flow=10,
    extract_air_flow=10,
)


async def test_room_energy_throttles_writes_until_delta_threshold_while_integrating_sub_wh(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    """Room thermal energy accumulates every 10 s tick in memory but publishes every >=0.01 kWh."""

    assert ENERGY_PUBLISH_MIN_DELTA_KWH == 0.01
    assert ENERGY_PUBLISH_MAX_INTERVAL_SECONDS == 900.0

    clock.now = 1000.0
    coordinator = mock_coordinator(data={"unit_1": _THERMAL_STATE})
    sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM_1, HEAT_RECOVERY_ENERGY_DESCRIPTION)
    sensor.hass = hass

    with (
        patch.object(
            sensor,
            "async_get_last_sensor_data",
            return_value=SensorExtraStoredData(
                native_value=5.0, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
            ),
        ),
        patch.object(sensor, "async_write_ha_state") as write_state,
    ):
        await sensor.async_added_to_hass()
        assert sensor.native_value == 5.0

        # Run 180 ticks of 10 s each (30 minutes at 204 W = 0.1020 kWh total).
        for _ in range(180):
            clock.now += 10.0
            sensor._handle_coordinator_update()

        # Exact sub-Wh integral is preserved in memory and restore data.
        expected_kwh = 5.0 + 204.0 * 1800.0 / 3_600_000.0
        assert sensor.native_value == pytest.approx(expected_kwh, abs=1e-4)
        assert sensor.extra_restore_state_data == SensorExtraStoredData(
            native_value=sensor.native_value,
            native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        )

        # Initial publish (tick 1) + ~10 threshold publishes (every ~18 ticks) -> >93% reduction!
        assert 10 <= write_state.call_count <= 12


async def test_room_energy_flushes_after_15_minutes_and_on_availability_transitions(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    """Sub-0.01 kWh trickle publishes once 15 min elapse; availability edges publish immediately."""

    clock.now = 2000.0
    coordinator = mock_coordinator(data={"unit_1": _LOW_POWER_STATE})
    sensor = MeltemHeatRecoveryEnergySensor(coordinator, _ROOM_1, HEAT_LOSS_ENERGY_DESCRIPTION)
    sensor.hass = hass

    # Override power state with small heat loss (10 m³/h * 0.34 * 5 K = 17 W loss).
    coordinator.data = {
        "unit_1": RoomState(
            outdoor_air_temperature=10.0,
            extract_air_temperature=20.0,
            supply_air_temperature=15.0,
            supply_air_flow=10,
            extract_air_flow=10,
        )
    }

    with (
        patch.object(sensor, "async_get_last_sensor_data", return_value=None),
        patch.object(sensor, "async_write_ha_state") as write_state,
    ):
        await sensor.async_added_to_hass()

        # First coordinator update publishes initial available reading.
        clock.now += 10.0
        sensor._handle_coordinator_update()
        assert write_state.call_count == 1

        # 89 more ticks (890 s < 900 s, ~0.0042 kWh < 0.01 kWh) produce zero state writes.
        for _ in range(89):
            clock.now += 10.0
            sensor._handle_coordinator_update()
        assert write_state.call_count == 1
        assert sensor.native_value == pytest.approx(17.0 * 900.0 / 3_600_000.0, abs=1e-4)

        # Next tick crosses 900 s (15 minutes) since the initial write -> flushes immediately.
        clock.now += 10.0
        sensor._handle_coordinator_update()
        assert write_state.call_count == 2

        # Going unavailable publishes immediately, and repeated unavailable ticks do not churn.
        coordinator.read_group_available.return_value = False
        clock.now += 10.0
        sensor._handle_coordinator_update()
        assert write_state.call_count == 3

        for _ in range(5):
            clock.now += 10.0
            sensor._handle_coordinator_update()
        assert write_state.call_count == 3

        # Returning available publishes immediately.
        coordinator.read_group_available.return_value = True
        clock.now += 10.0
        sensor._handle_coordinator_update()
        assert write_state.call_count == 4


async def test_gateway_energy_throttles_writes_skips_diagnostic_timer_and_prunes_removed_rooms(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    """Gateway thermal energy throttles writes, avoids 10 s timer churn, and prunes stale rooms."""

    clock.now = 5000.0
    coordinator = mock_coordinator(data={"unit_1": _THERMAL_STATE, "unit_2": _THERMAL_STATE})
    coordinator.rooms = [_ROOM_1, _ROOM_2]
    sensor = MeltemGatewayHeatRecoveryEnergySensor(
        coordinator, "gw-entry", GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION
    )
    sensor.hass = hass

    with (
        patch.object(sensor, "async_get_last_sensor_data", return_value=None),
        patch.object(sensor, "async_write_ha_state") as write_state,
    ):
        await sensor.async_added_to_hass()
        coordinator.async_add_diagnostic_listener.assert_not_called()
        assert set(sensor._integrators) == {"unit_1", "unit_2"}

        # First update publishes initial state.
        clock.now += 10.0
        sensor._handle_coordinator_update()
        assert write_state.call_count == 1

        # 5 more ticks (50 s at 408 W = 0.00567 kWh < 0.01 kWh) do not write state yet.
        for _ in range(5):
            clock.now += 10.0
            sensor._handle_coordinator_update()
        assert write_state.call_count == 1
        assert sensor.native_value == pytest.approx(408.0 * 60.0 / 3_600_000.0, abs=1e-4)

        # 4 more ticks cross 0.01 kWh -> publishes once.
        for _ in range(4):
            clock.now += 10.0
            sensor._handle_coordinator_update()
        assert write_state.call_count == 2

        # Removing unit_2 prunes its integrator on the next sample cleanly.
        coordinator.rooms = [_ROOM_1]
        clock.now += 10.0
        sensor._handle_coordinator_update()
        assert set(sensor._integrators) == {"unit_1"}

    # Verify gateway heat loss description shares the same throttling and restore behavior.
    loss_sensor = MeltemGatewayHeatRecoveryEnergySensor(
        coordinator, "gw-entry", GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION
    )
    loss_sensor.hass = hass
    with (
        patch.object(
            loss_sensor,
            "async_get_last_sensor_data",
            return_value=SensorExtraStoredData(
                native_value=12.5, native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR
            ),
        ),
        patch.object(loss_sensor, "async_write_ha_state") as loss_write,
    ):
        await loss_sensor.async_added_to_hass()
        assert loss_sensor.native_value == 12.5
        clock.now += 10.0
        loss_sensor._handle_coordinator_update()
        assert loss_write.call_count == 1
        for _ in range(10):
            clock.now += 10.0
            loss_sensor._handle_coordinator_update()
        # 68 W * 100 s = 0.00189 kWh < 0.01 kWh -> still throttled!
        assert loss_write.call_count == 1
        assert loss_sensor.native_value == pytest.approx(
            12.5 + 68.0 * 110.0 / 3_600_000.0, abs=1e-4
        )
