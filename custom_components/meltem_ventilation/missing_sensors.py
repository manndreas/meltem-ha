"""Repair issues for sensors that a unit's profile expects but the unit never reports."""

from __future__ import annotations

from collections.abc import Callable, Iterable

from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import DOMAIN, profile_label
from .modbus_client import PROFILE_SENSORS, placeholder_sensors
from .models import ReadJobOutcome, RoomConfig

# Consecutive reads with a "no sensor" placeholder before an issue is raised;
# the environment values are read once a minute, so this is about three minutes.
MISSING_SENSOR_ISSUE_AFTER_READS = 3
MISSING_SENSORS_ISSUE_PREFIX = "missing_sensors_"
LEGACY_MISSING_SENSOR_ISSUE_PREFIX = "missing_sensor_"


def _issue_sensors(issue: ir.IssueEntry) -> set[str]:
    """Return the missing sensor keys recorded on one grouped issue."""

    if isinstance(issue.data, dict):
        raw_sensors = issue.data.get("sensors")
        if isinstance(raw_sensors, str):
            return {
                sensor
                for part in raw_sensors.split(",")
                if (sensor := part.strip()) in PROFILE_SENSORS
            }
        raw_sensor = issue.data.get("sensor")
        if isinstance(raw_sensor, str) and raw_sensor in PROFILE_SENSORS:
            return {raw_sensor}
    if issue.translation_key is not None and issue.translation_key.startswith("missing_"):
        candidate = issue.translation_key.removeprefix("missing_")
        if candidate in PROFILE_SENSORS:
            return {candidate}
    return set()


class MissingSensorIssues:
    """Raise one grouped repair issue per unit whose sensors keep reporting no value.

    The issues outlive a reload, since deleting one would also forget that the
    user ignored it; Home Assistant removes them together with the config entry.
    """

    def __init__(
        self, hass: HomeAssistant, entry_id: str, unit_name: Callable[[RoomConfig], str]
    ) -> None:
        self._hass = hass
        self._entry_id = entry_id
        self._unit_name = unit_name
        self._missing_reads: dict[tuple[str, str], int] = {}
        self._raised: set[tuple[str, str]] = set()
        self._inactive_sensors: dict[str, set[str]] = {}

    @property
    def raised(self) -> frozenset[tuple[str, str]]:
        """Return the ``(room key, sensor)`` pairs that currently have an issue."""

        return frozenset(self._raised)

    def _belongs_to_entry(
        self,
        issue_id: str,
        issue: ir.IssueEntry,
        prefix: str,
        other_prefixes: tuple[str, ...],
    ) -> bool:
        if not issue_id.startswith(prefix):
            return False
        if issue.config_entry_id is not None and issue.config_entry_id != self._entry_id:
            return False
        if (
            isinstance(issue.data, dict)
            and isinstance(data_entry_id := issue.data.get("entry_id"), str)
            and data_entry_id != self._entry_id
        ):
            return False
        return not (other_prefixes and issue_id.startswith(other_prefixes))

    def _restore_grouped_issue(
        self,
        issue_id: str,
        issue: ir.IssueEntry,
        grouped_prefix: str,
        expected_by_room: dict[str, frozenset[str]],
        rooms_to_sync: set[str],
    ) -> None:
        room_key = issue_id.removeprefix(grouped_prefix)
        expected_sensors = expected_by_room.get(room_key, frozenset())
        still_expected = _issue_sensors(issue) & expected_sensors
        if not still_expected:
            ir.async_delete_issue(self._hass, DOMAIN, issue_id)
        elif issue.active:
            for sensor in still_expected:
                self._raised.add((room_key, sensor))
                self._missing_reads[(room_key, sensor)] = MISSING_SENSOR_ISSUE_AFTER_READS
            rooms_to_sync.add(room_key)
        else:
            self._inactive_sensors[room_key] = set(still_expected)

    def _restore_legacy_issue(
        self,
        issue_id: str,
        issue: ir.IssueEntry,
        legacy_prefix: str,
        expected_by_room: dict[str, frozenset[str]],
        rooms_to_sync: set[str],
        legacy_dismissed_by_room: dict[str, set[str]],
        legacy_undismissed_rooms: set[str],
    ) -> None:
        remainder = issue_id.removeprefix(legacy_prefix)
        matched = next(
            (
                (room_key, sensor)
                for room_key, sensors in expected_by_room.items()
                for sensor in sensors
                if remainder == f"{room_key}_{sensor}"
            ),
            None,
        )
        dismissed = issue.dismissed_version is not None
        active = issue.active
        ir.async_delete_issue(self._hass, DOMAIN, issue_id)
        if matched is None:
            return
        matched_room_key, matched_sensor = matched
        if active or dismissed:
            self._raised.add(matched)
            self._missing_reads[matched] = MISSING_SENSOR_ISSUE_AFTER_READS
            rooms_to_sync.add(matched_room_key)
        if dismissed:
            legacy_dismissed_by_room.setdefault(matched_room_key, set()).add(matched_sensor)
        elif active:
            legacy_undismissed_rooms.add(matched_room_key)

    def restore(self, rooms: Iterable[RoomConfig]) -> None:
        """Take over the issues of an earlier run and drop the ones that no longer apply.

        An issue of a unit or sensor that is no longer configured, for example
        after a profile change, is deleted. Legacy per-sensor issues are
        migrated into one grouped issue per unit. A shown issue whose sensor
        the unit still has stays until a reading decides about it.
        """

        rooms_by_key = {room.key: room for room in rooms}
        expected_by_room = {room.key: placeholder_sensors(room) for room in rooms_by_key.values()}
        grouped_prefix = f"{MISSING_SENSORS_ISSUE_PREFIX}{self._entry_id}_"
        legacy_prefix = f"{LEGACY_MISSING_SENSOR_ISSUE_PREFIX}{self._entry_id}_"
        other_entry_ids = [
            other.entry_id
            for other in self._hass.config_entries.async_entries(DOMAIN)
            if other.entry_id != self._entry_id and other.entry_id.startswith(f"{self._entry_id}_")
        ]
        other_grouped_prefixes = tuple(
            f"{MISSING_SENSORS_ISSUE_PREFIX}{eid}_" for eid in other_entry_ids
        )
        other_legacy_prefixes = tuple(
            f"{LEGACY_MISSING_SENSOR_ISSUE_PREFIX}{eid}_" for eid in other_entry_ids
        )

        registry = ir.async_get(self._hass)
        rooms_to_sync: set[str] = set()
        legacy_dismissed_by_room: dict[str, set[str]] = {}
        legacy_undismissed_rooms: set[str] = set()
        for (domain, issue_id), issue in tuple(registry.issues.items()):
            if domain != DOMAIN:
                continue
            if self._belongs_to_entry(issue_id, issue, grouped_prefix, other_grouped_prefixes):
                self._restore_grouped_issue(
                    issue_id, issue, grouped_prefix, expected_by_room, rooms_to_sync
                )
            elif self._belongs_to_entry(issue_id, issue, legacy_prefix, other_legacy_prefixes):
                self._restore_legacy_issue(
                    issue_id,
                    issue,
                    legacy_prefix,
                    expected_by_room,
                    rooms_to_sync,
                    legacy_dismissed_by_room,
                    legacy_undismissed_rooms,
                )

        for room_key in rooms_to_sync:
            self._sync_room_issue(rooms_by_key[room_key])
            if room_key in legacy_dismissed_by_room and room_key not in legacy_undismissed_rooms:
                ir.async_ignore_issue(self._hass, DOMAIN, self._issue_id(room_key), True)

    def _clear_deleted_room_issue(self, room_key: str) -> None:
        """Reset raised state when an active issue was removed outside this tracker."""

        for sensor in [sensor for rk, sensor in self._raised if rk == room_key]:
            self._raised.discard((room_key, sensor))
            self._missing_reads[(room_key, sensor)] = 0

    def _clear_recovered_sensors(
        self,
        room_key: str,
        recovered: set[str],
        existing_issue: ir.IssueEntry | None,
        issue_id: str,
    ) -> bool:
        """Drop recovered sensors from raised or inactive issues; return whether raised changed."""

        changed = False
        for sensor in recovered:
            key = (room_key, sensor)
            self._missing_reads.pop(key, None)
            if key in self._raised:
                self._raised.discard(key)
                changed = True

        if (
            not changed
            and recovered
            and existing_issue is not None
            and not existing_issue.active
            and not any(rk == room_key for rk, _ in self._raised)
        ):
            inactive = self._inactive_sensors.get(room_key)
            if inactive is None:
                inactive = _issue_sensors(existing_issue)
                self._inactive_sensors[room_key] = inactive
            inactive.difference_update(recovered)
            if not inactive:
                self._inactive_sensors.pop(room_key, None)
                ir.async_delete_issue(self._hass, DOMAIN, issue_id)
        return changed

    def _record_missing_sensors(self, room_key: str, missing: set[str]) -> bool:
        """Increment consecutive placeholder counts; return whether any sensor crossed threshold."""

        changed = False
        for sensor in missing:
            key = (room_key, sensor)
            if key in self._raised:
                continue
            count = self._missing_reads[key] = self._missing_reads.get(key, 0) + 1
            if count >= MISSING_SENSOR_ISSUE_AFTER_READS:
                self._raised.add(key)
                changed = True
        return changed

    def record(self, room: RoomConfig, outcome: ReadJobOutcome) -> None:
        """Count placeholder readings and raise, update, or clear the room's issue."""

        issue_id = self._issue_id(room.key)
        existing_issue = ir.async_get(self._hass).async_get_issue(DOMAIN, issue_id)
        if existing_issue is None:
            self._clear_deleted_room_issue(room.key)

        changed = self._clear_recovered_sensors(
            room.key,
            set(outcome.sensor_values & PROFILE_SENSORS),
            existing_issue,
            issue_id,
        )
        changed |= self._record_missing_sensors(
            room.key,
            set(outcome.missing_sensor_values & PROFILE_SENSORS),
        )
        if changed:
            self._inactive_sensors.pop(room.key, None)
            self._sync_room_issue(room)

    def _sync_room_issue(self, room: RoomConfig) -> None:
        issue_id = self._issue_id(room.key)
        sensors = sorted(sensor for rk, sensor in self._raised if rk == room.key)
        if not sensors:
            if ir.async_get(self._hass).async_get_issue(DOMAIN, issue_id) is not None:
                ir.async_delete_issue(self._hass, DOMAIN, issue_id)
            return

        if len(sensors) == 1:
            translation_key = f"missing_{sensors[0]}"
            placeholders = {
                "unit": self._unit_name(room),
                "profile": profile_label(room.profile),
            }
        else:
            translation_key = "missing_multiple_sensors"
            placeholders = {
                "unit": self._unit_name(room),
                "profile": profile_label(room.profile),
                "count": str(len(sensors)),
            }

        ir.async_create_issue(
            self._hass,
            DOMAIN,
            issue_id,
            config_entry_id=self._entry_id,
            data={
                "entry_id": self._entry_id,
                "room_key": room.key,
                "sensors": ",".join(sensors),
            },
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key=translation_key,
            translation_placeholders=placeholders,
        )

    def _issue_id(self, room_key: str) -> str:
        return f"{MISSING_SENSORS_ISSUE_PREFIX}{self._entry_id}_{room_key}"
