"""Tests for the fan platform."""

from __future__ import annotations

from collections.abc import Iterable
from dataclasses import replace
from types import SimpleNamespace
from typing import cast
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.components.fan.const import FanEntityFeature
from homeassistant.core import HomeAssistant
from homeassistant.helpers.entity import Entity
from homeassistant.helpers.restore_state import RestoredExtraData

from custom_components.meltem_ventilation.const import (
    DIRECTION_EXTRACT,
    DIRECTION_SUPPLY,
    DOMAIN,
    LEVEL_SOURCE_MEASURED,
    LEVEL_SOURCE_PENDING,
    LEVEL_SOURCE_TARGET,
    LEVEL_WRITE_FALLBACK_BALANCED,
    LEVEL_WRITE_FALLBACK_UNKNOWN_MODE,
    Direction,
)
from custom_components.meltem_ventilation.fan import (
    PARALLEL_UPDATES,
    MeltemDirectionalFanEntity,
    async_setup_entry,
)
from custom_components.meltem_ventilation.models import (
    MeltemIntegrationConfigEntry,
    RoomConfig,
    RoomState,
)

from .common import TEST_ENTRY_ID, mock_coordinator

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)
# s-series units top out at 97 m3/h instead of 100.
_ROOM_S = replace(_ROOM, profile="s_plain")
_DEFAULT_STATE = RoomState(target_level=40, operation_mode="manual")


def _coordinator(
    levels: tuple[int | None, int | None] = (40, 40),
    *,
    state: RoomState = _DEFAULT_STATE,
    level_source: str | None = None,
) -> MagicMock:
    coordinator = mock_coordinator(data={"unit_1": state})
    coordinator.effective_levels.return_value = levels
    coordinator.level_source.return_value = level_source
    return coordinator


def _fan(
    coordinator: MagicMock,
    direction: Direction = DIRECTION_SUPPLY,
    room: RoomConfig = _ROOM,
) -> MeltemDirectionalFanEntity:
    return MeltemDirectionalFanEntity(coordinator, room, direction)


def _assert_written(coordinator: MagicMock, direction: Direction, level: int) -> None:
    coordinator.async_set_direction_level.assert_awaited_once_with("unit_1", direction, level)


def _dispatch_update(fan: MeltemDirectionalFanEntity) -> MagicMock:
    with patch.object(fan, "async_write_ha_state") as write_state:
        fan._handle_coordinator_update()
    return write_state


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


async def test_setup_entry_creates_only_supported_fan_entities() -> None:
    coordinator = mock_coordinator()
    coordinator.rooms = [
        replace(_ROOM, key="both", subentry_id="sub_both"),
        replace(
            _ROOM,
            key="supply_only",
            supported_entity_keys=frozenset({"supply_level"}),
            subentry_id="sub_supply",
        ),
        replace(
            _ROOM,
            key="extract_only",
            supported_entity_keys=frozenset({"extract_level"}),
            subentry_id="sub_extract",
        ),
        replace(
            _ROOM,
            key="neither",
            supported_entity_keys=frozenset({"operation_mode"}),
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
        (
            subentry_id,
            [(type(entity), entity.unique_id, entity.translation_key) for entity in entities],
        )
        for entities, subentry_id in added
    ] == [
        (
            "sub_both",
            [
                (
                    MeltemDirectionalFanEntity,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_both_supply_level",
                    "supply_level",
                ),
                (
                    MeltemDirectionalFanEntity,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_both_extract_level",
                    "extract_level",
                ),
            ],
        ),
        (
            "sub_supply",
            [
                (
                    MeltemDirectionalFanEntity,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_supply_only_supply_level",
                    "supply_level",
                ),
            ],
        ),
        (
            "sub_extract",
            [
                (
                    MeltemDirectionalFanEntity,
                    f"{DOMAIN}_{TEST_ENTRY_ID}_extract_only_extract_level",
                    "extract_level",
                ),
            ],
        ),
    ]


class TestReadState:
    @pytest.mark.parametrize(
        ("room", "levels", "direction", "percentage"),
        [
            pytest.param(_ROOM, (60, 30), DIRECTION_SUPPLY, 60, id="supply"),
            pytest.param(_ROOM, (60, 30), DIRECTION_EXTRACT, 30, id="extract"),
            pytest.param(_ROOM, (0, 30), DIRECTION_SUPPLY, 0, id="zero"),
            pytest.param(_ROOM, (-5, 30), DIRECTION_SUPPLY, 0, id="negative-clamped-to-zero"),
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
        partial = _coordinator((None, 25))

        assert _fan(coordinator, DIRECTION_SUPPLY).is_on is True
        assert _fan(coordinator, DIRECTION_EXTRACT).is_on is False
        assert _fan(partial, DIRECTION_SUPPLY).is_on is None
        assert _fan(partial, DIRECTION_EXTRACT).is_on is True

    def test_speed_count_matches_profile_max_airflow(self) -> None:
        coordinator = _coordinator()

        assert _fan(coordinator, room=_ROOM).speed_count == 100
        assert _fan(coordinator, room=_ROOM_S).speed_count == 97

    def test_entity_metadata_per_direction(self) -> None:
        coordinator = _coordinator()
        supply = _fan(coordinator, DIRECTION_SUPPLY)
        extract = _fan(coordinator, DIRECTION_EXTRACT)
        expected_features = (
            FanEntityFeature.SET_SPEED | FanEntityFeature.TURN_OFF | FanEntityFeature.TURN_ON
        )

        assert supply.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_supply_level"
        assert extract.unique_id == f"{DOMAIN}_{TEST_ENTRY_ID}_unit_1_extract_level"
        assert supply.translation_key == "supply_level"
        assert extract.translation_key == "extract_level"
        assert supply.entity_category is None
        assert extract.entity_category is None
        assert supply.supported_features == expected_features
        assert extract.supported_features == expected_features

    def test_unavailable_when_room_or_coordinator_is_unavailable(self) -> None:
        coordinator = _coordinator()
        fan = _fan(coordinator)
        assert fan.available is True

        coordinator.room_available.return_value = False
        _dispatch_update(fan).assert_called_once_with()
        assert fan.available is False

        coordinator.room_available.return_value = True
        coordinator.last_update_success = False
        assert fan.available is False

    def test_coordinator_update_for_another_room_is_ignored(self) -> None:
        coordinator = _coordinator((75, 75))
        coordinator.room_updated.return_value = False
        fan = _fan(coordinator)

        _dispatch_update(fan).assert_not_called()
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

    @pytest.mark.parametrize(
        ("percentage", "expected_level"), [(0, 0), (1, 1), (50, 49), (100, 97)]
    )
    async def test_percentage_is_converted_to_airflow(
        self, percentage: int, expected_level: int
    ) -> None:
        coordinator = _coordinator((0, 0))

        await _fan(coordinator, room=_ROOM_S).async_set_percentage(percentage)

        _assert_written(coordinator, DIRECTION_SUPPLY, expected_level)


class TestTurnOn:
    @pytest.mark.parametrize(
        "levels",
        [
            pytest.param((0, 30), id="off"),
            pytest.param((None, None), id="unknown"),
        ],
    )
    async def test_turn_on_when_off_or_unknown_uses_a_default_speed(
        self, levels: tuple[int | None, int | None]
    ) -> None:
        coordinator = _coordinator(levels)

        await _fan(coordinator).async_turn_on()

        _assert_written(coordinator, DIRECTION_SUPPLY, 50)

    async def test_turn_on_restores_the_last_running_speed(self) -> None:
        coordinator = _coordinator((70, 30))
        fan = _fan(coordinator)
        _dispatch_update(fan)

        coordinator.effective_levels.return_value = (0, 30)
        _dispatch_update(fan)

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 70}
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 70)

    async def test_turn_on_while_running_keeps_the_unit_untouched(self) -> None:
        """Re-sending the measured level would end a running sensor mode."""
        coordinator = _coordinator((48, 51), state=RoomState(operation_mode="co2_control"))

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

    @pytest.mark.parametrize("restored_percentage", [1, 65, 100])
    async def test_turn_on_restores_persisted_speed_after_restart(
        self, restored_percentage: int
    ) -> None:
        coordinator = _coordinator((0, 0))
        fan = _fan(coordinator)
        assert fan.extra_restore_state_data is None
        await _add_to_hass(fan, RestoredExtraData({"last_on_percentage": restored_percentage}))

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": restored_percentage}
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, restored_percentage)

    @pytest.mark.parametrize(
        "extra_data",
        [
            pytest.param(None, id="no-extra-data"),
            pytest.param(RestoredExtraData({}), id="missing-key"),
            pytest.param(RestoredExtraData({"last_on_percentage": None}), id="none"),
            pytest.param(RestoredExtraData({"last_on_percentage": True}), id="bool"),
            pytest.param(RestoredExtraData({"last_on_percentage": 65.0}), id="float"),
            pytest.param(RestoredExtraData({"last_on_percentage": 0}), id="zero"),
            pytest.param(RestoredExtraData({"last_on_percentage": -5}), id="negative"),
            pytest.param(RestoredExtraData({"last_on_percentage": 101}), id="above-100"),
            pytest.param(RestoredExtraData({"last_on_percentage": "65"}), id="string"),
        ],
    )
    async def test_missing_or_invalid_persisted_speed_is_ignored(
        self, extra_data: RestoredExtraData | None
    ) -> None:
        coordinator = _coordinator((0, 0))
        fan = _fan(coordinator)
        await _add_to_hass(fan, extra_data)

        assert fan.extra_restore_state_data is None
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 50)

    async def test_live_positive_speed_wins_over_persisted_speed_on_add(self) -> None:
        coordinator = _coordinator((80, 80))
        fan = _fan(coordinator)
        extra_mock = await _add_to_hass(fan, RestoredExtraData({"last_on_percentage": 35}))

        extra_mock.assert_not_awaited()
        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 80}

    async def test_reload_during_intensive_keeps_persisted_base_speed(self) -> None:
        coordinator = _coordinator(
            (80, 80),
            state=RoomState(
                intensive_active=True,
                operation_mode=None,
                supply_air_flow=80,
                extract_air_flow=80,
            ),
            level_source=LEVEL_SOURCE_MEASURED,
        )
        fan = _fan(coordinator)
        await _add_to_hass(fan, RestoredExtraData({"last_on_percentage": 35}))
        _dispatch_update(fan)

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 35}
        coordinator.effective_levels.return_value = (0, 0)
        _dispatch_update(fan)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 35)

    async def test_pending_write_during_intensive_updates_remembered_speed(self) -> None:
        coordinator = _coordinator((35, 35))
        fan = _fan(coordinator)
        _dispatch_update(fan)

        coordinator.data = {"unit_1": RoomState(intensive_active=True)}
        coordinator.level_source.return_value = LEVEL_SOURCE_PENDING
        coordinator.effective_levels.return_value = (65, 65)
        _dispatch_update(fan)

        coordinator.data = {"unit_1": RoomState(intensive_active=False)}
        coordinator.level_source.return_value = LEVEL_SOURCE_TARGET
        coordinator.effective_levels.return_value = (0, 0)
        _dispatch_update(fan)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 65)

    async def test_intensive_during_sensor_mode_keeps_pre_intensive_speed(self) -> None:
        coordinator = _coordinator(
            (35, 35),
            state=RoomState(
                operation_mode="co2_control",
                intensive_active=False,
                supply_air_flow=35,
                extract_air_flow=35,
            ),
            level_source=LEVEL_SOURCE_MEASURED,
        )
        fan = _fan(coordinator)
        _dispatch_update(fan)

        coordinator.effective_levels.return_value = (100, 100)
        coordinator.data = {
            "unit_1": RoomState(
                operation_mode="co2_control",
                intensive_active=True,
                supply_air_flow=100,
                extract_air_flow=100,
            )
        }
        _dispatch_update(fan)

        coordinator.effective_levels.return_value = (0, 0)
        _dispatch_update(fan)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 35)

    async def test_optimistic_intensive_keeps_pre_intensive_speed(self) -> None:
        coordinator = _coordinator((40, 40), level_source=LEVEL_SOURCE_MEASURED)
        fan = _fan(coordinator)
        _dispatch_update(fan)

        coordinator.optimistic_intensive.return_value = True
        coordinator.effective_levels.return_value = (95, 95)
        _dispatch_update(fan)

        coordinator.optimistic_intensive.return_value = None
        coordinator.effective_levels.return_value = (0, 0)
        _dispatch_update(fan)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 40)

    async def test_optimistic_preset_intensive_keeps_pre_intensive_speed(self) -> None:
        coordinator = _coordinator((35, 35), level_source=LEVEL_SOURCE_TARGET)
        fan = _fan(coordinator)
        _dispatch_update(fan)

        coordinator.optimistic_preset_mode.return_value = "intensive"
        coordinator.effective_levels.return_value = (80, 80)
        _dispatch_update(fan)

        coordinator.optimistic_preset_mode.return_value = None
        coordinator.effective_levels.return_value = (0, 0)
        _dispatch_update(fan)
        await fan.async_turn_on()
        _assert_written(coordinator, DIRECTION_SUPPLY, 35)

    async def test_live_update_during_restore_is_not_overwritten_by_stale_extra_data(
        self,
    ) -> None:
        coordinator = _coordinator((0, 0))
        fan = _fan(coordinator)

        async def _restore_while_live_arrives() -> RestoredExtraData:
            coordinator.effective_levels.return_value = (80, 80)
            _dispatch_update(fan)
            return RestoredExtraData({"last_on_percentage": 35})

        await _add_to_hass(fan, extra_mock=AsyncMock(side_effect=_restore_while_live_arrives))

        assert fan.extra_restore_state_data is not None
        assert fan.extra_restore_state_data.as_dict() == {"last_on_percentage": 80}


class TestAttributes:
    def test_level_source_and_opposite_airflow_are_exposed(self) -> None:
        coordinator = _coordinator((40, 30), level_source=LEVEL_SOURCE_TARGET)

        assert _fan(coordinator, DIRECTION_SUPPLY).extra_state_attributes == {
            "opposite_airflow": 30,
            "opposite_airflow_known": True,
            "level_source": LEVEL_SOURCE_TARGET,
        }
        assert _fan(coordinator, DIRECTION_EXTRACT).extra_state_attributes == {
            "opposite_airflow": 40,
            "opposite_airflow_known": True,
            "level_source": LEVEL_SOURCE_TARGET,
        }

    def test_unknown_opposite_announces_the_balanced_fallback(self) -> None:
        assert _fan(_coordinator((40, None))).extra_state_attributes == {
            "opposite_airflow": None,
            "opposite_airflow_known": False,
            "level_source": None,
            "next_write_fallback": LEVEL_WRITE_FALLBACK_BALANCED,
        }

    def test_uncertain_flow_omits_balanced_next_write_fallback(self) -> None:
        coordinator = _coordinator((None, None))
        coordinator.flow_write_uncertain.return_value = True

        assert _fan(coordinator).extra_state_attributes == {
            "opposite_airflow": None,
            "opposite_airflow_known": False,
            "level_source": None,
        }

    def test_stale_flow_control_reports_unknown_operating_mode(self) -> None:
        coordinator = _coordinator((40, 40), state=RoomState(operation_mode="co2_control"))
        coordinator.read_group_fresh.return_value = False

        assert _fan(coordinator).extra_state_attributes == {
            "opposite_airflow": 40,
            "opposite_airflow_known": True,
            "level_source": None,
            "operating_mode_known": False,
            "fan_write_may_override_mode": True,
        }
        coordinator.read_group_fresh.assert_called_once_with("unit_1", "flow_control")

    def test_pending_write_with_known_levels_clears_unknown_mode_warning(self) -> None:
        coordinator = _coordinator(
            (60, 60),
            state=RoomState(operation_mode=None),
            level_source=LEVEL_SOURCE_PENDING,
        )
        coordinator.read_group_fresh.return_value = False

        assert _fan(coordinator).extra_state_attributes == {
            "opposite_airflow": 60,
            "opposite_airflow_known": True,
            "level_source": LEVEL_SOURCE_PENDING,
        }

    @pytest.mark.parametrize(
        "levels",
        [
            pytest.param((60, None), id="missing-opposite"),
            pytest.param((None, 60), id="missing-own"),
        ],
    )
    def test_pending_write_with_incomplete_levels_keeps_unknown_mode_warning(
        self, levels: tuple[int | None, int | None]
    ) -> None:
        coordinator = _coordinator(
            levels,
            state=RoomState(operation_mode=None),
            level_source=LEVEL_SOURCE_PENDING,
        )
        coordinator.read_group_fresh.return_value = False

        attributes = _fan(coordinator).extra_state_attributes

        assert attributes["operating_mode_known"] is False
        assert attributes["fan_write_may_override_mode"] is True

    def test_last_write_fallback_comes_from_the_coordinator(self) -> None:
        coordinator = _coordinator((60, None), state=RoomState(target_level=60))
        coordinator.level_write_fallback.return_value = LEVEL_WRITE_FALLBACK_UNKNOWN_MODE

        assert _fan(coordinator).extra_state_attributes == {
            "opposite_airflow": None,
            "opposite_airflow_known": False,
            "level_source": None,
            "last_write_fallback": LEVEL_WRITE_FALLBACK_UNKNOWN_MODE,
            "operating_mode_known": False,
            "fan_write_may_override_mode": True,
        }

    def test_linked_airflow_omits_balanced_fallback_but_keeps_unknown_mode_warning(self) -> None:
        coordinator = _coordinator((40, None))
        coordinator.airflow_linked.return_value = True
        coordinator.read_group_fresh.return_value = False

        assert _fan(coordinator).extra_state_attributes == {
            "opposite_airflow": None,
            "opposite_airflow_known": False,
            "level_source": None,
            "operating_mode_known": False,
            "fan_write_may_override_mode": True,
        }
