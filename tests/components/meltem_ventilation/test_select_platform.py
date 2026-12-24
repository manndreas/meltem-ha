"""Tests for the Meltem operation-mode and preset select entities."""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import replace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from custom_components.meltem_ventilation.const import PRESET_MODE_INACTIVE
from custom_components.meltem_ventilation.models import (
    RoomConfig,
    RoomState,
    sensor_control_options,
)
from custom_components.meltem_ventilation.select import (
    MeltemOperationModeSelect,
    MeltemPresetModeSelect,
)

from .common import mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc", slave=2)


def _coordinator(state: RoomState) -> MagicMock:
    coordinator = mock_coordinator()
    coordinator.last_update_success = True
    coordinator.room_available.return_value = True
    coordinator.read_group_fresh.return_value = True
    coordinator.optimistic_preset_mode.return_value = None
    coordinator.safe_data = {"unit_1": state}
    return coordinator


_MANUAL_STATE = RoomState(operation_mode="manual")
_MEDIUM_PRESET_STATE = RoomState(preset_mode="medium")


def _operation_mode_select(
    state: RoomState = _MANUAL_STATE, profile: str = "ii_fc"
) -> MeltemOperationModeSelect:
    return MeltemOperationModeSelect(_coordinator(state), replace(_ROOM, profile=profile))


def _preset_select(
    state: RoomState = _MEDIUM_PRESET_STATE,
) -> MeltemPresetModeSelect:
    return MeltemPresetModeSelect(_coordinator(state), _ROOM)


@pytest.mark.parametrize(
    "build", [_operation_mode_select, _preset_select], ids=("operation-mode", "preset")
)
def test_select_entities_are_primary_controls(
    build: Callable[[], MeltemOperationModeSelect | MeltemPresetModeSelect],
) -> None:
    assert build().entity_category is None


@pytest.mark.parametrize(
    "build", [_operation_mode_select, _preset_select], ids=("operation-mode", "preset")
)
def test_available_while_flow_control_is_stale(
    build: Callable[[], MeltemOperationModeSelect | MeltemPresetModeSelect],
) -> None:
    select = build()
    with (
        patch.object(select.coordinator, "read_group_available", return_value=False) as available,
        patch.object(select.coordinator, "read_group_fresh", return_value=False),
    ):
        assert select.available is True
        assert select.current_option is None
        available.assert_not_called()


class TestMeltemOperationModeSelect:
    @pytest.mark.parametrize(
        ("profile", "options"),
        [
            ("ii_f", ["inactive", "humidity_control"]),
            ("ii_fc", ["inactive", "humidity_control", "co2_control", "automatic"]),
        ],
    )
    def test_options_follow_the_sensors_of_the_profile(
        self, profile: str, options: list[str]
    ) -> None:
        assert _operation_mode_select(profile=profile).options == options

    def test_sensor_control_options_empty_when_unsupported(self) -> None:
        assert sensor_control_options(replace(_ROOM, profile="ii_plain")) == []
        assert sensor_control_options(replace(_ROOM, supported_entity_keys=frozenset())) == []

    @pytest.mark.parametrize(
        ("operation_mode", "current_option"),
        [
            ("off", "inactive"),
            ("manual", "inactive"),
            ("unbalanced", "inactive"),
            ("co2_control", "co2_control"),
            (None, None),
        ],
    )
    def test_current_option(self, operation_mode: str | None, current_option: str | None) -> None:
        select = _operation_mode_select(RoomState(operation_mode=operation_mode))

        assert select.current_option == current_option

    @pytest.mark.parametrize("operation_mode", ["co2_control", "automatic"])
    def test_unsupported_sensor_mode_for_profile_reports_unknown(self, operation_mode: str) -> None:
        select = _operation_mode_select(RoomState(operation_mode=operation_mode), profile="ii_f")

        assert select.current_option is None

    async def test_select_option_delegates_to_coordinator(self) -> None:
        select = _operation_mode_select(profile="ii_fc_voc")

        with patch.object(
            select.coordinator, "async_set_operation_mode", new_callable=AsyncMock
        ) as set_operation_mode:
            await select.async_select_option("automatic")

        set_operation_mode.assert_awaited_once_with("unit_1", "automatic")

    async def test_selecting_inactive_leaves_sensor_control(self) -> None:
        select = _operation_mode_select(RoomState(operation_mode="co2_control"))

        with patch.object(
            select.coordinator, "async_set_operation_mode", new_callable=AsyncMock
        ) as set_operation_mode:
            await select.async_select_option("inactive")

        set_operation_mode.assert_awaited_once_with("unit_1", "inactive")

    async def test_selecting_inactive_delegates_the_noop_decision(self) -> None:
        select = _operation_mode_select(RoomState(operation_mode="unbalanced"))

        with patch.object(
            select.coordinator, "async_set_operation_mode", new_callable=AsyncMock
        ) as set_operation_mode:
            await select.async_select_option("inactive")

        set_operation_mode.assert_awaited_once_with("unit_1", "inactive")

    async def test_selecting_inactive_with_stale_state_still_sends_the_command(self) -> None:
        select = _operation_mode_select(RoomState(operation_mode="manual"))
        with (
            patch.object(select.coordinator, "read_group_fresh", return_value=False),
            patch.object(
                select.coordinator, "async_set_operation_mode", new_callable=AsyncMock
            ) as set_operation_mode,
        ):
            await select.async_select_option("inactive")

        set_operation_mode.assert_awaited_once_with("unit_1", "inactive")


class TestMeltemPresetModeSelect:
    def test_only_app_quick_modes_are_selectable(self) -> None:
        assert _preset_select().options == ["inactive", "low", "medium", "high"]

    @pytest.mark.parametrize("pending", ["low", "medium", PRESET_MODE_INACTIVE])
    def test_pending_selection_is_visible_with_stale_readback(self, pending: str) -> None:
        select = _preset_select()
        with (
            patch.object(select.coordinator, "read_group_fresh", return_value=False),
            patch.object(select.coordinator, "optimistic_preset_mode", return_value=pending),
        ):
            assert select.current_option == pending

    @pytest.mark.parametrize(
        ("state", "optimistic", "current_option"),
        [
            pytest.param(RoomState(), None, None, id="no-readback"),
            pytest.param(RoomState(preset_mode="medium"), None, "medium", id="confirmed"),
            pytest.param(
                RoomState(operation_mode="unbalanced"),
                None,
                PRESET_MODE_INACTIVE,
                id="known-mode-without-quick-mode",
            ),
            pytest.param(
                RoomState(preset_mode="extract_only"),
                None,
                PRESET_MODE_INACTIVE,
                id="extract-only",
            ),
            pytest.param(
                RoomState(preset_mode="supply_only"),
                None,
                PRESET_MODE_INACTIVE,
                id="supply-only",
            ),
            pytest.param(RoomState(preset_mode="medium"), "low", "low", id="pending-selection"),
            pytest.param(
                RoomState(preset_mode="medium"),
                PRESET_MODE_INACTIVE,
                PRESET_MODE_INACTIVE,
                id="pending-clear",
            ),
            pytest.param(
                RoomState(preset_mode="medium"),
                "intensive",
                "medium",
                id="unselectable-optimistic-ignored",
            ),
        ],
    )
    def test_current_option(
        self, state: RoomState, optimistic: str | None, current_option: str | None
    ) -> None:
        select = _preset_select(state)
        with patch.object(select.coordinator, "optimistic_preset_mode", return_value=optimistic):
            assert select.current_option == current_option

    async def test_select_option_sets_preset_mode(self) -> None:
        select = _preset_select()

        with (
            patch.object(
                select.coordinator, "async_set_preset_mode", new_callable=AsyncMock
            ) as set_preset_mode,
            patch.object(
                select.coordinator, "async_clear_preset_mode", new_callable=AsyncMock
            ) as clear_preset_mode,
        ):
            await select.async_select_option("high")

        set_preset_mode.assert_awaited_once_with("unit_1", "high")
        clear_preset_mode.assert_not_awaited()

    async def test_select_option_can_clear_preset_mode(self) -> None:
        select = _preset_select()

        with (
            patch.object(
                select.coordinator, "async_clear_preset_mode", new_callable=AsyncMock
            ) as clear_preset_mode,
            patch.object(
                select.coordinator, "async_set_preset_mode", new_callable=AsyncMock
            ) as set_preset_mode,
        ):
            await select.async_select_option(PRESET_MODE_INACTIVE)

        clear_preset_mode.assert_awaited_once_with("unit_1")
        set_preset_mode.assert_not_awaited()
