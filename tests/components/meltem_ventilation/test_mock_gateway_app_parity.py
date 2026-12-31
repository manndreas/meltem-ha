"""RTU-over-TCP loopback E2E tests for persistent tags, schedules, and app programs."""

from __future__ import annotations

from collections.abc import AsyncIterator, Mapping
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import UTC, datetime

import pytest
from homeassistant.components.modbus import async_get_temporary_unit
from homeassistant.core import HomeAssistant
from modbus_connection import ModbusUnit

from custom_components.meltem_ventilation import modbus_client as modbus_client_mod
from custom_components.meltem_ventilation import modbus_device_config as device_config_mod
from custom_components.meltem_ventilation import modbus_helpers as modbus_helpers_mod
from custom_components.meltem_ventilation.const import (
    FIXED_TIMEOUT,
    OPERATION_MODE_INTERVAL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_NIGHT_VENTILATION,
    OPERATION_MODE_OFF,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    OPERATION_MODE_UNBALANCED,
    REGISTER_SCHEDULE_COMMAND,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    SCHEDULE_COMMAND_DELETE_ALL,
    SCHEDULE_COMMAND_EDIT,
    SCHEDULE_MAX_SLOTS,
    PresetMode,
)
from custom_components.meltem_ventilation.device import TransportPolicy
from custom_components.meltem_ventilation.gateway_connection import RtuTcpGatewayConnection
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    MeltemUnsupportedSettingError,
)
from custom_components.meltem_ventilation.models import RoomConfig, ScheduleSwitchPoint
from tools.mock_gateway import RtuTcpMockGateway

# Deterministic Wednesday 2026-12-30 04:00 UTC (weekday == 2).
_WEDNESDAY_UTC = datetime(2026, 12, 30, 4, 0, tzinfo=UTC).timestamp()


async def _read_schedule_slots(
    client: MeltemModbusClient, room: RoomConfig
) -> list[ScheduleSwitchPoint]:
    """Read all compacted weekly schedule slots via ``read_schedule_slot``."""
    points: list[ScheduleSwitchPoint] = []
    for slot in range(SCHEDULE_MAX_SLOTS):
        point = await client.read_schedule_slot(room, slot)
        if point is None:
            break
        points.append(point)
    return points


@pytest.fixture(autouse=True)
def _fast_loopback_protocol_timing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Zero out settle and spacing delays so real RTU-over-TCP loopback stays fast."""

    orig_prepare_unit = modbus_helpers_mod.prepare_unit

    def _fast_prepare_unit(
        unit: ModbusUnit,
        unit_id: int,
        policy: TransportPolicy,
        *,
        message_spacing: float = 0.0,
        timeout: float = FIXED_TIMEOUT,
    ) -> ModbusUnit:
        del message_spacing
        return orig_prepare_unit(unit, unit_id, policy, message_spacing=0.0, timeout=timeout)

    monkeypatch.setattr(modbus_helpers_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(modbus_client_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(device_config_mod, "TAG_READ_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(device_config_mod, "TAG_READ_RETRY_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(device_config_mod, "TAG_WRITE_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(device_config_mod, "TAG_WRITE_STATUS_RETRY_SECONDS", 0.0)
    monkeypatch.setattr(device_config_mod, "SCHEDULE_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(device_config_mod, "SCHEDULE_POLL_RETRY_SECONDS", 0.0)


@asynccontextmanager
async def _loopback_client(
    hass: HomeAssistant,
    units: Mapping[int, str],
    *,
    refused_tags: Mapping[int, tuple[int, ...]] | None = None,
    wall_time: float = _WEDNESDAY_UTC,
) -> AsyncIterator[tuple[RtuTcpMockGateway, MeltemModbusClient]]:
    gateway = RtuTcpMockGateway(
        units,
        refused_tags=refused_tags,
        wall_clock=lambda: wall_time,
    )
    port = await gateway.start("127.0.0.1", 0)
    connection = RtuTcpGatewayConnection("127.0.0.1", port)
    try:
        async with AsyncExitStack() as stack:
            modbus_units = {
                slave: await stack.enter_async_context(
                    async_get_temporary_unit(hass, connection.modbus_params(), slave)
                )
                for slave in (1, *units)
            }
            client = MeltemModbusClient(
                modbus_units.__getitem__,
                port=connection.unique_id,
                max_requests_per_second=1000.0,
                timeout=connection.timeout,
            )
            try:
                yield gateway, client
            finally:
                client.shutdown()
    finally:
        await gateway.close()


async def test_loopback_device_setting_tags_and_unsupported_refusal(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Read/write scaled, duration, switch, and VOC tags over RTU-over-TCP and handle 0x02."""

    room_ii = RoomConfig(key="slave_2", name="Living", profile="ii_fc_voc", slave=2)
    room_s = RoomConfig(key="slave_3", name="Guest", profile="s_plain", slave=3)

    async with _loopback_client(
        hass,
        {2: "ii_fc_voc", 3: "s_plain"},
        refused_tags={3: (60, 61)},
    ) as (gateway, client):
        # Tag 81 (temperature_program_min_supply_temp, C * 2): 3.0 -> 3.5 -> 3.0.
        assert await client.read_device_setting(room_ii, 81) == pytest.approx(3.0)
        assert await client.write_device_setting(room_ii, 81, 3.5) == pytest.approx(3.5)
        assert gateway.model.tag_value(2, 81) == 7
        assert await client.read_device_setting(room_ii, 81) == pytest.approx(3.5)
        assert await client.write_device_setting(room_ii, 81, 3.0) == pytest.approx(3.0)
        assert gateway.model.tag_value(2, 81) == 6

        # Tag 58 (night_ventilation_duration, M-WRG-II only): 360 -> 350 -> 360.
        assert await client.read_device_setting(room_ii, 58) == 360
        assert await client.write_device_setting(room_ii, 58, 350) == 350
        assert await client.read_device_setting(room_ii, 58) == 350
        assert await client.write_device_setting(room_ii, 58, 360) == 360

        # Boolean switch tag (10) and VOC threshold tag (152).
        assert await client.read_device_setting(room_ii, 10) is True
        assert await client.write_device_setting(room_ii, 10, False) is False
        assert await client.read_device_setting(room_ii, 10) is False
        assert await client.read_device_setting(room_ii, 152) == 1500
        assert await client.write_device_setting(room_ii, 152, 1200) == 1200
        assert await client.read_device_setting(room_ii, 152) == 1200

        # Updating Tag 13 while LOW is active updates live measured airflow over loopback.
        await client.write_preset_mode(room_ii, PresetMode.LOW)
        state = await client.read_room_state(room_ii)
        assert state.supply_air_flow == 20
        assert state.extract_air_flow == 20
        assert await client.write_device_setting(room_ii, 13, 25) == 25
        state = await client.read_room_state(room_ii)
        assert state.supply_air_flow == 25
        assert state.extract_air_flow == 25

        # M-WRG-S unit simulating older firmware refusing Tags 60/61 with 0x02.
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.read_device_setting(room_s, 60)
        with pytest.raises(MeltemUnsupportedSettingError):
            await client.write_device_setting(room_s, 61, 20)

        # Profile-gated Tag 58 is rejected on M-WRG-S before touching the wire.
        before_writes = gateway.writes
        with pytest.raises(MeltemModbusError):
            await client.read_device_setting(room_s, 58)
        assert gateway.writes == before_writes


async def test_loopback_schedule_crud_autosort_edit_delete_and_clear(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Verify full schedule CRUD over RTU-over-TCP: ADD sort, EDIT, DELETE+ADD, DELETE, CLEAR."""

    room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)

    async with _loopback_client(hass, {2: "ii_fc"}) as (gateway, client):
        assert await _read_schedule_slots(client, room) == []

        # ADD 3 unsorted switchpoints; firmware auto-sorts chronologically.
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=0, day_of_week=2, hour=14, minute=0, mode=PresetMode.LOW),
        )
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=1, day_of_week=0, hour=8, minute=0, mode=PresetMode.MEDIUM),
        )
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(
                slot=2,
                day_of_week=4,
                hour=20,
                minute=0,
                mode=OPERATION_MODE_MANUAL,
                supply_airflow=50,
            ),
        )

        points = await _read_schedule_slots(client, room)
        assert points == [
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode=PresetMode.MEDIUM),
            ScheduleSwitchPoint(slot=1, day_of_week=2, hour=14, minute=0, mode=PresetMode.LOW),
            ScheduleSwitchPoint(
                slot=2,
                day_of_week=4,
                hour=20,
                minute=0,
                mode=OPERATION_MODE_MANUAL,
                supply_airflow=50,
            ),
        ]

        # In-place EDIT (same timestamp) issues SCHEDULE_COMMAND_EDIT (1) and keeps slot 1.
        gateway.model.clear_write_history()
        await client.edit_schedule_point(
            room,
            1,
            ScheduleSwitchPoint(slot=1, day_of_week=2, hour=14, minute=0, mode=PresetMode.HIGH),
            expected_timestamp=(2, 14, 0),
        )
        schedule_cmds = [
            value
            for register, value in gateway.model.writes_for(2)
            if register == REGISTER_SCHEDULE_COMMAND
        ]
        assert SCHEDULE_COMMAND_EDIT in schedule_cmds
        assert SCHEDULE_COMMAND_DELETE not in schedule_cmds
        assert (await _read_schedule_slots(client, room))[1].mode == PresetMode.HIGH

        # Timestamp-change EDIT (Wed 14:00 -> Sun 22:30 unbalanced) uses DELETE + ADD and re-sorts.
        gateway.model.clear_write_history()
        await client.edit_schedule_point(
            room,
            1,
            ScheduleSwitchPoint(
                slot=1,
                day_of_week=6,
                hour=22,
                minute=30,
                mode=OPERATION_MODE_UNBALANCED,
                supply_airflow=40,
                extract_airflow=70,
            ),
            expected_timestamp=(2, 14, 0),
        )
        schedule_cmds = [
            value
            for register, value in gateway.model.writes_for(2)
            if register == REGISTER_SCHEDULE_COMMAND
        ]
        assert SCHEDULE_COMMAND_DELETE in schedule_cmds
        assert SCHEDULE_COMMAND_ADD in schedule_cmds
        points = await _read_schedule_slots(client, room)
        assert points == [
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode=PresetMode.MEDIUM),
            ScheduleSwitchPoint(
                slot=1,
                day_of_week=4,
                hour=20,
                minute=0,
                mode=OPERATION_MODE_MANUAL,
                supply_airflow=50,
            ),
            ScheduleSwitchPoint(
                slot=2,
                day_of_week=6,
                hour=22,
                minute=30,
                mode=OPERATION_MODE_UNBALANCED,
                supply_airflow=40,
                extract_airflow=70,
            ),
        ]

        # Middle DELETE auto-compacts slot 2 into slot 1.
        await client.delete_schedule_point(room, 1, expected_timestamp=(4, 20, 0))
        points = await _read_schedule_slots(client, room)
        assert [(p.slot, p.day_of_week, p.hour, p.minute, p.mode) for p in points] == [
            (0, 0, 8, 0, PresetMode.MEDIUM),
            (1, 6, 22, 30, OPERATION_MODE_UNBALANCED),
        ]

        # DELETEALL clears all slots atomically.
        gateway.model.clear_write_history()
        await client.clear_schedule(room)
        assert (REGISTER_SCHEDULE_COMMAND, SCHEDULE_COMMAND_DELETE_ALL) in gateway.model.writes_for(
            2
        )
        assert await _read_schedule_slots(client, room) == []


async def test_loopback_scheduler_sticky_latch_and_restore(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Prove 41126 = 1 from OFF, sticky-latch clobber, 41126 = 0 override, and 41126 = 3 restore."""

    room = RoomConfig(key="slave_2", name="Living", profile="ii_f", slave=2)

    async with _loopback_client(hass, {2: "ii_f"}) as (_gateway, client):
        await client.write_level(room, 0)
        state = await client.read_room_state(room)
        assert state.operation_mode == OPERATION_MODE_OFF
        assert state.time_program_active is False

        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=0, minute=5, mode=PresetMode.MEDIUM),
        )

        # Enable directly from OFF -> applies Mon 00:05 MED and sets 41106 = 1.
        await client.write_time_program(room, True)
        state = await client.read_room_state(room)
        assert state.time_program_active is True
        assert state.preset_mode == PresetMode.MEDIUM
        assert state.supply_air_flow == 30
        assert state.mode_status_raw is not None
        assert state.mode_status_raw[6] == 1

        # Proving the sticky latch: omitting clear_stale_scheduler lets 41126 = 1 clobber LOW.
        await client.write_preset_mode(room, PresetMode.LOW, clear_stale_scheduler=False)
        state = await client.read_room_state(room)
        assert state.preset_mode == PresetMode.MEDIUM
        assert state.supply_air_flow == 30
        assert state.mode_status_raw is not None
        assert state.mode_status_raw[6] == 1

        # Direct disable from active 41106 == 1 restores the saved OFF base mode.
        await client.write_time_program(room, False)
        state = await client.read_room_state(room)
        assert state.time_program_active is False
        assert state.operation_mode == OPERATION_MODE_OFF
        assert state.supply_air_flow == 0
        assert state.mode_status_raw is not None
        assert state.mode_status_raw[6] == 3

        # Re-enable, then clear 41126 = 0 so LOW applies and transitions 41106: 1 -> 2.
        await client.write_time_program(room, True)
        await client.write_preset_mode(room, PresetMode.LOW, clear_stale_scheduler=True)
        state = await client.read_room_state(room)
        assert state.preset_mode == PresetMode.LOW
        assert state.supply_air_flow == 20
        assert state.time_program_active is True
        assert state.mode_status_raw is not None
        assert state.mode_status_raw[6] == 2

        # Disabling via 41126 = 3 after a 41106 == 2 manual override keeps LOW (41106 -> 3).
        await client.write_time_program(room, False)
        state = await client.read_room_state(room)
        assert state.time_program_active is False
        assert state.preset_mode == PresetMode.LOW
        assert state.supply_air_flow == 20
        assert state.mode_status_raw is not None
        assert state.mode_status_raw[6] == 3


async def test_loopback_app_programs_and_tag_coupled_airflow(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Activate interval, night_ventilation, and temperature_program over RTU-over-TCP."""

    room_f = RoomConfig(key="slave_2", name="Bath", profile="ii_f", slave=2)
    room_plain = RoomConfig(key="slave_3", name="Hall", profile="ii_plain", slave=3)

    async with _loopback_client(hass, {2: "ii_f", 3: "ii_plain"}) as (_gateway, client):
        # Interval program (3/231) follows Tag 66.
        await client.write_operating_mode(room_f, OPERATION_MODE_INTERVAL, 0, 0)
        state = await client.read_room_state(room_f)
        assert state.operation_mode == OPERATION_MODE_INTERVAL
        assert state.supply_air_flow == 30
        assert state.extract_air_flow == 30
        assert await client.write_device_setting(room_f, 66, 45) == 45
        state = await client.read_room_state(room_f)
        assert state.supply_air_flow == 45
        assert state.extract_air_flow == 45

        # Summer-Night ventilation (3/226) follows Tags 60 (supply) and 61 (extract).
        await client.write_operating_mode(room_f, OPERATION_MODE_NIGHT_VENTILATION, 0, 0)
        state = await client.read_room_state(room_f)
        assert state.operation_mode == OPERATION_MODE_NIGHT_VENTILATION
        assert state.supply_air_flow == 10
        assert state.extract_air_flow == 10
        assert await client.write_device_setting(room_f, 60, 25) == 25
        assert await client.write_device_setting(room_f, 61, 15) == 15
        state = await client.read_room_state(room_f)
        assert state.supply_air_flow == 25
        assert state.extract_air_flow == 15

        # Temperature program (2/224) follows Tag 65 when supply temp (17.5 C) is inside [81, 82].
        await client.write_operating_mode(room_f, OPERATION_MODE_TEMPERATURE_PROGRAM, 0, 0)
        state = await client.read_room_state(room_f)
        assert state.operation_mode == OPERATION_MODE_TEMPERATURE_PROGRAM
        assert state.supply_air_flow == 30
        assert state.extract_air_flow == 30
        assert await client.write_device_setting(room_f, 81, 20.0) == pytest.approx(20.0)
        state = await client.read_room_state(room_f)
        assert state.supply_air_flow == 0
        assert state.extract_air_flow == 0

        # Plain profile supports interval and night_ventilation, but rejects temperature_program.
        await client.write_operating_mode(room_plain, OPERATION_MODE_NIGHT_VENTILATION, 0, 0)
        plain_state = await client.read_room_state(room_plain)
        assert plain_state.operation_mode == OPERATION_MODE_NIGHT_VENTILATION
        with pytest.raises(MeltemModbusError):
            await client.write_operating_mode(room_plain, OPERATION_MODE_TEMPERATURE_PROGRAM, 0, 0)
