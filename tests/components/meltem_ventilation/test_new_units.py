"""Tests for the repair issue and fix flow about units that are not set up."""

from __future__ import annotations

import asyncio
import dataclasses
import types
from unittest.mock import MagicMock, patch

import pytest
from homeassistant.components.repairs import (
    RepairsFlowManager,
    issue_handler,
    repairs_flow_manager,
)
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
from custom_components.meltem_ventilation.new_units import (
    NewUnitIssue,
    new_units_issue_id,
)
from custom_components.meltem_ventilation.units import unit_subentry

from ._flow_helpers import new_units_issue
from .common import mock_coordinator


@pytest.fixture(name="repairs")
def repairs_fixture(hass: HomeAssistant) -> RepairsFlowManager:
    """Initialize the repairs flow manager for the Meltem domain."""

    hass.config.components.add(DOMAIN)
    issue_handler.async_setup(hass)
    return repairs_flow_manager(hass)


def _reported_units(tracker: NewUnitIssue) -> tuple[int, ...]:
    """Read ``tracker.new_units`` without mypy narrowing across state mutations."""

    return tracker.new_units


def _deactivate_issue(hass: HomeAssistant, issue_id: str) -> None:
    """Simulate Home Assistant reloading a non-persistent issue after restart."""

    registry = ir.async_get(hass)
    stored = registry.async_get_issue(DOMAIN, issue_id)
    assert stored is not None
    registry.issues[(DOMAIN, issue_id)] = dataclasses.replace(
        stored,
        active=False,
        data=None,
        is_fixable=None,
        severity=None,
        translation_key=None,
        translation_placeholders=None,
    )


def _attach_loaded_coordinator(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    *,
    slaves: list[int] | None = None,
    discover_error: Exception | None = None,
    probes: dict[int, UnitProbeResult] | None = None,
    new_unit_issue: NewUnitIssue | None = None,
) -> MagicMock:
    coordinator = mock_coordinator()
    coordinator.new_unit_issue = new_unit_issue or NewUnitIssue(hass, entry.entry_id)
    if discover_error is not None:
        coordinator.async_discover_gateway_units.side_effect = discover_error
    else:
        coordinator.async_discover_gateway_units.return_value = list(slaves or ())
    probe_map = probes or {}
    coordinator.async_probe_slave_details.side_effect = lambda slave: probe_map.get(
        slave, UnitProbeResult("plain", "basic")
    )
    entry.runtime_data = types.SimpleNamespace(coordinator=coordinator)
    entry.mock_state(hass, ConfigEntryState.LOADED)
    return coordinator


async def test_units_that_are_not_set_up_raise_one_issue(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)

    assert issue.update([5, 2, 3], configured=[2]) == (3, 5)

    raised = new_units_issue(hass, entry)
    assert raised is not None
    assert raised.translation_key == "new_units_found"
    assert raised.translation_placeholders == {"count": "2", "addresses": "3, 5"}
    assert raised.data == {"entry_id": entry.entry_id}
    assert raised.severity is ir.IssueSeverity.WARNING
    assert raised.config_entry_id == entry.entry_id
    assert raised.is_fixable
    assert not raised.is_persistent
    assert issue.new_units == (3, 5)


async def test_update_filters_invalid_and_gateway_slave_addresses(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)

    assert issue.update([-1, 0, 1, 2, 3, 16, 17, 99, 3], configured=[2]) == (3, 16)

    raised = new_units_issue(hass, entry)
    assert raised is not None
    assert raised.translation_placeholders == {"count": "2", "addresses": "3, 16"}
    assert issue.new_units == (3, 16)


async def test_noop_updates_do_not_rewrite_or_delete_registry_entries(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)

    with (
        patch.object(ir, "async_create_issue", autospec=True) as create_issue,
        patch.object(ir, "async_delete_issue", autospec=True) as delete_issue,
    ):
        assert issue.update([2], configured=[2]) == ()
        create_issue.assert_not_called()
        delete_issue.assert_not_called()

    assert issue.update([2, 3], configured=[2]) == (3,)
    with (
        patch.object(ir, "async_create_issue", autospec=True) as create_issue,
        patch.object(ir, "async_delete_issue", autospec=True) as delete_issue,
    ):
        assert issue.update([2, 3], configured=[2]) == (3,)
        restored = NewUnitIssue(hass, entry.entry_id)
        restored.restore([2])
        assert restored.new_units == (3,)
        create_issue.assert_not_called()
        delete_issue.assert_not_called()


async def test_the_issue_follows_the_latest_unit_list(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)
    assert _reported_units(issue) == ()

    assert issue.update([2, 3], configured=[2]) == (3,)
    raised = new_units_issue(hass, entry)
    assert raised is not None
    assert raised.translation_placeholders == {"count": "1", "addresses": "3"}
    assert _reported_units(issue) == (3,)

    assert issue.update([2, 3, 4], configured=[2, 3]) == (4,)
    raised = new_units_issue(hass, entry)
    assert raised is not None
    assert raised.translation_placeholders == {"count": "1", "addresses": "4"}
    assert _reported_units(issue) == (4,)

    assert issue.update([2, 3, 4], configured=[2, 3, 4]) == ()
    assert new_units_issue(hass, entry) is None
    assert _reported_units(issue) == ()


async def test_the_first_check_removes_an_issue_of_an_earlier_run(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])

    # After a reload, for example once the unit was added.
    assert NewUnitIssue(hass, entry.entry_id).update([3], configured=[3]) == ()

    assert new_units_issue(hass, entry) is None


async def test_an_ignored_issue_stays_ignored_after_a_reload(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).update([3], configured=[])
    ir.async_ignore_issue(hass, DOMAIN, new_units_issue_id(entry.entry_id), True)

    reloaded = NewUnitIssue(hass, entry.entry_id)
    assert reloaded.update([3], configured=[]) == (3,)

    raised = new_units_issue(hass, entry)
    assert raised is not None
    assert raised.dismissed_version is not None
    assert reloaded.new_units == (3,)


async def test_inactive_issue_after_restart_keeps_ignore_and_reactivates_or_clears(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue_id = new_units_issue_id(entry.entry_id)
    tracker = NewUnitIssue(hass, entry.entry_id)
    tracker.update([3], configured=[2])
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)
    _deactivate_issue(hass, issue_id)

    # restore() must not delete an inactive issue before the first gateway check,
    # and new_units must not report stale addresses while inactive.
    assert _reported_units(tracker) == ()
    fresh = NewUnitIssue(hass, entry.entry_id)
    fresh.restore([2])
    still_inactive = new_units_issue(hass, entry)
    assert still_inactive is not None
    assert not still_inactive.active
    assert still_inactive.dismissed_version is not None

    # Even the same tracker instance with matching cached addresses must reactivate it.
    tracker.update([2, 3], configured=[2])
    reactivated = new_units_issue(hass, entry)
    assert reactivated is not None
    assert reactivated.active
    assert reactivated.is_fixable
    assert reactivated.dismissed_version is not None
    assert reactivated.translation_placeholders == {"count": "1", "addresses": "3"}
    assert _reported_units(tracker) == (3,)

    # When no unconfigured units remain after restart, the inactive issue is removed.
    _deactivate_issue(hass, issue_id)
    fresh.update([2], configured=[2])
    assert new_units_issue(hass, entry) is None


async def test_restore_drops_units_that_were_configured_before_reload(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    NewUnitIssue(hass, entry.entry_id).restore([2])
    assert new_units_issue(hass, entry) is None

    NewUnitIssue(hass, entry.entry_id).update([3, 5], configured=[2])
    ir.async_ignore_issue(hass, DOMAIN, new_units_issue_id(entry.entry_id), True)

    restored = NewUnitIssue(hass, entry.entry_id)
    restored.restore([2, 3])
    raised = new_units_issue(hass, entry)
    assert raised is not None
    assert raised.translation_placeholders == {"count": "1", "addresses": "5"}
    assert raised.dismissed_version is not None
    assert restored.new_units == (5,)

    NewUnitIssue(hass, entry.entry_id).restore([2, 3, 5])
    assert new_units_issue(hass, entry) is None


async def test_restore_upgrades_legacy_or_mismatched_issue_and_keeps_ignored(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue_id = new_units_issue_id(entry.entry_id)
    ir.async_create_issue(
        hass,
        DOMAIN,
        issue_id,
        config_entry_id=None,
        is_fixable=False,
        is_persistent=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
        translation_placeholders={"count": "9", "addresses": "5, 3, 99"},
    )
    ir.async_ignore_issue(hass, DOMAIN, issue_id, True)

    restored = NewUnitIssue(hass, entry.entry_id)
    restored.restore([2])

    upgraded = new_units_issue(hass, entry)
    assert upgraded is not None
    assert upgraded.is_fixable
    assert not upgraded.is_persistent
    assert upgraded.config_entry_id == entry.entry_id
    assert upgraded.data == {"entry_id": entry.entry_id}
    assert upgraded.translation_placeholders == {"count": "2", "addresses": "3, 5"}
    assert upgraded.dismissed_version is not None
    assert restored.new_units == (3, 5)


@pytest.mark.parametrize(
    "placeholders",
    [
        pytest.param({"count": "0", "addresses": "not-a-number"}, id="non-numeric"),
        pytest.param({"count": "1", "addresses": "²"}, id="unicode-superscript-digit"),
        pytest.param({"count": "2", "addresses": "0, 1, 99"}, id="out-of-range-addresses"),
        pytest.param({}, id="missing-addresses-key"),
        pytest.param(None, id="no-placeholders"),
    ],
)
async def test_restore_deletes_active_issue_with_empty_or_malformed_addresses(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    placeholders: dict[str, str] | None,
) -> None:
    ir.async_create_issue(
        hass,
        DOMAIN,
        new_units_issue_id(entry.entry_id),
        config_entry_id=entry.entry_id,
        is_fixable=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
        translation_placeholders=placeholders,
    )

    restored = NewUnitIssue(hass, entry.entry_id)
    restored.restore([2])

    assert new_units_issue(hass, entry) is None
    assert restored.new_units == ()


async def test_removing_the_entry_or_issue_clears_reported_units(
    hass: HomeAssistant, entry: MockConfigEntry
) -> None:
    issue = NewUnitIssue(hass, entry.entry_id)
    issue.update([3], configured=[])
    assert _reported_units(issue) == (3,)

    # External issue deletion makes new_units reflect registry state and allows re-raise.
    ir.async_delete_issue(hass, DOMAIN, new_units_issue_id(entry.entry_id))
    assert _reported_units(issue) == ()
    issue.update([3], configured=[])
    assert new_units_issue(hass, entry) is not None
    assert _reported_units(issue) == (3,)

    await hass.config_entries.async_remove(entry.entry_id)

    assert new_units_issue(hass, entry) is None
    assert _reported_units(issue) == ()


async def test_new_units_repair_flow_adds_multiple_units_in_one_step(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager
) -> None:
    _attach_loaded_coordinator(
        hass,
        entry,
        slaves=[4, 2, 3],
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
    NewUnitIssue(hass, entry.entry_id).update([4, 2, 3], configured=[2])
    issue_id = new_units_issue_id(entry.entry_id)

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert result.get("type") is FlowResultType.FORM
    assert result.get("step_id") == "profiles"
    schema = result.get("data_schema")
    assert schema is not None
    assert list(schema({})) == ["slave_3", "slave_4"]
    assert schema({}) == {"slave_3": "ii_fc", "slave_4": "s_f"}
    assert result.get("description_placeholders") == {
        "device_count": "2",
        "slave_3_details": ": M-WRG-II (R000003)",
        "slave_3_sensors": "rH, CO2",
        "slave_4_details": ": M-WRG (R000004)",
        "slave_4_sensors": "rH",
    }

    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        finished = await repairs.async_configure(
            result["flow_id"], {"slave_3": "ii_fc", "slave_4": "s_f"}
        )
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_called_once_with(entry.entry_id)
    assert new_units_issue(hass, entry) is None
    by_slave = {sub.data["slave"]: sub for sub in entry.subentries.values()}
    assert set(by_slave) == {2, 3, 4}
    assert by_slave[2].data[CONF_PROFILE] == "ii_plain"
    assert by_slave[3].data[CONF_PROFILE] == "ii_fc"
    assert by_slave[3].data["product_id"] == PRODUCT_ID_M_WRG_II
    assert by_slave[3].data["app_setup_code"] == "R000003"
    assert by_slave[4].data[CONF_PROFILE] == "s_f"
    assert by_slave[4].data["product_id"] == PRODUCT_ID_M_WRG
    assert by_slave[4].data["app_setup_code"] == "R000004"


@pytest.mark.parametrize("action", ["correct", "confirm"])
async def test_new_units_repair_flow_handles_profile_mismatch(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager, action: str
) -> None:
    entry.add_update_listener(lambda _hass, _entry: asyncio.sleep(0))
    _attach_loaded_coordinator(
        hass,
        entry,
        slaves=[2, 3],
        probes={3: UnitProbeResult("f", "humidity", product_id=PRODUCT_ID_M_WRG_II)},
    )
    NewUnitIssue(hass, entry.entry_id).update([2, 3], configured=[2])
    issue_id = new_units_issue_id(entry.entry_id)

    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    flow_id = result["flow_id"]
    mismatch = await repairs.async_configure(flow_id, {"slave_3": "s_f"})
    assert mismatch.get("type") is FlowResultType.FORM
    assert mismatch.get("step_id") == "confirm_profile_mismatch"
    assert mismatch.get("description_placeholders") == {
        "mismatches": "- **3**: M-WRG-II → M-WRG-S (-F)"
    }

    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        next_step = await repairs.async_configure(flow_id, {"action": action})
        if action == "correct":
            assert next_step.get("type") is FlowResultType.FORM
            assert next_step.get("step_id") == "profiles"
            retry_schema = next_step.get("data_schema")
            assert retry_schema is not None
            assert retry_schema({}) == {"slave_3": "s_f"}
            next_step = await repairs.async_configure(flow_id, {"slave_3": "ii_f"})
    assert next_step.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_not_called()
    assert new_units_issue(hass, entry) is None
    by_slave = {sub.data["slave"]: sub for sub in entry.subentries.values()}
    assert set(by_slave) == {2, 3}
    assert by_slave[2].data[CONF_PROFILE] == "ii_plain"
    assert by_slave[3].data[CONF_PROFILE] == ("ii_f" if action == "correct" else "s_f")


async def test_new_units_repair_flow_abort_paths(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager
) -> None:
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
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": orphan_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
    assert ir.async_get(hass).async_get_issue(DOMAIN, orphan_id) is None

    # 2. Entry not loaded aborts without deleting issue.
    NewUnitIssue(hass, entry.entry_id).update([2, 3], configured=[2])
    issue_id = new_units_issue_id(entry.entry_id)
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
    assert new_units_issue(hass, entry) is not None

    # 3. Gateway connection failure aborts without deleting the issue or probing.
    coordinator = _attach_loaded_coordinator(
        hass, entry, discover_error=MeltemConnectionError("offline")
    )
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "cannot_connect"
    assert new_units_issue(hass, entry) is not None
    coordinator.async_probe_slave_details.assert_not_awaited()

    # 4. No unconfigured units left deletes issue, syncs _reported, and allows future re-raise.
    tracker = NewUnitIssue(hass, entry.entry_id)
    tracker.update([2, 3], configured=[2])
    coordinator = _attach_loaded_coordinator(hass, entry, slaves=[2], new_unit_issue=tracker)
    aborted = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "no_new_units"
    assert new_units_issue(hass, entry) is None
    assert _reported_units(tracker) == ()
    coordinator.async_probe_slave_details.assert_not_awaited()

    # Same address appearing later re-raises cleanly.
    tracker.update([2, 3], configured=[2])
    assert new_units_issue(hass, entry) is not None
    assert _reported_units(tracker) == (3,)


async def test_new_units_repair_flow_handles_entry_or_unit_changed_mid_flow(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager
) -> None:
    _attach_loaded_coordinator(hass, entry, slaves=[2, 3])
    NewUnitIssue(hass, entry.entry_id).update([2, 3], configured=[2])
    issue_id = new_units_issue_id(entry.entry_id)

    # Unit added concurrently before finishing the flow is skipped without overwriting or reloading.
    result = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    hass.config_entries.async_add_subentry(
        entry,
        unit_subentry({"key": "slave_3", "name": "Existing", "slave": 3, "profile": "ii_plain"}),
    )
    with patch.object(
        hass.config_entries, "async_schedule_reload", autospec=True
    ) as schedule_reload:
        finished = await repairs.async_configure(result["flow_id"], {"slave_3": "ii_f"})
    assert finished.get("type") is FlowResultType.CREATE_ENTRY
    schedule_reload.assert_not_called()
    assert new_units_issue(hass, entry) is None
    by_slave = {sub.data["slave"]: sub for sub in entry.subentries.values()}
    assert set(by_slave) == {2, 3}
    assert by_slave[3].data[CONF_PROFILE] == "ii_plain"

    # Entry removed mid-flow aborts cleanly and leaves no stale issue behind.
    NewUnitIssue(hass, entry.entry_id).update([2, 3, 4], configured=[2, 3])
    _attach_loaded_coordinator(hass, entry, slaves=[2, 3, 4])
    result2 = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    await hass.config_entries.async_remove(entry.entry_id)
    aborted = await repairs.async_configure(result2["flow_id"], {"slave_4": "ii_plain"})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
    assert new_units_issue(hass, entry) is None


async def test_new_units_repair_flow_validates_entry_and_domain_matching(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager
) -> None:
    other_domain = MockConfigEntry(
        domain="other_integration",
        title="Other",
        source="user",
        entry_id="foreign_entry",
    )
    other_domain.add_to_hass(hass)
    coordinator = _attach_loaded_coordinator(hass, entry, slaves=[2, 3])

    # 1. Legacy issue without data or config_entry_id resolves via the issue ID suffix.
    legacy_issue_id = new_units_issue_id(entry.entry_id)
    ir.async_create_issue(
        hass,
        DOMAIN,
        legacy_issue_id,
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
    )
    form = await repairs.async_init(DOMAIN, context={"issue_id": legacy_issue_id})
    assert form.get("type") is FlowResultType.FORM
    assert form.get("step_id") == "profiles"
    coordinator.async_discover_gateway_units.reset_mock()

    # 2. Empty suffix, mismatched data["entry_id"], and foreign-domain entry all abort cleanly.
    for bad_issue_id, bad_data in (
        ("new_units_", None),
        (f"new_units_other_{entry.entry_id}", {"entry_id": entry.entry_id}),
        (
            new_units_issue_id(other_domain.entry_id),
            {"entry_id": other_domain.entry_id},
        ),
    ):
        ir.async_create_issue(
            hass,
            DOMAIN,
            bad_issue_id,
            data=bad_data,
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key="new_units_found",
        )
        aborted = await repairs.async_init(DOMAIN, context={"issue_id": bad_issue_id})
        assert aborted.get("type") is FlowResultType.ABORT
        assert aborted.get("reason") == "entry_not_loaded"
        assert ir.async_get(hass).async_get_issue(DOMAIN, bad_issue_id) is None

    coordinator.async_discover_gateway_units.assert_not_awaited()
    assert len(entry.subentries) == 1


@pytest.mark.parametrize("remove_entry", [True, False])
async def test_new_units_repair_flow_aborts_if_entry_disappears_during_discovery(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager, remove_entry: bool
) -> None:
    coordinator = _attach_loaded_coordinator(hass, entry, slaves=[2, 3])

    async def _discover_and_mutate() -> list[int]:
        if remove_entry:
            await hass.config_entries.async_remove(entry.entry_id)
        else:
            entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
        return [2, 3]

    coordinator.async_discover_gateway_units.side_effect = _discover_and_mutate
    NewUnitIssue(hass, entry.entry_id).update([2, 3], configured=[2])
    issue_id = new_units_issue_id(entry.entry_id)

    aborted = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
    coordinator.async_probe_slave_details.assert_not_awaited()
    if remove_entry:
        # Must not recreate a zombie issue after the entry was removed.
        assert new_units_issue(hass, entry) is None
    else:
        assert new_units_issue(hass, entry) is not None


async def test_new_units_repair_flow_filters_ghost_nodes_and_active_pairing(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager
) -> None:
    tracker = NewUnitIssue(hass, entry.entry_id)
    tracker.update([2, 4], configured=[2])
    coordinator = _attach_loaded_coordinator(
        hass,
        entry,
        slaves=[2, 4],
        probes={4: UnitProbeResult("plain", "ID 4", is_ghost_node=True)},
        new_unit_issue=tracker,
    )
    issue_id = new_units_issue_id(entry.entry_id)

    aborted = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "no_new_units"
    assert new_units_issue(hass, entry) is None
    assert _reported_units(tracker) == ()
    assert len(entry.subentries) == 1

    # Active pairing slave excluded by coordinator.update_new_unit_issue also aborts cleanly.
    tracker.update([2, 3], configured=[2])
    coordinator.update_new_unit_issue = lambda reported, configured: tracker.update(
        reported, (*configured, 3)
    )
    coordinator.async_discover_gateway_units.return_value = [2, 3]
    aborted2 = await repairs.async_init(DOMAIN, context={"issue_id": issue_id})
    assert aborted2.get("type") is FlowResultType.ABORT
    assert aborted2.get("reason") == "no_new_units"
    assert new_units_issue(hass, entry) is None


async def test_new_units_repair_flow_aborts_if_entry_disappears_during_probing(
    hass: HomeAssistant, entry: MockConfigEntry, repairs: RepairsFlowManager
) -> None:
    tracker = NewUnitIssue(hass, entry.entry_id)
    tracker.update([2, 3], configured=[2])
    coordinator = _attach_loaded_coordinator(hass, entry, slaves=[2, 3], new_unit_issue=tracker)

    async def _probe_and_unload(_slave: int) -> UnitProbeResult:
        entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
        return UnitProbeResult("plain", "ID 3")

    coordinator.async_probe_slave_details.side_effect = _probe_and_unload
    aborted = await repairs.async_init(
        DOMAIN, context={"issue_id": new_units_issue_id(entry.entry_id)}
    )
    assert aborted.get("type") is FlowResultType.ABORT
    assert aborted.get("reason") == "entry_not_loaded"
