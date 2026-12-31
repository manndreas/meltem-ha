"""Poll jobs and how they are planned for the configured rooms.

Each job reads one compact group of registers for one room. Jobs of one group
are staggered across their interval, so the gateway load stays smooth instead
of bursty.
"""

from __future__ import annotations

import logging
import math
import operator
import time
from collections.abc import Callable, Iterable, Mapping, Sequence
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final

from .const import (
    CONTROL_SETTINGS_REFRESH_SECONDS,
    FILTER_REFRESH_SECONDS,
    FLOW_REFRESH_SECONDS,
    OPERATING_HOURS_REFRESH_SECONDS,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    READ_GROUP_ENTITY_KEYS,
    STATUS_REFRESH_SECONDS,
    TEMPERATURE_REFRESH_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from .models import EMPTY_ROOM_STATE, RefreshPlan, RoomConfig, RoomState

__all__ = [
    "AIRFLOW_REFRESH_PLAN",
    "CONTROL_SETTINGS_REFRESH_PLAN",
    "IDLE_TICK_SECONDS",
    "JOB_GROUPS",
    "JOB_GROUPS_BY_KEY",
    "READ_GROUP_INTERVAL_SECONDS",
    "READ_GROUP_JOB_KEY",
    "SILENT_ROOM_POLL_SECONDS",
    "STARTUP_UNREAD_RETRY_SECONDS",
    "STARTUP_UNREAD_RETRY_WINDOW_SECONDS",
    "TRANSPORT_BACKOFF_AFTER_FAILURES",
    "TRANSPORT_BACKOFF_MAX_SECONDS",
    "TRANSPORT_BACKOFF_START_SECONDS",
    "UNREAD_GROUP_RETRY_SECONDS",
    "JobGroup",
    "PollJob",
    "PollScheduler",
    "backoff_seconds",
    "build_jobs",
    "next_tick_seconds",
    "room_needs_job",
    "select_due_job",
]

_LOGGER = logging.getLogger(__name__)

AIRFLOW_REFRESH_PLAN: Final = RefreshPlan.only(refresh_airflow=True)
CONTROL_SETTINGS_REFRESH_PLAN: Final = RefreshPlan.only(refresh_control_settings=True)

TRANSPORT_BACKOFF_AFTER_FAILURES: Final = 3
TRANSPORT_BACKOFF_START_SECONDS: Final = 5.0
TRANSPORT_BACKOFF_MAX_SECONDS: Final = 60.0
_MAX_BACKOFF_EXPONENT: Final = math.ceil(
    math.log2(TRANSPORT_BACKOFF_MAX_SECONDS / TRANSPORT_BACKOFF_START_SECONDS)
)
_MIN_SCHEDULER_RATE: Final = 0.1
# Every unanswered read costs several timeouts, so silent units are polled
# rarely to keep the shared bus free for the units that still respond.
SILENT_ROOM_POLL_SECONDS: Final = 60
# Fast retry of an unread group during the initial cold-cache startup window.
STARTUP_UNREAD_RETRY_SECONDS: Final = 15.0
STARTUP_UNREAD_RETRY_WINDOW_SECONDS: Final = 120.0
# First retry of a group that never answered after the startup window; later
# retries wait as long as the integration has been running, so extra reads stay few.
UNREAD_GROUP_RETRY_SECONDS: Final = 60.0
# Fallback wake-up for the degenerate case of a gateway without any poll job.
IDLE_TICK_SECONDS: Final = 60.0


@dataclass(frozen=True, slots=True)
class JobGroup:
    """One refresh group: which registers it covers and how often it runs."""

    key: str
    interval_seconds: int
    refresh_plan: RefreshPlan

    @property
    def entity_keys(self) -> frozenset[str]:
        """Return the entities whose values this job refreshes."""

        return frozenset().union(
            *(READ_GROUP_ENTITY_KEYS[group] for group in self.refresh_plan.read_groups())
        )


JOB_GROUPS: Final[tuple[JobGroup, ...]] = (
    JobGroup("flow", FLOW_REFRESH_SECONDS, AIRFLOW_REFRESH_PLAN),
    JobGroup("status", STATUS_REFRESH_SECONDS, RefreshPlan.only(refresh_status=True)),
    JobGroup("rf", STATUS_REFRESH_SECONDS, RefreshPlan.only(refresh_rf_diagnostics=True)),
    JobGroup(
        "temperature",
        TEMPERATURE_REFRESH_SECONDS,
        RefreshPlan.only(refresh_temperatures=True, refresh_environment=True),
    ),
    JobGroup(
        "filter",
        FILTER_REFRESH_SECONDS,
        RefreshPlan.only(refresh_filter=True),
    ),
    JobGroup(
        "hours",
        OPERATING_HOURS_REFRESH_SECONDS,
        RefreshPlan.only(refresh_operating_hours=True),
    ),
    JobGroup(
        "control_settings",
        CONTROL_SETTINGS_REFRESH_SECONDS,
        CONTROL_SETTINGS_REFRESH_PLAN,
    ),
)

JOB_GROUPS_BY_KEY: Final[Mapping[str, JobGroup]] = MappingProxyType(
    {job_group.key: job_group for job_group in JOB_GROUPS}
)

READ_GROUP_JOB_KEY: Final[Mapping[str, str]] = MappingProxyType(
    {
        group_key: job_group.key
        for job_group in JOB_GROUPS
        for group_key in job_group.refresh_plan.read_groups()
    }
)

READ_GROUP_INTERVAL_SECONDS: Final[Mapping[str, int]] = MappingProxyType(
    {
        group_key: job_group.interval_seconds
        for job_group in JOB_GROUPS
        for group_key in job_group.refresh_plan.read_groups()
    }
)


@dataclass(slots=True)
class PollJob:
    """One scheduled read job for one room and one refresh group."""

    key: str
    room_key: str
    refresh_plan: RefreshPlan
    interval_seconds: int
    next_due: float

    def never_read(
        self,
        room: RoomConfig,
        states: Mapping[str, RoomState],
        *,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> bool:
        """Return whether an expected group of this job has no successful read yet.

        Optional diagnostic groups only count when the job covers nothing else
        and the group has not been refused with a Modbus exception.
        """

        state = states.get(self.room_key, EMPTY_ROOM_STATE)
        groups = self.refresh_plan.read_groups_for(room, disabled_entities=disabled_entities)
        primary_groups = tuple(
            group_key for group_key in groups if group_key not in OPTIONAL_DIAGNOSTIC_READ_GROUPS
        )
        if primary_groups:
            return any(
                state.read_health_for(group_key).last_successful_read is None
                for group_key in primary_groups
            )
        return any(
            (health := state.read_health_for(group_key)).last_successful_read is None
            and (health.last_attempt is None or health.last_error_timed_out)
            for group_key in groups
        )

    def interval(
        self,
        *,
        elapsed_since_start: float,
        never_read: bool = False,
        room_silent: bool = False,
    ) -> float:
        """Return the job interval, shortened while unread and stretched while silent."""

        interval = float(self.interval_seconds)
        if never_read:
            if not room_silent and elapsed_since_start < STARTUP_UNREAD_RETRY_WINDOW_SECONDS:
                interval = min(interval, STARTUP_UNREAD_RETRY_SECONDS)
            else:
                interval = min(interval, max(UNREAD_GROUP_RETRY_SECONDS, elapsed_since_start))
        if room_silent:
            return max(interval, SILENT_ROOM_POLL_SECONDS)
        return interval


def room_needs_job(
    room: RoomConfig,
    group: JobGroup,
    *,
    disabled_entities: frozenset[str] = frozenset(),
) -> bool:
    """Return whether a room has any active read group a job group refreshes."""

    return bool(group.refresh_plan.read_groups_for(room, disabled_entities=disabled_entities))


def build_jobs(
    rooms: Sequence[RoomConfig],
    now: float,
    *,
    disabled_entities_by_room: Mapping[str, frozenset[str]] | None = None,
) -> list[PollJob]:
    """Return one job per room and group, staggered across the group interval."""

    disabled_map = disabled_entities_by_room or {}
    jobs: list[PollJob] = []
    for group in JOB_GROUPS:
        group_rooms = [
            room
            for room in rooms
            if room_needs_job(
                room, group, disabled_entities=disabled_map.get(room.key, frozenset())
            )
        ]
        if not group_rooms:
            continue
        # Without the spread a group would fire for every room at once.
        spacing = group.interval_seconds / len(group_rooms)
        jobs.extend(
            PollJob(
                key=group.key,
                room_key=room.key,
                refresh_plan=group.refresh_plan,
                interval_seconds=group.interval_seconds,
                next_due=now + (index * spacing),
            )
            for index, room in enumerate(group_rooms)
        )
    return jobs


def select_due_job(jobs: Iterable[PollJob], now: float) -> PollJob | None:
    """Return the job that has been due the longest, if any."""

    return min(
        (job for job in jobs if job.next_due <= now),
        key=operator.attrgetter("next_due"),
        default=None,
    )


def next_tick_seconds(
    jobs: Sequence[PollJob],
    *,
    startup_pending: bool,
    tick_seconds: float,
    now: float,
) -> float:
    """Return the delay until the next scheduler wake-up."""

    if not jobs:
        return IDLE_TICK_SECONDS
    earliest_due = now if startup_pending else min(job.next_due for job in jobs)
    return max(tick_seconds, earliest_due - now)


def backoff_seconds(consecutive_failures: int) -> float | None:
    """Return the gateway polling backoff delay for the current failure streak."""

    if consecutive_failures < TRANSPORT_BACKOFF_AFTER_FAILURES:
        return None
    exponent = min(
        consecutive_failures - TRANSPORT_BACKOFF_AFTER_FAILURES,
        _MAX_BACKOFF_EXPONENT,
    )
    return min(
        TRANSPORT_BACKOFF_MAX_SECONDS,
        TRANSPORT_BACKOFF_START_SECONDS * (2**exponent),
    )


def _tick_seconds(max_requests_per_second: float) -> float:
    """Return the minimum job-start spacing for a configured read request rate."""

    rate = (
        max_requests_per_second if math.isfinite(max_requests_per_second) else _MIN_SCHEDULER_RATE
    )
    return 1.0 / max(_MIN_SCHEDULER_RATE, rate)


class PollScheduler:
    """Own poll jobs, warmup interleaving, rate spacing, and gateway backoff."""

    def __init__(
        self,
        rooms: Sequence[RoomConfig],
        *,
        max_requests_per_second: float,
        now_fn: Callable[[], float] = time.monotonic,
        disabled_entities_by_room: Mapping[str, frozenset[str]] | None = None,
    ) -> None:
        self._now = now_fn
        self._started_at = self._now()
        # Jobs are precomputed once and then executed in a due-time round robin.
        self.jobs: list[PollJob] = build_jobs(
            rooms, self._started_at, disabled_entities_by_room=disabled_entities_by_room
        )
        self.startup_jobs: list[PollJob] | None = None
        self._startup_turn = True
        self.last_read_started: float | None = None
        self.tick_seconds = _tick_seconds(max_requests_per_second)
        self.consecutive_transport_failures = 0
        self.backoff_seconds: float | None = None

    def select_job(
        self,
        now: float,
        *,
        has_data: bool,
        allowed_keys: frozenset[str] | None = None,
    ) -> tuple[PollJob | None, bool]:
        """Warm up all groups while allowing already-read groups to refresh."""

        if self.startup_jobs is None and not has_data:
            self.startup_jobs = list(self.jobs)
        if self.read_spacing_remaining(now) > 0:
            return None, False
        if allowed_keys is not None:
            if self.startup_jobs:
                for index, candidate in enumerate(self.startup_jobs):
                    if candidate.key in allowed_keys:
                        return self.startup_jobs.pop(index), True
            return select_due_job((job for job in self.jobs if job.key in allowed_keys), now), False
        if self.startup_jobs:
            if self._startup_turn:
                self._startup_turn = False
                return self.startup_jobs.pop(0), True
            pending_ids = {id(job) for job in self.startup_jobs}
            due = select_due_job((job for job in self.jobs if id(job) not in pending_ids), now)
            if due is None:
                return self.startup_jobs.pop(0), True
            self._startup_turn = True
            return due, False
        return select_due_job(self.jobs, now), False

    def read_spacing_remaining(self, now: float | None = None) -> float:
        """Return how long the request-rate cap still blocks the next read."""

        if self.last_read_started is None:
            return 0.0
        current = self._now() if now is None else now
        return max(0.0, self.last_read_started + self.tick_seconds - current)

    def mark_read_started(self, now: float | None = None) -> None:
        """Record when the latest read job or optional read started."""

        self.last_read_started = self._now() if now is None else now

    def elapsed_since_start(self, now: float | None = None) -> float:
        """Return monotonic seconds elapsed since this scheduler was created."""

        current = self._now() if now is None else now
        return current - self._started_at

    def job_interval(
        self,
        job: PollJob,
        *,
        never_read: bool = False,
        room_silent: bool = False,
        now: float | None = None,
    ) -> float:
        """Return the job interval, shortened while unread and stretched while silent."""

        return job.interval(
            elapsed_since_start=self.elapsed_since_start(now),
            never_read=never_read,
            room_silent=room_silent,
        )

    def start_job(
        self,
        job: PollJob,
        now: float,
        *,
        room_silent: bool = False,
    ) -> float | None:
        """Advance ``job`` before running it and return the prior read-start stamp."""

        previous_read_started = self.last_read_started
        job.next_due = now + self.job_interval(job, room_silent=room_silent, now=now)
        self.last_read_started = now
        return previous_read_started

    def finish_job(
        self,
        job: PollJob,
        *,
        attempted: bool,
        quarantined: bool,
        startup: bool,
        never_read: bool,
        was_silent: bool,
        room_silent: bool,
        completed_at: float | None = None,
        recovery_delay: float = TRANSPORT_READ_RECOVERY_SECONDS,
    ) -> None:
        """Adjust job due times after one poll job completes."""

        finished_at = self._now() if completed_at is None else completed_at
        if not attempted and quarantined:
            job.next_due = min(job.next_due, finished_at + max(0.0, recovery_delay))
        elif startup or never_read:
            job.next_due = finished_at + self.job_interval(
                job,
                never_read=never_read,
                room_silent=room_silent,
                now=finished_at,
            )
        if was_silent and not room_silent:
            self.restore_room_cadence(job.room_key, finished_at)

    def restore_room_cadence(self, room_key: str, now: float | None = None) -> bool:
        """Clamp stretched jobs of a unit that just recovered from silence."""

        current = self._now() if now is None else now
        changed = False
        for room_job in self.jobs:
            if room_job.room_key == room_key:
                due_at = current + room_job.interval_seconds
                if room_job.next_due > due_at:
                    room_job.next_due = due_at
                    changed = True
        return changed

    def reschedule_readback_job(
        self,
        room_key: str,
        refresh_plan: RefreshPlan,
        delay: float = TRANSPORT_READ_RECOVERY_SECONDS,
    ) -> bool:
        """Move a skipped readback's poll job earlier; return whether it moved."""

        due_at = self._now() + max(0.0, delay)
        changed = False
        for job in self.jobs:
            if (
                job.room_key == room_key
                and job.refresh_plan == refresh_plan
                and job.next_due > due_at
            ):
                job.next_due = due_at
                changed = True
        return changed

    def enable_job(
        self,
        room: RoomConfig,
        group: JobGroup,
        *,
        due_now: bool = True,
        disabled_entities: frozenset[str] = frozenset(),
    ) -> bool:
        """Ensure ``group`` is scheduled for ``room`` and optionally move it due now."""

        if not room_needs_job(room, group, disabled_entities=disabled_entities):
            return False
        now = self._now()
        for job in self.jobs:
            if job.room_key == room.key and job.key == group.key:
                if due_now and job.next_due > now:
                    job.next_due = now
                    return True
                return False
        self.jobs.append(
            PollJob(
                key=group.key,
                room_key=room.key,
                refresh_plan=group.refresh_plan,
                interval_seconds=group.interval_seconds,
                next_due=now if due_now else now + group.interval_seconds,
            )
        )
        return True

    def remove_job(self, room_key: str, group_key: str) -> bool:
        """Remove any scheduled poll job for ``(room_key, group_key)``."""

        before = len(self.jobs)
        self.jobs = [
            job for job in self.jobs if not (job.room_key == room_key and job.key == group_key)
        ]
        if self.startup_jobs is not None:
            self.startup_jobs = [
                job
                for job in self.startup_jobs
                if not (job.room_key == room_key and job.key == group_key)
            ]
        return len(self.jobs) != before

    def remove_room_jobs(self, room_key: str) -> bool:
        """Remove all scheduled poll jobs for one room (e.g. after unbinding on the gateway)."""

        before = len(self.jobs)
        self.jobs = [job for job in self.jobs if job.room_key != room_key]
        if self.startup_jobs is not None:
            self.startup_jobs = [job for job in self.startup_jobs if job.room_key != room_key]
        return len(self.jobs) != before

    def next_tick_delay(
        self,
        optional_due_fn: Callable[[float, float], float] | None = None,
        *,
        allowed_keys: frozenset[str] | None = None,
    ) -> float | None:
        """Return the delay until the next wake-up, or ``None`` during backoff."""

        if self.backoff_seconds is not None:
            return None
        active_jobs = (
            [job for job in self.jobs if job.key in allowed_keys]
            if allowed_keys is not None
            else self.jobs
        )
        startup_pending = (
            any(job.key in allowed_keys for job in self.startup_jobs)
            if (self.startup_jobs and allowed_keys is not None)
            else bool(self.startup_jobs)
        )
        seconds = next_tick_seconds(
            active_jobs,
            startup_pending=startup_pending,
            tick_seconds=self.tick_seconds,
            now=self._now(),
        )
        if optional_due_fn is None:
            return seconds
        return optional_due_fn(seconds, self.tick_seconds)

    def on_transport_success(self) -> bool:
        """Reset failure tracking; return whether an active backoff ended."""

        self.consecutive_transport_failures = 0
        if self.backoff_seconds is None:
            return False
        self.backoff_seconds = None
        _LOGGER.debug("Meltem gateway reachable again, resuming normal polling rate")
        return True

    def on_transport_failure(self) -> float | None:
        """Record a transport failure; return the new backoff delay if it changed."""

        self.consecutive_transport_failures += 1
        seconds = backoff_seconds(self.consecutive_transport_failures)
        if seconds is None or seconds == self.backoff_seconds:
            return None
        if self.backoff_seconds is None:
            _LOGGER.debug(
                "Backing off Meltem gateway polling to %.0f s after %s consecutive "
                "transport failures",
                seconds,
                self.consecutive_transport_failures,
            )
        else:
            _LOGGER.debug(
                "Increasing Meltem gateway polling backoff to %.0f s after %s "
                "consecutive transport failures",
                seconds,
                self.consecutive_transport_failures,
            )
        self.backoff_seconds = seconds
        return seconds

    def update_request_rate(self, max_requests_per_second: float) -> bool:
        """Update the tick spacing; return whether polling is not backed off."""

        self.tick_seconds = _tick_seconds(max_requests_per_second)
        return self.backoff_seconds is None
