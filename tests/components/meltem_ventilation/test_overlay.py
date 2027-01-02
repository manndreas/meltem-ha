"""Tests for optimistic pending write overlays."""

from __future__ import annotations

import operator
from datetime import datetime, timedelta
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from homeassistant.core import CALLBACK_TYPE, HassJob, HomeAssistant
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.meltem_ventilation.levels import LevelPair, levels_reached
from custom_components.meltem_ventilation.models import ReadHealth, RoomState
from custom_components.meltem_ventilation.overlay import OptimisticOverlay
from custom_components.meltem_ventilation.read_health import read_since

_TTL = 15.0


def _fresh_state(
    *groups: str,
    at: datetime,
    monotonic: float,
    preset_mode: str | None = None,
    intensive_active: bool | None = None,
) -> RoomState:
    health = ReadHealth(
        last_attempt=at,
        last_successful_read=at,
        last_success_monotonic=monotonic,
    )
    return RoomState(
        preset_mode=preset_mode,
        intensive_active=intensive_active,
        group_read_health=tuple((group, health) for group in sorted(groups)),
    )


def test_set_active_and_settle_require_a_fresh_post_write_read(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    now = dt_util.utcnow()
    states: dict[str, RoomState] = {
        "unit_1": _fresh_state("flow_control", at=now, monotonic=clock.now, preset_mode="high")
    }
    changes: list[str] = []
    overlay = OptimisticOverlay[str](
        hass,
        _TTL,
        changes.append,
        read_groups=("flow_control",),
        state_fn=states.get,
    )

    assert overlay.active("unit_1", states["unit_1"], "high") is None
    assert overlay.settle("unit_1", states["unit_1"], "high") is False

    overlay.set("unit_1", "high")
    assert "unit_1" in overlay
    assert changes == ["unit_1"]

    # None state, None confirmed, mismatched value, and pre-write cached match stay pending.
    assert overlay.active("unit_1", None, "high") == "high"
    assert overlay.active("unit_1", states["unit_1"], None) == "high"
    assert overlay.active("unit_1", states["unit_1"], "low") == "high"
    assert overlay.active("unit_1", states["unit_1"], "high") == "high"
    assert overlay.settle("unit_1", states["unit_1"], "high") is False

    # A failed read after set does not settle the overlay either.
    failed = states["unit_1"].with_read_health(
        "flow_control",
        states["unit_1"].read_health_for("flow_control").failed(now + timedelta(seconds=1), "err"),
    )
    assert overlay.active("unit_1", failed, "high") == "high"
    assert overlay.settle("unit_1", failed, "high") is False

    # A fresh post-write read with a mismatch stays pending.
    clock.now += 1.0
    mismatched = _fresh_state(
        "flow_control", at=now + timedelta(seconds=1), monotonic=clock.now, preset_mode="low"
    )
    assert overlay.active("unit_1", mismatched, "low") == "high"
    assert overlay.settle("unit_1", mismatched, "low") is False

    # A fresh post-write matching read hides the pending value without mutating _entries.
    clock.now += 1.0
    confirmed = _fresh_state(
        "flow_control", at=now + timedelta(seconds=2), monotonic=clock.now, preset_mode="high"
    )
    assert overlay.active("unit_1", confirmed, "high") is None
    assert "unit_1" in overlay

    # settle drops the entry and returns True once, then False afterwards.
    assert overlay.settle("unit_1", confirmed, "high") is True
    assert "unit_1" not in overlay
    assert overlay.settle("unit_1", confirmed, "high") is False
    overlay.shutdown()


def test_clear_notifies_only_when_present_and_requested(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    changes: list[str] = []
    overlay = OptimisticOverlay[bool](
        hass,
        _TTL,
        changes.append,
        matches=operator.is_,
        read_groups=("intensive",),
        state_fn=lambda _room: None,
    )

    overlay.clear("unit_1")
    assert changes == []

    overlay.set("unit_1", True)
    overlay.clear("unit_1", notify=False)
    assert "unit_1" not in overlay
    assert changes == ["unit_1"]

    overlay.set("unit_1", False)
    overlay.clear("unit_1")
    assert "unit_1" not in overlay
    assert changes == ["unit_1", "unit_1", "unit_1"]

    overlay.set("unit_1", True, notify=False)
    assert "unit_1" in overlay
    assert changes == ["unit_1", "unit_1", "unit_1"]
    overlay.shutdown()


async def test_timer_expiry_drops_entry_and_notifies(hass: HomeAssistant) -> None:
    changes: list[str] = []
    overlay = OptimisticOverlay[str](
        hass,
        _TTL,
        changes.append,
        read_groups=("flow_control",),
        state_fn=lambda _room: None,
    )

    overlay.set("unit_1", "high")
    changes.clear()

    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=_TTL + 1))
    await hass.async_block_till_done()

    assert "unit_1" not in overlay
    assert overlay.active("unit_1", RoomState(), None) is None
    assert changes == ["unit_1"]


async def test_settle_drops_expired_entry_and_cancels_redundant_timer(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    changes: list[str] = []
    overlay = OptimisticOverlay[str](
        hass,
        _TTL,
        changes.append,
        read_groups=("flow_control",),
        state_fn=lambda _room: None,
    )

    overlay.set("unit_1", "high")
    changes.clear()

    # Monotonic clock passes TTL before the scheduled timer callback runs.
    clock.now += _TTL
    assert overlay.active("unit_1", RoomState(), "low") is None
    assert "unit_1" in overlay

    # settle drops the expired entry even without a matching read and cancels its timer.
    assert overlay.settle("unit_1", None, None) is True
    assert "unit_1" not in overlay

    async_fire_time_changed(hass, dt_util.utcnow() + timedelta(seconds=_TTL + 1))
    await hass.async_block_till_done()
    assert changes == []


def test_stale_expiry_callback_does_not_evict_replacement_or_cleared_entry(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    scheduled: list[HassJob[[datetime], None]] = []
    cancelled: list[int] = []

    def _fake_call_later(
        _hass: HomeAssistant,
        _delay: float,
        job: HassJob[[datetime], None],
    ) -> CALLBACK_TYPE:
        index = len(scheduled)
        scheduled.append(job)
        return lambda: cancelled.append(index)

    changes: list[str] = []
    overlay = OptimisticOverlay[str](
        hass,
        _TTL,
        changes.append,
        read_groups=("flow_control",),
        state_fn=lambda _room: None,
    )

    with patch(
        "custom_components.meltem_ventilation.overlay.async_call_later",
        side_effect=_fake_call_later,
    ):
        overlay.set("unit_1", "low")
        overlay.set("unit_1", "high")

    assert cancelled == [0]
    assert len(scheduled) == 2
    changes.clear()

    # Firing the superseded timer callback must leave the replacement untouched.
    scheduled[0].target(dt_util.utcnow())
    assert "unit_1" in overlay
    assert overlay.active("unit_1", RoomState(), None) == "high"
    assert changes == []

    # After clear, firing the second callback is also a silent no-op.
    overlay.clear("unit_1", notify=False)
    assert cancelled == [0, 1]
    scheduled[1].target(dt_util.utcnow())
    assert changes == []


def test_custom_matcher_and_read_since_fn(hass: HomeAssistant, clock: SimpleNamespace) -> None:
    now = dt_util.utcnow()
    states: dict[str, RoomState] = {
        "unit_1": _fresh_state("flow_control", "flow", at=now, monotonic=clock.now)
    }
    overlay = OptimisticOverlay[tuple[int, int], LevelPair](
        hass,
        _TTL,
        lambda _room: None,
        matches=levels_reached,
        read_groups=("flow_control", "flow"),
        state_fn=states.get,
        read_since_fn=lambda state, baselines: read_since(state, "flow_control", baselines[0]),
    )

    overlay.set("unit_1", (60, 40))

    # Updating only "flow" does not satisfy the custom flow_control-only predicate.
    clock.now += 1.0
    flow_only = states["unit_1"].with_read_health(
        "flow",
        ReadHealth(
            last_attempt=now + timedelta(seconds=1),
            last_successful_read=now + timedelta(seconds=1),
            last_success_monotonic=clock.now,
        ),
    )
    assert overlay.active("unit_1", flow_only, (59, 41)) == (60, 40)
    assert overlay.settle("unit_1", flow_only, (59, 41)) is False

    # Updating "flow_control" settles within LEVEL_CONFIRM_TOLERANCE.
    clock.now += 1.0
    fc_updated = states["unit_1"].with_read_health(
        "flow_control",
        ReadHealth(
            last_attempt=now + timedelta(seconds=2),
            last_successful_read=now + timedelta(seconds=2),
            last_success_monotonic=clock.now,
        ),
    )
    assert overlay.active("unit_1", fc_updated, (59, 41)) is None
    assert overlay.settle("unit_1", fc_updated, (59, 41)) is True
    overlay.shutdown()


def test_shutdown_cancels_all_timers_without_notifying(hass: HomeAssistant) -> None:
    cancelled: list[str] = []

    def _fake_call_later(
        _hass: HomeAssistant,
        _delay: float,
        job: HassJob[[datetime], None],
    ) -> CALLBACK_TYPE:
        name = job.name or ""
        return lambda: cancelled.append(name)

    changes: list[str] = []
    overlay = OptimisticOverlay[str](
        hass,
        _TTL,
        changes.append,
        read_groups=("flow_control",),
        state_fn=lambda _room: None,
    )

    with patch(
        "custom_components.meltem_ventilation.overlay.async_call_later",
        side_effect=_fake_call_later,
    ):
        overlay.set("unit_1", "low")
        overlay.set("unit_2", "high")

    changes.clear()
    overlay.shutdown()

    assert "unit_1" not in overlay
    assert "unit_2" not in overlay
    assert len(cancelled) == 2
    assert changes == []

    # Calling shutdown when already empty is a no-op.
    overlay.shutdown()
    assert len(cancelled) == 2


@pytest.mark.parametrize("confirmed", [1, 0])
def test_identity_matcher_distinguishes_bool_from_int(
    hass: HomeAssistant, clock: SimpleNamespace, confirmed: int
) -> None:
    now = dt_util.utcnow()
    overlay = OptimisticOverlay[bool, object](
        hass,
        _TTL,
        lambda _room: None,
        matches=operator.is_,
        read_groups=("intensive",),
        state_fn=lambda _room: None,
    )
    overlay.set("unit_1", bool(confirmed))

    fresh = _fresh_state("intensive", at=now, monotonic=clock.now)
    assert overlay.active("unit_1", fresh, confirmed) is bool(confirmed)
    assert overlay.settle("unit_1", fresh, confirmed) is False
    overlay.shutdown()


def test_prune_expired_drops_only_elapsed_entries_and_cancels_timers(
    hass: HomeAssistant, clock: SimpleNamespace
) -> None:
    cancelled: list[str] = []

    def _fake_call_later(
        _hass: HomeAssistant,
        _delay: float,
        job: HassJob[[datetime], None],
    ) -> CALLBACK_TYPE:
        name = job.name or ""
        return lambda: cancelled.append(name)

    overlay = OptimisticOverlay[str](
        hass,
        _TTL,
        lambda _room: None,
        read_groups=("flow_control",),
        state_fn=lambda _room: None,
    )
    with patch(
        "custom_components.meltem_ventilation.overlay.async_call_later",
        side_effect=_fake_call_later,
    ):
        overlay.set("unit_1", "low")
        clock.now += 5.0
        overlay.set("unit_2", "high")

    clock.now += _TTL - 4.0
    assert overlay.prune_expired() == ("unit_1",)
    assert "unit_1" not in overlay
    assert "unit_2" in overlay
    assert len(cancelled) == 1
    assert overlay.prune_expired() == ()
    overlay.shutdown()
