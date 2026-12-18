"""Cumulative thermal energy sensors integrated from sensible power estimates."""

# Home Assistant types entity state as cached_property; like Home Assistant Core,
# these entities override it with plain properties computed from coordinator data.
# pyright: reportIncompatibleVariableOverride=false
from __future__ import annotations

import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from decimal import Decimal

from homeassistant.components.sensor import (
    RestoreSensor,
    SensorDeviceClass,
    SensorEntityDescription,
    SensorExtraStoredData,
    SensorStateClass,
)
from homeassistant.const import UnitOfEnergy
from homeassistant.core import callback
from homeassistant.util.unit_conversion import EnergyConverter

from .const import TEMPERATURE_REFRESH_SECONDS
from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, MeltemGatewayEntity, room_has_entity
from .environment import (
    heat_loss_power,
    heat_recovery_efficiency,
    heat_recovery_efficiency_status,
    heat_recovery_power,
)
from .models import RoomConfig, RoomState


def room_heat_recovery_efficiency_status(state: RoomState) -> str:
    """Return why sensible heat recovery efficiency is available or unknown for one room."""

    return heat_recovery_efficiency_status(
        state.outdoor_air_temperature,
        state.extract_air_temperature,
        state.supply_air_temperature,
        state.supply_air_flow,
        state.extract_air_flow,
    )


def room_heat_recovery_efficiency(state: RoomState) -> float | None:
    """Return sensible temperature-transfer efficiency for one room state."""

    return heat_recovery_efficiency(
        state.outdoor_air_temperature,
        state.extract_air_temperature,
        state.supply_air_temperature,
        state.supply_air_flow,
        state.extract_air_flow,
    )


def room_heat_recovery_power(state: RoomState) -> float | None:
    """Return sensible heating power recovered by one room in W."""

    return heat_recovery_power(
        state.outdoor_air_temperature,
        state.extract_air_temperature,
        state.supply_air_temperature,
        state.supply_air_flow,
        state.extract_air_flow,
    )


def room_heat_loss_power(state: RoomState) -> float | None:
    """Return sensible ventilation heat-loss power for one room in W."""

    return heat_loss_power(
        state.outdoor_air_temperature,
        state.extract_air_temperature,
        state.supply_air_temperature,
        state.supply_air_flow,
        state.extract_air_flow,
    )


# Skip integrating energy across outages or large clock jumps.
HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS = TEMPERATURE_REFRESH_SECONDS * 3


@dataclass(frozen=True, kw_only=True)
class MeltemThermalEnergySensorDescription(SensorEntityDescription):
    """Describe a cumulative kWh sensor integrated from a room thermal power estimate."""

    room_entity_key: str
    power_fn: Callable[[RoomState], float | None]


def _thermal_energy_description(
    key: str,
    *,
    room_entity_key: str,
    power_fn: Callable[[RoomState], float | None],
) -> MeltemThermalEnergySensorDescription:
    return MeltemThermalEnergySensorDescription(
        key=key,
        room_entity_key=room_entity_key,
        power_fn=power_fn,
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        entity_registry_enabled_default=False,
    )


HEAT_RECOVERY_ENERGY_DESCRIPTION = _thermal_energy_description(
    "heat_recovery_energy",
    room_entity_key="heat_recovery_power",
    power_fn=room_heat_recovery_power,
)
HEAT_LOSS_ENERGY_DESCRIPTION = _thermal_energy_description(
    "heat_loss_energy",
    room_entity_key="heat_loss_power",
    power_fn=room_heat_loss_power,
)
THERMAL_ENERGY_DESCRIPTIONS: tuple[MeltemThermalEnergySensorDescription, ...] = (
    HEAT_RECOVERY_ENERGY_DESCRIPTION,
    HEAT_LOSS_ENERGY_DESCRIPTION,
)

GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION = _thermal_energy_description(
    "gateway_heat_recovery_energy",
    room_entity_key="heat_recovery_power",
    power_fn=room_heat_recovery_power,
)
GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION = _thermal_energy_description(
    "gateway_heat_loss_energy",
    room_entity_key="heat_loss_power",
    power_fn=room_heat_loss_power,
)
GATEWAY_THERMAL_ENERGY_DESCRIPTIONS: tuple[MeltemThermalEnergySensorDescription, ...] = (
    GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION,
    GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION,
)


def _restored_energy_kwh(restored: SensorExtraStoredData | None) -> float:
    """Extract a valid non-negative cumulative kWh total from restored sensor data."""

    if restored is None:
        return 0.0
    raw = restored.native_value
    if not isinstance(raw, (int, float, Decimal)) or isinstance(raw, bool):
        return 0.0
    numeric = float(raw)
    if not math.isfinite(numeric) or numeric < 0.0:
        return 0.0
    unit = restored.native_unit_of_measurement
    if unit is None or unit == UnitOfEnergy.KILO_WATT_HOUR:
        return numeric
    if unit in EnergyConverter.VALID_UNITS:
        converted = float(EnergyConverter.convert(numeric, unit, UnitOfEnergy.KILO_WATT_HOUR))
        if math.isfinite(converted) and converted >= 0.0:
            return converted
    return 0.0


class _HeatRecoveryEnergyIntegrator:
    """Trapezoidal kWh integrator for one unit's sensible heat recovery power."""

    __slots__ = ("_last_power_w", "_last_sample_at")

    def __init__(self) -> None:
        self._last_power_w: float | None = None
        self._last_sample_at: float | None = None

    def reset(self) -> None:
        self._last_power_w = None
        self._last_sample_at = None

    def sample(self, power_w: float | None, now: float) -> float:
        """Record one fresh power reading and return incremental kWh."""

        if (
            power_w is None
            or isinstance(power_w, bool)
            or not math.isfinite(power_w)
            or power_w < 0.0
        ):
            self.reset()
            return 0.0
        delta_kwh = 0.0
        if self._last_power_w is not None and self._last_sample_at is not None:
            elapsed = now - self._last_sample_at
            if 0.0 < elapsed <= HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS:
                delta_kwh = ((self._last_power_w + power_w) / 2.0) * elapsed / 3_600_000.0
        self._last_power_w = power_w
        self._last_sample_at = now
        return delta_kwh


class MeltemHeatRecoveryEnergySensor(MeltemEntity, RestoreSensor):
    """Integrate sensible thermal power (recovered or lost) into cumulative kWh."""

    entity_description: MeltemThermalEnergySensorDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: MeltemThermalEnergySensorDescription = HEAT_RECOVERY_ENERGY_DESCRIPTION,
    ) -> None:
        super().__init__(coordinator, room, description.key, description.key)
        self.entity_description = description
        self._energy_kwh: float = 0.0
        self._integrator = _HeatRecoveryEnergyIntegrator()

    async def async_added_to_hass(self) -> None:
        self._energy_kwh = _restored_energy_kwh(await self.async_get_last_sensor_data())
        self._sample_power()
        await super().async_added_to_hass()

    @property
    def available(self) -> bool:
        return super().available and self.coordinator.read_group_available(self.room.key, "flow")

    @property
    def native_value(self) -> float:
        return round(self._energy_kwh, 4)

    def _sample_power(self) -> None:
        if not (
            self.coordinator.last_update_success
            and self.coordinator.room_available(self.room.key)
            and self.coordinator.read_group_fresh(self.room.key, "temperature")
            and self.coordinator.read_group_fresh(self.room.key, "flow")
        ):
            self._integrator.reset()
            return
        self._energy_kwh += self._integrator.sample(
            self.entity_description.power_fn(self.room_state),
            time.monotonic(),
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.room_updated(self.room.key):
            return
        self._sample_power()
        super()._handle_coordinator_update()


class MeltemGatewayHeatRecoveryEnergySensor(MeltemGatewayEntity, RestoreSensor):
    """Integrate sensible thermal power across all capable units into cumulative kWh."""

    entity_description: MeltemThermalEnergySensorDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        entry_id: str,
        description: MeltemThermalEnergySensorDescription = (
            GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION
        ),
    ) -> None:
        super().__init__(coordinator, entry_id, description.key)
        self.entity_description = description
        self._energy_kwh: float = 0.0
        self._integrators: dict[str, _HeatRecoveryEnergyIntegrator] = {}

    def _capable_rooms(self) -> list[RoomConfig]:
        room_key = self.entity_description.room_entity_key
        return [room for room in self.coordinator.rooms if room_has_entity(room, room_key)]

    async def async_added_to_hass(self) -> None:
        self._energy_kwh = _restored_energy_kwh(await self.async_get_last_sensor_data())
        self._sample_rooms(only_updated=False)
        await super().async_added_to_hass()

    @property
    def available(self) -> bool:
        if not self.coordinator.last_update_success:
            return False
        return any(
            self.coordinator.room_available(room.key)
            and self.coordinator.read_group_available(room.key, "temperature")
            and self.coordinator.read_group_available(room.key, "flow")
            for room in self._capable_rooms()
        )

    @property
    def native_value(self) -> float:
        return round(self._energy_kwh, 4)

    def _sample_rooms(self, *, only_updated: bool) -> bool:
        if not self.coordinator.last_update_success:
            for integrator in self._integrators.values():
                integrator.reset()
            return True
        now = time.monotonic()
        power_fn = self.entity_description.power_fn
        updated_any = False
        for room in self._capable_rooms():
            if only_updated and not self.coordinator.room_updated(room.key):
                continue
            updated_any = True
            integrator = self._integrators.setdefault(room.key, _HeatRecoveryEnergyIntegrator())
            if not (
                self.coordinator.room_available(room.key)
                and self.coordinator.read_group_fresh(room.key, "temperature")
                and self.coordinator.read_group_fresh(room.key, "flow")
            ):
                integrator.reset()
                continue
            state = self.coordinator.safe_data.get(room.key)
            power_w = None if state is None else power_fn(state)
            self._energy_kwh += integrator.sample(power_w, now)
        return updated_any

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self._sample_rooms(only_updated=True):
            return
        super()._handle_coordinator_update()
