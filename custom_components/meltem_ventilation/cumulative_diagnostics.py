"""Persistent counters for cumulative Meltem communication diagnostics."""

from __future__ import annotations

import logging
import time
from collections.abc import Callable, Mapping
from types import MappingProxyType
from typing import Any, Final, Literal

from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .coercion import is_strict_int, normalize_iso_utc
from .const import DOMAIN
from .device.transport import RequestOutcome

__all__ = [
    "REQUEST_FAILURE_CATEGORIES",
    "SAVE_DELAY_SECONDS",
    "SAVE_INTERVAL_SECONDS",
    "STORAGE_KEY_PREFIX",
    "STORAGE_VERSION",
    "WRITE_ISSUE_CATEGORIES",
    "CumulativeDiagnostics",
    "ReadFailureCounters",
    "RequestFailureCategory",
    "WriteIssueCategory",
    "WriteIssueCounters",
]

_LOGGER = logging.getLogger(__name__)

type RequestFailureCategory = Literal["no_answer", "modbus_exception", "other"]
type WriteIssueCategory = Literal["send_failure", "readback_mismatch", "unconfirmed"]
type ReadFailureCounters = dict[str, dict[str, int]]
type WriteIssueCounters = dict[str, dict[str, dict[str, int]]]

STORAGE_VERSION: Final = 1
STORAGE_KEY_PREFIX: Final = f"{DOMAIN}_cumulative_diagnostics"
SAVE_DELAY_SECONDS: Final = 10.0
SAVE_INTERVAL_SECONDS: Final = 60.0
REQUEST_FAILURE_CATEGORIES: Final[tuple[RequestFailureCategory, ...]] = (
    "no_answer",
    "modbus_exception",
    "other",
)
WRITE_ISSUE_CATEGORIES: Final[Mapping[str, WriteIssueCategory]] = MappingProxyType(
    {
        "failed": "send_failure",
        "mismatch": "readback_mismatch",
        "unconfirmed": "unconfirmed",
    }
)


class CumulativeDiagnostics:
    """Track diagnostics for one config entry and persist them in HA storage."""

    def __init__(self, store: Store[dict[str, Any]], stored: Mapping[str, Any] | None) -> None:
        self._store = store
        self._last_save_scheduled_at: float | None = None
        self._save_pending = False
        self._closed = False
        self._reset_listeners: dict[object, Callable[[], None]] = {}
        data = stored if isinstance(stored, Mapping) else {}
        self._period_started_at = self._valid_timestamp(data.get("period_started_at"))

        transport = data.get("transport")
        if not isinstance(transport, Mapping):
            transport = {}
        stored_failures = transport.get("request_failures")
        if not isinstance(stored_failures, Mapping):
            stored_failures = {}
        self._request_failures: dict[RequestFailureCategory, int] = {
            category: _count(stored_failures.get(category))
            for category in REQUEST_FAILURE_CATEGORIES
        }
        self._request_attempts = max(
            _count(transport.get("request_attempts")),
            sum(self._request_failures.values()),
        )
        self._link_recycles = _count(transport.get("link_recycles"))
        self._read_failures: ReadFailureCounters = _load_counter_groups(data.get("read_failures"))
        self._write_issues: WriteIssueCounters = _load_mapping(
            data.get("write_issues"), _load_counter_groups
        )

    @staticmethod
    def _create_store(hass: HomeAssistant, entry_id: str) -> Store[dict[str, Any]]:
        return Store(hass, STORAGE_VERSION, f"{STORAGE_KEY_PREFIX}_{entry_id}")

    @classmethod
    async def async_create(cls, hass: HomeAssistant, entry_id: str) -> CumulativeDiagnostics:
        """Load persisted counters, tolerating missing or malformed stored data."""

        store = cls._create_store(hass, entry_id)
        try:
            stored = await store.async_load()
        except Exception:
            _LOGGER.exception("Could not load cumulative Meltem diagnostics; starting a new period")
            stored = None
        if stored is not None and not isinstance(stored, Mapping):
            _LOGGER.warning("Ignoring malformed cumulative Meltem diagnostics")
            stored = None
        return cls(store, stored)

    @classmethod
    async def async_remove(cls, hass: HomeAssistant, entry_id: str) -> None:
        """Remove the persisted counters when their config entry is deleted."""

        await cls._create_store(hass, entry_id).async_remove()

    @property
    def period_started_at(self) -> str:
        """Return the start of the persisted counter period in UTC."""

        return self._period_started_at

    @property
    def request_attempts(self) -> int:
        return self._request_attempts

    @property
    def request_failures(self) -> int:
        return sum(self._request_failures.values())

    @property
    def successful_attempts(self) -> int:
        return max(0, self._request_attempts - self.request_failures)

    @property
    def link_recycles(self) -> int:
        return self._link_recycles

    @property
    def failed_read_groups(self) -> int:
        return sum(
            count for room_groups in self._read_failures.values() for count in room_groups.values()
        )

    @property
    def write_issues(self) -> int:
        return sum(
            count
            for room_categories in self._write_issues.values()
            for write_keys in room_categories.values()
            for count in write_keys.values()
        )

    def record_request(self, outcome: RequestOutcome) -> None:
        """Record one completed transport attempt, including retries."""

        if self._closed:
            return
        self._request_attempts += 1
        if outcome != "success":
            category: RequestFailureCategory = (
                outcome if outcome in self._request_failures else "other"
            )
            self._request_failures[category] += 1
        self._schedule_save()

    def record_link_recycle(self) -> None:
        """Record one forced transport-link recycle."""

        if self._closed:
            return
        self._link_recycles += 1
        self._schedule_save()

    def record_read_failure(self, room_key: str, group_key: str) -> None:
        """Record one failed room read group after its retry policy completed."""

        if self._closed:
            return
        groups = self._read_failures.setdefault(room_key, {})
        groups[group_key] = groups.get(group_key, 0) + 1
        self._schedule_save()

    def record_write_issue(self, room_key: str, write_key: str, status: str) -> None:
        """Record one first-seen problematic command outcome."""

        if self._closed:
            return
        category = WRITE_ISSUE_CATEGORIES.get(status)
        if category is None:
            return
        commands = self._write_issues.setdefault(room_key, {}).setdefault(category, {})
        commands[write_key] = commands.get(write_key, 0) + 1
        self._schedule_save()

    def sensor_value(self, key: str) -> int:
        """Return a cumulative total for a diagnostic sensor key."""

        match key:
            case "gateway_modbus_attempts_total":
                return self._request_attempts
            case "gateway_modbus_failures_total":
                return self.request_failures
            case "gateway_link_recycles_total":
                return self._link_recycles
            case "gateway_failed_read_groups_total":
                return self.failed_read_groups
            case "gateway_write_issues_total":
                return self.write_issues
            case _:
                raise KeyError(key)

    def sensor_attributes(self, key: str) -> dict[str, object]:
        """Return the breakdown and period metadata for a diagnostic sensor."""

        attributes: dict[str, object] = {"period_started_at": self._period_started_at}
        match key:
            case "gateway_modbus_attempts_total" | "gateway_modbus_failures_total":
                attributes["failures_by_category"] = dict(self._request_failures)
                attributes["successful_attempts"] = self.successful_attempts
            case "gateway_failed_read_groups_total":
                attributes["by_room_and_group"] = _copy_counter_groups(self._read_failures)
            case "gateway_write_issues_total":
                attributes["by_room_category_and_command"] = _copy_write_issues(self._write_issues)
            case _:
                pass
        return attributes

    def diagnostics(self) -> dict[str, object]:
        """Return a detached snapshot for the diagnostics download."""

        request_failures = self.request_failures
        return {
            "period_started_at": self._period_started_at,
            "transport": {
                "request_attempts": self._request_attempts,
                "request_failures": request_failures,
                "request_failures_by_category": dict(self._request_failures),
                "successful_attempts": max(0, self._request_attempts - request_failures),
                "link_recycles": self._link_recycles,
            },
            "read_failures": _copy_counter_groups(self._read_failures),
            "write_issues": _copy_write_issues(self._write_issues),
        }

    def add_reset_listener(self, listener: Callable[[], None]) -> Callable[[], None]:
        """Call ``listener`` whenever the cumulative counters are reset."""

        if self._closed:
            return lambda: None

        token = object()
        self._reset_listeners[token] = listener

        def remove() -> None:
            self._reset_listeners.pop(token, None)

        return remove

    def close(self) -> None:
        """Stop accepting late updates or scheduling delayed saves after unload."""

        self._closed = True
        self._reset_listeners.clear()

    async def async_reset(self) -> None:
        """Clear all cumulative counters, start a new period, and persist immediately."""

        if self._closed:
            return
        self._period_started_at = dt_util.utcnow().isoformat()
        self._request_attempts = 0
        self._request_failures = dict.fromkeys(REQUEST_FAILURE_CATEGORIES, 0)
        self._link_recycles = 0
        self._read_failures = {}
        self._write_issues = {}
        try:
            await self.async_flush()
        finally:
            self._notify_reset_listeners()

    def _notify_reset_listeners(self) -> None:
        for listener in tuple(self._reset_listeners.values()):
            try:
                listener()
            except Exception:
                _LOGGER.exception("Failed to notify cumulative diagnostics reset listener")

    async def async_flush(self) -> None:
        """Persist the latest snapshot immediately."""

        self._last_save_scheduled_at = time.monotonic()
        await self._store.async_save(self._stored_data())

    def _schedule_save(self) -> None:
        if self._closed:
            return
        now = time.monotonic()
        if (
            self._save_pending
            and self._last_save_scheduled_at is not None
            and now - self._last_save_scheduled_at < SAVE_INTERVAL_SECONDS
        ):
            return
        delay = SAVE_DELAY_SECONDS
        if self._last_save_scheduled_at is not None:
            delay = max(
                SAVE_DELAY_SECONDS,
                SAVE_INTERVAL_SECONDS - (now - self._last_save_scheduled_at),
            )
        self._last_save_scheduled_at = now + delay - SAVE_DELAY_SECONDS
        self._save_pending = True
        self._store.async_delay_save(self._stored_data, delay)

    def _stored_data(self) -> dict[str, Any]:
        self._save_pending = False
        return {
            "period_started_at": self._period_started_at,
            "transport": {
                "request_attempts": self._request_attempts,
                "request_failures": dict(self._request_failures),
                "link_recycles": self._link_recycles,
            },
            "read_failures": _copy_counter_groups(self._read_failures),
            "write_issues": _copy_write_issues(self._write_issues),
        }

    @staticmethod
    def _valid_timestamp(value: object) -> str:
        return normalize_iso_utc(value, require_tz=True) or dt_util.utcnow().isoformat()


def _count(value: object) -> int:
    return value if is_strict_int(value) and value >= 0 else 0


def _load_mapping[T](value: object, load_value: Callable[[object], T]) -> dict[str, T]:
    if not isinstance(value, Mapping):
        return {}
    return {
        key: loaded
        for key, item in value.items()
        if isinstance(key, str) and (loaded := load_value(item))
    }


def _load_counts(value: object) -> dict[str, int]:
    return _load_mapping(value, _count)


def _load_counter_groups(value: object) -> ReadFailureCounters:
    return _load_mapping(value, _load_counts)


def _copy_counter_groups(
    groups: Mapping[str, Mapping[str, int]],
) -> ReadFailureCounters:
    return {room_key: dict(entries) for room_key, entries in groups.items()}


def _copy_write_issues(
    issues: Mapping[str, Mapping[str, Mapping[str, int]]],
) -> WriteIssueCounters:
    return {room_key: _copy_counter_groups(categories) for room_key, categories in issues.items()}
