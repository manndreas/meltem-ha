"""Tests for the MeltemModbusClient lifecycle, error handling, and writes."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import replace
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.exceptions import HomeAssistantError
from modbus_connection import (
    IllegalDataValueError,
    ModbusConnectionError,
    ModbusTimeoutError,
    ModbusUnit,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit, WriteEvent

from custom_components.meltem_ventilation.const import (
    DEFAULT_GATEWAY_DEVICE_ID,
    MODE_AUTOMATIC_VALUE,
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_INTENSIVE,
    PRESET_MODE_CODE_MEDIUM,
    REGISTER_APPLY,
    REGISTER_CO2_MAX_LEVEL,
    REGISTER_CO2_STARTING_POINT,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_GATEWAY_MAC_START,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_GATEWAY_UPTIME,
    REGISTER_HUMIDITY_MAX_LEVEL,
    REGISTER_HUMIDITY_MIN_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_PRODUCT_ID,
    TRANSPORT_RETRY_DELAY_SECONDS,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
)
from custom_components.meltem_ventilation.models import (
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from .common import TEST_GATEWAY_MAC, TEST_PORT, TEST_UNIT_1
from .common import read_events as _reads

_ROOM = TEST_UNIT_1
_ROOM_S = RoomConfig(key="unit_s", name="Unit S", profile="s_plain", slave=3)
_ROOM_F = RoomConfig(key="unit_f", name="Unit F", profile="ii_f", slave=5)
_ROOM_FC_VOC = RoomConfig(key="unit_v", name="Unit V", profile="ii_fc_voc", slave=4)
_AIRFLOW = RefreshPlan.only(refresh_airflow=True)


@contextmanager
def _managed_client(
    unit_factory: Callable[[int], ModbusUnit],
    *,
    max_requests_per_second: float | None = None,
) -> Iterator[MeltemModbusClient]:
    client = MeltemModbusClient(
        unit_factory,
        port=TEST_PORT,
        max_requests_per_second=max_requests_per_second,
    )
    try:
        yield client
    finally:
        client.shutdown()


def _tracking_factory(
    link: MockModbusConnection,
) -> tuple[Callable[[int], MockModbusUnit], list[int]]:
    requested: list[int] = []

    def _factory(unit_id: int) -> MockModbusUnit:
        requested.append(unit_id)
        return link.for_unit(unit_id)

    return _factory, requested


def _writes(link: MockModbusConnection, room: RoomConfig) -> list[WriteEvent]:
    events: list[WriteEvent] = []
    link.for_unit(room.slave).on_write(events.append)
    return events


def _written(events: list[WriteEvent]) -> list[tuple[int, int]]:
    for event in events:
        assert event.function_code == 0x06
        assert len(event.values) == 1
    return [(event.address, int(event.values[0])) for event in events]


def _warning_messages(caplog: pytest.LogCaptureFixture) -> list[str]:
    return [record.getMessage() for record in caplog.records if record.levelname == "WARNING"]


# ---------------------------------------------------------------------------
#  Units and link timing
# ---------------------------------------------------------------------------


class TestUnits:
    async def test_every_unit_asks_for_the_gateway_timing(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        gateway = link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 1

        await client.async_validate_gateway()
        await client.read_room_state(_ROOM, RoomState(), _AIRFLOW)

        for unit in (gateway, link.for_unit(_ROOM.slave)):
            assert unit.message_spacing == 0.1
            assert unit.required_timeout == 0.8

    async def test_each_unit_is_requested_once(self, link: MockModbusConnection) -> None:
        factory, requested = _tracking_factory(link)

        with _managed_client(factory) as client:
            for _ in range(2):
                await client.read_room_state(_ROOM, RoomState(), _AIRFLOW)
                await client.read_room_state(_ROOM_S, RoomState(), _AIRFLOW)

        assert requested == [2, 3]

    async def test_constructor_applies_initial_request_rate(
        self,
        link: MockModbusConnection,
        sleeps: list[float],
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        clock = SimpleNamespace(now=100.0)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.time",
            SimpleNamespace(monotonic=lambda: clock.now),
        )

        async def _advance(seconds: float) -> None:
            sleeps.append(seconds)
            clock.now += seconds

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.device.transport.async_sleep",
            _advance,
        )
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 1

        with _managed_client(link.for_unit, max_requests_per_second=2.5) as client:
            await client.async_read_gateway_node_count()
            await client.async_read_gateway_node_count()

        assert sleeps == [pytest.approx(0.4)]

    async def test_answered_reads_update_the_silence_timer(
        self, client: MeltemModbusClient
    ) -> None:
        assert client.seconds_since_successful_read(2) is None

        await client.read_room_state(_ROOM, RoomState(), _AIRFLOW)

        elapsed = client.seconds_since_successful_read(2)
        assert elapsed is not None
        assert elapsed >= 0.0
        assert client.seconds_since_successful_read(3) is None


# ---------------------------------------------------------------------------
#  Gateway operations
# ---------------------------------------------------------------------------


class TestGatewayOperations:
    async def test_validate_reads_the_gateway_node_count(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        gateway = link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 1

        await client.async_validate_gateway()

        assert _reads(gateway) == [(REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

    async def test_validate_reports_a_silent_gateway(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).fail_requests(ModbusTimeoutError("silent"))

        with pytest.raises(MeltemModbusError, match="validating the gateway") as err:
            await client.async_validate_gateway()

        assert not isinstance(err.value, MeltemConnectionError)

    async def test_validate_passes_a_link_conflict_through(self) -> None:
        conflict = HomeAssistantError("already in use with different link settings")

        def _conflicting(_unit_id: int) -> MockModbusUnit:
            raise conflict

        with _managed_client(_conflicting) as client, pytest.raises(HomeAssistantError) as err:
            await client.async_validate_gateway()

        assert err.value is conflict

    async def test_disconnect_gateway_ignores_a_dead_link(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        disconnect = AsyncMock(side_effect=ModbusConnectionError("already gone"))
        monkeypatch.setattr(link.for_unit(DEFAULT_GATEWAY_DEVICE_ID), "disconnect", disconnect)

        await client.async_disconnect_gateway()

        disconnect.assert_awaited_once()

    async def test_unexpected_gateway_error_is_logged_and_passed_through(
        self,
        client: MeltemModbusClient,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        error = RuntimeError("programming error")

        async def _raise(_gateway: object) -> int:
            raise error

        monkeypatch.setattr(
            "custom_components.meltem_ventilation.modbus_client.MeltemGateway.async_read_uptime",
            _raise,
        )

        with pytest.raises(RuntimeError) as err:
            await client.async_read_gateway_uptime()

        assert err.value is error
        record = next(
            (
                record
                for record in caplog.records
                if record.getMessage() == "Unexpected error while reading gateway uptime"
            ),
            None,
        )
        assert record is not None
        assert record.levelname == "ERROR"
        assert isinstance(record.exc_info, tuple)
        assert record.exc_info[1] is error

    async def test_read_gateway_mac_decodes_three_registers(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        gateway = link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding[REGISTER_GATEWAY_MAC_START] = [0x0200, 0x0000, 0x0001]

        assert await client.async_read_gateway_mac() == TEST_GATEWAY_MAC
        assert _reads(gateway) == [(REGISTER_GATEWAY_MAC_START, 3)]

    @pytest.mark.parametrize("words", [[0, 0, 0], [0xFFFF] * 3, [0x0100, 0, 1]])
    async def test_invalid_gateway_mac_uses_the_modbus_error_contract(
        self, client: MeltemModbusClient, link: MockModbusConnection, words: list[int]
    ) -> None:
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).holding[REGISTER_GATEWAY_MAC_START] = words

        with pytest.raises(MeltemModbusError, match="invalid Ethernet MAC address") as err:
            await client.async_read_gateway_mac()

        assert not isinstance(err.value, MeltemConnectionError)

    async def test_read_gateway_uptime_decodes_low_word_first(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        gateway = link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding[REGISTER_GATEWAY_UPTIME] = [0x5678, 0x1234]

        assert await client.async_read_gateway_uptime() == 0x12345678
        assert _reads(gateway) == [(REGISTER_GATEWAY_UPTIME, 2)]

    async def test_discovery_uses_the_gateway_unit(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        gateway = link.for_unit(DEFAULT_GATEWAY_DEVICE_ID)
        gateway.holding.update(
            {REGISTER_GATEWAY_NUMBER_OF_NODES: 2, REGISTER_GATEWAY_NODE_ADDRESS_1: [2, 3]}
        )

        assert await client.discover_gateway_units(2, 16) == [2, 3]
        assert _reads(gateway) == [
            (REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
            (REGISTER_GATEWAY_NODE_ADDRESS_1, 2),
        ]

    async def test_strict_discovery_passes_meltem_modbus_error_through(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).fail_requests(ModbusTimeoutError("silent"))

        with pytest.raises(MeltemModbusError, match="node count") as err:
            await client.discover_gateway_units(2, 16, strict=True)

        assert not isinstance(err.value, MeltemConnectionError)

    async def test_probe_uses_the_room_unit(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        link.for_unit(4).holding[REGISTER_PRODUCT_ID] = [0xC874, 0x0001]

        result = await client.probe_slave_details(4)

        assert result.product_id == 116852
        assert result.app_setup_code is None
        assert result.preview is not None
        assert result.preview.startswith("ID 116852 |")
        assert link.for_unit(DEFAULT_GATEWAY_DEVICE_ID).read_events == []


# ---------------------------------------------------------------------------
#  Failures while reading
# ---------------------------------------------------------------------------


class TestReadFailures:
    async def test_a_lost_read_link_is_raised_without_retry(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        sleeps: list[float],
    ) -> None:
        unit = link.for_unit(2)
        unit.fail_requests(ModbusConnectionError("unplugged"))

        with pytest.raises(MeltemConnectionError, match=TEST_PORT):
            await client.read_room_state(_ROOM, RoomState(), RefreshPlan())

        assert len(unit.read_events) == 1
        assert sleeps == []

    async def test_a_silent_unit_ends_the_job_after_its_first_block(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        unit = link.for_unit(2)
        unit.fail_requests(ModbusTimeoutError("silent"))
        previous = RoomState(supply_air_flow=30, operation_mode="manual")

        state = await client.read_room_state(_ROOM, previous, RefreshPlan())

        assert _reads(unit) == [(REGISTER_EXTRACT_AIR_FLOW, 2)]
        assert state.supply_air_flow == 30
        assert state.operation_mode == "manual"
        for group in (
            "flow",
            "flow_control",
            "intensive",
            "status",
            "filter",
            "temperature",
            "hours",
        ):
            health = state.read_health_for(group)
            assert health.consecutive_failures == 1
            assert health.last_error_timed_out is True

    async def test_a_unit_falling_silent_mid_job_skips_the_mode_reads(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        unit = link.for_unit(2)
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [40, 40]
        unit.fail_read(REGISTER_EXHAUST_AIR_TEMPERATURE, ModbusTimeoutError("silent"))

        state, outcome = await client.read_room(_ROOM, RoomState(), RefreshPlan())

        assert state.supply_air_flow == 40
        assert all(address != REGISTER_MODE_STATUS for address, _count in _reads(unit))
        assert outcome.attempted_groups == {"flow", "temperature"}
        for group in ("flow_control", "intensive"):
            health = state.read_health_for(group)
            assert health.consecutive_failures == 1
            assert health.last_error_timed_out is True
        assert state.read_health_for("status").last_attempt is None
        assert state.read_health_for("filter").last_attempt is None
        assert state.read_health_for("hours").last_attempt is None

    async def test_a_lost_link_during_mode_read_raises_connection_error(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        unit = link.for_unit(2)
        unit.holding[REGISTER_EXTRACT_AIR_FLOW] = [40, 40]
        unit.fail_read(REGISTER_MODE_STATUS, ModbusConnectionError("unplugged"))

        with pytest.raises(MeltemConnectionError, match=TEST_PORT):
            await client.read_room(_ROOM, RoomState(), _AIRFLOW)

    async def test_silent_units_do_not_recycle_the_link(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        for slave in (2, 3):
            link.for_unit(slave).fail_requests(ModbusTimeoutError("silent"))

        for room in (_ROOM, _ROOM_S):
            await client.read_room_state(room, RoomState(), RefreshPlan())

        assert client.transport_diagnostics()["link_recycles"] == 0

    async def test_a_silent_unit_does_not_affect_its_neighbours(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        link.for_unit(2).fail_requests(ModbusTimeoutError("silent"))
        link.for_unit(3).holding[REGISTER_EXTRACT_AIR_FLOW] = [40, 40]

        await client.read_room_state(_ROOM, RoomState(), _AIRFLOW)
        state = await client.read_room_state(_ROOM_S, RoomState(), _AIRFLOW)

        assert state.supply_air_flow == 40
        assert state.read_health_for("flow").consecutive_failures == 0

    async def test_shutdown_rejects_later_operations(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)
        client.shutdown()

        with pytest.raises(MeltemConnectionError, match="shut down"):
            await client.read_room_state(_ROOM, RoomState(), RefreshPlan())
        with pytest.raises(MeltemConnectionError, match="shut down"):
            await client.write_level(_ROOM, 40)

        assert link.for_unit(2).read_events == []
        assert events == []

    async def test_external_input_after_shutdown_does_not_acquire_unit(
        self, link: MockModbusConnection
    ) -> None:
        factory, requested = _tracking_factory(link)

        with _managed_client(factory) as client:
            client.shutdown()

            with pytest.raises(MeltemConnectionError, match="shut down"):
                await client.async_validate_gateway()
            with pytest.raises(MeltemConnectionError, match="shut down"):
                await client.async_read_external_input_setting(_ROOM, "external_input_level")
            with pytest.raises(MeltemConnectionError, match="shut down"):
                await client.async_write_external_input_setting(_ROOM, "external_input_level", 60)

        assert requested == []

    async def test_connect_timeout_on_gateway_and_writes_raises_connection_error(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        with patch.object(
            link, "_connect_client", new=AsyncMock(side_effect=ModbusTimeoutError("open"))
        ):
            with pytest.raises(MeltemConnectionError, match=TEST_PORT):
                await client.async_read_gateway_uptime()
            with pytest.raises(MeltemConnectionError, match=TEST_PORT):
                await client.write_level(_ROOM, 40)
            with pytest.raises(MeltemConnectionError, match=TEST_PORT):
                await client.write_control_setting(_ROOM_FC_VOC, "humidity_starting_point", 60)
            with pytest.raises(MeltemConnectionError, match=TEST_PORT):
                await client.async_write_external_input_setting(_ROOM, "external_input_level", 60)


# ---------------------------------------------------------------------------
#  Writes
# ---------------------------------------------------------------------------


class TestWriteLevel:
    @pytest.mark.parametrize(
        ("room", "level", "expected"),
        [
            pytest.param(
                _ROOM,
                0,
                [
                    (REGISTER_PRESET_MODE, 0),
                    (REGISTER_PRESET_VALUE, 0),
                    (REGISTER_MODE, MODE_OFF),
                    (REGISTER_CURRENT_LEVEL, 0),
                    (REGISTER_APPLY, 0),
                ],
                id="zero-switches-the-unit-off",
            ),
            pytest.param(
                _ROOM,
                -5,
                [
                    (REGISTER_PRESET_MODE, 0),
                    (REGISTER_PRESET_VALUE, 0),
                    (REGISTER_MODE, MODE_OFF),
                    (REGISTER_CURRENT_LEVEL, 0),
                    (REGISTER_APPLY, 0),
                ],
                id="negative-switches-the-unit-off",
            ),
            pytest.param(
                _ROOM,
                50,
                [(REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 100), (REGISTER_APPLY, 0)],
                id="scaled-to-the-raw-range",
            ),
            pytest.param(
                _ROOM_S,
                97,
                [(REGISTER_MODE, MODE_MANUAL), (REGISTER_CURRENT_LEVEL, 200), (REGISTER_APPLY, 0)],
                id="s-profile-scales-to-its-own-maximum",
            ),
        ],
    )
    async def test_writes_mode_level_and_apply(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        room: RoomConfig,
        level: int,
        expected: list[tuple[int, int]],
    ) -> None:
        events = _writes(link, room)

        await client.write_level(room, level)

        assert _written(events) == expected
        # The manuals only list single-register writes (0x06).
        assert {event.function_code for event in events} == {0x06}

    async def test_a_rejected_write_is_raised(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)
        link.for_unit(2).fail_write(REGISTER_CURRENT_LEVEL, IllegalDataValueError())

        with pytest.raises(MeltemModbusError, match="writing level") as err:
            await client.write_level(_ROOM, 50)

        assert not isinstance(err.value, MeltemConnectionError)
        # The APPLY latch must not fire after a half-written request.
        assert _written(events) == [(REGISTER_MODE, MODE_MANUAL)]

    async def test_an_unanswered_write_is_retried_once(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        unit = link.for_unit(_ROOM.slave)
        events = _writes(link, _ROOM)
        attempts: list[int] = []
        write_register = unit.write_register

        async def _lose_the_first_apply(address: int, value: int) -> None:
            attempts.append(address)
            if address == REGISTER_APPLY and attempts.count(REGISTER_APPLY) == 1:
                raise ModbusTimeoutError("lost")
            await write_register(address, value)

        monkeypatch.setattr(unit, "write_register", _lose_the_first_apply)

        await client.write_level(_ROOM, 50)

        assert attempts == [
            REGISTER_MODE,
            REGISTER_CURRENT_LEVEL,
            REGISTER_APPLY,
            REGISTER_APPLY,
        ]
        assert _written(events) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 100),
            (REGISTER_APPLY, 0),
        ]

    async def test_a_write_unanswered_twice_is_raised(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        unit = link.for_unit(_ROOM.slave)
        events = _writes(link, _ROOM)
        attempts: list[int] = []
        write_register = unit.write_register

        async def _record_attempt(address: int, value: int) -> None:
            attempts.append(address)
            await write_register(address, value)

        monkeypatch.setattr(unit, "write_register", _record_attempt)
        unit.fail_write(REGISTER_APPLY, ModbusTimeoutError("silent"))

        with pytest.raises(MeltemModbusError, match="silent") as err:
            await client.write_level(_ROOM, 50)

        assert not isinstance(err.value, MeltemConnectionError)
        assert attempts == [
            REGISTER_MODE,
            REGISTER_CURRENT_LEVEL,
            REGISTER_APPLY,
            REGISTER_APPLY,
        ]
        assert _written(events) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 100),
        ]

    async def test_a_lost_write_link_is_retried_once_after_the_usb_recovery_delay(
        self, client: MeltemModbusClient, link: MockModbusConnection, sleeps: list[float]
    ) -> None:
        unit = link.for_unit(2)
        events = _writes(link, _ROOM)
        unit.fail_requests(ModbusConnectionError("unplugged"))

        with pytest.raises(MeltemConnectionError, match=TEST_PORT):
            await client.write_level(_ROOM, 50)

        assert events == []
        # The client uses the production delay that lets a USB endpoint re-enumerate.
        assert sleeps == [TRANSPORT_RETRY_DELAY_SECONDS]
        assert TRANSPORT_RETRY_DELAY_SECONDS == 5.0


class TestWriteUnbalancedLevels:
    @pytest.mark.parametrize(
        "failed_register",
        [REGISTER_MODE, REGISTER_CURRENT_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL, REGISTER_APPLY],
        ids=("mode", "supply", "extract", "apply"),
    )
    @pytest.mark.parametrize(
        "failure", ["rejected", "timeout", "applied_timeout", "cancelled", "applied_cancelled"]
    )
    async def test_interrupted_write_stops_and_a_followup_rewrites_all_targets(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        monkeypatch: pytest.MonkeyPatch,
        failed_register: int,
        failure: str,
    ) -> None:
        unit = link.for_unit(_ROOM.slave)
        events = _writes(link, _ROOM)
        original_write = unit.write_register
        attempts: list[int] = []
        failing = True

        async def interrupted_write(address: int, value: int) -> None:
            attempts.append(address)
            if failing and address == failed_register:
                if failure.startswith("applied_"):
                    await original_write(address, value)
                if failure.endswith("cancelled"):
                    raise asyncio.CancelledError()
                if failure == "rejected":
                    raise IllegalDataValueError()
                raise ModbusTimeoutError("write response lost")
            await original_write(address, value)

        monkeypatch.setattr(unit, "write_register", interrupted_write)
        sequence = [
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 120),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 80),
            (REGISTER_APPLY, 0),
        ]
        failed_index = next(
            i for i, (address, _) in enumerate(sequence) if address == failed_register
        )
        repeats = 2 if failure.endswith("timeout") else 1
        expected_error = (
            asyncio.CancelledError if failure.endswith("cancelled") else MeltemModbusError
        )

        with pytest.raises(expected_error):
            await client.write_unbalanced_levels(_ROOM, 60, 40)

        assert (
            attempts
            == [address for address, _ in sequence[:failed_index]] + [failed_register] * repeats
        )
        accepted = sequence[:failed_index]
        if failure.startswith("applied_"):
            accepted += [sequence[failed_index]] * repeats
        assert _written(events) == accepted

        failing = False
        await client.write_unbalanced_levels(_ROOM, 30, 50)

        assert _written(events)[len(accepted) :] == [
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 60),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 100),
            (REGISTER_APPLY, 0),
        ]

    @pytest.mark.parametrize(
        ("supply", "extract", "raw_supply", "raw_extract"),
        [(60, 40, 120, 80), (999, -10, 200, 0)],
        ids=("scaled", "clamped"),
    )
    async def test_writes_mode_and_both_levels(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        supply: int,
        extract: int,
        raw_supply: int,
        raw_extract: int,
    ) -> None:
        events = _writes(link, _ROOM)

        await client.write_unbalanced_levels(_ROOM, supply, extract)

        assert _written(events) == [
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, raw_supply),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, raw_extract),
            (REGISTER_APPLY, 0),
        ]


class TestWriteOperatingMode:
    @pytest.mark.parametrize(
        ("operation_mode", "selector"),
        [
            ("humidity_control", MODE_HUMIDITY_CONTROL_VALUE),
            ("co2_control", MODE_CO2_CONTROL_VALUE),
            ("automatic", MODE_AUTOMATIC_VALUE),
        ],
    )
    async def test_sensor_modes_write_the_selector(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        operation_mode: str,
        selector: int,
    ) -> None:
        events = _writes(link, _ROOM_FC_VOC)

        await client.write_operating_mode(_ROOM_FC_VOC, operation_mode, 45, 45)

        assert _written(events) == [
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, selector),
            (REGISTER_APPLY, 0),
        ]

    async def test_unbalanced_mode_keeps_both_levels(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        await client.write_operating_mode(_ROOM, "unbalanced", 60, 40)

        assert _written(events) == [
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 120),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 80),
            (REGISTER_APPLY, 0),
        ]

    async def test_off_mode_clears_the_level(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        await client.write_operating_mode(_ROOM, "off", 60, 40)

        assert _written(events) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_OFF),
            (REGISTER_CURRENT_LEVEL, 0),
            (REGISTER_APPLY, 0),
        ]

    async def test_manual_mode_writes_the_balanced_level(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        await client.write_operating_mode(_ROOM, "manual", 60, 40)

        assert _written(events) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 120),
            (REGISTER_APPLY, 0),
        ]

    async def test_unknown_mode_is_rejected_before_writing(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        with pytest.raises(MeltemModbusError, match="Unsupported operating mode"):
            await client.write_operating_mode(_ROOM, "turbo", 60, 40)

        assert events == []

    @pytest.mark.parametrize(
        ("room", "operation_mode"),
        [
            pytest.param(_ROOM, "humidity_control", id="plain-humidity"),
            pytest.param(_ROOM, "co2_control", id="plain-co2"),
            pytest.param(_ROOM, "automatic", id="plain-automatic"),
            pytest.param(_ROOM_F, "co2_control", id="f-co2"),
            pytest.param(_ROOM_F, "automatic", id="f-automatic"),
        ],
    )
    async def test_sensor_mode_unsupported_by_profile_is_rejected_without_writing(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        room: RoomConfig,
        operation_mode: str,
    ) -> None:
        events = _writes(link, room)

        with pytest.raises(MeltemModbusError, match="Unsupported operating mode"):
            await client.write_operating_mode(room, operation_mode, 45, 45)

        assert events == []

    async def test_humidity_profile_allows_humidity_control(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM_F)

        await client.write_operating_mode(_ROOM_F, "humidity_control", 45, 45)

        assert _written(events) == [
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_HUMIDITY_CONTROL_VALUE),
            (REGISTER_APPLY, 0),
        ]

    async def test_clear_intensive_zeroes_a_stale_override_in_the_same_commit(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM_F)

        await client.write_operating_mode(_ROOM_F, "humidity_control", 45, 45, clear_intensive=True)

        assert _written(events) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_HUMIDITY_CONTROL_VALUE),
            (REGISTER_APPLY, 0),
        ]

    async def test_clear_intensive_applies_to_manual_and_unbalanced_writes(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        await client.write_level(_ROOM, 30, clear_intensive=True)
        await client.write_unbalanced_levels(_ROOM, 60, 40, clear_intensive=True)

        assert _written(events) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 60),
            (REGISTER_APPLY, 0),
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 120),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 80),
            (REGISTER_APPLY, 0),
        ]


class TestWritePresetMode:
    @pytest.mark.parametrize(
        ("preset_mode", "expected"),
        [
            pytest.param(
                "medium",
                [
                    (REGISTER_PRESET_MODE, 0),
                    (REGISTER_PRESET_VALUE, 0),
                    (REGISTER_MODE, MODE_MANUAL),
                    (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_MEDIUM),
                    (REGISTER_APPLY, 0),
                ],
                id="quick-mode-clears-the-shadow-registers-first",
            ),
            pytest.param(
                "intensive",
                [
                    (REGISTER_PRESET_MODE, MODE_MANUAL),
                    (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE),
                    (REGISTER_APPLY, 0),
                ],
                id="intensive-writes-only-the-shadow-registers",
            ),
        ],
    )
    async def test_writes_the_preset_sequence(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        preset_mode: str,
        expected: list[tuple[int, int]],
    ) -> None:
        events = _writes(link, _ROOM)

        await client.write_preset_mode(_ROOM, preset_mode)

        assert _written(events) == expected

    async def test_clearing_intensive_leaves_the_base_mode_alone(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        await client.clear_intensive(_ROOM)

        assert _written(events) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_APPLY, 0),
        ]

    async def test_unknown_preset_is_rejected(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM)

        with pytest.raises(MeltemModbusError, match="Unsupported preset mode"):
            await client.write_preset_mode(_ROOM, "turbo")

        assert events == []

    async def test_a_commit_over_staged_registers_is_logged(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        unit = link.for_unit(_ROOM.slave)
        events = _writes(link, _ROOM)
        unit.fail_write(REGISTER_EXTRACT_AIR_TARGET_LEVEL, IllegalDataValueError())
        with pytest.raises(MeltemModbusError):
            await client.write_unbalanced_levels(_ROOM, 60, 40)
        unit.fail_write(REGISTER_EXTRACT_AIR_TARGET_LEVEL, None)

        # A command that fails before APPLY has not applied the staged registers yet.
        unit.fail_write(REGISTER_PRESET_MODE, IllegalDataValueError())
        with pytest.raises(MeltemModbusError):
            await client.clear_intensive(_ROOM)
        assert not _warning_messages(caplog)
        unit.fail_write(REGISTER_PRESET_MODE, None)

        await client.clear_intensive(_ROOM)

        # The command itself is unchanged; only the log shows the staged registers.
        assert _written(events)[-3:] == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_APPLY, 0),
        ]
        warnings = _warning_messages(caplog)
        assert len(warnings) == 1
        assert "clearing intensive mode also applies" in warnings[0]
        # The refused extract target never reached the unit, so it is not staged.
        assert "applies current_level, mode, left staged" in warnings[0]

        caplog.clear()
        await client.write_unbalanced_levels(_ROOM, 30, 50)
        await client.clear_intensive(_ROOM)

        assert not _warning_messages(caplog)

    async def test_a_write_without_an_answer_counts_as_staged(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        unit = link.for_unit(_ROOM.slave)
        unit.fail_write(REGISTER_EXTRACT_AIR_TARGET_LEVEL, ModbusTimeoutError("lost"))
        with pytest.raises(MeltemModbusError):
            await client.write_unbalanced_levels(_ROOM, 60, 40)
        unit.fail_write(REGISTER_EXTRACT_AIR_TARGET_LEVEL, None)

        await client.clear_intensive(_ROOM)

        warnings = _warning_messages(caplog)
        assert len(warnings) == 1
        assert "current_level, extract_target_level, mode" in warnings[0]


class TestWriteControlSetting:
    @pytest.mark.parametrize(
        ("setting_key", "value", "register", "expected"),
        [
            ("humidity_starting_point", 50, REGISTER_HUMIDITY_STARTING_POINT, 50),
            ("co2_starting_point", 850, REGISTER_CO2_STARTING_POINT, 850),
            ("humidity_starting_point", 99, REGISTER_HUMIDITY_STARTING_POINT, 80),
            ("humidity_max_level", 0, REGISTER_HUMIDITY_MAX_LEVEL, 10),
            ("co2_starting_point", 1800, REGISTER_CO2_STARTING_POINT, 1200),
            ("co2_max_level", 0, REGISTER_CO2_MAX_LEVEL, 10),
            ("humidity_min_level", 15, REGISTER_HUMIDITY_MIN_LEVEL, 20),
        ],
        ids=[
            "humidity",
            "co2",
            "humidity-upper-bound",
            "humidity-lower-bound",
            "co2-upper-bound",
            "co2-lower-bound",
            "step",
        ],
    )
    async def test_writes_the_clamped_and_stepped_value(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        setting_key: str,
        value: int,
        register: int,
        expected: int,
    ) -> None:
        events = _writes(link, _ROOM_FC_VOC)

        written = await client.write_control_setting(_ROOM_FC_VOC, setting_key, value)

        assert written == expected
        assert _written(events) == [(register, expected)]

    async def test_unknown_setting_is_rejected(
        self, client: MeltemModbusClient, link: MockModbusConnection
    ) -> None:
        events = _writes(link, _ROOM_FC_VOC)

        with pytest.raises(MeltemModbusError, match="Unsupported control setting"):
            await client.write_control_setting(_ROOM_FC_VOC, "turbo", 1)

        assert events == []

    @pytest.mark.parametrize(
        ("room", "setting_key", "value"),
        [
            pytest.param(_ROOM, "humidity_starting_point", 60, id="plain-humidity"),
            pytest.param(_ROOM_F, "co2_starting_point", 800, id="f-co2"),
        ],
    )
    async def test_setting_unsupported_by_profile_is_rejected_without_writing(
        self,
        client: MeltemModbusClient,
        link: MockModbusConnection,
        room: RoomConfig,
        setting_key: str,
        value: int,
    ) -> None:
        events = _writes(link, room)

        with pytest.raises(MeltemModbusError, match="Unsupported control setting"):
            await client.write_control_setting(room, setting_key, value)

        assert events == []


# ---------------------------------------------------------------------------
#  Small helpers
# ---------------------------------------------------------------------------


class TestSupportsHelper:
    @pytest.mark.parametrize(
        ("supported", "key", "expected"),
        [
            (None, "anything", True),
            (frozenset({"exhaust_temperature"}), "exhaust_temperature", True),
            (frozenset({"exhaust_temperature"}), "humidity_extract_air", False),
        ],
        ids=("unconstrained", "listed", "not-listed"),
    )
    def test_only_listed_keys_are_supported(
        self, supported: frozenset[str] | None, key: str, expected: bool
    ) -> None:
        room = replace(_ROOM, supported_entity_keys=supported)

        assert room.supports(key) is expected
