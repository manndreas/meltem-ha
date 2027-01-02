"""Constants for the Meltem integration.

This file keeps the fixed facts in one place: config-entry keys, link and
scheduler timing, unit profiles, operating modes with their raw codes, Modbus
register addresses, and which entities exist on which platform.
"""

from __future__ import annotations

from collections.abc import Mapping
from dataclasses import dataclass
from enum import StrEnum
from types import MappingProxyType
from typing import Final, Literal

DOMAIN: Final = "meltem_ventilation"
INTEGRATION_NAME: Final = "Meltem Modbus"
GATEWAY_NAME: Final = "Meltem Gateway M-WRG-GW"

type EntityDomain = Literal[
    "sensor",
    "binary_sensor",
    "button",
    "fan",
    "number",
    "select",
    "switch",
]

PLATFORM_DOMAINS: Final[tuple[EntityDomain, ...]] = (
    "sensor",
    "binary_sensor",
    "button",
    "fan",
    "number",
    "select",
    "switch",
)


class ConnectionType(StrEnum):
    """Gateway Modbus transport framing type."""

    SERIAL = "serial"
    RTU_OVER_TCP = "rtu_over_tcp"
    MODBUS_TCP = "modbus_tcp"


class OperationMode(StrEnum):
    """Unit operating mode."""

    INACTIVE = "inactive"
    OFF = "off"
    MANUAL = "manual"
    UNBALANCED = "unbalanced"
    HUMIDITY_CONTROL = "humidity_control"
    CO2_CONTROL = "co2_control"
    AUTOMATIC = "automatic"
    INTERVAL = "interval"
    TEMPERATURE_PROGRAM = "temperature_program"
    NIGHT_VENTILATION = "night_ventilation"


class PresetMode(StrEnum):
    """Unit preset / quick mode."""

    INACTIVE = "inactive"
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    INTENSIVE = "intensive"
    EXTRACT_ONLY = "extract_only"
    SUPPLY_ONLY = "supply_only"


class Direction(StrEnum):
    """Airflow direction for one fan entity."""

    SUPPLY = "supply"
    EXTRACT = "extract"


class LevelSource(StrEnum):
    """Where the airflow shown by a fan entity comes from."""

    PENDING = "pending"
    TARGET = "target"
    MEASURED = "measured"


class LevelWriteFallback(StrEnum):
    """How a fan write filled in what the unit did not report."""

    BALANCED = "both_directions_balanced_manual"
    UNKNOWN_MODE = "unknown_mode_overridden"


class WriteStatus(StrEnum):
    """Outcome of one write as judged by the readbacks after it."""

    PENDING = "pending"
    CONFIRMED = "confirmed"
    MISMATCH = "mismatch"
    UNCONFIRMED = "unconfirmed"
    UNVERIFIABLE = "unverifiable"
    FAILED = "failed"
    SUPERSEDED = "superseded"


CONF_MAX_REQUESTS_PER_SECOND: Final = "max_requests_per_second"
CONF_SHOW_SIDEBAR_DASHBOARD: Final = "show_sidebar_dashboard"
CONF_ROOM_SORT_MODE: Final = "room_sort_mode"
CONF_ROOM_ORDER: Final = "room_order"
CONF_PORT: Final = "port"
CONF_CONNECTION_TYPE: Final = "connection_type"
CONF_HOST: Final = "host"
CONF_NETWORK_PORT: Final = "network_port"
CONF_MODBUS_TCP_PORT: Final = "modbus_tcp_port"
CONNECTION_SERIAL: Final = ConnectionType.SERIAL
CONNECTION_RTU_OVER_TCP: Final = ConnectionType.RTU_OVER_TCP
CONNECTION_MODBUS_TCP: Final = ConnectionType.MODBUS_TCP
# Only in config entries before version 2, which stored the units in their data.
CONF_ROOMS: Final = "rooms"

# Every unit is a config subentry of this type.
SUBENTRY_TYPE_UNIT: Final = "unit"
# Keys of a unit subentry's data; its title is the unit's initial name.
CONF_UNIT_KEY: Final = "key"
CONF_SLAVE: Final = "slave"
CONF_PROFILE: Final = "profile"
CONF_NAME_IS_DEVICE_NAME: Final = "name_is_device_name"

DEFAULT_PORT: Final = "/dev/ttyACM0"
DEFAULT_NETWORK_PORT: Final = 5020
DEFAULT_MODBUS_TCP_PORT: Final = 502
DEFAULT_GATEWAY_DEVICE_ID: Final = 1
DEFAULT_SCAN_SLAVE_START: Final = 2
DEFAULT_SCAN_SLAVE_END: Final = 16
MIN_UNIT_SLAVE: Final = DEFAULT_SCAN_SLAVE_START
MAX_UNIT_SLAVE: Final = DEFAULT_SCAN_SLAVE_END
MAX_GATEWAY_UNITS: Final = MAX_UNIT_SLAVE - MIN_UNIT_SLAVE + 1
DEFAULT_MAX_REQUESTS_PER_SECOND: Final = 4.0
DEFAULT_SHOW_SIDEBAR_DASHBOARD: Final = True
type RoomSortMode = Literal["floor_and_name", "name", "slave", "custom"]
ROOM_SORT_MODES: Final[tuple[RoomSortMode, ...]] = (
    "floor_and_name",
    "name",
    "slave",
    "custom",
)
DEFAULT_ROOM_SORT_MODE: Final[RoomSortMode] = "floor_and_name"
MIN_MAX_REQUESTS_PER_SECOND: Final = 0.5
MAX_MAX_REQUESTS_PER_SECOND: Final = 10.0

# ---------------------------------------------------------------------------
#  Serial link, polling, and write timing
# ---------------------------------------------------------------------------

FIXED_BAUDRATE: Final = 19200
FIXED_BYTESIZE: Final = 8
FIXED_PARITY: Final = "E"
FIXED_STOPBITS: Final = 1
FIXED_TIMEOUT: Final = 0.8
NETWORK_TIMEOUT: Final = 5.0
REQUEST_GAP_SECONDS: Final = 0.1
# A silent unit behind the gateway also times out, so only a run of timeouts
# while no unit answered for a while points at a wedged serial link.
TRANSPORT_DISCONNECT_AFTER_TIMEOUTS: Final = 3
TRANSPORT_LINK_QUIET_SECONDS: Final = 10.0
# Give a disconnected USB serial endpoint time to re-enumerate before retrying.
TRANSPORT_RETRY_DELAY_SECONDS: Final = 5.0
TRANSPORT_READ_RECOVERY_SECONDS: Final = 5.0
GATEWAY_SILENT_AFTER_SECONDS: Final = 30.0
EMPTY_GATEWAY_LIVENESS_SECONDS: Final = 20.0
GATEWAY_CLOCK_REFRESH_SECONDS: Final = 3600.0
GATEWAY_CLOCK_RETRY_SECONDS: Final = 60.0
GATEWAY_DIAGNOSTIC_REFRESH_SECONDS: Final = 60.0
GATEWAY_DIAGNOSTIC_STALE_SECONDS: Final = 180.0
EXTERNAL_INPUT_REFRESH_SECONDS: Final = 3600.0
EXTERNAL_INPUT_STALE_SECONDS: Final = 3 * EXTERNAL_INPUT_REFRESH_SECONDS
# First retry of a failed optional read; it doubles up to the read's refresh interval.
OPTIONAL_READ_RETRY_SECONDS: Final = 60.0

FLOW_REFRESH_SECONDS: Final = 10
STATUS_REFRESH_SECONDS: Final = 60
TEMPERATURE_REFRESH_SECONDS: Final = 60
OPERATING_HOURS_REFRESH_SECONDS: Final = 3600
CONTROL_SETTINGS_REFRESH_SECONDS: Final = 3600
FILTER_REFRESH_SECONDS: Final = 3600
AIRFLOW_STALE_AFTER_SECONDS: Final = 30
# Per-unit Modbus request budgets used to scale staleness, warmup, and fairness
# bounds smoothly for large multi-unit gateways (up to 15 units) at lower rates
# while keeping small-gateway defaults equal to the single-unit floor constants.
FLOW_CYCLE_REQUESTS_PER_UNIT: Final = 3.0
MEDIUM_CYCLE_REQUESTS_PER_UNIT: Final = 8.0
STARTUP_WARMUP_REQUESTS_PER_UNIT: Final = 20.0
# Healthy units reset 40100 roughly every 30 s under active polling (up to
# ~408 s observed when completely unpolled); exceeding 10 min flags Data health
# 20 min before the 30 min 40101 offline cutoff.
RF_LAST_SEEN_STALE_SECONDS: Final = 600
READ_FAILURE_THRESHOLD: Final = 3

# The status map already shows a committed mode write at the first read (HW-2),
# so this is a margin; the regular polls confirm a write the readback misses.
WRITE_SETTLE_SECONDS: Final = 0.5
# Grace window during which an unchanged pre-write gateway cache read keeps a
# mode write pending (instead of flashing a transient mismatch while 868 MHz RF
# settles after startup or a radio retry) and schedules a follow-up poll.
WRITE_MISMATCH_GRACE_SECONDS: Final = 4.0
WRITE_RETRY_READBACK_DELAY_SECONDS: Final = 2.0
# Not measured: no -F or -FC unit was available for HW-2.
CONTROL_SETTING_SETTLE_SECONDS: Final = 1.5
WRITE_CONFIRMATION_TIMEOUT_SECONDS: Final = 30.0
# Older write outcomes stay visible as attributes but no longer flag data health.
WRITE_HEALTH_RETENTION_SECONDS: Final = 600.0
TARGET_OPTIMISTIC_SECONDS: Final = 15.0

# ---------------------------------------------------------------------------
#  Unit profiles
# ---------------------------------------------------------------------------

type ProfileCapability = Literal["humidity", "co2", "voc"]


@dataclass(frozen=True, slots=True)
class ProductMetadata:
    """App catalog information, not a complete physical unit profile."""

    series: str
    model_id: str


PRODUCT_ID_GATEWAY_BRDG: Final = 0x0001C848
PRODUCT_ID_M_WRG: Final = 116819
PRODUCT_ID_M_WRG_S: Final = PRODUCT_ID_M_WRG
PRODUCT_ID_M_WRG_II: Final = 116852
PRODUCT_METADATA: Final[Mapping[int, ProductMetadata]] = MappingProxyType(
    {
        PRODUCT_ID_M_WRG: ProductMetadata("M-WRG", "VMD-22RES22"),
        PRODUCT_ID_M_WRG_II: ProductMetadata("M-WRG-II", "VMD-22RPS44"),
    }
)


def product_metadata(product_id: int | None) -> ProductMetadata | None:
    """Look up an app catalog entry without guessing unknown product IDs."""

    return PRODUCT_METADATA.get(product_id) if product_id is not None else None


@dataclass(frozen=True, slots=True)
class ProfileMetadata:
    """User-facing and protocol-relevant facts about one supported unit family."""

    label: str
    max_airflow: int
    capabilities: frozenset[ProfileCapability]


PROFILE_METADATA: Final[Mapping[str, ProfileMetadata]] = MappingProxyType(
    {
        "s_plain": ProfileMetadata("M-WRG-S", 97, frozenset()),
        "s_f": ProfileMetadata("M-WRG-S (-F)", 97, frozenset({"humidity"})),
        "s_fc": ProfileMetadata("M-WRG-S (-FC)", 97, frozenset({"humidity", "co2"})),
        "ii_plain": ProfileMetadata("M-WRG-II", 100, frozenset()),
        "ii_f": ProfileMetadata("M-WRG-II (-F)", 100, frozenset({"humidity"})),
        "ii_fc": ProfileMetadata("M-WRG-II (-FC)", 100, frozenset({"humidity", "co2"})),
        "ii_fc_voc": ProfileMetadata(
            "M-WRG-II (O/VOC-AUL)", 100, frozenset({"humidity", "co2", "voc"})
        ),
    }
)


def _profiles_with(capability: ProfileCapability) -> frozenset[str]:
    return frozenset(
        key for key, metadata in PROFILE_METADATA.items() if capability in metadata.capabilities
    )


MODEL_PROFILE_LABELS: Final[Mapping[str, str]] = MappingProxyType(
    {key: metadata.label for key, metadata in PROFILE_METADATA.items()}
)
MODEL_PROFILES: Final[tuple[str, ...]] = tuple(MODEL_PROFILE_LABELS)
ALL_PROFILES: Final[frozenset[str]] = frozenset(MODEL_PROFILES)
II_PROFILES: Final[frozenset[str]] = frozenset(
    key for key in MODEL_PROFILES if key.startswith("ii_")
)
S_PROFILES: Final[frozenset[str]] = frozenset(key for key in MODEL_PROFILES if key.startswith("s_"))
HUMIDITY_PROFILES: Final[frozenset[str]] = _profiles_with("humidity")
CO2_PROFILES: Final[frozenset[str]] = _profiles_with("co2")
VOC_PROFILES: Final[frozenset[str]] = _profiles_with("voc")
# Units that can run a sensor-driven control mode at all.
SENSOR_CONTROL_PROFILES: Final[frozenset[str]] = HUMIDITY_PROFILES | CO2_PROFILES
PLAIN_PROFILES: Final[frozenset[str]] = ALL_PROFILES - SENSOR_CONTROL_PROFILES


def profile_label(profile: str) -> str:
    """Return the user-facing label for one supported profile."""

    return MODEL_PROFILE_LABELS.get(profile, "M-WRG")


def profile_max_airflow(profile: str) -> int:
    """Return the max airflow in m³/h for one supported profile."""

    metadata = PROFILE_METADATA.get(profile)
    return metadata.max_airflow if metadata is not None else 100


# ---------------------------------------------------------------------------
#  Operating and preset modes
# ---------------------------------------------------------------------------

PRESET_MODE_INTENSIVE: Final = PresetMode.INTENSIVE
PRESET_MODE_INACTIVE: Final = PresetMode.INACTIVE
# Still decoded from the device, but no longer selectable: the separate supply
# and extract fans express these states directly.
PRESET_MODE_EXTRACT_ONLY: Final = PresetMode.EXTRACT_ONLY
PRESET_MODE_SUPPLY_ONLY: Final = PresetMode.SUPPLY_ONLY
PRESET_MODE_OPTIONS: Final[tuple[PresetMode, ...]] = (
    PresetMode.INACTIVE,
    PresetMode.LOW,
    PresetMode.MEDIUM,
    PresetMode.HIGH,
)

PRESET_MODE_CODE_NIGHT: Final = 226
PRESET_MODE_CODE_LOW: Final = 228
PRESET_MODE_CODE_MEDIUM: Final = 229
PRESET_MODE_CODE_HIGH: Final = 230
PRESET_MODE_CODE_INTERVAL: Final = 231
PRESET_MODE_CODE_INTENSIVE: Final = 227
PRESET_MODE_TO_RAW_CODE: Final[Mapping[str, int]] = MappingProxyType(
    {
        PresetMode.LOW: PRESET_MODE_CODE_LOW,
        PresetMode.MEDIUM: PRESET_MODE_CODE_MEDIUM,
        PresetMode.HIGH: PRESET_MODE_CODE_HIGH,
        PRESET_MODE_INTENSIVE: PRESET_MODE_CODE_INTENSIVE,
    }
)
RAW_CODE_TO_PRESET_MODE: Final[Mapping[int, str]] = MappingProxyType(
    {code: preset_mode for preset_mode, code in PRESET_MODE_TO_RAW_CODE.items()}
)
APP_UNBALANCED_PRESET_BASE: Final = 200

OPERATION_MODE_INACTIVE: Final = OperationMode.INACTIVE
OPERATION_MODE_OFF: Final = OperationMode.OFF
OPERATION_MODE_MANUAL: Final = OperationMode.MANUAL
OPERATION_MODE_UNBALANCED: Final = OperationMode.UNBALANCED
OPERATION_MODE_HUMIDITY_CONTROL: Final = OperationMode.HUMIDITY_CONTROL
OPERATION_MODE_CO2_CONTROL: Final = OperationMode.CO2_CONTROL
OPERATION_MODE_AUTOMATIC: Final = OperationMode.AUTOMATIC
# App-managed programs decoded from 41100/41101 and activated via 41120/41121.
OPERATION_MODE_INTERVAL: Final = OperationMode.INTERVAL
OPERATION_MODE_TEMPERATURE_PROGRAM: Final = OperationMode.TEMPERATURE_PROGRAM
OPERATION_MODE_NIGHT_VENTILATION: Final = OperationMode.NIGHT_VENTILATION
# Modes in which the user sets the airflow directly.
DIRECT_OPERATION_MODES: Final[tuple[OperationMode, ...]] = (
    OPERATION_MODE_OFF,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_UNBALANCED,
)

MODE_OFF: Final = 1
MODE_SENSOR_CONTROL: Final = 2
MODE_MANUAL: Final = 3
MODE_UNBALANCED: Final = 4
MODE_HUMIDITY_CONTROL_VALUE: Final = 112
MODE_CO2_CONTROL_VALUE: Final = 144
MODE_AUTOMATIC_VALUE: Final = 16
MODE_TEMPERATURE_PROGRAM_VALUE: Final = 224

# Register pairs (41120, 41121) for the app-managed programs.
APP_PROGRAM_TO_MODE_REGISTERS: Final[Mapping[str, tuple[int, int]]] = MappingProxyType(
    {
        OPERATION_MODE_INTERVAL: (MODE_MANUAL, PRESET_MODE_CODE_INTERVAL),
        OPERATION_MODE_TEMPERATURE_PROGRAM: (MODE_SENSOR_CONTROL, MODE_TEMPERATURE_PROGRAM_VALUE),
        OPERATION_MODE_NIGHT_VENTILATION: (MODE_MANUAL, PRESET_MODE_CODE_NIGHT),
    }
)
APP_PROGRAM_OPERATION_MODES: Final[tuple[str, ...]] = tuple(APP_PROGRAM_TO_MODE_REGISTERS)
# Scheduler state values in 41106 that indicate an enabled weekly time program.
SCHEDULER_ACTIVE_STATES: Final[frozenset[int]] = frozenset({1, 2, 4})

# Write-confirmation key prefixes and keys for persistent settings and time program.
DEVICE_SETTING_WRITE_PREFIX: Final = "device_setting:"
WRITE_KEY_TIME_PROGRAM: Final = "time_program"

# Sensor-control selectors written to REGISTER_CURRENT_LEVEL.
SENSOR_MODE_TO_RAW_VALUE: Final[Mapping[str, int]] = MappingProxyType(
    {
        OPERATION_MODE_HUMIDITY_CONTROL: MODE_HUMIDITY_CONTROL_VALUE,
        OPERATION_MODE_CO2_CONTROL: MODE_CO2_CONTROL_VALUE,
        OPERATION_MODE_AUTOMATIC: MODE_AUTOMATIC_VALUE,
    }
)
RAW_VALUE_TO_SENSOR_MODE: Final[Mapping[int, str]] = MappingProxyType(
    {value: mode for mode, value in SENSOR_MODE_TO_RAW_VALUE.items()}
)
SENSOR_OPERATION_MODES: Final[tuple[str, ...]] = tuple(SENSOR_MODE_TO_RAW_VALUE)

# Read-side sensor subcodes in 41101. This table includes the community decode
# and the additional automatic/CO2 values listed by the Meltem app.
MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE: Final[Mapping[int, int]] = MappingProxyType(
    {
        48: MODE_AUTOMATIC_VALUE,
        80: MODE_AUTOMATIC_VALUE,
        MODE_HUMIDITY_CONTROL_VALUE: MODE_HUMIDITY_CONTROL_VALUE,
        MODE_CO2_CONTROL_VALUE: MODE_CO2_CONTROL_VALUE,
        176: MODE_CO2_CONTROL_VALUE,
        208: MODE_CO2_CONTROL_VALUE,
    }
)

DIRECTION_SUPPLY: Final = Direction.SUPPLY
DIRECTION_EXTRACT: Final = Direction.EXTRACT

# Where the airflow shown by a fan entity comes from.
LEVEL_SOURCE_PENDING: Final = LevelSource.PENDING
LEVEL_SOURCE_TARGET: Final = LevelSource.TARGET
LEVEL_SOURCE_MEASURED: Final = LevelSource.MEASURED

# How a fan write filled in what the unit did not report.
LEVEL_WRITE_FALLBACK_BALANCED: Final = LevelWriteFallback.BALANCED
LEVEL_WRITE_FALLBACK_UNKNOWN_MODE: Final = LevelWriteFallback.UNKNOWN_MODE

# ---------------------------------------------------------------------------
#  Modbus registers
# ---------------------------------------------------------------------------

REGISTER_APP_SETUP_CODE: Final = 40000
REGISTER_PRODUCT_ID: Final = 40002
REGISTER_SOFTWARE_VERSION: Final = 40004
REGISTER_UNIT_SOFTWARE_BUILD_DATE: Final = 40009
REGISTER_UNIT_RECEIVED_PRODUCT_ID: Final = 40021
REGISTER_RF_LAST_SEEN_AGE: Final = 40100
REGISTER_RF_COMM_STATUS: Final = 40101
REGISTER_DEVICE_FAULT: Final = 40103
REGISTER_VALUE_ERROR_STATUS: Final = 40104
REGISTER_RF_SIGNAL_STRENGTH: Final = 40109

BRIDGE_RF_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_RF_LAST_SEEN_AGE,
        REGISTER_RF_COMM_STATUS,
        REGISTER_DEVICE_FAULT,
        REGISTER_VALUE_ERROR_STATUS,
        REGISTER_RF_SIGNAL_STRENGTH,
    }
)

# On the tested M-WRG-GW gateway, 41000 and 41004 are effectively swapped
# compared to the unit manual. We map the logical sensor names to the values
# actually observed on the gateway.
REGISTER_EXTRACT_AIR_TEMPERATURE: Final = 41000
REGISTER_OUTDOOR_AIR_TEMPERATURE: Final = 41002
REGISTER_EXHAUST_AIR_TEMPERATURE: Final = 41004
REGISTER_HUMIDITY_EXTRACT_AIR: Final = 41006
REGISTER_CO2_EXTRACT_AIR: Final = 41007
REGISTER_VOC_EXTRACT_AIR: Final = 41008
REGISTER_SUPPLY_AIR_TEMPERATURE: Final = 41009
REGISTER_HUMIDITY_SUPPLY_AIR: Final = 41011
REGISTER_CO2_SUPPLY_AIR: Final = 41012
REGISTER_VOC_SUPPLY_AIR: Final = 41013
REGISTER_ERROR_STATUS: Final = 41016
REGISTER_FILTER_CHANGE_DUE: Final = 41017
REGISTER_FROST_PROTECTION_ACTIVE: Final = 41018
REGISTER_EXTRACT_AIR_FLOW: Final = 41020
REGISTER_SUPPLY_AIR_FLOW: Final = 41021
REGISTER_DAYS_UNTIL_FILTER_CHANGE: Final = 41027
REGISTER_OPERATING_HOURS: Final = 41030
REGISTER_FAN_MOTOR_HOURS: Final = 41032

# Current-state registers, distinct from the set registers below.
REGISTER_MODE_STATUS: Final = 41100
REGISTER_SUPPLY_MODE_STATUS: Final = 41101
REGISTER_EXTRACT_MODE_STATUS: Final = 41102
REGISTER_OVERRIDE_MODE_STATUS: Final = 41103
REGISTER_OVERRIDE_SUPPLY_MODE_STATUS: Final = 41104
REGISTER_OVERRIDE_EXTRACT_MODE_STATUS: Final = 41105
REGISTER_SCHEDULER_STATE: Final = 41106

# Registers written to change the operating mode and target.
# Register 41125 is unwritable (0x02), so 41126 sits outside 41120..41124.
REGISTER_MODE: Final = 41120
REGISTER_CURRENT_LEVEL: Final = 41121
REGISTER_EXTRACT_AIR_TARGET_LEVEL: Final = 41122
REGISTER_PRESET_MODE: Final = 41123
REGISTER_PRESET_VALUE: Final = 41124
REGISTER_SCHEDULER_COMMAND: Final = 41126
REGISTER_APPLY: Final = 41132

SCHEDULER_COMMAND_CLEAR: Final = 0
SCHEDULER_COMMAND_ENABLE: Final = 1
SCHEDULER_COMMAND_DISABLE: Final = 3

# Persistent device-setting tag protocol (40901..40954).
REGISTER_TAG_VALUE_LOW: Final = 40901
REGISTER_TAG_VALUE_HIGH: Final = 40902
REGISTER_TAG_READ_SELECTOR: Final = 40911
REGISTER_TAG_WRITE_ID: Final = 40949
REGISTER_TAG_WRITE_SUBINDEX: Final = 40950
REGISTER_TAG_WRITE_VALUE_LOW: Final = 40951
REGISTER_TAG_WRITE_VALUE_HIGH: Final = 40952
REGISTER_TAG_WRITE_STATUS: Final = 40954
TAG_WRITE_STATUS_SUCCESS: Final = 2
TAG_READ_SETTLE_SECONDS: Final = 0.30
TAG_READ_RETRY_SETTLE_SECONDS: Final = 0.35
TAG_WRITE_SETTLE_SECONDS: Final = 0.50
TAG_WRITE_STATUS_RETRY_SECONDS: Final = 0.30
TAG_WRITE_STATUS_MAX_RETRIES: Final = 2

# Strict compile-time allowlist of user-facing device setting tag IDs.
# Service, calibration, frost-tuning, RF-binding, boot, and factory-reset tags
# are permanently excluded from this set.
ALLOWED_USER_TAG_IDS: Final[frozenset[int]] = frozenset(
    {
        7,
        8,
        9,
        10,
        11,
        12,
        13,
        14,
        15,
        19,
        42,
        43,
        44,
        45,
        46,
        47,
        58,
        60,
        61,
        65,
        66,
        67,
        68,
        69,
        76,
        81,
        82,
        122,
        132,
        151,
        152,
        153,
        154,
    }
)

# Read-only diagnostic tags that may be selected in 40911 and read via 40901..40902
# but are permanently excluded from ALLOWED_USER_TAG_IDS so they can never be written.
TAG_ID_AVAILABLE_SENSORS: Final = 33
READ_ONLY_DIAGNOSTIC_TAG_IDS: Final[frozenset[int]] = frozenset({TAG_ID_AVAILABLE_SENSORS})

# Weekly schedule CRUD registers (49000..49002 and 49011..49017; 49003..49010 are unmapped).
REGISTER_SCHEDULE_COMMAND: Final = 49000
REGISTER_SCHEDULE_STATUS: Final = 49001
REGISTER_SCHEDULE_RESULT: Final = 49002
REGISTER_SCHEDULE_SLOT: Final = 49011
REGISTER_SCHEDULE_WEEKDAY: Final = 49012
REGISTER_SCHEDULE_HOUR: Final = 49013
REGISTER_SCHEDULE_MINUTE: Final = 49014
REGISTER_SCHEDULE_MODE: Final = 49015
REGISTER_SCHEDULE_VALUE_1: Final = 49016
REGISTER_SCHEDULE_VALUE_2: Final = 49017

SCHEDULE_COMMAND_READ: Final = 0
SCHEDULE_COMMAND_EDIT: Final = 1
SCHEDULE_COMMAND_DELETE: Final = 2
SCHEDULE_COMMAND_DELETE_ALL: Final = 3
SCHEDULE_COMMAND_ADD: Final = 4
SCHEDULE_STATUS_FINISHED: Final = 3
SCHEDULE_RESULT_OK: Final = 0
SCHEDULE_RESULT_EMPTY: Final = 1
SCHEDULE_MAX_SLOTS: Final = 42
SCHEDULE_MAX_PER_DAY: Final = 6
SCHEDULE_SETTLE_SECONDS: Final = 0.35
SCHEDULE_POLL_RETRY_SECONDS: Final = 0.35
SCHEDULE_POLL_MAX_RETRIES: Final = 3

# Tag, schedule, and gateway management registers whose writes respect pacing.
PACED_WRITE_REGISTERS: Final[frozenset[int]] = frozenset(
    {
        REGISTER_TAG_READ_SELECTOR,
        REGISTER_TAG_WRITE_ID,
        REGISTER_TAG_WRITE_SUBINDEX,
        REGISTER_TAG_WRITE_VALUE_LOW,
        REGISTER_TAG_WRITE_VALUE_HIGH,
        REGISTER_SCHEDULE_COMMAND,
        REGISTER_SCHEDULE_SLOT,
        REGISTER_SCHEDULE_WEEKDAY,
        REGISTER_SCHEDULE_HOUR,
        REGISTER_SCHEDULE_MINUTE,
        REGISTER_SCHEDULE_MODE,
        REGISTER_SCHEDULE_VALUE_1,
        REGISTER_SCHEDULE_VALUE_2,
        41021,
        41022,
        43000,
        43001,
        43002,
        43003,
        43004,
        43005,
        43399,
    }
)

REGISTER_HUMIDITY_STARTING_POINT: Final = 42000
REGISTER_HUMIDITY_MIN_LEVEL: Final = 42001
REGISTER_HUMIDITY_MAX_LEVEL: Final = 42002
REGISTER_CO2_STARTING_POINT: Final = 42003
REGISTER_CO2_MIN_LEVEL: Final = 42004
REGISTER_CO2_MAX_LEVEL: Final = 42005

# Contiguous 42000..42005 block, so the order also defines the block layout.
CONTROL_SETTING_REGISTERS: Final[Mapping[str, int]] = MappingProxyType(
    {
        "humidity_starting_point": REGISTER_HUMIDITY_STARTING_POINT,
        "humidity_min_level": REGISTER_HUMIDITY_MIN_LEVEL,
        "humidity_max_level": REGISTER_HUMIDITY_MAX_LEVEL,
        "co2_starting_point": REGISTER_CO2_STARTING_POINT,
        "co2_min_level": REGISTER_CO2_MIN_LEVEL,
        "co2_max_level": REGISTER_CO2_MAX_LEVEL,
    }
)

# Minimum, maximum and step from the manufacturer register table.
CONTROL_SETTING_LIMITS: Final[Mapping[str, tuple[int, int, int]]] = MappingProxyType(
    {
        "humidity_starting_point": (40, 80, 1),
        "humidity_min_level": (0, 100, 10),
        "humidity_max_level": (10, 100, 10),
        "co2_starting_point": (500, 1200, 1),
        "co2_min_level": (0, 100, 10),
        "co2_max_level": (10, 100, 10),
    }
)

# Minimum and maximum airflow level of each sensor control; min must not exceed max.
CONTROL_LEVEL_RANGES: Final[tuple[tuple[str, str], ...]] = (
    ("humidity_min_level", "humidity_max_level"),
    ("co2_min_level", "co2_max_level"),
)

REGISTER_EXTERNAL_INPUT_LEVEL: Final = 42007
REGISTER_EXTERNAL_INPUT_ON_DELAY: Final = 42008
REGISTER_EXTERNAL_INPUT_RUN_ON: Final = 42009

EXTERNAL_INPUT_REGISTERS: Final[Mapping[str, int]] = MappingProxyType(
    {
        "external_input_level": REGISTER_EXTERNAL_INPUT_LEVEL,
        "external_input_on_delay": REGISTER_EXTERNAL_INPUT_ON_DELAY,
        "external_input_run_on": REGISTER_EXTERNAL_INPUT_RUN_ON,
    }
)
# Minimum, maximum and step from the manufacturer register table.
EXTERNAL_INPUT_LIMITS: Final[Mapping[str, tuple[int, int, int]]] = MappingProxyType(
    {
        "external_input_level": (10, 100, 10),
        "external_input_on_delay": (0, 240, 1),
        "external_input_run_on": (0, 240, 1),
    }
)

# Gateway bridge registers served on unit ID 1.
REGISTER_GATEWAY_PRODUCT_ID: Final = 40002
REGISTER_GATEWAY_SOFTWARE_VERSION: Final = 40004
REGISTER_GATEWAY_OEM_NUMBER: Final = 40005
REGISTER_GATEWAY_SOFTWARE_BUILD_DATE: Final = 40009
REGISTER_GATEWAY_PRODUCT_NAME: Final = 40011
REGISTER_GATEWAY_MAC_START: Final = 41012
REGISTER_GATEWAY_UTC_CLOCK: Final = 41015
REGISTER_GATEWAY_LOCAL_CLOCK: Final = 41017
REGISTER_GATEWAY_UPTIME: Final = 41019
REGISTER_GATEWAY_DST_TYPE: Final = 41021
REGISTER_GATEWAY_TZ_OFFSET: Final = 41022
REGISTER_GATEWAY_SOFT_RESET: Final = 41107
REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR: Final = 42100
REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR: Final = 42101
REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR: Final = 42102
REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR: Final = 42104
REGISTER_GATEWAY_BINDING_PRODUCT_ID: Final = 43000
REGISTER_GATEWAY_BINDING_SERIAL: Final = 43002
REGISTER_GATEWAY_BINDING_COMMAND: Final = 43004
REGISTER_GATEWAY_CREATE_NODE: Final = 43005
REGISTER_GATEWAY_REMOVE_NODE: Final = 43399
REGISTER_GATEWAY_BINDING_STATUS: Final = 43900
REGISTER_GATEWAY_NUMBER_OF_NODES: Final = 43901
REGISTER_GATEWAY_NODE_ADDRESS_1: Final = 43902

GATEWAY_SOFT_RESET_CODE: Final = 12345
GATEWAY_DST_TYPE_NONE: Final = 0
GATEWAY_DST_TYPE_EU: Final = 4
ALLOWED_GATEWAY_DST_TYPES: Final[frozenset[int]] = frozenset(
    {GATEWAY_DST_TYPE_NONE, GATEWAY_DST_TYPE_EU}
)
MIN_GATEWAY_TZ_OFFSET_MINUTES: Final = -720
MAX_GATEWAY_TZ_OFFSET_MINUTES: Final = 840

BINDING_COMMAND_ABORT: Final = 0x00C8
BINDING_COMMAND_BROADCAST_BASE: Final = 0x0003
BINDING_COMMAND_P2P_BASE: Final = 0x0004

# ---------------------------------------------------------------------------
#  Entity groups and platforms
# ---------------------------------------------------------------------------

# Entities whose values one read-health group delivers; shared by the client
# (health bookkeeping) and the coordinator (scheduling and availability).
READ_GROUP_ENTITY_KEYS: Final[Mapping[str, frozenset[str]]] = MappingProxyType(
    {
        "flow": frozenset(
            {"extract_air_flow", "supply_air_flow", "airflow_balance", "air_change_rate"}
        ),
        "flow_control": frozenset(
            {
                "operation_mode",
                "preset_mode",
                "supply_level",
                "extract_level",
                "time_program",
            }
        ),
        "intensive": frozenset({"intensive"}),
        "status": frozenset({"error_status", "frost_protection_active"}),
        "temperature": frozenset(
            {
                "exhaust_temperature",
                "outdoor_air_temperature",
                "extract_air_temperature",
                "supply_air_temperature",
                "heat_recovery_efficiency",
                "heat_recovery_power",
                "heat_recovery_energy",
                "heat_loss_power",
                "heat_loss_energy",
            }
        ),
        "air_quality": frozenset(
            {
                "humidity_extract_air",
                "humidity_supply_air",
                "absolute_humidity_extract_air",
                "absolute_humidity_supply_air",
                "dew_point_extract_air",
                "mold_risk",
                "dehumidification_possible",
                "co2_extract_air",
                "co2_supply_air",
                "voc_extract_air",
                "voc_supply_air",
            }
        ),
        "filter": frozenset(
            {"filter_change_due", "days_until_filter_change", "filter_check_recommended"}
        ),
        "hours": frozenset({"operating_hours"}),
        "fan_hours": frozenset({"fan_motor_hours"}),
        "rf_last_seen": frozenset({"rf_last_seen_age_seconds", "rf_comm_status"}),
        "rf_signal": frozenset({"rf_signal_strength"}),
        "device_fault": frozenset({"device_fault"}),
        "value_error": frozenset({"value_error_status"}),
        "control_settings": frozenset(CONTROL_SETTING_REGISTERS),
    }
)

OPTIONAL_DIAGNOSTIC_READ_GROUPS: Final[frozenset[str]] = frozenset(
    {"rf_last_seen", "rf_signal", "device_fault", "value_error", "fan_hours"}
)

# Disabled-by-default room diagnostic and operating-hours entities that each
# require dedicated Modbus reads and are skipped until enabled in HA.
OPTIONAL_ROOM_ENTITY_KEYS: Final[frozenset[str]] = frozenset(
    {
        "device_fault",
        "value_error_status",
        "rf_signal_strength",
        "operating_hours",
        "fan_motor_hours",
    }
)

# Read groups that stay active even while their optional entities are disabled
# because they also deliver always-needed device metadata or RF availability.
ALWAYS_POLLED_SUPPORTED_READ_GROUPS: Final[frozenset[str]] = frozenset({"hours", "rf_last_seen"})

# Diagnostic of the airflow reads and write outcomes, present while a unit has airflow.
DATA_HEALTH_ENTITY_KEY: Final = "data_health"

GATEWAY_ENTITY_DOMAIN_BY_KEY: Final[Mapping[str, EntityDomain]] = MappingProxyType(
    {
        **dict.fromkeys(
            (
                "modbus_device_path",
                "gateway_last_answer",
                "gateway_connected_devices",
                "gateway_rf_messages_current_hour",
                "gateway_rf_messages_previous_hour",
                "gateway_rf_load_current_hour",
                "gateway_rf_load_previous_hour",
                "gateway_response_time",
                "gateway_success_rate",
                "gateway_supply_air_flow",
                "gateway_extract_air_flow",
                "gateway_airflow_delta",
                "gateway_din_ventilation_coverage",
                "gateway_heat_recovery_power",
                "gateway_heat_recovery_energy",
                "gateway_heat_loss_power",
                "gateway_heat_loss_energy",
                "gateway_uptime",
                "gateway_utc_clock",
                "gateway_clock_status",
                "gateway_modbus_attempts_total",
                "gateway_modbus_failures_total",
                "gateway_link_recycles_total",
                "gateway_failed_read_groups_total",
                "gateway_write_issues_total",
            ),
            "sensor",
        ),
        "gateway_connectivity": "binary_sensor",
        "gateway_reset_diagnostics": "button",
        "gateway_soft_reboot": "button",
    }
)

# Gateway aggregate entities that only exist when at least one unit supports them.
GATEWAY_REQUIRED_ROOM_ENTITY: Final[Mapping[str, str]] = MappingProxyType(
    {
        "gateway_heat_recovery_power": "heat_recovery_power",
        "gateway_heat_recovery_energy": "heat_recovery_energy",
        "gateway_heat_loss_power": "heat_loss_power",
        "gateway_heat_loss_energy": "heat_loss_energy",
    }
)

ENTITY_DOMAIN_BY_KEY: Final[Mapping[str, EntityDomain]] = MappingProxyType(
    {
        **dict.fromkeys(
            (
                "exhaust_temperature",
                "outdoor_air_temperature",
                "extract_air_temperature",
                "supply_air_temperature",
                "humidity_extract_air",
                "humidity_supply_air",
                "absolute_humidity_extract_air",
                "absolute_humidity_supply_air",
                "dew_point_extract_air",
                "mold_risk",
                "air_change_rate",
                "heat_recovery_efficiency",
                "heat_recovery_power",
                "heat_recovery_energy",
                "heat_loss_power",
                "heat_loss_energy",
                "co2_extract_air",
                "co2_supply_air",
                "voc_extract_air",
                "voc_supply_air",
                "extract_air_flow",
                "supply_air_flow",
                "days_until_filter_change",
                "last_filter_change",
                "operating_hours",
                "fan_motor_hours",
                "rf_last_seen_age_seconds",
                "rf_signal_strength",
                "app_setup_code",
                "modbus_slave_id",
                "airflow_balance",
                "last_successful_update",
            ),
            "sensor",
        ),
        **dict.fromkeys(
            (
                "error_status",
                "frost_protection_active",
                "filter_change_due",
                "filter_check_recommended",
                "dehumidification_possible",
                "rf_comm_status",
                "device_fault",
                "value_error_status",
                DATA_HEALTH_ENTITY_KEY,
                "connectivity",
            ),
            "binary_sensor",
        ),
        **dict.fromkeys(("supply_level", "extract_level"), "fan"),
        **dict.fromkeys(
            (
                *CONTROL_SETTING_REGISTERS,
                *EXTERNAL_INPUT_REGISTERS,
                "intensive_airflow",
                "intensive_duration",
                "keypad_low_airflow",
                "keypad_medium_airflow",
                "keypad_high_airflow",
                "keypad_key4_extract_airflow",
                "keypad_key4_supply_airflow",
                "cross_air_supply_mode_supply_airflow",
                "cross_air_supply_mode_extract_airflow",
                "cross_air_extract_mode_supply_airflow",
                "cross_air_extract_mode_extract_airflow",
                "standby_pause_time",
                "standby_sample_time",
                "standby_sample_airflow",
                "mode_led_on_time",
                "status_led_on_time",
                "interval_operating_airflow",
                "interval_pause_airflow",
                "interval_operating_time",
                "interval_pause_time",
                "temperature_program_airflow",
                "temperature_program_min_supply_temp",
                "temperature_program_max_supply_temp",
                "night_ventilation_duration",
                "night_ventilation_supply_airflow",
                "night_ventilation_extract_airflow",
                "two_sensor_voc_threshold",
                "two_sensor_voc_min_supply_airflow",
                "two_sensor_voc_delay",
            ),
            "number",
        ),
        **dict.fromkeys(("operation_mode", "preset_mode"), "select"),
        **dict.fromkeys(
            (
                "intensive",
                "link_airflow",
                "time_program",
                "keypad_enabled",
                "standby_close_flaps",
                "filter_buzzer_enabled",
                "two_sensor_voc_enabled",
            ),
            "switch",
        ),
    }
)

# Entities that only units with the matching hardware carry; every other entity
# key exists on every profile. ``models.room_has_entity`` and
# ``modbus_helpers.supported_entity_keys_for_profile`` both derive from this.
ENTITY_PROFILES: Final[Mapping[str, frozenset[str]]] = MappingProxyType(
    {
        # Only the -F and -FC variants carry these sensors, see docs/dev/reference/models.md.
        "outdoor_air_temperature": HUMIDITY_PROFILES,
        "extract_air_temperature": HUMIDITY_PROFILES,
        "supply_air_temperature": HUMIDITY_PROFILES,
        "humidity_extract_air": HUMIDITY_PROFILES,
        "humidity_supply_air": HUMIDITY_PROFILES,
        "absolute_humidity_extract_air": HUMIDITY_PROFILES,
        "absolute_humidity_supply_air": HUMIDITY_PROFILES,
        "dew_point_extract_air": HUMIDITY_PROFILES,
        "mold_risk": HUMIDITY_PROFILES,
        "dehumidification_possible": HUMIDITY_PROFILES,
        "heat_recovery_efficiency": HUMIDITY_PROFILES,
        "heat_recovery_power": HUMIDITY_PROFILES,
        "heat_recovery_energy": HUMIDITY_PROFILES,
        "heat_loss_power": HUMIDITY_PROFILES,
        "heat_loss_energy": HUMIDITY_PROFILES,
        "co2_extract_air": CO2_PROFILES,
        # From the app's register map only; read in the VOC profile's existing block.
        "co2_supply_air": VOC_PROFILES,
        "voc_extract_air": VOC_PROFILES,
        "voc_supply_air": VOC_PROFILES,
        **{
            key: HUMIDITY_PROFILES if key.startswith("humidity_") else CO2_PROFILES
            for key in CONTROL_SETTING_REGISTERS
        },
        # Profile-gated persistent device settings matching DEVICE_SETTING_SPECS.
        "keypad_key4_extract_airflow": II_PROFILES,
        "keypad_key4_supply_airflow": II_PROFILES,
        "mode_led_on_time": II_PROFILES,
        "status_led_on_time": II_PROFILES,
        "temperature_program_airflow": HUMIDITY_PROFILES,
        "temperature_program_min_supply_temp": HUMIDITY_PROFILES,
        "temperature_program_max_supply_temp": HUMIDITY_PROFILES,
        "night_ventilation_duration": II_PROFILES,
        "two_sensor_voc_enabled": VOC_PROFILES,
        "two_sensor_voc_threshold": VOC_PROFILES,
        "two_sensor_voc_min_supply_airflow": VOC_PROFILES,
        "two_sensor_voc_delay": VOC_PROFILES,
    }
)

BASE_SUPPORTED_ENTITY_KEYS: Final[frozenset[str]] = frozenset(
    key
    for key in ENTITY_DOMAIN_BY_KEY
    if key != DATA_HEALTH_ENTITY_KEY and key not in ENTITY_PROFILES
)

__all__ = [
    "AIRFLOW_STALE_AFTER_SECONDS",
    "ALLOWED_GATEWAY_DST_TYPES",
    "ALLOWED_USER_TAG_IDS",
    "ALL_PROFILES",
    "ALWAYS_POLLED_SUPPORTED_READ_GROUPS",
    "APP_PROGRAM_OPERATION_MODES",
    "APP_PROGRAM_TO_MODE_REGISTERS",
    "APP_UNBALANCED_PRESET_BASE",
    "BASE_SUPPORTED_ENTITY_KEYS",
    "BINDING_COMMAND_ABORT",
    "BINDING_COMMAND_BROADCAST_BASE",
    "BINDING_COMMAND_P2P_BASE",
    "BRIDGE_RF_REGISTERS",
    "CO2_PROFILES",
    "CONF_CONNECTION_TYPE",
    "CONF_HOST",
    "CONF_MAX_REQUESTS_PER_SECOND",
    "CONF_MODBUS_TCP_PORT",
    "CONF_NAME_IS_DEVICE_NAME",
    "CONF_NETWORK_PORT",
    "CONF_PORT",
    "CONF_PROFILE",
    "CONF_ROOMS",
    "CONF_SHOW_SIDEBAR_DASHBOARD",
    "CONF_SLAVE",
    "CONF_UNIT_KEY",
    "CONNECTION_MODBUS_TCP",
    "CONNECTION_RTU_OVER_TCP",
    "CONNECTION_SERIAL",
    "CONTROL_LEVEL_RANGES",
    "CONTROL_SETTINGS_REFRESH_SECONDS",
    "CONTROL_SETTING_LIMITS",
    "CONTROL_SETTING_REGISTERS",
    "CONTROL_SETTING_SETTLE_SECONDS",
    "DATA_HEALTH_ENTITY_KEY",
    "DEFAULT_GATEWAY_DEVICE_ID",
    "DEFAULT_MAX_REQUESTS_PER_SECOND",
    "DEFAULT_MODBUS_TCP_PORT",
    "DEFAULT_NETWORK_PORT",
    "DEFAULT_PORT",
    "DEFAULT_SCAN_SLAVE_END",
    "DEFAULT_SCAN_SLAVE_START",
    "DEFAULT_SHOW_SIDEBAR_DASHBOARD",
    "DEVICE_SETTING_WRITE_PREFIX",
    "DIRECTION_EXTRACT",
    "DIRECTION_SUPPLY",
    "DIRECT_OPERATION_MODES",
    "DOMAIN",
    "EMPTY_GATEWAY_LIVENESS_SECONDS",
    "ENTITY_DOMAIN_BY_KEY",
    "ENTITY_PROFILES",
    "EXTERNAL_INPUT_LIMITS",
    "EXTERNAL_INPUT_REFRESH_SECONDS",
    "EXTERNAL_INPUT_REGISTERS",
    "EXTERNAL_INPUT_STALE_SECONDS",
    "FILTER_REFRESH_SECONDS",
    "FIXED_BAUDRATE",
    "FIXED_BYTESIZE",
    "FIXED_PARITY",
    "FIXED_STOPBITS",
    "FIXED_TIMEOUT",
    "FLOW_CYCLE_REQUESTS_PER_UNIT",
    "FLOW_REFRESH_SECONDS",
    "GATEWAY_CLOCK_REFRESH_SECONDS",
    "GATEWAY_CLOCK_RETRY_SECONDS",
    "GATEWAY_DIAGNOSTIC_REFRESH_SECONDS",
    "GATEWAY_DIAGNOSTIC_STALE_SECONDS",
    "GATEWAY_DST_TYPE_EU",
    "GATEWAY_DST_TYPE_NONE",
    "GATEWAY_ENTITY_DOMAIN_BY_KEY",
    "GATEWAY_NAME",
    "GATEWAY_REQUIRED_ROOM_ENTITY",
    "GATEWAY_SILENT_AFTER_SECONDS",
    "GATEWAY_SOFT_RESET_CODE",
    "HUMIDITY_PROFILES",
    "II_PROFILES",
    "INTEGRATION_NAME",
    "LEVEL_SOURCE_MEASURED",
    "LEVEL_SOURCE_PENDING",
    "LEVEL_SOURCE_TARGET",
    "LEVEL_WRITE_FALLBACK_BALANCED",
    "LEVEL_WRITE_FALLBACK_UNKNOWN_MODE",
    "MAX_GATEWAY_TZ_OFFSET_MINUTES",
    "MAX_GATEWAY_UNITS",
    "MAX_MAX_REQUESTS_PER_SECOND",
    "MAX_UNIT_SLAVE",
    "MEDIUM_CYCLE_REQUESTS_PER_UNIT",
    "MIN_GATEWAY_TZ_OFFSET_MINUTES",
    "MIN_MAX_REQUESTS_PER_SECOND",
    "MIN_UNIT_SLAVE",
    "MODEL_PROFILES",
    "MODEL_PROFILE_LABELS",
    "MODE_AUTOMATIC_VALUE",
    "MODE_CO2_CONTROL_VALUE",
    "MODE_HUMIDITY_CONTROL_VALUE",
    "MODE_MANUAL",
    "MODE_OFF",
    "MODE_SENSOR_CONTROL",
    "MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE",
    "MODE_TEMPERATURE_PROGRAM_VALUE",
    "MODE_UNBALANCED",
    "NETWORK_TIMEOUT",
    "OPERATING_HOURS_REFRESH_SECONDS",
    "OPERATION_MODE_AUTOMATIC",
    "OPERATION_MODE_CO2_CONTROL",
    "OPERATION_MODE_HUMIDITY_CONTROL",
    "OPERATION_MODE_INACTIVE",
    "OPERATION_MODE_INTERVAL",
    "OPERATION_MODE_MANUAL",
    "OPERATION_MODE_NIGHT_VENTILATION",
    "OPERATION_MODE_OFF",
    "OPERATION_MODE_TEMPERATURE_PROGRAM",
    "OPERATION_MODE_UNBALANCED",
    "OPTIONAL_DIAGNOSTIC_READ_GROUPS",
    "OPTIONAL_READ_RETRY_SECONDS",
    "OPTIONAL_ROOM_ENTITY_KEYS",
    "PACED_WRITE_REGISTERS",
    "PLAIN_PROFILES",
    "PLATFORM_DOMAINS",
    "PRESET_MODE_CODE_HIGH",
    "PRESET_MODE_CODE_INTENSIVE",
    "PRESET_MODE_CODE_INTERVAL",
    "PRESET_MODE_CODE_LOW",
    "PRESET_MODE_CODE_MEDIUM",
    "PRESET_MODE_CODE_NIGHT",
    "PRESET_MODE_EXTRACT_ONLY",
    "PRESET_MODE_INACTIVE",
    "PRESET_MODE_INTENSIVE",
    "PRESET_MODE_OPTIONS",
    "PRESET_MODE_SUPPLY_ONLY",
    "PRESET_MODE_TO_RAW_CODE",
    "PRODUCT_ID_GATEWAY_BRDG",
    "PRODUCT_ID_M_WRG",
    "PRODUCT_ID_M_WRG_II",
    "PRODUCT_ID_M_WRG_S",
    "PRODUCT_METADATA",
    "PROFILE_METADATA",
    "RAW_CODE_TO_PRESET_MODE",
    "RAW_VALUE_TO_SENSOR_MODE",
    "READ_FAILURE_THRESHOLD",
    "READ_GROUP_ENTITY_KEYS",
    "READ_ONLY_DIAGNOSTIC_TAG_IDS",
    "REGISTER_APPLY",
    "REGISTER_APP_SETUP_CODE",
    "REGISTER_CO2_EXTRACT_AIR",
    "REGISTER_CO2_MAX_LEVEL",
    "REGISTER_CO2_MIN_LEVEL",
    "REGISTER_CO2_STARTING_POINT",
    "REGISTER_CO2_SUPPLY_AIR",
    "REGISTER_CURRENT_LEVEL",
    "REGISTER_DAYS_UNTIL_FILTER_CHANGE",
    "REGISTER_DEVICE_FAULT",
    "REGISTER_ERROR_STATUS",
    "REGISTER_EXHAUST_AIR_TEMPERATURE",
    "REGISTER_EXTERNAL_INPUT_LEVEL",
    "REGISTER_EXTERNAL_INPUT_ON_DELAY",
    "REGISTER_EXTERNAL_INPUT_RUN_ON",
    "REGISTER_EXTRACT_AIR_FLOW",
    "REGISTER_EXTRACT_AIR_TARGET_LEVEL",
    "REGISTER_EXTRACT_AIR_TEMPERATURE",
    "REGISTER_EXTRACT_MODE_STATUS",
    "REGISTER_FAN_MOTOR_HOURS",
    "REGISTER_FILTER_CHANGE_DUE",
    "REGISTER_FROST_PROTECTION_ACTIVE",
    "REGISTER_GATEWAY_BINDING_COMMAND",
    "REGISTER_GATEWAY_BINDING_PRODUCT_ID",
    "REGISTER_GATEWAY_BINDING_SERIAL",
    "REGISTER_GATEWAY_BINDING_STATUS",
    "REGISTER_GATEWAY_CREATE_NODE",
    "REGISTER_GATEWAY_DST_TYPE",
    "REGISTER_GATEWAY_LOCAL_CLOCK",
    "REGISTER_GATEWAY_MAC_START",
    "REGISTER_GATEWAY_NODE_ADDRESS_1",
    "REGISTER_GATEWAY_NUMBER_OF_NODES",
    "REGISTER_GATEWAY_OEM_NUMBER",
    "REGISTER_GATEWAY_PRODUCT_ID",
    "REGISTER_GATEWAY_PRODUCT_NAME",
    "REGISTER_GATEWAY_REMOVE_NODE",
    "REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR",
    "REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR",
    "REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR",
    "REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR",
    "REGISTER_GATEWAY_SOFTWARE_BUILD_DATE",
    "REGISTER_GATEWAY_SOFTWARE_VERSION",
    "REGISTER_GATEWAY_SOFT_RESET",
    "REGISTER_GATEWAY_TZ_OFFSET",
    "REGISTER_GATEWAY_UPTIME",
    "REGISTER_GATEWAY_UTC_CLOCK",
    "REGISTER_HUMIDITY_EXTRACT_AIR",
    "REGISTER_HUMIDITY_MAX_LEVEL",
    "REGISTER_HUMIDITY_MIN_LEVEL",
    "REGISTER_HUMIDITY_STARTING_POINT",
    "REGISTER_HUMIDITY_SUPPLY_AIR",
    "REGISTER_MODE",
    "REGISTER_MODE_STATUS",
    "REGISTER_OPERATING_HOURS",
    "REGISTER_OUTDOOR_AIR_TEMPERATURE",
    "REGISTER_OVERRIDE_EXTRACT_MODE_STATUS",
    "REGISTER_OVERRIDE_MODE_STATUS",
    "REGISTER_OVERRIDE_SUPPLY_MODE_STATUS",
    "REGISTER_PRESET_MODE",
    "REGISTER_PRESET_VALUE",
    "REGISTER_PRODUCT_ID",
    "REGISTER_RF_COMM_STATUS",
    "REGISTER_RF_LAST_SEEN_AGE",
    "REGISTER_RF_SIGNAL_STRENGTH",
    "REGISTER_SCHEDULER_COMMAND",
    "REGISTER_SCHEDULER_STATE",
    "REGISTER_SCHEDULE_COMMAND",
    "REGISTER_SCHEDULE_HOUR",
    "REGISTER_SCHEDULE_MINUTE",
    "REGISTER_SCHEDULE_MODE",
    "REGISTER_SCHEDULE_RESULT",
    "REGISTER_SCHEDULE_SLOT",
    "REGISTER_SCHEDULE_STATUS",
    "REGISTER_SCHEDULE_VALUE_1",
    "REGISTER_SCHEDULE_VALUE_2",
    "REGISTER_SCHEDULE_WEEKDAY",
    "REGISTER_SOFTWARE_VERSION",
    "REGISTER_SUPPLY_AIR_FLOW",
    "REGISTER_SUPPLY_AIR_TEMPERATURE",
    "REGISTER_SUPPLY_MODE_STATUS",
    "REGISTER_TAG_READ_SELECTOR",
    "REGISTER_TAG_VALUE_HIGH",
    "REGISTER_TAG_VALUE_LOW",
    "REGISTER_TAG_WRITE_ID",
    "REGISTER_TAG_WRITE_STATUS",
    "REGISTER_TAG_WRITE_SUBINDEX",
    "REGISTER_TAG_WRITE_VALUE_HIGH",
    "REGISTER_TAG_WRITE_VALUE_LOW",
    "REGISTER_UNIT_RECEIVED_PRODUCT_ID",
    "REGISTER_UNIT_SOFTWARE_BUILD_DATE",
    "REGISTER_VALUE_ERROR_STATUS",
    "REGISTER_VOC_EXTRACT_AIR",
    "REGISTER_VOC_SUPPLY_AIR",
    "REQUEST_GAP_SECONDS",
    "RF_LAST_SEEN_STALE_SECONDS",
    "SCHEDULER_ACTIVE_STATES",
    "SCHEDULER_COMMAND_CLEAR",
    "SCHEDULER_COMMAND_DISABLE",
    "SCHEDULER_COMMAND_ENABLE",
    "SCHEDULE_COMMAND_ADD",
    "SCHEDULE_COMMAND_DELETE",
    "SCHEDULE_COMMAND_DELETE_ALL",
    "SCHEDULE_COMMAND_EDIT",
    "SCHEDULE_COMMAND_READ",
    "SCHEDULE_MAX_PER_DAY",
    "SCHEDULE_MAX_SLOTS",
    "SCHEDULE_POLL_MAX_RETRIES",
    "SCHEDULE_POLL_RETRY_SECONDS",
    "SCHEDULE_RESULT_EMPTY",
    "SCHEDULE_RESULT_OK",
    "SCHEDULE_SETTLE_SECONDS",
    "SCHEDULE_STATUS_FINISHED",
    "SENSOR_CONTROL_PROFILES",
    "SENSOR_MODE_TO_RAW_VALUE",
    "SENSOR_OPERATION_MODES",
    "STARTUP_WARMUP_REQUESTS_PER_UNIT",
    "STATUS_REFRESH_SECONDS",
    "SUBENTRY_TYPE_UNIT",
    "S_PROFILES",
    "TAG_ID_AVAILABLE_SENSORS",
    "TAG_READ_RETRY_SETTLE_SECONDS",
    "TAG_READ_SETTLE_SECONDS",
    "TAG_WRITE_SETTLE_SECONDS",
    "TAG_WRITE_STATUS_MAX_RETRIES",
    "TAG_WRITE_STATUS_RETRY_SECONDS",
    "TAG_WRITE_STATUS_SUCCESS",
    "TARGET_OPTIMISTIC_SECONDS",
    "TEMPERATURE_REFRESH_SECONDS",
    "TRANSPORT_DISCONNECT_AFTER_TIMEOUTS",
    "TRANSPORT_LINK_QUIET_SECONDS",
    "TRANSPORT_READ_RECOVERY_SECONDS",
    "TRANSPORT_RETRY_DELAY_SECONDS",
    "VOC_PROFILES",
    "WRITE_CONFIRMATION_TIMEOUT_SECONDS",
    "WRITE_HEALTH_RETENTION_SECONDS",
    "WRITE_KEY_TIME_PROGRAM",
    "WRITE_MISMATCH_GRACE_SECONDS",
    "WRITE_RETRY_READBACK_DELAY_SECONDS",
    "WRITE_SETTLE_SECONDS",
    "ConnectionType",
    "Direction",
    "EntityDomain",
    "LevelSource",
    "LevelWriteFallback",
    "OperationMode",
    "PresetMode",
    "ProductMetadata",
    "ProfileCapability",
    "ProfileMetadata",
    "WriteStatus",
    "product_metadata",
    "profile_label",
    "profile_max_airflow",
]
