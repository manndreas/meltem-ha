"""Tests for the user, USB, and reconfigure config flows."""

from __future__ import annotations

from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant import config_entries, data_entry_flow
from homeassistant.config_entries import ConfigEntry, ConfigEntryState, ConfigFlowResult
from homeassistant.core import HomeAssistant
from homeassistant.data_entry_flow import FlowResultType
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.field_visibility import is_field_visible
from homeassistant.helpers.service_info.usb import UsbServiceInfo
from modbus_connection import IllegalDataAddressError, ModbusTimeoutError
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.config_flow import MeltemVentilationConfigFlow
from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MODBUS_TCP_PORT,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DEFAULT_GATEWAY_DEVICE_ID,
    DOMAIN,
    FIXED_TIMEOUT,
    REQUEST_GAP_SECONDS,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
)
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.options_flow import MeltemVentilationOptionsFlow
from custom_components.meltem_ventilation.subentry_flow import MeltemUnitSubentryFlow

from ._flow_helpers import (
    PATCHES_BASE as _PATCHES_BASE,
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
from .common import (
    TEST_PORT as _PORT,
)
from .common import (
    TEST_STABLE_PORT as _STABLE_PORT,
)
from .common import (
    unit_subentries as _units,
)

pytestmark = pytest.mark.usefixtures("gateway_link")

_USB_DISCOVERY = UsbServiceInfo(
    device=_PORT,
    vid="10AC",
    pid="010A",
    serial_number="gw-1",
    manufacturer="Honeywell",
    description="Modbus",
)


def _flow_entry(result: ConfigFlowResult) -> ConfigEntry:
    entry = result.get("result")
    assert entry is not None
    return entry


def _assert_connection_visibility(result: ConfigFlowResult) -> None:
    markers = {
        marker.schema: marker
        for marker in _flow_schema(result).schema
        if isinstance(marker, data_entry_flow.Required) and marker.visible is not None
    }
    assert set(markers) == {CONF_PORT, CONF_HOST, CONF_NETWORK_PORT, CONF_MODBUS_TCP_PORT}
    for connection_type, visible in (
        (CONNECTION_SERIAL, {CONF_PORT}),
        (CONNECTION_RTU_OVER_TCP, {CONF_HOST, CONF_NETWORK_PORT}),
        (CONNECTION_MODBUS_TCP, {CONF_HOST, CONF_MODBUS_TCP_PORT}),
    ):
        for name, marker in markers.items():
            assert marker.visible is not None
            assert is_field_visible(marker.visible, {CONF_CONNECTION_TYPE: connection_type}) == (
                name in visible
            )


@asynccontextmanager
async def _conflicting_unit(hass: Any, params: Any, unit_id: int) -> AsyncIterator[Any]:
    raise HomeAssistantError("already in use with different link settings")
    yield  # pragma: no cover


def _patch_validate_ok() -> Any:
    return patch(f"{_PATCHES_BASE}.read_gateway_node_count", new=AsyncMock(return_value=1))


def _patch_scan(slaves: list[int]) -> Any:
    return patch(
        f"{_PATCHES_BASE}.discover_gateway_nodes",
        new=AsyncMock(return_value=slaves),
    )


def _patch_scan_error(error: Exception) -> Any:
    return patch(
        f"{_PATCHES_BASE}.discover_gateway_nodes",
        new=AsyncMock(side_effect=error),
    )


def _patch_detect(
    profile: str = "plain",
    preview: str = "ID 2 | basic",
    *,
    product_id: int | None = None,
    app_setup_code: str | None = None,
) -> Any:
    return patch(
        f"{_PATCHES_BASE}.detect_slave_details",
        new=AsyncMock(return_value=UnitProbeResult(profile, preview, product_id, app_setup_code)),
    )


def _patch_resolve(port: str = _STABLE_PORT) -> Any:
    return patch(f"{_PATCHES_BASE}.resolve_preferred_port_path", return_value=port)


def _patch_resolve_unchanged() -> Any:
    return patch(f"{_PATCHES_BASE}.resolve_preferred_port_path", side_effect=lambda port: port)


async def _async_submit_port(hass: HomeAssistant, port: str = _PORT) -> ConfigFlowResult:
    """Start the user flow and submit the serial port."""

    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USER}
    )
    return await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_PORT: port})


async def _async_submit_usb_port(hass: HomeAssistant) -> ConfigFlowResult:
    """Start the USB discovery flow and confirm the discovered port."""

    result = await hass.config_entries.flow.async_init(
        DOMAIN, context={"source": config_entries.SOURCE_USB}, data=_USB_DISCOVERY
    )
    assert result.get("step_id") == "confirm_usb"
    return await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_PORT: _PORT})


async def _async_reconfigure(
    hass: HomeAssistant, entry: MockConfigEntry, port: str
) -> ConfigFlowResult:
    """Start the reconfigure flow and submit ``port``."""

    result = await entry.start_reconfigure_flow(hass)
    assert result.get("step_id") == "reconfigure"
    return await hass.config_entries.flow.async_configure(result["flow_id"], {CONF_PORT: port})


async def _async_submit_profiles(
    hass: HomeAssistant, result: ConfigFlowResult, profiles: dict[str, str]
) -> ConfigFlowResult:
    return await hass.config_entries.flow.async_configure(result["flow_id"], profiles)


async def _async_retry_flow(hass: HomeAssistant, flow_id: str) -> ConfigFlowResult:
    """Recover a failed user/USB flow and finish creating its config entry."""

    with _patch_scan([2]), _patch_detect(), _patch_resolve():
        result = await hass.config_entries.flow.async_configure(flow_id, {CONF_PORT: _PORT})
    assert result.get("step_id") == "profiles"
    return await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})


class TestConfigFlowUser:
    async def test_network_setup_scans_with_raw_rtu_parameters(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        params_seen = []

        @asynccontextmanager
        async def record_unit(hass: Any, params: Any, unit_id: int) -> AsyncIterator[Any]:
            params_seen.append(params)
            yield gateway_link.for_unit(unit_id)

        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        _assert_connection_visibility(result)
        with (
            _patch_scan([2]),
            _patch_detect(),
            patch(f"{_PATCHES_BASE}.async_get_temporary_unit", new=record_unit),
        ):
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "Bridge.Local.",
                    CONF_PORT: 123,
                },
            )
        assert result.get("step_id") == "profiles"
        assert all(params.device == "socket://bridge.local.:5020" for params in params_seen)
        assert all(params.framer == "rtu" for params in params_seen)
        assert params_seen
        result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})
        entry = _flow_entry(result)
        assert entry.unique_id == "rtu-over-tcp://bridge.local.:5020"
        assert entry.data == {
            CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
            CONF_HOST: "bridge.local.",
            CONF_NETWORK_PORT: 5020,
        }

    async def test_modbus_tcp_setup_scans_with_mbap_parameters(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        params_seen = []

        @asynccontextmanager
        async def record_unit(hass: Any, params: Any, unit_id: int) -> AsyncIterator[Any]:
            params_seen.append(params)
            yield gateway_link.for_unit(unit_id)

        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        _assert_connection_visibility(result)
        with (
            _patch_scan([2]),
            _patch_detect(),
            patch(f"{_PATCHES_BASE}.async_get_temporary_unit", new=record_unit),
        ):
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "Bridge.Local.",
                },
            )
        assert result.get("step_id") == "profiles"
        assert params_seen
        assert all(params.host == "bridge.local." for params in params_seen)
        assert all(params.port == 502 for params in params_seen)
        assert all(params.framer == "socket" for params in params_seen)
        result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})
        entry = _flow_entry(result)
        assert entry.unique_id == "modbus-tcp://bridge.local.:502"
        assert entry.data == {
            CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
            CONF_HOST: "bridge.local.",
            CONF_NETWORK_PORT: 502,
        }

    async def test_invalid_network_host_is_preserved_for_correction(
        self, hass: HomeAssistant
    ) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"],
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bad host",
                CONF_NETWORK_PORT: 5020,
            },
        )
        assert result.get("errors") == {CONF_HOST: "invalid_host"}
        assert _flow_schema(result)({})[CONF_HOST] == "bad host"
        _assert_connection_visibility(result)

    async def test_missing_network_host_shows_error(self, hass: HomeAssistant) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP}
        )
        assert result.get("errors") == {CONF_HOST: "invalid_host"}

    async def test_blank_serial_port_shows_error_and_rtu_port_defaults(
        self, hass: HomeAssistant
    ) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"],
            {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: "   "},
        )
        assert result.get("errors") == {CONF_PORT: "invalid_serial_port"}

        flow = MeltemVentilationConfigFlow()
        flow.hass = hass
        connection = await flow._async_connection(
            {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: "bridge.local"}
        )
        assert connection.unique_id == "rtu-over-tcp://bridge.local:5020"

    async def test_network_connect_timeout_is_not_reported_as_no_devices(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        with patch.object(
            gateway_link, "_connect_client", new=AsyncMock(side_effect=ModbusTimeoutError("open"))
        ):
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: "bridge.local"},
            )
        assert result.get("errors") == {"base": "cannot_connect"}

    async def test_connected_gateway_timeout_reports_cannot_connect_not_no_devices(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        gateway_link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).fail_requests(
            ModbusTimeoutError("silent gateway")
        )
        with _patch_resolve():
            result = await _async_submit_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {"base": "cannot_connect"}

    async def test_serial_setup_ignores_hidden_network_fields(self, hass: HomeAssistant) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        with _patch_scan([2]), _patch_detect(), _patch_resolve():
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_SERIAL,
                    CONF_PORT: _PORT,
                    CONF_HOST: 123,
                    CONF_NETWORK_PORT: -1,
                    CONF_MODBUS_TCP_PORT: -1,
                },
            )
        assert result.get("step_id") == "profiles"
        result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})
        assert _flow_entry(result).data == {CONF_PORT: _STABLE_PORT}

    async def test_user_step_shows_form(self, hass: HomeAssistant) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "user"

    async def test_user_step_preselects_first_detected_serial_port(
        self, hass: HomeAssistant
    ) -> None:
        with patch(
            "custom_components.meltem_ventilation.config_flow.async_serial_port_options",
            new=AsyncMock(return_value=["/dev/serial/by-id/usb-meltem", "/dev/ttyUSB0"]),
        ):
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USER}
            )
        assert result.get("type") == FlowResultType.FORM
        schema = result.get("data_schema")
        assert schema is not None
        assert schema({})[CONF_PORT] == "/dev/serial/by-id/usb-meltem"

    async def test_user_flow_aborts_when_gateway_is_already_configured(
        self, hass: HomeAssistant
    ) -> None:
        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        MockConfigEntry(
            domain=DOMAIN,
            title="Existing Meltem gateway",
            unique_id=_STABLE_PORT,
            data={CONF_PORT: _STABLE_PORT},
            version=2,
        ).add_to_hass(hass)

        with _patch_resolve():
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: _PORT}
            )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

    async def test_flow_exposes_options_and_unit_subentry_handlers(
        self, entry: MockConfigEntry
    ) -> None:
        assert isinstance(
            MeltemVentilationConfigFlow.async_get_options_flow(entry),
            MeltemVentilationOptionsFlow,
        )
        assert MeltemVentilationConfigFlow.async_get_supported_subentry_types(entry) == {
            SUBENTRY_TYPE_UNIT: MeltemUnitSubentryFlow
        }

    async def test_user_flow_aborts_on_symlink_collision_with_existing_serial_entry(
        self, hass: HomeAssistant, tmp_path: Path
    ) -> None:
        device = tmp_path / "ttyACM0"
        device.write_text("", encoding="utf-8")
        symlink = tmp_path / "meltem-gw"
        symlink.symlink_to(device)

        result = await hass.config_entries.flow.async_init(
            DOMAIN, context={"source": config_entries.SOURCE_USER}
        )
        MockConfigEntry(
            domain=DOMAIN,
            unique_id=str(symlink),
            data={CONF_PORT: str(symlink)},
            version=2,
        ).add_to_hass(hass)

        with _patch_resolve_unchanged():
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: str(device)}
            )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

    async def test_user_flow_allows_configuring_ignored_entry(self, hass: HomeAssistant) -> None:
        MockConfigEntry(
            domain=DOMAIN,
            unique_id=_STABLE_PORT,
            data={},
            source=config_entries.SOURCE_IGNORE,
            version=2,
        ).add_to_hass(hass)

        with _patch_scan([2]), _patch_detect(), _patch_resolve():
            result = await _async_submit_port(hass)
            assert result.get("step_id") == "profiles"
            result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == _STABLE_PORT

    async def test_profiles_step_aborts_if_gateway_was_configured_while_selecting_profiles(
        self, hass: HomeAssistant
    ) -> None:
        with _patch_scan([2]), _patch_detect(), _patch_resolve():
            result = await _async_submit_port(hass)
        assert result.get("step_id") == "profiles"

        MockConfigEntry(
            domain=DOMAIN,
            unique_id=_STABLE_PORT,
            data={CONF_PORT: _STABLE_PORT},
            version=2,
        ).add_to_hass(hass)

        result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})
        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

    @pytest.mark.parametrize(
        ("error", "expected"),
        [
            (MeltemConnectionError("fail"), "cannot_connect"),
            (ValueError("invalid port"), "unknown"),
        ],
    )
    async def test_scan_errors_are_shown_on_the_form(
        self, hass: HomeAssistant, error: Exception, expected: str
    ) -> None:
        with _patch_scan_error(error), _patch_resolve():
            result = await _async_submit_port(hass, "/dev/ttyUSB7")

        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {"base": expected}
        # The form offers the entered port again, not the default.
        assert _flow_schema(result)({})[CONF_PORT] == "/dev/ttyUSB7"
        result = await _async_retry_flow(hass, result["flow_id"])
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == _STABLE_PORT

    async def test_user_step_no_devices_found_shows_error(self, hass: HomeAssistant) -> None:
        with _patch_scan([]), _patch_resolve():
            result = await _async_submit_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {"base": "no_devices_found"}
        result = await _async_retry_flow(hass, result["flow_id"])
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == _STABLE_PORT

    async def test_user_step_success_proceeds_to_profiles(self, hass: HomeAssistant) -> None:
        with _patch_scan([2]), _patch_detect(), _patch_resolve():
            result = await _async_submit_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"

    async def test_user_step_reads_the_gateway_and_probes_each_unit(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        gateway = gateway_link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding.update({43901: 2, 43902: [2, 3]})
        co2_unit = gateway_link.for_unit(2)
        # Product ID 116852 as a little-endian uint32, then humidity and CO2.
        co2_unit.holding.update(
            {
                40002: [116852 & 0xFFFF, 116852 >> 16],
                41006: 45,
                41007: 800,
                41008: 32767,
                41011: 50,
                41012: 32767,
            }
        )
        co2_unit.fail_read(41013, IllegalDataAddressError())
        gateway_link.for_unit(3).fail_requests(ModbusTimeoutError("silent"))

        with _patch_resolve():
            result = await _async_submit_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        assert list(_flow_schema(result).schema.keys()) == ["slave_2", "slave_3"]
        details = _flow_placeholders(result)
        assert details["slave_2_details"] == ": M-WRG-II"
        assert details["slave_3_details"] == ""
        for unit in (gateway, co2_unit):
            assert unit.required_timeout == FIXED_TIMEOUT
            assert unit.message_spacing == REQUEST_GAP_SECONDS
        # The silent unit is given up after its first unanswered probe.
        assert len(gateway_link.for_unit(3).read_events) == 1

    async def test_catalog_series_preselects_older_family_and_shows_detected_sensors(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        gateway_link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).holding.update({43901: 1, 43902: [2]})
        unit = gateway_link.for_unit(2)
        unit.holding.update({40002: [116819 & 0xFFFF, 116819 >> 16]})
        for register in (41006, 41007, 41008, 41011, 41012, 41013):
            unit.fail_read(register, IllegalDataAddressError())

        with _patch_resolve():
            result = await _async_submit_port(hass)
            assert _flow_schema(result)({}) == {"slave_2": "s_plain"}
            assert _flow_placeholders(result)["slave_2_details"] == ": M-WRG"
            assert _flow_placeholders(result)["slave_2_sensors"] == "–"
            result = await _async_submit_profiles(hass, result, {"slave_2": "s_plain"})

        assert _units(_flow_entry(result))[0].data["profile"] == "s_plain"

    async def test_user_step_scans_and_probes_on_one_link(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        gateway_link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).holding.update({43901: 2, 43902: [2, 3]})
        holds: list[str] = []

        @asynccontextmanager
        async def _recording_unit(hass: Any, params: Any, unit_id: int) -> AsyncIterator[Any]:
            holds.append(f"take {unit_id}")
            try:
                yield gateway_link.for_unit(unit_id)
            finally:
                holds.append(f"release {unit_id}")

        with (
            patch(f"{_PATCHES_BASE}.async_get_temporary_unit", new=_recording_unit),
            _patch_resolve(),
        ):
            await _async_submit_port(hass)

        # Releasing the last hold would close the port in between.
        assert holds[:3] == ["take 1", "take 2", "take 3"]
        assert sorted(holds[3:]) == ["release 1", "release 2", "release 3"]

    async def test_user_step_port_held_with_other_settings_shows_port_in_use(
        self, hass: HomeAssistant
    ) -> None:
        with (
            patch(f"{_PATCHES_BASE}.async_get_temporary_unit", new=_conflicting_unit),
            _patch_resolve(),
        ):
            result = await _async_submit_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {"base": "port_in_use"}
        result = await _async_retry_flow(hass, result["flow_id"])
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == _STABLE_PORT


class TestConfigFlowProfiles:
    async def test_profiles_step_without_discovered_units_returns_to_user_form(
        self, hass: HomeAssistant
    ) -> None:
        flow = MeltemVentilationConfigFlow()
        flow.hass = hass
        flow.handler = DOMAIN
        flow.flow_id = "profiles-without-discovered-units"
        flow.context = {"source": config_entries.SOURCE_USER}

        result = await flow.async_step_profiles()

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "user"

    async def test_profiles_step_creates_entry(self, hass: HomeAssistant) -> None:
        with (
            _patch_scan([2]),
            _patch_detect(
                "fc",
                "R-Code R000001 | ID 116852 | CO2",
                product_id=116852,
                app_setup_code="R000001",
            ),
            _patch_resolve(),
        ):
            result = await _async_submit_port(hass)
            result = await _async_submit_profiles(hass, result, {"slave_2": "ii_fc"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert result.get("title") == "Meltem Gateway M-WRG-GW"
        assert _flow_data(result) == {CONF_PORT: _STABLE_PORT}
        entry = _flow_entry(result)
        (unit,) = _units(entry)
        assert unit.subentry_type == SUBENTRY_TYPE_UNIT
        assert (unit.title, unit.unique_id) == ("Meltem M-WRG-II (R000001)", "2")
        assert dict(unit.data) == {
            "key": "slave_2",
            "slave": 2,
            "profile": "ii_fc",
            "name_is_device_name": True,
            "preview": "R-Code R000001 | ID 116852 | CO2",
            "product_id": 116852,
            "app_setup_code": "R000001",
        }
        assert (entry.version, entry.minor_version) == (2, 2)
        assert entry.options == {}
        assert entry.unique_id == _STABLE_PORT

    @pytest.mark.parametrize("action", ["correct", "confirm"])
    async def test_setup_warns_before_saving_a_different_family(
        self, hass: HomeAssistant, action: str
    ) -> None:
        with (
            _patch_scan([2]),
            _patch_detect("f", "unused", product_id=116852, app_setup_code="R000001"),
            _patch_resolve(),
        ):
            result = await _async_submit_port(hass)
            assert _flow_placeholders(result)["slave_2_details"] == ": M-WRG-II (R000001)"
            result = await _async_submit_profiles(hass, result, {"slave_2": "s_f"})

        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_placeholders(result)["mismatches"] == "- **2**: M-WRG-II → M-WRG-S (-F)"
        assert _flow_schema(result)({}) == {"action": "correct"}
        assert not hass.config_entries.async_entries(DOMAIN)
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {"action": action}
        )
        if action == "correct":
            assert result.get("step_id") == "profiles"
            assert _flow_schema(result)({}) == {"slave_2": "s_f"}
            result = await _async_submit_profiles(hass, result, {"slave_2": "ii_f"})
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(_flow_entry(result))[0].data["profile"] == (
            "ii_f" if action == "correct" else "s_f"
        )
        assert _units(_flow_entry(result))[0].title == (
            "Meltem M-WRG-II (R000001)" if action == "correct" else "Meltem M-WRG-S (R000001)"
        )

    async def test_setup_warns_when_default_conflicts_with_older_family(
        self, hass: HomeAssistant
    ) -> None:
        with _patch_scan([2]), _patch_detect(product_id=116819), _patch_resolve():
            result = await _async_submit_port(hass)
            result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})
        assert result.get("step_id") == "confirm_profile_mismatch"
        assert _flow_placeholders(result)["mismatches"] == "- **2**: M-WRG → M-WRG-II"
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {"action": "confirm"}
        )
        assert _units(_flow_entry(result))[0].data["profile"] == "ii_plain"

    async def test_profiles_step_multiple_units(self, hass: HomeAssistant) -> None:
        with _patch_scan([2, 3]), _patch_detect(), _patch_resolve():
            result = await _async_submit_port(hass)
            result = await _async_submit_profiles(
                hass, result, {"slave_2": "ii_plain", "slave_3": "ii_f"}
            )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        units = _units(_flow_entry(result))
        assert [unit.data["profile"] for unit in units] == ["ii_plain", "ii_f"]
        assert [unit.title for unit in units] == ["Meltem M-WRG-II", "Meltem M-WRG-II (2)"]

    async def test_profiles_step_uses_stable_field_keys_regardless_of_language(
        self, hass: HomeAssistant
    ) -> None:
        hass.config.language = "de"

        with _patch_scan([2]), _patch_detect("fc", "ID 2 | CO2"), _patch_resolve():
            result = await _async_submit_port(hass)
            result = await _async_submit_profiles(hass, result, {"slave_2": "ii_fc"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _units(_flow_entry(result))[0].data["profile"] == "ii_fc"

    async def test_usb_flow_shows_unit_previews_in_the_description(
        self, hass: HomeAssistant
    ) -> None:
        with (
            _patch_scan([2]),
            _patch_detect(
                "fc",
                "R-Code R000001 | ID 116852 | CO2",
                product_id=116852,
                app_setup_code="R000001",
            ),
            _patch_resolve(),
        ):
            result = await _async_submit_usb_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "profiles"
        assert list(_flow_schema(result).schema.keys()) == ["slave_2"]
        assert _flow_placeholders(result)["slave_2_details"] == ": M-WRG-II (R000001)"

    async def test_usb_flow_returns_to_confirm_usb_on_scan_error(self, hass: HomeAssistant) -> None:
        with _patch_scan_error(MeltemConnectionError("fail")):
            result = await _async_submit_usb_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_usb"
        assert result.get("errors") == {"base": "cannot_connect"}
        result = await _async_retry_flow(hass, result["flow_id"])
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == _STABLE_PORT

    async def test_usb_flow_recovers_after_no_units_are_found(self, hass: HomeAssistant) -> None:
        with _patch_scan([]):
            result = await _async_submit_usb_port(hass)

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_usb"
        assert result.get("errors") == {"base": "no_devices_found"}
        result = await _async_retry_flow(hass, result["flow_id"])
        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == _STABLE_PORT


class TestConfigFlowEndToEnd:
    async def test_full_flow_user_to_entry(self, hass: HomeAssistant) -> None:
        """Walk through the entire user flow: user step → profiles → entry creation."""
        with (
            _patch_scan([2, 3]),
            _patch_detect("fc_voc", "ID 2 | VOC"),
            _patch_resolve("/dev/serial/by-id/stable"),
        ):
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USER}
            )
            assert result.get("step_id") == "user"

            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: _PORT}
            )
            assert result.get("step_id") == "profiles"

            result = await _async_submit_profiles(
                hass, result, {"slave_2": "ii_fc_voc", "slave_3": "ii_fc"}
            )

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_data(result) == {CONF_PORT: "/dev/serial/by-id/stable"}
        units = _units(_flow_entry(result))
        assert [unit.data["profile"] for unit in units] == ["ii_fc_voc", "ii_fc"]


class TestReconfigureFlow:
    async def test_switch_transport_preserves_entry_and_subentries(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        entry_id = entry.entry_id
        subentry_ids = set(entry.subentries)
        registry = er.async_get(hass)
        entity = registry.async_get_or_create(
            "fan",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", "supply_level"),
            config_entry=entry,
            config_subentry_id=next(iter(subentry_ids)),
        )
        with (
            _patch_validate_ok(),
            _patch_resolve_unchanged(),
            patch.object(hass.config_entries, "async_schedule_reload"),
        ):
            result = await entry.start_reconfigure_flow(hass)
            _assert_connection_visibility(result)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "Bridge.Local.",
                    CONF_NETWORK_PORT: 5020,
                },
            )
            assert result.get("reason") == "reconfigure_successful"
            assert entry.unique_id == "rtu-over-tcp://bridge.local.:5020"
            assert entry.data == {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bridge.local.",
                CONF_NETWORK_PORT: 5020,
            }
            assert entry.entry_id == entry_id
            assert set(entry.subentries) == subentry_ids
            assert registry.async_get(entity.entity_id) == entity
            result = await entry.start_reconfigure_flow(hass)
            _assert_connection_visibility(result)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "Bridge.Local.",
                    CONF_MODBUS_TCP_PORT: 1502,
                },
            )
            assert result.get("reason") == "reconfigure_successful"
            assert entry.unique_id == "modbus-tcp://bridge.local.:1502"
            assert entry.data == {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bridge.local.",
                CONF_NETWORK_PORT: 1502,
            }
            assert entry.entry_id == entry_id
            assert set(entry.subentries) == subentry_ids
            assert registry.async_get(entity.entity_id) == entity
            result = await entry.start_reconfigure_flow(hass)
            _assert_connection_visibility(result)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_SERIAL,
                    CONF_PORT: "/dev/ttyACM1",
                    CONF_NETWORK_PORT: -1,
                },
            )
        assert result.get("reason") == "reconfigure_successful"
        assert entry.data == {CONF_PORT: "/dev/ttyACM1"}
        assert entry.unique_id == "/dev/ttyACM1"
        assert entry.entry_id == entry_id
        assert set(entry.subentries) == subentry_ids
        assert registry.async_get(entity.entity_id) == entity

    async def test_failed_network_reconfigure_does_not_change_entry(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        original_data = dict(entry.data)
        with patch(
            f"{_PATCHES_BASE}.read_gateway_node_count",
            new=AsyncMock(side_effect=MeltemConnectionError("bridge offline")),
        ):
            result = await entry.start_reconfigure_flow(hass)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "bridge.local",
                    CONF_NETWORK_PORT: 15020,
                },
            )
        assert result.get("errors") == {"base": "cannot_connect"}
        assert dict(entry.data) == original_data
        _assert_connection_visibility(result)
        defaults = _flow_schema(result)({})
        assert defaults[CONF_CONNECTION_TYPE] == CONNECTION_RTU_OVER_TCP
        assert defaults[CONF_PORT] == _STABLE_PORT
        assert defaults[CONF_HOST] == "bridge.local"
        assert defaults[CONF_NETWORK_PORT] == 15020

    async def test_switch_to_duplicate_network_endpoint_aborts(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        MockConfigEntry(
            domain=DOMAIN,
            unique_id="rtu-over-tcp://bridge.local:5020",
            data={
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bridge.local",
                CONF_NETWORK_PORT: 5020,
            },
        ).add_to_hass(hass)
        result = await entry.start_reconfigure_flow(hass)
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"],
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "BRIDGE.LOCAL",
                CONF_NETWORK_PORT: 5020,
            },
        )
        assert result.get("reason") == "already_configured"
        assert entry.data[CONF_PORT] == _STABLE_PORT

    async def test_reconfigure_of_a_loaded_entry_leaves_the_reload_to_its_listener(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        listener = AsyncMock()
        entry.add_update_listener(listener)
        with (
            _patch_validate_ok(),
            _patch_resolve_unchanged(),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
        ):
            result = await _async_reconfigure(hass, entry, "/dev/ttyACM1")
            await hass.async_block_till_done()

        assert result.get("reason") == "reconfigure_successful"
        assert entry.data[CONF_PORT] == "/dev/ttyACM1"
        mock_reload.assert_not_called()
        listener.assert_awaited_once_with(hass, entry)

    async def test_reconfigure_updates_the_port_and_reloads(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        with (
            _patch_validate_ok() as validate_connection,
            patch(
                f"{_PATCHES_BASE}.resolve_preferred_port_path",
                side_effect=lambda port: (
                    "/dev/serial/by-id/new-port" if port == "/dev/ttyACM1" else port
                ),
            ),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
        ):
            result = await _async_reconfigure(hass, entry, "/dev/ttyACM1")

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert result.get("translation_domain") is None
        assert entry.data[CONF_PORT] == "/dev/serial/by-id/new-port"
        assert entry.unique_id == "/dev/serial/by-id/new-port"
        validate_connection.assert_awaited_once()
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_reconfigure_reports_a_port_held_with_other_settings(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        with (
            patch(f"{_PATCHES_BASE}.async_get_temporary_unit", new=_conflicting_unit),
            _patch_resolve_unchanged(),
        ):
            result = await _async_reconfigure(hass, entry, "/dev/ttyACM1")

        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {"base": "port_in_use"}
        assert entry.data[CONF_PORT] == _STABLE_PORT
        with (
            _patch_validate_ok(),
            _patch_resolve_unchanged(),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
        ):
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: "/dev/ttyACM1"}
            )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert entry.data[CONF_PORT] == "/dev/ttyACM1"
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_reconfigure_connection_error_can_recover(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        with (
            patch(
                f"{_PATCHES_BASE}.read_gateway_node_count",
                new=AsyncMock(side_effect=MeltemConnectionError("gateway offline")),
            ),
            _patch_resolve_unchanged(),
        ):
            result = await _async_reconfigure(hass, entry, "/dev/ttyACM1")

        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {"base": "cannot_connect"}
        with (
            _patch_validate_ok(),
            _patch_resolve_unchanged(),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
        ):
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: "/dev/ttyACM1"}
            )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert entry.data[CONF_PORT] == "/dev/ttyACM1"
        mock_reload.assert_called_once_with(entry.entry_id)

    async def test_reconfigure_ignores_an_equivalent_port_path(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        """A raw path that resolves to the stored by-id path is no change."""
        hass.config_entries.async_update_entry(entry, unique_id=_STABLE_PORT)
        with (
            _patch_validate_ok() as validate_connection,
            _patch_resolve(),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
        ):
            result = await _async_reconfigure(hass, entry, _PORT)

        assert result.get("type") == FlowResultType.ABORT
        validate_connection.assert_not_called()
        mock_reload.assert_not_called()
        assert entry.data[CONF_PORT] == _STABLE_PORT

    async def test_reconfigure_invalid_connection_shows_error(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        result = await entry.start_reconfigure_flow(hass)
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"],
            {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: "socket://bridge:5020"},
        )
        assert result.get("type") == FlowResultType.FORM
        assert result.get("errors") == {CONF_PORT: "invalid_serial_port"}
        assert _flow_schema(result)({})[CONF_PORT] == "socket://bridge:5020"

    async def test_reconfigure_loaded_network_entry_validates_through_coordinator(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry,
            unique_id="rtu-over-tcp://bridge.local:5020",
            data={
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bridge.local",
                CONF_NETWORK_PORT: 5020,
            },
        )
        entry.mock_state(hass, ConfigEntryState.LOADED)
        validated = False

        async def _validate_replacement(validate: Callable[[], Awaitable[Any]]) -> None:
            nonlocal validated
            validated = True
            await validate()

        coordinator = _attach_coordinator(
            hass,
            entry,
            async_validate_replacement=AsyncMock(side_effect=_validate_replacement),
        )
        listener = AsyncMock()
        entry.add_update_listener(listener)

        with _patch_validate_ok():
            result = await entry.start_reconfigure_flow(hass)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "bridge.local",
                    CONF_MODBUS_TCP_PORT: 502,
                },
            )
            await hass.async_block_till_done()

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert result.get("translation_domain") is None
        assert validated
        coordinator.async_validate_replacement.assert_awaited_once()
        assert entry.unique_id == "modbus-tcp://bridge.local:502"
        listener.assert_awaited_once_with(hass, entry)

    async def test_reconfigure_aborts_for_unkeyed_and_unresolved_sibling_entries(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        # A corrupt sibling entry must be skipped safely while checking others.
        MockConfigEntry(
            domain=DOMAIN,
            unique_id=None,
            data={CONF_CONNECTION_TYPE: "corrupt"},
            version=2,
        ).add_to_hass(hass)
        MockConfigEntry(
            domain=DOMAIN,
            unique_id=None,
            data={
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bridge.local",
                CONF_NETWORK_PORT: 5020,
            },
            version=2,
        ).add_to_hass(hass)
        MockConfigEntry(
            domain=DOMAIN,
            unique_id="/dev/ttyACM1",
            data={CONF_PORT: "/dev/ttyACM1"},
            version=2,
        ).add_to_hass(hass)
        MockConfigEntry(
            domain=DOMAIN,
            unique_id="/dev/ttyACM2",
            data={CONF_PORT: "/dev/ttyACM2"},
            version=2,
        ).add_to_hass(hass)

        result = await entry.start_reconfigure_flow(hass)
        result = await hass.config_entries.flow.async_configure(
            result["flow_id"],
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "BRIDGE.LOCAL",
                CONF_NETWORK_PORT: 5020,
            },
        )
        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

        with patch(
            f"{_PATCHES_BASE}.resolve_preferred_port_path",
            side_effect=lambda port: (
                "/dev/serial/by-id/ttyACM1" if port == "/dev/ttyACM1" else port
            ),
        ):
            result = await _async_reconfigure(hass, entry, "/dev/serial/by-id/ttyACM1")
        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

        with (
            _patch_validate_ok(),
            _patch_resolve_unchanged(),
            patch.object(hass.config_entries, "async_schedule_reload"),
        ):
            result = await _async_reconfigure(hass, entry, "/dev/ttyACM3")
        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert entry.data[CONF_PORT] == "/dev/ttyACM3"

    async def test_reconfigure_recovers_corrupt_entry_data(self, hass: HomeAssistant) -> None:
        corrupt_entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            data={CONF_CONNECTION_TYPE: "invalid_transport"},
            version=2,
            source="user",
        )
        corrupt_entry.add_to_hass(hass)

        with (
            patch(
                "custom_components.meltem_ventilation.config_flow.async_serial_port_options",
                new=AsyncMock(return_value=["/dev/serial/by-id/detected"]),
            ),
            _patch_validate_ok(),
            _patch_resolve_unchanged(),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
        ):
            result = await corrupt_entry.start_reconfigure_flow(hass)
            assert result.get("type") == FlowResultType.FORM
            assert result.get("step_id") == "reconfigure"
            assert _flow_schema(result)({})[CONF_PORT] == "/dev/serial/by-id/detected"
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_SERIAL,
                    CONF_PORT: "/dev/serial/by-id/detected",
                },
            )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert corrupt_entry.data == {CONF_PORT: "/dev/serial/by-id/detected"}
        assert corrupt_entry.unique_id == "/dev/serial/by-id/detected"
        mock_reload.assert_called_once_with(corrupt_entry.entry_id)

    async def test_reconfigure_loaded_serial_entry_validates_same_device_symlink_through_coordinator(
        self, hass: HomeAssistant, entry: MockConfigEntry, tmp_path: Path
    ) -> None:
        device = tmp_path / "ttyACM0"
        device.write_text("", encoding="utf-8")
        symlink = tmp_path / "meltem-gw"
        symlink.symlink_to(device)
        hass.config_entries.async_update_entry(
            entry,
            unique_id=str(device),
            data={CONF_PORT: str(device)},
        )
        validated = False

        async def _validate_replacement(validate: Callable[[], Awaitable[Any]]) -> None:
            nonlocal validated
            validated = True
            await validate()

        coordinator = _attach_coordinator(
            hass,
            entry,
            async_validate_replacement=AsyncMock(side_effect=_validate_replacement),
        )
        listener = AsyncMock()
        entry.add_update_listener(listener)

        with _patch_validate_ok(), _patch_resolve_unchanged():
            result = await _async_reconfigure(hass, entry, str(symlink))
            await hass.async_block_till_done()

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "reconfigure_successful"
        assert validated
        coordinator.async_validate_replacement.assert_awaited_once()
        assert entry.data == {CONF_PORT: str(symlink)}
        assert entry.unique_id == str(symlink)
        listener.assert_awaited_once_with(hass, entry)

    async def test_reconfigure_loaded_serial_entry_to_other_endpoint_validates_directly(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        coordinator = _attach_coordinator(
            hass,
            entry,
            async_validate_replacement=AsyncMock(),
        )
        listener = AsyncMock()
        entry.add_update_listener(listener)

        with _patch_validate_ok(), _patch_resolve_unchanged():
            result = await _async_reconfigure(hass, entry, "/dev/ttyACM1")
            await hass.async_block_till_done()

        assert result.get("reason") == "reconfigure_successful"
        coordinator.async_validate_replacement.assert_not_called()

        with _patch_validate_ok():
            result = await entry.start_reconfigure_flow(hass)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"],
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "bridge.local",
                    CONF_NETWORK_PORT: 5020,
                },
            )
            await hass.async_block_till_done()

        assert result.get("reason") == "reconfigure_successful"
        coordinator.async_validate_replacement.assert_not_called()


class TestUsbPortEdit:
    @pytest.mark.parametrize("bad_port", ["", "   ", "socket://bridge.local:5020"])
    async def test_confirm_usb_rejects_invalid_serial_path_and_preserves_input(
        self, hass: HomeAssistant, bad_port: str
    ) -> None:
        with _patch_resolve():
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USB}, data=_USB_DISCOVERY
            )
        assert result.get("step_id") == "confirm_usb"

        result = await hass.config_entries.flow.async_configure(
            result["flow_id"], {CONF_PORT: bad_port}
        )

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_usb"
        assert result.get("errors") == {CONF_PORT: "invalid_serial_port"}
        assert _flow_schema(result)({})[CONF_PORT] == bad_port
        result = await _async_retry_flow(hass, result["flow_id"])
        assert result.get("type") == FlowResultType.CREATE_ENTRY

    async def test_confirm_usb_aborts_when_edited_to_already_configured_port(
        self, hass: HomeAssistant
    ) -> None:
        with patch(
            f"{_PATCHES_BASE}.resolve_preferred_port_path",
            side_effect=lambda port: f"/dev/serial/by-id/{port.rsplit('/', 1)[-1]}",
        ):
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USB}, data=_USB_DISCOVERY
            )
            assert result.get("step_id") == "confirm_usb"
            MockConfigEntry(
                domain=DOMAIN,
                unique_id="/dev/serial/by-id/ttyACM1",
                data={CONF_PORT: "/dev/serial/by-id/ttyACM1"},
                version=2,
            ).add_to_hass(hass)
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: "/dev/ttyACM1"}
            )

        assert result.get("type") == FlowResultType.ABORT
        assert result.get("reason") == "already_configured"

    async def test_editing_the_discovered_port_updates_the_unique_id(
        self, hass: HomeAssistant
    ) -> None:
        with (
            _patch_scan([2]),
            _patch_detect(),
            patch(
                f"{_PATCHES_BASE}.resolve_preferred_port_path",
                side_effect=lambda port: f"/dev/serial/by-id/{port.rsplit('/', 1)[-1]}",
            ),
        ):
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USB}, data=_USB_DISCOVERY
            )
            result = await hass.config_entries.flow.async_configure(
                result["flow_id"], {CONF_PORT: "/dev/ttyACM1"}
            )
            result = await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})

        assert result.get("type") == FlowResultType.CREATE_ENTRY
        assert _flow_entry(result).unique_id == "/dev/serial/by-id/ttyACM1"
        assert _flow_data(result)[CONF_PORT] == "/dev/serial/by-id/ttyACM1"

    async def test_usb_discovery_uses_language_neutral_fallbacks_when_metadata_missing(
        self, hass: HomeAssistant
    ) -> None:
        sparse_discovery = UsbServiceInfo(
            device="/dev/ttyACM0",
            pid="010A",
            vid="10AC",
            serial_number=None,
            description=None,
            manufacturer=None,
        )
        with _patch_resolve():
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USB}, data=sparse_discovery
            )

        assert result.get("type") == FlowResultType.FORM
        assert result.get("step_id") == "confirm_usb"
        assert _flow_placeholders(result) == {
            "port": "/dev/serial/by-id/test",
            "manufacturer": "–",
            "description": "–",
        }

    async def test_usb_discovery_strips_whitespace_device_and_metadata(
        self, hass: HomeAssistant
    ) -> None:
        padded_discovery = UsbServiceInfo(
            device=f" {_PORT} ",
            pid="010A",
            vid="10AC",
            serial_number=None,
            description="  Modbus  ",
            manufacturer="   ",
        )
        seen_ports: list[str] = []

        def _record_resolve(port: str) -> str:
            seen_ports.append(port)
            return _STABLE_PORT

        with patch(f"{_PATCHES_BASE}.resolve_preferred_port_path", side_effect=_record_resolve):
            result = await hass.config_entries.flow.async_init(
                DOMAIN, context={"source": config_entries.SOURCE_USB}, data=padded_discovery
            )

        assert seen_ports == [_PORT]
        assert result.get("step_id") == "confirm_usb"
        assert _flow_placeholders(result) == {
            "port": _STABLE_PORT,
            "manufacturer": "–",
            "description": "Modbus",
        }

    async def test_usb_discovery_updates_port_without_duplicate_reload_for_loaded_entry(
        self, hass: HomeAssistant, entry: MockConfigEntry
    ) -> None:
        hass.config_entries.async_update_entry(
            entry,
            unique_id=_STABLE_PORT,
            data={CONF_PORT: _PORT},
        )
        entry.mock_state(hass, ConfigEntryState.LOADED)
        listener = AsyncMock()
        entry.add_update_listener(listener)

        flow = MeltemVentilationConfigFlow()
        flow.hass = hass
        flow.handler = DOMAIN
        flow.flow_id = "usb-loaded-update"
        flow.context = {"source": config_entries.SOURCE_USB}

        with (
            _patch_resolve(),
            patch.object(hass.config_entries, "async_schedule_reload") as mock_reload,
            pytest.raises(data_entry_flow.AbortFlow) as exc_info,
        ):
            await flow.async_step_usb(_USB_DISCOVERY)
        await hass.async_block_till_done()

        assert exc_info.value.reason == "already_configured"
        assert entry.data[CONF_PORT] == _STABLE_PORT
        mock_reload.assert_not_called()
        listener.assert_awaited_once_with(hass, entry)

    async def test_usb_discovery_does_not_mutate_ignored_entry_and_aborts(
        self, hass: HomeAssistant
    ) -> None:
        ignored = MockConfigEntry(
            domain=DOMAIN,
            unique_id=_STABLE_PORT,
            data={},
            source=config_entries.SOURCE_IGNORE,
            version=2,
        )
        ignored.add_to_hass(hass)

        flow = MeltemVentilationConfigFlow()
        flow.hass = hass
        flow.handler = DOMAIN
        flow.flow_id = "usb-ignored"
        flow.context = {"source": config_entries.SOURCE_USB}

        with _patch_resolve(), pytest.raises(data_entry_flow.AbortFlow) as exc_info:
            await flow.async_step_usb(_USB_DISCOVERY)

        assert exc_info.value.reason == "already_configured"
        assert dict(ignored.data) == {}

    async def test_usb_discovery_aborts_when_existing_entry_has_unresolved_serial_path(
        self, hass: HomeAssistant
    ) -> None:
        MockConfigEntry(
            domain=DOMAIN,
            unique_id=_PORT,
            data={CONF_PORT: _PORT},
            version=2,
        ).add_to_hass(hass)

        flow = MeltemVentilationConfigFlow()
        flow.hass = hass
        flow.handler = DOMAIN
        flow.flow_id = "usb-unresolved-existing"
        flow.context = {"source": config_entries.SOURCE_USB}

        with _patch_resolve(), pytest.raises(data_entry_flow.AbortFlow) as exc_info:
            await flow.async_step_usb(_USB_DISCOVERY)

        assert exc_info.value.reason == "already_configured"
