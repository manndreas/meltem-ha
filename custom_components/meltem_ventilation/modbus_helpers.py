"""Setup-time helpers and shared utilities for Meltem Modbus access.

This module contains everything that does **not** need the long-lived
:class:`MeltemModbusClient` runtime object:

* error classification and translation
* serial port resolution/discovery, transport policy creation, and unit preparation
* gateway node discovery
* setup-time profile probes
* plausibility checks, setting normalization, and pure helper functions

The flow helpers in ``flow_helpers.py`` and the runtime client in
``modbus_client.py`` share these helpers, while link parameter construction
lives in ``gateway_connection.py``.
"""

from __future__ import annotations

import asyncio
import logging
from collections.abc import Awaitable, Callable, Iterator, Mapping
from enum import Enum, auto
from pathlib import Path
from types import MappingProxyType
from typing import Final, Literal, cast

from modbus_connection import (
    AcknowledgeError,
    GatewayPathUnavailableError,
    GatewayTargetError,
    IllegalDataAddressError,
    IllegalDataValueError,
    ModbusConnectionError,
    ModbusError,
    ModbusProtocolError,
    ModbusTimeoutError,
    ModbusUnit,
)

from .const import (
    ALL_PROFILES,
    BASE_SUPPORTED_ENTITY_KEYS,
    CONTROL_SETTING_LIMITS,
    DATA_HEALTH_ENTITY_KEY,
    DEFAULT_GATEWAY_DEVICE_ID,
    ENTITY_DOMAIN_BY_KEY,
    ENTITY_PROFILES,
    EXTERNAL_INPUT_LIMITS,
    FIXED_TIMEOUT,
    PROFILE_METADATA,
    REQUEST_GAP_SECONDS,
    TRANSPORT_DISCONNECT_AFTER_TIMEOUTS,
    TRANSPORT_LINK_QUIET_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
    TRANSPORT_RETRY_DELAY_SECONDS,
    product_metadata,
)
from .device import MeltemGateway, MeltemProbe, PolicyUnit, TransportPolicy
from .device.components import Register, Uint32Register
from .device.transport import ReadQuarantinedError, RequestOutcome
from .models import UnitProbeResult

__all__ = [
    "PLAUSIBLE_RANGES",
    "MeltemConnectionError",
    "MeltemModbusError",
    "MeltemReadQuarantinedError",
    "MeltemSettingBusyError",
    "MeltemUnsupportedSettingError",
    "TransportErrorKind",
    "async_sleep",
    "classify_transport_error",
    "derive_balanced_airflow",
    "detect_slave_details",
    "discover_gateway_nodes",
    "discover_serial_ports",
    "is_connection_error",
    "is_plausible",
    "new_transport_policy",
    "normalize_control_setting",
    "normalize_external_input_setting",
    "prepare_unit",
    "read_gateway_node_count",
    "resolve_preferred_port_path",
    "supported_entity_keys_for_profile",
    "translate_modbus_error",
    "translate_setting_modbus_error",
]

_LOGGER = logging.getLogger(__name__)


# ---------------------------------------------------------------------------
#  Exceptions
# ---------------------------------------------------------------------------


class MeltemModbusError(Exception):
    """Raised when Meltem Modbus communication fails."""


class MeltemConnectionError(MeltemModbusError):
    """Raised when the connection to the gateway cannot be established.

    Room component and mode reads swallow ordinary Modbus errors, but never
    this one: a dead transport must reach the coordinator instead of looking
    like "no change".
    """


class MeltemReadQuarantinedError(MeltemModbusError):
    """Raised when a read is skipped because an earlier read is still quarantined."""


class MeltemUnsupportedSettingError(MeltemModbusError):
    """Raised when a unit permanently rejects a setting register or tag (0x02/0x03)."""


class MeltemSettingBusyError(MeltemModbusError):
    """Raised when a unit reports a transient busy/acknowledge status (0x05)."""


type TransportErrorKind = Literal[
    "serial_open",
    "tcp_connect",
    "gateway_timeout",
    "unit_timeout",
    "read_quarantined",
    "modbus_error",
]

_QUARANTINE_MARKERS: Final[tuple[str, ...]] = ("reads are paused", "quarantine")
_GATEWAY_TRANSPORT_MARKERS: Final[tuple[str, ...]] = (
    "lost the meltem gateway",
    "was shut down",
    "could not open",
    "could not connect",
    "failed to connect",
    "connection is not established",
    "transport is not connected",
    "serial port",
    "connection refused",
    "no route to host",
    "network is unreachable",
    "broken pipe",
    "connection reset",
)
_SERIAL_OPEN_MARKERS: Final[tuple[str, ...]] = (
    "could not open",
    "serial port",
    "no such file",
    "permission denied",
    "resource busy",
    "serialexception",
)
_TIMEOUT_MARKERS: Final[tuple[str, ...]] = ("timed out", "timeout", "no answer")
_GATEWAY_TARGET_MARKERS: Final[tuple[str, ...]] = (
    "modbus exception 0x0a",
    "modbus exception 0x0b",
    "exception code 10",
    "exception code 11",
    "exceptioncode.gateway_",
)


def classify_transport_error(
    err: Exception | str | None,
    *,
    connection_type: Literal["serial", "rtu_over_tcp", "modbus_tcp"],
    is_unit_scope: bool = False,
    gateway_disconnected: bool = False,
) -> TransportErrorKind | None:
    """Classify a raw transport or Modbus error into a stable user-facing error kind."""

    if err is None:
        return None
    if isinstance(err, str):
        raw_msg = err.strip()
        if not raw_msg:
            return None
    else:
        raw_msg = str(err).strip()
    lower = raw_msg.casefold()
    if isinstance(err, MeltemReadQuarantinedError) or any(
        marker in lower for marker in _QUARANTINE_MARKERS
    ):
        return "read_quarantined"
    is_serial_link = connection_type == "serial" and "socket://" not in lower
    if isinstance(err, MeltemConnectionError) or any(
        marker in lower for marker in _GATEWAY_TRANSPORT_MARKERS
    ):
        if is_serial_link and any(marker in lower for marker in _SERIAL_OPEN_MARKERS):
            return "serial_open"
        if any(marker in lower for marker in _TIMEOUT_MARKERS):
            return "gateway_timeout"
        if is_serial_link:
            return "serial_open"
        return "tcp_connect"
    if (
        isinstance(err, (GatewayTargetError, GatewayPathUnavailableError))
        or any(marker in lower for marker in _TIMEOUT_MARKERS)
        or any(marker in lower for marker in _GATEWAY_TARGET_MARKERS)
    ):
        if is_unit_scope and not gateway_disconnected:
            return "unit_timeout"
        return "gateway_timeout"
    return "modbus_error"


def is_connection_error(err: ModbusError, unit: ModbusUnit | None) -> bool:
    """Return whether ``err`` means the gateway link failed or could not open."""

    return isinstance(err, ModbusConnectionError) or (
        isinstance(err, ModbusTimeoutError) and unit is not None and not unit.connected
    )


def translate_modbus_error(
    err: ModbusError,
    unit: ModbusUnit | None,
    *,
    quarantined_message: str | None = None,
    connection_message: str | None = None,
    modbus_message: str | None = None,
) -> MeltemModbusError:
    """Map one ``ModbusError`` to the matching ``MeltemModbusError`` subclass."""

    if isinstance(err, ReadQuarantinedError):
        return MeltemReadQuarantinedError(quarantined_message or str(err))
    if is_connection_error(err, unit):
        return MeltemConnectionError(connection_message or str(err))
    return MeltemModbusError(modbus_message or str(err))


def translate_setting_modbus_error(
    err: ModbusError,
    unit: ModbusUnit | None,
    *,
    quarantined_message: str | None = None,
    connection_message: str | None = None,
    unsupported_message: str | None = None,
    busy_message: str | None = None,
    modbus_message: str | None = None,
) -> MeltemModbusError:
    """Map one ``ModbusError`` from a tag or schedule operation to a typed error."""

    if isinstance(err, ReadQuarantinedError):
        return MeltemReadQuarantinedError(quarantined_message or str(err))
    if is_connection_error(err, unit):
        return MeltemConnectionError(connection_message or str(err))
    if isinstance(err, (IllegalDataAddressError, IllegalDataValueError)):
        return MeltemUnsupportedSettingError(unsupported_message or str(err))
    if isinstance(err, AcknowledgeError):
        return MeltemSettingBusyError(busy_message or str(err))
    return MeltemModbusError(modbus_message or str(err))


# ---------------------------------------------------------------------------
#  Serial link
# ---------------------------------------------------------------------------


_SERIAL_BY_ID_DIR: Final = "/dev/serial/by-id"


def resolve_preferred_port_path(port: str) -> str:
    """Prefer a stable /dev/serial/by-id path when one points to the same device."""

    if port.startswith(f"{_SERIAL_BY_ID_DIR}/"):
        return port

    serial_by_id_dir = Path(_SERIAL_BY_ID_DIR)
    if not serial_by_id_dir.is_dir():
        return port

    try:
        resolved_port = Path(port).resolve(strict=True)
        candidates = sorted(serial_by_id_dir.iterdir())
    except OSError:
        return port

    for candidate in candidates:
        try:
            if candidate.resolve(strict=True) == resolved_port:
                return str(candidate)
        except OSError:
            continue

    return port


def _iter_serial_candidates() -> Iterator[Path]:
    serial_by_id_dir = Path(_SERIAL_BY_ID_DIR)
    if serial_by_id_dir.is_dir():
        try:
            yield from sorted(serial_by_id_dir.iterdir())
        except OSError:
            pass

    dev_dir = Path("/dev")
    if dev_dir.is_dir():
        for pattern in ("ttyACM*", "ttyUSB*", "cu.usb*"):
            try:
                yield from sorted(dev_dir.glob(pattern))
            except OSError:
                continue


def discover_serial_ports() -> list[str]:
    """Return local USB/serial device paths, preferring stable /dev/serial/by-id links."""

    ports: list[str] = []
    seen_targets: set[Path] = set()
    for candidate in _iter_serial_candidates():
        try:
            resolved = candidate.resolve(strict=True)
        except OSError:
            continue
        if resolved in seen_targets:
            continue
        ports.append(str(candidate))
        seen_targets.add(resolved)
    return ports


def new_transport_policy(
    *,
    timeout: float = FIXED_TIMEOUT,
    on_request: Callable[[RequestOutcome], None] | None = None,
    on_link_recycle: Callable[[], None] | None = None,
) -> TransportPolicy:
    """Return the retry policy shared by all units on one gateway link."""

    return TransportPolicy(
        disconnect_after_timeouts=TRANSPORT_DISCONNECT_AFTER_TIMEOUTS,
        link_quiet_seconds=max(
            TRANSPORT_LINK_QUIET_SECONDS,
            timeout * TRANSPORT_DISCONNECT_AFTER_TIMEOUTS + TRANSPORT_READ_RECOVERY_SECONDS,
        ),
        connection_retry_delay=TRANSPORT_RETRY_DELAY_SECONDS,
        on_request=on_request,
        on_link_recycle=on_link_recycle,
    )


def prepare_unit(
    unit: ModbusUnit,
    unit_id: int,
    policy: TransportPolicy,
    *,
    message_spacing: float = REQUEST_GAP_SECONDS,
    timeout: float = FIXED_TIMEOUT,
) -> ModbusUnit:
    """Ask the link for the gateway's timing and wrap the unit in the retry policy.

    The timeout must be asked for before the first request, since a lower
    timeout only takes effect on the next connect. Only the gateway tools pass
    another ``message_spacing``.
    """

    unit.set_message_spacing(message_spacing)
    unit.require_timeout(timeout)
    # PolicyUnit overrides the register requests the integration sends and
    # hands every other ModbusUnit member to the wrapped unit via __getattr__,
    # which the protocol check cannot see.
    return cast(ModbusUnit, PolicyUnit(unit, unit_id, policy))


# ---------------------------------------------------------------------------
#  Gateway node discovery
# ---------------------------------------------------------------------------

_MAX_NODE_ADDRESSES: Final = 32


async def read_gateway_node_count(unit: ModbusUnit) -> int:
    """Read how many units the gateway is configured for.

    Raises ``MeltemConnectionError`` when the gateway link cannot be opened,
    ``MeltemReadQuarantinedError`` while reads are paused, and
    ``MeltemModbusError`` when the gateway does not answer.
    """

    try:
        return await MeltemGateway(unit).async_read_node_count()
    except ModbusError as err:
        raise translate_modbus_error(err, unit) from err


async def discover_gateway_nodes(
    unit: ModbusUnit, port: str, *, start: int, end: int, strict: bool = False
) -> list[int]:
    """Discover configured unit addresses via the Airios-style bridge registers.

    Raises ``MeltemConnectionError`` when the gateway link cannot be opened and
    ``MeltemReadQuarantinedError`` while reads are paused; a gateway that does
    not answer just yields no units, unless ``strict`` asks for a
    ``MeltemModbusError`` instead, so a failed check cannot pass for an empty
    unit list.
    """

    gateway = MeltemGateway(unit)
    try:
        node_count = await gateway.async_read_node_count()
    except ModbusError as err:
        return _discovery_failed(err, unit, port, "node count", strict=strict)
    if node_count <= 0:
        _LOGGER.warning(
            "Meltem gateway discovery on %s via device %s reported zero configured units",
            port,
            DEFAULT_GATEWAY_DEVICE_ID,
        )
        return []

    try:
        addresses = await gateway.async_read_node_addresses(min(_MAX_NODE_ADDRESSES, node_count))
    except ModbusError as err:
        return _discovery_failed(err, unit, port, "node address list", strict=strict)

    discovered: list[int] = []
    for address in addresses:
        if address == 0 or address in discovered:
            continue
        if start <= address <= end:
            discovered.append(address)
            continue
        _LOGGER.warning(
            "Ignoring configured unit address %s from gateway on %s because it is outside %s..%s",
            address,
            port,
            start,
            end,
        )
    return discovered


def _discovery_failed(
    err: ModbusError, unit: ModbusUnit, port: str, what: str, *, strict: bool
) -> list[int]:
    """Raise a dead or paused link; log any other error as no units."""

    if strict or isinstance(err, ReadQuarantinedError) or is_connection_error(err, unit):
        raise translate_modbus_error(
            err,
            unit,
            quarantined_message=(
                f"Skipped gateway {what} read on {port} because reads are paused: {err}"
            ),
            connection_message=f"Could not open connection on {port}: {err}",
            modbus_message=f"Could not read the {what} of the gateway: {err}",
        ) from err
    _LOGGER.warning(
        "Meltem gateway discovery on %s via device %s could not read the %s: %s",
        port,
        DEFAULT_GATEWAY_DEVICE_ID,
        what,
        err,
    )
    return []


# ---------------------------------------------------------------------------
#  Setup-time profile detection
# ---------------------------------------------------------------------------

# Value range in which a probed or polled register counts as a fitted sensor.
PLAUSIBLE_RANGES: Final[Mapping[str, tuple[int, int]]] = MappingProxyType(
    {
        "humidity_extract_air": (0, 100),
        "humidity_supply_air": (0, 100),
        "co2_extract_air": (250, 10000),
        "co2_supply_air": (250, 10000),
        "voc_extract_air": (0, 10000),
        "voc_supply_air": (0, 10000),
    }
)

# Richest suffix first: the first one with a detected sensor wins.
_SUFFIXES: Final[tuple[tuple[str, str, frozenset[str]], ...]] = (
    ("fc_voc", "VOC", frozenset({"voc_supply_air"})),
    ("fc", "CO2", frozenset({"co2_extract_air"})),
    ("f", "humidity", frozenset({"humidity_extract_air", "humidity_supply_air"})),
)

# Patched by tests; the probe waits out the transport's recovery pause before a retry.
async_sleep = asyncio.sleep


class _ProbeOutcome(Enum):
    VALUE = auto()
    # The unit answered with an exception response, so the register is absent.
    ABSENT = auto()
    SILENT = auto()


async def _probe_read[T](
    unit: ModbusUnit, read: Callable[[], Awaitable[T]], *, answered: bool
) -> tuple[_ProbeOutcome, T | None]:
    """Run one probe read and classify how the unit answered.

    A lost or garbled reply pauses further reads of the unit in the transport,
    so the retry waits for that pause. A unit that never answered is not
    retried after a timeout: it is most likely switched off, and every further
    read would only time out as well.
    """

    retried = False
    while True:
        try:
            return _ProbeOutcome.VALUE, await read()
        except ModbusError as err:
            if is_connection_error(err, unit):
                raise MeltemConnectionError(str(err)) from err
            if isinstance(err, ModbusTimeoutError):
                if retried or not answered:
                    return _ProbeOutcome.SILENT, None
            elif isinstance(err, ModbusProtocolError):
                # Paused after an earlier lost reply, or a garbled answer arrived.
                if retried:
                    return _ProbeOutcome.SILENT, None
            else:
                return _ProbeOutcome.ABSENT, None
        retried = True
        await async_sleep(TRANSPORT_READ_RECOVERY_SECONDS)


def _build_probe_result(
    values: Mapping[str, int],
    app_setup_code: str | None,
    *,
    is_ghost_node: bool = False,
) -> UnitProbeResult:
    """Infer the sensor capability suffix and format the setup preview from probed values."""

    detected = {key for key in PLAUSIBLE_RANGES if is_plausible(key, values.get(key))}
    detected_profile, capability_preview = next(
        ((suffix, preview) for suffix, preview, keys in _SUFFIXES if keys & detected),
        ("plain", "basic"),
    )
    product_id = values.get("product_id")
    preview_parts = [f"R-Code {app_setup_code}"] if app_setup_code is not None else []
    if product_id is not None:
        preview_parts.append(f"ID {product_id}")
        if product := product_metadata(product_id):
            preview_parts.append(f"App: {product.series} ({product.model_id})")
    preview_parts.append(capability_preview)
    return UnitProbeResult(
        profile=detected_profile,
        preview=" | ".join(preview_parts),
        product_id=product_id,
        app_setup_code=app_setup_code,
        is_ghost_node=is_ghost_node,
    )


async def detect_slave_details(unit: ModbusUnit) -> UnitProbeResult:
    """Run the minimal setup-time probe on one unit.

    Returns the detected sensor suffix and a short preview for the setup form.
    The entities follow the profile the user picks, not the probe.

    Raises ``MeltemConnectionError`` when the link is down or cannot be opened;
    an exception response just leaves that capability undetected. A unit that
    stays silent is given up, but one lost or garbled reply of a unit that is
    answering is read once more, so it does not turn a sensor unit into a
    plain one.
    """

    probe = MeltemProbe(unit)
    # Read in this order; the product ID does not determine capabilities.
    # Only the sensors of the manufacturer's matrix and the supply-air VOC
    # sensor decide the profile; the app-only registers 41008 and 41012 are not probed.
    probe_components: tuple[tuple[str, Register | Uint32Register], ...] = (
        ("product_id", probe.product_id),
        ("humidity_extract_air", probe.humidity_extract_air),
        ("humidity_supply_air", probe.humidity_supply_air),
        ("co2_extract_air", probe.co2_extract_air),
        ("voc_supply_air", probe.voc_supply_air),
    )
    values: dict[str, int] = {}
    answered = silent = False
    for name, component in probe_components:
        outcome, _ = await _probe_read(unit, component.async_update, answered=answered)
        if outcome is _ProbeOutcome.SILENT:
            silent = True
            break
        answered = True
        if outcome is _ProbeOutcome.VALUE and component.value is not None:
            values[name] = int(component.value)

    app_setup_code = None
    is_ghost_node = False
    if not silent:
        app_outcome, app_setup_code = await _probe_read(
            unit, probe.async_read_app_setup_code, answered=answered
        )
        if app_outcome is _ProbeOutcome.VALUE and probe.app_setup_code.value == 0:
            is_ghost_node = True

    return _build_probe_result(values, app_setup_code, is_ghost_node=is_ghost_node)


# ---------------------------------------------------------------------------
#  Entity-key / plausibility helpers
# ---------------------------------------------------------------------------


def supported_entity_keys_for_profile(profile: str) -> list[str]:
    """Return the supported entity keys implied by one selected profile."""

    if profile not in PROFILE_METADATA:
        return sorted(BASE_SUPPORTED_ENTITY_KEYS)
    return sorted(
        key
        for key in ENTITY_DOMAIN_BY_KEY
        if key != DATA_HEALTH_ENTITY_KEY and profile in ENTITY_PROFILES.get(key, ALL_PROFILES)
    )


def is_plausible(key: str, value: int | None) -> bool:
    """Return whether a sensor register holds a value inside its plausible range."""

    low, high = PLAUSIBLE_RANGES[key]
    return value is not None and low <= value <= high


def _normalize_stepped_setting(limits: tuple[int, int, int], value: int) -> int:
    min_val, max_val, step = limits
    clamped = max(min_val, min(max_val, value))
    return min_val + ((clamped - min_val + step // 2) // step) * step


def normalize_control_setting(setting_key: str, value: int) -> int:
    """Clamp one control setting to its limits and round it to the register step."""

    limits = CONTROL_SETTING_LIMITS.get(setting_key)
    if limits is None:
        raise MeltemModbusError(f"Unsupported control setting {setting_key!r}")
    return _normalize_stepped_setting(limits, value)


def normalize_external_input_setting(setting_key: str, value: int) -> int:
    """Clamp one external-input setting to its limits and round it to the register step."""

    limits = EXTERNAL_INPUT_LIMITS.get(setting_key)
    if limits is None:
        raise MeltemModbusError(f"Unknown external input setting {setting_key!r}")
    return _normalize_stepped_setting(limits, value)


def derive_balanced_airflow(
    extract_air_flow: int | None,
    supply_air_flow: int | None,
) -> int | None:
    """Return one shared airflow value when supply and extract match closely."""

    if extract_air_flow is None:
        return supply_air_flow
    if supply_air_flow is None:
        return extract_air_flow
    if abs(extract_air_flow - supply_air_flow) <= 1:
        return round((extract_air_flow + supply_air_flow) / 2)
    return None
