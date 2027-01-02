"""Home Assistant demo onboarding, registry setup, and Recorder history seeding."""

from __future__ import annotations

import asyncio
import contextlib
import json
import math
import re
import shutil
import socket
import sqlite3
import time
from collections.abc import Callable, Mapping, Sequence
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Final, TypedDict
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

import aiohttp

from tools._screenshots.fixtures import (
    FixturePreset,
    FixtureUnitSpec,
    get_fixture_preset,
)

if TYPE_CHECKING:
    from tools.mock_gateway import RtuTcpMockGateway

REPO_ROOT: Final = Path(__file__).resolve().parent.parent.parent

MOCK_GATEWAY_HOST: Final = "127.0.0.1"
MOCK_GATEWAY_PORT: Final = 15020
HA_PORT: Final = 18124
BASE_URL: Final = f"http://127.0.0.1:{HA_PORT}"
CLIENT_ID: Final = f"{BASE_URL}/"

# Fixed daytime anchor (10:00 CET = 09:00 UTC) so 24h charts, filter due dates,
# and activity log timestamps stay deterministic across runs and developer timezones.
DEMO_TIMEZONE: Final = "Europe/Berlin"
DEMO_FIXED_NOW: Final = datetime(2026, 12, 19, 10, 0, 0, tzinfo=ZoneInfo(DEMO_TIMEZONE))
DEMO_FIXED_NOW_UTC: Final = DEMO_FIXED_NOW.astimezone(UTC)

_LOOPBACK_HOSTS: Final[frozenset[str]] = frozenset({"127.0.0.1", "::1", "localhost"})
_MAX_ERROR_SNIPPET_CHARS: Final[int] = 400
_BEARER_SECRET_RE: Final[re.Pattern[str]] = re.compile(r"(?i)\bBearer\s+[^\s\"'`,;)}\]]+")
_KV_SECRET_RE: Final[re.Pattern[str]] = re.compile(
    r"""(?i)(["']?(?<![A-Za-z0-9_])(?:access_token|refresh_token|auth_code|password|client_secret|api_key|token|secret)["']?\s*[:=]\s*["']?)([^"'\s,}\]]+)(["']?)"""
)


def _validate_base_url(base_url: str) -> str:
    """Validate that ``base_url`` targets an HTTP(S) loopback host with no credentials or path."""
    if any(ch in base_url for ch in ("\r", "\n", "\x00")):
        raise ValueError(f"Base URL contains disallowed control characters: {base_url!r}")
    parts = urlsplit(base_url)
    if parts.scheme not in {"http", "https"}:
        raise ValueError(f"Unsupported base URL scheme: {base_url!r}")
    if parts.username is not None or parts.password is not None:
        raise ValueError("Base URL must not embed credentials")
    if parts.query or parts.fragment or parts.path not in {"", "/"}:
        raise ValueError(f"Base URL must not include path, query, or fragment: {base_url!r}")
    host = (parts.hostname or "").lower()
    if host not in _LOOPBACK_HOSTS:
        raise ValueError(f"Refusing non-loopback demo host {host!r}; expected loopback address")
    # Accessing parts.port validates the numeric range 0..65535 when a port is specified.
    port = parts.port
    if port is not None and port <= 0:
        raise ValueError(f"Invalid port in base URL: {base_url!r}")
    return base_url.rstrip("/")


def _redact_secrets(text: str, secrets: Sequence[str] = ()) -> str:
    """Scrub known secret tokens and common credential patterns from error or log snippets."""
    redacted = text
    for secret in secrets:
        if secret:
            redacted = redacted.replace(secret, "[REDACTED]")
    redacted = _BEARER_SECRET_RE.sub("Bearer [REDACTED]", redacted)
    return _KV_SECRET_RE.sub(r"\1[REDACTED]\3", redacted)


def find_available_port(host: str, preferred: int, *, max_probes: int = 50) -> int:
    """Return ``preferred`` if free on ``host``, otherwise the next available TCP port."""
    if preferred <= 0 or preferred > 65535:
        raise ValueError(f"Preferred port must be in 1..65535, got {preferred}")
    upper = min(65535, preferred + max(1, max_probes) - 1)
    for port in range(preferred, upper + 1):
        with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as sock:
            try:
                sock.bind((host, port))
            except OSError:
                continue
            return port
    raise OSError(f"No free TCP port found on {host} in range {preferred}..{upper}")


def _build_demo_configuration_yaml(ha_port: int = HA_PORT) -> str:
    """Return offline demo configuration.yaml bound to ``127.0.0.1:ha_port``."""
    return f"""\
homeassistant:
  name: Meltem Demo
  unit_system: metric
  time_zone: {DEMO_TIMEZONE}

http:
  server_host: 127.0.0.1
  server_port: {ha_port}

config:
diagnostics:
frontend:
history:
logbook:
lovelace:
my:
person:
recorder:
  commit_interval: 1
  auto_purge: false
  auto_repack: false
repairs:
system_health:

automation: !include automations.yaml
"""


# Explicit offline components instead of default_config so local LAN discovery
# (zeroconf/ssdp/dhcp/bluetooth) never leaks personal devices into screenshots.
# Bind explicitly to 127.0.0.1 so the ephemeral demo instance is never exposed on the LAN.
_DEMO_CONFIGURATION_YAML: Final = _build_demo_configuration_yaml(HA_PORT)


def _as_json_object(value: object, *, context: str) -> dict[str, object]:
    """Narrow a decoded JSON value to a string-keyed dictionary."""
    if not isinstance(value, dict):
        raise RuntimeError(f"Expected JSON object for {context}, got {type(value).__name__}")
    result: dict[str, object] = {str(key): item for key, item in value.items()}
    return result


def _as_object_list(value: object) -> list[dict[str, object]]:
    """Narrow a decoded JSON sequence to a list of string-keyed dictionaries."""
    if not isinstance(value, list):
        return []
    return [
        {str(key): item for key, item in entry.items()}
        for entry in value
        if isinstance(entry, dict)
    ]


class _DemoMetadata(TypedDict):
    """Resolved Home Assistant registry identifiers for the demo Meltem devices."""

    gatewayId: str
    unitBySlave: dict[str, str]
    byDevice: dict[str, dict[str, str]]
    livingPath: str


@dataclass(slots=True)
class _DemoClient:
    """Persistent keep-alive HTTP and WebSocket client for the local demo HA instance."""

    session: aiohttp.ClientSession
    token: str | None = field(default=None, repr=False)
    base_url: str = field(default_factory=lambda: BASE_URL)
    _ws: aiohttp.ClientWebSocketResponse | None = field(default=None, repr=False)
    _ws_id: int = 0
    _ws_lock: asyncio.Lock = field(default_factory=asyncio.Lock, repr=False)
    _secrets: list[str] = field(default_factory=list, init=False, repr=False)

    def __post_init__(self) -> None:
        self.base_url = _validate_base_url(self.base_url)
        if self.token:
            self.register_secret(self.token)

    def register_secret(self, secret: str | None) -> None:
        """Track a secret value so error snippets never leak it."""
        if secret and secret not in self._secrets:
            self._secrets.append(secret)

    def _redact(self, text: str) -> str:
        secrets = list(self._secrets)
        if self.token and self.token not in secrets:
            secrets.append(self.token)
        return _redact_secrets(text, secrets)

    async def close(self) -> None:
        ws = self._ws
        self._ws = None
        if ws is not None and not ws.closed:
            await ws.close()

    async def http_json(
        self,
        method: str,
        path: str,
        payload: Mapping[str, object] | None = None,
        *,
        token: str | None = None,
        timeout_s: float | None = None,
    ) -> object:
        auth_token = token if token is not None else self.token
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if auth_token:
            self.register_secret(auth_token)
            headers["Authorization"] = f"Bearer {auth_token}"
        request_ctx = (
            self.session.request(
                method,
                f"{self.base_url}{path}",
                json=payload,
                headers=headers,
                timeout=aiohttp.ClientTimeout(total=timeout_s),
            )
            if timeout_s is not None
            else self.session.request(
                method,
                f"{self.base_url}{path}",
                json=payload,
                headers=headers,
            )
        )
        async with request_ctx as resp:
            body = await resp.text()
            if resp.status >= 400:
                snippet = self._redact(body[:_MAX_ERROR_SNIPPET_CHARS])
                raise RuntimeError(f"HTTP {resp.status} on {method} {path}: {snippet}")
            raw: object = json.loads(body) if body else {}
            return raw

    async def post_form(self, path: str, form: Mapping[str, str]) -> dict[str, object]:
        async with self.session.post(f"{self.base_url}{path}", data=form) as resp:
            body = await resp.text()
            if resp.status >= 400:
                snippet = self._redact(body[:_MAX_ERROR_SNIPPET_CHARS])
                raise RuntimeError(f"HTTP {resp.status} on POST {path}: {snippet}")
            raw: object = json.loads(body) if body else {}
            return _as_json_object(raw, context=f"POST {path}")

    async def _ensure_ws(self) -> aiohttp.ClientWebSocketResponse:
        if self._ws is not None and not self._ws.closed:
            return self._ws
        if not self.token:
            raise RuntimeError("WS command requires an authenticated access token")
        self.register_secret(self.token)
        ws_scheme = "wss://" if self.base_url.startswith("https://") else "ws://"
        ws_url = f"{ws_scheme}{self.base_url.split('://', 1)[1]}/api/websocket"
        ws = await self.session.ws_connect(ws_url)
        try:
            hello = _as_json_object(await ws.receive_json(timeout=30.0), context="WS hello")
            if hello.get("type") != "auth_required":
                raise RuntimeError(f"Unexpected WS hello: {self._redact(str(hello))}")
            await ws.send_json({"type": "auth", "access_token": self.token})
            auth_res = _as_json_object(
                await ws.receive_json(timeout=30.0), context="WS auth response"
            )
            if auth_res.get("type") != "auth_ok":
                raise RuntimeError(f"WS auth failed: {self._redact(str(auth_res))}")
        except BaseException:
            await ws.close()
            raise
        self._ws = ws
        self._ws_id = 0
        return ws

    async def ws_command(self, payload: Mapping[str, object]) -> dict[str, object]:
        """Send an authenticated WebSocket command over a reused connection."""
        async with self._ws_lock:
            reused = self._ws is not None and not self._ws.closed
            ws = await self._ensure_ws()
            self._ws_id += 1
            msg_id = self._ws_id
            try:
                try:
                    await ws.send_json({"id": msg_id, **payload})
                except ConnectionError, aiohttp.ClientError:
                    if not reused:
                        raise
                    await self.close()
                    ws = await self._ensure_ws()
                    self._ws_id += 1
                    msg_id = self._ws_id
                    await ws.send_json({"id": msg_id, **payload})
                while True:
                    msg = _as_json_object(
                        await ws.receive_json(timeout=30.0), context="WS response"
                    )
                    if msg.get("id") == msg_id:
                        break
            except BaseException:
                await self.close()
                raise
            if not msg.get("success"):
                snippet = self._redact(str(msg)[:_MAX_ERROR_SNIPPET_CHARS])
                raise RuntimeError(f"WS command failed: {snippet}")
            return msg


def _prepare_demo_dir(demo_dir: Path, *, ha_port: int = HA_PORT) -> None:
    """Populate a fresh temporary Home Assistant config directory for the demo run."""
    (demo_dir / "configuration.yaml").write_text(
        _build_demo_configuration_yaml(ha_port), encoding="utf-8"
    )
    (demo_dir / "automations.yaml").write_text("[]\n", encoding="utf-8")
    cc_dir = demo_dir / "custom_components"
    cc_dir.mkdir(exist_ok=True)
    src_component = REPO_ROOT / "custom_components" / "meltem_ventilation"
    dst_component = cc_dir / "meltem_ventilation"
    try:
        dst_component.symlink_to(src_component, target_is_directory=True)
    except OSError:
        shutil.copytree(
            src_component,
            dst_component,
            ignore=shutil.ignore_patterns("__pycache__"),
        )


async def _wait_for_ha(
    client: _DemoClient,
    timeout_s: float = 90.0,
    *,
    proc: asyncio.subprocess.Process | None = None,
) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        if proc is not None and proc.returncode is not None:
            raise RuntimeError(
                f"Home Assistant demo process exited early with code {proc.returncode}"
            )
        try:
            await client.http_json("GET", "/api/onboarding", token="")
            return
        except aiohttp.ClientConnectorError as err:
            if isinstance(err.os_error, PermissionError):
                raise err.os_error from err
            await asyncio.sleep(0.15)
        except PermissionError:
            raise
        except OSError, aiohttp.ClientError, json.JSONDecodeError, ValueError, RuntimeError:
            await asyncio.sleep(0.15)
    raise TimeoutError("Home Assistant did not become ready in time")


async def _complete_onboarding(client: _DemoClient) -> dict[str, object]:
    client_id = f"{client.base_url.rstrip('/')}/"
    user_resp = _as_json_object(
        await client.http_json(
            "POST",
            "/api/onboarding/users",
            {
                "client_id": client_id,
                "name": "Meltem Demo",
                "username": "demo",
                "password": "demo-password-123",
                "language": "en",
            },
            token="",
        ),
        context="onboarding user",
    )
    auth_code = str(user_resp["auth_code"])
    client.register_secret(auth_code)
    tokens = await client.post_form(
        "/auth/token",
        {
            "grant_type": "authorization_code",
            "code": auth_code,
            "client_id": client_id,
        },
    )
    client.token = str(tokens["access_token"])
    client.register_secret(client.token)
    if refresh_token := tokens.get("refresh_token"):
        client.register_secret(str(refresh_token))
    await client.http_json("POST", "/api/onboarding/core_config", {})
    await client.http_json("POST", "/api/onboarding/analytics", {})
    await client.http_json(
        "POST",
        "/api/onboarding/integration",
        {"client_id": client_id, "redirect_uri": client_id},
    )
    # Promote migrated YAML http.server_port from pending -> stable so HA's
    # <dialog-http-pending-config> overlay never blocks Playwright interactions.
    with contextlib.suppress(RuntimeError):
        await client.ws_command({"type": "http/config/promote"})
    return dict(tokens)


async def _create_meltem_entry_via_rest(
    client: _DemoClient,
    preset: FixturePreset | None = None,
    *,
    gateway_port: int = MOCK_GATEWAY_PORT,
) -> None:
    """Create the demo Meltem Modbus config entry via REST when setup wizard shots are skipped."""
    flow = _as_json_object(
        await client.http_json(
            "POST",
            "/api/config/config_entries/flow",
            {"handler": "meltem_ventilation"},
        ),
        context="config entry flow",
    )
    step2 = await client.http_json(
        "POST",
        f"/api/config/config_entries/flow/{flow['flow_id']}",
        {
            "connection_type": "rtu_over_tcp",
            "host": MOCK_GATEWAY_HOST,
            "network_port": gateway_port,
        },
    )
    if not isinstance(step2, dict) or step2.get("type") != "form":
        raise RuntimeError(f"Expected Meltem profile form step, got: {step2!r}")
    raw_schema = step2.get("data_schema")
    payload: dict[str, object] = {
        str(spec["name"]): spec["default"]
        for spec in (raw_schema if isinstance(raw_schema, list) else ())
        if isinstance(spec, dict) and "name" in spec and "default" in spec
    }
    if preset is not None:
        for unit in preset.units:
            field_name = f"slave_{unit.slave}"
            if field_name in payload:
                payload[field_name] = unit.profile
    final = await client.http_json(
        "POST", f"/api/config/config_entries/flow/{flow['flow_id']}", payload
    )
    if not isinstance(final, dict) or final.get("type") != "create_entry":
        raise RuntimeError(f"Expected Meltem config flow to create entry, got: {final!r}")


async def _wait_for_populated_entities(
    client: _DemoClient,
    required_counts: tuple[tuple[str, int], ...],
    timeout_s: float = 45.0,
) -> list[dict[str, object]]:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        states = _as_object_list(await client.http_json("GET", "/api/states"))
        eids = [
            entity_id
            for s in states
            if isinstance(entity_id := s.get("entity_id"), str)
            and s.get("state") not in (None, "", "unknown", "unavailable")
            and "meltem" in entity_id
        ]
        if all(
            sum(1 for eid in eids if eid.endswith(suffix)) >= min_count
            for suffix, min_count in required_counts
        ):
            return states
        await asyncio.sleep(0.15)
    raise TimeoutError(f"Timed out waiting for populated Meltem entities: {required_counts}")


def _required_initial_entity_counts(preset: FixturePreset) -> tuple[tuple[str, int], ...]:
    """Return entity suffixes that must populate after initial setup for ``preset``."""
    unit_count = len(preset.units)
    climate_count = len(preset.climate_units)
    counts: list[tuple[str, int]] = [
        ("exhaust_temperature", unit_count),
        ("total_supply_air_flow", 1),
        ("weekly_schedule", unit_count),
        ("sensor_control", unit_count),
    ]
    if climate_count > 0:
        counts.extend(
            (
                ("extract_air_temperature", climate_count),
                ("supply_air_temperature", climate_count),
                ("outdoor_air_temperature", climate_count),
                ("heat_recovery_efficiency", climate_count),
            )
        )
    return tuple(counts)


def _required_post_config_entity_counts(
    preset: FixturePreset,
) -> tuple[tuple[str, int], ...]:
    """Return enabled entity suffixes that must populate after device/optional-entity setup."""
    unit_count = len(preset.units)
    counts: list[tuple[str, int]] = [("days_until_filter_change", unit_count)]
    ext_units = sum(1 for unit in preset.units if "external_input_level" in unit.optional_entities)
    if ext_units > 0:
        counts.append(("external_control_input_level", ext_units))
    if "gateway_heat_recovery_power" in preset.gateway_optional_entities:
        counts.append(("total_heat_recovery_power", 1))
    return tuple(counts)


def _collect_enabled_entities_by_device(
    registry_entries: Sequence[Mapping[str, object]],
) -> dict[str, dict[str, str]]:
    """Index enabled registry entities as ``{device_id: {translation_key: entity_id}}``."""
    by_device: dict[str, dict[str, str]] = {}
    for ent in registry_entries:
        ent_dev_id = ent.get("device_id")
        if not ent_dev_id or ent.get("disabled_by"):
            continue
        dev_map = by_device.setdefault(str(ent_dev_id), {})
        dev_map[str(ent.get("translation_key") or ent["entity_id"])] = str(ent["entity_id"])
    return by_device


async def _enable_preset_optional_entities(
    client: _DemoClient,
    preset: FixturePreset,
    *,
    gateway_id: str,
    unit_by_slave: Mapping[str, str],
    registry_entries: Sequence[Mapping[str, object]],
) -> int:
    """Enable disabled-by-default entities requested by ``preset`` and return count enabled."""
    wanted_by_device: dict[str, set[str]] = {}
    if preset.gateway_optional_entities:
        wanted_by_device[gateway_id] = set(preset.gateway_optional_entities)
    for unit in preset.units:
        if unit.optional_entities and (dev_id := unit_by_slave.get(str(unit.slave))):
            wanted_by_device[dev_id] = set(unit.optional_entities)
    if not wanted_by_device:
        return 0

    to_enable: list[str] = []
    for ent in registry_entries:
        ent_dev_id = ent.get("device_id")
        if not ent_dev_id or not ent.get("disabled_by"):
            continue
        wanted = wanted_by_device.get(str(ent_dev_id))
        if wanted and str(ent.get("translation_key") or "") in wanted:
            to_enable.append(str(ent["entity_id"]))

    for entity_id in to_enable:
        await client.ws_command(
            {
                "type": "config/entity_registry/update",
                "entity_id": entity_id,
                "disabled_by": None,
            }
        )
    return len(to_enable)


async def _wait_until_house_settled(
    client: _DemoClient,
    *,
    expected_online_units: int | None = None,
    timeout_s: float = 30.0,
) -> None:
    """Wait until the Meltem coordinator reports zero pending writes and all units online."""
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        res = await client.ws_command(
            {"type": "meltem_ventilation/house_overview", "language": "en"}
        )
        raw_result = res.get("result")
        result: Mapping[str, object] = raw_result if isinstance(raw_result, Mapping) else {}
        raw_pending = result.get("pending_unit_count")
        pending = (
            raw_pending if isinstance(raw_pending, int) and not isinstance(raw_pending, bool) else 0
        )
        raw_online = result.get("online_unit_count")
        online = (
            raw_online if isinstance(raw_online, int) and not isinstance(raw_online, bool) else 0
        )
        if pending == 0 and (expected_online_units is None or online >= expected_online_units):
            return
        await asyncio.sleep(0.15)


async def _assign_demo_areas_and_devices(
    client: _DemoClient,
    preset: FixturePreset,
) -> tuple[str, dict[str, str]]:
    """Create demo areas and assign names/areas to the Meltem gateway and units."""
    areas_res = await client.ws_command({"type": "config/area_registry/list"})
    areas = _as_object_list(areas_res.get("result"))

    async def _ensure_area(name: str, icon: str) -> str:
        existing = next((a for a in areas if a.get("name") == name), None)
        if existing is not None:
            return str(existing["area_id"])
        created = await client.ws_command(
            {"type": "config/area_registry/create", "name": name, "icon": icon}
        )
        area_obj = _as_json_object(created.get("result"), context="area creation")
        areas.append(area_obj)
        return str(area_obj["area_id"])

    utility_area_id = await _ensure_area("Utility Room", "mdi:home-automation")
    unit_area_ids = {
        unit.key: await _ensure_area(unit.area_name, unit.area_icon) for unit in preset.units
    }

    devices_res = await client.ws_command({"type": "config/device_registry/list"})
    meltem_devices = [
        d for d in _as_object_list(devices_res.get("result")) if d.get("manufacturer") == "Meltem"
    ]

    gateway_id: str | None = None
    unit_by_slave: dict[str, str] = {}
    for dev in meltem_devices:
        name = str(dev.get("name") or "")
        dev_id = str(dev["id"])
        if "Gateway" in name:
            gateway_id = dev_id
            await client.ws_command(
                {
                    "type": "config/device_registry/update",
                    "device_id": dev_id,
                    "area_id": utility_area_id,
                }
            )
            continue
        for unit in preset.units:
            if unit.setup_code_token in name:
                unit_by_slave[str(unit.slave)] = dev_id
                await client.ws_command(
                    {
                        "type": "config/device_registry/update",
                        "device_id": dev_id,
                        "name_by_user": unit.display_name,
                        "area_id": unit_area_ids[unit.key],
                    }
                )
                break

    expected_slaves = [str(unit.slave) for unit in preset.units]
    missing_slaves = [slave for slave in expected_slaves if slave not in unit_by_slave]
    if gateway_id is None or missing_slaves:
        raise RuntimeError(
            f"Expected Meltem gateway and units {'/'.join(expected_slaves)}, "
            f"got gateway={gateway_id!r}, units={sorted(unit_by_slave)!r}"
        )
    return gateway_id, unit_by_slave


def _resolve_primary_room_path(
    house_payload: Mapping[str, object],
    *,
    primary_slave: str,
    primary_device_id: str,
) -> str:
    """Resolve the Lovelace room subview slug for the fixture's primary unit."""
    house_units = _as_object_list(house_payload.get("units"))
    primary_unit_payload = next(
        (
            u
            for u in house_units
            if u.get("device_id") == primary_device_id or u.get("key") == f"slave_{primary_slave}"
        ),
        None,
    )
    living_path = primary_unit_payload.get("navigation_path") if primary_unit_payload else None
    if not isinstance(living_path, str) or not living_path:
        raise RuntimeError(
            f"Could not resolve livingPath from house_overview units: {house_units!r}"
        )
    return living_path


async def _apply_unit_initial_controls(
    client: _DemoClient,
    preset: FixturePreset,
    *,
    unit_by_slave: Mapping[str, str],
    by_device: Mapping[str, Mapping[str, str]],
) -> None:
    """Apply link-airflow switches and initial balanced airflow commands declared on ``preset``."""
    for unit in preset.units:
        dev_id = unit_by_slave[str(unit.slave)]
        dev_entities = by_device.get(dev_id, {})
        if unit.link_airflow and (link_entity := dev_entities.get("link_airflow")):
            await client.http_json(
                "POST", "/api/services/switch/turn_on", {"entity_id": link_entity}
            )
            await asyncio.sleep(0.25)
        if unit.initial_balanced_airflow is not None:
            await client.http_json(
                "POST",
                "/api/services/meltem_ventilation/set_airflow",
                {
                    "device_id": dev_id,
                    "supply_airflow": unit.initial_balanced_airflow,
                    "extract_airflow": unit.initial_balanced_airflow,
                },
            )


async def _create_demo_automations(
    client: _DemoClient,
    *,
    gateway_id: str,
    unit_device_ids: list[str],
) -> None:
    """Register the two sample Meltem automations shown on device pages."""
    await asyncio.gather(
        client.http_json(
            "POST",
            "/api/config/automation/config/meltem_demo_filter_reminder",
            {
                "alias": "Ventilation: Filter change reminder",
                "description": "Notify when a Meltem unit reports that a filter change is due.",
                "triggers": [
                    {
                        "trigger": "meltem_ventilation.filter_change_due",
                        "target": {"device_id": unit_device_ids},
                    }
                ],
                "conditions": [],
                "actions": [
                    {
                        "action": "persistent_notification.create",
                        "data": {
                            "title": "Meltem Ventilation · Filter Change Due",
                            "message": "Replace the G4/F7 filters on the reported Meltem unit.",
                        },
                    }
                ],
                "mode": "single",
            },
        ),
        client.http_json(
            "POST",
            "/api/config/automation/config/meltem_demo_night_setback",
            {
                "alias": "Ventilation: Quiet night airflow (25 m³/h)",
                "description": "Reduce all Meltem units to quiet balanced airflow at 22:30.",
                "triggers": [{"trigger": "time", "at": "22:30:00"}],
                "conditions": [],
                "actions": [
                    {
                        "action": "meltem_ventilation.set_airflow",
                        "target": {"device_id": gateway_id},
                        "data": {"supply_airflow": 25, "extract_airflow": 25},
                    }
                ],
                "mode": "single",
            },
        ),
    )


def _is_device_config_hub_synced(
    hub_payload: Mapping[str, object],
    *,
    expected_units: int,
) -> bool:
    """Return True when every unit in ``device_config_hub`` has synced tags and schedule."""
    if hub_payload.get("found") is not True:
        return False
    units = _as_object_list(hub_payload.get("units"))
    if len(units) < expected_units:
        return False
    for unit in units:
        if unit.get("schedule_synced") is not True:
            return False
        synced_raw = unit.get("synced_tag_count")
        total_raw = unit.get("total_tag_count")
        synced = (
            synced_raw if isinstance(synced_raw, int) and not isinstance(synced_raw, bool) else 0
        )
        total = total_raw if isinstance(total_raw, int) and not isinstance(total_raw, bool) else 0
        if total <= 0 or synced < total:
            return False
    return True


async def _sync_demo_device_settings(
    client: _DemoClient,
    preset: FixturePreset,
    *,
    unit_by_slave: Mapping[str, str],
    timeout_s: float = 120.0,
) -> None:
    """Sync persistent device settings and weekly schedules before screenshot capture."""
    per_unit_timeout_s = max(120.0, timeout_s)
    for unit in preset.units:
        dev_id = unit_by_slave[str(unit.slave)]
        await client.http_json(
            "POST",
            "/api/services/meltem_ventilation/sync_device_settings",
            {"unit": dev_id, "include_schedule": True},
            timeout_s=per_unit_timeout_s,
        )

    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        res = await client.ws_command(
            {"type": "meltem_ventilation/device_config_hub", "language": "en"}
        )
        raw_result = res.get("result")
        payload: Mapping[str, object] = raw_result if isinstance(raw_result, Mapping) else {}
        if _is_device_config_hub_synced(payload, expected_units=len(preset.units)):
            return
        await asyncio.sleep(0.2)
    raise TimeoutError(
        f"Timed out waiting for Meltem device settings and schedules to finish syncing "
        f"for {len(preset.units)} unit(s)"
    )


async def _apply_demo_building_physics(
    client: _DemoClient,
    preset: FixturePreset,
    house_payload: Mapping[str, object],
) -> None:
    """Configure DIN 1946-6 living area and room volumes when specified by the fixture."""
    settings_patch: dict[str, object] = {}
    if preset.living_area_m2 is not None:
        settings_patch["living_area_m2"] = preset.living_area_m2
        settings_patch["din_insulation_level"] = preset.din_insulation_level
    key_by_slave: dict[int, str] = {}
    for unit_obj in _as_object_list(house_payload.get("units")):
        raw_slave = unit_obj.get("slave")
        raw_key = unit_obj.get("key")
        if isinstance(raw_slave, int) and isinstance(raw_key, str) and raw_key.strip():
            key_by_slave[raw_slave] = raw_key.strip()
    room_volumes = {
        key_by_slave.get(unit.slave, f"slave_{unit.slave}"): unit.room_volume_m3
        for unit in preset.units
        if unit.room_volume_m3 is not None
    }
    if room_volumes:
        settings_patch["room_volumes_m3"] = room_volumes
    if not settings_patch:
        return
    msg: dict[str, object] = {
        "type": "meltem_ventilation/set_integration_settings",
        "settings": settings_patch,
        "language": "en",
    }
    entry_id = house_payload.get("entry_id")
    if isinstance(entry_id, str) and entry_id.strip():
        msg["entry_id"] = entry_id.strip()
    await client.ws_command(msg)


async def _configure_demo_devices_and_dashboard(
    client: _DemoClient,
    preset: FixturePreset | None = None,
) -> _DemoMetadata:
    """Rename units, assign areas, enable optional entities, and create demo automations."""
    active_preset = preset if preset is not None else get_fixture_preset("default")
    gateway_id, unit_by_slave = await _assign_demo_areas_and_devices(client, active_preset)

    entities_res = await client.ws_command({"type": "config/entity_registry/list"})
    registry_entries = _as_object_list(entities_res.get("result"))
    enabled_count = await _enable_preset_optional_entities(
        client,
        active_preset,
        gateway_id=gateway_id,
        unit_by_slave=unit_by_slave,
        registry_entries=registry_entries,
    )

    house_res = await client.ws_command(
        {"type": "meltem_ventilation/house_overview", "language": "en"}
    )
    raw_house = house_res.get("result")
    house_payload: Mapping[str, object] = raw_house if isinstance(raw_house, Mapping) else {}
    if enabled_count > 0:
        # Let Home Assistant's debounced entity-registry auto-reload (shortened in
        # ``_run_demo_hass``) fire once cleanly rather than racing a manual reload.
        await asyncio.sleep(0.6)
        await _wait_for_populated_entities(
            client,
            _required_initial_entity_counts(active_preset)
            + _required_post_config_entity_counts(active_preset),
            timeout_s=60.0,
        )
        entities_res = await client.ws_command({"type": "config/entity_registry/list"})
        registry_entries = _as_object_list(entities_res.get("result"))
        house_res = await client.ws_command(
            {"type": "meltem_ventilation/house_overview", "language": "en"}
        )
        raw_house = house_res.get("result")
        house_payload = raw_house if isinstance(raw_house, Mapping) else {}

    by_device = _collect_enabled_entities_by_device(registry_entries)
    primary_slave = str(active_preset.primary_unit_slave)
    living_path = _resolve_primary_room_path(
        house_payload,
        primary_slave=primary_slave,
        primary_device_id=unit_by_slave[primary_slave],
    )
    await _apply_unit_initial_controls(
        client, active_preset, unit_by_slave=unit_by_slave, by_device=by_device
    )
    await _create_demo_automations(
        client,
        gateway_id=gateway_id,
        unit_device_ids=[unit_by_slave[str(unit.slave)] for unit in active_preset.units],
    )
    await _apply_demo_building_physics(client, active_preset, house_payload)
    await _wait_until_house_settled(client, expected_online_units=len(active_preset.units))
    await _sync_demo_device_settings(client, active_preset, unit_by_slave=unit_by_slave)
    return {
        "gatewayId": gateway_id,
        "unitBySlave": unit_by_slave,
        "byDevice": by_device,
        "livingPath": living_path,
    }


async def _apply_post_setup_fixture_states(
    gateway: RtuTcpMockGateway,
    client: _DemoClient,
    preset: FixturePreset,
    metadata: _DemoMetadata,
    *,
    timeout_s: float = 60.0,
) -> None:
    """Apply operational transitions (intensive overrides, unpaired units) after initial sync."""
    expected_intensive: list[str] = []
    expected_offline: list[str] = []

    for unit in preset.units:
        dev_id = metadata["unitBySlave"].get(str(unit.slave))
        dev_entities = metadata["byDevice"].get(dev_id, {}) if dev_id else {}
        if unit.post_setup_registers:
            for reg_str, value in unit.post_setup_registers.items():
                gateway.model.set_register(unit.slave, int(reg_str), value)
            if ent := dev_entities.get("intensive"):
                expected_intensive.append(ent)
        if not unit.paired:
            gateway.model.unpair(unit.slave)
            if ent := dev_entities.get("connectivity"):
                expected_offline.append(ent)

    if not expected_intensive and not expected_offline:
        return

    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        states = _as_object_list(await client.http_json("GET", "/api/states"))
        by_id = {str(item["entity_id"]): str(item["state"]) for item in states}
        intensive_ok = all(by_id.get(eid) == "on" for eid in expected_intensive)
        offline_ok = all(by_id.get(eid) == "off" for eid in expected_offline)
        if intensive_ok and offline_ok:
            return
        await asyncio.sleep(0.25)
    raise TimeoutError(
        "Timed out waiting for post-setup fixture state transitions: "
        f"intensive={expected_intensive!r}, offline={expected_offline!r}"
    )


@dataclass(frozen=True, slots=True)
class _RoomCurveSpec:
    """Parameters defining deterministic 24h demo telemetry for one ventilation unit."""

    indoor_base: float
    indoor_final: float
    supply_eff: float
    supply_final: float
    exhaust_frac: float
    exhaust_final: float
    hrv_base: float
    hrv_amp: float
    hrv_phase: float
    hrv_final: float
    rh_fn: Callable[[int, int], int]
    supply_flow_fn: Callable[[int, int], int]
    extract_flow_fn: Callable[[int, int], int]
    indoor_bump: tuple[float, float, float] | None = None
    co2_fn: Callable[[int, int], int] | None = None
    co2_supply_fn: Callable[[int, int], int] | None = None
    voc_supply_fn: Callable[[int, int], int] | None = None
    voc_extract_fn: Callable[[int, int], int] | None = None
    outdoor_final: float = 7.4
    include_balance_zero: bool = False


def _demo_outdoor_temp(i: int, steps: int, *, final_val: float = 7.4) -> float:
    if steps <= 1 or i == steps - 1:
        return round(final_val, 1)
    frac = i / (steps - 1)
    base = final_val - 2.0
    return round(base + 2.0 * math.cos((1.0 - frac) * 2.0 * math.pi), 1)


def _demo_indoor_temp(spec: _RoomCurveSpec, i: int, steps: int) -> float:
    if steps <= 1 or i == steps - 1:
        return round(spec.indoor_final, 1)
    frac = i / (steps - 1)
    bump = 0.0
    if spec.indoor_bump is not None:
        height, center, width = spec.indoor_bump
        bump = height * math.exp(-(((frac - center) / width) ** 2))
    val = spec.indoor_base + 0.5 * math.cos((1.0 - frac) * 2.0 * math.pi) + bump
    return round(val, 1)


def _demo_derived_temp(
    spec: _RoomCurveSpec, factor: float, final_val: float, i: int, steps: int
) -> float:
    if steps <= 1 or i == steps - 1:
        return round(final_val, 1)
    indoor = _demo_indoor_temp(spec, i, steps)
    outdoor = _demo_outdoor_temp(i, steps, final_val=spec.outdoor_final)
    return round(outdoor + factor * (indoor - outdoor), 1)


def _demo_hrv_efficiency(spec: _RoomCurveSpec, i: int, steps: int) -> float:
    if steps <= 1 or i == steps - 1:
        return spec.hrv_final
    frac = i / (steps - 1)
    return round(
        spec.hrv_base + spec.hrv_amp * math.sin((frac + spec.hrv_phase) * 2.0 * math.pi), 1
    )


def _demo_thermal_power(spec: _RoomCurveSpec, i: int, steps: int, *, is_loss: bool) -> float:
    indoor = _demo_indoor_temp(spec, i, steps)
    outdoor = _demo_outdoor_temp(i, steps, final_val=spec.outdoor_final)
    supply = _demo_derived_temp(spec, spec.supply_eff, spec.supply_final, i, steps)
    flow = min(spec.supply_flow_fn(i, steps), spec.extract_flow_fn(i, steps))
    delta = max(0.0, indoor - supply) if is_loss else max(0.0, supply - outdoor)
    return round(0.34 * flow * delta, 1)


def _living_flow(i: int, steps: int) -> int:
    return 40 if steps <= 1 or i == steps - 1 else (25 if i < 16 else (45 if 20 <= i <= 26 else 40))


def _bedroom_flow(i: int, steps: int) -> int:
    return 25 if steps <= 1 or i == steps - 1 else (20 if i < 18 else 25)


def _office_flow(i: int, steps: int) -> int:
    return 35 if steps <= 1 or i == steps - 1 else (20 if i < 14 else (40 if 18 <= i <= 34 else 35))


def _bathroom_supply_flow(i: int, steps: int) -> int:
    return 30 if steps <= 1 or i == steps - 1 else (25 if i < 38 else 30)


def _bathroom_extract_flow(i: int, steps: int) -> int:
    return 35 if steps <= 1 or i == steps - 1 else (25 if i < 38 else 35)


def _hallway_flow(i: int, steps: int) -> int:
    return 20 if steps <= 1 or i == steps - 1 else (15 if i < 16 else 20)


def _minimal_flow(i: int, steps: int) -> int:
    return 35 if steps <= 1 or i == steps - 1 else (20 if i < 16 else (45 if 20 <= i <= 26 else 35))


def _states_living_flow(i: int, steps: int) -> int:
    return 52 if steps <= 1 or i == steps - 1 else (30 if i < 36 else 52)


def _states_bedroom_supply_flow(i: int, steps: int) -> int:
    return 38 if steps <= 1 or i == steps - 1 else (25 if i < 30 else 38)


def _states_bedroom_extract_flow(i: int, steps: int) -> int:
    return 25 if steps <= 1 or i == steps - 1 else (20 if i < 20 else 25)


_LIVING_SPEC: Final = _RoomCurveSpec(
    indoor_base=21.3,
    indoor_final=21.8,
    supply_eff=0.847,
    supply_final=19.6,
    exhaust_frac=0.17,
    exhaust_final=9.8,
    hrv_base=84.2,
    hrv_amp=1.1,
    hrv_phase=0.0,
    hrv_final=84.7,
    rh_fn=lambda i, s: (
        48 if s <= 1 or i == s - 1 else round(47 + 6 * math.sin((i / (s - 1)) * math.pi))
    ),
    supply_flow_fn=_living_flow,
    extract_flow_fn=_living_flow,
    co2_fn=lambda i, s: (
        685
        if s <= 1 or i == s - 1
        else round(640 + 210 * max(0.0, math.sin((i / (s - 1)) * 2.0 * math.pi)))
    ),
    include_balance_zero=True,
)
_LIVING_VOC_SPEC: Final = _RoomCurveSpec(
    indoor_base=_LIVING_SPEC.indoor_base,
    indoor_final=_LIVING_SPEC.indoor_final,
    supply_eff=_LIVING_SPEC.supply_eff,
    supply_final=_LIVING_SPEC.supply_final,
    exhaust_frac=_LIVING_SPEC.exhaust_frac,
    exhaust_final=_LIVING_SPEC.exhaust_final,
    hrv_base=_LIVING_SPEC.hrv_base,
    hrv_amp=_LIVING_SPEC.hrv_amp,
    hrv_phase=_LIVING_SPEC.hrv_phase,
    hrv_final=_LIVING_SPEC.hrv_final,
    rh_fn=_LIVING_SPEC.rh_fn,
    supply_flow_fn=_living_flow,
    extract_flow_fn=_living_flow,
    co2_fn=_LIVING_SPEC.co2_fn,
    co2_supply_fn=lambda i, s: (
        430 if s <= 1 or i == s - 1 else round(420 + 18 * math.sin((i / (s - 1)) * math.pi))
    ),
    voc_supply_fn=lambda i, s: (
        315 if s <= 1 or i == s - 1 else round(295 + 45 * math.sin((i / (s - 1)) * math.pi))
    ),
    voc_extract_fn=lambda i, s: (
        345 if s <= 1 or i == s - 1 else round(320 + 55 * math.sin((i / (s - 1)) * math.pi))
    ),
    include_balance_zero=True,
)
_BEDROOM_SPEC: Final = _RoomCurveSpec(
    indoor_base=18.9,
    indoor_final=19.4,
    supply_eff=0.858,
    supply_final=17.7,
    exhaust_frac=0.175,
    exhaust_final=9.5,
    hrv_base=85.3,
    hrv_amp=0.8,
    hrv_phase=0.0,
    hrv_final=85.8,
    rh_fn=lambda i, s: (
        51 if s <= 1 or i == s - 1 else round(50 + 5 * math.sin(((i / (s - 1)) + 0.2) * math.pi))
    ),
    supply_flow_fn=_bedroom_flow,
    extract_flow_fn=_bedroom_flow,
    co2_fn=lambda i, s: (
        740
        if s <= 1 or i == s - 1
        else round(580 + 260 * max(0.0, math.sin(((i / (s - 1)) + 0.35) * math.pi)))
    ),
)
_OFFICE_SPEC: Final = _RoomCurveSpec(
    indoor_base=20.6,
    indoor_final=21.1,
    supply_eff=0.847,
    supply_final=19.0,
    exhaust_frac=0.197,
    exhaust_final=10.1,
    hrv_base=84.4,
    hrv_amp=0.9,
    hrv_phase=0.1,
    hrv_final=84.7,
    rh_fn=lambda i, s: (
        45 if s <= 1 or i == s - 1 else round(44 + 4 * math.sin(((i / (s - 1)) + 0.1) * math.pi))
    ),
    supply_flow_fn=_office_flow,
    extract_flow_fn=_office_flow,
)
_BATHROOM_SPEC: Final = _RoomCurveSpec(
    indoor_base=22.1,
    indoor_final=22.6,
    supply_eff=0.816,
    supply_final=19.8,
    exhaust_frac=0.23,
    exhaust_final=10.9,
    hrv_base=81.1,
    hrv_amp=0.9,
    hrv_phase=0.15,
    hrv_final=81.6,
    rh_fn=lambda i, s: (
        66
        if s <= 1 or i == s - 1
        else round(54 + 18.0 * math.exp(-((((i / (s - 1)) - 0.88) / 0.12) ** 2)))
    ),
    supply_flow_fn=_bathroom_supply_flow,
    extract_flow_fn=_bathroom_extract_flow,
    indoor_bump=(0.6, 0.84, 0.08),
)
_HALLWAY_SPEC: Final = _RoomCurveSpec(
    indoor_base=19.5,
    indoor_final=19.8,
    supply_eff=0.82,
    supply_final=17.5,
    exhaust_frac=0.24,
    exhaust_final=10.4,
    hrv_base=82.0,
    hrv_amp=0.5,
    hrv_phase=0.0,
    hrv_final=82.0,
    rh_fn=lambda _i, _s: 45,
    supply_flow_fn=_hallway_flow,
    extract_flow_fn=_hallway_flow,
    include_balance_zero=True,
)
_MINIMAL_SPEC: Final = _RoomCurveSpec(
    indoor_base=20.0,
    indoor_final=20.4,
    supply_eff=0.82,
    supply_final=18.0,
    exhaust_frac=0.29,
    exhaust_final=11.2,
    hrv_base=82.0,
    hrv_amp=0.5,
    hrv_phase=0.0,
    hrv_final=82.0,
    rh_fn=lambda _i, _s: 46,
    supply_flow_fn=_minimal_flow,
    extract_flow_fn=_minimal_flow,
    include_balance_zero=True,
)
_STATES_LIVING_SPEC: Final = _RoomCurveSpec(
    indoor_base=21.1,
    indoor_final=21.6,
    supply_eff=0.843,
    supply_final=18.4,
    exhaust_frac=0.176,
    exhaust_final=4.8,
    hrv_base=84.0,
    hrv_amp=1.0,
    hrv_phase=0.0,
    hrv_final=84.3,
    rh_fn=lambda i, s: (
        46 if s <= 1 or i == s - 1 else round(45 + 5 * math.sin((i / (s - 1)) * math.pi))
    ),
    supply_flow_fn=_states_living_flow,
    extract_flow_fn=_states_living_flow,
    co2_fn=lambda i, s: 1120 if s <= 1 or i == s - 1 else round(720 + 420 * (i / (s - 1)) ** 2),
    outdoor_final=1.2,
    include_balance_zero=True,
)
_STATES_BEDROOM_SPEC: Final = _RoomCurveSpec(
    indoor_base=18.8,
    indoor_final=19.2,
    supply_eff=0.811,
    supply_final=15.8,
    exhaust_frac=0.15,
    exhaust_final=3.9,
    hrv_base=80.6,
    hrv_amp=0.9,
    hrv_phase=0.1,
    hrv_final=81.1,
    rh_fn=lambda i, s: (
        52 if s <= 1 or i == s - 1 else round(50 + 5 * math.sin(((i / (s - 1)) + 0.2) * math.pi))
    ),
    supply_flow_fn=_states_bedroom_supply_flow,
    extract_flow_fn=_states_bedroom_extract_flow,
    outdoor_final=1.2,
)
_STATES_BATHROOM_SPEC: Final = _RoomCurveSpec(
    indoor_base=21.9,
    indoor_final=22.4,
    supply_eff=0.835,
    supply_final=18.9,
    exhaust_frac=0.236,
    exhaust_final=6.2,
    hrv_base=83.0,
    hrv_amp=0.8,
    hrv_phase=0.15,
    hrv_final=83.5,
    rh_fn=lambda i, s: (
        68
        if s <= 1 or i == s - 1
        else round(55 + 17.0 * math.exp(-((((i / (s - 1)) - 0.88) / 0.12) ** 2)))
    ),
    supply_flow_fn=_bathroom_supply_flow,
    extract_flow_fn=_bathroom_extract_flow,
    indoor_bump=(0.5, 0.84, 0.08),
    outdoor_final=1.2,
)


def _curve_spec_for_unit(preset: FixturePreset, unit: FixtureUnitSpec) -> _RoomCurveSpec:
    """Resolve the deterministic 24h telemetry curve spec for one unit in ``preset``."""
    if preset.name == "minimal":
        return _MINIMAL_SPEC
    if preset.name == "states":
        states_map = {
            "living": _STATES_LIVING_SPEC,
            "bedroom": _STATES_BEDROOM_SPEC,
            "bathroom": _STATES_BATHROOM_SPEC,
        }
        return states_map.get(unit.key, _STATES_LIVING_SPEC)
    if preset.name == "full":
        full_map = {
            "living": _LIVING_VOC_SPEC,
            "bedroom": _BEDROOM_SPEC,
            "office": _OFFICE_SPEC,
            "bathroom": _BATHROOM_SPEC,
            "hallway": _HALLWAY_SPEC,
        }
        return full_map.get(unit.key, _LIVING_SPEC)
    default_map = {
        "living": _LIVING_SPEC,
        "bedroom": _BEDROOM_SPEC,
        "bathroom": _BATHROOM_SPEC,
    }
    return default_map.get(unit.key, _LIVING_SPEC)


def _add_room_curves(
    curves: dict[str, Callable[[int], float | int]],
    entities: Mapping[str, str],
    spec: _RoomCurveSpec,
    steps: int,
) -> None:
    entries: list[tuple[str, Callable[[int], float | int]]] = [
        ("extract_air_temperature", lambda i: _demo_indoor_temp(spec, i, steps)),
        (
            "supply_air_temperature",
            lambda i: _demo_derived_temp(spec, spec.supply_eff, spec.supply_final, i, steps),
        ),
        (
            "outdoor_air_temperature",
            lambda i: _demo_outdoor_temp(i, steps, final_val=spec.outdoor_final),
        ),
        (
            "exhaust_temperature",
            lambda i: _demo_derived_temp(spec, spec.exhaust_frac, spec.exhaust_final, i, steps),
        ),
        ("heat_recovery_efficiency", lambda i: _demo_hrv_efficiency(spec, i, steps)),
        ("heat_recovery_power", lambda i: _demo_thermal_power(spec, i, steps, is_loss=False)),
        ("heat_loss_power", lambda i: _demo_thermal_power(spec, i, steps, is_loss=True)),
        ("humidity_extract_air", lambda i: spec.rh_fn(i, steps)),
        ("supply_air_flow", lambda i: spec.supply_flow_fn(i, steps)),
        ("extract_air_flow", lambda i: spec.extract_flow_fn(i, steps)),
    ]
    if spec.co2_fn is not None:
        co2_fn = spec.co2_fn
        entries.append(("co2_extract_air", lambda i: co2_fn(i, steps)))
    if spec.co2_supply_fn is not None:
        co2_supply_fn = spec.co2_supply_fn
        entries.append(("co2_supply_air", lambda i: co2_supply_fn(i, steps)))
    if spec.voc_supply_fn is not None:
        voc_supply_fn = spec.voc_supply_fn
        entries.append(("voc_supply_air", lambda i: voc_supply_fn(i, steps)))
    if spec.voc_extract_fn is not None:
        voc_extract_fn = spec.voc_extract_fn
        entries.append(("voc_extract_air", lambda i: voc_extract_fn(i, steps)))
    if spec.include_balance_zero:
        entries.append(("airflow_balance", lambda _i: 0))

    for key, fn in entries:
        if entity_id := entities.get(key):
            curves[entity_id] = fn


def _build_demo_history_curves(
    living_entities: dict[str, str],
    gateway_entities: dict[str, str] | None,
    steps: int,
    *,
    bedroom_entities: dict[str, str] | None = None,
    bathroom_entities: dict[str, str] | None = None,
) -> dict[str, Callable[[int], float | int]]:
    """Build deterministic 24h demo telemetry curves keyed by entity_id across all rooms."""
    if steps < 1:
        raise ValueError(f"steps must be >= 1, got {steps}")
    curves: dict[str, Callable[[int], float | int]] = {}
    _add_room_curves(curves, living_entities, _LIVING_SPEC, steps)
    if bedroom_entities:
        _add_room_curves(curves, bedroom_entities, _BEDROOM_SPEC, steps)
    if bathroom_entities:
        _add_room_curves(curves, bathroom_entities, _BATHROOM_SPEC, steps)
    if gateway_entities:
        gw_entries: tuple[tuple[str, Callable[[int], float | int]], ...] = (
            (
                "gateway_supply_air_flow",
                lambda i: (
                    _living_flow(i, steps)
                    + _bedroom_flow(i, steps)
                    + _bathroom_supply_flow(i, steps)
                ),
            ),
            (
                "gateway_extract_air_flow",
                lambda i: (
                    _living_flow(i, steps)
                    + _bedroom_flow(i, steps)
                    + _bathroom_extract_flow(i, steps)
                ),
            ),
            (
                "gateway_airflow_delta",
                lambda i: _bathroom_supply_flow(i, steps) - _bathroom_extract_flow(i, steps),
            ),
        )
        for key, fn in gw_entries:
            if entity_id := gateway_entities.get(key):
                curves[entity_id] = fn
    return curves


def build_fixture_history_curves(
    preset: FixturePreset,
    metadata: _DemoMetadata,
    steps: int,
) -> dict[str, Callable[[int], float | int]]:
    """Build deterministic 24h telemetry curves for every unit and gateway total in ``preset``."""
    if steps < 1:
        raise ValueError(f"steps must be >= 1, got {steps}")
    curves: dict[str, Callable[[int], float | int]] = {}
    unit_specs: list[tuple[FixtureUnitSpec, _RoomCurveSpec]] = []
    for unit in preset.units:
        spec = _curve_spec_for_unit(preset, unit)
        unit_specs.append((unit, spec))
        dev_id = metadata["unitBySlave"].get(str(unit.slave))
        if dev_id and (entities := metadata["byDevice"].get(dev_id)):
            _add_room_curves(curves, entities, spec, steps)

    gateway_entities = metadata["byDevice"].get(metadata["gatewayId"])
    if gateway_entities:
        all_specs = tuple(spec for _, spec in unit_specs)
        climate_specs = tuple(spec for unit, spec in unit_specs if unit.is_climate_unit)
        gw_entries: tuple[tuple[str, Callable[[int], float | int]], ...] = (
            (
                "gateway_supply_air_flow",
                lambda i: sum(spec.supply_flow_fn(i, steps) for spec in all_specs),
            ),
            (
                "gateway_extract_air_flow",
                lambda i: sum(spec.extract_flow_fn(i, steps) for spec in all_specs),
            ),
            (
                "gateway_airflow_delta",
                lambda i: sum(
                    spec.supply_flow_fn(i, steps) - spec.extract_flow_fn(i, steps)
                    for spec in all_specs
                ),
            ),
            (
                "gateway_heat_recovery_power",
                lambda i: round(
                    sum(
                        _demo_thermal_power(spec, i, steps, is_loss=False) for spec in climate_specs
                    ),
                    1,
                ),
            ),
            (
                "gateway_heat_loss_power",
                lambda i: round(
                    sum(
                        _demo_thermal_power(spec, i, steps, is_loss=True) for spec in climate_specs
                    ),
                    1,
                ),
            ),
        )
        for key, fn in gw_entries:
            if entity_id := gateway_entities.get(key):
                curves[entity_id] = fn
    return curves


def _build_entity_history_rows(
    fn: Callable[[int], float | int],
    *,
    now_ts: float,
    steps: int,
    step_s: int,
    attributes_id: int | None,
    metadata_id: int,
) -> list[tuple[str, float, float, float, int | None, int, int]]:
    """Build deterministic 24h Recorder ``states`` rows for one entity curve."""
    start_val = str(fn(0))
    rows: list[tuple[str, float, float, float, int | None, int, int]] = []
    for minute in range(7):
        ts = now_ts - 86400.0 + minute * 60.0
        rows.append((start_val, ts, ts, ts, attributes_id, 0, metadata_id))
    for i in range(1, steps):
        ts = now_ts - (steps - 1 - i) * step_s
        rows.append((str(fn(i)), ts, ts, ts, attributes_id, 0, metadata_id))
    return rows


def _insert_recorder_history(
    conn: sqlite3.Connection,
    curves: dict[str, Callable[[int], float | int]],
    meta_by_entity: dict[str, int],
    *,
    now_ts: float,
    steps: int,
    step_s: int,
) -> int:
    """Insert seeded history rows for all resolved entities in one SQLite transaction."""
    seeded = 0
    with conn:
        for entity_id, fn in curves.items():
            metadata_id = meta_by_entity.get(entity_id)
            if metadata_id is None:
                continue
            attr_row = conn.execute(
                "SELECT attributes_id FROM states WHERE metadata_id = ? "
                "ORDER BY state_id DESC LIMIT 1",
                (metadata_id,),
            ).fetchone()
            attributes_id: int | None = attr_row[0] if attr_row else None
            rows_to_insert = _build_entity_history_rows(
                fn,
                now_ts=now_ts,
                steps=steps,
                step_s=step_s,
                attributes_id=attributes_id,
                metadata_id=metadata_id,
            )
            conn.executemany(
                "INSERT INTO states "
                "(state, last_changed_ts, last_reported_ts, last_updated_ts, "
                "attributes_id, origin_idx, metadata_id) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)",
                rows_to_insert,
            )
            seeded += 1
    return seeded


def _seed_curves_into_recorder_db(
    db_path: Path,
    curves: dict[str, Callable[[int], float | int]],
    *,
    steps: int = 49,
    step_s: int = 1800,
    timeout_s: float = 12.0,
    poll_interval_s: float = 0.15,
) -> None:
    """Wait for Recorder metadata rows and insert prebuilt curves in one transaction."""
    if not db_path.exists() or not curves:
        return

    now_ts = DEMO_FIXED_NOW_UTC.timestamp()
    placeholders = ",".join("?" for _ in curves)
    entity_ids = tuple(curves.keys())
    connect_timeout = min(15.0, max(0.1, timeout_s))
    deadline = time.monotonic() + timeout_s
    seeded = 0
    while True:
        try:
            with contextlib.closing(sqlite3.connect(str(db_path), timeout=connect_timeout)) as conn:
                meta_by_entity: dict[str, int] = dict(
                    conn.execute(
                        f"SELECT entity_id, metadata_id FROM states_meta "
                        f"WHERE entity_id IN ({placeholders})",
                        entity_ids,
                    ).fetchall()
                )
                if len(meta_by_entity) >= len(curves) or time.monotonic() >= deadline:
                    seeded = _insert_recorder_history(
                        conn,
                        curves,
                        meta_by_entity,
                        now_ts=now_ts,
                        steps=steps,
                        step_s=step_s,
                    )
                    break
        except sqlite3.OperationalError:
            if time.monotonic() >= deadline:
                raise
        time.sleep(poll_interval_s)
    print(f"Seeded 24h Recorder history for {seeded}/{len(curves)} entities.")


def _seed_recorder_history(
    db_path: Path,
    living_entities: dict[str, str],
    gateway_entities: dict[str, str] | None = None,
    *,
    bedroom_entities: dict[str, str] | None = None,
    bathroom_entities: dict[str, str] | None = None,
    timeout_s: float = 12.0,
    poll_interval_s: float = 0.15,
) -> None:
    """Insert 24h of realistic temperature, airflow, and CO2 telemetry into Recorder SQLite."""
    if not db_path.exists():
        return

    steps = 49
    curves = _build_demo_history_curves(
        living_entities,
        gateway_entities,
        steps,
        bedroom_entities=bedroom_entities,
        bathroom_entities=bathroom_entities,
    )
    _seed_curves_into_recorder_db(
        db_path,
        curves,
        steps=steps,
        step_s=1800,
        timeout_s=timeout_s,
        poll_interval_s=poll_interval_s,
    )


def seed_fixture_recorder_history(
    db_path: Path,
    preset: FixturePreset,
    metadata: _DemoMetadata,
    *,
    timeout_s: float = 12.0,
    poll_interval_s: float = 0.15,
) -> None:
    """Insert 24h deterministic telemetry curves for all units in ``preset``."""
    if not db_path.exists():
        return
    steps = 49
    curves = build_fixture_history_curves(preset, metadata, steps)
    _seed_curves_into_recorder_db(
        db_path,
        curves,
        steps=steps,
        step_s=1800,
        timeout_s=timeout_s,
        poll_interval_s=poll_interval_s,
    )
