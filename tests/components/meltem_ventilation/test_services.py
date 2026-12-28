"""Tests for Meltem integration service actions."""

from __future__ import annotations

import json
from collections.abc import AsyncIterator, Mapping, Sequence
from dataclasses import dataclass
from functools import partial
from types import SimpleNamespace
from typing import Protocol, cast
from unittest.mock import AsyncMock, call, create_autospec

import probatio as vol
import pytest
import yaml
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
from homeassistant.core import HomeAssistant, SupportsResponse
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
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
    READ_FAILURE_THRESHOLD,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.identifiers import (
    gateway_identifier,
    room_entity_unique_id,
    room_identifier,
)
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
)
from custom_components.meltem_ventilation.services import (
    ATTR_AIRFLOW,
    ATTR_BALANCE_AIRFLOW,
    ATTR_EXTRACT_AIRFLOW,
    ATTR_EXTRACT_DEVICES,
    ATTR_FORMAT,
    ATTR_LANGUAGE,
    ATTR_SUPPLY_AIRFLOW,
    ATTR_SUPPLY_DEVICES,
    ATTR_UNIT,
    ATTR_VIEW,
    SERVICE_EXPORT_DASHBOARD_CONFIG,
    SERVICE_SET_AIRFLOW,
    SERVICE_SET_CROSS_VENTILATION,
    async_register_services,
)

from .common import TEST_PORT, patch_meltem_client, setup_meltem_entry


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


class TestSetAirflowService:
    async def test_setup_registers_services_idempotently(self, hass: HomeAssistant) -> None:
        assert await async_setup_component(hass, DOMAIN, {})
        async_register_services(hass)

        assert hass.services.has_service(DOMAIN, SERVICE_SET_AIRFLOW)
        assert hass.services.has_service(DOMAIN, SERVICE_SET_CROSS_VENTILATION)
        assert hass.services.has_service(DOMAIN, SERVICE_EXPORT_DASHBOARD_CONFIG)
        assert hass.services.supports_response(DOMAIN, SERVICE_SET_AIRFLOW) is SupportsResponse.NONE
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_SET_CROSS_VENTILATION)
            is SupportsResponse.NONE
        )
        assert (
            hass.services.supports_response(DOMAIN, SERVICE_EXPORT_DASHBOARD_CONFIG)
            is SupportsResponse.ONLY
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
        # including after a single transient status-read error while status stays available.
        now = dt_util.utcnow()
        frost_state = RoomState(frost_protection_active=True).with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                consecutive_failures=1,
                last_error="transient timeout",
                last_error_timed_out=True,
            ),
        )
        setup.coordinator.async_set_updated_data({"unit_2": frost_state})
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

        # Once status is unavailable (past the failure threshold), stale frost state does not block.
        stale_frost_state = RoomState(frost_protection_active=True).with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=now,
                consecutive_failures=READ_FAILURE_THRESHOLD,
                last_error="repeated timeout",
                last_error_timed_out=True,
            ),
        )
        setup.coordinator.async_set_updated_data({"unit_2": stale_frost_state})
        assert not setup.coordinator.read_group_available("unit_2", "status")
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
        ids = [_unit_device_id(hass, setup.entry_id, f"unit_{i}") for i in (1, 2, 3)]

        coord_stub = create_autospec(MeltemDataUpdateCoordinator, instance=True)
        assert isinstance(coord_stub.async_set_airflow, AsyncMock)
        mock_set_airflow = coord_stub.async_set_airflow
        monkeypatch.setattr(setup.coordinator, "async_set_airflow", mock_set_airflow)

        # First unit succeeds, second unit fails -> stops before unit 3 and reports unit 1.
        async def _fail_on(target_room: str, room_key: str, _supply: int, _extract: int) -> None:
            if room_key == target_room:
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="write_failed",
                    translation_placeholders={"unit": f"Unit {room_key[-1]}"},
                )

        mock_set_airflow.side_effect = partial(_fail_on, "unit_2")
        with pytest.raises(HomeAssistantError) as err:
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
            err.value,
            "partial_write_failed",
            {
                "unit": "Meltem Modbus Unit 2",
                "updated_units": "Meltem Modbus Unit 1",
            },
        )
        assert isinstance(err.value.__cause__, HomeAssistantError)
        _assert_ha_error(err.value.__cause__, "write_failed", {"unit": "Unit 2"})
        assert mock_set_airflow.await_args_list == [
            call("unit_1", 30, 0),
            call("unit_2", 30, 0),
        ]

        # Two units succeed before the third fails -> lists both prior units comma-separated.
        mock_set_airflow.reset_mock()
        mock_set_airflow.side_effect = partial(_fail_on, "unit_3")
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
                "updated_units": "Meltem Modbus Unit 1, Meltem Modbus Unit 2",
            },
        )
        assert mock_set_airflow.await_args_list == [
            call("unit_1", 30, 0),
            call("unit_2", 30, 0),
            call("unit_3", 0, 60),
        ]

        # Failure on the very first unit re-raises the original write error unchanged
        # and does not proceed to subsequent targeted units.
        mock_set_airflow.reset_mock()
        mock_set_airflow.side_effect = partial(_fail_on, "unit_1")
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
