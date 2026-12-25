#!/usr/bin/env python3
"""Synchronize ``translations/en.json``, generate per-card ``i18n/*.ts``, and validate locales.

Ensures:
- ``translations/en.json`` is generated deterministically from ``strings.json``
- ``frontend/src/generated/i18n/*.ts`` modules are generated deterministically from
  the frontend card sections in ``locale/*.json`` so each card's lazy chunk bundles
  only its own translations plus shared ``common_ui`` strings
- Every ``translations/*.json`` and ``locale/*.json`` shares identical key trees,
  list lengths, and ``{placeholder}`` token sets with EN
- Hassfest string rules (valid lowercase translation keys and no quoted
  ``'{placeholder}'`` / ``"{placeholder}"`` tokens) hold across all translation files.
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from collections import Counter
from pathlib import Path
from typing import Any, Final

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
COMPONENT_DIR: Final = REPO_ROOT / "custom_components" / "meltem_ventilation"
STRINGS_PATH: Final = COMPONENT_DIR / "strings.json"
EN_TRANSLATION_PATH: Final = COMPONENT_DIR / "translations" / "en.json"
TRANSLATIONS_DIR: Final = COMPONENT_DIR / "translations"
LOCALE_DIR: Final = COMPONENT_DIR / "locale"
CARD_I18N_OUTPUT_DIR: Final = REPO_ROOT / "frontend" / "src" / "generated" / "i18n"

_PLACEHOLDER_RE: Final = re.compile(r"\{([a-zA-Z0-9_]+(?::[^}]+)?)\}")
_QUOTED_PLACEHOLDER_RE: Final = re.compile(r"""['"]\{[a-zA-Z0-9_]+(?::[^}]+)?\}['"]""")
_HASSFEST_KEY_RE: Final = re.compile(r"^[a-z0-9](?:[a-z0-9_-]*[a-z0-9])?$")

# (locale JSON section key, output TS module stem, TypeScript const export name, TypeScript key type name)
CARD_I18N_SECTIONS: Final[tuple[tuple[str, str, str, str], ...]] = (
    ("common_ui", "common", "COMMON_UI_I18N", "CommonUiI18nKey"),
    ("room_card", "room", "ROOM_CARD_I18N", "RoomCardI18nKey"),
    ("house_card", "house", "HOUSE_CARD_I18N", "HouseCardI18nKey"),
    ("cross_vent_card", "cross_vent", "CROSS_VENT_CARD_I18N", "CrossVentCardI18nKey"),
    ("hrv_card", "hrv", "HRV_CARD_I18N", "HrvCardI18nKey"),
    ("climate_chart_card", "climate_chart", "CLIMATE_CHART_CARD_I18N", "ClimateChartCardI18nKey"),
    (
        "climate_matrix_card",
        "climate_matrix",
        "CLIMATE_MATRIX_CARD_I18N",
        "ClimateMatrixCardI18nKey",
    ),
    ("unit_settings_card", "unit_settings", "UNIT_SETTINGS_CARD_I18N", "UnitSettingsCardI18nKey"),
    (
        "filter_maintenance_card",
        "filter_maintenance",
        "FILTER_MAINTENANCE_CARD_I18N",
        "FilterMaintenanceCardI18nKey",
    ),
    ("system_health_card", "system_health", "SYSTEM_HEALTH_CARD_I18N", "SystemHealthCardI18nKey"),
)


def _flatten_leaves(obj: Any, prefix: str = "") -> dict[str, Any]:
    """Flatten nested JSON dicts into dotted leaf paths, preserving strings and lists."""

    out: dict[str, Any] = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            key = f"{prefix}.{k}" if prefix else str(k)
            if isinstance(v, dict):
                out.update(_flatten_leaves(v, key))
            else:
                out[key] = v
    return out


def _check_value_parity(
    rel: Path,
    key: str,
    base_val: Any,
    target_val: Any,
) -> list[str]:
    """Compare leaf value types, list lengths, and placeholder sets."""

    errors: list[str] = []
    if type(target_val) is not type(base_val):
        errors.append(
            f"{rel} [{key}]: type mismatch expected={type(base_val).__name__} "
            f"got={type(target_val).__name__}"
        )
        return errors

    if isinstance(base_val, str):
        base_ph = Counter(_PLACEHOLDER_RE.findall(base_val))
        target_ph = Counter(_PLACEHOLDER_RE.findall(target_val))
        if base_ph != target_ph:
            errors.append(
                f"{rel} [{key}]: placeholder mismatch expected={dict(sorted(base_ph.items()))} "
                f"got={dict(sorted(target_ph.items()))}"
            )
    elif isinstance(base_val, list):
        if len(target_val) != len(base_val):
            errors.append(
                f"{rel} [{key}]: list length mismatch expected={len(base_val)} "
                f"got={len(target_val)}"
            )
            return errors
        for idx, (b_item, t_item) in enumerate(zip(base_val, target_val, strict=True)):
            if isinstance(b_item, dict) and isinstance(t_item, dict):
                errors.extend(_compare_mappings(rel, f"{key}[{idx}]", b_item, t_item))
            else:
                errors.extend(_check_value_parity(rel, f"{key}[{idx}]", b_item, t_item))
    return errors


def _compare_mappings(
    rel: Path,
    prefix: str,
    base_obj: dict[str, Any],
    target_obj: dict[str, Any],
) -> list[str]:
    """Compare two JSON dict trees for exact key, list, and placeholder parity."""

    base_flat = _flatten_leaves(base_obj, prefix)
    target_flat = _flatten_leaves(target_obj, prefix)
    base_keys = set(base_flat)
    target_keys = set(target_flat)
    errors: list[str] = []

    missing = sorted(base_keys - target_keys)
    extra = sorted(target_keys - base_keys)
    if missing:
        errors.append(f"{rel}: missing {len(missing)} keys (first: {missing[0]})")
    if extra:
        errors.append(f"{rel}: extra {len(extra)} keys (first: {extra[0]})")

    for key in sorted(base_keys & target_keys):
        errors.extend(_check_value_parity(rel, key, base_flat[key], target_flat[key]))
    return errors


def _display_path(path: Path) -> Path:
    try:
        return path.relative_to(REPO_ROOT)
    except ValueError:
        return Path(path.name)


def validate_json_tree_parity(base_path: Path, target_paths: list[Path]) -> list[str]:
    """Return a list of key, list, or placeholder parity errors across locale JSON files."""

    base_data = json.loads(base_path.read_text(encoding="utf-8"))
    if not isinstance(base_data, dict):
        return [f"{_display_path(base_path)}: root must be a JSON object"]
    errors: list[str] = []

    for path in target_paths:
        if path == base_path:
            continue
        target_data = json.loads(path.read_text(encoding="utf-8"))
        rel = _display_path(path)
        if not isinstance(target_data, dict):
            errors.append(f"{rel}: root must be a JSON object")
            continue
        errors.extend(_compare_mappings(rel, "", base_data, target_data))
    return errors


def _validate_hassfest_keys(obj: Any, rel: Path, prefix: str = "") -> list[str]:
    """Validate that every JSON object key complies with Hassfest key naming rules."""

    errors: list[str] = []
    if isinstance(obj, dict):
        for key, value in obj.items():
            path_label = f"{prefix}.{key}" if prefix else str(key)
            if not isinstance(key, str) or not _HASSFEST_KEY_RE.fullmatch(key):
                errors.append(f"{rel} [{path_label}]: invalid Hassfest translation key {key!r}")
            errors.extend(_validate_hassfest_keys(value, rel, path_label))
    elif isinstance(obj, list):
        for idx, item in enumerate(obj):
            errors.extend(_validate_hassfest_keys(item, rel, f"{prefix}[{idx}]"))
    return errors


def validate_hassfest_strings(paths: list[Path]) -> list[str]:
    """Check ``strings.json`` / ``translations/*.json`` for Hassfest key and placeholder rules."""

    errors: list[str] = []
    for path in paths:
        data = json.loads(path.read_text(encoding="utf-8"))
        rel = _display_path(path)
        errors.extend(_validate_hassfest_keys(data, rel))
        for key, value in _flatten_leaves(data).items():
            if isinstance(value, str) and _QUOTED_PLACEHOLDER_RE.search(value):
                errors.append(f"{rel} [{key}]: quoted placeholder forbidden by Hassfest: {value!r}")
    return errors


def _sync_text_file(path: Path, expected: str, *, check_only: bool) -> bool:
    """Compare ``path`` to ``expected`` and optionally update it; return True if already in sync."""

    current = path.read_text(encoding="utf-8") if path.is_file() else ""
    if current == expected:
        return True
    if not check_only:
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(expected, encoding="utf-8")
    return False


def sync_english_translation(*, check_only: bool = False) -> bool:
    """Sync ``translations/en.json`` from ``strings.json``; return True if already in sync."""

    return _sync_text_file(
        EN_TRANSLATION_PATH, STRINGS_PATH.read_text(encoding="utf-8"), check_only=check_only
    )


def generate_card_i18n_sources() -> dict[str, str]:
    """Render deterministic per-card TypeScript i18n modules from ``locale/*.json``."""

    locale_paths = sorted(LOCALE_DIR.glob("*.json"))
    ordered_codes = ["en", *(p.stem.lower() for p in locale_paths if p.stem.lower() != "en")]
    catalogs: dict[str, dict[str, Any]] = {
        p.stem.lower(): json.loads(p.read_text(encoding="utf-8")) for p in locale_paths
    }

    header = [
        "/**",
        " * AUTO-GENERATED from `custom_components/meltem_ventilation/locale/*.json`.",
        " *",
        " * Do NOT edit by hand — run `python3 tools/sync_translations.py` (or `make i18n-sync`).",
        " */",
        "",
    ]

    outputs: dict[str, str] = {}
    for section_key, module_stem, export_name, type_name in CARD_I18N_SECTIONS:
        section_map: dict[str, dict[str, str]] = {}
        for code in ordered_codes:
            raw_sec = catalogs[code].get(section_key)
            if not isinstance(raw_sec, dict) or not all(
                isinstance(k, str) and isinstance(v, str) for k, v in raw_sec.items()
            ):
                raise ValueError(
                    f"locale/{code}.json section '{section_key}' must be a flat string map"
                )
            section_map[code] = raw_sec

        lines = list(header)
        if module_stem == "common":
            lines.extend(
                [
                    f"export type CardLocale = {' | '.join(json.dumps(c) for c in ordered_codes)};",
                    "",
                    "export type CardI18nCatalog<K extends string> = Readonly<",
                    "  Record<CardLocale, Readonly<Record<K, string>>>",
                    ">;",
                    "",
                ]
            )
        payload_json = json.dumps(section_map, ensure_ascii=False, indent=2)
        lines.append(f"export const {export_name} = {payload_json} as const;")
        lines.append(f"export type {type_name} = keyof typeof {export_name}.en;")
        lines.append("")
        outputs[f"{module_stem}.ts"] = "\n".join(lines)

    return outputs


def sync_card_i18n(*, check_only: bool = False) -> bool:
    """Sync ``frontend/src/generated/i18n/*.ts``; return True if already in sync."""

    expected_files = generate_card_i18n_sources()
    in_sync = True

    for filename, expected_src in expected_files.items():
        if not _sync_text_file(
            CARD_I18N_OUTPUT_DIR / filename, expected_src, check_only=check_only
        ):
            in_sync = False

    if CARD_I18N_OUTPUT_DIR.is_dir():
        for existing in sorted(CARD_I18N_OUTPUT_DIR.glob("*.ts")):
            if existing.name not in expected_files:
                in_sync = False
                if not check_only:
                    existing.unlink()

    return in_sync


def main(argv: list[str] | None = None) -> int:
    """CLI entrypoint for ``make i18n-sync`` and CI parity checks."""

    parser = argparse.ArgumentParser(
        description="Sync English translation, generate per-card i18n modules, and validate locales."
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Fail without modifying files if generated translation artifacts are out of sync.",
    )
    args = parser.parse_args(argv)

    en_in_sync = sync_english_translation(check_only=args.check)
    card_i18n_in_sync = sync_card_i18n(check_only=args.check)
    errors: list[str] = []
    if args.check and not en_in_sync:
        errors.append(
            "translations/en.json is out of sync with strings.json (run `make i18n-sync`)"
        )
    if args.check and not card_i18n_in_sync:
        errors.append(
            "frontend/src/generated/i18n/*.ts is out of sync with locale/*.json "
            "(run `make i18n-sync`)"
        )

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
    errors.extend(validate_json_tree_parity(LOCALE_DIR / "en.json", locale_files))
    errors.extend(validate_hassfest_strings([STRINGS_PATH, *translation_files]))

    if errors:
        for err in errors:
            print(f"ERROR: {err}", file=sys.stderr)
        return 1
    print("i18n sync & parity check OK")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
