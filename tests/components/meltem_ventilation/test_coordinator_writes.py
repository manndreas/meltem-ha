"""Tests for coordinator effective levels, directional writes, and write cancellation."""

from __future__ import annotations

import asyncio
import logging
from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace
from unittest.mock import AsyncMock, patch

import pytest
from freezegun.api import FrozenDateTimeFactory
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers import device_registry as dr
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import (
    async_fire_time_changed,
)

from custom_components.meltem_ventilation.const import (
    DIRECTION_EXTRACT,
    DIRECTION_SUPPLY,
    DOMAIN,
    TARGET_OPTIMISTIC_SECONDS,
    TRANSPORT_READ_RECOVERY_SECONDS,
)
from custom_components.meltem_ventilation.fan import MeltemDirectionalFanEntity
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RefreshPlan,
    RoomConfig,
    RoomState,
)

from ._coordinator_test_helpers import (
    HUMIDITY_START_WRITE as _HUMIDITY_START_WRITE,
)
from ._coordinator_test_helpers import (
    ROOM_1 as _UNIT_1,
)
from ._coordinator_test_helpers import (
    ROOM_2 as _UNIT_2,
)
from ._coordinator_test_helpers import (
    SLEEP_PATCH as _SLEEP,
)
from ._coordinator_test_helpers import (
    UNIT_F as _UNIT_F,
)
from ._coordinator_test_helpers import (
    failing as _failing,
)
from ._coordinator_test_helpers import (
    read_ok,
)
from ._coordinator_test_helpers import (
    start_backoff as _start_backoff,
)
from ._coordinator_test_helpers import (
    write_status as _write_status,
)
from ._coordinator_write_helpers import (
    _WRITE_CONTROLLER_LOGGER,
    _build_coordinator,
    _cancelled,
    _confirmation,
    _fresh,
)
from .common import (
    clear_optimistic_levels,
    confirm_pending_writes,
    has_optimistic_levels,
    set_optimistic_intensive,
    set_optimistic_levels,
    set_optimistic_preset,
)
from .common import (
    with_fresh_read_groups as _with_fresh_read_groups,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")


class TestEffectiveLevels:
    def test_balanced_mode_reports_one_value_for_both_directions(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="manual", target_level=45),
                "flow_control",
            )
        }

        assert coordinator.effective_levels("unit_1") == (45, 45)

    def test_unbalanced_mode_reports_both_targets(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="unbalanced",
                    target_level=60,
                    extract_target_level=20,
                ),
                "flow_control",
            )
        }

        assert coordinator.effective_levels("unit_1") == (60, 20)

    def test_off_reports_zero(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="off", target_level=40), "flow_control"
            )
        }

        assert coordinator.effective_levels("unit_1") == (0, 0)

    def test_falls_back_to_measured_airflow(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="unbalanced",
                    supply_air_flow=55,
                    extract_air_flow=25,
                ),
                "flow_control",
                "flow",
            )
        }

        assert coordinator.effective_levels("unit_1") == (55, 25)

    @pytest.mark.parametrize("sensor_mode", ["humidity_control", "co2_control", "automatic"])
    def test_sensor_modes_report_measured_airflow(
        self,
        hass: HomeAssistant,
        sensor_mode: str,
    ) -> None:
        """41121 holds the mode selector there, so it must not become a level."""
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode=sensor_mode,
                    target_level=56,
                    supply_air_flow=22,
                    extract_air_flow=21,
                ),
                "flow_control",
                "flow",
            )
        }

        assert coordinator.effective_levels("unit_1") == (22, 21)

    def test_unknown_mode_uses_independent_fresh_airflow_values(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    target_level=56,
                    supply_air_flow=22,
                    extract_air_flow=21,
                ),
                "flow_control",
                "flow",
            )
        }

        assert coordinator.effective_levels("unit_1") == (22, 21)

    def test_unknown_mode_does_not_duplicate_one_fresh_airflow_value(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(target_level=56, supply_air_flow=22), "flow"
            )
        }

        assert coordinator.effective_levels("unit_1") == (22, None)

    def test_unknown_mode_does_not_use_stale_airflow_values(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        failed_at = dt_util.utcnow()
        stale_at = failed_at - timedelta(seconds=40)
        state = RoomState(
            supply_air_flow=22,
            extract_air_flow=21,
        ).with_read_health(
            "flow",
            ReadHealth(
                last_attempt=failed_at,
                last_successful_read=stale_at,
                consecutive_failures=1,
                last_error="flow read failed",
            ),
        )
        coordinator.data = {"unit_1": state}

        assert coordinator.effective_levels("unit_1") == (None, None)

    def test_pending_write_wins_over_stale_state(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual", target_level=40)}

        set_optimistic_levels(coordinator, "unit_1", (80, 20))

        assert coordinator.effective_levels("unit_1") == (80, 20)

    async def test_small_step_and_aba_writes_are_not_settled_by_pre_write_cache(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 62)

        assert coordinator.effective_levels("unit_1") == (62, 60)
        assert coordinator.level_source("unit_1") == "pending"

        await coordinator.async_set_airflow("unit_1", 40, 40)
        await coordinator.async_set_airflow("unit_1", 60, 60)
        confirm_pending_writes(coordinator, coordinator.safe_data)

        assert coordinator.effective_levels("unit_1") == (60, 60)
        assert coordinator.level_source("unit_1") == "pending"

    def test_diverging_airflows_in_manual_mode_preserve_both_directions(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="medium",
                    target_level=None,
                    supply_air_flow=0,
                    extract_air_flow=40,
                ),
                "flow",
                "flow_control",
            )
        }

        assert coordinator.effective_levels("unit_1") == (0, 40)
        assert coordinator.level_source("unit_1") == "measured"

    def test_quick_mode_reports_measured_level_source_and_requires_fresh_flow(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="medium",
                    target_level=30,
                    supply_air_flow=30,
                    extract_air_flow=30,
                ),
                "flow",
                "flow_control",
            )
        }

        assert coordinator.effective_levels("unit_1") == (30, 30)
        assert coordinator.level_source("unit_1") == "measured"

        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="medium",
                    target_level=30,
                    supply_air_flow=30,
                    extract_air_flow=30,
                ),
                "flow_control",
            )
        }

        assert coordinator.effective_levels("unit_1") == (None, None)
        assert coordinator.level_source("unit_1") is None

    def test_overlay_is_dropped_once_the_gateway_confirms(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        set_optimistic_levels(coordinator, "unit_1", (80, 20))
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="unbalanced",
                    target_level=80,
                    extract_target_level=20,
                ),
                "flow_control",
            )
        }

        assert coordinator.effective_levels("unit_1") == (80, 20)
        confirm_pending_writes(coordinator, coordinator.data)
        assert not has_optimistic_levels(coordinator, "unit_1")
        assert coordinator.level_source("unit_1") == "target"

    def test_overlay_tolerates_rounding_between_percent_and_raw(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        set_optimistic_levels(coordinator, "unit_1", (80, 20))
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="unbalanced",
                    target_level=79,
                    extract_target_level=21,
                ),
                "flow_control",
            )
        }

        confirm_pending_writes(coordinator, coordinator.data)
        assert not has_optimistic_levels(coordinator, "unit_1")
        assert coordinator.level_source("unit_1") == "target"

    def test_reading_the_levels_leaves_the_overlay_in_place(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        set_optimistic_levels(coordinator, "unit_1", (80, 20))
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="unbalanced", target_level=80, extract_target_level=20),
                "flow_control",
            )
        }

        coordinator.effective_levels("unit_1")

        assert has_optimistic_levels(coordinator, "unit_1")

    async def test_direction_write_prefers_confirmed_readback_over_settled_overlay(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        set_optimistic_levels(coordinator, "unit_1", (80, 20))
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="unbalanced", target_level=79, extract_target_level=21),
                "flow_control",
            )
        }

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 50)

        assert client.write_unbalanced_calls == [("unit_1", 50, 21)]

    async def test_an_expired_overlay_updates_the_entities(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        updates: list[None] = []
        coordinator.async_add_listener(lambda: updates.append(None))
        set_optimistic_levels(coordinator, "unit_1", (80, 20))
        updates.clear()

        async_fire_time_changed(
            hass, dt_util.utcnow() + timedelta(seconds=TARGET_OPTIMISTIC_SECONDS + 1)
        )
        await hass.async_block_till_done()

        assert coordinator.level_source("unit_1") is None
        assert updates

    async def test_shutdown_drops_pending_values_and_their_timers(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        updates: list[None] = []
        coordinator.async_add_listener(lambda: updates.append(None))
        set_optimistic_levels(coordinator, "unit_1", (80, 20))
        set_optimistic_preset(coordinator, "unit_1", "high")
        set_optimistic_intensive(coordinator, "unit_1", True)
        updates.clear()

        await coordinator.async_shutdown()

        assert not has_optimistic_levels(coordinator, "unit_1")
        assert coordinator.optimistic_preset_mode("unit_1") is None
        assert coordinator.optimistic_intensive("unit_1") is None

        async_fire_time_changed(
            hass, dt_util.utcnow() + timedelta(seconds=TARGET_OPTIMISTIC_SECONDS + 1)
        )
        await hass.async_block_till_done()
        assert updates == []

    def test_overlay_expires(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="manual", target_level=40), "flow_control"
            )
        }
        set_optimistic_levels(coordinator, "unit_1", (80, 20), expired=True)

        assert coordinator.effective_levels("unit_1") == (40, 40)

    async def test_writes_show_pending_levels_and_reconcile_write_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="manual", target_level=40), "flow_control"
            )
        }

        await coordinator.async_set_airflow("unit_1", 70, 30)
        assert coordinator.effective_levels("unit_1") == (70, 30)
        assert coordinator.level_source("unit_1") == "pending"
        assert _confirmation(coordinator, "airflow_levels").status == "pending"

        client.next_read_state = RoomState(operation_mode="manual", target_level=40)
        with (
            patch.object(client, "write_unbalanced_levels", new=_failing()),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_airflow("unit_1", 10, 90)

        assert err.value.translation_key == "write_failed"
        assert err.value.translation_placeholders == {"unit": _UNIT_1.name}
        assert coordinator.effective_levels("unit_1") == (40, 40)
        assert client.read_calls[-1][1] == RefreshPlan.only(refresh_airflow=True)
        assert _confirmation(coordinator, "airflow_levels").status == "failed"

    async def test_failed_write_and_refresh_during_outage_keep_last_update_failed(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual", target_level=40)}
        coordinator.last_update_success = False

        with (
            patch.object(client, "write_unbalanced_levels", new=_failing("write offline")),
            patch.object(client, "read_room", new=_failing("read offline")),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_airflow("unit_1", 10, 90)

        assert err.value.translation_key == "write_failed"
        assert coordinator.last_update_success is False
        assert coordinator.safe_data["unit_1"].read_health_for("flow").last_error == "read offline"

    async def test_programming_errors_in_a_write_are_not_reported_as_write_failures(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="manual", target_level=40), "flow_control"
            )
        }
        error = TypeError("bad argument")
        reads_before = len(client.read_calls)

        with (
            patch.object(client, "write_unbalanced_levels", new=AsyncMock(side_effect=error)),
            pytest.raises(TypeError) as err,
        ):
            await coordinator.async_set_airflow("unit_1", 10, 90)

        assert err.value is error
        assert len(client.read_calls) == reads_before
        assert coordinator.write_confirmations.get("unit_1", "airflow_levels") is None

    async def test_mode_change_discards_a_pending_overlay(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual", target_level=40)}
        set_optimistic_levels(coordinator, "unit_1", (80, 20))

        await coordinator.async_set_operation_mode("unit_1", "co2_control")

        assert not has_optimistic_levels(coordinator, "unit_1")
        assert coordinator.level_source("unit_1") != "pending"

    async def test_async_set_level_writes_without_forced_refresh(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}

        await coordinator.async_set_airflow("unit_1", 55, 55)

        assert client.write_level_calls == [("unit_1", 55)]
        assert coordinator.data["unit_1"].target_level == 30
        assert client.read_calls == []

    async def test_async_set_unbalanced_levels_writes_without_forced_refresh(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30, extract_target_level=35)}

        await coordinator.async_set_airflow("unit_1", 40, 35)

        assert client.write_unbalanced_calls == [("unit_1", 40, 35)]
        assert client.read_calls == []

    async def test_failed_write_preserves_prior_unrelated_overlay(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        await coordinator.async_set_airflow("unit_1", 70, 70)

        with (
            patch.object(
                client,
                "write_operating_mode",
                new=AsyncMock(side_effect=MeltemConnectionError("offline")),
            ),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_operation_mode("unit_1", "co2_control")

        assert err.value.translation_key == "write_failed"
        assert coordinator.effective_levels("unit_1") == (70, 70)
        assert coordinator.level_source("unit_1") == "pending"

    async def test_accepted_write_clears_active_gateway_backoff(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        _start_backoff(coordinator)
        assert coordinator.backoff_seconds is not None

        await coordinator.async_set_airflow("unit_1", 50, 50)

        assert coordinator.backoff_seconds is None

    async def test_single_room_write_and_overlay_notify_only_affected_room(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1, _UNIT_2])
        fresh_manual = _with_fresh_read_groups(
            RoomState(operation_mode="manual", target_level=40), "flow", "flow_control"
        )
        coordinator.data = {"unit_1": fresh_manual, "unit_2": fresh_manual}
        seen: list[tuple[bool, bool]] = []
        coordinator.async_add_listener(
            lambda: seen.append(
                (coordinator.room_updated("unit_1"), coordinator.room_updated("unit_2"))
            )
        )

        await coordinator.async_set_airflow("unit_1", 60, 60)
        async_fire_time_changed(
            hass, dt_util.utcnow() + timedelta(seconds=TARGET_OPTIMISTIC_SECONDS + 1)
        )
        await hass.async_block_till_done()

        assert seen == [(True, False), (True, False)]

    def test_idle_update_with_empty_updated_rooms_skips_frontend_wildcard_broadcast(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator._updated_rooms = frozenset()
        with patch(
            "custom_components.meltem_ventilation.coordinator.async_notify_frontend_update"
        ) as notify:
            coordinator.async_update_listeners()
        notify.assert_not_called()

    async def test_manual_mode_without_any_known_airflow_is_refused(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Guessing 0 m3/h would stop the unit instead of changing its mode."""
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="co2_control")}

        with pytest.raises(HomeAssistantError) as err:
            await coordinator.async_set_operation_mode("unit_1", "manual")

        assert err.value.translation_key == "airflow_unknown"
        assert client.write_operating_mode_calls == []

    @pytest.mark.parametrize("mode", ["off", "manual", "unbalanced"])
    async def test_inactive_keeps_a_fresh_direct_mode(
        self,
        hass: HomeAssistant,
        mode: str,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode=mode, target_level=40, extract_target_level=20)
        )

        await coordinator.async_set_operation_mode("unit_1", "inactive")

        assert client.write_operating_mode_calls == []

    async def test_inactive_does_not_skip_a_stale_direct_mode(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="manual", supply_air_flow=60, extract_air_flow=60),
                "flow",
            )
        }

        await coordinator.async_set_operation_mode("unit_1", "inactive")

        assert client.write_operating_mode_calls == [("unit_1", "manual")]


class TestDirectionalWrites:
    """One fan direction changes without disturbing the other one."""

    async def test_supply_write_keeps_the_extract_target(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="unbalanced", target_level=40, extract_target_level=30)
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_unbalanced_calls == [("unit_1", 60, 30)]

    async def test_extract_write_keeps_the_supply_target(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="unbalanced", target_level=40, extract_target_level=30)
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 60)

        assert client.write_unbalanced_calls == [("unit_1", 40, 60)]

    async def test_turning_off_one_direction_keeps_the_unit_running(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 0)

        assert client.write_unbalanced_calls == [("unit_1", 0, 40)]
        assert client.write_level_calls == []

    async def test_turning_off_the_last_direction_switches_the_unit_off(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="unbalanced", target_level=40, extract_target_level=0)
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 0)

        assert client.write_level_calls == [("unit_1", 0)]
        assert client.write_unbalanced_calls == []

    @pytest.mark.parametrize("extract_level", [40, 41])
    async def test_matching_levels_are_written_as_balanced(
        self,
        hass: HomeAssistant,
        extract_level: int,
    ) -> None:
        """One m3/h apart is a rounding artifact, not an intended imbalance."""
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="unbalanced", target_level=40, extract_target_level=60)
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, extract_level)

        assert client.write_level_calls == [("unit_1", extract_level)]
        assert client.write_unbalanced_calls == []

    async def test_starting_from_off_runs_both_directions(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="off"))

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 50)

        assert client.write_level_calls == [("unit_1", 50)]

    async def test_leaving_sensor_control_writes_a_balanced_level(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="co2_control", supply_air_flow=48, extract_air_flow=51)
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_level_calls == [("unit_1", 60)]

    async def test_turning_one_direction_off_under_sensor_control_keeps_the_unit_running(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="co2_control", supply_air_flow=48, extract_air_flow=51)
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 0)

        assert client.write_unbalanced_calls == [("unit_1", 0, 51)]

    async def test_close_measured_airflows_count_as_balanced(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Without a target readback, measurement jitter must not force unbalanced."""
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="manual", supply_air_flow=60, extract_air_flow=58),
                "flow",
            )
        }
        assert coordinator.level_source("unit_1") == "measured"

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_level_calls == [("unit_1", 60)]
        assert client.write_unbalanced_calls == []

    async def test_unknown_opposite_uses_a_balanced_fallback(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_level_calls == [("unit_1", 60)]
        assert coordinator.level_write_fallback("unit_1") == "both_directions_balanced_manual"

    async def test_unknown_opposite_refuses_to_switch_off_one_direction(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}

        with pytest.raises(HomeAssistantError) as err:
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 0)

        assert err.value.translation_key == "opposite_airflow_unknown"
        assert client.write_level_calls == []
        assert client.write_unbalanced_calls == []

    async def test_linked_airflow_writes_balanced_and_switches_off_both_directions(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="manual", target_level=30, extract_target_level=30)
        )
        assert coordinator.airflow_linked("unit_1") is False

        coordinator.set_airflow_linked("unit_1", True)
        # Idempotent toggle does not error.
        coordinator.set_airflow_linked("unit_1", True)
        assert coordinator.airflow_linked("unit_1") is True

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)
        assert client.write_level_calls == [("unit_1", 60)]
        assert client.write_unbalanced_calls == []

        # Turning off one fan switches off both directions cleanly even if opposite is unknown.
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 0)
        assert client.write_level_calls == [("unit_1", 60), ("unit_1", 0)]
        assert coordinator.level_write_fallback("unit_1") is None

        coordinator.set_airflow_linked("unit_1", False)
        assert coordinator.airflow_linked("unit_1") is False

    async def test_errors_use_user_renamed_device_name(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        device = dr.async_get(hass).async_get_or_create(
            config_entry_id=coordinator.entry_id,
            identifiers={(DOMAIN, _UNIT_1.key)},
            name=_UNIT_1.name,
        )
        dr.async_get(hass).async_update_device(device.id, name_by_user="Bathroom")
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}

        with pytest.raises(HomeAssistantError) as err:
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 0)

        assert err.value.translation_key == "opposite_airflow_unknown"
        assert err.value.translation_placeholders == {"unit": "Bathroom"}

    async def test_unknown_mode_is_reported_after_an_explicit_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(supply_air_flow=40, extract_air_flow=30))

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_unbalanced_calls == [("unit_1", 60, 30)]
        assert coordinator.level_write_fallback("unit_1") == "unknown_mode_overridden"

    async def test_fallback_is_cleared_by_the_next_successful_readback(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}
        observed: list[tuple[tuple[int | None, int | None], str | None]] = []
        coordinator.async_add_listener(
            lambda: observed.append(
                (coordinator.effective_levels("unit_1"), coordinator.level_write_fallback("unit_1"))
            )
        )

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)
        assert observed == [((60, 60), "both_directions_balanced_manual")]
        assert coordinator.level_write_fallback("unit_1") is not None

        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))
        # Direct queries hide the fallback immediately once a fresh mode readback arrives.
        assert coordinator.level_write_fallback("unit_1") is None
        assert coordinator.room_runtime("unit_1").level_fallback is not None

        confirm_pending_writes(coordinator, coordinator.data)

        assert coordinator.level_write_fallback("unit_1") is None
        assert coordinator.room_runtime("unit_1").level_fallback is None

    async def test_fallback_is_cleared_by_a_subsequent_non_fallback_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)
        assert coordinator.level_write_fallback("unit_1") == "both_directions_balanced_manual"

        await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 40)

        assert coordinator.level_write_fallback("unit_1") is None

    async def test_failed_write_records_no_fallback(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(operation_mode="manual")}

        with (
            caplog.at_level(logging.WARNING, logger=_WRITE_CONTROLLER_LOGGER),
            patch.object(client, "write_level", new=_failing("x")),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert err.value.translation_key == "write_failed"
        assert len(caplog.records) == 1
        assert caplog.records[0].levelno == logging.WARNING
        assert caplog.records[0].message == f"Failed to send the command to {_UNIT_1.key}: x"
        assert coordinator.level_write_fallback("unit_1") is None
        assert coordinator.room_runtime("unit_1").level_fallback is None

    async def test_fan_shows_the_pending_level_right_after_a_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))
        supply = MeltemDirectionalFanEntity(coordinator, _UNIT_1, DIRECTION_SUPPLY)

        await supply.async_set_percentage(80)

        assert supply.percentage == 80
        assert supply.extra_state_attributes["level_source"] == "pending"

    async def test_successive_fan_commands_build_on_each_other(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))
        supply = MeltemDirectionalFanEntity(coordinator, _UNIT_1, DIRECTION_SUPPLY)
        extract = MeltemDirectionalFanEntity(coordinator, _UNIT_1, DIRECTION_EXTRACT)

        await supply.async_set_percentage(40)
        await extract.async_set_percentage(40)

        assert client.write_unbalanced_calls == [("unit_1", 40, 60)]
        assert client.write_level_calls == [("unit_1", 40)]

    async def test_replacement_validation_serializes_writes_and_releases_lock_on_cancel(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))
        validation_started = asyncio.Event()
        write_started = asyncio.Event()

        async def validate() -> None:
            validation_started.set()
            await asyncio.Event().wait()

        async def write() -> None:
            write_started.set()
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 40)

        validation = asyncio.create_task(coordinator.async_validate_replacement(validate))
        pending_write: asyncio.Task[None] | None = None
        try:
            await asyncio.wait_for(validation_started.wait(), 5)
            assert client.disconnect_calls == 1
            pending_write = asyncio.create_task(write())
            await asyncio.wait_for(write_started.wait(), 5)
            assert not pending_write.done()
            assert not client.write_unbalanced_calls
            validation.cancel()
            with pytest.raises(asyncio.CancelledError):
                await validation
            await asyncio.wait_for(pending_write, 5)
        finally:
            validation.cancel()
            if pending_write is not None:
                pending_write.cancel()
            await asyncio.gather(
                validation,
                *([pending_write] if pending_write is not None else []),
                return_exceptions=True,
            )

        assert client.write_unbalanced_calls == [("unit_1", 40, 60)]
        assert not coordinator._gateway_lock.locked()

    async def test_concurrent_fan_commands_from_a_scene_end_balanced(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))
        supply = MeltemDirectionalFanEntity(coordinator, _UNIT_1, DIRECTION_SUPPLY)
        extract = MeltemDirectionalFanEntity(coordinator, _UNIT_1, DIRECTION_EXTRACT)
        started = asyncio.Event()
        second_started = asyncio.Event()
        release = asyncio.Event()
        original_write = client.write_unbalanced_levels

        async def blocked_write(room: RoomConfig, supply_level: int, extract_level: int) -> None:
            started.set()
            await release.wait()
            await original_write(room, supply_level, extract_level)

        async def change_extract() -> None:
            second_started.set()
            await extract.async_set_percentage(40)

        with patch.object(client, "write_unbalanced_levels", new=blocked_write):
            first = asyncio.create_task(supply.async_set_percentage(40))
            second: asyncio.Task[None] | None = None
            try:
                await asyncio.wait_for(started.wait(), 5)
                second = asyncio.create_task(change_extract())
                await asyncio.wait_for(second_started.wait(), 5)
                assert not second.done()
                assert client.write_level_calls == []
                release.set()
                await asyncio.wait_for(asyncio.gather(first, second), 5)
            finally:
                release.set()
                first.cancel()
                if second is not None:
                    second.cancel()
                await asyncio.gather(
                    first, *([second] if second is not None else []), return_exceptions=True
                )

        assert client.write_unbalanced_calls == [("unit_1", 40, 60)]
        assert client.write_level_calls == [("unit_1", 40)]
        assert coordinator.effective_levels("unit_1") == (40, 40)

    @pytest.mark.parametrize(
        ("change", "readback"),
        [
            (
                "preset",
                RoomState(
                    operation_mode="manual",
                    preset_mode="high",
                    target_level=80,
                    supply_air_flow=80,
                    extract_air_flow=80,
                ),
            ),
            (
                "co2_control",
                RoomState(operation_mode="co2_control", supply_air_flow=80, extract_air_flow=80),
            ),
            ("off", RoomState(operation_mode="off", target_level=0)),
        ],
    )
    async def test_direction_write_waits_for_a_pending_mode_readback(
        self,
        hass: HomeAssistant,
        change: str,
        readback: RoomState,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=30))
        client.next_read_state = readback
        change_started = asyncio.Event()
        release_change = asyncio.Event()
        fan_started = asyncio.Event()
        method_name = "write_preset_mode" if change == "preset" else "write_operating_mode"
        original_write = getattr(client, method_name)

        async def delayed_write(*args: object) -> None:
            change_started.set()
            await release_change.wait()
            await original_write(*args)

        async def write_direction() -> None:
            fan_started.set()
            await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 40)

        with patch.object(client, method_name, new=delayed_write):
            change_task = asyncio.create_task(
                coordinator.async_set_preset_mode("unit_1", "high")
                if change == "preset"
                else coordinator.async_set_operation_mode("unit_1", change)
            )
            fan_task: asyncio.Task[None] | None = None
            try:
                await asyncio.wait_for(change_started.wait(), 5)
                fan_task = asyncio.create_task(write_direction())
                await asyncio.wait_for(fan_started.wait(), 5)
                release_change.set()
                await asyncio.wait_for(asyncio.gather(change_task, fan_task), 5)
            finally:
                release_change.set()
                change_task.cancel()
                if fan_task is not None:
                    fan_task.cancel()
                await asyncio.gather(
                    change_task,
                    *([fan_task] if fan_task is not None else []),
                    return_exceptions=True,
                )

        if change == "preset":
            assert client.write_unbalanced_calls == [("unit_1", 80, 40)]
            assert client.write_level_calls == []
        else:
            assert client.write_level_calls == [("unit_1", 40)]
            assert client.write_unbalanced_calls == []

    @pytest.mark.parametrize(
        "operation_mode", ["off", "humidity_control", "co2_control", "automatic"]
    )
    @pytest.mark.parametrize("concurrent", [False, True], ids=("successive", "concurrent"))
    @pytest.mark.parametrize("first_level", [40, 60], ids=("matches-measurement", "new-airflow"))
    async def test_followup_direction_write_uses_the_pending_mode(
        self,
        hass: HomeAssistant,
        operation_mode: str,
        concurrent: bool,
        first_level: int,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode=operation_mode, supply_air_flow=40, extract_air_flow=40)
        )
        write_level = client.write_level

        async def _yielding_write_level(room: RoomConfig, level: int) -> None:
            await asyncio.sleep(0)
            await write_level(room, level)

        with patch.object(client, "write_level", new=_yielding_write_level):
            if concurrent:
                await asyncio.wait_for(
                    asyncio.gather(
                        coordinator.async_set_direction_level(
                            "unit_1", DIRECTION_SUPPLY, first_level
                        ),
                        coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 30),
                    ),
                    5,
                )
            else:
                await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, first_level)
                await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 30)

        assert client.write_level_calls == [("unit_1", first_level)]
        assert client.write_unbalanced_calls == [("unit_1", first_level, 30)]
        assert coordinator.effective_levels("unit_1") == (first_level, 30)

    async def test_switching_off_one_direction_after_start_keeps_the_other_running(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="off"))

        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)
        await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 0)

        assert client.write_level_calls == [("unit_1", 60)]
        assert client.write_unbalanced_calls == [("unit_1", 60, 0)]
        assert coordinator.effective_levels("unit_1") == (60, 0)

    @pytest.mark.parametrize("initial_level", [0, 40])
    async def test_restart_after_a_pending_off_write_starts_both_directions(
        self,
        hass: HomeAssistant,
        initial_level: int,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=initial_level))

        await coordinator.async_set_airflow("unit_1", 0, 0)
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_level_calls == [("unit_1", 0), ("unit_1", 60)]
        assert client.write_unbalanced_calls == []
        assert coordinator.effective_levels("unit_1") == (60, 60)

    async def test_direction_write_ignores_stale_mode_and_does_not_average_zero_airflow(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        # Stale flow_control says "co2_control", but only flow is fresh with unbalanced readings.
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(operation_mode="co2_control", supply_air_flow=40, extract_air_flow=30),
                "flow",
            )
        }
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)
        assert client.write_unbalanced_calls == [("unit_1", 60, 30)]
        assert coordinator.level_write_fallback("unit_1") == "unknown_mode_overridden"

        # Measured 0 vs 2 m³/h must not be averaged into 1 when turning off the active direction.
        client.write_level_calls.clear()
        client.write_unbalanced_calls.clear()
        clear_optimistic_levels(coordinator, "unit_1")
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(supply_air_flow=0, extract_air_flow=2), "flow"
            )
        }
        await coordinator.async_set_direction_level("unit_1", DIRECTION_EXTRACT, 0)
        assert client.write_level_calls == [("unit_1", 0)]
        assert client.write_unbalanced_calls == []

    async def test_linked_direction_write_recovers_uncertain_flow_and_warns_on_unknown_mode(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.set_airflow_linked("unit_1", True)
        coordinator.data = {"unit_1": RoomState(operation_mode=None)}
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 50, 50)
        assert coordinator.flow_write_uncertain("unit_1")

        with caplog.at_level(logging.WARNING, logger=_WRITE_CONTROLLER_LOGGER):
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

        assert client.write_level_calls == [("unit_1", 60)]
        assert not coordinator.flow_write_uncertain("unit_1")
        assert coordinator.level_write_fallback("unit_1") == "unknown_mode_overridden"
        assert len(caplog.records) == 1
        assert "operating mode was unknown" in caplog.records[0].message


class TestCancelledWrites:
    async def test_preexisting_read_at_cancel_timestamp_is_not_fresh(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        state = _fresh(RoomState(operation_mode="manual", target_level=30))["unit_1"]
        coordinator.async_set_updated_data({"unit_1": state})
        read_at = state.read_health_for("flow_control").last_successful_read
        assert read_at is not None

        freezer.move_to(read_at)
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)
        assert coordinator.effective_levels("unit_1") == (None, None)

    async def test_a_read_after_a_cancelled_write_counts_after_the_clock_is_set_back(
        self, hass: HomeAssistant, freezer: FrozenDateTimeFactory
    ) -> None:
        """The next read clears the uncertainty, even with an earlier wall-clock time."""
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        written_at = dt_util.utcnow() + timedelta(hours=1)
        freezer.move_to(written_at)
        coordinator.async_set_updated_data(
            {
                "unit_1": RoomState(operation_mode="manual", target_level=30).with_read_health(
                    "flow_control",
                    read_ok(written_at),
                )
            }
        )
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)
        assert coordinator.effective_levels("unit_1") == (None, None)

        # The clock went back an hour; the next read carries an earlier timestamp.
        freezer.move_to(written_at - timedelta(hours=1))
        coordinator.async_set_updated_data(
            _fresh(RoomState(operation_mode="manual", target_level=80))
        )

        assert coordinator.effective_levels("unit_1") == (80, 80)
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 40)
        assert client.write_unbalanced_calls == [("unit_1", 40, 80)]

    @pytest.mark.parametrize("previous_write", [False, True])
    async def test_cancelled_send_invalidates_previous_airflow(
        self, hass: HomeAssistant, previous_write: bool
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.async_set_updated_data(
            _fresh(RoomState(operation_mode="manual", target_level=30))
        )
        if previous_write:
            await coordinator.async_set_airflow("unit_1", 60, 60)

        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)

        assert coordinator.effective_levels("unit_1") == (None, None)
        assert _write_status(coordinator, "airflow_levels") == "unconfirmed"
        assert not coordinator._gateway_lock.locked()
        with pytest.raises(HomeAssistantError) as direction_err:
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 40)
        assert direction_err.value.translation_key == "airflow_unknown"
        with pytest.raises(HomeAssistantError) as mode_err:
            await coordinator.async_set_operation_mode("unit_1", "manual")
        assert mode_err.value.translation_key == "airflow_unknown"
        assert client.write_unbalanced_calls == []
        assert client.write_operating_mode_calls == []

    async def test_an_airflow_read_settles_a_cancelled_write_without_a_mode_status_map(
        self, hass: HomeAssistant
    ) -> None:
        """A unit that refuses 41100..41102 reports measured airflow instead."""
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        refused = ReadHealth(
            last_attempt=dt_util.utcnow(), consecutive_failures=3, last_error="refused"
        )
        measured = RoomState(supply_air_flow=30, extract_air_flow=30)
        coordinator.async_set_updated_data(
            {
                "unit_1": _with_fresh_read_groups(measured, "flow").with_read_health(
                    "flow_control", refused
                )
            }
        )
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)
        with pytest.raises(HomeAssistantError) as err:
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 40)
        assert err.value.translation_key == "airflow_unknown"

        coordinator.async_set_updated_data(
            {
                "unit_1": _with_fresh_read_groups(
                    RoomState(supply_air_flow=80, extract_air_flow=80), "flow"
                ).with_read_health("flow_control", refused)
            }
        )

        assert coordinator.effective_levels("unit_1") == (80, 80)
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 40)
        assert client.write_unbalanced_calls == [("unit_1", 40, 80)]

    async def test_an_airflow_read_alone_does_not_settle_a_unit_with_a_mode_status_map(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        state = _fresh(RoomState(operation_mode="manual", target_level=30))["unit_1"]
        coordinator.async_set_updated_data({"unit_1": state})
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)

        # Only the airflow was read again; the map from before the write is still fresh.
        coordinator.async_set_updated_data(
            {"unit_1": _with_fresh_read_groups(replace(state, supply_air_flow=50), "flow")}
        )

        assert coordinator.effective_levels("unit_1") == (None, None)
        with pytest.raises(HomeAssistantError) as err:
            await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 40)
        assert err.value.translation_key == "airflow_unknown"

    async def test_cancelled_queued_write_does_not_invalidate_previous_write(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.async_set_updated_data(
            _fresh(RoomState(operation_mode="manual", target_level=30))
        )
        await coordinator.async_set_airflow("unit_1", 60, 60)
        await coordinator._gateway_lock.acquire()
        task = asyncio.create_task(coordinator.async_set_airflow("unit_1", 80, 80))
        try:
            await asyncio.sleep(0)
            task.cancel()
            with pytest.raises(asyncio.CancelledError):
                await asyncio.wait_for(task, 5)
        finally:
            coordinator._gateway_lock.release()
            task.cancel()
            await asyncio.gather(task, return_exceptions=True)

        assert client.write_level_calls == [("unit_1", 60)]
        assert coordinator.effective_levels("unit_1") == (60, 60)
        assert _write_status(coordinator, "airflow_levels") == "pending"

    async def test_cancelled_control_setting_is_unconfirmed(self, hass: HomeAssistant) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])

        with (
            patch.object(client, "write_control_setting", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 60)

        assert _write_status(coordinator, _HUMIDITY_START_WRITE) == "unconfirmed"
        assert not coordinator._gateway_lock.locked()

    async def test_explicit_airflow_and_independent_modes_work_during_uncertain_flow(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)
        assert coordinator.flow_write_uncertain("unit_1") is True
        assert coordinator.effective_levels("unit_1") == (None, None)

        # Sensor control does not depend on airflow levels and is allowed during uncertain_flow.
        client.next_read_state = RoomState(operation_mode="co2_control")
        await coordinator.async_set_operation_mode("unit_1", "co2_control")
        assert client.write_operating_mode_calls == [("unit_1", "co2_control")]

        # Explicit full-airflow write clears uncertain_flow and exposes the new pending levels.
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)
        assert coordinator.flow_write_uncertain("unit_1") is True
        assert coordinator.effective_levels("unit_1") == (None, None)

        await coordinator.async_set_airflow("unit_1", 55, 55)
        assert coordinator.flow_write_uncertain("unit_1") is False
        assert coordinator.effective_levels("unit_1") == (55, 55)
        assert coordinator.level_source("unit_1") == "pending"

        # Switching OFF during uncertain_flow is also allowed and clears uncertainty.
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)
        client.next_read_state = RoomState(operation_mode="off")
        await coordinator.async_set_operation_mode("unit_1", "off")
        assert coordinator.flow_write_uncertain("unit_1") is False
        assert coordinator.room_runtime("unit_1").uncertain_flow is None

    async def test_cancelled_control_setting_reschedules_readback_and_normalizes_expected(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_min_level=10, humidity_max_level=100)}
        control_job = next(job for job in coordinator.poll_jobs if job.key == "control_settings")
        control_job.next_due = clock.now + 300.0

        with (
            patch.object(client, "write_control_setting", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 54)

        assert control_job.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)
        # Raw 54 normalized to 50 so setting max=50 is valid and readback 50 confirms.
        assert _confirmation(coordinator, "control_setting:humidity_min_level").expected_value == 50
        client.next_read_state = RoomState(humidity_min_level=50, humidity_max_level=50)
        with patch.object(client, "write_control_setting", new=AsyncMock(return_value=50)):
            await coordinator.async_set_control_setting("unit_1", "humidity_max_level", 50)
        assert (
            _confirmation(coordinator, "control_setting:humidity_min_level").status == "confirmed"
        )

        # Cancellation during settle sleep after write succeeded also reschedules readback.
        control_job.next_due = clock.now + 300.0
        with (
            patch(_SLEEP, new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 60)
        assert control_job.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)

    async def test_cancelled_write_during_intensive_stays_uncertain_until_override_ends(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="manual", target_level=40, intensive_active=True)
        )

        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 80, 80)

        # A readback that still reports intensive hides the base targets and cannot settle flow.
        still_intensive = _fresh(
            RoomState(operation_mode="manual", target_level=40, intensive_active=True)
        )
        coordinator.data = still_intensive
        confirm_pending_writes(coordinator, still_intensive)
        assert coordinator.flow_write_uncertain("unit_1") is True
        assert coordinator.effective_levels("unit_1") == (None, None)

        # Once intensive ends, confirm_pending_writes eagerly clears uncertain_flow so a
        # subsequent failed/stale read cannot resurrect it; unknown room keys are ignored.
        cleared = _fresh(
            RoomState(operation_mode="manual", target_level=80, intensive_active=False)
        )
        coordinator.data = cleared
        notified: list[None] = []
        coordinator.async_add_listener(lambda: notified.append(None))
        confirm_pending_writes(coordinator, {**cleared, "unknown_unit": RoomState()})
        assert len(notified) == 1
        assert coordinator.room_runtime("unit_1").uncertain_flow is None

        failed_later = cleared["unit_1"].with_read_health(
            "flow_control", ReadHealth(last_attempt=dt_util.utcnow(), last_error="timeout")
        )
        coordinator.data = {"unit_1": failed_later}
        assert coordinator.flow_write_uncertain("unit_1") is False

    async def test_cancelled_failure_reconciliation_refresh_marks_flow_uncertain(
        self, hass: HomeAssistant, clock: SimpleNamespace
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        flow_job = next(job for job in coordinator.poll_jobs if job.key == "flow")
        flow_job.next_due = clock.now + 300.0

        with (
            patch.object(client, "write_level", new=_failing("apply failed")),
            patch.object(client, "read_room", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 70, 70)

        assert coordinator.flow_write_uncertain("unit_1") is True
        assert flow_job.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)

    async def test_concurrent_airflow_slider_drags_coalesce_latest_wins_with_mode_fence(
        self, hass: HomeAssistant
    ) -> None:
        """Concurrent airflow writes coalesce to the newest target without reordering modes."""

        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=20))
        client.next_read_state = RoomState(operation_mode="off")

        async with coordinator._gateway_lock:
            drag_1 = asyncio.create_task(coordinator.async_set_airflow("unit_1", 30, 30))
            drag_2 = asyncio.create_task(coordinator.async_set_airflow("unit_1", 40, 40))
            drag_3 = asyncio.create_task(coordinator.async_set_airflow("unit_1", 60, 60))
            await asyncio.sleep(0)
            mode_off = asyncio.create_task(coordinator.async_set_operation_mode("unit_1", "off"))
            await asyncio.sleep(0)
            drag_after = asyncio.create_task(coordinator.async_set_airflow("unit_1", 50, 50))
            await asyncio.sleep(0)

        await asyncio.gather(drag_1, drag_2, drag_3, mode_off, drag_after)

        # First burst (30, 40, 60) coalesced into 60 before mode_off; post-fence 50 ran after.
        assert [level for _room_key, level in client.write_level_calls] == [60, 50]
        assert client.write_operating_mode_calls == [("unit_1", "off")]

    async def test_deactivate_intensive_preserves_base_writes_issued_during_intensive(
        self, hass: HomeAssistant
    ) -> None:
        """Base airflow or mode writes sent during intensive must not be clobbered on exit."""

        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=20,
                balanced_target_readback=20,
                intensive_active=True,
                supply_air_flow=80,
                extract_air_flow=80,
            )
        )

        # 1) Balanced airflow update during intensive (20 -> 40) is preserved on deactivate.
        await coordinator.async_set_airflow("unit_1", 40, 40)
        confirm_pending_writes(
            coordinator,
            _fresh(
                RoomState(
                    operation_mode="manual",
                    target_level=20,
                    intensive_active=True,
                    supply_air_flow=80,
                    extract_air_flow=80,
                )
            ),
        )
        assert _confirmation(coordinator, "airflow_levels").status == "unverifiable"

        client.next_balanced_target_readback = 40
        client.next_read_state = RoomState(
            operation_mode="manual",
            target_level=40,
            balanced_target_readback=40,
            intensive_active=False,
        )
        await coordinator.async_deactivate_intensive("unit_1")

        assert len(client.clear_intensive_base_states) == 1
        base_1 = client.clear_intensive_base_states[0]
        assert base_1 is not None
        assert base_1.operation_mode == "manual"
        assert base_1.target_level == 40
        assert base_1.balanced_target_readback == 40
        assert _confirmation(coordinator, "airflow_levels").status == "confirmed"

        # 2) Operating mode change during intensive (manual -> humidity_control) is preserved.
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=40,
                intensive_active=True,
                supply_air_flow=80,
                extract_air_flow=80,
            )
        )
        client.next_read_state = RoomState(
            operation_mode="manual",
            target_level=40,
            intensive_active=True,
        )
        await coordinator.async_set_operation_mode("unit_1", "humidity_control")
        assert _confirmation(coordinator, "operation_mode").status == "unverifiable"

        client.next_read_state = RoomState(
            operation_mode="humidity_control",
            intensive_active=False,
        )
        await coordinator.async_deactivate_intensive("unit_1")

        assert len(client.clear_intensive_base_states) == 2
        base_2 = client.clear_intensive_base_states[1]
        assert base_2 is not None
        assert base_2.operation_mode == "humidity_control"
        assert base_2.preset_mode is None
        assert _confirmation(coordinator, "operation_mode").status == "confirmed"

    async def test_rapid_sequential_writes_tolerate_intermediate_rf_readback(
        self, hass: HomeAssistant
    ) -> None:
        """Reading back an earlier in-flight target right after a newer drag stays pending."""

        coordinator, _client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=20,
                balanced_target_readback=20,
            )
        )
        await coordinator.async_set_airflow("unit_1", 30, 30)
        await coordinator.async_set_airflow("unit_1", 60, 60)

        delayed_first_write = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=30,
                balanced_target_readback=30,
            )
        )
        confirm_pending_writes(coordinator, delayed_first_write)
        assert _confirmation(coordinator, "airflow_levels").status == "pending"

    async def test_flow_write_uncertain_getter_does_not_mutate_runtime(
        self, hass: HomeAssistant
    ) -> None:
        """Querying flow_write_uncertain is pure; confirm_pending_writes clears runtime."""

        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        with (
            patch.object(client, "write_level", new=_cancelled()),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_airflow("unit_1", 70, 70)

        assert coordinator.room_runtime("unit_1").uncertain_flow is not None
        recovered = _fresh(RoomState(operation_mode="manual", target_level=70))
        coordinator.data = recovered
        assert coordinator.flow_write_uncertain("unit_1") is False
        assert coordinator.room_runtime("unit_1").uncertain_flow is not None
        confirm_pending_writes(coordinator, recovered)
        assert coordinator.room_runtime("unit_1").uncertain_flow is None
