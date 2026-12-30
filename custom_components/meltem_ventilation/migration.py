"""Migrate Meltem config entries from older schemas.

- 1.2 renamed the airflow-only diagnostic to the data-health entity
- 1.3 moved the request rate from ``data`` to ``options``
- 1.4 moved identity values out of the display preview
- 2.1 moved every unit into a config subentry and scoped entity unique IDs by the entry
- 2.2 renamed the unit entity key ``rf_fault_status`` to ``device_fault``
"""

from __future__ import annotations

import logging
import re
from collections.abc import Mapping
from types import MappingProxyType
from typing import Any, Final

from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.typing import Undefined

from .const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_ROOMS,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DATA_HEALTH_ENTITY_KEY,
    DOMAIN,
    ENTITY_DOMAIN_BY_KEY,
    SUBENTRY_TYPE_UNIT,
)
from .identifiers import legacy_room_entity_unique_id, room_entity_unique_id, room_identifier
from .models import MeltemIntegrationConfigEntry
from .units import unit_subentry

__all__ = [
    "CONFIG_ENTRY_MINOR_VERSION",
    "CONFIG_ENTRY_VERSION",
    "RENAMED_ENTITY_KEYS",
    "async_migrate_entry",
]

CONFIG_ENTRY_VERSION: Final = 2
CONFIG_ENTRY_MINOR_VERSION: Final = 2

# Unit entity keys renamed in 2.2, mapped to their new key.
RENAMED_ENTITY_KEYS: Final[Mapping[str, str]] = MappingProxyType(
    {"rf_fault_status": "device_fault"}
)
_APP_SETUP_CODE_RE: Final = re.compile(r"R[0-9A-F]{6}")
_LOGGER = logging.getLogger(__name__)


async def async_migrate_entry(hass: HomeAssistant, entry: MeltemIntegrationConfigEntry) -> bool:
    """Migrate a config entry from an older schema."""

    if (entry.version, entry.minor_version) > (
        CONFIG_ENTRY_VERSION,
        CONFIG_ENTRY_MINOR_VERSION,
    ):
        _LOGGER.warning(
            "Cannot downgrade Meltem config entry %s from version %s.%s to %s.%s",
            entry.entry_id,
            entry.version,
            entry.minor_version,
            CONFIG_ENTRY_VERSION,
            CONFIG_ENTRY_MINOR_VERSION,
        )
        return False

    if entry.version == 1:
        if entry.minor_version < 2:
            _async_migrate_data_health_entities(hass, entry)

        if entry.minor_version < 3:
            _async_migrate_request_rate_option(hass, entry)

        if entry.minor_version < 4:
            _async_migrate_room_identities(hass, entry)

        _async_migrate_units_to_subentries(hass, entry)

    if entry.version == 2 and entry.minor_version < 2:
        _async_migrate_renamed_entity_keys(hass, entry)

    return True


def _entities_by_unique_id(
    registry: er.EntityRegistry, entry_id: str
) -> dict[str, list[er.RegistryEntry]]:
    """Index all entities of one config entry by their current unique ID."""

    entities: dict[str, list[er.RegistryEntry]] = {}
    for entity in er.async_entries_for_config_entry(registry, entry_id):
        entities.setdefault(entity.unique_id, []).append(entity)
    return entities


def _async_migrate_entity_unique_id(
    registry: er.EntityRegistry,
    entities_by_unique_id: Mapping[str, list[er.RegistryEntry]],
    *,
    old_unique_id: str,
    new_unique_id: str,
    config_subentry_id: str | Undefined = Undefined,
) -> None:
    """Move matching entities to a new unique ID unless the target already exists."""

    for entity in entities_by_unique_id.get(old_unique_id, ()):
        if registry.async_get_entity_id(entity.domain, DOMAIN, new_unique_id) is not None:
            continue
        registry.async_update_entity(
            entity.entity_id,
            new_unique_id=new_unique_id,
            config_subentry_id=config_subentry_id,
        )


def _async_migrate_data_health_entities(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry
) -> None:
    """Rename the airflow-only diagnostic while preserving registry settings."""

    registry = er.async_get(hass)
    entities_by_unique_id = _entities_by_unique_id(registry, entry.entry_id)
    for room in entry.data.get(CONF_ROOMS, []):
        room_key = str(room[CONF_UNIT_KEY])
        _async_migrate_entity_unique_id(
            registry,
            entities_by_unique_id,
            old_unique_id=legacy_room_entity_unique_id(room_key, "airflow_data_stale"),
            new_unique_id=legacy_room_entity_unique_id(room_key, DATA_HEALTH_ENTITY_KEY),
        )
    hass.config_entries.async_update_entry(entry, minor_version=2)


def _async_migrate_request_rate_option(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry
) -> None:
    """Move the request rate from config entry data to options."""

    data = dict(entry.data)
    options = dict(entry.options)
    if CONF_MAX_REQUESTS_PER_SECOND in data:
        options.setdefault(
            CONF_MAX_REQUESTS_PER_SECOND,
            data.pop(CONF_MAX_REQUESTS_PER_SECOND),
        )
    hass.config_entries.async_update_entry(
        entry,
        data=data,
        options=options,
        minor_version=3,
    )


def _async_migrate_room_identities(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry
) -> None:
    """Extract legacy room identity values from preview strings."""

    data = dict(entry.data)
    if CONF_ROOMS in data:
        data[CONF_ROOMS] = [_migrate_room_identity_fields(room) for room in data[CONF_ROOMS]]
    hass.config_entries.async_update_entry(entry, data=data, minor_version=4)


def _migrate_room_identity_fields(room: Mapping[str, Any]) -> dict[str, Any]:
    """Move identity values from the legacy display preview to dedicated fields."""

    migrated = dict(room)
    preview = room.get("preview")
    if not isinstance(preview, str):
        return migrated

    for part in preview.split(" | "):
        if part.startswith("ID ") and migrated.get("product_id") is None:
            try:
                migrated["product_id"] = int(part.removeprefix("ID "))
            except ValueError:
                pass
        elif part.startswith("R-Code ") and migrated.get("app_setup_code") is None:
            code = part.removeprefix("R-Code ")
            if _APP_SETUP_CODE_RE.fullmatch(code):
                migrated["app_setup_code"] = code
    return migrated


def _async_migrate_units_to_subentries(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry
) -> None:
    """Move every unit into a config subentry and scope its entities by the entry.

    The unit keeps its room key, so its device keeps its identifiers, which
    Home Assistant already keeps unique per config entry. Entity unique IDs are
    unique per integration instead, so they gain the entry ID. The device and
    the entities move to the unit's subentry and keep all user settings.
    """

    entity_registry = er.async_get(hass)
    device_registry = dr.async_get(hass)
    entities_by_unique_id = _entities_by_unique_id(entity_registry, entry.entry_id)
    existing_subentries = {
        str(subentry.data[CONF_UNIT_KEY]): subentry
        for subentry in entry.get_subentries_of_type(SUBENTRY_TYPE_UNIT)
    }
    used_unique_ids = {
        subentry.unique_id
        for subentry in entry.subentries.values()
        if subentry.unique_id is not None
    }
    for room in entry.data.get(CONF_ROOMS, []):
        room_key = str(room[CONF_UNIT_KEY])
        if (subentry := existing_subentries.get(room_key)) is None:
            subentry = unit_subentry(room, clear_unique_id=str(room[CONF_SLAVE]) in used_unique_ids)
            hass.config_entries.async_add_subentry(entry, subentry)
            if subentry.unique_id is not None:
                used_unique_ids.add(subentry.unique_id)
        # Renamed keys keep their old name here; the 2.2 step renames them.
        for entity_key in (*ENTITY_DOMAIN_BY_KEY, *RENAMED_ENTITY_KEYS):
            _async_migrate_entity_unique_id(
                entity_registry,
                entities_by_unique_id,
                old_unique_id=legacy_room_entity_unique_id(room_key, entity_key),
                new_unique_id=room_entity_unique_id(entry.entry_id, room_key, entity_key),
                config_subentry_id=subentry.subentry_id,
            )
        device = device_registry.async_get_device_by_identifier(
            room_identifier(room_key), entry.entry_id
        )
        if device is not None:
            device_registry.async_update_device(
                device.id,
                new_config_entry_id=entry.entry_id,
                new_config_subentry_id=subentry.subentry_id,
            )
    data = {key: value for key, value in entry.data.items() if key != CONF_ROOMS}
    hass.config_entries.async_update_entry(entry, data=data, version=2, minor_version=1)


def _async_migrate_renamed_entity_keys(
    hass: HomeAssistant, entry: MeltemIntegrationConfigEntry
) -> None:
    """Give unit entities with a renamed key their new unique ID.

    The entity keeps its entity ID, its history, and all user settings. If an
    entity with the new unique ID already exists, the old one is left for the
    setup cleanup to remove.
    """

    registry = er.async_get(hass)
    entities_by_unique_id = _entities_by_unique_id(registry, entry.entry_id)
    for subentry in entry.get_subentries_of_type(SUBENTRY_TYPE_UNIT):
        room_key = str(subentry.data[CONF_UNIT_KEY])
        for old_key, new_key in RENAMED_ENTITY_KEYS.items():
            _async_migrate_entity_unique_id(
                registry,
                entities_by_unique_id,
                old_unique_id=room_entity_unique_id(entry.entry_id, room_key, old_key),
                new_unique_id=room_entity_unique_id(entry.entry_id, room_key, new_key),
            )
    hass.config_entries.async_update_entry(entry, minor_version=2)
