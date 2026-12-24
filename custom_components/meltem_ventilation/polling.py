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

from .const import (
    CONTROL_SETTINGS_REFRESH_SECONDS,
    FILTER_REFRESH_SECONDS,
    FLOW_REFRESH_SECONDS,
    OPERATING_HOURS_REFRESH_SECONDS,
    OPTIONAL_DIAGNOSTIC_READ_GROUPS,
    READ_GROUP_ENTITY_KEYS,
    STATUS_REFRESH_SECONDS,
    TEMPERATURE_REFRESH_SECONDS,
)
from .models import EMPTY_ROOM_STATE, RefreshPlan, RoomConfig, RoomState

_LOGGER = logging.getLogger(__name__)

AIRFLOW_REFRESH_PLAN = RefreshPlan.only(refresh_airflow=True)
CONTROL_SETTINGS_REFRESH_PLAN = RefreshPlan.only(refresh_control_settings=True)

TRANSPORT_BACKOFF_AFTER_FAILURES = 3
TRANSPORT_BACKOFF_START_SECONDS = 5.0
TRANSPORT_BACKOFF_MAX_SECONDS = 60.0
# Every unanswered read costs several timeouts, so silent units are polled
# rarely to keep the shared bus free for the units that still respond.
SILENT_ROOM_POLL_SECONDS = 60
# First retry of a group that never answered; later retries wait as long as
# the integration has been running, so the extra reads stay few.
UNREAD_GROUP_RETRY_SECONDS = 60.0
# Fallback wake-up for the degenerate case of a gateway without any poll job.
IDLE_TICK_SECONDS = 60.0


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


JOB_GROUPS: tuple[JobGroup, ...] = (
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

READ_GROUP_INTERVAL_SECONDS: dict[str, int] = {
    group_key: job_group.interval_seconds
    for job_group in JOB_GROUPS
    for group_key in job_group.refresh_plan.read_groups()
}


@dataclass(slots=True)
class PollJob:
    """One scheduled read job for one room and one refresh group."""

    key: str
    room_key: str
    refresh_plan: RefreshPlan
    interval_seconds: int
    next_due: float

    def never_read(self, room: RoomConfig, states: Mapping[str, RoomState]) -> bool:
        """Return whether a group of this job has no successful read yet."""

        state = states.get(self.room_key, EMPTY_ROOM_STATE)
        groups = tuple(
            group_key
            for group_key in self.refresh_plan.read_groups()
            if room.supports_any(READ_GROUP_ENTITY_KEYS[group_key])
        )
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
        """Return the job interval, stretched while its unit stays silent."""

        interval = float(self.interval_seconds)
        if never_read:
            interval = min(interval, max(UNREAD_GROUP_RETRY_SECONDS, elapsed_since_start))
        if room_silent:
            return max(interval, SILENT_ROOM_POLL_SECONDS)
        return interval


def room_needs_job(room: RoomConfig, group: JobGroup) -> bool:
    """Return whether a room has any entity a job group refreshes."""

    return room.supports_any(group.entity_keys)


def build_jobs(rooms: Sequence[RoomConfig], now: float) -> list[PollJob]:
    """Return one job per room and group, staggered across the group interval."""

    jobs: list[PollJob] = []
    for group in JOB_GROUPS:
        group_rooms = [room for room in rooms if room_needs_job(room, group)]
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
        math.ceil(math.log2(TRANSPORT_BACKOFF_MAX_SECONDS / TRANSPORT_BACKOFF_START_SECONDS)),
    )
    return min(
        TRANSPORT_BACKOFF_MAX_SECONDS,
        float(TRANSPORT_BACKOFF_START_SECONDS * (2**exponent)),
    )


class PollScheduler:
    """Own poll jobs, warmup interleaving, rate spacing, and gateway backoff."""

    def __init__(
        self,
        rooms: Sequence[RoomConfig],
        *,
        max_requests_per_second: float,
        now_fn: Callable[[], float] = time.monotonic,
    ) -> None:
        self._now = now_fn
        self._started_at = self._now()
        # Jobs are precomputed once and then executed in a due-time round robin.
        self.jobs: list[PollJob] = build_jobs(rooms, self._started_at)
        self.startup_jobs: list[PollJob] | None = None
        self._startup_turn = True
        self.last_read_started: float | None = None
        self.tick_seconds = 1.0 / max(0.1, max_requests_per_second)
        self.consecutive_transport_failures = 0
        self.backoff_seconds: float | None = None

    def select_job(self, now: float, *, has_data: bool) -> tuple[PollJob | None, bool]:
        """Warm up all groups while allowing already-read groups to refresh."""

        if self.startup_jobs is None and not has_data:
            self.startup_jobs = list(self.jobs)
        if self.read_spacing_remaining(now) > 0:
            return None, False
        if self.startup_jobs:
            due = select_due_job((job for job in self.jobs if job not in self.startup_jobs), now)
            if due is None or self._startup_turn:
                self._startup_turn = False
                return self.startup_jobs.pop(0), True
            self._startup_turn = True
            return due, False
        return select_due_job(self.jobs, now), False

    def read_spacing_remaining(self, now: float | None = None) -> float:
        """Return how long the request-rate cap still blocks the next read."""

        if self.last_read_started is None:
            return 0.0
        current = self._now() if now is None else now
        return self.last_read_started + self.tick_seconds - current

    def mark_read_started(self, now: float | None = None) -> None:
        """Record when the latest read job or optional read started."""

        self.last_read_started = self._now() if now is None else now

    def elapsed_since_start(self) -> float:
        """Return monotonic seconds elapsed since this scheduler was created."""

        return self._now() - self._started_at

    def job_interval(
        self,
        job: PollJob,
        *,
        never_read: bool = False,
        room_silent: bool = False,
    ) -> float:
        """Return the job interval, stretched while its unit stays silent."""

        return job.interval(
            elapsed_since_start=self.elapsed_since_start(),
            never_read=never_read,
            room_silent=room_silent,
        )

    def restore_room_cadence(self, room_key: str, now: float) -> None:
        """Clamp stretched jobs of a unit that just recovered from silence."""

        for room_job in self.jobs:
            if room_job.room_key == room_key:
                room_job.next_due = min(room_job.next_due, now + room_job.interval_seconds)

    def reschedule_readback_job(
        self,
        room_key: str,
        refresh_plan: RefreshPlan,
        delay: float,
    ) -> bool:
        """Move a skipped readback's poll job earlier; return whether it moved."""

        due_at = self._now() + delay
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

    def next_tick_delay(self, optional_due_fn: Callable[[float, float], float]) -> float | None:
        """Return the delay until the next wake-up, or ``None`` during backoff."""

        if self.backoff_seconds is not None:
            return None
        seconds = next_tick_seconds(
            self.jobs,
            startup_pending=bool(self.startup_jobs),
            tick_seconds=self.tick_seconds,
            now=self._now(),
        )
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

        self.tick_seconds = 1.0 / max(0.1, max_requests_per_second)
        return self.backoff_seconds is None
