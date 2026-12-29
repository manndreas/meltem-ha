"""Tests for unit subentry helpers, display-name resolution, and gateway aggregates."""

from __future__ import annotations

from dataclasses import replace
from types import MappingProxyType, SimpleNamespace
from typing import Any, cast
from unittest.mock import MagicMock, patch

import pytest
from homeassistant.config_entries import ConfigEntryState, ConfigSubentry
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_NAME_IS_DEVICE_NAME,
    CONF_PROFILE,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DOMAIN,
    SUBENTRY_TYPE_UNIT,
)
from custom_components.meltem_ventilation.modbus_helpers import supported_entity_keys_for_profile
from custom_components.meltem_ventilation.models import MeltemRuntimeData, RoomConfig, RoomState
from custom_components.meltem_ventilation.units import (
    GatewayAggregateKey,
    device_area_name,
    device_display_name,
    gateway_aggregate,
    loaded_coordinator,
    resolve_unit_display_name,
    room_config,
    unit_data,
    unit_rooms,
    unit_subentries,
    unit_subentry,
    unit_subentry_data,
)

from .common import mock_coordinator


def _sample_room(**overrides: Any) -> dict[str, Any]:
    return {
        CONF_UNIT_KEY: "slave_2",
        "name": "Living Room",
        CONF_SLAVE: 2,
        CONF_PROFILE: "ii_fc",
        "preview": "ID 116852 | CO2",
        "product_id": 116852,
        "app_setup_code": "R000001",
        CONF_NAME_IS_DEVICE_NAME: True,
        **overrides,
    }


class TestUnitSubentries:
    def test_unit_data_drops_name_none_values_and_legacy_keys(self) -> None:
        raw = _sample_room(
            preview=None,
            app_setup_code=None,
            supported_entity_keys=["supply_air_flow"],
            extra_legacy_field="ignored",
        )
        assert unit_data(raw) == {
            CONF_UNIT_KEY: "slave_2",
            CONF_SLAVE: 2,
            CONF_PROFILE: "ii_fc",
            "product_id": 116852,
            CONF_NAME_IS_DEVICE_NAME: True,
        }

    def test_unit_subentry_data_and_unit_subentry_build_immutable_subentry(self) -> None:
        room = _sample_room()
        subentry_data = unit_subentry_data(room)
        assert subentry_data["subentry_type"] == SUBENTRY_TYPE_UNIT
        assert subentry_data["title"] == "Living Room"
        assert subentry_data["unique_id"] == "2"
        assert "name" not in subentry_data["data"]

        subentry = unit_subentry(room)
        assert isinstance(subentry.data, MappingProxyType)
        assert subentry.title == "Living Room"
        assert subentry.unique_id == "2"

        cleared = unit_subentry(room, clear_unique_id=True)
        assert cleared.unique_id is None

    def test_unit_subentries_and_unit_rooms_sort_by_slave_and_filter_subentry_type(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            data={},
            subentries_data=[
                unit_subentry_data(_sample_room(key="unit_5", name="Office", slave=5)),
                unit_subentry_data(_sample_room(key="unit_2", name="Living", slave=2)),
                {
                    "data": {"key": "other", "slave": 1},
                    "subentry_type": "other_type",
                    "title": "Ignored",
                    "unique_id": "other-1",
                },
            ],
        )
        entry.add_to_hass(hass)

        ordered = unit_subentries(entry)
        assert [sub.data[CONF_SLAVE] for sub in ordered] == [2, 5]

        rooms = unit_rooms(entry)
        assert list(rooms) == [2, 5]
        assert rooms[2]["name"] == "Living"
        assert rooms[5]["name"] == "Office"

    def test_room_config_coerces_optional_fields_and_derives_profile_entities(self) -> None:
        subentry = ConfigSubentry(
            data=MappingProxyType(
                {
                    CONF_UNIT_KEY: "slave_3",
                    CONF_SLAVE: "3",
                    CONF_PROFILE: "ii_f",
                    "preview": "  ID 116851 | humidity  ",
                    "product_id": "116851",
                    "app_setup_code": "  R00AB12  ",
                    CONF_NAME_IS_DEVICE_NAME: True,
                }
            ),
            subentry_type=SUBENTRY_TYPE_UNIT,
            title="Bedroom",
            unique_id="3",
        )

        config = room_config(subentry)
        assert config == RoomConfig(
            key="slave_3",
            name="Bedroom",
            profile="ii_f",
            slave=3,
            preview="ID 116851 | humidity",
            product_id=116851,
            app_setup_code="R00AB12",
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("ii_f")),
            subentry_id=subentry.subentry_id,
            name_is_device_name=True,
        )

    @pytest.mark.parametrize(
        ("raw_preview", "raw_product_id", "raw_code", "raw_flag"),
        [
            ("   ", True, "   ", "yes"),
            (123, "not-an-int", 123, 1),
            (None, None, False, False),
        ],
    )
    def test_room_config_rejects_blank_and_non_string_optional_values(
        self,
        raw_preview: object,
        raw_product_id: object,
        raw_code: object,
        raw_flag: object,
    ) -> None:
        subentry = ConfigSubentry(
            data=MappingProxyType(
                {
                    CONF_UNIT_KEY: "slave_2",
                    CONF_SLAVE: 2,
                    CONF_PROFILE: "ii_plain",
                    "preview": raw_preview,
                    "product_id": raw_product_id,
                    "app_setup_code": raw_code,
                    CONF_NAME_IS_DEVICE_NAME: raw_flag,
                }
            ),
            subentry_type=SUBENTRY_TYPE_UNIT,
            title="Unit",
            unique_id="2",
        )

        config = room_config(subentry)
        assert config.preview is None
        assert config.product_id is None
        assert config.app_setup_code is None
        assert config.name_is_device_name is False


class TestLoadedCoordinator:
    def test_loaded_coordinator_checks_entry_state_and_runtime_data(
        self, hass: HomeAssistant
    ) -> None:
        assert loaded_coordinator(None) is None

        entry = MockConfigEntry(domain=DOMAIN, data={})
        entry.add_to_hass(hass)
        assert loaded_coordinator(entry) is None

        coordinator = mock_coordinator()
        entry.mock_state(hass, ConfigEntryState.SETUP_RETRY)
        entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
        assert loaded_coordinator(entry) is None

        entry.mock_state(hass, ConfigEntryState.LOADED)
        assert loaded_coordinator(entry) is coordinator

        coordinator.is_unloading = True
        assert loaded_coordinator(entry) is None

        coordinator.is_unloading = False
        coordinator.polling_stopped = True
        assert loaded_coordinator(entry) is None

        # A bare MagicMock has truthy auto-created attributes; only an explicit True stops access.
        mock_only = MagicMock()
        entry.runtime_data = MeltemRuntimeData(coordinator=mock_only)
        assert loaded_coordinator(entry) is mock_only

        delattr(entry, "runtime_data")
        assert loaded_coordinator(entry) is None


class TestUnitDisplayNames:
    def test_device_display_name_trims_and_ignores_blank_names(self) -> None:
        assert device_display_name(None, "Fallback") == "Fallback"

        blank_user = cast(
            dr.DeviceEntry,
            SimpleNamespace(name_by_user="   ", name="  Meltem M-WRG-II  "),
        )
        assert device_display_name(blank_user, "Fallback") == "Meltem M-WRG-II"

        trimmed_user = cast(
            dr.DeviceEntry,
            SimpleNamespace(name_by_user="  Kitchen  ", name="Meltem M-WRG-II"),
        )
        assert device_display_name(trimmed_user, "Fallback") == "Kitchen"

        both_blank = cast(
            dr.DeviceEntry,
            SimpleNamespace(name_by_user=" ", name="\t"),
        )
        assert device_display_name(both_blank, "Fallback") == "Fallback"

    def test_device_area_name_handles_missing_and_stale_areas(self, hass: HomeAssistant) -> None:
        entry = MockConfigEntry(domain=DOMAIN, data={})
        entry.add_to_hass(hass)
        dev_reg = dr.async_get(hass)
        area_reg = ar.async_get(hass)
        area = area_reg.async_create("Living Room")
        device = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "slave_2")},
            name="Unit 1",
        )

        assert device_area_name(hass, None) is None
        assert device_area_name(hass, device) is None

        updated = dev_reg.async_update_device(device.id, area_id=area.id)
        assert device_area_name(hass, updated) == "Living Room"

        with patch.object(ar.AreaRegistry, "async_get_area", return_value=None):
            assert device_area_name(hass, updated) is None

    def test_resolve_unit_display_name_disambiguation_rules(self, hass: HomeAssistant) -> None:
        entry = MockConfigEntry(domain=DOMAIN, data={})
        entry.add_to_hass(hass)
        dev_reg = dr.async_get(hass)
        area_reg = ar.async_get(hass)
        living = area_reg.async_create("Wohnzimmer")
        bath = area_reg.async_create("Badezimmer")
        office = area_reg.async_create("Arbeitszimmer")

        r1 = RoomConfig(key="slave_2", name="Lüftung", profile="ii_plain", slave=2)
        r2 = RoomConfig(key="slave_3", name="Lüftung", profile="ii_plain", slave=3)
        r3 = RoomConfig(key="slave_4", name="Lüftung", profile="ii_plain", slave=4)
        rooms = [r1, r2, r3]

        # Unregistered devices fall back to RoomConfig.name without area prefixes.
        assert resolve_unit_display_name(hass, entry.entry_id, rooms, r1) == "Lüftung"

        d1 = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, r1.key)}, name="Lüftung"
        )
        d2 = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, r2.key)}, name="Lüftung"
        )
        d3 = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id, identifiers={(DOMAIN, r3.key)}, name="Lüftung"
        )

        # Shared generic name (even with surrounding spaces/case differences) in unique areas
        # resolves directly to the area name.
        dev_reg.async_update_device(d1.id, name_by_user=" Lüftung ", area_id=living.id)
        dev_reg.async_update_device(d2.id, name_by_user="lüftung", area_id=bath.id)
        dev_reg.async_update_device(d3.id, name_by_user="Lüftung", area_id=office.id)
        assert resolve_unit_display_name(hass, entry.entry_id, rooms, r1) == "Wohnzimmer"
        assert resolve_unit_display_name(hass, entry.entry_id, rooms, r2) == "Badezimmer"

        # Two units in the same area always keep "{area} · {device}".
        dev_reg.async_update_device(d2.id, name_by_user="Lüftung", area_id=living.id)
        assert resolve_unit_display_name(hass, entry.entry_id, rooms, r1) == "Wohnzimmer · Lüftung"

        # Distinct device names in distinct areas keep "{area} · {device}".
        dev_reg.async_update_device(d1.id, name_by_user="Nord", area_id=living.id)
        dev_reg.async_update_device(d2.id, name_by_user="Süd", area_id=bath.id)
        dev_reg.async_update_device(d3.id, name_by_user="Ost", area_id=office.id)
        assert resolve_unit_display_name(hass, entry.entry_id, rooms, r1) == "Wohnzimmer · Nord"

        # Area name already contained in the device name is not duplicated.
        dev_reg.async_update_device(d1.id, name_by_user="Wohnzimmer Nord", area_id=living.id)
        assert resolve_unit_display_name(hass, entry.entry_id, rooms, r1) == "Wohnzimmer Nord"


class TestGatewayAggregate:
    def test_airflow_aggregates_handle_unsupported_entity_key_and_outage_short_circuit(
        self,
    ) -> None:
        supported = RoomConfig(key="unit_1", name="Living", profile="ii_plain", slave=2)
        without_extract = replace(
            RoomConfig(key="unit_2", name="Office", profile="ii_plain", slave=3),
            supported_entity_keys=frozenset({"supply_air_flow"}),
        )
        coordinator = mock_coordinator(
            data={
                "unit_1": RoomState(supply_air_flow=40, extract_air_flow=30),
                "unit_2": RoomState(supply_air_flow=20, extract_air_flow=20),
            }
        )
        coordinator.rooms = [supported, without_extract]

        assert gateway_aggregate(coordinator, "supply_air_flow").value == 60
        extract = gateway_aggregate(coordinator, "extract_air_flow")
        assert extract.value is None
        assert extract.attributes == {"complete": False, "unknown_units": {"unit_2": "Office"}}
        delta = gateway_aggregate(coordinator, "airflow_delta")
        assert delta.value is None
        assert delta.attributes == {"complete": False, "unknown_units": {"unit_2": "Office"}}

        # Failed coordinator update short-circuits without checking per-room availability.
        coordinator.room_available.reset_mock()
        coordinator.read_group_available.reset_mock()
        coordinator.last_update_success = False
        outage = gateway_aggregate(coordinator, "supply_air_flow")
        assert outage.value is None
        assert outage.attributes == {
            "complete": False,
            "unknown_units": {"unit_1": "Living", "unit_2": "Office"},
        }
        coordinator.room_available.assert_not_called()
        coordinator.read_group_available.assert_not_called()

    @pytest.mark.parametrize(
        ("key", "state", "expected"),
        [
            (
                "heat_recovery_power",
                RoomState(
                    outdoor_air_temperature=0.0,
                    extract_air_temperature=20.0,
                    supply_air_temperature=15.0,
                    supply_air_flow=0,
                    extract_air_flow=0,
                ),
                0.0,
            ),
            (
                "heat_loss_power",
                RoomState(
                    outdoor_air_temperature=0.0,
                    extract_air_temperature=20.0,
                    supply_air_temperature=15.0,
                    supply_air_flow=40,
                    extract_air_flow=0,
                ),
                None,
            ),
        ],
    )
    def test_thermal_power_aggregates_handle_zero_and_one_sided_flow(
        self,
        key: GatewayAggregateKey,
        state: RoomState,
        expected: float | None,
    ) -> None:
        capable = RoomConfig(key="unit_1", name="Living", profile="ii_f", slave=2)
        plain = RoomConfig(key="unit_2", name="Hallway", profile="ii_plain", slave=3)
        coordinator = mock_coordinator(
            data={"unit_1": state, "unit_2": RoomState(supply_air_flow=30)}
        )
        coordinator.rooms = [capable, plain]

        result = gateway_aggregate(coordinator, key)
        if expected is None:
            assert result.value is None
            assert result.attributes == {"complete": False, "unknown_units": {"unit_1": "Living"}}
        else:
            assert result.value == pytest.approx(expected)
            assert result.attributes == {"complete": True, "unknown_units": {}}

    def test_missing_state_and_unavailable_room_mark_unit_unknown(self) -> None:
        r1 = RoomConfig(key="unit_1", name="Living", profile="ii_plain", slave=2)
        r2 = RoomConfig(key="unit_2", name="Bath", profile="ii_plain", slave=3)
        coordinator = mock_coordinator(data={"unit_1": RoomState(supply_air_flow=30)})
        coordinator.rooms = [r1, r2]
        coordinator.room_available.side_effect = lambda room_key: room_key != "unit_1"

        result = gateway_aggregate(coordinator, "supply_air_flow")
        assert result.value is None
        assert result.attributes == {
            "complete": False,
            "unknown_units": {"unit_1": "Living", "unit_2": "Bath"},
        }
