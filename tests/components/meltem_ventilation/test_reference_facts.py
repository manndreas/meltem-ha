"""Tests for curated Meltem filter and maintenance reference facts."""

from __future__ import annotations

from dataclasses import FrozenInstanceError

import pytest

from custom_components.meltem_ventilation.const import MODEL_PROFILES
from custom_components.meltem_ventilation.reference_facts import (
    MELTEM_SHOP_BASE_URL,
    SERIES_MAINTENANCE_GUIDES,
    SERIES_ORDER,
    ReferenceFilterSpec,
    SeriesMaintenanceGuide,
    UnitSeries,
    filter_shop_search_url,
    maintenance_guides_for_profiles,
    unit_series_for_profile,
)


class TestReferenceConstantsAndImmutability:
    def test_shop_urls(self) -> None:
        assert MELTEM_SHOP_BASE_URL == "https://shop.meltem.com"
        assert filter_shop_search_url("200335") == "https://shop.meltem.com/search?q=200335"

    def test_mappings_and_dataclasses_are_immutable(self) -> None:
        assert SERIES_ORDER == ("m_wrg_ii", "m_wrg_s")
        assert tuple(SERIES_MAINTENANCE_GUIDES) == SERIES_ORDER

        guide = SERIES_MAINTENANCE_GUIDES["m_wrg_ii"]
        spec = guide.filters[0]

        with pytest.raises(FrozenInstanceError):
            guide.series_label = "other"  # type: ignore[misc]

        with pytest.raises(FrozenInstanceError):
            spec.article_number = "000000"  # type: ignore[misc]

        with pytest.raises(TypeError):
            SERIES_MAINTENANCE_GUIDES["m_wrg_ii"] = guide  # type: ignore[index]


class TestProfileMapping:
    @pytest.mark.parametrize("profile", MODEL_PROFILES)
    def test_every_model_profile_maps_to_expected_series_and_guide(self, profile: str) -> None:
        expected_series: UnitSeries = "m_wrg_s" if profile.startswith("s_") else "m_wrg_ii"

        assert unit_series_for_profile(profile) == expected_series
        assert maintenance_guides_for_profiles([profile]) == (
            SERIES_MAINTENANCE_GUIDES[expected_series],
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
        guide = SERIES_MAINTENANCE_GUIDES["m_wrg_ii"]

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
            outdoor_f7_standard=True,
        )

    def test_m_wrg_s_maintenance_guide_and_filters(self) -> None:
        guide = SERIES_MAINTENANCE_GUIDES["m_wrg_s"]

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
            recommended_kit_articles="2× 200095",
            heat_exchanger_vacuum_allowed=False,
            flaps_block_when_powered=True,
            legacy_soiling_monitor_possible=True,
            shop_url="https://shop.meltem.com/m-wrg-ersatzfilter",
            outdoor_f7_standard=False,
        )

    def test_all_shop_urls_use_official_meltem_shop_origin(self) -> None:
        for guide in SERIES_MAINTENANCE_GUIDES.values():
            assert guide.shop_url.startswith("https://shop.meltem.com/")
            for spec in guide.filters:
                assert spec.shop_url == f"https://shop.meltem.com/search?q={spec.article_number}"
                assert spec.shop_url.startswith("https://shop.meltem.com/")

    def test_catalog_contains_all_six_unique_article_numbers(self) -> None:
        all_specs = (
            SERIES_MAINTENANCE_GUIDES["m_wrg_ii"].filters
            + SERIES_MAINTENANCE_GUIDES["m_wrg_s"].filters
        )
        assert len(all_specs) == 6
        assert {spec.article_number for spec in all_specs} == {
            "200335",
            "200191",
            "200267",
            "200095",
            "200350",
            "200106",
        }
        assert len({spec.note_key for spec in all_specs}) == 6


class TestMaintenanceGuidesForProfiles:
    def test_empty_profiles_returns_empty_tuple(self) -> None:
        assert maintenance_guides_for_profiles(()) == ()
        assert maintenance_guides_for_profiles(iter(())) == ()

    def test_single_series_deduplicates_profiles(self) -> None:
        assert maintenance_guides_for_profiles(["ii_plain", "ii_f", "ii_fc", "ii_fc_voc"]) == (
            SERIES_MAINTENANCE_GUIDES["m_wrg_ii"],
        )
        assert maintenance_guides_for_profiles(["s_plain", "s_f", "s_fc", "s_plain"]) == (
            SERIES_MAINTENANCE_GUIDES["m_wrg_s"],
        )

    def test_mixed_series_orders_m_wrg_ii_before_m_wrg_s(self) -> None:
        expected = (
            SERIES_MAINTENANCE_GUIDES["m_wrg_ii"],
            SERIES_MAINTENANCE_GUIDES["m_wrg_s"],
        )

        assert maintenance_guides_for_profiles(["s_fc", "ii_plain"]) == expected
        assert maintenance_guides_for_profiles(["ii_f", "s_plain", "ii_fc", "s_f"]) == expected
        assert maintenance_guides_for_profiles(iter(MODEL_PROFILES)) == expected
