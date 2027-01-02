"""Tests for coordinator write confirmation, optimistic overlays, and control settings."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from datetime import timedelta
from types import SimpleNamespace
from typing import Final
from unittest.mock import AsyncMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    CONTROL_SETTING_SETTLE_SECONDS,
    DIRECTION_SUPPLY,
    TRANSPORT_READ_RECOVERY_SECONDS,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WRITE_HEALTH_RETENTION_SECONDS,
    WRITE_SETTLE_SECONDS,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.models import (
    ReadJobOutcome,
    RoomConfig,
    RoomRead,
    RoomState,
    WriteConfirmation,
    WriteStatus,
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
    write_status as _write_status,
)
from ._coordinator_write_helpers import (
    _build_coordinator,
    _confirmation,
    _control_level_range,
    _control_level_state,
    _control_settings_read_at,
    _fresh,
    _set_control_level,
)
from .common import (
    confirm_pending_writes,
    set_optimistic_intensive,
    set_optimistic_preset,
)
from .common import (
    with_fresh_read_groups as _with_fresh_read_groups,
)

pytestmark = pytest.mark.usefixtures("skip_settle_delays")


class TestAirflowWriteConfirmation:
    @pytest.mark.parametrize(
        ("initial_key", "replacement_key"),
        [
            ("airflow_levels", "operation_mode"),
            ("airflow_levels", "preset_mode"),
            ("operation_mode", "airflow_levels"),
            ("operation_mode", "preset_mode"),
            ("preset_mode", "airflow_levels"),
            ("preset_mode", "operation_mode"),
        ],
    )
    async def test_replaced_base_write_does_not_flag_data_health(
        self,
        hass: HomeAssistant,
        initial_key: str,
        replacement_key: str,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        client.next_read_state = coordinator.safe_data["unit_1"]
        if initial_key == "airflow_levels":
            await coordinator.async_set_airflow("unit_1", 70, 70)
        elif initial_key == "operation_mode":
            await coordinator.async_set_operation_mode("unit_1", "co2_control")
        else:
            await coordinator.async_set_preset_mode("unit_1", "low")

        if replacement_key == "airflow_levels":
            await coordinator.async_set_airflow("unit_1", 80, 80)
        elif replacement_key == "operation_mode":
            client.next_read_state = RoomState(operation_mode="automatic")
            await coordinator.async_set_operation_mode("unit_1", "automatic")
        else:
            client.next_read_state = RoomState(operation_mode="manual", preset_mode="medium")
            await coordinator.async_set_preset_mode("unit_1", "medium")

        confirmation = _confirmation(coordinator, initial_key)
        age = WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1
        coordinator.write_confirmations.by_room["unit_1"][initial_key] = replace(
            confirmation,
            started_at=dt_util.utcnow() - timedelta(seconds=age),
            started_monotonic=(
                confirmation.started_monotonic - age
                if confirmation.started_monotonic is not None
                else None
            ),
        )
        readback_level = 80 if replacement_key == "airflow_levels" else 70
        confirm_pending_writes(
            coordinator,
            _fresh(
                RoomState(
                    operation_mode="manual",
                    target_level=readback_level,
                    balanced_target_readback=readback_level,
                )
            ),
        )

        assert _write_status(coordinator, initial_key) == "superseded"
        assert coordinator.data_health_stale("unit_1") is False
        if initial_key == "preset_mode":
            assert coordinator.optimistic_preset_mode("unit_1") is None

    async def test_failed_replacement_does_not_supersede_the_previous_command(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        await coordinator.async_set_airflow("unit_1", 70, 70)

        with (
            patch.object(client, "write_operating_mode", new=_failing("write failed")),
            patch.object(client, "read_room", new=_failing("readback failed")),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_operation_mode("unit_1", "automatic")

        assert err.value.translation_key == "write_failed"
        assert _confirmation(coordinator, "airflow_levels").status == "unconfirmed"
        assert _confirmation(coordinator, "operation_mode").status == "failed"
        assert coordinator.data_health_stale("unit_1") is True

    async def test_base_write_keeps_independent_write_confirmations(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        coordinator.write_confirmations.record_pending("unit_1", "intensive", True)
        coordinator.write_confirmations.record_pending("unit_1", _HUMIDITY_START_WRITE, 70)

        await coordinator.async_set_airflow("unit_1", 60, 60)

        assert _confirmation(coordinator, "intensive").status == "pending"
        assert _confirmation(coordinator, _HUMIDITY_START_WRITE).status == "pending"

    async def test_intensive_write_does_not_supersede_a_base_command(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        await coordinator.async_set_airflow("unit_1", 70, 70)
        client.next_read_state = RoomState(
            operation_mode="manual", target_level=40, intensive_active=True
        )

        await coordinator.async_activate_intensive("unit_1")

        assert _confirmation(coordinator, "airflow_levels").status == "unverifiable"
        assert _confirmation(coordinator, "intensive").status == "confirmed"

        confirm_pending_writes(
            coordinator,
            _fresh(
                RoomState(
                    operation_mode="manual",
                    target_level=70,
                    balanced_target_readback=70,
                    intensive_active=False,
                )
            ),
        )

        assert _confirmation(coordinator, "airflow_levels").status == "confirmed"

    async def test_poll_after_a_fan_write_confirms_it_without_failing_the_update(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=60))
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 70)
        client.next_read_state = RoomState(
            operation_mode="unbalanced", target_level=70, extract_target_level=60
        )

        await coordinator.async_refresh()

        assert coordinator.last_update_success, coordinator.last_exception
        assert _confirmation(coordinator, "airflow_levels").status == "confirmed"
        assert coordinator.level_source("unit_1") == "target"

    def test_measured_airflow_does_not_confirm_a_level_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        """41020/41021 lag behind the target, so only target registers count."""
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.write_confirmations.by_room["unit_1"] = {
            "airflow_levels": WriteConfirmation(
                expected_value=(70, 60),
                started_at=dt_util.utcnow() - timedelta(seconds=1),
            )
        }
        state = _fresh(RoomState(operation_mode="manual", supply_air_flow=70, extract_air_flow=60))

        confirm_pending_writes(coordinator, state)

        assert _confirmation(coordinator, "airflow_levels").status == "pending"

    def test_derived_target_does_not_confirm_a_level_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.write_confirmations.by_room["unit_1"] = {
            "airflow_levels": WriteConfirmation(
                expected_value=(30, 30),
                started_at=dt_util.utcnow() - timedelta(seconds=1),
            )
        }
        state = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=30,
                supply_air_flow=30,
                extract_air_flow=30,
            )
        )

        confirm_pending_writes(coordinator, state)

        assert _confirmation(coordinator, "airflow_levels").status == "pending"

    def test_balanced_target_readback_confirms_a_level_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.write_confirmations.by_room["unit_1"] = {
            "airflow_levels": WriteConfirmation(
                expected_value=(30, 30),
                started_at=dt_util.utcnow() - timedelta(seconds=1),
            )
        }
        state = _fresh(
            RoomState(operation_mode="manual", target_level=30, balanced_target_readback=30)
        )

        confirm_pending_writes(coordinator, state)

        assert _confirmation(coordinator, "airflow_levels").status == "confirmed"

    def test_level_write_hidden_by_intensive_is_not_a_mismatch(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.write_confirmations.by_room["unit_1"] = {
            "airflow_levels": WriteConfirmation(
                expected_value=(50, 50),
                started_at=dt_util.utcnow() - timedelta(seconds=1),
            )
        }
        state = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=30,
                balanced_target_readback=30,
                intensive_active=True,
            )
        )

        confirm_pending_writes(coordinator, state)

        assert _confirmation(coordinator, "airflow_levels").status == "unverifiable"
        assert not coordinator.write_confirmations.unhealthy("unit_1")

    def test_preset_write_still_mismatches_while_intensive_is_reported(
        self,
        hass: HomeAssistant,
    ) -> None:
        """A quick-mode write clears intensive, so a remaining override is a real mismatch."""
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.write_confirmations.by_room["unit_1"] = {
            "preset_mode": WriteConfirmation(
                expected_value="low",
                started_at=dt_util.utcnow() - timedelta(seconds=1),
            )
        }
        state = _fresh(RoomState(preset_mode="medium", intensive_active=True))

        confirm_pending_writes(coordinator, state)

        outcome = _confirmation(coordinator, "preset_mode")
        assert outcome.status == "mismatch"
        assert outcome.actual_value == "intensive"

    def test_old_write_failures_stop_flagging_data_health(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": _with_fresh_read_groups(RoomState(target_level=40), "flow")}
        failed = WriteConfirmation(
            expected_value=(40, 40),
            started_at=dt_util.utcnow(),
            status=WriteStatus.FAILED,
        )
        coordinator.write_confirmations.by_room["unit_1"] = {"airflow_levels": failed}
        assert coordinator.data_health_stale("unit_1") is True

        coordinator.write_confirmations.by_room["unit_1"]["airflow_levels"] = replace(
            failed,
            started_at=dt_util.utcnow() - timedelta(seconds=WRITE_HEALTH_RETENTION_SECONDS + 1),
        )

        assert coordinator.data_health_stale("unit_1") is False
        assert _write_status(coordinator, "airflow_levels") == "failed"

    def test_stale_read_group_flags_data_health(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        now = dt_util.utcnow()
        state = RoomState(
            group_read_health=(
                ("flow", read_ok(now - timedelta(seconds=31))),
                ("status", read_ok(now)),
            ),
        )
        coordinator.data = {"unit_1": state}

        assert coordinator.data_health_attributes("unit_1")["flow"]["stale"] is True
        assert coordinator.data_health_stale("unit_1") is True

        coordinator.data["unit_1"] = state.with_read_health("flow", read_ok(now))
        assert coordinator.data_health_stale("unit_1") is False

    async def test_flow_only_refresh_does_not_settle_levels_overlay_from_pre_write_mode(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        initial = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=60,
                supply_air_flow=60,
                extract_air_flow=60,
            )
        )["unit_1"]
        coordinator.data = {"unit_1": initial}
        await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 62)

        # Only flow updated; flow_control is still the pre-write fresh health.
        updated_flow = _with_fresh_read_groups(replace(initial, supply_air_flow=60), "flow")
        coordinator.data = {"unit_1": updated_flow}
        confirm_pending_writes(coordinator, coordinator.data)

        assert coordinator.effective_levels("unit_1") == (62, 60)
        assert coordinator.level_source("unit_1") == "pending"

    @pytest.mark.parametrize(
        ("initial_state", "written_levels", "still_unsettled", "confirmed_state"),
        [
            pytest.param(
                RoomState(operation_mode="off", target_level=0, intensive_active=True),
                (0, 0),
                RoomState(operation_mode="off", target_level=0, intensive_active=True),
                RoomState(operation_mode="off", target_level=0, intensive_active=False),
                id="off-during-active-intensive",
            ),
            pytest.param(
                RoomState(operation_mode="manual", target_level=60, intensive_active=True),
                (61, 61),
                RoomState(operation_mode="manual", target_level=60, intensive_active=True),
                RoomState(
                    operation_mode="manual",
                    target_level=60,
                    balanced_target_readback=61,
                    intensive_active=False,
                ),
                id="nonzero-during-active-intensive",
            ),
            pytest.param(
                RoomState(operation_mode="co2_control", supply_air_flow=40, extract_air_flow=40),
                (40, 40),
                RoomState(operation_mode="co2_control", supply_air_flow=40, extract_air_flow=40),
                RoomState(operation_mode="manual", target_level=40, balanced_target_readback=40),
                id="leaving-sensor-mode-matching-measured-flow",
            ),
            pytest.param(
                RoomState(
                    operation_mode="manual",
                    preset_mode="medium",
                    target_level=30,
                    supply_air_flow=30,
                    extract_air_flow=30,
                ),
                (30, 30),
                RoomState(
                    operation_mode="manual",
                    preset_mode="medium",
                    target_level=30,
                    supply_air_flow=30,
                    extract_air_flow=30,
                ),
                RoomState(operation_mode="manual", target_level=30, balanced_target_readback=30),
                id="leaving-quick-mode-matching-measured-flow",
            ),
        ],
    )
    async def test_levels_overlay_does_not_settle_during_intensive_or_non_target_mode(
        self,
        hass: HomeAssistant,
        initial_state: RoomState,
        written_levels: tuple[int, int],
        still_unsettled: RoomState,
        confirmed_state: RoomState,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(initial_state)

        await coordinator.async_set_airflow("unit_1", *written_levels)

        coordinator.data = _fresh(still_unsettled)
        confirm_pending_writes(coordinator, coordinator.data)
        assert coordinator.effective_levels("unit_1") == written_levels
        assert coordinator.level_source("unit_1") == "pending"

        coordinator.data = _fresh(confirmed_state)
        confirm_pending_writes(coordinator, coordinator.data)
        assert coordinator.level_source("unit_1") == "target"

    async def test_unconfirmed_mode_readback_is_left_to_the_regular_polls(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=50, preset_mode="low")}
        client.next_read_state = RoomState(target_level=50, preset_mode="low")

        await coordinator.async_set_preset_mode("unit_1", "high")

        assert len(client.read_calls) == 1
        assert _confirmation(coordinator, "preset_mode").status == "mismatch"
        assert coordinator.write_confirmations.needs_confirmation("unit_1", "preset_mode")

    async def test_mode_write_during_intensive_is_unverifiable_not_a_problem(
        self,
        hass: HomeAssistant,
    ) -> None:
        """The intensive status hides the base mode the write changed (HW-1)."""
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {
            "unit_1": RoomState(operation_mode="manual", target_level=30, intensive_active=True)
        }
        client.next_read_state = RoomState(
            operation_mode="manual", target_level=30, intensive_active=True
        )

        await coordinator.async_set_operation_mode("unit_1", "humidity_control")

        assert _confirmation(coordinator, "operation_mode").status == "unverifiable"
        assert coordinator.data_health_stale("unit_1") is False


class TestOptimisticPresetOverlay:
    def test_missing_readback_is_not_reported_as_inactive(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(error_status=False)}

        assert coordinator.optimistic_preset_mode("unit_1") is None

    def test_overlay_is_returned_until_the_gateway_confirms(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(preset_mode="low")}

        set_optimistic_preset(coordinator, "unit_1", "high")
        assert coordinator.optimistic_preset_mode("unit_1") == "high"

        coordinator.data = _fresh(RoomState(preset_mode="high"))
        assert coordinator.optimistic_preset_mode("unit_1") is None

    def test_stale_matching_readback_does_not_clear_the_pending_selection(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        state = RoomState(preset_mode="high")
        coordinator.data = {"unit_1": state}
        set_optimistic_preset(coordinator, "unit_1", "high")

        confirm_pending_writes(coordinator, coordinator.safe_data)

        assert coordinator.optimistic_preset_mode("unit_1") == "high"

    def test_overlay_expires(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(preset_mode="low")}
        set_optimistic_preset(coordinator, "unit_1", "high", expired=True)

        assert coordinator.optimistic_preset_mode("unit_1") is None

    async def test_failed_preset_write_drops_the_overlay(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(preset_mode="low")}
        set_optimistic_preset(coordinator, "unit_1", "medium")
        assert coordinator.optimistic_preset_mode("unit_1") == "medium"

        with (
            patch.object(client, "write_preset_mode", new=_failing()),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_preset_mode("unit_1", "high")

        assert err.value.translation_key == "write_failed"
        assert coordinator.optimistic_preset_mode("unit_1") is None

    async def test_successful_preset_write_shows_the_selection_until_confirmed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(preset_mode="low")}
        client.next_read_state = RoomState(preset_mode="low")

        await coordinator.async_set_preset_mode("unit_1", "high")

        assert coordinator.optimistic_preset_mode("unit_1") == "high"

    async def test_reselecting_base_preset_during_active_intensive_does_not_settle_early(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="manual", preset_mode="low", intensive_active=True)
        )
        client.next_read_state = RoomState(
            operation_mode="manual", preset_mode="low", intensive_active=True
        )

        await coordinator.async_set_preset_mode("unit_1", "low")

        assert coordinator.optimistic_preset_mode("unit_1") == "low"
        # Inside the short stale-cache grace window, an unchanged pre-write read stays pending.
        confirmation = _confirmation(coordinator, "preset_mode")
        assert confirmation.status == "pending"

        # Once the grace window has elapsed, still reporting intensive becomes a real mismatch.
        coordinator.write_confirmations.by_room["unit_1"]["preset_mode"] = replace(
            confirmation, started_monotonic=(confirmation.started_monotonic or 0.0) - 5.0
        )
        coordinator.data = _fresh(
            RoomState(operation_mode="manual", preset_mode="low", intensive_active=True)
        )
        confirm_pending_writes(coordinator, coordinator.data)
        confirmation = _confirmation(coordinator, "preset_mode")
        assert confirmation.status == "mismatch"
        assert confirmation.actual_value == "intensive"

        coordinator.data = _fresh(
            RoomState(operation_mode="manual", preset_mode="low", intensive_active=False)
        )
        confirm_pending_writes(coordinator, coordinator.data)
        assert coordinator.optimistic_preset_mode("unit_1") is None
        assert _confirmation(coordinator, "preset_mode").status == "confirmed"

    async def test_stale_pre_write_gateway_cache_stays_pending_and_keeps_preset_bars(
        self,
        hass: HomeAssistant,
    ) -> None:
        """A single stale pre-write readback at 0.5 s stays pending without clearing bars."""
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator._writes._device_setting_value = lambda _key, setting: (
            30 if setting == "keypad_medium_airflow" else None
        )
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode=None,
                supply_air_flow=10,
                extract_air_flow=10,
            )
        )
        # Simulate a slow 868 MHz RF propagation: 0.5 s readback still returns pre-write cache.
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode=None,
            supply_air_flow=10,
            extract_air_flow=10,
        )

        with patch.object(
            coordinator._scheduler,
            "reschedule_readback_job",
            wraps=coordinator._scheduler.reschedule_readback_job,
        ) as reschedule:
            await coordinator.async_set_preset_mode("unit_1", "medium")

        assert _confirmation(coordinator, "preset_mode").status == "pending"
        assert coordinator.data_health_stale("unit_1") is False
        assert coordinator.effective_levels("unit_1") == (30, 30)
        assert coordinator.level_source("unit_1") == "target"
        assert reschedule.call_count >= 1
        assert reschedule.call_args.kwargs.get("delay") is not None

        # Follow-up poll arrives with the RF-updated mode -> confirmed smoothly, bars stay at 30.
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode="medium",
                supply_air_flow=10,
                extract_air_flow=10,
            )
        )
        confirm_pending_writes(coordinator, coordinator.data)
        assert _confirmation(coordinator, "preset_mode").status == "confirmed"
        assert coordinator.effective_levels("unit_1") == (30, 30)

        # Conversely, a *different* third mode (e.g. wall keypad switched to "high") mismatches immediately.
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode="low",
                supply_air_flow=10,
                extract_air_flow=10,
            )
        )
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="high",
            supply_air_flow=60,
            extract_air_flow=60,
        )
        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert _confirmation(coordinator, "preset_mode").status == "mismatch"
        assert _confirmation(coordinator, "preset_mode").actual_value == "high"
        assert coordinator.effective_levels("unit_1") == (60, 60)

    async def test_unbalanced_split_register_readback_stays_pending_and_retries(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Transient (MANUAL, 41121=16) readback during 43/43 -> 16/43 stays pending and retries."""
        coordinator, _client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode=None,
                balanced_target_readback=43,
                supply_air_flow=43,
                extract_air_flow=43,
            )
        )
        await coordinator.async_set_airflow("unit_1", 16, 43)

        # First poll after write already sees 41121=16 while 41100 is still manual.
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode=None,
                balanced_target_readback=16,
                supply_air_flow=43,
                extract_air_flow=43,
            )
        )
        with patch.object(
            coordinator._scheduler,
            "reschedule_readback_job",
            wraps=coordinator._scheduler.reschedule_readback_job,
        ) as reschedule:
            confirm_pending_writes(coordinator, coordinator.data)

        assert _confirmation(coordinator, "airflow_levels").status == "pending"
        assert coordinator.data_health_stale("unit_1") is False
        assert reschedule.call_count >= 1
        assert reschedule.call_args.kwargs.get("delay") is not None

        # Follow-up poll reports unbalanced 16/43 -> confirms cleanly without flashing mismatch.
        coordinator.data = _fresh(
            RoomState(
                operation_mode="unbalanced",
                target_level=16,
                extract_target_level=43,
                supply_air_flow=43,
                extract_air_flow=43,
            )
        )
        confirm_pending_writes(coordinator, coordinator.data)
        assert _confirmation(coordinator, "airflow_levels").status == "confirmed"

        # Transition from sensor mode (pre_write_value=None) to unbalanced 16/43 also gets grace.
        coordinator.data = _fresh(
            RoomState(
                operation_mode="humidity_control",
                supply_air_flow=35,
                extract_air_flow=35,
            )
        )
        await coordinator.async_set_airflow("unit_1", 16, 43)
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode=None,
                balanced_target_readback=16,
                supply_air_flow=35,
                extract_air_flow=35,
            )
        )
        confirm_pending_writes(coordinator, coordinator.data)
        assert _confirmation(coordinator, "airflow_levels").status == "pending"

    async def test_preset_intensive_write_settles_overlay_once_intensive_is_reported(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="manual", preset_mode="low", intensive_active=False)
        )
        client.next_read_state = RoomState(
            operation_mode="manual", preset_mode="low", intensive_active=True
        )

        await coordinator.async_set_preset_mode("unit_1", "intensive")

        assert coordinator.optimistic_preset_mode("unit_1") is None
        confirmed = _confirmation(coordinator, "preset_mode")
        assert confirmed.status == "confirmed"
        assert confirmed.actual_value == "intensive"

    async def test_async_set_preset_mode_writes_only_the_preset_and_reads_it_back_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=50, extract_target_level=70)}

        with patch(_SLEEP, new=AsyncMock()) as sleep:
            await coordinator.async_set_preset_mode("unit_1", "medium")

        assert client.write_preset_mode_calls == [("unit_1", "medium")]
        assert client.write_level_calls == []
        assert client.write_unbalanced_calls == []
        assert len(client.read_calls) == 1
        sleep.assert_awaited_once_with(WRITE_SETTLE_SECONDS)

    async def test_clear_pending_preset_still_writes_manual_mode(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": RoomState(operation_mode="manual", preset_mode=None, target_level=30)
        }
        set_optimistic_preset(coordinator, "unit_1", "low")

        await coordinator.async_clear_preset_mode("unit_1")

        assert client.write_operating_mode_calls == [("unit_1", "manual")]

    async def test_clear_preset_is_noop_when_inactive(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {
            "unit_1": RoomState(operation_mode="manual", preset_mode=None, target_level=30)
        }

        await coordinator.async_clear_preset_mode("unit_1")

        assert client.write_operating_mode_calls == []


class TestOptimisticIntensiveOverlay:
    def test_overlay_is_returned_until_the_gateway_confirms(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(intensive_active=False)}

        set_optimistic_intensive(coordinator, "unit_1", True)
        assert coordinator.optimistic_intensive("unit_1") is True

        coordinator.data = {
            "unit_1": _with_fresh_read_groups(RoomState(intensive_active=True), "intensive")
        }
        assert coordinator.optimistic_intensive("unit_1") is None

    @pytest.mark.parametrize("pending", [True, False])
    def test_stale_matching_readback_does_not_clear_the_pending_override(
        self,
        hass: HomeAssistant,
        pending: bool,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(intensive_active=pending)}
        set_optimistic_intensive(coordinator, "unit_1", pending)

        confirm_pending_writes(coordinator, coordinator.safe_data)

        assert coordinator.optimistic_intensive("unit_1") is pending

    def test_overlay_expires(self, hass: HomeAssistant) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(intensive_active=False)}
        set_optimistic_intensive(coordinator, "unit_1", True, expired=True)

        assert coordinator.optimistic_intensive("unit_1") is None

    async def test_failed_write_drops_the_overlay(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(intensive_active=False)}
        set_optimistic_intensive(coordinator, "unit_1", True)
        assert coordinator.optimistic_intensive("unit_1") is True

        with (
            patch.object(client, "write_preset_mode", new=_failing()),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_activate_intensive("unit_1")

        assert err.value.translation_key == "write_failed"
        assert coordinator.optimistic_intensive("unit_1") is None

    async def test_successful_write_shows_the_switch_state_until_confirmed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(intensive_active=False)}
        client.next_read_state = RoomState(intensive_active=False)

        await coordinator.async_activate_intensive("unit_1")

        assert coordinator.optimistic_intensive("unit_1") is True

    async def test_async_activate_intensive_writes_intensive_preset(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}

        await coordinator.async_activate_intensive("unit_1")

        assert client.write_preset_mode_calls == [("unit_1", "intensive")]

    async def test_intensive_write_is_confirmed_when_the_unit_reports_it(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30)}
        client.next_read_state = RoomState(target_level=30, intensive_active=True)

        await coordinator.async_activate_intensive("unit_1")

        assert _confirmation(coordinator, "intensive").status == "confirmed"

    async def test_async_deactivate_intensive_clears_only_the_override(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = {"unit_1": RoomState(target_level=30, intensive_active=True)}
        client.next_read_state = RoomState(target_level=30, intensive_active=False)

        await coordinator.async_deactivate_intensive("unit_1")

        assert client.clear_intensive_calls == ["unit_1"]
        assert client.write_preset_mode_calls == []
        assert coordinator.safe_data["unit_1"].intensive_active is False
        assert _confirmation(coordinator, "intensive").status == "confirmed"

    @pytest.mark.parametrize("command", ["preset", "level_zero", "mode_off"])
    async def test_intensive_clearing_commands_supersede_intensive_and_clear_overlay(
        self, hass: HomeAssistant, command: str
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(operation_mode="manual", target_level=40, intensive_active=True)
        )
        coordinator.write_confirmations.record_pending("unit_1", "intensive", True)
        set_optimistic_intensive(coordinator, "unit_1", True)
        client.next_read_state = RoomState(
            operation_mode="off" if command == "mode_off" else "manual",
            preset_mode="low" if command == "preset" else None,
            target_level=0 if command != "preset" else 20,
            intensive_active=False,
        )

        if command == "preset":
            await coordinator.async_set_preset_mode("unit_1", "low")
        elif command == "level_zero":
            await coordinator.async_set_airflow("unit_1", 0, 0)
        else:
            await coordinator.async_set_operation_mode("unit_1", "off")

        assert coordinator.optimistic_intensive("unit_1") is None
        assert _write_status(coordinator, "intensive") == "superseded"
        assert coordinator.data_health_stale("unit_1") is False


class TestControlSettingWrites:
    async def test_control_setting_keeps_confirmed_value_until_readback(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}
        observed_during_settle: list[int | None] = []
        delays: list[float] = []

        async def _observe_confirmed_state(seconds: float) -> None:
            delays.append(seconds)
            observed_during_settle.append(coordinator.safe_data["unit_1"].humidity_starting_point)

        client.next_read_state = RoomState(humidity_starting_point=70)
        with patch(_SLEEP, side_effect=_observe_confirmed_state):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

        assert observed_during_settle == [50]
        # The shorter mode-write delay was measured on mode writes only (HW-2).
        assert delays == [CONTROL_SETTING_SETTLE_SECONDS]
        assert coordinator.safe_data["unit_1"].humidity_starting_point == 70
        assert _confirmation(coordinator, _HUMIDITY_START_WRITE).status == "confirmed"
        assert client.write_control_setting_calls == [("unit_1", "humidity_starting_point", 70)]

    def test_write_confirmation_ignores_values_from_before_the_write(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])
        started_at = dt_util.utcnow()
        before_write = _control_settings_read_at(started_at - timedelta(seconds=1))
        coordinator.write_confirmations.by_room["unit_1"] = {
            _HUMIDITY_START_WRITE: WriteConfirmation(
                expected_value=70, started_at=started_at, baseline=before_write[0][1]
            )
        }
        state = RoomState(humidity_starting_point=70, group_read_health=before_write)

        confirm_pending_writes(coordinator, {"unit_1": state})

        confirmation = _confirmation(coordinator, _HUMIDITY_START_WRITE)
        assert confirmation.status == "pending"
        assert confirmation.actual_value is None

        state = replace(
            state,
            group_read_health=_control_settings_read_at(started_at + timedelta(seconds=1)),
        )
        confirm_pending_writes(coordinator, {"unit_1": state})

        assert _confirmation(coordinator, _HUMIDITY_START_WRITE).status == "confirmed"

    def test_confirmed_write_is_not_downgraded_after_value_changes(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])
        started_at = dt_util.utcnow()
        coordinator.write_confirmations.by_room["unit_1"] = {
            _HUMIDITY_START_WRITE: WriteConfirmation(
                expected_value=70,
                started_at=started_at,
                status=WriteStatus.CONFIRMED,
                actual_value=70,
            )
        }
        state = RoomState(
            humidity_starting_point=60,
            group_read_health=_control_settings_read_at(started_at + timedelta(seconds=5)),
        )

        confirm_pending_writes(coordinator, {"unit_1": state})

        confirmation = _confirmation(coordinator, _HUMIDITY_START_WRITE)
        assert confirmation.status == "confirmed"
        assert confirmation.actual_value == 70

    def test_pending_write_without_readback_turns_unconfirmed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}
        now = dt_util.utcnow()
        coordinator.write_confirmations.by_room["unit_1"] = {
            _HUMIDITY_START_WRITE: WriteConfirmation(expected_value=70, started_at=now)
        }

        assert coordinator.data_health_stale("unit_1") is False

        coordinator.write_confirmations.by_room["unit_1"][_HUMIDITY_START_WRITE] = (
            WriteConfirmation(
                expected_value=70,
                started_at=now - timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS + 1),
            )
        )

        assert _write_status(coordinator, _HUMIDITY_START_WRITE) == "unconfirmed"
        assert coordinator.data_health_stale("unit_1") is True

    async def test_control_setting_keeps_confirmed_value_when_refresh_fails(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}

        with patch.object(client, "read_room", new=_failing("confirmation failed")):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

        assert coordinator.safe_data["unit_1"].humidity_starting_point == 50
        assert _confirmation(coordinator, _HUMIDITY_START_WRITE).status == "unconfirmed"

    async def test_failed_control_setting_is_counted_once(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        diagnostics = await CumulativeDiagnostics.async_create(hass, "write-issue")
        coordinator.cumulative_diagnostics = diagnostics
        coordinator.data = {"unit_1": RoomState(humidity_starting_point=50)}

        try:
            with (
                patch.object(client, "write_control_setting", new=_failing("write failed")),
                pytest.raises(HomeAssistantError) as err,
            ):
                await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

            assert err.value.translation_key == "write_failed"
            snapshot = diagnostics.diagnostics()
            assert snapshot["write_issues"] == {
                "unit_1": {"send_failure": {_HUMIDITY_START_WRITE: 1}}
            }
        finally:
            await coordinator.async_shutdown()

    async def test_control_setting_publishes_the_actual_written_step(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_min_level=10)}
        observed_during_settle: list[int | None] = []

        async def _observe(_seconds: float) -> None:
            observed_during_settle.append(coordinator.safe_data["unit_1"].humidity_min_level)

        # The client rounds 15 onto the 10-step grid.
        client.next_read_state = RoomState(humidity_min_level=20)
        with (
            patch.object(client, "write_control_setting", new=AsyncMock(return_value=20)),
            patch(_SLEEP, side_effect=_observe),
        ):
            await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 15)

        assert observed_during_settle == [10]
        assert coordinator.safe_data["unit_1"].humidity_min_level == 20

    @pytest.mark.parametrize(
        ("state", "setting_key", "value"),
        [
            (RoomState(humidity_max_level=50), "humidity_min_level", 60),
            (RoomState(humidity_min_level=50), "humidity_max_level", 40),
        ],
        ids=("minimum-above-maximum", "maximum-below-minimum"),
    )
    async def test_an_inverted_level_range_is_refused(
        self, hass: HomeAssistant, state: RoomState, setting_key: str, value: int
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": state}

        with pytest.raises(ServiceValidationError) as err:
            await coordinator.async_set_control_setting("unit_1", setting_key, value)

        assert err.value.translation_key == "control_level_range"
        assert client.write_control_setting_calls == []

    async def test_levels_are_compared_after_rounding_to_the_register_step(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_max_level=50)}

        await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 54)

        assert client.write_control_setting_calls == [("unit_1", "humidity_min_level", 54)]

    @pytest.mark.parametrize("family", ["humidity", "co2"])
    @pytest.mark.parametrize("minimum_first", [False, True], ids=("maximum-first", "minimum-first"))
    async def test_concurrent_setting_writes_cannot_invert_the_range(
        self,
        hass: HomeAssistant,
        family: str,
        minimum_first: bool,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        min_key, max_key = f"{family}_min_level", f"{family}_max_level"
        client.next_read_state = _control_level_state(family, 10, 100)
        coordinator.data = {"unit_1": client.next_read_state}

        async def _yielding_write(room: RoomConfig, setting_key: str, value: int) -> int:
            await asyncio.sleep(0)
            client.write_control_setting_calls.append((room.key, setting_key, value))
            client.next_read_state = _set_control_level(client.next_read_state, setting_key, value)
            return value

        writes = [(min_key, 80), (max_key, 20)]
        if not minimum_first:
            writes.reverse()
        with patch.object(client, "write_control_setting", new=_yielding_write):
            results = await asyncio.wait_for(
                asyncio.gather(
                    *(
                        coordinator.async_set_control_setting("unit_1", key, value)
                        for key, value in writes
                    ),
                    return_exceptions=True,
                ),
                5,
            )

        assert results[0] is None
        assert isinstance(results[1], ServiceValidationError)
        assert results[1].translation_key == "control_level_range"
        assert client.write_control_setting_calls == [("unit_1", *writes[0])]
        state = coordinator.safe_data["unit_1"]
        minimum, maximum = _control_level_range(state, family)
        assert minimum is not None and maximum is not None
        assert minimum <= maximum

    @pytest.mark.parametrize("family", ["humidity", "co2"])
    @pytest.mark.parametrize("minimum_first", [False, True], ids=("maximum-first", "minimum-first"))
    async def test_unconfirmed_setting_is_used_when_the_readback_fails(
        self,
        hass: HomeAssistant,
        family: str,
        minimum_first: bool,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        min_key, max_key = f"{family}_min_level", f"{family}_max_level"
        coordinator.data = {"unit_1": _control_level_state(family, 10, 100)}
        writes = [(min_key, 80), (max_key, 20)]
        if not minimum_first:
            writes.reverse()

        with patch.object(client, "read_room", new=_failing("readback failed")):
            await coordinator.async_set_control_setting("unit_1", *writes[0])
            with pytest.raises(ServiceValidationError) as err:
                await coordinator.async_set_control_setting("unit_1", *writes[1])

        assert err.value.translation_key == "control_level_range"
        assert client.write_control_setting_calls == [("unit_1", *writes[0])]

    async def test_mismatched_setting_readback_is_used_instead_of_the_requested_value(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = {"unit_1": RoomState(humidity_min_level=10, humidity_max_level=100)}
        client.next_read_state = RoomState(humidity_min_level=30, humidity_max_level=100)

        await coordinator.async_set_control_setting("unit_1", "humidity_min_level", 80)
        client.next_read_state = RoomState(humidity_min_level=30, humidity_max_level=40)
        await coordinator.async_set_control_setting("unit_1", "humidity_max_level", 40)

        assert client.write_control_setting_calls == [
            ("unit_1", "humidity_min_level", 80),
            ("unit_1", "humidity_max_level", 40),
        ]

    async def test_failed_control_setting_during_read_pause_reschedules_without_flow_uncertainty(
        self,
        hass: HomeAssistant,
        clock: SimpleNamespace,
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = _fresh(RoomState(operation_mode="manual", target_level=40))
        control_job = next(job for job in coordinator.poll_jobs if job.key == "control_settings")
        control_job.next_due = clock.now + 300.0
        unattempted_read = RoomRead(coordinator.data["unit_1"], ReadJobOutcome())

        with (
            patch.object(client, "write_control_setting", new=_failing("write refused")),
            patch.object(client, "read_room", new=AsyncMock(return_value=unattempted_read)),
            pytest.raises(HomeAssistantError) as err,
        ):
            await coordinator.async_set_control_setting("unit_1", "humidity_starting_point", 70)

        assert err.value.translation_key == "write_failed"
        assert coordinator.flow_write_uncertain("unit_1") is False
        assert control_job.next_due == pytest.approx(clock.now + TRANSPORT_READ_RECOVERY_SECONDS)

    async def test_unknown_control_setting_key_surfaces_write_failed(
        self,
        hass: HomeAssistant,
    ) -> None:
        coordinator, _ = _build_coordinator(hass, [_UNIT_F])

        with pytest.raises(HomeAssistantError) as err:
            await coordinator.async_set_control_setting("unit_1", "unknown_setting", 50)

        assert err.value.translation_key == "write_failed"
        confirmation = _confirmation(coordinator, "control_setting:unknown_setting")
        assert confirmation.status == "failed"
        assert confirmation.expected_value == 50


class TestStaleIntensiveRegisters:
    """A mode write zeroes intensive registers left behind by an expired override."""

    _ALL_FRESH: Final = ("flow", "flow_control", "intensive")

    @staticmethod
    def _state(intensive_active: bool | None, *groups: str) -> dict[str, RoomState]:
        state = RoomState(
            operation_mode="manual", target_level=40, intensive_active=intensive_active
        )
        return {"unit_1": _with_fresh_read_groups(state, *groups)}

    def _after_expired_override(
        self, coordinator: MeltemDataUpdateCoordinator, intensive_now: bool | None = False
    ) -> None:
        confirm_pending_writes(coordinator, self._state(True, *self._ALL_FRESH))
        coordinator.data = self._state(intensive_now, *self._ALL_FRESH)
        confirm_pending_writes(coordinator, coordinator.data)

    async def test_first_mode_write_after_an_expired_override_clears_it_once(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        self._after_expired_override(coordinator)
        client.next_read_state = RoomState(operation_mode="humidity_control")

        await coordinator.async_set_operation_mode("unit_1", "humidity_control")
        await coordinator.async_set_operation_mode("unit_1", "humidity_control")

        assert client.clear_intensive_flags == [True, False]
        assert coordinator.room_runtime("unit_1").intensive_registers_set is False

    async def test_first_mode_write_after_startup_clears_unknown_registers_once(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.data = self._state(False, *self._ALL_FRESH)
        client.next_read_state = RoomState(operation_mode="humidity_control")

        await coordinator.async_set_operation_mode("unit_1", "humidity_control")
        await coordinator.async_set_operation_mode("unit_1", "humidity_control")

        assert client.clear_intensive_flags == [True, False]
        assert coordinator.room_runtime("unit_1").intensive_registers_set is False

    async def test_mode_write_keeps_an_intensive_start_awaiting_confirmation(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        self._after_expired_override(coordinator)
        # The readback right after the start does not report the override yet.
        client.next_read_state = RoomState(operation_mode="manual", intensive_active=False)
        await coordinator.async_activate_intensive("unit_1")
        assert coordinator.optimistic_intensive("unit_1") is True

        await coordinator.async_set_operation_mode("unit_1", "humidity_control")

        assert client.write_operating_mode_calls == [("unit_1", "humidity_control")]
        assert client.clear_intensive_flags == [False]
        assert coordinator.room_runtime("unit_1").intensive_registers_set is True

    @pytest.mark.parametrize(
        ("seen", "intensive_now", "groups"),
        [
            pytest.param(False, False, _ALL_FRESH, id="never-seen"),
            pytest.param(True, True, _ALL_FRESH, id="still-running"),
            pytest.param(True, None, _ALL_FRESH, id="unknown"),
            pytest.param(True, False, ("flow", "flow_control"), id="status-not-fresh"),
        ],
    )
    async def test_sensor_mode_keeps_the_registers_otherwise(
        self,
        hass: HomeAssistant,
        seen: bool,
        intensive_now: bool | None,
        groups: tuple[str, ...],
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        coordinator.room_runtime("unit_1").intensive_registers_set = seen
        coordinator.data = self._state(intensive_now, *groups)
        client.next_read_state = RoomState(operation_mode="humidity_control")

        await coordinator.async_set_operation_mode("unit_1", "humidity_control")

        assert client.write_operating_mode_calls == [("unit_1", "humidity_control")]
        assert client.clear_intensive_flags == [False]
        assert coordinator.room_runtime("unit_1").intensive_registers_set is seen

    async def test_airflow_writes_clear_an_expired_override(self, hass: HomeAssistant) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1, _UNIT_2])
        self._after_expired_override(coordinator)
        coordinator.data = {
            **coordinator.data,
            "unit_2": _with_fresh_read_groups(
                RoomState(operation_mode="manual", target_level=40, intensive_active=False),
                *self._ALL_FRESH,
            ),
        }
        coordinator.room_runtime("unit_2").intensive_registers_set = True

        await coordinator.async_set_airflow("unit_1", 50, 50)
        await coordinator.async_set_airflow("unit_2", 60, 40)

        assert client.write_level_calls == [("unit_1", 50)]
        assert client.write_unbalanced_calls == [("unit_2", 60, 40)]
        assert client.clear_intensive_flags == [True, True]

    async def test_switching_off_needs_no_extra_clear(self, hass: HomeAssistant) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        self._after_expired_override(coordinator)

        await coordinator.async_set_airflow("unit_1", 0, 0)

        assert client.write_level_calls == [("unit_1", 0)]
        assert client.clear_intensive_flags == [False]
        assert coordinator.room_runtime("unit_1").intensive_registers_set is False

    async def test_write_controller_optional_hooks_and_ordering_edge_branches(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.modbus_helpers import (
            MeltemUnsupportedSettingError,
        )

        coordinator, client = _build_coordinator(hass, [_UNIT_F])
        writes = coordinator._writes

        # 1) async_set_device_setting with both optional device-setting hooks unset.
        writes._on_device_setting_written = None
        writes._on_device_setting_unsupported = None
        assert await writes.async_set_device_setting("unit_1", "intensive_airflow", 70) == 70
        with (
            patch.object(
                client,
                "write_device_setting",
                AsyncMock(side_effect=MeltemUnsupportedSettingError("unsupported")),
            ),
            pytest.raises(HomeAssistantError),
        ):
            await writes.async_set_device_setting("unit_1", "intensive_airflow", 70)

        # 2) async_order_unit_settings_keys keeps min before max when no swap is needed,
        #    and _current_pair_max / _exit_program_fallback_airflow tolerate unset lookup callback.
        writes._device_setting_value = None
        ordered = await writes.async_order_unit_settings_keys(
            _UNIT_F,
            {"humidity_min_level": 20, "humidity_max_level": 60},
        )
        assert ordered == ["humidity_min_level", "humidity_max_level"]
        assert (
            writes._current_pair_max("unit_1", RoomState(), "temperature_program_max_supply_temp")
            is None
        )
        assert writes._exit_program_fallback_airflow("unit_1") == 30

        # 3) _async_send_write_locked handles a room key missing from _runtimes cleanly.
        writes._runtimes = {}
        async with coordinator._gateway_lock:
            await writes._async_send_write_locked(
                _UNIT_F,
                "airflow_levels",
                (40, 40),
                client.write_level,
                _UNIT_F,
                40,
            )


class TestPresetOptimisticLevelsOverlay:
    """Verify optimistic target airflow overlays for preset and intensive writes."""

    async def test_preset_write_exposes_synced_target_until_measured_flow_ramps_up(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode="low",
                supply_air_flow=10,
                extract_air_flow=10,
            )
        )
        # Seed synced keypad_medium_airflow = 30 m³/h.
        coordinator._writes._device_setting_value = lambda _key, setting: (
            30 if setting == "keypad_medium_airflow" else None
        )
        # Gateway readback confirms preset_mode="medium", while fans are still physically at 10 m³/h.
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            supply_air_flow=10,
            extract_air_flow=10,
        )

        await coordinator.async_set_preset_mode("unit_1", "medium")

        assert coordinator.effective_levels("unit_1") == (30, 30)
        assert coordinator.level_source("unit_1") == "target"
        assert coordinator.safe_data["unit_1"].supply_air_flow == 10

        # External override suppresses the preset target overlay cleanly.
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="medium",
                    external_override_active=True,
                    supply_air_flow=60,
                    extract_air_flow=60,
                ),
                "flow",
                "flow_control",
            )
        }
        assert coordinator.effective_levels("unit_1") == (60, 60)

        # Fresh post-write flow poll with missing flows keeps overlay active; reaching 30/30 settles it.
        empty_flow_state = _with_fresh_read_groups(
            RoomState(
                operation_mode="manual",
                preset_mode="medium",
                supply_air_flow=None,
                extract_air_flow=None,
            ),
            "flow",
            "flow_control",
        )
        coordinator.data = {"unit_1": empty_flow_state}
        assert coordinator._writes.confirm_pending_writes(coordinator.safe_data) is False
        assert "unit_1" in coordinator._writes.preset_levels_overlay

        ramped_state = _with_fresh_read_groups(
            RoomState(
                operation_mode="manual",
                preset_mode="medium",
                supply_air_flow=30,
                extract_air_flow=30,
            ),
            "flow",
            "flow_control",
        )
        coordinator.data = {"unit_1": ramped_state}
        assert coordinator._writes.confirm_pending_writes(coordinator.safe_data) is True
        assert "unit_1" not in coordinator._writes.preset_levels_overlay
        assert coordinator.effective_levels("unit_1") == (30, 30)

    async def test_intensive_activate_deactivate_and_clear_edge_cases(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        synced: dict[str, int] = {
            "keypad_medium_airflow": 30,
            "intensive_airflow": 80,
        }
        coordinator._writes._device_setting_value = lambda _key, setting: synced.get(setting)
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                preset_mode="medium",
                intensive_active=False,
                supply_air_flow=30,
                extract_air_flow=30,
            )
        )
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=True,
            supply_air_flow=30,
            extract_air_flow=30,
        )

        # Activating intensive immediately shows 80/80 target while measured flow is still 30.
        await coordinator.async_activate_intensive("unit_1")
        assert coordinator.effective_levels("unit_1") == (80, 80)
        assert coordinator.level_source("unit_1") == "target"

        # Deactivating intensive with base preset "medium" immediately shows 30/30 target while spinning down.
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            supply_air_flow=80,
            extract_air_flow=80,
        )
        await coordinator.async_deactivate_intensive("unit_1")
        assert coordinator.effective_levels("unit_1") == (30, 30)

        # Deactivating intensive when base preset has no synced value clears the overlay.
        synced.pop("keypad_medium_airflow")
        await coordinator.async_deactivate_intensive("unit_1")
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

        # Unknown preset key & unset lookup callback return None safely.
        assert coordinator._writes._cached_preset_levels(_UNIT_1, "unknown_preset") is None
        coordinator._writes._device_setting_value = None
        assert coordinator._writes._cached_preset_levels(_UNIT_1, "medium") is None

        # Failed and cancelled preset writes clear any active preset_levels_overlay.
        coordinator._writes.preset_levels_overlay.set("unit_1", (30, 30))
        with (
            patch.object(
                client, "write_preset_mode", AsyncMock(side_effect=HomeAssistantError("err"))
            ),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

        coordinator._writes.preset_levels_overlay.set("unit_1", (30, 30))
        with (
            patch.object(
                client, "write_preset_mode", AsyncMock(side_effect=asyncio.CancelledError)
            ),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

    @pytest.mark.parametrize("via_preset", [False, True], ids=["switch", "preset_mode"])
    async def test_atomic_overlay_notification_preserves_fan_last_on_percentage(
        self, hass: HomeAssistant, via_preset: bool
    ) -> None:
        from custom_components.meltem_ventilation.fan import MeltemDirectionalFanEntity

        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator._writes._device_setting_value = lambda _key, setting: (
            80 if setting == "intensive_airflow" else None
        )
        coordinator.data = _fresh(
            RoomState(
                operation_mode="manual",
                target_level=30,
                balanced_target_readback=30,
                intensive_active=False,
                supply_air_flow=30,
                extract_air_flow=30,
            )
        )
        fan = MeltemDirectionalFanEntity(coordinator, _UNIT_1, DIRECTION_SUPPLY)
        with patch.object(fan, "async_write_ha_state"):
            fan._handle_coordinator_update()
            assert fan._last_on_percentage == 30

            # Capture every intermediate notification observed by listeners during the write.
            observed: list[tuple[tuple[int | None, int | None], bool | None, str | None]] = []

            def _record() -> None:
                fan._handle_coordinator_update()
                observed.append(
                    (
                        coordinator.effective_levels("unit_1"),
                        coordinator.optimistic_intensive("unit_1"),
                        coordinator.optimistic_preset_mode("unit_1"),
                    )
                )

            unsub = coordinator.async_add_listener(_record)
            client.next_read_state = RoomState(
                operation_mode="manual",
                target_level=30,
                balanced_target_readback=30,
                intensive_active=True,
                supply_air_flow=30,
                extract_air_flow=30,
            )
            try:
                if via_preset:
                    await coordinator.async_set_preset_mode("unit_1", "intensive")
                else:
                    await coordinator.async_activate_intensive("unit_1")
            finally:
                unsub()

        # First notification after write must never expose torn state (80 target without overlay).
        assert observed
        first_levels, first_opt_int, first_opt_preset = observed[0]
        assert first_levels == (80, 80)
        if via_preset:
            assert first_opt_preset == "intensive"
        else:
            assert first_opt_int is True
        assert fan._last_on_percentage == 30

    @pytest.mark.parametrize(
        "base_state",
        [
            pytest.param(
                RoomState(
                    operation_mode="manual",
                    target_level=30,
                    balanced_target_readback=30,
                    intensive_active=False,
                    supply_air_flow=30,
                    extract_air_flow=30,
                ),
                id="manual",
            ),
            pytest.param(
                RoomState(
                    operation_mode="unbalanced",
                    target_level=60,
                    extract_target_level=20,
                    intensive_active=False,
                    supply_air_flow=60,
                    extract_air_flow=20,
                ),
                id="unbalanced",
            ),
            pytest.param(
                RoomState(
                    operation_mode="off",
                    target_level=0,
                    intensive_active=False,
                    supply_air_flow=0,
                    extract_air_flow=0,
                ),
                id="off",
            ),
        ],
    )
    async def test_intensive_from_manual_unbalanced_off_hands_off_seamlessly_to_measured(
        self, hass: HomeAssistant, base_state: RoomState
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        coordinator._writes._device_setting_value = lambda _key, setting: (
            80 if setting == "intensive_airflow" else None
        )
        coordinator.data = _fresh(base_state)
        client.next_read_state = replace(base_state, intensive_active=True)

        await coordinator.async_activate_intensive("unit_1")
        assert coordinator.effective_levels("unit_1") == (80, 80)
        assert coordinator.level_source("unit_1") == "target"

        # Once physical airflow reaches 80/80, preset_levels_overlay settles seamlessly into
        # the synced intensive target (80/80) — and falls back to measured 80/80 when unsynced —
        # without ever snapping back to 30/30, 60/20, or 0/0.
        ramped = _with_fresh_read_groups(
            replace(base_state, intensive_active=True, supply_air_flow=80, extract_air_flow=80),
            "flow",
            "flow_control",
            "intensive",
        )
        coordinator.data = {"unit_1": ramped}
        assert coordinator._writes.confirm_pending_writes(coordinator.safe_data) is True
        assert "unit_1" not in coordinator._writes.preset_levels_overlay
        assert coordinator.effective_levels("unit_1") == (80, 80)
        assert coordinator.level_source("unit_1") == "target"

        coordinator._writes._device_setting_value = lambda _key, _setting: None
        assert coordinator.effective_levels("unit_1") == (80, 80)
        assert coordinator.level_source("unit_1") == "measured"

    async def test_contradicting_fresh_reads_invalidate_preset_levels_overlay(
        self, hass: HomeAssistant
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        synced = {"keypad_medium_airflow": 30, "intensive_airflow": 80}
        coordinator._writes._device_setting_value = lambda _key, setting: synced.get(setting)

        # 1) Keypad/app switches unit off after preset_mode="medium" -> cleared via confirm_pending_writes.
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="low",
                    intensive_active=False,
                    supply_air_flow=10,
                    extract_air_flow=10,
                ),
                "flow",
                "flow_control",
                "intensive",
            )
        }
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            supply_air_flow=10,
            extract_air_flow=10,
        )
        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert coordinator.effective_levels("unit_1") == (30, 30)

        turned_off = _with_fresh_read_groups(
            RoomState(
                operation_mode="off",
                preset_mode=None,
                target_level=0,
                intensive_active=False,
                supply_air_flow=10,
                extract_air_flow=10,
            ),
            "flow",
            "flow_control",
            "intensive",
        )
        coordinator.data = {"unit_1": turned_off}
        assert coordinator._writes.confirm_pending_writes(coordinator.safe_data) is True
        assert "unit_1" not in coordinator._writes.preset_levels_overlay
        assert coordinator.effective_levels("unit_1") == (0, 0)

        # 2) Write mismatch on preset_mode="medium" (readback reports "low") -> cleared immediately.
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="low",
            intensive_active=False,
            supply_air_flow=10,
            extract_air_flow=10,
        )
        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" not in coordinator._writes.preset_levels_overlay
        assert coordinator.effective_levels("unit_1") == (10, 10)

        # 3) External keypad cancels intensive before flow reaches 80 -> resolve_levels clears overlay.
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    target_level=30,
                    balanced_target_readback=30,
                    intensive_active=False,
                    supply_air_flow=30,
                    extract_air_flow=30,
                ),
                "flow",
                "flow_control",
                "intensive",
            )
        }
        client.next_read_state = RoomState(
            operation_mode="manual",
            target_level=30,
            balanced_target_readback=30,
            intensive_active=True,
            supply_air_flow=30,
            extract_air_flow=30,
        )
        await coordinator.async_activate_intensive("unit_1")
        assert coordinator.effective_levels("unit_1") == (80, 80)

        cancelled_on_keypad = _with_fresh_read_groups(
            RoomState(
                operation_mode="manual",
                target_level=30,
                balanced_target_readback=30,
                intensive_active=False,
                supply_air_flow=45,
                extract_air_flow=45,
            ),
            "flow",
            "flow_control",
            "intensive",
        )
        coordinator.data = {"unit_1": cancelled_on_keypad}
        # Pure getter hides the contradicted overlay without mutating internal state;
        # confirm_pending_writes reconciles and drops the overlay entry explicitly.
        assert coordinator.effective_levels("unit_1") == (30, 30)
        assert "unit_1" in coordinator._writes.preset_levels_overlay
        assert coordinator._writes.confirm_pending_writes(coordinator.safe_data) is True
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

    @pytest.mark.parametrize(
        ("preset_mode", "fresh_fc", "expect_overlay", "expected_levels"),
        [
            pytest.param("low", True, True, (20, 20), id="low-fresh"),
            pytest.param("medium", True, True, (40, 40), id="medium-fresh"),
            pytest.param("high", True, True, (65, 65), id="high-fresh"),
            pytest.param("supply_only", True, False, (50, 0), id="supply-only-no-overlay"),
            pytest.param("extract_only", True, False, (0, 50), id="extract-only-no-overlay"),
            pytest.param("intensive", True, False, (80, 80), id="intensive-preset-no-overlay"),
            pytest.param("medium", False, False, (40, 40), id="stale-flow-control-no-overlay"),
        ],
    )
    async def test_deactivate_intensive_overlay_rules(
        self,
        hass: HomeAssistant,
        preset_mode: str,
        fresh_fc: bool,
        expect_overlay: bool,
        expected_levels: tuple[int, int],
    ) -> None:
        coordinator, client = _build_coordinator(hass, [_UNIT_1])
        synced = {
            "keypad_low_airflow": 20,
            "keypad_medium_airflow": 40,
            "keypad_high_airflow": 65,
            "intensive_airflow": 80,
            "cross_air_supply_mode_supply_airflow": 70,
            "cross_air_supply_mode_extract_airflow": 0,
            "cross_air_extract_mode_supply_airflow": 0,
            "cross_air_extract_mode_extract_airflow": 70,
        }
        coordinator._writes._device_setting_value = lambda _key, setting: synced.get(setting)

        op_mode = "unbalanced" if preset_mode in ("supply_only", "extract_only") else "manual"
        target_sup = (
            50 if preset_mode == "supply_only" else (0 if preset_mode == "extract_only" else None)
        )
        target_ext = (
            50 if preset_mode == "extract_only" else (0 if preset_mode == "supply_only" else None)
        )
        base = RoomState(
            operation_mode=op_mode,
            preset_mode=preset_mode,
            target_level=target_sup,
            extract_target_level=target_ext,
            intensive_active=True,
            supply_air_flow=80,
            extract_air_flow=80,
        )
        groups = ("flow", "flow_control", "intensive") if fresh_fc else ("flow", "intensive")
        coordinator.data = {"unit_1": _with_fresh_read_groups(base, *groups)}
        client.next_read_state = replace(base, intensive_active=False)

        await coordinator.async_deactivate_intensive("unit_1")

        assert ("unit_1" in coordinator._writes.preset_levels_overlay) is expect_overlay
        assert coordinator.effective_levels("unit_1") == expected_levels

    async def test_synced_preset_target_persists_beyond_overlay_expiry_while_measured_lags(
        self, hass: HomeAssistant
    ) -> None:
        """Confirmed quick modes keep synced NVM targets even if 41020/41021 lags minutes."""
        coordinator, _client = _build_coordinator(hass, [_UNIT_1])
        synced = {"keypad_high_airflow": 50, "intensive_airflow": 80}
        coordinator._writes._device_setting_value = lambda _key, setting: synced.get(setting)

        # No active overlay (expired or external keypad/app switch): preset HIGH confirmed,
        # while measured airflow 41020/41021 still lags at 80/80 from prior intensive.
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="high",
                    intensive_active=False,
                    supply_air_flow=80,
                    extract_air_flow=80,
                ),
                "flow",
                "flow_control",
                "intensive",
            )
        }
        assert coordinator.effective_levels("unit_1") == (50, 50)
        assert coordinator.level_source("unit_1") == "target"

        # Without synced NVM tag, falls back cleanly to measured airflow.
        synced.clear()
        assert coordinator.effective_levels("unit_1") == (80, 80)
        assert coordinator.level_source("unit_1") == "measured"

    async def test_series_s_clamping_ttl_expiry_and_base_write_clearing(
        self, hass: HomeAssistant
    ) -> None:
        from pytest_homeassistant.common import async_fire_time_changed

        from custom_components.meltem_ventilation.const import TARGET_OPTIMISTIC_SECONDS

        room_s = replace(_UNIT_1, profile="s_plain")
        coordinator, client = _build_coordinator(hass, [room_s])
        coordinator._writes._device_setting_value = lambda _key, setting: (
            100
            if setting == "intensive_airflow"
            else (30 if setting == "keypad_medium_airflow" else None)
        )
        coordinator.data = {
            "unit_1": _with_fresh_read_groups(
                RoomState(
                    operation_mode="manual",
                    preset_mode="low",
                    intensive_active=False,
                    supply_air_flow=20,
                    extract_air_flow=20,
                ),
                "flow",
                "flow_control",
                "intensive",
            )
        }
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="low",
            intensive_active=True,
            supply_air_flow=20,
            extract_air_flow=20,
        )

        # Series S clamps 100 m³/h to its 97 m³/h profile max.
        await coordinator.async_activate_intensive("unit_1")
        assert coordinator.effective_levels("unit_1") == (97, 97)

        # TTL expiry drops both preset_levels_overlay and its stored expectation.
        async_fire_time_changed(
            hass, dt_util.utcnow() + timedelta(seconds=TARGET_OPTIMISTIC_SECONDS + 1)
        )
        await hass.async_block_till_done()
        assert "unit_1" not in coordinator._writes.preset_levels_overlay
        assert "unit_1" not in coordinator._writes._preset_levels_expectation

        # BASE_MODE_WRITES (airflow_levels / operation_mode), WRITE_KEY_TIME_PROGRAM, and
        # _mark_flow_write_uncertain all clear an active preset_levels_overlay.
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            supply_air_flow=20,
            extract_air_flow=20,
        )
        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" in coordinator._writes.preset_levels_overlay
        await coordinator.async_set_airflow("unit_1", 45, 45)
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" in coordinator._writes.preset_levels_overlay
        client.next_read_state = RoomState(
            operation_mode="off",
            target_level=0,
            intensive_active=False,
            supply_air_flow=20,
            extract_air_flow=20,
        )
        await coordinator.async_set_operation_mode("unit_1", "off")
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            supply_air_flow=20,
            extract_air_flow=20,
        )
        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" in coordinator._writes.preset_levels_overlay
        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            time_program_active=True,
            intensive_active=False,
            supply_air_flow=20,
            extract_air_flow=20,
        )
        await coordinator.async_set_time_program("unit_1", True, verify_non_empty=False)
        assert "unit_1" not in coordinator._writes.preset_levels_overlay

        client.next_read_state = RoomState(
            operation_mode="manual",
            preset_mode="medium",
            intensive_active=False,
            supply_air_flow=20,
            extract_air_flow=20,
        )
        await coordinator.async_set_preset_mode("unit_1", "medium")
        assert "unit_1" in coordinator._writes.preset_levels_overlay
        coordinator._writes._mark_flow_write_uncertain(
            "unit_1", coordinator.safe_data["unit_1"].read_health_for("flow_control")
        )
        assert "unit_1" not in coordinator._writes.preset_levels_overlay
        assert "unit_1" not in coordinator._writes._preset_levels_expectation
