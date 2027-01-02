"""Serialized write execution, optimistic overlays, and readback confirmation."""

from __future__ import annotations

import asyncio
import functools
import logging
import operator
from collections.abc import Awaitable, Callable, Mapping
from dataclasses import dataclass, replace
from typing import Any, Final, NoReturn, Protocol, TypeGuard

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError

from . import read_health
from .coercion import is_finite_number, is_strict_int
from .const import (
    APP_PROGRAM_OPERATION_MODES,
    CONTROL_LEVEL_RANGES,
    CONTROL_SETTING_REGISTERS,
    CONTROL_SETTING_SETTLE_SECONDS,
    DIRECT_OPERATION_MODES,
    DOMAIN,
    EXTERNAL_INPUT_REGISTERS,
    LEVEL_SOURCE_PENDING,
    LEVEL_SOURCE_TARGET,
    LEVEL_WRITE_FALLBACK_BALANCED,
    OPERATION_MODE_INACTIVE,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_EXTRACT_ONLY,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_INTENSIVE,
    PRESET_MODE_SUPPLY_ONLY,
    TARGET_OPTIMISTIC_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
    WRITE_KEY_TIME_PROGRAM,
    WRITE_MISMATCH_GRACE_SECONDS,
    WRITE_RETRY_READBACK_DELAY_SECONDS,
    WRITE_SETTLE_SECONDS,
    Direction,
    LevelSource,
    LevelWriteFallback,
    PresetMode,
    profile_max_airflow,
)
from .device_settings import (
    DEVICE_SETTING_RANGE_PAIRS,
    DEVICE_SETTINGS_BY_KEY,
    TEMPERATURE_PROGRAM_MAX_KEY,
    TEMPERATURE_PROGRAM_MIN_KEY,
    device_setting_write_key,
    encode_device_setting_value,
    get_device_setting_by_key,
)
from .gateway_reads import OnDemandReads
from .levels import (
    LevelPair,
    levels_reached,
    mode_write_levels,
    plan_direction_write,
    reported_levels,
)
from .modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    MeltemUnsupportedSettingError,
    normalize_control_setting,
    normalize_external_input_setting,
)
from .mode_codec import operation_mode_options
from .models import (
    EMPTY_READ_HEALTH,
    EMPTY_ROOM_STATE,
    CoordinatorClient,
    DeviceSettingValue,
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomRuntime,
    RoomState,
    WriteStatus,
    WriteValue,
)
from .overlay import OptimisticOverlay
from .polling import AIRFLOW_REFRESH_PLAN, CONTROL_SETTINGS_REFRESH_PLAN
from .write_confirmation import (
    BASE_MODE_WRITES,
    CONTROL_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_WRITE_PREFIX,
    WriteConfirmations,
    is_recent,
    is_stale_pre_write_readback,
    readback_value,
    write_group,
)

__all__ = [
    "WriteController",
]

_LOGGER = logging.getLogger(__name__)

# Readback for each register group a write can target.
_READBACK_PLANS: dict[str, RefreshPlan] = {
    "flow_control": AIRFLOW_REFRESH_PLAN,
    "control_settings": CONTROL_SETTINGS_REFRESH_PLAN,
}


class _RefreshAfterWrite(Protocol):
    async def __call__(
        self,
        room: RoomConfig,
        *,
        refresh_plan: RefreshPlan = ...,
        connection_error: MeltemConnectionError | None = ...,
    ) -> bool: ...


class _RescheduleReadback(Protocol):
    def __call__(
        self,
        room_key: str,
        refresh_plan: RefreshPlan,
        *,
        delay: float | None = ...,
    ) -> None: ...


def _normalize_expected(normalizer: Callable[[str, int], int], setting_key: str, value: int) -> int:
    """Return the normalized expected value, falling back to ``value`` for unknown keys."""

    try:
        return normalizer(setting_key, value)
    except MeltemModbusError:
        return value


def _confirmed_preset_mode(state: RoomState | None) -> str | None:
    """Return the preset mode confirmed by ``state``.

    While intensive ventilation is active, ``41100..41102`` report the override
    rather than the preserved base preset, matching ``write_confirmation._readback_value``.
    During an external override, base writes cannot be confirmed until it ends.
    """

    if state is None or state.external_override_active:
        return None
    if state.intensive_active:
        return PRESET_MODE_INTENSIVE
    return state.preset_mode


def _confirmed_levels(
    state: RoomState | None,
    reported: LevelPair | None,
    source: LevelSource | None,
) -> LevelPair | None:
    """Return levels confirmed by ``state`` for settling ``levels_overlay``.

    When the mode status map is fresh, an active override hides the base
    targets, and sensor control or quick modes only expose measured airflow
    (``source != LEVEL_SOURCE_TARGET``), neither of which confirms a direct
    airflow write. Units without a fresh mode status map fall back to fresh
    measured airflow.
    """

    if state is None:
        return None
    if read_health.group_fresh(state, "flow_control") and (
        state.intensive_active or state.external_override_active or source != LEVEL_SOURCE_TARGET
    ):
        return None
    return reported


def _levels_reported_since(
    state: RoomState, flow_control_baseline: ReadHealth, flow_baseline: ReadHealth
) -> bool:
    """Return whether the group the unit's levels come from was read after the baselines.

    While a fresh mode-status read reports an override, ``41100..41102`` hides
    the base mode and targets, so that read cannot confirm or settle levels.
    Without a fresh mode status map the levels come from the measured airflow
    (``levels.reported_levels``), so a unit whose map cannot be read is settled
    by a later airflow read instead of waiting for the map forever.
    """

    if read_health.read_since(state, "flow_control", flow_control_baseline):
        return not (state.intensive_active or state.external_override_active)
    return not read_health.group_fresh(state, "flow_control") and read_health.read_since(
        state, "flow", flow_baseline
    )


def _measured_levels(state: RoomState | None) -> LevelPair | None:
    """Return fresh measured supply/extract airflows for settling ``preset_levels_overlay``."""

    if state is None or not read_health.group_fresh(state, "flow"):
        return None
    if state.supply_air_flow is None and state.extract_air_flow is None:
        return None
    return (state.supply_air_flow, state.extract_air_flow)


_PRESET_SETTING_KEYS: dict[str, tuple[str, str]] = {
    PresetMode.LOW: ("keypad_low_airflow", "keypad_low_airflow"),
    PresetMode.MEDIUM: ("keypad_medium_airflow", "keypad_medium_airflow"),
    PresetMode.HIGH: ("keypad_high_airflow", "keypad_high_airflow"),
    PresetMode.INTENSIVE: ("intensive_airflow", "intensive_airflow"),
    PresetMode.SUPPLY_ONLY: (
        "cross_air_supply_mode_supply_airflow",
        "cross_air_supply_mode_extract_airflow",
    ),
    PresetMode.EXTRACT_ONLY: (
        "cross_air_extract_mode_supply_airflow",
        "cross_air_extract_mode_extract_airflow",
    ),
}

_DEFAULT_EXIT_PROGRAM_AIRFLOW = 30
_VOC_ENABLED_KEY = "two_sensor_voc_enabled"
_VOC_PREFIX = "two_sensor_voc_"
_DEACTIVATE_INTENSIVE_PRESETS: Final[frozenset[str]] = frozenset(
    {PresetMode.LOW, PresetMode.MEDIUM, PresetMode.HIGH}
)
_PRESERVED_BASE_STATUSES: Final[frozenset[WriteStatus]] = frozenset(
    {WriteStatus.PENDING, WriteStatus.UNVERIFIABLE, WriteStatus.UNCONFIRMED}
)


@dataclass(slots=True)
class _QueuedAirflowWrite:
    """One waiting airflow target queued ahead of the shared gateway lock."""

    epoch: int
    target: tuple[int, int]
    completed: bool = False
    error: BaseException | None = None


@dataclass(frozen=True, slots=True)
class _PresetLevelsExpectation:
    """Expected mode condition and read baselines for ``preset_levels_overlay``."""

    expected_intensive: bool
    expected_preset: str | None
    flow_control_baseline: ReadHealth
    intensive_baseline: ReadHealth


def _is_scalar_write_result(value: object) -> TypeGuard[str | int | float | bool]:
    """Return whether ``value`` is a scalar write result (distinguishing bool from numbers)."""

    if isinstance(value, (bool, str)):
        return True
    return is_finite_number(value)


def _mode_write_method(
    write_method: Callable[..., Awaitable[object]],
    *,
    clear_intensive: bool = False,
    clear_stale_scheduler: bool = False,
) -> Callable[..., Awaitable[object]]:
    """Return ``write_method``, zeroing sticky intensive/scheduler latches when asked."""

    kwargs: dict[str, bool] = {}
    if clear_intensive:
        kwargs["clear_intensive"] = True
    if clear_stale_scheduler:
        kwargs["clear_stale_scheduler"] = True
    if kwargs:
        return functools.partial(write_method, **kwargs)
    return write_method


class WriteController:
    """Coordinate writes, optimistic overlays, and write confirmations per gateway."""

    def __init__(
        self,
        hass: HomeAssistant,
        *,
        gateway_lock: asyncio.Lock,
        client_getter: Callable[[], CoordinatorClient],
        rooms_by_key: Mapping[str, RoomConfig],
        runtimes: Mapping[str, RoomRuntime],
        optional_reads: OnDemandReads,
        state_fn: Callable[[str], RoomState | None],
        group_health_fn: Callable[[str, str], ReadHealth],
        unit_display_name: Callable[[RoomConfig], str],
        notify_room: Callable[[str], None],
        on_transport_success: Callable[[], None],
        wait_for_read_slot: Callable[[], Awaitable[None]],
        refresh_after_write: _RefreshAfterWrite,
        reschedule_readback: _RescheduleReadback,
        on_issue: Callable[[str, str, WriteStatus], None] | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        device_setting_value: Callable[[str, str], DeviceSettingValue | None] | None = None,
        read_device_setting_now: Callable[[str, str], Awaitable[DeviceSettingValue]] | None = None,
        on_device_setting_written: Callable[[str, str, DeviceSettingValue], Awaitable[None]]
        | None = None,
        on_device_setting_unsupported: Callable[[str, str], None] | None = None,
        probe_schedule_non_empty: Callable[[str], Awaitable[bool]] | None = None,
    ) -> None:
        self._gateway_lock = gateway_lock
        self._client = client_getter
        self._rooms_by_key = rooms_by_key
        self._runtimes = runtimes
        self._optional_reads = optional_reads
        self._state_fn = state_fn
        self._group_health = group_health_fn
        self._unit_display_name = unit_display_name
        self._notify_room = notify_room
        self._on_transport_success = on_transport_success
        self._wait_for_read_slot = wait_for_read_slot
        self._refresh_after_write = refresh_after_write
        self._reschedule_readback = reschedule_readback
        self._sleep = sleep
        self._device_setting_value = device_setting_value
        self._read_device_setting_now = read_device_setting_now
        self._on_device_setting_written = on_device_setting_written
        self._on_device_setting_unsupported = on_device_setting_unsupported
        self._probe_schedule_non_empty = probe_schedule_non_empty

        # Outcome of each write per unit, judged by the readbacks after it.
        self.confirmations = WriteConfirmations(on_issue=on_issue)
        self.presets_overlay = OptimisticOverlay[str](
            hass,
            TARGET_OPTIMISTIC_SECONDS,
            notify_room,
            read_groups=("flow_control",),
            state_fn=state_fn,
        )
        self.intensive_overlay = OptimisticOverlay[bool](
            hass,
            TARGET_OPTIMISTIC_SECONDS,
            notify_room,
            matches=operator.is_,
            read_groups=("intensive",),
            state_fn=state_fn,
        )
        self.time_program_overlay = OptimisticOverlay[bool](
            hass,
            TARGET_OPTIMISTIC_SECONDS,
            notify_room,
            matches=operator.is_,
            read_groups=("flow_control",),
            state_fn=state_fn,
        )
        self.levels_overlay = OptimisticOverlay[tuple[int, int], LevelPair](
            hass,
            TARGET_OPTIMISTIC_SECONDS,
            notify_room,
            matches=levels_reached,
            read_groups=("flow_control", "flow"),
            state_fn=state_fn,
            read_since_fn=lambda state, baselines: _levels_reported_since(
                state, baselines[0], baselines[1]
            ),
        )
        # Optimistic target airflow for preset/intensive writes until measured flow ramps up.
        self._preset_levels_expectation: dict[str, _PresetLevelsExpectation] = {}
        self.preset_levels_overlay = OptimisticOverlay[tuple[int, int], LevelPair](
            hass,
            TARGET_OPTIMISTIC_SECONDS,
            self._on_preset_levels_overlay_change,
            matches=levels_reached,
            read_groups=("flow",),
            state_fn=state_fn,
        )
        # A write under one of these keys shows its value until the readback confirms it.
        self._overlays: dict[str, OptimisticOverlay[Any, Any]] = {
            "airflow_levels": self.levels_overlay,
            "preset_mode": self.presets_overlay,
            "intensive": self.intensive_overlay,
            WRITE_KEY_TIME_PROGRAM: self.time_program_overlay,
        }
        # Per-room latest-wins coalescing for concurrent airflow slider bursts.
        self._room_write_epoch: dict[str, int] = {}
        self._airflow_coalesce_seq = 0
        self._queued_airflow_writes: dict[str, dict[int, _QueuedAirflowWrite]] = {}

    def _advance_room_write_epoch(self, room_key: str) -> None:
        """Fence queued airflow coalescing whenever a non-airflow command arrives."""

        self._room_write_epoch[room_key] = self._room_write_epoch.get(room_key, 0) + 1

    def shutdown(self) -> None:
        """Drop all pending overlays and cancel their expiry timers."""

        for overlay in self._overlays.values():
            overlay.shutdown()
        self.preset_levels_overlay.shutdown()
        self._preset_levels_expectation.clear()

    def _on_preset_levels_overlay_change(self, room_key: str) -> None:
        if room_key not in self.preset_levels_overlay:
            self._preset_levels_expectation.pop(room_key, None)
        self._notify_room(room_key)

    def _clear_preset_levels_overlay(self, room_key: str) -> bool:
        """Drop any active preset airflow overlay and its expected mode condition."""

        self._preset_levels_expectation.pop(room_key, None)
        if room_key not in self.preset_levels_overlay:
            return False
        self.preset_levels_overlay.clear(room_key, notify=False)
        return True

    def _preset_levels_contradicted(self, room_key: str, state: RoomState | None) -> bool:
        """Return whether a fresh post-write mode read contradicts ``preset_levels_overlay``."""

        expectation = self._preset_levels_expectation.get(room_key)
        if expectation is None or state is None or state.external_override_active:
            return False
        confirm_key = "intensive" if expectation.expected_intensive else "preset_mode"
        confirmation = self.confirmations.get(room_key, confirm_key)
        if confirmation is not None and is_stale_pre_write_readback(
            state,
            confirm_key,
            confirmation,
            extra_grace_values=self.confirmations.stale_grace_values(room_key, confirm_key),
        ):
            return False
        intensive_read = read_health.read_since(state, "intensive", expectation.intensive_baseline)
        flow_control_read = read_health.read_since(
            state, "flow_control", expectation.flow_control_baseline
        )
        if (
            (intensive_read or flow_control_read)
            and state.intensive_active is not None
            and state.intensive_active is not expectation.expected_intensive
        ):
            return True
        return (
            not expectation.expected_intensive
            and flow_control_read
            and state.preset_mode != expectation.expected_preset
        )

    def optimistic_preset_mode(self, room_key: str) -> str | None:
        """Return the pending preset selection while the gateway confirms it."""

        state = self._state_fn(room_key)
        return self.presets_overlay.active(room_key, state, _confirmed_preset_mode(state))

    def optimistic_intensive(self, room_key: str) -> bool | None:
        """Return the pending intensive override while the gateway confirms it."""

        state = self._state_fn(room_key)
        return self.intensive_overlay.active(
            room_key, state, None if state is None else state.intensive_active
        )

    def optimistic_time_program(self, room_key: str) -> bool | None:
        """Return the pending weekly-schedule toggle while the gateway confirms it."""

        state = self._state_fn(room_key)
        return self.time_program_overlay.active(
            room_key, state, None if state is None else state.time_program_active
        )

    def _synced_state_preset_levels(
        self, room_key: str, state: RoomState | None
    ) -> tuple[int, int] | None:
        """Return synced NVM target levels for a confirmed quick preset or intensive state."""

        if (
            state is None
            or state.external_override_active
            or (room := self._rooms_by_key.get(room_key)) is None
        ):
            return None
        if state.intensive_active and (
            read_health.group_fresh(state, "intensive")
            or read_health.group_fresh(state, "flow_control")
        ):
            return self._cached_preset_levels(room, PRESET_MODE_INTENSIVE)
        if (
            read_health.group_fresh(state, "flow_control")
            and state.operation_mode == OPERATION_MODE_MANUAL
            and state.preset_mode in _DEACTIVATE_INTENSIVE_PRESETS
        ):
            return self._cached_preset_levels(room, state.preset_mode)
        return None

    def resolve_levels(self, room_key: str) -> tuple[LevelPair, LevelSource | None]:
        """Return the effective supply/extract pair and where it comes from without mutating."""

        if self.flow_write_uncertain(room_key):
            return (None, None), None
        state = self._state_fn(room_key)
        reported, source = (None, None) if state is None else reported_levels(state)
        confirmed = _confirmed_levels(state, reported, source)
        if (pending := self.levels_overlay.active(room_key, state, confirmed)) is not None:
            return pending, LEVEL_SOURCE_PENDING
        if (
            (state is None or not state.external_override_active)
            and not self._preset_levels_contradicted(room_key, state)
            and (
                preset_levels := self.preset_levels_overlay.active(
                    room_key, state, _measured_levels(state)
                )
            )
            is not None
        ):
            return preset_levels, LEVEL_SOURCE_TARGET
        if (synced_levels := self._synced_state_preset_levels(room_key, state)) is not None:
            return synced_levels, LEVEL_SOURCE_TARGET
        return (reported if reported is not None else (None, None)), source

    def flow_write_uncertain(self, room_key: str) -> bool:
        """Return whether the room's airflow state is uncertain after an interrupted write."""

        runtime = self._runtimes[room_key]
        if runtime.uncertain_flow is None:
            return False
        state = self._state_fn(room_key)
        return not (state is not None and _levels_reported_since(state, *runtime.uncertain_flow))

    def _clears_stale_intensive(self, room_key: str) -> bool:
        """Return whether the next mode write should zero the intensive registers.

        The unit keeps ``41123/41124`` after an intensive override has run out
        on its own, and the next APPLY that does not rewrite them starts the
        override again. They are zeroed once after startup and after each
        override seen on the unit, and only while a fresh read reports no
        override and no intensive start is still waiting for confirmation, so
        a running or just-started override is kept.
        """

        runtime = self._runtimes.get(room_key)
        state = self._state_fn(room_key)
        return (
            runtime is not None
            and runtime.intensive_registers_set
            and state is not None
            and read_health.group_fresh(state, "intensive")
            and state.intensive_active is False
            and self.optimistic_intensive(room_key) is not True
        )

    def _clears_stale_scheduler(self, room_key: str) -> bool:
        """Return whether the next normal mode commit must zero sticky register ``41126``."""

        runtime = self._runtimes.get(room_key)
        state = self._state_fn(room_key)
        return (runtime is not None and runtime.scheduler_register_set) or (
            state is not None and state.time_program_active is True
        )

    def level_write_fallback(self, room_key: str) -> LevelWriteFallback | None:
        """Return the fallback used by the last fan write until a mode readback follows."""

        fallback = self._runtimes[room_key].level_fallback
        if fallback is None:
            return None
        marker, baseline = fallback
        state = self._state_fn(room_key)
        if state is not None and read_health.mode_read_since(state, baseline):
            return None
        return marker

    def confirm_pending_writes(self, states: Mapping[str, RoomState]) -> bool:
        """Judge pending writes and overlays by the latest readbacks; return whether any changed."""

        changed = self.confirmations.confirm(states)
        for room_key, state in states.items():
            reported, source = reported_levels(state)
            changed |= self.levels_overlay.settle(
                room_key, state, _confirmed_levels(state, reported, source)
            )
            if self._preset_levels_contradicted(room_key, state):
                changed |= self._clear_preset_levels_overlay(room_key)
            elif self.preset_levels_overlay.settle(room_key, state, _measured_levels(state)):
                self._preset_levels_expectation.pop(room_key, None)
                changed = True
            changed |= self.presets_overlay.settle(room_key, state, _confirmed_preset_mode(state))
            changed |= self.intensive_overlay.settle(room_key, state, state.intensive_active)
            changed |= self.time_program_overlay.settle(room_key, state, state.time_program_active)
            if (runtime := self._runtimes.get(room_key)) is None:
                continue
            if state.intensive_active:
                runtime.intensive_registers_set = True
            if state.time_program_active:
                runtime.scheduler_register_set = True
            if runtime.uncertain_flow is not None and _levels_reported_since(
                state, *runtime.uncertain_flow
            ):
                runtime.uncertain_flow = None
                changed = True
            if runtime.level_fallback is not None and read_health.mode_read_since(
                state, runtime.level_fallback[1]
            ):
                runtime.level_fallback = None
                changed = True
            for write_key, confirmation in self.confirmations.for_room(room_key).items():
                if (
                    write_key in self._overlays or write_key == "operation_mode"
                ) and is_stale_pre_write_readback(
                    state,
                    write_key,
                    confirmation,
                    extra_grace_values=self.confirmations.stale_grace_values(room_key, write_key),
                ):
                    fc_health = state.read_health_for("flow_control")
                    if fc_health.last_attempt is not None and fc_health != confirmation.baseline:
                        self._reschedule_readback(
                            room_key,
                            AIRFLOW_REFRESH_PLAN,
                            delay=WRITE_RETRY_READBACK_DELAY_SECONDS,
                        )
                        break
        for overlay in self._overlays.values():
            if overlay.prune_expired():
                changed = True
        for expired_room in self.preset_levels_overlay.prune_expired():
            self._preset_levels_expectation.pop(expired_room, None)
            changed = True
        return changed

    async def async_set_airflow(self, room_key: str, supply_level: int, extract_level: int) -> None:
        """Write explicit supply and extract airflow targets in m³/h in one commit.

        Concurrent airflow updates queued for the same room ahead of the shared
        gateway lock coalesce latest-wins so rapid slider drags send only the
        newest target over the 868.3 MHz bus.
        """

        self._airflow_coalesce_seq += 1
        seq = self._airflow_coalesce_seq
        epoch = self._room_write_epoch.get(room_key, 0)
        entry = _QueuedAirflowWrite(epoch=epoch, target=(supply_level, extract_level))
        queued = self._queued_airflow_writes.setdefault(room_key, {})
        queued[seq] = entry

        try:
            async with self._gateway_lock:
                if seq not in queued:
                    if entry.error is not None:
                        raise entry.error
                    return
                batch_keys = [key for key, item in queued.items() if item.epoch == epoch]
                batch = [(key, queued.pop(key)) for key in batch_keys]
                if not queued:
                    self._queued_airflow_writes.pop(room_key, None)
                target_supply, target_extract = batch[-1][1].target
                try:
                    if target_supply == target_extract:
                        await self._async_set_level_locked(
                            room_key, target_supply, level_fallback=(target_supply, None)
                        )
                    else:
                        await self._async_set_unbalanced_levels_locked(
                            room_key,
                            target_supply,
                            target_extract,
                            level_fallback=(target_supply, None),
                        )
                except asyncio.CancelledError:
                    # Restore sibling waiters so cancelling the leader does not drop newer drags.
                    siblings = [(key, item) for key, item in batch if key != seq]
                    if siblings:
                        restored = self._queued_airflow_writes.setdefault(room_key, {})
                        for key, item in siblings:
                            restored[key] = item
                    raise
                except BaseException as err:
                    for _key, item in batch:
                        item.completed = True
                        item.error = err
                    raise
                else:
                    for _key, item in batch:
                        item.completed = True
        finally:
            if seq in queued:
                queued.pop(seq, None)
                if not queued:
                    self._queued_airflow_writes.pop(room_key, None)

    async def async_set_direction_level(
        self, room_key: str, direction: Direction, level: int
    ) -> None:
        """Set one airflow direction and keep the other one where it is.

        Resolve the opposite direction under the same gateway lock as reads
        and mode writes, so every command builds on the latest accepted state.
        """

        self._advance_room_write_epoch(room_key)
        room = self._rooms_by_key[room_key]
        unit_name = self._unit_display_name(room)
        async with self._gateway_lock:
            linked = self._runtimes[room_key].linked_airflow
            if not linked and self.flow_write_uncertain(room_key):
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="airflow_unknown",
                    translation_placeholders={"unit": unit_name},
                )
            levels, source = self.resolve_levels(room_key)
            state = self._state_fn(room_key) or EMPTY_ROOM_STATE
            planned, fallback = plan_direction_write(
                room,
                state,
                levels,
                source,
                direction,
                level,
                unit_name=unit_name,
                linked=linked,
            )
            if isinstance(planned, tuple):
                await self._async_set_unbalanced_levels_locked(
                    room_key, *planned, level_fallback=(level, fallback)
                )
            else:
                await self._async_set_level_locked(
                    room_key, planned, level_fallback=(level, fallback)
                )

    async def async_set_operation_mode(self, room_key: str, operation_mode: str) -> None:
        """Write a new operating mode for one room and refresh afterwards."""

        self._advance_room_write_epoch(room_key)
        async with self._gateway_lock:
            await self._async_set_operation_mode_locked(room_key, operation_mode)

    async def async_set_preset_mode(self, room_key: str, preset_mode: str) -> None:
        """Write one app-style preset mode and refresh afterwards."""

        self._advance_room_write_epoch(room_key)
        room = self._rooms_by_key[room_key]
        async with self._gateway_lock:
            clear_scheduler = self._clears_stale_scheduler(room_key)
            await self._async_write_with_confirmation_locked(
                room,
                "preset_mode",
                preset_mode,
                _mode_write_method(
                    self._client().write_preset_mode,
                    clear_stale_scheduler=clear_scheduler,
                ),
                room,
                preset_mode,
                read_back=True,
                clears_intensive=preset_mode != PRESET_MODE_INTENSIVE,
                sets_intensive=preset_mode == PRESET_MODE_INTENSIVE,
                clears_scheduler=clear_scheduler,
            )

    async def async_clear_preset_mode(self, room_key: str) -> None:
        """Leave the quick-mode shortcut and keep the current airflow behavior."""

        self._advance_room_write_epoch(room_key)
        async with self._gateway_lock:
            state = self._state_fn(room_key) or EMPTY_ROOM_STATE
            effective_preset_mode = self.optimistic_preset_mode(room_key) or state.preset_mode
            if effective_preset_mode in (None, PRESET_MODE_INACTIVE):
                self.presets_overlay.clear(room_key)
                return

            operation_mode = (
                OPERATION_MODE_UNBALANCED
                if effective_preset_mode in (PRESET_MODE_EXTRACT_ONLY, PRESET_MODE_SUPPLY_ONLY)
                else OPERATION_MODE_MANUAL
            )
            await self._async_set_operation_mode_locked(room_key, operation_mode)

    async def async_activate_intensive(self, room_key: str) -> None:
        """Start temporary intensive ventilation without changing the base preset."""

        self._advance_room_write_epoch(room_key)
        room = self._rooms_by_key[room_key]
        async with self._gateway_lock:
            clear_scheduler = self._clears_stale_scheduler(room_key)
            await self._async_write_with_confirmation_locked(
                room,
                "intensive",
                True,
                _mode_write_method(
                    self._client().write_preset_mode,
                    clear_stale_scheduler=clear_scheduler,
                ),
                room,
                PRESET_MODE_INTENSIVE,
                read_back=True,
                sets_intensive=True,
                clears_scheduler=clear_scheduler,
            )

    def _effective_base_state_for_deactivate_intensive(
        self, room_key: str, state: RoomState | None
    ) -> RoomState | None:
        """Project any unconfirmed base-mode write issued during intensive onto ``state``."""

        latest_key: str | None = None
        latest_expected: WriteValue | None = None
        latest_order: tuple[float, float] | None = None
        for write_key, confirmation in self.confirmations.for_room(room_key).items():
            if (
                write_key not in BASE_MODE_WRITES
                or confirmation.status not in _PRESERVED_BASE_STATUSES
                or not is_recent(confirmation)
            ):
                continue
            order = (
                confirmation.started_monotonic
                if confirmation.started_monotonic is not None
                else 0.0,
                confirmation.started_at.timestamp(),
            )
            if latest_order is None or order >= latest_order:
                latest_order = order
                latest_key = write_key
                latest_expected = confirmation.expected_value

        if latest_key is None or latest_expected is None:
            return state
        base = state if state is not None else EMPTY_ROOM_STATE
        if latest_key == "airflow_levels" and isinstance(latest_expected, tuple):
            supply, extract = latest_expected
            if supply == 0 and extract == 0:
                return replace(
                    base,
                    operation_mode=OPERATION_MODE_OFF,
                    preset_mode=None,
                    target_level=0,
                    balanced_target_readback=None,
                    extract_target_level=None,
                )
            if supply == extract:
                return replace(
                    base,
                    operation_mode=OPERATION_MODE_MANUAL,
                    preset_mode=None,
                    target_level=supply,
                    balanced_target_readback=supply,
                    extract_target_level=None,
                )
            return replace(
                base,
                operation_mode=OPERATION_MODE_UNBALANCED,
                preset_mode=None,
                target_level=supply,
                balanced_target_readback=None,
                extract_target_level=extract,
            )
        if latest_key == "operation_mode" and isinstance(latest_expected, str):
            return replace(base, operation_mode=latest_expected, preset_mode=None)
        if (
            latest_key == "preset_mode"
            and isinstance(latest_expected, str)
            and latest_expected != PRESET_MODE_INTENSIVE
        ):
            return replace(base, operation_mode=OPERATION_MODE_MANUAL, preset_mode=latest_expected)
        return state

    async def async_deactivate_intensive(self, room_key: str) -> None:
        """Cancel a running intensive override and restore the effective base mode."""

        self._advance_room_write_epoch(room_key)
        room = self._rooms_by_key[room_key]
        async with self._gateway_lock:
            state = self._state_fn(room_key)
            if (
                state is not None
                and state.external_override_active is True
                and state.intensive_active is False
            ):
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="external_override_active",
                    translation_placeholders={"unit": self._unit_display_name(room)},
                )
            effective_base = self._effective_base_state_for_deactivate_intensive(room_key, state)
            clear_scheduler = self._clears_stale_scheduler(room_key)
            await self._async_write_with_confirmation_locked(
                room,
                "intensive",
                False,
                _mode_write_method(
                    functools.partial(self._client().clear_intensive, base_state=effective_base),
                    clear_stale_scheduler=clear_scheduler,
                ),
                room,
                read_back=True,
                clears_intensive=True,
                clears_scheduler=clear_scheduler,
            )

    async def async_set_time_program(
        self, room_key: str, enabled: bool, *, verify_non_empty: bool = True
    ) -> None:
        """Enable or disable the unit's weekly time program via register ``41126``."""

        self._advance_room_write_epoch(room_key)

        room = self._rooms_by_key[room_key]
        if enabled and verify_non_empty and self._probe_schedule_non_empty is not None:
            has_points = await self._probe_schedule_non_empty(room_key)
            if not has_points:
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="empty_schedule_cannot_enable",
                    translation_placeholders={"unit": self._unit_display_name(room)},
                )

        async with self._gateway_lock:
            clear_stale_intensive = self._clears_stale_intensive(room_key)
            write_fn = (
                functools.partial(
                    self._client().write_time_program,
                    clear_stale_intensive=True,
                )
                if clear_stale_intensive
                else self._client().write_time_program
            )
            await self._async_write_with_confirmation_locked(
                room,
                WRITE_KEY_TIME_PROGRAM,
                enabled,
                write_fn,
                room,
                enabled,
                read_back=True,
                clears_intensive=clear_stale_intensive,
                sets_scheduler=True,
                supersede_base_modes=enabled,
            )

    async def async_set_control_setting(
        self,
        room_key: str,
        setting_key: str,
        value: int,
    ) -> None:
        """Write one humidity/CO2 control setting and refresh it afterwards."""

        room = self._rooms_by_key[room_key]
        expected_value = _normalize_expected(normalize_control_setting, setting_key, value)
        async with self._gateway_lock:
            self.confirmations.check_control_level_range(
                room,
                self._state_fn(room.key) or EMPTY_ROOM_STATE,
                setting_key,
                expected_value,
                unit_name=self._unit_display_name(room),
            )
            await self._async_write_with_confirmation_locked(
                room,
                f"{CONTROL_SETTING_WRITE_PREFIX}{setting_key}",
                expected_value,
                self._client().write_control_setting,
                room,
                setting_key,
                value,
                read_back=True,
                use_write_result=True,
            )

    async def async_set_external_input_setting(
        self,
        room_key: str,
        setting_key: str,
        value: int,
    ) -> None:
        """Write one external-input setting and read back its stored value."""

        room = self._rooms_by_key[room_key]
        write_key = f"{EXTERNAL_INPUT_WRITE_PREFIX}{setting_key}"
        expected_value = _normalize_expected(normalize_external_input_setting, setting_key, value)

        async with self._gateway_lock:
            try:
                await self._async_send_write_locked(
                    room,
                    write_key,
                    expected_value,
                    self._client().async_write_external_input_setting,
                    room,
                    setting_key,
                    value,
                    use_write_result=True,
                )
            except asyncio.CancelledError:
                self._optional_reads.schedule_external_input_retry(
                    room.key, setting_key, TRANSPORT_READ_RECOVERY_SECONDS
                )
                self._notify_room(room.key)
                raise
            except (MeltemModbusError, HomeAssistantError) as err:
                self._optional_reads.schedule_external_input_retry(
                    room.key, setting_key, TRANSPORT_READ_RECOVERY_SECONDS
                )
                self._notify_room(room.key)
                self._raise_write_failed(room, err)

            retry_needed = True
            try:
                retry_needed = await self._async_readback_external_input_locked(
                    room, setting_key, write_key
                )
            finally:
                if retry_needed:
                    self._optional_reads.schedule_external_input_retry(
                        room.key, setting_key, TRANSPORT_READ_RECOVERY_SECONDS
                    )
                self._notify_room(room.key)

    async def _async_readback_external_input_locked(
        self, room: RoomConfig, setting_key: str, write_key: str
    ) -> bool:
        """Read back an external-input setting; return whether an early retry is needed."""

        try:
            await self._sleep(CONTROL_SETTING_SETTLE_SECONDS)
            await self._wait_for_read_slot()
            actual = await self._client().async_read_external_input_setting(room, setting_key)
        except MeltemReadQuarantinedError:
            return True
        except MeltemModbusError as err:
            _LOGGER.warning(
                "Failed to refresh %s for room %s immediately after write: %s",
                setting_key,
                room.key,
                err,
            )
            self.confirmations.mark_unconfirmed(room.key, write_key, str(err))
            return True

        self._on_transport_success()
        if not self._optional_reads.store_external_input_value(room.key, setting_key, actual):
            self.confirmations.confirm_external_input(room.key, setting_key, actual)
        confirmation = self.confirmations.get(room.key, write_key)
        return confirmation is not None and confirmation.status == "mismatch"

    async def async_set_device_setting(
        self,
        room_key: str,
        setting_key: str,
        value: DeviceSettingValue,
    ) -> DeviceSettingValue:
        """Validate, write, verify, and cache one persistent device setting tag."""

        room = self._rooms_by_key[room_key]
        try:
            spec = get_device_setting_by_key(setting_key, profile=room.profile)
            _raw, normalized = encode_device_setting_value(spec, value, profile=room.profile)
        except MeltemModbusError as err:
            raise ServiceValidationError(str(err)) from err

        sibling_key: str | None = None
        sibling_value: float | None = None
        if setting_key in (TEMPERATURE_PROGRAM_MIN_KEY, TEMPERATURE_PROGRAM_MAX_KEY):
            sibling_key = (
                TEMPERATURE_PROGRAM_MAX_KEY
                if setting_key == TEMPERATURE_PROGRAM_MIN_KEY
                else TEMPERATURE_PROGRAM_MIN_KEY
            )
            sibling_value = await self._async_resolve_device_setting_float(room_key, sibling_key)
            self.confirmations.check_device_setting_range(
                room,
                setting_key,
                float(normalized),
                sibling_value=sibling_value,
                unit_name=self._unit_display_name(room),
            )

        write_key = device_setting_write_key(setting_key)
        async with self._gateway_lock:
            if sibling_key is not None:
                cached_sibling = self._cached_device_setting_float(room_key, sibling_key)
                self.confirmations.check_device_setting_range(
                    room,
                    setting_key,
                    float(normalized),
                    sibling_value=(cached_sibling if cached_sibling is not None else sibling_value),
                    unit_name=self._unit_display_name(room),
                )
            try:
                confirmed = await self._async_send_write_locked(
                    room,
                    write_key,
                    normalized,
                    self._client().write_device_setting,
                    room,
                    spec.tag_id,
                    normalized,
                    use_write_result=True,
                )
            except asyncio.CancelledError:
                self._notify_room(room.key)
                raise
            except MeltemUnsupportedSettingError as err:
                if self._on_device_setting_unsupported is not None:
                    self._on_device_setting_unsupported(room.key, setting_key)
                self._notify_room(room.key)
                self._raise_write_failed(room, err)
            except (MeltemModbusError, HomeAssistantError) as err:
                self._notify_room(room.key)
                self._raise_write_failed(room, err)

            actual: DeviceSettingValue = (
                confirmed
                if isinstance(confirmed, bool) or is_finite_number(confirmed)
                else normalized
            )
            self.confirmations.confirm_device_setting(room.key, setting_key, actual)
            if self._on_device_setting_written is not None:
                await self._on_device_setting_written(room.key, setting_key, actual)
            self._notify_room(room.key)
            return actual

    async def async_set_unit_settings(
        self,
        room_key: str,
        settings: Mapping[str, DeviceSettingValue],
    ) -> dict[str, DeviceSettingValue]:
        """Validate and write a mixed batch of device, control, and external-input settings."""

        room = self._rooms_by_key[room_key]
        if not settings:
            return {}

        normalized = self._validate_unit_settings_batch(room, settings)
        await self._async_validate_batch_ranges(room, normalized)
        ordered_keys = await self.async_order_unit_settings_keys(room, normalized)

        applied: dict[str, DeviceSettingValue] = {}
        for key in ordered_keys:
            val = normalized[key]
            if key in DEVICE_SETTINGS_BY_KEY:
                applied[key] = await self.async_set_device_setting(room_key, key, val)
            elif key in CONTROL_SETTING_REGISTERS:
                int_val = int(val)
                await self.async_set_control_setting(room_key, key, int_val)
                applied[key] = int_val
            else:
                int_val = int(val)
                await self.async_set_external_input_setting(room_key, key, int_val)
                applied[key] = int_val
        return applied

    def _validate_unit_settings_batch(
        self, room: RoomConfig, settings: Mapping[str, DeviceSettingValue]
    ) -> dict[str, DeviceSettingValue]:
        normalized: dict[str, DeviceSettingValue] = {}
        for key, raw_val in settings.items():
            if key in DEVICE_SETTINGS_BY_KEY:
                try:
                    spec = get_device_setting_by_key(key, profile=room.profile)
                    _, norm_val = encode_device_setting_value(spec, raw_val, profile=room.profile)
                except MeltemModbusError as err:
                    raise ServiceValidationError(str(err)) from err
                normalized[key] = norm_val
            elif key in CONTROL_SETTING_REGISTERS:
                if not room.supports(key) or not is_strict_int(raw_val):
                    raise ServiceValidationError(
                        f"Unsupported or invalid control setting {key!r} for {room.key}"
                    )
                normalized[key] = normalize_control_setting(key, raw_val)
            elif key in EXTERNAL_INPUT_REGISTERS:
                if not room.supports(key) or not is_strict_int(raw_val):
                    raise ServiceValidationError(
                        f"Unsupported or invalid external-input setting {key!r} for {room.key}"
                    )
                normalized[key] = normalize_external_input_setting(key, raw_val)
            else:
                raise ServiceValidationError(f"Unknown unit setting key: {key!r}")
        return normalized

    async def _async_validate_batch_ranges(
        self, room: RoomConfig, normalized: Mapping[str, DeviceSettingValue]
    ) -> None:
        state = self._state_fn(room.key) or EMPTY_ROOM_STATE
        unit_name = self._unit_display_name(room)
        for min_key, max_key in CONTROL_LEVEL_RANGES:
            if min_key not in normalized and max_key not in normalized:
                continue
            min_val = (
                int(normalized[min_key])
                if min_key in normalized
                else self._current_control_value(room.key, state, min_key)
            )
            max_val = (
                int(normalized[max_key])
                if max_key in normalized
                else self._current_control_value(room.key, state, max_key)
            )
            if min_val is not None and max_val is not None and min_val > max_val:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="control_level_range",
                    translation_placeholders={
                        "unit": unit_name,
                        "minimum": str(min_val),
                        "maximum": str(max_val),
                    },
                )

        for min_key, max_key in DEVICE_SETTING_RANGE_PAIRS:
            if min_key not in normalized and max_key not in normalized:
                continue
            t_min = (
                float(normalized[min_key])
                if min_key in normalized
                else await self._async_resolve_device_setting_float(room.key, min_key)
            )
            t_max = (
                float(normalized[max_key])
                if max_key in normalized
                else await self._async_resolve_device_setting_float(room.key, max_key)
            )
            if t_min is not None and t_max is not None and t_min > t_max:
                raise ServiceValidationError(
                    f"Minimum temperature ({t_min:g} °C) for {unit_name} "
                    f"must not exceed maximum temperature ({t_max:g} °C)"
                )

    async def async_order_unit_settings_keys(
        self, room: RoomConfig, normalized: Mapping[str, DeviceSettingValue]
    ) -> list[str]:
        """Order setting keys so VOC-enable and min<=max range pairs write safely."""

        keys = list(normalized)
        if normalized.get(_VOC_ENABLED_KEY) is True:
            keys.remove(_VOC_ENABLED_KEY)
            first_voc = next(
                (idx for idx, key in enumerate(keys) if key.startswith(_VOC_PREFIX)),
                len(keys),
            )
            keys.insert(first_voc, _VOC_ENABLED_KEY)

        state = self._state_fn(room.key) or EMPTY_ROOM_STATE
        for min_key, max_key in (*CONTROL_LEVEL_RANGES, *DEVICE_SETTING_RANGE_PAIRS):
            if min_key not in normalized or max_key not in normalized:
                continue
            current_max = self._current_pair_max(room.key, state, max_key)
            if current_max is None and max_key not in CONTROL_SETTING_REGISTERS:
                current_max = await self._async_resolve_device_setting_float(room.key, max_key)
            max_first = current_max is not None and float(normalized[min_key]) > current_max
            first_key, second_key = (max_key, min_key) if max_first else (min_key, max_key)
            first_idx = keys.index(first_key)
            second_idx = keys.index(second_key)
            if first_idx > second_idx:
                keys[second_idx], keys[first_idx] = keys[first_idx], keys[second_idx]
        return keys

    def _cached_device_setting_float(self, room_key: str, key: str) -> float | None:
        if self._device_setting_value is None:
            return None
        cached = self._device_setting_value(room_key, key)
        return float(cached) if is_finite_number(cached) else None

    def _current_control_value(self, room_key: str, state: RoomState, key: str) -> int | None:
        pending = self.confirmations.unconfirmed_control_setting(room_key, key)
        if pending is not None:
            return pending
        raw = getattr(state, key, None)
        return raw if is_strict_int(raw) else None

    def _current_pair_max(self, room_key: str, state: RoomState, max_key: str) -> float | None:
        if max_key in CONTROL_SETTING_REGISTERS:
            val = self._current_control_value(room_key, state, max_key)
            return float(val) if val is not None else None
        pending = self.confirmations.unconfirmed_device_setting(room_key, max_key)
        if pending is not None:
            return float(pending)
        if self._device_setting_value is None:
            return None
        cached = self._device_setting_value(room_key, max_key)
        return float(cached) if is_finite_number(cached) else None

    async def _async_resolve_device_setting_float(self, room_key: str, key: str) -> float | None:
        pending = self.confirmations.unconfirmed_device_setting(room_key, key)
        if pending is not None:
            return float(pending)
        cached = (
            self._device_setting_value(room_key, key)
            if self._device_setting_value is not None
            else None
        )
        if is_finite_number(cached):
            return float(cached)
        if self._read_device_setting_now is None:
            return None
        try:
            read_val = await self._read_device_setting_now(room_key, key)
        except MeltemModbusError:
            return None
        return float(read_val) if is_finite_number(read_val) else None

    async def _async_set_level_locked(
        self,
        room_key: str,
        level: int,
        *,
        level_fallback: tuple[int, LevelWriteFallback | None] | None = None,
    ) -> None:
        """Write a balanced level while holding the gateway lock."""

        room = self._rooms_by_key[room_key]
        clear_stale = level > 0 and self._clears_stale_intensive(room_key)
        clear_scheduler = self._clears_stale_scheduler(room_key)
        await self._async_write_with_confirmation_locked(
            room,
            "airflow_levels",
            (level, level),
            _mode_write_method(
                self._client().write_level,
                clear_intensive=clear_stale,
                clear_stale_scheduler=clear_scheduler,
            ),
            room,
            level,
            clears_intensive=level == 0 or clear_stale,
            clears_scheduler=clear_scheduler,
            level_fallback=level_fallback,
        )

    async def _async_set_unbalanced_levels_locked(
        self,
        room_key: str,
        supply_level: int,
        extract_level: int,
        *,
        level_fallback: tuple[int, LevelWriteFallback | None] | None = None,
    ) -> None:
        """Write separate levels while holding the gateway lock."""

        room = self._rooms_by_key[room_key]
        clear_stale = self._clears_stale_intensive(room_key)
        clear_scheduler = self._clears_stale_scheduler(room_key)
        await self._async_write_with_confirmation_locked(
            room,
            "airflow_levels",
            (supply_level, extract_level),
            _mode_write_method(
                self._client().write_unbalanced_levels,
                clear_intensive=clear_stale,
                clear_stale_scheduler=clear_scheduler,
            ),
            room,
            supply_level,
            extract_level,
            clears_intensive=clear_stale,
            clears_scheduler=clear_scheduler,
            level_fallback=level_fallback,
        )

    async def _async_set_operation_mode_locked(self, room_key: str, operation_mode: str) -> None:
        """Resolve the airflow and write a mode while holding the gateway lock."""

        room = self._rooms_by_key[room_key]
        unit_name = self._unit_display_name(room)
        state = self._state_fn(room.key) or EMPTY_ROOM_STATE
        leaving_inactive = operation_mode == OPERATION_MODE_INACTIVE
        if operation_mode in (
            OPERATION_MODE_INACTIVE,
            OPERATION_MODE_MANUAL,
            OPERATION_MODE_UNBALANCED,
        ) and self.flow_write_uncertain(room_key):
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="airflow_unknown",
                translation_placeholders={"unit": unit_name},
            )
        if leaving_inactive:
            if state.operation_mode in DIRECT_OPERATION_MODES and read_health.group_fresh(
                state, "flow_control"
            ):
                return
            operation_mode = OPERATION_MODE_MANUAL
        elif (
            operation_mode in APP_PROGRAM_OPERATION_MODES
            and operation_mode not in operation_mode_options(room)
        ):
            raise ServiceValidationError(
                f"Operating mode {operation_mode!r} is not supported on {unit_name}"
            )
        balanced_level, extract_level = mode_write_levels(state, self.resolve_levels(room_key)[0])
        if leaving_inactive and balanced_level == 0:
            # Exiting an app program or sensor mode during a 0/0 pause resumes
            # at keypad medium airflow (or 30 m³/h) instead of stopping the unit.
            fallback_airflow = self._exit_program_fallback_airflow(room_key)
            balanced_level = fallback_airflow
            extract_level = fallback_airflow
        if balanced_level is None and operation_mode in (
            OPERATION_MODE_MANUAL,
            OPERATION_MODE_UNBALANCED,
        ):
            # Guessing 0 here would stop the unit instead of changing its mode.
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="airflow_unknown",
                translation_placeholders={"unit": unit_name},
            )

        clear_stale = operation_mode != OPERATION_MODE_OFF and self._clears_stale_intensive(
            room_key
        )
        clear_scheduler = self._clears_stale_scheduler(room_key)
        await self._async_write_with_confirmation_locked(
            room,
            "operation_mode",
            operation_mode,
            _mode_write_method(
                self._client().write_operating_mode,
                clear_intensive=clear_stale,
                clear_stale_scheduler=clear_scheduler,
            ),
            room,
            operation_mode,
            int(balanced_level or 0),
            int(extract_level or 0),
            read_back=True,
            clears_intensive=operation_mode == OPERATION_MODE_OFF or clear_stale,
            clears_scheduler=clear_scheduler,
        )

    def _cached_preset_levels(self, room: RoomConfig, preset_mode: str) -> tuple[int, int] | None:
        """Return synced (supply, extract) target levels for a preset or intensive mode."""

        if self._device_setting_value is None:
            return None
        keys = _PRESET_SETTING_KEYS.get(preset_mode)
        if keys is None:
            return None
        raw_supply = self._device_setting_value(room.key, keys[0])
        raw_extract = self._device_setting_value(room.key, keys[1])
        if not (is_strict_int(raw_supply) and is_strict_int(raw_extract)):
            return None
        max_airflow = profile_max_airflow(room.profile)
        return (
            max(0, min(raw_supply, max_airflow)),
            max(0, min(raw_extract, max_airflow)),
        )

    def _update_preset_levels_overlay(
        self, room: RoomConfig, write_key: str, confirmed_expected: WriteValue
    ) -> None:
        """Set or clear the optimistic target airflow overlay for preset/intensive writes."""

        expected_intensive: bool
        expected_preset: str | None
        if write_key == "preset_mode" and isinstance(confirmed_expected, str):
            target_mode: str | None = confirmed_expected
            expected_intensive = confirmed_expected == PRESET_MODE_INTENSIVE
            expected_preset = None if expected_intensive else confirmed_expected
        elif write_key == "intensive":
            if confirmed_expected is True:
                target_mode = PRESET_MODE_INTENSIVE
                expected_intensive = True
                expected_preset = None
            else:
                state = self._effective_base_state_for_deactivate_intensive(
                    room.key, self._state_fn(room.key)
                )
                target_mode = (
                    state.preset_mode
                    if state is not None
                    and read_health.group_fresh(state, "flow_control")
                    and state.preset_mode in _DEACTIVATE_INTENSIVE_PRESETS
                    else None
                )
                expected_intensive = False
                expected_preset = target_mode
        else:
            return

        if (
            target_mode is not None
            and (expected_levels := self._cached_preset_levels(room, target_mode)) is not None
        ):
            baseline_state = self._state_fn(room.key) or EMPTY_ROOM_STATE
            self.preset_levels_overlay.set(room.key, expected_levels, notify=False)
            self._preset_levels_expectation[room.key] = _PresetLevelsExpectation(
                expected_intensive=expected_intensive,
                expected_preset=expected_preset,
                flow_control_baseline=baseline_state.read_health_for("flow_control"),
                intensive_baseline=baseline_state.read_health_for("intensive"),
            )
        else:
            self._clear_preset_levels_overlay(room.key)

    def _exit_program_fallback_airflow(self, room_key: str) -> int:
        if self._device_setting_value is not None:
            cached = self._device_setting_value(room_key, "keypad_medium_airflow")
            if is_strict_int(cached) and cached > 0:
                return cached
        return _DEFAULT_EXIT_PROGRAM_AIRFLOW

    def _pre_write_grace(self, room_key: str, write_key: str) -> tuple[WriteValue | None, float]:
        """Return pre-write readback value and mismatch grace window for ``flow_control`` writes."""

        if write_key not in self._overlays and write_key != "operation_mode":
            return None, 0.0
        pre_state = self._state_fn(room_key)
        pre_value = (
            readback_value(pre_state, write_key)
            if pre_state is not None and read_health.group_fresh(pre_state, "flow_control")
            else None
        )
        if pre_value is None:
            previous = self.confirmations.get(room_key, write_key)
            if previous is not None and previous.status in _PRESERVED_BASE_STATUSES:
                return previous.expected_value, WRITE_MISMATCH_GRACE_SECONDS
            if write_key != "airflow_levels":
                return None, 0.0
        return pre_value, WRITE_MISMATCH_GRACE_SECONDS

    def _clear_superseded_overlays(
        self,
        room_key: str,
        write_key: str,
        extra_supersede: tuple[str, ...],
    ) -> None:
        """Drop overlays superseded by a newly accepted command."""

        clear_overlays = (
            BASE_MODE_WRITES if write_key in BASE_MODE_WRITES else frozenset[str]()
        ) | frozenset(extra_supersede)
        for previous_key in clear_overlays:
            if previous_key != write_key and (
                (previous_overlay := self._overlays.get(previous_key)) is not None
            ):
                previous_overlay.clear(room_key, notify=False)
        if write_key in BASE_MODE_WRITES or write_key in {"intensive", WRITE_KEY_TIME_PROGRAM}:
            self._clear_preset_levels_overlay(room_key)

    async def _async_send_write_locked(
        self,
        room: RoomConfig,
        write_key: str,
        expected_value: WriteValue,
        write_method: Callable[..., Awaitable[object]],
        *write_args: object,
        baseline: ReadHealth = EMPTY_READ_HEALTH,
        use_write_result: bool = False,
        clears_intensive: bool = False,
        sets_intensive: bool = False,
        clears_scheduler: bool = False,
        sets_scheduler: bool = False,
        supersede_base_modes: bool = False,
    ) -> WriteValue:
        """Send one write under the gateway lock and record its pending or error outcome."""

        overlay = self._overlays.get(write_key)
        pre_write_value, mismatch_grace_seconds = self._pre_write_grace(room.key, write_key)
        extra_supersede: tuple[str, ...] = (
            *(("intensive",) if clears_intensive else ()),
            *(tuple(BASE_MODE_WRITES) if supersede_base_modes else ()),
        )
        runtime = self._runtimes.get(room.key)
        if runtime is not None:
            if sets_intensive:
                runtime.intensive_registers_set = True
            if sets_scheduler:
                runtime.scheduler_register_set = True
        try:
            write_result = await write_method(*write_args)
        except asyncio.CancelledError:
            if overlay is not None:
                overlay.clear(room.key, notify=False)
            if write_key in {"preset_mode", "intensive"}:
                self._clear_preset_levels_overlay(room.key)
            self.confirmations.supersede(room.key, write_key, extra_keys=extra_supersede)
            self.confirmations.record_pending(
                room.key, write_key, expected_value, baseline=baseline
            )
            self.confirmations.mark_unconfirmed(room.key, write_key, "Write was cancelled")
            raise
        except (MeltemModbusError, HomeAssistantError) as err:
            # A failed write makes any earlier pending value doubtful.
            if overlay is not None:
                overlay.clear(room.key, notify=False)
            if write_key in {"preset_mode", "intensive"}:
                self._clear_preset_levels_overlay(room.key)
            self.confirmations.record_pending(
                room.key, write_key, expected_value, baseline=baseline
            )
            self.confirmations.set_status(room.key, write_key, WriteStatus.FAILED, error=str(err))
            raise

        self._on_transport_success()
        if runtime is not None:
            if not sets_intensive and clears_intensive:
                runtime.intensive_registers_set = False
            if not sets_scheduler and clears_scheduler:
                runtime.scheduler_register_set = False
        confirmed_expected: WriteValue = (
            write_result
            if use_write_result and _is_scalar_write_result(write_result)
            else expected_value
        )
        self.confirmations.supersede(room.key, write_key, extra_keys=extra_supersede)
        self.confirmations.record_pending(
            room.key,
            write_key,
            confirmed_expected,
            baseline=baseline,
            pre_write_value=pre_write_value,
            mismatch_grace_seconds=mismatch_grace_seconds,
        )
        self._clear_superseded_overlays(room.key, write_key, extra_supersede)
        return confirmed_expected

    async def _async_write_with_confirmation_locked(
        self,
        room: RoomConfig,
        write_key: str,
        expected_value: WriteValue,
        write_method: Callable[..., Awaitable[object]],
        *write_args: object,
        read_back: bool = False,
        use_write_result: bool = False,
        clears_intensive: bool = False,
        sets_intensive: bool = False,
        clears_scheduler: bool = False,
        sets_scheduler: bool = False,
        supersede_base_modes: bool = False,
        level_fallback: tuple[int, LevelWriteFallback | None] | None = None,
    ) -> None:
        """Write and verify one setting while holding the gateway lock.

        Without ``read_back`` the regular poll jobs confirm the write.
        """

        group = write_group(write_key)
        readback_plan = _READBACK_PLANS[group]
        overlay = self._overlays.get(write_key)
        # Only a read after the write changes this, regardless of wall-clock jumps.
        baseline = self._group_health(room.key, group)

        try:
            confirmed_expected = await self._async_send_write_locked(
                room,
                write_key,
                expected_value,
                write_method,
                *write_args,
                baseline=baseline,
                use_write_result=use_write_result,
                clears_intensive=clears_intensive,
                sets_intensive=sets_intensive,
                clears_scheduler=clears_scheduler,
                sets_scheduler=sets_scheduler,
                supersede_base_modes=supersede_base_modes,
            )
        except asyncio.CancelledError:
            if group == "flow_control":
                self._mark_flow_write_uncertain(room.key, baseline)
            self._reschedule_readback(room.key, readback_plan)
            self._notify_room(room.key)
            raise
        except (MeltemModbusError, HomeAssistantError) as err:
            self._notify_room(room.key)
            try:
                attempted = await self._refresh_after_write(
                    room,
                    refresh_plan=readback_plan,
                    connection_error=err if isinstance(err, MeltemConnectionError) else None,
                )
            except asyncio.CancelledError:
                self._handle_unattempted_failure_readback(room.key, group, baseline, readback_plan)
                raise
            if not attempted:
                self._handle_unattempted_failure_readback(room.key, group, baseline, readback_plan)
            self._raise_write_failed(room, err)

        if write_key == "airflow_levels" or (
            write_key == "operation_mode" and confirmed_expected == OPERATION_MODE_OFF
        ):
            self._runtimes[room.key].uncertain_flow = None
        if level_fallback is not None:
            self._apply_level_fallback(room, *level_fallback, baseline)
        if overlay is not None:
            overlay.set(room.key, confirmed_expected, notify=False)
            self._update_preset_levels_overlay(room, write_key, confirmed_expected)
        self._notify_room(room.key)

        if not read_back:
            return

        try:
            await self._sleep(
                CONTROL_SETTING_SETTLE_SECONDS
                if group == "control_settings"
                else WRITE_SETTLE_SECONDS
            )
            attempted = await self._refresh_after_write(room, refresh_plan=readback_plan)
        except asyncio.CancelledError:
            self._reschedule_readback(room.key, readback_plan)
            raise
        if not attempted:
            self._reschedule_readback(room.key, readback_plan)
            return
        confirmation = self.confirmations.get(room.key, write_key)
        if confirmation is not None and is_stale_pre_write_readback(
            self._state_fn(room.key),
            write_key,
            confirmation,
            extra_grace_values=self.confirmations.stale_grace_values(room.key, write_key),
        ):
            self._reschedule_readback(
                room.key, readback_plan, delay=WRITE_RETRY_READBACK_DELAY_SECONDS
            )
            return
        if self.confirmations.mark_unconfirmed(
            room.key, write_key, "No matching device readback was received"
        ):
            self._notify_room(room.key)

    def _handle_unattempted_failure_readback(
        self,
        room_key: str,
        group: str,
        baseline: ReadHealth,
        readback_plan: RefreshPlan,
    ) -> None:
        """Mark flow uncertain when a failed flow write cannot be read back, and reschedule."""

        if group == "flow_control":
            self._mark_flow_write_uncertain(room_key, baseline)
            self._notify_room(room_key)
        self._reschedule_readback(room_key, readback_plan)

    def _apply_level_fallback(
        self,
        room: RoomConfig,
        level: int,
        fallback: LevelWriteFallback | None,
        baseline: ReadHealth,
    ) -> None:
        """Record or clear the fallback of an accepted fan write before notifying listeners."""

        runtime = self._runtimes[room.key]
        if fallback is None:
            runtime.level_fallback = None
            return
        if fallback == LEVEL_WRITE_FALLBACK_BALANCED:
            _LOGGER.warning(
                "Room %s (slave %s): opposite airflow is unknown; set both "
                "directions to %s m3/h in balanced manual mode",
                room.key,
                room.slave,
                level,
            )
        else:
            _LOGGER.warning(
                "Room %s (slave %s): operating mode was unknown; the fan "
                "command may have overridden it",
                room.key,
                room.slave,
            )
        runtime.level_fallback = (fallback, baseline)

    def _mark_flow_write_uncertain(self, room_key: str, baseline: ReadHealth) -> None:
        self._runtimes[room_key].uncertain_flow = (
            baseline,
            self._group_health(room_key, "flow"),
        )
        # All optimistic overlays represent flow_control/intensive state.
        for flow_overlay in self._overlays.values():
            flow_overlay.clear(room_key, notify=False)
        self._clear_preset_levels_overlay(room_key)

    def _raise_write_failed(
        self, room: RoomConfig, err: MeltemModbusError | HomeAssistantError
    ) -> NoReturn:
        _LOGGER.warning("Failed to send the command to %s: %s", room.key, err)
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="write_failed",
            translation_placeholders={"unit": self._unit_display_name(room)},
        ) from err
