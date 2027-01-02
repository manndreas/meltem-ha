"""Graded equipment-level mock gateway fixtures for deterministic screenshot capture."""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from types import MappingProxyType
from typing import TYPE_CHECKING, Final, TypedDict

from custom_components.meltem_ventilation.const import (
    CO2_PROFILES,
    HUMIDITY_PROFILES,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_SENSOR_CONTROL,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_INTENSIVE,
    PROFILE_METADATA,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_MAX_LEVEL,
    REGISTER_CO2_MIN_LEVEL,
    REGISTER_CO2_STARTING_POINT,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_DAYS_UNTIL_FILTER_CHANGE,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTERNAL_INPUT_LEVEL,
    REGISTER_EXTERNAL_INPUT_ON_DELAY,
    REGISTER_EXTERNAL_INPUT_RUN_ON,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_EXTRACT_MODE_STATUS,
    REGISTER_FILTER_CHANGE_DUE,
    REGISTER_FROST_PROTECTION_ACTIVE,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_MAX_LEVEL,
    REGISTER_HUMIDITY_MIN_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_RF_SIGNAL_STRENGTH,
    REGISTER_SCHEDULER_STATE,
    REGISTER_SUPPLY_AIR_FLOW,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_SUPPLY_MODE_STATUS,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
    VOC_PROFILES,
)
from custom_components.meltem_ventilation.models import ScheduleSwitchPoint
from tools._mock_model import (
    NO_HUMIDITY_VALUE,
    NO_SENSOR_VALUE,
    REGISTER_MAP_FORMAT,
    word_swapped_float,
)

if TYPE_CHECKING:
    from tools.mock_gateway import RtuTcpMockGateway

# Threshold matching dashboard._CLIMATE_MATRIX_THRESHOLD for mounting the climate matrix card.
CLIMATE_MATRIX_THRESHOLD: Final = 4

_THERMAL_OPTIONAL_ENTITIES: Final[tuple[str, ...]] = (
    "heat_recovery_power",
    "heat_recovery_energy",
    "heat_loss_power",
    "heat_loss_energy",
)
_EXTERNAL_INPUT_OPTIONAL_ENTITIES: Final[tuple[str, ...]] = (
    "external_input_level",
    "external_input_on_delay",
    "external_input_run_on",
)
_GATEWAY_THERMAL_OPTIONAL_ENTITIES: Final[tuple[str, ...]] = (
    "gateway_heat_recovery_power",
    "gateway_heat_recovery_energy",
    "gateway_heat_loss_power",
    "gateway_heat_loss_energy",
)
_VOC_EXTRA_OPTIONAL_ENTITIES: Final[tuple[str, ...]] = (
    "co2_supply_air",
    "voc_extract_air",
)


def _unit_temps(
    extract_c: float, outdoor_c: float, supply_c: float, exhaust_c: float
) -> dict[str, int]:
    """Encode all four unit temperatures as word-swapped float register pairs."""
    regs: dict[int, int] = {}
    regs.update(word_swapped_float(REGISTER_EXTRACT_AIR_TEMPERATURE, extract_c))
    regs.update(word_swapped_float(REGISTER_OUTDOOR_AIR_TEMPERATURE, outdoor_c))
    regs.update(word_swapped_float(REGISTER_SUPPLY_AIR_TEMPERATURE, supply_c))
    regs.update(word_swapped_float(REGISTER_EXHAUST_AIR_TEMPERATURE, exhaust_c))
    return {str(addr): val for addr, val in regs.items()}


def _exhaust_only_temp(exhaust_c: float) -> dict[str, int]:
    """Encode the exhaust-air temperature sensor present on sensorless base units."""
    return {
        str(addr): val
        for addr, val in word_swapped_float(REGISTER_EXHAUST_AIR_TEMPERATURE, exhaust_c).items()
    }


def _plain_sensor_sentinels() -> dict[str, int]:
    """Return hardware sentinel values indicating absent humidity, CO2, and VOC sensors."""
    return {
        str(REGISTER_HUMIDITY_EXTRACT_AIR): NO_HUMIDITY_VALUE,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): NO_HUMIDITY_VALUE,
        str(REGISTER_CO2_EXTRACT_AIR): NO_SENSOR_VALUE,
        str(REGISTER_CO2_SUPPLY_AIR): NO_SENSOR_VALUE,
        str(REGISTER_VOC_EXTRACT_AIR): NO_SENSOR_VALUE,
        str(REGISTER_VOC_SUPPLY_AIR): NO_SENSOR_VALUE,
    }


def _freeze_regs(regs: Mapping[str, int]) -> Mapping[str, int]:
    """Return a read-only mapping copy of a register dictionary."""
    return MappingProxyType(dict(regs))


def _freeze_tags(tags: Mapping[int, int]) -> Mapping[int, int]:
    """Return a read-only mapping copy of raw NVM device-setting tag overrides."""
    return MappingProxyType(dict(tags))


def _pt(
    day_of_week: int,
    hour: int,
    minute: int,
    mode: str,
    *,
    supply_airflow: int | None = None,
    extract_airflow: int | None = None,
) -> ScheduleSwitchPoint:
    """Build a compact unslotted weekly schedule switchpoint for fixture definitions."""
    return ScheduleSwitchPoint(
        slot=0,
        day_of_week=day_of_week,
        hour=hour,
        minute=minute,
        mode=mode,
        supply_airflow=supply_airflow,
        extract_airflow=extract_airflow,
    )


# Realistic weekly schedules seeded with Friday/Sunday late-evening points so
# Saturday (DEMO_FIXED_NOW) and Monday always display hatched overnight carry-over.
_LIVING_SCHEDULE_CO2: Final[tuple[ScheduleSwitchPoint, ...]] = (
    _pt(0, 7, 0, "medium"),
    _pt(0, 18, 0, "automatic"),
    _pt(0, 22, 30, "low"),
    _pt(2, 7, 0, "medium"),
    _pt(2, 18, 30, "high"),
    _pt(2, 22, 30, "low"),
    _pt(4, 7, 0, "medium"),
    _pt(4, 22, 30, "low"),
    _pt(5, 8, 30, "medium"),
    _pt(5, 13, 0, "automatic"),
    _pt(5, 23, 0, "low"),
    _pt(6, 9, 0, "medium"),
    _pt(6, 22, 30, "low"),
)
_BEDROOM_SCHEDULE_HUMIDITY: Final[tuple[ScheduleSwitchPoint, ...]] = (
    _pt(0, 7, 30, "medium"),
    _pt(0, 21, 30, "low"),
    _pt(2, 7, 30, "medium"),
    _pt(2, 21, 30, "low"),
    _pt(4, 7, 30, "medium"),
    _pt(4, 22, 0, "low"),
    _pt(5, 9, 0, "medium"),
    _pt(5, 22, 30, "low"),
    _pt(6, 9, 0, "humidity_control"),
    _pt(6, 22, 0, "low"),
)
_BATHROOM_SCHEDULE_HUMIDITY: Final[tuple[ScheduleSwitchPoint, ...]] = (
    _pt(0, 6, 30, "humidity_control"),
    _pt(0, 22, 0, "low"),
    _pt(4, 22, 0, "low"),
    _pt(5, 8, 0, "humidity_control"),
    _pt(5, 22, 30, "low"),
    _pt(6, 22, 0, "low"),
)
_OFFICE_SCHEDULE_HUMIDITY: Final[tuple[ScheduleSwitchPoint, ...]] = (
    _pt(0, 8, 0, "high"),
    _pt(0, 18, 0, "low"),
    _pt(2, 8, 0, "high"),
    _pt(2, 18, 0, "low"),
    _pt(4, 8, 0, "medium"),
    _pt(4, 17, 30, "low"),
    _pt(5, 10, 0, "low"),
)
_PLAIN_SCHEDULE: Final[tuple[ScheduleSwitchPoint, ...]] = (
    _pt(0, 7, 0, "medium"),
    _pt(0, 22, 0, "low"),
    _pt(2, 7, 0, "manual", supply_airflow=40),
    _pt(2, 22, 0, "low"),
    _pt(4, 22, 0, "low"),
    _pt(5, 8, 30, "medium"),
    _pt(5, 18, 0, "unbalanced", supply_airflow=30, extract_airflow=50),
    _pt(5, 22, 30, "low"),
    _pt(6, 22, 0, "low"),
)

# Representative unit NVM tag overrides so multi-unit fixtures display realistic
# keypad/intensive/standby values and cross-room comparison highlights.
_LIVING_TAG_OVERRIDES: Final[Mapping[int, int]] = _freeze_tags(
    {11: 90, 12: 15, 13: 10, 14: 30, 15: 60, 60: 20, 61: 20}
)
_BEDROOM_TAG_OVERRIDES: Final[Mapping[int, int]] = _freeze_tags(
    {11: 70, 12: 20, 13: 10, 14: 20, 15: 50, 76: 0}
)
_BATHROOM_TAG_OVERRIDES: Final[Mapping[int, int]] = _freeze_tags(
    {11: 100, 12: 30, 13: 10, 14: 30, 15: 60}
)
_OFFICE_TAG_OVERRIDES: Final[Mapping[int, int]] = _freeze_tags(
    {11: 90, 12: 15, 13: 10, 14: 30, 15: 60}
)
_HALLWAY_TAG_OVERRIDES: Final[Mapping[int, int]] = _freeze_tags(
    {11: 80, 12: 15, 13: 10, 14: 20, 15: 50}
)
_MINIMAL_TAG_OVERRIDES: Final[Mapping[int, int]] = _freeze_tags(
    {11: 90, 12: 15, 13: 10, 14: 30, 15: 60}
)


@dataclass(frozen=True, slots=True)
class FixtureUnitSpec:
    """Typed specification for one simulated Meltem ventilation unit."""

    key: str
    slave: int
    profile: str
    display_name: str
    area_name: str
    area_icon: str
    registers: Mapping[str, int]
    paired: bool = True
    link_airflow: bool = False
    initial_balanced_airflow: int | None = None
    post_setup_registers: Mapping[str, int] = MappingProxyType({})
    optional_entities: tuple[str, ...] = ()
    tag_overrides: Mapping[int, int] = MappingProxyType({})
    schedule: tuple[ScheduleSwitchPoint, ...] = ()
    room_volume_m3: float | None = None

    def __post_init__(self) -> None:
        if self.profile not in PROFILE_METADATA:
            raise ValueError(f"Unknown profile {self.profile!r} for unit {self.key!r}")
        if not 2 <= self.slave <= 16:
            raise ValueError(f"Slave address must be 2..16, got {self.slave}")

    @property
    def setup_code_token(self) -> str:
        """Return the deterministic mock gateway R-code for this unit's Modbus slave."""
        return f"R{0xA000 + self.slave:06X}"

    @property
    def is_climate_unit(self) -> bool:
        """Return True when this unit exposes indoor/outdoor temperature and humidity."""
        return self.profile in HUMIDITY_PROFILES

    @property
    def has_co2(self) -> bool:
        """Return True when this unit supports CO2 readings and control settings."""
        return self.profile in CO2_PROFILES

    @property
    def has_voc(self) -> bool:
        """Return True when this unit supports VOC readings."""
        return self.profile in VOC_PROFILES

    @property
    def has_external_input_enabled(self) -> bool:
        """Return True when this fixture enables opt-in 230 V external-input entities."""
        return any(key in _EXTERNAL_INPUT_OPTIONAL_ENTITIES for key in self.optional_entities)

    def steady_state_registers(self) -> dict[str, int]:
        """Return the steady-state register map including any post-setup transitions."""
        merged = dict(self.registers)
        merged.update(self.post_setup_registers)
        return merged


@dataclass(frozen=True, slots=True)
class FixturePreset:
    """Complete graded equipment-level screenshot fixture definition."""

    name: str
    description: str
    units: tuple[FixtureUnitSpec, ...]
    gateway_optional_entities: tuple[str, ...] = ()
    primary_unit_slave: int = 2
    living_area_m2: float | None = None
    din_insulation_level: str = "high"

    def __post_init__(self) -> None:
        if not self.units:
            raise ValueError(f"Fixture preset {self.name!r} must define at least one unit")
        slaves = [unit.slave for unit in self.units]
        if len(set(slaves)) != len(slaves):
            raise ValueError(f"Fixture preset {self.name!r} contains duplicate slave addresses")
        if self.primary_unit_slave not in slaves:
            raise ValueError(
                f"Primary unit slave {self.primary_unit_slave} not found in preset {self.name!r}"
            )

    @property
    def unit_profiles(self) -> dict[int, str]:
        """Return ``{slave: profile}`` for constructing ``RtuTcpMockGateway``."""
        return {unit.slave: unit.profile for unit in self.units}

    @property
    def primary_unit(self) -> FixtureUnitSpec:
        """Return the unit targeted by room-detail and single-device captures."""
        for unit in self.units:
            if unit.slave == self.primary_unit_slave:
                return unit
        raise LookupError(f"Primary slave {self.primary_unit_slave} missing in {self.name!r}")

    @property
    def climate_units(self) -> tuple[FixtureUnitSpec, ...]:
        """Return units with indoor/outdoor temperature and humidity sensors."""
        return tuple(unit for unit in self.units if unit.is_climate_unit)

    @property
    def has_multi_rooms(self) -> bool:
        """Return True when the dashboard mounts multi-unit house, climate, and subview tabs."""
        return len(self.units) >= 2

    @property
    def has_house_card(self) -> bool:
        """Return True when the overview tab includes ``meltem-house-control-card``."""
        return self.has_multi_rooms

    @property
    def has_room_subview(self) -> bool:
        """Return True when the dashboard creates dedicated ``room-*`` subviews."""
        return self.has_multi_rooms

    @property
    def has_cross_ventilation(self) -> bool:
        """Return True when the dashboard includes the ``cross-ventilation`` subview."""
        return self.has_multi_rooms

    @property
    def has_climate_view(self) -> bool:
        """Return True when the dashboard includes the separate ``climate`` tab."""
        return self.has_multi_rooms

    @property
    def has_climate_matrix(self) -> bool:
        """Return True when the climate tab mounts ``meltem-climate-matrix-card``."""
        return len(self.climate_units) >= CLIMATE_MATRIX_THRESHOLD


def _default_living_regs() -> dict[str, int]:
    return {
        **_unit_temps(extract_c=21.8, outdoor_c=7.4, supply_c=19.6, exhaust_c=9.8),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 48,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 42,
        str(REGISTER_CO2_EXTRACT_AIR): 685,
        str(REGISTER_SUPPLY_AIR_FLOW): 40,
        str(REGISTER_EXTRACT_AIR_FLOW): 40,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 142,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 43,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 80,
        str(REGISTER_EXTRACT_MODE_STATUS): 80,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 80,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 80,
        str(REGISTER_SCHEDULER_STATE): 1,
        str(REGISTER_HUMIDITY_STARTING_POINT): 60,
        str(REGISTER_HUMIDITY_MIN_LEVEL): 20,
        str(REGISTER_HUMIDITY_MAX_LEVEL): 70,
        str(REGISTER_CO2_STARTING_POINT): 800,
        str(REGISTER_CO2_MIN_LEVEL): 20,
        str(REGISTER_CO2_MAX_LEVEL): 80,
    }


def _default_bedroom_regs() -> dict[str, int]:
    return {
        **_unit_temps(extract_c=19.4, outdoor_c=7.4, supply_c=17.7, exhaust_c=9.5),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 51,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 43,
        str(REGISTER_SUPPLY_AIR_FLOW): 25,
        str(REGISTER_EXTRACT_AIR_FLOW): 25,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 88,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 51,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 50,
        str(REGISTER_EXTRACT_MODE_STATUS): 50,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 50,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 50,
        str(REGISTER_SCHEDULER_STATE): 1,
    }


def _default_bathroom_regs() -> dict[str, int]:
    return {
        **_unit_temps(extract_c=22.6, outdoor_c=7.4, supply_c=19.8, exhaust_c=10.9),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 66,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 44,
        str(REGISTER_SUPPLY_AIR_FLOW): 30,
        str(REGISTER_EXTRACT_AIR_FLOW): 35,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 22,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 56,
        str(REGISTER_MODE_STATUS): MODE_SENSOR_CONTROL,
        str(REGISTER_SUPPLY_MODE_STATUS): MODE_HUMIDITY_CONTROL_VALUE,
        str(REGISTER_EXTRACT_MODE_STATUS): 0,
        str(REGISTER_MODE): MODE_SENSOR_CONTROL,
        str(REGISTER_CURRENT_LEVEL): MODE_HUMIDITY_CONTROL_VALUE,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 0,
    }


def _build_default_preset() -> FixturePreset:
    return FixturePreset(
        name="default",
        description="Standard 3-unit README and documentation demo (ii_fc, ii_f, s_f).",
        living_area_m2=120.0,
        din_insulation_level="high",
        units=(
            FixtureUnitSpec(
                key="living",
                slave=2,
                profile="ii_fc",
                display_name="Living Room",
                area_name="Living Room",
                area_icon="mdi:sofa",
                registers=_freeze_regs(_default_living_regs()),
                link_airflow=True,
                initial_balanced_airflow=40,
                tag_overrides=_LIVING_TAG_OVERRIDES,
                schedule=_LIVING_SCHEDULE_CO2,
                room_volume_m3=75.0,
            ),
            FixtureUnitSpec(
                key="bedroom",
                slave=3,
                profile="ii_f",
                display_name="Bedroom",
                area_name="Bedroom",
                area_icon="mdi:bed-king",
                registers=_freeze_regs(_default_bedroom_regs()),
                tag_overrides=_BEDROOM_TAG_OVERRIDES,
                schedule=_BEDROOM_SCHEDULE_HUMIDITY,
                room_volume_m3=48.0,
            ),
            FixtureUnitSpec(
                key="bathroom",
                slave=4,
                profile="s_f",
                display_name="Bathroom",
                area_name="Bathroom",
                area_icon="mdi:shower",
                registers=_freeze_regs(_default_bathroom_regs()),
                tag_overrides=_BATHROOM_TAG_OVERRIDES,
                schedule=_BATHROOM_SCHEDULE_HUMIDITY,
                room_volume_m3=22.0,
            ),
        ),
    )


def _build_minimal_preset() -> FixturePreset:
    # M-WRG-S max airflow is 97 m³/h; raw target 72 rounds back to 35 m³/h.
    minimal_regs: dict[str, int] = {
        **_exhaust_only_temp(11.2),
        **_plain_sensor_sentinels(),
        str(REGISTER_SUPPLY_AIR_FLOW): 35,
        str(REGISTER_EXTRACT_AIR_FLOW): 35,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 118,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 46,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 72,
        str(REGISTER_EXTRACT_MODE_STATUS): 72,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 72,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 72,
        str(REGISTER_SCHEDULER_STATE): 1,
    }
    return FixturePreset(
        name="minimal",
        description="Single-unit base M-WRG-S installation without humidity, CO2, or VOC sensors.",
        units=(
            FixtureUnitSpec(
                key="living",
                slave=2,
                profile="s_plain",
                display_name="Living Room",
                area_name="Living Room",
                area_icon="mdi:sofa",
                registers=_freeze_regs(minimal_regs),
                link_airflow=True,
                tag_overrides=_MINIMAL_TAG_OVERRIDES,
                schedule=_PLAIN_SCHEDULE,
            ),
        ),
    )


def _build_full_preset() -> FixturePreset:
    living_regs: dict[str, int] = {
        **_default_living_regs(),
        str(REGISTER_CO2_SUPPLY_AIR): 430,
        str(REGISTER_VOC_SUPPLY_AIR): 315,
        str(REGISTER_VOC_EXTRACT_AIR): 345,
        str(REGISTER_EXTERNAL_INPUT_LEVEL): 60,
        str(REGISTER_EXTERNAL_INPUT_ON_DELAY): 1,
        str(REGISTER_EXTERNAL_INPUT_RUN_ON): 15,
    }
    bedroom_regs: dict[str, int] = {
        **_default_bedroom_regs(),
        str(REGISTER_CO2_EXTRACT_AIR): 740,
        str(REGISTER_HUMIDITY_STARTING_POINT): 58,
        str(REGISTER_HUMIDITY_MIN_LEVEL): 20,
        str(REGISTER_HUMIDITY_MAX_LEVEL): 60,
        str(REGISTER_CO2_STARTING_POINT): 750,
        str(REGISTER_CO2_MIN_LEVEL): 20,
        str(REGISTER_CO2_MAX_LEVEL): 70,
    }
    office_regs: dict[str, int] = {
        **_unit_temps(extract_c=21.1, outdoor_c=7.4, supply_c=19.0, exhaust_c=10.1),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 45,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 41,
        str(REGISTER_SUPPLY_AIR_FLOW): 35,
        str(REGISTER_EXTRACT_AIR_FLOW): 35,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 164,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 47,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 70,
        str(REGISTER_EXTRACT_MODE_STATUS): 70,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 70,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 70,
        str(REGISTER_HUMIDITY_STARTING_POINT): 55,
        str(REGISTER_HUMIDITY_MIN_LEVEL): 20,
        str(REGISTER_HUMIDITY_MAX_LEVEL): 70,
    }
    hallway_regs: dict[str, int] = {
        **_exhaust_only_temp(10.4),
        **_plain_sensor_sentinels(),
        str(REGISTER_SUPPLY_AIR_FLOW): 20,
        str(REGISTER_EXTRACT_AIR_FLOW): 20,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 195,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 58,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 40,
        str(REGISTER_EXTRACT_MODE_STATUS): 40,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 40,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 40,
    }
    return FixturePreset(
        name="full",
        description=(
            "5-unit multi-climate installation (ii_fc_voc, ii_fc, ii_f, s_f, ii_plain) "
            "with climate matrix, unit selector dropdown, thermal power/energy, and 230 V input."
        ),
        gateway_optional_entities=_GATEWAY_THERMAL_OPTIONAL_ENTITIES,
        units=(
            FixtureUnitSpec(
                key="living",
                slave=2,
                profile="ii_fc_voc",
                display_name="Living Room",
                area_name="Living Room",
                area_icon="mdi:sofa",
                registers=_freeze_regs(living_regs),
                link_airflow=True,
                initial_balanced_airflow=40,
                optional_entities=(
                    *_THERMAL_OPTIONAL_ENTITIES,
                    *_VOC_EXTRA_OPTIONAL_ENTITIES,
                    *_EXTERNAL_INPUT_OPTIONAL_ENTITIES,
                ),
                tag_overrides=_LIVING_TAG_OVERRIDES,
                schedule=_LIVING_SCHEDULE_CO2,
            ),
            FixtureUnitSpec(
                key="bedroom",
                slave=3,
                profile="ii_fc",
                display_name="Bedroom",
                area_name="Bedroom",
                area_icon="mdi:bed-king",
                registers=_freeze_regs(bedroom_regs),
                optional_entities=_THERMAL_OPTIONAL_ENTITIES,
                tag_overrides=_BEDROOM_TAG_OVERRIDES,
                schedule=_BEDROOM_SCHEDULE_HUMIDITY,
            ),
            FixtureUnitSpec(
                key="office",
                slave=4,
                profile="ii_f",
                display_name="Office",
                area_name="Office",
                area_icon="mdi:desk",
                registers=_freeze_regs(office_regs),
                optional_entities=_THERMAL_OPTIONAL_ENTITIES,
                tag_overrides=_OFFICE_TAG_OVERRIDES,
                schedule=_OFFICE_SCHEDULE_HUMIDITY,
            ),
            FixtureUnitSpec(
                key="bathroom",
                slave=5,
                profile="s_f",
                display_name="Bathroom",
                area_name="Bathroom",
                area_icon="mdi:shower",
                registers=_freeze_regs(_default_bathroom_regs()),
                optional_entities=_THERMAL_OPTIONAL_ENTITIES,
                tag_overrides=_BATHROOM_TAG_OVERRIDES,
                schedule=_BATHROOM_SCHEDULE_HUMIDITY,
            ),
            FixtureUnitSpec(
                key="hallway",
                slave=6,
                profile="ii_plain",
                display_name="Hallway",
                area_name="Hallway",
                area_icon="mdi:door",
                registers=_freeze_regs(hallway_regs),
                tag_overrides=_HALLWAY_TAG_OVERRIDES,
                schedule=_PLAIN_SCHEDULE,
            ),
        ),
    )


def _build_states_preset() -> FixturePreset:
    # Living boots in manual 70 m³/h (raw 140) with measured 52 m³/h so HA captures the
    # base target before the intensive override hides 41100..41102, letting the UI display
    # both active intensive mode and target-vs-measured airflow divergence simultaneously.
    living_base_regs: dict[str, int] = {
        **_unit_temps(extract_c=21.6, outdoor_c=1.2, supply_c=18.4, exhaust_c=4.8),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 46,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 39,
        str(REGISTER_CO2_EXTRACT_AIR): 1120,
        str(REGISTER_SUPPLY_AIR_FLOW): 52,
        str(REGISTER_EXTRACT_AIR_FLOW): 52,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 112,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 44,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 140,
        str(REGISTER_EXTRACT_MODE_STATUS): 140,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 140,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 140,
        str(REGISTER_HUMIDITY_STARTING_POINT): 60,
        str(REGISTER_HUMIDITY_MIN_LEVEL): 20,
        str(REGISTER_HUMIDITY_MAX_LEVEL): 70,
        str(REGISTER_CO2_STARTING_POINT): 800,
        str(REGISTER_CO2_MIN_LEVEL): 20,
        str(REGISTER_CO2_MAX_LEVEL): 80,
    }
    living_intensive_regs: dict[str, int] = {
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): PRESET_MODE_CODE_INTENSIVE,
        str(REGISTER_EXTRACT_MODE_STATUS): PRESET_MODE_CODE_INTENSIVE,
        str(REGISTER_PRESET_MODE): MODE_MANUAL,
        str(REGISTER_PRESET_VALUE): PRESET_MODE_CODE_INTENSIVE,
    }
    bedroom_regs: dict[str, int] = {
        **_unit_temps(extract_c=19.2, outdoor_c=1.2, supply_c=15.8, exhaust_c=3.9),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 52,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 40,
        str(REGISTER_FROST_PROTECTION_ACTIVE): 1,
        str(REGISTER_FILTER_CHANGE_DUE): 1,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 0,
        str(REGISTER_SUPPLY_AIR_FLOW): 38,
        str(REGISTER_EXTRACT_AIR_FLOW): 25,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 52,
        str(REGISTER_MODE_STATUS): MODE_UNBALANCED,
        str(REGISTER_SUPPLY_MODE_STATUS): 100,
        str(REGISTER_EXTRACT_MODE_STATUS): 50,
        str(REGISTER_MODE): MODE_UNBALANCED,
        str(REGISTER_CURRENT_LEVEL): 100,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 50,
    }
    bathroom_regs: dict[str, int] = {
        **_unit_temps(extract_c=22.4, outdoor_c=1.2, supply_c=18.9, exhaust_c=6.2),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 68,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 41,
        str(REGISTER_FILTER_CHANGE_DUE): 1,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 0,
        str(REGISTER_SUPPLY_AIR_FLOW): 30,
        str(REGISTER_EXTRACT_AIR_FLOW): 35,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 58,
        str(REGISTER_MODE_STATUS): MODE_SENSOR_CONTROL,
        str(REGISTER_SUPPLY_MODE_STATUS): MODE_HUMIDITY_CONTROL_VALUE,
        str(REGISTER_EXTRACT_MODE_STATUS): 0,
        str(REGISTER_MODE): MODE_SENSOR_CONTROL,
        str(REGISTER_CURRENT_LEVEL): MODE_HUMIDITY_CONTROL_VALUE,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 0,
    }
    return FixturePreset(
        name="states",
        description=(
            "3-unit operational stress fixture exercising intensive + target/measured mismatch, "
            "frost protection + split airflow, filter change due, and an unpaired/offline unit."
        ),
        units=(
            FixtureUnitSpec(
                key="living",
                slave=2,
                profile="ii_fc",
                display_name="Living Room",
                area_name="Living Room",
                area_icon="mdi:sofa",
                registers=_freeze_regs(living_base_regs),
                post_setup_registers=_freeze_regs(living_intensive_regs),
                link_airflow=True,
                tag_overrides=_LIVING_TAG_OVERRIDES,
                schedule=_LIVING_SCHEDULE_CO2,
            ),
            FixtureUnitSpec(
                key="bedroom",
                slave=3,
                profile="ii_f",
                display_name="Bedroom",
                area_name="Bedroom",
                area_icon="mdi:bed-king",
                registers=_freeze_regs(bedroom_regs),
                tag_overrides=_BEDROOM_TAG_OVERRIDES,
                schedule=_BEDROOM_SCHEDULE_HUMIDITY,
            ),
            FixtureUnitSpec(
                key="bathroom",
                slave=4,
                profile="s_f",
                display_name="Bathroom",
                area_name="Bathroom",
                area_icon="mdi:shower",
                registers=_freeze_regs(bathroom_regs),
                paired=False,
                tag_overrides=_BATHROOM_TAG_OVERRIDES,
                schedule=_BATHROOM_SCHEDULE_HUMIDITY,
            ),
        ),
    )


FIXTURE_PRESETS: Final[Mapping[str, FixturePreset]] = MappingProxyType(
    {
        preset.name: preset
        for preset in (
            _build_default_preset(),
            _build_minimal_preset(),
            _build_full_preset(),
            _build_states_preset(),
        )
    }
)
FIXTURE_PRESET_NAMES: Final[tuple[str, ...]] = tuple(FIXTURE_PRESETS)


def get_fixture_preset(preset_name: str) -> FixturePreset:
    """Look up a named screenshot fixture preset or raise ``ValueError``."""
    preset = FIXTURE_PRESETS.get(preset_name)
    if preset is None:
        raise ValueError(
            f"Unknown fixture preset {preset_name!r}. "
            f"Valid presets: {', '.join(FIXTURE_PRESET_NAMES)}"
        )
    return preset


class FixtureUnitMapEntry(TypedDict):
    """Serialized unit entry inside a mock gateway register map."""

    profile: str
    paired: bool
    registers: dict[str, int]


class FixtureRegisterMap(TypedDict):
    """Serialized mock gateway register map JSON structure."""

    format: int
    units: dict[str, FixtureUnitMapEntry]


def build_fixture_register_map(
    preset_name: str = "default",
    *,
    initial_setup: bool = False,
) -> FixtureRegisterMap:
    """Build a valid ``mock_gateway`` register-map JSON dict for ``preset_name``.

    With ``initial_setup=False`` (the default), returns the steady-state register
    map including unpaired flags and operational stress overrides. With
    ``initial_setup=True``, keeps every unit temporarily paired at its base
    registers so Home Assistant discovers and initializes all units before
    post-setup state transitions are applied.
    """
    preset = get_fixture_preset(preset_name)
    units_payload: dict[str, FixtureUnitMapEntry] = {}
    for unit in preset.units:
        registers = dict(unit.registers) if initial_setup else unit.steady_state_registers()
        units_payload[str(unit.slave)] = {
            "profile": unit.profile,
            "paired": True if initial_setup else unit.paired,
            "registers": registers,
        }
    return {
        "format": REGISTER_MAP_FORMAT,
        "units": units_payload,
    }


def apply_fixture_device_config(
    gateway: RtuTcpMockGateway,
    preset: FixturePreset,
) -> None:
    """Seed preset NVM tag overrides and weekly schedule switchpoints on ``gateway``."""
    for unit in preset.units:
        for tag_id, raw_value in unit.tag_overrides.items():
            gateway.model.set_tag(unit.slave, tag_id, raw_value)
        if unit.schedule:
            gateway.model.set_schedule(unit.slave, unit.schedule)


def _build_demo_register_map() -> FixtureRegisterMap:
    """Build the default multi-room register map for Living Room, Bedroom, and Bathroom."""
    return build_fixture_register_map("default")
