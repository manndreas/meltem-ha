"""Home Assistant WebSocket push subscriptions for reactive Meltem frontend cards."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections.abc import Callable, Mapping
from typing import Any, Final, Literal

from homeassistant.components import websocket_api
from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send

from .const import SIGNAL_FRONTEND_UPDATE

_LOGGER = logging.getLogger(__name__)
# Coalesce rapid multi-entity updates into a single WS payload build/push.
_COALESCE_DELAY_SECONDS: Final = 0.05

type FrontendUpdateTopic = Literal["all", "room", "diagnostics", "config"]

FRONTEND_TOPIC_ALL: Final[FrontendUpdateTopic] = "all"
FRONTEND_TOPIC_ROOM: Final[FrontendUpdateTopic] = "room"
FRONTEND_TOPIC_DIAGNOSTICS: Final[FrontendUpdateTopic] = "diagnostics"
FRONTEND_TOPIC_CONFIG: Final[FrontendUpdateTopic] = "config"
ALL_SUBSCRIPTION_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {FRONTEND_TOPIC_ROOM, FRONTEND_TOPIC_DIAGNOSTICS}
)
_WILDCARD_TOPICS: Final[frozenset[str]] = frozenset({FRONTEND_TOPIC_ALL, FRONTEND_TOPIC_CONFIG})
# Pure wall-clock fields whose value drifts even when no ventilation state changed.
_VOLATILE_CLOCK_KEYS: Final[frozenset[str]] = frozenset({"server_now_utc"})


def _hash_json(obj: Any) -> bytes:
    encoded = json.dumps(obj, sort_keys=True, separators=(",", ":"), default=str).encode("utf-8")
    return hashlib.blake2b(encoded, digest_size=16).digest()


def _payload_digest(payload: Mapping[str, Any]) -> bytes:
    """Hash semantic payload content while ignoring wall-clock timestamp fields."""

    semantic = {k: v for k, v in payload.items() if k not in _VOLATILE_CLOCK_KEYS}
    return _hash_json(semantic)


def _prepare_wire_payload(
    payload: Mapping[str, Any],
    sent_labels_digest: bytes | None,
) -> tuple[Mapping[str, Any], bytes | None]:
    """Send static ``labels`` on the initial push (or if changed) and omit them when unchanged."""

    labels = payload.get("labels")
    if not isinstance(labels, Mapping):
        return payload, sent_labels_digest
    labels_digest = _hash_json(labels)
    if sent_labels_digest == labels_digest:
        return {k: v for k, v in payload.items() if k != "labels"}, sent_labels_digest
    return payload, labels_digest


def _topic_matches(topic: str, subscribed_topics: frozenset[FrontendUpdateTopic]) -> bool:
    return topic in _WILDCARD_TOPICS or topic in subscribed_topics


@callback
def async_notify_frontend_update(
    hass: HomeAssistant,
    *,
    entry_id: str | None = None,
    room_key: str | None = None,
    topic: FrontendUpdateTopic = FRONTEND_TOPIC_ALL,
) -> None:
    """Broadcast a lightweight topic-scoped frontend update signal to WS subscribers."""

    async_dispatcher_send(hass, SIGNAL_FRONTEND_UPDATE, entry_id, room_key, topic)


def subscribe_widget_payload(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg_id: int,
    *,
    build_payload: Callable[[], Mapping[str, Any]],
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS,
    target_room_key: str | None = None,
    scope_to_room: bool = True,
) -> None:
    """Send initial payload and push coalesced changed updates until client unsubscribes."""

    initial = build_payload()
    target_entry_id = initial["entry_id"] if isinstance(initial.get("entry_id"), str) else None
    resolved_room_key = (
        None
        if not scope_to_room
        else (
            target_room_key
            if target_room_key is not None
            else (initial["unit_key"] if isinstance(initial.get("unit_key"), str) else None)
        )
    )
    last_digest = _payload_digest(initial)
    wire_initial, sent_labels_digest = _prepare_wire_payload(initial, None)

    pending_handle: asyncio.TimerHandle | None = None
    active = True

    @callback
    def _flush() -> None:
        nonlocal pending_handle, target_entry_id, resolved_room_key, last_digest, sent_labels_digest
        pending_handle = None
        if not active:
            return
        try:
            payload = build_payload()
        except Exception:
            _LOGGER.debug(
                "Failed building WS push payload for subscription %s",
                msg_id,
                exc_info=True,
            )
            return
        target_entry_id = payload["entry_id"] if isinstance(payload.get("entry_id"), str) else None
        if scope_to_room and target_room_key is None:
            resolved_room_key = (
                payload["unit_key"] if isinstance(payload.get("unit_key"), str) else None
            )
        digest = _payload_digest(payload)
        if digest == last_digest:
            return
        wire_payload, next_labels_digest = _prepare_wire_payload(payload, sent_labels_digest)
        try:
            connection.send_message(websocket_api.event_message(msg_id, wire_payload))
        except Exception:
            _LOGGER.debug(
                "Failed sending WS push payload for subscription %s",
                msg_id,
                exc_info=True,
            )
            return
        last_digest = digest
        sent_labels_digest = next_labels_digest

    @callback
    def _on_signal(
        updated_entry_id: str | None,
        updated_room_key: str | None = None,
        topic: str = FRONTEND_TOPIC_ALL,
    ) -> None:
        nonlocal pending_handle
        if not active:
            return
        if not _topic_matches(topic, topics):
            return
        if (
            target_entry_id is not None
            and updated_entry_id is not None
            and updated_entry_id != target_entry_id
        ):
            return
        if (
            resolved_room_key is not None
            and updated_room_key is not None
            and updated_room_key != resolved_room_key
        ):
            return
        if pending_handle is None:
            pending_handle = hass.loop.call_later(_COALESCE_DELAY_SECONDS, _flush)

    unsub_dispatcher = async_dispatcher_connect(hass, SIGNAL_FRONTEND_UPDATE, _on_signal)

    @callback
    def _unsubscribe() -> None:
        nonlocal active, pending_handle
        if not active:
            return
        active = False
        if pending_handle is not None:
            pending_handle.cancel()
            pending_handle = None
        unsub_dispatcher()

    # HA WS protocol requires registering unsubscribe and sending result before any event.
    connection.subscriptions[msg_id] = _unsubscribe
    connection.send_result(msg_id)
    connection.send_message(websocket_api.event_message(msg_id, wire_initial))
