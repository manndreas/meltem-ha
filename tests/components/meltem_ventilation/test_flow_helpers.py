"""Tests for shared config-flow and unit-matching helpers."""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from unittest.mock import patch

import probatio as vol
import pytest
from homeassistant.config_entries import ConfigEntry
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import selector
from modbus_connection import (
    ClientClosedError,
    IllegalDataAddressError,
    ModbusSerialParams,
    ModbusTcpParams,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import flow_helpers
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
    DEFAULT_MODBUS_TCP_PORT,
    DEFAULT_NETWORK_PORT,
    DEFAULT_PORT,
    DOMAIN,
    PRODUCT_ID_M_WRG,
    PRODUCT_ID_M_WRG_II,
    REGISTER_APP_SETUP_CODE,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_PRODUCT_ID,
    REGISTER_VOC_SUPPLY_AIR,
)
from custom_components.meltem_ventilation.flow_helpers import (
    PROFILE_MISMATCH_SCHEMA,
    PortInUseError,
    async_confirm_profile_mismatch_step,
    async_discover_units,
    async_normalize_serial_port,
    async_probe_units,
    async_resolve_port,
    async_serial_port_options,
    async_validate_port,
    build_rooms_from_profiles,
    connection_error,
    connection_schema,
    default_room_name,
    detected_profile_default,
    device_names_by_slave,
    finish_reconfigure_update,
    match_existing_rooms,
    new_unit,
    profile_defaults,
    profile_field_key,
    profile_mismatches,
    profiles_form,
    schedule_reload_if_unmanaged,
    selected_profiles_by_slave,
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
from custom_components.meltem_ventilation.models import UnitProbeResult

from .common import read_events


def _port_selector(schema: vol.Schema) -> selector.SelectSelector:
    """Return the ``SelectSelector`` configured for ``CONF_PORT`` in ``schema``."""

    for marker, validator in schema.schema.items():
        if getattr(marker, "schema", None) == CONF_PORT:
            assert isinstance(validator, selector.SelectSelector)
            return validator
    pytest.fail(f"Schema does not contain a {CONF_PORT!r} field")


def _uint32_registers(value: int) -> list[int]:
    """Encode an unsigned 32-bit value into little-endian Modbus register words."""

    return [value & 0xFFFF, value >> 16]


async def _noop_update_listener(_hass: HomeAssistant, _entry: ConfigEntry) -> None:
    """No-op config entry update listener used to mark an entry as managed."""


class _FakeMismatchFlow:
    """Typed stand-in for a flow rendering the profile mismatch confirmation step."""

    def __init__(self) -> None:
        self.shown_forms: list[dict[str, object]] = []

    def async_show_form(
        self,
        *,
        step_id: str | None = None,
        data_schema: vol.Schema | None = None,
        description_placeholders: Mapping[str, str] | None = None,
    ) -> dict[str, object]:
        result: dict[str, object] = {
            "step_id": step_id,
            "data_schema": data_schema,
            "description_placeholders": dict(description_placeholders or {}),
        }
        self.shown_forms.append(result)
        return result


class _FakeReconfigureFlow:
    """Typed stand-in for a config or subentry flow completing a reconfigure update."""

    def __init__(self) -> None:
        self.calls: list[tuple[str, tuple[object, ...], dict[str, object]]] = []

    def async_update_and_abort(self, *args: object, **kwargs: object) -> str:
        self.calls.append(("update_and_abort", args, kwargs))
        return "updated"

    def async_update_reload_and_abort(self, *args: object, **kwargs: object) -> str:
        self.calls.append(("update_reload_and_abort", args, kwargs))
        return "updated_and_reloaded"


class TestConnectionSchema:
    def test_connection_schema_sanitizes_invalid_values_and_deduplicates_port_options(
        self,
    ) -> None:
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

        assert schema({}) == {
            CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
            CONF_PORT: DEFAULT_PORT,
            CONF_HOST: "bridge.local",
            CONF_NETWORK_PORT: 15020,
            CONF_MODBUS_TCP_PORT: DEFAULT_MODBUS_TCP_PORT,
        }
        port_selector = _port_selector(schema)
        assert port_selector.config["options"] == ["/dev/ttyUSB0", DEFAULT_PORT]
        assert port_selector.config["custom_value"] is True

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
        assert _port_selector(serial_schema).config["options"] == [
            "/dev/ttyACM0",
            "socket://bridge:5020",
        ]

    @pytest.mark.parametrize(
        ("field", "invalid_port"),
        [
            (CONF_NETWORK_PORT, 0),
            (CONF_NETWORK_PORT, 65536),
            (CONF_MODBUS_TCP_PORT, 0),
            (CONF_MODBUS_TCP_PORT, 65536),
        ],
    )
    def test_connection_schema_rejects_out_of_range_tcp_ports(
        self, field: str, invalid_port: int
    ) -> None:
        schema = connection_schema(RtuTcpGatewayConnection("bridge.local", 5020))

        assert schema({field: 1})[field] == 1
        assert schema({field: 65535})[field] == 65535
        with pytest.raises(vol.Invalid):
            schema({field: invalid_port})


class TestProfileFormHelpers:
    @pytest.mark.parametrize(
        ("probe", "expected"),
        [
            (UnitProbeResult("plain", None), "ii_plain"),
            (UnitProbeResult("f", None), "ii_f"),
            (UnitProbeResult("fc", None), "ii_fc"),
            (UnitProbeResult("fc_voc", None), "ii_fc_voc"),
            (UnitProbeResult("unknown", None), "ii_plain"),
            (None, "ii_plain"),
            (UnitProbeResult("fc", None, product_id=PRODUCT_ID_M_WRG_II), "ii_fc"),
            (UnitProbeResult("plain", None, product_id=PRODUCT_ID_M_WRG), "s_plain"),
            (UnitProbeResult("f", None, product_id=PRODUCT_ID_M_WRG), "s_f"),
            (UnitProbeResult("fc", None, product_id=PRODUCT_ID_M_WRG), "s_fc"),
            (UnitProbeResult("fc_voc", None, product_id=PRODUCT_ID_M_WRG), "s_fc"),
            (UnitProbeResult("unknown", None, product_id=PRODUCT_ID_M_WRG), "s_plain"),
        ],
    )
    def test_detected_profile_defaults_map_capabilities_by_model_family(
        self, probe: UnitProbeResult | None, expected: str
    ) -> None:
        assert detected_profile_default(probe) == expected

    def test_profile_defaults_prioritize_valid_submission_then_stored_then_probe(self) -> None:
        probes = {
            2: UnitProbeResult("fc", "CO2"),
            3: UnitProbeResult("f", "humidity"),
            4: UnitProbeResult("fc_voc", "VOC"),
            5: UnitProbeResult("fc", "CO2"),
            6: UnitProbeResult("plain", "basic"),
        }
        existing = {
            2: {"profile": "s_f"},
            3: {"profile": "legacy_unknown"},
            5: {"profile": "s_f"},
            6: {"profile": "s_fc"},
        }
        selected = {
            "slave_2": "ii_plain",
            "slave_4": "invalid_choice",
            "slave_6": "invalid_choice",
        }
        assert profile_defaults(
            [2, 3, 4, 5, 6],
            probes,
            existing_rooms_by_slave=existing,
            selected_profiles=selected,
        ) == {
            2: "ii_plain",
            3: "ii_f",
            4: "ii_fc_voc",
            5: "s_f",
            6: "s_fc",
        }

    def test_profile_field_keys_are_stable_per_modbus_address(self) -> None:
        assert profile_field_key(2) == "slave_2"
        assert profile_field_key(16) == "slave_16"

    def test_profiles_form_builds_schema_placeholders_and_extracts_selections(self) -> None:
        probes = {
            2: UnitProbeResult("fc", "CO2", PRODUCT_ID_M_WRG_II, "R000001"),
            3: UnitProbeResult("plain", None, PRODUCT_ID_M_WRG),
        }
        schema, placeholders = profiles_form(
            [2, 3],
            probes,
            existing_rooms_by_slave={3: {"profile": "s_f"}},
            names_by_slave={2: "Wohnzimmer"},
        )

        defaults = schema({})
        assert defaults == {"slave_2": "ii_fc", "slave_3": "s_f"}
        assert selected_profiles_by_slave([2, 3], defaults) == {2: "ii_fc", 3: "s_f"}
        assert placeholders == {
            "device_count": "2",
            "slave_2_details": ": Wohnzimmer · M-WRG-II (R000001)",
            "slave_2_sensors": "rH, CO2",
            "slave_3_details": ": M-WRG",
            "slave_3_sensors": "?",
        }
        with pytest.raises(vol.Invalid):
            schema({"slave_2": "not_a_profile", "slave_3": "s_f"})

    def test_unit_details_lists_identity_and_device_name(self) -> None:
        assert unit_details([2], {}) == "- **2**"
        probe = UnitProbeResult("plain", "unused", PRODUCT_ID_M_WRG_II, "R000001")
        assert unit_details([2], {2: probe}) == "- **2**: M-WRG-II (R000001)"
        assert (
            unit_details([2], {2: probe}, {2: "Wohnzimmer"})
            == "- **2**: Wohnzimmer · M-WRG-II (R000001)"
        )
        assert unit_details([2], {2: UnitProbeResult("plain", None, 999, "R000001")}) == (
            "- **2**: R000001"
        )
        assert (
            unit_details([2], {2: UnitProbeResult("plain", None, None, "R000001")}, {2: "Küche"})
            == "- **2**: Küche (R000001)"
        )
        assert unit_details([2], {2: UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II)}) == (
            "- **2**: M-WRG-II"
        )
        assert unit_details([2], {2: UnitProbeResult("plain", None, None, "   ")}, {2: "   "}) == (
            "- **2**"
        )
        assert (
            unit_details(
                [2, 3],
                {2: probe, 3: UnitProbeResult("plain", None, PRODUCT_ID_M_WRG)},
                {2: "Wohnzimmer"},
            )
            == "- **2**: Wohnzimmer · M-WRG-II (R000001)\n- **3**: M-WRG"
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
            2: UnitProbeResult("plain", None, PRODUCT_ID_M_WRG_II),
            3: UnitProbeResult("plain", None, PRODUCT_ID_M_WRG),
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
        assert stored_unit_probe(
            {"product_id": PRODUCT_ID_M_WRG_II, "app_setup_code": "R000001"}
        ) == UnitProbeResult("", None, PRODUCT_ID_M_WRG_II, "R000001")
        assert stored_unit_probe(
            {"product_id": str(PRODUCT_ID_M_WRG_II), "app_setup_code": 123}
        ) == UnitProbeResult("", None, None, None)
        assert stored_unit_probe({"product_id": True, "app_setup_code": "  "}) == UnitProbeResult(
            "", None, None, None
        )
        assert stored_unit_probe(
            {"product_id": True, "app_setup_code": " R000001 "}
        ) == UnitProbeResult("", None, None, "R000001")

    def test_device_names_by_slave_returns_only_non_blank_user_names(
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
        registry.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_default")},
            name="Default Only Name",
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
                {"key": "unit_default", "slave": 5},
            ],
        )
        assert names == {2: "Living Room"}

    async def test_confirm_profile_mismatch_step_renders_and_dispatches_callbacks(self) -> None:
        flow = _FakeMismatchFlow()
        mismatches = "- **2**: M-WRG-II → M-WRG-S (-F)"
        calls: list[str] = []

        def _on_correct_sync() -> dict[str, object]:
            calls.append("correct")
            return {"step_id": "profiles"}

        async def _on_confirm_async() -> dict[str, object]:
            calls.append("confirm")
            return {"type": "create_entry"}

        shown = await async_confirm_profile_mismatch_step(
            flow,
            None,
            mismatches=mismatches,
            on_correct=_on_correct_sync,
            on_confirm=_on_confirm_async,
        )
        assert shown == {
            "step_id": "confirm_profile_mismatch",
            "data_schema": PROFILE_MISMATCH_SCHEMA,
            "description_placeholders": {"mismatches": mismatches},
        }
        assert len(flow.shown_forms) == 1
        assert calls == []

        corrected = await async_confirm_profile_mismatch_step(
            flow,
            {"action": "correct"},
            mismatches=mismatches,
            on_correct=_on_correct_sync,
            on_confirm=_on_confirm_async,
        )
        assert corrected == {"step_id": "profiles"}
        assert calls == ["correct"]

        confirmed = await async_confirm_profile_mismatch_step(
            flow,
            {"action": "confirm"},
            mismatches=mismatches,
            on_correct=_on_correct_sync,
            on_confirm=_on_confirm_async,
        )
        assert confirmed == {"type": "create_entry"}
        assert calls == ["correct", "confirm"]

    async def test_schedule_reload_if_unmanaged_respects_update_listeners(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)

        with patch.object(
            hass.config_entries, "async_schedule_reload", autospec=True
        ) as schedule_reload:
            schedule_reload_if_unmanaged(hass, entry)
            schedule_reload.assert_called_once_with(entry.entry_id)

            schedule_reload.reset_mock()
            entry.add_update_listener(_noop_update_listener)
            schedule_reload_if_unmanaged(hass, entry)
            schedule_reload.assert_not_called()

    async def test_finish_reconfigure_update_avoids_duplicate_reload_when_managed(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        flow = _FakeReconfigureFlow()

        unmanaged = finish_reconfigure_update(flow, entry, "subentry-arg", data={"profile": "ii_f"})
        assert unmanaged == "updated_and_reloaded"
        assert flow.calls == [
            (
                "update_reload_and_abort",
                (entry, "subentry-arg"),
                {
                    "reason": "reconfigure_successful",
                    "reload_even_if_entry_is_unchanged": False,
                    "data": {"profile": "ii_f"},
                },
            )
        ]

        entry.add_update_listener(_noop_update_listener)
        managed = finish_reconfigure_update(
            flow, entry, reason="custom_reason", data={CONF_PORT: "/dev/ttyACM0"}
        )
        assert managed == "updated"
        assert flow.calls[-1] == (
            "update_and_abort",
            (entry,),
            {"reason": "custom_reason", "data": {CONF_PORT: "/dev/ttyACM0"}},
        )


class TestUnitMatchingAndRoomBuilders:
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

    def test_match_existing_rooms_falls_back_to_address_on_ambiguous_setup_codes(self) -> None:
        duplicate_stored = match_existing_rooms(
            [2, 3, 4],
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code="R0000AA"),
            },
            existing_rooms_by_slave={
                3: {"key": "unit_3", "slave": 3, "app_setup_code": "R0000AA"},
                4: {"key": "unit_4", "slave": 4, "app_setup_code": "R0000AA"},
            },
        )
        assert set(duplicate_stored) == {3, 4}
        assert (duplicate_stored[3]["key"], duplicate_stored[4]["key"]) == ("unit_3", "unit_4")

        duplicate_probed = match_existing_rooms(
            [2, 3],
            probe_results_by_slave={
                2: UnitProbeResult("plain", None, app_setup_code="R0000AA"),
                3: UnitProbeResult("plain", None, app_setup_code="R0000AA"),
            },
            existing_rooms_by_slave={
                2: {"key": "unit_2", "slave": 2},
                3: {"key": "unit_3", "slave": 3, "app_setup_code": "R0000AA"},
            },
        )
        assert (duplicate_probed[2]["key"], duplicate_probed[3]["key"]) == ("unit_2", "unit_3")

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
                    "product_id": PRODUCT_ID_M_WRG_II,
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
                "product_id": PRODUCT_ID_M_WRG_II,
                "app_setup_code": "R0000AA",
            }
        ]

    def test_build_rooms_drops_stale_setup_code_when_another_unit_probed_it(self) -> None:
        # Both stored rooms carry the same code, so address matching applies;
        # slave 3 freshly reports that code while slave 2's probe yields none.
        rooms = build_rooms_from_profiles(
            [2, 3],
            {"slave_2": "ii_plain", "slave_3": "ii_plain"},
            probe_results_by_slave={
                2: UnitProbeResult("plain", None),
                3: UnitProbeResult("plain", None, app_setup_code="R0000AA"),
            },
            existing_rooms_by_slave={
                2: {"key": "unit_2", "name": "Living", "app_setup_code": "R0000AA"},
                3: {"key": "unit_3", "name": "Bedroom", "app_setup_code": "R0000AA"},
            },
        )
        assert "app_setup_code" not in rooms[0]
        assert rooms[1]["app_setup_code"] == "R0000AA"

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
                2: UnitProbeResult(
                    "plain", f"ID {PRODUCT_ID_M_WRG_II} | basic", product_id=PRODUCT_ID_M_WRG_II
                )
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
                "preview": f"ID {PRODUCT_ID_M_WRG_II} | basic",
                "product_id": PRODUCT_ID_M_WRG_II,
            }
        ]

    def test_build_rooms_from_profiles_uses_stable_field_keys(self) -> None:
        selected_profiles = {"slave_2": "ii_plain"}
        rooms = build_rooms_from_profiles(
            [2],
            selected_profiles,
            probe_results_by_slave={
                2: UnitProbeResult(
                    "plain", f"ID {PRODUCT_ID_M_WRG_II} | basic", product_id=PRODUCT_ID_M_WRG_II
                )
            },
        )

        assert rooms == [
            {
                "key": "slave_2",
                "name": "Meltem M-WRG-II",
                "slave": 2,
                "profile": "ii_plain",
                "preview": f"ID {PRODUCT_ID_M_WRG_II} | basic",
                "name_is_device_name": True,
                "product_id": PRODUCT_ID_M_WRG_II,
            }
        ]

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
            UnitProbeResult("f", "  ", product_id=PRODUCT_ID_M_WRG_II, app_setup_code="   "),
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
            "product_id": PRODUCT_ID_M_WRG_II,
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
        assert rooms[0]["name_is_device_name"] is True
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


class TestGatewayLinkAndDiscoveryHelpers:
    async def test_failed_probe_leaves_the_unit_plain_without_preview(
        self, caplog: pytest.LogCaptureFixture
    ) -> None:
        async def _probe(slave: int) -> UnitProbeResult:
            if slave == 3:
                raise MeltemModbusError("no answer")
            return UnitProbeResult("f", f"ID {slave}", product_id=slave)

        with caplog.at_level(logging.WARNING, logger=flow_helpers.__name__):
            results = await async_probe_units([2, 3], _probe)

        assert results == {
            2: UnitProbeResult("f", "ID 2", product_id=2),
            3: UnitProbeResult("plain", None),
        }
        assert len(caplog.records) == 1
        assert "slave 3" in caplog.records[0].getMessage()
        assert "no answer" in caplog.records[0].getMessage()

    async def test_probe_units_propagates_port_in_use_error(self) -> None:
        async def _probe(_slave: int) -> UnitProbeResult:
            raise PortInUseError("held by another integration")

        with pytest.raises(PortInUseError):
            await async_probe_units([2], _probe)

    def test_connection_error_maps_error_types(self, caplog: pytest.LogCaptureFixture) -> None:
        with caplog.at_level(logging.ERROR, logger=flow_helpers.__name__):
            assert (
                connection_error(PortInUseError("busy"), "scanning", "/dev/ttyACM0")
                == "port_in_use"
            )
            assert (
                connection_error(MeltemModbusError("timeout"), "scanning", "/dev/ttyACM0")
                == "cannot_connect"
            )
            assert caplog.records == []

            boom = RuntimeError("boom")
            assert connection_error(boom, "scanning", "/dev/ttyACM0") == "unknown"

        assert len(caplog.records) == 1
        record = caplog.records[0]
        assert "scanning" in record.getMessage()
        assert "/dev/ttyACM0" in record.getMessage()
        assert isinstance(record.exc_info, tuple)
        assert record.exc_info[1] is boom

    async def test_temporary_units_caches_handles_releases_on_exit_and_maps_conflict(
        self, hass: HomeAssistant
    ) -> None:
        link = MockModbusConnection()
        acquired: list[tuple[HomeAssistant, ModbusSerialParams | ModbusTcpParams, int]] = []
        released: list[int] = []

        @asynccontextmanager
        async def _temp_unit(
            received_hass: HomeAssistant,
            params: ModbusSerialParams | ModbusTcpParams,
            slave: int,
        ) -> AsyncIterator[MockModbusUnit]:
            acquired.append((received_hass, params, slave))
            try:
                yield link.for_unit(slave)
            finally:
                released.append(slave)

        connection = SerialGatewayConnection("/dev/ttyACM0")
        with patch.object(flow_helpers, "async_get_temporary_unit", new=_temp_unit):
            async with temporary_units(hass, connection) as unit_for:
                first = await unit_for(1)
                second = await unit_for(1)
                other = await unit_for(2)
                assert first is second
                assert other is not first
                assert released == []
            assert acquired == [
                (hass, connection.modbus_params(), 1),
                (hass, connection.modbus_params(), 2),
            ]
            assert released == [2, 1]
            with pytest.raises(ClientClosedError):
                await first.read_holding_registers(REGISTER_GATEWAY_NUMBER_OF_NODES, 1)

        @asynccontextmanager
        async def _conflict(
            _hass: HomeAssistant,
            _params: ModbusSerialParams | ModbusTcpParams,
            _slave: int,
        ) -> AsyncIterator[MockModbusUnit]:
            raise HomeAssistantError("in use")
            yield  # pragma: no cover

        with (
            patch.object(flow_helpers, "async_get_temporary_unit", new=_conflict),
            pytest.raises(PortInUseError, match="in use") as exc_info,
        ):
            async with temporary_units(hass, connection) as unit_for:
                await unit_for(1)
        assert isinstance(exc_info.value.__cause__, HomeAssistantError)

    async def test_async_discover_units_reads_gateway_and_probes_units(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        gateway = gateway_link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding.update(
            {
                REGISTER_GATEWAY_NUMBER_OF_NODES: 2,
                REGISTER_GATEWAY_NODE_ADDRESS_1: [2, 3],
            }
        )
        humidity_unit = gateway_link.for_unit(2)
        humidity_unit.holding.update(
            {
                REGISTER_APP_SETUP_CODE: _uint32_registers(0x000001),
                REGISTER_PRODUCT_ID: _uint32_registers(PRODUCT_ID_M_WRG_II),
                REGISTER_HUMIDITY_EXTRACT_AIR: 45,
                REGISTER_HUMIDITY_SUPPLY_AIR: 50,
            }
        )
        humidity_unit.fail_read(REGISTER_CO2_EXTRACT_AIR, IllegalDataAddressError())
        humidity_unit.fail_read(REGISTER_VOC_SUPPLY_AIR, IllegalDataAddressError())
        gateway_link.for_unit(3).fail_requests(ModbusTimeoutError("silent"))

        slaves, probes = await async_discover_units(hass, SerialGatewayConnection("/dev/ttyACM0"))

        assert slaves == [2, 3]
        assert probes[2] == UnitProbeResult(
            profile="f",
            preview=(
                f"R-Code R000001 | ID {PRODUCT_ID_M_WRG_II} | App: M-WRG-II (VMD-22RPS44) | humidity"
            ),
            product_id=PRODUCT_ID_M_WRG_II,
            app_setup_code="R000001",
        )
        assert probes[3] == UnitProbeResult(profile="plain", preview="basic")

    async def test_async_validate_port_reads_gateway_node_count_and_raises_on_failure(
        self, hass: HomeAssistant, gateway_link: MockModbusConnection
    ) -> None:
        gateway = gateway_link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 2
        connection = SerialGatewayConnection("/dev/ttyACM0")

        await async_validate_port(hass, connection)
        assert read_events(gateway) == [(REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

        gateway.fail_requests(ModbusTimeoutError("offline"))
        with pytest.raises(MeltemModbusError):
            await async_validate_port(hass, connection)

    async def test_async_resolve_port_and_serial_port_options_run_in_executor(
        self, hass: HomeAssistant
    ) -> None:
        with (
            patch.object(
                flow_helpers,
                "resolve_preferred_port_path",
                autospec=True,
                return_value="/dev/serial/by-id/usb-meltem",
            ) as resolve_port,
            patch.object(
                flow_helpers,
                "discover_serial_ports",
                autospec=True,
                return_value=["/dev/serial/by-id/usb-meltem", "/dev/ttyACM0"],
            ) as discover_ports,
        ):
            assert await async_resolve_port(hass, "/dev/ttyACM0") == "/dev/serial/by-id/usb-meltem"
            assert await async_serial_port_options(hass) == [
                "/dev/serial/by-id/usb-meltem",
                "/dev/ttyACM0",
            ]

        resolve_port.assert_called_once_with("/dev/ttyACM0")
        discover_ports.assert_called_once_with()

    async def test_async_normalize_serial_port_updates_entry_and_avoids_unique_id_collision(
        self, hass: HomeAssistant
    ) -> None:
        network_entry = MockConfigEntry(
            domain=DOMAIN,
            title="Network",
            data=RtuTcpGatewayConnection("bridge.local", 5020).as_data(),
            unique_id="rtu-over-tcp://bridge.local:5020",
            source="user",
        )
        network_entry.add_to_hass(hass)

        serial_entry = MockConfigEntry(
            domain=DOMAIN,
            title="Serial 1",
            data={CONF_PORT: "/dev/ttyACM0"},
            unique_id="/dev/ttyACM0",
            source="user",
        )
        serial_entry.add_to_hass(hass)

        colliding_entry = MockConfigEntry(
            domain=DOMAIN,
            title="Serial 2",
            data={CONF_PORT: "/dev/ttyACM1"},
            unique_id="/dev/ttyACM1",
            source="user",
        )
        colliding_entry.add_to_hass(hass)

        stable_port = "/dev/serial/by-id/usb-meltem-1"
        with patch.object(
            flow_helpers,
            "resolve_preferred_port_path",
            autospec=True,
            return_value=stable_port,
        ) as resolve_port:
            assert await async_normalize_serial_port(hass, network_entry) is None
            resolve_port.assert_not_called()

            assert await async_normalize_serial_port(hass, serial_entry) == stable_port
            assert serial_entry.data[CONF_PORT] == stable_port
            assert serial_entry.unique_id == stable_port

            with patch.object(
                hass.config_entries,
                "async_update_entry",
                wraps=hass.config_entries.async_update_entry,
            ) as update_entry:
                assert await async_normalize_serial_port(hass, serial_entry) == stable_port
                update_entry.assert_not_called()

            # A second entry resolving to the same stable path keeps its own unique_id.
            assert await async_normalize_serial_port(hass, colliding_entry) == stable_port
            assert colliding_entry.data[CONF_PORT] == stable_port
            assert colliding_entry.unique_id == "/dev/ttyACM1"
