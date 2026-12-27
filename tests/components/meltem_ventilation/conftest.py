"""Shared fixtures for Meltem Modbus tests."""

from __future__ import annotations

import socket
import sys
import threading
from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from modbus_connection.mock import MockModbusConnection, MockModbusUnit
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import CONF_PORT, DOMAIN
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.units import unit_subentry_data

from .common import TEST_PORT, TEST_STABLE_PORT

if sys.platform == "win32":
    # The proactor event loop creates an AF_INET socketpair, which the harness's
    # socket guard blocks. Only that loopback pair is let through; Linux uses a
    # pipe there, so CI runs with the plain guard.
    _real_socket = socket.socket
    _real_socketpair = socket.socketpair
    _socketpair_lock = threading.Lock()

    def _loopback_socketpair(*args: Any, **kwargs: Any) -> tuple[socket.socket, socket.socket]:
        with _socketpair_lock:
            guarded_socket = socket.socket
            setattr(socket, "socket", _real_socket)
            try:
                return _real_socketpair(*args, **kwargs)
            finally:
                setattr(socket, "socket", guarded_socket)

    socket.socketpair = _loopback_socketpair


@pytest.fixture(name="skip_settle_delays")
def skip_settle_delays_fixture() -> Iterator[None]:
    """Skip post-write settle and read-spacing delays in coordinator tests."""

    with patch("custom_components.meltem_ventilation.coordinator.async_sleep", new=AsyncMock()):
        yield


@pytest.fixture(name="clock")
def clock_fixture(monkeypatch: pytest.MonkeyPatch) -> SimpleNamespace:
    """Provide a controllable monotonic clock for coordinator, gateway-read, and overlay tests."""

    # Exact integer baseline avoids IEEE-754 rounding drift on boundary checks
    # such as ``(start + ROOM_SILENT_AFTER_SECONDS) - start > ROOM_SILENT_AFTER_SECONDS``.
    clock = SimpleNamespace(now=1000.0)
    fake_time = SimpleNamespace(monotonic=lambda: clock.now)
    for module in (
        "coordinator",
        "cumulative_diagnostics",
        "device.transport",
        "frontend._widget_common",
        "frontend.widgets_maintenance",
        "gateway_reads",
        "modbus_client",
        "overlay",
        "read_health",
        "thermal_energy",
        "write_confirmation",
    ):
        monkeypatch.setattr(f"custom_components.meltem_ventilation.{module}.time", fake_time)
    return clock


@pytest.fixture(name="gateway_link")
def gateway_link_fixture() -> Iterator[MockModbusConnection]:
    """Serve flow temporary units from memory instead of a serial port."""

    connection = MockModbusConnection()

    @asynccontextmanager
    async def _temporary_unit(
        hass: Any, params: Any, unit_id: int
    ) -> AsyncIterator[MockModbusUnit]:
        yield connection.for_unit(unit_id)

    with patch(
        "custom_components.meltem_ventilation.flow_helpers.async_get_temporary_unit",
        new=_temporary_unit,
    ):
        yield connection


@pytest.fixture(name="entry")
def entry_fixture(hass: HomeAssistant) -> MockConfigEntry:
    """Return a current v2.2 single-unit Meltem config entry added to ``hass``."""

    entry = MockConfigEntry(
        domain=DOMAIN,
        title="Meltem",
        data={CONF_PORT: TEST_STABLE_PORT},
        options={},
        subentries_data=[
            unit_subentry_data(
                {
                    "key": "unit_1",
                    "name": "Unit 1",
                    "slave": 2,
                    "profile": "ii_plain",
                    "preview": "ID 2 | basic",
                }
            )
        ],
        version=2,
        minor_version=2,
        source="user",
    )
    entry.add_to_hass(hass)
    return entry


@pytest.fixture(name="sleeps")
def sleeps_fixture(monkeypatch: pytest.MonkeyPatch) -> list[float]:
    """Record transport pause durations without actually sleeping."""

    sleeps: list[float] = []

    async def _sleep(seconds: float) -> None:
        sleeps.append(seconds)

    monkeypatch.setattr("custom_components.meltem_ventilation.device.transport.async_sleep", _sleep)
    return sleeps


@pytest.fixture(name="link")
def link_fixture(sleeps: list[float]) -> MockModbusConnection:
    """Return an in-memory Modbus link with transport pauses stubbed."""

    return MockModbusConnection()


@pytest.fixture(name="client")
def client_fixture(link: MockModbusConnection) -> Iterator[MeltemModbusClient]:
    """Yield a ``MeltemModbusClient`` bound to ``link`` and shut it down on teardown."""

    client = MeltemModbusClient(link.for_unit, port=TEST_PORT)
    try:
        yield client
    finally:
        client.shutdown()
