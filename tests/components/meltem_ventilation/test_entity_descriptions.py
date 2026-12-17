"""Tests for entity descriptions, filter logic, and metadata correctness."""

from __future__ import annotations

import json
import re
import sys
import tomllib
from pathlib import Path
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

import pytest
import yaml
from homeassistant.components.binary_sensor.const import BinarySensorDeviceClass
from homeassistant.const import STATE_OFF, STATE_ON, UnitOfRatio
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.condition import ConditionConfig
from homeassistant.helpers.trigger import TriggerConfig

from custom_components.meltem_ventilation.automation import filter_change_due_entities
from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
)
from custom_components.meltem_ventilation.button import GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION
from custom_components.meltem_ventilation.condition import (
    FilterChangeDueCondition,
    async_get_conditions,
)
from custom_components.meltem_ventilation.const import (
    ALL_PROFILES,
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    OPERATION_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
    SENSOR_OPERATION_MODES,
)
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
    CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    MODBUS_DEVICE_PATH_DESCRIPTION,
    MODBUS_SLAVE_ID_DESCRIPTION,
    ROOM_DIAGNOSTIC_DESCRIPTIONS,
    SENSOR_DESCRIPTIONS,
    THERMAL_ENERGY_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.trigger import (
    FilterChangeDueTrigger,
    async_get_triggers,
)
from tests.components.meltem_ventilation._windows_shims import install_windows_posix_shims

# ---------------------------------------------------------------------------
#  Helpers
# ---------------------------------------------------------------------------

_COMPONENT_DIR = Path(__file__).resolve().parents[3] / "custom_components" / "meltem_ventilation"
_STRINGS = _COMPONENT_DIR / "strings.json"
_ICONS = _COMPONENT_DIR / "icons.json"

_ALL_DESCRIPTIONS = (
    *SENSOR_DESCRIPTIONS,
    *THERMAL_ENERGY_DESCRIPTIONS,
    *BINARY_SENSOR_DESCRIPTIONS,
    *CONTROL_SETTING_DESCRIPTIONS,
    *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
)
_DESCRIPTIONS = {description.key: description for description in _ALL_DESCRIPTIONS}


def _keys(descriptions) -> set[str]:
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


def _load_json(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def _flatten_keys(payload: object, prefix: str = "") -> set[str]:
    keys: set[str] = set()
    if isinstance(payload, dict):
        for key, value in payload.items():
            path = f"{prefix}/{key}"
            keys.add(path)
            keys |= _flatten_keys(value, path)
    return keys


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
            ("filter_change_due", None),
        ],
    )
    def test_entity_category(self, key: str, entity_category: str | None) -> None:
        assert _DESCRIPTIONS[key].entity_category == entity_category

    def test_removed_sensors_are_absent(self) -> None:
        assert not {"current_level", "average_air_flow", "software_version"} & set(_DESCRIPTIONS)

    def test_app_setup_code_is_optional_diagnostic(self) -> None:
        assert APP_SETUP_CODE_DESCRIPTION.entity_category == "diagnostic"
        assert APP_SETUP_CODE_DESCRIPTION.entity_registry_enabled_default is False


class TestPurposeSpecificAutomation:
    async def test_filter_change_platforms_register_the_expected_key(self, hass) -> None:
        assert set(await async_get_triggers(hass)) == {"filter_change_due"}
        assert set(await async_get_conditions(hass)) == {"filter_change_due"}

    @pytest.mark.parametrize("filename", ["conditions.yaml", "triggers.yaml"])
    def test_filter_change_targets_only_integration_devices(self, filename: str) -> None:
        config = yaml.safe_load((_COMPONENT_DIR / filename).read_text(encoding="utf-8"))

        assert config["filter_change_due"]["target"] == {"device": [{"integration": DOMAIN}]}

    def test_trigger_and_condition_match_filter_due_state(self) -> None:
        hass = MagicMock()
        entity_id = "binary_sensor.living_room_filter_change_due"
        target = {"entity_id": [entity_id]}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=f"{DOMAIN}.filter_change_due", target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )
        state_on = State(entity_id, STATE_ON, {"device_class": "problem"})
        state_off = State(entity_id, STATE_OFF, {"device_class": "problem"})

        def ignore_reason(_reason: str, **_data: object) -> None:
            return None

        assert trigger.is_valid_state(state_on, ignore_reason)
        assert not trigger.is_valid_state(state_off, ignore_reason)
        assert trigger.is_valid_transition(state_off, state_on)
        assert not trigger.is_valid_transition(state_on, state_on)
        assert condition.is_valid_state(state_on)
        assert not condition.is_valid_state(state_off)

    async def test_trigger_and_condition_target_only_the_filter_sensor(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_due, error = (
            registry.async_get_or_create(
                "binary_sensor",
                DOMAIN,
                f"{DOMAIN}_unit_1_{key}",
                original_device_class=BinarySensorDeviceClass.PROBLEM,
            ).entity_id
            for key in ("filter_change_due", "error_status")
        )
        entities = {filter_due, error, "sensor.living_room_humidity"}
        target = {"entity_id": sorted(entities)}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=f"{DOMAIN}.filter_change_due", target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )

        assert trigger.entity_filter(entities) == {filter_due}
        assert condition.entity_filter(entities) == {filter_due}

    def test_filter_target_excludes_other_problem_sensors(self, hass: HomeAssistant) -> None:
        entries = {
            "binary_sensor.filter_due": SimpleNamespace(
                platform=DOMAIN, unique_id=f"{DOMAIN}_unit_1_filter_change_due"
            ),
            "binary_sensor.error": SimpleNamespace(
                platform=DOMAIN, unique_id=f"{DOMAIN}_unit_1_error_status"
            ),
            "binary_sensor.foreign": SimpleNamespace(
                platform="other_integration", unique_id="device_filter_change_due"
            ),
        }
        registry = MagicMock()
        registry.async_get.side_effect = entries.get

        with patch(
            "custom_components.meltem_ventilation.automation.er.async_get",
            return_value=registry,
        ):
            entities = filter_change_due_entities(hass, set(entries))

        assert entities == {"binary_sensor.filter_due"}

    async def test_trigger_and_condition_keep_matching_with_customized_device_class(
        self, hass: HomeAssistant
    ) -> None:
        registry = er.async_get(hass)
        filter_entry = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_unit_1_filter_change_due",
            original_device_class=BinarySensorDeviceClass.PROBLEM,
        )
        registry.async_update_entity(
            filter_entry.entity_id, device_class=BinarySensorDeviceClass.SAFETY
        )
        gateway_connectivity = registry.async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_entry_gateway_connectivity",
            original_device_class=BinarySensorDeviceClass.CONNECTIVITY,
        ).entity_id
        entities = {filter_entry.entity_id, gateway_connectivity, "sensor.living_room_humidity"}
        target = {"entity_id": sorted(entities)}
        trigger = FilterChangeDueTrigger(
            hass, TriggerConfig(key=f"{DOMAIN}.filter_change_due", target=target, options={})
        )
        condition = FilterChangeDueCondition(
            hass, ConditionConfig(target=target, options={"behavior": "any"})
        )

        assert trigger.entity_filter(entities) == {filter_entry.entity_id}
        assert condition.entity_filter(entities) == {filter_entry.entity_id}
        assert trigger.entity_filter({gateway_connectivity}) == set()
        assert condition.entity_filter({gateway_connectivity}) == set()

    async def test_trigger_and_condition_validate_device_target_and_options(
        self, hass: HomeAssistant
    ) -> None:
        from datetime import timedelta

        trigger_cfg = await FilterChangeDueTrigger.async_validate_config(
            hass,
            {
                "target": {"device_id": "unit_device_1"},
                "options": {"behavior": "each", "for": "00:05:00"},
            },
        )
        condition_cfg = await FilterChangeDueCondition.async_validate_config(
            hass,
            {
                "target": {"device_id": "unit_device_1"},
                "options": {"behavior": "all", "for": {"minutes": 10}},
            },
        )

        assert trigger_cfg["target"] == {"device_id": ["unit_device_1"]}
        assert trigger_cfg["options"] == {"behavior": "each", "for": timedelta(minutes=5)}
        assert condition_cfg["target"] == {"device_id": ["unit_device_1"]}
        assert condition_cfg["options"] == {"behavior": "all", "for": timedelta(minutes=10)}


# ---------------------------------------------------------------------------
#  Translations
# ---------------------------------------------------------------------------


_LANGUAGES = ["en", "de", "es", "fr", "it", "pl", "pt", "tr", "uk", "ar"]


class TestTranslations:
    def test_en_json_matches_strings_json_verbatim(self) -> None:
        # HA core does not compile strings.json for custom integrations, so en.json must match.
        assert _load_json(_COMPONENT_DIR / "translations" / "en.json") == _load_json(_STRINGS)

    @pytest.mark.parametrize("language", _LANGUAGES)
    def test_translation_files_match_strings_json_keys_and_placeholders(
        self, language: str
    ) -> None:
        strings = _load_json(_STRINGS)
        translations = _load_json(_COMPONENT_DIR / "translations" / f"{language}.json")

        assert _flatten_keys(translations) == _flatten_keys(strings)

        def leaf_strings(payload: object, prefix: str = "") -> dict[str, str]:
            leaves: dict[str, str] = {}
            if isinstance(payload, dict):
                for key, value in payload.items():
                    path = f"{prefix}.{key}" if prefix else key
                    leaves.update(leaf_strings(value, path))
            elif isinstance(payload, str):
                leaves[prefix] = payload
            return leaves

        placeholders = re.compile(r"\{([^}]+)\}")
        expected_leaves = leaf_strings(strings)
        actual_leaves = leaf_strings(translations)
        for path, source_text in expected_leaves.items():
            assert set(placeholders.findall(actual_leaves[path])) == set(
                placeholders.findall(source_text)
            ), f"{language}:{path}"

    def test_yaml_files_have_no_duplicate_keys(self) -> None:
        class UniqueKeyLoader(yaml.SafeLoader):
            def construct_mapping(self, node: yaml.MappingNode, deep: bool = False) -> dict:
                seen: set[object] = set()
                for key_node, _ in node.value:
                    key = self.construct_object(key_node, deep=deep)
                    assert key not in seen, (
                        f"Duplicate YAML key {key!r} at line {key_node.start_mark.line + 1}"
                    )
                    seen.add(key)
                return super().construct_mapping(node, deep=deep)

        repo_root = _COMPONENT_DIR.parents[1]
        yaml_files = [
            *sorted((repo_root / ".github").rglob("*.y*ml")),
            *sorted(_COMPONENT_DIR.glob("*.y*ml")),
        ]
        assert yaml_files
        for path in yaml_files:
            yaml.load(path.read_text(encoding="utf-8"), Loader=UniqueKeyLoader)

    def test_issues_define_either_description_or_fix_flow(self) -> None:
        strings = _load_json(_STRINGS)
        for issue_key, issue in strings.get("issues", {}).items():
            assert ("description" in issue) ^ ("fix_flow" in issue), issue_key

    def test_abort_reasons_set_by_home_assistant_are_translated(self) -> None:
        # Home Assistant ends these flows with its own reasons; custom integrations
        # must ship the text, as their strings.json is not compiled with core's.
        strings = _load_json(_STRINGS)

        assert {"already_in_progress", "reconfigure_successful"} <= set(strings["config"]["abort"])
        assert "reconfigure_successful" in strings["config_subentries"]["unit"]["abort"]

    @pytest.mark.parametrize("language", _LANGUAGES)
    def test_add_unit_profile_fields_are_translated(self, language: str) -> None:
        translations = _load_json(_COMPONENT_DIR / "translations" / f"{language}.json")
        label_sets = (
            translations["config"]["step"]["profiles"]["data"],
            translations["options"]["step"]["profiles"]["data"],
            translations["config_subentries"]["unit"]["step"]["user"]["data"],
        )
        for slave in range(DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END + 1):
            for labels in label_sets:
                assert f"{{slave_{slave}_details}}" in labels[f"slave_{slave}"]

    def test_german_setup_shows_the_compact_unit_label(self) -> None:
        translations = _load_json(_COMPONENT_DIR / "translations" / "de.json")
        for labels in (
            translations["config"]["step"]["profiles"]["data"],
            translations["options"]["step"]["profiles"]["data"],
            translations["config_subentries"]["unit"]["step"]["user"]["data"],
        ):
            assert labels["slave_2"].format(slave_2_details=": M-WRG-II (R000001)") == (
                "Gerät 2: M-WRG-II (R000001)"
            )
            assert labels["slave_2"].format(slave_2_details="") == "Gerät 2"

    def test_all_config_flow_fields_have_descriptions(self) -> None:
        strings = _load_json(_STRINGS)

        step_groups = (
            *((flow_type, strings[flow_type]["step"]) for flow_type in ("config", "options")),
            *(
                (f"config_subentries.{subentry_type}", subentry["step"])
                for subentry_type, subentry in strings.get("config_subentries", {}).items()
            ),
            *(
                (f"issues.{issue_key}.fix_flow", issue["fix_flow"]["step"])
                for issue_key, issue in strings.get("issues", {}).items()
                if "fix_flow" in issue
            ),
        )
        for flow_type, steps in step_groups:
            for step_id, step in steps.items():
                fields = set(step.get("data", {}))
                descriptions = set(step.get("data_description", {}))
                assert descriptions == fields, f"{flow_type}.{step_id}"

    def test_translations_cover_all_entity_keys(self) -> None:
        strings = _load_json(_STRINGS)["entity"]

        assert set(strings["sensor"]) == {
            *_keys(SENSOR_DESCRIPTIONS),
            *_keys(THERMAL_ENERGY_DESCRIPTIONS),
            *_keys(GATEWAY_THERMAL_ENERGY_DESCRIPTIONS),
            *_keys(GATEWAY_SENSOR_DESCRIPTIONS),
            *_keys(CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS),
            *_keys(ROOM_DIAGNOSTIC_DESCRIPTIONS),
            MODBUS_DEVICE_PATH_DESCRIPTION.key,
            MODBUS_SLAVE_ID_DESCRIPTION.key,
            APP_SETUP_CODE_DESCRIPTION.key,
        }
        assert set(strings["binary_sensor"]) == {
            *_keys(BINARY_SENSOR_DESCRIPTIONS),
            GATEWAY_CONNECTIVITY_DESCRIPTION.key,
            ROOM_CONNECTIVITY_DESCRIPTION.key,
            "data_health",
        }
        assert set(strings["button"]) == {GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION.key}
        assert set(strings["number"]) == {
            *_keys(CONTROL_SETTING_DESCRIPTIONS),
            *_keys(EXTERNAL_INPUT_NUMBER_DESCRIPTIONS),
        }
        assert set(strings["fan"]) == {"supply_level", "extract_level"}
        assert set(strings["select"]) == {"operation_mode", "preset_mode"}
        assert set(strings["switch"]) == {"intensive"}

    def test_service_translations_match_services_yaml(self) -> None:
        services = yaml.safe_load((_COMPONENT_DIR / "services.yaml").read_text(encoding="utf-8"))
        strings = _load_json(_STRINGS)["services"]

        assert set(strings) == set(services)
        for service_key, config in services.items():
            assert set(strings[service_key]["fields"]) == set(config.get("fields", {}))

    def test_select_option_translations_match_the_offered_options(self) -> None:
        strings = _load_json(_STRINGS)["entity"]["select"]

        assert set(strings["preset_mode"]["state"]) == set(PRESET_MODE_OPTIONS)
        assert set(strings["operation_mode"]["state"]) == {
            OPERATION_MODE_INACTIVE,
            *SENSOR_OPERATION_MODES,
        }

    def test_icon_translations_cover_custom_entity_icons(self) -> None:
        assert _load_json(_ICONS) == {
            "entity": {
                "binary_sensor": {
                    "connectivity": {"default": "mdi:connection"},
                    "data_health": {"default": "mdi:fan-alert"},
                    "dehumidification_possible": {"default": "mdi:water-check-outline"},
                    "error_status": {"default": "mdi:alert-circle-outline"},
                    "filter_change_due": {"default": "mdi:air-filter"},
                    "frost_protection_active": {"default": "mdi:snowflake-thermometer"},
                    "gateway_connectivity": {"default": "mdi:connection"},
                    "rf_comm_status": {"default": "mdi:wifi-alert"},
                    "device_fault": {"default": "mdi:alert-circle-outline"},
                    "value_error_status": {"default": "mdi:alert-circle-outline"},
                },
                "button": {
                    "gateway_reset_diagnostics": {"default": "mdi:restart"},
                },
                "fan": {
                    "extract_level": {"default": "mdi:home-export-outline"},
                    "supply_level": {"default": "mdi:home-import-outline"},
                },
                "number": {
                    "co2_max_level": {"default": "mdi:fan-plus"},
                    "co2_min_level": {"default": "mdi:fan-minus"},
                    "co2_starting_point": {"default": "mdi:molecule-co2"},
                    "external_input_level": {"default": "mdi:fan"},
                    "external_input_on_delay": {"default": "mdi:timer-outline"},
                    "external_input_run_on": {"default": "mdi:timer-sand"},
                    "humidity_max_level": {"default": "mdi:fan-plus"},
                    "humidity_min_level": {"default": "mdi:fan-minus"},
                    "humidity_starting_point": {"default": "mdi:water-percent"},
                },
                "select": {
                    "operation_mode": {"default": "mdi:fan-auto"},
                    "preset_mode": {"default": "mdi:flash-outline"},
                },
                "sensor": {
                    "airflow_balance": {"default": "mdi:scale-balance"},
                    "app_setup_code": {"default": "mdi:qrcode"},
                    "days_until_filter_change": {"default": "mdi:calendar-clock"},
                    "extract_air_flow": {"default": "mdi:home-export-outline"},
                    "fan_motor_hours": {"default": "mdi:fan-clock"},
                    "gateway_connected_devices": {"default": "mdi:counter"},
                    "gateway_airflow_delta": {"default": "mdi:scale-balance"},
                    "gateway_failed_read_groups_total": {"default": "mdi:database-alert-outline"},
                    "gateway_extract_air_flow": {"default": "mdi:home-export-outline"},
                    "gateway_last_answer": {"default": "mdi:clock-check-outline"},
                    "gateway_link_recycles_total": {"default": "mdi:sync-alert"},
                    "gateway_modbus_attempts_total": {"default": "mdi:counter"},
                    "gateway_modbus_failures_total": {"default": "mdi:alert-circle-outline"},
                    "gateway_response_time": {"default": "mdi:timer-outline"},
                    "gateway_rf_load_current_hour": {"default": "mdi:access-point"},
                    "gateway_rf_load_previous_hour": {"default": "mdi:access-point"},
                    "gateway_rf_messages_current_hour": {"default": "mdi:counter"},
                    "gateway_rf_messages_previous_hour": {"default": "mdi:counter"},
                    "gateway_success_rate": {"default": "mdi:check-network-outline"},
                    "gateway_supply_air_flow": {"default": "mdi:home-import-outline"},
                    "gateway_uptime": {"default": "mdi:timer-outline"},
                    "gateway_utc_clock": {"default": "mdi:clock-outline"},
                    "gateway_write_issues_total": {"default": "mdi:alert-circle-outline"},
                    "heat_recovery_efficiency": {"default": "mdi:heat-wave"},
                    "last_successful_update": {"default": "mdi:clock-check-outline"},
                    "operating_hours": {"default": "mdi:fan-clock"},
                    "rf_last_seen_age_seconds": {"default": "mdi:timer-outline"},
                    "supply_air_flow": {"default": "mdi:home-import-outline"},
                },
                "switch": {"intensive": {"default": "mdi:fan-plus"}},
            },
            "services": {
                "set_airflow": {"service": "mdi:fan"},
                "set_cross_ventilation": {"service": "mdi:swap-horizontal"},
            },
        }


class TestReleaseAndTestHarnessMetadata:
    def test_release_versions_match_across_manifest_pyproject_and_changelog(self) -> None:
        repo_root = _COMPONENT_DIR.parents[1]
        manifest_version = _load_json(_COMPONENT_DIR / "manifest.json")["version"]
        pyproject_version = tomllib.loads((repo_root / "pyproject.toml").read_text("utf-8"))[
            "project"
        ]["version"]
        changelog = (repo_root / "CHANGELOG.md").read_text(encoding="utf-8")
        heading_match = re.search(r"^## (\S+)\s+-\s+\d{4}-\d{2}-\d{2}$", changelog, re.MULTILINE)

        assert heading_match is not None
        assert manifest_version == pyproject_version
        assert heading_match.group(1) == manifest_version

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

    def test_windows_posix_shims_install_only_on_win32(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        fake_modules: dict[str, object] = {}
        monkeypatch.setattr(sys, "modules", fake_modules)

        install_windows_posix_shims(platform="linux")
        assert fake_modules == {}

        install_windows_posix_shims(platform="win32")
        fcntl_shim = fake_modules["fcntl"]
        resource_shim = fake_modules["resource"]
        assert getattr(fcntl_shim, "LOCK_EX") == 2
        assert getattr(fcntl_shim, "flock")(0, 2) is None
        assert getattr(resource_shim, "RLIMIT_NOFILE") == 7
        assert getattr(resource_shim, "getrlimit")(7) == (8192, 8192)
        assert getattr(resource_shim, "setrlimit")(7, (1024, 1024)) is None

        # Existing modules must not be overwritten.
        sentinel = object()
        fake_modules["fcntl"] = sentinel
        fake_modules["resource"] = sentinel
        install_windows_posix_shims(platform="win32")
        assert fake_modules["fcntl"] is sentinel
        assert fake_modules["resource"] is sentinel
