"""Tests for config flow and options flow via the HA flow engine."""

from __future__ import annotations

from collections.abc import AsyncIterator, Iterator, Mapping
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant import config_entries, data_entry_flow
from homeassistant.config_entries import (
    ConfigEntry,
    ConfigEntryState,
    ConfigFlowResult,
    ConfigSubentry,
    SubentryFlowResult,
)
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.field_visibility import is_field_visible
from homeassistant.helpers.service_info.usb import UsbServiceInfo
from modbus_connection.mock import MockModbusConnection
from probatio.schema import Schema
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_MODBUS_TCP_PORT,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DOMAIN,
)
from custom_components.meltem_ventilation.models import UnitProbeResult
from custom_components.meltem_ventilation.units import unit_subentry_data

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_PATCHES_BASE = "custom_components.meltem_ventilation.flow_helpers"
_PORT = "/dev/ttyACM0"
_STABLE_PORT = "/dev/serial/by-id/test"
_USB_DISCOVERY = UsbServiceInfo(
    device=_PORT,
    vid="10AC",
    pid="010A",
    serial_number="gw-1",
    manufacturer="Honeywell",
    description="Modbus",
)


def _flow_data(result: ConfigFlowResult) -> Mapping[str, Any]:
    data = result.get("data")
    assert data is not None
    return data


def _flow_entry(result: ConfigFlowResult) -> ConfigEntry:
    entry = result.get("result")
    assert entry is not None
    return entry


def _flow_schema(result: ConfigFlowResult | SubentryFlowResult) -> Schema:
    schema = result.get("data_schema")
    assert schema is not None
    return schema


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


def _units(entry: ConfigEntry) -> list[ConfigSubentry]:
    return sorted(entry.subentries.values(), key=lambda subentry: subentry.data["slave"])


def _flow_placeholders(result: ConfigFlowResult | SubentryFlowResult) -> Mapping[str, str]:
    placeholders = result.get("description_placeholders")
    assert placeholders is not None
    return placeholders


@pytest.fixture(autouse=True, name="gateway_link")
def gateway_link_fixture() -> Iterator[MockModbusConnection]:
    """Serve the flow's temporary units from memory instead of a serial port."""

    connection = MockModbusConnection()

    @asynccontextmanager
    async def _temporary_unit(hass: Any, params: Any, unit_id: int) -> AsyncIterator[Any]:
        yield connection.for_unit(unit_id)

    with patch(f"{_PATCHES_BASE}.async_get_temporary_unit", new=_temporary_unit):
        yield connection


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


async def _async_retry_user_flow(hass: HomeAssistant, flow_id: str) -> ConfigFlowResult:
    """Recover a failed user flow and finish creating its config entry."""

    with _patch_scan([2]), _patch_detect(), _patch_resolve():
        result = await hass.config_entries.flow.async_configure(flow_id, {CONF_PORT: _PORT})
    assert result.get("step_id") == "profiles"
    return await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})


async def _async_retry_usb_flow(hass: HomeAssistant, flow_id: str) -> ConfigFlowResult:
    """Recover a failed USB flow and finish creating its config entry."""

    with _patch_scan([2]), _patch_detect(), _patch_resolve():
        result = await hass.config_entries.flow.async_configure(flow_id, {CONF_PORT: _PORT})
    assert result.get("step_id") == "profiles"
    return await _async_submit_profiles(hass, result, {"slave_2": "ii_plain"})


def _attach_coordinator(
    hass: HomeAssistant, entry: MockConfigEntry, **methods: Any
) -> SimpleNamespace:
    """Mark ``entry`` loaded and give it a coordinator that offers only ``methods``."""

    entry.mock_state(hass, ConfigEntryState.LOADED)
    coordinator = SimpleNamespace(**methods)
    entry.runtime_data = SimpleNamespace(coordinator=coordinator)
    return coordinator


# ---------------------------------------------------------------------------
#  User config flow
# ---------------------------------------------------------------------------


@pytest.fixture(name="entry")
def entry_fixture(hass: HomeAssistant) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        data={CONF_PORT: _STABLE_PORT},
        options={},
        subentries_data=[
            unit_subentry_data(
                {
                    "key": "unit_1",
                    "name": "Unit 1",
                    "slave": 2,
                    "profile": "ii_plain",
                    "preview": "ID 2 | basic",
                }
            )
        ],
        version=2,
        source="user",
    )
    entry.add_to_hass(hass)
    return entry
