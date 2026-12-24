"""Generate compact, high-quality README and docs screenshots using local HA + Playwright."""

from __future__ import annotations

import argparse
import asyncio
import fnmatch
import io
import json
import math
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import threading
import time
from concurrent.futures import Future, ProcessPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo

import aiohttp

from custom_components.meltem_ventilation.const import (
    MODE_HUMIDITY_CONTROL_VALUE,
    MODE_MANUAL,
    MODE_SENSOR_CONTROL,
    REGISTER_CO2_EXTRACT_AIR,
    REGISTER_CO2_MAX_LEVEL,
    REGISTER_CO2_MIN_LEVEL,
    REGISTER_CO2_STARTING_POINT,
    REGISTER_CURRENT_LEVEL,
    REGISTER_DAYS_UNTIL_FILTER_CHANGE,
    REGISTER_EXHAUST_AIR_TEMPERATURE,
    REGISTER_EXTRACT_AIR_FLOW,
    REGISTER_EXTRACT_AIR_TARGET_LEVEL,
    REGISTER_EXTRACT_AIR_TEMPERATURE,
    REGISTER_EXTRACT_MODE_STATUS,
    REGISTER_HUMIDITY_EXTRACT_AIR,
    REGISTER_HUMIDITY_MAX_LEVEL,
    REGISTER_HUMIDITY_MIN_LEVEL,
    REGISTER_HUMIDITY_STARTING_POINT,
    REGISTER_HUMIDITY_SUPPLY_AIR,
    REGISTER_MODE,
    REGISTER_MODE_STATUS,
    REGISTER_OUTDOOR_AIR_TEMPERATURE,
    REGISTER_RF_SIGNAL_STRENGTH,
    REGISTER_SUPPLY_AIR_FLOW,
    REGISTER_SUPPLY_AIR_TEMPERATURE,
    REGISTER_SUPPLY_MODE_STATUS,
)
from tools._mock_model import word_swapped_float
from tools.mock_gateway import RtuTcpMockGateway

if TYPE_CHECKING:
    from playwright.async_api import (
        Browser,
        BrowserContext,
        Page,
    )

REPO_ROOT = Path(__file__).resolve().parent.parent
DEMO_CONFIG_DIR = REPO_ROOT / "tools" / "demo_config"
OUTPUT_DIR = REPO_ROOT / "docs" / "images" / "screenshots"

MOCK_GATEWAY_HOST = "127.0.0.1"
MOCK_GATEWAY_PORT = 15020
BASE_URL = "http://127.0.0.1:18124"
CLIENT_ID = f"{BASE_URL}/"

# Fixed daytime anchor (10:00 CET = 09:00 UTC) so 24h charts, filter due dates,
# and activity log timestamps stay deterministic across runs and developer timezones.
DEMO_TIMEZONE = "Europe/Berlin"
DEMO_FIXED_NOW = datetime(2026, 12, 19, 10, 0, 0, tzinfo=ZoneInfo(DEMO_TIMEZONE))
DEMO_FIXED_NOW_UTC = DEMO_FIXED_NOW.astimezone(UTC)

VIEWPORT_MAIN = {"width": 1320, "height": 1400}
VIEWPORT_ROOM = {"width": 1280, "height": 2000}
VIEWPORT_CROSS_VENT = {"width": 1280, "height": 1200}
VIEWPORT_CLIMATE = {"width": 1320, "height": 1600}
VIEWPORT_MAINTENANCE = {"width": 1280, "height": 1400}
VIEWPORT_DEVICE = {"width": 1200, "height": 2800}
VIEWPORT_INTEGRATION = {"width": 1200, "height": 1800}
VIEWPORT_DIALOG = {"width": 1000, "height": 740}
MEASURE_HEIGHT = 2800
BOTTOM_PADDING_PX = 24
DEFAULT_WORKERS_PER_THEME = 3
WEBP_LOSSLESS_QUALITY = 90
WEBP_LOSSLESS_METHOD = 6

ALL_SHOT_NAMES: tuple[str, ...] = (
    "setup-connection",
    "setup-profiles",
    "dashboard-overview",
    "dashboard-room",
    "dashboard-cross-vent",
    "dashboard-climate",
    "dashboard-maintenance",
    "integration-overview",
    "device-unit",
    "device-gateway",
)


@dataclass(slots=True)
class _DemoClient:
    """Persistent keep-alive HTTP and WebSocket client for the local demo HA instance."""

    session: aiohttp.ClientSession
    token: str | None = None
    _ws: aiohttp.ClientWebSocketResponse | None = None
    _ws_id: int = 0
    _ws_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def close(self) -> None:
        if self._ws is not None and not self._ws.closed:
            await self._ws.close()
        self._ws = None

    async def http_json(
        self,
        method: str,
        path: str,
        payload: dict[str, Any] | None = None,
        *,
        token: str | None = None,
    ) -> Any:
        auth_token = token if token is not None else self.token
        headers: dict[str, str] = {"Content-Type": "application/json"}
        if auth_token:
            headers["Authorization"] = f"Bearer {auth_token}"
        async with self.session.request(
            method,
            f"{BASE_URL}{path}",
            json=payload,
            headers=headers,
        ) as resp:
            body = await resp.text()
            if resp.status >= 400:
                raise RuntimeError(f"HTTP {resp.status} on {method} {path}: {body}")
            return json.loads(body) if body else {}

    async def post_form(self, path: str, form: dict[str, str]) -> Any:
        async with self.session.post(f"{BASE_URL}{path}", data=form) as resp:
            body = await resp.text()
            if resp.status >= 400:
                raise RuntimeError(f"HTTP {resp.status} on POST {path}: {body}")
            return json.loads(body) if body else {}

    async def ws_command(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Send an authenticated WebSocket command over a reused connection."""
        async with self._ws_lock:
            if self._ws is None or self._ws.closed:
                if not self.token:
                    raise RuntimeError("WS command requires an authenticated access token")
                ws_url = BASE_URL.replace("http://", "ws://") + "/api/websocket"
                ws = await self.session.ws_connect(ws_url)
                hello = await ws.receive_json()
                if hello.get("type") != "auth_required":
                    await ws.close()
                    raise RuntimeError(f"Unexpected WS hello: {hello}")
                await ws.send_json({"type": "auth", "access_token": self.token})
                auth_res = await ws.receive_json()
                if auth_res.get("type") != "auth_ok":
                    await ws.close()
                    raise RuntimeError(f"WS auth failed: {auth_res}")
                self._ws = ws
                self._ws_id = 0

            self._ws_id += 1
            msg_id = self._ws_id
            await self._ws.send_json({"id": msg_id, **payload})
            while True:
                msg: dict[str, Any] = await self._ws.receive_json()
                if msg.get("id") == msg_id:
                    if not msg.get("success"):
                        raise RuntimeError(f"WS command failed: {msg}")
                    return msg


def _build_demo_register_map() -> dict[str, Any]:
    """Build a realistic multi-room register map for Living Room, Bedroom, and Bathroom."""

    def _unit_temps(
        extract_c: float, outdoor_c: float, supply_c: float, exhaust_c: float
    ) -> dict[str, int]:
        regs: dict[int, int] = {}
        regs.update(word_swapped_float(REGISTER_EXTRACT_AIR_TEMPERATURE, extract_c))
        regs.update(word_swapped_float(REGISTER_OUTDOOR_AIR_TEMPERATURE, outdoor_c))
        regs.update(word_swapped_float(REGISTER_SUPPLY_AIR_TEMPERATURE, supply_c))
        regs.update(word_swapped_float(REGISTER_EXHAUST_AIR_TEMPERATURE, exhaust_c))
        return {str(addr): val for addr, val in regs.items()}

    # Unit 2: Living Room — M-WRG-II (-FC), balanced 40/40 m³/h, 84.7 % heat recovery
    living_regs: dict[str, int] = {
        **_unit_temps(extract_c=21.8, outdoor_c=7.4, supply_c=19.6, exhaust_c=9.8),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 48,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 42,
        str(REGISTER_CO2_EXTRACT_AIR): 685,
        str(REGISTER_SUPPLY_AIR_FLOW): 40,
        str(REGISTER_EXTRACT_AIR_FLOW): 40,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 142,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 43,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 80,
        str(REGISTER_EXTRACT_MODE_STATUS): 80,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 80,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 80,
        str(REGISTER_HUMIDITY_STARTING_POINT): 60,
        str(REGISTER_HUMIDITY_MIN_LEVEL): 20,
        str(REGISTER_HUMIDITY_MAX_LEVEL): 70,
        str(REGISTER_CO2_STARTING_POINT): 800,
        str(REGISTER_CO2_MIN_LEVEL): 20,
        str(REGISTER_CO2_MAX_LEVEL): 80,
    }

    # Unit 3: Bedroom — M-WRG-II (-F), balanced 25/25 m³/h, 85.8 % heat recovery
    bedroom_regs: dict[str, int] = {
        **_unit_temps(extract_c=19.4, outdoor_c=7.4, supply_c=17.7, exhaust_c=9.5),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 51,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 43,
        str(REGISTER_SUPPLY_AIR_FLOW): 25,
        str(REGISTER_EXTRACT_AIR_FLOW): 25,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 88,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 51,
        str(REGISTER_MODE_STATUS): MODE_MANUAL,
        str(REGISTER_SUPPLY_MODE_STATUS): 50,
        str(REGISTER_EXTRACT_MODE_STATUS): 50,
        str(REGISTER_MODE): MODE_MANUAL,
        str(REGISTER_CURRENT_LEVEL): 50,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 50,
    }

    # Unit 4: Bathroom — M-WRG-S (-F), humidity sensor control, 30/35 m³/h
    bathroom_regs: dict[str, int] = {
        **_unit_temps(extract_c=22.6, outdoor_c=7.4, supply_c=19.8, exhaust_c=10.9),
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 66,
        str(REGISTER_HUMIDITY_SUPPLY_AIR): 44,
        str(REGISTER_SUPPLY_AIR_FLOW): 30,
        str(REGISTER_EXTRACT_AIR_FLOW): 35,
        str(REGISTER_DAYS_UNTIL_FILTER_CHANGE): 22,
        str(REGISTER_RF_SIGNAL_STRENGTH): 0x10000 - 56,
        str(REGISTER_MODE_STATUS): MODE_SENSOR_CONTROL,
        str(REGISTER_SUPPLY_MODE_STATUS): MODE_HUMIDITY_CONTROL_VALUE,
        str(REGISTER_EXTRACT_MODE_STATUS): 0,
        str(REGISTER_MODE): MODE_SENSOR_CONTROL,
        str(REGISTER_CURRENT_LEVEL): MODE_HUMIDITY_CONTROL_VALUE,
        str(REGISTER_EXTRACT_AIR_TARGET_LEVEL): 0,
    }

    return {
        "format": 1,
        "units": {
            "2": {"profile": "ii_fc", "paired": True, "registers": living_regs},
            "3": {"profile": "ii_f", "paired": True, "registers": bedroom_regs},
            "4": {"profile": "s_f", "paired": True, "registers": bathroom_regs},
        },
    }


class _MockGatewayThread:
    """Run ``RtuTcpMockGateway`` in a background asyncio thread for the screenshot run."""

    def __init__(self, host: str, port: int) -> None:
        self._host = host
        self._port = port
        self._loop: asyncio.AbstractEventLoop | None = None
        self._stop_event: asyncio.Event | None = None
        self._ready = threading.Event()
        self._error: BaseException | None = None
        self._thread = threading.Thread(target=self._run, name="mock-gateway", daemon=True)

    def start(self) -> None:
        self._thread.start()
        if not self._ready.wait(timeout=15.0):
            raise TimeoutError("Mock Meltem gateway did not start in time")
        if self._error is not None:
            raise RuntimeError("Mock Meltem gateway failed to start") from self._error

    def stop(self) -> None:
        if self._loop is not None and self._stop_event is not None:
            self._loop.call_soon_threadsafe(self._stop_event.set)
        self._thread.join(timeout=5.0)

    def _run(self) -> None:
        try:
            asyncio.run(self._serve())
        except BaseException as err:  # noqa: BLE001 - capture worker thread failure for caller
            self._error = err
            self._ready.set()

    async def _serve(self) -> None:
        self._loop = asyncio.get_running_loop()
        self._stop_event = asyncio.Event()
        gateway = RtuTcpMockGateway(
            {2: "ii_fc", 3: "ii_f", 4: "s_f"},
            register_maps=[_build_demo_register_map()],
        )
        await gateway.start(self._host, self._port)
        self._ready.set()
        try:
            await self._stop_event.wait()
        finally:
            await gateway.close()


def _prepare_demo_dir() -> None:
    """Reset runtime state so every screenshot run is deterministic."""
    for name in (
        ".storage",
        ".HA_VERSION",
        ".ha_run.lock",
        "blueprints",
        "deps",
        "tts",
        "www",
        ".cloud",
    ):
        target = DEMO_CONFIG_DIR / name
        if target.exists():
            shutil.rmtree(target, ignore_errors=True)
            if target.exists():
                target.unlink()
    for pattern in ("home-assistant_v2.db*", "home-assistant.log*"):
        for f in DEMO_CONFIG_DIR.glob(pattern):
            f.unlink(missing_ok=True)
    (DEMO_CONFIG_DIR / "automations.yaml").write_text("[]\n", encoding="utf-8")

    cc_dir = DEMO_CONFIG_DIR / "custom_components"
    cc_dir.mkdir(exist_ok=True)
    link_path = cc_dir / "meltem_ventilation"
    if link_path.is_symlink() or link_path.exists():
        if link_path.is_symlink():
            link_path.unlink()
        else:
            shutil.rmtree(link_path)
    link_path.symlink_to(REPO_ROOT / "custom_components" / "meltem_ventilation")


async def _wait_for_ha(client: _DemoClient, timeout_s: float = 90.0) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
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


async def _complete_onboarding(client: _DemoClient) -> dict[str, Any]:
    user_resp = await client.http_json(
        "POST",
        "/api/onboarding/users",
        {
            "client_id": CLIENT_ID,
            "name": "Meltem Demo",
            "username": "demo",
            "password": "demo-password-123",
            "language": "en",
        },
        token="",
    )
    tokens = await client.post_form(
        "/auth/token",
        {
            "grant_type": "authorization_code",
            "code": user_resp["auth_code"],
            "client_id": CLIENT_ID,
        },
    )
    client.token = str(tokens["access_token"])
    await client.http_json("POST", "/api/onboarding/core_config", {})
    await client.http_json("POST", "/api/onboarding/analytics", {})
    await client.http_json(
        "POST",
        "/api/onboarding/integration",
        {"client_id": CLIENT_ID, "redirect_uri": CLIENT_ID},
    )
    # Promote migrated YAML http.server_port from pending -> stable so HA's
    # <dialog-http-pending-config> overlay never blocks Playwright interactions.
    try:
        await client.ws_command({"type": "http/config/promote"})
    except RuntimeError:
        pass
    return dict(tokens)


async def _create_meltem_entry_via_rest(client: _DemoClient) -> None:
    """Create the demo Meltem Modbus config entry via REST when setup wizard shots are skipped."""
    flow = await client.http_json(
        "POST",
        "/api/config/config_entries/flow",
        {"handler": "meltem_ventilation"},
    )
    step2 = await client.http_json(
        "POST",
        f"/api/config/config_entries/flow/{flow['flow_id']}",
        {
            "connection_type": "rtu_over_tcp",
            "host": MOCK_GATEWAY_HOST,
            "network_port": MOCK_GATEWAY_PORT,
        },
    )
    defaults: dict[str, Any] = {}
    for field_spec in step2.get("data_schema") or []:
        if isinstance(field_spec, dict) and "name" in field_spec and "default" in field_spec:
            defaults[str(field_spec["name"])] = field_spec["default"]
    await client.http_json(
        "POST",
        f"/api/config/config_entries/flow/{flow['flow_id']}",
        defaults,
    )


async def _wait_for_populated_entities(
    client: _DemoClient,
    required_counts: tuple[tuple[str, int], ...],
    timeout_s: float = 45.0,
) -> list[dict[str, Any]]:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        states: list[dict[str, Any]] = await client.http_json("GET", "/api/states")
        populated = [
            s
            for s in states
            if s["state"] not in (None, "", "unknown", "unavailable") and "meltem" in s["entity_id"]
        ]
        eids = [s["entity_id"] for s in populated]
        if all(
            sum(1 for eid in eids if eid.endswith(suffix)) >= min_count
            for suffix, min_count in required_counts
        ):
            return states
        await asyncio.sleep(0.15)
    raise TimeoutError(f"Timed out waiting for populated Meltem entities: {required_counts}")


async def _inject_auth(
    context: BrowserContext, tokens: dict[str, Any], *, dark: bool = False
) -> None:
    hass_tokens = json.dumps(
        {
            "hassUrl": BASE_URL,
            "clientId": CLIENT_ID,
            "expires": int(DEMO_FIXED_NOW_UTC.timestamp() * 1000) + 1800_000,
            "access_token": tokens["access_token"],
            "refresh_token": tokens["refresh_token"],
            "token_type": "Bearer",
        }
    )
    selected_theme = json.dumps({"dark": dark})
    await context.add_init_script(
        f"""
        localStorage.setItem('hassTokens', {json.dumps(hass_tokens)});
        localStorage.setItem('selectedTheme', {json.dumps(selected_theme)});
        localStorage.setItem('dockedSidebar', '"always_hidden"');
        """
    )


async def _dismiss_http_confirm_if_present(page: Page) -> None:
    confirm_btn = page.get_by_role("button", name="Confirm", exact=True)
    try:
        if await confirm_btn.count() > 0 and await confirm_btn.first.is_visible():
            await confirm_btn.first.click()
            await page.wait_for_timeout(150)
    except Exception:  # noqa: BLE001 - optional UI dialog dismissal
        pass


_VIEW_READY_JS = """({ scopeTags, requiredTags, requiredText }) => {
    function findFirst(root, tags) {
        const queue = [root];
        while (queue.length) {
            const node = queue.shift();
            if (!node) continue;
            if (node.nodeType === 1) {
                const tag = node.tagName.toLowerCase();
                if (tags.includes(tag)) {
                    const r = node.getBoundingClientRect();
                    if (r.width > 0 && r.height > 0) return node;
                }
                if (node.shadowRoot) queue.push(node.shadowRoot);
            }
            const children = node.children || [];
            for (const child of children) queue.push(child);
        }
        return null;
    }

    const scope = findFirst(document, scopeTags);
    if (!scope) return false;

    const foundRequired = new Set();
    let textMatched = !requiredText;
    let busy = false;
    const busyTags = new Set(['ha-circular-progress', 'ha-spinner', 'mwc-circular-progress']);
    const skelClasses = ['mv-skeleton', 'mc-skel-stage'];

    function walk(node) {
        if (!node || busy) return;
        if (node.nodeType === 1) {
            const style = window.getComputedStyle(node);
            if (style.display === 'none' || style.visibility === 'hidden') return;
            const tag = node.tagName.toLowerCase();
            const r = node.getBoundingClientRect();
            const visible = r.width > 0 && r.height > 0;

            if (visible && tag.startsWith('meltem-') && tag.endsWith('-card')) {
                const impl = node.querySelector(`${tag}-impl`);
                if (!node.shadowRoot && !(impl && impl.shadowRoot)) {
                    busy = true;
                    return;
                }
            }
            if (visible && requiredTags.includes(tag)) {
                foundRequired.add(tag);
            }
            if (visible && node.getAttribute('aria-busy') === 'true') {
                busy = true;
                return;
            }
            if (visible && busyTags.has(tag)) {
                busy = true;
                return;
            }
            if (visible && skelClasses.some((cls) => node.classList.contains(cls))) {
                busy = true;
                return;
            }
            if (!textMatched && requiredText && node.textContent && node.textContent.includes(requiredText)) {
                textMatched = true;
            }
            if (node.shadowRoot) walk(node.shadowRoot);
        }
        const children = node.children || [];
        for (const child of children) walk(child);
    }

    walk(scope);
    if (busy || !textMatched) return false;
    return requiredTags.every((t) => foundRequired.has(t));
}"""


async def _wait_for_paint(page: Page) -> None:
    await page.evaluate(
        "() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))"
    )


async def _wait_for_view_ready(
    page: Page,
    *,
    scope_tags: tuple[str, ...] = ("hui-sections-view", "hui-view"),
    required_tags: tuple[str, ...] = (),
    required_text: str | None = None,
    timeout_ms: int = 25000,
) -> None:
    """Wait deterministically until shadow-DOM cards, charts, logbook, and fonts finish rendering."""
    await page.wait_for_function(
        _VIEW_READY_JS,
        arg={
            "scopeTags": list(scope_tags),
            "requiredTags": list(required_tags),
            "requiredText": required_text,
        },
        timeout=timeout_ms,
    )
    await page.evaluate("() => document.fonts ? document.fonts.ready : Promise.resolve()")
    await _wait_for_paint(page)


async def _open_setup_flow_and_capture(
    context: BrowserContext,
    *,
    mode: str,
    selected: set[str],
    submit_final: bool,
    scan_lock: asyncio.Lock,
    non_submit_done: asyncio.Event | None,
    submit_png: Any,
) -> None:
    """Open the Meltem Modbus config flow, capture Step 1 & Step 2, and optionally finish setup."""
    page = await context.new_page()
    await page.clock.set_fixed_time(DEMO_FIXED_NOW)
    try:
        await page.set_viewport_size(VIEWPORT_DIALOG)
        await page.goto(f"{BASE_URL}/config/integrations/dashboard", wait_until="domcontentloaded")
        await _wait_for_view_ready(
            page,
            scope_tags=("ha-config-integrations-dashboard",),
        )
        await _dismiss_http_confirm_if_present(page)

        # Open Add Integration dialog and select Meltem Modbus. Scope strictly to
        # `dialog-add-integration` because `ha-config-integrations-dashboard` already
        # renders a background `<ha-input-search placeholder="Search integrations">`.
        await page.get_by_role("button", name="Add integration").first.click()
        add_dialog = page.locator("dialog-add-integration")
        search_input = add_dialog.locator(
            "input[placeholder*='Search'], ha-input-search input, ha-textfield input"
        ).first
        await search_input.wait_for(state="visible", timeout=15000)
        await search_input.fill("Meltem Modbus")
        meltem_item = add_dialog.get_by_text("Meltem Modbus", exact=False).first
        await meltem_item.wait_for(state="visible", timeout=15000)
        await meltem_item.click()

        # Wait for Step 1 (connection form)
        await page.get_by_text("Connection type").first.wait_for(timeout=20000)
        await _wait_for_paint(page)
        await page.wait_for_timeout(120)
        if "setup-connection" in selected:
            out_step1 = OUTPUT_DIR / f"setup-connection-{mode}.webp"
            png_bytes = await page.screenshot(animations="disabled")
            submit_png(png_bytes, out_step1)

        # Switch Connection type to RTU over TCP and enter mock gateway endpoint
        await page.locator("ha-select").first.click()
        rtu_option = page.locator(
            "ha-dropdown-item, ha-list-item, mwc-list-item, md-select-option, "
            "[role='menuitem'], [role='option']"
        ).filter(has_text="RTU over TCP")
        await rtu_option.first.wait_for(timeout=10000)
        await rtu_option.first.click()

        host_field = page.locator("input[name='host']").or_(
            page.get_by_label("TCP endpoint hostname or IP address")
        )
        await host_field.first.wait_for(timeout=15000)
        await host_field.first.fill(MOCK_GATEWAY_HOST)

        port_field = page.locator("input[type='number']")
        await port_field.first.wait_for(timeout=15000)
        await port_field.first.fill(str(MOCK_GATEWAY_PORT))

        # Both themes load Step 1 & fill the form in parallel, then serialize Step 1 Submit ->
        # Step 2 because HA's `async_set_unique_id(..., raise_on_progress=True)` aborts a
        # second concurrent flow for the same gateway endpoint with `already_in_progress`.
        if submit_final and non_submit_done is not None:
            await non_submit_done.wait()

        async with scan_lock:
            await page.get_by_role("button", name="Submit").first.click()
            # Wait for Step 2 (Detected Meltem M-WRG units & profile assignment)
            await page.get_by_text("Detected Meltem M-WRG units").first.wait_for(timeout=25000)
        await _wait_for_paint(page)
        await page.wait_for_timeout(120)
        if "setup-profiles" in selected:
            out_step2 = OUTPUT_DIR / f"setup-profiles-{mode}.webp"
            png_bytes = await page.screenshot(animations="disabled")
            submit_png(png_bytes, out_step2)

        if submit_final:
            await page.get_by_role("button", name="Submit").first.click()
            await page.get_by_role("button", name="Finish").first.wait_for(timeout=25000)
            await page.get_by_role("button", name="Finish").first.click()
        else:
            close_btn = page.get_by_role("button", name="Close").or_(
                page.locator("ha-dialog-header ha-icon-button").first
            )
            await close_btn.first.click()
            await page.wait_for_timeout(150)
            if non_submit_done is not None:
                non_submit_done.set()
    finally:
        if not submit_final and non_submit_done is not None:
            non_submit_done.set()
        await page.close()


async def _configure_demo_devices_and_dashboard(client: _DemoClient) -> dict[str, Any]:
    """Rename units, assign areas, apply balanced airflow, and create demo automations via API."""
    areas_res = await client.ws_command({"type": "config/area_registry/list"})
    areas: list[dict[str, Any]] = areas_res.get("result") or []

    async def _ensure_area(name: str, icon: str) -> str:
        existing = next((a for a in areas if a.get("name") == name), None)
        if existing is not None:
            return str(existing["area_id"])
        created = await client.ws_command(
            {"type": "config/area_registry/create", "name": name, "icon": icon}
        )
        area_obj: dict[str, Any] = created["result"]
        areas.append(area_obj)
        return str(area_obj["area_id"])

    area_ids = {
        "living": await _ensure_area("Living Room", "mdi:sofa"),
        "bedroom": await _ensure_area("Bedroom", "mdi:bed-king"),
        "bathroom": await _ensure_area("Bathroom", "mdi:shower"),
        "utility": await _ensure_area("Utility Room", "mdi:home-automation"),
    }

    devices_res = await client.ws_command({"type": "config/device_registry/list"})
    meltem_devices = [
        d for d in (devices_res.get("result") or []) if d.get("manufacturer") == "Meltem"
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
                    "area_id": area_ids["utility"],
                }
            )
        elif "R00A002" in name:
            unit_by_slave["2"] = dev_id
            await client.ws_command(
                {
                    "type": "config/device_registry/update",
                    "device_id": dev_id,
                    "name_by_user": "Living Room",
                    "area_id": area_ids["living"],
                }
            )
        elif "R00A003" in name:
            unit_by_slave["3"] = dev_id
            await client.ws_command(
                {
                    "type": "config/device_registry/update",
                    "device_id": dev_id,
                    "name_by_user": "Bedroom",
                    "area_id": area_ids["bedroom"],
                }
            )
        elif "R00A004" in name:
            unit_by_slave["4"] = dev_id
            await client.ws_command(
                {
                    "type": "config/device_registry/update",
                    "device_id": dev_id,
                    "name_by_user": "Bathroom",
                    "area_id": area_ids["bathroom"],
                }
            )

    entities_res = await client.ws_command({"type": "config/entity_registry/list"})
    by_device: dict[str, dict[str, str]] = {}
    for ent in entities_res.get("result") or []:
        ent_dev_id = ent.get("device_id")
        if not ent_dev_id or ent.get("disabled_by"):
            continue
        dev_map = by_device.setdefault(str(ent_dev_id), {})
        tk = str(ent.get("translation_key") or ent["entity_id"])
        dev_map[tk] = str(ent["entity_id"])

    house_res = await client.ws_command(
        {"type": "meltem_ventilation/house_overview", "language": "en"}
    )
    house_units: list[dict[str, Any]] = (house_res.get("result") or {}).get("units") or []
    living_unit = next((u for u in house_units if u.get("slave") == 2), None)
    metadata: dict[str, Any] = {
        "gatewayId": gateway_id,
        "unitBySlave": unit_by_slave,
        "byDevice": by_device,
        "livingPath": living_unit.get("navigation_path") if living_unit else None,
    }

    living_id = unit_by_slave["2"]
    bedroom_id = unit_by_slave["3"]
    bathroom_id = unit_by_slave["4"]
    living_entities = by_device[living_id]

    # Enable "Link supply and extract air" on Living Room & apply a balanced command
    # so the device Activity card and Maintenance recent-writes section show crisp events.
    link_switch = living_entities["link_airflow"]
    await client.http_json("POST", "/api/services/switch/turn_on", {"entity_id": link_switch})
    await asyncio.sleep(0.25)
    await client.http_json(
        "POST",
        "/api/services/meltem_ventilation/set_airflow",
        {
            "device_id": living_id,
            "supply_airflow": 40,
            "extract_airflow": 40,
        },
    )

    # Create demo automations while waiting for Modbus readback confirmation.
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
                        "target": {"device_id": [living_id, bedroom_id, bathroom_id]},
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

    # Wait for Modbus readback confirmation so overview captures the settled steady state.
    confirm_deadline = time.monotonic() + 20.0
    while time.monotonic() < confirm_deadline:
        res = await client.ws_command(
            {"type": "meltem_ventilation/house_overview", "language": "en"}
        )
        pending = int((res.get("result") or {}).get("pending_unit_count") or 0)
        if pending == 0:
            break
        await asyncio.sleep(0.15)

    return metadata


def _demo_indoor_temp(i: int, steps: int) -> float:
    frac = i / (steps - 1)
    val = 21.3 + 0.5 * math.cos((1.0 - frac) * 2.0 * math.pi)
    return round(21.8 if i == steps - 1 else val, 1)


def _demo_outdoor_temp(i: int, steps: int) -> float:
    frac = i / (steps - 1)
    val = 5.4 + 2.0 * math.cos((1.0 - frac) * 2.0 * math.pi)
    return round(7.4 if i == steps - 1 else val, 1)


def _demo_supply_temp(i: int, steps: int) -> float:
    indoor = _demo_indoor_temp(i, steps)
    outdoor = _demo_outdoor_temp(i, steps)
    # Realistic ~84.7% sensible heat recovery efficiency
    val = outdoor + 0.847 * (indoor - outdoor)
    return round(19.6 if i == steps - 1 else val, 1)


def _demo_exhaust_temp(i: int, steps: int) -> float:
    indoor = _demo_indoor_temp(i, steps)
    outdoor = _demo_outdoor_temp(i, steps)
    val = outdoor + 0.17 * (indoor - outdoor)
    return round(9.8 if i == steps - 1 else val, 1)


def _demo_hrv_efficiency(i: int, steps: int) -> float:
    if i == steps - 1:
        return 84.7
    frac = i / (steps - 1)
    return round(84.2 + 1.1 * math.sin(frac * 2.0 * math.pi), 1)


def _demo_living_flow(i: int, steps: int) -> int:
    if i == steps - 1:
        return 40
    return 25 if i < 16 else (45 if 20 <= i <= 26 else 40)


def _demo_living_co2(i: int, steps: int) -> int:
    if i == steps - 1:
        return 685
    frac = i / (steps - 1)
    return round(640 + 210 * max(0.0, math.sin(frac * 2.0 * math.pi)))


def _demo_living_rh(i: int, steps: int) -> int:
    if i == steps - 1:
        return 48
    frac = i / (steps - 1)
    return round(47 + 6 * math.sin(frac * math.pi))


def _demo_bedroom_indoor_temp(i: int, steps: int) -> float:
    frac = i / (steps - 1)
    val = 18.9 + 0.5 * math.cos((1.0 - frac) * 2.0 * math.pi)
    return round(19.4 if i == steps - 1 else val, 1)


def _demo_bedroom_supply_temp(i: int, steps: int) -> float:
    indoor = _demo_bedroom_indoor_temp(i, steps)
    outdoor = _demo_outdoor_temp(i, steps)
    val = outdoor + 0.858 * (indoor - outdoor)
    return round(17.7 if i == steps - 1 else val, 1)


def _demo_bedroom_exhaust_temp(i: int, steps: int) -> float:
    indoor = _demo_bedroom_indoor_temp(i, steps)
    outdoor = _demo_outdoor_temp(i, steps)
    val = outdoor + 0.175 * (indoor - outdoor)
    return round(9.5 if i == steps - 1 else val, 1)


def _demo_bedroom_hrv(i: int, steps: int) -> float:
    if i == steps - 1:
        return 85.8
    frac = i / (steps - 1)
    return round(85.3 + 0.8 * math.sin(frac * 2.0 * math.pi), 1)


def _demo_bedroom_rh(i: int, steps: int) -> int:
    if i == steps - 1:
        return 51
    frac = i / (steps - 1)
    return round(50 + 5 * math.sin((frac + 0.2) * math.pi))


def _demo_bedroom_flow(i: int, steps: int) -> int:
    if i == steps - 1:
        return 25
    return 20 if i < 18 else 25


def _demo_bathroom_indoor_temp(i: int, steps: int) -> float:
    frac = i / (steps - 1)
    shower_bump = 0.6 * math.exp(-(((frac - 0.84) / 0.08) ** 2))
    val = 22.1 + 0.5 * math.cos((1.0 - frac) * 2.0 * math.pi) + shower_bump
    return round(22.6 if i == steps - 1 else val, 1)


def _demo_bathroom_supply_temp(i: int, steps: int) -> float:
    indoor = _demo_bathroom_indoor_temp(i, steps)
    outdoor = _demo_outdoor_temp(i, steps)
    val = outdoor + 0.816 * (indoor - outdoor)
    return round(19.8 if i == steps - 1 else val, 1)


def _demo_bathroom_exhaust_temp(i: int, steps: int) -> float:
    indoor = _demo_bathroom_indoor_temp(i, steps)
    outdoor = _demo_outdoor_temp(i, steps)
    val = outdoor + 0.23 * (indoor - outdoor)
    return round(10.9 if i == steps - 1 else val, 1)


def _demo_bathroom_hrv(i: int, steps: int) -> float:
    if i == steps - 1:
        return 81.6
    frac = i / (steps - 1)
    return round(81.1 + 0.9 * math.sin((frac + 0.15) * 2.0 * math.pi), 1)


def _demo_bathroom_rh(i: int, steps: int) -> int:
    if i == steps - 1:
        return 66
    frac = i / (steps - 1)
    shower_peak = 18.0 * math.exp(-(((frac - 0.88) / 0.12) ** 2))
    return round(54 + shower_peak)


def _demo_bathroom_supply_flow(i: int, steps: int) -> int:
    if i == steps - 1:
        return 30
    return 25 if i < 38 else 30


def _demo_bathroom_extract_flow(i: int, steps: int) -> int:
    if i == steps - 1:
        return 35
    return 25 if i < 38 else 35


def _build_demo_history_curves(
    living_entities: dict[str, str],
    gateway_entities: dict[str, str] | None,
    steps: int,
    *,
    bedroom_entities: dict[str, str] | None = None,
    bathroom_entities: dict[str, str] | None = None,
) -> dict[str, Any]:
    """Build deterministic 24h demo telemetry curves keyed by entity_id across all rooms."""

    curves: dict[str, Any] = {
        living_entities["extract_air_temperature"]: lambda i: _demo_indoor_temp(i, steps),
        living_entities["supply_air_temperature"]: lambda i: _demo_supply_temp(i, steps),
        living_entities["outdoor_air_temperature"]: lambda i: _demo_outdoor_temp(i, steps),
    }
    optional_living: tuple[tuple[str, Any], ...] = (
        ("exhaust_temperature", lambda i: _demo_exhaust_temp(i, steps)),
        ("heat_recovery_efficiency", lambda i: _demo_hrv_efficiency(i, steps)),
        ("supply_air_flow", lambda i: _demo_living_flow(i, steps)),
        ("extract_air_flow", lambda i: _demo_living_flow(i, steps)),
        ("airflow_balance", lambda _i: 0),
        ("co2_extract_air", lambda i: _demo_living_co2(i, steps)),
        ("humidity_extract_air", lambda i: _demo_living_rh(i, steps)),
    )
    for key, fn in optional_living:
        if entity_id := living_entities.get(key):
            curves[entity_id] = fn

    if bedroom_entities:
        optional_bedroom: tuple[tuple[str, Any], ...] = (
            ("extract_air_temperature", lambda i: _demo_bedroom_indoor_temp(i, steps)),
            ("supply_air_temperature", lambda i: _demo_bedroom_supply_temp(i, steps)),
            ("outdoor_air_temperature", lambda i: _demo_outdoor_temp(i, steps)),
            ("exhaust_temperature", lambda i: _demo_bedroom_exhaust_temp(i, steps)),
            ("heat_recovery_efficiency", lambda i: _demo_bedroom_hrv(i, steps)),
            ("humidity_extract_air", lambda i: _demo_bedroom_rh(i, steps)),
            ("supply_air_flow", lambda i: _demo_bedroom_flow(i, steps)),
            ("extract_air_flow", lambda i: _demo_bedroom_flow(i, steps)),
        )
        for key, fn in optional_bedroom:
            if entity_id := bedroom_entities.get(key):
                curves[entity_id] = fn

    if bathroom_entities:
        optional_bathroom: tuple[tuple[str, Any], ...] = (
            ("extract_air_temperature", lambda i: _demo_bathroom_indoor_temp(i, steps)),
            ("supply_air_temperature", lambda i: _demo_bathroom_supply_temp(i, steps)),
            ("outdoor_air_temperature", lambda i: _demo_outdoor_temp(i, steps)),
            ("exhaust_temperature", lambda i: _demo_bathroom_exhaust_temp(i, steps)),
            ("heat_recovery_efficiency", lambda i: _demo_bathroom_hrv(i, steps)),
            ("humidity_extract_air", lambda i: _demo_bathroom_rh(i, steps)),
            ("supply_air_flow", lambda i: _demo_bathroom_supply_flow(i, steps)),
            ("extract_air_flow", lambda i: _demo_bathroom_extract_flow(i, steps)),
        )
        for key, fn in optional_bathroom:
            if entity_id := bathroom_entities.get(key):
                curves[entity_id] = fn

    if gateway_entities:
        optional_gateway: tuple[tuple[str, Any], ...] = (
            (
                "gateway_supply_air_flow",
                lambda i: (
                    _demo_living_flow(i, steps)
                    + _demo_bedroom_flow(i, steps)
                    + _demo_bathroom_supply_flow(i, steps)
                ),
            ),
            (
                "gateway_extract_air_flow",
                lambda i: (
                    _demo_living_flow(i, steps)
                    + _demo_bedroom_flow(i, steps)
                    + _demo_bathroom_extract_flow(i, steps)
                ),
            ),
            (
                "gateway_airflow_delta",
                lambda i: (
                    _demo_bathroom_supply_flow(i, steps) - _demo_bathroom_extract_flow(i, steps)
                ),
            ),
        )
        for key, fn in optional_gateway:
            if entity_id := gateway_entities.get(key):
                curves[entity_id] = fn
    return curves


def _seed_recorder_history(
    living_entities: dict[str, str],
    gateway_entities: dict[str, str] | None = None,
    *,
    bedroom_entities: dict[str, str] | None = None,
    bathroom_entities: dict[str, str] | None = None,
) -> None:
    """Insert 24h of realistic temperature, airflow, and CO2 telemetry into Recorder SQLite."""
    db_path = DEMO_CONFIG_DIR / "home-assistant_v2.db"
    if not db_path.exists():
        return

    now_ts = DEMO_FIXED_NOW_UTC.timestamp()
    steps = 49
    step_s = 1800  # 30 minutes across 48 intervals -> full 24h window
    curves = _build_demo_history_curves(
        living_entities,
        gateway_entities,
        steps,
        bedroom_entities=bedroom_entities,
        bathroom_entities=bathroom_entities,
    )

    # Wait up to 12s for Recorder to flush initial states_meta rows
    deadline = time.monotonic() + 12.0
    seeded = 0
    while True:
        conn = sqlite3.connect(str(db_path), timeout=15)
        try:
            existing = {
                r[0]
                for r in conn.execute(
                    "SELECT entity_id FROM states_meta WHERE entity_id IN ({})".format(
                        ",".join("?" for _ in curves)
                    ),
                    tuple(curves.keys()),
                ).fetchall()
            }
            if len(existing) >= len(curves) or time.monotonic() >= deadline:
                for entity_id, fn in curves.items():
                    row = conn.execute(
                        "SELECT metadata_id FROM states_meta WHERE entity_id = ?",
                        (entity_id,),
                    ).fetchone()
                    if row is None:
                        continue
                    metadata_id = row[0]
                    attr_row = conn.execute(
                        "SELECT attributes_id FROM states WHERE metadata_id = ? "
                        "ORDER BY state_id DESC LIMIT 1",
                        (metadata_id,),
                    ).fetchone()
                    attributes_id = attr_row[0] if attr_row else None

                    rows_to_insert = []
                    # Seed 1-minute anchor points across the left 24h boundary [now-24h .. now-24h+6m]
                    # so curves always start flush at x=0 even as tick=True advances by 1-3 minutes.
                    start_val = str(fn(0))
                    for minute_offset in range(0, 7):
                        anchor_ts = now_ts - 86400.0 + minute_offset * 60.0
                        rows_to_insert.append(
                            (
                                start_val,
                                anchor_ts,
                                anchor_ts,
                                anchor_ts,
                                attributes_id,
                                0,
                                metadata_id,
                            )
                        )
                    for i in range(1, steps):
                        ts = now_ts - (steps - 1 - i) * step_s
                        rows_to_insert.append(
                            (str(fn(i)), ts, ts, ts, attributes_id, 0, metadata_id)
                        )
                    conn.executemany(
                        "INSERT INTO states "
                        "(state, last_changed_ts, last_reported_ts, last_updated_ts, "
                        "attributes_id, origin_idx, metadata_id) "
                        "VALUES (?, ?, ?, ?, ?, ?, ?)",
                        rows_to_insert,
                    )
                    seeded += 1
                conn.commit()
                break
        finally:
            conn.close()
        time.sleep(0.15)
    print(f"Seeded 24h Recorder history for {seeded}/{len(curves)} entities.")


async def _measure_selectors_bottom(page: Page, selectors: tuple[str, ...]) -> float:
    """Measure the lowest visible bounding box across ``selectors``."""
    max_bottom = 0.0
    for selector in selectors:
        loc = page.locator(selector)
        count = await loc.count()
        for idx in range(count):
            box = await loc.nth(idx).bounding_box()
            if box is not None and box["width"] > 0 and box["height"] > 0:
                max_bottom = max(max_bottom, float(box["y"] + box["height"]))
    return max_bottom


async def _wait_for_stable_selectors_bottom(
    page: Page,
    selectors: tuple[str, ...],
    *,
    interval_ms: int = 80,
    max_checks: int = 8,
) -> float:
    """Poll bottom coordinate until two consecutive measurements agree within 2 px."""
    prev = await _measure_selectors_bottom(page, selectors)
    for _ in range(max_checks):
        await page.wait_for_timeout(interval_ms)
        cur = await _measure_selectors_bottom(page, selectors)
        if abs(cur - prev) <= 2.0 and cur > 0:
            return cur
        prev = cur
    return prev


async def _measure_shadow_content_height(
    page: Page,
    host_tag: str,
    item_selectors: tuple[str, ...],
    *,
    stop_before_headers: tuple[str, ...] = (),
    padding: int = BOTTOM_PADDING_PX,
    min_height: int = 400,
    max_height: int = 3600,
) -> tuple[int, float, int, int]:
    """Measure tight content height inside a Home Assistant shadow-DOM page."""
    result: dict[str, Any] = await page.evaluate(
        """({ hostTag, itemSelectors }) => {
            const findHost = (root, tag) => {
                const queue = [root];
                while (queue.length > 0) {
                    const node = queue.shift();
                    if (!node) continue;
                    if (node.nodeType === 1 && node.tagName.toLowerCase() === tag) {
                        return node;
                    }
                    if (node.shadowRoot) queue.push(node.shadowRoot);
                    if (node.children) {
                        for (const child of node.children) queue.push(child);
                    }
                }
                return null;
            };

            const cardHeader = (el) => {
                const attr = el.getAttribute && el.getAttribute('header');
                if (attr && attr.trim()) return attr.trim();
                const heading = el.querySelector && el.querySelector('.card-header, h1, h2, h3');
                if (heading && heading.textContent && heading.textContent.trim()) {
                    return heading.textContent.trim();
                }
                if (el.shadowRoot) {
                    const sh = el.shadowRoot.querySelector('.card-header, h1, h2, h3');
                    if (sh && sh.textContent && sh.textContent.trim()) {
                        return sh.textContent.trim();
                    }
                }
                const firstLine = (el.textContent || '')
                    .split('\\n')
                    .map((s) => s.trim())
                    .find(Boolean);
                return firstLine || '';
            };

            const host = findHost(document.documentElement, hostTag.toLowerCase());
            if (!host) return { maxBottom: 0, cards: [] };

            const cards = [];
            let maxBottom = 0;
            const walk = (root) => {
                if (!root) return;
                if (root.nodeType === 1) {
                    for (const sel of itemSelectors) {
                        if (root.matches && root.matches(sel)) {
                            const rect = root.getBoundingClientRect();
                            if (rect.width > 0 && rect.height > 0) {
                                maxBottom = Math.max(maxBottom, rect.bottom);
                                cards.push({
                                    sel,
                                    header: cardHeader(root),
                                    top: rect.top,
                                    bottom: rect.bottom,
                                    height: rect.height,
                                });
                            }
                            break;
                        }
                    }
                }
                if (root.shadowRoot) walk(root.shadowRoot);
                if (root.children) {
                    for (const child of root.children) walk(child);
                }
            };
            walk(host);
            return { maxBottom, cards };
        }""",
        {"hostTag": host_tag, "itemSelectors": list(item_selectors)},
    )
    cards: list[dict[str, Any]] = result.get("cards", [])
    stop_prefixes = tuple(h.casefold() for h in stop_before_headers)
    if stop_prefixes and cards:
        excluded = [
            card
            for card in cards
            if any(str(card.get("header", "")).casefold().startswith(p) for p in stop_prefixes)
        ]
        cutoff_top = min((float(card["top"]) for card in excluded), default=None)
        if cutoff_top is not None:
            kept = [card for card in cards if float(card["bottom"]) <= cutoff_top + 1.0]
            max_bottom = max((float(card["bottom"]) for card in kept), default=0.0)
            gap = cutoff_top - max_bottom
            effective_pad = max(10, min(padding, math.floor(gap) - 2)) if max_bottom > 0 else 0
        else:
            max_bottom = float(result.get("maxBottom", 0))
            effective_pad = padding
    else:
        max_bottom = float(result.get("maxBottom", 0))
        effective_pad = padding

    target_h = (
        max(min_height, min(max_height, math.ceil(max_bottom) + effective_pad))
        if max_bottom > 0
        else min_height
    )
    return target_h, max_bottom, effective_pad, len(cards)


async def _wait_for_stable_shadow_height(
    page: Page,
    host_tag: str,
    item_selectors: tuple[str, ...],
    *,
    stop_before_headers: tuple[str, ...] = (),
    padding: int = BOTTOM_PADDING_PX,
    min_height: int = 400,
    max_height: int = 3600,
    interval_ms: int = 80,
    max_checks: int = 8,
) -> tuple[int, float, int, int]:
    prev = await _measure_shadow_content_height(
        page,
        host_tag,
        item_selectors,
        stop_before_headers=stop_before_headers,
        padding=padding,
        min_height=min_height,
        max_height=max_height,
    )
    for _ in range(max_checks):
        await page.wait_for_timeout(interval_ms)
        cur = await _measure_shadow_content_height(
            page,
            host_tag,
            item_selectors,
            stop_before_headers=stop_before_headers,
            padding=padding,
            min_height=min_height,
            max_height=max_height,
        )
        if abs(cur[1] - prev[1]) <= 2.0 and cur[1] > 0:
            return cur
        prev = cur
    return prev


@dataclass(slots=True)
class _WorkerState:
    """Tracks SPA initialization and viewport state on one reusable Playwright page."""

    page: Page
    mode: str
    selected: set[str]
    submit_png: Any
    initialized: bool = False
    viewport_width: int = VIEWPORT_MAIN["width"]
    viewport_height: int = MEASURE_HEIGHT

    def wants(self, shot_name: str) -> bool:
        return shot_name in self.selected

    async def ensure_viewport(self, width: int, height: int = MEASURE_HEIGHT) -> None:
        if self.viewport_width != width or self.viewport_height != height:
            await self.page.set_viewport_size({"width": width, "height": height})
            self.viewport_width = width
            self.viewport_height = height
            await _wait_for_paint(self.page)

    async def navigate(
        self,
        path: str,
        *,
        width: int,
        height: int = MEASURE_HEIGHT,
        scope_tags: tuple[str, ...] = ("hui-sections-view", "hui-view"),
        required_tags: tuple[str, ...] = (),
        required_text: str | None = None,
    ) -> None:
        """Navigate via HA's client-side SPA router after the initial cold load."""
        await self.ensure_viewport(width, height)
        if not self.initialized:
            await self.page.goto(f"{BASE_URL}{path}", wait_until="domcontentloaded")
            self.initialized = True
        else:
            await self.page.evaluate(
                """(targetPath) => {
                    window.history.pushState(null, "", targetPath);
                    window.dispatchEvent(
                        new CustomEvent("location-changed", { detail: { replace: false } })
                    );
                }""",
                path,
            )
            try:
                await self.page.wait_for_function(
                    "(p) => window.location.pathname === p",
                    arg=path,
                    timeout=3000,
                )
            except Exception:  # noqa: BLE001 - fall back to full navigation if SPA route stalls
                await self.page.goto(f"{BASE_URL}{path}", wait_until="domcontentloaded")

        try:
            await _wait_for_view_ready(
                self.page,
                scope_tags=scope_tags,
                required_tags=required_tags,
                required_text=required_text,
                timeout_ms=15000 if self.initialized else 25000,
            )
        except Exception:  # noqa: BLE001 - retry once after hard reload
            await self.page.goto(f"{BASE_URL}{path}", wait_until="domcontentloaded")
            await _wait_for_view_ready(
                self.page,
                scope_tags=scope_tags,
                required_tags=required_tags,
                required_text=required_text,
                timeout_ms=25000,
            )
        await _dismiss_http_confirm_if_present(self.page)

    async def capture_selectors(
        self,
        shot_name: str,
        width: int,
        selectors: tuple[str, ...],
        *,
        padding: int = BOTTOM_PADDING_PX,
        min_height: int = 400,
        max_height: int = MEASURE_HEIGHT,
    ) -> None:
        """Measure lowest matching selector and capture via single-pass clip."""
        max_bottom = await _wait_for_stable_selectors_bottom(self.page, selectors)
        target_h = (
            max(min_height, min(max_height, math.ceil(max_bottom) + padding))
            if max_bottom > 0
            else min_height
        )
        print(f"  {shot_name}-{self.mode}: {width}x{target_h} (content bottom={max_bottom:.0f}px)")
        out_path = OUTPUT_DIR / f"{shot_name}-{self.mode}.webp"
        png_bytes = await self.page.screenshot(
            clip={"x": 0.0, "y": 0.0, "width": float(width), "height": float(target_h)},
            animations="disabled",
        )
        self.submit_png(png_bytes, out_path)

    async def capture_shadow_page(
        self,
        shot_name: str,
        width: int,
        host_tag: str,
        item_selectors: tuple[str, ...],
        *,
        stop_before_headers: tuple[str, ...] = (),
        padding: int = BOTTOM_PADDING_PX,
        min_height: int = 400,
        max_height: int = MEASURE_HEIGHT,
    ) -> None:
        """Measure shadow-DOM cards and capture via single-pass clip."""
        target_h, max_bottom, eff_pad, item_count = await _wait_for_stable_shadow_height(
            self.page,
            host_tag,
            item_selectors,
            stop_before_headers=stop_before_headers,
            padding=padding,
            min_height=min_height,
            max_height=max_height,
        )
        print(
            f"  {shot_name}-{self.mode}: {width}x{target_h} "
            f"(content bottom={max_bottom:.0f}px, pad={eff_pad}px, items={item_count})"
        )
        out_path = OUTPUT_DIR / f"{shot_name}-{self.mode}.webp"
        png_bytes = await self.page.screenshot(
            clip={"x": 0.0, "y": 0.0, "width": float(width), "height": float(target_h)},
            animations="disabled",
        )
        self.submit_png(png_bytes, out_path)


async def _capture_group_primary(worker: _WorkerState, *, metadata: dict[str, Any]) -> None:
    """Capture Hero Overview and Room Detail Subview."""
    if worker.wants("dashboard-overview"):
        await worker.navigate(
            "/meltem-ventilation/overview",
            width=VIEWPORT_MAIN["width"],
            required_tags=("meltem-house-control-card", "meltem-room-card"),
        )
        await worker.capture_selectors(
            "dashboard-overview",
            VIEWPORT_MAIN["width"],
            ("meltem-house-control-card", "meltem-room-card"),
        )

    living_path = metadata.get("livingPath")
    if worker.wants("dashboard-room") and living_path:
        await worker.navigate(
            f"/meltem-ventilation/{living_path}",
            width=VIEWPORT_ROOM["width"],
            required_tags=(
                "meltem-room-card",
                "meltem-unit-settings-card",
                "meltem-heat-recovery-card",
                "meltem-climate-chart-card",
            ),
        )
        await worker.capture_selectors(
            "dashboard-room",
            VIEWPORT_ROOM["width"],
            (
                "meltem-room-card",
                "meltem-unit-settings-card",
                "meltem-heat-recovery-card",
                "meltem-climate-chart-card",
            ),
        )


async def _capture_group_tabs(worker: _WorkerState) -> None:
    """Capture Cross-Ventilation Studio subview, Climate & HRV, and Maintenance & System tabs."""
    if worker.wants("dashboard-cross-vent"):
        await worker.navigate(
            "/meltem-ventilation/cross-ventilation",
            width=VIEWPORT_CROSS_VENT["width"],
            required_tags=("meltem-cross-ventilation-card", "meltem-climate-chart-card"),
        )
        suggestion_btn = worker.page.locator(
            "meltem-cross-ventilation-card .mv-cv-suggestion-btn"
        ).first
        if await suggestion_btn.count() > 0:
            await suggestion_btn.click()
            await worker.page.evaluate("() => document.activeElement?.blur?.()")
            await worker.page.mouse.move(0, 0)
            await _wait_for_paint(worker.page)
        else:
            rows = worker.page.locator("meltem-cross-ventilation-card .mv-cv-unit-row")
            if await rows.count() >= 3:
                await rows.nth(0).locator(".role-supply").click()
                await rows.nth(1).locator(".role-supply").click()
                await rows.nth(2).locator(".role-extract").click()
                await _wait_for_paint(worker.page)
        await worker.capture_selectors(
            "dashboard-cross-vent",
            VIEWPORT_CROSS_VENT["width"],
            ("meltem-cross-ventilation-card", "meltem-climate-chart-card"),
        )

    if worker.wants("dashboard-climate"):
        await worker.navigate(
            "/meltem-ventilation/climate",
            width=VIEWPORT_CLIMATE["width"],
            required_tags=("meltem-climate-chart-card", "meltem-heat-recovery-card"),
        )
        await _wait_for_stable_selectors_bottom(
            worker.page, ("meltem-climate-chart-card", "meltem-heat-recovery-card")
        )
        hrv_cards = worker.page.locator("meltem-heat-recovery-card")
        hrv_count = await hrv_cards.count()
        hrv_boxes: list[dict[str, float]] = []
        for idx in range(hrv_count):
            box = await hrv_cards.nth(idx).bounding_box()
            if box is not None and box["width"] > 0 and box["height"] > 0:
                hrv_boxes.append(box)
        width = VIEWPORT_CLIMATE["width"]
        target_h = VIEWPORT_CLIMATE["height"]
        if hrv_boxes:
            first_row_y = min(box["y"] for box in hrv_boxes)
            first_row_bottom = max(
                box["y"] + box["height"] for box in hrv_boxes if box["y"] <= first_row_y + 12
            )
            next_row_tops = [box["y"] for box in hrv_boxes if box["y"] > first_row_y + 12]
            if next_row_tops:
                gap = min(next_row_tops) - first_row_bottom
                pad = max(12, min(BOTTOM_PADDING_PX, math.floor(gap) - 2))
            else:
                pad = BOTTOM_PADDING_PX
            target_h = max(760, math.ceil(first_row_bottom) + pad)
            print(
                f"  dashboard-climate-{worker.mode}: {width}x{target_h} "
                f"(row1 bottom={first_row_bottom:.0f}px, pad={pad}px)"
            )
        out_path = OUTPUT_DIR / f"dashboard-climate-{worker.mode}.webp"
        png_bytes = await worker.page.screenshot(
            clip={"x": 0.0, "y": 0.0, "width": float(width), "height": float(target_h)},
            animations="disabled",
        )
        worker.submit_png(png_bytes, out_path)

    if worker.wants("dashboard-maintenance"):
        await worker.navigate(
            "/meltem-ventilation/maintenance",
            width=VIEWPORT_MAINTENANCE["width"],
            required_tags=("meltem-filter-maintenance-card", "meltem-system-health-card"),
        )
        try:
            await worker.page.locator("hui-logbook-card .entry-container").first.wait_for(
                timeout=4000
            )
        except Exception:  # noqa: BLE001 - logbook entries are optional during demo capture
            pass
        unit_toggle = worker.page.locator("meltem-system-health-card .sh-unit-summary").first
        if await unit_toggle.count() > 0:
            await unit_toggle.click()
            await worker.page.evaluate("() => document.activeElement?.blur?.()")
            await worker.page.mouse.move(0, 0)
            await _wait_for_paint(worker.page)
        await worker.capture_selectors(
            "dashboard-maintenance",
            VIEWPORT_MAINTENANCE["width"],
            ("meltem-filter-maintenance-card", "meltem-system-health-card", "hui-logbook-card"),
        )


async def _capture_group_config(worker: _WorkerState, *, metadata: dict[str, Any]) -> None:
    """Capture Integration overview, Living Room device page, and Gateway device page."""
    if worker.wants("integration-overview"):
        await worker.navigate(
            "/config/integrations/integration/meltem_ventilation",
            width=VIEWPORT_INTEGRATION["width"],
            scope_tags=("ha-config-integration-page",),
            required_text="Meltem",
        )
        await worker.capture_shadow_page(
            "integration-overview",
            VIEWPORT_INTEGRATION["width"],
            "ha-config-integration-page",
            ("ha-card", "ha-expansion-panel", ".container > *"),
        )

    if worker.wants("device-unit"):
        living_id = metadata["unitBySlave"]["2"]
        await worker.navigate(
            f"/config/devices/device/{living_id}",
            width=VIEWPORT_DEVICE["width"],
            scope_tags=("ha-config-device-page",),
            required_text="Living Room",
        )
        await worker.capture_shadow_page(
            "device-unit",
            VIEWPORT_DEVICE["width"],
            "ha-config-device-page",
            ("ha-card",),
            stop_before_headers=("Configuration", "Diagnostic"),
        )

    if worker.wants("device-gateway"):
        gateway_id = metadata["gatewayId"]
        await worker.navigate(
            f"/config/devices/device/{gateway_id}",
            width=VIEWPORT_DEVICE["width"],
            scope_tags=("ha-config-device-page",),
            required_text="Gateway",
        )
        await worker.capture_shadow_page(
            "device-gateway",
            VIEWPORT_DEVICE["width"],
            "ha-config-device-page",
            ("ha-card",),
        )


def _encode_webp_bytes(png_bytes: bytes, path: Path, *, lossless: bool = True) -> tuple[int, int]:
    """Encode raw Playwright PNG bytes directly to RGB WebP (lossless by default)."""
    from PIL import Image

    with Image.open(io.BytesIO(png_bytes)) as img:
        rgb = img.convert("RGB")
        buf = io.BytesIO()
        if lossless:
            rgb.save(
                buf,
                format="WEBP",
                lossless=True,
                quality=WEBP_LOSSLESS_QUALITY,
                method=WEBP_LOSSLESS_METHOD,
            )
        else:
            rgb.save(buf, format="WEBP", lossless=False, quality=88, method=WEBP_LOSSLESS_METHOD)
        data = buf.getvalue()
    path.write_bytes(data)
    return len(png_bytes), len(data)


def _encode_webp_worker(args: tuple[bytes, str, bool]) -> tuple[int, int]:
    """Top-level picklable WebP encoding worker."""
    png_bytes, path_str, lossless = args
    return _encode_webp_bytes(png_bytes, Path(path_str), lossless=lossless)


def _reoptimize_webp_worker(args: tuple[str, bool]) -> tuple[int, int]:
    """Top-level picklable worker to re-encode an existing WebP file."""
    from PIL import Image

    path_str, lossless = args
    path = Path(path_str)
    before = path.stat().st_size
    with Image.open(path) as img:
        rgb = img.convert("RGB")
        buf = io.BytesIO()
        if lossless:
            rgb.save(
                buf,
                format="WEBP",
                lossless=True,
                quality=WEBP_LOSSLESS_QUALITY,
                method=WEBP_LOSSLESS_METHOD,
            )
        else:
            rgb.save(buf, format="WEBP", lossless=False, quality=88, method=WEBP_LOSSLESS_METHOD)
        data = buf.getvalue()
    if len(data) < before:
        path.write_bytes(data)
    return before, path.stat().st_size


def _create_image_executor() -> ProcessPoolExecutor:
    """Use a process pool to encode WebP across CPU cores without GIL contention."""
    max_workers = max(1, min(os.cpu_count() or 4, 8))
    return ProcessPoolExecutor(max_workers=max_workers)


def _report_optimization(results: list[tuple[int, int]], *, lossless: bool = True) -> None:
    if not results:
        return
    total_before = sum(b for b, _ in results)
    total_after = sum(a for _, a in results)
    saved_pct = (100.0 * (total_before - total_after) / total_before) if total_before else 0.0
    mode_label = "lossless RGB" if lossless else "lossy q=88"
    print(
        f"Encoded {len(results)} WebPs ({mode_label}): "
        f"{total_before / 1024:.0f} KB -> {total_after / 1024:.0f} KB (-{saved_pct:.0f}%)"
    )


def _optimize_screenshots(directory: Path = OUTPUT_DIR, *, lossless: bool = True) -> None:
    """Re-optimize all generated light/dark WebP screenshots in ``directory`` in parallel."""
    targets = sorted(
        p for p in directory.glob("*.webp") if p.name.endswith(("-light.webp", "-dark.webp"))
    )
    if not targets:
        return
    with _create_image_executor() as executor:
        results = list(executor.map(_reoptimize_webp_worker, ((str(p), lossless) for p in targets)))
    _report_optimization(results, lossless=lossless)


def _find_cached_chromium() -> Path | None:
    """Return the newest cached Playwright Chromium binary if the pinned build is absent."""
    roots: list[Path] = []
    if env_dir := os.environ.get("PLAYWRIGHT_BROWSERS_PATH"):
        roots.append(Path(env_dir))
    roots.extend(
        [
            Path.home() / "Library" / "Caches" / "ms-playwright",
            Path.home() / ".cache" / "ms-playwright",
        ]
    )
    patterns = (
        "chromium-*/chrome-mac-*/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chromium-*/chrome-linux*/chrome",
        "chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell",
    )
    for root in roots:
        if not root.is_dir():
            continue
        for pattern in patterns:
            matches = sorted(
                root.glob(pattern),
                key=lambda path: tuple(
                    (0, int(part), "") if part.isdigit() else (1, 0, part)
                    for part in re.split(r"(\d+)", str(path))
                ),
                reverse=True,
            )
            for candidate in matches:
                if candidate.is_file() and os.access(candidate, os.X_OK):
                    return candidate
    return None


async def _capture_responsive_views(
    context: BrowserContext,
    *,
    mode: str,
    metadata: dict[str, Any],
    out_dir: Path,
    submit_png: Any,
) -> None:
    """Capture mobile (360px, 390px) and tablet (768px) views and verify zero horizontal overflow."""
    await asyncio.to_thread(out_dir.mkdir, parents=True, exist_ok=True)
    living_path = metadata.get("livingPath")
    card_selectors = (
        "meltem-house-control-card",
        "meltem-room-card",
        "meltem-cross-ventilation-card",
        "meltem-heat-recovery-card",
        "meltem-climate-chart-card",
        "meltem-climate-matrix-card",
        "meltem-unit-settings-card",
        "meltem-filter-maintenance-card",
        "meltem-system-health-card",
        "hui-logbook-card",
    )

    views: list[tuple[str, str, str]] = [
        ("overview", "/meltem-ventilation/overview", "meltem-room-card"),
        ("cross-vent", "/meltem-ventilation/cross-ventilation", "meltem-cross-ventilation-card"),
        ("climate", "/meltem-ventilation/climate", "meltem-heat-recovery-card"),
        ("maintenance", "/meltem-ventilation/maintenance", "meltem-system-health-card"),
    ]
    if living_path:
        views.insert(1, ("room", f"/meltem-ventilation/{living_path}", "meltem-unit-settings-card"))

    page = await context.new_page()
    await page.clock.set_fixed_time(DEMO_FIXED_NOW)
    worker = _WorkerState(page=page, mode=mode, selected=set(), submit_png=submit_png)
    total_checked_cards = 0
    total_views = 0
    total_overflows = 0
    try:
        for bp_label, width in (("mobile-360", 360), ("mobile-390", 390), ("tablet-768", 768)):
            for view_slug, rel_url, wait_sel in views:
                if bp_label == "mobile-390" and view_slug not in ("overview", "room"):
                    continue
                total_views += 1
                await worker.navigate(
                    rel_url,
                    width=width,
                    height=3200,
                    required_tags=(wait_sel,),
                )

                if view_slug == "cross-vent":
                    suggestion_btn = page.locator(
                        "meltem-cross-ventilation-card .mv-cv-suggestion-btn"
                    ).first
                    if await suggestion_btn.count() > 0:
                        await suggestion_btn.click()
                        await page.evaluate("() => document.activeElement?.blur?.()")
                        await page.mouse.move(0, 0)
                        await _wait_for_paint(page)
                    else:
                        rows = page.locator("meltem-cross-ventilation-card .mv-cv-unit-row")
                        if await rows.count() >= 3:
                            await rows.nth(0).locator(".role-supply").click()
                            await rows.nth(1).locator(".role-supply").click()
                            await rows.nth(2).locator(".role-extract").click()
                            await _wait_for_paint(page)
                elif view_slug == "maintenance":
                    try:
                        await page.locator("hui-logbook-card .entry-container").first.wait_for(
                            timeout=3000
                        )
                    except Exception:  # noqa: BLE001 - logbook entries are optional during mobile audit
                        pass
                    toggle = page.locator("meltem-system-health-card .sh-unit-summary").first
                    if await toggle.count() > 0:
                        await toggle.click()
                        await page.evaluate("() => document.activeElement?.blur?.()")
                        await page.mouse.move(0, 0)
                        await _wait_for_paint(page)

                bottom = await _wait_for_stable_selectors_bottom(page, card_selectors)
                target_h = min(3200, max(720, math.ceil(bottom) + 24))

                overflow_result: dict[str, Any] = await page.evaluate(
                    """(selectors) => {
                        const targetTags = new Set(selectors.map((s) => s.toLowerCase()));
                        const bad = [];
                        let checkedCards = 0;

                        if (document.documentElement.scrollWidth > window.innerWidth + 1) {
                            bad.push(
                                `document(${document.documentElement.scrollWidth}>${window.innerWidth})`
                            );
                        }

                        function checkCard(tag, host) {
                            checkedCards += 1;
                            const impl = host.querySelector(`${tag}-impl`);
                            const root = (impl && impl.shadowRoot) || host.shadowRoot;
                            if (!root) {
                                bad.push(`${tag}(no-shadow-root)`);
                                return;
                            }
                            const card = root.querySelector('ha-card');
                            if (!card) {
                                bad.push(`${tag}(no-ha-card)`);
                                return;
                            }
                            if (card.scrollWidth > card.clientWidth + 1) {
                                bad.push(`${tag}(${card.scrollWidth}>${card.clientWidth})`);
                            }
                            for (const table of root.querySelectorAll('.cm-table')) {
                                if (table.scrollWidth > table.clientWidth + 1) {
                                    bad.push(`${tag}.cm-table(${table.scrollWidth}>${table.clientWidth})`);
                                }
                            }
                        }

                        function walk(node) {
                            if (!node) return;
                            if (node.nodeType === 1) {
                                const style = window.getComputedStyle(node);
                                if (style.display === 'none' || style.visibility === 'hidden') return;
                                const tag = node.tagName.toLowerCase();
                                const r = node.getBoundingClientRect();
                                if (r.width > 0 && r.height > 0 && targetTags.has(tag)) {
                                    checkCard(tag, node);
                                }
                                if (node.shadowRoot) walk(node.shadowRoot);
                            }
                            const children = node.children || [];
                            for (const child of children) walk(child);
                        }

                        walk(document);
                        return { checkedCards, bad };
                    }""",
                    list(card_selectors[:-1]),
                )
                checked_cards = int(overflow_result.get("checkedCards", 0))
                overflows: list[str] = list(overflow_result.get("bad") or [])
                total_checked_cards += checked_cards
                total_overflows += len(overflows)
                if checked_cards == 0:
                    print(
                        f"WARNING: responsive overflow check found 0 Meltem cards on "
                        f"{bp_label} {view_slug} ({mode})",
                        file=sys.stderr,
                    )
                if overflows:
                    print(
                        f"WARNING: horizontal overflow on {bp_label} {view_slug} ({mode}): {overflows}",
                        file=sys.stderr,
                    )

                out_path = out_dir / f"{bp_label}-{view_slug}-{mode}.webp"
                png_bytes = await page.screenshot(
                    clip={"x": 0.0, "y": 0.0, "width": float(width), "height": float(target_h)},
                    animations="disabled",
                )
                submit_png(png_bytes, out_path)
        print(
            f"Responsive overflow audit ({mode}): checked {total_checked_cards} Meltem card(s) "
            f"across {total_views} view(s), {total_overflows} overflow(s)"
        )
    finally:
        await page.close()


async def _create_theme_context(
    browser: Browser, tokens: dict[str, Any], *, dark: bool
) -> BrowserContext:
    ctx = await browser.new_context(
        viewport={"width": VIEWPORT_MAIN["width"], "height": MEASURE_HEIGHT},
        device_scale_factor=1,
        color_scheme="dark" if dark else "light",
        reduced_motion="reduce",
        timezone_id=DEMO_TIMEZONE,
        locale="en-US",
    )
    await _inject_auth(ctx, tokens, dark=dark)
    return ctx


async def _launch_browser(pw: Any) -> Browser:
    try:
        return await pw.chromium.launch(headless=True)
    except Exception as err:
        if "Executable doesn't exist" not in str(err):
            raise
        fallback = _find_cached_chromium()
        if fallback is None:
            raise
        print(f"Using cached Playwright Chromium binary: {fallback}")
        return await pw.chromium.launch(headless=True, executable_path=str(fallback))


async def _capture_theme_parallel(
    context: BrowserContext,
    *,
    mode: str,
    metadata: dict[str, Any],
    selected: set[str],
    workers_per_theme: int,
    submit_png: Any,
    responsive_dir: Path | None,
) -> None:
    """Capture all selected post-setup views across ``workers_per_theme`` reusable SPA pages."""
    group_tasks: list[Any] = [
        lambda w: _capture_group_primary(w, metadata=metadata),
        lambda w: _capture_group_tabs(w),
        lambda w: _capture_group_config(w, metadata=metadata),
    ]
    queue: asyncio.Queue[Any] = asyncio.Queue()
    for task_fn in group_tasks:
        queue.put_nowait(task_fn)

    async def _run_worker() -> None:
        page = await context.new_page()
        await page.clock.set_fixed_time(DEMO_FIXED_NOW)
        worker = _WorkerState(page=page, mode=mode, selected=selected, submit_png=submit_png)
        try:
            while not queue.empty():
                task_fn = queue.get_nowait()
                await task_fn(worker)
        finally:
            await page.close()

    num_pages = max(1, min(workers_per_theme, len(group_tasks)))
    await asyncio.gather(*(_run_worker() for _ in range(num_pages)))
    if responsive_dir is not None:
        print(f"Capturing {mode} responsive mobile & tablet screenshots...")
        await _capture_responsive_views(
            context,
            mode=mode,
            metadata=metadata,
            out_dir=responsive_dir,
            submit_png=submit_png,
        )


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate deterministic Meltem Modbus screenshots via local HA + Playwright."
    )
    parser.add_argument(
        "--optimize-only",
        action="store_true",
        help="Re-optimize existing light/dark WebPs in parallel without starting Home Assistant.",
    )
    parser.add_argument(
        "--quantize",
        action="store_true",
        help="Encode lossy WebP (q=88) instead of lossless RGB WebP.",
    )
    parser.add_argument(
        "--responsive-dir",
        type=Path,
        default=None,
        help="Optional directory for additional mobile (360/390px) and tablet (768px) screenshots.",
    )
    parser.add_argument(
        "--workers",
        type=int,
        default=DEFAULT_WORKERS_PER_THEME,
        help=f"Parallel Playwright worker pages per theme (default: {DEFAULT_WORKERS_PER_THEME}).",
    )
    parser.add_argument(
        "--theme",
        choices=("both", "light", "dark"),
        default="both",
        help="Theme(s) to capture (default: both).",
    )
    parser.add_argument(
        "--only",
        action="append",
        default=[],
        help=(
            "Restrict capture to matching screenshot base names (glob or substring, repeatable "
            "or comma-separated, e.g. --only dashboard-overview --only 'device-*')."
        ),
    )
    return parser.parse_args(argv)


def _resolve_selected_shots(only_filters: list[str]) -> set[str]:
    if not only_filters:
        return set(ALL_SHOT_NAMES)
    patterns = [part.strip() for raw in only_filters for part in raw.split(",") if part.strip()]
    if not patterns:
        return set(ALL_SHOT_NAMES)
    matched = {
        name
        for name in ALL_SHOT_NAMES
        if any(fnmatch.fnmatch(name, pat) or pat in name for pat in patterns)
    }
    if not matched:
        raise ValueError(
            f"--only patterns {patterns!r} matched no screenshots. "
            f"Valid names: {', '.join(ALL_SHOT_NAMES)}"
        )
    return matched


async def _run_demo_session(
    *,
    selected: set[str],
    themes: tuple[tuple[str, bool], ...],
    workers_per_theme: int,
    lossless: bool,
    responsive_dir: Path | None,
    t_total_start: float,
) -> None:
    from playwright.async_api import async_playwright

    await asyncio.to_thread(OUTPUT_DIR.mkdir, parents=True, exist_ok=True)
    timeout = aiohttp.ClientTimeout(total=30)
    connector = aiohttp.TCPConnector(limit=16)

    async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
        client = _DemoClient(session=session)
        try:
            print("Starting local Home Assistant demo instance...")
            await _wait_for_ha(client, timeout_s=90.0)
            t_ha_ready = time.perf_counter()

            print("Completing onboarding...")
            tokens = await _complete_onboarding(client)

            futures: list[Future[tuple[int, int]]] = []
            with _create_image_executor() as image_executor:

                def _submit(png_bytes: bytes, path: Path) -> None:
                    futures.append(
                        image_executor.submit(_encode_webp_worker, (png_bytes, str(path), lossless))
                    )

                async with async_playwright() as pw:
                    browser = await _launch_browser(pw)
                    contexts: dict[str, BrowserContext] = {}
                    for mode, dark in themes:
                        contexts[mode] = await _create_theme_context(browser, tokens, dark=dark)
                    try:
                        # Phase 1: Setup wizard screenshots in parallel across selected themes
                        # (or fast REST config-entry creation when --only skips setup shots).
                        wants_setup = bool(selected & {"setup-connection", "setup-profiles"})
                        t_setup_start = time.perf_counter()
                        if wants_setup:
                            theme_list = list(contexts.keys())
                            print(
                                f"Capturing {', '.join(theme_list)} setup wizard screenshots in parallel..."
                            )
                            submit_mode = "dark" if "dark" in contexts else theme_list[-1]
                            scan_lock = asyncio.Lock()
                            non_submit_done = asyncio.Event() if len(theme_list) > 1 else None
                            await asyncio.gather(
                                *(
                                    _open_setup_flow_and_capture(
                                        ctx,
                                        mode=mode,
                                        selected=selected,
                                        submit_final=(mode == submit_mode),
                                        scan_lock=scan_lock,
                                        non_submit_done=non_submit_done,
                                        submit_png=_submit,
                                    )
                                    for mode, ctx in contexts.items()
                                )
                            )
                        else:
                            print("Creating Meltem Modbus demo entry via REST API...")
                            await _create_meltem_entry_via_rest(client)
                        t_setup_done = time.perf_counter()

                        # Phase 2: Configure areas/devices/automations as soon as initial fast
                        # entities appear, then wait until all 3 units + control settings (14/14
                        # read groups) are fresh before seeding 24h Recorder history.
                        print("Waiting for Meltem entities to populate from mock gateway...")
                        await _wait_for_populated_entities(
                            client,
                            (
                                ("extract_air_temperature", 3),
                                ("supply_air_temperature", 3),
                                ("outdoor_air_temperature", 3),
                                ("heat_recovery_efficiency", 3),
                                ("total_supply_air_flow", 1),
                            ),
                        )
                        metadata = await _configure_demo_devices_and_dashboard(client)
                        await _wait_for_populated_entities(
                            client,
                            (
                                ("days_until_filter_change", 3),
                                ("humidity_starting_point", 1),
                                ("co2_starting_point", 1),
                            ),
                        )
                        print("Seeding 24h Recorder history for dashboard charts...")
                        living_id = metadata["unitBySlave"]["2"]
                        bedroom_id = metadata["unitBySlave"]["3"]
                        bathroom_id = metadata["unitBySlave"]["4"]
                        gateway_id = metadata["gatewayId"]
                        await asyncio.to_thread(
                            _seed_recorder_history,
                            metadata["byDevice"][living_id],
                            metadata["byDevice"].get(gateway_id),
                            bedroom_entities=metadata["byDevice"].get(bedroom_id),
                            bathroom_entities=metadata["byDevice"].get(bathroom_id),
                        )
                        t_seed_done = time.perf_counter()

                        # Phase 3: Capture configured views in parallel across themes & workers.
                        post_setup_shots = selected - {"setup-connection", "setup-profiles"}
                        t_cap_start = time.perf_counter()
                        if post_setup_shots or responsive_dir is not None:
                            print(
                                f"Capturing {len(post_setup_shots)} configured view(s) in "
                                f"{', '.join(contexts.keys())} mode "
                                f"({workers_per_theme} worker page(s)/theme)..."
                            )
                            await asyncio.gather(
                                *(
                                    _capture_theme_parallel(
                                        ctx,
                                        mode=mode,
                                        metadata=metadata,
                                        selected=selected,
                                        workers_per_theme=workers_per_theme,
                                        submit_png=_submit,
                                        responsive_dir=responsive_dir,
                                    )
                                    for mode, ctx in contexts.items()
                                )
                            )
                        t_cap_done = time.perf_counter()
                    finally:
                        for ctx in contexts.values():
                            await ctx.close()
                        await browser.close()

                t_opt_start = time.perf_counter()
                results = [await asyncio.to_thread(fut.result) for fut in futures]
                t_opt_done = time.perf_counter()
                _report_optimization(results, lossless=lossless)

            total_s = time.perf_counter() - t_total_start
            print(
                f"Timings: HA boot {t_ha_ready - t_total_start:.1f}s | "
                f"setup {t_setup_done - t_setup_start:.1f}s | "
                f"seeding {t_seed_done - t_setup_done:.1f}s | "
                f"capture {t_cap_done - t_cap_start:.1f}s | "
                f"WebP wait {t_opt_done - t_opt_start:.1f}s | "
                f"total {total_s:.1f}s"
            )
            print(f"Done! Screenshots saved to {OUTPUT_DIR}")
        finally:
            await client.close()


def _run_demo_hass(config_dir: str, iso_timestamp: str) -> int:
    """Boot Home Assistant in-process under a ticking fixed wall-clock anchor."""
    try:
        import time_machine
    except ImportError:
        print(
            "ERROR: time-machine is required for deterministic screenshots. "
            "Install via: .venv-screenshots/bin/uv pip install "
            "--python .venv-screenshots/bin/python time-machine",
            file=sys.stderr,
        )
        return 1

    from homeassistant.__main__ import main as ha_main

    # Remove REPO_ROOT from sys.path so Home Assistant resolves `custom_components`
    # from `config_dir` via the demo symlink.
    repo_str = str(REPO_ROOT)
    sys.path[:] = [p for p in sys.path if p not in ("", repo_str)]

    with time_machine.travel(iso_timestamp, tick=True):
        sys.argv = ["hass", "-c", config_dir]
        return int(ha_main() or 0)


def main() -> int:
    raw_args = sys.argv[1:]
    if len(raw_args) >= 3 and raw_args[0] == "--run-demo-hass":
        return _run_demo_hass(raw_args[1], raw_args[2])

    args = _parse_args(raw_args)
    lossless = not args.quantize
    responsive_dir = (
        args.responsive_dir.expanduser().resolve() if args.responsive_dir is not None else None
    )
    if args.optimize_only:
        t0 = time.perf_counter()
        _optimize_screenshots(OUTPUT_DIR, lossless=lossless)
        if responsive_dir is not None:
            _optimize_screenshots(responsive_dir, lossless=lossless)
        print(f"Optimize-only finished in {time.perf_counter() - t0:.2f}s")
        return 0

    selected = _resolve_selected_shots(args.only)
    themes: tuple[tuple[str, bool], ...] = (
        (("light", False), ("dark", True))
        if args.theme == "both"
        else ((args.theme, args.theme == "dark"),)
    )
    workers_per_theme = max(1, min(6, int(args.workers)))

    hass_bin = Path(sys.executable).parent / "hass"
    if not hass_bin.exists():
        print(f"ERROR: hass binary not found at {hass_bin}", file=sys.stderr)
        return 1

    t_total_start = time.perf_counter()
    _prepare_demo_dir()
    mock_gw = _MockGatewayThread(MOCK_GATEWAY_HOST, MOCK_GATEWAY_PORT)
    print(f"Starting mock Meltem gateway on {MOCK_GATEWAY_HOST}:{MOCK_GATEWAY_PORT}...")
    mock_gw.start()

    env = os.environ.copy()
    env["PYTHONUNBUFFERED"] = "1"
    hass_log_path = DEMO_CONFIG_DIR / "capture-hass.log"
    with hass_log_path.open("w", encoding="utf-8") as hass_log:
        proc = subprocess.Popen(
            [
                sys.executable,
                "-m",
                "tools.capture_screenshots",
                "--run-demo-hass",
                str(DEMO_CONFIG_DIR),
                DEMO_FIXED_NOW.isoformat(),
            ],
            stdout=hass_log,
            stderr=subprocess.STDOUT,
            text=True,
            env=env,
        )
        try:
            asyncio.run(
                _run_demo_session(
                    selected=selected,
                    themes=themes,
                    workers_per_theme=workers_per_theme,
                    lossless=lossless,
                    responsive_dir=responsive_dir,
                    t_total_start=t_total_start,
                )
            )
            return 0
        finally:
            proc.terminate()
            try:
                proc.wait(timeout=15)
            except subprocess.TimeoutExpired:
                proc.kill()
                proc.wait(timeout=5)
            mock_gw.stop()


if __name__ == "__main__":
    raise SystemExit(main())
