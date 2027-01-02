"""End-to-end chaos, fault-injection, shutdown lifecycle, and 16-unit scaling tests."""

from __future__ import annotations

import asyncio
from collections.abc import AsyncIterator, Mapping
from contextlib import AsyncExitStack, asynccontextmanager
from datetime import UTC, datetime
from types import SimpleNamespace
from typing import Any

import pytest
from homeassistant.components.modbus import async_get_temporary_unit
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from modbus_connection import (
    AcknowledgeError,
    IllegalDataAddressError,
    ModbusExceptionError,
    ModbusUnit,
)
from modbus_connection.mock import MockModbusConnection
from modbus_connection.tmodbus import ModbusConnection
from pytest_homeassistant.common import MockConfigEntry

import custom_components.meltem_ventilation as integration_init
from custom_components.meltem_ventilation import coordinator as coordinator_mod
from custom_components.meltem_ventilation import flow_helpers as flow_helpers_mod
from custom_components.meltem_ventilation import gateway_pairing as gateway_pairing_mod
from custom_components.meltem_ventilation import modbus_client as modbus_client_mod
from custom_components.meltem_ventilation import modbus_device_config as device_config_mod
from custom_components.meltem_ventilation import modbus_helpers as modbus_helpers_mod
from custom_components.meltem_ventilation import write_controller as write_controller_mod
from custom_components.meltem_ventilation.const import (
    DOMAIN,
    FIXED_TIMEOUT,
    MODEL_PROFILES,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_GATEWAY_REMOVE_NODE,
    REGISTER_SCHEDULE_COMMAND,
    REGISTER_SCHEDULE_SLOT,
    REGISTER_SCHEDULE_VALUE_2,
    REGISTER_SUPPLY_AIR_FLOW,
    SCHEDULE_COMMAND_ADD,
    SCHEDULE_COMMAND_DELETE,
    SCHEDULE_MAX_SLOTS,
    PresetMode,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.coordinator.gateway_management import (
    is_soft_reboot_in_progress,
)
from custom_components.meltem_ventilation.device import TransportPolicy
from custom_components.meltem_ventilation.gateway_connection import RtuTcpGatewayConnection
from custom_components.meltem_ventilation.gateway_pairing import PairingSnapshot
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import RoomConfig, ScheduleSwitchPoint
from custom_components.meltem_ventilation.services import ATTR_UNIT, SERVICE_RUN_SELF_TEST
from custom_components.meltem_ventilation.units import unit_subentry_data
from tools._mock_model import MockPairOutcome, unit_registers
from tools.mock_gateway import RtuTcpMockGateway

from ._coordinator_test_helpers import real_client_coordinator, set_jobs_due

_WEDNESDAY_UTC = datetime(2026, 12, 30, 4, 0, tzinfo=UTC).timestamp()
_FAST_LOOPBACK_TIMEOUT = 0.15


@pytest.fixture(autouse=True)
def _fast_chaos_timing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Keep real loopback fault-injection and settle timing fast and deterministic."""

    orig_prepare_unit = modbus_helpers_mod.prepare_unit

    def _fast_prepare_unit(
        unit: ModbusUnit,
        unit_id: int,
        policy: TransportPolicy,
        *,
        message_spacing: float = 0.0,
        timeout: float = FIXED_TIMEOUT,
    ) -> ModbusUnit:
        del message_spacing, timeout
        return orig_prepare_unit(
            unit, unit_id, policy, message_spacing=0.0, timeout=_FAST_LOOPBACK_TIMEOUT
        )

    monkeypatch.setattr(integration_init, "DEFAULT_MAX_REQUESTS_PER_SECOND", 1000.0)
    monkeypatch.setattr(modbus_helpers_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(modbus_client_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(flow_helpers_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(write_controller_mod, "WRITE_SETTLE_SECONDS", 0.0)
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
) -> AsyncIterator[tuple[RtuTcpMockGateway, MeltemModbusClient]]:
    """Run a real ``MeltemModbusClient`` over RTU-over-TCP against ``RtuTcpMockGateway``."""

    gateway = RtuTcpMockGateway(units, settle_seconds=0.0, wall_clock=lambda: _WEDNESDAY_UTC)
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
                timeout=_FAST_LOOPBACK_TIMEOUT,
            )
            try:
                yield gateway, client
            finally:
                client.shutdown()
    finally:
        await gateway.close()


@asynccontextmanager
async def _loopback_loaded_entry(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    units: Mapping[int, str],
    *,
    pair_outcome: MockPairOutcome = "success",
    pair_delay: float = 0.0,
    pair_profile: str = "ii_fc",
    expect_ha_stop: bool = False,
) -> AsyncIterator[tuple[RtuTcpMockGateway, MockConfigEntry, MeltemDataUpdateCoordinator]]:
    """Set up a real Meltem config entry + coordinator over RTU-over-TCP loopback.

    Uses a direct ``ModbusConnection`` to the loopback ``RtuTcpMockGateway`` so
    real RTU-over-TCP frames remain reachable during ``EVENT_HOMEASSISTANT_STOP``
    verification of ``meltem_ventilation``'s own stop handler.
    """

    gateway = RtuTcpMockGateway(
        units,
        settle_seconds=0.0,
        wall_clock=lambda: _WEDNESDAY_UTC,
        pair_outcome=pair_outcome,
        pair_delay=pair_delay,
        pair_profile=pair_profile,
    )
    bound_port = await gateway.start("127.0.0.1", 0)
    connection = RtuTcpGatewayConnection("127.0.0.1", bound_port)
    direct_link = ModbusConnection(connection.modbus_params())
    monkeypatch.setattr(
        integration_init,
        "async_get_unit",
        lambda _hass, _entry, _params, slave: direct_link.for_unit(slave),
    )

    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem Gateway M-WRG-GW",
        data=connection.as_data(),
        unique_id=connection.unique_id,
        subentries_data=[
            unit_subentry_data(
                {
                    "key": f"slave_{slave}",
                    "name": f"Unit {slave}",
                    "slave": slave,
                    "profile": profile,
                }
            )
            for slave, profile in units.items()
        ],
        version=2,
        minor_version=2,
        source="user",
        pref_disable_polling=True,
    )
    entry.add_to_hass(hass)
    try:
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        coordinator: MeltemDataUpdateCoordinator = entry.runtime_data.coordinator
        for room in coordinator.rooms:
            await coordinator.async_refresh_room_for_self_test(room.key)
        gateway.model.clear_write_history()
        yield gateway, entry, coordinator
    finally:
        try:
            if not expect_ha_stop and entry.state is ConfigEntryState.LOADED:
                await hass.config_entries.async_unload(entry.entry_id)
                await hass.async_block_till_done()
        finally:
            await direct_link.close()
            await gateway.close()


def _inject_fault_after_nth_write(
    monkeypatch: pytest.MonkeyPatch,
    gateway: RtuTcpMockGateway,
    *,
    slave: int,
    trigger_register: int,
    nth: int,
    fault: str,
) -> None:
    """Arm a one-shot gateway fault immediately after the ``nth`` write to ``trigger_register``."""

    orig_write = gateway.model.write
    seen = 0

    def _wrapped_write(address: int, register: int, value: int) -> int | None:
        nonlocal seen
        result = orig_write(address, register, value)
        if address == slave and register == trigger_register:
            seen += 1
            if seen == nth:
                gateway.inject_fault(fault, address=slave, count=1)
        return result

    monkeypatch.setattr(gateway.model, "write", _wrapped_write)


async def _read_all_schedule_slots(
    client: MeltemModbusClient, room: RoomConfig
) -> list[ScheduleSwitchPoint]:
    points: list[ScheduleSwitchPoint] = []
    for slot in range(SCHEDULE_MAX_SLOTS):
        point = await client.read_schedule_slot(room, slot)
        if point is None:
            break
        points.append(point)
    return points


async def test_schedule_delete_lost_reply_never_retries_or_deletes_neighbor(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
) -> None:
    """Lost reply on FC06 49000=DELETE must never retry and must leave neighbor slots intact."""

    room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
    async with _loopback_client(hass, {2: "ii_fc"}) as (gateway, client):
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode=PresetMode.LOW),
        )
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=1, day_of_week=2, hour=14, minute=0, mode=PresetMode.MEDIUM),
        )
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=2, day_of_week=4, hour=20, minute=0, mode=PresetMode.HIGH),
        )
        assert len(await _read_all_schedule_slots(client, room)) == 3

        gateway.model.clear_write_history()
        # delete_schedule_point writes 49011 once for pre-read verification and a second time
        # right before issuing FC06 49000 = SCHEDULE_COMMAND_DELETE.
        _inject_fault_after_nth_write(
            monkeypatch,
            gateway,
            slave=2,
            trigger_register=REGISTER_SCHEDULE_SLOT,
            nth=2,
            fault="lost-reply",
        )

        with pytest.raises(MeltemModbusError):
            await client.delete_schedule_point(room, 0, expected_timestamp=(0, 8, 0))

        delete_writes = [
            value
            for reg, value in gateway.model.writes_for(2)
            if reg == REGISTER_SCHEDULE_COMMAND and value == SCHEDULE_COMMAND_DELETE
        ]
        assert len(delete_writes) == 1

        # Both neighboring switchpoints must remain completely intact after slot compaction.
        client.clear_slave_state(2)
        remaining = await _read_all_schedule_slots(client, room)
        assert [(p.slot, p.day_of_week, p.hour, p.minute, p.mode) for p in remaining] == [
            (0, 2, 14, 0, PresetMode.MEDIUM),
            (1, 4, 20, 0, PresetMode.HIGH),
        ]


@pytest.mark.parametrize(
    ("fault", "expected_add_writes", "expected_slot_count"),
    [
        pytest.param("lost-reply", 1, 2, id="lost-reply-applied-once"),
        pytest.param("timeout", 0, 1, id="timeout-dropped-never-retried"),
    ],
)
async def test_schedule_add_lost_reply_and_timeout_never_retry(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
    fault: str,
    expected_add_writes: int,
    expected_slot_count: int,
) -> None:
    """Lost reply or timeout on FC06 49000=ADD must never trigger an automatic retry."""

    room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
    async with _loopback_client(hass, {2: "ii_fc"}) as (gateway, client):
        await client.add_schedule_point(
            room,
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode=PresetMode.LOW),
        )
        gateway.model.clear_write_history()
        _inject_fault_after_nth_write(
            monkeypatch,
            gateway,
            slave=2,
            trigger_register=REGISTER_SCHEDULE_VALUE_2,
            nth=1,
            fault=fault,
        )

        with pytest.raises(MeltemModbusError):
            await client.add_schedule_point(
                room,
                ScheduleSwitchPoint(slot=1, day_of_week=1, hour=10, minute=0, mode=PresetMode.HIGH),
            )

        add_writes = [
            value
            for reg, value in gateway.model.writes_for(2)
            if reg == REGISTER_SCHEDULE_COMMAND and value == SCHEDULE_COMMAND_ADD
        ]
        assert len(add_writes) == expected_add_writes

        client.clear_slave_state(2)
        remaining = await _read_all_schedule_slots(client, room)
        assert len(remaining) == expected_slot_count
        assert (remaining[0].day_of_week, remaining[0].hour, remaining[0].minute) == (0, 8, 0)


@pytest.mark.parametrize(
    ("fault_name", "expected_exception_type"),
    [
        pytest.param("illegal-address", IllegalDataAddressError, id="modbus-exception-0x02"),
        pytest.param("ack", AcknowledgeError, id="modbus-exception-0x05"),
    ],
)
async def test_soft_reboot_never_swallows_modbus_exceptions_as_success(
    hass: HomeAssistant,
    socket_enabled: None,
    fault_name: str,
    expected_exception_type: type[ModbusExceptionError],
) -> None:
    """Modbus exception replies (0x02, 0x05) on 41107 must fail loudly, never report success."""

    room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
    async with _loopback_client(hass, {2: "ii_fc"}) as (gateway, client):
        entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=2, source="user")
        entry.add_to_hass(hass)
        coordinator = MeltemDataUpdateCoordinator(
            hass,
            config_entry=entry,
            client=client,
            rooms=[room],
            max_requests_per_second=1000.0,
        )
        try:
            gateway.inject_fault(fault_name, address=1, count=1)

            with pytest.raises(HomeAssistantError) as exc_info:
                await coordinator.async_soft_reboot_gateway()

            cause = exc_info.value.__cause__
            assert isinstance(cause, MeltemModbusError)
            assert isinstance(cause.__cause__, expected_exception_type)
            assert is_soft_reboot_in_progress(coordinator) is False

            # Link and coordinator remain healthy for subsequent reads.
            state = await client.read_room_state(room)
            assert state.supply_air_flow is not None
        finally:
            await coordinator.async_shutdown()


async def test_ha_stop_during_foreground_self_test_restores_airflow_gracefully(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
) -> None:
    """EVENT_HOMEASSISTANT_STOP cancels an active foreground run_self_test and restores airflow."""

    async with _loopback_loaded_entry(hass, monkeypatch, {2: "ii_fc"}, expect_ha_stop=True) as (
        gateway,
        _entry,
        coordinator,
    ):
        await coordinator.async_set_airflow("slave_2", 40, 40)
        await coordinator.async_refresh_room_for_self_test("slave_2")
        assert gateway.registers[2][REGISTER_SUPPLY_AIR_FLOW] == 40
        assert gateway.registers[2][REGISTER_EXTRACT_AIR_FLOW] == 40

        entered_step = asyncio.Event()

        async def _pause_in_step(_seconds: float) -> None:
            entered_step.set()
            await asyncio.sleep(60)

        coordinator.self_test._sleep = _pause_in_step
        coordinator.self_test._initial_settle_seconds = 10.0
        coordinator.self_test._poll_interval_seconds = 0.0
        coordinator.self_test._step_timeout_seconds = 10.0

        service_task: asyncio.Task[Any] = asyncio.create_task(
            hass.services.async_call(
                DOMAIN,
                SERVICE_RUN_SELF_TEST,
                {ATTR_UNIT: "slave_2"},
                blocking=True,
                return_response=True,
            )
        )
        await asyncio.wait_for(entered_step.wait(), timeout=2.0)

        # Confirm the self-test has actively moved the unit to step 1 (20 m³/h) before stop fires.
        assert coordinator.self_test.is_running is True
        assert gateway.registers[2][REGISTER_SUPPLY_AIR_FLOW] == 20
        assert gateway.registers[2][REGISTER_EXTRACT_AIR_FLOW] == 20

        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        response = await asyncio.wait_for(service_task, timeout=5.0)
        await hass.async_block_till_done()

        assert isinstance(response, dict)
        assert response["status"] == "cancelled"
        assert len(response["units"]) == 1
        assert response["units"][0]["abort_reason"] == "cancelled"
        assert response["units"][0]["restored"] is True
        assert gateway.registers[2][REGISTER_SUPPLY_AIR_FLOW] == 40
        assert gateway.registers[2][REGISTER_EXTRACT_AIR_FLOW] == 40
        assert coordinator.polling_stopped is True


async def test_ha_stop_while_pairing_awaiting_completion_cleans_up_uncommitted_node(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
    socket_enabled: None,
) -> None:
    """EVENT_HOMEASSISTANT_STOP removes an uncommitted RF node left awaiting pairing completion."""

    monkeypatch.setattr(gateway_pairing_mod, "PAIRING_POLL_INTERVAL_SECONDS", 0.01)
    monkeypatch.setattr(gateway_pairing_mod, "PAIRING_VERIFY_POLL_INTERVAL_SECONDS", 0.01)

    async with _loopback_loaded_entry(
        hass,
        monkeypatch,
        {2: "ii_fc"},
        pair_outcome="success",
        pair_delay=0.0,
        pair_profile="ii_fc",
        expect_ha_stop=True,
    ) as (gateway, _entry, coordinator):
        coordinator.pairing._poll_interval_seconds = 0.01
        coordinator.pairing._verify_poll_interval_seconds = 0.01

        awaiting_event = asyncio.Event()
        orig_on_update = coordinator.pairing._on_update

        def _watch_pairing(snapshot: PairingSnapshot) -> None:
            if orig_on_update is not None:
                orig_on_update(snapshot)
            if snapshot.status == "awaiting_completion":
                awaiting_event.set()

        coordinator.pairing._on_update = _watch_pairing

        await coordinator.async_start_unit_pairing(
            mode="broadcast",
            series="m_wrg_ii",
            target_slave=3,
        )
        await asyncio.wait_for(awaiting_event.wait(), timeout=5.0)

        assert coordinator.pairing.snapshot.status == "awaiting_completion"
        assert coordinator.pairing.snapshot.slave == 3
        assert gateway.model.read(1, REGISTER_GATEWAY_NUMBER_OF_NODES, 1) == [2]

        gateway.model.clear_write_history()
        hass.bus.async_fire(EVENT_HOMEASSISTANT_STOP)
        await hass.async_block_till_done()

        after_stop = coordinator.pairing.snapshot
        assert after_stop.status == "cancelled"
        assert (REGISTER_GATEWAY_REMOVE_NODE, 3) in gateway.model.writes_for(1)
        assert gateway.model.read(1, REGISTER_GATEWAY_NUMBER_OF_NODES, 1) == [1]
        assert coordinator.polling_stopped is True


async def test_16_unit_scaled_polling_cycle_completes_without_errors(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """A 16-unit deployment completes full startup and steady-state polling with zero errors."""

    now = 1000.0
    monkeypatch.setattr(coordinator_mod, "time", SimpleNamespace(monotonic=lambda: now))

    conn = MockModbusConnection()
    rooms: list[RoomConfig] = []
    expected_flows: dict[str, int] = {}

    for idx in range(16):
        slave = 2 + idx
        profile = MODEL_PROFILES[idx % len(MODEL_PROFILES)]
        room_key = f"unit_{idx + 1}"
        flow = 20 + (idx * 5) % 60
        expected_flows[room_key] = flow
        rooms.append(RoomConfig(key=room_key, name=f"Room {idx + 1}", profile=profile, slave=slave))

        regs = unit_registers(profile, app_setup_code=0x1000 + idx)
        regs[REGISTER_EXTRACT_AIR_FLOW] = flow
        regs[REGISTER_SUPPLY_AIR_FLOW] = flow
        conn.for_unit(slave).holding.update(regs)

    async with real_client_coordinator(
        hass,
        *rooms,
        max_requests_per_second=4.0,
        link=conn,
    ) as (coordinator, _client, _conn, _entry):
        # Advance deterministic monotonic time at 4.0 req/s through startup warmup.
        startup_budget = len(coordinator.poll_jobs) * 3
        for _ in range(startup_budget):
            if not coordinator.startup_in_progress:
                break
            now += 0.25
            await coordinator.async_poll()

        assert coordinator.startup_in_progress is False

        # Trigger one complete steady-state polling cycle across every job for all 16 units.
        set_jobs_due(coordinator, now)
        for _ in range(len(coordinator.poll_jobs)):
            now += 0.25
            await coordinator.async_poll()

        assert coordinator.last_update_success is True
        assert coordinator.last_job_error is None
        assert coordinator.last_room_errors == {}
        assert coordinator.data is not None
        assert len(coordinator.data) == 16

        for room in rooms:
            state = coordinator.data[room.key]
            assert coordinator.room_available(room.key) is True
            assert coordinator.read_group_fresh(room.key, "flow") is True
            assert state.supply_air_flow == expected_flows[room.key]
            assert state.extract_air_flow == expected_flows[room.key]
            assert state.operation_mode is not None
