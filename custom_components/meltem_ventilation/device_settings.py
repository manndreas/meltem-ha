"""Compile-time allowlist, encoding, and validation for persistent Meltem device settings.

Every user-facing parameter served over the ``40911`` / ``40901..40902`` /
``40949..40952`` / ``40954`` tag protocol is declared in :data:`DEVICE_SETTING_SPECS`.
Service, calibration, frost-tuning, RF-binding, boot, and factory-reset tags are
permanently excluded by compile-time allowlist and profile gating.
"""

from __future__ import annotations

import math
from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import Final, Literal

from .coercion import is_finite_number, is_strict_int
from .const import (
    ALL_PROFILES,
    ALLOWED_USER_TAG_IDS,
    DEVICE_SETTING_WRITE_PREFIX,
    HUMIDITY_PROFILES,
    II_PROFILES,
    S_PROFILES,
    VOC_PROFILES,
)
from .modbus_helpers import MeltemModbusError
from .models import DeviceSettingValue

__all__ = [
    "ALLOWED_USER_TAG_IDS",
    "DEVICE_SETTINGS_BY_KEY",
    "DEVICE_SETTINGS_BY_TAG_ID",
    "DEVICE_SETTING_RANGE_PAIRS",
    "DEVICE_SETTING_SPECS",
    "TEMPERATURE_PROGRAM_MAX_KEY",
    "TEMPERATURE_PROGRAM_MIN_KEY",
    "TIER1_DEVICE_SETTING_KEYS",
    "TIER1_DEVICE_SETTING_TAG_IDS",
    "DeviceSettingDomain",
    "DeviceSettingGroup",
    "DeviceSettingSpec",
    "decode_device_setting_raw",
    "device_setting_step",
    "device_setting_write_key",
    "device_settings_for_profile",
    "encode_device_setting_value",
    "get_device_setting_by_key",
    "get_device_setting_by_tag_id",
    "validate_temperature_program_bounds",
]

type DeviceSettingDomain = Literal["number", "switch"]
type DeviceSettingGroup = Literal[
    "intensive",
    "keypad",
    "cross_air",
    "standby",
    "interval",
    "temperature",
    "night",
    "two_sensor",
]

TEMPERATURE_PROGRAM_MIN_KEY: Final = "temperature_program_min_supply_temp"
TEMPERATURE_PROGRAM_MAX_KEY: Final = "temperature_program_max_supply_temp"
DEVICE_SETTING_RANGE_PAIRS: Final[tuple[tuple[str, str], ...]] = (
    (TEMPERATURE_PROGRAM_MIN_KEY, TEMPERATURE_PROGRAM_MAX_KEY),
)


@dataclass(frozen=True, slots=True)
class DeviceSettingSpec:
    """Compile-time specification for one allowed user-facing device setting tag."""

    tag_id: int
    key: str
    group: DeviceSettingGroup
    domain: DeviceSettingDomain
    profiles: frozenset[str]
    unit: str | None
    write_min: float
    write_max: float
    read_min_raw: int
    read_max_raw: int
    default: DeviceSettingValue
    step_ii: float = 1.0
    step_s: float = 1.0
    scale: int = 1
    raw_true: int = 1
    tier: Literal[1, 2] = 2


# All airflow tags use the nominal 0..100 scale (10..100 for Tag 9) on every
# profile (step 1 on M-WRG-II, step 10 on M-WRG-S); never clamp to 97 here.
DEVICE_SETTING_SPECS: Final[tuple[DeviceSettingSpec, ...]] = (
    # Intensive (Tier 1)
    DeviceSettingSpec(
        tag_id=11,
        key="intensive_airflow",
        group="intensive",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=100,
        step_ii=1,
        step_s=10,
        tier=1,
    ),
    DeviceSettingSpec(
        tag_id=12,
        key="intensive_duration",
        group="intensive",
        domain="number",
        profiles=ALL_PROFILES,
        unit="min",
        write_min=0,
        write_max=240,
        read_min_raw=0,
        read_max_raw=240,
        default=15,
        tier=1,
    ),
    # Keypad presets (Tier 1 for keys 1..3, Tier 2 for M-WRG-II key 4)
    DeviceSettingSpec(
        tag_id=13,
        key="keypad_low_airflow",
        group="keypad",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=10,
        step_ii=1,
        step_s=10,
        tier=1,
    ),
    DeviceSettingSpec(
        tag_id=14,
        key="keypad_medium_airflow",
        group="keypad",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=30,
        step_ii=1,
        step_s=10,
        tier=1,
    ),
    DeviceSettingSpec(
        tag_id=15,
        key="keypad_high_airflow",
        group="keypad",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=60,
        step_ii=1,
        step_s=10,
        tier=1,
    ),
    DeviceSettingSpec(
        tag_id=19,
        key="keypad_enabled",
        group="keypad",
        domain="switch",
        profiles=ALL_PROFILES,
        unit=None,
        write_min=0,
        write_max=2,
        read_min_raw=0,
        read_max_raw=3,
        default=True,
        raw_true=2,
    ),
    DeviceSettingSpec(
        tag_id=44,
        key="keypad_key4_extract_airflow",
        group="keypad",
        domain="number",
        profiles=II_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=70,
    ),
    DeviceSettingSpec(
        tag_id=45,
        key="keypad_key4_supply_airflow",
        group="keypad",
        domain="number",
        profiles=II_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=70,
    ),
    # Cross-air hardware program defaults
    DeviceSettingSpec(
        tag_id=43,
        key="cross_air_supply_mode_supply_airflow",
        group="cross_air",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=50,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=42,
        key="cross_air_supply_mode_extract_airflow",
        group="cross_air",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=0,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=47,
        key="cross_air_extract_mode_supply_airflow",
        group="cross_air",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=0,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=46,
        key="cross_air_extract_mode_extract_airflow",
        group="cross_air",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=50,
        step_ii=1,
        step_s=10,
    ),
    # Standby & acoustics
    DeviceSettingSpec(
        tag_id=7,
        key="standby_pause_time",
        group="standby",
        domain="number",
        profiles=ALL_PROFILES,
        unit="min",
        write_min=1,
        write_max=255,
        read_min_raw=1,
        read_max_raw=255,
        default=60,
    ),
    DeviceSettingSpec(
        tag_id=8,
        key="standby_sample_time",
        group="standby",
        domain="number",
        profiles=ALL_PROFILES,
        unit="min",
        write_min=5,
        write_max=255,
        read_min_raw=1,
        read_max_raw=255,
        default=5,
    ),
    DeviceSettingSpec(
        tag_id=9,
        key="standby_sample_airflow",
        group="standby",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=10,
        write_max=100,
        read_min_raw=10,
        read_max_raw=100,
        default=20,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=10,
        key="standby_close_flaps",
        group="standby",
        domain="switch",
        profiles=ALL_PROFILES,
        unit=None,
        write_min=0,
        write_max=1,
        read_min_raw=0,
        read_max_raw=1,
        default=True,
    ),
    DeviceSettingSpec(
        tag_id=76,
        key="filter_buzzer_enabled",
        group="standby",
        domain="switch",
        profiles=ALL_PROFILES,
        unit=None,
        write_min=0,
        write_max=1,
        read_min_raw=0,
        read_max_raw=1,
        default=True,
    ),
    DeviceSettingSpec(
        tag_id=122,
        key="mode_led_on_time",
        group="standby",
        domain="number",
        profiles=II_PROFILES,
        unit="s",
        write_min=0,
        write_max=180,
        read_min_raw=0,
        read_max_raw=180,
        default=10,
    ),
    DeviceSettingSpec(
        tag_id=132,
        key="status_led_on_time",
        group="standby",
        domain="number",
        profiles=II_PROFILES,
        unit="s",
        write_min=0,
        write_max=180,
        read_min_raw=0,
        read_max_raw=180,
        default=10,
    ),
    # Interval program
    DeviceSettingSpec(
        tag_id=66,
        key="interval_operating_airflow",
        group="interval",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=30,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=67,
        key="interval_pause_airflow",
        group="interval",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=0,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=68,
        key="interval_operating_time",
        group="interval",
        domain="number",
        profiles=ALL_PROFILES,
        unit="min",
        write_min=1,
        write_max=1440,
        read_min_raw=1,
        read_max_raw=1440,
        default=60,
    ),
    DeviceSettingSpec(
        tag_id=69,
        key="interval_pause_time",
        group="interval",
        domain="number",
        profiles=ALL_PROFILES,
        unit="min",
        write_min=1,
        write_max=1440,
        read_min_raw=1,
        read_max_raw=1440,
        default=60,
    ),
    # Temperature program (gated to HUMIDITY_PROFILES carrying supply temp sensor 41009)
    DeviceSettingSpec(
        tag_id=65,
        key="temperature_program_airflow",
        group="temperature",
        domain="number",
        profiles=HUMIDITY_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=30,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=81,
        key=TEMPERATURE_PROGRAM_MIN_KEY,
        group="temperature",
        domain="number",
        profiles=HUMIDITY_PROFILES,
        unit="°C",
        write_min=0.0,
        write_max=50.0,
        read_min_raw=0,
        read_max_raw=100,
        default=3.0,
        step_ii=0.5,
        step_s=0.5,
        scale=2,
    ),
    DeviceSettingSpec(
        tag_id=82,
        key=TEMPERATURE_PROGRAM_MAX_KEY,
        group="temperature",
        domain="number",
        profiles=HUMIDITY_PROFILES,
        unit="°C",
        write_min=0.0,
        write_max=50.0,
        read_min_raw=0,
        read_max_raw=100,
        default=30.0,
        step_ii=0.5,
        step_s=0.5,
        scale=2,
    ),
    # Summer-Night ventilation (Tag 58 is M-WRG-II duration; M-WRG-S uses Tag 58 differently)
    DeviceSettingSpec(
        tag_id=58,
        key="night_ventilation_duration",
        group="night",
        domain="number",
        profiles=II_PROFILES,
        unit="min",
        write_min=0,
        write_max=1440,
        read_min_raw=0,
        read_max_raw=1440,
        default=360,
    ),
    DeviceSettingSpec(
        tag_id=60,
        key="night_ventilation_supply_airflow",
        group="night",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=10,
        step_ii=1,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=61,
        key="night_ventilation_extract_airflow",
        group="night",
        domain="number",
        profiles=ALL_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=10,
        step_ii=1,
        step_s=10,
    ),
    # 2-Sensor VOC outdoor-air protection (O/VOC-AUL only)
    DeviceSettingSpec(
        tag_id=151,
        key="two_sensor_voc_enabled",
        group="two_sensor",
        domain="switch",
        profiles=VOC_PROFILES,
        unit=None,
        write_min=0,
        write_max=1,
        read_min_raw=0,
        read_max_raw=1,
        default=True,
    ),
    DeviceSettingSpec(
        tag_id=152,
        key="two_sensor_voc_threshold",
        group="two_sensor",
        domain="number",
        profiles=VOC_PROFILES,
        unit="ppm",
        write_min=0,
        write_max=4000,
        read_min_raw=0,
        read_max_raw=4000,
        default=1500,
        step_ii=10,
        step_s=10,
    ),
    DeviceSettingSpec(
        tag_id=153,
        key="two_sensor_voc_min_supply_airflow",
        group="two_sensor",
        domain="number",
        profiles=VOC_PROFILES,
        unit="m³/h",
        write_min=0,
        write_max=100,
        read_min_raw=0,
        read_max_raw=100,
        default=10,
    ),
    DeviceSettingSpec(
        tag_id=154,
        key="two_sensor_voc_delay",
        group="two_sensor",
        domain="number",
        profiles=VOC_PROFILES,
        unit="min",
        write_min=0,
        write_max=120,
        read_min_raw=0,
        read_max_raw=120,
        default=10,
    ),
)

DEVICE_SETTINGS_BY_KEY: Final[Mapping[str, DeviceSettingSpec]] = MappingProxyType(
    {spec.key: spec for spec in DEVICE_SETTING_SPECS}
)
DEVICE_SETTINGS_BY_TAG_ID: Final[Mapping[int, DeviceSettingSpec]] = MappingProxyType(
    {spec.tag_id: spec for spec in DEVICE_SETTING_SPECS}
)
TIER1_DEVICE_SETTING_KEYS: Final[tuple[str, ...]] = tuple(
    spec.key for spec in DEVICE_SETTING_SPECS if spec.tier == 1
)
TIER1_DEVICE_SETTING_TAG_IDS: Final[frozenset[int]] = frozenset(
    spec.tag_id for spec in DEVICE_SETTING_SPECS if spec.tier == 1
)


def get_device_setting_by_tag_id(
    tag_id: object, *, profile: str | None = None
) -> DeviceSettingSpec:
    """Resolve one allowlisted user tag ID and optionally enforce profile compatibility."""

    if not is_strict_int(tag_id) or tag_id not in ALLOWED_USER_TAG_IDS:
        raise MeltemModbusError(f"Forbidden or unknown device setting tag ID: {tag_id!r}")
    spec = DEVICE_SETTINGS_BY_TAG_ID[tag_id]
    if profile is not None and profile not in spec.profiles:
        raise MeltemModbusError(
            f"Device setting tag {tag_id} ({spec.key}) is not supported on profile {profile!r}"
        )
    return spec


def get_device_setting_by_key(key: str, *, profile: str | None = None) -> DeviceSettingSpec:
    """Resolve one allowlisted user setting key and optionally enforce profile compatibility."""

    spec = DEVICE_SETTINGS_BY_KEY.get(key)
    if spec is None:
        raise MeltemModbusError(f"Unknown device setting key: {key!r}")
    if profile is not None and profile not in spec.profiles:
        raise MeltemModbusError(
            f"Device setting {key!r} (tag {spec.tag_id}) is not supported on profile {profile!r}"
        )
    return spec


def device_setting_write_key(key: str) -> str:
    """Return the write-confirmation key for one allowlisted device setting."""

    get_device_setting_by_key(key)
    return f"{DEVICE_SETTING_WRITE_PREFIX}{key}"


def device_settings_for_profile(profile: str) -> tuple[DeviceSettingSpec, ...]:
    """Return every allowlisted device setting supported by ``profile``."""

    return tuple(spec for spec in DEVICE_SETTING_SPECS if profile in spec.profiles)


def device_setting_step(spec: DeviceSettingSpec, profile: str) -> float:
    """Return the interactive write step for ``spec`` on ``profile``."""

    return spec.step_s if profile in S_PROFILES else spec.step_ii


def decode_device_setting_raw(spec: DeviceSettingSpec, raw: int) -> DeviceSettingValue:
    """Validate raw readback plausibility and convert to the display value.

    Read plausibility checks ``read_min_raw <= raw <= read_max_raw`` only so
    values written at finer granularity by the Meltem app remain readable.
    """

    if not is_strict_int(raw) or not spec.read_min_raw <= raw <= spec.read_max_raw:
        raise MeltemModbusError(
            f"Implausible raw value {raw!r} for device setting {spec.key} "
            f"(expected {spec.read_min_raw}..{spec.read_max_raw})"
        )
    if spec.domain == "switch":
        return bool(raw)
    if spec.scale > 1:
        return raw / float(spec.scale)
    return int(raw)


def encode_device_setting_value(
    spec: DeviceSettingSpec,
    value: DeviceSettingValue,
    *,
    profile: str,
) -> tuple[int, DeviceSettingValue]:
    """Normalize and encode one display value into ``(raw_int, normalized_value)``."""

    if profile not in spec.profiles:
        raise MeltemModbusError(
            f"Device setting {spec.key!r} (tag {spec.tag_id}) is not supported on profile "
            f"{profile!r}"
        )
    if spec.domain == "switch":
        if not isinstance(value, bool):
            raise MeltemModbusError(
                f"Device setting {spec.key!r} expects a boolean value, got {value!r}"
            )
        return (spec.raw_true if value else 0), value

    if not is_finite_number(value):
        raise MeltemModbusError(
            f"Device setting {spec.key!r} expects a finite numeric value, got {value!r}"
        )

    if spec.scale > 1:
        clamped = max(spec.write_min, min(spec.write_max, float(value)))
        # Deterministic half-up scaling avoids IEEE-754 banker's rounding on 0.25/0.75 steps.
        raw = max(
            spec.read_min_raw,
            min(spec.read_max_raw, math.floor(clamped * spec.scale + 0.5)),
        )
        return raw, raw / float(spec.scale)

    min_val = int(spec.write_min)
    max_val = int(spec.write_max)
    step = int(device_setting_step(spec, profile))
    clamped = max(float(min_val), min(float(max_val), float(value)))
    raw = min_val + math.floor((clamped - min_val) / step + 0.5) * step
    raw = max(min_val, min(max_val, raw))
    return raw, raw


def validate_temperature_program_bounds(
    min_temp: float | None,
    max_temp: float | None,
) -> None:
    """Reject inverted temperature-program supply-temperature bounds."""

    if min_temp is not None and max_temp is not None and min_temp > max_temp:
        raise MeltemModbusError(
            "Temperature program minimum supply temperature must not exceed maximum supply "
            "temperature"
        )
