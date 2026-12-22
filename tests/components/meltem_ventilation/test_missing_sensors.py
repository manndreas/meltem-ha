"""Tests for the repair issues of sensors that report no value."""

from __future__ import annotations

import asyncio
import json
from dataclasses import replace
from pathlib import Path

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN, PROFILE_METADATA
from custom_components.meltem_ventilation.missing_sensors import (
    MISSING_SENSOR_ISSUE_AFTER_READS,
    MissingSensorIssues,
)
from custom_components.meltem_ventilation.modbus_client import placeholder_sensors
from custom_components.meltem_ventilation.models import ReadJobOutcome, RoomConfig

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
    return ir.async_get(hass).async_get_issue(DOMAIN, f"missing_sensors_{_ENTRY_ID}_{room_key}")


def _issues(hass: HomeAssistant) -> MissingSensorIssues:
    return MissingSensorIssues(hass, _ENTRY_ID, lambda room: f"Bathroom {room.slave}")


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
    # Grouped issue with legacy singular data["sensor"] key.
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"missing_sensors_{_ENTRY_ID}_unit_1",
        config_entry_id=_ENTRY_ID,
        data={"entry_id": _ENTRY_ID, "room_key": "unit_1", "sensor": "co2_extract_air"},
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_co2_extract_air",
    )
    # Grouped issue without data, inferred from translation_key.
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"missing_sensors_{_ENTRY_ID}_unit_2",
        config_entry_id=_ENTRY_ID,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_humidity_supply_air",
    )
    # Grouped issue with unknown translation_key and no valid sensors gets cleaned up.
    orphan_id = f"missing_sensors_{_ENTRY_ID}_unit_3"
    ir.async_create_issue(
        hass,
        DOMAIN,
        orphan_id,
        config_entry_id=_ENTRY_ID,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_multiple_sensors",
    )

    issues = _issues(hass)
    issues.restore(
        [_ROOM, _OTHER, RoomConfig(key="unit_3", name="Unit 3", profile="ii_fc", slave=4)]
    )

    assert issues.raised == {("unit_1", "co2_extract_air"), ("unit_2", "humidity_supply_air")}
    assert ir.async_get(hass).async_get_issue(DOMAIN, orphan_id) is None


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

    ir.async_delete_issue(hass, DOMAIN, f"missing_sensors_{_ENTRY_ID}_unit_1")

    for _ in range(MISSING_SENSOR_ISSUE_AFTER_READS - 1):
        issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is None

    issues.record(_ROOM, _MISSING_CO2)
    assert _issue(hass, "unit_1") is not None


async def test_restore_and_repair_flow_do_not_cross_match_prefix_entry_ids(
    hass: HomeAssistant,
) -> None:
    from homeassistant.components.repairs import issue_handler, repairs_flow_manager
    from homeassistant.data_entry_flow import FlowResultType

    from custom_components.meltem_ventilation.const import CONF_PROFILE
    from custom_components.meltem_ventilation.units import unit_subentry_data

    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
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

    # Restoring primary must not delete secondary's issues even though "prefix_" is a prefix of "prefix_2_".
    MissingSensorIssues(hass, primary.entry_id, lambda room: room.name).restore([_ROOM])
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
    manager = repairs_flow_manager(hass)
    assert manager is not None
    aborted = await manager.async_init(DOMAIN, context={"issue_id": secondary_issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert ir.async_get(hass).async_get_issue(DOMAIN, secondary_issue_id) is None
    (primary_subentry,) = primary.subentries.values()
    assert primary_subentry.data[CONF_PROFILE] == "ii_fc"


async def test_removing_the_entry_removes_the_issues(
    hass: HomeAssistant, _entry: MockConfigEntry
) -> None:
    _raise_both(_issues(hass))

    await hass.config_entries.async_remove(_entry.entry_id)

    assert _issue(hass, "unit_1") is None
    assert _issue(hass, "unit_2") is None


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
    from homeassistant.components.repairs import issue_handler, repairs_flow_manager
    from homeassistant.data_entry_flow import FlowResultType

    from custom_components.meltem_ventilation.const import CONF_PROFILE
    from custom_components.meltem_ventilation.units import unit_subentry_data

    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="repair_entry",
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
    issue_id = f"missing_sensors_{entry.entry_id}_unit_1"
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is not None

    manager = repairs_flow_manager(hass)
    assert manager is not None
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
    (subentry,) = entry.subentries.values()
    assert subentry.data[CONF_PROFILE] == "ii_f"
    assert ir.async_get(hass).async_get_issue(DOMAIN, issue_id) is None


async def test_repair_flow_aborts_when_unit_was_removed_and_upgrades_legacy_issue(
    hass: HomeAssistant, _entry: MockConfigEntry
) -> None:
    from homeassistant.components.repairs import (
        ConfirmRepairFlow,
        issue_handler,
        repairs_flow_manager,
    )
    from homeassistant.data_entry_flow import FlowResultType

    from custom_components.meltem_ventilation.repairs import async_create_fix_flow

    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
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

    manager = repairs_flow_manager(hass)
    assert manager is not None
    grouped_issue_id = f"missing_sensors_{_ENTRY_ID}_unit_1"
    aborted = await manager.async_init(DOMAIN, context={"issue_id": grouped_issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "unknown_unit"
    assert _issue(hass, "unit_1") is None

    fallback = await async_create_fix_flow(hass, "other_issue", None)
    assert isinstance(fallback, ConfirmRepairFlow)


async def test_repair_flow_rejects_unchanged_profile_with_inline_error(
    hass: HomeAssistant,
) -> None:
    from homeassistant.components.repairs import issue_handler, repairs_flow_manager
    from homeassistant.data_entry_flow import FlowResultType

    from custom_components.meltem_ventilation.const import CONF_PROFILE
    from custom_components.meltem_ventilation.units import unit_subentry_data

    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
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
    issue_id = f"missing_sensors_{entry.entry_id}_unit_1"

    manager = repairs_flow_manager(hass)
    assert manager is not None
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
    from homeassistant.components.repairs import issue_handler, repairs_flow_manager
    from homeassistant.data_entry_flow import FlowResultType

    from custom_components.meltem_ventilation.const import CONF_PROFILE, PRODUCT_ID_M_WRG_II
    from custom_components.meltem_ventilation.units import unit_subentry_data

    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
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
    entry.add_update_listener(lambda _hass, _entry: asyncio.sleep(0))  # type: ignore[arg-type]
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

    manager = repairs_flow_manager(hass)
    assert manager is not None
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
    from homeassistant.components.repairs import issue_handler, repairs_flow_manager
    from homeassistant.data_entry_flow import FlowResultType

    from custom_components.meltem_ventilation.const import CONF_PROFILE, PRODUCT_ID_M_WRG_II
    from custom_components.meltem_ventilation.units import unit_subentry_data

    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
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
    issue_id = f"missing_sensors_{entry.entry_id}_unit_1"

    manager = repairs_flow_manager(hass)
    assert manager is not None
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
