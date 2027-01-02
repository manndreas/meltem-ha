"""Tests for frontend WebSocket device-config, schedule, pairing, and settings mutations."""

from __future__ import annotations

import asyncio
from collections.abc import Mapping
from dataclasses import replace
from typing import Any, cast

import probatio as vol
import pytest
from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    DOMAIN,
)
from custom_components.meltem_ventilation.coordinator.device_config import (
    CopyDeviceSettingsUnitResult,
    CopyScheduleUnitResult,
)
from custom_components.meltem_ventilation.frontend import (
    subscriptions,
)
from custom_components.meltem_ventilation.frontend.const import (
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CANCEL_UNIT_PAIRING,
    WS_TYPE_CLEAR_SCHEDULE,
    WS_TYPE_COMPLETE_UNIT_PAIRING,
    WS_TYPE_COPY_DEVICE_SETTINGS,
    WS_TYPE_COPY_SCHEDULE,
    WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
    WS_TYPE_DELETE_SCHEDULE_POINT,
    WS_TYPE_REBOOT_GATEWAY,
    WS_TYPE_REFRESH_SCHEDULE,
    WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    WS_TYPE_SAVE_SCHEDULE_POINT,
    WS_TYPE_SET_UNIT_SETTINGS,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_START_UNIT_PAIRING,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYNC_DEVICE_SETTINGS,
    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
    WS_TYPE_UNBIND_UNIT,
)
from custom_components.meltem_ventilation.frontend.ws_api import (
    register_ws_commands,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
    ScheduleSwitchPoint,
)

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    ws_subscribe,
)
from ._frontend_ws_helpers import (
    _flush_coalesced,
)
from .common import with_fresh_read_groups


class TestWsMutations:
    async def test_device_config_ws_mutations_and_error_paths(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            port="/dev/serial/by-id/usb-secret-port",
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        admin_conn = FakeWsConnection(is_admin=True)

        async def _call(msg_id: int, cmd_type: str, **payload: object) -> None:
            handler, schema = ws_handlers[cmd_type]
            handler(hass, admin_conn, schema({"id": msg_id, "type": cmd_type, **payload}))
            await hass.async_block_till_done()

        # Schema validation checks on new mutations.
        set_schema = ws_handlers[WS_TYPE_SET_UNIT_SETTINGS][1]
        for bad_settings in (
            {},
            {"   ": 1},
            {"bad\nkey": 1},
            {"keypad_low_airflow": float("nan")},
            {"keypad_low_airflow": "20"},
            {f"k{i}": i for i in range(65)},
        ):
            with pytest.raises(vol.Invalid):
                set_schema(
                    {
                        "id": 1,
                        "type": WS_TYPE_SET_UNIT_SETTINGS,
                        "unit": "slave_2",
                        "settings": bad_settings,
                    }
                )
        sync_schema = ws_handlers[WS_TYPE_SYNC_DEVICE_SETTINGS][1]
        with pytest.raises(vol.Invalid):
            sync_schema({"id": 1, "type": WS_TYPE_SYNC_DEVICE_SETTINGS, "include_schedule": "yes"})
        copy_settings_schema = ws_handlers[WS_TYPE_COPY_DEVICE_SETTINGS][1]
        bad_copy_cases: tuple[dict[str, object], ...] = (
            {"target_units": "slave_3"},
            {"target_units": []},
            {"target_units": ["slave_3"], "groups": "keypad"},
            {"target_units": ["slave_3"], "groups": []},
            {"target_units": ["slave_3"], "groups": ["nonexistent"]},
        )
        for bad_copy in bad_copy_cases:
            with pytest.raises(vol.Invalid):
                copy_settings_schema(
                    {
                        "id": 1,
                        "type": WS_TYPE_COPY_DEVICE_SETTINGS,
                        "source_unit": "slave_2",
                        **bad_copy,
                    }
                )
        save_schema = ws_handlers[WS_TYPE_SAVE_SCHEDULE_POINT][1]
        for bad_save in (
            {"days": [], "hour": 7, "minute": 0, "mode": "low"},
            {"days": [7], "hour": 7, "minute": 0, "mode": "low"},
            {"days": [0], "hour": 24, "minute": 0, "mode": "low"},
            {"days": [0], "hour": 7, "minute": 60, "mode": "low"},
            {"days": [0], "hour": 7, "minute": 0, "mode": "bogus"},
            {"days": [0], "hour": 7, "minute": 0, "mode": "manual", "supply_airflow": True},
        ):
            with pytest.raises(vol.Invalid):
                save_schema(
                    {"id": 1, "type": WS_TYPE_SAVE_SCHEDULE_POINT, "unit": "slave_2", **bad_save}
                )

        # 1. set_unit_settings: success, invalid unit, HomeAssistantError, unexpected error.
        async def _fake_set(room_key: str, settings: Mapping[str, object]) -> dict[str, object]:
            assert room_key == "slave_2"
            return dict(settings)

        monkeypatch.setattr(coord, "async_set_unit_settings", _fake_set)
        await _call(
            1,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="slave_2",
            settings={
                "keypad_low_airflow": 15,
                "temperature_program_min_supply_temp": 18.5,
                "standby_close_flaps": True,
            },
        )
        assert admin_conn.results[-1] == (
            1,
            {
                "unit_key": "slave_2",
                "applied": {
                    "keypad_low_airflow": 15,
                    "temperature_program_min_supply_temp": 18.5,
                    "standby_close_flaps": True,
                },
            },
        )

        await _call(
            2,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="missing",
            settings={"keypad_low_airflow": 15},
            language="de",
        )
        assert admin_conn.errors[-1] == (2, "invalid_unit", "Meltem-Gerät nicht gefunden")

        async def _raise_ha_err(*_args: object, **_kwargs: object) -> object:
            raise HomeAssistantError("Write failed on /dev/serial/by-id/usb-secret-port")

        monkeypatch.setattr(coord, "async_set_unit_settings", _raise_ha_err)
        await _call(
            3,
            WS_TYPE_SET_UNIT_SETTINGS,
            unit="slave_2",
            settings={"keypad_low_airflow": 15},
        )
        assert admin_conn.errors[-1][0] == 3
        assert admin_conn.errors[-1][1] == "action_failed"
        assert "usb-secret-port" not in admin_conn.errors[-1][2]

        async def _raise_boom(*_args: object, **_kwargs: object) -> object:
            raise RuntimeError("boom /dev/serial/by-id/usb-secret-port")

        monkeypatch.setattr(coord, "async_set_unit_settings", _raise_boom)
        with caplog.at_level("ERROR"):
            await _call(
                4,
                WS_TYPE_SET_UNIT_SETTINGS,
                unit="slave_2",
                settings={"keypad_low_airflow": 15},
                language="de",
            )
        assert admin_conn.errors[-1] == (4, "unknown_error", "Unbekannter Fehler")

        # 2. sync_device_settings: whole-house + secret redaction + malformed fallback.
        async def _fake_sync(
            *, unit: str | None = None, include_schedule: bool = False
        ) -> dict[str, object]:
            assert unit is None
            assert include_schedule is True
            return {
                "synced_rooms": ["slave_2", "slave_3"],
                "synced_tags": 14,
                "synced_schedules": 2,
                "errors": {"slave_3": "Timeout on /dev/serial/by-id/usb-secret-port"},
            }

        monkeypatch.setattr(coord, "async_sync_device_settings", _fake_sync)
        await _call(5, WS_TYPE_SYNC_DEVICE_SETTINGS, include_schedule=True)
        sync_res = cast(dict[str, Any], admin_conn.results[-1][1])
        assert sync_res["synced_rooms"] == ["slave_2", "slave_3"]
        assert sync_res["synced_tags"] == 14
        assert sync_res["synced_schedules"] == 2
        assert "usb-secret-port" not in sync_res["errors"]["slave_3"]

        async def _fake_sync_unit(
            *, unit: str | None = None, include_schedule: bool = False
        ) -> dict[str, object]:
            assert unit == "slave_2"
            assert include_schedule is False
            return {"synced_rooms": "bad", "synced_tags": True, "synced_schedules": None}

        monkeypatch.setattr(coord, "async_sync_device_settings", _fake_sync_unit)
        await _call(6, WS_TYPE_SYNC_DEVICE_SETTINGS, unit="slave_2", include_schedule=False)
        assert admin_conn.results[-1][1] == {
            "synced_rooms": [],
            "synced_tags": 0,
            "synced_schedules": 0,
            "errors": {},
        }

        # 3. copy_device_settings: group filter, deduplication, invalid target, self-target.
        copy_calls: list[tuple[str, list[str], list[str] | None]] = []

        async def _fake_copy_settings(
            source_key: str,
            target_keys: list[str],
            *,
            setting_keys: list[str] | None = None,
        ) -> list[CopyDeviceSettingsUnitResult]:
            copy_calls.append((source_key, list(target_keys), setting_keys))
            return [
                CopyDeviceSettingsUnitResult(
                    room_key=target_keys[0],
                    copied=("keypad_low_airflow",),
                    skipped=("keypad_medium_airflow",),
                    clamped=(),
                    unsupported=("keypad_key4_supply_airflow",),
                    aborted=False,
                )
            ]

        monkeypatch.setattr(coord, "async_copy_device_settings", _fake_copy_settings)
        await _call(
            7,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_3", "slave_3"],
            groups=["keypad"],
        )
        assert copy_calls[-1][0] == "slave_2"
        assert copy_calls[-1][1] == ["slave_3"]
        assert copy_calls[-1][2] is not None and "keypad_low_airflow" in copy_calls[-1][2]
        copy_res = cast(dict[str, Any], admin_conn.results[-1][1])
        assert copy_res["results"][0]["unit"] == "slave_3"

        await _call(
            71,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_3"],
        )
        assert copy_calls[-1][2] is None

        await _call(
            8,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["slave_2"],
            language="de",
        )
        assert admin_conn.errors[-1] == (
            8,
            "invalid_input",
            "Quell- und Zielgerät dürfen nicht identisch sein",
        )

        await _call(
            9,
            WS_TYPE_COPY_DEVICE_SETTINGS,
            source_unit="slave_2",
            target_units=["missing"],
        )
        assert admin_conn.errors[-1][1] == "invalid_unit"
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_schedule_ws_mutations_and_error_paths(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        admin_conn = FakeWsConnection(is_admin=True)

        async def _call(msg_id: int, cmd_type: str, **payload: object) -> None:
            handler, schema = ws_handlers[cmd_type]
            handler(hass, admin_conn, schema({"id": msg_id, "type": cmd_type, **payload}))
            await hass.async_block_till_done()

        pt = ScheduleSwitchPoint(
            slot=0,
            day_of_week=1,
            hour=7,
            minute=30,
            mode="manual",
            supply_airflow=40,
            extract_airflow=40,
        )

        async def _fake_refresh(room_key: str) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            return [pt]

        monkeypatch.setattr(coord, "async_refresh_schedule", _fake_refresh)
        await _call(10, WS_TYPE_REFRESH_SCHEDULE, unit="slave_2")
        assert admin_conn.results[-1][1]["points"] == [
            {
                "slot": 0,
                "day_of_week": 1,
                "hour": 7,
                "minute": 30,
                "mode": "manual",
                "supply_airflow": 40,
                "extract_airflow": 40,
            }
        ]

        added_batches: list[list[ScheduleSwitchPoint]] = []

        async def _fake_add(
            room_key: str, points: list[ScheduleSwitchPoint]
        ) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            added_batches.append(list(points))
            return [pt]

        edited_calls: list[tuple[int, ScheduleSwitchPoint, tuple[int, int, int] | None]] = []

        async def _fake_edit(
            room_key: str,
            slot: int,
            point: ScheduleSwitchPoint,
            *,
            expected_timestamp: tuple[int, int, int] | None = None,
        ) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            edited_calls.append((slot, point, expected_timestamp))
            return [point]

        monkeypatch.setattr(coord, "async_add_schedule_points", _fake_add)
        monkeypatch.setattr(coord, "async_edit_schedule_point", _fake_edit)

        await _call(
            11,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            days=[0, 2],
            hour=7,
            minute=0,
            mode="low",
        )
        assert [p.day_of_week for p in added_batches[-1]] == [0, 2]

        await _call(
            12,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            days=[1],
            hour=8,
            minute=15,
            mode="manual",
            supply_airflow=45,
            extract_airflow=45,
            expected_day=1,
            expected_hour=7,
            expected_minute=30,
        )
        assert edited_calls[-1][0] == 0
        assert edited_calls[-1][2] == (1, 7, 30)

        await _call(
            13,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            days=[0, 1],
            hour=8,
            minute=0,
            mode="low",
            language="de",
        )
        assert admin_conn.errors[-1] == (
            13,
            "invalid_input",
            "Beim Bearbeiten eines Schaltpunkts muss genau ein Wochentag angegeben werden",
        )

        await _call(
            14,
            WS_TYPE_SAVE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            days=[1],
            hour=8,
            minute=0,
            mode="low",
            expected_day=1,
            language="en",
        )
        assert admin_conn.errors[-1] == (
            14,
            "invalid_input",
            "Provide expected day, hour, and minute together",
        )

        deleted_calls: list[tuple[int, tuple[int, int, int] | None]] = []

        async def _fake_delete(
            room_key: str,
            slot: int,
            *,
            expected_timestamp: tuple[int, int, int] | None = None,
        ) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            deleted_calls.append((slot, expected_timestamp))
            return []

        monkeypatch.setattr(coord, "async_delete_schedule_point", _fake_delete)
        await _call(
            15,
            WS_TYPE_DELETE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            expected_day=1,
            expected_hour=8,
            expected_minute=15,
        )
        assert deleted_calls[-1] == (0, (1, 8, 15))
        assert admin_conn.results[-1][1]["points"] == []

        await _call(
            16,
            WS_TYPE_DELETE_SCHEDULE_POINT,
            unit="slave_2",
            slot=0,
            expected_hour=8,
        )
        assert admin_conn.errors[-1][1] == "invalid_input"

        async def _fake_clear(room_key: str) -> list[ScheduleSwitchPoint]:
            assert room_key == "slave_2"
            return []

        monkeypatch.setattr(coord, "async_clear_schedule", _fake_clear)
        await _call(17, WS_TYPE_CLEAR_SCHEDULE, unit="slave_2")
        assert admin_conn.results[-1][1]["points"] == []

        async def _fake_copy_schedule(
            source_key: str, target_keys: list[str]
        ) -> list[CopyScheduleUnitResult]:
            assert source_key == "slave_2"
            assert target_keys == ["slave_3"]
            return [
                CopyScheduleUnitResult(
                    room_key="slave_3",
                    copied_count=2,
                    skipped=False,
                    warnings=("co2_control",),
                    rearmed=True,
                    aborted=False,
                )
            ]

        monkeypatch.setattr(coord, "async_copy_schedule", _fake_copy_schedule)
        await _call(
            18,
            WS_TYPE_COPY_SCHEDULE,
            source_unit="slave_2",
            target_units=["slave_3", "slave_3"],
        )
        assert admin_conn.results[-1][1] == {
            "source_unit": "slave_2",
            "results": [
                {
                    "unit": "slave_3",
                    "copied_count": 2,
                    "skipped": False,
                    "warnings": ["co2_control"],
                    "rearmed": True,
                    "aborted": False,
                }
            ],
        }
        await _call(
            19,
            WS_TYPE_COPY_SCHEDULE,
            source_unit="slave_2",
            target_units=["slave_2"],
        )
        assert admin_conn.errors[-1][1] == "invalid_input"
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_gateway_pairing_and_management_ws_commands(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from datetime import UTC, datetime
        from unittest.mock import AsyncMock

        from custom_components.meltem_ventilation.gateway_pairing import (
            PairingCompletionInfo,
            PairingSnapshot,
        )
        from custom_components.meltem_ventilation.models import GatewayClockStatus
        from custom_components.meltem_ventilation.units import unit_subentry

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=30, extract_air_flow=30)},
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        admin_conn = FakeWsConnection(is_admin=True)

        async def _call(msg_id: int, cmd_type: str, **fields: Any) -> None:
            handler, schema = ws_handlers[cmd_type]
            handler(hass, admin_conn, schema({"id": msg_id, "type": cmd_type, **fields}))
            await hass.async_block_till_done()

        # Schema bounds checks for unit name; pairing_code is validated in the handler without
        # echoing raw secrets in errors or logs.
        complete_schema = ws_handlers[WS_TYPE_COMPLETE_UNIT_PAIRING][1]
        with pytest.raises(vol.Invalid):
            complete_schema(
                {
                    "id": 1,
                    "type": WS_TYPE_COMPLETE_UNIT_PAIRING,
                    "name": "   ",
                    "profile": "ii_plain",
                }
            )

        secret_oversized = "VMD-22RPS44?RSECRET99?" + ("X" * 300)
        await _call(
            90,
            WS_TYPE_START_UNIT_PAIRING,
            mode="p2p",
            pairing_code=123456789,
            entry_id=entry.entry_id,
        )
        assert admin_conn.errors[-1][0] == 90
        assert admin_conn.errors[-1][1] == "invalid_input"
        assert "123456789" not in admin_conn.errors[-1][2]

        await _call(
            91,
            WS_TYPE_START_UNIT_PAIRING,
            mode="p2p",
            pairing_code=secret_oversized,
            entry_id=entry.entry_id,
        )
        assert admin_conn.errors[-1][0] == 91
        assert admin_conn.errors[-1][1] == "invalid_input"
        assert "RSECRET99" not in admin_conn.errors[-1][2]
        assert secret_oversized not in admin_conn.errors[-1][2]

        # Control characters in pairing_code are rejected with localized format error without echoing.
        from custom_components.meltem_ventilation.i18n import t

        for msg_id, bad_ctrl_code in (
            (92, "VMD-22RPS44?RCTRL01\x00"),
            (93, "VMD-22RPS44?RCTRL02\n"),
            (94, "VMD-22RPS44?RCTRL03\x7f"),
        ):
            await _call(
                msg_id,
                WS_TYPE_START_UNIT_PAIRING,
                mode="p2p",
                pairing_code=bad_ctrl_code,
                entry_id=entry.entry_id,
            )
            assert admin_conn.errors[-1][0] == msg_id
            assert admin_conn.errors[-1][1] == "invalid_input"
            assert "RCTRL" not in admin_conn.errors[-1][2]
            assert admin_conn.errors[-1][2] == t("en", "ws_errors.pairing_code_invalid_format")

        started_iso = datetime(2026, 12, 30, 12, 0, 0, tzinfo=UTC).isoformat()
        pass2_iso = datetime(2026, 12, 30, 12, 0, 45, tzinfo=UTC).isoformat()
        start_mock = AsyncMock(
            return_value=PairingSnapshot(
                status="running",
                mode="p2p",
                series_choice="auto",
                current_pass=1,
                total_passes=2,
                slave=3,
                started_at=started_iso,
            )
        )
        monkeypatch.setattr(coord, "async_start_unit_pairing", start_mock)
        await _call(
            1,
            WS_TYPE_START_UNIT_PAIRING,
            mode="p2p",
            pairing_code="VMD-22RPS44?R0A1B2C",
            series="auto",
            target_slave=3,
            entry_id=entry.entry_id,
        )
        assert admin_conn.results[-1][0] == 1
        res_start = admin_conn.results[-1][1]
        assert res_start["status"] == "running"
        assert res_start["slave"] == 3
        # Falls back to started_at + 45 s when pass_started_at is None.
        assert res_start["expires_at_utc"] == "2026-12-30T12:00:45+00:00"

        # When pass_started_at is present (e.g. pass 2), expires_at_utc uses pass_started_at + 45 s.
        start_mock.return_value = PairingSnapshot(
            status="running",
            mode="p2p",
            series_choice="auto",
            current_pass=2,
            total_passes=2,
            slave=3,
            started_at=started_iso,
            pass_started_at=pass2_iso,
        )
        await _call(
            92,
            WS_TYPE_START_UNIT_PAIRING,
            mode="broadcast",
            entry_id=entry.entry_id,
        )
        assert admin_conn.results[-1][1]["expires_at_utc"] == "2026-12-30T12:01:30+00:00"

        cancel_mock = AsyncMock(return_value=PairingSnapshot(status="cancelled", slave=3))
        monkeypatch.setattr(coord, "async_cancel_unit_pairing", cancel_mock)
        await _call(2, WS_TYPE_CANCEL_UNIT_PAIRING, entry_id=entry.entry_id)
        assert admin_conn.results[-1][1]["status"] == "cancelled"
        assert admin_conn.results[-1][1]["expires_at_utc"] is None

        # Series mismatch on complete_unit_pairing is rejected via coordinator._build_paired_unit_room.
        coord.pairing._snapshot = PairingSnapshot(
            status="awaiting_completion",
            slave=3,
            detected_series="m_wrg_ii",
        )
        coord.pairing._pending_completion = PairingCompletionInfo(
            slave=3,
            detected_series="m_wrg_ii",
            product_id=116852,
            sw_version=2584,
            sw_build_date="2022-12-07",
            app_setup_code="R0A1B2C",
        )
        await _call(
            3,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            name="Office",
            profile="s_plain",
            entry_id=entry.entry_id,
        )
        assert admin_conn.errors[-1] == (
            3,
            "invalid_input",
            "Select a valid Meltem unit model profile",
        )

        fake_sub = unit_subentry(
            {"key": "slave_3", "name": "Office", "slave": 3, "profile": "ii_fc"}
        )
        complete_mock = AsyncMock(return_value=fake_sub)
        monkeypatch.setattr(coord, "async_complete_unit_pairing", complete_mock)
        await _call(
            4,
            WS_TYPE_COMPLETE_UNIT_PAIRING,
            name="  Office  ",
            profile="ii_fc",
            entry_id=entry.entry_id,
        )
        assert admin_conn.results[-1] == (
            4,
            {"unit_key": "slave_3", "slave": 3, "name": "Office", "reloading": True},
        )
        complete_mock.assert_awaited_once_with(name="Office", profile="ii_fc")

        # Unbind existing subentry (remove_from_ha=True -> removed_from_ha & reloading True)
        # and unbind without removing from HA (remove_from_ha=False -> False).
        unbind_mock = AsyncMock()
        monkeypatch.setattr(coord, "async_unbind_unit", unbind_mock)
        await _call(5, WS_TYPE_UNBIND_UNIT, slave=2, remove_from_ha=True, entry_id=entry.entry_id)
        assert admin_conn.results[-1] == (
            5,
            {"slave": 2, "removed_from_ha": True, "reloading": True},
        )
        await _call(6, WS_TYPE_UNBIND_UNIT, slave=2, remove_from_ha=False, entry_id=entry.entry_id)
        assert admin_conn.results[-1] == (
            6,
            {"slave": 2, "removed_from_ha": False, "reloading": False},
        )

        # Sync gateway time settings returns evaluated clock summary.
        hass.config.time_zone = "Europe/Berlin"
        now_ts = int(dt_util.utcnow().timestamp())
        sync_tz_mock = AsyncMock(
            return_value=GatewayClockStatus(
                utc_timestamp=now_ts,
                local_timestamp=now_ts + 3600,
                uptime_seconds=400,
                dst_type=4,
                tz_offset_minutes=60,
            )
        )
        monkeypatch.setattr(coord, "async_sync_gateway_time_settings", sync_tz_mock)
        await _call(7, WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS, entry_id=entry.entry_id)
        tz_res = admin_conn.results[-1][1]
        assert tz_res["dst_type"] == 4
        assert tz_res["tz_offset_minutes"] == 60
        assert tz_res["dst_rule_supported"] is True

        # Soft-reboot gateway returns { rebooted: True }.
        reboot_mock = AsyncMock()
        monkeypatch.setattr(coord, "async_soft_reboot_gateway", reboot_mock)
        await _call(8, WS_TYPE_REBOOT_GATEWAY, entry_id=entry.entry_id)
        assert admin_conn.results[-1] == (8, {"rebooted": True})
        reboot_mock.assert_awaited_once()

        # Blank/whitespace entry_id is rejected on mutation commands.
        await _call(9, WS_TYPE_REBOOT_GATEWAY, entry_id="   ")
        assert admin_conn.errors[-1][0] == 9
        assert admin_conn.errors[-1][1] == "invalid_input"

        # Multiple loaded gateways require explicit entry_id for gateway mutations.
        entry2, _coord2 = attach_loaded_entry(
            hass,
            rooms=[RoomConfig(key="slave_2", name="Other", profile="ii_plain", slave=2)],
            states={},
            entry_id="second-gw-entry",
        )
        try:
            for idx, cmd_type in enumerate(
                (
                    WS_TYPE_REBOOT_GATEWAY,
                    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
                    WS_TYPE_CANCEL_UNIT_PAIRING,
                    WS_TYPE_START_SELF_TEST,
                    WS_TYPE_CANCEL_SELF_TEST,
                ),
                start=100,
            ):
                await _call(idx, cmd_type)
                assert admin_conn.errors[-1][0] == idx
                assert admin_conn.errors[-1][1] == "invalid_input"
            # Explicit entry_id still succeeds with multiple gateways loaded.
            await _call(110, WS_TYPE_REBOOT_GATEWAY, entry_id=entry.entry_id)
            assert admin_conn.results[-1] == (110, {"rebooted": True})
        finally:
            await hass.config_entries.async_unload(entry2.entry_id)
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_set_unit_settings_and_subscription_push_work_with_disabled_entities(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from homeassistant.helpers import entity_registry as er

        from custom_components.meltem_ventilation.identifiers import room_entity_unique_id
        from custom_components.meltem_ventilation.models import ReadJobOutcome, RoomRead

        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.coordinator.async_sleep",
            lambda _seconds: asyncio.sleep(0),
        )
        register_ws_commands(hass)

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        initial_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                operation_mode="automatic",
                humidity_starting_point=60,
                humidity_min_level=20,
                humidity_max_level=80,
                co2_starting_point=800,
                co2_min_level=20,
                co2_max_level=90,
            ),
            "flow",
            "flow_control",
            "control_settings",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": initial_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ts = dt_util.utcnow()
        coord.device_config.store.set_tag(
            "slave_2", "keypad_low_airflow", 15, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_2", "standby_close_flaps", True, synced_at=ts, debounce=False
        )

        # Explicitly disable device, control, and external-input entities in the registry.
        ent_reg = er.async_get(hass)
        for domain, key in (
            ("number", "keypad_low_airflow"),
            ("switch", "standby_close_flaps"),
            ("number", "humidity_starting_point"),
            ("number", "external_input_level"),
        ):
            ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, "slave_2", key),
                config_entry=entry,
                disabled_by=er.RegistryEntryDisabler.USER,
            )

        written_tags: list[tuple[int, object]] = []
        written_controls: list[tuple[str, int]] = []
        current_hum_start = 60

        async def _write_device_setting(_room: RoomConfig, tag_id: int, value: object) -> object:
            written_tags.append((tag_id, value))
            return value

        async def _write_control_setting(_room: RoomConfig, setting_key: str, value: int) -> int:
            nonlocal current_hum_start
            written_controls.append((setting_key, value))
            if setting_key == "humidity_starting_point":
                current_hum_start = value
            return value

        async def _read_room(
            _room: RoomConfig,
            previous_state: RoomState | None = None,
            _refresh_plan: object = None,
            **_kwargs: object,
        ) -> RoomRead:
            base = previous_state or initial_state
            now = dt_util.utcnow()
            updated = replace(base, humidity_starting_point=current_hum_start).with_read_health(
                "control_settings", ReadHealth(last_attempt=now, last_successful_read=now)
            )
            return RoomRead(
                state=updated,
                outcome=ReadJobOutcome(
                    attempted_groups=frozenset({"control_settings"}),
                    recorded_groups=frozenset({"control_settings"}),
                    answered=True,
                    value_groups=frozenset({"control_settings"}),
                    unit_success_groups=frozenset({"control_settings"}),
                ),
            )

        monkeypatch.setattr(coord.client, "write_device_setting", _write_device_setting)
        monkeypatch.setattr(coord.client, "write_control_setting", _write_control_setting)
        monkeypatch.setattr(coord.client, "read_room", _read_room)

        # Subscribe to unit_settings as admin before writing.
        sub_conn = FakeWsConnection(is_admin=True)
        _, unsub = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SETTINGS, conn=sub_conn, msg_id=1, unit="slave_2"
        )
        initial = sub_conn.events[-1][1]
        assert initial["can_manage"] is True
        assert initial["device_settings"]["keypad_low_airflow"]["enabled"] is True
        assert initial["device_settings"]["keypad_low_airflow"]["entity_id"] is None
        assert initial["device_switches"]["standby_close_flaps"]["enabled"] is True
        assert initial["device_switches"]["standby_close_flaps"]["entity_id"] is None
        assert initial["humidity_settings"][0]["enabled"] is True
        assert initial["humidity_settings"][0]["entity_id"] is None
        assert initial["external_input_enabled"] is False

        # Admin write via set_unit_settings succeeds and pushes updated values to subscriber.
        admin_conn = FakeWsConnection(is_admin=True)
        handler, schema = hass.data[WS_DOMAIN][WS_TYPE_SET_UNIT_SETTINGS]
        msg = schema(
            {
                "id": 2,
                "type": WS_TYPE_SET_UNIT_SETTINGS,
                "unit": "slave_2",
                "settings": {
                    "keypad_low_airflow": 20,
                    "standby_close_flaps": False,
                    "humidity_starting_point": 65,
                },
            }
        )
        handler(hass, admin_conn, msg)
        await hass.async_block_till_done()
        await _flush_coalesced()

        assert admin_conn.results[-1] == (
            2,
            {
                "unit_key": "slave_2",
                "applied": {
                    "keypad_low_airflow": 20,
                    "standby_close_flaps": False,
                    "humidity_starting_point": 65,
                },
            },
        )
        assert len(written_tags) == 2
        assert written_controls == [("humidity_starting_point", 65)]
        assert len(sub_conn.events) >= 2
        latest = sub_conn.events[-1][1]
        assert latest["device_settings"]["keypad_low_airflow"]["value"] == 20
        assert latest["device_settings"]["keypad_low_airflow"]["entity_id"] is None
        assert latest["device_settings"]["keypad_low_airflow"]["write_status"] == "confirmed"
        assert latest["device_switches"]["standby_close_flaps"]["value"] is False
        assert latest["device_switches"]["standby_close_flaps"]["entity_id"] is None
        assert latest["humidity_settings"][0]["value"] == 65
        assert latest["humidity_settings"][0]["entity_id"] is None
        assert latest["humidity_settings"][0]["write_status"] == "confirmed"
        assert latest["external_input_enabled"] is False

        # Non-admin write stays rejected as unauthorized.
        user_conn = FakeWsConnection(is_admin=False)
        with pytest.raises(Unauthorized):
            handler(hass, user_conn, msg)

        unsub()
        await hass.config_entries.async_unload(entry.entry_id)

    async def test_cross_vent_favorites_ws_save_delete_and_live_sync(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="ii_plain", slave=3)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={
                "slave_2": with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=30), "flow", "flow_control"
                ),
                "slave_3": with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=30), "flow", "flow_control"
                ),
            },
        )
        register_ws_commands(hass)
        handlers = hass.data[WS_DOMAIN]
        save_handler, save_schema = handlers[WS_TYPE_SAVE_CROSS_VENT_FAVORITE]
        delete_handler, delete_schema = handlers[WS_TYPE_DELETE_CROSS_VENT_FAVORITE]

        house_sub = FakeWsConnection(is_admin=False)
        cv_sub = FakeWsConnection(is_admin=False)
        _, unsub_house = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW, conn=house_sub)
        _, unsub_cv = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_CROSS_VENTILATION, conn=cv_sub)
        assert house_sub.events[-1][1]["saved_favorites"] == []
        assert cv_sub.events[-1][1]["saved_favorites"] == []

        # Non-admin active users can save and delete cross-ventilation favorites.
        user_conn = FakeWsConnection(is_admin=False)
        save_handler(
            hass,
            user_conn,
            save_schema(
                {
                    "id": 1,
                    "type": WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
                    "name": "Summer Flush",
                    "supply_rooms": ["Living"],
                    "extract_rooms": ["slave_3"],
                    "flow": 70,
                }
            ),
        )
        await hass.async_block_till_done()
        await _flush_coalesced()
        assert user_conn.errors == []
        saved_res = user_conn.results[-1][1]
        fav_id = saved_res["favorite"]["id"]
        assert saved_res["favorite"]["name"] == "Summer Flush"
        assert saved_res["favorite"]["supply_rooms"] == ["slave_2"]
        assert saved_res["favorite"]["extract_rooms"] == ["slave_3"]
        assert saved_res["favorite"]["flow"] == 70
        assert len(saved_res["saved_favorites"]) == 1

        # Both house overview and cross-ventilation subscribers received live sync updates.
        assert len(house_sub.events[-1][1]["saved_favorites"]) == 1
        assert len(cv_sub.events[-1][1]["saved_favorites"]) == 1
        assert cv_sub.events[-1][1]["saved_favorites"][0]["id"] == fav_id

        # Unknown room and overlapping room return expected WS errors.
        save_handler(
            hass,
            user_conn,
            save_schema(
                {
                    "id": 2,
                    "type": WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
                    "name": "Bad Room",
                    "supply_rooms": ["nonexistent"],
                    "extract_rooms": ["slave_3"],
                    "flow": 50,
                }
            ),
        )
        await hass.async_block_till_done()
        assert user_conn.errors[-1][:2] == (2, "invalid_unit")

        save_handler(
            hass,
            user_conn,
            save_schema(
                {
                    "id": 3,
                    "type": WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
                    "name": "Overlap",
                    "supply_rooms": ["slave_2"],
                    "extract_rooms": ["slave_2"],
                    "flow": 50,
                }
            ),
        )
        await hass.async_block_till_done()
        assert user_conn.errors[-1][:2] == (3, "invalid_input")

        # Update by favorite_id keeps the same ID and updates values.
        save_handler(
            hass,
            user_conn,
            save_schema(
                {
                    "id": 4,
                    "type": WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
                    "favorite_id": fav_id,
                    "name": "Night Cool",
                    "supply_rooms": ["slave_2"],
                    "extract_rooms": ["slave_3"],
                    "flow": 55,
                }
            ),
        )
        await hass.async_block_till_done()
        assert user_conn.results[-1][1]["favorite"]["id"] == fav_id
        assert user_conn.results[-1][1]["favorite"]["name"] == "Night Cool"
        assert user_conn.results[-1][1]["favorite"]["flow"] == 55

        # Delete removes the favorite and notifies subscribers.
        delete_handler(
            hass,
            user_conn,
            delete_schema(
                {
                    "id": 5,
                    "type": WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
                    "favorite_id": fav_id,
                }
            ),
        )
        await hass.async_block_till_done()
        await _flush_coalesced()
        assert user_conn.results[-1][1] == {
            "deleted": True,
            "id": fav_id,
            "saved_favorites": [],
        }
        assert house_sub.events[-1][1]["saved_favorites"] == []
        assert cv_sub.events[-1][1]["saved_favorites"] == []

        # Deleting a non-existent favorite returns deleted=False without error.
        delete_handler(
            hass,
            user_conn,
            delete_schema(
                {
                    "id": 6,
                    "type": WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
                    "favorite_id": "missing",
                }
            ),
        )
        await hass.async_block_till_done()
        assert user_conn.results[-1][1]["deleted"] is False

        unsub_house()
        unsub_cv()
        await hass.config_entries.async_unload(entry.entry_id)
