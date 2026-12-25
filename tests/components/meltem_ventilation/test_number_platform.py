"""Tests for the number platform."""

from __future__ import annotations

from collections.abc import Callable, Iterable
from types import SimpleNamespace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.components.number import NumberMode
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError
from homeassistant.helpers.entity import Entity

from custom_components.meltem_ventilation.models import RoomConfig, RoomState
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
    MeltemControlSettingNumber,
    MeltemExternalInputNumber,
    async_setup_entry,
)

from .common import mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
_HUMIDITY_MIN_LEVEL = next(
    description
    for description in CONTROL_SETTING_DESCRIPTIONS
    if description.key == "humidity_min_level"
)
_EXTERNAL_ON_DELAY = next(
    description
    for description in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
    if description.key == "external_input_on_delay"
)


def _number(state: RoomState | None = None) -> MeltemControlSettingNumber:
    coordinator = mock_coordinator(data={"unit_1": state or RoomState()})
    return MeltemControlSettingNumber(coordinator, _ROOM, _HUMIDITY_MIN_LEVEL)


class TestControlSettingNumber:
    def test_unavailable_when_control_settings_are_stale(self) -> None:
        number = _number(RoomState(humidity_min_level=30))
        assert number.available is True

        with patch.object(
            number.coordinator, "read_group_available", return_value=False
        ) as read_group:
            with patch.object(number, "async_write_ha_state"):
                number._handle_coordinator_update()

            assert number.available is False
            read_group.assert_called_with("unit_1", "control_settings")

    def test_reads_the_setting(self) -> None:
        assert _number(RoomState(humidity_min_level=30)).native_value == 30.0
        assert _number(RoomState(humidity_min_level=0)).native_value == 0.0
        assert _number(RoomState(humidity_min_level=None)).native_value is None

    @pytest.mark.parametrize(("raw", "expected"), [(0.0, 0), (44.6, 45), (100.0, 100)])
    async def test_writes_the_rounded_setting(self, raw: float, expected: int) -> None:
        number = _number()

        with patch.object(
            number.coordinator, "async_set_control_setting", new_callable=AsyncMock
        ) as async_set_control_setting:
            await number.async_set_native_value(raw)

        async_set_control_setting.assert_awaited_once_with("unit_1", "humidity_min_level", expected)

    @pytest.mark.parametrize(
        "value",
        [
            float("nan"),
            float("inf"),
            float("-inf"),
            True,
            False,
            10**400,
            -0.1,
            100.1,
            1e308,
        ],
    )
    async def test_rejects_non_finite_and_out_of_range_values(self, value: float) -> None:
        number = _number()

        with (
            patch.object(
                number.coordinator, "async_set_control_setting", new_callable=AsyncMock
            ) as async_set,
            pytest.raises(ServiceValidationError) as exc_info,
        ):
            await number.async_set_native_value(value)

        assert exc_info.value.translation_domain == "number"
        assert exc_info.value.translation_key == "out_of_range"
        assert exc_info.value.translation_placeholders == {
            "value": str(value),
            "entity_id": "humidity_min_level",
            "min_value": "0",
            "max_value": "100",
        }
        async_set.assert_not_awaited()

    def test_all_number_descriptions_declare_config_category(self) -> None:
        for description in (*CONTROL_SETTING_DESCRIPTIONS, *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS):
            assert description.entity_category is EntityCategory.CONFIG

    def test_coarse_percent_levels_use_slider_and_exact_settings_use_box(self) -> None:
        coordinator = mock_coordinator()
        description_modes = {
            desc.key: desc.mode
            for desc in (*CONTROL_SETTING_DESCRIPTIONS, *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS)
        }
        entity_modes = {
            desc.key: MeltemControlSettingNumber(coordinator, _ROOM, desc).mode
            for desc in CONTROL_SETTING_DESCRIPTIONS
        } | {
            desc.key: MeltemExternalInputNumber(coordinator, _ROOM, desc).mode
            for desc in EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
        }

        for slider_key in (
            "humidity_min_level",
            "humidity_max_level",
            "co2_min_level",
            "co2_max_level",
            "external_input_level",
        ):
            assert description_modes[slider_key] is NumberMode.SLIDER
            assert entity_modes[slider_key] is NumberMode.SLIDER
        for box_key in (
            "humidity_starting_point",
            "co2_starting_point",
            "external_input_on_delay",
            "external_input_run_on",
        ):
            assert description_modes[box_key] is NumberMode.BOX
            assert entity_modes[box_key] is NumberMode.BOX


class TestExternalInputNumber:
    async def test_enables_read_while_added_and_writes_rounded_value(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.last_update_success = True
        coordinator.room_available.return_value = True
        coordinator.external_input_value.return_value = None
        coordinator.async_add_listener.return_value = lambda: None
        remove_diagnostic = MagicMock()
        coordinator.async_add_diagnostic_listener.return_value = remove_diagnostic
        description = EXTERNAL_INPUT_NUMBER_DESCRIPTIONS[0]
        entity = MeltemExternalInputNumber(coordinator, _ROOM, description)
        entity.hass = hass
        entity.entity_id = "number.unit_1_external_input_level"

        assert entity.available is False
        assert entity.native_value is None

        await entity.async_added_to_hass()
        coordinator.set_external_input_enabled.assert_called_once_with(
            "unit_1", "external_input_level", True
        )
        coordinator.async_add_diagnostic_listener.assert_called_once()

        coordinator.external_input_value.return_value = 60
        assert entity.available is True
        assert entity.native_value == 60.0

        with patch.object(
            coordinator, "async_set_external_input_setting", new_callable=AsyncMock
        ) as async_set:
            await entity.async_set_native_value(46.2)
        async_set.assert_awaited_once_with("unit_1", "external_input_level", 46)

        await entity.async_remove(force_remove=True)
        coordinator.set_external_input_enabled.assert_called_with(
            "unit_1", "external_input_level", False
        )
        remove_diagnostic.assert_called_once()

    async def test_diagnostic_timer_refreshes_only_when_reported_state_changes(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.last_update_success = True
        coordinator.room_available.return_value = True
        coordinator.external_input_value.return_value = None
        coordinator.async_add_listener.return_value = lambda: None
        diagnostic_callbacks: list[Callable[[], None]] = []

        def _capture_listener(callback_fn: Callable[[], None]) -> Callable[[], None]:
            diagnostic_callbacks.append(callback_fn)
            return lambda: None

        coordinator.async_add_diagnostic_listener.side_effect = _capture_listener
        entity = MeltemExternalInputNumber(coordinator, _ROOM, _EXTERNAL_ON_DELAY)
        entity.hass = hass
        entity.entity_id = "number.unit_1_external_input_on_delay"

        await entity.async_added_to_hass()
        assert len(diagnostic_callbacks) == 1
        tick = diagnostic_callbacks[0]

        with patch.object(entity, "async_write_ha_state") as write_state:
            # Unchanged unavailable state does not spam state writes.
            tick()
            write_state.assert_not_called()

            # Zero is a valid available reading and triggers one state write.
            coordinator.external_input_value.return_value = 0
            assert entity.available is True
            assert entity.native_value == 0.0
            tick()
            write_state.assert_called_once()

            # Steady state does not rewrite on subsequent ticks.
            write_state.reset_mock()
            tick()
            write_state.assert_not_called()

            # Coordinator state write keeps _last_reported_value in sync.
            coordinator.external_input_value.return_value = 5
            with patch("homeassistant.helpers.entity.Entity._async_write_ha_state"):
                entity._async_write_ha_state()
            tick()
            write_state.assert_not_called()

            # Room becoming unavailable triggers one transition to unavailable.
            coordinator.room_available.return_value = False
            assert entity.available is False
            tick()
            write_state.assert_called_once()
            write_state.reset_mock()
            tick()
            write_state.assert_not_called()

            # Recovery followed by stale expiry (None) triggers transitions cleanly.
            coordinator.room_available.return_value = True
            tick()
            write_state.assert_called_once()
            write_state.reset_mock()
            coordinator.external_input_value.return_value = None
            assert entity.available is False
            tick()
            write_state.assert_called_once()

    @pytest.mark.parametrize(
        "value",
        [
            float("nan"),
            float("inf"),
            float("-inf"),
            True,
            False,
            10**400,
            9.9,
            100.1,
            -1.0,
            1e308,
        ],
    )
    async def test_rejects_non_finite_and_out_of_range_values(self, value: float) -> None:
        coordinator = mock_coordinator()
        entity = MeltemExternalInputNumber(
            coordinator, _ROOM, EXTERNAL_INPUT_NUMBER_DESCRIPTIONS[0]
        )
        entity.entity_id = "number.unit_1_external_input_level"

        with (
            patch.object(
                coordinator, "async_set_external_input_setting", new_callable=AsyncMock
            ) as async_set,
            pytest.raises(ServiceValidationError) as exc_info,
        ):
            await entity.async_set_native_value(value)

        assert exc_info.value.translation_domain == "number"
        assert exc_info.value.translation_key == "out_of_range"
        assert exc_info.value.translation_placeholders == {
            "value": str(value),
            "entity_id": "number.unit_1_external_input_level",
            "min_value": "10",
            "max_value": "100",
        }
        async_set.assert_not_awaited()


async def test_async_setup_entry_creates_entities_per_room_profile(hass: HomeAssistant) -> None:
    plain_room = RoomConfig(
        key="plain", name="Plain", profile="ii_plain", slave=2, subentry_id="sub-1"
    )
    fc_room = RoomConfig(key="fc", name="FC", profile="ii_fc", slave=3, subentry_id="sub-2")
    coordinator = mock_coordinator()
    coordinator.rooms = [plain_room, fc_room]
    entry: Any = SimpleNamespace(runtime_data=SimpleNamespace(coordinator=coordinator))
    added: list[tuple[list[Entity], str | None]] = []

    def _add_entities(
        new_entities: Iterable[Entity],
        update_before_add: bool = False,
        *,
        config_subentry_id: str | None = None,
    ) -> None:
        del update_before_add
        added.append((list(new_entities), config_subentry_id))

    await async_setup_entry(hass, entry, _add_entities)

    assert len(added) == 2
    plain_entities, plain_subentry = added[0]
    fc_entities, fc_subentry = added[1]
    assert plain_subentry == "sub-1"
    assert fc_subentry == "sub-2"
    assert [entity.entity_description.key for entity in plain_entities] == [
        "external_input_level",
        "external_input_on_delay",
        "external_input_run_on",
    ]
    assert all(isinstance(entity, MeltemExternalInputNumber) for entity in plain_entities)
    assert len(fc_entities) == len(CONTROL_SETTING_DESCRIPTIONS) + len(
        EXTERNAL_INPUT_NUMBER_DESCRIPTIONS
    )
    assert all(
        isinstance(entity, MeltemControlSettingNumber)
        for entity in fc_entities[: len(CONTROL_SETTING_DESCRIPTIONS)]
    )
