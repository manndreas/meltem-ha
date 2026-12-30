"""Unit tests covering runtime i18n lookup and locale-aware numeric/unit formatters."""

from __future__ import annotations

import json
import math
from pathlib import Path
from types import MappingProxyType
from typing import cast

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


def test_t_and_t_or_lookup_formatting_and_fallback(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    assert i18n.t("en", "dashboard.view_overview") == "Overview"
    assert i18n.t("de", "dashboard.view_overview") == "Übersicht"
    assert i18n.t("en", "alerts.unit_error_title", unit="Living") == "Living: Device error"
    assert i18n.t_or("de", "dashboard.view_overview", "Fallback") == "Übersicht"
    assert (
        i18n.t_or("en", "alerts.unit_error_title", "Fallback {unit}", unit="Bath")
        == "Bath: Device error"
    )
    assert i18n.t_or("en", "does.not.exist", "Default label") == "Default label"
    assert i18n.t_or("de", "does.not.exist", "Fallback {name}", name="Unit 1") == "Fallback Unit 1"

    with pytest.raises(KeyError, match="Missing i18n string key"):
        i18n.t("en", "does.not.exist")
    with pytest.raises(KeyError, match="Missing i18n string key"):
        i18n.t("de", "dashboard")

    # Non-string leaf in non-default locale falls back to DEFAULT_LOCALE.
    (tmp_path / "en.json").write_text(
        json.dumps({"sec": {"only_en": "English {x}", "bad_type": 123}}),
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
    assert i18n.t_or("de", "sec.only_en", "unused", x=2) == "English 2"
    assert i18n.t_or("de", "sec.bad_type", "fallback") == "fallback"


def test_t_list_and_t_section_immutability_and_validation(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch
) -> None:
    format_en = i18n.t_section("en", "format")
    format_de = i18n.t_section("de", "format")
    assert isinstance(format_en, MappingProxyType)
    assert format_en["decimal_sep"] == "."
    assert format_de["decimal_sep"] == ","
    with pytest.raises(TypeError):
        cast(dict[str, object], format_en)["decimal_sep"] = ";"

    with pytest.raises(KeyError, match="Missing i18n section key"):
        i18n.t_section("en", "format.decimal_sep")
    with pytest.raises(KeyError, match="Missing i18n section key"):
        i18n.t_section("de", "does.not.exist")

    (tmp_path / "en.json").write_text(
        json.dumps(
            {
                "tips": {
                    "items": ["First", "Second"],
                    "only_en_list": ["Only EN"],
                    "mixed": ["ok", 42],
                    "nested": {"key": "value"},
                }
            }
        ),
        encoding="utf-8",
    )
    (tmp_path / "de.json").write_text(
        json.dumps(
            {
                "tips": {
                    "items": ["Erster", "Zweiter"],
                    "only_en_list": ["ok", 99],
                }
            }
        ),
        encoding="utf-8",
    )
    loaded = i18n._load_catalogs(tmp_path)
    monkeypatch.setattr(i18n, "_CATALOGS", loaded)

    assert i18n.t_list("en", "tips.items") == ("First", "Second")
    assert i18n.t_list("de", "tips.items") == ("Erster", "Zweiter")
    assert i18n.t_list("de", "tips.only_en_list") == ("Only EN",)
    assert i18n.t_section("de", "tips.nested") == MappingProxyType({"key": "value"})

    for bad_list_key in ("tips.mixed", "tips.nested", "tips.missing"):
        with pytest.raises(KeyError, match="Missing i18n string list key"):
            i18n.t_list("en", bad_list_key)
    with pytest.raises(KeyError, match="Missing i18n string list key"):
        i18n.t_list("de", "tips.mixed")

    # Non-string mapping keys are rejected by t_section.
    monkeypatch.setattr(
        i18n,
        "_CATALOGS",
        MappingProxyType({"en": MappingProxyType({"bad": MappingProxyType({1: "x"})})}),
    )
    with pytest.raises(KeyError, match="Missing i18n section key"):
        i18n.t_section("en", "bad")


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


def test_format_band_percent_and_unit() -> None:
    assert i18n.format_band(18.0, 22.5, "en") == "18–22.5"
    assert i18n.format_band(18.0, 22.5, "de") == "18–22,5"
    assert i18n.format_band(-2.5, 4.0, "de", decimals=1) == "−2,5–4,0"
    assert i18n.format_band(math.nan, 20.0, "en") == "—"
    assert i18n.format_band(20.0, math.inf, "de") == "—"

    # Backwards-compatible format_percent(language, value).
    assert i18n.format_percent("en", 65) == "65%"
    assert i18n.format_percent("de", 65) == "65\u00a0%"
    assert i18n.format_percent("de-AT", 42) == "42\u00a0%"
    assert i18n.format_percent(None, 15) == "15%"

    # format_unit across empty units, percentages, localized units, custom units, and decimals=0.
    assert i18n.format_unit(math.nan, "h", "en") == "—"
    assert i18n.format_unit(12.5, None, "de") == "12,5"
    assert i18n.format_unit(12.5, "", "en") == "12.5"
    assert i18n.format_unit(65, "%", "en") == "65%"
    assert i18n.format_unit(65, "%", "de") == "65\u00a0%"
    assert i18n.format_unit(65.4, "%", "de", decimals=1) == "65,4\u00a0%"
    assert i18n.format_unit(2.5, "h", "en") == "2.5 h"
    assert i18n.format_unit(2.5, "h", "de") == "2,5\u00a0Std."
    assert i18n.format_unit(1200, "h", "de", decimals=0) == "1.200\u00a0Std."
    assert i18n.format_unit(1200, "h", "en", decimals=0) == "1,200 h"
    assert i18n.format_unit(15, "min", "de") == "15\u00a0Min."
    assert i18n.format_unit(30, "d", "de") == "30\u00a0T."
    assert i18n.format_unit(45, "s", "de") == "45\u00a0s"
    assert i18n.format_unit(10, "min/d", "de") == "10\u00a0Min./T."
    assert i18n.format_unit(5, "s/d", "en") == "5 s/d"
    assert i18n.format_unit(42.5, "m³/h", "de", decimals=1) == "42,5\u00a0m³/h"
    assert i18n.format_unit(42.5, "m³/h", "en", decimals=1) == "42.5 m³/h"
