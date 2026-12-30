"""Repair issues for sensors that a unit's profile expects but the unit never reports."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping
from typing import Final

from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir

from .const import DOMAIN, profile_label
from .modbus_client import PROFILE_SENSORS, placeholder_sensors
from .models import ReadJobOutcome, RoomConfig

__all__ = [
    "LEGACY_MISSING_SENSOR_ISSUE_PREFIX",
    "MISSING_MULTIPLE_SENSORS_TRANSLATION_KEY",
    "MISSING_SENSORS_ISSUE_PREFIX",
    "MISSING_SENSOR_ISSUE_AFTER_READS",
    "MissingSensorIssues",
    "missing_sensors_issue_id",
]

# Consecutive reads with a "no sensor" placeholder before an issue is raised;
# the environment values are read once a minute, so this is about three minutes.
MISSING_SENSOR_ISSUE_AFTER_READS: Final = 3
MISSING_SENSORS_ISSUE_PREFIX: Final = "missing_sensors_"
LEGACY_MISSING_SENSOR_ISSUE_PREFIX: Final = "missing_sensor_"
MISSING_MULTIPLE_SENSORS_TRANSLATION_KEY: Final = "missing_multiple_sensors"


def missing_sensors_issue_id(entry_id: str, room_key: str) -> str:
    """Return the grouped missing-sensor repair issue ID for one room."""

    return f"{MISSING_SENSORS_ISSUE_PREFIX}{entry_id}_{room_key}"


def _issue_sensors(issue: ir.IssueEntry) -> set[str]:
    """Return the missing sensor keys recorded on one grouped issue."""

    if isinstance(issue.data, dict):
        raw_sensors = issue.data.get("sensors")
        if isinstance(raw_sensors, str):
            sensors = {
                sensor
                for part in raw_sensors.split(",")
                if (sensor := part.strip()) in PROFILE_SENSORS
            }
            if sensors:
                return sensors
        raw_sensor = issue.data.get("sensor")
        if isinstance(raw_sensor, str) and (sensor := raw_sensor.strip()) in PROFILE_SENSORS:
            return {sensor}
    if issue.translation_key is not None and issue.translation_key.startswith("missing_"):
        candidate = issue.translation_key.removeprefix("missing_")
        if candidate in PROFILE_SENSORS:
            return {candidate}
    return set()


def _inactive_issue_sensors(issue: ir.IssueEntry, expected_sensors: frozenset[str]) -> set[str]:
    """Return the sensors that must report values before clearing an inactive issue.

    Home Assistant reloads non-persistent issues after a restart without
    ``data`` or ``translation_key``, so an inactive issue with no recorded
    sensor metadata can belong to any placeholder sensor the unit still
    expects.
    """

    recorded = _issue_sensors(issue)
    return set(recorded & expected_sensors) if recorded else set(expected_sensors)


def _match_legacy_sensor(
    remainder: str,
    expected_by_room: Mapping[str, frozenset[str]],
) -> tuple[str, str] | None:
    """Resolve ``<room_key>_<sensor>`` for one legacy per-sensor issue ID."""

    for sensor in PROFILE_SENSORS:
        suffix = f"_{sensor}"
        if remainder.endswith(suffix):
            room_key = remainder.removesuffix(suffix)
            if sensor in expected_by_room.get(room_key, ()):
                return room_key, sensor
            return None
    return None


def _issue_matches(
    issue: ir.IssueEntry,
    *,
    entry_id: str,
    subentry_id: str | None,
    data: dict[str, str | int | float | None],
    translation_key: str,
    placeholders: dict[str, str],
) -> bool:
    """Return whether ``issue`` already carries the exact active metadata we expect."""

    return (
        issue.active
        and not issue.is_persistent
        and issue.config_entry_id == entry_id
        and issue.config_subentry_id == subentry_id
        and issue.data == data
        and issue.is_fixable is True
        and issue.severity is ir.IssueSeverity.WARNING
        and issue.translation_key == translation_key
        and issue.translation_placeholders == placeholders
    )


class MissingSensorIssues:
    """Raise one grouped repair issue per unit whose sensors keep reporting no value.

    The issues outlive a reload, since deleting one would also forget that the
    user ignored it; Home Assistant removes them together with the config entry
    or unit subentry.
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
        """Return the ``(room key, sensor)`` pairs that currently have an active issue."""

        if not self._raised:
            return frozenset()
        registry = ir.async_get(self._hass)
        active_rooms = {
            room_key
            for room_key in {rk for rk, _ in self._raised}
            if (issue := registry.async_get_issue(DOMAIN, self._issue_id(room_key))) is not None
            and issue.active
        }
        return frozenset(pair for pair in self._raised if pair[0] in active_rooms)

    def _belongs_to_entry(
        self,
        issue_id: str,
        issue: ir.IssueEntry,
        prefix: str,
        other_prefixes: tuple[str, ...],
    ) -> bool:
        if not issue_id.startswith(prefix):
            return False
        data_entry_id = (
            entry_id
            if isinstance(issue.data, dict)
            and isinstance(entry_id := issue.data.get("entry_id"), str)
            else None
        )
        if issue.config_entry_id is not None:
            return issue.config_entry_id == self._entry_id and (
                data_entry_id is None or data_entry_id == self._entry_id
            )
        if data_entry_id is not None:
            return data_entry_id == self._entry_id
        return not (other_prefixes and issue_id.startswith(other_prefixes))

    def _restore_grouped_issue(
        self,
        issue_id: str,
        issue: ir.IssueEntry,
        grouped_prefix: str,
        expected_by_room: Mapping[str, frozenset[str]],
        rooms_to_sync: set[str],
        undismissed_rooms: set[str],
    ) -> None:
        room_key = issue_id.removeprefix(grouped_prefix)
        expected_sensors = expected_by_room.get(room_key, frozenset())
        if issue.active:
            still_expected = _issue_sensors(issue) & expected_sensors
            if not still_expected:
                ir.async_delete_issue(self._hass, DOMAIN, issue_id)
                return
            for sensor in still_expected:
                self._raised.add((room_key, sensor))
                self._missing_reads[(room_key, sensor)] = MISSING_SENSOR_ISSUE_AFTER_READS
            rooms_to_sync.add(room_key)
            if issue.dismissed_version is None:
                undismissed_rooms.add(room_key)
            return

        inactive = _inactive_issue_sensors(issue, expected_sensors)
        if not inactive:
            ir.async_delete_issue(self._hass, DOMAIN, issue_id)
        else:
            self._inactive_sensors[room_key] = inactive

    def _restore_legacy_issue(
        self,
        issue_id: str,
        issue: ir.IssueEntry,
        legacy_prefix: str,
        expected_by_room: Mapping[str, frozenset[str]],
        rooms_to_sync: set[str],
        legacy_dismissed_rooms: set[str],
        undismissed_rooms: set[str],
    ) -> None:
        matched = _match_legacy_sensor(issue_id.removeprefix(legacy_prefix), expected_by_room)
        dismissed = issue.dismissed_version is not None
        active = issue.active
        ir.async_delete_issue(self._hass, DOMAIN, issue_id)
        if matched is None:
            return
        matched_room_key, _matched_sensor = matched
        if active or dismissed:
            self._raised.add(matched)
            self._missing_reads[matched] = MISSING_SENSOR_ISSUE_AFTER_READS
            rooms_to_sync.add(matched_room_key)
        if dismissed:
            legacy_dismissed_rooms.add(matched_room_key)
        elif active:
            undismissed_rooms.add(matched_room_key)

    def restore(self, rooms: Iterable[RoomConfig]) -> None:
        """Take over the issues of an earlier run and drop the ones that no longer apply.

        An issue of a unit or sensor that is no longer configured, for example
        after a profile change, is deleted. Legacy per-sensor issues are
        migrated into one grouped issue per unit. A shown issue whose sensor
        the unit still has stays until a reading decides about it; an inactive
        post-restart issue stays inactive until readings either confirm a
        missing sensor or report values for every expected sensor.
        """

        self._missing_reads.clear()
        self._raised.clear()
        self._inactive_sensors.clear()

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
        legacy_dismissed_rooms: set[str] = set()
        undismissed_rooms: set[str] = set()
        for (domain, issue_id), issue in tuple(registry.issues.items()):
            if domain != DOMAIN:
                continue
            if self._belongs_to_entry(issue_id, issue, grouped_prefix, other_grouped_prefixes):
                self._restore_grouped_issue(
                    issue_id,
                    issue,
                    grouped_prefix,
                    expected_by_room,
                    rooms_to_sync,
                    undismissed_rooms,
                )
            elif self._belongs_to_entry(issue_id, issue, legacy_prefix, other_legacy_prefixes):
                self._restore_legacy_issue(
                    issue_id,
                    issue,
                    legacy_prefix,
                    expected_by_room,
                    rooms_to_sync,
                    legacy_dismissed_rooms,
                    undismissed_rooms,
                )

        for room_key in rooms_to_sync:
            self._sync_room_issue(rooms_by_key[room_key])
            if room_key in legacy_dismissed_rooms and room_key not in undismissed_rooms:
                ir.async_ignore_issue(self._hass, DOMAIN, self._issue_id(room_key), True)

    def _clear_room_state(self, room_key: str, *, clear_inactive: bool) -> None:
        """Reset raised state when an issue was removed or deactivated externally."""

        for sensor in [sensor for rk, sensor in self._raised if rk == room_key]:
            self._raised.discard((room_key, sensor))
            self._missing_reads.pop((room_key, sensor), None)
        if clear_inactive:
            self._inactive_sensors.pop(room_key, None)

    def _clear_recovered_sensors(
        self,
        room_key: str,
        recovered: set[str],
        expected_sensors: frozenset[str],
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

        if recovered and existing_issue is not None and not existing_issue.active:
            inactive = self._inactive_sensors.get(room_key)
            if inactive is None:
                inactive = _inactive_issue_sensors(existing_issue, expected_sensors)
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

        if not outcome.sensor_values and not outcome.missing_sensor_values:
            return
        expected = placeholder_sensors(room)
        recovered = set(outcome.sensor_values & PROFILE_SENSORS)
        missing = set(outcome.missing_sensor_values & expected)
        if not recovered and not missing:
            return

        issue_id = self._issue_id(room.key)
        existing_issue = ir.async_get(self._hass).async_get_issue(DOMAIN, issue_id)
        if existing_issue is None:
            self._clear_room_state(room.key, clear_inactive=True)
        elif not existing_issue.active:
            self._clear_room_state(room.key, clear_inactive=False)

        changed = self._clear_recovered_sensors(
            room.key,
            recovered,
            expected,
            existing_issue,
            issue_id,
        )
        changed |= self._record_missing_sensors(room.key, missing)
        if changed:
            self._sync_room_issue(room)

    def _config_subentry_id(self, room: RoomConfig) -> str | None:
        if room.subentry_id is None:
            return None
        entry = self._hass.config_entries.async_get_entry(self._entry_id)
        if entry is not None and room.subentry_id in entry.subentries:
            return room.subentry_id
        return None

    def _sync_room_issue(self, room: RoomConfig) -> None:
        issue_id = self._issue_id(room.key)
        self._inactive_sensors.pop(room.key, None)
        sensors = sorted(sensor for rk, sensor in self._raised if rk == room.key)
        if not sensors:
            ir.async_delete_issue(self._hass, DOMAIN, issue_id)
            return

        if len(sensors) == 1:
            translation_key = f"missing_{sensors[0]}"
            placeholders = {
                "unit": self._unit_name(room),
                "profile": profile_label(room.profile),
            }
        else:
            translation_key = MISSING_MULTIPLE_SENSORS_TRANSLATION_KEY
            placeholders = {
                "unit": self._unit_name(room),
                "profile": profile_label(room.profile),
                "count": str(len(sensors)),
            }

        data: dict[str, str | int | float | None] = {
            "entry_id": self._entry_id,
            "room_key": room.key,
            "sensors": ",".join(sensors),
        }
        subentry_id = self._config_subentry_id(room)
        existing = ir.async_get(self._hass).async_get_issue(DOMAIN, issue_id)
        if existing is not None and _issue_matches(
            existing,
            entry_id=self._entry_id,
            subentry_id=subentry_id,
            data=data,
            translation_key=translation_key,
            placeholders=placeholders,
        ):
            return

        ir.async_create_issue(
            self._hass,
            DOMAIN,
            issue_id,
            config_entry_id=self._entry_id,
            config_subentry_id=subentry_id,
            data=data,
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key=translation_key,
            translation_placeholders=placeholders,
        )

    def _issue_id(self, room_key: str) -> str:
        return missing_sensors_issue_id(self._entry_id, room_key)
