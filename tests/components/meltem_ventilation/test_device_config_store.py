"""Tests for persistent device-configuration storage, pruning, debouncing, and lifecycle."""

from __future__ import annotations

import json
from datetime import UTC, datetime
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers.storage import Store
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import (
    _async_cleanup_failed_setup,
    async_remove_entry,
    async_setup_entry,
)
from custom_components.meltem_ventilation.const import CONF_PORT, DOMAIN
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.device_config_store import (
    MAX_STORED_ROOMS,
    SAVE_DELAY_SECONDS,
    STORAGE_KEY_PREFIX,
    STORAGE_VERSION,
    DeviceConfigStore,
)
from custom_components.meltem_ventilation.filter_maintenance import FilterMaintenanceStore
from custom_components.meltem_ventilation.models import RoomConfig, ScheduleSwitchPoint
from custom_components.meltem_ventilation.units import unit_subentry_data

from .common import TEST_ENTRY_ID, TEST_STABLE_PORT

_NOW = datetime(2026, 12, 30, 8, 0, 0, tzinfo=UTC)
_NOW_ISO = _NOW.isoformat()


def _mock_store(loaded: object = None) -> MagicMock:
    store = MagicMock(spec=Store)
    store.async_load = AsyncMock(return_value=loaded)
    store.async_save = AsyncMock()
    store.async_delay_save = MagicMock()
    store.async_remove = AsyncMock()
    return store


def _point(
    slot: int = 0,
    day: int = 0,
    hour: int = 8,
    minute: int = 0,
    mode: str = "medium",
    supply: int | None = None,
    extract: int | None = None,
) -> ScheduleSwitchPoint:
    return ScheduleSwitchPoint(
        slot=slot,
        day_of_week=day,
        hour=hour,
        minute=minute,
        mode=mode,
        supply_airflow=supply,
        extract_airflow=extract,
    )


class TestDeviceConfigStorePersistence:
    async def test_storage_key_version_roundtrip_and_remove(self, hass: HomeAssistant) -> None:
        store = await DeviceConfigStore.async_create(hass, TEST_ENTRY_ID)
        assert store._store is not None
        assert store._store.key == f"{STORAGE_KEY_PREFIX}_{TEST_ENTRY_ID}"
        assert store._store.version == STORAGE_VERSION

        ts_tag = store.set_tag("unit_1", "intensive_airflow", 80, synced_at=_NOW, debounce=False)
        store.set_tag("unit_1", "standby_close_flaps", True, synced_at=_NOW, debounce=False)
        store.set_tag(
            "unit_1",
            "temperature_program_min_supply_temp",
            12.5,
            synced_at=_NOW,
            debounce=False,
        )
        ts_sched = store.set_schedule(
            "unit_1",
            [
                _point(0, 0, 7, 30, "medium"),
                _point(1, 2, 22, 0, "manual", supply=40),
                _point(2, 4, 10, 15, "unbalanced", supply=50, extract=20),
            ],
            synced_at=_NOW,
            debounce=False,
        )
        assert ts_tag == _NOW_ISO
        assert ts_sched == _NOW_ISO
        await store.async_save_now()

        reloaded = await DeviceConfigStore.async_create(hass, TEST_ENTRY_ID)
        assert reloaded.tag_value("unit_1", "intensive_airflow") == 80
        assert reloaded.tag_value("unit_1", "standby_close_flaps") is True
        assert reloaded.tag_value("unit_1", "temperature_program_min_supply_temp") == 12.5
        assert reloaded.tag_synced_at("unit_1", "intensive_airflow") == _NOW_ISO
        assert reloaded.room_tags("unit_1")["intensive_airflow"] == 80
        assert reloaded.room_config("unit_1").tags_synced_at["intensive_airflow"] == _NOW_ISO
        assert reloaded.room_schedule_synced_at("unit_1") == _NOW_ISO
        assert len(reloaded.room_schedule("unit_1")) == 3
        assert reloaded.room_schedule("unit_1")[2] == _point(
            2, 4, 10, 15, "unbalanced", supply=50, extract=20
        )

        await DeviceConfigStore.async_remove(hass, TEST_ENTRY_ID)
        after_remove = await DeviceConfigStore.async_create(hass, TEST_ENTRY_ID)
        assert after_remove.tag_value("unit_1", "intensive_airflow") is None
        assert after_remove.room_schedule("unit_1") == []

    async def test_debounced_coalesce_and_immediate_save(self, clock: SimpleNamespace) -> None:
        raw = _mock_store()
        store = DeviceConfigStore(raw, None)

        store.set_tag("unit_1", "intensive_airflow", 80, synced_at=_NOW)
        assert raw.async_delay_save.call_count == 1
        data_cb, delay = raw.async_delay_save.call_args.args
        assert delay == SAVE_DELAY_SECONDS

        # Second write within 5 s coalesces without rescheduling.
        clock.now += 2.0
        store.set_tag("unit_1", "intensive_duration", 15, synced_at=_NOW)
        assert raw.async_delay_save.call_count == 1

        # Simulate HA firing the delayed save callback.
        payload = data_cb()
        assert payload["version"] == STORAGE_VERSION
        assert payload["rooms"]["unit_1"]["tags"] == {
            "intensive_airflow": 80,
            "intensive_duration": 15,
        }

        # Next write schedules again respecting interval.
        clock.now += 1.0
        store.set_tag("unit_1", "keypad_low_airflow", 10, synced_at=_NOW)
        assert raw.async_delay_save.call_count == 2

        # Immediate save flushes pending debounced changes.
        await store.async_save_now()
        raw.async_save.assert_awaited_once()

        # Calling async_save_now when clean is a no-op.
        await store.async_save_now()
        assert raw.async_save.await_count == 1

    async def test_flush_restores_dirty_on_error_and_close_stops_writes(self) -> None:
        raw = _mock_store()
        raw.async_save.side_effect = RuntimeError("disk full")
        store = DeviceConfigStore(raw, None)
        store.set_tag("unit_1", "intensive_airflow", 70, synced_at=_NOW, debounce=False)

        with pytest.raises(RuntimeError, match="disk full"):
            await store.async_flush()
        assert store._dirty is True

        raw.async_save.side_effect = None
        await store.async_flush()
        assert store._dirty is False

        # Unknown tag key is ignored cleanly.
        store.set_tag("unit_1", "nonexistent_tag", 10, synced_at=_NOW)
        assert store._dirty is False

        store.close()
        store.set_tag("unit_1", "intensive_airflow", 90, synced_at=_NOW)
        store.set_schedule("unit_1", [_point()], synced_at=_NOW)
        assert store.remove_tag("unit_1", "intensive_airflow") is False
        assert store.prune_for_rooms([]) is False
        await store.async_save_now()
        assert store.tag_value("unit_1", "intensive_airflow") == 70

    async def test_in_memory_store_noops_persistence(self) -> None:
        store = DeviceConfigStore.in_memory()
        store.set_tag("unit_1", "intensive_airflow", 60, synced_at=_NOW)
        await store.async_save_now()
        await store.async_flush()
        assert store.tag_value("unit_1", "intensive_airflow") == 60


class TestDeviceConfigStoreCorruptionAndPruning:
    async def test_load_recovers_from_exceptions_and_malformed_shapes(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        with patch.object(Store, "async_load", side_effect=OSError("corrupt json")):
            store = await DeviceConfigStore.async_create(hass, TEST_ENTRY_ID)
        assert store.room_tags("unit_1") == {}

        with patch.object(Store, "async_load", return_value=["not", "a", "dict"]):
            store = await DeviceConfigStore.async_create(hass, TEST_ENTRY_ID)
        assert store.room_tags("unit_1") == {}

        raw = _mock_store()
        store_bad_rooms = DeviceConfigStore(raw, {"rooms": ["bad"]})
        assert store_bad_rooms.room_tags("unit_1") == {}
        assert "malformed" in caplog.text.lower()

        store_no_rooms = DeviceConfigStore(raw, {"version": 1})
        assert store_no_rooms.room_tags("unit_1") == {}

    def test_load_filters_corrupt_tags_timestamps_and_schedules(
        self, caplog: pytest.LogCaptureFixture
    ) -> None:
        raw = _mock_store()
        stored = {
            "rooms": {
                "": {"tags": {"intensive_airflow": 80}},
                "bad\nkey": {"tags": {"intensive_airflow": 80}},
                "not_a_map": "oops",
                "bad_types": {
                    "tags": "not-a-map",
                    "tags_synced_at": "not-a-map",
                    "schedule": "not-a-list",
                    "schedule_synced_at": _NOW_ISO,
                },
                "unit_1": {
                    "tags": {
                        "intensive_airflow": 80,
                        "intensive_duration": True,  # bool rejected for int tag
                        "keypad_low_airflow": 999,  # out of range
                        "standby_close_flaps": 1,  # int rejected for switch tag
                        "filter_buzzer_enabled": False,
                        "temperature_program_min_supply_temp": 12.5,
                        "temperature_program_max_supply_temp": 12.3,  # non-half-step
                        "unknown_service_tag": 42,
                        123: 10,  # non-str key
                    },
                    "tags_synced_at": {
                        "intensive_airflow": _NOW_ISO,
                        "filter_buzzer_enabled": "not-a-timestamp",
                        "keypad_high_airflow": _NOW_ISO,  # orphan timestamp ignored
                    },
                    "schedule": [
                        {
                            "slot": 0,
                            "day_of_week": 0,
                            "hour": 8,
                            "minute": 0,
                            "mode": "medium",
                            "supply_airflow": None,
                            "extract_airflow": None,
                        },
                        {"slot": 1, "day_of_week": 9, "hour": 8, "minute": 0, "mode": "medium"},
                    ],
                    "schedule_synced_at": _NOW_ISO,
                },
                "unit_2": {
                    "tags": {"temperature_program_min_supply_temp": "nan"},
                    "schedule": [
                        {"slot": "bad"},
                        "not-a-dict",
                    ],
                    "schedule_synced_at": _NOW_ISO,
                },
                "unit_3": {
                    "schedule": [
                        {
                            "slot": 0,
                            "day_of_week": 0,
                            "hour": 7,
                            "minute": 0,
                            "mode": "manual",
                            "supply_airflow": "bad",
                            "extract_airflow": None,
                        }
                    ]
                },
                "unit_4": {
                    "schedule": [
                        {
                            "slot": 0,
                            "day_of_week": 0,
                            "hour": 7,
                            "minute": 0,
                            "mode": "unbalanced",
                            "supply_airflow": 40,
                            "extract_airflow": "bad",
                        }
                    ]
                },
                "unit_5": {
                    "schedule": None,
                    "schedule_synced_at": _NOW_ISO,
                },
            }
        }
        store = DeviceConfigStore(raw, stored)
        assert store.tag_value("unit_1", "intensive_airflow") == 80
        assert store.tag_value("unit_1", "filter_buzzer_enabled") is False
        assert store.tag_value("unit_1", "temperature_program_min_supply_temp") == 12.5
        assert store.tag_value("unit_1", "temperature_program_max_supply_temp") is None
        assert store.tag_value("unit_1", "intensive_duration") is None
        assert store.tag_value("unit_1", "standby_close_flaps") is None
        assert store.tag_synced_at("unit_1", "intensive_airflow") == _NOW_ISO
        assert store.tag_synced_at("unit_1", "filter_buzzer_enabled") is None
        # Corrupt schedule entry drops whole room schedule and clears schedule_synced_at.
        assert store.room_schedule("unit_1") == []
        assert store.room_schedule_synced_at("unit_1") is None
        assert store.room_schedule("unit_2") == []
        assert store.room_schedule("unit_3") == []
        assert store.room_schedule("unit_4") == []
        assert store.room_schedule_synced_at("unit_5") == _NOW_ISO
        assert "Recovered Meltem device configuration cache" in caplog.text

    def test_load_enforces_max_stored_rooms_cap(self) -> None:
        raw = _mock_store()
        stored = {
            "rooms": {
                f"room_{idx}": {"tags": {"intensive_airflow": 50}}
                for idx in range(MAX_STORED_ROOMS + 10)
            }
        }
        store = DeviceConfigStore(raw, stored)
        assert len(store._rooms) == MAX_STORED_ROOMS

    def test_prune_for_rooms_and_remove_tag(self) -> None:
        raw = _mock_store()
        store = DeviceConfigStore(raw, None)
        # unit_1 starts as ii_fc_voc, then changes profile to s_plain
        store.set_tag("unit_1", "intensive_airflow", 80, synced_at=_NOW, debounce=False)
        store.set_tag("unit_1", "two_sensor_voc_enabled", True, synced_at=_NOW, debounce=False)
        store.set_tag("unit_1", "night_ventilation_duration", 300, synced_at=_NOW, debounce=False)
        store.set_tag(
            "unit_1", "temperature_program_min_supply_temp", 5.0, synced_at=_NOW, debounce=False
        )
        store.set_schedule(
            "unit_1",
            [
                _point(0, 0, 8, 0, "medium"),
                _point(1, 0, 12, 0, "automatic"),
            ],
            synced_at=_NOW,
            debounce=False,
        )
        # unit_2 only has a VOC tag, so switching to ii_plain empties and removes it
        store.set_tag("unit_2", "two_sensor_voc_threshold", 1000, synced_at=_NOW, debounce=False)
        # unit_3 is removed from config
        store.set_tag("unit_3", "intensive_airflow", 50, synced_at=_NOW, debounce=False)
        # unit_4 stays compatible and untouched
        store.set_tag("unit_4", "intensive_airflow", 60, synced_at=_NOW, debounce=False)

        rooms = [
            RoomConfig(key="unit_1", name="U1", profile="s_plain", slave=2),
            RoomConfig(key="unit_2", name="U2", profile="ii_plain", slave=3),
            RoomConfig(key="unit_4", name="U4", profile="ii_plain", slave=5),
        ]
        assert store.prune_for_rooms(rooms) is True
        assert store.prune_for_rooms(rooms) is False

        assert store.tag_value("unit_1", "intensive_airflow") == 80
        assert store.tag_value("unit_1", "two_sensor_voc_enabled") is None
        assert store.tag_value("unit_1", "night_ventilation_duration") is None
        assert store.tag_value("unit_1", "temperature_program_min_supply_temp") is None
        assert store.room_schedule("unit_1") == [_point(0, 0, 8, 0, "medium")]
        # Dropping an incompatible schedule point invalidates schedule_synced_at.
        assert store.room_schedule_synced_at("unit_1") is None
        assert "unit_2" not in store._rooms
        assert "unit_3" not in store._rooms
        assert store.tag_value("unit_4", "intensive_airflow") == 60

        # remove_tag purges tag and drops empty room cleanly.
        assert store.remove_tag("unit_4", "missing_tag") is False
        assert store.remove_tag("unit_4", "intensive_airflow") is True
        assert "unit_4" not in store._rooms
        assert store.remove_tag("unit_1", "intensive_airflow") is True
        assert store.tag_value("unit_1", "intensive_airflow") is None
        assert "unit_1" in store._rooms

    def test_diagnostics_is_json_safe_sorted_and_redacted(self) -> None:
        raw = _mock_store()
        store = DeviceConfigStore(raw, None)
        store.set_tag("unit_1", "intensive_airflow", 80, synced_at=_NOW, debounce=False)
        diag = store.diagnostics(
            unsupported_tags={"unit_1": frozenset({"keypad_key4_supply_airflow", "tag_a"})},
            last_errors={
                "unit_1": "Failed on /dev/ttyACM0 for R1A2B3C at 192.0.2.10:5020",
                "unit_2": "Timeout",
            },
            secrets=("/dev/ttyACM0",),
        )
        encoded = json.dumps(diag)
        decoded = json.loads(encoded)
        assert decoded["unit_1"]["unsupported_tags"] == ["keypad_key4_supply_airflow", "tag_a"]
        assert "/dev/ttyACM0" not in decoded["unit_1"]["last_error"]
        assert "R1A2B3C" not in decoded["unit_1"]["last_error"]
        assert "192.0.2.10" not in decoded["unit_1"]["last_error"]
        assert decoded["unit_2"]["schedule_count"] == 0
        assert decoded["unit_2"]["last_error"] == "Timeout"

        scoped = store.diagnostics(valid_room_keys=("unit_1",))
        assert list(scoped) == ["unit_1"]
        # Calling diagnostics() with no optional kwargs still includes stored rooms cleanly.
        bare = store.diagnostics()
        assert list(bare) == ["unit_1"]
        # Non-mapping switchpoint entry inside schedule list recovers cleanly.
        bad_item_store = DeviceConfigStore(raw, {"rooms": {"u": {"schedule": ["not-a-dict"]}}})
        assert bad_item_store.room_schedule("u") == []


class TestDeviceConfigStoreLifecycleWiring:
    async def test_setup_entry_prunes_and_cleanup_and_remove_wire_store(
        self, hass: HomeAssistant
    ) -> None:
        entry = MockConfigEntry(
            domain=DOMAIN,
            title="Meltem",
            data={CONF_PORT: TEST_STABLE_PORT},
            subentries_data=[
                unit_subentry_data(
                    {"key": "unit_1", "name": "Unit 1", "slave": 2, "profile": "ii_plain"}
                )
            ],
            version=2,
            minor_version=2,
            source="user",
        )
        entry.add_to_hass(hass)

        # Seed stale room + incompatible tag before setup.
        seeded = await DeviceConfigStore.async_create(hass, entry.entry_id)
        seeded.set_tag("unit_1", "intensive_airflow", 75, synced_at=_NOW, debounce=False)
        seeded.set_tag("unit_1", "two_sensor_voc_enabled", True, synced_at=_NOW, debounce=False)
        seeded.set_tag("ghost_room", "intensive_airflow", 50, synced_at=_NOW, debounce=False)
        await seeded.async_save_now()

        with (
            patch(
                "custom_components.meltem_ventilation.flow_helpers.resolve_preferred_port_path",
                side_effect=lambda port: port,
            ),
            patch("custom_components.meltem_ventilation.MeltemModbusClient", autospec=True),
            patch(
                "custom_components.meltem_ventilation.MeltemDataUpdateCoordinator",
                autospec=True,
            ) as coord_cls,
            patch.object(hass.config_entries, "async_forward_entry_setups", autospec=True),
            patch.object(
                entry,
                "async_create_background_task",
                side_effect=lambda _hass, coro, _name, **_kwargs: coro.close(),
            ),
        ):
            coord_cls.return_value.polling_stopped = False
            assert await async_setup_entry(hass, entry) is True
            passed_store = coord_cls.call_args.kwargs["device_config_store"]
            assert isinstance(passed_store, DeviceConfigStore)
            assert passed_store.tag_value("unit_1", "intensive_airflow") == 75
            assert passed_store.tag_value("unit_1", "two_sensor_voc_enabled") is None
            assert passed_store.tag_value("ghost_room", "intensive_airflow") is None

        # Cleanup on failed setup before coordinator creation closes & flushes store.
        cumul = CumulativeDiagnostics(_mock_store(), None)
        filt = FilterMaintenanceStore(_mock_store(), None)
        dev_raw = _mock_store()
        dev_store = DeviceConfigStore(dev_raw, None)
        dev_store.set_tag("unit_1", "intensive_airflow", 65, synced_at=_NOW, debounce=False)
        await _async_cleanup_failed_setup(
            hass,
            entry,
            cumulative_diagnostics=cumul,
            filter_maintenance=filt,
            device_config_store=dev_store,
            client=None,
            coordinator=None,
            forwarded=False,
            sync_sidebar=False,
        )
        assert dev_store._closed is True
        dev_raw.async_save.assert_awaited_once()

        # async_remove_entry removes DeviceConfigStore even if another remove fails.
        with (
            patch.object(CumulativeDiagnostics, "async_remove", new=AsyncMock(return_value=None)),
            patch.object(
                FilterMaintenanceStore,
                "async_remove",
                new=AsyncMock(side_effect=RuntimeError("filter remove failed")),
            ),
            patch.object(
                DeviceConfigStore, "async_remove", new=AsyncMock(return_value=None)
            ) as remove_dev,
            pytest.raises(RuntimeError, match="filter remove failed"),
        ):
            await async_remove_entry(hass, entry)
        remove_dev.assert_awaited_once_with(hass, entry.entry_id)
