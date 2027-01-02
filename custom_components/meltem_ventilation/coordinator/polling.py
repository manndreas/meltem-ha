"""Serialized poll-tick execution, room reads, error recovery, and post-write readbacks."""

from __future__ import annotations

import logging
from collections.abc import Iterable, Mapping
from dataclasses import replace
from types import MappingProxyType
from typing import TYPE_CHECKING, Final, NoReturn

from homeassistant.helpers.update_coordinator import UpdateFailed
from homeassistant.util import dt as dt_util

from .. import read_health
from ..const import (
    DOMAIN,
    EMPTY_GATEWAY_LIVENESS_SECONDS,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    REGISTER_CURRENT_LEVEL,
)
from ..frontend.subscriptions import (
    FRONTEND_TOPIC_CLIMATE,
    FRONTEND_TOPIC_FILTERS,
    FRONTEND_TOPIC_FLOW,
    FRONTEND_TOPIC_HEALTH,
    FRONTEND_TOPIC_ROOM,
    FRONTEND_TOPIC_SCHEDULE,
    FRONTEND_TOPIC_SETTINGS,
    FrontendUpdateTopic,
)
from ..gateway_reads import EMPTY_OPTIONAL_READ_RESULT
from ..modbus_helpers import MeltemConnectionError, MeltemModbusError
from ..models import (
    EMPTY_ROOM_STATE,
    RefreshPlan,
    RoomConfig,
    RoomReadError,
    RoomState,
    gateway_connected,
)
from ..polling import AIRFLOW_REFRESH_PLAN, TRANSPORT_BACKOFF_START_SECONDS, PollJob
from ._types import ROOM_UNAVAILABLE_AFTER_FAILURES, _JobRunResult, _RoomReadResult

if TYPE_CHECKING:
    from . import MeltemDataUpdateCoordinator

__all__ = [
    "async_execute_job",
    "async_read_room_and_recover",
    "async_refresh_room_after_write",
    "async_update_data",
    "async_wait_for_read_slot",
    "confirm_pending_writes",
    "fail_startup_update",
    "on_transport_failure",
    "on_transport_success",
    "publish_post_write_state",
    "read_balanced_target_if_pending",
    "schedule_next_tick",
]


_JOB_KEY_TO_FRONTEND_TOPIC: Final[Mapping[str, FrontendUpdateTopic]] = MappingProxyType(
    {
        "flow": FRONTEND_TOPIC_FLOW,
        "status": FRONTEND_TOPIC_HEALTH,
        "rf": FRONTEND_TOPIC_HEALTH,
        "temperature": FRONTEND_TOPIC_CLIMATE,
        "filter": FRONTEND_TOPIC_FILTERS,
        "hours": FRONTEND_TOPIC_HEALTH,
        "control_settings": FRONTEND_TOPIC_SETTINGS,
    }
)


def _topics_for_poll_job(
    job_key: str,
    *,
    previous_state: RoomState,
    updated_state: RoomState,
    previous_failures: int,
    updated_failures: int,
    was_silent: bool,
    room_silent: bool,
) -> set[FrontendUpdateTopic]:
    """Return fine-grained frontend topics affected by one completed poll job."""

    topics: set[FrontendUpdateTopic] = {
        _JOB_KEY_TO_FRONTEND_TOPIC.get(job_key, FRONTEND_TOPIC_ROOM)
    }
    if previous_failures != updated_failures or was_silent != room_silent:
        topics.add(FRONTEND_TOPIC_HEALTH)
    if (
        job_key == "flow"
        and previous_state.time_program_active != updated_state.time_program_active
    ):
        topics.add(FRONTEND_TOPIC_SCHEDULE)
    elif job_key == "status":
        if previous_state.filter_change_due != updated_state.filter_change_due:
            topics.add(FRONTEND_TOPIC_FILTERS)
        if previous_state.frost_protection_active != updated_state.frost_protection_active:
            topics.add(FRONTEND_TOPIC_FLOW)
    return topics


def fail_startup_update(
    coordinator: MeltemDataUpdateCoordinator,
    cause: MeltemModbusError | None,
    *,
    preserve_delay: bool = False,
) -> NoReturn:
    """Apply startup failure backoff and raise Home Assistant's ``UpdateFailed``."""
    if coordinator._scheduler.backoff_seconds is None:
        # Retrying at the request rate would hammer a gateway that is down.
        delay = (
            max(TRANSPORT_BACKOFF_START_SECONDS, coordinator._next_poll_delay)
            if preserve_delay
            else TRANSPORT_BACKOFF_START_SECONDS
        )
        coordinator._async_set_next_poll_delay(delay)
    if not coordinator.last_update_success and (
        coordinator.startup_in_progress != coordinator._last_startup_in_progress
        or gateway_connected(coordinator.client.transport_diagnostics())
        != coordinator._last_gateway_connected
    ):
        coordinator._pending_gateway_diagnostics_push = True
        coordinator.async_update_listeners()
    raise UpdateFailed(
        translation_domain=DOMAIN,
        translation_key="gateway_communication_failed",
    ) from cause


async def _async_poll_empty_gateway_liveness(
    coordinator: MeltemDataUpdateCoordinator,
    now: float,
    *,
    is_binding: bool,
) -> bool:
    """Keep ``gateway_connectivity`` alive with a 20 s ``43901`` read when no poll jobs exist."""
    from . import time

    if coordinator._scheduler.jobs or is_binding:
        return False
    liveness_due = (
        coordinator._scheduler.backoff_seconds is not None
        or coordinator._last_empty_liveness_at is None
        or (now - coordinator._last_empty_liveness_at) >= EMPTY_GATEWAY_LIVENESS_SECONDS
    )
    if not liveness_due:
        return False
    try:
        node_count = await coordinator.client.async_read_gateway_node_count()
    except MeltemModbusError as err:
        coordinator._last_job_error = err
        coordinator._last_job_error_room_key = None
        coordinator._last_empty_liveness_at = now
        coordinator._on_transport_failure()
        return False

    coordinator._last_job_error = None
    coordinator._last_job_error_room_key = None
    coordinator._last_empty_liveness_at = time.monotonic()
    coordinator._scheduler.mark_read_started(now)
    coordinator._on_transport_success()
    connected_read = coordinator.optional_gateway_reads.get("connected_devices")
    if connected_read is not None and connected_read.enabled:
        connected_read.store_value(node_count)
    return True


async def _async_refresh_gateway_clock_if_due(
    coordinator: MeltemDataUpdateCoordinator,
    now: float,
    *,
    is_binding: bool,
) -> bool:
    """Refresh cached gateway clock/timezone status hourly, retrying after 60 s on no_ntp/error."""
    from . import _LOGGER

    if (
        is_binding
        or coordinator._scheduler.backoff_seconds is not None
        or now < coordinator._next_gateway_clock_refresh_at
    ):
        return False
    try:
        status = await coordinator.client.async_read_gateway_clock_status()
    except MeltemModbusError as err:
        _LOGGER.debug("Background gateway clock status refresh failed: %s", err)
        coordinator._schedule_gateway_clock_refresh(retry=True)
        return False

    coordinator._scheduler.mark_read_started()
    coordinator._store_gateway_clock_status(status)
    if status.uptime_seconds is not None:
        uptime_read = coordinator.optional_gateway_reads.get("uptime")
        if uptime_read is not None and uptime_read.enabled:
            uptime_read.store_value(status.uptime_seconds)
    if status.utc_timestamp is not None:
        utc_read = coordinator.optional_gateway_reads.get("utc_clock")
        if utc_read is not None and utc_read.enabled:
            utc_read.store_value(dt_util.utc_from_timestamp(status.utc_timestamp))
    return True


async def _async_run_fairness_preemption_tick(
    coordinator: MeltemDataUpdateCoordinator,
    now: float,
) -> dict[str, RoomState]:
    """Run one background device-config or optional-read step under fairness preemption."""

    optional = await coordinator._async_read_optional_gateway_values_due()
    if optional == EMPTY_OPTIONAL_READ_RESULT:
        updated_room = await coordinator._device_config.async_run_background_step(now)
        coordinator._schedule_next_tick()
        if updated_room is not None:
            topic = coordinator._device_config.last_background_topic
            coordinator._limit_next_update_to((updated_room,), topic=topic)
        else:
            coordinator._limit_next_update_to(())
        return coordinator.safe_data
    coordinator._schedule_next_tick()
    coordinator._pending_gateway_diagnostics_push = optional.gateway_updated
    coordinator._limit_next_update_to(optional.room_keys, topic=FRONTEND_TOPIC_SETTINGS)
    return coordinator.safe_data


async def _async_run_idle_tick(
    coordinator: MeltemDataUpdateCoordinator,
    now: float,
    *,
    is_binding: bool,
) -> dict[str, RoomState]:
    """Handle a scheduler tick when no room poll job is currently due."""

    liveness_gateway_updated = await _async_poll_empty_gateway_liveness(
        coordinator, now, is_binding=is_binding
    )
    optional = (
        EMPTY_OPTIONAL_READ_RESULT
        if coordinator._scheduler.backoff_seconds is not None
        else await coordinator._async_read_optional_gateway_values_due()
    )
    clock_gateway_updated = (
        False
        if coordinator._startup_states
        else await _async_refresh_gateway_clock_if_due(coordinator, now, is_binding=is_binding)
    )
    device_config_room: str | None = None
    if (
        optional == EMPTY_OPTIONAL_READ_RESULT
        and coordinator._device_config.can_run_background_step(now)
    ):
        device_config_room = await coordinator._device_config.async_run_background_step(now)
    coordinator._schedule_next_tick()
    if coordinator._startup_states:
        coordinator._fail_startup_update(coordinator._last_job_error, preserve_delay=True)
    coordinator._pending_gateway_diagnostics_push = (
        optional.gateway_updated or liveness_gateway_updated or clock_gateway_updated
    )
    room_topics: dict[str, set[FrontendUpdateTopic]] = {
        room_key: {FRONTEND_TOPIC_SETTINGS} for room_key in optional.room_keys
    }
    if device_config_room is not None:
        room_topics.setdefault(device_config_room, set()).add(
            coordinator._device_config.last_background_topic
        )
    coordinator._limit_next_update_to(room_topics, room_topics=room_topics)
    return coordinator.safe_data


async def _async_run_poll_job_tick(
    coordinator: MeltemDataUpdateCoordinator,
    job: PollJob,
    now: float,
    *,
    startup: bool,
    is_binding: bool,
) -> dict[str, RoomState]:
    """Execute one scheduled room poll job and update scheduler, health, and readbacks."""
    from . import time

    # Move the job forward before running it so a failing read
    # cannot get stuck at the front of the queue forever.
    if startup:
        coordinator._device_config.note_startup_active()
    else:
        coordinator._device_config.note_regular_job_run(now)
    base_states = coordinator.safe_data or coordinator._startup_states
    previous_state = base_states.get(job.room_key, EMPTY_ROOM_STATE)
    previous_failures = coordinator._runtimes[job.room_key].read_failures
    was_silent = coordinator._room_silent(job.room_key)
    previous_read_started = coordinator._scheduler.start_job(job, now, room_silent=was_silent)
    coordinator._last_job_error = None
    coordinator._last_job_error_room_key = None
    job_result = await coordinator._async_execute_job(base_states, job)
    if not job_result.attempted:
        coordinator._scheduler.last_read_started = previous_read_started
    updated_data = job_result.states
    updated_state = updated_data.get(job.room_key, EMPTY_ROOM_STATE)
    updated_failures = coordinator._runtimes[job.room_key].read_failures
    room = coordinator._rooms_by_key[job.room_key]
    room_silent = coordinator._room_silent(job.room_key, state=updated_state)
    coordinator._scheduler.finish_job(
        job,
        attempted=job_result.attempted,
        quarantined=(not job_result.attempted and coordinator.client.read_quarantined(room.slave)),
        startup=startup,
        never_read=job.never_read(
            room,
            updated_data,
            disabled_entities=coordinator._disabled_optional_entities(room.key),
        ),
        was_silent=was_silent,
        room_silent=room_silent,
    )

    # _async_execute_job swallows transport errors to keep cached
    # state, so success comes from the recorded job outcome.
    if job_result.link_failure:
        coordinator._on_transport_failure()
    elif job_result.attempted:
        coordinator._on_transport_success()

    # Do not piggyback optional or gateway-clock reads onto a room poll tick
    # on multi-unit gateways while airflow jobs are already due or awaiting
    # initial startup, keeping the shared gateway lock short for writes and
    # airflow polls.
    defer_optional = (
        job.key == "flow" or len(coordinator._rooms_by_key) > 1
    ) and coordinator._scheduler.has_due_flow_job(time.monotonic())
    optional = (
        EMPTY_OPTIONAL_READ_RESULT
        if defer_optional
        or job_result.link_failure
        or coordinator._scheduler.backoff_seconds is not None
        else await coordinator._async_read_optional_gateway_values_due()
    )

    if not any(state.has_data for state in updated_data.values()):
        coordinator._startup_states = updated_data
        cause = job_result.error or MeltemModbusError(
            f"No state values received from room {job.room_key} for job {job.key} during startup"
        )
        coordinator._fail_startup_update(cause)

    coordinator._startup_states = {}
    clock_gateway_updated = (
        False
        if defer_optional or job_result.link_failure
        else await _async_refresh_gateway_clock_if_due(coordinator, now, is_binding=is_binding)
    )
    # The coordinator notifies the listeners once the new data is set.
    coordinator._confirm_pending_writes(updated_data, notify=False)
    coordinator._schedule_next_tick()
    coordinator._pending_gateway_diagnostics_push = (
        optional.gateway_updated or clock_gateway_updated
    )
    room_topics: dict[str, set[FrontendUpdateTopic]] = {
        job.room_key: _topics_for_poll_job(
            job.key,
            previous_state=previous_state,
            updated_state=updated_state,
            previous_failures=previous_failures,
            updated_failures=updated_failures,
            was_silent=was_silent,
            room_silent=room_silent,
        )
    }
    for opt_room_key in optional.room_keys:
        room_topics.setdefault(opt_room_key, set()).add(FRONTEND_TOPIC_SETTINGS)
    coordinator._limit_next_update_to(room_topics, room_topics=room_topics)
    return updated_data


async def async_update_data(coordinator: MeltemDataUpdateCoordinator) -> dict[str, RoomState]:
    """Run one serialized scheduler tick under the shared gateway lock."""
    from . import time

    async with coordinator._gateway_lock:
        coordinator._updated_rooms = None
        coordinator._pending_gateway_diagnostics_push = False
        now = time.monotonic()
        is_binding = coordinator.pairing.is_binding
        allowed_keys = frozenset({"flow"}) if is_binding else None
        job, startup = coordinator._scheduler.select_job(
            now, has_data=bool(coordinator.safe_data), allowed_keys=allowed_keys
        )
        if (
            job is not None
            and not startup
            and not is_binding
            and coordinator._device_config.should_preempt_for_fairness(
                now, tick_seconds=coordinator._scheduler.tick_seconds
            )
        ):
            return await _async_run_fairness_preemption_tick(coordinator, now)
        if job is None:
            return await _async_run_idle_tick(coordinator, now, is_binding=is_binding)
        return await _async_run_poll_job_tick(
            coordinator, job, now, startup=startup, is_binding=is_binding
        )


def schedule_next_tick(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Sleep until the next job is due instead of waking up on every tick."""
    from . import time

    is_binding = coordinator.pairing.is_binding
    allowed_keys = frozenset({"flow"}) if is_binding else None

    def _next_due(seconds: float, tick: float) -> float:
        due = coordinator._device_config.next_due_seconds(
            coordinator._optional_reads.next_due_seconds(seconds, tick_seconds=tick),
            tick_seconds=tick,
        )
        if not is_binding:
            now = time.monotonic()
            clock_remaining = coordinator._next_gateway_clock_refresh_at - now
            due = min(due, max(tick, clock_remaining))
            if not coordinator._scheduler.jobs:
                last_liveness = coordinator._last_empty_liveness_at
                if last_liveness is None:
                    remaining = 0.0
                else:
                    remaining = EMPTY_GATEWAY_LIVENESS_SECONDS - (now - last_liveness)
                due = min(due, max(tick, remaining))
        return due

    delay = coordinator._scheduler.next_tick_delay(_next_due, allowed_keys=allowed_keys)
    if delay is not None:
        coordinator._async_set_next_poll_delay(delay)


def on_transport_success(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Reset failure tracking and any active polling backoff."""
    if coordinator._scheduler.on_transport_success():
        coordinator._schedule_next_tick()


def on_transport_failure(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Record a link failure and advance transport backoff when due."""
    if (delay := coordinator._scheduler.on_transport_failure()) is not None:
        coordinator._async_set_next_poll_delay(delay)


async def async_read_room_and_recover(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    previous_state: RoomState,
    refresh_plan: RefreshPlan,
    *,
    job_key: str | None = None,
    connection_error: MeltemConnectionError | None = None,
) -> _RoomReadResult:
    """Read one room's register groups and record failures on transport error."""
    from . import _LOGGER

    disabled = coordinator._disabled_optional_entities_for_plan(room.key, refresh_plan)
    error: MeltemModbusError | None = connection_error
    if error is None:
        try:
            refreshed, outcome = await coordinator._async_client_read_room(
                room, previous_state, refresh_plan, disabled
            )
        except MeltemModbusError as err:
            if job_key is not None:
                _LOGGER.debug("Failed to read room %s for job %s: %s", room.key, job_key, err)
            else:
                _LOGGER.warning(
                    "Failed to refresh room %s immediately after write: %s",
                    room.key,
                    err,
                )
            error = err
        else:
            return _RoomReadResult(
                state=refreshed,
                outcome=outcome,
                error=None,
                attempted=read_health.job_read_attempted(room, outcome, refresh_plan),
                succeeded=read_health.job_read_succeeded(room, outcome, refresh_plan),
            )

    refreshed = read_health.record_read_failures(
        previous_state, room, refresh_plan, error, disabled_entities=disabled
    )
    return _RoomReadResult(
        state=refreshed,
        outcome=None,
        error=error,
        attempted=True,
        succeeded=False,
    )


def publish_post_write_state(
    coordinator: MeltemDataUpdateCoordinator,
    room_key: str,
    updated_states: dict[str, RoomState],
    *,
    succeeded: bool,
) -> None:
    """Publish post-write state while preserving an active outage on failed reads."""
    coordinator._confirm_pending_writes(updated_states, notify=False)
    coordinator._limit_next_update_to((room_key,))
    if not coordinator.last_update_success and (
        not succeeded or not any(state.has_data for state in updated_states.values())
    ):
        if coordinator.data is None:
            coordinator._startup_states = updated_states
        else:
            coordinator.data = updated_states
        coordinator.async_update_listeners()
        return
    coordinator._startup_states = {}
    coordinator.async_set_updated_data(updated_states)


async def async_refresh_room_after_write(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    *,
    refresh_plan: RefreshPlan = AIRFLOW_REFRESH_PLAN,
    connection_error: MeltemConnectionError | None = None,
) -> bool:
    """Read one room's affected group once after a write settles.

    Returns whether a read of the group was attempted.
    """
    base_states = coordinator.safe_data or coordinator._startup_states
    previous_state = base_states.get(room.key, EMPTY_ROOM_STATE)
    was_silent = coordinator._room_silent(room.key)
    previous_read_started = coordinator._scheduler.last_read_started
    if connection_error is None:
        await coordinator._async_wait_for_read_slot()
    read = await coordinator._async_read_room_and_recover(
        room,
        previous_state,
        refresh_plan,
        connection_error=connection_error,
    )
    if not read.attempted:
        coordinator._scheduler.last_read_started = previous_read_started
    refreshed_room = read.state
    if read.outcome is not None and read.outcome.answered:
        coordinator._on_transport_success()

    recovered = False
    if read.succeeded:
        runtime = coordinator._runtimes[room.key]
        recovered = runtime.read_failures >= ROOM_UNAVAILABLE_AFTER_FAILURES or was_silent
        runtime.read_failures = 0
        coordinator._log_room_availability(room.key, refreshed_room, None)
        if (
            was_silent
            and not coordinator._room_silent(room.key, state=refreshed_room)
            and coordinator._scheduler.restore_room_cadence(room.key)
        ):
            coordinator._schedule_next_tick()

    if read.error is None and read.attempted and refresh_plan.refresh_airflow:
        refreshed_room = await coordinator._read_balanced_target_if_pending(
            room, refreshed_room, previous_state
        )

    updated_states = {**base_states, room.key: refreshed_room}
    if refreshed_room != previous_state or recovered:
        coordinator._publish_post_write_state(room.key, updated_states, succeeded=read.succeeded)
    else:
        coordinator._confirm_pending_writes(updated_states, updated_rooms=(room.key,))
    return read.attempted


async def read_balanced_target_if_pending(
    coordinator: MeltemDataUpdateCoordinator,
    room: RoomConfig,
    state: RoomState,
    previous_state: RoomState = EMPTY_ROOM_STATE,
) -> RoomState:
    """Read the exact set register for a fresh, still-confirmable write."""
    from . import _LOGGER

    state, should_read = coordinator.write_confirmations.prepare_balanced_target_readback(
        room.key, state, previous_state
    )
    if not should_read:
        return state

    await coordinator._async_wait_for_read_slot()
    try:
        target = await coordinator.client.read_balanced_target_readback(room)
    except MeltemModbusError as err:
        # A unit can refuse the set register for a while; one warning per
        # failing streak keeps every later airflow poll out of the log.
        runtime = coordinator._runtimes[room.key]
        level = logging.DEBUG if runtime.target_read_failing else logging.WARNING
        runtime.target_read_failing = True
        _LOGGER.log(
            level,
            "Could not read set-side airflow target register %s for room %s "
            "while confirming a write: %s",
            REGISTER_CURRENT_LEVEL,
            room.key,
            err,
        )
        return state
    coordinator._runtimes[room.key].target_read_failing = False
    if target is None:
        _LOGGER.debug(
            "Register %s of room %s holds no raw airflow target; the write stays unconfirmed",
            REGISTER_CURRENT_LEVEL,
            room.key,
        )
        return state
    return replace(state, balanced_target_readback=target)


async def async_wait_for_read_slot(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Wait until the job-start rate cap allows the next read, then claim it.

    ``TransportPolicy`` separately paces individual Modbus telegrams
    start-to-start with a ``REQUEST_GAP_SECONDS`` completion-to-start floor,
    so the two start-to-start windows overlap rather than stacking additively.
    """
    from . import async_sleep

    if (remaining := coordinator._scheduler.read_spacing_remaining()) > 0:
        await async_sleep(remaining)
    coordinator._scheduler.mark_read_started()


def confirm_pending_writes(
    coordinator: MeltemDataUpdateCoordinator,
    states: Mapping[str, RoomState],
    *,
    notify: bool = True,
    updated_rooms: Iterable[str] | None = None,
) -> None:
    """Judge pending writes and optimistic values by the latest readbacks."""
    if coordinator._writes.confirm_pending_writes(states) and notify:
        if updated_rooms is not None:
            coordinator._limit_next_update_to(updated_rooms)
        coordinator.async_update_listeners()


async def async_execute_job(
    coordinator: MeltemDataUpdateCoordinator,
    previous_states: dict[str, RoomState],
    job: PollJob,
) -> _JobRunResult:
    """Run one scheduled read job and return its state map and link outcome."""
    from . import _LOGGER

    runtime = coordinator._runtimes[job.room_key]
    room = runtime.room
    plan = job.refresh_plan
    disabled = coordinator._disabled_optional_entities_for_plan(room.key, plan)
    previous_state = previous_states.get(room.key, EMPTY_ROOM_STATE)
    read = await coordinator._async_read_room_and_recover(
        room, previous_state, plan, job_key=job.key
    )
    refreshed_state = read.state

    if read.outcome is None:
        error = coordinator._last_job_error = read.error
        coordinator._last_job_error_room_key = job.room_key
        link_failure = True
        runtime.read_failures += 1
        failed_groups: Iterable[str] = plan.read_groups_for(room, disabled_entities=disabled)
    else:
        outcome = read.outcome
        coordinator.missing_sensors.record(room, outcome)
        failure = read_health.job_read_failure(room, outcome, plan)
        error = coordinator._last_job_error = None if failure is None else failure.error
        coordinator._last_job_error_room_key = None if failure is None else job.room_key
        link_failure = read_health.job_read_unanswered(room, outcome, plan)
        if failure is not None:
            _LOGGER.debug("Failed to read room %s for job %s: %s", room.key, job.key, error)
            recorded_errors = outcome.recorded_groups & outcome.errors.keys()
            optional_rejection = (
                not failure.link_failure
                and bool(recorded_errors)
                and recorded_errors.issubset(OPTIONAL_DIAGNOSTIC_READ_GROUPS)
            )
            if read_health.job_read_received_values(room, outcome, plan):
                runtime.read_failures = 0
            elif not optional_rejection:
                runtime.read_failures += 1
        elif read.succeeded:
            runtime.read_failures = 0
            if plan.refresh_airflow:
                refreshed_state = await coordinator._read_balanced_target_if_pending(
                    room, refreshed_state, previous_state
                )
        failed_groups = outcome.errors

    coordinator._log_room_availability(room.key, refreshed_state, error)
    if error is not None:
        runtime.last_read_error = RoomReadError(str(error), dt_util.utcnow())
    if coordinator.cumulative_diagnostics is not None:
        for group_key in failed_groups:
            coordinator.cumulative_diagnostics.record_read_failure(room.key, group_key)
    states = (
        previous_states
        if refreshed_state == previous_state
        else {**previous_states, room.key: refreshed_state}
    )
    return _JobRunResult(
        states=states,
        error=error,
        attempted=read.attempted,
        link_failure=link_failure,
    )
