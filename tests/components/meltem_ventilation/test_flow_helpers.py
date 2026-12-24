"""Tests for shared config-flow and unit-matching helpers."""

from __future__ import annotations

from custom_components.meltem_ventilation.flow_helpers import (
    async_probe_units,
    build_rooms_from_profiles,
    default_room_name,
    detected_profile_default,
    match_existing_rooms,
    profile_field_key,
    profile_mismatches,
    stored_unit_probe,
    unit_details,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    UnitProbeResult,
)


class TestConfigFlowHelpers:
    def test_detected_profile_defaults_map_capabilities_to_ii_profiles(self) -> None:
        assert detected_profile_default(UnitProbeResult("plain", None)) == "ii_plain"
        assert detected_profile_default(UnitProbeResult("f", None)) == "ii_f"
        assert detected_profile_default(UnitProbeResult("fc", None)) == "ii_fc"
        assert detected_profile_default(UnitProbeResult("fc_voc", None)) == "ii_fc_voc"
        assert detected_profile_default(None) == "ii_plain"
        assert detected_profile_default(UnitProbeResult("f", None, product_id=116819)) == "s_f"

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

    def test_stored_unit_probe_uses_only_valid_identity_fields(self) -> None:
        probe = stored_unit_probe({"product_id": 116852, "app_setup_code": "R000001"})
        assert (probe.product_id, probe.app_setup_code) == (116852, "R000001")
        probe = stored_unit_probe({"product_id": "116852", "app_setup_code": 123})
        assert (probe.product_id, probe.app_setup_code) == (None, None)
        probe = stored_unit_probe({"product_id": True, "app_setup_code": "R000001"})
        assert (probe.product_id, probe.app_setup_code) == (None, "R000001")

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
        assert default_room_name("s_fc", None, set()) == "Meltem M-WRG-S"
        assert default_room_name("ii_plain", None, {"Meltem M-WRG-II"}) == "Meltem M-WRG-II (2)"
        assert (
            default_room_name("ii_plain", "R000001", {"Meltem M-WRG-II (R000001)"})
            == "Meltem M-WRG-II (R000001) (2)"
        )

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
