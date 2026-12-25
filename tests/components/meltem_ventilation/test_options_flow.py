"""Tests for the gateway options and rescan flows."""

from __future__ import annotations

import types
from types import MappingProxyType, SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigEntryState,
    ConfigFlowResult,
    ConfigSubentry,
)
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import issue_registry as ir
from modbus_connection import ModbusTimeoutError
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_NAME_IS_DEVICE_NAME,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    CONNECTION_RTU_OVER_TCP,
    DEFAULT_GATEWAY_DEVICE_ID,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
    DOMAIN,
    PRODUCT_ID_M_WRG_II,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemReadQuarantinedError,
)
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.new_units import NewUnitIssue, new_units_issue_id
from custom_components.meltem_ventilation.options_flow import MeltemVentilationOptionsFlow
from custom_components.meltem_ventilation.units import unit_subentry_data

from ._flow_helpers import (
    PATCHES_BASE as _PATCHES_BASE,
)
from ._flow_helpers import (
    attach_coordinator as _base_attach_coordinator,
)
from ._flow_helpers import (
    flow_data as _flow_data,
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


def _attach_coordinator(
    hass: HomeAssistant, entry: MockConfigEntry, **methods: Any
) -> SimpleNamespace:
    """Attach a loaded mock coordinator with a real ``NewUnitIssue`` tracker by default."""

    methods.setdefault("new_unit_issue", NewUnitIssue(hass, entry.entry_id))
    return _base_attach_coordinator(hass, entry, **methods)


def _new_unit_issue(hass: HomeAssistant, entry: MockConfigEntry) -> ir.IssueEntry | None:
    return ir.async_get(hass).async_get_issue(DOMAIN, new_units_issue_id(entry.entry_id))


async def _async_open_option(
    hass: HomeAssistant, entry: MockConfigEntry, step_id: str
) -> ConfigFlowResult:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    return await hass.config_entries.options.async_configure(
        result["flow_id"], {"next_step_id": step_id}
    )


async def _async_submit_request_rate(
    hass: HomeAssistant, entry: MockConfigEntry
) -> ConfigFlowResult:
    """Open the request-rate options and submit a rate of 5."""

    result = await _async_open_option(hass, entry, "edit_request_rate")
    return await hass.config_entries.options.async_configure(
        result["flow_id"], {CONF_MAX_REQUESTS_PER_SECOND: 5.0}
    )


class TestOptionsFlow:
    @pytest.mark.parametrize("action", ["correct", "confirm"])
    async def test_rescan_warns_before_removal_and_retains_the_selection(
        self, hass: HomeAssistant, entry: MockConfigEntry, action: str
    ) -> None:
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", None, 116852, "R000003")
            ),
        )
        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert _flow_placeholders(result)["slave_3_details"] == ": M-WRG-II (R000003)"
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_3": "s_plain"}
        )
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert [unit.unique_id for unit in _units(entry)] == ["2"]
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"action": action}
        )
        if action == "correct":
            assert result.get("step_id") == "profiles"
            assert _flow_schema(result)({}) == {"slave_3": "s_plain"}
            result = await hass.config_entries.options.async_configure(
                result["flow_id"], {"slave_3": "ii_plain"}
            )
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}
        assert [unit.unique_id for unit in _units(entry)] == ["2"]
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"action": "remove"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[0].data["profile"] == (
            "ii_plain" if action == "correct" else "s_plain"
        )

    async def test_rescan_network_entry_reuses_coordinator(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        data = {
            CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
            CONF_HOST: "bridge.local",
            CONF_NETWORK_PORT: 5020,
        }
        hass.config_entries.async_update_entry(entry, data=data)
        coordinator = _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 2 | basic", product_id=2)
            ),
        )
        with patch(f"{_PATCHES_BASE}.resolve_preferred_port_path") as resolve:
            result = await _async_open_option(hass, entry, "rescan_units")
            result = await hass.config_entries.options.async_configure(result["flow_id"], {})
            result = await hass.config_entries.options.async_configure(
                result["flow_id"], {"slave_2": "ii_plain"}
            )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert dict(entry.data) == data
        coordinator.async_discover_gateway_units.assert_awaited_once()
        resolve.assert_not_called()

    async def test_options_init_shows_menu(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await hass.config_entries.options.async_init(entry.entry_id)
        assert result.get("type") == FlowResultType.MENU
        assert result.get("step_id") == "init"

    async def test_options_survive_an_entry_that_never_finished_setup(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        """A retrying entry has no runtime_data, but options must stay usable."""
        assert not hasattr(entry, "runtime_data")

        result = await _async_open_option(hass, entry, "rescan_units")
        rescan = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert rescan.get("step_id") == "rescan_units"
        assert rescan.get("errors") == {"base": "cannot_connect"}

        coordinator = _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 2 | basic", product_id=2)
            ),
        )
        rescan = await hass.config_entries.options.async_configure(rescan["flow_id"], {})
        assert rescan.get("step_id") == "profiles"
        rescan = await hass.config_entries.options.async_configure(
            rescan["flow_id"], {"slave_2": "ii_f"}
        )

        assert rescan.get("type") == FlowResultType.CREATE_ENTRY
        assert coordinator.async_discover_gateway_units.await_count == 1
        assert _units(entry)[0].data["profile"] == "ii_f"

    async def test_rescan_drops_a_stored_code_that_another_unit_now_reports(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit_1, data={**unit_1.data, "app_setup_code": "R0000AA"}
        )
        hass.config_entries.async_add_subentry(
            entry,
            ConfigSubentry(
                data=MappingProxyType(
                    {**unit_1.data, "key": "unit_2", "slave": 3, "app_setup_code": "R0000BB"}
                ),
                subentry_type=SUBENTRY_TYPE_UNIT,
                title="Unit 2",
                unique_id="3",
            ),
        )
        probes: dict[int, UnitProbeResult | Exception] = {
            # The unit now at address 2 cannot be probed and would keep its old code.
            2: MeltemConnectionError("probe failed"),
            3: UnitProbeResult("plain", "R-Code R0000AA", app_setup_code="R0000AA"),
        }

        async def _probe(slave: int) -> UnitProbeResult:
            result = probes[slave]
            if isinstance(result, Exception):
                raise result
            return result

        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(side_effect=_probe),
        )
        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )
        # Unit 2 (R0000BB) is reported nowhere anymore, so its removal needs a confirmation.
        assert result.get("step_id") == "confirm_remove"
        assert _flow_placeholders(result)["removed_units"] == ("- **3**: Unit 2 (R0000BB)")
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"action": "remove"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        codes = {unit.data["slave"]: unit.data.get("app_setup_code") for unit in _units(entry)}
        assert codes == {2: None, 3: "R0000AA"}

    async def test_rescan_drops_an_ambiguous_stored_code_that_another_unit_reports(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit_1, data={**unit_1.data, "app_setup_code": "R0000AA"}
        )
        hass.config_entries.async_add_subentry(
            entry,
            ConfigSubentry(
                data=MappingProxyType(
                    {**unit_1.data, "key": "unit_2", "slave": 3, "app_setup_code": "R0000AA"}
                ),
                subentry_type=SUBENTRY_TYPE_UNIT,
                title="Unit 2",
                unique_id="3",
            ),
        )
        probes: dict[int, UnitProbeResult | Exception] = {
            2: MeltemConnectionError("probe failed"),
            3: UnitProbeResult("plain", "R-Code R0000AA", app_setup_code="R0000AA"),
        }

        async def _probe(slave: int) -> UnitProbeResult:
            result = probes[slave]
            if isinstance(result, Exception):
                raise result
            return result

        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(side_effect=_probe),
        )
        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        codes = {unit.data["slave"]: unit.data.get("app_setup_code") for unit in _units(entry)}
        assert codes == {2: None, 3: "R0000AA"}

    async def test_rescan_follows_units_that_moved_or_swapped_addresses_by_setup_code(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry,
            unit_1,
            data={**unit_1.data, "profile": "ii_fc", "app_setup_code": "R0000AA"},
        )
        unit_2 = ConfigSubentry(
            data=MappingProxyType(
                {
                    "key": "unit_2",
                    "slave": 3,
                    "profile": "ii_f",
                    "app_setup_code": "R0000BB",
                }
            ),
            subentry_type=SUBENTRY_TYPE_UNIT,
            title="Unit 2",
            unique_id="3",
        )
        hass.config_entries.async_add_subentry(entry, unit_2)
        registry = dr.async_get(hass)
        device_1 = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Meltem Modbus Unit 1",
        )
        registry.async_update_device(device_1.id, name_by_user="Bathroom")
        probes = {
            2: UnitProbeResult("f", "R-Code R0000BB | humidity", app_setup_code="R0000BB"),
            8: UnitProbeResult("fc", "R-Code R0000AA | CO2", app_setup_code="R0000AA"),
        }
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 8]),
            async_probe_slave_details=AsyncMock(side_effect=probes.__getitem__),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})

        assert result.get("step_id") == "profiles"
        assert _flow_placeholders(result)["slave_8_details"] == ": Bathroom (R0000AA)"
        assert _flow_schema(result)({}) == {"slave_2": "ii_f", "slave_8": "ii_fc"}

        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_f", "slave_8": "ii_fc"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert set(by_slave) == {2, 8}
        assert by_slave[2].subentry_id == unit_2.subentry_id
        assert (by_slave[2].unique_id, by_slave[2].title, by_slave[2].data["key"]) == (
            "2",
            "Unit 2",
            "unit_2",
        )
        assert by_slave[8].subentry_id == unit_1.subentry_id
        assert (by_slave[8].unique_id, by_slave[8].title, by_slave[8].data["key"]) == (
            "8",
            "Unit 1",
            "unit_1",
        )

    async def test_rescan_keeps_registries_when_a_unit_moves_to_an_unused_address(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit, data={**unit.data, "app_setup_code": "R0000AA"}
        )
        devices = dr.async_get(hass)
        entities = er.async_get(hass)
        device = devices.async_get_or_create(
            config_entry_id=entry.entry_id,
            config_subentry_id=unit.subentry_id,
            identifiers={(DOMAIN, "unit_1"), (DOMAIN, "app_setup_code:R0000AA")},
            name="Unit 1",
        )
        devices.async_update_device(device.id, name_by_user="Bathroom")
        fan = entities.async_get_or_create(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", "supply_level"),
            config_entry=entry,
            config_subentry_id=unit.subentry_id,
            device_id=device.id,
        )
        entities.async_update_entity(
            fan.entity_id, name="Bathroom supply", disabled_by=er.RegistryEntryDisabler.USER
        )
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "R-Code R0000AA", app_setup_code="R0000AA")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert _flow_schema(result)({}) == {"slave_3": "ii_plain"}
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        (moved,) = _units(entry)
        assert moved.subentry_id == unit.subentry_id
        assert moved.unique_id == "3"
        assert moved.data["key"] == "unit_1"
        assert moved.data["slave"] == 3
        retained_device = devices.async_get(device.id)
        assert retained_device is not None
        assert retained_device.config_subentry_id == unit.subentry_id
        assert retained_device.name_by_user == "Bathroom"
        retained_fan = entities.async_get(fan.entity_id)
        assert retained_fan is not None
        assert retained_fan.id == fan.id
        assert retained_fan.unique_id == fan.unique_id
        assert retained_fan.config_subentry_id == unit.subentry_id
        assert retained_fan.name == "Bathroom supply"
        assert retained_fan.disabled_by is er.RegistryEntryDisabler.USER

    async def test_rescan_retains_new_style_name_and_user_rename(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        name = "Meltem M-WRG-II · R0000AA"
        hass.config_entries.async_update_subentry(
            entry,
            unit,
            title=name,
            data={**unit.data, "name_is_device_name": True, "app_setup_code": "R0000AA"},
        )
        registry = dr.async_get(hass)
        device = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            config_subentry_id=unit.subentry_id,
            identifiers={(DOMAIN, "unit_1"), (DOMAIN, "app_setup_code:R0000AA")},
            name=name,
        )
        registry.async_update_device(device.id, name_by_user="Bathroom")
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", None, app_setup_code="R0000AA")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_3": "ii_f"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        (moved,) = _units(entry)
        assert moved.subentry_id == unit.subentry_id
        assert moved.title == name
        assert moved.data["name_is_device_name"] is True
        retained = registry.async_get(device.id)
        assert retained is not None
        assert retained.name_by_user == "Bathroom"

    async def test_rescan_keeps_a_moved_unit_when_a_new_unit_takes_its_address(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit,) = _units(entry)
        # Keys generated at setup follow the address, which collides with the new unit.
        hass.config_entries.async_update_subentry(
            entry, unit, data={**unit.data, "key": "slave_2", "app_setup_code": "R0000AA"}
        )
        probes = {
            2: UnitProbeResult("plain", "R-Code R0000CC | basic", app_setup_code="R0000CC"),
            3: UnitProbeResult("plain", "R-Code R0000AA | basic", app_setup_code="R0000AA"),
        }
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(side_effect=probes.__getitem__),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert by_slave[3].subentry_id == unit.subentry_id
        assert (by_slave[3].data["key"], by_slave[3].data["app_setup_code"]) == (
            "slave_2",
            "R0000AA",
        )
        assert by_slave[2].subentry_id != unit.subentry_id
        assert (by_slave[2].data["key"], by_slave[2].title) == (
            "slave_2_2",
            "Meltem M-WRG-II (R0000CC)",
        )

    async def test_rescan_removes_units_the_gateway_no_longer_reports(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        dr.async_get(hass).async_update_device(
            dr.async_get(hass)
            .async_get_or_create(
                config_entry_id=entry.entry_id, identifiers={(DOMAIN, "unit_1")}, name="Unit 1"
            )
            .id,
            name_by_user="Bathroom",
        )
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 3 | basic", product_id=3)
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_3": "ii_plain"}
        )

        # Nothing is removed before the user confirms the named units.
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}
        assert _flow_placeholders(result) == {
            "removed_count": "1",
            "removed_units": "- **2**: Bathroom",
        }
        assert [unit.data["key"] for unit in _units(entry)] == ["unit_1"]

        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"action": "remove"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        (unit,) = _units(entry)
        assert (unit.unique_id, unit.title, unit.data["key"]) == (
            "3",
            "Meltem M-WRG-II",
            "slave_3",
        )

    async def test_rescan_without_removed_units_saves_right_away(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 3 | basic", product_id=3)
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.data["slave"] for unit in _units(entry)] == [2, 3]

    @pytest.mark.parametrize(
        ("error", "slaves", "expected"),
        [
            (MeltemConnectionError("gateway offline"), None, "cannot_connect"),
            (None, [], "no_devices_found"),
        ],
    )
    async def test_rescan_errors_can_recover(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        error: Exception | None,
        slaves: list[int] | None,
        expected: str,
    ) -> None:
        coordinator = _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(side_effect=error, return_value=slaves),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 2 | basic", product_id=2)
            ),
        )
        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "rescan_units"
        assert result.get("errors") == {"base": expected}

        coordinator.async_discover_gateway_units.side_effect = None
        coordinator.async_discover_gateway_units.return_value = [2]
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert result.get("step_id") == "profiles"
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[0].data["preview"] == "ID 2 | basic"

    async def test_options_request_rate_reloads_without_a_coordinator(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_submit_request_rate(hass, entry)

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.options[CONF_MAX_REQUESTS_PER_SECOND] == 5.0
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_options_ignores_runtime_data_when_entry_is_not_loaded(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = types.SimpleNamespace(update_request_rate=MagicMock())
        entry.runtime_data = types.SimpleNamespace(coordinator=coordinator)
        entry.mock_state(hass, ConfigEntryState.NOT_LOADED)

        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_submit_request_rate(hass, entry)

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        coordinator.update_request_rate.assert_not_called()
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_options_init_routes_to_edit_request_rate(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry,
            data={
                key: value
                for key, value in entry.data.items()
                if key != CONF_MAX_REQUESTS_PER_SECOND
            },
        )
        result = await _async_open_option(hass, entry, "edit_request_rate")

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "edit_request_rate"
        data_schema = _flow_schema(result)
        assert list(data_schema.schema) == [CONF_MAX_REQUESTS_PER_SECOND]
        assert data_schema({}) == {CONF_MAX_REQUESTS_PER_SECOND: DEFAULT_MAX_REQUESTS_PER_SECOND}

    async def test_options_request_rate_updates_without_reload(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = _attach_coordinator(hass, entry, update_request_rate=MagicMock())

        with (
            patch.object(hass.config_entries, "async_schedule_reload") as mock_schedule_reload,
            patch.object(hass.config_entries, "async_reload", new=AsyncMock()) as mock_reload,
        ):
            result = await _async_submit_request_rate(hass, entry)

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result)[CONF_MAX_REQUESTS_PER_SECOND] == 5.0
        assert entry.options[CONF_MAX_REQUESTS_PER_SECOND] == 5.0
        coordinator.update_request_rate.assert_called_once_with(5.0)
        mock_schedule_reload.assert_not_called()
        mock_reload.assert_not_awaited()

    async def test_rescan_does_not_hijack_removed_unit_subentry_on_key_collision(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        """A new unit at slave 3 must not silently overwrite a removed unit whose key was slave_3."""
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry,
            unit_1,
            data={**unit_1.data, "key": "slave_2", "app_setup_code": "R0000BB"},
        )
        moved_unit = ConfigSubentry(
            data=MappingProxyType(
                {
                    "key": "slave_3",
                    "slave": 4,
                    "profile": "ii_fc",
                    "app_setup_code": "R0000AA",
                }
            ),
            subentry_type=SUBENTRY_TYPE_UNIT,
            title="Bedroom",
            unique_id="4",
        )
        hass.config_entries.async_add_subentry(entry, moved_unit)
        probes = {
            2: UnitProbeResult("plain", None, app_setup_code="R0000BB"),
            3: UnitProbeResult("f", None, app_setup_code="R0000CC"),
        }
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(side_effect=probes.__getitem__),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_f"}
        )

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_placeholders(result) == {
            "removed_count": "1",
            "removed_units": "- **4**: Bedroom (R0000AA)",
        }

        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"action": "remove"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert set(by_slave) == {2, 3}
        assert by_slave[2].subentry_id == unit_1.subentry_id
        assert by_slave[3].subentry_id != moved_unit.subentry_id
        assert by_slave[3].data["key"] == "slave_3_2"
        assert by_slave[3].data["app_setup_code"] == "R0000CC"

    async def test_rescan_can_keep_missing_units_while_adding_new_ones(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit_1, data={**unit_1.data, "app_setup_code": "R0000AA"}
        )
        for key, name, slave, code in (
            ("unit_2", "Bedroom", 3, "R0000BB"),
            ("unit_3", "Office", 5, "R0000DD"),
        ):
            sub = unit_subentry_data(
                {
                    "key": key,
                    "name": name,
                    "slave": slave,
                    "profile": "ii_plain",
                    "app_setup_code": code,
                }
            )
            hass.config_entries.async_add_subentry(
                entry,
                ConfigSubentry(
                    data=MappingProxyType(sub["data"]),
                    subentry_type=sub["subentry_type"],
                    title=sub["title"],
                    unique_id=sub["unique_id"],
                ),
            )
        # unit_1 (R0000AA) moved from address 2 -> 3 and slave 4 is newly paired;
        # unit_2 (formerly at 3) and unit_3 (at 5) are temporarily missing.
        probes = {
            3: UnitProbeResult("f", "R-Code R0000AA | humidity", app_setup_code="R0000AA"),
            4: UnitProbeResult("plain", "R-Code R0000CC | basic", app_setup_code="R0000CC"),
        }
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[3, 4]),
            async_probe_slave_details=AsyncMock(side_effect=probes.__getitem__),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_3": "ii_f", "slave_4": "ii_plain"}
        )
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}

        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"action": "keep"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_key = {unit.data["key"]: unit for unit in _units(entry)}
        # unit_3 (slave 5) is kept, while unit_2 (formerly slave 3, now taken by unit_1)
        # is removed so no two subentries ever share the same Modbus slave address.
        assert set(by_key) == {"unit_1", "unit_3", "slave_4"}
        assert by_key["unit_1"].unique_id == "3"
        assert by_key["unit_3"].unique_id == "5"
        assert by_key["slave_4"].unique_id == "4"
        slaves = [unit.data["slave"] for unit in _units(entry)]
        assert sorted(slaves) == [3, 4, 5]

    async def test_rescan_resolves_port_before_mutating_subentries_and_updates_unique_id(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry, data={CONF_PORT: "/dev/ttyACM0"}, unique_id="/dev/ttyACM0"
        )
        events: list[str] = []

        async def _listener(_hass: HomeAssistant, updated: ConfigEntry) -> None:
            events.append(f"listener:{updated.data[CONF_PORT]}:{updated.unique_id}")

        entry.add_update_listener(_listener)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 3 | basic", product_id=3)
            ),
        )

        def _resolve(port: str) -> str:
            events.append(f"resolve:{port}")
            return "/dev/serial/by-id/resolved-gw"

        with patch(f"{_PATCHES_BASE}.resolve_preferred_port_path", side_effect=_resolve):
            result = await _async_open_option(hass, entry, "rescan_units")
            result = await hass.config_entries.options.async_configure(result["flow_id"], {})
            result = await hass.config_entries.options.async_configure(
                result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
            )
            await hass.async_block_till_done()

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.data[CONF_PORT] == "/dev/serial/by-id/resolved-gw"
        assert entry.unique_id == "/dev/serial/by-id/resolved-gw"
        assert events[0] == "resolve:/dev/ttyACM0"
        assert all(
            event == "listener:/dev/serial/by-id/resolved-gw:/dev/serial/by-id/resolved-gw"
            for event in events[1:]
        )

    async def test_rescan_keeps_unique_id_when_resolved_port_belongs_to_another_entry(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry, data={CONF_PORT: "/dev/ttyACM0"}, unique_id="/dev/ttyACM0"
        )
        MockConfigEntry(
            domain=DOMAIN,
            unique_id="/dev/serial/by-id/taken",
            data={CONF_PORT: "/dev/serial/by-id/taken"},
            version=2,
        ).add_to_hass(hass)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 2 | basic", product_id=2)
            ),
        )
        with patch(
            f"{_PATCHES_BASE}.resolve_preferred_port_path",
            return_value="/dev/serial/by-id/taken",
        ):
            result = await _async_open_option(hass, entry, "rescan_units")
            result = await hass.config_entries.options.async_configure(result["flow_id"], {})
            result = await hass.config_entries.options.async_configure(
                result["flow_id"], {"slave_2": "ii_plain"}
            )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.data[CONF_PORT] == "/dev/serial/by-id/taken"
        assert entry.unique_id == "/dev/ttyACM0"

    async def test_rescan_reports_cannot_connect_on_connected_timeout_and_quarantine(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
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
        entry.mock_state(hass, ConfigEntryState.LOADED)
        entry.runtime_data = types.SimpleNamespace(coordinator=coordinator)

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "rescan_units"
        assert result.get("errors") == {"base": "cannot_connect"}

        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(
                side_effect=MeltemReadQuarantinedError("reads paused")
            ),
        )
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert result.get("errors") == {"base": "cannot_connect"}

    @pytest.mark.parametrize("loaded", [False, True], ids=("unloaded", "loaded"))
    async def test_options_dashboard_settings_persists_sidebar_toggle(
        self, hass: HomeAssistant, entry: MockConfigEntry, loaded: bool
    ) -> None:
        hass.config_entries.async_update_entry(entry, options={CONF_MAX_REQUESTS_PER_SECOND: 2.0})
        if loaded:
            _attach_coordinator(hass, entry)
        form = await _async_open_option(hass, entry, "dashboard_settings")

        assert form.get("type") == FlowResultType.FORM
        assert form.get("step_id") == "dashboard_settings"
        assert _flow_schema(form)({}) == {
            CONF_SHOW_SIDEBAR_DASHBOARD: DEFAULT_SHOW_SIDEBAR_DASHBOARD
        }

        with patch(
            "custom_components.meltem_ventilation.options_flow.async_sync_sidebar_dashboard",
            new=AsyncMock(),
        ) as sync_sidebar:
            result = await hass.config_entries.options.async_configure(
                form["flow_id"], {CONF_SHOW_SIDEBAR_DASHBOARD: False}
            )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == {
            CONF_MAX_REQUESTS_PER_SECOND: 2.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
        }
        if loaded:
            sync_sidebar.assert_not_awaited()
        else:
            sync_sidebar.assert_awaited_once_with(hass)

    async def test_options_profiles_without_a_rescan_return_to_the_menu(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        flow = MeltemVentilationOptionsFlow()
        flow.hass = hass
        flow.handler = entry.entry_id

        result = await flow.async_step_profiles(None)

        assert result.get("type") == FlowResultType.MENU
        assert result.get("step_id") == "init"

    async def test_confirm_remove_avoids_duplicating_auto_generated_model_and_code(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        auto_unit = ConfigSubentry(
            data=MappingProxyType(
                {
                    "key": "slave_4",
                    "slave": 4,
                    "profile": "ii_plain",
                    "product_id": PRODUCT_ID_M_WRG_II,
                    "app_setup_code": "R0000BB",
                    CONF_NAME_IS_DEVICE_NAME: True,
                }
            ),
            subentry_type=SUBENTRY_TYPE_UNIT,
            title="Meltem M-WRG-II (R0000BB)",
            unique_id="4",
        )
        auto_plain = ConfigSubentry(
            data=MappingProxyType(
                {
                    "key": "slave_5",
                    "slave": 5,
                    "profile": "ii_plain",
                    CONF_NAME_IS_DEVICE_NAME: True,
                }
            ),
            subentry_type=SUBENTRY_TYPE_UNIT,
            title="Meltem M-WRG-II",
            unique_id="5",
        )
        hass.config_entries.async_add_subentry(entry, auto_unit)
        hass.config_entries.async_add_subentry(entry, auto_plain)
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", None, app_setup_code="R0000AA")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain"}
        )

        assert result.get("step_id") == "confirm_remove"
        assert _flow_placeholders(result) == {
            "removed_count": "2",
            "removed_units": "- **4**: M-WRG-II (R0000BB)\n- **5**: Meltem M-WRG-II",
        }

    async def test_rescan_updates_and_clears_new_unit_issue(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        tracker = NewUnitIssue(hass, entry.entry_id)
        tracker.update([2, 3, 4], configured=[2])
        _attach_coordinator(
            hass,
            entry,
            new_unit_issue=tracker,
            async_discover_gateway_units=AsyncMock(return_value=[2, 3]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID | basic")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert result.get("step_id") == "profiles"
        # Disappeared unconfigured unit 4 is dropped immediately on discovery.
        issue = _new_unit_issue(hass, entry)
        assert issue is not None
        assert issue.translation_placeholders == {"count": "1", "addresses": "3"}

        # Saving the rescanned units clears the issue immediately.
        result = await hass.config_entries.options.async_configure(
            result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _new_unit_issue(hass, entry) is None
        assert tracker.new_units == ()

    @pytest.mark.parametrize("discovered", [[2], []], ids=("only_configured", "no_devices"))
    async def test_rescan_clears_stale_new_unit_issue_on_discovery(
        self, hass: HomeAssistant, entry: MockConfigEntry, discovered: list[int]
    ) -> None:
        tracker = NewUnitIssue(hass, entry.entry_id)
        tracker.update([2, 3], configured=[2])
        _attach_coordinator(
            hass,
            entry,
            new_unit_issue=tracker,
            async_discover_gateway_units=AsyncMock(return_value=discovered),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 2 | basic")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert _new_unit_issue(hass, entry) is None
        assert tracker.new_units == ()
        if not discovered:
            assert result.get("step_id") == "rescan_units"
            assert result.get("errors") == {"base": "no_devices_found"}
        else:
            assert result.get("step_id") == "profiles"

    async def test_failed_rescan_preserves_existing_new_unit_issue(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        tracker = NewUnitIssue(hass, entry.entry_id)
        tracker.update([2, 3], configured=[2])
        ir.async_ignore_issue(hass, DOMAIN, new_units_issue_id(entry.entry_id), True)
        _attach_coordinator(
            hass,
            entry,
            new_unit_issue=tracker,
            async_discover_gateway_units=AsyncMock(
                side_effect=MeltemConnectionError("gateway offline")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert result.get("errors") == {"base": "cannot_connect"}
        issue = _new_unit_issue(hass, entry)
        assert issue is not None
        assert issue.dismissed_version is not None
        assert issue.translation_placeholders == {"count": "1", "addresses": "3"}

    @pytest.mark.parametrize(
        ("selected_profile", "expect_reload"),
        [("ii_f", True), ("ii_plain", False)],
        ids=("changed", "unchanged"),
    )
    async def test_rescan_schedules_reload_only_on_change_when_unloaded_mid_flow(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        selected_profile: str,
        expect_reload: bool,
    ) -> None:
        _attach_coordinator(
            hass,
            entry,
            async_discover_gateway_units=AsyncMock(return_value=[2]),
            async_probe_slave_details=AsyncMock(
                return_value=UnitProbeResult("plain", "ID 2 | basic")
            ),
        )

        result = await _async_open_option(hass, entry, "rescan_units")
        result = await hass.config_entries.options.async_configure(result["flow_id"], {})
        assert result.get("step_id") == "profiles"

        # Entry unloads while the user is still on the profile selection form.
        entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await hass.config_entries.options.async_configure(
                result["flow_id"], {"slave_2": selected_profile}
            )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        if expect_reload:
            mock_reload.assert_called_once_with(entry.entry_id)
        else:
            mock_reload.assert_not_called()
