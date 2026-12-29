"""DIN 1946-6 ventilation concept calculation and sustained under-ventilation tracking."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from datetime import datetime
from itertools import pairwise
from types import MappingProxyType
from typing import Final, Literal

from .coercion import is_finite_number, is_strict_int, opt_str

CONF_LIVING_AREA_M2: Final = "living_area_m2"
CONF_DIN_INSULATION_LEVEL: Final = "din_insulation_level"
CONF_PLANNER_MOISTURE_PROTECTION: Final = "planner_moisture_protection_m3h"
CONF_PLANNER_REDUCED: Final = "planner_reduced_m3h"
CONF_PLANNER_NOMINAL: Final = "planner_nominal_m3h"
CONF_PLANNER_INTENSIVE: Final = "planner_intensive_m3h"
CONF_ROOM_VOLUMES: Final = "room_volumes_m3"
CONF_SURFACE_TEMPERATURE_ENTITIES: Final = "surface_temperature_entities"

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
DIN_STANDARD_AREA_MIN_M2: Final = 30.0
DIN_STANDARD_AREA_MAX_M2: Final = 210.0
MIN_LIVING_AREA_M2: Final = 10.0
MAX_LIVING_AREA_M2: Final = 1000.0
MIN_ROOM_VOLUME_M3: Final = 1.0
MAX_ROOM_VOLUME_M3: Final = 2000.0
MIN_PLANNER_AIRFLOW_M3H: Final = 1.0
MAX_PLANNER_AIRFLOW_M3H: Final = 2000.0
UNDER_VENTILATION_ALERT_HOURS: Final = 6.0
ALL_OFF_ALERT_HOURS: Final = 24.0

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
    return "below_moisture_protection"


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
        )


@dataclass(frozen=True, slots=True)
class DinVentilationTargets:
    """Resolved DIN 1946-6 target airflow levels in m³/h."""

    moisture_protection_m3h: float | None
    reduced_m3h: float | None
    nominal_m3h: float | None
    intensive_m3h: float | None
    source: VentilationConceptSource
    area_outside_standard_range: bool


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


def resolve_ventilation_targets(
    config: VentilationConceptConfig,
) -> DinVentilationTargets | None:
    """Resolve DIN 1946-6 airflow targets from living area and planner overrides."""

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
    computed_fl = round(f_ws * base_nominal, 1)
    computed_rl = round(DIN_REDUCED_FACTOR * base_nominal, 1)
    computed_nl = round(base_nominal, 1)
    computed_il = round(DIN_INTENSIVE_FACTOR * base_nominal, 1)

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


def evaluate_ventilation_concept(
    config: VentilationConceptConfig,
    *,
    total_supply_air_flow: int | None,
    total_extract_air_flow: int | None,
    totals_complete: bool,
    below_moisture_protection_hours: float | None = None,
    all_off_hours: float | None = None,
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

    below_hours = _opt_non_negative_hours(below_moisture_protection_hours)
    off_hours = _opt_non_negative_hours(all_off_hours)

    under_ventilation_hint = (
        current_airflow_m3h is not None
        and fl_target is not None
        and current_airflow_m3h < fl_target
        and (
            (below_hours is not None and below_hours >= UNDER_VENTILATION_ALERT_HOURS)
            or (
                current_airflow_m3h == 0
                and off_hours is not None
                and off_hours >= ALL_OFF_ALERT_HOURS
            )
        )
    )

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
    )


class UnderVentilationTracker:
    """Track sustained periods below moisture-protection airflow using monotonic time."""

    __slots__ = (
        "_all_off_since_monotonic",
        "_all_off_since_utc",
        "_below_fl_since_monotonic",
        "_below_fl_since_utc",
    )

    def __init__(self) -> None:
        self._below_fl_since_monotonic: float | None = None
        self._below_fl_since_utc: datetime | None = None
        self._all_off_since_monotonic: float | None = None
        self._all_off_since_utc: datetime | None = None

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
            return

        if current_airflow_m3h < moisture_protection_m3h:
            if self._below_fl_since_monotonic is None:
                self._below_fl_since_monotonic = now_monotonic
                self._below_fl_since_utc = now
        else:
            self._below_fl_since_monotonic = None
            self._below_fl_since_utc = None

        if current_airflow_m3h == 0:
            if self._all_off_since_monotonic is None:
                self._all_off_since_monotonic = now_monotonic
                self._all_off_since_utc = now
        else:
            self._all_off_since_monotonic = None
            self._all_off_since_utc = None

    def below_moisture_protection_hours(self, now_monotonic: float) -> float | None:
        """Return elapsed hours continuously below moisture-protection airflow."""

        if self._below_fl_since_monotonic is None:
            return None
        return max(0.0, now_monotonic - self._below_fl_since_monotonic) / 3600.0

    def all_off_hours(self, now_monotonic: float) -> float | None:
        """Return elapsed hours with zero total airflow."""

        if self._all_off_since_monotonic is None:
            return None
        return max(0.0, now_monotonic - self._all_off_since_monotonic) / 3600.0

    def reset(self) -> None:
        """Clear all active under-ventilation timers."""

        self._below_fl_since_monotonic = None
        self._below_fl_since_utc = None
        self._all_off_since_monotonic = None
        self._all_off_since_utc = None

    def diagnostics(self) -> dict[str, object]:
        """Return JSON-serializable diagnostic timestamps for active timers."""

        return {
            "below_moisture_protection_since": (
                self._below_fl_since_utc.isoformat()
                if self._below_fl_since_utc is not None
                else None
            ),
            "all_off_since": (
                self._all_off_since_utc.isoformat() if self._all_off_since_utc is not None else None
            ),
        }
