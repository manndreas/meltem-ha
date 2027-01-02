"""Per-unit self-test engine for Meltem M-WRG ventilation units.

Exercises each selected unit sequentially through low, medium, and high
balanced airflow targets, verifies that measured supply and extract flows
settle within tolerance, and restores the unit's pre-test mode or airflow
in a guaranteed cleanup path.
"""

from __future__ import annotations

import asyncio
import contextlib
import logging
import time
from collections.abc import Awaitable, Callable, Mapping, Sequence
from dataclasses import dataclass, replace
from datetime import datetime
from typing import TYPE_CHECKING, Any, Final, Literal, Protocol

from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from .coercion import parse_iso_utc
from .const import (
    APP_PROGRAM_OPERATION_MODES,
    DOMAIN,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    SENSOR_OPERATION_MODES,
)
from .levels import levels_balanced
from .modbus_helpers import MeltemModbusError
from .mode_codec import operation_mode_options
from .models import MeltemIntegrationConfigEntry, RoomConfig, RoomState

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

__all__ = [
    "SELF_TEST_INITIAL_SETTLE_SECONDS",
    "SELF_TEST_PASS_TOLERANCE_M3H",
    "SELF_TEST_POLL_INTERVAL_SECONDS",
    "SELF_TEST_RESTORE_TIMEOUT_SECONDS",
    "SELF_TEST_STEPS",
    "SELF_TEST_STEP_TIMEOUT_SECONDS",
    "SELF_TEST_WARN_TOLERANCE_M3H",
    "SelfTestAbortReason",
    "SelfTestCoordinator",
    "SelfTestRunStatus",
    "SelfTestRunner",
    "SelfTestSkipReason",
    "SelfTestSnapshot",
    "SelfTestStepKey",
    "SelfTestStepResult",
    "SelfTestStepVerdict",
    "SelfTestUnitReport",
    "SelfTestUnitVerdict",
]

_LOGGER = logging.getLogger(__name__)

type SelfTestStepKey = Literal["low", "medium", "high"]
type SelfTestStepVerdict = Literal["pass", "warn", "fail", "aborted"]
type SelfTestUnitVerdict = Literal["pass", "warn", "fail", "skipped", "aborted"]
type SelfTestRunStatus = Literal["idle", "running", "completed", "cancelled", "failed"]
type SelfTestSkipReason = Literal[
    "unit_unavailable",
    "frost_protection_active",
    "unit_fault_active",
    "intensive_active",
    "state_unknown",
]
type SelfTestAbortReason = Literal[
    "cancelled",
    "frost_protection_active",
    "unit_fault_active",
    "write_failed",
    "read_failed",
    "unit_unavailable",
]

# 20, 50, and 80 m³/h work safely on both M-WRG-S (15..97) and M-WRG-II (10..100),
# give 30 m³/h steps well clear of the HW-16 deadband, and provide exact targets
# independent of customized app quick-mode presets.
SELF_TEST_STEPS: Final[tuple[tuple[SelfTestStepKey, int], ...]] = (
    ("low", 20),
    ("medium", 50),
    ("high", 80),
)
SELF_TEST_PASS_TOLERANCE_M3H: Final = 5
SELF_TEST_WARN_TOLERANCE_M3H: Final = 12
SELF_TEST_INITIAL_SETTLE_SECONDS: Final = 5.0
SELF_TEST_POLL_INTERVAL_SECONDS: Final = 5.0
SELF_TEST_STEP_TIMEOUT_SECONDS: Final = 45.0
SELF_TEST_RESTORE_TIMEOUT_SECONDS: Final = 15.0

_RESTORABLE_PRESET_MODES: Final[frozenset[str]] = frozenset({"low", "medium", "high"})
_RESTORABLE_AUTOMATED_MODES: Final[frozenset[str]] = frozenset(
    (*SENSOR_OPERATION_MODES, *APP_PROGRAM_OPERATION_MODES)
)
_RESTORABLE_OPERATION_MODES: Final[frozenset[str]] = _RESTORABLE_AUTOMATED_MODES | {
    OPERATION_MODE_OFF
}


@dataclass(slots=True, frozen=True)
class SelfTestStepResult:
    """Measured outcome of one airflow target step."""

    step: SelfTestStepKey
    target_airflow: int
    supply_measured: int | None
    extract_measured: int | None
    supply_deviation: int | None
    extract_deviation: int | None
    settle_seconds: float
    verdict: SelfTestStepVerdict
    detail: str | None = None


@dataclass(slots=True, frozen=True)
class SelfTestUnitReport:
    """Complete self-test result for one ventilation unit."""

    room_key: str
    slave: int
    profile: str
    verdict: SelfTestUnitVerdict
    started_at: str
    finished_at: str
    steps: tuple[SelfTestStepResult, ...]
    restored: bool
    restore_error: str | None = None
    skip_reason: SelfTestSkipReason | None = None
    abort_reason: SelfTestAbortReason | None = None


@dataclass(slots=True, frozen=True)
class SelfTestSnapshot:
    """Current progress or last completed result of the self-test runner."""

    status: SelfTestRunStatus = "idle"
    started_at: str | None = None
    finished_at: str | None = None
    target_room_keys: tuple[str, ...] = ()
    current_room_key: str | None = None
    current_step: SelfTestStepKey | None = None
    completed_units: int = 0
    total_units: int = 0
    units: tuple[SelfTestUnitReport, ...] = ()


@dataclass(slots=True, frozen=True)
class _SavedUnitState:
    """Pre-test operating state captured so the unit can be restored afterwards."""

    preset_mode: str | None
    operation_mode: str | None
    supply_level: int | None
    extract_level: int | None
    time_program_active: bool = False

    @property
    def is_restorable(self) -> bool:
        """Return whether enough state was captured to restore the unit safely."""

        return (
            self.time_program_active
            or self.preset_mode in _RESTORABLE_PRESET_MODES
            or self.operation_mode in _RESTORABLE_OPERATION_MODES
            or (self.supply_level is not None and self.extract_level is not None)
        )


class SelfTestCoordinator(Protocol):
    """Coordinator contract consumed by the per-unit self-test engine."""

    @property
    def rooms(self) -> Sequence[RoomConfig]: ...

    @property
    def safe_data(self) -> Mapping[str, RoomState]: ...

    @property
    def last_update_success(self) -> bool: ...

    @property
    def polling_stopped(self) -> bool: ...

    def room_config(self, room_key: str) -> RoomConfig | None: ...

    def room_available(self, room_key: str) -> bool: ...

    def read_group_available(self, room_key: str, group_key: str) -> bool: ...

    def read_group_fresh(self, room_key: str, group_key: str) -> bool: ...

    def effective_levels(self, room_key: str) -> tuple[int | None, int | None]: ...

    def unit_display_name(self, room: RoomConfig) -> str: ...

    async def async_refresh_room_for_self_test(self, room_key: str) -> RoomState | None: ...

    async def async_set_airflow(
        self, room_key: str, supply_level: int, extract_level: int
    ) -> None: ...

    async def async_set_preset_mode(self, room_key: str, preset_mode: str) -> None: ...

    async def async_set_operation_mode(self, room_key: str, operation_mode: str) -> None: ...

    async def async_set_time_program(
        self, room_key: str, enabled: bool, *, verify_non_empty: bool = True
    ) -> None: ...


def _make_step_result(
    step: SelfTestStepKey,
    target_airflow: int,
    supply_measured: int | None,
    extract_measured: int | None,
    settle_seconds: float,
    verdict: SelfTestStepVerdict,
    detail: str | None = None,
) -> SelfTestStepResult:
    """Build a step result with derived deviations and normalized settle time."""

    return SelfTestStepResult(
        step=step,
        target_airflow=target_airflow,
        supply_measured=supply_measured,
        extract_measured=extract_measured,
        supply_deviation=(
            supply_measured - target_airflow if supply_measured is not None else None
        ),
        extract_deviation=(
            extract_measured - target_airflow if extract_measured is not None else None
        ),
        settle_seconds=round(max(0.0, settle_seconds), 1),
        verdict=verdict,
        detail=detail,
    )


def _classify_measurement(
    supply: int | None,
    extract: int | None,
    target: int,
) -> tuple[SelfTestStepVerdict, str | None]:
    """Judge measured supply and extract airflow against the target tolerance."""

    if supply is None or extract is None:
        return ("fail", "missing_measurement")
    max_deviation = max(abs(supply - target), abs(extract - target))
    if max_deviation <= SELF_TEST_PASS_TOLERANCE_M3H:
        return ("pass", None)
    if max_deviation <= SELF_TEST_WARN_TOLERANCE_M3H:
        return ("warn", "tolerance_warning")
    return ("fail", "tolerance_exceeded")


def _unit_verdict(
    steps: Sequence[SelfTestStepResult],
    *,
    abort_reason: SelfTestAbortReason | None,
    restored: bool,
) -> SelfTestUnitVerdict:
    """Aggregate step verdicts, abort status, and restore outcome into one verdict."""

    if abort_reason is not None and abort_reason != "write_failed":
        return "aborted"
    if abort_reason == "write_failed" or not restored or any(s.verdict == "fail" for s in steps):
        return "fail"
    if any(s.verdict == "warn" for s in steps):
        return "warn"
    return "pass"


def _compact_utc_timestamp(timestamp: str) -> str:
    """Format an ISO-8601 timestamp concisely as ``YYYY-MM-DDTHH:MMZ``."""

    parsed = parse_iso_utc(timestamp, require_tz=False)
    return parsed.strftime("%Y-%m-%dT%H:%MZ") if parsed is not None else timestamp


def _serialize_step(step: SelfTestStepResult) -> dict[str, Any]:
    return {
        "step": step.step,
        "target_airflow": step.target_airflow,
        "supply_measured": step.supply_measured,
        "extract_measured": step.extract_measured,
        "supply_deviation": step.supply_deviation,
        "extract_deviation": step.extract_deviation,
        "settle_seconds": step.settle_seconds,
        "verdict": step.verdict,
        "detail": step.detail,
    }


def _serialize_unit(
    unit: SelfTestUnitReport,
    *,
    redact_error: Callable[[str | None], str | None],
    display_name: str | None = None,
) -> dict[str, Any]:
    data: dict[str, Any] = {
        "room_key": unit.room_key,
        "slave": unit.slave,
        "profile": unit.profile,
        "verdict": unit.verdict,
        "started_at": unit.started_at,
        "finished_at": unit.finished_at,
        "restored": unit.restored,
        "restore_error": redact_error(unit.restore_error),
        "skip_reason": unit.skip_reason,
        "abort_reason": unit.abort_reason,
        "steps": [_serialize_step(step) for step in unit.steps],
    }
    if display_name is not None:
        data["name"] = display_name
    return data


def _format_step_summary(step: SelfTestStepResult) -> str:
    supply = str(step.supply_measured) if step.supply_measured is not None else "?"
    extract = str(step.extract_measured) if step.extract_measured is not None else "?"
    return f"{step.target_airflow}->{supply}/{extract}"


class SelfTestRunner:
    """Coordinate sequential per-unit airflow self-tests with guaranteed restore."""

    def __init__(
        self,
        coordinator: SelfTestCoordinator,
        *,
        on_update: Callable[[], None] | None = None,
        initial_settle_seconds: float = SELF_TEST_INITIAL_SETTLE_SECONDS,
        poll_interval_seconds: float = SELF_TEST_POLL_INTERVAL_SECONDS,
        step_timeout_seconds: float = SELF_TEST_STEP_TIMEOUT_SECONDS,
        restore_timeout_seconds: float = SELF_TEST_RESTORE_TIMEOUT_SECONDS,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
        monotonic: Callable[[], float] = time.monotonic,
        utcnow: Callable[[], datetime] = dt_util.utcnow,
    ) -> None:
        self._coordinator = coordinator
        self._on_update = on_update
        self._initial_settle_seconds = initial_settle_seconds
        self._poll_interval_seconds = poll_interval_seconds
        self._step_timeout_seconds = step_timeout_seconds
        self._restore_timeout_seconds = restore_timeout_seconds
        self._sleep = sleep
        self._monotonic = monotonic
        self._utcnow = utcnow

        self._snapshot = SelfTestSnapshot()
        self._running = False
        self._cancel_event = asyncio.Event()
        self._task: asyncio.Task[Any] | None = None

    @property
    def is_running(self) -> bool:
        """Return whether a self-test run is currently active."""

        return self._running

    def snapshot(self) -> SelfTestSnapshot:
        """Return the latest immutable self-test snapshot."""

        return self._snapshot

    def _iso_now(self) -> str:
        return self._utcnow().isoformat()

    def _elapsed(self, started: float) -> float:
        return max(0.0, self._monotonic() - started)

    def _notify_update(self) -> None:
        if self._on_update is not None:
            self._on_update()

    def _resolve_target_rooms(self, room_keys: Sequence[str] | None) -> tuple[RoomConfig, ...]:
        if room_keys is None:
            targets = tuple(sorted(self._coordinator.rooms, key=lambda room: room.slave))
        else:
            seen: set[str] = set()
            resolved: list[RoomConfig] = []
            for key in room_keys:
                if key in seen:
                    continue
                seen.add(key)
                room = self._coordinator.room_config(key)
                if room is None:
                    raise ServiceValidationError(
                        translation_domain=DOMAIN,
                        translation_key="invalid_unit_device",
                        translation_placeholders={"device": key},
                    )
                resolved.append(room)
            targets = tuple(resolved)

        if not targets:
            raise ServiceValidationError(
                translation_domain=DOMAIN,
                translation_key="no_valid_units",
            )
        return targets

    def _prepare_run(self, room_keys: Sequence[str] | None) -> tuple[RoomConfig, ...]:
        """Validate targets and atomically claim the single-run slot."""

        target_rooms = self._resolve_target_rooms(room_keys)
        if self._running:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="self_test_already_running",
            )
        from .coordinator.gateway_management import (
            GatewayMaintenanceState,
            is_soft_reboot_in_progress,
        )

        claim = getattr(self._coordinator, "claim_maintenance_state", None)
        if callable(claim):
            claim(GatewayMaintenanceState.SELF_TEST)
        else:
            pairing = getattr(self._coordinator, "pairing", None)
            if pairing is not None and (
                getattr(pairing, "is_running", False) is True
                or getattr(getattr(pairing, "snapshot", None), "status", None)
                == "awaiting_completion"
            ):
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="pairing_already_running",
                )
            if is_soft_reboot_in_progress(self._coordinator):
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="gateway_communication_failed",
                )
        self._running = True
        self._cancel_event = asyncio.Event()
        self._snapshot = SelfTestSnapshot(
            status="running",
            started_at=self._iso_now(),
            finished_at=None,
            target_room_keys=tuple(room.key for room in target_rooms),
            current_room_key=None,
            current_step=None,
            completed_units=0,
            total_units=len(target_rooms),
            units=(),
        )
        self._notify_update()
        return target_rooms

    def _finish_snapshot(
        self, status: SelfTestRunStatus, reports: Sequence[SelfTestUnitReport]
    ) -> SelfTestSnapshot:
        from .coordinator.gateway_management import GatewayMaintenanceState

        self._snapshot = replace(
            self._snapshot,
            status=status,
            finished_at=self._iso_now(),
            current_room_key=None,
            current_step=None,
            completed_units=len(reports),
            units=tuple(reports),
        )
        self._running = False
        release = getattr(self._coordinator, "release_maintenance_state", None)
        if callable(release):
            release(GatewayMaintenanceState.SELF_TEST)
        self._notify_update()
        return self._snapshot

    async def async_run(self, room_keys: Sequence[str] | None = None) -> SelfTestSnapshot:
        """Run the self-test sequentially across the selected units."""

        target_rooms = self._prepare_run(room_keys)
        current_task = asyncio.current_task()
        self._task = current_task
        try:
            return await self._async_execute_run(target_rooms)
        finally:
            if self._task is current_task:
                self._task = None

    def start_background(
        self,
        hass: HomeAssistant,
        entry: MeltemIntegrationConfigEntry,
        room_keys: Sequence[str] | None = None,
    ) -> tuple[str, ...]:
        """Validate and launch the self-test in a Home Assistant background task."""

        target_rooms = self._prepare_run(room_keys)
        coro = self._async_run_background(target_rooms)
        try:
            self._task = entry.async_create_background_task(
                hass,
                coro,
                "meltem_self_test",
            )
        except Exception:
            coro.close()
            self._finish_snapshot("failed", ())
            raise
        return tuple(room.key for room in target_rooms)

    async def _async_run_background(self, target_rooms: tuple[RoomConfig, ...]) -> None:
        try:
            await self._async_execute_run(target_rooms)
        except asyncio.CancelledError:
            raise
        except Exception:
            # Background tasks must not leak unhandled exceptions to Home Assistant.
            _LOGGER.exception("Unexpected error during Meltem self-test")
        finally:
            if self._task is asyncio.current_task():
                self._task = None

    def cancel(self) -> bool:
        """Request cooperative cancellation of an active self-test run."""

        if not self._running:
            return False
        self._cancel_event.set()
        return True

    async def async_shutdown(self) -> None:
        """Request cancellation and wait briefly for an active task to restore."""

        self._cancel_event.set()
        task = self._task
        if task is None or task.done() or task is asyncio.current_task():
            if task is not asyncio.current_task():
                self._task = None
            return
        timeout = max(0.0, self._restore_timeout_seconds + 2.0)
        _done, pending = await asyncio.wait({task}, timeout=timeout)
        if pending:
            task.cancel()
            with contextlib.suppress(asyncio.CancelledError, Exception):
                await task

    async def _async_execute_run(self, target_rooms: tuple[RoomConfig, ...]) -> SelfTestSnapshot:
        reports: list[SelfTestUnitReport] = []
        try:
            for room in target_rooms:
                if self._cancel_event.is_set():
                    break
                report = await self._async_run_unit(room)
                reports.append(report)
                self._snapshot = replace(
                    self._snapshot,
                    current_room_key=room.key,
                    current_step=None,
                    completed_units=len(reports),
                    units=tuple(reports),
                )
                self._notify_update()
        except asyncio.CancelledError:
            self._finish_snapshot("cancelled", reports)
            raise
        except Exception:
            self._finish_snapshot("failed", reports)
            raise

        final_status: SelfTestRunStatus = (
            "cancelled" if self._cancel_event.is_set() else "completed"
        )
        return self._finish_snapshot(final_status, reports)

    async def _wait_or_cancel(self, seconds: float) -> bool:
        """Wait up to ``seconds`` unless cooperative cancellation wakes us early."""

        if self._cancel_event.is_set():
            return True
        if seconds <= 0:
            return False

        async def _await_sleep() -> None:
            await self._sleep(seconds)

        sleep_task = asyncio.create_task(_await_sleep())
        cancel_task = asyncio.create_task(self._cancel_event.wait())
        try:
            done, pending = await asyncio.wait(
                (sleep_task, cancel_task),
                return_when=asyncio.FIRST_COMPLETED,
            )
            for task in pending:
                task.cancel()
            await asyncio.gather(*pending, return_exceptions=True)
            if sleep_task in done:
                sleep_task.result()
        except BaseException:
            sleep_task.cancel()
            cancel_task.cancel()
            await asyncio.gather(sleep_task, cancel_task, return_exceptions=True)
            raise
        return self._cancel_event.is_set()

    def _capture_saved_state(self, room: RoomConfig, state: RoomState) -> _SavedUnitState:
        flow_control_fresh = self._coordinator.read_group_fresh(room.key, "flow_control")
        preset_mode = (
            state.preset_mode
            if flow_control_fresh and state.preset_mode in _RESTORABLE_PRESET_MODES
            else None
        )
        raw_mode = state.operation_mode if flow_control_fresh else None
        if raw_mode in _RESTORABLE_AUTOMATED_MODES and raw_mode not in operation_mode_options(room):
            operation_mode = None
        else:
            operation_mode = raw_mode
        effective_supply, effective_extract = self._coordinator.effective_levels(room.key)
        supply_level = effective_supply if effective_supply is not None else state.supply_air_flow
        extract_level = (
            effective_extract if effective_extract is not None else state.extract_air_flow
        )
        if (
            supply_level is not None
            and extract_level is not None
            and operation_mode != OPERATION_MODE_UNBALANCED
            and levels_balanced(supply_level, extract_level)
        ):
            balanced = round((supply_level + extract_level) / 2)
            supply_level = balanced
            extract_level = balanced
        scheduler_state = (
            state.mode_status_raw[6]
            if state.mode_status_raw is not None and len(state.mode_status_raw) >= 7
            else None
        )
        return _SavedUnitState(
            preset_mode=preset_mode,
            operation_mode=operation_mode,
            supply_level=supply_level,
            extract_level=extract_level,
            time_program_active=bool(
                flow_control_fresh and state.time_program_active is True and scheduler_state != 2
            ),
        )

    def _refresh_succeeded(
        self,
        room: RoomConfig,
        previous_state: RoomState | None,
        refreshed: RoomState,
    ) -> bool:
        """Return whether a self-test refresh produced fresh flow and status reads."""

        client = getattr(self._coordinator, "client", None)
        read_quarantined = getattr(client, "read_quarantined", None) if client is not None else None
        if callable(read_quarantined) and read_quarantined(room.slave) is True:
            return False
        if not refreshed.group_read_health:
            return True
        if previous_state is not None and refreshed is previous_state:
            return False
        for group_key in ("flow", "status"):
            health = refreshed.read_health_for(group_key)
            if health.last_attempt is None and client is None:
                continue
            if (
                health.consecutive_failures > 0
                or health.last_error is not None
                or health.last_successful_read is None
                or health.last_successful_read != health.last_attempt
                or not self._coordinator.read_group_fresh(room.key, group_key)
            ):
                return False
        return True

    async def _async_refresh_fresh_state(
        self,
        room: RoomConfig,
        *,
        raise_on_stale: bool,
    ) -> RoomState | None:
        """Refresh ``room`` and refuse stale cached values when the live read failed."""

        previous_state = self._coordinator.safe_data.get(room.key)
        refreshed = await self._coordinator.async_refresh_room_for_self_test(room.key)
        if refreshed is None:
            return None
        if not self._refresh_succeeded(room, previous_state, refreshed):
            if raise_on_stale:
                raise MeltemModbusError(
                    f"Self-test refresh for room {room.key} failed to produce fresh readings"
                )
            return None
        return refreshed

    async def _async_preflight(self, room: RoomConfig) -> _SavedUnitState | SelfTestSkipReason:
        """Run a live read and ensure the unit is safe and restorable before writing."""

        try:
            state = await self._async_refresh_fresh_state(room, raise_on_stale=False)
        except HomeAssistantError, MeltemModbusError:
            return "unit_unavailable"

        if state is None or not self._coordinator.room_available(room.key):
            return "unit_unavailable"
        if state.frost_protection_active is True:
            return "frost_protection_active"
        if state.error_status is True or state.device_fault is True:
            return "unit_fault_active"
        if state.intensive_active is True or state.external_override_active is True:
            return "intensive_active"

        saved = self._capture_saved_state(room, state)
        if not saved.is_restorable:
            return "state_unknown"
        return saved

    async def _async_run_unit(self, room: RoomConfig) -> SelfTestUnitReport:
        unit_started_at = self._iso_now()
        self._snapshot = replace(
            self._snapshot,
            current_room_key=room.key,
            current_step=None,
        )
        self._notify_update()

        preflight = await self._async_preflight(room)
        if not isinstance(preflight, _SavedUnitState):
            return SelfTestUnitReport(
                room_key=room.key,
                slave=room.slave,
                profile=room.profile,
                verdict="skipped",
                started_at=unit_started_at,
                finished_at=self._iso_now(),
                steps=(),
                restored=True,
                skip_reason=preflight,
            )
        saved = preflight

        steps: list[SelfTestStepResult] = []
        wrote_any = False
        abort_reason: SelfTestAbortReason | None = None
        restored = True
        restore_error: str | None = None

        try:
            for step_key, target in SELF_TEST_STEPS:
                if self._cancel_event.is_set():
                    abort_reason = "cancelled"
                    break
                self._snapshot = replace(
                    self._snapshot,
                    current_room_key=room.key,
                    current_step=step_key,
                )
                self._notify_update()
                wrote_any = True
                step_result, step_abort = await self._async_run_step(room, step_key, target)
                steps.append(step_result)
                if step_abort is not None:
                    abort_reason = step_abort
                    break
        finally:
            if wrote_any:
                restored, restore_error = await self._async_restore_unit(
                    room,
                    saved,
                    frost_aborted=abort_reason == "frost_protection_active",
                )

        return SelfTestUnitReport(
            room_key=room.key,
            slave=room.slave,
            profile=room.profile,
            verdict=_unit_verdict(steps, abort_reason=abort_reason, restored=restored),
            started_at=unit_started_at,
            finished_at=self._iso_now(),
            steps=tuple(steps),
            restored=restored,
            restore_error=restore_error,
            abort_reason=abort_reason,
        )

    async def _async_run_step(
        self,
        room: RoomConfig,
        step_key: SelfTestStepKey,
        target: int,
    ) -> tuple[SelfTestStepResult, SelfTestAbortReason | None]:
        step_start = self._monotonic()
        try:
            await self._coordinator.async_set_airflow(room.key, target, target)
        except HomeAssistantError, MeltemModbusError:
            return (
                _make_step_result(
                    step_key,
                    target,
                    None,
                    None,
                    self._elapsed(step_start),
                    "fail",
                    "write_failed",
                ),
                "write_failed",
            )

        if await self._wait_or_cancel(self._initial_settle_seconds):
            return (
                _make_step_result(
                    step_key,
                    target,
                    None,
                    None,
                    self._elapsed(step_start),
                    "aborted",
                    "cancelled",
                ),
                "cancelled",
            )

        return await self._async_poll_step(room, step_key, target, step_start)

    async def _async_fetch_step_sample(
        self,
        room: RoomConfig,
        step_key: SelfTestStepKey,
        target: int,
        step_start: float,
    ) -> RoomState | tuple[SelfTestStepResult, SelfTestAbortReason]:
        """Poll fresh room state for one self-test tick or return an abort outcome."""

        try:
            refreshed = await self._async_refresh_fresh_state(room, raise_on_stale=True)
        except HomeAssistantError, MeltemModbusError:
            return (
                _make_step_result(
                    step_key,
                    target,
                    None,
                    None,
                    self._elapsed(step_start),
                    "aborted",
                    "read_failed",
                ),
                "read_failed",
            )

        if refreshed is None or not self._coordinator.room_available(room.key):
            return (
                _make_step_result(
                    step_key,
                    target,
                    None,
                    None,
                    self._elapsed(step_start),
                    "aborted",
                    "unit_unavailable",
                ),
                "unit_unavailable",
            )

        supply = refreshed.supply_air_flow
        extract = refreshed.extract_air_flow

        if refreshed.frost_protection_active is True:
            return (
                _make_step_result(
                    step_key,
                    target,
                    supply,
                    extract,
                    self._elapsed(step_start),
                    "aborted",
                    "frost_protection_active",
                ),
                "frost_protection_active",
            )

        if refreshed.error_status is True or refreshed.device_fault is True:
            return (
                _make_step_result(
                    step_key,
                    target,
                    supply,
                    extract,
                    self._elapsed(step_start),
                    "aborted",
                    "unit_fault_active",
                ),
                "unit_fault_active",
            )

        return refreshed

    async def _async_retry_step_write(
        self,
        room: RoomConfig,
        step_key: SelfTestStepKey,
        target: int,
        supply: int | None,
        extract: int | None,
        elapsed: float,
        step_start: float,
    ) -> tuple[SelfTestStepResult, SelfTestAbortReason] | None:
        """Resend the airflow command once mid-step to recover from a lost RF frame."""

        _LOGGER.debug(
            "Meltem self-test step %s (%d m³/h) on %s still at %s/%s after %.1fs; resending target",
            step_key,
            target,
            room.key,
            supply,
            extract,
            elapsed,
        )
        try:
            await self._coordinator.async_set_airflow(room.key, target, target)
        except HomeAssistantError, MeltemModbusError:
            return (
                _make_step_result(
                    step_key,
                    target,
                    supply,
                    extract,
                    self._elapsed(step_start),
                    "fail",
                    "write_failed",
                ),
                "write_failed",
            )
        return None

    async def _async_poll_step(
        self,
        room: RoomConfig,
        step_key: SelfTestStepKey,
        target: int,
        step_start: float,
    ) -> tuple[SelfTestStepResult, SelfTestAbortReason | None]:
        write_retried = False
        while True:
            sample = await self._async_fetch_step_sample(room, step_key, target, step_start)
            if not isinstance(sample, RoomState):
                return sample

            supply = sample.supply_air_flow
            extract = sample.extract_air_flow
            verdict, detail = _classify_measurement(supply, extract, target)
            if verdict == "pass":
                return (
                    _make_step_result(
                        step_key,
                        target,
                        supply,
                        extract,
                        self._elapsed(step_start),
                        "pass",
                        None,
                    ),
                    None,
                )

            elapsed = self._elapsed(step_start)
            remaining = self._step_timeout_seconds - elapsed
            if remaining <= 0:
                return (
                    _make_step_result(
                        step_key,
                        target,
                        supply,
                        extract,
                        elapsed,
                        verdict,
                        detail,
                    ),
                    None,
                )

            if (
                not write_retried
                and verdict == "fail"
                and elapsed >= self._step_timeout_seconds / 2
            ):
                # Recover from a single lost 868 MHz RF command frame without
                # masking genuine motor/damper failures.
                write_retried = True
                retry_failure = await self._async_retry_step_write(
                    room, step_key, target, supply, extract, elapsed, step_start
                )
                if retry_failure is not None:
                    return retry_failure

            if await self._wait_or_cancel(min(self._poll_interval_seconds, remaining)):
                return (
                    _make_step_result(
                        step_key,
                        target,
                        supply,
                        extract,
                        self._elapsed(step_start),
                        "aborted",
                        "cancelled",
                    ),
                    "cancelled",
                )

    async def _async_restore_unit(
        self,
        room: RoomConfig,
        saved: _SavedUnitState,
        *,
        frost_aborted: bool = False,
    ) -> tuple[bool, str | None]:
        """Restore the unit's captured pre-test state unless polling has stopped."""

        if self._coordinator.polling_stopped:
            return (False, "polling_stopped")

        restore_task: asyncio.Task[tuple[bool, str | None]] = asyncio.create_task(
            self._async_run_bounded_restore(room, saved, frost_aborted=frost_aborted)
        )
        cancelled = False
        while not restore_task.done():
            try:
                await asyncio.wait({restore_task})
            except asyncio.CancelledError:
                cancelled = True
        if cancelled:
            if not restore_task.cancelled():
                restore_task.exception()
            raise asyncio.CancelledError
        return restore_task.result()

    async def _async_run_bounded_restore(
        self,
        room: RoomConfig,
        saved: _SavedUnitState,
        *,
        frost_aborted: bool = False,
    ) -> tuple[bool, str | None]:
        timeout = max(0.0, self._restore_timeout_seconds)
        try:
            async with asyncio.timeout(timeout):
                await self._async_apply_saved_state(room, saved, frost_aborted=frost_aborted)
        except (HomeAssistantError, MeltemModbusError, TimeoutError) as err:
            error_message = str(err) or type(err).__name__
            _LOGGER.warning(
                "Failed to restore room %s after self-test: %s", room.key, error_message
            )
            return (False, error_message)
        return (True, None)

    async def _async_apply_saved_state(
        self,
        room: RoomConfig,
        saved: _SavedUnitState,
        *,
        frost_aborted: bool = False,
    ) -> None:
        if saved.preset_mode is not None and saved.preset_mode in _RESTORABLE_PRESET_MODES:
            await self._coordinator.async_set_preset_mode(room.key, saved.preset_mode)
        elif (
            saved.operation_mode is not None
            and saved.operation_mode in _RESTORABLE_AUTOMATED_MODES
            and saved.operation_mode in operation_mode_options(room)
        ):
            await self._coordinator.async_set_operation_mode(room.key, saved.operation_mode)
        elif saved.operation_mode == OPERATION_MODE_OFF:
            await self._coordinator.async_set_operation_mode(room.key, OPERATION_MODE_OFF)
        elif saved.supply_level is not None and saved.extract_level is not None:
            supply = saved.supply_level
            extract = saved.extract_level
            if frost_aborted and supply != extract:
                balanced = round((supply + extract) / 2)
                supply = balanced
                extract = balanced
            await self._coordinator.async_set_airflow(room.key, supply, extract)
        if saved.time_program_active:
            await self._coordinator.async_set_time_program(room.key, True, verify_non_empty=False)

    def _serialize_snapshot(
        self,
        snapshot: SelfTestSnapshot,
        *,
        redact_error: Callable[[str | None], str | None],
        include_display_names: bool,
    ) -> dict[str, Any]:
        serialized_units: list[dict[str, Any]] = []
        for unit in snapshot.units:
            display_name: str | None = None
            if include_display_names:
                room = self._coordinator.room_config(unit.room_key)
                display_name = (
                    self._coordinator.unit_display_name(room) if room is not None else unit.room_key
                )
            serialized_units.append(
                _serialize_unit(unit, redact_error=redact_error, display_name=display_name)
            )
        return {
            "status": snapshot.status,
            "started_at": snapshot.started_at,
            "finished_at": snapshot.finished_at,
            "target_room_keys": list(snapshot.target_room_keys),
            "current_room_key": snapshot.current_room_key,
            "current_step": snapshot.current_step,
            "completed_units": snapshot.completed_units,
            "total_units": snapshot.total_units,
            "units": serialized_units,
        }

    def diagnostics(
        self, *, redact_error: Callable[[str | None], str | None]
    ) -> dict[str, Any] | None:
        """Return a JSON-safe diagnostics payload, or ``None`` while idle with no results."""

        snapshot = self._snapshot
        if snapshot.status == "idle" and not snapshot.units:
            return None
        return self._serialize_snapshot(
            snapshot,
            redact_error=redact_error,
            include_display_names=False,
        )

    def serialize_for_service(
        self,
        snapshot: SelfTestSnapshot,
        *,
        redact_error: Callable[[str | None], str | None],
    ) -> dict[str, Any]:
        """Return a JSON-safe dict for the ``run_self_test`` service response."""

        return self._serialize_snapshot(
            snapshot,
            redact_error=redact_error,
            include_display_names=True,
        )

    def summary_lines(self, unit_labels: Mapping[str, str]) -> list[str]:
        """Return compact anonymized Markdown summary lines for issue reporting."""

        snapshot = self._snapshot
        if snapshot.status == "idle" and not snapshot.units:
            return []

        timestamp = snapshot.finished_at or snapshot.started_at
        if timestamp is not None:
            header = f"Self-test ({snapshot.status}, {_compact_utc_timestamp(timestamp)}):"
        else:
            header = f"Self-test ({snapshot.status}):"

        lines = [header]
        for unit in snapshot.units:
            raw_label = unit_labels.get(unit.room_key, unit.room_key)
            slave_suffix = f"(#{unit.slave})"
            label = raw_label if slave_suffix in raw_label else f"{raw_label} {slave_suffix}"
            if unit.verdict == "skipped":
                reason = unit.skip_reason or "unknown"
                lines.append(f"- {label}: SKIPPED ({reason})")
                continue
            parts = [_format_step_summary(step) for step in unit.steps]
            if unit.abort_reason is not None:
                parts.append(unit.abort_reason)
            parts.append("restored" if unit.restored else "restore_failed")
            lines.append(f"- {label}: {unit.verdict.upper()} ({', '.join(parts)})")
        return lines
