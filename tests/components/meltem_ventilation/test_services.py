"""Tests for Meltem integration service actions."""

from __future__ import annotations

from collections.abc import Awaitable, Callable
from types import SimpleNamespace
from typing import cast
from unittest.mock import AsyncMock

import probatio as vol
import pytest
from homeassistant.const import ATTR_DEVICE_ID, ATTR_ENTITY_ID, Platform
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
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

from .common import patch_meltem_client, setup_meltem_entry

type SetupUnits = Callable[..., Awaitable[MockConfigEntry]]


@pytest.fixture(name="setup_units")
def setup_units_fixture(hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch) -> SetupUnits:
    """Set up an entry with multiple configurable room profiles and mock writes."""

    patch_meltem_client(
        monkeypatch,
        resolve_port=True,
        async_read_gateway_node_count=4,
        async_read_gateway_rf_statistics=GatewayRfStatistics(10, 20, 0.1, 0.1),
        write_level=None,
        write_unbalanced_levels=None,
    )

    async def _setup(*profiles: str) -> MockConfigEntry:
        assert await async_setup_component(hass, DOMAIN, {})
        rooms = [
            {
                "key": f"unit_{index}",
                "name": f"Unit {index}",
                "slave": index + 1,
                "profile": profile,
                "preview": "ID 1 | basic",
            }
            for index, profile in enumerate(profiles, start=1)
        ]
        return await setup_meltem_entry(hass, rooms)

    return _setup


def _unit_device_id(hass: HomeAssistant, entry_id: str, room_key: str) -> str:
    device = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, room_key), entry_id)
    assert device is not None
    return device.id


def _gateway_device_id(hass: HomeAssistant, entry_id: str) -> str:
    device = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, entry_id), entry_id)
    assert device is not None
    return device.id


class TestSetAirflowService:
    async def test_setup_registers_services_idempotently(self, hass: HomeAssistant) -> None:
        assert await async_setup_component(hass, DOMAIN, {})
        async_register_services(hass)

        assert hass.services.has_service(DOMAIN, SERVICE_SET_AIRFLOW)
        assert hass.services.has_service(DOMAIN, SERVICE_SET_CROSS_VENTILATION)

    async def test_writes_balanced_unbalanced_and_off_in_single_commits(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("ii_plain")
        coordinator = entry.runtime_data.coordinator
        write_level = coordinator.client.write_level
        write_unbalanced = coordinator.client.write_unbalanced_levels
        device_id = _unit_device_id(hass, entry.entry_id, "unit_1")

        # Balanced non-zero airflow writes Mode 3 via write_level.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 35, ATTR_EXTRACT_AIRFLOW: 35},
            target={ATTR_DEVICE_ID: device_id},
            blocking=True,
        )
        write_level.assert_awaited_once_with(coordinator.rooms[0], 35)
        write_unbalanced.assert_not_awaited()

        # Unbalanced airflow writes Mode 4 via write_unbalanced_levels in one commit.
        write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 55},
            target={ATTR_DEVICE_ID: device_id},
            blocking=True,
        )
        write_level.assert_not_awaited()
        write_unbalanced.assert_awaited_once_with(coordinator.rooms[0], 30, 55)

        # 0 / 0 switches the unit off via write_level(0).
        write_unbalanced.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 0, ATTR_EXTRACT_AIRFLOW: 0},
            target={ATTR_DEVICE_ID: device_id},
            blocking=True,
        )
        write_level.assert_awaited_once_with(coordinator.rooms[0], 0)
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_resolves_entity_and_gateway_targets(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("ii_plain", "s_plain")
        coordinator = entry.runtime_data.coordinator
        write_level = coordinator.client.write_level
        registry = er.async_get(hass)
        fan_entity_id = registry.async_get_entity_id(
            Platform.FAN, DOMAIN, f"{DOMAIN}_{entry.entry_id}_unit_1_supply_level"
        )
        assert fan_entity_id is not None

        # Entity target resolves its owning unit device.
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 25, ATTR_EXTRACT_AIRFLOW: 25},
            target={ATTR_ENTITY_ID: fan_entity_id},
            blocking=True,
        )
        write_level.assert_awaited_once_with(coordinator.rooms[0], 25)

        # Gateway device target expands to all child units behind the gateway,
        # while respecting explicit excludes.
        write_level.reset_mock()
        gateway_id = _gateway_device_id(hass, entry.entry_id)
        unit_2_id = _unit_device_id(hass, entry.entry_id, "unit_2")
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 20, ATTR_EXTRACT_AIRFLOW: 20},
            target={ATTR_DEVICE_ID: gateway_id},
            blocking=True,
        )
        assert [call.args for call in write_level.await_args_list] == [
            (coordinator.rooms[0], 20),
            (coordinator.rooms[1], 20),
        ]

        write_level.reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: "25.0", ATTR_EXTRACT_AIRFLOW: 25.0},
            target={ATTR_DEVICE_ID: gateway_id, "exclude": {ATTR_DEVICE_ID: unit_2_id}},
            blocking=True,
        )
        write_level.assert_awaited_once_with(coordinator.rooms[0], 25)
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_area_target_with_gateway_only_controls_units_in_that_area(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        from homeassistant.const import ATTR_AREA_ID
        from homeassistant.helpers import area_registry as ar

        entry = await setup_units("ii_plain", "s_plain")
        coordinator = entry.runtime_data.coordinator
        write_level = coordinator.client.write_level
        area_reg = ar.async_get(hass)
        dev_reg = dr.async_get(hass)
        utility = area_reg.async_create("Utility Room")
        hallway = area_reg.async_create("Hallway")
        bedroom = area_reg.async_create("Bedroom")

        gateway_id = _gateway_device_id(hass, entry.entry_id)
        unit_1_id = _unit_device_id(hass, entry.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, entry.entry_id, "unit_2")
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
        assert gateway_area_err.value.translation_key == "no_valid_units"
        write_level.assert_not_awaited()

        # Gateway sharing Hallway with Unit 1 must not spill over to Unit 2 in Bedroom.
        dev_reg.async_update_device(gateway_id, area_id=hallway.id)
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
            target={ATTR_AREA_ID: hallway.id},
            blocking=True,
        )
        write_level.assert_awaited_once_with(coordinator.rooms[0], 30)
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_validates_targets_and_profile_maximum_before_writing(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("ii_plain", "s_plain")
        coordinator = entry.runtime_data.coordinator
        write_level = coordinator.client.write_level
        unit_1_id = _unit_device_id(hass, entry.entry_id, "unit_1")
        unit_2_id = _unit_device_id(hass, entry.entry_id, "unit_2")

        with pytest.raises(ServiceValidationError) as missing_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                blocking=True,
            )
        assert missing_err.value.translation_key == "no_valid_units"

        with pytest.raises(ServiceValidationError) as unknown_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: "non-existent-device"},
                blocking=True,
            )
        assert unknown_err.value.translation_key == "no_valid_units"

        # M-WRG-S max airflow is 97 m³/h: 100 m³/h must fail before writing to Unit 1 too.
        with pytest.raises(ServiceValidationError) as range_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 100, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: [unit_1_id, unit_2_id]},
                blocking=True,
            )
        assert range_err.value.translation_key == "airflow_out_of_range"
        write_level.assert_not_awaited()

        for bad_airflow in (True, 35.9, "35.9", float("inf"), float("nan"), "abc", None):
            with pytest.raises(vol.Invalid):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SET_AIRFLOW,
                    {ATTR_SUPPLY_AIRFLOW: bad_airflow, ATTR_EXTRACT_AIRFLOW: 30},
                    target={ATTR_DEVICE_ID: unit_1_id},
                    blocking=True,
                )

        # Non-fan entities do not resolve to fan targets.
        sensor_entity_id = er.async_get(hass).async_get_entity_id(
            Platform.SENSOR, DOMAIN, f"{DOMAIN}_{entry.entry_id}_unit_1_exhaust_temperature"
        )
        assert sensor_entity_id is not None
        with pytest.raises(ServiceValidationError) as non_fan_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_ENTITY_ID: sensor_entity_id},
                blocking=True,
            )
        assert non_fan_err.value.translation_key == "no_valid_units"

        # Unloaded entries are ignored and rejected cleanly.
        assert await hass.config_entries.async_unload(entry.entry_id)
        with pytest.raises(ServiceValidationError) as unloaded_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: unit_1_id},
                blocking=True,
            )
        assert unloaded_err.value.translation_key == "no_valid_units"


class TestSetCrossVentilationService:
    async def test_balances_airflow_across_unequal_unit_groups(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("ii_plain", "ii_plain", "ii_plain", "ii_plain", "ii_plain")
        coordinator = entry.runtime_data.coordinator
        write_unbalanced = coordinator.client.write_unbalanced_levels
        ids = [_unit_device_id(hass, entry.entry_id, f"unit_{i}") for i in range(1, 6)]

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
        assert [call.args for call in write_unbalanced.await_args_list] == [
            (coordinator.rooms[0], 35, 0),
            (coordinator.rooms[1], 35, 0),
            (coordinator.rooms[2], 35, 0),
            (coordinator.rooms[3], 0, 53),
            (coordinator.rooms[4], 0, 52),
        ]

        # With balance_airflow=False each unit runs at the requested per-unit airflow.
        write_unbalanced.reset_mock()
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
        assert [call.args for call in write_unbalanced.await_args_list] == [
            (coordinator.rooms[0], 40, 0),
            (coordinator.rooms[1], 40, 0),
            (coordinator.rooms[3], 0, 40),
        ]
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_rejects_invalid_overlapping_excessive_or_frost_protected_units(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("ii_plain", "ii_plain", "ii_plain")
        coordinator = entry.runtime_data.coordinator
        write_unbalanced = coordinator.client.write_unbalanced_levels
        ids = [_unit_device_id(hass, entry.entry_id, f"unit_{i}") for i in range(1, 4)]
        gateway_id = _gateway_device_id(hass, entry.entry_id)

        with pytest.raises(ServiceValidationError) as empty_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {ATTR_SUPPLY_DEVICES: [], ATTR_EXTRACT_DEVICES: [ids[1]], ATTR_AIRFLOW: 40},
                blocking=True,
            )
        assert empty_err.value.translation_key == "no_valid_units"

        for bad_id in ("missing-device", gateway_id):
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
            assert bad_dev_err.value.translation_key == "invalid_unit_device"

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
        assert overlap_err.value.translation_key == "overlapping_cross_ventilation_units"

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
        assert zero_err.value.translation_key == "airflow_out_of_range"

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
        assert overflow_err.value.translation_key == "airflow_out_of_range"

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
        coordinator.async_set_updated_data({"unit_2": frost_state})
        assert not coordinator.read_group_fresh("unit_2", "status")
        assert coordinator.read_group_available("unit_2", "status")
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
        assert frost_err.value.translation_key == "cross_ventilation_frost_protection"
        write_unbalanced.assert_not_awaited()
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_mixed_model_remainder_distribution_is_order_independent(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("s_plain", "ii_plain", "ii_plain", "ii_plain", "ii_plain")
        coordinator = entry.runtime_data.coordinator
        write_unbalanced = coordinator.client.write_unbalanced_levels
        ids = [_unit_device_id(hass, entry.entry_id, f"unit_{i}") for i in range(1, 6)]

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
        assert [call.args for call in write_unbalanced.await_args_list[:2]] == [
            (coordinator.rooms[0], 97, 0),
            (coordinator.rooms[1], 98, 0),
        ]
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_non_meltem_and_unloaded_devices_are_ignored(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        entry = await setup_units("ii_plain")
        foreign_entry = MockConfigEntry(domain="other_domain", title="Other")
        foreign_entry.add_to_hass(hass)
        device_registry = dr.async_get(hass)
        foreign_device = device_registry.async_get_or_create(
            config_entry_id=foreign_entry.entry_id,
            identifiers={("other_domain", "dev-1")},
            name="Other Device",
        )
        non_meltem_on_entry = device_registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={("other_domain", "not-meltem")},
            name="Non-Meltem Identifier",
        )
        # Also test a loaded entry missing runtime_data and a device without config_entry_id.
        from custom_components.meltem_ventilation.services import (
            _loaded_coordinators,
            _unit_for_device,
        )

        coordinators = _loaded_coordinators(hass)
        assert _unit_for_device(foreign_device, coordinators) is None
        assert _unit_for_device(non_meltem_on_entry, coordinators) is None

        orphan = cast(
            dr.DeviceEntry,
            SimpleNamespace(config_entry_id=None, identifiers={(DOMAIN, "unit_1")}),
        )
        assert _unit_for_device(orphan, coordinators) is None

        saved_runtime = entry.runtime_data
        delattr(entry, "runtime_data")
        try:
            assert _loaded_coordinators(hass) == {}
        finally:
            entry.runtime_data = saved_runtime
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_partial_write_failure_lists_already_updated_units(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        from homeassistant.exceptions import HomeAssistantError

        entry = await setup_units("ii_plain", "ii_plain")
        coordinator = entry.runtime_data.coordinator
        ids = [_unit_device_id(hass, entry.entry_id, f"unit_{i}") for i in (1, 2)]

        # First unit succeeds, second unit fails -> raises partial_write_failed.
        async def _fail_second(room_key: str, _supply: int, _extract: int) -> None:
            if room_key == "unit_2":
                raise HomeAssistantError(
                    translation_domain=DOMAIN,
                    translation_key="write_failed",
                    translation_placeholders={"unit": "Unit 2"},
                )

        coordinator.async_set_airflow = AsyncMock(side_effect=_fail_second)
        with pytest.raises(HomeAssistantError) as err:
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

        assert err.value.translation_key == "partial_write_failed"
        assert err.value.translation_placeholders == {
            "unit": "Meltem Modbus Unit 2",
            "updated_units": "Meltem Modbus Unit 1",
        }

        # Failure on the very first unit re-raises the original write error unchanged.
        async def _fail_first(_room_key: str, _supply: int, _extract: int) -> None:
            raise HomeAssistantError(
                translation_domain=DOMAIN,
                translation_key="write_failed",
                translation_placeholders={"unit": "Unit 1"},
            )

        coordinator.async_set_airflow = AsyncMock(side_effect=_fail_first)
        with pytest.raises(HomeAssistantError) as first_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_AIRFLOW,
                {ATTR_SUPPLY_AIRFLOW: 30, ATTR_EXTRACT_AIRFLOW: 30},
                target={ATTR_DEVICE_ID: ids[0]},
                blocking=True,
            )

        assert first_err.value.translation_key == "write_failed"
        assert await hass.config_entries.async_unload(entry.entry_id)


class TestExportDashboardConfigService:
    async def test_exports_yaml_json_and_single_views_without_modbus_io(
        self, hass: HomeAssistant, setup_units: SetupUnits
    ) -> None:
        import json

        import yaml

        # Works cleanly even before any config entry is loaded.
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
        assert empty_res["filename"] == "meltem-ventilation-dashboard.yaml"
        assert isinstance(empty_res["content"], str)
        assert yaml.safe_load(empty_res["content"]) == empty_res["config"]

        # With loaded units, exports full dashboard in YAML & JSON and individual views cleanly.
        entry = await setup_units("ii_fc", "s_plain")
        read_room = entry.runtime_data.coordinator.client.read_room
        read_room.reset_mock()

        full_de = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_FORMAT: "yaml", ATTR_LANGUAGE: "de"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(full_de, dict)
        assert full_de["language"] == "de"
        full_cfg = full_de["config"]
        assert isinstance(full_cfg, dict)
        assert full_cfg["title"] == "Meltem Lüftung"
        raw_views = full_cfg["views"]
        assert isinstance(raw_views, list)
        view_paths = [v["path"] for v in raw_views if isinstance(v, dict)]
        assert "overview" in view_paths
        assert "cross-ventilation" in view_paths
        assert "climate" in view_paths
        assert "maintenance" in view_paths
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
        assert room_json["filename"] == "meltem-ventilation-room-unit-1.json"
        assert isinstance(room_json["content"], str)
        room_cfg = room_json["config"]
        assert isinstance(room_cfg, dict)
        assert json.loads(room_json["content"]) == room_cfg
        assert room_cfg["subview"] is True

        maint_yaml = await hass.services.async_call(
            DOMAIN,
            SERVICE_EXPORT_DASHBOARD_CONFIG,
            {ATTR_VIEW: "maintenance", ATTR_LANGUAGE: "en"},
            blocking=True,
            return_response=True,
        )
        assert isinstance(maint_yaml, dict)
        assert maint_yaml["filename"] == "meltem-ventilation-maintenance.yaml"
        maint_cfg = maint_yaml["config"]
        assert isinstance(maint_cfg, dict)
        assert maint_cfg["path"] == "maintenance"

        # Unknown or missing room on view="room" raises ServiceValidationError instead of
        # silently exporting the overview with a bogus room filename.
        with pytest.raises(ServiceValidationError) as missing_room_err:
            await hass.services.async_call(
                DOMAIN,
                SERVICE_EXPORT_DASHBOARD_CONFIG,
                {ATTR_VIEW: "room", ATTR_UNIT: "nonexistent"},
                blocking=True,
                return_response=True,
            )
        assert missing_room_err.value.translation_key == "no_valid_units"

        # Zero Modbus reads triggered by dashboard exports.
        read_room.assert_not_awaited()
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_export_dashboard_config_resolves_room_on_second_gateway(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        patch_meltem_client(
            monkeypatch,
            resolve_port=True,
            async_read_gateway_node_count=2,
            async_read_gateway_rf_statistics=GatewayRfStatistics(10, 20, 0.1, 0.1),
        )
        assert await async_setup_component(hass, DOMAIN, {})
        entry1 = await setup_meltem_entry(
            hass,
            [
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
        entry2 = await setup_meltem_entry(
            hass,
            [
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
        assert res["filename"] == "meltem-ventilation-room-unit-1.json"

        assert await hass.config_entries.async_unload(entry1.entry_id)
        assert await hass.config_entries.async_unload(entry2.entry_id)
