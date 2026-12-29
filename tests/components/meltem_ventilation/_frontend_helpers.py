"""Shared test doubles and setup helpers for frontend backend tests."""

from __future__ import annotations

from collections.abc import Callable, Iterable, Mapping, Sequence
from functools import partial
from types import SimpleNamespace
from typing import Any, Final

from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_NAME_IS_DEVICE_NAME,
    CONF_PORT,
    CONF_PROFILE,
    CONF_SLAVE,
    CONF_UNIT_KEY,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DOMAIN,
    GATEWAY_NAME,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.identifiers import (
    gateway_entity_unique_id,
    gateway_identifier,
    gateway_identifiers,
    room_entity_unique_id,
    room_identifier,
    room_identifiers,
)
from custom_components.meltem_ventilation.models import (
    MeltemRuntimeData,
    RoomConfig,
    RoomRuntime,
    RoomState,
)
from custom_components.meltem_ventilation.units import unit_subentry_data

from .common import FakeCoordinatorClient

__all__ = [
    "FakeWsConnection",
    "attach_loaded_entry",
    "register_gateway_entities",
    "register_unit_entities",
    "set_coordinator_rooms",
    "ws_call",
    "ws_subscribe",
]

_BASELINE_GATEWAY_ENTITIES: Final[tuple[tuple[str, str], ...]] = (
    ("sensor", "gateway_supply_air_flow"),
    ("sensor", "gateway_extract_air_flow"),
    ("sensor", "gateway_airflow_delta"),
    ("binary_sensor", "gateway_connectivity"),
)

_BASELINE_UNIT_ENTITIES: Final[tuple[tuple[str, str], ...]] = (
    ("fan", "supply_level"),
    ("fan", "extract_level"),
    ("switch", "link_airflow"),
    ("switch", "intensive"),
    ("select", "preset_mode"),
    ("select", "operation_mode"),
    ("sensor", "extract_air_temperature"),
    ("sensor", "days_until_filter_change"),
    ("binary_sensor", "connectivity"),
    ("binary_sensor", "error_status"),
    ("binary_sensor", "frost_protection_active"),
    ("binary_sensor", "filter_change_due"),
)


class _FrontendCoordinatorClient(FakeCoordinatorClient):
    """``FakeCoordinatorClient`` backed by an optional live transport diagnostics dict."""

    def __init__(self, transport_diag: dict[str, float | int | None] | None = None) -> None:
        super().__init__()
        self._transport_diag = transport_diag

    def transport_diagnostics(self) -> dict[str, float | int | None]:
        return self._transport_diag if self._transport_diag is not None else {}


_UNSET_USER: Final = object()


class FakeWsConnection:
    """Minimal ActiveConnection stub capturing WS replies, events, errors, and unsubscribes."""

    def __init__(
        self,
        *,
        fail_send: bool = False,
        is_admin: bool = True,
        user: Any = _UNSET_USER,
    ) -> None:
        self.subscriptions: dict[int, Callable[[], None]] = {}
        self.results: list[tuple[int, Any]] = []
        self.events: list[tuple[int, Any]] = []
        self.errors: list[tuple[int, str, str]] = []
        self.user: Any = SimpleNamespace(is_admin=is_admin) if user is _UNSET_USER else user
        self._fail_send = fail_send

    def send_result(self, msg_id: int, result: Any = None) -> None:
        self.results.append((msg_id, result))

    def send_message(self, message: Mapping[str, Any]) -> None:
        if self._fail_send:
            raise RuntimeError("socket closed")
        self.events.append((message["id"], message["event"]))

    def send_error(self, msg_id: int, code: str, message: str) -> None:
        self.errors.append((msg_id, code, message))


def _register_device_entities(
    hass: HomeAssistant,
    entry: ConfigEntry[Any],
    *,
    device_id: str,
    entities: Iterable[tuple[str, str]],
    unique_id_for: Callable[[str], str],
    disabled_by: er.RegistryEntryDisabler | None = None,
) -> dict[str, er.RegistryEntry]:
    ent_reg = er.async_get(hass)
    return {
        key: ent_reg.async_get_or_create(
            domain,
            DOMAIN,
            unique_id_for(key),
            config_entry=entry,
            device_id=device_id,
            disabled_by=disabled_by,
        )
        for domain, key in entities
    }


def attach_loaded_entry(
    hass: HomeAssistant,
    *,
    rooms: Sequence[RoomConfig],
    states: Mapping[str, RoomState],
    options: Mapping[str, Any] | None = None,
    transport_diag: dict[str, float | int | None] | None = None,
    entry_id: str = "meltem-frontend-entry",
    port: str = "/dev/serial/by-id/usb-meltem",
    title: str = GATEWAY_NAME,
) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator]:
    """Attach a loaded Meltem config entry with baseline gateway & unit registry entries."""

    rooms_list = list(rooms)
    entry = MockConfigEntry(
        domain=DOMAIN,
        title=title,
        entry_id=entry_id,
        unique_id=port,
        data={CONF_PORT: port},
        options=dict(options) if options is not None else {},
        subentries_data=[
            unit_subentry_data(
                {
                    CONF_UNIT_KEY: room.key,
                    "name": room.name,
                    CONF_SLAVE: room.slave,
                    CONF_PROFILE: room.profile,
                    "preview": room.preview,
                    "product_id": room.product_id,
                    "app_setup_code": room.app_setup_code,
                    CONF_NAME_IS_DEVICE_NAME: room.name_is_device_name or None,
                }
            )
            for room in rooms_list
        ],
        version=2,
    )
    entry.add_to_hass(hass)
    entry.mock_state(hass, ConfigEntryState.LOADED)

    client = _FrontendCoordinatorClient(transport_diag)
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=rooms_list,
        max_requests_per_second=DEFAULT_MAX_REQUESTS_PER_SECOND,
    )
    coordinator.data = dict(states)
    coordinator.last_update_success = True
    entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)

    dev_reg = dr.async_get(hass)
    gw_dev = dev_reg.async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers=gateway_identifiers(entry.entry_id),
        name=GATEWAY_NAME,
    )
    _register_device_entities(
        hass,
        entry,
        device_id=gw_dev.id,
        entities=_BASELINE_GATEWAY_ENTITIES,
        unique_id_for=partial(gateway_entity_unique_id, entry.entry_id),
    )

    for room in rooms_list:
        unit_dev = dev_reg.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers=room_identifiers(room),
            name=room.name,
        )
        _register_device_entities(
            hass,
            entry,
            device_id=unit_dev.id,
            entities=_BASELINE_UNIT_ENTITIES,
            unique_id_for=partial(room_entity_unique_id, entry.entry_id, room.key),
        )

    return entry, coordinator


def register_gateway_entities(
    hass: HomeAssistant,
    entry: ConfigEntry[Any],
    entities: Iterable[tuple[str, str]],
    *,
    disabled_by: er.RegistryEntryDisabler | None = None,
) -> dict[str, er.RegistryEntry]:
    """Register additional gateway-level entities on the entry's gateway device."""

    dev = dr.async_get(hass).async_get_device_by_identifier(
        gateway_identifier(entry.entry_id), entry.entry_id
    )
    assert dev is not None, f"Gateway device not registered for entry {entry.entry_id!r}"
    return _register_device_entities(
        hass,
        entry,
        device_id=dev.id,
        entities=entities,
        unique_id_for=partial(gateway_entity_unique_id, entry.entry_id),
        disabled_by=disabled_by,
    )


def register_unit_entities(
    hass: HomeAssistant,
    entry: ConfigEntry[Any],
    room_key: str,
    entities: Iterable[tuple[str, str]],
    *,
    disabled_by: er.RegistryEntryDisabler | None = None,
) -> dict[str, er.RegistryEntry]:
    """Register additional unit-level entities on ``room_key``'s device."""

    dev = dr.async_get(hass).async_get_device_by_identifier(
        room_identifier(room_key), entry.entry_id
    )
    assert dev is not None, (
        f"Unit device not registered for room {room_key!r} on entry {entry.entry_id!r}"
    )
    return _register_device_entities(
        hass,
        entry,
        device_id=dev.id,
        entities=entities,
        unique_id_for=partial(room_entity_unique_id, entry.entry_id, room_key),
        disabled_by=disabled_by,
    )


def set_coordinator_rooms(
    coordinator: MeltemDataUpdateCoordinator,
    rooms: Sequence[RoomConfig],
    states: Mapping[str, RoomState] | None = None,
) -> None:
    """Replace ``coordinator``'s room list, lookup map, runtimes, and optional state map."""

    new_rooms = list(rooms)
    coordinator.rooms = new_rooms
    # Mutate in place so WriteController and OnDemandReads keep seeing the updated maps.
    coordinator._rooms_by_key.clear()
    coordinator._rooms_by_key.update((room.key, room) for room in new_rooms)
    existing_runtimes = dict(coordinator._runtimes)
    coordinator._runtimes.clear()
    for room in new_rooms:
        existing = existing_runtimes.get(room.key)
        coordinator._runtimes[room.key] = (
            existing if existing is not None and existing.room == room else RoomRuntime(room)
        )
    if states is not None:
        coordinator.data = dict(states)


def _dispatch_ws_command(
    hass: HomeAssistant,
    cmd_type: str,
    *,
    conn: FakeWsConnection,
    msg_id: int,
    params: Mapping[str, Any],
) -> None:
    """Validate and invoke a registered Meltem WebSocket command."""

    ws_handlers = hass.data.get(WS_DOMAIN)
    if not ws_handlers or cmd_type not in ws_handlers:
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
    handler, schema = ws_handlers[cmd_type]
    msg: dict[str, Any] = {"id": msg_id, "type": cmd_type, **params}
    if schema is not None:
        msg = schema(msg)
    handler(hass, conn, msg)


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

    active_conn = conn if conn is not None else FakeWsConnection(is_admin=is_admin)
    before_results = len(active_conn.results)
    _dispatch_ws_command(hass, cmd_type, conn=active_conn, msg_id=msg_id, params=params)
    assert len(active_conn.results) == before_results + 1, (
        f"WS command {cmd_type!r} did not send exactly one result for msg_id={msg_id}"
    )
    reply_id, payload = active_conn.results[-1]
    assert reply_id == msg_id, f"Expected WS reply for msg_id={msg_id}, got {reply_id}"
    return payload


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

    active_conn = conn if conn is not None else FakeWsConnection(is_admin=is_admin)
    before_results = len(active_conn.results)
    before_events = len(active_conn.events)
    _dispatch_ws_command(hass, cmd_type, conn=active_conn, msg_id=msg_id, params=params)
    assert msg_id in active_conn.subscriptions, (
        f"WS subscription {cmd_type!r} did not register unsubscribe for msg_id={msg_id}"
    )
    assert len(active_conn.results) == before_results + 1
    assert active_conn.results[-1] == (msg_id, None)
    assert len(active_conn.events) == before_events + 1
    assert active_conn.events[-1][0] == msg_id
    return active_conn, active_conn.subscriptions[msg_id]
