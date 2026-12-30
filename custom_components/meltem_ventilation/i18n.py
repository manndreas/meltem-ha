"""Lightweight zero-dependency JSON localization loader for Meltem runtime strings.

Home Assistant's native ``strings.json`` / ``translations/*.json`` handles config
flows, entity names/states, services, triggers, conditions, repairs, and
exceptions. This module centralizes runtime dashboard and frontend card texts
in ``locale/<lang>.json`` so Python builders and generated TypeScript card
catalogs share one single source of truth.
"""

from __future__ import annotations

import json
import math
from collections.abc import Mapping
from pathlib import Path
from types import MappingProxyType
from typing import Final, TypeIs

__all__ = [
    "DEFAULT_LOCALE",
    "SUPPORTED_LOCALES",
    "available_locales",
    "format_band",
    "format_int",
    "format_number",
    "format_percent",
    "format_unit",
    "normalize_language",
    "t",
    "t_list",
    "t_or",
    "t_section",
]

DEFAULT_LOCALE: Final = "en"
_LOCALE_DIR: Final = Path(__file__).resolve().parent / "locale"
_MISSING: Final = object()
_NON_FINITE_FALLBACK: Final = "—"
# Frontend-only card i18n sections compiled to TS modules by tools/sync_translations.py
# and never read at Python runtime (house_card & common_ui stay loaded for backend widgets).
_JS_ONLY_CARD_SECTIONS: Final[frozenset[str]] = frozenset(
    {
        "room_card",
        "cross_vent_card",
        "hrv_card",
        "climate_chart_card",
        "climate_matrix_card",
        "unit_settings_card",
        "schedule_card",
        "device_config_hub_card",
        "filter_maintenance_card",
        "system_health_card",
    }
)
_UNIT_I18N_KEYS: Final[Mapping[str, str]] = MappingProxyType(
    {
        "h": "format.unit_h",
        "min": "format.unit_min",
        "d": "format.unit_d",
        "s": "format.unit_s",
        "min/d": "format.unit_min_per_day",
        "s/d": "format.unit_s_per_day",
    }
)


def _freeze_value(value: object) -> object:
    """Recursively freeze parsed JSON containers so catalog reads are zero-copy and immutable."""

    if isinstance(value, dict):
        return MappingProxyType({k: _freeze_value(v) for k, v in value.items()})
    if isinstance(value, list):
        return tuple(_freeze_value(item) for item in value)
    return value


def _load_catalogs(locale_dir: Path = _LOCALE_DIR) -> Mapping[str, Mapping[str, object]]:
    catalogs: dict[str, Mapping[str, object]] = {}
    for path in sorted(locale_dir.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            catalogs[path.stem.lower().replace("_", "-")] = MappingProxyType(
                {k: _freeze_value(v) for k, v in data.items() if k not in _JS_ONLY_CARD_SECTIONS}
            )
    return MappingProxyType(catalogs)


# Loaded and deep-frozen once at import to avoid blocking file I/O on the HA event loop.
_CATALOGS: Final[Mapping[str, Mapping[str, object]]] = _load_catalogs()
SUPPORTED_LOCALES: Final[tuple[str, ...]] = (
    DEFAULT_LOCALE,
    *(code for code in sorted(_CATALOGS) if code != DEFAULT_LOCALE),
)


def available_locales() -> tuple[str, ...]:
    """Return supported runtime locale codes with ``en`` first."""

    return SUPPORTED_LOCALES


def normalize_language(language: str | None) -> str:
    """Normalize a Home Assistant language tag (e.g. ``de-AT``) to a loaded locale code."""

    if not isinstance(language, str):
        return DEFAULT_LOCALE
    if language in _CATALOGS:
        return language
    tag = language.strip().lower().replace("_", "-")
    while tag:
        if tag in _CATALOGS:
            return tag
        tag = tag.rpartition("-")[0]
    return DEFAULT_LOCALE


def _candidate_locales(language: str | None) -> tuple[str, ...]:
    lang = normalize_language(language)
    return (lang,) if lang == DEFAULT_LOCALE else (lang, DEFAULT_LOCALE)


def _lookup_node(code: str, key: str) -> object:
    node: object = _CATALOGS.get(code)
    for part in key.split("."):
        if not isinstance(node, Mapping) or part not in node:
            return _MISSING
        node = node[part]
    return node


def _is_str_tuple(value: object) -> TypeIs[tuple[str, ...]]:
    return isinstance(value, tuple) and all(isinstance(item, str) for item in value)


def _is_str_mapping(value: object) -> TypeIs[Mapping[str, object]]:
    return isinstance(value, Mapping) and all(isinstance(k, str) for k in value)


def t(language: str | None, key: str, /, **params: object) -> str:
    """Return localized string for dotted ``key`` with optional ``str.format`` parameters."""

    for code in _candidate_locales(language):
        value = _lookup_node(code, key)
        if isinstance(value, str):
            return value.format(**params) if params else value
    raise KeyError(f"Missing i18n string key: {key}")


def t_or(language: str | None, key: str, default: str, /, **params: object) -> str:
    """Return localized string for dotted ``key``, or ``default`` if key does not exist."""

    for code in _candidate_locales(language):
        value = _lookup_node(code, key)
        if isinstance(value, str):
            return value.format(**params) if params else value
    return default.format(**params) if params else default


def t_list(language: str | None, key: str) -> tuple[str, ...]:
    """Return a localized tuple of strings for dotted ``key``."""

    for code in _candidate_locales(language):
        value = _lookup_node(code, key)
        if _is_str_tuple(value):
            return value
    raise KeyError(f"Missing i18n string list key: {key}")


def t_section(language: str | None, key: str) -> Mapping[str, object]:
    """Return an immutable read-only localized mapping section for dotted ``key`` in O(1)."""

    for code in _candidate_locales(language):
        value = _lookup_node(code, key)
        if _is_str_mapping(value):
            return value
    raise KeyError(f"Missing i18n section key: {key}")


def _normalize_minus(text: str) -> str:
    """Replace a leading ASCII hyphen-minus with typographic minus ``−`` (U+2212)."""

    return f"−{text[1:]}" if text.startswith("-") else text


def format_number(value: float, language: str | None, *, decimals: int | None = None) -> str:
    """Format ``value`` with locale decimal mark and typographic minus, normalizing ``-0``."""

    if not math.isfinite(value):
        return _NON_FINITE_FALLBACK
    if decimals is not None:
        text = f"{value:.{decimals}f}"
        if text.startswith("-") and float(text) == 0.0:
            text = text[1:]
    else:
        rounded = round(value, 1)
        if rounded == 0.0:
            text = "0"
        else:
            text = f"{int(rounded)}" if rounded.is_integer() else f"{rounded:.1f}"
    text = _normalize_minus(text)
    sep = t(language, "format.decimal_sep")
    return text.replace(".", sep) if sep != "." else text


def format_int(value: float | int, language: str | None) -> str:
    """Format a rounded integer with locale thousands separator and typographic minus."""

    if not math.isfinite(value):
        return _NON_FINITE_FALLBACK
    grouped = _normalize_minus(f"{round(value):,}")
    sep = t(language, "format.thousands_sep")
    return grouped.replace(",", sep) if sep != "," else grouped


def format_band(
    low: float,
    high: float,
    language: str | None,
    *,
    decimals: int | None = None,
) -> str:
    """Format a localized ``low–high`` numeric corridor."""

    if not (math.isfinite(low) and math.isfinite(high)):
        return _NON_FINITE_FALLBACK
    lang = normalize_language(language)
    return (
        f"{format_number(low, lang, decimals=decimals)}–"
        f"{format_number(high, lang, decimals=decimals)}"
    )


def format_percent(language: str | None, value: int | float) -> str:
    """Format a percentage value using the locale's spacing convention."""

    return t(language, "format.percent", value=value)


def format_unit(
    value: float,
    unit: str | None,
    language: str | None,
    *,
    decimals: int | None = None,
) -> str:
    """Format ``value`` with an optional localized unit suffix."""

    if not math.isfinite(value):
        return _NON_FINITE_FALLBACK
    lang = normalize_language(language)
    if not unit:
        return format_number(value, lang, decimals=decimals)
    if unit == "%":
        return f"{format_number(value, lang, decimals=decimals)}{t(lang, 'format.percent_space')}%"
    num_str = (
        format_int(value, lang) if decimals == 0 else format_number(value, lang, decimals=decimals)
    )
    unit_key = _UNIT_I18N_KEYS.get(unit)
    localized_unit = t(lang, unit_key) if unit_key is not None else unit
    sep = t(lang, "format.percent_space") or " "
    return f"{num_str}{sep}{localized_unit}"
