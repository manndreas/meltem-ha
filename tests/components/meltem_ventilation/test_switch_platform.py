"""Tests for the Meltem switch platform."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.const import STATE_OFF, STATE_ON
from homeassistant.core import State

from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState
from custom_components.meltem_ventilation.switch import (
    MeltemIntensiveSwitch,
    MeltemLinkAirflowSwitch,
)

from .common import TEST_ENTRY_ID, mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)


def _switch(
    state: RoomState | None = None,
    *,
    optimistic: bool | None = None,
) -> MeltemIntensiveSwitch:
    coordinator = mock_coordinator()
    coordinator.last_update_success = True
    coordinator.room_available.return_value = True
    coordinator.read_group_fresh.return_value = True
    coordinator.optimistic_intensive.return_value = optimistic
    coordinator.safe_data = {"unit_1": state or RoomState()}
    return MeltemIntensiveSwitch(coordinator, _ROOM)


@pytest.mark.parametrize(
    ("intensive_active", "optimistic", "is_on"),
    [
        pytest.param(True, None, True, id="running"),
        pytest.param(False, None, False, id="not-running"),
        pytest.param(None, None, None, id="mode-status-unreadable"),
        pytest.param(False, True, True, id="pending-write-before-confirmation"),
    ],
)
def test_is_on_reports_the_override(
    intensive_active: bool | None, optimistic: bool | None, is_on: bool | None
) -> None:
    switch = _switch(RoomState(intensive_active=intensive_active), optimistic=optimistic)

    assert switch.is_on is is_on


def test_available_when_intensive_status_is_stale() -> None:
    switch = _switch(RoomState(intensive_active=True))
    with (
        patch.object(switch.coordinator, "read_group_available", return_value=False) as available,
        patch.object(switch.coordinator, "read_group_fresh", return_value=False),
    ):
        assert switch.available is True
        assert switch.is_on is None
        available.assert_not_called()


@pytest.mark.parametrize("pending", [True, False])
def test_pending_override_is_visible_with_stale_readback(pending: bool) -> None:
    switch = _switch(RoomState(intensive_active=pending), optimistic=pending)
    with patch.object(switch.coordinator, "read_group_fresh", return_value=False):
        assert switch.is_on is pending


def test_intensive_status_has_its_own_read_health_group() -> None:
    assert MeltemDataUpdateCoordinator.read_group_for_entity("intensive") == "intensive"


async def test_turning_on_starts_the_override() -> None:
    switch = _switch()

    with patch.object(
        switch.coordinator, "async_activate_intensive", new_callable=AsyncMock
    ) as activate:
        await switch.async_turn_on()

    activate.assert_awaited_once_with("unit_1")


async def test_turning_off_cancels_the_override() -> None:
    switch = _switch(RoomState(intensive_active=True))

    with patch.object(
        switch.coordinator, "async_deactivate_intensive", new_callable=AsyncMock
    ) as deactivate:
        await switch.async_turn_off()

    deactivate.assert_awaited_once_with("unit_1")


def test_unique_id_uses_the_intensive_key() -> None:
    assert _switch().unique_id == f"meltem_ventilation_{TEST_ENTRY_ID}_unit_1_intensive"


class TestLinkAirflowSwitch:
    def test_defaults_off_stays_available_and_toggles_coordinator(self) -> None:
        coordinator = mock_coordinator()
        coordinator.last_update_success = False
        coordinator.room_available.return_value = False
        coordinator.airflow_linked.return_value = False
        switch = MeltemLinkAirflowSwitch(coordinator, _ROOM)

        assert switch.unique_id == f"meltem_ventilation_{TEST_ENTRY_ID}_unit_1_link_airflow"
        assert switch.available is True
        assert switch.is_on is False

    async def test_turn_on_and_off_update_coordinator(self) -> None:
        coordinator = mock_coordinator()
        switch = MeltemLinkAirflowSwitch(coordinator, _ROOM)

        await switch.async_turn_on()
        coordinator.set_airflow_linked.assert_called_with("unit_1", True)

        await switch.async_turn_off()
        coordinator.set_airflow_linked.assert_called_with("unit_1", False)

    @pytest.mark.parametrize(
        ("last_state", "expected"),
        [
            (State("switch.unit_1_link_airflow", STATE_ON), True),
            (State("switch.unit_1_link_airflow", STATE_OFF), False),
            (None, None),
        ],
    )
    async def test_restores_previous_state_on_startup(
        self, last_state: State | None, expected: bool | None
    ) -> None:
        coordinator = mock_coordinator()
        switch = MeltemLinkAirflowSwitch(coordinator, _ROOM)

        with (
            patch("homeassistant.helpers.update_coordinator.CoordinatorEntity.async_added_to_hass"),
            patch("homeassistant.helpers.restore_state.RestoreEntity.async_added_to_hass"),
            patch.object(switch, "async_get_last_state", new=AsyncMock(return_value=last_state)),
        ):
            await switch.async_added_to_hass()

        if expected is None:
            coordinator.set_airflow_linked.assert_not_called()
        else:
            coordinator.set_airflow_linked.assert_called_once_with("unit_1", expected)

    async def test_disabling_switch_uncouples_airflow_while_shutdown_leaves_it(self) -> None:
        coordinator = mock_coordinator()
        coordinator.polling_stopped = False
        switch = MeltemLinkAirflowSwitch(coordinator, _ROOM)

        with patch("homeassistant.helpers.entity.Entity.async_will_remove_from_hass"):
            await switch.async_will_remove_from_hass()
        coordinator.set_airflow_linked.assert_called_once_with("unit_1", False)

        coordinator.set_airflow_linked.reset_mock()
        coordinator.polling_stopped = True
        with patch("homeassistant.helpers.entity.Entity.async_will_remove_from_hass"):
            await switch.async_will_remove_from_hass()
        coordinator.set_airflow_linked.assert_not_called()
