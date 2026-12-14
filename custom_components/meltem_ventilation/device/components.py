"""Meltem register blocks modelled as ``modbus-connection`` components.

Every component pins its ``register_ranges`` to a block measured on the
gateway; change them only with a benchmark. The read-only mode status block is
separate from the write-side mode registers.
"""

from __future__ import annotations

from functools import partial

from modbus_connection.model import Component, float32, raw_register, uint32

from ..const import (
    REGISTER_APP_SETUP_CODE,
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
    REGISTER_FAN_MOTOR_HOURS,
    REGISTER_FILTER_CHANGE_DUE,
    REGISTER_FROST_PROTECTION_ACTIVE,
    REGISTER_GATEWAY_MAC_START,
    REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR,
    REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_MAX_LEVEL,
    REGISTER_HUMIDITY_MIN_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OPERATING_HOURS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_PRODUCT_ID,
    REGISTER_SUPPLY_AIR_FLOW,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_SUPPLY_MODE_STATUS,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
)

# The gateway sends 32-bit values low word first.
_float32 = partial(float32, word_order="little")
_uint32 = partial(uint32, word_order="little")


class Register(Component):
    """One unsigned 16-bit register, placed with ``base_offset``."""

    register_ranges = ((0, 0),)

    value = raw_register(0)


class WritableRegister(Component):
    """One unsigned 16-bit holding register supporting single-register reads and writes."""

    register_ranges = ((0, 0),)

    value = raw_register(0, writable=True)


class GatewayMac(Component):
    """Ethernet MAC address reported by the gateway as three holding registers."""

    register_ranges = ((REGISTER_GATEWAY_MAC_START, REGISTER_GATEWAY_MAC_START + 2),)

    word_1 = raw_register(REGISTER_GATEWAY_MAC_START)
    word_2 = raw_register(REGISTER_GATEWAY_MAC_START + 1)
    word_3 = raw_register(REGISTER_GATEWAY_MAC_START + 2)


class GatewayUptime(Component):
    """32-bit gateway uptime in seconds, with the low word at the lower address."""

    register_ranges = ((REGISTER_GATEWAY_UPTIME, REGISTER_GATEWAY_UPTIME + 1),)

    uptime = _uint32(REGISTER_GATEWAY_UPTIME)


class GatewayUtcClock(Component):
    """UTC clock as low-word-first Unix epoch seconds."""

    register_ranges = ((REGISTER_GATEWAY_UTC_CLOCK, REGISTER_GATEWAY_UTC_CLOCK + 1),)

    value = _uint32(REGISTER_GATEWAY_UTC_CLOCK)


class GatewayRfStatistics(Component):
    """Hourly RF counters and low-word-first load percentages."""

    register_ranges = (
        (REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR, REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR + 1),
    )

    messages_current_hour = raw_register(REGISTER_GATEWAY_RF_MESSAGES_CURRENT_HOUR)
    messages_previous_hour = raw_register(REGISTER_GATEWAY_RF_MESSAGES_PREVIOUS_HOUR)
    load_current_hour = _float32(REGISTER_GATEWAY_RF_LOAD_CURRENT_HOUR)
    load_previous_hour = _float32(REGISTER_GATEWAY_RF_LOAD_PREVIOUS_HOUR)


class FanMotorHours(Component):
    """Fan motor operating hours, separate from device operating hours."""

    register_ranges = ((REGISTER_FAN_MOTOR_HOURS, REGISTER_FAN_MOTOR_HOURS + 1),)

    value = _uint32(REGISTER_FAN_MOTOR_HOURS)


class Airflow(Component):
    """Measured extract and supply airflow."""

    register_ranges = ((REGISTER_EXTRACT_AIR_FLOW, REGISTER_SUPPLY_AIR_FLOW),)

    extract_air_flow = raw_register(REGISTER_EXTRACT_AIR_FLOW)
    supply_air_flow = raw_register(REGISTER_SUPPLY_AIR_FLOW)


class ModeBlock(Component):
    """Write-side mode, airflow targets, and intensive shadow registers."""

    register_ranges = ((REGISTER_MODE, REGISTER_PRESET_VALUE),)

    mode = raw_register(REGISTER_MODE, writable=True)
    current_level = raw_register(REGISTER_CURRENT_LEVEL, writable=True)
    extract_target_level = raw_register(REGISTER_EXTRACT_AIR_TARGET_LEVEL, writable=True)
    preset_mode = raw_register(REGISTER_PRESET_MODE, writable=True)
    preset_value = raw_register(REGISTER_PRESET_VALUE, writable=True)


class ModeStatus(Component):
    """Read-only current mode and supply/extract targets."""

    register_ranges = ((REGISTER_MODE_STATUS, REGISTER_EXTRACT_MODE_STATUS),)

    mode = raw_register(REGISTER_MODE_STATUS)
    current_level = raw_register(REGISTER_SUPPLY_MODE_STATUS)
    extract_target_level = raw_register(REGISTER_EXTRACT_MODE_STATUS)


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


class SupplyAirQuality(Component):
    """Supply air humidity, the only supply-air sensor of ``-F`` and ``-FC``."""

    register_ranges = ((REGISTER_HUMIDITY_SUPPLY_AIR, REGISTER_HUMIDITY_SUPPLY_AIR),)

    humidity_supply_air = raw_register(REGISTER_HUMIDITY_SUPPLY_AIR)


class SupplyTemperature(Component):
    """Supply air temperature."""

    register_ranges = ((REGISTER_SUPPLY_AIR_TEMPERATURE, REGISTER_SUPPLY_AIR_TEMPERATURE + 1),)

    supply_air_temperature = _float32(REGISTER_SUPPLY_AIR_TEMPERATURE)


class OperatingHours(Component):
    """Operating hours counter."""

    register_ranges = ((REGISTER_OPERATING_HOURS, REGISTER_OPERATING_HOURS + 1),)

    operating_hours = _uint32(REGISTER_OPERATING_HOURS)


class ControlSettings(Component):
    """Humidity and CO2 control settings; field names match the setting keys."""

    register_ranges = ((REGISTER_HUMIDITY_STARTING_POINT, REGISTER_CO2_MAX_LEVEL),)

    humidity_starting_point = raw_register(REGISTER_HUMIDITY_STARTING_POINT, writable=True)
    humidity_min_level = raw_register(REGISTER_HUMIDITY_MIN_LEVEL, writable=True)
    humidity_max_level = raw_register(REGISTER_HUMIDITY_MAX_LEVEL, writable=True)
    co2_starting_point = raw_register(REGISTER_CO2_STARTING_POINT, writable=True)
    co2_min_level = raw_register(REGISTER_CO2_MIN_LEVEL, writable=True)
    co2_max_level = raw_register(REGISTER_CO2_MAX_LEVEL, writable=True)


class ProductId(Component):
    """Product identifier, read once while setting a unit up."""

    register_ranges = ((REGISTER_PRODUCT_ID, REGISTER_PRODUCT_ID + 1),)

    product_id = _uint32(REGISTER_PRODUCT_ID)


class AppSetupCode(Component):
    """Two low-word-first registers that carry the DataMatrix R-code."""

    register_ranges = ((REGISTER_APP_SETUP_CODE, REGISTER_APP_SETUP_CODE + 1),)

    low_word = raw_register(REGISTER_APP_SETUP_CODE)
    high_word = raw_register(REGISTER_APP_SETUP_CODE + 1)
