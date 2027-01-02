"""Home Assistant WebSocket push subscriptions for reactive Meltem frontend cards."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections.abc import Callable, Mapping
from typing import Any, Final, Literal
from weakref import WeakKeyDictionary

from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send

from ..coercion import opt_str
from ..i18n import t
from .const import SIGNAL_FRONTEND_UPDATE

__all__ = [
    "ALL_SUBSCRIPTION_TOPICS",
    "FRONTEND_TOPIC_ALL",
    "FRONTEND_TOPIC_CONFIG",
    "FRONTEND_TOPIC_DIAGNOSTICS",
    "FRONTEND_TOPIC_ROOM",
    "MAX_SUBSCRIPTIONS_PER_CONNECTION",
    "FrontendUpdateTopic",
    "async_notify_frontend_update",
    "subscribe_widget_payload",
]

_LOGGER = logging.getLogger(__name__)
# Coalesce rapid multi-entity updates into a single WS payload build/push.
_COALESCE_DELAY_SECONDS: Final = 0.05
# Bound per-connection push subscriptions to prevent unbounded listener fan-out.
MAX_SUBSCRIPTIONS_PER_CONNECTION: Final = 64

# Track active Meltem subscriptions per connection without holding strong
# references that would keep disconnected connections alive. Home Assistant's
# ActiveConnection uses __slots__ without __weakref__, so non-weakrefable
# connections fall back to keying by id(connection) (cleaned up in unsubscribe()).
_ACTIVE_SUBSCRIPTIONS_WEAK: WeakKeyDictionary[Any, int] = WeakKeyDictionary()
_ACTIVE_SUBSCRIPTIONS_BY_ID: dict[int, int] = {}


def _active_subscription_count(connection: websocket_api.ActiveConnection) -> int:
    try:
        return _ACTIVE_SUBSCRIPTIONS_WEAK.get(connection, 0)
    except TypeError:
        return _ACTIVE_SUBSCRIPTIONS_BY_ID.get(id(connection), 0)


def _increment_subscription_count(connection: websocket_api.ActiveConnection) -> None:
    try:
        _ACTIVE_SUBSCRIPTIONS_WEAK[connection] = _ACTIVE_SUBSCRIPTIONS_WEAK.get(connection, 0) + 1
    except TypeError:
        conn_id = id(connection)
        _ACTIVE_SUBSCRIPTIONS_BY_ID[conn_id] = _ACTIVE_SUBSCRIPTIONS_BY_ID.get(conn_id, 0) + 1


def _decrement_subscription_count(connection: websocket_api.ActiveConnection) -> None:
    try:
        current = _ACTIVE_SUBSCRIPTIONS_WEAK.get(connection, 0)
        if current <= 1:
            _ACTIVE_SUBSCRIPTIONS_WEAK.pop(connection, None)
        else:
            _ACTIVE_SUBSCRIPTIONS_WEAK[connection] = current - 1
    except TypeError:
        conn_id = id(connection)
        current = _ACTIVE_SUBSCRIPTIONS_BY_ID.get(conn_id, 0)
        if current <= 1:
            _ACTIVE_SUBSCRIPTIONS_BY_ID.pop(conn_id, None)
        else:
            _ACTIVE_SUBSCRIPTIONS_BY_ID[conn_id] = current - 1


type FrontendUpdateTopic = Literal["all", "room", "diagnostics", "config"]

FRONTEND_TOPIC_ALL: Final[FrontendUpdateTopic] = "all"
FRONTEND_TOPIC_ROOM: Final[FrontendUpdateTopic] = "room"
FRONTEND_TOPIC_DIAGNOSTICS: Final[FrontendUpdateTopic] = "diagnostics"
FRONTEND_TOPIC_CONFIG: Final[FrontendUpdateTopic] = "config"
ALL_SUBSCRIPTION_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {FRONTEND_TOPIC_ROOM, FRONTEND_TOPIC_DIAGNOSTICS}
)
_WILDCARD_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {FRONTEND_TOPIC_ALL, FRONTEND_TOPIC_CONFIG}
)
# Pure wall-clock fields whose value drifts even when no ventilation state changed.
_VOLATILE_CLOCK_KEYS: Final[frozenset[str]] = frozenset({"server_now_utc", "today_minute_of_day"})


def _payload_digest(payload: Mapping[str, Any]) -> bytes:
    """Hash semantic payload content while ignoring wall-clock timestamp fields."""

    semantic = {k: v for k, v in payload.items() if k not in _VOLATILE_CLOCK_KEYS}
    encoded = json.dumps(semantic, sort_keys=True, separators=(",", ":"), default=str).encode(
        "utf-8"
    )
    return hashlib.blake2b(encoded, digest_size=16).digest()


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


def _matches_scope(expected: str | None, actual: str | None) -> bool:
    """Return True when an optional broadcast scope matches the subscription scope."""

    return expected is None or actual is None or actual == expected


@callback
def _noop_unsubscribe() -> None:
    """No-op unsubscribe callback used after teardown or while HA is stopping."""


@callback
def _send_initial(
    connection: websocket_api.ActiveConnection,
    msg_id: int,
    initial: Mapping[str, Any],
    unsubscribe: CALLBACK_TYPE,
) -> None:
    """Register unsubscribe, send result, and emit the initial event atomically."""

    # Tear down any existing subscription reusing this msg_id before overwriting it so its
    # listeners, timers, and per-connection quota slot are never orphaned.
    prior = connection.subscriptions.get(msg_id)
    if prior is not None:
        try:
            prior()
        except Exception:
            _LOGGER.debug(
                "Failed disconnecting previous subscription for msg_id %s",
                msg_id,
                exc_info=True,
            )
    # HA WS protocol requires registering unsubscribe and sending result before any event.
    connection.subscriptions[msg_id] = unsubscribe
    try:
        connection.send_result(msg_id)
        connection.send_message(websocket_api.event_message(msg_id, initial))
    except BaseException:
        unsubscribe()
        connection.subscriptions.pop(msg_id, None)
        raise


class _WidgetSubscription:
    """Coalesced, scope-filtered WebSocket push subscription for one widget stream."""

    __slots__ = (
        "_active",
        "_build_payload",
        "_connection",
        "_hass",
        "_last_digest",
        "_msg_id",
        "_pending_handle",
        "_resolved_room_key",
        "_scope_to_room",
        "_target_entry_id",
        "_topics",
        "_unsub_dispatcher",
        "_unsub_stop",
    )

    def __init__(
        self,
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg_id: int,
        *,
        build_payload: Callable[[], Mapping[str, Any]],
        topics: frozenset[FrontendUpdateTopic],
        scope_to_room: bool,
        initial: Mapping[str, Any],
    ) -> None:
        self._hass = hass
        self._connection = connection
        self._msg_id = msg_id
        self._build_payload = build_payload
        self._topics = topics
        self._scope_to_room = scope_to_room
        self._target_entry_id: str | None = None
        self._resolved_room_key: str | None = None
        self._update_scope(initial)
        self._last_digest = _payload_digest(initial)
        self._pending_handle: asyncio.TimerHandle | None = None
        self._active = True
        self._unsub_dispatcher: CALLBACK_TYPE = async_dispatcher_connect(
            hass, SIGNAL_FRONTEND_UPDATE, self._on_signal
        )
        self._unsub_stop: CALLBACK_TYPE | None = hass.bus.async_listen_once(
            EVENT_HOMEASSISTANT_STOP, self._on_hass_stop
        )
        _increment_subscription_count(connection)

    @callback
    def _update_scope(self, payload: Mapping[str, Any]) -> None:
        self._target_entry_id = opt_str(payload.get("entry_id"))
        if self._scope_to_room:
            self._resolved_room_key = opt_str(payload.get("unit_key"))

    @callback
    def _flush(self) -> None:
        self._pending_handle = None
        try:
            payload = self._build_payload()
            digest = _payload_digest(payload)
        except Exception:
            _LOGGER.debug(
                "Failed building WS push payload for subscription %s",
                self._msg_id,
                exc_info=True,
            )
            return
        if not self._active or self._hass.is_stopping:
            return
        self._update_scope(payload)
        if digest == self._last_digest:
            return
        try:
            self._connection.send_message(websocket_api.event_message(self._msg_id, payload))
        except Exception:
            _LOGGER.debug(
                "Failed sending WS push payload for subscription %s",
                self._msg_id,
                exc_info=True,
            )
            return
        self._last_digest = digest

    @callback
    def _on_signal(
        self,
        updated_entry_id: str | None,
        updated_room_key: str | None = None,
        topic: str = FRONTEND_TOPIC_ALL,
    ) -> None:
        if (
            not self._active
            or self._hass.is_stopping
            or not _topic_matches(topic, self._topics)
            or not _matches_scope(self._target_entry_id, updated_entry_id)
            or not _matches_scope(self._resolved_room_key, updated_room_key)
        ):
            return
        if self._pending_handle is None:
            self._pending_handle = self._hass.loop.call_later(_COALESCE_DELAY_SECONDS, self._flush)

    @callback
    def _on_hass_stop(self, _event: Event[Any]) -> None:
        self._unsub_stop = None
        self.unsubscribe()

    @callback
    def unsubscribe(self) -> None:
        """Cancel pending flushes and detach dispatcher/stop listeners idempotently."""

        if not self._active:
            return
        self._active = False
        _decrement_subscription_count(self._connection)
        if self._pending_handle is not None:
            self._pending_handle.cancel()
            self._pending_handle = None
        unsub_dispatcher = self._unsub_dispatcher
        self._unsub_dispatcher = _noop_unsubscribe
        unsub_dispatcher()
        if self._unsub_stop is not None:
            unsub_stop = self._unsub_stop
            self._unsub_stop = None
            unsub_stop()


@callback
def subscribe_widget_payload(
    hass: HomeAssistant,
    connection: websocket_api.ActiveConnection,
    msg_id: int,
    *,
    build_payload: Callable[[], Mapping[str, Any]],
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS,
    scope_to_room: bool = True,
    language: str | None = None,
) -> None:
    """Send initial payload and push coalesced changed updates until client unsubscribes."""

    if _active_subscription_count(connection) >= MAX_SUBSCRIPTIONS_PER_CONNECTION:
        lang = opt_str(language) or getattr(hass.config, "language", None)
        connection.send_error(
            msg_id,
            "too_many_subscriptions",
            t(lang, "ws_errors.too_many_subscriptions"),
        )
        return
    initial = build_payload()
    if hass.is_stopping:
        _send_initial(connection, msg_id, initial, _noop_unsubscribe)
        return
    subscription = _WidgetSubscription(
        hass,
        connection,
        msg_id,
        build_payload=build_payload,
        topics=topics,
        scope_to_room=scope_to_room,
        initial=initial,
    )
    _send_initial(connection, msg_id, initial, subscription.unsubscribe)
