"""Stable identifiers of the gateway, the units, and their entities."""

from __future__ import annotations

from typing import Final

from .const import DOMAIN
from .models import RoomConfig

__all__ = [
    "APP_SETUP_CODE_IDENTIFIER_PREFIX",
    "DeviceIdentifier",
    "entry_entity_unique_id_prefix",
    "gateway_entity_unique_id",
    "gateway_identifier",
    "gateway_identifiers",
    "is_app_setup_code_identifier",
    "legacy_room_entity_unique_id",
    "room_entity_unique_id",
    "room_entity_unique_id_prefix",
    "room_identifier",
    "room_identifiers",
]

type DeviceIdentifier = tuple[str, str]

APP_SETUP_CODE_IDENTIFIER_PREFIX: Final = "app_setup_code:"


def gateway_identifier(entry_id: str) -> DeviceIdentifier:
    """Return the primary device identifier tuple for one gateway."""

    return (DOMAIN, entry_id)


def gateway_identifiers(entry_id: str) -> set[DeviceIdentifier]:
    """Return the stable identifier set for one gateway."""

    return {gateway_identifier(entry_id)}


def room_identifier(room_key: str) -> DeviceIdentifier:
    """Return the primary device identifier tuple for one unit."""

    return (DOMAIN, room_key)


def is_app_setup_code_identifier(identifier: DeviceIdentifier) -> bool:
    """Return whether a device identifier represents a unit app setup code."""

    return identifier[0] == DOMAIN and identifier[1].startswith(APP_SETUP_CODE_IDENTIFIER_PREFIX)


def room_identifiers(room: RoomConfig) -> set[DeviceIdentifier]:
    """Return the device identifiers of one unit: its unit key and optional app setup code.

    Home Assistant keeps device identifiers unique per config entry, so they
    need no entry prefix.
    """

    identifiers = {room_identifier(room.key)}
    if room.app_setup_code and (setup_code := room.app_setup_code.strip()):
        identifiers.add((DOMAIN, f"{APP_SETUP_CODE_IDENTIFIER_PREFIX}{setup_code}"))
    return identifiers


def entry_entity_unique_id_prefix(entry_id: str) -> str:
    """Return the unique ID prefix shared by all entities of one config entry."""

    return f"{DOMAIN}_{entry_id}_"


def gateway_entity_unique_id(entry_id: str, entity_key: str) -> str:
    """Return the unique ID of one gateway entity."""

    return f"{entry_entity_unique_id_prefix(entry_id)}{entity_key}"


def room_entity_unique_id_prefix(entry_id: str, room_key: str) -> str:
    """Return the unique ID prefix shared by all entities of one unit."""

    return f"{entry_entity_unique_id_prefix(entry_id)}{room_key}_"


def room_entity_unique_id(entry_id: str, room_key: str, entity_key: str) -> str:
    """Return the unique ID of one unit entity.

    Entity unique IDs are unique per integration, not per config entry, so the
    entry ID keeps the units of two gateways apart.
    """

    return f"{room_entity_unique_id_prefix(entry_id, room_key)}{entity_key}"


def legacy_room_entity_unique_id(room_key: str, entity_key: str) -> str:
    """Return the unique ID a unit entity had before config entry version 2."""

    return f"{DOMAIN}_{room_key}_{entity_key}"
