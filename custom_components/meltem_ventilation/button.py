"""Button entities for the Meltem gateway."""

from __future__ import annotations

from collections.abc import Callable
from typing import Protocol

from homeassistant.components.button import ButtonEntity, ButtonEntityDescription
from homeassistant.const import EntityCategory
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .coordinator import MeltemDataUpdateCoordinator
from .entity import MeltemGatewayBaseEntity
from .models import MeltemIntegrationConfigEntry

__all__ = [
    "GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION",
    "PARALLEL_UPDATES",
    "MeltemGatewayResetDiagnosticsButton",
    "async_setup_entry",
]

GATEWAY_RESET_DIAGNOSTICS_DESCRIPTION = ButtonEntityDescription(
    key="gateway_reset_diagnostics",
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)

# Pressing a local diagnostic reset button performs no Modbus I/O.
PARALLEL_UPDATES = 0


class _CachedStateDescriptor(Protocol):
    """Minimal protocol for reading ``ButtonEntity.state`` without populating the cache."""

    func: Callable[[ButtonEntity], str | None]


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
        self._last_authorized_state: str | None = None
        self._rejected_state: str | None = None
        self._authorized_context: Context | None = None

    def _raw_button_state(self) -> str | None:
        """Read ButtonEntity's timestamp without caching into instance ``__dict__``."""

        descriptor: _CachedStateDescriptor = ButtonEntity.__dict__["state"]
        raw = descriptor.func(self)
        return raw if isinstance(raw, str) else None

    def _is_unauthorized_user_write(self) -> bool:
        """Return True when an interactive user context has not yet passed admin auth."""

        return (
            self._context is not None
            and self._context.user_id is not None
            and self._context is not self._authorized_context
        )

    def _pin_authorized_state(self) -> None:
        """Pin ``ButtonEntity.state``'s cached_property slot to the last authorized timestamp."""

        self.__dict__["state"] = self._last_authorized_state

    async def async_internal_added_to_hass(self) -> None:
        await super().async_internal_added_to_hass()
        self._rejected_state = None
        self._last_authorized_state = self._raw_button_state()
        self.__dict__.pop("state", None)

    @callback
    def _async_write_ha_state(self) -> None:
        """Defer state writes for interactive user contexts until admin auth succeeds."""

        if self._is_unauthorized_user_write():
            self._pin_authorized_state()
            return
        raw_state = self._raw_button_state()
        if raw_state is not None and raw_state == self._rejected_state:
            self._pin_authorized_state()
        else:
            self._last_authorized_state = raw_state
            self.__dict__.pop("state", None)
        super()._async_write_ha_state()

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
        try:
            await self._async_require_admin_if_user()
        except Unauthorized:
            self._rejected_state = self._raw_button_state()
            self._pin_authorized_state()
            raise
        raw_state = self._raw_button_state()
        was_rejected = self._rejected_state is not None and self._rejected_state == raw_state
        self._rejected_state = None
        self._last_authorized_state = raw_state
        self.__dict__.pop("state", None)
        context = self._context
        if (
            self.hass is not None
            and self.entity_id is not None
            and ((context is not None and context.user_id is not None) or was_rejected)
        ):
            self._authorized_context = context
            try:
                super()._async_write_ha_state()
            finally:
                self._authorized_context = None
        await self.coordinator.async_reset_cumulative_diagnostics()
