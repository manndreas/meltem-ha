"""Tests for locally derived environmental measurements."""

from __future__ import annotations

import logging
import math

import pytest

from custom_components.meltem_ventilation.environment import (
    MOLD_RISK_CONFIRMATION_SAMPLES,
    MOLD_RISK_ELEVATED_DEW_MARGIN_K,
    MOLD_RISK_ELEVATED_RH,
    MOLD_RISK_ELEVATED_SURFACE_RH,
    MOLD_RISK_HIGH_DEW_MARGIN_K,
    MOLD_RISK_HIGH_RH,
    MOLD_RISK_HIGH_SURFACE_RH,
    MOLD_RISK_HYSTERESIS_DEW_MARGIN_K,
    MOLD_RISK_HYSTERESIS_RH,
    VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K,
    HeatRecoveryEfficiencyStatus,
    MoldRiskAssessment,
    MoldRiskBasis,
    MoldRiskHysteresis,
    MoldRiskLevel,
    absolute_humidity,
    air_change_rate,
    dehumidification_possible,
    dew_point,
    heat_loss_power,
    heat_recovery_efficiency,
    heat_recovery_efficiency_status,
    heat_recovery_power,
    mold_risk,
    room_air_change_rate,
    room_dew_point,
    room_heat_loss_power,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
    room_heat_recovery_power,
    room_mold_risk,
    surface_relative_humidity,
)
from custom_components.meltem_ventilation.models import RoomState

_ENVIRONMENT_LOGGER = "custom_components.meltem_ventilation.environment"


def _assert_optional_non_negative(actual: float | None, expected: float | None) -> None:
    """Assert an optional non-negative float with exact +0.0 handling."""

    if expected is None:
        assert actual is None
        return
    assert actual is not None
    assert math.copysign(1.0, actual) == 1.0
    if expected == 0.0:
        assert actual == 0.0
    else:
        assert actual == pytest.approx(expected)


@pytest.mark.parametrize(
    ("temperature", "humidity", "expected"),
    [
        pytest.param(20.0, 50, 8.639, id="indoor-20c-50rh"),
        pytest.param(20.0, 0, 0.0, id="dry-air-0rh"),
        pytest.param(0.0, 100, 4.85, id="freezing-saturated"),
        pytest.param(-10.0, 80, 1.89, id="winter-subzero"),
    ],
)
def test_absolute_humidity_known_values(
    temperature: float, humidity: float, expected: float
) -> None:
    actual = absolute_humidity(temperature, humidity)
    assert actual is not None
    assert math.copysign(1.0, actual) == 1.0
    if expected == 0.0:
        assert actual == 0.0
    else:
        assert actual == pytest.approx(expected, abs=0.001)


def test_absolute_humidity_canonicalizes_negative_zero() -> None:
    actual = absolute_humidity(20.0, -0.0)
    assert actual == 0.0
    assert math.copysign(1.0, actual) == 1.0


@pytest.mark.parametrize(
    ("temperature", "humidity", "expect_warning"),
    [
        pytest.param(None, 50, False, id="missing-temperature"),
        pytest.param(20.0, None, False, id="missing-humidity"),
        pytest.param(None, -1, False, id="missing-temperature-short-circuits"),
        pytest.param(math.nan, 50, True, id="nan-temperature"),
        pytest.param(20.0, math.nan, True, id="nan-humidity"),
        pytest.param(math.inf, 50, True, id="inf-temperature"),
        pytest.param(-math.inf, 50, True, id="neg-inf-temperature"),
        pytest.param(-243.5, 50, True, id="magnus-asymptote"),
        pytest.param(-273.15, 50, True, id="absolute-zero"),
        pytest.param(1e308, 50, True, id="exp-overflow-nonzero-humidity"),
        pytest.param(1e308, 0, True, id="exp-overflow-zero-humidity"),
        pytest.param(20.0, -1, True, id="humidity-below-zero"),
        pytest.param(20.0, 101, True, id="humidity-above-100"),
        pytest.param(True, 50, True, id="bool-true-temperature"),
        pytest.param(False, 50, True, id="bool-false-temperature"),
        pytest.param(20.0, True, True, id="bool-true-humidity"),
        pytest.param(20.0, False, True, id="bool-false-humidity"),
    ],
)
def test_absolute_humidity_rejects_missing_or_invalid_inputs(
    temperature: float | None,
    humidity: float | None,
    expect_warning: bool,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.WARNING, logger=_ENVIRONMENT_LOGGER):
        assert absolute_humidity(temperature, humidity) is None
    assert len(caplog.records) == (1 if expect_warning else 0)


@pytest.mark.parametrize(
    ("extract_abs", "supply_abs", "expected"),
    [
        pytest.param(9.5, 6.2, True, id="drier-supply"),
        pytest.param(8.0, 8.0, False, id="equal-moisture"),
        pytest.param(7.5, 9.1, False, id="wetter-supply"),
        pytest.param(0.0, 0.0, False, id="both-zero"),
        pytest.param(-0.0, 0.0, False, id="negative-zero-not-rejected"),
        pytest.param(0.1, 0.0, True, id="dry-supply-lowers-moisture"),
        pytest.param(-1.0, 6.2, None, id="negative-extract"),
        pytest.param(9.5, -0.1, None, id="negative-supply"),
        pytest.param(None, 6.2, None, id="missing-extract"),
        pytest.param(9.5, None, None, id="missing-supply"),
        pytest.param(math.nan, 6.2, None, id="nan-extract"),
        pytest.param(9.5, math.inf, None, id="inf-supply"),
        pytest.param(True, 6.2, None, id="bool-extract"),
    ],
)
def test_dehumidification_possible(
    extract_abs: float | None, supply_abs: float | None, expected: bool | None
) -> None:
    assert dehumidification_possible(extract_abs, supply_abs) is expected


@pytest.mark.parametrize(
    (
        "outdoor",
        "extract",
        "supply",
        "supply_flow",
        "extract_flow",
        "expected_status",
        "expected_efficiency",
    ),
    [
        pytest.param(
            4.0,
            21.5,
            19.0,
            42,
            40,
            "ok",
            (19.0 - 4.0) / (21.5 - 4.0) * 100.0,
            id="winter-heating",
        ),
        pytest.param(
            30.0,
            22.0,
            24.0,
            40,
            40,
            "ok",
            (24.0 - 30.0) / (22.0 - 30.0) * 100.0,
            id="summer-cooling",
        ),
        # Exact minimum temperature spread boundary is accepted in both seasons.
        pytest.param(20.0, 22.0, 21.5, 40, 40, "ok", 75.0, id="winter-min-spread-boundary"),
        pytest.param(22.0, 20.0, 20.5, 40, 40, "ok", 75.0, id="summer-min-spread-boundary"),
        # Clamp slight sensor overshoot into [0, 100] and avoid -0.0 in summer.
        pytest.param(0.0, 20.0, 21.0, 30, 30, "ok", 100.0, id="winter-overshoot-clamped"),
        pytest.param(5.0, 20.0, 4.0, 30, 30, "ok", 0.0, id="winter-undershoot-clamped"),
        pytest.param(30.0, 20.0, 19.0, 40, 40, "ok", 100.0, id="summer-overshoot-clamped"),
        pytest.param(30.0, 20.0, 31.0, 40, 40, "ok", 0.0, id="summer-undershoot-clamped"),
        pytest.param(20.0, 10.0, 20.0, 40, 40, "ok", 0.0, id="summer-zero-ratio-avoids-neg-zero"),
        # Frost-protection / underpressure: infiltration (extract - supply) adds unrecovered load.
        pytest.param(
            -10.0,
            21.0,
            20.0,
            20,
            60,
            "ok",
            (20.0 / 60.0) * (30.0 / 31.0) * 100.0,
            id="frost-protection-underpressure",
        ),
        pytest.param(
            -10.0,
            21.0,
            22.0,
            20,
            60,
            "ok",
            (20.0 / 60.0) * 100.0,
            id="frost-protection-supply-overshoot-clamped",
        ),
        # Overpressure: recovered fraction cannot exceed extract-to-supply flow ratio.
        pytest.param(
            0.0,
            20.0,
            6.0,
            60,
            20,
            "ok",
            30.0,
            id="overpressure-within-extract-capacity",
        ),
        pytest.param(
            0.0,
            20.0,
            8.0,
            60,
            20,
            "ok",
            (20.0 / 60.0) * 100.0,
            id="overpressure-capped-at-extract-capacity",
        ),
        pytest.param(
            30.0,
            22.0,
            24.0,
            20,
            60,
            "ok",
            25.0,
            id="summer-cooling-underpressure",
        ),
        # Stopped or one-sided airflow performs no heat exchange.
        pytest.param(4.0, 21.5, 19.0, 0, 0, "fans_stopped", None, id="both-fans-stopped"),
        pytest.param(4.0, 21.5, 19.0, 0, 40, "fans_stopped", None, id="supply-fan-stopped"),
        pytest.param(4.0, 21.5, 19.0, 40, 0, "fans_stopped", None, id="extract-fan-stopped"),
        # Temperature spread below 2 K is too narrow for a meaningful ratio.
        pytest.param(
            20.0,
            21.9,
            21.5,
            40,
            40,
            "temperature_spread_too_small",
            None,
            id="winter-spread-too-small",
        ),
        pytest.param(
            21.9,
            20.0,
            20.5,
            40,
            40,
            "temperature_spread_too_small",
            None,
            id="summer-spread-too-small",
        ),
        pytest.param(
            20.0,
            20.0,
            20.0,
            40,
            40,
            "temperature_spread_too_small",
            None,
            id="zero-spread",
        ),
        # Status precedence: missing/invalid inputs beat fans_stopped; fans_stopped beats spread.
        pytest.param(
            None,
            21.5,
            19.0,
            0,
            0,
            "missing_readings",
            None,
            id="missing-beats-fans-stopped",
        ),
        pytest.param(
            4.0,
            21.5,
            19.0,
            0,
            -1,
            "missing_readings",
            None,
            id="negative-flow-beats-fans-stopped",
        ),
        pytest.param(
            20.0,
            20.5,
            20.2,
            0,
            0,
            "fans_stopped",
            None,
            id="fans-stopped-beats-small-spread",
        ),
        # Negative airflow, overflowing deltas, missing, non-finite, and bool inputs.
        pytest.param(4.0, 21.5, 19.0, -1, 40, "missing_readings", None, id="negative-supply-flow"),
        pytest.param(4.0, 21.5, 19.0, 40, -1, "missing_readings", None, id="negative-extract-flow"),
        pytest.param(
            -1e308,
            1e308,
            1e308,
            40,
            40,
            "missing_readings",
            None,
            id="both-deltas-overflow",
        ),
        pytest.param(
            -1e308,
            1e308,
            0.0,
            40,
            40,
            "missing_readings",
            None,
            id="in-out-delta-overflow",
        ),
        pytest.param(
            -1e308,
            -1e307,
            1e308,
            40,
            40,
            "missing_readings",
            None,
            id="supply-delta-overflow",
        ),
        pytest.param(None, 21.5, 19.0, 40, 40, "missing_readings", None, id="missing-outdoor"),
        pytest.param(4.0, math.inf, 19.0, 40, 40, "missing_readings", None, id="inf-extract"),
        pytest.param(4.0, 21.5, math.nan, 40, 40, "missing_readings", None, id="nan-supply"),
        pytest.param(4.0, 21.5, 19.0, True, 40, "missing_readings", None, id="bool-supply-flow"),
    ],
)
def test_heat_recovery_efficiency_and_status(
    outdoor: float | None,
    extract: float | None,
    supply: float | None,
    supply_flow: int | None,
    extract_flow: int | None,
    expected_status: HeatRecoveryEfficiencyStatus,
    expected_efficiency: float | None,
) -> None:
    actual = heat_recovery_efficiency(outdoor, extract, supply, supply_flow, extract_flow)
    status = heat_recovery_efficiency_status(outdoor, extract, supply, supply_flow, extract_flow)
    assert status == expected_status
    _assert_optional_non_negative(actual, expected_efficiency)


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow", "expected"),
    [
        pytest.param(
            4.0,
            21.5,
            19.0,
            42,
            40,
            42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (19.0 - 4.0),
            id="winter-heating-uses-supply-flow",
        ),
        pytest.param(
            -10.0,
            21.0,
            20.0,
            20,
            60,
            20 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * 30.0,
            id="frost-protection-underpressure-recovered",
        ),
        pytest.param(
            -10.0,
            21.0,
            22.0,
            20,
            60,
            20 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * 31.0,
            id="frost-protection-supply-overshoot-capped-at-extract-temp",
        ),
        pytest.param(
            0.0,
            20.0,
            8.0,
            60,
            20,
            20 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * 20.0,
            id="overpressure-capped-at-extract-thermal-load",
        ),
        # Zero or one-sided airflow recovers 0 W.
        pytest.param(4.0, 21.5, 19.0, 0, 0, 0.0, id="both-fans-stopped"),
        pytest.param(4.0, 21.5, 19.0, 50, 0, 0.0, id="extract-fan-stopped"),
        pytest.param(4.0, 21.5, 19.0, 0, 50, 0.0, id="supply-fan-stopped"),
        # Summer or boundary conditions (extract <= outdoor or supply <= outdoor) recover 0 W.
        pytest.param(26.0, 22.0, 26.5, 40, 40, 0.0, id="summer-outdoor-above-extract"),
        pytest.param(20.0, 20.0, 21.0, 40, 40, 0.0, id="outdoor-equals-extract"),
        pytest.param(10.0, 20.0, 9.5, 40, 40, 0.0, id="supply-below-outdoor"),
        pytest.param(10.0, 20.0, 10.0, 40, 40, 0.0, id="supply-equals-outdoor"),
        # Invalid, negative, bool, and overflowing inputs return None.
        pytest.param(4.0, 21.5, 19.0, -5, 40, None, id="negative-supply-flow"),
        pytest.param(4.0, 21.5, 19.0, 40, -5, None, id="negative-extract-flow"),
        pytest.param(4.0, 21.5, 19.0, 0, -5, None, id="negative-flow-beats-zero-flow"),
        pytest.param(-1e308, 1e308, 1e308, 40, 40, None, id="delta-overflow"),
        pytest.param(0.0, 1e308, 1e308, 40, 40, None, id="product-overflow"),
        pytest.param(None, 21.5, 19.0, 40, 40, None, id="missing-outdoor"),
        pytest.param(4.0, 21.5, math.nan, 40, 40, None, id="nan-supply"),
        pytest.param(4.0, 21.5, 19.0, None, 40, None, id="missing-supply-flow"),
        pytest.param(4.0, 21.5, 19.0, True, 40, None, id="bool-supply-flow"),
    ],
)
def test_heat_recovery_power(
    outdoor: float | None,
    extract: float | None,
    supply: float | None,
    supply_flow: int | None,
    extract_flow: int | None,
    expected: float | None,
) -> None:
    actual = heat_recovery_power(outdoor, extract, supply, supply_flow, extract_flow)
    _assert_optional_non_negative(actual, expected)


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow", "expected"),
    [
        pytest.param(
            4.0,
            21.5,
            19.0,
            42,
            40,
            42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (21.5 - 19.0),
            id="winter-heating-uses-supply-flow",
        ),
        pytest.param(
            -10.0,
            21.0,
            20.0,
            20,
            60,
            428.4,
            id="frost-protection-includes-cold-infiltration-loss",
        ),
        pytest.param(
            -10.0,
            21.0,
            22.0,
            20,
            60,
            40 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * 31.0,
            id="frost-protection-supply-overshoot-still-counts-infiltration-loss",
        ),
        pytest.param(
            0.0,
            20.0,
            8.0,
            60,
            20,
            272.0,
            id="overpressure-respects-closed-energy-balance",
        ),
        pytest.param(
            10.0,
            20.0,
            9.5,
            40,
            40,
            40 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * 10.0,
            id="supply-below-outdoor-loses-full-ventilation-load",
        ),
        # Zero in both directions has 0 W loss; one-sided airflow is unknown (None).
        pytest.param(4.0, 21.5, 19.0, 0, 0, 0.0, id="both-fans-stopped"),
        pytest.param(4.0, 21.5, 19.0, 50, 0, None, id="extract-fan-stopped"),
        pytest.param(4.0, 21.5, 19.0, 0, 50, None, id="supply-fan-stopped"),
        # Summer or boundary conditions (extract <= outdoor or extract <= supply) have 0 W loss.
        pytest.param(26.0, 22.0, 21.0, 40, 40, 0.0, id="summer-outdoor-above-extract"),
        pytest.param(22.0, 22.0, 21.0, 40, 40, 0.0, id="outdoor-equals-extract"),
        pytest.param(4.0, 20.0, 20.5, 40, 40, 0.0, id="supply-above-extract"),
        pytest.param(4.0, 20.0, 20.0, 40, 40, 0.0, id="supply-equals-extract"),
        # Invalid, negative, bool, and overflowing inputs return None.
        pytest.param(4.0, 21.5, 19.0, -5, 40, None, id="negative-supply-flow"),
        pytest.param(4.0, 21.5, 19.0, 40, -5, None, id="negative-extract-flow"),
        pytest.param(4.0, 21.5, 19.0, -5, -5, None, id="both-flows-negative"),
        pytest.param(-1e308, 1e308, -1e308, 40, 40, None, id="delta-overflow"),
        pytest.param(0.0, 1e308, 0.0, 40, 40, None, id="product-overflow"),
        pytest.param(None, 21.5, 19.0, 40, 40, None, id="missing-outdoor"),
        pytest.param(4.0, 21.5, math.nan, 40, 40, None, id="nan-supply"),
        pytest.param(4.0, 21.5, 19.0, None, 40, None, id="missing-supply-flow"),
        pytest.param(4.0, 21.5, 19.0, 40, True, None, id="bool-extract-flow"),
    ],
)
def test_heat_loss_power(
    outdoor: float | None,
    extract: float | None,
    supply: float | None,
    supply_flow: int | None,
    extract_flow: int | None,
    expected: float | None,
) -> None:
    actual = heat_loss_power(outdoor, extract, supply, supply_flow, extract_flow)
    _assert_optional_non_negative(actual, expected)


def test_room_thermal_wrappers() -> None:
    state = RoomState(
        outdoor_air_temperature=4.0,
        extract_air_temperature=21.5,
        supply_air_temperature=19.0,
        supply_air_flow=42,
        extract_air_flow=40,
    )
    assert room_heat_recovery_efficiency_status(state) == "ok"
    assert room_heat_recovery_efficiency(state) == pytest.approx(
        (19.0 - 4.0) / (21.5 - 4.0) * 100.0
    )
    assert room_heat_recovery_power(state) == pytest.approx(
        42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (19.0 - 4.0)
    )
    assert room_heat_loss_power(state) == pytest.approx(
        42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (21.5 - 19.0)
    )

    empty = RoomState()
    assert room_heat_recovery_efficiency_status(empty) == "missing_readings"
    assert room_heat_recovery_efficiency(empty) is None
    assert room_heat_recovery_power(empty) is None
    assert room_heat_loss_power(empty) is None


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow"),
    [
        pytest.param(4.0, 21.5, 19.0, 40, 40, id="balanced"),
        pytest.param(-10.0, 21.0, 20.0, 20, 60, id="frost-protection-underpressure"),
        pytest.param(-10.0, 21.0, 22.0, 20, 60, id="frost-protection-overshoot"),
        pytest.param(0.0, 20.0, 6.0, 60, 20, id="overpressure-below-cap"),
        pytest.param(0.0, 20.0, 8.0, 60, 20, id="overpressure-above-cap"),
        pytest.param(10.0, 20.0, 9.0, 40, 40, id="zero-recovery-heating"),
    ],
)
def test_closed_sensible_energy_balance_invariant(
    outdoor: float,
    extract: float,
    supply: float,
    supply_flow: int,
    extract_flow: int,
) -> None:
    """Recovered power plus heat loss must equal the gross ventilation heating load."""
    gross = (
        max(supply_flow, extract_flow) * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (extract - outdoor)
    )
    recovered = heat_recovery_power(outdoor, extract, supply, supply_flow, extract_flow)
    loss = heat_loss_power(outdoor, extract, supply, supply_flow, extract_flow)
    efficiency = heat_recovery_efficiency(outdoor, extract, supply, supply_flow, extract_flow)

    assert recovered is not None
    assert loss is not None
    assert efficiency is not None
    assert recovered + loss == pytest.approx(gross)
    assert efficiency == pytest.approx(recovered / gross * 100.0)


@pytest.mark.parametrize(
    ("temperature", "humidity", "expected"),
    [
        pytest.param(20.0, 50.0, 9.27, id="indoor-20c-50rh"),
        pytest.param(20.0, 100.0, 20.0, id="saturated-20c"),
        pytest.param(0.0, 100.0, 0.0, id="freezing-saturated"),
        pytest.param(-0.0, 100.0, 0.0, id="negative-zero-saturated"),
        pytest.param(-10.0, 80.0, -12.794, id="winter-subzero"),
        pytest.param(20.0, 60.0, 12.007, id="indoor-20c-60rh"),
    ],
)
def test_dew_point_known_values(temperature: float, humidity: float, expected: float) -> None:
    actual = dew_point(temperature, humidity)
    assert actual is not None
    if expected == 0.0:
        assert actual == 0.0
        assert math.copysign(1.0, actual) == 1.0
    else:
        assert actual == pytest.approx(expected, abs=0.01)


@pytest.mark.parametrize(
    ("temperature", "humidity", "expect_warning"),
    [
        pytest.param(None, 50.0, False, id="missing-temperature"),
        pytest.param(20.0, None, False, id="missing-humidity"),
        pytest.param(None, -1.0, False, id="missing-temperature-short-circuits"),
        pytest.param(20.0, 0.0, False, id="zero-humidity-undefined-no-warning"),
        pytest.param(20.0, -0.0, False, id="negative-zero-humidity-no-warning"),
        pytest.param(math.nan, 50.0, True, id="nan-temperature"),
        pytest.param(20.0, math.nan, True, id="nan-humidity"),
        pytest.param(math.inf, 50.0, True, id="inf-temperature"),
        pytest.param(-math.inf, 50.0, True, id="neg-inf-temperature"),
        pytest.param(20.0, math.inf, True, id="inf-humidity"),
        pytest.param(-243.5, 50.0, True, id="magnus-asymptote"),
        pytest.param(-273.15, 50.0, True, id="absolute-zero"),
        pytest.param(1e308, 50.0, True, id="exponent-overflow"),
        pytest.param(1e300, 100.0, True, id="zero-denominator-guard"),
        pytest.param(20.0, -1.0, True, id="humidity-below-zero"),
        pytest.param(20.0, 101.0, True, id="humidity-above-100"),
        pytest.param(True, 50.0, True, id="bool-true-temperature"),
        pytest.param(False, 50.0, True, id="bool-false-temperature"),
        pytest.param(20.0, True, True, id="bool-true-humidity"),
        pytest.param(20.0, False, True, id="bool-false-humidity"),
        pytest.param(math.nan, 0.0, True, id="nan-temperature-with-zero-humidity"),
    ],
)
def test_dew_point_rejects_missing_or_invalid_inputs(
    temperature: float | None,
    humidity: float | None,
    expect_warning: bool,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.WARNING, logger=_ENVIRONMENT_LOGGER):
        assert dew_point(temperature, humidity) is None
    assert len(caplog.records) == (1 if expect_warning else 0)


@pytest.mark.parametrize(
    ("air_temp", "air_humidity", "surface_temp", "expected"),
    [
        pytest.param(20.0, 60.0, 14.0, 87.78, id="cold-wall-high-risk"),
        pytest.param(20.0, 50.0, 17.0, 60.34, id="mild-wall-low-risk"),
        pytest.param(20.0, 55.0, 20.0, 55.0, id="isothermal-surface"),
        pytest.param(20.0, 0.0, 14.0, 0.0, id="dry-air-zero-surface-rh"),
        pytest.param(20.0, -0.0, 14.0, 0.0, id="negative-zero-rh-canonicalized"),
        pytest.param(20.0, 80.0, 10.0, 100.0, id="condensing-surface-clamped"),
        pytest.param(20.0, 50.0, -243.0, 100.0, id="extreme-cold-surface-overflow-clamped"),
        pytest.param(-243.0, 50.0, 20.0, 0.0, id="extreme-cold-air-underflow-to-zero"),
        pytest.param(-5.0, 70.0, -10.0, 100.0, id="subzero-condensation-clamped"),
    ],
)
def test_surface_relative_humidity_known_values(
    air_temp: float, air_humidity: float, surface_temp: float, expected: float
) -> None:
    actual = surface_relative_humidity(air_temp, air_humidity, surface_temp)
    assert actual is not None
    assert math.copysign(1.0, actual) == 1.0
    if expected in (0.0, 100.0):
        assert actual == expected
    else:
        assert actual == pytest.approx(expected, abs=0.05)


@pytest.mark.parametrize(
    ("air_temp", "air_humidity", "surface_temp"),
    [
        pytest.param(None, 50.0, 14.0, id="missing-air-temp"),
        pytest.param(20.0, None, 14.0, id="missing-air-humidity"),
        pytest.param(20.0, 50.0, None, id="missing-surface-temp"),
        pytest.param(math.nan, 50.0, 14.0, id="nan-air-temp"),
        pytest.param(20.0, math.inf, 14.0, id="inf-air-humidity"),
        pytest.param(20.0, 50.0, -math.inf, id="neg-inf-surface-temp"),
        pytest.param(-243.5, 50.0, 14.0, id="air-temp-asymptote"),
        pytest.param(20.0, 50.0, -243.5, id="surface-temp-asymptote"),
        pytest.param(20.0, 50.0, -250.0, id="surface-temp-below-asymptote"),
        pytest.param(20.0, -0.1, 14.0, id="humidity-below-zero"),
        pytest.param(20.0, 100.1, 14.0, id="humidity-above-100"),
        pytest.param(1e308, 50.0, 14.0, id="air-exponent-overflow"),
        pytest.param(20.0, 50.0, 1e308, id="surface-exponent-overflow"),
        pytest.param(True, 50.0, 14.0, id="bool-air-temp"),
        pytest.param(20.0, False, 14.0, id="bool-air-humidity"),
        pytest.param(20.0, 50.0, True, id="bool-surface-temp"),
    ],
)
def test_surface_relative_humidity_rejects_invalid_inputs(
    air_temp: float | None,
    air_humidity: float | None,
    surface_temp: float | None,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.WARNING, logger=_ENVIRONMENT_LOGGER):
        assert surface_relative_humidity(air_temp, air_humidity, surface_temp) is None
    assert len(caplog.records) == 0


@pytest.mark.parametrize(
    ("temperature", "humidity", "surface_temperature", "expected_level", "expected_basis"),
    [
        # Extract-air-only classification at and around thresholds.
        pytest.param(20.0, 64.9, None, "low", "extract_air", id="extract-below-elevated"),
        pytest.param(
            20.0,
            MOLD_RISK_ELEVATED_RH,
            None,
            "elevated",
            "extract_air",
            id="extract-at-elevated",
        ),
        pytest.param(20.0, 74.9, None, "elevated", "extract_air", id="extract-below-high"),
        pytest.param(
            20.0,
            MOLD_RISK_HIGH_RH,
            None,
            "high",
            "extract_air",
            id="extract-at-high",
        ),
        # Invalid surface temperatures fall back to extract_air basis.
        pytest.param(20.0, 50.0, math.nan, "low", "extract_air", id="nan-surface-fallback"),
        pytest.param(20.0, 70.0, math.inf, "elevated", "extract_air", id="inf-surface-fallback"),
        pytest.param(20.0, 80.0, -243.5, "high", "extract_air", id="asymptote-surface-fallback"),
        pytest.param(20.0, 50.0, True, "low", "extract_air", id="bool-surface-fallback"),
        # Surface-temperature classification reference cases.
        pytest.param(20.0, 50.0, 17.0, "low", "surface_temperature", id="surface-low-risk"),
        pytest.param(
            20.0, 50.0, 14.0, "elevated", "surface_temperature", id="surface-rh-elevated-risk"
        ),
        pytest.param(
            20.0, 60.0, 14.0, "high", "surface_temperature", id="surface-rh-and-margin-high-risk"
        ),
        # Warm surface cannot downgrade already-humid extract air.
        pytest.param(
            20.0, 66.0, 28.0, "elevated", "surface_temperature", id="extract-rh-drives-elevated"
        ),
        pytest.param(20.0, 76.0, 28.0, "high", "surface_temperature", id="extract-rh-drives-high"),
        # Subzero cold surface triggers margin threshold even when surface_rh < 70%.
        pytest.param(
            -30.0,
            45.0,
            -35.0,
            "elevated",
            "surface_temperature",
            id="margin-drives-elevated-subzero",
        ),
        # Huge finite surface temperature yields surface_rh=None while keeping surface basis.
        pytest.param(
            20.0, 50.0, 1e308, "low", "surface_temperature", id="huge-surface-temp-low-risk"
        ),
    ],
)
def test_mold_risk_classification(
    temperature: float,
    humidity: float,
    surface_temperature: float | None,
    expected_level: MoldRiskLevel,
    expected_basis: MoldRiskBasis,
) -> None:
    assessment = mold_risk(
        temperature,
        humidity,
        surface_temperature=surface_temperature,
        extract_air_moving=True,
    )
    assert isinstance(assessment, MoldRiskAssessment)
    assert assessment.level == expected_level
    assert assessment.basis == expected_basis
    assert assessment.extract_air_moving is True
    expected_dp = dew_point(temperature, humidity)
    assert expected_dp is not None
    assert assessment.dew_point_c == pytest.approx(expected_dp)

    if expected_basis == "extract_air":
        assert assessment.surface_relative_humidity is None
        assert assessment.dew_point_margin_k is None
    else:
        assert surface_temperature is not None
        assert assessment.dew_point_margin_k == pytest.approx(surface_temperature - expected_dp)
        expected_surface_rh = surface_relative_humidity(temperature, humidity, surface_temperature)
        if expected_surface_rh is None:
            assert assessment.surface_relative_humidity is None
        else:
            assert assessment.surface_relative_humidity == pytest.approx(expected_surface_rh)


def test_mold_risk_exact_margin_and_surface_rh_boundaries() -> None:
    # Exact dew-point margin boundaries (4.0 K -> elevated, 2.0 K -> high).
    dp = dew_point(-30.0, 45.0)
    assert dp is not None
    at_elevated_margin = mold_risk(
        -30.0, 45.0, surface_temperature=dp + MOLD_RISK_ELEVATED_DEW_MARGIN_K
    )
    assert at_elevated_margin is not None
    assert at_elevated_margin.surface_relative_humidity is not None
    assert at_elevated_margin.surface_relative_humidity < MOLD_RISK_ELEVATED_SURFACE_RH
    assert at_elevated_margin.dew_point_margin_k == pytest.approx(MOLD_RISK_ELEVATED_DEW_MARGIN_K)
    assert at_elevated_margin.level == "elevated"

    at_high_margin = mold_risk(-30.0, 45.0, surface_temperature=dp + MOLD_RISK_HIGH_DEW_MARGIN_K)
    assert at_high_margin is not None
    assert at_high_margin.dew_point_margin_k == pytest.approx(MOLD_RISK_HIGH_DEW_MARGIN_K)
    assert at_high_margin.level == "high"

    # Surface RH crossing 70% (with margin > 4 K) and 80% (with margin > 2 K).
    below_elevated_surface_rh = mold_risk(20.0, 50.0, surface_temperature=14.7)
    assert below_elevated_surface_rh is not None
    assert below_elevated_surface_rh.surface_relative_humidity is not None
    assert below_elevated_surface_rh.surface_relative_humidity < MOLD_RISK_ELEVATED_SURFACE_RH
    assert below_elevated_surface_rh.dew_point_margin_k is not None
    assert below_elevated_surface_rh.dew_point_margin_k > MOLD_RISK_ELEVATED_DEW_MARGIN_K
    assert below_elevated_surface_rh.level == "low"

    at_elevated_surface_rh = mold_risk(20.0, 50.0, surface_temperature=14.65)
    assert at_elevated_surface_rh is not None
    assert at_elevated_surface_rh.surface_relative_humidity is not None
    assert at_elevated_surface_rh.surface_relative_humidity >= MOLD_RISK_ELEVATED_SURFACE_RH
    assert at_elevated_surface_rh.dew_point_margin_k is not None
    assert at_elevated_surface_rh.dew_point_margin_k > MOLD_RISK_ELEVATED_DEW_MARGIN_K
    assert at_elevated_surface_rh.level == "elevated"

    below_high_surface_rh = mold_risk(25.0, 55.0, surface_temperature=19.0)
    assert below_high_surface_rh is not None
    assert below_high_surface_rh.surface_relative_humidity is not None
    assert below_high_surface_rh.surface_relative_humidity < MOLD_RISK_HIGH_SURFACE_RH
    assert below_high_surface_rh.dew_point_margin_k is not None
    assert below_high_surface_rh.dew_point_margin_k > MOLD_RISK_HIGH_DEW_MARGIN_K
    assert below_high_surface_rh.level == "elevated"

    at_high_surface_rh = mold_risk(25.0, 55.0, surface_temperature=18.5)
    assert at_high_surface_rh is not None
    assert at_high_surface_rh.surface_relative_humidity is not None
    assert at_high_surface_rh.surface_relative_humidity >= MOLD_RISK_HIGH_SURFACE_RH
    assert at_high_surface_rh.dew_point_margin_k is not None
    assert at_high_surface_rh.dew_point_margin_k > MOLD_RISK_HIGH_DEW_MARGIN_K
    assert at_high_surface_rh.level == "high"

    # Zero dew-point margin canonicalizes -0.0 to +0.0.
    zero_margin = mold_risk(0.0, 100.0, surface_temperature=-0.0)
    assert zero_margin is not None
    assert zero_margin.dew_point_margin_k == 0.0
    assert math.copysign(1.0, zero_margin.dew_point_margin_k) == 1.0


@pytest.mark.parametrize(
    ("temperature", "humidity"),
    [
        pytest.param(None, 50.0, id="missing-temperature"),
        pytest.param(20.0, None, id="missing-humidity"),
        pytest.param(20.0, 0.0, id="zero-humidity"),
        pytest.param(math.nan, 50.0, id="nan-temperature"),
        pytest.param(20.0, 105.0, id="humidity-out-of-range"),
        pytest.param(True, 50.0, id="bool-temperature"),
    ],
)
def test_mold_risk_returns_none_when_dew_point_unavailable(
    temperature: float | None, humidity: float | None
) -> None:
    assert mold_risk(temperature, humidity, surface_temperature=14.0) is None


@pytest.mark.parametrize(
    ("supply_flow", "extract_flow", "room_volume_m3", "expected"),
    [
        pytest.param(30, 30, 60.0, 0.5, id="balanced-flow"),
        pytest.param(45, 0, 30.0, 1.5, id="supply-only-cross-vent"),
        pytest.param(0, 60, 30.0, 2.0, id="extract-only-cross-vent"),
        pytest.param(42, 36, 40.0, 1.05, id="unbalanced-uses-max-flow"),
        pytest.param(0, 0, 30.0, 0.0, id="fans-stopped-zero-ach"),
        pytest.param(None, 30, 30.0, None, id="missing-supply-flow"),
        pytest.param(30, None, 30.0, None, id="missing-extract-flow"),
        pytest.param(30, 30, None, None, id="missing-volume"),
        pytest.param(-1, 30, 30.0, None, id="negative-supply-flow"),
        pytest.param(30, -1, 30.0, None, id="negative-extract-flow"),
        pytest.param(30, 30, 0.0, None, id="zero-volume"),
        pytest.param(30, 30, -0.0, None, id="negative-zero-volume"),
        pytest.param(30, 30, -10.0, None, id="negative-volume"),
        pytest.param(30, 30, math.nan, None, id="nan-volume"),
        pytest.param(30, 30, math.inf, None, id="inf-volume"),
        pytest.param(True, 30, 30.0, None, id="bool-supply-flow"),
        pytest.param(30, False, 30.0, None, id="bool-extract-flow"),
        pytest.param(30, 30, True, None, id="bool-volume"),
        pytest.param(100, 100, 1e-308, None, id="rate-overflow-to-inf"),
    ],
)
def test_air_change_rate(
    supply_flow: int | None,
    extract_flow: int | None,
    room_volume_m3: float | None,
    expected: float | None,
) -> None:
    actual = air_change_rate(supply_flow, extract_flow, room_volume_m3)
    _assert_optional_non_negative(actual, expected)


def test_room_psychrometric_and_airflow_wrappers() -> None:
    running = RoomState(
        extract_air_temperature=20.0,
        humidity_extract_air=60,
        supply_air_flow=42,
        extract_air_flow=40,
    )
    assert room_dew_point(running) == pytest.approx(12.007, abs=0.01)

    running_risk = room_mold_risk(running, surface_temperature=14.0)
    assert running_risk is not None
    assert running_risk.level == "high"
    assert running_risk.basis == "surface_temperature"
    assert running_risk.extract_air_moving is True
    assert running_risk.surface_relative_humidity == pytest.approx(87.78, abs=0.05)

    stopped = RoomState(
        extract_air_temperature=20.0,
        humidity_extract_air=50,
        supply_air_flow=0,
        extract_air_flow=0,
    )
    stopped_risk = room_mold_risk(stopped)
    assert stopped_risk is not None
    assert stopped_risk.level == "low"
    assert stopped_risk.basis == "extract_air"
    assert stopped_risk.extract_air_moving is False

    unknown_flow = RoomState(
        extract_air_temperature=20.0,
        humidity_extract_air=68,
        extract_air_flow=None,
    )
    unknown_flow_risk = room_mold_risk(unknown_flow)
    assert unknown_flow_risk is not None
    assert unknown_flow_risk.level == "elevated"
    assert unknown_flow_risk.extract_air_moving is None

    assert room_air_change_rate(running, 40.0) == pytest.approx(1.05)
    assert room_air_change_rate(stopped, 40.0) == 0.0
    assert room_air_change_rate(running, None) is None

    empty = RoomState()
    assert room_dew_point(empty) is None
    assert room_mold_risk(empty) is None
    assert room_air_change_rate(empty, 40.0) is None


def test_mold_risk_hysteresis_suppresses_spikes_and_applies_step_down_deadband() -> None:
    assert MOLD_RISK_CONFIRMATION_SAMPLES == 2
    assert MOLD_RISK_HYSTERESIS_RH == 2.0
    assert MOLD_RISK_HYSTERESIS_DEW_MARGIN_K == 0.5

    smoother = MoldRiskHysteresis()
    assert smoother.level is None

    # Initial reading establishes baseline immediately.
    first = smoother.update(mold_risk(20.0, 55.0), humidity=55.0)
    assert first is not None and first.level == "low"
    assert smoother.level == "low"

    # Single-sample high humidity spike does not flap the smoothed level.
    spike = smoother.update(mold_risk(20.0, 76.0), humidity=76.0)
    assert spike is not None and spike.level == "low"
    recovered = smoother.update(mold_risk(20.0, 55.0), humidity=55.0)
    assert recovered is not None and recovered.level == "low"

    # Two consecutive high readings confirm escalation to high.
    pending_high = smoother.update(mold_risk(20.0, 75.0), humidity=75.0)
    assert pending_high is not None and pending_high.level == "low"
    confirmed_high = smoother.update(mold_risk(20.0, 75.0), humidity=75.0)
    assert confirmed_high is not None and confirmed_high.level == "high"

    # Step-down 2% RH deadband prevents boundary oscillation around 75%.
    for rh in (74.0, 73.0, 74.5):
        held = smoother.update(mold_risk(20.0, rh), humidity=rh)
        assert held is not None and held.level == "high"

    # Dropping below 73% clears the high deadband and settles cleanly at elevated.
    dropped_elevated = smoother.update(mold_risk(20.0, 72.5), humidity=72.5)
    assert dropped_elevated is not None and dropped_elevated.level == "elevated"

    # Bouncing inside elevated (74%) stays elevated; 2% deadband holds down to 63%.
    for rh in (74.0, 64.0, 63.0):
        held_elevated = smoother.update(mold_risk(20.0, rh), humidity=rh)
        assert held_elevated is not None and held_elevated.level == "elevated"

    # Dropping below 63% clears elevated back to low.
    dropped_low = smoother.update(mold_risk(20.0, 62.5), humidity=62.5)
    assert dropped_low is not None and dropped_low.level == "low"

    # Gradual ramp (low -> elevated -> high -> high) promotes to elevated on sample 2, high on 3.
    assert smoother.update(mold_risk(20.0, 68.0), humidity=68.0) is not None
    assert smoother.level == "low"
    ramp_two = smoother.update(mold_risk(20.0, 76.0), humidity=76.0)
    assert ramp_two is not None and ramp_two.level == "elevated"
    ramp_three = smoother.update(mold_risk(20.0, 76.0), humidity=76.0)
    assert ramp_three is not None and ramp_three.level == "high"

    # Missing reading resets hysteresis cleanly.
    assert smoother.update(None) is None
    assert smoother.level is None


def test_mold_risk_hysteresis_surface_deadband_basis_switch_and_validation() -> None:
    smoother = MoldRiskHysteresis(confirm_samples=1)

    # Initial extract_air low, then switching basis to surface_temperature re-baselines cleanly.
    assert smoother.update(mold_risk(20.0, 55.0), humidity=55.0) is not None
    assert smoother.level == "low"

    # Cold surface -> high risk (surface_rh ~87.8%).
    cold_wall = smoother.update(
        mold_risk(20.0, 60.0, surface_temperature=14.0),
        humidity=60.0,
    )
    assert cold_wall is not None
    assert cold_wall.basis == "surface_temperature"
    assert cold_wall.level == "high"

    # Surface RH at ~78.6% (< 80% raw, >= 78% deadband) holds high without flapping.
    near_boundary = smoother.update(
        mold_risk(20.0, 60.0, surface_temperature=15.65),
        humidity=60.0,
    )
    assert near_boundary is not None
    assert near_boundary.surface_relative_humidity is not None
    assert 78.0 <= near_boundary.surface_relative_humidity < 80.0
    assert near_boundary.level == "high"

    # Dew-point margin deadband (margin = 2.4 K <= 2.5 K) also holds high in subzero conditions.
    dp = dew_point(-30.0, 45.0)
    assert dp is not None
    margin_smoother = MoldRiskHysteresis()
    assert (
        margin_smoother.update(mold_risk(-30.0, 45.0, surface_temperature=dp + 2.0), humidity=45.0)
        is not None
    )
    assert margin_smoother.level == "high"
    held_margin = margin_smoother.update(
        mold_risk(-30.0, 45.0, surface_temperature=dp + 2.4), humidity=45.0
    )
    assert held_margin is not None and held_margin.level == "high"
    cleared_margin = margin_smoother.update(
        mold_risk(-30.0, 45.0, surface_temperature=dp + 3.0), humidity=45.0
    )
    assert cleared_margin is not None and cleared_margin.level == "elevated"

    # Constructor guards reject invalid parameters.
    with pytest.raises(ValueError, match="confirm_samples"):
        MoldRiskHysteresis(confirm_samples=0)
    with pytest.raises(ValueError, match="confirm_samples"):
        MoldRiskHysteresis(confirm_samples=True)
    with pytest.raises(ValueError, match="hysteresis_rh"):
        MoldRiskHysteresis(hysteresis_rh=-1.0)
    with pytest.raises(ValueError, match="hysteresis_dew_margin_k"):
        MoldRiskHysteresis(hysteresis_dew_margin_k=math.nan)
