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
from typing import Final

__all__ = [
    "DEFAULT_LOCALE",
    "SUPPORTED_LOCALES",
    "available_locales",
    "format_int",
    "format_number",
    "format_percent",
    "normalize_language",
    "t",
]

DEFAULT_LOCALE: Final = "en"
_LOCALE_DIR: Final = Path(__file__).resolve().parent / "locale"
_MISSING: Final = object()
_NON_FINITE_FALLBACK: Final = "—"
# Frontend-only card i18n sections compiled to TS modules by tools/sync_translations.py
# and never read at Python runtime (house_card & common_ui stay loaded for backend widgets).
_JS_ONLY_CARD_SECTIONS: Final[frozenset[str]] = frozenset(
    {
        "errors_ui",
        "strategy_ui",
        "card_meta",
        "room_card",
        "cross_vent_card",
        "hrv_card",
        "climate_chart_card",
        "climate_matrix_card",
        "unit_settings_card",
        "schedule_card",
        "device_config_hub_card",
        "integration_settings_card",
        "filter_maintenance_card",
        "system_health_card",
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


def t(language: str | None, key: str, /, **params: object) -> str:
    """Return localized string for dotted ``key`` with optional ``str.format`` parameters."""

    for code in _candidate_locales(language):
        value = _lookup_node(code, key)
        if isinstance(value, str):
            return value.format(**params) if params else value
    raise KeyError(f"Missing i18n string key: {key}")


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


def format_percent(language: str | None, value: int | float) -> str:
    """Format a percentage value using the locale's spacing convention."""

    return t(language, "format.percent", value=value)
