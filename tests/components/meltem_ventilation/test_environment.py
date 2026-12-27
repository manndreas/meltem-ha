"""Tests for locally derived environmental measurements."""

from __future__ import annotations

import logging
import math

import pytest

from custom_components.meltem_ventilation.environment import (
    VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K,
    HeatRecoveryEfficiencyStatus,
    absolute_humidity,
    dehumidification_possible,
    heat_loss_power,
    heat_recovery_efficiency,
    heat_recovery_efficiency_status,
    heat_recovery_power,
    room_heat_loss_power,
    room_heat_recovery_efficiency,
    room_heat_recovery_efficiency_status,
    room_heat_recovery_power,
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
