"""Tests for frontend widget payload builders (overview, climate, settings, and maintenance)."""

from __future__ import annotations

import asyncio
import math
from collections.abc import Iterator, Mapping, Sequence
from contextlib import contextmanager
from dataclasses import replace
from datetime import timedelta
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
from modbus_connection import GatewayPathUnavailableError, GatewayTargetError
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    DOMAIN,
    WRITE_CONFIRMATION_TIMEOUT_SECONDS,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator import (
    ROOM_UNAVAILABLE_AFTER_FAILURES,
    MeltemDataUpdateCoordinator,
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
    build_climate_matrix_response,
    build_cross_ventilation_response,
    build_dashboard_config,
    build_device_config_hub_response,
    build_filter_maintenance_response,
    build_house_overview_response,
    build_room_overview_response,
    build_section_config,
    build_system_health_response,
    build_unit_schedule_response,
    build_unit_settings_response,
    build_view_config,
)
from custom_components.meltem_ventilation.frontend._widget_common import (
    _format_write_value,
    avg_outdoor_temp,
    coordinator_room_surface_temp,
    coordinator_room_volume,
    coordinator_ventilation_concept_config,
    coordinator_ventilation_concept_evaluation,
    float_opt,
    optional_room_read_available,
    optional_room_thermal_power,
    state_float,
    unit_live_flows,
    write_status_detail,
)
from custom_components.meltem_ventilation.frontend.const import (
    MAINTENANCE_VIEW_PATH,
    SIGNAL_FRONTEND_UPDATE,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_START_SELF_TEST,
)
from custom_components.meltem_ventilation.frontend.widgets import (
    resolve_entry_entity_index,
    resolve_room,
    resolve_unit_entity_ids,
    room_view_path,
)
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.identifiers import (
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.modbus_helpers import (
    MeltemConnectionError,
    MeltemModbusError,
    MeltemReadQuarantinedError,
    classify_transport_error,
    supported_entity_keys_for_profile,
)
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    ReadHealth,
    RoomConfig,
    RoomReadError,
    RoomState,
    WriteConfirmation,
)
from custom_components.meltem_ventilation.self_test import (
    SelfTestRunner,
    SelfTestSnapshot,
    SelfTestStepResult,
    SelfTestUnitReport,
)
from custom_components.meltem_ventilation.services import _distribute_airflow
from custom_components.meltem_ventilation.units import device_area_name
from custom_components.meltem_ventilation.ventilation_concept import (
    VentilationConceptConfig,
    evaluate_ventilation_concept,
)

from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    set_coordinator_rooms,
)
from .common import (
    FakeCoordinatorClient,
    clear_optimistic_levels,
    set_optimistic_levels,
    with_fresh_read_groups,
)


def _assert_positive_zero(value: float | None) -> None:
    """Assert ``value`` is canonical positive ``0.0`` (not ``-0.0`` or ``None``)."""

    assert value is not None
    assert value == 0.0
    assert math.copysign(1.0, value) > 0


def _by_key[T: Mapping[str, object]](items: Sequence[T], key: str) -> T:
    """Return the unique mapping in ``items`` whose ``key`` equals ``key``."""

    matches = [item for item in items if item["key"] == key]
    assert len(matches) == 1, f"Expected one item with key {key!r}, found {len(matches)}"
    return matches[0]


def _by_name[T: Mapping[str, object]](items: Sequence[T], name: str) -> T:
    """Return the unique mapping in ``items`` whose ``name`` equals ``name``."""

    matches = [item for item in items if item["name"] == name]
    assert len(matches) == 1, f"Expected one item with name {name!r}, found {len(matches)}"
    return matches[0]


@contextmanager
def _optimistic_levels(
    coordinator: MeltemDataUpdateCoordinator,
    levels_by_room: Mapping[str, tuple[int, int]],
) -> Iterator[None]:
    """Seed optimistic airflow overlays and guarantee timer teardown on exit."""

    for room_key, levels in levels_by_room.items():
        set_optimistic_levels(coordinator, room_key, levels)
    try:
        yield
    finally:
        for room_key in levels_by_room:
            clear_optimistic_levels(coordinator, room_key)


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
        assert build_room_overview_response(hass)["found"] is False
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
        assert house_by_key["slave_2"]["default_sensor_mode"] == "automatic"
        assert house_by_key["slave_2"]["operation_mode_entity_id"] == living_mode_eid
        assert house_by_key["slave_3"]["default_sensor_mode"] is None
        assert house_by_key["slave_3"]["operation_mode_entity_id"] is None
        assert house_by_key["slave_4"]["default_sensor_mode"] == "humidity_control"
        assert house_by_key["slave_5"]["default_sensor_mode"] is None
        assert house_by_key["slave_5"]["operation_mode_entity_id"] is None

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
        living_outdoor = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "outdoor_air_temperature")],
        )["outdoor_air_temperature"].entity_id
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

        # Offline Room 2 + two finite rooms: keeps first valid entity ID and canonicalizes -0.0.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=-0.02)
        coord.data["slave_3"] = replace(coord.data["slave_3"], outdoor_air_temperature=-0.01)
        house_zero = build_house_overview_response(hass, language="en")
        _assert_positive_zero(house_zero["outdoor_air_temperature"])
        assert house_zero["outdoor_temperature_entity_id"] == living_outdoor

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


class TestClimateChartAndMatrixWidgets:
    async def test_climate_history_meta_scopes_thresholds_and_voc_opt_in(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        office = RoomConfig(key="slave_5", name="Office", profile="ii_fc_voc", slave=5)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=35,
                outdoor_air_temperature=4.5,
                extract_air_temperature=21.5,
                supply_air_temperature=19.5,
                exhaust_temperature=6.7,
                humidity_extract_air=54,
                humidity_supply_air=40,
                co2_extract_air=860,
                humidity_starting_point=60,
                co2_starting_point=800,
            ),
            "flow",
            "temperature",
            "air_quality",
            "control_settings",
        )
        office_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=35,
                extract_air_flow=35,
                operation_mode="co2_control",
                voc_supply_air=420,
                voc_extract_air=390,
            ),
            "flow",
            "flow_control",
            "air_quality",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30), "flow"
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath, office],
            states={"slave_2": living_state, "slave_3": bath_state, "slave_5": office_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("sensor", "supply_air_flow"),
                ("sensor", "extract_air_flow"),
                ("sensor", "supply_air_temperature"),
                ("sensor", "outdoor_air_temperature"),
                ("sensor", "co2_extract_air"),
                ("sensor", "humidity_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(hass, entry, "slave_5", [("sensor", "voc_supply_air")])

        # Multi-unit default scope resolves to house with complete live airflow totals.
        house_meta = build_climate_history_meta_response(hass, language="de")
        assert house_meta["found"] is True
        assert house_meta["scope"] == "house"
        assert house_meta["live"]["supply_air_flow"] == 105.0
        assert house_meta["live"]["extract_air_flow"] == 100.0
        assert house_meta["live"]["airflow_balance"] == 5.0
        assert "supply_air_flow" in house_meta["entities"]
        assert len(house_meta["available_units"]) == 3

        # Room scope exposes thresholds, live readings, and opt-in voc_extract_air gating.
        room_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_2", language="en"
        )
        assert room_meta["found"] is True
        assert room_meta["scope"] == "room"
        assert room_meta["humidity_starting_point"] == 60
        assert room_meta["co2_starting_point"] == 800
        assert room_meta["live"]["co2_extract_air"] == 860.0
        assert room_meta["live"]["heat_recovery_efficiency"] == 88.2
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="missing")["found"]
            is False
        )

        voc_meta = build_climate_history_meta_response(
            hass, scope="room", unit="slave_5", language="en"
        )
        assert voc_meta["operation_mode"] == "co2_control"
        assert voc_meta["live"]["voc_supply_air"] == 420.0
        assert "voc_extract_air" not in voc_meta["live"]
        assert "voc_supply_air" in voc_meta["entities"]

        register_unit_entities(hass, entry, "slave_5", [("sensor", "voc_extract_air")])
        assert (
            build_climate_history_meta_response(hass, scope="room", unit="slave_5")["live"][
                "voc_extract_air"
            ]
            == 390.0
        )

        # Missing flow marks house totals incomplete (None); single-unit default resolves to room.
        coord.data["slave_3"] = RoomState()
        assert (
            build_climate_history_meta_response(hass, scope="house")["live"]["supply_air_flow"]
            is None
        )
        set_coordinator_rooms(coord, [bath], {"slave_3": bath_state})
        assert build_climate_history_meta_response(hass)["scope"] == "room"

    @staticmethod
    def _setup_multi_room_climate_entry(
        hass: HomeAssistant,
    ) -> tuple[MockConfigEntry, MeltemDataUpdateCoordinator]:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bedroom = RoomConfig(key="slave_3", name="Bedroom", profile="ii_f", slave=3)
        office = RoomConfig(key="slave_4", name="Office", profile="ii_fc_voc", slave=4)
        kids = RoomConfig(key="slave_5", name="Kids", profile="ii_f", slave=5)
        bath = RoomConfig(key="slave_6", name="Bath", profile="s_plain", slave=6)

        all_groups = ("flow", "flow_control", "status", "temperature", "air_quality", "intensive")
        states = {
            "slave_2": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=40,
                    extract_air_flow=40,
                    operation_mode="automatic",
                    outdoor_air_temperature=4.0,
                    extract_air_temperature=21.6,
                    supply_air_temperature=19.4,
                    exhaust_temperature=6.5,
                    humidity_extract_air=55,
                    humidity_supply_air=38,
                    absolute_humidity_extract_air=10.4,
                    absolute_humidity_supply_air=6.4,
                    co2_extract_air=840,
                    frost_protection_active=False,
                ),
                *all_groups,
            ),
            "slave_3": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=35,
                    extract_air_flow=25,
                    operation_mode="unbalanced",
                    outdoor_air_temperature=4.4,
                    extract_air_temperature=19.8,
                    supply_air_temperature=17.9,
                    humidity_extract_air=50,
                    humidity_supply_air=39,
                    absolute_humidity_extract_air=8.5,
                    absolute_humidity_supply_air=6.0,
                    frost_protection_active=True,
                ),
                *all_groups,
            ),
            "slave_4": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=50,
                    extract_air_flow=50,
                    operation_mode="co2_control",
                    intensive_active=True,
                    outdoor_air_temperature=4.0,
                    extract_air_temperature=22.4,
                    supply_air_temperature=20.1,
                    humidity_extract_air=48,
                    humidity_supply_air=37,
                    co2_extract_air=1280,
                    voc_supply_air=420,
                    voc_extract_air=390,
                ),
                *all_groups,
            ),
            "slave_5": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="humidity_control",
                    outdoor_air_temperature=4.0,
                    extract_air_temperature=20.5,
                    supply_air_temperature=18.6,
                    humidity_extract_air=52,
                    humidity_supply_air=40,
                ),
                *all_groups,
            ),
            "slave_6": with_fresh_read_groups(
                RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
                "flow",
                "flow_control",
            ),
        }
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bedroom, office, kids, bath],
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
                ("sensor", "supply_air_temperature"),
                ("sensor", "humidity_extract_air"),
                ("sensor", "humidity_supply_air"),
                ("sensor", "absolute_humidity_extract_air"),
                ("sensor", "absolute_humidity_supply_air"),
                ("binary_sensor", "dehumidification_possible"),
                ("sensor", "co2_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_3",
            [
                ("sensor", "humidity_extract_air"),
                ("sensor", "absolute_humidity_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(
            hass,
            entry,
            "slave_4",
            [
                ("sensor", "humidity_extract_air"),
                ("sensor", "co2_extract_air"),
                ("sensor", "voc_supply_air"),
                ("sensor", "voc_extract_air"),
                ("sensor", "heat_recovery_efficiency"),
            ],
        )
        register_unit_entities(hass, entry, "slave_5", [("sensor", "humidity_extract_air")])
        return entry, coord

    async def test_house_compare_units_skips_plain_rooms_and_disabled_entities(
        self, hass: HomeAssistant
    ) -> None:
        entry, _ = self._setup_multi_room_climate_entry(hass)

        # House compare_units includes only climate rooms (skips s_plain) and hides opt-in thermal power.
        house_meta = build_climate_history_meta_response(hass, scope="house", language="en")
        assert [u["key"] for u in house_meta["compare_units"]] == [
            "slave_2",
            "slave_3",
            "slave_4",
            "slave_5",
        ]
        compare_keys = {key for u in house_meta["compare_units"] for key in u["entities"]}
        assert {
            "extract_air_temperature",
            "supply_air_temperature",
            "outdoor_air_temperature",
            "humidity_extract_air",
            "co2_extract_air",
            "voc_supply_air",
            "heat_recovery_efficiency",
        } <= compare_keys
        assert "heat_recovery_power" not in house_meta["entities"]
        assert "heat_loss_power" not in house_meta["entities"]
        assert house_meta["compare_units"][0]["live"]["extract_air_temperature"] == 21.6
        assert house_meta["compare_units"][0]["live"]["supply_air_temperature"] == 19.4
        assert house_meta["compare_units"][0]["live"]["outdoor_air_temperature"] == 4.0
        assert house_meta["compare_units"][0]["live"]["co2_extract_air"] == 840.0
        assert house_meta["compare_units"][2]["live"]["voc_extract_air"] == 390.0

        # Disabling all compare entities on kids omits kids from compare_units.
        ent_reg = er.async_get(hass)
        for key in ("extract_air_temperature", "humidity_extract_air"):
            eid = ent_reg.async_get_entity_id(
                "sensor", DOMAIN, room_entity_unique_id(entry.entry_id, "slave_5", key)
            )
            assert eid is not None
            ent_reg.async_update_entity(eid, disabled_by=er.RegistryEntryDisabler.USER)
        assert [
            u["key"]
            for u in build_climate_history_meta_response(hass, scope="house")["compare_units"]
        ] == ["slave_2", "slave_3", "slave_4"]

    async def test_room_and_house_history_meta_surface_opt_in_thermal_power(
        self, hass: HomeAssistant
    ) -> None:
        entry, _ = self._setup_multi_room_climate_entry(hass)

        # Room scope exposes enabled absolute_humidity_* and keeps thermal power opt-in.
        room_meta = build_climate_history_meta_response(hass, scope="room", unit="slave_2")
        assert room_meta["compare_units"] == []
        assert "absolute_humidity_extract_air" in room_meta["entities"]
        assert "absolute_humidity_supply_air" in room_meta["entities"]
        assert "heat_recovery_power" not in room_meta["entities"]

        # Enabling room & gateway thermal power entities surfaces them in room & house meta.
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "heat_recovery_power"), ("sensor", "heat_loss_power")],
        )
        gw_thermal = register_gateway_entities(
            hass,
            entry,
            [("sensor", "gateway_heat_recovery_power"), ("sensor", "gateway_heat_loss_power")],
        )
        hass.states.async_set(gw_thermal["gateway_heat_recovery_power"].entity_id, "480.0")
        hass.states.async_set(gw_thermal["gateway_heat_loss_power"].entity_id, "62.0")

        room_thermal = build_climate_history_meta_response(hass, scope="room", unit="slave_2")
        assert room_thermal["live"]["heat_recovery_power"] == 209.4
        assert room_thermal["live"]["heat_loss_power"] == 29.9
        house_thermal = build_climate_history_meta_response(hass, scope="house")
        assert house_thermal["live"]["heat_recovery_power"] == 480.0
        assert house_thermal["live"]["heat_loss_power"] == 62.0

    async def test_climate_matrix_live_metrics_pending_overlay_and_offline_isolation(
        self, hass: HomeAssistant
    ) -> None:
        entry, coord = self._setup_multi_room_climate_entry(hass)
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "heat_recovery_power"), ("sensor", "heat_loss_power")],
        )

        # Climate matrix surfaces averages, opt-in HRV power, VOC, watch keys, and handles offline/stale/pending.
        living_outdoor = resolve_unit_entity_ids(hass, entry.entry_id, "slave_2")[
            "outdoor_air_temperature"
        ]
        matrix = build_climate_matrix_response(hass, language="de")
        assert matrix["found"] is True
        assert matrix["outdoor_air_temperature"] == 4.1
        assert matrix["outdoor_temperature_entity_id"] == living_outdoor
        assert [u["key"] for u in matrix["units"]] == [
            "slave_2",
            "slave_3",
            "slave_4",
            "slave_5",
            "slave_6",
        ]
        m_living, _, m_office, _, m_bath = matrix["units"]
        assert m_living["extract_air_temperature"] == 21.6
        assert m_living["humidity_extract_air"] == 55
        assert m_living["dehumidification_possible"] is True
        assert m_living["co2_extract_air"] == 840
        assert m_living["heat_recovery_efficiency"] == 87.5
        assert m_living["heat_recovery_power_w"] == 209.4
        assert {
            "operation_mode",
            "intensive",
            "frost_protection_active",
            "supply_level",
            "extract_level",
            "supply_air_temperature",
            "humidity_supply_air",
            "outdoor_air_temperature",
        } <= set(m_living["entities"])
        assert m_office["intensive_active"] is True
        assert m_office["voc_supply_air"] == 420
        assert m_office["voc_extract_air"] == 390
        assert m_office["heat_recovery_power_w"] is None
        assert m_bath["extract_air_temperature"] is None
        assert m_bath["dehumidification_possible"] is None

        # Offline unit exposes all live metrics as None; pending unbalanced overlay derives mode
        # while stale temperature/air_quality stay None.
        coord.room_runtime("slave_4").read_failures = 3
        coord.data["slave_2"] = with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                extract_air_temperature=21.6,
                humidity_extract_air=55,
                co2_extract_air=840,
            ),
            "flow",
        )
        with _optimistic_levels(coord, {"slave_2": (60, 0)}):
            matrix_edge = build_climate_matrix_response(hass)
            edge_living = _by_key(matrix_edge["units"], "slave_2")
            edge_office = _by_key(matrix_edge["units"], "slave_4")
            assert edge_living["supply_air_flow"] == 60
            assert edge_living["extract_air_flow"] == 0
            assert edge_living["operation_mode"] == "unbalanced"
            assert edge_living["extract_air_temperature"] is None
            assert edge_living["humidity_extract_air"] is None
            assert edge_living["co2_extract_air"] is None
            assert edge_office["available"] is False
            assert edge_office["supply_air_flow"] is None
            assert edge_office["extract_air_temperature"] is None
            assert edge_office["heat_recovery_efficiency"] is None

    async def test_climate_history_meta_whitespace_partial_flow_plain_filter_and_all_offline(
        self, hass: HomeAssistant
    ) -> None:
        entry, coord = self._setup_multi_room_climate_entry(hass)
        # Register stale unsupported thermal power entity on s_plain room and gateway thermal entities.
        register_unit_entities(hass, entry, "slave_6", [("sensor", "heat_recovery_power")])
        gw_thermal = register_gateway_entities(
            hass,
            entry,
            [("sensor", "gateway_heat_recovery_power"), ("sensor", "gateway_heat_loss_power")],
        )
        hass.states.async_set(gw_thermal["gateway_heat_recovery_power"].entity_id, "480.0")
        hass.states.async_set(gw_thermal["gateway_heat_loss_power"].entity_id, "62.0")

        # Whitespace inputs normalize cleanly and unit_display_name is computed once per room.
        with patch.object(coord, "unit_display_name", wraps=coord.unit_display_name) as display_spy:
            ws_house = build_climate_history_meta_response(
                hass, scope="  ", unit="   ", entity_id="   "
            )
            assert ws_house["found"] is True
            assert ws_house["scope"] == "house"
            assert display_spy.call_count == len(coord.rooms)

            display_spy.reset_mock()
            ws_room = build_climate_history_meta_response(hass, scope="room", unit="slave_6")
            assert ws_room["found"] is True
            assert ws_room["scope"] == "room"
            assert display_spy.call_count == len(coord.rooms)

        # Unsupported stale ER entities never leak into plain room chart entities or live thermal power.
        assert "extract_air_temperature" not in ws_room["entities"]
        assert "operation_mode" in ws_room["entities"]
        assert "heat_recovery_power" not in ws_room["entities"]
        assert "heat_recovery_power" not in ws_room["live"]

        # Partial airflow on one room keeps house supply total while marking extract/balance None.
        coord.data["slave_6"] = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=None, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        partial = build_climate_history_meta_response(hass, scope="  house  ")
        assert partial["live"]["supply_air_flow"] == 185.0
        assert partial["live"]["extract_air_flow"] is None
        assert partial["live"]["airflow_balance"] is None

        # When every room is offline, stale HA gateway thermal states must not surface as live.
        for room in coord.rooms:
            coord.room_runtime(room.key).read_failures = 3
        all_offline = build_climate_history_meta_response(hass, scope="house")
        assert all_offline["available"] is False
        assert all_offline["live"]["supply_air_flow"] is None
        assert all_offline["live"]["heat_recovery_power"] is None
        assert all_offline["live"]["heat_loss_power"] is None

    async def test_climate_matrix_non_finite_outdoor_neg_zero_and_plain_entity_filter(
        self, hass: HomeAssistant
    ) -> None:
        entry, coord = self._setup_multi_room_climate_entry(hass)
        bedroom_outdoor = register_unit_entities(
            hass, entry, "slave_3", [("sensor", "outdoor_air_temperature")]
        )["outdoor_air_temperature"].entity_id
        plain_hrv_power = register_unit_entities(
            hass, entry, "slave_6", [("sensor", "heat_recovery_power")]
        )["heat_recovery_power"].entity_id
        hass.states.async_set(plain_hrv_power, "120.0", {"unit_of_measurement": "W"})

        # Non-finite outdoor temperature on slave_2 must not poison average or steal outdoor entity ID.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=float("nan"))
        coord.data["slave_3"] = replace(coord.data["slave_3"], outdoor_air_temperature=5.4)
        coord.data["slave_4"] = replace(coord.data["slave_4"], outdoor_air_temperature=float("inf"))
        coord.data["slave_5"] = replace(coord.data["slave_5"], outdoor_air_temperature=None)

        matrix = build_climate_matrix_response(hass)
        assert matrix["outdoor_air_temperature"] == 5.4
        assert matrix["outdoor_temperature_entity_id"] == bedroom_outdoor
        m_bath = _by_key(matrix["units"], "slave_6")
        assert "extract_air_temperature" not in m_bath["entities"]
        assert "operation_mode" in m_bath["entities"]
        assert "heat_recovery_power" not in m_bath["entities"]
        assert m_bath["heat_recovery_power_w"] is None

        # Tiny negative outdoor temps canonicalize -0.0 to +0.0.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=-0.04)
        coord.data["slave_3"] = replace(coord.data["slave_3"], outdoor_air_temperature=-0.02)
        neg_zero_matrix = build_climate_matrix_response(hass)
        _assert_positive_zero(neg_zero_matrix["outdoor_air_temperature"])

        # All non-finite outdoor temps clear both outdoor value and entity ID.
        coord.data["slave_2"] = replace(coord.data["slave_2"], outdoor_air_temperature=float("nan"))
        coord.data["slave_3"] = replace(
            coord.data["slave_3"], outdoor_air_temperature=float("-inf")
        )
        no_outdoor = build_climate_matrix_response(hass)
        assert no_outdoor["outdoor_air_temperature"] is None
        assert no_outdoor["outdoor_temperature_entity_id"] is None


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
        # non-admin hides blank-fallback last_job_error.
        coord.optional_gateway_reads["uptime"].store_value(0)
        coord.room_runtime("slave_3").read_failures = 3
        health_zero = build_system_health_response(hass, language="en", is_admin=False)
        assert health_zero["gateway"] is not None
        _assert_positive_zero(health_zero["gateway"]["uptime_days"])
        assert health_zero["gateway"]["configured_unit_count"] == 2
        assert health_zero["gateway"]["available_unit_count"] == 1
        assert health_zero["gateway"]["last_job_error"] is None
        assert _by_key(health_zero["units"], "slave_3")["available"] is False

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

        assert [u["name"] for u in build_house_overview_response(hass)["units"]] == [
            "Wohnzimmer",
            "Badezimmer",
            "Arbeitszimmer",
        ]
        assert build_room_overview_response(hass, unit="slave_2")["name"] == "Wohnzimmer"
        assert build_room_overview_response(hass, unit="Badezimmer")["unit_key"] == "slave_3"
        assert [
            u["name"]
            for u in build_climate_history_meta_response(hass, scope="house")["available_units"]
        ] == ["Wohnzimmer", "Badezimmer", "Arbeitszimmer"]
        assert sorted(f["name"] for f in build_filter_maintenance_response(hass)["filters"]) == [
            "Arbeitszimmer",
            "Badezimmer",
            "Wohnzimmer",
        ]
        assert [u["name"] for u in build_system_health_response(hass)["units"]] == [
            "Wohnzimmer",
            "Badezimmer",
            "Arbeitszimmer",
        ]
        dash = build_dashboard_config(hass, language="de")
        subview_titles = [v["title"] for v in dash["views"] if v["path"].startswith("room-")]
        assert subview_titles == ["Wohnzimmer", "Badezimmer", "Arbeitszimmer"]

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
        store.observe_days("slave_3", 20, now=ts)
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
        assert s_guide["recommended_kit_articles"] == "200095"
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


class TestVentilationConceptAndMoldRiskWidgets:
    async def test_ventilation_concept_populated_unconfigured_and_under_ventilation_alert(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=15, extract_air_flow=15, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=10, extract_air_flow=10, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )

        # Unconfigured concept returns None cleanly and emits no DIN alert.
        monkeypatch.setattr(
            coord, "ventilation_concept_config", VentilationConceptConfig, raising=False
        )
        monkeypatch.setattr(coord, "ventilation_concept_evaluation", lambda: None, raising=False)
        unconfigured = build_house_overview_response(hass, language="en")
        assert unconfigured["ventilation_concept"] is None
        assert not any(a["code"] == "din_under_ventilation" for a in unconfigured["alerts"])

        # Configured DIN concept with sustained under-ventilation populates payload and warning alert.
        cfg = VentilationConceptConfig(living_area_m2=100.46)
        evaluation = evaluate_ventilation_concept(
            cfg,
            total_supply_air_flow=25,
            total_extract_air_flow=25,
            totals_complete=True,
            below_moisture_protection_hours=6.36,
            total_room_volume_m3=100.0,
        )
        assert evaluation is not None
        monkeypatch.setattr(coord, "ventilation_concept_config", lambda: cfg, raising=False)
        monkeypatch.setattr(
            coord, "ventilation_concept_evaluation", lambda: evaluation, raising=False
        )
        house_en = build_house_overview_response(hass, language="en")
        vc = house_en["ventilation_concept"]
        assert vc is not None
        assert vc["source"] == "din_formula"
        assert vc["living_area_m2"] == 100.5
        assert vc["area_outside_standard_range"] is False
        assert vc["current_airflow_m3h"] == 25
        assert vc["level_reached"] == "below_moisture_protection"
        assert vc["below_moisture_protection_hours"] == 6.4
        assert vc["under_ventilation_hint"] is True
        assert vc["total_room_volume_m3"] == 100.0
        assert vc["house_air_change_rate"] == 0.25

        din_alerts = [a for a in house_en["alerts"] if a["code"] == "din_under_ventilation"]
        assert len(din_alerts) == 1
        assert din_alerts[0]["severity"] == "warning"
        assert din_alerts[0]["unit_key"] is None
        assert din_alerts[0]["navigation_path"] is None
        assert "DIN 1946-6" in din_alerts[0]["title"]

        house_de = build_house_overview_response(hass, language="de")
        din_alerts_de = [a for a in house_de["alerts"] if a["code"] == "din_under_ventilation"]
        assert len(din_alerts_de) == 1
        assert "DIN-1946-6" in din_alerts_de[0]["title"]

        # Above moisture protection clears the alert and reports reached level.
        ok_eval = evaluate_ventilation_concept(
            cfg,
            total_supply_air_flow=110,
            total_extract_air_flow=110,
            totals_complete=True,
            below_moisture_protection_hours=None,
        )
        monkeypatch.setattr(coord, "ventilation_concept_evaluation", lambda: ok_eval, raising=False)
        house_ok = build_house_overview_response(hass, language="en")
        assert house_ok["ventilation_concept"] is not None
        assert house_ok["ventilation_concept"]["level_reached"] == "nominal"
        assert house_ok["ventilation_concept"]["under_ventilation_hint"] is False
        assert not any(a["code"] == "din_under_ventilation" for a in house_ok["alerts"])

    async def test_room_dew_point_mold_risk_bases_stopped_fan_and_ach(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        living_state = with_fresh_read_groups(
            RoomState(
                supply_air_flow=45,
                extract_air_flow=45,
                extract_air_temperature=21.0,
                humidity_extract_air=78,
                humidity_supply_air=45,
                absolute_humidity_extract_air=14.3,
                absolute_humidity_supply_air=7.5,
                operation_mode="manual",
            ),
            "flow",
            "flow_control",
            "temperature",
            "air_quality",
        )
        bath_state = with_fresh_read_groups(
            RoomState(supply_air_flow=30, extract_air_flow=30, operation_mode="manual"),
            "flow",
            "flow_control",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": living_state, "slave_3": bath_state},
            transport_diag={"seconds_since_any_answer": 2.0},
        )
        hum_ents = register_unit_entities(
            hass, entry, "slave_2", [("sensor", "humidity_extract_air")]
        )

        volumes: dict[str, float] = {"slave_2": 40.0, "slave_3": 15.0}
        surface_temps: dict[str, float] = {}
        monkeypatch.setattr(coord, "room_volume_m3", volumes.get, raising=False)
        monkeypatch.setattr(coord, "room_surface_temperature", surface_temps.get, raising=False)

        # 1. Extract-air high mold risk with moving extract fan emits calm warning alert
        #    and falls back to humidity_extract_air when mold_risk entity is not enabled.
        room_high = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_high["dew_point_extract_air"] == 17.0
        assert room_high["mold_risk"] == "high"
        assert room_high["mold_risk_basis"] == "extract_air"
        assert room_high["mold_risk_surface_rh"] is None
        assert room_high["mold_risk_dew_point_margin_k"] is None
        assert room_high["mold_risk_extract_air_moving"] is True
        assert room_high["room_volume_m3"] == 40.0
        assert room_high["air_change_rate"] == 1.12

        mold_alerts = [a for a in room_high["alerts"] if a["code"] == "unit_mold_risk"]
        assert len(mold_alerts) == 1
        assert mold_alerts[0]["severity"] == "warning"
        assert mold_alerts[0]["entity_id"] == hum_ents["humidity_extract_air"].entity_id

        # When the dedicated mold_risk entity is enabled, the alert targets it directly.
        mold_ents = register_unit_entities(
            hass,
            entry,
            "slave_2",
            [("sensor", "mold_risk"), ("sensor", "air_change_rate")],
        )
        room_high_with_entity = build_room_overview_response(hass, unit="slave_2", language="en")
        mold_alerts_direct = [
            a for a in room_high_with_entity["alerts"] if a["code"] == "unit_mold_risk"
        ]
        assert len(mold_alerts_direct) == 1
        assert mold_alerts_direct[0]["entity_id"] == mold_ents["mold_risk"].entity_id

        # House overview and climate matrix expose ACH, entity ID, dew point, and mold risk consistently.
        house = build_house_overview_response(hass, language="en")
        assert _by_key(house["units"], "slave_2")["air_change_rate"] == 1.12
        assert (
            _by_key(house["units"], "slave_2")["air_change_rate_entity_id"]
            == mold_ents["air_change_rate"].entity_id
        )
        assert _by_key(house["units"], "slave_3")["air_change_rate"] == 2.0
        assert _by_key(house["units"], "slave_3")["air_change_rate_entity_id"] is None

        matrix = build_climate_matrix_response(hass, language="en")
        matrix_living = _by_key(matrix["units"], "slave_2")
        matrix_bath = _by_key(matrix["units"], "slave_3")
        assert matrix_living["dew_point_extract_air"] == 17.0
        assert matrix_living["mold_risk"] == "high"
        assert matrix_bath["dew_point_extract_air"] is None
        assert matrix_bath["mold_risk"] is None

        # 2. Extract fan stopped suppresses unit_mold_risk alert even at high mold risk.
        coord.data["slave_2"] = replace(living_state, supply_air_flow=0, extract_air_flow=0)
        room_stopped = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_stopped["mold_risk"] == "high"
        assert room_stopped["mold_risk_extract_air_moving"] is False
        assert room_stopped["air_change_rate"] == 0.0
        assert not any(a["code"] == "unit_mold_risk" for a in room_stopped["alerts"])

        # 3. Moderate RH (55%) alone is low risk (no alert), but cold wall surface triggers
        #    surface_temperature basis with surface RH, dew point margin, and high-risk info alert.
        coord.data["slave_2"] = replace(living_state, humidity_extract_air=55)
        room_low = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_low["mold_risk"] == "low"
        assert room_low["mold_risk_basis"] == "extract_air"
        assert not any(a["code"] == "unit_mold_risk" for a in room_low["alerts"])

        surface_temps["slave_2"] = 13.0
        room_surface = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_surface["mold_risk"] == "high"
        assert room_surface["mold_risk_basis"] == "surface_temperature"
        assert room_surface["mold_risk_surface_rh"] is not None
        assert room_surface["mold_risk_surface_rh"] > 80.0
        assert room_surface["mold_risk_dew_point_margin_k"] is not None
        assert room_surface["mold_risk_dew_point_margin_k"] <= 2.0
        assert any(
            a["code"] == "unit_mold_risk" and a["severity"] == "warning"
            for a in room_surface["alerts"]
        )

        # Elevated risk (68% RH, no cold surface) does NOT emit an alert.
        surface_temps.clear()
        coord.data["slave_2"] = replace(living_state, humidity_extract_air=68)
        room_elevated = build_room_overview_response(hass, unit="slave_2", language="en")
        assert room_elevated["mold_risk"] == "elevated"
        assert not any(a["code"] == "unit_mold_risk" for a in room_elevated["alerts"])

        # Plain unit never reports dew point or mold risk.
        room_plain = build_room_overview_response(hass, unit="slave_3", language="en")
        assert room_plain["dew_point_extract_air"] is None
        assert room_plain["mold_risk"] is None
        assert room_plain["room_volume_m3"] == 15.0
        assert room_plain["air_change_rate"] == 2.0

    def test_defensive_coordinator_helpers_handle_missing_and_invalid_values(self) -> None:
        class _MinimalCoordinator:
            pass

        class _BadCoordinator:
            def room_volume_m3(self, _room_key: str) -> object:
                return float("nan")

            def room_surface_temperature(self, _room_key: str) -> object:
                return float("inf")

            def ventilation_concept_config(self) -> object:
                return "not-a-config"

            def ventilation_concept_evaluation(self) -> object:
                return 123

        class _ZeroVolumeCoordinator:
            def room_volume_m3(self, _room_key: str) -> object:
                return 0.0

        minimal = _MinimalCoordinator()
        bad = _BadCoordinator()
        zero = _ZeroVolumeCoordinator()

        assert coordinator_room_volume(minimal, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_room_surface_temp(minimal, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_config(minimal) is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_evaluation(minimal) is None  # type: ignore[arg-type]

        assert coordinator_room_volume(bad, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_room_surface_temp(bad, "slave_2") is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_config(bad) is None  # type: ignore[arg-type]
        assert coordinator_ventilation_concept_evaluation(bad) is None  # type: ignore[arg-type]

        assert coordinator_room_volume(zero, "slave_2") is None  # type: ignore[arg-type]


class TestDeviceConfigAndScheduleWidgets:
    async def test_format_write_value_handles_float_units_and_fallback_objects(self) -> None:
        from custom_components.meltem_ventilation.frontend._widget_common import _format_write_value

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
        hub = build_device_config_hub_response(hass, language="en", is_admin=True)
        assert hub["units"][0]["time_program_active"] is True
        assert hub["units"][0]["entity_id"] == "fan.living"
        assert hub["units"][1]["entity_id"] == "fan.bath"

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
            build_dashboard_config,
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
        assert user_health["gateway"]["last_job_error_kind"] == "unit_timeout"
        bath_user = next(u for u in user_health["units"] if u["key"] == "slave_3")
        assert bath_user["last_room_error"] is None
        assert bath_user["last_room_error_kind"] == "unit_timeout"

        # When gateway disconnects, unit timeout reclassifies as gateway_timeout.
        transport_diag["seconds_since_any_answer"] = 120.0
        offline_health = build_system_health_response(hass, language="en", is_admin=False)
        assert offline_health["gateway"] is not None
        assert offline_health["gateway"]["last_job_error_kind"] == "gateway_timeout"
        bath_offline = next(u for u in offline_health["units"] if u["key"] == "slave_3")
        assert bath_offline["last_room_error_kind"] == "gateway_timeout"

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
