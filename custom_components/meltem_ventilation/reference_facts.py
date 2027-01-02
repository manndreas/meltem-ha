"""Curated Meltem filter and maintenance reference facts.

Facts in this module mirror the manufacturer documentation summarized in
``docs/dev/reference/maintenance.md`` for both the ``M-WRG-II`` and
``M-WRG-S / M-WRG-K`` unit series.
"""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final, Literal

__all__ = [
    "MELTEM_SHOP_BASE_URL",
    "SERIES_MAINTENANCE_GUIDES",
    "SERIES_ORDER",
    "FilterEndDiscColor",
    "FilterNoteKey",
    "FilterPosition",
    "ReferenceFilterSpec",
    "SeriesMaintenanceGuide",
    "UnitSeries",
    "filter_shop_search_url",
    "maintenance_guides_for_profiles",
    "unit_series_for_profile",
]

type UnitSeries = Literal["m_wrg_ii", "m_wrg_s"]
type FilterPosition = Literal["outdoor", "extract", "both"]
type FilterEndDiscColor = Literal["turquoise", "yellow"]
type FilterNoteKey = Literal[
    "outdoor_standard",
    "outdoor_carbon",
    "extract_standard",
    "s_standard_both",
    "s_outdoor_allergy",
    "s_outdoor_carbon",
]

MELTEM_SHOP_BASE_URL: Final = "https://shop.meltem.com"
_M_WRG_II_SHOP_URL: Final = f"{MELTEM_SHOP_BASE_URL}/m-wrg-ii-ersatzfilter"
_M_WRG_S_SHOP_URL: Final = f"{MELTEM_SHOP_BASE_URL}/m-wrg-ersatzfilter"


def filter_shop_search_url(article_number: str) -> str:
    """Return the official Meltem Online Shop search URL for one filter article number."""

    return f"{MELTEM_SHOP_BASE_URL}/search?q={article_number}"


@dataclass(frozen=True, slots=True)
class ReferenceFilterSpec:
    """Manufacturer specification for one permitted Meltem filter cartridge."""

    article_number: str
    filter_type: str
    position: FilterPosition
    filter_class: str
    standard: bool
    end_disc_color: FilterEndDiscColor | None
    note_key: FilterNoteKey
    shop_url: str


@dataclass(frozen=True, slots=True)
class SeriesMaintenanceGuide:
    """Filter catalog and maintenance constraints for one Meltem unit series."""

    series: UnitSeries
    series_label: str
    filters: tuple[ReferenceFilterSpec, ...]
    recommended_kit_articles: str
    heat_exchanger_vacuum_allowed: bool
    flaps_block_when_powered: bool
    legacy_soiling_monitor_possible: bool
    shop_url: str
    outdoor_f7_standard: bool = True


SERIES_ORDER: Final[tuple[UnitSeries, ...]] = ("m_wrg_ii", "m_wrg_s")

_M_WRG_II_FILTERS: Final[tuple[ReferenceFilterSpec, ...]] = (
    ReferenceFilterSpec(
        article_number="200335",
        filter_type="M-WRG-II FA",
        position="outdoor",
        filter_class="ISO ePM1 60% (F7)",
        standard=True,
        end_disc_color="turquoise",
        note_key="outdoor_standard",
        shop_url=filter_shop_search_url("200335"),
    ),
    ReferenceFilterSpec(
        article_number="200191",
        filter_type="M-WRG-II FK",
        position="outdoor",
        filter_class="ISO ePM2.5 55% (F7)",
        standard=False,
        end_disc_color="turquoise",
        note_key="outdoor_carbon",
        shop_url=filter_shop_search_url("200191"),
    ),
    ReferenceFilterSpec(
        article_number="200267",
        filter_type="M-WRG-II FS",
        position="extract",
        filter_class="ISO Coarse 60% (G4)",
        standard=True,
        end_disc_color="yellow",
        note_key="extract_standard",
        shop_url=filter_shop_search_url("200267"),
    ),
)

_M_WRG_S_FILTERS: Final[tuple[ReferenceFilterSpec, ...]] = (
    ReferenceFilterSpec(
        article_number="200095",
        filter_type="M-WRG-FS",
        position="both",
        filter_class="ISO ePM10 65% (G4)",
        standard=True,
        end_disc_color=None,
        note_key="s_standard_both",
        shop_url=filter_shop_search_url("200095"),
    ),
    ReferenceFilterSpec(
        article_number="200350",
        filter_type="M-WRG-FA",
        position="outdoor",
        filter_class="ISO ePM1 60% (F7)",
        standard=False,
        end_disc_color=None,
        note_key="s_outdoor_allergy",
        shop_url=filter_shop_search_url("200350"),
    ),
    ReferenceFilterSpec(
        article_number="200106",
        filter_type="M-WRG-FK",
        position="outdoor",
        filter_class="ISO ePM10 60% (M6)",
        standard=False,
        end_disc_color=None,
        note_key="s_outdoor_carbon",
        shop_url=filter_shop_search_url("200106"),
    ),
)

SERIES_MAINTENANCE_GUIDES: Final[Mapping[UnitSeries, SeriesMaintenanceGuide]] = MappingProxyType(
    {
        "m_wrg_ii": SeriesMaintenanceGuide(
            series="m_wrg_ii",
            series_label="M-WRG-II",
            filters=_M_WRG_II_FILTERS,
            recommended_kit_articles="200335 + 200267",
            heat_exchanger_vacuum_allowed=True,
            flaps_block_when_powered=False,
            legacy_soiling_monitor_possible=False,
            shop_url=_M_WRG_II_SHOP_URL,
            outdoor_f7_standard=True,
        ),
        "m_wrg_s": SeriesMaintenanceGuide(
            series="m_wrg_s",
            series_label="M-WRG-S / M-WRG-K",
            filters=_M_WRG_S_FILTERS,
            recommended_kit_articles="2× 200095",
            heat_exchanger_vacuum_allowed=False,
            flaps_block_when_powered=True,
            legacy_soiling_monitor_possible=True,
            shop_url=_M_WRG_S_SHOP_URL,
            outdoor_f7_standard=False,
        ),
    }
)


def unit_series_for_profile(profile: str) -> UnitSeries:
    """Return the Meltem unit series corresponding to a model profile key."""

    return "m_wrg_s" if profile.startswith("s_") else "m_wrg_ii"


def maintenance_guides_for_profiles(
    profiles: Iterable[str],
) -> tuple[SeriesMaintenanceGuide, ...]:
    """Return deduplicated maintenance guides for the series present in ``profiles``.

    Guides are returned in deterministic order (``m_wrg_ii`` before ``m_wrg_s``),
    including only series actually represented in ``profiles``.
    """

    present_series = {unit_series_for_profile(profile) for profile in profiles}
    return tuple(
        SERIES_MAINTENANCE_GUIDES[series] for series in SERIES_ORDER if series in present_series
    )
