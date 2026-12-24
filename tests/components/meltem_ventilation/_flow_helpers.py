"""Shared test helpers for config, options, and subentry flow tests."""

from __future__ import annotations

from collections.abc import Mapping
from types import SimpleNamespace
from typing import Any

from homeassistant.config_entries import (
    ConfigEntryState,
    ConfigFlowResult,
    SubentryFlowResult,
)
from homeassistant.core import HomeAssistant
from probatio.schema import Schema
from pytest_homeassistant.common import MockConfigEntry

PATCHES_BASE = "custom_components.meltem_ventilation.flow_helpers"


def flow_data(result: ConfigFlowResult) -> Mapping[str, Any]:
    data = result.get("data")
    assert data is not None
    return data


def flow_schema(result: ConfigFlowResult | SubentryFlowResult) -> Schema:
    schema = result.get("data_schema")
    assert schema is not None
    return schema


def flow_placeholders(result: ConfigFlowResult | SubentryFlowResult) -> Mapping[str, str]:
    placeholders = result.get("description_placeholders")
    assert placeholders is not None
    return placeholders


def attach_coordinator(
    hass: HomeAssistant, entry: MockConfigEntry, **methods: Any
) -> SimpleNamespace:
    """Mark ``entry`` loaded and give it a coordinator that offers only ``methods``."""

    entry.mock_state(hass, ConfigEntryState.LOADED)
    coordinator = SimpleNamespace(**methods)
    entry.runtime_data = SimpleNamespace(coordinator=coordinator)
    return coordinator
