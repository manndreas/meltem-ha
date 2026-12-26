"""Tests for serial, RTU-over-TCP, and Modbus TCP gateway configuration."""

from __future__ import annotations

from dataclasses import FrozenInstanceError
from types import MappingProxyType

import pytest
from modbus_connection import ModbusSerialParams, ModbusTcpParams

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MODBUS_TCP_PORT,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    FIXED_TIMEOUT,
    NETWORK_TIMEOUT,
)
from custom_components.meltem_ventilation.gateway_connection import (
    CONNECTION_DATA_KEYS,
    GatewayConnection,
    ModbusTcpGatewayConnection,
    NetworkGatewayConnection,
    RtuTcpGatewayConnection,
    SerialGatewayConnection,
    gateway_connection_from_data,
    gateway_connection_from_user_input,
    replace_connection_data,
)

type _NetworkConnectionClass = type[RtuTcpGatewayConnection | ModbusTcpGatewayConnection]

_NETWORK_CONNECTION_CLASSES: tuple[_NetworkConnectionClass, ...] = (
    RtuTcpGatewayConnection,
    ModbusTcpGatewayConnection,
)


@pytest.mark.parametrize(
    "data",
    [
        {CONF_PORT: "/dev/ttyACM0"},
        {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: "/dev/ttyACM0"},
    ],
)
def test_serial_connection_accepts_legacy_entries(data: dict[str, object]) -> None:
    connection = gateway_connection_from_data(data)

    assert connection == SerialGatewayConnection("/dev/ttyACM0")
    assert connection.connection_type == CONNECTION_SERIAL
    assert connection.unique_id == "/dev/ttyACM0"
    assert connection.timeout == FIXED_TIMEOUT
    assert not isinstance(connection, NetworkGatewayConnection)
    assert connection.as_data() == {CONF_PORT: "/dev/ttyACM0"}
    assert connection.modbus_params() == ModbusSerialParams(
        device="/dev/ttyACM0", baudrate=19200, bytesize=8, parity="E", stopbits=1
    )


def test_serial_device_path_is_trimmed() -> None:
    connection = SerialGatewayConnection(" /dev/ttyACM0\n")

    assert connection.port == "/dev/ttyACM0"
    assert connection.unique_id == "/dev/ttyACM0"


@pytest.mark.parametrize(
    "port",
    [
        "",
        "   ",
        "socket://bridge:5020",
        "tcp://bridge:502",
        "/dev/ttyACM0\x00",
        "/dev/ttyACM0\nfake",
        "/dev/ttyACM0\tfake",
    ],
)
def test_invalid_serial_device_path_is_rejected(port: str) -> None:
    with pytest.raises(ValueError, match="non-empty device path"):
        SerialGatewayConnection(port)


@pytest.mark.parametrize("port", [5020, None])
def test_non_string_serial_device_is_rejected(port: object) -> None:
    with pytest.raises(ValueError, match="Serial device path must be a string"):
        gateway_connection_from_data({CONF_PORT: port})


def test_network_base_class_cannot_be_instantiated_directly() -> None:
    with pytest.raises(TypeError):
        NetworkGatewayConnection("bridge.local", 5020)  # type: ignore[abstract]


@pytest.mark.parametrize(
    ("input_host", "host", "address"),
    [
        (" Example.Local. ", "example.local.", "example.local."),
        ("Example.Local", "example.local", "example.local"),
        ("büro.local", "xn--bro-hoa.local", "xn--bro-hoa.local"),
        ("192.168.10.2", "192.168.10.2", "192.168.10.2"),
        ("2001:0DB8::0001", "2001:db8::1", "[2001:db8::1]"),
        ("[2001:0DB8::0001]", "2001:db8::1", "[2001:db8::1]"),
        ("FE80::1%en0", "fe80::1%en0", "[fe80::1%en0]"),
        ("[FE80::1%EN0]", "fe80::1%EN0", "[fe80::1%EN0]"),
        ("FE80::1%eth0.10", "fe80::1%eth0.10", "[fe80::1%eth0.10]"),
    ],
)
def test_network_connection_normalizes_endpoint(input_host: str, host: str, address: str) -> None:
    connection = RtuTcpGatewayConnection(input_host)

    assert isinstance(connection, NetworkGatewayConnection)
    assert connection.connection_type == CONNECTION_RTU_OVER_TCP
    assert connection.host == host
    assert connection.timeout == NETWORK_TIMEOUT
    assert connection.unique_id == f"rtu-over-tcp://{address}:5020"
    assert connection.modbus_params() == ModbusSerialParams(
        device=f"socket://{address}:5020", baudrate=115200, framer="rtu"
    )
    assert connection.as_data() == {
        CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
        CONF_HOST: host,
        CONF_NETWORK_PORT: 5020,
    }
    assert gateway_connection_from_data(connection.as_data()) == connection


def test_network_port_is_part_of_identity_and_params() -> None:
    connection = RtuTcpGatewayConnection("bridge.local", 1234)

    assert connection.unique_id == "rtu-over-tcp://bridge.local:1234"
    assert connection.modbus_params() == ModbusSerialParams(
        device="socket://bridge.local:1234", baudrate=115200, framer="rtu"
    )
    assert connection.as_data() == {
        CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
        CONF_HOST: "bridge.local",
        CONF_NETWORK_PORT: 1234,
    }
    assert gateway_connection_from_data(connection.as_data()) == connection


@pytest.mark.parametrize(
    ("input_host", "host", "address"),
    [
        (" Example.Local. ", "example.local.", "example.local."),
        ("192.168.10.2", "192.168.10.2", "192.168.10.2"),
        ("2001:DB8::1", "2001:db8::1", "[2001:db8::1]"),
        ("[2001:DB8::1]", "2001:db8::1", "[2001:db8::1]"),
    ],
)
def test_modbus_tcp_connection_uses_mbap_params(input_host: str, host: str, address: str) -> None:
    connection = ModbusTcpGatewayConnection(input_host)

    assert isinstance(connection, NetworkGatewayConnection)
    assert connection.connection_type == CONNECTION_MODBUS_TCP
    assert connection.host == host
    assert connection.timeout == NETWORK_TIMEOUT
    assert connection.unique_id == f"modbus-tcp://{address}:502"
    assert connection.modbus_params() == ModbusTcpParams(host=host, port=502)
    assert connection.as_data() == {
        CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
        CONF_HOST: host,
        CONF_NETWORK_PORT: 502,
    }
    assert gateway_connection_from_data(connection.as_data()) == connection


def test_modbus_tcp_port_is_part_of_identity_and_params() -> None:
    connection = ModbusTcpGatewayConnection("bridge.local", 1502)

    assert connection.unique_id == "modbus-tcp://bridge.local:1502"
    assert connection.modbus_params() == ModbusTcpParams(host="bridge.local", port=1502)
    assert connection.as_data() == {
        CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
        CONF_HOST: "bridge.local",
        CONF_NETWORK_PORT: 1502,
    }
    assert gateway_connection_from_data(connection.as_data()) == connection


def test_network_connection_types_with_the_same_endpoint_differ() -> None:
    rtu: GatewayConnection = RtuTcpGatewayConnection("bridge.local", 502)
    mbap: GatewayConnection = ModbusTcpGatewayConnection("bridge.local", 502)

    assert rtu != mbap
    assert rtu.unique_id != mbap.unique_id


def test_absolute_and_relative_hostnames_have_distinct_endpoints() -> None:
    absolute = RtuTcpGatewayConnection("bridge.example.com.")
    relative = RtuTcpGatewayConnection("bridge.example.com")

    assert absolute.host == "bridge.example.com."
    assert absolute.unique_id != relative.unique_id
    assert absolute.modbus_params().device == "socket://bridge.example.com.:5020"


def test_connections_are_frozen_and_hashable_by_normalized_value() -> None:
    serial = SerialGatewayConnection(" /dev/ttyACM0 ")
    assert serial == SerialGatewayConnection("/dev/ttyACM0")
    assert hash(serial) == hash(SerialGatewayConnection("/dev/ttyACM0"))

    rtu_a = RtuTcpGatewayConnection(" [2001:0DB8::0001] ")
    rtu_b = RtuTcpGatewayConnection("2001:db8::1", 5020)
    assert rtu_a == rtu_b
    assert hash(rtu_a) == hash(rtu_b)

    mbap_a = ModbusTcpGatewayConnection(" Bridge.Local ")
    mbap_b = ModbusTcpGatewayConnection("bridge.local", 502)
    assert mbap_a == mbap_b
    assert hash(mbap_a) == hash(mbap_b)

    for connection, attr, value in (
        (serial, "port", "/dev/ttyACM1"),
        (rtu_a, "host", "other.local"),
        (mbap_a, "port", 1502),
    ):
        with pytest.raises(FrozenInstanceError):
            setattr(connection, attr, value)


@pytest.mark.parametrize(
    "host",
    [
        "bridge",
        "esp-01",
        "bridge.",
        "01.local",
        "a" * 63 + ".local",
        ".".join(["a" * 63, "b" * 63, "c" * 63, "d" * 61]),
        ".".join(["a" * 63, "b" * 63, "c" * 63, "d" * 61]) + ".",
        "fe80::1%br-lan_1",
    ],
)
def test_valid_network_host_boundaries_are_accepted(host: str) -> None:
    for connection_class in _NETWORK_CONNECTION_CLASSES:
        assert connection_class(host).host == host


@pytest.mark.parametrize(
    "host",
    [
        "",
        " ",
        ".",
        "[]",
        "socket://bridge:5020",
        "bridge/path",
        "bad host",
        "a..b",
        "bridge..",
        "-bridge",
        "bridge-",
        "fe80::1%",
        "fe80::1%bad@host",
        "fe80::1%eth 0",
        "192.168.1.999",
        "999.999.999.999",
        "192.168.1.1.",
        "192.168.1.1:5020",
        "12345",
        "[example.com]",
        "[192.168.1.1]",
        "[::1",
        "::1]",
        "[::1].",
        "a" * 64 + ".local",
        ".".join(["a" * 63, "b" * 63, "c" * 63, "d" * 62]),
    ],
)
def test_invalid_network_host_is_rejected(host: str) -> None:
    for connection_class in _NETWORK_CONNECTION_CLASSES:
        with pytest.raises(ValueError, match="Invalid gateway hostname or IP address"):
            connection_class(host)


@pytest.mark.parametrize("connection_class", _NETWORK_CONNECTION_CLASSES)
@pytest.mark.parametrize("host", [123, None])
def test_network_connections_reject_a_non_string_host(
    connection_class: _NetworkConnectionClass,
    host: object,
) -> None:
    with pytest.raises(ValueError, match="Gateway host must be a string"):
        connection_class(host)  # type: ignore[arg-type]


@pytest.mark.parametrize("connection_class", _NETWORK_CONNECTION_CLASSES)
@pytest.mark.parametrize("port", [1, 65535])
def test_network_connections_accept_boundary_ports(
    connection_class: _NetworkConnectionClass,
    port: int,
) -> None:
    assert connection_class("bridge.local", port).port == port


@pytest.mark.parametrize("connection_class", _NETWORK_CONNECTION_CLASSES)
@pytest.mark.parametrize("port", [0, -1, 65536, True, False, 502.0, "502", None])
def test_network_connections_reject_invalid_port(
    connection_class: _NetworkConnectionClass,
    port: object,
) -> None:
    with pytest.raises(ValueError, match="Gateway TCP port must be between 1 and 65535"):
        connection_class("bridge.local", port)  # type: ignore[arg-type]


@pytest.mark.parametrize(
    "data",
    [
        {CONF_CONNECTION_TYPE: "unexpected", CONF_PORT: "/dev/ttyACM0"},
        {CONF_CONNECTION_TYPE: None, CONF_PORT: "/dev/ttyACM0"},
    ],
)
def test_unknown_connection_type_is_not_treated_as_serial(data: dict[str, object]) -> None:
    with pytest.raises(ValueError, match="Unknown gateway connection type"):
        gateway_connection_from_data(data)


@pytest.mark.parametrize(
    ("data", "missing_field"),
    [
        ({}, CONF_PORT),
        ({CONF_CONNECTION_TYPE: CONNECTION_SERIAL}, CONF_PORT),
        (
            {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: "bridge.local"},
            CONF_NETWORK_PORT,
        ),
        ({CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_NETWORK_PORT: 5020}, CONF_HOST),
        (
            {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_HOST: "bridge.local"},
            CONF_NETWORK_PORT,
        ),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bridge.local",
                CONF_MODBUS_TCP_PORT: 502,
            },
            CONF_NETWORK_PORT,
        ),
        ({CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_NETWORK_PORT: 502}, CONF_HOST),
    ],
)
def test_missing_required_fields_raise_value_error(
    data: dict[str, object], missing_field: str
) -> None:
    with pytest.raises(ValueError, match=rf"Missing gateway connection field: {missing_field!r}\Z"):
        gateway_connection_from_data(data)


@pytest.mark.parametrize(
    ("user_input", "expected"),
    [
        ({CONF_PORT: " /dev/ttyACM0 "}, SerialGatewayConnection("/dev/ttyACM0")),
        (
            {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: "/dev/ttyACM1"},
            SerialGatewayConnection("/dev/ttyACM1"),
        ),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "Bridge.Local",
                CONF_MODBUS_TCP_PORT: 1502,
            },
            RtuTcpGatewayConnection("bridge.local", 5020),
        ),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bridge.local",
                CONF_NETWORK_PORT: 6020,
            },
            RtuTcpGatewayConnection("bridge.local", 6020),
        ),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "Bridge.Local",
                CONF_NETWORK_PORT: 6020,
            },
            ModbusTcpGatewayConnection("bridge.local", 502),
        ),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bridge.local",
                CONF_MODBUS_TCP_PORT: 1502,
            },
            ModbusTcpGatewayConnection("bridge.local", 1502),
        ),
    ],
)
def test_gateway_connection_from_user_input(
    user_input: dict[str, object], expected: GatewayConnection
) -> None:
    assert gateway_connection_from_user_input(user_input) == expected


@pytest.mark.parametrize("connection_type", ["unexpected", None])
def test_gateway_connection_from_user_input_rejects_unknown_type(
    connection_type: object,
) -> None:
    with pytest.raises(ValueError, match="Unknown gateway connection type"):
        gateway_connection_from_user_input(
            {CONF_CONNECTION_TYPE: connection_type, CONF_PORT: "/dev/ttyACM0"}
        )


@pytest.mark.parametrize(
    ("user_input", "message"),
    [
        ({}, "non-empty device path"),
        ({CONF_CONNECTION_TYPE: CONNECTION_SERIAL}, "non-empty device path"),
        ({CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP}, "Invalid gateway hostname or IP address"),
        ({CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP}, "Invalid gateway hostname or IP address"),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "bridge.local",
                CONF_NETWORK_PORT: None,
            },
            "Gateway TCP port must be between 1 and 65535",
        ),
        (
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bridge.local",
                CONF_MODBUS_TCP_PORT: None,
            },
            "Gateway TCP port must be between 1 and 65535",
        ),
    ],
)
def test_gateway_connection_from_user_input_rejects_missing_or_invalid_fields(
    user_input: dict[str, object], message: str
) -> None:
    with pytest.raises(ValueError, match=message):
        gateway_connection_from_user_input(user_input)


def test_replace_connection_data_strips_stale_keys_and_preserves_other_data() -> None:
    original: dict[str, object] = {
        CONF_PORT: "/dev/ttyACM0",
        CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
        CONF_HOST: "old.local",
        CONF_NETWORK_PORT: 1502,
        CONF_MODBUS_TCP_PORT: 1502,
        "extra": "keep-me",
    }
    snapshot = dict(original)

    as_rtu = replace_connection_data(original, RtuTcpGatewayConnection("new.local", 5020))
    assert as_rtu == {
        CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
        CONF_HOST: "new.local",
        CONF_NETWORK_PORT: 5020,
        "extra": "keep-me",
    }
    assert original == snapshot

    as_mbap = replace_connection_data(
        MappingProxyType(as_rtu), ModbusTcpGatewayConnection("mbap.local", 1502)
    )
    assert as_mbap == {
        CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
        CONF_HOST: "mbap.local",
        CONF_NETWORK_PORT: 1502,
        "extra": "keep-me",
    }

    as_serial = replace_connection_data(as_mbap, SerialGatewayConnection("/dev/ttyACM1"))
    assert as_serial == {
        CONF_PORT: "/dev/ttyACM1",
        "extra": "keep-me",
    }


def test_connection_data_keys_covers_all_connection_payloads() -> None:
    connections: tuple[GatewayConnection, ...] = (
        SerialGatewayConnection("/dev/ttyACM0"),
        RtuTcpGatewayConnection("bridge.local", 5020),
        ModbusTcpGatewayConnection("bridge.local", 502),
    )

    emitted_keys = {key for connection in connections for key in connection.as_data()}
    assert emitted_keys <= CONNECTION_DATA_KEYS
    assert CONF_MODBUS_TCP_PORT in CONNECTION_DATA_KEYS
