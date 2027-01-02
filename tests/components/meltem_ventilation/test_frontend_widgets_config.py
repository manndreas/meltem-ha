"""Tests for frontend unit settings, device config hub, and schedule widget payload builders."""

from __future__ import annotations

from dataclasses import replace
from datetime import timedelta

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from modbus_connection import GatewayPathUnavailableError, GatewayTargetError

from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    DOMAIN,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator import (
    ROOM_UNAVAILABLE_AFTER_FAILURES,
)
from custom_components.meltem_ventilation.frontend import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_dashboard_config,
    build_device_config_hub_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_schedule_response,
    build_unit_settings_response,
)
from custom_components.meltem_ventilation.frontend._widget_common import (
    _format_write_value,
)
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    classify_transport_error,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomReadError,
    RoomState,
)

from ._frontend_helpers import (
    attach_loaded_entry,
    register_unit_entities,
)
from ._frontend_widget_helpers import (
    _by_key,
)
from .common import (
    with_fresh_read_groups,
)


class TestUnitSettingsWidget:
    async def test_curves_write_status_expiration_and_opt_in_external_input(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=35,
                humidity_starting_point=60,
                humidity_min_level=20,
                humidity_max_level=70,
                co2_starting_point=800,
                co2_min_level=20,
                co2_max_level=80,
            ),
            "flow",
            "control_settings",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        hass.config_entries.async_update_entry(
            entry, data={CONF_PORT: "/dev/serial/by-id/usb-secret-gw"}
        )
        living_dev = dr.async_get(hass).async_get_device_by_identifier(
            room_identifier("slave_2"), entry.entry_id
        )
        assert living_dev is not None
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("number", "humidity_starting_point"),
                ("number", "humidity_min_level"),
                ("number", "humidity_max_level"),
                ("number", "co2_starting_point"),
                ("number", "co2_min_level"),
                ("number", "co2_max_level"),
            ],
        )

        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:humidity_starting_point", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "control_setting:humidity_starting_point",
            WriteStatus.CONFIRMED,
            actual_value=60,
        )
        coord._optional_reads.store_external_input_value("slave_2", "external_input_level", 70)

        settings = build_unit_settings_response(hass, unit="slave_2", language="en", is_admin=True)
        assert settings["found"] is True
        assert settings["operation_mode"] is None
        assert settings["supports_humidity_control"] is True
        assert settings["supports_co2_control"] is True
        assert settings["device_url"] == f"/config/devices/device/{living_dev.id}"
        assert settings["humidity_settings"][0]["value"] == 60
        assert settings["humidity_settings"][0]["write_status"] == "confirmed"
        # External input stays strictly opt-in (disabled -> value hidden even if cached).
        assert settings["external_input_enabled"] is False
        assert settings["external_input_settings"][0]["value"] is None

        # Failed write detail redacts secrets; expired setting confirmation is pruned cleanly;
        # CO2 mismatch formats with ppm unit.
        coord.write_confirmations.set_status(
            "slave_2",
            "control_setting:humidity_starting_point",
            WriteStatus.FAILED,
            error="port /dev/serial/by-id/usb-secret-gw failed for R00A123",
        )
        redacted = build_unit_settings_response(hass, unit="slave_2", language="en", is_admin=True)
        hum_failed = redacted["humidity_settings"][0]
        assert hum_failed["write_status_detail"] is not None
        assert "failed for" in hum_failed["write_status_detail"]
        assert "usb-secret-gw" not in hum_failed["write_status_detail"]
        assert "R00A123" not in hum_failed["write_status_detail"]

        old_setting = coord.write_confirmations.by_room["slave_2"][
            "control_setting:humidity_starting_point"
        ]
        coord.write_confirmations.by_room["slave_2"]["control_setting:humidity_starting_point"] = (
            replace(
                old_setting,
                started_at=ts - timedelta(seconds=900),
                started_monotonic=(old_setting.started_monotonic or 0.0) - 900.0,
            )
        )
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:co2_starting_point", 800, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:co2_starting_point", WriteStatus.MISMATCH, actual_value=750
        )
        after_expiry = build_unit_settings_response(hass, unit="slave_2", language="en")
        assert after_expiry["humidity_settings"][0]["write_status"] is None
        assert after_expiry["humidity_settings"][0]["write_status_detail"] is None
        co2_mm = after_expiry["co2_settings"][0]
        assert co2_mm["write_status"] == "mismatch"
        assert co2_mm["write_status_detail"] == "Expected 800\u00a0ppm, unit reported 750\u00a0ppm."

        # Enabling one external input entity on plain unit exposes value and write failure detail.
        register_unit_entities(hass, entry, "slave_3", [("number", "external_input_level")])
        coord.set_external_input_enabled("slave_3", "external_input_level", True)
        coord._optional_reads.store_external_input_value("slave_3", "external_input_level", 60)
        coord.write_confirmations.record_pending(
            "slave_3", "external_input:external_input_level", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_3", "external_input:external_input_level", WriteStatus.FAILED, error="bus busy"
        )
        bath_settings = build_unit_settings_response(
            hass, unit="slave_3", language="en", is_admin=True
        )
        assert bath_settings["supports_humidity_control"] is False
        assert bath_settings["external_input_enabled"] is True
        assert bath_settings["external_input_settings"][0]["value"] == 60
        assert bath_settings["external_input_settings"][0]["write_status"] == "failed"
        assert bath_settings["external_input_settings"][0]["write_status_detail"] == "bus busy"

    async def test_unit_settings_respects_supported_keys_offline_gating_and_minute_units(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        restricted = RoomConfig(
            key="slave_2",
            name="Restricted",
            profile="ii_fc",
            slave=2,
            supported_entity_keys=frozenset(
                {"supply_level", "extract_level", "external_input_on_delay"}
            ),
        )
        state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                humidity_starting_point=60,
                co2_starting_point=800,
                humidity_extract_air=50,
                co2_extract_air=700,
            ),
            "flow",
            "air_quality",
            "control_settings",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[restricted],
            states={"slave_2": state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(hass, entry, "slave_2", [("number", "external_input_on_delay")])
        coord.set_external_input_enabled("slave_2", "external_input_on_delay", True)
        coord._optional_reads.store_external_input_value("slave_2", "external_input_on_delay", 10)
        coord.write_confirmations.record_pending(
            "slave_2", "external_input:external_input_on_delay", 10, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "external_input:external_input_on_delay",
            WriteStatus.MISMATCH,
            actual_value=5,
        )

        # Restricted supported_entity_keys suppresses unsupported curves and formats minute units.
        en_payload = build_unit_settings_response(hass, unit="slave_2", language="en")
        assert en_payload["supports_humidity_control"] is False
        assert en_payload["supports_co2_control"] is False
        assert en_payload["humidity_settings"] == []
        assert en_payload["co2_settings"] == []
        assert en_payload["humidity_extract_air"] is None
        assert en_payload["co2_extract_air"] is None
        delay_en = _by_key(en_payload["external_input_settings"], "external_input_on_delay")
        assert delay_en["value"] == 10
        assert delay_en["write_status"] == "mismatch"
        assert delay_en["write_status_detail"] == "Expected 10\u00a0min, unit reported 5\u00a0min."

        de_payload = build_unit_settings_response(hass, unit="slave_2", language="de")
        delay_de = _by_key(de_payload["external_input_settings"], "external_input_on_delay")
        assert (
            delay_de["write_status_detail"] == "Erwartet: 10\u00a0Min., Gerät meldet: 5\u00a0Min.."
        )

        # Offline unit hides cached external-input values while preserving enabled state & write badge.
        coord.room_runtime("slave_2").read_failures = 3
        offline = build_unit_settings_response(hass, unit="slave_2", language="en")
        assert offline["available"] is False
        assert offline["external_input_enabled"] is True
        delay_offline = _by_key(offline["external_input_settings"], "external_input_on_delay")
        assert delay_offline["value"] is None
        assert delay_offline["write_status"] == "mismatch"

    async def test_unit_settings_decouples_device_and_control_settings_from_disabled_entities(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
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
                humidity_extract_air=52,
                co2_extract_air=710,
            ),
            "flow",
            "flow_control",
            "air_quality",
            "control_settings",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        ts = dt_util.utcnow()
        coord.device_config.store.set_tag(
            "slave_2", "keypad_low_airflow", 15, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_2", "standby_close_flaps", True, synced_at=ts, debounce=False
        )
        coord.device_config.mark_tag_unsupported("slave_2", "intensive_airflow")
        coord._optional_reads.store_external_input_value("slave_2", "external_input_level", 70)

        # Register device, control, and external-input entities as disabled in the entity registry.
        ent_reg = er.async_get(hass)
        for domain, key in (
            ("number", "keypad_low_airflow"),
            ("switch", "standby_close_flaps"),
            ("number", "humidity_starting_point"),
            ("number", "co2_starting_point"),
            ("number", "external_input_level"),
        ):
            ent_reg.async_get_or_create(
                domain,
                DOMAIN,
                room_entity_unique_id(entry.entry_id, "slave_2", key),
                config_entry=entry,
                disabled_by=er.RegistryEntryDisabler.USER,
            )

        # Admin: supported device & control settings stay enabled with entity_id=None;
        # unsupported device settings and disabled external-input settings stay disabled.
        admin_payload = build_unit_settings_response(
            hass, unit="slave_2", language="en", is_admin=True
        )
        assert admin_payload["can_manage"] is True
        low = admin_payload["device_settings"]["keypad_low_airflow"]
        assert low["enabled"] is True
        assert low["entity_id"] is None
        assert low["value"] == 15
        assert low["synced"] is True

        flaps = admin_payload["device_switches"]["standby_close_flaps"]
        assert flaps["enabled"] is True
        assert flaps["entity_id"] is None
        assert flaps["value"] is True
        assert flaps["synced"] is True

        unsupported = admin_payload["device_settings"]["intensive_airflow"]
        assert unsupported["enabled"] is False
        assert unsupported["entity_id"] is None
        assert unsupported["value"] is None

        for fields in (admin_payload["humidity_settings"], admin_payload["co2_settings"]):
            assert len(fields) == 3
            for field in fields:
                assert field["enabled"] is True
                assert field["entity_id"] is None

        assert admin_payload["external_input_enabled"] is False
        for ext_field in admin_payload["external_input_settings"]:
            assert ext_field["enabled"] is False
            assert ext_field["entity_id"] is None
            assert ext_field["value"] is None

        # Non-admin: can_manage=False, entity_id=None, device_url=None, external_input disabled.
        non_admin_payload = build_unit_settings_response(
            hass, unit="slave_2", language="en", is_admin=False
        )
        assert non_admin_payload["can_manage"] is False
        assert non_admin_payload["device_url"] is None
        assert non_admin_payload["external_input_enabled"] is False
        assert non_admin_payload["device_settings"]["keypad_low_airflow"]["enabled"] is True
        assert non_admin_payload["device_settings"]["keypad_low_airflow"]["entity_id"] is None
        assert non_admin_payload["device_switches"]["standby_close_flaps"]["enabled"] is True
        assert non_admin_payload["device_switches"]["standby_close_flaps"]["entity_id"] is None
        for fields in (non_admin_payload["humidity_settings"], non_admin_payload["co2_settings"]):
            for field in fields:
                assert field["enabled"] is True
                assert field["entity_id"] is None

        # Re-enabling an entity restores its entity_id for admins only.
        low_entry = ent_reg.async_get_entity_id(
            "number", DOMAIN, room_entity_unique_id(entry.entry_id, "slave_2", "keypad_low_airflow")
        )
        assert low_entry is not None
        ent_reg.async_update_entity(low_entry, disabled_by=None)
        re_enabled_admin = build_unit_settings_response(
            hass, unit="slave_2", language="en", is_admin=True
        )
        assert re_enabled_admin["device_settings"]["keypad_low_airflow"]["entity_id"] == low_entry
        re_enabled_user = build_unit_settings_response(
            hass, unit="slave_2", language="en", is_admin=False
        )
        assert re_enabled_user["device_settings"]["keypad_low_airflow"]["entity_id"] is None


class TestDeviceConfigAndScheduleWidgets:
    async def test_format_write_value_handles_float_units_and_fallback_objects(self) -> None:

        assert _format_write_value(21.5, "en", unit="%") == "21.5%"
        assert _format_write_value(21.5, "de", unit="%") == "21,5\u00a0%"
        assert _format_write_value(21.5, "de", unit="min") == "21,5\u00a0Min."
        assert _format_write_value(21.5, "en", unit="°C") == "21.5\u00a0°C"
        assert _format_write_value(21.5, "en") == "21.5"
        assert _format_write_value([1, 2], "en") == "[1, 2]"

    async def test_widgets_config_edge_helpers_and_blake2b_hygiene(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        from custom_components.meltem_ventilation.frontend import (
            build_device_config_hub_response,
            build_unit_schedule_response,
            build_unit_settings_response,
        )
        from custom_components.meltem_ventilation.frontend.widgets_config import (
            _cached_numeric_setting,
        )

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={
                "slave_2": with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=30, time_program_active=False),
                    "flow",
                    "flow_control",
                ),
                "slave_3": with_fresh_read_groups(
                    RoomState(supply_air_flow=30, extract_air_flow=30, time_program_active=False),
                    "flow",
                    "flow_control",
                ),
            },
        )
        ts = dt_util.utcnow()
        coord.device_config.store.set_tag(
            "slave_2", "keypad_low_airflow", 15, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_2", "standby_close_flaps", True, synced_at=ts, debounce=False
        )

        # Bool tags are rejected by _cached_numeric_setting.
        assert _cached_numeric_setting(coord, "slave_2", "standby_close_flaps") is None

        # Optimistic time_program takes precedence over polled flow_control state.
        monkeypatch.setattr(coord, "optimistic_time_program", lambda _k: True)
        sched = build_unit_schedule_response(hass, unit="slave_2", language="en", is_admin=True)
        assert sched["time_program_active"] is True
        assert 0 <= sched["today_minute_of_day"] < 1440

        # Local day-of-week and minute-of-day are derived from a single dt_util.now() sample
        # on both found and not-found schedule payloads.
        from datetime import datetime, timezone

        fixed_local = datetime(2026, 12, 23, 14, 35, 10, tzinfo=timezone(timedelta(hours=1)))
        now_calls = 0

        def _fake_now() -> datetime:
            nonlocal now_calls
            now_calls += 1
            return fixed_local

        monkeypatch.setattr(dt_util, "now", _fake_now)
        found_sched = build_unit_schedule_response(hass, unit="slave_2", language="en")
        assert found_sched["found"] is True
        assert found_sched["today_day_of_week"] == 2
        assert found_sched["today_minute_of_day"] == 14 * 60 + 35
        assert now_calls == 1

        missing_sched = build_unit_schedule_response(hass, unit="missing", language="en")
        assert missing_sched["found"] is False
        assert missing_sched["today_day_of_week"] == 2
        assert missing_sched["today_minute_of_day"] == 14 * 60 + 35
        assert now_calls == 2
        hub = build_device_config_hub_response(hass, language="en", is_admin=True)
        hub_by_key = {u["key"]: u for u in hub["units"]}
        assert hub_by_key["slave_2"]["time_program_active"] is True
        assert hub_by_key["slave_2"]["entity_id"] == "fan.living"
        assert hub_by_key["slave_3"]["entity_id"] == "fan.bath"
        assert [u["key"] for u in hub["units"]] == ["slave_3", "slave_2"]

        # RoomOverviewPayload exposes preset values without tags_synced_at (Blake2b hygiene).
        room_payload = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_payload["preset_low_airflow"] == 15
        assert "tags_synced_at" not in room_payload
        assert "device_settings_synced_at" not in room_payload

        # UnitSettingsPayload includes device_settings & device_switches with zero Modbus I/O.
        settings_payload = build_unit_settings_response(
            hass, unit="slave_2", language="en", is_admin=True
        )
        assert settings_payload["can_manage"] is True
        assert settings_payload["device_settings"]["keypad_low_airflow"]["value"] == 15
        assert settings_payload["device_switches"]["standby_close_flaps"]["value"] is True

    async def test_comfort_tags_payload_units_profile_counts_and_hub_majority_scope(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.frontend import (
            build_device_config_hub_response,
            build_unit_settings_response,
        )

        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc_voc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_fc", slave=3),
            RoomConfig(key="slave_4", name="Office", profile="ii_f", slave=4),
            RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5),
            RoomConfig(key="slave_6", name="Guest", profile="s_fc", slave=6),
            RoomConfig(key="slave_7", name="Utility", profile="s_f", slave=7),
            RoomConfig(key="slave_8", name="Bath", profile="s_plain", slave=8),
        ]
        fresh_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, time_program_active=False),
            "flow",
            "flow_control",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={r.key: fresh_state for r in rooms},
        )
        ts = dt_util.utcnow()

        # Seed identical visible DeviceConfigHub columns across Living & Bedroom,
        # while differing ONLY on keypad_enabled, mode_led_on_time, and status_led_on_time.
        for rk in ("slave_2", "slave_3"):
            coord.device_config.store.set_tag(
                rk, "keypad_low_airflow", 10, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "keypad_medium_airflow", 30, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "keypad_high_airflow", 60, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "intensive_airflow", 100, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "intensive_duration", 15, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "standby_pause_time", 60, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "standby_close_flaps", True, synced_at=ts, debounce=False
            )
            coord.device_config.store.set_tag(
                rk, "filter_buzzer_enabled", True, synced_at=ts, debounce=False
            )

        coord.device_config.store.set_tag(
            "slave_2", "keypad_enabled", True, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_2", "mode_led_on_time", 10, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_2", "status_led_on_time", 10, synced_at=ts, debounce=False
        )

        coord.device_config.store.set_tag(
            "slave_3", "keypad_enabled", False, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_3", "mode_led_on_time", 30, synced_at=ts, debounce=False
        )
        coord.device_config.store.set_tag(
            "slave_3", "status_led_on_time", 180, synced_at=ts, debounce=False
        )

        coord.device_config.store.set_tag(
            "slave_8", "keypad_enabled", False, synced_at=ts, debounce=False
        )

        # UnitSettingsPayload: M-WRG-II serializes mode_led_on_time & status_led_on_time with unit == "s" (never "m³/h"),
        # and keypad_enabled as a boolean switch.
        living_settings = build_unit_settings_response(
            hass, unit="slave_2", language="en", is_admin=True
        )
        assert living_settings["device_settings_total_count"] == 33
        assert living_settings["device_switches"]["keypad_enabled"]["value"] is True
        mode_led = living_settings["device_settings"]["mode_led_on_time"]
        status_led = living_settings["device_settings"]["status_led_on_time"]
        assert mode_led["unit"] == "s"
        assert mode_led["min_value"] == 0
        assert mode_led["max_value"] == 180
        assert mode_led["step"] == 1
        assert mode_led["value"] == 10
        assert status_led["unit"] == "s"
        assert status_led["min_value"] == 0
        assert status_led["max_value"] == 180
        assert status_led["value"] == 10

        # UnitSettingsPayload: M-WRG-S exposes keypad_enabled switch and omits M-WRG-II LED tags.
        bath_settings = build_unit_settings_response(
            hass, unit="slave_8", language="en", is_admin=True
        )
        assert bath_settings["device_settings_total_count"] == 21
        assert bath_settings["device_switches"]["keypad_enabled"]["value"] is False
        assert "mode_led_on_time" not in bath_settings["device_settings"]
        assert "status_led_on_time" not in bath_settings["device_settings"]

        # DeviceConfigHubPayload: reports exact 33-tag catalog counts per profile and keeps
        # majority-diff signatures scoped strictly to displayed columns (ignoring 19/122/132).
        hub = build_device_config_hub_response(hass, language="en", is_admin=True)
        counts_by_profile = {u["profile"]: u["total_tag_count"] for u in hub["units"]}
        assert counts_by_profile == {
            "ii_fc_voc": 33,
            "ii_fc": 29,
            "ii_f": 29,
            "ii_plain": 26,
            "s_fc": 24,
            "s_f": 24,
            "s_plain": 21,
        }
        living_row = _by_key(hub["units"], "slave_2")
        bedroom_row = _by_key(hub["units"], "slave_3")
        assert living_row["differs_from_majority"] is False
        assert living_row["differing_columns"] == []
        assert bedroom_row["differs_from_majority"] is False
        assert bedroom_row["differing_columns"] == []

    async def test_system_health_gateway_identity_clock_slots_and_pairing_gating(
        self, hass: HomeAssistant
    ) -> None:
        from datetime import timedelta

        from custom_components.meltem_ventilation.frontend.widgets_maintenance import (
            serialize_pairing_snapshot,
        )
        from custom_components.meltem_ventilation.gateway_pairing import PairingSnapshot
        from custom_components.meltem_ventilation.models import (
            GatewayClockStatus,
            GatewayIdentityInfo,
        )

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=30, extract_air_flow=30)},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        hass.config.time_zone = "Europe/Berlin"
        now = dt_util.utcnow()

        coord._gateway_identity = GatewayIdentityInfo(
            product_id=116808,
            software_version=65332,
            oem_number=107,
            software_build_date="2023-10-18",
            product_name="BRDG-02EM23",
        )
        sampled_earlier = now - timedelta(minutes=10)
        sampled_ts = round(sampled_earlier.timestamp())
        coord._gateway_clock_status = GatewayClockStatus(
            utc_timestamp=sampled_ts,
            local_timestamp=sampled_ts + 3600,
            uptime_seconds=500,
            dst_type=4,
            tz_offset_minutes=60,
        )
        coord._gateway_clock_read_at_utc = sampled_earlier

        # Admin sees identity, clock evaluation, free slots, can_manage_gateway=True, and pairing.
        admin_payload = build_system_health_response(hass, language="en", is_admin=True)
        gw = admin_payload["gateway"]
        assert gw is not None
        assert gw["model_id"] == "BRDG-02EM23"
        assert gw["sw_version"] == "65332"
        assert gw["sw_build_date"] == "2023-10-18"
        assert gw["clock_status"] == "synced"
        assert gw["free_slot_count"] == 14
        assert gw["free_slaves"] == list(range(3, 17))
        assert gw["max_units"] == 15
        assert admin_payload["can_manage_gateway"] is True
        assert admin_payload["pairing"] is not None
        assert admin_payload["pairing"]["status"] == "idle"
        assert admin_payload["self_test"] is not None
        assert admin_payload["self_test"]["can_run"] is True

        # Active pairing disables self_test.can_run and emits expires_at_utc.
        coord.pairing._snapshot = PairingSnapshot(
            status="running",
            mode="p2p",
            series_choice="auto",
            current_pass=1,
            total_passes=2,
            slave=3,
            started_at=now.isoformat(),
        )
        active_payload = build_system_health_response(hass, language="en", is_admin=True)
        assert active_payload["self_test"] is not None
        assert active_payload["self_test"]["can_run"] is False
        assert active_payload["pairing"] is not None
        assert active_payload["pairing"]["expires_at_utc"] == (
            (now + timedelta(seconds=45)).isoformat()
        )

        # Non-admin sees can_manage_gateway=False and pairing=None even during active pairing.
        user_payload = build_system_health_response(hass, language="en", is_admin=False)
        assert user_payload["can_manage_gateway"] is False
        assert user_payload["pairing"] is None

        # Unparseable/naive started_at and invalid HA timezone degrade cleanly.
        assert (
            serialize_pairing_snapshot(
                PairingSnapshot(status="running", started_at="not-a-timestamp")
            )["expires_at_utc"]
            is None
        )
        assert (
            serialize_pairing_snapshot(
                PairingSnapshot(status="running", total_passes=1, started_at="2026-12-30T12:00:00")
            )["expires_at_utc"]
            == "2026-12-30T12:00:45+00:00"
        )
        hass.config.time_zone = "Invalid/Timezone_Name"
        bad_tz_payload = build_system_health_response(hass, language="en", is_admin=True)
        assert bad_tz_payload["gateway"] is not None
        assert bad_tz_payload["gateway"]["clock_status"] == "unknown"

    async def test_whitespace_language_falls_back_to_hass_config_language(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.frontend import (
            build_device_config_hub_response,
            build_unit_schedule_response,
        )

        hass.config.language = "de"
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(hass, rooms=[living], states={"slave_2": RoomState()})

        assert build_house_overview_response(hass, language="  ")["language"] == "de"
        assert build_room_overview_response(hass, unit="slave_2", language="  ")["language"] == "de"
        assert build_cross_ventilation_response(hass, language="  ")["language"] == "de"
        assert build_climate_history_meta_response(hass, language="  ")["language"] == "de"
        assert build_climate_matrix_response(hass, language="  ")["language"] == "de"
        assert build_unit_settings_response(hass, unit="slave_2", language="  ")["language"] == "de"
        assert build_unit_schedule_response(hass, unit="slave_2", language="  ")["language"] == "de"
        assert build_device_config_hub_response(hass, language="  ")["language"] == "de"
        assert build_filter_maintenance_response(hass, language="  ")["language"] == "de"
        assert build_system_health_response(hass, language="  ")["language"] == "de"
        assert build_dashboard_config(hass, language="  ")["title"] == "Meltem Lüftung"

    async def test_transport_error_classification_and_non_admin_visibility(
        self, hass: HomeAssistant
    ) -> None:
        assert classify_transport_error(None, connection_type="serial") is None
        assert classify_transport_error("   ", connection_type="serial") is None
        assert (
            classify_transport_error(MeltemReadQuarantinedError(""), connection_type="serial")
            == "read_quarantined"
        )
        assert (
            classify_transport_error(
                "Skipped read because reads are paused", connection_type="rtu_over_tcp"
            )
            == "read_quarantined"
        )
        assert (
            classify_transport_error("Read quarantine active", connection_type="modbus_tcp")
            == "read_quarantined"
        )
        assert (
            classify_transport_error(
                MeltemConnectionError("Could not open /dev/ttyUSB0"),
                connection_type="serial",
            )
            == "serial_open"
        )
        assert (
            classify_transport_error(
                MeltemConnectionError("Could not open /dev/ttyUSB0"),
                connection_type="rtu_over_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                MeltemConnectionError(
                    "Could not open serial port socket://192.168.1.50:502: connection refused"
                ),
                connection_type="rtu_over_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                MeltemConnectionError(
                    "Could not open serial port socket://192.168.1.50:502: timed out"
                ),
                connection_type="rtu_over_tcp",
            )
            == "gateway_timeout"
        )
        assert (
            classify_transport_error(
                "Could not open serial port socket://192.168.1.50:502",
                connection_type="serial",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                "Could not connect to 192.168.1.50:502",
                connection_type="modbus_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                "Failed to connect to 192.168.1.50:502: timed out",
                connection_type="modbus_tcp",
            )
            == "gateway_timeout"
        )
        assert (
            classify_transport_error(
                "Connection is not established",
                connection_type="modbus_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                "Transport is not connected",
                connection_type="rtu_over_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                GatewayTargetError(),
                connection_type="rtu_over_tcp",
                is_unit_scope=True,
                gateway_disconnected=False,
            )
            == "unit_timeout"
        )
        assert (
            classify_transport_error(
                GatewayPathUnavailableError(),
                connection_type="modbus_tcp",
                is_unit_scope=True,
                gateway_disconnected=True,
            )
            == "gateway_timeout"
        )
        for gateway_exc_msg in (
            "Modbus exception 0x0A",
            "Modbus exception 0x0B",
            "Exception code 10",
            "Exception code 11",
            "ExceptionCode.GATEWAY_TARGET_DEVICE_FAILED_TO_RESPOND",
        ):
            assert (
                classify_transport_error(
                    gateway_exc_msg,
                    connection_type="serial",
                    is_unit_scope=True,
                    gateway_disconnected=False,
                )
                == "unit_timeout"
            )
            assert (
                classify_transport_error(
                    gateway_exc_msg,
                    connection_type="serial",
                    is_unit_scope=False,
                    gateway_disconnected=False,
                )
                == "gateway_timeout"
            )
        assert (
            classify_transport_error(
                MeltemConnectionError("Timed out connecting to gateway"),
                connection_type="rtu_over_tcp",
            )
            == "gateway_timeout"
        )
        assert (
            classify_transport_error(
                MeltemConnectionError("Lost the Meltem gateway"),
                connection_type="serial",
            )
            == "serial_open"
        )
        assert (
            classify_transport_error(
                MeltemConnectionError("Connection refused"),
                connection_type="rtu_over_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                "Network is unreachable",
                connection_type="modbus_tcp",
            )
            == "tcp_connect"
        )
        assert (
            classify_transport_error(
                "No answer from slave 3",
                connection_type="serial",
                is_unit_scope=True,
                gateway_disconnected=False,
            )
            == "unit_timeout"
        )
        assert (
            classify_transport_error(
                "No answer from slave 3",
                connection_type="serial",
                is_unit_scope=True,
                gateway_disconnected=True,
            )
            == "gateway_timeout"
        )
        assert (
            classify_transport_error(
                "Timed out waiting for gateway",
                connection_type="serial",
                is_unit_scope=False,
                gateway_disconnected=False,
            )
            == "gateway_timeout"
        )
        assert (
            classify_transport_error(
                MeltemModbusError("Illegal function 0x01"),
                connection_type="serial",
            )
            == "modbus_error"
        )

        # System health exposes error kinds to both admin and non-admin, while raw strings stay admin-only.
        ts = dt_util.utcnow()
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3),
        ]
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={"slave_2": RoomState(), "slave_3": RoomState()},
            transport_diag=transport_diag,
        )
        coord._last_job_error = MeltemModbusError("Timeout reading slave 3")
        coord.room_runtime("slave_3").last_read_error = RoomReadError("No answer from slave 3", ts)

        # While slave_3 is still initializing, transient boot errors are suppressed in System Health.
        init_health = build_system_health_response(hass, language="en", is_admin=True)
        bath_init = next(u for u in init_health["units"] if u["key"] == "slave_3")
        assert bath_init["initializing"] is True
        assert bath_init["last_room_error"] is None
        assert bath_init["last_room_error_kind"] is None

        # Once slave_3 reaches the failure threshold, error strings & classification surface.
        coord.room_runtime("slave_3").read_failures = ROOM_UNAVAILABLE_AFTER_FAILURES
        admin_health = build_system_health_response(hass, language="en", is_admin=True)
        assert admin_health["gateway"] is not None
        assert admin_health["gateway"]["last_job_error"] == "Timeout reading slave 3"
        assert admin_health["gateway"]["last_job_error_kind"] == "unit_timeout"
        bath_admin = next(u for u in admin_health["units"] if u["key"] == "slave_3")
        assert bath_admin["initializing"] is False
        assert bath_admin["last_room_error"] == "No answer from slave 3"
        assert bath_admin["last_room_error_kind"] == "unit_timeout"

        user_health = build_system_health_response(hass, language="en", is_admin=False)
        assert user_health["gateway"] is not None
        assert user_health["gateway"]["last_job_error"] is None
        assert user_health["gateway"]["last_job_error_kind"] is None
        assert user_health["gateway"]["model_id"] is None
        assert user_health["gateway"]["sw_version"] is None
        assert user_health["gateway"]["sw_build_date"] is None
        assert user_health["gateway"]["clock_status"] == "unknown"
        assert user_health["gateway"]["free_slaves"] == []
        assert user_health["gateway"]["free_slot_count"] == 0
        bath_user = next(u for u in user_health["units"] if u["key"] == "slave_3")
        assert bath_user["slave"] == -1
        assert bath_user["last_room_error"] is None
        assert bath_user["last_room_error_kind"] is None

        # When gateway disconnects, unit timeout reclassifies as gateway_timeout for admins,
        # while non-admin payloads keep transport error classifications hidden.
        transport_diag["seconds_since_any_answer"] = 120.0
        offline_admin = build_system_health_response(hass, language="en", is_admin=True)
        assert offline_admin["gateway"] is not None
        assert offline_admin["gateway"]["last_job_error_kind"] == "gateway_timeout"
        bath_offline_admin = next(u for u in offline_admin["units"] if u["key"] == "slave_3")
        assert bath_offline_admin["last_room_error_kind"] == "gateway_timeout"

        offline_user = build_system_health_response(hass, language="en", is_admin=False)
        assert offline_user["gateway"] is not None
        assert offline_user["gateway"]["last_job_error_kind"] is None
        bath_offline_user = next(u for u in offline_user["units"] if u["key"] == "slave_3")
        assert bath_offline_user["last_room_error_kind"] is None

    async def test_system_health_suppresses_historical_room_error_on_recovered_unit(
        self, hass: HomeAssistant
    ) -> None:
        now = dt_util.utcnow()
        older = now - timedelta(minutes=5)
        newer = now + timedelta(seconds=5)
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3),
        ]
        living_fresh = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40),
            "flow",
            "status",
        )
        bath_failing = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30),
            "flow",
        ).with_read_health(
            "status",
            ReadHealth(
                last_attempt=now,
                last_successful_read=older,
                consecutive_failures=1,
                last_error="No answer from slave 3",
            ),
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={"slave_2": living_fresh, "slave_3": bath_failing},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        # Historical error older than last successful update on a healthy unit.
        coord.room_runtime("slave_2").last_read_error = RoomReadError(
            "Could not open /dev/ttyUSB0", older
        )
        # Active error on a unit with a failing read group.
        coord.room_runtime("slave_3").last_read_error = RoomReadError(
            "No answer from slave 3", older
        )

        health = build_system_health_response(hass, language="en", is_admin=True)
        living_unit = next(u for u in health["units"] if u["key"] == "slave_2")
        bath_unit = next(u for u in health["units"] if u["key"] == "slave_3")
        assert living_unit["available"] is True
        assert living_unit["last_room_error"] is None
        assert living_unit["last_room_error_kind"] is None
        # Coordinator retains RoomRuntime.last_read_error untouched for HA Diagnostics downloads.
        assert coord.room_runtime("slave_2").last_read_error is not None

        assert bath_unit["available"] is True
        assert bath_unit["last_room_error"] == "No answer from slave 3"
        assert bath_unit["last_room_error_kind"] == "unit_timeout"

        # A brand-new error at/after last_successful_update is still surfaced on a healthy unit.
        coord.room_runtime("slave_2").last_read_error = RoomReadError(
            "No answer from slave 2", newer
        )
        health_new = build_system_health_response(hass, language="en", is_admin=True)
        living_new = next(u for u in health_new["units"] if u["key"] == "slave_2")
        assert living_new["last_room_error"] == "No answer from slave 2"
        assert living_new["last_room_error_kind"] == "unit_timeout"

    async def test_house_overview_suppresses_unit_offline_storm_on_gateway_outage(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        rooms = [
            RoomConfig(key=f"slave_{s}", name=f"Room {s}", profile="ii_fc", slave=s)
            for s in range(2, 8)
        ]
        failed = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        states = {room.key: RoomState().with_read_health("flow", failed) for room in rooms}
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 180.0}
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states=states,
            transport_diag=transport_diag,
        )
        for room in rooms:
            coord.room_runtime(room.key).read_failures = 4

        offline_house = build_house_overview_response(hass, language="en")
        assert offline_house["gateway_connected"] is False
        assert [a["code"] for a in offline_house["alerts"]] == ["gateway_offline"]

        # Once gateway answers again, each still-offline unit surfaces its own unit_offline alert.
        transport_diag["seconds_since_any_answer"] = 2.0
        online_house = build_house_overview_response(hass, language="en")
        assert online_house["gateway_connected"] is True
        assert [a["code"] for a in online_house["alerts"]] == ["unit_offline"] * 6

    async def test_gateway_connected_propagated_to_all_seven_remaining_builders(
        self, hass: HomeAssistant
    ) -> None:
        # Empty / unloaded payloads return gateway_connected=None.
        assert build_room_overview_response(hass, unit="slave_2")["gateway_connected"] is None
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_2")[
                "gateway_connected"
            ]
            is None
        )
        assert build_climate_history_meta_response(hass, scope="house")["gateway_connected"] is None
        assert build_climate_matrix_response(hass)["gateway_connected"] is None
        assert build_unit_settings_response(hass, unit="slave_2")["gateway_connected"] is None
        assert build_unit_schedule_response(hass, unit="slave_2")["gateway_connected"] is None
        assert build_device_config_hub_response(hass)["gateway_connected"] is None
        assert build_filter_maintenance_response(hass)["gateway_connected"] is None

        ts = dt_util.utcnow()
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3),
        ]
        failed = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        states = {
            "slave_2": RoomState().with_read_health("flow", failed),
            "slave_3": with_fresh_read_groups(
                RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
            ),
        }
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 180.0}
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states=states,
            transport_diag=transport_diag,
        )
        coord.room_runtime("slave_2").read_failures = 4

        # Gateway disconnected -> False across all 7 builders, and room overview suppresses unit_offline.
        room_offline = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_offline["gateway_connected"] is False
        assert room_offline["available"] is False
        assert "unit_offline" not in {a["code"] for a in room_offline["alerts"]}
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_2")[
                "gateway_connected"
            ]
            is False
        )
        assert (
            build_climate_history_meta_response(hass, scope="house")["gateway_connected"] is False
        )
        assert build_climate_matrix_response(hass)["gateway_connected"] is False
        assert build_unit_settings_response(hass, unit="slave_2")["gateway_connected"] is False
        assert build_unit_schedule_response(hass, unit="slave_2")["gateway_connected"] is False
        assert build_device_config_hub_response(hass)["gateway_connected"] is False
        assert build_filter_maintenance_response(hass)["gateway_connected"] is False

        # Gateway connected -> True across all 7 builders, and single offline room keeps unit_offline.
        transport_diag["seconds_since_any_answer"] = 2.0
        room_single_offline = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_single_offline["gateway_connected"] is True
        assert room_single_offline["available"] is False
        assert "unit_offline" in {a["code"] for a in room_single_offline["alerts"]}
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_2")[
                "gateway_connected"
            ]
            is True
        )
        assert build_climate_history_meta_response(hass, scope="house")["gateway_connected"] is True
        assert build_climate_matrix_response(hass)["gateway_connected"] is True
        assert build_unit_settings_response(hass, unit="slave_2")["gateway_connected"] is True
        assert build_unit_schedule_response(hass, unit="slave_2")["gateway_connected"] is True
        assert build_device_config_hub_response(hass)["gateway_connected"] is True
        assert build_filter_maintenance_response(hass)["gateway_connected"] is True

        # Missing room lookup on a loaded entry returns empty payload with gateway_connected=None.
        assert build_room_overview_response(hass, unit="slave_99")["gateway_connected"] is None
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_99")[
                "gateway_connected"
            ]
            is None
        )
        assert build_unit_settings_response(hass, unit="slave_99")["gateway_connected"] is None
        assert build_unit_schedule_response(hass, unit="slave_99")["gateway_connected"] is None

    async def test_startup_initializing_propagates_across_all_ten_ws_builders(
        self, hass: HomeAssistant
    ) -> None:
        """All 10 WS schemas report initializing state, suppress boot noise, and gate self-test."""
        now = dt_util.utcnow()
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3),
        ]
        ready_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                operation_mode="manual",
                days_until_filter_change=120,
                filter_change_due=False,
            ),
            "flow",
            "flow_control",
            "status",
            "filter",
            "control_settings",
        )
        transient_boot_fail = RoomState().with_read_health(
            "flow",
            ReadHealth(
                last_attempt=now,
                consecutive_failures=1,
                last_error="Acknowledge 0x05",
            ),
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={"slave_2": ready_state, "slave_3": transient_boot_fail},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        coord.room_runtime("slave_3").read_failures = 1
        coord.room_runtime("slave_3").last_read_error = RoomReadError("Acknowledge 0x05", now)

        assert coord.room_initializing("slave_2") is False
        assert coord.room_initializing("slave_3") is True
        assert coord.startup_in_progress is True

        # 1. House overview: top-level initializing, unit 2 False, unit 3 True, no unit_offline alert.
        house = build_house_overview_response(hass, language="en")
        assert house["initializing"] is True
        assert _by_key(house["units"], "slave_2")["initializing"] is False
        assert _by_key(house["units"], "slave_3")["initializing"] is True
        assert "unit_offline" not in {a["code"] for a in house["alerts"]}

        # 2. Room overview: per-room initializing and no premature unit_offline alert.
        room_ready = build_room_overview_response(hass, unit="slave_2", language="en")
        room_init = build_room_overview_response(hass, unit="slave_3", language="en")
        assert room_ready["initializing"] is False
        assert room_init["initializing"] is True
        assert "unit_offline" not in {a["code"] for a in room_init["alerts"]}

        # 3. Cross-ventilation: top-level and per-unit initializing.
        cv = build_cross_ventilation_response(hass, language="en")
        assert cv["initializing"] is True
        assert _by_key(cv["units"], "slave_2")["initializing"] is False
        assert _by_key(cv["units"], "slave_3")["initializing"] is True

        # 4. Climate history meta: house scope uses startup_in_progress; room scope uses room_initializing.
        assert build_climate_history_meta_response(hass, scope="house")["initializing"] is True
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_2")["initializing"]
            is False
        )
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_3")["initializing"]
            is True
        )

        # 5. Climate matrix: top-level and per-unit initializing.
        matrix = build_climate_matrix_response(hass, language="en")
        assert matrix["initializing"] is True
        assert _by_key(matrix["units"], "slave_2")["initializing"] is False
        assert _by_key(matrix["units"], "slave_3")["initializing"] is True

        # 6. Unit settings: per-room initializing.
        assert build_unit_settings_response(hass, unit="slave_2")["initializing"] is False
        assert build_unit_settings_response(hass, unit="slave_3")["initializing"] is True

        # 7. Unit schedule: per-room initializing.
        assert build_unit_schedule_response(hass, unit="slave_2")["initializing"] is False
        assert build_unit_schedule_response(hass, unit="slave_3")["initializing"] is True

        # 8. Device config hub: top-level and per-unit initializing.
        hub = build_device_config_hub_response(hass, language="en")
        assert hub["initializing"] is True
        assert _by_key(hub["units"], "slave_2")["initializing"] is False
        assert _by_key(hub["units"], "slave_3")["initializing"] is True

        # 9. Filter maintenance: top-level and per-unit initializing.
        filters = build_filter_maintenance_response(hass, language="en")
        assert filters["initializing"] is True
        by_unit = {item["unit_key"]: item for item in filters["filters"]}
        assert by_unit["slave_2"]["initializing"] is False
        assert by_unit["slave_3"]["initializing"] is True

        # 10. System health: gateway & unit initializing, suppressed boot error, self_test gated.
        health = build_system_health_response(hass, language="en", is_admin=True)
        assert health["gateway"] is not None
        assert health["gateway"]["initializing"] is True
        assert _by_key(health["units"], "slave_2")["initializing"] is False
        bath_health = _by_key(health["units"], "slave_3")
        assert bath_health["initializing"] is True
        assert bath_health["connectivity"] is None
        assert bath_health["last_room_error"] is None
        assert bath_health["last_room_error_kind"] is None
        # RoomRuntime.last_read_error stays intact for HA Diagnostics downloads.
        assert coord.room_runtime("slave_3").last_read_error is not None
        assert health["self_test"] is not None
        assert health["self_test"]["can_run"] is False

        # Once slave_3 receives data, startup completes and self-test becomes runnable.
        coord.data = {"slave_2": ready_state, "slave_3": ready_state}
        coord.room_runtime("slave_3").read_failures = 0
        assert coord.startup_in_progress is False
        health_ready = build_system_health_response(hass, language="en", is_admin=True)
        assert health_ready["gateway"] is not None
        assert health_ready["gateway"]["initializing"] is False
        assert health_ready["self_test"] is not None
        assert health_ready["self_test"]["can_run"] is True

        # All found=False fallback payloads report initializing=False.
        assert build_house_overview_response(hass, entry_id="missing")["initializing"] is False
        assert build_room_overview_response(hass, unit="missing")["initializing"] is False
        assert build_cross_ventilation_response(hass, entry_id="missing")["initializing"] is False
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="missing")["initializing"]
            is False
        )
        assert build_climate_matrix_response(hass, entry_id="missing")["initializing"] is False
        assert build_unit_settings_response(hass, unit="missing")["initializing"] is False
        assert build_unit_schedule_response(hass, unit="missing")["initializing"] is False
        assert build_device_config_hub_response(hass, entry_id="missing")["initializing"] is False
        assert build_filter_maintenance_response(hass, entry_id="missing")["initializing"] is False

    async def test_startup_group_warming_suppresses_boot_warnings_and_gates_self_test(
        self, hass: HomeAssistant
    ) -> None:
        """Suppress premature boot data-health/job errors, mid-startup flicker, and unsafe self-test."""
        now = dt_util.utcnow()
        rooms = [
            RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bath", profile="ii_f", slave=3),
        ]
        # slave_2 has status fresh (available=True), flow/filter/control_settings not yet read,
        # and a single boot 0x05 on filter; slave_3 is still room_initializing with a single boot 0x05.
        boot_0x05 = ReadHealth(
            last_attempt=now,
            consecutive_failures=1,
            last_error="Acknowledge 0x05",
            last_error_timed_out=False,
        )
        warming_living = with_fresh_read_groups(
            RoomState(error_status=False),
            "status",
        ).with_read_health("filter", boot_0x05)
        init_bath = RoomState().with_read_health("flow", boot_0x05)
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={"slave_2": warming_living, "slave_3": init_bath},
            transport_diag=transport_diag,
        )
        coord._last_job_error = MeltemModbusError("Acknowledge 0x05")
        coord._last_job_error_room_key = "slave_3"
        coord.room_runtime("slave_3").read_failures = 1

        assert coord.startup_in_progress is True
        assert coord.room_initializing("slave_2") is False
        assert coord.room_initializing("slave_3") is True
        assert coord.room_group_initializing("slave_2", "filter") is True
        assert coord.room_group_initializing("slave_2", "control_settings") is True
        assert coord.room_group_initializing("slave_2", "flow") is True

        # Neither unit emits unit_data_health during startup group warmup.
        house = build_house_overview_response(hass, language="en")
        assert "unit_data_health" not in {a["code"] for a in house["alerts"]}
        # Available unit still waiting for flow reports initializing=True on house & room overview.
        living_house = _by_key(house["units"], "slave_2")
        assert living_house["available"] is True
        assert living_house["supply_air_flow"] is None
        assert living_house["initializing"] is True
        room_ov = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_ov["available"] is True
        assert room_ov["supply_measured"] is None
        assert room_ov["initializing"] is True

        # unit_settings reports initializing=True while control_settings is still warming.
        settings = build_unit_settings_response(hass, unit="slave_2", language="en")
        assert settings["available"] is True
        assert settings["control_settings_available"] is False
        assert settings["initializing"] is True

        # filter_maintenance reports initializing=True while filter group is still warming.
        filters = build_filter_maintenance_response(hass, language="en")
        by_unit = {item["unit_key"]: item for item in filters["filters"]}
        assert by_unit["slave_2"]["available"] is True
        assert by_unit["slave_2"]["initializing"] is True

        # System Health suppresses data_health_stale and transient boot last_job_error
        # (both when error room is room_initializing and when only warming groups failed).
        health = build_system_health_response(hass, language="en", is_admin=True)
        assert health["gateway"] is not None
        assert health["gateway"]["last_job_error"] is None
        assert health["gateway"]["last_job_error_kind"] is None
        assert coord.last_job_error is not None  # preserved for HA Diagnostics
        assert _by_key(health["units"], "slave_2")["data_health_stale"] is False
        assert _by_key(health["units"], "slave_3")["data_health_stale"] is None

        # Switching last_job_error_room_key to available slave_2 with only warming failing group still suppresses.
        coord._last_job_error_room_key = "slave_2"
        health_avail_err = build_system_health_response(hass, language="en", is_admin=True)
        assert health_avail_err["gateway"] is not None
        assert health_avail_err["gateway"]["last_job_error"] is None
        assert health_avail_err["gateway"]["last_job_error_kind"] is None

        # Reaching READ_FAILURE_THRESHOLD failures on filter triggers unit_data_health,
        # data_health_stale=True, and unsuppressed last_job_error even during startup.
        hard_fail = ReadHealth(
            last_attempt=now,
            consecutive_failures=3,
            last_error="Acknowledge 0x05",
            last_error_timed_out=False,
        )
        coord.data = {
            "slave_2": warming_living.with_read_health("filter", hard_fail),
            "slave_3": init_bath,
        }
        house_hard = build_house_overview_response(hass, language="en")
        assert "unit_data_health" in {a["code"] for a in house_hard["alerts"]}
        health_hard = build_system_health_response(hass, language="en", is_admin=True)
        assert health_hard["gateway"] is not None
        assert health_hard["gateway"]["last_job_error"] is not None
        assert _by_key(health_hard["units"], "slave_2")["data_health_stale"] is True

        # Stale rf_last_seen_age_seconds during startup also triggers unit_data_health.
        coord.data = {
            "slave_2": replace(warming_living, rf_last_seen_age_seconds=900),
            "slave_3": init_bath,
        }
        house_rf = build_house_overview_response(hass, language="en")
        assert "unit_data_health" in {a["code"] for a in house_rf["alerts"]}

        # self_test.can_run requires connected gateway (True, not None) and no transport backoff.
        ready_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                operation_mode="manual",
                days_until_filter_change=200,
                filter_change_due=False,
            ),
            "flow",
            "flow_control",
            "status",
            "filter",
            "control_settings",
        )
        coord.data = {"slave_2": ready_state, "slave_3": ready_state}
        coord.room_runtime("slave_3").read_failures = 0
        coord._scheduler.startup_jobs = []
        assert coord.startup_in_progress is False

        # Unknown gateway state (seconds_since_any_answer=None) -> can_run is False.
        transport_diag["seconds_since_any_answer"] = None
        health_unknown_gw = build_system_health_response(hass, language="en", is_admin=True)
        assert health_unknown_gw["gateway"] is not None
        assert health_unknown_gw["gateway"]["connected"] is None
        assert health_unknown_gw["self_test"] is not None
        assert health_unknown_gw["self_test"]["can_run"] is False

        # Connected gateway with active transport backoff -> can_run is False.
        transport_diag["seconds_since_any_answer"] = 2.0
        coord._scheduler.backoff_seconds = 15.0
        health_backoff = build_system_health_response(hass, language="en", is_admin=True)
        assert health_backoff["self_test"] is not None
        assert health_backoff["self_test"]["can_run"] is False

        # Connected gateway with no backoff and startup finished -> can_run is True.
        coord._scheduler.backoff_seconds = None
        health_ok = build_system_health_response(hass, language="en", is_admin=True)
        assert health_ok["self_test"] is not None
        assert health_ok["self_test"]["can_run"] is True
