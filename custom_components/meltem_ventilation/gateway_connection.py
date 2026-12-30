"""Configuration and Modbus parameters for a gateway connection."""

from __future__ import annotations

import ipaddress
import re
from abc import ABC, abstractmethod
from collections.abc import Mapping
from dataclasses import dataclass
from typing import Any, ClassVar, Final, Literal

from modbus_connection import ModbusSerialParams, ModbusTcpParams

from .coercion import is_strict_int
from .const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MODBUS_TCP_PORT,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DEFAULT_MODBUS_TCP_PORT,
    DEFAULT_NETWORK_PORT,
    FIXED_BAUDRATE,
    FIXED_BYTESIZE,
    FIXED_PARITY,
    FIXED_STOPBITS,
    FIXED_TIMEOUT,
    NETWORK_TIMEOUT,
    ConnectionType,
)

__all__ = [
    "CONNECTION_DATA_KEYS",
    "ConnectionType",
    "GatewayConnection",
    "ModbusTcpGatewayConnection",
    "NetworkGatewayConnection",
    "RtuTcpGatewayConnection",
    "SerialGatewayConnection",
    "gateway_connection_from_data",
    "gateway_connection_from_user_input",
    "replace_connection_data",
]

# Keys managed by a gateway connection, including the split MBAP form key.
CONNECTION_DATA_KEYS: Final[frozenset[str]] = frozenset(
    {
        CONF_PORT,
        CONF_CONNECTION_TYPE,
        CONF_HOST,
        CONF_NETWORK_PORT,
        CONF_MODBUS_TCP_PORT,
    }
)

_HOST_LABEL = re.compile(r"[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\Z")
_IPV6_SCOPE = re.compile(r"[A-Za-z0-9_.-]+\Z")
_SOCKET_BAUDRATE = 115200
_INVALID_HOST_MESSAGE = "Invalid gateway hostname or IP address"


def _normalize_host(host: str) -> str:
    """Normalize an IP literal or DNS hostname without resolving it."""

    host = host.strip()
    if not host:
        raise ValueError(_INVALID_HOST_MESSAGE)
    bracketed = host.startswith("[") and host.endswith("]")
    if bracketed:
        host = host[1:-1]
    try:
        address = ipaddress.ip_address(host)
    except ValueError:
        if bracketed:
            raise ValueError(_INVALID_HOST_MESSAGE) from None
    else:
        if bracketed and not isinstance(address, ipaddress.IPv6Address):
            raise ValueError(_INVALID_HOST_MESSAGE)
        if (
            isinstance(address, ipaddress.IPv6Address)
            and address.scope_id is not None
            and not _IPV6_SCOPE.fullmatch(address.scope_id)
        ):
            raise ValueError(_INVALID_HOST_MESSAGE)
        return str(address)

    try:
        hostname = host.encode("idna").decode("ascii").lower()
    except UnicodeError as err:
        raise ValueError(_INVALID_HOST_MESSAGE) from err
    labels = hostname[:-1] if hostname.endswith(".") else hostname
    parts = labels.split(".")
    if (
        len(labels) > 253
        or parts[-1].isdigit()
        or any(not _HOST_LABEL.fullmatch(label) for label in parts)
    ):
        raise ValueError(_INVALID_HOST_MESSAGE)
    return hostname


@dataclass(frozen=True, slots=True)
class SerialGatewayConnection:
    """A gateway connected through a serial device."""

    port: str

    connection_type: ClassVar[Literal[ConnectionType.SERIAL]] = CONNECTION_SERIAL

    def __post_init__(self) -> None:
        if not isinstance(self.port, str):
            raise ValueError("Serial device path must be a string")
        port = self.port.strip()
        if not port or "://" in port or not port.isprintable():
            raise ValueError("Serial device path must be a non-empty device path")
        object.__setattr__(self, "port", port)

    @property
    def unique_id(self) -> str:
        return self.port

    @property
    def timeout(self) -> float:
        return FIXED_TIMEOUT

    def as_data(self) -> dict[str, str | int]:
        return {CONF_PORT: self.port}

    def modbus_params(self) -> ModbusSerialParams:
        return ModbusSerialParams(
            device=self.port,
            baudrate=FIXED_BAUDRATE,
            bytesize=FIXED_BYTESIZE,
            parity=FIXED_PARITY,
            stopbits=FIXED_STOPBITS,
        )


@dataclass(frozen=True, slots=True)
class NetworkGatewayConnection(ABC):
    """A gateway reached over TCP; each subclass sets its framing and default port."""

    host: str
    port: int

    connection_type: ClassVar[Literal[ConnectionType.RTU_OVER_TCP, ConnectionType.MODBUS_TCP]]
    _SCHEME: ClassVar[str]

    def __post_init__(self) -> None:
        if not isinstance(self.host, str):
            raise ValueError("Gateway host must be a string")
        if not is_strict_int(self.port) or not 1 <= self.port <= 65535:
            raise ValueError("Gateway TCP port must be between 1 and 65535")
        object.__setattr__(self, "host", _normalize_host(self.host))

    @property
    def _endpoint(self) -> str:
        host = f"[{self.host}]" if ":" in self.host else self.host
        return f"{host}:{self.port}"

    @property
    def unique_id(self) -> str:
        return f"{self._SCHEME}://{self._endpoint}"

    @property
    def timeout(self) -> float:
        return NETWORK_TIMEOUT

    def as_data(self) -> dict[str, str | int]:
        # Both network types store their port under ``network_port``; only the
        # flow form splits it into two fields, so each keeps its own default.
        return {
            CONF_CONNECTION_TYPE: self.connection_type.value,
            CONF_HOST: self.host,
            CONF_NETWORK_PORT: self.port,
        }

    @abstractmethod
    def modbus_params(self) -> ModbusSerialParams | ModbusTcpParams:
        """Build the ``modbus-connection`` parameters for this network link."""


@dataclass(frozen=True, slots=True)
class RtuTcpGatewayConnection(NetworkGatewayConnection):
    """A gateway reached through raw RTU frames on a TCP connection."""

    port: int = DEFAULT_NETWORK_PORT

    connection_type: ClassVar[Literal[ConnectionType.RTU_OVER_TCP]] = CONNECTION_RTU_OVER_TCP
    _SCHEME: ClassVar[str] = "rtu-over-tcp"

    def modbus_params(self) -> ModbusSerialParams:
        return ModbusSerialParams(
            device=f"socket://{self._endpoint}",
            baudrate=_SOCKET_BAUDRATE,
            framer="rtu",
        )


@dataclass(frozen=True, slots=True)
class ModbusTcpGatewayConnection(NetworkGatewayConnection):
    """A gateway reached through Modbus TCP with MBAP framing."""

    port: int = DEFAULT_MODBUS_TCP_PORT

    connection_type: ClassVar[Literal[ConnectionType.MODBUS_TCP]] = CONNECTION_MODBUS_TCP
    _SCHEME: ClassVar[str] = "modbus-tcp"

    def modbus_params(self) -> ModbusTcpParams:
        return ModbusTcpParams(host=self.host, port=self.port)


type GatewayConnection = (
    SerialGatewayConnection | RtuTcpGatewayConnection | ModbusTcpGatewayConnection
)


def _require_field(data: Mapping[str, Any], key: str) -> Any:
    if key not in data:
        raise ValueError(f"Missing gateway connection field: {key!r}")
    return data[key]


def gateway_connection_from_data(data: Mapping[str, Any]) -> GatewayConnection:
    """Read an entry; entries predating connection types are serial."""

    connection_type = data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL)
    if connection_type == CONNECTION_SERIAL:
        return SerialGatewayConnection(_require_field(data, CONF_PORT))
    if connection_type == CONNECTION_RTU_OVER_TCP:
        return RtuTcpGatewayConnection(
            _require_field(data, CONF_HOST), _require_field(data, CONF_NETWORK_PORT)
        )
    if connection_type == CONNECTION_MODBUS_TCP:
        return ModbusTcpGatewayConnection(
            _require_field(data, CONF_HOST), _require_field(data, CONF_NETWORK_PORT)
        )
    raise ValueError(f"Unknown gateway connection type: {connection_type!r}")


def gateway_connection_from_user_input(data: Mapping[str, Any]) -> GatewayConnection:
    """Build and validate a connection from config-flow form input.

    Unlike stored entry data, the form keeps separate port fields for
    RTU-over-TCP and Modbus TCP so each remembers its own default.
    """

    connection_type = data.get(CONF_CONNECTION_TYPE, CONNECTION_SERIAL)
    if connection_type == CONNECTION_SERIAL:
        return SerialGatewayConnection(data.get(CONF_PORT, ""))
    if connection_type == CONNECTION_RTU_OVER_TCP:
        return RtuTcpGatewayConnection(
            data.get(CONF_HOST, ""), data.get(CONF_NETWORK_PORT, DEFAULT_NETWORK_PORT)
        )
    if connection_type == CONNECTION_MODBUS_TCP:
        return ModbusTcpGatewayConnection(
            data.get(CONF_HOST, ""), data.get(CONF_MODBUS_TCP_PORT, DEFAULT_MODBUS_TCP_PORT)
        )
    raise ValueError(f"Unknown gateway connection type: {connection_type!r}")


def replace_connection_data(
    data: Mapping[str, Any], connection: GatewayConnection
) -> dict[str, Any]:
    """Return a copy of ``data`` with all connection fields replaced by ``connection``."""

    return {
        key: value for key, value in data.items() if key not in CONNECTION_DATA_KEYS
    } | connection.as_data()
