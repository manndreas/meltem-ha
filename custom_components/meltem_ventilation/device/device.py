"""Device objects that group the Meltem components per Modbus unit."""

from __future__ import annotations

from datetime import date
from math import isfinite
from typing import Literal

from modbus_connection import ModbusProtocolError, ModbusUnit
from modbus_connection.model import Device, ManualComponent, raw_register

from ..coercion import is_strict_int
from ..const import (
    ALLOWED_GATEWAY_DST_TYPES,
    ALLOWED_USER_TAG_IDS,
    BINDING_COMMAND_ABORT,
    BINDING_COMMAND_BROADCAST_BASE,
    BINDING_COMMAND_P2P_BASE,
    EXTERNAL_INPUT_REGISTERS,
    GATEWAY_SOFT_RESET_CODE,
    MAX_GATEWAY_TZ_OFFSET_MINUTES,
    MAX_UNIT_SLAVE,
    MIN_GATEWAY_TZ_OFFSET_MINUTES,
    MIN_UNIT_SLAVE,
    READ_ONLY_DIAGNOSTIC_TAG_IDS,
    REGISTER_APP_SETUP_CODE,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CURRENT_LEVEL,
    REGISTER_DAYS_UNTIL_FILTER_CHANGE,
    REGISTER_DEVICE_FAULT,
    REGISTER_FAN_MOTOR_HOURS,
    REGISTER_GATEWAY_BINDING_STATUS,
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
    REGISTER_UNIT_RECEIVED_PRODUCT_ID,
    REGISTER_UNIT_SOFTWARE_BUILD_DATE,
    REGISTER_VALUE_ERROR_STATUS,
    REGISTER_VOC_SUPPLY_AIR,
)
from ..models import GatewayClockStatus, GatewayIdentityInfo, GatewayRfStatistics
from .components import (
    Airflow,
    AirQuality,
    Command,
    ControlSettings,
    ExtractAirQuality,
    GatewayBinding,
    GatewayClockStatusBlock,
    GatewayIdentity,
    GatewayMac,
    GatewayRfStatisticsBlock,
    GatewaySoftReset,
    GatewayTimeSettings,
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
_MIN_BUILD_YEAR = 1970
_MAX_BUILD_YEAR = 2199


def _valid_rf_load(value: float | None) -> float | None:
    """Return a finite 0..100 RF load percentage, canonicalizing -0.0 to 0.0."""

    if value is None or not isfinite(value) or not 0 <= value <= 100:
        return None
    return value + 0.0


def _decode_build_date(raw: int | None) -> str | None:
    """Decode a ``U32`` LE Meltem firmware build date (``w0=year, w1&0xFF=month, w1>>8=day``)."""

    if raw is None or raw in {0, 0xFFFFFFFF}:
        return None
    year = raw & 0xFFFF
    month = (raw >> 16) & 0xFF
    day = (raw >> 24) & 0xFF
    if not _MIN_BUILD_YEAR <= year <= _MAX_BUILD_YEAR:
        return None
    try:
        return date(year, month, day).isoformat()
    except ValueError:
        return None


def _decode_product_name(words: tuple[int | None, ...]) -> str | None:
    """Decode big-endian ASCII words, truncating at the first NUL byte."""

    raw_bytes = bytearray()
    for word in words:
        if word is None:
            continue
        raw_bytes.append((word >> 8) & 0xFF)
        raw_bytes.append(word & 0xFF)
    truncated = bytes(raw_bytes).split(b"\x00", 1)[0]
    cleaned = "".join(chr(byte) for byte in truncated if 0x20 <= byte <= 0x7E).strip()
    return cleaned or None


def _validate_uint32(value: int, *, label: str, redact: bool = False) -> int:
    if not is_strict_int(value) or not 0 <= value <= 0xFFFFFFFF:
        if redact:
            raise ValueError(f"{label} must be an unsigned 32-bit integer")
        raise ValueError(f"{label} must be an unsigned 32-bit integer, got {value!r}")
    return value


def _validate_unit_slave(slave: int) -> int:
    if not is_strict_int(slave) or not MIN_UNIT_SLAVE <= slave <= MAX_UNIT_SLAVE:
        raise ValueError(
            f"Unit Modbus address must be between {MIN_UNIT_SLAVE} and {MAX_UNIT_SLAVE}, "
            f"got {slave!r}"
        )
    return slave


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
        self.software_build_date = Uint32Register(
            unit, base_offset=REGISTER_UNIT_SOFTWARE_BUILD_DATE
        )
        self.received_product_id = Uint32Register(
            unit, base_offset=REGISTER_UNIT_RECEIVED_PRODUCT_ID
        )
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

    async def async_select_diagnostic_tag_read(self, tag_id: int) -> None:
        """Select one read-only diagnostic tag in ``40911`` for reading."""

        if not is_strict_int(tag_id) or tag_id not in READ_ONLY_DIAGNOSTIC_TAG_IDS:
            raise ValueError(f"Tag ID {tag_id!r} is not in the read-only diagnostic tag allowlist")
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

    async def async_read_software_build_date(self) -> str | None:
        """Read and decode the unit's firmware build date from ``40009..40010``."""

        await self.software_build_date.async_update()
        return _decode_build_date(self.software_build_date.value)

    async def async_read_received_product_id(self) -> int | None:
        """Read the unit's RF-received product ID from ``40021..40022``."""

        await self.received_product_id.async_update()
        value = self.received_product_id.value
        if value is None or value in {0, 0xFFFFFFFF}:
            return None
        return int(value)

    async def async_read_software_version(self) -> int | None:
        """Read the unit's firmware version from ``40004``."""

        await self.software_version.async_update()
        value = self.software_version.value
        if value is None or value in {0, 0xFFFF}:
            return None
        return int(value)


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
        self.identity = GatewayIdentity(unit)
        self.mac = GatewayMac(unit)
        self.uptime = Uint32Register(unit, base_offset=REGISTER_GATEWAY_UPTIME)
        self.utc_clock = Uint32Register(unit, base_offset=REGISTER_GATEWAY_UTC_CLOCK)
        self.clock_status = GatewayClockStatusBlock(unit)
        self.time_settings = GatewayTimeSettings(unit)
        self.rf_statistics = GatewayRfStatisticsBlock(unit)
        self.binding = GatewayBinding(unit)
        self.binding_status = Register(unit, base_offset=REGISTER_GATEWAY_BINDING_STATUS)
        self._soft_reset = GatewaySoftReset(unit)

    async def async_read_identity(self) -> GatewayIdentityInfo:
        """Read the gateway's product ID, firmware version, OEM number, build date, and name."""

        await self.identity.async_update()
        product_id = self.identity.product_id
        sw_version = self.identity.software_version
        oem_number = self.identity.oem_number
        name_words = (
            self.identity.name_0,
            self.identity.name_1,
            self.identity.name_2,
            self.identity.name_3,
            self.identity.name_4,
            self.identity.name_5,
            self.identity.name_6,
            self.identity.name_7,
            self.identity.name_8,
            self.identity.name_9,
        )
        return GatewayIdentityInfo(
            product_id=(
                None if product_id is None or product_id in {0, 0xFFFFFFFF} else int(product_id)
            ),
            software_version=(
                None if sw_version is None or sw_version == 0xFFFF else int(sw_version)
            ),
            oem_number=None if oem_number is None or oem_number == 0xFFFF else int(oem_number),
            software_build_date=_decode_build_date(self.identity.software_build_date),
            product_name=_decode_product_name(name_words),
        )

    async def async_read_clock_status(self) -> GatewayClockStatus:
        """Read UTC/local clock, uptime, DST mode, and signed timezone offset in one block."""

        await self.clock_status.async_update()
        dst_type = self.clock_status.dst_type
        tz_offset = self.clock_status.tz_offset_minutes
        if dst_type is None or tz_offset is None:
            raise ModbusProtocolError("The gateway clock status registers returned no value")
        utc_raw = self.clock_status.utc_clock
        utc_timestamp = None if utc_raw is None or utc_raw in {0, 0xFFFFFFFF} else int(utc_raw)
        local_raw = self.clock_status.local_clock
        local_timestamp = (
            None
            if utc_timestamp is None or local_raw is None or local_raw in {0, 0xFFFFFFFF}
            else int(local_raw)
        )
        uptime_raw = self.clock_status.uptime
        uptime_seconds = None if uptime_raw is None or uptime_raw == 0xFFFFFFFF else int(uptime_raw)
        return GatewayClockStatus(
            utc_timestamp=utc_timestamp,
            local_timestamp=local_timestamp,
            uptime_seconds=uptime_seconds,
            dst_type=int(dst_type),
            tz_offset_minutes=int(tz_offset),
        )

    async def async_write_time_settings(self, dst_type: int, tz_offset_minutes: int) -> None:
        """Write the gateway's DST mode (``41021``) and signed timezone offset (``41022``)."""

        if not is_strict_int(dst_type) or dst_type not in ALLOWED_GATEWAY_DST_TYPES:
            raise ValueError(f"Unsupported gateway DST type: {dst_type!r}")
        if not is_strict_int(tz_offset_minutes) or not (
            MIN_GATEWAY_TZ_OFFSET_MINUTES <= tz_offset_minutes <= MAX_GATEWAY_TZ_OFFSET_MINUTES
        ):
            raise ValueError(
                f"Gateway timezone offset must be between {MIN_GATEWAY_TZ_OFFSET_MINUTES} and "
                f"{MAX_GATEWAY_TZ_OFFSET_MINUTES} minutes, got {tz_offset_minutes!r}"
            )
        await self.time_settings.write("dst_type", dst_type)
        await self.time_settings.write("tz_offset_minutes", tz_offset_minutes)

    async def async_soft_reboot(self) -> None:
        """Trigger a non-destructive gateway soft-reboot via ``41107 = 12345``."""

        await self._soft_reset.write("reset_code", GATEWAY_SOFT_RESET_CODE)

    async def async_abort_binding(self) -> None:
        """Send ``ABORT`` (``0x00C8``) to the gateway binding command register ``43004``."""

        await self.binding.write("binding_command", BINDING_COMMAND_ABORT)

    async def async_write_binding_product_id(self, product_id: int) -> None:
        """Stage a 32-bit little-endian product ID in ``43000..43001`` via ``FC 0x06``."""

        validated = _validate_uint32(product_id, label="Binding product ID")
        await self.binding.write("product_id_low", validated & 0xFFFF)
        await self.binding.write("product_id_high", (validated >> 16) & 0xFFFF)

    async def async_write_binding_serial(self, serial: int) -> None:
        """Stage a 32-bit little-endian serial number in ``43002..43003`` via ``FC 0x06``."""

        validated = _validate_uint32(serial, label="Binding serial", redact=True)
        await self.binding.write("serial_low", validated & 0xFFFF)
        await self.binding.write("serial_high", (validated >> 16) & 0xFFFF)

    async def async_create_node(self, slave: int) -> None:
        """Allocate an unbound virtual node at ``slave`` (``2..16``) via ``43005``."""

        await self.binding.write("create_node", _validate_unit_slave(slave))

    async def async_start_binding(self, slave: int, *, mode: Literal["p2p", "broadcast"]) -> None:
        """Start P2P or broadcast RF binding on ``slave`` via ``43004``."""

        validated = _validate_unit_slave(slave)
        if mode == "p2p":
            base = BINDING_COMMAND_P2P_BASE
        elif mode == "broadcast":
            base = BINDING_COMMAND_BROADCAST_BASE
        else:
            raise ValueError(f"Unsupported binding mode: {mode!r}")
        await self.binding.write("binding_command", (validated << 8) | base)

    async def async_remove_node(self, slave: int) -> None:
        """Remove a virtual RF node at ``slave`` (``2..16``) via ``43399``."""

        await self.binding.write("remove_node", _validate_unit_slave(slave))

    async def async_read_binding_status(self) -> int:
        """Read the gateway's current RF binding state from ``43900``."""

        await self.binding_status.async_update()
        value = self.binding_status.value
        if value is None:
            raise ModbusProtocolError("The gateway binding status register returned no value")
        return int(value)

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
