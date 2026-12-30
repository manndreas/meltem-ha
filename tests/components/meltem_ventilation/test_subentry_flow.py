"""Tests for the unit subentry add and reconfigure flows."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import probatio
import pytest
from homeassistant import config_entries, data_entry_flow
from homeassistant.config_entries import ConfigEntryState, SubentryFlowResult
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType, InvalidData
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers.field_visibility import is_field_visible
from modbus_connection import ModbusTimeoutError
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DEFAULT_GATEWAY_DEVICE_ID,
    DOMAIN,
    PRODUCT_ID_M_WRG_II,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemReadQuarantinedError,
)
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.new_units import new_units_issue_id
from custom_components.meltem_ventilation.units import (
    unit_subentries as _units,
)
from custom_components.meltem_ventilation.units import (
    unit_subentry,
)

from ._flow_helpers import (
    CoordinatorDouble,
)
from ._flow_helpers import (
    attach_coordinator as _attach_coordinator,
)
from ._flow_helpers import (
    flow_placeholders as _flow_placeholders,
)
from ._flow_helpers import (
    flow_schema as _flow_schema,
)
from ._flow_helpers import (
    new_units_issue as _new_units_issue,
)
from .common import TEST_UNIT_1 as _UNIT_1


def _attach_discovery(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    slaves: Sequence[int] | AsyncMock,
    probe: UnitProbeResult | Exception | AsyncMock | None = None,
) -> CoordinatorDouble:
    discover_mock = (
        slaves if isinstance(slaves, AsyncMock) else AsyncMock(return_value=list(slaves))
    )
    if isinstance(probe, AsyncMock):
        probe_mock = probe
    elif isinstance(probe, Exception):
        probe_mock = AsyncMock(side_effect=probe)
    elif probe is not None:
        probe_mock = AsyncMock(return_value=probe)
    else:
        probe_mock = AsyncMock()
    return _attach_coordinator(
        hass,
        entry,
        async_discover_gateway_units=discover_mock,
        async_probe_slave_details=probe_mock,
    )


async def _async_start_add_menu(hass: HomeAssistant, entry: MockConfigEntry) -> SubentryFlowResult:
    return await hass.config_entries.subentries.async_init(
        (entry.entry_id, SUBENTRY_TYPE_UNIT), context={"source": config_entries.SOURCE_USER}
    )


async def _async_start_add_unit(hass: HomeAssistant, entry: MockConfigEntry) -> SubentryFlowResult:
    menu = await _async_start_add_menu(hass, entry)
    if menu.get("type") != FlowResultType.MENU:
        return menu
    return await hass.config_entries.subentries.async_configure(
        menu["flow_id"], {"next_step_id": "add_existing_unit"}
    )


async def _async_configure(
    hass: HomeAssistant, flow_id: str, user_input: Mapping[str, object]
) -> SubentryFlowResult:
    return await hass.config_entries.subentries.async_configure(flow_id, dict(user_input))


class TestUnitSubentryFlow:
    async def test_adding_a_unit_needs_a_loaded_gateway(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "entry_not_loaded"

    @pytest.mark.parametrize(
        ("discover_outcome", "reason"),
        [
            pytest.param(
                MeltemConnectionError("offline"),
                "cannot_connect",
                id="gateway-error",
            ),
            pytest.param(
                MeltemReadQuarantinedError("paused"),
                "cannot_connect",
                id="gateway-quarantined",
            ),
            pytest.param((2,), "no_new_units", id="all-set-up"),
        ],
    )
    async def test_adding_a_unit_aborts_without_a_new_unit(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        discover_outcome: tuple[int, ...] | Exception,
        reason: str,
    ) -> None:
        discover = (
            AsyncMock(side_effect=discover_outcome)
            if isinstance(discover_outcome, Exception)
            else AsyncMock(return_value=list(discover_outcome))
        )
        probe = AsyncMock()
        _attach_discovery(hass, entry, discover, probe)

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == reason
        discover.assert_awaited_once()
        probe.assert_not_awaited()

    async def test_adding_a_unit_aborts_cannot_connect_on_connected_link_timeout(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        link: MockModbusConnection,
        client: MeltemModbusClient,
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).fail_requests(ModbusTimeoutError("silent gateway"))
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_UNIT_1],
            max_requests_per_second=2.0,
        )
        entry.runtime_data = SimpleNamespace(coordinator=coordinator)

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "cannot_connect"

    async def test_a_single_new_unit_goes_straight_to_its_profile(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        probe = AsyncMock(
            return_value=UnitProbeResult(
                "fc", "R-Code R000002 | ID 7 | CO2", product_id=7, app_setup_code="R000002"
            )
        )
        _attach_discovery(hass, entry, [2, 3], probe)

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profile"
        assert _flow_placeholders(result) == {
            "slave": "3",
            "unit_details": ": R000002",
            "detected_sensors": "rH, CO2",
        }
        assert _flow_schema(result)({}) == {"profile": "ii_fc"}
        probe.assert_awaited_once_with(3)

        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_fc"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        added = next(unit for unit in _units(entry) if unit.unique_id == "3")
        assert added.title == "Meltem M-WRG-II (R000002)"
        assert dict(added.data) == {
            "key": "slave_3",
            "slave": 3,
            "profile": "ii_fc",
            "name_is_device_name": True,
            "preview": "R-Code R000002 | ID 7 | CO2",
            "product_id": 7,
            "app_setup_code": "R000002",
        }

    async def test_single_new_unit_warns_and_can_confirm_the_profile(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II, "R000003"),
        )
        result = await _async_start_add_unit(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert _flow_placeholders(result) == {
            "slave": "3",
            "unit_details": ": M-WRG-II (R000003)",
            "detected_sensors": "?",
        }

        result = await _async_configure(hass, result["flow_id"], {"profile": "s_plain"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_placeholders(result) == {"mismatches": "- **3**: M-WRG-II → M-WRG-S"}
        assert _flow_schema(result)({}) == {"action": "correct"}
        assert len(_units(entry)) == 1

        result = await _async_configure(hass, result["flow_id"], {"action": "confirm"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "s_plain"

    async def test_single_new_unit_can_correct_the_profile_after_warning(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(hass, entry, [2, 3], UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II))
        result = await _async_start_add_unit(hass, entry)
        result = await _async_configure(hass, result["flow_id"], {"profile": "s_plain"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_placeholders(result) == {"mismatches": "- **3**: M-WRG-II → M-WRG-S"}

        result = await _async_configure(hass, result["flow_id"], {"action": "correct"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profile"
        assert _flow_schema(result)({}) == {"profile": "s_plain"}

        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_plain"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "ii_plain"

    async def test_multiple_new_units_allow_correcting_the_chosen_profile(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(
            hass, entry, [2, 3, 4], UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II)
        )
        result = await _async_start_add_unit(hass, entry)
        result = await _async_configure(hass, result["flow_id"], {"slave": "3", "slave_3": "s_f"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_placeholders(result) == {"mismatches": "- **3**: M-WRG-II → M-WRG-S (-F)"}

        result = await _async_configure(hass, result["flow_id"], {"action": "correct"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "add_existing_unit"
        assert _flow_schema(result)({}) == {
            "slave": "3",
            "slave_3": "s_f",
            "slave_4": "ii_plain",
        }

        result = await _async_configure(hass, result["flow_id"], {"slave": "3", "slave_3": "ii_f"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "ii_f"

    @pytest.mark.parametrize(
        ("slave", "submitted_profile", "expected_profile"),
        [
            pytest.param("3", None, "ii_f", id="first-default"),
            pytest.param("4", None, "ii_fc", id="second-default"),
            pytest.param("3", "s_plain", "s_plain", id="explicit-profile"),
        ],
    )
    async def test_several_new_units_choose_address_and_profile_together(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        slave: str,
        submitted_profile: str | None,
        expected_profile: str,
    ) -> None:
        _attach_discovery(
            hass,
            entry,
            [2, 3, 4],
            AsyncMock(
                side_effect=lambda slave: UnitProbeResult(
                    {3: "f", 4: "fc"}[slave], f"ID {slave} | sensor"
                )
            ),
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "add_existing_unit"
        assert _flow_placeholders(result) == {
            "device_count": "2",
            "unit_details": "- **3**\n- **4**",
            "slave_3_details": "",
            "slave_3_sensors": "rH",
            "slave_4_details": "",
            "slave_4_sensors": "rH, CO2",
        }
        markers = {
            marker.schema: marker
            for marker in _flow_schema(result).schema
            if isinstance(marker, data_entry_flow.Required)
        }
        assert set(markers) == {"slave_3", "slave_4"}
        for selected in ("3", "4"):
            for name, marker in markers.items():
                assert marker.visible is not None
                assert is_field_visible(marker.visible, {"slave": selected}) == (
                    name == f"slave_{selected}"
                )
                assert not is_field_visible(marker.visible, {})

        schema = _flow_schema(result)
        serialized = probatio.to_field_list(schema, custom_serializer=cv.custom_serializer)
        assert isinstance(serialized, list)
        data_entry_flow.add_visible_conditions_to_serialized_schema(schema, serialized)
        fields = {field["name"]: field for field in serialized}
        assert fields["slave"]["selector"]["select"]["options"] == [
            {"value": "3", "label": "3"},
            {"value": "4", "label": "4"},
        ]
        assert fields["slave_3"]["visible"] == {"field": "slave", "value": "3"}
        assert fields["slave_3"]["default"] == "ii_f"
        assert fields["slave_4"]["visible"] == {"field": "slave", "value": "4"}
        assert fields["slave_4"]["default"] == "ii_fc"

        hidden_slave = "4" if slave == "3" else "3"
        user_input = {"slave": slave, f"slave_{hidden_slave}": "invalid-hidden-profile"}
        if submitted_profile is not None:
            user_input[f"slave_{slave}"] = submitted_profile
        result = await _async_configure(hass, result["flow_id"], user_input)

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", slave]
        assert dict(_units(entry)[1].data) == {
            "key": f"slave_{slave}",
            "slave": int(slave),
            "profile": expected_profile,
            "preview": f"ID {slave} | sensor",
            "name_is_device_name": True,
        }

    async def test_several_new_units_require_valid_selection(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(hass, entry, [2, 3, 4], UnitProbeResult("plain", "basic"))
        result = await _async_start_add_unit(hass, entry)
        for user_input in ({}, {"slave": "5"}, {"slave": "3", "slave_3": "invalid"}):
            with pytest.raises(InvalidData):
                await _async_configure(hass, result["flow_id"], user_input)
        assert [unit.unique_id for unit in _units(entry)] == ["2"]

        result = await _async_configure(hass, result["flow_id"], {"slave": "4", "slave_4": "ii_fc"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "4"]
        assert _units(entry)[1].data["profile"] == "ii_fc"

    async def test_several_new_units_use_fallback_after_probe_failure(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(hass, entry, [2, 3, 4], MeltemConnectionError("no answer"))
        result = await _async_start_add_unit(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "add_existing_unit"
        assert _flow_placeholders(result)["slave_4_sensors"] == "?"

        result = await _async_configure(hass, result["flow_id"], {"slave": "4"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "4"]
        assert _units(entry)[1].data["profile"] == "ii_plain"

    async def test_adding_a_unit_aborts_if_configured_while_form_was_open(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(hass, entry, [2, 3], UnitProbeResult("plain", "basic"))
        result = await _async_start_add_unit(hass, entry)
        assert result.get("step_id") == "profile"
        hass.config_entries.async_add_subentry(
            entry,
            unit_subentry({"key": "slave_3", "name": "Unit 2", "slave": 3, "profile": "ii_plain"}),
        )

        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_plain"})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"
        assert [unit.unique_id for unit in _units(entry)] == ["2", "3"]

    async def test_an_added_unit_gets_a_key_no_unit_uses(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        # A unit that moved from address 3 keeps its key after a rescan.
        hass.config_entries.async_add_subentry(
            entry,
            unit_subentry({**unit_1.data, "key": "slave_3", "name": "Unit 2", "slave": 5}),
        )
        _attach_discovery(hass, entry, [2, 3, 5], MeltemConnectionError("no answer"))

        result = await _async_start_add_unit(hass, entry)
        assert result.get("step_id") == "profile"
        assert _flow_schema(result)({}) == {"profile": "ii_plain"}
        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_plain"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        added = next(unit for unit in _units(entry) if unit.unique_id == "3")
        assert added.title == "Meltem M-WRG-II"
        assert dict(added.data) == {
            "key": "slave_3_2",
            "slave": 3,
            "profile": "ii_plain",
            "name_is_device_name": True,
        }

    async def test_reconfigure_changes_the_profile_of_one_unit(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        registry = dr.async_get(hass)
        device = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Meltem Modbus Unit 1",
        )
        registry.async_update_device(device.id, name_by_user="Bathroom")

        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "reconfigure"
        assert _flow_placeholders(result) == {
            "unit": "Bathroom",
            "slave": "2",
            "unit_details": ": Bathroom",
        }
        assert _flow_schema(result)({}) == {"profile": "ii_plain"}
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_configure(hass, result["flow_id"], {"profile": "ii_fc"})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert result.get("translation_domain") is None
        assert dict(_units(entry)[0].data) == {**unit.data, "profile": "ii_fc"}
        # Without a loaded entry there is no update listener to reload it.
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_reconfigure_warns_using_stored_identity_and_allows_correction(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry,
            unit,
            data={**unit.data, "product_id": PRODUCT_ID_M_WRG_II, "app_setup_code": "R000001"},
        )
        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        assert result.get("type") == FlowResultType.FORM
        assert _flow_placeholders(result) == {
            "unit": "Unit 1",
            "slave": "2",
            "unit_details": ": M-WRG-II (R000001)",
        }

        result = await _async_configure(hass, result["flow_id"], {"profile": "s_f"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_placeholders(result) == {"mismatches": "- **2**: M-WRG-II → M-WRG-S (-F)"}
        assert _units(entry)[0].data["profile"] == "ii_plain"

        result = await _async_configure(hass, result["flow_id"], {"action": "correct"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "reconfigure"
        assert _flow_schema(result)({}) == {"profile": "s_f"}

        result = await _async_configure(hass, result["flow_id"], {"profile": "s_f"})
        assert result.get("step_id") == "confirm_profile_mismatch"
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_configure(hass, result["flow_id"], {"action": "confirm"})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert _units(entry)[0].data["profile"] == "s_f"
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_reconfigure_of_a_loaded_entry_leaves_the_reload_to_its_listener(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        listener = AsyncMock()
        entry.add_update_listener(listener)

        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_configure(hass, result["flow_id"], {"profile": "ii_f"})
            await hass.async_block_till_done()

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert result.get("translation_domain") is None
        assert _units(entry)[0].data["profile"] == "ii_f"
        mock_reload.assert_not_called()
        listener.assert_awaited_once_with(hass, entry)

    async def test_reconfigure_unchanged_profile_skips_reload(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)

        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_configure(hass, result["flow_id"], {"profile": "ii_plain"})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert dict(_units(entry)[0].data) == dict(unit.data)
        mock_reload.assert_not_called()

    async def test_adding_a_unit_clears_stale_new_unit_issue_when_none_remain(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = _attach_discovery(hass, entry, [2])
        coordinator.new_unit_issue.update([2, 3], configured=[2])
        assert _new_units_issue(hass, entry) is not None

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "no_new_units"
        assert _new_units_issue(hass, entry) is None
        assert coordinator.new_unit_issue.new_units == ()

    async def test_adding_one_of_several_units_syncs_and_narrows_new_unit_issue(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        # Unsorted, duplicate, and out-of-range addresses are sanitized and sorted.
        coordinator = _attach_discovery(
            hass,
            entry,
            [99, 4, 2, 3, 3, 1],
            UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II),
        )
        coordinator.new_unit_issue.update([2, 3], configured=[2])
        ir.async_ignore_issue(hass, DOMAIN, new_units_issue_id(entry.entry_id), True)

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "add_existing_unit"
        assert _flow_placeholders(result) == {
            "device_count": "2",
            "unit_details": "- **3**: M-WRG-II\n- **4**: M-WRG-II",
            "slave_3_details": ": M-WRG-II",
            "slave_3_sensors": "?",
            "slave_4_details": ": M-WRG-II",
            "slave_4_sensors": "?",
        }
        serialized = probatio.to_field_list(
            _flow_schema(result), custom_serializer=cv.custom_serializer
        )
        assert isinstance(serialized, list)
        fields = {field["name"]: field for field in serialized}
        assert fields["slave"]["selector"]["select"]["options"] == [
            {"value": "3", "label": "3: M-WRG-II"},
            {"value": "4", "label": "4: M-WRG-II"},
        ]
        raised = _new_units_issue(hass, entry)
        assert raised is not None
        assert raised.translation_placeholders == {"count": "2", "addresses": "3, 4"}
        assert raised.dismissed_version is not None

        # Confirming a mismatched profile on the multi-unit path succeeds and narrows the issue.
        result = await _async_configure(
            hass, result["flow_id"], {"slave": "3", "slave_3": "s_plain"}
        )
        assert result.get("step_id") == "confirm_profile_mismatch"
        result = await _async_configure(hass, result["flow_id"], {"action": "confirm"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "3"]
        assert _units(entry)[1].data["profile"] == "s_plain"
        narrowed = _new_units_issue(hass, entry)
        assert narrowed is not None
        assert narrowed.translation_placeholders == {"count": "1", "addresses": "4"}
        assert narrowed.dismissed_version is not None
        assert coordinator.new_unit_issue.new_units == (4,)

    async def test_adding_a_unit_clears_new_unit_issue_even_if_unloaded_before_save(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(hass, entry, [2, 3], UnitProbeResult("plain", "basic"))

        result = await _async_start_add_unit(hass, entry)
        assert _new_units_issue(hass, entry) is not None

        # Unloading before save still creates the unit and clears the active issue.
        entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_plain"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "3"]
        assert _new_units_issue(hass, entry) is None

    @pytest.mark.parametrize("remove_entry", [False, True], ids=["unloaded", "removed"])
    async def test_adding_a_unit_aborts_if_entry_changes_during_discovery(
        self, hass: HomeAssistant, entry: MockConfigEntry, remove_entry: bool
    ) -> None:
        async def _discover() -> list[int]:
            if remove_entry:
                await hass.config_entries.async_remove(entry.entry_id)
            else:
                entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
            return [2, 3]

        probe = AsyncMock()
        _attach_discovery(hass, entry, AsyncMock(side_effect=_discover), probe)

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "entry_not_loaded"
        probe.assert_not_awaited()
        assert _new_units_issue(hass, entry) is None

    async def test_adding_a_unit_aborts_if_all_units_configured_during_probe(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        async def _probe_adds_unit(slave: int) -> UnitProbeResult:
            hass.config_entries.async_add_subentry(
                entry,
                unit_subentry({"key": "slave_3", "name": "Unit 2", "slave": 3, "profile": "ii_f"}),
            )
            return UnitProbeResult("f", "humidity")

        coordinator = _attach_discovery(
            hass, entry, [2, 3], AsyncMock(side_effect=_probe_adds_unit)
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "no_new_units"
        assert _new_units_issue(hass, entry) is None
        assert coordinator.new_unit_issue.new_units == ()

    async def test_adding_a_unit_narrows_to_profile_if_other_unit_configured_during_probe(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        async def _probe_adds_other(slave: int) -> UnitProbeResult:
            if slave == 3:
                hass.config_entries.async_add_subentry(
                    entry,
                    unit_subentry(
                        {"key": "slave_3", "name": "Unit 2", "slave": 3, "profile": "ii_f"}
                    ),
                )
            return UnitProbeResult("fc", f"ID {slave} | CO2")

        coordinator = _attach_discovery(
            hass, entry, [2, 3, 4], AsyncMock(side_effect=_probe_adds_other)
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profile"
        assert _flow_placeholders(result) == {
            "slave": "4",
            "unit_details": "",
            "detected_sensors": "rH, CO2",
        }
        assert _flow_schema(result)({}) == {"profile": "ii_fc"}
        narrowed = _new_units_issue(hass, entry)
        assert narrowed is not None
        assert narrowed.translation_placeholders == {"count": "1", "addresses": "4"}
        assert coordinator.new_unit_issue.new_units == (4,)

        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_fc"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "3", "4"]
        assert _new_units_issue(hass, entry) is None

    async def test_adding_a_unit_aborts_if_entry_removed_during_probe(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        async def _probe_removes_entry(_slave: int) -> UnitProbeResult:
            await hass.config_entries.async_remove(entry.entry_id)
            return UnitProbeResult("plain", "basic")

        _attach_discovery(hass, entry, [2, 3], AsyncMock(side_effect=_probe_removes_entry))

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "entry_not_loaded"

    async def test_adding_a_unit_continues_if_entry_unloaded_during_probe(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        async def _probe_unloads_entry(_slave: int) -> UnitProbeResult:
            entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
            return UnitProbeResult("f", "ID 3 | humidity")

        coordinator = _attach_discovery(
            hass, entry, [2, 3], AsyncMock(side_effect=_probe_unloads_entry)
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profile"
        assert _flow_placeholders(result) == {
            "slave": "3",
            "unit_details": "",
            "detected_sensors": "rH",
        }
        assert coordinator.new_unit_issue.new_units == (3,)

        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_f"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "3"]
        assert _new_units_issue(hass, entry) is None

    async def test_adding_a_unit_aborts_if_entry_removed_while_form_was_open(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_discovery(hass, entry, [2, 3], UnitProbeResult("plain", "basic"))
        result = await _async_start_add_unit(hass, entry)
        assert result.get("step_id") == "profile"

        await hass.config_entries.async_remove(entry.entry_id)
        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_plain"})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "entry_not_loaded"

    @pytest.mark.parametrize(
        "remove_entry", [False, True], ids=["subentry-removed", "entry-removed"]
    )
    async def test_reconfigure_aborts_if_target_disappears_before_submit(
        self, hass: HomeAssistant, entry: MockConfigEntry, remove_entry: bool
    ) -> None:
        (unit,) = _units(entry)
        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        assert result.get("step_id") == "reconfigure"

        if remove_entry:
            await hass.config_entries.async_remove(entry.entry_id)
        else:
            hass.config_entries.async_remove_subentry(entry, unit.subentry_id)

        result = await _async_configure(hass, result["flow_id"], {"profile": "ii_fc"})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "unknown_unit"

    @pytest.mark.parametrize("action", ["correct", "confirm"])
    async def test_reconfigure_aborts_if_subentry_disappears_during_mismatch_confirmation(
        self, hass: HomeAssistant, entry: MockConfigEntry, action: str
    ) -> None:
        (unit,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit, data={**unit.data, "product_id": PRODUCT_ID_M_WRG_II}
        )
        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        result = await _async_configure(hass, result["flow_id"], {"profile": "s_f"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_profile_mismatch"

        hass.config_entries.async_remove_subentry(entry, unit.subentry_id)
        result = await _async_configure(hass, result["flow_id"], {"action": action})

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "unknown_unit"
