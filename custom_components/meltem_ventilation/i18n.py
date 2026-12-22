"""Lightweight zero-dependency JSON localization loader for Meltem runtime strings.

Home Assistant's native ``strings.json`` / ``translations/*.json`` handles config
flows, entity names/states, services, triggers, conditions, repairs, and
exceptions. This module centralizes runtime dashboard and frontend card texts
in ``locale/<lang>.json`` so Python builders and generated TypeScript card
catalogs share one single source of truth.
"""

from __future__ import annotations

import copy
import json
from pathlib import Path
from typing import Any, Final

DEFAULT_LOCALE: Final = "en"
_LOCALE_DIR: Final = Path(__file__).resolve().parent / "locale"
_MISSING: Final = object()


def _load_catalogs() -> dict[str, dict[str, Any]]:
    catalogs: dict[str, dict[str, Any]] = {}
    for path in sorted(_LOCALE_DIR.glob("*.json")):
        data = json.loads(path.read_text(encoding="utf-8"))
        if isinstance(data, dict):
            catalogs[path.stem.lower()] = data
    return catalogs


# Loaded once at import to avoid blocking file I/O on the HA event loop.
_CATALOGS: Final[dict[str, dict[str, Any]]] = _load_catalogs()
SUPPORTED_LOCALES: Final[tuple[str, ...]] = (
    DEFAULT_LOCALE,
    *(code for code in sorted(_CATALOGS) if code != DEFAULT_LOCALE),
)


def available_locales() -> tuple[str, ...]:
    """Return supported runtime locale codes with ``en`` first."""

    return SUPPORTED_LOCALES


def normalize_language(language: str | None) -> str:
    """Normalize a Home Assistant language tag (e.g. ``de-AT``) to a loaded locale code."""

    if not language:
        return DEFAULT_LOCALE
    base = str(language).strip().lower().replace("_", "-").split("-", maxsplit=1)[0]
    return base if base in _CATALOGS else DEFAULT_LOCALE


def _resolve_raw(language: str | None, key: str) -> Any:
    lang = normalize_language(language)
    for code in (lang, DEFAULT_LOCALE):
        node: Any = _CATALOGS.get(code)
        for part in key.split("."):
            if not isinstance(node, dict) or part not in node:
                node = _MISSING
                break
            node = node[part]
        if node is not _MISSING:
            return node
    return _MISSING


def t(language: str | None, key: str, /, **params: Any) -> str:
    """Return localized string for dotted ``key`` with optional ``str.format`` parameters."""

    value = _resolve_raw(language, key)
    if not isinstance(value, str):
        raise KeyError(f"Missing i18n string key: {key}")
    return value.format(**params) if params else value


def t_or(language: str | None, key: str, default: str, /, **params: Any) -> str:
    """Return localized string for dotted ``key``, or ``default`` if key does not exist."""

    value = _resolve_raw(language, key)
    text = value if isinstance(value, str) else default
    return text.format(**params) if params else text


def t_section(language: str | None, key: str) -> dict[str, Any]:
    """Return a defensive copy of a localized mapping section for dotted ``key``."""

    value = _resolve_raw(language, key)
    if not isinstance(value, dict):
        raise KeyError(f"Missing i18n section key: {key}")
    return copy.deepcopy(value)


def format_number(value: float, language: str | None, *, decimals: int | None = None) -> str:
    """Format ``value`` with the locale decimal mark, dropping trailing ``.0`` when unfixed."""

    if decimals is not None:
        text = f"{value:.{decimals}f}"
    else:
        rounded = round(value, 1)
        text = f"{int(rounded)}" if rounded.is_integer() else f"{rounded:.1f}"
    sep = t(language, "format.decimal_sep")
    return text.replace(".", sep) if sep != "." else text
