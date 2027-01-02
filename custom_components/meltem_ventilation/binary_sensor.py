"""Binary sensor entities for Meltem units.

The binary sensors are primarily status/diagnostic flags exposed by the unit
or the RF link behind the gateway.
"""

from __future__ import annotations

from collections.abc import Callable, Mapping
from dataclasses import dataclass
from operator import attrgetter

from homeassistant.components.binary_sensor import (
    BinarySensorDeviceClass,
    BinarySensorEntity,
    BinarySensorEntityDescription,
)
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.entity_platform import AddConfigEntryEntitiesCallback

from .const import DATA_HEALTH_ENTITY_KEY, READ_GROUP_ENTITY_KEYS
from .coordinator import MeltemDataUpdateCoordinator
from .entity import (
    MeltemEntity,
    MeltemGatewayEntity,
    MeltemRoomDiagnosticEntity,
    async_add_room_entities,
    room_has_entity,
)
from .environment import dehumidification_possible
from .models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
    gateway_connected,
)

__all__ = [
    "BINARY_SENSOR_DESCRIPTIONS",
    "DATA_HEALTH_DESCRIPTION",
    "FILTER_CHECK_RECOMMENDED_DESCRIPTION",
    "GATEWAY_CONNECTIVITY_DESCRIPTION",
    "PARALLEL_UPDATES",
    "ROOM_CONNECTIVITY_DESCRIPTION",
    "MeltemBinarySensorDescription",
    "MeltemBinarySensorEntity",
    "MeltemDataHealthBinarySensor",
    "MeltemFilterCheckRecommendedBinarySensor",
    "MeltemGatewayConnectivitySensor",
    "MeltemRoomConnectivitySensor",
    "async_setup_entry",
]


@dataclass(frozen=True, kw_only=True)
class MeltemBinarySensorDescription(BinarySensorEntityDescription):
    """Describe a Meltem binary sensor."""

    value_fn: Callable[[RoomState], bool | None] | None = None
    extra_read_groups: tuple[str, ...] = ()
    requires_room_available: bool = True


BINARY_SENSOR_DESCRIPTIONS: tuple[MeltemBinarySensorDescription, ...] = (
    MeltemBinarySensorDescription(
        key="error_status",
        device_class=BinarySensorDeviceClass.PROBLEM,
    ),
    MeltemBinarySensorDescription(
        key="frost_protection_active",
    ),
    MeltemBinarySensorDescription(
        key="filter_change_due",
        device_class=BinarySensorDeviceClass.PROBLEM,
        entity_category=EntityCategory.DIAGNOSTIC,
    ),
    MeltemBinarySensorDescription(
        key="dehumidification_possible",
        entity_registry_enabled_default=False,
        extra_read_groups=("temperature",),
        value_fn=lambda state: dehumidification_possible(
            state.absolute_humidity_extract_air,
            state.absolute_humidity_supply_air,
        ),
    ),
    MeltemBinarySensorDescription(
        key="rf_comm_status",
        device_class=BinarySensorDeviceClass.PROBLEM,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        requires_room_available=False,
    ),
    MeltemBinarySensorDescription(
        key="device_fault",
        device_class=BinarySensorDeviceClass.PROBLEM,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        requires_room_available=False,
    ),
    MeltemBinarySensorDescription(
        key="value_error_status",
        device_class=BinarySensorDeviceClass.PROBLEM,
        entity_category=EntityCategory.DIAGNOSTIC,
        entity_registry_enabled_default=False,
        requires_room_available=False,
    ),
)


GATEWAY_CONNECTIVITY_DESCRIPTION = BinarySensorEntityDescription(
    key="gateway_connectivity",
    device_class=BinarySensorDeviceClass.CONNECTIVITY,
    entity_category=EntityCategory.DIAGNOSTIC,
)


ROOM_CONNECTIVITY_DESCRIPTION = BinarySensorEntityDescription(
    key="connectivity",
    device_class=BinarySensorDeviceClass.CONNECTIVITY,
    entity_category=EntityCategory.DIAGNOSTIC,
)


DATA_HEALTH_DESCRIPTION = BinarySensorEntityDescription(
    key=DATA_HEALTH_ENTITY_KEY,
    device_class=BinarySensorDeviceClass.PROBLEM,
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=False,
)


FILTER_CHECK_RECOMMENDED_DESCRIPTION = BinarySensorEntityDescription(
    key="filter_check_recommended",
    entity_category=EntityCategory.DIAGNOSTIC,
    entity_registry_enabled_default=True,
)


# The coordinator serializes all gateway access itself.
PARALLEL_UPDATES = 0


async def async_setup_entry(
    hass: HomeAssistant,
    entry: MeltemIntegrationConfigEntry,
    async_add_entities: AddConfigEntryEntitiesCallback,
) -> None:
    """Set up Meltem binary sensor entities."""

    coordinator = entry.runtime_data.coordinator

    async_add_entities([MeltemGatewayConnectivitySensor(coordinator, entry.entry_id)])

    def entities_of(room: RoomConfig) -> list[BinarySensorEntity]:
        entities: list[BinarySensorEntity] = [
            MeltemBinarySensorEntity(coordinator, room, description)
            for description in BINARY_SENSOR_DESCRIPTIONS
            if room_has_entity(room, description.key)
        ]
        if room_has_entity(room, DATA_HEALTH_DESCRIPTION.key):
            entities.append(MeltemDataHealthBinarySensor(coordinator, room))
        if room_has_entity(room, FILTER_CHECK_RECOMMENDED_DESCRIPTION.key):
            entities.append(MeltemFilterCheckRecommendedBinarySensor(coordinator, room))
        if room_has_entity(room, ROOM_CONNECTIVITY_DESCRIPTION.key):
            entities.append(MeltemRoomConnectivitySensor(coordinator, room))
        return entities

    async_add_room_entities(coordinator, async_add_entities, entities_of)


class MeltemGatewayConnectivitySensor(MeltemGatewayEntity, BinarySensorEntity):
    """Report recent gateway responses independently of individual units."""

    entity_description = GATEWAY_CONNECTIVITY_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, entry_id: str) -> None:
        super().__init__(coordinator, entry_id, self.entity_description.key)

    @property
    def is_on(self) -> bool | None:
        return gateway_connected(self.coordinator.client.transport_diagnostics())


class MeltemRoomConnectivitySensor(MeltemRoomDiagnosticEntity, BinarySensorEntity):
    """Expose unit availability without hiding the disconnected state."""

    entity_description = ROOM_CONNECTIVITY_DESCRIPTION

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)

    @property
    def is_on(self) -> bool | None:
        return self.coordinator.room_connectivity(self.room.key)


class MeltemBinarySensorEntity(MeltemEntity, BinarySensorEntity):
    """Representation of one Meltem binary sensor."""

    entity_description: MeltemBinarySensorDescription

    def __init__(
        self,
        coordinator: MeltemDataUpdateCoordinator,
        room: RoomConfig,
        description: MeltemBinarySensorDescription,
    ) -> None:
        super().__init__(coordinator, room, description.key)
        self.entity_description = description
        self._requires_room_available = description.requires_room_available
        self._extra_read_groups = description.extra_read_groups
        self._value_fn: Callable[[RoomState], bool | None] = description.value_fn or attrgetter(
            description.key
        )

    @property
    def is_on(self) -> bool | None:
        return self._value_fn(self.room_state)


def _freeze_attribute_value(value: object) -> object:
    """Convert nested mappings and sequences into immutable, comparable tuples."""

    if isinstance(value, Mapping):
        return tuple((key, _freeze_attribute_value(item)) for key, item in sorted(value.items()))
    if isinstance(value, (list, tuple)):
        return tuple(_freeze_attribute_value(item) for item in value)
    return value


def _data_health_signature(
    is_on: bool | None,
    attributes: Mapping[str, object],
) -> tuple[bool | None, tuple[tuple[str, bool, bool, object, object, object], ...], object]:
    """Return the non-timestamp health signature that merits a state write.

    Home Assistant's recorder inserts a ``states`` row for every
    ``EVENT_STATE_CHANGED`` even when only ``_unrecorded_attributes`` changed.
    Ignoring pure timestamp advances during steady-state healthy polling keeps
    the recorder free of thousands of redundant ``off`` rows per day while
    still reporting startup, staleness, failure, recovery, and write changes
    immediately.
    """

    groups: list[tuple[str, bool, bool, object, object, object]] = []
    for group_key, value in sorted(attributes.items()):
        if group_key == "writes":
            continue
        if isinstance(value, Mapping):
            groups.append(
                (
                    group_key,
                    value.get("last_attempt") is not None,
                    value.get("last_successful_read") is not None,
                    value.get("consecutive_failures"),
                    value.get("last_error"),
                    value.get("stale"),
                )
            )
        else:
            groups.append((group_key, False, False, None, None, _freeze_attribute_value(value)))
    return (is_on, tuple(groups), _freeze_attribute_value(attributes.get("writes")))


class MeltemDataHealthBinarySensor(MeltemRoomDiagnosticEntity, BinarySensorEntity):
    """Report stale read groups and expose their last outcomes."""

    entity_description = DATA_HEALTH_DESCRIPTION
    # The timestamps change on every poll and would bloat the recorder.
    _unrecorded_attributes = frozenset({*READ_GROUP_ENTITY_KEYS, "writes"})

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)
        self._last_health_signature: object | None = None
        self._cached_snapshot: tuple[bool | None, Mapping[str, object]] | None = None

    async def async_added_to_hass(self) -> None:
        # Register the change-gated refresh instead of unconditional writes so
        # routine 10 s ticks and healthy polls do not fire redundant state changes.
        await MeltemEntity.async_added_to_hass(self)
        self.async_on_remove(
            self.coordinator.async_add_diagnostic_listener(self._async_refresh_if_changed)
        )

    @callback
    def _async_write_ha_state(self) -> None:
        if self._cached_snapshot is not None:
            super()._async_write_ha_state()
            return
        snapshot = (
            self.coordinator.data_health_stale(self.room.key),
            self.coordinator.data_health_attributes(self.room.key),
        )
        self._cached_snapshot = snapshot
        try:
            super()._async_write_ha_state()
        finally:
            self._cached_snapshot = None
        self._last_health_signature = _data_health_signature(*snapshot)

    @callback
    def _async_refresh_if_changed(self) -> None:
        snapshot = (
            self.coordinator.data_health_stale(self.room.key),
            self.coordinator.data_health_attributes(self.room.key),
        )
        signature = _data_health_signature(*snapshot)
        if signature == self._last_health_signature:
            return
        self._cached_snapshot = snapshot
        try:
            self.async_write_ha_state()
        finally:
            self._cached_snapshot = None
        self._last_health_signature = signature

    @callback
    def _handle_coordinator_update(self) -> None:
        if not self.coordinator.room_updated(self.room.key):
            return
        self._async_update_device_registry_versions()
        self._async_refresh_if_changed()

    @property
    def is_on(self) -> bool | None:
        if self._cached_snapshot is not None:
            return self._cached_snapshot[0]
        return self.coordinator.data_health_stale(self.room.key)

    @property
    def extra_state_attributes(self) -> Mapping[str, object]:
        if self._cached_snapshot is not None:
            return self._cached_snapshot[1]
        return self.coordinator.data_health_attributes(self.room.key)


class MeltemFilterCheckRecommendedBinarySensor(MeltemEntity, BinarySensorEntity):
    """Recommend an intermediate filter inspection before the annual reset."""

    entity_description = FILTER_CHECK_RECOMMENDED_DESCRIPTION
    _unrecorded_attributes = frozenset({"acknowledged", "threshold_days", "heating_season_hint"})

    def __init__(self, coordinator: MeltemDataUpdateCoordinator, room: RoomConfig) -> None:
        super().__init__(coordinator, room, self.entity_description.key)

    async def async_added_to_hass(self) -> None:
        await super().async_added_to_hass()
        self.async_on_remove(
            self.coordinator.async_add_filter_maintenance_listener(self._handle_filter_update)
        )

    @callback
    def _handle_filter_update(self) -> None:
        self.async_write_ha_state()

    @property
    def is_on(self) -> bool | None:
        return self.coordinator.filter_check_recommended(self.room.key)

    @property
    def extra_state_attributes(self) -> Mapping[str, object]:
        threshold_days = self.coordinator.filter_check_config().effective_threshold_days
        store = self.coordinator.filter_maintenance
        current_days = (
            self.room_state.days_until_filter_change
            if self.coordinator.last_update_success
            and self.coordinator.room_available(self.room.key)
            and self.coordinator.read_group_available(self.room.key, "filter")
            else None
        )
        acknowledged = (
            store.is_check_acknowledged(
                self.room.key,
                threshold_days=threshold_days,
                current_days=current_days,
            )
            if store is not None
            else False
        )
        return {
            "acknowledged": acknowledged,
            "threshold_days": threshold_days,
            "heating_season_hint": self.coordinator.filter_heating_season_hint(self.room.key),
        }
