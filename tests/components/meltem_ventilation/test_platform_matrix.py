"""Verify which entities each unit profile produces and that they follow updates.

This suite exercises every platform's ``async_setup_entry`` end-to-end against
Home Assistant's registries so a missing entry in ``ENTITY_DOMAIN_BY_KEY``, a
wrong ``ENTITY_PROFILES`` filter, or a registry cleanup mismatch cannot slip
through. Expectations follow the manufacturer sensor matrix documented in
docs/dev/reference/models.md.
"""

from __future__ import annotations

import time
from collections.abc import AsyncIterator, Mapping
from datetime import UTC, datetime, timedelta
from types import MappingProxyType
from typing import Final, Protocol, cast
from unittest.mock import AsyncMock, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import STATE_UNAVAILABLE, EntityCategory, Platform
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import async_fire_time_changed

from custom_components.meltem_ventilation.const import (
    AIRFLOW_STALE_AFTER_SECONDS,
    DOMAIN,
    GATEWAY_SILENT_AFTER_SECONDS,
    MODEL_PROFILES,
    READ_GROUP_ENTITY_KEYS,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WRITE_HEALTH_RETENTION_SECONDS,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator import (
    ROOM_UNAVAILABLE_AFTER_FAILURES,
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.device_settings import device_settings_for_profile
from custom_components.meltem_ventilation.identifiers import (
    entry_entity_unique_id_prefix,
    gateway_entity_unique_id,
    gateway_identifier,
    room_entity_unique_id,
    room_entity_unique_id_prefix,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    MeltemRuntimeData,
    RoomState,
)
from custom_components.meltem_ventilation.platforms import (
    GATEWAY_ENTITY_PLATFORM_BY_KEY,
    PLATFORMS,
)

from .common import patch_meltem_client, setup_meltem_entry, with_fresh_read_groups


class SetupProfile(Protocol):
    """Callable fixture signature for setting up a single-profile config entry."""

    async def __call__(self, profile: str, room_count: int = 1, *, legacy: bool = False) -> str: ...


_BASE_SENSORS: Final[frozenset[str]] = frozenset(
    {
        "exhaust_temperature",
        "extract_air_flow",
        "supply_air_flow",
        "days_until_filter_change",
        "last_filter_change",
        "operating_hours",
        "fan_motor_hours",
        "rf_last_seen_age_seconds",
        "rf_signal_strength",
        "app_setup_code",
        "modbus_slave_id",
        "airflow_balance",
        "air_change_rate",
        "last_successful_update",
    }
)
# The -F variant adds all remaining temperatures together with humidity.
_HUMIDITY_SENSORS: Final[frozenset[str]] = frozenset(
    {
        "outdoor_air_temperature",
        "extract_air_temperature",
        "supply_air_temperature",
        "humidity_extract_air",
        "humidity_supply_air",
        "absolute_humidity_extract_air",
        "absolute_humidity_supply_air",
        "dew_point_extract_air",
        "mold_risk",
        "heat_recovery_efficiency",
        "heat_recovery_power",
        "heat_recovery_energy",
        "heat_loss_power",
        "heat_loss_energy",
    }
)
_CO2_SENSORS: Final[frozenset[str]] = frozenset({"co2_extract_air"})
# Supply-air CO2 comes from the VOC profile's register block, see const.ENTITY_PROFILES.
_VOC_SENSORS: Final[frozenset[str]] = frozenset(
    {"co2_supply_air", "voc_extract_air", "voc_supply_air"}
)

_BASE_BINARY_SENSORS: Final[frozenset[str]] = frozenset(
    {
        "error_status",
        "frost_protection_active",
        "filter_change_due",
        "filter_check_recommended",
        "rf_comm_status",
        "device_fault",
        "value_error_status",
        "data_health",
        "connectivity",
    }
)
_HUMIDITY_BINARY_SENSORS: Final[frozenset[str]] = frozenset({"dehumidification_possible"})

_BASE_NUMBERS: Final[frozenset[str]] = frozenset(
    {
        "external_input_level",
        "external_input_on_delay",
        "external_input_run_on",
    }
)
_HUMIDITY_NUMBERS: Final[frozenset[str]] = frozenset(
    {
        "humidity_starting_point",
        "humidity_min_level",
        "humidity_max_level",
    }
)
_CO2_NUMBERS: Final[frozenset[str]] = frozenset(
    {"co2_starting_point", "co2_min_level", "co2_max_level"}
)

_PROFILE_CAPABILITIES: Final[Mapping[str, frozenset[str]]] = MappingProxyType(
    {
        "s_plain": frozenset(),
        "s_f": frozenset({"humidity"}),
        "s_fc": frozenset({"humidity", "co2"}),
        "ii_plain": frozenset(),
        "ii_f": frozenset({"humidity"}),
        "ii_fc": frozenset({"humidity", "co2"}),
        "ii_fc_voc": frozenset({"humidity", "co2", "voc"}),
    }
)


def _expected(profile: str) -> dict[Platform, set[str]]:
    capabilities = _PROFILE_CAPABILITIES[profile]
    device_specs = device_settings_for_profile(profile)

    sensors = set(_BASE_SENSORS)
    binary_sensors = set(_BASE_BINARY_SENSORS)
    numbers = set(_BASE_NUMBERS) | {spec.key for spec in device_specs if spec.domain == "number"}
    switches = {"intensive", "link_airflow", "time_program"} | {
        spec.key for spec in device_specs if spec.domain == "switch"
    }
    if "humidity" in capabilities:
        sensors |= _HUMIDITY_SENSORS
        binary_sensors |= _HUMIDITY_BINARY_SENSORS
        numbers |= _HUMIDITY_NUMBERS
    if "co2" in capabilities:
        sensors |= _CO2_SENSORS
        numbers |= _CO2_NUMBERS
    if "voc" in capabilities:
        sensors |= _VOC_SENSORS

    return {
        Platform.SENSOR: sensors,
        Platform.BINARY_SENSOR: binary_sensors,
        Platform.BUTTON: set(),
        Platform.NUMBER: numbers,
        Platform.SELECT: {"operation_mode", "preset_mode"},
        Platform.FAN: {"supply_level", "extract_level"},
        Platform.SWITCH: switches,
    }


def _entry(hass: HomeAssistant, entry_id: str) -> MeltemIntegrationConfigEntry:
    entry = hass.config_entries.async_get_entry(entry_id)
    assert entry is not None
    assert isinstance(entry.runtime_data, MeltemRuntimeData)
    return cast(MeltemIntegrationConfigEntry, entry)


def _coordinator(hass: HomeAssistant, entry_id: str) -> MeltemDataUpdateCoordinator:
    return _entry(hass, entry_id).runtime_data.coordinator


def _as_async_mock(value: object) -> AsyncMock:
    assert isinstance(value, AsyncMock)
    return value


def _entries(hass: HomeAssistant, entry_id: str) -> list[er.RegistryEntry]:
    return er.async_entries_for_config_entry(er.async_get(hass), entry_id)


def _entity_id(hass: HomeAssistant, platform: Platform, unique_id: str) -> str:
    entity_id = er.async_get(hass).async_get_entity_id(platform, DOMAIN, unique_id)
    assert entity_id is not None
    return entity_id


def _unit_entity_keys(hass: HomeAssistant, entry_id: str) -> dict[Platform, set[str]]:
    """Return the entity keys of unit_1, grouped by platform."""
    prefix = room_entity_unique_id_prefix(entry_id, "unit_1")
    created: dict[Platform, set[str]] = {platform: set() for platform in PLATFORMS}
    for entity in _entries(hass, entry_id):
        if entity.config_subentry_id is not None:
            assert entity.unique_id.startswith(prefix), entity.unique_id
            created[Platform(entity.domain)].add(entity.unique_id.removeprefix(prefix))
    return created


async def _advance_time(
    hass: HomeAssistant, freezer: FrozenDateTimeFactory, when: datetime
) -> None:
    """Move frozen time to ``when``, trigger scheduled HA timers, and settle."""
    freezer.move_to(when)
    async_fire_time_changed(hass, when)
    await hass.async_block_till_done()


def _stop_polling(coordinator: MeltemDataUpdateCoordinator) -> None:
    """Pause scheduled Modbus polls while keeping entity diagnostic timers active."""

    coordinator._polling_stopped = True
    coordinator._async_cancel_poll_timer()


@pytest.fixture(name="setup_profile")
async def setup_profile_fixture(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[SetupProfile]:
    """Set up an entry whose units all use one profile, without a gateway."""
    patch_meltem_client(monkeypatch)
    created_entry_ids: list[str] = []

    async def _setup(profile: str, room_count: int = 1, *, legacy: bool = False) -> str:
        rooms = [
            {
                "key": f"unit_{room_number}",
                "name": f"Unit {room_number}",
                "slave": room_number + 1,
                "profile": profile,
                "preview": "ID 1 | basic",
            }
            for room_number in range(1, room_count + 1)
        ]
        entry = await setup_meltem_entry(hass, rooms, legacy=legacy)
        entry_id = str(entry.entry_id)
        created_entry_ids.append(entry_id)
        return entry_id

    try:
        yield _setup
    finally:
        for entry_id in reversed(created_entry_ids):
            entry = hass.config_entries.async_get_entry(entry_id)
            if entry is not None and entry.state is ConfigEntryState.LOADED:
                await hass.config_entries.async_unload(entry_id)


async def _enable_and_reload(
    hass: HomeAssistant,
    entry_id: str,
    platform: Platform,
    unique_id: str,
) -> tuple[str, er.RegistryEntry]:
    """Enable an integration-disabled entity, reload the entry, and return ``(entity_id, entry)``."""
    registry = er.async_get(hass)
    entity_id = _entity_id(hass, platform, unique_id)
    registered = registry.async_get(entity_id)
    assert registered is not None
    assert registered.disabled_by is er.RegistryEntryDisabler.INTEGRATION
    registry.async_update_entity(entity_id, disabled_by=None)
    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    return entity_id, registered


def test_profile_capabilities_cover_all_model_profiles() -> None:
    assert set(_PROFILE_CAPABILITIES) == set(MODEL_PROFILES)


@pytest.mark.parametrize("profile", MODEL_PROFILES)
async def test_profile_creates_the_expected_entities(
    hass: HomeAssistant, setup_profile: SetupProfile, profile: str
) -> None:
    entry_id = await setup_profile(profile)

    assert _unit_entity_keys(hass, entry_id) == _expected(profile)


@pytest.mark.parametrize("profile", MODEL_PROFILES)
async def test_unit_entities_keep_their_registry_entries_across_reloads(
    hass: HomeAssistant, setup_profile: SetupProfile, profile: str
) -> None:
    """The registry cleanup and the platforms must agree on every entity of a unit.

    Otherwise setup would delete and recreate entities on every start, and the
    user's entity settings would be lost each time.
    """
    entry_id = await setup_profile(profile)
    before = {entity.unique_id: entity.id for entity in _entries(hass, entry_id)}

    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()

    assert {entity.unique_id: entity.id for entity in _entries(hass, entry_id)} == before
    _entity_id(
        hass, Platform.BINARY_SENSOR, room_entity_unique_id(entry_id, "unit_1", "data_health")
    )


@pytest.mark.parametrize("profile", MODEL_PROFILES)
def test_profile_has_only_supported_read_health_groups(profile: str) -> None:
    supported_entities = set(supported_entity_keys_for_profile(profile))
    actual_groups = {
        group_key
        for group_key, entity_keys in READ_GROUP_ENTITY_KEYS.items()
        if supported_entities & entity_keys
    }
    expected_groups = {
        "flow",
        "flow_control",
        "intensive",
        "status",
        "temperature",
        "filter",
        "hours",
        "fan_hours",
        "rf_last_seen",
        "rf_signal",
        "device_fault",
        "value_error",
    }
    if _PROFILE_CAPABILITIES[profile] & {"humidity", "co2"}:
        expected_groups.update(("air_quality", "control_settings"))

    assert actual_groups == expected_groups


async def test_diagnostic_connection_entities_are_created_once_and_disabled(
    hass: HomeAssistant, setup_profile: SetupProfile
) -> None:
    entry_id = await setup_profile("ii_plain", room_count=2)

    entities = _entries(hass, entry_id)
    slave_entities = [e for e in entities if e.unique_id.endswith("_modbus_slave_id")]
    path_entities = [e for e in entities if e.unique_id.endswith("_modbus_device_path")]

    assert len(slave_entities) == 2
    assert len(path_entities) == 1
    assert all(
        entity.disabled_by is er.RegistryEntryDisabler.INTEGRATION
        for entity in (*slave_entities, *path_entities)
    )


@pytest.mark.parametrize("legacy", [False, True])
async def test_unit_devices_hang_off_the_gateway_device(
    hass: HomeAssistant, setup_profile: SetupProfile, legacy: bool
) -> None:
    entry_id = await setup_profile("ii_plain", room_count=2, legacy=legacy)

    registry = dr.async_get(hass)
    gateway = registry.async_get_device_by_identifier(gateway_identifier(entry_id), entry_id)
    assert gateway is not None
    units = [
        device
        for device in dr.async_entries_for_config_entry(registry, entry_id)
        if device.id != gateway.id
    ]
    assert len(units) == 2
    assert all(device.via_device_id == gateway.id for device in units)
    entry = _entry(hass, entry_id)
    assert (entry.version, entry.minor_version) == (2, 2)
    # Every unit device belongs to its own subentry, the gateway to the entry itself.
    assert {device.config_subentry_id for device in units} == set(entry.subentries)
    assert gateway.config_subentry_id is None
    for unit in entry.subentries.values():
        unit_key = unit.data["key"]
        assert isinstance(unit_key, str)
        unit_prefix = room_entity_unique_id_prefix(entry_id, unit_key)
        unit_entities = [
            entity
            for entity in _entries(hass, entry_id)
            if entity.config_subentry_id == unit.subentry_id
        ]
        assert unit_entities
        assert all(entity.unique_id.startswith(unit_prefix) for entity in unit_entities)


async def test_entity_states_follow_every_coordinator_update(
    hass: HomeAssistant, setup_profile: SetupProfile
) -> None:
    """Entity state is computed on every update instead of being cached across them."""
    entry_id = await setup_profile("ii_plain")
    coordinator = _coordinator(hass, entry_id)
    sensor_id = _entity_id(
        hass, Platform.SENSOR, room_entity_unique_id(entry_id, "unit_1", "exhaust_temperature")
    )
    problem_id = _entity_id(
        hass, Platform.BINARY_SENSOR, room_entity_unique_id(entry_id, "unit_1", "error_status")
    )

    for temperature, error in ((20.5, False), (21.5, True)):
        state = with_fresh_read_groups(
            RoomState(exhaust_temperature=temperature, error_status=error),
            "temperature",
            "status",
        )
        coordinator.async_set_updated_data({"unit_1": state})
        await hass.async_block_till_done()

        sensor_state = hass.states.get(sensor_id)
        problem_state = hass.states.get(problem_id)
        assert sensor_state is not None
        assert problem_state is not None
        assert sensor_state.state == str(temperature)
        assert problem_state.state == ("on" if error else "off")


@pytest.mark.parametrize(
    "key",
    [
        "gateway_available_units",
        "gateway_unavailable_units",
        "gateway_error_units",
        "gateway_filter_due_units",
        "gateway_consecutive_timeouts",
        "gateway_stale_read_groups",
        "gateway_link_recycles",
        "gateway_last_answer_age",
        "last_write_status",
    ],
)
async def test_removed_sensor_entities_are_deleted_on_reload(
    hass: HomeAssistant, setup_profile: SetupProfile, key: str
) -> None:
    entry_id = await setup_profile("ii_plain")
    entry = _entry(hass, entry_id)
    registry = er.async_get(hass)
    removed = registry.async_get_or_create(
        Platform.SENSOR,
        DOMAIN,
        gateway_entity_unique_id(entry_id, key),
        config_entry=entry,
    )
    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    assert registry.async_get(removed.entity_id) is None


@pytest.mark.parametrize("key", GATEWAY_ENTITY_PLATFORM_BY_KEY)
async def test_gateway_entity_keeps_its_registry_entry_across_reloads(
    hass: HomeAssistant, setup_profile: SetupProfile, key: str
) -> None:
    """The registry cleanup must not recreate it, which would drop user settings."""
    entry_id = await setup_profile("ii_f")
    registry = er.async_get(hass)
    expected_unique_id = gateway_entity_unique_id(entry_id, key)
    gateway_entity = next(
        entity for entity in _entries(hass, entry_id) if entity.unique_id == expected_unique_id
    )
    registry.async_update_entity(gateway_entity.entity_id, name="My diagnostic", disabled_by=None)

    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()

    reloaded = registry.async_get(gateway_entity.entity_id)
    assert reloaded is not None
    assert reloaded.id == gateway_entity.id
    assert reloaded.name == "My diagnostic"
    assert reloaded.disabled_by is None
    assert reloaded.device_id is not None
    device = dr.async_get(hass).async_get(reloaded.device_id)
    assert device is not None
    assert gateway_identifier(entry_id) in device.identifiers


@pytest.mark.parametrize("profile", ["ii_plain", "ii_f"])
async def test_gateway_entities_are_created_once_on_the_gateway(
    hass: HomeAssistant, setup_profile: SetupProfile, profile: str
) -> None:
    entry_id = await setup_profile(profile, room_count=2)
    prefix = entry_entity_unique_id_prefix(entry_id)
    entities = [entity for entity in _entries(hass, entry_id) if entity.config_subentry_id is None]
    gateway = dr.async_get(hass).async_get_device_by_identifier(
        gateway_identifier(entry_id), entry_id
    )
    assert gateway is not None

    expected_keys = set(GATEWAY_ENTITY_PLATFORM_BY_KEY)
    thermal_gateway_keys = {
        "gateway_heat_recovery_power",
        "gateway_heat_recovery_energy",
        "gateway_heat_loss_power",
        "gateway_heat_loss_energy",
    }
    if profile == "ii_plain":
        expected_keys -= thermal_gateway_keys

    assert {entity.unique_id.removeprefix(prefix) for entity in entities} == expected_keys
    assert len(entities) == len(expected_keys)
    assert {entity.device_id for entity in entities} == {gateway.id}
    airflow_gateway_keys = {
        "gateway_supply_air_flow",
        "gateway_extract_air_flow",
        "gateway_airflow_delta",
    }
    primary_gateway_keys = (
        airflow_gateway_keys | thermal_gateway_keys | {"gateway_din_ventilation_coverage"}
    )
    for entity in entities:
        key = entity.unique_id.removeprefix(prefix)
        assert entity.domain == GATEWAY_ENTITY_PLATFORM_BY_KEY[key].value
        expected_category = (
            None
            if key in primary_gateway_keys
            else (
                EntityCategory.CONFIG if key == "gateway_soft_reboot" else EntityCategory.DIAGNOSTIC
            )
        )
        assert entity.entity_category is expected_category
        assert entity.disabled_by is (
            None
            if key
            in {
                "gateway_connectivity",
                *airflow_gateway_keys,
            }
            else er.RegistryEntryDisabler.INTEGRATION
        )


async def test_gateway_connected_devices_activation_and_unload(
    hass: HomeAssistant, setup_profile: SetupProfile
) -> None:
    entry_id = await setup_profile("ii_plain")
    registry = er.async_get(hass)
    unique_id = gateway_entity_unique_id(entry_id, "gateway_connected_devices")
    assert not _coordinator(hass, entry_id).optional_gateway_reads["connected_devices"].enabled
    entity_id, _ = await _enable_and_reload(hass, entry_id, Platform.SENSOR, unique_id)
    coordinator = _coordinator(hass, entry_id)
    connected_devices = coordinator.optional_gateway_reads["connected_devices"]
    assert connected_devices.enabled
    assert await connected_devices.async_read_if_due()
    coordinator.async_update_listeners()
    await hass.async_block_till_done()
    state = hass.states.get(entity_id)
    assert state is not None
    assert state.state == "6"
    registry.async_update_entity(entity_id, disabled_by=er.RegistryEntryDisabler.USER)
    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    assert not _coordinator(hass, entry_id).optional_gateway_reads["connected_devices"].enabled
    registry.async_update_entity(entity_id, disabled_by=None)
    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()
    reloaded_connected = _coordinator(hass, entry_id).optional_gateway_reads["connected_devices"]
    assert reloaded_connected.enabled
    assert await hass.config_entries.async_unload(entry_id)
    assert not reloaded_connected.enabled
    assert not reloaded_connected.reading


@pytest.mark.parametrize(
    ("key", "expected"),
    [
        ("gateway_rf_messages_current_hour", "75"),
        ("gateway_rf_messages_previous_hour", "147"),
        ("gateway_rf_load_current_hour", "0.260866672"),
        ("gateway_rf_load_previous_hour", "0.035489265"),
    ],
)
async def test_gateway_rf_activation_updates_and_unload(
    hass: HomeAssistant, setup_profile: SetupProfile, key: str, expected: str
) -> None:
    entry_id = await setup_profile("ii_plain")
    assert not _coordinator(hass, entry_id).optional_gateway_reads["rf_statistics"].consumers
    entity_id, _ = await _enable_and_reload(
        hass, entry_id, Platform.SENSOR, gateway_entity_unique_id(entry_id, key)
    )
    coordinator = _coordinator(hass, entry_id)
    rf_statistics = coordinator.optional_gateway_reads["rf_statistics"]
    assert rf_statistics.consumers == {key}
    assert await rf_statistics.async_read_if_due()
    coordinator.async_update_listeners()
    await hass.async_block_till_done()
    state = hass.states.get(entity_id)
    assert state is not None
    assert state.state == expected
    assert state.attributes["state_class"] == "measurement"
    if "load" in key:
        assert state.attributes["unit_of_measurement"] == "%"
    else:
        assert "unit_of_measurement" not in state.attributes
    assert await hass.config_entries.async_unload(entry_id)
    assert not rf_statistics.consumers
    assert not rf_statistics.reading


@pytest.mark.parametrize("key", ["device_fault", "value_error_status"])
async def test_room_rf_error_diagnostics_follow_updates(
    hass: HomeAssistant, setup_profile: SetupProfile, key: str
) -> None:
    entry_id = await setup_profile("ii_plain")
    entity_id, _ = await _enable_and_reload(
        hass, entry_id, Platform.BINARY_SENSOR, room_entity_unique_id(entry_id, "unit_1", key)
    )
    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    group = "device_fault" if key == "device_fault" else "value_error"
    for value, expected in ((True, "on"), (False, "off"), (None, "unknown")):
        # Set the sibling flag to the opposite value for booleans (to verify field isolation)
        # and leave the room otherwise empty for None (to verify requires_room_available=False).
        other = None if value is None else not value
        room_state = (
            RoomState(device_fault=value, value_error_status=other)
            if key == "device_fault"
            else RoomState(device_fault=other, value_error_status=value)
        )
        coordinator.async_set_updated_data({"unit_1": with_fresh_read_groups(room_state, group)})
        await hass.async_block_till_done()
        entity_state = hass.states.get(entity_id)
        assert entity_state is not None
        assert entity_state.state == expected


@pytest.mark.parametrize(
    ("key", "expected_state", "expected_unit"),
    [
        ("gateway_uptime", 123 / 86_400, "d"),
        ("gateway_utc_clock", datetime.fromtimestamp(1792580112, tz=UTC).isoformat(), None),
    ],
)
async def test_optional_gateway_activation_and_unload(
    hass: HomeAssistant,
    setup_profile: SetupProfile,
    key: str,
    expected_state: float | str,
    expected_unit: str | None,
) -> None:
    entry_id = await setup_profile("ii_plain")
    read_key = key.removeprefix("gateway_")
    assert not _coordinator(hass, entry_id).optional_gateway_reads[read_key].enabled
    entity_id, _ = await _enable_and_reload(
        hass, entry_id, Platform.SENSOR, gateway_entity_unique_id(entry_id, key)
    )
    coordinator = _coordinator(hass, entry_id)
    optional_read = coordinator.optional_gateway_reads[read_key]
    assert optional_read.enabled
    before = hass.states.get(entity_id)
    assert before is not None
    assert before.state == STATE_UNAVAILABLE

    assert await optional_read.async_read_if_due()
    coordinator.async_update_listeners()
    await hass.async_block_till_done()
    after = hass.states.get(entity_id)
    assert after is not None
    if isinstance(expected_state, float):
        assert float(after.state) == pytest.approx(expected_state)
    else:
        assert after.state == expected_state
    assert after.attributes.get("unit_of_measurement") == expected_unit

    assert await hass.config_entries.async_unload(entry_id)
    assert not optional_read.enabled
    assert not optional_read.reading


@pytest.mark.parametrize(
    ("key", "group", "value", "unit"),
    [
        ("fan_motor_hours", "fan_hours", 38423, "h"),
        ("rf_last_seen_age_seconds", "rf_last_seen", 50, "s"),
        ("rf_signal_strength", "rf_signal", -43, "dBm"),
    ],
)
async def test_optional_room_diagnostics_follow_updates(
    hass: HomeAssistant,
    setup_profile: SetupProfile,
    key: str,
    group: str,
    value: int,
    unit: str,
) -> None:
    entry_id = await setup_profile("ii_plain")
    entity_id, _ = await _enable_and_reload(
        hass, entry_id, Platform.SENSOR, room_entity_unique_id(entry_id, "unit_1", key)
    )
    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    state = with_fresh_read_groups(
        RoomState(fan_motor_hours=38423, rf_last_seen_age_seconds=50, rf_signal_strength=-43),
        group,
    )
    coordinator.async_set_updated_data({"unit_1": state})
    await hass.async_block_till_done()
    entity_state = hass.states.get(entity_id)
    assert entity_state is not None
    assert entity_state.state == str(value)
    assert entity_state.attributes["unit_of_measurement"] == unit


async def test_app_setup_code_reads_only_when_enabled(
    hass: HomeAssistant, setup_profile: SetupProfile
) -> None:
    entry_id = await setup_profile("ii_plain")
    read_setup_code = _as_async_mock(
        _coordinator(hass, entry_id).client.async_read_room_app_setup_code
    )
    read_setup_code.assert_not_awaited()

    entity_id, _ = await _enable_and_reload(
        hass,
        entry_id,
        Platform.SENSOR,
        room_entity_unique_id(entry_id, "unit_1", "app_setup_code"),
    )

    read_setup_code.assert_awaited_once_with(_coordinator(hass, entry_id).rooms[0])
    state = hass.states.get(entity_id)
    assert state is not None
    assert state.state == "R000001"


@pytest.mark.parametrize(
    ("key", "value", "unit"),
    [
        ("external_input_level", 60, "%"),
        ("external_input_on_delay", 1, "min"),
        ("external_input_run_on", 15, "min"),
    ],
)
async def test_external_input_number_reads_only_while_enabled(
    hass: HomeAssistant, setup_profile: SetupProfile, key: str, value: int, unit: str
) -> None:
    entry_id = await setup_profile("ii_plain")
    coordinator = _coordinator(hass, entry_id)
    read_setting = _as_async_mock(coordinator.client.async_read_external_input_setting)
    read_setting.assert_not_awaited()
    assert not coordinator.optional_room_reads

    entity_id, _ = await _enable_and_reload(
        hass, entry_id, Platform.NUMBER, room_entity_unique_id(entry_id, "unit_1", key)
    )

    coordinator = _coordinator(hass, entry_id)
    read_setting = _as_async_mock(coordinator.client.async_read_external_input_setting)
    read_setting.return_value = value
    coordinator.async_set_updated_data({"unit_1": RoomState(target_level=30)})
    async with coordinator._gateway_lock:
        assert (await coordinator._async_read_optional_gateway_values_due()).room_keys == {"unit_1"}
    coordinator.async_update_listeners()
    await hass.async_block_till_done()

    read_setting.assert_awaited_once_with(coordinator.rooms[0], key)
    state = hass.states.get(entity_id)
    assert state is not None
    assert float(state.state) == value
    assert state.attributes["unit_of_measurement"] == unit
    assert await hass.config_entries.async_unload(entry_id)
    room_read = coordinator.optional_room_reads[("unit_1", key)]
    assert not room_read.enabled
    assert not room_read.reading


@pytest.mark.parametrize(
    ("key", "device_class"),
    [
        ("co2_supply_air", "carbon_dioxide"),
        ("voc_extract_air", "volatile_organic_compounds_parts"),
    ],
)
async def test_app_only_air_quality_sensors_are_optional_on_the_voc_profile(
    hass: HomeAssistant,
    setup_profile: SetupProfile,
    key: str,
    device_class: str,
) -> None:
    entry_id = await setup_profile("ii_fc_voc")
    entity_id, registered = await _enable_and_reload(
        hass, entry_id, Platform.SENSOR, room_entity_unique_id(entry_id, "unit_1", key)
    )
    assert registered.entity_category is None

    state = hass.states.get(entity_id)
    assert state is not None
    assert state.attributes["device_class"] == device_class
    assert state.attributes["unit_of_measurement"] == "ppm"

    # The -FC variants carry only an extract-air CO2 sensor (unit matrix).
    fc_entry_id = await setup_profile("ii_fc")
    assert (
        er.async_get(hass).async_get_entity_id(
            Platform.SENSOR, DOMAIN, room_entity_unique_id(fc_entry_id, "unit_1", key)
        )
        is None
    )


async def test_app_setup_code_keeps_stored_code_when_runtime_read_fails(
    hass: HomeAssistant, setup_profile: SetupProfile, monkeypatch: pytest.MonkeyPatch
) -> None:
    entry_id = await setup_profile("ii_plain")
    entry = _entry(hass, entry_id)
    (unit,) = entry.subentries.values()
    hass.config_entries.async_update_subentry(
        entry, unit, data={**unit.data, "app_setup_code": "R123456"}
    )
    await hass.async_block_till_done()

    failing_read = AsyncMock(side_effect=MeltemModbusError("read failed"))
    monkeypatch.setattr(MeltemModbusClient, "async_read_room_app_setup_code", failing_read)
    entity_id, _ = await _enable_and_reload(
        hass,
        entry_id,
        Platform.SENSOR,
        room_entity_unique_id(entry_id, "unit_1", "app_setup_code"),
    )

    failing_read.assert_awaited_once_with(_coordinator(hass, entry_id).rooms[0])
    state = hass.states.get(entity_id)
    assert state is not None
    assert state.state == "R123456"


async def test_room_connectivity_updates_without_reads_and_stops_after_unload(
    hass: HomeAssistant, setup_profile: SetupProfile, freezer: FrozenDateTimeFactory
) -> None:
    entry_id = await setup_profile("ii_plain")
    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    read_room = _as_async_mock(coordinator.client.read_room)
    read_room.reset_mock()
    connectivity_id = _entity_id(
        hass, Platform.BINARY_SENSOR, room_entity_unique_id(entry_id, "unit_1", "connectivity")
    )
    now = dt_util.utcnow()
    coordinator.async_set_updated_data(
        {"unit_1": with_fresh_read_groups(RoomState(target_level=30), "flow")}
    )
    await hass.async_block_till_done()
    connectivity_state = hass.states.get(connectivity_id)
    assert connectivity_state is not None
    assert connectivity_state.state == "on"

    coordinator.room_runtime("unit_1").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
    await _advance_time(hass, freezer, now + timedelta(seconds=31))
    connectivity_state = hass.states.get(connectivity_id)
    assert connectivity_state is not None
    assert connectivity_state.state == "off"
    read_room.assert_not_awaited()
    assert await hass.config_entries.async_unload(entry_id)
    with patch.object(coordinator, "room_available") as availability:
        await _advance_time(hass, freezer, now + timedelta(seconds=42))
        availability.assert_not_called()


@pytest.mark.parametrize(
    ("scenario", "threshold", "initial", "expected"),
    [
        ("stale_flow", AIRFLOW_STALE_AFTER_SECONDS, "off", "on"),
        ("write_timeout", WRITE_CONFIRMATION_TIMEOUT_SECONDS, "off", "on"),
        ("write_retention", WRITE_HEALTH_RETENTION_SECONDS, "on", "off"),
    ],
)
async def test_read_health_updates_without_reads_and_stops_after_unload(
    hass: HomeAssistant,
    setup_profile: SetupProfile,
    freezer: FrozenDateTimeFactory,
    scenario: str,
    threshold: float,
    initial: str,
    expected: str,
) -> None:
    entry_id = await setup_profile("ii_plain")
    entity_id, _ = await _enable_and_reload(
        hass,
        entry_id,
        Platform.BINARY_SENSOR,
        room_entity_unique_id(entry_id, "unit_1", "data_health"),
    )
    # Drain Home Assistant's 30 s debounced entity-registry auto-reload timer before
    # advancing frozen time across the 30 s / 600 s health thresholds below.
    await _advance_time(hass, freezer, dt_util.utcnow() + timedelta(seconds=31))
    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    read_room = _as_async_mock(coordinator.client.read_room)
    read_room.reset_mock()
    now = dt_util.utcnow()
    group = "flow" if scenario == "stale_flow" else "hours"
    state = with_fresh_read_groups(
        RoomState(supply_air_flow=40, extract_air_flow=40, operating_hours=1),
        group,
        monotonic=time.monotonic(),
    )
    if scenario != "stale_flow":
        coordinator.write_confirmations.record_pending("unit_1", "operation_mode", "manual")
        if scenario == "write_retention":
            coordinator.write_confirmations.set_status(
                "unit_1", "operation_mode", WriteStatus.FAILED, error="write failed"
            )
    coordinator.async_set_updated_data({"unit_1": state})
    await hass.async_block_till_done()
    health = hass.states.get(entity_id)
    assert health is not None
    assert health.state == initial

    for seconds, expected_state in ((threshold, initial), (threshold + 10, expected)):
        await _advance_time(hass, freezer, now + timedelta(seconds=seconds))
        health = hass.states.get(entity_id)
        assert health is not None
        assert health.state == expected_state
        if scenario == "stale_flow":
            assert health.attributes["flow"]["stale"] is (expected_state == "on")
        elif scenario == "write_timeout":
            assert health.attributes["writes"]["operation_mode"]["status"] == (
                "pending" if expected_state == "off" else "unconfirmed"
            )
        elif scenario == "write_retention":
            assert health.attributes["writes"]["operation_mode"]["status"] == "failed"
    read_room.assert_not_awaited()

    coordinator.last_update_success = False
    coordinator.async_update_listeners()
    await hass.async_block_till_done()
    health = hass.states.get(entity_id)
    assert health is not None
    assert health.state == expected

    assert await hass.config_entries.async_unload(entry_id)
    with patch.object(coordinator, "data_health_stale") as stale:
        await _advance_time(hass, freezer, now + timedelta(seconds=threshold + 20))
        stale.assert_not_called()


async def test_gateway_answer_timestamp_survives_outage_without_reads(
    hass: HomeAssistant, setup_profile: SetupProfile, freezer: FrozenDateTimeFactory
) -> None:
    entry_id = await setup_profile("ii_plain")
    answer_id, _ = await _enable_and_reload(
        hass, entry_id, Platform.SENSOR, gateway_entity_unique_id(entry_id, "gateway_last_answer")
    )
    connectivity_id = _entity_id(
        hass,
        Platform.BINARY_SENSOR,
        gateway_entity_unique_id(entry_id, "gateway_connectivity"),
    )
    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    read_room = _as_async_mock(coordinator.client.read_room)
    read_room.reset_mock()
    coordinator.last_update_success = False

    now = dt_util.utcnow()
    expected_answer = now.replace(microsecond=0).isoformat()
    with patch.object(
        coordinator.client,
        "transport_diagnostics",
        return_value={"seconds_since_any_answer": 0.0, "last_answer_timestamp": now.timestamp()},
    ) as diagnostics:
        coordinator.async_update_listeners()
        await hass.async_block_till_done()
        connectivity_state = hass.states.get(connectivity_id)
        answer_state = hass.states.get(answer_id)
        assert connectivity_state is not None
        assert answer_state is not None
        assert connectivity_state.state == "on"
        assert answer_state.state == expected_answer

        diagnostics.return_value = {
            "seconds_since_any_answer": GATEWAY_SILENT_AFTER_SECONDS + 1.0,
            "last_answer_timestamp": now.timestamp(),
        }
        await _advance_time(hass, freezer, now + timedelta(seconds=11))

        connectivity_state = hass.states.get(connectivity_id)
        answer_state = hass.states.get(answer_id)
        assert connectivity_state is not None
        assert answer_state is not None
        assert connectivity_state.state == "off"
        assert answer_state.state == expected_answer
        read_room.assert_not_awaited()

        assert await hass.config_entries.async_unload(entry_id)
        diagnostics.reset_mock()
        await _advance_time(hass, freezer, now + timedelta(seconds=22))
        diagnostics.assert_not_called()


@pytest.mark.parametrize(
    ("profile", "expected_room_enabled"),
    [
        ("s_plain", 16),
        ("s_f", 22),
        ("s_fc", 23),
        ("ii_plain", 16),
        ("ii_f", 22),
        ("ii_fc", 23),
        ("ii_fc_voc", 24),
    ],
)
async def test_profile_default_enabled_entity_counts_in_registry(
    hass: HomeAssistant,
    setup_profile: SetupProfile,
    profile: str,
    expected_room_enabled: int,
) -> None:
    entry_id = await setup_profile(profile)
    entries = _entries(hass, entry_id)
    room_enabled = [
        entity
        for entity in entries
        if entity.config_subentry_id is not None and entity.disabled_by is None
    ]
    gateway_enabled = [
        entity
        for entity in entries
        if entity.config_subentry_id is None and entity.disabled_by is None
    ]
    assert len(room_enabled) == expected_room_enabled
    assert len(gateway_enabled) == 4


async def test_enabling_disabled_config_entities_allows_immediate_reads_and_writes(
    hass: HomeAssistant, setup_profile: SetupProfile
) -> None:
    entry_id = await setup_profile("ii_f")
    registry = er.async_get(hass)
    targets = (
        (Platform.NUMBER, "intensive_airflow"),
        (Platform.SWITCH, "standby_close_flaps"),
        (Platform.NUMBER, "humidity_starting_point"),
    )
    entity_ids: dict[str, str] = {}
    for platform, key in targets:
        eid = _entity_id(hass, platform, room_entity_unique_id(entry_id, "unit_1", key))
        reg_entry = registry.async_get(eid)
        assert reg_entry is not None
        assert reg_entry.disabled_by is er.RegistryEntryDisabler.INTEGRATION
        registry.async_update_entity(eid, disabled_by=None)
        entity_ids[key] = eid

    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()

    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    coordinator.async_set_updated_data(
        {
            "unit_1": with_fresh_read_groups(
                RoomState(humidity_starting_point=58),
                "control_settings",
            )
        }
    )
    assert coordinator.device_config_store is not None
    coordinator.device_config_store.set_tag("unit_1", "intensive_airflow", 80, debounce=False)
    coordinator.device_config_store.set_tag("unit_1", "standby_close_flaps", False, debounce=False)
    coordinator.async_update_listeners()
    await hass.async_block_till_done()

    intensive_state = hass.states.get(entity_ids["intensive_airflow"])
    flaps_state = hass.states.get(entity_ids["standby_close_flaps"])
    humidity_state = hass.states.get(entity_ids["humidity_starting_point"])
    assert intensive_state is not None and float(intensive_state.state) == 80.0
    assert flaps_state is not None and flaps_state.state == "off"
    assert humidity_state is not None and float(humidity_state.state) == 58.0

    with (
        patch.object(coordinator, "async_set_device_setting", AsyncMock()) as set_device,
        patch.object(coordinator, "async_set_control_setting", AsyncMock()) as set_control,
    ):
        await hass.services.async_call(
            Platform.NUMBER,
            "set_value",
            {"entity_id": entity_ids["intensive_airflow"], "value": 90},
            blocking=True,
        )
        await hass.services.async_call(
            Platform.SWITCH,
            "turn_on",
            {"entity_id": entity_ids["standby_close_flaps"]},
            blocking=True,
        )
        await hass.services.async_call(
            Platform.NUMBER,
            "set_value",
            {"entity_id": entity_ids["humidity_starting_point"], "value": 62},
            blocking=True,
        )

    set_device.assert_any_await("unit_1", "intensive_airflow", 90)
    set_device.assert_any_await("unit_1", "standby_close_flaps", True)
    set_control.assert_awaited_once_with("unit_1", "humidity_starting_point", 62)


async def test_enabling_derived_airflow_balance_and_dehumidification_uses_zero_extra_reads(
    hass: HomeAssistant, setup_profile: SetupProfile
) -> None:
    entry_id = await setup_profile("ii_f")
    registry = er.async_get(hass)
    balance_id = _entity_id(
        hass, Platform.SENSOR, room_entity_unique_id(entry_id, "unit_1", "airflow_balance")
    )
    dehum_id = _entity_id(
        hass,
        Platform.BINARY_SENSOR,
        room_entity_unique_id(entry_id, "unit_1", "dehumidification_possible"),
    )
    for eid in (balance_id, dehum_id):
        reg_entry = registry.async_get(eid)
        assert reg_entry is not None
        assert reg_entry.disabled_by is er.RegistryEntryDisabler.INTEGRATION
        registry.async_update_entity(eid, disabled_by=None)

    assert await hass.config_entries.async_reload(entry_id)
    await hass.async_block_till_done()

    coordinator = _coordinator(hass, entry_id)
    _stop_polling(coordinator)
    read_room = _as_async_mock(coordinator.client.read_room)
    read_room.reset_mock()

    coordinator.async_set_updated_data(
        {
            "unit_1": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=45,
                    extract_air_flow=35,
                    absolute_humidity_extract_air=10.5,
                    absolute_humidity_supply_air=6.2,
                ),
                "flow",
                "temperature",
                "air_quality",
            )
        }
    )
    await hass.async_block_till_done()

    balance_state = hass.states.get(balance_id)
    dehum_state = hass.states.get(dehum_id)
    assert balance_state is not None and balance_state.state == "10"
    assert dehum_state is not None and dehum_state.state == "on"
    read_room.assert_not_awaited()
