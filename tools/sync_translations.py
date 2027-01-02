#!/usr/bin/env python3
"""Synchronize ``translations/en.json``, generate per-card ``i18n/*.ts``, and validate locales.

Ensures:
- ``translations/en.json`` is generated deterministically from ``strings.json``
- ``frontend/src/generated/i18n/*.ts`` modules are generated deterministically from
  the frontend card sections in ``locale/*.json`` so each card's lazy chunk bundles
  only its own translations plus shared ``common_ui`` strings
- Every ``translations/*.json`` and ``locale/*.json`` parses strictly without BOM/CRLF,
  non-standard JSON constants (``NaN``/``Infinity``), duplicate keys, or prototype-pollution
  keys and shares identical key trees, list lengths, and ``{placeholder}`` token sets with EN
- Hassfest string rules (valid lowercase translation keys, non-empty string values,
  valid format placeholders, and no quoted ``'{placeholder}'`` / ``"{placeholder}"``
  tokens across dicts and lists) hold across all translation files.
"""

from __future__ import annotations

import json
import re
import stat
import string
import sys
from collections import Counter
from collections.abc import Mapping, Sequence
from pathlib import Path
from typing import Final, NamedTuple, Never

if __package__ in {None, ""}:
    sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from tools._codegen import (
    build_check_parser,
    check_or_write_text,
    display_path,
    dump_ts_json,
    read_regular_utf8_text,
)

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
COMPONENT_DIR: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
STRINGS_PATH: Final = COMPONENT_DIR / "strings.json"
EN_TRANSLATION_PATH: Final = COMPONENT_DIR / "translations" / "en.json"
TRANSLATIONS_DIR: Final = COMPONENT_DIR / "translations"
LOCALE_DIR: Final = COMPONENT_DIR / "locale"
CARD_I18N_OUTPUT_DIR: Final = REPO_ROOT / "frontend" / "src" / "generated" / "i18n"

_UTF8_BOM: Final[str] = "\ufeff"
_QUOTED_PLACEHOLDER_RE: Final = re.compile(r"""(['"])\{[^{}]+\}\1""")
_HASSFEST_KEY_RE: Final = re.compile(r"^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$")
_LOCALE_CODE_RE: Final = re.compile(r"^[a-z]{2,3}(?:[-_][a-z0-9]{2,8})*$")
_FORBIDDEN_TS_KEYS: Final[frozenset[str]] = frozenset({"__proto__", "constructor", "prototype"})
_FORMATTER: Final = string.Formatter()

_CARD_I18N_HEADER: Final[tuple[str, ...]] = (
    "/**",
    " * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.",
    " *",
    " * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).",
    " */",
    "",
)


class CardI18nSection(NamedTuple):
    """Metadata describing one generated per-card TypeScript i18n module."""

    section_key: str
    module_stem: str
    export_name: str
    type_name: str


CARD_I18N_SECTIONS: Final[tuple[CardI18nSection, ...]] = (
    CardI18nSection("common_ui", "common", "COMMON_UI_I18N", "CommonUiI18nKey"),
    CardI18nSection("errors_ui", "errors", "ERRORS_UI_I18N", "ErrorsUiI18nKey"),
    CardI18nSection("strategy_ui", "strategy", "STRATEGY_UI_I18N", "StrategyUiI18nKey"),
    CardI18nSection("card_meta", "card_meta", "CARD_META_I18N", "CardMetaI18nKey"),
    CardI18nSection("room_card", "room", "ROOM_CARD_I18N", "RoomCardI18nKey"),
    CardI18nSection("house_card", "house", "HOUSE_CARD_I18N", "HouseCardI18nKey"),
    CardI18nSection(
        "cross_vent_card", "cross_vent", "CROSS_VENT_CARD_I18N", "CrossVentCardI18nKey"
    ),
    CardI18nSection("hrv_card", "hrv", "HRV_CARD_I18N", "HrvCardI18nKey"),
    CardI18nSection(
        "climate_chart_card",
        "climate_chart",
        "CLIMATE_CHART_CARD_I18N",
        "ClimateChartCardI18nKey",
    ),
    CardI18nSection(
        "climate_matrix_card",
        "climate_matrix",
        "CLIMATE_MATRIX_CARD_I18N",
        "ClimateMatrixCardI18nKey",
    ),
    CardI18nSection(
        "unit_settings_card",
        "unit_settings",
        "UNIT_SETTINGS_CARD_I18N",
        "UnitSettingsCardI18nKey",
    ),
    CardI18nSection(
        "schedule_card",
        "schedule",
        "SCHEDULE_CARD_I18N",
        "ScheduleCardI18nKey",
    ),
    CardI18nSection(
        "device_config_hub_card",
        "device_config_hub",
        "DEVICE_CONFIG_HUB_CARD_I18N",
        "DeviceConfigHubCardI18nKey",
    ),
    CardI18nSection(
        "integration_settings_card",
        "integration_settings",
        "INTEGRATION_SETTINGS_CARD_I18N",
        "IntegrationSettingsCardI18nKey",
    ),
    CardI18nSection(
        "filter_maintenance_card",
        "filter_maintenance",
        "FILTER_MAINTENANCE_CARD_I18N",
        "FilterMaintenanceCardI18nKey",
    ),
    CardI18nSection(
        "system_health_card",
        "system_health",
        "SYSTEM_HEALTH_CARD_I18N",
        "SystemHealthCardI18nKey",
    ),
)


def _display_path(path: Path) -> str:
    """Return a repo-relative POSIX path when possible, otherwise the filename."""

    return display_path(path, REPO_ROOT, basename_fallback=True)


def _same_path(left: Path, right: Path) -> bool:
    """Return True when ``left`` and ``right`` refer to the same filesystem path."""

    return left == right or left.resolve() == right.resolve()


def _validate_text_hygiene(raw: str, rel: str) -> list[str]:
    """Reject UTF-8 BOM and CR/CRLF line endings to enforce clean UTF-8 LF files."""

    errors: list[str] = []
    if raw.startswith(_UTF8_BOM):
        errors.append(f"{rel}: contains UTF-8 BOM")
    if "\r" in raw:
        errors.append(f"{rel}: contains CR/CRLF line endings (expected LF)")
    return errors


def _reject_non_standard_json_constant(token: str) -> Never:
    """Reject RFC 8259-invalid JSON constants (NaN, Infinity, -Infinity)."""

    raise ValueError(f"non-standard JSON constant {token!r} is not allowed")


def _validate_ts_key(key: str, context: str) -> None:
    """Reject keys that mutate JS object prototypes or shadow ``Object.prototype``."""

    if key in _FORBIDDEN_TS_KEYS:
        raise ValueError(f"{context}: forbidden JavaScript prototype key {key!r}")


def _load_json_object(path: Path) -> tuple[dict[str, object] | None, list[str]]:
    """Load a JSON object strictly, rejecting BOM/CRLF, NaN/Infinity, duplicates, and proto keys."""

    rel = _display_path(path)
    try:
        raw = read_regular_utf8_text(path, label=rel)
    except FileNotFoundError:
        return None, [f"{rel}: file not found"]
    except (OSError, UnicodeDecodeError) as exc:
        return None, [f"{rel}: unable to read file: {exc}"]

    hygiene_errors = _validate_text_hygiene(raw, rel)
    if hygiene_errors:
        return None, hygiene_errors

    errors: list[str] = []

    def _validate_object_pairs(pairs: list[tuple[str, object]]) -> dict[str, object]:
        mapping: dict[str, object] = {}
        reported_dup: set[str] = set()
        reported_proto: set[str] = set()
        for key, value in pairs:
            if key in _FORBIDDEN_TS_KEYS and key not in reported_proto:
                errors.append(f"{rel}: forbidden JavaScript prototype key {key!r}")
                reported_proto.add(key)
            if key in mapping and key not in reported_dup:
                errors.append(f"{rel}: duplicate JSON key {key!r}")
                reported_dup.add(key)
            mapping[key] = value
        return mapping

    try:
        parsed: object = json.loads(
            raw,
            object_pairs_hook=_validate_object_pairs,
            parse_constant=_reject_non_standard_json_constant,
        )
    except json.JSONDecodeError as exc:
        return None, [f"{rel}: invalid JSON: {exc}"]
    except ValueError as exc:
        return None, [f"{rel}: {exc}"]

    if not isinstance(parsed, dict):
        errors.append(f"{rel}: root must be a JSON object")
        return None, errors
    data: dict[str, object] = {str(key): value for key, value in parsed.items()}
    return data, errors


def _extract_placeholders(text: str) -> tuple[Counter[str] | None, str | None]:
    """Parse format placeholders in ``text``, returning ``(counts, syntax_error)``."""

    counts: Counter[str] = Counter()
    try:
        for _, field_name, format_spec, conversion in _FORMATTER.parse(text):
            if field_name is None:
                continue
            token = field_name
            if conversion:
                token += f"!{conversion}"
            if format_spec:
                token += f":{format_spec}"
            counts[token] += 1
    except ValueError as exc:
        return None, str(exc)
    return counts, None


def _validate_base_placeholders(obj: object, rel: str, prefix: str = "") -> list[str]:
    """Validate format placeholder syntax across all strings in the base JSON tree."""

    errors: list[str] = []
    if isinstance(obj, dict):
        for key, value in obj.items():
            path_label = f"{prefix}.{key}" if prefix else str(key)
            errors.extend(_validate_base_placeholders(value, rel, path_label))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            errors.extend(_validate_base_placeholders(item, rel, f"{prefix}[{idx}]"))
    elif isinstance(obj, str):
        _, syntax_error = _extract_placeholders(obj)
        if syntax_error is not None:
            errors.append(f"{rel} [{prefix}]: invalid placeholder syntax: {syntax_error}")
    return errors


def _check_value_parity(
    rel: str,
    key: str,
    base_val: object,
    target_val: object,
) -> list[str]:
    """Compare leaf value types, list lengths, nested dicts, and placeholder sets."""

    errors: list[str] = []
    if type(target_val) is not type(base_val):
        errors.append(
            f"{rel} [{key}]: type mismatch expected={type(base_val).__name__} "
            f"got={type(target_val).__name__}"
        )
        return errors

    if isinstance(base_val, str) and isinstance(target_val, str):
        base_ph, _ = _extract_placeholders(base_val)
        target_ph, target_err = _extract_placeholders(target_val)
        if target_err is not None:
            errors.append(f"{rel} [{key}]: invalid placeholder syntax: {target_err}")
        elif base_ph is not None and target_ph is not None and base_ph != target_ph:
            errors.append(
                f"{rel} [{key}]: placeholder mismatch expected={dict(sorted(base_ph.items()))} "
                f"got={dict(sorted(target_ph.items()))}"
            )
    elif isinstance(base_val, list) and isinstance(target_val, list):
        if len(target_val) != len(base_val):
            errors.append(
                f"{rel} [{key}]: list length mismatch expected={len(base_val)} "
                f"got={len(target_val)}"
            )
            return errors
        for idx, (b_item, t_item) in enumerate(zip(base_val, target_val, strict=True)):
            errors.extend(_check_value_parity(rel, f"{key}[{idx}]", b_item, t_item))
    elif isinstance(base_val, dict) and isinstance(target_val, dict):
        errors.extend(_compare_mappings(rel, key, base_val, target_val))
    return errors


def _walk_mapping_parity(
    rel: str,
    prefix: str,
    base_obj: Mapping[str, object],
    target_obj: Mapping[str, object],
    missing: list[str],
    extra: list[str],
    errors: list[str],
) -> None:
    """Recursively compare two JSON objects, preserving empty dicts and dotted keys."""

    base_keys = set(base_obj)
    target_keys = set(target_obj)
    for key in sorted(base_keys - target_keys):
        missing.append(f"{prefix}.{key}" if prefix else key)
    for key in sorted(target_keys - base_keys):
        extra.append(f"{prefix}.{key}" if prefix else key)

    for key in sorted(base_keys & target_keys):
        child_path = f"{prefix}.{key}" if prefix else key
        base_val = base_obj[key]
        target_val = target_obj[key]
        if isinstance(base_val, dict) and isinstance(target_val, dict):
            _walk_mapping_parity(rel, child_path, base_val, target_val, missing, extra, errors)
        else:
            errors.extend(_check_value_parity(rel, child_path, base_val, target_val))


def _compare_mappings(
    rel: str,
    prefix: str,
    base_obj: Mapping[str, object],
    target_obj: Mapping[str, object],
) -> list[str]:
    """Compare two JSON dict trees for exact key, list, and placeholder parity."""

    missing: list[str] = []
    extra: list[str] = []
    value_errors: list[str] = []
    _walk_mapping_parity(rel, prefix, base_obj, target_obj, missing, extra, value_errors)

    errors: list[str] = []
    if missing:
        missing.sort()
        errors.append(f"{rel}: missing {len(missing)} keys (first: {missing[0]})")
    if extra:
        extra.sort()
        errors.append(f"{rel}: extra {len(extra)} keys (first: {extra[0]})")
    errors.extend(value_errors)
    return errors


def validate_json_tree_parity(base_path: Path, target_paths: Sequence[Path]) -> list[str]:
    """Return a list of key, list, or placeholder parity errors across locale JSON files."""

    base_data, base_errors = _load_json_object(base_path)
    if base_data is None:
        return base_errors

    errors = [*base_errors, *_validate_base_placeholders(base_data, _display_path(base_path))]

    for path in target_paths:
        if _same_path(path, base_path):
            continue
        target_data, target_errors = _load_json_object(path)
        errors.extend(target_errors)
        if target_data is None:
            continue
        errors.extend(_compare_mappings(_display_path(path), "", base_data, target_data))
    return errors


def _validate_hassfest_string(value: str, rel: str, path_label: str) -> list[str]:
    """Validate a single Hassfest leaf translation string."""

    errors: list[str] = []
    if not value.strip():
        errors.append(f"{rel} [{path_label}]: translation value must not be empty")
    if _QUOTED_PLACEHOLDER_RE.search(value):
        errors.append(f"{rel} [{path_label}]: quoted placeholder forbidden by Hassfest: {value!r}")
    _, syntax_error = _extract_placeholders(value)
    if syntax_error is not None:
        errors.append(f"{rel} [{path_label}]: invalid placeholder syntax: {syntax_error}")
    return errors


def _validate_hassfest_node(obj: object, rel: str, prefix: str = "") -> list[str]:
    """Recursively validate Hassfest keys and leaf values across nested dicts and lists."""

    errors: list[str] = []
    if isinstance(obj, dict):
        for key, value in obj.items():
            path_label = f"{prefix}.{key}" if prefix else str(key)
            if not isinstance(key, str) or not _HASSFEST_KEY_RE.fullmatch(key):
                errors.append(f"{rel} [{path_label}]: invalid Hassfest translation key {key!r}")
            errors.extend(_validate_hassfest_node(value, rel, path_label))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            errors.extend(_validate_hassfest_node(item, rel, f"{prefix}[{idx}]"))
    elif isinstance(obj, str):
        errors.extend(_validate_hassfest_string(obj, rel, prefix))
    else:
        errors.append(
            f"{rel} [{prefix}]: translation value must be a string, got {type(obj).__name__}"
        )
    return errors


def validate_hassfest_strings(paths: Sequence[Path]) -> list[str]:
    """Check ``strings.json`` / ``translations/*.json`` for Hassfest key and placeholder rules."""

    errors: list[str] = []
    for path in paths:
        data, load_errors = _load_json_object(path)
        errors.extend(load_errors)
        if data is None:
            continue
        errors.extend(_validate_hassfest_node(data, _display_path(path)))
    return errors


def _sync_text_file(path: Path, expected: str, *, check_only: bool) -> bool:
    """Compare ``path`` to ``expected`` and optionally update it; return True if already in sync."""

    return check_or_write_text(
        path,
        expected,
        check_only=check_only,
        label=_display_path(path),
        allow_invalid_utf8_drift=True,
    )


def sync_english_translation(*, check_only: bool = False) -> bool:
    """Sync ``translations/en.json`` from ``strings.json``; return True if already in sync."""

    expected = read_regular_utf8_text(STRINGS_PATH, label=_display_path(STRINGS_PATH))
    return _sync_text_file(EN_TRANSLATION_PATH, expected, check_only=check_only)


def _load_locale_catalogs() -> tuple[list[str], dict[str, dict[str, object]]]:
    """Load and validate all ``locale/*.json`` catalogs, ensuring ``en`` comes first."""

    paths = sorted(LOCALE_DIR.glob("*.json"))
    seen_codes: set[str] = set()
    for path in paths:
        code = path.stem.lower()
        if not _LOCALE_CODE_RE.fullmatch(code):
            raise ValueError(f"{_display_path(path)}: invalid locale code {path.stem!r}")
        if code in seen_codes:
            raise ValueError(f"Duplicate locale code {code!r} in {_display_path(LOCALE_DIR)}")
        seen_codes.add(code)

    catalogs: dict[str, dict[str, object]] = {}
    for path in paths:
        code = path.stem.lower()
        data, load_errors = _load_json_object(path)
        if data is None or load_errors:
            raise ValueError("; ".join(load_errors))
        catalogs[code] = data

    if "en" not in catalogs:
        raise ValueError(
            f"Missing required English locale file: {_display_path(LOCALE_DIR / 'en.json')}"
        )

    ordered_codes = ["en", *(code for code in sorted(catalogs) if code != "en")]
    return ordered_codes, catalogs


def generate_card_i18n_sources() -> dict[str, str]:
    """Render deterministic per-card TypeScript i18n modules from ``locale/*.json``."""

    ordered_codes, catalogs = _load_locale_catalogs()

    outputs: dict[str, str] = {}
    for section in CARD_I18N_SECTIONS:
        section_map: dict[str, dict[str, str]] = {}
        for code in ordered_codes:
            raw_sec = catalogs[code].get(section.section_key)
            if not isinstance(raw_sec, dict) or not all(
                isinstance(k, str) and isinstance(v, str) for k, v in raw_sec.items()
            ):
                raise ValueError(
                    f"locale/{code}.json section '{section.section_key}' must be a flat string map"
                )
            for key in raw_sec:
                _validate_ts_key(key, f"locale/{code}.json section '{section.section_key}'")
            if code != "en" and set(raw_sec) != set(section_map["en"]):
                raise ValueError(
                    f"locale/{code}.json section '{section.section_key}' "
                    "keys do not match locale/en.json"
                )
            section_map[code] = raw_sec

        lines = list(_CARD_I18N_HEADER)
        if section.module_stem == "common":
            locales_literal = ", ".join(json.dumps(c) for c in ordered_codes)
            lines.extend(
                [
                    f"export const SUPPORTED_CARD_LOCALES = [{locales_literal}] as const;",
                    "",
                    "export type CardLocale = (typeof SUPPORTED_CARD_LOCALES)[number];",
                    "",
                    "export type CardI18nCatalog<K extends string> = Readonly<",
                    "  Record<CardLocale, Readonly<Record<K, string>>>",
                    ">;",
                    "",
                ]
            )
        payload_json = dump_ts_json(section_map)
        lines.append(f"export const {section.export_name} = {payload_json} as const;")
        lines.append(f"export type {section.type_name} = keyof typeof {section.export_name}.en;")
        lines.append("")
        outputs[f"{section.module_stem}.ts"] = "\n".join(lines)

    return outputs


def _inspect_output_dir(output_dir: Path) -> bool:
    """Validate ``output_dir`` via ``lstat``; return True if present as a real directory."""

    rel = _display_path(output_dir)
    try:
        st = output_dir.lstat()
    except FileNotFoundError:
        return False
    if stat.S_ISLNK(st.st_mode):
        raise OSError(f"{rel}: is a symlink; expected a directory")
    if not stat.S_ISDIR(st.st_mode):
        raise OSError(f"{rel}: is not a directory")
    return True


def sync_card_i18n(*, check_only: bool = False) -> bool:
    """Sync ``frontend/src/generated/i18n/*.ts``; return True if already in sync."""

    expected_files = generate_card_i18n_sources()
    dir_exists = _inspect_output_dir(CARD_I18N_OUTPUT_DIR)
    in_sync = True

    for filename, expected_src in expected_files.items():
        if not _sync_text_file(
            CARD_I18N_OUTPUT_DIR / filename, expected_src, check_only=check_only
        ):
            in_sync = False

    if dir_exists:
        for existing in sorted(CARD_I18N_OUTPUT_DIR.glob("*.ts")):
            if existing.name not in expected_files and (
                existing.is_file() or existing.is_symlink()
            ):
                in_sync = False
                if not check_only:
                    existing.unlink()

    return in_sync


def _check_english_sync(*, check_only: bool) -> list[str]:
    """Validate ``strings.json`` before syncing ``translations/en.json``."""

    strings_data, strings_errors = _load_json_object(STRINGS_PATH)
    if strings_data is None or strings_errors:
        return strings_errors
    try:
        en_in_sync = sync_english_translation(check_only=check_only)
    except OSError as exc:
        return [f"{_display_path(EN_TRANSLATION_PATH)}: unable to sync file: {exc}"]
    if check_only and not en_in_sync:
        return ["translations/en.json is out of sync with strings.json (run `make i18n-sync`)"]
    return []


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for ``make i18n-sync`` and CI parity checks."""

    parser = build_check_parser(
        description="Sync English translation, generate per-card i18n modules, and validate locales.",
        check_help="Fail without modifying files if generated translation artifacts are out of sync.",
    )
    args = parser.parse_args(argv)

    errors = _check_english_sync(check_only=args.check)

    translation_files = sorted(TRANSLATIONS_DIR.glob("*.json"))
    locale_files = sorted(LOCALE_DIR.glob("*.json"))
    translation_codes = {p.stem for p in translation_files}
    locale_codes = {p.stem for p in locale_files}
    if translation_codes != locale_codes:
        errors.append(
            f"Locale code mismatch between translations/ ({sorted(translation_codes)}) "
            f"and locale/ ({sorted(locale_codes)})"
        )

    errors.extend(validate_json_tree_parity(STRINGS_PATH, translation_files))
    locale_parity_errors = validate_json_tree_parity(LOCALE_DIR / "en.json", locale_files)
    errors.extend(locale_parity_errors)
    errors.extend(validate_hassfest_strings([STRINGS_PATH, *translation_files]))

    if not locale_parity_errors:
        try:
            card_i18n_in_sync = sync_card_i18n(check_only=args.check)
        except (OSError, ValueError) as exc:
            errors.append(str(exc))
        else:
            if args.check and not card_i18n_in_sync:
                errors.append(
                    "frontend/src/generated/i18n/*.ts is out of sync with locale/*.json "
                    "(run `make i18n-sync`)"
                )

    unique_errors = list(dict.fromkeys(errors))
    if unique_errors:
        for err in unique_errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    print("i18n sync & parity check OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
