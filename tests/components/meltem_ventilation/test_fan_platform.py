"""Tests for the fan platform."""

from __future__ import annotations

from dataclasses import replace
from typing import Any
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.helpers.restore_state import RestoredExtraData

from custom_components.meltem_ventilation.const import (
    DIRECTION_EXTRACT,
    DIRECTION_SUPPLY,
    Direction,
)
from custom_components.meltem_ventilation.fan import MeltemDirectionalFanEntity
from custom_components.meltem_ventilation.models import RoomConfig, RoomState

from .common import mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
# s-series units top out at 97 m3/h instead of 100.
_ROOM_S = replace(_ROOM, profile="s_plain")


def _coordinator(levels: tuple[int | None, int | None] = (40, 40)) -> MagicMock:
    coordinator = mock_coordinator(
        data={"unit_1": RoomState(target_level=40, operation_mode="manual")}
    )
    coordinator.rooms = [_ROOM]
    coordinator.flow_write_uncertain.return_value = False
    coordinator.effective_levels.return_value = levels
    coordinator.level_source.return_value = None
    coordinator.level_write_fallback.return_value = None
    return coordinator


def _fan(
    coordinator: MagicMock,
    direction: Direction = DIRECTION_SUPPLY,
    room: RoomConfig = _ROOM,
) -> MeltemDirectionalFanEntity:
    return MeltemDirectionalFanEntity(coordinator, room, direction)


def _assert_written(coordinator: MagicMock, direction: Direction, level: int) -> None:
    coordinator.async_set_direction_level.assert_awaited_once_with("unit_1", direction, level)


async def _add_to_hass(
    fan: MeltemDirectionalFanEntity,
    extra_data: RestoredExtraData | None = None,
    *,
    extra_mock: AsyncMock | None = None,
) -> AsyncMock:
    mock = extra_mock if extra_mock is not None else AsyncMock(return_value=extra_data)
    with (
        patch("homeassistant.helpers.update_coordinator.CoordinatorEntity.async_added_to_hass"),
        patch.object(fan, "async_get_last_extra_data", new=mock),
    ):
        await fan.async_added_to_hass()
    return mock


class TestReadState:
    @pytest.mark.parametrize(
        ("room", "levels", "direction", "percentage"),
        [
            pytest.param(_ROOM, (60, 30), DIRECTION_SUPPLY, 60, id="supply"),
            pytest.param(_ROOM, (60, 30), DIRECTION_EXTRACT, 30, id="extract"),
            pytest.param(_ROOM, (None, None), DIRECTION_SUPPLY, None, id="no-data"),
            pytest.param(_ROOM_S, (97, 97), DIRECTION_SUPPLY, 100, id="s-series-full"),
            # Intensive ventilation and profile mismatches can exceed the rated flow.
            pytest.param(_ROOM_S, (120, 120), DIRECTION_SUPPLY, 100, id="s-series-capped"),
            pytest.param(_ROOM, (120, 120), DIRECTION_SUPPLY, 100, id="ii-series-capped"),
        ],
    )
    def test_percentage_follows_the_own_airflow(
        self,
        room: RoomConfig,
        levels: tuple[int | None, int | None],
        direction: Direction,
        percentage: int | None,
    ) -> None:
        assert _fan(_coordinator(levels), direction, room).percentage == percentage

    def test_is_on_follows_the_own_direction(self) -> None:
        coordinator = _coordinator((50, 0))

        assert _fan(coordinator).is_on is True
        assert _fan(coordinator, DIRECTION_EXTRACT).is_on is False
        assert _fan(_coordinator((None, None))).is_on is None

    def test_speed_count_matches_profile_max_airflow(self) -> None:
        coordinator = _coordinator()

        assert _fan(coordinator, room=_ROOM).speed_count == 100
        assert _fan(coordinator, room=_ROOM_S).speed_count == 97

    def test_unique_ids_differ_per_direction(self) -> None:
        coordinator = _coordinator()

        assert _fan(coordinator).unique_id != _fan(coordinator, DIRECTION_EXTRACT).unique_id

    def test_unavailable_when_room_is_unavailable(self) -> None:
        coordinator = _coordinator()
        fan = _fan(coordinator)
        assert fan.available is True

        coordinator.room_available.return_value = False
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()
        assert fan.available is False

    def test_coordinator_update_for_another_room_is_ignored(self) -> None:
        coordinator = _coordinator((75, 75))
        coordinator.room_updated.return_value = False
        fan = _fan(coordinator)

        with patch.object(fan, "async_write_ha_state") as write_state:
            fan._handle_coordinator_update()

        write_state.assert_not_called()
        assert fan.extra_restore_state_data is None

    def test_available_when_flow_control_is_stale(self) -> None:
        coordinator = _coordinator()
        coordinator.read_group_available.return_value = False

        assert _fan(coordinator).available is True
        coordinator.read_group_available.assert_not_called()


class TestWrites:
    """The fan converts percent to m3/h; the coordinator decides how to write."""

    async def test_set_percentage_delegates_one_direction(self) -> None:
        coordinator = _coordinator((40, 30))

        await _fan(coordinator, DIRECTION_EXTRACT).async_set_percentage(60)

        _assert_written(coordinator, DIRECTION_EXTRACT, 60)

    async def test_turn_off_writes_zero_for_the_own_direction(self) -> None:
        coordinator = _coordinator((40, 30))

        await _fan(coordinator).async_turn_off()

        _assert_written(coordinator, DIRECTION_SUPPLY, 0)

    @pytest.mark.parametrize(("requested", "expected"), [(-10, 0), (150, 100)])
    async def test_percentage_is_clamped(self, requested: int, expected: int) -> None:
        coordinator = _coordinator((40, 30))

        await _fan(coordinator).async_set_percentage(requested)

        _assert_written(coordinator, DIRECTION_SUPPLY, expected)

    async def test_percentage_is_converted_to_airflow(self) -> None:
        coordinator = _coordinator((0, 0))

        await _fan(coordinator, room=_ROOM_S).async_set_percentage(50)

        _assert_written(coordinator, DIRECTION_SUPPLY, 49)


class TestTurnOn:
    async def test_turn_on_from_zero_uses_a_default_speed(self) -> None:
        coordinator = _coordinator((0, 30))

        await _fan(coordinator).async_turn_on()

        _assert_written(coordinator, DIRECTION_SUPPLY, 50)

    async def test_turn_on_restores_the_last_running_speed(self) -> None:
        coordinator = _coordinator((70, 30))
        fan = _fan(coordinator)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()
        coordinator.effective_levels.return_value = (0, 30)

        await fan.async_turn_on()

        _assert_written(coordinator, DIRECTION_SUPPLY, 70)

    async def test_turn_on_while_running_keeps_the_unit_untouched(self) -> None:
        """Re-sending the measured level would end a running sensor mode."""
        coordinator = _coordinator((48, 51))
        coordinator.safe_data = {"unit_1": RoomState(operation_mode="co2_control")}

        await _fan(coordinator).async_turn_on()

        coordinator.async_set_direction_level.assert_not_awaited()

    async def test_turn_on_with_an_explicit_percentage_still_writes(self) -> None:
        coordinator = _coordinator((48, 51))

        await _fan(coordinator).async_turn_on(percentage=80)

        _assert_written(coordinator, DIRECTION_SUPPLY, 80)

    @pytest.mark.parametrize("percentage", [0, -10])
    async def test_turn_on_with_non_positive_percentage_uses_the_default_speed(
        self, percentage: int
    ) -> None:
        coordinator = _coordinator((0, 30))

        await _fan(coordinator).async_turn_on(percentage=percentage)

        _assert_written(coordinator, DIRECTION_SUPPLY, 50)

    async def test_turn_on_restores_persisted_speed_after_restart(self) -> None:
        coordinator = _coordinator((0, 0))
        fan = _fan(coordinator)
        assert fan.extra_restore_state_data is None
        await _add_to_hass(fan, RestoredExtraData({"last_on_percentage": 65}))

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 65}
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 65)

    @pytest.mark.parametrize(
        "payload",
        [
            pytest.param({}, id="missing-key"),
            pytest.param({"last_on_percentage": None}, id="none"),
            pytest.param({"last_on_percentage": True}, id="bool"),
            pytest.param({"last_on_percentage": 0}, id="zero"),
            pytest.param({"last_on_percentage": -5}, id="negative"),
            pytest.param({"last_on_percentage": 101}, id="above-100"),
            pytest.param({"last_on_percentage": "65"}, id="string"),
        ],
    )
    async def test_invalid_persisted_speed_is_ignored(self, payload: dict[str, Any]) -> None:
        coordinator = _coordinator((0, 0))
        fan = _fan(coordinator)
        await _add_to_hass(fan, RestoredExtraData(payload))

        assert fan.extra_restore_state_data is None
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 50)

    async def test_live_positive_speed_wins_over_persisted_speed_on_add(self) -> None:
        coordinator = _coordinator((80, 80))
        fan = _fan(coordinator)
        extra_mock = await _add_to_hass(fan)

        extra_mock.assert_not_awaited()
        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 80}

    async def test_reload_during_intensive_keeps_persisted_base_speed(self) -> None:
        coordinator = _coordinator((80, 80))
        coordinator.level_source.return_value = "measured"
        coordinator.safe_data = {
            "unit_1": RoomState(
                intensive_active=True,
                operation_mode=None,
                supply_air_flow=80,
                extract_air_flow=80,
            )
        }
        fan = _fan(coordinator)
        await _add_to_hass(fan, RestoredExtraData({"last_on_percentage": 35}))

        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 35}
        coordinator.effective_levels.return_value = (0, 0)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 35)

    async def test_pending_write_during_intensive_updates_remembered_speed(self) -> None:
        coordinator = _coordinator((35, 35))
        fan = _fan(coordinator)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        coordinator.safe_data = {"unit_1": RoomState(intensive_active=True)}
        coordinator.level_source.return_value = "pending"
        coordinator.effective_levels.return_value = (65, 65)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        coordinator.safe_data = {"unit_1": RoomState(intensive_active=False)}
        coordinator.level_source.return_value = "target"
        coordinator.effective_levels.return_value = (0, 0)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 65)

    async def test_intensive_during_sensor_mode_keeps_pre_intensive_speed(self) -> None:
        coordinator = _coordinator((35, 35))
        coordinator.level_source.return_value = "measured"
        coordinator.safe_data = {
            "unit_1": RoomState(
                operation_mode="co2_control",
                intensive_active=False,
                supply_air_flow=35,
                extract_air_flow=35,
            )
        }
        fan = _fan(coordinator)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        coordinator.effective_levels.return_value = (100, 100)
        coordinator.safe_data = {
            "unit_1": RoomState(
                operation_mode="co2_control",
                intensive_active=True,
                supply_air_flow=100,
                extract_air_flow=100,
            )
        }
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        coordinator.effective_levels.return_value = (0, 0)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 35)

    async def test_optimistic_intensive_keeps_pre_intensive_speed(self) -> None:
        coordinator = _coordinator((40, 40))
        coordinator.level_source.return_value = "measured"
        fan = _fan(coordinator)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        coordinator.optimistic_intensive.return_value = True
        coordinator.effective_levels.return_value = (95, 95)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()

        coordinator.optimistic_intensive.return_value = None
        coordinator.effective_levels.return_value = (0, 0)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 40)

    async def test_live_update_during_restore_is_not_overwritten_by_stale_extra_data(
        self,
    ) -> None:
        coordinator = _coordinator((0, 0))
        fan = _fan(coordinator)

        async def _restore_while_live_arrives() -> RestoredExtraData:
            coordinator.effective_levels.return_value = (80, 80)
            with patch.object(fan, "async_write_ha_state"):
                fan._handle_coordinator_update()
            return RestoredExtraData({"last_on_percentage": 35})

        await _add_to_hass(fan, extra_mock=AsyncMock(side_effect=_restore_while_live_arrives))

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 80}


class TestAttributes:
    def test_level_source_and_opposite_airflow_are_exposed(self) -> None:
        coordinator = _coordinator((40, 30))
        coordinator.level_source.return_value = "target"

        attributes = _fan(coordinator).extra_state_attributes

        assert attributes["level_source"] == "target"
        assert attributes["opposite_airflow"] == 30
        assert attributes["opposite_airflow_known"] is True
        assert "last_write_fallback" not in attributes

    def test_unknown_opposite_announces_the_balanced_fallback(self) -> None:
        attributes = _fan(_coordinator((40, None))).extra_state_attributes

        assert attributes["next_write_fallback"] == "both_directions_balanced_manual"

    def test_uncertain_flow_omits_balanced_next_write_fallback(self) -> None:
        coordinator = _coordinator((None, None))
        coordinator.flow_write_uncertain.return_value = True

        attributes = _fan(coordinator).extra_state_attributes

        assert "next_write_fallback" not in attributes

    def test_stale_flow_control_reports_unknown_operating_mode(self) -> None:
        coordinator = _coordinator((40, 40))
        coordinator.read_group_fresh.return_value = False
        coordinator.safe_data = {"unit_1": RoomState(operation_mode="co2_control")}

        attributes = _fan(coordinator).extra_state_attributes

        assert attributes["operating_mode_known"] is False
        assert attributes["fan_write_may_override_mode"] is True

    def test_pending_write_with_known_levels_clears_unknown_mode_warning(self) -> None:
        coordinator = _coordinator((60, 60))
        coordinator.level_source.return_value = "pending"
        coordinator.read_group_fresh.return_value = False
        coordinator.safe_data = {"unit_1": RoomState(operation_mode=None)}

        attributes = _fan(coordinator).extra_state_attributes

        assert "operating_mode_known" not in attributes
        assert "fan_write_may_override_mode" not in attributes

    def test_last_write_fallback_comes_from_the_coordinator(self) -> None:
        coordinator = _coordinator((60, 60))
        coordinator.level_write_fallback.return_value = "unknown_mode_overridden"
        coordinator.safe_data = {"unit_1": RoomState(target_level=60)}

        attributes = _fan(coordinator).extra_state_attributes

        assert attributes["last_write_fallback"] == "unknown_mode_overridden"
        assert attributes["operating_mode_known"] is False

    def test_linked_airflow_omits_balanced_fallback_but_keeps_unknown_mode_warning(self) -> None:
        coordinator = _coordinator((40, None))
        coordinator.airflow_linked.return_value = True
        coordinator.read_group_fresh.return_value = False

        attributes = _fan(coordinator).extra_state_attributes

        assert "next_write_fallback" not in attributes
        assert attributes["operating_mode_known"] is False
        assert attributes["fan_write_may_override_mode"] is True
