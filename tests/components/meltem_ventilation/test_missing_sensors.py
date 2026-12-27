"""Tests for the repair issues of sensors that report no value."""

from __future__ import annotations

import asyncio
import json
from collections.abc import Mapping
from dataclasses import replace
from pathlib import Path
from unittest.mock import patch

import pytest
from homeassistant.components.repairs import (
    ConfirmRepairFlow,
    RepairsFlowManager,
    issue_handler,
    repairs_flow_manager,
)
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_PROFILE,
    DOMAIN,
    PRODUCT_ID_M_WRG_II,
    PROFILE_METADATA,
)
from custom_components.meltem_ventilation.missing_sensors import (
    LEGACY_MISSING_SENSOR_ISSUE_PREFIX,
    MISSING_SENSOR_ISSUE_AFTER_READS,
    MissingSensorIssues,
    missing_sensors_issue_id,
)
from custom_components.meltem_ventilation.modbus_client import placeholder_sensors
from custom_components.meltem_ventilation.models import ReadJobOutcome, RoomConfig
from custom_components.meltem_ventilation.repairs import async_create_fix_flow
from custom_components.meltem_ventilation.units import unit_subentry_data

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc", slave=2)
_OTHER = RoomConfig(key="unit_2", name="Unit 2", profile="ii_f", slave=3)
_MISSING_CO2 = ReadJobOutcome(
    missing_sensor_values=frozenset({"co2_extract_air"}),
    sensor_values=frozenset({"humidity_extract_air"}),
)
_MISSING_CO2_AND_HUMIDITY = ReadJobOutcome(
    missing_sensor_values=frozenset({"co2_extract_air", "humidity_extract_air"}),
)
_CO2_BACK = ReadJobOutcome(sensor_values=frozenset({"co2_extract_air"}))
_MISSING_HUMIDITY = ReadJobOutcome(missing_sensor_values=frozenset({"humidity_supply_air"}))
_ENTRY_ID = "entry"


@pytest.fixture(name="base_entry")
def base_entry_fixture(hass: HomeAssistant) -> MockConfigEntry:
    """Register a bare Meltem config entry for tracker tests."""

    return _add_entry(hass, _ENTRY_ID)


@pytest.fixture(name="issues")
def issues_fixture(hass: HomeAssistant, base_entry: MockConfigEntry) -> MissingSensorIssues:
    """Return a missing-sensor tracker bound to the default test config entry."""

    return _issues(hass, base_entry.entry_id)


@pytest.fixture(name="repairs")
def repairs_fixture(hass: HomeAssistant) -> RepairsFlowManager:
    """Initialize the repairs flow manager for the Meltem domain."""

    hass.config.components.add(DOMAIN)
    issue_handler.async_setup(hass)
    return repairs_flow_manager(hass)


@pytest.fixture(name="strings_issues", scope="module")
def strings_issues_fixture() -> dict[str, object]:
    """Load the ``issues`` translation section from ``strings.json`` once per module."""

    strings = json.loads(
        (Path(__file__).parents[3] / "custom_components" / DOMAIN / "strings.json").read_text(
            encoding="utf-8"
        )
    )
    issues_section = strings["issues"]
    assert isinstance(issues_section, dict)
    return issues_section


def _add_entry(
    hass: HomeAssistant,
    entry_id: str,
    *units: Mapping[str, str | int],
    title: str = "Meltem",
    domain: str = DOMAIN,
) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=domain,
        title=title,
        source="user",
        entry_id=entry_id,
        subentries_data=[unit_subentry_data(unit) for unit in units],
    )
    entry.add_to_hass(hass)
    return entry


def _issue(hass: HomeAssistant, room_key: str, entry_id: str = _ENTRY_ID) -> ir.IssueEntry | None:
    return ir.async_get(hass).async_get_issue(DOMAIN, missing_sensors_issue_id(entry_id, room_key))


def _legacy_issue_id(entry_id: str, room_key: str, sensor: str) -> str:
    return f"{LEGACY_MISSING_SENSOR_ISSUE_PREFIX}{entry_id}_{room_key}_{sensor}"


def _deactivate_issue(
    hass: HomeAssistant,
    issue_id: str,
    *,
    clear_metadata: bool = True,
) -> None:
    """Simulate Home Assistant reloading a non-persistent issue as inactive.

    Pass ``clear_metadata=False`` to preserve stored ``data`` and
    ``translation_key`` when exercising the metadata-preserving inactive branch.
    """

    registry = ir.async_get(hass)
    stored = registry.async_get_issue(DOMAIN, issue_id)
    assert stored is not None
    if clear_metadata:
        registry.issues[(DOMAIN, issue_id)] = replace(
            stored,
            active=False,
            data=None,
            is_fixable=None,
            severity=None,
            translation_key=None,
            translation_placeholders=None,
        )
    else:
        registry.issues[(DOMAIN, issue_id)] = replace(stored, active=False)


def _issues(hass: HomeAssistant, entry_id: str = _ENTRY_ID) -> MissingSensorIssues:
    return MissingSensorIssues(hass, entry_id, lambda room: f"Bathroom {room.slave}")


def _record_missing(
    issues: MissingSensorIssues,
    room: RoomConfig,
    outcome: ReadJobOutcome,
    count: int = MISSING_SENSOR_ISSUE_AFTER_READS,
) -> None:
    for _ in range(count):
        issues.record(room, outcome)


def _raise_both(issues: MissingSensorIssues) -> None:
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
        issues.record(_OTHER, _MISSING_HUMIDITY)


def _raise_room_issue(
    hass: HomeAssistant,
    entry_id: str,
    room: RoomConfig,
    outcome: ReadJobOutcome,
) -> str:
    tracker = MissingSensorIssues(hass, entry_id, lambda candidate: candidate.name)
    _record_missing(tracker, room, outcome)
    return missing_sensors_issue_id(entry_id, room.key)


async def test_issue_is_raised_after_repeated_placeholders(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _record_missing(issues, _ROOM, _MISSING_CO2, MISSING_SENSOR_ISSUE_AFTER_READS - 1)
    assert _issue(hass, "unit_1") is None
    assert issues.raised == frozenset()

    issues.record(_ROOM, _MISSING_CO2)

    issue = _issue(hass, "unit_1")
    assert issue is not None
    assert issue.active
    assert issue.translation_key == "missing_co2_extract_air"
    assert issue.translation_placeholders == {"unit": "Bathroom 2", "profile": "M-WRG-II (-FC)"}
    assert issue.severity is ir.IssueSeverity.WARNING
    assert issue.config_entry_id == _ENTRY_ID
    assert issue.config_subentry_id is None
    assert issue.is_fixable
    assert issue.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "co2_extract_air",
    }
    assert not issue.is_persistent
    assert issues.raised == {("unit_1", "co2_extract_air")}


async def test_multiple_missing_sensors_consolidate_into_one_unit_issue(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _record_missing(issues, _ROOM, _MISSING_CO2_AND_HUMIDITY)

    issue = _issue(hass, "unit_1")
    assert issue is not None
    assert issue.translation_key == "missing_multiple_sensors"
    assert issue.translation_placeholders == {
        "unit": "Bathroom 2",
        "profile": "M-WRG-II (-FC)",
        "count": "2",
    }
    assert issue.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "co2_extract_air,humidity_extract_air",
    }
    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_1", "humidity_extract_air")}

    # Once CO2 recovers, the same issue narrows down to the single remaining sensor.
    issues.record(_ROOM, _CO2_BACK)
    narrowed = _issue(hass, "unit_1")
    assert narrowed is not None
    assert narrowed.translation_key == "missing_humidity_extract_air"
    assert narrowed.translation_placeholders == {"unit": "Bathroom 2", "profile": "M-WRG-II (-FC)"}
    assert narrowed.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "humidity_extract_air",
    }
    assert issues.raised == {("unit_1", "humidity_extract_air")}

    # Once the last sensor recovers, the grouped issue is removed.
    issues.record(_ROOM, ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air"})))
    assert _issue(hass, "unit_1") is None
    assert issues.raised == frozenset()


async def test_a_value_resets_the_count_and_clears_the_issue(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _record_missing(issues, _ROOM, _MISSING_CO2, MISSING_SENSOR_ISSUE_AFTER_READS - 1)
    issues.record(_ROOM, _CO2_BACK)

    # The full threshold must be reached again after the reset.
    _record_missing(issues, _ROOM, _MISSING_CO2, MISSING_SENSOR_ISSUE_AFTER_READS - 1)
    assert _issue(hass, "unit_1") is None

    issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None
    assert issues.raised == {("unit_1", "co2_extract_air")}

    issues.record(_ROOM, _CO2_BACK)
    assert _issue(hass, "unit_1") is None
    assert issues.raised == frozenset()


async def test_restore_keeps_issues_that_still_apply(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)
    ir.async_ignore_issue(hass, DOMAIN, missing_sensors_issue_id(_ENTRY_ID, "unit_1"), True)

    # After a reload with the same units and profiles.
    reloaded = _issues(hass)
    reloaded.restore([_ROOM, _OTHER])

    assert reloaded.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}
    ignored = _issue(hass, "unit_1")
    assert ignored is not None
    assert ignored.dismissed_version is not None
    # Another placeholder does not raise the issue again ...
    reloaded.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") == ignored
    # ... but a reading clears it while leaving the other unit untouched.
    reloaded.record(_ROOM, _CO2_BACK)
    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is not None
    assert reloaded.raised == {("unit_2", "humidity_supply_air")}


async def test_restore_drops_issues_of_removed_units_and_sensors(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)
    unrelated = ("other_domain", missing_sensors_issue_id(_ENTRY_ID, "unit_1"))
    ir.async_create_issue(
        hass,
        unrelated[0],
        unrelated[1],
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="other",
    )

    # unit_1 now has a profile without CO2, and unit_2 was removed.
    reloaded = _issues(hass)
    reloaded.restore([replace(_ROOM, profile="ii_f")])

    assert reloaded.raised == frozenset()
    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is None
    assert ir.async_get(hass).async_get_issue(*unrelated) is not None


async def test_restore_leaves_inactive_issues_to_the_next_readings(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    _deactivate_issue(hass, issue_id, clear_metadata=False)

    reloaded = _issues(hass)
    reloaded.restore([_ROOM])

    inactive = _issue(hass, "unit_1")
    assert inactive is not None
    assert not inactive.active
    assert _issue(hass, "unit_2") is None
    assert reloaded.raised == frozenset()

    _record_missing(reloaded, _ROOM, _MISSING_CO2, MISSING_SENSOR_ISSUE_AFTER_READS - 1)
    still_inactive = _issue(hass, "unit_1")
    assert still_inactive is not None
    assert not still_inactive.active

    reloaded.record(_ROOM, _MISSING_CO2)
    reactivated = _issue(hass, "unit_1")
    assert reactivated is not None
    assert reactivated.active
    assert reloaded.raised == {("unit_1", "co2_extract_air")}


async def test_record_clears_inactive_post_restart_issue_when_value_arrives(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)
    _deactivate_issue(hass, issue_id, clear_metadata=False)

    reloaded = _issues(hass)
    reloaded.restore([_ROOM, _OTHER])
    assert ("unit_1", "co2_extract_air") not in reloaded.raised

    reloaded.record(_ROOM, _CO2_BACK)

    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is not None
    assert reloaded.raised == {("unit_2", "humidity_supply_air")}


async def test_restore_refreshes_changed_placeholders_and_keeps_ignored_status(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)

    renamed = MissingSensorIssues(hass, _ENTRY_ID, lambda _room: "Living Room")
    renamed.restore([replace(_ROOM, profile="ii_fc_voc")])

    refreshed = _issue(hass, "unit_1")
    assert refreshed is not None
    assert refreshed.translation_key == "missing_co2_extract_air"
    assert refreshed.translation_placeholders == {
        "unit": "Living Room",
        "profile": "M-WRG-II (O/VOC-AUL)",
    }
    assert refreshed.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "co2_extract_air",
    }
    assert refreshed.dismissed_version is not None
    assert renamed.raised == {("unit_1", "co2_extract_air")}
    assert _issue(hass, "unit_2") is None


async def test_restore_migrates_legacy_per_sensor_issues_to_grouped_issue(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    legacy_co2 = _legacy_issue_id(_ENTRY_ID, "unit_1", "co2_extract_air")
    legacy_hum = _legacy_issue_id(_ENTRY_ID, "unit_1", "humidity_extract_air")
    legacy_stale = _legacy_issue_id(_ENTRY_ID, "unit_9", "co2_extract_air")
    for issue_id, tkey in (
        (legacy_co2, "missing_co2_extract_air"),
        (legacy_hum, "missing_humidity_extract_air"),
        (legacy_stale, "missing_co2_extract_air"),
    ):
        ir.async_create_issue(
            hass,
            DOMAIN,
            issue_id,
            config_entry_id=_ENTRY_ID,
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key=tkey,
        )

    issues.restore([_ROOM])

    registry = ir.async_get(hass)
    assert registry.async_get_issue(DOMAIN, legacy_co2) is None
    assert registry.async_get_issue(DOMAIN, legacy_hum) is None
    assert registry.async_get_issue(DOMAIN, legacy_stale) is None
    grouped = _issue(hass, "unit_1")
    assert grouped is not None
    assert grouped.translation_key == "missing_multiple_sensors"
    assert grouped.translation_placeholders == {
        "unit": "Bathroom 2",
        "profile": "M-WRG-II (-FC)",
        "count": "2",
    }
    assert grouped.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "co2_extract_air,humidity_extract_air",
    }
    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_1", "humidity_extract_air")}


@pytest.mark.parametrize("active", [True, False])
async def test_restore_migrates_ignored_legacy_issue_and_preserves_dismissed_state(
    hass: HomeAssistant, issues: MissingSensorIssues, active: bool
) -> None:
    legacy_co2 = _legacy_issue_id(_ENTRY_ID, "unit_1", "co2_extract_air")
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_co2,
        config_entry_id=_ENTRY_ID,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    ir.async_ignore_issue(hass, DOMAIN, legacy_co2, True)
    if not active:
        _deactivate_issue(hass, legacy_co2)

    issues.restore([_ROOM])

    assert ir.async_get(hass).async_get_issue(DOMAIN, legacy_co2) is None
    grouped = _issue(hass, "unit_1")
    assert grouped is not None
    assert grouped.dismissed_version is not None
    assert grouped.translation_key == "missing_co2_extract_air"
    assert issues.raised == {("unit_1", "co2_extract_air")}

    # Continued placeholders keep it ignored; a valid reading clears it.
    issues.record(_ROOM, _MISSING_CO2)
    still_ignored = _issue(hass, "unit_1")
    assert still_ignored is not None
    assert still_ignored.dismissed_version is not None

    issues.record(_ROOM, _CO2_BACK)
    assert _issue(hass, "unit_1") is None


async def test_inactive_grouped_issue_clears_after_partial_downgrade_and_split_recovery(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    downgraded_room = replace(_ROOM, profile="ii_f")

    # 1. Partial profile downgrade while inactive: ii_fc -> ii_f drops co2_extract_air.
    _record_missing(issues, _ROOM, _MISSING_CO2_AND_HUMIDITY)
    _deactivate_issue(hass, issue_id, clear_metadata=False)

    restored = _issues(hass)
    restored.restore([downgraded_room])
    assert _issue(hass, "unit_1") is not None

    restored.record(
        downgraded_room, ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air"}))
    )
    assert _issue(hass, "unit_1") is None

    # 2. Full drop of the only recorded sensor while inactive deletes it during restore().
    _record_missing(restored, _ROOM, _MISSING_CO2)
    _deactivate_issue(hass, issue_id, clear_metadata=False)
    _issues(hass).restore([downgraded_room])
    assert _issue(hass, "unit_1") is None

    # 3. Split-component recovery across two separate polls while inactive.
    _record_missing(
        restored,
        downgraded_room,
        ReadJobOutcome(
            missing_sensor_values=frozenset({"humidity_extract_air", "humidity_supply_air"})
        ),
    )
    _deactivate_issue(hass, issue_id, clear_metadata=False)
    restored2 = _issues(hass)
    restored2.restore([downgraded_room])
    restored2.record(
        downgraded_room, ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air"}))
    )
    assert _issue(hass, "unit_1") is not None
    restored2.record(
        downgraded_room, ReadJobOutcome(sensor_values=frozenset({"humidity_supply_air"}))
    )
    assert _issue(hass, "unit_1") is None


async def test_restore_handles_fallback_sensor_metadata_on_grouped_issues(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    # Grouped issue with legacy singular data["sensor"] key and invalid plural sensors.
    ir.async_create_issue(
        hass,
        DOMAIN,
        missing_sensors_issue_id(_ENTRY_ID, "unit_1"),
        config_entry_id=_ENTRY_ID,
        data={
            "entry_id": _ENTRY_ID,
            "room_key": "unit_1",
            "sensors": "unknown_sensor",
            "sensor": "co2_extract_air",
        },
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    # Grouped issue with invalid data["sensor"], inferred from translation_key.
    ir.async_create_issue(
        hass,
        DOMAIN,
        missing_sensors_issue_id(_ENTRY_ID, "unit_2"),
        config_entry_id=_ENTRY_ID,
        data={"entry_id": _ENTRY_ID, "room_key": "unit_2", "sensor": "invalid"},
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_humidity_supply_air",
    )
    # Grouped issue with unknown translation_key and no valid sensors gets cleaned up.
    orphan_id = missing_sensors_issue_id(_ENTRY_ID, "unit_3")
    ir.async_create_issue(
        hass,
        DOMAIN,
        orphan_id,
        config_entry_id=_ENTRY_ID,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_multiple_sensors",
    )
    # Grouped issue with non-missing translation_key and no valid sensors gets cleaned up.
    other_orphan_id = missing_sensors_issue_id(_ENTRY_ID, "unit_4")
    ir.async_create_issue(
        hass,
        DOMAIN,
        other_orphan_id,
        config_entry_id=_ENTRY_ID,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="unexpected_key",
    )

    issues.restore(
        [
            _ROOM,
            _OTHER,
            RoomConfig(key="unit_3", name="Unit 3", profile="ii_fc", slave=4),
            RoomConfig(key="unit_4", name="Unit 4", profile="ii_fc", slave=5),
        ]
    )

    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}
    unit_1_issue = _issue(hass, "unit_1")
    unit_2_issue = _issue(hass, "unit_2")
    assert unit_1_issue is not None
    assert unit_1_issue.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "co2_extract_air",
    }
    assert unit_2_issue is not None
    assert unit_2_issue.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_2",
        "sensors": "humidity_supply_air",
    }
    assert ir.async_get(hass).async_get_issue(DOMAIN, orphan_id) is None
    assert ir.async_get(hass).async_get_issue(DOMAIN, other_orphan_id) is None


async def test_inactive_issue_after_real_restart_preserves_ignore_and_reactivates_or_clears(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)
    _deactivate_issue(hass, issue_id)

    # Real HA restart wipes data/translation_key on non-persistent issues; restore()
    # must keep the inactive entry (and its dismissed_version) until readings decide.
    assert issues.raised == {("unit_2", "humidity_supply_air")}
    restored = _issues(hass)
    restored.restore([_ROOM, _OTHER])
    inactive = _issue(hass, "unit_1")
    assert inactive is not None
    assert not inactive.active
    assert inactive.dismissed_version is not None
    assert restored.raised == {("unit_2", "humidity_supply_air")}

    # Valid humidity readings must not prematurely clear the inactive issue while CO2 is missing.
    _record_missing(restored, _ROOM, _MISSING_CO2, MISSING_SENSOR_ISSUE_AFTER_READS - 1)
    still_inactive = _issue(hass, "unit_1")
    assert still_inactive is not None
    assert not still_inactive.active

    # Once CO2 crosses the threshold, the issue reactivates and stays ignored.
    restored.record(_ROOM, _MISSING_CO2)
    reactivated = _issue(hass, "unit_1")
    assert reactivated is not None
    assert reactivated.active
    assert reactivated.is_fixable
    assert reactivated.dismissed_version is not None
    assert reactivated.translation_key == "missing_co2_extract_air"
    assert restored.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}

    # Recovery after real restart requires all expected profile sensors to report values.
    _deactivate_issue(hass, issue_id)
    restored2 = _issues(hass)
    restored2.restore([_ROOM, _OTHER])
    restored2.record(
        _ROOM,
        ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air", "co2_extract_air"})),
    )
    assert _issue(hass, "unit_1") is not None
    restored2.record(_ROOM, ReadJobOutcome(sensor_values=frozenset({"humidity_supply_air"})))
    assert _issue(hass, "unit_1") is None

    # A removed unit or downgrade to a plain profile deletes the inactive issue during restore().
    _record_missing(restored2, _ROOM, _MISSING_CO2)
    _deactivate_issue(hass, issue_id)
    plain_room = replace(_ROOM, profile="ii_plain")
    _issues(hass).restore([plain_room, _OTHER])
    assert _issue(hass, "unit_1") is None

    # Without restore() (same live tracker deactivated externally), record() still
    # preserves the inactive issue until all expected sensors report or threshold triggers.
    live = _issues(hass)
    _record_missing(live, _ROOM, _MISSING_CO2)
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)
    _deactivate_issue(hass, issue_id)
    assert live.raised == frozenset()

    live.record(_ROOM, ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air"})))
    assert _issue(hass, "unit_1") is not None
    live.record(
        _ROOM,
        ReadJobOutcome(sensor_values=frozenset({"humidity_supply_air", "co2_extract_air"})),
    )
    assert _issue(hass, "unit_1") is None


async def test_noop_restore_non_sensor_polls_and_unexpected_room_sensors(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    # Non-sensor polls (such as airflow jobs) and sensors not in the room's profile are ignored.
    with (
        patch.object(ir, "async_create_issue", autospec=True) as create_issue,
        patch.object(ir, "async_delete_issue", autospec=True) as delete_issue,
    ):
        issues.record(_ROOM, ReadJobOutcome())
        _record_missing(
            issues,
            _OTHER,
            ReadJobOutcome(missing_sensor_values=frozenset({"co2_extract_air"})),
        )
        create_issue.assert_not_called()
        delete_issue.assert_not_called()

    _record_missing(issues, _ROOM, _MISSING_CO2)
    reloaded = _issues(hass)
    with (
        patch.object(ir, "async_create_issue", autospec=True) as create_issue,
        patch.object(ir, "async_delete_issue", autospec=True) as delete_issue,
    ):
        reloaded.restore([_ROOM])
        create_issue.assert_not_called()
        delete_issue.assert_not_called()
    assert reloaded.raised == {("unit_1", "co2_extract_air")}

    # Active partial profile downgrade narrows the grouped issue while preserving ignore.
    _record_missing(issues, _ROOM, _MISSING_CO2_AND_HUMIDITY)
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)
    reloaded.restore([replace(_ROOM, profile="ii_f")])
    narrowed = _issue(hass, "unit_1")
    assert narrowed is not None
    assert narrowed.translation_key == "missing_humidity_extract_air"
    assert narrowed.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "humidity_extract_air",
    }
    assert narrowed.dismissed_version is not None
    assert reloaded.raised == {("unit_1", "humidity_extract_air")}


async def test_restore_migrates_mixed_grouped_and_legacy_issues_without_hiding_active_ones(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    registry = ir.async_get(hass)
    # 1. Active undismissed grouped issue + dismissed legacy issue on the same unit stays active.
    grouped_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    legacy_dismissed_id = _legacy_issue_id(_ENTRY_ID, "unit_1", "co2_extract_air")
    ir.async_create_issue(
        hass,
        DOMAIN,
        grouped_id,
        config_entry_id=_ENTRY_ID,
        data={"entry_id": _ENTRY_ID, "room_key": "unit_1", "sensors": "humidity_extract_air"},
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_humidity_extract_air",
    )
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_dismissed_id,
        config_entry_id=_ENTRY_ID,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    ir.async_ignore_issue(hass, DOMAIN, legacy_dismissed_id, True)

    # 2. Inactive undismissed legacy issue and malformed legacy issue are deleted without raising.
    legacy_inactive_id = _legacy_issue_id(_ENTRY_ID, "unit_2", "humidity_supply_air")
    legacy_malformed_id = _legacy_issue_id(_ENTRY_ID, "unit_2", "unknown_sensor")
    for issue_id in (legacy_inactive_id, legacy_malformed_id):
        ir.async_create_issue(
            hass,
            DOMAIN,
            issue_id,
            config_entry_id=_ENTRY_ID,
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key="missing_humidity_supply_air",
        )
    _deactivate_issue(hass, legacy_inactive_id)

    issues.restore([_ROOM, _OTHER])

    assert registry.async_get_issue(DOMAIN, legacy_dismissed_id) is None
    assert registry.async_get_issue(DOMAIN, legacy_inactive_id) is None
    assert registry.async_get_issue(DOMAIN, legacy_malformed_id) is None
    assert _issue(hass, "unit_2") is None

    combined = _issue(hass, "unit_1")
    assert combined is not None
    assert combined.dismissed_version is None
    assert combined.translation_key == "missing_multiple_sensors"
    assert combined.translation_placeholders == {
        "unit": "Bathroom 2",
        "profile": "M-WRG-II (-FC)",
        "count": "2",
    }
    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_1", "humidity_extract_air")}


async def test_grouped_issue_links_config_subentry_id_and_clears_on_subentry_removal(
    hass: HomeAssistant,
) -> None:
    entry = _add_entry(
        hass,
        "subentry_linked",
        {"key": "unit_1", "name": "Bath", "slave": 2, "profile": "ii_fc"},
    )
    (subentry,) = entry.subentries.values()
    linked_room = replace(_ROOM, subentry_id=subentry.subentry_id)
    unlinked_room = replace(_OTHER, subentry_id="missing_subentry")

    issues = MissingSensorIssues(hass, entry.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(linked_room, _MISSING_CO2)
        issues.record(unlinked_room, _MISSING_HUMIDITY)

    linked_issue = _issue(hass, "unit_1", entry.entry_id)
    unlinked_issue = _issue(hass, "unit_2", entry.entry_id)
    assert linked_issue is not None
    assert linked_issue.config_subentry_id == subentry.subentry_id
    assert unlinked_issue is not None
    assert unlinked_issue.config_subentry_id is None
    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}

    hass.config_entries.async_remove_subentry(entry, subentry.subentry_id)
    assert _issue(hass, "unit_1", entry.entry_id) is None
    assert issues.raised == {("unit_2", "humidity_supply_air")}


async def test_record_caps_missing_reads_while_issue_stays_raised(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _record_missing(issues, _ROOM, _MISSING_CO2)
    with patch.object(ir, "async_create_issue", autospec=True) as create_issue:
        _record_missing(issues, _ROOM, _MISSING_CO2, count=5)
        create_issue.assert_not_called()

    assert issues._missing_reads[("unit_1", "co2_extract_air")] == MISSING_SENSOR_ISSUE_AFTER_READS


async def test_record_recovers_if_issue_is_deleted_externally(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    _record_missing(issues, _ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None

    ir.async_delete_issue(hass, DOMAIN, missing_sensors_issue_id(_ENTRY_ID, "unit_1"))
    assert issues.raised == frozenset()

    _record_missing(issues, _ROOM, _MISSING_CO2, MISSING_SENSOR_ISSUE_AFTER_READS - 1)
    assert _issue(hass, "unit_1") is None

    issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None
    assert issues.raised == {("unit_1", "co2_extract_air")}


async def test_restore_and_repair_flow_do_not_cross_match_prefix_entry_ids(
    hass: HomeAssistant, repairs: RepairsFlowManager
) -> None:
    primary = _add_entry(
        hass,
        "prefix",
        {"key": "unit_1", "name": "Primary 1", "slave": 2, "profile": "ii_fc"},
        title="Primary",
    )
    secondary = _add_entry(
        hass,
        "prefix_2",
        {"key": "unit_1", "name": "Secondary 1", "slave": 2, "profile": "ii_fc"},
        title="Secondary",
    )

    secondary_issue_id = _raise_room_issue(hass, secondary.entry_id, _ROOM, _MISSING_CO2)
    # Also create a legacy issue for secondary without config_entry_id or data,
    # and one with only data["entry_id"] set (no config_entry_id).
    legacy_secondary_issue_id = _legacy_issue_id(
        secondary.entry_id, "unit_1", "humidity_extract_air"
    )
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_secondary_issue_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_humidity_extract_air",
    )
    data_only_secondary_issue_id = missing_sensors_issue_id(secondary.entry_id, "unit_2")
    ir.async_create_issue(
        hass,
        DOMAIN,
        data_only_secondary_issue_id,
        data={"entry_id": secondary.entry_id, "room_key": "unit_2", "sensor": "voc_supply_air"},
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_voc_supply_air",
    )

    # An issue explicitly linked to primary whose room_key starts with "2_" must still
    # be restored by primary even though secondary's entry_id is "prefix_2".
    primary_colliding_room = RoomConfig(key="2_room", name="Primary 2", profile="ii_fc", slave=3)
    _raise_room_issue(hass, primary.entry_id, primary_colliding_room, _MISSING_CO2)

    # Restoring primary must not delete secondary's issues even though "prefix_" is a prefix of "prefix_2_".
    restored_primary = MissingSensorIssues(hass, primary.entry_id, lambda room: room.name)
    restored_primary.restore([_ROOM, primary_colliding_room])
    assert restored_primary.raised == {("2_room", "co2_extract_air")}
    registry = ir.async_get(hass)
    assert registry.async_get_issue(DOMAIN, secondary_issue_id) is not None
    assert registry.async_get_issue(DOMAIN, legacy_secondary_issue_id) is not None
    assert registry.async_get_issue(DOMAIN, data_only_secondary_issue_id) is not None

    # After secondary is removed, opening its issue must abort rather than mutating primary.
    await hass.config_entries.async_remove(secondary.entry_id)
    ir.async_create_issue(
        hass,
        DOMAIN,
        secondary_issue_id,
        data={"entry_id": secondary.entry_id, "room_key": "unit_1", "sensors": "co2_extract_air"},
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": secondary_issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert registry.async_get_issue(DOMAIN, secondary_issue_id) is None
    (primary_subentry,) = primary.subentries.values()
    assert primary_subentry.data[CONF_PROFILE] == "ii_fc"


async def test_removing_the_entry_removes_the_issues(
    hass: HomeAssistant, base_entry: MockConfigEntry, issues: MissingSensorIssues
) -> None:
    _raise_both(issues)

    await hass.config_entries.async_remove(base_entry.entry_id)

    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is None
    assert issues.raised == frozenset()


async def test_app_only_sensors_never_raise_an_issue(
    hass: HomeAssistant, issues: MissingSensorIssues
) -> None:
    room = replace(_ROOM, profile="ii_fc_voc")
    # The app's register map is the only source for these two sensors, so a
    # placeholder says nothing about whether the profile is right.
    outcome = ReadJobOutcome(missing_sensor_values=frozenset({"co2_supply_air", "voc_extract_air"}))

    _record_missing(issues, room, outcome, count=2 * MISSING_SENSOR_ISSUE_AFTER_READS)

    assert issues.raised == frozenset()
    assert _issue(hass, "unit_1") is None


@pytest.mark.parametrize("profile", sorted(PROFILE_METADATA))
def test_every_issue_sensor_has_a_translation(
    profile: str, strings_issues: dict[str, object]
) -> None:
    room = RoomConfig(key="unit_1", name="Unit 1", profile=profile, slave=2)

    for sensor in placeholder_sensors(room):
        assert f"missing_{sensor}" in strings_issues
    assert "missing_multiple_sensors" in strings_issues


async def test_repair_flow_updates_subentry_profile_and_clears_issue(
    hass: HomeAssistant, repairs: RepairsFlowManager
) -> None:
    entry = _add_entry(
        hass,
        "repair_entry",
        {"key": "unit_0", "name": "Hallway", "slave": 2, "profile": "ii_plain"},
        {"key": "unit_1", "name": "Bathroom", "slave": 3, "profile": "ii_fc"},
    )
    issue_id = _raise_room_issue(hass, entry.entry_id, replace(_ROOM, slave=3), _MISSING_CO2)
    assert _issue(hass, "unit_1", entry.entry_id) is not None

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("step_id") == "profile"
    schema = result.get("data_schema")
    assert schema is not None
    assert schema({}) == {CONF_PROFILE: "ii_fc"}
    assert result.get("description_placeholders") == {
        "unit": "Bathroom",
        "profile": "M-WRG-II (-FC)",
    }

    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        finished = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "ii_f"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_called_once_with(entry.entry_id)
    by_key = {sub.data["key"]: sub for sub in entry.subentries.values()}
    assert by_key["unit_0"].data[CONF_PROFILE] == "ii_plain"
    assert by_key["unit_1"].data[CONF_PROFILE] == "ii_f"
    assert _issue(hass, "unit_1", entry.entry_id) is None


async def test_repair_flow_aborts_when_unit_was_removed_and_upgrades_legacy_issue(
    hass: HomeAssistant, repairs: RepairsFlowManager, issues: MissingSensorIssues
) -> None:
    legacy_issue_id = _legacy_issue_id(_ENTRY_ID, "unit_1", "co2_extract_air")
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_issue_id,
        config_entry_id=_ENTRY_ID,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    issues.restore([_ROOM])
    upgraded = _issue(hass, "unit_1")
    assert upgraded is not None
    assert upgraded.is_fixable
    assert ir.async_get(hass).async_get_issue(DOMAIN, legacy_issue_id) is None

    grouped_issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": grouped_issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert _issue(hass, "unit_1") is None

    fallback = await async_create_fix_flow(hass, "other_issue", None)
    assert isinstance(fallback, ConfirmRepairFlow)


async def test_repair_flow_rejects_unchanged_profile_with_inline_error(
    hass: HomeAssistant, repairs: RepairsFlowManager
) -> None:
    entry = _add_entry(
        hass,
        "same_profile_entry",
        {"key": "unit_1", "name": "Bathroom", "slave": 2, "profile": "ii_fc"},
    )
    issue_id = _raise_room_issue(hass, entry.entry_id, _ROOM, _MISSING_CO2)

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("step_id") == "profile"

    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        same = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "ii_fc"})
        assert same.get("type") is FlowResultType.FORM
        assert same.get("step_id") == "profile"
        assert same.get("errors") == {CONF_PROFILE: "profile_unchanged"}
        schedule_reload.assert_not_called()
        assert _issue(hass, "unit_1", entry.entry_id) is not None
        (subentry,) = entry.subentries.values()
        assert subentry.data[CONF_PROFILE] == "ii_fc"

        finished = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "ii_f"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_called_once_with(entry.entry_id)
    (updated_subentry,) = entry.subentries.values()
    assert updated_subentry.data[CONF_PROFILE] == "ii_f"
    assert _issue(hass, "unit_1", entry.entry_id) is None


@pytest.mark.parametrize("action", ["correct", "confirm"])
async def test_repair_flow_warns_on_model_family_mismatch_and_resolves_suffixed_keys(
    hass: HomeAssistant, repairs: RepairsFlowManager, action: str
) -> None:
    entry = _add_entry(
        hass,
        "mismatch_entry",
        {"key": "slave_2", "name": "First", "slave": 2, "profile": "ii_plain"},
        {
            "key": "slave_2_2",
            "name": "Second",
            "slave": 3,
            "profile": "ii_fc",
            "product_id": PRODUCT_ID_M_WRG_II,
        },
    )
    entry.add_update_listener(lambda _hass, _entry: asyncio.sleep(0))
    # Legacy issue without ``data`` must still resolve ``slave_2_2``, not ``slave_2``.
    issue_id = _legacy_issue_id(entry.entry_id, "slave_2_2", "co2_extract_air")
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("description_placeholders") == {
        "unit": "Second",
        "profile": "M-WRG-II (-FC)",
    }

    mismatch = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "s_f"})
    assert mismatch.get("type") is FlowResultType.FORM
    assert mismatch.get("step_id") == "confirm_profile_mismatch"
    assert mismatch.get("description_placeholders") == {
        "mismatches": "- **3**: M-WRG-II → M-WRG-S (-F)"
    }

    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        next_step = await repairs.async_configure(result["flow_id"], {"action": action})
        if action == "correct":
            assert next_step.get("type") is FlowResultType.FORM
            assert next_step.get("step_id") == "profile"
            retry_schema = next_step.get("data_schema")
            assert retry_schema is not None
            assert retry_schema({}) == {CONF_PROFILE: "s_f"}
            next_step = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "ii_f"})
    assert next_step.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_not_called()
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None
    subentries = {sub.data["key"]: sub for sub in entry.subentries.values()}
    assert subentries["slave_2"].data[CONF_PROFILE] == "ii_plain"
    assert subentries["slave_2_2"].data[CONF_PROFILE] == ("ii_f" if action == "correct" else "s_f")


async def test_repair_flow_confirm_mismatch_aborts_and_deletes_issue_if_unit_removed(
    hass: HomeAssistant, repairs: RepairsFlowManager
) -> None:
    entry = _add_entry(
        hass,
        "removed_mid_flow",
        {
            "key": "unit_1",
            "name": "Bathroom",
            "slave": 2,
            "profile": "ii_fc",
            "product_id": PRODUCT_ID_M_WRG_II,
        },
    )
    issue_id = _raise_room_issue(hass, entry.entry_id, _ROOM, _MISSING_CO2)

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    mismatch = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "s_f"})
    assert mismatch.get("type") is FlowResultType.FORM
    assert mismatch.get("step_id") == "confirm_profile_mismatch"

    (subentry,) = entry.subentries.values()
    hass.config_entries.async_remove_subentry(entry, subentry.subentry_id)

    aborted = await repairs.async_configure(result["flow_id"], {"action": "confirm"})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert _issue(hass, "unit_1", entry.entry_id) is None


async def test_repair_flow_prefix_collision_edge_cases_and_validation(
    hass: HomeAssistant, repairs: RepairsFlowManager
) -> None:
    primary = _add_entry(
        hass,
        "colliding",
        {"key": "2_unit_1", "name": "Primary 2_unit_1", "slave": 2, "profile": "ii_fc"},
        title="Primary",
    )
    secondary = _add_entry(
        hass,
        "colliding_2",
        {"key": "unit_1", "name": "Secondary unit_1", "slave": 2, "profile": "ii_fc"},
        title="Secondary",
    )
    other_domain = _add_entry(
        hass,
        "foreign_entry",
        title="Other",
        domain="other_integration",
    )

    # 1. Unattributed legacy issue resolves to the longer prefix-matching entry (``colliding_2``).
    legacy_id = _legacy_issue_id(secondary.entry_id, "unit_1", "co2_extract_air")
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    result = await repairs.async_init(DOMAIN, context={"issue_id": legacy_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("description_placeholders") == {
        "unit": "Secondary unit_1",
        "profile": "M-WRG-II (-FC)",
    }

    # 2. If ``colliding_2`` drops ``unit_1``, the issue must abort rather than mutating ``colliding``.
    (secondary_subentry,) = secondary.subentries.values()
    hass.config_entries.async_remove_subentry(secondary, secondary_subentry.subentry_id)
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": legacy_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert ir.async_get(hass).async_get_issue(DOMAIN, legacy_id) is None
    (primary_subentry,) = primary.subentries.values()
    assert primary_subentry.data[CONF_PROFILE] == "ii_fc"

    # 3. Mismatched data["room_key"], mismatched issue_id prefix, unknown legacy sensor,
    #    and foreign-domain entry_id all abort.
    for issue_id, issue_data in (
        (
            missing_sensors_issue_id(primary.entry_id, "2_unit_1"),
            {"entry_id": primary.entry_id, "room_key": "other_unit"},
        ),
        (
            missing_sensors_issue_id("other_entry", "2_unit_1"),
            {"entry_id": primary.entry_id, "room_key": "2_unit_1"},
        ),
        (_legacy_issue_id(primary.entry_id, "2_unit_1", "unknown_sensor"), None),
        (
            missing_sensors_issue_id(other_domain.entry_id, "unit_1"),
            {"entry_id": other_domain.entry_id, "room_key": "unit_1"},
        ),
    ):
        ir.async_create_issue(
            hass,
            DOMAIN,
            issue_id,
            data=issue_data,
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key="missing_co2_extract_air",
        )
        res = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
        assert res.get("type") is FlowResultType.ABORT
        assert res.get("reason") == "unknown_unit"
        assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None

    # 4. Empty data["entry_id"] falls back to issue.config_entry_id.
    fallback_id = missing_sensors_issue_id(primary.entry_id, "2_unit_1")
    ir.async_create_issue(
        hass,
        DOMAIN,
        fallback_id,
        config_entry_id=primary.entry_id,
        data={"entry_id": "", "room_key": "2_unit_1"},
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    fallback_form = await repairs.async_init(DOMAIN, context={"issue_id": fallback_id})
    assert fallback_form.get("type") is FlowResultType.FORM
    assert fallback_form.get("description_placeholders") == {
        "unit": "Primary 2_unit_1",
        "profile": "M-WRG-II (-FC)",
    }


async def test_repair_flow_skips_reload_if_profile_already_updated_before_confirm(
    hass: HomeAssistant, repairs: RepairsFlowManager
) -> None:
    entry = _add_entry(
        hass,
        "concurrent_profile_update",
        {
            "key": "unit_1",
            "name": "Bathroom",
            "slave": 2,
            "profile": "ii_fc",
            "product_id": PRODUCT_ID_M_WRG_II,
        },
    )
    issue_id = _raise_room_issue(hass, entry.entry_id, _ROOM, _MISSING_CO2)

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    mismatch = await repairs.async_configure(result["flow_id"], {CONF_PROFILE: "s_f"})
    assert mismatch.get("type") is FlowResultType.FORM
    assert mismatch.get("step_id") == "confirm_profile_mismatch"

    # Concurrently apply the exact same profile before the user confirms.
    (subentry,) = entry.subentries.values()
    hass.config_entries.async_update_subentry(
        entry, subentry, data={**subentry.data, CONF_PROFILE: "s_f"}
    )

    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        finished = await repairs.async_configure(result["flow_id"], {"action": "confirm"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_not_called()
    (final_subentry,) = entry.subentries.values()
    assert final_subentry.data[CONF_PROFILE] == "s_f"
    assert _issue(hass, "unit_1", entry.entry_id) is None
