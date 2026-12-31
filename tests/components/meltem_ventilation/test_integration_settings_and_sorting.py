"""Tests for unified room sorting, shared integration settings validation, and WS API."""

from __future__ import annotations

from unittest.mock import patch

import pytest
import voluptuous as vol
from homeassistant.core import HomeAssistant
from homeassistant.exceptions import ServiceValidationError, Unauthorized
from homeassistant.helpers import area_registry as ar
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import floor_registry as fr

from custom_components.meltem_ventilation.const import (
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_ROOM_ORDER,
    CONF_ROOM_SORT_MODE,
    CONF_SHOW_SIDEBAR_DASHBOARD,
    DEFAULT_MAX_REQUESTS_PER_SECOND,
    DEFAULT_ROOM_SORT_MODE,
    DEFAULT_SHOW_SIDEBAR_DASHBOARD,
)
from custom_components.meltem_ventilation.filter_maintenance import (
    CONF_FILTER_CHECK_DAYS,
    CONF_FILTER_CHECK_MODE,
    CONF_FILTER_HEATING_SEASON_HINT,
)
from custom_components.meltem_ventilation.frontend import build_integration_settings_response
from custom_components.meltem_ventilation.frontend.const import (
    WS_TYPE_INTEGRATION_SETTINGS,
    WS_TYPE_SET_INTEGRATION_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.ws_api import register_ws_commands
from custom_components.meltem_ventilation.identifiers import room_identifier
from custom_components.meltem_ventilation.integration_settings import (
    apply_integration_settings_patch,
    validate_sensor_entity_id,
)
from custom_components.meltem_ventilation.models import RoomConfig
from custom_components.meltem_ventilation.units import (
    device_floor_info,
    parse_room_order,
    parse_room_sort_mode,
    sort_rooms,
)
from custom_components.meltem_ventilation.ventilation_concept import (
    CONF_DIN_INSULATION_LEVEL,
    CONF_LIVING_AREA_M2,
    CONF_OUTDOOR_TEMPERATURE_ENTITY,
    CONF_PLANNER_INTENSIVE,
    CONF_PLANNER_MOISTURE_PROTECTION,
    CONF_PLANNER_NOMINAL,
    CONF_PLANNER_REDUCED,
    CONF_ROOM_VOLUMES,
    CONF_SURFACE_TEMPERATURE_ENTITIES,
)

from ._frontend_helpers import FakeWsConnection, attach_loaded_entry, ws_call


def _sample_rooms() -> list[RoomConfig]:
    return [
        RoomConfig(key="slave_2", name="Living Room", profile="ii_fc", slave=2),
        RoomConfig(key="slave_3", name="Attic", profile="ii_f", slave=3),
        RoomConfig(key="slave_4", name="Bath", profile="s_plain", slave=4),
        RoomConfig(key="slave_5", name="Basement", profile="ii_plain", slave=5),
    ]


class TestRoomSorting:
    """Tests for parse_room_sort_mode, parse_room_order, device_floor_info, and sort_rooms."""

    def test_parse_helpers(self) -> None:
        assert parse_room_sort_mode("floor_and_name") == "floor_and_name"
        assert parse_room_sort_mode("name") == "name"
        assert parse_room_sort_mode("slave") == "slave"
        assert parse_room_sort_mode("custom") == "custom"
        assert parse_room_sort_mode("unknown") == DEFAULT_ROOM_SORT_MODE
        assert parse_room_sort_mode(123) == DEFAULT_ROOM_SORT_MODE

        assert parse_room_order(None) == ()
        assert parse_room_order("slave_2") == ()
        assert parse_room_order(b"slave_2") == ()
        assert parse_room_order(["slave_3", " ", "", 42, "slave_2", "slave_3"]) == (
            "slave_3",
            "slave_2",
        )

    async def test_device_floor_info_and_all_sort_modes(self, hass: HomeAssistant) -> None:
        rooms = _sample_rooms()
        entry, _coord = attach_loaded_entry(hass, rooms=rooms, states={})

        assert sort_rooms(hass, entry.entry_id, []) == []
        assert device_floor_info(hass, None) == (None, None)

        floor_reg = fr.async_get(hass)
        area_reg = ar.async_get(hass)
        dev_reg = dr.async_get(hass)

        basement_floor = floor_reg.async_create("Cellar", level=-1)
        ground_floor = floor_reg.async_create("Ground", level=0)
        unleveled_floor = floor_reg.async_create("Loft", level=None)

        area_cellar = area_reg.async_create("Cellar Area", floor_id=basement_floor.floor_id)
        area_ground = area_reg.async_create("Ground Area", floor_id=ground_floor.floor_id)
        area_loft = area_reg.async_create("Loft Area", floor_id=unleveled_floor.floor_id)
        area_no_floor = area_reg.async_create("No Floor Area")

        def _assign(room_key: str, area_id: str | None) -> dr.DeviceEntry:
            device = dev_reg.async_get_device_by_identifier(
                room_identifier(room_key), entry.entry_id
            )
            assert device is not None
            updated = dev_reg.async_update_device(device.id, area_id=area_id)
            assert updated is not None
            return updated

        dev_basement = _assign("slave_5", area_cellar.id)
        dev_living = _assign("slave_2", area_ground.id)
        dev_attic = _assign("slave_3", area_loft.id)
        dev_bath = _assign("slave_4", area_no_floor.id)

        assert device_floor_info(hass, dev_basement) == (-1, "Cellar")
        assert device_floor_info(hass, dev_living) == (0, "Ground")
        assert device_floor_info(hass, dev_attic) == (None, "Loft")
        assert device_floor_info(hass, dev_bath) == (None, None)

        # Missing floor registry entry falls back cleanly to (None, None).
        with patch.object(floor_reg, "async_get_floor", return_value=None):
            assert device_floor_info(hass, dev_living) == (None, None)

        # floor_and_name: leveled ascending (-1, 0) -> unleveled floor -> no floor
        assert [
            r.key for r in sort_rooms(hass, entry.entry_id, rooms, sort_mode="floor_and_name")
        ] == ["slave_5", "slave_2", "slave_3", "slave_4"]

        # name: ignores floors, sorts alphabetically by display name
        # Display names incorporate area names:
        # "Cellar Area · Basement", "Ground Area · Living Room",
        # "Loft Area · Attic", "No Floor Area · Bath"
        assert [r.key for r in sort_rooms(hass, entry.entry_id, rooms, sort_mode="name")] == [
            "slave_5",
            "slave_2",
            "slave_3",
            "slave_4",
        ]

        # slave: Modbus slave ID ascending
        reversed_rooms = list(reversed(rooms))
        assert [
            r.key for r in sort_rooms(hass, entry.entry_id, reversed_rooms, sort_mode="slave")
        ] == ["slave_2", "slave_3", "slave_4", "slave_5"]

        # custom: explicit keys first, stale keys ignored, unlisted rooms fall back to floor_and_name
        assert [
            r.key
            for r in sort_rooms(
                hass,
                entry.entry_id,
                rooms,
                sort_mode="custom",
                custom_order=["ghost_99", "slave_4", "slave_3"],
            )
        ] == ["slave_4", "slave_3", "slave_5", "slave_2"]


class TestIntegrationSettingsValidation:
    """Unit tests for validate_sensor_entity_id and apply_integration_settings_patch."""

    def test_validate_sensor_entity_id(self) -> None:
        assert validate_sensor_entity_id(None, field="x") is None
        assert validate_sensor_entity_id("   ", field="x") is None
        assert validate_sensor_entity_id(" sensor.outdoor_temp ", field="x") == (
            "sensor.outdoor_temp"
        )

        for invalid in (
            123,
            "sensor.bad space",
            "sensor.bad\nchar",
            "climate.living_room",
            "sensor.",
            "sensor.a.b",
            "no_dot",
        ):
            with pytest.raises(ServiceValidationError):
                validate_sensor_entity_id(invalid, field="x")

    def test_apply_full_patch_clear_fields_and_no_op(self) -> None:
        rooms = _sample_rooms()

        res = apply_integration_settings_patch(
            {},
            {
                CONF_SHOW_SIDEBAR_DASHBOARD: False,
                CONF_ROOM_SORT_MODE: "custom",
                CONF_ROOM_ORDER: ["slave_4", "slave_2", "stale_key", "slave_4"],
                CONF_LIVING_AREA_M2: 140.0,
                CONF_DIN_INSULATION_LEVEL: "high",
                CONF_PLANNER_MOISTURE_PROTECTION: 40.0,
                CONF_PLANNER_REDUCED: 90.0,
                CONF_PLANNER_NOMINAL: 130.0,
                CONF_PLANNER_INTENSIVE: 170.0,
                CONF_OUTDOOR_TEMPERATURE_ENTITY: "sensor.outdoor_temp",
                CONF_ROOM_VOLUMES: {"slave_2": 65.0, "slave_4": 18.0},
                CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_2": "sensor.wall_living"},
                CONF_FILTER_CHECK_MODE: "custom",
                CONF_FILTER_CHECK_DAYS: 120,
                CONF_FILTER_HEATING_SEASON_HINT: False,
                CONF_MAX_REQUESTS_PER_SECOND: 2.5,
            },
            rooms=rooms,
        )
        assert res.changed is True
        assert res.dashboard_reload_recommended is True
        assert res.new_request_rate == 2.5
        assert res.options[CONF_ROOM_ORDER] == ["slave_4", "slave_2"]
        assert res.options[CONF_ROOM_VOLUMES] == {"slave_2": 65.0, "slave_4": 18.0}
        assert res.options[CONF_SURFACE_TEMPERATURE_ENTITIES] == {"slave_2": "sensor.wall_living"}

        # Re-applying identical values yields changed=False, no dashboard reload, no rate update.
        noop = apply_integration_settings_patch(
            res.options,
            {
                CONF_SHOW_SIDEBAR_DASHBOARD: False,
                CONF_MAX_REQUESTS_PER_SECOND: 2.5,
            },
            rooms=rooms,
        )
        assert noop.changed is False
        assert noop.dashboard_reload_recommended is False
        assert noop.new_request_rate is None

        # Clearing optional fields pops them from options cleanly.
        cleared = apply_integration_settings_patch(
            res.options,
            {
                CONF_ROOM_ORDER: None,
                CONF_LIVING_AREA_M2: None,
                CONF_PLANNER_MOISTURE_PROTECTION: None,
                CONF_PLANNER_REDUCED: None,
                CONF_PLANNER_NOMINAL: None,
                CONF_PLANNER_INTENSIVE: None,
                CONF_OUTDOOR_TEMPERATURE_ENTITY: "",
                CONF_ROOM_VOLUMES: {"slave_2": None, "slave_4": None},
                CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_2": None},
            },
            rooms=rooms,
        )
        assert cleared.changed is True
        assert cleared.dashboard_reload_recommended is True
        for key in (
            CONF_ROOM_ORDER,
            CONF_LIVING_AREA_M2,
            CONF_PLANNER_MOISTURE_PROTECTION,
            CONF_PLANNER_REDUCED,
            CONF_PLANNER_NOMINAL,
            CONF_PLANNER_INTENSIVE,
            CONF_OUTDOOR_TEMPERATURE_ENTITY,
            CONF_ROOM_VOLUMES,
            CONF_SURFACE_TEMPERATURE_ENTITIES,
        ):
            assert key not in cleared.options

        # Empty/stale-only room_order list also clears room_order.
        empty_order = apply_integration_settings_patch(
            {CONF_ROOM_ORDER: ["slave_2"]},
            {CONF_ROOM_ORDER: ["nonexistent"]},
            rooms=rooms,
        )
        assert CONF_ROOM_ORDER not in empty_order.options

        # Empty rooms list preserves valid keys without rejecting room keys.
        zero_rooms = apply_integration_settings_patch(
            {},
            {
                CONF_ROOM_ORDER: ["any_key"],
                CONF_ROOM_VOLUMES: {"any_key": 30.0},
                CONF_SURFACE_TEMPERATURE_ENTITIES: {"any_key": "sensor.wall_any"},
            },
            rooms=[],
        )
        assert zero_rooms.options[CONF_ROOM_ORDER] == ["any_key"]
        assert zero_rooms.options[CONF_ROOM_VOLUMES] == {"any_key": 30.0}
        assert zero_rooms.options[CONF_SURFACE_TEMPERATURE_ENTITIES] == {
            "any_key": "sensor.wall_any"
        }

    @pytest.mark.parametrize(
        "bad_patch",
        [
            {CONF_SHOW_SIDEBAR_DASHBOARD: "yes"},
            {CONF_ROOM_SORT_MODE: "invalid"},
            {CONF_ROOM_ORDER: "slave_2"},
            {CONF_ROOM_ORDER: [123]},
            {CONF_LIVING_AREA_M2: "100"},
            {CONF_LIVING_AREA_M2: 1.0},
            {CONF_DIN_INSULATION_LEVEL: "ultra"},
            {CONF_PLANNER_NOMINAL: 9999.0},
            {
                CONF_PLANNER_MOISTURE_PROTECTION: 120.0,
                CONF_PLANNER_REDUCED: 80.0,
            },
            {CONF_OUTDOOR_TEMPERATURE_ENTITY: "weather.home"},
            {CONF_ROOM_VOLUMES: ["bad"]},
            {CONF_ROOM_VOLUMES: {"unknown_room": 40.0}},
            {CONF_ROOM_VOLUMES: {"slave_2": 0.5}},
            {CONF_SURFACE_TEMPERATURE_ENTITIES: ["bad"]},
            {CONF_SURFACE_TEMPERATURE_ENTITIES: {"unknown_room": "sensor.wall"}},
            {CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_4": "sensor.wall_bath"}},
            {CONF_FILTER_CHECK_MODE: "weekly"},
            {CONF_FILTER_CHECK_DAYS: True},
            {CONF_FILTER_CHECK_DAYS: 5},
            {CONF_FILTER_HEATING_SEASON_HINT: "no"},
            {CONF_MAX_REQUESTS_PER_SECOND: None},
            {CONF_MAX_REQUESTS_PER_SECOND: 99.0},
        ],
    )
    def test_rejects_invalid_patches(self, bad_patch: dict[str, object]) -> None:
        with pytest.raises(ServiceValidationError):
            apply_integration_settings_patch({}, bad_patch, rooms=_sample_rooms())


class TestIntegrationSettingsWidgetAndWs:
    """Tests for build_integration_settings_response and WS set_integration_settings."""

    async def test_widget_response_unloaded_and_option_fallbacks(self, hass: HomeAssistant) -> None:
        unloaded_user = build_integration_settings_response(hass, is_admin=False)
        assert unloaded_user["found"] is False
        assert unloaded_user["can_manage"] is False
        assert unloaded_user["integration_url"] is None

        unloaded_admin = build_integration_settings_response(hass, is_admin=True)
        assert unloaded_admin["found"] is False
        assert unloaded_admin["integration_url"] is not None

        rooms = _sample_rooms()
        entry, _coord = attach_loaded_entry(
            hass,
            rooms=rooms,
            states={},
            options={
                CONF_MAX_REQUESTS_PER_SECOND: 999.0,  # out of bounds -> default fallback
                CONF_SHOW_SIDEBAR_DASHBOARD: "invalid",  # non-bool -> default fallback
                CONF_LIVING_AREA_M2: 120.0,
                CONF_ROOM_ORDER: ["slave_4", "stale_room"],
            },
        )
        payload = build_integration_settings_response(hass, entry_id=entry.entry_id, is_admin=True)
        assert payload["found"] is True
        assert payload["can_manage"] is True
        assert payload["max_requests_per_second"] == DEFAULT_MAX_REQUESTS_PER_SECOND
        assert payload["show_sidebar_dashboard"] is DEFAULT_SHOW_SIDEBAR_DASHBOARD
        assert payload["resolved_nominal_m3h"] is not None
        assert payload["room_order"] == ["slave_4"]

        non_admin = build_integration_settings_response(
            hass, entry_id=entry.entry_id, is_admin=False
        )
        assert non_admin["can_manage"] is False
        assert non_admin["integration_url"] is None

    async def test_ws_set_integration_settings_lifecycle_and_errors(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        entry, coord = attach_loaded_entry(hass, rooms=_sample_rooms(), states={})

        handler, schema = hass.data["websocket_api"][WS_TYPE_SET_INTEGRATION_SETTINGS]

        # Unknown top-level setting key rejected by voluptuous schema.
        with pytest.raises(vol.Invalid):
            schema(
                {
                    "id": 1,
                    "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                    "settings": {"not_a_real_setting": True},
                }
            )

        # Non-admin user is rejected by @websocket_api.require_admin.
        non_admin_conn = FakeWsConnection(is_admin=False)
        with pytest.raises(Unauthorized):
            handler(
                hass,
                non_admin_conn,
                schema(
                    {
                        "id": 2,
                        "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                        "settings": {CONF_ROOM_SORT_MODE: "name"},
                    }
                ),
            )

        with patch.object(
            coord, "update_request_rate", wraps=coord.update_request_rate
        ) as rate_mock:
            # Valid admin update persists options and applies request rate live.
            admin_conn = FakeWsConnection(is_admin=True)
            handler(
                hass,
                admin_conn,
                schema(
                    {
                        "id": 3,
                        "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                        "language": "de",
                        "settings": {
                            CONF_ROOM_SORT_MODE: "slave",
                            CONF_MAX_REQUESTS_PER_SECOND: 2.0,
                            CONF_LIVING_AREA_M2: 110.0,
                        },
                    }
                ),
            )
            await hass.async_block_till_done()
            assert admin_conn.errors == []
            result = admin_conn.results[0][1]
            assert result["changed"] is True
            assert result["dashboard_reload_recommended"] is True
            assert result["settings"]["room_sort_mode"] == "slave"
            assert result["settings"]["max_requests_per_second"] == 2.0
            assert entry.options[CONF_ROOM_SORT_MODE] == "slave"
            rate_mock.assert_called_once_with(2.0)

            # Second identical call is a no-op (changed=False, no second update_request_rate call).
            noop_conn = FakeWsConnection(is_admin=True)
            handler(
                hass,
                noop_conn,
                schema(
                    {
                        "id": 4,
                        "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                        "settings": {
                            CONF_ROOM_SORT_MODE: "slave",
                            CONF_MAX_REQUESTS_PER_SECOND: 2.0,
                        },
                    }
                ),
            )
            await hass.async_block_till_done()
            assert noop_conn.errors == []
            assert noop_conn.results[0][1]["changed"] is False
            assert rate_mock.call_count == 1

        # Validation error maps cleanly to invalid_input WS error.
        bad_conn = FakeWsConnection(is_admin=True)
        handler(
            hass,
            bad_conn,
            schema(
                {
                    "id": 5,
                    "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                    "settings": {CONF_LIVING_AREA_M2: 2.0},
                }
            ),
        )
        await hass.async_block_till_done()
        assert bad_conn.errors and bad_conn.errors[0][1] == "invalid_input"

        # Disappeared config entry raises action_failed cleanly.
        missing_conn = FakeWsConnection(is_admin=True)
        with patch.object(hass.config_entries, "async_get_entry", return_value=None):
            handler(
                hass,
                missing_conn,
                schema(
                    {
                        "id": 6,
                        "type": WS_TYPE_SET_INTEGRATION_SETTINGS,
                        "settings": {CONF_ROOM_SORT_MODE: "name"},
                    }
                ),
            )
            await hass.async_block_till_done()
        assert missing_conn.errors and missing_conn.errors[0][1] == "action_failed"

        # One-shot read reflects updated options.
        snapshot = ws_call(hass, WS_TYPE_INTEGRATION_SETTINGS, is_admin=True)
        assert snapshot["found"] is True
        assert snapshot["room_sort_mode"] == "slave"
        assert [r["key"] for r in snapshot["rooms"]] == [
            "slave_2",
            "slave_3",
            "slave_4",
            "slave_5",
        ]
