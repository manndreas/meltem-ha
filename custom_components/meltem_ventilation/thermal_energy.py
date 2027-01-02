"""Cumulative thermal energy sensors integrated from sensible power estimates."""

from __future__ import annotations

import math
import time
from collections.abc import Callable
from dataclasses import dataclass
from typing import Final

from homeassistant.components.sensor import (
    RestoreSensor,
    SensorDeviceClass,
    SensorEntityDescription,
    SensorExtraStoredData,
    SensorStateClass,
)
from homeassistant.const import UnitOfEnergy
from homeassistant.core import callback
from homeassistant.helpers.update_coordinator import CoordinatorEntity
from homeassistant.util.unit_conversion import EnergyConverter

from .coercion import coerce_non_negative_float, is_finite_number
from .const import GATEWAY_REQUIRED_ROOM_ENTITY, TEMPERATURE_REFRESH_SECONDS
from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemEntity, MeltemGatewayBaseEntity, room_has_entity
from .environment import room_heat_loss_power, room_heat_recovery_power
from .models import RoomConfig, RoomState

__all__ = [
    "ENERGY_PUBLISH_MAX_INTERVAL_SECONDS",
    "ENERGY_PUBLISH_MIN_DELTA_KWH",
    "GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION",
    "GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION",
    "GATEWAY_THERMAL_ENERGY_DESCRIPTIONS",
    "HEAT_LOSS_ENERGY_DESCRIPTION",
    "HEAT_RECOVERY_ENERGY_DESCRIPTION",
    "HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS",
    "THERMAL_ENERGY_DESCRIPTIONS",
    "MeltemGatewayHeatRecoveryEnergySensor",
    "MeltemHeatRecoveryEnergySensor",
    "MeltemThermalEnergySensorDescription",
]

# Skip integrating energy across outages or long pauses.
HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS: Final = TEMPERATURE_REFRESH_SECONDS * 3
# Throttle recorder state writes while retaining sub-Wh precision in memory.
ENERGY_PUBLISH_MIN_DELTA_KWH: Final = 0.01
ENERGY_PUBLISH_MAX_INTERVAL_SECONDS: Final = 15 * 60.0
_WATT_SECONDS_PER_KWH: Final = 3_600_000.0
_ENERGY_PRECISION_DIGITS: Final = 4


@dataclass(frozen=True, kw_only=True)
class MeltemThermalEnergySensorDescription(SensorEntityDescription):
    """Describe a cumulative kWh sensor integrated from a room thermal power estimate."""

    power_fn: Callable[[RoomState], float | None]
    room_entity_key: str | None = None


def _thermal_energy_description(
    key: str,
    *,
    power_fn: Callable[[RoomState], float | None],
    room_entity_key: str | None = None,
) -> MeltemThermalEnergySensorDescription:
    return MeltemThermalEnergySensorDescription(
        key=key,
        power_fn=power_fn,
        room_entity_key=room_entity_key,
        device_class=SensorDeviceClass.ENERGY,
        state_class=SensorStateClass.TOTAL_INCREASING,
        native_unit_of_measurement=UnitOfEnergy.KILO_WATT_HOUR,
        suggested_display_precision=2,
        entity_registry_enabled_default=False,
    )


HEAT_RECOVERY_ENERGY_DESCRIPTION: Final = _thermal_energy_description(
    "heat_recovery_energy",
    power_fn=room_heat_recovery_power,
)
HEAT_LOSS_ENERGY_DESCRIPTION: Final = _thermal_energy_description(
    "heat_loss_energy",
    power_fn=room_heat_loss_power,
)
THERMAL_ENERGY_DESCRIPTIONS: Final[tuple[MeltemThermalEnergySensorDescription, ...]] = (
    HEAT_RECOVERY_ENERGY_DESCRIPTION,
    HEAT_LOSS_ENERGY_DESCRIPTION,
)

GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION: Final = _thermal_energy_description(
    "gateway_heat_recovery_energy",
    power_fn=room_heat_recovery_power,
    room_entity_key=GATEWAY_REQUIRED_ROOM_ENTITY["gateway_heat_recovery_energy"],
)
GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION: Final = _thermal_energy_description(
    "gateway_heat_loss_energy",
    power_fn=room_heat_loss_power,
    room_entity_key=GATEWAY_REQUIRED_ROOM_ENTITY["gateway_heat_loss_energy"],
)
GATEWAY_THERMAL_ENERGY_DESCRIPTIONS: Final[tuple[MeltemThermalEnergySensorDescription, ...]] = (
    GATEWAY_HEAT_RECOVERY_ENERGY_DESCRIPTION,
    GATEWAY_HEAT_LOSS_ENERGY_DESCRIPTION,
)


def _restored_energy_kwh(restored: SensorExtraStoredData | None) -> float:
    """Extract a valid non-negative cumulative kWh total from restored sensor data."""

    if restored is None:
        return 0.0
    numeric = coerce_non_negative_float(restored.native_value)
    if numeric is None:
        return 0.0
    unit = restored.native_unit_of_measurement
    if unit is None or unit == UnitOfEnergy.KILO_WATT_HOUR:
        return numeric
    if unit in EnergyConverter.VALID_UNITS:
        return (
            coerce_non_negative_float(
                EnergyConverter.convert(numeric, unit, UnitOfEnergy.KILO_WATT_HOUR)
            )
            or 0.0
        )
    return 0.0


def _accumulate_energy(total_kwh: float, delta_kwh: float) -> float:
    """Add ``delta_kwh`` to ``total_kwh`` while keeping the total finite."""

    updated = total_kwh + delta_kwh
    return updated if math.isfinite(updated) else total_kwh


class _HeatRecoveryEnergyIntegrator:
    """Trapezoidal kWh integrator for one unit's sensible thermal power."""

    __slots__ = ("_last_power_w", "_last_sample_at")

    def __init__(self) -> None:
        self._last_power_w: float | None = None
        self._last_sample_at: float | None = None

    def reset(self) -> None:
        self._last_power_w = None
        self._last_sample_at = None

    def sample(self, power_w: float | None, now: float) -> float:
        """Record one fresh power reading and return incremental kWh."""

        if not is_finite_number(power_w) or power_w < 0.0 or not is_finite_number(now):
            self.reset()
            return 0.0
        power = float(power_w) + 0.0
        delta_kwh = 0.0
        if self._last_power_w is not None and self._last_sample_at is not None:
            elapsed = now - self._last_sample_at
            if 0.0 < elapsed <= HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS:
                half_kwh_per_w = elapsed / (2.0 * _WATT_SECONDS_PER_KWH)
                delta_kwh = self._last_power_w * half_kwh_per_w + power * half_kwh_per_w
        self._last_power_w = power
        self._last_sample_at = float(now)
        return delta_kwh


def _sample_room_power(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    integrator: _HeatRecoveryEnergyIntegrator,
    power_fn: Callable[[RoomState], float | None],
    now: float,
) -> float:
    """Sample one room's fresh thermal power into ``integrator`` and return delta kWh."""

    if not (
        coordinator.last_update_success
        and coordinator.room_available(room_key)
        and coordinator.read_group_fresh(room_key, "temperature")
        and coordinator.read_group_fresh(room_key, "flow")
    ):
        integrator.reset()
        return 0.0
    state = coordinator.safe_data.get(room_key)
    return integrator.sample(None if state is None else power_fn(state), now)


class _EnergyPublishGate:
    """Gate Home Assistant state writes to reduce recorder churn without losing precision.

    Publishes immediately on initial state, availability transitions, cumulative
    energy growth of at least ``ENERGY_PUBLISH_MIN_DELTA_KWH``, or after
    ``ENERGY_PUBLISH_MAX_INTERVAL_SECONDS`` have elapsed since the last write.
    """

    __slots__ = ("_last_available", "_last_published_at", "_last_published_kwh")

    def __init__(self) -> None:
        self._last_published_kwh: float | None = None
        self._last_published_at: float | None = None
        self._last_available: bool | None = None

    def should_publish(
        self,
        *,
        energy_kwh: float,
        available: bool,
        now: float,
    ) -> bool:
        if self._last_available is None or available != self._last_available:
            return True
        if not available:
            return False
        if self._last_published_kwh is None or self._last_published_at is None:
            return True
        if energy_kwh - self._last_published_kwh >= ENERGY_PUBLISH_MIN_DELTA_KWH:
            return True
        return (
            is_finite_number(now)
            and (now - self._last_published_at) >= ENERGY_PUBLISH_MAX_INTERVAL_SECONDS
        )

    def record_published(
        self,
        *,
        energy_kwh: float,
        available: bool,
        now: float,
    ) -> None:
        self._last_available = available
        if available:
            self._last_published_kwh = energy_kwh
            self._last_published_at = float(now) if is_finite_number(now) else None


class MeltemHeatRecoveryEnergySensor(MeltemEntity, RestoreSensor):
    """Integrate sensible thermal power (recovered or lost) into cumulative kWh."""

    entity_description: MeltemThermalEnergySensorDescription
    _extra_read_groups = ("flow",)

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: MeltemThermalEnergySensorDescription = HEAT_RECOVERY_ENERGY_DESCRIPTION,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description
        self._energy_kwh: float = 0.0
        self._integrator = _HeatRecoveryEnergyIntegrator()
        self._publish_gate = _EnergyPublishGate()

    async def async_added_to_hass(self) -> None:
        self._energy_kwh = _restored_energy_kwh(await self.async_get_last_sensor_data())
        self._sample_power()
        await super().async_added_to_hass()

    @property
    def native_value(self) -> float:
        return round(self._energy_kwh, _ENERGY_PRECISION_DIGITS)

    def _sample_power(self, now: float | None = None) -> None:
        sample_at = time.monotonic() if now is None else now
        self._energy_kwh = _accumulate_energy(
            self._energy_kwh,
            _sample_room_power(
                self.coordinator,
                self.room.key,
                self._integrator,
                self.entity_description.power_fn,
                sample_at,
            ),
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.room_updated(self.room.key):
            return
        now = time.monotonic()
        self._sample_power(now)
        self._async_update_device_registry_versions()
        available = self.available
        if self._publish_gate.should_publish(
            energy_kwh=self._energy_kwh,
            available=available,
            now=now,
        ):
            self.async_write_ha_state()
            self._publish_gate.record_published(
                energy_kwh=self._energy_kwh,
                available=available,
                now=now,
            )


class MeltemGatewayHeatRecoveryEnergySensor(
    MeltemGatewayBaseEntity,
    CoordinatorEntity[MeltemDataUpdateCoordinator],
    RestoreSensor,
):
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
        super().__init__(entry_id, description.key, coordinator)
        self.entity_description = description
        self._energy_kwh: float = 0.0
        self._integrators: dict[str, _HeatRecoveryEnergyIntegrator] = {}
        self._publish_gate = _EnergyPublishGate()

    def _capable_rooms(self) -> list[RoomConfig]:
        room_key = self.entity_description.room_entity_key or GATEWAY_REQUIRED_ROOM_ENTITY.get(
            self.entity_description.key, self.entity_description.key
        )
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
        return round(self._energy_kwh, _ENERGY_PRECISION_DIGITS)

    def _sample_rooms(self, *, only_updated: bool, now: float | None = None) -> bool:
        if not self.coordinator.last_update_success:
            for integrator in self._integrators.values():
                integrator.reset()
            return True
        sample_at = time.monotonic() if now is None else now
        power_fn = self.entity_description.power_fn
        capable_rooms = self._capable_rooms()
        active_keys = {room.key for room in capable_rooms}
        for stale_key in [key for key in self._integrators if key not in active_keys]:
            self._integrators.pop(stale_key, None)
        updated_any = False
        for room in capable_rooms:
            if only_updated and not self.coordinator.room_updated(room.key):
                continue
            updated_any = True
            integrator = self._integrators.setdefault(room.key, _HeatRecoveryEnergyIntegrator())
            self._energy_kwh = _accumulate_energy(
                self._energy_kwh,
                _sample_room_power(self.coordinator, room.key, integrator, power_fn, sample_at),
            )
        return updated_any

    @callback
    def _handle_coordinator_update(self) -> None:
        now = time.monotonic()
        if not self._sample_rooms(only_updated=True, now=now):
            return
        available = self.available
        if self._publish_gate.should_publish(
            energy_kwh=self._energy_kwh,
            available=available,
            now=now,
        ):
            self.async_write_ha_state()
            self._publish_gate.record_published(
                energy_kwh=self._energy_kwh,
                available=available,
                now=now,
            )
