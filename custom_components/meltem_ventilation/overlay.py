"""Optimistic display of a pending write until the gateway confirms it."""

from __future__ import annotations

import operator
import time
from collections.abc import Callable
from dataclasses import dataclass
from datetime import datetime
from functools import partial

from homeassistant.core import CALLBACK_TYPE, HassJob, HassJobType, HomeAssistant, callback
from homeassistant.helpers.event import async_call_later

from .models import EMPTY_ROOM_STATE, ReadHealth, RoomState
from .read_health import read_since

__all__ = [
    "OptimisticOverlay",
]


@dataclass(frozen=True, slots=True)
class _OverlayEntry[T]:
    """One pending optimistic value with its expiry and read-health baseline."""

    value: T
    expires_at: float
    # Read health of each read group when the value was set. Reads and
    # writes share the gateway lock, so only a later read changes it.
    baseline: tuple[ReadHealth, ...]
    cancel_expiry: CALLBACK_TYPE
    token: object


class OptimisticOverlay[T, C = T]:
    """Pending write shown until the gateway confirms it or the window expires.

    Writes settle slowly, so without this the UI would jump back to the old
    value for a few seconds after every user action. ``C`` is the type of the
    confirmed value a readback reports.
    """

    def __init__(
        self,
        hass: HomeAssistant,
        ttl_seconds: float,
        on_change: Callable[[str], None],
        matches: Callable[[C, T], bool] = operator.eq,
        *,
        read_groups: tuple[str, ...],
        state_fn: Callable[[str], RoomState | None],
        read_since_fn: Callable[[RoomState, tuple[ReadHealth, ...]], bool] | None = None,
    ) -> None:
        self._hass = hass
        self._ttl_seconds = ttl_seconds
        self._on_change = on_change
        self._matches = matches
        self._read_groups = read_groups
        self._state_fn = state_fn
        self._read_since_fn = read_since_fn
        self._entries: dict[str, _OverlayEntry[T]] = {}

    def __contains__(self, room_key: str) -> bool:
        return room_key in self._entries

    def set(self, room_key: str, value: T, *, notify: bool = True) -> None:
        """Record a pending value for ``room_key`` and schedule its expiry timer."""

        self._drop_entry(room_key)
        state = self._state_fn(room_key) or EMPTY_ROOM_STATE
        baseline = tuple(state.read_health_for(group_key) for group_key in self._read_groups)
        token = object()
        # The UI has to drop the pending value even if no poll follows.
        cancel_expiry = async_call_later(
            self._hass,
            self._ttl_seconds,
            HassJob(
                partial(self._expire, room_key, token),
                f"Meltem optimistic overlay expiry ({room_key})",
                job_type=HassJobType.Callback,
                cancel_on_shutdown=True,
            ),
        )
        self._entries[room_key] = _OverlayEntry(
            value=value,
            expires_at=time.monotonic() + self._ttl_seconds,
            baseline=baseline,
            cancel_expiry=cancel_expiry,
            token=token,
        )
        if notify:
            self._on_change(room_key)

    def clear(self, room_key: str, *, notify: bool = True) -> None:
        """Drop any pending value for ``room_key`` and optionally notify listeners."""

        if self._drop_entry(room_key) and notify:
            self._on_change(room_key)

    def active(self, room_key: str, state: RoomState | None, confirmed: C | None) -> T | None:
        """Return the pending value, or ``None`` once expired or confirmed by a fresh read."""

        entry = self._entries.get(room_key)
        if entry is None or self._is_settled(entry, state, confirmed):
            return None
        return entry.value

    def settle(self, room_key: str, state: RoomState | None, confirmed: C | None) -> bool:
        """Drop the pending value when expired or confirmed by a fresh post-write read."""

        entry = self._entries.get(room_key)
        if entry is None or not self._is_settled(entry, state, confirmed):
            return False
        self._drop_entry(room_key)
        return True

    def prune_expired(self) -> tuple[str, ...]:
        """Drop all entries whose monotonic TTL has elapsed and cancel their timers."""

        now = time.monotonic()
        expired = tuple(
            room_key for room_key, entry in self._entries.items() if now >= entry.expires_at
        )
        for room_key in expired:
            self._drop_entry(room_key)
        return expired

    def shutdown(self) -> None:
        """Cancel all expiry timers and drop every pending value."""

        entries = tuple(self._entries.values())
        self._entries.clear()
        for entry in entries:
            entry.cancel_expiry()

    def _is_settled(
        self, entry: _OverlayEntry[T], state: RoomState | None, confirmed: C | None
    ) -> bool:
        return time.monotonic() >= entry.expires_at or (
            state is not None
            and confirmed is not None
            and self._matches(confirmed, entry.value)
            and self._read_since(entry, state)
        )

    def _read_since(self, entry: _OverlayEntry[T], state: RoomState) -> bool:
        if self._read_since_fn is not None:
            return self._read_since_fn(state, entry.baseline)
        return any(
            read_since(state, group_key, group_baseline)
            for group_key, group_baseline in zip(self._read_groups, entry.baseline, strict=True)
        )

    def _drop_entry(self, room_key: str) -> bool:
        entry = self._entries.pop(room_key, None)
        if entry is None:
            return False
        entry.cancel_expiry()
        return True

    @callback
    def _expire(self, room_key: str, token: object, _now: datetime) -> None:
        entry = self._entries.get(room_key)
        if entry is not None and entry.token is token:
            del self._entries[room_key]
            self._on_change(room_key)
