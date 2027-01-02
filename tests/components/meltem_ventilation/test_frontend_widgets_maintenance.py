"""Tests for frontend filter maintenance, system health, and opt-in gating widgets."""

from __future__ import annotations

import asyncio
from unittest.mock import patch
from urllib.parse import parse_qs, urlsplit

import pytest
from homeassistant.components.diagnostics import REDACTED
from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    WriteStatus,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
    FilterMaintenanceStore,
)
from custom_components.meltem_ventilation.frontend import (
    build_climate_history_meta_response,
    build_dashboard_config,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_system_health_response,
    build_unit_settings_response,
)
from custom_components.meltem_ventilation.frontend.const import (
    SIGNAL_FRONTEND_UPDATE,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_START_SELF_TEST,
)
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.identifiers import (
    room_identifier,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemModbusError,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
    RoomConfig,
    RoomReadError,
    RoomState,
)
from custom_components.meltem_ventilation.self_test import (
    SelfTestRunner,
    SelfTestSnapshot,
    SelfTestStepResult,
    SelfTestUnitReport,
)
from custom_components.meltem_ventilation.units import device_area_name

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    set_coordinator_rooms,
)
from ._frontend_widget_helpers import (
    _assert_positive_zero,
    _by_key,
    _by_name,
)
from .common import (
    FakeCoordinatorClient,
    with_fresh_read_groups,
)


class TestFilterMaintenanceSystemHealthAndOptInGating:
    async def test_filter_sorting_system_health_redaction_connections_and_reset(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        port_path = "/dev/serial/by-id/usb-meltem"
        stale_health = ReadHealth(
            last_attempt=ts,
            last_successful_read=None,
            consecutive_failures=3,
            last_error=f"Timeout on {port_path} R00A002",
            last_error_timed_out=False,
        )
        zulu = RoomConfig(key="slave_2", name="Zulu", profile="ii_fc", slave=2)
        alpha = RoomConfig(key="slave_3", name="Alpha", profile="s_f", slave=3)
        bravo = RoomConfig(key="slave_4", name="Bravo", profile="ii_f", slave=4)
        hall = RoomConfig(key="slave_5", name="Hall", profile="ii_plain", slave=5)

        zulu_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                days_until_filter_change=5,
                filter_change_due=True,
                operating_hours=1200,
                fan_motor_hours=1100,
                rf_signal_strength=-43,
                rf_last_seen_age_seconds=12,
                rf_comm_status=False,
                device_fault=False,
                value_error_status=False,
            ),
            "flow",
            "status",
            "filter",
            "hours",
            "fan_hours",
            "rf_last_seen",
            "rf_signal",
            "device_fault",
            "value_error",
        )
        alpha_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                days_until_filter_change=0,
                filter_change_due=False,
            ),
            "flow",
            "filter",
        ).with_read_health("temperature", stale_health)
        bravo_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=25,
                extract_air_flow=25,
                days_until_filter_change=25,
                filter_change_due=False,
            ),
            "flow",
            "filter",
        )
        hall_state = with_fresh_read_groups(
            RoomState(supply_air_flow=20, extract_air_flow=20), "flow", "filter"
        )

        entry, coord = attach_loaded_entry(
            hass,
            rooms=[zulu, alpha, bravo, hall],
            states={
                "slave_2": zulu_state,
                "slave_3": alpha_state,
                "slave_4": bravo_state,
                "slave_5": hall_state,
            },
            transport_diag={
                "seconds_since_any_answer": 3.0,
                "last_answer_timestamp": ts.timestamp(),
                "mean_response_time_ms": 44.6,
                "request_success_rate": 98.7,
                "request_sample_count": 50,
                "consecutive_timeouts": 1,
                "link_recycles": 2,
            },
        )
        coord._last_job_error = MeltemModbusError(f"Lost {port_path} R00A002")
        coord._scheduler.backoff_seconds = 15.0
        coord.room_runtime("slave_3").last_read_error = RoomReadError(
            f"Error on {port_path} R00A003", ts
        )
        coord.write_confirmations.record_pending(
            "slave_3", "airflow_levels", (30, 30), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_3", "airflow_levels", WriteStatus.FAILED, error=f"Port {port_path} busy"
        )
        coord.write_confirmations.record_pending("slave_3", "preset_mode", "low", baseline=fresh)
        coord.write_confirmations.set_status(
            "slave_3", "preset_mode", WriteStatus.CONFIRMED, actual_value="low"
        )
        coord.optional_gateway_reads["connected_devices"].store_value(4)
        coord.optional_gateway_reads["uptime"].store_value(86_400 * 10)
        coord.optional_gateway_reads["rf_statistics"].store_value(
            GatewayRfStatistics(25, 19, 0.35, 0.22)
        )
        cum = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        cum.record_request("success")
        cum.record_request("no_answer")
        coord.cumulative_diagnostics = cum

        # Due bucket sorts filter_change_due=True ("Zulu") & days<=0 ("Alpha") alphabetically ahead of 25 & None.
        filters_default = build_filter_maintenance_response(hass, language="en")
        assert filters_default["found"] is True
        assert "gateway" not in filters_default
        assert [f["name"] for f in filters_default["filters"]] == [
            "Alpha",
            "Zulu",
            "Bravo",
            "Hall",
        ]
        assert filters_default["filters"][1]["operating_hours"] is None
        assert filters_default["filters"][1]["fan_motor_hours"] is None

        # Default system health hides disabled-by-default metrics and redacts errors.
        health_default = build_system_health_response(hass, language="en", is_admin=True)
        assert health_default["found"] is True
        assert "filters" not in health_default
        gw_default = health_default["gateway"]
        assert gw_default is not None
        assert gw_default["connected"] is True
        assert gw_default["connection_type"] == "serial"
        assert gw_default["mean_response_time_ms"] == 44.6
        assert gw_default["request_success_rate"] == 98.7
        assert gw_default["backoff_seconds"] == 15.0
        assert gw_default["last_job_error"] is not None
        assert "Lost" in gw_default["last_job_error"]
        assert port_path not in gw_default["last_job_error"]
        assert "R00A002" not in gw_default["last_job_error"]
        assert gw_default["uptime_days"] is None
        assert gw_default["rf_load_current_hour"] is None
        assert gw_default["rf_messages_current_hour"] is None
        assert gw_default["reported_device_count"] is None
        assert health_default["cumulative"]["any_enabled"] is False
        assert health_default["cumulative"]["modbus_attempts_total"] is None
        assert health_default["units"][0]["rf_signal_strength"] is None

        alpha_unit = _by_key(health_default["units"], "slave_3")
        assert alpha_unit["last_room_error"] is not None
        assert "Error on" in alpha_unit["last_room_error"]
        assert port_path not in alpha_unit["last_room_error"]
        assert "R00A003" not in alpha_unit["last_room_error"]
        assert [w["status"] for w in alpha_unit["recent_writes"]] == ["failed", "confirmed"]
        assert alpha_unit["recent_writes"][0]["last_error"] is not None
        assert "busy" in alpha_unit["recent_writes"][0]["last_error"]
        assert port_path not in alpha_unit["recent_writes"][0]["last_error"]

        # Enabling optional gateway, unit, and cumulative entities surfaces them cleanly.
        opt_gw = register_gateway_entities(
            hass,
            entry,
            [
                ("sensor", "gateway_connected_devices"),
                ("sensor", "gateway_uptime"),
                ("sensor", "gateway_rf_load_current_hour"),
                ("sensor", "gateway_rf_messages_current_hour"),
                ("sensor", "gateway_modbus_attempts_total"),
                ("sensor", "gateway_modbus_failures_total"),
                ("sensor", "gateway_link_recycles_total"),
                ("sensor", "gateway_failed_read_groups_total"),
                ("sensor", "gateway_write_issues_total"),
                ("button", "gateway_reset_diagnostics"),
            ],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "operating_hours"),
                ("sensor", "fan_motor_hours"),
                ("sensor", "rf_signal_strength"),
                ("sensor", "rf_last_seen_age_seconds"),
                ("binary_sensor", "rf_comm_status"),
                ("binary_sensor", "device_fault"),
                ("binary_sensor", "value_error_status"),
            ],
        )

        zulu_filter = _by_name(
            build_filter_maintenance_response(hass, language="de")["filters"], "Zulu"
        )
        assert zulu_filter["operating_hours"] == 1200
        assert zulu_filter["fan_motor_hours"] == 1100

        health_opt = build_system_health_response(hass, language="de", is_admin=True)
        assert health_opt["gateway"] is not None
        assert health_opt["gateway"]["reported_device_count"] == 4
        assert health_opt["gateway"]["uptime_days"] == 10.0
        assert health_opt["gateway"]["rf_load_current_hour"] == 0.35
        assert health_opt["gateway"]["rf_messages_current_hour"] == 25
        assert health_opt["cumulative"]["any_enabled"] is True
        assert health_opt["cumulative"]["modbus_attempts_total"] == 2
        assert health_opt["cumulative"]["modbus_failures_total"] == 1
        assert (
            health_opt["cumulative"]["reset_button_entity_id"]
            == opt_gw["gateway_reset_diagnostics"].entity_id
        )
        zulu_unit = _by_key(health_opt["units"], "slave_2")
        assert zulu_unit["rf_signal_strength"] == -43
        assert zulu_unit["rf_last_seen_age_seconds"] == 12
        assert zulu_unit["rf_comm_status"] is False
        assert zulu_unit["device_fault"] is False
        assert zulu_unit["value_error_status"] is False

        # Resetting cumulative counters broadcasts a diagnostics update signal.
        topics: list[str] = []
        unsub = async_dispatcher_connect(
            hass,
            SIGNAL_FRONTEND_UPDATE,
            lambda _eid, _rk, topic: topics.append(topic),
        )
        try:
            await coord.async_reset_cumulative_diagnostics()
            await hass.async_block_till_done()
        finally:
            unsub()
        assert "diagnostics" in topics
        assert build_system_health_response(hass)["cumulative"]["modbus_attempts_total"] == 0

        # Connection type mapping covers RTU-over-TCP and Modbus TCP.
        for conn_type, port, expected_type in (
            (CONNECTION_RTU_OVER_TCP, 5020, "rtu_over_tcp"),
            (CONNECTION_MODBUS_TCP, 502, "modbus_tcp"),
        ):
            hass.config_entries.async_update_entry(
                entry,
                data={
                    CONF_CONNECTION_TYPE: conn_type,
                    CONF_HOST: "192.0.2.10",
                    CONF_NETWORK_PORT: port,
                },
            )
            gw = build_system_health_response(hass)["gateway"]
            assert gw is not None and gw["connection_type"] == expected_type

    async def test_system_health_and_filter_edge_cases_sanitization_and_group_filtering(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        plain = RoomConfig(
            key="slave_2",
            name="Straße",
            profile="s_plain",
            slave=2,
            supported_entity_keys=frozenset(supported_entity_keys_for_profile("s_plain")),
        )
        second = RoomConfig(key="slave_3", name="Strasse B", profile="ii_f", slave=3)
        blank_err_health = ReadHealth(
            last_attempt=ts,
            last_successful_read=None,
            consecutive_failures=2,
            last_error="   ",
            last_error_timed_out=True,
        )
        plain_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                days_until_filter_change=12,
                filter_change_due=False,
            ),
            "flow",
            "filter",
        ).with_read_health("hours", blank_err_health)
        second_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                days_until_filter_change=12,
                filter_change_due=False,
            ),
            "flow",
            "filter",
        )

        entry, coord = attach_loaded_entry(
            hass,
            rooms=[second, plain],
            states={"slave_2": plain_state, "slave_3": second_state},
            transport_diag={
                "seconds_since_any_answer": float("nan"),
                "last_answer_timestamp": 1e20,
                "mean_response_time_ms": -0.0,
                "request_success_rate": float("inf"),
                "consecutive_timeouts": -3,
            },
        )
        coord._last_job_error = MeltemModbusError("   ")
        coord._scheduler.backoff_seconds = -0.0
        coord.room_runtime("slave_2").last_read_error = RoomReadError("   ", ts)
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:co2_starting_point", 800, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "control_setting:co2_starting_point", WriteStatus.MISMATCH, actual_value=750
        )
        coord.write_confirmations.record_pending(
            "slave_2", "external_input:external_input_on_delay", 10, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "external_input:external_input_on_delay",
            WriteStatus.MISMATCH,
            actual_value=5,
        )
        coord.cumulative_diagnostics = None
        coord.optional_gateway_reads["uptime"].store_value(-1)
        coord.optional_gateway_reads["rf_statistics"].store_value(
            GatewayRfStatistics(17, 11, float("nan"), 0.0)
        )
        register_gateway_entities(
            hass,
            entry,
            [
                ("sensor", "gateway_uptime"),
                ("sensor", "gateway_rf_messages_current_hour"),
                ("sensor", "gateway_modbus_attempts_total"),
            ],
        )

        # Filter tie-breaking uses Unicode casefold ("Straße" -> "strasse" before "strasse b").
        filters = build_filter_maintenance_response(hass, language="de")
        assert [item["name"] for item in filters["filters"]] == ["Straße", "Strasse B"]

        health = build_system_health_response(hass, language="en", is_admin=True)
        gw = health["gateway"]
        assert gw is not None
        assert gw["connected"] is None
        assert gw["last_answer_iso"] is None
        assert gw["request_success_rate"] is None
        _assert_positive_zero(gw["mean_response_time_ms"])
        _assert_positive_zero(gw["backoff_seconds"])
        assert gw["consecutive_timeouts"] == 0
        assert gw["uptime_days"] is None
        assert gw["last_job_error"] == "MeltemModbusError"
        # Partial RF opt-in: only messages enabled -> load remains None.
        assert gw["rf_messages_current_hour"] == 17
        assert gw["rf_load_current_hour"] is None

        # Cumulative sensor enabled while cumulative_diagnostics is None degrades cleanly.
        assert health["cumulative"]["any_enabled"] is True
        assert health["cumulative"]["period_started_at"] is None
        assert health["cumulative"]["modbus_attempts_total"] is None

        # Supported-group filtering omits control_settings/air_quality on s_plain, strips blank
        # errors, and formats setting write mismatches with their respective units.
        plain_unit = _by_key(health["units"], "slave_2")
        plain_groups = {g["group"]: g for g in plain_unit["read_groups"]}
        assert "control_settings" not in plain_groups
        assert "air_quality" not in plain_groups
        assert plain_groups["hours"]["consecutive_failures"] == 2
        assert plain_groups["hours"]["last_error"] is None
        assert plain_unit["last_room_error"] is None
        writes_by_key = {w["write_key"]: w["last_error"] for w in plain_unit["recent_writes"]}
        assert writes_by_key == {
            "control_setting:co2_starting_point": "Expected 800\u00a0ppm, unit reported 750\u00a0ppm.",
            "external_input:external_input_on_delay": "Expected 10\u00a0min, unit reported 5\u00a0min.",
        }

        # Zero uptime produces canonical +0.0; offline room lowers available_unit_count;
        # non-admin hides blank-fallback last_job_error and admin-only setting writes while
        # preserving day-to-day user control write confirmations.
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "airflow_levels", WriteStatus.CONFIRMED, actual_value=(40, 40)
        )
        coord.optional_gateway_reads["uptime"].store_value(0)
        coord.room_runtime("slave_3").read_failures = 3
        health_zero = build_system_health_response(hass, language="en", is_admin=False)
        assert health_zero["gateway"] is not None
        _assert_positive_zero(health_zero["gateway"]["uptime_days"])
        assert health_zero["gateway"]["configured_unit_count"] == 2
        assert health_zero["gateway"]["available_unit_count"] == 1
        assert health_zero["gateway"]["last_job_error"] is None
        assert health_zero["gateway"]["free_slaves"] == []
        assert health_zero["gateway"]["free_slot_count"] == 0
        assert _by_key(health_zero["units"], "slave_3")["available"] is False
        plain_user_unit = _by_key(health_zero["units"], "slave_2")
        assert plain_user_unit["slave"] == -1
        assert [w["write_key"] for w in plain_user_unit["recent_writes"]] == ["airflow_levels"]

    async def test_opt_in_entities_disabled_by_integration_stay_hidden_until_enabled(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                outdoor_air_temperature=5.0,
                extract_air_temperature=22.0,
                supply_air_temperature=20.0,
                humidity_extract_air=50,
                humidity_supply_air=40,
                operating_hours=1234,
                fan_motor_hours=456,
                days_until_filter_change=120,
                filter_change_due=False,
            ),
            "flow",
            "temperature",
            "air_quality",
            "filter",
            "hours",
            "fan_hours",
        )
        bedroom_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=30,
                extract_air_flow=30,
                outdoor_air_temperature=5.0,
                extract_air_temperature=20.0,
                supply_air_temperature=18.5,
            ),
            "flow",
            "temperature",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bedroom],
            states={"slave_2": living_state, "slave_3": bedroom_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        coord.optional_gateway_reads["uptime"].store_value(86_400 * 12)
        coord.optional_gateway_reads["rf_statistics"].store_value(
            GatewayRfStatistics(120, 90, 1.5, 1.1)
        )
        cum = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        cum.record_request("success")
        await cum.async_flush()
        coord.cumulative_diagnostics = cum
        coord._optional_reads.store_external_input_value("slave_2", "external_input_level", 55)

        opt_gw_entries = register_gateway_entities(
            hass,
            entry,
            [
                ("sensor", "gateway_heat_recovery_power"),
                ("sensor", "gateway_heat_loss_power"),
                ("sensor", "gateway_uptime"),
                ("sensor", "gateway_rf_load_current_hour"),
                ("sensor", "gateway_modbus_attempts_total"),
                ("button", "gateway_reset_diagnostics"),
            ],
            disabled_by=er.RegistryEntryDisabler.INTEGRATION,
        )
        opt_unit_entries = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "heat_recovery_power"),
                ("sensor", "operating_hours"),
                ("sensor", "fan_motor_hours"),
                ("sensor", "absolute_humidity_extract_air"),
                ("sensor", "absolute_humidity_supply_air"),
                ("number", "external_input_level"),
            ],
            disabled_by=er.RegistryEntryDisabler.INTEGRATION,
        )

        # While disabled_by=INTEGRATION, every opt-in field stays hidden across all widgets.
        house_dis = build_house_overview_response(hass)
        assert house_dis["heat_recovery_power_w"] is None
        assert house_dis["heat_loss_power_w"] is None
        assert "gateway_heat_recovery_power" not in house_dis["gateway_entities"]

        health_dis = build_system_health_response(hass, is_admin=True)
        assert health_dis["gateway"] is not None
        assert health_dis["gateway"]["uptime_days"] is None
        assert health_dis["gateway"]["rf_load_current_hour"] is None
        assert health_dis["cumulative"]["any_enabled"] is False
        assert health_dis["cumulative"]["reset_button_entity_id"] is None

        living_filter_dis = _by_name(build_filter_maintenance_response(hass)["filters"], "Living")
        assert living_filter_dis["operating_hours"] is None
        assert living_filter_dis["fan_motor_hours"] is None

        room_dis = build_room_overview_response(hass, unit="slave_2")
        assert room_dis["heat_recovery_power_w"] is None
        assert "heat_recovery_power" not in room_dis["entities"]
        assert build_unit_settings_response(hass, unit="slave_2")["external_input_enabled"] is False
        assert all(
            "humidity_extract_air" not in u["entities"]
            and "absolute_humidity_extract_air" not in u["entities"]
            for u in build_climate_history_meta_response(hass, scope="house")["compare_units"]
        )

        # Re-enabling exposes every opt-in field across all widgets.
        ent_reg = er.async_get(hass)
        for reg_entry in (*opt_gw_entries.values(), *opt_unit_entries.values()):
            ent_reg.async_update_entity(reg_entry.entity_id, disabled_by=None)
        hass.states.async_set(
            opt_gw_entries["gateway_heat_recovery_power"].entity_id,
            "245.6",
            {"unit_of_measurement": "W"},
        )

        house_en = build_house_overview_response(hass)
        assert house_en["heat_recovery_power_w"] == 245.6
        assert "gateway_heat_recovery_power" in house_en["gateway_entities"]

        health_en = build_system_health_response(hass, is_admin=True)
        assert health_en["gateway"] is not None
        assert health_en["gateway"]["uptime_days"] == 12.0
        assert health_en["gateway"]["rf_load_current_hour"] == 1.5
        assert health_en["cumulative"]["any_enabled"] is True
        assert (
            health_en["cumulative"]["reset_button_entity_id"]
            == opt_gw_entries["gateway_reset_diagnostics"].entity_id
        )

        living_filter_en = _by_name(build_filter_maintenance_response(hass)["filters"], "Living")
        assert living_filter_en["operating_hours"] == 1234
        assert living_filter_en["fan_motor_hours"] == 456
        assert build_room_overview_response(hass, unit="slave_2")["heat_recovery_power_w"] == 204.0
        assert build_unit_settings_response(hass, unit="slave_2")["external_input_enabled"] is True
        assert any(
            "absolute_humidity_extract_air" in u["entities"]
            for u in build_climate_history_meta_response(hass, scope="house")["compare_units"]
        )

    async def test_unit_display_name_incorporates_ha_areas_across_all_widgets(
        self, hass: HomeAssistant
    ) -> None:
        area_reg = ar.async_get(hass)
        dev_reg = dr.async_get(hass)
        living = area_reg.async_create("Wohnzimmer")
        bath = area_reg.async_create("Badezimmer")
        office = area_reg.async_create("Arbeitszimmer")

        rooms = [
            RoomConfig(key="slave_2", name="Lüftung", profile="ii_plain", slave=2),
            RoomConfig(key="slave_3", name="Lüftung", profile="ii_plain", slave=3),
            RoomConfig(key="slave_4", name="Lüftung", profile="ii_plain", slave=4),
        ]
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, days_until_filter_change=180),
            "flow",
            "filter",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={r.key: state for r in rooms},
        )

        d2 = dev_reg.async_get_device_by_identifier(room_identifier("slave_2"), entry.entry_id)
        d3 = dev_reg.async_get_device_by_identifier(room_identifier("slave_3"), entry.entry_id)
        d4 = dev_reg.async_get_device_by_identifier(room_identifier("slave_4"), entry.entry_id)
        assert d2 is not None and d3 is not None and d4 is not None

        # 1. Generic shared device name ("Lüftung") in distinct HA areas -> clean area names everywhere.
        dev_reg.async_update_device(d2.id, name_by_user="Lüftung", area_id=living.id)
        dev_reg.async_update_device(d3.id, name_by_user="Lüftung", area_id=bath.id)
        dev_reg.async_update_device(d4.id, name_by_user="Lüftung", area_id=office.id)

        expected_order = ["Arbeitszimmer", "Badezimmer", "Wohnzimmer"]
        assert [u["name"] for u in build_house_overview_response(hass)["units"]] == expected_order
        assert build_room_overview_response(hass, unit="slave_2")["name"] == "Wohnzimmer"
        assert build_room_overview_response(hass, unit="Badezimmer")["unit_key"] == "slave_3"
        assert [
            u["name"]
            for u in build_climate_history_meta_response(hass, scope="house")["available_units"]
        ] == expected_order
        assert [f["name"] for f in build_filter_maintenance_response(hass)["filters"]] == (
            expected_order
        )
        assert [u["name"] for u in build_system_health_response(hass)["units"]] == expected_order
        dash = build_dashboard_config(hass, language="de")
        subview_titles = [v["title"] for v in dash["views"] if v["path"].startswith("room-")]
        assert subview_titles == expected_order

        # 2. Two units sharing the same HA area keep their device names disambiguated.
        dev_reg.async_update_device(d2.id, name_by_user="Lüftung Nord", area_id=living.id)
        dev_reg.async_update_device(d3.id, name_by_user="Lüftung Süd", area_id=living.id)
        assert coord.unit_display_name(rooms[0]) == "Wohnzimmer · Lüftung Nord"
        assert coord.unit_display_name(rooms[1]) == "Wohnzimmer · Lüftung Süd"

        # 3. Area name already contained in device name is not duplicated; unassigned keeps device name.
        dev_reg.async_update_device(d2.id, name_by_user="Wohnzimmer Lüftung", area_id=living.id)
        dev_reg.async_update_device(d3.id, name_by_user="Gästezimmer", area_id=None)
        assert coord.unit_display_name(rooms[0]) == "Wohnzimmer Lüftung"
        assert coord.unit_display_name(rooms[1]) == "Gästezimmer"

        # 4. Single unit with generic name in an area shows "{area} · {device}".
        set_coordinator_rooms(coord, [rooms[2]], {"slave_4": state})
        assert coord.unit_display_name(rooms[2]) == "Arbeitszimmer · Lüftung"

        # 5. Stale/missing area ID degrades cleanly to None / device name.
        assert device_area_name(hass, None) is None
        with patch.object(ar.AreaRegistry, "async_get_area", return_value=None):
            assert device_area_name(hass, dev_reg.async_get(d4.id)) is None
            assert coord.unit_display_name(rooms[2]) == "Lüftung"

    async def test_system_health_issue_report_url_and_self_test_admin_gating(
        self, hass: HomeAssistant
    ) -> None:
        port_path = "/dev/serial/by-id/usb-secret-bridge"
        living = RoomConfig(
            key="slave_2",
            name="Living Room",
            profile="ii_fc",
            slave=2,
            app_setup_code="R00CAFE",
        )
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        state = with_fresh_read_groups(RoomState(supply_air_flow=40, extract_air_flow=40), "flow")
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 2.0}
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": state, "slave_3": state},
            port=port_path,
            transport_diag=transport_diag,
        )

        # Without a SelfTestRunner attribute, admin gets a calm idle payload (can_run=False).
        setattr(coord, "self_test", None)
        no_runner_admin = build_system_health_response(hass, is_admin=True)
        assert no_runner_admin["issue_report_url"] is not None
        assert no_runner_admin["self_test"] == {
            "status": "idle",
            "can_run": False,
            "started_at": None,
            "finished_at": None,
            "current_room_key": None,
            "current_step": None,
            "completed_units": 0,
            "total_units": 0,
            "units": [],
        }

        # Non-admin always receives None for both admin-only fields.
        no_runner_user = build_system_health_response(hass, is_admin=False)
        assert no_runner_user["issue_report_url"] is None
        assert no_runner_user["self_test"] is None

        # Idle runner with connected gateway enables can_run; offline gateway disables it.
        runner = SelfTestRunner(coord)
        setattr(coord, "self_test", runner)
        idle_admin = build_system_health_response(hass, is_admin=True)
        assert idle_admin["self_test"] is not None
        assert idle_admin["self_test"]["status"] == "idle"
        assert idle_admin["self_test"]["can_run"] is True

        transport_diag["seconds_since_any_answer"] = 120.0
        offline_admin = build_system_health_response(hass, is_admin=True)
        assert offline_admin["self_test"] is not None
        assert offline_admin["self_test"]["can_run"] is False
        transport_diag["seconds_since_any_answer"] = 2.0

        # Running state disables can_run and surfaces current unit/step progress.
        now_iso = dt_util.utcnow().isoformat()
        runner._running = True
        runner._snapshot = SelfTestSnapshot(
            status="running",
            started_at=now_iso,
            finished_at=None,
            target_room_keys=("slave_2", "slave_3"),
            current_room_key="slave_2",
            current_step="medium",
            completed_units=0,
            total_units=2,
            units=(),
        )
        running_admin = build_system_health_response(hass, is_admin=True)
        assert running_admin["self_test"] is not None
        assert running_admin["self_test"]["status"] == "running"
        assert running_admin["self_test"]["can_run"] is False
        assert running_admin["self_test"]["current_room_key"] == "slave_2"
        assert running_admin["self_test"]["current_step"] == "medium"

        # Completed run redacts restore_error and embeds anonymized self-test summary in issue URL.
        runner._running = False
        runner._snapshot = SelfTestSnapshot(
            status="completed",
            started_at=now_iso,
            finished_at=now_iso,
            target_room_keys=("slave_2", "slave_3"),
            current_room_key=None,
            current_step=None,
            completed_units=2,
            total_units=2,
            units=(
                SelfTestUnitReport(
                    room_key="slave_2",
                    slave=2,
                    profile="ii_fc",
                    verdict="fail",
                    started_at=now_iso,
                    finished_at=now_iso,
                    steps=(
                        SelfTestStepResult(
                            step="low",
                            target_airflow=20,
                            supply_measured=19,
                            extract_measured=20,
                            supply_deviation=-1,
                            extract_deviation=0,
                            settle_seconds=5.5,
                            verdict="pass",
                            detail=None,
                        ),
                    ),
                    restored=False,
                    restore_error=f"Restore failed on {port_path} R00CAFE",
                ),
            ),
        )
        completed_admin = build_system_health_response(hass, is_admin=True)
        assert completed_admin["self_test"] is not None
        assert completed_admin["self_test"]["status"] == "completed"
        assert completed_admin["self_test"]["can_run"] is True
        st_unit = completed_admin["self_test"]["units"][0]
        assert st_unit["name"] == "Living Room"
        assert st_unit["restore_error"] is not None
        assert REDACTED in st_unit["restore_error"]
        assert port_path not in st_unit["restore_error"]
        assert "R00CAFE" not in st_unit["restore_error"]

        issue_url = completed_admin["issue_report_url"]
        assert issue_url is not None
        parsed = parse_qs(urlsplit(issue_url).query)
        diagnostics_text = parsed["diagnostics"][0]
        assert "Self-test (completed," in diagnostics_text
        assert "Unit 1 (#2): FAIL" in diagnostics_text
        assert "Living Room" not in issue_url
        assert port_path not in issue_url
        assert "R00CAFE" not in issue_url

        completed_user = build_system_health_response(hass, is_admin=False)
        assert completed_user["issue_report_url"] is None
        assert completed_user["self_test"] is None

    async def test_ws_start_and_cancel_self_test_handlers(self, hass: HomeAssistant) -> None:
        register_ws_commands(hass)
        start_handler, start_schema = hass.data[WS_DOMAIN][WS_TYPE_START_SELF_TEST]
        cancel_handler, cancel_schema = hass.data[WS_DOMAIN][WS_TYPE_CANCEL_SELF_TEST]

        # 1. Unloaded integration returns not_loaded / cancelled=False.
        conn = FakeWsConnection(is_admin=True)
        start_handler(hass, conn, start_schema({"id": 1, "type": WS_TYPE_START_SELF_TEST}))
        assert conn.errors[-1] == (1, "not_loaded", "Meltem integration is not loaded")

        cancel_handler(hass, conn, cancel_schema({"id": 2, "type": WS_TYPE_CANCEL_SELF_TEST}))
        assert conn.results[-1] == (2, {"cancelled": False})

        # 2. Loaded integration without SelfTestRunner degrades to not_loaded / cancelled=False.
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        state = with_fresh_read_groups(RoomState(supply_air_flow=40, extract_air_flow=40), "flow")
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": state, "slave_3": state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        setattr(coord, "self_test", None)
        start_handler(hass, conn, start_schema({"id": 3, "type": WS_TYPE_START_SELF_TEST}))
        assert conn.errors[-1] == (3, "not_loaded", "Meltem integration is not loaded")
        cancel_handler(hass, conn, cancel_schema({"id": 4, "type": WS_TYPE_CANCEL_SELF_TEST}))
        assert conn.results[-1] == (4, {"cancelled": False})

        # 3. With a real SelfTestRunner: start all units, reject duplicate, cancel, then single unit.
        assert isinstance(coord.client, FakeCoordinatorClient)
        coord.client.next_read_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            operation_mode="manual",
        )
        runner = SelfTestRunner(coord, sleep=lambda _s: asyncio.sleep(60))
        setattr(coord, "self_test", runner)

        cancel_handler(hass, conn, cancel_schema({"id": 5, "type": WS_TYPE_CANCEL_SELF_TEST}))
        assert conn.results[-1] == (5, {"cancelled": False})

        start_handler(hass, conn, start_schema({"id": 6, "type": WS_TYPE_START_SELF_TEST}))
        assert conn.results[-1] == (
            6,
            {
                "started": True,
                "entry_id": entry.entry_id,
                "target_room_keys": ["slave_2", "slave_3"],
            },
        )

        # Second concurrent start fails cleanly with already_running.
        start_handler(hass, conn, start_schema({"id": 7, "type": WS_TYPE_START_SELF_TEST}))
        assert conn.errors[-1][0] == 7
        assert conn.errors[-1][1] == "already_running"

        cancel_handler(hass, conn, cancel_schema({"id": 8, "type": WS_TYPE_CANCEL_SELF_TEST}))
        assert conn.results[-1] == (8, {"cancelled": True})
        await runner.async_shutdown()

        # Single-unit start resolves by display name; unknown unit fails with invalid_unit.
        start_handler(
            hass,
            conn,
            start_schema({"id": 9, "type": WS_TYPE_START_SELF_TEST, "unit": "Bath"}),
        )
        assert conn.results[-1] == (
            9,
            {
                "started": True,
                "entry_id": entry.entry_id,
                "target_room_keys": ["slave_3"],
            },
        )
        cancel_handler(hass, conn, cancel_schema({"id": 10, "type": WS_TYPE_CANCEL_SELF_TEST}))
        assert conn.results[-1] == (10, {"cancelled": True})
        await runner.async_shutdown()

        start_handler(
            hass,
            conn,
            start_schema({"id": 11, "type": WS_TYPE_START_SELF_TEST, "unit": "nonexistent"}),
        )
        assert conn.errors[-1] == (11, "invalid_unit", "Meltem unit not found")

        # Zero configured units triggers ServiceValidationError -> invalid_unit.
        set_coordinator_rooms(coord, [])
        start_handler(hass, conn, start_schema({"id": 12, "type": WS_TYPE_START_SELF_TEST}))
        assert conn.errors[-1][0] == 12
        assert conn.errors[-1][1] == "invalid_unit"

    async def test_filter_maintenance_lifecycle_guides_and_defensive_fallback(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        ts = dt_util.utcnow()
        ii_room = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        s_room = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        ii_state = with_fresh_read_groups(
            RoomState(days_until_filter_change=120, filter_change_due=False),
            "filter",
        )
        s_state = with_fresh_read_groups(
            RoomState(days_until_filter_change=250, filter_change_due=False),
            "filter",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[s_room, ii_room],
            states={"slave_2": ii_state, "slave_3": s_state},
            options={
                CONF_FILTER_CHECK_MODE: "custom",
                CONF_FILTER_CHECK_DAYS: 150,
                CONF_FILTER_HEATING_SEASON_HINT: True,
            },
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        ents_ii = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("binary_sensor", "filter_check_recommended"),
                ("sensor", "last_filter_change"),
            ],
        )
        store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        store.observe_days("slave_2", 15, now=ts)
        store.observe_days("slave_2", 365, now=ts)
        store.observe_days("slave_2", 365, now=ts)
        store.observe_days("slave_3", 20, now=ts)
        store.observe_days("slave_3", 360, now=ts)
        store.observe_days("slave_3", 360, now=ts)
        coord.filter_maintenance = store
        monkeypatch.setattr(
            coord,
            "filter_heating_season_hint",
            lambda room_key: room_key == "slave_2",
        )

        payload_admin = build_filter_maintenance_response(hass, language="en", is_admin=True)
        assert payload_admin["found"] is True
        assert payload_admin["can_manage"] is True
        assert payload_admin["check_threshold_days"] == 150
        assert [g["series"] for g in payload_admin["reference_guides"]] == ["m_wrg_ii", "m_wrg_s"]
        ii_guide, s_guide = payload_admin["reference_guides"]
        assert ii_guide["recommended_kit_articles"] == "200335 + 200267"
        assert ii_guide["heat_exchanger_vacuum_allowed"] is True
        assert ii_guide["flaps_block_when_powered"] is False
        assert ii_guide["legacy_soiling_monitor_possible"] is False
        assert ii_guide["shop_url"] == "https://shop.meltem.com/m-wrg-ii-ersatzfilter"
        assert {f["end_disc_color"] for f in ii_guide["filters"]} == {"turquoise", "yellow"}
        assert s_guide["recommended_kit_articles"] == "2× 200095"
        assert s_guide["heat_exchanger_vacuum_allowed"] is False
        assert s_guide["flaps_block_when_powered"] is True
        assert s_guide["legacy_soiling_monitor_possible"] is True
        assert s_guide["shop_url"] == "https://shop.meltem.com/m-wrg-ersatzfilter"
        assert all(f["end_disc_color"] is None for f in s_guide["filters"])
        assert all(
            f["shop_url"] == f"https://shop.meltem.com/search?q={f['article_number']}"
            for g in payload_admin["reference_guides"]
            for f in g["filters"]
        )
        assert {f["note_key"] for g in payload_admin["reference_guides"] for f in g["filters"]} == {
            "outdoor_standard",
            "outdoor_carbon",
            "extract_standard",
            "s_standard_both",
            "s_outdoor_allergy",
            "s_outdoor_carbon",
        }
        assert {f["position"] for g in payload_admin["reference_guides"] for f in g["filters"]} == {
            "outdoor",
            "extract",
            "both",
        }

        # Sorting remains days ascending (120 before 250).
        assert [item["unit_key"] for item in payload_admin["filters"]] == ["slave_2", "slave_3"]
        living_item, bath_item = payload_admin["filters"]
        assert living_item["check_recommended"] is True
        assert living_item["check_acknowledged"] is False
        assert living_item["heating_season_hint"] is True
        assert living_item["last_changed_at"] == ts.isoformat()
        assert living_item["check_entity_id"] == ents_ii["filter_check_recommended"].entity_id
        assert living_item["last_change_entity_id"] == ents_ii["last_filter_change"].entity_id
        assert living_item["history"] == [
            {
                "changed_at": ts.isoformat(),
                "previous_remaining_days": 15,
                "new_remaining_days": 365,
            }
        ]

        assert bath_item["check_recommended"] is False
        assert bath_item["heating_season_hint"] is False
        assert bath_item["last_changed_at"] == ts.isoformat()
        assert bath_item["history"] == [
            {
                "changed_at": ts.isoformat(),
                "previous_remaining_days": 20,
                "new_remaining_days": 360,
            }
        ]

        # Acknowledging clears check_recommended and flips check_acknowledged=True.
        await store.async_acknowledge_check("slave_2", current_days=120, now=ts)
        after_ack = build_filter_maintenance_response(hass, language="de", is_admin=False)
        assert after_ack["can_manage"] is False
        living_after = _by_name(after_ack["filters"], "Living")
        assert living_after["check_acknowledged"] is True
        assert living_after["check_recommended"] is False

        # Single series returns only that series' reference guide; mode="off" sets threshold None.
        hass.config_entries.async_update_entry(
            entry, options={CONF_FILTER_CHECK_MODE: "off", CONF_FILTER_HEATING_SEASON_HINT: False}
        )
        set_coordinator_rooms(coord, [ii_room], {"slave_2": ii_state})
        single_off = build_filter_maintenance_response(hass, language="en")
        assert single_off["check_threshold_days"] is None
        assert [g["series"] for g in single_off["reference_guides"]] == ["m_wrg_ii"]
        assert single_off["filters"][0]["check_recommended"] is False

        # Defensive degradation when coordinator lacks optional filter lifecycle helpers.
        monkeypatch.setattr(coord, "filter_maintenance", "not-a-store", raising=False)
        monkeypatch.setattr(coord, "filter_check_config", None, raising=False)
        monkeypatch.setattr(coord, "filter_check_recommended", None, raising=False)
        monkeypatch.setattr(coord, "filter_heating_season_hint", None, raising=False)
        degraded = build_filter_maintenance_response(hass, language="en")
        assert degraded["check_threshold_days"] == 182
        item = degraded["filters"][0]
        assert item["check_recommended"] is True
        assert item["check_acknowledged"] is False
        assert item["heating_season_hint"] is False
        assert item["last_changed_at"] is None
        assert item["history"] == []

        # Callable helpers returning unexpected types also degrade cleanly, and an
        # unavailable filter read group returns None for check_recommended.
        monkeypatch.setattr(coord, "filter_check_config", lambda: "invalid-config", raising=False)
        monkeypatch.setattr(
            coord,
            "filter_check_recommended",
            lambda _rk: "invalid-bool",
            raising=False,
        )
        set_coordinator_rooms(
            coord,
            [ii_room],
            {"slave_2": RoomState(days_until_filter_change=140, filter_change_due=False)},
        )
        stale_degraded = build_filter_maintenance_response(hass, language="en")
        assert stale_degraded["check_threshold_days"] == 182
        assert stale_degraded["filters"][0]["check_recommended"] is None

    async def test_system_health_excludes_disabled_optional_read_groups_until_enabled(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        always_active_groups = (
            "flow",
            "flow_control",
            "intensive",
            "status",
            "temperature",
            "air_quality",
            "filter",
            "hours",
            "rf_last_seen",
            "control_settings",
        )
        optional_only_groups = ("fan_hours", "rf_signal", "device_fault", "value_error")
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40),
            *always_active_groups,
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": living_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )

        # By default all 4 optional-only read groups are disabled and omitted;
        # the 10 always-polled groups remain fresh with zero permanent waiting rows.
        health_default = build_system_health_response(hass, is_admin=True)
        default_groups = health_default["units"][0]["read_groups"]
        assert [g["group"] for g in default_groups] == list(always_active_groups)
        assert all(g["stale"] is False for g in default_groups)
        assert all(g["group"] not in optional_only_groups for g in default_groups)

        # Enabling an optional entity in HA's entity registry immediately surfaces its group.
        rf_entries = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "rf_signal_strength")],
        )
        health_er_enabled = build_system_health_response(hass, is_admin=True)
        er_group_names = [g["group"] for g in health_er_enabled["units"][0]["read_groups"]]
        assert "rf_signal" in er_group_names
        assert "fan_hours" not in er_group_names
        assert "device_fault" not in er_group_names
        assert "value_error" not in er_group_names

        # Disabling the entity again removes its read group cleanly.
        ent_reg = er.async_get(hass)
        ent_reg.async_update_entity(
            rf_entries["rf_signal_strength"].entity_id,
            disabled_by=er.RegistryEntryDisabler.USER,
        )
        health_er_disabled = build_system_health_response(hass, is_admin=True)
        assert "rf_signal" not in [
            g["group"] for g in health_er_disabled["units"][0]["read_groups"]
        ]

        # Enabling via coordinator polling state also surfaces the group without an ER entry.
        coord.set_optional_room_entity_enabled("slave_2", "fan_motor_hours", True)
        health_coord_enabled = build_system_health_response(hass, is_admin=True)
        assert "fan_hours" in [g["group"] for g in health_coord_enabled["units"][0]["read_groups"]]
        coord.set_optional_room_entity_enabled("slave_2", "fan_motor_hours", False)
        assert "fan_hours" not in [
            g["group"]
            for g in build_system_health_response(hass, is_admin=True)["units"][0]["read_groups"]
        ]

        # Defensive degradation when a coordinator lacks optional_room_entity_enabled.
        monkeypatch.setattr(coord, "optional_room_entity_enabled", None, raising=False)
        health_no_helper = build_system_health_response(hass, is_admin=True)
        assert [g["group"] for g in health_no_helper["units"][0]["read_groups"]] == list(
            always_active_groups
        )
