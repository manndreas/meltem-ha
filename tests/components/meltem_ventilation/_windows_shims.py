"""Early pytest plugin providing minimal POSIX module shims on Windows.

Home Assistant imports ``fcntl`` and ``resource`` at startup, which do not
exist on Windows. Loading this plugin via ``addopts`` installs minimal
in-memory shims before ``pytest-homeassistant`` imports Home Assistant.
"""

from __future__ import annotations

import sys
import types
from collections.abc import Callable
from importlib.machinery import ModuleSpec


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


install_windows_posix_shims()
