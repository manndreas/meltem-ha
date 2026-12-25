"""Snapshot tests of every entity and of the diagnostics download."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from unittest.mock import patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.const import Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry, snapshot_platform
from syrupy.assertion import SnapshotAssertion

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.diagnostics import (
    async_get_config_entry_diagnostics,
)
from custom_components.meltem_ventilation.environment import absolute_humidity
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    RoomState,
)
from custom_components.meltem_ventilation.platforms import PLATFORMS

from .common import patch_meltem_client, setup_meltem_entry, with_fresh_read_groups

_INIT = "custom_components.meltem_ventilation"
_NOW = "2026-11-02T12:00:00+00:00"
_GROUPS = (
    "flow",
    "flow_control",
    "intensive",
    "status",
    "temperature",
    "air_quality",
    "filter",
    "hours",
    "fan_hours",
    "rf_last_seen",
    "rf_signal",
    "device_fault",
    "value_error",
    "control_settings",
)

type SetupEntry = Callable[[list[Platform]], Awaitable[MockConfigEntry]]


def _full_state() -> RoomState:
    """Return a unit that reported every value just now."""

    state = RoomState(
        exhaust_temperature=8.5,
        outdoor_air_temperature=4.0,
        extract_air_temperature=21.5,
        supply_air_temperature=19.0,
        humidity_extract_air=48,
        humidity_supply_air=41,
        absolute_humidity_extract_air=absolute_humidity(21.5, 48),
        absolute_humidity_supply_air=absolute_humidity(19.0, 41),
        co2_extract_air=780,
        co2_supply_air=850,
        voc_extract_air=420,
        voc_supply_air=120,
        extract_air_flow=40,
        supply_air_flow=42,
        error_status=False,
        filter_change_due=False,
        frost_protection_active=False,
        rf_comm_status=False,
        device_fault=False,
        value_error_status=False,
        operation_mode="manual",
        preset_mode=None,
        intensive_active=False,
        mode_status_raw=(3, 80, 0),
        target_level=40,
        days_until_filter_change=120,
        operating_hours=12_345,
        fan_motor_hours=11_000,
        rf_last_seen_age_seconds=12,
        rf_signal_strength=-43,
        software_version=2326,
        humidity_starting_point=60,
        humidity_min_level=10,
        humidity_max_level=60,
        co2_starting_point=800,
        co2_min_level=10,
        co2_max_level=60,
    )
    return with_fresh_read_groups(state, *_GROUPS)


@pytest.fixture(name="setup_entry")
def setup_entry_fixture(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory, monkeypatch: pytest.MonkeyPatch
) -> SetupEntry:
    """Set up one M-WRG-II (O/VOC-AUL) unit without a gateway, at a fixed time."""

    freezer.move_to(_NOW)
    patch_meltem_client(
        monkeypatch,
        resolve_port=True,
        async_read_gateway_uptime=1_296_000,
        async_read_gateway_utc_clock=1_793_620_800,
        async_read_gateway_node_count=1,
        async_read_gateway_rf_statistics=GatewayRfStatistics(75, 147, 0.26, 0.04),
        discover_gateway_units=[2],
    )

    async def _setup(platforms: list[Platform]) -> MockConfigEntry:
        with patch(f"{_INIT}.PLATFORMS", platforms):
            entry = await setup_meltem_entry(
                hass,
                [
                    {
                        "key": "slave_2",
                        "name": "Unit 1",
                        "slave": 2,
                        "profile": "ii_fc_voc",
                        "preview": "R-Code R000001 | ID 116852 | VOC",
                        "product_id": 116852,
                        "app_setup_code": "R000001",
                    }
                ],
                port="/dev/serial/by-id/usb-meltem",
                title="Meltem Gateway M-WRG-GW",
                entry_id="01JMELTEMSNAPSHOTENTRY0000",
                unique_id="/dev/serial/by-id/usb-meltem",
                subentry_ids={2: "01JMELTEMSNAPSHOTUNIT00000"},
            )
        coordinator = entry.runtime_data.coordinator
        coordinator.async_set_updated_data({"slave_2": _full_state()})
        # A poll tick would read the optional gateway values the enabled entities need.
        for _ in range(3):
            await coordinator._async_read_optional_gateway_values_due()
        coordinator.async_update_listeners()
        await hass.async_block_till_done()
        return entry

    return _setup


@pytest.mark.usefixtures("entity_registry_enabled_by_default")
@pytest.mark.parametrize("platform", PLATFORMS)
async def test_entities(
    hass: HomeAssistant,
    entity_registry: er.EntityRegistry,
    snapshot: SnapshotAssertion,
    setup_entry: SetupEntry,
    platform: Platform,
) -> None:
    entry = await setup_entry([platform])

    await snapshot_platform(hass, entity_registry, snapshot, entry.entry_id)
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_diagnostics(
    hass: HomeAssistant, snapshot: SnapshotAssertion, setup_entry: SetupEntry
) -> None:
    entry = await setup_entry([Platform.SENSOR])

    assert await async_get_config_entry_diagnostics(hass, entry) == snapshot
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_device_registry_refreshes_catalog_model_id(
    hass: HomeAssistant, setup_entry: SetupEntry
) -> None:
    entry = await setup_entry([Platform.SENSOR])
    registry = dr.async_get(hass)
    device = registry.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
    assert device is not None
    assert (device.model_id, device.hw_version, device.sw_version) == (
        "VMD-22RPS44",
        "116852",
        "2326",
    )

    assert await hass.config_entries.async_unload(entry.entry_id)
    (unit,) = entry.subentries.values()
    hass.config_entries.async_update_subentry(entry, unit, data={**unit.data, "product_id": 123456})
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    device = registry.async_get_device_by_identifier((DOMAIN, "slave_2"), entry.entry_id)
    assert device is not None
    assert (device.model_id, device.hw_version, device.sw_version) == (None, "123456", "2326")
    assert device.model == "M-WRG-II (O/VOC-AUL)"
    assert await hass.config_entries.async_unload(entry.entry_id)
