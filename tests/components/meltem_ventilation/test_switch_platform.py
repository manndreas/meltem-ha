"""Tests for the Meltem switch platform."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import STATE_OFF, STATE_ON, STATE_UNAVAILABLE, STATE_UNKNOWN, Platform
from homeassistant.core import HomeAssistant, State
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import Entity

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
)
from custom_components.meltem_ventilation.switch import (
    MeltemIntensiveSwitch,
    MeltemLinkAirflowSwitch,
    async_setup_entry,
)

from .common import TEST_ENTRY_ID, mock_coordinator, patch_meltem_client, setup_meltem_entry

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
_ROOM_DATA = [
    {
        "key": "unit_1",
        "name": "Unit 1",
        "slave": 2,
        "profile": "ii_plain",
        "preview": "ID 1 | basic",
    }
]


def _switch(
    state: RoomState | None = None,
    *,
    optimistic: bool | None = None,
) -> MeltemIntensiveSwitch:
    coordinator = mock_coordinator(data={"unit_1": state or RoomState()})
    coordinator.optimistic_intensive.return_value = optimistic
    return MeltemIntensiveSwitch(coordinator, _ROOM)


def _link_switch() -> MeltemLinkAirflowSwitch:
    return MeltemLinkAirflowSwitch(mock_coordinator(), _ROOM)


@pytest.mark.parametrize("build", [_switch, _link_switch], ids=("intensive", "link-airflow"))
def test_switch_entities_are_primary_controls(
    build: Callable[[], MeltemIntensiveSwitch | MeltemLinkAirflowSwitch],
) -> None:
    assert build().entity_category is None


async def test_setup_entry_creates_only_supported_switch_entities() -> None:
    coordinator = mock_coordinator()
    coordinator.rooms = [
        replace(_ROOM, key="both", subentry_id="sub_both"),
        replace(
            _ROOM,
            key="intensive_only",
            supported_entity_keys=frozenset({"intensive"}),
            subentry_id="sub_intensive",
        ),
        replace(
            _ROOM,
            key="link_only",
            supported_entity_keys=frozenset({"link_airflow"}),
            subentry_id="sub_link",
        ),
        replace(
            _ROOM,
            key="neither",
            supported_entity_keys=frozenset({"supply_level"}),
            subentry_id="sub_neither",
        ),
    ]
    entry = cast(
        MeltemIntegrationConfigEntry,
        SimpleNamespace(runtime_data=SimpleNamespace(coordinator=coordinator)),
    )
    added: list[tuple[list[Entity], str | None]] = []

    def _add_entities(
        new_entities: Iterable[Entity],
        update_before_add: bool = False,
        *,
        config_subentry_id: str | None = None,
    ) -> None:
        assert update_before_add is False
        added.append((list(new_entities), config_subentry_id))

    await async_setup_entry(cast(HomeAssistant, None), entry, _add_entities)

    assert [
        (subentry_id, [type(entity) for entity in entities]) for entities, subentry_id in added
    ] == [
        ("sub_both", [MeltemIntensiveSwitch, MeltemLinkAirflowSwitch]),
        ("sub_intensive", [MeltemIntensiveSwitch]),
        ("sub_link", [MeltemLinkAirflowSwitch]),
    ]


@pytest.mark.parametrize(
    ("intensive_active", "optimistic", "is_on"),
    [
        pytest.param(True, None, True, id="running"),
        pytest.param(False, None, False, id="not-running"),
        pytest.param(None, None, None, id="mode-status-unreadable"),
        pytest.param(False, True, True, id="pending-write-before-confirmation"),
        pytest.param(True, False, False, id="pending-cancel-before-confirmation"),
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


def test_intensive_unavailable_when_room_or_coordinator_unavailable() -> None:
    switch = _switch(RoomState(intensive_active=False))
    with patch.object(switch.coordinator, "room_available", return_value=False):
        assert switch.available is False

    switch.coordinator.last_update_success = False
    assert switch.available is False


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
            pytest.param(State("switch.unit_1_link_airflow", STATE_ON), True, id="on"),
            pytest.param(State("switch.unit_1_link_airflow", STATE_OFF), False, id="off"),
            pytest.param(State("switch.unit_1_link_airflow", STATE_UNKNOWN), None, id="unknown"),
            pytest.param(
                State("switch.unit_1_link_airflow", STATE_UNAVAILABLE), None, id="unavailable"
            ),
            pytest.param(None, None, id="missing"),
        ],
    )
    async def test_restores_previous_state_on_startup(
        self, last_state: State | None, expected: bool | None
    ) -> None:
        coordinator = mock_coordinator()
        switch = MeltemLinkAirflowSwitch(coordinator, _ROOM)
        events: list[str] = []
        coordinator.set_airflow_linked.side_effect = lambda *_args: events.append("restore")

        async def _super_added(_self: object) -> None:
            events.append("subscribe")

        with (
            patch(
                "homeassistant.helpers.update_coordinator.CoordinatorEntity.async_added_to_hass",
                new=_super_added,
            ),
            patch.object(switch, "async_get_last_state", new=AsyncMock(return_value=last_state)),
        ):
            await switch.async_added_to_hass()

        if expected is None:
            coordinator.set_airflow_linked.assert_not_called()
            assert events == ["subscribe"]
        else:
            coordinator.set_airflow_linked.assert_called_once_with("unit_1", expected)
            assert events == ["restore", "subscribe"]

    @pytest.mark.parametrize(
        ("polling_stopped", "is_stopping", "entry_state", "should_uncouple"),
        [
            pytest.param(False, False, None, True, id="no-config-entry"),
            pytest.param(False, False, ConfigEntryState.LOADED, True, id="loaded-entry"),
            pytest.param(True, False, ConfigEntryState.LOADED, False, id="polling-stopped"),
            pytest.param(False, True, ConfigEntryState.LOADED, False, id="hass-stopping"),
            pytest.param(
                False,
                False,
                ConfigEntryState.UNLOAD_IN_PROGRESS,
                False,
                id="unloading-entry",
            ),
            pytest.param(
                False,
                False,
                ConfigEntryState.SETUP_IN_PROGRESS,
                False,
                id="setup-rollback",
            ),
        ],
    )
    async def test_remove_uncouples_only_while_entry_stays_loaded(
        self,
        polling_stopped: bool,
        is_stopping: bool,
        entry_state: ConfigEntryState | None,
        should_uncouple: bool,
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.polling_stopped = polling_stopped
        coordinator.config_entry = (
            None if entry_state is None else SimpleNamespace(state=entry_state)
        )
        switch = MeltemLinkAirflowSwitch(coordinator, _ROOM)
        switch.hass = cast(HomeAssistant, SimpleNamespace(is_stopping=is_stopping))

        with patch("homeassistant.helpers.entity.Entity.async_will_remove_from_hass"):
            await switch.async_will_remove_from_hass()

        if should_uncouple:
            coordinator.set_airflow_linked.assert_called_once_with("unit_1", False)
        else:
            coordinator.set_airflow_linked.assert_not_called()

    async def test_reload_keeps_coupling_without_uncoupling_during_unload(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        patch_meltem_client(monkeypatch)
        entry = await setup_meltem_entry(hass, _ROOM_DATA)
        entity_id = er.async_get(hass).async_get_entity_id(
            Platform.SWITCH, DOMAIN, f"{DOMAIN}_{entry.entry_id}_unit_1_link_airflow"
        )
        assert entity_id is not None

        await hass.services.async_call(
            Platform.SWITCH, "turn_on", {"entity_id": entity_id}, blocking=True
        )
        old_coordinator = entry.runtime_data.coordinator
        assert old_coordinator.airflow_linked("unit_1") is True

        with patch.object(
            old_coordinator, "set_airflow_linked", wraps=old_coordinator.set_airflow_linked
        ) as set_linked:
            assert await hass.config_entries.async_reload(entry.entry_id)
            await hass.async_block_till_done()

        set_linked.assert_not_called()
        assert old_coordinator.airflow_linked("unit_1") is True
        assert entry.runtime_data.coordinator.airflow_linked("unit_1") is True
        state = hass.states.get(entity_id)
        assert state is not None
        assert state.state == STATE_ON
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_disabling_switch_in_registry_uncouples_airflow(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        patch_meltem_client(monkeypatch)
        entry = await setup_meltem_entry(hass, _ROOM_DATA)
        registry = er.async_get(hass)
        entity_id = registry.async_get_entity_id(
            Platform.SWITCH, DOMAIN, f"{DOMAIN}_{entry.entry_id}_unit_1_link_airflow"
        )
        assert entity_id is not None

        await hass.services.async_call(
            Platform.SWITCH, "turn_on", {"entity_id": entity_id}, blocking=True
        )
        coordinator = entry.runtime_data.coordinator
        assert coordinator.airflow_linked("unit_1") is True

        registry.async_update_entity(entity_id, disabled_by=er.RegistryEntryDisabler.USER)
        await hass.async_block_till_done()

        assert coordinator.airflow_linked("unit_1") is False
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_renaming_entity_id_preserves_coupling_in_place_and_across_reload(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        patch_meltem_client(monkeypatch)
        entry = await setup_meltem_entry(hass, _ROOM_DATA)
        registry = er.async_get(hass)
        entity_id = registry.async_get_entity_id(
            Platform.SWITCH, DOMAIN, f"{DOMAIN}_{entry.entry_id}_unit_1_link_airflow"
        )
        assert entity_id is not None

        await hass.services.async_call(
            Platform.SWITCH, "turn_on", {"entity_id": entity_id}, blocking=True
        )
        coordinator = entry.runtime_data.coordinator
        assert coordinator.airflow_linked("unit_1") is True

        renamed_id = "switch.meltem_custom_link_airflow"
        with patch.object(
            coordinator, "set_airflow_linked", wraps=coordinator.set_airflow_linked
        ) as set_linked:
            registry.async_update_entity(entity_id, new_entity_id=renamed_id)
            await hass.async_block_till_done()

        set_linked.assert_not_called()
        assert coordinator.airflow_linked("unit_1") is True
        renamed_state = hass.states.get(renamed_id)
        assert renamed_state is not None
        assert renamed_state.state == STATE_ON

        assert await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        assert entry.runtime_data.coordinator.airflow_linked("unit_1") is True
        reloaded_state = hass.states.get(renamed_id)
        assert reloaded_state is not None
        assert reloaded_state.state == STATE_ON
        assert await hass.config_entries.async_unload(entry.entry_id)
