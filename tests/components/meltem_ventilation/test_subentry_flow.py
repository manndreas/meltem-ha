"""Tests for the unit subentry add and reconfigure flows."""

from __future__ import annotations

from types import MappingProxyType, SimpleNamespace
from unittest.mock import AsyncMock, patch

import probatio
import pytest
from homeassistant import config_entries, data_entry_flow
from homeassistant.config_entries import (
    ConfigEntryState,
    ConfigSubentry,
    SubentryFlowResult,
)
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType, InvalidData
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.field_visibility import is_field_visible
from modbus_connection import ModbusTimeoutError
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DEFAULT_GATEWAY_DEVICE_ID,
    DOMAIN,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemReadQuarantinedError,
)
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.units import unit_subentry_data

from ._flow_helpers import (
    attach_coordinator as _attach_coordinator,
)
from ._flow_helpers import (
    flow_placeholders as _flow_placeholders,
)
from ._flow_helpers import (
    flow_schema as _flow_schema,
)
from .common import (
    TEST_UNIT_1 as _UNIT_1,
)
from .common import (
    unit_subentries as _units,
)

pytestmark = pytest.mark.usefixtures("gateway_link")


async def _async_start_add_unit(hass: HomeAssistant, entry: MockConfigEntry) -> SubentryFlowResult:
    return await hass.config_entries.subentries.async_init(
        (entry.entry_id, SUBENTRY_TYPE_UNIT), context={"source": config_entries.SOURCE_USER}
    )


class TestUnitSubentryFlow:
    async def test_adding_a_unit_needs_a_loaded_gateway(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "entry_not_loaded"

    @pytest.mark.parametrize(
        ("discover", "reason"),
        [
            pytest.param(
                AsyncMock(side_effect=MeltemConnectionError("offline")),
                "cannot_connect",
                id="gateway-error",
            ),
            pytest.param(
                AsyncMock(side_effect=MeltemReadQuarantinedError("paused")),
                "cannot_connect",
                id="gateway-quarantined",
            ),
            pytest.param(AsyncMock(return_value=[2]), "no_new_units", id="all-set-up"),
        ],
    )
    async def test_adding_a_unit_aborts_without_a_new_unit(
        self, hass: HomeAssistant, entry: MockConfigEntry, discover: AsyncMock, reason: str
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        probe = AsyncMock()
        _attach_coordinator(
            hass, entry, async_discover_gateway_units=discover, async_probe_slave_details=probe
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == reason
        probe.assert_not_awaited()

    async def test_adding_a_unit_aborts_cannot_connect_on_connected_link_timeout(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        link = MockModbusConnection()
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).fail_requests(ModbusTimeoutError("silent gateway"))
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")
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
        entry.mock_state(hass, ConfigEntryState.LOADED)
        probe = AsyncMock(
            return_value=UnitProbeResult(
                "fc", "R-Code R000002 | ID 7 | CO2", product_id=7, app_setup_code="R000002"
            )
        )
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=probe,
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("step_id") == "profile"
        assert _flow_placeholders(result)["slave"] == "3"
        assert _flow_placeholders(result)["unit_details"] == ": R000002"
        assert _flow_schema(result)({}) == {"profile": "ii_fc"}
        probe.assert_awaited_once_with(3)

        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "ii_fc"}
        )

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
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", None, 116852, "R000003")
            ),
        )
        result = await _async_start_add_unit(hass, entry)
        assert _flow_placeholders(result)["unit_details"] == ": M-WRG-II (R000003)"
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "s_plain"}
        )
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert len(_units(entry)) == 1
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"action": "confirm"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "s_plain"

    async def test_single_new_unit_can_correct_the_profile_after_warning(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", None, 116852)
            ),
        )
        result = await _async_start_add_unit(hass, entry)
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "s_plain"}
        )
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"action": "correct"}
        )
        assert result.get("step_id") == "profile"
        assert _flow_schema(result)({}) == {"profile": "s_plain"}
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "ii_plain"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "ii_plain"

    async def test_multiple_new_units_allow_correcting_the_chosen_profile(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3, 4]),
            async_probe_slave_details=AsyncMock(
                side_effect=lambda slave: UnitProbeResult("plain", None, 116852)
            ),
        )
        result = await _async_start_add_unit(hass, entry)
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"slave": "3", "slave_3": "s_f"}
        )
        assert result.get("step_id") == "confirm_profile_mismatch"
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"action": "correct"}
        )
        assert result.get("step_id") == "user"
        assert _flow_schema(result)({"slave": "3"})["slave_3"] == "s_f"
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"slave": "3", "slave_3": "ii_f"}
        )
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
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3, 4]),
            async_probe_slave_details=AsyncMock(
                side_effect=lambda slave: UnitProbeResult(
                    {3: "f", 4: "fc"}[slave], f"ID {slave} | sensor"
                )
            ),
        )

        result = await _async_start_add_unit(hass, entry)

        assert result.get("step_id") == "user"
        assert _flow_placeholders(result)["device_count"] == "2"
        assert _flow_placeholders(result)["unit_details"] == "- **3**\n- **4**"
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
        assert fields["slave_3"]["visible"] == {"field": "slave", "value": "3"}
        assert fields["slave_3"]["default"] == "ii_f"
        assert fields["slave_4"]["visible"] == {"field": "slave", "value": "4"}
        assert fields["slave_4"]["default"] == "ii_fc"

        hidden_slave = "4" if slave == "3" else "3"
        user_input = {"slave": slave, f"slave_{hidden_slave}": "invalid-hidden-profile"}
        if submitted_profile is not None:
            user_input[f"slave_{slave}"] = submitted_profile
        result = await hass.config_entries.subentries.async_configure(result["flow_id"], user_input)

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", slave]
        assert _units(entry)[1].data["key"] == f"slave_{slave}"
        assert _units(entry)[1].data["profile"] == expected_profile
        assert _units(entry)[1].data["preview"] == f"ID {slave} | sensor"

    async def test_several_new_units_require_valid_selection(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3, 4]),
            async_probe_slave_details=AsyncMock(return_value=UnitProbeResult("plain", "basic")),
        )
        result = await _async_start_add_unit(hass, entry)
        for user_input in ({}, {"slave": "5"}, {"slave": "3", "slave_3": "invalid"}):
            with pytest.raises(InvalidData):
                await hass.config_entries.subentries.async_configure(result["flow_id"], user_input)
        assert [unit.unique_id for unit in _units(entry)] == ["2"]
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"slave": "4", "slave_4": "ii_fc"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "ii_fc"

    async def test_several_new_units_use_fallback_after_probe_failure(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3, 4]),
            async_probe_slave_details=AsyncMock(side_effect=MeltemConnectionError("no answer")),
        )
        result = await _async_start_add_unit(hass, entry)
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"slave": "4"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[1].data["profile"] == "ii_plain"

    async def test_adding_a_unit_aborts_if_configured_while_form_was_open(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(return_value=UnitProbeResult("plain", "basic")),
        )
        result = await _async_start_add_unit(hass, entry)
        subentry = unit_subentry_data(
            {"key": "slave_3", "name": "Unit 2", "slave": 3, "profile": "ii_plain"}
        )
        hass.config_entries.async_add_subentry(
            entry,
            ConfigSubentry(
                data=MappingProxyType(subentry["data"]),
                subentry_type=subentry["subentry_type"],
                title=subentry["title"],
                unique_id=subentry["unique_id"],
            ),
        )

        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

    async def test_an_added_unit_gets_a_key_no_unit_uses(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        # A unit that moved from address 3 keeps its key after a rescan.
        hass.config_entries.async_add_subentry(
            entry,
            ConfigSubentry(
                data=MappingProxyType({**unit_1.data, "key": "slave_3", "slave": 5}),
                subentry_type=SUBENTRY_TYPE_UNIT,
                title="Unit 2",
                unique_id="5",
            ),
        )
        entry.mock_state(hass, ConfigEntryState.LOADED)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3, 5]),
            async_probe_slave_details=AsyncMock(side_effect=MeltemConnectionError("no answer")),
        )

        result = await _async_start_add_unit(hass, entry)
        assert _flow_schema(result)({}) == {"profile": "ii_plain"}
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "ii_plain"}
        )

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

        assert result.get("step_id") == "reconfigure"
        assert _flow_placeholders(result)["unit"] == "Bathroom"
        assert _flow_placeholders(result)["unit_details"] == ": Bathroom"
        assert _flow_schema(result)({}) == {"profile": "ii_plain"}
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await hass.config_entries.subentries.async_configure(
                result["flow_id"], {"profile": "ii_fc"}
            )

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
            entry, unit, data={**unit.data, "product_id": 116852, "app_setup_code": "R000001"}
        )
        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        assert _flow_placeholders(result)["unit_details"] == ": M-WRG-II (R000001)"
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "s_f"}
        )
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _units(entry)[0].data["profile"] == "ii_plain"
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"action": "correct"}
        )
        assert result.get("step_id") == "reconfigure"
        assert _flow_schema(result)({}) == {"profile": "s_f"}
        result = await hass.config_entries.subentries.async_configure(
            result["flow_id"], {"profile": "s_f"}
        )
        with patch.object(hass.config_entries, "async_schedule_reload"):
            result = await hass.config_entries.subentries.async_configure(
                result["flow_id"], {"action": "confirm"}
            )
        assert result.get("reason") == "reconfigure_successful"
        assert _units(entry)[0].data["profile"] == "s_f"

    async def test_reconfigure_of_a_loaded_entry_leaves_the_reload_to_its_listener(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        listener = AsyncMock()
        entry.add_update_listener(listener)

        result = await entry.start_subentry_reconfigure_flow(hass, unit.subentry_id)
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await hass.config_entries.subentries.async_configure(
                result["flow_id"], {"profile": "ii_f"}
            )
            await hass.async_block_till_done()

        assert result.get("reason") == "reconfigure_successful"
        assert result.get("translation_domain") is None
        assert _units(entry)[0].data["profile"] == "ii_f"
        mock_reload.assert_not_called()
        listener.assert_awaited_once_with(hass, entry)
