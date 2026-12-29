"""Tests for curated Meltem filter and maintenance reference facts."""

from __future__ import annotations

from dataclasses import FrozenInstanceError

import pytest

from custom_components.meltem_ventilation.const import MODEL_PROFILES
from custom_components.meltem_ventilation.reference_facts import (
    FILTER_CHANGE_INTERVAL_DIN_DAYS,
    FILTER_CHANGE_MAX_DAYS,
    MELTEM_SHOP_BASE_URL,
    REFERENCE_FILTERS_BY_ARTICLE,
    SERIES_MAINTENANCE_GUIDES,
    SERIES_ORDER,
    ReferenceFilterSpec,
    SeriesMaintenanceGuide,
    UnitSeries,
    filter_by_article_number,
    filter_shop_search_url,
    filters_for_profile,
    filters_for_series,
    maintenance_guide_for_series,
    maintenance_guides_for_profiles,
    unit_series_for_profile,
)


class TestReferenceConstantsAndImmutability:
    def test_change_interval_constants(self) -> None:
        assert FILTER_CHANGE_INTERVAL_DIN_DAYS == 182
        assert FILTER_CHANGE_MAX_DAYS == 365
        assert MELTEM_SHOP_BASE_URL == "https://shop.meltem.com"
        assert filter_shop_search_url("200335") == "https://shop.meltem.com/search?q=200335"

    def test_mappings_and_dataclasses_are_immutable(self) -> None:
        assert SERIES_ORDER == ("m_wrg_ii", "m_wrg_s")
        assert tuple(SERIES_MAINTENANCE_GUIDES) == SERIES_ORDER

        guide = maintenance_guide_for_series("m_wrg_ii")
        spec = guide.filters[0]

        with pytest.raises(FrozenInstanceError):
            guide.series_label = "other"  # type: ignore[misc]

        with pytest.raises(FrozenInstanceError):
            spec.article_number = "000000"  # type: ignore[misc]

        with pytest.raises(TypeError):
            SERIES_MAINTENANCE_GUIDES["m_wrg_ii"] = guide  # type: ignore[index]

        with pytest.raises(TypeError):
            REFERENCE_FILTERS_BY_ARTICLE["999999"] = spec  # type: ignore[index]


class TestProfileMapping:
    @pytest.mark.parametrize("profile", MODEL_PROFILES)
    def test_every_model_profile_maps_to_expected_series_and_filters(self, profile: str) -> None:
        expected_series: UnitSeries = "m_wrg_s" if profile.startswith("s_") else "m_wrg_ii"

        assert unit_series_for_profile(profile) == expected_series
        assert filters_for_profile(profile) == filters_for_series(expected_series)
        assert maintenance_guides_for_profiles([profile]) == (
            maintenance_guide_for_series(expected_series),
        )

    @pytest.mark.parametrize(
        ("profile", "expected_series"),
        [
            ("s_plain", "m_wrg_s"),
            ("s_f", "m_wrg_s"),
            ("s_fc", "m_wrg_s"),
            ("ii_plain", "m_wrg_ii"),
            ("ii_f", "m_wrg_ii"),
            ("ii_fc", "m_wrg_ii"),
            ("ii_fc_voc", "m_wrg_ii"),
            ("s_custom", "m_wrg_s"),
            ("unknown_profile", "m_wrg_ii"),
            ("", "m_wrg_ii"),
        ],
    )
    def test_unit_series_for_profile_explicit_and_fallback_cases(
        self, profile: str, expected_series: UnitSeries
    ) -> None:
        assert unit_series_for_profile(profile) == expected_series


class TestFilterCatalogAndMaintenanceGuides:
    def test_m_wrg_ii_maintenance_guide_and_filters(self) -> None:
        guide = maintenance_guide_for_series("m_wrg_ii")

        assert guide == SeriesMaintenanceGuide(
            series="m_wrg_ii",
            series_label="M-WRG-II",
            filters=(
                ReferenceFilterSpec(
                    article_number="200335",
                    filter_type="M-WRG-II FA",
                    position="outdoor",
                    filter_class="ISO ePM1 60% (F7)",
                    standard=True,
                    end_disc_color="turquoise",
                    note_key="outdoor_standard",
                    shop_url="https://shop.meltem.com/search?q=200335",
                ),
                ReferenceFilterSpec(
                    article_number="200191",
                    filter_type="M-WRG-II FK",
                    position="outdoor",
                    filter_class="ISO ePM2.5 55% (F7)",
                    standard=False,
                    end_disc_color="turquoise",
                    note_key="outdoor_carbon",
                    shop_url="https://shop.meltem.com/search?q=200191",
                ),
                ReferenceFilterSpec(
                    article_number="200267",
                    filter_type="M-WRG-II FS",
                    position="extract",
                    filter_class="ISO Coarse 60% (G4)",
                    standard=True,
                    end_disc_color="yellow",
                    note_key="extract_standard",
                    shop_url="https://shop.meltem.com/search?q=200267",
                ),
            ),
            recommended_kit_articles="200335 + 200267",
            heat_exchanger_vacuum_allowed=True,
            flaps_block_when_powered=False,
            legacy_soiling_monitor_possible=False,
            shop_url="https://shop.meltem.com/m-wrg-ii-ersatzfilter",
        )
        assert filters_for_series("m_wrg_ii") == guide.filters

    def test_m_wrg_s_maintenance_guide_and_filters(self) -> None:
        guide = maintenance_guide_for_series("m_wrg_s")

        assert guide == SeriesMaintenanceGuide(
            series="m_wrg_s",
            series_label="M-WRG-S / M-WRG-K",
            filters=(
                ReferenceFilterSpec(
                    article_number="200095",
                    filter_type="M-WRG-FS",
                    position="both",
                    filter_class="ISO ePM10 65% (G4)",
                    standard=True,
                    end_disc_color=None,
                    note_key="s_standard_both",
                    shop_url="https://shop.meltem.com/search?q=200095",
                ),
                ReferenceFilterSpec(
                    article_number="200350",
                    filter_type="M-WRG-FA",
                    position="outdoor",
                    filter_class="ISO ePM1 60% (F7)",
                    standard=False,
                    end_disc_color=None,
                    note_key="s_outdoor_allergy",
                    shop_url="https://shop.meltem.com/search?q=200350",
                ),
                ReferenceFilterSpec(
                    article_number="200106",
                    filter_type="M-WRG-FK",
                    position="outdoor",
                    filter_class="ISO ePM10 60% (M6)",
                    standard=False,
                    end_disc_color=None,
                    note_key="s_outdoor_carbon",
                    shop_url="https://shop.meltem.com/search?q=200106",
                ),
            ),
            recommended_kit_articles="200095",
            heat_exchanger_vacuum_allowed=False,
            flaps_block_when_powered=True,
            legacy_soiling_monitor_possible=True,
            shop_url="https://shop.meltem.com/m-wrg-ersatzfilter",
        )
        assert filters_for_series("m_wrg_s") == guide.filters

    def test_all_shop_urls_use_official_meltem_shop_origin(self) -> None:
        for guide in SERIES_MAINTENANCE_GUIDES.values():
            assert guide.shop_url.startswith("https://shop.meltem.com/")
            for spec in guide.filters:
                assert spec.shop_url == f"https://shop.meltem.com/search?q={spec.article_number}"
                assert spec.shop_url.startswith("https://shop.meltem.com/")

    def test_catalog_contains_all_six_unique_article_numbers(self) -> None:
        all_specs = filters_for_series("m_wrg_ii") + filters_for_series("m_wrg_s")
        assert len(all_specs) == 6
        assert len(REFERENCE_FILTERS_BY_ARTICLE) == 6
        assert {spec.article_number for spec in all_specs} == {
            "200335",
            "200191",
            "200267",
            "200095",
            "200350",
            "200106",
        }
        assert len({spec.note_key for spec in all_specs}) == 6

    @pytest.mark.parametrize(
        (
            "article_number",
            "expected_type",
            "expected_position",
            "expected_class",
            "expected_standard",
            "expected_color",
            "expected_note_key",
        ),
        [
            (
                "200335",
                "M-WRG-II FA",
                "outdoor",
                "ISO ePM1 60% (F7)",
                True,
                "turquoise",
                "outdoor_standard",
            ),
            (
                "200191",
                "M-WRG-II FK",
                "outdoor",
                "ISO ePM2.5 55% (F7)",
                False,
                "turquoise",
                "outdoor_carbon",
            ),
            (
                "200267",
                "M-WRG-II FS",
                "extract",
                "ISO Coarse 60% (G4)",
                True,
                "yellow",
                "extract_standard",
            ),
            (
                "200095",
                "M-WRG-FS",
                "both",
                "ISO ePM10 65% (G4)",
                True,
                None,
                "s_standard_both",
            ),
            (
                "200350",
                "M-WRG-FA",
                "outdoor",
                "ISO ePM1 60% (F7)",
                False,
                None,
                "s_outdoor_allergy",
            ),
            (
                "200106",
                "M-WRG-FK",
                "outdoor",
                "ISO ePM10 60% (M6)",
                False,
                None,
                "s_outdoor_carbon",
            ),
        ],
    )
    def test_filter_by_article_number_returns_exact_spec(
        self,
        article_number: str,
        expected_type: str,
        expected_position: str,
        expected_class: str,
        expected_standard: bool,
        expected_color: str | None,
        expected_note_key: str,
    ) -> None:
        spec = filter_by_article_number(article_number)

        assert spec is not None
        assert spec.article_number == article_number
        assert spec.filter_type == expected_type
        assert spec.position == expected_position
        assert spec.filter_class == expected_class
        assert spec.standard is expected_standard
        assert spec.end_disc_color == expected_color
        assert spec.note_key == expected_note_key

    @pytest.mark.parametrize(
        "article_number",
        ["", " ", "200335 ", " 200335", "999999", "M-WRG-II FA"],
    )
    def test_filter_by_article_number_returns_none_for_unknown_values(
        self, article_number: str
    ) -> None:
        assert filter_by_article_number(article_number) is None


class TestMaintenanceGuidesForProfiles:
    def test_empty_profiles_returns_empty_tuple(self) -> None:
        assert maintenance_guides_for_profiles(()) == ()
        assert maintenance_guides_for_profiles(iter(())) == ()

    def test_single_series_deduplicates_profiles(self) -> None:
        assert maintenance_guides_for_profiles(["ii_plain", "ii_f", "ii_fc", "ii_fc_voc"]) == (
            maintenance_guide_for_series("m_wrg_ii"),
        )
        assert maintenance_guides_for_profiles(["s_plain", "s_f", "s_fc", "s_plain"]) == (
            maintenance_guide_for_series("m_wrg_s"),
        )

    def test_mixed_series_orders_m_wrg_ii_before_m_wrg_s(self) -> None:
        expected = (
            maintenance_guide_for_series("m_wrg_ii"),
            maintenance_guide_for_series("m_wrg_s"),
        )

        assert maintenance_guides_for_profiles(["s_fc", "ii_plain"]) == expected
        assert maintenance_guides_for_profiles(["ii_f", "s_plain", "ii_fc", "s_f"]) == expected
        assert maintenance_guides_for_profiles(iter(MODEL_PROFILES)) == expected
