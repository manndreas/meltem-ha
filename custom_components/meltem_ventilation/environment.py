"""Derived environmental measurements."""

from __future__ import annotations

import logging
import math
from typing import Final

_LOGGER = logging.getLogger(__name__)

# Standard volumetric heat capacity of air in Wh/(m³·K) per DIN V 18599 / EN 12792.
VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K: Final = 0.34
# Minimum indoor-to-outdoor temperature spread for a stable efficiency ratio.
MIN_EFFICIENCY_DELTA_T_C: Final = 2.0


def _finite_number(value: int | float | None) -> bool:
    return value is not None and not isinstance(value, bool) and math.isfinite(value)


def absolute_humidity(temperature: float | None, humidity: int | None) -> float | None:
    """Estimate absolute humidity in g/m³ from °C and relative humidity percent."""

    if temperature is None or humidity is None:
        return None
    if (
        not _finite_number(temperature)
        or not _finite_number(humidity)
        or temperature <= -243.5
        or not 0 <= humidity <= 100
    ):
        _LOGGER.warning(
            "Cannot calculate absolute humidity from temperature %s and humidity %s",
            temperature,
            humidity,
        )
        return None
    return (
        6.112
        * math.exp(17.67 * temperature / (temperature + 243.5))
        * humidity
        * 2.1674
        / (273.15 + temperature)
    )


def dehumidification_possible(
    absolute_humidity_extract: float | None,
    absolute_humidity_supply: float | None,
) -> bool | None:
    """Return whether ventilating can lower indoor moisture.

    Matches the humidity-control check in the Meltem manuals: when supply air
    carries at least as much moisture as extract air, ventilating cannot dry
    the room.
    """

    if not _finite_number(absolute_humidity_extract) or not _finite_number(
        absolute_humidity_supply
    ):
        return None
    assert absolute_humidity_extract is not None and absolute_humidity_supply is not None
    return absolute_humidity_supply < absolute_humidity_extract


def heat_recovery_efficiency_status(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> str:
    """Explain why sensible heat recovery efficiency is available or unknown."""

    if not (
        _finite_number(outdoor_temperature)
        and _finite_number(extract_temperature)
        and _finite_number(supply_temperature)
        and _finite_number(supply_air_flow)
        and _finite_number(extract_air_flow)
    ):
        return "missing_readings"
    assert (
        outdoor_temperature is not None
        and extract_temperature is not None
        and supply_temperature is not None
        and supply_air_flow is not None
        and extract_air_flow is not None
    )
    if supply_air_flow <= 0 or extract_air_flow <= 0:
        return "fans_stopped"
    if abs(extract_temperature - outdoor_temperature) < MIN_EFFICIENCY_DELTA_T_C:
        return "temperature_spread_too_small"
    return "ok"


def heat_recovery_efficiency(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> float | None:
    """Estimate sensible temperature-transfer efficiency in percent.

    Returns ``None`` while either fan is stopped or the indoor-outdoor
    temperature spread is too small for a meaningful ratio.
    """

    if not (
        _finite_number(outdoor_temperature)
        and _finite_number(extract_temperature)
        and _finite_number(supply_temperature)
        and _finite_number(supply_air_flow)
        and _finite_number(extract_air_flow)
    ):
        return None
    assert (
        outdoor_temperature is not None
        and extract_temperature is not None
        and supply_temperature is not None
        and supply_air_flow is not None
        and extract_air_flow is not None
    )
    if supply_air_flow <= 0 or extract_air_flow <= 0:
        return None
    delta_in_out = extract_temperature - outdoor_temperature
    if abs(delta_in_out) < MIN_EFFICIENCY_DELTA_T_C:
        return None
    ratio = (supply_temperature - outdoor_temperature) / delta_in_out * 100.0
    return max(0.0, min(100.0, ratio))


def heat_recovery_power(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> float | None:
    """Estimate sensible thermal heating power recovered from extract air in W."""

    if not (
        _finite_number(outdoor_temperature)
        and _finite_number(extract_temperature)
        and _finite_number(supply_temperature)
        and _finite_number(supply_air_flow)
        and _finite_number(extract_air_flow)
    ):
        return None
    assert (
        outdoor_temperature is not None
        and extract_temperature is not None
        and supply_temperature is not None
        and supply_air_flow is not None
        and extract_air_flow is not None
    )
    if supply_air_flow <= 0 or extract_air_flow <= 0:
        return 0.0
    if extract_temperature <= outdoor_temperature or supply_temperature <= outdoor_temperature:
        return 0.0
    return (
        supply_air_flow
        * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K
        * (supply_temperature - outdoor_temperature)
    )


def heat_loss_power(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> float | None:
    """Estimate sensible ventilation heating loss remaining after heat recovery in W.

    Returns ``0.0`` when both fans are stopped and ``None`` during one-sided
    airflow, where the unventilated duct temperature cannot represent indoor or
    supply air.
    """

    if not (
        _finite_number(outdoor_temperature)
        and _finite_number(extract_temperature)
        and _finite_number(supply_temperature)
        and _finite_number(supply_air_flow)
        and _finite_number(extract_air_flow)
    ):
        return None
    assert (
        outdoor_temperature is not None
        and extract_temperature is not None
        and supply_temperature is not None
        and supply_air_flow is not None
        and extract_air_flow is not None
    )
    if supply_air_flow <= 0 and extract_air_flow <= 0:
        return 0.0
    if supply_air_flow <= 0 or extract_air_flow <= 0:
        return None
    if extract_temperature <= outdoor_temperature or extract_temperature <= supply_temperature:
        return 0.0
    return (
        supply_air_flow
        * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K
        * (extract_temperature - supply_temperature)
    )
