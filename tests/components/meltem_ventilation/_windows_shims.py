"""Early pytest plugin providing minimal POSIX module shims on Windows.

Home Assistant imports ``fcntl`` and ``resource`` at startup, which do not
exist on Windows. Loading this plugin via ``addopts`` installs minimal
in-memory shims before ``pytest-homeassistant`` imports Home Assistant.
"""

from __future__ import annotations

import sys
import types


class _FcntlModule(types.ModuleType):
    LOCK_SH: int = 1
    LOCK_EX: int = 2
    LOCK_NB: int = 4
    LOCK_UN: int = 8

    @staticmethod
    def flock(_fd: object, _operation: int) -> None:
        return None


class _ResourceModule(types.ModuleType):
    RLIMIT_NOFILE: int = 7

    @staticmethod
    def getrlimit(_resource: int) -> tuple[int, int]:
        return (8192, 8192)

    @staticmethod
    def setrlimit(_resource: int, _limits: tuple[int, int]) -> None:
        return None


def install_windows_posix_shims(*, platform: str = sys.platform) -> None:
    """Register fallback ``fcntl`` and ``resource`` modules on Windows if absent."""

    if platform != "win32":
        return
    if "fcntl" not in sys.modules:
        sys.modules["fcntl"] = _FcntlModule("fcntl")
    if "resource" not in sys.modules:
        sys.modules["resource"] = _ResourceModule("resource")


install_windows_posix_shims()
