"""Boundary tests for read-group freshness and availability."""

from __future__ import annotations

from dataclasses import replace
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

import pytest
from freezegun.api import FrozenDateTimeFactory

from custom_components.meltem_ventilation import read_health
from custom_components.meltem_ventilation.const import (
    AIRFLOW_STALE_AFTER_SECONDS,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    READ_FAILURE_THRESHOLD,
    READ_GROUP_ENTITY_KEYS,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.polling import READ_GROUP_INTERVAL_SECONDS

_NOW = datetime(2026, 10, 29, 10, 0, tzinfo=UTC)
_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_RF_PLAN = RefreshPlan.only(refresh_rf_diagnostics=True)


@pytest.fixture(autouse=True)
def _freeze_now(freezer: FrozenDateTimeFactory) -> None:
    freezer.move_to(_NOW)


def _ok_health(at: datetime = _NOW, *, monotonic: float | None = None) -> ReadHealth:
    return ReadHealth(
        last_attempt=at,
        last_successful_read=at,
        last_success_monotonic=monotonic,
    )


def _outcome(
    *, ok: tuple[str, ...] = (), failed: dict[str, str] | None = None, answered: bool = True
) -> ReadJobOutcome:
    """Describe one job: groups the unit answered, and groups that failed."""

    errors = failed or {}
    recorded = frozenset(ok) | frozenset(errors)
    return ReadJobOutcome(
        attempted_groups=recorded,
        recorded_groups=recorded,
        errors=errors,
        answered=answered,
        unit_success_groups=frozenset(ok),
    )


def test_documented_freshness_limits() -> None:
    """docs/DIAGNOSTICS.md states these numbers; changing one must update the docs."""
    assert AIRFLOW_STALE_AFTER_SECONDS == 30
    assert READ_FAILURE_THRESHOLD == 3


def test_read_group_for_entity_maps_every_group_and_returns_none_for_unknown() -> None:
    for group_key, entity_keys in READ_GROUP_ENTITY_KEYS.items():
        for entity_key in entity_keys:
            assert read_health.read_group_for_entity(entity_key) == group_key
    assert read_health.read_group_for_entity("unknown_entity") is None


@pytest.mark.parametrize(
    ("group", "stale_after"),
    [
        ("flow", AIRFLOW_STALE_AFTER_SECONDS),
        ("status", READ_GROUP_INTERVAL_SECONDS["status"] * 3),
    ],
)
@pytest.mark.parametrize(
    ("offset_us", "stale"), [(-1, False), (0, False), (1, True)], ids=("before", "at", "after")
)
def test_freshness_changes_only_after_the_time_limit(
    group: str, stale_after: int, offset_us: int, stale: bool
) -> None:
    read_at = _NOW - timedelta(seconds=stale_after, microseconds=offset_us)
    state = RoomState().with_read_health(group, _ok_health(read_at))

    assert read_health.group_fresh(state, group) is (not stale)
    assert read_health.group_available(state, group) is (not stale)
    assert read_health.group_stale(state, group) is stale


@pytest.mark.parametrize(
    ("wall_clock_jump", "monotonic_age", "stale"),
    [
        (timedelta(days=2), 0.0, False),
        (-timedelta(days=2), READ_GROUP_INTERVAL_SECONDS["hours"] * 3 + 1, True),
    ],
    ids=("wall-clock-forward", "wall-clock-back"),
)
def test_monotonic_age_decides_across_wall_clock_jumps(
    clock: SimpleNamespace,
    wall_clock_jump: timedelta,
    monotonic_age: float,
    stale: bool,
) -> None:
    """A clock jump, such as the first NTP sync on a host without RTC, does not age values."""

    read_at = _NOW - wall_clock_jump
    state = RoomState().with_read_health(
        "hours", _ok_health(read_at, monotonic=clock.now - monotonic_age)
    )

    assert read_health.group_fresh(state, "hours") is (not stale)
    assert read_health.group_available(state, "hours") is (not stale)
    assert read_health.group_stale(state, "hours") is stale


def test_a_failed_read_keeps_the_monotonic_stamp_of_the_last_success() -> None:
    health = _ok_health(monotonic=12.5).failed(_NOW, "timeout")

    assert health.last_success_monotonic == 12.5


def test_a_group_without_any_successful_read_is_too_old(clock: SimpleNamespace) -> None:
    empty = RoomState()

    assert read_health.read_too_old("flow", ReadHealth()) is True
    assert read_health.read_too_old("flow", ReadHealth(last_success_monotonic=clock.now)) is True
    assert read_health.group_fresh(empty, "flow") is False
    assert read_health.group_available(empty, "flow") is False
    assert read_health.group_stale(empty, "flow") is None


@pytest.mark.parametrize(
    ("group", "stale_after"),
    [
        ("flow", AIRFLOW_STALE_AFTER_SECONDS),
        ("status", READ_GROUP_INTERVAL_SECONDS["status"] * 3),
    ],
)
@pytest.mark.parametrize(
    ("delta", "stale"),
    [(-0.001, False), (0.0, False), (0.001, True)],
    ids=("before-limit", "at-limit", "past-limit"),
)
def test_monotonic_freshness_boundary(
    clock: SimpleNamespace, group: str, stale_after: int, delta: float, stale: bool
) -> None:
    health = _ok_health(monotonic=clock.now - (stale_after + delta))

    assert read_health.read_too_old(group, health) is stale


@pytest.mark.parametrize("group", ["flow", "status"])
@pytest.mark.parametrize("failures", [0, 1, READ_FAILURE_THRESHOLD - 1, READ_FAILURE_THRESHOLD])
def test_failure_threshold_distinguishes_fresh_from_available(group: str, failures: int) -> None:
    read_at = _NOW - timedelta(seconds=1)
    state = RoomState().with_read_health(
        group,
        ReadHealth(
            last_attempt=_NOW if failures else read_at,
            last_successful_read=read_at,
            consecutive_failures=failures,
            last_error="timeout" if failures else None,
        ),
    )

    assert read_health.group_fresh(state, group) is (failures == 0)
    assert read_health.group_available(state, group) is (failures < READ_FAILURE_THRESHOLD)
    assert read_health.group_stale(state, group) is (failures >= READ_FAILURE_THRESHOLD)


def test_aged_read_is_unavailable_and_stale_even_below_failure_threshold() -> None:
    aged_at = _NOW - timedelta(seconds=AIRFLOW_STALE_AFTER_SECONDS, microseconds=1)
    state = RoomState().with_read_health(
        "flow",
        ReadHealth(
            last_attempt=_NOW,
            last_successful_read=aged_at,
            consecutive_failures=1,
            last_error="timeout",
            last_error_timed_out=True,
        ),
    )

    assert read_health.group_fresh(state, "flow") is False
    assert read_health.group_available(state, "flow") is False
    assert read_health.group_stale(state, "flow") is True


@pytest.mark.parametrize(
    ("failures", "stale"),
    [(1, None), (READ_FAILURE_THRESHOLD - 1, None), (READ_FAILURE_THRESHOLD, True)],
)
def test_never_successful_timeouts_have_unknown_freshness_until_failure_threshold(
    failures: int, stale: bool | None
) -> None:
    state = RoomState().with_read_health(
        "flow",
        ReadHealth(
            last_attempt=_NOW,
            consecutive_failures=failures,
            last_error="timeout",
            last_error_timed_out=True,
        ),
    )

    assert read_health.group_fresh(state, "flow") is False
    assert read_health.group_available(state, "flow") is False
    assert read_health.group_stale(state, "flow") is stale


def test_a_refused_group_that_was_never_delivered_is_stale_at_once() -> None:
    """A refusal backs the group off while its entities are already unavailable."""
    state = RoomState().with_read_health(
        "flow_control",
        ReadHealth(last_attempt=_NOW, consecutive_failures=1, last_error="illegal address"),
    )

    assert read_health.group_fresh(state, "flow_control") is False
    assert read_health.group_available(state, "flow_control") is False
    assert read_health.group_stale(state, "flow_control") is True
    assert read_health.any_group_stale(state) is True
    assert read_health.data_health_stale(state, writes_unhealthy=False, has_writes=False) is True

    # A never-delivered attempt without a recorded error stays unknown until failures hit limit.
    no_error = RoomState().with_read_health(
        "flow_control", ReadHealth(last_attempt=_NOW, consecutive_failures=1)
    )
    assert read_health.group_stale(no_error, "flow_control") is None


@pytest.mark.parametrize(
    ("signal_outcome", "expected_link_failure"),
    [("timeout", True), ("refused", False), ("success", None)],
)
def test_job_outcome_only_judges_the_groups_this_job_recorded(
    signal_outcome: str, expected_link_failure: bool | None
) -> None:
    # Only rf_signal was read; the other RF groups were skipped this time.
    outcome = (
        _outcome(ok=("rf_signal",))
        if signal_outcome == "success"
        else _outcome(failed={"rf_signal": signal_outcome}, answered=signal_outcome != "timeout")
    )

    failure = read_health.job_read_failure(_ROOM, outcome, _RF_PLAN)

    assert read_health.job_read_attempted(_ROOM, outcome, _RF_PLAN) is True
    assert read_health.job_read_unanswered(_ROOM, outcome, _RF_PLAN) is (
        signal_outcome == "timeout"
    )
    assert read_health.job_read_received_values(_ROOM, outcome, _RF_PLAN) is False
    assert read_health.job_read_succeeded(_ROOM, outcome, _RF_PLAN) is (signal_outcome == "success")
    if expected_link_failure is None:
        assert failure is None
    else:
        assert failure is not None
        assert isinstance(failure.error, MeltemModbusError)
        assert str(failure.error) == signal_outcome
        assert failure.link_failure is expected_link_failure


@pytest.mark.parametrize(
    "outcome",
    [
        ReadJobOutcome(),
        _outcome(failed={"status": "timeout"}, answered=False),
    ],
    ids=("empty", "unrelated-group-outside-plan"),
)
def test_job_with_no_attempt_is_neither_a_failure_nor_a_success(
    outcome: ReadJobOutcome,
) -> None:
    assert read_health.job_read_attempted(_ROOM, outcome, _RF_PLAN) is False
    assert read_health.job_read_unanswered(_ROOM, outcome, _RF_PLAN) is False
    assert read_health.job_read_failure(_ROOM, outcome, _RF_PLAN) is None
    assert read_health.job_read_received_values(_ROOM, outcome, _RF_PLAN) is False
    assert read_health.job_read_succeeded(_ROOM, outcome, _RF_PLAN) is False


@pytest.mark.parametrize("answer", ["success", "refused"])
def test_a_response_prevents_a_mixed_job_from_counting_as_unanswered(answer: str) -> None:
    outcome = (
        _outcome(ok=("device_fault",), failed={"rf_signal": "timeout"})
        if answer == "success"
        else _outcome(failed={"rf_signal": "timeout", "device_fault": "refused"})
    )

    failure = read_health.job_read_failure(_ROOM, outcome, _RF_PLAN)

    assert read_health.job_read_attempted(_ROOM, outcome, _RF_PLAN) is True
    assert read_health.job_read_unanswered(_ROOM, outcome, _RF_PLAN) is False
    assert read_health.job_read_succeeded(_ROOM, outcome, _RF_PLAN) is (answer == "success")
    if answer == "success":
        assert failure is None
    else:
        assert failure is not None
        assert isinstance(failure.error, MeltemModbusError)
        # Plan order picks rf_signal before device_fault as the representative error.
        assert str(failure.error) == "timeout"
        assert failure.link_failure is False


def test_status_job_outcome_ignores_bridge_local_rf_last_seen_group() -> None:
    plan = RefreshPlan.only(refresh_status=True)
    # A bridge-local rf_last_seen answer cannot mask a unit status failure.
    status_failed = _outcome(ok=("rf_last_seen",), failed={"status": "refused"})
    failure = read_health.job_read_failure(_ROOM, status_failed, plan)
    assert failure is not None
    assert str(failure.error) == "refused"
    assert read_health.job_read_succeeded(_ROOM, status_failed, plan) is False

    # A refused optional rf_last_seen block cannot fail a healthy status job.
    rf_refused = replace(
        _outcome(ok=("status",), failed={"rf_last_seen": "refused"}),
        value_groups=frozenset({"status"}),
    )
    assert read_health.job_read_failure(_ROOM, rf_refused, plan) is None
    assert read_health.job_read_succeeded(_ROOM, rf_refused, plan) is True


def test_rf_last_seen_age_threshold_flags_data_health_and_group_stale() -> None:
    fresh = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
    healthy = RoomState(rf_last_seen_age_seconds=600).with_read_health("rf_last_seen", fresh)
    stale_age = RoomState(rf_last_seen_age_seconds=601).with_read_health("rf_last_seen", fresh)
    stale_no_health = RoomState(rf_last_seen_age_seconds=601)

    assert read_health.rf_last_seen_stale(RoomState()) is False
    assert read_health.rf_last_seen_stale(healthy) is False
    assert read_health.group_stale(healthy, "rf_last_seen") is False
    assert read_health.any_group_stale(healthy) is False
    assert read_health.data_health_stale(healthy, writes_unhealthy=False, has_writes=False) is False

    assert read_health.rf_last_seen_stale(stale_age) is True
    assert read_health.group_stale(stale_age, "rf_last_seen") is True
    assert read_health.any_group_stale(stale_age) is True
    assert read_health.data_health_stale(stale_age, writes_unhealthy=False, has_writes=False) is (
        True
    )
    assert read_health.data_health_attributes(_ROOM, stale_age, {})["rf_last_seen"]["stale"] is True

    assert read_health.any_group_stale(stale_no_health) is True
    assert (
        read_health.data_health_stale(stale_no_health, writes_unhealthy=False, has_writes=False)
        is True
    )
    assert (
        read_health.data_health_attributes(_ROOM, stale_no_health, {})["rf_last_seen"]["stale"]
        is True
    )


def test_values_from_the_airflow_group_decide_an_airflow_job() -> None:
    plan = RefreshPlan.only(refresh_airflow=True)
    flow_ok = replace(
        _outcome(ok=("flow",), failed={"flow_control": "refused"}),
        value_groups=frozenset({"flow"}),
    )

    assert read_health.job_read_failure(_ROOM, flow_ok, plan) is None
    assert read_health.job_read_received_values(_ROOM, flow_ok, plan) is True
    assert read_health.job_read_succeeded(_ROOM, flow_ok, plan) is True

    # A secondary airflow group succeeding cannot mask a primary flow failure.
    flow_failed = replace(
        _outcome(ok=("flow_control",), failed={"flow": "timeout"}),
        value_groups=frozenset({"flow_control"}),
    )
    failure = read_health.job_read_failure(_ROOM, flow_failed, plan)
    assert failure is not None
    assert isinstance(failure.error, MeltemModbusError)
    assert str(failure.error) == "timeout"
    assert failure.link_failure is False
    assert read_health.job_read_received_values(_ROOM, flow_failed, plan) is False
    assert read_health.job_read_succeeded(_ROOM, flow_failed, plan) is False

    # When flow was skipped and only a secondary airflow group was attempted,
    # the job counts as attempted but neither failed nor succeeded.
    secondary_only = _outcome(failed={"flow_control": "refused"})
    assert read_health.job_read_attempted(_ROOM, secondary_only, plan) is True
    assert read_health.job_read_failure(_ROOM, secondary_only, plan) is None
    assert read_health.job_read_received_values(_ROOM, secondary_only, plan) is False
    assert read_health.job_read_succeeded(_ROOM, secondary_only, plan) is False


def test_combined_airflow_plan_keeps_non_airflow_primary_groups() -> None:
    plan = RefreshPlan.only(refresh_airflow=True, refresh_status=True)
    # flow was skipped while status failed; status still determines the job outcome.
    failed_status = _outcome(failed={"status": "timeout"}, answered=False)
    failure = read_health.job_read_failure(_ROOM, failed_status, plan)
    assert failure is not None
    assert isinstance(failure.error, MeltemModbusError)
    assert str(failure.error) == "timeout"
    assert failure.link_failure is True

    # A clean unit success without decoded values still counts as a succeeded job.
    clean_status = _outcome(ok=("status",))
    assert read_health.job_read_received_values(_ROOM, clean_status, plan) is False
    assert read_health.job_read_succeeded(_ROOM, clean_status, plan) is True

    # A unit answer that was not recorded or still carries an error does not succeed.
    unrecorded_status = ReadJobOutcome(
        attempted_groups=frozenset({"status"}),
        answered=True,
        unit_success_groups=frozenset({"status"}),
    )
    errored_status = replace(
        _outcome(failed={"status": "partial"}),
        unit_success_groups=frozenset({"status"}),
    )
    assert read_health.job_read_succeeded(_ROOM, unrecorded_status, plan) is False
    assert read_health.job_read_succeeded(_ROOM, errored_status, plan) is False


@pytest.mark.parametrize(
    "baseline_at",
    [_NOW - timedelta(seconds=5), _NOW + timedelta(hours=1)],
    ids=("steady-clock", "clock-set-back-after-the-write"),
)
def test_a_read_after_the_baseline_counts_whatever_the_wall_clock_did(
    baseline_at: datetime,
) -> None:
    """Reads and writes share the gateway lock, so any later read changes the health.

    When the wall clock is set back after a write, the next read carries an
    earlier timestamp than the write; it must still count as later.
    """
    baseline = _ok_health(baseline_at)
    unchanged = RoomState().with_read_health("flow_control", baseline)
    later = RoomState().with_read_health("flow_control", _ok_health())
    failed = RoomState().with_read_health("flow_control", baseline.failed(_NOW, "timeout"))

    assert read_health.read_since(unchanged, "flow_control", baseline) is False
    assert read_health.mode_read_since(unchanged, baseline) is False
    assert read_health.read_since(later, "flow_control", baseline) is True
    assert read_health.mode_read_since(later, baseline) is True
    assert read_health.read_since(failed, "flow_control", baseline) is False
    assert read_health.mode_read_since(failed, baseline) is False


def test_read_since_detects_new_monotonic_read_at_same_wall_clock(
    clock: SimpleNamespace,
) -> None:
    clock.now = 110.0
    baseline = _ok_health(monotonic=100.0)
    later = _ok_health(monotonic=110.0)
    unchanged_state = RoomState().with_read_health("flow_control", baseline)
    later_state = RoomState().with_read_health("flow_control", later)

    assert read_health.mode_read_since(unchanged_state, baseline) is False
    assert read_health.read_since(unchanged_state, "flow_control", baseline) is False
    assert read_health.mode_read_since(later_state, baseline) is True
    assert read_health.read_since(later_state, "flow_control", baseline) is True


def test_mode_read_since_handles_failed_baseline_and_inconsistent_attempts() -> None:
    """Recovery after a failed baseline counts even if wall clock repeats the old stamp."""

    failed_baseline = ReadHealth(
        last_attempt=_NOW + timedelta(seconds=5),
        last_successful_read=_NOW,
        consecutive_failures=1,
        last_error="timeout",
        last_error_timed_out=True,
    )
    recovered = RoomState().with_read_health("flow_control", _ok_health())
    assert read_health.mode_read_since(recovered, failed_baseline) is True

    # An aged successful read after baseline still clears fallback, unlike read_since.
    aged_at = _NOW - timedelta(seconds=AIRFLOW_STALE_AFTER_SECONDS + 10)
    aged = RoomState().with_read_health("flow_control", _ok_health(aged_at))
    assert read_health.mode_read_since(aged, ReadHealth()) is True
    assert read_health.read_since(aged, "flow_control", ReadHealth()) is False

    # Health whose latest attempt did not cleanly succeed is rejected.
    inconsistent_cases = (
        ReadHealth(last_attempt=_NOW + timedelta(seconds=1), last_successful_read=_NOW),
        ReadHealth(last_attempt=_NOW, last_successful_read=_NOW, consecutive_failures=1),
        ReadHealth(last_attempt=_NOW, last_successful_read=_NOW, last_error="stale error"),
    )
    for bad_health in inconsistent_cases:
        bad_state = RoomState().with_read_health("flow_control", bad_health)
        assert read_health.group_fresh(bad_state, "flow_control") is False
        assert read_health.mode_read_since(bad_state, ReadHealth()) is False
        assert read_health.read_since(bad_state, "flow_control", ReadHealth()) is False


def test_unsupported_optional_group_does_not_flag_data_health_stale() -> None:
    refused_optional = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="illegal address",
        last_error_timed_out=False,
    )
    state = RoomState(supply_air_flow=30, extract_air_flow=30).with_read_health_updates(
        {
            "flow": _ok_health(),
            **dict.fromkeys(OPTIONAL_DIAGNOSTIC_READ_GROUPS, refused_optional),
        }
    )

    for group in OPTIONAL_DIAGNOSTIC_READ_GROUPS:
        assert read_health.group_stale(state, group) is None
    assert read_health.data_health_stale(state, writes_unhealthy=False, has_writes=False) is False

    # Once an optional group has succeeded before, repeated refusals do mark it stale.
    previously_supported = state.with_read_health(
        "fan_hours",
        ReadHealth(
            last_attempt=_NOW,
            last_successful_read=_NOW - timedelta(seconds=1),
            consecutive_failures=READ_FAILURE_THRESHOLD,
            last_error="illegal address",
            last_error_timed_out=False,
        ),
    )
    assert read_health.group_stale(previously_supported, "fan_hours") is True
    assert (
        read_health.data_health_stale(
            previously_supported, writes_unhealthy=False, has_writes=False
        )
        is True
    )

    timed_out_optional = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="timeout",
        last_error_timed_out=True,
    )
    timed_out_state = state.with_read_health("rf_signal", timed_out_optional)
    assert read_health.group_stale(timed_out_state, "rf_signal") is True
    assert (
        read_health.data_health_stale(timed_out_state, writes_unhealthy=False, has_writes=False)
        is True
    )


def test_record_read_failures_marks_transport_errors_as_timed_out() -> None:
    state = RoomState()
    status_plan = RefreshPlan.only(refresh_status=True)

    state = read_health.record_read_failures(state, _ROOM, status_plan, RuntimeError("link lost"))
    assert state.read_health_for("status") == ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=1,
        last_error="link lost",
        last_error_timed_out=True,
    )
    assert read_health.group_stale(state, "status") is None

    # Extra failures cap consecutive_failures at READ_FAILURE_THRESHOLD.
    for _ in range(READ_FAILURE_THRESHOLD + 1):
        state = read_health.record_read_failures(state, _ROOM, _RF_PLAN, RuntimeError("link lost"))
    assert state.read_health_for("rf_signal") == ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="link lost",
        last_error_timed_out=True,
    )
    assert read_health.group_stale(state, "rf_signal") is True

    # Non-timeout failures mark required groups stale immediately and skip unsupported groups.
    restricted_room = replace(_ROOM, supported_entity_keys=frozenset({"error_status"}))
    combined_plan = RefreshPlan.only(refresh_status=True, refresh_rf_diagnostics=True)
    refused = read_health.record_read_failures(
        RoomState(),
        restricted_room,
        combined_plan,
        RuntimeError("illegal address"),
        timed_out=False,
    )
    assert refused.read_health_for("status") == ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=1,
        last_error="illegal address",
        last_error_timed_out=False,
    )
    assert read_health.group_stale(refused, "status") is True
    assert refused.read_health_for("rf_signal") == ReadHealth()


def test_any_group_stale_and_data_health_stale_cover_all_states() -> None:
    fresh = _ok_health()
    pending_timeout = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=1,
        last_error="timeout",
        last_error_timed_out=True,
    )
    stale = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="timeout",
        last_error_timed_out=True,
    )

    assert read_health.data_health_stale(None, writes_unhealthy=False, has_writes=False) is None
    assert read_health.data_health_stale(None, writes_unhealthy=True, has_writes=True) is None

    empty = RoomState()
    assert read_health.any_group_stale(empty) is False
    assert read_health.data_health_stale(empty, writes_unhealthy=False, has_writes=False) is None
    assert read_health.data_health_stale(empty, writes_unhealthy=False, has_writes=True) is False
    assert read_health.data_health_stale(empty, writes_unhealthy=True, has_writes=True) is True

    inconclusive = RoomState().with_read_health("flow", pending_timeout)
    assert read_health.any_group_stale(inconclusive) is False
    assert (
        read_health.data_health_stale(inconclusive, writes_unhealthy=False, has_writes=False)
        is None
    )
    assert (
        read_health.data_health_stale(inconclusive, writes_unhealthy=False, has_writes=True)
        is False
    )

    healthy = (
        RoomState().with_read_health("flow", fresh).with_read_health("status", pending_timeout)
    )
    assert read_health.any_group_stale(healthy) is False
    assert read_health.data_health_stale(healthy, writes_unhealthy=False, has_writes=False) is False
    assert read_health.data_health_stale(healthy, writes_unhealthy=True, has_writes=True) is True

    degraded = healthy.with_read_health("status", stale)
    assert read_health.any_group_stale(degraded) is True
    assert read_health.data_health_stale(degraded, writes_unhealthy=False, has_writes=False) is True


def test_data_health_attributes_filters_supported_groups_and_redacts_errors() -> None:
    room = replace(_ROOM, supported_entity_keys=frozenset({"supply_air_flow", "error_status"}))
    err_health = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=1,
        last_error="failed on /dev/ttyACM0",
        last_error_timed_out=False,
    )
    state = RoomState().with_read_health_updates(
        {
            "flow": _ok_health(),
            "status": err_health,
            # Unsupported group already present in state must still be omitted.
            "hours": _ok_health(),
        }
    )
    writes: dict[str, object] = {"preset_mode": {"status": "confirmed"}}

    attrs = read_health.data_health_attributes(
        room,
        state,
        writes,
        redact_error=lambda msg: None if msg is None else msg.replace("/dev/ttyACM0", "<redacted>"),
    )
    assert set(attrs) == {"flow", "status", "writes"}
    assert attrs["flow"] == {
        "last_attempt": _NOW.isoformat(),
        "last_successful_read": _NOW.isoformat(),
        "consecutive_failures": 0,
        "last_error": None,
        "stale": False,
    }
    assert attrs["status"] == {
        "last_attempt": _NOW.isoformat(),
        "last_successful_read": None,
        "consecutive_failures": 1,
        "last_error": "failed on <redacted>",
        "stale": True,
    }
    assert attrs["writes"] == writes
    assert attrs["writes"] is not writes

    # Without redact_error, errors are preserved verbatim and unattempted groups stay None.
    unredacted = read_health.data_health_attributes(
        room, RoomState().with_read_health("status", err_health), {}
    )
    assert unredacted["flow"] == {
        "last_attempt": None,
        "last_successful_read": None,
        "consecutive_failures": 0,
        "last_error": None,
        "stale": None,
    }
    assert unredacted["status"]["last_error"] == "failed on /dev/ttyACM0"
    assert unredacted["writes"] == {}


def test_dynamic_stale_after_overrides_prevent_large_gateway_flapping(
    clock: SimpleNamespace,
) -> None:
    """Dynamic per-group overrides extend freshness bounds without altering defaults."""

    overrides = {"flow": 72.0, "temperature": 192.0}
    assert read_health.stale_after_for_group("flow") == float(AIRFLOW_STALE_AFTER_SECONDS)
    assert read_health.stale_after_for_group("flow", overrides) == 72.0
    assert read_health.stale_after_for_group("status", overrides) == float(
        READ_GROUP_INTERVAL_SECONDS["status"] * 3
    )

    aged_flow = _ok_health(_NOW - timedelta(seconds=45), monotonic=clock.now - 45.0)
    state = RoomState(supply_air_flow=40, extract_air_flow=40).with_read_health("flow", aged_flow)

    # Under default 30 s limit, 45 s old flow is stale/unavailable.
    assert read_health.read_too_old("flow", aged_flow) is True
    assert read_health.group_fresh(state, "flow") is False
    assert read_health.group_available(state, "flow") is False
    assert read_health.group_stale(state, "flow") is True
    assert read_health.any_group_stale(state) is True
    assert read_health.data_health_stale(state, writes_unhealthy=False, has_writes=False) is True

    # Under 16-unit dynamic override (72 s), 45 s old flow remains fresh and available.
    assert read_health.read_too_old("flow", aged_flow, stale_after_overrides=overrides) is False
    assert read_health.group_fresh(state, "flow", stale_after_overrides=overrides) is True
    assert read_health.group_available(state, "flow", stale_after_overrides=overrides) is True
    assert read_health.group_stale(state, "flow", stale_after_overrides=overrides) is False
    assert read_health.any_group_stale(state, stale_after_overrides=overrides) is False
    assert (
        read_health.data_health_stale(
            state, writes_unhealthy=False, has_writes=False, stale_after_overrides=overrides
        )
        is False
    )
    assert (
        read_health.read_since(state, "flow", ReadHealth(), stale_after_overrides=overrides) is True
    )
    attrs = read_health.data_health_attributes(_ROOM, state, {}, stale_after_overrides=overrides)
    assert attrs["flow"]["stale"] is False

    # Beyond the 72 s override, it still flips stale reliably.
    expired_flow = _ok_health(_NOW - timedelta(seconds=73), monotonic=clock.now - 73.0)
    expired_state = RoomState().with_read_health("flow", expired_flow)
    assert (
        read_health.group_available(expired_state, "flow", stale_after_overrides=overrides) is False
    )
    assert read_health.group_stale(expired_state, "flow", stale_after_overrides=overrides) is True
