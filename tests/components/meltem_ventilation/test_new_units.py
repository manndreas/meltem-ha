"""Tests for the repair issue and fix flow about units that are not set up."""

from __future__ import annotations

import asyncio
import types
from typing import Any
from unittest.mock import AsyncMock

import pytest
from homeassistant.components.repairs import issue_handler, repairs_flow_manager
from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import issue_registry as ir
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_PROFILE,
    DOMAIN,
    PRODUCT_ID_M_WRG,
    PRODUCT_ID_M_WRG_II,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemConnectionError
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.new_units import NewUnitIssue
from custom_components.meltem_ventilation.units import unit_subentry_data

from .common import mock_coordinator


@pytest.fixture(name="entry")
def entry_fixture(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
    entry.add_to_hass(hass)
    return entry


def _issue(hass: HomeAssistant, entry: MockConfigEntry) -> ir.IssueEntry | None:
    return ir.async_get(hass).async_get_issue(DOMAIN, f"new_units_{entry.entry_id}")


def _setup_repairs(hass: HomeAssistant) -> Any:
    hass.config.components.add(DOMAIN)
    hass.data["repairs"] = {}
    issue_handler.async_setup(hass)
    manager = repairs_flow_manager(hass)
    assert manager is not None
    return manager


def _attach_loaded_coordinator(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    *,
    slaves: list[int] | None = None,
    discover_error: Exception | None = None,
    probes: dict[int, UnitProbeResult] | None = None,
    new_unit_issue: NewUnitIssue | None = None,
) -> NewUnitIssue:
    coordinator = mock_coordinator()
    issue_tracker = new_unit_issue or NewUnitIssue(hass, entry.entry_id)
    coordinator.new_unit_issue = issue_tracker
    if discover_error is not None:
        coordinator.async_discover_gateway_units = AsyncMock(side_effect=discover_error)
    else:
        coordinator.async_discover_gateway_units = AsyncMock(return_value=slaves or [])
    probe_map = probes or {}
    coordinator.async_probe_slave_details = AsyncMock(
        side_effect=lambda slave: probe_map.get(slave, UnitProbeResult("plain", "basic"))
    )
    entry.runtime_data = types.SimpleNamespace(coordinator=coordinator)
    entry.mock_state(hass, ConfigEntryState.LOADED)
    return issue_tracker


async def test_units_that_are_not_set_up_raise_one_issue(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)

    issue.update([5, 2, 3], configured=[2])

    raised = _issue(hass, entry)
    assert raised is not None
    assert raised.translation_key == "new_units_found"
    assert raised.translation_placeholders == {"count": "2", "addresses": "3, 5"}
    assert raised.data == {"entry_id": entry.entry_id}
    assert raised.severity is ir.IssueSeverity.WARNING
    assert raised.config_entry_id == entry.entry_id
    assert raised.is_fixable
    assert not raised.is_persistent
    assert issue.new_units == (3, 5)


async def test_the_issue_follows_the_latest_unit_list(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)
    assert issue.new_units == ()
    issue.update([2, 3], configured=[2])
    issue.update([2, 3], configured=[2])

    issue.update([2, 3, 4], configured=[2, 3])
    raised = _issue(hass, entry)
    assert raised is not None
    assert raised.translation_placeholders == {"count": "1", "addresses": "4"}

    issue.update([2, 3, 4], configured=[2, 3, 4])
    assert _issue(hass, entry) is None
    assert issue.new_units == ()


async def test_the_first_check_removes_an_issue_of_an_earlier_run(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])

    # After a reload, for example once the unit was added.
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[3])

    assert _issue(hass, entry) is None


async def test_an_ignored_issue_stays_ignored_after_a_reload(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])
    ir.async_ignore_issue(hass, DOMAIN, f"new_units_{entry.entry_id}", True)

    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])

    raised = _issue(hass, entry)
    assert raised is not None
    assert raised.dismissed_version is not None


async def test_restore_drops_units_that_were_configured_before_reload(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).restore([2])
    assert _issue(hass, entry) is None

    NewUnitIssue(hass, entry.entry_id).update([3, 5], configured=[2])
    ir.async_ignore_issue(hass, DOMAIN, f"new_units_{entry.entry_id}", True)

    restored = NewUnitIssue(hass, entry.entry_id)
    restored.restore([2, 3])
    raised = _issue(hass, entry)
    assert raised is not None
    assert raised.translation_placeholders == {"count": "1", "addresses": "5"}
    assert raised.dismissed_version is not None
    assert restored.new_units == (5,)

    NewUnitIssue(hass, entry.entry_id).restore([2, 3, 5])
    assert _issue(hass, entry) is None


async def test_restore_upgrades_legacy_non_fixable_issue_and_keeps_ignored(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue_id = f"new_units_{entry.entry_id}"
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        config_entry_id=entry.entry_id,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
        translation_placeholders={"count": "1", "addresses": "4"},
    )
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)

    NewUnitIssue(hass, entry.entry_id).restore([2])

    upgraded = _issue(hass, entry)
    assert upgraded is not None
    assert upgraded.is_fixable
    assert upgraded.data == {"entry_id": entry.entry_id}
    assert upgraded.dismissed_version is not None


async def test_restore_deletes_active_issue_with_empty_or_malformed_addresses(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    ir.async_create_issue(
        hass,
        DOMAIN,
        f"new_units_{entry.entry_id}",
        config_entry_id=entry.entry_id,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
        translation_placeholders={"count": "0", "addresses": "not-a-number"},
    )

    restored = NewUnitIssue(hass, entry.entry_id)
    restored.restore([2])

    assert _issue(hass, entry) is None
    assert restored.new_units == ()


async def test_removing_the_entry_removes_the_issue(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])

    await hass.config_entries.async_remove(entry.entry_id)

    assert _issue(hass, entry) is None


async def test_new_units_repair_flow_adds_multiple_units_in_one_step(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        source="user",
        entry_id="fix_new_units",
        subentries_data=[
            unit_subentry_data(
                {"key": "slave_2", "name": "Existing", "slave": 2, "profile": "ii_plain"}
            )
        ],
    )
    entry.add_to_hass(hass)
    _attach_loaded_coordinator(
        hass,
        entry,
        slaves=[2, 3, 4],
        probes={
            3: UnitProbeResult(
                "fc",
                "R-Code R000003 | CO2",
                product_id=PRODUCT_ID_M_WRG_II,
                app_setup_code="R000003",
            ),
            4: UnitProbeResult(
                "f",
                "R-Code R000004 | humidity",
                product_id=PRODUCT_ID_M_WRG,
                app_setup_code="R000004",
            ),
        },
    )
    NewUnitIssue(hass, entry.entry_id).update([2, 3, 4], configured=[2])
    issue_id = f"new_units_{entry.entry_id}"

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("step_id") == "profiles"
    schema = result.get("data_schema")
    assert schema is not None
    assert schema({}) == {"slave_3": "ii_fc", "slave_4": "s_f"}
    placeholders = result.get("description_placeholders")
    assert placeholders == {
        "device_count": "2",
        "slave_3_details": ": M-WRG-II (R000003)",
        "slave_3_sensors": "rH, CO2",
        "slave_4_details": ": M-WRG (R000004)",
        "slave_4_sensors": "rH",
    }

    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    finished = await manager.async_configure(flow_id, {"slave_3": "ii_fc", "slave_4": "s_f"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    assert _issue(hass, entry) is None
    by_slave = {sub.data["slave"]: sub for sub in entry.subentries.values()}
    assert set(by_slave) == {2, 3, 4}
    assert by_slave[3].data[CONF_PROFILE] == "ii_fc"
    assert by_slave[4].data[CONF_PROFILE] == "s_f"


@pytest.mark.parametrize("action", ["correct", "confirm"])
async def test_new_units_repair_flow_handles_profile_mismatch(
    hass: HomeAssistant, action: str
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user", entry_id="mismatch_new")
    entry.add_to_hass(hass)
    entry.add_update_listener(lambda _hass, _entry: asyncio.sleep(0))
    _attach_loaded_coordinator(
        hass,
        entry,
        slaves=[3],
        probes={3: UnitProbeResult("f", "humidity", product_id=PRODUCT_ID_M_WRG_II)},
    )
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])
    issue_id = f"new_units_{entry.entry_id}"

    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    mismatch = await manager.async_configure(flow_id, {"slave_3": "s_f"})
    assert mismatch.get("step_id") == "confirm_profile_mismatch"

    next_step = await manager.async_configure(flow_id, {"action": action})
    if action == "correct":
        assert next_step.get("step_id") == "profiles"
        next_step = await manager.async_configure(flow_id, {"slave_3": "ii_f"})
    assert next_step.get("type") is FlowResultType.CREATE_ENTRY
    (subentry,) = entry.subentries.values()
    assert subentry.data[CONF_PROFILE] == ("ii_f" if action == "correct" else "s_f")


async def test_new_units_repair_flow_abort_paths(hass: HomeAssistant) -> None:
    manager = _setup_repairs(hass)

    # 1. Missing config entry deletes the issue and aborts.
    orphan_id = "new_units_missing_entry"
    ir.async_create_issue(
        hass,
        DOMAIN,
        orphan_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
    )
    aborted = await manager.async_init(DOMAIN, context={"issue_id": orphan_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
    assert ir.async_get(hass).async_get_issue(DOMAIN, orphan_id) is None

    # 2. Entry not loaded aborts without deleting issue.
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user", entry_id="unloaded_entry")
    entry.add_to_hass(hass)
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])
    issue_id = f"new_units_{entry.entry_id}"
    aborted = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
    assert _issue(hass, entry) is not None

    # 3. Gateway connection failure aborts.
    _attach_loaded_coordinator(hass, entry, discover_error=MeltemConnectionError("offline"))
    aborted = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "cannot_connect"

    # 4. No unconfigured units left deletes issue, syncs _reported, and allows future re-raise.
    tracker = NewUnitIssue(hass, entry.entry_id)
    tracker.update([3], configured=[])
    _attach_loaded_coordinator(hass, entry, slaves=[], new_unit_issue=tracker)
    aborted = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "no_new_units"
    assert _issue(hass, entry) is None
    assert tracker.new_units == ()

    # Same address appearing later re-raises cleanly.
    tracker.update([3], configured=[])
    assert _issue(hass, entry) is not None
    assert tracker.new_units == (3,)  # type: ignore[comparison-overlap]


async def test_new_units_repair_flow_handles_entry_or_unit_changed_mid_flow(
    hass: HomeAssistant,
) -> None:
    manager = _setup_repairs(hass)
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user", entry_id="mid_flow")
    entry.add_to_hass(hass)
    _attach_loaded_coordinator(hass, entry, slaves=[3])
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])
    issue_id = f"new_units_{entry.entry_id}"

    # Unit added concurrently before finishing the flow is skipped cleanly.
    result = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id = result.get("flow_id")
    assert isinstance(flow_id, str)
    hass.config_entries.async_add_subentry(
        entry,
        unit_subentry_data(
            {"key": "slave_3", "name": "Existing", "slave": 3, "profile": "ii_plain"}
        )
        if False
        else _subentry_obj(3),
    )
    finished = await manager.async_configure(flow_id, {"slave_3": "ii_plain"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY

    # Entry removed mid-flow aborts cleanly.
    NewUnitIssue(hass, entry.entry_id).update([4], configured=[3])
    _attach_loaded_coordinator(hass, entry, slaves=[3, 4])
    result2 = await manager.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id2 = result2.get("flow_id")
    assert isinstance(flow_id2, str)
    await hass.config_entries.async_remove(entry.entry_id)
    aborted = await manager.async_configure(flow_id2, {"slave_4": "ii_plain"})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"


def _subentry_obj(slave: int) -> Any:
    from types import MappingProxyType

    from homeassistant.config_entries import ConfigSubentry

    sub = unit_subentry_data(
        {"key": f"slave_{slave}", "name": "Existing", "slave": slave, "profile": "ii_plain"}
    )
    return ConfigSubentry(
        data=MappingProxyType(sub["data"]),
        subentry_type=sub["subentry_type"],
        title=sub["title"],
        unique_id=sub["unique_id"],
    )
