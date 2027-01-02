"""Tests for tag protocol, weekly schedule CRUD, app programs, and transport pacing."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest
from modbus_connection import (
    AcknowledgeError,
    ClientClosedError,
    IllegalDataAddressError,
    IllegalDataValueError,
    ModbusConnectionError,
    ModbusProtocolError,
    ModbusTimeoutError,
    ModbusUnit,
)
from modbus_connection.mock import MockModbusUnit, WriteEvent

from custom_components.meltem_ventilation.const import (
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_NIGHT,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_MODE,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULER_COMMAND,
    REGISTER_TAG_READ_SELECTOR,
    REGISTER_TAG_VALUE_LOW,
    REGISTER_TAG_WRITE_ID,
    REGISTER_TAG_WRITE_STATUS,
    REGISTER_TAG_WRITE_SUBINDEX,
    REGISTER_TAG_WRITE_VALUE_HIGH,
    REGISTER_TAG_WRITE_VALUE_LOW,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    SCHEDULE_COMMAND_DELETE_ALL,
    SCHEDULE_COMMAND_EDIT,
    SCHEDULE_COMMAND_READ,
    SCHEDULE_POLL_RETRY_SECONDS,
    SCHEDULE_SETTLE_SECONDS,
    SCHEDULER_COMMAND_CLEAR,
    SCHEDULER_COMMAND_DISABLE,
    SCHEDULER_COMMAND_ENABLE,
    TAG_READ_RETRY_SETTLE_SECONDS,
    TAG_READ_SETTLE_SECONDS,
    TAG_WRITE_SETTLE_SECONDS,
    TAG_WRITE_STATUS_RETRY_SECONDS,
    TAG_WRITE_STATUS_SUCCESS,
    TRANSPORT_READ_RECOVERY_SECONDS,
    WRITE_KEY_TIME_PROGRAM,
)
from custom_components.meltem_ventilation.device import (
    MeltemRoomDevice,
    PolicyUnit,
    TransportPolicy,
)
from custom_components.meltem_ventilation.device.components import (
    ModeBlock,
    ScheduleControl,
    ScheduleSlot,
)
from custom_components.meltem_ventilation.device.transport import ReadQuarantinedError
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    MeltemSettingBusyError,
    MeltemUnsupportedSettingError,
    translate_setting_modbus_error,
)
from custom_components.meltem_ventilation.mode_codec import (
    CLEAR_INTENSIVE,
    CLEAR_SCHEDULER,
    ModeRead,
    apply_mode_read,
    clear_intensive_writes,
    operating_mode_writes,
    operation_mode_options,
    preset_mode_writes,
    time_program_writes,
)
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    RoomConfig,
    RoomState,
    ScheduleSwitchPoint,
    sensor_control_options,
)
from custom_components.meltem_ventilation.write_confirmation import (
    BASE_MODE_WRITES,
    write_group,
)
from custom_components.meltem_ventilation.write_confirmation import (
    readback_value as _readback_value,
)

from .common import read_events

pytestmark = pytest.mark.usefixtures("sleeps")

_II_PLAIN = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_S_PLAIN = replace(_II_PLAIN, profile="s_plain")
_II_F = replace(_II_PLAIN, profile="ii_f")
_S_F = replace(_II_PLAIN, profile="s_f")
_II_FC = replace(_II_PLAIN, profile="ii_fc")
_II_FC_VOC = replace(_II_PLAIN, profile="ii_fc_voc")


@pytest.fixture(name="writes")
def writes_fixture(unit: MockModbusUnit) -> list[WriteEvent]:
    recorded: list[WriteEvent] = []
    unit.on_write(recorded.append)
    return recorded


def _holding_writes(writes: list[WriteEvent]) -> list[tuple[int, int]]:
    return [(event.address, int(event.values[0])) for event in writes if len(event.values) == 1]


def _holding_reads(unit: MockModbusUnit) -> list[tuple[int, int]]:
    return read_events(unit, register_type="holding")


class TestSettingErrorTranslation:
    def test_translate_setting_modbus_error_maps_all_subclasses(self) -> None:
        connected_unit = AsyncMock(spec=ModbusUnit)
        connected_unit.connected = True
        disconnected_unit = AsyncMock(spec=ModbusUnit)
        disconnected_unit.connected = False

        assert isinstance(
            translate_setting_modbus_error(ReadQuarantinedError("paused"), connected_unit),
            MeltemReadQuarantinedError,
        )
        assert isinstance(
            translate_setting_modbus_error(ModbusConnectionError("gone"), connected_unit),
            MeltemConnectionError,
        )
        assert isinstance(
            translate_setting_modbus_error(ModbusTimeoutError("silent"), disconnected_unit),
            MeltemConnectionError,
        )
        assert isinstance(
            translate_setting_modbus_error(IllegalDataAddressError(), connected_unit),
            MeltemUnsupportedSettingError,
        )
        assert isinstance(
            translate_setting_modbus_error(IllegalDataValueError(), connected_unit),
            MeltemUnsupportedSettingError,
        )
        assert isinstance(
            translate_setting_modbus_error(AcknowledgeError(), connected_unit),
            MeltemSettingBusyError,
        )
        generic = translate_setting_modbus_error(ModbusTimeoutError("silent"), connected_unit)
        assert type(generic) is MeltemModbusError


class TestModeCodecAppParity:
    def test_operation_mode_options_all_profiles_without_changing_sensor_control_options(
        self,
    ) -> None:
        assert operation_mode_options(_S_PLAIN) == ["inactive", "interval", "night_ventilation"]
        assert operation_mode_options(_II_PLAIN) == ["inactive", "interval", "night_ventilation"]
        assert sensor_control_options(_S_PLAIN) == []
        assert sensor_control_options(_II_PLAIN) == []

        assert operation_mode_options(_S_F) == [
            "inactive",
            "humidity_control",
            "interval",
            "temperature_program",
            "night_ventilation",
        ]
        assert operation_mode_options(_II_F) == [
            "inactive",
            "humidity_control",
            "interval",
            "temperature_program",
            "night_ventilation",
        ]
        assert sensor_control_options(_II_F) == ["humidity_control"]

        expected_fc = [
            "inactive",
            "humidity_control",
            "co2_control",
            "automatic",
            "interval",
            "temperature_program",
            "night_ventilation",
        ]
        assert operation_mode_options(_II_FC) == expected_fc
        assert operation_mode_options(_II_FC_VOC) == expected_fc
        assert sensor_control_options(_II_FC) == ["humidity_control", "co2_control", "automatic"]

    def test_writable_app_programs_and_profile_gating(self) -> None:
        assert operating_mode_writes(_II_PLAIN, "interval", 0, 0) == (
            ("mode", MODE_MANUAL),
            ("current_level", PRESET_MODE_CODE_INTERVAL),
        )
        assert operating_mode_writes(_S_PLAIN, "night_ventilation", 0, 0, clear_intensive=True) == (
            *CLEAR_INTENSIVE,
            ("mode", MODE_MANUAL),
            ("current_level", PRESET_MODE_CODE_NIGHT),
        )
        assert operating_mode_writes(_II_F, "temperature_program", 0, 0) == (
            ("mode", MODE_SENSOR_CONTROL),
            ("current_level", MODE_TEMPERATURE_PROGRAM_VALUE),
        )
        with pytest.raises(MeltemModbusError, match="Unsupported operating mode"):
            operating_mode_writes(_II_PLAIN, "temperature_program", 0, 0)
        with pytest.raises(MeltemModbusError, match="Unsupported operating mode"):
            operating_mode_writes(_S_PLAIN, "temperature_program", 0, 0)

    def test_time_program_writes_and_clear_stale_scheduler_plumbing(self) -> None:
        assert time_program_writes(True) == (("scheduler_command", SCHEDULER_COMMAND_ENABLE),)
        assert time_program_writes(False) == (("scheduler_command", SCHEDULER_COMMAND_DISABLE),)
        assert time_program_writes(True, clear_stale_intensive=True) == (
            *CLEAR_INTENSIVE,
            ("scheduler_command", SCHEDULER_COMMAND_ENABLE),
        )
        assert operating_mode_writes(_II_PLAIN, "off", 0, 0, clear_stale_scheduler=True) == (
            *CLEAR_INTENSIVE,
            ("mode", MODE_OFF),
            ("current_level", 0),
            *CLEAR_SCHEDULER,
        )
        assert operating_mode_writes(_II_PLAIN, "manual", 50, 50, clear_stale_scheduler=True) == (
            ("mode", MODE_MANUAL),
            ("current_level", 100),
            *CLEAR_SCHEDULER,
        )
        assert operating_mode_writes(
            _II_PLAIN, "unbalanced", 50, 25, clear_stale_scheduler=True
        ) == (
            ("mode", MODE_UNBALANCED),
            ("current_level", 100),
            ("extract_target_level", 50),
            *CLEAR_SCHEDULER,
        )
        assert operating_mode_writes(_II_PLAIN, "interval", 0, 0, clear_stale_scheduler=True) == (
            ("mode", MODE_MANUAL),
            ("current_level", PRESET_MODE_CODE_INTERVAL),
            *CLEAR_SCHEDULER,
        )
        assert operating_mode_writes(
            _II_F, "humidity_control", 0, 0, clear_stale_scheduler=True
        ) == (("mode", MODE_SENSOR_CONTROL), ("current_level", 112), *CLEAR_SCHEDULER)
        assert preset_mode_writes(_II_PLAIN, "low", clear_stale_scheduler=True) == (
            *CLEAR_INTENSIVE,
            ("mode", MODE_MANUAL),
            ("current_level", PRESET_MODE_CODE_LOW),
            *CLEAR_SCHEDULER,
        )
        assert preset_mode_writes(_II_PLAIN, "intensive", clear_stale_scheduler=True) == (
            ("preset_mode", MODE_MANUAL),
            ("preset_value", 227),
            *CLEAR_SCHEDULER,
        )
        assert clear_intensive_writes(_II_PLAIN, None, clear_stale_scheduler=True) == (
            *CLEAR_INTENSIVE,
            *CLEAR_SCHEDULER,
        )

    def test_decode_target_level_clamps_code_210_on_m_wrg_s(self) -> None:
        s_state = apply_mode_read(
            _S_PLAIN,
            EMPTY_ROOM_STATE,
            ModeRead(mode=MODE_UNBALANCED, current_level=210, extract_target_level=209),
        )
        assert s_state.target_level == 97
        assert s_state.extract_target_level == 90

        ii_state = apply_mode_read(
            _II_PLAIN,
            EMPTY_ROOM_STATE,
            ModeRead(mode=MODE_MANUAL, current_level=210, extract_target_level=0),
        )
        assert ii_state.target_level == 100

        # Codes above 210 remain non-target codes and return None.
        out_of_range = apply_mode_read(
            _S_PLAIN,
            EMPTY_ROOM_STATE,
            ModeRead(mode=MODE_UNBALANCED, current_level=211, extract_target_level=228),
        )
        assert out_of_range.target_level is None
        assert out_of_range.extract_target_level is None


class TestComponentRangesAndDeviceBoundaries:
    def test_register_ranges_exclude_unmapped_holes(self) -> None:
        assert ModeBlock.register_ranges == ((41120, 41124), (41126, 41126))
        assert ScheduleControl.register_ranges == ((49000, 49002),)
        assert ScheduleSlot.register_ranges == ((49011, 49017),)

    async def test_raw_tag_components_stay_private_and_enforce_allowlist(
        self, unit: MockModbusUnit, writes: list[WriteEvent]
    ) -> None:
        device = MeltemRoomDevice(unit, exhaust_temperature_only=True, has_co2=False)
        assert not hasattr(device, "tag_read_selector")
        assert not hasattr(device, "tag_write")
        assert not hasattr(device, "tag_value")
        assert not hasattr(device, "tag_write_status")

        with pytest.raises(ValueError, match="allowlist"):
            await device.async_select_tag_read(0)
        with pytest.raises(ValueError, match="allowlist"):
            await device.async_select_tag_read(True)
        with pytest.raises(ValueError, match="allowlist"):
            await device.async_write_tag_field("tag_id", 60110)
        with pytest.raises(ValueError, match="allowlist"):
            await device.async_write_tag_field("tag_id", False)
        assert _holding_writes(writes) == []


class TestTransportPolicyProtocolSupport:
    async def test_async_sleep_completes_and_wakes_immediately_on_shutdown(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        sleeps: list[float] = []

        async def _record_sleep(seconds: float) -> None:
            sleeps.append(seconds)

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _record_sleep
        )
        policy = TransportPolicy(
            disconnect_after_timeouts=3,
            link_quiet_seconds=0,
            connection_retry_delay=5.0,
        )
        await policy.async_sleep(0.30)
        assert sleeps == [0.30]

        policy.shutdown()
        with pytest.raises(ClientClosedError):
            await policy.async_sleep(0.30)

        # Wake an active waiter when shutdown() fires mid-sleep.
        policy2 = TransportPolicy(
            disconnect_after_timeouts=3,
            link_quiet_seconds=0,
            connection_retry_delay=5.0,
        )
        sleeping = asyncio.Event()
        never = asyncio.Event()

        async def _blocking_sleep(_seconds: float) -> None:
            sleeping.set()
            await never.wait()

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _blocking_sleep
        )
        task = asyncio.create_task(policy2.async_sleep(10.0))
        try:
            await asyncio.wait_for(sleeping.wait(), 5)
            policy2.shutdown()
            with pytest.raises(ClientClosedError):
                await asyncio.wait_for(task, 1)
        finally:
            never.set()
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

    async def test_selector_writes_respect_quarantine_rate_and_no_timeout_retry(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        clock = SimpleNamespace(now=100.0)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )

        async def _advance(seconds: float) -> None:
            clock.now += seconds

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep", _advance
        )
        policy = TransportPolicy(
            disconnect_after_timeouts=3,
            link_quiet_seconds=0,
            connection_retry_delay=5.0,
        )
        policy.update_request_rate(2.0)  # 0.5 s spacing
        mock_unit = AsyncMock()
        wrapped = PolicyUnit(mock_unit, 2, policy)

        # Paced selector writes observe 0.5 s spacing between telegrams.
        times: list[float] = []

        async def _write(_addr: int, _val: int) -> None:
            times.append(clock.now)

        mock_unit.write_register.side_effect = _write
        with policy.selector_writes():
            await wrapped.write_register(REGISTER_SCHEDULE_SLOT, 0)
            await wrapped.write_register(REGISTER_SCHEDULE_COMMAND, 0)
        assert times == pytest.approx([100.0, 100.5])

        # Selector write timeout does NOT retry and quarantines reads for that unit.
        mock_unit.write_register.reset_mock(side_effect=True)
        mock_unit.write_register.side_effect = ModbusTimeoutError("silent")
        with policy.selector_writes(), pytest.raises(ModbusTimeoutError):
            await wrapped.write_register(REGISTER_TAG_READ_SELECTOR, 11)
        assert mock_unit.write_register.await_count == 1
        assert policy.read_delayed(2)

        # Subsequent selector write is blocked before touching the wire.
        mock_unit.write_register.reset_mock(side_effect=True)
        with policy.selector_writes(), pytest.raises(ReadQuarantinedError):
            await wrapped.write_register(REGISTER_TAG_READ_SELECTOR, 11)
        mock_unit.write_register.assert_not_awaited()

        # After recovery window, connection error on selector also fails without retry.
        clock.now += TRANSPORT_READ_RECOVERY_SECONDS
        mock_unit.write_register.side_effect = ModbusConnectionError("lost")
        with policy.selector_writes(), pytest.raises(ModbusConnectionError):
            await wrapped.write_register(REGISTER_TAG_READ_SELECTOR, 11)
        assert mock_unit.write_register.await_count == 1


class TestTagProtocolClient:
    async def test_read_device_setting_happy_path_and_types(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        sleeps: list[float],
    ) -> None:
        unit.holding[REGISTER_TAG_VALUE_LOW] = [60, 0]
        assert await client.read_device_setting(_II_F, 15) == 60
        assert _holding_writes(writes) == [(REGISTER_TAG_READ_SELECTOR, 15)]
        assert _holding_reads(unit) == [(REGISTER_TAG_VALUE_LOW, 2)]
        assert sleeps == [TAG_READ_SETTLE_SECONDS]

        # Temperature tag (81) scales raw / 2.0.
        unit.holding[REGISTER_TAG_VALUE_LOW] = [7, 0]
        assert await client.read_device_setting(_II_F, 81) == 3.5

        # Switch tag (10) decodes to bool.
        unit.holding[REGISTER_TAG_VALUE_LOW] = [1, 0]
        assert await client.read_device_setting(_II_F, 10) is True

    async def test_read_device_setting_rejects_forbidden_and_incompatible_without_io(
        self, client: MeltemModbusClient, unit: MockModbusUnit, writes: list[WriteEvent]
    ) -> None:
        with pytest.raises(MeltemModbusError, match="Forbidden or unknown"):
            await client.read_device_setting(_II_PLAIN, 60110)
        with pytest.raises(MeltemModbusError, match="not supported on profile"):
            await client.read_device_setting(_S_PLAIN, 58)
        assert _holding_writes(writes) == []
        assert _holding_reads(unit) == []

    async def test_read_device_setting_pre_selector_quarantine_skips_wire(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
    ) -> None:
        # Put unit 2 into read quarantine via a timed-out read.
        unit.fail_read(REGISTER_TAG_VALUE_LOW, ModbusTimeoutError("silent"))
        with pytest.raises(MeltemModbusError):
            await client.read_device_setting(_II_PLAIN, 11)
        assert client.read_quarantined(2)

        writes.clear()
        unit.read_events.clear()
        with pytest.raises(MeltemReadQuarantinedError, match="reads are paused"):
            await client.read_device_setting(_II_PLAIN, 11)
        assert _holding_writes(writes) == []
        assert _holding_reads(unit) == []

    async def test_read_device_setting_settle_retries_on_busy_implausible_and_none(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        sleeps: list[float],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # 1) Retry once on 0x05 AcknowledgeError -> succeeds on second attempt.
        original_read = unit.read_holding_registers
        attempts = 0

        async def _busy_once(address: int, count: int) -> list[int]:
            nonlocal attempts
            attempts += 1
            if attempts == 1:
                raise AcknowledgeError()
            return [45, 0]

        monkeypatch.setattr(unit, "read_holding_registers", _busy_once)
        assert await client.read_device_setting(_II_PLAIN, 14) == 45
        assert sleeps == [TAG_READ_SETTLE_SECONDS, TAG_READ_RETRY_SETTLE_SECONDS]

        # 2) Persistent 0x05 raises MeltemSettingBusyError after retry.
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=AcknowledgeError())
        )
        with pytest.raises(MeltemSettingBusyError, match="busy"):
            await client.read_device_setting(_II_PLAIN, 14)

        # 3) Implausible value on first read, valid on settle retry.
        sleeps.clear()
        values = iter([[999, 0], [30, 0]])
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(side_effect=lambda _a, _c: next(values)),
        )
        assert await client.read_device_setting(_II_PLAIN, 14) == 30
        assert sleeps == [TAG_READ_SETTLE_SECONDS, TAG_READ_RETRY_SETTLE_SECONDS]

        # 4) Implausible on both reads raises MeltemModbusError.
        monkeypatch.setattr(unit, "read_holding_registers", AsyncMock(return_value=[999, 0]))
        with pytest.raises(MeltemModbusError, match="Implausible"):
            await client.read_device_setting(_II_PLAIN, 14)

        # 5) 0x02 raises MeltemUnsupportedSettingError immediately without retry.
        sleeps.clear()
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=IllegalDataAddressError())
        )
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.read_device_setting(_II_PLAIN, 14)
        assert sleeps == [TAG_READ_SETTLE_SECONDS]

        # 6) None value retried once, then raises MeltemModbusError.
        monkeypatch.setattr(unit, "read_holding_registers", original_read)
        device = client._room_device(_II_PLAIN)
        monkeypatch.setattr(device, "async_read_tag_value", AsyncMock(side_effect=[None, 25]))
        assert await client.read_device_setting(_II_PLAIN, 14) == 25
        monkeypatch.setattr(device, "async_read_tag_value", AsyncMock(return_value=None))
        with pytest.raises(MeltemModbusError, match="returned no value"):
            await client.read_device_setting(_II_PLAIN, 14)

    async def test_read_device_setting_translates_selector_and_retry_sleep_errors(
        self, client: MeltemModbusClient, unit: MockModbusUnit, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        unit.fail_write(REGISTER_TAG_READ_SELECTOR, IllegalDataAddressError())
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.read_device_setting(_II_PLAIN, 11)

        unit.fail_write(REGISTER_TAG_READ_SELECTOR, None)
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=AcknowledgeError())
        )
        sleep_calls = 0

        async def _close_on_retry(_seconds: float) -> None:
            nonlocal sleep_calls
            sleep_calls += 1
            if sleep_calls == 2:
                client.shutdown()
                raise ClientClosedError("closed")

        monkeypatch.setattr(client._policy, "async_sleep", _close_on_retry)
        with pytest.raises(MeltemModbusError):
            await client.read_device_setting(_II_PLAIN, 11)

    async def test_write_device_setting_happy_path_and_s_profile_rounding(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        sleeps: list[float],
    ) -> None:
        unit.holding[REGISTER_TAG_WRITE_STATUS] = [TAG_WRITE_STATUS_SUCCESS]
        unit.holding[REGISTER_TAG_VALUE_LOW] = [100, 0]

        # On M-WRG-S, 97 rounds to nominal 100 (step 10), never clamped to 97.
        result = await client.write_device_setting(_S_PLAIN, 11, 97)
        assert result == 100
        assert client.staged_tag_id(2) is None
        assert _holding_writes(writes) == [
            (REGISTER_TAG_WRITE_ID, 11),
            (REGISTER_TAG_WRITE_SUBINDEX, 0),
            (REGISTER_TAG_WRITE_VALUE_LOW, 100),
            (REGISTER_TAG_WRITE_VALUE_HIGH, 0),
            (REGISTER_TAG_READ_SELECTOR, 11),
        ]
        assert _holding_reads(unit) == [
            (REGISTER_TAG_WRITE_STATUS, 1),
            (REGISTER_TAG_VALUE_LOW, 2),
        ]
        assert sleeps == [TAG_WRITE_SETTLE_SECONDS, TAG_READ_SETTLE_SECONDS]

        # Scaled temperature tag (81): 3.25 -> raw 7 -> 3.5.
        writes.clear()
        unit.holding[REGISTER_TAG_VALUE_LOW] = [7, 0]
        assert await client.write_device_setting(_II_F, 81, 3.25) == 3.5
        assert _holding_writes(writes)[:4] == [
            (REGISTER_TAG_WRITE_ID, 81),
            (REGISTER_TAG_WRITE_SUBINDEX, 0),
            (REGISTER_TAG_WRITE_VALUE_LOW, 7),
            (REGISTER_TAG_WRITE_VALUE_HIGH, 0),
        ]

    async def test_write_device_setting_status_retries_and_readback_mismatch(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        sleeps: list[float],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # 1) 40954 returns 0x05 once then 2; readback mismatches once then settles on retry.
        status_responses: list[object] = [AcknowledgeError(), [TAG_WRITE_STATUS_SUCCESS]]
        readback_responses: list[list[int]] = [[10, 0], [50, 0]]

        async def _read(address: int, _count: int) -> list[int]:
            if address == REGISTER_TAG_WRITE_STATUS:
                item = status_responses.pop(0)
                if isinstance(item, Exception):
                    raise item
                assert isinstance(item, list)
                return item
            return readback_responses.pop(0)

        monkeypatch.setattr(unit, "read_holding_registers", _read)
        assert await client.write_device_setting(_II_PLAIN, 14, 50) == 50
        assert sleeps == [
            TAG_WRITE_SETTLE_SECONDS,
            TAG_WRITE_STATUS_RETRY_SECONDS,
            TAG_READ_SETTLE_SECONDS,
            TAG_READ_RETRY_SETTLE_SECONDS,
        ]

        # 2) 40954 == 2 but readback stays stale on both attempts -> raises MeltemModbusError.
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(
                side_effect=lambda addr, _c: (
                    [TAG_WRITE_STATUS_SUCCESS] if addr == REGISTER_TAG_WRITE_STATUS else [10, 0]
                )
            ),
        )
        with pytest.raises(MeltemModbusError, match="readback mismatch"):
            await client.write_device_setting(_II_PLAIN, 14, 50)

        # 3) 40954 stays 0x05 for all retries -> still attempts readback, raises BusyError.
        writes.clear()

        async def _always_busy_status(addr: int, _c: int) -> list[int]:
            if addr == REGISTER_TAG_WRITE_STATUS:
                raise AcknowledgeError()
            return [10, 0]

        monkeypatch.setattr(unit, "read_holding_registers", _always_busy_status)
        with pytest.raises(MeltemSettingBusyError, match="busy"):
            await client.write_device_setting(_II_PLAIN, 14, 50)
        assert (REGISTER_TAG_READ_SELECTOR, 14) in _holding_writes(writes)

        # 4) 40954 returns non-2 (e.g. 3) -> still attempts readback, raises MeltemModbusError.
        writes.clear()
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(
                side_effect=lambda addr, _c: [3] if addr == REGISTER_TAG_WRITE_STATUS else [10, 0]
            ),
        )
        with pytest.raises(MeltemModbusError, match="with status 3"):
            await client.write_device_setting(_II_PLAIN, 14, 50)
        assert (REGISTER_TAG_READ_SELECTOR, 14) in _holding_writes(writes)

        # 5) 40954 raises IllegalDataAddressError, readback fails non-connection -> surfaces Unsupported.
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(side_effect=IllegalDataAddressError()),
        )
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.write_device_setting(_II_PLAIN, 14, 50)

        # 6) 40954 non-2 and readback drops connection -> MeltemConnectionError propagates.
        async def _bad_status_then_disconnect(addr: int, _c: int) -> list[int]:
            if addr == REGISTER_TAG_WRITE_STATUS:
                return [1]
            raise ModbusConnectionError("lost")

        monkeypatch.setattr(unit, "read_holding_registers", _bad_status_then_disconnect)
        with pytest.raises(MeltemConnectionError, match="Lost the Meltem gateway"):
            await client.write_device_setting(_II_PLAIN, 14, 50)

        # 7) 40954 itself drops connection -> MeltemConnectionError propagates immediately.
        client._policy._unanswered_reads.clear()
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=ModbusConnectionError("lost"))
        )
        with pytest.raises(MeltemConnectionError, match="Lost the Meltem gateway"):
            await client.write_device_setting(_II_PLAIN, 14, 50)

    async def test_write_device_setting_poll_sleep_errors_are_translated(
        self, client: MeltemModbusClient, unit: MockModbusUnit, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            client._policy,
            "async_sleep",
            AsyncMock(side_effect=ClientClosedError("closed")),
        )
        with pytest.raises(MeltemModbusError):
            await client.write_device_setting(_II_PLAIN, 14, 50)

        # Error on retry sleep inside status loop.
        sleep_calls = 0

        async def _fail_second_sleep(_seconds: float) -> None:
            nonlocal sleep_calls
            sleep_calls += 1
            if sleep_calls == 2:
                raise ClientClosedError("closed")

        monkeypatch.setattr(client._policy, "async_sleep", _fail_second_sleep)
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=AcknowledgeError())
        )
        with pytest.raises(MeltemModbusError):
            await client.write_device_setting(_II_PLAIN, 14, 50)

    async def test_write_device_setting_tracks_staged_tag_id_on_interruption(
        self, client: MeltemModbusClient, unit: MockModbusUnit, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        # Rejection on first register leaves nothing staged.
        unit.fail_write(REGISTER_TAG_WRITE_ID, IllegalDataValueError())
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.write_device_setting(_II_PLAIN, 13, 20)
        assert client.staged_tag_id(2) is None

        # Mid-flight exception on value_low (after 40949/40950) marks tag as staged.
        unit.fail_write(REGISTER_TAG_WRITE_ID, None)
        unit.fail_write(REGISTER_TAG_WRITE_VALUE_LOW, IllegalDataValueError())
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.write_device_setting(_II_PLAIN, 13, 20)
        assert client.staged_tag_id(2) == 13

        # Timeout on first register also marks tag as staged (may have reached unit).
        unit.fail_write(REGISTER_TAG_WRITE_VALUE_LOW, None)
        unit.fail_write(REGISTER_TAG_WRITE_ID, ModbusTimeoutError("silent"))
        with pytest.raises(MeltemModbusError):
            await client.write_device_setting(_II_PLAIN, 14, 30)
        assert client.staged_tag_id(2) == 14

        # Cancellation mid-flight marks tag as staged and propagates CancelledError.
        unit.fail_write(REGISTER_TAG_WRITE_ID, None)
        original_write = unit.write_register

        async def _cancel_high(addr: int, value: int) -> None:
            if addr == REGISTER_TAG_WRITE_VALUE_HIGH:
                raise asyncio.CancelledError()
            await original_write(addr, value)

        monkeypatch.setattr(unit, "write_register", _cancel_high)
        with pytest.raises(asyncio.CancelledError):
            await client.write_device_setting(_II_PLAIN, 15, 60)
        assert client.staged_tag_id(2) == 15

        # Subsequent clean 4-register write clears staged_tag_id.
        monkeypatch.setattr(unit, "write_register", original_write)
        unit.holding[REGISTER_TAG_WRITE_STATUS] = [TAG_WRITE_STATUS_SUCCESS]
        unit.holding[REGISTER_TAG_VALUE_LOW] = [60, 0]
        assert await client.write_device_setting(_II_PLAIN, 15, 60) == 60
        assert client.staged_tag_id(2) is None

    async def test_staged_tag_id_lifecycle_across_read_confirm_and_fallback(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # 1) Readback mismatch after 40954 == 2 keeps staged_tag_id set.
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(
                side_effect=lambda addr, _c: (
                    [TAG_WRITE_STATUS_SUCCESS] if addr == REGISTER_TAG_WRITE_STATUS else [10, 0]
                )
            ),
        )
        with pytest.raises(MeltemModbusError, match="readback mismatch"):
            await client.write_device_setting(_II_PLAIN, 14, 50)
        assert client.staged_tag_id(2) == 14

        # 2) Reading a DIFFERENT tag leaves staged_tag_id(2) == 14 intact.
        monkeypatch.setattr(unit, "read_holding_registers", AsyncMock(return_value=[20, 0]))
        assert await client.read_device_setting(_II_PLAIN, 13) == 20
        assert client.staged_tag_id(2) == 14

        # 3) Reading the staged tag (14) clears staged_tag_id(2) on success.
        assert await client.read_device_setting(_II_PLAIN, 14) == 20
        assert client.staged_tag_id(2) is None

        # 4) Reading the staged tag clears staged_tag_id(2) on MeltemUnsupportedSettingError too.
        client._staged_tag_ids[2] = 66
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=IllegalDataAddressError())
        )
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.read_device_setting(_II_PLAIN, 66)
        assert client.staged_tag_id(2) is None

        # 5) Transient 40954 0x05 busy + matching fallback readback confirms and clears staged_tag_id.
        async def _busy_status_matching_readback(addr: int, _c: int) -> list[int]:
            if addr == REGISTER_TAG_WRITE_STATUS:
                raise AcknowledgeError()
            return [55, 0]

        monkeypatch.setattr(unit, "read_holding_registers", _busy_status_matching_readback)
        assert await client.write_device_setting(_II_PLAIN, 14, 55) == 55
        assert client.staged_tag_id(2) is None

        # 6) When 40954 times out and quarantines the unit, fallback readback is skipped.
        writes.clear()
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=ModbusTimeoutError("timeout"))
        )
        with pytest.raises(MeltemModbusError):
            await client.write_device_setting(_II_PLAIN, 14, 55)
        assert (REGISTER_TAG_READ_SELECTOR, 14) not in _holding_writes(writes)
        assert client.staged_tag_id(2) == 14

    async def test_selector_writes_contextvar_isolates_concurrent_tasks(
        self, client: MeltemModbusClient
    ) -> None:
        policy = client._policy
        entered = asyncio.Event()
        checked = asyncio.Event()
        other_saw_selector = True

        async def _holder() -> None:
            with policy.selector_writes():
                assert policy.in_selector_writes is True
                entered.set()
                await checked.wait()
            assert policy.in_selector_writes is False

        async def _observer() -> None:
            nonlocal other_saw_selector
            await entered.wait()
            other_saw_selector = policy.in_selector_writes
            checked.set()

        await asyncio.gather(_holder(), _observer())
        assert other_saw_selector is False


class TestScheduleProtocolClient:
    async def test_read_schedule_slot_separates_49000_and_49011_ranges(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        sleeps: list[float],
    ) -> None:
        # Seed individual registers so writing 49000 / 49011 does not overwrite neighbours.
        for addr, val in (
            (49000, SCHEDULE_COMMAND_READ),
            (49001, 3),
            (49002, 0),
            (49011, 0),
            (49012, 0),
            (49013, 8),
            (49014, 30),
            (49015, 3),
            (49016, 229),
            (49017, 0),
        ):
            unit.holding[addr] = [val]

        point = await client.read_schedule_slot(_II_PLAIN, 0)

        assert point == ScheduleSwitchPoint(0, 0, 8, 30, "medium")
        assert _holding_writes(writes) == [
            (REGISTER_SCHEDULE_SLOT, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
        ]
        # Strictly two separate reads; 49003..49010 are never touched.
        assert _holding_reads(unit) == [
            (REGISTER_SCHEDULE_COMMAND, 3),
            (REGISTER_SCHEDULE_SLOT, 7),
        ]
        assert sleeps == [SCHEDULE_SETTLE_SECONDS]

    async def test_read_schedule_slot_handles_empty_busy_and_error_cases(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        sleeps: list[float],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # Invalid slot rejected before touching wire.
        with pytest.raises(MeltemModbusError, match="Schedule slot"):
            await client.read_schedule_slot(_II_PLAIN, 42)
        assert _holding_writes(writes) == []

        # Result == 1 returns None without reading 49011..49017.
        unit.holding[49000] = [SCHEDULE_COMMAND_READ]
        unit.holding[49001] = [3]
        unit.holding[49002] = [1]
        assert await client.read_schedule_slot(_II_PLAIN, 0) is None
        assert _holding_reads(unit) == [(REGISTER_SCHEDULE_COMMAND, 3)]

        # All-zero 49012..49017 payload also returns None.
        unit.holding[49002] = [0]
        for addr, val in (
            (49011, 2),
            (49012, 0),
            (49013, 0),
            (49014, 0),
            (49015, 0),
            (49016, 0),
            (49017, 0),
        ):
            unit.holding[addr] = [val]
        assert await client.read_schedule_slot(_II_PLAIN, 2) is None

        # Slot mismatch in 49011 raises.
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(
                side_effect=lambda addr, _c: (
                    [SCHEDULE_COMMAND_READ, 3, 0]
                    if addr == REGISTER_SCHEDULE_COMMAND
                    else [5, 0, 8, 0, 3, 229, 0]
                )
            ),
        )
        with pytest.raises(MeltemModbusError, match="slot mismatch"):
            await client.read_schedule_slot(_II_PLAIN, 2)

        # Busy status (49001 != 3) and 0x05 retried up to 3 polls, then succeeds.
        sleeps.clear()
        poll_responses: list[object] = [
            AcknowledgeError(),
            [SCHEDULE_COMMAND_READ, 1, 0],
            [SCHEDULE_COMMAND_READ, 3, 0],
        ]

        async def _poll_then_ok(addr: int, _count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND:
                item = poll_responses.pop(0)
                if isinstance(item, Exception):
                    raise item
                assert isinstance(item, list)
                return item
            return [0, 1, 9, 0, 3, 228, 0]

        monkeypatch.setattr(unit, "read_holding_registers", _poll_then_ok)
        assert await client.read_schedule_slot(_II_PLAIN, 0) == ScheduleSwitchPoint(
            0, 1, 9, 0, "low"
        )
        assert sleeps == [
            SCHEDULE_SETTLE_SECONDS,
            SCHEDULE_POLL_RETRY_SECONDS,
            SCHEDULE_POLL_RETRY_SECONDS,
        ]

        # Exhausted busy status raises MeltemSettingBusyError.
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(return_value=[SCHEDULE_COMMAND_READ, 1, 0]),
        )
        with pytest.raises(MeltemSettingBusyError, match="did not finish"):
            await client.read_schedule_slot(_II_PLAIN, 0)

        # Exhausted 0x05 raises MeltemSettingBusyError.
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=AcknowledgeError())
        )
        with pytest.raises(MeltemSettingBusyError, match="busy"):
            await client.read_schedule_slot(_II_PLAIN, 0)

        # Non-empty error result (49002 == 2) raises MeltemModbusError immediately.
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(return_value=[SCHEDULE_COMMAND_READ, 3, 2]),
        )
        with pytest.raises(MeltemModbusError, match="failed.*result 2"):
            await client.read_schedule_slot(_II_PLAIN, 0)

        # Unexpected ModbusError on 49000..49002 translates properly.
        monkeypatch.setattr(
            unit, "read_holding_registers", AsyncMock(side_effect=IllegalDataAddressError())
        )
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.read_schedule_slot(_II_PLAIN, 0)

        # Error reading 49011..49017 after status OK translates properly.
        async def _ok_status_bad_slot(addr: int, _c: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND:
                return [SCHEDULE_COMMAND_READ, 3, 0]
            raise IllegalDataAddressError()

        monkeypatch.setattr(unit, "read_holding_registers", _ok_status_bad_slot)
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.read_schedule_slot(_II_PLAIN, 0)

        # Incomplete slot block (None attribute) raises MeltemModbusError.
        device = client._room_device(_II_PLAIN)
        monkeypatch.setattr(
            unit,
            "read_holding_registers",
            AsyncMock(return_value=[SCHEDULE_COMMAND_READ, 3, 0]),
        )
        monkeypatch.setattr(device.schedule_slot, "async_update", AsyncMock())
        device.schedule_slot._values.clear()
        with pytest.raises(MeltemModbusError, match="incomplete"):
            await client.read_schedule_slot(_II_PLAIN, 0)

    async def test_read_schedule_stops_at_first_empty_slot_and_honors_quarantine(
        self, client: MeltemModbusClient, unit: MockModbusUnit, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        slots = {
            0: [0, 0, 7, 0, 3, 228, 0],
            1: [1, 2, 18, 0, 3, 230, 0],
        }
        selected_slot = -1

        async def _write(addr: int, value: int) -> None:
            nonlocal selected_slot
            if addr == REGISTER_SCHEDULE_SLOT:
                selected_slot = value

        async def _read(addr: int, _count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND:
                result = 0 if selected_slot in slots else 1
                return [SCHEDULE_COMMAND_READ, 3, result]
            return slots[selected_slot]

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        async def _read_all_schedule(room: RoomConfig) -> list[ScheduleSwitchPoint]:
            result: list[ScheduleSwitchPoint] = []
            for slot in range(42):
                point = await client.read_schedule_slot(room, slot)
                if point is None:
                    break
                result.append(point)
            return result

        points = await _read_all_schedule(_II_PLAIN)
        assert points == [
            ScheduleSwitchPoint(0, 0, 7, 0, "low"),
            ScheduleSwitchPoint(1, 2, 18, 0, "high"),
        ]
        assert selected_slot == 2

        # Full 42-slot schedule completes cleanly without needing a 43rd slot read.
        slots = {slot: [slot, slot // 6, 6 + (slot % 6), 0, 3, 228, 0] for slot in range(42)}
        full_points = await _read_all_schedule(_II_PLAIN)
        assert len(full_points) == 42
        assert full_points[-1] == ScheduleSwitchPoint(41, 6, 11, 0, "low")

        # Quarantine blocks schedule read before writing 49011.
        monkeypatch.setattr(
            unit, "write_register", AsyncMock(side_effect=ModbusTimeoutError("silent"))
        )
        with pytest.raises(MeltemModbusError):
            await client.read_schedule_slot(_II_PLAIN, 0)
        assert client.read_quarantined(2)

        guarded_write = AsyncMock()
        monkeypatch.setattr(unit, "write_register", guarded_write)
        with pytest.raises(MeltemReadQuarantinedError):
            await client.read_schedule_slot(_II_PLAIN, 0)
        guarded_write.assert_not_awaited()

    async def test_add_edit_delete_and_clear_schedule_wire_sequences(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # Track commands dynamically so 49000..49002 echoes the issued command with [cmd, 3, 0].
        last_cmd = 0
        slot_data = [0, 0, 8, 0, 3, 228, 0]
        original_write = unit.write_register

        async def _write(addr: int, value: int) -> None:
            nonlocal last_cmd
            if addr == REGISTER_SCHEDULE_COMMAND:
                last_cmd = value
            await original_write(addr, value)

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND:
                return [last_cmd, 3, 0]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return list(slot_data)
            raise AssertionError(f"Unexpected read ({addr}, {count})")

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        # 1) ADD writes 49011..49017 BEFORE 49000 = 4.
        point = ScheduleSwitchPoint(0, 0, 8, 0, "manual", supply_airflow=50)
        await client.add_schedule_point(_II_PLAIN, point)
        assert _holding_writes(writes) == [
            (49011, 0),
            (49012, 0),
            (49013, 8),
            (49014, 0),
            (49015, 3),
            (49016, 205),
            (49017, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD),
        ]

        # 2) EDIT with unchanged (day, hour, minute) does 1-slot READ then in-place EDIT (1).
        writes.clear()
        await client.edit_schedule_point(
            _II_PLAIN,
            0,
            ScheduleSwitchPoint(99, 0, 8, 0, "high"),
            expected_timestamp=(0, 8, 0),
        )
        assert _holding_writes(writes) == [
            # Pre-mutation 1-slot READ
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
            # In-place EDIT with normalized slot=0
            (49011, 0),
            (49012, 0),
            (49013, 8),
            (49014, 0),
            (49015, 3),
            (49016, 230),
            (49017, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_EDIT),
        ]

        # 3) EDIT with changed timestamp executes ADD (4) BEFORE verifying and deleting old slot.
        writes.clear()
        await client.edit_schedule_point(
            _II_PLAIN,
            0,
            ScheduleSwitchPoint(0, 2, 19, 30, "medium"),
            expected_timestamp=(0, 8, 0),
        )
        assert _holding_writes(writes) == [
            # Pre-mutation 1-slot READ
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
            # ADD new switchpoint first (original remains intact if ADD fails)
            (49011, 0),
            (49012, 2),
            (49013, 19),
            (49014, 30),
            (49015, 3),
            (49016, 229),
            (49017, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_ADD),
            # Re-verify old slot still holds original timestamp before DELETE
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
            # DELETE old slot
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE),
        ]

        # 4) EDIT / DELETE reject expected_timestamp mismatch without mutating.
        writes.clear()
        with pytest.raises(MeltemModbusError, match="timestamp mismatch"):
            await client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 0, 8, 0, "high"),
                expected_timestamp=(1, 8, 0),
            )
        assert _holding_writes(writes) == [
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
        ]

        writes.clear()
        with pytest.raises(MeltemModbusError, match="timestamp mismatch"):
            await client.delete_schedule_point(_II_PLAIN, 0, expected_timestamp=(1, 8, 0))
        assert _holding_writes(writes) == [
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
        ]

        # 5) DELETE happy path.
        writes.clear()
        await client.delete_schedule_point(_II_PLAIN, 0, expected_timestamp=(0, 8, 0))
        assert _holding_writes(writes) == [
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE),
        ]

        # 6) DELETE on empty slot raises without issuing DELETE.
        slot_data = [0, 0, 0, 0, 0, 0, 0]
        writes.clear()
        with pytest.raises(MeltemModbusError, match="is empty"):
            await client.delete_schedule_point(_II_PLAIN, 0)
        assert _holding_writes(writes) == [
            (49011, 0),
            (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_READ),
        ]

        # 7) CLEAR issues DELETEALL (3).
        writes.clear()
        await client.clear_schedule(_II_PLAIN)
        assert _holding_writes(writes) == [(REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL)]

    async def test_schedule_write_errors_translate_cleanly(
        self, client: MeltemModbusClient, unit: MockModbusUnit, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        unit.fail_write(REGISTER_SCHEDULE_SLOT, IllegalDataAddressError())
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.add_schedule_point(_II_PLAIN, ScheduleSwitchPoint(0, 0, 8, 0, "low"))

        unit.fail_write(REGISTER_SCHEDULE_SLOT, None)
        unit.fail_write(REGISTER_SCHEDULE_COMMAND, IllegalDataValueError())
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.clear_schedule(_II_PLAIN)

        # Error while writing 49011 during DELETE after pre-mutation READ succeeded.
        unit.fail_write(REGISTER_SCHEDULE_COMMAND, None)
        for addr, val in (
            (49000, SCHEDULE_COMMAND_READ),
            (49001, 3),
            (49002, 0),
            (49011, 0),
            (49012, 0),
            (49013, 8),
            (49014, 0),
            (49015, 3),
            (49016, 228),
            (49017, 0),
        ):
            unit.holding[addr] = [val]
        original_write = unit.write_register
        slot_writes = 0

        async def _fail_second_slot_write(addr: int, value: int) -> None:
            nonlocal slot_writes
            if addr == REGISTER_SCHEDULE_SLOT:
                slot_writes += 1
                if slot_writes == 2:
                    raise IllegalDataAddressError()
            await original_write(addr, value)

        monkeypatch.setattr(unit, "write_register", _fail_second_slot_write)
        with pytest.raises(MeltemUnsupportedSettingError, match="rejected"):
            await client.delete_schedule_point(_II_PLAIN, 0)

    async def test_edit_schedule_timestamp_move_prefers_add_before_delete_and_handles_shift(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        # Moving to an EARLIER timestamp shifts the original slot from slot -> slot + 1.
        schedule_rows: dict[int, list[int]] = {
            0: [0, 0, 7, 0, 3, 228, 0],
            1: [1, 2, 14, 0, 3, 229, 0],
        }
        selected_slot = 0
        last_cmd = SCHEDULE_COMMAND_READ
        staged_fields: dict[int, int] = {}
        original_write = unit.write_register

        async def _write(addr: int, value: int) -> None:
            nonlocal selected_slot, last_cmd
            await original_write(addr, value)
            if addr == REGISTER_SCHEDULE_SLOT:
                selected_slot = value
            if 49011 <= addr <= 49017:
                staged_fields[addr] = value
            if addr == REGISTER_SCHEDULE_COMMAND:
                last_cmd = value
                if value == SCHEDULE_COMMAND_ADD:
                    items = [(r[1], r[2], r[3], r[4], r[5], r[6]) for r in schedule_rows.values()]
                    items.append(
                        (
                            staged_fields[49012],
                            staged_fields[49013],
                            staged_fields[49014],
                            staged_fields[49015],
                            staged_fields[49016],
                            staged_fields[49017],
                        )
                    )
                    items.sort(key=lambda item: (item[0], item[1], item[2]))
                    schedule_rows.clear()
                    for idx, item in enumerate(items):
                        schedule_rows[idx] = [idx, *item]
                elif value == SCHEDULE_COMMAND_DELETE:
                    remaining = [
                        row for idx, row in sorted(schedule_rows.items()) if idx != selected_slot
                    ]
                    schedule_rows.clear()
                    for idx, row in enumerate(remaining):
                        schedule_rows[idx] = [idx, *row[1:]]

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND and count == 3:
                return [last_cmd, 3, 0]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return list(schedule_rows[selected_slot])
            raise AssertionError(f"Unexpected read {(addr, count)}")

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        # Move slot 1 (Wed 14:00) -> Mon 06:00 (earlier than both slots, shifts old slot to 2).
        await client.edit_schedule_point(
            _II_PLAIN,
            1,
            ScheduleSwitchPoint(1, 0, 6, 0, "high"),
            expected_timestamp=(2, 14, 0),
        )
        assert schedule_rows == {
            0: [0, 0, 6, 0, 3, 230, 0],
            1: [1, 0, 7, 0, 3, 228, 0],
        }
        cmd_writes = [
            val for addr, val in _holding_writes(writes) if addr == REGISTER_SCHEDULE_COMMAND
        ]
        assert cmd_writes == [
            SCHEDULE_COMMAND_READ,
            SCHEDULE_COMMAND_ADD,
            SCHEDULE_COMMAND_READ,
            SCHEDULE_COMMAND_DELETE,
        ]
        # Verify the post-ADD DELETE targeted shifted slot 2.
        slot_writes = [
            val for addr, val in _holding_writes(writes) if addr == REGISTER_SCHEDULE_SLOT
        ]
        assert slot_writes[-1] == 2

    async def test_edit_schedule_add_failure_or_cancel_never_deletes_original_slot(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        last_cmd = SCHEDULE_COMMAND_READ
        original_write = unit.write_register

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND and count == 3:
                return [last_cmd, 3, 0]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return [0, 0, 8, 0, 3, 228, 0]
            raise AssertionError(f"Unexpected read {(addr, count)}")

        monkeypatch.setattr(unit, "read_holding_registers", _read)

        for failure in (
            IllegalDataValueError(),
            ModbusTimeoutError("silent"),
            asyncio.CancelledError(),
        ):
            writes.clear()

            async def _fail_on_add(addr: int, value: int, *, _err: BaseException = failure) -> None:
                nonlocal last_cmd
                await original_write(addr, value)
                if addr == REGISTER_SCHEDULE_COMMAND:
                    last_cmd = value
                    if value == SCHEDULE_COMMAND_ADD:
                        raise _err

            monkeypatch.setattr(unit, "write_register", _fail_on_add)
            expected_exc: type[BaseException] = (
                asyncio.CancelledError
                if isinstance(failure, asyncio.CancelledError)
                else MeltemModbusError
            )
            with pytest.raises(expected_exc):
                await client.edit_schedule_point(
                    _II_PLAIN,
                    0,
                    ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                    expected_timestamp=(0, 8, 0),
                )
            cmd_writes = [
                val for addr, val in _holding_writes(writes) if addr == REGISTER_SCHEDULE_COMMAND
            ]
            assert SCHEDULE_COMMAND_DELETE not in cmd_writes
            assert cmd_writes == [SCHEDULE_COMMAND_READ, SCHEDULE_COMMAND_ADD]

    async def test_edit_schedule_shields_post_add_delete_from_cancellation(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        last_cmd = SCHEDULE_COMMAND_READ
        delete_started = asyncio.Event()
        release_delete = asyncio.Event()
        original_write = unit.write_register

        async def _write(addr: int, value: int) -> None:
            nonlocal last_cmd
            await original_write(addr, value)
            if addr == REGISTER_SCHEDULE_COMMAND:
                last_cmd = value
                if value == SCHEDULE_COMMAND_DELETE:
                    delete_started.set()
                    await release_delete.wait()

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND and count == 3:
                return [last_cmd, 3, 0]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return [0, 0, 8, 0, 3, 228, 0]
            raise AssertionError(f"Unexpected read {(addr, count)}")

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        task = asyncio.create_task(
            client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        )
        await asyncio.wait_for(delete_started.wait(), 5)
        task.cancel()
        await asyncio.sleep(0)
        release_delete.set()
        with pytest.raises(asyncio.CancelledError):
            await asyncio.wait_for(task, 5)
        cmd_writes = [
            val for addr, val in _holding_writes(writes) if addr == REGISTER_SCHEDULE_COMMAND
        ]
        assert cmd_writes == [
            SCHEDULE_COMMAND_READ,
            SCHEDULE_COMMAND_ADD,
            SCHEDULE_COMMAND_READ,
            SCHEDULE_COMMAND_DELETE,
        ]

    async def test_edit_schedule_capacity_fallback_succeeds_and_rolls_back_on_error(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        state = SimpleNamespace(last_cmd=SCHEDULE_COMMAND_READ, add_calls=0, deleted=False)
        original_write = unit.write_register
        fail_add_from: list[int] = []

        async def _write(addr: int, value: int) -> None:
            await original_write(addr, value)
            if addr != REGISTER_SCHEDULE_COMMAND:
                return
            state.last_cmd = value
            if value == SCHEDULE_COMMAND_DELETE:
                state.deleted = True
            elif value == SCHEDULE_COMMAND_ADD:
                state.add_calls += 1
                if fail_add_from and state.add_calls >= fail_add_from[0]:
                    raise IllegalDataValueError()

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND and count == 3:
                result = 1 if (state.last_cmd == SCHEDULE_COMMAND_ADD and not state.deleted) else 0
                return [state.last_cmd, 3, result]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return [0, 0, 8, 0, 3, 228, 0]
            raise AssertionError(f"Unexpected read {(addr, count)}")

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        # 1) Initial ADD rejected with result=1 -> falls back to DELETE + ADD and succeeds.
        await client.edit_schedule_point(
            _II_PLAIN,
            0,
            ScheduleSwitchPoint(0, 2, 18, 30, "high"),
            expected_timestamp=(0, 8, 0),
        )
        assert state.add_calls == 2
        assert [
            val for addr, val in _holding_writes(writes) if addr == REGISTER_SCHEDULE_COMMAND
        ] == [
            SCHEDULE_COMMAND_READ,
            SCHEDULE_COMMAND_ADD,
            SCHEDULE_COMMAND_DELETE,
            SCHEDULE_COMMAND_ADD,
        ]

        # 2) Fallback ADD failure rolls back original switchpoint and propagates error.
        writes.clear()
        state.add_calls = 0
        state.deleted = False
        fail_add_from[:] = [2]
        orig_write_hook = _write

        async def _fail_only_second_add(addr: int, value: int) -> None:
            if addr == REGISTER_SCHEDULE_COMMAND and value == SCHEDULE_COMMAND_ADD:
                fail_add_from[:] = [2] if state.add_calls == 1 else []
            await orig_write_hook(addr, value)

        monkeypatch.setattr(unit, "write_register", _fail_only_second_add)
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        assert state.add_calls == 3

        # 3) Rollback failure logs a warning and still propagates the original error.
        writes.clear()
        state.add_calls = 0
        state.deleted = False
        fail_add_from[:] = [2]
        monkeypatch.setattr(unit, "write_register", _write)
        with caplog.at_level("WARNING"), pytest.raises(MeltemUnsupportedSettingError):
            await client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        assert "Failed to roll back schedule switchpoint" in caplog.text

    async def test_edit_schedule_capacity_fallback_shields_rollback_on_cancel(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        state = SimpleNamespace(last_cmd=SCHEDULE_COMMAND_READ, add_calls=0, deleted=False)
        rollback_started = asyncio.Event()
        release_rollback = asyncio.Event()
        original_write = unit.write_register

        async def _write(addr: int, value: int) -> None:
            await original_write(addr, value)
            if addr != REGISTER_SCHEDULE_COMMAND:
                return
            state.last_cmd = value
            if value == SCHEDULE_COMMAND_DELETE:
                state.deleted = True
            elif value == SCHEDULE_COMMAND_ADD:
                state.add_calls += 1
                if state.add_calls == 2:
                    raise asyncio.CancelledError()
                if state.add_calls == 3:
                    rollback_started.set()
                    await release_rollback.wait()

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND and count == 3:
                result = 1 if (state.last_cmd == SCHEDULE_COMMAND_ADD and not state.deleted) else 0
                return [state.last_cmd, 3, result]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return [0, 0, 8, 0, 3, 228, 0]
            raise AssertionError(f"Unexpected read {(addr, count)}")

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        edit_task = asyncio.create_task(
            client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        )
        await asyncio.wait_for(rollback_started.wait(), 5)
        edit_task.cancel()
        await asyncio.sleep(0)
        release_rollback.set()
        with pytest.raises(asyncio.CancelledError):
            await asyncio.wait_for(edit_task, 5)
        assert state.add_calls == 3

    async def test_edit_schedule_capacity_fallback_skips_rollback_when_unreachable_or_not_deleted(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        state = SimpleNamespace(
            last_cmd=SCHEDULE_COMMAND_READ,
            add_calls=0,
            deleted=False,
            slot_writes=0,
            mode="drop",
        )
        original_write = unit.write_register

        async def _write(addr: int, value: int) -> None:
            if state.mode == "pre_delete_slot_fail" and addr == REGISTER_SCHEDULE_SLOT:
                state.slot_writes += 1
                if state.slot_writes == 3:
                    raise IllegalDataAddressError()
            await original_write(addr, value)
            if addr != REGISTER_SCHEDULE_COMMAND:
                return
            state.last_cmd = value
            if value == SCHEDULE_COMMAND_DELETE:
                state.deleted = True
            elif value == SCHEDULE_COMMAND_ADD:
                state.add_calls += 1
                if state.add_calls == 2 and state.mode == "drop":
                    raise ModbusConnectionError("lost")
                if state.add_calls == 2 and state.mode == "quarantine":
                    client._policy._quarantine_read(_II_PLAIN.slave, 1e12)
                    raise ModbusTimeoutError("silent")

        async def _read(addr: int, count: int) -> list[int]:
            if addr == REGISTER_SCHEDULE_COMMAND and count == 3:
                result = 1 if (state.last_cmd == SCHEDULE_COMMAND_ADD and not state.deleted) else 0
                return [state.last_cmd, 3, result]
            if addr == REGISTER_SCHEDULE_SLOT and count == 7:
                return [0, 0, 8, 0, 3, 228, 0]
            raise AssertionError(f"Unexpected read {(addr, count)}")

        monkeypatch.setattr(unit, "write_register", _write)
        monkeypatch.setattr(unit, "read_holding_registers", _read)

        # 1) Connection loss skips rollback without retrying ADD.
        with caplog.at_level("WARNING"), pytest.raises(MeltemConnectionError):
            await client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        assert state.add_calls == 2
        assert "gateway link is unavailable" in caplog.text

        # 2) Read-quarantined unit skips rollback cleanly.
        state.mode = "quarantine"
        state.add_calls = 0
        state.deleted = False
        with caplog.at_level("WARNING"), pytest.raises(MeltemModbusError):
            await client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        client._policy.clear_read_quarantine()
        assert state.add_calls == 2
        assert "unit reads are quarantined" in caplog.text

        # 3) Failure writing 49011 before DELETE dispatch does not trigger rollback.
        state.mode = "pre_delete_slot_fail"
        state.add_calls = 0
        state.deleted = False
        state.slot_writes = 0
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.edit_schedule_point(
                _II_PLAIN,
                0,
                ScheduleSwitchPoint(0, 2, 18, 30, "high"),
                expected_timestamp=(0, 8, 0),
            )
        assert state.add_calls == 1


class TestTimeProgramAndStickySchedulerWrites:
    async def test_write_time_program_uses_41126_without_touching_41125(
        self, client: MeltemModbusClient, writes: list[WriteEvent]
    ) -> None:
        await client.write_time_program(_II_PLAIN, True)
        assert _holding_writes(writes) == [
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_ENABLE),
            (REGISTER_APPLY, 0),
        ]

        writes.clear()
        await client.write_time_program(_II_PLAIN, False, clear_stale_intensive=True)
        assert _holding_writes(writes) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_DISABLE),
            (REGISTER_APPLY, 0),
        ]
        assert all(addr != 41125 for addr, _ in _holding_writes(writes))

    async def test_interrupted_time_program_write_tracks_hw8_staged_register(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        unit.fail_write(REGISTER_APPLY, ModbusProtocolError("garbled"))
        with pytest.raises(MeltemModbusError):
            await client.write_time_program(_II_PLAIN, True)

        # Next mode write without scheduler_command logs the HW-8 staged warning.
        unit.fail_write(REGISTER_APPLY, None)
        with caplog.at_level("WARNING"):
            await client.write_level(_II_PLAIN, 40)
        assert "scheduler_command" in caplog.text

    async def test_mode_writes_emit_41126_zero_when_clear_stale_scheduler_is_set(
        self, client: MeltemModbusClient, writes: list[WriteEvent]
    ) -> None:
        await client.write_level(_II_PLAIN, 30, clear_stale_scheduler=True)
        assert _holding_writes(writes) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 60),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR),
            (REGISTER_APPLY, 0),
        ]

        writes.clear()
        await client.write_unbalanced_levels(_II_PLAIN, 40, 20, clear_stale_scheduler=True)
        assert (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR) in _holding_writes(writes)

        writes.clear()
        await client.write_operating_mode(_II_PLAIN, "interval", 0, 0, clear_stale_scheduler=True)
        assert _holding_writes(writes) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_INTERVAL),
            (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR),
            (REGISTER_APPLY, 0),
        ]

        writes.clear()
        await client.write_preset_mode(_II_PLAIN, "low", clear_stale_scheduler=True)
        assert (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR) in _holding_writes(writes)

        writes.clear()
        await client.clear_intensive(
            _II_PLAIN,
            base_state=RoomState(operation_mode="manual", target_level=30),
            clear_stale_scheduler=True,
        )
        assert (REGISTER_SCHEDULER_COMMAND, SCHEDULER_COMMAND_CLEAR) in _holding_writes(writes)

    def test_time_program_write_confirmation_group_and_readback(self) -> None:
        assert WRITE_KEY_TIME_PROGRAM not in BASE_MODE_WRITES
        assert write_group(WRITE_KEY_TIME_PROGRAM) == "flow_control"
        assert _readback_value(RoomState(time_program_active=True), WRITE_KEY_TIME_PROGRAM) is True
        assert (
            _readback_value(RoomState(time_program_active=False), WRITE_KEY_TIME_PROGRAM) is False
        )


class TestExtraComfortAndDiagnosticTags:
    async def test_keypad_enabled_tag_19_writes_raw_2_and_accepts_s_series_readback_1(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
        writes: list[WriteEvent],
    ) -> None:
        unit.holding[REGISTER_TAG_WRITE_STATUS] = TAG_WRITE_STATUS_SUCCESS
        # Simulate M-WRG-S normalizing written raw 2 -> 1 in NVM readback.
        unit.holding[REGISTER_TAG_VALUE_LOW] = [1, 0]

        result = await client.write_device_setting(_S_PLAIN, 19, True)
        assert result is True
        assert (REGISTER_TAG_WRITE_ID, 19) in _holding_writes(writes)
        assert (REGISTER_TAG_WRITE_VALUE_LOW, 2) in _holding_writes(writes)
        assert client.staged_tag_id(_S_PLAIN.slave) is None

        # Also verify the MeltemSettingBusyError ground-truth readback path accepts 2 -> 1.
        unit.fail_read(REGISTER_TAG_WRITE_STATUS, AcknowledgeError())
        result_busy = await client.write_device_setting(_S_PLAIN, 19, True)
        assert result_busy is True
        assert client.staged_tag_id(_S_PLAIN.slave) is None

        # Mismatched semantic switch readback (wrote True -> read 0/False) still fails!
        unit.fail_read(REGISTER_TAG_WRITE_STATUS, None)
        unit.holding[REGISTER_TAG_VALUE_LOW] = [0, 0]
        with pytest.raises(MeltemModbusError, match="readback mismatch"):
            await client.write_device_setting(_S_PLAIN, 19, True)

    async def test_read_diagnostic_tag_33_retries_and_errors(
        self,
        client: MeltemModbusClient,
        unit: MockModbusUnit,
    ) -> None:
        # 1) Retry once after AcknowledgeError (0x05) and succeed.
        unit.holding[REGISTER_TAG_VALUE_LOW] = [0x0008, 0x0000]
        calls = 0
        original_read = unit.read_holding_registers

        async def _flaky_read(address: int, count: int) -> list[int]:
            nonlocal calls
            if address == REGISTER_TAG_VALUE_LOW and calls == 0:
                calls += 1
                raise AcknowledgeError()
            return await original_read(address, count)

        unit.read_holding_registers = _flaky_read  # type: ignore[method-assign]
        assert await client.async_read_diagnostic_tag(_II_PLAIN, 33) == 8

        # 2) Persistent AcknowledgeError raises MeltemSettingBusyError.
        unit.read_holding_registers = original_read  # type: ignore[method-assign]
        unit.fail_read(REGISTER_TAG_VALUE_LOW, AcknowledgeError())
        with pytest.raises(MeltemSettingBusyError):
            await client.async_read_diagnostic_tag(_II_PLAIN, 33)

        # 3) Non-Acknowledge ModbusError on read raises translated error immediately.
        unit.fail_read(REGISTER_TAG_VALUE_LOW, IllegalDataAddressError())
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.async_read_diagnostic_tag(_II_PLAIN, 33)

        # 4) Selector write failure raises translated error.
        unit.fail_read(REGISTER_TAG_VALUE_LOW, None)
        unit.fail_write(REGISTER_TAG_READ_SELECTOR, IllegalDataAddressError())
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.async_read_diagnostic_tag(_II_PLAIN, 33)

        # 5) Out-of-range raw value (> 0xFFFF) retries once then raises MeltemModbusError.
        unit.fail_write(REGISTER_TAG_READ_SELECTOR, None)
        unit.holding[REGISTER_TAG_VALUE_LOW] = [0x0001, 0x0001]
        with pytest.raises(MeltemModbusError, match="invalid value"):
            await client.async_read_diagnostic_tag(_II_PLAIN, 33)

        # 6) Retry sleep error when policy is closed translates cleanly.
        unit.holding[REGISTER_TAG_VALUE_LOW] = [0x0001, 0x0001]
        original_sleep = client._policy.async_sleep
        sleep_calls = 0

        async def _closing_sleep(seconds: float) -> None:
            nonlocal sleep_calls
            sleep_calls += 1
            if sleep_calls == 2:
                raise ClientClosedError("closed")
            await original_sleep(seconds)

        client._policy.async_sleep = _closing_sleep  # type: ignore[method-assign]
        with pytest.raises(MeltemModbusError):
            await client.async_read_diagnostic_tag(_II_PLAIN, 33)
