"""Tests for the gateway button platform."""

from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.button import (
    GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION,
    MeltemGatewayResetDiagnosticsButton,
    async_setup_entry,
)
from custom_components.meltem_ventilation.const import DOMAIN

from .common import TEST_ENTRY_ID, mock_coordinator


async def test_setup_adds_disabled_diagnostic_reset_button_and_press_resets_counters(
    hass: HomeAssistant,
) -> None:
    coordinator = mock_coordinator()
    coordinator.async_reset_cumulative_diagnostics = AsyncMock()
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", entry_id=TEST_ENTRY_ID)
    entry.runtime_data = MagicMock(coordinator=coordinator)
    added: list[MeltemGatewayResetDiagnosticsButton] = []

    await async_setup_entry(hass, entry, lambda entities, **_kw: added.extend(entities))  # type: ignore[arg-type]

    assert len(added) == 1
    button = added[0]
    assert button.entity_description is GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION
    assert button.entity_category is EntityCategory.DIAGNOSTIC
    assert button.entity_registry_enabled_default is False
    assert button.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_gateway_reset_diagnostics"

    await button.async_press()
    coordinator.async_reset_cumulative_diagnostics.assert_awaited_once_with()
