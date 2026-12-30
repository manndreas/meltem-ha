"""Snapshot tests of every entity, diagnostics download, and generated dashboard."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Awaitable, Callable, Sequence

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import STATE_UNAVAILABLE, Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant import common as pha_common
from pytest_homeassistant.common import MockConfigEntry, snapshot_platform
from syrupy.assertion import SnapshotAssertion

from custom_components.meltem_ventilation.const import (
    PRODUCT_ID_M_WRG_II,
    READ_GROUP_ENTITY_KEYS,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.diagnostics import (
    async_get_config_entry_diagnostics,
)
from custom_components.meltem_ventilation.environment import absolute_humidity
from custom_components.meltem_ventilation.frontend.dashboard import build_dashboard_config
from custom_components.meltem_ventilation.gateway_reads import EMPTY_OPTIONAL_READ_RESULT
from custom_components.meltem_ventilation.identifiers import (
    gateway_entity_unique_id,
    gateway_identifier,
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.models import (
    GatewayClockStatus,
    GatewayRfStatistics,
    RoomState,
)
from custom_components.meltem_ventilation.platforms import (
    ENTITY_PLATFORM_BY_KEY,
    GATEWAY_ENTITY_PLATFORM_BY_KEY,
    PLATFORMS,
)

from .common import patch_meltem_client, setup_meltem_entry, with_fresh_read_groups

_INIT = "custom_components.meltem_ventilation"
_NOW = "2026-11-02T12:00:00+00:00"
_PORT = "/dev/serial/by-id/usb-meltem"
_ROOM_KEY = "slave_2"
_APP_SETUP_CODE = "R000001"

type SetupEntry = Callable[[Sequence[Platform]], Awaitable[MockConfigEntry]]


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
        external_override_active=False,
        time_program_active=False,
        mode_status_raw=(3, 80, 0, 0, 0, 0, 0),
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
    return with_fresh_read_groups(state, *READ_GROUP_ENTITY_KEYS)


async def _drain_optional_reads(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Drain every currently due optional gateway or room read.

    One poll tick reads all due gateway values plus at most one due per-room
    optional read, so repeat until a sweep reports no remaining due reads.
    """

    max_sweeps = len(coordinator.optional_room_reads) + 2
    for _ in range(max_sweeps):
        result = await coordinator._async_read_optional_gateway_values_due()
        if result == EMPTY_OPTIONAL_READ_RESULT:
            return
    pytest.fail(f"Optional gateway reads did not settle within {max_sweeps} sweeps")


def _expected_unique_ids(entry_id: str, platform: Platform) -> set[str]:
    """Return every room and gateway unique ID declared for ``platform``."""

    room_ids = {
        room_entity_unique_id(entry_id, _ROOM_KEY, key)
        for key, entity_platform in ENTITY_PLATFORM_BY_KEY.items()
        if entity_platform is platform
    }
    gateway_ids = {
        gateway_entity_unique_id(entry_id, key)
        for key, entity_platform in GATEWAY_ENTITY_PLATFORM_BY_KEY.items()
        if entity_platform is platform
    }
    return room_ids | gateway_ids


@pytest.fixture(name="setup_entry")
async def setup_entry_fixture(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[SetupEntry]:
    """Set up one M-WRG-II (O/VOC-AUL) unit without a gateway, at a fixed time."""

    freezer.move_to(_NOW)
    patch_meltem_client(
        monkeypatch,
        resolve_port=True,
        async_read_gateway_uptime=1_296_000,
        async_read_gateway_utc_clock=1_793_620_800,
        async_read_gateway_clock_status=GatewayClockStatus(
            utc_timestamp=1_793_620_800,
            local_timestamp=1_793_620_800,
            uptime_seconds=1_296_000,
            dst_type=0,
            tz_offset_minutes=0,
        ),
        async_read_gateway_node_count=1,
        async_read_gateway_rf_statistics=GatewayRfStatistics(75, 147, 0.26, 0.04),
        discover_gateway_units=[2],
    )
    created_entries: list[tuple[MockConfigEntry, tuple[Platform, ...]]] = []

    async def _setup(platforms: Sequence[Platform]) -> MockConfigEntry:
        platform_tuple = tuple(platforms)
        monkeypatch.setattr(f"{_INIT}.PLATFORMS", platform_tuple)
        entry = await setup_meltem_entry(
            hass,
            [
                {
                    "key": _ROOM_KEY,
                    "name": "Unit 1",
                    "slave": 2,
                    "profile": "ii_fc_voc",
                    "preview": f"R-Code {_APP_SETUP_CODE} | ID {PRODUCT_ID_M_WRG_II} | VOC",
                    "product_id": PRODUCT_ID_M_WRG_II,
                    "app_setup_code": _APP_SETUP_CODE,
                }
            ],
            port=_PORT,
            title="Meltem Gateway M-WRG-GW",
            entry_id="01JMELTEMSNAPSHOTENTRY0000",
            unique_id=_PORT,
            subentry_ids={2: "01JMELTEMSNAPSHOTUNIT00000"},
        )
        created_entries.append((entry, platform_tuple))
        coordinator: MeltemDataUpdateCoordinator = entry.runtime_data.coordinator
        coordinator.async_set_updated_data({_ROOM_KEY: _full_state()})
        await _drain_optional_reads(coordinator)
        coordinator.async_update_listeners()
        await hass.async_block_till_done()
        return entry

    try:
        yield _setup
    finally:
        for entry, platform_tuple in reversed(created_entries):
            if (
                hass.config_entries.async_get_entry(entry.entry_id) is not None
                and entry.state is ConfigEntryState.LOADED
            ):
                monkeypatch.setattr(f"{_INIT}.PLATFORMS", platform_tuple)
                await hass.config_entries.async_unload(entry.entry_id)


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
    registered = er.async_entries_for_config_entry(entity_registry, entry.entry_id)
    assert {entity.unique_id for entity in registered} == _expected_unique_ids(
        entry.entry_id, platform
    )
    unavailable = [
        entity.entity_id
        for entity in registered
        if (state := hass.states.get(entity.entity_id)) is None or state.state == STATE_UNAVAILABLE
    ]
    assert not unavailable, f"Entities unexpectedly unavailable: {unavailable}"

    # Home Assistant 2027.1+ snapshot_platform rewrites disabled_by back to
    # INTEGRATION for entities recorded in _ENTITIES_DISABLED_BY_DEFAULT, while
    # snapshots are pinned against HA 2026.12.x where disabled_by stays None.
    # Remove this shim and regenerate snapshots once pyproject.toml bumps to 2027.1+.
    disabled_by_default = getattr(pha_common, "_ENTITIES_DISABLED_BY_DEFAULT", None)
    if isinstance(disabled_by_default, set):
        disabled_by_default.clear()

    await snapshot_platform(hass, entity_registry, snapshot, entry.entry_id)
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_diagnostics(
    hass: HomeAssistant, snapshot: SnapshotAssertion, setup_entry: SetupEntry
) -> None:
    entry = await setup_entry([Platform.SENSOR])

    diagnostics = await async_get_config_entry_diagnostics(hass, entry)
    serialized = json.dumps(diagnostics, default=str)
    assert _PORT not in serialized
    assert _APP_SETUP_CODE not in serialized
    assert diagnostics == snapshot
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_dashboard_config(
    hass: HomeAssistant, snapshot: SnapshotAssertion, setup_entry: SetupEntry
) -> None:
    entry = await setup_entry(PLATFORMS)

    dashboard = build_dashboard_config(hass, entry_id=entry.entry_id, language="en")
    serialized = json.dumps(dashboard, default=str)
    assert _PORT not in serialized
    assert _APP_SETUP_CODE not in serialized
    assert dashboard == snapshot
    assert await hass.config_entries.async_unload(entry.entry_id)


async def test_device_registry_refreshes_catalog_model_id(
    hass: HomeAssistant,
    device_registry: dr.DeviceRegistry,
    setup_entry: SetupEntry,
) -> None:
    entry = await setup_entry([Platform.SENSOR])
    gateway = device_registry.async_get_device_by_identifier(
        gateway_identifier(entry.entry_id), entry.entry_id
    )
    assert gateway is not None

    device = device_registry.async_get_device_by_identifier(
        room_identifier(_ROOM_KEY), entry.entry_id
    )
    assert device is not None
    assert device.via_device_id == gateway.id
    assert device.model == "M-WRG-II (O/VOC-AUL)"
    assert (device.model_id, device.hw_version, device.sw_version) == (
        "VMD-22RPS44",
        str(PRODUCT_ID_M_WRG_II),
        "2326",
    )

    assert await hass.config_entries.async_unload(entry.entry_id)
    (unit,) = entry.subentries.values()
    hass.config_entries.async_update_subentry(entry, unit, data={**unit.data, "product_id": 123456})
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()

    reloaded_device = device_registry.async_get_device_by_identifier(
        room_identifier(_ROOM_KEY), entry.entry_id
    )
    assert reloaded_device is not None
    assert reloaded_device.id == device.id
    assert reloaded_device.via_device_id == gateway.id
    assert reloaded_device.model == "M-WRG-II (O/VOC-AUL)"
    assert (reloaded_device.model_id, reloaded_device.hw_version, reloaded_device.sw_version) == (
        None,
        "123456",
        "2326",
    )
    assert await hass.config_entries.async_unload(entry.entry_id)
