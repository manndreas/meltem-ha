"""Security surface tests for WebSocket API, services, entities, panel, diagnostics, and UI."""

from __future__ import annotations

import asyncio
import inspect
import json
import logging
import re
from collections.abc import AsyncIterator, Callable, Mapping, Sequence
from datetime import UTC, datetime
from pathlib import Path
from types import SimpleNamespace
from typing import Any, Final, cast
from unittest.mock import AsyncMock, create_autospec, patch

import probatio as vol
import pytest
from homeassistant.auth.const import GROUP_ID_ADMIN, GROUP_ID_USER
from homeassistant.components import frontend as ha_frontend
from homeassistant.components.diagnostics import REDACTED
from homeassistant.components.http import StaticPathConfig
from homeassistant.components.lovelace.const import LOVELACE_DATA
from homeassistant.components.websocket_api.const import DOMAIN as WS_DOMAIN
from homeassistant.const import ATTR_ENTITY_ID, EVENT_STATE_CHANGED
from homeassistant.core import Context, Event, HomeAssistant
from homeassistant.exceptions import HomeAssistantError, Unauthorized
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.helpers.dispatcher import DATA_DISPATCHER
from homeassistant.helpers.json import ExtendedJSONEncoder
from homeassistant.setup import async_setup_component
from homeassistant.util import dt as dt_util
from modbus_connection.mock import MockModbusConnection
from modbus_connection.model import Component
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.button import MeltemGatewayResetDiagnosticsButton
from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DIRECTION_SUPPLY,
    DOMAIN,
    OPERATION_MODE_HUMIDITY_CONTROL,
    WriteStatus,
)
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.device import MeltemGateway, PolicyUnit, TransportPolicy
from custom_components.meltem_ventilation.diagnostics import (
    async_get_config_entry_diagnostics,
    connection_secrets,
    redact_error,
)
from custom_components.meltem_ventilation.filter_maintenance import FilterMaintenanceStore
from custom_components.meltem_ventilation.frontend import (
    async_notify_frontend_update,
    async_sync_sidebar_dashboard,
    subscriptions,
)
from custom_components.meltem_ventilation.frontend import panel as frontend_panel
from custom_components.meltem_ventilation.frontend._widget_common import (
    latest_write_status,
    setting_write_status,
    write_status_detail,
)
from custom_components.meltem_ventilation.frontend.const import (
    DASHBOARD_URL_PATH,
    FRONTEND_CHUNKS_STATIC_URL,
    FRONTEND_STATIC_URL,
    SIGNAL_FRONTEND_UPDATE,
    WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
    WS_TYPE_CANCEL_SELF_TEST,
    WS_TYPE_CANCEL_UNIT_PAIRING,
    WS_TYPE_CLEAR_SCHEDULE,
    WS_TYPE_CLIMATE_HISTORY_META,
    WS_TYPE_CLIMATE_MATRIX,
    WS_TYPE_COMPLETE_UNIT_PAIRING,
    WS_TYPE_COPY_DEVICE_SETTINGS,
    WS_TYPE_COPY_SCHEDULE,
    WS_TYPE_CROSS_VENTILATION,
    WS_TYPE_DASHBOARD_CONFIG,
    WS_TYPE_DELETE_CROSS_VENT_FAVORITE,
    WS_TYPE_DELETE_SCHEDULE_POINT,
    WS_TYPE_DEVICE_CONFIG_HUB,
    WS_TYPE_FILTER_MAINTENANCE,
    WS_TYPE_HOUSE_OVERVIEW,
    WS_TYPE_INTEGRATION_SETTINGS,
    WS_TYPE_REBOOT_GATEWAY,
    WS_TYPE_REFRESH_SCHEDULE,
    WS_TYPE_ROOM_OVERVIEW,
    WS_TYPE_SAVE_CROSS_VENT_FAVORITE,
    WS_TYPE_SAVE_SCHEDULE_POINT,
    WS_TYPE_SET_INTEGRATION_SETTINGS,
    WS_TYPE_SET_UNIT_SETTINGS,
    WS_TYPE_START_SELF_TEST,
    WS_TYPE_START_UNIT_PAIRING,
    WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META,
    WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX,
    WS_TYPE_SUBSCRIBE_CROSS_VENTILATION,
    WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB,
    WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE,
    WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW,
    WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS,
    WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW,
    WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH,
    WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE,
    WS_TYPE_SUBSCRIBE_UNIT_SETTINGS,
    WS_TYPE_SYNC_DEVICE_SETTINGS,
    WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS,
    WS_TYPE_SYSTEM_HEALTH,
    WS_TYPE_UNBIND_UNIT,
    WS_TYPE_UNIT_SCHEDULE,
    WS_TYPE_UNIT_SETTINGS,
)
from custom_components.meltem_ventilation.frontend.panel import async_register_static_assets
from custom_components.meltem_ventilation.frontend.ws_api import (
    WIDGET_COMMAND_SPECS,
    register_ws_commands,
)
from custom_components.meltem_ventilation.identifiers import (
    gateway_entity_unique_id,
    room_entity_unique_id,
    room_identifier,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    GatewayRfStatistics,
    MeltemRuntimeData,
    ReadHealth,
    ReadJobOutcome,
    RoomConfig,
    RoomRead,
    RoomReadError,
    RoomState,
)
from custom_components.meltem_ventilation.number import (
    CONTROL_SETTING_DESCRIPTIONS,
    EXTERNAL_INPUT_NUMBER_DESCRIPTIONS,
    MeltemControlSettingNumber,
    MeltemExternalInputNumber,
)
from custom_components.meltem_ventilation.self_test import SelfTestRunner
from custom_components.meltem_ventilation.services import (
    ATTR_AIRFLOW,
    ATTR_DAYS,
    ATTR_EXTRACT_AIRFLOW,
    ATTR_EXTRACT_DEVICES,
    ATTR_FORMAT,
    ATTR_HOUR,
    ATTR_MINUTE,
    ATTR_MODE,
    ATTR_REFRESH,
    ATTR_SLOT,
    ATTR_SOURCE_UNIT,
    ATTR_SUPPLY_AIRFLOW,
    ATTR_SUPPLY_DEVICES,
    ATTR_TARGET_UNITS,
    ATTR_UNIT,
    SERVICE_ACKNOWLEDGE_FILTER_CHECK,
    SERVICE_CANCEL_SELF_TEST,
    SERVICE_CLEAR_SCHEDULE,
    SERVICE_COPY_DEVICE_SETTINGS,
    SERVICE_COPY_SCHEDULE,
    SERVICE_DELETE_SCHEDULE_POINT,
    SERVICE_EXPORT_DASHBOARD_CONFIG,
    SERVICE_GET_SCHEDULE,
    SERVICE_REBOOT_GATEWAY,
    SERVICE_RUN_SELF_TEST,
    SERVICE_SET_AIRFLOW,
    SERVICE_SET_CROSS_VENTILATION,
    SERVICE_SET_SCHEDULE_POINT,
    SERVICE_SYNC_DEVICE_SETTINGS,
    SERVICE_SYNC_GATEWAY_TIME_SETTINGS,
)
from custom_components.meltem_ventilation.system_health import system_health_info
from custom_components.meltem_ventilation.units import unit_subentry_data
from custom_components.meltem_ventilation.ventilation_concept import (
    CONF_SURFACE_TEMPERATURE_ENTITIES,
)
from custom_components.meltem_ventilation.write_confirmation import WriteConfirmations
from tests._paths import REPO_ROOT

from ._coordinator_test_helpers import build_coordinator
from ._frontend_helpers import (
    FakeWsConnection,
    attach_loaded_entry,
    register_gateway_entities,
    register_unit_entities,
    ws_call,
    ws_subscribe,
)
from .common import (
    FakeCoordinatorClient,
    mock_coordinator,
    patch_meltem_client,
    setup_meltem_entry,
    with_fresh_read_groups,
)

_CLOUD_CREDENTIAL_REGISTERS: Final = frozenset(range(41030, 41099))
_FRONTEND_SRC_DIR: Final = REPO_ROOT / "frontend" / "src"
_FRONTEND_GENERATED_DIR: Final = _FRONTEND_SRC_DIR / "generated"
_FRONTEND_SOURCE_EXTS: Final = frozenset({".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs"})
_FORBIDDEN_DOM_SINKS: Final[tuple[tuple[str, re.Pattern[str]], ...]] = (
    ("unsafeHTML", re.compile(r"\bunsafeHTML\b")),
    ("unsafeSVG", re.compile(r"\bunsafeSVG\b")),
    ("innerHTML", re.compile(r"\binnerHTML\b")),
    ("outerHTML", re.compile(r"\bouterHTML\b")),
    ("insertAdjacentHTML", re.compile(r"\binsertAdjacentHTML\b")),
    ("document.write", re.compile(r"\bdocument\.write\b")),
    ("eval", re.compile(r"\beval\s*\(")),
    ("new Function", re.compile(r"\bnew\s+Function\b")),
    ("window.open", re.compile(r"\bwindow\.open\b")),
    ("dangerouslySetInnerHTML", re.compile(r"\bdangerouslySetInnerHTML\b")),
    ("srcdoc", re.compile(r"\bsrcdoc\b")),
    ("DOMParser", re.compile(r"\bDOMParser\b")),
    ("createContextualFragment", re.compile(r"\bcreateContextualFragment\b")),
    ("location.href assignment", re.compile(r"\blocation\.href\s*=")),
    ("location.assign/replace", re.compile(r"\blocation\.(?:assign|replace)\s*\(")),
)


async def _flush_coalesced() -> None:
    """Drain zero-delay coalesced WS push callbacks."""

    await asyncio.sleep(0)
    await asyncio.sleep(0)


async def _create_auth_contexts(
    hass: HomeAssistant,
) -> tuple[Context, Context, Context, Context]:
    """Return ``(admin_ctx, regular_ctx, unknown_user_ctx, automation_ctx)``."""

    admin_user = await hass.auth.async_create_user("Meltem Admin", group_ids=[GROUP_ID_ADMIN])
    regular_user = await hass.auth.async_create_user("Meltem Viewer", group_ids=[GROUP_ID_USER])
    assert admin_user.is_admin is True
    assert regular_user.is_admin is False
    return (
        Context(user_id=admin_user.id),
        Context(user_id=regular_user.id),
        Context(user_id="deleted-or-unknown-user-id"),
        Context(user_id=None),
    )


@pytest.fixture
async def loaded_security_entry(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> AsyncIterator[tuple[MockConfigEntry, Any, dict[str, AsyncMock]]]:
    """Load a full two-unit Meltem entry with real entity platforms and mocked client writes."""

    write_level = AsyncMock()
    write_unbalanced = AsyncMock()
    write_mode = AsyncMock()
    write_preset = AsyncMock()
    write_time_program = AsyncMock()
    write_control = AsyncMock(return_value=30)
    write_external = AsyncMock(return_value=60)
    ok_read_room = RoomRead(
        state=with_fresh_read_groups(
            RoomState(
                supply_air_flow=40,
                extract_air_flow=40,
                operation_mode="manual",
                preset_mode="inactive",
                intensive_active=False,
                humidity_starting_point=55,
                humidity_min_level=30,
                humidity_max_level=80,
                co2_starting_point=800,
                co2_min_level=20,
                co2_max_level=90,
            ),
            "flow",
            "flow_control",
            "intensive",
            "status",
            "control_settings",
        ),
        outcome=ReadJobOutcome(
            attempted_groups=frozenset(
                {"flow", "flow_control", "intensive", "status", "control_settings"}
            ),
            recorded_groups=frozenset(
                {"flow", "flow_control", "intensive", "status", "control_settings"}
            ),
            answered=True,
            value_groups=frozenset(
                {"flow", "flow_control", "intensive", "status", "control_settings"}
            ),
            unit_success_groups=frozenset(
                {"flow", "flow_control", "intensive", "status", "control_settings"}
            ),
        ),
    )
    patch_meltem_client(
        monkeypatch,
        resolve_port=True,
        async_read_gateway_node_count=2,
        async_read_gateway_rf_statistics=GatewayRfStatistics(10, 20, 0.1, 0.1),
        read_room=ok_read_room,
        write_level=write_level,
        write_unbalanced_levels=write_unbalanced,
        write_operating_mode=write_mode,
        write_preset_mode=write_preset,
        write_time_program=write_time_program,
        write_control_setting=write_control,
        async_write_external_input_setting=write_external,
    )
    assert await async_setup_component(hass, DOMAIN, {})
    rooms = [
        {
            "key": "unit_1",
            "name": "Living",
            "slave": 2,
            "profile": "ii_fc",
            "preview": "ID 1 | CO2",
        },
        {
            "key": "unit_2",
            "name": "Bedroom",
            "slave": 3,
            "profile": "ii_f",
            "preview": "ID 2 | Hum",
        },
    ]
    entry = await setup_meltem_entry(hass, rooms=rooms)
    coordinator = entry.runtime_data.coordinator
    coordinator.async_set_updated_data(
        {
            "unit_1": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=40,
                    extract_air_flow=40,
                    operation_mode="manual",
                    preset_mode="inactive",
                    intensive_active=False,
                    humidity_starting_point=55,
                    humidity_min_level=20,
                    humidity_max_level=80,
                    co2_starting_point=800,
                    co2_min_level=20,
                    co2_max_level=90,
                ),
                "flow",
                "flow_control",
                "intensive",
                "status",
                "control_settings",
            ),
            "unit_2": with_fresh_read_groups(
                RoomState(
                    supply_air_flow=30,
                    extract_air_flow=30,
                    operation_mode="manual",
                    preset_mode="inactive",
                    intensive_active=False,
                    humidity_starting_point=50,
                    humidity_min_level=20,
                    humidity_max_level=70,
                ),
                "flow",
                "flow_control",
                "intensive",
                "status",
                "control_settings",
            ),
        }
    )
    mocks = {
        "write_level": write_level,
        "write_unbalanced": write_unbalanced,
        "write_mode": write_mode,
        "write_preset": write_preset,
        "write_time_program": write_time_program,
        "write_control": write_control,
        "write_external": write_external,
    }
    try:
        yield entry, coordinator, mocks
    finally:
        await hass.config_entries.async_unload(entry.entry_id)
        await hass.async_block_till_done()


class TestWebSocketSecuritySurface:
    async def test_dashboard_config_schema_validates_views_sections_and_bounds(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        dash_schema = hass.data[WS_DOMAIN][WS_TYPE_DASHBOARD_CONFIG][1]

        for valid_view in (
            "overview",
            "cross-ventilation",
            "climate",
            "maintenance",
            "device-config",
            "room",
            " ",
        ):
            assert dash_schema({"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG, "view": valid_view})
        for bad_view in ("admin", "../overview", "room\n", "room\x00", "x" * 65, 42):
            with pytest.raises(vol.Invalid):
                dash_schema({"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG, "view": bad_view})

        for valid_section in (
            "house",
            "room",
            "hrv",
            "climate_chart",
            "unit_settings",
            "schedule",
            "device_config_hub",
            "system_health",
            "cross_ventilation",
            "climate_matrix",
            "filters",
            "  ",
        ):
            assert dash_schema(
                {"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG, "section": valid_section}
            )
        for bad_section in ("secrets", "gateway", "house\r", "house\x7f", "x" * 65, ["house"]):
            with pytest.raises(vol.Invalid):
                dash_schema({"id": 1, "type": WS_TYPE_DASHBOARD_CONFIG, "section": bad_section})

    async def test_all_ws_commands_enforce_bounded_clean_string_schemas(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        meltem_cmds = {cmd for cmd in ws_handlers if cmd.startswith(f"{DOMAIN}/")}
        expected_widget_cmds = {
            cmd for spec in WIDGET_COMMAND_SPECS for cmd in (spec.ws_type, spec.subscribe_type)
        }
        assert meltem_cmds >= expected_widget_cmds | {WS_TYPE_DASHBOARD_CONFIG}

        # Every command rejects oversized strings and ASCII control characters in all string fields.
        for cmd in meltem_cmds:
            schema = ws_handlers[cmd][1]
            for bad_lang in ("e" * 33, "en\n", "en\x00", "de\t", "de\x1b", 123, None):
                with pytest.raises(vol.Invalid):
                    schema({"id": 1, "type": cmd, "language": bad_lang})
            for bad_entry in ("e" * 257, "e1\x00", "e1\r\n", "e1\x7f", 123, None):
                with pytest.raises(vol.Invalid):
                    schema({"id": 1, "type": cmd, "entry_id": bad_entry})

        start_schema = ws_handlers[WS_TYPE_START_SELF_TEST][1]
        assert start_schema(
            {
                "id": 1,
                "type": WS_TYPE_START_SELF_TEST,
                "entry_id": "entry-1",
                "unit": "slave_2",
                "language": "de",
            }
        )
        for bad_unit in ("u" * 257, "unit\x00", "unit\n", "unit\t", 123, None):
            with pytest.raises(vol.Invalid):
                start_schema({"id": 1, "type": WS_TYPE_START_SELF_TEST, "unit": bad_unit})
        with pytest.raises(vol.Invalid):
            start_schema({"id": 1, "type": WS_TYPE_START_SELF_TEST, "extra": "x"})

        cancel_schema = ws_handlers[WS_TYPE_CANCEL_SELF_TEST][1]
        assert cancel_schema(
            {"id": 1, "type": WS_TYPE_CANCEL_SELF_TEST, "entry_id": "entry-1", "language": "en"}
        )
        with pytest.raises(vol.Invalid):
            cancel_schema({"id": 1, "type": WS_TYPE_CANCEL_SELF_TEST, "unit": "slave_2"})

        for spec in WIDGET_COMMAND_SPECS:
            for cmd in (spec.ws_type, spec.subscribe_type):
                schema = ws_handlers[cmd][1]
                if spec.include_unit:
                    for bad_unit in ("u" * 257, "unit\x00", "unit\n", "unit\t", 123):
                        with pytest.raises(vol.Invalid):
                            schema({"id": 1, "type": cmd, "unit": bad_unit})
                if spec.include_entity_id:
                    for bad_ent in ("f" * 257, "fan.x\x00", "fan.x\n", "fan.x\x1f", 123):
                        with pytest.raises(vol.Invalid):
                            schema({"id": 1, "type": cmd, "entity_id": bad_ent})
                if spec.include_scope:
                    for bad_scope in ("all", "room\n", "", "admin", None):
                        with pytest.raises(vol.Invalid):
                            schema({"id": 1, "type": cmd, "scope": bad_scope})

    async def test_filter_maintenance_ws_action_schemas_enforce_bounds(
        self, hass: HomeAssistant
    ) -> None:
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        ack_schema = ws_handlers[WS_TYPE_ACKNOWLEDGE_FILTER_CHECK][1]
        assert ack_schema(
            {
                "id": 1,
                "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                "unit": "slave_2",
                "entry_id": "entry-1",
                "language": "de",
            }
        )
        with pytest.raises(vol.Invalid):
            ack_schema({"id": 1, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK})
        for bad_unit in ("u" * 257, "unit\x00", "unit\n", "unit\t", 123, None):
            with pytest.raises(vol.Invalid):
                ack_schema({"id": 1, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": bad_unit})
        with pytest.raises(vol.Invalid):
            ack_schema(
                {
                    "id": 1,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "extra": "x",
                }
            )

    async def test_unit_settings_hides_writable_entity_ids_and_revokes_on_live_push(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        living_state = with_fresh_read_groups(
            RoomState(
                humidity_starting_point=55,
                humidity_min_level=20,
                humidity_max_level=80,
                co2_starting_point=800,
                co2_min_level=20,
                co2_max_level=90,
                humidity_extract_air=50,
                co2_extract_air=700,
            ),
            "air_quality",
            "control_settings",
            "flow_control",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": living_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        register_unit_entities(
            hass,
            entry,
            "slave_2",
            [
                ("number", "humidity_starting_point"),
                ("number", "humidity_min_level"),
                ("number", "humidity_max_level"),
                ("number", "co2_starting_point"),
                ("number", "external_input_level"),
            ],
        )
        coord.set_external_input_enabled("slave_2", "external_input_level", True)
        monkeypatch.setattr(
            coord,
            "external_input_value",
            lambda room_key, key: (
                60 if room_key == "slave_2" and key == "external_input_level" else None
            ),
        )
        coord.write_confirmations.record_pending(
            "slave_2", "control_setting:humidity_starting_point", 60, baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "control_setting:humidity_starting_point",
            WriteStatus.FAILED,
            error="Write failed on /dev/serial/by-id/usb-meltem",
        )

        # Admin gets writable entity_ids, device_url, and redacted write error details.
        admin_res = ws_call(hass, WS_TYPE_UNIT_SETTINGS, is_admin=True, unit="slave_2")
        assert admin_res["device_url"] is not None
        assert admin_res["external_input_enabled"] is True
        admin_hum = next(
            f for f in admin_res["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        admin_ext = next(
            f for f in admin_res["external_input_settings"] if f["key"] == "external_input_level"
        )
        assert admin_hum["entity_id"] is not None
        assert admin_hum["enabled"] is True
        assert admin_hum["value"] == 55
        assert admin_hum["write_status_detail"] is not None
        assert "/dev/serial/by-id/usb-meltem" not in admin_hum["write_status_detail"]
        assert admin_ext["entity_id"] is not None
        assert admin_ext["enabled"] is True
        assert admin_ext["value"] == 60

        # Non-admin sees read-only values, but no writable entity_ids, device_url, or raw errors.
        non_admin_res = ws_call(hass, WS_TYPE_UNIT_SETTINGS, is_admin=False, unit="slave_2")
        assert non_admin_res["can_manage"] is False
        assert non_admin_res["device_url"] is None
        assert non_admin_res["external_input_enabled"] is True
        for group in ("humidity_settings", "co2_settings", "external_input_settings"):
            for field in non_admin_res[group]:
                assert field["entity_id"] is None
        for field in non_admin_res["device_settings"].values():
            assert field["entity_id"] is None
            assert field["enabled"] is True
        for field in non_admin_res["device_switches"].values():
            assert field["entity_id"] is None
            assert field["enabled"] is True
        non_admin_hum = next(
            f for f in non_admin_res["humidity_settings"] if f["key"] == "humidity_starting_point"
        )
        non_admin_ext = next(
            f
            for f in non_admin_res["external_input_settings"]
            if f["key"] == "external_input_level"
        )
        assert non_admin_hum["enabled"] is True
        assert non_admin_hum["value"] == 55
        assert non_admin_hum["write_status_detail"] is None
        assert non_admin_ext["enabled"] is True
        assert non_admin_ext["value"] == 60

        # Non-admin mutation via set_unit_settings remains unauthorized even though fields are enabled.
        non_admin_conn = FakeWsConnection(is_admin=False)
        handler, _schema = hass.data[WS_DOMAIN][WS_TYPE_SET_UNIT_SETTINGS]
        with pytest.raises(Unauthorized):
            handler(
                hass,
                non_admin_conn,
                {
                    "id": 99,
                    "type": WS_TYPE_SET_UNIT_SETTINGS,
                    "unit": "slave_2",
                    "settings": {"keypad_low_airflow": 20},
                },
            )

        # Live admin revocation on subscribe_unit_settings immediately strips entity_ids & URL.
        conn = FakeWsConnection(is_admin=True)
        _, unsub = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SETTINGS, conn=conn, msg_id=1, unit="slave_2"
        )
        initial = conn.events[-1][1]
        assert initial["can_manage"] is True
        assert initial["device_url"] is not None
        assert any(f["entity_id"] is not None for f in initial["humidity_settings"])

        conn.user.is_admin = False
        async_notify_frontend_update(hass, entry_id=entry.entry_id, room_key="slave_2")
        await _flush_coalesced()

        assert len(conn.events) == 2
        revoked = conn.events[-1][1]
        assert revoked["can_manage"] is False
        assert revoked["device_url"] is None
        for group in ("humidity_settings", "co2_settings", "external_input_settings"):
            assert all(f["entity_id"] is None for f in revoked[group])
        assert all(f["entity_id"] is None for f in revoked["device_settings"].values())
        assert all(f["entity_id"] is None for f in revoked["device_switches"].values())
        unsub()
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})

    async def test_live_admin_revocation_on_room_overview_and_system_health_subscriptions(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)
        ts = dt_util.utcnow()
        fresh = ReadHealth(last_attempt=ts, last_successful_read=ts)
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        living_state = RoomState(supply_air_flow=40, extract_air_flow=40).with_read_health(
            "flow",
            ReadHealth(
                last_attempt=ts,
                last_successful_read=ts,
                consecutive_failures=1,
                last_error="Timeout on /dev/serial/by-id/usb-meltem",
            ),
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": living_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        register_gateway_entities(hass, entry, [("button", "gateway_reset_diagnostics")])
        coord._last_job_error = MeltemModbusError("Bus down on /dev/serial/by-id/usb-meltem")
        coord.room_runtime("slave_2").last_read_error = RoomReadError(
            "Room read error on /dev/serial/by-id/usb-meltem", ts
        )
        coord.write_confirmations.record_pending(
            "slave_2", "airflow_levels", (50, 50), baseline=fresh
        )
        coord.write_confirmations.set_status(
            "slave_2",
            "airflow_levels",
            WriteStatus.FAILED,
            error="Write failed on /dev/serial/by-id/usb-meltem",
        )
        setattr(coord, "self_test", SelfTestRunner(coord))

        room_conn = FakeWsConnection(is_admin=True)
        _, unsub_room = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW, conn=room_conn, msg_id=10, unit="slave_2"
        )
        health_conn = FakeWsConnection(is_admin=True)
        _, unsub_health = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH, conn=health_conn, msg_id=11
        )
        assert room_conn.events[-1][1]["write_status_detail"] is not None
        assert health_conn.events[-1][1]["issue_report_url"] is not None
        assert health_conn.events[-1][1]["can_manage_gateway"] is True
        assert health_conn.events[-1][1]["self_test"] is not None
        assert health_conn.events[-1][1]["pairing"] is not None
        assert health_conn.events[-1][1]["units"][0]["last_room_error"] is not None
        assert any(
            g["last_error"] is not None
            for g in health_conn.events[-1][1]["units"][0]["read_groups"]
        )

        room_conn.user.is_admin = False
        health_conn.user.is_admin = False
        async_notify_frontend_update(hass, entry_id=entry.entry_id, room_key="slave_2")
        await _flush_coalesced()

        assert room_conn.events[-1][1]["write_status_detail"] is None
        revoked_health = health_conn.events[-1][1]
        assert revoked_health["integration_url"] is None
        assert revoked_health["repairs_url"] is None
        assert revoked_health["issue_report_url"] is None
        assert revoked_health["can_manage_gateway"] is False
        assert revoked_health["self_test"] is None
        assert revoked_health["pairing"] is None
        assert revoked_health["gateway"]["device_url"] is None
        assert revoked_health["gateway"]["last_job_error"] is None
        assert revoked_health["gateway"]["last_job_error_kind"] is None
        assert revoked_health["gateway"]["model_id"] is None
        assert revoked_health["gateway"]["sw_version"] is None
        assert revoked_health["gateway"]["sw_build_date"] is None
        assert revoked_health["gateway"]["clock_status"] == "unknown"
        assert revoked_health["gateway"]["free_slaves"] == []
        assert revoked_health["gateway"]["free_slot_count"] == 0
        assert revoked_health["cumulative"]["reset_button_entity_id"] is None
        unit_health = revoked_health["units"][0]
        assert unit_health["slave"] == -1
        assert unit_health["device_url"] is None
        assert unit_health["last_room_error"] is None
        assert unit_health["last_room_error_kind"] is None
        assert all(g["last_error"] is None for g in unit_health["read_groups"])
        assert all(w["last_error"] is None for w in unit_health["recent_writes"])
        assert all(
            not w["write_key"].startswith(
                ("device_setting:", "control_setting:", "external_input:")
            )
            for w in unit_health["recent_writes"]
        )

        # Verify unit_schedule and device_config_hub fail closed when admin is revoked, and
        # admin-only subscribe_integration_settings terminates without pushing further payloads.
        sched_conn = FakeWsConnection(is_admin=True)
        _, unsub_sched = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE, conn=sched_conn, msg_id=12, unit="slave_2"
        )
        hub_conn = FakeWsConnection(is_admin=True)
        _, unsub_hub = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB, conn=hub_conn, msg_id=13
        )
        settings_conn = FakeWsConnection(is_admin=True)
        _, unsub_settings = ws_subscribe(
            hass, WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS, conn=settings_conn, msg_id=14
        )
        assert sched_conn.events[-1][1]["can_manage"] is True
        assert hub_conn.events[-1][1]["can_manage"] is True
        assert settings_conn.events[-1][1]["can_manage"] is True
        assert settings_conn.events[-1][1]["pairing"] is not None
        assert settings_conn.events[-1][1]["integration_url"] is not None
        assert settings_conn.events[-1][1]["gateway_device_url"] is not None
        assert settings_conn.events[-1][1]["rooms"][0]["device_url"] is not None
        assert len(settings_conn.events) == 1
        sched_conn.user.is_admin = False
        hub_conn.user.is_admin = False
        settings_conn.user.is_admin = False
        async_notify_frontend_update(hass, entry_id=entry.entry_id, room_key="slave_2")
        await _flush_coalesced()
        assert sched_conn.events[-1][1]["can_manage"] is False
        assert hub_conn.events[-1][1]["can_manage"] is False
        assert len(settings_conn.events) == 1
        assert 14 not in settings_conn.subscriptions

        unsub_settings()
        unsub_sched()
        unsub_hub()
        unsub_room()
        unsub_health()
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})

    async def test_unrestricted_ws_builders_leak_no_secrets_urls_or_errors(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(
            key="slave_2",
            name="Living",
            profile="ii_fc",
            slave=2,
            app_setup_code="R00BEEF",
        )
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=40, extract_air_flow=40)},
            port="/dev/serial/by-id/usb-secret-bridge",
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        coord._last_job_error = MeltemModbusError("Fatal /dev/serial/by-id/usb-secret-bridge")

        non_admin = FakeWsConnection(is_admin=False)
        calls: tuple[tuple[str, dict[str, Any]], ...] = (
            (WS_TYPE_DASHBOARD_CONFIG, {}),
            (WS_TYPE_CLIMATE_HISTORY_META, {"scope": "room", "unit": "slave_2"}),
            (WS_TYPE_CLIMATE_MATRIX, {}),
            (WS_TYPE_FILTER_MAINTENANCE, {}),
            (WS_TYPE_HOUSE_OVERVIEW, {}),
            (WS_TYPE_ROOM_OVERVIEW, {"unit": "slave_2"}),
            (WS_TYPE_CROSS_VENTILATION, {}),
            (WS_TYPE_UNIT_SETTINGS, {"unit": "slave_2"}),
            (WS_TYPE_UNIT_SCHEDULE, {"unit": "slave_2"}),
            (WS_TYPE_DEVICE_CONFIG_HUB, {}),
            (WS_TYPE_SYSTEM_HEALTH, {}),
        )
        register_ws_commands(hass)
        expected_public_reads = {WS_TYPE_DASHBOARD_CONFIG} | {
            spec.ws_type for spec in WIDGET_COMMAND_SPECS if not spec.require_admin
        }
        assert {cmd for cmd, _params in calls} == expected_public_reads
        for cmd, params in calls:
            payload = ws_call(hass, cmd, conn=non_admin, **params)
            if cmd in {
                WS_TYPE_FILTER_MAINTENANCE,
                WS_TYPE_UNIT_SETTINGS,
                WS_TYPE_UNIT_SCHEDULE,
                WS_TYPE_DEVICE_CONFIG_HUB,
            }:
                assert payload["can_manage"] is False
            if cmd == WS_TYPE_SYSTEM_HEALTH:
                assert payload["issue_report_url"] is None
                assert payload["can_manage_gateway"] is False
                assert payload["self_test"] is None
                assert payload["pairing"] is None
                assert payload["gateway"]["model_id"] is None
                assert payload["gateway"]["sw_version"] is None
                assert payload["gateway"]["sw_build_date"] is None
                assert payload["gateway"]["clock_status"] == "unknown"
                assert payload["gateway"]["free_slaves"] == []
                assert payload["gateway"]["free_slot_count"] == 0
                assert payload["gateway"]["last_job_error_kind"] is None
                assert all(u["slave"] == -1 for u in payload["units"])
                assert all(u["last_room_error_kind"] is None for u in payload["units"])
                assert "gateway_mac" not in payload["gateway"]
            serialized = json.dumps(payload, cls=ExtendedJSONEncoder)
            assert "usb-secret-bridge" not in serialized, cmd
            assert "R00BEEF" not in serialized, cmd
            assert "/config/" not in serialized, cmd
            assert "Fatal" not in serialized, cmd

    async def test_integration_settings_ws_commands_require_admin_and_fail_closed(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=40, extract_air_flow=40)},
            options={
                "surface_temperature_entities": {"slave_2": "sensor.secret_wall_temp"},
                "max_requests_per_second": 2.5,
            },
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]

        admin_only_cases: tuple[tuple[str, dict[str, Any]], ...] = (
            (WS_TYPE_INTEGRATION_SETTINGS, {}),
            (WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS, {}),
            (WS_TYPE_SET_INTEGRATION_SETTINGS, {"settings": {"room_sort_mode": "name"}}),
        )
        for cmd_type, payload in admin_only_cases:
            handler, schema = ws_handlers[cmd_type]
            for blocked_user in (SimpleNamespace(is_admin=False), None):
                conn = FakeWsConnection(user=blocked_user)
                with pytest.raises(Unauthorized):
                    handler(hass, conn, schema({"id": 1, "type": cmd_type, **payload}))
                assert conn.results == []
                assert conn.events == []
                assert conn.subscriptions == {}

            # Spoofed non-bool truthy is_admin and deactivated admin accounts both fail closed.
            for rejected_user in (
                SimpleNamespace(is_admin="yes"),
                SimpleNamespace(is_admin=True, is_active=False),
            ):
                conn = FakeWsConnection(user=rejected_user)
                handler(hass, conn, schema({"id": 2, "type": cmd_type, **payload}))
                await hass.async_block_till_done()
                assert conn.results == []
                assert conn.events == []
                assert conn.subscriptions == {}
                assert conn.errors == [(2, "unauthorized", "Unauthorized")]

        # Active admin succeeds cleanly for read and subscribe.
        admin_payload = ws_call(hass, WS_TYPE_INTEGRATION_SETTINGS, is_admin=True)
        assert admin_payload["found"] is True
        assert admin_payload["can_manage"] is True
        assert admin_payload["rooms"][0]["surface_temperature_entity"] == "sensor.secret_wall_temp"
        sub_conn, unsub = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS, msg_id=9)
        assert len(sub_conn.events) == 1
        assert sub_conn.events[0][1]["can_manage"] is True
        unsub()

    async def test_all_registered_ws_commands_match_dynamic_admin_public_policy(
        self, hass: HomeAssistant
    ) -> None:
        """Every registered Meltem WS command must be dynamically classified and verified."""

        living = RoomConfig(
            key="slave_2",
            name="Living",
            profile="ii_fc",
            slave=2,
            app_setup_code="R00BEEF",
        )
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        _entry, coord = attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={
                "slave_2": RoomState(supply_air_flow=40, extract_air_flow=40),
                "slave_3": RoomState(supply_air_flow=30, extract_air_flow=30),
            },
            port="/dev/serial/by-id/usb-secret-policy",
            options={
                CONF_SURFACE_TEMPERATURE_ENTITIES: {"slave_2": "sensor.secret_wall_policy"},
            },
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        coord._last_job_error = MeltemModbusError("Fatal /dev/serial/by-id/usb-secret-policy")
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        registered_cmds = {cmd for cmd in ws_handlers if cmd.startswith(f"{DOMAIN}/")}
        assert registered_cmds

        admin_only_payloads: dict[str, dict[str, Any]] = {
            WS_TYPE_INTEGRATION_SETTINGS: {},
            WS_TYPE_SUBSCRIBE_INTEGRATION_SETTINGS: {},
            WS_TYPE_SET_INTEGRATION_SETTINGS: {"settings": {"room_sort_mode": "name"}},
            WS_TYPE_START_SELF_TEST: {},
            WS_TYPE_CANCEL_SELF_TEST: {},
            WS_TYPE_START_UNIT_PAIRING: {"mode": "broadcast"},
            WS_TYPE_CANCEL_UNIT_PAIRING: {},
            WS_TYPE_COMPLETE_UNIT_PAIRING: {"name": "Office", "profile": "ii_plain"},
            WS_TYPE_UNBIND_UNIT: {"slave": 2, "remove_from_ha": False},
            WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS: {},
            WS_TYPE_REBOOT_GATEWAY: {},
            WS_TYPE_ACKNOWLEDGE_FILTER_CHECK: {"unit": "slave_2"},
            WS_TYPE_SET_UNIT_SETTINGS: {
                "unit": "slave_2",
                "settings": {"keypad_low_airflow": 20},
            },
            WS_TYPE_SYNC_DEVICE_SETTINGS: {"include_schedule": False},
            WS_TYPE_COPY_DEVICE_SETTINGS: {
                "source_unit": "slave_2",
                "target_units": ["slave_3"],
            },
            WS_TYPE_REFRESH_SCHEDULE: {"unit": "slave_2"},
            WS_TYPE_SAVE_SCHEDULE_POINT: {
                "unit": "slave_2",
                "days": [0],
                "hour": 7,
                "minute": 0,
                "mode": "low",
            },
            WS_TYPE_DELETE_SCHEDULE_POINT: {"unit": "slave_2", "slot": 0},
            WS_TYPE_CLEAR_SCHEDULE: {"unit": "slave_2"},
            WS_TYPE_COPY_SCHEDULE: {
                "source_unit": "slave_2",
                "target_units": ["slave_3"],
            },
        }
        public_read_payloads: dict[str, dict[str, Any]] = {
            WS_TYPE_DASHBOARD_CONFIG: {},
            WS_TYPE_HOUSE_OVERVIEW: {},
            WS_TYPE_ROOM_OVERVIEW: {"unit": "slave_2"},
            WS_TYPE_CROSS_VENTILATION: {},
            WS_TYPE_CLIMATE_HISTORY_META: {"scope": "room", "unit": "slave_2"},
            WS_TYPE_CLIMATE_MATRIX: {},
            WS_TYPE_UNIT_SETTINGS: {"unit": "slave_2"},
            WS_TYPE_UNIT_SCHEDULE: {"unit": "slave_2"},
            WS_TYPE_DEVICE_CONFIG_HUB: {},
            WS_TYPE_FILTER_MAINTENANCE: {},
            WS_TYPE_SYSTEM_HEALTH: {},
        }
        public_subscribe_payloads: dict[str, dict[str, Any]] = {
            WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW: {},
            WS_TYPE_SUBSCRIBE_ROOM_OVERVIEW: {"unit": "slave_2"},
            WS_TYPE_SUBSCRIBE_CROSS_VENTILATION: {},
            WS_TYPE_SUBSCRIBE_CLIMATE_HISTORY_META: {"scope": "room", "unit": "slave_2"},
            WS_TYPE_SUBSCRIBE_CLIMATE_MATRIX: {},
            WS_TYPE_SUBSCRIBE_UNIT_SETTINGS: {"unit": "slave_2"},
            WS_TYPE_SUBSCRIBE_UNIT_SCHEDULE: {"unit": "slave_2"},
            WS_TYPE_SUBSCRIBE_DEVICE_CONFIG_HUB: {},
            WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE: {},
            WS_TYPE_SUBSCRIBE_SYSTEM_HEALTH: {},
        }

        public_mutation_payloads: dict[str, dict[str, Any]] = {
            WS_TYPE_SAVE_CROSS_VENT_FAVORITE: {
                "name": "Night cool",
                "supply_rooms": ["slave_2"],
                "extract_rooms": ["slave_3"],
                "flow": 40,
            },
            WS_TYPE_DELETE_CROSS_VENT_FAVORITE: {
                "favorite_id": "nonexistent",
            },
        }

        admin_set = set(admin_only_payloads)
        read_set = set(public_read_payloads)
        sub_set = set(public_subscribe_payloads)
        mut_set = set(public_mutation_payloads)
        assert admin_set.isdisjoint(read_set)
        assert admin_set.isdisjoint(sub_set)
        assert admin_set.isdisjoint(mut_set)
        assert read_set.isdisjoint(sub_set)
        assert read_set.isdisjoint(mut_set)
        assert sub_set.isdisjoint(mut_set)
        classified_ws = admin_set | read_set | sub_set | mut_set
        assert classified_ws == registered_cmds, (
            "Unclassified or removed WS commands: "
            f"missing={sorted(registered_cmds - classified_ws)}, "
            f"extra={sorted(classified_ws - registered_cmds)}"
        )

        # Keep WIDGET_COMMAND_SPECS require_admin flags aligned with the policy buckets.
        for spec in WIDGET_COMMAND_SPECS:
            if spec.require_admin:
                assert spec.ws_type in admin_set and spec.subscribe_type in admin_set
            else:
                assert spec.ws_type in read_set and spec.subscribe_type in sub_set

        # Every admin-only command rejects non-admin, None, spoofed, and inactive users.
        for cmd_type, params in admin_only_payloads.items():
            handler, schema = ws_handlers[cmd_type]
            for blocked_user in (SimpleNamespace(is_admin=False), None):
                conn = FakeWsConnection(user=blocked_user)
                with pytest.raises(Unauthorized):
                    handler(hass, conn, schema({"id": 1, "type": cmd_type, **params}))
                assert conn.results == [] and conn.events == [] and conn.subscriptions == {}
            for rejected_user in (
                SimpleNamespace(is_admin="yes"),
                SimpleNamespace(is_admin=True, is_active=False),
            ):
                conn = FakeWsConnection(user=rejected_user)
                handler(hass, conn, schema({"id": 2, "type": cmd_type, **params}))
                await hass.async_block_till_done()
                assert conn.results == [] and conn.events == [] and conn.subscriptions == {}
                assert conn.errors == [(2, "unauthorized", "Unauthorized")]

        # Every public/role-aware read and subscribe command allows non-admin with zero secret leaks.
        for cmd_type, params in public_read_payloads.items():
            payload = ws_call(hass, cmd_type, is_admin=False, **params)
            if "can_manage" in payload:
                assert payload["can_manage"] is False, cmd_type
            if "can_manage_gateway" in payload:
                assert payload["can_manage_gateway"] is False, cmd_type
            serialized = json.dumps(payload, cls=ExtendedJSONEncoder)
            for forbidden in ("usb-secret-policy", "R00BEEF", "sensor.secret_wall_policy", "Fatal"):
                assert forbidden not in serialized, f"{cmd_type} leaked {forbidden}"

        for cmd_type, params in public_mutation_payloads.items():
            handler, schema = ws_handlers[cmd_type]
            for blocked_user in (None, SimpleNamespace(is_admin=False, is_active=False)):
                conn = FakeWsConnection(user=blocked_user)
                handler(hass, conn, schema({"id": 3, "type": cmd_type, **params}))
                await hass.async_block_till_done()
                assert conn.results == []
                assert conn.errors == [(3, "unauthorized", "Unauthorized")]
            conn = FakeWsConnection(user=SimpleNamespace(is_admin=False, is_active=True))
            handler(hass, conn, schema({"id": 4, "type": cmd_type, **params}))
            await hass.async_block_till_done()
            assert len(conn.results) == 1 and conn.errors == []

        for cmd_type, params in public_subscribe_payloads.items():
            conn = FakeWsConnection(is_admin=False)
            _, unsub = ws_subscribe(hass, cmd_type, conn=conn, msg_id=1, **params)
            assert len(conn.events) == 1, cmd_type
            serialized = json.dumps(conn.events[0][1], cls=ExtendedJSONEncoder)
            for forbidden in ("usb-secret-policy", "R00BEEF", "sensor.secret_wall_policy", "Fatal"):
                assert forbidden not in serialized, f"{cmd_type} leaked {forbidden}"
            unsub()
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})

    async def test_device_config_and_schedule_ws_mutations_require_admin_and_fail_closed(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        bath = RoomConfig(key="slave_3", name="Bath", profile="s_plain", slave=3)
        attach_loaded_entry(
            hass,
            rooms=[living, bath],
            states={"slave_2": RoomState(), "slave_3": RoomState()},
        )
        register_ws_commands(hass)
        ws_handlers = hass.data[WS_DOMAIN]
        mutation_cases: tuple[tuple[str, dict[str, Any]], ...] = (
            (
                WS_TYPE_SET_UNIT_SETTINGS,
                {"unit": "slave_2", "settings": {"keypad_low_airflow": 20}},
            ),
            (WS_TYPE_SYNC_DEVICE_SETTINGS, {"include_schedule": False}),
            (
                WS_TYPE_COPY_DEVICE_SETTINGS,
                {"source_unit": "slave_2", "target_units": ["slave_3"]},
            ),
            (WS_TYPE_REFRESH_SCHEDULE, {"unit": "slave_2"}),
            (
                WS_TYPE_SAVE_SCHEDULE_POINT,
                {"unit": "slave_2", "days": [0], "hour": 7, "minute": 0, "mode": "low"},
            ),
            (WS_TYPE_DELETE_SCHEDULE_POINT, {"unit": "slave_2", "slot": 0}),
            (WS_TYPE_CLEAR_SCHEDULE, {"unit": "slave_2"}),
            (WS_TYPE_COPY_SCHEDULE, {"source_unit": "slave_2", "target_units": ["slave_3"]}),
            (WS_TYPE_START_UNIT_PAIRING, {"mode": "broadcast"}),
            (WS_TYPE_CANCEL_UNIT_PAIRING, {}),
            (WS_TYPE_COMPLETE_UNIT_PAIRING, {"name": "Office", "profile": "ii_plain"}),
            (WS_TYPE_UNBIND_UNIT, {"slave": 2, "remove_from_ha": False}),
            (WS_TYPE_SYNC_GATEWAY_TIME_SETTINGS, {}),
            (WS_TYPE_REBOOT_GATEWAY, {}),
        )

        for cmd_type, payload in mutation_cases:
            handler, schema = ws_handlers[cmd_type]
            for blocked_user in (SimpleNamespace(is_admin=False), None):
                conn = FakeWsConnection(user=blocked_user)
                with pytest.raises(Unauthorized):
                    handler(hass, conn, schema({"id": 1, "type": cmd_type, **payload}))
                assert conn.results == []

            spoofed_conn = FakeWsConnection(user=SimpleNamespace(is_admin="yes"))
            handler(hass, spoofed_conn, schema({"id": 2, "type": cmd_type, **payload}))
            await hass.async_block_till_done()
            assert spoofed_conn.results == []
            assert spoofed_conn.errors == [(2, "unauthorized", "Unauthorized")]

    async def test_self_test_ws_commands_require_admin_and_fail_closed(
        self, hass: HomeAssistant
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        living_state = with_fresh_read_groups(
            RoomState(supply_air_flow=40, extract_air_flow=40), "flow"
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": living_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        assert isinstance(coord.client, FakeCoordinatorClient)
        coord.client.next_read_state = RoomState(
            supply_air_flow=40,
            extract_air_flow=40,
            operation_mode="manual",
        )
        runner = SelfTestRunner(coord, sleep=lambda _s: asyncio.sleep(60))
        setattr(coord, "self_test", runner)
        register_ws_commands(hass)
        start_handler, start_schema = hass.data[WS_DOMAIN][WS_TYPE_START_SELF_TEST]
        cancel_handler, cancel_schema = hass.data[WS_DOMAIN][WS_TYPE_CANCEL_SELF_TEST]

        # Non-admin and missing-user connections are blocked by @require_admin and never mutate state.
        for blocked_user in (SimpleNamespace(is_admin=False), None):
            conn = FakeWsConnection(user=blocked_user)
            with pytest.raises(Unauthorized):
                start_handler(
                    hass,
                    conn,
                    start_schema({"id": 1, "type": WS_TYPE_START_SELF_TEST}),
                )
            with pytest.raises(Unauthorized):
                cancel_handler(
                    hass,
                    conn,
                    cancel_schema({"id": 2, "type": WS_TYPE_CANCEL_SELF_TEST}),
                )
            assert conn.results == []
            assert runner.is_running is False

        # Non-bool truthy is_admin is rejected fail-closed by the inner _connection_is_admin guard.
        spoofed_conn = FakeWsConnection(user=SimpleNamespace(is_admin="yes"))
        start_handler(
            hass,
            spoofed_conn,
            start_schema({"id": 3, "type": WS_TYPE_START_SELF_TEST}),
        )
        cancel_handler(
            hass,
            spoofed_conn,
            cancel_schema({"id": 4, "type": WS_TYPE_CANCEL_SELF_TEST}),
        )
        assert spoofed_conn.results == []
        assert spoofed_conn.errors == [
            (3, "unauthorized", "Unauthorized"),
            (4, "unauthorized", "Unauthorized"),
        ]
        assert runner.is_running is False

        # Admin connection starts and cancels the self-test cleanly.
        admin_conn = FakeWsConnection(user=SimpleNamespace(is_admin=True))
        start_handler(
            hass,
            admin_conn,
            start_schema({"id": 5, "type": WS_TYPE_START_SELF_TEST, "entry_id": entry.entry_id}),
        )
        assert admin_conn.errors == []
        assert admin_conn.results[-1] == (
            5,
            {
                "started": True,
                "entry_id": entry.entry_id,
                "target_room_keys": ["slave_2"],
            },
        )
        assert runner.is_running is True

        # Non-admin cannot cancel an active self-test started by an admin.
        non_admin = FakeWsConnection(user=SimpleNamespace(is_admin=False))
        with pytest.raises(Unauthorized):
            cancel_handler(
                hass,
                non_admin,
                cancel_schema({"id": 6, "type": WS_TYPE_CANCEL_SELF_TEST}),
            )
        assert runner._cancel_event.is_set() is False

        cancel_handler(
            hass,
            admin_conn,
            cancel_schema({"id": 7, "type": WS_TYPE_CANCEL_SELF_TEST}),
        )
        assert admin_conn.results[-1] == (7, {"cancelled": True})
        assert runner._cancel_event.is_set() is True
        await runner.async_shutdown()

    async def test_gateway_pairing_ws_never_echoes_secret_codes_or_leaks_mac(
        self, hass: HomeAssistant, caplog: pytest.LogCaptureFixture
    ) -> None:
        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=30, extract_air_flow=30)},
        )
        register_ws_commands(hass)
        start_handler, start_schema = hass.data[WS_DOMAIN][WS_TYPE_START_UNIT_PAIRING]
        admin_conn = FakeWsConnection(is_admin=True)
        secret_code = "SECRET_RCODE_XYZ999"
        gateway_qr = "BRDG-02EM23?PSECRET123"
        with caplog.at_level(logging.DEBUG):
            start_handler(
                hass,
                admin_conn,
                start_schema(
                    {
                        "id": 1,
                        "type": WS_TYPE_START_UNIT_PAIRING,
                        "mode": "p2p",
                        "pairing_code": secret_code,
                    }
                ),
            )
            start_handler(
                hass,
                admin_conn,
                start_schema(
                    {
                        "id": 2,
                        "type": WS_TYPE_START_UNIT_PAIRING,
                        "mode": "p2p",
                        "pairing_code": gateway_qr,
                    }
                ),
            )
            await hass.async_block_till_done()

        assert len(admin_conn.errors) == 2
        for _msg_id, code, message in admin_conn.errors:
            assert code == "invalid_input"
            assert secret_code not in message
            assert gateway_qr not in message
        assert secret_code not in caplog.text
        assert gateway_qr not in caplog.text

        # Admin SystemHealthPayload and IntegrationSettingsPayload never expose forbidden secret
        # keys or raw gateway MAC.
        health_admin = ws_call(hass, WS_TYPE_SYSTEM_HEALTH, is_admin=True)
        settings_admin = ws_call(hass, WS_TYPE_INTEGRATION_SETTINGS, is_admin=True)
        for payload in (health_admin, settings_admin):
            pairing = payload["pairing"]
            assert pairing is not None
            for forbidden in ("app_setup_code", "r_code", "qr_code", "binding_serial"):
                assert forbidden not in pairing
            assert "gateway_mac" not in payload["gateway"]
            assert "mac" not in payload["gateway"]

    async def test_filter_maintenance_ws_commands_require_admin_and_fail_closed(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(subscriptions, "_COALESCE_DELAY_SECONDS", 0.0)

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        living_state = with_fresh_read_groups(
            RoomState(days_until_filter_change=140, filter_change_due=False),
            "filter",
        )
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": living_state},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        store = await FilterMaintenanceStore.async_create(hass, entry.entry_id)
        coord.filter_maintenance = store
        register_ws_commands(hass)
        ack_handler, ack_schema = hass.data[WS_DOMAIN][WS_TYPE_ACKNOWLEDGE_FILTER_CHECK]

        # Read command gates can_manage strictly to admin and revokes it on live push.
        assert ws_call(hass, WS_TYPE_FILTER_MAINTENANCE, is_admin=True)["can_manage"] is True
        assert ws_call(hass, WS_TYPE_FILTER_MAINTENANCE, is_admin=False)["can_manage"] is False
        sub_conn = FakeWsConnection(is_admin=True)
        _, unsub = ws_subscribe(hass, WS_TYPE_SUBSCRIBE_FILTER_MAINTENANCE, conn=sub_conn, msg_id=1)
        assert sub_conn.events[-1][1]["can_manage"] is True
        sub_conn.user.is_admin = False
        async_notify_frontend_update(hass, entry_id=entry.entry_id)
        await _flush_coalesced()
        assert sub_conn.events[-1][1]["can_manage"] is False
        unsub()

        # Non-admin and missing-user connections are blocked by @require_admin without mutation.
        for blocked_user in (SimpleNamespace(is_admin=False), None):
            conn = FakeWsConnection(user=blocked_user)
            with pytest.raises(Unauthorized):
                ack_handler(
                    hass,
                    conn,
                    ack_schema(
                        {"id": 1, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}
                    ),
                )
            assert conn.results == []
            assert store.is_check_acknowledged("slave_2") is False

        # Spoofed non-bool truthy is_admin is rejected fail-closed by _connection_is_admin.
        spoofed_conn = FakeWsConnection(user=SimpleNamespace(is_admin="yes"))
        ack_handler(
            hass,
            spoofed_conn,
            ack_schema({"id": 3, "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK, "unit": "slave_2"}),
        )
        await hass.async_block_till_done()
        assert spoofed_conn.results == []
        assert spoofed_conn.errors == [
            (3, "unauthorized", "Unauthorized"),
        ]
        assert store.is_check_acknowledged("slave_2") is False

        # Admin connection succeeds cleanly on acknowledge_filter_check.
        admin_conn = FakeWsConnection(user=SimpleNamespace(is_admin=True))
        ack_handler(
            hass,
            admin_conn,
            ack_schema(
                {
                    "id": 5,
                    "type": WS_TYPE_ACKNOWLEDGE_FILTER_CHECK,
                    "unit": "slave_2",
                    "entry_id": entry.entry_id,
                }
            ),
        )
        await hass.async_block_till_done()
        assert admin_conn.errors == []
        assert admin_conn.results[-1][0] == 5
        assert admin_conn.results[-1][1]["acknowledged"] is True
        assert admin_conn.results[-1][1]["unit_key"] == "slave_2"
        assert store.is_check_acknowledged("slave_2") is True
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})

    def test_widget_command_specs_match_builder_admin_signatures_and_fail_closed(self) -> None:
        for spec in WIDGET_COMMAND_SPECS:
            params = inspect.signature(spec.builder).parameters
            assert ("is_admin" in params) == spec.pass_is_admin, spec.ws_type
            if spec.pass_is_admin:
                assert params["is_admin"].default is False, (
                    f"{spec.builder.__name__} must default to fail-closed is_admin=False"
                )

        for helper in (write_status_detail, latest_write_status, setting_write_status):
            params = inspect.signature(helper).parameters
            assert params["include_errors"].default is False, (
                f"{helper.__name__} must default to fail-closed include_errors=False"
            )

    async def test_per_connection_ws_subscription_cap_enforced_and_reclaimed(
        self, hass: HomeAssistant
    ) -> None:
        class _SlottedWsConnection:
            """Emulates Home Assistant ActiveConnection (__slots__ without __weakref__)."""

            __slots__ = ("errors", "events", "results", "subscriptions", "user")

            def __init__(self) -> None:
                self.subscriptions: dict[int, Callable[[], None]] = {}
                self.results: list[tuple[int, Any]] = []
                self.events: list[tuple[int, Any]] = []
                self.errors: list[tuple[int, str, str]] = []
                self.user: Any = SimpleNamespace(is_admin=False)

            def send_result(self, msg_id: int, result: Any = None) -> None:
                self.results.append((msg_id, result))

            def send_message(self, message: Mapping[str, Any]) -> None:
                self.events.append((message["id"], message["event"]))

            def send_error(self, msg_id: int, code: str, message: str) -> None:
                self.errors.append((msg_id, code, message))

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(
            hass,
            rooms=[living],
            states={"slave_2": RoomState(supply_air_flow=40, extract_air_flow=40)},
            transport_diag={"seconds_since_any_answer": 1.0},
        )
        register_ws_commands(hass)
        sub_handler, _schema = hass.data[WS_DOMAIN][WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW]

        cap = subscriptions.MAX_SUBSCRIPTIONS_PER_CONNECTION
        assert cap == 64

        for conn in (FakeWsConnection(is_admin=False), _SlottedWsConnection()):
            unsubs: list[Callable[[], None]] = []
            for msg_id in range(1, cap + 1):
                sub_handler(
                    hass,
                    conn,
                    {"id": msg_id, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
                )
                assert msg_id in conn.subscriptions
                unsubs.append(conn.subscriptions[msg_id])

            assert len(conn.errors) == 0
            dispatcher_before = len(
                hass.data.get(DATA_DISPATCHER, {}).get(SIGNAL_FRONTEND_UPDATE, ())
            )

            # 65th subscription on the same connection is rejected without adding listeners.
            sub_handler(
                hass,
                conn,
                {"id": cap + 1, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
            )
            assert cap + 1 not in conn.subscriptions
            assert len(conn.errors) == 1
            assert conn.errors[-1] == (
                cap + 1,
                "too_many_subscriptions",
                "Maximum Meltem subscriptions per connection reached",
            )
            assert (
                len(hass.data.get(DATA_DISPATCHER, {}).get(SIGNAL_FRONTEND_UPDATE, ()))
                == dispatcher_before
            )

            # A separate connection can still subscribe independently.
            other_conn = FakeWsConnection(is_admin=False)
            sub_handler(hass, other_conn, {"id": 1, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW})
            assert 1 in other_conn.subscriptions
            assert not other_conn.errors
            other_conn.subscriptions[1]()

            # Unsubscribing one slot (even idempotently twice) frees exactly one slot.
            unsubs[0]()
            unsubs[0]()
            sub_handler(
                hass,
                conn,
                {"id": cap + 2, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
            )
            assert cap + 2 in conn.subscriptions
            assert len(conn.errors) == 1

            # Clean up every subscription and verify zero leaked tracker/dispatcher state.
            conn.subscriptions[cap + 2]()
            for unsub in unsubs[1:]:
                unsub()

        # Reusing the same msg_id repeatedly must release the prior quota slot and listeners
        # on both weakrefable and slotted connections.
        for conn in (FakeWsConnection(is_admin=False), _SlottedWsConnection()):
            for msg_id in range(1, cap):
                sub_handler(
                    hass,
                    conn,
                    {"id": msg_id, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
                )
            for _ in range(cap + 5):
                sub_handler(
                    hass,
                    conn,
                    {"id": 1, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
                )
            assert len(conn.errors) == 0
            assert subscriptions._active_subscription_count(cast(Any, conn)) == cap - 1
            assert len(hass.data[DATA_DISPATCHER][SIGNAL_FRONTEND_UPDATE]) == cap - 1

            # The 64th distinct msg_id still fits; the 65th hits the cap.
            sub_handler(
                hass,
                conn,
                {"id": cap, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
            )
            assert cap in conn.subscriptions
            assert len(conn.errors) == 0

            sub_handler(
                hass,
                conn,
                {"id": cap + 1, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW},
            )
            assert cap + 1 not in conn.subscriptions
            assert len(conn.errors) == 1

            for msg_id in range(1, cap + 1):
                conn.subscriptions[msg_id]()
            assert subscriptions._active_subscription_count(cast(Any, conn)) == 0
            assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})

        # A failed initial send must roll back its subscription count slot cleanly.
        failing_conn = FakeWsConnection(fail_send=True, is_admin=False)
        with pytest.raises(RuntimeError, match="socket closed"):
            sub_handler(hass, failing_conn, {"id": 1, "type": WS_TYPE_SUBSCRIBE_HOUSE_OVERVIEW})
        assert subscriptions._active_subscription_count(cast(Any, failing_conn)) == 0
        assert not subscriptions._ACTIVE_SUBSCRIPTIONS_BY_ID
        assert SIGNAL_FRONTEND_UPDATE not in hass.data.get(DATA_DISPATCHER, {})


class TestAuthorizationAndServiceHardening:
    async def test_non_admin_blocked_on_config_numbers_reset_button_and_export_while_admin_and_automation_allowed(
        self,
        hass: HomeAssistant,
        monkeypatch: pytest.MonkeyPatch,
        loaded_security_entry: tuple[MockConfigEntry, Any, dict[str, AsyncMock]],
    ) -> None:
        entry, coordinator, mocks = loaded_security_entry
        admin_ctx, regular_ctx, unknown_ctx, auto_ctx = await _create_auth_contexts(hass)
        ent_reg = er.async_get(hass)

        control_ent_id = ent_reg.async_get_entity_id(
            "number", DOMAIN, room_entity_unique_id(entry.entry_id, "unit_1", "humidity_min_level")
        )
        assert control_ent_id is not None

        # Enable an external-input number and the gateway diagnostic reset button in the registry.
        ext_ent_id = ent_reg.async_get_entity_id(
            "number",
            DOMAIN,
            room_entity_unique_id(entry.entry_id, "unit_1", "external_input_level"),
        )
        reset_ent_id = ent_reg.async_get_entity_id(
            "button", DOMAIN, gateway_entity_unique_id(entry.entry_id, "gateway_reset_diagnostics")
        )
        reboot_ent_id = ent_reg.async_get_entity_id(
            "button", DOMAIN, gateway_entity_unique_id(entry.entry_id, "gateway_soft_reboot")
        )
        assert ext_ent_id is not None
        assert reset_ent_id is not None
        assert reboot_ent_id is not None
        ent_reg.async_update_entity(control_ent_id, disabled_by=None)
        ent_reg.async_update_entity(ext_ent_id, disabled_by=None)
        ent_reg.async_update_entity(reset_ent_id, disabled_by=None)
        ent_reg.async_update_entity(reboot_ent_id, disabled_by=None)
        await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()

        coordinator = entry.runtime_data.coordinator
        monkeypatch.setattr(
            coordinator,
            "external_input_value",
            lambda room_key, key: (
                50 if room_key == "unit_1" and key == "external_input_level" else None
            ),
        )
        coordinator.async_set_updated_data(
            {
                "unit_1": with_fresh_read_groups(
                    RoomState(
                        humidity_starting_point=55,
                        humidity_min_level=20,
                        humidity_max_level=80,
                    ),
                    "control_settings",
                )
            }
        )
        cumulative = await CumulativeDiagnostics.async_create(hass, coordinator.entry_id)
        coordinator.cumulative_diagnostics = cumulative
        cumulative.record_request("success")
        assert cumulative.request_attempts == 1

        # Non-admin and unknown authenticated users are rejected with Unauthorized
        # and must not mutate button state or emit state_changed events.
        reset_state_before = hass.states.get(reset_ent_id)
        reboot_state_before = hass.states.get(reboot_ent_id)
        assert reset_state_before is not None
        assert reboot_state_before is not None
        reset_events: list[Event[Any]] = []

        def _record_reset_event(event: Event[Any]) -> None:
            if event.data.get("entity_id") in {reset_ent_id, reboot_ent_id}:
                reset_events.append(event)

        unsub_reset_events = hass.bus.async_listen(EVENT_STATE_CHANGED, _record_reset_event)
        soft_reboot_mock = AsyncMock()
        monkeypatch.setattr(coordinator, "async_soft_reboot_gateway", soft_reboot_mock)
        try:
            for blocked_ctx in (regular_ctx, unknown_ctx):
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        "button",
                        "press",
                        {ATTR_ENTITY_ID: reboot_ent_id},
                        blocking=True,
                        context=blocked_ctx,
                    )
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        "number",
                        "set_value",
                        {ATTR_ENTITY_ID: control_ent_id, "value": 30},
                        blocking=True,
                        context=blocked_ctx,
                    )
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        "number",
                        "set_value",
                        {ATTR_ENTITY_ID: ext_ent_id, "value": 60},
                        blocking=True,
                        context=blocked_ctx,
                    )
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        "button",
                        "press",
                        {ATTR_ENTITY_ID: reset_ent_id},
                        blocking=True,
                        context=blocked_ctx,
                    )
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        DOMAIN,
                        SERVICE_EXPORT_DASHBOARD_CONFIG,
                        {ATTR_FORMAT: "yaml"},
                        blocking=True,
                        return_response=True,
                        context=blocked_ctx,
                    )

            await hass.async_block_till_done()
            reset_state_after_blocked = hass.states.get(reset_ent_id)
            reboot_state_after_blocked = hass.states.get(reboot_ent_id)
            assert reset_state_after_blocked is not None
            assert reboot_state_after_blocked is not None
            assert reset_state_after_blocked.state == reset_state_before.state
            assert reboot_state_after_blocked.state == reboot_state_before.state
            assert reset_events == []
            soft_reboot_mock.assert_not_awaited()

            mocks["write_control"].assert_not_awaited()
            mocks["write_external"].assert_not_awaited()
            assert cumulative.request_attempts == 1

            # Admin users and automations (user_id=None) are permitted on all admin-gated actions
            # and DO update button state and emit state_changed events.
            for allowed_ctx in (admin_ctx, auto_ctx):
                mocks["write_control"].reset_mock()
                mocks["write_external"].reset_mock()
                cumulative.record_request("success")
                assert cumulative.request_attempts >= 1
                events_before = len(reset_events)

                await hass.services.async_call(
                    "number",
                    "set_value",
                    {ATTR_ENTITY_ID: control_ent_id, "value": 30},
                    blocking=True,
                    context=allowed_ctx,
                )
                mocks["write_control"].assert_awaited_once()

                await hass.services.async_call(
                    "number",
                    "set_value",
                    {ATTR_ENTITY_ID: ext_ent_id, "value": 60},
                    blocking=True,
                    context=allowed_ctx,
                )
                mocks["write_external"].assert_awaited_once()

                await hass.services.async_call(
                    "button",
                    "press",
                    {ATTR_ENTITY_ID: reset_ent_id},
                    blocking=True,
                    context=allowed_ctx,
                )
                await hass.async_block_till_done()
                assert cumulative.request_attempts == 0
                assert len(reset_events) == events_before + 1
                updated_state = hass.states.get(reset_ent_id)
                assert updated_state is not None
                assert updated_state.state != "unknown"

                exported = await hass.services.async_call(
                    DOMAIN,
                    SERVICE_EXPORT_DASHBOARD_CONFIG,
                    {ATTR_FORMAT: "json"},
                    blocking=True,
                    return_response=True,
                    context=allowed_ctx,
                )
                assert isinstance(exported, dict)
                assert exported["format"] == "json"

            # A subsequent non-admin press after an authorized press preserves the authorized state.
            authorized_state = hass.states.get(reset_ent_id)
            assert authorized_state is not None
            events_after_allowed = len(reset_events)
            with pytest.raises(Unauthorized):
                await hass.services.async_call(
                    "button",
                    "press",
                    {ATTR_ENTITY_ID: reset_ent_id},
                    blocking=True,
                    context=regular_ctx,
                )
            await hass.async_block_till_done()
            after_second_reject = hass.states.get(reset_ent_id)
            assert after_second_reject is not None
            assert after_second_reject.state == authorized_state.state
            assert len(reset_events) == events_after_allowed
        finally:
            unsub_reset_events()

    async def test_number_and_button_fail_closed_when_hass_missing_for_user_context(self) -> None:
        coordinator = mock_coordinator()
        room = RoomConfig(key="unit_1", name="Unit 1", profile="ii_f", slave=2)
        control_num = MeltemControlSettingNumber(coordinator, room, CONTROL_SETTING_DESCRIPTIONS[0])
        ext_num = MeltemExternalInputNumber(
            coordinator, room, EXTERNAL_INPUT_NUMBER_DESCRIPTIONS[0]
        )
        reset_btn = MeltemGatewayResetDiagnosticsButton(coordinator, "entry-1")

        user_ctx = Context(user_id="some-user")
        for entity in (control_num, ext_num, reset_btn):
            entity.async_set_context(user_ctx)

        with pytest.raises(Unauthorized):
            await control_num.async_set_native_value(50.0)
        with pytest.raises(Unauthorized):
            await ext_num.async_set_native_value(50.0)
        with pytest.raises(Unauthorized):
            await reset_btn.async_press()

        coordinator.async_set_control_setting.assert_not_awaited()
        coordinator.async_set_external_input_setting.assert_not_awaited()
        coordinator.async_reset_cumulative_diagnostics.assert_not_awaited()

    async def test_non_admin_user_can_control_day_to_day_ventilation(
        self,
        hass: HomeAssistant,
        loaded_security_entry: tuple[MockConfigEntry, Any, dict[str, AsyncMock]],
    ) -> None:
        entry, _coordinator, mocks = loaded_security_entry
        _admin_ctx, regular_ctx, _unknown_ctx, _auto_ctx = await _create_auth_contexts(hass)
        ent_reg = er.async_get(hass)
        dev_reg = dr.async_get(hass)

        def _ent(domain: str, room_key: str, key: str) -> str:
            ent_id = ent_reg.async_get_entity_id(
                domain, DOMAIN, room_entity_unique_id(entry.entry_id, room_key, key)
            )
            assert ent_id is not None
            return ent_id

        fan_id = _ent("fan", "unit_1", "supply_level")
        mode_id = _ent("select", "unit_1", "operation_mode")
        preset_id = _ent("select", "unit_1", "preset_mode")
        intensive_id = _ent("switch", "unit_1", "intensive")
        link_id = _ent("switch", "unit_1", "link_airflow")
        time_program_id = _ent("switch", "unit_1", "time_program")
        config_num_id = _ent("number", "unit_1", "intensive_airflow")
        config_switch_id = _ent("switch", "unit_1", "standby_close_flaps")
        ent_reg.async_update_entity(config_num_id, disabled_by=None)
        ent_reg.async_update_entity(config_switch_id, disabled_by=None)
        await hass.config_entries.async_reload(entry.entry_id)
        await hass.async_block_till_done()
        entry.runtime_data.coordinator.async_set_updated_data(
            {
                "unit_1": with_fresh_read_groups(
                    RoomState(
                        supply_air_flow=40,
                        extract_air_flow=40,
                        operation_mode="manual",
                        preset_mode="inactive",
                        intensive_active=False,
                    ),
                    "flow",
                    "flow_control",
                    "intensive",
                    "status",
                ),
                "unit_2": with_fresh_read_groups(
                    RoomState(
                        supply_air_flow=30,
                        extract_air_flow=30,
                        operation_mode="manual",
                        preset_mode="inactive",
                        intensive_active=False,
                    ),
                    "flow",
                    "flow_control",
                    "intensive",
                    "status",
                ),
            }
        )

        dev_1 = dev_reg.async_get_device_by_identifier(room_identifier("unit_1"), entry.entry_id)
        dev_2 = dev_reg.async_get_device_by_identifier(room_identifier("unit_2"), entry.entry_id)
        assert dev_1 is not None and dev_2 is not None

        await hass.services.async_call(
            "fan",
            "set_percentage",
            {ATTR_ENTITY_ID: fan_id, "percentage": 50},
            blocking=True,
            context=regular_ctx,
        )
        assert mocks["write_level"].await_count + mocks["write_unbalanced"].await_count >= 1

        await hass.services.async_call(
            "select",
            "select_option",
            {ATTR_ENTITY_ID: mode_id, "option": OPERATION_MODE_HUMIDITY_CONTROL},
            blocking=True,
            context=regular_ctx,
        )
        mocks["write_mode"].assert_awaited()

        await hass.services.async_call(
            "select",
            "select_option",
            {ATTR_ENTITY_ID: preset_id, "option": "medium"},
            blocking=True,
            context=regular_ctx,
        )
        mocks["write_preset"].assert_awaited()

        await hass.services.async_call(
            "switch",
            "turn_on",
            {ATTR_ENTITY_ID: intensive_id},
            blocking=True,
            context=regular_ctx,
        )
        await hass.services.async_call(
            "switch",
            "turn_off",
            {ATTR_ENTITY_ID: link_id},
            blocking=True,
            context=regular_ctx,
        )
        await hass.services.async_call(
            "switch",
            "turn_off",
            {ATTR_ENTITY_ID: time_program_id},
            blocking=True,
            context=regular_ctx,
        )
        mocks["write_time_program"].assert_awaited_once()
        with pytest.raises(Unauthorized):
            await hass.services.async_call(
                "number",
                "set_value",
                {ATTR_ENTITY_ID: config_num_id, "value": 80},
                blocking=True,
                context=regular_ctx,
            )
        with pytest.raises(Unauthorized):
            await hass.services.async_call(
                "switch",
                "turn_on",
                {ATTR_ENTITY_ID: config_switch_id},
                blocking=True,
                context=regular_ctx,
            )

        mocks["write_unbalanced"].reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_AIRFLOW,
            {ATTR_SUPPLY_AIRFLOW: 60, ATTR_EXTRACT_AIRFLOW: 40},
            target={"device_id": dev_1.id},
            blocking=True,
            context=regular_ctx,
        )
        mocks["write_unbalanced"].assert_awaited_once()

        mocks["write_unbalanced"].reset_mock()
        await hass.services.async_call(
            DOMAIN,
            SERVICE_SET_CROSS_VENTILATION,
            {
                ATTR_SUPPLY_DEVICES: [dev_1.id],
                ATTR_EXTRACT_DEVICES: [dev_2.id],
                ATTR_AIRFLOW: 40,
            },
            blocking=True,
            context=regular_ctx,
        )
        assert mocks["write_unbalanced"].await_count == 2

    async def test_service_schemas_bound_device_lists_and_reject_control_characters(
        self, hass: HomeAssistant
    ) -> None:
        assert await async_setup_component(hass, DOMAIN, {})

        # Oversized device list (> 128) rejected before hitting coordinator.
        with pytest.raises(vol.Invalid):
            await hass.services.async_call(
                DOMAIN,
                SERVICE_SET_CROSS_VENTILATION,
                {
                    ATTR_SUPPLY_DEVICES: [f"dev-{i}" for i in range(129)],
                    ATTR_EXTRACT_DEVICES: ["dev-x"],
                    ATTR_AIRFLOW: 40,
                },
                blocking=True,
            )

        # Oversized or control-char device IDs rejected.
        for bad_id in ("d" * 257, "dev\x00id", "dev\nid"):
            with pytest.raises(vol.Invalid):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_SET_CROSS_VENTILATION,
                    {
                        ATTR_SUPPLY_DEVICES: [bad_id],
                        ATTR_EXTRACT_DEVICES: ["dev-x"],
                        ATTR_AIRFLOW: 40,
                    },
                    blocking=True,
                )

        # Oversized or control-char unit identifier on export_dashboard_config rejected.
        for bad_unit in ("u" * 257, "unit\x00", "unit\r\n"):
            with pytest.raises(vol.Invalid):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_EXPORT_DASHBOARD_CONFIG,
                    {ATTR_UNIT: bad_unit},
                    blocking=True,
                    return_response=True,
                )

    async def test_all_registered_services_match_dynamic_admin_public_policy(
        self,
        hass: HomeAssistant,
        loaded_security_entry: tuple[MockConfigEntry, Any, dict[str, AsyncMock]],
    ) -> None:
        """Every registered Meltem service must be dynamically classified and auth-verified."""

        entry, _coordinator, _mocks = loaded_security_entry
        _admin_ctx, regular_ctx, unknown_ctx, _auto_ctx = await _create_auth_contexts(hass)
        dev_reg = dr.async_get(hass)
        dev_1 = dev_reg.async_get_device_by_identifier(room_identifier("unit_1"), entry.entry_id)
        dev_2 = dev_reg.async_get_device_by_identifier(room_identifier("unit_2"), entry.entry_id)
        assert dev_1 is not None and dev_2 is not None

        registered = set(hass.services.async_services_for_domain(DOMAIN))
        assert registered

        public_service_calls: dict[str, tuple[dict[str, Any], dict[str, Any] | None]] = {
            SERVICE_SET_AIRFLOW: (
                {ATTR_SUPPLY_AIRFLOW: 40, ATTR_EXTRACT_AIRFLOW: 40},
                {"device_id": dev_1.id},
            ),
            SERVICE_SET_CROSS_VENTILATION: (
                {
                    ATTR_SUPPLY_DEVICES: [dev_1.id],
                    ATTR_EXTRACT_DEVICES: [dev_2.id],
                    ATTR_AIRFLOW: 40,
                },
                None,
            ),
        }
        conditional_admin_services: set[str] = {SERVICE_GET_SCHEDULE}
        admin_only_service_calls: dict[str, tuple[dict[str, Any], bool]] = {
            SERVICE_EXPORT_DASHBOARD_CONFIG: ({ATTR_FORMAT: "yaml"}, True),
            SERVICE_RUN_SELF_TEST: ({ATTR_UNIT: "unit_1"}, True),
            SERVICE_CANCEL_SELF_TEST: ({}, True),
            SERVICE_ACKNOWLEDGE_FILTER_CHECK: ({ATTR_UNIT: "unit_1"}, False),
            SERVICE_SYNC_DEVICE_SETTINGS: ({ATTR_UNIT: "unit_1"}, False),
            SERVICE_COPY_DEVICE_SETTINGS: (
                {ATTR_SOURCE_UNIT: "unit_1", ATTR_TARGET_UNITS: ["unit_2"]},
                False,
            ),
            SERVICE_SET_SCHEDULE_POINT: (
                {
                    ATTR_UNIT: "unit_1",
                    ATTR_DAYS: [0],
                    ATTR_HOUR: 7,
                    ATTR_MINUTE: 0,
                    ATTR_MODE: "low",
                },
                False,
            ),
            SERVICE_DELETE_SCHEDULE_POINT: ({ATTR_UNIT: "unit_1", ATTR_SLOT: 0}, False),
            SERVICE_CLEAR_SCHEDULE: ({ATTR_UNIT: "unit_1"}, False),
            SERVICE_COPY_SCHEDULE: (
                {ATTR_SOURCE_UNIT: "unit_1", ATTR_TARGET_UNITS: ["unit_2"]},
                False,
            ),
            SERVICE_REBOOT_GATEWAY: ({}, False),
            SERVICE_SYNC_GATEWAY_TIME_SETTINGS: ({}, False),
        }

        public_set = set(public_service_calls)
        admin_set = set(admin_only_service_calls)
        assert public_set.isdisjoint(admin_set)
        assert public_set.isdisjoint(conditional_admin_services)
        assert admin_set.isdisjoint(conditional_admin_services)
        classified = public_set | conditional_admin_services | admin_set
        assert classified == registered, (
            "Unclassified or removed Meltem services: "
            f"missing={sorted(registered - classified)}, "
            f"extra={sorted(classified - registered)}"
        )

        # Every admin-only service must reject regular and unknown users with Unauthorized.
        for service_name, (payload, return_response) in admin_only_service_calls.items():
            for blocked_ctx in (regular_ctx, unknown_ctx):
                with pytest.raises(Unauthorized):
                    await hass.services.async_call(
                        DOMAIN,
                        service_name,
                        payload,
                        blocking=True,
                        return_response=return_response,
                        context=blocked_ctx,
                    )

        # get_schedule permits cached read (refresh=False) for non-admin, requires admin on refresh.
        cached = await hass.services.async_call(
            DOMAIN,
            SERVICE_GET_SCHEDULE,
            {ATTR_UNIT: "unit_1", ATTR_REFRESH: False},
            blocking=True,
            return_response=True,
            context=regular_ctx,
        )
        assert isinstance(cached, dict) and cached["unit"] == "unit_1"
        for blocked_ctx in (regular_ctx, unknown_ctx):
            with pytest.raises(Unauthorized):
                await hass.services.async_call(
                    DOMAIN,
                    SERVICE_GET_SCHEDULE,
                    {ATTR_UNIT: "unit_1", ATTR_REFRESH: True},
                    blocking=True,
                    return_response=True,
                    context=blocked_ctx,
                )

        # Public day-to-day ventilation services succeed for regular users.
        for service_name, (payload, target) in public_service_calls.items():
            await hass.services.async_call(
                DOMAIN,
                service_name,
                payload,
                target=target,
                blocking=True,
                context=regular_ctx,
            )


class TestPanelSecurityInvariants:
    async def test_static_paths_expose_only_bundle_entry_and_chunks(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        registered: list[StaticPathConfig] = []

        async def _capture(configs: Sequence[StaticPathConfig]) -> None:
            registered.extend(configs)

        monkeypatch.setattr(
            hass,
            "http",
            SimpleNamespace(async_register_static_paths=AsyncMock(side_effect=_capture)),
        )
        await async_register_static_assets(hass)

        assert registered
        bundle_root = frontend_panel._BUNDLE_DIR
        for cfg in registered:
            target = Path(cfg.path)
            assert cfg.url_path in {FRONTEND_STATIC_URL, FRONTEND_CHUNKS_STATIC_URL}
            assert target in {frontend_panel._JS_FILE, frontend_panel._CHUNKS_DIR}
            assert target.is_relative_to(bundle_root)
            assert target != frontend_panel._FRONTEND_DIR

    async def test_sidebar_sync_never_clobbers_or_removes_foreign_panel_or_dashboard(
        self, hass: HomeAssistant
    ) -> None:
        foreign_dashboard = object()
        lovelace_data = SimpleNamespace(dashboards={DASHBOARD_URL_PATH: foreign_dashboard})
        cast(dict[object, object], hass.data)[LOVELACE_DATA] = lovelace_data

        living = RoomConfig(key="slave_2", name="Living", profile="ii_fc", slave=2)
        attach_loaded_entry(hass, rooms=[living], states={"slave_2": RoomState()})

        with (
            patch.object(ha_frontend, "async_panel_exists", return_value=True),
            patch.object(ha_frontend, "async_register_built_in_panel") as register_panel,
            patch.object(ha_frontend, "async_remove_panel") as remove_panel,
        ):
            await async_sync_sidebar_dashboard(hass)
            assert lovelace_data.dashboards[DASHBOARD_URL_PATH] is foreign_dashboard
            register_panel.assert_not_called()

            # Even when removing all Meltem entries, foreign dashboards/panels remain untouched.
            await async_sync_sidebar_dashboard(
                hass,
                removing_entry_id=hass.config_entries.async_entries(DOMAIN)[0].entry_id,
            )
            assert lovelace_data.dashboards[DASHBOARD_URL_PATH] is foreign_dashboard
            remove_panel.assert_not_called()


class TestDiagnosticsRedactionAndRegisterExclusion:
    @pytest.mark.parametrize(
        ("entry_data", "leaked_tokens"),
        [
            pytest.param(
                {
                    CONF_CONNECTION_TYPE: CONNECTION_SERIAL,
                    CONF_PORT: "/dev/serial/by-id/usb-secret-adapter",
                },
                ("/dev/serial/by-id/usb-secret-adapter", "usb-secret-adapter"),
                id="serial-path",
            ),
            pytest.param(
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "meltem-secret.internal",
                    CONF_NETWORK_PORT: 502,
                },
                ("meltem-secret.internal",),
                id="hostname",
            ),
            pytest.param(
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "[2001:db8::abcd]",
                    CONF_NETWORK_PORT: 502,
                },
                ("2001:db8::abcd",),
                id="ipv6-bracketed",
            ),
            pytest.param(
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "bridge-secret.lan.",
                    CONF_NETWORK_PORT: 5020,
                },
                ("bridge-secret.lan",),
                id="hostname-trailing-dot",
            ),
        ],
    )
    async def test_diagnostics_redacts_secrets_across_all_fields(
        self,
        hass: HomeAssistant,
        entry_data: Mapping[str, object],
        leaked_tokens: tuple[str, ...],
    ) -> None:
        raw_secret = leaked_tokens[0]
        setup_code = "R00CAFE"
        room = RoomConfig(
            key="unit_1",
            name=f"Living on {raw_secret} ({setup_code})",
            profile="ii_fc",
            slave=2,
            preview=f"ID 1 | {raw_secret} | {setup_code}",
            app_setup_code=setup_code,
        )
        coordinator = mock_coordinator(
            data={
                "unit_1": RoomState().with_read_health(
                    "flow",
                    ReadHealth(last_error=f"Read error on {raw_secret} for {setup_code}"),
                )
            }
        )
        coordinator.client = create_autospec(MeltemModbusClient, instance=True)
        coordinator.rooms = [room]
        coordinator.state_room_count = 1
        coordinator.last_job_error = MeltemModbusError(f"Job failed on {raw_secret} ({setup_code})")
        coordinator.last_room_errors = {
            "unit_1": RoomReadError(
                f"Room failed on {raw_secret} ({setup_code})",
                datetime(2026, 12, 1, 12, 0, tzinfo=UTC),
            )
        }
        coordinator.next_poll_delay = 0.5
        coordinator.poll_scheduled = True
        coordinator.async_discover_gateway_units.side_effect = MeltemModbusError(
            f"Probe failed on {raw_secret} ({setup_code})"
        )
        coordinator.client.transport_diagnostics.return_value = {
            "consecutive_timeouts": 1,
            "endpoint": f"tcp://{raw_secret}:502",
            CONF_HOST: raw_secret,
        }
        coordinator.write_confirmations = WriteConfirmations()
        coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (40, 40))
        coordinator.write_confirmations.set_status(
            "unit_1",
            "airflow_levels",
            WriteStatus.FAILED,
            error=f"Write failed on {raw_secret} for {setup_code}",
        )

        subentry_payload = unit_subentry_data(
            {
                "key": "unit_1",
                "name": f"Living on {raw_secret} ({setup_code})",
                "slave": 2,
                "profile": "ii_fc",
                "preview": f"Preview {raw_secret} {setup_code}",
                "app_setup_code": setup_code,
            }
        )
        entry = MockConfigEntry(
            domain=DOMAIN,
            title=f"Meltem ({raw_secret}) {setup_code}",
            data=dict(entry_data),
            options=dict(entry_data),
            subentries_data=[subentry_payload],
            source="user",
        )
        entry.add_to_hass(hass)
        entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)

        result = await async_get_config_entry_diagnostics(hass, entry)
        dumped = json.dumps(result, cls=ExtendedJSONEncoder)

        assert setup_code not in dumped
        for token in leaked_tokens:
            assert token not in dumped

    async def test_redacts_resolved_ips_unnormalized_ipv6_idn_and_nested_transport_without_corrupting_metadata(
        self,
        hass: HomeAssistant,
    ) -> None:
        ts = datetime(2026, 12, 29, 9, 15, 0, tzinfo=UTC)
        cases: tuple[tuple[dict[str, object], str, tuple[str, ...]], ...] = (
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "meltem-gw.home.arpa",
                    CONF_NETWORK_PORT: 502,
                },
                (
                    "Connect call failed ('192.168.42.17', 502) and ('2001:db8::50', 502, 0, 0) "
                    "via [2001:db8::50]:502 or 192.168.42.17:502 at 2026-12-29T09:15:00+00:00 "
                    "fw 2.4.1 reg 41100"
                ),
                ("meltem-gw.home.arpa", "192.168.42.17", "2001:db8::50"),
            ),
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "2001:0db8::0001",
                    CONF_NETWORK_PORT: 502,
                },
                (
                    "Failed raw 2001:0db8::0001 compressed 2001:db8::1 expanded "
                    "2001:0db8:0000:0000:0000:0000:0000:0001 at 2026-12-29T09:15:00+00:00 "
                    "fw 2.4.1 reg 41100"
                ),
                (
                    "2001:0db8::0001",
                    "2001:db8::1",
                    "2001:0db8:0000:0000:0000:0000:0000:0001",
                ),
            ),
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "münchen.local",
                    CONF_NETWORK_PORT: 502,
                },
                (
                    "Lost münchen.local and xn--mnchen-3ya.local at 2026-12-29T09:15:00+00:00 "
                    "fw 2.4.1 reg 41100"
                ),
                ("münchen.local", "xn--mnchen-3ya.local"),
            ),
        )

        for idx, (entry_data, error_msg, forbidden) in enumerate(cases):
            room = RoomConfig(key="unit_1", name="Living", profile="ii_fc", slave=2)
            state = RoomState().with_read_health(
                "flow", ReadHealth(last_attempt=ts, last_error=error_msg)
            )
            entry, coord = attach_loaded_entry(
                hass,
                rooms=[room],
                states={"unit_1": state},
                entry_id=f"redaction-entry-{idx}",
                transport_diag=cast(
                    dict[str, float | int | None],
                    {
                        "nested": {
                            "endpoints": [error_msg],
                            forbidden[0]: f"R00CAFE {error_msg}",
                        }
                    },
                ),
            )
            hass.config_entries.async_update_entry(entry, data=entry_data, options=entry_data)
            coord._last_job_error = MeltemModbusError(error_msg)
            coord.room_runtime("unit_1").last_read_error = RoomReadError(error_msg, ts)

            with patch.object(
                coord, "async_discover_gateway_units", new=AsyncMock(return_value=[2])
            ):
                diag = await async_get_config_entry_diagnostics(hass, entry)
            dumped_diag = json.dumps(diag, cls=ExtendedJSONEncoder)
            health = await system_health_info(hass)
            dumped_health = json.dumps(health, cls=ExtendedJSONEncoder)
            data_health = coord.data_health_attributes("unit_1")
            dumped_data_health = json.dumps(data_health, cls=ExtendedJSONEncoder)

            for token in (*forbidden, "R00CAFE"):
                assert token not in dumped_diag
                assert token not in dumped_health
                assert token not in dumped_data_health

            # Timestamps, firmware versions, and register numbers must remain intact.
            flow_last_error = data_health["flow"]["last_error"]
            assert isinstance(flow_last_error, str)
            for preserved in ("2026-12-29T09:15:00+00:00", "fw 2.4.1", "reg 41100"):
                assert preserved in diag["coordinator"]["last_job_error"]
                assert preserved in flow_last_error
                assert preserved in health["last_job_error"]

            await hass.config_entries.async_remove(entry.entry_id)

        # Direct helper check: punycode CONF_HOST also redacts decoded Unicode IDN form,
        # and ordinary version/timestamp strings are left untouched.
        punycode_secrets = connection_secrets(
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "xn--mnchen-3ya.local",
                CONF_NETWORK_PORT: 502,
            }
        )
        assert "münchen.local" in punycode_secrets
        assert "xn--mnchen-3ya.local" in punycode_secrets
        preserved_text = "Timestamp 2026-12-29T09:15:00 firmware 1.2.3.4 register 41100"
        assert redact_error(preserved_text, punycode_secrets) == preserved_text
        assert redact_error("Failed münchen.local", punycode_secrets) == f"Failed {REDACTED}"

    async def test_diagnostics_redacts_surface_temperature_entity_ids(
        self, hass: HomeAssistant
    ) -> None:
        from custom_components.meltem_ventilation.ventilation_concept import (
            CONF_OUTDOOR_TEMPERATURE_ENTITY,
        )

        secret_entity_id = "sensor.private_master_bedroom_north_wall_temp"
        secret_outdoor_id = "sensor.private_garden_north_outdoor_temp"
        room = RoomConfig(key="unit_1", name="Living", profile="ii_fc", slave=2)
        entry, coord = attach_loaded_entry(
            hass,
            rooms=[room],
            states={"unit_1": RoomState()},
            options={
                CONF_SURFACE_TEMPERATURE_ENTITIES: {"unit_1": secret_entity_id},
                CONF_OUTDOOR_TEMPERATURE_ENTITY: secret_outdoor_id,
            },
            entry_id="redaction-surface-entities",
        )
        try:
            with patch.object(
                coord, "async_discover_gateway_units", new=AsyncMock(return_value=[2])
            ):
                diag = await async_get_config_entry_diagnostics(hass, entry)
            dumped = json.dumps(diag, cls=ExtendedJSONEncoder)
            assert secret_entity_id not in dumped
            assert secret_outdoor_id not in dumped
            assert diag["entry"]["options"][CONF_SURFACE_TEMPERATURE_ENTITIES] == REDACTED
            assert diag["entry"]["options"][CONF_OUTDOOR_TEMPERATURE_ENTITY] == REDACTED
            assert diag["coordinator"]["building_physics"]["surface_sensor_count"] == 1
            assert diag["coordinator"]["building_physics"]["outdoor_sensor_configured"] is True

            hass.config_entries.async_update_entry(entry, options={})
            with patch.object(
                coord, "async_discover_gateway_units", new=AsyncMock(return_value=[2])
            ):
                diag_unconfigured = await async_get_config_entry_diagnostics(hass, entry)
            assert (
                diag_unconfigured["coordinator"]["building_physics"]["outdoor_sensor_configured"]
                is False
            )
        finally:
            await hass.config_entries.async_remove(entry.entry_id)

    async def test_warning_logs_use_room_key_and_never_embed_room_name_setup_code(
        self,
        hass: HomeAssistant,
        caplog: pytest.LogCaptureFixture,
    ) -> None:
        setup_code = "R00BEEF"
        secret_name = f"Meltem {setup_code}"
        room = RoomConfig(
            key="unit_1",
            name=secret_name,
            profile="ii_fc",
            slave=2,
            app_setup_code=setup_code,
        )
        coordinator, client = build_coordinator(hass, room)
        try:
            # 1) Write failure warning in write_controller.py
            coordinator.data = {"unit_1": RoomState(operation_mode="manual")}
            caplog.clear()
            with (
                caplog.at_level(logging.WARNING),
                patch.object(
                    client, "write_level", new=AsyncMock(side_effect=MeltemModbusError("timeout"))
                ),
                pytest.raises(HomeAssistantError),
            ):
                await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 60)

            assert caplog.records
            assert any("unit_1" in rec.message for rec in caplog.records)
            assert all(setup_code not in rec.message for rec in caplog.records)
            assert all(secret_name not in rec.message for rec in caplog.records)

            # 2) Unknown-mode fallback warning in write_controller.py
            coordinator.data = {"unit_1": RoomState(operation_mode=None)}
            caplog.clear()
            with (
                caplog.at_level(logging.WARNING),
                patch.object(client, "write_level", new=AsyncMock()),
            ):
                await coordinator.async_set_direction_level("unit_1", DIRECTION_SUPPLY, 50)

            assert any("unit_1" in rec.message for rec in caplog.records)
            assert all(setup_code not in rec.message for rec in caplog.records)
            assert all(secret_name not in rec.message for rec in caplog.records)
        finally:
            await coordinator.async_shutdown()

        # 3) Staged-mode-register warning in modbus_client.py
        link = MockModbusConnection()
        modbus_client = MeltemModbusClient(link.for_unit, port="/dev/ttyUSB0")
        modbus_client._staged_mode_registers[room.slave] = frozenset({"extract_target_level"})
        caplog.clear()
        with caplog.at_level(logging.WARNING):
            await modbus_client._write_mode_registers(room, "set_mode", ("mode", 3))

        assert any(
            "left staged by an interrupted command" in rec.message and "unit_1" in rec.message
            for rec in caplog.records
        )
        assert all(setup_code not in rec.message for rec in caplog.records)
        assert all(secret_name not in rec.message for rec in caplog.records)

    async def test_gateway_never_reads_cloud_or_credential_registers_41030_to_41098(
        self,
    ) -> None:
        link = MockModbusConnection()
        link.for_unit(1).holding.update(
            {
                40002: [0xC848, 0x0001, 65332, 0x006B],
                40009: [2023, (18 << 8) | 10],
                40011: [0x4252, 0x4447, 0x2D30, 0x3245, 0x4D32, 0x3300, 0, 0, 0, 0],
                41012: [0x0011, 0x2233, 0x4455],
                41015: [0x5678, 0x6700, 0x6488, 0x6700, 1000, 0, 4, 60],
                42100: [5, 4, 0, 0, 0, 0],
                43900: 0,
                43901: 2,
                43902: [2, 3],
            }
        )
        gateway = MeltemGateway(link.for_unit(1))

        # Dynamically verify every declared Component attribute on MeltemGateway
        # (public and private) avoids 41030..41098.
        components = [
            (attr, obj) for attr, obj in vars(gateway).items() if isinstance(obj, Component)
        ]
        assert len(components) >= 10
        for attr, component in components:
            assert component.register_ranges is not None, attr
            base_offset = getattr(component, "_base_offset", 0)
            for start, end in component.register_ranges:
                addresses = set(range(start + base_offset, end + base_offset + 1))
                assert addresses.isdisjoint(_CLOUD_CREDENTIAL_REGISTERS), attr

        # Verify every gateway read method avoids 41030..41098 at runtime.
        recorded_addresses: set[int] = set()
        unit = link.for_unit(1)
        original_read_holding = unit.read_holding_registers

        async def _recording_read_holding(address: int, count: int) -> list[int]:
            recorded_addresses.update(range(address, address + count))
            return await original_read_holding(address, count)

        with patch.object(unit, "read_holding_registers", side_effect=_recording_read_holding):
            await gateway.async_read_identity()
            await gateway.async_read_mac()
            await gateway.async_read_uptime()
            await gateway.async_read_utc_clock()
            await gateway.async_read_clock_status()
            await gateway.async_read_binding_status()
            count = await gateway.async_read_node_count()
            await gateway.async_read_node_addresses(count)
            await gateway.async_read_rf_statistics()

        assert recorded_addresses
        assert recorded_addresses.isdisjoint(_CLOUD_CREDENTIAL_REGISTERS)

    async def test_policy_unit_blocks_forbidden_slave_1_reads_and_writes(self) -> None:
        link = MockModbusConnection()
        raw_unit = link.for_unit(1)
        policy = TransportPolicy(
            disconnect_after_timeouts=3,
            link_quiet_seconds=10.0,
            connection_retry_delay=5.0,
        )
        unit = PolicyUnit(raw_unit, 1, policy)

        # Any read overlapping 41030..41098 is blocked before touching the bus.
        for addr, count in (
            (41030, 1),
            (41098, 1),
            (41028, 3),
            (41095, 10),
            (41020, 90),
        ):
            with pytest.raises(ValueError, match="forbidden gateway register range"):
                await unit.read_holding_registers(addr, count)
        assert raw_unit.read_events == []

        # Non-allowlisted single-register writes on slave 1 are blocked.
        for addr, val in (
            (41015, 1),
            (41030, 0),
            (41100, 1),
            (43900, 0),
            (43901, 1),
        ):
            with pytest.raises(ValueError, match="not allowed"):
                await unit.write_register(addr, val)

        # Factory reset (56789), booleans, and any non-12345 code on 41107 are blocked.
        for bad_reset in (56789, 0, 1, 12344, 12346, True, False):
            with pytest.raises(ValueError, match="soft-reboot code"):
                await unit.write_register(41107, bad_reset)

        # Multi-register writes (FC 0x10) touching 41107 or non-allowlisted registers are blocked.
        with pytest.raises(ValueError, match="gateway reset register"):
            await unit.write_registers(41107, [12345])
        with pytest.raises(ValueError, match="gateway reset register"):
            await unit.write_registers(41106, [0, 12345])
        with pytest.raises(ValueError, match="not allowed"):
            await unit.write_registers(41015, [1, 2])
        with pytest.raises(ValueError, match="Empty multi-register write"):
            await unit.write_registers(43000, [])

        # Confirm zero Modbus frames were ever transmitted on the underlying link.
        assert raw_unit.read_events == []
        assert policy.answered_requests == 0


class TestFrontendRenderingSecurityGuard:
    def test_frontend_source_has_no_raw_html_or_dynamic_eval_sinks(self) -> None:
        assert _FRONTEND_SRC_DIR.is_dir()
        scanned = 0
        violations: list[str] = []

        for dirpath, dirnames, filenames in _FRONTEND_SRC_DIR.walk(follow_symlinks=False):
            dirnames[:] = sorted(
                name
                for name in dirnames
                if (dirpath / name) != _FRONTEND_GENERATED_DIR and not (dirpath / name).is_symlink()
            )
            for filename in sorted(filenames):
                path = dirpath / filename
                if path.suffix not in _FRONTEND_SOURCE_EXTS or path.is_symlink():
                    continue
                scanned += 1
                text = path.read_text(encoding="utf-8")
                rel = path.relative_to(REPO_ROOT).as_posix()
                for sink_name, pattern in _FORBIDDEN_DOM_SINKS:
                    for match in pattern.finditer(text):
                        line_no = text.count("\n", 0, match.start()) + 1
                        violations.append(f"{rel}:{line_no} [{sink_name}]")

        assert scanned > 20
        assert not violations, "Forbidden DOM/script sinks found:\n" + "\n".join(violations)

    def test_frontend_source_has_no_unsanitized_payload_href_bindings(self) -> None:
        raw_payload_href = re.compile(r"\bhref\s*=\s*\$\{\s*(?:payload|data)\.")
        violations: list[str] = []

        for dirpath, dirnames, filenames in _FRONTEND_SRC_DIR.walk(follow_symlinks=False):
            dirnames[:] = sorted(
                name
                for name in dirnames
                if (dirpath / name) != _FRONTEND_GENERATED_DIR and not (dirpath / name).is_symlink()
            )
            for filename in sorted(filenames):
                path = dirpath / filename
                if path.suffix not in _FRONTEND_SOURCE_EXTS or path.is_symlink():
                    continue
                text = path.read_text(encoding="utf-8")
                rel = path.relative_to(REPO_ROOT).as_posix()
                for match in raw_payload_href.finditer(text):
                    line_no = text.count("\n", 0, match.start()) + 1
                    violations.append(f"{rel}:{line_no}")

        assert not violations, "Unsanitized payload href bindings found:\n" + "\n".join(violations)
