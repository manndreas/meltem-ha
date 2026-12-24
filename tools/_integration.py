"""Shared integration-client bootstrap and helpers for standalone gateway CLI tools."""

from __future__ import annotations

import argparse
import importlib
import sys
from collections.abc import Mapping
from pathlib import Path
from typing import TYPE_CHECKING

from modbus_connection import ModbusSerialParams, ModbusTcpParams
from modbus_connection.tmodbus import ModbusConnection

from tools._link import (
    GATEWAY_DEVICE_ID,
    GuardedModbusConnection,
    LinkOpenError,
    link_params,
)

REPO_ROOT = Path(__file__).resolve().parent.parent
PACKAGE = "custom_components.meltem_ventilation"


def _install_package_stub() -> None:
    """Register a package shell, so protocol modules load without ``__init__.py``."""

    custom_components_module = sys.modules.setdefault(
        "custom_components",
        type(sys)("custom_components"),
    )
    package_module = sys.modules.setdefault(PACKAGE, type(sys)(PACKAGE))
    package_module.__path__ = [str(REPO_ROOT / "custom_components" / "meltem_ventilation")]
    setattr(custom_components_module, "meltem_ventilation", package_module)


_install_package_stub()

const = importlib.import_module(f"{PACKAGE}.const")
models = importlib.import_module(f"{PACKAGE}.models")
modbus_helpers = importlib.import_module(f"{PACKAGE}.modbus_helpers")
modbus_client = importlib.import_module(f"{PACKAGE}.modbus_client")

MODEL_PROFILES: tuple[str, ...] = const.MODEL_PROFILES
# Defaults follow the integration, so a run measures what Home Assistant does.
DEFAULT_GAP_SECONDS: float = const.REQUEST_GAP_SECONDS
DEFAULT_MAX_REQUESTS_PER_SECOND: float = const.DEFAULT_MAX_REQUESTS_PER_SECOND

if TYPE_CHECKING:
    from custom_components.meltem_ventilation.modbus_client import (
        MeltemModbusClient as MeltemModbusClient,
    )
    from custom_components.meltem_ventilation.modbus_helpers import (
        MeltemConnectionError as MeltemConnectionError,
    )
    from custom_components.meltem_ventilation.modbus_helpers import (
        detect_slave_details as detect_slave_details,
    )
    from custom_components.meltem_ventilation.modbus_helpers import (
        discover_gateway_nodes as discover_gateway_nodes,
    )
    from custom_components.meltem_ventilation.modbus_helpers import (
        new_transport_policy as new_transport_policy,
    )
    from custom_components.meltem_ventilation.modbus_helpers import prepare_unit as prepare_unit
    from custom_components.meltem_ventilation.models import ReadJobOutcome as ReadJobOutcome
    from custom_components.meltem_ventilation.models import RefreshPlan as RefreshPlan
    from custom_components.meltem_ventilation.models import RoomConfig as RoomConfig
    from custom_components.meltem_ventilation.models import RoomState as RoomState
else:
    ReadJobOutcome = models.ReadJobOutcome
    RefreshPlan = models.RefreshPlan
    RoomConfig = models.RoomConfig
    RoomState = models.RoomState
    MeltemModbusClient = modbus_client.MeltemModbusClient
    MeltemConnectionError = modbus_helpers.MeltemConnectionError
    detect_slave_details = modbus_helpers.detect_slave_details
    discover_gateway_nodes = modbus_helpers.discover_gateway_nodes
    new_transport_policy = modbus_helpers.new_transport_policy
    prepare_unit = modbus_helpers.prepare_unit

AIRFLOW_PLAN = RefreshPlan.only(refresh_airflow=True)
SCHEDULER_PLANS: dict[str, RefreshPlan] = {
    "airflow": AIRFLOW_PLAN,
    "temperatures": RefreshPlan.only(refresh_temperatures=True, refresh_environment=True),
    "status": RefreshPlan.only(refresh_status=True, refresh_filter_change_due=True),
    "slow": RefreshPlan.only(
        refresh_filter_days=True, refresh_operating_hours=True, refresh_control_settings=True
    ),
}
PROFILE_BY_DETECTED_SUFFIX = {
    "plain": "ii_plain",
    "f": "ii_f",
    "fc": "ii_fc",
    "fc_voc": "ii_fc_voc",
}


def resolve_link_params(port: str) -> tuple[ModbusSerialParams | ModbusTcpParams, float]:
    """Resolve link params and timeout, converting endpoint errors to ``LinkOpenError``."""

    try:
        return link_params(port)
    except ValueError as err:
        raise LinkOpenError(f"invalid gateway connection {port!r}: {err}") from err


def open_connection(port: str) -> ModbusConnection:
    """Create the gateway link the way Home Assistant's modbus integration does.

    The link opens with the first request; ``prepare_unit`` asks for the
    timeout and spacing per unit before that.
    """

    params, _ = resolve_link_params(port)
    return GuardedModbusConnection(params)


async def discover_rooms(
    connection: ModbusConnection,
    port: str,
    profiles: Mapping[int, str] | None = None,
    *,
    gap: float = DEFAULT_GAP_SECONDS,
) -> list[RoomConfig]:
    """Discover configured rooms and probe their supported keys.

    The series cannot be probed, so a unit counts as M-WRG-II unless
    ``profiles`` names its profile by slave address. Raises ``LinkOpenError``
    when the serial link cannot be opened.
    """

    profiles = profiles or {}
    _, timeout = resolve_link_params(port)
    policy = new_transport_policy(timeout=timeout)
    rooms: list[RoomConfig] = []
    try:
        gateway = prepare_unit(
            connection.for_unit(GATEWAY_DEVICE_ID),
            GATEWAY_DEVICE_ID,
            policy,
            message_spacing=gap,
            timeout=timeout,
        )
        slaves = await discover_gateway_nodes(
            gateway,
            port,
            start=const.DEFAULT_SCAN_SLAVE_START,
            end=const.DEFAULT_SCAN_SLAVE_END,
        )
        for index, slave in enumerate(slaves, start=1):
            probe_result = await detect_slave_details(
                prepare_unit(
                    connection.for_unit(slave),
                    slave,
                    policy,
                    message_spacing=gap,
                    timeout=timeout,
                )
            )
            profile = profiles.get(slave) or PROFILE_BY_DETECTED_SUFFIX.get(
                probe_result.profile, "ii_plain"
            )
            rooms.append(
                RoomConfig(
                    key=f"unit_{index}",
                    name=f"Unit {index}",
                    slave=slave,
                    profile=profile,
                    preview=probe_result.preview,
                    supported_entity_keys=frozenset(
                        modbus_helpers.supported_entity_keys_for_profile(profile)
                    ),
                    product_id=probe_result.product_id,
                    app_setup_code=probe_result.app_setup_code,
                )
            )
    except MeltemConnectionError as err:
        raise LinkOpenError(f"could not open serial connection on {port}: {err}") from err
    return rooms


def print_rooms(rooms: list[RoomConfig]) -> None:
    """Print the discovered rooms with the position that --room-index uses."""

    print("rooms:")
    for index, room in enumerate(rooms, start=1):
        print(f"  {index}: slave {room.slave} {room.profile} ({room.preview})")


def parse_profile(value: str) -> tuple[int, str]:
    """Parse one SLAVE=PROFILE override."""

    slave, separator, profile = value.partition("=")
    if not separator or not slave.isdigit() or profile not in MODEL_PROFILES:
        raise argparse.ArgumentTypeError(
            f"use SLAVE=PROFILE with one of: {', '.join(MODEL_PROFILES)}"
        )
    return int(slave), profile


def format_plan_failures(plan: RefreshPlan, outcome: ReadJobOutcome) -> list[str]:
    """Format only the failed read groups belonging to ``plan``."""

    return [
        f"{group}: {outcome.errors[group]}"
        for group in plan.read_groups()
        if group in outcome.errors
    ]
