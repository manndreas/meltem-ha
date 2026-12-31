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
import contextlib
import logging
import time as time
from collections.abc import Awaitable, Callable, Coroutine, Iterable, Mapping, Sequence
from datetime import datetime
from types import MappingProxyType
from typing import Any, Final, NoReturn

from homeassistant.config_entries import ConfigSubentry
from homeassistant.core import CALLBACK_TYPE, Event, HassJob, HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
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
from homeassistant.util import dt as dt_util

from ..coercion import is_strict_int
from ..const import (
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    GATEWAY_CLOCK_REFRESH_SECONDS,
    GATEWAY_CLOCK_RETRY_SECONDS,
    II_PROFILES,
    MAX_UNIT_SLAVE,
    MIN_UNIT_SLAVE,
    MODEL_PROFILE_LABELS,
    S_PROFILES,
    Direction,
    LevelSource,
    LevelWriteFallback,
    profile_label,
)
from ..cumulative_diagnostics import CumulativeDiagnostics
from ..device_config_store import DeviceConfigStore
from ..filter_maintenance import FilterCheckConfig, FilterMaintenanceStore
from ..flow_helpers import new_unit, schedule_reload_if_unmanaged
from ..frontend.subscriptions import (
    FRONTEND_TOPIC_DIAGNOSTICS,
    FRONTEND_TOPIC_ROOM,
)
from ..frontend.subscriptions import (
    async_notify_frontend_update as async_notify_frontend_update,
)
from ..gateway_pairing import (
    GatewayPairingRunner,
    PairingCodeError,
    PairingMode,
    PairingSeriesChoice,
    PairingSnapshot,
    PairingStateError,
    parse_pairing_code,
    resolve_gateway_time_settings,
)
from ..gateway_reads import OnDemandReads, OptionalGatewayRead, OptionalReadResult
from ..identifiers import gateway_identifier, room_identifier, room_identifiers
from ..levels import LevelPair
from ..missing_sensors import MissingSensorIssues
from ..modbus_helpers import MeltemConnectionError, MeltemModbusError
from ..models import (
    EMPTY_ROOM_STATE,
    CoordinatorClient,
    DeviceSettingValue,
    GatewayClockStatus,
    GatewayIdentityInfo,
    MeltemIntegrationConfigEntry,
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomRead,
    RoomReadError,
    RoomRuntime,
    RoomState,
    ScheduleSwitchPoint,
    UnitProbeResult,
    WriteStatus,
    gateway_connected,
)
from ..new_units import NewUnitIssue
from ..polling import AIRFLOW_REFRESH_PLAN, PollJob, PollScheduler
from ..self_test import SelfTestRunner
from ..units import (
    resolve_unit_display_name,
    room_config,
    unit_rooms,
    unit_subentries,
    unit_subentry,
)
from ..ventilation_concept import (
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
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
from .device_config import (
    CopyDeviceSettingsUnitResult,
    CopyScheduleUnitResult,
    DeviceConfigManager,
)
from .optional_entities import (
    _clear_optional_entity_field as _clear_optional_entity_field,
)

_LOGGER = logging.getLogger(__name__)
async_sleep = asyncio.sleep

GATEWAY_REBOOT_WAIT_SECONDS: Final = 3.5
GATEWAY_REBOOT_PROBE_ATTEMPTS: Final = 5
GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS: Final = 1.0
PENDING_DEVICE_NAME_RESET_KEY: Final = f"{DOMAIN}_pending_device_name_resets"

__all__ = [
    "CUMULATIVE_DIAGNOSTIC_REFRESH_INTERVAL",
    "GATEWAY_REBOOT_PROBE_ATTEMPTS",
    "GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS",
    "GATEWAY_REBOOT_WAIT_SECONDS",
    "LOCAL_DIAGNOSTIC_REFRESH_INTERVAL",
    "PENDING_DEVICE_NAME_RESET_KEY",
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
        device_config_store: DeviceConfigStore | None = None,
    ) -> None:
        self.client = client
        self.rooms = rooms
        self.cumulative_diagnostics = cumulative_diagnostics
        self.filter_maintenance = filter_maintenance
        self.device_config_store = device_config_store
        self._entry = config_entry
        self._entry_id = config_entry.entry_id
        self._rooms_by_key = {room.key: room for room in rooms}
        self._runtimes = {room.key: RoomRuntime(room) for room in rooms}
        self._gateway_lock = asyncio.Lock()
        self._last_job_error: MeltemModbusError | None = None
        self._last_job_error_room_key: str | None = None
        self._startup_states: dict[str, RoomState] = {}
        self._gateway_identity: GatewayIdentityInfo | None = None
        self._gateway_clock_status: GatewayClockStatus | None = None
        self._gateway_clock_read_at_utc: datetime | None = None
        self._next_gateway_clock_refresh_at: float = (
            self._monotonic_now() + GATEWAY_CLOCK_REFRESH_SECONDS
        )
        self._last_empty_liveness_at: float | None = None
        self._unbound_slaves: set[int] = set()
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

        def _create_pairing_task(coro: Coroutine[Any, Any, Any]) -> asyncio.Task[Any]:
            return config_entry.async_create_background_task(hass, coro, "meltem_gateway_pairing")

        self.pairing = GatewayPairingRunner(
            client,
            on_update=self._on_pairing_update,
            configured_slaves=lambda: (room.slave for room in self.rooms),
            gateway_lock=self._gateway_lock,
            create_task=_create_pairing_task,
        )
        self._optional_reads = OnDemandReads(
            hass,
            lambda: self.client,
            lambda: self.rooms,
            self._rooms_by_key,
            self.new_unit_issue,
            self._schedule_next_tick,
            on_external_input_value=self._confirm_external_input_value,
            pause_during_pairing=lambda: self.pairing.is_binding,
            reserved_slave_getter=lambda: self.pairing.active_or_pending_slave,
            is_room_unbound=lambda room_key: (
                (room := self._rooms_by_key.get(room_key)) is not None
                and self.is_slave_unbound(room.slave)
            ),
        )
        self.optional_gateway_reads: Mapping[str, OptionalGatewayRead[Any]] = (
            self._optional_reads.gateway_reads
        )
        self.optional_room_reads: dict[tuple[str, str], OptionalGatewayRead[int]] = (
            self._optional_reads.room_reads
        )

        self._device_config = DeviceConfigManager(self, device_config_store)
        self.device_config = self._device_config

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
            device_setting_value=self._device_config.device_setting_value,
            read_device_setting_now=self._device_config.async_read_device_setting_now,
            on_device_setting_written=self._device_config.async_record_written_tag,
            on_device_setting_unsupported=self._device_config.mark_tag_unsupported,
            probe_schedule_non_empty=self._device_config.async_probe_schedule_non_empty,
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
        self._last_gateway_connected: bool | None = None
        self._last_startup_in_progress: bool | None = None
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
    def _on_pairing_update(self, _snapshot: PairingSnapshot) -> None:
        self._notify_frontend_diagnostics()
        if not self.pairing.is_binding and not self._unloading and not self._polling_stopped:
            self._schedule_next_tick()

    @callback
    def async_update_listeners(self) -> None:
        self._observe_under_ventilation()
        self._observe_filter_maintenance()
        updated_rooms = self._updated_rooms
        current_gateway_connected = gateway_connected(self.client.transport_diagnostics())
        gateway_connected_changed = current_gateway_connected != self._last_gateway_connected
        self._last_gateway_connected = current_gateway_connected
        current_startup = self.startup_in_progress
        startup_changed = (
            self._last_startup_in_progress is not None
            and current_startup != self._last_startup_in_progress
        )
        self._last_startup_in_progress = current_startup
        gateway_diag_updated = (
            self._pending_gateway_diagnostics_push or gateway_connected_changed or startup_changed
        )
        self._pending_gateway_diagnostics_push = False
        try:
            super().async_update_listeners()
        finally:
            self._updated_rooms = None
        if updated_rooms is None or startup_changed:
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
    def last_job_error_room_key(self) -> str | None:
        """Return the room key associated with ``last_job_error``, if room-scoped."""
        return self._last_job_error_room_key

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

    @property
    def gateway_identity(self) -> GatewayIdentityInfo | None:
        """Return the cached gateway hardware/firmware identity, if read."""
        return self._gateway_identity

    @property
    def gateway_clock_status(self) -> GatewayClockStatus | None:
        """Return the cached gateway clock, DST mode, and timezone offset block, if read."""
        return self._gateway_clock_status

    @property
    def gateway_clock_read_at_utc(self) -> datetime | None:
        """Return the UTC timestamp when ``gateway_clock_status`` was last sampled."""
        return self._gateway_clock_read_at_utc

    def _schedule_gateway_clock_refresh(self, *, retry: bool) -> None:
        delay = GATEWAY_CLOCK_RETRY_SECONDS if retry else GATEWAY_CLOCK_REFRESH_SECONDS
        self._next_gateway_clock_refresh_at = self._monotonic_now() + delay

    def _store_gateway_clock_status(self, status: GatewayClockStatus) -> None:
        self._gateway_clock_status = status
        self._gateway_clock_read_at_utc = dt_util.utcnow()
        self._schedule_gateway_clock_refresh(retry=status.utc_timestamp is None)

    def is_slave_unbound(self, slave: int) -> bool:
        """Return whether ``slave`` was unbound on the gateway while kept in HA."""
        return slave in self._unbound_slaves

    async def async_read_gateway_identity(self) -> GatewayIdentityInfo:
        """Read and cache the gateway's identity registers under the shared gateway lock."""
        async with self._gateway_lock:
            identity = await self.client.async_read_gateway_identity()
        self._gateway_identity = identity
        self._notify_frontend_diagnostics()
        return identity

    async def async_read_gateway_clock_status(self) -> GatewayClockStatus:
        """Read and cache the gateway's clock/timezone block under the shared gateway lock."""
        try:
            async with self._gateway_lock:
                status = await self.client.async_read_gateway_clock_status()
        except MeltemModbusError:
            self._schedule_gateway_clock_refresh(retry=True)
            self._schedule_next_tick()
            raise
        self._store_gateway_clock_status(status)
        self._schedule_next_tick()
        self._notify_frontend_diagnostics()
        return status

    def _ensure_no_exclusive_operation(self) -> None:
        if self.self_test.is_running:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="self_test_already_running",
            )
        if self.pairing.is_running:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="pairing_already_running",
            )

    async def async_sync_gateway_time_settings(self) -> GatewayClockStatus:
        """Write Home Assistant's timezone and EU DST rule to the gateway and re-read clock."""
        self._ensure_no_exclusive_operation()
        tz_name = str(self.hass.config.time_zone or "UTC")
        try:
            resolved = resolve_gateway_time_settings(tz_name, now=dt_util.utcnow())
        except ValueError as err:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_gateway_timezone",
                translation_placeholders={"timezone": tz_name},
            ) from err

        async with self._gateway_lock:
            await self.client.async_write_gateway_time_settings(
                resolved.dst_type, resolved.tz_offset_minutes
            )
            status = await self.client.async_read_gateway_clock_status()
            self._store_gateway_clock_status(status)
            if status.uptime_seconds is not None:
                uptime_read = self.optional_gateway_reads.get("uptime")
                if uptime_read is not None and uptime_read.enabled:
                    uptime_read.store_value(status.uptime_seconds)
            if status.utc_timestamp is not None:
                utc_read = self.optional_gateway_reads.get("utc_clock")
                if utc_read is not None and utc_read.enabled:
                    utc_read.store_value(dt_util.utc_from_timestamp(status.utc_timestamp))
        self._notify_frontend_diagnostics()
        return status

    async def async_soft_reboot_gateway(self) -> None:
        """Perform a locked, non-destructive gateway soft-reboot and wait for readiness."""
        self._ensure_no_exclusive_operation()
        ready = False
        async with self._gateway_lock:
            try:
                await self.client.async_soft_reboot_gateway()
            except MeltemModbusError as err:
                _LOGGER.debug(
                    "Gateway soft-reboot write returned %s (expected if USB reset immediately)",
                    err,
                )
            with contextlib.suppress(MeltemModbusError):
                await self.client.async_disconnect_gateway()

            await self._async_sleep(GATEWAY_REBOOT_WAIT_SECONDS)
            if self._unloading or self._polling_stopped:
                return

            for attempt in range(GATEWAY_REBOOT_PROBE_ATTEMPTS):
                if self._unloading or self._polling_stopped:
                    return
                try:
                    uptime = await self.client.async_read_gateway_uptime()
                except MeltemModbusError:
                    with contextlib.suppress(MeltemModbusError):
                        await self.client.async_disconnect_gateway()
                    if attempt + 1 < GATEWAY_REBOOT_PROBE_ATTEMPTS:
                        await self._async_sleep(GATEWAY_REBOOT_PROBE_INTERVAL_SECONDS)
                else:
                    ready = True
                    uptime_read = self.optional_gateway_reads.get("uptime")
                    if uptime_read is not None and uptime_read.enabled:
                        uptime_read.store_value(uptime)
                    break

            self.client.clear_after_gateway_reboot()
            if ready:
                self._on_transport_success()
                try:
                    self._store_gateway_clock_status(
                        await self.client.async_read_gateway_clock_status()
                    )
                except MeltemModbusError:
                    self._schedule_gateway_clock_refresh(retry=True)
                for read in self.optional_gateway_reads.values():
                    read.schedule_retry(0.0)
                await self._async_read_optional_gateway_values_due()

        self._notify_frontend_diagnostics()
        if not ready:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="gateway_reboot_timeout",
            )
        self._schedule_next_tick()

    # --- Offline unit pairing & unbinding ---

    def pairing_snapshot(self) -> PairingSnapshot:
        """Return the current secret-free gateway pairing snapshot."""
        return self.pairing.snapshot

    def update_new_unit_issue(
        self,
        reported: Iterable[int],
        configured: Iterable[int] | None = None,
    ) -> tuple[int, ...]:
        """Update ``new_unit_issue`` while excluding any active or uncommitted pairing slave."""
        known: set[int] = (
            {room.slave for room in self.rooms} if configured is None else set(configured)
        )
        if (reserved := self.pairing.active_or_pending_slave) is not None:
            known.add(reserved)
        return self.new_unit_issue.update(reported, known)

    async def async_start_unit_pairing(
        self,
        *,
        mode: PairingMode,
        series: PairingSeriesChoice = "auto",
        pairing_code: str | None = None,
        target_slave: int | None = None,
        owner_flow_id: str | None = None,
    ) -> PairingSnapshot:
        """Validate inputs and launch a background RF pairing session."""
        if self.self_test.is_running:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="self_test_already_running",
            )
        if self.pairing.is_running or self.pairing.snapshot.status == "awaiting_completion":
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="pairing_already_running",
            )

        effective_series: PairingSeriesChoice = series
        serial_int: int | None = None
        if mode == "p2p":
            try:
                parsed = parse_pairing_code(pairing_code or "")
            except PairingCodeError as err:
                if err.code == "empty":
                    raise ServiceValidationError(
                        translation_domain=DOMAIN,
                        translation_key="pairing_code_empty",
                    ) from err
                if err.code == "gateway_code_scanned":
                    raise ServiceValidationError(
                        translation_domain=DOMAIN,
                        translation_key="pairing_code_gateway_code_scanned",
                    ) from err
                if err.code == "invalid_zero_serial":
                    raise ServiceValidationError(
                        translation_domain=DOMAIN,
                        translation_key="pairing_code_invalid_zero_serial",
                    ) from err
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="pairing_code_invalid_format",
                ) from err
            serial_int = parsed.serial_int
            if effective_series == "auto" and parsed.detected_series is not None:
                effective_series = parsed.detected_series

        try:
            return await self.pairing.start(
                mode=mode,
                series=effective_series,
                serial_int=serial_int,
                target_slave=target_slave,
                owner_flow_id=owner_flow_id,
            )
        except PairingStateError as err:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="pairing_already_running",
            ) from err
        except ValueError as err:
            raise ServiceValidationError(str(err)) from err

    async def async_cancel_unit_pairing(self) -> PairingSnapshot:
        """Cancel an active pairing session or undo an uncommitted paired node."""
        was_active_or_pending = (
            self.pairing.is_running or self.pairing.snapshot.status == "awaiting_completion"
        )
        slave = self.pairing.active_or_pending_slave
        snapshot = await self.pairing.cancel()
        if was_active_or_pending:
            target_slave = slave if slave is not None else snapshot.slave
            if target_slave is not None:
                self.client.clear_slave_state(target_slave)
        return snapshot

    def _build_paired_unit_room(
        self, *, name: str | None, profile: str
    ) -> tuple[dict[str, Any], int]:
        if (
            self.pairing.snapshot.status != "awaiting_completion"
            or self.pairing.pending_completion is None
        ):
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="pairing_not_awaiting_completion",
            )
        if profile not in MODEL_PROFILE_LABELS:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_unit_profile",
            )
        info = self.pairing.pending_completion
        if info.detected_series is not None:
            allowed_profiles = II_PROFILES if info.detected_series == "m_wrg_ii" else S_PROFILES
            if profile not in allowed_profiles:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="invalid_unit_profile",
                )
        existing = unit_rooms(self._entry)
        if info.slave in existing:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="unit_slot_already_configured",
                translation_placeholders={"slave": str(info.slave)},
            )
        probe = UnitProbeResult(
            profile=profile.split("_", 1)[1] if "_" in profile else "plain",
            preview=None,
            product_id=info.product_id,
            app_setup_code=info.app_setup_code,
        )
        room = new_unit(info.slave, profile, probe, existing.values())
        if name is not None and (cleaned_name := name.strip()):
            room["name"] = cleaned_name
        return room, info.slave

    def prepare_unit_pairing_completion(
        self,
        *,
        name: str | None = None,
        profile: str,
    ) -> dict[str, Any]:
        """Consume an awaiting-completion pairing session for ``ConfigSubentryFlow`` creation."""
        room, slave = self._build_paired_unit_room(name=name, profile=profile)
        existing = unit_rooms(self._entry)
        self.new_unit_issue.restore((*existing, slave))
        self._unbound_slaves.discard(slave)
        pending_resets: set[tuple[str, str]] = self.hass.data.setdefault(
            PENDING_DEVICE_NAME_RESET_KEY, set()
        )
        pending_resets.add((self._entry_id, str(room[CONF_UNIT_KEY])))
        self.pairing.mark_completed()
        return room

    async def async_complete_unit_pairing(
        self,
        *,
        name: str | None = None,
        profile: str,
    ) -> ConfigSubentry:
        """Commit an awaiting-completion paired unit as a config subentry and clear stale names."""
        room, slave = self._build_paired_unit_room(name=name, profile=profile)
        existing = unit_rooms(self._entry)
        subentry = unit_subentry(room)
        self.new_unit_issue.restore((*existing, slave))
        self._unbound_slaves.discard(slave)
        self.hass.config_entries.async_add_subentry(self._entry, subentry)
        cfg = room_config(subentry)
        dev_reg = dr.async_get(self.hass)
        device = dev_reg.async_get_or_create(
            config_entry_id=self._entry_id,
            config_subentry_id=subentry.subentry_id,
            identifiers=room_identifiers(cfg),
            manufacturer="Meltem",
            model=profile_label(cfg.profile),
            name=cfg.name,
        )
        if device.name_by_user is not None:
            dev_reg.async_update_device(device.id, name_by_user=None)
        schedule_reload_if_unmanaged(self.hass, self._entry)
        self.pairing.mark_completed()
        return subentry

    def _remove_unbound_subentry(self, slave: int) -> bool:
        matching_subentry = next(
            (sub for sub in unit_subentries(self._entry) if int(sub.data[CONF_SLAVE]) == slave),
            None,
        )
        removed = False
        if matching_subentry is not None:
            room_key = str(matching_subentry.data[CONF_UNIT_KEY])
            dev_reg = dr.async_get(self.hass)
            device = dev_reg.async_get_device_by_identifier(
                room_identifier(room_key), self._entry_id
            )
            if device is not None and device.name_by_user is not None:
                dev_reg.async_update_device(device.id, name_by_user=None)

            self._prune_room_options(room_key)
            if self.filter_maintenance is not None:
                remaining_keys = [
                    str(sub.data[CONF_UNIT_KEY])
                    for sub in unit_subentries(self._entry)
                    if sub.subentry_id != matching_subentry.subentry_id
                ]
                self.filter_maintenance.prune_unknown_rooms(remaining_keys)

            self.hass.config_entries.async_remove_subentry(
                self._entry, matching_subentry.subentry_id
            )
            schedule_reload_if_unmanaged(self.hass, self._entry)
            removed = True
        remaining_slaves = {int(sub.data[CONF_SLAVE]) for sub in unit_subentries(self._entry)}
        self.new_unit_issue.restore((*remaining_slaves, slave))
        self._unbound_slaves.discard(slave)
        return removed

    def _prune_room_options(self, room_key: str) -> None:
        options = dict(self._entry.options)
        options_changed = False
        for opt_key in (CONF_ROOM_VOLUMES, CONF_SURFACE_TEMPERATURE_ENTITIES):
            raw_map = options.get(opt_key)
            if isinstance(raw_map, Mapping) and room_key in raw_map:
                updated_map = {k: v for k, v in raw_map.items() if k != room_key}
                if updated_map:
                    options[opt_key] = updated_map
                else:
                    options.pop(opt_key, None)
                options_changed = True
        if options_changed:
            self.hass.config_entries.async_update_entry(self._entry, options=options)

    async def async_unbind_unit(self, slave: int, *, remove_from_ha: bool = True) -> None:
        """Remove a unit RF node from the gateway and optionally remove its HA subentry."""
        if not is_strict_int(slave) or not MIN_UNIT_SLAVE <= slave <= MAX_UNIT_SLAVE:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="invalid_slave_address",
                translation_placeholders={"slave": str(slave)},
            )
        self._ensure_no_exclusive_operation()
        if self.pairing.snapshot.status == "awaiting_completion":
            if self.pairing.active_or_pending_slave == slave:
                await self.pairing.cancel()
                self.client.clear_slave_state(slave)
                self.new_unit_issue.restore((*{r.slave for r in self.rooms}, slave))
                self._notify_frontend_diagnostics()
                return
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="pairing_already_running",
            )

        async with self._gateway_lock:
            await self.client.async_remove_gateway_node(slave)
            self.client.clear_slave_state(slave)

        if remove_from_ha:
            if not self._remove_unbound_subentry(slave):
                self._notify_frontend_diagnostics()
            return

        self.new_unit_issue.restore((*{r.slave for r in self.rooms}, slave))
        matching_rooms = [room for room in self.rooms if room.slave == slave]
        if matching_rooms:
            self._unbound_slaves.add(slave)
            for room in matching_rooms:
                self._scheduler.remove_room_jobs(room.key)
            self._limit_next_update_to(room.key for room in matching_rooms)
            self.async_update_listeners()
        self._schedule_next_tick()
        self._notify_frontend_diagnostics()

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
            if self.pairing.is_running:
                await self.pairing.cancel()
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
        device_config_store = self.device_config_store
        if device_config_store is not None:
            device_config_store.close()
        # Repair issues stay: deleting them would forget that the user ignored them.
        await super().async_shutdown()
        try:
            try:
                if diagnostics is not None:
                    await diagnostics.async_flush()
            finally:
                if filter_maintenance is not None:
                    await filter_maintenance.async_flush()
        finally:
            if device_config_store is not None:
                await device_config_store.async_flush()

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

    @property
    def startup_in_progress(self) -> bool:
        """Return whether initial post-startup warmup polling is still running."""
        if not self.rooms:
            return False
        if gateway_connected(self.client.transport_diagnostics()) is False:
            return False
        if self._scheduler.backoff_seconds is not None:
            return False
        if self._scheduler.elapsed_since_start() > ROOM_SILENT_AFTER_SECONDS:
            return False
        return bool(self._scheduler.startup_jobs) or any(
            self.room_initializing(room.key) for room in self.rooms
        )

    def room_available(self, room_key: str) -> bool:
        """Return whether one room still delivers usable data."""
        return _availability.room_available(self, room_key)

    def room_initializing(self, room_key: str) -> bool:
        """Return whether one unit is still waiting for its initial data after startup."""
        return _availability.room_initializing(self, room_key)

    def room_group_initializing(self, room_key: str, group_key: str) -> bool:
        """Return whether one read group is still waiting for its initial startup read."""
        return _availability.room_group_initializing(self, room_key, group_key)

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

    def optimistic_time_program(self, room_key: str) -> bool | None:
        """Return the pending weekly-schedule toggle while the gateway confirms it."""
        return self._writes.optimistic_time_program(room_key)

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

    async def async_set_time_program(
        self, room_key: str, enabled: bool, *, verify_non_empty: bool = True
    ) -> None:
        """Enable or disable the weekly time program for one room."""
        await self._writes.async_set_time_program(
            room_key, enabled, verify_non_empty=verify_non_empty
        )

    async def async_set_device_setting(
        self, room_key: str, setting_key: str, value: DeviceSettingValue
    ) -> DeviceSettingValue:
        """Write, verify, and cache one persistent device setting tag."""
        return await self._writes.async_set_device_setting(room_key, setting_key, value)

    async def async_set_unit_settings(
        self, room_key: str, settings: Mapping[str, DeviceSettingValue]
    ) -> dict[str, DeviceSettingValue]:
        """Validate and write a mixed batch of device, control, and external-input settings."""
        return await self._writes.async_set_unit_settings(room_key, settings)

    # --- Persistent device-setting cache, 2-tier sync & weekly schedule CRUD ---

    def device_setting_value(self, room_key: str, key: str) -> DeviceSettingValue | None:
        """Return one cached device setting value for ``room_key``, if synced and supported."""
        return self._device_config.device_setting_value(room_key, key)

    def device_setting_synced_at(self, room_key: str, key: str) -> str | None:
        """Return the UTC ISO-8601 sync timestamp for one cached device setting."""
        return self._device_config.device_setting_synced_at(room_key, key)

    def device_setting_unsupported(self, room_key: str, key: str) -> bool:
        """Return whether ``room_key`` permanently rejected ``key``."""
        return self._device_config.device_setting_unsupported(room_key, key)

    def room_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Return a detached copy of ``room_key``'s cached weekly schedule."""
        return self._device_config.room_schedule(room_key)

    def room_schedule_synced_at(self, room_key: str) -> str | None:
        """Return the UTC ISO-8601 sync timestamp of ``room_key``'s cached schedule."""
        return self._device_config.room_schedule_synced_at(room_key)

    def device_config_diagnostics(self, room_key: str | None = None) -> dict[str, object]:
        """Return a JSON-safe, redacted diagnostics summary for device-config state."""
        return self._device_config.diagnostics(room_key)

    def diagnostic_available_sensors(self, room_key: str) -> int | None:
        """Return the cached read-only Tag 33 sensor bitmask for ``room_key``, if read."""
        return self._device_config.diagnostic_available_sensors(room_key)

    def unit_software_build_date(self, room_key: str) -> str | None:
        """Return the cached unit firmware build date for ``room_key``, if read."""
        return self._device_config.unit_software_build_date(room_key)

    async def async_read_device_setting_now(self, room_key: str, key: str) -> DeviceSettingValue:
        """Read one device setting on demand under the shared gateway lock."""
        return await self._device_config.async_read_device_setting_now(room_key, key)

    async def async_sync_device_settings(
        self, unit: str | None = None, *, include_schedule: bool = True
    ) -> dict[str, object]:
        """Queue and run a paced sync of device settings and optional schedules."""
        return await self._device_config.async_sync_device_settings(
            unit=unit, include_schedule=include_schedule
        )

    async def async_refresh_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Read one room's weekly schedule from the device and update the cache."""
        return await self._device_config.async_refresh_schedule(room_key)

    async def async_probe_schedule_non_empty(self, room_key: str) -> bool:
        """Return whether ``room_key`` has at least one schedule switchpoint."""
        return await self._device_config.async_probe_schedule_non_empty(room_key)

    async def async_add_schedule_points(
        self, room_key: str, points: Sequence[ScheduleSwitchPoint]
    ) -> list[ScheduleSwitchPoint]:
        """Atomically validate and add one or more weekly schedule switchpoints."""
        return await self._device_config.async_add_schedule_points(room_key, points)

    async def async_edit_schedule_point(
        self,
        room_key: str,
        slot: int,
        point: ScheduleSwitchPoint,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> list[ScheduleSwitchPoint]:
        """Validate and edit one weekly schedule switchpoint."""
        return await self._device_config.async_edit_schedule_point(
            room_key, slot, point, expected_timestamp=expected_timestamp
        )

    async def async_delete_schedule_point(
        self,
        room_key: str,
        slot: int,
        *,
        expected_timestamp: tuple[int, int, int] | None = None,
    ) -> list[ScheduleSwitchPoint]:
        """Delete one weekly schedule switchpoint, auto-disarming if it was the last."""
        return await self._device_config.async_delete_schedule_point(
            room_key, slot, expected_timestamp=expected_timestamp
        )

    async def async_clear_schedule(self, room_key: str) -> list[ScheduleSwitchPoint]:
        """Auto-disarm if active and clear all weekly schedule switchpoints."""
        return await self._device_config.async_clear_schedule(room_key)

    async def async_copy_device_settings(
        self,
        source_room_key: str,
        target_room_keys: Sequence[str],
        *,
        setting_keys: Sequence[str] | None = None,
    ) -> list[CopyDeviceSettingsUnitResult]:
        """Copy device settings from one room to target rooms safely."""
        return await self._device_config.async_copy_device_settings(
            source_room_key, target_room_keys, setting_keys=setting_keys
        )

    async def async_copy_schedule(
        self,
        source_room_key: str,
        target_room_keys: Sequence[str],
    ) -> list[CopyScheduleUnitResult]:
        """Copy weekly schedule from one room to target rooms safely."""
        return await self._device_config.async_copy_schedule(source_room_key, target_room_keys)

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
