"""Unit tests covering runtime i18n lookup and locale-aware numeric/unit formatters."""

from __future__ import annotations

import json
import math
from pathlib import Path

import pytest

from custom_components.meltem_ventilation import i18n


def test_locale_catalog_metadata_and_normalization() -> None:
    assert i18n.DEFAULT_LOCALE == "en"
    assert i18n.available_locales() == ("en", "de")
    assert i18n.SUPPORTED_LOCALES == ("en", "de")

    assert i18n.normalize_language(None) == "en"
    assert i18n.normalize_language("") == "en"
    assert i18n.normalize_language("   ") == "en"
    assert i18n.normalize_language("en") == "en"
    assert i18n.normalize_language("de") == "de"
    assert i18n.normalize_language("DE") == "de"
    assert i18n.normalize_language(" de_AT ") == "de"
    assert i18n.normalize_language("de-Latn-DE") == "de"
    assert i18n.normalize_language("fr-FR") == "en"


def test_t_lookup_formatting_and_fallback(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    assert i18n.t("en", "dashboard.view_overview") == "Overview"
    assert i18n.t("de", "dashboard.view_overview") == "Übersicht"
    assert i18n.t("en", "alerts.unit_error_title", unit="Living") == "Living: Device error"

    with pytest.raises(KeyError, match="Missing i18n string key"):
        i18n.t("en", "does.not.exist")
    with pytest.raises(KeyError, match="Missing i18n string key"):
        i18n.t("de", "dashboard")

    # Non-string leaf in non-default locale falls back to DEFAULT_LOCALE.
    (tmp_path / "en.json").write_text(
        json.dumps({"sec": {"only_en": "English {x}", "bad_type": 123, "items": ["a", "b"]}}),
        encoding="utf-8",
    )
    (tmp_path / "de.json").write_text(
        json.dumps({"sec": {"only_en": None}}),
        encoding="utf-8",
    )
    (tmp_path / "ignored.json").write_text(json.dumps(["not", "a", "mapping"]), encoding="utf-8")
    loaded = i18n._load_catalogs(tmp_path)
    assert set(loaded) == {"en", "de"}
    monkeypatch.setattr(i18n, "_CATALOGS", loaded)

    assert i18n.t("de", "sec.only_en", x=1) == "English 1"
    with pytest.raises(KeyError, match="Missing i18n string key"):
        i18n.t("de", "sec.bad_type")


def test_format_number_and_format_int() -> None:
    # Default 1-decimal rounding, integer elision, -0 normalization, typographic minus.
    assert i18n.format_number(12.0, "en") == "12"
    assert i18n.format_number(12.34, "en") == "12.3"
    assert i18n.format_number(12.34, "de") == "12,3"
    assert i18n.format_number(-12.34, "de") == "−12,3"
    assert i18n.format_number(-12.0, "en") == "−12"
    assert i18n.format_number(-0.01, "en") == "0"
    assert i18n.format_number(-0.0, "de") == "0"

    # Explicit decimal precision, including negative zero and non-zero negative values.
    assert i18n.format_number(12.345, "en", decimals=2) == "12.35"
    assert i18n.format_number(12.345, "de", decimals=2) == "12,35"
    assert i18n.format_number(-0.001, "en", decimals=2) == "0.00"
    assert i18n.format_number(-0.001, "de", decimals=2) == "0,00"
    assert i18n.format_number(-5.25, "en", decimals=2) == "−5.25"
    assert i18n.format_number(5.0, "de", decimals=0) == "5"

    # Non-finite values degrade to em-dash.
    for bad in (math.nan, math.inf, -math.inf):
        assert i18n.format_number(bad, "en") == "—"
        assert i18n.format_number(bad, "de", decimals=1) == "—"
        assert i18n.format_int(bad, "en") == "—"
        assert i18n.format_int(bad, "de") == "—"

    # Integer grouping and typographic minus.
    assert i18n.format_int(0, "en") == "0"
    assert i18n.format_int(-0.1, "de") == "0"
    assert i18n.format_int(12345, "en") == "12,345"
    assert i18n.format_int(12345, "de") == "12.345"
    assert i18n.format_int(-12345.4, "en") == "−12,345"
    assert i18n.format_int(-12345.4, "de") == "−12.345"


def test_format_percent() -> None:
    assert i18n.format_percent("en", 65) == "65%"
    assert i18n.format_percent("de", 65) == "65\u00a0%"
    assert i18n.format_percent("de-AT", 42) == "42\u00a0%"
    assert i18n.format_percent(None, 15) == "15%"
