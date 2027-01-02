"""Unit tests for gateway identity/clock/binding components, QR codec, DST, and pairing runner."""

from __future__ import annotations

import asyncio
from datetime import UTC, datetime, timedelta
from types import SimpleNamespace
from typing import Any, cast
from unittest.mock import AsyncMock

import pytest
from modbus_connection import (
    AcknowledgeError,
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusProtocolError,
    ModbusTimeoutError,
    ModbusUnit,
)
from modbus_connection.mock import MockModbusConnection, WriteEvent

from custom_components.meltem_ventilation import gateway_pairing as gp
from custom_components.meltem_ventilation.const import (
    BINDING_COMMAND_ABORT,
    BINDING_COMMAND_BROADCAST_BASE,
    BINDING_COMMAND_P2P_BASE,
    GATEWAY_DST_TYPE_EU,
    GATEWAY_DST_TYPE_NONE,
    GATEWAY_SOFT_RESET_CODE,
    PRODUCT_ID_GATEWAY_BRDG,
    PRODUCT_ID_M_WRG_II,
    PRODUCT_ID_M_WRG_S,
    REGISTER_APP_SETUP_CODE,
    REGISTER_GATEWAY_BINDING_COMMAND,
    REGISTER_GATEWAY_BINDING_PRODUCT_ID,
    REGISTER_GATEWAY_BINDING_SERIAL,
    REGISTER_GATEWAY_BINDING_STATUS,
    REGISTER_GATEWAY_CREATE_NODE,
    REGISTER_GATEWAY_DST_TYPE,
    REGISTER_GATEWAY_LOCAL_CLOCK,
    REGISTER_GATEWAY_OEM_NUMBER,
    REGISTER_GATEWAY_PRODUCT_ID,
    REGISTER_GATEWAY_PRODUCT_NAME,
    REGISTER_GATEWAY_REMOVE_NODE,
    REGISTER_GATEWAY_SOFT_RESET,
    REGISTER_GATEWAY_SOFTWARE_BUILD_DATE,
    REGISTER_GATEWAY_SOFTWARE_VERSION,
    REGISTER_GATEWAY_TZ_OFFSET,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_UNIT_RECEIVED_PRODUCT_ID,
    REGISTER_UNIT_SOFTWARE_BUILD_DATE,
    TAG_ID_AVAILABLE_SENSORS,
)
from custom_components.meltem_ventilation.device import (
    MeltemGateway,
    MeltemRoomDevice,
    PolicyUnit,
    TransportPolicy,
)
from custom_components.meltem_ventilation.device.components import (
    GatewaySoftReset,
    GatewayTimeSettings,
)
from custom_components.meltem_ventilation.gateway_pairing import (
    BINDING_STATUS_COMPLETED,
    BINDING_STATUS_IN_PROGRESS,
    BINDING_STATUS_NO_ANSWER,
    GatewayPairingRunner,
    PairingCodeError,
    PairingMode,
    PairingSnapshot,
    PairingStateError,
    ParsedPairingCode,
    evaluate_gateway_clock,
    parse_pairing_code,
    resolve_gateway_time_settings,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    detect_slave_details,
)
from custom_components.meltem_ventilation.models import (
    GatewayClockStatus,
    GatewayIdentityInfo,
    RoomConfig,
    UnitProbeResult,
)


def _encode_ascii_words(text: bytes, total_words: int = 10) -> list[int]:
    padded = text.ljust(total_words * 2, b"\x00")[: total_words * 2]
    return [(padded[i] << 8) | padded[i + 1] for i in range(0, len(padded), 2)]


def _u32_words(value: int) -> list[int]:
    return [value & 0xFFFF, (value >> 16) & 0xFFFF]


def _encode_build_date(year: int, month: int, day: int) -> list[int]:
    return [year, (day << 8) | month]


def _to_u16_signed(value: int) -> int:
    return value & 0xFFFF


# ---------------------------------------------------------------------------
#  Gateway & unit components / MeltemModbusClient wrappers
# ---------------------------------------------------------------------------


class TestGatewayAndUnitComponents:
    async def test_gateway_identity_decoding_and_truncation(self) -> None:
        link = MockModbusConnection()
        gw_unit = link.for_unit(1)
        # Include garbage bytes AFTER the first NUL byte to confirm first-NUL truncation.
        raw_name = b"BRDG-02EM23\x00GARBAGE!"
        gw_unit.holding.update(
            {
                REGISTER_GATEWAY_PRODUCT_ID: _u32_words(PRODUCT_ID_GATEWAY_BRDG),
                REGISTER_GATEWAY_SOFTWARE_VERSION: 65332,
                REGISTER_GATEWAY_OEM_NUMBER: 0x006B,
                REGISTER_GATEWAY_SOFTWARE_BUILD_DATE: _encode_build_date(2023, 10, 18),
                REGISTER_GATEWAY_PRODUCT_NAME: _encode_ascii_words(raw_name),
            }
        )
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")
        info = await client.async_read_gateway_identity()

        assert info == GatewayIdentityInfo(
            product_id=PRODUCT_ID_GATEWAY_BRDG,
            software_version=65332,
            oem_number=0x006B,
            software_build_date="2023-10-18",
            product_name="BRDG-02EM23",
        )

    async def test_gateway_identity_handles_unset_and_invalid_values(self) -> None:
        link = MockModbusConnection()
        gw_unit = link.for_unit(1)
        gw_unit.holding.update(
            {
                REGISTER_GATEWAY_PRODUCT_ID: [0xFFFF, 0xFFFF],
                REGISTER_GATEWAY_SOFTWARE_VERSION: 0xFFFF,
                REGISTER_GATEWAY_OEM_NUMBER: 0xFFFF,
                REGISTER_GATEWAY_SOFTWARE_BUILD_DATE: [0xFFFF, 0xFFFF],
                REGISTER_GATEWAY_PRODUCT_NAME: _encode_ascii_words(b"\x01\x02\x7f\x00ABC"),
            }
        )
        gateway = MeltemGateway(gw_unit)
        info = await gateway.async_read_identity()
        assert info == GatewayIdentityInfo(
            product_id=None,
            software_version=None,
            oem_number=None,
            software_build_date=None,
            product_name=None,
        )

        # Invalid calendar dates (e.g. Feb 30 or year 1900) also decode to None.
        gw_unit.holding[REGISTER_GATEWAY_SOFTWARE_BUILD_DATE] = _encode_build_date(2023, 2, 30)
        assert (await gateway.async_read_identity()).software_build_date is None
        gw_unit.holding[REGISTER_GATEWAY_SOFTWARE_BUILD_DATE] = _encode_build_date(1900, 1, 1)
        assert (await gateway.async_read_identity()).software_build_date is None
        gw_unit.holding[REGISTER_GATEWAY_SOFTWARE_BUILD_DATE] = [0, 0]
        assert (await gateway.async_read_identity()).software_build_date is None

    async def test_gateway_clock_status_and_signed_time_settings(self) -> None:
        link = MockModbusConnection()
        gw_unit = link.for_unit(1)
        writes: list[WriteEvent] = []
        gw_unit.on_write(writes.append)

        # Case 1: UTC == 0 ("No NTP") returns utc_timestamp=None cleanly without raising.
        gw_unit.holding.update(
            {
                REGISTER_GATEWAY_UTC_CLOCK: [0, 0],
                REGISTER_GATEWAY_LOCAL_CLOCK: [3600, 0],
                REGISTER_GATEWAY_UPTIME: [42, 0],
                REGISTER_GATEWAY_DST_TYPE: GATEWAY_DST_TYPE_NONE,
                REGISTER_GATEWAY_TZ_OFFSET: _to_u16_signed(-300),
            }
        )
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")
        no_ntp = await client.async_read_gateway_clock_status()
        assert no_ntp == GatewayClockStatus(
            utc_timestamp=None,
            local_timestamp=None,
            uptime_seconds=42,
            dst_type=0,
            tz_offset_minutes=-300,
        )

        # Case 2: Valid NTP timestamps + positive offset.
        utc_ts = 1_760_000_000
        local_ts = utc_ts + 7200
        gw_unit.holding.update(
            {
                REGISTER_GATEWAY_UTC_CLOCK: _u32_words(utc_ts),
                REGISTER_GATEWAY_LOCAL_CLOCK: _u32_words(local_ts),
                REGISTER_GATEWAY_UPTIME: [0xFFFF, 0xFFFF],
                REGISTER_GATEWAY_DST_TYPE: GATEWAY_DST_TYPE_EU,
                REGISTER_GATEWAY_TZ_OFFSET: 60,
            }
        )
        synced = await client.async_read_gateway_clock_status()
        assert synced == GatewayClockStatus(
            utc_timestamp=utc_ts,
            local_timestamp=local_ts,
            uptime_seconds=None,
            dst_type=4,
            tz_offset_minutes=60,
        )

        # Write negative signed TZ offset and EU DST via FC 0x06.
        await client.async_write_gateway_time_settings(GATEWAY_DST_TYPE_NONE, -300)
        assert [(w.address, list(w.values)) for w in writes] == [
            (REGISTER_GATEWAY_DST_TYPE, [0]),
            (REGISTER_GATEWAY_TZ_OFFSET, [_to_u16_signed(-300)]),
        ]

    async def test_gateway_time_settings_and_soft_reset_validation(self) -> None:
        link = MockModbusConnection()
        gw_unit = link.for_unit(1)
        gateway = MeltemGateway(gw_unit)

        for bad_dst in (1, 2, 3, -1, True):
            with pytest.raises(ValueError, match="DST type"):
                await gateway.async_write_time_settings(bad_dst, 60)
            with pytest.raises(ValueError, match="DST type"):
                await GatewayTimeSettings(gw_unit).write("dst_type", bad_dst)

        for bad_tz in (-721, 841, True, False):
            with pytest.raises(ValueError, match="timezone offset"):
                await gateway.async_write_time_settings(4, bad_tz)
            with pytest.raises(ValueError, match="timezone offset"):
                await GatewayTimeSettings(gw_unit).write("tz_offset_minutes", bad_tz)

        # GatewaySoftReset strictly allows only 12345 and blocks 56789 / booleans.
        soft_reset = GatewaySoftReset(gw_unit)
        for bad_code in (56789, 0, 1, True, False):
            with pytest.raises(ValueError, match="soft-reboot code"):
                await soft_reset.write("reset_code", bad_code)

        # Parameterless async_soft_reboot_gateway writes 41107 = 12345 once with no_retry=True.
        writes: list[WriteEvent] = []
        gw_unit.on_write(writes.append)
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")
        await client.async_soft_reboot_gateway()
        assert [(w.address, list(w.values)) for w in writes] == [
            (REGISTER_GATEWAY_SOFT_RESET, [GATEWAY_SOFT_RESET_CODE])
        ]

    async def test_gateway_soft_reboot_never_retries_on_usb_disconnect(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        raw_unit = AsyncMock()
        raw_unit.connected = True
        raw_unit.write_register = AsyncMock(side_effect=ModbusConnectionError("USB reset"))
        sleeps: list[float] = []

        async def _fake_sleep(seconds: float) -> None:
            sleeps.append(seconds)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _fake_sleep
        )
        policy = TransportPolicy(
            disconnect_after_timeouts=3,
            link_quiet_seconds=10.0,
            connection_retry_delay=5.0,
        )
        policy_unit = cast(ModbusUnit, PolicyUnit(raw_unit, 1, policy))
        gateway = MeltemGateway(policy_unit)

        with pytest.raises(ModbusConnectionError):
            await gateway.async_soft_reboot()

        assert raw_unit.write_register.await_count == 1
        assert sleeps == []

    async def test_gateway_binding_writes_fc06_words_and_validates_inputs(self) -> None:
        link = MockModbusConnection()
        gw_unit = link.for_unit(1)
        gw_unit.holding[REGISTER_GATEWAY_BINDING_STATUS] = 2
        writes: list[WriteEvent] = []
        gw_unit.on_write(writes.append)
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")

        await client.async_abort_gateway_binding()
        await client.async_write_binding_product_id(PRODUCT_ID_M_WRG_II)
        await client.async_write_binding_serial(0x000A1B2C)
        await client.async_create_gateway_node(5)
        await client.async_start_gateway_binding(5, mode="p2p")
        await client.async_start_gateway_binding(5, mode="broadcast")
        await client.async_remove_gateway_node(5)
        assert await client.async_read_gateway_binding_status() == 2

        assert [(w.address, list(w.values)) for w in writes] == [
            (REGISTER_GATEWAY_BINDING_COMMAND, [BINDING_COMMAND_ABORT]),
            (REGISTER_GATEWAY_BINDING_PRODUCT_ID, [PRODUCT_ID_M_WRG_II & 0xFFFF]),
            (REGISTER_GATEWAY_BINDING_PRODUCT_ID + 1, [PRODUCT_ID_M_WRG_II >> 16]),
            (REGISTER_GATEWAY_BINDING_SERIAL, [0x1B2C]),
            (REGISTER_GATEWAY_BINDING_SERIAL + 1, [0x000A]),
            (REGISTER_GATEWAY_CREATE_NODE, [5]),
            (REGISTER_GATEWAY_BINDING_COMMAND, [(5 << 8) | BINDING_COMMAND_P2P_BASE]),
            (REGISTER_GATEWAY_BINDING_COMMAND, [(5 << 8) | BINDING_COMMAND_BROADCAST_BASE]),
            (REGISTER_GATEWAY_REMOVE_NODE, [5]),
        ]

        gateway = MeltemGateway(gw_unit)
        with pytest.raises(ValueError, match="unsigned 32-bit") as pid_err:
            await gateway.async_write_binding_product_id(-1)
        assert "-1" in str(pid_err.value)
        for bad_serial in (True, -987654321, 0x100000000):
            with pytest.raises(ValueError, match="unsigned 32-bit") as serial_err:
                await gateway.async_write_binding_serial(bad_serial)
            assert str(bad_serial) not in str(serial_err.value)
        for bad_slave in (1, 17, True):
            with pytest.raises(ValueError, match="between 2 and 16"):
                await gateway.async_create_node(bad_slave)
            with pytest.raises(ValueError, match="between 2 and 16"):
                await gateway.async_remove_node(bad_slave)
            with pytest.raises(ValueError, match="between 2 and 16"):
                await gateway.async_start_binding(bad_slave, mode="p2p")
        with pytest.raises(ValueError, match="Unsupported binding mode"):
            await gateway.async_start_binding(2, mode="invalid")  # type: ignore[arg-type]

        # Direct component validator check for out-of-range node address.
        with pytest.raises(ValueError, match="between 2 and 16"):
            await gateway.binding.write("create_node", 1)

    async def test_gateway_clock_and_binding_status_raise_on_none_readback(self) -> None:
        link = MockModbusConnection()
        gateway = MeltemGateway(link.for_unit(1))

        gateway.clock_status.async_update = AsyncMock()  # type: ignore[method-assign]
        with pytest.raises(ModbusProtocolError, match="clock status"):
            await gateway.async_read_clock_status()

        gateway.binding_status.async_update = AsyncMock()  # type: ignore[method-assign]
        with pytest.raises(ModbusProtocolError, match="binding status"):
            await gateway.async_read_binding_status()

    async def test_unit_build_date_received_product_id_version_and_diagnostic_tag(self) -> None:
        link = MockModbusConnection()
        unit = link.for_unit(2)
        unit.holding.update(
            {
                REGISTER_APP_SETUP_CODE: _u32_words(0x0A1B2C),
                REGISTER_SOFTWARE_VERSION: 2584,
                REGISTER_UNIT_SOFTWARE_BUILD_DATE: _encode_build_date(2022, 12, 7),
                REGISTER_UNIT_RECEIVED_PRODUCT_ID: _u32_words(PRODUCT_ID_M_WRG_II),
                40901: [0x0008, 0x0000],
            }
        )
        client = MeltemModbusClient(link.for_unit, port="/dev/ttyACM0")

        assert await client.async_read_unit_software_build_date(2) == "2022-12-07"
        assert await client.async_read_unit_received_product_id(2) == PRODUCT_ID_M_WRG_II
        assert await client.async_read_unit_software_version(2) == 2584
        assert await client.async_read_unit_app_setup_code(2) == "R0A1B2C"

        # Unset/sentinel values return None cleanly.
        unit.holding.update(
            {
                REGISTER_SOFTWARE_VERSION: 0,
                REGISTER_UNIT_RECEIVED_PRODUCT_ID: [0, 0],
            }
        )
        assert await client.async_read_unit_software_version(2) is None
        assert await client.async_read_unit_received_product_id(2) is None

        # Read-only diagnostic Tag 33 can be read, while writes to Tag 33 remain forbidden.
        room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
        assert await client.async_read_diagnostic_tag(room, TAG_ID_AVAILABLE_SENSORS) == 8
        with pytest.raises(MeltemModbusError, match="Forbidden or unknown diagnostic tag"):
            await client.async_read_diagnostic_tag(room, 11)
        with pytest.raises(MeltemModbusError, match="Forbidden or unknown"):
            await client.write_device_setting(room, TAG_ID_AVAILABLE_SENSORS, 1)

        room_device = MeltemRoomDevice(unit, exhaust_temperature_only=True, has_co2=False)
        with pytest.raises(ValueError, match="read-only diagnostic tag allowlist"):
            await room_device.async_select_diagnostic_tag_read(11)
        with pytest.raises(ValueError, match="user setting allowlist"):
            await room_device.async_write_tag_field("tag_id", TAG_ID_AVAILABLE_SENSORS)


# ---------------------------------------------------------------------------
#  DataMatrix / R-code parser
# ---------------------------------------------------------------------------


class TestParsePairingCode:
    @pytest.mark.parametrize(
        ("raw", "expected"),
        [
            (
                "VMD-22RPS44?R0A1B2C?S12345",
                ParsedPairingCode(0x0A1B2C, "0A1B2C", "R0A1B2C", "m_wrg_ii"),
            ),
            (
                "  vmd-22res22?r00ff11\x1d\r\n ",
                ParsedPairingCode(0x00FF11, "00FF11", "R00FF11", "m_wrg_s"),
            ),
            (
                "OTHER?R1234AB",
                ParsedPairingCode(0x1234AB, "1234AB", "R1234AB", None),
            ),
            (
                "r000001",
                ParsedPairingCode(1, "000001", "R000001", None),
            ),
            (
                "abcdef",
                ParsedPairingCode(0xABCDEF, "ABCDEF", "RABCDEF", None),
            ),
        ],
    )
    def test_valid_codes_parse_case_insensitively(
        self, raw: str, expected: ParsedPairingCode
    ) -> None:
        assert parse_pairing_code(raw) == expected

    @pytest.mark.parametrize(
        ("raw", "expected_code"),
        [
            ("", "empty"),
            ("   \x1d\x00\n  ", "empty"),
            ("BRDG-02EM23?R0A1B2C", "gateway_code_scanned"),
            ("brdg-02em23?P123456", "gateway_code_scanned"),
            ("FOO?P0A1B2C", "gateway_code_scanned"),
            ("R000000", "invalid_zero_serial"),
            ("000000", "invalid_zero_serial"),
            ("VMD-22RPS44?R000000", "invalid_zero_serial"),
            ("NOT_A_CODE_SECRET_999", "invalid_format"),
            ("R12345", "invalid_format"),
            ("R1234567", "invalid_format"),
            ("VMD-22RPS44?X0A1B2C", "invalid_format"),
        ],
    )
    def test_invalid_codes_raise_structured_error_without_echoing_input(
        self, raw: str, expected_code: str
    ) -> None:
        with pytest.raises(PairingCodeError) as exc_info:
            parse_pairing_code(raw)
        assert exc_info.value.code == expected_code
        if raw.strip():
            assert raw.strip() not in str(exc_info.value)
            assert raw.strip().upper() not in str(exc_info.value)

    def test_non_string_input_raises_invalid_format(self) -> None:
        with pytest.raises(PairingCodeError) as exc_info:
            parse_pairing_code(123456)  # type: ignore[arg-type]
        assert exc_info.value.code == "invalid_format"


# ---------------------------------------------------------------------------
#  Timezone / DST resolution & clock evaluation
# ---------------------------------------------------------------------------


class TestGatewayTimeSettingsAndClockEvaluation:
    @pytest.mark.parametrize(
        ("tz_name", "when", "dst_type", "tz_offset", "effective", "supported"),
        [
            # EU winter & summer: tz_offset MUST stay +60 year-round to prevent summer double-offset!
            ("Europe/Berlin", datetime(2026, 1, 15, 12, 0, tzinfo=UTC), 4, 60, 60, True),
            ("Europe/Berlin", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 4, 60, 120, True),
            ("Europe/London", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 4, 0, 60, True),
            ("Europe/Dublin", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 4, 0, 60, True),
            ("Europe/Helsinki", datetime(2026, 1, 15, 12, 0, tzinfo=UTC), 4, 120, 120, True),
            ("Europe/Helsinki", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 4, 120, 180, True),
            # Fixed-offset / no-DST zones
            ("UTC", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 0, 0, 0, True),
            ("Asia/Tokyo", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 0, 540, 540, True),
            # Non-EU DST zones: dst_type=0, exact current effective offset, dst_rule_supported=False
            ("America/New_York", datetime(2026, 1, 15, 12, 0, tzinfo=UTC), 0, -300, -300, False),
            ("America/New_York", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 0, -240, -240, False),
            ("Australia/Sydney", datetime(2026, 1, 15, 12, 0, tzinfo=UTC), 0, 660, 660, False),
            ("Australia/Sydney", datetime(2026, 7, 15, 12, 0, tzinfo=UTC), 0, 600, 600, False),
        ],
    )
    def test_resolve_gateway_time_settings(
        self,
        tz_name: str,
        when: datetime,
        dst_type: int,
        tz_offset: int,
        effective: int,
        supported: bool,
    ) -> None:
        resolved = resolve_gateway_time_settings(tz_name, now=when)
        assert resolved.tz_name == tz_name
        assert resolved.dst_type == dst_type
        assert resolved.tz_offset_minutes == tz_offset
        assert resolved.effective_offset_minutes == effective
        assert resolved.dst_rule_supported is supported

    def test_resolve_gateway_time_settings_default_now_and_invalid_tz(self) -> None:
        resolved = resolve_gateway_time_settings("UTC")
        assert resolved.dst_type == 0
        assert resolved.tz_offset_minutes == 0
        with pytest.raises(ValueError, match="Unknown timezone"):
            resolve_gateway_time_settings("Mars/Olympus_Mons")

    def test_evaluate_gateway_clock_states(self) -> None:
        summer = datetime(2026, 7, 15, 12, 0, tzinfo=UTC)
        now_ts = round(summer.timestamp())

        # 1) Synced in EU summer (dst_type=4, tz_offset=60, local = utc + 7200)
        synced = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=now_ts + 5,
                local_timestamp=now_ts + 5 + 7200,
                uptime_seconds=3600,
                dst_type=4,
                tz_offset_minutes=60,
            ),
            tz_name="Europe/Berlin",
            now_utc=summer,
        )
        assert synced.state == "synced"
        assert synced.drift_seconds == 5
        assert synced.observed_offset_minutes == 120
        assert synced.dst_rule_supported is True

        # 2) No NTP (utc_timestamp=None)
        no_ntp = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=None,
                local_timestamp=None,
                uptime_seconds=10,
                dst_type=4,
                tz_offset_minutes=60,
            ),
            tz_name="Europe/Berlin",
            now_utc=summer,
        )
        assert no_ntp.state == "no_ntp"
        assert no_ntp.drift_seconds is None
        assert no_ntp.observed_offset_minutes is None

        # 3) TZ mismatch (wrong dst_type / tz_offset, or local - utc mismatch)
        tz_mismatch = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=now_ts,
                local_timestamp=now_ts,
                uptime_seconds=3600,
                dst_type=0,
                tz_offset_minutes=0,
            ),
            tz_name="Europe/Berlin",
            now_utc=summer,
        )
        assert tz_mismatch.state == "tz_mismatch"
        assert tz_mismatch.observed_offset_minutes == 0

        # Local offset mismatch even when dst_type/tz_offset look right
        local_mismatch = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=now_ts,
                local_timestamp=now_ts + 10_800,
                uptime_seconds=3600,
                dst_type=4,
                tz_offset_minutes=60,
            ),
            tz_name="Europe/Berlin",
            now_utc=summer,
        )
        assert local_mismatch.state == "tz_mismatch"
        assert local_mismatch.observed_offset_minutes == 180

        # 4) Clock drift > 120 s
        drifted = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=now_ts - 180,
                local_timestamp=now_ts - 180 + 7200,
                uptime_seconds=3600,
                dst_type=4,
                tz_offset_minutes=60,
            ),
            tz_name="Europe/Berlin",
            now_utc=summer,
        )
        assert drifted.state == "clock_drift"
        assert drifted.drift_seconds == -180

    def test_evaluate_gateway_clock_uses_sampled_at_utc_for_cached_drift(self) -> None:
        winter = datetime(2026, 2, 15, 12, 0, tzinfo=UTC)
        winter_ts = round(winter.timestamp())
        summer = datetime(2026, 7, 15, 12, 0, tzinfo=UTC)

        # Cached EU sample stays synced hours/months later (no false clock_drift or EU DST false mismatch).
        eu_cached = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=winter_ts + 2,
                local_timestamp=winter_ts + 2 + 3600,
                uptime_seconds=600,
                dst_type=4,
                tz_offset_minutes=60,
            ),
            tz_name="Europe/Berlin",
            now_utc=summer,
            sampled_at_utc=winter,
        )
        assert eu_cached.state == "synced"
        assert eu_cached.drift_seconds == 2
        assert eu_cached.observed_offset_minutes == 60

        # Non-EU DST zone sampled in winter flags tz_mismatch once summer DST starts.
        us_cached = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=winter_ts,
                local_timestamp=winter_ts - 5 * 3600,
                uptime_seconds=600,
                dst_type=0,
                tz_offset_minutes=-300,
            ),
            tz_name="America/New_York",
            now_utc=summer,
            sampled_at_utc=winter,
        )
        assert us_cached.state == "tz_mismatch"
        assert us_cached.drift_seconds == 0

        # Real drift at sample time is still flagged.
        real_drift = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=winter_ts - 180,
                local_timestamp=winter_ts - 180 + 3600,
                uptime_seconds=600,
                dst_type=4,
                tz_offset_minutes=60,
            ),
            tz_name="Europe/Berlin",
            now_utc=winter + timedelta(minutes=10),
            sampled_at_utc=winter,
        )
        assert real_drift.state == "clock_drift"
        assert real_drift.drift_seconds == -180


# ---------------------------------------------------------------------------
#  GatewayPairingRunner state machine
# ---------------------------------------------------------------------------


class _FakePairingClient:
    """In-memory programmable double for ``PairingGatewayClient``."""

    def __init__(self) -> None:
        self.live_slaves: list[int] = []
        self.binding_statuses: list[int] = []
        self.received_product_ids: list[int | None | Exception] = []
        self.software_versions: list[int | None | Exception] = []
        self.build_date: str | None | Exception = "2023-10-18"
        self.app_setup_code: str | None | Exception = "R0A1B2C"
        self.calls: list[tuple[str, Any]] = []
        self.discover_error: Exception | None = None
        self.on_status_poll: Any = None
        self.on_cleanup_hook: Any = None

    async def discover_gateway_units(
        self, start: int, end: int, *, strict: bool = False
    ) -> list[int]:
        self.calls.append(("discover", (start, end, strict)))
        if self.discover_error is not None:
            raise self.discover_error
        return list(self.live_slaves)

    async def async_abort_gateway_binding(self) -> None:
        self.calls.append(("abort", None))
        if self.on_cleanup_hook is not None:
            await self.on_cleanup_hook("abort")

    async def async_write_binding_product_id(self, product_id: int) -> None:
        self.calls.append(("product_id", product_id))

    async def async_write_binding_serial(self, serial: int) -> None:
        self.calls.append(("serial", serial))

    async def async_create_gateway_node(self, slave: int) -> None:
        self.calls.append(("create_node", slave))

    async def async_start_gateway_binding(self, slave: int, *, mode: PairingMode) -> None:
        self.calls.append(("start_binding", (slave, mode)))

    async def async_remove_gateway_node(self, slave: int) -> None:
        self.calls.append(("remove_node", slave))
        if self.on_cleanup_hook is not None:
            await self.on_cleanup_hook("remove_node")

    async def async_read_gateway_binding_status(self) -> int:
        self.calls.append(("read_status", None))
        if self.on_status_poll is not None:
            await self.on_status_poll()
        if self.binding_statuses:
            return self.binding_statuses.pop(0)
        return BINDING_STATUS_IN_PROGRESS

    async def async_read_unit_received_product_id(self, slave: int) -> int | None:
        self.calls.append(("read_received_pid", slave))
        if self.received_product_ids:
            item = self.received_product_ids.pop(0)
            if isinstance(item, Exception):
                raise item
            return item
        return None

    async def async_read_unit_software_version(self, slave: int) -> int | None:
        self.calls.append(("read_sw_version", slave))
        if self.software_versions:
            item = self.software_versions.pop(0)
            if isinstance(item, Exception):
                raise item
            return item
        return None

    async def async_read_unit_software_build_date(self, slave: int) -> str | None:
        self.calls.append(("read_build_date", slave))
        if isinstance(self.build_date, Exception):
            raise self.build_date
        return self.build_date

    async def async_read_unit_app_setup_code(self, slave: int) -> str | None:
        self.calls.append(("read_app_code", slave))
        if isinstance(self.app_setup_code, Exception):
            raise self.app_setup_code
        return self.app_setup_code


@pytest.fixture(name="pairing_clock")
def pairing_clock_fixture(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    clock = SimpleNamespace(now=1000.0)
    monkeypatch.setattr(gp, "time", SimpleNamespace(monotonic=lambda: clock.now))

    async def _fast_sleep(seconds: float) -> None:
        clock.now += seconds
        await asyncio.sleep(0)

    monkeypatch.setattr(gp, "async_sleep", _fast_sleep)
    return clock


class TestGatewayPairingRunner:
    async def test_p2p_happy_path_and_secret_free_snapshot(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        client.live_slaves = [2, 3]
        client.binding_statuses = [BINDING_STATUS_IN_PROGRESS, BINDING_STATUS_COMPLETED]
        client.received_product_ids = [0, MeltemModbusError("0x05"), PRODUCT_ID_M_WRG_II]
        client.software_versions = [None, 2584]

        snapshots: list[PairingSnapshot] = []
        runner = GatewayPairingRunner(
            client,
            on_update=snapshots.append,
            configured_slaves=lambda: (4,),
            gateway_lock=asyncio.Lock(),
        )

        await runner.start(mode="p2p", series="m_wrg_ii", serial_int=0x0A1B2C)
        final = await runner.wait_for_completion()

        assert final.status == "awaiting_completion"
        assert final.slave == 5  # first free skipping live {2, 3} | configured {4}
        assert final.detected_series == "m_wrg_ii"
        assert final.product_id == PRODUCT_ID_M_WRG_II
        assert final.sw_version == 2584
        assert final.sw_build_date == "2023-10-18"
        assert runner.reserved_slave == 5
        assert runner.is_active is False

        # Public snapshot/dict must NEVER expose app_setup_code or serial_int.
        public_dict = final.to_dict()
        assert "app_setup_code" not in public_dict
        assert "serial_int" not in public_dict
        assert "R0A1B2C" not in str(public_dict)

        # Internal completion info retains app_setup_code for subentry creation.
        assert runner.pending_completion is not None
        assert runner.pending_completion.app_setup_code == "R0A1B2C"
        assert runner.pending_completion.slave == 5

        # Non-destructive cleanup zeroed 43000..43003 without removing the bound node.
        assert ("remove_node", 5) not in client.calls
        assert ("product_id", 0) in client.calls
        assert ("serial", 0) in client.calls
        assert any(s.status == "verifying" for s in snapshots)

        # mark_completed resets back to idle.
        idle = runner.mark_completed()
        assert idle.status == "idle"
        assert runner.pending_completion is None
        assert runner.reserved_slave is None

    async def test_broadcast_happy_path_and_p2p_app_code_fallback(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_S]
        client.software_versions = [1400]
        client.build_date = MeltemModbusError("unsupported")
        client.app_setup_code = MeltemModbusError("unsupported")

        runner = GatewayPairingRunner(client)
        await runner.start(mode="broadcast", series="m_wrg_s", target_slave=7)
        final = await runner.wait_for_completion()

        assert final.status == "awaiting_completion"
        assert final.slave == 7
        assert final.detected_series == "m_wrg_s"
        assert final.sw_build_date is None
        assert ("serial", 0) in client.calls
        assert ("start_binding", (7, "broadcast")) in client.calls
        assert runner.pending_completion is not None
        assert runner.pending_completion.app_setup_code is None

        # Step 4 cancel removes the uncommitted node.
        cancelled = await runner.cancel()
        assert cancelled.status == "cancelled"
        assert ("remove_node", 7) in client.calls
        assert runner.pending_completion is None

    async def test_auto_mode_falls_back_from_pass1_to_pass2_on_no_answer_and_timeout(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        # Case A: Pass 1 returns 100 (NO_ANSWER), Pass 2 succeeds as M-WRG-S.
        client = _FakePairingClient()
        client.binding_statuses = [BINDING_STATUS_NO_ANSWER, BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_S]
        client.software_versions = [1200]
        client.app_setup_code = None

        runner = GatewayPairingRunner(client)
        await runner.start(mode="p2p", series="auto", serial_int=0x001234)
        final = await runner.wait_for_completion()

        assert final.status == "awaiting_completion"
        assert final.current_pass == 2
        assert final.total_passes == 2
        assert final.detected_series == "m_wrg_s"
        assert runner.pending_completion is not None
        assert runner.pending_completion.app_setup_code == "R001234"
        assert ("product_id", PRODUCT_ID_M_WRG_II) in client.calls
        assert ("product_id", PRODUCT_ID_M_WRG_S) in client.calls
        assert ("remove_node", 2) in client.calls

        # Case B: Both passes time out cleanly after 45 s each.
        client2 = _FakePairingClient()
        runner2 = GatewayPairingRunner(client2)
        await runner2.start(mode="broadcast", series="auto")
        final2 = await runner2.wait_for_completion()
        assert final2.status == "failed"
        assert final2.error_code == "timeout"
        assert final2.current_pass == 2

    async def test_auto_pass1_detects_m_wrg_s_on_40021_retries_pass2_and_emits_power_cycle_hint(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        # Pass 1 completes (2), but 40021 reveals M-WRG-S; Pass 2 gets NO_ANSWER (100).
        client.binding_statuses = [BINDING_STATUS_COMPLETED, BINDING_STATUS_NO_ANSWER]
        client.received_product_ids = [PRODUCT_ID_M_WRG_S]
        client.software_versions = [None]

        runner = GatewayPairingRunner(client)
        await runner.start(mode="p2p", series="auto", serial_int=0x010203)
        final = await runner.wait_for_completion()

        assert final.status == "failed"
        assert final.error_code == "power_cycle_retry_s"
        assert final.detected_series == "m_wrg_s"
        assert final.current_pass == 2
        assert client.calls.count(("remove_node", 2)) == 2

    @pytest.mark.parametrize("hard_code", [102, 103, 105, 200, 201])
    async def test_hard_binding_errors_fail_fast_without_pass2_fallback(
        self, pairing_clock: SimpleNamespace, hard_code: int
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        client.binding_statuses = [hard_code]

        runner = GatewayPairingRunner(client)
        await runner.start(mode="p2p", series="auto", serial_int=0x000010)
        final = await runner.wait_for_completion()

        assert final.status == "failed"
        assert final.error_code == f"binding_error_{hard_code}"
        assert final.current_pass == 1
        assert ("product_id", PRODUCT_ID_M_WRG_S) not in client.calls
        assert ("remove_node", 2) in client.calls

    async def test_preflight_slot_collision_and_full_gateway_never_remove_existing_node(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        # 1) Explicit target_slave already occupied on gateway
        client = _FakePairingClient()
        client.live_slaves = [2, 3]
        runner = GatewayPairingRunner(client)
        await runner.start(mode="broadcast", series="m_wrg_ii", target_slave=2)
        final = await runner.wait_for_completion()
        assert final.status == "failed"
        assert final.error_code == "slot_occupied"
        assert all(call[0] != "remove_node" for call in client.calls)
        assert all(call[0] != "create_node" for call in client.calls)

        # 2) Gateway already at 15 units
        client.calls.clear()
        client.live_slaves = list(range(2, 17))
        await runner.start(mode="broadcast", series="m_wrg_ii")
        final_full = await runner.wait_for_completion()
        assert final_full.status == "failed"
        assert final_full.error_code == "gateway_full"
        assert all(call[0] != "remove_node" for call in client.calls)

        # 3) Live + configured exhaust 2..16 even though live < 15
        client.calls.clear()
        client.live_slaves = [2, 3]
        runner_no_slot = GatewayPairingRunner(client, configured_slaves=lambda: range(4, 17))
        await runner_no_slot.start(mode="broadcast", series="m_wrg_ii")
        final_no_slot = await runner_no_slot.wait_for_completion()
        assert final_no_slot.status == "failed"
        assert final_no_slot.error_code == "no_free_slot"
        assert all(call[0] != "remove_node" for call in client.calls)

    async def test_cancelled_error_runs_shielded_cleanup_to_completion(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        in_poll = asyncio.Event()
        cleanup_started = asyncio.Event()
        release_cleanup = asyncio.Event()

        async def _on_poll() -> None:
            in_poll.set()
            await asyncio.sleep(10)

        async def _on_cleanup(step: str) -> None:
            if step == "abort" and in_poll.is_set():
                cleanup_started.set()
                await release_cleanup.wait()

        client.on_status_poll = _on_poll
        client.on_cleanup_hook = _on_cleanup

        runner = GatewayPairingRunner(client)
        await runner.start(mode="broadcast", series="m_wrg_ii")
        await in_poll.wait()

        cancel_task = asyncio.create_task(runner.cancel())
        await cleanup_started.wait()
        # Even if the outer task gets cancelled again during cleanup, shielded cleanup finishes.
        if runner._task is not None:
            runner._task.cancel()
        release_cleanup.set()
        final = await cancel_task

        assert final.status == "cancelled"
        assert ("abort", None) in client.calls
        assert ("remove_node", 2) in client.calls
        assert ("product_id", 0) in client.calls
        assert ("serial", 0) in client.calls

        # Calling cancel() again when already cancelled is a safe no-op.
        assert (await runner.cancel()).status == "cancelled"

    async def test_validation_state_errors_and_error_paths(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        runner = GatewayPairingRunner(client)

        with pytest.raises(PairingStateError, match="not_awaiting_completion"):
            runner.mark_completed()
        with pytest.raises(ValueError, match="Unsupported pairing mode"):
            await runner.start(mode="invalid")  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="Unsupported pairing series"):
            await runner.start(mode="broadcast", series="invalid")  # type: ignore[arg-type]
        with pytest.raises(ValueError, match="non-zero 24-bit serial"):
            await runner.start(mode="p2p", serial_int=0)
        with pytest.raises(ValueError, match="non-zero 24-bit serial"):
            await runner.start(mode="p2p", serial_int=True)
        with pytest.raises(ValueError, match="Target slave"):
            await runner.start(mode="broadcast", target_slave=1)

        # Verification timeout when neither 40021 nor 40004 ever responds.
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        await runner.start(mode="broadcast", series="m_wrg_ii")
        final_vto = await runner.wait_for_completion()
        assert final_vto.status == "failed"
        assert final_vto.error_code == "verification_timeout"

        # Unexpected gateway product ID on 40021 fails safely and rolls back.
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_GATEWAY_BRDG]
        client.software_versions = [65332]
        await runner.start(mode="broadcast", series="m_wrg_ii")
        final_gw_pid = await runner.wait_for_completion()
        assert final_gw_pid.status == "failed"
        assert final_gw_pid.error_code == "unexpected_gateway_product_id"

        # Connection lost and generic Modbus errors map cleanly.
        client.discover_error = MeltemConnectionError("gone")
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).error_code == "connection_lost"

        client.discover_error = MeltemModbusError("bad crc")
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).error_code == "modbus_error"

        # Double start while awaiting_completion raises PairingStateError.
        client.discover_error = None
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.software_versions = [2584]
        await runner.start(mode="broadcast", series="m_wrg_ii")
        await runner.wait_for_completion()
        with pytest.raises(PairingStateError, match="already_active"):
            await runner.start(mode="broadcast", series="m_wrg_ii")
        runner.mark_completed()

        # Connection errors during verify / optional metadata propagate to connection_lost.
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [MeltemConnectionError("dropped")]
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).error_code == "connection_lost"

        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.software_versions = [MeltemConnectionError("dropped")]
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).error_code == "connection_lost"

        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.software_versions = [2584]
        client.build_date = MeltemConnectionError("dropped")
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).error_code == "connection_lost"

        client.build_date = "2023-10-18"
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.software_versions = [2584]
        client.app_setup_code = MeltemConnectionError("dropped")
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).error_code == "connection_lost"

    async def test_rollback_completes_before_terminal_snapshot_and_pass_started_at_refreshes(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        client.binding_statuses = [BINDING_STATUS_NO_ANSWER, BINDING_STATUS_NO_ANSWER]
        seen_calls_at_terminal: list[tuple[str, Any]] = []
        pass_timestamps: list[tuple[int, str | None]] = []

        def _on_update(snap: PairingSnapshot) -> None:
            if snap.status == "running" and snap.slave is not None:
                pass_timestamps.append((snap.current_pass, snap.pass_started_at))
            if snap.status in {"failed", "cancelled"}:
                seen_calls_at_terminal.extend(client.calls)

        runner = GatewayPairingRunner(client, on_update=_on_update)
        await runner.start(mode="broadcast", series="auto")
        final = await runner.wait_for_completion()

        assert final.status == "failed"
        assert final.error_code == "no_answer"
        assert len(pass_timestamps) == 2
        assert pass_timestamps[0][0] == 1 and pass_timestamps[0][1] is not None
        assert pass_timestamps[1][0] == 2 and pass_timestamps[1][1] is not None
        # Cleanup already executed BEFORE the terminal "failed" snapshot was emitted.
        assert ("remove_node", 2) in seen_calls_at_terminal
        assert ("product_id", 0) in seen_calls_at_terminal
        assert ("serial", 0) in seen_calls_at_terminal

    async def test_concurrent_cancel_during_awaiting_completion_and_start_task_guard(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.software_versions = [2584]

        runner = GatewayPairingRunner(client)
        await runner.start(mode="broadcast", series="m_wrg_ii")
        assert (await runner.wait_for_completion()).status == "awaiting_completion"

        cleanup_entered = asyncio.Event()
        release_cleanup = asyncio.Event()

        async def _slow_remove(step: str) -> None:
            if step == "remove_node":
                cleanup_entered.set()
                await release_cleanup.wait()

        client.on_cleanup_hook = _slow_remove
        c1 = asyncio.create_task(runner.cancel())
        await cleanup_entered.wait()
        # mark_completed rejects while cancellation already cleared _pending_completion.
        with pytest.raises(PairingStateError, match="not_awaiting_completion"):
            runner.mark_completed()
        c2 = asyncio.create_task(runner.cancel())
        await asyncio.sleep(0)
        release_cleanup.set()
        s1, s2 = await asyncio.gather(c1, c2)
        assert s1.status == "cancelled"
        assert s2.status == "cancelled"
        assert client.calls.count(("remove_node", 2)) == 1

        # Running background task blocks start() even if snapshot were idle.
        gate = asyncio.Event()

        async def _wait_gate() -> None:
            await gate.wait()

        runner._task = asyncio.create_task(_wait_gate())
        runner._snapshot = PairingSnapshot()
        try:
            with pytest.raises(PairingStateError, match="already_active"):
                await runner.start(mode="broadcast", series="m_wrg_ii")
        finally:
            gate.set()
            await runner._task

    async def test_cancel_during_non_destructive_cleanup_still_removes_node(
        self, pairing_clock: SimpleNamespace
    ) -> None:
        del pairing_clock
        client = _FakePairingClient()
        client.binding_statuses = [BINDING_STATUS_COMPLETED]
        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.software_versions = [2584]

        in_post_verify_cleanup = asyncio.Event()
        release_cleanup = asyncio.Event()
        cancelled_once = False

        async def _hook(step: str) -> None:
            nonlocal cancelled_once
            if step == "abort" and ("read_app_code", 2) in client.calls and not cancelled_once:
                cancelled_once = True
                in_post_verify_cleanup.set()
                await release_cleanup.wait()

        client.on_cleanup_hook = _hook
        runner = GatewayPairingRunner(client)
        await runner.start(mode="broadcast", series="m_wrg_ii")
        await in_post_verify_cleanup.wait()
        cancel_task = asyncio.create_task(runner.cancel())
        await asyncio.sleep(0)
        release_cleanup.set()
        final = await cancel_task

        assert final.status == "cancelled"
        assert ("remove_node", 2) in client.calls
        assert runner.pending_completion is None

    async def test_pairing_clock_and_runner_edge_branches(
        self, pairing_clock: SimpleNamespace, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        del pairing_clock
        # 1) Naive datetime offset helper and out-of-range gateway TZ offset.
        assert gp._offset_minutes(datetime(2026, 7, 15, 12, 0)) == 0
        monkeypatch.setattr(gp, "MAX_GATEWAY_TZ_OFFSET_MINUTES", 600)
        with pytest.raises(ValueError, match="outside gateway range"):
            resolve_gateway_time_settings(
                "Etc/GMT-14", now=datetime(2026, 7, 15, 12, 0, tzinfo=UTC)
            )

        # 2) evaluate_gateway_clock with utc_timestamp set and local_timestamp=None.
        now = datetime(2026, 7, 15, 12, 0, tzinfo=UTC)
        eval_no_local = evaluate_gateway_clock(
            GatewayClockStatus(
                utc_timestamp=round(now.timestamp()),
                local_timestamp=None,
                uptime_seconds=100,
                dst_type=0,
                tz_offset_minutes=0,
            ),
            tz_name="UTC",
            now_utc=now,
        )
        assert eval_no_local.state == "synced"
        assert eval_no_local.observed_offset_minutes is None

        # 3) is_binding property and idle request_cancel no-op.
        client = _FakePairingClient()
        runner = GatewayPairingRunner(client)
        assert runner.is_binding is False
        runner.request_cancel()
        assert runner.snapshot.status == "idle"

        # 4) _poll_binding_pass and _verify_bound_unit honor pre-set _cancel_requested.
        runner._cancel_requested = True
        with pytest.raises(asyncio.CancelledError):
            await runner._poll_binding_pass(deadline=2000.0)
        with pytest.raises(asyncio.CancelledError):
            await runner._verify_bound_unit(2)
        runner._cancel_requested = False

        # 5) _verify_bound_unit caches received_pid across retries and survives transient sw_version error.
        ver_calls = 0

        async def _flaky_sw_version(slave: int) -> int | None:
            nonlocal ver_calls
            ver_calls += 1
            if ver_calls == 1:
                raise MeltemModbusError("transient sw read")
            return 2584

        client.received_product_ids = [PRODUCT_ID_M_WRG_II]
        client.async_read_unit_software_version = _flaky_sw_version  # type: ignore[method-assign]
        pid, ver = await runner._verify_bound_unit(2)
        assert (pid, ver) == (PRODUCT_ID_M_WRG_II, 2584)
        assert ver_calls == 2

        # 6) Unexpected non-Modbus exception inside _run_session runs cleanup without terminal_snapshot emit.
        client_boom = _FakePairingClient()
        client_boom.discover_error = RuntimeError("unexpected boom")
        runner_boom = GatewayPairingRunner(client_boom)
        await runner_boom.start(mode="broadcast", series="m_wrg_ii")
        with pytest.raises(RuntimeError, match="unexpected boom"):
            await runner_boom.wait_for_completion()
        assert ("abort", None) in client_boom.calls


# ---------------------------------------------------------------------------
#  Ghost node probe detection
# ---------------------------------------------------------------------------


class TestGhostNodeDetection:
    async def test_is_ghost_node_only_on_value_zero(self, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.modbus_helpers.async_sleep", AsyncMock()
        )
        link = MockModbusConnection()

        # 1) 40000..40001 returns VALUE 0 -> is_ghost_node=True
        ghost_unit = link.for_unit(2)
        ghost_unit.holding[REGISTER_APP_SETUP_CODE] = [0, 0]
        for reg in (41006, 41011, 41007, 41013):
            ghost_unit.fail_read(reg, IllegalDataAddressError())
        res_ghost = await detect_slave_details(ghost_unit)
        assert res_ghost.is_ghost_node is True

        # 2) 40000..40001 returns non-zero serial -> is_ghost_node=False
        bound_unit = link.for_unit(3)
        bound_unit.holding[REGISTER_APP_SETUP_CODE] = [0x0001, 0x0000]
        for reg in (41006, 41011, 41007, 41013):
            bound_unit.fail_read(reg, IllegalDataAddressError())
        res_bound = await detect_slave_details(bound_unit)
        assert res_bound.is_ghost_node is False
        assert res_bound.app_setup_code == "R000001"

        # 3) 40000..40001 returns 0x05 (AcknowledgeError) -> is_ghost_node=False
        busy_unit = link.for_unit(4)
        busy_unit.fail_read(REGISTER_APP_SETUP_CODE, AcknowledgeError())
        for reg in (41006, 41011, 41007, 41013):
            busy_unit.fail_read(reg, IllegalDataAddressError())
        res_busy = await detect_slave_details(busy_unit)
        assert res_busy.is_ghost_node is False

        # 4) 40000..40001 times out -> is_ghost_node=False
        timeout_unit = link.for_unit(5)
        timeout_unit.fail_read(REGISTER_APP_SETUP_CODE, ModbusTimeoutError("silent"))
        for reg in (41006, 41011, 41007, 41013):
            timeout_unit.fail_read(reg, IllegalDataAddressError())
        res_timeout = await detect_slave_details(timeout_unit)
        assert res_timeout.is_ghost_node is False

        # Verify UnitProbeResult default stays False
        assert UnitProbeResult("plain", "basic").is_ghost_node is False
