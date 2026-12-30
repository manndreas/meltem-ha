"""Tests for the diagnostics and system health helpers."""

from __future__ import annotations

import asyncio
import json
from collections.abc import AsyncIterator, Mapping, Sequence
from contextlib import asynccontextmanager
from copy import deepcopy
from dataclasses import dataclass, field, replace
from datetime import UTC, datetime, timedelta
from types import MappingProxyType
from unittest.mock import MagicMock, create_autospec

import pytest
from homeassistant.components.diagnostics import REDACTED
from homeassistant.components.system_health import SystemHealthRegistration
from homeassistant.config_entries import ConfigEntryState, ConfigSubentryData
from homeassistant.core import HomeAssistant
from homeassistant.helpers.json import ExtendedJSONEncoder, JSONEncoder
from modbus_connection.mock import MockModbusConnection
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_NETWORK_PORT,
    CONF_PORT,
    CONF_ROOMS,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DOMAIN,
    WriteStatus,
)
from custom_components.meltem_ventilation.coordinator import MeltemDataUpdateCoordinator
from custom_components.meltem_ventilation.cumulative_diagnostics import CumulativeDiagnostics
from custom_components.meltem_ventilation.diagnostics import (
    _dataclass_to_dict,
    _expand_endpoint_variants,
    _sanitize_value,
    async_get_config_entry_diagnostics,
    connection_secret,
    connection_secrets,
    redact_error,
    redact_port,
)
from custom_components.meltem_ventilation.modbus_client import MeltemModbusClient
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    MeltemRuntimeData,
    ReadHealth,
    RoomConfig,
    RoomReadError,
    RoomState,
    ScheduleSwitchPoint,
)
from custom_components.meltem_ventilation.system_health import (
    async_register,
    system_health_info,
)
from custom_components.meltem_ventilation.units import unit_subentry_data
from tests._paths import REPO_ROOT

from .common import mock_coordinator

_STRINGS = REPO_ROOT / "custom_components" / "meltem_ventilation" / "strings.json"
_SECRET = "secret-device"
_PORT = f"/dev/serial/by-id/{_SECRET}"

_ROOM = RoomConfig(
    key="unit_1",
    name="Unit 1",
    profile="ii_fc",
    slave=2,
    preview="ID 42 | CO2",
    supported_entity_keys=frozenset({"supply_level", "extract_level"}),
)


def _coordinator() -> MagicMock:
    coordinator = mock_coordinator(data={"unit_1": RoomState(target_level=40)})
    coordinator.client = create_autospec(MeltemModbusClient, instance=True)
    coordinator.rooms = [_ROOM]
    coordinator.state_room_count = 1
    coordinator.last_job_error = None
    coordinator.last_room_errors = {}
    coordinator.next_poll_delay = 0.25
    coordinator.poll_scheduled = True
    coordinator.data_health_attributes.return_value = {}
    coordinator.async_discover_gateway_units.return_value = [2, 3]
    coordinator.client.transport_diagnostics.return_value = {
        "consecutive_timeouts": 0,
        "link_recycles": 1,
        "seconds_since_any_answer": 2.5,
    }
    return coordinator


def _entry(
    hass: HomeAssistant,
    *,
    with_runtime: bool = True,
    loaded: bool = False,
    title: str = "Meltem",
    data: Mapping[str, object] | None = None,
    options: Mapping[str, object] | None = None,
    version: int = 1,
    subentries_data: Sequence[ConfigSubentryData] | None = None,
    coordinator: MagicMock | MeltemDataUpdateCoordinator | None = None,
) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=DOMAIN,
        title=title,
        data=(
            {CONF_PORT: _PORT, CONF_ROOMS: [{"key": "unit_1", "slave": 2}]}
            if data is None
            else dict(data)
        ),
        options={CONF_PORT: _PORT} if (options is None and data is None) else dict(options or {}),
        subentries_data=subentries_data,
        version=version,
        source="user",
    )
    entry.add_to_hass(hass)
    if coordinator is not None:
        entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
    elif with_runtime:
        entry.runtime_data = MeltemRuntimeData(coordinator=_coordinator())
    if loaded:
        entry.mock_state(hass, ConfigEntryState.LOADED)
    return entry


def _loaded_coordinator(hass: HomeAssistant) -> MagicMock:
    coordinator: MagicMock = _entry(hass, loaded=True).runtime_data.coordinator
    return coordinator


@asynccontextmanager
async def _real_coordinator_entry(
    hass: HomeAssistant,
    link: MockModbusConnection,
) -> AsyncIterator[tuple[MockConfigEntry, MeltemDataUpdateCoordinator, MeltemModbusClient]]:
    """Yield a config entry backed by a real coordinator and in-memory Modbus link."""

    link.for_unit(1).holding.update({43901: 1, 43902: [2]})
    client = MeltemModbusClient(link.for_unit, port=_PORT)
    entry = _entry(hass, with_runtime=False)
    coordinator = MeltemDataUpdateCoordinator(
        hass,
        config_entry=entry,
        client=client,
        rooms=[_ROOM],
        max_requests_per_second=10.0,
    )
    entry.runtime_data = MeltemRuntimeData(coordinator=coordinator)
    try:
        yield entry, coordinator, client
    finally:
        try:
            await coordinator.async_shutdown()
        finally:
            client.shutdown()


def _dump(diagnostics: Mapping[str, object]) -> str:
    return json.dumps(diagnostics, cls=ExtendedJSONEncoder)


class TestDiagnostics:
    @pytest.mark.parametrize("with_runtime", [False, True])
    async def test_setup_code_in_new_unit_name_is_redacted(
        self, hass: HomeAssistant, with_runtime: bool
    ) -> None:
        name = "Meltem M-WRG-II (R00AB12)"
        coordinator = None
        if with_runtime:
            coordinator = _coordinator()
            coordinator.rooms = [
                replace(_ROOM, name=name, name_is_device_name=True, app_setup_code="R00AB12")
            ]
        entry = _entry(
            hass,
            with_runtime=with_runtime,
            data={CONF_PORT: _PORT},
            subentries_data=[
                unit_subentry_data(
                    {
                        "key": "slave_2",
                        "name": name,
                        "name_is_device_name": True,
                        "slave": 2,
                        "profile": "ii_fc",
                        "app_setup_code": "R00AB12",
                    }
                )
            ],
            coordinator=coordinator,
        )

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert "R00AB12" not in _dump(result)
        unit = result["entry"]["units"][0]
        assert unit["title"] == f"Meltem M-WRG-II ({REDACTED})"
        assert unit["data"]["app_setup_code"] == REDACTED
        if with_runtime:
            assert result["coordinator"]["rooms"][0]["name"] == f"Meltem M-WRG-II ({REDACTED})"
            assert result["coordinator"]["rooms"][0]["app_setup_code"] == REDACTED
        subentry = next(iter(entry.subentries.values()))
        assert subentry.title == name
        assert subentry.data["app_setup_code"] == "R00AB12"

    @pytest.mark.parametrize("fresh", [True, False])
    async def test_raw_mode_registers_report_freshness_without_normalizing(
        self, hass: HomeAssistant, fresh: bool
    ) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        read_at = datetime.now(UTC)
        coordinator.safe_data = {
            "unit_1": RoomState(mode_status_raw=(2, 176, 0)).with_read_health(
                "flow_control",
                ReadHealth(
                    last_attempt=read_at if fresh else read_at + timedelta(seconds=1),
                    last_successful_read=read_at,
                    consecutive_failures=0 if fresh else 1,
                    last_error=None if fresh else "read failed",
                ),
            )
        }

        result = await async_get_config_entry_diagnostics(hass, entry)
        raw = result["coordinator"]["room_states"]["unit_1"]["mode_status_raw"]
        assert raw == {"41100": 2, "41101": 176, "41102": 0, "fresh": fresh}

    async def test_raw_mode_registers_are_unknown_before_any_read(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        result = await async_get_config_entry_diagnostics(hass, entry)
        assert result["coordinator"]["room_states"]["unit_1"]["mode_status_raw"] is None

    def test_raw_mode_registers_alone_do_not_make_a_room_available(self) -> None:
        assert not RoomState(mode_status_raw=(2, 80, 0)).has_data

    @pytest.mark.parametrize("with_runtime", [False, True])
    @pytest.mark.parametrize(
        ("connection_type", "network_port"),
        [(CONNECTION_RTU_OVER_TCP, 5020), (CONNECTION_MODBUS_TCP, 502)],
    )
    async def test_network_host_is_redacted(
        self,
        hass: HomeAssistant,
        with_runtime: bool,
        connection_type: str,
        network_port: int,
    ) -> None:
        entry = _entry(
            hass,
            with_runtime=with_runtime,
            data={
                CONF_CONNECTION_TYPE: connection_type,
                CONF_HOST: "private-bridge.local",
                CONF_NETWORK_PORT: network_port,
            },
        )
        if with_runtime:
            coordinator = entry.runtime_data.coordinator
            coordinator.last_job_error = MeltemModbusError(
                f"socket://private-bridge.local:{network_port}"
            )
            coordinator.async_discover_gateway_units.side_effect = MeltemModbusError(
                "private-bridge.local is unavailable"
            )
            coordinator.last_room_errors = {
                "unit_1": RoomReadError(
                    "private-bridge.local failed", datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
                )
            }
            coordinator.safe_data = {
                "unit_1": RoomState().with_read_health(
                    "flow", ReadHealth(last_error="private-bridge.local failed")
                )
            }
        result = await async_get_config_entry_diagnostics(hass, entry)
        assert "private-bridge.local" not in _dump(result)
        assert result["entry"]["data"][CONF_HOST] == REDACTED
        if with_runtime:
            diagnostics = result["coordinator"]
            assert diagnostics["last_job_error"] == f"socket://{REDACTED}:{network_port}"
            assert diagnostics["gateway_probe_error"] == (
                f"MeltemModbusError: {REDACTED} is unavailable"
            )
            assert diagnostics["last_room_errors"]["unit_1"]["error"] == f"{REDACTED} failed"
            assert (
                diagnostics["room_states"]["unit_1"]["group_read_health"][0][1]["last_error"]
                == f"{REDACTED} failed"
            )

    async def test_short_network_host_redaction_keeps_unrelated_words(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(
            hass,
            loaded=True,
            data={
                CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                CONF_HOST: "io",
                CONF_NETWORK_PORT: 5020,
            },
        )
        coordinator = entry.runtime_data.coordinator
        coordinator.last_job_error = MeltemModbusError(
            "ConnectionError on rtu-over-tcp://io:5020 during radio check"
        )

        result = await async_get_config_entry_diagnostics(hass, entry)
        info = await system_health_info(hass)

        expected = f"ConnectionError on rtu-over-tcp://{REDACTED}:5020 during radio check"
        assert result["coordinator"]["last_job_error"] == expected
        assert info["last_job_error"] == expected

    async def test_write_confirmations_and_read_health_redact_endpoints_and_setup_codes(
        self, hass: HomeAssistant, link: MockModbusConnection
    ) -> None:
        async with _real_coordinator_entry(hass, link) as (entry, coordinator, _client):
            coordinator.data = {
                "unit_1": RoomState(target_level=40).with_read_health(
                    "flow_control", ReadHealth(last_error=f"Lost {_PORT} for R00AB12")
                )
            }
            coordinator.write_confirmations.record_pending("unit_1", "airflow_levels", (50, 50))
            coordinator.write_confirmations.set_status(
                "unit_1",
                "airflow_levels",
                WriteStatus.FAILED,
                error=f"Write to {_PORT} for R00CD34 failed",
            )

            health_attrs = coordinator.data_health_attributes("unit_1")
            diagnostics = await async_get_config_entry_diagnostics(hass, entry)

        assert health_attrs["flow_control"]["last_error"] == f"Lost {REDACTED} for {REDACTED}"
        write_health = health_attrs["writes"]["airflow_levels"]
        assert isinstance(write_health, dict)
        assert write_health["last_error"] == f"Write to {REDACTED} for {REDACTED} failed"
        assert diagnostics["coordinator"]["gateway_units"] == [2]
        assert (
            diagnostics["coordinator"]["room_states"]["unit_1"]["group_read_health"][0][1][
                "last_error"
            ]
            == f"Lost {REDACTED} for {REDACTED}"
        )
        assert (
            diagnostics["coordinator"]["write_confirmations"]["unit_1"]["airflow_levels"][
                "last_error"
            ]
            == f"Write to {REDACTED} for {REDACTED} failed"
        )
        assert _SECRET not in _dump(diagnostics)
        assert "R00AB12" not in _dump(diagnostics)
        assert "R00CD34" not in _dump(diagnostics)

    async def test_device_config_snapshot_is_json_safe_sorted_and_redacted(
        self, hass: HomeAssistant, link: MockModbusConnection
    ) -> None:
        async with _real_coordinator_entry(hass, link) as (entry, coordinator, _client):
            store = coordinator.device_config.store
            store.set_tag("unit_1", "intensive_airflow", 85, debounce=False)
            store.set_schedule(
                "unit_1",
                [ScheduleSwitchPoint(slot=0, day_of_week=0, hour=7, minute=0, mode="medium")],
                debounce=False,
            )
            coordinator.device_config.mark_tag_unsupported("unit_1", "standby_close_flaps")
            coordinator.device_config.mark_tag_unsupported("unit_1", "filter_buzzer_enabled")
            coordinator.device_config._last_errors["unit_1"] = (
                f"Tag read failed on {_PORT} for R00AB12"
            )

            diagnostics = await async_get_config_entry_diagnostics(hass, entry)

        device_config = diagnostics["coordinator"]["device_config"]
        assert isinstance(device_config, dict)
        unit_diag = device_config["unit_1"]
        assert unit_diag["tags"] == {"intensive_airflow": 85}
        assert unit_diag["schedule_count"] == 1
        assert unit_diag["schedule_synced_at"] is not None
        assert unit_diag["unsupported_tags"] == ["filter_buzzer_enabled", "standby_close_flaps"]
        assert unit_diag["last_error"] == f"Tag read failed on {REDACTED} for {REDACTED}"
        dumped = _dump(diagnostics)
        assert _SECRET not in dumped
        assert "R00AB12" not in dumped
        assert "monotonic" not in dumped

    @pytest.mark.parametrize("with_runtime", [False, True])
    async def test_setup_codes_are_redacted_everywhere_without_mutating_sources(
        self, hass: HomeAssistant, with_runtime: bool
    ) -> None:
        entry = _entry(
            hass,
            with_runtime=with_runtime,
            data={
                CONF_PORT: _PORT,
                CONF_ROOMS: [
                    {
                        "key": "unit_1",
                        "slave": 2,
                        "app_setup_code": "R00AB12",
                        "preview": "R-Code R00AB12 | ID 42",
                    },
                    {
                        "key": "unit_2",
                        "app_setup_code": None,
                        "preview": "R-Code R000123 | ID 43",
                    },
                ],
            },
        )
        original_data = deepcopy(dict(entry.data))
        if with_runtime:
            coordinator = entry.runtime_data.coordinator
            room = replace(_ROOM, app_setup_code="R00AB12", preview="R-Code R00AB12 | ID 42")
            coordinator.rooms = [room]
            coordinator.last_job_error = MeltemModbusError("Read R000456 failed")
            coordinator.async_discover_gateway_units.side_effect = MeltemModbusError(
                "Probe R000789 failed"
            )
            coordinator.safe_data = {
                "unit_1": RoomState().with_read_health(
                    "flow", ReadHealth(last_error="Read R000ABC failed")
                )
            }
            coordinator.client.transport_diagnostics.return_value = {
                "error": "R000DEF failed",
                "detail": "embeddedR000BADsuffix",
                "app_setup_code": "not-a-formatted-code",
            }

        result = await async_get_config_entry_diagnostics(hass, entry)
        rendered = _dump(result)

        for secret in ("R00AB12", "R000123", "R000456", "R000789", "R000ABC", "R000DEF", "R000BAD"):
            assert secret not in rendered
        assert "not-a-formatted-code" not in rendered
        assert result["entry"]["data"][CONF_ROOMS][0]["app_setup_code"] == REDACTED
        assert result["entry"]["data"][CONF_ROOMS][0]["preview"] == f"R-Code {REDACTED} | ID 42"
        assert result["entry"]["data"][CONF_ROOMS][1]["app_setup_code"] is None
        assert result["entry"]["data"][CONF_ROOMS][1]["preview"] == f"R-Code {REDACTED} | ID 43"
        assert dict(entry.data) == original_data
        if with_runtime:
            coordinator = entry.runtime_data.coordinator
            diagnostics = result["coordinator"]
            assert diagnostics["last_job_error"] == f"Read {REDACTED} failed"
            assert diagnostics["gateway_probe_error"] == (
                f"MeltemModbusError: Probe {REDACTED} failed"
            )
            assert (
                diagnostics["room_states"]["unit_1"]["group_read_health"][0][1]["last_error"]
                == f"Read {REDACTED} failed"
            )
            assert diagnostics["transport"] == {
                "error": f"{REDACTED} failed",
                "detail": f"embedded{REDACTED}suffix",
                "app_setup_code": REDACTED,
            }
            assert coordinator.rooms == [
                replace(_ROOM, app_setup_code="R00AB12", preview="R-Code R00AB12 | ID 42")
            ]
            assert coordinator.rooms[0].app_setup_code == "R00AB12"
            assert coordinator.last_job_error.args == ("Read R000456 failed",)

    @pytest.mark.parametrize(
        ("message", "expected"),
        [
            ("ReadBack failed", "ReadBack failed"),
            ("Read0001 refused", "Read0001 refused"),
            ("Rfaceb00c", "Rfaceb00c"),
            ("code r00ab12 seen", f"code {REDACTED} seen"),
            ("code R00ab12 seen", f"code {REDACTED} seen"),
            ("embeddedR000BADsuffix", f"embedded{REDACTED}suffix"),
        ],
    )
    async def test_setup_code_redaction_keeps_ordinary_words(
        self, hass: HomeAssistant, message: str, expected: str
    ) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        coordinator.last_job_error = MeltemModbusError(message)

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert result["coordinator"]["last_job_error"] == expected

    async def test_serial_port_is_redacted_everywhere(self, hass: HomeAssistant) -> None:
        """The diagnostics download is attached to public issues."""
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        coordinator.async_discover_gateway_units.side_effect = MeltemModbusError(
            f"Probe failed at {_PORT}"
        )
        coordinator.last_job_error = MeltemModbusError(f"Job failed at {_PORT}")
        coordinator.last_room_errors = {
            "unit_1": RoomReadError(
                f"Read failed at {_PORT}", datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
            )
        }
        coordinator.safe_data = {
            "unit_1": RoomState().with_read_health(
                "flow", ReadHealth(last_error=f"Read failed at {_PORT}")
            )
        }

        result = await async_get_config_entry_diagnostics(hass, entry)
        diagnostics = result["coordinator"]

        assert _SECRET not in _dump(result)
        assert result["entry"]["data"][CONF_PORT] == REDACTED
        assert result["entry"]["options"][CONF_PORT] == REDACTED
        assert diagnostics["gateway_probe_error"] == (
            f"MeltemModbusError: Probe failed at {REDACTED}"
        )
        assert diagnostics["last_job_error"] == f"Job failed at {REDACTED}"
        assert diagnostics["last_room_errors"] == {
            "unit_1": {"error": f"Read failed at {REDACTED}", "at": "2026-11-02T12:00:00+00:00"}
        }
        assert (
            diagnostics["room_states"]["unit_1"]["group_read_health"][0][1]["last_error"]
            == f"Read failed at {REDACTED}"
        )
        assert "last_read_job" not in diagnostics["room_states"]["unit_1"]

    async def test_result_is_json_serialisable(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        read_at = datetime(2026, 10, 29, 10, 0, tzinfo=UTC)
        coordinator.next_poll_delay = 15.0
        coordinator.safe_data = {
            "unit_1": RoomState(
                supply_air_flow=40,
                extract_air_flow=35,
                operation_mode="manual",
                target_level=40,
            ).with_read_health(
                "flow",
                ReadHealth(
                    last_attempt=read_at,
                    last_successful_read=read_at,
                    consecutive_failures=1,
                    last_error="temporary failure",
                    last_success_monotonic=1234.5,
                ),
            )
        }

        result = await async_get_config_entry_diagnostics(hass, entry)
        # Unlike ExtendedJSONEncoder, this fails on an unsupported object
        # instead of silently turning it into an opaque repr marker.
        reloaded = json.loads(json.dumps(result, cls=JSONEncoder, allow_nan=False))

        assert reloaded == json.loads(_dump(result))
        assert reloaded["entry"]["data"][CONF_PORT] == REDACTED
        assert reloaded["coordinator"]["next_poll_delay_seconds"] == 15
        assert reloaded["coordinator"]["poll_scheduled"] is True
        assert reloaded["coordinator"]["gateway_units"] == [2, 3]
        assert reloaded["coordinator"]["rooms"][0]["supported_entity_keys"] == [
            "extract_level",
            "supply_level",
        ]
        state = reloaded["coordinator"]["room_states"]["unit_1"]
        assert state["supply_air_flow"] == 40
        assert state["extract_air_flow"] == 35
        assert state["operation_mode"] == "manual"
        assert state["target_level"] == 40
        assert state["group_read_health"] == [
            [
                "flow",
                {
                    "last_attempt": "2026-10-29T10:00:00+00:00",
                    "last_successful_read": "2026-10-29T10:00:00+00:00",
                    "consecutive_failures": 1,
                    "last_error": "temporary failure",
                    "last_error_timed_out": False,
                },
            ]
        ]
        assert "last_read_job" not in state

    async def test_reports_gateway_units(self, hass: HomeAssistant) -> None:
        result = await async_get_config_entry_diagnostics(hass, _entry(hass))
        diagnostics = result["coordinator"]

        assert diagnostics["gateway_units"] == [2, 3]
        assert diagnostics["gateway_probe_error"] is None
        assert diagnostics["next_poll_delay_seconds"] == 0.25
        assert diagnostics["transport"]["link_recycles"] == 1

    async def test_reports_cumulative_diagnostics(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        cumulative = await CumulativeDiagnostics.async_create(hass, entry.entry_id)
        try:
            cumulative.record_request("no_answer")
            cumulative.record_link_recycle()
            cumulative.record_read_failure("unit_1", "flow")
            cumulative.record_write_issue("unit_1", "airflow_levels", "mismatch")
            coordinator.cumulative_diagnostics = cumulative

            result = await async_get_config_entry_diagnostics(hass, entry)

            assert result["coordinator"]["cumulative_diagnostics"] == {
                "period_started_at": cumulative.period_started_at,
                "transport": {
                    "request_attempts": 1,
                    "request_failures": 1,
                    "request_failures_by_category": {
                        "no_answer": 1,
                        "modbus_exception": 0,
                        "other": 0,
                    },
                    "successful_attempts": 0,
                    "link_recycles": 1,
                },
                "read_failures": {"unit_1": {"flow": 1}},
                "write_issues": {"unit_1": {"readback_mismatch": {"airflow_levels": 1}}},
            }
        finally:
            cumulative.close()
            await cumulative.async_flush()

    async def test_reports_a_failing_gateway_probe(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)
        entry.runtime_data.coordinator.async_discover_gateway_units.side_effect = MeltemModbusError(
            "boom"
        )

        result = await async_get_config_entry_diagnostics(hass, entry)
        diagnostics = result["coordinator"]

        assert diagnostics["gateway_units"] is None
        assert diagnostics["gateway_probe_error"] == "MeltemModbusError: boom"

    async def test_lists_unavailable_rooms(self, hass: HomeAssistant) -> None:
        entry = _entry(hass)
        entry.runtime_data.coordinator.room_available.return_value = False

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert result["coordinator"]["unavailable_rooms"] == ["unit_1"]

    async def test_captures_transport_counters_before_discovery_probe(
        self, hass: HomeAssistant, link: MockModbusConnection
    ) -> None:
        async with _real_coordinator_entry(hass, link) as (entry, coordinator, client):
            client._policy._consecutive_timeouts = 2
            coordinator._last_job_error = MeltemModbusError(f"Job failed at {_PORT}")

            result = await async_get_config_entry_diagnostics(hass, entry)

            assert result["coordinator"]["gateway_units"] == [2]
            assert result["coordinator"]["transport"]["consecutive_timeouts"] == 2
            assert client.transport_diagnostics()["consecutive_timeouts"] == 0
            assert result["coordinator"]["last_job_error"] == f"Job failed at {REDACTED}"

    async def test_survives_an_entry_without_runtime_data(
        self,
        hass: HomeAssistant,
    ) -> None:
        entry = _entry(hass, with_runtime=False)

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert result["coordinator"] is None
        assert result["entry"]["data"][CONF_PORT] == REDACTED

    @pytest.mark.parametrize(
        ("data", "message", "expected"),
        [
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "private-bridge.local",
                    CONF_NETWORK_PORT: 5020,
                },
                "Cannot connect to Private-Bridge.LOCAL:5020",
                f"Cannot connect to {REDACTED}:5020",
            ),
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                    CONF_HOST: "2001:db8::1a",
                    CONF_NETWORK_PORT: 502,
                },
                "Failed to reach [2001:DB8::1A]:502",
                f"Failed to reach [{REDACTED}]:502",
            ),
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "private-bridge.local.",
                    CONF_NETWORK_PORT: 5020,
                },
                "socket://private-bridge.local.:5020 failed for private-bridge.local and private-bridge.localhost",
                f"socket://{REDACTED}:5020 failed for {REDACTED} and private-bridge.localhost",
            ),
            (
                {CONF_PORT: "COM3"},
                "could not open port 'com3'",
                f"could not open port '{REDACTED}'",
            ),
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "private-bridge.local",
                },
                "socket://private-bridge.local:5020 refused",
                f"socket://{REDACTED}:5020 refused",
            ),
            (
                {CONF_PORT: "socket://legacy-bridge.local:5020"},
                "Lost socket://legacy-bridge.local:5020",
                f"Lost {REDACTED}",
            ),
        ],
    )
    async def test_redacts_case_ipv6_trailing_dot_and_malformed_entry_secrets(
        self,
        hass: HomeAssistant,
        data: Mapping[str, object],
        message: str,
        expected: str,
    ) -> None:
        entry = _entry(hass, loaded=True, data=data)
        entry.runtime_data.coordinator.last_job_error = MeltemModbusError(message)

        result = await async_get_config_entry_diagnostics(hass, entry)
        info = await system_health_info(hass)

        assert result["coordinator"]["last_job_error"] == expected
        assert info["last_job_error"] == expected

    @pytest.mark.parametrize("with_runtime", [False, True])
    async def test_entry_title_redacts_connection_secret(
        self, hass: HomeAssistant, with_runtime: bool
    ) -> None:
        title = f"Meltem ({_PORT})"
        entry = _entry(hass, with_runtime=with_runtime, title=title)

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert _SECRET not in _dump(result)
        assert result["entry"]["title"] == f"Meltem ({REDACTED})"
        assert entry.title == title

    async def test_snapshots_coordinator_state_before_discovery_probe(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        coordinator.last_update_success = True
        coordinator.last_job_error = None
        coordinator.safe_data = {"unit_1": RoomState(target_level=40)}

        async def _discover_with_concurrent_mutation() -> list[int]:
            coordinator.last_update_success = False
            coordinator.last_job_error = MeltemModbusError("concurrent poll error")
            coordinator.safe_data = {"unit_1": RoomState(target_level=90)}
            return [2]

        coordinator.async_discover_gateway_units.side_effect = _discover_with_concurrent_mutation

        result = await async_get_config_entry_diagnostics(hass, entry)
        diagnostics = result["coordinator"]

        assert diagnostics["gateway_units"] == [2]
        assert diagnostics["last_update_success"] is True
        assert diagnostics["last_job_error"] is None
        assert diagnostics["room_states"]["unit_1"]["target_level"] == 40

    async def test_gateway_probe_times_out_cleanly(
        self, hass: HomeAssistant, monkeypatch: pytest.MonkeyPatch
    ) -> None:
        monkeypatch.setattr(
            "custom_components.meltem_ventilation.diagnostics.DIAGNOSTICS_PROBE_TIMEOUT_SECONDS",
            0.01,
        )
        entry = _entry(hass)

        async def _hang() -> list[int]:
            await asyncio.Event().wait()
            return [2]

        entry.runtime_data.coordinator.async_discover_gateway_units.side_effect = _hang

        result = await async_get_config_entry_diagnostics(hass, entry)
        diagnostics = result["coordinator"]

        assert diagnostics["gateway_units"] is None
        assert diagnostics["gateway_probe_error"] == "TimeoutError"

    async def test_gateway_probe_propagates_external_cancellation(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        entry.runtime_data.coordinator.async_discover_gateway_units.side_effect = (
            asyncio.CancelledError
        )

        with pytest.raises(asyncio.CancelledError):
            await async_get_config_entry_diagnostics(hass, entry)

    async def test_sanitizes_non_finite_floats_and_non_dict_containers(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        coordinator.next_poll_delay = float("inf")
        coordinator.rooms = [replace(_ROOM, supported_entity_keys=None)]
        coordinator.safe_data = {
            "unit_1": RoomState(
                exhaust_temperature=float("nan"),
                outdoor_air_temperature=float("-inf"),
                supply_air_temperature=-0.0,
            )
        }
        coordinator.client.transport_diagnostics.return_value = MappingProxyType(
            {
                "mean_response_time_ms": float("nan"),
                "seconds_since_any_answer": 1.5,
                "nested": MappingProxyType({"tags": frozenset({"R00AB12"})}),
            }
        )

        result = await async_get_config_entry_diagnostics(hass, entry)
        serialized = json.dumps(result, cls=JSONEncoder, allow_nan=False)
        reloaded = json.loads(serialized)
        diagnostics = reloaded["coordinator"]

        assert "-0.0" not in serialized
        assert diagnostics["next_poll_delay_seconds"] is None
        assert diagnostics["rooms"][0]["supported_entity_keys"] is None
        assert diagnostics["room_states"]["unit_1"]["exhaust_temperature"] is None
        assert diagnostics["room_states"]["unit_1"]["outdoor_air_temperature"] is None
        assert diagnostics["room_states"]["unit_1"]["supply_air_temperature"] == 0.0
        assert diagnostics["transport"] == {
            "mean_response_time_ms": None,
            "seconds_since_any_answer": 1.5,
            "nested": {"tags": [REDACTED]},
        }

    async def test_snapshots_mutable_transport_dict_before_discovery_probe(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        live_transport: dict[str, int] = {"consecutive_timeouts": 3}
        coordinator.client.transport_diagnostics.return_value = live_transport

        async def _discover_and_mutate() -> list[int]:
            live_transport["consecutive_timeouts"] = 0
            return [2]

        coordinator.async_discover_gateway_units.side_effect = _discover_and_mutate

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert result["coordinator"]["gateway_units"] == [2]
        assert result["coordinator"]["transport"]["consecutive_timeouts"] == 3
        assert live_transport["consecutive_timeouts"] == 0

    @pytest.mark.parametrize(
        ("data", "expected"),
        [
            (
                {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: "", CONF_HOST: "gw.local"},
                "gw.local",
            ),
            (
                {
                    CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP,
                    CONF_HOST: "",
                    CONF_PORT: "/dev/ttyACM0",
                },
                "/dev/ttyACM0",
            ),
            (
                {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_HOST: "[2001:db8::1a]"},
                "2001:db8::1a",
            ),
            ({CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_HOST: "[ ]"}, "[ ]"),
            ({}, ""),
            ({CONF_PORT: "   "}, ""),
        ],
    )
    def test_connection_secret_fallbacks(self, data: Mapping[str, object], expected: str) -> None:
        assert connection_secret(data) == expected

    def test_redact_port_and_error_edge_cases(self) -> None:
        assert redact_port(None, _PORT) is None
        assert redact_port("", _PORT) == ""
        assert redact_port("keep   spaces", "   ") == "keep   spaces"
        assert redact_port("Cannot reach 2001:db8::1a", "2001:db8::1a") == (
            f"Cannot reach {REDACTED}"
        )
        assert redact_error(None, _PORT) is None
        assert redact_error("", _PORT) == ""
        assert redact_error("Code R00AB12", "") == f"Code {REDACTED}"

    @pytest.mark.parametrize(
        ("is_unloading", "polling_stopped"),
        [(True, False), (False, True)],
        ids=("unloading", "polling-stopped"),
    )
    async def test_skips_live_gateway_probe_when_coordinator_is_stopping(
        self,
        hass: HomeAssistant,
        is_unloading: bool,
        polling_stopped: bool,
    ) -> None:
        entry = _entry(hass, loaded=True)
        coordinator = entry.runtime_data.coordinator
        coordinator.is_unloading = is_unloading
        coordinator.polling_stopped = polling_stopped

        result = await async_get_config_entry_diagnostics(hass, entry)

        coordinator.async_discover_gateway_units.assert_not_awaited()
        assert result["coordinator"]["gateway_units"] is None
        assert result["coordinator"]["gateway_probe_error"] is None
        assert result["coordinator"]["configured_room_count"] == 1

    def test_dataclass_serializer_handles_cycles_shared_refs_tuples_and_datetimes(self) -> None:
        @dataclass
        class _Leaf:
            label: str
            recorded_at: datetime

        @dataclass
        class _Node:
            name: str
            coords: tuple[int, int]
            shared_pair: tuple[_Leaf, _Leaf]
            tags: frozenset[str]
            meta: Mapping[str, object]
            items: list[object] = field(default_factory=list)
            self_ref: _Node | None = None

        timestamp = datetime(2026, 11, 2, 12, 0, tzinfo=UTC)
        shared_leaf = _Leaf(label="shared", recorded_at=timestamp)
        shared_dict = {"k": "v"}
        cyclic_list: list[object] = []
        cyclic_tuple = (cyclic_list,)
        cyclic_list.append(cyclic_tuple)

        node = _Node(
            name="root",
            coords=(10, 20),
            shared_pair=(shared_leaf, shared_leaf),
            tags=frozenset({"alpha"}),
            meta=MappingProxyType({"first": shared_dict, "second": shared_dict}),
            items=[cyclic_tuple],
        )
        node.self_ref = node

        serialized = _dataclass_to_dict(node)

        assert serialized["name"] == "root"
        assert serialized["coords"] == (10, 20)
        assert isinstance(serialized["coords"], tuple)
        assert isinstance(serialized["shared_pair"], tuple)
        assert serialized["shared_pair"] == (
            {"label": "shared", "recorded_at": timestamp},
            {"label": "shared", "recorded_at": timestamp},
        )
        assert serialized["shared_pair"][0]["recorded_at"] is timestamp
        assert serialized["tags"] == ["alpha"]
        assert serialized["meta"] == {"first": {"k": "v"}, "second": {"k": "v"}}
        assert serialized["self_ref"] == "<cycle>"
        assert serialized["items"] == [(["<cycle>"],)]

    async def test_diagnostics_breaks_cyclic_transport_containers_safely(
        self, hass: HomeAssistant
    ) -> None:
        entry = _entry(hass)
        coordinator = entry.runtime_data.coordinator
        cyclic_dict: dict[str, object] = {"label": f"host {_PORT}"}
        cyclic_dict["self"] = cyclic_dict
        shared_list = ["item"]
        cyclic_dict["first"] = shared_list
        cyclic_dict["second"] = shared_list
        coordinator.client.transport_diagnostics.return_value = cyclic_dict

        result = await async_get_config_entry_diagnostics(hass, entry)
        dumped = json.dumps(result, cls=JSONEncoder, allow_nan=False)
        reloaded = json.loads(dumped)

        assert _SECRET not in dumped
        assert reloaded["coordinator"]["transport"] == {
            "label": f"host {REDACTED}",
            "self": "<cycle>",
            "first": ["item"],
            "second": ["item"],
        }
        assert _sanitize_value((1, "R00AB12")) == (1, REDACTED)

    @pytest.mark.parametrize(
        ("message", "expected"),
        [
            ("bad tuple port ('192.0.2.1', 70000)", "bad tuple port ('192.0.2.1', 70000)"),
            ("bad tuple ip ('999.999.999.999', 502)", "bad tuple ip ('999.999.999.999', 502)"),
            ("bad v6 port [2001:db8::1]:99999", "bad v6 port [2001:db8::1]:99999"),
            ("bad v6 ip [::::1]:502", "bad v6 ip [::::1]:502"),
            ("v4 in brackets [192.0.2.1]:502", "v4 in brackets [192.0.2.1]:502"),
            ("bad v4 port 192.0.2.1:99999", "bad v4 port 192.0.2.1:99999"),
            ("bad v4 ip 999.999.999.999:502", "bad v4 ip 999.999.999.999:502"),
            (
                "valid ('192.0.2.1', 502) [2001:db8::1]:502 192.0.2.1:502",
                f"valid ('{REDACTED}', 502) [{REDACTED}]:502 {REDACTED}:502",
            ),
        ],
    )
    def test_socket_endpoint_redaction_validates_ips_and_ports(
        self, message: str, expected: str
    ) -> None:
        assert redact_error(message, ()) == expected

    def test_endpoint_secret_expansion_handles_ipv6_scope_idna_errors_and_target_dedup(
        self,
    ) -> None:
        assert _expand_endpoint_variants("   ") == []

        scoped = connection_secrets(
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "fe80::1%eth0",
                CONF_NETWORK_PORT: 502,
            }
        )
        assert {
            "fe80::1%eth0",
            "fe80:0000:0000:0000:0000:0000:0000:0001%eth0",
            "fe80::1",
            "fe80:0000:0000:0000:0000:0000:0000:0001",
        } <= set(scoped)

        assert "192.0.2.1" in connection_secrets(
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "192.0.2.1",
                CONF_NETWORK_PORT: 502,
            }
        )

        # Overlong Unicode label and malformed punycode degrade cleanly without raising.
        bad_unicode = "ü" * 70 + ".local"
        assert bad_unicode in connection_secrets(
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: bad_unicode,
                CONF_NETWORK_PORT: 502,
            }
        )
        bad_punycode = "xn--invalid---label.local"
        assert bad_punycode in connection_secrets(
            {
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: bad_punycode,
                CONF_NETWORK_PORT: 502,
            }
        )

        # Blank entries are ignored and trailing-dot duplicates prefer the trailing-dot form.
        assert (
            redact_port(
                "Lost meltem.local and meltem.local.",
                ("", "  ", "meltem.local.", "meltem.local"),
            )
            == f"Lost {REDACTED} and {REDACTED}"
        )

    @pytest.mark.parametrize(
        "getter",
        [None, lambda: "not-a-config"],
        ids=("non-callable", "invalid-return"),
    )
    async def test_building_physics_diagnostics_returns_none_for_invalid_config(
        self, hass: HomeAssistant, getter: object
    ) -> None:
        entry = _entry(hass)
        entry.runtime_data.coordinator.ventilation_concept_config = getter

        result = await async_get_config_entry_diagnostics(hass, entry)

        assert result["coordinator"]["building_physics"] is None


class TestSystemHealth:
    @pytest.mark.parametrize(
        ("connection_type", "network_port"),
        [(CONNECTION_RTU_OVER_TCP, 5020), (CONNECTION_MODBUS_TCP, 502)],
    )
    async def test_redacts_network_host_in_errors(
        self, hass: HomeAssistant, connection_type: str, network_port: int
    ) -> None:
        entry = _entry(
            hass,
            loaded=True,
            data={
                CONF_CONNECTION_TYPE: connection_type,
                CONF_HOST: "private-bridge.local",
                CONF_NETWORK_PORT: network_port,
            },
        )
        entry.runtime_data.coordinator.last_job_error = MeltemModbusError(
            f"socket://private-bridge.local:{network_port}"
        )

        info = await system_health_info(hass)

        assert "private-bridge.local" not in str(info)
        assert info["last_job_error"] == f"socket://{REDACTED}:{network_port}"

    async def test_reports_nothing_without_entries(self, hass: HomeAssistant) -> None:
        assert await system_health_info(hass) == {"loaded_entries": 0}

    async def test_ignores_entries_that_are_not_loaded(
        self,
        hass: HomeAssistant,
    ) -> None:
        """Accessing runtime_data of a failed entry would raise."""
        entry = _entry(hass, with_runtime=False)
        entry.mock_state(hass, ConfigEntryState.SETUP_RETRY)

        assert await system_health_info(hass) == {"loaded_entries": 0}

    async def test_reports_coordinator_state(self, hass: HomeAssistant) -> None:
        _loaded_coordinator(hass)

        assert await system_health_info(hass) == {
            "loaded_entries": 1,
            "configured_units": 1,
            "state_units": 1,
            "last_update_success": True,
            "last_job_error": "none",
            "last_unit_errors": "none",
            "unavailable_units": "none",
            "stale_read_groups": "none",
        }

    async def test_lists_the_last_error_of_each_unit_with_its_time(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = _loaded_coordinator(hass)
        unit_2 = replace(_ROOM, key="unit_2", name="Meltem M-WRG-II (R00AB12)", slave=3)
        coordinator.rooms = [_ROOM, unit_2]
        at = datetime(2026, 11, 2, 12, 0, 5, 123456, tzinfo=UTC)
        coordinator.last_room_errors = {
            "unit_2": RoomReadError(f"Lost {_PORT}", at),
            "unit_1": RoomReadError("timeout", at),
        }

        info = await system_health_info(hass)

        assert "R00AB12" not in info["last_unit_errors"]
        assert info["last_unit_errors"] == (
            f"Unit 1: timeout (2026-11-02T12:00:05+00:00); "
            f"Meltem M-WRG-II ({REDACTED}): Lost {REDACTED} (2026-11-02T12:00:05+00:00)"
        )

    async def test_names_unavailable_units(self, hass: HomeAssistant) -> None:
        _loaded_coordinator(hass).room_available.return_value = False

        info = await system_health_info(hass)

        assert info["unavailable_units"] == "Unit 1"

    async def test_redacts_the_serial_port_in_the_last_error(
        self,
        hass: HomeAssistant,
    ) -> None:
        """The system information is pasted into public issues as well."""
        _loaded_coordinator(hass).last_job_error = MeltemModbusError(f"Lost {_PORT}")

        info = await system_health_info(hass)

        assert _SECRET not in info["last_job_error"]
        assert info["last_job_error"] == f"Lost {REDACTED}"

    @pytest.mark.parametrize(
        ("health", "expected"),
        [
            (
                {
                    "flow": {"stale": True},
                    "status": {"stale": None},
                    "temperature": {"stale": True},
                    "writes": {"stale": True},
                },
                "Unit 1: flow, temperature",
            ),
            ({"flow": {"stale": False}, "writes": {"stale": True}}, "none"),
        ],
        ids=("stale", "fresh"),
    )
    async def test_summarizes_stale_read_groups_as_plain_text(
        self,
        hass: HomeAssistant,
        health: dict[str, dict[str, bool | None]],
        expected: str,
    ) -> None:
        """The system information dialog renders nested dicts as empty cells."""
        _loaded_coordinator(hass).data_health_attributes.return_value = health

        info = await system_health_info(hass)

        assert info["stale_read_groups"] == expected
        assert all(isinstance(value, (str, int, bool)) for value in info.values())

    async def test_keys_match_the_translations(self, hass: HomeAssistant) -> None:
        _loaded_coordinator(hass)
        strings = json.loads(_STRINGS.read_text(encoding="utf-8"))

        info = await system_health_info(hass)

        assert set(info) == set(strings["system_health"]["info"])

    def test_registers_the_info_callback(self, hass: HomeAssistant) -> None:
        register = create_autospec(SystemHealthRegistration, instance=True)

        async_register(hass, register)

        register.async_register_info.assert_called_once_with(system_health_info)

    async def test_skips_loaded_entry_without_runtime_data(self, hass: HomeAssistant) -> None:
        _entry(hass, with_runtime=False, loaded=True)

        assert await system_health_info(hass) == {"loaded_entries": 0}

    async def test_aggregates_multiple_loaded_entries(self, hass: HomeAssistant) -> None:
        _entry(hass, loaded=True, title=f"Gateway A ({_PORT})")

        coordinator_2 = _coordinator()
        unit_2 = replace(_ROOM, key="unit_2", name="Unit 2", slave=3)
        unit_3 = replace(_ROOM, key="unit_3", name="Unit 3", slave=4)
        coordinator_2.rooms = [unit_2, unit_3]
        coordinator_2.state_room_count = 1
        coordinator_2.last_update_success = False
        coordinator_2.last_job_error = MeltemModbusError("Lost bridge-b.local")
        at = datetime(2026, 11, 2, 12, 0, 5, tzinfo=UTC)
        coordinator_2.last_room_errors = {
            "unit_2": RoomReadError("bridge-b.local timeout", at),
        }
        coordinator_2.room_available.side_effect = lambda key: key != "unit_3"
        coordinator_2.data_health_attributes.side_effect = lambda key: (
            {"flow": {"stale": True}, "writes": {}} if key == "unit_2" else {}
        )
        _entry(
            hass,
            loaded=True,
            title="Gateway B",
            data={
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bridge-b.local",
                CONF_NETWORK_PORT: 502,
            },
            version=2,
            coordinator=coordinator_2,
        )

        info = await system_health_info(hass)

        assert _SECRET not in str(info)
        assert "bridge-b.local" not in str(info)
        assert info == {
            "loaded_entries": 2,
            "configured_units": 3,
            "state_units": 2,
            "last_update_success": False,
            "last_job_error": f"Gateway B: Lost {REDACTED}",
            "last_unit_errors": f"Gateway B: Unit 2: {REDACTED} timeout (2026-11-02T12:00:05+00:00)",
            "unavailable_units": "Gateway B: Unit 3",
            "stale_read_groups": "Gateway B: Unit 2: flow",
        }

    async def test_handles_loaded_entry_with_no_configured_units(self, hass: HomeAssistant) -> None:
        coordinator = _loaded_coordinator(hass)
        coordinator.rooms = []
        coordinator.state_room_count = 0

        assert await system_health_info(hass) == {
            "loaded_entries": 1,
            "configured_units": 0,
            "state_units": 0,
            "last_update_success": True,
            "last_job_error": "none",
            "last_unit_errors": "none",
            "unavailable_units": "none",
            "stale_read_groups": "none",
        }

    async def test_normalizes_blank_and_multiline_error_messages(self, hass: HomeAssistant) -> None:
        coordinator = _loaded_coordinator(hass)
        unit_2 = replace(_ROOM, key="unit_2", name="Unit 2", slave=3)
        coordinator.rooms = [_ROOM, unit_2]
        coordinator.last_job_error = MeltemModbusError("   ")
        at = datetime(2026, 11, 2, 12, 0, 5, tzinfo=UTC)
        coordinator.last_room_errors = {
            "unit_1": RoomReadError("   \n\t ", at),
            "unit_2": RoomReadError(f"Lost {_PORT}\n  for R00AB12  ", at),
        }

        info = await system_health_info(hass)

        assert _SECRET not in str(info)
        assert "R00AB12" not in str(info)
        assert info["last_job_error"] == "MeltemModbusError"
        assert info["last_unit_errors"] == (
            "Unit 1: unknown error (2026-11-02T12:00:05+00:00); "
            f"Unit 2: Lost {REDACTED} for {REDACTED} (2026-11-02T12:00:05+00:00)"
        )

    async def test_redacts_unit_labels_and_resolves_each_unhealthy_unit_once(
        self, hass: HomeAssistant
    ) -> None:
        coordinator = _loaded_coordinator(hass)
        healthy = replace(_ROOM, key="unit_ok", name="Healthy Unit", slave=2)
        sensitive = replace(_ROOM, key="unit_2", name=f"Unit ({_PORT}) R00AB12", slave=3)
        blank_name = replace(_ROOM, key="unit_R00CD34", name="   ", slave=4)
        coordinator.rooms = [healthy, sensitive, blank_name]
        at = datetime(2026, 11, 2, 12, 0, 5, tzinfo=UTC)
        coordinator.last_room_errors = {
            sensitive.key: RoomReadError("timeout", at),
            blank_name.key: RoomReadError("crc error", at),
        }
        coordinator.room_available.side_effect = lambda key: key == healthy.key
        coordinator.data_health_attributes.side_effect = lambda key: (
            {"flow": {"stale": True}, "writes": {}} if key != healthy.key else {}
        )

        info = await system_health_info(hass)

        assert _SECRET not in str(info)
        assert "R00AB12" not in str(info)
        assert "R00CD34" not in str(info)
        assert info["unavailable_units"] == f"Unit ({REDACTED}) {REDACTED}, unit_{REDACTED}"
        assert info["stale_read_groups"] == (
            f"Unit ({REDACTED}) {REDACTED}: flow; unit_{REDACTED}: flow"
        )
        assert info["last_unit_errors"] == (
            f"Unit ({REDACTED}) {REDACTED}: timeout (2026-11-02T12:00:05+00:00); "
            f"unit_{REDACTED}: crc error (2026-11-02T12:00:05+00:00)"
        )
        # Healthy units skip display-name resolution; unhealthy units resolve once.
        assert [call.args[0].key for call in coordinator.unit_display_name.call_args_list] == [
            sensitive.key,
            blank_name.key,
        ]

    async def test_multi_entry_prefixes_every_unit_record_and_redacts_entry_titles(
        self, hass: HomeAssistant
    ) -> None:
        entry_1 = _entry(hass, loaded=True, title=f"Gateway A ({_PORT}) R00AB12")
        coordinator_1 = entry_1.runtime_data.coordinator
        at = datetime(2026, 11, 2, 12, 0, 5, tzinfo=UTC)
        coordinator_1.last_job_error = MeltemModbusError(f"Lost {_PORT}\nretrying")
        coordinator_1.last_room_errors = {"unit_1": RoomReadError("timeout", at)}
        coordinator_1.room_available.return_value = False
        coordinator_1.data_health_attributes.return_value = {"status": {"stale": True}}

        coordinator_2 = _coordinator()
        unit_2 = replace(_ROOM, key="unit_2", name="Unit 2", slave=3)
        unit_3 = replace(_ROOM, key="unit_3", name="Unit 3", slave=4)
        coordinator_2.rooms = [unit_2, unit_3]
        coordinator_2.last_room_errors = {
            "unit_2": RoomReadError("bridge-b.local timeout", at),
            "unit_3": RoomReadError("crc error", at),
        }
        coordinator_2.room_available.return_value = False
        coordinator_2.data_health_attributes.side_effect = lambda key: (
            {"flow": {"stale": True}} if key == "unit_2" else {"temperature": {"stale": True}}
        )
        entry_2 = _entry(
            hass,
            loaded=True,
            title="   ",
            data={
                CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP,
                CONF_HOST: "bridge-b.local",
                CONF_NETWORK_PORT: 502,
            },
            version=2,
            coordinator=coordinator_2,
        )

        info = await system_health_info(hass)

        assert _SECRET not in str(info)
        assert "R00AB12" not in str(info)
        assert "bridge-b.local" not in str(info)
        prefix_1 = f"Gateway A ({REDACTED}) {REDACTED}"
        prefix_2 = entry_2.entry_id
        assert info["last_job_error"] == f"{prefix_1}: Lost {REDACTED} retrying"
        assert info["last_unit_errors"] == (
            f"{prefix_1}: Unit 1: timeout (2026-11-02T12:00:05+00:00); "
            f"{prefix_2}: Unit 2: {REDACTED} timeout (2026-11-02T12:00:05+00:00); "
            f"{prefix_2}: Unit 3: crc error (2026-11-02T12:00:05+00:00)"
        )
        assert info["unavailable_units"] == f"{prefix_1}: Unit 1; {prefix_2}: Unit 2, Unit 3"
        assert info["stale_read_groups"] == (
            f"{prefix_1}: Unit 1: status; {prefix_2}: Unit 2: flow; {prefix_2}: Unit 3: temperature"
        )
