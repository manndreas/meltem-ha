"""Reusable Home Assistant custom-integration deployment engine (stdlib-only)."""

from __future__ import annotations

from .cli import main
from .models import (
    DeployConfig,
    DeployConfigError,
    DeployPlan,
    DeployRuntimeError,
    DeploySpec,
    FileDiff,
    HaApiConfig,
    HaInstanceInfo,
    RemoteState,
    SourcePayload,
    SshConfig,
    Transport,
)

__all__ = [
    "DeployConfig",
    "DeployConfigError",
    "DeployPlan",
    "DeployRuntimeError",
    "DeploySpec",
    "FileDiff",
    "HaApiConfig",
    "HaInstanceInfo",
    "RemoteState",
    "SourcePayload",
    "SshConfig",
    "Transport",
    "main",
]
