"""Tests for integration translations, icons, YAML, release metadata, and test shims."""

from __future__ import annotations

import ast
import json
import re
import struct
import sys
import tomllib
from pathlib import Path
from typing import Any

import homeassistant.generated as ha_generated
import probatio as vol
import pytest
import yaml
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import selector
from homeassistant.helpers import service as ha_service
from homeassistant.setup import async_setup_component

from custom_components.meltem_ventilation import flow_helpers
from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
)
from custom_components.meltem_ventilation.button import GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION
from custom_components.meltem_ventilation.const import (
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    OPERATION_MODE_INACTIVE,
    PRESET_MODE_OPTIONS,
    SENSOR_OPERATION_MODES,
)
from custom_components.meltem_ventilation.modbus_client import PROFILE_SENSORS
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
from custom_components.meltem_ventilation.services import async_register_services
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    THERMAL_ENERGY_DESCRIPTIONS,
)
from tests.components.meltem_ventilation._windows_shims import install_windows_posix_shims

_COMPONENT_DIR = Path(__file__).resolve().parents[3] / "custom_components" / "meltem_ventilation"
_STRINGS = _COMPONENT_DIR / "strings.json"
_ICONS = _COMPONENT_DIR / "icons.json"
_LANGUAGES = ["en", "de"]


def _literal_dict_keys(node: ast.expr | None) -> set[str]:
    """Return string keys of an AST dict literal, or an empty set when absent."""
    if not isinstance(node, ast.Dict):
        return set()
    return {
        key_node.value
        for key_node in node.keys
        if isinstance(key_node, ast.Constant) and isinstance(key_node.value, str)
    }


def _selector_option_values(raw_options: Any) -> set[str]:
    """Extract string option values from a SelectSelector config's options list."""
    values: set[str] = set()
    for option in raw_options or ():
        if isinstance(option, str):
            values.add(option)
        elif isinstance(option, dict) and isinstance(val := option.get("value"), str):
            values.add(val)
    return values


def _keys(descriptions: Any) -> set[str]:
    return {description.key for description in descriptions}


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


def _imported_ha_components(component_dir: Path) -> set[str]:
    """Return all ``homeassistant.components.<domain>`` domains imported by the integration."""
    imported: set[str] = set()
    for py_path in sorted(component_dir.rglob("*.py")):
        tree = ast.parse(py_path.read_text(encoding="utf-8"))
        for node in ast.walk(tree):
            if isinstance(node, ast.ImportFrom) and node.level == 0 and node.module:
                if node.module == "homeassistant.components":
                    imported.update(alias.name for alias in node.names)
                elif node.module.startswith("homeassistant.components."):
                    imported.add(node.module.split(".")[2])
            elif isinstance(node, ast.Import):
                for alias in node.names:
                    if alias.name.startswith("homeassistant.components."):
                        imported.add(alias.name.split(".")[2])
    return imported


_LEGACY_DEVICE_SELECTOR_KEYS = frozenset({"integration", "manufacturer", "model"})


def _assert_service_field_parity(
    *,
    service_name: str,
    field_name: str,
    field_spec: dict[str, Any],
    schema_key: Any,
    validator: Any,
    strings_selectors: dict[str, Any],
) -> None:
    field_label = f"{service_name}.{field_name}"
    assert bool(field_spec.get("required", False)) is isinstance(schema_key, vol.Required), (
        f"Required flag mismatch for {field_label}"
    )
    if isinstance(schema_key, vol.Optional) and callable(default_fn := schema_key.default):
        assert field_spec.get("default") == default_fn(), (
            f"Default value mismatch for {field_label}"
        )

    selector_cfg = field_spec.get("selector") or {}
    if isinstance(device_cfg := selector_cfg.get("device"), dict):
        legacy_keys = sorted(_LEGACY_DEVICE_SELECTOR_KEYS & set(device_cfg))
        assert not legacy_keys, (
            f"Use selector.device.filter instead of legacy keys {legacy_keys} on {field_label}"
        )

    if not isinstance(select_cfg := selector_cfg.get("select"), dict):
        return
    yaml_options = tuple(select_cfg.get("options") or ())
    assert isinstance(validator, vol.In), f"Expected vol.In validator for {field_label}"
    assert tuple(validator.container) == yaml_options, f"Select option mismatch for {field_label}"
    translation_key = select_cfg.get("translation_key")
    assert isinstance(translation_key, str) and translation_key in strings_selectors, (
        f"Missing selector translation_key for {field_label}"
    )
    assert set(strings_selectors[translation_key]["options"]) == set(yaml_options), (
        f"Selector translation mismatch for {field_label}"
    )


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

        # Validate the entire services.yaml structure and every selector via HA's schema.
        ha_service._SERVICES_SCHEMA(services)

        assert set(strings) == set(services)
        for service_key, config in services.items():
            assert "response" not in config, (
                f"Hassfest forbids response in services.yaml on {service_key!r}; "
                "register SupportsResponse in services.py instead"
            )
            target = config.get("target")
            if isinstance(target, dict):
                assert "device" not in target, (
                    f"Hassfest forbids target.device on service {service_key!r}; use target.entity"
                )
            assert set(strings[service_key]["fields"]) == set(config.get("fields", {}))

    async def test_services_yaml_strings_and_schema_field_parity(self, hass: HomeAssistant) -> None:
        """Verify every service's YAML fields, strings.json fields, and live schema match."""
        assert await async_setup_component(hass, DOMAIN, {})
        async_register_services(hass)
        services_yaml: dict[str, Any] = yaml.safe_load(
            (_COMPONENT_DIR / "services.yaml").read_text(encoding="utf-8")
        )
        strings = _load_json(_STRINGS)
        strings_services: dict[str, Any] = strings["services"]
        strings_selectors: dict[str, Any] = strings.get("selector", {})
        registered = hass.services.async_services_for_domain(DOMAIN)
        descriptions = (await ha_service.async_get_all_descriptions(hass))[DOMAIN]
        target_keys = {str(getattr(k, "schema", k)) for k in cv.TARGET_SERVICE_FIELDS}

        assert set(registered) == set(services_yaml) == set(strings_services) == set(descriptions)
        assert descriptions["export_dashboard_config"]["response"] == {"optional": False}
        assert "response" not in descriptions["set_airflow"]
        assert "response" not in descriptions["set_cross_ventilation"]

        for service_name, yaml_spec in services_yaml.items():
            yaml_field_map: dict[str, Any] = (yaml_spec or {}).get("fields") or {}
            yaml_fields = set(yaml_field_map)
            strings_fields = set(strings_services[service_name].get("fields") or {})
            schema = registered[service_name].schema
            assert schema is not None, f"Missing schema for service {service_name}"
            raw_schema: dict[Any, Any] = getattr(schema, "schema", {})
            keys_by_field = {str(getattr(k, "schema", k)): k for k in raw_schema}
            validators_by_field = {str(getattr(k, "schema", k)): v for k, v in raw_schema.items()}
            assert ("target" in yaml_spec) == (target_keys <= set(validators_by_field)), (
                f"Target mismatch for service {service_name}"
            )
            schema_fields = set(validators_by_field) - target_keys
            assert yaml_fields == strings_fields == schema_fields, (
                f"Field mismatch for service {service_name}: "
                f"yaml={sorted(yaml_fields)}, strings={sorted(strings_fields)}, "
                f"schema={sorted(schema_fields)}"
            )
            for field_name, field_spec in yaml_field_map.items():
                _assert_service_field_parity(
                    service_name=service_name,
                    field_name=field_name,
                    field_spec=field_spec,
                    schema_key=keys_by_field[field_name],
                    validator=validators_by_field[field_name],
                    strings_selectors=strings_selectors,
                )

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

        # Exception keys and placeholder sets must match every DOMAIN-scoped exception in code.
        placeholder_re = re.compile(r"\{([^}]+)\}")
        code_exception_keys: set[str] = set()
        for path in sorted(_COMPONENT_DIR.rglob("*.py")):
            if path.name in {"new_units.py", "missing_sensors.py"}:
                continue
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
                ):
                    exc_key = key_node.value
                    code_exception_keys.add(exc_key)
                    assert exc_key in strings["exceptions"], f"{path.name}: {exc_key}"
                    expected_ph = set(
                        placeholder_re.findall(strings["exceptions"][exc_key]["message"])
                    )
                    actual_ph = _literal_dict_keys(kwargs.get("translation_placeholders"))
                    assert actual_ph == expected_ph, f"{path.name}: {exc_key}"
        assert set(strings["exceptions"]) == code_exception_keys

    def test_selector_translations_match_flows_and_services(self) -> None:
        strings_selectors: dict[str, Any] = _load_json(_STRINGS)["selector"]
        expected: dict[str, set[str]] = {}

        for obj in vars(flow_helpers).values():
            if isinstance(obj, selector.SelectSelector) and isinstance(
                translation_key := obj.config.get("translation_key"), str
            ):
                expected[translation_key] = _selector_option_values(obj.config.get("options"))

        services_yaml: dict[str, Any] = yaml.safe_load(
            (_COMPONENT_DIR / "services.yaml").read_text(encoding="utf-8")
        )
        for service_cfg in services_yaml.values():
            for field_cfg in ((service_cfg or {}).get("fields") or {}).values():
                select_cfg = ((field_cfg or {}).get("selector") or {}).get("select")
                if isinstance(select_cfg, dict) and isinstance(
                    translation_key := select_cfg.get("translation_key"), str
                ):
                    expected[translation_key] = _selector_option_values(select_cfg.get("options"))

        assert set(strings_selectors) == set(expected)
        for translation_key, option_values in expected.items():
            assert set(strings_selectors[translation_key]["options"]) == option_values, (
                translation_key
            )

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

        assert set(icons) == {"conditions", "entity", "services", "triggers"}

        # Every dict must be alphabetically sorted and every leaf must be a valid mdi:* icon.
        def check_sorted_mdi(payload: object, path: str = "") -> None:
            if isinstance(payload, dict):
                keys = list(payload)
                assert keys == sorted(keys), f"Unsorted icon keys at {path or '<root>'}: {keys}"
                for key, value in payload.items():
                    check_sorted_mdi(value, f"{path}.{key}" if path else key)
            elif isinstance(payload, str):
                assert mdi_pattern.match(payload), f"Invalid MDI icon at {path}: {payload!r}"
            else:
                pytest.fail(f"Unexpected non-string value at {path}: {payload!r}")

        check_sorted_mdi(icons)

        # Every entity platform section must reference real entity keys and use valid icon schema.
        entity_icons = icons["entity"]
        valid_entry_keys = {"default", "state", "range", "state_attributes"}
        for platform, mapping in entity_icons.items():
            assert set(mapping) <= set(strings["entity"][platform]), f"Unknown entity.{platform}"
            for key, entry in mapping.items():
                assert isinstance(entry.get("default"), str), (
                    f"Missing default icon for {platform}.{key}"
                )
                assert set(entry) <= valid_entry_keys, f"Invalid icon keys for {platform}.{key}"

        # Non-device-class platforms must provide icons for every entity key.
        for platform in ("button", "fan", "select", "switch"):
            assert set(entity_icons[platform]) == set(strings["entity"][platform]), platform

        # Services, triggers, and conditions must match their YAML definitions.
        for section, icon_field in (
            ("services", "service"),
            ("triggers", "trigger"),
            ("conditions", "condition"),
        ):
            definitions = yaml.safe_load(
                (_COMPONENT_DIR / f"{section}.yaml").read_text(encoding="utf-8")
            )
            assert set(icons[section]) == set(definitions), section
            for key, entry in icons[section].items():
                assert set(entry) == {icon_field}, f"{section}.{key}"

    def test_icon_translations_device_class_and_state_invariants(self) -> None:
        entity_icons = _load_json(_ICONS)["entity"]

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
        # stateful binary sensors and switches must use valid on/off overrides distinct from default.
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
        for key in (
            "data_health",
            "dehumidification_possible",
            "frost_protection_active",
            "rf_comm_status",
        ):
            assert bs_icons[key]["default"] != bs_icons[key]["state"]["on"], key
        assert (
            entity_icons["switch"]["link_airflow"]["default"]
            != entity_icons["switch"]["link_airflow"]["state"]["on"]
        )
        for platform in ("binary_sensor", "switch"):
            for key, entry in entity_icons[platform].items():
                if "state" in entry:
                    states = entry["state"]
                    assert states and set(states) <= {"on", "off"}, f"{platform}.{key}"
                    assert all(icon != entry["default"] for icon in states.values()), (
                        f"{platform}.{key}"
                    )
        for bs_desc in (
            *BINARY_SENSOR_DESCRIPTIONS,
            GATEWAY_CONNECTIVITY_DESCRIPTION,
            ROOM_CONNECTIVITY_DESCRIPTION,
        ):
            if bs_desc.device_class is None:
                assert bs_desc.key in bs_icons, f"Missing icon for binary_sensor.{bs_desc.key}"

        # Select state icons must cover every offered option.
        select_icons = entity_icons["select"]
        assert set(select_icons["operation_mode"]["state"]) == {
            OPERATION_MODE_INACTIVE,
            *SENSOR_OPERATION_MODES,
        }
        assert set(select_icons["preset_mode"]["state"]) == set(PRESET_MODE_OPTIONS)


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
        pyproject = tomllib.loads((repo_root / "pyproject.toml").read_text("utf-8"))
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

        # Validate categories and connectivity against Home Assistant's generated catalogs.
        gen_dir = Path(ha_generated.__file__).parent
        categories_catalog: list[dict[str, Any]] = json.loads(
            (gen_dir / "integration_categories.json").read_text(encoding="utf-8")
        )
        valid_categories = {
            slug
            for item in categories_catalog
            for slug in (
                item["slug"],
                *(f"{item['slug']}.{sub['slug']}" for sub in item.get("subcategories", ())),
            )
        }
        connectivity_catalog: list[dict[str, Any]] = json.loads(
            (gen_dir / "integration_connectivity.json").read_text(encoding="utf-8")
        )
        valid_connectivity = {item["slug"] for item in connectivity_catalog}
        assert manifest["categories"] == sorted(manifest["categories"])
        assert set(manifest["categories"]) <= valid_categories
        assert manifest["connectivity"] == ["modbus"]
        assert set(manifest["connectivity"]) <= valid_connectivity

        # Validate dependencies and after_dependencies stay sorted, disjoint, and aligned
        # with every non-platform / non-hook homeassistant.components.* import in code.
        deps: list[str] = manifest["dependencies"]
        after_deps: list[str] = manifest["after_dependencies"]
        assert deps == sorted(deps)
        assert after_deps == sorted(after_deps)
        assert set(deps).isdisjoint(after_deps)
        assert manifest["loggers"] == sorted(manifest["loggers"])
        assert manifest["requirements"] == sorted(manifest["requirements"])

        platform_and_hook_components = {
            "binary_sensor",
            "button",
            "diagnostics",
            "fan",
            "number",
            "repairs",
            "select",
            "sensor",
            "switch",
            "system_health",
        }
        assert (
            set(deps) | set(after_deps)
            == _imported_ha_components(_COMPONENT_DIR) - platform_and_hook_components
        )

        for matcher in manifest["usb"]:
            assert list(matcher) == sorted(matcher)
            assert re.fullmatch(r"[0-9A-F]{4}", matcher["vid"])
            assert re.fullmatch(r"[0-9A-F]{4}", matcher["pid"])
            for lower_key in ("description", "manufacturer"):
                if lower_key in matcher:
                    assert matcher[lower_key] == matcher[lower_key].lower()

        ha_dep = next(dep for dep in dev_deps if dep.startswith("homeassistant=="))
        assert hacs["homeassistant"] == ha_dep.removeprefix("homeassistant==")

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

    def test_every_public_const_is_referenced_in_component(self) -> None:
        """Guard against dead public UPPER_CASE constants lingering in const.py."""
        const_path = _COMPONENT_DIR / "const.py"
        const_tree = ast.parse(const_path.read_text(encoding="utf-8"))
        upper_re = re.compile(r"^[A-Z][A-Z0-9_]*$")
        defined: set[str] = set()
        for node in const_tree.body:
            if isinstance(node, ast.Assign):
                for target in node.targets:
                    if isinstance(target, ast.Name) and upper_re.fullmatch(target.id):
                        defined.add(target.id)
            elif (
                isinstance(node, ast.AnnAssign)
                and isinstance(node.target, ast.Name)
                and upper_re.fullmatch(node.target.id)
            ):
                defined.add(node.target.id)

        referenced: set[str] = set()
        for py_path in _COMPONENT_DIR.rglob("*.py"):
            tree = const_tree if py_path == const_path else ast.parse(py_path.read_text("utf-8"))
            for ast_node in ast.walk(tree):
                if isinstance(ast_node, ast.Name) and isinstance(ast_node.ctx, ast.Load):
                    referenced.add(ast_node.id)
                elif py_path != const_path:
                    if isinstance(ast_node, ast.Attribute):
                        referenced.add(ast_node.attr)
                    elif isinstance(ast_node, ast.ImportFrom):
                        for alias in ast_node.names:
                            referenced.add(alias.name)

        unused = sorted(defined - referenced)
        assert not unused, f"Unused public constants in const.py: {unused}"

    def test_frontend_bundle_size_budget_and_code_split_chunks(self) -> None:
        """Verify the uncached strategy entrypoint stays lean and cards are code-split."""
        bundle_dir = _COMPONENT_DIR / "frontend" / "bundle"
        entry = bundle_dir / "meltem-ventilation-strategy.js"
        assert entry.is_file(), f"Missing frontend entrypoint bundle: {entry}"
        size = entry.stat().st_size
        assert 2_000 < size < 50_000, f"Unexpected strategy entry bundle size: {size} bytes"

        chunks = sorted((bundle_dir / "chunks").glob("*.js"))
        assert len(chunks) >= 5, f"Expected >= 5 code-split JS chunks, found {len(chunks)}"

    def test_brand_png_headers_and_dimensions(self) -> None:
        """Verify local 256x256 PNG brand assets have valid PNG signatures and dimensions."""
        for asset_name in ("icon.png", "logo.png"):
            asset = _COMPONENT_DIR / "brand" / asset_name
            assert asset.is_file(), f"Missing brand asset: {asset}"
            raw = asset.read_bytes()
            assert raw.startswith(b"\x89PNG\r\n\x1a\n"), f"Invalid PNG header: {asset_name}"
            width, height = struct.unpack(">II", raw[16:24])
            assert (width, height) == (256, 256), (
                f"Expected 256x256 PNG for {asset_name}, got {width}x{height}"
            )
