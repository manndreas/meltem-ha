"""Coordinate serialized polling and writes for a Meltem gateway.

The coordinator keeps gateway access strictly single-file: one read/write job
at a time, no concurrency, and one shared Modbus client. Instead of full-state
polls it schedules small refresh jobs per room and per data group.

Job planning and backoff live in ``polling.py``, writes and optimistic overlays
in ``write_controller.py``, on-demand reads in ``gateway_reads.py``, read
freshness in ``read_health.py``, airflow targets in ``levels.py``, pending
values in ``overlay.py``, and write outcomes in ``write_confirmation.py``.
"""

from __future__ import annotations

import asyncio
import inspect
import logging
import math
import time
from collections.abc import Awaitable, Callable, Iterable, Mapping
from dataclasses import dataclass, replace
from datetime import datetime, timedelta
from types import MappingProxyType
from typing import Any, Final, NoReturn

from homeassistant.components.sensor import SensorDeviceClass
from homeassistant.const import UnitOfTemperature
from homeassistant.core import CALLBACK_TYPE, Event, HassJob, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import (
    EventStateChangedData,
    async_call_later,
    async_track_state_change_event,
    async_track_time_interval,
)
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator, UpdateFailed
from homeassistant.util import dt as dt_util
from homeassistant.util.unit_conversion import TemperatureConverter

from . import read_health
from .coercion import is_strict_int
from .const import (
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    HUMIDITY_PROFILES,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    OPTIONAL_ROOM_ENTITY_KEYS,
    READ_GROUP_ENTITY_KEYS,
    REGISTER_CURRENT_LEVEL,
    Direction,
    LevelSource,
    LevelWriteFallback,
)
from .cumulative_diagnostics import CumulativeDiagnostics
from .diagnostics import connection_secrets, redact_error
from .filter_maintenance import (
    FilterCheckConfig,
    FilterMaintenanceStore,
    is_filter_check_recommended,
    is_heating_season_hint_active,
)
from .frontend.subscriptions import (
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_ROOM,
    async_notify_frontend_update,
)
from .gateway_reads import (
    EMPTY_OPTIONAL_READ_RESULT,
    OnDemandReads,
    OptionalGatewayRead,
    OptionalReadResult,
)
from .identifiers import gateway_identifier, room_entity_unique_id
from .levels import LevelPair
from .missing_sensors import MissingSensorIssues
from .modbus_helpers import MeltemConnectionError, MeltemModbusError
from .models import (
    EMPTY_ROOM_STATE,
    CoordinatorClient,
    MeltemIntegrationConfigEntry,
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomReadError,
    RoomRuntime,
    RoomState,
    UnitProbeResult,
    WriteStatus,
)
from .new_units import NewUnitIssue
from .polling import (
    AIRFLOW_REFRESH_PLAN,
    JOB_GROUPS_BY_KEY,
    READ_GROUP_JOB_KEY,
    TRANSPORT_BACKOFF_START_SECONDS,
    PollJob,
    PollScheduler,
    room_needs_job,
)
from .self_test import SelfTestRunner
from .units import resolve_unit_display_name
from .ventilation_concept import (
    UnderVentilationTracker,
    VentilationConceptConfig,
    VentilationConceptEvaluation,
    evaluate_ventilation_concept,
    resolve_ventilation_targets,
)
from .write_controller import WriteController

_LOGGER = logging.getLogger(__name__)
async_sleep = asyncio.sleep

ROOM_UNAVAILABLE_AFTER_FAILURES: Final = 3
# The slowest job runs hourly, but the airflow job polls every 10 s, so a unit
# that answers nothing for this long is genuinely silent.
ROOM_SILENT_AFTER_SECONDS: Final = 120.0
# How often diagnostics that age without a read, such as connectivity, refresh.
LOCAL_DIAGNOSTIC_REFRESH_INTERVAL: Final = timedelta(seconds=10)
CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL: Final = timedelta(seconds=60)
_MIN_SURFACE_TEMPERATURE_C: Final = -50.0
_MAX_SURFACE_TEMPERATURE_C: Final = 100.0

__all__ = [
    "ROOM_SILENT_AFTER_SECONDS",
    "ROOM_UNAVAILABLE_AFTER_FAILURES",
    "MeltemDataUpdateCoordinator",
]


def _clear_optional_entity_field(state: RoomState, entity_key: str) -> RoomState:
    """Clear one optional room entity's cached value on ``state`` if populated."""

    match entity_key:
        case "device_fault":
            return replace(state, device_fault=None) if state.device_fault is not None else state
        case "value_error_status":
            return (
                replace(state, value_error_status=None)
                if state.value_error_status is not None
                else state
            )
        case "rf_signal_strength":
            return (
                replace(state, rf_signal_strength=None)
                if state.rf_signal_strength is not None
                else state
            )
        case "operating_hours":
            return (
                replace(state, operating_hours=None) if state.operating_hours is not None else state
            )
        case "fan_motor_hours":
            return (
                replace(state, fan_motor_hours=None) if state.fan_motor_hours is not None else state
            )
        case _:
            return state


# Bridge-local 401xx RF diagnostics answer from the gateway cache even while
# the ventilation unit itself is powered off or out of RF range.
_BRIDGE_LOCAL_READ_GROUPS: Final[frozenset[str]] = frozenset(
    ("rf_last_seen", *RefreshPlan.only(refresh_rf_diagnostics=True).read_groups())
)


@dataclass(slots=True, frozen=True)
class _RoomReadResult:
    """Outcome of reading one room's register groups before caller bookkeeping."""

    state: RoomState
    outcome: ReadJobOutcome | None
    error: MeltemModbusError | None
    attempted: bool
    succeeded: bool


@dataclass(slots=True, frozen=True)
class _JobRunResult:
    """Outcome of running one scheduled room poll job."""

    states: dict[str, RoomState]
    error: MeltemModbusError | None
    attempted: bool
    # Only timeouts and lost links count towards the gateway backoff; a unit
    # that answers with an exception response proves the link works.
    link_failure: bool


class _SharedTimerListeners:
    """Share one periodic Home Assistant timer across registered callbacks."""

    def __init__(
        self,
        hass: HomeAssistant,
        interval: timedelta,
        *,
        on_tick: CALLBACK_TYPE | None = None,
    ) -> None:
        self._hass = hass
        self._interval = interval
        self._on_tick = on_tick
        self._listeners: dict[object, CALLBACK_TYPE] = {}
        self._remove_timer: CALLBACK_TYPE | None = None

    @callback
    def add(self, update_callback: CALLBACK_TYPE) -> CALLBACK_TYPE:
        key = object()
        self._listeners[key] = update_callback
        if self._remove_timer is None:
            self._remove_timer = async_track_time_interval(
                self._hass,
                self._refresh,
                self._interval,
                cancel_on_shutdown=True,
            )

        @callback
        def remove_listener() -> None:
            self._listeners.pop(key, None)
            if not self._listeners and self._remove_timer is not None:
                self._remove_timer()
                self._remove_timer = None

        return remove_listener

    @callback
    def shutdown(self) -> None:
        """Cancel any active shared timer and drop all registered listeners."""

        self._listeners.clear()
        if self._remove_timer is not None:
            self._remove_timer()
            self._remove_timer = None

    @callback
    def _refresh(self, _now: datetime) -> None:
        for update_callback in tuple(self._listeners.values()):
            update_callback()
        if self._on_tick is not None:
            self._on_tick()


class MeltemDataUpdateCoordinator(DataUpdateCoordinator[dict[str, RoomState]]):
    """Coordinate polling and writes for all configured rooms."""

    def __init__(
        self,
        hass: HomeAssistant,
        *,
        config_entry: MeltemIntegrationConfigEntry,
        client: CoordinatorClient,
        rooms: list[RoomConfig],
        max_requests_per_second: float,
        cumulative_diagnostics: CumulativeDiagnostics | None = None,
        filter_maintenance: FilterMaintenanceStore | None = None,
    ) -> None:
        self.client = client
        self.rooms = rooms
        self.cumulative_diagnostics = cumulative_diagnostics
        self.filter_maintenance = filter_maintenance
        self._entry = config_entry
        self._entry_id = config_entry.entry_id
        self._rooms_by_key = {room.key: room for room in rooms}
        self._runtimes = {room.key: RoomRuntime(room) for room in rooms}
        self._gateway_lock = asyncio.Lock()
        self._last_job_error: MeltemModbusError | None = None
        self._startup_states: dict[str, RoomState] = {}
        self._under_ventilation = UnderVentilationTracker()
        self._building_physics_listeners: dict[object, CALLBACK_TYPE] = {}
        self._unsub_surface_sensors: CALLBACK_TYPE | None = None
        self._filter_maintenance_listeners: dict[object, CALLBACK_TYPE] = {}
        self._unsub_filter_store: CALLBACK_TYPE | None = (
            filter_maintenance.add_listener(self._on_filter_maintenance_store_changed)
            if filter_maintenance is not None
            else None
        )

        # Optional disabled-by-default room diagnostic and operating-hours
        # entities stay unpolled until enabled in the entity registry or
        # mounted via MeltemEntity.async_added_to_hass.
        self._optional_room_entity_uid_map: dict[str, tuple[str, str]] = {
            room_entity_unique_id(self._entry_id, room.key, entity_key): (room.key, entity_key)
            for room in rooms
            for entity_key in OPTIONAL_ROOM_ENTITY_KEYS
            if room.supports(entity_key)
        }
        self._optional_room_entity_id_map: dict[str, tuple[str, str]] = {}
        self._enabled_optional_entities: dict[str, set[str]] = {room.key: set() for room in rooms}
        registry = er.async_get(hass)
        for reg_entry in er.async_entries_for_config_entry(registry, self._entry_id):
            if (target := self._optional_room_entity_uid_map.get(reg_entry.unique_id)) is None:
                continue
            room_key, entity_key = target
            self._optional_room_entity_id_map[reg_entry.entity_id] = target
            if reg_entry.disabled_by is None:
                self._enabled_optional_entities[room_key].add(entity_key)

        self._scheduler = PollScheduler(
            rooms,
            max_requests_per_second=max_requests_per_second,
            now_fn=self._monotonic_now,
            disabled_entities_by_room={
                room.key: self._disabled_optional_entities(room.key) for room in rooms
            },
        )

        self.missing_sensors = MissingSensorIssues(
            hass, config_entry.entry_id, self.unit_display_name
        )
        self.missing_sensors.restore(rooms)
        # Not tied to an entity: it raises a repair issue for units not set up yet.
        # A failed check must raise: an empty list would delete an ignored issue.
        self.new_unit_issue = NewUnitIssue(hass, config_entry.entry_id)
        self.new_unit_issue.restore(room.slave for room in rooms)
        self._optional_reads = OnDemandReads(
            hass,
            lambda: self.client,
            lambda: self.rooms,
            self._rooms_by_key,
            self.new_unit_issue,
            self._schedule_next_tick,
            on_external_input_value=self._confirm_external_input_value,
        )
        self.optional_gateway_reads: Mapping[str, OptionalGatewayRead[Any]] = (
            self._optional_reads.gateway_reads
        )
        self.optional_room_reads: dict[tuple[str, str], OptionalGatewayRead[int]] = (
            self._optional_reads.room_reads
        )

        self._writes = WriteController(
            hass,
            gateway_lock=self._gateway_lock,
            client_getter=lambda: self.client,
            rooms_by_key=self._rooms_by_key,
            runtimes=self._runtimes,
            optional_reads=self._optional_reads,
            state_fn=self._room_state,
            group_health_fn=self._group_health,
            unit_display_name=self.unit_display_name,
            notify_room=self._notify_room_listeners,
            on_transport_success=self._on_transport_success,
            wait_for_read_slot=self._async_wait_for_read_slot,
            refresh_after_write=self._async_refresh_room_after_write,
            reschedule_readback=self._reschedule_readback_job,
            on_issue=self._record_write_issue,
            sleep=self._async_sleep,
        )
        self.write_confirmations = self._writes.confirmations

        super().__init__(
            hass,
            _LOGGER,
            config_entry=config_entry,
            name="Meltem Modbus",
            # Every poll tick schedules the next one itself, see async_poll.
            update_interval=None,
        )
        # Units whose entities the next listener update concerns; ``None`` means all.
        self._updated_rooms: frozenset[str] | None = None
        self._pending_gateway_diagnostics_push = False
        self._diagnostic_timers = _SharedTimerListeners(
            hass,
            LOCAL_DIAGNOSTIC_REFRESH_INTERVAL,
            on_tick=self._notify_frontend_diagnostics,
        )
        self._cumulative_diagnostic_timers = _SharedTimerListeners(
            hass, CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL
        )
        self.self_test = SelfTestRunner(self, on_update=self._notify_frontend_diagnostics)
        self._next_poll_delay = self._scheduler.tick_seconds
        self._cancel_poll_timer: CALLBACK_TYPE | None = None
        self._poll_running = False
        self._unloading = False
        self._polling_stopped = False
        self._cancel_entity_registry_listener: CALLBACK_TYPE | None = hass.bus.async_listen(
            er.EVENT_ENTITY_REGISTRY_UPDATED,
            self._async_handle_entity_registry_updated,
        )

    @staticmethod
    def _monotonic_now() -> float:
        """Resolve ``time.monotonic`` at call time so test clock patches take effect."""

        return time.monotonic()

    @staticmethod
    async def _async_sleep(seconds: float) -> None:
        """Resolve module-level ``async_sleep`` at call time so test patches take effect."""

        await async_sleep(seconds)

    def _confirm_external_input_value(self, room_key: str, key: str, actual: int) -> bool:
        """Defer lookup of ``write_confirmations`` until after ``WriteController`` is built."""

        return self.write_confirmations.confirm_external_input(room_key, key, actual)

    @property
    def poll_jobs(self) -> list[PollJob]:
        """Return the scheduled poll jobs managed by the scheduler."""

        return self._scheduler.jobs

    @poll_jobs.setter
    def poll_jobs(self, jobs: list[PollJob]) -> None:
        self._scheduler.jobs = jobs

    def room_updated(self, room_key: str) -> bool:
        """Return whether the current listener update can concern one unit."""

        return self._updated_rooms is None or room_key in self._updated_rooms

    @callback
    def _notify_frontend_diagnostics(self) -> None:
        async_notify_frontend_update(
            self.hass, entry_id=self._entry_id, topic=FRONTEND_TOPIC_DIAGNOSTICS
        )

    @callback
    def async_update_listeners(self) -> None:
        self._observe_under_ventilation()
        self._observe_filter_maintenance()
        updated_rooms = self._updated_rooms
        gateway_diag_updated = self._pending_gateway_diagnostics_push
        self._pending_gateway_diagnostics_push = False
        try:
            super().async_update_listeners()
        finally:
            self._updated_rooms = None
        if updated_rooms is None:
            async_notify_frontend_update(
                self.hass,
                entry_id=self._entry_id,
                room_key=None,
                topic=FRONTEND_TOPIC_ROOM,
            )
        else:
            for room_key in sorted(updated_rooms):
                async_notify_frontend_update(
                    self.hass,
                    entry_id=self._entry_id,
                    room_key=room_key,
                    topic=FRONTEND_TOPIC_ROOM,
                )
        if gateway_diag_updated:
            self._notify_frontend_diagnostics()

    def _limit_next_update_to(self, room_keys: Iterable[str]) -> None:
        """Let the next listener update skip the entities of every other unit.

        After a failed update every entity changes availability, so the
        update stays complete then.
        """

        if self.last_update_success:
            self._updated_rooms = frozenset(room_keys)

    def _notify_room_listeners(self, room_key: str) -> None:
        """Notify listeners for changes affecting a single unit."""

        self._limit_next_update_to((room_key,))
        self.async_update_listeners()

    @property
    def next_poll_delay(self) -> float:
        """Return the seconds the scheduler waits after the current poll tick."""

        return self._next_poll_delay

    @property
    def poll_scheduled(self) -> bool:
        """Return whether a poll tick is waiting for its time."""

        return self._cancel_poll_timer is not None

    @property
    def is_unloading(self) -> bool:
        """Return whether coordinator shutdown has started."""

        return self._unloading

    @property
    def polling_stopped(self) -> bool:
        """Return whether coordinator shutdown has stopped polling."""

        return self._polling_stopped

    async def async_poll(self) -> None:
        """Run one poll tick now and schedule the next one.

        The coordinator plans its own wake-ups instead of handing an
        ``update_interval`` to Home Assistant, so a new request rate or a due
        optional read takes effect right away and the wake-up time is exact.
        """

        if self._unloading or self._polling_stopped or self.hass.is_stopping:
            # Home Assistant does not unload entries when it stops.
            return
        self._async_cancel_poll_timer()
        self._poll_running = True
        try:
            await self.async_refresh()
        finally:
            self._poll_running = False
            self._async_schedule_poll(self._next_poll_delay)

    @callback
    def _async_schedule_poll(self, delay: float) -> None:
        self._async_cancel_poll_timer()
        # "Enable polling for updates" off leaves refreshes to the user, as with
        # the update interval of a DataUpdateCoordinator.
        if (
            self._unloading
            or self._polling_stopped
            or self.hass.is_stopping
            or self._entry.pref_disable_polling
        ):
            return
        self._cancel_poll_timer = async_call_later(
            self.hass,
            max(0.0, delay),
            HassJob(self._async_poll_due, "Meltem poll tick", cancel_on_shutdown=True),
        )

    @callback
    def _async_poll_due(self, _now: datetime) -> None:
        self._cancel_poll_timer = None
        # Unloading the entry cancels a tick that is still running.
        _ = self._entry.async_create_background_task(
            self.hass, self.async_poll(), "Meltem poll tick"
        )

    @callback
    def _async_cancel_poll_timer(self) -> None:
        if self._cancel_poll_timer is not None:
            self._cancel_poll_timer()
            self._cancel_poll_timer = None

    @callback
    def _async_set_next_poll_delay(self, seconds: float) -> None:
        """Plan the next tick; a waiting tick moves to the new time at once."""

        self._next_poll_delay = seconds
        if not self._poll_running and self._cancel_poll_timer is not None:
            self._async_schedule_poll(seconds)

    @callback
    def async_add_diagnostic_listener(self, update_callback: CALLBACK_TYPE) -> CALLBACK_TYPE:
        """Call ``update_callback`` periodically; all callers share one timer.

        Time-dependent diagnostics change without a read, for example during an
        outage. The timer runs while at least one listener is registered.
        """

        return self._diagnostic_timers.add(update_callback)

    @callback
    def async_add_cumulative_diagnostic_listener(
        self, update_callback: CALLBACK_TYPE
    ) -> CALLBACK_TYPE:
        """Call ``update_callback`` once a minute and on counter resets."""

        remove_timer = self._cumulative_diagnostic_timers.add(update_callback)
        remove_reset = (
            self.cumulative_diagnostics.add_reset_listener(update_callback)
            if self.cumulative_diagnostics is not None
            else None
        )

        @callback
        def remove_listener() -> None:
            remove_timer()
            if remove_reset is not None:
                remove_reset()

        return remove_listener

    def ventilation_concept_config(self) -> VentilationConceptConfig:
        """Return the parsed DIN 1946-6 and room-physics configuration."""

        return VentilationConceptConfig.from_options(self._entry.options)

    def room_volume_m3(self, room_key: str) -> float | None:
        """Return the configured room volume in m³ for ``room_key``, if set."""

        return self.ventilation_concept_config().room_volume(room_key)

    def total_configured_room_volume_m3(self) -> float | None:
        """Return total configured room volume in m³ when every room has a positive volume."""

        if not self.rooms:
            return None
        total = 0.0
        for room in self.rooms:
            volume = self.room_volume_m3(room.key)
            if volume is None or volume <= 0.0:
                return None
            total += volume
        return round(total, 1) + 0.0

    def room_surface_temperature(self, room_key: str) -> float | None:
        """Return the bound external surface temperature in °C for ``room_key``, if valid."""

        entity_id = self.ventilation_concept_config().surface_temperature_entity(room_key)
        if entity_id is None:
            return None
        state = self.hass.states.get(entity_id)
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
        elif (
            raw_unit is None
            and state.attributes.get("device_class") == SensorDeviceClass.TEMPERATURE
        ):
            unit = self.hass.config.units.temperature_unit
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

    def _whole_home_airflow_totals(self) -> tuple[int | None, int | None, bool]:
        """Compute total supply and extract airflow across all configured rooms."""

        if not self.rooms or not self.last_update_success:
            return None, None, False
        total_supply = 0
        total_extract = 0
        data = self.safe_data
        for room in self.rooms:
            if not self.room_available(room.key) or not self.read_group_available(room.key, "flow"):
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

    def _observe_under_ventilation(self) -> None:
        """Update sustained under-ventilation timers from the latest room totals."""

        config = self.ventilation_concept_config()
        targets = resolve_ventilation_targets(config)
        total_supply, total_extract, totals_complete = self._whole_home_airflow_totals()
        current_airflow = (
            max(total_supply, total_extract)
            if totals_complete and total_supply is not None and total_extract is not None
            else None
        )
        self._under_ventilation.observe(
            now=dt_util.utcnow(),
            now_monotonic=time.monotonic(),
            moisture_protection_m3h=(
                targets.moisture_protection_m3h if targets is not None else None
            ),
            current_airflow_m3h=current_airflow,
            totals_complete=totals_complete,
        )

    def ventilation_concept_evaluation(self) -> VentilationConceptEvaluation | None:
        """Evaluate current whole-home airflow against configured DIN 1946-6 targets."""

        config = self.ventilation_concept_config()
        total_supply, total_extract, totals_complete = self._whole_home_airflow_totals()
        now_mono = time.monotonic()
        return evaluate_ventilation_concept(
            config,
            total_supply_air_flow=total_supply,
            total_extract_air_flow=total_extract,
            totals_complete=totals_complete,
            below_moisture_protection_hours=self._under_ventilation.below_moisture_protection_hours(
                now_mono
            ),
            all_off_hours=self._under_ventilation.all_off_hours(now_mono),
            total_room_volume_m3=self.total_configured_room_volume_m3(),
        )

    @callback
    def async_add_building_physics_listener(self, update_callback: CALLBACK_TYPE) -> CALLBACK_TYPE:
        """Register a callback notified when building-physics options or bound sensors change."""

        key = object()
        self._building_physics_listeners[key] = update_callback

        @callback
        def remove_listener() -> None:
            self._building_physics_listeners.pop(key, None)

        return remove_listener

    @callback
    def _notify_building_physics_listeners(self) -> None:
        for update_callback in tuple(self._building_physics_listeners.values()):
            update_callback()

    @callback
    def refresh_building_physics_options(self) -> None:
        """Apply updated building-physics options and rebind surface temperature listeners."""

        self._observe_under_ventilation()
        if self._unsub_surface_sensors is not None:
            self._unsub_surface_sensors()
            self._unsub_surface_sensors = None

        surface_map = self.ventilation_concept_config().surface_temperature_entities
        rooms_by_entity: dict[str, list[str]] = {}
        for room_key, entity_id in surface_map.items():
            room = self._rooms_by_key.get(room_key)
            if room is None or room.profile not in HUMIDITY_PROFILES:
                continue
            rooms_by_entity.setdefault(entity_id, []).append(room_key)

        if rooms_by_entity and not self._unloading and not self._polling_stopped:
            frozen_rooms_by_entity = {
                entity_id: tuple(sorted(room_keys))
                for entity_id, room_keys in rooms_by_entity.items()
            }

            @callback
            def _handle_surface_sensor_event(event: Event[EventStateChangedData]) -> None:
                if self._unloading or self._polling_stopped:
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
                self._notify_building_physics_listeners()
                for affected_room_key in frozen_rooms_by_entity.get(entity_id, ()):
                    async_notify_frontend_update(
                        self.hass,
                        entry_id=self._entry_id,
                        room_key=affected_room_key,
                        topic=FRONTEND_TOPIC_ROOM,
                    )

            self._unsub_surface_sensors = async_track_state_change_event(
                self.hass,
                tuple(frozen_rooms_by_entity),
                _handle_surface_sensor_event,
            )

        self._notify_building_physics_listeners()

    def under_ventilation_diagnostics(self) -> dict[str, object]:
        """Return JSON-serializable sustained under-ventilation diagnostic timestamps."""

        return self._under_ventilation.diagnostics()

    def filter_check_config(self) -> FilterCheckConfig:
        """Return the parsed filter inspection reminder and heating-season hint settings."""

        return FilterCheckConfig.from_options(self._entry.options)

    def _observe_filter_maintenance(self) -> None:
        """Feed freshly observed filter remaining days into the lifecycle store."""

        store = self.filter_maintenance
        if store is None or not self.last_update_success:
            return
        data = self.safe_data
        for room in self.rooms:
            if not self.room_available(room.key) or not self.read_group_available(
                room.key, "filter"
            ):
                continue
            state = data.get(room.key, EMPTY_ROOM_STATE)
            store.observe_days(room.key, state.days_until_filter_change)

    @callback
    def _on_filter_maintenance_store_changed(self, room_key: str | None) -> None:
        self._notify_filter_maintenance_listeners()
        async_notify_frontend_update(
            self.hass,
            entry_id=self._entry_id,
            room_key=room_key,
            topic=FRONTEND_TOPIC_ROOM,
        )

    @callback
    def _notify_filter_maintenance_listeners(self) -> None:
        for update_callback in tuple(self._filter_maintenance_listeners.values()):
            update_callback()

    @callback
    def async_add_filter_maintenance_listener(
        self, update_callback: CALLBACK_TYPE
    ) -> CALLBACK_TYPE:
        """Register a callback notified when filter lifecycle state or options change."""

        key = object()
        self._filter_maintenance_listeners[key] = update_callback

        @callback
        def remove_listener() -> None:
            self._filter_maintenance_listeners.pop(key, None)

        return remove_listener

    @callback
    def refresh_filter_maintenance_options(self) -> None:
        """Notify filter maintenance listeners after live option updates."""

        self._notify_filter_maintenance_listeners()

    def filter_check_recommended(self, room_key: str) -> bool | None:
        """Return whether an intermediate filter check is recommended for ``room_key``."""

        if (
            not self.last_update_success
            or not self.room_available(room_key)
            or not self.read_group_available(room_key, "filter")
        ):
            return None
        state = self.safe_data.get(room_key, EMPTY_ROOM_STATE)
        cfg = self.filter_check_config()
        days = state.days_until_filter_change
        ack = (
            self.filter_maintenance.is_check_acknowledged(
                room_key,
                threshold_days=cfg.effective_threshold_days,
                current_days=days,
            )
            if self.filter_maintenance is not None
            else False
        )
        return is_filter_check_recommended(
            days_until_filter_change=days,
            filter_change_due=state.filter_change_due,
            config=cfg,
            acknowledged=ack,
        )

    def filter_heating_season_hint(self, room_key: str) -> bool:
        """Return whether the autumn pre-heating-season filter hint is active."""

        if (
            not self.last_update_success
            or not self.room_available(room_key)
            or not self.read_group_available(room_key, "filter")
        ):
            return False
        state = self.safe_data.get(room_key, EMPTY_ROOM_STATE)
        return is_heating_season_hint_active(
            days_until_filter_change=state.days_until_filter_change,
            filter_change_due=state.filter_change_due,
            config=self.filter_check_config(),
            now=dt_util.now(),
        )

    async def async_acknowledge_filter_check(self, room_key: str) -> str:
        """Acknowledge the current filter inspection reminder for ``room_key``."""

        if self.room_config(room_key) is None:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_unit_device",
                translation_placeholders={"device": room_key},
            )
        if self.filter_maintenance is None:
            raise HomeAssistantError("Filter maintenance store is unavailable")
        current_days: int | None = None
        if (
            self.last_update_success
            and self.room_available(room_key)
            and self.read_group_available(room_key, "filter")
        ):
            current_days = self.safe_data.get(room_key, EMPTY_ROOM_STATE).days_until_filter_change
        return await self.filter_maintenance.async_acknowledge_check(
            room_key,
            current_days=current_days,
            threshold_days=self.filter_check_config().effective_threshold_days,
        )

    @property
    def safe_data(self) -> dict[str, RoomState]:
        """Return the current room state map, or an empty dict before the first poll."""

        return self.data if isinstance(self.data, dict) else {}

    def _room_state(self, room_key: str) -> RoomState | None:
        return self.safe_data.get(room_key)

    @property
    def state_room_count(self) -> int:
        """Return how many rooms currently contain at least one state value."""

        return sum(state.has_data for state in self.safe_data.values())

    @property
    def last_job_error(self) -> MeltemModbusError | None:
        """Return the last scheduler job error, if any."""

        return self._last_job_error

    @property
    def backoff_seconds(self) -> float | None:
        """Return the polling interval while the gateway keeps failing, else ``None``."""

        return self._scheduler.backoff_seconds

    @property
    def last_room_errors(self) -> Mapping[str, RoomReadError]:
        """Return the most recent failed read of each unit, including recovered ones."""

        return MappingProxyType(
            {
                room_key: runtime.last_read_error
                for room_key, runtime in self._runtimes.items()
                if runtime.last_read_error is not None
            }
        )

    @property
    def entry_id(self) -> str:
        """Return the ID of the config entry this coordinator serves."""

        return self._entry_id

    def room_runtime(self, room_key: str) -> RoomRuntime:
        """Return the coordinator bookkeeping of one unit."""

        return self._runtimes[room_key]

    def room_config(self, room_key: str) -> RoomConfig | None:
        """Return the configuration of one room by key, if configured."""

        return self._rooms_by_key.get(room_key)

    @property
    def gateway_device_id(self) -> str | None:
        """Return the registry id of the gateway device the units hang off."""

        device = dr.async_get(self.hass).async_get_device_by_identifier(
            gateway_identifier(self._entry_id), self._entry_id
        )
        return device.id if device is not None else None

    def unit_display_name(self, room: RoomConfig) -> str:
        """Return the name the user sees for a unit's device, disambiguated by HA area."""

        return resolve_unit_display_name(self.hass, self._entry_id, self.rooms, room)

    def airflow_linked(self, room_key: str) -> bool:
        """Return whether directional fan controls write balanced airflow."""

        return self._runtimes[room_key].linked_airflow

    def set_airflow_linked(self, room_key: str, linked: bool) -> None:
        """Enable or disable balanced coupling for one unit's directional fans."""

        runtime = self._runtimes[room_key]
        if runtime.linked_airflow == linked:
            return
        runtime.linked_airflow = linked
        self._notify_room_listeners(room_key)

    async def async_read_room_app_setup_code(self, room_key: str) -> str | None:
        """Read a unit's app setup code under the shared gateway lock."""

        async with self._gateway_lock:
            return await self.client.async_read_room_app_setup_code(self._rooms_by_key[room_key])

    async def async_read_gateway_mac(self) -> str:
        """Read the gateway MAC address under the shared gateway lock."""

        async with self._gateway_lock:
            return await self.client.async_read_gateway_mac()

    async def async_validate_replacement(self, validate: Callable[[], Awaitable[None]]) -> None:
        """Validate a replacement while polling cannot reopen the old link."""

        async with self._gateway_lock:
            await self.client.async_disconnect_gateway()
            await validate()

    async def async_shutdown(self) -> None:
        self._unloading = True
        self._async_cancel_poll_timer()
        try:
            # Keep _polling_stopped False until self-test finishes restoring
            # baseline airflow; self_test aborts restore once polling_stopped is True.
            await self.self_test.async_shutdown()
        finally:
            self._polling_stopped = True
        if self._cancel_entity_registry_listener is not None:
            self._cancel_entity_registry_listener()
            self._cancel_entity_registry_listener = None
        if self._unsub_surface_sensors is not None:
            self._unsub_surface_sensors()
            self._unsub_surface_sensors = None
        self._building_physics_listeners.clear()
        if self._unsub_filter_store is not None:
            self._unsub_filter_store()
            self._unsub_filter_store = None
        self._filter_maintenance_listeners.clear()
        self._diagnostic_timers.shutdown()
        self._cumulative_diagnostic_timers.shutdown()
        self._optional_reads.shutdown()
        self._writes.shutdown()
        diagnostics = self.cumulative_diagnostics
        if diagnostics is not None:
            diagnostics.close()
        filter_maintenance = self.filter_maintenance
        if filter_maintenance is not None:
            filter_maintenance.close()
        # Repair issues stay: deleting them would forget that the user ignored them.
        await super().async_shutdown()
        try:
            if diagnostics is not None:
                await diagnostics.async_flush()
        finally:
            if filter_maintenance is not None:
                await filter_maintenance.async_flush()

    async def async_reset_cumulative_diagnostics(self) -> None:
        """Clear persisted cumulative diagnostics and start a new counter period."""

        if self.cumulative_diagnostics is not None:
            try:
                await self.cumulative_diagnostics.async_reset()
            finally:
                self._notify_frontend_diagnostics()

    def optional_gateway_value(self, read_key: str) -> Any:
        """Return an optional gateway observation while it is recent."""

        return self._optional_reads.gateway_reads[read_key].value

    def set_optional_gateway_read_enabled(
        self, read_key: str, consumer: str, enabled: bool
    ) -> None:
        """Poll an optional gateway register block only while a consumer needs it."""

        self._optional_reads.set_enabled(
            self._optional_reads.gateway_reads[read_key], consumer, enabled
        )

    def set_external_input_enabled(self, room_key: str, key: str, enabled: bool) -> None:
        """Read an external-input setting only while its entity is enabled."""

        self._optional_reads.set_external_input_enabled(room_key, key, enabled)

    def external_input_value(self, room_key: str, key: str) -> int | None:
        """Return one enabled external-input reading while it is recent."""

        return self._optional_reads.external_input_value(room_key, key)

    def optional_room_entity_enabled(self, room_key: str, entity_key: str) -> bool:
        """Return whether one optional room entity is enabled for polling."""

        return entity_key in self._enabled_optional_entities.get(room_key, ())

    def _disabled_optional_entities(self, room_key: str) -> frozenset[str]:
        """Return the optional room entities currently disabled for ``room_key``."""

        enabled = self._enabled_optional_entities.get(room_key)
        if not enabled:
            return OPTIONAL_ROOM_ENTITY_KEYS
        return OPTIONAL_ROOM_ENTITY_KEYS - enabled

    def _disabled_optional_entities_for_plan(
        self, room_key: str, refresh_plan: RefreshPlan
    ) -> frozenset[str]:
        """Return disabled optional entities relevant to ``refresh_plan``."""

        disabled = self._disabled_optional_entities(room_key)
        if not disabled:
            return frozenset()
        plan_entities = frozenset().union(
            *(READ_GROUP_ENTITY_KEYS[group] for group in refresh_plan.read_groups())
        )
        return disabled & plan_entities

    @callback
    def _async_handle_entity_registry_updated(
        self, event: Event[er.EventEntityRegistryUpdatedData]
    ) -> None:
        """Sync optional room entity polling immediately when registry disablement changes."""

        if self._unloading or self._polling_stopped:
            return
        data = event.data
        entity_id = data.get("entity_id")
        if not isinstance(entity_id, str):
            return
        old_entity_id = data.get("old_entity_id")
        if isinstance(old_entity_id, str) and old_entity_id != entity_id:
            if (moved := self._optional_room_entity_id_map.pop(old_entity_id, None)) is not None:
                self._optional_room_entity_id_map[entity_id] = moved

        if data.get("action") == "remove":
            if (removed := self._optional_room_entity_id_map.pop(entity_id, None)) is not None:
                room_key, entity_key = removed
                self.set_optional_room_entity_enabled(room_key, entity_key, False)
            return

        reg_entry = er.async_get(self.hass).async_get(entity_id)
        if reg_entry is None or reg_entry.config_entry_id != self._entry_id:
            return
        target = self._optional_room_entity_uid_map.get(reg_entry.unique_id)
        if target is None:
            return
        room_key, entity_key = target
        self._optional_room_entity_id_map[entity_id] = target
        self.set_optional_room_entity_enabled(room_key, entity_key, reg_entry.disabled_by is None)

    def set_optional_room_entity_enabled(
        self, room_key: str, entity_key: str, enabled: bool
    ) -> None:
        """Poll an optional room diagnostic or operating-hours entity only while enabled."""

        if entity_key not in OPTIONAL_ROOM_ENTITY_KEYS:
            raise ValueError(f"Unsupported optional room entity {entity_key!r}")
        room = self._rooms_by_key.get(room_key)
        if room is None or not room.supports(entity_key):
            return
        enabled_set = self._enabled_optional_entities[room_key]
        if (entity_key in enabled_set) == enabled:
            return
        if enabled:
            enabled_set.add(entity_key)
            self._on_optional_room_entity_enabled(room, entity_key)
        else:
            enabled_set.discard(entity_key)
            self._on_optional_room_entity_disabled(room, entity_key)

    def _on_optional_room_entity_enabled(self, room: RoomConfig, entity_key: str) -> None:
        read_group = read_health.read_group_for_entity(entity_key)
        if read_group is None:
            return
        # If operating_hours is enabled after hours already succeeded for software_version
        # alone, clear the prior hours health while operating_hours is still unread so a
        # failed targeted refresh retries promptly instead of waiting an hour.
        if entity_key == "operating_hours":
            for store in (self.data, self._startup_states):
                if isinstance(store, dict) and (state := store.get(room.key)) is not None:
                    if (
                        state.operating_hours is None
                        and state.read_health_for("hours").last_successful_read is not None
                    ):
                        store[room.key] = state.without_read_health("hours")
        job_group = JOB_GROUPS_BY_KEY[READ_GROUP_JOB_KEY[read_group]]
        disabled = self._disabled_optional_entities(room.key)
        if self._scheduler.enable_job(room, job_group, due_now=True, disabled_entities=disabled):
            self._schedule_next_tick()

    def _on_optional_room_entity_disabled(self, room: RoomConfig, entity_key: str) -> None:
        read_group = read_health.read_group_for_entity(entity_key)
        if read_group is None:
            return
        job_key = READ_GROUP_JOB_KEY[read_group]
        job_group = JOB_GROUPS_BY_KEY[job_key]
        disabled = self._disabled_optional_entities(room.key)
        scheduler_changed = False
        if not room_needs_job(room, job_group, disabled_entities=disabled):
            scheduler_changed = self._scheduler.remove_job(room.key, job_key)

        data_changed = False
        needs_shared_refresh = False
        for store in (self.data, self._startup_states):
            if not isinstance(store, dict) or (state := store.get(room.key)) is None:
                continue
            cleaned = _clear_optional_entity_field(state, entity_key)
            if read_group in OPTIONAL_DIAGNOSTIC_READ_GROUPS:
                cleaned = cleaned.without_read_health(read_group)
            elif cleaned.read_health_for(read_group).last_error is not None:
                cleaned = cleaned.without_read_health(read_group)
                needs_shared_refresh = True
            if cleaned != state:
                store[room.key] = cleaned
                if store is self.data:
                    data_changed = True

        if needs_shared_refresh and self._scheduler.enable_job(
            room, job_group, due_now=True, disabled_entities=disabled
        ):
            scheduler_changed = True
        if scheduler_changed:
            self._schedule_next_tick()
        if data_changed and not self._unloading and not self._polling_stopped:
            self._notify_room_listeners(room.key)

    async def _async_read_optional_gateway_values_due(self) -> OptionalReadResult:
        """Read due optional values under the lock and return gateway/room update info."""

        return await self._optional_reads.async_read_due(self._scheduler.mark_read_started)

    def room_available(self, room_key: str) -> bool:
        """Return whether one room still delivers usable data.

        A single unreachable unit must not make the other units look healthy
        while showing frozen values, so availability is tracked per room.
        """

        if self._room_unavailable_reason(room_key) is not None:
            return False
        state = self.safe_data.get(room_key)
        return state is not None and state.has_data

    def _room_unavailable_reason(
        self, room_key: str, *, state: RoomState | None = None
    ) -> str | None:
        """Return why a room is unavailable despite cached data, or ``None``.

        A single unanswered request only pauses reads of the unit; its cached
        values stay valid, so availability waits for a run of failed jobs, a
        long silence, or the gateway's 30-minute RF communication-loss flag
        (register ``40101 = 1``) instead of flapping on one lost telegram.
        """

        runtime = self._runtimes[room_key]
        if runtime.read_failures >= ROOM_UNAVAILABLE_AFTER_FAILURES:
            return f"after {runtime.read_failures} consecutive read failures"
        silent_for = self.client.seconds_since_successful_read(runtime.room.slave)
        if silent_for is not None and silent_for > ROOM_SILENT_AFTER_SECONDS:
            return f"no successful read for more than {ROOM_SILENT_AFTER_SECONDS:.0f} seconds"
        room_state = self.safe_data.get(room_key) if state is None else state
        if room_state is not None and room_state.rf_comm_status is True:
            return "RF communication lost (no radio frame received for 30 minutes)"
        return None

    def room_connectivity(self, room_key: str) -> bool | None:
        """Return unknown until this unit has had a read attempt."""

        state = self.safe_data.get(room_key) or self._startup_states.get(room_key)
        if state is None or not any(health.last_attempt for _, health in state.group_read_health):
            return None
        return self.room_available(room_key)

    def last_successful_room_update(self, room_key: str) -> datetime | None:
        """Return this room's latest successful supported read group."""

        room = self._rooms_by_key[room_key]
        state = self.safe_data.get(room_key, EMPTY_ROOM_STATE)
        return max(
            (
                health.last_successful_read
                for group, health in state.group_read_health
                if health.last_successful_read is not None
                and group not in _BRIDGE_LOCAL_READ_GROUPS
                and room.supports_any(READ_GROUP_ENTITY_KEYS[group])
            ),
            default=None,
        )

    def _log_room_availability(
        self, room_key: str, state: RoomState, error: MeltemModbusError | None
    ) -> None:
        """Log once when a room becomes unavailable and once when it recovers.

        Runs after every read job of the room, so availability queries from
        entities, diagnostics, or system health stay free of side effects.
        """

        runtime = self._runtimes[room_key]
        reason = self._room_unavailable_reason(room_key, state=state)
        if reason is not None:
            if not runtime.unavailable_logged:
                runtime.unavailable_logged = True
                if error is not None:
                    reason = f"{reason}: {error}"
                _LOGGER.info("Meltem room %s unavailable: %s", room_key, reason)
        elif state.has_data and runtime.unavailable_logged:
            runtime.unavailable_logged = False
            _LOGGER.info("Meltem room %s reachable again", room_key)

    def optimistic_preset_mode(self, room_key: str) -> str | None:
        """Return the pending preset selection while the gateway confirms it.

        The overlay is shared so the fan and the select entity never disagree.
        """

        return self._writes.optimistic_preset_mode(room_key)

    def optimistic_intensive(self, room_key: str) -> bool | None:
        """Return the pending intensive override while the gateway confirms it."""

        return self._writes.optimistic_intensive(room_key)

    def effective_levels(self, room_key: str) -> LevelPair:
        """Return the supply/extract targets a fan entity should act on.

        Falls back to the pending write while the gateway confirms it, so the
        two directional fans never rebuild each other from a stale cache.
        """

        return self._writes.resolve_levels(room_key)[0]

    def level_source(self, room_key: str) -> LevelSource | None:
        """Return whether the effective levels are pending, targets, or measurements."""

        return self._writes.resolve_levels(room_key)[1]

    def flow_write_uncertain(self, room_key: str) -> bool:
        """Return whether the room's airflow state is uncertain after an interrupted write."""

        return self._writes.flow_write_uncertain(room_key)

    def _group_health(self, room_key: str, group_key: str) -> ReadHealth:
        """Return a group's current health, the baseline for ordering a write."""

        state = self.safe_data.get(room_key) or self._startup_states.get(room_key)
        return (state or EMPTY_ROOM_STATE).read_health_for(group_key)

    def level_write_fallback(self, room_key: str) -> LevelWriteFallback | None:
        """Return the fallback used by the last fan write until a mode readback follows."""

        return self._writes.level_write_fallback(room_key)

    def read_group_fresh(self, room_key: str, group_key: str) -> bool:
        """Return whether the group's most recent attempt succeeded recently."""

        state = self.safe_data.get(room_key)
        return state is not None and read_health.group_fresh(state, group_key)

    def _fail_startup_update(
        self,
        cause: MeltemModbusError | None,
        *,
        preserve_delay: bool = False,
    ) -> NoReturn:
        if self._scheduler.backoff_seconds is None:
            # Retrying at the request rate would hammer a gateway that is down.
            delay = (
                max(TRANSPORT_BACKOFF_START_SECONDS, self._next_poll_delay)
                if preserve_delay
                else TRANSPORT_BACKOFF_START_SECONDS
            )
            self._async_set_next_poll_delay(delay)
        raise UpdateFailed(
            translation_domain=DOMAIN,
            translation_key="gateway_communication_failed",
        ) from cause

    async def _async_update_data(self) -> dict[str, RoomState]:
        async with self._gateway_lock:
            self._updated_rooms = None
            self._pending_gateway_diagnostics_push = False
            now = time.monotonic()
            job, startup = self._scheduler.select_job(now, has_data=bool(self.safe_data))
            if job is None:
                optional = (
                    EMPTY_OPTIONAL_READ_RESULT
                    if self._scheduler.backoff_seconds is not None
                    else await self._async_read_optional_gateway_values_due()
                )
                self._schedule_next_tick()
                if self._startup_states:
                    self._fail_startup_update(self._last_job_error, preserve_delay=True)
                self._pending_gateway_diagnostics_push = optional.gateway_updated
                self._limit_next_update_to(optional.room_keys)
                return self.safe_data

            # Move the job forward before running it so a failing read
            # cannot get stuck at the front of the queue forever.
            was_silent = self._room_silent(job.room_key)
            previous_read_started = self._scheduler.start_job(job, now, room_silent=was_silent)
            self._last_job_error = None
            job_result = await self._async_execute_job(self.safe_data or self._startup_states, job)
            if not job_result.attempted:
                self._scheduler.last_read_started = previous_read_started
            updated_data = job_result.states
            room = self._rooms_by_key[job.room_key]
            self._scheduler.finish_job(
                job,
                attempted=job_result.attempted,
                quarantined=not job_result.attempted and self.client.read_quarantined(room.slave),
                startup=startup,
                never_read=job.never_read(
                    room,
                    updated_data,
                    disabled_entities=self._disabled_optional_entities(room.key),
                ),
                was_silent=was_silent,
                room_silent=self._room_silent(job.room_key, state=updated_data.get(job.room_key)),
            )

            # _async_execute_job swallows transport errors to keep cached
            # state, so success comes from the recorded job outcome.
            if job_result.link_failure:
                self._on_transport_failure()
            elif job_result.attempted:
                self._on_transport_success()

            optional = (
                EMPTY_OPTIONAL_READ_RESULT
                if job_result.link_failure or self._scheduler.backoff_seconds is not None
                else await self._async_read_optional_gateway_values_due()
            )

            if not any(state.has_data for state in updated_data.values()):
                self._startup_states = updated_data
                cause = job_result.error or MeltemModbusError(
                    f"No state values received from room {job.room_key} "
                    f"for job {job.key} during startup"
                )
                self._fail_startup_update(cause)

            self._startup_states = {}
            # The coordinator notifies the listeners once the new data is set.
            self._confirm_pending_writes(updated_data, notify=False)
            self._schedule_next_tick()
            self._pending_gateway_diagnostics_push = optional.gateway_updated
            self._limit_next_update_to({job.room_key, *optional.room_keys})
            return updated_data

    def _room_silent(self, room_key: str, *, state: RoomState | None = None) -> bool:
        """Return whether a unit has not answered or lost RF contact for a long time."""

        room_state = self.safe_data.get(room_key) if state is None else state
        if room_state is not None and room_state.rf_comm_status is True:
            return True
        room = self._rooms_by_key[room_key]
        silent_for = self.client.seconds_since_successful_read(room.slave)
        if silent_for is None:
            # Never answered since startup.
            silent_for = self._scheduler.elapsed_since_start()
        return silent_for > ROOM_SILENT_AFTER_SECONDS

    def _schedule_next_tick(self) -> None:
        """Sleep until the next job is due instead of waking up on every tick."""

        delay = self._scheduler.next_tick_delay(
            lambda seconds, tick: self._optional_reads.next_due_seconds(seconds, tick_seconds=tick)
        )
        if delay is not None:
            self._async_set_next_poll_delay(delay)

    def _on_transport_success(self) -> None:
        """Reset failure tracking and any active polling backoff."""

        if self._scheduler.on_transport_success():
            self._schedule_next_tick()

    def _on_transport_failure(self) -> None:
        if (delay := self._scheduler.on_transport_failure()) is not None:
            self._async_set_next_poll_delay(delay)

    async def async_refresh_room_for_self_test(self, room_key: str) -> RoomState | None:
        """Refresh airflow, mode status, and status flags for one room under the gateway lock."""
        room = self._rooms_by_key.get(room_key)
        if room is None:
            return None
        async with self._gateway_lock:
            await self._async_refresh_room_after_write(
                room,
                refresh_plan=RefreshPlan.only(refresh_airflow=True, refresh_status=True),
            )
            return self.safe_data.get(room_key)

    async def async_set_airflow(self, room_key: str, supply_level: int, extract_level: int) -> None:
        """Write explicit supply and extract airflow targets in m³/h in one commit."""

        await self._writes.async_set_airflow(room_key, supply_level, extract_level)

    async def async_set_direction_level(
        self, room_key: str, direction: Direction, level: int
    ) -> None:
        """Set one airflow direction and keep the other one where it is."""

        await self._writes.async_set_direction_level(room_key, direction, level)

    async def async_set_operation_mode(self, room_key: str, operation_mode: str) -> None:
        """Write a new operating mode for one room and refresh afterwards."""

        await self._writes.async_set_operation_mode(room_key, operation_mode)

    async def async_set_preset_mode(self, room_key: str, preset_mode: str) -> None:
        """Write one app-style preset mode and refresh afterwards."""

        await self._writes.async_set_preset_mode(room_key, preset_mode)

    async def async_clear_preset_mode(self, room_key: str) -> None:
        """Leave the quick-mode shortcut and keep the current airflow behavior."""

        await self._writes.async_clear_preset_mode(room_key)

    async def async_activate_intensive(self, room_key: str) -> None:
        """Start temporary intensive ventilation without changing the base preset."""

        await self._writes.async_activate_intensive(room_key)

    async def async_deactivate_intensive(self, room_key: str) -> None:
        """Cancel a running intensive override and keep the base preset."""

        await self._writes.async_deactivate_intensive(room_key)

    async def async_set_control_setting(
        self,
        room_key: str,
        setting_key: str,
        value: int,
    ) -> None:
        """Write one humidity/CO2 control setting and refresh it afterwards."""

        await self._writes.async_set_control_setting(room_key, setting_key, value)

    async def async_set_external_input_setting(
        self,
        room_key: str,
        setting_key: str,
        value: int,
    ) -> None:
        """Write one external-input setting and read back its stored value."""

        await self._writes.async_set_external_input_setting(room_key, setting_key, value)

    def _reschedule_readback_job(self, room_key: str, refresh_plan: RefreshPlan) -> None:
        """Run a skipped readback's poll job once the unit's read pause ends."""

        if self._scheduler.reschedule_readback_job(room_key, refresh_plan):
            self._schedule_next_tick()

    def update_request_rate(self, max_requests_per_second: float) -> None:
        """Retune the scheduler and shared read limit without reloading.

        A tick that is already waiting moves to the time the new rate gives.
        """

        self.client.update_request_rate(max_requests_per_second)
        if self._scheduler.update_request_rate(max_requests_per_second):
            self._schedule_next_tick()

    async def async_discover_gateway_units(self) -> list[int]:
        """Discover configured units using the active gateway client."""

        async with self._gateway_lock:
            return await self.client.discover_gateway_units(
                DEFAULT_SCAN_SLAVE_START,
                DEFAULT_SCAN_SLAVE_END,
                strict=True,
            )

    async def async_probe_slave_details(
        self,
        slave: int,
    ) -> UnitProbeResult:
        """Probe one unit using the active gateway client."""

        async with self._gateway_lock:
            return await self.client.probe_slave_details(slave)

    async def _async_client_read_room(
        self,
        room: RoomConfig,
        previous_state: RoomState,
        refresh_plan: RefreshPlan,
        disabled_entities: frozenset[str],
    ) -> RoomRead:
        """Invoke ``client.read_room``, forwarding ``disabled_entities`` when accepted."""

        read_room = self.client.read_room
        if disabled_entities:
            params: Mapping[str, inspect.Parameter]
            try:
                params = inspect.signature(read_room).parameters
            except TypeError, ValueError:
                params = {}
            if "disabled_entities" in params:
                return await read_room(  # type: ignore[call-arg]
                    room,
                    previous_state,
                    refresh_plan,
                    disabled_entities=disabled_entities,
                )
        return await read_room(room, previous_state, refresh_plan)

    async def _async_read_room_and_recover(
        self,
        room: RoomConfig,
        previous_state: RoomState,
        refresh_plan: RefreshPlan,
        *,
        job_key: str | None = None,
        connection_error: MeltemConnectionError | None = None,
    ) -> _RoomReadResult:
        """Read one room's register groups and record failures on transport error."""

        disabled = self._disabled_optional_entities_for_plan(room.key, refresh_plan)
        error: MeltemModbusError | None = connection_error
        if error is None:
            try:
                refreshed, outcome = await self._async_client_read_room(
                    room, previous_state, refresh_plan, disabled
                )
            except MeltemModbusError as err:
                if job_key is not None:
                    _LOGGER.debug("Failed to read room %s for job %s: %s", room.key, job_key, err)
                else:
                    _LOGGER.warning(
                        "Failed to refresh room %s immediately after write: %s",
                        room.key,
                        err,
                    )
                error = err
            else:
                return _RoomReadResult(
                    state=refreshed,
                    outcome=outcome,
                    error=None,
                    attempted=read_health.job_read_attempted(room, outcome, refresh_plan),
                    succeeded=read_health.job_read_succeeded(room, outcome, refresh_plan),
                )

        refreshed = read_health.record_read_failures(
            previous_state, room, refresh_plan, error, disabled_entities=disabled
        )
        return _RoomReadResult(
            state=refreshed,
            outcome=None,
            error=error,
            attempted=True,
            succeeded=False,
        )

    def _publish_post_write_state(
        self,
        room_key: str,
        updated_states: dict[str, RoomState],
        *,
        succeeded: bool,
    ) -> None:
        """Publish post-write state while preserving an active outage on failed reads."""

        self._confirm_pending_writes(updated_states, notify=False)
        self._limit_next_update_to((room_key,))
        if not self.last_update_success and (
            not succeeded or not any(state.has_data for state in updated_states.values())
        ):
            if self.data is None:
                self._startup_states = updated_states
            else:
                self.data = updated_states
            self.async_update_listeners()
            return
        self._startup_states = {}
        self.async_set_updated_data(updated_states)

    async def _async_refresh_room_after_write(
        self,
        room: RoomConfig,
        *,
        refresh_plan: RefreshPlan = AIRFLOW_REFRESH_PLAN,
        connection_error: MeltemConnectionError | None = None,
    ) -> bool:
        """Read one room's affected group once after a write settles.

        Returns whether a read of the group was attempted.
        """

        base_states = self.safe_data or self._startup_states
        previous_state = base_states.get(room.key, EMPTY_ROOM_STATE)
        was_silent = self._room_silent(room.key)
        previous_read_started = self._scheduler.last_read_started
        if connection_error is None:
            await self._async_wait_for_read_slot()
        read = await self._async_read_room_and_recover(
            room,
            previous_state,
            refresh_plan,
            connection_error=connection_error,
        )
        if not read.attempted:
            self._scheduler.last_read_started = previous_read_started
        refreshed_room = read.state
        if read.outcome is not None and read.outcome.answered:
            self._on_transport_success()

        recovered = False
        if read.succeeded:
            runtime = self._runtimes[room.key]
            recovered = runtime.read_failures >= ROOM_UNAVAILABLE_AFTER_FAILURES or was_silent
            runtime.read_failures = 0
            self._log_room_availability(room.key, refreshed_room, None)
            if (
                was_silent
                and not self._room_silent(room.key, state=refreshed_room)
                and self._scheduler.restore_room_cadence(room.key)
            ):
                self._schedule_next_tick()

        if read.error is None and read.attempted and refresh_plan.refresh_airflow:
            refreshed_room = await self._read_balanced_target_if_pending(
                room, refreshed_room, previous_state
            )

        updated_states = {**base_states, room.key: refreshed_room}
        if refreshed_room != previous_state or recovered:
            self._publish_post_write_state(room.key, updated_states, succeeded=read.succeeded)
        else:
            self._confirm_pending_writes(updated_states, updated_rooms=(room.key,))
        return read.attempted

    async def _read_balanced_target_if_pending(
        self,
        room: RoomConfig,
        state: RoomState,
        previous_state: RoomState = EMPTY_ROOM_STATE,
    ) -> RoomState:
        """Read the exact set register for a fresh, still-confirmable write."""

        state, should_read = self.write_confirmations.prepare_balanced_target_readback(
            room.key, state, previous_state
        )
        if not should_read:
            return state

        await self._async_wait_for_read_slot()
        try:
            target = await self.client.read_balanced_target_readback(room)
        except MeltemModbusError as err:
            # A unit can refuse the set register for a while; one warning per
            # failing streak keeps every later airflow poll out of the log.
            runtime = self._runtimes[room.key]
            level = logging.DEBUG if runtime.target_read_failing else logging.WARNING
            runtime.target_read_failing = True
            _LOGGER.log(
                level,
                "Could not read set-side airflow target register %s for room %s "
                "while confirming a write: %s",
                REGISTER_CURRENT_LEVEL,
                room.key,
                err,
            )
            return state
        self._runtimes[room.key].target_read_failing = False
        if target is None:
            _LOGGER.debug(
                "Register %s of room %s holds no raw airflow target; the write stays unconfirmed",
                REGISTER_CURRENT_LEVEL,
                room.key,
            )
            return state
        return replace(state, balanced_target_readback=target)

    async def _async_wait_for_read_slot(self) -> None:
        """Wait until the job-start rate cap allows the next read, then claim it.

        ``TransportPolicy`` separately spaces individual Modbus read telegrams
        from completion to start; because ``last_read_started <= _last_read_finished``,
        the two windows overlap rather than stacking additively.
        """

        if (remaining := self._scheduler.read_spacing_remaining()) > 0:
            await async_sleep(remaining)
        self._scheduler.mark_read_started()

    @staticmethod
    def read_group_for_entity(entity_key: str) -> str | None:
        """Return the read-health group that owns one entity's value."""

        return read_health.read_group_for_entity(entity_key)

    def read_group_available(self, room_key: str, group_key: str) -> bool:
        """Return whether a group's values are recent and have recovered."""

        state = self.safe_data.get(room_key)
        return state is not None and read_health.group_available(state, group_key)

    def data_health_stale(self, room_key: str) -> bool | None:
        """Return whether any read group or write confirmation is unhealthy."""

        return read_health.data_health_stale(
            self.safe_data.get(room_key),
            writes_unhealthy=self.write_confirmations.unhealthy(room_key),
            has_writes=self.write_confirmations.has_any(room_key),
        )

    def data_health_attributes(self, room_key: str) -> dict[str, dict[str, object]]:
        """Return per-group read health and write outcomes for one room."""

        secrets = connection_secrets(self._entry.data)

        def _redact(message: str | None) -> str | None:
            return redact_error(message, secrets)

        return read_health.data_health_attributes(
            self._rooms_by_key[room_key],
            self.safe_data.get(room_key, EMPTY_ROOM_STATE),
            self.write_confirmations.attributes(room_key, redact_error=_redact),
            redact_error=_redact,
        )

    def _confirm_pending_writes(
        self,
        states: Mapping[str, RoomState],
        *,
        notify: bool = True,
        updated_rooms: Iterable[str] | None = None,
    ) -> None:
        """Judge pending writes and optimistic values by the latest readbacks."""

        if self._writes.confirm_pending_writes(states) and notify:
            if updated_rooms is not None:
                self._limit_next_update_to(updated_rooms)
            self.async_update_listeners()

    def _record_write_issue(self, room_key: str, write_key: str, status: WriteStatus) -> None:
        if self.cumulative_diagnostics is not None:
            self.cumulative_diagnostics.record_write_issue(room_key, write_key, status)

    async def _async_execute_job(
        self,
        previous_states: dict[str, RoomState],
        job: PollJob,
    ) -> _JobRunResult:
        """Run one scheduled read job and return its state map and link outcome."""

        runtime = self._runtimes[job.room_key]
        room = runtime.room
        plan = job.refresh_plan
        disabled = self._disabled_optional_entities_for_plan(room.key, plan)
        previous_state = previous_states.get(room.key, EMPTY_ROOM_STATE)
        read = await self._async_read_room_and_recover(room, previous_state, plan, job_key=job.key)
        refreshed_state = read.state

        if read.outcome is None:
            error = self._last_job_error = read.error
            link_failure = True
            runtime.read_failures += 1
            failed_groups: Iterable[str] = plan.read_groups_for(room, disabled_entities=disabled)
        else:
            outcome = read.outcome
            self.missing_sensors.record(room, outcome)
            failure = read_health.job_read_failure(room, outcome, plan)
            error = self._last_job_error = None if failure is None else failure.error
            link_failure = read_health.job_read_unanswered(room, outcome, plan)
            if failure is not None:
                _LOGGER.debug("Failed to read room %s for job %s: %s", room.key, job.key, error)
                recorded_errors = outcome.recorded_groups & outcome.errors.keys()
                optional_rejection = (
                    not failure.link_failure
                    and bool(recorded_errors)
                    and recorded_errors.issubset(OPTIONAL_DIAGNOSTIC_READ_GROUPS)
                )
                if read_health.job_read_received_values(room, outcome, plan):
                    runtime.read_failures = 0
                elif not optional_rejection:
                    runtime.read_failures += 1
            elif read.succeeded:
                runtime.read_failures = 0
                if plan.refresh_airflow:
                    refreshed_state = await self._read_balanced_target_if_pending(
                        room, refreshed_state, previous_state
                    )
            failed_groups = outcome.errors

        self._log_room_availability(room.key, refreshed_state, error)
        if error is not None:
            runtime.last_read_error = RoomReadError(str(error), dt_util.utcnow())
        if self.cumulative_diagnostics is not None:
            for group_key in failed_groups:
                self.cumulative_diagnostics.record_read_failure(room.key, group_key)
        states = (
            previous_states
            if refreshed_state == previous_state
            else {**previous_states, room.key: refreshed_state}
        )
        return _JobRunResult(
            states=states,
            error=error,
            attempted=read.attempted,
            link_failure=link_failure,
        )
