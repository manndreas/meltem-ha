"""Tests for shared config-flow and unit-matching helpers."""

from __future__ import annotations

from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from modbus_connection import ClientClosedError
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MODBUS_TCP_PORT,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DEFAULT_MODBUS_TCP_PORT,
    DEFAULT_NETWORK_PORT,
    DEFAULT_PORT,
    DOMAIN,
)
from custom_components.meltem_ventilation.flow_helpers import (
    PortInUseError,
    async_probe_units,
    build_rooms_from_profiles,
    connection_error,
    connection_schema,
    default_room_name,
    detected_profile_default,
    device_names_by_slave,
    match_existing_rooms,
    new_unit,
    profile_defaults,
    profile_field_key,
    profile_mismatches,
    stored_unit_probe,
    temporary_units,
    unit_details,
    unit_detected_sensors,
)
from custom_components.meltem_ventilation.gateway_connection import (
    ModbusTcpGatewayConnection,
    RtuTcpGatewayConnection,
    SerialGatewayConnection,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    UnitProbeResult,
)


class TestConfigFlowHelpers:
    def test_connection_schema_sanitizes_invalid_hidden_field_values(self) -> None:
        schema = connection_schema(
            RtuTcpGatewayConnection("bridge.local", 15020),
            values={
                CONF_CONNECTION_TYPE: "invalid_type",
                CONF_PORT: 123,
                CONF_HOST: 456,
                CONF_NETWORK_PORT: -1,
                CONF_MODBUS_TCP_PORT: 70000,
            },
            serial_ports=["", "   ", "/dev/ttyUSB0", "/dev/ttyUSB0"],
        )

        defaults = schema({})
        assert defaults == {
            CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
            CONF_PORT: DEFAULT_PORT,
            CONF_HOST: "bridge.local",
            CONF_NETWORK_PORT: 15020,
            CONF_MODBUS_TCP_PORT: DEFAULT_MODBUS_TCP_PORT,
        }

        mbap_schema = connection_schema(
            ModbusTcpGatewayConnection("bridge.local", 1502),
            values={
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bad host",
                CONF_NETWORK_PORT: "6000",
                CONF_MODBUS_TCP_PORT: "2502",
            },
        )
        assert mbap_schema({}) == {
            CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
            CONF_PORT: DEFAULT_PORT,
            CONF_HOST: "bad host",
            CONF_NETWORK_PORT: 6000,
            CONF_MODBUS_TCP_PORT: 2502,
        }

        serial_schema = connection_schema(
            SerialGatewayConnection("/dev/ttyACM0"),
            values={
                CONF_CONNECTION_TYPE: CONNECTION_SERIAL,
                CONF_PORT: "socket://bridge:5020",
                CONF_HOST: 999,
                CONF_NETWORK_PORT: True,
                CONF_MODBUS_TCP_PORT: "not-a-port",
            },
        )
        assert serial_schema({}) == {
            CONF_CONNECTION_TYPE: CONNECTION_SERIAL,
            CONF_PORT: "socket://bridge:5020",
            CONF_HOST: "",
            CONF_NETWORK_PORT: DEFAULT_NETWORK_PORT,
            CONF_MODBUS_TCP_PORT: DEFAULT_MODBUS_TCP_PORT,
        }

    def test_detected_profile_defaults_map_capabilities_to_ii_profiles(self) -> None:
        assert detected_profile_default(UnitProbeResult("plain", None)) == "ii_plain"
        assert detected_profile_default(UnitProbeResult("f", None)) == "ii_f"
        assert detected_profile_default(UnitProbeResult("fc", None)) == "ii_fc"
        assert detected_profile_default(UnitProbeResult("fc_voc", None)) == "ii_fc_voc"
        assert detected_profile_default(UnitProbeResult("unknown", None)) == "ii_plain"
        assert detected_profile_default(None) == "ii_plain"
        assert detected_profile_default(UnitProbeResult("f", None, product_id=116819)) == "s_f"
        assert detected_profile_default(UnitProbeResult("fc_voc", None, product_id=116819)) == (
            "s_fc"
        )
        assert detected_profile_default(UnitProbeResult("unknown", None, product_id=116819)) == (
            "s_plain"
        )

    def test_profile_defaults_prioritize_valid_submission_then_stored_then_probe(self) -> None:
        probes = {
            2: UnitProbeResult("fc", "CO2"),
            3: UnitProbeResult("f", "humidity"),
            4: UnitProbeResult("fc_voc", "VOC"),
        }
        existing = {
            2: {"profile": "s_f"},
            3: {"profile": "legacy_unknown"},
        }
        selected = {
            "slave_2": "ii_plain",
            "slave_4": "invalid_choice",
        }
        assert profile_defaults(
            [2, 3, 4],
            probes,
            existing_rooms_by_slave=existing,
            selected_profiles=selected,
        ) == {
            2: "ii_plain",
            3: "ii_f",
            4: "ii_fc_voc",
        }

    def test_profile_field_keys_are_stable_per_modbus_address(self) -> None:
        assert profile_field_key(2) == "slave_2"
        assert profile_field_key(16) == "slave_16"

    def test_unit_details_lists_preview_and_device_name(self) -> None:
        assert unit_details([2], {}) == "- **2**"
        probe = UnitProbeResult("plain", "unused", 116852, "R000001")
        assert unit_details([2], {2: probe}) == "- **2**: M-WRG-II (R000001)"
        assert (
            unit_details([2], {2: probe}, {2: "Wohnzimmer"})
            == "- **2**: Wohnzimmer · M-WRG-II (R000001)"
        )
        assert unit_details([2], {2: UnitProbeResult("plain", None, 999, "R000001")}) == (
            "- **2**: R000001"
        )
        assert unit_details([2], {2: UnitProbeResult("plain", None, 116852)}) == (
            "- **2**: M-WRG-II"
        )
        assert unit_details([2], {2: UnitProbeResult("plain", None, None, "   ")}, {2: "   "}) == (
            "- **2**"
        )

    def test_unit_detected_sensors_summarizes_probe_suffix(self) -> None:
        assert unit_detected_sensors(None) == "?"
        assert unit_detected_sensors(UnitProbeResult("fc", None)) == "?"
        assert unit_detected_sensors(UnitProbeResult("plain", "basic")) == "–"
        assert unit_detected_sensors(UnitProbeResult("f", "humidity")) == "rH"
        assert unit_detected_sensors(UnitProbeResult("fc", "CO2")) == "rH, CO2"
        assert unit_detected_sensors(UnitProbeResult("fc_voc", "VOC")) == "rH, CO2, VOC"
        assert unit_detected_sensors(UnitProbeResult("other", "other")) == "–"

    def test_profile_mismatches_only_warn_for_known_different_families(self) -> None:
        probes = {
            2: UnitProbeResult("plain", None, 116852),
            3: UnitProbeResult("plain", None, 116819),
            4: UnitProbeResult("plain", None, 999),
            5: UnitProbeResult("plain", None),
        }
        assert (
            profile_mismatches(
                {2: "s_f", 3: "ii_fc", 4: "s_plain", 5: "s_plain", 6: "s_plain"}, probes
            )
            == "- **2**: M-WRG-II → M-WRG-S (-F)\n- **3**: M-WRG → M-WRG-II (-FC)"
        )
        assert profile_mismatches({2: "ii_plain", 3: "s_plain"}, probes) == ""
        assert (
            profile_mismatches({2: "custom_profile"}, probes)
            == "- **2**: M-WRG-II → custom_profile"
        )

    def test_stored_unit_probe_uses_only_valid_identity_fields(self) -> None:
        probe = stored_unit_probe({"product_id": 116852, "app_setup_code": "R000001"})
        assert (probe.product_id, probe.app_setup_code) == (116852, "R000001")
        probe = stored_unit_probe({"product_id": "116852", "app_setup_code": 123})
        assert (probe.product_id, probe.app_setup_code) == (None, None)
        probe = stored_unit_probe({"product_id": True, "app_setup_code": "  "})
        assert (probe.product_id, probe.app_setup_code) == (None, None)
        probe = stored_unit_probe({"product_id": True, "app_setup_code": " R000001 "})
        assert (probe.product_id, probe.app_setup_code) == (None, "R000001")

    def test_device_names_by_slave_ignores_whitespace_only_user_names(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        registry = dr.async_get(hass)
        dev_1 = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Unit 1",
        )
        dev_2 = registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_2")},
            name="Unit 2",
        )
        registry.async_update_device(dev_1.id, name_by_user="  Living Room  ")
        registry.async_update_device(dev_2.id, name_by_user="   ")

        names = device_names_by_slave(
            hass,
            entry.entry_id,
            [
                {"key": "unit_1", "slave": 2},
                {"key": "unit_2", "slave": 3},
                {"key": "unit_3", "slave": 4},
            ],
        )
        assert names == {2: "Living Room"}

    def test_match_existing_rooms_accepts_single_pass_iterable(self) -> None:
        slaves = (slave for slave in (2, 3))
        matched = match_existing_rooms(
            slaves,
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code="R0000BB"),
                3: UnitProbeResult("plain", None, app_setup_code="R0000AA"),
            },
            existing_rooms_by_slave={
                2: {"key": "unit_1", "slave": 2, "app_setup_code": "R0000AA"},
                3: {"key": "unit_2", "slave": 3, "app_setup_code": "R0000BB"},
            },
        )
        assert matched[2]["key"] == "unit_2"
        assert matched[3]["key"] == "unit_1"

    def test_match_existing_rooms_deduplicates_slaves_and_ignores_blank_codes(self) -> None:
        matched = match_existing_rooms(
            [2, 2, 4],
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code=" R0000AA "),
                4: UnitProbeResult("plain", None, app_setup_code="   "),
            },
            existing_rooms_by_slave={
                3: {"key": "unit_1", "slave": 3, "app_setup_code": "R0000AA"},
                5: {"key": "unit_2", "slave": 5, "app_setup_code": "   "},
            },
        )
        assert set(matched) == {2}
        assert matched[2]["key"] == "unit_1"
        assert matched[2]["slave"] == 2

    def test_build_rooms_reserves_keys_of_unmatched_existing_rooms(self) -> None:
        # Unit A originally had key "slave_3" and later moved to slave 4; now
        # Unit A is gone and a new unit took slave 3.
        rooms = build_rooms_from_profiles(
            [2, 3],
            {"slave_2": "ii_plain", "slave_3": "ii_plain"},
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code="R0000BB"),
                3: UnitProbeResult("plain", None, app_setup_code="R0000CC"),
            },
            existing_rooms_by_slave={
                2: {"key": "slave_2", "name": "Living", "app_setup_code": "R0000BB"},
                4: {"key": "slave_3", "name": "Bedroom", "app_setup_code": "R0000AA"},
            },
        )
        assert [(room["key"], room["slave"]) for room in rooms] == [
            ("slave_2", 2),
            ("slave_3_2", 3),
        ]

    def test_build_rooms_retains_stored_setup_code_when_probe_failed(self) -> None:
        rooms = build_rooms_from_profiles(
            [2],
            {"slave_2": "ii_plain"},
            probe_results_by_slave={2: UnitProbeResult("plain", None)},
            existing_rooms_by_slave={
                2: {
                    "key": "unit_1",
                    "name": "Living",
                    "preview": "R-Code R0000AA | basic",
                    "product_id": 116852,
                    "app_setup_code": "R0000AA",
                }
            },
        )
        assert rooms == [
            {
                "key": "unit_1",
                "name": "Living",
                "slave": 2,
                "profile": "ii_plain",
                "preview": "R-Code R0000AA | basic",
                "product_id": 116852,
                "app_setup_code": "R0000AA",
            }
        ]

    def test_build_rooms_handles_blank_existing_key_and_invalid_stored_metadata(self) -> None:
        rooms = build_rooms_from_profiles(
            [2, 2],
            {"slave_2": "ii_plain"},
            existing_rooms_by_slave={
                2: {
                    "key": "   ",
                    "name": "   ",
                    "product_id": True,
                    "app_setup_code": "   ",
                    "preview": "   ",
                },
                5: {"key": "slave_2", "name": "Other"},
            },
        )
        assert rooms == [
            {
                "key": "slave_2_2",
                "name": "Meltem M-WRG-II",
                "slave": 2,
                "profile": "ii_plain",
                "preview": None,
                "name_is_device_name": True,
            }
        ]

    def test_build_rooms_from_profiles_preserves_existing_metadata(self) -> None:
        selected_profiles = {"slave_2": "ii_plain"}
        rooms = build_rooms_from_profiles(
            [2],
            selected_profiles,
            probe_results_by_slave={
                2: UnitProbeResult("plain", "ID 116852 | basic", product_id=116852)
            },
            existing_rooms_by_slave={
                2: {
                    "key": "bathroom",
                    "name": "Bathroom",
                    "supported_entity_keys": ["level"],
                }
            },
        )

        assert rooms == [
            {
                "key": "bathroom",
                "name": "Bathroom",
                "slave": 2,
                "profile": "ii_plain",
                "preview": "ID 116852 | basic",
                "product_id": 116852,
            }
        ]

    def test_build_rooms_from_profiles_uses_stable_field_keys(self) -> None:
        selected_profiles = {"slave_2": "ii_plain"}
        rooms = build_rooms_from_profiles(
            [2],
            selected_profiles,
            probe_results_by_slave={
                2: UnitProbeResult("plain", "ID 116852 | basic", product_id=116852)
            },
        )

        assert rooms[0]["profile"] == "ii_plain"
        assert rooms[0]["name"] == "Meltem M-WRG-II"
        assert rooms[0]["name_is_device_name"] is True

    def test_default_room_name(self) -> None:
        assert default_room_name("ii_fc_voc", "R000001", set()) == "Meltem M-WRG-II (R000001)"
        assert default_room_name("ii_fc_voc", " R000001 ", set()) == "Meltem M-WRG-II (R000001)"
        assert default_room_name("s_fc", None, set()) == "Meltem M-WRG-S"
        assert default_room_name("s_fc", "   ", set()) == "Meltem M-WRG-S"
        assert default_room_name("ii_plain", None, {"Meltem M-WRG-II"}) == "Meltem M-WRG-II (2)"
        assert (
            default_room_name("ii_plain", "R000001", {"Meltem M-WRG-II (R000001)"})
            == "Meltem M-WRG-II (R000001) (2)"
        )

    def test_new_unit_assigns_unique_key_and_name(self) -> None:
        room = new_unit(
            3,
            "ii_f",
            UnitProbeResult("f", "  ", product_id=116852, app_setup_code="   "),
            [
                {"key": "slave_3", "name": "Meltem M-WRG-II"},
            ],
        )
        assert room == {
            "key": "slave_3_2",
            "name": "Meltem M-WRG-II (2)",
            "slave": 3,
            "profile": "ii_f",
            "preview": None,
            "name_is_device_name": True,
            "product_id": 116852,
        }

        room_no_probe = new_unit(4, "s_plain", None, [])
        assert room_no_probe == {
            "key": "slave_4",
            "name": "Meltem M-WRG-S",
            "slave": 4,
            "profile": "s_plain",
            "preview": None,
            "name_is_device_name": True,
        }

    def test_rescan_does_not_reuse_the_name_of_a_kept_unit(self) -> None:
        rooms = build_rooms_from_profiles(
            [2, 3, 4],
            {"slave_2": "ii_plain", "slave_3": "ii_plain", "slave_4": "ii_plain"},
            existing_rooms_by_slave={
                3: {
                    "key": "slave_3",
                    "name": "Meltem M-WRG-II",
                    "name_is_device_name": True,
                },
                4: {"key": "slave_4", "name": "Unit 2"},
            },
        )

        assert [room["name"] for room in rooms] == [
            "Meltem M-WRG-II (2)",
            "Meltem M-WRG-II",
            "Unit 2",
        ]
        assert rooms[1]["name_is_device_name"] is True
        assert "name_is_device_name" not in rooms[2]

    def test_new_units_with_duplicate_codes_get_distinct_names(self) -> None:
        rooms = build_rooms_from_profiles(
            [2, 3],
            {"slave_2": "ii_plain", "slave_3": "ii_f"},
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code="R000001"),
                3: UnitProbeResult("f", None, app_setup_code="R000001"),
            },
        )

        assert [room["name"] for room in rooms] == [
            "Meltem M-WRG-II (R000001)",
            "Meltem M-WRG-II (R000001) (2)",
        ]

    def test_build_rooms_from_profiles_generates_unique_keys_for_new_rooms(self) -> None:
        selected_profiles = {
            "slave_2": "ii_plain",
            "slave_3": "ii_plain",
            "slave_4": "ii_plain",
        }
        rooms = build_rooms_from_profiles(
            [2, 3, 4],
            selected_profiles,
            existing_rooms_by_slave={
                2: {"key": "unit_1", "name": "Unit 1"},
                4: {"key": "unit_2", "name": "Unit 2"},
            },
        )

        assert [room["key"] for room in rooms] == ["unit_1", "slave_3", "unit_2"]

    def test_build_rooms_from_profiles_suffixes_a_taken_key(self) -> None:
        rooms = build_rooms_from_profiles(
            [2, 3],
            {"slave_2": "ii_plain", "slave_3": "ii_plain"},
            existing_rooms_by_slave={2: {"key": "slave_3", "name": "Bathroom"}},
        )

        assert [room["key"] for room in rooms] == ["slave_3", "slave_3_2"]

    def test_a_new_unit_does_not_take_the_key_of_a_unit_that_moved_away(self) -> None:
        # Unit A was set up at address 2; after pairing again it sits at 3 and
        # a new unit took address 2.
        rooms = build_rooms_from_profiles(
            [2, 3],
            {"slave_2": "ii_plain", "slave_3": "ii_plain"},
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code="R0000CC"),
                3: UnitProbeResult("plain", None, app_setup_code="R0000AA"),
            },
            existing_rooms_by_slave={
                2: {"key": "slave_2", "name": "Unit 1", "app_setup_code": "R0000AA"}
            },
        )

        assert [(room["key"], room["slave"], room["name"]) for room in rooms] == [
            ("slave_2_2", 2, "Meltem M-WRG-II (R0000CC)"),
            ("slave_2", 3, "Unit 1"),
        ]
        assert [room["app_setup_code"] for room in rooms] == ["R0000CC", "R0000AA"]

    async def test_failed_probe_leaves_the_unit_plain_without_preview(self) -> None:
        async def _probe(slave: int) -> UnitProbeResult:
            if slave == 3:
                raise MeltemModbusError("no answer")
            return UnitProbeResult("f", f"ID {slave}", product_id=slave)

        results = await async_probe_units([2, 3], _probe)

        assert results == {
            2: UnitProbeResult("f", "ID 2", product_id=2),
            3: UnitProbeResult("plain", None),
        }

    async def test_probe_units_propagates_port_in_use_error(self) -> None:
        async def _probe(_slave: int) -> UnitProbeResult:
            raise PortInUseError("held by another integration")

        with pytest.raises(PortInUseError):
            await async_probe_units([2], _probe)

    def test_connection_error_maps_error_types(self) -> None:
        assert connection_error(PortInUseError("busy"), "scanning", "/dev/ttyACM0") == "port_in_use"
        assert (
            connection_error(MeltemModbusError("timeout"), "scanning", "/dev/ttyACM0")
            == "cannot_connect"
        )
        assert connection_error(RuntimeError("boom"), "scanning", "/dev/ttyACM0") == "unknown"

    async def test_temporary_units_caches_handles_shuts_down_policy_and_maps_conflict(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        acquired: list[int] = []

        @asynccontextmanager
        async def _temp_unit(_hass: Any, _params: Any, slave: int) -> AsyncIterator[Any]:
            acquired.append(slave)
            yield link.for_unit(slave)

        connection = SerialGatewayConnection("/dev/ttyACM0")
        with patch(
            "custom_components.meltem_ventilation.flow_helpers.async_get_temporary_unit",
            new=_temp_unit,
        ):
            async with temporary_units(hass, connection) as unit_for:
                first = await unit_for(1)
                second = await unit_for(1)
                assert first is second
            assert acquired == [1]
            with pytest.raises(ClientClosedError):
                await first.read_holding_registers(43901, 1)

        @asynccontextmanager
        async def _conflict(_hass: Any, _params: Any, _slave: int) -> AsyncIterator[Any]:
            raise HomeAssistantError("in use")
            yield  # pragma: no cover

        with (
            patch(
                "custom_components.meltem_ventilation.flow_helpers.async_get_temporary_unit",
                new=_conflict,
            ),
            pytest.raises(PortInUseError),
        ):
            async with temporary_units(hass, connection) as unit_for:
                await unit_for(1)
