"""Tests for the Meltem switch platform."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import Final, cast
from unittest.mock import AsyncMock, call, patch

import pytest
from homeassistant.config_entries import ConfigEntryState
from homeassistant.const import (
    STATE_OFF,
    STATE_ON,
    STATE_UNAVAILABLE,
    STATE_UNKNOWN,
    EntityCategory,
    Platform,
)
from homeassistant.core import Context, HomeAssistant, State
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.entity import Entity
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import DOMAIN
from custom_components.meltem_ventilation.coordinator import (
    MeltemDataUpdateCoordinator,
)
from custom_components.meltem_ventilation.device_settings import DEVICE_SETTINGS_BY_KEY
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomState,
)
from custom_components.meltem_ventilation.switch import (
    PARALLEL_UPDATES,
    MeltemDeviceSettingSwitch,
    MeltemIntensiveSwitch,
    MeltemLinkAirflowSwitch,
    MeltemTimeProgramSwitch,
    async_setup_entry,
)

from .common import (
    TEST_ENTRY_ID,
    TEST_UNIT_1,
    mock_coordinator,
    patch_meltem_client,
    setup_meltem_entry,
)

_ROOM_DATA: Final = (
    {
        "key": "unit_1",
        "name": "Unit 1",
        "slave": 2,
        "profile": "ii_plain",
        "preview": "ID 1 | basic",
    },
)


def _switch(
    state: RoomState | None = None,
    *,
    optimistic: bool | None = None,
) -> MeltemIntensiveSwitch:
    coordinator = mock_coordinator(data={"unit_1": state or RoomState()})
    if optimistic is not None:
        coordinator.optimistic_intensive.return_value = optimistic
    return MeltemIntensiveSwitch(coordinator, TEST_UNIT_1)


def _link_switch() -> MeltemLinkAirflowSwitch:
    return MeltemLinkAirflowSwitch(mock_coordinator(), TEST_UNIT_1)


def _time_program_switch(
    state: RoomState | None = None,
    *,
    optimistic: bool | None = None,
) -> MeltemTimeProgramSwitch:
    coordinator = mock_coordinator(data={"unit_1": state or RoomState()})
    coordinator.optimistic_time_program.return_value = optimistic
    return MeltemTimeProgramSwitch(coordinator, TEST_UNIT_1)


async def _setup_linked_airflow_entry(
    hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
) -> tuple[MockConfigEntry, str]:
    patch_meltem_client(monkeypatch)
    entry = await setup_meltem_entry(hass, _ROOM_DATA)
    entity_id = er.async_get(hass).async_get_entity_id(
        Platform.SWITCH, DOMAIN, f"{DOMAIN}_{entry.entry_id}_unit_1_link_airflow"
    )
    assert entity_id is not None

    await hass.services.async_call(
        Platform.SWITCH, "turn_on", {"entity_id": entity_id}, blocking=True
    )
    assert entry.runtime_data.coordinator.airflow_linked("unit_1") is True
    return entry, entity_id


@pytest.mark.parametrize(
    "build",
    [_switch, _link_switch, _time_program_switch],
    ids=("intensive", "link-airflow", "time-program"),
)
def test_switch_entities_are_primary_controls(
    build: Callable[[], MeltemIntensiveSwitch | MeltemLinkAirflowSwitch | MeltemTimeProgramSwitch],
) -> None:
    assert build().entity_category is None


async def test_setup_entry_creates_only_supported_switch_entities() -> None:
    coordinator = mock_coordinator()
    coordinator.rooms = [
        replace(TEST_UNIT_1, key="both", subentry_id="sub_both"),
        replace(
            TEST_UNIT_1,
            key="intensive_only",
            supported_entity_keys=frozenset({"intensive"}),
            subentry_id="sub_intensive",
        ),
        replace(
            TEST_UNIT_1,
            key="link_only",
            supported_entity_keys=frozenset({"link_airflow"}),
            subentry_id="sub_link",
        ),
        replace(
            TEST_UNIT_1,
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

    assert PARALLEL_UPDATES == 0
    assert [
        (subentry_id, [(type(entity), entity.unique_id) for entity in entities])
        for entities, subentry_id in added
    ] == [
        (
            "sub_both",
            [
                (MeltemIntensiveSwitch, f"{DOMAIN}_{TEST_ENTRY_ID}_both_intensive"),
                (MeltemLinkAirflowSwitch, f"{DOMAIN}_{TEST_ENTRY_ID}_both_link_airflow"),
                (MeltemTimeProgramSwitch, f"{DOMAIN}_{TEST_ENTRY_ID}_both_time_program"),
                (
                    MeltemDeviceSettingSwitch,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_both_keypad_enabled",
                ),
                (
                    MeltemDeviceSettingSwitch,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_both_standby_close_flaps",
                ),
                (
                    MeltemDeviceSettingSwitch,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_both_filter_buzzer_enabled",
                ),
            ],
        ),
        (
            "sub_intensive",
            [(MeltemIntensiveSwitch, f"{DOMAIN}_{TEST_ENTRY_ID}_intensive_only_intensive")],
        ),
        (
            "sub_link",
            [(MeltemLinkAirflowSwitch, f"{DOMAIN}_{TEST_ENTRY_ID}_link_only_link_airflow")],
        ),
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
    coordinator = mock_coordinator(
        data={"unit_1": RoomState(intensive_active=True)},
        read_group_available=False,
        read_group_fresh=False,
    )
    switch = MeltemIntensiveSwitch(coordinator, TEST_UNIT_1)

    assert switch.available is True
    assert switch.is_on is None
    coordinator.read_group_available.assert_not_called()
    coordinator.read_group_fresh.assert_called_once_with("unit_1", "intensive")


def test_intensive_unavailable_when_room_or_coordinator_unavailable() -> None:
    coordinator = mock_coordinator(data={"unit_1": RoomState(intensive_active=False)})
    switch = MeltemIntensiveSwitch(coordinator, TEST_UNIT_1)
    assert switch.available is True

    coordinator.room_available.return_value = False
    assert switch.available is False

    coordinator.room_available.return_value = True
    coordinator.last_update_success = False
    assert switch.available is False


@pytest.mark.parametrize("pending", [True, False])
def test_pending_override_is_visible_with_stale_readback(pending: bool) -> None:
    coordinator = mock_coordinator(
        data={"unit_1": RoomState(intensive_active=not pending)},
        read_group_fresh=False,
    )
    coordinator.optimistic_intensive.return_value = pending
    switch = MeltemIntensiveSwitch(coordinator, TEST_UNIT_1)

    assert switch.is_on is pending
    coordinator.optimistic_intensive.assert_called_once_with("unit_1")
    coordinator.read_group_fresh.assert_not_called()


def test_intensive_status_has_its_own_read_health_group() -> None:
    assert MeltemDataUpdateCoordinator.read_group_for_entity("intensive") == "intensive"


async def test_turning_on_starts_the_override() -> None:
    coordinator = mock_coordinator()
    switch = MeltemIntensiveSwitch(coordinator, TEST_UNIT_1)

    await switch.async_turn_on()

    coordinator.async_activate_intensive.assert_awaited_once_with("unit_1")
    coordinator.async_deactivate_intensive.assert_not_awaited()


async def test_turning_off_cancels_the_override() -> None:
    coordinator = mock_coordinator(data={"unit_1": RoomState(intensive_active=True)})
    switch = MeltemIntensiveSwitch(coordinator, TEST_UNIT_1)

    await switch.async_turn_off()

    coordinator.async_deactivate_intensive.assert_awaited_once_with("unit_1")
    coordinator.async_activate_intensive.assert_not_awaited()


def test_unique_id_uses_the_intensive_key() -> None:
    switch = _switch()
    assert switch.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_intensive"
    assert switch.translation_key == "intensive"


class TestLinkAirflowSwitch:
    def test_stays_available_and_tracks_coordinator_state(self) -> None:
        coordinator = mock_coordinator(available=False, read_group_available=False)
        coordinator.last_update_success = False
        switch = MeltemLinkAirflowSwitch(coordinator, TEST_UNIT_1)

        assert switch.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_link_airflow"
        assert switch.translation_key == "link_airflow"
        assert switch.available is True
        assert switch.is_on is False
        coordinator.airflow_linked.assert_called_once_with("unit_1")

        coordinator.airflow_linked.return_value = True
        assert switch.is_on is True
        assert coordinator.airflow_linked.call_args_list == [call("unit_1"), call("unit_1")]

    async def test_turn_on_and_off_update_coordinator(self) -> None:
        coordinator = mock_coordinator()
        switch = MeltemLinkAirflowSwitch(coordinator, TEST_UNIT_1)

        await switch.async_turn_on()
        await switch.async_turn_off()

        assert coordinator.set_airflow_linked.call_args_list == [
            call("unit_1", True),
            call("unit_1", False),
        ]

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
        switch = MeltemLinkAirflowSwitch(coordinator, TEST_UNIT_1)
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
            pytest.param(False, None, ConfigEntryState.LOADED, True, id="hass-unset"),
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
        is_stopping: bool | None,
        entry_state: ConfigEntryState | None,
        should_uncouple: bool,
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.polling_stopped = polling_stopped
        coordinator.config_entry = (
            None if entry_state is None else SimpleNamespace(state=entry_state)
        )
        switch = MeltemLinkAirflowSwitch(coordinator, TEST_UNIT_1)
        if is_stopping is not None:
            switch.hass = cast(HomeAssistant, SimpleNamespace(is_stopping=is_stopping))

        with patch(
            "homeassistant.helpers.entity.Entity.async_will_remove_from_hass"
        ) as super_remove:
            await switch.async_will_remove_from_hass()

        super_remove.assert_awaited_once_with()
        if should_uncouple:
            coordinator.set_airflow_linked.assert_called_once_with("unit_1", False)
        else:
            coordinator.set_airflow_linked.assert_not_called()

    async def test_reload_keeps_coupling_without_uncoupling_during_unload(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        entry, entity_id = await _setup_linked_airflow_entry(hass, monkeypatch)
        old_coordinator = entry.runtime_data.coordinator

        with patch.object(
            old_coordinator, "set_airflow_linked", wraps=old_coordinator.set_airflow_linked
        ) as set_linked:
            assert await hass.config_entries.async_reload(entry.entry_id)
            await hass.async_block_till_done()

        set_linked.assert_not_called()
        assert old_coordinator.airflow_linked("unit_1") is True
        assert entry.runtime_data.coordinator is not old_coordinator
        assert entry.runtime_data.coordinator.airflow_linked("unit_1") is True
        state = hass.states.get(entity_id)
        assert state is not None
        assert state.state == STATE_ON
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_disabling_switch_in_registry_uncouples_airflow(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        entry, entity_id = await _setup_linked_airflow_entry(hass, monkeypatch)
        coordinator = entry.runtime_data.coordinator

        er.async_get(hass).async_update_entity(entity_id, disabled_by=er.RegistryEntryDisabler.USER)
        await hass.async_block_till_done()

        assert coordinator.airflow_linked("unit_1") is False
        assert hass.states.get(entity_id) is None
        assert await hass.config_entries.async_unload(entry.entry_id)

    async def test_renaming_entity_id_preserves_coupling_in_place_and_across_reload(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        entry, entity_id = await _setup_linked_airflow_entry(hass, monkeypatch)
        coordinator = entry.runtime_data.coordinator

        renamed_id = "switch.meltem_custom_link_airflow"
        with patch.object(
            coordinator, "set_airflow_linked", wraps=coordinator.set_airflow_linked
        ) as set_linked:
            er.async_get(hass).async_update_entity(entity_id, new_entity_id=renamed_id)
            await hass.async_block_till_done()

        set_linked.assert_not_called()
        assert coordinator.airflow_linked("unit_1") is True
        assert hass.states.get(entity_id) is None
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


class TestTimeProgramSwitch:
    @pytest.mark.parametrize(
        ("time_program_active", "optimistic", "fresh", "expected"),
        [
            pytest.param(True, None, True, True, id="active"),
            pytest.param(False, None, True, False, id="inactive"),
            pytest.param(None, None, True, None, id="unknown"),
            pytest.param(True, None, False, None, id="stale-flow-control"),
            pytest.param(False, True, False, True, id="pending-enable-while-stale"),
            pytest.param(True, False, True, False, id="pending-disable"),
        ],
    )
    def test_is_on_and_availability(
        self,
        time_program_active: bool | None,
        optimistic: bool | None,
        fresh: bool,
        expected: bool | None,
    ) -> None:
        coordinator = mock_coordinator(
            data={"unit_1": RoomState(time_program_active=time_program_active)},
            read_group_available=False,
            read_group_fresh=fresh,
        )
        coordinator.optimistic_time_program.return_value = optimistic
        switch = MeltemTimeProgramSwitch(coordinator, TEST_UNIT_1)

        assert switch.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_time_program"
        assert switch.translation_key == "time_program"
        assert switch.entity_category is None
        assert switch.entity_registry_enabled_default is True
        assert switch.available is True
        assert switch.is_on is expected

        coordinator.room_available.return_value = False
        assert switch.available is False

    async def test_household_user_can_toggle_time_program(self) -> None:
        coordinator = mock_coordinator()
        switch = MeltemTimeProgramSwitch(coordinator, TEST_UNIT_1)
        # Household non-admin context must NOT be blocked on switch.time_program.
        switch.async_set_context(Context(user_id="regular-household-user"))

        await switch.async_turn_on()
        await switch.async_turn_off()

        assert coordinator.async_set_time_program.await_args_list == [
            call("unit_1", True),
            call("unit_1", False),
        ]


class TestDeviceSettingSwitch:
    def test_metadata_availability_and_is_on(self) -> None:
        coordinator = mock_coordinator()
        coordinator.device_setting_unsupported.return_value = False
        coordinator.device_setting_value.return_value = True
        spec = DEVICE_SETTINGS_BY_KEY["standby_close_flaps"]
        switch = MeltemDeviceSettingSwitch(coordinator, TEST_UNIT_1, spec)

        assert switch.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_standby_close_flaps"
        assert switch.translation_key == "standby_close_flaps"
        assert switch.entity_category is EntityCategory.CONFIG
        assert switch.entity_registry_enabled_default is False
        assert switch.extra_state_attributes is None
        assert switch.available is True
        assert switch.is_on is True

        coordinator.device_setting_value.return_value = False
        assert switch.is_on is False
        coordinator.device_setting_value.return_value = None
        assert switch.is_on is None
        coordinator.device_setting_value.return_value = 1
        assert switch.is_on is None

        coordinator.device_setting_unsupported.return_value = True
        assert switch.available is False

    async def test_writes_are_admin_guarded(self) -> None:
        coordinator = mock_coordinator()
        spec = DEVICE_SETTINGS_BY_KEY["filter_buzzer_enabled"]
        switch = MeltemDeviceSettingSwitch(coordinator, TEST_UNIT_1, spec)

        await switch.async_turn_on()
        await switch.async_turn_off()
        assert coordinator.async_set_device_setting.await_args_list == [
            call("unit_1", "filter_buzzer_enabled", True),
            call("unit_1", "filter_buzzer_enabled", False),
        ]

        coordinator.async_set_device_setting.reset_mock()
        switch.async_set_context(Context(user_id="non-admin-user"))
        with pytest.raises(Unauthorized):
            await switch.async_turn_on()
        with pytest.raises(Unauthorized):
            await switch.async_turn_off()
        coordinator.async_set_device_setting.assert_not_awaited()
