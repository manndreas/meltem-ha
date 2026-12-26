"""Shared test helpers for config, options, and subentry flow tests."""

from __future__ import annotations

from collections.abc import Mapping
from types import SimpleNamespace
from typing import Any, Final

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigEntryState,
    ConfigFlowResult,
    SubentryFlowResult,
)
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from probatio.schema import Schema
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.new_units import NewUnitIssue, new_units_issue_id

PATCHES_BASE: Final = "custom_components.meltem_ventilation.flow_helpers"

type FlowResultLike = ConfigFlowResult | SubentryFlowResult


class CoordinatorDouble(SimpleNamespace):
    """Loaded coordinator test double exposing a real ``NewUnitIssue`` tracker."""

    new_unit_issue: NewUnitIssue


def flow_data(result: FlowResultLike) -> Mapping[str, Any]:
    """Return ``data`` from a flow result, asserting it is present."""

    data = result.get("data")
    assert data is not None, f"Flow result has no data: {result!r}"
    return data


def flow_schema(result: FlowResultLike) -> Schema:
    """Return ``data_schema`` from a flow result, asserting it is present."""

    schema = result.get("data_schema")
    assert schema is not None, f"Flow result has no data_schema: {result!r}"
    return schema


def flow_placeholders(result: FlowResultLike) -> Mapping[str, str]:
    """Return ``description_placeholders`` from a flow result, asserting it is present."""

    placeholders = result.get("description_placeholders")
    assert placeholders is not None, f"Flow result has no description_placeholders: {result!r}"
    return placeholders


def new_units_issue(hass: HomeAssistant, entry: ConfigEntry[Any]) -> ir.IssueEntry | None:
    """Return the new-units repair issue registered for ``entry``, if any."""

    return ir.async_get(hass).async_get_issue(DOMAIN, new_units_issue_id(entry.entry_id))


def attach_coordinator(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    *,
    new_unit_issue: NewUnitIssue | None = None,
    **methods: Any,
) -> CoordinatorDouble:
    """Mark ``entry`` loaded and attach a coordinator double offering ``methods``.

    Provides a real ``NewUnitIssue`` tracker by default (overridable via
    ``new_unit_issue``) because options and subentry flows sync it after
    gateway discovery.
    """

    entry.mock_state(hass, ConfigEntryState.LOADED)
    coordinator = CoordinatorDouble(
        new_unit_issue=(
            new_unit_issue if new_unit_issue is not None else NewUnitIssue(hass, entry.entry_id)
        ),
        **methods,
    )
    entry.runtime_data = SimpleNamespace(coordinator=coordinator)
    return coordinator
