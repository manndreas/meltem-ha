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


class MissingSensorIssues:
    """Raise one repair issue per unit and sensor that keeps reporting no value.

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

    @property
    def raised(self) -> frozenset[tuple[str, str]]:
        """Return the ``(room key, sensor)`` pairs that currently have an issue."""

        return frozenset(self._raised)

    def restore(self, rooms: Iterable[RoomConfig]) -> None:
        """Take over the issues of an earlier run and drop the ones that no longer apply.

        An issue of a unit or sensor that is no longer configured, for example
        after a profile change, is deleted. A shown issue whose sensor the unit
        still has stays until a reading decides about it.
        """

        rooms_by_key = {room.key: room for room in rooms}
        expected = {
            self._issue_id((room.key, sensor)): (room.key, sensor)
            for room in rooms_by_key.values()
            for sensor in placeholder_sensors(room)
        }
        prefix = f"missing_sensor_{self._entry_id}_"
        other_prefixes = tuple(
            f"missing_sensor_{other.entry_id}_"
            for other in self._hass.config_entries.async_entries(DOMAIN)
            if other.entry_id != self._entry_id and other.entry_id.startswith(f"{self._entry_id}_")
        )
        registry = ir.async_get(self._hass)
        for (domain, issue_id), issue in tuple(registry.issues.items()):
            if domain != DOMAIN or not issue_id.startswith(prefix):
                continue
            if issue.config_entry_id is not None and issue.config_entry_id != self._entry_id:
                continue
            if (
                isinstance(issue.data, dict)
                and isinstance(data_entry_id := issue.data.get("entry_id"), str)
                and data_entry_id != self._entry_id
            ):
                continue
            if other_prefixes and issue_id.startswith(other_prefixes):
                continue
            if (key := expected.get(issue_id)) is None:
                ir.async_delete_issue(self._hass, DOMAIN, issue_id)
            elif issue.active:
                self._raised.add(key)
                self._missing_reads[key] = MISSING_SENSOR_ISSUE_AFTER_READS
                self._create_issue(rooms_by_key[key[0]], key[1])

    def record(self, room: RoomConfig, outcome: ReadJobOutcome) -> None:
        """Count placeholder readings and raise or clear the matching issues."""

        registry = ir.async_get(self._hass)
        for sensor in outcome.sensor_values & PROFILE_SENSORS:
            key = (room.key, sensor)
            self._missing_reads.pop(key, None)
            self._raised.discard(key)
            issue_id = self._issue_id(key)
            if registry.async_get_issue(DOMAIN, issue_id) is not None:
                ir.async_delete_issue(self._hass, DOMAIN, issue_id)
        for sensor in outcome.missing_sensor_values & PROFILE_SENSORS:
            key = (room.key, sensor)
            if key in self._raised:
                if registry.async_get_issue(DOMAIN, self._issue_id(key)) is not None:
                    continue
                # Cleared externally (e.g. a repair flow finished without removing the sensor).
                self._raised.discard(key)
                self._missing_reads[key] = 0
            count = self._missing_reads[key] = self._missing_reads.get(key, 0) + 1
            if count >= MISSING_SENSOR_ISSUE_AFTER_READS:
                self._raised.add(key)
                self._create_issue(room, sensor)

    def _create_issue(self, room: RoomConfig, sensor: str) -> None:
        ir.async_create_issue(
            self._hass,
            DOMAIN,
            self._issue_id((room.key, sensor)),
            config_entry_id=self._entry_id,
            data={
                "entry_id": self._entry_id,
                "room_key": room.key,
                "sensor": sensor,
            },
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key=f"missing_{sensor}",
            translation_placeholders={
                "unit": self._unit_name(room),
                "profile": profile_label(room.profile),
            },
        )

    def _issue_id(self, key: tuple[str, str]) -> str:
        room_key, sensor = key
        return f"missing_sensor_{self._entry_id}_{room_key}_{sensor}"
