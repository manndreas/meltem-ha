"""Shared test helpers for gateway and developer tool tests."""

from __future__ import annotations

from collections.abc import AsyncIterator, Callable
from contextlib import AbstractAsyncContextManager, asynccontextmanager

from modbus_connection.mock import MockModbusConnection

__all__ = ["fake_open_link", "raise_error"]


def fake_open_link(
    link: MockModbusConnection,
    *,
    opened_ports: list[str] | None = None,
) -> Callable[..., AbstractAsyncContextManager[MockModbusConnection]]:
    """Return an async context manager factory yielding ``link``."""

    @asynccontextmanager
    async def _open(port: str, **_kwargs: object) -> AsyncIterator[MockModbusConnection]:
        if opened_ports is not None:
            opened_ports.append(port)
        yield link

    return _open


def raise_error(error: BaseException) -> None:
    """Raise ``error`` immediately (for use inside lambdas)."""

    raise error
