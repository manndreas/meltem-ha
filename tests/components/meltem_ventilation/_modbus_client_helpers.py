"""Shared constants and register-seeding helpers for MeltemModbusClient tests."""

from __future__ import annotations

import struct
from collections.abc import Mapping
from dataclasses import replace

from modbus_connection import (
    IllegalDataAddressError,
)
from modbus_connection.mock import MockModbusUnit

from custom_components.meltem_ventilation.const import (
    MODE_MANUAL,
    MODE_OFF,
    MODE_SENSOR_CONTROL,
    MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE,
    PRESET_MODE_CODE_INTENSIVE,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
)
from custom_components.meltem_ventilation.modbus_client import (
    MeltemModbusClient,
)
from custom_components.meltem_ventilation.models import (
    EMPTY_ROOM_STATE,
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from .common import read_events

_PLAIN = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_S_PLAIN = replace(_PLAIN, profile="s_plain")
_F = replace(_PLAIN, profile="ii_f")
_FC = replace(_PLAIN, profile="ii_fc")
_FC_VOC = replace(_PLAIN, profile="ii_fc_voc")
_S_FC = replace(_S_PLAIN, profile="s_fc")
_S_F = replace(_S_PLAIN, profile="s_f")
_FLOW = RefreshPlan.only(refresh_airflow=True)
_TEMPERATURES = RefreshPlan.only(refresh_temperatures=True, refresh_environment=True)
_CONTROL_SETTINGS = RefreshPlan.only(refresh_control_settings=True)
_REJECTED = IllegalDataAddressError()


def _reads(unit: MockModbusUnit) -> list[tuple[int, int]]:
    return read_events(unit, register_type="holding")


def _float_words(value: float) -> list[int]:
    high, low = struct.unpack(">HH", struct.pack(">f", value))
    return [low, high]


def _seed(
    unit: MockModbusUnit,
    *,
    flow: tuple[int, int] = (30, 30),
    mode: list[int] | None = None,
) -> None:
    """Seed airflow and, optionally, write registers plus current-mode status."""

    unit.holding[REGISTER_EXTRACT_AIR_FLOW] = list(flow)
    if mode is None:
        unit.holding[REGISTER_MODE_STATUS] = [MODE_OFF, 0, 0, 0, 0, 0, 0]
        return

    unit.holding[REGISTER_MODE] = list(mode)
    status_mode, status_current, status_extract = mode[:3]
    override_mode, override_current, override_extract = 0, 0, 0
    if status_mode == MODE_SENSOR_CONTROL:
        write_to_status_mode = {
            write_value: status_mode_value
            for status_mode_value, write_value in MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE.items()
        }
        status_current = write_to_status_mode.get(status_current, status_current)
    if len(mode) > 4 and mode[3] == MODE_MANUAL and mode[4] == PRESET_MODE_CODE_INTENSIVE:
        # Observed on hardware units while an intensive override is running.
        status_mode, status_current, status_extract = 0, 0, 0
        override_mode, override_current, override_extract = (
            MODE_MANUAL,
            PRESET_MODE_CODE_INTENSIVE,
            0,
        )
    unit.holding[REGISTER_MODE_STATUS] = [
        status_mode,
        status_current,
        status_extract,
        override_mode,
        override_current,
        override_extract,
        0,
    ]


def _seed_environment(
    unit: MockModbusUnit,
    *,
    temps: tuple[float, float, float] = (20.0, 5.5, 19.0),
    supply_temp: float = 20.0,
    extract_aq: tuple[int, ...] = (50, 780),
    supply_aq: tuple[int, ...] = (40,),
) -> None:
    """Seed temperature and air-quality holding registers for one room."""

    extract_temp, outdoor_temp, exhaust_temp = temps
    unit.holding.update(
        {
            REGISTER_EXTRACT_AIR_TEMPERATURE: (
                _float_words(extract_temp) + _float_words(outdoor_temp) + _float_words(exhaust_temp)
            ),
            REGISTER_SUPPLY_AIR_TEMPERATURE: _float_words(supply_temp),
            REGISTER_HUMIDITY_EXTRACT_AIR: list(extract_aq),
            REGISTER_HUMIDITY_SUPPLY_AIR: list(supply_aq),
        }
    )


def _reject_mode_status_read(unit: MockModbusUnit) -> None:
    """Make the read-only current-state map unavailable."""

    unit.fail_read(REGISTER_MODE_STATUS, _REJECTED)


async def _read_flow(
    client: MeltemModbusClient,
    previous: RoomState = EMPTY_ROOM_STATE,
    room: RoomConfig = _PLAIN,
) -> RoomState:
    return await client.read_room_state(room, previous, _FLOW)


def _values(state: RoomState, expected: Mapping[str, object]) -> dict[str, object]:
    """Return the state's values for the fields named in ``expected``."""
    return {name: getattr(state, name) for name in expected}
