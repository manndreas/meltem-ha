"""Shared helpers for frontend WebSocket API tests."""

from __future__ import annotations

import asyncio
from collections.abc import Callable, Mapping
from typing import Any, cast

from homeassistant.components import websocket_api
from homeassistant.const import EVENT_HOMEASSISTANT_STOP
from homeassistant.core import HomeAssistant
from homeassistant.helpers.dispatcher import DATA_DISPATCHER

from custom_components.meltem_ventilation.frontend.const import (
    SIGNAL_FRONTEND_UPDATE,
)
from custom_components.meltem_ventilation.frontend.subscriptions import (
    ALL_SUBSCRIPTION_TOPICS,
    FrontendUpdateTopic,
    subscribe_widget_payload,
)

from ._frontend_helpers import (
    FakeWsConnection,
)


async def _flush_coalesced() -> None:
    """Drain zero-delay ``call_later(0, ...)`` callbacks deterministically."""
    await asyncio.sleep(0)
    await asyncio.sleep(0)


def _subscribe_payload(
    hass: HomeAssistant,
    conn: FakeWsConnection,
    msg_id: int,
    *,
    build_payload: Callable[[], Mapping[str, object]],
    topics: frozenset[FrontendUpdateTopic] = ALL_SUBSCRIPTION_TOPICS,
    scope_to_room: bool = True,
) -> None:
    """Invoke ``subscribe_widget_payload`` with a ``FakeWsConnection`` test double."""
    subscribe_widget_payload(
        hass,
        cast(websocket_api.ActiveConnection, conn),
        msg_id,
        build_payload=build_payload,
        topics=topics,
        scope_to_room=scope_to_room,
    )


def _stop_listener_count(hass: HomeAssistant) -> int:
    """Return the active ``EVENT_HOMEASSISTANT_STOP`` listener count on ``hass.bus``."""
    return hass.bus.async_listeners().get(EVENT_HOMEASSISTANT_STOP, 0)


def _assert_no_subscription_leaks(hass: HomeAssistant, expected_stop_listeners: int) -> None:
    """Verify neither dispatcher nor HA-stop listeners remain attached."""
    assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})
    assert _stop_listener_count(hass) == expected_stop_listeners


def _without_server_clock(payload: Mapping[str, Any]) -> dict[str, Any]:
    """Return ``payload`` without the volatile ``server_now_utc`` timestamp."""
    return {key: value for key, value in payload.items() if key != "server_now_utc"}
