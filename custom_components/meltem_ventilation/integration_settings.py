"""Shared validation and partial-update helpers for Meltem runtime options."""

from __future__ import annotations

from collections.abc import Mapping, Sequence
from dataclasses import dataclass
from typing import Any, Final

from homeassistant.core import valid_entity_id
from homeassistant.exceptions import ServiceValidationError

from .coercion import is_finite_number, is_strict_int, opt_str, valid_room_key
from .const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_ROOM_ORDER,
    CONF_ROOM_SORT_MODE,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
    DOMAIN,
    HUMIDITY_PROFILES,
    MAX_MAX_REQUESTS_PER_SECOND,
    MIN_MAX_REQUESTS_PER_SECOND,
    ROOM_SORT_MODES,
)
from .filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
    FILTER_CHECK_MODES,
    MAX_FILTER_CHECK_DAYS,
    MIN_FILTER_CHECK_DAYS,
)
from .models import RoomConfig
from .units import parse_room_order, parse_room_sort_mode
from .ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_OUTDOOR_TEMPERATURE_ENTITY,
    CONF_PLANNER_INTENSIVE,
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_REDUCED,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
    DIN_INSULATION_LEVELS,
    MAX_LIVING_AREA_M2,
    MAX_PLANNER_AIRFLOW_M3H,
    MAX_ROOM_VOLUME_M3,
    MIN_LIVING_AREA_M2,
    MIN_PLANNER_AIRFLOW_M3H,
    MIN_ROOM_VOLUME_M3,
    VentilationConceptConfig,
    validate_ventilation_concept_config,
)

__all__ = [
    "IntegrationSettingsUpdateResult",
    "apply_integration_settings_patch",
    "validate_sensor_entity_id",
]

_PLANNER_FIELDS: Final[tuple[str, ...]] = (
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_REDUCED,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_INTENSIVE,
)
_MAX_ENTITY_ID_LENGTH: Final = 256
_MAX_ROOM_CONFIG_ENTRIES: Final = 64


@dataclass(frozen=True, slots=True)
class IntegrationSettingsUpdateResult:
    """Validated config-entry options update produced by a partial settings patch."""

    options: dict[str, Any]
    changed: bool
    dashboard_reload_recommended: bool
    new_request_rate: float | None


def _invalid_input(detail: str) -> ServiceValidationError:
    return ServiceValidationError(
        detail,
        translation_domain=DOMAIN,
        translation_key="invalid_integration_settings",
    )


def validate_sensor_entity_id(raw: object, *, field: str) -> str | None:
    """Validate an optional ``sensor.<object_id>`` entity ID (``None`` / empty clears it)."""

    if raw is None:
        return None
    if not isinstance(raw, str):
        raise _invalid_input(f"{field} must be a sensor entity ID or null")
    cleaned = raw.strip()
    if not cleaned:
        return None
    if len(cleaned) > _MAX_ENTITY_ID_LENGTH or any(
        ch.isspace() or not ch.isprintable() for ch in cleaned
    ):
        raise _invalid_input(f"{field} contains invalid characters")
    domain, separator, object_id = cleaned.partition(".")
    if separator != "." or domain != "sensor" or not object_id or not valid_entity_id(cleaned):
        raise _invalid_input(f"{field} must be a sensor.* entity ID")
    return cleaned


def _validate_optional_bounded_float(
    raw: object,
    *,
    field: str,
    minimum: float,
    maximum: float,
) -> float | None:
    if raw is None:
        return None
    if not is_finite_number(raw):
        raise _invalid_input(f"{field} must be a finite number")
    value = float(raw) + 0.0
    if not minimum <= value <= maximum:
        raise _invalid_input(f"{field} must be between {minimum:g} and {maximum:g}")
    return value


def _validate_required_bounded_float(
    raw: object,
    *,
    field: str,
    minimum: float,
    maximum: float,
) -> float:
    value = _validate_optional_bounded_float(raw, field=field, minimum=minimum, maximum=maximum)
    if value is None:
        raise _invalid_input(f"{field} is required")
    return value


def _validate_bool(raw: object, *, field: str) -> bool:
    if not isinstance(raw, bool):
        raise _invalid_input(f"{field} must be a boolean")
    return raw


def _validate_enum(raw: object, allowed: Sequence[str], *, field: str) -> str:
    if not isinstance(raw, str) or raw not in allowed:
        raise _invalid_input(f"{field} must be one of: {', '.join(allowed)}")
    return raw


def _apply_dashboard_patch(
    options: dict[str, Any],
    patch: Mapping[str, Any],
    *,
    known_room_keys: frozenset[str],
) -> None:
    if CONF_SHOW_SIDEBAR_DASHBOARD in patch:
        options[CONF_SHOW_SIDEBAR_DASHBOARD] = _validate_bool(
            patch[CONF_SHOW_SIDEBAR_DASHBOARD],
            field=CONF_SHOW_SIDEBAR_DASHBOARD,
        )
    if CONF_ROOM_SORT_MODE in patch:
        options[CONF_ROOM_SORT_MODE] = _validate_enum(
            patch[CONF_ROOM_SORT_MODE],
            ROOM_SORT_MODES,
            field=CONF_ROOM_SORT_MODE,
        )
    if CONF_ROOM_ORDER in patch:
        raw_order = patch[CONF_ROOM_ORDER]
        if raw_order is None:
            options.pop(CONF_ROOM_ORDER, None)
        else:
            if (
                not isinstance(raw_order, list)
                or len(raw_order) > _MAX_ROOM_CONFIG_ENTRIES
                or not all(isinstance(item, str) for item in raw_order)
            ):
                raise _invalid_input(f"{CONF_ROOM_ORDER} must be a list of room keys")
            cleaned = [
                key
                for key in parse_room_order(raw_order)
                if valid_room_key(key) and (not known_room_keys or key in known_room_keys)
            ]
            if cleaned:
                options[CONF_ROOM_ORDER] = cleaned
            else:
                options.pop(CONF_ROOM_ORDER, None)


def _apply_room_volumes_patch(
    options: dict[str, Any],
    raw_volumes: object,
    *,
    known_room_keys: frozenset[str],
) -> None:
    if not isinstance(raw_volumes, Mapping) or len(raw_volumes) > _MAX_ROOM_CONFIG_ENTRIES:
        raise _invalid_input(f"{CONF_ROOM_VOLUMES} must be a mapping")
    existing = dict(VentilationConceptConfig.from_options(options).room_volumes_m3)
    for raw_key, raw_vol in raw_volumes.items():
        room_key = opt_str(raw_key)
        if (
            room_key is None
            or not valid_room_key(room_key)
            or (known_room_keys and room_key not in known_room_keys)
        ):
            raise _invalid_input(f"Unknown room key in {CONF_ROOM_VOLUMES}: {raw_key!r}")
        vol_val = _validate_optional_bounded_float(
            raw_vol,
            field=f"{CONF_ROOM_VOLUMES}.{room_key}",
            minimum=MIN_ROOM_VOLUME_M3,
            maximum=MAX_ROOM_VOLUME_M3,
        )
        if vol_val is not None:
            existing[room_key] = vol_val
        else:
            existing.pop(room_key, None)
    if known_room_keys:
        existing = {k: v for k, v in existing.items() if k in known_room_keys}
    if existing:
        options[CONF_ROOM_VOLUMES] = existing
    else:
        options.pop(CONF_ROOM_VOLUMES, None)


def _apply_surface_entities_patch(
    options: dict[str, Any],
    raw_surfaces: object,
    *,
    known_room_keys: frozenset[str],
    humidity_room_keys: frozenset[str],
) -> None:
    if not isinstance(raw_surfaces, Mapping) or len(raw_surfaces) > _MAX_ROOM_CONFIG_ENTRIES:
        raise _invalid_input(f"{CONF_SURFACE_TEMPERATURE_ENTITIES} must be a mapping")
    existing = dict(VentilationConceptConfig.from_options(options).surface_temperature_entities)
    for raw_key, raw_entity in raw_surfaces.items():
        room_key = opt_str(raw_key)
        if (
            room_key is None
            or not valid_room_key(room_key)
            or (known_room_keys and room_key not in known_room_keys)
        ):
            raise _invalid_input(
                f"Unknown room key in {CONF_SURFACE_TEMPERATURE_ENTITIES}: {raw_key!r}"
            )
        entity_id = validate_sensor_entity_id(
            raw_entity,
            field=f"{CONF_SURFACE_TEMPERATURE_ENTITIES}.{room_key}",
        )
        if entity_id is not None:
            if known_room_keys and room_key not in humidity_room_keys:
                raise _invalid_input(f"Room {room_key!r} does not support humidity-based mold risk")
            existing[room_key] = entity_id
        else:
            existing.pop(room_key, None)
    if known_room_keys:
        existing = {k: v for k, v in existing.items() if k in humidity_room_keys}
    if existing:
        options[CONF_SURFACE_TEMPERATURE_ENTITIES] = existing
    else:
        options.pop(CONF_SURFACE_TEMPERATURE_ENTITIES, None)


def _apply_building_physics_patch(
    options: dict[str, Any],
    patch: Mapping[str, Any],
    *,
    known_room_keys: frozenset[str],
    humidity_room_keys: frozenset[str],
) -> None:
    if CONF_LIVING_AREA_M2 in patch:
        area = _validate_optional_bounded_float(
            patch[CONF_LIVING_AREA_M2],
            field=CONF_LIVING_AREA_M2,
            minimum=MIN_LIVING_AREA_M2,
            maximum=MAX_LIVING_AREA_M2,
        )
        if area is not None:
            options[CONF_LIVING_AREA_M2] = area
        else:
            options.pop(CONF_LIVING_AREA_M2, None)

    if CONF_DIN_INSULATION_LEVEL in patch:
        options[CONF_DIN_INSULATION_LEVEL] = _validate_enum(
            patch[CONF_DIN_INSULATION_LEVEL],
            DIN_INSULATION_LEVELS,
            field=CONF_DIN_INSULATION_LEVEL,
        )

    for key in _PLANNER_FIELDS:
        if key in patch:
            level = _validate_optional_bounded_float(
                patch[key],
                field=key,
                minimum=MIN_PLANNER_AIRFLOW_M3H,
                maximum=MAX_PLANNER_AIRFLOW_M3H,
            )
            if level is not None:
                options[key] = level
            else:
                options.pop(key, None)

    if CONF_OUTDOOR_TEMPERATURE_ENTITY in patch:
        outdoor = validate_sensor_entity_id(
            patch[CONF_OUTDOOR_TEMPERATURE_ENTITY],
            field=CONF_OUTDOOR_TEMPERATURE_ENTITY,
        )
        if outdoor is not None:
            options[CONF_OUTDOOR_TEMPERATURE_ENTITY] = outdoor
        else:
            options.pop(CONF_OUTDOOR_TEMPERATURE_ENTITY, None)

    if CONF_ROOM_VOLUMES in patch:
        _apply_room_volumes_patch(
            options,
            patch[CONF_ROOM_VOLUMES],
            known_room_keys=known_room_keys,
        )

    if CONF_SURFACE_TEMPERATURE_ENTITIES in patch:
        _apply_surface_entities_patch(
            options,
            patch[CONF_SURFACE_TEMPERATURE_ENTITIES],
            known_room_keys=known_room_keys,
            humidity_room_keys=humidity_room_keys,
        )

    candidate = VentilationConceptConfig.from_options(options)
    if validate_ventilation_concept_config(candidate) is not None:
        raise ServiceValidationError(
            translation_domain=DOMAIN,
            translation_key="invalid_planner_order",
        )


def _apply_maintenance_patch(options: dict[str, Any], patch: Mapping[str, Any]) -> None:
    if CONF_FILTER_CHECK_MODE in patch:
        options[CONF_FILTER_CHECK_MODE] = _validate_enum(
            patch[CONF_FILTER_CHECK_MODE],
            FILTER_CHECK_MODES,
            field=CONF_FILTER_CHECK_MODE,
        )
    if CONF_FILTER_CHECK_DAYS in patch:
        raw_days = patch[CONF_FILTER_CHECK_DAYS]
        if not is_strict_int(raw_days) or not (
            MIN_FILTER_CHECK_DAYS <= raw_days <= MAX_FILTER_CHECK_DAYS
        ):
            raise _invalid_input(
                f"{CONF_FILTER_CHECK_DAYS} must be an integer between "
                f"{MIN_FILTER_CHECK_DAYS} and {MAX_FILTER_CHECK_DAYS}"
            )
        options[CONF_FILTER_CHECK_DAYS] = raw_days
    if CONF_FILTER_HEATING_SEASON_HINT in patch:
        options[CONF_FILTER_HEATING_SEASON_HINT] = _validate_bool(
            patch[CONF_FILTER_HEATING_SEASON_HINT],
            field=CONF_FILTER_HEATING_SEASON_HINT,
        )


def apply_integration_settings_patch(
    current_options: Mapping[str, Any],
    patch: Mapping[str, Any],
    *,
    rooms: Sequence[RoomConfig],
) -> IntegrationSettingsUpdateResult:
    """Validate and merge a partial settings update into ``current_options``."""

    options: dict[str, Any] = dict(current_options)
    options.setdefault(CONF_SHOW_SIDEBAR_DASHBOARD, DEFAULT_SHOW_SIDEBAR_DASHBOARD)
    options.setdefault(CONF_MAX_REQUESTS_PER_SECOND, DEFAULT_MAX_REQUESTS_PER_SECOND)

    known_room_keys = frozenset(room.key for room in rooms)
    humidity_room_keys = frozenset(room.key for room in rooms if room.profile in HUMIDITY_PROFILES)

    prev_rate = float(
        current_options.get(CONF_MAX_REQUESTS_PER_SECOND, DEFAULT_MAX_REQUESTS_PER_SECOND)
    )
    prev_dashboard = (
        bool(current_options.get(CONF_SHOW_SIDEBAR_DASHBOARD, DEFAULT_SHOW_SIDEBAR_DASHBOARD)),
        parse_room_sort_mode(current_options.get(CONF_ROOM_SORT_MODE)),
        parse_room_order(current_options.get(CONF_ROOM_ORDER)),
    )

    _apply_dashboard_patch(options, patch, known_room_keys=known_room_keys)
    _apply_building_physics_patch(
        options,
        patch,
        known_room_keys=known_room_keys,
        humidity_room_keys=humidity_room_keys,
    )
    _apply_maintenance_patch(options, patch)

    new_request_rate: float | None = None
    if CONF_MAX_REQUESTS_PER_SECOND in patch:
        rate = _validate_required_bounded_float(
            patch[CONF_MAX_REQUESTS_PER_SECOND],
            field=CONF_MAX_REQUESTS_PER_SECOND,
            minimum=MIN_MAX_REQUESTS_PER_SECOND,
            maximum=MAX_MAX_REQUESTS_PER_SECOND,
        )
        options[CONF_MAX_REQUESTS_PER_SECOND] = rate
        if rate != prev_rate:
            new_request_rate = rate

    new_dashboard = (
        bool(options.get(CONF_SHOW_SIDEBAR_DASHBOARD, DEFAULT_SHOW_SIDEBAR_DASHBOARD)),
        parse_room_sort_mode(options.get(CONF_ROOM_SORT_MODE)),
        parse_room_order(options.get(CONF_ROOM_ORDER)),
    )
    changed = options != dict(current_options)
    return IntegrationSettingsUpdateResult(
        options=options,
        changed=changed,
        dashboard_reload_recommended=new_dashboard != prev_dashboard,
        new_request_rate=new_request_rate,
    )
