"""Tests for the redacted GitHub issue-report URL builder."""

from __future__ import annotations

import json
import platform
from collections.abc import Iterator, Mapping
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any
from unittest.mock import AsyncMock, MagicMock
from urllib.parse import parse_qs, unquote, urlsplit

import pytest
from homeassistant.const import __version__ as HA_VERSION
from homeassistant.core import HomeAssistant
from homeassistant.helpers import issue_registry as ir
from homeassistant.helpers import system_info
from homeassistant.util import dt as dt_util
from pytest_homeassistant.common import MockConfigEntry

from custom_components.meltem_ventilation import issue_report
from custom_components.meltem_ventilation.const import (
    CONF_CONNECTION_TYPE,
    CONF_HOST,
    CONF_MAX_REQUESTS_PER_SECOND,
    CONF_PORT,
    CONNECTION_MODBUS_TCP,
    CONNECTION_RTU_OVER_TCP,
    CONNECTION_SERIAL,
    DOMAIN,
    READ_FAILURE_THRESHOLD,
    WriteStatus,
)
from custom_components.meltem_ventilation.issue_report import (
    MAX_ISSUE_URL_LENGTH,
    anonymized_unit_labels,
    async_cache_installation_type,
    build_issue_report_url,
    cached_issue_new_url,
    cached_manifest_metadata,
    cached_manifest_version,
    get_cached_installation_type,
)
from custom_components.meltem_ventilation.modbus_helpers import MeltemModbusError
from custom_components.meltem_ventilation.models import (
    GatewayClockStatus,
    GatewayIdentityInfo,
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
from custom_components.meltem_ventilation.write_confirmation import WriteConfirmations

from .common import FakeCoordinatorClient, mock_coordinator, with_fresh_read_groups


@pytest.fixture
def _clear_manifest_cache(monkeypatch: pytest.MonkeyPatch) -> Iterator[None]:
    """Isolate tests that mutate manifest loading and re-warm the cache on teardown."""

    cached_manifest_metadata.cache_clear()
    yield
    monkeypatch.undo()
    cached_manifest_metadata.cache_clear()
    cached_manifest_metadata()


def _parse_report_url(url: str) -> tuple[str, dict[str, str]]:
    """Split a generated issue URL into its base path and single-valued query params."""

    assert len(url) <= MAX_ISSUE_URL_LENGTH
    parts = urlsplit(url)
    base = f"{parts.scheme}://{parts.netloc}{parts.path}"
    raw_params = parse_qs(parts.query, keep_blank_values=True, strict_parsing=True)
    params = {key: values[0] for key, values in raw_params.items() if len(values) == 1}
    assert set(params) == {"template", "environment", "unit", "diagnostics"}
    assert params["template"] == "bug_report.yml"
    return base, params


def _build_coordinator(
    *,
    rooms: list[RoomConfig],
    states: Mapping[str, RoomState] | None = None,
    transport: Mapping[str, float | int | None] | None = None,
    available_keys: set[str] | None = None,
    last_update_success: bool = True,
    stale_keys: set[str] | None = None,
    last_job_error: MeltemModbusError | None = None,
    last_room_errors: Mapping[str, RoomReadError] | None = None,
    backoff_seconds: float | None = None,
    write_confirmations: WriteConfirmations | None = None,
    display_names: Mapping[str, str] | None = None,
    gateway_identity: GatewayIdentityInfo | None = None,
    gateway_clock_status: GatewayClockStatus | None = None,
    gateway_clock_read_at_utc: datetime | None = None,
    cumulative_diagnostics: Any = None,
) -> MagicMock:
    """Create a typed coordinator double populated for issue-report tests."""

    coordinator = mock_coordinator(data=states or {})
    client = FakeCoordinatorClient()
    client.transport_diagnostics_data = dict(
        transport
        if transport is not None
        else {
            "seconds_since_any_answer": 2.0,
            "request_success_rate": 99.4,
            "mean_response_time_ms": 42.3,
            "consecutive_timeouts": 0,
        }
    )
    coordinator.client = client
    coordinator.rooms = rooms
    coordinator.last_update_success = last_update_success
    if available_keys is not None:
        coordinator.room_available.side_effect = lambda key: key in available_keys
    else:
        coordinator.room_available.return_value = True
    coordinator.data_health_stale.side_effect = (
        (lambda key: key in stale_keys) if stale_keys is not None else (lambda _key: False)
    )
    coordinator.last_job_error = last_job_error
    coordinator.last_room_errors = dict(last_room_errors or {})
    coordinator.backoff_seconds = backoff_seconds
    coordinator.write_confirmations = write_confirmations or WriteConfirmations()
    coordinator.gateway_identity = gateway_identity
    coordinator.gateway_clock_status = gateway_clock_status
    coordinator.gateway_clock_read_at_utc = gateway_clock_read_at_utc
    coordinator.cumulative_diagnostics = cumulative_diagnostics
    if display_names is not None:
        coordinator.unit_display_name.side_effect = lambda room: display_names.get(
            room.key, room.name
        )
    return coordinator


def _make_entry(
    hass: HomeAssistant,
    *,
    data: Mapping[str, Any] | None = None,
    options: Mapping[str, Any] | None = None,
    title: str = "Meltem Modbus",
    entry_id: str = "entry-1",
) -> MockConfigEntry:
    entry = MockConfigEntry(
        domain=DOMAIN,
        title=title,
        entry_id=entry_id,
        data=dict(data if data is not None else {CONF_PORT: "/dev/serial/by-id/usb-test"}),
        options=dict(options or {}),
        version=2,
        minor_version=2,
    )
    entry.add_to_hass(hass)
    return entry


def test_cached_manifest_metadata_defaults() -> None:
    """Real manifest.json exposes version and normalized GitHub new-issue URL."""

    version, issue_url = cached_manifest_metadata()
    manifest_raw = json.loads(
        (Path(issue_report.__file__).with_name("manifest.json")).read_text(encoding="utf-8")
    )
    assert version == manifest_raw["version"]
    assert cached_manifest_version() == manifest_raw["version"]
    assert issue_url == "https://github.com/manndreas/meltem-ha/issues/new"
    assert cached_issue_new_url() == "https://github.com/manndreas/meltem-ha/issues/new"


@pytest.mark.usefixtures("_clear_manifest_cache")
@pytest.mark.parametrize(
    ("raw_payload", "expected_version", "expected_url"),
    [
        (
            {"version": "7.1.0", "issue_tracker": "https://GITHUB.COM/example/repo/issues/"},
            "7.1.0",
            "https://github.com/example/repo/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://github.com/example/repo/issues/new"},
            "7.1.0",
            "https://github.com/example/repo/issues/new",
        ),
        (
            {"version": "", "issue_tracker": "http://github.com/example/repo/issues"},
            "unknown",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://evil.example/example/repo/issues"},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://github.com/example/repo/issues?x=1"},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://github.com/example/repo/issues#top"},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://github.com/a/../b/issues"},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://github.com/example/repo/pulls"},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "https://github.com/example/repo/issues\n"},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": "   "},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            {"version": "7.1.0", "issue_tracker": None},
            "7.1.0",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
        (
            ["not", "a", "mapping"],
            "unknown",
            "https://github.com/manndreas/meltem-ha/issues/new",
        ),
    ],
)
def test_cached_manifest_metadata_normalization_and_fallbacks(
    monkeypatch: pytest.MonkeyPatch,
    raw_payload: Any,
    expected_version: str,
    expected_url: str,
) -> None:
    """Malformed or non-GitHub manifest URLs always fall back safely."""

    serialized = json.dumps(raw_payload)
    monkeypatch.setattr(Path, "read_text", lambda self, encoding="utf-8": serialized)
    cached_manifest_metadata.cache_clear()
    assert cached_manifest_metadata() == (expected_version, expected_url)


@pytest.mark.usefixtures("_clear_manifest_cache")
def test_cached_manifest_metadata_io_and_json_errors(monkeypatch: pytest.MonkeyPatch) -> None:
    """Missing or corrupt manifest.json yields safe defaults without raising."""

    def _raise_oserror(self: Path, encoding: str = "utf-8") -> str:
        raise OSError("unreadable")

    monkeypatch.setattr(Path, "read_text", _raise_oserror)
    cached_manifest_metadata.cache_clear()
    assert cached_manifest_metadata() == (
        "unknown",
        "https://github.com/manndreas/meltem-ha/issues/new",
    )

    monkeypatch.setattr(Path, "read_text", lambda self, encoding="utf-8": "{not-json")
    cached_manifest_metadata.cache_clear()
    assert cached_manifest_metadata() == (
        "unknown",
        "https://github.com/manndreas/meltem-ha/issues/new",
    )


def test_cached_manifest_metadata_warm_without_disk_io(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """After module import and normal use, manifest metadata is served from cache with zero I/O."""

    assert cached_manifest_metadata.cache_info().currsize == 1
    hits_before = cached_manifest_metadata.cache_info().hits

    def _forbid_disk_read(self: Path, encoding: str = "utf-8") -> str:
        raise AssertionError(f"Unexpected blocking disk read of {self}")

    monkeypatch.setattr(Path, "read_text", _forbid_disk_read)

    version, issue_url = cached_manifest_metadata()
    assert version != "unknown"
    assert cached_manifest_version() == version
    assert issue_url == "https://github.com/manndreas/meltem-ha/issues/new"
    assert cached_issue_new_url() == issue_url

    entry = _make_entry(hass)
    coordinator = _build_coordinator(rooms=[])
    url = build_issue_report_url(hass, coordinator, entry)
    _, params = _parse_report_url(url)
    assert f"Meltem Modbus: {version}" in params["environment"]
    assert cached_manifest_metadata.cache_info().hits >= hits_before + 4


async def test_installation_type_cache_success_unknown_and_errors(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Installation type caching handles valid values, Unknown, non-dict, and exceptions."""

    assert get_cached_installation_type(hass) is None

    monkeypatch.setattr(
        system_info,
        "async_get_system_info",
        AsyncMock(return_value={"installation_type": "Home Assistant OS"}),
    )
    assert await async_cache_installation_type(hass) == "Home Assistant OS"
    assert get_cached_installation_type(hass) == "Home Assistant OS"

    monkeypatch.setattr(
        system_info,
        "async_get_system_info",
        AsyncMock(return_value={"installation_type": "Unknown"}),
    )
    assert await async_cache_installation_type(hass) is None
    assert get_cached_installation_type(hass) is None

    monkeypatch.setattr(
        system_info,
        "async_get_system_info",
        AsyncMock(return_value="unexpected"),
    )
    assert await async_cache_installation_type(hass) is None
    assert get_cached_installation_type(hass) is None

    monkeypatch.setattr(
        system_info,
        "async_get_system_info",
        AsyncMock(side_effect=RuntimeError("boom")),
    )
    assert await async_cache_installation_type(hass) is None
    assert get_cached_installation_type(hass) is None


def test_anonymized_unit_labels_sorted_by_slave_then_key() -> None:
    """Unit labels are deterministically numbered by (slave, key) regardless of input order."""

    rooms = [
        RoomConfig(key="bath", name="Bath", profile="s_f", slave=5),
        RoomConfig(key="room_b", name="Room B", profile="ii_fc", slave=2),
        RoomConfig(key="room_a", name="Room A", profile="ii_plain", slave=2),
    ]
    assert anonymized_unit_labels(rooms) == {
        "room_a": "Unit 1 (#2)",
        "room_b": "Unit 2 (#2)",
        "bath": "Unit 3 (#5)",
    }


@pytest.mark.parametrize(
    ("entry_data", "entry_options", "expected_conn", "expected_rate"),
    [
        (
            {CONF_PORT: "/dev/ttyACM0"},
            {},
            "USB serial",
            "4 req/s",
        ),
        (
            {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: "/dev/ttyACM0"},
            {CONF_MAX_REQUESTS_PER_SECOND: 2.5},
            "USB serial",
            "2.5 req/s",
        ),
        (
            {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: "192.168.1.50"},
            {CONF_MAX_REQUESTS_PER_SECOND: 1.0},
            "RTU over TCP",
            "1 req/s",
        ),
        (
            {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_HOST: "bridge.local"},
            {CONF_MAX_REQUESTS_PER_SECOND: "invalid"},
            "Modbus TCP (MBAP)",
            "4 req/s",
        ),
        (
            {CONF_CONNECTION_TYPE: "future_transport"},
            {CONF_MAX_REQUESTS_PER_SECOND: 0},
            "unknown",
            "4 req/s",
        ),
        (
            {CONF_CONNECTION_TYPE: 123},
            {},
            "unknown",
            "4 req/s",
        ),
    ],
)
def test_environment_connection_types_and_request_rates(
    hass: HomeAssistant,
    entry_data: Mapping[str, Any],
    entry_options: Mapping[str, Any],
    expected_conn: str,
    expected_rate: str,
) -> None:
    """Environment block formats HA version, integration version, link type, and rate cap."""

    entry = _make_entry(hass, data=entry_data, options=entry_options)
    coordinator = _build_coordinator(rooms=[])

    url = build_issue_report_url(hass, coordinator, entry)
    base, params = _parse_report_url(url)

    assert base == "https://github.com/manndreas/meltem-ha/issues/new"
    assert params["environment"] == "\n".join(
        (
            f"Home Assistant: {HA_VERSION}",
            f"Python: {platform.python_version()}",
            f"Meltem Modbus: {cached_manifest_version()}",
            "Gateway firmware: unknown",
            f"Gateway connection: {expected_conn}",
            f"Request rate cap: {expected_rate}",
        )
    )
    assert params["unit"] == "Configured units: 0/0 online"


async def test_environment_includes_cached_installation_type_and_handles_none_entry(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Cached installation type appears in environment; None entry degrades cleanly."""

    monkeypatch.setattr(
        system_info,
        "async_get_system_info",
        AsyncMock(return_value={"installation_type": "Home Assistant Container"}),
    )
    await async_cache_installation_type(hass)
    coordinator = _build_coordinator(rooms=[])

    url = build_issue_report_url(hass, coordinator, None)
    _, params = _parse_report_url(url)

    assert f"Home Assistant: {HA_VERSION} (Home Assistant Container)" in params["environment"]
    assert "Gateway connection: unknown" in params["environment"]
    assert "Request rate cap: unknown" in params["environment"]


def test_unit_flags_and_diagnostics_details(hass: HomeAssistant) -> None:
    """Units report profile, FW, flags, read health, write issues, gateway stats, and repairs."""

    now = dt_util.utcnow()
    entry = _make_entry(hass)
    room_ok = RoomConfig(key="living", name="Living Room", profile="ii_fc", slave=2)
    room_issues = RoomConfig(key="office", name="Office", profile="s_f", slave=3)
    room_offline = RoomConfig(key="attic", name="Attic", profile="ii_plain", slave=4)
    room_fault_only = RoomConfig(key="cellar", name="Cellar", profile="ii_f", slave=5)

    stale_health = ReadHealth(
        last_attempt=now,
        last_successful_read=now - timedelta(hours=1),
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="timeout",
        last_error_timed_out=True,
    )
    transient_fail_health = ReadHealth(
        last_attempt=now,
        last_successful_read=None,
        consecutive_failures=1,
        last_error="short timeout",
        last_error_timed_out=True,
    )
    unsupported_optional_health = ReadHealth(
        last_attempt=now,
        last_successful_read=None,
        consecutive_failures=1,
        last_error="illegal data address",
        last_error_timed_out=False,
    )

    state_ok = with_fresh_read_groups(RoomState(software_version=2326, supply_air_flow=30), "flow")
    state_issues = RoomState(
        software_version=2100,
        error_status=True,
        frost_protection_active=True,
        group_read_health=(
            ("flow_control", stale_health),
            ("temperature", transient_fail_health),
            ("rf_signal", unsupported_optional_health),
        ),
    )
    state_offline = RoomState(device_fault=True)
    state_fault_only = RoomState(value_error_status=True, rf_comm_status=True)

    writes = WriteConfirmations()
    writes.by_room["office"] = {
        "airflow_levels": WriteConfirmation(
            expected_value=(40, 40),
            started_at=now,
            status=WriteStatus.MISMATCH,
        ),
        "preset_mode": WriteConfirmation(
            expected_value="high",
            started_at=now - timedelta(minutes=2),
            status=WriteStatus.PENDING,
        ),
        "operation_mode": WriteConfirmation(
            expected_value="manual",
            started_at=now,
            status=WriteStatus.CONFIRMED,
        ),
    }

    coordinator = _build_coordinator(
        rooms=[room_offline, room_issues, room_ok, room_fault_only],
        states={
            "living": state_ok,
            "office": state_issues,
            "attic": state_offline,
            "cellar": state_fault_only,
        },
        available_keys={"living", "office", "cellar"},
        stale_keys={"office"},
        transport={
            "seconds_since_any_answer": 45.0,
            "request_success_rate": 85.2,
            "mean_response_time_ms": 118.6,
            "consecutive_timeouts": 3,
        },
        backoff_seconds=10.0,
        last_job_error=MeltemModbusError("   \nGateway\tframe\x00error   "),
        last_room_errors={
            "office": RoomReadError("CRC mismatch on register 41100", now),
            "attic": RoomReadError("   \n\t  ", now),
        },
        write_confirmations=writes,
    )

    # Active repairs, ignored repair, foreign domain repair, and other config-entry repair.
    ir.async_create_issue(
        hass,
        DOMAIN,
        "missing_sensors_1",
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="missing_humidity_extract_air",
        translation_placeholders={"unit": "Secret Master Bedroom"},
        data={"entry_id": entry.entry_id},
    )
    ir.async_create_issue(
        hass,
        DOMAIN,
        "new_units_1",
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="new_units_found",
        translation_placeholders={"slaves": "6"},
        data={"entry_id": entry.entry_id},
    )
    ir.async_create_issue(
        hass,
        DOMAIN,
        "ignored_issue",
        is_fixable=True,
        severity=ir.IssueSeverity.WARNING,
        translation_key="ignored_key",
    )
    ir.async_ignore_issue(hass, DOMAIN, "ignored_issue", True)
    ir.async_create_issue(
        hass,
        "other_domain",
        "foreign_issue",
        is_fixable=False,
        severity=ir.IssueSeverity.ERROR,
        translation_key="foreign_key",
    )
    other_entry = _make_entry(hass, entry_id="different-entry")
    registry = ir.async_get(hass)
    # Also register an active Meltem issue belonging to a different config entry and one with no key.
    registry.async_get_or_create(
        DOMAIN,
        "other_entry_issue",
        is_fixable=False,
        is_persistent=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="other_entry_key",
        config_entry_id=other_entry.entry_id,
    )
    registry.async_get_or_create(
        DOMAIN,
        "unkeyed_issue",
        is_fixable=False,
        is_persistent=False,
        severity=ir.IssueSeverity.WARNING,
        translation_key="",
        config_entry_id=entry.entry_id,
    )

    url = build_issue_report_url(
        hass,
        coordinator,
        entry,
        self_test_summary_lines=(
            "Unit 1 (#2): PASS (35 ms)",
            "- Unit 2 (#3): FAIL - timeout",
            "   ",
        ),
    )
    _, params = _parse_report_url(url)

    assert params["unit"] == "\n".join(
        (
            "Configured units: 3/4 online",
            "- Unit 1 (#2): M-WRG-II (-FC), FW 2326, online",
            "- Unit 2 (#3): M-WRG-S (-F), FW 2100, online, err, frost, stale, write-issue",
            "- Unit 3 (#4): M-WRG-II, offline, device-fault",
            "- Unit 4 (#5): M-WRG-II (-F), online, val-err, rf-err",
        )
    )
    diag = params["diagnostics"]
    assert (
        "Gateway: disconnected, success 5m: 85%, mean: 119 ms, timeouts: 3, backoff: 10 s" in diag
    )
    assert "Last scheduler error: Gateway frame error" in diag
    assert (
        "Active repairs: missing_humidity_extract_air (1), new_units_found (1), unknown (1)" in diag
    )
    assert "ignored_key" not in diag
    assert "foreign_key" not in diag
    assert "other_entry_key" not in diag
    assert (
        "- Unit 2 (#3): stale=flow_control; failed=temperature(1); "
        "writes=airflow_levels:mismatch,preset_mode:unconfirmed; "
        "last_error=CRC mismatch on register 41100"
    ) in diag
    # Healthy Unit 1, blank-error Unit 3, and fault-only Unit 4 should not have diagnostic bullets;
    # unsupported optional rf_signal rejection must not appear as failed.
    assert "rf_signal" not in diag
    assert "- Unit 1 (#2): stale=" not in diag
    assert "- Unit 3 (#4):" not in diag
    assert "Self-test:\n- Unit 1 (#2): PASS (35 ms)\n- Unit 2 (#3): FAIL - timeout" in diag
    assert diag.endswith(
        "Attach the full Diagnostics download "
        "(Settings -> Devices & services -> Meltem Modbus -> Download diagnostics) "
        "after reviewing it."
    )


def test_gateway_unknown_connectivity_and_blank_exception_class_fallback(
    hass: HomeAssistant,
) -> None:
    """Unknown gateway connectivity omits missing metrics and blank errors use class name."""

    entry = _make_entry(hass)
    coordinator = _build_coordinator(
        rooms=[
            RoomConfig(
                key="u1",
                name="Unit 1",
                profile="ii_plain",
                slave=2,
                supported_entity_keys=frozenset({"supply_air_flow", "extract_air_flow"}),
            )
        ],
        states={"u1": RoomState(supply_air_flow=20)},
        transport={
            "seconds_since_any_answer": None,
            "request_success_rate": None,
            "mean_response_time_ms": None,
            "consecutive_timeouts": -2,
        },
        last_update_success=False,
        last_job_error=MeltemModbusError(""),
    )

    url = build_issue_report_url(hass, coordinator, entry)
    _, params = _parse_report_url(url)

    assert "Configured units: 0/1 online" in params["unit"]
    assert "- Unit 1 (#2): M-WRG-II, offline" in params["unit"]
    assert "Gateway: unknown, timeouts: 0" in params["diagnostics"]
    assert "Last scheduler error: MeltemModbusError" in params["diagnostics"]


def test_strict_privacy_and_redaction_across_all_fields(hass: HomeAssistant) -> None:
    """Serial paths, IPs, hostnames, socket tuples, R-codes, room names, and titles never leak."""

    now = dt_util.utcnow()
    serial_path = "/dev/serial/by-id/usb-Honeywell_Modbus_998877-if00"
    ipv4_host = "192.168.1.50"
    ipv6_host = "fe80::1"
    hostname = "bridge.local"
    socket_literal = "('10.0.0.99', 5020)"
    setup_code = "R1A2B3C"
    custom_setup_code = "CUSTOM-SECRET-42"
    secret_room = "Secret Master Bedroom"
    secret_display = "Secret Master Bedroom (Upstairs)"
    secret_title = "Villa Private Gateway"

    rooms = [
        RoomConfig(
            key="master_bed",
            name=secret_room,
            profile="ii_fc",
            slave=2,
            app_setup_code=setup_code,
        ),
        RoomConfig(
            key="unit_generic",
            name="Unit 1",
            profile="s_plain",
            slave=3,
            app_setup_code=custom_setup_code,
        ),
    ]

    for entry_data in (
        {CONF_CONNECTION_TYPE: CONNECTION_SERIAL, CONF_PORT: serial_path},
        {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: ipv4_host},
        {CONF_CONNECTION_TYPE: CONNECTION_RTU_OVER_TCP, CONF_HOST: f"[{ipv6_host}]"},
        {CONF_CONNECTION_TYPE: CONNECTION_MODBUS_TCP, CONF_HOST: hostname},
    ):
        entry = _make_entry(hass, data=entry_data, title=secret_title, entry_id="privacy-entry")
        coordinator = _build_coordinator(
            rooms=rooms,
            states={
                "master_bed": RoomState(software_version=2300, supply_air_flow=30),
                "unit_generic": RoomState(supply_air_flow=25),
            },
            display_names={"master_bed": secret_display, "unit_generic": "Unit 1"},
            last_job_error=MeltemModbusError(
                f"Failed on {serial_path} {ipv4_host} [{ipv6_host}] {hostname} "
                f"{socket_literal} code {setup_code} {custom_setup_code} "
                f"for {secret_room} / {secret_display} in {secret_title}"
            ),
            last_room_errors={
                "master_bed": RoomReadError(
                    f"Unit {secret_room} ({setup_code}) failed via {socket_literal}",
                    now,
                )
            },
        )
        ir.async_create_issue(
            hass,
            DOMAIN,
            "missing_sensors_privacy",
            is_fixable=True,
            severity=ir.IssueSeverity.WARNING,
            translation_key="missing_humidity_extract_air",
            translation_placeholders={"unit": secret_room},
            data={"entry_id": entry.entry_id},
        )

        url = build_issue_report_url(
            hass,
            coordinator,
            entry,
            self_test_summary_lines=(
                f"Unit 1 (#2): FAIL on {serial_path} {socket_literal} {setup_code} {secret_room}",
                "Unit 2 (#3): PASS (20 ms)",
            ),
        )
        decoded_url = unquote(url)
        _, params = _parse_report_url(url)

        # Ensure generic anonymized labels stay intact even when a unit is named "Unit 1".
        assert "Unit 1 (#2)" in params["unit"]
        assert "Unit 2 (#3): PASS (20 ms)" in params["diagnostics"]

        forbidden = [
            serial_path,
            "usb-Honeywell_Modbus_998877",
            "10.0.0.99",
            socket_literal,
            setup_code,
            custom_setup_code,
            secret_room,
            secret_display,
            secret_title,
        ]
        # Every entry-configured endpoint must also be absent for its configuration.
        if CONF_HOST in entry_data:
            forbidden.append(str(entry_data[CONF_HOST]).strip("[]"))

        for secret in forbidden:
            assert secret.casefold() not in url.casefold(), f"Leaked {secret!r} in URL"
            assert secret.casefold() not in decoded_url.casefold(), f"Leaked {secret!r} decoded"


def test_serial_path_redacted_even_when_entry_is_none(hass: HomeAssistant) -> None:
    """Defensive serial-path redaction still scrubs /dev/tty... when entry is None."""

    coordinator = _build_coordinator(
        rooms=[RoomConfig(key="u1", name="Unit 1", profile="ii_plain", slave=2)],
        states={"u1": RoomState(supply_air_flow=20)},
        last_job_error=MeltemModbusError(
            "Cannot open /dev/serial/by-id/usb-test-01 or /dev/ttyACM0"
        ),
    )

    url = build_issue_report_url(hass, coordinator, None)
    decoded = unquote(url)
    assert "/dev/serial/by-id/usb-test-01" not in decoded
    assert "/dev/ttyACM0" not in decoded


def test_progressive_compaction_caps_affected_units(hass: HomeAssistant) -> None:
    """When many affected units overflow the limit, per-unit diagnostics cap at 6 + overflow."""

    now = dt_util.utcnow()
    entry = _make_entry(hass)
    rooms = [
        RoomConfig(key=f"u{idx}", name=f"Room {idx}", profile="ii_fc", slave=idx + 1)
        for idx in range(1, 17)
    ]
    states = {room.key: RoomState(software_version=2326, supply_air_flow=30) for room in rooms}
    room_errors = {
        room.key: RoomReadError(f"Repeated Modbus timeout detail {'x' * 110}", now)
        for room in rooms
    }
    coordinator = _build_coordinator(
        rooms=rooms,
        states=states,
        last_room_errors=room_errors,
        last_job_error=MeltemModbusError(f"Scheduler error {'y' * 150}"),
    )

    url = build_issue_report_url(
        hass,
        coordinator,
        entry,
        self_test_summary_lines=[
            f"Unit {idx} (#{idx + 1}): WARN - slow reply {'s' * 80}" for idx in range(1, 12)
        ],
    )
    _, params = _parse_report_url(url)

    assert len(url) <= MAX_ISSUE_URL_LENGTH
    assert "... (+10 more)" in params["diagnostics"]
    # All 16 units remain listed individually because capping affected unit diagnostics sufficed.
    assert "- Unit 16 (#17):" in params["unit"]


def test_progressive_compaction_collapses_healthy_units_and_pass_self_tests(
    hass: HomeAssistant,
) -> None:
    """Healthy online units and passing self-test lines collapse cleanly before hard trimming."""

    now = dt_util.utcnow()
    entry = _make_entry(hass)
    rooms = [
        RoomConfig(
            key=f"u{idx}",
            name=f"Room {idx}",
            profile="ii_fc" if idx <= 8 else "s_plain",
            slave=idx + 1,
        )
        for idx in range(1, 15)
    ]
    states = {room.key: RoomState(software_version=2326, supply_air_flow=30) for room in rooms}
    # Mark only 2 units as affected so 12 remain healthy online units.
    room_errors = {
        "u1": RoomReadError("Timeout reading flow control registers", now),
        "u2": RoomReadError("Timeout reading status registers", now),
    }
    coordinator = _build_coordinator(
        rooms=rooms,
        states=states,
        last_room_errors=room_errors,
    )

    # First verify healthy-unit collapse with non-PASS self-test lines that fit after collapse.
    warn_lines = [
        f"Unit {idx} (#{idx + 1}): WARN - slow response detail {'w' * 220}" for idx in range(1, 11)
    ]
    url_collapse_units = build_issue_report_url(
        hass, coordinator, entry, self_test_summary_lines=warn_lines
    )
    _, params_units = _parse_report_url(url_collapse_units)
    assert len(url_collapse_units) <= MAX_ISSUE_URL_LENGTH
    assert (
        "+ 12 healthy units omitted (profiles: 6x M-WRG-II (-FC), 6x M-WRG-S)"
        in (params_units["unit"])
    )
    assert "- Unit 1 (#2):" in params_units["unit"]
    assert "- Unit 2 (#3):" in params_units["unit"]

    # Now include many PASS lines plus FAIL lines so PASS compaction triggers.
    mixed_self_test = [
        *(f"Unit {idx} (#{idx + 1}): PASS (42 ms) {'p' * 220}" for idx in range(3, 15)),
        f"Unit 1 (#2): FAIL - no answer {'f' * 120}",
        f"Unit 2 (#3): WARN - stale read {'w' * 120}",
    ]
    url_collapse_st = build_issue_report_url(
        hass, coordinator, entry, self_test_summary_lines=mixed_self_test
    )
    _, params_st = _parse_report_url(url_collapse_st)
    assert len(url_collapse_st) <= MAX_ISSUE_URL_LENGTH
    assert "+ 12 units passed" in params_st["diagnostics"]
    assert "Unit 1 (#2): FAIL" in params_st["diagnostics"]
    assert "Unit 2 (#3): WARN" in params_st["diagnostics"]


def test_stress_16_units_huge_errors_and_self_test_respects_ceiling_and_keeps_reminder(
    hass: HomeAssistant,
) -> None:
    """16 unhealthy units with massive errors and self-test lines stay <= 4096 with reminder."""

    now = dt_util.utcnow()
    entry = _make_entry(hass)
    rooms = [
        RoomConfig(key=f"u{idx}", name=f"Secret Room {idx}", profile="ii_fc_voc", slave=idx + 1)
        for idx in range(1, 17)
    ]
    stale_health = ReadHealth(
        last_attempt=now,
        last_successful_read=now - timedelta(hours=2),
        consecutive_failures=READ_FAILURE_THRESHOLD,
        last_error="timeout",
        last_error_timed_out=True,
    )
    states = {
        room.key: RoomState(
            software_version=2326,
            error_status=True,
            frost_protection_active=True,
            group_read_health=(("flow_control", stale_health), ("status", stale_health)),
        )
        for room in rooms
    }
    writes = WriteConfirmations()
    for room in rooms:
        writes.by_room[room.key] = {
            "airflow_levels": WriteConfirmation(
                expected_value=(50, 50), started_at=now, status=WriteStatus.FAILED
            )
        }
    room_errors = {
        room.key: RoomReadError(f"Huge error payload {'Z' * 500}", now) for room in rooms
    }
    coordinator = _build_coordinator(
        rooms=rooms,
        states=states,
        available_keys=set(),
        stale_keys={room.key for room in rooms},
        last_job_error=MeltemModbusError(f"Massive scheduler error {'Q' * 500}"),
        last_room_errors=room_errors,
        write_confirmations=writes,
    )
    huge_self_test = [
        f"Unit {idx} (#{idx + 1}): FAIL - verbose diagnostic trace {'T' * 200}"
        for idx in range(1, 25)
    ]

    url = build_issue_report_url(hass, coordinator, entry, self_test_summary_lines=huge_self_test)
    _, params = _parse_report_url(url)

    assert len(url) <= MAX_ISSUE_URL_LENGTH
    assert "... (truncated)" in params["diagnostics"]
    assert params["diagnostics"].endswith(
        "Attach the full Diagnostics download "
        "(Settings -> Devices & services -> Meltem Modbus -> Download diagnostics) "
        "after reviewing it."
    )
    for idx in range(1, 17):
        assert f"Secret Room {idx}" not in unquote(url)


def test_hard_trim_unit_and_environment_safeguards(
    hass: HomeAssistant,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Hard trimmer bounds URL even when unit or environment blocks alone exceed the ceiling."""

    entry = _make_entry(hass)
    # 50 offline units force the unit section itself to exceed MAX_ISSUE_URL_LENGTH.
    many_rooms = [
        RoomConfig(key=f"u{idx:02d}", name=f"Room {idx}", profile="ii_fc_voc", slave=idx)
        for idx in range(1, 55)
    ]
    coordinator = _build_coordinator(
        rooms=many_rooms,
        states={room.key: RoomState(error_status=True) for room in many_rooms},
        available_keys=set(),
    )

    url_huge_units = build_issue_report_url(hass, coordinator, entry)
    _, params_units = _parse_report_url(url_huge_units)
    assert len(url_huge_units) <= MAX_ISSUE_URL_LENGTH
    assert params_units["unit"].endswith("... (truncated)")
    assert "Attach the full Diagnostics download" in params_units["diagnostics"]

    # Boundary where diagnostics has room for truncated marker + reminder, but 0 body chars.
    truncated_only_url = issue_report._encode_issue_url(
        cached_issue_new_url(),
        environment=issue_report._build_environment_section(hass, coordinator, entry),
        unit="Configured units: 1/1 online\n- Unit 1 (#2): M-WRG-II (-FC), online",
        diagnostics=(
            f"{issue_report._TRUNCATED_MARKER}\n{issue_report._ATTACH_DIAGNOSTICS_REMINDER}"
        ),
    )
    monkeypatch.setattr(issue_report, "MAX_ISSUE_URL_LENGTH", len(truncated_only_url))
    url_exact_truncated = issue_report._hard_trim_to_limit(
        cached_issue_new_url(),
        environment=issue_report._build_environment_section(hass, coordinator, entry),
        unit="Configured units: 1/1 online\n- Unit 1 (#2): M-WRG-II (-FC), online",
        diagnostics_body="Gateway: connected",
    )
    assert len(url_exact_truncated) == len(truncated_only_url)
    assert parse_qs(urlsplit(url_exact_truncated).query)["diagnostics"] == [
        f"{issue_report._TRUNCATED_MARKER}\n{issue_report._ATTACH_DIAGNOSTICS_REMINDER}"
    ]

    # Boundary where unit fits with reminder only, without room for the truncated marker line.
    single_room = [RoomConfig(key="u1", name="Room 1", profile="ii_fc", slave=2)]
    small_coordinator = _build_coordinator(rooms=single_room, states={"u1": RoomState()})
    reminder_only_url = issue_report._encode_issue_url(
        cached_issue_new_url(),
        environment=issue_report._build_environment_section(hass, small_coordinator, entry),
        unit="Configured units: 1/1 online\n- Unit 1 (#2): M-WRG-II (-FC), online",
        diagnostics=issue_report._ATTACH_DIAGNOSTICS_REMINDER,
    )
    monkeypatch.setattr(issue_report, "MAX_ISSUE_URL_LENGTH", len(reminder_only_url))
    url_exact_reminder = issue_report._hard_trim_to_limit(
        cached_issue_new_url(),
        environment=issue_report._build_environment_section(hass, small_coordinator, entry),
        unit="Configured units: 1/1 online\n- Unit 1 (#2): M-WRG-II (-FC), online",
        diagnostics_body="Gateway: connected",
    )
    assert len(url_exact_reminder) == len(reminder_only_url)
    assert parse_qs(urlsplit(url_exact_reminder).query)["diagnostics"] == [
        issue_report._ATTACH_DIAGNOSTICS_REMINDER
    ]

    # Restore real ceiling and verify last-resort environment trimming.
    monkeypatch.setattr(issue_report, "MAX_ISSUE_URL_LENGTH", MAX_ISSUE_URL_LENGTH)
    monkeypatch.setattr(
        issue_report,
        "_build_environment_section",
        lambda _hass, _coordinator, _entry: "Home Assistant: " + ("E" * 4500),
    )
    url_huge_env = build_issue_report_url(hass, small_coordinator, entry)
    _, params_env = _parse_report_url(url_huge_env)
    assert len(url_huge_env) <= MAX_ISSUE_URL_LENGTH
    assert params_env["unit"] == "... (truncated)"
    assert params_env["diagnostics"] == issue_report._ATTACH_DIAGNOSTICS_REMINDER


def test_self_test_singular_pass_and_healthy_unit_wording(hass: HomeAssistant) -> None:
    """Singular wording is used when exactly one healthy unit or one passing unit collapses."""

    entry = _make_entry(hass)
    rooms = [
        RoomConfig(key="healthy", name="Hall", profile="ii_plain", slave=2),
        RoomConfig(key="bad", name="Bath", profile="ii_fc", slave=3),
    ]
    coordinator = _build_coordinator(
        rooms=rooms,
        states={"healthy": RoomState(supply_air_flow=20), "bad": RoomState(error_status=True)},
        available_keys={"healthy"},
    )
    snapshots = issue_report._collect_unit_snapshots(
        coordinator, now=dt_util.utcnow(), now_monotonic=0.0
    )
    collapsed = issue_report._render_unit_section(snapshots, collapse_healthy=True)
    assert "+ 1 healthy unit omitted (profiles: M-WRG-II)" in collapsed

    compact_st = issue_report._render_self_test_lines(
        ["Unit 1 (#2): PASS (10 ms)", "- Unit 2 (#3): FAIL - timeout"],
        compact_pass=True,
    )
    assert compact_st == ["Self-test:", "- Unit 2 (#3): FAIL - timeout", "+ 1 unit passed"]

    # Blank job-error after sanitization is omitted cleanly.
    url = build_issue_report_url(
        hass,
        coordinator,
        entry,
        self_test_summary_lines=("Unit 1 (#2): PASS (10 ms)",),
    )
    _, params = _parse_report_url(url)
    assert "Self-test:\n- Unit 1 (#2): PASS (10 ms)" in params["diagnostics"]


def test_real_self_test_summary_lines_produce_single_header_and_slave_tag(
    hass: HomeAssistant,
) -> None:
    """Real SelfTestRunner.summary_lines(anonymized_unit_labels(rooms)) avoids duplicate tags."""

    entry = _make_entry(hass)
    rooms = [
        RoomConfig(key="living", name="Secret Living Room", profile="ii_fc", slave=2),
        RoomConfig(key="bath", name="Secret Bathroom", profile="s_plain", slave=3),
    ]
    coordinator = _build_coordinator(
        rooms=rooms,
        states={
            "living": RoomState(software_version=2326, supply_air_flow=30),
            "bath": RoomState(software_version=2100, supply_air_flow=25),
        },
    )
    runner = SelfTestRunner(coordinator)
    runner._snapshot = SelfTestSnapshot(
        status="completed",
        started_at="2026-12-29T10:29:00+00:00",
        finished_at="2026-12-29T10:30:00+00:00",
        target_room_keys=("living", "bath"),
        completed_units=2,
        total_units=2,
        units=(
            SelfTestUnitReport(
                room_key="living",
                slave=2,
                profile="ii_fc",
                verdict="pass",
                started_at="2026-12-29T10:29:00+00:00",
                finished_at="2026-12-29T10:29:30+00:00",
                steps=(
                    SelfTestStepResult("low", 20, 20, 20, 0, 0, 5.0, "pass"),
                    SelfTestStepResult("medium", 50, 50, 50, 0, 0, 5.0, "pass"),
                    SelfTestStepResult("high", 80, 80, 80, 0, 0, 5.0, "pass"),
                ),
                restored=True,
            ),
            SelfTestUnitReport(
                room_key="bath",
                slave=3,
                profile="s_plain",
                verdict="skipped",
                started_at="2026-12-29T10:29:30+00:00",
                finished_at="2026-12-29T10:30:00+00:00",
                steps=(),
                restored=True,
                skip_reason="frost_protection_active",
            ),
        ),
    )

    summary = runner.summary_lines(anonymized_unit_labels(rooms))
    url = build_issue_report_url(
        hass,
        coordinator,
        entry,
        self_test_summary_lines=summary,
    )
    _, params = _parse_report_url(url)
    diag = params["diagnostics"]

    assert "Self-test (completed, 2026-12-29T10:30Z):" in diag
    assert "Self-test:\n" not in diag
    assert "- Unit 1 (#2): PASS (20->20/20, 50->50/50, 80->80/80, restored)" in diag
    assert "- Unit 2 (#3): SKIPPED (frost_protection_active)" in diag
    assert "(#2) (#2)" not in diag
    assert "(#3) (#3)" not in diag
    assert "Secret Living Room" not in unquote(url)
    assert "Secret Bathroom" not in unquote(url)


def test_gateway_identity_unit_metadata_clock_and_cumulative_diagnostics(
    hass: HomeAssistant,
) -> None:
    """Gateway firmware, unit PID/mode/RF, clock/uptime, recycles, and cumulative stats appear."""

    assert issue_report._format_gateway_identity(None) == "unknown"
    assert issue_report._format_gateway_identity(GatewayIdentityInfo()) == "unknown"
    assert (
        issue_report._format_gateway_identity(
            GatewayIdentityInfo(
                product_name="BRDG-02EM23",
                software_version=65332,
                software_build_date="2023-10-18",
            )
        )
        == "BRDG-02EM23, FW 65332 (2023-10-18)"
    )
    assert (
        issue_report._format_gateway_identity(GatewayIdentityInfo(software_version=65332))
        == "FW 65332"
    )
    assert (
        issue_report._format_gateway_identity(GatewayIdentityInfo(software_build_date="2023-10-18"))
        == "(2023-10-18)"
    )

    assert issue_report._format_uptime(30) == "<1m"
    assert issue_report._format_uptime(2520) == "42m"
    assert issue_report._format_uptime(7200) == "2h"
    assert issue_report._format_uptime(11700) == "3h 15m"
    assert issue_report._format_uptime(86400 * 3) == "3d"
    assert issue_report._format_uptime(86400 * 12 + 3600 * 4) == "12d 4h"

    hass.config.time_zone = "Europe/Berlin"
    now = datetime(2026, 12, 19, 10, 0, 0, tzinfo=dt_util.UTC)
    ts = int(now.timestamp())

    synced_parts = issue_report._format_gateway_clock_parts(
        hass,
        GatewayClockStatus(
            utc_timestamp=ts,
            local_timestamp=ts + 3600,
            uptime_seconds=86400 * 2 + 7200,
            dst_type=4,
            tz_offset_minutes=60,
        ),
        now=now,
        sampled_at_utc=now,
    )
    assert synced_parts == ["uptime: 2d 2h", "clock: synced"]

    unset_parts = issue_report._format_gateway_clock_parts(
        hass,
        GatewayClockStatus(
            utc_timestamp=None,
            local_timestamp=None,
            uptime_seconds=None,
            dst_type=0,
            tz_offset_minutes=0,
        ),
        now=now,
        sampled_at_utc=now,
    )
    assert unset_parts == ["clock: unset"]

    tz_mismatch_parts = issue_report._format_gateway_clock_parts(
        hass,
        GatewayClockStatus(
            utc_timestamp=ts,
            local_timestamp=ts,
            uptime_seconds=-5,
            dst_type=0,
            tz_offset_minutes=0,
        ),
        now=now,
        sampled_at_utc=now,
    )
    assert tz_mismatch_parts == ["clock: tz-mismatch"]

    drift_parts = issue_report._format_gateway_clock_parts(
        hass,
        GatewayClockStatus(
            utc_timestamp=ts + 180,
            local_timestamp=ts + 180 + 3600,
            uptime_seconds=120,
            dst_type=4,
            tz_offset_minutes=60,
        ),
        now=now,
        sampled_at_utc=now,
    )
    assert drift_parts == ["uptime: 2m", "clock: drift +180s"]

    cumulative_ok = MagicMock()
    cumulative_ok.diagnostics.return_value = {
        "transport": {
            "request_attempts": 100,
            "request_failures": 0,
            "request_failures_by_category": {"no_answer": 0, "modbus_exception": 0, "other": 0},
            "link_recycles": 0,
        }
    }
    cumulative_bad_shape = MagicMock()
    cumulative_bad_shape.diagnostics.return_value = {"transport": "invalid"}
    cumulative_no_cats = MagicMock()
    cumulative_no_cats.diagnostics.return_value = {
        "transport": {
            "request_attempts": 20,
            "request_failures": 0,
            "request_failures_by_category": "invalid",
            "link_recycles": 1,
        }
    }
    cumulative_errors = MagicMock()
    cumulative_errors.diagnostics.return_value = {
        "transport": {
            "request_attempts": 200,
            "request_failures": 5,
            "request_failures_by_category": {"no_answer": 3, "modbus_exception": 1, "other": 1},
            "link_recycles": 2,
        }
    }

    cumulative_partial = MagicMock()
    cumulative_partial.diagnostics.return_value = {
        "transport": {
            "request_attempts": 50,
            "request_failures": 2,
            "request_failures_by_category": {"no_answer": 2, "modbus_exception": 0, "other": 0},
            "link_recycles": 0,
        }
    }
    assert (
        issue_report._build_cumulative_line(
            _build_coordinator(rooms=[], cumulative_diagnostics=cumulative_partial)
        )
        == "Cumulative: 50 req (96.0% ok, 2 no-answer)"
    )

    assert (
        issue_report._build_cumulative_line(
            _build_coordinator(rooms=[], cumulative_diagnostics=cumulative_ok)
        )
        is None
    )
    assert (
        issue_report._build_cumulative_line(
            _build_coordinator(rooms=[], cumulative_diagnostics=cumulative_bad_shape)
        )
        is None
    )
    assert (
        issue_report._build_cumulative_line(
            _build_coordinator(rooms=[], cumulative_diagnostics=cumulative_no_cats)
        )
        == "Cumulative: 20 req (100.0% ok, 1 recycles)"
    )

    entry = _make_entry(hass)
    room = RoomConfig(
        key="living",
        name="Living Room",
        profile="ii_fc",
        slave=2,
        product_id=51316,
    )
    coordinator = _build_coordinator(
        rooms=[room],
        states={
            "living": RoomState(
                software_version=2326,
                operation_mode="manual",
                rf_signal_strength=-62,
            )
        },
        transport={
            "seconds_since_any_answer": 1.0,
            "request_success_rate": 98.0,
            "mean_response_time_ms": 22.0,
            "consecutive_timeouts": 0,
            "link_recycles": 2,
        },
        gateway_identity=GatewayIdentityInfo(
            product_name="BRDG-02EM23",
            software_version=65332,
            software_build_date="2023-10-18",
        ),
        gateway_clock_status=GatewayClockStatus(
            utc_timestamp=int(dt_util.utcnow().timestamp()),
            local_timestamp=int(dt_util.utcnow().timestamp()) + 3600,
            uptime_seconds=86400 * 5 + 3600 * 2,
            dst_type=4,
            tz_offset_minutes=60,
        ),
        gateway_clock_read_at_utc=dt_util.utcnow(),
        cumulative_diagnostics=cumulative_errors,
    )

    url = build_issue_report_url(hass, coordinator, entry)
    _, params = _parse_report_url(url)

    assert "Gateway firmware: BRDG-02EM23, FW 65332 (2023-10-18)" in params["environment"]
    assert f"Python: {platform.python_version()}" in params["environment"]
    assert (
        "- Unit 1 (#2): M-WRG-II (-FC), PID 51316, FW 2326, online, mode=manual, RF -62 dBm"
        in params["unit"]
    )
    assert "recycles: 2" in params["diagnostics"]
    assert "uptime: 5d 2h" in params["diagnostics"]
    assert "clock: synced" in params["diagnostics"]
    assert (
        "Cumulative: 200 req (97.5% ok, 3 no-answer, 1 modbus-exc, 1 other-err, 2 recycles)"
        in params["diagnostics"]
    )
