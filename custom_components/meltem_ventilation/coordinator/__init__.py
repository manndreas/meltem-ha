"""Coordinate serialized polling and writes for a Meltem gateway.

The coordinator keeps gateway access strictly single-file: one read/write job
at a time, no concurrency, and one shared Modbus client. Instead of full-state
polls it schedules small refresh jobs per room and per data group.

Coordinator responsibilities are decomposed across focused submodules inside
this package: poll execution and readback recovery in ``coordinator/polling.py``,
availability and data health in ``coordinator/availability.py``, building
physics and DIN 1946-6 tracking in ``coordinator/building_physics.py``, filter
maintenance reminders in ``coordinator/filter_maintenance.py``, optional room
entity gating in ``coordinator/optional_entities.py``, and shared internal
types/timers in ``coordinator/_types.py``.
"""

from __future__ import annotations

import asyncio
import logging
import time as time
from collections.abc import Awaitable, Callable, Iterable, Mapping
from datetime import datetime
from types import MappingProxyType
from typing import Any, NoReturn

from homeassistant.core import CALLBACK_TYPE, Event, HassJob, HomeAssistant, callback
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.event import (
    async_call_later as async_call_later,
)
from homeassistant.helpers.event import (
    async_track_state_change_event as async_track_state_change_event,
)
from homeassistant.helpers.event import (
    async_track_time_interval as async_track_time_interval,
)
from homeassistant.helpers.update_coordinator import DataUpdateCoordinator

from ..const import (
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    Direction,
    LevelSource,
    LevelWriteFallback,
)
from ..cumulative_diagnostics import CumulativeDiagnostics
from ..filter_maintenance import FilterCheckConfig, FilterMaintenanceStore
from ..frontend.subscriptions import (
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_ROOM,
)
from ..frontend.subscriptions import (
    async_notify_frontend_update as async_notify_frontend_update,
)
from ..gateway_reads import OnDemandReads, OptionalGatewayRead, OptionalReadResult
from ..identifiers import gateway_identifier
from ..levels import LevelPair
from ..missing_sensors import MissingSensorIssues
from ..modbus_helpers import MeltemConnectionError, MeltemModbusError
from ..models import (
    EMPTY_ROOM_STATE,
    CoordinatorClient,
    MeltemIntegrationConfigEntry,
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomReadError,
    RoomRuntime,
    RoomState,
    UnitProbeResult,
    WriteStatus,
)
from ..new_units import NewUnitIssue
from ..polling import AIRFLOW_REFRESH_PLAN, PollJob, PollScheduler
from ..self_test import SelfTestRunner
from ..units import resolve_unit_display_name
from ..ventilation_concept import (
    UnderVentilationTracker,
    VentilationConceptConfig,
    VentilationConceptEvaluation,
)
from ..write_controller import WriteController
from . import availability as _availability
from . import building_physics as _building_physics
from . import filter_maintenance as _filter_maintenance
from . import optional_entities as _optional_entities
from . import polling as _polling
from ._types import (
    _BRIDGE_LOCAL_READ_GROUPS as _BRIDGE_LOCAL_READ_GROUPS,
)
from ._types import (
    CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL,
    LOCAL_DIAGNOSTIC_REFRESH_INTERVAL,
    ROOM_SILENT_AFTER_SECONDS,
    ROOM_UNAVAILABLE_AFTER_FAILURES,
)
from ._types import (
    _JobRunResult as _JobRunResult,
)
from ._types import (
    _RoomReadResult as _RoomReadResult,
)
from ._types import (
    _SharedTimerListeners as _SharedTimerListeners,
)
from .optional_entities import (
    _clear_optional_entity_field as _clear_optional_entity_field,
)

_LOGGER = logging.getLogger(__name__)
async_sleep = asyncio.sleep

__all__ = [
    "CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL",
    "LOCAL_DIAGNOSTIC_REFRESH_INTERVAL",
    "ROOM_SILENT_AFTER_SECONDS",
    "ROOM_UNAVAILABLE_AFTER_FAILURES",
    "MeltemDataUpdateCoordinator",
]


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

        self._optional_room_entity_uid_map: dict[str, tuple[str, str]] = {}
        self._optional_room_entity_id_map: dict[str, tuple[str, str]] = {}
        self._enabled_optional_entities: dict[str, set[str]] = {}
        self.hass = hass
        _optional_entities.init_optional_room_entities(self)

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
                self.hass, entry_id=self._entry_id, room_key=None, topic=FRONTEND_TOPIC_ROOM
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
        """Let the next listener update skip the entities of every other unit."""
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
        """Run one poll tick now and schedule the next one."""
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
        """Call ``update_callback`` periodically; all callers share one timer."""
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

    # --- Building physics & DIN 1946-6 ventilation concept ---

    def ventilation_concept_config(self) -> VentilationConceptConfig:
        """Return the parsed DIN 1946-6 and room-physics configuration."""
        return _building_physics.ventilation_concept_config(self)

    def room_volume_m3(self, room_key: str) -> float | None:
        """Return the configured room volume in m³ for ``room_key``, if set."""
        return _building_physics.room_volume_m3(self, room_key)

    def total_configured_room_volume_m3(self) -> float | None:
        """Return total configured room volume in m³ when every room has a positive volume."""
        return _building_physics.total_configured_room_volume_m3(self)

    def room_surface_temperature(self, room_key: str) -> float | None:
        """Return the bound external surface temperature in °C for ``room_key``, if valid."""
        return _building_physics.room_surface_temperature(self, room_key)

    def _whole_home_airflow_totals(self) -> tuple[int | None, int | None, bool]:
        return _building_physics.whole_home_airflow_totals(self)

    def _observe_under_ventilation(self) -> None:
        _building_physics.observe_under_ventilation(self)

    def ventilation_concept_evaluation(self) -> VentilationConceptEvaluation | None:
        """Evaluate current whole-home airflow against configured DIN 1946-6 targets."""
        return _building_physics.ventilation_concept_evaluation(self)

    @callback
    def async_add_building_physics_listener(self, update_callback: CALLBACK_TYPE) -> CALLBACK_TYPE:
        """Register a callback notified when building-physics options or bound sensors change."""
        return _building_physics.async_add_building_physics_listener(self, update_callback)

    @callback
    def _notify_building_physics_listeners(self) -> None:
        _building_physics.notify_building_physics_listeners(self)

    @callback
    def refresh_building_physics_options(self) -> None:
        """Apply updated building-physics options and rebind surface temperature listeners."""
        _building_physics.refresh_building_physics_options(self)

    def under_ventilation_diagnostics(self) -> dict[str, object]:
        """Return JSON-serializable sustained under-ventilation diagnostic timestamps."""
        return _building_physics.under_ventilation_diagnostics(self)

    # --- Filter maintenance ---

    def filter_check_config(self) -> FilterCheckConfig:
        """Return the parsed filter inspection reminder and heating-season hint settings."""
        return _filter_maintenance.filter_check_config(self)

    def _observe_filter_maintenance(self) -> None:
        _filter_maintenance.observe_filter_maintenance(self)

    @callback
    def _on_filter_maintenance_store_changed(self, room_key: str | None) -> None:
        _filter_maintenance.on_filter_maintenance_store_changed(self, room_key)

    @callback
    def _notify_filter_maintenance_listeners(self) -> None:
        _filter_maintenance.notify_filter_maintenance_listeners(self)

    @callback
    def async_add_filter_maintenance_listener(
        self, update_callback: CALLBACK_TYPE
    ) -> CALLBACK_TYPE:
        """Register a callback notified when filter lifecycle state or options change."""
        return _filter_maintenance.async_add_filter_maintenance_listener(self, update_callback)

    @callback
    def refresh_filter_maintenance_options(self) -> None:
        """Notify filter maintenance listeners after live option updates."""
        _filter_maintenance.refresh_filter_maintenance_options(self)

    def filter_check_recommended(self, room_key: str) -> bool | None:
        """Return whether an intermediate filter check is recommended for ``room_key``."""
        return _filter_maintenance.filter_check_recommended(self, room_key)

    def filter_heating_season_hint(self, room_key: str) -> bool:
        """Return whether the autumn pre-heating-season filter hint is active."""
        return _filter_maintenance.filter_heating_season_hint(self, room_key)

    async def async_acknowledge_filter_check(self, room_key: str) -> str:
        """Acknowledge the current filter inspection reminder for ``room_key``."""
        return await _filter_maintenance.async_acknowledge_filter_check(self, room_key)

    # --- Core state accessors, gateway lock wrappers & lifecycle ---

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

    # --- Optional gateway & room entity polling ---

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
        return _optional_entities.optional_room_entity_enabled(self, room_key, entity_key)

    def _disabled_optional_entities(self, room_key: str) -> frozenset[str]:
        return _optional_entities.disabled_optional_entities(self, room_key)

    def _disabled_optional_entities_for_plan(
        self, room_key: str, refresh_plan: RefreshPlan
    ) -> frozenset[str]:
        return _optional_entities.disabled_optional_entities_for_plan(self, room_key, refresh_plan)

    @callback
    def _async_handle_entity_registry_updated(
        self, event: Event[er.EventEntityRegistryUpdatedData]
    ) -> None:
        _optional_entities.async_handle_entity_registry_updated(self, event)

    def set_optional_room_entity_enabled(
        self, room_key: str, entity_key: str, enabled: bool
    ) -> None:
        """Poll an optional room diagnostic or operating-hours entity only while enabled."""
        _optional_entities.set_optional_room_entity_enabled(self, room_key, entity_key, enabled)

    def _on_optional_room_entity_enabled(self, room: RoomConfig, entity_key: str) -> None:
        _optional_entities.on_optional_room_entity_enabled(self, room, entity_key)

    def _on_optional_room_entity_disabled(self, room: RoomConfig, entity_key: str) -> None:
        _optional_entities.on_optional_room_entity_disabled(self, room, entity_key)

    async def _async_read_optional_gateway_values_due(self) -> OptionalReadResult:
        """Read due optional values under the lock and return gateway/room update info."""
        return await self._optional_reads.async_read_due(self._scheduler.mark_read_started)

    # --- Room availability & data health ---

    def room_available(self, room_key: str) -> bool:
        """Return whether one room still delivers usable data."""
        return _availability.room_available(self, room_key)

    def _room_unavailable_reason(
        self, room_key: str, *, state: RoomState | None = None
    ) -> str | None:
        return _availability.room_unavailable_reason(self, room_key, state=state)

    def room_connectivity(self, room_key: str) -> bool | None:
        """Return unknown until this unit has had a read attempt."""
        return _availability.room_connectivity(self, room_key)

    def last_successful_room_update(self, room_key: str) -> datetime | None:
        """Return this room's latest successful supported read group."""
        return _availability.last_successful_room_update(self, room_key)

    def _log_room_availability(
        self, room_key: str, state: RoomState, error: MeltemModbusError | None
    ) -> None:
        _availability.log_room_availability(self, room_key, state, error)

    def _room_silent(self, room_key: str, *, state: RoomState | None = None) -> bool:
        return _availability.room_silent(self, room_key, state=state)

    def _group_health(self, room_key: str, group_key: str) -> ReadHealth:
        return _availability.group_health(self, room_key, group_key)

    @staticmethod
    def read_group_for_entity(entity_key: str) -> str | None:
        """Return the read-health group that owns one entity's value."""
        return _availability.read_group_for_entity(entity_key)

    def read_group_fresh(self, room_key: str, group_key: str) -> bool:
        """Return whether the group's most recent attempt succeeded recently."""
        return _availability.read_group_fresh(self, room_key, group_key)

    def read_group_available(self, room_key: str, group_key: str) -> bool:
        """Return whether a group's values are recent and have recovered."""
        return _availability.read_group_available(self, room_key, group_key)

    def data_health_stale(self, room_key: str) -> bool | None:
        """Return whether any read group or write confirmation is unhealthy."""
        return _availability.data_health_stale(self, room_key)

    def data_health_attributes(self, room_key: str) -> dict[str, dict[str, object]]:
        """Return per-group read health and write outcomes for one room."""
        return _availability.data_health_attributes(self, room_key)

    # --- Optimistic overlays & write delegation ---

    def optimistic_preset_mode(self, room_key: str) -> str | None:
        """Return the pending preset selection while the gateway confirms it."""
        return self._writes.optimistic_preset_mode(room_key)

    def optimistic_intensive(self, room_key: str) -> bool | None:
        """Return the pending intensive override while the gateway confirms it."""
        return self._writes.optimistic_intensive(room_key)

    def effective_levels(self, room_key: str) -> LevelPair:
        """Return the supply/extract targets a fan entity should act on."""
        return self._writes.resolve_levels(room_key)[0]

    def level_source(self, room_key: str) -> LevelSource | None:
        """Return whether the effective levels are pending, targets, or measurements."""
        return self._writes.resolve_levels(room_key)[1]

    def flow_write_uncertain(self, room_key: str) -> bool:
        """Return whether the room's airflow state is uncertain after an interrupted write."""
        return self._writes.flow_write_uncertain(room_key)

    def level_write_fallback(self, room_key: str) -> LevelWriteFallback | None:
        """Return the fallback used by the last fan write until a mode readback follows."""
        return self._writes.level_write_fallback(room_key)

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

    async def async_set_control_setting(self, room_key: str, setting_key: str, value: int) -> None:
        """Write one humidity/CO2 control setting and refresh it afterwards."""
        await self._writes.async_set_control_setting(room_key, setting_key, value)

    async def async_set_external_input_setting(
        self, room_key: str, setting_key: str, value: int
    ) -> None:
        """Write one external-input setting and read back its stored value."""
        await self._writes.async_set_external_input_setting(room_key, setting_key, value)

    def _reschedule_readback_job(self, room_key: str, refresh_plan: RefreshPlan) -> None:
        """Run a skipped readback's poll job once the unit's read pause ends."""
        if self._scheduler.reschedule_readback_job(room_key, refresh_plan):
            self._schedule_next_tick()

    def update_request_rate(self, max_requests_per_second: float) -> None:
        """Retune the scheduler and shared read limit without reloading."""
        self.client.update_request_rate(max_requests_per_second)
        if self._scheduler.update_request_rate(max_requests_per_second):
            self._schedule_next_tick()

    async def async_discover_gateway_units(self) -> list[int]:
        """Discover configured units using the active gateway client."""
        async with self._gateway_lock:
            return await self.client.discover_gateway_units(
                DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END, strict=True
            )

    async def async_probe_slave_details(self, slave: int) -> UnitProbeResult:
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
        """Invoke ``client.read_room`` with the active disabled optional entities."""
        return await self.client.read_room(
            room, previous_state, refresh_plan, disabled_entities=disabled_entities
        )

    # --- Poll-loop execution & readback recovery ---

    def _fail_startup_update(
        self, cause: MeltemModbusError | None, *, preserve_delay: bool = False
    ) -> NoReturn:
        _polling.fail_startup_update(self, cause, preserve_delay=preserve_delay)

    async def _async_update_data(self) -> dict[str, RoomState]:
        return await _polling.async_update_data(self)

    def _schedule_next_tick(self) -> None:
        _polling.schedule_next_tick(self)

    def _on_transport_success(self) -> None:
        _polling.on_transport_success(self)

    def _on_transport_failure(self) -> None:
        _polling.on_transport_failure(self)

    async def _async_read_room_and_recover(
        self,
        room: RoomConfig,
        previous_state: RoomState,
        refresh_plan: RefreshPlan,
        *,
        job_key: str | None = None,
        connection_error: MeltemConnectionError | None = None,
    ) -> _RoomReadResult:
        return await _polling.async_read_room_and_recover(
            self,
            room,
            previous_state,
            refresh_plan,
            job_key=job_key,
            connection_error=connection_error,
        )

    def _publish_post_write_state(
        self, room_key: str, updated_states: dict[str, RoomState], *, succeeded: bool
    ) -> None:
        _polling.publish_post_write_state(self, room_key, updated_states, succeeded=succeeded)

    async def _async_refresh_room_after_write(
        self,
        room: RoomConfig,
        *,
        refresh_plan: RefreshPlan = AIRFLOW_REFRESH_PLAN,
        connection_error: MeltemConnectionError | None = None,
    ) -> bool:
        return await _polling.async_refresh_room_after_write(
            self, room, refresh_plan=refresh_plan, connection_error=connection_error
        )

    async def _read_balanced_target_if_pending(
        self,
        room: RoomConfig,
        state: RoomState,
        previous_state: RoomState = EMPTY_ROOM_STATE,
    ) -> RoomState:
        return await _polling.read_balanced_target_if_pending(self, room, state, previous_state)

    async def _async_wait_for_read_slot(self) -> None:
        await _polling.async_wait_for_read_slot(self)

    def _confirm_pending_writes(
        self,
        states: Mapping[str, RoomState],
        *,
        notify: bool = True,
        updated_rooms: Iterable[str] | None = None,
    ) -> None:
        _polling.confirm_pending_writes(self, states, notify=notify, updated_rooms=updated_rooms)

    def _record_write_issue(self, room_key: str, write_key: str, status: WriteStatus) -> None:
        if self.cumulative_diagnostics is not None:
            self.cumulative_diagnostics.record_write_issue(room_key, write_key, status)

    async def _async_execute_job(
        self, previous_states: dict[str, RoomState], job: PollJob
    ) -> _JobRunResult:
        return await _polling.async_execute_job(self, previous_states, job)
