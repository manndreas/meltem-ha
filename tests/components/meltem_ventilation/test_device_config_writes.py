"""Tests for device-setting writes, 41126 sticky-latch clearing, app programs, levels, and self-test."""

from __future__ import annotations

import asyncio
from dataclasses import replace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, ServiceValidationError
from homeassistant.helpers.storage import Store
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    DEVICE_SETTING_WRITE_PREFIX,
    DIRECTION_SUPPLY,
    DOMAIN,
    LEVEL_SOURCE_MEASURED,
    OPERATION_MODE_INACTIVE,
    OPERATION_MODE_INTERVAL,
    OPERATION_MODE_MANUAL,
    OPERATION_MODE_NIGHT_VENTILATION,
    OPERATION_MODE_TEMPERATURE_PROGRAM,
    WRITE_KEY_TIME_PROGRAM,
    PresetMode,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.device_config_store import DeviceConfigStore
from custom_components.meltem_ventilation.levels import plan_direction_write
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    MeltemUnsupportedSettingError,
)
from custom_components.meltem_ventilation.models import (
    RoomConfig,
    RoomState,
    ScheduleSwitchPoint,
)
from custom_components.meltem_ventilation.self_test import SelfTestRunner
from custom_components.meltem_ventilation.write_confirmation import WriteConfirmations

from .common import FakeCoordinatorClient, with_fresh_read_groups
from .test_self_test import FakeClock, FakeCoordinator, _healthy_state, _make_runner

_PLAIN = RoomConfig(key="unit_1", name="Living", profile="ii_plain", slave=2)
_VOC = RoomConfig(key="unit_voc", name="Bath", profile="ii_fc_voc", slave=3)


def _build(
    hass: HomeAssistant, *rooms: RoomConfig
) -> tuple[MeltemDataUpdateCoordinator, FakeCoordinatorClient, DeviceConfigStore]:
    entry = MockConfigEntry(domain=DOMAIN, title="Meltem", version=2, source="user")
    entry.add_to_hass(hass)
    client = FakeCoordinatorClient(
        allow_writes=True,
        allow_optional_reads=True,
        fresh_read_groups=("flow", "flow_control", "intensive", "control_settings"),
    )
    raw_store = MagicMock(spec=Store)
    raw_store.async_save = AsyncMock()
    raw_store.async_delay_save = MagicMock()
    dev_store = DeviceConfigStore(raw_store, None)
    room_list = list(rooms) or [_PLAIN, _VOC]
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=room_list,
        max_requests_per_second=100.0,
        device_config_store=dev_store,
    )
    coordinator.data = {
        room.key: with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode=OPERATION_MODE_MANUAL,
                intensive_active=False,
                time_program_active=False,
                humidity_min_level=20,
                humidity_max_level=60,
                co2_min_level=20,
                co2_max_level=70,
            ),
            "flow",
            "flow_control",
            "intensive",
            "control_settings",
        )
        for room in room_list
    }
    coordinator.last_update_success = True
    return coordinator, client, dev_store


class TestWriteConfirmationsDeviceSettings:
    def test_confirm_device_setting_handles_float_bool_mismatch_and_skips_poll_confirm(
        self,
    ) -> None:
        conf = WriteConfirmations()
        conf.record_pending("unit_1", f"{DEVICE_SETTING_WRITE_PREFIX}standby_close_flaps", True)
        # Poll-based confirm() skips device_setting: prefix cleanly.
        assert (
            conf.confirm({"unit_1": with_fresh_read_groups(RoomState(), "flow_control")}) is False
        )
        # Bool vs int must not match (1 != True for bool setting).
        assert conf.confirm_device_setting("unit_1", "standby_close_flaps", 1) is True
        mismatch_conf = conf.get("unit_1", f"{DEVICE_SETTING_WRITE_PREFIX}standby_close_flaps")
        assert mismatch_conf is not None
        assert mismatch_conf.status == WriteStatus.MISMATCH
        # Unchanged mismatch returns False.
        assert conf.confirm_device_setting("unit_1", "standby_close_flaps", 1) is False
        # Matching True confirms it; subsequent call on final status returns False.
        assert conf.confirm_device_setting("unit_1", "standby_close_flaps", True) is True
        assert conf.confirm_device_setting("unit_1", "standby_close_flaps", True) is False
        assert conf.confirm_device_setting("unit_1", "intensive_airflow", 50) is False

        # Float pending cross-field check for temperature min/max.
        conf.record_pending(
            "unit_voc", f"{DEVICE_SETTING_WRITE_PREFIX}temperature_program_max_supply_temp", 25.5
        )
        assert (
            conf.unconfirmed_device_setting("unit_voc", "temperature_program_max_supply_temp")
            == 25.5
        )
        with pytest.raises(ServiceValidationError):
            conf.check_device_setting_range(
                _VOC,
                "temperature_program_min_supply_temp",
                26.0,
                sibling_value=30.0,
            )
        # Inverted max < pending min also raises.
        conf.record_pending(
            "unit_voc", f"{DEVICE_SETTING_WRITE_PREFIX}temperature_program_min_supply_temp", 20.5
        )
        with pytest.raises(ServiceValidationError):
            conf.check_device_setting_range(
                _VOC,
                "temperature_program_max_supply_temp",
                19.5,
                sibling_value=10.0,
            )
        # Non-range key is ignored cleanly.
        conf.check_device_setting_range(_VOC, "intensive_airflow", 80.0, sibling_value=None)


class TestDeviceSettingAndBatchWrites:
    async def test_single_device_setting_write_and_sibling_on_demand_probe(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, store = _build(hass, _VOC)
        client.device_setting_values[("unit_voc", 82)] = 20.0

        # Sibling Tag 82 is unsynced -> read on demand -> min=25.0 > max=20.0 rejected!
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_device_setting(
                "unit_voc", "temperature_program_min_supply_temp", 25.0
            )
        assert ("unit_voc", 82) in client.device_setting_read_calls
        assert client.device_setting_write_calls == []

        # Valid float write succeeds, confirms, and persists immediately.
        written = await coordinator.async_set_device_setting(
            "unit_voc", "temperature_program_min_supply_temp", 15.5
        )
        assert written == 15.5
        assert store.tag_value("unit_voc", "temperature_program_min_supply_temp") == 15.5
        conf = coordinator.write_confirmations.get(
            "unit_voc", f"{DEVICE_SETTING_WRITE_PREFIX}temperature_program_min_supply_temp"
        )
        assert conf is not None and conf.status == WriteStatus.CONFIRMED

        # Unsupported setting error marks tag unsupported and raises HomeAssistantError.
        with (
            patch.object(
                client,
                "write_device_setting",
                side_effect=MeltemUnsupportedSettingError("0x02"),
            ),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_set_device_setting("unit_voc", "intensive_airflow", 80)
        assert coordinator.device_setting_unsupported("unit_voc", "intensive_airflow") is True

        # CancelledError propagates cleanly.
        with (
            patch.object(client, "write_device_setting", side_effect=asyncio.CancelledError),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_device_setting("unit_voc", "intensive_duration", 20)

        # Generic Modbus error raises HomeAssistantError.
        with (
            patch.object(client, "write_device_setting", side_effect=MeltemModbusError("timeout")),
            pytest.raises(HomeAssistantError),
        ):
            await coordinator.async_set_device_setting("unit_voc", "intensive_duration", 20)

        # Unknown / incompatible profile key raises ServiceValidationError.
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_device_setting("unit_voc", "unknown_key", 10)
        await coordinator.async_shutdown()

    async def test_batch_unit_settings_orders_voc_and_min_max_and_validates_all(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, store = _build(hass, _VOC)
        store.set_tag("unit_voc", "temperature_program_min_supply_temp", 5.0, debounce=False)
        store.set_tag("unit_voc", "temperature_program_max_supply_temp", 15.0, debounce=False)

        assert await coordinator.async_set_unit_settings("unit_voc", {}) == {}

        # Mixed batch: VOC sub-field listed BEFORE two_sensor_voc_enabled=True,
        # temperature range shifting UP (min=20.0 > current_max=15.0 -> max FIRST!),
        # humidity range shifting DOWN (min=10, max=40 -> min FIRST!), plus external input.
        applied = await coordinator.async_set_unit_settings(
            "unit_voc",
            {
                "two_sensor_voc_threshold": 1200,
                "two_sensor_voc_enabled": True,
                "temperature_program_min_supply_temp": 20.0,
                "temperature_program_max_supply_temp": 30.0,
                "humidity_max_level": 40,
                "humidity_min_level": 10,
                "external_input_level": 60,
            },
        )
        assert applied["two_sensor_voc_enabled"] is True
        assert applied["temperature_program_min_supply_temp"] == 20.0
        assert applied["temperature_program_max_supply_temp"] == 30.0
        assert applied["external_input_level"] == 60

        tag_order = [tag_id for _room, tag_id, _val in client.device_setting_write_calls]
        # 151 (voc_enabled) MUST precede 152 (voc_threshold).
        assert tag_order.index(151) < tag_order.index(152)
        # 82 (temp_max) MUST precede 81 (temp_min) because 20.0 > old max 15.0.
        assert tag_order.index(82) < tag_order.index(81)
        # humidity_min_level MUST precede humidity_max_level when lowering.
        ctrl_order = [key for _room, key, _val in client.write_control_setting_calls]
        assert ctrl_order == ["humidity_min_level", "humidity_max_level"]

        # Validation failures reject BEFORE sending any write.
        writes_before = len(client.device_setting_write_calls)
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings(
                "unit_voc",
                {
                    "temperature_program_min_supply_temp": 35.0,
                    "temperature_program_max_supply_temp": 25.0,
                },
            )
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings(
                "unit_voc",
                {"humidity_min_level": 80, "humidity_max_level": 40},
            )
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings("unit_voc", {"not_a_setting": 1})
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings("unit_voc", {"humidity_min_level": True})
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings("unit_voc", {"external_input_level": True})
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings("unit_voc", {"standby_close_flaps": 123})
        # Single-sided batch checks against existing cached/pending values (both min-only and max-only).
        coordinator.write_confirmations.record_pending(
            "unit_voc", "control_setting:humidity_max_level", 50
        )
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings("unit_voc", {"humidity_min_level": 60})
        coordinator.write_confirmations.record_pending(
            "unit_voc",
            f"{DEVICE_SETTING_WRITE_PREFIX}temperature_program_max_supply_temp",
            22.0,
        )
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_unit_settings(
                "unit_voc", {"temperature_program_min_supply_temp": 25.0}
            )
        # Raising humidity range upward orders max_key BEFORE min_key!
        coordinator.write_confirmations.by_room.clear()
        coordinator.data["unit_voc"] = replace(
            coordinator.data["unit_voc"], humidity_min_level=20, humidity_max_level=60
        )
        client.write_control_setting_calls.clear()
        await coordinator.async_set_unit_settings(
            "unit_voc", {"humidity_min_level": 70, "humidity_max_level": 90}
        )
        assert [key for _r, key, _v in client.write_control_setting_calls] == [
            "humidity_max_level",
            "humidity_min_level",
        ]
        # On-demand sibling read failure during single device-setting write degrades gracefully.
        store._rooms.clear()
        with patch.object(
            client, "read_device_setting", side_effect=MeltemModbusError("read fail")
        ):
            val = await coordinator.async_set_device_setting(
                "unit_voc", "temperature_program_max_supply_temp", 28.0
            )
        assert val == 28.0
        # Calling _async_resolve_device_setting_float when callbacks are None returns None.
        coordinator._writes._device_setting_value = None
        coordinator._writes._read_device_setting_now = None
        assert (
            await coordinator._writes._async_resolve_device_setting_float(
                "unit_voc", "temperature_program_min_supply_temp"
            )
            is None
        )
        assert (
            coordinator._writes._current_pair_max(
                "unit_voc", RoomState(), "temperature_program_max_supply_temp"
            )
            is None
        )
        assert len(client.device_setting_write_calls) == writes_before + 1
        await coordinator.async_shutdown()

    async def test_batch_unit_settings_resolves_uncached_temp_max_before_ordering(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, _store = _build(hass, _VOC)
        # Tag 82 is NOT cached in store, only on device at 20.0 C.
        client.device_setting_values[("unit_voc", 82)] = 20.0
        client.device_setting_values[("unit_voc", 81)] = 15.0

        applied = await coordinator.async_set_unit_settings(
            "unit_voc",
            {
                "temperature_program_min_supply_temp": 22.0,
                "temperature_program_max_supply_temp": 28.0,
            },
        )
        assert applied == {
            "temperature_program_min_supply_temp": 22.0,
            "temperature_program_max_supply_temp": 28.0,
        }
        # Tag 82 was resolved on demand -> max (82) MUST be written before min (81)!
        assert ("unit_voc", 82) in client.device_setting_read_calls
        assert [tag_id for _r, tag_id, _v in client.device_setting_write_calls] == [82, 81]
        await coordinator.async_shutdown()

    async def test_concurrent_device_setting_toctou_recheck_under_gateway_lock(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, store = _build(hass, _VOC)
        store.set_tag("unit_voc", "temperature_program_min_supply_temp", 10.0, debounce=False)
        store.set_tag("unit_voc", "temperature_program_max_supply_temp", 30.0, debounce=False)

        first_entered = asyncio.Event()
        release_first = asyncio.Event()
        orig_write = client.write_device_setting

        async def _slow_first_write(
            room: RoomConfig, tag_id: int, value: int | float | bool
        ) -> int | float | bool:
            if tag_id == 81:
                first_entered.set()
                await release_first.wait()
            return await orig_write(room, tag_id, value)

        with patch.object(client, "write_device_setting", side_effect=_slow_first_write):
            task_min = asyncio.create_task(
                coordinator.async_set_device_setting(
                    "unit_voc", "temperature_program_min_supply_temp", 25.0
                )
            )
            await first_entered.wait()
            # Task 2 passes pre-lock check (10.0 <= 20.0), then blocks on _gateway_lock.
            task_max = asyncio.create_task(
                coordinator.async_set_device_setting(
                    "unit_voc", "temperature_program_max_supply_temp", 20.0
                )
            )
            await asyncio.sleep(0)
            release_first.set()

            assert await task_min == 25.0
            with pytest.raises(ServiceValidationError):
                await task_max

        # Only Tag 81 (25.0) was written; Tag 82 (20.0) was rejected inside the lock!
        assert client.device_setting_write_calls == [("unit_voc", 81, 25.0)]
        await coordinator.async_shutdown()


class TestStickySchedulerLatchAndTimeProgram:
    async def test_time_program_probes_empty_and_tracks_sticky_latch_across_all_writes(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, _store = _build(hass, _PLAIN)

        # Empty schedule refuses enabling time_program with localized error.
        client.schedule_slots["unit_1"] = []
        with pytest.raises(HomeAssistantError) as empty_err:
            await coordinator.async_set_time_program("unit_1", True)
        assert empty_err.value.translation_domain == DOMAIN
        assert empty_err.value.translation_key == "empty_schedule_cannot_enable"
        assert empty_err.value.translation_placeholders == {"unit": "Living"}
        assert client.write_time_program_calls == []

        # Add 1 switchpoint -> enabling succeeds, sets scheduler_register_set & overlay,
        # supersedes BASE_MODE_WRITES and clears levels/presets overlays!
        client.schedule_slots["unit_1"] = [
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="medium")
        ]
        coordinator._device_config.store.set_schedule(
            "unit_1", client.schedule_slots["unit_1"], debounce=False
        )
        coordinator._writes.levels_overlay.set("unit_1", (50, 50))
        coordinator._writes.presets_overlay.set("unit_1", PresetMode.LOW)
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (50, 50))
        client.next_read_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode=OPERATION_MODE_MANUAL,
            intensive_active=False,
            time_program_active=True,
        )

        await coordinator.async_set_time_program("unit_1", True)
        assert client.write_time_program_calls == [("unit_1", True, True)]
        assert coordinator.room_runtime("unit_1").scheduler_register_set is True
        assert "unit_1" not in coordinator._writes.levels_overlay
        assert "unit_1" not in coordinator._writes.presets_overlay
        flow_conf = coordinator.write_confirmations.get("unit_1", "airflow_levels")
        assert flow_conf is not None and flow_conf.status == WriteStatus.SUPERSEDED
        tp_conf = coordinator.write_confirmations.get("unit_1", WRITE_KEY_TIME_PROGRAM)
        assert tp_conf is not None and tp_conf.status == WriteStatus.CONFIRMED

        # Next normal write clears sticky 41126 = 0 and resets scheduler_register_set!
        coordinator.data["unit_1"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode=OPERATION_MODE_MANUAL,
                intensive_active=False,
                time_program_active=False,
            ),
            "flow",
            "flow_control",
            "intensive",
        )
        await coordinator.async_set_airflow("unit_1", 40, 40)
        assert client.clear_stale_scheduler_flags[-1] is True
        assert coordinator.room_runtime("unit_1").scheduler_register_set is False

        # Subsequent write when scheduler_register_set is False and time_program_active is False
        # does NOT send redundant 41126 = 0.
        await coordinator.async_set_airflow("unit_1", 50, 30)
        assert client.clear_stale_scheduler_flags[-1] is False

        # Disabling time program sets scheduler_register_set = True again, then preset / intensive
        # writes clear it!
        client.next_read_state = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode=OPERATION_MODE_MANUAL,
            intensive_active=False,
            time_program_active=False,
        )
        await coordinator.async_set_time_program("unit_1", False)
        assert coordinator.room_runtime("unit_1").scheduler_register_set is True

        await coordinator.async_set_preset_mode("unit_1", PresetMode.LOW)
        assert client.clear_stale_scheduler_flags[-1] is True
        assert coordinator.room_runtime("unit_1").scheduler_register_set is False

        coordinator.room_runtime("unit_1").scheduler_register_set = True
        await coordinator.async_activate_intensive("unit_1")
        assert client.clear_stale_scheduler_flags[-1] is True
        assert coordinator.room_runtime("unit_1").scheduler_register_set is False

        coordinator.room_runtime("unit_1").scheduler_register_set = True
        await coordinator.async_deactivate_intensive("unit_1")
        assert client.clear_stale_scheduler_flags[-1] is True
        assert coordinator.room_runtime("unit_1").scheduler_register_set is False
        await coordinator.async_shutdown()

    async def test_interrupted_time_program_write_and_observed_state_latch_scheduler_flag(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, _store = _build(hass, _PLAIN)
        client.schedule_slots["unit_1"] = [
            ScheduleSwitchPoint(slot=0, day_of_week=0, hour=8, minute=0, mode="medium")
        ]
        coordinator._device_config.store.set_schedule(
            "unit_1", client.schedule_slots["unit_1"], debounce=False
        )
        assert coordinator.room_runtime("unit_1").scheduler_register_set is False

        # Interrupted write_time_program(True) still latches scheduler_register_set = True.
        with (
            patch.object(client, "write_time_program", side_effect=asyncio.CancelledError),
            pytest.raises(asyncio.CancelledError),
        ):
            await coordinator.async_set_time_program("unit_1", True)
        assert coordinator.room_runtime("unit_1").scheduler_register_set is True

        # Next normal write therefore sends clear_stale_scheduler=True and clears the latch!
        await coordinator.async_set_airflow("unit_1", 40, 40)
        assert client.clear_stale_scheduler_flags[-1] is True
        assert coordinator.room_runtime("unit_1").scheduler_register_set is False

        # Observing state.time_program_active=True in confirm_pending_writes also latches the flag.
        observed_active = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                operation_mode=OPERATION_MODE_MANUAL,
                time_program_active=True,
            ),
            "flow",
            "flow_control",
        )
        coordinator._writes.confirm_pending_writes({"unit_1": observed_active})
        assert coordinator.room_runtime("unit_1").scheduler_register_set is True
        await coordinator.async_shutdown()


class TestAppProgramsLevelsAndSelfTest:
    async def test_writable_app_programs_and_zero_pause_inactive_fallback(
        self, hass: HomeAssistant, skip_settle_delays: None
    ) -> None:
        coordinator, client, store = _build(hass, _PLAIN, _VOC)

        # Writable app programs accepted on supported profiles; temperature_program rejected on plain.
        await coordinator.async_set_operation_mode("unit_1", OPERATION_MODE_INTERVAL)
        await coordinator.async_set_operation_mode("unit_1", OPERATION_MODE_NIGHT_VENTILATION)
        with pytest.raises(ServiceValidationError):
            await coordinator.async_set_operation_mode("unit_1", OPERATION_MODE_TEMPERATURE_PROGRAM)
        await coordinator.async_set_operation_mode("unit_voc", OPERATION_MODE_TEMPERATURE_PROGRAM)

        # Exiting interval during 0/0 pause falls back to 30 m³/h default when unsynced...
        coordinator.data["unit_1"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=0,
                extract_air_flow=0,
                operation_mode=OPERATION_MODE_INTERVAL,
                intensive_active=False,
            ),
            "flow",
            "flow_control",
            "intensive",
        )
        captured: list[tuple[str, int, int]] = []
        orig_write = client.write_operating_mode

        async def _spy_mode(
            room: RoomConfig,
            mode: str,
            bal: int,
            ext: int,
            *,
            clear_intensive: bool = False,
            clear_stale_scheduler: bool = False,
        ) -> None:
            captured.append((mode, bal, ext))
            await orig_write(
                room,
                mode,
                bal,
                ext,
                clear_intensive=clear_intensive,
                clear_stale_scheduler=clear_stale_scheduler,
            )

        with patch.object(client, "write_operating_mode", side_effect=_spy_mode):
            await coordinator.async_set_operation_mode("unit_1", OPERATION_MODE_INACTIVE)
            assert captured[-1] == (OPERATION_MODE_MANUAL, 30, 30)

            # ...and uses synced keypad_medium_airflow when cached!
            coordinator.data["unit_1"] = with_fresh_read_groups(
                RoomState(
                    supply_air_flow=0,
                    extract_air_flow=0,
                    operation_mode=OPERATION_MODE_INTERVAL,
                    intensive_active=False,
                ),
                "flow",
                "flow_control",
                "intensive",
            )
            store.set_tag("unit_1", "keypad_medium_airflow", 45, debounce=False)
            await coordinator.async_set_operation_mode("unit_1", OPERATION_MODE_INACTIVE)
            assert captured[-1] == (OPERATION_MODE_MANUAL, 45, 45)

        await coordinator.async_shutdown()

    @pytest.mark.parametrize(
        "program_mode",
        [
            OPERATION_MODE_INTERVAL,
            OPERATION_MODE_TEMPERATURE_PROGRAM,
            OPERATION_MODE_NIGHT_VENTILATION,
        ],
    )
    def test_levels_exiting_app_program_zero_pause_writes_balanced(self, program_mode: str) -> None:
        state = with_fresh_read_groups(
            RoomState(operation_mode=program_mode, supply_air_flow=0, extract_air_flow=0),
            "flow",
            "flow_control",
        )
        planned, fallback = plan_direction_write(
            _VOC, state, (0, 0), LEVEL_SOURCE_MEASURED, DIRECTION_SUPPLY, 40
        )
        assert planned == 40
        assert fallback is None

    async def test_self_test_restores_app_programs_and_time_program_active(self) -> None:
        # 1) Plain unit in interval + time_program_active=True restores both.
        coordinator = FakeCoordinator([_PLAIN, _VOC])
        coordinator.safe_data[_PLAIN.key] = _healthy_state(
            supply=0, extract=0, operation_mode=OPERATION_MODE_INTERVAL
        )
        coordinator.safe_data[_PLAIN.key] = RoomState(
            supply_air_flow=0,
            extract_air_flow=0,
            operation_mode=OPERATION_MODE_INTERVAL,
            time_program_active=True,
        )
        coordinator.refresh_queues[_PLAIN.key] = [
            coordinator.safe_data[_PLAIN.key],
            _healthy_state(supply=20, extract=20),
            _healthy_state(supply=50, extract=50),
            _healthy_state(supply=80, extract=80),
        ]
        # 2) VOC unit in temperature_program restores temperature_program.
        coordinator.safe_data[_VOC.key] = _healthy_state(
            supply=0, extract=0, operation_mode=OPERATION_MODE_TEMPERATURE_PROGRAM
        )
        coordinator.refresh_queues[_VOC.key] = [
            coordinator.safe_data[_VOC.key],
            _healthy_state(supply=20, extract=20),
            _healthy_state(supply=50, extract=50),
            _healthy_state(supply=80, extract=80),
        ]
        clock = FakeClock()
        runner: SelfTestRunner = _make_runner(coordinator, clock)
        snap = await runner.async_run()
        assert snap.status == "completed"
        assert (_PLAIN.key, OPERATION_MODE_INTERVAL) in coordinator.mode_writes
        assert (_PLAIN.key, True) in coordinator.time_program_writes
        assert (_VOC.key, OPERATION_MODE_TEMPERATURE_PROGRAM) in coordinator.mode_writes

        # 3) Plain unit reporting unsupported temperature_program falls back to airflow restore.
        coordinator2 = FakeCoordinator([_PLAIN])
        coordinator2.safe_data[_PLAIN.key] = _healthy_state(
            supply=30, extract=30, operation_mode=OPERATION_MODE_TEMPERATURE_PROGRAM
        )
        coordinator2.refresh_queues[_PLAIN.key] = [
            coordinator2.safe_data[_PLAIN.key],
            _healthy_state(supply=20, extract=20),
            _healthy_state(supply=50, extract=50),
            _healthy_state(supply=80, extract=80),
        ]
        runner2 = _make_runner(coordinator2, FakeClock())
        snap2 = await runner2.async_run()
        assert snap2.status == "completed"
        assert coordinator2.mode_writes == []
        assert (_PLAIN.key, 30, 30) in coordinator2.airflow_writes

    async def test_self_test_restore_preserves_scheduler_override_41106_eq_2(self) -> None:
        # 1) 41106 == 1 (active schedule without override) re-arms time_program on restore.
        coordinator_active = FakeCoordinator([_PLAIN])
        state_active = RoomState(
            supply_air_flow=30,
            extract_air_flow=30,
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode="medium",
            time_program_active=True,
            mode_status_raw=(3, 229, 0, 0, 0, 0, 1),
        )
        coordinator_active.safe_data[_PLAIN.key] = state_active
        coordinator_active.refresh_queues[_PLAIN.key] = [
            state_active,
            _healthy_state(supply=20, extract=20),
            _healthy_state(supply=50, extract=50),
            _healthy_state(supply=80, extract=80),
        ]
        snap_active = await _make_runner(coordinator_active, FakeClock()).async_run()
        assert snap_active.status == "completed"
        assert coordinator_active.time_program_writes == [(_PLAIN.key, True)]

        # 2) 41106 == 2 (manual/app-program override while schedule armed) restores override ONLY!
        coordinator_override = FakeCoordinator([_PLAIN])
        state_override = RoomState(
            supply_air_flow=20,
            extract_air_flow=20,
            operation_mode=OPERATION_MODE_MANUAL,
            preset_mode="low",
            time_program_active=True,
            mode_status_raw=(3, 228, 228, 0, 0, 0, 2),
        )
        coordinator_override.safe_data[_PLAIN.key] = state_override
        coordinator_override.refresh_queues[_PLAIN.key] = [
            state_override,
            _healthy_state(supply=20, extract=20),
            _healthy_state(supply=50, extract=50),
            _healthy_state(supply=80, extract=80),
        ]
        snap_override = await _make_runner(coordinator_override, FakeClock()).async_run()
        assert snap_override.status == "completed"
        assert coordinator_override.preset_writes == [(_PLAIN.key, "low")]
        assert coordinator_override.time_program_writes == []
