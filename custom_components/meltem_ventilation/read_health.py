"""How fresh the values of each read group of a unit are."""

from __future__ import annotations

import time
from collections.abc import Callable, Mapping
from typing import Final, NamedTuple

from homeassistant.util import dt as dt_util

from .const import (
    AIRFLOW_STALE_AFTER_SECONDS,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    READ_FAILURE_THRESHOLD,
    READ_GROUP_ENTITY_KEYS,
    RF_LAST_SEEN_STALE_SECONDS,
)
from .modbus_helpers import MeltemModbusError
from .models import (
    EMPTY_READ_HEALTH,
    ReadHealth,
    ReadJobOutcome,
    RefreshPlan,
    RoomConfig,
    RoomState,
)
from .polling import READ_GROUP_INTERVAL_SECONDS

__all__ = [
    "JobReadFailure",
    "any_group_stale",
    "data_health_attributes",
    "data_health_stale",
    "group_available",
    "group_fresh",
    "group_stale",
    "job_read_attempted",
    "job_read_failure",
    "job_read_received_values",
    "job_read_succeeded",
    "job_read_unanswered",
    "mode_read_since",
    "read_group_for_entity",
    "read_since",
    "read_too_old",
    "record_read_failures",
    "rf_last_seen_stale",
    "stale_after_for_group",
]

_ENTITY_READ_GROUP: Final[dict[str, str]] = {
    entity_key: group_key
    for group_key, entity_keys in READ_GROUP_ENTITY_KEYS.items()
    for entity_key in entity_keys
}
_READ_GROUP_STALE_AFTER_SECONDS: Final[dict[str, int]] = {
    group_key: AIRFLOW_STALE_AFTER_SECONDS if group_key == "flow" else interval_seconds * 3
    for group_key, interval_seconds in READ_GROUP_INTERVAL_SECONDS.items()
}
_SECONDARY_AIRFLOW_GROUPS: Final[frozenset[str]] = frozenset({"flow_control", "intensive"})


def read_group_for_entity(entity_key: str) -> str | None:
    """Return the read group that delivers one entity's value."""

    return _ENTITY_READ_GROUP.get(entity_key)


def stale_after_for_group(
    group_key: str,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> float:
    """Return the staleness threshold in seconds for ``group_key``."""

    if stale_after_overrides is not None and group_key in stale_after_overrides:
        return stale_after_overrides[group_key]
    return float(_READ_GROUP_STALE_AFTER_SECONDS[group_key])


def read_too_old(
    group_key: str,
    health: ReadHealth,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool:
    """Return whether a group's last successful read is past its stale limit.

    The age comes from the monotonic clock, so a wall-clock jump, for example
    the first NTP sync of a host without a real-time clock, neither ages
    nor rejuvenates the values. Health without a monotonic stamp falls back
    to the wall clock.
    """

    stale_after = stale_after_for_group(group_key, stale_after_overrides)
    if health.last_successful_read is None:
        return True
    if health.last_success_monotonic is not None:
        return time.monotonic() - health.last_success_monotonic > stale_after
    return (dt_util.utcnow() - health.last_successful_read).total_seconds() > stale_after


def _last_attempt_succeeded(health: ReadHealth) -> bool:
    """Return whether a group's most recent read attempt succeeded."""

    return (
        health.last_successful_read is not None
        and health.last_successful_read == health.last_attempt
        and health.consecutive_failures == 0
        and health.last_error is None
    )


def group_fresh(
    state: RoomState,
    group_key: str,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool:
    """Return whether the group's most recent attempt succeeded recently."""

    health = state.read_health_for(group_key)
    return _last_attempt_succeeded(health) and not read_too_old(
        group_key, health, stale_after_overrides=stale_after_overrides
    )


def group_available(
    state: RoomState,
    group_key: str,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool:
    """Return whether a group's values are recent and have recovered."""

    health = state.read_health_for(group_key)
    if health.last_successful_read is None or health.consecutive_failures >= READ_FAILURE_THRESHOLD:
        return False
    return not read_too_old(group_key, health, stale_after_overrides=stale_after_overrides)


def _unsupported_optional_group(group_key: str, health: ReadHealth) -> bool:
    return (
        group_key in OPTIONAL_DIAGNOSTIC_READ_GROUPS
        and health.last_successful_read is None
        and health.last_attempt is not None
        and not health.last_error_timed_out
    )


def _health_stale(
    group_key: str,
    health: ReadHealth,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool | None:
    if health.last_attempt is None or _unsupported_optional_group(group_key, health):
        return None
    if health.consecutive_failures >= READ_FAILURE_THRESHOLD:
        return True
    if health.last_successful_read is None:
        # A group the unit refused before ever delivering it is only retried
        # after a backoff, while its entities are already unavailable. A
        # timeout says nothing about the unit and waits for the threshold.
        return True if health.last_error is not None and not health.last_error_timed_out else None
    return read_too_old(group_key, health, stale_after_overrides=stale_after_overrides)


def rf_last_seen_stale(state: RoomState) -> bool:
    """Return whether the gateway's RF last-seen age exceeds the stale threshold."""

    return (
        state.rf_last_seen_age_seconds is not None
        and state.rf_last_seen_age_seconds > RF_LAST_SEEN_STALE_SECONDS
    )


def _group_stale(
    state: RoomState,
    group_key: str,
    health: ReadHealth,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool | None:
    if group_key == "rf_last_seen" and rf_last_seen_stale(state):
        return True
    return _health_stale(group_key, health, stale_after_overrides=stale_after_overrides)


def group_stale(
    state: RoomState,
    group_key: str,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool | None:
    """Return whether a group's last successful read is stale, or ``None`` if unknown."""

    return _group_stale(
        state,
        group_key,
        state.read_health_for(group_key),
        stale_after_overrides=stale_after_overrides,
    )


def any_group_stale(
    state: RoomState,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool:
    """Return whether any recorded read group of ``state`` is stale."""

    return rf_last_seen_stale(state) or any(
        _health_stale(group_key, health, stale_after_overrides=stale_after_overrides) is True
        for group_key, health in state.group_read_health
    )


def record_read_failures(
    state: RoomState,
    room: RoomConfig,
    refresh_plan: RefreshPlan,
    error: Exception,
    *,
    timed_out: bool = True,
    disabled_entities: frozenset[str] = frozenset(),
) -> RoomState:
    """Record a failed read for the active groups of a plan that the room has."""

    attempted_at = dt_util.utcnow()
    message = str(error)
    return state.with_read_health_updates(
        {
            group_key: state.read_health_for(group_key).failed(
                attempted_at, message, timed_out=timed_out
            )
            for group_key in refresh_plan.read_groups_for(room, disabled_entities=disabled_entities)
        }
    )


def mode_read_since(state: RoomState, baseline: ReadHealth) -> bool:
    """Return whether the mode registers were read successfully after ``baseline``.

    ``baseline`` is the mode group's health when a write was accepted. Reads
    and writes share the gateway lock, so only a later read changes it.
    """

    health = state.read_health_for("flow_control")
    return _last_attempt_succeeded(health) and health != baseline


def read_since(
    state: RoomState,
    group_key: str,
    baseline: ReadHealth,
    *,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool:
    """Return whether a group has a fresh successful read made after ``baseline``."""

    health = state.read_health_for(group_key)
    return (
        health != baseline
        and _last_attempt_succeeded(health)
        and not read_too_old(group_key, health, stale_after_overrides=stale_after_overrides)
    )


class JobReadFailure(NamedTuple):
    """A job whose recorded primary read groups all failed without raising."""

    error: MeltemModbusError
    # No request of the job got a valid answer from the link.
    link_failure: bool


def job_read_failure(
    room: RoomConfig, outcome: ReadJobOutcome, refresh_plan: RefreshPlan
) -> JobReadFailure | None:
    """Return the failure when all recorded primary groups failed."""

    recorded = [
        group for group in _job_read_groups(room, refresh_plan) if group in outcome.recorded_groups
    ]
    if not recorded or any(group not in outcome.errors for group in recorded):
        return None
    return JobReadFailure(
        MeltemModbusError(outcome.errors[recorded[0]]), link_failure=not outcome.answered
    )


def job_read_attempted(
    room: RoomConfig, outcome: ReadJobOutcome, refresh_plan: RefreshPlan
) -> bool:
    """Return whether any supported group was actually read during this job."""

    return not outcome.attempted_groups.isdisjoint(refresh_plan.read_groups_for(room))


def job_read_unanswered(
    room: RoomConfig, outcome: ReadJobOutcome, refresh_plan: RefreshPlan
) -> bool:
    """Return whether the job sent requests and none of them got a valid answer."""

    return job_read_attempted(room, outcome, refresh_plan) and not outcome.answered


def job_read_received_values(
    room: RoomConfig, outcome: ReadJobOutcome, refresh_plan: RefreshPlan
) -> bool:
    """Return whether an attempted primary group yielded a usable value."""

    return not outcome.value_groups.isdisjoint(_job_read_groups(room, refresh_plan))


def job_read_succeeded(
    room: RoomConfig, outcome: ReadJobOutcome, refresh_plan: RefreshPlan
) -> bool:
    """Return whether a primary group had a successful read during this job."""

    groups = _job_read_groups(room, refresh_plan)
    return not outcome.value_groups.isdisjoint(groups) or any(
        group in outcome.unit_success_groups
        and group in outcome.recorded_groups
        and group not in outcome.errors
        for group in groups
    )


def _job_read_groups(room: RoomConfig, refresh_plan: RefreshPlan) -> tuple[str, ...]:
    """Return the groups whose failures determine the outcome of one job."""

    groups = refresh_plan.read_groups_for(room)
    if "flow" in groups:
        return tuple(group for group in groups if group not in _SECONDARY_AIRFLOW_GROUPS)
    if "status" in groups:
        return tuple(group for group in groups if group not in OPTIONAL_DIAGNOSTIC_READ_GROUPS)
    return groups


def data_health_stale(
    state: RoomState | None,
    *,
    writes_unhealthy: bool,
    has_writes: bool,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> bool | None:
    """Return whether any read group or write confirmation is unhealthy."""

    if state is None:
        return None
    if writes_unhealthy or rf_last_seen_stale(state):
        return True
    has_fresh_group = False
    for group_key, health in state.group_read_health:
        stale = _health_stale(group_key, health, stale_after_overrides=stale_after_overrides)
        if stale is True:
            return True
        if stale is False:
            has_fresh_group = True
    return False if (has_fresh_group or has_writes) else None


def data_health_attributes(
    room: RoomConfig,
    state: RoomState,
    write_attributes: Mapping[str, object],
    *,
    redact_error: Callable[[str | None], str | None] | None = None,
    stale_after_overrides: Mapping[str, float] | None = None,
) -> dict[str, dict[str, object]]:
    """Return per-group read health and write outcomes for one room."""

    health_by_group = dict(state.group_read_health)
    attributes: dict[str, dict[str, object]] = {}
    for group_key, entity_keys in READ_GROUP_ENTITY_KEYS.items():
        if not room.supports_any(entity_keys):
            continue
        health = health_by_group.get(group_key, EMPTY_READ_HEALTH)
        last_error = health.last_error if redact_error is None else redact_error(health.last_error)
        attributes[group_key] = {
            "last_attempt": health.last_attempt.isoformat() if health.last_attempt else None,
            "last_successful_read": health.last_successful_read.isoformat()
            if health.last_successful_read
            else None,
            "consecutive_failures": health.consecutive_failures,
            "last_error": last_error,
            "stale": _group_stale(
                state, group_key, health, stale_after_overrides=stale_after_overrides
            ),
        }
    attributes["writes"] = dict(write_attributes)
    return attributes
