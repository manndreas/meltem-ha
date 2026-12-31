"""Unit tests for airflow level resolution, tolerances, and directional write planning."""

from __future__ import annotations

import pytest
from homeassistant.exceptions import HomeAssistantError

from custom_components.meltem_ventilation.const import (
    DIRECTION_EXTRACT,
    DIRECTION_SUPPLY,
    LEVEL_SOURCE_MEASURED,
    LEVEL_SOURCE_PENDING,
    LEVEL_SOURCE_TARGET,
    LEVEL_WRITE_FALLBACK_BALANCED,
    LEVEL_WRITE_FALLBACK_UNKNOWN_MODE,
    OPERATION_MODE_CO2_CONTROL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_OFF,
    OPERATION_MODE_UNBALANCED,
    Direction,
)
from custom_components.meltem_ventilation.levels import (
    LevelPair,
    first_known,
    levels_balanced,
    levels_reached,
    mode_write_levels,
    pending_operation_mode,
    plan_direction_write,
    reported_levels,
    target_levels,
)
from custom_components.meltem_ventilation.models import RoomConfig, RoomState

from .common import with_fresh_read_groups

_ROOM = RoomConfig(key="unit_1", name="Unit 1", profile="ii_plain", slave=2)


class TestLevelTolerances:
    @pytest.mark.parametrize(
        ("confirmed", "expected", "reached"),
        [
            ((0, 0), (0, 0), True),
            ((0, 0), (1, 1), False),
            ((0, 0), (2, 2), False),
            ((1, 1), (0, 0), False),
            ((2, 2), (0, 0), False),
            ((0, 40), (2, 40), False),
            ((2, 40), (0, 40), False),
            ((0, 40), (0, 42), True),
            ((1, 3), (3, 1), True),
            ((78, 22), (80, 20), True),
            ((77, 20), (80, 20), False),
            ((80, None), (80, 20), False),
            ((None, 20), (80, 20), False),
        ],
    )
    def test_levels_reached_respects_tolerance_and_off_on_boundary(
        self, confirmed: LevelPair, expected: tuple[int, int], reached: bool
    ) -> None:
        assert levels_reached(confirmed, expected) is reached

    @pytest.mark.parametrize(
        ("level", "other", "balanced"),
        [
            (0, 0, True),
            (0, 1, False),
            (1, 0, False),
            (1, 2, True),
            (40, 41, True),
            (40, 42, False),
        ],
    )
    def test_levels_balanced_respects_tolerance_and_off_on_boundary(
        self, level: int, other: int, balanced: bool
    ) -> None:
        assert levels_balanced(level, other) is balanced

    @pytest.mark.parametrize(
        ("supply", "extract", "expected_mode"),
        [
            (0, 0, OPERATION_MODE_OFF),
            (40, 40, OPERATION_MODE_MANUAL),
            (40, 41, OPERATION_MODE_UNBALANCED),
            (0, 40, OPERATION_MODE_UNBALANCED),
            (40, 0, OPERATION_MODE_UNBALANCED),
        ],
    )
    def test_pending_operation_mode(self, supply: int, extract: int, expected_mode: str) -> None:
        assert pending_operation_mode(supply, extract) == expected_mode

    def test_first_known_preserves_zero(self) -> None:
        assert first_known(None, 0, 50) == 0
        assert first_known(None, None) is None


class TestTargetAndReportedLevels:
    def test_target_levels_for_quick_mode_ignores_stale_balanced_readback(self) -> None:
        state = RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode="low",
            balanced_target_readback=60,
            target_level=20,
            supply_air_flow=20,
            extract_air_flow=20,
        )

        assert target_levels(state, airflow_is_fresh=False) == (None, None)
        assert target_levels(state, airflow_is_fresh=True) == (20, 20)

    def test_target_levels_for_unknown_mode_does_not_duplicate_single_flow(self) -> None:
        state = RoomState(
            operation_mode=None,
            target_level=50,
            supply_air_flow=22,
            extract_air_flow=None,
        )

        assert target_levels(state, airflow_is_fresh=False) == (None, None)
        assert target_levels(state, airflow_is_fresh=True) == (22, None)

    def test_target_levels_for_manual_duplicates_single_fresh_flow(self) -> None:
        state = RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            supply_air_flow=35,
            extract_air_flow=None,
        )

        assert target_levels(state, airflow_is_fresh=False) == (None, None)
        assert target_levels(state, airflow_is_fresh=True) == (35, 35)

    def test_reported_levels_handles_partial_unbalanced_targets(self) -> None:
        state = with_fresh_read_groups(
            RoomState(
                operation_mode=OPERATION_MODE_UNBALANCED,
                target_level=60,
                extract_target_level=None,
                extract_air_flow=None,
            ),
            "flow_control",
            "flow",
        )
        assert reported_levels(state) == ((60, None), LEVEL_SOURCE_TARGET)

        with_extract_flow = with_fresh_read_groups(
            RoomState(
                operation_mode=OPERATION_MODE_UNBALANCED,
                target_level=60,
                extract_target_level=None,
                extract_air_flow=25,
            ),
            "flow_control",
            "flow",
        )
        assert reported_levels(with_extract_flow) == ((60, 25), LEVEL_SOURCE_MEASURED)

    def test_reported_levels_returns_none_when_fresh_flow_has_no_values(self) -> None:
        state = with_fresh_read_groups(RoomState(), "flow")

        assert reported_levels(state) == (None, None)

    @pytest.mark.parametrize(
        "base_state",
        [
            pytest.param(
                RoomState(
                    operation_mode=OPERATION_MODE_MANUAL,
                    balanced_target_readback=30,
                    target_level=30,
                    intensive_active=True,
                    supply_air_flow=80,
                    extract_air_flow=80,
                ),
                id="manual",
            ),
            pytest.param(
                RoomState(
                    operation_mode=OPERATION_MODE_UNBALANCED,
                    target_level=60,
                    extract_target_level=20,
                    intensive_active=True,
                    supply_air_flow=80,
                    extract_air_flow=80,
                ),
                id="unbalanced",
            ),
            pytest.param(
                RoomState(
                    operation_mode=OPERATION_MODE_OFF,
                    target_level=0,
                    intensive_active=True,
                    supply_air_flow=80,
                    extract_air_flow=80,
                ),
                id="off",
            ),
        ],
    )
    def test_intensive_active_uses_measured_flow_instead_of_base_targets(
        self, base_state: RoomState
    ) -> None:
        assert target_levels(base_state, airflow_is_fresh=False) == (None, None)
        assert target_levels(base_state, airflow_is_fresh=True) == (80, 80)

        fresh_both = with_fresh_read_groups(base_state, "flow_control", "flow")
        assert reported_levels(fresh_both) == ((80, 80), LEVEL_SOURCE_MEASURED)

        stale_flow = with_fresh_read_groups(base_state, "flow_control")
        assert reported_levels(stale_flow) == (None, None)


class TestModeWriteLevels:
    def test_prefers_exact_balanced_readback_over_coarse_target_when_effective_missing(
        self,
    ) -> None:
        state = RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            balanced_target_readback=65,
            target_level=60,
        )

        assert mode_write_levels(state, (None, None)) == (65, 65)

    def test_ignores_stale_balanced_readback_during_active_quick_mode(self) -> None:
        state = RoomState(
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode="low",
            balanced_target_readback=65,
            target_level=20,
        )

        assert mode_write_levels(state, (None, None)) == (20, 20)

    def test_effective_pair_takes_precedence(self) -> None:
        state = RoomState(
            operation_mode=OPERATION_MODE_UNBALANCED,
            target_level=40,
            extract_target_level=30,
        )

        assert mode_write_levels(state, (55, 25)) == (55, 25)


class TestPlanDirectionWrite:
    @pytest.mark.parametrize(
        ("direction", "expected_pair"),
        [
            (DIRECTION_SUPPLY, (70, 59)),
            (DIRECTION_EXTRACT, (59, 70)),
        ],
    )
    def test_measured_jitter_averages_opposite_direction(
        self, direction: Direction, expected_pair: tuple[int, int]
    ) -> None:
        state = with_fresh_read_groups(
            RoomState(operation_mode=OPERATION_MODE_MANUAL), "flow_control"
        )

        planned, fallback = plan_direction_write(
            _ROOM, state, (60, 58), LEVEL_SOURCE_MEASURED, direction, 70
        )

        assert planned == expected_pair
        assert fallback is None

    def test_pending_levels_determine_mode_without_fresh_flow_control(self) -> None:
        state = RoomState(operation_mode=OPERATION_MODE_CO2_CONTROL)

        planned, fallback = plan_direction_write(
            _ROOM, state, (0, 0), LEVEL_SOURCE_PENDING, DIRECTION_SUPPLY, 50
        )

        assert planned == 50
        assert fallback is None

    def test_unknown_opposite_uses_unit_name_and_balanced_fallback(self) -> None:
        state = with_fresh_read_groups(
            RoomState(operation_mode=OPERATION_MODE_MANUAL), "flow_control"
        )

        planned, fallback = plan_direction_write(
            _ROOM, state, (40, None), LEVEL_SOURCE_TARGET, DIRECTION_SUPPLY, 60
        )
        assert planned == 60
        assert fallback == LEVEL_WRITE_FALLBACK_BALANCED

        with pytest.raises(HomeAssistantError) as err:
            plan_direction_write(
                _ROOM,
                state,
                (40, None),
                LEVEL_SOURCE_TARGET,
                DIRECTION_SUPPLY,
                0,
                unit_name="Living Room",
            )
        assert err.value.translation_key == "opposite_airflow_unknown"
        assert err.value.translation_placeholders == {"unit": "Living Room"}

    def test_linked_write_reports_unknown_mode_fallback_when_mode_stale(self) -> None:
        planned, fallback = plan_direction_write(
            _ROOM,
            RoomState(operation_mode=OPERATION_MODE_CO2_CONTROL),
            (None, None),
            None,
            DIRECTION_EXTRACT,
            45,
            linked=True,
        )

        assert planned == 45
        assert fallback == LEVEL_WRITE_FALLBACK_UNKNOWN_MODE
