"""Tests for the repair issues of sensors that report no value."""

from __future__ import annotations

import asyncio
import json
from dataclasses import replace
from pathlib import Path
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.components.repairs import (
    ConfirmRepairFlow,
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


@pytest.fixture(autouse=True)
def _entry(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user", entry_id=_ENTRY_ID)
    entry.add_to_hass(hass)
    return entry


def _issue(hass: HomeAssistant, room_key: str) -> ir.IssueEntry | None:
    return ir.async_get(hass).async_get_issue(DOMAIN, missing_sensors_issue_id(_ENTRY_ID, room_key))


def _deactivate_issue(hass: HomeAssistant, issue_id: str) -> None:
    """Simulate Home Assistant reloading a non-persistent issue after restart."""

    registry = ir.async_get(hass)
    stored = registry.async_get_issue(DOMAIN, issue_id)
    assert stored is not None
    registry.issues[(DOMAIN, issue_id)] = replace(
        stored,
        active=False,
        data=None,
        is_fixable=None,
        severity=None,
        translation_key=None,
        translation_placeholders=None,
    )


def _issues(hass: HomeAssistant) -> MissingSensorIssues:
    return MissingSensorIssues(hass, _ENTRY_ID, lambda room: f"Bathroom {room.slave}")


def _setup_repairs(hass: HomeAssistant) -> Any:
    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
    manager = repairs_flow_manager(hass)
    assert manager is not None
    return manager


def _raise_both(issues: MissingSensorIssues) -> None:
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
        issues.record(_OTHER, _MISSING_HUMIDITY)


async def test_issue_is_raised_after_repeated_placeholders(hass: HomeAssistant) -> None:
    issues = _issues(hass)

    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS - 1):
        issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is None

    issues.record(_ROOM, _MISSING_CO2)

    issue = _issue(hass, "unit_1")
    assert issue is not None
    assert issue.translation_key == "missing_co2_extract_air"
    assert issue.translation_placeholders == {"unit": "Bathroom 2", "profile": "M-WRG-II (-FC)"}
    assert issue.severity is ir.IssueSeverity.WARNING
    assert issue.config_entry_id == _ENTRY_ID
    assert issue.is_fixable
    assert issue.data == {
        "entry_id": _ENTRY_ID,
        "room_key": "unit_1",
        "sensors": "co2_extract_air",
    }
    assert not issue.is_persistent
    assert issues.raised == {("unit_1", "co2_extract_air")}


async def test_multiple_missing_sensors_consolidate_into_one_unit_issue(
    hass: HomeAssistant,
) -> None:
    issues = _issues(hass)

    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2_AND_HUMIDITY)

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

    # Once the last sensor recovers, the grouped issue is removed.
    issues.record(_ROOM, ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air"})))
    assert _issue(hass, "unit_1") is None
    assert issues.raised == frozenset()


async def test_a_value_resets_the_count_and_clears_the_issue(hass: HomeAssistant) -> None:
    issues = _issues(hass)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS - 1):
        issues.record(_ROOM, _MISSING_CO2)
    issues.record(_ROOM, _CO2_BACK)
    issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is None

    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None

    issues.record(_ROOM, _CO2_BACK)
    assert _issue(hass, "unit_1") is None
    assert issues.raised == frozenset()


async def test_restore_keeps_issues_that_still_apply(hass: HomeAssistant) -> None:
    _raise_both(_issues(hass))
    ir.async_ignore_issue(hass, DOMAIN, f"missing_sensors_{_ENTRY_ID}_unit_1", True)

    # After a reload with the same units and profiles.
    issues = _issues(hass)
    issues.restore([_ROOM, _OTHER])

    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}
    ignored = _issue(hass, "unit_1")
    assert ignored is not None
    assert ignored.dismissed_version is not None
    # Another placeholder does not raise the issue again ...
    issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") == ignored
    # ... but a reading clears it.
    issues.record(_ROOM, _CO2_BACK)
    assert _issue(hass, "unit_1") is None


async def test_restore_drops_issues_of_removed_units_and_sensors(hass: HomeAssistant) -> None:
    _raise_both(_issues(hass))
    unrelated = ("other_domain", "missing_sensors_entry_unit_1")
    ir.async_create_issue(
        hass,
        unrelated[0],
        unrelated[1],
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="other",
    )

    # unit_1 now has a profile without CO2, and unit_2 was removed.
    issues = _issues(hass)
    issues.restore([RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)])

    assert issues.raised == frozenset()
    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is None
    assert ir.async_get(hass).async_get_issue(*unrelated) is not None


async def test_restore_leaves_inactive_issues_to_the_next_readings(hass: HomeAssistant) -> None:
    _raise_both(_issues(hass))
    registry = ir.async_get(hass)
    issue_id = f"missing_sensors_{_ENTRY_ID}_unit_1"
    # Home Assistant restores issues of an earlier start as inactive.
    registry.issues[(DOMAIN, issue_id)] = replace(registry.issues[(DOMAIN, issue_id)], active=False)

    issues = _issues(hass)
    issues.restore([_ROOM])

    assert issues.raised == frozenset()
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    issue = _issue(hass, "unit_1")
    assert issue is not None
    assert issue.active


async def test_record_clears_inactive_post_restart_issue_when_value_arrives(
    hass: HomeAssistant,
) -> None:
    _raise_both(_issues(hass))
    ir.async_ignore_issue(hass, DOMAIN, f"missing_sensors_{_ENTRY_ID}_unit_1", True)
    registry = ir.async_get(hass)
    issue_id = f"missing_sensors_{_ENTRY_ID}_unit_1"
    registry.issues[(DOMAIN, issue_id)] = replace(registry.issues[(DOMAIN, issue_id)], active=False)

    issues = _issues(hass)
    issues.restore([_ROOM, _OTHER])
    assert ("unit_1", "co2_extract_air") not in issues.raised

    issues.record(_ROOM, _CO2_BACK)

    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is not None


async def test_restore_refreshes_changed_placeholders_and_keeps_ignored_status(
    hass: HomeAssistant,
) -> None:
    _raise_both(_issues(hass))
    issue_id = f"missing_sensors_{_ENTRY_ID}_unit_1"
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)

    renamed = MissingSensorIssues(hass, _ENTRY_ID, lambda _room: "Living Room")
    renamed.restore([RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc_voc", slave=2)])

    refreshed = _issue(hass, "unit_1")
    assert refreshed is not None
    assert refreshed.translation_placeholders == {
        "unit": "Living Room",
        "profile": "M-WRG-II (O/VOC-AUL)",
    }
    assert refreshed.dismissed_version is not None


async def test_restore_migrates_legacy_per_sensor_issues_to_grouped_issue(
    hass: HomeAssistant,
) -> None:
    legacy_co2 = f"missing_sensor_{_ENTRY_ID}_unit_1_co2_extract_air"
    legacy_hum = f"missing_sensor_{_ENTRY_ID}_unit_1_humidity_extract_air"
    legacy_stale = f"missing_sensor_{_ENTRY_ID}_unit_9_co2_extract_air"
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

    issues = _issues(hass)
    issues.restore([_ROOM])

    registry = ir.async_get(hass)
    assert registry.async_get_issue(DOMAIN, legacy_co2) is None
    assert registry.async_get_issue(DOMAIN, legacy_hum) is None
    assert registry.async_get_issue(DOMAIN, legacy_stale) is None
    grouped = _issue(hass, "unit_1")
    assert grouped is not None
    assert grouped.translation_key == "missing_multiple_sensors"
    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_1", "humidity_extract_air")}


@pytest.mark.parametrize("active", [True, False])
async def test_restore_migrates_ignored_legacy_issue_and_preserves_dismissed_state(
    hass: HomeAssistant, active: bool
) -> None:
    legacy_co2 = f"missing_sensor_{_ENTRY_ID}_unit_1_co2_extract_air"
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
    registry = ir.async_get(hass)
    if not active:
        registry.issues[(DOMAIN, legacy_co2)] = replace(
            registry.issues[(DOMAIN, legacy_co2)], active=False
        )

    issues = _issues(hass)
    issues.restore([_ROOM])

    assert registry.async_get_issue(DOMAIN, legacy_co2) is None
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
    hass: HomeAssistant,
) -> None:
    # 1. Partial profile downgrade while inactive: ii_fc -> ii_f drops co2_extract_air.
    issues = _issues(hass)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2_AND_HUMIDITY)
    registry = ir.async_get(hass)
    issue_id = f"missing_sensors_{_ENTRY_ID}_unit_1"
    registry.issues[(DOMAIN, issue_id)] = replace(registry.issues[(DOMAIN, issue_id)], active=False)

    downgraded_room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
    restored = _issues(hass)
    restored.restore([downgraded_room])
    assert _issue(hass, "unit_1") is not None

    restored.record(
        downgraded_room, ReadJobOutcome(sensor_values=frozenset({"humidity_extract_air"}))
    )
    assert _issue(hass, "unit_1") is None

    # 2. Split-component recovery across two separate polls while inactive.
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        restored.record(
            downgraded_room,
            ReadJobOutcome(
                missing_sensor_values=frozenset({"humidity_extract_air", "humidity_supply_air"})
            ),
        )
    registry.issues[(DOMAIN, issue_id)] = replace(registry.issues[(DOMAIN, issue_id)], active=False)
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
    hass: HomeAssistant,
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

    issues = _issues(hass)
    issues.restore(
        [
            _ROOM,
            _OTHER,
            RoomConfig(key="unit_3", name="Unit 3", profile="ii_fc", slave=4),
            RoomConfig(key="unit_4", name="Unit 4", profile="ii_fc", slave=5),
        ]
    )

    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}
    assert ir.async_get(hass).async_get_issue(DOMAIN, orphan_id) is None
    assert ir.async_get(hass).async_get_issue(DOMAIN, other_orphan_id) is None


async def test_inactive_issue_after_real_restart_preserves_ignore_and_reactivates_or_clears(
    hass: HomeAssistant,
) -> None:
    issues = _issues(hass)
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
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS - 1):
        restored.record(_ROOM, _MISSING_CO2)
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
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        restored2.record(_ROOM, _MISSING_CO2)
    _deactivate_issue(hass, issue_id)
    plain_room = replace(_ROOM, profile="ii_plain")
    _issues(hass).restore([plain_room, _OTHER])
    assert _issue(hass, "unit_1") is None

    # Without restore() (same live tracker deactivated externally), record() still
    # preserves the inactive issue until all expected sensors report or threshold triggers.
    live = _issues(hass)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        live.record(_ROOM, _MISSING_CO2)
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
    hass: HomeAssistant,
) -> None:
    issues = _issues(hass)
    # Non-sensor polls (such as airflow jobs) and sensors not in the room's profile are ignored.
    with (
        patch("homeassistant.helpers.issue_registry.async_create_issue") as create_issue,
        patch("homeassistant.helpers.issue_registry.async_delete_issue") as delete_issue,
    ):
        issues.record(_ROOM, ReadJobOutcome())
        for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
            issues.record(
                _OTHER, ReadJobOutcome(missing_sensor_values=frozenset({"co2_extract_air"}))
            )
        create_issue.assert_not_called()
        delete_issue.assert_not_called()

    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    with (
        patch("homeassistant.helpers.issue_registry.async_create_issue") as create_issue,
        patch("homeassistant.helpers.issue_registry.async_delete_issue") as delete_issue,
    ):
        issues.restore([_ROOM])
        create_issue.assert_not_called()
        delete_issue.assert_not_called()

    # Active partial profile downgrade narrows the grouped issue while preserving ignore.
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2_AND_HUMIDITY)
    issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)
    issues.restore([replace(_ROOM, profile="ii_f")])
    narrowed = _issue(hass, "unit_1")
    assert narrowed is not None
    assert narrowed.translation_key == "missing_humidity_extract_air"
    assert narrowed.dismissed_version is not None
    assert issues.raised == {("unit_1", "humidity_extract_air")}


async def test_restore_migrates_mixed_grouped_and_legacy_issues_without_hiding_active_ones(
    hass: HomeAssistant,
) -> None:
    registry = ir.async_get(hass)
    # 1. Active undismissed grouped issue + dismissed legacy issue on the same unit stays active.
    grouped_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    legacy_dismissed_id = f"missing_sensor_{_ENTRY_ID}_unit_1_co2_extract_air"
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
    legacy_inactive_id = f"missing_sensor_{_ENTRY_ID}_unit_2_humidity_supply_air"
    legacy_malformed_id = f"missing_sensor_{_ENTRY_ID}_unit_2_unknown_sensor"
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

    issues = _issues(hass)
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
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="subentry_linked",
        subentries_data=[
            unit_subentry_data({"key": "unit_1", "name": "Bath", "slave": 2, "profile": "ii_fc"})
        ],
    )
    entry.add_to_hass(hass)
    (subentry,) = entry.subentries.values()
    linked_room = replace(_ROOM, subentry_id=subentry.subentry_id)
    unlinked_room = replace(_OTHER, subentry_id="missing_subentry")

    issues = MissingSensorIssues(hass, entry.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(linked_room, _MISSING_CO2)
        issues.record(unlinked_room, _MISSING_HUMIDITY)

    registry = ir.async_get(hass)
    linked_issue = registry.async_get_issue(
        DOMAIN, missing_sensors_issue_id(entry.entry_id, "unit_1")
    )
    unlinked_issue = registry.async_get_issue(
        DOMAIN, missing_sensors_issue_id(entry.entry_id, "unit_2")
    )
    assert linked_issue is not None
    assert linked_issue.config_subentry_id == subentry.subentry_id
    assert unlinked_issue is not None
    assert unlinked_issue.config_subentry_id is None
    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}

    hass.config_entries.async_remove_subentry(entry, subentry.subentry_id)
    assert (
        registry.async_get_issue(DOMAIN, missing_sensors_issue_id(entry.entry_id, "unit_1")) is None
    )
    assert issues.raised == {("unit_2", "humidity_supply_air")}


async def test_record_caps_missing_reads_while_issue_stays_raised(hass: HomeAssistant) -> None:
    issues = _issues(hass)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS + 5):
        issues.record(_ROOM, _MISSING_CO2)

    assert issues._missing_reads[("unit_1", "co2_extract_air")] == MISSING_SENSOR_ISSUE_AFTER_READS


async def test_record_recovers_if_issue_is_deleted_externally(hass: HomeAssistant) -> None:
    issues = _issues(hass)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None

    ir.async_delete_issue(hass, DOMAIN, missing_sensors_issue_id(_ENTRY_ID, "unit_1"))
    assert issues.raised == frozenset()

    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS - 1):
        issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is None

    issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None


async def test_restore_and_repair_flow_do_not_cross_match_prefix_entry_ids(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    primary = MockConfigEntry(
        domain=DOMAIN,
        title="Primary",
        source="user",
        entry_id="prefix",
        subentries_data=[
            unit_subentry_data(
                {"key": "unit_1", "name": "Primary 1", "slave": 2, "profile": "ii_fc"}
            )
        ],
    )
    secondary = MockConfigEntry(
        domain=DOMAIN,
        title="Secondary",
        source="user",
        entry_id="prefix_2",
        subentries_data=[
            unit_subentry_data(
                {"key": "unit_1", "name": "Secondary 1", "slave": 2, "profile": "ii_fc"}
            )
        ],
    )
    primary.add_to_hass(hass)
    secondary.add_to_hass(hass)

    secondary_issues = MissingSensorIssues(hass, secondary.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        secondary_issues.record(_ROOM, _MISSING_CO2)
    secondary_issue_id = f"missing_sensors_{secondary.entry_id}_unit_1"
    # Also create a legacy issue for secondary without config_entry_id or data,
    # and one with only data["entry_id"] set (no config_entry_id).
    legacy_secondary_issue_id = f"missing_sensor_{secondary.entry_id}_unit_1_humidity_extract_air"
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_secondary_issue_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_humidity_extract_air",
    )
    data_only_secondary_issue_id = f"missing_sensors_{secondary.entry_id}_unit_2"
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
    primary_issues = MissingSensorIssues(hass, primary.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        primary_issues.record(primary_colliding_room, _MISSING_CO2)

    # Restoring primary must not delete secondary's issues even though "prefix_" is a prefix of "prefix_2_".
    restored_primary = MissingSensorIssues(hass, primary.entry_id, lambda room: room.name)
    restored_primary.restore([_ROOM, primary_colliding_room])
    assert restored_primary.raised == {("2_room", "co2_extract_air")}
    assert ir.async_get(hass).async_get_issue(DOMAIN, secondary_issue_id) is not None
    assert ir.async_get(hass).async_get_issue(DOMAIN, legacy_secondary_issue_id) is not None
    assert ir.async_get(hass).async_get_issue(DOMAIN, data_only_secondary_issue_id) is not None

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
    aborted = await manager.async_init(DOMAIN, context={"issue_id": secondary_issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert ir.async_get(hass).async_get_issue(DOMAIN, secondary_issue_id) is None
    (primary_subentry,) = primary.subentries.values()
    assert primary_subentry.data[CONF_PROFILE] == "ii_fc"


async def test_removing_the_entry_removes_the_issues(
    hass: HomeAssistant, _entry: MockConfigEntry
) -> None:
    issues = _issues(hass)
    _raise_both(issues)

    await hass.config_entries.async_remove(_entry.entry_id)

    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is None
    assert issues.raised == frozenset()


async def test_app_only_sensors_never_raise_an_issue(hass: HomeAssistant) -> None:
    room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc_voc", slave=2)
    issues = _issues(hass)
    # The app's register map is the only source for these two sensors, so a
    # placeholder says nothing about whether the profile is right.
    outcome = ReadJobOutcome(missing_sensor_values=frozenset({"co2_supply_air", "voc_extract_air"}))

    for _ in range(2 * MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(room, outcome)

    assert issues.raised == frozenset()
    assert _issue(hass, "unit_1") is None


@pytest.mark.parametrize("profile", sorted(PROFILE_METADATA))
def test_every_issue_sensor_has_a_translation(profile: str) -> None:
    strings = json.loads(
        (Path(__file__).parents[3] / "custom_components" / DOMAIN / "strings.json").read_text(
            encoding="utf-8"
        )
    )
    room = RoomConfig(key="unit_1", name="Unit 1", profile=profile, slave=2)

    for sensor in placeholder_sensors(room):
        assert f"missing_{sensor}" in strings["issues"]
    assert "missing_multiple_sensors" in strings["issues"]


async def test_repair_flow_updates_subentry_profile_and_clears_issue(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="repair_entry",
        subentries_data=[
            unit_subentry_data(
                {"key": "unit_0", "name": "Hallway", "slave": 2, "profile": "ii_plain"}
            ),
            unit_subentry_data(
                {"key": "unit_1", "name": "Bathroom", "slave": 3, "profile": "ii_fc"}
            ),
        ],
    )
    entry.add_to_hass(hass)
    issues = MissingSensorIssues(hass, entry.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    issue_id = missing_sensors_issue_id(entry.entry_id, "unit_1")
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is not None

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("step_id") == "profile"
    assert result.get("description_placeholders") == {
        "unit": "Bathroom",
        "profile": "M-WRG-II (-FC)",
    }

    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    finished = await manager.async_configure(flow_id, {CONF_PROFILE: "ii_f"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    by_key = {sub.data["key"]: sub for sub in entry.subentries.values()}
    assert by_key["unit_0"].data[CONF_PROFILE] == "ii_plain"
    assert by_key["unit_1"].data[CONF_PROFILE] == "ii_f"
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None


async def test_repair_flow_aborts_when_unit_was_removed_and_upgrades_legacy_issue(
    hass: HomeAssistant, _entry: MockConfigEntry
) -> None:
    manager = _setup_repairs(hass)
    legacy_issue_id = f"missing_sensor_{_ENTRY_ID}_unit_1_co2_extract_air"
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_issue_id,
        config_entry_id=_ENTRY_ID,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    issues = _issues(hass)
    issues.restore([_ROOM])
    upgraded = _issue(hass, "unit_1")
    assert upgraded is not None and upgraded.is_fixable
    assert ir.async_get(hass).async_get_issue(DOMAIN, legacy_issue_id) is None

    grouped_issue_id = missing_sensors_issue_id(_ENTRY_ID, "unit_1")
    aborted = await manager.async_init(DOMAIN, context={"issue_id": grouped_issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert _issue(hass, "unit_1") is None

    fallback = await async_create_fix_flow(hass, "other_issue", None)
    assert isinstance(fallback, ConfirmRepairFlow)


async def test_repair_flow_rejects_unchanged_profile_with_inline_error(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="same_profile_entry",
        subentries_data=[
            unit_subentry_data(
                {"key": "unit_1", "name": "Bathroom", "slave": 2, "profile": "ii_fc"}
            )
        ],
    )
    entry.add_to_hass(hass)
    issues = MissingSensorIssues(hass, entry.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    issue_id = missing_sensors_issue_id(entry.entry_id, "unit_1")

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    same = await manager.async_configure(flow_id, {CONF_PROFILE: "ii_fc"})
    assert same.get("type") is FlowResultType.FORM
    assert same.get("step_id") == "profile"
    assert same.get("errors") == {CONF_PROFILE: "profile_unchanged"}
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is not None

    finished = await manager.async_configure(flow_id, {CONF_PROFILE: "ii_f"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None


@pytest.mark.parametrize("action", ["correct", "confirm"])
async def test_repair_flow_warns_on_model_family_mismatch_and_resolves_suffixed_keys(
    hass: HomeAssistant, action: str
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="mismatch_entry",
        subentries_data=[
            unit_subentry_data(
                {"key": "slave_2", "name": "First", "slave": 2, "profile": "ii_plain"}
            ),
            unit_subentry_data(
                {
                    "key": "slave_2_2",
                    "name": "Second",
                    "slave": 3,
                    "profile": "ii_fc",
                    "product_id": PRODUCT_ID_M_WRG_II,
                }
            ),
        ],
    )
    entry.add_to_hass(hass)
    entry.add_update_listener(lambda _hass, _entry: asyncio.sleep(0))
    # Legacy issue without ``data`` must still resolve ``slave_2_2``, not ``slave_2``.
    issue_id = f"missing_sensor_{entry.entry_id}_slave_2_2_co2_extract_air"
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("description_placeholders") == {
        "unit": "Second",
        "profile": "M-WRG-II (-FC)",
    }
    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)

    mismatch = await manager.async_configure(flow_id, {CONF_PROFILE: "s_f"})
    assert mismatch.get("type") is FlowResultType.FORM
    assert mismatch.get("step_id") == "confirm_profile_mismatch"
    assert mismatch.get("description_placeholders") == {
        "mismatches": "- **3**: M-WRG-II → M-WRG-S (-F)"
    }

    next_step = await manager.async_configure(flow_id, {"action": action})
    if action == "correct":
        assert next_step.get("type") is FlowResultType.FORM
        assert next_step.get("step_id") == "profile"
        next_step = await manager.async_configure(flow_id, {CONF_PROFILE: "ii_f"})
    assert next_step.get("type") is FlowResultType.CREATE_ENTRY
    subentries = {sub.data["key"]: sub for sub in entry.subentries.values()}
    assert subentries["slave_2"].data[CONF_PROFILE] == "ii_plain"
    assert subentries["slave_2_2"].data[CONF_PROFILE] == ("ii_f" if action == "correct" else "s_f")


async def test_repair_flow_confirm_mismatch_aborts_and_deletes_issue_if_unit_removed(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="removed_mid_flow",
        subentries_data=[
            unit_subentry_data(
                {
                    "key": "unit_1",
                    "name": "Bathroom",
                    "slave": 2,
                    "profile": "ii_fc",
                    "product_id": PRODUCT_ID_M_WRG_II,
                }
            )
        ],
    )
    entry.add_to_hass(hass)
    issues = MissingSensorIssues(hass, entry.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    issue_id = missing_sensors_issue_id(entry.entry_id, "unit_1")

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    mismatch = await manager.async_configure(flow_id, {CONF_PROFILE: "s_f"})
    assert mismatch.get("step_id") == "confirm_profile_mismatch"

    (subentry,) = entry.subentries.values()
    hass.config_entries.async_remove_subentry(entry, subentry.subentry_id)

    aborted = await manager.async_configure(flow_id, {"action": "confirm"})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None


async def test_repair_flow_prefix_collision_edge_cases_and_validation(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    primary = MockConfigEntry(
        domain=DOMAIN,
        title="Primary",
        source="user",
        entry_id="colliding",
        subentries_data=[
            unit_subentry_data(
                {"key": "2_unit_1", "name": "Primary 2_unit_1", "slave": 2, "profile": "ii_fc"}
            )
        ],
    )
    secondary = MockConfigEntry(
        domain=DOMAIN,
        title="Secondary",
        source="user",
        entry_id="colliding_2",
        subentries_data=[
            unit_subentry_data(
                {"key": "unit_1", "name": "Secondary unit_1", "slave": 2, "profile": "ii_fc"}
            )
        ],
    )
    other_domain = MockConfigEntry(
        domain="other_integration",
        title="Other",
        source="user",
        entry_id="foreign_entry",
    )
    primary.add_to_hass(hass)
    secondary.add_to_hass(hass)
    other_domain.add_to_hass(hass)

    # 1. Unattributed legacy issue resolves to the longer prefix-matching entry (``colliding_2``).
    legacy_id = f"missing_sensor_{secondary.entry_id}_unit_1_co2_extract_air"
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    result = await manager.async_init(DOMAIN, context={"issue_id": legacy_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("description_placeholders") == {
        "unit": "Secondary unit_1",
        "profile": "M-WRG-II (-FC)",
    }

    # 2. If ``colliding_2`` drops ``unit_1``, the issue must abort rather than mutating ``colliding``.
    (secondary_subentry,) = secondary.subentries.values()
    hass.config_entries.async_remove_subentry(secondary, secondary_subentry.subentry_id)
    aborted = await manager.async_init(DOMAIN, context={"issue_id": legacy_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert ir.async_get(hass).async_get_issue(DOMAIN, legacy_id) is None

    # 3. Mismatched data["room_key"], unknown legacy sensor, and foreign-domain entry_id all abort.
    for issue_id, issue_data in (
        (
            missing_sensors_issue_id(primary.entry_id, "2_unit_1"),
            {"entry_id": primary.entry_id, "room_key": "other_unit"},
        ),
        (f"missing_sensor_{primary.entry_id}_2_unit_1_unknown_sensor", None),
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
        res = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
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
    fallback_form = await manager.async_init(DOMAIN, context={"issue_id": fallback_id})
    assert fallback_form.get("type") is FlowResultType.FORM
    assert fallback_form.get("description_placeholders") == {
        "unit": "Primary 2_unit_1",
        "profile": "M-WRG-II (-FC)",
    }


async def test_repair_flow_skips_reload_if_profile_already_updated_before_confirm(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="concurrent_profile_update",
        subentries_data=[
            unit_subentry_data(
                {
                    "key": "unit_1",
                    "name": "Bathroom",
                    "slave": 2,
                    "profile": "ii_fc",
                    "product_id": PRODUCT_ID_M_WRG_II,
                }
            )
        ],
    )
    entry.add_to_hass(hass)
    issues = MissingSensorIssues(hass, entry.entry_id, lambda room: room.name)
    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS):
        issues.record(_ROOM, _MISSING_CO2)
    issue_id = missing_sensors_issue_id(entry.entry_id, "unit_1")

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    mismatch = await manager.async_configure(flow_id, {CONF_PROFILE: "s_f"})
    assert mismatch.get("step_id") == "confirm_profile_mismatch"

    # Concurrently apply the exact same profile before the user confirms.
    (subentry,) = entry.subentries.values()
    hass.config_entries.async_update_subentry(
        entry, subentry, data={**subentry.data, CONF_PROFILE: "s_f"}
    )

    with patch.object(hass.config_entries, "async_schedule_reload") as schedule_reload:
        finished = await manager.async_configure(flow_id, {"action": "confirm"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_not_called()
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None
