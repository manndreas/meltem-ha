"""Shared entity helpers for Meltem entities."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from typing import Any

from homeassistant.const import Platform
from homeassistant.core import Context, HomeAssistant, callback
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers.device_registry import DeviceInfo
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback
from homeassistant.helpers.typing import Undefined
from homeassistant.helpers.update_coordinator import CoordinatorEntity

from .const import (
    GATEWAY_NAME,
    GATEWAY_REQUIRED_ROOM_ENTITY,
    INTEGRATION_NAME,
    OPTIONAL_ROOM_ENTITY_KEYS,
    product_metadata,
    profile_label,
)
from .coordinator import MeltemDataUpdateCoordinator
from .identifiers import (
    gateway_entity_unique_id,
    gateway_identifiers,
    room_entity_unique_id,
    room_identifiers,
)
from .models import (
    EMPTY_ROOM_STATE,
    RoomConfig,
    RoomState,
)
from .models import room_has_entity as room_has_entity
from .platforms import ENTITY_PLATFORM_BY_KEY, GATEWAY_ENTITY_PLATFORM_BY_KEY

__all__ = [
    "MeltemEntity",
    "MeltemGatewayBaseEntity",
    "MeltemGatewayEntity",
    "MeltemLocalDiagnosticEntity",
    "MeltemRoomDiagnosticEntity",
    "async_add_room_entities",
    "async_require_admin_user",
    "gateway_device_info",
    "gateway_entity_platforms",
    "gateway_has_entity",
    "room_entity_platforms",
    "room_has_entity",
]


@callback
def async_add_room_entities(
    coordinator: MeltemDataUpdateCoordinator,
    async_add_entities: AddConfigEntryEntitiesCallback,
    entities_of: Callable[[RoomConfig], Iterable[Entity]],
) -> None:
    """Add the entities of every unit to the config subentry the unit is stored in."""

    for room in coordinator.rooms:
        if entities := list(entities_of(room)):
            async_add_entities(entities, config_subentry_id=room.subentry_id)


async def async_require_admin_user(
    hass: HomeAssistant,
    context: Context | None,
    *,
    entity_id: str | None = None,
) -> None:
    """Require an admin user for interactive calls while allowing automations/system calls."""

    if context is None or context.user_id is None:
        return
    auth = getattr(hass, "auth", None)
    user = await auth.async_get_user(context.user_id) if auth is not None else None
    if (
        user is None
        or getattr(user, "is_admin", False) is not True
        or getattr(user, "is_active", True) is not True
    ):
        raise Unauthorized(context=context, entity_id=entity_id)


def gateway_device_info(entry_id: str, gateway_mac: str | None = None) -> DeviceInfo:
    """Return the device of the gateway that all units of one entry hang off."""

    info = DeviceInfo(
        identifiers=gateway_identifiers(entry_id),
        manufacturer="Meltem",
        model="M-WRG-GW",
        name=GATEWAY_NAME,
    )
    if gateway_mac is not None:
        info.connections = {(dr.CONNECTION_NETWORK_MAC, gateway_mac)}
    return info


def room_entity_platforms(room: RoomConfig) -> dict[str, Platform]:
    """Return the platform of every entity one room has."""

    return {
        key: platform
        for key, platform in ENTITY_PLATFORM_BY_KEY.items()
        if room_has_entity(room, key)
    }


def gateway_has_entity(rooms: Iterable[RoomConfig], entity_key: str) -> bool:
    """Return whether a gateway entity exists for the configured units."""

    required = GATEWAY_REQUIRED_ROOM_ENTITY.get(entity_key)
    if required is not None:
        return any(room_has_entity(room, required) for room in rooms)
    return entity_key in GATEWAY_ENTITY_PLATFORM_BY_KEY


def gateway_entity_platforms(rooms: Iterable[RoomConfig]) -> dict[str, Platform]:
    """Return the platform of every gateway entity the configured units support."""

    room_list = tuple(rooms)
    return {
        key: platform
        for key, platform in GATEWAY_ENTITY_PLATFORM_BY_KEY.items()
        if gateway_has_entity(room_list, key)
    }


class MeltemLocalDiagnosticEntity(Entity):
    """Refresh time-dependent diagnostics locally, including during outages."""

    coordinator: MeltemDataUpdateCoordinator

    @property
    def available(self) -> bool:
        return True

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        # One shared timer for all these entities instead of one per entity.
        self.async_on_remove(
            self.coordinator.async_add_diagnostic_listener(self.async_write_ha_state)
        )


class MeltemGatewayBaseEntity(Entity):
    """Base entity attached to the Meltem gateway device."""

    _attr_has_entity_name = True
    _attr_should_poll = False

    def __init__(self, entry_id: str, key: str, *args: Any, **kwargs: Any) -> None:
        super().__init__(*args, **kwargs)
        self._attr_unique_id = gateway_entity_unique_id(entry_id, key)
        self._attr_translation_key = key
        self._attr_device_info = gateway_device_info(entry_id)


class MeltemGatewayEntity(
    MeltemLocalDiagnosticEntity,
    MeltemGatewayBaseEntity,
    CoordinatorEntity[MeltemDataUpdateCoordinator],
):
    """Gateway entities driven by coordinator updates and the local refresh timer."""

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, entry_id: str, key: str) -> None:
        super().__init__(entry_id, key, coordinator)


class MeltemEntity(CoordinatorEntity[MeltemDataUpdateCoordinator]):
    """Base entity for all Meltem room entities.

    Every room discovered during setup becomes one HA device, and every entity
    attaches to its room's device through this base class.
    """

    _attr_has_entity_name = True
    _requires_fresh_read_group = True
    _requires_room_available = True
    _extra_read_groups: tuple[str, ...] = ()

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        object_key: str,
    ) -> None:
        super().__init__(coordinator)
        self.room = room
        self._entity_key = object_key
        self._attr_unique_id = room_entity_unique_id(coordinator.entry_id, room.key, object_key)
        self._attr_translation_key = object_key
        self._hw_version = str(room.product_id) if room.product_id is not None else None
        self._exported_versions: tuple[str | None, str | None] = (None, None)

    @property
    def device_info(self) -> DeviceInfo:
        product = product_metadata(self.room.product_id)
        info = DeviceInfo(
            identifiers=room_identifiers(self.room),
            manufacturer="Meltem",
            model=profile_label(self.room.profile),
            model_id=product.model_id if product is not None else None,
            name=(
                self.room.name
                if self.room.name_is_device_name
                else f"{INTEGRATION_NAME} {self.room.name}"
            ),
            hw_version=self._hw_version,
        )
        # Software version comes from the hourly hours read; leave it unset
        # until known so reloads preserve the persisted device-registry value.
        if (sw_version := self._sw_version) is not None:
            info.sw_version = sw_version
        if (gateway_device_id := self.coordinator.gateway_device_id) is not None:
            info.via_device_id = gateway_device_id
        return info

    @property
    def room_state(self) -> RoomState:
        return self.coordinator.safe_data.get(self.room.key, EMPTY_ROOM_STATE)

    @property
    def _sw_version(self) -> str | None:
        sw_version = self.room_state.software_version
        return str(sw_version) if sw_version is not None else None

    @property
    def available(self) -> bool:
        if not super().available:
            return False
        if self._requires_room_available and not self.coordinator.room_available(self.room.key):
            return False
        if not self._requires_fresh_read_group:
            return True
        read_group = self.coordinator.read_group_for_entity(self._entity_key)
        if read_group is not None and not self.coordinator.read_group_available(
            self.room.key, read_group
        ):
            return False
        return all(
            self.coordinator.read_group_available(self.room.key, group)
            for group in self._extra_read_groups
        )

    @callback
    def _handle_coordinator_update(self) -> None:
        # A read job of another unit leaves this unit's values unchanged.
        if not self.coordinator.room_updated(self.room.key):
            return
        self._async_update_device_registry_versions()
        super()._handle_coordinator_update()

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        if self._entity_key in OPTIONAL_ROOM_ENTITY_KEYS:
            self.coordinator.set_optional_room_entity_enabled(self.room.key, self._entity_key, True)
            self.async_on_remove(
                lambda: self.coordinator.set_optional_room_entity_enabled(
                    self.room.key, self._entity_key, False
                )
            )

    @callback
    def _async_update_device_registry_versions(self) -> None:
        """Push late-discovered version fields into the device registry."""

        sw_version, hw_version = versions = (self._sw_version, self._hw_version)
        # Checked first, since every entity of a unit runs this on every update of the unit.
        if versions == self._exported_versions or self.hass is None:
            return
        device = self.device_entry
        if device is None:
            return

        self._exported_versions = versions
        sw_changed = sw_version is not None and sw_version != getattr(device, "sw_version", None)
        hw_changed = hw_version is not None and hw_version != getattr(device, "hw_version", None)
        if not sw_changed and not hw_changed:
            return
        dr.async_get(self.hass).async_update_device(
            device.id,
            sw_version=sw_version if sw_changed else Undefined,
            hw_version=hw_version if hw_changed else Undefined,
        )

    async def _async_require_admin_if_user(self) -> None:
        """Require an admin user for interactive writes while allowing automations/system calls."""

        await async_require_admin_user(self.hass, self._context, entity_id=self.entity_id)


class MeltemRoomDiagnosticEntity(MeltemLocalDiagnosticEntity, MeltemEntity):
    """Keep one room's local diagnostics visible when its data goes stale."""
