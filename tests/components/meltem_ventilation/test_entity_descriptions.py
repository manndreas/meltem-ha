"""Tests for entity descriptions, profile filtering, and constant/platform invariants."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import fields
from types import MappingProxyType, ModuleType
from typing import cast

import pytest
from homeassistant.components.binary_sensor import BinarySensorEntityDescription
from homeassistant.components.button import ButtonEntityDescription
from homeassistant.components.number import NumberEntityDescription
from homeassistant.components.sensor import (
    SensorDeviceClass,
    SensorEntityDescription,
    SensorStateClass,
)
from homeassistant.const import EntityCategory, Platform, UnitOfRatio, UnitOfTime
from homeassistant.helpers.entity import EntityDescription

from custom_components.meltem_ventilation import const, platforms
from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    DATA_HEALTH_DESCRIPTION,
    FILTER_CHECK_RECOMMENDED_DESCRIPTION,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
    MeltemBinarySensorDescription,
)
from custom_components.meltem_ventilation.button import (
    GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
    GATEWAY_SOFT_REBOOT_DESCRIPTION,
)
from custom_components.meltem_ventilation.device_settings import DEVICE_SETTING_SPECS
from custom_components.meltem_ventilation.entity import (
    gateway_entity_platforms,
    gateway_has_entity,
    room_entity_platforms,
    room_has_entity,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    DEVICE_SETTING_NUMBER_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.sensor import (
    AIR_CHANGE_RATE_DESCRIPTION,
    APP_SETUP_CODE_DESCRIPTION,
    CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_DIN_COVERAGE_DESCRIPTION,
    GATEWAY_SENSOR_DESCRIPTIONS,
    LAST_FILTER_CHANGE_DESCRIPTION,
    MODBUS_DEVICE_PATH_DESCRIPTION,
    MODBUS_SLAVE_ID_DESCRIPTION,
    MOLD_RISK_DESCRIPTION,
    ROOM_DIAGNOSTIC_DESCRIPTIONS,
    SENSOR_DESCRIPTIONS,
    MeltemSensorDescription,
)
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    THERMAL_ENERGY_DESCRIPTIONS,
)

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_ROOM_SENSOR_DESCRIPTIONS: tuple[SensorEntityDescription, ...] = (
    *SENSOR_DESCRIPTIONS,
    MOLD_RISK_DESCRIPTION,
    AIR_CHANGE_RATE_DESCRIPTION,
    *THERMAL_ENERGY_DESCRIPTIONS,
    *ROOM_DIAGNOSTIC_DESCRIPTIONS,
    LAST_FILTER_CHANGE_DESCRIPTION,
    MODBUS_SLAVE_ID_DESCRIPTION,
    APP_SETUP_CODE_DESCRIPTION,
)
_GATEWAY_SENSOR_DESCRIPTIONS: tuple[SensorEntityDescription, ...] = (
    MODBUS_DEVICE_PATH_DESCRIPTION,
    *GATEWAY_SENSOR_DESCRIPTIONS,
    *GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_DIN_COVERAGE_DESCRIPTION,
    *GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    *CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
)
_ROOM_BINARY_SENSOR_DESCRIPTIONS: tuple[BinarySensorEntityDescription, ...] = (
    *BINARY_SENSOR_DESCRIPTIONS,
    FILTER_CHECK_RECOMMENDED_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
    DATA_HEALTH_DESCRIPTION,
)
_GATEWAY_BINARY_SENSOR_DESCRIPTIONS: tuple[BinarySensorEntityDescription, ...] = (
    GATEWAY_CONNECTIVITY_DESCRIPTION,
)
_ROOM_NUMBER_DESCRIPTIONS: tuple[NumberEntityDescription, ...] = (
    *CONTROL_SETTING_DESCRIPTIONS,
    *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
    *DEVICE_SETTING_NUMBER_DESCRIPTIONS,
)
_GATEWAY_BUTTON_DESCRIPTIONS: tuple[ButtonEntityDescription, ...] = (
    GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
    GATEWAY_SOFT_REBOOT_DESCRIPTION,
)

_ALL_DESCRIPTIONS: tuple[EntityDescription, ...] = (
    *_ROOM_SENSOR_DESCRIPTIONS,
    *_GATEWAY_SENSOR_DESCRIPTIONS,
    *_ROOM_BINARY_SENSOR_DESCRIPTIONS,
    *_GATEWAY_BINARY_SENSOR_DESCRIPTIONS,
    *_ROOM_NUMBER_DESCRIPTIONS,
    *_GATEWAY_BUTTON_DESCRIPTIONS,
)
_SENSOR_DESCRIPTIONS: dict[str, SensorEntityDescription] = {
    description.key: description
    for description in (*_ROOM_SENSOR_DESCRIPTIONS, *_GATEWAY_SENSOR_DESCRIPTIONS)
}
_NUMBER_DESCRIPTIONS: dict[str, NumberEntityDescription] = {
    description.key: description for description in _ROOM_NUMBER_DESCRIPTIONS
}
_DESCRIPTIONS: dict[str, EntityDescription] = {
    description.key: description for description in _ALL_DESCRIPTIONS
}

# Fixed platform entities that do not use an EntityDescription table.
_NON_DESCRIPTION_ROOM_KEYS_BY_DOMAIN: dict[const.EntityDomain, frozenset[str]] = {
    "fan": frozenset({"supply_level", "extract_level"}),
    "select": frozenset({"operation_mode", "preset_mode"}),
    "switch": frozenset(
        {
            "intensive",
            "link_airflow",
            "time_program",
            *(spec.key for spec in DEVICE_SETTING_SPECS if spec.domain == "switch"),
        }
    ),
}


def _keys(descriptions: Iterable[EntityDescription]) -> set[str]:
    return {description.key for description in descriptions}


def _room(profile: str = "ii_plain", supported: set[str] | None = None) -> RoomConfig:
    return RoomConfig(
        key="u1",
        name="U1",
        profile=profile,
        slave=2,
        supported_entity_keys=None if supported is None else frozenset(supported),
    )


def _public_mappings(module: ModuleType) -> dict[str, Mapping[object, object]]:
    return {
        name: value
        for name, value in vars(module).items()
        if not name.startswith("_") and name.isupper() and isinstance(value, Mapping)
    }


def _assert_immutable_mapping(label: str, mapping: Mapping[object, object]) -> None:
    assert isinstance(mapping, MappingProxyType), f"{label} should be MappingProxyType"
    with pytest.raises(TypeError):
        cast(dict[object, object], mapping)["__mutated__"] = object()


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
        assert room_has_entity(_room(profile), key) is expected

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
        assert room_has_entity(_room(profile, supported), key) is expected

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

    @pytest.mark.parametrize("profile", sorted(const.ALL_PROFILES))
    def test_base_binary_sensors_apply_to_every_profile(self, profile: str) -> None:
        room = _room(profile)
        base_keys = _keys(_ROOM_BINARY_SENSOR_DESCRIPTIONS) - {"dehumidification_possible"}
        missing = sorted(key for key in base_keys if not room_has_entity(room, key))

        assert missing == []

    @pytest.mark.parametrize("profile", sorted(const.ALL_PROFILES))
    def test_operation_mode_exists_on_every_profile(self, profile: str) -> None:
        assert room_has_entity(_room(profile), "operation_mode") is True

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

    @pytest.mark.parametrize("profile", sorted(const.ALL_PROFILES))
    def test_entity_platforms_list_exactly_the_entities_a_room_has(self, profile: str) -> None:
        room = _room(profile)
        room_platforms = room_entity_platforms(room)
        expected = {
            key: Platform(domain)
            for key, domain in const.ENTITY_DOMAIN_BY_KEY.items()
            if room_has_entity(room, key)
        }

        assert room_platforms == expected
        assert room_platforms["data_health"] is Platform.BINARY_SENSOR

    def test_entity_platforms_respect_restricted_supported_keys(self) -> None:
        temp_only = room_entity_platforms(_room("ii_f", {"exhaust_temperature"}))
        assert temp_only == {"exhaust_temperature": Platform.SENSOR}

        flow_only = room_entity_platforms(_room("ii_plain", {"supply_air_flow"}))
        assert flow_only == {
            "supply_air_flow": Platform.SENSOR,
            "data_health": Platform.BINARY_SENSOR,
        }

    def test_gateway_entities_follow_unit_capabilities(self) -> None:
        plain_rooms = [_room("ii_plain")]
        restricted_humidity_rooms = [_room("ii_f", {"exhaust_temperature"})]
        humidity_rooms = [_room("ii_plain"), _room("ii_f")]

        unconditional_gateway_platforms = {
            key: platform
            for key, platform in platforms.GATEWAY_ENTITY_PLATFORM_BY_KEY.items()
            if key not in const.GATEWAY_REQUIRED_ROOM_ENTITY
        }

        assert gateway_entity_platforms([]) == unconditional_gateway_platforms
        assert gateway_entity_platforms(plain_rooms) == unconditional_gateway_platforms
        assert (
            gateway_entity_platforms(restricted_humidity_rooms) == unconditional_gateway_platforms
        )

        # Single-use iterators must materialize once rather than exhausting on the first check.
        full_platforms = gateway_entity_platforms(room for room in humidity_rooms)
        assert full_platforms == dict(platforms.GATEWAY_ENTITY_PLATFORM_BY_KEY)

        for key in (
            "gateway_heat_recovery_power",
            "gateway_heat_recovery_energy",
            "gateway_heat_loss_power",
            "gateway_heat_loss_energy",
        ):
            assert gateway_has_entity(plain_rooms, key) is False
            assert gateway_has_entity(restricted_humidity_rooms, key) is False
            assert gateway_has_entity(humidity_rooms, key) is True
            assert full_platforms[key] is Platform.SENSOR
        assert gateway_has_entity(plain_rooms, "gateway_connectivity") is True
        assert gateway_has_entity(humidity_rooms, "nonexistent") is False


# ---------------------------------------------------------------------------
#  Description metadata
# ---------------------------------------------------------------------------


class TestDescriptionMetadata:
    def test_description_keys_are_unique_across_platforms(self) -> None:
        assert len(_DESCRIPTIONS) == len(_ALL_DESCRIPTIONS)

    def test_descriptions_match_const_entity_domain_tables(self) -> None:
        room_domain_by_key: dict[str, const.EntityDomain] = {
            **dict.fromkeys(_keys(_ROOM_SENSOR_DESCRIPTIONS), "sensor"),
            **dict.fromkeys(_keys(_ROOM_BINARY_SENSOR_DESCRIPTIONS), "binary_sensor"),
            **dict.fromkeys(_keys(_ROOM_NUMBER_DESCRIPTIONS), "number"),
            **{
                key: domain
                for domain, keys in _NON_DESCRIPTION_ROOM_KEYS_BY_DOMAIN.items()
                for key in keys
            },
        }
        gateway_domain_by_key: dict[str, const.EntityDomain] = {
            **dict.fromkeys(_keys(_GATEWAY_SENSOR_DESCRIPTIONS), "sensor"),
            **dict.fromkeys(_keys(_GATEWAY_BINARY_SENSOR_DESCRIPTIONS), "binary_sensor"),
            **dict.fromkeys(_keys(_GATEWAY_BUTTON_DESCRIPTIONS), "button"),
        }

        assert room_domain_by_key == dict(const.ENTITY_DOMAIN_BY_KEY)
        assert gateway_domain_by_key == dict(const.GATEWAY_ENTITY_DOMAIN_BY_KEY)

    def test_descriptions_bind_to_valid_room_state_fields_and_read_groups(self) -> None:
        room_state_fields = {item.name for item in fields(RoomState)}
        valid_groups = set(const.READ_GROUP_ENTITY_KEYS)
        primary_group_by_entity = {
            entity_key: group_key
            for group_key, entity_keys in const.READ_GROUP_ENTITY_KEYS.items()
            for entity_key in entity_keys
        }

        room_value_descriptions: tuple[
            MeltemSensorDescription | MeltemBinarySensorDescription, ...
        ] = (*SENSOR_DESCRIPTIONS, *BINARY_SENSOR_DESCRIPTIONS)
        for desc in room_value_descriptions:
            if desc.value_fn is None:
                assert desc.key in room_state_fields, desc.key
            assert len(desc.extra_read_groups) == len(set(desc.extra_read_groups))
            assert set(desc.extra_read_groups) <= valid_groups, desc.key
            assert primary_group_by_entity.get(desc.key) not in desc.extra_read_groups

        for number_desc in CONTROL_SETTING_DESCRIPTIONS:
            assert number_desc.key in room_state_fields, number_desc.key

        room_energy_keys = _keys(THERMAL_ENERGY_DESCRIPTIONS)
        for gw_energy_desc in GATEWAY_THERMAL_ENERGY_DESCRIPTIONS:
            assert (
                gw_energy_desc.room_entity_key
                == const.GATEWAY_REQUIRED_ROOM_ENTITY[gw_energy_desc.key]
            )
            assert gw_energy_desc.room_entity_key in room_energy_keys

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
        description = _NUMBER_DESCRIPTIONS[key]

        assert description.native_min_value == minimum
        assert description.native_max_value == maximum
        assert description.native_step == step

    def test_number_descriptions_cover_all_declared_limit_tables(self) -> None:
        assert _keys(CONTROL_SETTING_DESCRIPTIONS) == set(const.CONTROL_SETTING_LIMITS)
        assert _keys(EXTERNAL_INPUT_NUMBER_DESCRIPTIONS) == set(const.EXTERNAL_INPUT_LIMITS)

    @pytest.mark.parametrize(
        ("key", "device_class", "state_class"),
        [
            (
                "airflow_balance",
                SensorDeviceClass.VOLUME_FLOW_RATE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "exhaust_temperature",
                SensorDeviceClass.TEMPERATURE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "outdoor_air_temperature",
                SensorDeviceClass.TEMPERATURE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "extract_air_temperature",
                SensorDeviceClass.TEMPERATURE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "supply_air_temperature",
                SensorDeviceClass.TEMPERATURE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "humidity_extract_air",
                SensorDeviceClass.HUMIDITY,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "humidity_supply_air",
                SensorDeviceClass.HUMIDITY,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "absolute_humidity_extract_air",
                SensorDeviceClass.ABSOLUTE_HUMIDITY,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "absolute_humidity_supply_air",
                SensorDeviceClass.ABSOLUTE_HUMIDITY,
                SensorStateClass.MEASUREMENT,
            ),
            ("heat_recovery_efficiency", None, SensorStateClass.MEASUREMENT),
            (
                "heat_recovery_power",
                SensorDeviceClass.POWER,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "heat_loss_power",
                SensorDeviceClass.POWER,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "heat_recovery_energy",
                SensorDeviceClass.ENERGY,
                SensorStateClass.TOTAL_INCREASING,
            ),
            (
                "heat_loss_energy",
                SensorDeviceClass.ENERGY,
                SensorStateClass.TOTAL_INCREASING,
            ),
            ("co2_extract_air", SensorDeviceClass.CO2, SensorStateClass.MEASUREMENT),
            ("co2_supply_air", SensorDeviceClass.CO2, SensorStateClass.MEASUREMENT),
            (
                "voc_extract_air",
                SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "voc_supply_air",
                SensorDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "extract_air_flow",
                SensorDeviceClass.VOLUME_FLOW_RATE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "supply_air_flow",
                SensorDeviceClass.VOLUME_FLOW_RATE,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "days_until_filter_change",
                SensorDeviceClass.DURATION,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "operating_hours",
                SensorDeviceClass.DURATION,
                SensorStateClass.TOTAL_INCREASING,
            ),
            (
                "fan_motor_hours",
                SensorDeviceClass.DURATION,
                SensorStateClass.TOTAL_INCREASING,
            ),
            (
                "rf_last_seen_age_seconds",
                SensorDeviceClass.DURATION,
                SensorStateClass.MEASUREMENT,
            ),
            (
                "rf_signal_strength",
                SensorDeviceClass.SIGNAL_STRENGTH,
                SensorStateClass.MEASUREMENT,
            ),
            ("last_successful_update", SensorDeviceClass.TIMESTAMP, None),
            ("last_filter_change", SensorDeviceClass.TIMESTAMP, None),
        ],
    )
    def test_sensor_device_and_state_class(
        self,
        key: str,
        device_class: SensorDeviceClass | None,
        state_class: SensorStateClass | None,
    ) -> None:
        description = _SENSOR_DESCRIPTIONS[key]

        assert description.device_class is device_class
        assert description.state_class is state_class

    def test_days_until_filter_change_counts_days(self) -> None:
        assert (
            _SENSOR_DESCRIPTIONS["days_until_filter_change"].native_unit_of_measurement
            is UnitOfTime.DAYS
        )

    def test_concentration_entities_use_ratio_unit(self) -> None:
        for key in (
            "co2_extract_air",
            "co2_supply_air",
            "voc_extract_air",
            "voc_supply_air",
        ):
            assert (
                _SENSOR_DESCRIPTIONS[key].native_unit_of_measurement
                is UnitOfRatio.PARTS_PER_MILLION
            )
        assert (
            _NUMBER_DESCRIPTIONS["co2_starting_point"].native_unit_of_measurement
            is UnitOfRatio.PARTS_PER_MILLION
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
        description = _SENSOR_DESCRIPTIONS[key]
        assert description.entity_category is None
        assert description.entity_registry_enabled_default is enabled_by_default

    @pytest.mark.parametrize(
        ("key", "entity_category"),
        [
            ("operating_hours", EntityCategory.DIAGNOSTIC),
            ("rf_comm_status", EntityCategory.DIAGNOSTIC),
            ("error_status", None),
            ("frost_protection_active", None),
            ("filter_change_due", EntityCategory.DIAGNOSTIC),
            ("filter_check_recommended", EntityCategory.DIAGNOSTIC),
            ("last_filter_change", EntityCategory.DIAGNOSTIC),
        ],
    )
    def test_entity_category(self, key: str, entity_category: EntityCategory | None) -> None:
        assert _DESCRIPTIONS[key].entity_category is entity_category

    def test_filter_check_recommended_is_enabled_by_default(self) -> None:
        assert FILTER_CHECK_RECOMMENDED_DESCRIPTION.entity_registry_enabled_default is True

    def test_removed_sensors_are_absent(self) -> None:
        removed = {"current_level", "average_air_flow", "software_version"}
        assert removed.isdisjoint(_DESCRIPTIONS)
        assert removed.isdisjoint(const.ENTITY_DOMAIN_BY_KEY)

    def test_app_setup_code_is_optional_diagnostic(self) -> None:
        assert APP_SETUP_CODE_DESCRIPTION.entity_category is EntityCategory.DIAGNOSTIC
        assert APP_SETUP_CODE_DESCRIPTION.entity_registry_enabled_default is False

    def test_thermal_recovery_descriptions_defaults(self) -> None:
        assert _SENSOR_DESCRIPTIONS["heat_recovery_efficiency"].entity_category is None
        assert (
            _SENSOR_DESCRIPTIONS["heat_recovery_efficiency"].entity_registry_enabled_default is True
        )
        for key in (
            "heat_recovery_power",
            "heat_recovery_energy",
            "heat_loss_power",
            "heat_loss_energy",
            "gateway_heat_recovery_power",
            "gateway_heat_recovery_energy",
            "gateway_heat_loss_power",
            "gateway_heat_loss_energy",
        ):
            description = _SENSOR_DESCRIPTIONS[key]
            assert description.entity_category is None
            assert description.entity_registry_enabled_default is False


# ---------------------------------------------------------------------------
#  Constants helpers and cross-table invariants
# ---------------------------------------------------------------------------


class TestConstMetadataAndInvariants:
    def test_product_and_profile_lookup_helpers_handle_known_and_unknown_values(self) -> None:
        m_wrg = const.product_metadata(const.PRODUCT_ID_M_WRG)
        assert m_wrg is not None
        assert m_wrg.series == "M-WRG"
        m_wrg_ii = const.product_metadata(const.PRODUCT_ID_M_WRG_II)
        assert m_wrg_ii is not None
        assert m_wrg_ii.series == "M-WRG-II"
        assert const.product_metadata(None) is None
        assert const.product_metadata(999999) is None

        assert const.profile_label("s_fc") == "M-WRG-S (-FC)"
        assert const.profile_label("unknown_profile") == "M-WRG"
        assert const.profile_max_airflow("s_plain") == 97
        assert const.profile_max_airflow("ii_fc_voc") == 100
        assert const.profile_max_airflow("unknown_profile") == 100

        assert len(const.MODEL_PROFILES) == len(const.ALL_PROFILES)
        assert frozenset(const.MODEL_PROFILES) == const.ALL_PROFILES
        assert const.PLAIN_PROFILES | const.SENSOR_CONTROL_PROFILES == const.ALL_PROFILES
        assert const.PLAIN_PROFILES.isdisjoint(const.SENSOR_CONTROL_PROFILES)
        assert const.SENSOR_CONTROL_PROFILES == const.HUMIDITY_PROFILES | const.CO2_PROFILES
        assert const.VOC_PROFILES <= const.ALL_PROFILES
        for profile in const.ALL_PROFILES:
            assert const.profile_label(profile) == const.PROFILE_METADATA[profile].label
            assert const.profile_max_airflow(profile) == const.PROFILE_METADATA[profile].max_airflow

    def test_public_mapping_constants_are_immutable(self) -> None:
        mappings = _public_mappings(const)
        assert mappings
        for name, mapping in mappings.items():
            _assert_immutable_mapping(f"const.{name}", mapping)

    def test_entity_domain_and_read_group_tables_are_consistent(self) -> None:
        room_keys = set(const.ENTITY_DOMAIN_BY_KEY)
        gateway_keys = set(const.GATEWAY_ENTITY_DOMAIN_BY_KEY)
        profile_entity_keys = set(const.ENTITY_PROFILES)
        data_health_keys = {const.DATA_HEALTH_ENTITY_KEY}

        assert room_keys.isdisjoint(gateway_keys)
        assert set(const.ENTITY_DOMAIN_BY_KEY.values()) <= set(const.PLATFORM_DOMAINS)
        assert set(const.GATEWAY_ENTITY_DOMAIN_BY_KEY.values()) <= set(const.PLATFORM_DOMAINS)

        assert data_health_keys <= room_keys
        assert const.BASE_SUPPORTED_ENTITY_KEYS.isdisjoint(profile_entity_keys)
        assert const.BASE_SUPPORTED_ENTITY_KEYS.isdisjoint(data_health_keys)
        assert profile_entity_keys.isdisjoint(data_health_keys)
        assert (const.BASE_SUPPORTED_ENTITY_KEYS | profile_entity_keys | data_health_keys) == (
            room_keys
        )

        seen_group_keys: set[str] = set()
        for group_key, entity_keys in const.READ_GROUP_ENTITY_KEYS.items():
            assert entity_keys, f"Empty read group {group_key}"
            assert entity_keys <= room_keys, f"Unknown entity in read group {group_key}"
            assert seen_group_keys.isdisjoint(entity_keys), f"Duplicate entity in {group_key}"
            seen_group_keys |= entity_keys

        assert const.OPTIONAL_DIAGNOSTIC_READ_GROUPS <= set(const.READ_GROUP_ENTITY_KEYS)
        for entity_key, profiles in const.ENTITY_PROFILES.items():
            assert profiles, entity_key
            assert profiles < const.ALL_PROFILES, entity_key
        for gw_key, required_room_key in const.GATEWAY_REQUIRED_ROOM_ENTITY.items():
            assert gw_key in gateway_keys
            assert required_room_key in room_keys

    def test_register_and_mode_lookup_tables_are_consistent(self) -> None:
        assert set(const.CONTROL_SETTING_REGISTERS) == set(const.CONTROL_SETTING_LIMITS)
        assert set(const.EXTERNAL_INPUT_REGISTERS) == set(const.EXTERNAL_INPUT_LIMITS)
        assert tuple(const.CONTROL_SETTING_REGISTERS.values()) == tuple(
            range(
                const.REGISTER_HUMIDITY_STARTING_POINT,
                const.REGISTER_HUMIDITY_STARTING_POINT + len(const.CONTROL_SETTING_REGISTERS),
            )
        )
        assert tuple(const.EXTERNAL_INPUT_REGISTERS.values()) == tuple(
            range(
                const.REGISTER_EXTERNAL_INPUT_LEVEL,
                const.REGISTER_EXTERNAL_INPUT_LEVEL + len(const.EXTERNAL_INPUT_REGISTERS),
            )
        )
        assert set(const.CONTROL_SETTING_REGISTERS.values()).isdisjoint(
            const.EXTERNAL_INPUT_REGISTERS.values()
        )

        for key, (minimum, maximum, step) in (
            *const.CONTROL_SETTING_LIMITS.items(),
            *const.EXTERNAL_INPUT_LIMITS.items(),
        ):
            assert minimum <= maximum and step > 0, key
            assert (maximum - minimum) % step == 0, key
        for min_key, max_key in const.CONTROL_LEVEL_RANGES:
            assert min_key != max_key
            assert min_key in const.CONTROL_SETTING_REGISTERS
            assert max_key in const.CONTROL_SETTING_REGISTERS
            min_low, min_high, min_step = const.CONTROL_SETTING_LIMITS[min_key]
            max_low, max_high, max_step = const.CONTROL_SETTING_LIMITS[max_key]
            assert min_low <= max_low
            assert min_high == max_high
            assert min_step == max_step

        assert const.RAW_CODE_TO_PRESET_MODE == {
            code: mode for mode, code in const.PRESET_MODE_TO_RAW_CODE.items()
        }
        assert set(const.PRESET_MODE_OPTIONS) - {const.PRESET_MODE_INACTIVE} <= set(
            const.PRESET_MODE_TO_RAW_CODE
        )
        assert const.RAW_VALUE_TO_SENSOR_MODE == {
            raw: mode for mode, raw in const.SENSOR_MODE_TO_RAW_VALUE.items()
        }
        assert const.SENSOR_OPERATION_MODES == tuple(const.SENSOR_MODE_TO_RAW_VALUE)
        assert set(const.DIRECT_OPERATION_MODES).isdisjoint(const.SENSOR_OPERATION_MODES)
        assert const.OPERATION_MODE_INACTIVE not in const.DIRECT_OPERATION_MODES
        assert const.OPERATION_MODE_INACTIVE not in const.SENSOR_OPERATION_MODES
        assert set(const.MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE.values()) <= set(
            const.RAW_VALUE_TO_SENSOR_MODE
        )

    def test_platform_mappings_mirror_const_and_are_immutable(self) -> None:
        assert isinstance(platforms.PLATFORMS, tuple)
        assert len(platforms.PLATFORMS) == len(const.PLATFORM_DOMAINS)
        assert len(set(platforms.PLATFORMS)) == len(platforms.PLATFORMS)
        assert all(isinstance(platform, Platform) for platform in platforms.PLATFORMS)
        assert tuple(platform.value for platform in platforms.PLATFORMS) == const.PLATFORM_DOMAINS

        platform_mappings = _public_mappings(platforms)
        assert set(platform_mappings) == {
            "GATEWAY_ENTITY_PLATFORM_BY_KEY",
            "ENTITY_PLATFORM_BY_KEY",
        }
        for name, mapping in platform_mappings.items():
            _assert_immutable_mapping(f"platforms.{name}", mapping)

        for platform_map, domain_map in (
            (platforms.GATEWAY_ENTITY_PLATFORM_BY_KEY, const.GATEWAY_ENTITY_DOMAIN_BY_KEY),
            (platforms.ENTITY_PLATFORM_BY_KEY, const.ENTITY_DOMAIN_BY_KEY),
        ):
            assert list(platform_map) == list(domain_map)
            assert all(isinstance(platform, Platform) for platform in platform_map.values())
            assert {key: platform.value for key, platform in platform_map.items()} == dict(
                domain_map
            )
            assert set(platform_map.values()) <= set(platforms.PLATFORMS)
