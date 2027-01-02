"""Tests for Meltem integration service actions."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Mapping, Sequence
from dataclasses import dataclass
from functools import partial
from types import SimpleNamespace
from typing import Any, Protocol, cast
from unittest.mock import AsyncMock, call, create_autospec

import probatio as vol
import pytest
import yaml
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import (
    ATTR_AREA_ID,
    ATTR_DEVICE_ID,
    ATTR_ENTITY_ID,
    ATTR_FLOOR_ID,
    ATTR_LABEL_ID,
    ENTITY_MATCH_ALL,
    Platform,
)
from homeassistant.core import Context, HomeAssistant, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError, Unauthorized
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers import floor_registry as fr
from homeassistant.helpers import label_registry as lr
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DOMAIN,
    GATEWAY_NAME,
    OPERATION_MODE_MANUAL,
    READ_FAILURE_THRESHOLD,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.coordinator.device_config import (
    CopyDeviceSettingsUnitResult,
    CopyScheduleUnitResult,
)
from custom_components.meltem_ventilation.identifiers import (
    gateway_identifier,
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    CoordinatorClient,
    GatewayRfStatistics,
    MeltemRuntimeData,
    ReadHealth,
    ReadJobOutcome,
    RoomConfig,
    RoomRead,
    RoomState,
    ScheduleSwitchPoint,
)
from custom_components.meltem_ventilation.services import (
    ATTR_AIRFLOW,
    ATTR_BALANCE_AIRFLOW,
    ATTR_DAYS,
    ATTR_ENTRY_ID,
    ATTR_EXPECTED_DAY,
    ATTR_EXPECTED_HOUR,
    ATTR_EXPECTED_MINUTE,
    ATTR_EXTRACT_AIRFLOW,
    ATTR_EXTRACT_DEVICES,
    ATTR_FORMAT,
    ATTR_GROUPS,
    ATTR_HOUR,
    ATTR_INCLUDE_SCHEDULE,
    ATTR_LANGUAGE,
    ATTR_MINUTE,
    ATTR_MODE,
    ATTR_REFRESH,
    ATTR_SLOT,
    ATTR_SOURCE_UNIT,
    ATTR_SUPPLY_AIRFLOW,
    ATTR_SUPPLY_DEVICES,
    ATTR_TARGET_UNITS,
    ATTR_UNIT,
    ATTR_VIEW,
    SERVICE_ACKNOWLEDGE_FILTER_CHECK,
    SERVICE_CANCEL_SELF_TEST,
    SERVICE_CLEAR_SCHEDULE,
    SERVICE_COPY_DEVICE_SETTINGS,
    SERVICE_COPY_SCHEDULE,
    SERVICE_DELETE_SCHEDULE_POINT,
    SERVICE_EXPORT_DASHBOARD_CONFIG,
    SERVICE_GET_SCHEDULE,
    SERVICE_RUN_SELF_TEST,
    SERVICE_SET_AIRFLOW,
    SERVICE_SET_CROSS_VENTILATION,
    SERVICE_SET_SCHEDULE_POINT,
    SERVICE_SYNC_DEVICE_SETTINGS,
    _resolve_unit_list,
    async_register_services,
)

from .common import TEST_PORT, patch_meltem_client, setup_meltem_entry, with_fresh_read_groups


@dataclass(frozen=True, slots=True)
class _ServiceEntry:
    """Loaded Meltem config entry paired with its typed coordinator and client mocks."""

    entry: MockConfigEntry
    coordinator: MeltemDataUpdateCoordinator
    write_level: AsyncMock
    write_unbalanced: AsyncMock
    read_room: AsyncMock

    @property
    def entry_id(self) -> str:
        return self.coordinator.entry_id

    @property
    def rooms(self) -> list[RoomConfig]:
        return self.coordinator.rooms


class _SetupUnits(Protocol):
    async def __call__(
        self,
        *profiles: str,
        rooms: Sequence[Mapping[str, object]] | None = None,
        port: str = TEST_PORT,
        entry_id: str | None = None,
    ) -> _ServiceEntry: ...


@pytest.fixture(name="setup_units")
async def setup_units_fixture(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> AsyncIterator[_SetupUnits]:
    """Set up Meltem entries with isolated, autospecced client mocks and cleanup."""

    patch_meltem_client(
        monkeypatch,
        resolve_port=True,
        async_read_gateway_node_count=4,
        async_read_gateway_rf_statistics=GatewayRfStatistics(10, 20, 0.1, 0.1),
    )
    created_entries: list[MockConfigEntry] = []

    async def _setup(
        *profiles: str,
        rooms: Sequence[Mapping[str, object]] | None = None,
        port: str = TEST_PORT,
        entry_id: str | None = None,
    ) -> _ServiceEntry:
        assert not (profiles and rooms is not None)
        assert await async_setup_component(hass, DOMAIN, {})
        room_specs: Sequence[Mapping[str, object]] = (
            rooms
            if rooms is not None
            else [
                {
                    "key": f"unit_{index}",
                    "name": f"Unit {index}",
                    "slave": index + 1,
                    "profile": profile,
                    "preview": "ID 1 | basic",
                }
                for index, profile in enumerate(profiles, start=1)
            ]
        )
        entry = await setup_meltem_entry(hass, room_specs, port=port, entry_id=entry_id)
        created_entries.append(entry)
        runtime_data = entry.runtime_data
        assert isinstance(runtime_data, MeltemRuntimeData)
        coordinator = runtime_data.coordinator
        client_stub = create_autospec(CoordinatorClient, instance=True)
        assert isinstance(client_stub.write_level, AsyncMock)
        assert isinstance(client_stub.write_unbalanced_levels, AsyncMock)
        assert isinstance(client_stub.read_room, AsyncMock)
        client_stub.read_room.return_value = RoomRead(EMPTY_ROOM_STATE, ReadJobOutcome())
        monkeypatch.setattr(coordinator.client, "write_level", client_stub.write_level)
        monkeypatch.setattr(
            coordinator.client, "write_unbalanced_levels", client_stub.write_unbalanced_levels
        )
        monkeypatch.setattr(coordinator.client, "read_room", client_stub.read_room)
        return _ServiceEntry(
            entry=entry,
            coordinator=coordinator,
            write_level=client_stub.write_level,
            write_unbalanced=client_stub.write_unbalanced_levels,
            read_room=client_stub.read_room,
        )

    try:
        yield _setup
    finally:
        for entry in reversed(created_entries):
            if entry.state is ConfigEntryState.LOADED:
                assert await hass.config_entries.async_unload(entry.entry_id)


def _unit_device_id(hass: HomeAssistant, entry_id: str, room_key: str) -> str:
    device = dr.async_get(hass).async_get_device_by_identifier(room_identifier(room_key), entry_id)
    assert device is not None
    return device.id


def _gateway_device_id(hass: HomeAssistant, entry_id: str) -> str:
    device = dr.async_get(hass).async_get_device_by_identifier(
        gateway_identifier(entry_id), entry_id
    )
    assert device is not None
    return device.id


def _entity_id(
    hass: HomeAssistant,
    platform: Platform,
    entry_id: str,
    room_key: str,
    key: str,
) -> str:
    entity_id = er.async_get(hass).async_get_entity_id(
        platform, DOMAIN, room_entity_unique_id(entry_id, room_key, key)
    )
    assert entity_id is not None
    return entity_id


def _assert_ha_error(
    err: HomeAssistantError,
    key: str,
    placeholders: Mapping[str, str] | None = None,
) -> None:
    assert err.translation_domain == DOMAIN
    assert err.translation_key == key
    assert err.translation_placeholders == placeholders


def _mark_units_online(
    setup: _ServiceEntry,
    *,
    supply: int = 30,
    extract: int = 30,
    overrides: Mapping[str, RoomState] | None = None,
) -> None:
    """Seed healthy online RoomState for every unit in ``setup``."""
    states = {
        room.key: with_fresh_read_groups(
            RoomState(
                supply_air_flow=supply,
                extract_air_flow=extract,
                operation_mode=OPERATION_MODE_MANUAL,
                frost_protection_active=False,
            ),
            "flow",
            "flow_control",
            "status",
        )
        for room in setup.rooms
    }
    if overrides:
        states.update(overrides)
    setup.coordinator.async_set_updated_data(states)


class TestSetAirflowService:
    async def test_setup_registers_services_idempotently(self, hass: HomeAssistant) -> None:
        assert await async_setup_component(hass, DOMAIN, {})
        async_register_services(hass)

        assert hass.services.has_service(DOMAIN, SERVICE_SET_AIRFLOW)
        assert hass.services.has_service(DOMAIN, SERVICE_SET_CROSS_VENTILATION)
        assert hass.services.has_service(DOMAIN, SERVICE_EXPORT_DASHBOARD_CONFIG)
        assert hass.services.has_service(DOMAIN, SERVICE_RUN_SELF_TEST)
        assert hass.services.has_service(DOMAIN, SERVICE_CANCEL_SELF_TEST)
        assert hass.services.has_service(DOMAIN, SERVICE_ACKNOWLEDGE_FILTER_CHECK)
        assert hass.services.has_service(DOMAIN, SERVICE_SYNC_DEVICE_SETTINGS)
        assert hass.services.has_service(DOMAIN, SERVICE_COPY_DEVICE_SETTINGS)
        assert hass.services.has_service(DOMAIN, SERVICE_GET_SCHEDULE)
        assert hass.services.has_service(DOMAIN, SERVICE_SET_SCHEDULE_POINT)
        assert hass.services.has_service(DOMAIN, SERVICE_DELETE_SCHEDULE_POINT)
        assert hass.services.has_service(DOMAIN, SERVICE_CLEAR_SCHEDULE)
        assert hass.services.has_service(DOMAIN, SERVICE_COPY_SCHEDULE)
        assert not hass.services.has_service(DOMAIN, "log_filter_change")
        assert hass.services.supports_response(DOMAIN, SERVICE_SET_AIRFLOW) is SupportsResponse.NONE
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_SET_CROSS_VENTILATION)
            is SupportsResponse.NONE
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_EXPORT_DASHBOARD_CONFIG)
            is SupportsResponse.ONLY
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_RUN_SELF_TEST)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_CANCEL_SELF_TEST)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_ACKNOWLEDGE_FILTER_CHECK)
            is SupportsResponse.NONE
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_SYNC_DEVICE_SETTINGS)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_COPY_DEVICE_SETTINGS)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_GET_SCHEDULE) is SupportsResponse.ONLY
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_SET_SCHEDULE_POINT)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_DELETE_SCHEDULE_POINT)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_CLEAR_SCHEDULE)
            is SupportsResponse.OPTIONAL
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_COPY_SCHEDULE)
            is SupportsResponse.OPTIONAL
        )

    async def test_writes_balanced_unbalanced_and_off_in_single_commits(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain")
        device_id = _unit_device_id(hass, setup.entry_id, "unit_1")

        # Balanced non-zero airflow writes Mode 3 via write_level.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 35, ATTR_EXTRACT_AIRFLOW: 35},
            target={ATTR_DEVICE_ID: device_id},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 35)
        setup.write_unbalanced.assert_not_awaited()

        # Unbalanced airflow writes Mode 4 via write_unbalanced_levels in one commit.
        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 55},
            target={ATTR_DEVICE_ID: device_id},
            blocking=True,
        )
        setup.write_level.assert_not_awaited()
        setup.write_unbalanced.assert_awaited_once_with(setup.rooms[0], 30, 55)

        # 0 / 0 switches the unit off via write_level(0).
        setup.write_unbalanced.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 0, ATTR_EXTRACT_AIRFLOW: 0},
            target={ATTR_DEVICE_ID: device_id},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 0)
        setup.write_unbalanced.assert_not_awaited()

    async def test_resolves_entity_and_gateway_targets(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain", "s_plain")
        unit_1_supply = _entity_id(hass, Platform.FAN, setup.entry_id, "unit_1", "supply_level")
        unit_1_extract = _entity_id(hass, Platform.FAN, setup.entry_id, "unit_1", "extract_level")
        unit_1_id = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, setup.entry_id, "unit_2")

        # Multiple fan entities of the same unit deduplicate to a single write.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 25, ATTR_EXTRACT_AIRFLOW: 25},
            target={ATTR_ENTITY_ID: [unit_1_supply, unit_1_extract]},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 25)

        # Device targets sort deterministically by (entry_id, slave) regardless of input order.
        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 18, ATTR_EXTRACT_AIRFLOW: 18},
            target={ATTR_DEVICE_ID: [unit_2_id, unit_1_id]},
            blocking=True,
        )
        assert [c.args for c in setup.write_level.await_args_list] == [
            (setup.rooms[0], 18),
            (setup.rooms[1], 18),
        ]

        # Gateway device target expands to all child units behind the gateway,
        # while respecting explicit excludes and coercing whole-number floats/strings to int.
        setup.write_level.reset_mock()
        gateway_id = _gateway_device_id(hass, setup.entry_id)
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 20, ATTR_EXTRACT_AIRFLOW: 20},
            target={ATTR_DEVICE_ID: gateway_id},
            blocking=True,
        )
        assert [c.args for c in setup.write_level.await_args_list] == [
            (setup.rooms[0], 20),
            (setup.rooms[1], 20),
        ]

        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: "25.0", ATTR_EXTRACT_AIRFLOW: 25.0},
            target={ATTR_DEVICE_ID: gateway_id, "exclude": {ATTR_DEVICE_ID: unit_2_id}},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 25)
        assert setup.write_level.await_args is not None
        assert type(setup.write_level.await_args.args[1]) is int

    async def test_area_target_with_gateway_only_controls_units_in_that_area(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain", "s_plain")
        area_reg = ar.async_get(hass)
        dev_reg = dr.async_get(hass)
        utility = area_reg.async_create("Utility Room")
        hallway = area_reg.async_create("Hallway")
        bedroom = area_reg.async_create("Bedroom")

        gateway_id = _gateway_device_id(hass, setup.entry_id)
        unit_1_id = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, setup.entry_id, "unit_2")
        dev_reg.async_update_device(gateway_id, area_id=utility.id)
        dev_reg.async_update_device(unit_1_id, area_id=hallway.id)
        dev_reg.async_update_device(unit_2_id, area_id=bedroom.id)

        # Area containing only the gateway device has no ventilation units.
        with pytest.raises(ServiceValidationError) as gateway_area_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_AREA_ID: utility.id},
                blocking=True,
            )
        _assert_ha_error(gateway_area_err.value, "no_valid_units")
        setup.write_level.assert_not_awaited()

        # Gateway sharing Hallway with Unit 1 must not spill over to Unit 2 in Bedroom.
        dev_reg.async_update_device(gateway_id, area_id=hallway.id)
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
            target={ATTR_AREA_ID: hallway.id},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 30)

    async def test_resolves_entity_all_floor_label_and_entity_exclusions(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        # entity_id="all" rejects cleanly when no config entry is loaded.
        assert await async_setup_component(hass, DOMAIN, {})
        with pytest.raises(ServiceValidationError) as empty_all_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 25, ATTR_EXTRACT_AIRFLOW: 25},
                target={ATTR_ENTITY_ID: ENTITY_MATCH_ALL},
                blocking=True,
            )
        _assert_ha_error(empty_all_err.value, "no_valid_units")

        setup = await setup_units("ii_plain", "s_plain")
        dev_reg = dr.async_get(hass)
        ent_reg = er.async_get(hass)
        area_reg = ar.async_get(hass)
        floor_reg = fr.async_get(hass)
        label_reg = lr.async_get(hass)

        gateway_id = _gateway_device_id(hass, setup.entry_id)
        unit_1_id = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, setup.entry_id, "unit_2")
        unit_1_supply = _entity_id(hass, Platform.FAN, setup.entry_id, "unit_1", "supply_level")
        unit_2_supply = _entity_id(hass, Platform.FAN, setup.entry_id, "unit_2", "supply_level")
        unit_1_sensor = _entity_id(
            hass, Platform.SENSOR, setup.entry_id, "unit_1", "exhaust_temperature"
        )

        upstairs = floor_reg.async_create("Upstairs")
        utility = area_reg.async_create("Utility")
        bedroom = area_reg.async_create("Bedroom", floor_id=upstairs.floor_id)
        hallway = area_reg.async_create("Hallway")
        dev_reg.async_update_device(gateway_id, area_id=utility.id)
        dev_reg.async_update_device(unit_1_id, area_id=hallway.id)
        dev_reg.async_update_device(unit_2_id, area_id=bedroom.id)

        night_label = label_reg.async_create("Night")
        silent_label = label_reg.async_create("Silent")
        gw_label = label_reg.async_create("Gateway Only")
        dev_reg.async_update_device(gateway_id, labels={gw_label.label_id})
        ent_reg.async_update_entity(unit_1_supply, labels={night_label.label_id})
        ent_reg.async_update_entity(unit_2_supply, labels={silent_label.label_id})

        # entity_id="all" targets every active unit, and excluding an area containing only
        # the gateway does not spill over to units in other areas.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 25, ATTR_EXTRACT_AIRFLOW: 25},
            target={ATTR_ENTITY_ID: ENTITY_MATCH_ALL, "exclude": {ATTR_AREA_ID: utility.id}},
            blocking=True,
        )
        assert [c.args for c in setup.write_level.await_args_list] == [
            (setup.rooms[0], 25),
            (setup.rooms[1], 25),
        ]

        # Excluding a Meltem fan entity works across gateway, area, and entity_id="all" targets.
        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
            target={ATTR_DEVICE_ID: gateway_id, "exclude": {ATTR_ENTITY_ID: unit_2_supply}},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 30)

        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
            target={
                ATTR_ENTITY_ID: ENTITY_MATCH_ALL,
                "exclude": {ATTR_LABEL_ID: silent_label.label_id},
            },
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 30)

        # Excluding a unit's fan entity while targeting its area excludes that unit.
        setup.write_level.reset_mock()
        with pytest.raises(ServiceValidationError) as excluded_area_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_AREA_ID: hallway.id, "exclude": {ATTR_ENTITY_ID: unit_1_supply}},
                blocking=True,
            )
        _assert_ha_error(excluded_area_err.value, "no_valid_units")
        setup.write_level.assert_not_awaited()

        # Excluding a non-fan entity (e.g. temperature sensor) does not exclude the unit.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 22, ATTR_EXTRACT_AIRFLOW: 22},
            target={ATTR_DEVICE_ID: unit_1_id, "exclude": {ATTR_ENTITY_ID: unit_1_sensor}},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 22)

        # Floor targeting resolves areas on that floor; label targeting resolves labeled fan
        # entities; labeling only the gateway does not spill over to units.
        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 28, ATTR_EXTRACT_AIRFLOW: 28},
            target={ATTR_FLOOR_ID: upstairs.floor_id},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[1], 28)

        setup.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 26, ATTR_EXTRACT_AIRFLOW: 26},
            target={ATTR_LABEL_ID: night_label.label_id},
            blocking=True,
        )
        setup.write_level.assert_awaited_once_with(setup.rooms[0], 26)

        setup.write_level.reset_mock()
        with pytest.raises(ServiceValidationError) as gw_label_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 26, ATTR_EXTRACT_AIRFLOW: 26},
                target={ATTR_LABEL_ID: gw_label.label_id},
                blocking=True,
            )
        _assert_ha_error(gw_label_err.value, "no_valid_units")

        # Explicitly excluding the gateway device excludes its units.
        with pytest.raises(ServiceValidationError) as excluded_gw_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 26, ATTR_EXTRACT_AIRFLOW: 26},
                target={ATTR_DEVICE_ID: unit_1_id, "exclude": {ATTR_DEVICE_ID: gateway_id}},
                blocking=True,
            )
        _assert_ha_error(excluded_gw_err.value, "no_valid_units")
        setup.write_level.assert_not_awaited()

    async def test_multi_entry_isolation_for_airflow_and_cross_ventilation(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        gw1 = await setup_units(
            rooms=[
                {
                    "key": "unit_1",
                    "name": "Downstairs",
                    "slave": 2,
                    "profile": "ii_plain",
                    "preview": "ID 1 | basic",
                }
            ],
            port="/dev/serial/by-id/usb-gw-1",
            entry_id="multi-gw-1",
        )
        gw2 = await setup_units(
            rooms=[
                {
                    "key": "unit_1",
                    "name": "Upstairs",
                    "slave": 2,
                    "profile": "ii_plain",
                    "preview": "ID 2 | basic",
                }
            ],
            port="/dev/serial/by-id/usb-gw-2",
            entry_id="multi-gw-2",
        )
        gw1_id = _gateway_device_id(hass, gw1.entry_id)
        u1_gw1 = _unit_device_id(hass, gw1.entry_id, "unit_1")
        u1_gw2 = _unit_device_id(hass, gw2.entry_id, "unit_1")

        # Gateway target stays scoped to that config entry.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
            target={ATTR_DEVICE_ID: gw1_id},
            blocking=True,
        )
        gw1.write_level.assert_awaited_once_with(gw1.rooms[0], 30)
        gw2.write_level.assert_not_awaited()

        # entity_id="all" excluding gateway 1 writes only to gateway 2.
        gw1.write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 35, ATTR_EXTRACT_AIRFLOW: 35},
            target={ATTR_ENTITY_ID: ENTITY_MATCH_ALL, "exclude": {ATTR_DEVICE_ID: gw1_id}},
            blocking=True,
        )
        gw1.write_level.assert_not_awaited()
        gw2.write_level.assert_awaited_once_with(gw2.rooms[0], 35)

        # Identical room keys ("unit_1") on distinct gateways do not collide in cross-ventilation.
        _mark_units_online(gw1)
        _mark_units_online(gw2)
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [u1_gw1],
                ATTR_EXTRACT_DEVICES: [u1_gw2],
                ATTR_AIRFLOW: 40,
            },
            blocking=True,
        )
        gw1.write_unbalanced.assert_awaited_once_with(gw1.rooms[0], 40, 0)
        gw2.write_unbalanced.assert_awaited_once_with(gw2.rooms[0], 0, 40)

    async def test_set_airflow_blocks_split_writes_during_frost_protection_but_allows_balanced(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain", "ii_plain")
        unit_1_id = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, setup.entry_id, "unit_2")
        now = dt_util.utcnow()
        frost_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            frost_protection_active=True,
        ).with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                consecutive_failures=0,
            ),
        )
        _mark_units_online(setup, overrides={"unit_2": frost_state})

        # Split write across [unit_1, unit_2] is rejected before writing to unit_1.
        with pytest.raises(ServiceValidationError) as split_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 50, ATTR_EXTRACT_AIRFLOW: 20},
                target={ATTR_DEVICE_ID: [unit_1_id, unit_2_id]},
                blocking=True,
            )
        _assert_ha_error(
            split_err.value,
            "cross_ventilation_frost_protection",
            {"unit": "Meltem Modbus Unit 2"},
        )
        setup.write_unbalanced.assert_not_awaited()
        setup.write_level.assert_not_awaited()

        # Fail-safe: stale status group with frost_protection_active=True still blocks split writes.
        stale_frost = frost_state.with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                consecutive_failures=READ_FAILURE_THRESHOLD,
                last_error="timeout",
                last_error_timed_out=True,
            ),
        )
        _mark_units_online(setup, overrides={"unit_2": stale_frost})
        with pytest.raises(ServiceValidationError) as stale_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 40, ATTR_EXTRACT_AIRFLOW: 0},
                target={ATTR_DEVICE_ID: unit_2_id},
                blocking=True,
            )
        _assert_ha_error(
            stale_err.value,
            "cross_ventilation_frost_protection",
            {"unit": "Meltem Modbus Unit 2"},
        )
        setup.write_unbalanced.assert_not_awaited()

        # Balanced airflow and 0/0 off remain allowed while frost protection is active.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
            target={ATTR_DEVICE_ID: unit_2_id},
            blocking=True,
        )
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 0, ATTR_EXTRACT_AIRFLOW: 0},
            target={ATTR_DEVICE_ID: unit_2_id},
            blocking=True,
        )
        assert [c.args for c in setup.write_level.await_args_list] == [
            (setup.rooms[1], 30),
            (setup.rooms[1], 0),
        ]

    async def test_validates_targets_and_profile_maximum_before_writing(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain", "s_plain")
        unit_1_id = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, setup.entry_id, "unit_2")

        with pytest.raises(ServiceValidationError) as missing_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                blocking=True,
            )
        _assert_ha_error(missing_err.value, "no_valid_units")

        with pytest.raises(ServiceValidationError) as unknown_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: "non-existent-device"},
                blocking=True,
            )
        _assert_ha_error(unknown_err.value, "no_valid_units")

        # Negative airflow is rejected cleanly with airflow_out_of_range.
        with pytest.raises(ServiceValidationError) as neg_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: -1, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: unit_1_id},
                blocking=True,
            )
        _assert_ha_error(
            neg_err.value,
            "airflow_out_of_range",
            {
                "unit": "Meltem Modbus Unit 1",
                "minimum": "0",
                "maximum": "100",
                "value": "-1",
            },
        )

        # M-WRG-S max airflow is 97 m³/h: out-of-range supply or extract airflow must fail
        # before writing to Unit 1 too.
        with pytest.raises(ServiceValidationError) as supply_range_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 100, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: [unit_1_id, unit_2_id]},
                blocking=True,
            )
        _assert_ha_error(
            supply_range_err.value,
            "airflow_out_of_range",
            {
                "unit": "Meltem Modbus Unit 2",
                "minimum": "0",
                "maximum": "97",
                "value": "100",
            },
        )

        with pytest.raises(ServiceValidationError) as extract_range_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 98},
                target={ATTR_DEVICE_ID: [unit_1_id, unit_2_id]},
                blocking=True,
            )
        _assert_ha_error(
            extract_range_err.value,
            "airflow_out_of_range",
            {
                "unit": "Meltem Modbus Unit 2",
                "minimum": "0",
                "maximum": "97",
                "value": "98",
            },
        )

        for bad_airflow in (
            True,
            False,
            35.9,
            "35.9",
            float("inf"),
            float("-inf"),
            float("nan"),
            "abc",
            None,
        ):
            with pytest.raises(vol.Invalid):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SET_AIRFLOW,
                    {ATTR_SUPPLY_AIRFLOW: bad_airflow, ATTR_EXTRACT_AIRFLOW: 30},
                    target={ATTR_DEVICE_ID: unit_1_id},
                    blocking=True,
                )

        # Non-fan entities do not resolve to fan targets.
        sensor_entity_id = _entity_id(
            hass, Platform.SENSOR, setup.entry_id, "unit_1", "exhaust_temperature"
        )
        with pytest.raises(ServiceValidationError) as non_fan_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_ENTITY_ID: sensor_entity_id},
                blocking=True,
            )
        _assert_ha_error(non_fan_err.value, "no_valid_units")

        # Unloaded entries are ignored and rejected cleanly.
        assert await hass.config_entries.async_unload(setup.entry_id)
        with pytest.raises(ServiceValidationError) as unloaded_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: unit_1_id},
                blocking=True,
            )
        _assert_ha_error(unloaded_err.value, "no_valid_units")
        setup.write_level.assert_not_awaited()
        setup.write_unbalanced.assert_not_awaited()


class TestSetCrossVentilationService:
    async def test_balances_airflow_across_unequal_unit_groups(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain", "ii_plain", "ii_plain", "ii_plain", "ii_plain")
        _mark_units_online(setup)
        ids = [_unit_device_id(hass, setup.entry_id, f"unit_{i}") for i in range(1, 6)]

        # 3 supply units and 2 extract units at 35 m³/h -> 105 m³/h per side (35*3 vs 53+52).
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [ids[0], ids[1], ids[2], ids[0]],
                ATTR_EXTRACT_DEVICES: [ids[3], ids[4]],
                ATTR_AIRFLOW: 35,
            },
            blocking=True,
        )
        assert [c.args for c in setup.write_unbalanced.await_args_list] == [
            (setup.rooms[0], 35, 0),
            (setup.rooms[1], 35, 0),
            (setup.rooms[2], 35, 0),
            (setup.rooms[3], 0, 53),
            (setup.rooms[4], 0, 52),
        ]
        setup.write_level.assert_not_awaited()

        # With balance_airflow=False each unit runs at the requested per-unit airflow.
        setup.write_unbalanced.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [ids[0], ids[1]],
                ATTR_EXTRACT_DEVICES: [ids[3]],
                ATTR_AIRFLOW: 40,
                ATTR_BALANCE_AIRFLOW: False,
            },
            blocking=True,
        )
        assert [c.args for c in setup.write_unbalanced.await_args_list] == [
            (setup.rooms[0], 40, 0),
            (setup.rooms[1], 40, 0),
            (setup.rooms[3], 0, 40),
        ]
        setup.write_level.assert_not_awaited()

    async def test_rejects_invalid_overlapping_excessive_or_frost_protected_units(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain", "ii_plain", "ii_plain")
        _mark_units_online(setup)
        ids = [_unit_device_id(hass, setup.entry_id, f"unit_{i}") for i in range(1, 4)]
        gateway_id = _gateway_device_id(hass, setup.entry_id)

        with pytest.raises(ServiceValidationError) as empty_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {ATTR_SUPPLY_DEVICES: [], ATTR_EXTRACT_DEVICES: [ids[1]], ATTR_AIRFLOW: 40},
                blocking=True,
            )
        _assert_ha_error(empty_err.value, "no_valid_units")

        for bad_id, expected_label in (
            ("missing-device", "missing-device"),
            (gateway_id, GATEWAY_NAME),
        ):
            with pytest.raises(ServiceValidationError) as bad_dev_err:
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SET_CROSS_VENTILATION,
                    {
                        ATTR_SUPPLY_DEVICES: [bad_id],
                        ATTR_EXTRACT_DEVICES: [ids[1]],
                        ATTR_AIRFLOW: 40,
                    },
                    blocking=True,
                )
            _assert_ha_error(bad_dev_err.value, "invalid_unit_device", {"device": expected_label})

        with pytest.raises(ServiceValidationError) as overlap_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[0], ids[1]],
                    ATTR_AIRFLOW: 40,
                },
                blocking=True,
            )
        _assert_ha_error(
            overlap_err.value,
            "overlapping_cross_ventilation_units",
            {"unit": "Meltem Modbus Unit 1"},
        )

        with pytest.raises(ServiceValidationError) as zero_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[1]],
                    ATTR_AIRFLOW: 0,
                },
                blocking=True,
            )
        _assert_ha_error(
            zero_err.value,
            "airflow_out_of_range",
            {
                "unit": "Meltem Modbus Unit 1",
                "minimum": "1",
                "maximum": "100",
                "value": "0",
            },
        )

        # 2 supply units at 60 m³/h = 120 m³/h exceeds 1 extract unit's 100 m³/h limit.
        with pytest.raises(ServiceValidationError) as overflow_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0], ids[1]],
                    ATTR_EXTRACT_DEVICES: [ids[2]],
                    ATTR_AIRFLOW: 60,
                },
                blocking=True,
            )
        _assert_ha_error(
            overflow_err.value,
            "airflow_out_of_range",
            {
                "unit": "Meltem Modbus Unit 3",
                "minimum": "1",
                "maximum": "100",
                "value": "120",
            },
        )

        # Active frost protection blocks cross ventilation before any write is sent,
        # including after transient or repeated status-read failures (fail-safe).
        now = dt_util.utcnow()
        frost_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, frost_protection_active=True),
            "flow",
        ).with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                consecutive_failures=1,
                last_error="transient timeout",
                last_error_timed_out=True,
            ),
        )
        _mark_units_online(setup, overrides={"unit_2": frost_state})
        assert not setup.coordinator.read_group_fresh("unit_2", "status")
        assert setup.coordinator.read_group_available("unit_2", "status")
        with pytest.raises(ServiceValidationError) as frost_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[1]],
                    ATTR_AIRFLOW: 40,
                },
                blocking=True,
            )
        _assert_ha_error(
            frost_err.value,
            "cross_ventilation_frost_protection",
            {"unit": "Meltem Modbus Unit 2"},
        )
        setup.write_unbalanced.assert_not_awaited()
        setup.write_level.assert_not_awaited()

        # Fail-safe: stale status with frost_protection_active=True still blocks cross-ventilation.
        stale_frost_state = frost_state.with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                consecutive_failures=READ_FAILURE_THRESHOLD,
                last_error="repeated timeout",
                last_error_timed_out=True,
            ),
        )
        _mark_units_online(setup, overrides={"unit_2": stale_frost_state})
        assert not setup.coordinator.read_group_available("unit_2", "status")
        with pytest.raises(ServiceValidationError) as stale_frost_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[1]],
                    ATTR_AIRFLOW: 40,
                },
                blocking=True,
            )
        _assert_ha_error(
            stale_frost_err.value,
            "cross_ventilation_frost_protection",
            {"unit": "Meltem Modbus Unit 2"},
        )
        setup.write_unbalanced.assert_not_awaited()

        # Offline unit pre-check blocks cross-ventilation before writing any unit.
        _mark_units_online(setup, overrides={"unit_2": EMPTY_ROOM_STATE})
        assert not setup.coordinator.room_available("unit_2")
        with pytest.raises(ServiceValidationError) as offline_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[1]],
                    ATTR_AIRFLOW: 40,
                },
                blocking=True,
            )
        _assert_ha_error(
            offline_err.value,
            "invalid_unit_device",
            {"device": "Meltem Modbus Unit 2"},
        )
        setup.write_unbalanced.assert_not_awaited()

        # Unhealthy coordinator (last_update_success=False) also blocks before any write.
        _mark_units_online(setup)
        setup.coordinator.last_update_success = False
        with pytest.raises(ServiceValidationError) as outage_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[1]],
                    ATTR_AIRFLOW: 40,
                },
                blocking=True,
            )
        _assert_ha_error(
            outage_err.value,
            "invalid_unit_device",
            {"device": "Meltem Modbus Unit 1"},
        )
        setup.write_unbalanced.assert_not_awaited()

        # Once units are online and frost protection clears, cross-ventilation proceeds.
        _mark_units_online(setup)
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [ids[0]],
                ATTR_EXTRACT_DEVICES: [ids[1]],
                ATTR_AIRFLOW: 40,
            },
            blocking=True,
        )
        assert [c.args for c in setup.write_unbalanced.await_args_list] == [
            (setup.rooms[0], 40, 0),
            (setup.rooms[1], 0, 40),
        ]

    async def test_mixed_model_remainder_distribution_is_order_independent(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("s_plain", "ii_plain", "ii_plain", "ii_plain", "ii_plain")
        _mark_units_online(setup)
        ids = [_unit_device_id(hass, setup.entry_id, f"unit_{i}") for i in range(1, 6)]

        # 3 extract units at 65 m³/h = 195 m³/h across [M-WRG-S (max 97), M-WRG-II (max 100)]:
        # remainder +1 goes to the M-WRG-II unit regardless of device selection order.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [ids[0], ids[1]],
                ATTR_EXTRACT_DEVICES: [ids[2], ids[3], ids[4]],
                ATTR_AIRFLOW: 65,
            },
            blocking=True,
        )
        assert [c.args for c in setup.write_unbalanced.await_args_list] == [
            (setup.rooms[0], 97, 0),
            (setup.rooms[1], 98, 0),
            (setup.rooms[2], 0, 65),
            (setup.rooms[3], 0, 65),
            (setup.rooms[4], 0, 65),
        ]

        setup.write_unbalanced.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [ids[1], ids[0]],
                ATTR_EXTRACT_DEVICES: [ids[2], ids[3], ids[4]],
                ATTR_AIRFLOW: 65,
            },
            blocking=True,
        )
        assert [c.args for c in setup.write_unbalanced.await_args_list] == [
            (setup.rooms[1], 98, 0),
            (setup.rooms[0], 97, 0),
            (setup.rooms[2], 0, 65),
            (setup.rooms[3], 0, 65),
            (setup.rooms[4], 0, 65),
        ]
        setup.write_level.assert_not_awaited()

    async def test_non_meltem_and_unloaded_devices_are_ignored(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_plain")
        unit_1_id = _unit_device_id(hass, setup.entry_id, "unit_1")
        foreign_entry = MockConfigEntry(domain="other_domain", title="Other")
        foreign_entry.add_to_hass(hass)
        device_registry = dr.async_get(hass)
        foreign_device = device_registry.async_get_or_create(
            config_entry_id=foreign_entry.entry_id,
            identifiers={("other_domain", "dev-1")},
            name="Other Device",
        )
        non_meltem_on_entry = device_registry.async_get_or_create(
            config_entry_id=setup.entry_id,
            identifiers={("other_domain", "not-meltem")},
            name="Non-Meltem Identifier",
        )

        # Public service actions reject foreign and non-Meltem devices cleanly.
        for bad_device, expected_name in (
            (foreign_device, "Other Device"),
            (non_meltem_on_entry, "Non-Meltem Identifier"),
        ):
            with pytest.raises(ServiceValidationError) as airflow_err:
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SET_AIRFLOW,
                    {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                    target={ATTR_DEVICE_ID: bad_device.id},
                    blocking=True,
                )
            _assert_ha_error(airflow_err.value, "no_valid_units")

            with pytest.raises(ServiceValidationError) as cross_err:
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SET_CROSS_VENTILATION,
                    {
                        ATTR_SUPPLY_DEVICES: [bad_device.id],
                        ATTR_EXTRACT_DEVICES: [unit_1_id],
                        ATTR_AIRFLOW: 30,
                    },
                    blocking=True,
                )
            _assert_ha_error(cross_err.value, "invalid_unit_device", {"device": expected_name})

        setup.write_level.assert_not_awaited()
        setup.write_unbalanced.assert_not_awaited()

        # Defensive helper paths: a device lacking config_entry_id and a loaded entry
        # missing runtime_data both resolve to no coordinator/unit.
        from custom_components.meltem_ventilation.services import (
            _loaded_coordinators,
            _unit_for_device,
        )

        coordinators = _loaded_coordinators(hass)
        assert _unit_for_device(foreign_device, coordinators) is None
        assert _unit_for_device(non_meltem_on_entry, coordinators) is None

        orphan = cast(
            dr.DeviceEntry,
            SimpleNamespace(config_entry_id=None, identifiers={room_identifier("unit_1")}),
        )
        assert _unit_for_device(orphan, coordinators) is None

        saved_runtime = setup.entry.runtime_data
        delattr(setup.entry, "runtime_data")
        try:
            assert _loaded_coordinators(hass) == {}
        finally:
            setup.entry.runtime_data = saved_runtime

    async def test_partial_write_failure_lists_already_updated_units(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        setup = await setup_units("ii_plain", "ii_plain", "ii_plain")
        _mark_units_online(setup, supply=25, extract=25)
        ids = [_unit_device_id(hass, setup.entry_id, f"unit_{i}") for i in (1, 2, 3)]

        coord_stub = create_autospec(MeltemDataUpdateCoordinator, instance=True)
        assert isinstance(coord_stub.async_set_airflow, AsyncMock)
        mock_set_airflow = coord_stub.async_set_airflow
        monkeypatch.setattr(setup.coordinator, "async_set_airflow", mock_set_airflow)

        async def _fail_on(
            failing_rooms: set[str], room_key: str, _supply: int, _extract: int
        ) -> None:
            if room_key in failing_rooms:
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="write_failed",
                    translation_placeholders={"unit": f"Unit {room_key[-1]}"},
                )

        # Cross-ventilation failure on unit_2 rolls back unit_1 to its pre-write 25/25 airflow.
        mock_set_airflow.side_effect = partial(_fail_on, {"unit_2"})
        with pytest.raises(HomeAssistantError) as reverted_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0], ids[1]],
                    ATTR_EXTRACT_DEVICES: [ids[2]],
                    ATTR_AIRFLOW: 30,
                },
                blocking=True,
            )
        _assert_ha_error(reverted_err.value, "write_failed", {"unit": "Unit 2"})
        assert mock_set_airflow.await_args_list == [
            call("unit_1", 30, 0),
            call("unit_2", 30, 0),
            call("unit_1", 25, 25),
        ]

        # When rollback itself fails on unit_1, partial_write_failed reports unreverted unit_1.
        mock_set_airflow.reset_mock()
        unit_1_calls = 0

        async def _fail_unit3_and_unit1_rollback(room_key: str, _s: int, _e: int) -> None:
            nonlocal unit_1_calls
            if room_key == "unit_1":
                unit_1_calls += 1
                if unit_1_calls == 2:
                    raise HomeAssistantError("rollback failed")
            if room_key == "unit_3":
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="write_failed",
                    translation_placeholders={"unit": "Unit 3"},
                )

        # Give unit_2 unknown flow levels so rollback falls back safely to (0, 0).
        _mark_units_online(
            setup,
            supply=25,
            extract=25,
            overrides={
                "unit_2": with_fresh_read_groups(
                    RoomState(
                        extract_air_temperature=21.0,
                        operation_mode=OPERATION_MODE_MANUAL,
                        frost_protection_active=False,
                    ),
                    "flow",
                    "status",
                )
            },
        )
        mock_set_airflow.side_effect = _fail_unit3_and_unit1_rollback
        with pytest.raises(HomeAssistantError) as third_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0], ids[1]],
                    ATTR_EXTRACT_DEVICES: [ids[2]],
                    ATTR_AIRFLOW: 30,
                },
                blocking=True,
            )
        _assert_ha_error(
            third_err.value,
            "partial_write_failed",
            {
                "unit": "Meltem Modbus Unit 3",
                "updated_units": "Meltem Modbus Unit 1",
            },
        )
        assert isinstance(third_err.value.__cause__, HomeAssistantError)
        _assert_ha_error(third_err.value.__cause__, "write_failed", {"unit": "Unit 3"})
        assert mock_set_airflow.await_args_list == [
            call("unit_1", 30, 0),
            call("unit_2", 30, 0),
            call("unit_3", 0, 60),
            call("unit_2", 0, 0),
            call("unit_1", 25, 25),
        ]

        # Failure on the very first cross-ventilation unit re-raises directly without rollback.
        mock_set_airflow.reset_mock()
        mock_set_airflow.side_effect = partial(_fail_on, {"unit_1"})
        with pytest.raises(HomeAssistantError) as first_cv_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [ids[0]],
                    ATTR_EXTRACT_DEVICES: [ids[1]],
                    ATTR_AIRFLOW: 30,
                },
                blocking=True,
            )
        _assert_ha_error(first_cv_err.value, "write_failed", {"unit": "Unit 1"})
        assert mock_set_airflow.await_args_list == [call("unit_1", 30, 0)]

        # set_airflow partial failure lists already-updated units; first-unit failure re-raises.
        mock_set_airflow.reset_mock()
        mock_set_airflow.side_effect = partial(_fail_on, {"unit_2"})
        with pytest.raises(HomeAssistantError) as airflow_partial_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: [ids[0], ids[1]]},
                blocking=True,
            )
        _assert_ha_error(
            airflow_partial_err.value,
            "partial_write_failed",
            {
                "unit": "Meltem Modbus Unit 2",
                "updated_units": "Meltem Modbus Unit 1",
            },
        )
        assert mock_set_airflow.await_args_list == [
            call("unit_1", 30, 30),
            call("unit_2", 30, 30),
        ]

        mock_set_airflow.reset_mock()
        mock_set_airflow.side_effect = partial(_fail_on, {"unit_1"})
        with pytest.raises(HomeAssistantError) as first_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: [ids[0], ids[1]]},
                blocking=True,
            )

        _assert_ha_error(first_err.value, "write_failed", {"unit": "Unit 1"})
        assert mock_set_airflow.await_args_list == [call("unit_1", 30, 30)]


class TestExportDashboardConfigService:
    async def test_exports_yaml_json_and_single_views_without_modbus_io(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        # Works cleanly even before any config entry is loaded, defaulting to hass language.
        assert await async_setup_component(hass, DOMAIN, {})
        assert hass.services.has_service(DOMAIN, SERVICE_EXPORT_DASHBOARD_CONFIG)
        empty_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {},
            blocking=True,
            return_response=True,
        )
        assert isinstance(empty_res, dict)
        assert empty_res["format"] == "yaml"
        assert empty_res["language"] == "en"
        assert empty_res["filename"] == "meltem-ventilation-dashboard.yaml"
        assert isinstance(empty_res["content"], str)
        assert yaml.safe_load(empty_res["content"]) == empty_res["config"]

        # Omitting ATTR_LANGUAGE normalizes hass.config.language (e.g. de-DE -> de).
        monkeypatch.setattr(hass.config, "language", "de-DE")
        fallback_de = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {},
            blocking=True,
            return_response=True,
        )
        assert isinstance(fallback_de, dict)
        assert fallback_de["language"] == "de"
        fallback_cfg = fallback_de["config"]
        assert isinstance(fallback_cfg, dict)
        assert fallback_cfg["title"] == "Meltem Lüftung"
        monkeypatch.setattr(hass.config, "language", "en")

        # Exporting view="room" before any entry is loaded rejects cleanly.
        with pytest.raises(ServiceValidationError) as no_entry_room_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_EXPORT_DASHBOARD_CONFIG,
                {ATTR_VIEW: "room"},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(no_entry_room_err.value, "no_valid_units")

        # With loaded units, exports full dashboard in YAML & JSON and individual views cleanly.
        setup = await setup_units("ii_fc", "s_plain")

        full_de = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_FORMAT: "yaml", ATTR_LANGUAGE: "de"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(full_de, dict)
        assert full_de["format"] == "yaml"
        assert full_de["language"] == "de"
        assert full_de["filename"] == "meltem-ventilation-dashboard.yaml"
        full_cfg = full_de["config"]
        assert isinstance(full_cfg, dict)
        assert full_cfg["title"] == "Meltem Lüftung"
        raw_views = full_cfg["views"]
        assert isinstance(raw_views, list)
        view_paths = [v["path"] for v in raw_views if isinstance(v, dict)]
        assert {
            "overview",
            "cross-ventilation",
            "climate",
            "maintenance",
            "room-unit-1",
            "room-unit-2",
        }.issubset(view_paths)
        assert isinstance(full_de["content"], str)
        assert yaml.safe_load(full_de["content"]) == full_cfg

        room_json = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_FORMAT: "json", ATTR_LANGUAGE: "en", ATTR_VIEW: "room", ATTR_UNIT: "unit_1"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(room_json, dict)
        assert room_json["format"] == "json"
        assert room_json["language"] == "en"
        assert room_json["filename"] == "meltem-ventilation-room-unit-1.json"
        assert isinstance(room_json["content"], str)
        room_cfg = room_json["config"]
        assert isinstance(room_cfg, dict)
        assert json.loads(room_json["content"]) == room_cfg
        assert room_cfg["path"] == "room-unit-1"
        assert "subview" not in room_cfg
        assert room_cfg["show_icon_and_title"] is True

        maint_yaml = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_VIEW: "maintenance", ATTR_LANGUAGE: "en"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(maint_yaml, dict)
        assert maint_yaml["format"] == "yaml"
        assert maint_yaml["language"] == "en"
        assert maint_yaml["filename"] == "meltem-ventilation-maintenance.yaml"
        assert isinstance(maint_yaml["content"], str)
        maint_cfg = maint_yaml["config"]
        assert isinstance(maint_cfg, dict)
        assert maint_cfg["path"] == "maintenance"
        assert yaml.safe_load(maint_yaml["content"]) == maint_cfg

        # Unknown or omitted room on view="room" raises ServiceValidationError instead of
        # silently exporting the overview with a bogus room filename.
        for bad_room_data in ({ATTR_VIEW: "room"}, {ATTR_VIEW: "room", ATTR_UNIT: "nonexistent"}):
            with pytest.raises(ServiceValidationError) as missing_room_err:
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_EXPORT_DASHBOARD_CONFIG,
                    bad_room_data,
                    blocking=True,
                    return_response=True,
                )
            _assert_ha_error(missing_room_err.value, "no_valid_units")

        for invalid_data in ({ATTR_FORMAT: "xml"}, {ATTR_VIEW: "unknown"}):
            with pytest.raises(vol.Invalid):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_EXPORT_DASHBOARD_CONFIG,
                    invalid_data,
                    blocking=True,
                    return_response=True,
                )

        # Zero Modbus reads or writes triggered by dashboard exports.
        setup.read_room.assert_not_awaited()
        setup.write_level.assert_not_awaited()
        setup.write_unbalanced.assert_not_awaited()

    async def test_export_dashboard_config_resolves_room_on_second_gateway(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        gw1 = await setup_units(
            rooms=[
                {
                    "key": "unit_1",
                    "name": "Downstairs Living",
                    "slave": 2,
                    "profile": "ii_fc",
                    "preview": "ID 1 | basic",
                }
            ],
            port="/dev/serial/by-id/usb-gw-1",
            entry_id="export-gw-1",
        )
        gw2 = await setup_units(
            rooms=[
                {
                    "key": "unit_1",
                    "name": "Upstairs Studio",
                    "slave": 2,
                    "profile": "ii_f",
                    "preview": "ID 2 | basic",
                }
            ],
            port="/dev/serial/by-id/usb-gw-2",
            entry_id="export-gw-2",
        )

        res = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {
                ATTR_FORMAT: "json",
                ATTR_LANGUAGE: "en",
                ATTR_VIEW: "room",
                ATTR_UNIT: "Upstairs Studio",
            },
            blocking=True,
            return_response=True,
        )
        assert isinstance(res, dict)
        cfg = res["config"]
        assert isinstance(cfg, dict)
        assert cfg["title"] == "Meltem Modbus Upstairs Studio"
        assert cfg["path"] == "room-unit-1"
        assert res["filename"] == "meltem-ventilation-room-unit-1.json"
        assert isinstance(res["content"], str)
        assert json.loads(res["content"]) == cfg

        # Device ID (as emitted by the UI device selector) also resolves the second gateway's room.
        u1_gw2 = _unit_device_id(hass, gw2.entry_id, "unit_1")
        res_by_device = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {
                ATTR_FORMAT: "json",
                ATTR_LANGUAGE: "en",
                ATTR_VIEW: "room",
                ATTR_UNIT: u1_gw2,
            },
            blocking=True,
            return_response=True,
        )
        assert res_by_device == res
        gw1.read_room.assert_not_awaited()
        gw2.read_room.assert_not_awaited()

    async def test_export_dashboard_config_disambiguates_colliding_room_filenames(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units(
            rooms=[
                {
                    "key": "bath_1",
                    "name": "Bath North",
                    "slave": 2,
                    "profile": "ii_f",
                    "preview": "ID 1 | basic",
                },
                {
                    "key": "bath-1",
                    "name": "Bath South",
                    "slave": 3,
                    "profile": "ii_f",
                    "preview": "ID 2 | basic",
                },
            ],
            entry_id="export-collide",
        )

        res = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_FORMAT: "json", ATTR_VIEW: "room", ATTR_UNIT: "bath-1"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(res, dict)
        cfg = res["config"]
        assert isinstance(cfg, dict)
        assert cfg["path"] == "room-bath-1-3"
        assert res["filename"] == "meltem-ventilation-room-bath-1-3.json"
        assert isinstance(res["content"], str)
        assert json.loads(res["content"]) == cfg
        setup.read_room.assert_not_awaited()

        dev_cfg_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_FORMAT: "json", ATTR_VIEW: "device-config"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(dev_cfg_res, dict)
        dev_cfg = dev_cfg_res["config"]
        assert isinstance(dev_cfg, dict)
        assert dev_cfg["path"] == "device-config"
        assert dev_cfg_res["filename"] == "meltem-ventilation-device-config.json"
        setup.read_room.assert_not_awaited()


class TestRunSelfTestService:
    @staticmethod
    def _wire_fast_self_test(
        setup: _ServiceEntry,
        monkeypatch: pytest.MonkeyPatch,
        *,
        fail_restore_error: str | None = None,
    ) -> None:
        """Configure instant self-test execution backed by simulated room airflow."""

        flows: dict[str, tuple[int, int]] = {room.key: (35, 35) for room in setup.rooms}
        initial_states = {
            room.key: with_fresh_read_groups(
                RoomState(
                    supply_air_flow=35,
                    extract_air_flow=35,
                    operation_mode=OPERATION_MODE_MANUAL,
                    frost_protection_active=False,
                    error_status=False,
                    device_fault=False,
                    intensive_active=False,
                ),
                "flow",
                "flow_control",
                "status",
            )
            for room in setup.rooms
        }
        setup.coordinator.async_set_updated_data(initial_states)
        setup.coordinator.self_test._initial_settle_seconds = 0.0
        setup.coordinator.self_test._poll_interval_seconds = 0.0
        setup.coordinator.self_test._step_timeout_seconds = 1.0

        async def _fake_set_airflow(room_key: str, supply: int, extract: int) -> None:
            if fail_restore_error is not None and (supply, extract) == (35, 35):
                raise MeltemModbusError(fail_restore_error)
            flows[room_key] = (supply, extract)

        async def _fake_refresh(room_key: str) -> RoomState | None:
            supply, extract = flows[room_key]
            refreshed = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=supply,
                    extract_air_flow=extract,
                    operation_mode=OPERATION_MODE_MANUAL,
                    frost_protection_active=False,
                    error_status=False,
                    device_fault=False,
                    intensive_active=False,
                ),
                "flow",
                "flow_control",
                "status",
            )
            setup.coordinator.async_set_updated_data(
                {**setup.coordinator.safe_data, room_key: refreshed}
            )
            return refreshed

        monkeypatch.setattr(setup.coordinator, "async_set_airflow", _fake_set_airflow)
        monkeypatch.setattr(setup.coordinator, "async_refresh_room_for_self_test", _fake_refresh)

    async def test_runs_all_units_and_single_unit_by_device_key_and_name(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        setup = await setup_units("ii_fc", "s_plain")
        self._wire_fast_self_test(setup, monkeypatch)

        all_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_RUN_SELF_TEST,
            {},
            blocking=True,
            return_response=True,
        )
        assert isinstance(all_res, dict)
        assert all_res["status"] == "completed"
        assert all_res["target_room_keys"] == ["unit_1", "unit_2"]
        assert all_res["completed_units"] == 2
        assert all_res["total_units"] == 2
        assert all_res["current_room_key"] is None
        assert all_res["current_step"] is None
        assert isinstance(all_res["started_at"], str)
        assert isinstance(all_res["finished_at"], str)
        raw_units = all_res["units"]
        assert isinstance(raw_units, list)
        units = cast(list[dict[str, Any]], raw_units)
        assert [u["room_key"] for u in units] == ["unit_1", "unit_2"]
        assert [u["slave"] for u in units] == [2, 3]
        assert [u["profile"] for u in units] == ["ii_fc", "s_plain"]
        assert [u["verdict"] for u in units] == ["pass", "pass"]
        assert [u["name"] for u in units] == ["Meltem Modbus Unit 1", "Meltem Modbus Unit 2"]
        assert all(u["restored"] is True and u["restore_error"] is None for u in units)
        assert [step["target_airflow"] for step in units[0]["steps"]] == [20, 50, 80]

        # Optional response mode also works cleanly when return_response=False.
        no_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_RUN_SELF_TEST,
            {},
            blocking=True,
            return_response=False,
        )
        assert no_res is None

        # Single-unit resolution works by device ID, unit key, and unit name.
        unit_2_device_id = _unit_device_id(hass, setup.entry_id, "unit_2")
        for unit_ref in (unit_2_device_id, "unit_2", "Unit 2"):
            single_res = await hass.services.async_call(
                DOMAIN,
                SERVICE_RUN_SELF_TEST,
                {ATTR_UNIT: unit_ref},
                blocking=True,
                return_response=True,
            )
            assert isinstance(single_res, dict)
            assert single_res["status"] == "completed"
            assert single_res["target_room_keys"] == ["unit_2"]
            assert single_res["total_units"] == 1
            raw_single_units = single_res["units"]
            assert isinstance(raw_single_units, list)
            single_units = cast(list[dict[str, Any]], raw_single_units)
            assert len(single_units) == 1
            assert single_units[0]["room_key"] == "unit_2"
            assert single_units[0]["verdict"] == "pass"

    async def test_validation_no_coordinator_invalid_unit_and_already_running(
        self,
        hass: HomeAssistant,
        setup_units: _SetupUnits,
    ) -> None:
        assert await async_setup_component(hass, DOMAIN, {})

        with pytest.raises(ServiceValidationError) as no_coord_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_RUN_SELF_TEST,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(no_coord_err.value, "no_valid_units")

        setup = await setup_units("ii_fc")

        with pytest.raises(ServiceValidationError) as invalid_unit_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_RUN_SELF_TEST,
                {ATTR_UNIT: "nonexistent-unit"},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(
            invalid_unit_err.value,
            "invalid_unit_device",
            {"device": "nonexistent-unit"},
        )

        # Active self-test rejects overlapping invocations with self_test_already_running.
        setup.coordinator.self_test._running = True
        try:
            with pytest.raises(HomeAssistantError) as running_err:
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_RUN_SELF_TEST,
                    {},
                    blocking=True,
                    return_response=True,
                )
            _assert_ha_error(running_err.value, "self_test_already_running")
        finally:
            setup.coordinator.self_test._running = False

    async def test_requires_admin_and_redacts_response_errors(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        setup = await setup_units("ii_fc")
        self._wire_fast_self_test(
            setup,
            monkeypatch,
            fail_restore_error=f"Write failed on {TEST_PORT} for unit R1234AB",
        )

        admin_user = await hass.auth.async_create_user("Meltem Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("Meltem Viewer", group_ids=[GROUP_ID_USER])

        for blocked_ctx in (Context(user_id=regular_user.id), Context(user_id="unknown-user")):
            with pytest.raises(Unauthorized):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_RUN_SELF_TEST,
                    {},
                    blocking=True,
                    return_response=True,
                    context=blocked_ctx,
                )
        assert setup.coordinator.self_test.snapshot().status == "idle"

        res = await hass.services.async_call(
            DOMAIN,
            SERVICE_RUN_SELF_TEST,
            {},
            blocking=True,
            return_response=True,
            context=Context(user_id=admin_user.id),
        )
        assert isinstance(res, dict)
        assert res["status"] == "completed"
        raw_units = res["units"]
        assert isinstance(raw_units, list)
        units = cast(list[dict[str, Any]], raw_units)
        assert len(units) == 1
        assert units[0]["verdict"] == "fail"
        assert units[0]["restored"] is False
        restore_error = units[0]["restore_error"]
        assert isinstance(restore_error, str)
        assert TEST_PORT not in restore_error
        assert "R1234AB" not in restore_error


class TestFilterMaintenanceServices:
    async def test_acknowledge_filter_check_resolves_unit_and_enforces_admin(
        self, hass: HomeAssistant, setup_units: _SetupUnits
    ) -> None:
        setup = await setup_units("ii_fc", "s_plain")
        setup.coordinator.async_set_updated_data(
            {
                "unit_1": with_fresh_read_groups(
                    RoomState(days_until_filter_change=140, filter_change_due=False),
                    "filter",
                ),
                "unit_2": with_fresh_read_groups(
                    RoomState(days_until_filter_change=100, filter_change_due=False),
                    "filter",
                ),
            }
        )
        assert setup.coordinator.filter_check_recommended("unit_1") is True
        assert setup.coordinator.filter_check_recommended("unit_2") is True

        admin_user = await hass.auth.async_create_user("Meltem Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("Meltem Viewer", group_ids=[GROUP_ID_USER])
        unit_1_device_id = _unit_device_id(hass, setup.entry_id, "unit_1")

        # Non-admin and unknown user contexts must be rejected with Unauthorized.
        for blocked_ctx in (Context(user_id=regular_user.id), Context(user_id="unknown-user")):
            with pytest.raises(Unauthorized):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_ACKNOWLEDGE_FILTER_CHECK,
                    {ATTR_UNIT: unit_1_device_id},
                    blocking=True,
                    context=blocked_ctx,
                )
        assert setup.coordinator.filter_check_recommended("unit_1") is True

        # Admin context succeeds by device ID, and automation/system context succeeds by key.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_ACKNOWLEDGE_FILTER_CHECK,
            {ATTR_UNIT: unit_1_device_id},
            blocking=True,
            context=Context(user_id=admin_user.id),
        )
        assert setup.coordinator.filter_check_recommended("unit_1") is False
        store = setup.coordinator.filter_maintenance
        assert store is not None
        assert store.unit_lifecycle("unit_1").check_acknowledged_days == 140

        await hass.services.async_call(
            DOMAIN,
            SERVICE_ACKNOWLEDGE_FILTER_CHECK,
            {ATTR_UNIT: "unit_2"},
            blocking=True,
        )
        assert setup.coordinator.filter_check_recommended("unit_2") is False

        # Invalid unit raises invalid_unit_device; blank unit or unloaded entry raises no_valid_units.
        with pytest.raises(ServiceValidationError) as invalid_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_ACKNOWLEDGE_FILTER_CHECK,
                {ATTR_UNIT: "nonexistent-unit"},
                blocking=True,
            )
        _assert_ha_error(invalid_err.value, "invalid_unit_device", {"device": "nonexistent-unit"})

        with pytest.raises(ServiceValidationError) as blank_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_ACKNOWLEDGE_FILTER_CHECK,
                {ATTR_UNIT: "   "},
                blocking=True,
            )
        _assert_ha_error(blank_err.value, "no_valid_units")

        assert await hass.config_entries.async_unload(setup.entry_id)
        with pytest.raises(ServiceValidationError) as unloaded_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_ACKNOWLEDGE_FILTER_CHECK,
                {ATTR_UNIT: "unit_1"},
                blocking=True,
            )
        _assert_ha_error(unloaded_err.value, "no_valid_units")


class TestDeviceSettingsAndScheduleServices:
    async def test_sync_device_settings_single_all_redaction_and_admin_guard(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        assert await async_setup_component(hass, DOMAIN, {})
        with pytest.raises(ServiceValidationError) as no_entries_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SYNC_DEVICE_SETTINGS,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(no_entries_err.value, "no_valid_units")

        setup = await setup_units("ii_fc", "ii_plain", port="/dev/serial/by-id/usb-sync-secret")
        admin_user = await hass.auth.async_create_user("Sync Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("Sync Viewer", group_ids=[GROUP_ID_USER])
        unit_1_dev = _unit_device_id(hass, setup.entry_id, "unit_1")

        sync_mock = AsyncMock(
            return_value={
                "synced_rooms": ["unit_1"],
                "synced_tags": 5,
                "synced_schedules": 1,
                "errors": {
                    "unit_1:intensive_airflow": "Timeout on /dev/serial/by-id/usb-sync-secret"
                },
            }
        )
        monkeypatch.setattr(setup.coordinator, "async_sync_device_settings", sync_mock)

        with pytest.raises(Unauthorized):
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SYNC_DEVICE_SETTINGS,
                {ATTR_UNIT: unit_1_dev},
                blocking=True,
                return_response=True,
                context=Context(user_id=regular_user.id),
            )
        sync_mock.assert_not_awaited()

        single = await hass.services.async_call(
            DOMAIN,
            SERVICE_SYNC_DEVICE_SETTINGS,
            {ATTR_UNIT: unit_1_dev, ATTR_INCLUDE_SCHEDULE: False},
            blocking=True,
            return_response=True,
            context=Context(user_id=admin_user.id),
        )
        sync_mock.assert_awaited_once_with(unit="unit_1", include_schedule=False)
        assert isinstance(single, dict)
        assert single["synced_rooms"] == ["unit_1"]
        assert single["synced_tags"] == 5
        assert single["synced_schedules"] == 1
        assert "usb-sync-secret" not in str(single["errors"])

        sync_mock.reset_mock()
        sync_mock.return_value = {
            "synced_rooms": ["unit_2", "unit_1"],
            "synced_tags": 10,
            "synced_schedules": 2,
            "errors": "not-a-mapping",
        }
        all_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_SYNC_DEVICE_SETTINGS,
            {},
            blocking=True,
            return_response=True,
        )
        sync_mock.assert_awaited_once_with(unit=None, include_schedule=True)
        assert all_res == {
            "synced_rooms": ["unit_1", "unit_2"],
            "synced_tags": 10,
            "synced_schedules": 2,
            "errors": {},
        }

    async def test_copy_device_settings_resolves_units_groups_and_rejects_invalid_targets(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        setup = await setup_units("ii_fc", "ii_plain", "s_f")
        other_entry = await setup_units("ii_plain", port="/dev/ttyACM9", entry_id="other-entry")
        admin_user = await hass.auth.async_create_user("Copy Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("Copy Viewer", group_ids=[GROUP_ID_USER])
        unit_1_dev = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_dev = _unit_device_id(hass, setup.entry_id, "unit_2")
        other_dev = _unit_device_id(hass, other_entry.entry_id, "unit_1")

        copy_mock = AsyncMock(
            return_value=[
                CopyDeviceSettingsUnitResult(
                    room_key="unit_2",
                    copied=("intensive_airflow",),
                    skipped=("intensive_duration",),
                    clamped=(),
                    unsupported=(),
                    aborted=False,
                ),
                CopyDeviceSettingsUnitResult(
                    room_key="unit_3",
                    copied=("intensive_airflow",),
                    skipped=(),
                    clamped=("intensive_airflow: 85 -> 90",),
                    unsupported=(),
                    aborted=False,
                ),
            ]
        )
        monkeypatch.setattr(setup.coordinator, "async_copy_device_settings", copy_mock)

        # Non-admin blocked.
        with pytest.raises(Unauthorized):
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_DEVICE_SETTINGS,
                {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: [unit_2_dev]},
                blocking=True,
                return_response=True,
                context=Context(user_id=regular_user.id),
            )

        # Empty target_units rejected.
        with pytest.raises(ServiceValidationError) as empty_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_DEVICE_SETTINGS,
                {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: []},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(empty_err.value, "no_valid_units")

        # source == target rejected.
        with pytest.raises(ServiceValidationError) as same_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_DEVICE_SETTINGS,
                {ATTR_SOURCE_UNIT: "unit_1", ATTR_TARGET_UNITS: [unit_1_dev]},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(
            same_err.value, "source_equals_target_unit", {"unit": "Meltem Modbus Unit 1"}
        )

        # Target on a different gateway config entry rejected cleanly.
        with pytest.raises(ServiceValidationError) as cross_gw_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_DEVICE_SETTINGS,
                {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: [other_dev]},
                blocking=True,
                return_response=True,
            )
        assert cross_gw_err.value.translation_key == "invalid_unit_device"

        # Mixed device ID, room key, display name, and duplicate dedup + group filtering.
        response = await hass.services.async_call(
            DOMAIN,
            SERVICE_COPY_DEVICE_SETTINGS,
            {
                ATTR_SOURCE_UNIT: unit_1_dev,
                ATTR_TARGET_UNITS: [unit_2_dev, "unit_2", "Unit 3"],
                ATTR_GROUPS: ["intensive"],
            },
            blocking=True,
            return_response=True,
            context=Context(user_id=admin_user.id),
        )
        copy_mock.assert_awaited_once_with(
            "unit_1",
            ["unit_2", "unit_3"],
            setting_keys=["intensive_airflow", "intensive_duration"],
        )
        assert response == {
            "source_unit": "unit_1",
            "results": [
                {
                    "unit": "unit_2",
                    "copied": ["intensive_airflow"],
                    "skipped": ["intensive_duration"],
                    "clamped": [],
                    "unsupported": [],
                    "aborted": False,
                },
                {
                    "unit": "unit_3",
                    "copied": ["intensive_airflow"],
                    "skipped": [],
                    "clamped": ["intensive_airflow: 85 -> 90"],
                    "unsupported": [],
                    "aborted": False,
                },
            ],
        }

        # Omitting groups passes setting_keys=None.
        copy_mock.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_COPY_DEVICE_SETTINGS,
            {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: [unit_2_dev]},
            blocking=True,
            return_response=True,
        )
        copy_mock.assert_awaited_once_with("unit_1", ["unit_2"], setting_keys=None)

        # _resolve_unit_list also resolves mixed lists without a source constraint.
        resolved_all = _resolve_unit_list(hass, [unit_1_dev, "unit_2", "Unit 3", "unit_2"])
        assert [item.room.key for item in resolved_all] == ["unit_1", "unit_2", "unit_3"]

    async def test_get_schedule_allows_non_admin_cached_but_guards_refresh(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        setup = await setup_units("ii_fc")
        admin_user = await hass.auth.async_create_user("Sched Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("Sched Viewer", group_ids=[GROUP_ID_USER])
        unit_dev = _unit_device_id(hass, setup.entry_id, "unit_1")

        point = ScheduleSwitchPoint(slot=0, day_of_week=0, hour=7, minute=30, mode="medium")
        setup.coordinator.device_config.store.set_schedule("unit_1", [point], debounce=False)
        setup.coordinator.async_set_updated_data(
            {"unit_1": with_fresh_read_groups(RoomState(time_program_active=True), "flow_control")}
        )
        refresh_mock = AsyncMock(return_value=[point])
        monkeypatch.setattr(setup.coordinator, "async_refresh_schedule", refresh_mock)

        # Non-admin can read cached schedule without Modbus I/O.
        cached = await hass.services.async_call(
            DOMAIN,
            SERVICE_GET_SCHEDULE,
            {ATTR_UNIT: unit_dev},
            blocking=True,
            return_response=True,
            context=Context(user_id=regular_user.id),
        )
        refresh_mock.assert_not_awaited()
        assert isinstance(cached, dict)
        assert cached["unit"] == "unit_1"
        assert cached["active"] is True
        assert cached["synced_at"] is not None
        assert cached["points"] == [
            {
                "slot": 0,
                "day_of_week": 0,
                "hour": 7,
                "minute": 30,
                "mode": "medium",
                "supply_airflow": None,
                "extract_airflow": None,
            }
        ]

        # Non-admin is blocked when refresh=True.
        with pytest.raises(Unauthorized):
            await hass.services.async_call(
                DOMAIN,
                SERVICE_GET_SCHEDULE,
                {ATTR_UNIT: unit_dev, ATTR_REFRESH: True},
                blocking=True,
                return_response=True,
                context=Context(user_id=regular_user.id),
            )
        refresh_mock.assert_not_awaited()

        # Admin succeeds with refresh=True.
        refreshed = await hass.services.async_call(
            DOMAIN,
            SERVICE_GET_SCHEDULE,
            {ATTR_UNIT: unit_dev, ATTR_REFRESH: True},
            blocking=True,
            return_response=True,
            context=Context(user_id=admin_user.id),
        )
        refresh_mock.assert_awaited_once_with("unit_1")
        assert isinstance(refreshed, dict)
        assert isinstance(refreshed["points"], list)
        assert len(refreshed["points"]) == 1

    async def test_set_delete_clear_and_copy_schedule_services(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        setup = await setup_units("ii_fc", "ii_plain")
        admin_user = await hass.auth.async_create_user("CRUD Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("CRUD Viewer", group_ids=[GROUP_ID_USER])
        unit_1_dev = _unit_device_id(hass, setup.entry_id, "unit_1")
        unit_2_dev = _unit_device_id(hass, setup.entry_id, "unit_2")

        added_points = [
            ScheduleSwitchPoint(
                slot=0, day_of_week=0, hour=8, minute=0, mode="manual", supply_airflow=40
            ),
            ScheduleSwitchPoint(
                slot=1, day_of_week=2, hour=8, minute=0, mode="manual", supply_airflow=40
            ),
        ]
        add_mock = AsyncMock(return_value=added_points)
        edit_mock = AsyncMock(return_value=[added_points[0]])
        delete_mock = AsyncMock(return_value=[])
        clear_mock = AsyncMock(return_value=[])
        copy_mock = AsyncMock(
            return_value=[
                CopyScheduleUnitResult(
                    room_key="unit_2",
                    copied_count=2,
                    skipped=False,
                    warnings=(),
                    rearmed=True,
                    aborted=False,
                )
            ]
        )
        monkeypatch.setattr(setup.coordinator, "async_add_schedule_points", add_mock)
        monkeypatch.setattr(setup.coordinator, "async_edit_schedule_point", edit_mock)
        monkeypatch.setattr(setup.coordinator, "async_delete_schedule_point", delete_mock)
        monkeypatch.setattr(setup.coordinator, "async_clear_schedule", clear_mock)
        monkeypatch.setattr(setup.coordinator, "async_copy_schedule", copy_mock)

        # Non-admin rejected across all 4 mutating schedule services.
        for svc, data in (
            (
                SERVICE_SET_SCHEDULE_POINT,
                {
                    ATTR_UNIT: unit_1_dev,
                    ATTR_DAYS: [0],
                    ATTR_HOUR: 8,
                    ATTR_MINUTE: 0,
                    ATTR_MODE: "low",
                },
            ),
            (SERVICE_DELETE_SCHEDULE_POINT, {ATTR_UNIT: unit_1_dev, ATTR_SLOT: 0}),
            (SERVICE_CLEAR_SCHEDULE, {ATTR_UNIT: unit_1_dev}),
            (
                SERVICE_COPY_SCHEDULE,
                {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: [unit_2_dev]},
            ),
        ):
            with pytest.raises(Unauthorized):
                await hass.services.async_call(
                    DOMAIN,
                    svc,
                    data,
                    blocking=True,
                    return_response=True,
                    context=Context(user_id=regular_user.id),
                )

        # Invalid weekday value rejected by schema.
        with pytest.raises(vol.Invalid):
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_SCHEDULE_POINT,
                {
                    ATTR_UNIT: unit_1_dev,
                    ATTR_DAYS: [7],
                    ATTR_HOUR: 8,
                    ATTR_MINUTE: 0,
                    ATTR_MODE: "low",
                },
                blocking=True,
            )

        # slot + multiple days rejected before coordinator call.
        with pytest.raises(ServiceValidationError) as multi_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_SCHEDULE_POINT,
                {
                    ATTR_UNIT: unit_1_dev,
                    ATTR_DAYS: ["0", "2"],
                    ATTR_HOUR: 8,
                    ATTR_MINUTE: 0,
                    ATTR_MODE: "low",
                    ATTR_SLOT: 0,
                },
                blocking=True,
                context=Context(user_id=admin_user.id),
            )
        _assert_ha_error(multi_err.value, "schedule_edit_single_day")

        # Partial expected_* timestamp rejected on edit and delete.
        with pytest.raises(ServiceValidationError) as partial_ts_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_DELETE_SCHEDULE_POINT,
                {ATTR_UNIT: unit_1_dev, ATTR_SLOT: 0, ATTR_EXPECTED_DAY: 0},
                blocking=True,
            )
        _assert_ha_error(partial_ts_err.value, "incomplete_expected_timestamp")

        # Multi-day add (accepts string weekday indices from UI selector too).
        add_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_SCHEDULE_POINT,
            {
                ATTR_UNIT: unit_1_dev,
                ATTR_DAYS: ["0", 2],
                ATTR_HOUR: 8,
                ATTR_MINUTE: 0,
                ATTR_MODE: "manual",
                ATTR_SUPPLY_AIRFLOW: 40,
            },
            blocking=True,
            return_response=True,
            context=Context(user_id=admin_user.id),
        )
        add_mock.assert_awaited_once_with(
            "unit_1",
            [
                ScheduleSwitchPoint(
                    slot=0, day_of_week=0, hour=8, minute=0, mode="manual", supply_airflow=40
                ),
                ScheduleSwitchPoint(
                    slot=0, day_of_week=2, hour=8, minute=0, mode="manual", supply_airflow=40
                ),
            ],
        )
        assert isinstance(add_res, dict)
        assert isinstance(add_res["points"], list)
        assert len(add_res["points"]) == 2

        # Single-day edit with expected_* optimistic verification.
        edit_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_SCHEDULE_POINT,
            {
                ATTR_UNIT: unit_1_dev,
                ATTR_DAYS: [0],
                ATTR_HOUR: 9,
                ATTR_MINUTE: 15,
                ATTR_MODE: "unbalanced",
                ATTR_SUPPLY_AIRFLOW: 50,
                ATTR_EXTRACT_AIRFLOW: 30,
                ATTR_SLOT: 0,
                ATTR_EXPECTED_DAY: 0,
                ATTR_EXPECTED_HOUR: 8,
                ATTR_EXPECTED_MINUTE: 0,
            },
            blocking=True,
            return_response=True,
        )
        edit_mock.assert_awaited_once_with(
            "unit_1",
            0,
            ScheduleSwitchPoint(
                slot=0,
                day_of_week=0,
                hour=9,
                minute=15,
                mode="unbalanced",
                supply_airflow=50,
                extract_airflow=30,
            ),
            expected_timestamp=(0, 8, 0),
        )
        assert isinstance(edit_res, dict)
        assert edit_res["unit"] == "unit_1"

        # Delete slot with expected timestamp.
        del_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_DELETE_SCHEDULE_POINT,
            {
                ATTR_UNIT: unit_1_dev,
                ATTR_SLOT: 0,
                ATTR_EXPECTED_DAY: 0,
                ATTR_EXPECTED_HOUR: 9,
                ATTR_EXPECTED_MINUTE: 15,
            },
            blocking=True,
            return_response=True,
        )
        delete_mock.assert_awaited_once_with("unit_1", 0, expected_timestamp=(0, 9, 15))
        assert del_res == {"unit": "unit_1", "synced_at": None, "points": []}

        # Clear schedule.
        clear_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_CLEAR_SCHEDULE,
            {ATTR_UNIT: unit_1_dev},
            blocking=True,
            return_response=True,
        )
        clear_mock.assert_awaited_once_with("unit_1")
        assert clear_res == {"unit": "unit_1", "synced_at": None, "points": []}

        # Copy schedule (rejects source==target, succeeds across targets).
        with pytest.raises(ServiceValidationError) as same_sched_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_SCHEDULE,
                {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: [unit_1_dev]},
                blocking=True,
            )
        _assert_ha_error(
            same_sched_err.value, "source_equals_target_unit", {"unit": "Meltem Modbus Unit 1"}
        )

        copy_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_COPY_SCHEDULE,
            {ATTR_SOURCE_UNIT: unit_1_dev, ATTR_TARGET_UNITS: [unit_2_dev]},
            blocking=True,
            return_response=True,
        )
        copy_mock.assert_awaited_once_with("unit_1", ["unit_2"])
        assert copy_res == {
            "source_unit": "unit_1",
            "results": [
                {
                    "unit": "unit_2",
                    "copied_count": 2,
                    "skipped": False,
                    "warnings": [],
                    "rearmed": True,
                    "aborted": False,
                }
            ],
        }

    async def test_multi_gateway_copy_prefers_source_coordinator_for_matching_room_keys(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        rooms = [
            {
                "key": "slave_2",
                "name": "Living",
                "slave": 2,
                "profile": "ii_plain",
                "preview": "ID 1 | basic",
            },
            {
                "key": "slave_3",
                "name": "Bedroom",
                "slave": 3,
                "profile": "ii_plain",
                "preview": "ID 1 | basic",
            },
        ]
        gw_a = await setup_units(rooms=rooms, port="/dev/ttyUSB0", entry_id="entry-gw-a")
        gw_b = await setup_units(rooms=rooms, port="/dev/ttyUSB1", entry_id="entry-gw-b")

        gw_b_src_dev = _unit_device_id(hass, gw_b.entry_id, "slave_2")
        gw_a_other_dev = _unit_device_id(hass, gw_a.entry_id, "slave_3")
        copy_b_mock = AsyncMock(
            return_value=[
                CopyScheduleUnitResult(
                    room_key="slave_3",
                    copied_count=1,
                    skipped=False,
                    warnings=(),
                    rearmed=False,
                    aborted=False,
                )
            ]
        )
        monkeypatch.setattr(gw_b.coordinator, "async_copy_schedule", copy_b_mock)

        # Target specified by shared room key "slave_3" resolves on gw_b (source's gateway)!
        res = await hass.services.async_call(
            DOMAIN,
            SERVICE_COPY_SCHEDULE,
            {ATTR_SOURCE_UNIT: gw_b_src_dev, ATTR_TARGET_UNITS: ["slave_3"]},
            blocking=True,
            return_response=True,
        )
        copy_b_mock.assert_awaited_once_with("slave_2", ["slave_3"])
        assert isinstance(res, dict)
        assert res["source_unit"] == "slave_2"

        # Explicit device ID from gw_a is still rejected as cross-gateway.
        with pytest.raises(ServiceValidationError) as cross_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_SCHEDULE,
                {ATTR_SOURCE_UNIT: gw_b_src_dev, ATTR_TARGET_UNITS: [gw_a_other_dev]},
                blocking=True,
            )
        _assert_ha_error(
            cross_err.value, "invalid_unit_device", {"device": "Meltem Modbus Bedroom"}
        )


class TestCancelSelfTestAndMultiEntryTargeting:
    async def test_cancel_self_test_admin_gating_idle_active_and_multi_entry(
        self,
        hass: HomeAssistant,
        setup_units: _SetupUnits,
    ) -> None:
        assert await async_setup_component(hass, DOMAIN, {})
        with pytest.raises(ServiceValidationError) as unloaded_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_CANCEL_SELF_TEST,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(unloaded_err.value, "gateway_not_loaded")

        gw1 = await setup_units("ii_fc", port="/dev/ttyUSB0", entry_id="cancel-gw-1")
        admin_user = await hass.auth.async_create_user("Cancel Admin", group_ids=[GROUP_ID_ADMIN])
        regular_user = await hass.auth.async_create_user("Cancel Viewer", group_ids=[GROUP_ID_USER])

        # Non-admin and unknown users are rejected.
        for blocked_ctx in (Context(user_id=regular_user.id), Context(user_id="unknown-user")):
            with pytest.raises(Unauthorized):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_CANCEL_SELF_TEST,
                    {},
                    blocking=True,
                    return_response=True,
                    context=blocked_ctx,
                )

        # Idle self-test returns cancelled=False cleanly without raising.
        idle_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_CANCEL_SELF_TEST,
            {},
            blocking=True,
            return_response=True,
            context=Context(user_id=admin_user.id),
        )
        assert idle_res == {
            "entry_id": gw1.entry_id,
            "cancelled": False,
            "status": "idle",
        }

        # Active self-test sets cooperative cancellation flag and returns cancelled=True.
        gw1.coordinator.self_test._running = True
        try:
            active_res = await hass.services.async_call(
                DOMAIN,
                SERVICE_CANCEL_SELF_TEST,
                {},
                blocking=True,
                return_response=True,
                context=Context(user_id=admin_user.id),
            )
            assert active_res == {
                "entry_id": gw1.entry_id,
                "cancelled": True,
                "status": "idle",
            }
            assert gw1.coordinator.self_test._cancel_event.is_set() is True
        finally:
            gw1.coordinator.self_test._running = False

        # With two loaded gateways, omitting entry_id requires explicit targeting.
        gw2 = await setup_units("ii_plain", port="/dev/ttyUSB1", entry_id="cancel-gw-2")
        with pytest.raises(ServiceValidationError) as ambig_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_CANCEL_SELF_TEST,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(ambig_err.value, "gateway_entry_id_required")

        gw2.coordinator.self_test._running = True
        try:
            targeted = await hass.services.async_call(
                DOMAIN,
                SERVICE_CANCEL_SELF_TEST,
                {ATTR_ENTRY_ID: gw2.entry_id},
                blocking=True,
                return_response=True,
            )
            assert targeted == {
                "entry_id": gw2.entry_id,
                "cancelled": True,
                "status": "idle",
            }
            assert gw2.coordinator.self_test._cancel_event.is_set() is True
        finally:
            gw2.coordinator.self_test._running = False

        with pytest.raises(ServiceValidationError) as bad_entry_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_CANCEL_SELF_TEST,
                {ATTR_ENTRY_ID: "missing-entry"},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(bad_entry_err.value, "gateway_not_loaded")

    async def test_multi_entry_targeting_for_self_test_export_sync_and_copy_services(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        setup_units: _SetupUnits,
    ) -> None:
        rooms = [
            {
                "key": "slave_2",
                "name": "Living",
                "slave": 2,
                "profile": "ii_fc",
                "preview": "ID 1 | CO2",
            },
            {
                "key": "slave_3",
                "name": "Bedroom",
                "slave": 3,
                "profile": "ii_plain",
                "preview": "ID 2 | basic",
            },
        ]
        gw1 = await setup_units(rooms=rooms, port="/dev/ttyUSB0", entry_id="multi-svc-gw1")
        gw2 = await setup_units(rooms=rooms, port="/dev/ttyUSB1", entry_id="multi-svc-gw2")

        # 1. run_self_test: omitting unit & entry_id across 2 gateways requires entry_id;
        # passing entry_id runs strictly on that gateway.
        TestRunSelfTestService._wire_fast_self_test(gw1, monkeypatch)
        TestRunSelfTestService._wire_fast_self_test(gw2, monkeypatch)
        with pytest.raises(ServiceValidationError) as st_ambig_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_RUN_SELF_TEST,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(st_ambig_err.value, "gateway_entry_id_required")

        st_gw2 = await hass.services.async_call(
            DOMAIN,
            SERVICE_RUN_SELF_TEST,
            {ATTR_ENTRY_ID: gw2.entry_id, ATTR_UNIT: "slave_2"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(st_gw2, dict)
        assert st_gw2["status"] == "completed"
        assert st_gw2["target_room_keys"] == ["slave_2"]
        assert gw1.coordinator.self_test.snapshot().status == "idle"
        assert gw2.coordinator.self_test.snapshot().status == "completed"

        with pytest.raises(ServiceValidationError) as st_bad_entry:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_RUN_SELF_TEST,
                {ATTR_ENTRY_ID: "unknown-entry"},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(st_bad_entry.value, "gateway_not_loaded")

        # 2. export_dashboard_config: omitting entry_id on full dashboard/non-room view across
        # 2 gateways requires entry_id; explicit entry_id exports that gateway's views.
        with pytest.raises(ServiceValidationError) as exp_ambig_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_EXPORT_DASHBOARD_CONFIG,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(exp_ambig_err.value, "gateway_entry_id_required")

        with pytest.raises(ServiceValidationError) as exp_view_ambig_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_EXPORT_DASHBOARD_CONFIG,
                {ATTR_VIEW: "overview"},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(exp_view_ambig_err.value, "gateway_entry_id_required")

        exp_gw2 = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_FORMAT: "json", ATTR_ENTRY_ID: gw2.entry_id},
            blocking=True,
            return_response=True,
        )
        assert isinstance(exp_gw2, dict)
        assert exp_gw2["filename"] == "meltem-ventilation-dashboard.json"

        exp_gw2_room = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {
                ATTR_FORMAT: "json",
                ATTR_VIEW: "room",
                ATTR_UNIT: "slave_2",
                ATTR_ENTRY_ID: gw2.entry_id,
            },
            blocking=True,
            return_response=True,
        )
        assert isinstance(exp_gw2_room, dict)
        assert exp_gw2_room["filename"] == "meltem-ventilation-room-slave-2.json"

        # 3. sync_device_settings: omitting unit & entry_id across 2 gateways requires entry_id;
        # passing entry_id syncs strictly that gateway without room-key collisions.
        sync_gw1 = AsyncMock()
        sync_gw2 = AsyncMock(
            return_value={
                "synced_rooms": ["slave_2", "slave_3"],
                "synced_tags": 8,
                "synced_schedules": 2,
                "errors": {},
            }
        )
        monkeypatch.setattr(gw1.coordinator, "async_sync_device_settings", sync_gw1)
        monkeypatch.setattr(gw2.coordinator, "async_sync_device_settings", sync_gw2)

        with pytest.raises(ServiceValidationError) as sync_ambig_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SYNC_DEVICE_SETTINGS,
                {},
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(sync_ambig_err.value, "gateway_entry_id_required")

        sync_res = await hass.services.async_call(
            DOMAIN,
            SERVICE_SYNC_DEVICE_SETTINGS,
            {ATTR_ENTRY_ID: gw2.entry_id, ATTR_INCLUDE_SCHEDULE: False},
            blocking=True,
            return_response=True,
        )
        sync_gw1.assert_not_awaited()
        sync_gw2.assert_awaited_once_with(unit=None, include_schedule=False)
        assert sync_res == {
            "synced_rooms": ["slave_2", "slave_3"],
            "synced_tags": 8,
            "synced_schedules": 2,
            "errors": {},
        }

        # 4. copy_device_settings & copy_schedule: entry_id disambiguates shared room keys
        # ("slave_2" -> "slave_3") onto gateway 2 instead of defaulting to gateway 1.
        copy_settings_gw1 = AsyncMock()
        copy_settings_gw2 = AsyncMock(
            return_value=[
                CopyDeviceSettingsUnitResult(
                    room_key="slave_3",
                    copied=("intensive_airflow",),
                    skipped=(),
                    clamped=(),
                    unsupported=(),
                    aborted=False,
                )
            ]
        )
        copy_sched_gw1 = AsyncMock()
        copy_sched_gw2 = AsyncMock(
            return_value=[
                CopyScheduleUnitResult(
                    room_key="slave_3",
                    copied_count=1,
                    skipped=False,
                    warnings=(),
                    rearmed=False,
                    aborted=False,
                )
            ]
        )
        monkeypatch.setattr(gw1.coordinator, "async_copy_device_settings", copy_settings_gw1)
        monkeypatch.setattr(gw2.coordinator, "async_copy_device_settings", copy_settings_gw2)
        monkeypatch.setattr(gw1.coordinator, "async_copy_schedule", copy_sched_gw1)
        monkeypatch.setattr(gw2.coordinator, "async_copy_schedule", copy_sched_gw2)

        await hass.services.async_call(
            DOMAIN,
            SERVICE_COPY_DEVICE_SETTINGS,
            {
                ATTR_ENTRY_ID: gw2.entry_id,
                ATTR_SOURCE_UNIT: "slave_2",
                ATTR_TARGET_UNITS: ["slave_3"],
            },
            blocking=True,
            return_response=True,
        )
        copy_settings_gw1.assert_not_awaited()
        copy_settings_gw2.assert_awaited_once_with("slave_2", ["slave_3"], setting_keys=None)

        await hass.services.async_call(
            DOMAIN,
            SERVICE_COPY_SCHEDULE,
            {
                ATTR_ENTRY_ID: gw2.entry_id,
                ATTR_SOURCE_UNIT: "slave_2",
                ATTR_TARGET_UNITS: ["slave_3"],
            },
            blocking=True,
            return_response=True,
        )
        copy_sched_gw1.assert_not_awaited()
        copy_sched_gw2.assert_awaited_once_with("slave_2", ["slave_3"])

        # Passing a device ID belonging to gw1 while pinned to gw2 is rejected cleanly.
        gw1_dev = _unit_device_id(hass, gw1.entry_id, "slave_2")
        with pytest.raises(ServiceValidationError) as wrong_gw_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_COPY_DEVICE_SETTINGS,
                {
                    ATTR_ENTRY_ID: gw2.entry_id,
                    ATTR_SOURCE_UNIT: gw1_dev,
                    ATTR_TARGET_UNITS: ["slave_3"],
                },
                blocking=True,
                return_response=True,
            )
        _assert_ha_error(wrong_gw_err.value, "invalid_unit_device", {"device": gw1_dev})
