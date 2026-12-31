"""Tests for mock gateway identity, clock/DST, reboot, RF pairing, FC10 framing, and CLI."""

from __future__ import annotations

import asyncio
import contextlib
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, datetime

import pytest

from custom_components.meltem_ventilation.const import (
    MODE_MANUAL,
    PRESET_MODE_CODE_LOW,
    PRODUCT_ID_M_WRG,
    PRODUCT_ID_M_WRG_II,
    REGISTER_APP_SETUP_CODE,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_GATEWAY_UTC_CLOCK,
    REGISTER_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_PRODUCT_ID,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SOFTWARE_VERSION,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_VALUE_LOW,
    REGISTER_TAG_WRITE_ID,
    REGISTER_TAG_WRITE_STATUS,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_READ,
    TAG_WRITE_STATUS_SUCCESS,
)
from tools._mock_model import (
    ACKNOWLEDGE,
    BINDING_COMMAND_ABORT,
    BINDING_MODE_BROADCAST,
    BINDING_MODE_P2P_SERIAL,
    BINDING_STATUS_COMPLETED,
    BINDING_STATUS_IN_PROGRESS,
    BINDING_STATUS_INVALID_MODBUS_ADDRESS,
    BINDING_STATUS_INVALID_SERIAL,
    BINDING_STATUS_NO_ANSWER,
    BINDING_STATUS_NODE_CREATED,
    BINDING_STATUS_NODE_LIST_FULL,
    BINDING_STATUS_NOT_AVAILABLE,
    BINDING_STATUS_UNKNOWN_PRODUCT_TYPE,
    GATEWAY_ADDRESS,
    GATEWAY_CLOUD_CREDENTIALS_END,
    GATEWAY_CLOUD_CREDENTIALS_START,
    GATEWAY_OEM_NUMBER,
    GATEWAY_PRODUCT_ID,
    GATEWAY_PRODUCT_NAME,
    GATEWAY_SOFT_REBOOT_MAGIC,
    GATEWAY_SOFTWARE_VERSION,
    ILLEGAL_DATA_ADDRESS,
    ILLEGAL_DATA_VALUE,
    MAX_WRITE_REGISTER_COUNT,
    REGISTER_ACTUAL_BINDING_STATUS,
    REGISTER_BINDING_COMMAND,
    REGISTER_BINDING_PRODUCT_ID,
    REGISTER_BINDING_PRODUCT_SERIAL,
    REGISTER_BOUND_STATUS,
    REGISTER_CREATE_NODE,
    REGISTER_FIRST_ADDR_TO_ASSIGN,
    REGISTER_GATEWAY_DST_TYPE,
    REGISTER_GATEWAY_LOCAL_CLOCK,
    REGISTER_GATEWAY_OEM_MIRROR,
    REGISTER_GATEWAY_RESET_COMMAND,
    REGISTER_GATEWAY_TZ_OFFSET,
    REGISTER_OEM_NUMBER,
    REGISTER_PRODUCT_NAME_START,
    REGISTER_PRODUCT_NAME_WORD_COUNT,
    REGISTER_RECEIVED_PRODUCT_ID,
    REGISTER_REMOVE_NODE,
    REGISTER_SOFTWARE_BUILD_DATE,
    TAG_ID_AVAILABLE_INTERNAL_SENSORS,
    UNIT_BOUND_STATUS_NEW_BOUND,
    MockGatewayModel,
    ModbusException,
    dst_delta_seconds,
    unit_registers,
    word_swapped_u32,
)
from tools.mock_gateway import (
    MbapRtuTcpMockBridge,
    RtuTcpMockGateway,
    build_gateway,
    parse_args,
    parse_units,
    request_echo,
    rtu_frame,
)

from ._mock_gateway_helpers import (
    _WALL_CLOCK,
    _Clock,
    _decode_word_swapped_u32,
    _model,
    _read_tag,
    _read_words,
    _status_and_airflow,
    _write_tag,
)


def _decode_ascii_words(words: list[int]) -> str:
    raw = b"".join(word.to_bytes(2, "big") for word in words)
    return raw.split(b"\x00", 1)[0].decode("ascii")


def _fc10_pdu(
    address: int, values: list[int], *, quantity: int | None = None, byte_count: int | None = None
) -> bytes:
    qty = len(values) if quantity is None else quantity
    bcount = len(values) * 2 if byte_count is None else byte_count
    return (
        bytes((0x10,))
        + address.to_bytes(2, "big")
        + qty.to_bytes(2, "big")
        + bytes((bcount,))
        + b"".join(value.to_bytes(2, "big") for value in values)
    )


def _fc10_rtu_frame(
    unit_id: int,
    address: int,
    values: list[int],
    *,
    quantity: int | None = None,
    byte_count: int | None = None,
) -> bytes:
    return rtu_frame(
        bytes((unit_id,)) + _fc10_pdu(address, values, quantity=quantity, byte_count=byte_count)
    )


def _mbap_frame(transaction_id: int, unit_id: int, pdu: bytes) -> bytes:
    return (
        transaction_id.to_bytes(2, "big")
        + b"\x00\x00"
        + (len(pdu) + 1).to_bytes(2, "big")
        + bytes((unit_id,))
        + pdu
    )


async def _read_mbap_reply(reader: asyncio.StreamReader) -> tuple[int, bytes]:
    header = await reader.readexactly(7)
    pdu = await reader.readexactly(int.from_bytes(header[4:6], "big") - 1)
    return int.from_bytes(header[:2], "big"), pdu


@asynccontextmanager
async def _open_tcp(
    port: int,
) -> AsyncIterator[tuple[asyncio.StreamReader, asyncio.StreamWriter]]:
    reader, writer = await asyncio.open_connection("127.0.0.1", port)
    try:
        yield reader, writer
    finally:
        writer.close()
        with contextlib.suppress(OSError):
            await writer.wait_closed()


def test_gateway_identity_and_cloud_credential_block() -> None:
    model, _ = _model({2: "ii_plain"})

    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_PRODUCT_ID, 2))
        == GATEWAY_PRODUCT_ID
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_SOFTWARE_VERSION, 1) == [
        GATEWAY_SOFTWARE_VERSION
    ]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_OEM_NUMBER, 1) == [GATEWAY_OEM_NUMBER]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_OEM_MIRROR, 1) == [
        GATEWAY_OEM_NUMBER
    ]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_SOFTWARE_BUILD_DATE, 2) == [
        2023,
        (18 << 8) | 10,
    ]
    name_words = _read_words(
        model, GATEWAY_ADDRESS, REGISTER_PRODUCT_NAME_START, REGISTER_PRODUCT_NAME_WORD_COUNT
    )
    assert _decode_ascii_words(name_words) == GATEWAY_PRODUCT_NAME

    # Identity registers are strictly read-only over both FC 0x06 and FC 0x10.
    for register in (
        REGISTER_PRODUCT_ID,
        REGISTER_SOFTWARE_VERSION,
        REGISTER_OEM_NUMBER,
        REGISTER_SOFTWARE_BUILD_DATE,
        REGISTER_PRODUCT_NAME_START,
        REGISTER_GATEWAY_OEM_MIRROR,
    ):
        assert model.write(GATEWAY_ADDRESS, register, 1) == ILLEGAL_DATA_ADDRESS
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(GATEWAY_ADDRESS, register, [1])
        assert exc_info.value.code == ILLEGAL_DATA_ADDRESS

    # Cloud credential block 41030..41098 is permanently rejected on reads, writes, and overrides.
    for reg in (GATEWAY_CLOUD_CREDENTIALS_START, 41050, GATEWAY_CLOUD_CREDENTIALS_END):
        assert model.read(GATEWAY_ADDRESS, reg, 1) == ILLEGAL_DATA_ADDRESS
        assert model.write(GATEWAY_ADDRESS, reg, 0) == ILLEGAL_DATA_ADDRESS
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(GATEWAY_ADDRESS, reg, [0])
        assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
        with pytest.raises(ValueError, match="cloud credential"):
            model.set_register(GATEWAY_ADDRESS, reg, 123)

    # Register maps containing 41030..41098 cannot expose them on the gateway.
    model.apply_register_map(
        {"format": 1, "gateway": {"registers": {str(GATEWAY_CLOUD_CREDENTIALS_START): 42}}}
    )
    assert model.read(GATEWAY_ADDRESS, GATEWAY_CLOUD_CREDENTIALS_START, 1) == ILLEGAL_DATA_ADDRESS


def test_gateway_clock_timezone_eu_dst_and_no_ntp() -> None:
    # Default configuration uses Europe/Berlin defaults (DST=4, TZ=+60).
    winter_ts = datetime(2026, 1, 15, 12, 0, 0, tzinfo=UTC).timestamp()
    clock = _Clock()
    wall = [winter_ts]
    model = MockGatewayModel({2: "ii_plain"}, clock=clock, wall_clock=lambda: wall[0])

    # 8-word clock block 41015..41022: UTC(2), LOCAL(2), UPTIME(2), DST(1), TZ(1).
    block = _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, 8)
    assert _decode_word_swapped_u32(block[0:2]) == int(winter_ts)
    assert _decode_word_swapped_u32(block[2:4]) == int(winter_ts) + 3600
    assert block[6] == 4
    assert block[7] == 60

    # UTC_TIME (41015..41016) and LOCAL_TIME (41017..41018) reject writes with 0x02.
    for reg in (
        REGISTER_GATEWAY_UTC_CLOCK,
        REGISTER_GATEWAY_UTC_CLOCK + 1,
        REGISTER_GATEWAY_LOCAL_CLOCK,
        REGISTER_GATEWAY_LOCAL_CLOCK + 1,
    ):
        assert model.write(GATEWAY_ADDRESS, reg, 0) == ILLEGAL_DATA_ADDRESS
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, [0, 0])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS

    # Exact EU DST transition boundaries in 2026: last Sunday March (29th) & October (25th) 01:00 UTC.
    before_spring = int(datetime(2026, 3, 29, 0, 59, 59, tzinfo=UTC).timestamp())
    at_spring = int(datetime(2026, 3, 29, 1, 0, 0, tzinfo=UTC).timestamp())
    before_autumn = int(datetime(2026, 10, 25, 0, 59, 59, tzinfo=UTC).timestamp())
    at_autumn = int(datetime(2026, 10, 25, 1, 0, 0, tzinfo=UTC).timestamp())

    assert dst_delta_seconds(4, before_spring) == 0
    assert dst_delta_seconds(4, at_spring) == 3600
    assert dst_delta_seconds(4, before_autumn) == 3600
    assert dst_delta_seconds(4, at_autumn) == 0
    assert dst_delta_seconds(0, at_spring) == 0
    assert dst_delta_seconds(4, 0) == 0

    wall[0] = float(at_spring)
    assert (
        _decode_word_swapped_u32(
            _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == at_spring + 7200
    )

    # Disabling DST removes the +3600 s summer shift immediately.
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 0) is None
    assert (
        _decode_word_swapped_u32(
            _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == at_spring + 3600
    )

    # Negative two's-complement timezone offsets (-300 = UTC-5, -720 = UTC-12) and +840 = UTC+14.
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, (-300) & 0xFFFF) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, 1) == [65236]
    assert (
        _decode_word_swapped_u32(
            _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == at_spring - 300 * 60
    )

    model.write_many(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, [4, (-720) & 0xFFFF])
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [4, (-720) & 0xFFFF]
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, 840) is None

    # Invalid DST values and out-of-range timezone offsets return 0x03 without mutation.
    for bad_dst in (1, 2, 3, 5, 255):
        assert (
            model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, bad_dst) == ILLEGAL_DATA_VALUE
        )
    for bad_tz in ((-721) & 0xFFFF, 841, 0x8000):
        assert (
            model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, bad_tz) == ILLEGAL_DATA_VALUE
        )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [4, 840]

    # no_ntp mode reports UTC = 0 and LOCAL = UTC + 60 * TZ_OFFSET (matching pre-NTP hardware).
    no_ntp_model = MockGatewayModel(
        {2: "ii_plain"},
        no_ntp=True,
        tz_offset=60,
        dst_type=4,
        clock=clock,
        wall_clock=lambda: winter_ts,
    )
    assert (
        _decode_word_swapped_u32(
            _read_words(no_ntp_model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UTC_CLOCK, 2)
        )
        == 0
    )
    assert (
        _decode_word_swapped_u32(
            _read_words(no_ntp_model, GATEWAY_ADDRESS, REGISTER_GATEWAY_LOCAL_CLOCK, 2)
        )
        == 3600
    )


def test_gateway_soft_reboot_preserves_flash_and_blocks_factory_reset() -> None:
    model, clock = _model({2: "ii_plain", 3: "ii_f"}, warmup_seconds=15)
    clock.now += 30
    assert model.warmup_remaining == 0.0

    # Customize TZ/DST and unlock a unit set register before soft reboot.
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 0) is None
    assert model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_TZ_OFFSET, (-120) & 0xFFFF) is None
    assert model.write(2, REGISTER_CURRENT_LEVEL, 100) is None
    assert _read_words(model, 2, REGISTER_CURRENT_LEVEL, 1) == [100]

    # Reading 41107 is rejected (write-only).
    assert model.read(GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, 1) == ILLEGAL_DATA_ADDRESS

    # FC 0x10 touching 41107 is strictly forbidden even with the magic value.
    writes_before = model.writes
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(
            GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, [GATEWAY_SOFT_REBOOT_MAGIC]
        )
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    assert model.writes == writes_before

    # Factory reset magic (56789) and any non-12345 value fail with 0x03 and change nothing.
    uptime_before = _decode_word_swapped_u32(
        _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2)
    )
    for forbidden in (56789, 0, 12344, 12346, 65535):
        assert (
            model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, forbidden)
            == ILLEGAL_DATA_VALUE
        )
    assert model.writes == writes_before
    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2))
        == uptime_before
    )
    assert _read_words(model, 2, REGISTER_CURRENT_LEVEL, 1) == [100]

    # Valid FC 0x06 soft reboot resets uptime, restarts warmup, locks set registers,
    # and preserves paired nodes plus DST/TZ flash settings.
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_GATEWAY_RESET_COMMAND, GATEWAY_SOFT_REBOOT_MAGIC)
        is None
    )
    assert (
        _decode_word_swapped_u32(_read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_UPTIME, 2))
        == 0
    )
    assert model.warmup_remaining == 15.0
    assert model.read(2, REGISTER_CURRENT_LEVEL, 1) == ACKNOWLEDGE
    assert model.paired == [2, 3]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [0, (-120) & 0xFFFF]


def test_gateway_pairing_engine_lifecycle_errors_and_outcomes() -> None:
    clock = _Clock()
    # Start with a 0-unit empty gateway!
    model = MockGatewayModel({}, pair_delay=0.5, clock=clock, wall_clock=lambda: _WALL_CLOCK)
    assert model.paired == []
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_NUMBER_OF_NODES, 1) == [0]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_FIRST_ADDR_TO_ASSIGN, 1) == [1]
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]

    # Write-only pairing registers reject reads with 0x02; 43006 and 43900 reject writes.
    for reg in (REGISTER_BINDING_COMMAND, REGISTER_CREATE_NODE, REGISTER_REMOVE_NODE):
        assert model.read(GATEWAY_ADDRESS, reg, 1) == ILLEGAL_DATA_ADDRESS
    for reg in (REGISTER_FIRST_ADDR_TO_ASSIGN, REGISTER_ACTUAL_BINDING_STATUS):
        assert model.write(GATEWAY_ADDRESS, reg, 1) == ILLEGAL_DATA_ADDRESS

    # REMOVE_NODE on non-existent slot or gateway address 1 is a safe no-op.
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 16) is None
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 1) is None
    assert model.paired == []

    # CREATE_NODE errors: invalid address (103) and unknown product type (201).
    for bad_slave in (0, 1, 17, 255):
        assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, bad_slave) is None
        assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
            BINDING_STATUS_INVALID_MODBUS_ADDRESS
        ]
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_UNKNOWN_PRODUCT_TYPE
    ]

    # P2P success from empty gateway: write PID (FC 0x10), CREATE_NODE, write serial (FC 0x10), BIND.
    pid_ii = word_swapped_u32(REGISTER_BINDING_PRODUCT_ID, PRODUCT_ID_M_WRG_II)
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_ii[REGISTER_BINDING_PRODUCT_ID], pid_ii[REGISTER_BINDING_PRODUCT_ID + 1]],
    )
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NODE_CREATED
    ]
    assert model.paired == [2]
    # Ghost node signature: RF_ADDRESS = 0, PID = 0x0001C874, SW = 0, RPID = 0.
    assert _read_words(model, 2, REGISTER_APP_SETUP_CODE, 5) == [
        0,
        0,
        pid_ii[REGISTER_BINDING_PRODUCT_ID],
        pid_ii[REGISTER_BINDING_PRODUCT_ID + 1],
        0,
    ]
    assert _read_words(model, 2, REGISTER_RECEIVED_PRODUCT_ID, 2) == [0, 0]

    # Duplicate CREATE_NODE on occupied slot 2 returns 103.
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_MODBUS_ADDRESS
    ]

    # BINDING_COMMAND validation: invalid mode code (0x03), unpaired slave (103), invalid serial (105).
    assert model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, 0x0205) == ILLEGAL_DATA_VALUE
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (5 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_MODBUS_ADDRESS
    ]
    # Serial == 0 -> 105; serial > 0xFFFFFF -> 105.
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (2 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_SERIAL
    ]
    model.write_many(GATEWAY_ADDRESS, REGISTER_BINDING_PRODUCT_SERIAL, [0x0000, 0x0100])
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (2 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_INVALID_SERIAL
    ]

    # Valid P2P bind with serial 0x123456 transitions 1 -> 2 after pair_delay.
    serial_words = word_swapped_u32(REGISTER_BINDING_PRODUCT_SERIAL, 0x123456)
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_SERIAL,
        [
            serial_words[REGISTER_BINDING_PRODUCT_SERIAL],
            serial_words[REGISTER_BINDING_PRODUCT_SERIAL + 1],
        ],
    )
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (2 << 8) | BINDING_MODE_P2P_SERIAL)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_IN_PROGRESS
    ]
    clock.now += 0.25
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_IN_PROGRESS
    ]
    clock.now += 0.25
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_APP_SETUP_CODE, 2)) == 0x123456
    assert (
        _decode_word_swapped_u32(_read_words(model, 2, REGISTER_RECEIVED_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG_II
    )
    assert _read_words(model, 2, REGISTER_SOFTWARE_VERSION, 1) == [2326]
    assert _read_words(model, 2, REGISTER_SOFTWARE_BUILD_DATE, 2) == [2021, (15 << 8) | 7]
    assert _read_words(model, 2, REGISTER_BOUND_STATUS, 1) == [UNIT_BOUND_STATUS_NEW_BOUND]

    # Broadcast binding with ABORT cancels cleanly before completion.
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 3) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (3 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_IN_PROGRESS
    ]
    assert model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, BINDING_COMMAND_ABORT) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]
    clock.now += 1.0
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]

    # Broadcast success assigns deterministic non-zero RF_ADDRESS; zeroing 43000..43001 falls
    # back to the unbound ghost node's stored product ID.
    model.write_many(GATEWAY_ADDRESS, REGISTER_BINDING_PRODUCT_ID, [0, 0])
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (3 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert _decode_word_swapped_u32(_read_words(model, 3, REGISTER_APP_SETUP_CODE, 2)) == 0xB003
    assert (
        _decode_word_swapped_u32(_read_words(model, 3, REGISTER_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG_II
    )
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_ii[REGISTER_BINDING_PRODUCT_ID], pid_ii[REGISTER_BINDING_PRODUCT_ID + 1]],
    )

    # no_answer outcome transitions 1 -> 100.
    model.pair_outcome = "no_answer"
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 4) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (4 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NO_ANSWER
    ]
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 4) is None
    assert 4 not in model.paired
    assert not model.answers(4)

    # series_mismatch_s: M-WRG-II bind completes with 40021 == M-WRG-S; retry as M-WRG-S succeeds!
    model.pair_outcome = "series_mismatch_s"
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 4) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (4 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG_II
    )
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_RECEIVED_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG
    )

    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 4) is None
    pid_s = word_swapped_u32(REGISTER_BINDING_PRODUCT_ID, PRODUCT_ID_M_WRG)
    model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_s[REGISTER_BINDING_PRODUCT_ID], pid_s[REGISTER_BINDING_PRODUCT_ID + 1]],
    )
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 4) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (4 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    clock.now += 0.5
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_COMPLETED
    ]
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_PRODUCT_ID, 2)) == PRODUCT_ID_M_WRG
    )
    assert (
        _decode_word_swapped_u32(_read_words(model, 4, REGISTER_RECEIVED_PRODUCT_ID, 2))
        == PRODUCT_ID_M_WRG
    )
    assert model.units[4] == "s_plain"

    # REMOVE_NODE during an in-flight binding cancels the pending timer cleanly.
    assert model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 5) is None
    assert (
        model.write(GATEWAY_ADDRESS, REGISTER_BINDING_COMMAND, (5 << 8) | BINDING_MODE_BROADCAST)
        is None
    )
    assert model.write(GATEWAY_ADDRESS, REGISTER_REMOVE_NODE, 5) is None
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NOT_AVAILABLE
    ]

    # NODE_LIST_FULL (102) when all 15 unit slots (2..16) are occupied.
    full_model = MockGatewayModel(
        dict.fromkeys(range(2, 17), "ii_plain"),
        clock=clock,
        wall_clock=lambda: _WALL_CLOCK,
    )
    full_model.write_many(
        GATEWAY_ADDRESS,
        REGISTER_BINDING_PRODUCT_ID,
        [pid_ii[REGISTER_BINDING_PRODUCT_ID], pid_ii[REGISTER_BINDING_PRODUCT_ID + 1]],
    )
    assert full_model.write(GATEWAY_ADDRESS, REGISTER_CREATE_NODE, 2) is None
    assert _read_words(full_model, GATEWAY_ADDRESS, REGISTER_ACTUAL_BINDING_STATUS, 1) == [
        BINDING_STATUS_NODE_LIST_FULL
    ]


def test_unit_build_dates_and_readonly_diagnostic_tag_33() -> None:
    model, _ = _model({2: "ii_plain", 3: "ii_f", 4: "ii_fc", 5: "ii_fc_voc", 6: "s_plain"})

    # Unit build dates at 40009..40010 (default fw 2326 -> 2021-07-15; fw 2584 -> 2022-12-07).
    for slave in (2, 3, 4, 5, 6):
        assert _read_words(model, slave, REGISTER_SOFTWARE_BUILD_DATE, 2) == [2021, (15 << 8) | 7]
    regs_2584 = unit_registers("ii_plain", 0xA005, software_version=2584)
    assert regs_2584[REGISTER_SOFTWARE_BUILD_DATE] == 2022
    assert regs_2584[REGISTER_SOFTWARE_BUILD_DATE + 1] == (7 << 8) | 12

    # Tag 33 defaults per profile: 8 on plain, higher capability bits on -F / -FC / -VOC.
    expected_masks = {2: 8, 3: 24, 4: 56, 5: 120, 6: 8}
    for slave, mask in expected_masks.items():
        assert model.diagnostic_tag_value(slave, TAG_ID_AVAILABLE_INTERNAL_SENSORS) == mask
        assert _read_tag(model, slave, TAG_ID_AVAILABLE_INTERNAL_SENSORS) == mask
        # Writes to Tag 33 are strictly rejected with 0x02 over FC 0x06 and FC 0x10.
        assert (
            _write_tag(model, slave, TAG_ID_AVAILABLE_INTERNAL_SENSORS, 0) == ILLEGAL_DATA_ADDRESS
        )
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(
                slave, REGISTER_TAG_WRITE_ID, [TAG_ID_AVAILABLE_INTERNAL_SENSORS, 0, 0, 0]
            )
        assert exc_info.value.code == ILLEGAL_DATA_ADDRESS

    # Configurable via set_diagnostic_tag helper; set_tag rejects read-only Tag 33.
    model.set_diagnostic_tag(2, TAG_ID_AVAILABLE_INTERNAL_SENSORS, 0x0001_0008)
    assert _read_tag(model, 2, TAG_ID_AVAILABLE_INTERNAL_SENSORS) == 0x0001_0008
    with pytest.raises(ValueError):
        model.set_tag(2, TAG_ID_AVAILABLE_INTERNAL_SENSORS, 8)
    with pytest.raises(ValueError):
        model.set_diagnostic_tag(2, TAG_ID_AVAILABLE_INTERNAL_SENSORS, -1)
    with pytest.raises(ValueError):
        model.set_diagnostic_tag(2, 999, 8)
    with pytest.raises(ValueError):
        model.diagnostic_tag_value(2, 999)

    # refuse_tags([33]) makes Tag 33 select return 0x02 cleanly.
    model.refuse_tags(2, [TAG_ID_AVAILABLE_INTERNAL_SENSORS])
    assert (
        model.write(2, REGISTER_TAG_READ_SELECTOR, TAG_ID_AVAILABLE_INTERNAL_SENSORS)
        == ILLEGAL_DATA_ADDRESS
    )


def test_write_many_atomicity_on_gateway_and_units() -> None:
    model, _ = _model({2: "ii_fc_voc"})

    # Invalid framing bounds and non-u16 values fail with 0x03 without mutating state.
    for start, values in (
        (41120, []),
        (41120, [0] * (MAX_WRITE_REGISTER_COUNT + 1)),
        (0xFFFF, [1, 2]),
        (-1, [1]),
        (41120, [True]),
        (41120, [0x10000]),
    ):
        with pytest.raises(ModbusException) as exc_info:
            model.write_many(2, start, values)
        assert exc_info.value.code == ILLEGAL_DATA_VALUE

    # Gateway partial-error atomicity: valid DST + invalid TZ must NOT mutate DST!
    writes_before = model.writes
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, [0, 999])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE
    assert _read_words(model, GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [4, 60]
    assert model.writes == writes_before

    # Unit partial-error atomicity: spanning 41124..41125 (unmapped) leaves 41124 untouched.
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_PRESET_VALUE, [227, 0])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    assert model.peek(2, REGISTER_PRESET_VALUE) == [0]
    assert model.writes == writes_before

    # Unit atomic tag write via FC 0x10: invalid value leaves 40949..40951 and NVM untouched.
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_TAG_WRITE_ID, [13, 0, 999, 0])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE
    assert model.tag_value(2, 13) == 20
    assert model.writes == writes_before

    # Valid atomic FC 0x10 tag write succeeds and updates NVM + status register 40954.
    model.write_many(2, REGISTER_TAG_WRITE_ID, [13, 0, 25, 0])
    assert model.tag_value(2, 13) == 25
    assert _read_words(model, 2, REGISTER_TAG_WRITE_STATUS, 1) == [TAG_WRITE_STATUS_SUCCESS]

    # Valid atomic FC 0x10 mode + level write + FC 0x10 APPLY commit.
    model.write_many(2, REGISTER_MODE, [MODE_MANUAL, 100])
    assert _read_words(model, 2, REGISTER_MODE, 2) == [MODE_MANUAL, 100]
    model.write_many(2, REGISTER_APPLY, [0])
    assert _status_and_airflow(model, address=2) == ([MODE_MANUAL, 100, 100], [50, 50])

    # FC 0x10 tag read selector validates user tags, diagnostic Tag 33, refused tags, and unknown tags.
    model.write_many(2, REGISTER_TAG_READ_SELECTOR, [13])
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_TAG_VALUE_LOW, 2)) == 25
    model.write_many(2, REGISTER_TAG_READ_SELECTOR, [TAG_ID_AVAILABLE_INTERNAL_SENSORS])
    assert _decode_word_swapped_u32(_read_words(model, 2, REGISTER_TAG_VALUE_LOW, 2)) == 120
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_TAG_READ_SELECTOR, [999])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    model.refuse_tags(2, [13])
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_TAG_READ_SELECTOR, [13])
    assert exc_info.value.code == ILLEGAL_DATA_ADDRESS
    model.refuse_tags(2, [13], refused=False)

    # Atomic FC 0x10 schedule slot write + READ/ADD/invalid-slot schedule command validation.
    model.write_many(2, REGISTER_SCHEDULE_SLOT, [0, 0, 8, 0, MODE_MANUAL, PRESET_MODE_CODE_LOW, 0])
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_SCHEDULE_COMMAND, [99])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE
    model.write_many(2, REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_ADD])
    assert len(model.schedule_points(2)) == 1
    model.write_many(2, REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_READ])
    assert _read_words(model, 2, REGISTER_SCHEDULE_SLOT, 7) == [
        0,
        0,
        8,
        0,
        MODE_MANUAL,
        PRESET_MODE_CODE_LOW,
        0,
    ]
    model.write_many(2, REGISTER_SCHEDULE_SLOT, [99])
    with pytest.raises(ModbusException) as exc_info:
        model.write_many(2, REGISTER_SCHEDULE_COMMAND, [SCHEDULE_COMMAND_READ])
    assert exc_info.value.code == ILLEGAL_DATA_VALUE


async def test_rtu_and_mbap_fc10_framing_and_faults(socket_enabled: None) -> None:
    gateway = RtuTcpMockGateway({2: "ii_fc_voc"})
    rtu_port = await gateway.start("127.0.0.1", 0)
    bridge = MbapRtuTcpMockBridge("127.0.0.1", rtu_port)
    mbap_port = await bridge.start("127.0.0.1", 0)
    try:
        async with _open_tcp(rtu_port) as (reader, writer):
            # Valid RTU FC 0x10 to Slave 1 (43000..43001 = M-WRG-II PID).
            writer.write(_fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_ID, [0xC874, 0x0001]))
            await writer.drain()
            reply = await asyncio.wait_for(reader.readexactly(8), 2)
            assert reply == rtu_frame(
                bytes((1, 0x10)) + request_echo(REGISTER_BINDING_PRODUCT_ID, 2)
            )
            assert gateway.model.peek(1, REGISTER_BINDING_PRODUCT_ID, 2) == [0xC874, 0x0001]

            # Valid RTU FC 0x10 to Unit 2 (41120..41121).
            writer.write(_fc10_rtu_frame(2, REGISTER_MODE, [MODE_MANUAL, 120]))
            await writer.drain()
            reply = await asyncio.wait_for(reader.readexactly(8), 2)
            assert reply == rtu_frame(bytes((2, 0x10)) + request_echo(REGISTER_MODE, 2))
            assert gateway.model.peek(2, REGISTER_MODE, 2) == [MODE_MANUAL, 120]

            # Invalid quantity (0) and mismatched byte_count return 0x90 0x03.
            writer.write(
                _fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_ID, [], quantity=0, byte_count=0)
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((1, 0x90, 0x03))
            )

            writer.write(
                _fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_ID, [0xC874], quantity=2, byte_count=2)
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((1, 0x90, 0x03))
            )

            # Forbidden FC 0x10 to 41107 returns 0x90 0x02.
            writer.write(
                _fc10_rtu_frame(1, REGISTER_GATEWAY_RESET_COMMAND, [GATEWAY_SOFT_REBOOT_MAGIC])
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(5), 2) == rtu_frame(
                bytes((1, 0x90, 0x02))
            )

            # Frame distortion faults on FC 0x10 (wrong-address and wrong-value).
            gateway.inject_fault("wrong-address", 1)
            writer.write(_fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_SERIAL, [0x1234, 0x0000]))
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(8), 2) == rtu_frame(
                bytes((1, 0x10)) + request_echo(REGISTER_BINDING_PRODUCT_SERIAL + 1, 2)
            )

            gateway.inject_fault("wrong-value", 1)
            writer.write(_fc10_rtu_frame(1, REGISTER_BINDING_PRODUCT_SERIAL, [0x5678, 0x0000]))
            await writer.drain()
            assert await asyncio.wait_for(reader.readexactly(8), 2) == rtu_frame(
                bytes((1, 0x10)) + request_echo(REGISTER_BINDING_PRODUCT_SERIAL, 3)
            )

        # Truncated RTU FC 0x10 frame closes client cleanly.
        async with _open_tcp(rtu_port) as (reader, writer):
            writer.write(bytes((1, 0x10, 0xA7, 0xF8)))
            await writer.drain()
            writer.write_eof()
            assert await asyncio.wait_for(reader.read(), 2) == b""

        # MBAP FC 0x10 requests, replies, exceptions, and malformed PDUs.
        async with _open_tcp(mbap_port) as (reader, writer):
            # Valid MBAP FC 0x10 write to gateway 41021..41022.
            writer.write(
                _mbap_frame(7, 1, _fc10_pdu(REGISTER_GATEWAY_DST_TYPE, [0, (-60) & 0xFFFF]))
            )
            await writer.drain()
            assert await asyncio.wait_for(_read_mbap_reply(reader), 2) == (
                7,
                bytes((0x10,)) + request_echo(REGISTER_GATEWAY_DST_TYPE, 2),
            )
            assert gateway.model.peek(1, REGISTER_GATEWAY_DST_TYPE, 2) == [0, (-60) & 0xFFFF]

            # Valid MBAP FC 0x10 write to unit 2 tag registers 40949..40952.
            writer.write(_mbap_frame(8, 2, _fc10_pdu(REGISTER_TAG_WRITE_ID, [14, 0, 35, 0])))
            await writer.drain()
            assert await asyncio.wait_for(_read_mbap_reply(reader), 2) == (
                8,
                bytes((0x10,)) + request_echo(REGISTER_TAG_WRITE_ID, 4),
            )
            assert gateway.model.tag_value(2, 14) == 35

            # Exception forwarded cleanly over MBAP (FC 0x10 to UTC clock 41015..41016 -> 0x90 0x02).
            writer.write(_mbap_frame(9, 1, _fc10_pdu(REGISTER_GATEWAY_UTC_CLOCK, [0, 0])))
            await writer.drain()
            assert await asyncio.wait_for(_read_mbap_reply(reader), 2) == (9, bytes((0x90, 0x02)))

            # Malformed MBAP FC 0x10 PDU (byte_count doesn't match remaining bytes) closes client.
            writer.write(
                _mbap_frame(10, 1, bytes((0x10, 0xA7, 0xF8, 0x00, 0x01, 0x04, 0x00, 0x01)))
            )
            await writer.drain()
            assert await asyncio.wait_for(reader.read(), 2) == b""
    finally:
        await bridge.close()
        await gateway.close()


def test_cli_empty_gateway_and_commissioning_flags() -> None:
    # parse_units("none") returns {}, and CLI --units accepts both "none" and "".
    assert parse_units("none") == {}
    assert parse_units(" NONE ") == {}
    assert parse_args(["--units", "none"]).units == {}
    assert parse_args(["--units", ""]).units == {}

    empty_gw = build_gateway(
        parse_args(
            [
                "--units",
                "none",
                "--mock-tz-offset",
                "-300",
                "--mock-dst-type",
                "0",
                "--mock-no-ntp",
                "--mock-pair-outcome",
                "series_mismatch_s",
                "--mock-pair-delay",
                "0.25",
                "--mock-pair-profile",
                "ii_fc",
            ]
        )
    )
    assert empty_gw.model.units == {}
    assert empty_gw.model.paired == []
    assert empty_gw.model.no_ntp is True
    assert empty_gw.model.pair_outcome == "series_mismatch_s"
    assert empty_gw.model.pair_delay == 0.25
    assert empty_gw.model.pair_profile == "ii_fc"
    empty_gw.model.pair_profile = "s_f"
    assert empty_gw.model.pair_profile == "s_f"
    with pytest.raises(ValueError, match="unknown profile"):
        empty_gw.model.pair_profile = "bogus"
    assert empty_gw.model.peek(GATEWAY_ADDRESS, REGISTER_GATEWAY_DST_TYPE, 2) == [
        0,
        (-300) & 0xFFFF,
    ]

    # Invalid commissioning CLI arguments and model arguments are rejected cleanly.
    for bad_argv in (
        ["--mock-tz-offset", "-721"],
        ["--mock-tz-offset", "841"],
        ["--mock-dst-type", "2"],
        ["--mock-pair-outcome", "bogus"],
        ["--mock-pair-delay", "-0.1"],
        ["--mock-pair-delay", "nan"],
        ["--mock-pair-profile", "unknown_profile"],
    ):
        with pytest.raises(SystemExit):
            parse_args(bad_argv)

    with pytest.raises(ValueError, match="timezone offset"):
        MockGatewayModel({}, tz_offset=-721)
    with pytest.raises(ValueError, match="daylight saving"):
        MockGatewayModel({}, dst_type=2)
    with pytest.raises(ValueError, match="no_ntp"):
        MockGatewayModel({}, no_ntp=1)  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="pair outcome"):
        MockGatewayModel({}, pair_outcome="invalid")  # type: ignore[arg-type]
    with pytest.raises(ValueError, match="pair delay"):
        MockGatewayModel({}, pair_delay=-1)
    with pytest.raises(ValueError, match="unknown profile"):
        MockGatewayModel({}, pair_profile="nope")
