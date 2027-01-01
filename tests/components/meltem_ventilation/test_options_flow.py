"""Tests for the gateway options and rescan flows."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock, MagicMock, patch

import probatio
import pytest
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigEntryState,
    ConfigFlowResult,
)
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType, InvalidData
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import config_validation as cv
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
    MAX_MAX_REQUESTS_PER_SECOND,
    MIN_MAX_REQUESTS_PER_SECOND,
    MODEL_PROFILE_LABELS,
    PRODUCT_ID_M_WRG_II,
)
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
    DEFAULT_FILTER_CHECK_DAYS,
    DEFAULT_FILTER_CHECK_MODE,
    DEFAULT_FILTER_HEATING_SEASON_HINT,
    FILTER_CHECK_MODES,
    MAX_FILTER_CHECK_DAYS,
    MIN_FILTER_CHECK_DAYS,
)
from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemReadQuarantinedError,
)
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.new_units import new_units_issue_id
from custom_components.meltem_ventilation.options_flow import MeltemVentilationOptionsFlow
from custom_components.meltem_ventilation.units import (
    unit_subentries as _units,
)
from custom_components.meltem_ventilation.units import (
    unit_subentry,
)
from custom_components.meltem_ventilation.ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_OUTDOOR_TEMPERATURE_ENTITY,
    CONF_PLANNER_INTENSIVE,
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_REDUCED,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
    DEFAULT_DIN_INSULATION_LEVEL,
)

from ._flow_helpers import (
    PATCHES_BASE as _PATCHES_BASE,
)
from ._flow_helpers import (
    CoordinatorDouble,
)
from ._flow_helpers import (
    attach_coordinator as _attach_coordinator,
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
from ._flow_helpers import (
    new_units_issue as _new_units_issue,
)
from .common import TEST_PORT as _PORT
from .common import TEST_UNIT_1 as _UNIT_1

_EXPECTED_MENU_OPTIONS = [
    "edit_request_rate",
    "dashboard_settings",
    "building_physics",
    "maintenance_settings",
    "rescan_units",
]

type _ProbeStub = (
    UnitProbeResult | Mapping[int, UnitProbeResult | Exception] | Exception | AsyncMock | None
)


def _probe_mock(probe: _ProbeStub) -> AsyncMock:
    if isinstance(probe, AsyncMock):
        return probe
    if isinstance(probe, Exception):
        return AsyncMock(side_effect=probe)
    if isinstance(probe, Mapping):
        probes = dict(probe)

        async def _lookup(slave: int) -> UnitProbeResult:
            outcome = probes[slave]
            if isinstance(outcome, Exception):
                raise outcome
            return outcome

        return AsyncMock(side_effect=_lookup)
    if probe is not None:
        return AsyncMock(return_value=probe)
    return AsyncMock()


def _attach_discovery(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    slaves: Sequence[int] | Exception | AsyncMock,
    probe: _ProbeStub = None,
) -> CoordinatorDouble:
    if isinstance(slaves, AsyncMock):
        discover_mock = slaves
    elif isinstance(slaves, Exception):
        discover_mock = AsyncMock(side_effect=slaves)
    else:
        discover_mock = AsyncMock(return_value=list(slaves))
    return _attach_coordinator(
        hass,
        entry,
        async_discover_gateway_units=discover_mock,
        async_probe_slave_details=_probe_mock(probe),
    )


async def _async_configure(
    hass: HomeAssistant, flow_id: str, user_input: Mapping[str, object]
) -> ConfigFlowResult:
    return await hass.config_entries.options.async_configure(flow_id, dict(user_input))


async def _async_open_option(
    hass: HomeAssistant, entry: MockConfigEntry, step_id: str
) -> ConfigFlowResult:
    result = await hass.config_entries.options.async_init(entry.entry_id)
    assert result.get("type") == FlowResultType.MENU
    assert result.get("step_id") == "init"
    return await _async_configure(hass, result["flow_id"], {"next_step_id": step_id})


async def _async_start_rescan(hass: HomeAssistant, entry: MockConfigEntry) -> ConfigFlowResult:
    """Open the rescan option, verify the confirmation form, and run discovery."""

    form = await _async_open_option(hass, entry, "rescan_units")
    assert form.get("type") == FlowResultType.FORM
    assert form.get("step_id") == "rescan_units"
    assert _flow_schema(form)({}) == {}
    return await _async_configure(hass, form["flow_id"], {})


async def _async_submit_request_rate(
    hass: HomeAssistant, entry: MockConfigEntry, rate: float = 5.0
) -> ConfigFlowResult:
    """Open the request-rate options and submit ``rate``."""

    result = await _async_open_option(hass, entry, "edit_request_rate")
    return await _async_configure(hass, result["flow_id"], {CONF_MAX_REQUESTS_PER_SECOND: rate})


def _field_selector(result: ConfigFlowResult, field_name: str) -> Mapping[str, object]:
    """Return the serialized Home Assistant selector mapping for ``field_name``."""

    serialized = probatio.to_field_list(
        _flow_schema(result), custom_serializer=cv.custom_serializer
    )
    assert isinstance(serialized, list)
    for field in serialized:
        if field["name"] == field_name:
            selector_cfg = field["selector"]
            assert isinstance(selector_cfg, Mapping)
            return selector_cfg
    pytest.fail(f"Field {field_name!r} not found in serialized schema: {serialized!r}")


class TestOptionsFlow:
    # ------------------------------------------------------------------
    # Menu, request-rate, and dashboard settings
    # ------------------------------------------------------------------

    async def test_options_init_shows_menu(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await hass.config_entries.options.async_init(entry.entry_id)
        assert result.get("type") == FlowResultType.MENU
        assert result.get("step_id") == "init"
        assert result.get("menu_options") == _EXPECTED_MENU_OPTIONS

    async def test_options_profiles_without_a_rescan_return_to_the_menu(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        flow = MeltemVentilationOptionsFlow()
        flow.hass = hass
        flow.handler = entry.entry_id

        result = await flow.async_step_profiles(None)

        assert result.get("type") == FlowResultType.MENU
        assert result.get("step_id") == "init"
        assert result.get("menu_options") == _EXPECTED_MENU_OPTIONS

    async def test_options_init_routes_to_edit_request_rate(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await _async_open_option(hass, entry, "edit_request_rate")

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "edit_request_rate"
        data_schema = _flow_schema(result)
        assert list(data_schema.schema) == [CONF_MAX_REQUESTS_PER_SECOND]
        assert data_schema({}) == {CONF_MAX_REQUESTS_PER_SECOND: DEFAULT_MAX_REQUESTS_PER_SECOND}
        assert _field_selector(result, CONF_MAX_REQUESTS_PER_SECOND) == {
            "number": {
                "min": MIN_MAX_REQUESTS_PER_SECOND,
                "max": MAX_MAX_REQUESTS_PER_SECOND,
                "step": 0.5,
                "unit_of_measurement": "1/s",
                "mode": "box",
            }
        }

        for invalid_rate in (0.0, MAX_MAX_REQUESTS_PER_SECOND + 1.0):
            with pytest.raises(InvalidData):
                await _async_configure(
                    hass, result["flow_id"], {CONF_MAX_REQUESTS_PER_SECOND: invalid_rate}
                )

        # Stored option values become the form default on subsequent visits.
        hass.config_entries.async_update_entry(entry, options={CONF_MAX_REQUESTS_PER_SECOND: 6.5})
        reopened = await _async_open_option(hass, entry, "edit_request_rate")
        assert _flow_schema(reopened)({}) == {CONF_MAX_REQUESTS_PER_SECOND: 6.5}

    async def test_options_request_rate_updates_without_reload(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(entry, options={CONF_SHOW_SIDEBAR_DASHBOARD: False})
        coordinator = _attach_coordinator(hass, entry, update_request_rate=MagicMock())

        with (
            patch.object(hass.config_entries, "async_schedule_reload") as mock_schedule_reload,
            patch.object(hass.config_entries, "async_reload", new=AsyncMock()) as mock_reload,
        ):
            result = await _async_submit_request_rate(hass, entry)

        expected = {
            CONF_MAX_REQUESTS_PER_SECOND: 5.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
        }
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == expected
        assert dict(entry.options) == expected
        coordinator.update_request_rate.assert_called_once_with(5.0)
        mock_schedule_reload.assert_not_called()
        mock_reload.assert_not_awaited()

    async def test_options_request_rate_reloads_without_a_coordinator(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(entry, options={CONF_SHOW_SIDEBAR_DASHBOARD: False})
        seen_options: list[dict[str, object]] = []

        def _record_reload(_entry_id: str) -> None:
            seen_options.append(dict(entry.options))

        with patch.object(
            hass.config_entries, "async_schedule_reload", side_effect=_record_reload
        ) as mock_reload:
            result = await _async_submit_request_rate(hass, entry)

        expected = {
            CONF_MAX_REQUESTS_PER_SECOND: 5.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
        }
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == expected
        assert dict(entry.options) == expected
        assert seen_options == [expected]
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_options_ignores_runtime_data_when_entry_is_not_loaded(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = SimpleNamespace(update_request_rate=MagicMock())
        entry.runtime_data = SimpleNamespace(coordinator=coordinator)
        entry.mock_state(hass, ConfigEntryState.NOT_LOADED)

        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_submit_request_rate(hass, entry)

        expected = {
            CONF_MAX_REQUESTS_PER_SECOND: 5.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: DEFAULT_SHOW_SIDEBAR_DASHBOARD,
        }
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == expected
        assert dict(entry.options) == expected
        coordinator.update_request_rate.assert_not_called()
        mock_reload.assert_called_once_with(entry.entry_id)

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
            CONF_SHOW_SIDEBAR_DASHBOARD: DEFAULT_SHOW_SIDEBAR_DASHBOARD,
            "room_sort_mode": "floor_and_name",
        }
        assert _field_selector(form, CONF_SHOW_SIDEBAR_DASHBOARD) == {"boolean": {}}

        seen_during_sync: list[dict[str, object]] = []

        async def _record_sync(_hass: HomeAssistant) -> None:
            seen_during_sync.append(dict(entry.options))

        with patch(
            "custom_components.meltem_ventilation.options_flow.async_sync_sidebar_dashboard",
            new=AsyncMock(side_effect=_record_sync),
        ) as sync_sidebar:
            result = await _async_configure(
                hass, form["flow_id"], {CONF_SHOW_SIDEBAR_DASHBOARD: False}
            )
        expected = {
            CONF_MAX_REQUESTS_PER_SECOND: 2.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
            "room_sort_mode": "floor_and_name",
        }
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == expected
        assert dict(entry.options) == expected
        if loaded:
            sync_sidebar.assert_not_awaited()
        else:
            sync_sidebar.assert_awaited_once_with(hass)
            assert seen_during_sync == [expected]

        reopened = await _async_open_option(hass, entry, "dashboard_settings")
        assert _flow_schema(reopened)({}) == {
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
            "room_sort_mode": "floor_and_name",
        }

    # ------------------------------------------------------------------
    # Rescan discovery, error handling, connection normalization, reload
    # ------------------------------------------------------------------

    async def test_options_survive_an_entry_that_never_finished_setup(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        """A retrying entry has no runtime_data, but options must stay usable."""
        assert not hasattr(entry, "runtime_data")

        rescan = await _async_start_rescan(hass, entry)
        assert rescan.get("type") == FlowResultType.FORM
        assert rescan.get("step_id") == "rescan_units"
        assert rescan.get("errors") == {"base": "cannot_connect"}

        coordinator = _attach_discovery(
            hass,
            entry,
            [2],
            UnitProbeResult("plain", "ID 2 | basic", product_id=2),
        )
        rescan = await _async_configure(hass, rescan["flow_id"], {})
        assert rescan.get("type") == FlowResultType.FORM
        assert rescan.get("step_id") == "profiles"
        assert _flow_placeholders(rescan) == {
            "device_count": "1",
            "slave_2_details": "",
            "slave_2_sensors": "–",
        }
        rescan = await _async_configure(hass, rescan["flow_id"], {"slave_2": "ii_f"})

        assert rescan.get("type") == FlowResultType.CREATE_ENTRY
        coordinator.async_discover_gateway_units.assert_awaited_once()
        coordinator.async_probe_slave_details.assert_awaited_once_with(2)
        assert _units(entry)[0].data["profile"] == "ii_f"

    async def test_rescan_errors_can_recover(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
    ) -> None:
        coordinator = _attach_discovery(
            hass,
            entry,
            MeltemConnectionError("gateway offline"),
            UnitProbeResult("plain", "ID 2 | basic", product_id=2),
        )
        result = await _async_start_rescan(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "rescan_units"
        assert result.get("errors") == {"base": "cannot_connect"}

        coordinator.async_discover_gateway_units.side_effect = None
        coordinator.async_discover_gateway_units.return_value = [2]
        result = await _async_configure(hass, result["flow_id"], {})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        assert _flow_placeholders(result) == {
            "device_count": "1",
            "slave_2_details": "",
            "slave_2_sensors": "–",
        }
        result = await _async_configure(hass, result["flow_id"], {"slave_2": "ii_plain"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert dict(_units(entry)[0].data) == {
            "key": "unit_1",
            "slave": 2,
            "profile": "ii_plain",
            "preview": "ID 2 | basic",
            "product_id": 2,
        }

    async def test_rescan_reports_cannot_connect_on_connected_timeout_and_quarantine(
        self,
        hass: HomeAssistant,
        entry: MockConfigEntry,
        link: MockModbusConnection,
        client: MeltemModbusClient,
    ) -> None:
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).fail_requests(ModbusTimeoutError("silent gateway"))
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[_UNIT_1],
            max_requests_per_second=2.0,
        )
        entry.mock_state(hass, ConfigEntryState.LOADED)
        entry.runtime_data = SimpleNamespace(coordinator=coordinator)

        result = await _async_start_rescan(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "rescan_units"
        assert result.get("errors") == {"base": "cannot_connect"}

        _attach_discovery(hass, entry, MeltemReadQuarantinedError("reads paused"))
        result = await _async_configure(hass, result["flow_id"], {})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "rescan_units"
        assert result.get("errors") == {"base": "cannot_connect"}

    async def test_rescan_network_entry_reuses_coordinator(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        data = {
            CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
            CONF_HOST: "bridge.local",
            CONF_NETWORK_PORT: 5020,
        }
        hass.config_entries.async_update_entry(entry, data=data)
        coordinator = _attach_discovery(
            hass,
            entry,
            [2],
            UnitProbeResult("plain", "ID 2 | basic", product_id=2),
        )
        with patch(f"{_PATCHES_BASE}.resolve_preferred_port_path") as resolve:
            result = await _async_start_rescan(hass, entry)
            assert result.get("type") == FlowResultType.FORM
            assert result.get("step_id") == "profiles"
            result = await _async_configure(hass, result["flow_id"], {"slave_2": "ii_plain"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert dict(entry.data) == data
        assert _units(entry)[0].data["product_id"] == 2
        coordinator.async_discover_gateway_units.assert_awaited_once()
        coordinator.async_probe_slave_details.assert_awaited_once_with(2)
        resolve.assert_not_called()

    async def test_rescan_resolves_port_before_mutating_subentries_and_updates_unique_id(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(entry, data={CONF_PORT: _PORT}, unique_id=_PORT)
        events: list[str] = []

        async def _listener(_hass: HomeAssistant, updated: ConfigEntry) -> None:
            events.append(f"listener:{updated.data[CONF_PORT]}:{updated.unique_id}")

        entry.add_update_listener(_listener)
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            UnitProbeResult("plain", "ID 3 | basic", product_id=3),
        )

        def _resolve(port: str) -> str:
            events.append(f"resolve:{port}")
            return "/dev/serial/by-id/resolved-gw"

        with patch(f"{_PATCHES_BASE}.resolve_preferred_port_path", side_effect=_resolve):
            result = await _async_start_rescan(hass, entry)
            result = await _async_configure(
                hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
            )
            await hass.async_block_till_done()

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.data[CONF_PORT] == "/dev/serial/by-id/resolved-gw"
        assert entry.unique_id == "/dev/serial/by-id/resolved-gw"
        assert [unit.data["slave"] for unit in _units(entry)] == [2, 3]
        assert events[0] == f"resolve:{_PORT}"
        assert len(events) > 1
        assert all(
            event == "listener:/dev/serial/by-id/resolved-gw:/dev/serial/by-id/resolved-gw"
            for event in events[1:]
        )

    async def test_rescan_keeps_unique_id_when_resolved_port_belongs_to_another_entry(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(entry, data={CONF_PORT: _PORT}, unique_id=_PORT)
        MockConfigEntry(
            domain=DOMAIN,
            unique_id="/dev/serial/by-id/taken",
            data={CONF_PORT: "/dev/serial/by-id/taken"},
            version=2,
        ).add_to_hass(hass)
        _attach_discovery(
            hass,
            entry,
            [2],
            UnitProbeResult("plain", "ID 2 | basic", product_id=2),
        )
        with patch(
            f"{_PATCHES_BASE}.resolve_preferred_port_path",
            return_value="/dev/serial/by-id/taken",
        ):
            result = await _async_start_rescan(hass, entry)
            result = await _async_configure(hass, result["flow_id"], {"slave_2": "ii_plain"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.data[CONF_PORT] == "/dev/serial/by-id/taken"
        assert entry.unique_id == _PORT
        assert [unit.unique_id for unit in _units(entry)] == ["2"]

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
        _attach_discovery(hass, entry, [2], UnitProbeResult("plain", "ID 2 | basic"))

        result = await _async_start_rescan(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"

        # Entry unloads while the user is still on the profile selection form.
        entry.mock_state(hass, ConfigEntryState.NOT_LOADED)
        with patch.object(hass.config_entries, "async_schedule_reload") as mock_reload:
            result = await _async_configure(hass, result["flow_id"], {"slave_2": selected_profile})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(entry)[0].data["profile"] == selected_profile
        if expect_reload:
            mock_reload.assert_called_once_with(entry.entry_id)
        else:
            mock_reload.assert_not_called()

    # ------------------------------------------------------------------
    # Rescan profiles, confirmations, unit moves, and stale removals
    # ------------------------------------------------------------------

    async def test_rescan_without_removed_units_saves_right_away(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        preserved_options = {
            CONF_MAX_REQUESTS_PER_SECOND: 6.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
        }
        hass.config_entries.async_update_entry(entry, options=preserved_options)
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            UnitProbeResult("plain", "ID 3 | basic", product_id=3),
        )

        result = await _async_start_rescan(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == preserved_options
        assert dict(entry.options) == preserved_options
        assert [unit.data["slave"] for unit in _units(entry)] == [2, 3]

    @pytest.mark.parametrize("action", ["correct", "confirm"])
    async def test_rescan_warns_before_removal_and_retains_the_selection(
        self, hass: HomeAssistant, entry: MockConfigEntry, action: str
    ) -> None:
        _attach_discovery(
            hass,
            entry,
            [3],
            UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II, "R000003"),
        )
        result = await _async_start_rescan(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        assert _flow_schema(result)({}) == {"slave_3": "ii_plain"}
        assert _flow_placeholders(result) == {
            "device_count": "1",
            "slave_3_details": ": M-WRG-II (R000003)",
            "slave_3_sensors": "?",
        }
        assert _field_selector(result, "slave_3") == {
            "select": {
                "options": [
                    {"value": key, "label": label} for key, label in MODEL_PROFILE_LABELS.items()
                ],
                "mode": "dropdown",
                "custom_value": False,
                "multiple": False,
                "sort": False,
            }
        }

        result = await _async_configure(hass, result["flow_id"], {"slave_3": "s_plain"})
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_schema(result)({}) == {"action": "correct"}
        assert _flow_placeholders(result) == {"mismatches": "- **3**: M-WRG-II → M-WRG-S"}
        assert _field_selector(result, "action") == {
            "select": {
                "options": ["correct", "confirm"],
                "translation_key": "profile_mismatch_action",
                "mode": "dropdown",
                "custom_value": False,
                "multiple": False,
                "sort": False,
            }
        }
        assert [unit.unique_id for unit in _units(entry)] == ["2"]

        result = await _async_configure(hass, result["flow_id"], {"action": action})
        if action == "correct":
            assert result.get("type") == FlowResultType.FORM
            assert result.get("step_id") == "profiles"
            assert _flow_schema(result)({}) == {"slave_3": "s_plain"}
            result = await _async_configure(hass, result["flow_id"], {"slave_3": "ii_plain"})

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}
        assert _flow_placeholders(result) == {
            "removed_count": "1",
            "removed_units": "- **2**: Unit 1",
        }
        assert _field_selector(result, "action") == {
            "select": {
                "options": ["keep", "remove"],
                "translation_key": "confirm_remove_action",
                "mode": "dropdown",
                "custom_value": False,
                "multiple": False,
                "sort": False,
            }
        }
        assert [unit.unique_id for unit in _units(entry)] == ["2"]

        result = await _async_configure(hass, result["flow_id"], {"action": "remove"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        (added,) = _units(entry)
        expected_profile = "ii_plain" if action == "correct" else "s_plain"
        expected_title = (
            "Meltem M-WRG-II (R000003)" if action == "correct" else "Meltem M-WRG-S (R000003)"
        )
        assert (added.unique_id, added.title) == ("3", expected_title)
        assert dict(added.data) == {
            "key": "slave_3",
            "slave": 3,
            "profile": expected_profile,
            "product_id": PRODUCT_ID_M_WRG_II,
            "app_setup_code": "R000003",
            CONF_NAME_IS_DEVICE_NAME: True,
        }

    async def test_rescan_removes_units_the_gateway_no_longer_reports(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        registry = dr.async_get(hass)
        device = registry.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, "unit_1")}, name="Unit 1"
        )
        registry.async_update_device(device.id, name_by_user="Bathroom")
        _attach_discovery(
            hass,
            entry,
            [3],
            UnitProbeResult("plain", "ID 3 | basic", product_id=3),
        )

        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(hass, result["flow_id"], {"slave_3": "ii_plain"})

        # Nothing is removed before the user confirms the named units.
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}
        assert _flow_placeholders(result) == {
            "removed_count": "1",
            "removed_units": "- **2**: Bathroom",
        }
        assert [unit.data["key"] for unit in _units(entry)] == ["unit_1"]

        result = await _async_configure(hass, result["flow_id"], {"action": "remove"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        (unit,) = _units(entry)
        assert (unit.unique_id, unit.title) == ("3", "Meltem M-WRG-II")
        assert dict(unit.data) == {
            "key": "slave_3",
            "slave": 3,
            "profile": "ii_plain",
            "preview": "ID 3 | basic",
            "product_id": 3,
            CONF_NAME_IS_DEVICE_NAME: True,
        }

    async def test_confirm_remove_avoids_duplicating_auto_generated_model_and_code(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        for room in (
            {
                "key": "slave_4",
                "name": "Meltem M-WRG-II (R0000BB)",
                "slave": 4,
                "profile": "ii_plain",
                "product_id": PRODUCT_ID_M_WRG_II,
                "app_setup_code": "R0000BB",
                CONF_NAME_IS_DEVICE_NAME: True,
            },
            {
                "key": "slave_5",
                "name": "Meltem M-WRG-II",
                "slave": 5,
                "profile": "ii_plain",
                CONF_NAME_IS_DEVICE_NAME: True,
            },
        ):
            hass.config_entries.async_add_subentry(entry, unit_subentry(room))
        _attach_discovery(
            hass,
            entry,
            [2],
            UnitProbeResult("plain", None, app_setup_code="R0000AA"),
        )

        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(hass, result["flow_id"], {"slave_2": "ii_plain"})

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}
        assert _flow_placeholders(result) == {
            "removed_count": "2",
            "removed_units": "- **4**: M-WRG-II (R0000BB)\n- **5**: Meltem M-WRG-II",
        }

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
            hass.config_entries.async_add_subentry(
                entry,
                unit_subentry(
                    {
                        "key": key,
                        "name": name,
                        "slave": slave,
                        "profile": "ii_plain",
                        "app_setup_code": code,
                    }
                ),
            )
        # unit_1 (R0000AA) moved from address 2 -> 3 and slave 4 is newly paired;
        # unit_2 (formerly at 3) and unit_3 (at 5) are temporarily missing.
        _attach_discovery(
            hass,
            entry,
            [3, 4],
            {
                3: UnitProbeResult("f", "R-Code R0000AA | humidity", app_setup_code="R0000AA"),
                4: UnitProbeResult("plain", "R-Code R0000CC | basic", app_setup_code="R0000CC"),
            },
        )

        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(
            hass, result["flow_id"], {"slave_3": "ii_f", "slave_4": "ii_plain"}
        )
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_schema(result)({}) == {"action": "keep"}
        assert _flow_placeholders(result) == {
            "removed_count": "2",
            "removed_units": "- **3**: Bedroom (R0000BB)\n- **5**: Office (R0000DD)",
        }

        result = await _async_configure(hass, result["flow_id"], {"action": "keep"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_key = {unit.data["key"]: unit for unit in _units(entry)}
        # unit_3 (slave 5) is kept, while unit_2 (formerly slave 3, now taken by unit_1)
        # is removed so no two subentries ever share the same Modbus slave address.
        assert set(by_key) == {"unit_1", "unit_3", "slave_4"}
        assert by_key["unit_1"].unique_id == "3"
        assert by_key["unit_1"].data["profile"] == "ii_f"
        assert by_key["unit_3"].unique_id == "5"
        assert by_key["slave_4"].unique_id == "4"
        assert sorted(unit.data["slave"] for unit in _units(entry)) == [3, 4, 5]

    async def test_rescan_follows_units_that_moved_or_swapped_addresses_by_setup_code(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry,
            unit_1,
            data={**unit_1.data, "profile": "ii_fc", "app_setup_code": "R0000AA"},
        )
        unit_2 = unit_subentry(
            {
                "key": "unit_2",
                "name": "Unit 2",
                "slave": 3,
                "profile": "ii_f",
                "app_setup_code": "R0000BB",
            }
        )
        hass.config_entries.async_add_subentry(entry, unit_2)
        registry = dr.async_get(hass)
        device_1 = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Meltem Modbus Unit 1",
        )
        registry.async_update_device(device_1.id, name_by_user="Bathroom")
        _attach_discovery(
            hass,
            entry,
            [2, 8],
            {
                2: UnitProbeResult("f", "R-Code R0000BB | humidity", app_setup_code="R0000BB"),
                8: UnitProbeResult("fc", "R-Code R0000AA | CO2", app_setup_code="R0000AA"),
            },
        )

        result = await _async_start_rescan(hass, entry)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        assert _flow_placeholders(result) == {
            "device_count": "2",
            "slave_2_details": ": R0000BB",
            "slave_2_sensors": "rH",
            "slave_8_details": ": Bathroom (R0000AA)",
            "slave_8_sensors": "rH, CO2",
        }
        assert _flow_schema(result)({}) == {"slave_2": "ii_f", "slave_8": "ii_fc"}

        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_f", "slave_8": "ii_fc"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert set(by_slave) == {2, 8}
        assert by_slave[2].subentry_id == unit_2.subentry_id
        assert (
            by_slave[2].unique_id,
            by_slave[2].title,
            by_slave[2].data["key"],
            by_slave[2].data["profile"],
            by_slave[2].data["app_setup_code"],
        ) == ("2", "Unit 2", "unit_2", "ii_f", "R0000BB")
        assert by_slave[8].subentry_id == unit_1.subentry_id
        assert (
            by_slave[8].unique_id,
            by_slave[8].title,
            by_slave[8].data["key"],
            by_slave[8].data["profile"],
            by_slave[8].data["app_setup_code"],
        ) == ("8", "Unit 1", "unit_1", "ii_fc", "R0000AA")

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
        _attach_discovery(
            hass,
            entry,
            [3],
            UnitProbeResult("plain", "R-Code R0000AA", app_setup_code="R0000AA"),
        )

        result = await _async_start_rescan(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        assert _flow_schema(result)({}) == {"slave_3": "ii_plain"}
        assert _flow_placeholders(result) == {
            "device_count": "1",
            "slave_3_details": ": Bathroom (R0000AA)",
            "slave_3_sensors": "–",
        }
        result = await _async_configure(hass, result["flow_id"], {"slave_3": "ii_plain"})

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
            data={**unit.data, CONF_NAME_IS_DEVICE_NAME: True, "app_setup_code": "R0000AA"},
        )
        registry = dr.async_get(hass)
        device = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            config_subentry_id=unit.subentry_id,
            identifiers={(DOMAIN, "unit_1"), (DOMAIN, "app_setup_code:R0000AA")},
            name=name,
        )
        registry.async_update_device(device.id, name_by_user="Bathroom")
        _attach_discovery(
            hass,
            entry,
            [3],
            UnitProbeResult("plain", None, app_setup_code="R0000AA"),
        )

        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(hass, result["flow_id"], {"slave_3": "ii_f"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        (moved,) = _units(entry)
        assert moved.subentry_id == unit.subentry_id
        assert moved.unique_id == "3"
        assert moved.title == name
        assert moved.data["slave"] == 3
        assert moved.data["profile"] == "ii_f"
        assert moved.data[CONF_NAME_IS_DEVICE_NAME] is True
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
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            {
                2: UnitProbeResult("plain", "R-Code R0000CC | basic", app_setup_code="R0000CC"),
                3: UnitProbeResult("plain", "R-Code R0000AA | basic", app_setup_code="R0000AA"),
            },
        )

        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert by_slave[3].subentry_id == unit.subentry_id
        assert (
            by_slave[3].unique_id,
            by_slave[3].data["key"],
            by_slave[3].data["app_setup_code"],
        ) == ("3", "slave_2", "R0000AA")
        assert by_slave[2].subentry_id != unit.subentry_id
        assert (
            by_slave[2].unique_id,
            by_slave[2].title,
            by_slave[2].data["key"],
            by_slave[2].data["app_setup_code"],
            by_slave[2].data[CONF_NAME_IS_DEVICE_NAME],
        ) == ("2", "Meltem M-WRG-II (R0000CC)", "slave_2_2", "R0000CC", True)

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
        moved_unit = unit_subentry(
            {
                "key": "slave_3",
                "name": "Bedroom",
                "slave": 4,
                "profile": "ii_fc",
                "app_setup_code": "R0000AA",
            }
        )
        hass.config_entries.async_add_subentry(entry, moved_unit)
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            {
                2: UnitProbeResult("plain", None, app_setup_code="R0000BB"),
                3: UnitProbeResult("f", None, app_setup_code="R0000CC"),
            },
        )

        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_f"}
        )

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_placeholders(result) == {
            "removed_count": "1",
            "removed_units": "- **4**: Bedroom (R0000AA)",
        }

        result = await _async_configure(hass, result["flow_id"], {"action": "remove"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert set(by_slave) == {2, 3}
        assert by_slave[2].subentry_id == unit_1.subentry_id
        assert by_slave[3].subentry_id != moved_unit.subentry_id
        assert by_slave[3].data["key"] == "slave_3_2"
        assert by_slave[3].data["app_setup_code"] == "R0000CC"

    async def test_rescan_drops_a_stored_code_that_another_unit_now_reports(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit_1, data={**unit_1.data, "app_setup_code": "R0000AA"}
        )
        hass.config_entries.async_add_subentry(
            entry,
            unit_subentry(
                {
                    **unit_1.data,
                    "key": "unit_2",
                    "name": "Unit 2",
                    "slave": 3,
                    "app_setup_code": "R0000BB",
                }
            ),
        )
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            {
                # The unit now at address 2 cannot be probed and would keep its old code.
                2: MeltemConnectionError("probe failed"),
                3: UnitProbeResult("plain", "R-Code R0000AA", app_setup_code="R0000AA"),
            },
        )
        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )
        # Unit 2 (R0000BB) is reported nowhere anymore, so its removal needs a confirmation.
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_remove"
        assert _flow_placeholders(result) == {
            "removed_count": "1",
            "removed_units": "- **3**: Unit 2 (R0000BB)",
        }
        result = await _async_configure(hass, result["flow_id"], {"action": "remove"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert {slave: unit.data.get("app_setup_code") for slave, unit in by_slave.items()} == {
            2: None,
            3: "R0000AA",
        }
        assert by_slave[3].subentry_id == unit_1.subentry_id
        assert (by_slave[2].data["key"], by_slave[3].data["key"]) == ("slave_2", "unit_1")

    async def test_rescan_drops_an_ambiguous_stored_code_that_another_unit_reports(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        (unit_1,) = _units(entry)
        hass.config_entries.async_update_subentry(
            entry, unit_1, data={**unit_1.data, "app_setup_code": "R0000AA"}
        )
        unit_2 = unit_subentry(
            {
                **unit_1.data,
                "key": "unit_2",
                "name": "Unit 2",
                "slave": 3,
                "app_setup_code": "R0000AA",
            }
        )
        hass.config_entries.async_add_subentry(entry, unit_2)
        _attach_discovery(
            hass,
            entry,
            [2, 3],
            {
                2: MeltemConnectionError("probe failed"),
                3: UnitProbeResult("plain", "R-Code R0000AA", app_setup_code="R0000AA"),
            },
        )
        result = await _async_start_rescan(hass, entry)
        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        by_slave = {unit.data["slave"]: unit for unit in _units(entry)}
        assert {slave: unit.data.get("app_setup_code") for slave, unit in by_slave.items()} == {
            2: None,
            3: "R0000AA",
        }
        assert by_slave[2].subentry_id == unit_1.subentry_id
        assert by_slave[3].subentry_id == unit_2.subentry_id

    # ------------------------------------------------------------------
    # Rescan new-unit repair issue synchronization
    # ------------------------------------------------------------------

    async def test_rescan_updates_and_clears_new_unit_issue(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = _attach_discovery(
            hass,
            entry,
            [2, 3],
            UnitProbeResult("plain", "ID | basic"),
        )
        coordinator.new_unit_issue.update([2, 3, 4], configured=[2])

        result = await _async_start_rescan(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        # Disappeared unconfigured unit 4 is dropped immediately on discovery.
        issue = _new_units_issue(hass, entry)
        assert issue is not None
        assert issue.translation_placeholders == {"count": "1", "addresses": "3"}

        # Saving the rescanned units clears the issue immediately.
        result = await _async_configure(
            hass, result["flow_id"], {"slave_2": "ii_plain", "slave_3": "ii_plain"}
        )
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert [unit.unique_id for unit in _units(entry)] == ["2", "3"]
        assert _new_units_issue(hass, entry) is None
        assert coordinator.new_unit_issue.new_units == ()

    @pytest.mark.parametrize("discovered", [[2], []], ids=("only_configured", "no_devices"))
    async def test_rescan_clears_stale_new_unit_issue_on_discovery(
        self, hass: HomeAssistant, entry: MockConfigEntry, discovered: list[int]
    ) -> None:
        coordinator = _attach_discovery(
            hass,
            entry,
            discovered,
            UnitProbeResult("plain", "ID 2 | basic"),
        )
        coordinator.new_unit_issue.update([2, 3], configured=[2])

        result = await _async_start_rescan(hass, entry)
        assert _new_units_issue(hass, entry) is None
        assert coordinator.new_unit_issue.new_units == ()
        if not discovered:
            assert result.get("type") == FlowResultType.FORM
            assert result.get("step_id") == "confirm_remove"
        else:
            assert result.get("type") == FlowResultType.FORM
            assert result.get("step_id") == "profiles"

    async def test_failed_rescan_preserves_existing_new_unit_issue(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = _attach_discovery(hass, entry, MeltemConnectionError("gateway offline"))
        coordinator.new_unit_issue.update([2, 3], configured=[2])
        ir.async_ignore_issue(hass, DOMAIN, new_units_issue_id(entry.entry_id), True)

        result = await _async_start_rescan(hass, entry)
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "rescan_units"
        assert result.get("errors") == {"base": "cannot_connect"}
        issue = _new_units_issue(hass, entry)
        assert issue is not None
        assert issue.dismissed_version is not None
        assert issue.translation_placeholders == {"count": "1", "addresses": "3"}
        assert coordinator.new_unit_issue.new_units == (3,)

    # ------------------------------------------------------------------
    # Building physics: dwelling ventilation concept and per-room settings
    # ------------------------------------------------------------------

    async def test_building_physics_submenu_options(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await _async_open_option(hass, entry, "building_physics")
        assert result.get("type") == FlowResultType.MENU
        assert result.get("step_id") == "building_physics"
        assert result.get("menu_options") == ["dwelling_concept", "room_physics"]

    async def test_dwelling_concept_save_reopen_and_clear_without_reload(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry,
            options={
                CONF_MAX_REQUESTS_PER_SECOND: 3.0,
                CONF_SHOW_SIDEBAR_DASHBOARD: False,
            },
        )
        _attach_coordinator(hass, entry)

        submenu = await _async_open_option(hass, entry, "building_physics")
        form = await _async_configure(
            hass, submenu["flow_id"], {"next_step_id": "dwelling_concept"}
        )
        assert form.get("type") == FlowResultType.FORM
        assert form.get("step_id") == "dwelling_concept"
        initial_fields = cast(
            list[dict[str, Any]],
            probatio.to_field_list(_flow_schema(form), custom_serializer=cv.custom_serializer),
        )
        initial_by_name: dict[str, dict[str, Any]] = {
            field["name"]: field for field in initial_fields
        }
        assert initial_by_name["planner_overrides"]["type"] == "expandable"
        assert initial_by_name["planner_overrides"]["expanded"] is False
        assert initial_by_name["planner_overrides"]["required"] is True

        with (
            patch.object(hass.config_entries, "async_schedule_reload") as mock_schedule_reload,
            patch.object(hass.config_entries, "async_reload", new=AsyncMock()) as mock_reload,
        ):
            saved = await _async_configure(
                hass,
                form["flow_id"],
                {
                    CONF_LIVING_AREA_M2: 120.5,
                    CONF_DIN_INSULATION_LEVEL: "low",
                    "planner_overrides": {
                        CONF_PLANNER_MOISTURE_PROTECTION: 40,
                        CONF_PLANNER_NOMINAL: 130,
                    },
                },
            )

        assert saved.get("type") == FlowResultType.CREATE_ENTRY
        expected = {
            CONF_MAX_REQUESTS_PER_SECOND: 3.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
            CONF_LIVING_AREA_M2: 120.5,
            CONF_DIN_INSULATION_LEVEL: "low",
            CONF_PLANNER_MOISTURE_PROTECTION: 40.0,
            CONF_PLANNER_NOMINAL: 130.0,
        }
        assert _flow_data(saved) == expected
        assert dict(entry.options) == expected
        mock_schedule_reload.assert_not_called()
        mock_reload.assert_not_awaited()

        # Reopening carries suggested values and allows clearing numeric fields cleanly.
        submenu_2 = await _async_open_option(hass, entry, "building_physics")
        reopened = await _async_configure(
            hass, submenu_2["flow_id"], {"next_step_id": "dwelling_concept"}
        )
        serialized = cast(
            list[dict[str, Any]],
            probatio.to_field_list(_flow_schema(reopened), custom_serializer=cv.custom_serializer),
        )
        by_name: dict[str, dict[str, Any]] = {field["name"]: field for field in serialized}
        assert by_name[CONF_LIVING_AREA_M2]["description"] == {"suggested_value": 120.5}
        assert by_name[CONF_DIN_INSULATION_LEVEL]["default"] == "low"
        planner_section = by_name["planner_overrides"]
        assert planner_section["type"] == "expandable"
        assert planner_section["expanded"] is True
        assert planner_section["required"] is True
        planner_fields = cast(list[dict[str, Any]], planner_section["schema"])
        planner_by_name: dict[str, dict[str, Any]] = {
            field["name"]: field for field in planner_fields
        }
        assert planner_by_name[CONF_PLANNER_MOISTURE_PROTECTION]["description"] == {
            "suggested_value": 40.0
        }
        assert planner_by_name[CONF_PLANNER_NOMINAL]["description"] == {"suggested_value": 130.0}
        assert "description" not in planner_by_name[CONF_PLANNER_REDUCED]

        cleared = await _async_configure(
            hass,
            reopened["flow_id"],
            {
                CONF_DIN_INSULATION_LEVEL: DEFAULT_DIN_INSULATION_LEVEL,
                "planner_overrides": {},
            },
        )
        assert cleared.get("type") == FlowResultType.CREATE_ENTRY
        assert dict(entry.options) == {
            CONF_MAX_REQUESTS_PER_SECOND: 3.0,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
            CONF_DIN_INSULATION_LEVEL: DEFAULT_DIN_INSULATION_LEVEL,
        }

        # Reopening after clearing planner overrides collapses the section again.
        submenu_3 = await _async_open_option(hass, entry, "building_physics")
        reopened_after_clear = await _async_configure(
            hass, submenu_3["flow_id"], {"next_step_id": "dwelling_concept"}
        )
        cleared_fields = cast(
            list[dict[str, Any]],
            probatio.to_field_list(
                _flow_schema(reopened_after_clear), custom_serializer=cv.custom_serializer
            ),
        )
        cleared_by_name: dict[str, dict[str, Any]] = {
            field["name"]: field for field in cleared_fields
        }
        assert cleared_by_name["planner_overrides"]["expanded"] is False

    async def test_dwelling_concept_validates_planner_order_and_recovers(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        submenu = await _async_open_option(hass, entry, "building_physics")
        form = await _async_configure(
            hass, submenu["flow_id"], {"next_step_id": "dwelling_concept"}
        )

        invalid = await _async_configure(
            hass,
            form["flow_id"],
            {
                CONF_LIVING_AREA_M2: 100.0,
                CONF_DIN_INSULATION_LEVEL: "high",
                "planner_overrides": {
                    CONF_PLANNER_MOISTURE_PROTECTION: 80,
                    CONF_PLANNER_REDUCED: 60,
                    CONF_PLANNER_NOMINAL: 110,
                    CONF_PLANNER_INTENSIVE: 140,
                },
            },
        )
        assert invalid.get("type") == FlowResultType.FORM
        assert invalid.get("step_id") == "dwelling_concept"
        assert invalid.get("errors") == {"base": "invalid_planner_order"}
        invalid_fields = cast(
            list[dict[str, Any]],
            probatio.to_field_list(_flow_schema(invalid), custom_serializer=cv.custom_serializer),
        )
        invalid_by_name = {field["name"]: field for field in invalid_fields}
        assert invalid_by_name["planner_overrides"]["expanded"] is True

        # Partial planner override exceeding formula-derived RL (74.2 m³/h for 100 m²) is rejected.
        mixed_invalid = await _async_configure(
            hass,
            invalid["flow_id"],
            {
                CONF_LIVING_AREA_M2: 100.0,
                CONF_DIN_INSULATION_LEVEL: "high",
                "planner_overrides": {
                    CONF_PLANNER_MOISTURE_PROTECTION: 90,
                },
            },
        )
        assert mixed_invalid.get("type") == FlowResultType.FORM
        assert mixed_invalid.get("step_id") == "dwelling_concept"
        assert mixed_invalid.get("errors") == {"base": "invalid_planner_order"}
        mixed_fields = cast(
            list[dict[str, Any]],
            probatio.to_field_list(
                _flow_schema(mixed_invalid), custom_serializer=cv.custom_serializer
            ),
        )
        mixed_by_name = {field["name"]: field for field in mixed_fields}
        assert mixed_by_name["planner_overrides"]["expanded"] is True

        fixed = await _async_configure(
            hass,
            mixed_invalid["flow_id"],
            {
                CONF_LIVING_AREA_M2: 100.0,
                CONF_DIN_INSULATION_LEVEL: "high",
                "planner_overrides": {
                    CONF_PLANNER_MOISTURE_PROTECTION: 40,
                    CONF_PLANNER_REDUCED: 70,
                    CONF_PLANNER_NOMINAL: 110,
                    CONF_PLANNER_INTENSIVE: 140,
                },
            },
        )
        assert fixed.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.options[CONF_PLANNER_MOISTURE_PROTECTION] == 40.0
        assert entry.options[CONF_PLANNER_REDUCED] == 70.0
        assert entry.options[CONF_PLANNER_NOMINAL] == 110.0
        assert entry.options[CONF_PLANNER_INTENSIVE] == 140.0

    async def test_room_physics_fields_save_clear_and_preserve_options(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        # Existing unit_1 at slave 2 is ii_plain; add a humidity-capable unit at slave 4.
        hass.config_entries.async_add_subentry(
            entry,
            unit_subentry(
                {
                    "key": "bath",
                    "name": "Bathroom",
                    "slave": 4,
                    "profile": "ii_f",
                }
            ),
        )
        registry = dr.async_get(hass)
        device = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Unit 1",
        )
        registry.async_update_device(device.id, name_by_user="Hallway")
        hass.config_entries.async_update_entry(
            entry,
            options={CONF_LIVING_AREA_M2: 95.0},
        )

        submenu = await _async_open_option(hass, entry, "building_physics")
        form = await _async_configure(hass, submenu["flow_id"], {"next_step_id": "room_physics"})
        assert form.get("type") == FlowResultType.FORM
        assert form.get("step_id") == "room_physics"
        assert _flow_placeholders(form) == {
            "slave_2_name": "Hallway",
            "slave_4_name": "Bathroom",
        }
        room_fields = cast(
            list[dict[str, Any]],
            probatio.to_field_list(_flow_schema(form), custom_serializer=cv.custom_serializer),
        )
        field_names = [field["name"] for field in room_fields]
        # External outdoor sensor appears first; rooms follow default alphabetical order
        # (Bathroom before Hallway) as expandable sections; humidity profile gets volume + surface,
        # plain gets volume only.
        assert field_names == [
            CONF_OUTDOOR_TEMPERATURE_ENTITY,
            "room_slave_4",
            "room_slave_2",
        ]
        section_fields = {
            field["name"]: [child["name"] for child in field["schema"]]
            for field in room_fields
            if field.get("type") == "expandable"
        }
        assert section_fields == {
            "room_slave_4": ["room_volume", "surface_temperature_entity"],
            "room_slave_2": ["room_volume"],
        }

        saved = await _async_configure(
            hass,
            form["flow_id"],
            {
                CONF_OUTDOOR_TEMPERATURE_ENTITY: "sensor.weather_outdoor_temp",
                "room_slave_2": {"room_volume": 32.5},
                "room_slave_4": {
                    "room_volume": 18.0,
                    "surface_temperature_entity": "sensor.bath_wall_temperature",
                },
            },
        )
        assert saved.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.options[CONF_LIVING_AREA_M2] == 95.0
        assert entry.options[CONF_OUTDOOR_TEMPERATURE_ENTITY] == "sensor.weather_outdoor_temp"
        assert entry.options[CONF_ROOM_VOLUMES] == {"unit_1": 32.5, "bath": 18.0}
        assert entry.options[CONF_SURFACE_TEMPERATURE_ENTITIES] == {
            "bath": "sensor.bath_wall_temperature"
        }

        # Changing request rate preserves all building-physics options.
        _attach_coordinator(hass, entry, update_request_rate=MagicMock())
        rate_result = await _async_submit_request_rate(hass, entry, rate=6.0)
        assert rate_result.get("type") == FlowResultType.CREATE_ENTRY
        assert entry.options[CONF_LIVING_AREA_M2] == 95.0
        assert entry.options[CONF_OUTDOOR_TEMPERATURE_ENTITY] == "sensor.weather_outdoor_temp"
        assert entry.options[CONF_ROOM_VOLUMES] == {"unit_1": 32.5, "bath": 18.0}
        assert entry.options[CONF_SURFACE_TEMPERATURE_ENTITIES] == {
            "bath": "sensor.bath_wall_temperature"
        }

        # Reopen room_physics and clear all values -> removes empty dicts/keys from options.
        submenu_2 = await _async_open_option(hass, entry, "building_physics")
        reopened = await _async_configure(
            hass, submenu_2["flow_id"], {"next_step_id": "room_physics"}
        )
        cleared = await _async_configure(
            hass,
            reopened["flow_id"],
            {"room_slave_2": {}, "room_slave_4": {}},
        )
        assert cleared.get("type") == FlowResultType.CREATE_ENTRY
        assert CONF_OUTDOOR_TEMPERATURE_ENTITY not in entry.options
        assert CONF_ROOM_VOLUMES not in entry.options
        assert CONF_SURFACE_TEMPERATURE_ENTITIES not in entry.options
        assert entry.options[CONF_LIVING_AREA_M2] == 95.0

    async def test_room_physics_uses_ha_areas_and_disambiguates_duplicate_names(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        # Scenario 1: All units named identically ("Lüftung") in distinct HA areas -> show area names.
        hass.config_entries.async_add_subentry(
            entry,
            unit_subentry({"key": "unit_2", "name": "Lüftung", "slave": 3, "profile": "ii_plain"}),
        )
        hass.config_entries.async_add_subentry(
            entry,
            unit_subentry({"key": "unit_3", "name": "Lüftung", "slave": 4, "profile": "ii_f"}),
        )
        area_reg = ar.async_get(hass)
        living = area_reg.async_create("Wohnzimmer")
        bath = area_reg.async_create("Badezimmer")
        dev_reg = dr.async_get(hass)
        dev_2 = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="M-WRG-II",
        )
        dev_3 = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_2")},
            name="M-WRG-II",
        )
        dev_4 = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_3")},
            name="M-WRG-II",
        )
        dev_reg.async_update_device(dev_2.id, name_by_user="Lüftung", area_id=living.id)
        dev_reg.async_update_device(dev_3.id, name_by_user="Lüftung", area_id=bath.id)
        dev_reg.async_update_device(dev_4.id, name_by_user="Lüftung", area_id=None)

        submenu = await _async_open_option(hass, entry, "building_physics")
        form = await _async_configure(hass, submenu["flow_id"], {"next_step_id": "room_physics"})
        assert _flow_placeholders(form) == {
            "slave_2_name": "Wohnzimmer",
            "slave_3_name": "Badezimmer",
            "slave_4_name": "Lüftung",
        }

        # Scenario 2: Duplicate names in the same area AND unassigned duplicates -> append (#slave).
        dev_reg.async_update_device(dev_3.id, area_id=living.id)
        submenu_2 = await _async_open_option(hass, entry, "building_physics")
        form_2 = await _async_configure(
            hass, submenu_2["flow_id"], {"next_step_id": "room_physics"}
        )
        assert _flow_placeholders(form_2) == {
            "slave_2_name": "Wohnzimmer · Lüftung (#2)",
            "slave_3_name": "Wohnzimmer · Lüftung (#3)",
            "slave_4_name": "Lüftung",
        }

        # Also verify device_names_by_slave resolves area-only & area+custom names cleanly.
        from custom_components.meltem_ventilation.flow_helpers import device_names_by_slave
        from custom_components.meltem_ventilation.units import unit_rooms

        rooms_map = unit_rooms(entry)
        dev_reg.async_update_device(dev_2.id, name_by_user=None, area_id=living.id)
        dev_reg.async_update_device(dev_3.id, name_by_user="Nord", area_id=living.id)
        dev_reg.async_update_device(dev_4.id, name_by_user="Lüftung", area_id=bath.id)
        assert device_names_by_slave(hass, entry.entry_id, rooms_map.values()) == {
            2: "Wohnzimmer",
            3: "Wohnzimmer · Nord",
            4: "Badezimmer · Lüftung",
        }
        # Shared generic name across distinct areas collapses cleanly to area names.
        dev_reg.async_update_device(dev_2.id, name_by_user="Lüftung", area_id=living.id)
        dev_reg.async_update_device(dev_3.id, name_by_user="Lüftung", area_id=None)
        assert device_names_by_slave(hass, entry.entry_id, rooms_map.values()) == {
            2: "Wohnzimmer",
            3: "Lüftung",
            4: "Badezimmer",
        }

    # ------------------------------------------------------------------
    # Maintenance settings: filter inspection reminders & seasonal hints
    # ------------------------------------------------------------------

    async def test_maintenance_settings_form_validation_and_live_save(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry,
            options={
                CONF_MAX_REQUESTS_PER_SECOND: 3.5,
                CONF_SHOW_SIDEBAR_DASHBOARD: False,
                CONF_LIVING_AREA_M2: 110.0,
            },
        )
        _attach_coordinator(hass, entry)

        form = await _async_open_option(hass, entry, "maintenance_settings")
        assert form.get("type") == FlowResultType.FORM
        assert form.get("step_id") == "maintenance_settings"
        assert _flow_schema(form)({}) == {
            CONF_FILTER_CHECK_MODE: DEFAULT_FILTER_CHECK_MODE,
            CONF_FILTER_CHECK_DAYS: DEFAULT_FILTER_CHECK_DAYS,
            CONF_FILTER_HEATING_SEASON_HINT: DEFAULT_FILTER_HEATING_SEASON_HINT,
        }
        assert _field_selector(form, CONF_FILTER_CHECK_MODE) == {
            "select": {
                "options": list(FILTER_CHECK_MODES),
                "translation_key": "filter_check_mode",
                "mode": "dropdown",
                "custom_value": False,
                "multiple": False,
                "sort": False,
            }
        }
        assert _field_selector(form, CONF_FILTER_CHECK_DAYS) == {
            "number": {
                "min": MIN_FILTER_CHECK_DAYS,
                "max": MAX_FILTER_CHECK_DAYS,
                "step": 1,
                "unit_of_measurement": "d",
                "mode": "box",
            }
        }
        assert _field_selector(form, CONF_FILTER_HEATING_SEASON_HINT) == {"boolean": {}}

        for invalid_days in (MIN_FILTER_CHECK_DAYS - 1, MAX_FILTER_CHECK_DAYS + 1):
            with pytest.raises(InvalidData):
                await _async_configure(
                    hass,
                    form["flow_id"],
                    {
                        CONF_FILTER_CHECK_MODE: "custom",
                        CONF_FILTER_CHECK_DAYS: invalid_days,
                        CONF_FILTER_HEATING_SEASON_HINT: True,
                    },
                )

        with (
            patch.object(hass.config_entries, "async_schedule_reload") as mock_schedule_reload,
            patch.object(hass.config_entries, "async_reload", new=AsyncMock()) as mock_reload,
        ):
            saved = await _async_configure(
                hass,
                form["flow_id"],
                {
                    CONF_FILTER_CHECK_MODE: "custom",
                    CONF_FILTER_CHECK_DAYS: 150.0,
                    CONF_FILTER_HEATING_SEASON_HINT: False,
                },
            )

        expected = {
            CONF_MAX_REQUESTS_PER_SECOND: 3.5,
            CONF_SHOW_SIDEBAR_DASHBOARD: False,
            CONF_LIVING_AREA_M2: 110.0,
            CONF_FILTER_CHECK_MODE: "custom",
            CONF_FILTER_CHECK_DAYS: 150,
            CONF_FILTER_HEATING_SEASON_HINT: False,
        }
        assert saved.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(saved) == expected
        assert dict(entry.options) == expected
        assert type(entry.options[CONF_FILTER_CHECK_DAYS]) is int
        mock_schedule_reload.assert_not_called()
        mock_reload.assert_not_awaited()

        reopened = await _async_open_option(hass, entry, "maintenance_settings")
        assert _flow_schema(reopened)({}) == {
            CONF_FILTER_CHECK_MODE: "custom",
            CONF_FILTER_CHECK_DAYS: 150,
            CONF_FILTER_HEATING_SEASON_HINT: False,
        }
