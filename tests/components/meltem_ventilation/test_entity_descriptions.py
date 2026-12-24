"""Tests for entity descriptions, filter logic, and metadata correctness."""

from __future__ import annotations

import ast
import json
import re
import sys
import tomllib
from pathlib import Path
from types import SimpleNamespace
from typing import Any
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
from custom_components.meltem_ventilation.modbus_client import PROFILE_SENSORS
from custom_components.meltem_ventilation.models import RoomConfig
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.sensor import (
    APP_SETUP_CODE_DESCRIPTION,
    CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_SENSOR_DESCRIPTIONS,
    MODBUS_DEVICE_PATH_DESCRIPTION,
    MODBUS_SLAVE_ID_DESCRIPTION,
    ROOM_DIAGNOSTIC_DESCRIPTIONS,
    SENSOR_DESCRIPTIONS,
)
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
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


def _load_json(path: Path) -> dict[str, Any]:
    data: dict[str, Any] = json.loads(path.read_text(encoding="utf-8"))
    return data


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


class TestPurposeSpecificAutomation:
    async def test_filter_change_platforms_register_the_expected_key(
        self, hass: HomeAssistant
    ) -> None:
        assert set(await async_get_triggers(hass)) == {"filter_change_due"}
        assert set(await async_get_conditions(hass)) == {"filter_change_due"}

    @pytest.mark.parametrize("filename", ["conditions.yaml", "triggers.yaml"])
    def test_filter_change_targets_only_integration_devices(self, filename: str) -> None:
        config = yaml.safe_load((_COMPONENT_DIR / filename).read_text(encoding="utf-8"))

        assert config["filter_change_due"]["target"] == {
            "entity": [
                {
                    "integration": DOMAIN,
                    "domain": "binary_sensor",
                    "device_class": "problem",
                }
            ],
            "primary_entities_only": False,
        }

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

        def ignore_reason(_reason: str, /, **_data: Any) -> None:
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

    async def test_filter_condition_matches_diagnostic_entity_via_device_target(
        self, hass: HomeAssistant
    ) -> None:
        from homeassistant.const import EntityCategory
        from homeassistant.helpers import device_registry as dr
        from pytest_homeassistant.common import MockConfigEntry

        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", source="user")
        entry.add_to_hass(hass)
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, "unit_1")},
            name="Living Room",
        )
        filter_entry = er.async_get(hass).async_get_or_create(
            "binary_sensor",
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_unit_1_filter_change_due",
            config_entry=entry,
            device_id=device.id,
            entity_category=EntityCategory.DIAGNOSTIC,
            original_device_class=BinarySensorDeviceClass.PROBLEM,
        )
        hass.states.async_set(filter_entry.entity_id, STATE_ON)

        condition = FilterChangeDueCondition(
            hass,
            ConditionConfig(
                target={"device_id": [device.id]},
                options={"behavior": "any"},
            ),
        )
        assert condition._async_check() is True
        hass.states.async_set(filter_entry.entity_id, STATE_OFF)
        assert condition._async_check() is False


# ---------------------------------------------------------------------------
#  Translations
# ---------------------------------------------------------------------------


_LANGUAGES = ["en", "de"]


class TestTranslations:
    def test_only_en_and_de_translations_exist(self) -> None:
        actual = sorted(p.stem for p in (_COMPONENT_DIR / "translations").glob("*.json"))
        assert actual == sorted(_LANGUAGES)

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
            assert sorted(placeholders.findall(actual_leaves[path])) == sorted(
                placeholders.findall(source_text)
            ), f"{language}:{path}"

    @pytest.mark.parametrize("language", _LANGUAGES)
    def test_ui_cross_references_match_localized_labels(self, language: str) -> None:
        translations = _load_json(_COMPONENT_DIR / "translations" / f"{language}.json")
        subentry_actions = translations["config_subentries"]["unit"]["initiate_flow"]

        init_bolds = re.findall(
            r"\*\*([^*]+)\*\*", translations["options"]["step"]["init"]["description"]
        )
        assert init_bolds == [subentry_actions["reconfigure"]], language

    def test_yaml_files_have_no_duplicate_keys(self) -> None:
        class UniqueKeyLoader(yaml.SafeLoader):  # type: ignore[misc]
            def construct_mapping(
                self, node: yaml.MappingNode, deep: bool = False
            ) -> dict[Any, Any]:
                seen: set[object] = set()
                for key_node, _ in node.value:
                    key = self.construct_object(key_node, deep=deep)
                    assert key not in seen, (
                        f"Duplicate YAML key {key!r} at line {key_node.start_mark.line + 1}"
                    )
                    seen.add(key)
                mapping: dict[Any, Any] = super().construct_mapping(node, deep=deep)
                return mapping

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
            translations["issues"]["new_units_found"]["fix_flow"]["step"]["profiles"]["data"],
        )
        desc_sets = (
            translations["config"]["step"]["profiles"]["data_description"],
            translations["options"]["step"]["profiles"]["data_description"],
            translations["config_subentries"]["unit"]["step"]["user"]["data_description"],
            translations["issues"]["new_units_found"]["fix_flow"]["step"]["profiles"][
                "data_description"
            ],
        )
        for slave in range(DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END + 1):
            for labels in label_sets:
                assert f"{{slave_{slave}_details}}" in labels[f"slave_{slave}"]
            for descriptions in desc_sets:
                assert f"{{slave_{slave}_sensors}}" in descriptions[f"slave_{slave}"]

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
            *_keys(GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS),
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
        assert set(strings["switch"]) == {"intensive", "link_airflow"}

    def test_service_translations_match_services_yaml(self) -> None:
        services = yaml.safe_load((_COMPONENT_DIR / "services.yaml").read_text(encoding="utf-8"))
        strings = _load_json(_STRINGS)["services"]

        assert set(strings) == set(services)
        for service_key, config in services.items():
            target = config.get("target")
            if isinstance(target, dict):
                assert "device" not in target, (
                    f"Hassfest forbids target.device on service {service_key!r}; use target.entity"
                )
            assert set(strings[service_key]["fields"]) == set(config.get("fields", {}))

    @pytest.mark.parametrize("section", ["triggers", "conditions"])
    def test_automation_translations_match_yaml(self, section: str) -> None:
        definitions = yaml.safe_load(
            (_COMPONENT_DIR / f"{section}.yaml").read_text(encoding="utf-8")
        )
        strings = _load_json(_STRINGS)[section]

        assert set(strings) == set(definitions)
        for key, config in definitions.items():
            assert set(strings[key]["fields"]) == set(config.get("fields", {}))

    def test_system_health_issue_and_exception_translations_match_code(self) -> None:
        strings = _load_json(_STRINGS)

        # System health keys must match the dictionary keys returned by system_health_info.
        sh_tree = ast.parse((_COMPONENT_DIR / "system_health.py").read_text(encoding="utf-8"))
        sh_keys: set[str] = set()
        for node in ast.walk(sh_tree):
            if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef) and (
                node.name == "system_health_info"
            ):
                for child in ast.walk(node):
                    if isinstance(child, ast.Return) and isinstance(child.value, ast.Dict):
                        for key_node in child.value.keys:
                            if isinstance(key_node, ast.Constant) and isinstance(
                                key_node.value, str
                            ):
                                sh_keys.add(key_node.value)
        assert set(strings["system_health"]["info"]) == sh_keys

        # Issue keys must match missing-sensor issues plus new_units_found.
        expected_issues = {
            "new_units_found",
            "missing_multiple_sensors",
            *(f"missing_{sensor}" for sensor in PROFILE_SENSORS),
        }
        assert set(strings["issues"]) == expected_issues

        # Exception keys must match every DOMAIN-scoped exception translation_key in code.
        code_exception_keys: set[str] = set()
        for path in sorted(_COMPONENT_DIR.rglob("*.py")):
            tree = ast.parse(path.read_text(encoding="utf-8"))
            for node in ast.walk(tree):
                if not isinstance(node, ast.Call):
                    continue
                kwargs = {kw.arg: kw.value for kw in node.keywords if kw.arg is not None}
                domain_node = kwargs.get("translation_domain")
                key_node = kwargs.get("translation_key")
                if (
                    isinstance(domain_node, ast.Name)
                    and domain_node.id == "DOMAIN"
                    and isinstance(key_node, ast.Constant)
                    and isinstance(key_node.value, str)
                    and path.name not in {"new_units.py", "missing_sensors.py"}
                ):
                    code_exception_keys.add(key_node.value)
        assert set(strings["exceptions"]) == code_exception_keys

    def test_select_option_translations_match_the_offered_options(self) -> None:
        strings = _load_json(_STRINGS)["entity"]["select"]

        assert set(strings["preset_mode"]["state"]) == set(PRESET_MODE_OPTIONS)
        assert set(strings["operation_mode"]["state"]) == {
            OPERATION_MODE_INACTIVE,
            *SENSOR_OPERATION_MODES,
        }

    def test_icon_translations_structure_and_invariants(self) -> None:
        icons = _load_json(_ICONS)
        strings = _load_json(_STRINGS)
        mdi_pattern = re.compile(r"^mdi:[a-z0-9-]+$")

        assert list(icons) == sorted(icons)
        assert set(icons) == {"conditions", "entity", "services", "triggers"}

        # Every leaf icon string must be a valid mdi:* identifier.
        def check_mdi(payload: object, path: str = "") -> None:
            if isinstance(payload, dict):
                for key, value in payload.items():
                    check_mdi(value, f"{path}.{key}" if path else key)
            elif isinstance(payload, str):
                assert mdi_pattern.match(payload), f"Invalid MDI icon at {path}: {payload!r}"
            else:
                pytest.fail(f"Unexpected non-string value at {path}: {payload!r}")

        check_mdi(icons)

        # Every entity platform section must be sorted and reference real entity keys.
        entity_icons = icons["entity"]
        assert list(entity_icons) == sorted(entity_icons)
        for platform, mapping in entity_icons.items():
            assert list(mapping) == sorted(mapping), f"Unsorted entity.{platform} icons"
            assert set(mapping) <= set(strings["entity"][platform]), f"Unknown entity.{platform}"

        # Services, triggers, and conditions must match their YAML definitions.
        for section, icon_field in (
            ("services", "service"),
            ("triggers", "trigger"),
            ("conditions", "condition"),
        ):
            definitions = yaml.safe_load(
                (_COMPONENT_DIR / f"{section}.yaml").read_text(encoding="utf-8")
            )
            assert list(icons[section]) == sorted(icons[section]), f"Unsorted {section} icons"
            assert set(icons[section]) == set(definitions), section
            for key, entry in icons[section].items():
                assert set(entry) == {icon_field}, f"{section}.{key}"

        # Every entity without a device_class must define a custom icon.
        all_sensors = (
            *SENSOR_DESCRIPTIONS,
            *THERMAL_ENERGY_DESCRIPTIONS,
            *GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
            *GATEWAY_SENSOR_DESCRIPTIONS,
            *GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
            *CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
            *ROOM_DIAGNOSTIC_DESCRIPTIONS,
            MODBUS_DEVICE_PATH_DESCRIPTION,
            MODBUS_SLAVE_ID_DESCRIPTION,
            APP_SETUP_CODE_DESCRIPTION,
        )
        for desc in all_sensors:
            if desc.device_class is None:
                assert desc.key in entity_icons["sensor"], f"Missing icon for sensor.{desc.key}"

        for num_desc in (
            *CONTROL_SETTING_DESCRIPTIONS,
            *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
        ):
            if num_desc.device_class is None:
                assert num_desc.key in entity_icons["number"], (
                    f"Missing icon for number.{num_desc.key}"
                )

        # Generic CONNECTIVITY and PROBLEM binary sensors use HA's state-aware defaults;
        # domain-specific PROBLEM sensors with custom icons must provide state-aware mappings.
        bs_icons = entity_icons["binary_sensor"]
        assert not (
            {
                "connectivity",
                "device_fault",
                "error_status",
                "gateway_connectivity",
                "value_error_status",
            }
            & set(bs_icons)
        )
        for key in ("data_health", "rf_comm_status"):
            assert bs_icons[key]["default"] != bs_icons[key]["state"]["on"], key
        for bs_desc in (
            *BINARY_SENSOR_DESCRIPTIONS,
            GATEWAY_CONNECTIVITY_DESCRIPTION,
            ROOM_CONNECTIVITY_DESCRIPTION,
        ):
            if bs_desc.device_class is None:
                assert bs_desc.key in bs_icons, f"Missing icon for binary_sensor.{bs_desc.key}"


class TestReleaseAndTestHarnessMetadata:
    def test_release_versions_match_across_manifest_pyproject_and_changelog(self) -> None:
        repo_root = _COMPONENT_DIR.parents[1]
        manifest_version = _load_json(_COMPONENT_DIR / "manifest.json")["version"]
        pyproject = tomllib.loads((repo_root / "pyproject.toml").read_text("utf-8"))
        package_json = _load_json(repo_root / "package.json")
        changelog = (repo_root / "CHANGELOG.md").read_text(encoding="utf-8")
        heading_match = re.search(
            r"^## \[?(\S+?)\]?\s+-\s+\d{4}-\d{2}-\d{2}$", changelog, re.MULTILINE
        )

        # manifest.json is the single source of truth for the release version.
        assert re.fullmatch(r"\d+\.\d+\.\d+", manifest_version)
        assert "version" not in pyproject["project"]
        assert "version" in pyproject["project"]["dynamic"]
        assert "version" not in package_json
        assert heading_match is not None
        assert heading_match.group(1) == manifest_version

    def test_manifest_and_hacs_metadata_follow_hassfest_and_hacs_rules(self) -> None:
        repo_root = _COMPONENT_DIR.parents[1]
        manifest = _load_json(_COMPONENT_DIR / "manifest.json")
        hacs = _load_json(repo_root / "hacs.json")
        pyproject = tomllib.loads((repo_root / "pyproject.toml").read_text(encoding="utf-8"))
        dev_deps: list[str] = pyproject["dependency-groups"]["dev"]

        keys = list(manifest)
        assert keys[:2] == ["domain", "name"]
        assert keys[2:] == sorted(keys[2:])
        assert manifest["domain"] == _COMPONENT_DIR.name
        assert manifest["single_config_entry"] is True
        assert manifest["integration_type"] == "hub"
        assert manifest["iot_class"] == "local_polling"
        assert manifest["codeowners"] and all(
            owner.startswith("@") for owner in manifest["codeowners"]
        )
        for matcher in manifest["usb"]:
            assert list(matcher) == sorted(matcher)
            assert re.fullmatch(r"[0-9A-F]{4}", matcher["vid"])
            assert re.fullmatch(r"[0-9A-F]{4}", matcher["pid"])

        ha_dep = next(dep for dep in dev_deps if dep.startswith("homeassistant=="))
        assert hacs["homeassistant"] == ha_dep.removeprefix("homeassistant==")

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
