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


def _extract_str(payload: Mapping[str, Any], key: str) -> str | None:
    """Return a string field from ``payload``, or ``None`` if absent or non-string."""

    value = payload.get(key)
    return value if isinstance(value, str) else None


def _matches_scope(expected: str | None, actual: str | None) -> bool:
    """Return True when an optional broadcast scope matches the subscription scope."""

    return expected is None or actual is None or actual == expected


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
    target_entry_id = _extract_str(initial, "entry_id")
    resolved_room_key = (
        None
        if not scope_to_room
        else (target_room_key if target_room_key is not None else _extract_str(initial, "unit_key"))
    )
    last_digest = _payload_digest(initial)

    pending_handle: asyncio.TimerHandle | None = None
    active = True

    @callback
    def _flush() -> None:
        nonlocal pending_handle, target_entry_id, resolved_room_key, last_digest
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
        target_entry_id = _extract_str(payload, "entry_id")
        if scope_to_room and target_room_key is None:
            resolved_room_key = _extract_str(payload, "unit_key")
        digest = _payload_digest(payload)
        if digest == last_digest:
            return
        try:
            connection.send_message(websocket_api.event_message(msg_id, payload))
        except Exception:
            _LOGGER.debug(
                "Failed sending WS push payload for subscription %s",
                msg_id,
                exc_info=True,
            )
            return
        last_digest = digest

    @callback
    def _on_signal(
        updated_entry_id: str | None,
        updated_room_key: str | None = None,
        topic: str = FRONTEND_TOPIC_ALL,
    ) -> None:
        nonlocal pending_handle
        if (
            not active
            or not _topic_matches(topic, topics)
            or not _matches_scope(target_entry_id, updated_entry_id)
            or not _matches_scope(resolved_room_key, updated_room_key)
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
    connection.send_message(websocket_api.event_message(msg_id, initial))
