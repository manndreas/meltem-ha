"""Serialized write execution, optimistic overlays, and readback confirmation."""

from __future__ import annotations

import asyncio
import functools
import logging
import operator
from collections.abc import Awaitable, Callable, Mapping
from typing import Any, NoReturn, Protocol

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError

from . import read_health
from .const import (
    CONTROL_SETTING_SETTLE_SECONDS,
    DIRECT_OPERATION_MODES,
    DOMAIN,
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
    WRITE_SETTLE_SECONDS,
    Direction,
    LevelSource,
    LevelWriteFallback,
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
    normalize_control_setting,
    normalize_external_input_setting,
)
from .models import (
    EMPTY_READ_HEALTH,
    EMPTY_ROOM_STATE,
    CoordinatorClient,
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


def _mode_write_method(
    write_method: Callable[..., Awaitable[object]], clear_intensive: bool
) -> Callable[..., Awaitable[object]]:
    """Return ``write_method``, zeroing the intensive registers in the same commit if asked."""

    if clear_intensive:
        return functools.partial(write_method, clear_intensive=True)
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
        reschedule_readback: Callable[[str, RefreshPlan], None],
        on_issue: Callable[[str, str, WriteStatus], None] | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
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
        # A write under one of these keys shows its value until the readback confirms it.
        self._overlays: dict[str, OptimisticOverlay[Any, Any]] = {
            "airflow_levels": self.levels_overlay,
            "preset_mode": self.presets_overlay,
            "intensive": self.intensive_overlay,
        }

    def shutdown(self) -> None:
        """Drop all pending overlays and cancel their expiry timers."""

        for overlay in self._overlays.values():
            overlay.shutdown()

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

    def resolve_levels(self, room_key: str) -> tuple[LevelPair, LevelSource | None]:
        """Return the effective supply/extract pair and where it comes from."""

        if self.flow_write_uncertain(room_key):
            return (None, None), None
        state = self._state_fn(room_key)
        reported, source = (None, None) if state is None else reported_levels(state)
        confirmed = _confirmed_levels(state, reported, source)
        if (pending := self.levels_overlay.active(room_key, state, confirmed)) is not None:
            return pending, LEVEL_SOURCE_PENDING
        return (reported if reported is not None else (None, None)), source

    def flow_write_uncertain(self, room_key: str) -> bool:
        """Return whether the room's airflow state is uncertain after an interrupted write."""

        runtime = self._runtimes[room_key]
        if runtime.uncertain_flow is None:
            return False
        state = self._state_fn(room_key)
        if state is not None and _levels_reported_since(state, *runtime.uncertain_flow):
            runtime.uncertain_flow = None
            return False
        return True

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
            changed |= self.presets_overlay.settle(room_key, state, _confirmed_preset_mode(state))
            changed |= self.intensive_overlay.settle(room_key, state, state.intensive_active)
            if (runtime := self._runtimes.get(room_key)) is None:
                continue
            if state.intensive_active:
                runtime.intensive_registers_set = True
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
        return changed

    async def async_set_airflow(self, room_key: str, supply_level: int, extract_level: int) -> None:
        """Write explicit supply and extract airflow targets in m³/h in one commit."""

        async with self._gateway_lock:
            if supply_level == extract_level:
                await self._async_set_level_locked(
                    room_key, supply_level, level_fallback=(supply_level, None)
                )
            else:
                await self._async_set_unbalanced_levels_locked(
                    room_key, supply_level, extract_level, level_fallback=(supply_level, None)
                )

    async def async_set_direction_level(
        self, room_key: str, direction: Direction, level: int
    ) -> None:
        """Set one airflow direction and keep the other one where it is.

        Resolve the opposite direction under the same gateway lock as reads
        and mode writes, so every command builds on the latest accepted state.
        """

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

        async with self._gateway_lock:
            await self._async_set_operation_mode_locked(room_key, operation_mode)

    async def async_set_preset_mode(self, room_key: str, preset_mode: str) -> None:
        """Write one app-style preset mode and refresh afterwards."""

        room = self._rooms_by_key[room_key]
        async with self._gateway_lock:
            await self._async_write_with_confirmation_locked(
                room,
                "preset_mode",
                preset_mode,
                self._client().write_preset_mode,
                room,
                preset_mode,
                read_back=True,
                clears_intensive=preset_mode != PRESET_MODE_INTENSIVE,
            )

    async def async_clear_preset_mode(self, room_key: str) -> None:
        """Leave the quick-mode shortcut and keep the current airflow behavior."""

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

        room = self._rooms_by_key[room_key]
        async with self._gateway_lock:
            await self._async_write_with_confirmation_locked(
                room,
                "intensive",
                True,
                self._client().write_preset_mode,
                room,
                PRESET_MODE_INTENSIVE,
                read_back=True,
            )

    async def async_deactivate_intensive(self, room_key: str) -> None:
        """Cancel a running intensive override and restore the known base mode."""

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
            await self._async_write_with_confirmation_locked(
                room,
                "intensive",
                False,
                functools.partial(self._client().clear_intensive, base_state=state),
                room,
                read_back=True,
                clears_intensive=True,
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
        await self._async_write_with_confirmation_locked(
            room,
            "airflow_levels",
            (level, level),
            _mode_write_method(self._client().write_level, clear_stale),
            room,
            level,
            clears_intensive=level == 0 or clear_stale,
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
        await self._async_write_with_confirmation_locked(
            room,
            "airflow_levels",
            (supply_level, extract_level),
            _mode_write_method(self._client().write_unbalanced_levels, clear_stale),
            room,
            supply_level,
            extract_level,
            clears_intensive=clear_stale,
            level_fallback=level_fallback,
        )

    async def _async_set_operation_mode_locked(self, room_key: str, operation_mode: str) -> None:
        """Resolve the airflow and write a mode while holding the gateway lock."""

        room = self._rooms_by_key[room_key]
        unit_name = self._unit_display_name(room)
        state = self._state_fn(room.key) or EMPTY_ROOM_STATE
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
        if operation_mode == OPERATION_MODE_INACTIVE:
            if state.operation_mode in DIRECT_OPERATION_MODES and read_health.group_fresh(
                state, "flow_control"
            ):
                return
            operation_mode = OPERATION_MODE_MANUAL
        balanced_level, extract_level = mode_write_levels(state, self.resolve_levels(room_key)[0])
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
        await self._async_write_with_confirmation_locked(
            room,
            "operation_mode",
            operation_mode,
            _mode_write_method(self._client().write_operating_mode, clear_stale),
            room,
            operation_mode,
            int(balanced_level or 0),
            int(extract_level or 0),
            read_back=True,
            clears_intensive=operation_mode == OPERATION_MODE_OFF or clear_stale,
        )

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
    ) -> WriteValue:
        """Send one write under the gateway lock and record its pending or error outcome."""

        overlay = self._overlays.get(write_key)
        extra_supersede = ("intensive",) if clears_intensive else ()
        try:
            write_result = await write_method(*write_args)
        except asyncio.CancelledError:
            if overlay is not None:
                overlay.clear(room.key, notify=False)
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
            self.confirmations.record_pending(
                room.key, write_key, expected_value, baseline=baseline
            )
            self.confirmations.set_status(room.key, write_key, WriteStatus.FAILED, error=str(err))
            raise

        self._on_transport_success()
        if clears_intensive and (runtime := self._runtimes.get(room.key)) is not None:
            runtime.intensive_registers_set = False
        confirmed_expected = (
            write_result
            if use_write_result and isinstance(write_result, (str, int, bool))
            else expected_value
        )
        self.confirmations.supersede(room.key, write_key, extra_keys=extra_supersede)
        self.confirmations.record_pending(
            room.key, write_key, confirmed_expected, baseline=baseline
        )
        clear_overlays = (
            BASE_MODE_WRITES if write_key in BASE_MODE_WRITES else frozenset[str]()
        ) | frozenset(extra_supersede)
        for previous_key in clear_overlays:
            if previous_key != write_key and (
                (previous_overlay := self._overlays.get(previous_key)) is not None
            ):
                previous_overlay.clear(room.key, notify=False)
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
            overlay.set(room.key, confirmed_expected)
        else:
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

    def _raise_write_failed(
        self, room: RoomConfig, err: MeltemModbusError | HomeAssistantError
    ) -> NoReturn:
        _LOGGER.warning("Failed to send the command to %s: %s", room.key, err)
        raise HomeAssistantError(
            translation_domain=DOMAIN,
            translation_key="write_failed",
            translation_placeholders={"unit": self._unit_display_name(room)},
        ) from err
