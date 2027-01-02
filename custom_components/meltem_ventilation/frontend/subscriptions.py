"""Home Assistant WebSocket push subscriptions for reactive Meltem frontend cards."""

from __future__ import annotations

import asyncio
import hashlib
import json
import logging
from collections.abc import Callable, Mapping
from dataclasses import dataclass, replace
from typing import Any, Final, Literal

from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import CALLBACK_TYPE, Event, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_connect, async_dispatcher_send

from ..coercion import opt_str
from ..const import DOMAIN
from ..i18n import t
from .const import SIGNAL_FRONTEND_UPDATE

__all__ = [
    "ALL_SUBSCRIPTION_TOPICS",
    "FRONTEND_TOPIC_ALL",
    "FRONTEND_TOPIC_CLIMATE",
    "FRONTEND_TOPIC_CONFIG",
    "FRONTEND_TOPIC_DIAGNOSTICS",
    "FRONTEND_TOPIC_FILTERS",
    "FRONTEND_TOPIC_FLOW",
    "FRONTEND_TOPIC_GATEWAY",
    "FRONTEND_TOPIC_HEALTH",
    "FRONTEND_TOPIC_ROOM",
    "FRONTEND_TOPIC_SCHEDULE",
    "FRONTEND_TOPIC_SETTINGS",
    "MAX_SUBSCRIPTIONS_PER_CONNECTION",
    "FrontendBroker",
    "FrontendUpdateTopic",
    "SharedStreamKey",
    "async_notify_frontend_update",
    "get_frontend_broker",
    "subscribe_widget_payload",
]

_LOGGER = logging.getLogger(__name__)
# Coalesce rapid multi-entity updates into a single WS payload build/push.
_COALESCE_DELAY_SECONDS: Final = 0.05
# Bound per-connection push subscriptions to prevent unbounded listener fan-out.
MAX_SUBSCRIPTIONS_PER_CONNECTION: Final = 64
# Auto-detach dead sockets after repeated consecutive delivery failures while
# tolerating isolated transient send hiccups.
_MAX_CONSECUTIVE_SEND_FAILURES: Final = 3
_BROKERS_DATA_KEY: Final = f"{DOMAIN}_frontend_brokers"

# Legacy id-keyed fallback dict retained empty; active subscriptions are counted
# directly from ``connection.subscriptions`` so dead connections can never leak.
_ACTIVE_SUBSCRIPTIONS_BY_ID: Final[dict[int, int]] = {}


def _active_subscription_count(connection: websocket_api.ActiveConnection) -> int:
    return sum(
        1
        for unsub in connection.subscriptions.values()
        if isinstance(owner := getattr(unsub, "__self__", None), _ClientSubscription)
        and owner.active
    )


type FrontendUpdateTopic = Literal[
    "all",
    "config",
    "room",
    "diagnostics",
    "flow",
    "climate",
    "settings",
    "schedule",
    "filters",
    "health",
    "gateway",
]

FRONTEND_TOPIC_ALL: Final[FrontendUpdateTopic] = "all"
FRONTEND_TOPIC_CONFIG: Final[FrontendUpdateTopic] = "config"
FRONTEND_TOPIC_ROOM: Final[FrontendUpdateTopic] = "room"
FRONTEND_TOPIC_DIAGNOSTICS: Final[FrontendUpdateTopic] = "diagnostics"
FRONTEND_TOPIC_FLOW: Final[FrontendUpdateTopic] = "flow"
FRONTEND_TOPIC_CLIMATE: Final[FrontendUpdateTopic] = "climate"
FRONTEND_TOPIC_SETTINGS: Final[FrontendUpdateTopic] = "settings"
FRONTEND_TOPIC_SCHEDULE: Final[FrontendUpdateTopic] = "schedule"
FRONTEND_TOPIC_FILTERS: Final[FrontendUpdateTopic] = "filters"
FRONTEND_TOPIC_HEALTH: Final[FrontendUpdateTopic] = "health"
FRONTEND_TOPIC_GATEWAY: Final[FrontendUpdateTopic] = "gateway"

ALL_SUBSCRIPTION_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {
        FRONTEND_TOPIC_ROOM,
        FRONTEND_TOPIC_FLOW,
        FRONTEND_TOPIC_CLIMATE,
        FRONTEND_TOPIC_SETTINGS,
        FRONTEND_TOPIC_SCHEDULE,
        FRONTEND_TOPIC_FILTERS,
        FRONTEND_TOPIC_HEALTH,
        FRONTEND_TOPIC_GATEWAY,
        FRONTEND_TOPIC_DIAGNOSTICS,
    }
)
_WILDCARD_TOPICS: Final[frozenset[FrontendUpdateTopic]] = frozenset(
    {FRONTEND_TOPIC_ALL, FRONTEND_TOPIC_CONFIG}
)
# Pure wall-clock fields whose value drifts even when no ventilation state changed.
_VOLATILE_CLOCK_KEYS: Final[frozenset[str]] = frozenset({"server_now_utc", "today_minute_of_day"})


@dataclass(frozen=True, slots=True)
class SharedStreamKey:
    """Coalescing key for cross-client shared widget push streams."""

    widget_type: str
    entry_id: str | None
    scope_key: str | None
    is_admin: bool
    language: str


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


class _ClientSubscription:
    """One client tab's handle attached to a shared coalesced broker stream."""

    __slots__ = (
        "_unsub_dispatcher",
        "active",
        "build_for_admin",
        "check_is_admin",
        "connection",
        "consecutive_send_failures",
        "is_admin",
        "last_digest",
        "msg_id",
        "require_admin",
        "stream",
    )

    def __init__(
        self,
        hass: HomeAssistant,
        connection: websocket_api.ActiveConnection,
        msg_id: int,
        *,
        stream: _CoalescedStream,
        initial_digest: bytes,
        is_admin: bool,
        check_is_admin: Callable[[], bool] | None,
        require_admin: bool,
        build_for_admin: Callable[[bool], Mapping[str, Any]] | None,
    ) -> None:
        self.connection = connection
        self.msg_id = msg_id
        self.stream = stream
        self.last_digest = initial_digest
        self.is_admin = is_admin
        self.check_is_admin = check_is_admin
        self.require_admin = require_admin
        self.build_for_admin = build_for_admin
        self.consecutive_send_failures = 0
        self.active = True
        self._unsub_dispatcher: CALLBACK_TYPE = async_dispatcher_connect(
            hass, SIGNAL_FRONTEND_UPDATE, self._on_signal
        )

    @callback
    def _on_signal(
        self,
        updated_entry_id: str | None,
        updated_room_key: str | None = None,
        topic: str = FRONTEND_TOPIC_ALL,
    ) -> None:
        if not self.active:
            return
        self.stream.notify(updated_entry_id, updated_room_key, topic)

    @callback
    def unsubscribe(self) -> None:
        """Detach this client from its shared stream and dispatcher idempotently."""

        if not self.active:
            return
        self.active = False
        unsub_dispatcher = self._unsub_dispatcher
        self._unsub_dispatcher = _noop_unsubscribe
        unsub_dispatcher()
        self.stream.remove_subscriber(self)


class _CoalescedStream:
    """Shared coalescing payload builder fanning one build out to matching client tabs."""

    __slots__ = (
        "_broker",
        "_build_payload",
        "_hass",
        "_pending_handle",
        "_resolved_room_key",
        "_scope_to_room",
        "_subscribers",
        "_target_entry_id",
        "_topics",
        "key",
    )

    def __init__(
        self,
        hass: HomeAssistant,
        broker: FrontendBroker,
        key: SharedStreamKey | object,
        *,
        build_payload: Callable[[], Mapping[str, Any]],
        topics: frozenset[FrontendUpdateTopic],
        scope_to_room: bool,
        initial: Mapping[str, Any],
    ) -> None:
        self._hass = hass
        self._broker = broker
        self.key = key
        self._build_payload = build_payload
        self._topics = topics
        self._scope_to_room = scope_to_room
        self._target_entry_id: str | None = None
        self._resolved_room_key: str | None = None
        self._update_scope(initial)
        self._pending_handle: asyncio.TimerHandle | None = None
        self._subscribers: list[_ClientSubscription] = []

    @property
    def subscriber_count(self) -> int:
        return len(self._subscribers)

    @callback
    def add_subscriber(self, subscriber: _ClientSubscription) -> None:
        self._subscribers.append(subscriber)

    @callback
    def remove_subscriber(self, subscriber: _ClientSubscription) -> None:
        try:
            self._subscribers.remove(subscriber)
        except ValueError:
            return
        if not self._subscribers:
            self.cancel_pending()
            self._broker.release_stream(self)

    @callback
    def cancel_pending(self) -> None:
        if self._pending_handle is not None:
            self._pending_handle.cancel()
            self._pending_handle = None

    @callback
    def _update_scope(self, payload: Mapping[str, Any]) -> None:
        self._target_entry_id = opt_str(payload.get("entry_id"))
        if self._scope_to_room:
            self._resolved_room_key = opt_str(payload.get("unit_key"))

    @callback
    def notify(
        self,
        updated_entry_id: str | None,
        updated_room_key: str | None,
        topic: str,
    ) -> None:
        if (
            self._pending_handle is not None
            or not self._subscribers
            or self._hass.is_stopping
            or not _topic_matches(topic, self._topics)
            or not _matches_scope(self._target_entry_id, updated_entry_id)
            or not _matches_scope(self._resolved_room_key, updated_room_key)
        ):
            return
        self._pending_handle = self._hass.loop.call_later(_COALESCE_DELAY_SECONDS, self._flush)

    @callback
    def _partition_subscribers(
        self,
    ) -> tuple[list[_ClientSubscription], dict[bool, list[_ClientSubscription]]]:
        same_role: list[_ClientSubscription] = []
        role_changed: dict[bool, list[_ClientSubscription]] = {}
        for sub in tuple(self._subscribers):
            if not sub.active:
                continue
            if sub.check_is_admin is not None:
                live_admin = sub.check_is_admin()
                if sub.require_admin and not live_admin:
                    sub.connection.subscriptions.pop(sub.msg_id, None)
                    sub.unsubscribe()
                    continue
                if live_admin != sub.is_admin:
                    role_changed.setdefault(live_admin, []).append(sub)
                    continue
            same_role.append(sub)
        return same_role, role_changed

    @callback
    def _send_to_subscribers(
        self,
        subscribers: list[_ClientSubscription],
        payload: Mapping[str, Any],
        digest: bytes,
    ) -> None:
        for sub in subscribers:
            if not sub.active or self._hass.is_stopping:
                continue
            if digest == sub.last_digest:
                continue
            try:
                sub.connection.send_message(websocket_api.event_message(sub.msg_id, payload))
            except Exception:
                sub.consecutive_send_failures += 1
                _LOGGER.debug(
                    "Failed sending WS push payload for subscription %s",
                    sub.msg_id,
                    exc_info=True,
                )
                if sub.consecutive_send_failures >= _MAX_CONSECUTIVE_SEND_FAILURES:
                    sub.connection.subscriptions.pop(sub.msg_id, None)
                    sub.unsubscribe()
                continue
            sub.consecutive_send_failures = 0
            sub.last_digest = digest

    @callback
    def _build_and_deliver(
        self,
        subscribers: list[_ClientSubscription],
        builder: Callable[[], Mapping[str, Any]],
    ) -> None:
        try:
            payload = builder()
            digest = _payload_digest(payload)
        except Exception:
            _LOGGER.debug(
                "Failed building WS push payload for stream %s",
                self.key,
                exc_info=True,
            )
            return
        if self._hass.is_stopping:
            return
        self._update_scope(payload)
        self._send_to_subscribers(subscribers, payload, digest)

    @callback
    def _migrate_and_deliver(
        self,
        live_admin: bool,
        moved: list[_ClientSubscription],
    ) -> None:
        representative = moved[0]
        build_for_admin = representative.build_for_admin
        if build_for_admin is None:
            return
        try:
            payload = build_for_admin(live_admin)
            digest = _payload_digest(payload)
        except Exception:
            _LOGGER.debug(
                "Failed building role-adjusted WS push payload for stream %s",
                self.key,
                exc_info=True,
            )
            return
        if self._hass.is_stopping:
            return
        if isinstance(self.key, SharedStreamKey):
            target_key: SharedStreamKey | object = replace(self.key, is_admin=live_admin)
            target_stream = self._broker.get_or_create_stream(
                target_key,
                build_payload=lambda: build_for_admin(live_admin),
                topics=self._topics,
                scope_to_room=self._scope_to_room,
                initial=payload,
            )
            for sub in moved:
                if not sub.active:
                    continue
                self.remove_subscriber(sub)
                sub.is_admin = live_admin
                sub.stream = target_stream
                target_stream.add_subscriber(sub)
            target_stream._update_scope(payload)
            target_stream._send_to_subscribers(moved, payload, digest)
            return
        self._send_to_subscribers(moved, payload, digest)

    @callback
    def _flush(self) -> None:
        self._pending_handle = None
        if not self._subscribers or self._hass.is_stopping:
            return
        same_role, role_changed = self._partition_subscribers()
        if same_role:
            self._build_and_deliver(same_role, self._build_payload)
        for live_admin, moved in role_changed.items():
            self._migrate_and_deliver(live_admin, moved)

    @callback
    def shutdown(self) -> None:
        self.cancel_pending()
        for sub in tuple(self._subscribers):
            sub.unsubscribe()


class FrontendBroker:
    """Per-entry broker sharing coalesced widget push streams across browser tabs."""

    __slots__ = ("_entry_id", "_hass", "_streams", "_unsub_stop")

    def __init__(self, hass: HomeAssistant, entry_id: str | None = None) -> None:
        self._hass = hass
        self._entry_id = entry_id
        self._streams: dict[SharedStreamKey | object, _CoalescedStream] = {}
        self._unsub_stop: CALLBACK_TYPE | None = None

    @property
    def entry_id(self) -> str | None:
        """Return the config entry ID managed by this broker, or ``None`` if unscoped."""

        return self._entry_id

    @property
    def stream_count(self) -> int:
        """Return the number of distinct coalesced streams active in this broker."""

        return len(self._streams)

    @property
    def subscriber_count(self) -> int:
        """Return the total number of active client subscriptions across all streams."""

        return sum(stream.subscriber_count for stream in self._streams.values())

    @callback
    def _ensure_stop_listener(self) -> None:
        if self._unsub_stop is None:
            self._unsub_stop = self._hass.bus.async_listen_once(
                EVENT_HOMEASSISTANT_STOP, self._on_hass_stop
            )

    @callback
    def get_or_create_stream(
        self,
        key: SharedStreamKey | object,
        *,
        build_payload: Callable[[], Mapping[str, Any]],
        topics: frozenset[FrontendUpdateTopic],
        scope_to_room: bool,
        initial: Mapping[str, Any],
    ) -> _CoalescedStream:
        stream = self._streams.get(key)
        if stream is None:
            self._ensure_stop_listener()
            stream = _CoalescedStream(
                self._hass,
                self,
                key,
                build_payload=build_payload,
                topics=topics,
                scope_to_room=scope_to_room,
                initial=initial,
            )
            self._streams[key] = stream
        return stream

    @callback
    def subscribe(
        self,
        connection: websocket_api.ActiveConnection,
        msg_id: int,
        *,
        build_payload: Callable[[], Mapping[str, Any]],
        topics: frozenset[FrontendUpdateTopic],
        scope_to_room: bool,
        initial: Mapping[str, Any],
        share_key: SharedStreamKey | None = None,
        is_admin: bool = False,
        check_is_admin: Callable[[], bool] | None = None,
        require_admin: bool = False,
        build_for_admin: Callable[[bool], Mapping[str, Any]] | None = None,
    ) -> _ClientSubscription:
        stream_key: SharedStreamKey | object = share_key if share_key is not None else object()
        stream = self.get_or_create_stream(
            stream_key,
            build_payload=build_payload,
            topics=topics,
            scope_to_room=scope_to_room,
            initial=initial,
        )
        try:
            client = _ClientSubscription(
                self._hass,
                connection,
                msg_id,
                stream=stream,
                initial_digest=_payload_digest(initial),
                is_admin=is_admin,
                check_is_admin=check_is_admin,
                require_admin=require_admin,
                build_for_admin=build_for_admin,
            )
        except BaseException:
            if stream.subscriber_count == 0:
                self.release_stream(stream)
            raise
        stream.add_subscriber(client)
        return client

    @callback
    def release_stream(self, stream: _CoalescedStream) -> None:
        if self._streams.get(stream.key) is stream:
            del self._streams[stream.key]
        if not self._streams:
            self._detach_if_empty()

    @callback
    def _detach_if_empty(self) -> None:
        if self._unsub_stop is not None:
            unsub_stop = self._unsub_stop
            self._unsub_stop = None
            unsub_stop()
        brokers: dict[str | None, FrontendBroker] | None = self._hass.data.get(_BROKERS_DATA_KEY)
        if brokers is not None and brokers.get(self._entry_id) is self:
            del brokers[self._entry_id]
            if not brokers:
                self._hass.data.pop(_BROKERS_DATA_KEY, None)

    @callback
    def _on_hass_stop(self, _event: Event[Any]) -> None:
        self._unsub_stop = None
        self.shutdown()

    @callback
    def shutdown(self) -> None:
        """Cancel pending coalesced timers and unsubscribe every active client."""

        for stream in tuple(self._streams.values()):
            stream.shutdown()
        self._streams.clear()
        self._detach_if_empty()


@callback
def get_frontend_broker(
    hass: HomeAssistant,
    entry_id: str | None = None,
) -> FrontendBroker:
    """Return the per-config-entry ``FrontendBroker`` registered on ``hass``."""

    brokers: dict[str | None, FrontendBroker] = hass.data.setdefault(_BROKERS_DATA_KEY, {})
    broker = brokers.get(entry_id)
    if broker is None:
        broker = FrontendBroker(hass, entry_id=entry_id)
        brokers[entry_id] = broker
    return broker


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
    share_key: SharedStreamKey
    | Callable[[Mapping[str, Any]], SharedStreamKey | None]
    | None = None,
    is_admin: bool = False,
    check_is_admin: Callable[[], bool] | None = None,
    require_admin: bool = False,
    build_for_admin: Callable[[bool], Mapping[str, Any]] | None = None,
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
    resolved_share_key = share_key(initial) if callable(share_key) else share_key
    broker_entry_id = (
        resolved_share_key.entry_id
        if resolved_share_key is not None
        else opt_str(initial.get("entry_id"))
    )
    broker = get_frontend_broker(hass, broker_entry_id)
    subscription = broker.subscribe(
        connection,
        msg_id,
        build_payload=build_payload,
        topics=topics,
        scope_to_room=scope_to_room,
        initial=initial,
        share_key=resolved_share_key,
        is_admin=is_admin,
        check_is_admin=check_is_admin,
        require_admin=require_admin,
        build_for_admin=build_for_admin,
    )
    _send_initial(connection, msg_id, initial, subscription.unsubscribe)
