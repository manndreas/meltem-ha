"""Tests for frontend overview, room, and cross-ventilation widget payload builders."""

from __future__ import annotations

from dataclasses import replace
from datetime import timedelta
from unittest.mock import patch

import pytest
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_PORT,
    DOMAIN,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WriteStatus,
)
from custom_components.meltem_ventilation.frontend import (
    build_climate_history_meta_response,
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_dashboard_config,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_section_config,
    build_system_health_response,
    build_unit_settings_response,
    build_view_config,
)
from custom_components.meltem_ventilation.frontend._widget_common import (
    _format_write_value,
    avg_outdoor_temp,
    float_opt,
    optional_room_read_available,
    optional_room_thermal_power,
    state_float,
    unit_live_flows,
    write_status_detail,
)
from custom_components.meltem_ventilation.frontend.const import (
    MAINTENANCE_VIEW_PATH,
)
from custom_components.meltem_ventilation.frontend.widgets import (
    resolve_entry_entity_index,
    resolve_room,
    resolve_unit_entity_ids,
    room_view_path,
)
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.models import (
    ReadHealth,
    RoomConfig,
    RoomState,
    WriteConfirmation,
)
from custom_components.meltem_ventilation.services import _distribute_airflow

from ._frontend_helpers import (
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    set_coordinator_rooms,
)
from ._frontend_widget_helpers import (
    _assert_positive_zero,
    _by_key,
    _optimistic_levels,
)
from .common import (
    with_fresh_read_groups,
)


class TestWidgetPrimitivesAndRoomResolution:
    def test_unloaded_integration_returns_calm_empty_payloads(self, hass: HomeAssistant) -> None:
        empty_house = build_house_overview_response(hass, language="de")
        assert empty_house["found"] is False
        assert empty_house["language"] == "de"
        assert empty_house["outdoor_air_temperature"] is None
        assert empty_house["outdoor_temperature_entity_id"] is None

        empty_room = build_room_overview_response(hass, unit="slave_2")
        assert empty_room["found"] is False
        assert empty_room["supports_hrv"] is False

        empty_cv = build_cross_ventilation_response(hass, language="de")
        assert empty_cv["found"] is False
        assert empty_cv["language"] == "de"

        assert build_climate_history_meta_response(hass)["found"] is False
        assert build_climate_history_meta_response(hass, scope="house")["scope"] == "house"
        assert build_climate_history_meta_response(hass, scope="house")["compare_units"] == []
        assert build_climate_matrix_response(hass, language="de")["found"] is False
        assert build_climate_matrix_response(hass)["units"] == []
        assert build_unit_settings_response(hass)["found"] is False

        unloaded_filters = build_filter_maintenance_response(hass, language="de")
        assert unloaded_filters["found"] is False
        assert unloaded_filters["can_manage"] is False
        assert unloaded_filters["check_threshold_days"] is None
        assert unloaded_filters["filters"] == []
        assert unloaded_filters["reference_guides"] == []

        unloaded_health = build_system_health_response(hass, language="de")
        assert unloaded_health["found"] is False
        assert unloaded_health["gateway"] is None
        assert unloaded_health["cumulative"]["any_enabled"] is False

    async def test_room_resolution_prefix_collision_and_entity_allowlists(
        self, hass: HomeAssistant
    ) -> None:
        room_a = RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2)
        room_b = RoomConfig(key="slave_2_2", name="Office", profile="ii_f", slave=3)
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[room_a, room_b],
            states={"slave_2": state, "slave_2_2": state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        # An unloaded second entry must not interfere with resolution.
        unloaded = MockConfigEntry(domain=DOMAIN, title="Unloaded", data={CONF_PORT: "/dev/null"})
        unloaded.add_to_hass(hass)

        # Prefix collision: slave_2_2 entities must not bleed into slave_2.
        ent_a = resolve_unit_entity_ids(hass, entry.entry_id, "slave_2")
        assert all(not key.startswith("2_") for key in ent_a)
        assert "supply_level" in ent_a

        # Lookup by name, entity_id, device_id, and missing references.
        assert build_room_overview_response(hass, unit="living room")["unit_key"] == "slave_2"
        assert build_room_overview_response(hass, entity_id=ent_a["supply_level"])["unit_key"] == (
            "slave_2"
        )
        dev_id = build_house_overview_response(hass)["units"][0]["device_id"]
        assert dev_id is not None
        assert build_room_overview_response(hass, unit=dev_id)["unit_key"] == "slave_2"
        assert build_room_overview_response(hass, unit="nonexistent")["found"] is False
        # Omitting unit/entity falls back to the first ordered room for single-room card previews,
        # while default resolve_room() without allow_first_fallback remains strict for mutations.
        assert build_room_overview_response(hass)["unit_key"] == "slave_2"
        assert resolve_room(hass, coord) is None
        assert resolve_room(hass, coord, allow_first_fallback=True) == room_a
        assert build_room_overview_response(hass, entity_id="sensor.missing")["found"] is False

        # Sensitive diagnostic entity IDs never leak into house/room payloads.
        register_gateway_entities(
            hass,
            entry,
            [
                ("button", "gateway_reset_diagnostics"),
                ("sensor", "modbus_device_path"),
            ],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "app_setup_code"), ("sensor", "modbus_slave_id")],
        )
        house = build_house_overview_response(hass, is_admin=False)
        assert "gateway_connectivity" in house["gateway_entities"]
        assert "gateway_reset_diagnostics" not in house["gateway_entities"]
        assert "modbus_device_path" not in house["gateway_entities"]
        room_payload = build_room_overview_response(hass, unit="slave_2", is_admin=False)
        assert "supply_level" in room_payload["entities"]
        assert "app_setup_code" not in room_payload["entities"]
        assert "modbus_slave_id" not in room_payload["entities"]

        # Single-unit default resolution, renamed display name, and invalid entity_id non-fallback.
        set_coordinator_rooms(coord, [room_a], {"slave_2": state})
        assert build_room_overview_response(hass)["unit_key"] == "slave_2"
        assert resolve_room(hass, coord, entity_id="sensor.nonexistent") is None
        with patch.object(coord, "unit_display_name", return_value="Renamed Living"):
            assert build_room_overview_response(hass, unit="renamed living")["unit_key"] == (
                "slave_2"
            )

        # Zero rooms returns clean empty lists across overview/maintenance builders.
        set_coordinator_rooms(coord, [])
        empty_matrix = build_climate_matrix_response(hass)
        assert empty_matrix["found"] is False
        assert empty_matrix["units"] == []
        empty_filters = build_filter_maintenance_response(hass)
        assert empty_filters["found"] is True
        assert empty_filters["filters"] == []
        empty_health = build_system_health_response(hass)
        assert empty_health["found"] is True
        assert empty_health["units"] == []

    async def test_entity_index_enforces_domains_and_prevents_gateway_room_bleed(
        self, hass: HomeAssistant
    ) -> None:
        room = RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(RoomState(supply_air_flow=40, extract_air_flow=40), "flow")
        entry, _coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": state})

        # Legacy wrong-domain entities with the same unique_id must not shadow current ones,
        # and gateway-device entities must never bleed into a deviceless room keyed "gateway".
        register_gateway_entities(
            hass,
            entry,
            [
                ("switch", "gateway_connectivity"),
                ("binary_sensor", "gateway_error_status"),
            ],
        )
        unit_number = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("number", "external_input_level"),
                ("sensor", "absolute_humidity_extract_air"),
            ],
        )
        register_unit_entities(hass, entry, "slave_2", [("sensor", "external_input_level")])

        index = resolve_entry_entity_index(
            hass, entry.entry_id, ("slave_2", "slave_2_absolute", "gateway")
        )
        assert index.gateway["gateway_connectivity"].startswith("binary_sensor.")
        assert index.gateway["gateway_supply_air_flow"].startswith("sensor.")
        assert (
            index.units["slave_2"]["external_input_level"]
            == unit_number["external_input_level"].entity_id
        )
        assert (
            index.units["slave_2"]["absolute_humidity_extract_air"]
            == unit_number["absolute_humidity_extract_air"].entity_id
        )
        assert "humidity_extract_air" not in index.units["slave_2_absolute"]
        assert "supply_air_flow" not in index.units["gateway"]
        assert "error_status" not in index.units["gateway"]

    async def test_multi_gateway_resolution_targets_second_entry_by_entity_unit_and_entry_id(
        self, hass: HomeAssistant
    ) -> None:
        gw1_room = RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2)
        gw2_studio = RoomConfig(key="gw2_studio", name="Studio", profile="ii_fc", slave=2)
        gw2_shared = RoomConfig(key="slave_2", name="Upstairs Bath", profile="ii_f", slave=3)

        gw1_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                humidity_starting_point=50,
                co2_starting_point=750,
            ),
            "flow",
            "control_settings",
        )
        gw2_studio_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=65,
                extract_air_flow=65,
                humidity_starting_point=62,
                co2_starting_point=900,
            ),
            "flow",
            "control_settings",
        )
        gw2_shared_state = with_fresh_read_groups(
            RoomState(supply_air_flow=45, extract_air_flow=45, humidity_starting_point=58),
            "flow",
            "control_settings",
        )

        entry1, _coord1 = attach_loaded_entry(
            hass,
            rooms=[gw1_room],
            states={"slave_2": gw1_state},
            entry_id="gw-entry-1",
            port="/dev/serial/by-id/usb-gw1",
            title="Meltem GW 1",
        )
        entry2, _coord2 = attach_loaded_entry(
            hass,
            rooms=[gw2_studio, gw2_shared],
            states={"gw2_studio": gw2_studio_state, "slave_2": gw2_shared_state},
            entry_id="gw-entry-2",
            port="/dev/serial/by-id/usb-gw2",
            title="Meltem GW 2",
        )

        # Foreign entity in ER must not hijack Meltem coordinator resolution.
        foreign_entry = MockConfigEntry(domain="other", entry_id="other-entry", data={})
        foreign_entry.add_to_hass(hass)
        foreign_ent = er.async_get(hass).async_get_or_create(
            "sensor", "other", "other_uid", config_entry=foreign_entry
        )

        gw2_studio_ents = resolve_unit_entity_ids(hass, entry2.entry_id, "gw2_studio")
        gw2_shared_ents = resolve_unit_entity_ids(hass, entry2.entry_id, "slave_2")
        gw2_shared_dev = dr.async_get(hass).async_get_device_by_identifier(
            room_identifier("slave_2"), entry2.entry_id
        )
        assert gw2_shared_dev is not None

        # Default (no target) preserves first loaded entry.
        assert build_house_overview_response(hass)["entry_id"] == entry1.entry_id

        # Explicit room key, entity_id, device_id, and name resolve gateway #2 across builders.
        room_by_key = build_room_overview_response(hass, unit="gw2_studio")
        assert room_by_key["found"] is True
        assert room_by_key["entry_id"] == entry2.entry_id
        assert room_by_key["supply_measured"] == 65

        room_by_entity = build_room_overview_response(
            hass, entity_id=gw2_shared_ents["supply_level"]
        )
        assert room_by_entity["found"] is True
        assert room_by_entity["entry_id"] == entry2.entry_id
        assert room_by_entity["unit_key"] == "slave_2"
        assert room_by_entity["name"] == "Upstairs Bath"

        room_by_device = build_room_overview_response(hass, unit=gw2_shared_dev.id)
        assert room_by_device["entry_id"] == entry2.entry_id
        assert room_by_device["name"] == "Upstairs Bath"

        room_by_name = build_room_overview_response(hass, unit="upstairs bath")
        assert room_by_name["entry_id"] == entry2.entry_id
        assert room_by_name["unit_key"] == "slave_2"

        settings_by_entity = build_unit_settings_response(
            hass, entity_id=gw2_studio_ents["supply_level"]
        )
        assert settings_by_entity["found"] is True
        assert settings_by_entity["entry_id"] == entry2.entry_id
        assert settings_by_entity["humidity_settings"][0]["value"] == 62

        climate_by_unit = build_climate_history_meta_response(hass, scope="room", unit="gw2_studio")
        assert climate_by_unit["found"] is True
        assert climate_by_unit["entry_id"] == entry2.entry_id
        assert climate_by_unit["co2_starting_point"] == 900

        climate_by_entity = build_climate_history_meta_response(
            hass, scope="room", entity_id=gw2_shared_ents["supply_level"]
        )
        assert climate_by_entity["entry_id"] == entry2.entry_id
        assert climate_by_entity["name"] == "Upstairs Bath"

        # Explicit entry_id targets gateway #2 across house/matrix/filter/health/dashboard builders.
        assert build_house_overview_response(hass, entry_id=entry2.entry_id)["entry_id"] == (
            entry2.entry_id
        )
        assert build_cross_ventilation_response(hass, entry_id=entry2.entry_id)["entry_id"] == (
            entry2.entry_id
        )
        assert build_climate_matrix_response(hass, entry_id=entry2.entry_id)["entry_id"] == (
            entry2.entry_id
        )
        assert build_filter_maintenance_response(hass, entry_id=entry2.entry_id)["entry_id"] == (
            entry2.entry_id
        )
        assert build_system_health_response(hass, entry_id=entry2.entry_id)["entry_id"] == (
            entry2.entry_id
        )
        assert build_house_overview_response(hass, entry_id="missing-entry")["found"] is False

        # Dashboard/view/section builders respect unit and entry_id for gateway #2.
        gw2_dash = build_dashboard_config(hass, entry_id=entry2.entry_id)
        assert "room-gw2-studio" in [v["path"] for v in gw2_dash["views"]]
        gw2_room_view = build_view_config(hass, view="room", unit="gw2_studio")
        assert gw2_room_view["title"] == "Studio"
        gw2_room_section = build_section_config(hass, section="room", unit="gw2_studio")
        assert gw2_room_section["cards"][0]["unit"] == "gw2_studio"

        # Foreign entity_id does not resolve to a Meltem room.
        assert build_room_overview_response(hass, entity_id=foreign_ent.entity_id)["found"] is False

        # Cross-entry isolation: gateway #2 entity_id / device_id must NOT match gateway #1's
        # room even when both gateways share the same room key ("slave_2").
        assert (
            build_room_overview_response(
                hass,
                entry_id=entry1.entry_id,
                entity_id=gw2_shared_ents["supply_level"],
            )["found"]
            is False
        )
        assert (
            build_room_overview_response(
                hass,
                entry_id=entry1.entry_id,
                unit=gw2_shared_dev.id,
            )["found"]
            is False
        )
        gw1_conn_eid = resolve_entry_entity_index(hass, entry1.entry_id, ()).gateway[
            "gateway_connectivity"
        ]
        assert (
            build_room_overview_response(hass, entry_id=entry1.entry_id, entity_id=gw1_conn_eid)[
                "found"
            ]
            is False
        )

    async def test_widget_common_edge_cases_for_paths_states_and_overlays(
        self, hass: HomeAssistant
    ) -> None:
        # Colliding room view path handles rooms=None, explicit slave, room lookup, and base fallback.
        colliding = (
            RoomConfig(key="living_room", name="Living 1", profile="ii_plain", slave=2),
            RoomConfig(key="living-room", name="Living 2", profile="ii_plain", slave=3),
        )
        assert room_view_path("living_room") == "room-living-room"
        assert room_view_path("living_room", rooms=colliding, slave=2) == "room-living-room-2"
        assert room_view_path("living_room", rooms=colliding) == "room-living-room-2"
        assert room_view_path("living room", rooms=colliding) == "room-living-room"

        # Numeric helpers reject non-finite values / bools and canonicalize -0.0 to +0.0.
        assert float_opt(None) is None
        assert float_opt(True) is None
        assert float_opt(float("nan")) is None
        assert float_opt(float("inf")) is None
        _assert_positive_zero(float_opt(-0.0))

        assert avg_outdoor_temp([]) is None
        assert avg_outdoor_temp([float("nan"), float("inf")]) is None
        assert avg_outdoor_temp([float("nan"), 10.0, 10.2]) == 10.1
        _assert_positive_zero(avg_outdoor_temp([-0.04, -0.02]))

        # Non-finite state string returns None; -0.0 canonicalizes to +0.0.
        hass.states.async_set("sensor.nan_power", "nan")
        assert state_float(hass, "sensor.nan_power", power_unit=True) is None
        hass.states.async_set("sensor.neg_zero_power", "-0.0")
        _assert_positive_zero(state_float(hass, "sensor.neg_zero_power", power_unit=True))
        hass.states.async_set("sensor.tiny_neg_power", "-0.04", {"unit_of_measurement": "W"})
        _assert_positive_zero(
            optional_room_thermal_power(
                hass,
                {"heat_recovery_power": "sensor.tiny_neg_power"},
                "heat_recovery_power",
                temp_ok=True,
                flow_ok=True,
                state=RoomState(),
                is_loss=False,
            )
        )

        # Write value formatting covers %, localized min/Min., plain int, and unknown fallback types.
        assert _format_write_value(42, "en") == "42"
        assert _format_write_value(60, "en", unit="%") == "60%"
        assert _format_write_value(60, "de", unit="%") == "60\u00a0%"
        assert _format_write_value(5, "en", unit="min") == "5\u00a0min"
        assert _format_write_value(5, "de", unit="min") == "5\u00a0Min."
        assert _format_write_value(5, "de-AT", unit="min") == "5\u00a0Min."
        assert _format_write_value(3.5, "en") == "3.5"

        # Mismatch without actual_value returns None; whitespace-only last_error falls back cleanly.
        now = dt_util.utcnow()
        assert (
            write_status_detail(
                WriteConfirmation(
                    expected_value=(40, 40), started_at=now, status=WriteStatus.MISMATCH
                ),
                "mismatch",
                lang="en",
                secret="",
            )
            is None
        )
        assert (
            write_status_detail(
                WriteConfirmation(
                    expected_value=(40, 40),
                    started_at=now,
                    status=WriteStatus.UNCONFIRMED,
                    last_error="   ",
                ),
                "unconfirmed",
                lang="en",
                secret="",
            )
            == "No confirming readback received in time."
        )

        room = RoomConfig(key="slave_2", name="Straße", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
            "flow_control",
            "hours",
        )
        entry, coord = attach_loaded_entry(hass, rooms=[room], states={"slave_2": state})

        # Whitespace-only inputs normalize to None (single-unit fallback) and casefold handles ß/SS.
        assert resolve_room(hass, coord, unit="   ", entity_id="   ") == room
        assert resolve_room(hass, coord, unit="STRASSE") == room

        # Deviceless entity in ER still indexes cleanly; entity_id with fallback unit resolves room.
        deviceless = er.async_get(hass).async_get_or_create(
            "sensor",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "slave_2", "operating_hours"),
            config_entry=entry,
            device_id=None,
        )
        assert resolve_unit_entity_ids(hass, entry.entry_id, "slave_2")["operating_hours"] == (
            deviceless.entity_id
        )
        assert resolve_room(hass, coord, unit="slave_2", entity_id=deviceless.entity_id) == room

        # Missing flow group yields (None, None); optimistic preset/intensive overlays surface live
        # only while available (never on an unavailable room).
        assert unit_live_flows(coord, "slave_2", available=True) == (None, None)
        with (
            patch.object(coord, "optimistic_preset_mode", return_value="high"),
            patch.object(coord, "optimistic_intensive", return_value=True),
        ):
            live = build_room_overview_response(hass, unit="slave_2")
            assert live["preset_mode"] == "high"
            assert live["intensive_active"] is True

            coord.room_runtime("slave_2").read_failures = 3
            offline = build_room_overview_response(hass, unit="slave_2")
            assert offline["available"] is False
            assert offline["operation_mode"] is None
            assert offline["preset_mode"] is None
            assert offline["intensive_active"] is None

        # optional_room_read_available handles unavailable room and failed coordinator updates.
        assert (
            optional_room_read_available(
                coord, "slave_2", "operating_hours", requires_room_available=True
            )
            is False
        )
        coord.last_update_success = False
        assert (
            optional_room_read_available(
                coord, "slave_2", "operating_hours", requires_room_available=False
            )
            is False
        )

    async def test_single_room_card_picker_preview_fallback_on_multi_unit_setup(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.const import CONF_ROOM_ORDER, CONF_ROOM_SORT_MODE
        from custom_components.meltem_ventilation.frontend import (
            build_climate_history_meta_response,
            build_unit_schedule_response,
            build_unit_settings_response,
        )

        living = RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2)
        office = RoomConfig(key="slave_3", name="Office", profile="ii_f", slave=3)
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, office],
            states={"slave_2": state, "slave_3": state},
            options={
                CONF_ROOM_SORT_MODE: "custom",
                CONF_ROOM_ORDER: ["slave_3", "slave_2"],
            },
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # Card Picker previews omit unit/entity_id and fall back to the first configured room
        # across all 5 single-room cards (room, hrv -> room_overview; climate_chart; unit_settings;
        # schedule).
        room_preview = build_room_overview_response(hass)
        assert room_preview["found"] is True
        assert room_preview["unit_key"] == "slave_3"

        climate_preview = build_climate_history_meta_response(hass, scope="room")
        assert climate_preview["found"] is True
        assert climate_preview["scope"] == "room"
        assert climate_preview["unit_key"] == "slave_3"

        settings_preview = build_unit_settings_response(hass)
        assert settings_preview["found"] is True
        assert settings_preview["unit_key"] == "slave_3"

        schedule_preview = build_unit_schedule_response(hass)
        assert schedule_preview["found"] is True
        assert schedule_preview["unit_key"] == "slave_3"

        # Explicitly provided unknown unit/entity IDs still fail cleanly (no fallback masking).
        assert build_room_overview_response(hass, unit="unknown_unit")["found"] is False
        assert build_room_overview_response(hass, entity_id="sensor.unknown")["found"] is False
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="unknown_unit")["found"]
            is False
        )
        assert build_unit_settings_response(hass, unit="unknown_unit")["found"] is False
        assert build_unit_schedule_response(hass, unit="unknown_unit")["found"] is False
        assert resolve_room(hass, coord) is None


class TestHouseAndCrossVentilationWidgets:
    async def test_house_connectivity_totals_outdoor_temp_and_alerts(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                outdoor_air_temperature=7.4,
                operation_mode="manual",
                preset_mode="medium",
                intensive_active=False,
                frost_protection_active=True,
                error_status=True,
                filter_change_due=True,
                days_until_filter_change=0,
            ),
            "flow",
            "flow_control",
            "intensive",
            "status",
            "filter",
            "temperature",
        )
        rooms = [
            RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
            RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3),
            RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        ]
        failed_health = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        offline_state = RoomState().with_read_health("flow", failed_health)
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 99.0}
        entry, coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={"slave_2": living_state, "slave_3": offline_state, "slave_4": RoomState()},
            transport_diag=transport_diag,
        )
        living_outdoor = register_unit_entities(
            hass, entry, "slave_2", [("sensor", "outdoor_air_temperature")]
        )["outdoor_air_temperature"].entity_id
        coord.room_runtime("slave_3").read_failures = 3
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )

        house = build_house_overview_response(hass, language="en")
        assert house["found"] is True
        assert house["gateway_connected"] is False
        assert house["configured_unit_count"] == 3
        assert house["totals_complete"] is False
        assert len(house["unknown_units"]) == 2
        assert house["outdoor_air_temperature"] == 7.4
        assert house["outdoor_temperature_entity_id"] == living_outdoor
        # Gateway-offline alert suppresses redundant per-unit offline/stale alerts while keeping hardware faults.
        alert_codes = {a["code"] for a in house["alerts"]}
        assert {"gateway_offline", "unit_error", "unit_frost", "unit_filter"} <= alert_codes
        assert "unit_offline" not in alert_codes
        assert "unit_data_health" not in alert_codes
        assert build_room_overview_response(hass, unit="slave_2")["write_status"] == "pending"
        assert build_room_overview_response(hass, unit="slave_3")["write_status"] is None

        # When gateway is connected, an individual offline unit still raises unit_offline.
        transport_diag["seconds_since_any_answer"] = 5.0
        connected_house = build_house_overview_response(hass, language="en")
        assert connected_house["gateway_connected"] is True
        assert "unit_offline" in {a["code"] for a in connected_house["alerts"]}
        assert "gateway_offline" not in {a["code"] for a in connected_house["alerts"]}

        # Single connected room with no outdoor temp sensor yields complete totals and None outdoor temp.
        single_room = RoomConfig(key="slave_5", name="Office", profile="ii_plain", slave=5)
        single_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        set_coordinator_rooms(coord, [single_room], {"slave_5": single_state})
        transport_diag.clear()
        assert build_house_overview_response(hass, language="en")["gateway_connected"] is None
        transport_diag["seconds_since_any_answer"] = 5.0
        single_house = build_house_overview_response(hass, language="en")
        assert single_house["gateway_connected"] is True
        assert single_house["totals_complete"] is True
        assert single_house["total_airflow_balance"] == 0
        assert single_house["outdoor_air_temperature"] is None
        assert single_house["outdoor_temperature_entity_id"] is None

    async def test_active_cross_vent_thermal_opt_in_and_rf_alerts(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        voc_room = RoomConfig(key="slave_2", name="Living", profile="ii_fc_voc", slave=2)
        bath_room = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        voc_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=50,
                extract_air_flow=0,
                extract_air_temperature=22.0,
                supply_air_temperature=19.5,
                outdoor_air_temperature=5.0,
                humidity_extract_air=55,
                humidity_supply_air=42,
                absolute_humidity_extract_air=10.6,
                absolute_humidity_supply_air=7.1,
                co2_extract_air=920,
                voc_supply_air=310,
                voc_extract_air=420,
                operation_mode="unbalanced",
                device_fault=True,
                value_error_status=True,
                days_until_filter_change=25,
                filter_change_due=False,
            ),
            "flow",
            "flow_control",
            "intensive",
            "status",
            "temperature",
            "air_quality",
            "filter",
            "device_fault",
            "value_error",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=0, extract_air_flow=50, operation_mode="unbalanced"), "flow"
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[voc_room, bath_room],
            states={"slave_2": voc_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 3.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "voc_extract_air"),
                ("binary_sensor", "device_fault"),
                ("binary_sensor", "value_error_status"),
            ],
        )
        gw_ents = register_gateway_entities(
            hass,
            entry,
            [
                ("sensor", "gateway_heat_recovery_power"),
                ("sensor", "gateway_heat_recovery_energy"),
                ("sensor", "gateway_heat_loss_power"),
                ("sensor", "gateway_heat_loss_energy"),
            ],
        )
        hass.states.async_set(gw_ents["gateway_heat_recovery_energy"].entity_id, "12.4")
        hass.states.async_set(gw_ents["gateway_heat_loss_energy"].entity_id, "bad-value")
        hass.states.async_set(gw_ents["gateway_heat_loss_power"].entity_id, "140.0")

        stale = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        coord.data["slave_2"] = voc_state.with_read_health("hours", stale)
        coord.write_confirmations.record_pending(
            "slave_2", "operation_mode", "automatic", baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2", "operation_mode", WriteStatus.FAILED, error="busy"
        )
        coord.write_confirmations.record_pending("slave_2", "preset_mode", "high", baseline=fresh)
        coord.write_confirmations.set_status(
            "slave_2", "preset_mode", WriteStatus.CONFIRMED, actual_value="high"
        )

        house = build_house_overview_response(hass, language="en")
        assert house["max_common_airflow"] == 97
        assert house["active_cross_ventilation"] == {
            "active": True,
            "supply_units": ["Living"],
            "extract_units": ["Bath"],
            "supply_flow": 50,
            "extract_flow": 50,
        }
        assert house["heat_recovery_energy_kwh"] == 12.4
        assert house["heat_loss_energy_kwh"] is None
        assert house["heat_loss_power_w"] == 140.0
        # Fallback in-memory power returns 0.0 when one-sided flow has 0 W recovery.
        assert house["heat_recovery_power_w"] == 0.0
        assert {"unit_device_fault", "unit_value_error", "unit_data_health"} <= {
            a["code"] for a in house["alerts"]
        }

        # Write issues alone must NOT emit duplicate unit_data_health alert banners
        # when all read groups are fresh (cards already show dedicated write badges).
        coord.data["slave_2"] = voc_state
        house_write_only = build_house_overview_response(hass, language="en")
        room_write_only = build_room_overview_response(hass, unit="slave_2", language="en")
        assert house_write_only["write_issue_unit_count"] == 1
        assert room_write_only["write_status"] == "failed"
        assert "unit_data_health" not in {a["code"] for a in house_write_only["alerts"]}
        assert "unit_data_health" not in {a["code"] for a in room_write_only["alerts"]}

        # Balanced flow clears active cross-vent; pending optimistic levels re-enable it immediately.
        coord.data["slave_2"] = replace(voc_state, supply_air_flow=40, extract_air_flow=40)
        coord.data["slave_3"] = replace(bath_state, supply_air_flow=35, extract_air_flow=35)
        assert build_house_overview_response(hass)["active_cross_ventilation"]["active"] is False

        with _optimistic_levels(coord, {"slave_2": (45, 0), "slave_3": (0, 45)}):
            pending_cv = build_house_overview_response(hass)["active_cross_ventilation"]
            assert pending_cv == {
                "active": True,
                "supply_units": ["Living"],
                "extract_units": ["Bath"],
                "supply_flow": 45,
                "extract_flow": 45,
            }

        # Missing temperature group or last_update_success=False returns None for thermal power fallback.
        coord.data["slave_2"] = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40), "flow"
        )
        assert build_house_overview_response(hass)["heat_recovery_power_w"] is None
        hass.states.async_set(
            gw_ents["gateway_heat_recovery_power"].entity_id, "245.6", {"unit_of_measurement": "W"}
        )
        assert build_house_overview_response(hass)["heat_recovery_power_w"] == 245.6
        coord.last_update_success = False
        failed_house = build_house_overview_response(hass)
        assert failed_house["heat_recovery_power_w"] is None
        assert failed_house["heat_recovery_energy_kwh"] is None
        assert failed_house["heat_loss_power_w"] is None
        assert failed_house["heat_loss_energy_kwh"] is None

    async def test_sensor_mode_targets_cross_vent_context_and_parity(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        office = RoomConfig(key="slave_3", name="Office", profile="ii_fc_voc", slave=3)
        bedroom = RoomConfig(key="slave_4", name="Bedroom", profile="ii_f", slave=4)
        bath = RoomConfig(key="slave_5", name="Bath", profile="s_plain", slave=5)

        states = {
            "slave_2": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=35,
                    extract_air_flow=35,
                    operation_mode="automatic",
                    outdoor_air_temperature=4.5,
                    extract_air_temperature=21.5,
                    humidity_extract_air=52,
                    co2_extract_air=800,
                    frost_protection_active=True,
                ),
                "flow",
                "flow_control",
                "status",
                "temperature",
                "air_quality",
            ),
            "slave_3": with_fresh_read_groups(
                RoomState(supply_air_flow=35, extract_air_flow=35, operation_mode="manual"),
                "flow",
                "flow_control",
            ),
            "slave_4": with_fresh_read_groups(
                RoomState(supply_air_flow=30, extract_air_flow=0, operation_mode="unbalanced"),
                "flow",
                "flow_control",
            ),
            "slave_5": with_fresh_read_groups(
                RoomState(supply_air_flow=0, extract_air_flow=30, operation_mode="unbalanced"),
                "flow",
                "flow_control",
            ),
        }
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, office, bedroom, bath],
            states=states,
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "supply_air_flow"),
                ("sensor", "extract_air_flow"),
                ("sensor", "outdoor_air_temperature"),
                ("sensor", "humidity_extract_air"),
                ("sensor", "co2_extract_air"),
            ],
        )
        ent_reg = er.async_get(hass)
        living_mode_eid = ent_reg.async_get_entity_id(
            "select", DOMAIN, room_entity_unique_id(entry.entry_id, "slave_2", "operation_mode")
        )
        office_mode_eid = ent_reg.async_get_entity_id(
            "select", DOMAIN, room_entity_unique_id(entry.entry_id, "slave_3", "operation_mode")
        )
        assert living_mode_eid is not None
        assert office_mode_eid is not None
        ent_reg.async_update_entity(office_mode_eid, disabled_by=er.RegistryEntryDisabler.USER)

        house = build_house_overview_response(hass, language="en")
        house_by_key = {u["key"]: u for u in house["units"]}
        plain_mode_eid = ent_reg.async_get_entity_id(
            "select", DOMAIN, room_entity_unique_id(entry.entry_id, "slave_5", "operation_mode")
        )
        assert plain_mode_eid is not None
        assert house_by_key["slave_2"]["default_sensor_mode"] == "automatic"
        assert house_by_key["slave_2"]["operation_mode_entity_id"] == living_mode_eid
        assert "temperature_program" in house_by_key["slave_2"]["operation_mode_options"]
        assert "night_ventilation" in house_by_key["slave_2"]["operation_mode_options"]
        assert house_by_key["slave_3"]["default_sensor_mode"] is None
        assert house_by_key["slave_3"]["operation_mode_entity_id"] is None
        assert house_by_key["slave_3"]["operation_mode_options"] == []
        assert house_by_key["slave_4"]["default_sensor_mode"] == "humidity_control"
        assert "temperature_program" in house_by_key["slave_4"]["operation_mode_options"]
        assert house_by_key["slave_5"]["default_sensor_mode"] is None
        assert house_by_key["slave_5"]["operation_mode_entity_id"] == plain_mode_eid
        assert house_by_key["slave_5"]["operation_mode_options"] == [
            "inactive",
            "interval",
            "night_ventilation",
        ]

        # Re-enable office operation_mode -> ii_fc_voc maps to automatic; verify CV payload + entity watch keys.
        ent_reg.async_update_entity(office_mode_eid, disabled_by=None)
        cv = build_cross_ventilation_response(hass, language="de")
        assert cv["found"] is True
        assert cv["max_common_airflow"] == 97
        assert cv["outdoor_air_temperature"] == 4.5
        assert cv["gateway_connected"] is True
        assert "gateway_connectivity" in cv["gateway_entities"]
        cv_by_key = {u["key"]: u for u in cv["units"]}
        assert cv_by_key["slave_2"]["frost_protection_active"] is True
        assert cv_by_key["slave_2"]["extract_air_temperature"] == 21.5
        assert cv_by_key["slave_2"]["humidity_extract_air"] == 52
        assert cv_by_key["slave_2"]["co2_extract_air"] == 800
        assert cv_by_key["slave_2"]["default_sensor_mode"] == "automatic"
        assert cv_by_key["slave_3"]["operation_mode_entity_id"] == office_mode_eid
        assert cv_by_key["slave_3"]["default_sensor_mode"] == "automatic"
        assert cv_by_key["slave_4"]["default_sensor_mode"] == "humidity_control"
        assert cv_by_key["slave_5"]["extract_air_temperature"] is None
        assert cv_by_key["slave_5"]["default_sensor_mode"] is None
        assert {
            "supply_level",
            "extract_level",
            "supply_air_flow",
            "extract_air_flow",
            "frost_protection_active",
            "connectivity",
            "extract_air_temperature",
            "outdoor_air_temperature",
            "humidity_extract_air",
            "co2_extract_air",
        } <= set(cv_by_key["slave_2"]["entities"])

        # Pending optimistic unbalanced write derives operation_mode="unbalanced" in cross-vent too.
        with _optimistic_levels(coord, {"slave_2": (40, 0)}):
            assert (
                _by_key(build_cross_ventilation_response(hass)["units"], "slave_2")[
                    "operation_mode"
                ]
                == "unbalanced"
            )

        # Shared airflow distribution parity vectors matching frontend/tests/cross_vent_logic.test.ts.
        assert _distribute_airflow(91, [97, 100]) == [45, 46]
        assert _distribute_airflow(91, [100, 97]) == [46, 45]
        assert _distribute_airflow(100, [97, 97, 97]) == [34, 33, 33]
        assert _distribute_airflow(195, [97, 100]) == [97, 98]
        assert _distribute_airflow(101, [97, 100, 100]) == [33, 34, 34]

    async def test_pending_airflow_overlay_derives_mode_and_prevents_stale_preset_leak(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                operation_mode="manual",
                preset_mode="medium",
                intensive_active=True,
            ),
            "flow",
            "flow_control",
            "intensive",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (0, 0), baseline=fresh
        )
        with _optimistic_levels(coord, {"slave_2": (0, 0)}):
            house_off = build_house_overview_response(hass, language="en")
            assert house_off["pending_unit_count"] == 1
            assert house_off["write_issue_unit_count"] == 0
            assert house_off["total_supply_air_flow"] == 30
            assert house_off["total_extract_air_flow"] == 30
            living_house = _by_key(house_off["units"], "slave_2")
            assert living_house["operation_mode"] == "off"
            assert living_house["preset_mode"] is None
            assert living_house["intensive_active"] is False
            assert living_house["write_status"] == "pending"

            room_off = build_room_overview_response(hass, unit="slave_2", language="en")
            assert room_off["level_source"] == "pending"
            assert room_off["operation_mode"] == "off"
            assert room_off["preset_mode"] is None
            assert room_off["intensive_active"] is False

        # Pending balanced non-zero write derives "manual" and preserves intensive_active.
        with _optimistic_levels(coord, {"slave_2": (55, 55)}):
            living_man = _by_key(build_house_overview_response(hass)["units"], "slave_2")
            assert living_man["operation_mode"] == "manual"
            assert living_man["preset_mode"] is None
            assert living_man["intensive_active"] is True

        # Pending unbalanced write derives "unbalanced" and counts mismatch issues.
        with _optimistic_levels(coord, {"slave_2": (50, 0)}):
            coord.write_confirmations.set_status(
                "slave_2", "airflow_levels", WriteStatus.MISMATCH, actual_value=(40, 40)
            )
            house_unbal = build_house_overview_response(hass, language="en")
            assert house_unbal["write_issue_unit_count"] == 1
            assert _by_key(house_unbal["units"], "slave_2")["operation_mode"] == "unbalanced"
            cv_living = _by_key(
                build_cross_ventilation_response(hass, language="en")["units"], "slave_2"
            )
            assert cv_living["level_source"] == "pending"
            assert cv_living["write_status"] == "mismatch"
            assert (
                cv_living["write_status_detail"]
                == "Expected 0\u00a0m³/h, unit reported 40\u00a0m³/h."
            )

    async def test_alert_ordering_outdoor_sanitization_language_fallback_and_zero_rooms(
        self, hass: HomeAssistant
    ) -> None:
        ts = dt_util.utcnow()
        failed_health = ReadHealth(last_attempt=ts, consecutive_failures=3, last_error="timeout")
        # Room 1 has only warnings + NaN outdoor temp; Room 2 has valid outdoor temp + error;
        # Room 3 has humidity profile but explicit supported_entity_keys excluding outdoor temp.
        room_warn = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        room_err = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        room_no_outdoor = RoomConfig(
            key="slave_4",
            name="Studio",
            profile="ii_f",
            slave=4,
            supported_entity_keys=frozenset({"supply_level", "extract_level"}),
        )
        states = {
            "slave_2": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=35,
                    extract_air_flow=35,
                    outdoor_air_temperature=float("nan"),
                    frost_protection_active=True,
                    filter_change_due=True,
                    days_until_filter_change=0,
                ),
                "flow",
                "status",
                "filter",
                "temperature",
            ),
            "slave_3": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=40,
                    extract_air_flow=40,
                    outdoor_air_temperature=6.4,
                    error_status=True,
                ),
                "flow",
                "status",
                "temperature",
            ),
            "slave_4": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    outdoor_air_temperature=25.0,
                ),
                "flow",
                "temperature",
            ),
        }
        transport_diag: dict[str, float | int | None] = {"seconds_since_any_answer": 99.0}
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[room_warn, room_err, room_no_outdoor],
            states=states,
            transport_diag=transport_diag,
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "outdoor_air_temperature")],
        )
        bedroom_outdoor = register_unit_entities(
            hass,
            entry,
            "slave_3",
            [("sensor", "outdoor_air_temperature")],
        )["outdoor_air_temperature"].entity_id

        # Alerts sort errors before warnings while keeping gateway_offline first and room order intact.
        house = build_house_overview_response(hass, language="en")
        assert [(a["code"], a["severity"], a["unit_key"]) for a in house["alerts"]] == [
            ("gateway_offline", "error", None),
            ("unit_error", "error", "slave_3"),
            ("unit_frost", "warning", "slave_2"),
            ("unit_filter", "warning", "slave_2"),
        ]
        assert house["alerts"][0]["navigation_path"] == MAINTENANCE_VIEW_PATH
        # Non-finite Room 1 outdoor temp does not hijack outdoor_temperature_entity_id, and
        # Room 3 (without supported outdoor_air_temperature) does not pollute the average.
        assert house["outdoor_air_temperature"] == 6.4
        assert house["outdoor_temperature_entity_id"] == bedroom_outdoor
        assert build_cross_ventilation_response(hass)["outdoor_air_temperature"] == 6.4

        # Offline Room 2 + two finite rooms: keeps first valid entity ID (Bedroom sorts before Living) and canonicalizes -0.0.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=-0.02)
        coord.data["slave_3"] = replace(coord.data["slave_3"], outdoor_air_temperature=-0.01)
        house_zero = build_house_overview_response(hass, language="en")
        _assert_positive_zero(house_zero["outdoor_air_temperature"])
        assert house_zero["outdoor_temperature_entity_id"] == bedroom_outdoor

        # Whitespace-only language override falls back to hass.config.language across all 3 builders.
        hass.config.language = "de"
        assert build_house_overview_response(hass, language="   ")["language"] == "de"
        assert (
            build_room_overview_response(hass, unit="slave_2", language="   ")["language"] == "de"
        )
        assert build_cross_ventilation_response(hass, language="   ")["language"] == "de"

        # Offline Room 2 emits unit_offline error ahead of Room 1 warnings when gateway is online.
        transport_diag["seconds_since_any_answer"] = 2.0
        coord.data["slave_3"] = RoomState().with_read_health("flow", failed_health)
        coord.room_runtime("slave_3").read_failures = 3
        online_house = build_house_overview_response(hass, language="en")
        assert online_house["alerts"][0]["code"] == "unit_offline"
        assert online_house["alerts"][0]["unit_key"] == "slave_3"

        # Zero configured rooms on a loaded coordinator returns calm empty lists with found=True.
        set_coordinator_rooms(coord, [])
        empty_house = build_house_overview_response(hass, language="en")
        assert empty_house["found"] is True
        assert empty_house["configured_unit_count"] == 0
        assert empty_house["totals_complete"] is False
        assert empty_house["max_common_airflow"] == 100
        assert empty_house["active_cross_ventilation"]["active"] is False
        assert empty_house["units"] == []

        empty_cv = build_cross_ventilation_response(hass, language="en")
        assert empty_cv["found"] is True
        assert empty_cv["max_common_airflow"] == 100
        assert empty_cv["active_cross_ventilation"]["active"] is False
        assert empty_cv["units"] == []


class TestRoomOverviewWidget:
    async def test_capabilities_hrv_status_and_opt_in_thermal_unit_conversion(
        self, hass: HomeAssistant
    ) -> None:
        voc_room = RoomConfig(key="slave_2", name="Living", profile="ii_fc_voc", slave=2)
        plain_only = RoomConfig(
            key="slave_6",
            name="Storage",
            profile="s_plain",
            slave=6,
            supported_entity_keys=frozenset({"supply_level", "extract_level"}),
        )
        voc_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=50,
                extract_air_flow=0,
                outdoor_air_temperature=4.5,
                extract_air_temperature=21.5,
                supply_air_temperature=19.5,
                exhaust_temperature=6.7,
                humidity_extract_air=52,
                humidity_supply_air=38,
                absolute_humidity_extract_air=10.6,
                absolute_humidity_supply_air=7.1,
                co2_extract_air=800,
                voc_supply_air=310,
                voc_extract_air=420,
            ),
            "flow",
            "temperature",
            "air_quality",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[voc_room, plain_only],
            states={"slave_2": voc_state, "slave_6": RoomState()},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(hass, entry, "slave_2", [("sensor", "voc_extract_air")])

        # Disabled-by-default room thermal sensors stay strictly opt-in (None).
        default_payload = build_room_overview_response(hass, unit="slave_2", language="en")
        assert default_payload["supports_hrv"] is True
        assert default_payload["supports_voc"] is True
        assert default_payload["sensor_control_options"] == [
            "humidity_control",
            "co2_control",
            "automatic",
        ]
        assert default_payload["preset_options"] == ["low", "medium", "high"]
        assert default_payload["exhaust_temperature"] == 6.7
        assert default_payload["voc_supply_air"] == 310
        assert default_payload["voc_extract_air"] == 420
        assert default_payload["dehumidification_possible"] is True
        assert default_payload["heat_recovery_status"] == "fans_stopped"
        assert default_payload["heat_recovery_efficiency"] is None
        assert default_payload["heat_recovery_power_w"] is None
        assert default_payload["heat_recovery_energy_kwh"] is None
        assert default_payload["heat_loss_power_w"] is None
        assert default_payload["heat_loss_energy_kwh"] is None

        # Plain profile without operation_mode / preset_mode / HRV sensors.
        plain_payload = build_room_overview_response(hass, unit="slave_6", language="en")
        assert plain_payload["operation_mode_options"] == []
        assert plain_payload["sensor_control_options"] == []
        assert plain_payload["preset_options"] == []
        assert plain_payload["heat_recovery_status"] is None

        # Balanced flow yields finite HRV efficiency; enabled thermal entities compute fallback & convert kW/Wh.
        coord.data["slave_2"] = replace(voc_state, supply_air_flow=40, extract_air_flow=40)
        thermal_ents = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "heat_recovery_power"),
                ("sensor", "heat_recovery_energy"),
                ("sensor", "heat_loss_power"),
                ("sensor", "heat_loss_energy"),
            ],
        )
        hass.states.async_set(thermal_ents["heat_recovery_energy"].entity_id, "18.4")
        hass.states.async_set(thermal_ents["heat_loss_power"].entity_id, "27.5")
        room_enabled = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_enabled["heat_recovery_status"] == "ok"
        assert room_enabled["heat_recovery_efficiency"] == 88.2
        assert room_enabled["heat_recovery_power_w"] == 204.0
        assert room_enabled["heat_recovery_energy_kwh"] == 18.4
        assert room_enabled["heat_loss_power_w"] == 27.5
        assert room_enabled["heat_loss_energy_kwh"] is None

        # Customized HA display units (kW / Wh) convert accurately to W / kWh.
        hass.states.async_set(
            thermal_ents["heat_recovery_power"].entity_id, "0.25", {"unit_of_measurement": "kW"}
        )
        hass.states.async_set(
            thermal_ents["heat_recovery_energy"].entity_id, "1500", {"unit_of_measurement": "Wh"}
        )
        converted = build_room_overview_response(hass, unit="slave_2", language="en")
        assert converted["heat_recovery_power_w"] == 250.0
        assert converted["heat_recovery_energy_kwh"] == 1.5

        # Missing temperature group reports missing_readings and drops thermal fallback power.
        hass.states.async_remove(thermal_ents["heat_recovery_power"].entity_id)
        coord.data["slave_2"] = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40), "flow"
        )
        missing = build_room_overview_response(hass, unit="slave_2", language="en")
        assert missing["heat_recovery_status"] == "missing_readings"
        assert missing["heat_recovery_power_w"] is None
        assert missing["heat_recovery_energy_kwh"] is None
        assert missing["heat_loss_power_w"] is None
        assert missing["heat_loss_energy_kwh"] is None

    @pytest.mark.parametrize(
        ("write_key", "expected", "actual", "language", "expected_detail"),
        [
            (
                "airflow_levels",
                (40, 40),
                (30, 30),
                "en",
                "Expected 40\u00a0m³/h, unit reported 30\u00a0m³/h.",
            ),
            (
                "airflow_levels",
                (40, 40),
                (30, 30),
                "de",
                "Erwartet: 40\u00a0m³/h, Gerät meldet: 30\u00a0m³/h.",
            ),
            (
                "airflow_levels",
                (40, 40),
                (50, 0),
                "en",
                "Expected 40\u00a0m³/h, unit reported 50/0\u00a0m³/h.",
            ),
            ("intensive", True, False, "de", "Erwartet: Ein, Gerät meldet: Aus."),
            ("operation_mode", "automatic", "manual", "en", "Expected Auto, unit reported Manual."),
            (
                "airflow_levels",
                (0, 0),
                "intensive",
                "en",
                "Expected 0\u00a0m³/h, unit reported Intensive.",
            ),
            ("operation_mode", "off", "intensive", "de", "Erwartet: Aus, Gerät meldet: Intensiv."),
            (
                "preset_mode",
                "medium",
                "inactive",
                "en",
                "Expected Medium, unit reported No quick mode.",
            ),
            (
                "preset_mode",
                "medium",
                "inactive",
                "de",
                "Erwartet: Mittel, Gerät meldet: Kein Schnellmodus.",
            ),
        ],
    )
    async def test_write_mismatch_detail_synthesis(
        self,
        hass: HomeAssistant,
        write_key: str,
        expected: str | int | bool | tuple[int, int],
        actual: str | int | bool | tuple[int, int],
        language: str,
        expected_detail: str,
    ) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        coord.write_confirmations.record_pending("slave_2", write_key, expected, baseline=fresh)
        coord.write_confirmations.set_status(
            "slave_2", write_key, WriteStatus.MISMATCH, actual_value=actual
        )

        payload = build_room_overview_response(hass, unit="slave_2", language=language)
        confirmation = coord.write_confirmations.get("slave_2", write_key)
        assert confirmation is not None
        assert payload["write_status"] == "mismatch"
        assert payload["write_status_detail"] == expected_detail
        assert payload["write_status_at"] == confirmation.started_at.isoformat()

    async def test_write_timeout_redaction_and_expiration(self, hass: HomeAssistant) -> None:
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        hass.config_entries.async_update_entry(
            entry, data={CONF_PORT: "/dev/serial/by-id/usb-secret-gw"}
        )

        # Failed write error redacts serial path & R-code.
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (40, 40), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "airflow_levels",
            WriteStatus.FAILED,
            error="port /dev/serial/by-id/usb-secret-gw failed for R00A123",
        )
        failed = build_room_overview_response(hass, unit="slave_2", language="en", is_admin=True)
        assert failed["write_status"] == "failed"
        assert failed["write_status_detail"] is not None
        assert "failed for" in failed["write_status_detail"]
        assert "usb-secret-gw" not in failed["write_status_detail"]
        assert "R00A123" not in failed["write_status_detail"]

        # Wall-clock jumps alone do not expire a write while monotonic age is fresh,
        # whereas monotonic expiry (> retention) prunes it from active status.
        old = coord.write_confirmations.by_room["slave_2"]["airflow_levels"]
        coord.write_confirmations.by_room["slave_2"]["airflow_levels"] = replace(
            old, started_at=ts - timedelta(seconds=900)
        )
        assert build_room_overview_response(hass, unit="slave_2")["write_status"] == "failed"

        coord.write_confirmations.by_room["slave_2"]["airflow_levels"] = replace(
            old,
            started_at=ts - timedelta(seconds=900),
            started_monotonic=(old.started_monotonic or 0.0) - 900.0,
        )
        assert build_room_overview_response(hass, unit="slave_2")["write_status"] is None

        # Timeout-unconfirmed write synthesizes localized timeout message.
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (45, 45), baseline=fresh
        )
        timed_out = coord.write_confirmations.by_room["slave_2"]["airflow_levels"]
        coord.write_confirmations.by_room["slave_2"]["airflow_levels"] = replace(
            timed_out,
            started_at=ts - timedelta(seconds=WRITE_CONFIRMATION_TIMEOUT_SECONDS + 10),
            started_monotonic=None,
        )
        unconfirmed = build_room_overview_response(hass, unit="slave_2", language="en")
        assert unconfirmed["write_status"] == "unconfirmed"
        assert unconfirmed["write_status_detail"] == "No confirming readback received in time."
