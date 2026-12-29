"""Button entities for the Meltem gateway."""

from __future__ import annotations

from homeassistant.components.button import ButtonEntity, ButtonEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import Unauthorized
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

    async def _async_require_admin_if_user(self) -> None:
        """Require an admin user for interactive calls while allowing automations/system calls."""

        context = self._context
        if context is None or context.user_id is None:
            return
        auth = getattr(self.hass, "auth", None)
        user = await auth.async_get_user(context.user_id) if auth is not None else None
        if user is None or getattr(user, "is_admin", False) is not True:
            raise Unauthorized(context=context, entity_id=self.entity_id)

    async def async_press(self) -> None:
        await self._async_require_admin_if_user()
        await self.coordinator.async_reset_cumulative_diagnostics()
