"""Outcome of each write, judged by the next readback of its register group."""

from __future__ import annotations

import time
from collections.abc import Callable, Iterable, Mapping
from dataclasses import replace
from datetime import datetime
from types import MappingProxyType
from typing import Final

from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util

from .coercion import is_finite_number, is_strict_int
from .const import (
    CONTROL_LEVEL_RANGES,
    DEVICE_SETTING_WRITE_PREFIX,
    DOMAIN,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_INTENSIVE,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WRITE_HEALTH_RETENTION_SECONDS,
    WRITE_KEY_TIME_PROGRAM,
)
from .device_settings import DEVICE_SETTING_RANGE_PAIRS, device_setting_write_key
from .levels import levels_reached, target_levels
from .modbus_helpers import normalize_control_setting
from .models import (
    EMPTY_READ_HEALTH,
    DeviceSettingValue,
    ReadHealth,
    RoomConfig,
    RoomState,
    WriteConfirmation,
    WriteStatus,
    WriteValue,
)
from .read_health import group_fresh

__all__ = [
    "BASE_MODE_WRITES",
    "CONTROL_SETTING_WRITE_PREFIX",
    "EXTERNAL_INPUT_WRITE_PREFIX",
    "WriteConfirmations",
    "confirmation_status",
    "is_recent",
    "is_stale_pre_write_readback",
    "readback_value",
    "write_group",
]

CONTROL_SETTING_WRITE_PREFIX: Final = "control_setting:"
EXTERNAL_INPUT_WRITE_PREFIX: Final = "external_input:"

BASE_MODE_WRITES: Final[frozenset[str]] = frozenset(
    {"airflow_levels", "operation_mode", "preset_mode"}
)
_FLOW_CONTROL_WRITES: Final[frozenset[str]] = BASE_MODE_WRITES | {
    "intensive",
    WRITE_KEY_TIME_PROGRAM,
}
# Outcomes a later readback can no longer change.
_FINAL_STATUSES: Final[frozenset[WriteStatus]] = frozenset(
    {WriteStatus.FAILED, WriteStatus.CONFIRMED, WriteStatus.SUPERSEDED}
)
# Outcomes a later exact readback can still turn into a confirmation; an
# unverifiable write is judged once the intensive override has ended.
_CONFIRMABLE_STATUSES: Final[frozenset[WriteStatus]] = frozenset(
    {
        WriteStatus.PENDING,
        WriteStatus.UNCONFIRMED,
        WriteStatus.MISMATCH,
        WriteStatus.UNVERIFIABLE,
    }
)
# Outcomes that flag data health while they are recent.
_UNHEALTHY_STATUSES: Final[frozenset[WriteStatus]] = frozenset(
    {WriteStatus.UNCONFIRMED, WriteStatus.MISMATCH, WriteStatus.FAILED}
)
_EMPTY_CONFIRMATIONS: Final[Mapping[str, WriteConfirmation]] = MappingProxyType({})
# Cap tracked superseded in-flight targets per (room, write_key) during rapid bursts.
_MAX_STALE_GRACE_VALUES: Final = 6


def _collect_stale_grace_values(
    write_key: str,
    expected_value: WriteValue,
    candidates: Iterable[WriteValue | None],
) -> tuple[WriteValue, ...]:
    """Deduplicate non-matching prior targets kept within the mismatch grace window."""

    collected: list[WriteValue] = []
    for candidate in candidates:
        if candidate is None or _values_match(write_key, expected_value, candidate):
            continue
        if any(_values_match(write_key, existing, candidate) for existing in collected):
            continue
        collected.append(candidate)
    if len(collected) > _MAX_STALE_GRACE_VALUES:
        return tuple(collected[-_MAX_STALE_GRACE_VALUES:])
    return tuple(collected)


def write_group(write_key: str) -> str:
    """Return the read group whose readback confirms a write."""

    if write_key.startswith(CONTROL_SETTING_WRITE_PREFIX):
        return "control_settings"
    if write_key in _FLOW_CONTROL_WRITES:
        return "flow_control"
    raise ValueError(f"Unknown write confirmation key: {write_key}")


def _age_seconds(
    confirmation: WriteConfirmation,
    *,
    now: datetime | None = None,
    now_monotonic: float | None = None,
) -> float:
    """Return the write age, preferring the monotonic clock when available."""

    if confirmation.started_monotonic is not None:
        current = time.monotonic() if now_monotonic is None else now_monotonic
        return current - confirmation.started_monotonic
    current_wall = dt_util.utcnow() if now is None else now
    return (current_wall - confirmation.started_at).total_seconds()


def confirmation_status(
    confirmation: WriteConfirmation,
    *,
    now: datetime | None = None,
    now_monotonic: float | None = None,
) -> WriteStatus:
    """Return the status, treating a write that stays pending too long as unconfirmed."""

    if (
        confirmation.status == WriteStatus.PENDING
        and _age_seconds(confirmation, now=now, now_monotonic=now_monotonic)
        > WRITE_CONFIRMATION_TIMEOUT_SECONDS
    ):
        return WriteStatus.UNCONFIRMED
    return confirmation.status


class WriteConfirmations:
    """The last outcome per unit and write key."""

    def __init__(self, on_issue: Callable[[str, str, WriteStatus], None] | None = None) -> None:
        self.by_room: dict[str, dict[str, WriteConfirmation]] = {}
        self._balanced_flow_converged: set[str] = set()
        self._stale_grace_values: dict[tuple[str, str], tuple[WriteValue, ...]] = {}
        self._on_issue = on_issue

    def stale_grace_values(self, room_key: str, write_key: str) -> tuple[WriteValue, ...]:
        """Return prior in-flight target values tolerated during the mismatch grace window."""

        return self._stale_grace_values.get((room_key, write_key), ())

    def record_pending(
        self,
        room_key: str,
        write_key: str,
        expected_value: WriteValue,
        *,
        baseline: ReadHealth = EMPTY_READ_HEALTH,
        pre_write_value: WriteValue | None = None,
        mismatch_grace_seconds: float = 0.0,
        stale_grace_values: Iterable[WriteValue] = (),
    ) -> None:
        """Record a write the transport accepted, awaiting its readback.

        ``baseline`` is the confirming group's health when the write was sent;
        only a read after the write changes it. When replacing an in-flight
        write for the same key within a grace window, earlier in-flight targets
        are preserved so a delayed RF readback of a superseded value does not
        trigger a false-positive mismatch.
        """

        if write_key == "airflow_levels":
            self._balanced_flow_converged.discard(room_key)
        grace_key = (room_key, write_key)
        if mismatch_grace_seconds > 0:
            previous = self.get(room_key, write_key)
            prior_grace = self._stale_grace_values.get(grace_key, ())
            candidates: list[WriteValue | None] = [pre_write_value]
            if previous is not None and previous.status not in _FINAL_STATUSES:
                candidates.append(previous.pre_write_value)
                candidates.extend(prior_grace)
                candidates.append(previous.expected_value)
            candidates.extend(stale_grace_values)
            collected = _collect_stale_grace_values(write_key, expected_value, candidates)
            if collected:
                self._stale_grace_values[grace_key] = collected
            else:
                self._stale_grace_values.pop(grace_key, None)
        else:
            self._stale_grace_values.pop(grace_key, None)
        self.by_room.setdefault(room_key, {})[write_key] = WriteConfirmation(
            expected_value=expected_value,
            started_at=dt_util.utcnow(),
            baseline=baseline,
            started_monotonic=time.monotonic(),
            pre_write_value=pre_write_value,
            mismatch_grace_seconds=mismatch_grace_seconds,
        )

    def supersede(
        self,
        room_key: str,
        write_key: str,
        *,
        extra_keys: Iterable[str] = (),
    ) -> tuple[str, ...]:
        """Finish earlier writes replaced by an accepted command."""

        replaceable = (
            BASE_MODE_WRITES if write_key in BASE_MODE_WRITES else frozenset[str]()
        ) | frozenset(extra_keys)
        if not replaceable:
            return ()
        confirmations = self.by_room.get(room_key)
        if not confirmations:
            return ()
        superseded: list[str] = []
        for previous_key, confirmation in confirmations.items():
            if (
                previous_key != write_key
                and previous_key in replaceable
                and confirmation.status not in _FINAL_STATUSES
            ):
                confirmations[previous_key] = replace(confirmation, status=WriteStatus.SUPERSEDED)
                self._stale_grace_values.pop((room_key, previous_key), None)
                superseded.append(previous_key)
        return tuple(superseded)

    def unconfirmed_control_setting(self, room_key: str, setting_key: str) -> int | None:
        """Return an accepted setting whose value has not been read back yet."""

        confirmation = self.get(room_key, f"{CONTROL_SETTING_WRITE_PREFIX}{setting_key}")
        if (
            confirmation is not None
            and confirmation.status in (WriteStatus.PENDING, WriteStatus.UNCONFIRMED)
            and is_strict_int(confirmation.expected_value)
        ):
            return confirmation.expected_value
        return None

    def unconfirmed_device_setting(self, room_key: str, setting_key: str) -> int | float | None:
        """Return an accepted numeric device setting awaiting readback, supporting floats."""

        confirmation = self.get(room_key, device_setting_write_key(setting_key))
        if (
            confirmation is not None
            and confirmation.status in (WriteStatus.PENDING, WriteStatus.UNCONFIRMED)
            and is_finite_number(confirmation.expected_value)
        ):
            return confirmation.expected_value
        return None

    def check_device_setting_range(
        self,
        room: RoomConfig,
        setting_key: str,
        value: float,
        *,
        sibling_value: float | None,
        unit_name: str | None = None,
    ) -> None:
        """Refuse inverted numeric device-setting pairs (e.g. temperature min > max)."""

        for min_key, max_key in DEVICE_SETTING_RANGE_PAIRS:
            if setting_key == min_key:
                minimum: float | None = value
                pending_max = self.unconfirmed_device_setting(room.key, max_key)
                maximum: float | None = (
                    float(pending_max) if pending_max is not None else sibling_value
                )
            elif setting_key == max_key:
                pending_min = self.unconfirmed_device_setting(room.key, min_key)
                minimum = float(pending_min) if pending_min is not None else sibling_value
                maximum = value
            else:
                continue
            if minimum is not None and maximum is not None and minimum > maximum:
                raise ServiceValidationError(
                    f"Minimum temperature ({minimum:g} °C) for {unit_name or room.name} "
                    f"must not exceed maximum temperature ({maximum:g} °C)"
                )
            return

    def check_control_level_range(
        self,
        room: RoomConfig,
        state: RoomState,
        setting_key: str,
        value: int,
        *,
        unit_name: str | None = None,
    ) -> None:
        """Refuse a minimum level above the maximum level of the same sensor control."""

        for min_key, max_key in CONTROL_LEVEL_RANGES:
            if setting_key == min_key:
                minimum: int | None = normalize_control_setting(min_key, value)
                maximum: int | None = self.unconfirmed_control_setting(room.key, max_key)
                if maximum is None:
                    maximum = getattr(state, max_key)
            elif setting_key == max_key:
                minimum = self.unconfirmed_control_setting(room.key, min_key)
                if minimum is None:
                    minimum = getattr(state, min_key)
                maximum = normalize_control_setting(max_key, value)
            else:
                continue
            if minimum is not None and maximum is not None and minimum > maximum:
                raise ServiceValidationError(
                    translation_domain=DOMAIN,
                    translation_key="control_level_range",
                    translation_placeholders={
                        "unit": unit_name or room.name,
                        "minimum": str(minimum),
                        "maximum": str(maximum),
                    },
                )
            return

    def prepare_balanced_target_readback(
        self, room_key: str, state: RoomState, previous_state: RoomState
    ) -> tuple[RoomState, bool]:
        """Return the state and whether register 41121 must be read to confirm a write."""

        if (
            not group_fresh(state, "flow_control")
            or state.intensive_active
            or state.external_override_active
        ):
            return state, False
        if state.operation_mode != OPERATION_MODE_MANUAL:
            self._balanced_flow_converged.discard(room_key)
            return state, False

        if not self.needs_confirmation(room_key, "airflow_levels"):
            readback = previous_state.balanced_target_readback
            if (
                readback is not None
                and state.operation_mode == previous_state.operation_mode
                and state.preset_mode is None
                and state.target_level == previous_state.target_level
            ):
                flow_fresh = group_fresh(state, "flow")
                if flow_fresh and _flow_reached_readback(state, previous_state, readback):
                    self._balanced_flow_converged.add(room_key)
                awaiting_convergence = (
                    room_key not in self._balanced_flow_converged
                    and self._has_recent_write(room_key, "airflow_levels")
                )
                if (
                    awaiting_convergence
                    or not flow_fresh
                    or not _balanced_readback_superseded_by_flow(state, readback)
                ):
                    return replace(state, balanced_target_readback=readback), False
            self._balanced_flow_converged.discard(room_key)
            return state, False

        if state.preset_mode is not None:
            return state, False
        return state, True

    def _has_recent_write(self, room_key: str, write_key: str) -> bool:
        confirmation = self.get(room_key, write_key)
        return confirmation is not None and is_recent(confirmation)

    def _store_outcome(
        self,
        room_key: str,
        write_key: str,
        confirmation: WriteConfirmation,
        *,
        issue_status: WriteStatus | None = None,
    ) -> None:
        if confirmation.status in _FINAL_STATUSES:
            self._stale_grace_values.pop((room_key, write_key), None)
        if issue_status is not None and not confirmation.issue_counted:
            self.by_room[room_key][write_key] = replace(confirmation, issue_counted=True)
            if self._on_issue is not None:
                self._on_issue(room_key, write_key, issue_status)
            return
        self.by_room[room_key][write_key] = confirmation

    def set_status(
        self,
        room_key: str,
        write_key: str,
        status: WriteStatus,
        *,
        error: str | None = None,
        actual_value: WriteValue | None = None,
    ) -> bool:
        """Update one outcome without changing its expected value; return whether it existed."""

        previous = self.get(room_key, write_key)
        if previous is None:
            return False
        updated = replace(previous, status=status, actual_value=actual_value, last_error=error)
        self._store_outcome(
            room_key,
            write_key,
            updated,
            issue_status=status if status in _UNHEALTHY_STATUSES else None,
        )
        return True

    def mark_unconfirmed(self, room_key: str, write_key: str, error: str) -> bool:
        """Mark a still pending write unconfirmed; return whether it changed."""

        confirmation = self.get(room_key, write_key)
        if confirmation is None or confirmation.status != WriteStatus.PENDING:
            return False
        return self.set_status(room_key, write_key, WriteStatus.UNCONFIRMED, error=error)

    def confirm_external_input(self, room_key: str, setting_key: str, actual: int) -> bool:
        """Judge an external-input write by an on-demand readback; return whether it changed."""

        write_key = f"{EXTERNAL_INPUT_WRITE_PREFIX}{setting_key}"
        confirmation = self.get(room_key, write_key)
        if confirmation is None or confirmation.status in _FINAL_STATUSES:
            return False
        status = (
            WriteStatus.CONFIRMED if confirmation.expected_value == actual else WriteStatus.MISMATCH
        )
        if confirmation.status == status and confirmation.actual_value == actual:
            return False
        return self.set_status(room_key, write_key, status, actual_value=actual)

    def confirm_device_setting(
        self, room_key: str, setting_key: str, actual: DeviceSettingValue
    ) -> bool:
        """Judge a device-setting write by its readback value; return whether it changed."""

        write_key = device_setting_write_key(setting_key)
        confirmation = self.get(room_key, write_key)
        if confirmation is None or confirmation.status in _FINAL_STATUSES:
            return False
        if isinstance(confirmation.expected_value, bool) or isinstance(actual, bool):
            matches = confirmation.expected_value is actual
        else:
            matches = confirmation.expected_value == actual
        status = WriteStatus.CONFIRMED if matches else WriteStatus.MISMATCH
        if confirmation.status == status and confirmation.actual_value == actual:
            return False
        return self.set_status(room_key, write_key, status, actual_value=actual)

    def confirm(self, states: Mapping[str, RoomState]) -> bool:
        """Judge pending writes by the latest readbacks; return whether any changed."""

        changed = False
        now = dt_util.utcnow()
        now_monotonic = time.monotonic()
        for room_key, confirmations in self.by_room.items():
            state = states.get(room_key)
            if state is None:
                continue
            for write_key, confirmation in tuple(confirmations.items()):
                extra_grace = self.stale_grace_values(room_key, write_key)
                if (
                    extra_grace
                    and confirmation.mismatch_grace_seconds > 0
                    and _age_seconds(confirmation, now=now, now_monotonic=now_monotonic)
                    >= confirmation.mismatch_grace_seconds
                ):
                    self._stale_grace_values.pop((room_key, write_key), None)
                    extra_grace = ()
                checked = _checked_confirmation(
                    state,
                    write_key,
                    confirmation,
                    now=now,
                    now_monotonic=now_monotonic,
                    extra_grace_values=extra_grace,
                )
                if checked is not None:
                    issue_status = (
                        checked.status
                        if checked.status in _UNHEALTHY_STATUSES
                        and is_recent(confirmation, now=now, now_monotonic=now_monotonic)
                        else None
                    )
                    self._store_outcome(room_key, write_key, checked, issue_status=issue_status)
                    changed = True
                    continue
                if (
                    confirmation.status == WriteStatus.PENDING
                    and not confirmation.issue_counted
                    and _age_seconds(confirmation, now=now, now_monotonic=now_monotonic)
                    > WRITE_CONFIRMATION_TIMEOUT_SECONDS
                ):
                    self._store_outcome(
                        room_key, write_key, confirmation, issue_status=WriteStatus.UNCONFIRMED
                    )
                    changed = True
        return changed

    def for_room(self, room_key: str) -> Mapping[str, WriteConfirmation]:
        """Return a read-only view of all typed write outcomes recorded for one unit."""

        confirmations = self.by_room.get(room_key)
        return MappingProxyType(confirmations) if confirmations else _EMPTY_CONFIRMATIONS

    def get(self, room_key: str, write_key: str) -> WriteConfirmation | None:
        """Return one typed write outcome for ``room_key`` and ``write_key``, if present."""

        confirmations = self.by_room.get(room_key)
        return None if confirmations is None else confirmations.get(write_key)

    def has_any(self, room_key: str) -> bool:
        return bool(self.by_room.get(room_key))

    def needs_confirmation(self, room_key: str, write_key: str) -> bool:
        """Return whether a recent write can still be confirmed by a later readback.

        The window ends with the data-health retention, so an extra readback
        never outlives the outcome it could still clear.
        """

        confirmation = self.get(room_key, write_key)
        return (
            confirmation is not None
            and confirmation.status in _CONFIRMABLE_STATUSES
            and is_recent(confirmation)
        )

    def unhealthy(self, room_key: str) -> bool:
        """Return whether a recent write failed, mismatched, or stayed unconfirmed."""

        confirmations = self.by_room.get(room_key)
        if not confirmations:
            return False
        now = dt_util.utcnow()
        now_monotonic = time.monotonic()
        return any(
            confirmation_status(confirmation, now=now, now_monotonic=now_monotonic)
            in _UNHEALTHY_STATUSES
            and is_recent(confirmation, now=now, now_monotonic=now_monotonic)
            for confirmation in confirmations.values()
        )

    def attributes(
        self,
        room_key: str,
        *,
        redact_error: Callable[[str | None], str | None] | None = None,
    ) -> dict[str, dict[str, object]]:
        """Return the outcomes of one unit as plain state attributes."""

        confirmations = self.by_room.get(room_key)
        if not confirmations:
            return {}
        now = dt_util.utcnow()
        now_monotonic = time.monotonic()
        return {
            write_key: {
                "status": str(
                    confirmation_status(confirmation, now=now, now_monotonic=now_monotonic)
                ),
                "expected_value": confirmation.expected_value,
                "actual_value": confirmation.actual_value,
                "started_at": confirmation.started_at.isoformat(),
                "last_error": (
                    confirmation.last_error
                    if redact_error is None
                    else redact_error(confirmation.last_error)
                ),
            }
            for write_key, confirmation in confirmations.items()
        }


def is_recent(
    confirmation: WriteConfirmation,
    *,
    now: datetime | None = None,
    now_monotonic: float | None = None,
) -> bool:
    """Return whether ``confirmation`` is still within the write-health retention window."""

    return (
        _age_seconds(confirmation, now=now, now_monotonic=now_monotonic)
        <= WRITE_HEALTH_RETENTION_SECONDS
    )


def _hidden_by_intensive(write_key: str, expected_value: WriteValue) -> bool:
    """Return whether a write leaves a running intensive override in place (HW-1).

    Power-off writes (``(0, 0)`` / ``off``) and quick-mode writes clear the
    intensive shadow registers in the same commit, so a readback that still
    reports intensive is a mismatch rather than an unverifiable write.
    """

    if write_key == "airflow_levels":
        return expected_value != (0, 0)
    if write_key == "operation_mode":
        return expected_value != OPERATION_MODE_OFF
    return False


def _flow_reached_readback(state: RoomState, previous_state: RoomState, readback: int) -> bool:
    expected = (readback, readback)
    return levels_reached(
        (state.supply_air_flow, state.extract_air_flow), expected
    ) or levels_reached((previous_state.supply_air_flow, previous_state.extract_air_flow), expected)


def _balanced_readback_superseded_by_flow(state: RoomState, readback: int) -> bool:
    """Return whether measured airflow shows the target returned to the coarse step."""

    if state.target_level is None:
        return False
    current_flow = (state.supply_air_flow, state.extract_air_flow)
    return not levels_reached(current_flow, (readback, readback)) and levels_reached(
        current_flow, (state.target_level, state.target_level)
    )


def _is_transient_airflow_split_readback(
    state: RoomState,
    expected: WriteValue,
    pre_write: WriteValue | None,
    actual: WriteValue,
) -> bool:
    """Return whether ``actual`` reflects a half-updated 41100/41121/41122 RF transition."""

    if not (isinstance(expected, tuple) and isinstance(actual, tuple)):
        return False
    # 41121 (supply write register) can update in gateway RAM before 41100 flips
    # from manual to unbalanced over 868 MHz RF, transiently decoding (supply, supply).
    if (
        state.operation_mode == OPERATION_MODE_MANUAL
        and expected[0] != expected[1]
        and levels_reached(actual, (expected[0], expected[0]))
    ):
        return True
    if not isinstance(pre_write, tuple):
        return False
    return levels_reached(actual, (expected[0], pre_write[1])) or levels_reached(
        actual, (pre_write[0], expected[1])
    )


def is_stale_pre_write_readback(
    state: RoomState | None,
    write_key: str,
    confirmation: WriteConfirmation,
    *,
    now: datetime | None = None,
    now_monotonic: float | None = None,
    extra_grace_values: Iterable[WriteValue] = (),
) -> bool:
    """Return whether ``state`` still shows a pre-write, superseded, or split-register value."""

    if (
        state is None
        or confirmation.status != WriteStatus.PENDING
        or confirmation.mismatch_grace_seconds <= 0
    ):
        return False
    if (
        _age_seconds(confirmation, now=now, now_monotonic=now_monotonic)
        >= confirmation.mismatch_grace_seconds
    ):
        return False
    actual = readback_value(state, write_key)
    if actual is None or _values_match(write_key, confirmation.expected_value, actual):
        return False
    candidates: tuple[WriteValue, ...] = tuple(
        value for value in (confirmation.pre_write_value, *extra_grace_values) if value is not None
    )
    if any(_values_match(write_key, candidate, actual) for candidate in candidates):
        return True
    if write_key != "airflow_levels":
        return False
    if _is_transient_airflow_split_readback(
        state, confirmation.expected_value, confirmation.pre_write_value, actual
    ):
        return True
    return any(
        _is_transient_airflow_split_readback(state, confirmation.expected_value, candidate, actual)
        for candidate in extra_grace_values
    )


def _checked_confirmation(
    state: RoomState,
    write_key: str,
    confirmation: WriteConfirmation,
    *,
    now: datetime | None = None,
    now_monotonic: float | None = None,
    extra_grace_values: Iterable[WriteValue] = (),
) -> WriteConfirmation | None:
    """Return the new outcome of one write after a readback, or ``None`` if unchanged."""

    if confirmation.status in _FINAL_STATUSES or write_key.startswith(
        (EXTERNAL_INPUT_WRITE_PREFIX, DEVICE_SETTING_WRITE_PREFIX)
    ):
        return None
    read_health = state.read_health_for(write_group(write_key))
    # Unchanged health means no read happened since the write.
    if read_health.last_attempt is None or read_health == confirmation.baseline:
        return None
    if read_health.last_error is not None:
        if confirmation.status != WriteStatus.PENDING:
            return None
        return replace(
            confirmation, status=WriteStatus.UNCONFIRMED, last_error=read_health.last_error
        )

    if (
        state.intensive_active and _hidden_by_intensive(write_key, confirmation.expected_value)
    ) or (state.external_override_active and write_key in BASE_MODE_WRITES):
        # An active override hides the base mode; a readback after it ends judges the write.
        if confirmation.status == WriteStatus.UNVERIFIABLE:
            return None
        return replace(
            confirmation, status=WriteStatus.UNVERIFIABLE, actual_value=None, last_error=None
        )

    actual = readback_value(state, write_key)
    if actual is None:
        return None
    matches = _values_match(write_key, confirmation.expected_value, actual)
    if not matches and is_stale_pre_write_readback(
        state,
        write_key,
        confirmation,
        now=now,
        now_monotonic=now_monotonic,
        extra_grace_values=extra_grace_values,
    ):
        return None
    status = WriteStatus.CONFIRMED if matches else WriteStatus.MISMATCH
    if confirmation.status == status and confirmation.actual_value == actual:
        return None
    return replace(confirmation, status=status, actual_value=actual, last_error=None)


def readback_value(state: RoomState, write_key: str) -> WriteValue | None:
    if write_key in BASE_MODE_WRITES and state.intensive_active:
        # While intensive is active, 41100..41102 report the override rather
        # than the preserved base mode, preset, or targets.
        return PRESET_MODE_INTENSIVE
    if write_key == "airflow_levels":
        if state.operation_mode == OPERATION_MODE_OFF:
            return 0, 0
        if state.operation_mode == OPERATION_MODE_MANUAL:
            if state.preset_mode is not None:
                return None
            readback = state.balanced_target_readback
            return (readback, readback) if readback is not None else None
        if state.operation_mode != OPERATION_MODE_UNBALANCED:
            return None
        supply, extract = target_levels(state, airflow_is_fresh=False)
        if supply is None or extract is None:
            return None
        return supply, extract
    if write_key == "operation_mode":
        return state.operation_mode
    if write_key == "preset_mode":
        if state.preset_mode is not None:
            return state.preset_mode
        return PRESET_MODE_INACTIVE if state.operation_mode is not None else None
    if write_key == "intensive":
        return state.intensive_active
    if write_key == WRITE_KEY_TIME_PROGRAM:
        return state.time_program_active
    if write_key.startswith(CONTROL_SETTING_WRITE_PREFIX):
        value: int | None = getattr(state, write_key.removeprefix(CONTROL_SETTING_WRITE_PREFIX))
        return value
    raise ValueError(f"Unknown write confirmation key: {write_key}")


def _values_match(write_key: str, expected: WriteValue, actual: WriteValue) -> bool:
    if write_key == "airflow_levels" and isinstance(expected, tuple) and isinstance(actual, tuple):
        return levels_reached(actual, expected)
    return actual == expected
