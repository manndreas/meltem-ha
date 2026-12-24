"""The units of a gateway, each stored as a config subentry."""

from __future__ import annotations

from collections.abc import Mapping
from types import MappingProxyType
from typing import TYPE_CHECKING, Any

from homeassistant.config_entries import (
    ConfigEntry,
    ConfigEntryState,
    ConfigSubentry,
    ConfigSubentryData,
)

from .const import (
    CONF_NAME_IS_DEVICE_NAME,
    CONF_PROFILE,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    SUBENTRY_TYPE_UNIT,
)
from .modbus_helpers import supported_entity_keys_for_profile
from .models import MeltemRuntimeData, RoomConfig

if TYPE_CHECKING:
    from .coordinator import MeltemDataUpdateCoordinator

# Unit facts kept in a subentry's data; the name is the subentry title.
UNIT_DATA_KEYS = (
    CONF_UNIT_KEY,
    CONF_SLAVE,
    CONF_PROFILE,
    "preview",
    "product_id",
    "app_setup_code",
    CONF_NAME_IS_DEVICE_NAME,
)


def unit_data(room: Mapping[str, Any]) -> dict[str, Any]:
    """Return the subentry data of one unit, without its name or unset values.

    Older releases stored more keys per unit, such as its entity keys; the
    entities now follow from the profile, so those are dropped.
    """

    return {key: room[key] for key in UNIT_DATA_KEYS if room.get(key) is not None}


def unit_subentry_data(room: Mapping[str, Any]) -> ConfigSubentryData:
    """Return a new unit subentry; the Modbus address is unique per gateway."""

    return ConfigSubentryData(
        data=unit_data(room),
        subentry_type=SUBENTRY_TYPE_UNIT,
        title=str(room["name"]),
        unique_id=str(room[CONF_SLAVE]),
    )


def unit_subentry(room: Mapping[str, Any], *, clear_unique_id: bool = False) -> ConfigSubentry:
    """Build a ``ConfigSubentry`` for one unit."""

    subentry = unit_subentry_data(room)
    return ConfigSubentry(
        data=MappingProxyType(subentry["data"]),
        subentry_type=subentry["subentry_type"],
        title=subentry["title"],
        unique_id=None if clear_unique_id else subentry["unique_id"],
    )


def loaded_coordinator(entry: ConfigEntry[Any] | None) -> MeltemDataUpdateCoordinator | None:
    """Return the running coordinator of a loaded config entry, else ``None``."""

    if entry is None or entry.state is not ConfigEntryState.LOADED:
        return None
    runtime_data: MeltemRuntimeData | None = getattr(entry, "runtime_data", None)
    return runtime_data.coordinator if runtime_data is not None else None


def unit_subentries(entry: ConfigEntry[Any]) -> list[ConfigSubentry]:
    """Return the unit subentries of an entry, ordered by Modbus address."""

    return sorted(
        entry.get_subentries_of_type(SUBENTRY_TYPE_UNIT),
        key=lambda subentry: int(subentry.data[CONF_SLAVE]),
    )


def unit_rooms(entry: ConfigEntry[Any]) -> dict[int, dict[str, Any]]:
    """Return every unit's data and name by Modbus address."""

    return {
        int(subentry.data[CONF_SLAVE]): {**subentry.data, "name": subentry.title}
        for subentry in unit_subentries(entry)
    }


def room_config(subentry: ConfigSubentry) -> RoomConfig:
    """Build one unit whose entities follow from its profile.

    Deriving them on load keeps older entries complete when a release adds
    entities, without probing the gateway or rewriting the entry.
    """

    data = subentry.data
    profile = str(data[CONF_PROFILE])
    raw_product_id = data.get("product_id")
    product_id = (
        int(raw_product_id)
        if raw_product_id is not None and not isinstance(raw_product_id, bool)
        else None
    )
    raw_app_setup_code = data.get("app_setup_code")
    app_setup_code = (
        str(raw_app_setup_code).strip() or None if raw_app_setup_code is not None else None
    )
    return RoomConfig(
        key=str(data[CONF_UNIT_KEY]),
        name=subentry.title,
        profile=profile,
        slave=int(data[CONF_SLAVE]),
        preview=data.get("preview"),
        product_id=product_id,
        app_setup_code=app_setup_code,
        supported_entity_keys=frozenset(supported_entity_keys_for_profile(profile)),
        subentry_id=subentry.subentry_id,
        name_is_device_name=data.get(CONF_NAME_IS_DEVICE_NAME) is True,
    )
