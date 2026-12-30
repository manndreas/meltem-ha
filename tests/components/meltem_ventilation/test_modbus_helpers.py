"""Tests for modbus_helpers.py: link setup, discovery, probes, plausibility checks."""

from __future__ import annotations

import sys
from collections.abc import Mapping
from pathlib import Path
from unittest.mock import AsyncMock

import pytest
from modbus_connection import (
    IllegalDataAddressError,
    ModbusConnectionError,
    ModbusProtocolError,
    ModbusTimeoutError,
)
from modbus_connection.mock import MockModbusConnection, MockModbusUnit

from custom_components.meltem_ventilation import modbus_helpers as mh
from custom_components.meltem_ventilation.const import (
    BASE_SUPPORTED_ENTITY_KEYS,
    DATA_HEALTH_ENTITY_KEY,
    FIXED_TIMEOUT,
    NETWORK_TIMEOUT,
    PROFILE_METADATA,
    REGISTER_APP_SETUP_CODE,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_SUPPLY_AIR,
    REGISTER_GATEWAY_NODE_ADDRESS_1,
    REGISTER_GATEWAY_NUMBER_OF_NODES,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_PRODUCT_ID,
    REGISTER_VOC_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
    REQUEST_GAP_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.device import PolicyUnit
from custom_components.meltem_ventilation.device.components import Uint32Register
from custom_components.meltem_ventilation.device.transport import (
    ReadQuarantinedError,
    RequestOutcome,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    PLAUSIBLE_RANGES,
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    derive_balanced_airflow,
    detect_slave_details,
    discover_gateway_nodes,
    discover_serial_ports,
    is_connection_error,
    is_plausible,
    new_transport_policy,
    normalize_control_setting,
    normalize_external_input_setting,
    prepare_unit,
    read_gateway_node_count,
    resolve_preferred_port_path,
    supported_entity_keys_for_profile,
    translate_modbus_error,
)
from custom_components.meltem_ventilation.models import UnitProbeResult

from .common import read_events as _reads

_PORT = "/dev/ttyACM0"
# Product ID 116852 as a little-endian uint32.
_PRODUCT_ID_WORDS = [0xC874, 0x0001]
_CAPABILITY_REGISTERS = (
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_VOC_SUPPLY_AIR,
)


class _UnreadableDir:
    """Minimal Path-like directory double whose listings raise PermissionError."""

    def __init__(
        self,
        *,
        fail_patterns: frozenset[str] | None = None,
        delegate: Path | None = None,
    ) -> None:
        self._fail_patterns = fail_patterns
        self._delegate = delegate

    def is_dir(self) -> bool:
        return True

    def iterdir(self) -> list[Path]:
        raise PermissionError("permission denied")

    def glob(self, pattern: str) -> list[Path]:
        if self._fail_patterns is None or pattern in self._fail_patterns:
            raise PermissionError("permission denied")
        assert self._delegate is not None
        return list(self._delegate.glob(pattern))


def _patch_paths(
    monkeypatch: pytest.MonkeyPatch, redirects: Mapping[str, Path | _UnreadableDir]
) -> None:
    """Redirect hard-coded serial device paths inside ``modbus_helpers``."""

    real_path = Path

    def _redirect(raw: str | Path) -> Path | _UnreadableDir:
        if (target := redirects.get(str(raw))) is not None:
            return target
        return real_path(raw)

    monkeypatch.setattr(mh, "Path", _redirect)


def _unit_with_connect_timeout(monkeypatch: pytest.MonkeyPatch, unit_id: int) -> MockModbusUnit:
    """Return a disconnected mock unit whose link fails to open with a timeout."""

    link = MockModbusConnection()
    monkeypatch.setattr(link, "_connect_client", AsyncMock(side_effect=ModbusTimeoutError("open")))
    return link.for_unit(unit_id)


@pytest.fixture(name="gateway")
def gateway_fixture() -> MockModbusUnit:
    return MockModbusConnection().for_unit(1)


@pytest.fixture(name="unit")
def unit_fixture() -> MockModbusUnit:
    return MockModbusConnection().for_unit(4)


async def _discover(gateway: MockModbusUnit) -> list[int]:
    return await discover_gateway_nodes(gateway, _PORT, start=2, end=16)


# ---------------------------------------------------------------------------
#  Error classification and translation
# ---------------------------------------------------------------------------


class TestErrorTranslation:
    def test_is_connection_error_classifies_link_and_connect_failures(
        self, unit: MockModbusUnit
    ) -> None:
        assert is_connection_error(ModbusConnectionError("gone"), None)
        assert not is_connection_error(ModbusTimeoutError("silent"), None)

        # MockModbusUnit starts disconnected until its first request opens the link.
        assert not unit.connected
        assert is_connection_error(ModbusTimeoutError("connect"), unit)
        assert not is_connection_error(ModbusProtocolError("garbled"), unit)

    async def test_timeout_on_connected_unit_is_not_a_connection_error(
        self, unit: MockModbusUnit
    ) -> None:
        await unit.read_holding_registers(REGISTER_PRODUCT_ID, 2)
        assert unit.connected
        assert not is_connection_error(ModbusTimeoutError("silent"), unit)

    def test_translate_modbus_error_selects_subclass_and_messages(
        self, unit: MockModbusUnit
    ) -> None:
        quarantined = translate_modbus_error(
            ReadQuarantinedError("paused"),
            unit,
            quarantined_message="custom paused",
        )
        assert type(quarantined) is MeltemReadQuarantinedError
        assert str(quarantined) == "custom paused"

        default_quarantined = translate_modbus_error(ReadQuarantinedError("paused"), unit)
        assert type(default_quarantined) is MeltemReadQuarantinedError
        assert str(default_quarantined) == "paused"

        disconnected = translate_modbus_error(
            ModbusTimeoutError("connect"),
            unit,
            connection_message="custom connect",
        )
        assert type(disconnected) is MeltemConnectionError
        assert str(disconnected) == "custom connect"

        default_conn = translate_modbus_error(ModbusConnectionError("dropped"), None)
        assert type(default_conn) is MeltemConnectionError
        assert str(default_conn) == "dropped"

        generic = translate_modbus_error(
            IllegalDataAddressError(),
            None,
            modbus_message="custom modbus",
        )
        assert type(generic) is MeltemModbusError
        assert str(generic) == "custom modbus"

        default_generic = translate_modbus_error(ModbusProtocolError("garbled"), None)
        assert type(default_generic) is MeltemModbusError
        assert str(default_generic) == "garbled"


# ---------------------------------------------------------------------------
#  Serial port resolution and discovery
# ---------------------------------------------------------------------------


class TestResolvePreferredPortPath:
    def test_by_id_path_returned_unchanged(self, monkeypatch: pytest.MonkeyPatch) -> None:
        def _unexpected_path(raw: str | Path) -> Path:
            raise AssertionError(f"Unexpected filesystem lookup for {raw!r}")

        monkeypatch.setattr(mh, "Path", _unexpected_path)
        path = "/dev/serial/by-id/usb-test-device"
        assert resolve_preferred_port_path(path) == path

    def test_returns_original_when_no_serial_dir(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        _patch_paths(monkeypatch, {"/dev/serial/by-id": tmp_path / "missing"})
        assert resolve_preferred_port_path(_PORT) == _PORT

    def test_returns_original_when_port_does_not_exist(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        serial_dir = tmp_path / "dev" / "serial" / "by-id"
        serial_dir.mkdir(parents=True)
        _patch_paths(
            monkeypatch,
            {"/dev/serial/by-id": serial_dir, "/dev/ttyACM9": tmp_path / "dev" / "ttyACM9"},
        )
        assert resolve_preferred_port_path("/dev/ttyACM9") == "/dev/ttyACM9"

    def test_returns_original_when_iterdir_raises_oserror(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        real_device = tmp_path / "dev" / "ttyACM0"
        real_device.parent.mkdir(parents=True)
        real_device.touch()
        _patch_paths(
            monkeypatch,
            {"/dev/serial/by-id": _UnreadableDir(), "/dev/ttyACM0": real_device},
        )
        assert resolve_preferred_port_path("/dev/ttyACM0") == "/dev/ttyACM0"

    @pytest.mark.skipif(
        sys.platform == "win32",
        reason="creating symlinks requires elevated rights on Windows",
    )
    def test_resolves_symlink_to_by_id(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        serial_dir = tmp_path / "dev" / "serial" / "by-id"
        serial_dir.mkdir(parents=True)
        real_device = tmp_path / "dev" / "ttyACM0"
        real_device.touch()
        link = serial_dir / "usb-test-device"
        link.symlink_to(real_device)

        _patch_paths(
            monkeypatch,
            {"/dev/serial/by-id": serial_dir, "/dev/ttyACM0": real_device},
        )
        assert resolve_preferred_port_path("/dev/ttyACM0") == str(link)

    def test_skips_non_matching_and_broken_by_id_entries(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        serial_dir = tmp_path / "dev" / "serial" / "by-id"
        serial_dir.mkdir(parents=True)
        real_device = tmp_path / "dev" / "ttyACM0"
        other_device = tmp_path / "dev" / "ttyACM1"
        real_device.touch()
        other_device.touch()
        # Sorted order visits the broken and non-matching entries before the match.
        broken = serial_dir / "usb-a-broken"
        non_matching = serial_dir / "usb-b-other"
        matching = serial_dir / "usb-c-match"
        for entry in (broken, non_matching, matching):
            entry.touch()

        real_resolve = Path.resolve
        resolved_real = real_device.resolve(strict=True)
        resolved_other = other_device.resolve(strict=True)

        def _selective_resolve(self: Path, strict: bool = False) -> Path:
            if self == broken:
                raise OSError("broken symlink")
            if self == non_matching:
                return resolved_other
            if self == matching:
                return resolved_real
            return real_resolve(self, strict=strict)

        _patch_paths(
            monkeypatch,
            {"/dev/serial/by-id": serial_dir, "/dev/ttyACM0": real_device},
        )
        monkeypatch.setattr(Path, "resolve", _selective_resolve)

        assert resolve_preferred_port_path("/dev/ttyACM0") == str(matching)

        matching.unlink()
        assert resolve_preferred_port_path("/dev/ttyACM0") == "/dev/ttyACM0"


class TestDiscoverSerialPorts:
    @pytest.mark.skipif(
        sys.platform == "win32",
        reason="creating symlinks requires elevated rights on Windows",
    )
    def test_prefers_by_id_links_deduplicates_dev_nodes_and_skips_broken_links(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        dev_dir = tmp_path / "dev"
        by_id_dir = dev_dir / "serial" / "by-id"
        by_id_dir.mkdir(parents=True)
        acm0 = dev_dir / "ttyACM0"
        usb0 = dev_dir / "ttyUSB0"
        cu0 = dev_dir / "cu.usbmodem1"
        unrelated = dev_dir / "ttyS0"
        for device in (acm0, usb0, cu0, unrelated):
            device.touch()
        by_id_link = by_id_dir / "usb-Honeywell_Modbus"
        by_id_link.symlink_to(acm0)
        (by_id_dir / "usb-broken").symlink_to(dev_dir / "missing")
        (dev_dir / "ttyUSB9").symlink_to(dev_dir / "missing-usb")

        _patch_paths(monkeypatch, {"/dev/serial/by-id": by_id_dir, "/dev": dev_dir})
        assert discover_serial_ports() == [str(by_id_link), str(usb0), str(cu0)]

    def test_handles_missing_and_unreadable_directories(
        self, tmp_path: Path, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        missing = tmp_path / "nope"
        _patch_paths(monkeypatch, {"/dev/serial/by-id": missing, "/dev": missing})
        assert discover_serial_ports() == []

        _patch_paths(
            monkeypatch,
            {"/dev/serial/by-id": _UnreadableDir(), "/dev": _UnreadableDir()},
        )
        assert discover_serial_ports() == []

        dev_dir = tmp_path / "dev"
        dev_dir.mkdir()
        (dev_dir / "ttyACM0").touch()
        usb0 = dev_dir / "ttyUSB0"
        usb0.touch()
        partial_dev = _UnreadableDir(fail_patterns=frozenset({"ttyACM*"}), delegate=dev_dir)
        _patch_paths(
            monkeypatch,
            {"/dev/serial/by-id": _UnreadableDir(), "/dev": partial_dev},
        )
        assert discover_serial_ports() == [str(usb0)]


# ---------------------------------------------------------------------------
#  Link parameters and unit preparation
# ---------------------------------------------------------------------------


class TestLinkSetup:
    def test_prepared_unit_asks_for_the_gateway_timing(self, unit: MockModbusUnit) -> None:
        prepared = prepare_unit(unit, 4, new_transport_policy())

        assert isinstance(prepared, PolicyUnit)
        assert prepared.unit_id == 4
        assert unit.message_spacing == REQUEST_GAP_SECONDS
        assert unit.required_timeout == FIXED_TIMEOUT

    async def test_prepared_unit_forwards_custom_timing_and_policy_callbacks(
        self, unit: MockModbusUnit
    ) -> None:
        outcomes: list[RequestOutcome] = []
        policy = new_transport_policy(timeout=NETWORK_TIMEOUT, on_request=outcomes.append)
        prepared = prepare_unit(unit, 7, policy, message_spacing=0.25, timeout=NETWORK_TIMEOUT)

        assert isinstance(prepared, PolicyUnit)
        assert prepared.unit_id == 7
        assert unit.message_spacing == 0.25
        assert unit.required_timeout == NETWORK_TIMEOUT

        await prepared.read_holding_registers(REGISTER_PRODUCT_ID, 2)
        assert outcomes == ["success"]

    def test_network_timeout_scales_the_quiet_window(self) -> None:
        assert new_transport_policy()._link_quiet_seconds == 10.0
        assert new_transport_policy(timeout=NETWORK_TIMEOUT)._link_quiet_seconds == 20.0


# ---------------------------------------------------------------------------
#  Gateway discovery
# ---------------------------------------------------------------------------


class TestReadGatewayNodeCount:
    async def test_returns_the_node_count(self, gateway: MockModbusUnit) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 3

        assert await read_gateway_node_count(gateway) == 3

    async def test_a_dead_link_is_a_connection_error(self, gateway: MockModbusUnit) -> None:
        gateway.fail_requests(ModbusConnectionError("no port"))

        with pytest.raises(MeltemConnectionError):
            await read_gateway_node_count(gateway)

    async def test_a_silent_gateway_is_a_modbus_error(self, gateway: MockModbusUnit) -> None:
        gateway.fail_requests(ModbusTimeoutError("silent"))

        with pytest.raises(MeltemModbusError) as err:
            await read_gateway_node_count(gateway)

        assert type(err.value) is MeltemModbusError

    async def test_connect_timeout_is_a_connection_error(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        gateway = _unit_with_connect_timeout(monkeypatch, 1)

        with pytest.raises(MeltemConnectionError):
            await read_gateway_node_count(gateway)

    async def test_quarantined_read_raises_quarantined_error(self, gateway: MockModbusUnit) -> None:
        gateway.fail_requests(ReadQuarantinedError("paused"))

        with pytest.raises(MeltemReadQuarantinedError):
            await read_gateway_node_count(gateway)


class TestDiscoverGatewayNodes:
    @pytest.mark.parametrize(
        ("addresses", "expected"),
        [
            pytest.param([3, 2, 4, 5, 7, 6], [3, 2, 4, 5, 7, 6], id="gateway-order"),
            pytest.param(
                [0, 1, 2, 16, 17, 5, 5],
                [2, 16, 5],
                id="zero-boundaries-out-of-range-and-duplicates",
            ),
        ],
    )
    async def test_reads_the_bridge_registers(
        self, gateway: MockModbusUnit, addresses: list[int], expected: list[int]
    ) -> None:
        gateway.holding.update(
            {
                REGISTER_GATEWAY_NUMBER_OF_NODES: len(addresses),
                REGISTER_GATEWAY_NODE_ADDRESS_1: addresses,
            }
        )

        assert await _discover(gateway) == expected
        assert _reads(gateway) == [
            (REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
            (REGISTER_GATEWAY_NODE_ADDRESS_1, len(addresses)),
        ]

    async def test_caps_the_address_list_at_32_nodes(self, gateway: MockModbusUnit) -> None:
        gateway.holding.update(
            {
                REGISTER_GATEWAY_NUMBER_OF_NODES: 99,
                REGISTER_GATEWAY_NODE_ADDRESS_1: [2, *([0] * 31), 3],
            }
        )

        assert await _discover(gateway) == [2]
        assert _reads(gateway) == [
            (REGISTER_GATEWAY_NUMBER_OF_NODES, 1),
            (REGISTER_GATEWAY_NODE_ADDRESS_1, 32),
        ]

    async def test_no_configured_nodes_yields_no_units(self, gateway: MockModbusUnit) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 0

        assert await _discover(gateway) == []
        assert _reads(gateway) == [(REGISTER_GATEWAY_NUMBER_OF_NODES, 1)]

    async def test_a_silent_gateway_yields_no_units(self, gateway: MockModbusUnit) -> None:
        gateway.fail_requests(ModbusTimeoutError("silent"))

        assert await _discover(gateway) == []

    async def test_connection_timeout_is_a_connection_error(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        gateway = _unit_with_connect_timeout(monkeypatch, 1)

        with pytest.raises(MeltemConnectionError, match=_PORT):
            await _discover(gateway)

    async def test_an_unreadable_address_list_yields_no_units(
        self, gateway: MockModbusUnit
    ) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 2
        gateway.fail_read(REGISTER_GATEWAY_NODE_ADDRESS_1, IllegalDataAddressError())

        assert await _discover(gateway) == []

    @pytest.mark.parametrize(
        "register",
        [
            pytest.param(REGISTER_GATEWAY_NUMBER_OF_NODES, id="node-count"),
            pytest.param(REGISTER_GATEWAY_NODE_ADDRESS_1, id="address-list"),
        ],
    )
    async def test_a_dead_link_is_raised(self, gateway: MockModbusUnit, register: int) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 2
        gateway.fail_read(register, ModbusConnectionError("no port"))

        with pytest.raises(MeltemConnectionError, match=_PORT):
            await _discover(gateway)

    @pytest.mark.parametrize(
        ("register", "error", "expected_what"),
        [
            (REGISTER_GATEWAY_NUMBER_OF_NODES, ModbusTimeoutError("silent"), "node count"),
            (REGISTER_GATEWAY_NODE_ADDRESS_1, IllegalDataAddressError(), "node address list"),
        ],
    )
    async def test_strict_discovery_raises_instead_of_reporting_no_units(
        self, gateway: MockModbusUnit, register: int, error: Exception, expected_what: str
    ) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 2
        gateway.fail_read(register, error)

        with pytest.raises(MeltemModbusError, match=expected_what) as err:
            await discover_gateway_nodes(gateway, _PORT, start=2, end=16, strict=True)

        assert type(err.value) is MeltemModbusError

    async def test_strict_discovery_still_reports_a_gateway_without_units(
        self, gateway: MockModbusUnit
    ) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 0

        assert await discover_gateway_nodes(gateway, _PORT, start=2, end=16, strict=True) == []

    @pytest.mark.parametrize("strict", [False, True])
    @pytest.mark.parametrize(
        "register", [REGISTER_GATEWAY_NUMBER_OF_NODES, REGISTER_GATEWAY_NODE_ADDRESS_1]
    )
    async def test_quarantined_discovery_raises_quarantined_error(
        self, gateway: MockModbusUnit, strict: bool, register: int
    ) -> None:
        gateway.holding[REGISTER_GATEWAY_NUMBER_OF_NODES] = 2
        gateway.fail_read(register, ReadQuarantinedError("paused"))

        with pytest.raises(MeltemReadQuarantinedError, match=f"{_PORT}.*paused"):
            await discover_gateway_nodes(gateway, _PORT, start=2, end=16, strict=strict)


# ---------------------------------------------------------------------------
#  Setup probe
# ---------------------------------------------------------------------------


class TestDetectSlaveDetails:
    @pytest.fixture(autouse=True, name="sleep_mock")
    def _sleep_mock_fixture(self, monkeypatch: pytest.MonkeyPatch) -> AsyncMock:
        mock = AsyncMock()
        monkeypatch.setattr(mh, "async_sleep", mock)
        return mock

    async def test_detects_voc_profile_from_sensor_reads(self, unit: MockModbusUnit) -> None:
        unit.holding.update(
            {
                REGISTER_PRODUCT_ID: _PRODUCT_ID_WORDS,
                REGISTER_APP_SETUP_CODE: [0x0001, 0x0000],
                REGISTER_HUMIDITY_EXTRACT_AIR: 45,
                REGISTER_CO2_EXTRACT_AIR: 800,
                REGISTER_CO2_SUPPLY_AIR: 850,
                REGISTER_VOC_EXTRACT_AIR: 100,
                REGISTER_HUMIDITY_SUPPLY_AIR: 48,
                REGISTER_VOC_SUPPLY_AIR: 120,
            }
        )

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            profile="fc_voc",
            preview="R-Code R000001 | ID 116852 | App: M-WRG-II (VMD-22RPS44) | VOC",
            product_id=116852,
            app_setup_code="R000001",
        )
        assert _reads(unit) == [
            (REGISTER_PRODUCT_ID, 2),
            (REGISTER_HUMIDITY_EXTRACT_AIR, 1),
            (REGISTER_HUMIDITY_SUPPLY_AIR, 1),
            (REGISTER_CO2_EXTRACT_AIR, 1),
            (REGISTER_VOC_SUPPLY_AIR, 1),
            (REGISTER_APP_SETUP_CODE, 2),
        ]

    async def test_detects_plain_profile_when_capabilities_are_missing(
        self, unit: MockModbusUnit
    ) -> None:
        unit.holding[REGISTER_PRODUCT_ID] = _PRODUCT_ID_WORDS
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            "plain",
            "ID 116852 | App: M-WRG-II (VMD-22RPS44) | basic",
            116852,
            is_ghost_node=True,
        )

    async def test_app_only_sensor_registers_do_not_decide_the_profile(
        self, unit: MockModbusUnit
    ) -> None:
        # 41008 and 41012 come from the app's register map only (docs/dev/MELTEM.md).
        unit.holding.update({REGISTER_CO2_SUPPLY_AIR: 850, REGISTER_VOC_EXTRACT_AIR: 0})
        unit.fail_read(REGISTER_PRODUCT_ID, IllegalDataAddressError())
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())

        assert await detect_slave_details(unit) == UnitProbeResult(
            "plain", "basic", is_ghost_node=True
        )
        read_addresses = {address for address, _count in _reads(unit)}
        assert REGISTER_CO2_SUPPLY_AIR not in read_addresses
        assert REGISTER_VOC_EXTRACT_AIR not in read_addresses

    async def test_an_unreadable_app_setup_code_does_not_fail_profile_detection(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock
    ) -> None:
        unit.holding[REGISTER_PRODUCT_ID] = _PRODUCT_ID_WORDS
        unit.fail_read(REGISTER_APP_SETUP_CODE, IllegalDataAddressError())
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            "plain", "ID 116852 | App: M-WRG-II (VMD-22RPS44) | basic", 116852
        )
        assert _reads(unit).count((REGISTER_APP_SETUP_CODE, 2)) == 1
        sleep_mock.assert_not_awaited()

    async def test_app_setup_code_timeout_does_not_fail_profile_detection(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock
    ) -> None:
        unit.holding[REGISTER_PRODUCT_ID] = _PRODUCT_ID_WORDS
        unit.fail_read(REGISTER_APP_SETUP_CODE, ModbusTimeoutError("code timeout"))
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            "plain", "ID 116852 | App: M-WRG-II (VMD-22RPS44) | basic", 116852
        )
        assert _reads(unit).count((REGISTER_APP_SETUP_CODE, 2)) == 2
        sleep_mock.assert_awaited_once_with(TRANSPORT_READ_RECOVERY_SECONDS)

    async def test_app_setup_code_recovers_after_single_timeout(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock
    ) -> None:
        unit.holding.update(
            {
                REGISTER_PRODUCT_ID: _PRODUCT_ID_WORDS,
                REGISTER_APP_SETUP_CODE: [0x0001, 0x0000],
            }
        )
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())
        unit.fail_read(REGISTER_APP_SETUP_CODE, ModbusTimeoutError("code timeout"))
        sleep_mock.side_effect = lambda _seconds: unit.fail_read(REGISTER_APP_SETUP_CODE, None)

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            "plain",
            "R-Code R000001 | ID 116852 | App: M-WRG-II (VMD-22RPS44) | basic",
            product_id=116852,
            app_setup_code="R000001",
        )
        assert _reads(unit).count((REGISTER_APP_SETUP_CODE, 2)) == 2
        sleep_mock.assert_awaited_once_with(TRANSPORT_READ_RECOVERY_SECONDS)

    @pytest.mark.parametrize(
        ("product_id", "preview"),
        [
            (116819, "ID 116819 | App: M-WRG (VMD-22RES22) | basic"),
            (116852, "ID 116852 | App: M-WRG-II (VMD-22RPS44) | basic"),
            (123456, "ID 123456 | basic"),
        ],
    )
    async def test_product_catalog_only_adds_a_preview(
        self, unit: MockModbusUnit, product_id: int, preview: str
    ) -> None:
        unit.holding[REGISTER_PRODUCT_ID] = [product_id & 0xFFFF, product_id >> 16]
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())

        assert await detect_slave_details(unit) == UnitProbeResult(
            "plain", preview, product_id, is_ghost_node=True
        )

    async def test_implausible_values_do_not_count_as_capabilities(
        self, unit: MockModbusUnit
    ) -> None:
        unit.holding.update(
            {
                REGISTER_HUMIDITY_EXTRACT_AIR: 0xFFFF,
                REGISTER_HUMIDITY_SUPPLY_AIR: 0xFFFF,
                REGISTER_CO2_EXTRACT_AIR: 0,
                REGISTER_VOC_SUPPLY_AIR: 0xFFFF,
            }
        )
        unit.fail_read(REGISTER_PRODUCT_ID, IllegalDataAddressError())

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult("plain", "basic", is_ghost_node=True)

    @pytest.mark.parametrize(
        ("register", "sentinel"),
        [
            (REGISTER_HUMIDITY_EXTRACT_AIR, 239),
            (REGISTER_CO2_EXTRACT_AIR, 32767),
            (REGISTER_VOC_SUPPLY_AIR, 32767),
        ],
    )
    async def test_air_quality_sensor_sentinels_do_not_suggest_a_profile(
        self, unit: MockModbusUnit, register: int, sentinel: int
    ) -> None:
        unit.holding[register] = sentinel
        unit.fail_read(REGISTER_PRODUCT_ID, IllegalDataAddressError())
        for capability_register in _CAPABILITY_REGISTERS:
            if capability_register != register:
                unit.fail_read(capability_register, IllegalDataAddressError())

        assert await detect_slave_details(unit) == UnitProbeResult(
            "plain", "basic", is_ghost_node=True
        )

    async def test_a_silent_unit_is_probed_as_plain(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock
    ) -> None:
        unit.fail_requests(ModbusTimeoutError("silent"))

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult("plain", "basic")
        # The remaining probes would only time out as well.
        assert _reads(unit) == [(REGISTER_PRODUCT_ID, 2)]
        sleep_mock.assert_not_awaited()

    @pytest.mark.parametrize(
        "error",
        [
            pytest.param(ModbusTimeoutError("lost"), id="lost-reply"),
            pytest.param(ModbusProtocolError("bad CRC"), id="garbled-reply"),
            pytest.param(ReadQuarantinedError("paused"), id="recovery-pause"),
        ],
    )
    async def test_one_failed_read_of_an_answering_unit_is_read_again_after_the_pause(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock, error: Exception
    ) -> None:
        unit.holding.update(
            {
                REGISTER_PRODUCT_ID: _PRODUCT_ID_WORDS,
                REGISTER_HUMIDITY_EXTRACT_AIR: 45,
                REGISTER_HUMIDITY_SUPPLY_AIR: 48,
                REGISTER_CO2_EXTRACT_AIR: 800,
                REGISTER_APP_SETUP_CODE: [0x0001, 0x0000],
            }
        )
        unit.fail_read(REGISTER_VOC_SUPPLY_AIR, IllegalDataAddressError())
        # Fail CO2 transiently so recovery directly promotes the profile from -F to -FC.
        unit.fail_read(REGISTER_CO2_EXTRACT_AIR, error)
        sleep_mock.side_effect = lambda _seconds: unit.fail_read(REGISTER_CO2_EXTRACT_AIR, None)

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            profile="fc",
            preview="R-Code R000001 | ID 116852 | App: M-WRG-II (VMD-22RPS44) | CO2",
            product_id=116852,
            app_setup_code="R000001",
        )
        sleep_mock.assert_awaited_once_with(TRANSPORT_READ_RECOVERY_SECONDS)
        assert _reads(unit).count((REGISTER_CO2_EXTRACT_AIR, 1)) == 2

    @pytest.mark.parametrize(
        "error",
        [
            pytest.param(ModbusTimeoutError("gone"), id="lost-replies"),
            pytest.param(ModbusProtocolError("bad CRC"), id="garbled-replies"),
        ],
    )
    async def test_a_unit_that_stops_answering_is_given_up_after_one_retry(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock, error: Exception
    ) -> None:
        unit.holding[REGISTER_PRODUCT_ID] = _PRODUCT_ID_WORDS
        unit.fail_read(REGISTER_HUMIDITY_EXTRACT_AIR, error)

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            "plain", "ID 116852 | App: M-WRG-II (VMD-22RPS44) | basic", 116852
        )
        sleep_mock.assert_awaited_once_with(TRANSPORT_READ_RECOVERY_SECONDS)
        assert _reads(unit) == [
            (REGISTER_PRODUCT_ID, 2),
            (REGISTER_HUMIDITY_EXTRACT_AIR, 1),
            (REGISTER_HUMIDITY_EXTRACT_AIR, 1),
        ]

    @pytest.mark.parametrize(
        "humidity_register",
        [
            pytest.param(REGISTER_HUMIDITY_EXTRACT_AIR, id="extract-humidity"),
            pytest.param(REGISTER_HUMIDITY_SUPPLY_AIR, id="supply-humidity"),
        ],
    )
    async def test_detects_humidity_profile_from_either_humidity_sensor(
        self, unit: MockModbusUnit, humidity_register: int
    ) -> None:
        unit.holding[REGISTER_PRODUCT_ID] = _PRODUCT_ID_WORDS
        unit.holding[humidity_register] = 52
        for register in _CAPABILITY_REGISTERS:
            if register != humidity_register:
                unit.fail_read(register, IllegalDataAddressError())
        unit.fail_read(REGISTER_APP_SETUP_CODE, IllegalDataAddressError())

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            profile="f",
            preview="ID 116852 | App: M-WRG-II (VMD-22RPS44) | humidity",
            product_id=116852,
            app_setup_code=None,
        )

    @pytest.mark.parametrize(
        "error",
        [
            pytest.param(ModbusProtocolError("bad CRC"), id="garbled-first-reply"),
            pytest.param(ReadQuarantinedError("paused"), id="quarantined-first-read"),
        ],
    )
    async def test_first_read_protocol_or_quarantine_error_retries_after_pause(
        self, unit: MockModbusUnit, sleep_mock: AsyncMock, error: Exception
    ) -> None:
        unit.holding.update(
            {
                REGISTER_PRODUCT_ID: _PRODUCT_ID_WORDS,
                REGISTER_HUMIDITY_EXTRACT_AIR: 45,
                REGISTER_APP_SETUP_CODE: [0x0002, 0x0000],
            }
        )
        for register in (
            REGISTER_HUMIDITY_SUPPLY_AIR,
            REGISTER_CO2_EXTRACT_AIR,
            REGISTER_VOC_SUPPLY_AIR,
        ):
            unit.fail_read(register, IllegalDataAddressError())
        unit.fail_read(REGISTER_PRODUCT_ID, error)
        sleep_mock.side_effect = lambda _seconds: unit.fail_read(REGISTER_PRODUCT_ID, None)

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult(
            profile="f",
            preview="R-Code R000002 | ID 116852 | App: M-WRG-II (VMD-22RPS44) | humidity",
            product_id=116852,
            app_setup_code="R000002",
        )
        sleep_mock.assert_awaited_once_with(TRANSPORT_READ_RECOVERY_SECONDS)
        assert _reads(unit).count((REGISTER_PRODUCT_ID, 2)) == 2

    async def test_a_connect_timeout_is_a_connection_error(
        self, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        unit = _unit_with_connect_timeout(monkeypatch, 4)

        with pytest.raises(MeltemConnectionError):
            await detect_slave_details(unit)

    async def test_a_dead_link_is_raised(self, unit: MockModbusUnit) -> None:
        unit.fail_requests(ModbusConnectionError("no port"))

        with pytest.raises(MeltemConnectionError):
            await detect_slave_details(unit)

    async def test_probe_skips_none_component_values(
        self, unit: MockModbusUnit, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(Uint32Register, "async_update", AsyncMock(return_value=None))
        for register in _CAPABILITY_REGISTERS:
            unit.fail_read(register, IllegalDataAddressError())

        result = await detect_slave_details(unit)

        assert result == UnitProbeResult("plain", "basic", product_id=None, app_setup_code=None)
        assert _reads(unit) == [(register, 1) for register in _CAPABILITY_REGISTERS]


# ---------------------------------------------------------------------------
#  Pure helpers
# ---------------------------------------------------------------------------


class TestDeriveBalancedAirflow:
    @pytest.mark.parametrize(
        ("extract", "supply", "expected"),
        [
            pytest.param(30, 30, 30, id="equal"),
            pytest.param(30, 31, 30, id="within-1-even-round"),
            pytest.param(31, 30, 30, id="within-1-symmetric"),
            pytest.param(31, 32, 32, id="within-1-odd-round"),
            pytest.param(30, 32, None, id="diverging-by-2-supply-higher"),
            pytest.param(32, 30, None, id="diverging-by-2-extract-higher"),
            pytest.param(30, None, 30, id="supply-missing"),
            pytest.param(None, 45, 45, id="extract-missing"),
            pytest.param(None, None, None, id="both-missing"),
        ],
    )
    def test_balanced_airflow(
        self, extract: int | None, supply: int | None, expected: int | None
    ) -> None:
        assert derive_balanced_airflow(extract, supply) == expected


class TestSettingNormalization:
    @pytest.mark.parametrize(
        ("setting_key", "raw", "expected"),
        [
            pytest.param("humidity_starting_point", 10, 40, id="humidity-start-clamp-low"),
            pytest.param("humidity_starting_point", 62, 62, id="humidity-start-step-1"),
            pytest.param("humidity_starting_point", 95, 80, id="humidity-start-clamp-high"),
            pytest.param("humidity_min_level", -10, 0, id="humidity-min-clamp-low"),
            pytest.param("humidity_min_level", 14, 10, id="humidity-min-round-down"),
            pytest.param("humidity_min_level", 15, 20, id="humidity-min-round-half-up"),
            pytest.param("humidity_max_level", 5, 10, id="humidity-max-clamp-low"),
            pytest.param("humidity_max_level", 120, 100, id="humidity-max-clamp-high"),
            pytest.param("co2_starting_point", 400, 500, id="co2-start-clamp-low"),
            pytest.param("co2_starting_point", 850, 850, id="co2-start-in-range"),
            pytest.param("co2_starting_point", 2000, 1200, id="co2-start-clamp-high"),
            pytest.param("co2_min_level", 26, 30, id="co2-min-round-up"),
            pytest.param("co2_max_level", 94, 90, id="co2-max-round-down"),
        ],
    )
    def test_normalize_control_setting_clamps_and_steps(
        self, setting_key: str, raw: int, expected: int
    ) -> None:
        assert normalize_control_setting(setting_key, raw) == expected

    def test_normalize_control_setting_rejects_unknown_key(self) -> None:
        with pytest.raises(MeltemModbusError, match="Unsupported control setting"):
            normalize_control_setting("unknown_setting", 50)

    @pytest.mark.parametrize(
        ("setting_key", "raw", "expected"),
        [
            pytest.param("external_input_level", 3, 10, id="ext-level-clamp-low"),
            pytest.param("external_input_level", 44, 40, id="ext-level-round-down"),
            pytest.param("external_input_level", 45, 50, id="ext-level-round-half-up"),
            pytest.param("external_input_level", 150, 100, id="ext-level-clamp-high"),
            pytest.param("external_input_on_delay", -5, 0, id="ext-on-delay-clamp-low"),
            pytest.param("external_input_on_delay", 12, 12, id="ext-on-delay-step-1"),
            pytest.param("external_input_on_delay", 250, 240, id="ext-on-delay-clamp-high"),
            pytest.param("external_input_run_on", -1, 0, id="ext-run-on-clamp-low"),
            pytest.param("external_input_run_on", 300, 240, id="ext-run-on-clamp-high"),
        ],
    )
    def test_normalize_external_input_setting_clamps_and_steps(
        self, setting_key: str, raw: int, expected: int
    ) -> None:
        assert normalize_external_input_setting(setting_key, raw) == expected

    def test_normalize_external_input_setting_rejects_unknown_key(self) -> None:
        with pytest.raises(MeltemModbusError, match="Unknown external input setting"):
            normalize_external_input_setting("unknown_setting", 50)


class TestPlausibilityChecks:
    _EXPECTED_RANGES = (
        ("humidity_extract_air", 0, 100),
        ("humidity_supply_air", 0, 100),
        ("co2_extract_air", 250, 10000),
        ("co2_supply_air", 250, 10000),
        ("voc_extract_air", 0, 10000),
        ("voc_supply_air", 0, 10000),
    )

    def test_covers_all_plausible_range_keys(self) -> None:
        assert set(PLAUSIBLE_RANGES) == {key for key, _, _ in self._EXPECTED_RANGES}

    @pytest.mark.parametrize(("key", "minimum", "maximum"), _EXPECTED_RANGES)
    def test_only_values_in_the_sensor_range_are_plausible(
        self, key: str, minimum: int, maximum: int
    ) -> None:
        assert not is_plausible(key, None)
        assert not is_plausible(key, minimum - 1)
        assert is_plausible(key, minimum)
        assert is_plausible(key, maximum)
        assert not is_plausible(key, maximum + 1)


class TestSupportedEntityKeysForProfile:
    def test_s_plain_gets_only_the_base_keys(self) -> None:
        keys = supported_entity_keys_for_profile("s_plain")

        assert keys == sorted(BASE_SUPPORTED_ENTITY_KEYS)
        assert "operation_mode" in keys
        assert "time_program" in keys
        assert "keypad_key4_supply_airflow" not in keys
        assert "outdoor_air_temperature" not in keys
        assert "extract_air_temperature" not in keys

    def test_ii_plain_adds_ii_only_device_setting_keys(self) -> None:
        keys = set(supported_entity_keys_for_profile("ii_plain"))

        assert keys == BASE_SUPPORTED_ENTITY_KEYS | {
            "keypad_key4_extract_airflow",
            "keypad_key4_supply_airflow",
            "mode_led_on_time",
            "night_ventilation_duration",
            "status_led_on_time",
        }

    def test_richer_profiles_progressively_add_capability_keys(self) -> None:
        plain = set(supported_entity_keys_for_profile("ii_plain"))
        humidity = set(supported_entity_keys_for_profile("ii_f"))
        co2 = set(supported_entity_keys_for_profile("ii_fc"))
        voc = set(supported_entity_keys_for_profile("ii_fc_voc"))

        assert plain < humidity < co2 < voc
        assert {
            "humidity_extract_air",
            "humidity_starting_point",
            "temperature_program_airflow",
            "temperature_program_min_supply_temp",
            "temperature_program_max_supply_temp",
        } <= (humidity - plain)
        assert {"co2_extract_air", "co2_starting_point"} <= (co2 - humidity)
        assert {
            "co2_supply_air",
            "voc_extract_air",
            "voc_supply_air",
            "two_sensor_voc_enabled",
            "two_sensor_voc_threshold",
            "two_sensor_voc_min_supply_airflow",
            "two_sensor_voc_delay",
        } == (voc - co2)

        for profile in PROFILE_METADATA:
            keys = supported_entity_keys_for_profile(profile)
            assert keys == sorted(keys)
            assert DATA_HEALTH_ENTITY_KEY not in keys

    def test_unknown_profile_falls_back_to_base_keys(self) -> None:
        assert supported_entity_keys_for_profile("unknown_profile") == sorted(
            BASE_SUPPORTED_ENTITY_KEYS
        )
