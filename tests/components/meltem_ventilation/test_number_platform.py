"""Tests for the number platform."""

from __future__ import annotations

from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.components.number import NumberMode
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError

from custom_components.meltem_ventilation.models import RoomConfig, RoomState
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
    MeltemControlSettingNumber,
    MeltemExternalInputNumber,
)

from .common import mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
_HUMIDITY_MIN_LEVEL = next(
    description
    for description in CONTROL_SETTING_DESCRIPTIONS
    if description.key == "humidity_min_level"
)


def _number(state: RoomState | None = None) -> MeltemControlSettingNumber:
    coordinator = mock_coordinator()
    coordinator.last_update_success = True
    coordinator.room_available.return_value = True
    coordinator.read_group_for_entity.return_value = "control_settings"
    coordinator.read_group_available.return_value = True
    coordinator.safe_data = {"unit_1": state or RoomState()}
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

    async def test_writes_the_rounded_setting(self) -> None:
        number = _number()

        with patch.object(
            number.coordinator, "async_set_control_setting", new_callable=AsyncMock
        ) as async_set_control_setting:
            await number.async_set_native_value(44.6)

        async_set_control_setting.assert_awaited_once_with("unit_1", "humidity_min_level", 45)

    @pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
    async def test_rejects_non_finite_values(self, value: float) -> None:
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
        async_set.assert_not_awaited()

    def test_all_number_descriptions_declare_config_category(self) -> None:
        for description in (*CONTROL_SETTING_DESCRIPTIONS, *EXTERNAL_INPUT_NUMBER_DESCRIPTIONS):
            assert description.entity_category is EntityCategory.CONFIG

    def test_coarse_percent_levels_use_slider_and_exact_settings_use_box(self) -> None:
        coordinator = mock_coordinator()
        modes = {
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
            assert modes[slider_key] is NumberMode.SLIDER
        for box_key in (
            "humidity_starting_point",
            "co2_starting_point",
            "external_input_on_delay",
            "external_input_run_on",
        ):
            assert modes[box_key] is NumberMode.BOX


class TestExternalInputNumber:
    async def test_enables_read_while_added_and_writes_rounded_value(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = mock_coordinator()
        coordinator.last_update_success = True
        coordinator.room_available.return_value = True
        coordinator.external_input_value.return_value = None
        coordinator.async_add_listener.return_value = lambda: None
        coordinator.async_add_diagnostic_listener.return_value = lambda: None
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

    @pytest.mark.parametrize("value", [float("nan"), float("inf"), float("-inf")])
    async def test_rejects_non_finite_values(self, value: float) -> None:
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
        async_set.assert_not_awaited()
