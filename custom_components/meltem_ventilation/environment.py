"""Derived environmental measurements."""

from __future__ import annotations

import logging
import math
from dataclasses import dataclass, replace
from typing import Final, Literal

from .coercion import is_finite_number, is_strict_int
from .models import RoomState

__all__ = [
    "MIN_EFFICIENCY_DELTA_T_C",
    "MOLD_RISK_CONFIRMATION_SAMPLES",
    "MOLD_RISK_ELEVATED_DEW_MARGIN_K",
    "MOLD_RISK_ELEVATED_RH",
    "MOLD_RISK_ELEVATED_SURFACE_RH",
    "MOLD_RISK_HIGH_DEW_MARGIN_K",
    "MOLD_RISK_HIGH_RH",
    "MOLD_RISK_HIGH_SURFACE_RH",
    "MOLD_RISK_HYSTERESIS_DEW_MARGIN_K",
    "MOLD_RISK_HYSTERESIS_RH",
    "VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K",
    "HeatRecoveryEfficiencyStatus",
    "MoldRiskAssessment",
    "MoldRiskBasis",
    "MoldRiskHysteresis",
    "MoldRiskLevel",
    "absolute_humidity",
    "air_change_rate",
    "dehumidification_possible",
    "dew_point",
    "heat_loss_power",
    "heat_recovery_efficiency",
    "heat_recovery_efficiency_status",
    "heat_recovery_power",
    "mold_risk",
    "room_air_change_rate",
    "room_dew_point",
    "room_heat_loss_power",
    "room_heat_recovery_efficiency",
    "room_heat_recovery_efficiency_status",
    "room_heat_recovery_power",
    "room_mold_risk",
    "surface_relative_humidity",
]

_LOGGER = logging.getLogger(__name__)

# Magnus-Tetens saturation vapor pressure coefficients over water.
_MAGNUS_A: Final = 17.67
_MAGNUS_B: Final = 243.5

# Standard volumetric heat capacity of air in Wh/(m³·K) per DIN V 18599 / EN 12792.
VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K: Final = 0.34
# Minimum indoor-to-outdoor temperature spread for a stable efficiency ratio.
MIN_EFFICIENCY_DELTA_T_C: Final = 2.0

# Mold risk thresholds for indoor extract air and optional cold-surface readings.
MOLD_RISK_ELEVATED_RH: Final = 65.0
MOLD_RISK_HIGH_RH: Final = 75.0
MOLD_RISK_ELEVATED_SURFACE_RH: Final = 70.0
MOLD_RISK_HIGH_SURFACE_RH: Final = 80.0
MOLD_RISK_ELEVATED_DEW_MARGIN_K: Final = 4.0
MOLD_RISK_HIGH_DEW_MARGIN_K: Final = 2.0
# In-memory smoothing defaults to avoid flapping alerts on single-sample humidity noise.
MOLD_RISK_HYSTERESIS_RH: Final = 2.0
MOLD_RISK_HYSTERESIS_DEW_MARGIN_K: Final = 0.5
MOLD_RISK_CONFIRMATION_SAMPLES: Final = 2

_MOLD_RISK_RANK: Final[dict[MoldRiskLevel, int]] = {
    "low": 0,
    "elevated": 1,
    "high": 2,
}

type HeatRecoveryEfficiencyStatus = Literal[
    "ok",
    "missing_readings",
    "fans_stopped",
    "temperature_spread_too_small",
]
type MoldRiskLevel = Literal["low", "elevated", "high"]
type MoldRiskBasis = Literal["extract_air", "surface_temperature"]


@dataclass(frozen=True, slots=True)
class MoldRiskAssessment:
    """Indoor mold risk classification and supporting psychrometric metrics."""

    level: MoldRiskLevel
    basis: MoldRiskBasis
    dew_point_c: float
    surface_relative_humidity: float | None
    dew_point_margin_k: float | None
    extract_air_moving: bool | None


def _magnus_exponent(temperature: float) -> float | None:
    """Return the Magnus-Tetens exponent ``a * T / (b + T)`` when finite."""

    exponent = _MAGNUS_A * temperature / (_MAGNUS_B + temperature)
    return exponent if math.isfinite(exponent) else None


def _validated_thermal_inputs(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> tuple[float, float, float, int, int] | None:
    if not (
        is_finite_number(outdoor_temperature)
        and is_finite_number(extract_temperature)
        and is_finite_number(supply_temperature)
        and is_finite_number(supply_air_flow)
        and is_finite_number(extract_air_flow)
    ):
        return None
    if supply_air_flow < 0 or extract_air_flow < 0:
        return None
    return (
        outdoor_temperature,
        extract_temperature,
        supply_temperature,
        supply_air_flow,
        extract_air_flow,
    )


def _room_thermal_args(
    state: RoomState,
) -> tuple[float | None, float | None, float | None, int | None, int | None]:
    return (
        state.outdoor_air_temperature,
        state.extract_air_temperature,
        state.supply_air_temperature,
        state.supply_air_flow,
        state.extract_air_flow,
    )


def _sensible_thermal_power(air_flow: int, delta_t: float) -> float | None:
    power = air_flow * VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K * delta_t
    return power if math.isfinite(power) else None


def absolute_humidity(temperature: float | None, humidity: float | None) -> float | None:
    """Estimate absolute humidity in g/m³ from °C and relative humidity percent."""

    if temperature is None or humidity is None:
        return None
    if (
        is_finite_number(temperature)
        and is_finite_number(humidity)
        and temperature > -_MAGNUS_B
        and 0 <= humidity <= 100
    ):
        result = (
            6.112
            * math.exp(_MAGNUS_A * temperature / (temperature + _MAGNUS_B))
            * humidity
            * 2.1674
            / (273.15 + temperature)
        )
        if math.isfinite(result):
            return result + 0.0
    _LOGGER.warning(
        "Cannot calculate absolute humidity from temperature %s and humidity %s",
        temperature,
        humidity,
    )
    return None


def dew_point(temperature: float | None, humidity: float | None) -> float | None:
    """Estimate dew point temperature in °C from °C and relative humidity percent."""

    if temperature is None or humidity is None:
        return None
    if (
        is_finite_number(temperature)
        and is_finite_number(humidity)
        and temperature > -_MAGNUS_B
        and 0 <= humidity <= 100
    ):
        if humidity == 0:
            return None
        exponent = _magnus_exponent(temperature)
        if exponent is not None:
            gamma = math.log(humidity / 100.0) + exponent
            denominator = _MAGNUS_A - gamma
            result = _MAGNUS_B * gamma / denominator if denominator > 0 else math.nan
            if math.isfinite(result):
                return result + 0.0
    _LOGGER.warning(
        "Cannot calculate dew point from temperature %s and humidity %s",
        temperature,
        humidity,
    )
    return None


def surface_relative_humidity(
    air_temperature: float | None,
    air_humidity: float | None,
    surface_temperature: float | None,
) -> float | None:
    """Estimate relative humidity in percent at a surface of temperature ``surface_temperature``."""

    if not (
        is_finite_number(air_temperature)
        and is_finite_number(air_humidity)
        and is_finite_number(surface_temperature)
    ):
        return None
    if air_temperature <= -_MAGNUS_B or surface_temperature <= -_MAGNUS_B:
        return None
    if not 0 <= air_humidity <= 100:
        return None
    air_exp = _magnus_exponent(air_temperature)
    surface_exp = _magnus_exponent(surface_temperature)
    if air_exp is None or surface_exp is None:
        return None
    if air_humidity == 0:
        return 0.0
    try:
        ratio = math.exp(air_exp - surface_exp)
    except OverflowError:
        return 100.0
    return min(100.0, max(0.0, air_humidity * ratio)) + 0.0


def _classify_mold_risk(
    humidity: float,
    *,
    surface_rh: float | None = None,
    dew_point_margin_k: float | None = None,
) -> MoldRiskLevel:
    if (
        humidity >= MOLD_RISK_HIGH_RH
        or (surface_rh is not None and surface_rh >= MOLD_RISK_HIGH_SURFACE_RH)
        or (dew_point_margin_k is not None and dew_point_margin_k <= MOLD_RISK_HIGH_DEW_MARGIN_K)
    ):
        return "high"
    if (
        humidity >= MOLD_RISK_ELEVATED_RH
        or (surface_rh is not None and surface_rh >= MOLD_RISK_ELEVATED_SURFACE_RH)
        or (
            dew_point_margin_k is not None and dew_point_margin_k <= MOLD_RISK_ELEVATED_DEW_MARGIN_K
        )
    ):
        return "elevated"
    return "low"


def mold_risk(
    temperature: float | None,
    humidity: float | None,
    *,
    surface_temperature: float | None = None,
    extract_air_moving: bool | None = None,
) -> MoldRiskAssessment | None:
    """Assess indoor mold risk from extract air and optional cold-surface temperature."""

    dp = dew_point(temperature, humidity)
    if dp is None or temperature is None or humidity is None:
        return None
    if is_finite_number(surface_temperature) and surface_temperature > -_MAGNUS_B:
        surface_rh = surface_relative_humidity(temperature, humidity, surface_temperature)
        margin = (surface_temperature - dp) + 0.0
        return MoldRiskAssessment(
            level=_classify_mold_risk(
                humidity,
                surface_rh=surface_rh,
                dew_point_margin_k=margin,
            ),
            basis="surface_temperature",
            dew_point_c=dp,
            surface_relative_humidity=surface_rh,
            dew_point_margin_k=margin,
            extract_air_moving=extract_air_moving,
        )
    return MoldRiskAssessment(
        level=_classify_mold_risk(humidity),
        basis="extract_air",
        dew_point_c=dp,
        surface_relative_humidity=None,
        dew_point_margin_k=None,
        extract_air_moving=extract_air_moving,
    )


class MoldRiskHysteresis:
    """In-memory hysteresis and confirmation filter for indoor mold risk levels.

    Smooths single-sample humidity noise without persisting extra state to disk:
    - Establishes the initial level immediately (and re-baselines when the
      assessment basis changes between extract air and a bound surface sensor).
    - Requires ``confirm_samples`` consecutive observations to escalate to a
      higher risk level within the same basis.
    - Applies a relative-humidity and dew-point-margin deadband when stepping
      down from ``high`` or ``elevated`` so readings hovering on a threshold
      boundary do not oscillate.
    """

    __slots__ = (
        "_basis",
        "_confirm_samples",
        "_hysteresis_dew_margin_k",
        "_hysteresis_rh",
        "_level",
        "_pending_count",
        "_pending_level",
    )

    def __init__(
        self,
        *,
        confirm_samples: int = MOLD_RISK_CONFIRMATION_SAMPLES,
        hysteresis_rh: float = MOLD_RISK_HYSTERESIS_RH,
        hysteresis_dew_margin_k: float = MOLD_RISK_HYSTERESIS_DEW_MARGIN_K,
    ) -> None:
        if not is_strict_int(confirm_samples) or confirm_samples < 1:
            raise ValueError(f"confirm_samples must be an integer >= 1, got {confirm_samples!r}")
        if not is_finite_number(hysteresis_rh) or hysteresis_rh < 0.0:
            raise ValueError(f"hysteresis_rh must be a finite number >= 0, got {hysteresis_rh!r}")
        if not is_finite_number(hysteresis_dew_margin_k) or hysteresis_dew_margin_k < 0.0:
            raise ValueError(
                "hysteresis_dew_margin_k must be a finite number >= 0, "
                f"got {hysteresis_dew_margin_k!r}"
            )
        self._confirm_samples = confirm_samples
        self._hysteresis_rh = float(hysteresis_rh)
        self._hysteresis_dew_margin_k = float(hysteresis_dew_margin_k)
        self._level: MoldRiskLevel | None = None
        self._basis: MoldRiskBasis | None = None
        self._pending_level: MoldRiskLevel | None = None
        self._pending_count: int = 0

    @property
    def level(self) -> MoldRiskLevel | None:
        """Return the currently smoothed mold risk level, if established."""

        return self._level

    def reset(self) -> None:
        """Clear all in-memory smoothing state."""

        self._level = None
        self._basis = None
        self._pending_level = None
        self._pending_count = 0

    def _deadband_held_level(
        self,
        current: MoldRiskLevel,
        assessment: MoldRiskAssessment,
        humidity: float | None,
    ) -> MoldRiskLevel:
        """Return the highest level still held by the step-down deadband."""

        valid_humidity = (
            float(humidity) if is_finite_number(humidity) and 0.0 <= humidity <= 100.0 else None
        )
        surface_rh = assessment.surface_relative_humidity
        margin = assessment.dew_point_margin_k

        if current == "high" and (
            (
                valid_humidity is not None
                and valid_humidity >= MOLD_RISK_HIGH_RH - self._hysteresis_rh
            )
            or (
                surface_rh is not None
                and surface_rh >= MOLD_RISK_HIGH_SURFACE_RH - self._hysteresis_rh
            )
            or (
                margin is not None
                and margin <= MOLD_RISK_HIGH_DEW_MARGIN_K + self._hysteresis_dew_margin_k
            )
        ):
            return "high"

        if current in ("high", "elevated") and (
            (
                valid_humidity is not None
                and valid_humidity >= MOLD_RISK_ELEVATED_RH - self._hysteresis_rh
            )
            or (
                surface_rh is not None
                and surface_rh >= MOLD_RISK_ELEVATED_SURFACE_RH - self._hysteresis_rh
            )
            or (
                margin is not None
                and margin <= MOLD_RISK_ELEVATED_DEW_MARGIN_K + self._hysteresis_dew_margin_k
            )
        ):
            return "elevated"

        return "low"

    def _step_up(self, raw: MoldRiskLevel) -> None:
        if self._confirm_samples <= 1:
            self._level = raw
            self._pending_level = None
            self._pending_count = 0
            return

        if self._pending_level is None:
            self._pending_level = raw
            self._pending_count = 1
            return

        candidate = (
            raw
            if _MOLD_RISK_RANK[raw] < _MOLD_RISK_RANK[self._pending_level]
            else self._pending_level
        )
        self._pending_count += 1
        if self._pending_count >= self._confirm_samples:
            self._level = candidate
            if _MOLD_RISK_RANK[raw] > _MOLD_RISK_RANK[candidate]:
                self._pending_level = raw
                self._pending_count = 1
            else:
                self._pending_level = None
                self._pending_count = 0
        else:
            self._pending_level = candidate

    def update(
        self,
        assessment: MoldRiskAssessment | None,
        *,
        humidity: float | None = None,
    ) -> MoldRiskAssessment | None:
        """Apply one raw assessment sample and return the smoothed assessment."""

        if assessment is None:
            self.reset()
            return None

        if self._level is None or self._basis != assessment.basis:
            self._level = assessment.level
            self._basis = assessment.basis
            self._pending_level = None
            self._pending_count = 0
            return assessment

        current = self._level
        raw = assessment.level
        raw_rank = _MOLD_RISK_RANK[raw]
        cur_rank = _MOLD_RISK_RANK[current]

        if raw_rank > cur_rank:
            self._step_up(raw)
        elif raw_rank == cur_rank:
            self._pending_level = None
            self._pending_count = 0
        else:
            self._pending_level = None
            self._pending_count = 0
            held = self._deadband_held_level(current, assessment, humidity)
            self._level = raw if raw_rank >= _MOLD_RISK_RANK[held] else held

        resolved = self._level
        if resolved is None or resolved == assessment.level:
            return assessment
        return replace(assessment, level=resolved)


def air_change_rate(
    supply_air_flow: int | None,
    extract_air_flow: int | None,
    room_volume_m3: float | None,
) -> float | None:
    """Estimate room air change rate in h⁻¹ from supply/extract airflow and room volume."""

    if not (
        is_finite_number(supply_air_flow)
        and is_finite_number(extract_air_flow)
        and is_finite_number(room_volume_m3)
    ):
        return None
    if supply_air_flow < 0 or extract_air_flow < 0 or room_volume_m3 <= 0:
        return None
    rate = max(supply_air_flow, extract_air_flow) / room_volume_m3
    return rate + 0.0 if math.isfinite(rate) else None


def dehumidification_possible(
    absolute_humidity_extract: float | None,
    absolute_humidity_supply: float | None,
) -> bool | None:
    """Return whether ventilating can lower indoor moisture.

    Matches the humidity-control check in the Meltem manuals: when supply air
    carries at least as much moisture as extract air, ventilating cannot dry
    the room.
    """

    if not (
        is_finite_number(absolute_humidity_extract) and is_finite_number(absolute_humidity_supply)
    ):
        return None
    if absolute_humidity_extract < 0 or absolute_humidity_supply < 0:
        return None
    return absolute_humidity_supply < absolute_humidity_extract


def _heating_energy_balance(
    outdoor: float,
    extract: float,
    supply: float,
    supply_flow: int,
    extract_flow: int,
) -> tuple[float, float, float] | None:
    """Return ``(gross_w, recovered_w, loss_w)`` for active winter heating ventilation.

    Enforces a closed mass and sensible energy balance across balanced and
    unbalanced airflows: gross ventilation load is driven by the larger of the
    supply and extract airflows (accounting for cold outdoor infiltration when
    extract exceeds supply, or exfiltration when supply exceeds extract), and
    recovered power is bounded by both the supply temperature rise and the
    available extract-air thermal load.
    """

    delta_in_out = extract - outdoor
    supply_delta = max(0.0, min(supply, extract) - outdoor)
    if not (math.isfinite(delta_in_out) and math.isfinite(supply_delta)):
        return None
    gross_w = _sensible_thermal_power(max(supply_flow, extract_flow), delta_in_out)
    extract_available_w = _sensible_thermal_power(extract_flow, delta_in_out)
    supply_recovered_w = _sensible_thermal_power(supply_flow, supply_delta)
    if gross_w is None or extract_available_w is None or supply_recovered_w is None:
        return None
    recovered_w = min(supply_recovered_w, extract_available_w) + 0.0
    loss_w = max(0.0, gross_w - recovered_w) + 0.0
    if not (math.isfinite(recovered_w) and math.isfinite(loss_w)):
        return None
    return gross_w, recovered_w, loss_w


def _evaluate_heat_recovery_efficiency(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> tuple[HeatRecoveryEfficiencyStatus, float | None]:
    inputs = _validated_thermal_inputs(
        outdoor_temperature,
        extract_temperature,
        supply_temperature,
        supply_air_flow,
        extract_air_flow,
    )
    if inputs is None:
        return "missing_readings", None
    outdoor, extract, supply, supply_flow, extract_flow = inputs
    if supply_flow == 0 or extract_flow == 0:
        return "fans_stopped", None
    delta_in_out = extract - outdoor
    delta_supply = supply - outdoor
    if not (math.isfinite(delta_in_out) and math.isfinite(delta_supply)):
        return "missing_readings", None
    if abs(delta_in_out) < MIN_EFFICIENCY_DELTA_T_C:
        return "temperature_spread_too_small", None
    temp_ratio = max(0.0, min(1.0, delta_supply / delta_in_out))
    effective_ratio = min(supply_flow * temp_ratio, float(extract_flow)) / max(
        supply_flow, extract_flow
    )
    return "ok", (effective_ratio * 100.0) + 0.0


def heat_recovery_efficiency_status(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> HeatRecoveryEfficiencyStatus:
    """Explain why sensible heat recovery efficiency is available or unknown."""

    status, _efficiency = _evaluate_heat_recovery_efficiency(
        outdoor_temperature,
        extract_temperature,
        supply_temperature,
        supply_air_flow,
        extract_air_flow,
    )
    return status


def heat_recovery_efficiency(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> float | None:
    """Estimate effective sensible heat recovery efficiency in percent.

    Accounts for airflow imbalance (for example frost-protection operation
    where extract exceeds supply and outdoor infiltration adds unrecovered
    ventilation load) and caps recovery at the available extract-air load.
    Returns ``None`` while either fan is stopped or the indoor-outdoor
    temperature spread is too small for a meaningful ratio.
    """

    _status, efficiency = _evaluate_heat_recovery_efficiency(
        outdoor_temperature,
        extract_temperature,
        supply_temperature,
        supply_air_flow,
        extract_air_flow,
    )
    return efficiency


def heat_recovery_power(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> float | None:
    """Estimate sensible thermal heating power recovered from extract air in W."""

    inputs = _validated_thermal_inputs(
        outdoor_temperature,
        extract_temperature,
        supply_temperature,
        supply_air_flow,
        extract_air_flow,
    )
    if inputs is None:
        return None
    outdoor, extract, supply, supply_flow, extract_flow = inputs
    if supply_flow == 0 or extract_flow == 0:
        return 0.0
    if extract <= outdoor or supply <= outdoor:
        return 0.0
    balance = _heating_energy_balance(outdoor, extract, supply, supply_flow, extract_flow)
    return None if balance is None else balance[1]


def heat_loss_power(
    outdoor_temperature: float | None,
    extract_temperature: float | None,
    supply_temperature: float | None,
    supply_air_flow: int | None,
    extract_air_flow: int | None,
) -> float | None:
    """Estimate sensible ventilation heating loss remaining after heat recovery in W.

    Includes outdoor infiltration load when extract airflow exceeds supply
    airflow so recovered power plus heat loss equals the gross ventilation
    heating load. Returns ``0.0`` when both fans are stopped and ``None``
    during one-sided airflow, where the unventilated duct temperature cannot
    represent indoor or supply air.
    """

    inputs = _validated_thermal_inputs(
        outdoor_temperature,
        extract_temperature,
        supply_temperature,
        supply_air_flow,
        extract_air_flow,
    )
    if inputs is None:
        return None
    outdoor, extract, supply, supply_flow, extract_flow = inputs
    if supply_flow == 0 and extract_flow == 0:
        return 0.0
    if supply_flow == 0 or extract_flow == 0:
        return None
    if extract <= outdoor:
        return 0.0
    balance = _heating_energy_balance(outdoor, extract, supply, supply_flow, extract_flow)
    return None if balance is None else balance[2]


def room_heat_recovery_efficiency_status(state: RoomState) -> HeatRecoveryEfficiencyStatus:
    """Return why sensible heat recovery efficiency is available or unknown for one room."""

    return heat_recovery_efficiency_status(*_room_thermal_args(state))


def room_heat_recovery_efficiency(state: RoomState) -> float | None:
    """Return sensible temperature-transfer efficiency for one room state."""

    return heat_recovery_efficiency(*_room_thermal_args(state))


def room_heat_recovery_power(state: RoomState) -> float | None:
    """Return sensible heating power recovered by one room in W."""

    return heat_recovery_power(*_room_thermal_args(state))


def room_heat_loss_power(state: RoomState) -> float | None:
    """Return sensible ventilation heat-loss power for one room in W."""

    return heat_loss_power(*_room_thermal_args(state))


def room_dew_point(state: RoomState) -> float | None:
    """Return the extract-air dew point in °C for one room state."""

    return dew_point(state.extract_air_temperature, state.humidity_extract_air)


def room_mold_risk(
    state: RoomState,
    *,
    surface_temperature: float | None = None,
) -> MoldRiskAssessment | None:
    """Return the mold risk assessment for one room state."""

    extract_air_moving = (
        state.extract_air_flow > 0 if is_finite_number(state.extract_air_flow) else None
    )
    return mold_risk(
        state.extract_air_temperature,
        state.humidity_extract_air,
        surface_temperature=surface_temperature,
        extract_air_moving=extract_air_moving,
    )


def room_air_change_rate(state: RoomState, room_volume_m3: float | None) -> float | None:
    """Return the estimated air change rate in h⁻¹ for one room state."""

    return air_change_rate(state.supply_air_flow, state.extract_air_flow, room_volume_m3)
