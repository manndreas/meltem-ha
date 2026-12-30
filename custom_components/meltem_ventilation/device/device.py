"""Device objects that group the Meltem components per Modbus unit."""

from __future__ import annotations

from math import isfinite
from typing import Literal

from modbus_connection import ModbusProtocolError, ModbusUnit
from modbus_connection.model import Device, ManualComponent, raw_register

from ..coercion import is_strict_int
from ..const import (
    ALLOWED_USER_TAG_IDS,
    EXTERNAL_INPUT_REGISTERS,
    REGISTER_APP_SETUP_CODE,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_DAYS_UNTIL_FILTER_CHANGE,
    REGISTER_DEVICE_FAULT,
    REGISTER_FAN_MOTOR_HOURS,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_OPERATING_HOURS,
    REGISTER_PRODUCT_ID,
    REGISTER_RF_SIGNAL_STRENGTH,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_WRITE_STATUS,
    REGISTER_VALUE_ERROR_STATUS,
    REGISTER_VOC_SUPPLY_AIR,
)
from ..models import GatewayRfStatistics
from .components import (
    Airflow,
    AirQuality,
    Command,
    ControlSettings,
    ExtractAirQuality,
    GatewayMac,
    GatewayRfStatisticsBlock,
    ModeBlock,
    ModeStatus,
    Register,
    RfStatus,
    ScheduleControl,
    ScheduleSlot,
    SignedRegister,
    Status,
    SupplyTemperature,
    TagValueBlock,
    TagWriteBlock,
    Temperatures,
    Uint32Register,
    WritableRegister,
)

__all__ = [
    "MeltemGateway",
    "MeltemProbe",
    "MeltemRoomDevice",
]

_MAX_NODE_ADDRESS_READ = 125


def _valid_rf_load(value: float | None) -> float | None:
    """Return a finite 0..100 RF load percentage, canonicalizing -0.0 to 0.0."""

    if value is None or not isfinite(value) or not 0 <= value <= 100:
        return None
    return value + 0.0


async def _async_read_app_setup_code(register: Uint32Register) -> str | None:
    """Read the six-digit DataMatrix code from the two identity registers."""

    await register.async_update()
    value = register.value
    if value is None or not 1 <= value <= 0xFFFFFF:
        return None
    return f"R{value:06X}"


class MeltemRoomDevice(Device):
    """One ventilation unit behind the gateway."""

    def __init__(
        self,
        unit: ModbusUnit,
        *,
        exhaust_temperature_only: bool,
        has_co2: bool,
    ) -> None:
        super().__init__(unit)
        self.airflow = Airflow(unit)
        self.temperatures = Temperatures(unit)
        if exhaust_temperature_only:
            # Plain units only expose the exhaust temperature (unit matrix).
            self.temperatures.restrict_fields(("exhaust_temperature",))
        self.supply_temperature = SupplyTemperature(unit)
        # Only the O/VOC-AUL profile reads the merged block. -F and -FC read
        # just the registers of their sensors, since an M-WRG-S/Z-T-F refused
        # the merged block (HW-10).
        self.air_quality = AirQuality(unit)
        self.extract_air_quality = ExtractAirQuality(unit)
        if not has_co2:
            self.extract_air_quality.restrict_fields(("humidity_extract_air",))
        self.supply_air_quality = Register(unit, base_offset=REGISTER_HUMIDITY_SUPPLY_AIR)
        self.status = Status(unit)
        self.days_until_filter_change = Register(
            unit, base_offset=REGISTER_DAYS_UNTIL_FILTER_CHANGE
        )
        self.operating_hours = Uint32Register(unit, base_offset=REGISTER_OPERATING_HOURS)
        self.fan_motor_hours = Uint32Register(unit, base_offset=REGISTER_FAN_MOTOR_HOURS)
        self.software_version = Register(unit, base_offset=REGISTER_SOFTWARE_VERSION)
        self.app_setup_code = Uint32Register(unit, base_offset=REGISTER_APP_SETUP_CODE)
        self.control_settings = ControlSettings(unit)
        if not has_co2:
            # -F units have no CO2 sensor, so avoid reading 42003..42005.
            self.control_settings.restrict_fields(
                (
                    "humidity_starting_point",
                    "humidity_min_level",
                    "humidity_max_level",
                )
            )
        self.rf_status = RfStatus(unit)
        self.device_fault = Register(unit, base_offset=REGISTER_DEVICE_FAULT)
        self.value_error_status = Register(unit, base_offset=REGISTER_VALUE_ERROR_STATUS)
        self.rf_signal_strength = SignedRegister(unit, base_offset=REGISTER_RF_SIGNAL_STRENGTH)
        self.mode = ModeBlock(unit)
        # Single-register read of the set-side balanced target, only used to
        # confirm a recent airflow write; the five-register block stays unread.
        self.current_level_readback = Register(unit, base_offset=REGISTER_CURRENT_LEVEL)
        self.mode_status = ModeStatus(unit)
        self.command = Command(unit)
        self.schedule_control = ScheduleControl(unit)
        self.schedule_slot = ScheduleSlot(unit)
        # Raw tag components stay private so callers cannot bypass the user-tag allowlist.
        self._tag_read_selector = WritableRegister(unit, base_offset=REGISTER_TAG_READ_SELECTOR)
        self._tag_value = TagValueBlock(unit)
        self._tag_write = TagWriteBlock(unit)
        self._tag_write_status = Register(unit, base_offset=REGISTER_TAG_WRITE_STATUS)
        self._external_inputs: dict[str, WritableRegister] = {
            key: WritableRegister(unit, base_offset=address)
            for key, address in EXTERNAL_INPUT_REGISTERS.items()
        }

    def external_input(self, key: str) -> WritableRegister:
        """Return the single-register component for one external-input setting."""

        return self._external_inputs[key]

    async def async_select_tag_read(self, tag_id: int) -> None:
        """Select one allowlisted user setting tag in ``40911`` for reading."""

        if not is_strict_int(tag_id) or tag_id not in ALLOWED_USER_TAG_IDS:
            raise ValueError(f"Tag ID {tag_id!r} is not in the user setting allowlist")
        await self._tag_read_selector.write("value", tag_id)

    async def async_read_tag_value(self) -> int | None:
        """Read the 32-bit unsigned value of the selected tag from ``40901..40902``."""

        await self._tag_value.async_update()
        return int(self._tag_value.value) if self._tag_value.value is not None else None

    async def async_write_tag_field(
        self,
        field_name: Literal["tag_id", "subindex", "value_low", "value_high"],
        value: int,
    ) -> None:
        """Write one register of the ``40949..40952`` tag-write staging block."""

        if field_name == "tag_id" and (
            not is_strict_int(value) or value not in ALLOWED_USER_TAG_IDS
        ):
            raise ValueError(f"Tag ID {value!r} is not in the user setting allowlist")
        await self._tag_write.write(field_name, value)

    async def async_read_tag_write_status(self) -> int | None:
        """Read the tag-write commit status register ``40954``."""

        await self._tag_write_status.async_update()
        return (
            int(self._tag_write_status.value) if self._tag_write_status.value is not None else None
        )

    async def async_read_app_setup_code(self) -> str | None:
        """Read the six-digit DataMatrix code from the two identity registers."""

        return await _async_read_app_setup_code(self.app_setup_code)


class MeltemProbe(Device):
    """The minimal register set read while setting a unit up."""

    def __init__(self, unit: ModbusUnit) -> None:
        super().__init__(unit)
        self.product_id = Uint32Register(unit, base_offset=REGISTER_PRODUCT_ID)
        self.humidity_extract_air = Register(unit, base_offset=REGISTER_HUMIDITY_EXTRACT_AIR)
        self.humidity_supply_air = Register(unit, base_offset=REGISTER_HUMIDITY_SUPPLY_AIR)
        self.co2_extract_air = Register(unit, base_offset=REGISTER_CO2_EXTRACT_AIR)
        self.voc_supply_air = Register(unit, base_offset=REGISTER_VOC_SUPPLY_AIR)
        self.app_setup_code = Uint32Register(unit, base_offset=REGISTER_APP_SETUP_CODE)

    async def async_read_app_setup_code(self) -> str | None:
        """Read the six-digit DataMatrix code during setup discovery."""

        return await _async_read_app_setup_code(self.app_setup_code)


class MeltemGateway(Device):
    """The bridge registers the gateway serves on its own unit ID."""

    def __init__(self, unit: ModbusUnit) -> None:
        super().__init__(unit)
        self.node_count = Register(unit, base_offset=REGISTER_GATEWAY_NUMBER_OF_NODES)
        self.mac = GatewayMac(unit)
        self.uptime = Uint32Register(unit, base_offset=REGISTER_GATEWAY_UPTIME)
        self.utc_clock = Uint32Register(unit, base_offset=REGISTER_GATEWAY_UTC_CLOCK)
        self.rf_statistics = GatewayRfStatisticsBlock(unit)

    async def async_read_rf_statistics(self) -> GatewayRfStatistics:
        """Read RF statistics without rescaling the reported percentages."""

        await self.rf_statistics.async_update()
        current = self.rf_statistics.messages_current_hour
        previous = self.rf_statistics.messages_previous_hour
        if current is None or previous is None:
            raise ModbusProtocolError("The gateway RF counters returned no value")
        return GatewayRfStatistics(
            messages_current_hour=current,
            messages_previous_hour=previous,
            load_current_hour=_valid_rf_load(self.rf_statistics.load_current_hour),
            load_previous_hour=_valid_rf_load(self.rf_statistics.load_previous_hour),
        )

    async def async_read_mac(self) -> str:
        """Read and decode the gateway's six-byte Ethernet MAC address."""

        await self.mac.async_update()
        word_1 = self.mac.word_1
        word_2 = self.mac.word_2
        word_3 = self.mac.word_3
        if word_1 is None or word_2 is None or word_3 is None:
            raise ModbusProtocolError("The gateway MAC registers returned no value")
        octets = (
            word_1 >> 8,
            word_1 & 0xFF,
            word_2 >> 8,
            word_2 & 0xFF,
            word_3 >> 8,
            word_3 & 0xFF,
        )
        if not any(octets) or all(octet == 0xFF for octet in octets) or octets[0] & 1:
            raise ModbusProtocolError("The gateway returned an invalid Ethernet MAC address")
        return ":".join(f"{octet:02x}" for octet in octets)

    async def async_read_uptime(self) -> int:
        """Read the 32-bit gateway uptime counter in seconds."""

        await self.uptime.async_update()
        value = self.uptime.value
        if value is None:
            raise ModbusProtocolError("The gateway uptime register returned no value")
        return value

    async def async_read_node_count(self) -> int:
        """Read how many units the gateway is configured for."""

        await self.node_count.async_update()
        value = self.node_count.value
        if value is None:
            raise ModbusProtocolError("The gateway node count register returned no value")
        return value

    async def async_read_utc_clock(self) -> int:
        """Read the gateway's UTC clock as Unix epoch seconds."""

        await self.utc_clock.async_update()
        value = self.utc_clock.value
        if value is None or value in {0, 0xFFFFFFFF}:
            raise ModbusProtocolError("The gateway UTC clock returned no valid time")
        return value

    async def async_read_node_addresses(self, count: int) -> list[int]:
        """Read the configured unit addresses in one block."""

        if count == 0:
            return []
        if not 1 <= count <= _MAX_NODE_ADDRESS_READ:
            raise ValueError(
                f"Node address count must be between 0 and {_MAX_NODE_ADDRESS_READ}, got {count}"
            )
        first = REGISTER_GATEWAY_NODE_ADDRESS_1
        block = ManualComponent(self.modbus_unit, holding_ranges=((first, first + count - 1),))
        keys = [str(index) for index in range(count)]
        for index, key in enumerate(keys):
            block.add(key, raw_register(first + index))
        values = await block.async_update()
        addresses: list[int] = []
        for key in keys:
            value = values.get(key)
            if value is None:
                raise ModbusProtocolError("The gateway node address block returned no value")
            addresses.append(int(value))
        return addresses
