"""Tests for the Meltem operation-mode and preset select entities."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import cast
from unittest.mock import MagicMock

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity import Entity

from custom_components.meltem_ventilation.const import (
    DOMAIN,
    OPERATION_MODE_INACTIVE,
    PRESET_MODE_INACTIVE,
)
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
    sensor_control_options,
)
from custom_components.meltem_ventilation.select import (
    PARALLEL_UPDATES,
    MeltemOperationModeSelect,
    MeltemPresetModeSelect,
    async_setup_entry,
)

from .common import TEST_ENTRY_ID, mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_fc", slave=2)
_MANUAL_STATE = RoomState(operation_mode="manual")
_MEDIUM_PRESET_STATE = RoomState(preset_mode="medium")
_SELECT_CLASSES = pytest.mark.parametrize(
    "select_cls",
    [MeltemOperationModeSelect, MeltemPresetModeSelect],
    ids=("operation-mode", "preset"),
)


def _operation_mode_select(
    state: RoomState = _MANUAL_STATE,
    *,
    profile: str = "ii_fc",
    read_group_fresh: bool = True,
) -> tuple[MeltemOperationModeSelect, MagicMock]:
    coordinator = mock_coordinator(
        data={"unit_1": state},
        read_group_fresh=read_group_fresh,
    )
    return MeltemOperationModeSelect(coordinator, replace(_ROOM, profile=profile)), coordinator


def _preset_select(
    state: RoomState = _MEDIUM_PRESET_STATE,
    *,
    read_group_fresh: bool = True,
    optimistic: str | None = None,
) -> tuple[MeltemPresetModeSelect, MagicMock]:
    coordinator = mock_coordinator(
        data={"unit_1": state},
        read_group_fresh=read_group_fresh,
    )
    if optimistic is not None:
        coordinator.optimistic_preset_mode.return_value = optimistic
    return MeltemPresetModeSelect(coordinator, _ROOM), coordinator


@pytest.mark.parametrize(
    ("select_cls", "expected_key"),
    [
        pytest.param(MeltemOperationModeSelect, "operation_mode", id="operation-mode"),
        pytest.param(MeltemPresetModeSelect, "preset_mode", id="preset"),
    ],
)
def test_select_entity_metadata(
    select_cls: type[MeltemOperationModeSelect | MeltemPresetModeSelect],
    expected_key: str,
) -> None:
    select = select_cls(mock_coordinator(), _ROOM)

    assert select.entity_category is None
    assert select.has_entity_name is True
    assert select.translation_key == expected_key
    assert select.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_{expected_key}"


@_SELECT_CLASSES
def test_available_while_flow_control_is_stale(
    select_cls: type[MeltemOperationModeSelect | MeltemPresetModeSelect],
) -> None:
    coordinator = mock_coordinator(
        data={"unit_1": RoomState(operation_mode="manual", preset_mode="medium")},
        read_group_available=False,
        read_group_fresh=False,
    )
    select = select_cls(coordinator, _ROOM)

    assert select.available is True
    assert select.current_option is None
    coordinator.read_group_available.assert_not_called()
    coordinator.read_group_fresh.assert_called_once_with("unit_1", "flow_control")


@_SELECT_CLASSES
def test_unavailable_when_room_or_coordinator_unavailable(
    select_cls: type[MeltemOperationModeSelect | MeltemPresetModeSelect],
) -> None:
    coordinator = mock_coordinator(available=False)
    select = select_cls(coordinator, _ROOM)

    assert select.available is False
    coordinator.room_available.assert_called_once_with("unit_1")

    coordinator.room_available.return_value = True
    coordinator.last_update_success = False
    assert select.available is False


async def test_setup_entry_creates_only_supported_select_entities() -> None:
    coordinator = mock_coordinator()
    coordinator.rooms = [
        replace(_ROOM, key="sensor", profile="ii_fc", subentry_id="sub_sensor"),
        replace(_ROOM, key="plain", profile="ii_plain", subentry_id="sub_plain"),
        replace(
            _ROOM,
            key="op_only",
            profile="ii_f",
            supported_entity_keys=frozenset({"operation_mode"}),
            subentry_id="sub_op_only",
        ),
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

    assert PARALLEL_UPDATES == 0
    assert [
        (subentry_id, [(type(entity), entity.unique_id) for entity in entities])
        for entities, subentry_id in added
    ] == [
        (
            "sub_sensor",
            [
                (MeltemOperationModeSelect, f"{DOMAIN}_{TEST_ENTRY_ID}_sensor_operation_mode"),
                (MeltemPresetModeSelect, f"{DOMAIN}_{TEST_ENTRY_ID}_sensor_preset_mode"),
            ],
        ),
        (
            "sub_plain",
            [
                (MeltemOperationModeSelect, f"{DOMAIN}_{TEST_ENTRY_ID}_plain_operation_mode"),
                (MeltemPresetModeSelect, f"{DOMAIN}_{TEST_ENTRY_ID}_plain_preset_mode"),
            ],
        ),
        (
            "sub_op_only",
            [(MeltemOperationModeSelect, f"{DOMAIN}_{TEST_ENTRY_ID}_op_only_operation_mode")],
        ),
    ]


class TestMeltemOperationModeSelect:
    @pytest.mark.parametrize(
        ("profile", "options"),
        [
            ("s_plain", ["inactive", "interval", "night_ventilation"]),
            ("ii_plain", ["inactive", "interval", "night_ventilation"]),
            (
                "s_f",
                [
                    "inactive",
                    "humidity_control",
                    "interval",
                    "temperature_program",
                    "night_ventilation",
                ],
            ),
            (
                "ii_f",
                [
                    "inactive",
                    "humidity_control",
                    "interval",
                    "temperature_program",
                    "night_ventilation",
                ],
            ),
            (
                "s_fc",
                [
                    "inactive",
                    "humidity_control",
                    "co2_control",
                    "automatic",
                    "interval",
                    "temperature_program",
                    "night_ventilation",
                ],
            ),
            (
                "ii_fc",
                [
                    "inactive",
                    "humidity_control",
                    "co2_control",
                    "automatic",
                    "interval",
                    "temperature_program",
                    "night_ventilation",
                ],
            ),
            (
                "ii_fc_voc",
                [
                    "inactive",
                    "humidity_control",
                    "co2_control",
                    "automatic",
                    "interval",
                    "temperature_program",
                    "night_ventilation",
                ],
            ),
        ],
    )
    def test_options_follow_the_profile_capabilities(
        self, profile: str, options: list[str]
    ) -> None:
        select, _ = _operation_mode_select(profile=profile)

        assert select.options == options

    def test_sensor_control_options_empty_when_unsupported(self) -> None:
        assert sensor_control_options(replace(_ROOM, profile="s_plain")) == []
        assert sensor_control_options(replace(_ROOM, profile="ii_plain")) == []
        assert sensor_control_options(replace(_ROOM, supported_entity_keys=frozenset())) == []

    @pytest.mark.parametrize(
        ("state", "current_option"),
        [
            pytest.param(RoomState(operation_mode="off"), "inactive", id="off"),
            pytest.param(RoomState(operation_mode="manual"), "inactive", id="manual"),
            pytest.param(RoomState(operation_mode="unbalanced"), "inactive", id="unbalanced"),
            pytest.param(
                RoomState(operation_mode="humidity_control"),
                "humidity_control",
                id="humidity-control",
            ),
            pytest.param(RoomState(operation_mode="co2_control"), "co2_control", id="co2-control"),
            pytest.param(RoomState(operation_mode="automatic"), "automatic", id="automatic"),
            pytest.param(RoomState(operation_mode="interval"), "interval", id="interval"),
            pytest.param(
                RoomState(operation_mode="temperature_program"),
                "temperature_program",
                id="temperature-program",
            ),
            pytest.param(
                RoomState(operation_mode="night_ventilation"),
                "night_ventilation",
                id="night-ventilation",
            ),
            pytest.param(
                RoomState(operation_mode="co2_control", intensive_active=True),
                "co2_control",
                id="intensive-preserves-sensor-mode",
            ),
            pytest.param(
                RoomState(operation_mode="manual", intensive_active=True),
                "inactive",
                id="intensive-preserves-inactive",
            ),
            pytest.param(RoomState(intensive_active=True), None, id="intensive-without-base"),
            pytest.param(RoomState(operation_mode=None), None, id="no-readback"),
        ],
    )
    def test_current_option(self, state: RoomState, current_option: str | None) -> None:
        select, _ = _operation_mode_select(state)

        assert select.current_option == current_option

    @pytest.mark.parametrize("operation_mode", ["co2_control", "automatic", "unknown_mode"])
    def test_unsupported_sensor_mode_for_profile_reports_unknown(self, operation_mode: str) -> None:
        select, _ = _operation_mode_select(RoomState(operation_mode=operation_mode), profile="ii_f")

        assert select.current_option is None

    @pytest.mark.parametrize(
        ("state", "profile", "read_group_fresh", "option"),
        [
            pytest.param(_MANUAL_STATE, "ii_f", True, "humidity_control", id="humidity-control"),
            pytest.param(_MANUAL_STATE, "ii_fc_voc", True, "automatic", id="automatic"),
            pytest.param(
                RoomState(operation_mode="co2_control"),
                "ii_fc",
                True,
                OPERATION_MODE_INACTIVE,
                id="inactive-leaves-sensor-control",
            ),
            pytest.param(
                RoomState(operation_mode="unbalanced"),
                "ii_fc",
                True,
                OPERATION_MODE_INACTIVE,
                id="inactive-delegates-noop-decision",
            ),
            pytest.param(
                _MANUAL_STATE,
                "ii_fc",
                False,
                OPERATION_MODE_INACTIVE,
                id="inactive-with-stale-state",
            ),
        ],
    )
    async def test_select_option_delegates_to_coordinator(
        self,
        state: RoomState,
        profile: str,
        read_group_fresh: bool,
        option: str,
    ) -> None:
        select, coordinator = _operation_mode_select(
            state, profile=profile, read_group_fresh=read_group_fresh
        )

        await select.async_select_option(option)

        coordinator.async_set_operation_mode.assert_awaited_once_with("unit_1", option)

    @pytest.mark.parametrize(
        ("profile", "invalid_option"),
        [
            ("ii_plain", "humidity_control"),
            ("ii_plain", "temperature_program"),
            ("ii_f", "co2_control"),
            ("ii_f", "automatic"),
            ("ii_fc", "off"),
            ("ii_fc", "manual"),
            ("ii_fc", "unbalanced"),
            ("ii_fc", "bogus"),
        ],
    )
    async def test_rejects_invalid_option(self, profile: str, invalid_option: str) -> None:
        select, coordinator = _operation_mode_select(profile=profile)

        with pytest.raises(ServiceValidationError) as exc_info:
            await select.async_select_option(invalid_option)

        assert exc_info.value.translation_domain == "select"
        assert exc_info.value.translation_key == "not_valid_option"
        assert exc_info.value.translation_placeholders == {
            "entity_id": "operation_mode",
            "option": invalid_option,
            "options": ", ".join(select.options),
        }
        coordinator.async_set_operation_mode.assert_not_awaited()


class TestMeltemPresetModeSelect:
    def test_only_app_quick_modes_are_selectable(self) -> None:
        first, _ = _preset_select()
        second, _ = _preset_select()
        assert first.options == ["inactive", "low", "medium", "high"]
        assert first.options is not second.options

    @pytest.mark.parametrize("pending", ["low", "medium", PRESET_MODE_INACTIVE])
    def test_pending_selection_is_visible_with_stale_readback(self, pending: str) -> None:
        select, coordinator = _preset_select(read_group_fresh=False, optimistic=pending)

        assert select.current_option == pending
        coordinator.optimistic_preset_mode.assert_called_once_with("unit_1")
        coordinator.read_group_fresh.assert_not_called()

    def test_unselectable_optimistic_with_stale_readback_reports_unknown(self) -> None:
        select, coordinator = _preset_select(
            RoomState(preset_mode="medium"),
            read_group_fresh=False,
            optimistic="intensive",
        )

        assert select.current_option is None
        coordinator.optimistic_preset_mode.assert_called_once_with("unit_1")
        coordinator.read_group_fresh.assert_called_once_with("unit_1", "flow_control")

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
        select, _ = _preset_select(state, optimistic=optimistic)

        assert select.current_option == current_option

    @pytest.mark.parametrize("option", ["low", "medium", "high"])
    async def test_select_option_sets_preset_mode(self, option: str) -> None:
        select, coordinator = _preset_select()

        await select.async_select_option(option)

        coordinator.async_set_preset_mode.assert_awaited_once_with("unit_1", option)
        coordinator.async_clear_preset_mode.assert_not_awaited()

    async def test_select_option_can_clear_preset_mode(self) -> None:
        select, coordinator = _preset_select()

        await select.async_select_option(PRESET_MODE_INACTIVE)

        coordinator.async_clear_preset_mode.assert_awaited_once_with("unit_1")
        coordinator.async_set_preset_mode.assert_not_awaited()

    @pytest.mark.parametrize("invalid_option", ["intensive", "extract_only", "supply_only", "bad"])
    async def test_rejects_invalid_option(self, invalid_option: str) -> None:
        select, coordinator = _preset_select()
        select.entity_id = "select.unit_1_preset_mode"

        with pytest.raises(ServiceValidationError) as exc_info:
            await select.async_select_option(invalid_option)

        assert exc_info.value.translation_domain == "select"
        assert exc_info.value.translation_key == "not_valid_option"
        assert exc_info.value.translation_placeholders == {
            "entity_id": "select.unit_1_preset_mode",
            "option": invalid_option,
            "options": ", ".join(select.options),
        }
        coordinator.async_set_preset_mode.assert_not_awaited()
        coordinator.async_clear_preset_mode.assert_not_awaited()
