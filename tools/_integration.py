"""Shared integration-client bootstrap and helpers for standalone gateway CLI tools."""

from __future__ import annotations

import argparse
import importlib
import math
import sys
from collections.abc import Mapping, Sequence
from pathlib import Path
from types import MappingProxyType, ModuleType
from typing import TYPE_CHECKING, Final

from modbus_connection import ModbusSerialParams, ModbusTcpParams
from modbus_connection.tmodbus import ModbusConnection

from tools._link import (
    GATEWAY_DEVICE_ID,
    GuardedModbusConnection,
    LinkOpenError,
    link_params,
)

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
PACKAGE: Final = "custom_components.meltem_ventilation"
# Valid Modbus unit addresses for rooms: 0 is broadcast, 1 is the gateway.
_MIN_ROOM_SLAVE: Final = 2
_MAX_ROOM_SLAVE: Final = 247


def _install_package_stub() -> None:
    """Register a package shell, so protocol modules load without ``__init__.py``."""

    if PACKAGE in sys.modules:
        return
    custom_components_module = sys.modules.get("custom_components")
    if custom_components_module is None:
        if "custom_components" in sys.modules:
            return
        custom_components_module = ModuleType("custom_components")
        custom_components_module.__path__ = [str(REPO_ROOT / "custom_components")]
        custom_components_module.__package__ = "custom_components"
        sys.modules["custom_components"] = custom_components_module
    package_module = ModuleType(PACKAGE)
    package_module.__path__ = [str(REPO_ROOT / "custom_components" / "meltem_ventilation")]
    package_module.__package__ = PACKAGE
    sys.modules[PACKAGE] = package_module
    setattr(custom_components_module, "meltem_ventilation", package_module)


_install_package_stub()

if TYPE_CHECKING:
    from custom_components.meltem_ventilation import const as const
    from custom_components.meltem_ventilation import modbus_client as modbus_client
    from custom_components.meltem_ventilation import modbus_helpers as modbus_helpers
    from custom_components.meltem_ventilation import models as models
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
    const = importlib.import_module(f"{PACKAGE}.const")
    models = importlib.import_module(f"{PACKAGE}.models")
    modbus_helpers = importlib.import_module(f"{PACKAGE}.modbus_helpers")
    modbus_client = importlib.import_module(f"{PACKAGE}.modbus_client")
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

MODEL_PROFILES: Final[tuple[str, ...]] = const.MODEL_PROFILES
# Defaults follow the integration, so a run measures what Home Assistant does.
DEFAULT_GAP_SECONDS: Final[float] = const.REQUEST_GAP_SECONDS
DEFAULT_MAX_REQUESTS_PER_SECOND: Final[float] = const.DEFAULT_MAX_REQUESTS_PER_SECOND

AIRFLOW_PLAN: Final = RefreshPlan.only(refresh_airflow=True)
SCHEDULER_PLANS: Final[Mapping[str, RefreshPlan]] = MappingProxyType(
    {
        "airflow": AIRFLOW_PLAN,
        "temperatures": RefreshPlan.only(refresh_temperatures=True, refresh_environment=True),
        "status": RefreshPlan.only(refresh_status=True),
        "slow": RefreshPlan.only(
            refresh_filter=True, refresh_operating_hours=True, refresh_control_settings=True
        ),
    }
)
PROFILE_BY_DETECTED_SUFFIX: Final[Mapping[str, str]] = MappingProxyType(
    {
        "plain": "ii_plain",
        "f": "ii_f",
        "fc": "ii_fc",
        "fc_voc": "ii_fc_voc",
    }
)


def _validate_profile_overrides(profiles: Mapping[int, str]) -> None:
    """Validate programmatic ``{slave: profile}`` overrides before touching the gateway."""

    for slave, profile in profiles.items():
        if isinstance(slave, bool) or not _MIN_ROOM_SLAVE <= slave <= _MAX_ROOM_SLAVE:
            raise ValueError(
                f"slave address must be between {_MIN_ROOM_SLAVE} and {_MAX_ROOM_SLAVE}, "
                f"got {slave!r}"
            )
        if profile not in MODEL_PROFILES:
            raise ValueError(
                f"unknown profile {profile!r} for slave {slave}; "
                f"expected one of: {', '.join(MODEL_PROFILES)}"
            )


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
    when the gateway endpoint is invalid, cannot be opened, or drops while
    probing discovered units.
    """

    if not math.isfinite(gap) or gap < 0:
        raise ValueError(f"gap must be a finite number >= 0, got {gap!r}")
    profile_overrides = profiles or {}
    _validate_profile_overrides(profile_overrides)
    _, timeout = resolve_link_params(port)
    policy = new_transport_policy(timeout=timeout)
    gateway = prepare_unit(
        connection.for_unit(GATEWAY_DEVICE_ID),
        GATEWAY_DEVICE_ID,
        policy,
        message_spacing=gap,
        timeout=timeout,
    )
    try:
        slaves = await discover_gateway_nodes(
            gateway,
            port,
            start=const.DEFAULT_SCAN_SLAVE_START,
            end=const.DEFAULT_SCAN_SLAVE_END,
        )
    except MeltemConnectionError as err:
        raise LinkOpenError(f"could not open gateway connection on {port}: {err}") from err

    rooms: list[RoomConfig] = []
    for index, slave in enumerate(slaves, start=1):
        try:
            probe_result = await detect_slave_details(
                prepare_unit(
                    connection.for_unit(slave),
                    slave,
                    policy,
                    message_spacing=gap,
                    timeout=timeout,
                )
            )
        except MeltemConnectionError as err:
            raise LinkOpenError(
                f"lost gateway connection on {port} while probing slave {slave}: {err}"
            ) from err
        profile = profile_overrides.get(slave) or PROFILE_BY_DETECTED_SUFFIX.get(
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
    return rooms


def print_rooms(rooms: Sequence[RoomConfig]) -> None:
    """Print the discovered rooms with the position that --room-index uses."""

    print("rooms:")
    if not rooms:
        print("  (none)")
        return
    for index, room in enumerate(rooms, start=1):
        suffix = f" ({room.preview})" if room.preview else ""
        print(f"  {index}: slave {room.slave} {room.profile}{suffix}")


def parse_profile(value: str) -> tuple[int, str]:
    """Parse one ``SLAVE=PROFILE`` override with a valid room slave address (2..247)."""

    slave_text, separator, profile = value.partition("=")
    if not separator or not slave_text.isascii() or not slave_text.isdigit():
        raise argparse.ArgumentTypeError(
            f"use SLAVE=PROFILE with slave in {_MIN_ROOM_SLAVE}..{_MAX_ROOM_SLAVE} "
            f"and profile one of: {', '.join(MODEL_PROFILES)}"
        )
    try:
        slave = int(slave_text)
    except ValueError as err:
        raise argparse.ArgumentTypeError(
            f"slave address must be between {_MIN_ROOM_SLAVE} and {_MAX_ROOM_SLAVE}"
        ) from err
    if not _MIN_ROOM_SLAVE <= slave <= _MAX_ROOM_SLAVE:
        raise argparse.ArgumentTypeError(
            f"slave address must be between {_MIN_ROOM_SLAVE} and {_MAX_ROOM_SLAVE}, got {slave}"
        )
    if profile not in MODEL_PROFILES:
        raise argparse.ArgumentTypeError(
            f"unknown profile {profile!r}; use one of: {', '.join(MODEL_PROFILES)}"
        )
    return slave, profile


def format_plan_failures(plan: RefreshPlan, outcome: ReadJobOutcome) -> list[str]:
    """Format only the failed read groups belonging to ``plan``."""

    return [
        f"{group}: {outcome.errors[group]}"
        for group in plan.read_groups()
        if group in outcome.errors
    ]
