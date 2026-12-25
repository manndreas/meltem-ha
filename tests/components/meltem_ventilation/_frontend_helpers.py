"""Shared test doubles and setup helpers for frontend backend tests."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from types import SimpleNamespace
from typing import Any

from homeassistant.config_entries import ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import CONF_PORT, DOMAIN
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.models import (
    MeltemRuntimeData,
    RoomConfig,
    RoomRuntime,
    RoomState,
)
from custom_components.meltem_ventilation.units import unit_subentry_data

from .common import FakeCoordinatorClient


class FakeWsConnection:
    """Minimal ActiveConnection stub capturing WS replies, events, and unsubscribes."""

    def __init__(self, *, fail_send: bool = False, is_admin: bool = True) -> None:
        self.subscriptions: dict[int, Callable[[], None]] = {}
        self.results: list[tuple[int, Any]] = []
        self.events: list[tuple[int, Any]] = []
        self.user: Any = SimpleNamespace(is_admin=is_admin)
        self._fail_send = fail_send

    def send_result(self, msg_id: int, result: Any = None) -> None:
        self.results.append((msg_id, result))

    def send_message(self, message: dict[str, Any]) -> None:
        if self._fail_send:
            raise RuntimeError("socket closed")
        self.events.append((message["id"], message["event"]))


def attach_loaded_entry(
    hass: HomeAssistant,
    *,
    rooms: list[RoomConfig],
    states: dict[str, RoomState],
    options: dict[str, Any] | None = None,
    transport_diag: dict[str, float | int | None] | None = None,
    entry_id: str = "meltem-frontend-entry",
    port: str = "/dev/serial/by-id/usb-meltem",
    title: str = "Meltem Gateway M-WRG-GW",
) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator]:
    """Attach a loaded Meltem config entry with baseline gateway & unit registry entries."""

    entry = MockConfigEntry(
        domain=DOMAIN,
        title=title,
        entry_id=entry_id,
        unique_id=port,
        data={CONF_PORT: port},
        options=options or {},
        subentries_data=[
            unit_subentry_data(
                {
                    "key": room.key,
                    "name": room.name,
                    "slave": room.slave,
                    "profile": room.profile,
                }
            )
            for room in rooms
        ],
        version=2,
    )
    entry.add_to_hass(hass)
    entry.mock_state(hass, ConfigEntryState.LOADED)

    client = FakeCoordinatorClient()
    if transport_diag is not None:
        client.transport_diagnostics = lambda: transport_diag  # type: ignore[method-assign]
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=rooms,
        max_requests_per_second=4.0,
    )
    coordinator.data = dict(states)
    coordinator.last_update_success = True
    entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)

    dev_reg = dr.async_get(hass)
    ent_reg = er.async_get(hass)
    gw_dev = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(DOMAIN, entry.entry_id)},
        name="Meltem Gateway M-WRG-GW",
    )
    for gw_key, domain in (
        ("gateway_supply_air_flow", "sensor"),
        ("gateway_extract_air_flow", "sensor"),
        ("gateway_airflow_delta", "sensor"),
        ("gateway_connectivity", "binary_sensor"),
    ):
        ent_reg.async_get_or_create(
            domain,
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_{gw_key}",
            config_entry=entry,
            device_id=gw_dev.id,
        )

    for room in rooms:
        unit_dev = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, room.key)},
            name=room.name,
        )
        for key, domain in (
            ("supply_level", "fan"),
            ("extract_level", "fan"),
            ("link_airflow", "switch"),
            ("intensive", "switch"),
            ("preset_mode", "select"),
            ("operation_mode", "select"),
            ("extract_air_temperature", "sensor"),
            ("days_until_filter_change", "sensor"),
            ("connectivity", "binary_sensor"),
            ("error_status", "binary_sensor"),
            ("frost_protection_active", "binary_sensor"),
            ("filter_change_due", "binary_sensor"),
        ):
            ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                f"{DOMAIN}_{entry.entry_id}_{room.key}_{key}",
                config_entry=entry,
                device_id=unit_dev.id,
            )

    return entry, coordinator


def register_gateway_entities(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    entities: Iterable[tuple[str, str]],
    *,
    disabled_by: er.RegistryEntryDisabler | None = None,
) -> dict[str, er.RegistryEntry]:
    """Register additional gateway-level entities on the entry's gateway device."""

    dev = dr.async_get(hass).async_get_device_by_identifier(
        (DOMAIN, entry.entry_id), entry.entry_id
    )
    assert dev is not None
    ent_reg = er.async_get(hass)
    created: dict[str, er.RegistryEntry] = {}
    for domain, key in entities:
        created[key] = ent_reg.async_get_or_create(
            domain,
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_{key}",
            config_entry=entry,
            device_id=dev.id,
            disabled_by=disabled_by,
        )
    return created


def register_unit_entities(
    hass: HomeAssistant,
    entry: MockConfigEntry,
    room_key: str,
    entities: Iterable[tuple[str, str]],
    *,
    disabled_by: er.RegistryEntryDisabler | None = None,
) -> dict[str, er.RegistryEntry]:
    """Register additional unit-level entities on ``room_key``'s device."""

    dev = dr.async_get(hass).async_get_device_by_identifier((DOMAIN, room_key), entry.entry_id)
    assert dev is not None
    ent_reg = er.async_get(hass)
    created: dict[str, er.RegistryEntry] = {}
    for domain, key in entities:
        created[key] = ent_reg.async_get_or_create(
            domain,
            DOMAIN,
            f"{DOMAIN}_{entry.entry_id}_{room_key}_{key}",
            config_entry=entry,
            device_id=dev.id,
            disabled_by=disabled_by,
        )
    return created


def set_coordinator_rooms(
    coordinator: MeltemDataUpdateCoordinator,
    rooms: list[RoomConfig],
    states: dict[str, RoomState] | None = None,
) -> None:
    """Replace ``coordinator``'s room list, lookup map, runtimes, and optional state map."""

    coordinator.rooms = rooms
    coordinator._rooms_by_key = {room.key: room for room in rooms}
    for room in rooms:
        coordinator._runtimes.setdefault(room.key, RoomRuntime(room))
    if states is not None:
        coordinator.data = dict(states)


def ws_call(
    hass: HomeAssistant,
    cmd_type: str,
    *,
    conn: FakeWsConnection | None = None,
    msg_id: int = 1,
    is_admin: bool = True,
    **params: Any,
) -> Any:
    """Invoke a registered Meltem one-shot WS command and return its payload."""

    ws_handlers = hass.data.get("websocket_api")
    if not ws_handlers or cmd_type not in ws_handlers:
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
    active_conn = conn if conn is not None else FakeWsConnection(is_admin=is_admin)
    ws_handlers[cmd_type][0](hass, active_conn, {"id": msg_id, "type": cmd_type, **params})
    return active_conn.results[-1][1]


def ws_subscribe(
    hass: HomeAssistant,
    cmd_type: str,
    *,
    conn: FakeWsConnection | None = None,
    msg_id: int = 1,
    is_admin: bool = True,
    **params: Any,
) -> tuple[FakeWsConnection, Callable[[], None]]:
    """Invoke a registered Meltem WS subscription command and return ``(conn, unsubscribe)``."""

    ws_handlers = hass.data.get("websocket_api")
    if not ws_handlers or cmd_type not in ws_handlers:
        register_ws_commands(hass)
        ws_handlers = hass.data["websocket_api"]
    active_conn = conn if conn is not None else FakeWsConnection(is_admin=is_admin)
    ws_handlers[cmd_type][0](hass, active_conn, {"id": msg_id, "type": cmd_type, **params})
    assert msg_id in active_conn.subscriptions
    return active_conn, active_conn.subscriptions[msg_id]
