"""Early pytest plugin providing Windows workarounds for the whole test suite.

Home Assistant imports ``fcntl`` and ``resource`` at startup, which do not
exist on Windows. Loading this plugin via ``addopts`` installs minimal
in-memory shims before ``pytest-homeassistant`` imports Home Assistant, and
lets the event loop's loopback ``socketpair`` through the harness's socket
guard in every test package.
"""

from __future__ import annotations

import socket
import sys
import threading
import types
from collections.abc import Callable
from importlib.machinery import ModuleSpec
from typing import Any


class _ShimModule(types.ModuleType):
    """In-memory shim module with valid import spec and package metadata."""

    def __init__(self, name: str, doc: str | None = None) -> None:
        super().__init__(name, doc)
        spec = ModuleSpec(name, loader=None)
        self.__spec__ = spec
        self.__package__ = spec.parent


class _FcntlModule(_ShimModule):
    LOCK_SH: int
    LOCK_EX: int
    LOCK_NB: int
    LOCK_UN: int
    flock: Callable[[object, int], None]

    def __init__(self, name: str = "fcntl", doc: str | None = None) -> None:
        super().__init__(name, doc)
        self.LOCK_SH = 1
        self.LOCK_EX = 2
        self.LOCK_NB = 4
        self.LOCK_UN = 8

        def flock(fd: object, operation: int, /) -> None:
            return None

        self.flock = flock


class _ResourceModule(_ShimModule):
    RLIMIT_NOFILE: int
    getrlimit: Callable[[int], tuple[int, int]]
    setrlimit: Callable[[int, tuple[int, int]], None]

    def __init__(self, name: str = "resource", doc: str | None = None) -> None:
        super().__init__(name, doc)
        self.RLIMIT_NOFILE = 7

        def getrlimit(resource: int, /) -> tuple[int, int]:
            return (8192, 8192)

        def setrlimit(resource: int, limits: tuple[int, int], /) -> None:
            return None

        self.getrlimit = getrlimit
        self.setrlimit = setrlimit


def install_windows_posix_shims(*, platform: str | None = None) -> None:
    """Register fallback ``fcntl`` and ``resource`` modules on Windows if absent."""

    active_platform = sys.platform if platform is None else platform
    if active_platform != "win32":
        return
    if "fcntl" not in sys.modules:
        sys.modules["fcntl"] = _FcntlModule("fcntl")
    if "resource" not in sys.modules:
        sys.modules["resource"] = _ResourceModule("resource")


def install_windows_socketpair_shim(*, platform: str | None = None) -> None:
    """Let ``socket.socketpair`` bypass the harness's socket guard on Windows.

    The proactor event loop creates an AF_INET socketpair, which the guard
    blocks. Only that loopback pair is let through; Linux uses a pipe there,
    so CI runs with the plain guard.
    """

    active_platform = sys.platform if platform is None else platform
    if active_platform != "win32":
        return
    # Captured before any test disables sockets, so this is the unguarded class.
    real_socket = socket.socket
    real_socketpair = socket.socketpair
    lock = threading.Lock()

    def _loopback_socketpair(*args: Any, **kwargs: Any) -> tuple[socket.socket, socket.socket]:
        with lock:
            guarded_socket = socket.socket
            setattr(socket, "socket", real_socket)
            try:
                return real_socketpair(*args, **kwargs)
            finally:
                setattr(socket, "socket", guarded_socket)

    socket.socketpair = _loopback_socketpair


install_windows_posix_shims()
install_windows_socketpair_shim()
