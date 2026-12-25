"""Tests for the Meltem operation-mode and preset select entities."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import cast
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity import Entity

from custom_components.meltem_ventilation.const import PRESET_MODE_INACTIVE
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
    sensor_control_options,
)
from custom_components.meltem_ventilation.select import (
    MeltemOperationModeSelect,
    MeltemPresetModeSelect,
    async_setup_entry,
)

from .common import mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc", slave=2)


_MANUAL_STATE = RoomState(operation_mode="manual")
_MEDIUM_PRESET_STATE = RoomState(preset_mode="medium")


def _operation_mode_select(
    state: RoomState = _MANUAL_STATE, profile: str = "ii_fc"
) -> MeltemOperationModeSelect:
    return MeltemOperationModeSelect(
        mock_coordinator(data={"unit_1": state}), replace(_ROOM, profile=profile)
    )


def _preset_select(
    state: RoomState = _MEDIUM_PRESET_STATE,
) -> MeltemPresetModeSelect:
    return MeltemPresetModeSelect(mock_coordinator(data={"unit_1": state}), _ROOM)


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


@pytest.mark.parametrize(
    "build", [_operation_mode_select, _preset_select], ids=("operation-mode", "preset")
)
def test_unavailable_when_room_or_coordinator_unavailable(
    build: Callable[[], MeltemOperationModeSelect | MeltemPresetModeSelect],
) -> None:
    select = build()
    with patch.object(select.coordinator, "room_available", return_value=False):
        assert select.available is False

    select.coordinator.last_update_success = False
    assert select.available is False


async def test_setup_entry_creates_only_supported_select_entities() -> None:
    coordinator = mock_coordinator()
    coordinator.rooms = [
        replace(_ROOM, key="sensor", profile="ii_fc", subentry_id="sub_sensor"),
        replace(_ROOM, key="plain", profile="ii_plain", subentry_id="sub_plain"),
        replace(
            _ROOM,
            key="stripped",
            profile="ii_fc",
            supported_entity_keys=frozenset({"supply_level"}),
            subentry_id="sub_stripped",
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
        ("sub_sensor", [MeltemOperationModeSelect, MeltemPresetModeSelect]),
        ("sub_plain", [MeltemPresetModeSelect]),
    ]


class TestMeltemOperationModeSelect:
    @pytest.mark.parametrize(
        ("profile", "options"),
        [
            ("s_f", ["inactive", "humidity_control"]),
            ("ii_f", ["inactive", "humidity_control"]),
            ("s_fc", ["inactive", "humidity_control", "co2_control", "automatic"]),
            ("ii_fc", ["inactive", "humidity_control", "co2_control", "automatic"]),
            ("ii_fc_voc", ["inactive", "humidity_control", "co2_control", "automatic"]),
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
        ("state", "current_option"),
        [
            (RoomState(operation_mode="off"), "inactive"),
            (RoomState(operation_mode="manual"), "inactive"),
            (RoomState(operation_mode="unbalanced"), "inactive"),
            (RoomState(operation_mode="co2_control"), "co2_control"),
            (RoomState(operation_mode="co2_control", intensive_active=True), "co2_control"),
            (RoomState(operation_mode="manual", intensive_active=True), "inactive"),
            (RoomState(intensive_active=True), None),
            (RoomState(operation_mode=None), None),
        ],
    )
    def test_current_option(self, state: RoomState, current_option: str | None) -> None:
        select = _operation_mode_select(state)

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

    @pytest.mark.parametrize(
        ("profile", "invalid_option"),
        [
            ("ii_f", "co2_control"),
            ("ii_f", "automatic"),
            ("ii_fc", "off"),
            ("ii_fc", "manual"),
            ("ii_fc", "unbalanced"),
            ("ii_fc", "bogus"),
        ],
    )
    async def test_rejects_invalid_option(self, profile: str, invalid_option: str) -> None:
        select = _operation_mode_select(profile=profile)

        with (
            patch.object(
                select.coordinator, "async_set_operation_mode", new_callable=AsyncMock
            ) as set_operation_mode,
            pytest.raises(ServiceValidationError) as exc_info,
        ):
            await select.async_select_option(invalid_option)

        assert exc_info.value.translation_domain == "select"
        assert exc_info.value.translation_key == "not_valid_option"
        assert exc_info.value.translation_placeholders == {
            "entity_id": "operation_mode",
            "option": invalid_option,
            "options": ", ".join(select.options),
        }
        set_operation_mode.assert_not_awaited()


class TestMeltemPresetModeSelect:
    def test_only_app_quick_modes_are_selectable(self) -> None:
        first = _preset_select()
        second = _preset_select()
        assert first.options == ["inactive", "low", "medium", "high"]
        assert first.options is not second.options

    @pytest.mark.parametrize("pending", ["low", "medium", PRESET_MODE_INACTIVE])
    def test_pending_selection_is_visible_with_stale_readback(self, pending: str) -> None:
        select = _preset_select()
        with (
            patch.object(select.coordinator, "read_group_fresh", return_value=False),
            patch.object(select.coordinator, "optimistic_preset_mode", return_value=pending),
        ):
            assert select.current_option == pending

    def test_unselectable_optimistic_with_stale_readback_reports_unknown(self) -> None:
        select = _preset_select(RoomState(preset_mode="medium"))
        with (
            patch.object(select.coordinator, "read_group_fresh", return_value=False),
            patch.object(select.coordinator, "optimistic_preset_mode", return_value="intensive"),
        ):
            assert select.current_option is None

    @pytest.mark.parametrize(
        ("state", "optimistic", "current_option"),
        [
            pytest.param(RoomState(), None, None, id="no-readback"),
            pytest.param(RoomState(intensive_active=True), None, None, id="intensive-without-base"),
            pytest.param(RoomState(preset_mode="medium"), None, "medium", id="confirmed"),
            pytest.param(
                RoomState(operation_mode="manual", preset_mode="medium", intensive_active=True),
                None,
                "medium",
                id="intensive-preserves-base-preset",
            ),
            pytest.param(
                RoomState(operation_mode="co2_control", intensive_active=True),
                None,
                PRESET_MODE_INACTIVE,
                id="intensive-preserves-inactive-preset",
            ),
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
            pytest.param(
                RoomState(preset_mode="intensive"),
                None,
                None,
                id="unrecognized-preset-reports-unknown",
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

    @pytest.mark.parametrize("invalid_option", ["intensive", "extract_only", "supply_only", "bad"])
    async def test_rejects_invalid_option(self, invalid_option: str) -> None:
        select = _preset_select()
        select.entity_id = "select.unit_1_preset_mode"

        with (
            patch.object(
                select.coordinator, "async_set_preset_mode", new_callable=AsyncMock
            ) as set_preset_mode,
            patch.object(
                select.coordinator, "async_clear_preset_mode", new_callable=AsyncMock
            ) as clear_preset_mode,
            pytest.raises(ServiceValidationError) as exc_info,
        ):
            await select.async_select_option(invalid_option)

        assert exc_info.value.translation_domain == "select"
        assert exc_info.value.translation_key == "not_valid_option"
        assert exc_info.value.translation_placeholders == {
            "entity_id": "select.unit_1_preset_mode",
            "option": invalid_option,
            "options": ", ".join(select.options),
        }
        set_preset_mode.assert_not_awaited()
        clear_preset_mode.assert_not_awaited()
