"""Shared helpers for Meltem automation platforms."""

from __future__ import annotations

from collections.abc import Iterable, Mapping
from types import MappingProxyType
from typing import Final

from homeassistant.components.binary_sensor.const import (
    DOMAIN as BINARY_SENSOR_DOMAIN,
)
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.automation import DomainSpec

from .const import CONF_UNIT_KEY, DOMAIN, SUBENTRY_TYPE_UNIT
from .identifiers import entry_entity_unique_id_prefix, room_entity_unique_id

__all__ = [
    "FILTER_CHANGE_DUE_DOMAIN_SPECS",
    "FILTER_CHANGE_DUE_ENTITY_KEY",
    "FILTER_CHECK_RECOMMENDED_ENTITY_KEY",
    "filter_change_due_entities",
    "filter_check_recommended_entities",
]

FILTER_CHANGE_DUE_ENTITY_KEY: Final = "filter_change_due"
FILTER_CHECK_RECOMMENDED_ENTITY_KEY: Final = "filter_check_recommended"
_DOMAIN_UNIQUE_ID_PREFIX: Final = f"{DOMAIN}_"

# Leave device_class unrestricted so user customizations of the binary sensor's
# device class do not break filter triggers or conditions.
FILTER_CHANGE_DUE_DOMAIN_SPECS: Final[Mapping[str, DomainSpec]] = MappingProxyType(
    {
        BINARY_SENSOR_DOMAIN: DomainSpec(),
    }
)


def _has_room_entity_unique_id(
    hass: HomeAssistant, entity: er.RegistryEntry, entity_key: str
) -> bool:
    """Return whether ``entity`` has a Meltem unit unique ID for ``entity_key``."""

    if (
        entity.config_entry_id is not None
        and entity.config_subentry_id is not None
        and (config_entry := hass.config_entries.async_get_entry(entity.config_entry_id))
        is not None
        and (subentry := config_entry.subentries.get(entity.config_subentry_id)) is not None
    ):
        if subentry.subentry_type != SUBENTRY_TYPE_UNIT:
            return False
        unit_key = subentry.data.get(CONF_UNIT_KEY)
        if unit_key is None or not str(unit_key).strip():
            return False
        return entity.unique_id == room_entity_unique_id(
            config_entry.entry_id, str(unit_key), entity_key
        )

    prefix = _DOMAIN_UNIQUE_ID_PREFIX
    if entity.config_entry_id is not None:
        entry_prefix = entry_entity_unique_id_prefix(entity.config_entry_id)
        if entity.unique_id.startswith(entry_prefix):
            prefix = entry_prefix
    if not entity.unique_id.startswith(prefix):
        return False
    tail = entity.unique_id.removeprefix(prefix)
    suffix = f"_{entity_key}"
    if not tail.endswith(suffix):
        return False
    return bool(tail.removesuffix(suffix).strip())


def _is_room_binary_sensor_entity(
    hass: HomeAssistant,
    entity: er.RegistryEntry | None,
    entity_id: str,
    entity_key: str,
) -> bool:
    """Return whether a registry entry is an enabled Meltem binary sensor for ``entity_key``."""

    # Require canonical entity_id because EntityRegistry.async_get() also resolves entry UUIDs.
    if (
        entity is None
        or entity.entity_id != entity_id
        or entity.domain != BINARY_SENSOR_DOMAIN
        or entity.platform != DOMAIN
        or entity.disabled_by is not None
    ):
        return False
    if entity.translation_key is not None and entity.translation_key != entity_key:
        return False
    return _has_room_entity_unique_id(hass, entity, entity_key)


@callback
def filter_change_due_entities(hass: HomeAssistant, entity_ids: Iterable[str]) -> set[str]:
    """Keep only enabled Meltem filter-change-due binary sensors."""

    registry = er.async_get(hass)
    return {
        entity_id
        for entity_id in entity_ids
        if _is_room_binary_sensor_entity(
            hass, registry.async_get(entity_id), entity_id, FILTER_CHANGE_DUE_ENTITY_KEY
        )
    }


@callback
def filter_check_recommended_entities(hass: HomeAssistant, entity_ids: Iterable[str]) -> set[str]:
    """Keep only enabled Meltem filter-check-recommended binary sensors."""

    registry = er.async_get(hass)
    return {
        entity_id
        for entity_id in entity_ids
        if _is_room_binary_sensor_entity(
            hass, registry.async_get(entity_id), entity_id, FILTER_CHECK_RECOMMENDED_ENTITY_KEY
        )
    }
