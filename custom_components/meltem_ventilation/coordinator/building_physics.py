"""DIN 1946-6 ventilation concept, room physics, and cold-surface sensor listeners."""

from __future__ import annotations

import math
from dataclasses import dataclass, replace
from typing import TYPE_CHECKING, Final
from weakref import WeakKeyDictionary

from homeassistant.components.sensor import SensorDeviceClass
from homeassistant.const import UnitOfTemperature
from homeassistant.core import CALLBACK_TYPE, Event, State, callback
from homeassistant.helpers.event import EventStateChangedData
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_conversion import TemperatureConverter

from ..coercion import is_strict_int
from ..const import HUMIDITY_PROFILES
from ..environment import MoldRiskAssessment, MoldRiskHysteresis
from ..environment import room_mold_risk as raw_room_mold_risk
from ..frontend.subscriptions import FRONTEND_TOPIC_ALL, FRONTEND_TOPIC_ROOM
from ..ventilation_concept import (
    VentilationConceptConfig,
    VentilationConceptEvaluation,
    evaluate_ventilation_concept,
    resolve_ventilation_targets,
)

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "async_add_building_physics_listener",
    "external_outdoor_temperature",
    "external_outdoor_temperature_entity",
    "notify_building_physics_listeners",
    "observe_mold_risk",
    "observe_under_ventilation",
    "refresh_building_physics_options",
    "reset_mold_risk_hysteresis",
    "room_mold_risk",
    "room_surface_temperature",
    "room_volume_m3",
    "total_configured_room_volume_m3",
    "under_ventilation_diagnostics",
    "ventilation_concept_config",
    "ventilation_concept_evaluation",
    "whole_home_airflow_totals",
]

_MIN_SURFACE_TEMPERATURE_C: Final = -50.0
_MAX_SURFACE_TEMPERATURE_C: Final = 100.0


@dataclass(slots=True)
class _RoomMoldRiskTracker:
    """In-memory per-room mold risk hysteresis filter and deduplication token."""

    hysteresis: MoldRiskHysteresis
    last_sample_key: tuple[object, ...] | None = None
    last_assessment: MoldRiskAssessment | None = None


_MOLD_RISK_TRACKERS: WeakKeyDictionary[object, dict[str, _RoomMoldRiskTracker]] = (
    WeakKeyDictionary()
)


def _coordinator_mold_trackers(
    coordinator: MeltemDataUpdateCoordinator,
) -> dict[str, _RoomMoldRiskTracker] | None:
    try:
        trackers = _MOLD_RISK_TRACKERS.get(coordinator)
        if trackers is None:
            trackers = {}
            _MOLD_RISK_TRACKERS[coordinator] = trackers
        return trackers
    except TypeError:
        return None


def reset_mold_risk_hysteresis(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str | None = None,
) -> None:
    """Reset in-memory mold risk hysteresis state for one room or the whole coordinator."""

    try:
        trackers = _MOLD_RISK_TRACKERS.get(coordinator)
    except TypeError:
        return
    if trackers is None:
        return
    if room_key is None:
        trackers.clear()
    else:
        trackers.pop(room_key, None)


def room_mold_risk(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> MoldRiskAssessment | None:
    """Return the hysteresis-smoothed mold risk assessment for ``room_key``.

    Deduplicates repeated reads against the same humidity, temperature, and
    surface-temperature observation so multiple property reads or 10-second
    flow polls do not double-count a single humidity sample.
    """

    state = coordinator.safe_data.get(room_key)
    if state is None:
        reset_mold_risk_hysteresis(coordinator, room_key)
        return None

    flow_available = coordinator.read_group_available(room_key, "flow")
    effective_state = state if flow_available else replace(state, extract_air_flow=None)
    surface_temp = coordinator.room_surface_temperature(room_key)
    raw = raw_room_mold_risk(effective_state, surface_temperature=surface_temp)
    if raw is None:
        reset_mold_risk_hysteresis(coordinator, room_key)
        return None

    trackers = _coordinator_mold_trackers(coordinator)
    if trackers is None:
        return raw

    aq_health = state.read_health_for("air_quality")
    temp_health = state.read_health_for("temperature")
    aq_stamp = (
        aq_health.last_success_monotonic
        if aq_health.last_success_monotonic is not None
        else aq_health.last_successful_read
    )
    temp_stamp = (
        temp_health.last_success_monotonic
        if temp_health.last_success_monotonic is not None
        else temp_health.last_successful_read
    )
    sample_key: tuple[object, ...] = (
        aq_stamp,
        temp_stamp,
        state.extract_air_temperature,
        state.humidity_extract_air,
        surface_temp,
    )

    tracker = trackers.get(room_key)
    if tracker is None:
        tracker = _RoomMoldRiskTracker(hysteresis=MoldRiskHysteresis())
        trackers[room_key] = tracker

    if sample_key == tracker.last_sample_key and tracker.last_assessment is not None:
        if tracker.last_assessment.extract_air_moving != raw.extract_air_moving:
            tracker.last_assessment = replace(
                tracker.last_assessment,
                extract_air_moving=raw.extract_air_moving,
            )
        return tracker.last_assessment

    smoothed = tracker.hysteresis.update(raw, humidity=state.humidity_extract_air)
    tracker.last_sample_key = sample_key
    tracker.last_assessment = smoothed
    return smoothed


def observe_mold_risk(
    coordinator: MeltemDataUpdateCoordinator,
    *,
    room_keys: tuple[str, ...] | None = None,
) -> None:
    """Advance in-memory mold risk hysteresis for updated humidity-capable rooms."""

    if not coordinator.last_update_success:
        reset_mold_risk_hysteresis(coordinator)
        return

    target_keys = frozenset(room_keys) if room_keys is not None else None
    configured_keys = {room.key for room in coordinator.rooms}
    try:
        existing_trackers = _MOLD_RISK_TRACKERS.get(coordinator)
    except TypeError:
        existing_trackers = None
    if existing_trackers is not None:
        for stale_key in [key for key in existing_trackers if key not in configured_keys]:
            existing_trackers.pop(stale_key, None)

    for room in coordinator.rooms:
        if room.profile not in HUMIDITY_PROFILES:
            continue
        if target_keys is not None:
            if room.key not in target_keys:
                continue
        elif not coordinator.room_updated(room.key):
            continue
        if not (
            coordinator.room_available(room.key)
            and coordinator.read_group_available(room.key, "air_quality")
            and coordinator.read_group_available(room.key, "temperature")
        ):
            reset_mold_risk_hysteresis(coordinator, room.key)
            continue
        room_mold_risk(coordinator, room.key)


def ventilation_concept_config(
    coordinator: MeltemDataUpdateCoordinator,
) -> VentilationConceptConfig:
    """Return the parsed DIN 1946-6 and room-physics configuration."""
    return VentilationConceptConfig.from_options(coordinator._entry.options)


def room_volume_m3(coordinator: MeltemDataUpdateCoordinator, room_key: str) -> float | None:
    """Return the configured room volume in m³ for ``room_key``, if set."""
    return coordinator.ventilation_concept_config().room_volume(room_key)


def total_configured_room_volume_m3(
    coordinator: MeltemDataUpdateCoordinator,
) -> float | None:
    """Return total configured room volume in m³ when every room has a positive volume."""
    if not coordinator.rooms:
        return None
    total = 0.0
    for room in coordinator.rooms:
        volume = coordinator.room_volume_m3(room.key)
        if volume is None or volume <= 0.0:
            return None
        total += volume
    return round(total, 1) + 0.0


def _read_external_temperature_c(
    coordinator: MeltemDataUpdateCoordinator,
    entity_id: str | None,
) -> float | None:
    """Read a bound external HA temperature sensor in °C, returning ``None`` if invalid."""
    if entity_id is None:
        return None
    state = coordinator.hass.states.get(entity_id)
    if state is None:
        return None
    try:
        value = float(state.state)
    except TypeError, ValueError:
        return None
    if not math.isfinite(value):
        return None
    raw_unit = state.attributes.get("unit_of_measurement")
    if isinstance(raw_unit, str):
        if raw_unit not in TemperatureConverter.VALID_UNITS:
            return None
        unit = raw_unit
    elif raw_unit is None and state.attributes.get("device_class") == SensorDeviceClass.TEMPERATURE:
        unit = coordinator.hass.config.units.temperature_unit
        if unit not in TemperatureConverter.VALID_UNITS:
            return None
    else:
        return None
    temp_c = (
        value
        if unit == UnitOfTemperature.CELSIUS
        else TemperatureConverter.convert(value, unit, UnitOfTemperature.CELSIUS)
    )
    if not math.isfinite(temp_c) or not (
        _MIN_SURFACE_TEMPERATURE_C <= temp_c <= _MAX_SURFACE_TEMPERATURE_C
    ):
        return None
    return temp_c + 0.0


def room_surface_temperature(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
) -> float | None:
    """Return the bound external surface temperature in °C for ``room_key``, if valid."""
    entity_id = coordinator.ventilation_concept_config().surface_temperature_entity(room_key)
    return _read_external_temperature_c(coordinator, entity_id)


def _is_valid_external_temperature_state(state: State) -> bool:
    """Return False when a live HA state explicitly describes a non-temperature entity."""
    raw_unit = state.attributes.get("unit_of_measurement")
    if raw_unit is not None:
        return isinstance(raw_unit, str) and raw_unit in TemperatureConverter.VALID_UNITS
    device_class = state.attributes.get("device_class")
    return device_class is None or device_class == SensorDeviceClass.TEMPERATURE


def external_outdoor_temperature_entity(
    coordinator: MeltemDataUpdateCoordinator,
) -> str | None:
    """Return the optional configured external outdoor temperature sensor entity ID."""
    entity_id = coordinator.ventilation_concept_config().outdoor_temperature_entity
    if entity_id is None:
        return None
    state = coordinator.hass.states.get(entity_id)
    if state is not None and not _is_valid_external_temperature_state(state):
        return None
    return entity_id


def external_outdoor_temperature(
    coordinator: MeltemDataUpdateCoordinator,
) -> float | None:
    """Return the live external outdoor temperature in °C when configured and valid."""
    return _read_external_temperature_c(
        coordinator, external_outdoor_temperature_entity(coordinator)
    )


def whole_home_airflow_totals(
    coordinator: MeltemDataUpdateCoordinator,
) -> tuple[int | None, int | None, bool]:
    """Compute total supply and extract airflow across all configured rooms."""
    if not coordinator.rooms or not coordinator.last_update_success:
        return None, None, False
    total_supply = 0
    total_extract = 0
    data = coordinator.safe_data
    for room in coordinator.rooms:
        if not coordinator.room_available(room.key) or not coordinator.read_group_available(
            room.key, "flow"
        ):
            return None, None, False
        state = data.get(room.key)
        if state is None:
            return None, None, False
        supply = state.supply_air_flow
        extract = state.extract_air_flow
        if not is_strict_int(supply) or not is_strict_int(extract) or supply < 0 or extract < 0:
            return None, None, False
        total_supply += supply
        total_extract += extract
    return total_supply, total_extract, True


def observe_under_ventilation(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Update sustained under-ventilation timers from the latest room totals."""
    from . import time

    config = coordinator.ventilation_concept_config()
    targets = resolve_ventilation_targets(config)
    total_supply, total_extract, totals_complete = coordinator._whole_home_airflow_totals()
    current_airflow = (
        max(total_supply, total_extract)
        if totals_complete and total_supply is not None and total_extract is not None
        else None
    )
    coordinator._under_ventilation.observe(
        now=dt_util.utcnow(),
        now_monotonic=time.monotonic(),
        moisture_protection_m3h=(targets.moisture_protection_m3h if targets is not None else None),
        current_airflow_m3h=current_airflow,
        totals_complete=totals_complete,
    )
    observe_mold_risk(coordinator)


def ventilation_concept_evaluation(
    coordinator: MeltemDataUpdateCoordinator,
) -> VentilationConceptEvaluation | None:
    """Evaluate current whole-home airflow against configured DIN 1946-6 targets."""
    from . import time

    config = coordinator.ventilation_concept_config()
    total_supply, total_extract, totals_complete = coordinator._whole_home_airflow_totals()
    now_mono = time.monotonic()
    return evaluate_ventilation_concept(
        config,
        total_supply_air_flow=total_supply,
        total_extract_air_flow=total_extract,
        totals_complete=totals_complete,
        below_moisture_protection_hours=(
            coordinator._under_ventilation.below_moisture_protection_hours(now_mono)
        ),
        all_off_hours=coordinator._under_ventilation.all_off_hours(now_mono),
        total_room_volume_m3=coordinator.total_configured_room_volume_m3(),
    )


@callback
def async_add_building_physics_listener(
    coordinator: MeltemDataUpdateCoordinator,
    update_callback: CALLBACK_TYPE,
) -> CALLBACK_TYPE:
    """Register a callback notified when building-physics options or bound sensors change."""
    key = object()
    coordinator._building_physics_listeners[key] = update_callback

    @callback
    def remove_listener() -> None:
        coordinator._building_physics_listeners.pop(key, None)

    return remove_listener


@callback
def notify_building_physics_listeners(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Invoke all registered building-physics listeners."""
    for update_callback in tuple(coordinator._building_physics_listeners.values()):
        update_callback()


@callback
def refresh_building_physics_options(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Apply updated building-physics options and rebind surface temperature listeners."""
    from . import async_track_state_change_event

    coordinator._observe_under_ventilation()
    if coordinator._unsub_surface_sensors is not None:
        coordinator._unsub_surface_sensors()
        coordinator._unsub_surface_sensors = None

    concept = coordinator.ventilation_concept_config()
    surface_map = concept.surface_temperature_entities
    outdoor_entity = concept.outdoor_temperature_entity
    rooms_by_entity: dict[str, list[str]] = {}
    for room_key, entity_id in surface_map.items():
        room = coordinator._rooms_by_key.get(room_key)
        if room is None or room.profile not in HUMIDITY_PROFILES:
            continue
        rooms_by_entity.setdefault(entity_id, []).append(room_key)

    tracked_entities: list[str] = list(rooms_by_entity)
    if outdoor_entity is not None and outdoor_entity not in rooms_by_entity:
        tracked_entities.append(outdoor_entity)

    if tracked_entities and not coordinator._unloading and not coordinator._polling_stopped:
        frozen_rooms_by_entity = {
            entity_id: tuple(sorted(room_keys)) for entity_id, room_keys in rooms_by_entity.items()
        }

        @callback
        def _handle_surface_sensor_event(event: Event[EventStateChangedData]) -> None:
            from . import async_notify_frontend_update

            if coordinator._unloading or coordinator._polling_stopped:
                return
            old_state = event.data.get("old_state")
            new_state = event.data.get("new_state")
            if (
                old_state is not None
                and new_state is not None
                and old_state.state == new_state.state
                and old_state.attributes.get("unit_of_measurement")
                == new_state.attributes.get("unit_of_measurement")
                and old_state.attributes.get("device_class")
                == new_state.attributes.get("device_class")
            ):
                return
            entity_id = event.data["entity_id"]
            if entity_id in frozen_rooms_by_entity:
                observe_mold_risk(coordinator, room_keys=frozen_rooms_by_entity[entity_id])
                coordinator._notify_building_physics_listeners()
            if outdoor_entity is not None and entity_id == outdoor_entity:
                async_notify_frontend_update(
                    coordinator.hass,
                    entry_id=coordinator._entry_id,
                    topic=FRONTEND_TOPIC_ALL,
                )
            else:
                for affected_room_key in frozen_rooms_by_entity.get(entity_id, ()):
                    async_notify_frontend_update(
                        coordinator.hass,
                        entry_id=coordinator._entry_id,
                        room_key=affected_room_key,
                        topic=FRONTEND_TOPIC_ROOM,
                    )

        coordinator._unsub_surface_sensors = async_track_state_change_event(
            coordinator.hass,
            tuple(tracked_entities),
            _handle_surface_sensor_event,
        )

    coordinator._notify_building_physics_listeners()


def under_ventilation_diagnostics(
    coordinator: MeltemDataUpdateCoordinator,
) -> dict[str, object]:
    """Return JSON-serializable sustained under-ventilation diagnostic timestamps."""
    return coordinator._under_ventilation.diagnostics()
