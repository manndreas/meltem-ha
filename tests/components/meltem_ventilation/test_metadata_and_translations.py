"""Tests for integration translations, icons, YAML, release metadata, and test shims."""

from __future__ import annotations

import ast
import json
import re
import socket
import struct
import sys
import tomllib
from collections.abc import Iterable, Mapping
from functools import cache
from pathlib import Path
from typing import Any, Final, NoReturn

import homeassistant.generated as ha_generated
import probatio as vol
import pytest
import yaml
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import selector
from homeassistant.helpers import service as ha_service
from homeassistant.helpers.entity import EntityDescription
from homeassistant.setup import async_setup_component
from homeassistant.util import yaml as yaml_util

from custom_components.meltem_ventilation import flow_helpers
from custom_components.meltem_ventilation.binary_sensor import (
    BINARY_SENSOR_DESCRIPTIONS,
    DATA_HEALTH_DESCRIPTION,
    FILTER_CHECK_RECOMMENDED_DESCRIPTION,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
)
from custom_components.meltem_ventilation.button import (
    GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
    GATEWAY_SOFT_REBOOT_DESCRIPTION,
)
from custom_components.meltem_ventilation.const import (
    APP_PROGRAM_OPERATION_MODES,
    DEFAULT_SCAN_SLAVE_END,
    DEFAULT_SCAN_SLAVE_START,
    DOMAIN,
    INTEGRATION_NAME,
    OPERATION_MODE_INACTIVE,
    PLATFORM_DOMAINS,
    PRESET_MODE_OPTIONS,
    SENSOR_OPERATION_MODES,
)
from custom_components.meltem_ventilation.device_settings import DEVICE_SETTING_SPECS
from custom_components.meltem_ventilation.frontend import const as frontend_const
from custom_components.meltem_ventilation.frontend.ws_api import WIDGET_COMMAND_SPECS
from custom_components.meltem_ventilation.modbus_client import PROFILE_SENSORS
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
)
from custom_components.meltem_ventilation.services import async_register_services
from custom_components.meltem_ventilation.thermal_energy import (
    GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    THERMAL_ENERGY_DESCRIPTIONS,
)
from tests._paths import REPO_ROOT
from tests.components.meltem_ventilation._windows_shims import (
    install_windows_posix_shims,
    install_windows_socketpair_shim,
)

_COMPONENT_DIR: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
_FRONTEND_SRC_DIR: Final = REPO_ROOT / "frontend" / "src"
_STRINGS: Final = _COMPONENT_DIR / "strings.json"
_ICONS: Final = _COMPONENT_DIR / "icons.json"
_LANGUAGES: Final[tuple[str, ...]] = ("en", "de")

_PLACEHOLDER_RE: Final = re.compile(r"\{([^}]+)\}")
_MDI_ICON_RE: Final = re.compile(r"^mdi:[a-z0-9-]+$")
_UPPER_CONST_RE: Final = re.compile(r"^[A-Z][A-Z0-9_]*$")
_LEGACY_DEVICE_SELECTOR_KEYS: Final = frozenset({"integration", "manufacturer", "model"})
_FRONTEND_SOURCE_SUFFIXES: Final = frozenset({".ts", ".tsx", ".mts", ".js", ".mjs"})

_ALL_SENSOR_DESCRIPTIONS: Final = (
    *SENSOR_DESCRIPTIONS,
    MOLD_RISK_DESCRIPTION,
    AIR_CHANGE_RATE_DESCRIPTION,
    LAST_FILTER_CHANGE_DESCRIPTION,
    *THERMAL_ENERGY_DESCRIPTIONS,
    *GATEWAY_THERMAL_ENERGY_DESCRIPTIONS,
    *GATEWAY_SENSOR_DESCRIPTIONS,
    *GATEWAY_AGGREGATE_SENSOR_DESCRIPTIONS,
    GATEWAY_DIN_COVERAGE_DESCRIPTION,
    *CUMULATIVE_GATEWAY_SENSOR_DESCRIPTIONS,
    *ROOM_DIAGNOSTIC_DESCRIPTIONS,
    MODBUS_DEVICE_PATH_DESCRIPTION,
    MODBUS_SLAVE_ID_DESCRIPTION,
    APP_SETUP_CODE_DESCRIPTION,
)
_ALL_BINARY_SENSOR_DESCRIPTIONS: Final = (
    *BINARY_SENSOR_DESCRIPTIONS,
    FILTER_CHECK_RECOMMENDED_DESCRIPTION,
    GATEWAY_CONNECTIVITY_DESCRIPTION,
    ROOM_CONNECTIVITY_DESCRIPTION,
    DATA_HEALTH_DESCRIPTION,
)
_ALL_NUMBER_DESCRIPTIONS: Final = (
    *CONTROL_SETTING_DESCRIPTIONS,
    *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
    *DEVICE_SETTING_NUMBER_DESCRIPTIONS,
)
_DEVICE_SETTING_SWITCH_KEYS: Final = frozenset(
    spec.key for spec in DEVICE_SETTING_SPECS if spec.domain == "switch"
)


@cache
def _component_py_asts() -> tuple[tuple[Path, ast.Module], ...]:
    """Parse every Python module under the integration once per test session."""
    return tuple(
        (py_path, ast.parse(py_path.read_text(encoding="utf-8"), filename=str(py_path)))
        for py_path in sorted(_COMPONENT_DIR.rglob("*.py"))
    )


def _literal_dict_keys(node: ast.expr | None, *, context: str) -> set[str]:
    """Return string keys of an AST dict literal, failing on dynamic or unpacked keys."""
    if node is None:
        return set()
    assert isinstance(node, ast.Dict), f"Expected literal dict for {context}"
    keys: set[str] = set()
    for key_node in node.keys:
        assert isinstance(key_node, ast.Constant) and isinstance(key_node.value, str), (
            f"Expected literal string key in {context}"
        )
        keys.add(key_node.value)
    return keys


def _selector_option_values(raw_options: object) -> set[str]:
    """Extract string option values from a SelectSelector config's options list."""
    if not isinstance(raw_options, list | tuple):
        return set()
    values: set[str] = set()
    for option in raw_options:
        if isinstance(option, str):
            values.add(option)
        elif isinstance(option, dict) and isinstance(val := option.get("value"), str):
            values.add(val)
    return values


def _keys(descriptions: Iterable[EntityDescription]) -> set[str]:
    return {description.key for description in descriptions}


def _rel_label(path: Path) -> str:
    """Return a repo-relative POSIX label when possible, else the filename."""
    return path.relative_to(REPO_ROOT).as_posix() if path.is_relative_to(REPO_ROOT) else path.name


def _load_json(path: Path) -> dict[str, Any]:
    """Load a JSON object while rejecting duplicate keys at every nesting level."""
    label = _rel_label(path)

    def _reject_duplicates(pairs: list[tuple[str, Any]]) -> dict[str, Any]:
        mapping: dict[str, Any] = {}
        for key, value in pairs:
            assert key not in mapping, f"Duplicate JSON key {key!r} in {label}"
            mapping[key] = value
        return mapping

    data: object = json.loads(
        path.read_text(encoding="utf-8"),
        object_pairs_hook=_reject_duplicates,
    )
    assert isinstance(data, dict), f"Expected JSON object in {label}"
    return data


def _load_yaml(path: Path) -> dict[str, Any]:
    """Load a YAML mapping file."""
    label = _rel_label(path)
    data: object = yaml.safe_load(path.read_text(encoding="utf-8"))
    assert isinstance(data, dict), f"Expected YAML mapping in {label}"
    return data


def _assert_yaml_mapping_keys_unique(path: Path, *, allow_ha_tags: bool = False) -> None:
    """Assert every YAML document and mapping in ``path`` parses cleanly with unique keys."""
    text = path.read_text(encoding="utf-8")
    loader = yaml.SafeLoader(text)
    visited: set[int] = set()
    rel_path = _rel_label(path)

    def _walk(node: object) -> None:
        if id(node) in visited:
            return
        visited.add(id(node))
        if isinstance(node, yaml.MappingNode):
            seen: set[object] = set()
            for key_node, value_node in node.value:
                key = loader.construct_object(key_node, deep=True)
                assert key not in seen, (
                    f"Duplicate YAML key {key!r} in {rel_path} "
                    f"at line {key_node.start_mark.line + 1}"
                )
                seen.add(key)
                _walk(value_node)
        elif isinstance(node, yaml.SequenceNode):
            for item_node in node.value:
                _walk(item_node)

    try:
        while loader.check_node():
            _walk(loader.get_node())
    finally:
        loader.dispose()
    if allow_ha_tags:
        yaml_util.parse_yaml(text)
    else:
        list(yaml.safe_load_all(text))


def _flatten_keys(payload: object, prefix: str = "") -> set[str]:
    keys: set[str] = set()
    if isinstance(payload, dict):
        for key, value in payload.items():
            path = f"{prefix}/{key}"
            keys.add(path)
            keys |= _flatten_keys(value, path)
    return keys


def _leaf_strings(
    payload: object,
    *,
    label: str,
    prefix: str = "",
    allow_blank_keys: frozenset[str] = frozenset(),
) -> dict[str, str]:
    """Flatten a translation mapping and verify every leaf is a non-empty string."""
    leaves: dict[str, str] = {}
    if isinstance(payload, dict):
        for key, value in payload.items():
            path = f"{prefix}.{key}" if prefix else str(key)
            leaves.update(
                _leaf_strings(value, label=label, prefix=path, allow_blank_keys=allow_blank_keys)
            )
    else:
        assert isinstance(payload, str), f"Non-string leaf at {label}:{prefix}: {payload!r}"
        if prefix not in allow_blank_keys:
            assert payload.strip(), f"Empty translation at {label}:{prefix}"
        leaves[prefix] = payload
    return leaves


def _assert_translation_tree_parity(
    base_path: Path,
    target_path: Path,
    *,
    allow_blank_keys: frozenset[str] = frozenset(),
) -> None:
    """Verify two translation JSON trees have identical keys, non-empty strings, and placeholders."""
    base_data = _load_json(base_path)
    target_data = _load_json(target_path)
    base_label = _rel_label(base_path)
    target_label = _rel_label(target_path)

    assert _flatten_keys(target_data) == _flatten_keys(base_data)

    expected_leaves = _leaf_strings(base_data, label=base_label, allow_blank_keys=allow_blank_keys)
    actual_leaves = _leaf_strings(
        target_data, label=target_label, allow_blank_keys=allow_blank_keys
    )
    assert set(actual_leaves) == set(expected_leaves)
    for path, source_text in expected_leaves.items():
        assert sorted(_PLACEHOLDER_RE.findall(actual_leaves[path])) == sorted(
            _PLACEHOLDER_RE.findall(source_text)
        ), f"{target_label}:{path}"


def _profile_step_maps(translations: Mapping[str, Any]) -> tuple[Mapping[str, Any], ...]:
    """Return every flow step table that renders per-slave profile selectors."""
    return (
        translations["config"]["step"]["profiles"],
        translations["options"]["step"]["profiles"],
        translations["config_subentries"]["unit"]["step"]["add_existing_unit"],
        translations["issues"]["new_units_found"]["fix_flow"]["step"]["profiles"],
    )


def _imported_ha_components() -> set[str]:
    """Return all ``homeassistant.components.<domain>`` domains imported by the integration."""
    imported: set[str] = set()
    for _py_path, tree in _component_py_asts():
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


def _defined_public_constants(tree: ast.Module) -> set[str]:
    """Return top-level public ``UPPER_CASE`` constant names defined in ``tree``."""
    defined: set[str] = set()
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and _UPPER_CONST_RE.fullmatch(target.id):
                    defined.add(target.id)
        elif (
            isinstance(node, ast.AnnAssign)
            and isinstance(node.target, ast.Name)
            and _UPPER_CONST_RE.fullmatch(node.target.id)
        ):
            defined.add(node.target.id)
    return defined


def _system_health_info_keys() -> set[str]:
    """Extract literal dictionary keys returned by ``system_health.system_health_info``."""
    sh_path = _COMPONENT_DIR / "system_health.py"
    sh_tree = dict(_component_py_asts())[sh_path]
    sh_keys: set[str] = set()
    for node in ast.walk(sh_tree):
        if isinstance(node, ast.FunctionDef | ast.AsyncFunctionDef) and (
            node.name == "system_health_info"
        ):
            for child in ast.walk(node):
                if isinstance(child, ast.Return):
                    sh_keys |= _literal_dict_keys(
                        child.value, context=f"system_health_info return at line {child.lineno}"
                    )
    return sh_keys


def _assert_domain_exception_translations(strings_exceptions: Mapping[str, Any]) -> None:
    """Verify every ``DOMAIN``-scoped exception call matches ``strings.json`` keys & placeholders."""
    code_exception_keys: set[str] = set()
    for path, tree in _component_py_asts():
        for node in ast.walk(tree):
            if not isinstance(node, ast.Call):
                continue
            kwargs = {kw.arg: kw.value for kw in node.keywords if kw.arg is not None}
            domain_node = kwargs.get("translation_domain")
            is_own_domain = (isinstance(domain_node, ast.Name) and domain_node.id == "DOMAIN") or (
                isinstance(domain_node, ast.Constant) and domain_node.value == DOMAIN
            )
            if not is_own_domain:
                continue
            key_node = kwargs.get("translation_key")
            assert isinstance(key_node, ast.Constant) and isinstance(key_node.value, str), (
                f"Expected literal translation_key in {path.name}:{node.lineno}"
            )
            exc_key = key_node.value
            code_exception_keys.add(exc_key)
            assert exc_key in strings_exceptions, f"{path.name}: {exc_key}"
            expected_ph = set(_PLACEHOLDER_RE.findall(strings_exceptions[exc_key]["message"]))
            actual_ph = _literal_dict_keys(
                kwargs.get("translation_placeholders"),
                context=f"{path.name}:{node.lineno} ({exc_key})",
            )
            assert actual_ph == expected_ph, f"{path.name}: {exc_key}"
    assert set(strings_exceptions) == code_exception_keys


def _assert_service_field_parity(
    *,
    service_name: str,
    field_name: str,
    field_spec: Mapping[str, Any],
    schema_key: object,
    validator: object,
    strings_selectors: Mapping[str, Any],
) -> None:
    field_label = f"{service_name}.{field_name}"
    assert bool(field_spec.get("required", False)) is isinstance(schema_key, vol.Required), (
        f"Required flag mismatch for {field_label}"
    )
    if isinstance(schema_key, vol.Optional):
        if callable(default_fn := schema_key.default):
            assert field_spec.get("default") == default_fn(), (
                f"Default value mismatch for {field_label}"
            )
        else:
            assert "default" not in field_spec, (
                f"Unexpected services.yaml default for optional field {field_label}"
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
    if select_cfg.get("multiple"):
        inner_in = next(
            (
                item[0]
                for item in getattr(validator, "validators", ())
                if isinstance(item, list) and len(item) == 1 and isinstance(item[0], vol.In)
            ),
            None,
        )
        if inner_in is not None:
            assert tuple(inner_in.container) == yaml_options, (
                f"Select option mismatch for {field_label}"
            )
        else:
            # Multi-select coercion validators (such as weekday indices 0..6) must accept
            # every option listed in services.yaml.
            assert callable(validator), f"Expected callable validator for {field_label}"
            for option in yaml_options:
                validator([option])
    else:
        assert isinstance(validator, vol.In), f"Expected vol.In validator for {field_label}"
        assert tuple(validator.container) == yaml_options, (
            f"Select option mismatch for {field_label}"
        )
    translation_key = select_cfg.get("translation_key")
    assert isinstance(translation_key, str) and translation_key in strings_selectors, (
        f"Missing selector translation_key for {field_label}"
    )
    assert set(strings_selectors[translation_key]["options"]) == set(yaml_options), (
        f"Selector translation mismatch for {field_label}"
    )


class TestTranslations:
    def test_only_en_and_de_translations_exist(self) -> None:
        actual_translations = sorted(
            p.stem for p in (_COMPONENT_DIR / "translations").glob("*.json")
        )
        actual_locales = sorted(p.stem for p in (_COMPONENT_DIR / "locale").glob("*.json"))
        assert actual_translations == sorted(_LANGUAGES)
        assert actual_locales == sorted(_LANGUAGES)

    def test_en_json_matches_strings_json_verbatim(self) -> None:
        # HA core does not compile strings.json for custom integrations, so en.json must match.
        en_path = _COMPONENT_DIR / "translations" / "en.json"
        assert en_path.read_text(encoding="utf-8") == _STRINGS.read_text(encoding="utf-8")
        assert _load_json(en_path) == _load_json(_STRINGS)

    @pytest.mark.parametrize("language", _LANGUAGES)
    def test_translation_files_match_strings_json_keys_and_placeholders(
        self, language: str
    ) -> None:
        _assert_translation_tree_parity(
            _STRINGS, _COMPONENT_DIR / "translations" / f"{language}.json"
        )

    @pytest.mark.parametrize("language", _LANGUAGES)
    def test_locale_files_match_en_keys_placeholders_and_non_empty(self, language: str) -> None:
        _assert_translation_tree_parity(
            _COMPONENT_DIR / "locale" / "en.json",
            _COMPONENT_DIR / "locale" / f"{language}.json",
            allow_blank_keys=frozenset({"format.percent_space"}),
        )

    @pytest.mark.parametrize("language", _LANGUAGES)
    def test_ui_cross_references_match_localized_labels(self, language: str) -> None:
        translations = _load_json(_COMPONENT_DIR / "translations" / f"{language}.json")
        subentry_actions = translations["config_subentries"]["unit"]["initiate_flow"]

        init_bolds = re.findall(
            r"\*\*([^*]+)\*\*", translations["options"]["step"]["init"]["description"]
        )
        assert init_bolds == [subentry_actions["reconfigure"]], language

    def test_yaml_files_have_no_duplicate_keys(self, tmp_path: Path) -> None:
        workflow_files = sorted((REPO_ROOT / ".github").rglob("*.y*ml"))
        component_files = sorted(_COMPONENT_DIR.glob("*.y*ml"))
        blueprint_files = sorted((REPO_ROOT / "blueprints").rglob("*.y*ml"))
        assert workflow_files
        assert component_files
        assert blueprint_files
        for path in (*workflow_files, *component_files):
            _assert_yaml_mapping_keys_unique(path)
        for path in blueprint_files:
            _assert_yaml_mapping_keys_unique(path, allow_ha_tags=True)

        dup_blueprint = tmp_path / "duplicate_blueprint.yaml"
        dup_blueprint.write_text(
            "blueprint:\n"
            "  name: Demo\n"
            "  domain: automation\n"
            "variables:\n"
            "  target: !input target_units\n"
            "  target: !input other_units\n",
            encoding="utf-8",
        )
        with pytest.raises(AssertionError, match="Duplicate YAML key 'target'"):
            _assert_yaml_mapping_keys_unique(dup_blueprint, allow_ha_tags=True)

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
        profile_steps = _profile_step_maps(translations)
        for slave in range(DEFAULT_SCAN_SLAVE_START, DEFAULT_SCAN_SLAVE_END + 1):
            for step in profile_steps:
                assert f"{{slave_{slave}_details}}" in step["data"][f"slave_{slave}"]
                assert f"{{slave_{slave}_sensors}}" in step["data_description"][f"slave_{slave}"]

    def test_german_setup_shows_the_compact_unit_label(self) -> None:
        translations = _load_json(_COMPONENT_DIR / "translations" / "de.json")
        for step in _profile_step_maps(translations):
            labels = step["data"]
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
                assert step.get("title", "").strip(), f"Missing title on {flow_type}.{step_id}"
                assert step.get("description", "").strip(), (
                    f"Missing description on {flow_type}.{step_id}"
                )
                fields = set(step.get("data", {}))
                descriptions = set(step.get("data_description", {}))
                assert descriptions == fields, f"{flow_type}.{step_id}"
                menu_options = set(step.get("menu_options", {}))
                assert menu_options <= set(steps), (
                    f"Unknown menu_options {sorted(menu_options - set(steps))} "
                    f"on {flow_type}.{step_id}"
                )

    def test_translations_cover_all_entity_keys(self) -> None:
        strings = _load_json(_STRINGS)["entity"]

        assert set(strings) == set(PLATFORM_DOMAINS)
        assert set(strings["sensor"]) == _keys(_ALL_SENSOR_DESCRIPTIONS)
        assert set(strings["binary_sensor"]) == _keys(_ALL_BINARY_SENSOR_DESCRIPTIONS)
        assert set(strings["button"]) == {
            GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION.key,
            GATEWAY_SOFT_REBOOT_DESCRIPTION.key,
        }
        assert set(strings["number"]) == _keys(_ALL_NUMBER_DESCRIPTIONS)
        assert set(strings["fan"]) == {"supply_level", "extract_level"}
        assert set(strings["select"]) == {"operation_mode", "preset_mode"}
        assert set(strings["switch"]) == {
            "intensive",
            "link_airflow",
            "time_program",
            *_DEVICE_SETTING_SWITCH_KEYS,
        }

    def test_service_translations_match_services_yaml(self) -> None:
        services = _load_yaml(_COMPONENT_DIR / "services.yaml")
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
        services_yaml = _load_yaml(_COMPONENT_DIR / "services.yaml")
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
        definitions = _load_yaml(_COMPONENT_DIR / f"{section}.yaml")
        strings = _load_json(_STRINGS)[section]

        assert set(strings) == set(definitions)
        for key, config in definitions.items():
            assert set(strings[key]["fields"]) == set(config.get("fields", {}))

    def test_system_health_issue_and_exception_translations_match_code(self) -> None:
        strings = _load_json(_STRINGS)

        assert set(strings["system_health"]["info"]) == _system_health_info_keys()

        expected_issues = {
            "new_units_found",
            "missing_multiple_sensors",
            *(f"missing_{sensor}" for sensor in PROFILE_SENSORS),
        }
        assert set(strings["issues"]) == expected_issues

        _assert_domain_exception_translations(strings["exceptions"])

    def test_selector_translations_match_flows_and_services(self) -> None:
        strings_selectors: dict[str, Any] = _load_json(_STRINGS)["selector"]
        expected: dict[str, set[str]] = {}

        def _record_selector(translation_key: str, options: set[str]) -> None:
            if translation_key in expected:
                assert expected[translation_key] == options, (
                    f"Conflicting options for shared selector translation_key {translation_key!r}"
                )
            else:
                expected[translation_key] = options

        for obj in vars(flow_helpers).values():
            if isinstance(obj, selector.SelectSelector) and isinstance(
                translation_key := obj.config.get("translation_key"), str
            ):
                _record_selector(
                    translation_key, _selector_option_values(obj.config.get("options"))
                )

        services_yaml = _load_yaml(_COMPONENT_DIR / "services.yaml")
        for service_cfg in services_yaml.values():
            for field_cfg in ((service_cfg or {}).get("fields") or {}).values():
                select_cfg = ((field_cfg or {}).get("selector") or {}).get("select")
                if isinstance(select_cfg, dict) and isinstance(
                    translation_key := select_cfg.get("translation_key"), str
                ):
                    _record_selector(
                        translation_key, _selector_option_values(select_cfg.get("options"))
                    )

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
            *APP_PROGRAM_OPERATION_MODES,
        }

    def test_icon_translations_structure_and_invariants(self) -> None:
        icons = _load_json(_ICONS)
        strings = _load_json(_STRINGS)

        assert set(icons) == {"conditions", "entity", "services", "triggers"}

        # Every dict must be alphabetically sorted and every leaf must be a valid mdi:* icon.
        def check_sorted_mdi(payload: object, path: str = "") -> None:
            if isinstance(payload, dict):
                keys = list(payload)
                assert keys == sorted(keys), f"Unsorted icon keys at {path or '<root>'}: {keys}"
                for key, value in payload.items():
                    check_sorted_mdi(value, f"{path}.{key}" if path else key)
            elif isinstance(payload, str):
                assert _MDI_ICON_RE.match(payload), f"Invalid MDI icon at {path}: {payload!r}"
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
            definitions = _load_yaml(_COMPONENT_DIR / f"{section}.yaml")
            assert set(icons[section]) == set(definitions), section
            for key, entry in icons[section].items():
                assert set(entry) == {icon_field}, f"{section}.{key}"

    def test_icon_translations_device_class_and_state_invariants(self) -> None:
        entity_icons = _load_json(_ICONS)["entity"]

        # Every entity without a device_class must define a custom icon.
        for desc in _ALL_SENSOR_DESCRIPTIONS:
            if desc.device_class is None:
                assert desc.key in entity_icons["sensor"], f"Missing icon for sensor.{desc.key}"

        for num_desc in _ALL_NUMBER_DESCRIPTIONS:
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
        for bs_desc in _ALL_BINARY_SENSOR_DESCRIPTIONS:
            if bs_desc.device_class is None:
                assert bs_desc.key in bs_icons, f"Missing icon for binary_sensor.{bs_desc.key}"

        # Select state icons must cover every offered option.
        select_icons = entity_icons["select"]
        assert set(select_icons["operation_mode"]["state"]) == {
            OPERATION_MODE_INACTIVE,
            *SENSOR_OPERATION_MODES,
            *APP_PROGRAM_OPERATION_MODES,
        }
        assert set(select_icons["preset_mode"]["state"]) == set(PRESET_MODE_OPTIONS)


class TestReleaseAndTestHarnessMetadata:
    def test_release_versions_match_across_manifest_pyproject_and_changelog(self) -> None:
        manifest_path = _COMPONENT_DIR / "manifest.json"
        manifest_version = _load_json(manifest_path)["version"]
        pyproject = tomllib.loads((REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8"))
        package_json = _load_json(REPO_ROOT / "package.json")
        changelog = (REPO_ROOT / "CHANGELOG.md").read_text(encoding="utf-8")
        heading_match = re.search(
            r"^## \[?(\S+?)\]?\s+-\s+\d{4}-\d{2}-\d{2}$", changelog, re.MULTILINE
        )

        # manifest.json is the single source of truth for the release version.
        assert re.fullmatch(r"\d+\.\d+\.\d+", manifest_version)
        assert "version" not in pyproject["project"]
        assert "version" in pyproject["project"]["dynamic"]
        hatch_version = pyproject["tool"]["hatch"]["version"]
        assert hatch_version["path"] == "custom_components/meltem_ventilation/manifest.json"
        hatch_match = re.search(hatch_version["pattern"], manifest_path.read_text(encoding="utf-8"))
        assert hatch_match is not None and hatch_match.group("version") == manifest_version
        assert "version" not in package_json
        assert heading_match is not None
        assert heading_match.group(1) == manifest_version

    def test_manifest_and_hacs_metadata_follow_hassfest_and_hacs_rules(self) -> None:
        manifest = _load_json(_COMPONENT_DIR / "manifest.json")
        hacs = _load_json(REPO_ROOT / "hacs.json")
        pyproject = tomllib.loads((REPO_ROOT / "pyproject.toml").read_text(encoding="utf-8"))
        dev_deps: list[str] = pyproject["dependency-groups"]["dev"]

        keys = list(manifest)
        assert keys[:2] == ["domain", "name"]
        assert keys[2:] == sorted(keys[2:])
        assert manifest["domain"] == DOMAIN == _COMPONENT_DIR.name
        assert manifest["name"] == hacs["name"] == _load_json(_STRINGS)["title"] == INTEGRATION_NAME
        assert manifest["config_flow"] is True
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
            *PLATFORM_DOMAINS,
            "diagnostics",
            "repairs",
            "system_health",
        }
        assert (
            set(deps) | set(after_deps) == _imported_ha_components() - platform_and_hook_components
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
        assert getattr(fcntl_shim, "__spec__").name == "fcntl"
        assert getattr(fcntl_shim, "LOCK_SH") == 1
        assert getattr(fcntl_shim, "LOCK_EX") == 2
        assert getattr(fcntl_shim, "LOCK_NB") == 4
        assert getattr(fcntl_shim, "LOCK_UN") == 8
        assert getattr(fcntl_shim, "flock")(0, 2) is None
        assert getattr(resource_shim, "__spec__").name == "resource"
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

    def test_windows_socketpair_shim_bypasses_the_socket_guard_only_on_win32(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        original_socketpair = socket.socketpair
        # Re-set the current value so teardown restores it after the shim replaces it.
        monkeypatch.setattr(socket, "socketpair", original_socketpair)

        install_windows_socketpair_shim(platform="linux")
        assert socket.socketpair is original_socketpair

        install_windows_socketpair_shim(platform="win32")
        assert socket.socketpair is not original_socketpair

        def _blocked_socket(*args: object, **kwargs: object) -> NoReturn:
            raise RuntimeError("socket guard")

        monkeypatch.setattr(socket, "socket", _blocked_socket)
        left, right = socket.socketpair()
        try:
            left.sendall(b"x")
            assert right.recv(1) == b"x"
        finally:
            left.close()
            right.close()
        assert socket.socket is _blocked_socket

    @pytest.mark.parametrize("const_relpath", ["const.py", "frontend/const.py"])
    def test_every_public_const_is_referenced_in_component(self, const_relpath: str) -> None:
        """Guard against dead public UPPER_CASE constants lingering in const modules."""
        const_path = _COMPONENT_DIR / const_relpath
        asts_by_path = dict(_component_py_asts())
        const_tree = asts_by_path[const_path]
        defined = _defined_public_constants(const_tree)
        assert defined, f"Expected public constants in {const_relpath}"

        referenced: set[str] = set()
        for py_path, tree in asts_by_path.items():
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
        assert not unused, f"Unused public constants in {const_relpath}: {unused}"

    def test_frontend_ws_types_match_backend_const_and_ws_api(self) -> None:
        """Verify 1:1 WS command parity across frontend/const.py, ws_api.py, and frontend/src/."""
        ws_constants: dict[str, str] = {}
        for name, value in vars(frontend_const).items():
            if name.startswith("WS_TYPE_"):
                assert isinstance(value, str), f"Expected str for frontend.const.{name}"
                assert value.startswith(f"{DOMAIN}/"), (
                    f"frontend.const.{name} must start with '{DOMAIN}/', got {value!r}"
                )
                ws_constants[name] = value

        backend_ws_types = set(ws_constants.values())
        assert len(ws_constants) >= 20, (
            f"Expected at least 20 WS_TYPE_* constants, found {len(ws_constants)}"
        )
        assert len(backend_ws_types) == len(ws_constants), (
            "Duplicate WS_TYPE_* values in frontend/const.py"
        )

        registered_ws_types = {
            frontend_const.WS_TYPE_DASHBOARD_CONFIG,
            frontend_const.WS_TYPE_START_SELF_TEST,
            frontend_const.WS_TYPE_CANCEL_SELF_TEST,
            frontend_const.WS_TYPE_START_UNIT_PAIRING,
            frontend_const.WS_TYPE_CANCEL_UNIT_PAIRING,
            frontend_const.WS_TYPE_COMPLETE_UNIT_PAIRING,
            frontend_const.WS_TYPE_UNBIND_UNIT,
            frontend_const.WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
            frontend_const.WS_TYPE_REBOOT_GATEWAY,
            frontend_const.WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
            frontend_const.WS_TYPE_SET_INTEGRATION_SETTINGS,
            frontend_const.WS_TYPE_SET_UNIT_SETTINGS,
            frontend_const.WS_TYPE_SYNC_DEVICE_SETTINGS,
            frontend_const.WS_TYPE_COPY_DEVICE_SETTINGS,
            frontend_const.WS_TYPE_REFRESH_SCHEDULE,
            frontend_const.WS_TYPE_SAVE_SCHEDULE_POINT,
            frontend_const.WS_TYPE_DELETE_SCHEDULE_POINT,
            frontend_const.WS_TYPE_CLEAR_SCHEDULE,
            frontend_const.WS_TYPE_COPY_SCHEDULE,
            *(cmd for spec in WIDGET_COMMAND_SPECS for cmd in (spec.ws_type, spec.subscribe_type)),
        }
        assert registered_ws_types == backend_ws_types

        generated_dir = _FRONTEND_SRC_DIR / "generated"
        ws_literal_re = re.compile(rf"""(["'])({re.escape(DOMAIN)}/[^"'\s]+)\1""")
        frontend_ws_types: set[str] = set()
        scanned_files = 0
        for src_path in sorted(_FRONTEND_SRC_DIR.rglob("*")):
            if (
                not src_path.is_file()
                or src_path.suffix not in _FRONTEND_SOURCE_SUFFIXES
                or src_path.is_relative_to(generated_dir)
            ):
                continue
            scanned_files += 1
            text = src_path.read_text(encoding="utf-8")
            for match in ws_literal_re.finditer(text):
                frontend_ws_types.add(match.group(2))

        assert scanned_files > 0
        assert frontend_ws_types == backend_ws_types, (
            f"WS command mismatch between frontend/const.py and frontend/src/: "
            f"only_backend={sorted(backend_ws_types - frontend_ws_types)}, "
            f"only_frontend={sorted(frontend_ws_types - backend_ws_types)}"
        )
        assert _MDI_ICON_RE.fullmatch(frontend_const.DASHBOARD_ICON)
        assert frontend_const.FRONTEND_STATIC_URL.endswith("/meltem-ventilation-strategy.js")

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
        """Verify local 1x and 2x PNG brand assets have valid PNG headers and dimensions."""
        brand_dir = _COMPONENT_DIR / "brand"
        expected_assets: dict[str, tuple[int, int]] = {
            "icon.png": (256, 256),
            "icon@2x.png": (512, 512),
            "logo.png": (256, 256),
            "logo@2x.png": (512, 512),
        }
        assert sorted(p.name for p in brand_dir.glob("*.png")) == sorted(expected_assets)
        for asset_name, expected_size in expected_assets.items():
            asset = brand_dir / asset_name
            assert asset.is_file(), f"Missing brand asset: {asset}"
            raw = asset.read_bytes()
            assert len(raw) >= 24, f"Truncated PNG header: {asset_name}"
            assert raw.startswith(b"\x89PNG\r\n\x1a\n"), f"Invalid PNG header: {asset_name}"
            assert raw[12:16] == b"IHDR", f"Missing IHDR chunk: {asset_name}"
            width, height = struct.unpack(">II", raw[16:24])
            assert (width, height) == expected_size, (
                f"Expected {expected_size[0]}x{expected_size[1]} PNG for {asset_name}, "
                f"got {width}x{height}"
            )
