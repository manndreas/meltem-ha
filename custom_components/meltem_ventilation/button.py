"""Button entities for the Meltem gateway."""

# Home Assistant types entity state as cached_property; like Home Assistant Core,
# these entities override it with plain properties computed from coordinator data.
# pyright: reportIncompatibleVariableOverride=false
from __future__ import annotations

from homeassistant.components.button import ButtonEntity, ButtonEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemGatewayBaseEntity
from .models import MeltemIntegrationConfigEntry

GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION = ButtonEntityDescription(
    key="gateway_reset_diagnostics",
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)

# Pressing a local diagnostic reset button performs no Modbus I/O.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem button entities."""

    coordinator = entry.runtime_data.coordinator
    async_add_entities([MeltemGatewayResetDiagnosticsButton(coordinator, entry.entry_id)])


class MeltemGatewayResetDiagnosticsButton(MeltemGatewayBaseEntity, ButtonEntity):
    """Reset the persisted cumulative communication counters of the gateway."""

    entity_description = GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, entry_id: str) -> None:
        super().__init__(entry_id, self.entity_description.key)
        self.coordinator = coordinator

    async def async_press(self) -> None:
        await self.coordinator.async_reset_cumulative_diagnostics()
