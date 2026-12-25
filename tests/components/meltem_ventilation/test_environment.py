"""Tests for locally derived environmental measurements."""

import logging
import math

import pytest

from custom_components.meltem_ventilation.environment import (
    VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K,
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


@pytest.mark.parametrize(
    ("temperature", "humidity", "expected"),
    [(20.0, 50, 8.639), (20.0, 0, 0.0), (0.0, 100, 4.85)],
)
def test_absolute_humidity_known_values(temperature: float, humidity: int, expected: float) -> None:
    assert absolute_humidity(temperature, humidity) == pytest.approx(expected, abs=0.001)


def test_absolute_humidity_canonicalizes_negative_zero() -> None:
    actual = absolute_humidity(20.0, -0.0)
    assert actual == 0.0
    assert math.copysign(1.0, actual) == 1.0


@pytest.mark.parametrize(
    ("temperature", "humidity", "expect_warning"),
    [
        (None, 50, False),
        (20.0, None, False),
        (math.nan, 50, True),
        (math.inf, 50, True),
        (-243.5, 50, True),
        (1e308, 50, True),
        (1e308, 0, True),
        (20.0, -1, True),
        (20.0, 101, True),
        (True, 50, True),
        (False, 50, True),
        (20.0, True, True),
        (20.0, False, True),
    ],
)
def test_absolute_humidity_rejects_missing_or_invalid_inputs(
    temperature: float | None,
    humidity: float | None,
    expect_warning: bool,
    caplog: pytest.LogCaptureFixture,
) -> None:
    with caplog.at_level(logging.WARNING):
        assert absolute_humidity(temperature, humidity) is None
    assert bool(caplog.records) is expect_warning


@pytest.mark.parametrize(
    ("extract_abs", "supply_abs", "expected"),
    [
        (9.5, 6.2, True),
        (8.0, 8.0, False),
        (7.5, 9.1, False),
        (0.0, 0.0, False),
        (0.1, 0.0, True),
        (-1.0, 6.2, None),
        (9.5, -0.1, None),
        (None, 6.2, None),
        (9.5, None, None),
        (math.nan, 6.2, None),
        (9.5, math.inf, None),
        (True, 6.2, None),
    ],
)
def test_dehumidification_possible(
    extract_abs: float | None, supply_abs: float | None, expected: bool | None
) -> None:
    assert dehumidification_possible(extract_abs, supply_abs) is expected


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow", "expected"),
    [
        (4.0, 21.5, 19.0, 42, 40, (19.0 - 4.0) / (21.5 - 4.0) * 100.0),
        (30.0, 22.0, 24.0, 40, 40, (24.0 - 30.0) / (22.0 - 30.0) * 100.0),
        # Exact minimum temperature spread boundary is accepted in both seasons.
        (20.0, 22.0, 21.5, 40, 40, 75.0),
        (22.0, 20.0, 20.5, 40, 40, 75.0),
        # Clamp slight sensor overshoot into [0, 100] and avoid -0.0 in summer.
        (0.0, 20.0, 21.0, 30, 30, 100.0),
        (5.0, 20.0, 4.0, 30, 30, 0.0),
        (20.0, 10.0, 20.0, 40, 40, 0.0),
        # Stopped or one-sided airflow performs no heat exchange.
        (4.0, 21.5, 19.0, 0, 40, None),
        (4.0, 21.5, 19.0, 40, 0, None),
        # Negative airflow is invalid.
        (4.0, 21.5, 19.0, -1, 40, None),
        (4.0, 21.5, 19.0, 40, -1, None),
        # Temperature spread below 2 K is too narrow for a meaningful ratio.
        (20.0, 21.9, 21.5, 40, 40, None),
        # Overflowing temperature deltas are rejected rather than clamped to bogus numbers.
        (-1e308, 1e308, 1e308, 40, 40, None),
        (-1e308, 1e308, 0.0, 40, 40, None),
        (-1e308, -1e307, 1e308, 40, 40, None),
        (None, 21.5, 19.0, 40, 40, None),
        (4.0, math.inf, 19.0, 40, 40, None),
        (4.0, 21.5, 19.0, True, 40, None),
    ],
)
def test_heat_recovery_efficiency(
    outdoor: float | None,
    extract: float | None,
    supply: float | None,
    supply_flow: int | None,
    extract_flow: int | None,
    expected: float | None,
) -> None:
    actual = heat_recovery_efficiency(outdoor, extract, supply, supply_flow, extract_flow)
    status = heat_recovery_efficiency_status(outdoor, extract, supply, supply_flow, extract_flow)
    if expected is None:
        assert actual is None
        assert status != "ok"
    else:
        assert status == "ok"
        assert actual == pytest.approx(expected, abs=0.01)
        assert actual is not None
        assert math.copysign(1.0, actual) == 1.0


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow", "expected"),
    [
        (
            4.0,
            21.5,
            19.0,
            42,
            40,
            42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (19.0 - 4.0),
        ),
        # Zero or one-sided airflow recovers 0 W.
        (4.0, 21.5, 19.0, 0, 0, 0.0),
        (4.0, 21.5, 19.0, 50, 0, 0.0),
        (4.0, 21.5, 19.0, 0, 50, 0.0),
        # Summer condition (outdoor >= extract or supply <= outdoor) is not heating recovery.
        (26.0, 22.0, 26.5, 40, 40, 0.0),
        (10.0, 20.0, 9.5, 40, 40, 0.0),
        # Negative airflow and floating-point overflow return None.
        (4.0, 21.5, 19.0, -5, 40, None),
        (4.0, 21.5, 19.0, 40, -5, None),
        (-1e308, 1e308, 1e308, 40, 40, None),
        (0.0, 1e308, 1e308, 40, 40, None),
        (None, 21.5, 19.0, 40, 40, None),
        (4.0, 21.5, math.nan, 40, 40, None),
        (4.0, 21.5, 19.0, None, 40, None),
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
    if expected is None:
        assert actual is None
    else:
        assert actual == pytest.approx(expected, abs=0.01)


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow", "expected"),
    [
        (
            4.0,
            21.5,
            19.0,
            42,
            40,
            42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (21.5 - 19.0),
        ),
        # Zero in both directions has 0 W loss; one-sided airflow is unknown (None).
        (4.0, 21.5, 19.0, 0, 0, 0.0),
        (4.0, 21.5, 19.0, 50, 0, None),
        (4.0, 21.5, 19.0, 0, 50, None),
        # Summer or supply >= extract is not heating loss.
        (26.0, 22.0, 21.0, 40, 40, 0.0),
        (4.0, 20.0, 20.5, 40, 40, 0.0),
        # Negative airflow and floating-point overflow return None.
        (4.0, 21.5, 19.0, -5, -5, None),
        (-1e308, 1e308, -1e308, 40, 40, None),
        (0.0, 1e308, 0.0, 40, 40, None),
        (None, 21.5, 19.0, 40, 40, None),
        (4.0, 21.5, math.nan, 40, 40, None),
        (4.0, 21.5, 19.0, None, 40, None),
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
    if expected is None:
        assert actual is None
    else:
        assert actual == pytest.approx(expected, abs=0.01)


@pytest.mark.parametrize(
    ("outdoor", "extract", "supply", "supply_flow", "extract_flow", "expected"),
    [
        (4.0, 21.5, 19.0, 40, 40, "ok"),
        (4.0, 21.5, 19.0, 0, 40, "fans_stopped"),
        (4.0, 21.5, 19.0, 40, 0, "fans_stopped"),
        (20.0, 21.5, 21.0, 40, 40, "temperature_spread_too_small"),
        (4.0, 21.5, 19.0, -1, 40, "missing_readings"),
        (-1e308, 1e308, 1e308, 40, 40, "missing_readings"),
        (None, 21.5, 19.0, 40, 40, "missing_readings"),
        (4.0, 21.5, math.nan, 40, 40, "missing_readings"),
    ],
)
def test_heat_recovery_efficiency_status(
    outdoor: float | None,
    extract: float | None,
    supply: float | None,
    supply_flow: int | None,
    extract_flow: int | None,
    expected: str,
) -> None:
    assert (
        heat_recovery_efficiency_status(outdoor, extract, supply, supply_flow, extract_flow)
        == expected
    )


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
        (19.0 - 4.0) / (21.5 - 4.0) * 100.0, abs=0.01
    )
    assert room_heat_recovery_power(state) == pytest.approx(
        42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (19.0 - 4.0), abs=0.01
    )
    assert room_heat_loss_power(state) == pytest.approx(
        42 * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * (21.5 - 19.0), abs=0.01
    )
