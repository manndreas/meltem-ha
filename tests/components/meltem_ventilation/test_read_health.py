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
    READ_FAILURE_THRESHOLD,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.polling import READ_GROUP_INTERVAL_SECONDS

_NOW = datetime(2026, 10, 29, 10, 0, tzinfo=UTC)


@pytest.fixture(autouse=True)
def _freeze_now(freezer: FrozenDateTimeFactory) -> None:
    freezer.move_to(_NOW)


def test_documented_freshness_limits() -> None:
    """docs/DIAGNOSTICS.md states these numbers; changing one must update the docs."""
    assert AIRFLOW_STALE_AFTER_SECONDS == 30
    assert READ_FAILURE_THRESHOLD == 3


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
    state = RoomState().with_read_health(
        group, ReadHealth(last_attempt=read_at, last_successful_read=read_at)
    )

    assert read_health.group_fresh(state, group) is not stale
    assert read_health.group_available(state, group) is not stale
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
    monkeypatch: pytest.MonkeyPatch,
    wall_clock_jump: timedelta,
    monotonic_age: float,
    stale: bool,
) -> None:
    """A clock jump, such as the first NTP sync on a host without RTC, does not age values."""

    monkeypatch.setattr(read_health, "time", SimpleNamespace(monotonic=lambda: 1000.0))
    read_at = _NOW - wall_clock_jump
    state = RoomState().with_read_health(
        "hours",
        ReadHealth(
            last_attempt=read_at,
            last_successful_read=read_at,
            last_success_monotonic=1000.0 - monotonic_age,
        ),
    )

    assert read_health.group_fresh(state, "hours") is not stale
    assert read_health.group_available(state, "hours") is not stale
    assert read_health.group_stale(state, "hours") is stale


def test_a_failed_read_keeps_the_monotonic_stamp_of_the_last_success() -> None:
    health = ReadHealth(
        last_attempt=_NOW, last_successful_read=_NOW, last_success_monotonic=12.5
    ).failed(_NOW, "timeout")

    assert health.last_success_monotonic == 12.5


def test_a_group_without_any_successful_read_is_too_old(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(read_health, "time", SimpleNamespace(monotonic=lambda: 1000.0))

    assert read_health.read_too_old("flow", ReadHealth())
    assert read_health.read_too_old("flow", ReadHealth(last_success_monotonic=1000.0))


@pytest.mark.parametrize(
    ("elapsed", "stale"),
    [
        (float(AIRFLOW_STALE_AFTER_SECONDS), False),
        (AIRFLOW_STALE_AFTER_SECONDS + 0.001, True),
    ],
    ids=("at-limit", "past-limit"),
)
def test_monotonic_freshness_boundary(
    monkeypatch: pytest.MonkeyPatch, elapsed: float, stale: bool
) -> None:
    monkeypatch.setattr(read_health, "time", SimpleNamespace(monotonic=lambda: 1000.0))
    health = ReadHealth(
        last_attempt=_NOW,
        last_successful_read=_NOW,
        last_success_monotonic=1000.0 - elapsed,
    )

    assert read_health.read_too_old("flow", health) is stale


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

    assert not read_health.group_fresh(state, "flow")
    assert not read_health.group_available(state, "flow")
    assert read_health.group_stale(state, "flow") is stale


def test_a_refused_group_that_was_never_delivered_is_stale_at_once() -> None:
    """A refusal backs the group off while its entities are already unavailable."""
    state = RoomState().with_read_health(
        "flow_control",
        ReadHealth(last_attempt=_NOW, consecutive_failures=1, last_error="illegal address"),
    )

    assert not read_health.group_available(state, "flow_control")
    assert read_health.group_stale(state, "flow_control") is True
    assert read_health.data_health_stale(state, writes_unhealthy=False, has_writes=False) is True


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


_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_RF_PLAN = RefreshPlan.only(refresh_rf_diagnostics=True)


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

    assert read_health.job_read_attempted(_ROOM, outcome, _RF_PLAN)
    assert read_health.job_read_unanswered(_ROOM, outcome, _RF_PLAN) is (
        signal_outcome == "timeout"
    )
    assert read_health.job_read_succeeded(_ROOM, outcome, _RF_PLAN) is (signal_outcome == "success")
    if expected_link_failure is None:
        assert failure is None
    else:
        assert failure is not None
        assert str(failure.error) == signal_outcome
        assert failure.link_failure is expected_link_failure


def test_job_with_no_attempt_is_neither_a_failure_nor_a_success() -> None:
    outcome = ReadJobOutcome()

    assert not read_health.job_read_attempted(_ROOM, outcome, _RF_PLAN)
    assert not read_health.job_read_unanswered(_ROOM, outcome, _RF_PLAN)
    assert read_health.job_read_failure(_ROOM, outcome, _RF_PLAN) is None
    assert not read_health.job_read_succeeded(_ROOM, outcome, _RF_PLAN)


@pytest.mark.parametrize("answer", ["success", "refused"])
def test_a_response_prevents_a_mixed_job_from_counting_as_unanswered(answer: str) -> None:
    outcome = (
        _outcome(ok=("rf_last_seen",), failed={"rf_signal": "timeout"})
        if answer == "success"
        else _outcome(failed={"rf_signal": "timeout", "rf_last_seen": "refused"})
    )

    assert read_health.job_read_attempted(_ROOM, outcome, _RF_PLAN)
    assert not read_health.job_read_unanswered(_ROOM, outcome, _RF_PLAN)
    assert read_health.job_read_succeeded(_ROOM, outcome, _RF_PLAN) is (answer == "success")


def test_values_from_the_airflow_group_decide_an_airflow_job() -> None:
    plan = RefreshPlan.only(refresh_airflow=True)
    outcome = replace(
        _outcome(ok=("flow",), failed={"flow_control": "refused"}),
        value_groups=frozenset({"flow"}),
    )

    assert read_health.job_read_failure(_ROOM, outcome, plan) is None
    assert read_health.job_read_received_values(_ROOM, outcome, plan)
    assert read_health.job_read_succeeded(_ROOM, outcome, plan)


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
    baseline = ReadHealth(last_attempt=baseline_at, last_successful_read=baseline_at)
    unchanged = RoomState().with_read_health("flow_control", baseline)
    later = RoomState().with_read_health(
        "flow_control", ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
    )
    failed = RoomState().with_read_health("flow_control", baseline.failed(_NOW, "timeout"))

    assert not read_health.read_since(unchanged, "flow_control", baseline)
    assert not read_health.mode_read_since(unchanged, baseline)
    assert read_health.read_since(later, "flow_control", baseline)
    assert read_health.mode_read_since(later, baseline)
    assert not read_health.read_since(failed, "flow_control", baseline)
    assert not read_health.mode_read_since(failed, baseline)


def test_unsupported_optional_group_does_not_flag_data_health_stale() -> None:
    flow_ok = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
    refused_optional = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="illegal address",
        last_error_timed_out=False,
    )
    state = (
        RoomState(supply_air_flow=30, extract_air_flow=30)
        .with_read_health("flow", flow_ok)
        .with_read_health("fan_hours", refused_optional)
        .with_read_health("rf_signal", refused_optional)
    )

    assert read_health.group_stale(state, "fan_hours") is None
    assert read_health.group_stale(state, "rf_signal") is None
    assert read_health.data_health_stale(state, writes_unhealthy=False, has_writes=False) is False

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
    rf_plan = RefreshPlan.only(refresh_rf_diagnostics=True)
    status_plan = RefreshPlan.only(refresh_status=True)

    state = read_health.record_read_failures(state, _ROOM, status_plan, RuntimeError("link lost"))
    assert state.read_health_for("status").last_error_timed_out is True
    assert read_health.group_stale(state, "status") is None

    for _ in range(READ_FAILURE_THRESHOLD):
        state = read_health.record_read_failures(state, _ROOM, rf_plan, RuntimeError("link lost"))
    assert state.read_health_for("rf_signal").last_error_timed_out is True
    assert read_health.group_stale(state, "rf_signal") is True


def test_mode_read_since_detects_new_monotonic_read_at_same_wall_clock() -> None:
    baseline = ReadHealth(
        last_attempt=_NOW, last_successful_read=_NOW, last_success_monotonic=100.0
    )
    later = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW, last_success_monotonic=110.0)
    assert not read_health.mode_read_since(
        RoomState().with_read_health("flow_control", baseline), baseline
    )
    assert read_health.mode_read_since(
        RoomState().with_read_health("flow_control", later), baseline
    )
    assert read_health.read_group_for_entity("supply_air_flow") == "flow"
    assert read_health.read_group_for_entity("unknown_entity") is None


def test_mode_read_since_handles_failed_baseline_and_inconsistent_attempts() -> None:
    """Recovery after a failed baseline counts even if wall clock repeats the old stamp."""

    failed_baseline = ReadHealth(
        last_attempt=_NOW + timedelta(seconds=5),
        last_successful_read=_NOW,
        consecutive_failures=1,
        last_error="timeout",
        last_error_timed_out=True,
    )
    recovered = RoomState().with_read_health(
        "flow_control", ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
    )
    assert read_health.mode_read_since(recovered, failed_baseline)

    # An aged successful read after baseline still clears fallback, unlike read_since.
    aged_at = _NOW - timedelta(seconds=AIRFLOW_STALE_AFTER_SECONDS + 10)
    aged = RoomState().with_read_health(
        "flow_control", ReadHealth(last_attempt=aged_at, last_successful_read=aged_at)
    )
    assert read_health.mode_read_since(aged, ReadHealth())
    assert not read_health.read_since(aged, "flow_control", ReadHealth())

    # Health whose latest attempt did not match last_successful_read or has failures is rejected.
    mismatched_attempt = RoomState().with_read_health(
        "flow_control",
        ReadHealth(last_attempt=_NOW + timedelta(seconds=1), last_successful_read=_NOW),
    )
    failed_without_error = RoomState().with_read_health(
        "flow_control",
        ReadHealth(last_attempt=_NOW, last_successful_read=_NOW, consecutive_failures=1),
    )
    assert not read_health.mode_read_since(mismatched_attempt, ReadHealth())
    assert not read_health.mode_read_since(failed_without_error, ReadHealth())


def test_combined_airflow_plan_keeps_non_airflow_primary_groups() -> None:
    plan = RefreshPlan.only(refresh_airflow=True, refresh_status=True)
    # flow was skipped while status failed; status still determines the job outcome.
    failed_status = _outcome(failed={"status": "timeout"}, answered=False)
    failure = read_health.job_read_failure(_ROOM, failed_status, plan)
    assert failure is not None
    assert str(failure.error) == "timeout"
    assert failure.link_failure is True

    # A clean unit success without decoded values still counts as a succeeded job.
    clean_status = _outcome(ok=("status",))
    assert not read_health.job_read_received_values(_ROOM, clean_status, plan)
    assert read_health.job_read_succeeded(_ROOM, clean_status, plan)


def test_any_group_stale_and_data_health_stale_cover_all_states() -> None:
    fresh = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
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
    assert not read_health.any_group_stale(empty)
    assert read_health.data_health_stale(empty, writes_unhealthy=False, has_writes=False) is None
    assert read_health.data_health_stale(empty, writes_unhealthy=False, has_writes=True) is False
    assert read_health.data_health_stale(empty, writes_unhealthy=True, has_writes=True) is True

    inconclusive = RoomState().with_read_health("flow", pending_timeout)
    assert not read_health.any_group_stale(inconclusive)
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
    assert not read_health.any_group_stale(healthy)
    assert read_health.data_health_stale(healthy, writes_unhealthy=False, has_writes=False) is False
    assert read_health.data_health_stale(healthy, writes_unhealthy=True, has_writes=True) is True

    degraded = healthy.with_read_health("status", stale)
    assert read_health.any_group_stale(degraded)
    assert read_health.data_health_stale(degraded, writes_unhealthy=False, has_writes=False) is True


def test_data_health_attributes_filters_supported_groups_and_redacts_errors() -> None:
    room = RoomConfig(
        key="unit_1",
        name="Unit 1",
        profile="ii_plain",
        slave=2,
        supported_entity_keys=frozenset({"supply_air_flow", "error_status"}),
    )
    ok_health = ReadHealth(last_attempt=_NOW, last_successful_read=_NOW)
    err_health = ReadHealth(
        last_attempt=_NOW,
        consecutive_failures=1,
        last_error="failed on /dev/ttyACM0",
        last_error_timed_out=False,
    )
    state = RoomState().with_read_health("flow", ok_health).with_read_health("status", err_health)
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
