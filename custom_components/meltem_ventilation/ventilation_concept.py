"""DIN 1946-6 ventilation concept calculation and sustained under-ventilation tracking."""

from __future__ import annotations

import math
from collections.abc import Iterable, Mapping, Sequence
from dataclasses import dataclass
from datetime import datetime
from itertools import pairwise
from types import MappingProxyType
from typing import Final, Literal

from .coercion import is_finite_number, is_strict_int, opt_str
from .const import profile_max_airflow

__all__ = [
    "CONF_DIN_INSULATION_LEVEL",
    "CONF_LIVING_AREA_M2",
    "CONF_OUTDOOR_TEMPERATURE_ENTITY",
    "CONF_PLANNER_INTENSIVE",
    "CONF_PLANNER_MOISTURE_PROTECTION",
    "CONF_PLANNER_NOMINAL",
    "CONF_PLANNER_REDUCED",
    "CONF_ROOM_VOLUMES",
    "CONF_SURFACE_TEMPERATURE_ENTITIES",
    "DEFAULT_DIN_INSULATION_LEVEL",
    "DIN_INSULATION_FACTORS",
    "DIN_INSULATION_LEVELS",
    "DIN_INTENSIVE_FACTOR",
    "DIN_REDUCED_FACTOR",
    "DIN_STAGE_HEADROOM_FACTOR",
    "DIN_STANDARD_AREA_MAX_M2",
    "DIN_STANDARD_AREA_MIN_M2",
    "MAX_LIVING_AREA_M2",
    "MAX_PLANNER_AIRFLOW_M3H",
    "MAX_ROOM_VOLUME_M3",
    "MIN_LIVING_AREA_M2",
    "MIN_PLANNER_AIRFLOW_M3H",
    "MIN_ROOM_VOLUME_M3",
    "M_WRG_II_MIN_OPERATING_AIRFLOW_M3H",
    "M_WRG_S_MIN_OPERATING_AIRFLOW_M3H",
    "UNDER_VENTILATION_ALERT_HOURS",
    "UNDER_VENTILATION_OUTAGE_GRACE_SECONDS",
    "DinInsulationLevel",
    "DinStageAirflowPlan",
    "DinVentilationTargets",
    "UnderVentilationTracker",
    "VentilationConceptConfig",
    "VentilationConceptEvaluation",
    "VentilationConceptSource",
    "VentilationLevelReached",
    "din_1946_6_base_nominal",
    "evaluate_ventilation_concept",
    "min_operating_airflow_for_profile",
    "min_operating_airflow_for_profiles",
    "plan_din_stage_airflow",
    "resolve_ventilation_targets",
    "validate_planner_levels",
    "validate_ventilation_concept_config",
]

CONF_LIVING_AREA_M2: Final = "living_area_m2"
CONF_DIN_INSULATION_LEVEL: Final = "din_insulation_level"
CONF_PLANNER_MOISTURE_PROTECTION: Final = "planner_moisture_protection_m3h"
CONF_PLANNER_REDUCED: Final = "planner_reduced_m3h"
CONF_PLANNER_NOMINAL: Final = "planner_nominal_m3h"
CONF_PLANNER_INTENSIVE: Final = "planner_intensive_m3h"
CONF_ROOM_VOLUMES: Final = "room_volumes_m3"
CONF_SURFACE_TEMPERATURE_ENTITIES: Final = "surface_temperature_entities"
CONF_OUTDOOR_TEMPERATURE_ENTITY: Final = "outdoor_temperature_entity"

type DinInsulationLevel = Literal["high", "low"]
type VentilationConceptSource = Literal["din_formula", "planner", "mixed"]
type VentilationLevelReached = Literal[
    "below_moisture_protection",
    "moisture_protection",
    "reduced",
    "nominal",
    "intensive",
]

DEFAULT_DIN_INSULATION_LEVEL: Final[DinInsulationLevel] = "high"
DIN_INSULATION_LEVELS: Final[tuple[DinInsulationLevel, ...]] = ("high", "low")
DIN_INSULATION_FACTORS: Final[Mapping[DinInsulationLevel, float]] = MappingProxyType(
    {
        "high": 0.30,
        "low": 0.40,
    }
)
DIN_REDUCED_FACTOR: Final = 0.70
DIN_INTENSIVE_FACTOR: Final = 1.30
DIN_STAGE_HEADROOM_FACTOR: Final = 1.05
M_WRG_II_MIN_OPERATING_AIRFLOW_M3H: Final = 10
M_WRG_S_MIN_OPERATING_AIRFLOW_M3H: Final = 15
DIN_STANDARD_AREA_MIN_M2: Final = 30.0
DIN_STANDARD_AREA_MAX_M2: Final = 210.0
MIN_LIVING_AREA_M2: Final = 10.0
MAX_LIVING_AREA_M2: Final = 1000.0
MIN_ROOM_VOLUME_M3: Final = 1.0
MAX_ROOM_VOLUME_M3: Final = 2000.0
MIN_PLANNER_AIRFLOW_M3H: Final = 1.0
MAX_PLANNER_AIRFLOW_M3H: Final = 2000.0
UNDER_VENTILATION_ALERT_HOURS: Final = 6.0
UNDER_VENTILATION_OUTAGE_GRACE_SECONDS: Final = 1800.0

# Value and derivative of -0.002 * A^2 + 1.15 * A + 11.0 at A = 210.0 m².
_DIN_BASE_AT_MAX_STANDARD_AREA: Final = 164.3
_DIN_SLOPE_AT_MAX_STANDARD_AREA: Final = 0.31

_EMPTY_FLOAT_MAP: Final[Mapping[str, float]] = MappingProxyType({})
_EMPTY_STR_MAP: Final[Mapping[str, str]] = MappingProxyType({})


def _parse_bounded_float(
    value: object,
    *,
    minimum: float,
    maximum: float,
) -> float | None:
    if not is_finite_number(value):
        return None
    numeric = float(value)
    if numeric < minimum or numeric > maximum:
        return None
    return numeric + 0.0


def _parse_insulation_level(value: object) -> DinInsulationLevel:
    if isinstance(value, str):
        if value == "high":
            return "high"
        if value == "low":
            return "low"
    return DEFAULT_DIN_INSULATION_LEVEL


def _parse_sensor_entity_id(value: object) -> str | None:
    if not isinstance(value, str):
        return None
    if any(ch.isspace() or not ch.isprintable() for ch in value):
        return None
    domain, separator, object_id = value.partition(".")
    if separator != "." or domain != "sensor" or not object_id or "." in object_id:
        return None
    return value


def _parse_room_volumes(raw: object) -> Mapping[str, float]:
    if not isinstance(raw, Mapping):
        return _EMPTY_FLOAT_MAP
    volumes: dict[str, float] = {}
    for raw_key, raw_value in raw.items():
        room_key = opt_str(raw_key)
        volume = _parse_bounded_float(
            raw_value,
            minimum=MIN_ROOM_VOLUME_M3,
            maximum=MAX_ROOM_VOLUME_M3,
        )
        if room_key is not None and volume is not None:
            volumes[room_key] = volume
    return MappingProxyType(volumes) if volumes else _EMPTY_FLOAT_MAP


def _parse_surface_temperature_entities(raw: object) -> Mapping[str, str]:
    if not isinstance(raw, Mapping):
        return _EMPTY_STR_MAP
    entities: dict[str, str] = {}
    for raw_key, raw_value in raw.items():
        room_key = opt_str(raw_key)
        entity_id = _parse_sensor_entity_id(raw_value)
        if room_key is not None and entity_id is not None:
            entities[room_key] = entity_id
    return MappingProxyType(entities) if entities else _EMPTY_STR_MAP


def _opt_non_negative_hours(value: object) -> float | None:
    if not is_finite_number(value) or value < 0.0:
        return None
    return float(value) + 0.0


def _coverage_pct(current: int | None, target: float | None) -> float | None:
    if current is None or target is None or not is_finite_number(target) or target <= 0.0:
        return None
    return round(current / target * 100.0, 1) + 0.0


def _determine_level_reached(
    current_airflow_m3h: int | None,
    targets: DinVentilationTargets,
) -> VentilationLevelReached | None:
    if current_airflow_m3h is None:
        return None
    thresholds: tuple[tuple[VentilationLevelReached, float | None], ...] = (
        ("intensive", targets.intensive_m3h),
        ("nominal", targets.nominal_m3h),
        ("reduced", targets.reduced_m3h),
        ("moisture_protection", targets.moisture_protection_m3h),
    )
    for level, threshold in thresholds:
        if threshold is not None and current_airflow_m3h >= threshold:
            return level
    if targets.moisture_protection_m3h is not None:
        return "below_moisture_protection"
    return None


@dataclass(frozen=True, slots=True)
class VentilationConceptConfig:
    """User-configured DIN 1946-6 ventilation concept parameters."""

    living_area_m2: float | None = None
    insulation_level: DinInsulationLevel = DEFAULT_DIN_INSULATION_LEVEL
    planner_moisture_protection_m3h: float | None = None
    planner_reduced_m3h: float | None = None
    planner_nominal_m3h: float | None = None
    planner_intensive_m3h: float | None = None
    room_volumes_m3: Mapping[str, float] = _EMPTY_FLOAT_MAP
    surface_temperature_entities: Mapping[str, str] = _EMPTY_STR_MAP
    outdoor_temperature_entity: str | None = None

    @property
    def is_configured(self) -> bool:
        """Return True if either living area or any planner airflow target is configured."""

        return (
            self.living_area_m2 is not None
            or self.planner_moisture_protection_m3h is not None
            or self.planner_reduced_m3h is not None
            or self.planner_nominal_m3h is not None
            or self.planner_intensive_m3h is not None
        )

    def room_volume(self, room_key: str) -> float | None:
        """Return the configured volume in m³ for a room key, if present."""

        return self.room_volumes_m3.get(room_key)

    def surface_temperature_entity(self, room_key: str) -> str | None:
        """Return the configured surface temperature sensor entity ID for a room key."""

        return self.surface_temperature_entities.get(room_key)

    @classmethod
    def from_options(cls, options: Mapping[str, object] | None) -> VentilationConceptConfig:
        """Defensively parse raw config-entry options into an immutable concept config."""

        if not isinstance(options, Mapping):
            return cls()
        return cls(
            living_area_m2=_parse_bounded_float(
                options.get(CONF_LIVING_AREA_M2),
                minimum=MIN_LIVING_AREA_M2,
                maximum=MAX_LIVING_AREA_M2,
            ),
            insulation_level=_parse_insulation_level(options.get(CONF_DIN_INSULATION_LEVEL)),
            planner_moisture_protection_m3h=_parse_bounded_float(
                options.get(CONF_PLANNER_MOISTURE_PROTECTION),
                minimum=MIN_PLANNER_AIRFLOW_M3H,
                maximum=MAX_PLANNER_AIRFLOW_M3H,
            ),
            planner_reduced_m3h=_parse_bounded_float(
                options.get(CONF_PLANNER_REDUCED),
                minimum=MIN_PLANNER_AIRFLOW_M3H,
                maximum=MAX_PLANNER_AIRFLOW_M3H,
            ),
            planner_nominal_m3h=_parse_bounded_float(
                options.get(CONF_PLANNER_NOMINAL),
                minimum=MIN_PLANNER_AIRFLOW_M3H,
                maximum=MAX_PLANNER_AIRFLOW_M3H,
            ),
            planner_intensive_m3h=_parse_bounded_float(
                options.get(CONF_PLANNER_INTENSIVE),
                minimum=MIN_PLANNER_AIRFLOW_M3H,
                maximum=MAX_PLANNER_AIRFLOW_M3H,
            ),
            room_volumes_m3=_parse_room_volumes(options.get(CONF_ROOM_VOLUMES)),
            surface_temperature_entities=_parse_surface_temperature_entities(
                options.get(CONF_SURFACE_TEMPERATURE_ENTITIES)
            ),
            outdoor_temperature_entity=_parse_sensor_entity_id(
                options.get(CONF_OUTDOOR_TEMPERATURE_ENTITY)
            ),
        )


@dataclass(frozen=True, slots=True)
class DinVentilationTargets:
    """Resolved DIN 1946-6 target airflow levels in whole m³/h."""

    moisture_protection_m3h: float | None
    reduced_m3h: float | None
    nominal_m3h: float | None
    intensive_m3h: float | None
    source: VentilationConceptSource
    area_outside_standard_range: bool


@dataclass(frozen=True, slots=True)
class DinStageAirflowPlan:
    """Balanced per-unit setpoint plan to satisfy a DIN 1946-6 stage target."""

    per_unit_m3h: int
    total_m3h: int
    target_unit_count: int
    configured_unit_count: int
    min_operating_airflow_m3h: int
    max_operating_airflow_m3h: int
    partial: bool
    reaches_target: bool
    capped: bool


@dataclass(frozen=True, slots=True)
class VentilationConceptEvaluation:
    """Evaluation of current whole-home ventilation against DIN 1946-6 targets."""

    targets: DinVentilationTargets
    current_airflow_m3h: int | None
    moisture_protection_coverage_pct: float | None
    nominal_coverage_pct: float | None
    level_reached: VentilationLevelReached | None
    covers_moisture_protection: bool | None
    covers_nominal: bool | None
    below_moisture_protection_hours: float | None
    under_ventilation_hint: bool
    total_room_volume_m3: float | None = None
    house_air_change_rate: float | None = None


def din_1946_6_base_nominal(living_area_m2: float) -> float:
    """Compute the DIN 1946-6:2019-12 nominal airflow in m³/h from living area in m².

    Uses the standard quadratic area formula up to 210 m² and its C¹ tangent
    continuation above 210 m² so larger areas stay strictly increasing.
    """

    if not is_finite_number(living_area_m2) or living_area_m2 <= 0.0:
        raise ValueError(f"living_area_m2 must be a finite positive number, got {living_area_m2!r}")
    area = float(living_area_m2)
    if area <= DIN_STANDARD_AREA_MAX_M2:
        return -0.002 * area * area + 1.15 * area + 11.0
    return _DIN_BASE_AT_MAX_STANDARD_AREA + _DIN_SLOPE_AT_MAX_STANDARD_AREA * (
        area - DIN_STANDARD_AREA_MAX_M2
    )


def _round_whole_m3h(value: float) -> float:
    """Round a finite airflow target half-up to a whole m³/h integer-valued float."""

    if not is_finite_number(value):
        return value
    numeric = float(value)
    if abs(numeric) >= 1e15:
        return numeric + 0.0
    # Round to 9 decimals first so exact decimal half-ties (e.g. 50 m² -> 63.5)
    # do not drift to 63.49999999999999 under IEEE-754 binary arithmetic.
    return float(math.floor(round(numeric, 9) + 0.5)) + 0.0


def _opt_round_whole_m3h(value: float | None) -> float | None:
    return None if value is None else _round_whole_m3h(value)


def min_operating_airflow_for_profile(profile: str) -> int:
    """Return the minimum operating airflow in m³/h for one Meltem model profile."""

    if profile.startswith("s_"):
        return M_WRG_S_MIN_OPERATING_AIRFLOW_M3H
    return M_WRG_II_MIN_OPERATING_AIRFLOW_M3H


def min_operating_airflow_for_profiles(profiles: Iterable[str]) -> int:
    """Return the common minimum operating airflow in m³/h across participating profiles."""

    return max(
        (min_operating_airflow_for_profile(profile) for profile in profiles),
        default=M_WRG_II_MIN_OPERATING_AIRFLOW_M3H,
    )


def plan_din_stage_airflow(
    stage_airflow_m3h: float,
    profiles: Sequence[str],
    *,
    configured_unit_count: int | None = None,
    headroom_factor: float = DIN_STAGE_HEADROOM_FACTOR,
) -> DinStageAirflowPlan | None:
    """Plan a balanced per-unit airflow setpoint in whole m³/h for a DIN stage target.

    Applies ``headroom_factor``, rounds up to whole m³/h, enforces the strictest
    series operating minimum (15 m³/h when any M-WRG-S unit participates, else
    10 m³/h), and caps at the lowest profile maximum across participating units.
    """

    if (
        not profiles
        or not is_finite_number(stage_airflow_m3h)
        or stage_airflow_m3h <= 0.0
        or not is_finite_number(headroom_factor)
        or headroom_factor < 1.0
    ):
        return None
    target_count = len(profiles)
    configured_count = (
        max(target_count, configured_unit_count)
        if is_strict_int(configured_unit_count) and configured_unit_count >= 0
        else target_count
    )
    cap = min(profile_max_airflow(profile) for profile in profiles)
    min_flow = min(cap, min_operating_airflow_for_profiles(profiles))
    raw_with_headroom = math.ceil(
        (float(stage_airflow_m3h) * float(headroom_factor)) / target_count
    )
    per_unit_m3h = min(cap, max(min_flow, raw_with_headroom))
    total_m3h = per_unit_m3h * target_count
    return DinStageAirflowPlan(
        per_unit_m3h=per_unit_m3h,
        total_m3h=total_m3h,
        target_unit_count=target_count,
        configured_unit_count=configured_count,
        min_operating_airflow_m3h=min_flow,
        max_operating_airflow_m3h=cap,
        partial=target_count < configured_count,
        reaches_target=total_m3h >= stage_airflow_m3h,
        capped=raw_with_headroom > cap,
    )


def _resolve_raw_targets(
    config: VentilationConceptConfig,
) -> DinVentilationTargets | None:
    """Resolve DIN 1946-6 airflow targets before monotonicity verification."""

    if not config.is_configured:
        return None

    planner_levels = (
        config.planner_moisture_protection_m3h,
        config.planner_reduced_m3h,
        config.planner_nominal_m3h,
        config.planner_intensive_m3h,
    )
    planner_count = sum(level is not None for level in planner_levels)

    if config.living_area_m2 is None or planner_count == 4:
        return DinVentilationTargets(
            moisture_protection_m3h=config.planner_moisture_protection_m3h,
            reduced_m3h=config.planner_reduced_m3h,
            nominal_m3h=config.planner_nominal_m3h,
            intensive_m3h=config.planner_intensive_m3h,
            source="planner",
            area_outside_standard_range=False,
        )

    base_nominal = din_1946_6_base_nominal(config.living_area_m2)
    f_ws = DIN_INSULATION_FACTORS[config.insulation_level]
    computed_fl = _round_whole_m3h(f_ws * base_nominal)
    computed_rl = _round_whole_m3h(DIN_REDUCED_FACTOR * base_nominal)
    computed_nl = _round_whole_m3h(base_nominal)
    computed_il = _round_whole_m3h(DIN_INTENSIVE_FACTOR * base_nominal)

    source: VentilationConceptSource = "mixed" if planner_count > 0 else "din_formula"
    area_outside = not (
        DIN_STANDARD_AREA_MIN_M2 <= config.living_area_m2 <= DIN_STANDARD_AREA_MAX_M2
    )
    return DinVentilationTargets(
        moisture_protection_m3h=(
            config.planner_moisture_protection_m3h
            if config.planner_moisture_protection_m3h is not None
            else computed_fl
        ),
        reduced_m3h=(
            config.planner_reduced_m3h if config.planner_reduced_m3h is not None else computed_rl
        ),
        nominal_m3h=(
            config.planner_nominal_m3h if config.planner_nominal_m3h is not None else computed_nl
        ),
        intensive_m3h=(
            config.planner_intensive_m3h
            if config.planner_intensive_m3h is not None
            else computed_il
        ),
        source=source,
        area_outside_standard_range=area_outside,
    )


def resolve_ventilation_targets(
    config: VentilationConceptConfig,
) -> DinVentilationTargets | None:
    """Resolve whole-m³/h DIN 1946-6 airflow targets from living area and planner overrides."""

    targets = _resolve_raw_targets(config)
    if targets is None:
        return None
    if (
        validate_planner_levels(
            moisture_protection=targets.moisture_protection_m3h,
            reduced=targets.reduced_m3h,
            nominal=targets.nominal_m3h,
            intensive=targets.intensive_m3h,
        )
        is not None
    ):
        return None
    return DinVentilationTargets(
        moisture_protection_m3h=_opt_round_whole_m3h(targets.moisture_protection_m3h),
        reduced_m3h=_opt_round_whole_m3h(targets.reduced_m3h),
        nominal_m3h=_opt_round_whole_m3h(targets.nominal_m3h),
        intensive_m3h=_opt_round_whole_m3h(targets.intensive_m3h),
        source=targets.source,
        area_outside_standard_range=targets.area_outside_standard_range,
    )


def validate_planner_levels(
    *,
    moisture_protection: float | None,
    reduced: float | None,
    nominal: float | None,
    intensive: float | None,
) -> str | None:
    """Validate that provided planner levels are non-decreasing (FL <= RL <= NL <= IL)."""

    provided = [
        level for level in (moisture_protection, reduced, nominal, intensive) if level is not None
    ]
    for earlier, later in pairwise(provided):
        if earlier > later:
            return "invalid_planner_order"
    return None


def validate_ventilation_concept_config(config: VentilationConceptConfig) -> str | None:
    """Validate monotonicity (FL <= RL <= NL <= IL) across resolved airflow targets."""

    targets = _resolve_raw_targets(config)
    if targets is None:
        return None
    return validate_planner_levels(
        moisture_protection=targets.moisture_protection_m3h,
        reduced=targets.reduced_m3h,
        nominal=targets.nominal_m3h,
        intensive=targets.intensive_m3h,
    )


def evaluate_ventilation_concept(
    config: VentilationConceptConfig,
    *,
    total_supply_air_flow: int | None,
    total_extract_air_flow: int | None,
    totals_complete: bool,
    below_moisture_protection_hours: float | None = None,
    all_off_hours: float | None = None,
    total_room_volume_m3: float | None = None,
) -> VentilationConceptEvaluation | None:
    """Evaluate whole-home airflow totals against resolved DIN 1946-6 targets."""

    targets = resolve_ventilation_targets(config)
    if targets is None:
        return None

    current_airflow_m3h: int | None = None
    if (
        totals_complete
        and is_strict_int(total_supply_air_flow)
        and is_strict_int(total_extract_air_flow)
        and total_supply_air_flow >= 0
        and total_extract_air_flow >= 0
    ):
        current_airflow_m3h = max(total_supply_air_flow, total_extract_air_flow)

    fl_target = targets.moisture_protection_m3h
    nl_target = targets.nominal_m3h

    covers_fl = (
        current_airflow_m3h >= fl_target
        if current_airflow_m3h is not None and fl_target is not None
        else None
    )
    covers_nl = (
        current_airflow_m3h >= nl_target
        if current_airflow_m3h is not None and nl_target is not None
        else None
    )

    below_hours = (
        _opt_non_negative_hours(below_moisture_protection_hours)
        if current_airflow_m3h is not None
        else None
    )

    under_ventilation_hint = (
        current_airflow_m3h is not None
        and fl_target is not None
        and current_airflow_m3h < fl_target
        and below_hours is not None
        and below_hours >= UNDER_VENTILATION_ALERT_HOURS
    )

    resolved_volume_m3: float | None = None
    house_ach: float | None = None
    if is_finite_number(total_room_volume_m3) and total_room_volume_m3 > 0.0:
        volume_float = float(total_room_volume_m3)
        resolved_volume_m3 = round(volume_float, 1) + 0.0
        if current_airflow_m3h is not None:
            rate = current_airflow_m3h / volume_float
            if math.isfinite(rate):
                house_ach = round(rate, 2) + 0.0

    return VentilationConceptEvaluation(
        targets=targets,
        current_airflow_m3h=current_airflow_m3h,
        moisture_protection_coverage_pct=_coverage_pct(current_airflow_m3h, fl_target),
        nominal_coverage_pct=_coverage_pct(current_airflow_m3h, nl_target),
        level_reached=_determine_level_reached(current_airflow_m3h, targets),
        covers_moisture_protection=covers_fl,
        covers_nominal=covers_nl,
        below_moisture_protection_hours=below_hours,
        under_ventilation_hint=under_ventilation_hint,
        total_room_volume_m3=resolved_volume_m3,
        house_air_change_rate=house_ach,
    )


class UnderVentilationTracker:
    """Track sustained periods below moisture-protection airflow using monotonic time."""

    __slots__ = (
        "_below_fl_accumulated_seconds",
        "_below_fl_since_utc",
        "_incomplete_since_monotonic",
        "_last_observed_monotonic",
    )

    def __init__(self) -> None:
        self._below_fl_accumulated_seconds: float = 0.0
        self._below_fl_since_utc: datetime | None = None
        self._last_observed_monotonic: float | None = None
        self._incomplete_since_monotonic: float | None = None

    def observe(
        self,
        *,
        now: datetime,
        now_monotonic: float,
        moisture_protection_m3h: float | None,
        current_airflow_m3h: int | None,
        totals_complete: bool,
    ) -> None:
        """Record one airflow observation and update sustained under-ventilation timers."""

        if (
            moisture_protection_m3h is None
            or not is_finite_number(moisture_protection_m3h)
            or moisture_protection_m3h <= 0.0
        ):
            self.reset()
            return

        if (
            not totals_complete
            or current_airflow_m3h is None
            or not is_strict_int(current_airflow_m3h)
            or current_airflow_m3h < 0
        ):
            if self._below_fl_since_utc is None:
                return
            self._last_observed_monotonic = None
            if self._incomplete_since_monotonic is None:
                self._incomplete_since_monotonic = now_monotonic
            elif (
                now_monotonic - self._incomplete_since_monotonic
                > UNDER_VENTILATION_OUTAGE_GRACE_SECONDS
            ):
                self.reset()
            return

        if current_airflow_m3h >= moisture_protection_m3h:
            self.reset()
            return

        if (
            self._incomplete_since_monotonic is not None
            and now_monotonic - self._incomplete_since_monotonic
            > UNDER_VENTILATION_OUTAGE_GRACE_SECONDS
        ):
            self.reset()

        if self._below_fl_since_utc is None:
            self._below_fl_since_utc = now
            self._below_fl_accumulated_seconds = 0.0
        elif self._last_observed_monotonic is not None:
            self._below_fl_accumulated_seconds += max(
                0.0, now_monotonic - self._last_observed_monotonic
            )

        self._last_observed_monotonic = now_monotonic
        self._incomplete_since_monotonic = None

    def below_moisture_protection_hours(self, now_monotonic: float) -> float | None:
        """Return observed hours below moisture-protection airflow, or None when paused."""

        if self._below_fl_since_utc is None or self._last_observed_monotonic is None:
            return None
        elapsed = self._below_fl_accumulated_seconds + max(
            0.0, now_monotonic - self._last_observed_monotonic
        )
        return elapsed / 3600.0

    def all_off_hours(self, now_monotonic: float) -> float | None:
        """Return None; all-off duration is subsumed by below-moisture-protection tracking."""

        return None

    def reset(self) -> None:
        """Clear all active under-ventilation timers."""

        self._below_fl_accumulated_seconds = 0.0
        self._below_fl_since_utc = None
        self._last_observed_monotonic = None
        self._incomplete_since_monotonic = None

    def diagnostics(self) -> dict[str, object]:
        """Return JSON-serializable diagnostic state for active under-ventilation tracking."""

        return {
            "below_moisture_protection_since": (
                self._below_fl_since_utc.isoformat()
                if self._below_fl_since_utc is not None
                else None
            ),
            "below_moisture_protection_accumulated_seconds": (
                round(self._below_fl_accumulated_seconds, 1) + 0.0
            ),
            "paused": (
                self._below_fl_since_utc is not None and self._last_observed_monotonic is None
            ),
        }
