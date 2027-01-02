"""Tests for write confirmation outcomes."""

from __future__ import annotations

from dataclasses import replace
from datetime import datetime, timedelta
from types import MappingProxyType
from unittest.mock import patch

import pytest
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    DOMAIN,
    OPERATION_MODE_HUMIDITY_CONTROL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    PRESET_MODE_INACTIVE,
    PRESET_MODE_INTENSIVE,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WRITE_HEALTH_RETENTION_SECONDS,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
    WriteConfirmation,
    WriteStatus,
)
from custom_components.meltem_ventilation.write_confirmation import (
    CONTROL_SETTING_WRITE_PREFIX,
    EXTERNAL_INPUT_WRITE_PREFIX,
    WriteConfirmations,
    _checked_confirmation,
    confirmation_status,
    is_recent,
    write_group,
)
from custom_components.meltem_ventilation.write_confirmation import (
    readback_value as _readback_value,
)

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc", slave=2)
_HUMIDITY_START_WRITE = f"{CONTROL_SETTING_WRITE_PREFIX}humidity_starting_point"


def _fresh_health(at: datetime) -> ReadHealth:
    return ReadHealth(last_attempt=at, last_successful_read=at)


def _with_fresh_groups(state: RoomState, *groups: str, at: datetime) -> RoomState:
    health = _fresh_health(at)
    return state.with_read_health_updates(dict.fromkeys(groups, health))


def _require_outcome(
    confirmations: WriteConfirmations, room_key: str, write_key: str
) -> WriteConfirmation:
    outcome = confirmations.get(room_key, write_key)
    assert outcome is not None
    return outcome


def _age_confirmation(
    confirmations: WriteConfirmations,
    room_key: str,
    write_key: str,
    seconds: float,
    *,
    wall_clock: bool = True,
) -> None:
    confirmation = _require_outcome(confirmations, room_key, write_key)
    confirmations.by_room[room_key][write_key] = replace(
        confirmation,
        started_at=(
            confirmation.started_at - timedelta(seconds=seconds)
            if wall_clock
            else confirmation.started_at
        ),
        started_monotonic=(
            confirmation.started_monotonic - seconds
            if confirmation.started_monotonic is not None
            else None
        ),
    )


@pytest.mark.parametrize(
    ("write_key", "expected_group"),
    [
        ("airflow_levels", "flow_control"),
        ("operation_mode", "flow_control"),
        ("preset_mode", "flow_control"),
        ("intensive", "flow_control"),
        (_HUMIDITY_START_WRITE, "control_settings"),
    ],
)
def test_write_group_maps_known_write_keys(write_key: str, expected_group: str) -> None:
    assert write_group(write_key) == expected_group


@pytest.mark.parametrize(
    "write_key",
    ["unknown", f"{EXTERNAL_INPUT_WRITE_PREFIX}external_input_level"],
)
def test_write_group_rejects_unknown_write_key(write_key: str) -> None:
    with pytest.raises(ValueError, match="Unknown write confirmation key"):
        write_group(write_key)


def test_set_status_and_mark_unconfirmed_ignore_missing_or_non_pending() -> None:
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))

    assert confirmations.set_status("unit_1", "preset_mode", WriteStatus.CONFIRMED) is False
    assert confirmations.mark_unconfirmed("unit_1", "preset_mode", "no readback") is False

    confirmations.record_pending("unit_1", "preset_mode", "high")
    assert confirmations.mark_unconfirmed("unit_1", "preset_mode", "first error") is True
    assert confirmations.mark_unconfirmed("unit_1", "preset_mode", "second error") is False
    outcome = _require_outcome(confirmations, "unit_1", "preset_mode")
    assert outcome.status == "unconfirmed"
    assert outcome.last_error == "first error"
    assert issues == [("unit_1", "preset_mode", "unconfirmed")]


def test_problematic_write_command_is_counted_once_across_status_changes() -> None:
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))

    assert confirmations.mark_unconfirmed("unit_1", "airflow_levels", "no readback") is True
    assert confirmations.set_status("unit_1", "airflow_levels", WriteStatus.MISMATCH) is True

    outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert outcome.status == "mismatch"
    assert outcome.last_error is None
    assert outcome.issue_counted is True
    assert issues == [("unit_1", "airflow_levels", "unconfirmed")]


def test_timed_out_pending_write_is_counted_once_before_readback() -> None:
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    confirmations.record_pending("unit_1", _HUMIDITY_START_WRITE, 70)
    _age_confirmation(
        confirmations, "unit_1", _HUMIDITY_START_WRITE, WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1
    )

    assert confirmations.confirm({"unit_1": RoomState()}) is True
    assert confirmations.confirm({"unit_1": RoomState()}) is False
    timed_out = _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE)
    assert timed_out.status == "pending"
    assert confirmation_status(timed_out) == "unconfirmed"
    assert timed_out.issue_counted is True
    assert issues == [("unit_1", _HUMIDITY_START_WRITE, "unconfirmed")]

    read_at = dt_util.utcnow() + timedelta(seconds=1)
    mismatched_state = _with_fresh_groups(
        RoomState(humidity_starting_point=60), "control_settings", at=read_at
    )
    assert confirmations.confirm({"unit_1": mismatched_state}) is True
    mismatched = _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE)
    assert mismatched.status == "mismatch"
    assert mismatched.actual_value == 60
    assert issues == [("unit_1", _HUMIDITY_START_WRITE, "unconfirmed")]


def test_late_mismatch_is_not_misclassified_as_unconfirmed() -> None:
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    confirmations.record_pending("unit_1", _HUMIDITY_START_WRITE, 70)
    _age_confirmation(
        confirmations, "unit_1", _HUMIDITY_START_WRITE, WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1
    )
    state = _with_fresh_groups(
        RoomState(humidity_starting_point=60), "control_settings", at=dt_util.utcnow()
    )

    assert confirmations.confirm({"unit_1": state}) is True

    outcome = _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE)
    assert outcome.status == "mismatch"
    assert outcome.actual_value == 60
    assert outcome.issue_counted is True
    assert issues == [("unit_1", _HUMIDITY_START_WRITE, "mismatch")]


def test_confirm_skips_rooms_without_state_and_unchanged_baseline() -> None:
    now = dt_util.utcnow()
    baseline = _fresh_health(now)
    confirmations = WriteConfirmations()
    confirmations.record_pending("unit_1", "preset_mode", "high", baseline=baseline)

    assert confirmations.confirm({}) is False
    unchanged = RoomState(operation_mode=OPERATION_MODE_MANUAL, preset_mode="low").with_read_health(
        "flow_control", baseline
    )
    assert confirmations.confirm({"unit_1": unchanged}) is False
    assert _require_outcome(confirmations, "unit_1", "preset_mode").status == "pending"


def test_read_error_marks_pending_unconfirmed_and_preserves_existing_unconfirmed() -> None:
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    confirmations.record_pending("unit_1", _HUMIDITY_START_WRITE, 70)
    started_at = _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE).started_at

    first_error = RoomState().with_read_health(
        "control_settings",
        ReadHealth(last_attempt=started_at + timedelta(seconds=1), last_error="read timeout"),
    )
    assert confirmations.confirm({"unit_1": first_error}) is True
    after_first = _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE)
    assert after_first.status == "unconfirmed"
    assert after_first.last_error == "read timeout"
    assert issues == [("unit_1", _HUMIDITY_START_WRITE, "unconfirmed")]

    second_error = RoomState().with_read_health(
        "control_settings",
        ReadHealth(last_attempt=started_at + timedelta(seconds=2), last_error="later read failed"),
    )
    assert confirmations.confirm({"unit_1": second_error}) is False
    after_second = _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE)
    assert after_second.status == "unconfirmed"
    assert after_second.last_error == "read timeout"
    assert issues == [("unit_1", _HUMIDITY_START_WRITE, "unconfirmed")]


def test_airflow_readback_waits_for_a_supported_mode_and_available_targets() -> None:
    started_at = dt_util.utcnow()
    read_at = started_at + timedelta(seconds=1)
    confirmation = WriteConfirmation(expected_value=(60, 60), started_at=started_at)

    no_mode = _with_fresh_groups(RoomState(), "flow_control", at=read_at)
    assert _checked_confirmation(no_mode, "airflow_levels", confirmation) is None

    unbalanced_without_targets = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_UNBALANCED), "flow_control", at=read_at
    )
    assert _checked_confirmation(unbalanced_without_targets, "airflow_levels", confirmation) is None

    unverifiable = replace(confirmation, status=WriteStatus.UNVERIFIABLE)
    during_intensive = _with_fresh_groups(
        RoomState(intensive_active=True), "flow_control", at=read_at
    )
    assert _checked_confirmation(during_intensive, "airflow_levels", unverifiable) is None


@pytest.mark.parametrize("target_level", [40, 60])
def test_app_encoded_balanced_readback_confirms_a_level_write(target_level: int) -> None:
    confirmations = WriteConfirmations()
    confirmations.record_pending("unit_1", "airflow_levels", (target_level, target_level))
    read_at = _require_outcome(confirmations, "unit_1", "airflow_levels").started_at + timedelta(
        seconds=1
    )
    state = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            balanced_target_readback=target_level,
        ),
        "flow_control",
        at=read_at,
    )

    assert confirmations.confirm({"unit_1": state}) is True
    confirmation = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert confirmation.status == "confirmed"
    assert confirmation.actual_value == (target_level, target_level)


def test_unbalanced_airflow_and_intensive_readbacks_confirm_and_mismatch() -> None:
    now = dt_util.utcnow()
    confirmations = WriteConfirmations()

    # Unbalanced airflow confirms within LEVEL_CONFIRM_TOLERANCE (<= 2 m3/h) and mismatches beyond.
    confirmations.record_pending("unit_1", "airflow_levels", (60, 40))
    outside_tolerance = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_UNBALANCED,
            target_level=57,
            extract_target_level=40,
        ),
        "flow_control",
        at=now,
    )
    assert confirmations.confirm({"unit_1": outside_tolerance}) is True
    mismatched = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert mismatched.status == "mismatch"
    assert mismatched.actual_value == (57, 40)

    within_tolerance = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_UNBALANCED,
            target_level=58,
            extract_target_level=42,
        ),
        "flow_control",
        at=now + timedelta(seconds=1),
    )
    assert confirmations.confirm({"unit_1": within_tolerance}) is True
    confirmed = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert confirmed.status == "confirmed"
    assert confirmed.actual_value == (58, 42)

    # Intensive writes confirm on exact bool match and wait while intensive_active is None.
    confirmations.record_pending("unit_1", "intensive", True)
    unknown_intensive = _with_fresh_groups(
        RoomState(intensive_active=None), "flow_control", at=now + timedelta(seconds=2)
    )
    assert confirmations.confirm({"unit_1": unknown_intensive}) is False
    assert _require_outcome(confirmations, "unit_1", "intensive").status == "pending"

    active_intensive = _with_fresh_groups(
        RoomState(intensive_active=True), "flow_control", at=now + timedelta(seconds=3)
    )
    assert confirmations.confirm({"unit_1": active_intensive}) is True
    intensive_outcome = _require_outcome(confirmations, "unit_1", "intensive")
    assert intensive_outcome.status == "confirmed"
    assert intensive_outcome.actual_value is True


def test_readback_rejects_unknown_write_key() -> None:
    with pytest.raises(ValueError, match="Unknown write confirmation key"):
        _readback_value(RoomState(), "unknown")


@pytest.mark.parametrize("status", ["pending", "unconfirmed", "mismatch", "unverifiable"])
def test_open_write_needs_confirmation_until_the_health_retention_ends(
    status: WriteStatus,
) -> None:
    confirmations = WriteConfirmations()
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    confirmations.set_status("unit_1", "airflow_levels", status)

    assert confirmations.needs_confirmation("unit_1", "airflow_levels")

    _age_confirmation(confirmations, "unit_1", "airflow_levels", WRITE_HEALTH_RETENTION_SECONDS + 1)

    assert not confirmations.needs_confirmation("unit_1", "airflow_levels")


@pytest.mark.parametrize("status", ["confirmed", "failed", "superseded"])
def test_final_write_needs_no_confirmation(status: WriteStatus) -> None:
    confirmations = WriteConfirmations()
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    confirmations.set_status("unit_1", "airflow_levels", status)

    assert not confirmations.needs_confirmation("unit_1", "airflow_levels")
    assert not confirmations.needs_confirmation("unit_2", "airflow_levels")


def test_balanced_target_readback_persists_during_lag_and_clears_after_external_reset() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", "airflow_levels", (66, 66))
    confirmations.set_status(
        "unit_1", "airflow_levels", WriteStatus.CONFIRMED, actual_value=(66, 66)
    )

    # Post-write lag: measured flow is still 60/60 while write is recent and has not yet converged.
    lagging_previous = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            target_level=60,
            balanced_target_readback=66,
            supply_air_flow=60,
            extract_air_flow=60,
        ),
        "flow",
        "flow_control",
        at=now,
    )
    lagging_next = replace(lagging_previous, balanced_target_readback=None)
    preserved, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", lagging_next, lagging_previous
    )
    assert not should_read
    assert preserved.balanced_target_readback == 66

    # Once measured flow converged to 66/66, a multi-step ramp (66 -> 63 -> 60) clears 66.
    converged_previous = replace(lagging_previous, supply_air_flow=66, extract_air_flow=66)
    ramping = replace(
        converged_previous,
        balanced_target_readback=None,
        supply_air_flow=63,
        extract_air_flow=63,
    )
    ramping_state, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", ramping, converged_previous
    )
    assert not should_read
    assert ramping_state.balanced_target_readback == 66

    reset_to_60 = replace(
        ramping_state,
        balanced_target_readback=None,
        supply_air_flow=60,
        extract_air_flow=60,
    )
    cleared, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", reset_to_60, ramping_state
    )
    assert not should_read
    assert cleared.balanced_target_readback is None

    # A new airflow write resets convergence tracking and requests register 41121 readback.
    confirmations.record_pending("unit_1", "airflow_levels", (72, 72))
    pending_state, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", reset_to_60, cleared
    )
    assert should_read is True
    assert pending_state.balanced_target_readback is None


def test_balanced_target_readback_skips_unfresh_intensive_and_mode_changes() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", "airflow_levels", (66, 66))

    # Stale or missing flow_control and active intensive skip register 41121 reads.
    stale_fc = RoomState(operation_mode=OPERATION_MODE_MANUAL)
    _, should_read = confirmations.prepare_balanced_target_readback("unit_1", stale_fc, stale_fc)
    assert not should_read

    intensive = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_MANUAL, intensive_active=True),
        "flow_control",
        at=now,
    )
    _, should_read = confirmations.prepare_balanced_target_readback("unit_1", intensive, stale_fc)
    assert not should_read

    # Once confirmed, changing target_level or activating a preset drops the carried readback.
    confirmations.set_status(
        "unit_1", "airflow_levels", WriteStatus.CONFIRMED, actual_value=(66, 66)
    )
    previous = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            target_level=60,
            balanced_target_readback=66,
        ),
        "flow",
        "flow_control",
        at=now,
    )
    changed_target = replace(previous, target_level=80, balanced_target_readback=None)
    dropped_target, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", changed_target, previous
    )
    assert not should_read
    assert dropped_target.balanced_target_readback is None

    entered_preset = replace(previous, preset_mode="high", balanced_target_readback=None)
    dropped_preset, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", entered_preset, previous
    )
    assert not should_read
    assert dropped_preset.balanced_target_readback is None


def test_balanced_readback_persists_when_flow_is_not_fresh_or_target_missing() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    previous = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            target_level=60,
            balanced_target_readback=66,
            supply_air_flow=60,
            extract_air_flow=60,
        ),
        "flow_control",
        at=now,
    )
    # Stale/missing flow read group must preserve the carried readback.
    no_flow_fresh = replace(previous, balanced_target_readback=None)
    preserved, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", no_flow_fresh, previous
    )
    assert not should_read
    assert preserved.balanced_target_readback == 66

    # Missing coarse target_level also prevents false supersession.
    no_target_prev = replace(previous, target_level=None)
    no_target_next = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            target_level=None,
            supply_air_flow=60,
            extract_air_flow=60,
        ),
        "flow",
        "flow_control",
        at=now,
    )
    preserved_no_target, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", no_target_next, no_target_prev
    )
    assert not should_read
    assert preserved_no_target.balanced_target_readback == 66


def test_off_mode_confirms_zero_without_target_read_and_mismatches_nonzero_writes() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    off_state = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_OFF), "flow_control", at=now
    )

    # OFF confirms (0, 0) directly without needing register 41121.
    confirmations.record_pending("unit_1", "airflow_levels", (0, 0))
    prepared, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", off_state, RoomState()
    )
    assert not should_read
    assert confirmations.confirm({"unit_1": prepared}) is True
    off_outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert off_outcome.status == "confirmed"
    assert off_outcome.actual_value == (0, 0)

    # Non-zero write mismatches OFF even if register 41121 still held 60.
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    off_with_stale_set_register = replace(off_state, balanced_target_readback=60)
    _, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", off_with_stale_set_register, RoomState()
    )
    assert not should_read
    assert confirmations.confirm({"unit_1": off_with_stale_set_register}) is True
    stale_outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert stale_outcome.status == "mismatch"
    assert stale_outcome.actual_value == (0, 0)

    # Low non-zero writes (1..2 m3/h) must also mismatch OFF instead of confirming within tolerance.
    for low_target in (1, 2):
        confirmations.record_pending("unit_1", "airflow_levels", (low_target, low_target))
        assert confirmations.confirm({"unit_1": off_state}) is True
        low_outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
        assert low_outcome.status == "mismatch"
        assert low_outcome.actual_value == (0, 0)

    # Turning OFF must mismatch a unit still running at a low non-zero level (1..2 m3/h).
    for low_actual in (1, 2):
        confirmations.record_pending("unit_1", "airflow_levels", (0, 0))
        running_low = _with_fresh_groups(
            RoomState(
                operation_mode=OPERATION_MODE_MANUAL,
                balanced_target_readback=low_actual,
            ),
            "flow_control",
            at=now,
        )
        assert confirmations.confirm({"unit_1": running_low}) is True
        running_outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
        assert running_outcome.status == "mismatch"
        assert running_outcome.actual_value == (low_actual, low_actual)


def test_active_quick_mode_blocks_premature_balanced_target_confirmation() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    quick_mode_state = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode="low",
            balanced_target_readback=60,
        ),
        "flow_control",
        at=now,
    )

    _, should_read = confirmations.prepare_balanced_target_readback(
        "unit_1", quick_mode_state, RoomState()
    )
    assert not should_read
    assert confirmations.confirm({"unit_1": quick_mode_state}) is False
    assert _require_outcome(confirmations, "unit_1", "airflow_levels").status == "pending"


def test_preset_readback_reports_inactive_mismatch_and_recovers_on_confirmation() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", "preset_mode", "high")

    # Unknown operation_mode with no preset waits instead of reporting PRESET_MODE_INACTIVE.
    unknown_mode = _with_fresh_groups(
        RoomState(operation_mode=None, preset_mode=None), "flow_control", at=now
    )
    assert confirmations.confirm({"unit_1": unknown_mode}) is False
    assert _require_outcome(confirmations, "unit_1", "preset_mode").status == "pending"

    manual_state = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_MANUAL, preset_mode=None),
        "flow_control",
        at=now + timedelta(seconds=1),
    )
    assert confirmations.confirm({"unit_1": manual_state}) is True
    confirmation = _require_outcome(confirmations, "unit_1", "preset_mode")
    assert confirmation.status == "mismatch"
    assert confirmation.actual_value == PRESET_MODE_INACTIVE

    preset_state = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_MANUAL, preset_mode="high"),
        "flow_control",
        at=now + timedelta(seconds=2),
    )
    assert confirmations.confirm({"unit_1": preset_state}) is True
    confirmed = _require_outcome(confirmations, "unit_1", "preset_mode")
    assert confirmed.status == "confirmed"
    assert confirmed.actual_value == "high"


def test_confirmation_age_uses_monotonic_clock_and_expired_unverifiable_does_not_count_issue() -> (
    None
):
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", "operation_mode", OPERATION_MODE_HUMIDITY_CONTROL)

    # Forward wall-clock NTP jump does not prematurely time out or expire a recent write.
    with patch(
        "custom_components.meltem_ventilation.write_confirmation.dt_util.utcnow",
        return_value=now + timedelta(hours=1),
    ):
        assert confirmations.needs_confirmation("unit_1", "operation_mode")
        assert confirmations.confirm({"unit_1": RoomState()}) is False
        assert issues == []

    # An unverifiable write whose retention already expired does not count a new issue.
    confirmations.set_status("unit_1", "operation_mode", WriteStatus.UNVERIFIABLE)
    _age_confirmation(
        confirmations,
        "unit_1",
        "operation_mode",
        WRITE_HEALTH_RETENTION_SECONDS + 10,
        wall_clock=False,
    )
    changed_state = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_MANUAL), "flow_control", at=now
    )
    assert confirmations.confirm({"unit_1": changed_state}) is True
    assert _require_outcome(confirmations, "unit_1", "operation_mode").status == "mismatch"
    assert issues == []


@pytest.mark.parametrize(
    ("write_key", "expected_value", "cached_state"),
    [
        ("airflow_levels", (0, 0), RoomState(operation_mode=OPERATION_MODE_OFF)),
        (
            "airflow_levels",
            (0, 0),
            RoomState(operation_mode=OPERATION_MODE_MANUAL, target_level=40),
        ),
        ("operation_mode", OPERATION_MODE_OFF, RoomState(operation_mode=OPERATION_MODE_OFF)),
        ("operation_mode", OPERATION_MODE_OFF, RoomState(operation_mode=OPERATION_MODE_MANUAL)),
        (
            "preset_mode",
            "low",
            RoomState(operation_mode=OPERATION_MODE_MANUAL, preset_mode="low"),
        ),
        (
            "preset_mode",
            "low",
            RoomState(operation_mode=OPERATION_MODE_MANUAL, preset_mode="medium"),
        ),
    ],
)
def test_intensive_clearing_writes_mismatch_while_intensive_stays_active(
    write_key: str,
    expected_value: str | tuple[int, int],
    cached_state: RoomState,
) -> None:
    """Power-off and quick-mode writes clear intensive, so active intensive is a mismatch."""
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", write_key, expected_value)

    still_intensive = _with_fresh_groups(
        replace(cached_state, intensive_active=True), "flow_control", at=now
    )
    assert confirmations.confirm({"unit_1": still_intensive}) is True
    outcome = _require_outcome(confirmations, "unit_1", write_key)
    assert outcome.status == "mismatch"
    assert outcome.actual_value == PRESET_MODE_INTENSIVE
    assert confirmations.unhealthy("unit_1")

    # Repeated intensive readbacks do not churn state.
    assert confirmations.confirm({"unit_1": still_intensive}) is False

    # Once intensive clears and the target state appears, the write confirms.
    settled_at = now + timedelta(seconds=1)
    if write_key == "preset_mode":
        settled = _with_fresh_groups(
            RoomState(
                operation_mode=OPERATION_MODE_MANUAL,
                preset_mode="low",
                intensive_active=False,
            ),
            "flow_control",
            at=settled_at,
        )
    else:
        settled = _with_fresh_groups(
            RoomState(operation_mode=OPERATION_MODE_OFF, intensive_active=False),
            "flow_control",
            at=settled_at,
        )
    assert confirmations.confirm({"unit_1": settled}) is True
    confirmed = _require_outcome(confirmations, "unit_1", write_key)
    assert confirmed.status == "confirmed"
    assert confirmed.actual_value == expected_value
    assert not confirmations.unhealthy("unit_1")


def test_preset_intensive_confirms_and_unverifiable_clears_stale_actual_value() -> None:
    confirmations = WriteConfirmations()
    now = dt_util.utcnow()
    confirmations.record_pending("unit_1", "preset_mode", PRESET_MODE_INTENSIVE)
    intensive_state = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode="low",
            intensive_active=True,
        ),
        "flow_control",
        at=now,
    )
    assert confirmations.confirm({"unit_1": intensive_state}) is True
    preset_outcome = _require_outcome(confirmations, "unit_1", "preset_mode")
    assert preset_outcome.status == "confirmed"
    assert preset_outcome.actual_value == PRESET_MODE_INTENSIVE

    # Previously mismatched non-zero airflow and non-off mode writes entering intensive
    # become unverifiable without keeping their stale pre-intensive actual_value.
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    confirmations.set_status(
        "unit_1", "airflow_levels", WriteStatus.MISMATCH, actual_value=(40, 40)
    )
    confirmations.record_pending("unit_1", "operation_mode", OPERATION_MODE_HUMIDITY_CONTROL)
    confirmations.set_status(
        "unit_1", "operation_mode", WriteStatus.MISMATCH, actual_value=OPERATION_MODE_MANUAL
    )
    assert confirmations.confirm({"unit_1": intensive_state}) is True

    flow_outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
    assert flow_outcome.status == "unverifiable"
    assert flow_outcome.actual_value is None
    mode_outcome = _require_outcome(confirmations, "unit_1", "operation_mode")
    assert mode_outcome.status == "unverifiable"
    assert mode_outcome.actual_value is None

    # Once intensive clears, the hidden operation_mode write is judged normally.
    after_intensive = _with_fresh_groups(
        RoomState(operation_mode=OPERATION_MODE_HUMIDITY_CONTROL, intensive_active=False),
        "flow_control",
        at=now + timedelta(seconds=1),
    )
    assert confirmations.confirm({"unit_1": after_intensive}) is True
    confirmed_mode = _require_outcome(confirmations, "unit_1", "operation_mode")
    assert confirmed_mode.status == "confirmed"
    assert confirmed_mode.actual_value == OPERATION_MODE_HUMIDITY_CONTROL


def test_confirm_external_input_and_empty_room_queries() -> None:
    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    assert confirmations.get("missing", "airflow_levels") is None
    assert confirmations.for_room("missing") == {}
    assert not confirmations.has_any("missing")
    assert not confirmations.unhealthy("missing")
    assert confirmations.attributes("missing") == {}
    assert confirmations.confirm_external_input("unit_1", "external_input_level", 60) is False

    write_key = f"{EXTERNAL_INPUT_WRITE_PREFIX}external_input_level"
    confirmations.record_pending("unit_1", write_key, 60)
    # Regular group confirmation must skip external-input writes instead of calling write_group().
    assert confirmations.confirm({"unit_1": RoomState()}) is False

    assert confirmations.confirm_external_input("unit_1", "external_input_level", 70) is True
    outcome = _require_outcome(confirmations, "unit_1", write_key)
    assert outcome.status == "mismatch"
    assert outcome.actual_value == 70
    assert issues == [("unit_1", write_key, "mismatch")]

    # Idempotent when the same mismatched value arrives again.
    assert confirmations.confirm_external_input("unit_1", "external_input_level", 70) is False
    # Confirms when the expected value arrives and stays final afterwards.
    assert confirmations.confirm_external_input("unit_1", "external_input_level", 60) is True
    assert confirmations.confirm_external_input("unit_1", "external_input_level", 70) is False
    final = _require_outcome(confirmations, "unit_1", write_key)
    assert final.status == "confirmed"
    assert final.actual_value == 60
    assert issues == [("unit_1", write_key, "mismatch")]


def test_supersede_replaces_only_open_matching_writes() -> None:
    confirmations = WriteConfirmations()
    assert confirmations.supersede("unit_1", "airflow_levels") == ()
    assert confirmations.supersede("unit_1", _HUMIDITY_START_WRITE) == ()

    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    confirmations.record_pending("unit_1", "operation_mode", OPERATION_MODE_MANUAL)
    confirmations.record_pending("unit_1", "preset_mode", "high")
    confirmations.set_status("unit_1", "preset_mode", WriteStatus.CONFIRMED, actual_value="high")
    confirmations.record_pending("unit_1", "intensive", True)
    confirmations.record_pending("unit_1", _HUMIDITY_START_WRITE, 70)

    # Non-base-mode write without extra_keys supersedes nothing.
    assert confirmations.supersede("unit_1", _HUMIDITY_START_WRITE) == ()

    # Base-mode write supersedes open sibling base-mode writes, leaving self, final,
    # and unrelated keys intact.
    assert confirmations.supersede("unit_1", "airflow_levels") == ("operation_mode",)
    assert _require_outcome(confirmations, "unit_1", "airflow_levels").status == "pending"
    assert _require_outcome(confirmations, "unit_1", "operation_mode").status == "superseded"
    assert _require_outcome(confirmations, "unit_1", "preset_mode").status == "confirmed"
    assert _require_outcome(confirmations, "unit_1", "intensive").status == "pending"
    assert _require_outcome(confirmations, "unit_1", _HUMIDITY_START_WRITE).status == "pending"

    # extra_keys explicitly supersedes non-base-mode writes such as intensive.
    assert confirmations.supersede("unit_1", "airflow_levels", extra_keys=("intensive",)) == (
        "intensive",
    )
    assert _require_outcome(confirmations, "unit_1", "intensive").status == "superseded"


def test_unconfirmed_control_setting_and_check_control_level_range() -> None:
    confirmations = WriteConfirmations()
    min_key = f"{CONTROL_SETTING_WRITE_PREFIX}humidity_min_level"
    max_key = f"{CONTROL_SETTING_WRITE_PREFIX}humidity_max_level"

    # Non-range settings and unknown opposite bounds pass.
    confirmations.check_control_level_range(_ROOM, RoomState(), "humidity_starting_point", 65)
    confirmations.check_control_level_range(_ROOM, RoomState(), "humidity_min_level", 40)

    # Polled state enforces min <= max after stepped normalization (56 -> 60 > 50, 54 -> 50 == 50).
    polled = RoomState(humidity_min_level=30, humidity_max_level=50)
    confirmations.check_control_level_range(_ROOM, polled, "humidity_min_level", 54)
    with pytest.raises(ServiceValidationError) as err:
        confirmations.check_control_level_range(_ROOM, polled, "humidity_min_level", 56)
    assert err.value.translation_domain == DOMAIN
    assert err.value.translation_key == "control_level_range"
    assert err.value.translation_placeholders == {
        "unit": "Unit 1",
        "minimum": "60",
        "maximum": "50",
    }
    with pytest.raises(ServiceValidationError) as err_polled_min:
        confirmations.check_control_level_range(_ROOM, polled, "humidity_max_level", 20)
    assert err_polled_min.value.translation_placeholders == {
        "unit": "Unit 1",
        "minimum": "30",
        "maximum": "20",
    }

    # Unconfirmed opposite bound overrides polled state for both min and max checks.
    confirmations.record_pending("unit_1", max_key, 40)
    assert confirmations.unconfirmed_control_setting("unit_1", "humidity_max_level") == 40
    with pytest.raises(ServiceValidationError) as err_pending_max:
        confirmations.check_control_level_range(
            _ROOM,
            RoomState(humidity_max_level=80),
            "humidity_min_level",
            50,
            unit_name="Living Room",
        )
    assert err_pending_max.value.translation_placeholders == {
        "unit": "Living Room",
        "minimum": "50",
        "maximum": "40",
    }

    confirmations.record_pending("unit_1", min_key, 60)
    confirmations.mark_unconfirmed("unit_1", min_key, "timeout")
    assert confirmations.unconfirmed_control_setting("unit_1", "humidity_min_level") == 60
    with pytest.raises(ServiceValidationError) as err_pending_min:
        confirmations.check_control_level_range(
            _ROOM, RoomState(humidity_min_level=20), "humidity_max_level", 50
        )
    assert err_pending_min.value.translation_placeholders == {
        "unit": "Unit 1",
        "minimum": "60",
        "maximum": "50",
    }

    # Confirmed, mismatched, or boolean values are ignored by unconfirmed_control_setting.
    confirmations.set_status("unit_1", max_key, WriteStatus.CONFIRMED, actual_value=40)
    assert confirmations.unconfirmed_control_setting("unit_1", "humidity_max_level") is None
    confirmations.record_pending("unit_1", min_key, True)
    assert confirmations.unconfirmed_control_setting("unit_1", "humidity_min_level") is None


def test_room_views_unhealthy_and_attributes_handle_timeout_retention_and_redaction() -> None:
    confirmations = WriteConfirmations()
    confirmations.record_pending("unit_1", "airflow_levels", (60, 60))
    confirmations.record_pending("unit_1", "preset_mode", "high")
    confirmations.set_status(
        "unit_1",
        "preset_mode",
        WriteStatus.FAILED,
        error="failed on /dev/ttyACM0",
        actual_value=None,
    )

    assert confirmations.has_any("unit_1")
    room_view = confirmations.for_room("unit_1")
    assert isinstance(room_view, MappingProxyType)
    assert set(room_view) == {"airflow_levels", "preset_mode"}
    assert confirmations.unhealthy("unit_1")

    # Attributes expose live timeout-derived status and support error redaction.
    _age_confirmation(
        confirmations, "unit_1", "airflow_levels", WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1
    )
    flow_outcome = _require_outcome(confirmations, "unit_1", "airflow_levels")
    preset_outcome = _require_outcome(confirmations, "unit_1", "preset_mode")

    raw_attrs = confirmations.attributes("unit_1")
    assert raw_attrs == {
        "airflow_levels": {
            "status": "unconfirmed",
            "expected_value": (60, 60),
            "actual_value": None,
            "started_at": flow_outcome.started_at.isoformat(),
            "last_error": None,
        },
        "preset_mode": {
            "status": "failed",
            "expected_value": "high",
            "actual_value": None,
            "started_at": preset_outcome.started_at.isoformat(),
            "last_error": "failed on /dev/ttyACM0",
        },
    }

    redacted = confirmations.attributes(
        "unit_1",
        redact_error=lambda msg: None if msg is None else msg.replace("/dev/ttyACM0", "<port>"),
    )
    assert redacted["airflow_levels"]["last_error"] is None
    assert redacted["preset_mode"]["last_error"] == "failed on <port>"

    # Aging all unhealthy writes past retention clears room unhealthy state.
    _age_confirmation(confirmations, "unit_1", "airflow_levels", WRITE_HEALTH_RETENTION_SECONDS + 1)
    _age_confirmation(confirmations, "unit_1", "preset_mode", WRITE_HEALTH_RETENTION_SECONDS + 1)
    assert not confirmations.unhealthy("unit_1")


def test_confirmation_status_and_is_recent_accept_explicit_clocks_and_wall_clock_fallback() -> None:
    started_at = dt_util.utcnow()
    monotonic_pending = WriteConfirmation(
        expected_value=(50, 50),
        started_at=started_at,
        started_monotonic=100.0,
    )
    assert (
        confirmation_status(
            monotonic_pending,
            now=started_at,
            now_monotonic=100.0 + WRITE_CONFIRMATION_TIMEOUT_SECONDS,
        )
        == "pending"
    )
    assert (
        confirmation_status(
            monotonic_pending,
            now=started_at,
            now_monotonic=100.0 + WRITE_CONFIRMATION_TIMEOUT_SECONDS + 0.1,
        )
        == "unconfirmed"
    )
    assert is_recent(
        monotonic_pending,
        now=started_at,
        now_monotonic=100.0 + WRITE_HEALTH_RETENTION_SECONDS,
    )
    assert not is_recent(
        monotonic_pending,
        now=started_at,
        now_monotonic=100.0 + WRITE_HEALTH_RETENTION_SECONDS + 0.1,
    )

    # Without started_monotonic, age falls back to the wall clock.
    wall_only = WriteConfirmation(expected_value=(50, 50), started_at=started_at)
    assert (
        confirmation_status(
            wall_only,
            now=started_at + timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS),
        )
        == "pending"
    )
    assert (
        confirmation_status(
            wall_only,
            now=started_at + timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS, milliseconds=1),
        )
        == "unconfirmed"
    )
    aged_wall_only = WriteConfirmation(
        expected_value=(50, 50),
        started_at=started_at - timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1),
    )
    assert confirmation_status(aged_wall_only) == "unconfirmed"


def test_transient_split_register_airflow_readback_stays_pending_within_grace() -> None:
    """Half-updated 41100/41121/41122 RF readbacks stay pending during grace, then mismatch."""
    from custom_components.meltem_ventilation.write_confirmation import is_stale_pre_write_readback

    started_at = dt_util.utcnow()
    # Balanced 43/43 -> unbalanced 16/43: 41121 updated to 16 while 41100 is still manual.
    conf_unbalanced = WriteConfirmation(
        expected_value=(16, 43),
        started_at=started_at,
        started_monotonic=100.0,
        pre_write_value=(43, 43),
        mismatch_grace_seconds=4.0,
    )
    manual_with_new_supply = RoomState(
        operation_mode=OPERATION_MODE_MANUAL,
        preset_mode=None,
        balanced_target_readback=16,
    )
    assert is_stale_pre_write_readback(
        manual_with_new_supply,
        "airflow_levels",
        conf_unbalanced,
        now_monotonic=100.5,
    )
    # After grace elapses, the same state is no longer suppressed and mismatches honestly.
    assert not is_stale_pre_write_readback(
        manual_with_new_supply,
        "airflow_levels",
        conf_unbalanced,
        now_monotonic=104.1,
    )

    # Transition from preset/sensor mode (pre_write_value=None) to unbalanced 16/43 is also guarded.
    conf_from_sensor = WriteConfirmation(
        expected_value=(16, 43),
        started_at=started_at,
        started_monotonic=100.0,
        pre_write_value=None,
        mismatch_grace_seconds=4.0,
    )
    assert is_stale_pre_write_readback(
        manual_with_new_supply,
        "airflow_levels",
        conf_from_sensor,
        now_monotonic=100.5,
    )
    # Unrelated balanced value (30, 30) with no pre-write tuple is NOT suppressed.
    unrelated_manual = RoomState(
        operation_mode=OPERATION_MODE_MANUAL,
        preset_mode=None,
        balanced_target_readback=30,
    )
    assert not is_stale_pre_write_readback(
        unrelated_manual,
        "airflow_levels",
        conf_from_sensor,
        now_monotonic=100.5,
    )

    # Half-committed unbalanced target pair combining one new + one old value stays pending.
    conf_half = WriteConfirmation(
        expected_value=(16, 60),
        started_at=started_at,
        started_monotonic=100.0,
        pre_write_value=(43, 43),
        mismatch_grace_seconds=4.0,
    )
    half_supply_only = RoomState(
        operation_mode=OPERATION_MODE_UNBALANCED,
        target_level=16,
        extract_target_level=43,
    )
    half_extract_only = RoomState(
        operation_mode=OPERATION_MODE_UNBALANCED,
        target_level=43,
        extract_target_level=60,
    )
    unrelated_unbalanced = RoomState(
        operation_mode=OPERATION_MODE_UNBALANCED,
        target_level=30,
        extract_target_level=30,
    )
    assert is_stale_pre_write_readback(
        half_supply_only, "airflow_levels", conf_half, now_monotonic=100.5
    )
    assert is_stale_pre_write_readback(
        half_extract_only, "airflow_levels", conf_half, now_monotonic=100.5
    )
    assert not is_stale_pre_write_readback(
        unrelated_unbalanced, "airflow_levels", conf_half, now_monotonic=100.5
    )

    # Non-tuple actual readback (e.g. intensive override) returns False safely.
    intensive_state = RoomState(
        operation_mode=OPERATION_MODE_MANUAL,
        intensive_active=True,
    )
    assert not is_stale_pre_write_readback(
        intensive_state, "airflow_levels", conf_half, now_monotonic=100.5
    )


def test_rapid_superseded_targets_stay_in_grace_values_until_confirmed_or_expired() -> None:
    """Intermediate in-flight targets must not cause false-positive mismatch during rapid drags."""

    issues: list[tuple[str, str, WriteStatus]] = []
    confirmations = WriteConfirmations(on_issue=lambda *issue: issues.append(issue))
    now = dt_util.utcnow()

    # Rapid writes 20 -> 30 -> 40 -> 60 before any poll readback arrives.
    confirmations.record_pending(
        "unit_1",
        "airflow_levels",
        (30, 30),
        pre_write_value=(20, 20),
        mismatch_grace_seconds=4.0,
    )
    confirmations.record_pending(
        "unit_1",
        "airflow_levels",
        (40, 40),
        pre_write_value=(20, 20),
        mismatch_grace_seconds=4.0,
    )
    confirmations.record_pending(
        "unit_1",
        "airflow_levels",
        (60, 60),
        pre_write_value=(20, 20),
        mismatch_grace_seconds=4.0,
    )

    assert confirmations.stale_grace_values("unit_1", "airflow_levels") == (
        (20, 20),
        (30, 30),
        (40, 40),
    )

    # Delayed RF readbacks showing intermediate (30, 30) or (40, 40) stay PENDING.
    for intermediate in (30, 40):
        mid_state = _with_fresh_groups(
            RoomState(
                operation_mode=OPERATION_MODE_MANUAL,
                balanced_target_readback=intermediate,
            ),
            "flow_control",
            at=now + timedelta(seconds=1),
        )
        assert confirmations.confirm({"unit_1": mid_state}) is False
        assert _require_outcome(confirmations, "unit_1", "airflow_levels").status == "pending"
        assert issues == []

    # An unrelated value (80, 80) is still flagged immediately as mismatch.
    wrong_state = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            balanced_target_readback=80,
        ),
        "flow_control",
        at=now + timedelta(seconds=2),
    )
    assert confirmations.confirm({"unit_1": wrong_state}) is True
    assert _require_outcome(confirmations, "unit_1", "airflow_levels").status == "mismatch"
    assert issues == [("unit_1", "airflow_levels", "mismatch")]

    # Reaching the expected target confirms and clears stored stale grace values.
    final_state = _with_fresh_groups(
        RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            balanced_target_readback=60,
        ),
        "flow_control",
        at=now + timedelta(seconds=3),
    )
    assert confirmations.confirm({"unit_1": final_state}) is True
    assert _require_outcome(confirmations, "unit_1", "airflow_levels").status == "confirmed"
    assert confirmations.stale_grace_values("unit_1", "airflow_levels") == ()
