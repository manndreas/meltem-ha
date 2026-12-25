"""Tests for serial, RTU-over-TCP, and Modbus TCP gateway configuration."""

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
    GatewayConnection,
    ModbusTcpGatewayConnection,
    NetworkGatewayConnection,
    RtuTcpGatewayConnection,
    SerialGatewayConnection,
    gateway_connection_from_data,
    gateway_connection_from_user_input,
    replace_connection_data,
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


@pytest.mark.parametrize(
    ("input_host", "host", "address"),
    [
        (" Example.Local. ", "example.local.", "example.local."),
        ("Example.Local", "example.local", "example.local"),
        ("büro.local", "xn--bro-hoa.local", "xn--bro-hoa.local"),
        ("192.168.10.2", "192.168.10.2", "192.168.10.2"),
        ("[2001:0DB8::0001]", "2001:db8::1", "[2001:db8::1]"),
        ("FE80::1%en0", "fe80::1%en0", "[fe80::1%en0]"),
        ("[FE80::1%EN0]", "fe80::1%EN0", "[fe80::1%EN0]"),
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
    assert gateway_connection_from_data(connection.as_data()) == connection


def test_network_port_is_part_of_identity_and_params() -> None:
    connection = RtuTcpGatewayConnection("bridge.local", 1234)

    assert connection.unique_id == "rtu-over-tcp://bridge.local:1234"
    assert connection.modbus_params().device == "socket://bridge.local:1234"
    assert connection.as_data() == {
        CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
        CONF_HOST: "bridge.local",
        CONF_NETWORK_PORT: 1234,
    }


@pytest.mark.parametrize(
    ("input_host", "host", "address"),
    [
        (" Example.Local. ", "example.local.", "example.local."),
        ("192.168.10.2", "192.168.10.2", "192.168.10.2"),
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


def test_network_base_class_cannot_be_instantiated_directly() -> None:
    with pytest.raises(TypeError):
        NetworkGatewayConnection("bridge.local", 5020)  # type: ignore[abstract]


def test_modbus_tcp_port_is_part_of_identity_and_params() -> None:
    connection = ModbusTcpGatewayConnection("bridge.local", 1502)

    assert connection.unique_id == "modbus-tcp://bridge.local:1502"
    assert connection.modbus_params() == ModbusTcpParams(host="bridge.local", port=1502)


@pytest.mark.parametrize("port", [0, -1, 65536, True, "502"])
def test_modbus_tcp_rejects_invalid_port(port: object) -> None:
    with pytest.raises(ValueError, match="TCP port"):
        ModbusTcpGatewayConnection("bridge.local", port)  # type: ignore[arg-type]


@pytest.mark.parametrize("connection_class", [RtuTcpGatewayConnection, ModbusTcpGatewayConnection])
def test_network_connections_reject_a_non_string_host(
    connection_class: type[RtuTcpGatewayConnection | ModbusTcpGatewayConnection],
) -> None:
    with pytest.raises(ValueError, match="host must be a string"):
        connection_class(123)  # type: ignore[arg-type]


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


@pytest.mark.parametrize(
    "host",
    [
        "",
        " ",
        ".",
        "socket://bridge:5020",
        "bridge/path",
        "bad host",
        "a..b",
        "bridge..",
        "-bridge",
        "fe80::1%",
        "fe80::1%bad@host",
        "192.168.1.999",
        "999.999.999.999",
        "192.168.1.1.",
        "192.168.1.1:5020",
        "12345",
        "[example.com]",
        "[192.168.1.1]",
        "[::1",
        "::1]",
        "a" * 64 + ".local",
        ".".join(["a" * 63, "b" * 63, "c" * 63, "d" * 62]),
    ],
)
def test_invalid_network_host_is_rejected(host: str) -> None:
    with pytest.raises(ValueError, match="hostname or IP"):
        RtuTcpGatewayConnection(host)


@pytest.mark.parametrize("host", ["bridge", "esp-01", "bridge."])
def test_single_label_lan_hostnames_are_accepted(host: str) -> None:
    connection = RtuTcpGatewayConnection(host)

    assert connection.host == host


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
    with pytest.raises(ValueError, match="Serial device path"):
        SerialGatewayConnection(port)


def test_serial_device_path_is_trimmed() -> None:
    connection = SerialGatewayConnection(" /dev/ttyACM0\n")

    assert connection.port == "/dev/ttyACM0"
    assert connection.unique_id == "/dev/ttyACM0"


@pytest.mark.parametrize("port", [0, -1, 65536, True, "5020"])
def test_invalid_network_port_is_rejected(port: object) -> None:
    with pytest.raises(ValueError, match="TCP port"):
        RtuTcpGatewayConnection("bridge.local", port)  # type: ignore[arg-type]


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
    "data",
    [
        {},
        {CONF_CONNECTION_TYPE: CONNECTION_SERIAL},
        {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: "bridge.local"},
        {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_NETWORK_PORT: 5020},
        {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_HOST: "bridge.local"},
        {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_NETWORK_PORT: 502},
    ],
)
def test_missing_required_fields_raise_value_error(data: dict[str, object]) -> None:
    with pytest.raises(ValueError, match="Missing gateway connection field"):
        gateway_connection_from_data(data)


def test_non_string_serial_device_is_rejected() -> None:
    with pytest.raises(ValueError, match="Serial device path"):
        gateway_connection_from_data({CONF_PORT: 5020})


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


def test_gateway_connection_from_user_input_rejects_unknown_type() -> None:
    with pytest.raises(ValueError, match="Unknown gateway connection type"):
        gateway_connection_from_user_input(
            {CONF_CONNECTION_TYPE: "unexpected", CONF_PORT: "/dev/ttyACM0"}
        )


def test_replace_connection_data_strips_stale_keys_and_preserves_other_data() -> None:
    original: dict[str, object] = {
        CONF_PORT: "/dev/ttyACM0",
        CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
        CONF_HOST: "old.local",
        CONF_NETWORK_PORT: 1502,
        CONF_MODBUS_TCP_PORT: 1502,
        "extra": "keep-me",
    }

    as_rtu = replace_connection_data(original, RtuTcpGatewayConnection("new.local", 5020))
    assert as_rtu == {
        CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
        CONF_HOST: "new.local",
        CONF_NETWORK_PORT: 5020,
        "extra": "keep-me",
    }
    assert CONF_PORT in original

    as_serial = replace_connection_data(as_rtu, SerialGatewayConnection("/dev/ttyACM1"))
    assert as_serial == {
        CONF_PORT: "/dev/ttyACM1",
        "extra": "keep-me",
    }
