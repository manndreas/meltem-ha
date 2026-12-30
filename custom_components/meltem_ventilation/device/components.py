"""Meltem register blocks modelled as ``modbus-connection`` components.

Every component pins its ``register_ranges`` to a block measured on the
gateway; change them only with a benchmark. The read-only mode status block is
separate from the write-side mode registers.
"""

from __future__ import annotations

from functools import partial

from modbus_connection.model import Component, float32, integer, raw_register, uint32

from ..coercion import is_strict_int
from ..const import (
    ALLOWED_GATEWAY_DST_TYPES,
    GATEWAY_SOFT_RESET_CODE,
    MAX_GATEWAY_TZ_OFFSET_MINUTES,
    MAX_UNIT_SLAVE,
    MIN_GATEWAY_TZ_OFFSET_MINUTES,
    MIN_UNIT_SLAVE,
    REGISTER_APPLY,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_MAX_LEVEL,
    REGISTER_CO2_MIN_LEVEL,
    REGISTER_CO2_STARTING_POINT,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_ERROR_STATUS,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_EXTRACT_MODE_STATUS,
    REGISTER_FILTER_CHANGE_DUE,
    REGISTER_FROST_PROTECTION_ACTIVE,
    REGISTER_GATEWAY_BINDING_COMMAND,
    REGISTER_GATEWAY_BINDING_PRODUCT_ID,
    REGISTER_GATEWAY_BINDING_SERIAL,
    REGISTER_GATEWAY_CREATE_NODE,
    REGISTER_GATEWAY_DST_TYPE,
    REGISTER_GATEWAY_LOCAL_CLOCK,
    REGISTER_GATEWAY_MAC_START,
    REGISTER_GATEWAY_OEM_NUMBER,
    REGISTER_GATEWAY_PRODUCT_ID,
    REGISTER_GATEWAY_PRODUCT_NAME,
    REGISTER_GATEWAY_REMOVE_NODE,
    REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR,
    REGISTER_GATEWAY_SOFT_RESET,
    REGISTER_GATEWAY_SOFTWARE_BUILD_DATE,
    REGISTER_GATEWAY_SOFTWARE_VERSION,
    REGISTER_GATEWAY_TZ_OFFSET,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_MAX_LEVEL,
    REGISTER_HUMIDITY_MIN_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_OVERRIDE_EXTRACT_MODE_STATUS,
    REGISTER_OVERRIDE_MODE_STATUS,
    REGISTER_OVERRIDE_SUPPLY_MODE_STATUS,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_RF_COMM_STATUS,
    REGISTER_RF_LAST_SEEN_AGE,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_SCHEDULE_HOUR,
    REGISTER_SCHEDULE_MINUTE,
    REGISTER_SCHEDULE_MODE,
    REGISTER_SCHEDULE_RESULT,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULE_STATUS,
    REGISTER_SCHEDULE_VALUE_1,
    REGISTER_SCHEDULE_VALUE_2,
    REGISTER_SCHEDULE_WEEKDAY,
    REGISTER_SCHEDULER_COMMAND,
    REGISTER_SCHEDULER_STATE,
    REGISTER_SUPPLY_AIR_FLOW,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_SUPPLY_MODE_STATUS,
    REGISTER_TAG_VALUE_HIGH,
    REGISTER_TAG_VALUE_LOW,
    REGISTER_TAG_WRITE_ID,
    REGISTER_TAG_WRITE_SUBINDEX,
    REGISTER_TAG_WRITE_VALUE_HIGH,
    REGISTER_TAG_WRITE_VALUE_LOW,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
)

__all__ = [
    "AirQuality",
    "Airflow",
    "Command",
    "ControlSettings",
    "ExtractAirQuality",
    "GatewayBinding",
    "GatewayClockStatusBlock",
    "GatewayIdentity",
    "GatewayMac",
    "GatewayRfStatisticsBlock",
    "GatewaySoftReset",
    "GatewayTimeSettings",
    "ModeBlock",
    "ModeStatus",
    "Register",
    "RfStatus",
    "ScheduleControl",
    "ScheduleSlot",
    "SignedRegister",
    "Status",
    "SupplyTemperature",
    "TagValueBlock",
    "TagWriteBlock",
    "Temperatures",
    "Uint32Register",
    "WritableRegister",
    "WritableSignedRegister",
]

# The gateway sends 32-bit values low word first.
_float32 = partial(float32, word_order="little")
_uint32 = partial(uint32, word_order="little")


def _validate_dst_type(value: object) -> int:
    if not is_strict_int(value) or value not in ALLOWED_GATEWAY_DST_TYPES:
        raise ValueError(f"Unsupported gateway DST type: {value!r}")
    return value


def _validate_tz_offset(value: object) -> int:
    if not is_strict_int(value) or not (
        MIN_GATEWAY_TZ_OFFSET_MINUTES <= value <= MAX_GATEWAY_TZ_OFFSET_MINUTES
    ):
        raise ValueError(
            f"Gateway timezone offset must be between {MIN_GATEWAY_TZ_OFFSET_MINUTES} and "
            f"{MAX_GATEWAY_TZ_OFFSET_MINUTES} minutes, got {value!r}"
        )
    return value


def _validate_soft_reset_code(value: object) -> int:
    if not is_strict_int(value) or value != GATEWAY_SOFT_RESET_CODE:
        raise ValueError("Only the gateway soft-reboot code is permitted")
    return value


def _validate_unit_slave(value: object) -> int:
    if not is_strict_int(value) or not MIN_UNIT_SLAVE <= value <= MAX_UNIT_SLAVE:
        raise ValueError(
            f"Gateway unit address must be between {MIN_UNIT_SLAVE} and {MAX_UNIT_SLAVE}, "
            f"got {value!r}"
        )
    return value


class Register(Component):
    """One unsigned 16-bit register, placed with ``base_offset``."""

    register_ranges = ((0, 0),)

    value = raw_register(0)


class SignedRegister(Component):
    """One signed 16-bit register, placed with ``base_offset``."""

    register_ranges = ((0, 0),)

    value = integer(0, signed=True)


class Uint32Register(Component):
    """One low-word-first unsigned 32-bit value, placed with ``base_offset``."""

    register_ranges = ((0, 1),)

    value = _uint32(0)


class WritableRegister(Component):
    """One unsigned 16-bit holding register supporting single-register reads and writes."""

    register_ranges = ((0, 0),)

    value = raw_register(0, writable=True)


class WritableSignedRegister(Component):
    """One signed 16-bit holding register supporting single-register reads and writes."""

    register_ranges = ((0, 0),)

    value = integer(0, signed=True, writable=True)


class GatewayIdentity(Component):
    """Gateway product ID, firmware version, OEM number, build date, and product name."""

    register_ranges = (
        (REGISTER_GATEWAY_PRODUCT_ID, REGISTER_GATEWAY_OEM_NUMBER),
        (REGISTER_GATEWAY_SOFTWARE_BUILD_DATE, REGISTER_GATEWAY_SOFTWARE_BUILD_DATE + 1),
        (REGISTER_GATEWAY_PRODUCT_NAME, REGISTER_GATEWAY_PRODUCT_NAME + 9),
    )

    product_id = _uint32(REGISTER_GATEWAY_PRODUCT_ID)
    software_version = raw_register(REGISTER_GATEWAY_SOFTWARE_VERSION)
    oem_number = raw_register(REGISTER_GATEWAY_OEM_NUMBER)
    software_build_date = _uint32(REGISTER_GATEWAY_SOFTWARE_BUILD_DATE)
    name_0 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME)
    name_1 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 1)
    name_2 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 2)
    name_3 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 3)
    name_4 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 4)
    name_5 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 5)
    name_6 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 6)
    name_7 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 7)
    name_8 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 8)
    name_9 = raw_register(REGISTER_GATEWAY_PRODUCT_NAME + 9)


class GatewayClockStatusBlock(Component):
    """Contiguous gateway UTC/local clock, uptime, DST mode, and signed TZ offset block."""

    register_ranges = ((REGISTER_GATEWAY_UTC_CLOCK, REGISTER_GATEWAY_TZ_OFFSET),)

    utc_clock = _uint32(REGISTER_GATEWAY_UTC_CLOCK)
    local_clock = _uint32(REGISTER_GATEWAY_LOCAL_CLOCK)
    uptime = _uint32(REGISTER_GATEWAY_UPTIME)
    dst_type = raw_register(REGISTER_GATEWAY_DST_TYPE)
    tz_offset_minutes = integer(REGISTER_GATEWAY_TZ_OFFSET, signed=True)


class GatewayTimeSettings(Component):
    """Writable gateway DST type (``41021``) and signed timezone offset (``41022``)."""

    register_ranges = ((REGISTER_GATEWAY_DST_TYPE, REGISTER_GATEWAY_TZ_OFFSET),)

    dst_type = raw_register(REGISTER_GATEWAY_DST_TYPE, writable=_validate_dst_type)
    tz_offset_minutes = integer(
        REGISTER_GATEWAY_TZ_OFFSET, signed=True, writable=_validate_tz_offset
    )


class GatewayBinding(Component):
    """Write-only gateway RF node binding and node-management registers."""

    register_ranges = (
        (REGISTER_GATEWAY_BINDING_PRODUCT_ID, REGISTER_GATEWAY_CREATE_NODE),
        (REGISTER_GATEWAY_REMOVE_NODE, REGISTER_GATEWAY_REMOVE_NODE),
    )

    product_id_low = raw_register(REGISTER_GATEWAY_BINDING_PRODUCT_ID, writable=True)
    product_id_high = raw_register(REGISTER_GATEWAY_BINDING_PRODUCT_ID + 1, writable=True)
    serial_low = raw_register(REGISTER_GATEWAY_BINDING_SERIAL, writable=True)
    serial_high = raw_register(REGISTER_GATEWAY_BINDING_SERIAL + 1, writable=True)
    binding_command = raw_register(REGISTER_GATEWAY_BINDING_COMMAND, writable=True)
    create_node = raw_register(REGISTER_GATEWAY_CREATE_NODE, writable=_validate_unit_slave)
    remove_node = raw_register(REGISTER_GATEWAY_REMOVE_NODE, writable=_validate_unit_slave)


class GatewaySoftReset(Component):
    """Write-only gateway soft-reboot trigger (``41107``); factory reset is hard-blocked."""

    register_ranges = ((REGISTER_GATEWAY_SOFT_RESET, REGISTER_GATEWAY_SOFT_RESET),)

    reset_code = raw_register(REGISTER_GATEWAY_SOFT_RESET, writable=_validate_soft_reset_code)


class GatewayMac(Component):
    """Ethernet MAC address reported by the gateway as three holding registers."""

    register_ranges = ((REGISTER_GATEWAY_MAC_START, REGISTER_GATEWAY_MAC_START + 2),)

    word_1 = raw_register(REGISTER_GATEWAY_MAC_START)
    word_2 = raw_register(REGISTER_GATEWAY_MAC_START + 1)
    word_3 = raw_register(REGISTER_GATEWAY_MAC_START + 2)


class GatewayRfStatisticsBlock(Component):
    """Hourly RF counters and low-word-first load percentages."""

    register_ranges = (
        (REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR, REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR + 1),
    )

    messages_current_hour = raw_register(REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR)
    messages_previous_hour = raw_register(REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR)
    load_current_hour = _float32(REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR)
    load_previous_hour = _float32(REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR)


class Airflow(Component):
    """Measured extract and supply airflow."""

    register_ranges = ((REGISTER_EXTRACT_AIR_FLOW, REGISTER_SUPPLY_AIR_FLOW),)

    extract_air_flow = raw_register(REGISTER_EXTRACT_AIR_FLOW)
    supply_air_flow = raw_register(REGISTER_SUPPLY_AIR_FLOW)


class ModeBlock(Component):
    """Write-side mode, airflow targets, intensive shadow, and scheduler command registers."""

    # Register 41125 is unwritable (0x02), so 41126 sits in its own range.
    register_ranges = (
        (REGISTER_MODE, REGISTER_PRESET_VALUE),
        (REGISTER_SCHEDULER_COMMAND, REGISTER_SCHEDULER_COMMAND),
    )

    mode = raw_register(REGISTER_MODE, writable=True)
    current_level = raw_register(REGISTER_CURRENT_LEVEL, writable=True)
    extract_target_level = raw_register(REGISTER_EXTRACT_AIR_TARGET_LEVEL, writable=True)
    preset_mode = raw_register(REGISTER_PRESET_MODE, writable=True)
    preset_value = raw_register(REGISTER_PRESET_VALUE, writable=True)
    scheduler_command = raw_register(REGISTER_SCHEDULER_COMMAND, writable=True)


class ModeStatus(Component):
    """Read-only current mode, targets, temporary override, and scheduler state."""

    register_ranges = ((REGISTER_MODE_STATUS, REGISTER_SCHEDULER_STATE),)

    mode = raw_register(REGISTER_MODE_STATUS)
    current_level = raw_register(REGISTER_SUPPLY_MODE_STATUS)
    extract_target_level = raw_register(REGISTER_EXTRACT_MODE_STATUS)
    override_mode = raw_register(REGISTER_OVERRIDE_MODE_STATUS)
    override_current_level = raw_register(REGISTER_OVERRIDE_SUPPLY_MODE_STATUS)
    override_extract_target_level = raw_register(REGISTER_OVERRIDE_EXTRACT_MODE_STATUS)
    scheduler_state = raw_register(REGISTER_SCHEDULER_STATE)


class Command(Component):
    """The APPLY latch that activates written control registers; never polled."""

    register_ranges = ((REGISTER_APPLY, REGISTER_APPLY),)

    apply = raw_register(REGISTER_APPLY, writable=True)


class Status(Component):
    """Error, filter, and frost flags."""

    register_ranges = ((REGISTER_ERROR_STATUS, REGISTER_FROST_PROTECTION_ACTIVE),)

    error_status = raw_register(REGISTER_ERROR_STATUS)
    filter_change_due = raw_register(REGISTER_FILTER_CHANGE_DUE)
    frost_protection_active = raw_register(REGISTER_FROST_PROTECTION_ACTIVE)


class RfStatus(Component):
    """Bridge-local RF last-seen age and communication-loss status (``40100..40101``)."""

    register_ranges = ((REGISTER_RF_LAST_SEEN_AGE, REGISTER_RF_COMM_STATUS),)

    rf_last_seen_age_seconds = raw_register(REGISTER_RF_LAST_SEEN_AGE)
    rf_comm_status = raw_register(REGISTER_RF_COMM_STATUS)


class Temperatures(Component):
    """Extract, outdoor, and exhaust air temperatures."""

    register_ranges = ((REGISTER_EXTRACT_AIR_TEMPERATURE, REGISTER_EXHAUST_AIR_TEMPERATURE + 1),)

    extract_air_temperature = _float32(REGISTER_EXTRACT_AIR_TEMPERATURE)
    outdoor_air_temperature = _float32(REGISTER_OUTDOOR_AIR_TEMPERATURE)
    exhaust_temperature = _float32(REGISTER_EXHAUST_AIR_TEMPERATURE)


class AirQuality(Component):
    """All air-quality sensors of the ``O/VOC-AUL`` variant in one block.

    The block spans the supply air temperature, which ``SupplyTemperature``
    reads, so that a refused air-quality register cannot take it along.
    """

    register_ranges = ((REGISTER_HUMIDITY_EXTRACT_AIR, REGISTER_VOC_SUPPLY_AIR),)

    humidity_extract_air = raw_register(REGISTER_HUMIDITY_EXTRACT_AIR)
    co2_extract_air = raw_register(REGISTER_CO2_EXTRACT_AIR)
    voc_extract_air = raw_register(REGISTER_VOC_EXTRACT_AIR)
    humidity_supply_air = raw_register(REGISTER_HUMIDITY_SUPPLY_AIR)
    co2_supply_air = raw_register(REGISTER_CO2_SUPPLY_AIR)
    voc_supply_air = raw_register(REGISTER_VOC_SUPPLY_AIR)


class ExtractAirQuality(Component):
    """Extract air humidity and CO2 of the ``-F`` and ``-FC`` variants."""

    register_ranges = ((REGISTER_HUMIDITY_EXTRACT_AIR, REGISTER_CO2_EXTRACT_AIR),)

    humidity_extract_air = raw_register(REGISTER_HUMIDITY_EXTRACT_AIR)
    co2_extract_air = raw_register(REGISTER_CO2_EXTRACT_AIR)


class SupplyTemperature(Component):
    """Supply air temperature."""

    register_ranges = ((REGISTER_SUPPLY_AIR_TEMPERATURE, REGISTER_SUPPLY_AIR_TEMPERATURE + 1),)

    supply_air_temperature = _float32(REGISTER_SUPPLY_AIR_TEMPERATURE)


class ControlSettings(Component):
    """Humidity and CO2 control settings; field names match the setting keys."""

    register_ranges = ((REGISTER_HUMIDITY_STARTING_POINT, REGISTER_CO2_MAX_LEVEL),)

    humidity_starting_point = raw_register(REGISTER_HUMIDITY_STARTING_POINT, writable=True)
    humidity_min_level = raw_register(REGISTER_HUMIDITY_MIN_LEVEL, writable=True)
    humidity_max_level = raw_register(REGISTER_HUMIDITY_MAX_LEVEL, writable=True)
    co2_starting_point = raw_register(REGISTER_CO2_STARTING_POINT, writable=True)
    co2_min_level = raw_register(REGISTER_CO2_MIN_LEVEL, writable=True)
    co2_max_level = raw_register(REGISTER_CO2_MAX_LEVEL, writable=True)


class TagValueBlock(Component):
    """Read-only low-word-first unsigned 32-bit value of the selected tag (``40901..40902``)."""

    register_ranges = ((REGISTER_TAG_VALUE_LOW, REGISTER_TAG_VALUE_HIGH),)

    value = _uint32(REGISTER_TAG_VALUE_LOW)


class TagWriteBlock(Component):
    """Write-only staging registers for persistent device settings (``40949..40952``)."""

    register_ranges = ((REGISTER_TAG_WRITE_ID, REGISTER_TAG_WRITE_VALUE_HIGH),)

    tag_id = raw_register(REGISTER_TAG_WRITE_ID, writable=True)
    subindex = raw_register(REGISTER_TAG_WRITE_SUBINDEX, writable=True)
    value_low = raw_register(REGISTER_TAG_WRITE_VALUE_LOW, writable=True)
    value_high = raw_register(REGISTER_TAG_WRITE_VALUE_HIGH, writable=True)


class ScheduleControl(Component):
    """Weekly schedule command, execution status, and result registers (``49000..49002``).

    Kept strictly separate from ``ScheduleSlot`` because ``49003..49010`` are unmapped.
    """

    register_ranges = ((REGISTER_SCHEDULE_COMMAND, REGISTER_SCHEDULE_RESULT),)

    command = raw_register(REGISTER_SCHEDULE_COMMAND, writable=True)
    status = raw_register(REGISTER_SCHEDULE_STATUS)
    result = raw_register(REGISTER_SCHEDULE_RESULT)


class ScheduleSlot(Component):
    """Weekly schedule switchpoint slot registers (``49011..49017``).

    Kept strictly separate from ``ScheduleControl`` because ``49003..49010`` are unmapped.
    """

    register_ranges = ((REGISTER_SCHEDULE_SLOT, REGISTER_SCHEDULE_VALUE_2),)

    slot = raw_register(REGISTER_SCHEDULE_SLOT, writable=True)
    weekday = raw_register(REGISTER_SCHEDULE_WEEKDAY, writable=True)
    hour = raw_register(REGISTER_SCHEDULE_HOUR, writable=True)
    minute = raw_register(REGISTER_SCHEDULE_MINUTE, writable=True)
    mode = raw_register(REGISTER_SCHEDULE_MODE, writable=True)
    value_1 = raw_register(REGISTER_SCHEDULE_VALUE_1, writable=True)
    value_2 = raw_register(REGISTER_SCHEDULE_VALUE_2, writable=True)
