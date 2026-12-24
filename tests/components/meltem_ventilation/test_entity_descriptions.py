"""Tests for entity descriptions and profile-based entity filtering."""

from __future__ import annotations

from typing import Any

import pytest
from homeassistant.const import UnitOfRatio

from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.const import ALL_PROFILES
from custom_components.meltem_ventilation.entity import (
    gateway_entity_platforms,
    gateway_has_entity,
    room_entity_platforms,
    room_has_entity,
)
from custom_components.meltem_ventilation.models import RoomConfig
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.sensor import (
    APP_SETUP_CODE_DESCRIPTION,
    SENSOR_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.thermal_energy import (
    THERMAL_ENERGY_DESCRIPTIONS,
)

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_ALL_DESCRIPTIONS = (
    *SENSOR_DESCRIPTIONS,
    *THERMAL_ENERGY_DESCRIPTIONS,
    *BINARY_SENSOR_DESCRIPTIONS,
    *CONTROL_SETTING_DESCRIPTIONS,
    *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
)
_DESCRIPTIONS = {description.key: description for description in _ALL_DESCRIPTIONS}


def _keys(descriptions: Any) -> set[str]:
    return {description.key for description in descriptions}


def _room(profile: str = "ii_plain", supported: set[str] | None = None) -> RoomConfig:
    return RoomConfig(
        key="u1",
        name="U1",
        profile=profile,
        slave=2,
        supported_entity_keys=None if supported is None else frozenset(supported),
    )


def _supports(room: RoomConfig, key: str) -> bool:
    """Return whether the entity with this description key exists for the room."""
    return room_has_entity(room, key)


# ---------------------------------------------------------------------------
#  Entity filter
# ---------------------------------------------------------------------------


class TestRoomSupportsEntity:
    @pytest.mark.parametrize(
        ("profile", "key", "expected"),
        [
            ("ii_plain", "humidity_starting_point", False),
            ("ii_fc", "co2_starting_point", True),
            ("ii_plain", "humidity_extract_air", False),
            ("ii_f", "humidity_extract_air", True),
            ("ii_plain", "supply_air_temperature", False),
            ("ii_f", "supply_air_temperature", True),
            ("ii_plain", "dehumidification_possible", False),
            ("ii_f", "dehumidification_possible", True),
            ("ii_plain", "heat_recovery_efficiency", False),
            ("ii_f", "heat_recovery_efficiency", True),
            ("ii_plain", "heat_recovery_power", False),
            ("ii_f", "heat_recovery_power", True),
            ("ii_plain", "heat_recovery_energy", False),
            ("ii_f", "heat_recovery_energy", True),
            ("ii_f", "co2_extract_air", False),
            ("ii_fc", "voc_supply_air", False),
            ("ii_fc_voc", "voc_supply_air", True),
        ],
    )
    def test_profile_limits_hardware_specific_entities(
        self,
        profile: str,
        key: str,
        expected: bool,
    ) -> None:
        assert _supports(_room(profile), key) is expected

    @pytest.mark.parametrize(
        ("profile", "supported", "key", "expected"),
        [
            ("ii_plain", {"exhaust_temperature"}, "outdoor_air_temperature", False),
            ("ii_plain", {"exhaust_temperature"}, "extract_air_temperature", False),
            ("ii_f", {"exhaust_temperature"}, "humidity_extract_air", False),
            ("ii_f", {"exhaust_temperature"}, "exhaust_temperature", True),
            ("ii_plain", {"error_status"}, "error_status", True),
            ("ii_plain", {"error_status"}, "frost_protection_active", False),
        ],
    )
    def test_probed_keys_override_the_profile_match(
        self,
        profile: str,
        supported: set[str],
        key: str,
        expected: bool,
    ) -> None:
        assert _supports(_room(profile, supported), key) is expected

    @pytest.mark.parametrize(
        ("supported", "key", "expected"),
        [
            (None, "level", True),
            (None, "humidity_starting_point", True),
            (None, "operation_mode", True),
            (None, "preset_mode", True),
            ({"level", "co2_min_level"}, "level", True),
            ({"level", "co2_min_level"}, "co2_min_level", True),
            ({"level", "co2_min_level"}, "humidity_starting_point", False),
            ({"level"}, "operation_mode", False),
            ({"level"}, "preset_mode", False),
            (set(), "level", False),
            (set(), "humidity_starting_point", False),
        ],
    )
    def test_supported_entity_keys_filter_by_key(
        self,
        supported: set[str] | None,
        key: str,
        expected: bool,
    ) -> None:
        # The -FC profile carries every entity, so only the stored keys filter here.
        assert room_has_entity(_room("ii_fc", supported), key) is expected

    @pytest.mark.parametrize("profile", sorted(ALL_PROFILES))
    def test_base_binary_sensors_apply_to_every_profile(self, profile: str) -> None:
        room = _room(profile)
        base_keys = _keys(BINARY_SENSOR_DESCRIPTIONS) - {"dehumidification_possible"}

        assert all(_supports(room, key) for key in base_keys)

    @pytest.mark.parametrize(
        ("profile", "expected"),
        [("ii_plain", False), ("s_f", True), ("ii_fc", True), ("ii_fc_voc", True)],
    )
    def test_sensor_control_modes_need_a_sensor_profile(self, profile: str, expected: bool) -> None:
        assert room_has_entity(_room(profile), "operation_mode") is expected

    @pytest.mark.parametrize(
        ("supported", "expected"),
        [
            ({"supply_air_flow"}, True),
            ({"extract_air_flow"}, True),
            ({"exhaust_temperature"}, False),
        ],
    )
    def test_data_health_follows_the_airflow_entities(
        self, supported: set[str], expected: bool
    ) -> None:
        assert room_has_entity(_room("ii_plain", supported), "data_health") is expected

    @pytest.mark.parametrize("profile", sorted(ALL_PROFILES))
    def test_entity_platforms_list_exactly_the_entities_a_room_has(self, profile: str) -> None:
        room = _room(profile)
        platforms = room_entity_platforms(room)

        assert {key for key in platforms if _supports(room, key)} == set(platforms)
        assert "data_health" in platforms


# ---------------------------------------------------------------------------
#  Description metadata
# ---------------------------------------------------------------------------


class TestDescriptionMetadata:
    def test_description_keys_are_unique_across_platforms(self) -> None:
        assert len(_DESCRIPTIONS) == len(_ALL_DESCRIPTIONS)

    @pytest.mark.parametrize(
        ("key", "minimum", "maximum", "step"),
        [
            ("humidity_starting_point", 40, 80, 1),
            ("humidity_min_level", 0, 100, 10),
            ("humidity_max_level", 10, 100, 10),
            ("co2_starting_point", 500, 1200, 1),
            ("co2_min_level", 0, 100, 10),
            ("co2_max_level", 10, 100, 10),
            ("external_input_level", 10, 100, 10),
            ("external_input_on_delay", 0, 240, 1),
            ("external_input_run_on", 0, 240, 1),
        ],
    )
    def test_control_setting_limits_match_the_manufacturer_table(
        self,
        key: str,
        minimum: int,
        maximum: int,
        step: int,
    ) -> None:
        description = _DESCRIPTIONS[key]

        assert getattr(description, "native_min_value", None) == minimum
        assert getattr(description, "native_max_value", None) == maximum
        assert getattr(description, "native_step", None) == step

    @pytest.mark.parametrize(
        ("key", "device_class", "state_class"),
        [
            ("exhaust_temperature", "temperature", "measurement"),
            ("outdoor_air_temperature", "temperature", "measurement"),
            ("extract_air_temperature", "temperature", "measurement"),
            ("humidity_extract_air", "humidity", "measurement"),
            ("humidity_supply_air", "humidity", "measurement"),
            ("co2_extract_air", "carbon_dioxide", "measurement"),
            ("co2_supply_air", "carbon_dioxide", "measurement"),
            ("voc_extract_air", "volatile_organic_compounds_parts", "measurement"),
            ("voc_supply_air", "volatile_organic_compounds_parts", "measurement"),
            ("extract_air_flow", "volume_flow_rate", "measurement"),
            ("supply_air_flow", "volume_flow_rate", "measurement"),
            ("days_until_filter_change", "duration", "measurement"),
            ("operating_hours", "duration", "total_increasing"),
        ],
    )
    def test_sensor_device_and_state_class(
        self,
        key: str,
        device_class: str,
        state_class: str,
    ) -> None:
        description = _DESCRIPTIONS[key]

        assert description.device_class == device_class
        assert getattr(description, "state_class", None) == state_class

    def test_days_until_filter_change_counts_days(self) -> None:
        assert (
            getattr(_DESCRIPTIONS["days_until_filter_change"], "native_unit_of_measurement", None)
            == "d"
        )

    def test_concentration_entities_use_ratio_unit(self) -> None:
        for key in (
            "co2_extract_air",
            "co2_supply_air",
            "voc_extract_air",
            "voc_supply_air",
            "co2_starting_point",
        ):
            assert (
                getattr(_DESCRIPTIONS[key], "native_unit_of_measurement", None)
                == UnitOfRatio.PARTS_PER_MILLION
            )

    @pytest.mark.parametrize(
        ("key", "enabled_by_default"),
        [
            ("co2_extract_air", True),
            ("voc_supply_air", True),
            # Only the app's register map knows these two, see docs/dev/MELTEM.md.
            ("co2_supply_air", False),
            ("voc_extract_air", False),
        ],
    )
    def test_air_quality_measurements_are_not_diagnostics(
        self, key: str, enabled_by_default: bool
    ) -> None:
        description = _DESCRIPTIONS[key]
        assert description.entity_category is None
        assert description.entity_registry_enabled_default is enabled_by_default

    @pytest.mark.parametrize(
        ("key", "entity_category"),
        [
            ("operating_hours", "diagnostic"),
            ("rf_comm_status", "diagnostic"),
            ("error_status", None),
            ("frost_protection_active", None),
            ("filter_change_due", "diagnostic"),
        ],
    )
    def test_entity_category(self, key: str, entity_category: str | None) -> None:
        assert _DESCRIPTIONS[key].entity_category == entity_category

    def test_removed_sensors_are_absent(self) -> None:
        assert not {"current_level", "average_air_flow", "software_version"} & set(_DESCRIPTIONS)

    def test_app_setup_code_is_optional_diagnostic(self) -> None:
        assert APP_SETUP_CODE_DESCRIPTION.entity_category == "diagnostic"
        assert APP_SETUP_CODE_DESCRIPTION.entity_registry_enabled_default is False

    def test_gateway_heat_recovery_entities_follow_unit_capabilities(self) -> None:
        plain_rooms = [_room("ii_plain")]
        humidity_rooms = [_room("ii_plain"), _room("ii_f")]

        for key in (
            "gateway_heat_recovery_power",
            "gateway_heat_recovery_energy",
            "gateway_heat_loss_power",
            "gateway_heat_loss_energy",
        ):
            assert gateway_has_entity(plain_rooms, key) is False
            assert key not in gateway_entity_platforms(plain_rooms)
            assert gateway_has_entity(humidity_rooms, key) is True
            assert gateway_entity_platforms(humidity_rooms)[key] == "sensor"
        assert gateway_has_entity(humidity_rooms, "nonexistent") is False

        assert _DESCRIPTIONS["heat_recovery_efficiency"].entity_registry_enabled_default is True
        for key in (
            "heat_recovery_power",
            "heat_recovery_energy",
            "heat_loss_power",
            "heat_loss_energy",
        ):
            assert _DESCRIPTIONS[key].entity_category is None
            assert _DESCRIPTIONS[key].entity_registry_enabled_default is False
