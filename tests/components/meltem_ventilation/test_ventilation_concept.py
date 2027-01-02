"""Tests for DIN 1946-6 ventilation concept calculations and under-ventilation tracking."""

from __future__ import annotations

import math
from datetime import UTC, datetime, timedelta
from types import MappingProxyType
from typing import cast

import pytest

from custom_components.meltem_ventilation.ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_PLANNER_INTENSIVE,
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_REDUCED,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
    DEFAULT_DIN_INSULATION_LEVEL,
    DIN_INSULATION_FACTORS,
    DIN_INSULATION_LEVELS,
    DIN_INTENSIVE_FACTOR,
    DIN_REDUCED_FACTOR,
    DIN_STAGE_HEADROOM_FACTOR,
    DIN_STANDARD_AREA_MAX_M2,
    DIN_STANDARD_AREA_MIN_M2,
    M_WRG_II_MIN_OPERATING_AIRFLOW_M3H,
    M_WRG_S_MIN_OPERATING_AIRFLOW_M3H,
    MAX_LIVING_AREA_M2,
    MAX_PLANNER_AIRFLOW_M3H,
    MAX_ROOM_VOLUME_M3,
    MIN_LIVING_AREA_M2,
    MIN_PLANNER_AIRFLOW_M3H,
    MIN_ROOM_VOLUME_M3,
    UNDER_VENTILATION_ALERT_HOURS,
    UNDER_VENTILATION_OUTAGE_GRACE_SECONDS,
    DinInsulationLevel,
    DinStageAirflowPlan,
    UnderVentilationTracker,
    VentilationConceptConfig,
    VentilationLevelReached,
    din_1946_6_base_nominal,
    evaluate_ventilation_concept,
    min_operating_airflow_for_profile,
    min_operating_airflow_for_profiles,
    plan_din_stage_airflow,
    resolve_ventilation_targets,
    validate_planner_levels,
    validate_ventilation_concept_config,
)


def test_exported_constants() -> None:
    assert DEFAULT_DIN_INSULATION_LEVEL == "high"
    assert DIN_INSULATION_LEVELS == ("high", "low")
    assert DIN_INSULATION_FACTORS["high"] == 0.30
    assert DIN_INSULATION_FACTORS["low"] == 0.40
    assert isinstance(DIN_INSULATION_FACTORS, MappingProxyType)
    assert DIN_REDUCED_FACTOR == 0.70
    assert DIN_INTENSIVE_FACTOR == 1.30
    assert DIN_STAGE_HEADROOM_FACTOR == 1.05
    assert M_WRG_II_MIN_OPERATING_AIRFLOW_M3H == 10
    assert M_WRG_S_MIN_OPERATING_AIRFLOW_M3H == 15
    assert DIN_STANDARD_AREA_MIN_M2 == 30.0
    assert DIN_STANDARD_AREA_MAX_M2 == 210.0
    assert MIN_LIVING_AREA_M2 == 10.0
    assert MAX_LIVING_AREA_M2 == 1000.0
    assert MIN_ROOM_VOLUME_M3 == 1.0
    assert MAX_ROOM_VOLUME_M3 == 2000.0
    assert MIN_PLANNER_AIRFLOW_M3H == 1.0
    assert MAX_PLANNER_AIRFLOW_M3H == 2000.0
    assert UNDER_VENTILATION_ALERT_HOURS == 6.0
    assert UNDER_VENTILATION_OUTAGE_GRACE_SECONDS == 1800.0


@pytest.mark.parametrize(
    ("living_area_m2", "expected"),
    [
        pytest.param(30.0, 43.7, id="30m2-standard-min"),
        pytest.param(100.0, 106.0, id="100m2"),
        pytest.param(150.0, 138.5, id="150m2"),
        pytest.param(200.0, 161.0, id="200m2"),
        pytest.param(210.0, 164.3, id="210m2-standard-max"),
        pytest.param(250.0, 176.7, id="250m2-tangent-continuation"),
        pytest.param(400.0, 223.2, id="400m2-past-parabola-vertex"),
    ],
)
def test_din_1946_6_base_nominal_known_values(living_area_m2: float, expected: float) -> None:
    assert din_1946_6_base_nominal(living_area_m2) == pytest.approx(expected)


def test_din_1946_6_base_nominal_monotonic_and_c1_smooth_above_210() -> None:
    areas = [30.0, 100.0, 209.9, 210.0, 210.1, 250.0, 287.5, 300.0, 400.0, 1000.0]
    values = [din_1946_6_base_nominal(area) for area in areas]
    for earlier, later in zip(values, values[1:], strict=False):
        assert later > earlier

    left_slope = (din_1946_6_base_nominal(210.0) - din_1946_6_base_nominal(209.999)) / 0.001
    right_slope = (din_1946_6_base_nominal(210.001) - din_1946_6_base_nominal(210.0)) / 0.001
    assert left_slope == pytest.approx(0.31, abs=1e-4)
    assert right_slope == pytest.approx(0.31, abs=1e-6)


@pytest.mark.parametrize(
    "invalid_area",
    [
        pytest.param(0.0, id="zero"),
        pytest.param(-10.0, id="negative"),
        pytest.param(math.nan, id="nan"),
        pytest.param(math.inf, id="inf"),
        pytest.param(-math.inf, id="neg-inf"),
        pytest.param(True, id="bool-true"),
        pytest.param(False, id="bool-false"),
        pytest.param("100", id="string"),
    ],
)
def test_din_1946_6_base_nominal_rejects_invalid_area(invalid_area: object) -> None:
    with pytest.raises(ValueError, match="living_area_m2"):
        din_1946_6_base_nominal(cast(float, invalid_area))


def test_config_is_configured_and_lookups() -> None:
    empty = VentilationConceptConfig()
    assert not empty.is_configured
    assert empty.room_volume("living") is None
    assert empty.surface_temperature_entity("living") is None

    rooms_only = VentilationConceptConfig(
        room_volumes_m3=MappingProxyType({"living": 50.0}),
        surface_temperature_entities=MappingProxyType({"living": "sensor.wall_temp"}),
    )
    assert not rooms_only.is_configured
    assert rooms_only.room_volume("living") == 50.0
    assert rooms_only.surface_temperature_entity("living") == "sensor.wall_temp"

    assert VentilationConceptConfig(living_area_m2=100.0).is_configured
    assert VentilationConceptConfig(planner_moisture_protection_m3h=30.0).is_configured
    assert VentilationConceptConfig(planner_reduced_m3h=60.0).is_configured
    assert VentilationConceptConfig(planner_nominal_m3h=100.0).is_configured
    assert VentilationConceptConfig(planner_intensive_m3h=130.0).is_configured


def test_from_options_valid_and_immutable() -> None:
    raw_volumes = {"living": 45.5, "bath": 12}
    raw_entities = {"living": "sensor.living_wall_temp", "bath": "sensor.bath_surface_1"}
    options: dict[str, object] = {
        CONF_LIVING_AREA_M2: 120,
        CONF_DIN_INSULATION_LEVEL: "low",
        CONF_PLANNER_MOISTURE_PROTECTION: 40.0,
        CONF_PLANNER_REDUCED: 80.0,
        CONF_PLANNER_NOMINAL: 115.5,
        CONF_PLANNER_INTENSIVE: 150.0,
        CONF_ROOM_VOLUMES: raw_volumes,
        CONF_SURFACE_TEMPERATURE_ENTITIES: raw_entities,
    }

    config = VentilationConceptConfig.from_options(options)
    assert config.living_area_m2 == 120.0
    assert config.insulation_level == "low"
    assert config.planner_moisture_protection_m3h == 40.0
    assert config.planner_reduced_m3h == 80.0
    assert config.planner_nominal_m3h == 115.5
    assert config.planner_intensive_m3h == 150.0
    assert config.room_volume("living") == 45.5
    assert config.room_volume("bath") == 12.0
    assert config.surface_temperature_entity("living") == "sensor.living_wall_temp"
    assert config.surface_temperature_entity("bath") == "sensor.bath_surface_1"

    assert isinstance(config.room_volumes_m3, MappingProxyType)
    assert isinstance(config.surface_temperature_entities, MappingProxyType)

    # Mutating original input dicts must not leak into config.
    raw_volumes["living"] = 999.0
    raw_entities["living"] = "sensor.mutated"
    assert config.room_volume("living") == 45.5
    assert config.surface_temperature_entity("living") == "sensor.living_wall_temp"

    with pytest.raises(TypeError):
        config.room_volumes_m3["new"] = 10.0  # type: ignore[index]


def test_from_options_handles_none_and_non_mapping() -> None:
    assert VentilationConceptConfig.from_options(None) == VentilationConceptConfig()
    assert (
        VentilationConceptConfig.from_options(cast(dict[str, object], "invalid"))
        == VentilationConceptConfig()
    )


def test_from_options_bounds_and_explicit_high_insulation() -> None:
    at_min = VentilationConceptConfig.from_options(
        {
            CONF_LIVING_AREA_M2: MIN_LIVING_AREA_M2,
            CONF_DIN_INSULATION_LEVEL: "high",
            CONF_PLANNER_MOISTURE_PROTECTION: MIN_PLANNER_AIRFLOW_M3H,
            CONF_ROOM_VOLUMES: {"r1": MIN_ROOM_VOLUME_M3},
        }
    )
    assert at_min.living_area_m2 == MIN_LIVING_AREA_M2
    assert at_min.insulation_level == "high"
    assert at_min.planner_moisture_protection_m3h == MIN_PLANNER_AIRFLOW_M3H
    assert at_min.room_volume("r1") == MIN_ROOM_VOLUME_M3

    at_max = VentilationConceptConfig.from_options(
        {
            CONF_LIVING_AREA_M2: MAX_LIVING_AREA_M2,
            CONF_PLANNER_INTENSIVE: MAX_PLANNER_AIRFLOW_M3H,
            CONF_ROOM_VOLUMES: {"r1": MAX_ROOM_VOLUME_M3},
        }
    )
    assert at_max.living_area_m2 == MAX_LIVING_AREA_M2
    assert at_max.planner_intensive_m3h == MAX_PLANNER_AIRFLOW_M3H
    assert at_max.room_volume("r1") == MAX_ROOM_VOLUME_M3

    out_of_bounds = VentilationConceptConfig.from_options(
        {
            CONF_LIVING_AREA_M2: MIN_LIVING_AREA_M2 - 0.1,
            CONF_PLANNER_MOISTURE_PROTECTION: MIN_PLANNER_AIRFLOW_M3H - 0.1,
            CONF_PLANNER_REDUCED: MAX_PLANNER_AIRFLOW_M3H + 0.1,
            CONF_PLANNER_NOMINAL: math.nan,
            CONF_PLANNER_INTENSIVE: math.inf,
            CONF_ROOM_VOLUMES: {
                "too_small": MIN_ROOM_VOLUME_M3 - 0.1,
                "too_large": MAX_ROOM_VOLUME_M3 + 0.1,
            },
        }
    )
    assert not out_of_bounds.is_configured
    assert out_of_bounds.room_volumes_m3 == {}

    area_too_large = VentilationConceptConfig.from_options(
        {CONF_LIVING_AREA_M2: MAX_LIVING_AREA_M2 + 0.1}
    )
    assert area_too_large.living_area_m2 is None


def test_from_options_ignores_malformed_values_and_invalid_entities() -> None:
    options: dict[str, object] = {
        CONF_LIVING_AREA_M2: True,
        CONF_DIN_INSULATION_LEVEL: "medium",
        CONF_PLANNER_MOISTURE_PROTECTION: False,
        CONF_PLANNER_REDUCED: "70",
        CONF_PLANNER_NOMINAL: -math.inf,
        CONF_PLANNER_INTENSIVE: None,
        CONF_ROOM_VOLUMES: {
            "": 25.0,
            "   ": 25.0,
            123: 25.0,
            "bool_val": True,
            "nan_val": math.nan,
            "str_val": "30",
            " valid_room ": 32.5,
        },
        CONF_SURFACE_TEMPERATURE_ENTITIES: {
            "": "sensor.empty_key",
            "non_str": 123,
            "bool_val": True,
            "wrong_domain": "binary_sensor.wall",
            "upper_domain": "SENSOR.wall",
            "no_dot": "sensor",
            "empty_object": "sensor.",
            "extra_dot": "sensor.wall.temp",
            "inner_space": "sensor.wall temp",
            "leading_space": " sensor.wall",
            "trailing_space": "sensor.wall ",
            "newline": "sensor.wall\ntemp",
            "null_byte": "sensor.wall\x00temp",
            "del_char": "sensor.wall\x7ftemp",
            " valid_room ": "sensor.living_wall",
        },
    }

    config = VentilationConceptConfig.from_options(options)
    assert not config.is_configured
    assert config.insulation_level == DEFAULT_DIN_INSULATION_LEVEL
    assert dict(config.room_volumes_m3) == {"valid_room": 32.5}
    assert dict(config.surface_temperature_entities) == {"valid_room": "sensor.living_wall"}

    non_str_insulation = VentilationConceptConfig.from_options(
        {
            CONF_DIN_INSULATION_LEVEL: 123,
            CONF_ROOM_VOLUMES: ["not", "a", "dict"],
            CONF_SURFACE_TEMPERATURE_ENTITIES: "not-a-dict",
        }
    )
    assert non_str_insulation.insulation_level == DEFAULT_DIN_INSULATION_LEVEL
    assert non_str_insulation.room_volumes_m3 == {}
    assert non_str_insulation.surface_temperature_entities == {}


@pytest.mark.parametrize(
    (
        "area",
        "insulation",
        "expected_fl",
        "expected_rl",
        "expected_nl",
        "expected_il",
        "outside_range",
    ),
    [
        pytest.param(100.0, "high", 32.0, 74.0, 106.0, 138.0, False, id="100m2-high"),
        pytest.param(100.0, "low", 42.0, 74.0, 106.0, 138.0, False, id="100m2-low"),
        pytest.param(120.0, "high", 36.0, 84.0, 120.0, 156.0, False, id="120m2-high"),
        pytest.param(50.0, "high", 19.0, 44.0, 64.0, 83.0, False, id="50m2-half-up"),
        pytest.param(30.0, "high", 13.0, 31.0, 44.0, 57.0, False, id="30m2-min-standard"),
        pytest.param(210.0, "high", 49.0, 115.0, 164.0, 214.0, False, id="210m2-max-standard"),
        pytest.param(25.0, "high", 12.0, 27.0, 39.0, 50.0, True, id="25m2-below-standard"),
        pytest.param(250.0, "high", 53.0, 124.0, 177.0, 230.0, True, id="250m2-above-standard"),
    ],
)
def test_resolve_ventilation_targets_din_formula(
    area: float,
    insulation: DinInsulationLevel,
    expected_fl: float,
    expected_rl: float,
    expected_nl: float,
    expected_il: float,
    outside_range: bool,
) -> None:
    config = VentilationConceptConfig(living_area_m2=area, insulation_level=insulation)
    targets = resolve_ventilation_targets(config)
    assert targets is not None
    assert targets.moisture_protection_m3h == expected_fl
    assert targets.reduced_m3h == expected_rl
    assert targets.nominal_m3h == expected_nl
    assert targets.intensive_m3h == expected_il
    assert targets.source == "din_formula"
    assert targets.area_outside_standard_range is outside_range


def test_resolve_ventilation_targets_unconfigured_planner_and_mixed() -> None:
    assert resolve_ventilation_targets(VentilationConceptConfig()) is None

    # Planner-only without living area (partial levels).
    planner_partial = resolve_ventilation_targets(
        VentilationConceptConfig(
            planner_moisture_protection_m3h=35.0,
            planner_nominal_m3h=110.0,
        )
    )
    assert planner_partial is not None
    assert planner_partial.moisture_protection_m3h == 35.0
    assert planner_partial.reduced_m3h is None
    assert planner_partial.nominal_m3h == 110.0
    assert planner_partial.intensive_m3h is None
    assert planner_partial.source == "planner"
    assert planner_partial.area_outside_standard_range is False

    # All 4 planner overrides supersede even an out-of-range living area.
    planner_full = resolve_ventilation_targets(
        VentilationConceptConfig(
            living_area_m2=300.0,
            planner_moisture_protection_m3h=45.0,
            planner_reduced_m3h=90.0,
            planner_nominal_m3h=140.0,
            planner_intensive_m3h=180.0,
        )
    )
    assert planner_full is not None
    assert planner_full.moisture_protection_m3h == 45.0
    assert planner_full.reduced_m3h == 90.0
    assert planner_full.nominal_m3h == 140.0
    assert planner_full.intensive_m3h == 180.0
    assert planner_full.source == "planner"
    assert planner_full.area_outside_standard_range is False

    # Mixed: living area + subset of planner overrides.
    mixed = resolve_ventilation_targets(
        VentilationConceptConfig(
            living_area_m2=100.0,
            planner_moisture_protection_m3h=35.0,
            planner_nominal_m3h=120.0,
        )
    )
    assert mixed is not None
    assert mixed.moisture_protection_m3h == 35.0
    assert mixed.reduced_m3h == 74.0
    assert mixed.nominal_m3h == 120.0
    assert mixed.intensive_m3h == 138.0
    assert mixed.source == "mixed"
    assert mixed.area_outside_standard_range is False

    mixed_other_pair = resolve_ventilation_targets(
        VentilationConceptConfig(
            living_area_m2=250.0,
            planner_reduced_m3h=130.0,
            planner_intensive_m3h=240.0,
        )
    )
    assert mixed_other_pair is not None
    assert mixed_other_pair.moisture_protection_m3h == 53.0
    assert mixed_other_pair.reduced_m3h == 130.0
    assert mixed_other_pair.nominal_m3h == 177.0
    assert mixed_other_pair.intensive_m3h == 240.0
    assert mixed_other_pair.source == "mixed"
    assert mixed_other_pair.area_outside_standard_range is True


@pytest.mark.parametrize(
    ("fl", "rl", "nl", "il", "expected"),
    [
        pytest.param(None, None, None, None, None, id="all-none"),
        pytest.param(30.0, None, None, None, None, id="single-fl"),
        pytest.param(30.0, 70.0, 100.0, 130.0, None, id="strictly-increasing"),
        pytest.param(30.0, 30.0, 100.0, 100.0, None, id="equal-allowed"),
        pytest.param(80.0, 70.0, 100.0, 130.0, "invalid_planner_order", id="fl-gt-rl"),
        pytest.param(30.0, 110.0, 100.0, 130.0, "invalid_planner_order", id="rl-gt-nl"),
        pytest.param(30.0, 70.0, 140.0, 130.0, "invalid_planner_order", id="nl-gt-il"),
        pytest.param(120.0, None, 100.0, None, "invalid_planner_order", id="fl-gt-nl-with-gap"),
        pytest.param(None, 150.0, None, 130.0, "invalid_planner_order", id="rl-gt-il-with-gap"),
    ],
)
def test_validate_planner_levels(
    fl: float | None,
    rl: float | None,
    nl: float | None,
    il: float | None,
    expected: str | None,
) -> None:
    assert (
        validate_planner_levels(
            moisture_protection=fl,
            reduced=rl,
            nominal=nl,
            intensive=il,
        )
        == expected
    )


@pytest.mark.parametrize(
    ("config", "expected"),
    [
        pytest.param(VentilationConceptConfig(), None, id="unconfigured"),
        pytest.param(VentilationConceptConfig(living_area_m2=100.0), None, id="formula-only"),
        pytest.param(
            VentilationConceptConfig(
                living_area_m2=100.0,
                planner_moisture_protection_m3h=35.0,
                planner_nominal_m3h=120.0,
            ),
            None,
            id="mixed-monotonic",
        ),
        pytest.param(
            VentilationConceptConfig(
                living_area_m2=100.0,
                planner_moisture_protection_m3h=90.0,
            ),
            "invalid_planner_order",
            id="mixed-fl-above-formula-rl",
        ),
        pytest.param(
            VentilationConceptConfig(
                living_area_m2=100.0,
                planner_reduced_m3h=20.0,
            ),
            "invalid_planner_order",
            id="mixed-rl-below-formula-fl",
        ),
        pytest.param(
            VentilationConceptConfig(
                living_area_m2=100.0,
                planner_nominal_m3h=150.0,
            ),
            "invalid_planner_order",
            id="mixed-nl-above-formula-il",
        ),
        pytest.param(
            VentilationConceptConfig(
                living_area_m2=100.0,
                planner_intensive_m3h=90.0,
            ),
            "invalid_planner_order",
            id="mixed-il-below-formula-nl",
        ),
        pytest.param(
            VentilationConceptConfig(
                planner_moisture_protection_m3h=80.0,
                planner_nominal_m3h=60.0,
            ),
            "invalid_planner_order",
            id="planner-only-non-monotonic",
        ),
    ],
)
def test_validate_and_resolve_mixed_monotonicity(
    config: VentilationConceptConfig,
    expected: str | None,
) -> None:
    assert validate_ventilation_concept_config(config) == expected
    if expected is not None:
        assert resolve_ventilation_targets(config) is None
        assert (
            evaluate_ventilation_concept(
                config,
                total_supply_air_flow=100,
                total_extract_air_flow=100,
                totals_complete=True,
            )
            is None
        )
    elif config.is_configured:
        assert resolve_ventilation_targets(config) is not None


def test_evaluate_ventilation_concept_unconfigured_and_incomplete_totals() -> None:
    assert (
        evaluate_ventilation_concept(
            VentilationConceptConfig(),
            total_supply_air_flow=100,
            total_extract_air_flow=100,
            totals_complete=True,
        )
        is None
    )

    config = VentilationConceptConfig(living_area_m2=100.0)
    for supply, extract, complete in [
        (100, 100, False),
        (None, 100, True),
        (100, None, True),
        (-1, 100, True),
        (100, -1, True),
        (cast(int, True), 100, True),
        (100, cast(int, False), True),
    ]:
        result = evaluate_ventilation_concept(
            config,
            total_supply_air_flow=supply,
            total_extract_air_flow=extract,
            totals_complete=complete,
            below_moisture_protection_hours=10.0,
        )
        assert result is not None
        assert result.current_airflow_m3h is None
        assert result.moisture_protection_coverage_pct is None
        assert result.nominal_coverage_pct is None
        assert result.level_reached is None
        assert result.covers_moisture_protection is None
        assert result.covers_nominal is None
        assert result.below_moisture_protection_hours is None
        assert result.under_ventilation_hint is False
        assert result.total_room_volume_m3 is None
        assert result.house_air_change_rate is None


@pytest.mark.parametrize(
    ("supply", "extract", "expected_current", "expected_level", "covers_fl", "covers_nl"),
    [
        pytest.param(0, 0, 0, "below_moisture_protection", False, False, id="zero"),
        pytest.param(20, 31, 31, "below_moisture_protection", False, False, id="below-fl"),
        pytest.param(32, 30, 32, "moisture_protection", True, False, id="at-fl"),
        pytest.param(75, 70, 75, "reduced", True, False, id="at-rl"),
        pytest.param(100, 106, 106, "nominal", True, True, id="at-nl-uses-max"),
        pytest.param(138, 120, 138, "intensive", True, True, id="at-il"),
    ],
)
def test_evaluate_ventilation_concept_levels_and_coverage(
    supply: int,
    extract: int,
    expected_current: int,
    expected_level: VentilationLevelReached,
    covers_fl: bool,
    covers_nl: bool,
) -> None:
    # 100 m² high: FL=32, RL=74, NL=106, IL=138
    config = VentilationConceptConfig(living_area_m2=100.0)
    result = evaluate_ventilation_concept(
        config,
        total_supply_air_flow=supply,
        total_extract_air_flow=extract,
        totals_complete=True,
    )
    assert result is not None
    assert result.current_airflow_m3h == expected_current
    assert result.level_reached == expected_level
    assert result.covers_moisture_protection is covers_fl
    assert result.covers_nominal is covers_nl
    assert result.moisture_protection_coverage_pct == round(expected_current / 32.0 * 100.0, 1)
    assert result.nominal_coverage_pct == round(expected_current / 106.0 * 100.0, 1)
    if expected_current == 0:
        assert math.copysign(1.0, result.moisture_protection_coverage_pct) == 1.0
        assert math.copysign(1.0, result.nominal_coverage_pct) == 1.0


def test_integer_targets_eliminate_rounding_contradictions_across_standard_range() -> None:
    """Matching any rounded whole-m³/h target attains that stage at exactly 100% coverage."""

    # Concrete 120 m² example: raw polynomial is 120.2 m³/h -> rounded target 120 m³/h.
    eval_120 = evaluate_ventilation_concept(
        VentilationConceptConfig(living_area_m2=120.0, insulation_level="high"),
        total_supply_air_flow=120,
        total_extract_air_flow=120,
        totals_complete=True,
    )
    assert eval_120 is not None
    assert eval_120.targets.nominal_m3h == 120.0
    assert eval_120.level_reached == "nominal"
    assert eval_120.covers_nominal is True
    assert eval_120.nominal_coverage_pct == 100.0

    stage_order: tuple[tuple[VentilationLevelReached, str], ...] = (
        ("moisture_protection", "moisture_protection_m3h"),
        ("reduced", "reduced_m3h"),
        ("nominal", "nominal_m3h"),
        ("intensive", "intensive_m3h"),
    )
    for area in range(int(DIN_STANDARD_AREA_MIN_M2), int(DIN_STANDARD_AREA_MAX_M2) + 1):
        for insulation in DIN_INSULATION_LEVELS:
            cfg = VentilationConceptConfig(living_area_m2=float(area), insulation_level=insulation)
            targets = resolve_ventilation_targets(cfg)
            assert targets is not None
            for expected_level, attr in stage_order:
                raw_target = getattr(targets, attr)
                assert isinstance(raw_target, float)
                assert raw_target.is_integer()
                exact_flow = int(raw_target)
                at_target = evaluate_ventilation_concept(
                    cfg,
                    total_supply_air_flow=exact_flow,
                    total_extract_air_flow=exact_flow,
                    totals_complete=True,
                )
                assert at_target is not None
                assert at_target.level_reached == expected_level
                if expected_level == "nominal":
                    assert at_target.covers_nominal is True
                    assert at_target.nominal_coverage_pct == 100.0
                if expected_level == "moisture_protection":
                    assert at_target.covers_moisture_protection is True
                    assert at_target.moisture_protection_coverage_pct == 100.0

                just_below = evaluate_ventilation_concept(
                    cfg,
                    total_supply_air_flow=exact_flow - 1,
                    total_extract_air_flow=exact_flow - 1,
                    totals_complete=True,
                )
                assert just_below is not None
                assert just_below.level_reached != expected_level


def test_plan_din_stage_airflow_respects_series_minimums_and_caps() -> None:
    """Planning a DIN stage honors the 15 m³/h M-WRG-S floor and 10 m³/h M-WRG-II floor."""

    assert min_operating_airflow_for_profile("s_plain") == 15
    assert min_operating_airflow_for_profile("s_fc") == 15
    assert min_operating_airflow_for_profile("ii_plain") == 10
    assert min_operating_airflow_for_profile("ii_fc_voc") == 10
    assert min_operating_airflow_for_profiles(()) == 10
    assert min_operating_airflow_for_profiles(["ii_plain", "ii_f"]) == 10
    assert min_operating_airflow_for_profiles(["ii_plain", "s_plain"]) == 15

    # 60 m² FL (22 m³/h) across 4 M-WRG-S units floors at 15 m³/h per unit (not 10 m³/h).
    s_plan = plan_din_stage_airflow(22.0, ["s_plain", "s_f", "s_fc", "s_plain"])
    assert s_plan == DinStageAirflowPlan(
        per_unit_m3h=15,
        total_m3h=60,
        target_unit_count=4,
        configured_unit_count=4,
        min_operating_airflow_m3h=15,
        max_operating_airflow_m3h=97,
        partial=False,
        reaches_target=True,
        capped=False,
    )

    # Same target across 4 M-WRG-II units floors at 10 m³/h per unit.
    ii_plan = plan_din_stage_airflow(22.0, ["ii_plain", "ii_f", "ii_fc", "ii_fc_voc"])
    assert ii_plan == DinStageAirflowPlan(
        per_unit_m3h=10,
        total_m3h=40,
        target_unit_count=4,
        configured_unit_count=4,
        min_operating_airflow_m3h=10,
        max_operating_airflow_m3h=100,
        partial=False,
        reaches_target=True,
        capped=False,
    )

    # Mixed M-WRG-S + M-WRG-II respects both the 15 m³/h minimum and 97 m³/h maximum.
    mixed_high = plan_din_stage_airflow(250.0, ["ii_fc", "s_f"], configured_unit_count=3)
    assert mixed_high == DinStageAirflowPlan(
        per_unit_m3h=97,
        total_m3h=194,
        target_unit_count=2,
        configured_unit_count=3,
        min_operating_airflow_m3h=15,
        max_operating_airflow_m3h=97,
        partial=True,
        reaches_target=False,
        capped=True,
    )

    # Invalid inputs return None safely.
    assert plan_din_stage_airflow(100.0, []) is None
    assert plan_din_stage_airflow(0.0, ["ii_plain"]) is None
    assert plan_din_stage_airflow(-10.0, ["ii_plain"]) is None
    assert plan_din_stage_airflow(math.nan, ["ii_plain"]) is None
    assert plan_din_stage_airflow(100.0, ["ii_plain"], headroom_factor=0.9) is None


def test_evaluate_ventilation_concept_partial_planner_targets() -> None:
    # Only nominal configured.
    nominal_only = VentilationConceptConfig(planner_nominal_m3h=100.0)
    above = evaluate_ventilation_concept(
        nominal_only,
        total_supply_air_flow=105,
        total_extract_air_flow=100,
        totals_complete=True,
        below_moisture_protection_hours=12.0,
    )
    assert above is not None
    assert above.level_reached == "nominal"
    assert above.moisture_protection_coverage_pct is None
    assert above.nominal_coverage_pct == 105.0
    assert above.covers_moisture_protection is None
    assert above.covers_nominal is True
    assert above.under_ventilation_hint is False

    below = evaluate_ventilation_concept(
        nominal_only,
        total_supply_air_flow=80,
        total_extract_air_flow=80,
        totals_complete=True,
        below_moisture_protection_hours=12.0,
    )
    assert below is not None
    assert below.level_reached is None
    assert below.covers_moisture_protection is None
    assert below.covers_nominal is False
    assert below.under_ventilation_hint is False

    # Only FL and IL configured.
    fl_and_il = VentilationConceptConfig(
        planner_moisture_protection_m3h=30.0,
        planner_intensive_m3h=120.0,
    )
    mid = evaluate_ventilation_concept(
        fl_and_il,
        total_supply_air_flow=90,
        total_extract_air_flow=90,
        totals_complete=True,
    )
    assert mid is not None
    assert mid.level_reached == "moisture_protection"
    assert mid.covers_moisture_protection is True
    assert mid.covers_nominal is None
    assert mid.nominal_coverage_pct is None

    # Guard against non-positive manually constructed target in coverage helper.
    zero_fl = VentilationConceptConfig(planner_moisture_protection_m3h=0.0)
    zero_eval = evaluate_ventilation_concept(
        zero_fl,
        total_supply_air_flow=10,
        total_extract_air_flow=10,
        totals_complete=True,
    )
    assert zero_eval is not None
    assert zero_eval.moisture_protection_coverage_pct is None


@pytest.mark.parametrize(
    ("flow", "below_hours", "all_off_hours", "expected_hint"),
    [
        pytest.param(20, 5.99, None, False, id="below-fl-under-threshold"),
        pytest.param(20, 6.0, None, True, id="below-fl-at-threshold"),
        pytest.param(20, 12.0, None, True, id="below-fl-above-threshold"),
        pytest.param(40, 12.0, None, False, id="above-fl-clears-hint"),
        pytest.param(0, None, 24.0, False, id="all-off-hours-alone-ignored"),
        pytest.param(0, 6.0, None, True, id="zero-flow-uses-below-fl-hours"),
        pytest.param(0, math.nan, math.inf, False, id="non-finite-hours-ignored"),
        pytest.param(0, -5.0, -25.0, False, id="negative-hours-ignored"),
        pytest.param(0, cast(float, True), cast(float, True), False, id="bool-hours-ignored"),
    ],
)
def test_evaluate_ventilation_concept_under_ventilation_hint(
    flow: int,
    below_hours: float | None,
    all_off_hours: float | None,
    expected_hint: bool,
) -> None:
    config = VentilationConceptConfig(planner_moisture_protection_m3h=30.0)
    result = evaluate_ventilation_concept(
        config,
        total_supply_air_flow=flow,
        total_extract_air_flow=flow,
        totals_complete=True,
        below_moisture_protection_hours=below_hours,
        all_off_hours=all_off_hours,
    )
    assert result is not None
    assert result.under_ventilation_hint is expected_hint


def test_evaluate_ventilation_concept_house_air_change_rate() -> None:
    config = VentilationConceptConfig(living_area_m2=100.0)

    valid = evaluate_ventilation_concept(
        config,
        total_supply_air_flow=100,
        total_extract_air_flow=95,
        totals_complete=True,
        total_room_volume_m3=250.04,
    )
    assert valid is not None
    assert valid.total_room_volume_m3 == 250.0
    assert valid.house_air_change_rate == 0.4

    zero_flow = evaluate_ventilation_concept(
        config,
        total_supply_air_flow=0,
        total_extract_air_flow=0,
        totals_complete=True,
        total_room_volume_m3=200.0,
    )
    assert zero_flow is not None
    assert zero_flow.total_room_volume_m3 == 200.0
    assert zero_flow.house_air_change_rate == 0.0
    assert math.copysign(1.0, zero_flow.house_air_change_rate) == 1.0

    incomplete = evaluate_ventilation_concept(
        config,
        total_supply_air_flow=100,
        total_extract_air_flow=100,
        totals_complete=False,
        total_room_volume_m3=250.0,
    )
    assert incomplete is not None
    assert incomplete.total_room_volume_m3 == 250.0
    assert incomplete.house_air_change_rate is None

    overflow = evaluate_ventilation_concept(
        config,
        total_supply_air_flow=100,
        total_extract_air_flow=100,
        totals_complete=True,
        total_room_volume_m3=1e-309,
    )
    assert overflow is not None
    assert overflow.total_room_volume_m3 == 0.0
    assert overflow.house_air_change_rate is None

    for invalid_volume in (None, 0.0, -50.0, math.nan, math.inf, cast(float, True)):
        result = evaluate_ventilation_concept(
            config,
            total_supply_air_flow=100,
            total_extract_air_flow=100,
            totals_complete=True,
            total_room_volume_m3=invalid_volume,
        )
        assert result is not None
        assert result.total_room_volume_m3 is None
        assert result.house_air_change_rate is None


def test_under_ventilation_tracker_lifecycle_and_monotonic_isolation() -> None:
    tracker = UnderVentilationTracker()
    t0 = datetime(2026, 1, 10, 8, 0, tzinfo=UTC)
    assert tracker.below_moisture_protection_hours(1000.0) is None
    assert tracker.all_off_hours(1000.0) is None
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": None,
        "below_moisture_protection_accumulated_seconds": 0.0,
        "paused": False,
    }

    # Incomplete poll before any streak starts is ignored cleanly.
    tracker.observe(
        now=t0,
        now_monotonic=900.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=None,
        totals_complete=False,
    )
    assert tracker.below_moisture_protection_hours(900.0) is None
    assert tracker.diagnostics()["paused"] is False

    # Starts timer when airflow is 0 and FL is 30.
    tracker.observe(
        now=t0,
        now_monotonic=1000.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=0,
        totals_complete=True,
    )
    assert tracker.below_moisture_protection_hours(1000.0) == 0.0
    assert tracker.all_off_hours(1000.0) is None
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": t0.isoformat(),
        "below_moisture_protection_accumulated_seconds": 0.0,
        "paused": False,
    }

    # Wall clock jumps forward by 48h, but monotonic only advances 2h -> elapsed is 2.0h.
    t_jump = t0 + timedelta(hours=48)
    tracker.observe(
        now=t_jump,
        now_monotonic=1000.0 + 2 * 3600.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=0,
        totals_complete=True,
    )
    assert tracker.below_moisture_protection_hours(1000.0 + 2 * 3600.0) == pytest.approx(2.0)
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": t0.isoformat(),
        "below_moisture_protection_accumulated_seconds": 7200.0,
        "paused": False,
    }

    # Brief transient incomplete/invalid polls (within 30 min grace) pause accumulation
    # and hide hours while incomplete instead of counting unmeasured outage time.
    outage_start = 1000.0 + 2 * 3600.0 + 60.0
    for idx, (airflow, complete) in enumerate(
        [
            (50, False),
            (None, True),
            (-5, True),
            (cast(int, True), True),
        ]
    ):
        mono = outage_start + idx * 120.0
        tracker.observe(
            now=t0 + timedelta(hours=2, minutes=1 + idx * 2),
            now_monotonic=mono,
            moisture_protection_m3h=30.0,
            current_airflow_m3h=airflow,
            totals_complete=complete,
        )
        assert tracker.below_moisture_protection_hours(mono) is None
        assert tracker.diagnostics()["paused"] is True

    # Resuming low airflow within the 30-minute grace period resumes from 2.0h without
    # adding the unmeasured outage time.
    resume_mono = outage_start + 600.0
    tracker.observe(
        now=t0 + timedelta(hours=2, minutes=11),
        now_monotonic=resume_mono,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=15,
        totals_complete=True,
    )
    assert tracker.below_moisture_protection_hours(resume_mono) == pytest.approx(2.0)
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": t0.isoformat(),
        "below_moisture_protection_accumulated_seconds": 7200.0,
        "paused": False,
    }

    # 4 more observed hours reach 6.0h total.
    assert tracker.below_moisture_protection_hours(resume_mono + 4 * 3600.0) == pytest.approx(6.0)

    # Earlier monotonic query clamps additional delta at 0.0 instead of subtracting.
    assert tracker.below_moisture_protection_hours(resume_mono - 500.0) == pytest.approx(2.0)

    # Recovery to >= FL clears the streak.
    tracker.observe(
        now=t0 + timedelta(hours=7),
        now_monotonic=resume_mono + 5 * 3600.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=30,
        totals_complete=True,
    )
    assert tracker.below_moisture_protection_hours(resume_mono + 5 * 3600.0) is None
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": None,
        "below_moisture_protection_accumulated_seconds": 0.0,
        "paused": False,
    }


def test_under_ventilation_tracker_resets_after_long_outage() -> None:
    tracker = UnderVentilationTracker()
    t0 = datetime(2026, 1, 10, 8, 0, tzinfo=UTC)

    # Build 5 hours of observed low airflow.
    tracker.observe(
        now=t0,
        now_monotonic=1000.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=10,
        totals_complete=True,
    )
    tracker.observe(
        now=t0 + timedelta(hours=5),
        now_monotonic=1000.0 + 5 * 3600.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=10,
        totals_complete=True,
    )
    assert tracker.below_moisture_protection_hours(1000.0 + 5 * 3600.0) == pytest.approx(5.0)

    # Gateway goes offline for 7 hours with only a single incomplete poll at outage start.
    outage_mono = 1000.0 + 5 * 3600.0 + 60.0
    tracker.observe(
        now=t0 + timedelta(hours=5, minutes=1),
        now_monotonic=outage_mono,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=None,
        totals_complete=False,
    )
    assert tracker.below_moisture_protection_hours(outage_mono + 7 * 3600.0) is None

    # One low sample after a 7-hour outage must start fresh at 0.0h, NOT fire at 5h/12h.
    t_resume = t0 + timedelta(hours=12, minutes=1)
    resume_mono = outage_mono + 7 * 3600.0
    tracker.observe(
        now=t_resume,
        now_monotonic=resume_mono,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=10,
        totals_complete=True,
    )
    assert tracker.below_moisture_protection_hours(resume_mono) == 0.0
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": t_resume.isoformat(),
        "below_moisture_protection_accumulated_seconds": 0.0,
        "paused": False,
    }

    # Repeated incomplete polls lasting past the grace period reset the streak immediately.
    tracker.observe(
        now=t_resume + timedelta(hours=1),
        now_monotonic=resume_mono + 3600.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=10,
        totals_complete=True,
    )
    tracker.observe(
        now=t_resume + timedelta(hours=1, minutes=1),
        now_monotonic=resume_mono + 3660.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=None,
        totals_complete=False,
    )
    assert tracker.diagnostics()["paused"] is True

    tracker.observe(
        now=t_resume + timedelta(hours=1, minutes=32),
        now_monotonic=resume_mono + 3660.0 + UNDER_VENTILATION_OUTAGE_GRACE_SECONDS + 1.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=None,
        totals_complete=False,
    )
    assert tracker.below_moisture_protection_hours(resume_mono + 6000.0) is None
    assert tracker.diagnostics() == {
        "below_moisture_protection_since": None,
        "below_moisture_protection_accumulated_seconds": 0.0,
        "paused": False,
    }


def test_under_ventilation_tracker_resets_on_missing_or_invalid_target() -> None:
    tracker = UnderVentilationTracker()
    t0 = datetime(2026, 1, 10, 8, 0, tzinfo=UTC)

    for invalid_target in [None, 0.0, -10.0, math.nan, cast(float, True)]:
        tracker.observe(
            now=t0,
            now_monotonic=100.0,
            moisture_protection_m3h=30.0,
            current_airflow_m3h=0,
            totals_complete=True,
        )
        assert tracker.below_moisture_protection_hours(100.0) == 0.0

        tracker.observe(
            now=t0 + timedelta(hours=1),
            now_monotonic=3700.0,
            moisture_protection_m3h=invalid_target,
            current_airflow_m3h=0,
            totals_complete=True,
        )
        assert tracker.below_moisture_protection_hours(3700.0) is None
        assert tracker.diagnostics() == {
            "below_moisture_protection_since": None,
            "below_moisture_protection_accumulated_seconds": 0.0,
            "paused": False,
        }

    # Explicit reset() also clears state.
    tracker.observe(
        now=t0,
        now_monotonic=100.0,
        moisture_protection_m3h=30.0,
        current_airflow_m3h=0,
        totals_complete=True,
    )
    tracker.reset()
    assert tracker.below_moisture_protection_hours(200.0) is None
