"""End-to-end control-sequence tests against the loopback RTU-over-TCP mock gateway.

Each scenario drives the real Home Assistant config entry, coordinator,
``WriteController``, ``MeltemModbusClient``, entities, and services over real
loopback TCP, asserting the exact FC06 register write sequence, write
confirmation / data-health outcome, and final entity states.
"""

from __future__ import annotations

import logging
from collections.abc import AsyncIterator, Mapping
from contextlib import asynccontextmanager
from dataclasses import dataclass, replace

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import ATTR_DEVICE_ID, STATE_OFF, STATE_ON, STATE_UNAVAILABLE, Platform
from homeassistant.core import HomeAssistant, State
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from modbus_connection import ModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DOMAIN,
    FIXED_TIMEOUT,
    MODE_CO2_CONTROL_VALUE,
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_TEMPERATURE_PROGRAM_VALUE,
    MODE_UNBALANCED,
    PRESET_MODE_CODE_HIGH,
    PRESET_MODE_CODE_INTENSIVE,
    PRESET_MODE_CODE_INTERVAL,
    PRESET_MODE_CODE_LOW,
    PRESET_MODE_CODE_MEDIUM,
    PRESET_MODE_CODE_NIGHT,
    PRESET_MODE_INACTIVE,
    REGISTER_APPLY,
    REGISTER_CURRENT_LEVEL,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_PRESET_MODE,
    REGISTER_PRESET_VALUE,
    REGISTER_SCHEDULER_COMMAND,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.device import TransportPolicy
from custom_components.meltem_ventilation.frontend._widget_common import unit_alerts
from custom_components.meltem_ventilation.frontend.widgets_maintenance import (
    build_system_health_response,
)
from custom_components.meltem_ventilation.gateway_connection import RtuTcpGatewayConnection
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.models import WriteConfirmation
from custom_components.meltem_ventilation.services import (
    ATTR_AIRFLOW,
    ATTR_EXTRACT_AIRFLOW,
    ATTR_EXTRACT_DEVICES,
    ATTR_SUPPLY_AIRFLOW,
    ATTR_SUPPLY_DEVICES,
    SERVICE_SET_AIRFLOW,
    SERVICE_SET_CROSS_VENTILATION,
)
from custom_components.meltem_ventilation.units import unit_subentry_data
from tools._mock_model import IntensiveStatusEncoding
from tools.mock_gateway import RtuTcpMockGateway

from .common import allow_next_read, refresh_room_after_write, skip_startup


@pytest.fixture(autouse=True)
def _fast_loopback_modbus_timing(monkeypatch: pytest.MonkeyPatch) -> None:
    """Disable production bus-pacing sleeps in loopback mock-gateway E2E tests."""

    import custom_components.meltem_ventilation as integration_init
    from custom_components.meltem_ventilation import flow_helpers as flow_helpers_mod
    from custom_components.meltem_ventilation import modbus_client as modbus_client_mod
    from custom_components.meltem_ventilation import modbus_helpers as modbus_helpers_mod
    from custom_components.meltem_ventilation import write_controller as write_controller_mod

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

    monkeypatch.setattr(integration_init, "DEFAULT_MAX_REQUESTS_PER_SECOND", 1000.0)
    monkeypatch.setattr(write_controller_mod, "WRITE_SETTLE_SECONDS", 0.0)
    monkeypatch.setattr(modbus_helpers_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(modbus_client_mod, "prepare_unit", _fast_prepare_unit)
    monkeypatch.setattr(flow_helpers_mod, "prepare_unit", _fast_prepare_unit)


class _Clock:
    def __init__(self, initial: float = 1000.0) -> None:
        self.now = initial

    def __call__(self) -> float:
        return self.now


@dataclass(frozen=True, slots=True)
class _ControlHarness:
    """Loaded real HA config entry talking to an in-process RTU-over-TCP mock gateway."""

    hass: HomeAssistant
    gateway: RtuTcpMockGateway
    entry: MockConfigEntry
    coordinator: MeltemDataUpdateCoordinator
    clock: _Clock

    def entity_id(self, platform: Platform, room_key: str, key: str) -> str:
        entity_id = er.async_get(self.hass).async_get_entity_id(
            platform,
            DOMAIN,
            room_entity_unique_id(self.entry.entry_id, room_key, key),
        )
        assert entity_id is not None, f"Missing {platform} entity {room_key}/{key}"
        return entity_id

    def device_id(self, room_key: str) -> str:
        device = dr.async_get(self.hass).async_get_device_by_identifier(
            room_identifier(room_key), self.entry.entry_id
        )
        assert device is not None, f"Missing device for {room_key}"
        return device.id

    def state(self, platform: Platform, room_key: str, key: str) -> State:
        entity_id = self.entity_id(platform, room_key, key)
        state = self.hass.states.get(entity_id)
        assert state is not None, f"Missing state for {entity_id}"
        return state

    def clear_writes(self) -> None:
        self.gateway.model.clear_write_history()

    def writes(self, slave: int) -> list[tuple[int, int]]:
        return self.gateway.model.writes_for(slave)

    def confirmation(self, room_key: str, write_key: str) -> WriteConfirmation:
        confirmation = self.coordinator.write_confirmations.get(room_key, write_key)
        assert confirmation is not None, (
            f"Missing write confirmation {room_key}/{write_key}; "
            f"have {dict(self.coordinator.write_confirmations.for_room(room_key))}"
        )
        return confirmation

    def assert_healthy(self, room_key: str) -> None:
        assert not self.coordinator.write_confirmations.unhealthy(room_key)
        assert self.coordinator.data_health_stale(room_key) is False
        entity_id = self.entity_id(Platform.BINARY_SENSOR, room_key, "data_health")
        if (state := self.hass.states.get(entity_id)) is not None:
            assert state.state == STATE_OFF

    async def refresh_airflow(self, *room_keys: str) -> None:
        targets = room_keys or tuple(room.key for room in self.coordinator.rooms)
        for room_key in targets:
            room = self.coordinator.room_config(room_key)
            assert room is not None
            assert await refresh_room_after_write(self.coordinator, room)
        await self.hass.async_block_till_done()

    async def refresh_status(self, room_key: str) -> None:
        coordinator = self.entry.runtime_data.coordinator
        skip_startup(coordinator)
        for job in coordinator.poll_jobs:
            job.next_due = 0.0 if (job.room_key == room_key and job.key == "status") else 999_999.0
        allow_next_read(coordinator)
        await coordinator.async_refresh()
        await self.hass.async_block_till_done()

    async def set_intensive(self, room_key: str, *, active: bool) -> None:
        await self.hass.services.async_call(
            Platform.SWITCH,
            "turn_on" if active else "turn_off",
            {"entity_id": self.entity_id(Platform.SWITCH, room_key, "intensive")},
            blocking=True,
        )
        await self.hass.async_block_till_done()

    async def select_preset(self, room_key: str, option: str) -> None:
        await self.hass.services.async_call(
            Platform.SELECT,
            "select_option",
            {
                "entity_id": self.entity_id(Platform.SELECT, room_key, "preset_mode"),
                "option": option,
            },
            blocking=True,
        )
        await self.hass.async_block_till_done()

    async def select_operation_mode(self, room_key: str, option: str) -> None:
        await self.hass.services.async_call(
            Platform.SELECT,
            "select_option",
            {
                "entity_id": self.entity_id(Platform.SELECT, room_key, "operation_mode"),
                "option": option,
            },
            blocking=True,
        )
        await self.hass.async_block_till_done()

    async def set_airflow(self, room_key: str, supply: int, extract: int) -> None:
        await self.hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: supply, ATTR_EXTRACT_AIRFLOW: extract},
            target={ATTR_DEVICE_ID: self.device_id(room_key)},
            blocking=True,
        )
        await self.hass.async_block_till_done()


@asynccontextmanager
async def _loaded_mock_system(
    hass: HomeAssistant,
    units: Mapping[int, str],
    *,
    intensive_status_encoding: IntensiveStatusEncoding = "3/227",
    settle_seconds: float = 0.0,
) -> AsyncIterator[_ControlHarness]:
    clock = _Clock()
    gateway = RtuTcpMockGateway(units, settle_seconds=settle_seconds, clock=clock)
    gateway.model.intensive_status_encoding = intensive_status_encoding
    bound_port = await gateway.start("127.0.0.1", 0)
    connection = RtuTcpGatewayConnection("127.0.0.1", bound_port)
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
        minor_version=1,
        source="user",
        pref_disable_polling=True,
    )
    entry.add_to_hass(hass)
    try:
        assert await hass.config_entries.async_setup(entry.entry_id)
        await hass.async_block_till_done()
        assert entry.state is ConfigEntryState.LOADED
        coordinator = entry.runtime_data.coordinator
        harness = _ControlHarness(
            hass=hass,
            gateway=gateway,
            entry=entry,
            coordinator=coordinator,
            clock=clock,
        )
        # Ensure every configured unit has fresh flow/mode data before testing writes.
        for room in coordinator.rooms:
            if not coordinator.read_group_fresh(room.key, "flow_control"):
                await harness.refresh_airflow(room.key)
            harness.assert_healthy(room.key)
        harness.clear_writes()
        yield harness
    finally:
        if entry.state is ConfigEntryState.LOADED:
            await hass.config_entries.async_unload(entry.entry_id)
            await hass.async_block_till_done()
        await gateway.close()


def _assert_fans_and_measured_flow(
    harness: _ControlHarness,
    room_key: str,
    *,
    supply_pct: int,
    extract_pct: int,
) -> None:
    supply_fan = harness.state(Platform.FAN, room_key, "supply_level")
    extract_fan = harness.state(Platform.FAN, room_key, "extract_level")
    assert supply_fan.state == (STATE_ON if supply_pct > 0 else STATE_OFF)
    assert supply_fan.attributes["percentage"] == supply_pct
    assert extract_fan.state == (STATE_ON if extract_pct > 0 else STATE_OFF)
    assert extract_fan.attributes["percentage"] == extract_pct
    assert harness.state(Platform.SENSOR, room_key, "supply_air_flow").state == str(supply_pct)
    assert harness.state(Platform.SENSOR, room_key, "extract_air_flow").state == str(extract_pct)


@pytest.mark.parametrize("encoding", ["3/227", "0/0"])
async def test_intensive_on_off_then_low_preset(
    hass: HomeAssistant,
    socket_enabled: None,
    encoding: IntensiveStatusEncoding,
) -> None:
    """Verify intensive on -> off -> Low preset under both status encodings."""

    async with _loaded_mock_system(
        hass, {2: "ii_fc_voc"}, intensive_status_encoding=encoding
    ) as harness:
        # Turn intensive ventilation on.
        await harness.set_intensive("slave_2", active=True)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, MODE_MANUAL),
            (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE),
            (REGISTER_APPLY, 0),
        ]
        if encoding == "0/0":
            assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 6) == [
                0,
                0,
                0,
                MODE_MANUAL,
                PRESET_MODE_CODE_INTENSIVE,
                0,
            ]
        else:
            assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 6) == [
                MODE_MANUAL,
                PRESET_MODE_CODE_INTENSIVE,
                PRESET_MODE_CODE_INTENSIVE,
                0,
                0,
                0,
            ]
        intensive_conf = harness.confirmation("slave_2", "intensive")
        assert intensive_conf.status == "confirmed"
        assert intensive_conf.expected_value is True
        assert intensive_conf.actual_value is True
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON
        assert harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == "80"
        assert harness.state(Platform.SENSOR, "slave_2", "extract_air_flow").state == "80"

        # Turn intensive ventilation off; unit rewrites its known 40 m3/h base mode.
        harness.clear_writes()
        await harness.set_intensive("slave_2", active=False)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 80),
            (REGISTER_APPLY, 0),
        ]
        assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 6) == [
            MODE_MANUAL,
            80,
            80,
            0,
            0,
            0,
        ]
        intensive_conf = harness.confirmation("slave_2", "intensive")
        assert intensive_conf.status == "confirmed"
        assert intensive_conf.expected_value is False
        assert intensive_conf.actual_value is False
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=40, extract_pct=40)

        # Select the Low quick mode.
        harness.clear_writes()
        await harness.select_preset("slave_2", "low")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_APPLY, 0),
        ]
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "confirmed"
        assert preset_conf.expected_value == "low"
        assert preset_conf.actual_value == "low"
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=20, extract_pct=20)


async def test_intensive_on_to_low_preset_directly(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Selecting a quick mode during intensive clears 41123/41124 and confirms cleanly."""

    async with _loaded_mock_system(
        hass, {2: "ii_fc_voc"}, intensive_status_encoding="0/0"
    ) as harness:
        await harness.set_intensive("slave_2", active=True)
        assert harness.confirmation("slave_2", "intensive").status == "confirmed"
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON
        assert harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == "80"

        harness.clear_writes()
        await harness.select_preset("slave_2", "low")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_APPLY, 0),
        ]
        assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 6) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_LOW,
            PRESET_MODE_CODE_LOW,
            0,
            0,
            0,
        ]
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "confirmed"
        assert preset_conf.expected_value == "low"
        assert preset_conf.actual_value == "low"
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=20, extract_pct=20)


async def test_intensive_self_expiry_does_not_retrigger_on_next_write(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """After HW-1 self-expiry, the next manual or sensor write zeroes 41123/41124 once."""

    async with _loaded_mock_system(
        hass, {2: "ii_fc_voc"}, intensive_status_encoding="0/0"
    ) as harness:
        # Activate intensive, then let it expire on the unit while 41123/41124 stay 3/227.
        await harness.set_intensive("slave_2", active=True)
        assert harness.confirmation("slave_2", "intensive").status == "confirmed"
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON

        harness.gateway.model.expire_intensive(2)
        assert harness.gateway.model.peek(2, REGISTER_PRESET_MODE, 2) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_INTENSIVE,
        ]
        await harness.refresh_airflow("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.coordinator.room_runtime("slave_2").intensive_registers_set is True

        # First manual airflow write after self-expiry clears 41123/41124 before applying.
        harness.clear_writes()
        await harness.set_airflow("slave_2", 45, 45)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 90),
            (REGISTER_APPLY, 0),
        ]
        await harness.refresh_airflow("slave_2")
        flow_conf = harness.confirmation("slave_2", "airflow_levels")
        assert flow_conf.status == "confirmed"
        assert flow_conf.expected_value == (45, 45)
        assert flow_conf.actual_value == (45, 45)
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=45, extract_pct=45)

        # Follow-up manual write does not redundantly clear 41123/41124 again.
        harness.clear_writes()
        await harness.set_airflow("slave_2", 55, 55)
        assert harness.writes(2) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 110),
            (REGISTER_APPLY, 0),
        ]
        await harness.refresh_airflow("slave_2")
        flow_conf = harness.confirmation("slave_2", "airflow_levels")
        assert flow_conf.status == "confirmed"
        assert flow_conf.expected_value == (55, 55)
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=55, extract_pct=55)

        # Repeat self-expiry followed by a sensor-control operating mode write.
        await harness.set_intensive("slave_2", active=True)
        harness.gateway.model.expire_intensive(2)
        await harness.refresh_airflow("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF

        harness.clear_writes()
        await harness.select_operation_mode("slave_2", "humidity_control")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_HUMIDITY_CONTROL_VALUE),
            (REGISTER_APPLY, 0),
        ]
        mode_conf = harness.confirmation("slave_2", "operation_mode")
        assert mode_conf.status == "confirmed"
        assert mode_conf.expected_value == "humidity_control"
        assert mode_conf.actual_value == "humidity_control"
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert (
            harness.state(Platform.SELECT, "slave_2", "operation_mode").state == "humidity_control"
        )

        # A subsequent sensor mode change omits the redundant shadow-register clear.
        harness.clear_writes()
        await harness.select_operation_mode("slave_2", "co2_control")
        assert harness.writes(2) == [
            (REGISTER_MODE, MODE_SENSOR_CONTROL),
            (REGISTER_CURRENT_LEVEL, MODE_CO2_CONTROL_VALUE),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "operation_mode").status == "confirmed"
        assert harness.state(Platform.SELECT, "slave_2", "operation_mode").state == "co2_control"
        harness.assert_healthy("slave_2")


@pytest.mark.parametrize(
    ("preset", "raw_code", "expected_pct", "use_linked_fan_off"),
    [
        pytest.param("low", PRESET_MODE_CODE_LOW, 20, False, id="low"),
        pytest.param("medium", PRESET_MODE_CODE_MEDIUM, 30, False, id="medium"),
        pytest.param("high", PRESET_MODE_CODE_HIGH, 60, True, id="high-via-fan-turn-off"),
    ],
)
async def test_off_to_preset_mode(
    hass: HomeAssistant,
    socket_enabled: None,
    preset: str,
    raw_code: int,
    expected_pct: int,
    use_linked_fan_off: bool,
) -> None:
    """Powering off and then selecting a quick mode commits cleanly with zero warnings."""

    async with _loaded_mock_system(hass, {2: "ii_fc_voc"}) as harness:
        if use_linked_fan_off:
            await hass.services.async_call(
                Platform.SWITCH,
                "turn_on",
                {"entity_id": harness.entity_id(Platform.SWITCH, "slave_2", "link_airflow")},
                blocking=True,
            )
            await hass.services.async_call(
                Platform.FAN,
                "turn_off",
                {"entity_id": harness.entity_id(Platform.FAN, "slave_2", "supply_level")},
                blocking=True,
            )
            await hass.async_block_till_done()
        else:
            await harness.set_airflow("slave_2", 0, 0)

        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_OFF),
            (REGISTER_CURRENT_LEVEL, 0),
            (REGISTER_APPLY, 0),
        ]
        await harness.refresh_airflow("slave_2")
        off_conf = harness.confirmation("slave_2", "airflow_levels")
        assert off_conf.status == "confirmed"
        assert off_conf.expected_value == (0, 0)
        assert off_conf.actual_value == (0, 0)
        harness.assert_healthy("slave_2")
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=0, extract_pct=0)

        harness.clear_writes()
        await harness.select_preset("slave_2", preset)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, raw_code),
            (REGISTER_APPLY, 0),
        ]
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "confirmed"
        assert preset_conf.expected_value == preset
        assert preset_conf.actual_value == preset
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == preset
        _assert_fans_and_measured_flow(
            harness, "slave_2", supply_pct=expected_pct, extract_pct=expected_pct
        )


async def test_preset_to_custom_balanced_and_unbalanced_airflow(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Switching from quick modes to custom balanced and unbalanced targets confirms cleanly."""

    async with _loaded_mock_system(hass, {2: "ii_fc_voc"}) as harness:
        await harness.select_preset("slave_2", "low")
        assert harness.confirmation("slave_2", "preset_mode").status == "confirmed"
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"

        # Balanced custom airflow write from Low confirms via exact 41121 readback.
        harness.clear_writes()
        await harness.set_airflow("slave_2", 50, 50)
        assert harness.writes(2) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 100),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "airflow_levels").status == "pending"
        await harness.refresh_airflow("slave_2")
        balanced_conf = harness.confirmation("slave_2", "airflow_levels")
        assert balanced_conf.status == "confirmed"
        assert balanced_conf.expected_value == (50, 50)
        assert balanced_conf.actual_value == (50, 50)
        harness.assert_healthy("slave_2")
        assert (
            harness.state(Platform.SELECT, "slave_2", "preset_mode").state == PRESET_MODE_INACTIVE
        )
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=50, extract_pct=50)

        # Return to Medium preset, then switch to unbalanced 30/70 airflow.
        harness.clear_writes()
        await harness.select_preset("slave_2", "medium")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_MEDIUM),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "preset_mode").status == "confirmed"
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "medium"

        harness.clear_writes()
        await harness.set_airflow("slave_2", 30, 70)
        assert harness.writes(2) == [
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 60),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 140),
            (REGISTER_APPLY, 0),
        ]
        await harness.refresh_airflow("slave_2")
        unbalanced_conf = harness.confirmation("slave_2", "airflow_levels")
        assert unbalanced_conf.status == "confirmed"
        assert unbalanced_conf.expected_value == (30, 70)
        assert unbalanced_conf.actual_value == (30, 70)
        harness.assert_healthy("slave_2")
        assert (
            harness.state(Platform.SELECT, "slave_2", "preset_mode").state == PRESET_MODE_INACTIVE
        )
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=30, extract_pct=70)


async def test_cross_ventilation_start_and_stop_two_units(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Cross-ventilation drives opposite unbalanced writes across two units and restores cleanly."""

    async with _loaded_mock_system(hass, {2: "ii_fc_voc", 3: "ii_f"}) as harness:
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [harness.device_id("slave_2")],
                ATTR_EXTRACT_DEVICES: [harness.device_id("slave_3")],
                ATTR_AIRFLOW: 60,
            },
            blocking=True,
        )
        await hass.async_block_till_done()

        # First mode writes after startup clear 41123/41124 before setting Mode 4 targets.
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 120),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 0),
            (REGISTER_APPLY, 0),
        ]
        assert harness.writes(3) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 0),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 120),
            (REGISTER_APPLY, 0),
        ]

        await harness.refresh_airflow("slave_2", "slave_3")
        conf_2 = harness.confirmation("slave_2", "airflow_levels")
        conf_3 = harness.confirmation("slave_3", "airflow_levels")
        assert conf_2.status == "confirmed"
        assert conf_2.expected_value == (60, 0)
        assert conf_2.actual_value == (60, 0)
        assert conf_3.status == "confirmed"
        assert conf_3.expected_value == (0, 60)
        assert conf_3.actual_value == (0, 60)
        harness.assert_healthy("slave_2")
        harness.assert_healthy("slave_3")
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=60, extract_pct=0)
        _assert_fans_and_measured_flow(harness, "slave_3", supply_pct=0, extract_pct=60)

        # Stop cross-ventilation by returning unit 2 to Medium and unit 3 to balanced 40 m3/h.
        harness.clear_writes()
        await harness.select_preset("slave_2", "medium")
        await harness.set_airflow("slave_3", 40, 40)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_MEDIUM),
            (REGISTER_APPLY, 0),
        ]
        assert harness.writes(3) == [
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, 80),
            (REGISTER_APPLY, 0),
        ]

        await harness.refresh_airflow("slave_3")
        assert harness.confirmation("slave_2", "preset_mode").status == "confirmed"
        assert harness.confirmation("slave_3", "airflow_levels").status == "confirmed"
        harness.assert_healthy("slave_2")
        harness.assert_healthy("slave_3")
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "medium"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=30, extract_pct=30)
        _assert_fans_and_measured_flow(harness, "slave_3", supply_pct=40, extract_pct=40)


async def test_mode_change_supersedes_unconfirmed_write_during_settle_delay(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """A newer mode command supersedes an unconfirmed settling write without stale warnings."""

    async with _loaded_mock_system(hass, {2: "ii_fc_voc"}, settle_seconds=5.0) as harness:
        # First command is accepted on the wire, but the unit has not settled yet.
        await harness.set_airflow("slave_2", 30, 70)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 60),
            (REGISTER_EXTRACT_AIR_TARGET_LEVEL, 140),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "airflow_levels").status == "pending"

        # Polling immediately inside the RF settle grace window sees (MANUAL, 41121=60) -> stays pending.
        await harness.refresh_airflow("slave_2")
        assert harness.confirmation("slave_2", "airflow_levels").status == "pending"

        # Once the grace window has elapsed while the unit still has not settled, readback reports mismatch.
        airflow_conf = harness.confirmation("slave_2", "airflow_levels")
        harness.coordinator.write_confirmations.by_room["slave_2"]["airflow_levels"] = replace(
            airflow_conf,
            started_monotonic=(airflow_conf.started_monotonic or 0.0) - 5.0,
        )
        await harness.refresh_airflow("slave_2")
        assert harness.confirmation("slave_2", "airflow_levels").status == "mismatch"
        assert harness.coordinator.write_confirmations.unhealthy("slave_2") is True
        assert harness.coordinator.data_health_stale("slave_2") is True

        # Issuing a quick mode before settle supersedes the earlier airflow write.
        harness.clear_writes()
        await harness.select_preset("slave_2", "low")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "airflow_levels").status == "superseded"
        # Immediate readback runs inside the RF settle grace window, so preset_mode stays pending.
        assert harness.confirmation("slave_2", "preset_mode").status == "pending"

        # Advance the mock clock past settle_seconds; the next poll confirms Low cleanly.
        harness.clock.now += 5.0
        await harness.refresh_airflow("slave_2")
        assert harness.confirmation("slave_2", "airflow_levels").status == "superseded"
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "confirmed"
        assert preset_conf.expected_value == "low"
        assert preset_conf.actual_value == "low"
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=20, extract_pct=20)


async def test_staged_registers_after_interrupted_unbalanced_write(
    hass: HomeAssistant,
    socket_enabled: None,
    caplog: pytest.LogCaptureFixture,
) -> None:
    """Interrupted unbalanced writes leave staged registers warned on intensive commit (HW-8)."""

    async with _loaded_mock_system(hass, {2: "ii_fc_voc"}) as harness:
        # Establish a known base preset with 41123/41124 cleared.
        await harness.select_preset("slave_2", "medium")
        harness.assert_healthy("slave_2")
        harness.clear_writes()

        # Refuse 41122 so 41120=4 and 41121=60 are staged without 41132=0.
        harness.gateway.model.refuse(
            2, (REGISTER_EXTRACT_AIR_TARGET_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL)
        )
        with pytest.raises(HomeAssistantError):
            await harness.set_airflow("slave_2", 30, 70)

        assert harness.writes(2) == [
            (REGISTER_MODE, MODE_UNBALANCED),
            (REGISTER_CURRENT_LEVEL, 60),
        ]
        assert harness.gateway.model.peek(2, REGISTER_MODE, 2) == [MODE_UNBALANCED, 60]
        assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 3) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_MEDIUM,
            PRESET_MODE_CODE_MEDIUM,
        ]
        assert harness.confirmation("slave_2", "airflow_levels").status == "failed"

        # Allow 41122 again and start intensive; client warns that staged registers are applied.
        harness.gateway.model.refuse(
            2, (REGISTER_EXTRACT_AIR_TARGET_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL), refused=False
        )
        harness.clear_writes()
        with caplog.at_level(
            logging.WARNING, logger="custom_components.meltem_ventilation.modbus_client"
        ):
            await harness.set_intensive("slave_2", active=True)

        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, MODE_MANUAL),
            (REGISTER_PRESET_VALUE, PRESET_MODE_CODE_INTENSIVE),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "intensive").status == "confirmed"
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON
        assert any(
            "left staged by an interrupted command" in record.message
            and "current_level, mode" in record.message
            for record in caplog.records
        )

        # A subsequent full preset write cleanly overwrites the staged base registers and confirms.
        caplog.clear()
        harness.clear_writes()
        await harness.select_preset("slave_2", "low")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_APPLY, 0),
        ]
        assert harness.gateway.model.peek(2, REGISTER_MODE, 2) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_LOW,
        ]
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "confirmed"
        assert preset_conf.expected_value == "low"
        assert preset_conf.actual_value == "low"
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=20, extract_pct=20)
        assert not any(
            "left staged by an interrupted command" in record.message for record in caplog.records
        )


async def test_external_override_blocks_intensive_off_and_defers_base_confirmation(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Non-intensive external override keeps intensive off, rejects cancel, and defers Low (HW-13)."""

    async with _loaded_mock_system(
        hass, {2: "ii_fc_voc"}, intensive_status_encoding="0/0"
    ) as harness:
        harness.gateway.model.set_external_override(
            2, True, override_mode=12, override_sub_mode=60, airflow=80
        )
        await harness.refresh_airflow("slave_2")
        assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 6) == [0, 0, 0, 12, 60, 0]
        assert harness.coordinator.safe_data["slave_2"].external_override_active is True
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == "80"
        assert harness.state(Platform.SENSOR, "slave_2", "extract_air_flow").state == "80"

        # Turning intensive off during an external override raises without sending writes.
        harness.clear_writes()
        with pytest.raises(HomeAssistantError):
            await harness.set_intensive("slave_2", active=False)
        assert harness.writes(2) == []
        harness.assert_healthy("slave_2")

        # Selecting Low writes the base registers underneath and stays unverifiable until release.
        harness.clear_writes()
        await harness.select_preset("slave_2", "low")
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_APPLY, 0),
        ]
        assert harness.gateway.model.peek(2, REGISTER_MODE, 2) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_LOW,
        ]
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "unverifiable"
        assert preset_conf.expected_value == "low"
        assert preset_conf.actual_value is None
        harness.assert_healthy("slave_2")

        # Once the external override ends, the next poll observes Low and confirms cleanly.
        harness.gateway.model.set_external_override(2, False)
        await harness.refresh_airflow("slave_2")
        assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 6) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_LOW,
            PRESET_MODE_CODE_LOW,
            0,
            0,
            0,
        ]
        preset_conf = harness.confirmation("slave_2", "preset_mode")
        assert preset_conf.status == "confirmed"
        assert preset_conf.expected_value == "low"
        assert preset_conf.actual_value == "low"
        harness.assert_healthy("slave_2")
        assert harness.coordinator.safe_data["slave_2"].external_override_active is False
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=20, extract_pct=20)


async def test_app_started_intensive_exits_cleanly_by_rewriting_base_preset(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Stopping an app-started intensive override rewrites the preserved base mode."""

    async with _loaded_mock_system(
        hass, {2: "ii_plain"}, intensive_status_encoding="0/0"
    ) as harness:
        harness.gateway.model.app_change(2, "medium")
        await harness.refresh_airflow("slave_2")
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "medium"

        # App BOOST zeroes 41120..41121 and sets 41123..41124 = [3, 227].
        harness.gateway.model.app_change(2, "intensive")
        await harness.refresh_airflow("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "medium"

        harness.clear_writes()
        await harness.set_intensive("slave_2", active=False)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_MEDIUM),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "intensive").status == "confirmed"
        harness.assert_healthy("slave_2")
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "medium"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=30, extract_pct=30)


async def test_stopping_intensive_overwrites_staged_registers_from_interrupted_write(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """Cancelling intensive rewrites the known base mode instead of applying staged registers."""

    async with _loaded_mock_system(
        hass, {2: "ii_fc_voc"}, intensive_status_encoding="0/0"
    ) as harness:
        await harness.select_preset("slave_2", "low")
        harness.assert_healthy("slave_2")

        # Interrupt an unbalanced write so 41120=4, 41121=60 remain staged on the gateway.
        harness.gateway.model.refuse(
            2, (REGISTER_EXTRACT_AIR_TARGET_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL)
        )
        with pytest.raises(HomeAssistantError):
            await harness.set_airflow("slave_2", 30, 70)
        harness.gateway.model.refuse(
            2, (REGISTER_EXTRACT_AIR_TARGET_LEVEL, REGISTER_EXTRACT_AIR_TARGET_LEVEL), refused=False
        )

        # Start intensive, then stop it; Low is rewritten over the staged unbalanced registers.
        await harness.set_intensive("slave_2", active=True)
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON

        harness.clear_writes()
        await harness.set_intensive("slave_2", active=False)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_LOW),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "airflow_levels").status == "failed"
        assert harness.confirmation("slave_2", "intensive").status == "confirmed"
        assert harness.gateway.model.peek(2, REGISTER_MODE, 2) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_LOW,
        ]
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_OFF
        assert harness.state(Platform.SELECT, "slave_2", "preset_mode").state == "low"
        _assert_fans_and_measured_flow(harness, "slave_2", supply_pct=20, extract_pct=20)


async def test_app_programs_and_time_program_state_end_to_end(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """App programs and 41106 scheduler state decode end-to-end and survive intensive exit."""

    async with _loaded_mock_system(
        hass, {2: "ii_plain"}, intensive_status_encoding="0/0"
    ) as harness:
        assert harness.state(Platform.SWITCH, "slave_2", "time_program").state == STATE_OFF

        harness.gateway.model.set_scheduler_state(2, 1)
        harness.gateway.model.app_change(2, "interval")
        await harness.refresh_airflow("slave_2")
        assert harness.coordinator.safe_data["slave_2"].operation_mode == "interval"
        assert harness.state(Platform.SWITCH, "slave_2", "time_program").state == STATE_ON

        # Intensive on then off while in Interval program restores 3/231 cleanly.
        await harness.set_intensive("slave_2", active=True)
        assert harness.state(Platform.SWITCH, "slave_2", "intensive").state == STATE_ON
        harness.clear_writes()
        await harness.set_intensive("slave_2", active=False)
        assert harness.writes(2) == [
            (REGISTER_PRESET_MODE, 0),
            (REGISTER_PRESET_VALUE, 0),
            (REGISTER_MODE, MODE_MANUAL),
            (REGISTER_CURRENT_LEVEL, PRESET_MODE_CODE_INTERVAL),
            (REGISTER_SCHEDULER_COMMAND, 0),
            (REGISTER_APPLY, 0),
        ]
        assert harness.confirmation("slave_2", "intensive").status == "confirmed"
        assert harness.coordinator.safe_data["slave_2"].operation_mode == "interval"
        harness.assert_healthy("slave_2")

        # Verify Temperature and Night Ventilation decode and inactive scheduler state (3).
        harness.gateway.model.set_scheduler_state(2, 3)
        harness.gateway.model.app_change(2, "temperature_program")
        await harness.refresh_airflow("slave_2")
        assert harness.coordinator.safe_data["slave_2"].operation_mode == "temperature_program"
        assert harness.state(Platform.SWITCH, "slave_2", "time_program").state == STATE_OFF

        harness.gateway.model.app_change(2, "night_ventilation")
        await harness.refresh_airflow("slave_2")
        assert harness.coordinator.safe_data["slave_2"].operation_mode == "night_ventilation"
        assert harness.gateway.model.peek(2, REGISTER_MODE_STATUS, 2) == [
            MODE_MANUAL,
            PRESET_MODE_CODE_NIGHT,
        ]
        assert MODE_TEMPERATURE_PROGRAM_VALUE == 224


async def test_rf_comm_loss_and_early_stale_warning_end_to_end(
    hass: HomeAssistant, socket_enabled: None
) -> None:
    """RF 40100 > 10 min flags Data health early; 40101 = 1 marks the room offline and recovers."""

    async with _loaded_mock_system(hass, {2: "ii_plain"}) as harness:
        # Enable opt-in Data health so this E2E test verifies both entity state and alerts.
        registry = er.async_get(hass)
        data_health_eid = harness.entity_id(Platform.BINARY_SENSOR, "slave_2", "data_health")
        registry.async_update_entity(data_health_eid, disabled_by=None)
        assert await hass.config_entries.async_reload(harness.entry.entry_id)
        await hass.async_block_till_done()
        # Step 1: Healthy default install (rf_comm_status & rf_last_seen_age_seconds disabled).
        await harness.refresh_status("slave_2")
        assert (
            harness.entry.runtime_data.coordinator.safe_data["slave_2"].rf_last_seen_age_seconds
            == 0
        )
        assert harness.entry.runtime_data.coordinator.safe_data["slave_2"].rf_comm_status is False
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "connectivity").state == STATE_ON
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "data_health").state == STATE_OFF
        assert harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == "40"

        # Step 2: 40100 crosses 10 min while 40101 is still 0 -> Data health warning, still online.
        harness.gateway.model.set_rf_status(2, last_seen_age=630, comm_lost=False)
        await harness.refresh_status("slave_2")
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "connectivity").state == STATE_ON
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "data_health").state == STATE_ON
        assert harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == "40"
        active_coordinator = harness.entry.runtime_data.coordinator
        room = active_coordinator.room_config("slave_2")
        assert room is not None
        assert [a["code"] for a in unit_alerts(hass, active_coordinator, room, "en")] == [
            "unit_data_health"
        ]

        # Step 3: 40101 flips to 1 at 30 min -> room goes unavailable, unit_offline alert fires.
        harness.gateway.model.set_rf_status(2, last_seen_age=1809, comm_lost=True)
        await harness.refresh_status("slave_2")
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "connectivity").state == STATE_OFF
        assert (
            harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == STATE_UNAVAILABLE
        )
        assert harness.state(Platform.FAN, "slave_2", "supply_level").state == STATE_UNAVAILABLE
        assert [a["code"] for a in unit_alerts(hass, active_coordinator, room, "en")] == [
            "unit_offline"
        ]

        # Enable rf_comm_status and rf_last_seen_age_seconds and reload: both stay available
        # during the active RF outage instead of disappearing as unavailable.
        rf_comm_eid = harness.entity_id(Platform.BINARY_SENSOR, "slave_2", "rf_comm_status")
        rf_age_eid = harness.entity_id(Platform.SENSOR, "slave_2", "rf_last_seen_age_seconds")
        registry.async_update_entity(rf_comm_eid, disabled_by=None)
        registry.async_update_entity(rf_age_eid, disabled_by=None)
        assert await hass.config_entries.async_reload(harness.entry.entry_id)
        await hass.async_block_till_done()
        reloaded = harness.entry.runtime_data.coordinator
        await harness.refresh_status("slave_2")
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "connectivity").state == STATE_OFF
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "rf_comm_status").state == STATE_ON
        assert harness.state(Platform.SENSOR, "slave_2", "rf_last_seen_age_seconds").state == (
            "1809"
        )
        health = build_system_health_response(hass)
        assert health["units"][0]["available"] is False
        assert health["units"][0]["rf_comm_status"] is True
        assert health["units"][0]["rf_last_seen_age_seconds"] == 1809

        # Step 4: Unit powers back on -> 40100 resets, 40101 clears -> full recovery.
        harness.gateway.model.set_rf_status(2, last_seen_age=5, comm_lost=False)
        await harness.refresh_status("slave_2")
        reloaded_room = reloaded.room_config("slave_2")
        assert reloaded_room is not None
        assert await refresh_room_after_write(reloaded, reloaded_room)
        await hass.async_block_till_done()
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "connectivity").state == STATE_ON
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "data_health").state == STATE_OFF
        assert harness.state(Platform.BINARY_SENSOR, "slave_2", "rf_comm_status").state == STATE_OFF
        assert harness.state(Platform.SENSOR, "slave_2", "rf_last_seen_age_seconds").state == "5"
        assert harness.state(Platform.SENSOR, "slave_2", "supply_air_flow").state == "40"
        assert harness.state(Platform.FAN, "slave_2", "supply_level").state == STATE_ON
        assert unit_alerts(hass, reloaded, reloaded_room, "en") == []
