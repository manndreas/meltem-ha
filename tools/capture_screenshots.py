"""Generate compact, high-quality README and docs screenshots using local HA + Playwright."""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import fnmatch
import importlib.util
import io
import json
import math
import os
import re
import shutil
import sqlite3
import sys
import tempfile
import time
from collections.abc import AsyncIterator, Awaitable, Callable
from concurrent.futures import Future, ProcessPoolExecutor
from dataclasses import dataclass, field
from datetime import UTC, datetime
from itertools import repeat
from pathlib import Path
from typing import TYPE_CHECKING, Any, Final, Protocol, TypedDict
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
    from playwright.async_api import Browser, BrowserContext, Page

REPO_ROOT: Final = Path(__file__).resolve().parent.parent
OUTPUT_DIR: Final = REPO_ROOT / "docs" / "images" / "screenshots"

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

# Explicit offline components instead of default_config so local LAN discovery
# (zeroconf/ssdp/dhcp/bluetooth) never leaks personal devices into screenshots.
_DEMO_CONFIGURATION_YAML: Final = f"""\
homeassistant:
  name: Meltem Demo
  unit_system: metric
  time_zone: {DEMO_TIMEZONE}

http:
  server_port: {HA_PORT}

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

VIEWPORT_MAIN: Final = {"width": 1320, "height": 1400}
VIEWPORT_ROOM: Final = {"width": 1280, "height": 2000}
VIEWPORT_CROSS_VENT: Final = {"width": 1280, "height": 1200}
VIEWPORT_CLIMATE: Final = {"width": 1320, "height": 1600}
VIEWPORT_MAINTENANCE: Final = {"width": 1280, "height": 1400}
VIEWPORT_DEVICE: Final = {"width": 1200, "height": 2800}
VIEWPORT_INTEGRATION: Final = {"width": 1200, "height": 1800}
VIEWPORT_DIALOG: Final = {"width": 1000, "height": 740}
MEASURE_HEIGHT: Final = 2800
BOTTOM_PADDING_PX: Final = 24
WEBP_LOSSLESS_QUALITY: Final = 90
WEBP_LOSSY_QUALITY: Final = 88
WEBP_LOSSLESS_METHOD: Final = 6

ALL_SHOT_NAMES: Final[tuple[str, ...]] = (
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

# Shared JS helpers for traversing open shadow roots in Home Assistant's UI.
_SHADOW_HELPERS_JS: Final = """
    function findShadowFirst(root, predicate) {
        const queue = [root];
        while (queue.length > 0) {
            const node = queue.shift();
            if (!node) continue;
            if (node.nodeType === 1) {
                if (predicate(node)) return node;
                if (node.shadowRoot) queue.push(node.shadowRoot);
            }
            if (node.children) {
                for (const child of node.children) queue.push(child);
            }
        }
        return null;
    }

    function walkShadow(root, visitor, skipHidden) {
        if (!root) return false;
        if (root.nodeType === 1) {
            if (skipHidden) {
                const style = window.getComputedStyle(root);
                if (style.display === 'none' || style.visibility === 'hidden') return false;
            }
            if (visitor(root) === true) return true;
        }
        if (root.shadowRoot && walkShadow(root.shadowRoot, visitor, skipHidden)) return true;
        if (root.children) {
            for (const child of root.children) {
                if (walkShadow(child, visitor, skipHidden)) return true;
            }
        }
        return false;
    }
"""

_VIEW_READY_JS: Final = (
    """({ scopeTags, requiredTags, requiredText }) => {"""
    + _SHADOW_HELPERS_JS
    + """
    const scope = findShadowFirst(document, (node) => {
        if (!scopeTags.includes(node.tagName.toLowerCase())) return false;
        const r = node.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
    });
    if (!scope) return false;

    const foundRequired = new Set();
    let textMatched = !requiredText;
    let busy = false;
    const busyTags = new Set(['ha-circular-progress', 'ha-spinner', 'mwc-circular-progress']);
    const skelClasses = ['mv-skeleton', 'mc-skel-stage'];

    walkShadow(scope, (node) => {
        const tag = node.tagName.toLowerCase();
        const r = node.getBoundingClientRect();
        const visible = r.width > 0 && r.height > 0;
        if (visible && tag.startsWith('meltem-') && tag.endsWith('-card')) {
            const impl = node.querySelector(`${tag}-impl`);
            if (!node.shadowRoot && !(impl && impl.shadowRoot)) {
                busy = true;
                return true;
            }
        }
        if (visible && requiredTags.includes(tag)) foundRequired.add(tag);
        if (
            visible &&
            (node.getAttribute('aria-busy') === 'true' ||
                busyTags.has(tag) ||
                skelClasses.some((cls) => node.classList.contains(cls)))
        ) {
            busy = true;
            return true;
        }
        if (!textMatched && requiredText && node.textContent && node.textContent.includes(requiredText)) {
            textMatched = true;
        }
        return false;
    }, true);

    if (busy || !textMatched) return false;
    return requiredTags.every((t) => foundRequired.has(t));
}"""
)

_MEASURE_SHADOW_JS: Final = (
    """({ hostTag, itemSelectors }) => {"""
    + _SHADOW_HELPERS_JS
    + """
    const cardHeader = (el) => {
        const attr = el.getAttribute && el.getAttribute('header');
        if (attr && attr.trim()) return attr.trim();
        for (const root of [el, el.shadowRoot]) {
            const heading = root && root.querySelector && root.querySelector('.card-header, h1, h2, h3');
            if (heading && heading.textContent && heading.textContent.trim()) {
                return heading.textContent.trim();
            }
        }
        return ((el.textContent || '').split('\\n').map((s) => s.trim()).find(Boolean)) || '';
    };

    const host = findShadowFirst(document.documentElement, (n) => n.tagName.toLowerCase() === hostTag.toLowerCase());
    if (!host) return { maxBottom: 0, cards: [] };

    const cards = [];
    let maxBottom = 0;
    walkShadow(host, (node) => {
        for (const sel of itemSelectors) {
            if (node.matches && node.matches(sel)) {
                const rect = node.getBoundingClientRect();
                if (rect.width > 0 && rect.height > 0) {
                    maxBottom = Math.max(maxBottom, rect.bottom);
                    cards.push({
                        sel,
                        header: cardHeader(node),
                        top: rect.top,
                        bottom: rect.bottom,
                        height: rect.height,
                    });
                }
                break;
            }
        }
        return false;
    }, false);
    return { maxBottom, cards };
}"""
)

_OVERFLOW_CHECK_JS: Final = (
    """(selectors) => {"""
    + _SHADOW_HELPERS_JS
    + """
    const targetTags = new Set(selectors.map((s) => s.toLowerCase()));
    const bad = [];
    let checkedCards = 0;

    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
        bad.push(`document(${document.documentElement.scrollWidth}>${window.innerWidth})`);
    }

    walkShadow(document, (node) => {
        const tag = node.tagName.toLowerCase();
        const r = node.getBoundingClientRect();
        if (!(r.width > 0 && r.height > 0 && targetTags.has(tag))) return false;
        checkedCards += 1;
        const impl = node.querySelector(`${tag}-impl`);
        const root = (impl && impl.shadowRoot) || node.shadowRoot;
        if (!root) {
            bad.push(`${tag}(no-shadow-root)`);
            return false;
        }
        const card = root.querySelector('ha-card');
        if (!card) {
            bad.push(`${tag}(no-ha-card)`);
            return false;
        }
        if (card.scrollWidth > card.clientWidth + 1) {
            bad.push(`${tag}(${card.scrollWidth}>${card.clientWidth})`);
        }
        for (const table of root.querySelectorAll('.cm-table')) {
            if (table.scrollWidth > table.clientWidth + 1) {
                bad.push(`${tag}.cm-table(${table.scrollWidth}>${table.clientWidth})`);
            }
        }
        return false;
    }, true);

    return { checkedCards, bad };
}"""
)


class _DemoMetadata(TypedDict):
    """Resolved Home Assistant registry identifiers for the demo Meltem devices."""

    gatewayId: str
    unitBySlave: dict[str, str]
    byDevice: dict[str, dict[str, str]]
    livingPath: str


class _RgbImageLike(Protocol):
    """Minimal Pillow RGB image interface needed by the dark-mode framing audit."""

    @property
    def size(self) -> tuple[int, int]: ...

    def tobytes(self) -> bytes: ...


@dataclass(slots=True)
class _DemoClient:
    """Persistent keep-alive HTTP and WebSocket client for the local demo HA instance."""

    session: aiohttp.ClientSession
    token: str | None = None
    _ws: aiohttp.ClientWebSocketResponse | None = None
    _ws_id: int = 0
    _ws_lock: asyncio.Lock = field(default_factory=asyncio.Lock)

    async def close(self) -> None:
        ws = self._ws
        self._ws = None
        if ws is not None and not ws.closed:
            await ws.close()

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

    async def _ensure_ws(self) -> aiohttp.ClientWebSocketResponse:
        if self._ws is not None and not self._ws.closed:
            return self._ws
        if not self.token:
            raise RuntimeError("WS command requires an authenticated access token")
        ws_url = BASE_URL.replace("http://", "ws://", 1) + "/api/websocket"
        ws = await self.session.ws_connect(ws_url)
        try:
            hello = await ws.receive_json(timeout=30.0)
            if hello.get("type") != "auth_required":
                raise RuntimeError(f"Unexpected WS hello: {hello}")
            await ws.send_json({"type": "auth", "access_token": self.token})
            auth_res = await ws.receive_json(timeout=30.0)
            if auth_res.get("type") != "auth_ok":
                raise RuntimeError(f"WS auth failed: {auth_res}")
        except BaseException:
            await ws.close()
            raise
        self._ws = ws
        self._ws_id = 0
        return ws

    async def ws_command(self, payload: dict[str, Any]) -> dict[str, Any]:
        """Send an authenticated WebSocket command over a reused connection."""
        async with self._ws_lock:
            ws = await self._ensure_ws()
            self._ws_id += 1
            msg_id = self._ws_id
            try:
                await ws.send_json({"id": msg_id, **payload})
                while True:
                    msg: dict[str, Any] = await ws.receive_json(timeout=30.0)
                    if msg.get("id") == msg_id:
                        break
            except BaseException:
                await self.close()
                raise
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


def _prepare_demo_dir(demo_dir: Path) -> None:
    """Populate a fresh temporary Home Assistant config directory for the demo run."""
    (demo_dir / "configuration.yaml").write_text(_DEMO_CONFIGURATION_YAML, encoding="utf-8")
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
    with contextlib.suppress(RuntimeError):
        await client.ws_command({"type": "http/config/promote"})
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
    if not isinstance(step2, dict) or step2.get("type") != "form":
        raise RuntimeError(f"Expected Meltem profile form step, got: {step2!r}")
    defaults = {
        str(spec["name"]): spec["default"]
        for spec in (step2.get("data_schema") or [])
        if isinstance(spec, dict) and "name" in spec and "default" in spec
    }
    final = await client.http_json(
        "POST", f"/api/config/config_entries/flow/{flow['flow_id']}", defaults
    )
    if not isinstance(final, dict) or final.get("type") != "create_entry":
        raise RuntimeError(f"Expected Meltem config flow to create entry, got: {final!r}")


async def _wait_for_populated_entities(
    client: _DemoClient,
    required_counts: tuple[tuple[str, int], ...],
    timeout_s: float = 45.0,
) -> list[dict[str, Any]]:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        states: list[dict[str, Any]] = await client.http_json("GET", "/api/states")
        eids = [
            s["entity_id"]
            for s in states
            if s["state"] not in (None, "", "unknown", "unavailable") and "meltem" in s["entity_id"]
        ]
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


@contextlib.asynccontextmanager
async def _open_demo_page(context: BrowserContext) -> AsyncIterator[Page]:
    """Open a Playwright page pinned to ``DEMO_FIXED_NOW`` and always close it on exit."""
    page = await context.new_page()
    try:
        await page.clock.set_fixed_time(DEMO_FIXED_NOW)
        yield page
    finally:
        await page.close()


async def _open_setup_flow_and_capture(
    context: BrowserContext,
    *,
    mode: str,
    selected: set[str],
    submit_final: bool,
    submit_png: Callable[[bytes, Path], None],
) -> None:
    """Open the Meltem Modbus config flow, capture Step 1 & Step 2, and optionally finish setup."""
    async with _open_demo_page(context) as page:
        await page.set_viewport_size(VIEWPORT_DIALOG)
        await page.goto(f"{BASE_URL}/config/integrations/dashboard", wait_until="domcontentloaded")
        await _wait_for_view_ready(page, scope_tags=("ha-config-integrations-dashboard",))
        await _dismiss_http_confirm_if_present(page)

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

        await page.get_by_text("Connection type").first.wait_for(timeout=20000)
        await _wait_for_paint(page)
        await page.wait_for_timeout(120)
        if "setup-connection" in selected:
            submit_png(
                await page.screenshot(animations="disabled"),
                OUTPUT_DIR / f"setup-connection-{mode}.webp",
            )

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

        await page.get_by_role("button", name="Submit").first.click()
        await page.get_by_text("Detected Meltem M-WRG units").first.wait_for(timeout=25000)
        await _wait_for_paint(page)
        await page.wait_for_timeout(120)
        if "setup-profiles" in selected:
            submit_png(
                await page.screenshot(animations="disabled"),
                OUTPUT_DIR / f"setup-profiles-{mode}.webp",
            )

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


async def _configure_demo_devices_and_dashboard(client: _DemoClient) -> _DemoMetadata:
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

    unit_specs: Final[dict[str, tuple[str, str, str]]] = {
        "R00A002": ("2", "Living Room", "living"),
        "R00A003": ("3", "Bedroom", "bedroom"),
        "R00A004": ("4", "Bathroom", "bathroom"),
    }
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
            continue
        for token, (slave, label, area_key) in unit_specs.items():
            if token in name:
                unit_by_slave[slave] = dev_id
                await client.ws_command(
                    {
                        "type": "config/device_registry/update",
                        "device_id": dev_id,
                        "name_by_user": label,
                        "area_id": area_ids[area_key],
                    }
                )
                break

    entities_res = await client.ws_command({"type": "config/entity_registry/list"})
    by_device: dict[str, dict[str, str]] = {}
    for ent in entities_res.get("result") or []:
        ent_dev_id = ent.get("device_id")
        if not ent_dev_id or ent.get("disabled_by"):
            continue
        dev_map = by_device.setdefault(str(ent_dev_id), {})
        dev_map[str(ent.get("translation_key") or ent["entity_id"])] = str(ent["entity_id"])

    missing_slaves = [slave for slave in ("2", "3", "4") if slave not in unit_by_slave]
    if gateway_id is None or missing_slaves:
        raise RuntimeError(
            f"Expected Meltem gateway and units 2/3/4, got gateway={gateway_id!r}, "
            f"units={sorted(unit_by_slave)!r}"
        )

    living_id, bedroom_id, bathroom_id = (
        unit_by_slave["2"],
        unit_by_slave["3"],
        unit_by_slave["4"],
    )
    house_res = await client.ws_command(
        {"type": "meltem_ventilation/house_overview", "language": "en"}
    )
    house_units: list[dict[str, Any]] = (house_res.get("result") or {}).get("units") or []
    living_unit = next(
        (u for u in house_units if u.get("device_id") == living_id or u.get("key") == "slave_2"),
        None,
    )
    living_path = living_unit.get("navigation_path") if living_unit else None
    if not isinstance(living_path, str) or not living_path:
        raise RuntimeError(
            f"Could not resolve livingPath from house_overview units: {house_units!r}"
        )
    metadata: _DemoMetadata = {
        "gatewayId": gateway_id,
        "unitBySlave": unit_by_slave,
        "byDevice": by_device,
        "livingPath": living_path,
    }
    await client.http_json(
        "POST",
        "/api/services/switch/turn_on",
        {"entity_id": by_device[living_id]["link_airflow"]},
    )
    await asyncio.sleep(0.25)
    await client.http_json(
        "POST",
        "/api/services/meltem_ventilation/set_airflow",
        {"device_id": living_id, "supply_airflow": 40, "extract_airflow": 40},
    )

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

    confirm_deadline = time.monotonic() + 20.0
    while time.monotonic() < confirm_deadline:
        res = await client.ws_command(
            {"type": "meltem_ventilation/house_overview", "language": "en"}
        )
        if int((res.get("result") or {}).get("pending_unit_count") or 0) == 0:
            break
        await asyncio.sleep(0.15)

    return metadata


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
    include_balance_zero: bool = False


def _demo_outdoor_temp(i: int, steps: int) -> float:
    if steps <= 1 or i == steps - 1:
        return 7.4
    frac = i / (steps - 1)
    return round(5.4 + 2.0 * math.cos((1.0 - frac) * 2.0 * math.pi), 1)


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
    outdoor = _demo_outdoor_temp(i, steps)
    return round(outdoor + factor * (indoor - outdoor), 1)


def _demo_hrv_efficiency(spec: _RoomCurveSpec, i: int, steps: int) -> float:
    if steps <= 1 or i == steps - 1:
        return spec.hrv_final
    frac = i / (steps - 1)
    return round(
        spec.hrv_base + spec.hrv_amp * math.sin((frac + spec.hrv_phase) * 2.0 * math.pi), 1
    )


def _living_flow(i: int, steps: int) -> int:
    return 40 if steps <= 1 or i == steps - 1 else (25 if i < 16 else (45 if 20 <= i <= 26 else 40))


def _bedroom_flow(i: int, steps: int) -> int:
    return 25 if steps <= 1 or i == steps - 1 else (20 if i < 18 else 25)


def _bathroom_supply_flow(i: int, steps: int) -> int:
    return 30 if steps <= 1 or i == steps - 1 else (25 if i < 38 else 30)


def _bathroom_extract_flow(i: int, steps: int) -> int:
    return 35 if steps <= 1 or i == steps - 1 else (25 if i < 38 else 35)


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


def _add_room_curves(
    curves: dict[str, Callable[[int], float | int]],
    entities: dict[str, str],
    spec: _RoomCurveSpec,
    steps: int,
) -> None:
    entries: list[tuple[str, Callable[[int], float | int]]] = [
        ("extract_air_temperature", lambda i: _demo_indoor_temp(spec, i, steps)),
        (
            "supply_air_temperature",
            lambda i: _demo_derived_temp(spec, spec.supply_eff, spec.supply_final, i, steps),
        ),
        ("outdoor_air_temperature", lambda i: _demo_outdoor_temp(i, steps)),
        (
            "exhaust_temperature",
            lambda i: _demo_derived_temp(spec, spec.exhaust_frac, spec.exhaust_final, i, steps),
        ),
        ("heat_recovery_efficiency", lambda i: _demo_hrv_efficiency(spec, i, steps)),
        ("humidity_extract_air", lambda i: spec.rh_fn(i, steps)),
        ("supply_air_flow", lambda i: spec.supply_flow_fn(i, steps)),
        ("extract_air_flow", lambda i: spec.extract_flow_fn(i, steps)),
    ]
    if spec.co2_fn is not None:
        co2_fn = spec.co2_fn
        entries.append(("co2_extract_air", lambda i: co2_fn(i, steps)))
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

    now_ts = DEMO_FIXED_NOW_UTC.timestamp()
    steps = 49
    step_s = 1800
    curves = _build_demo_history_curves(
        living_entities,
        gateway_entities,
        steps,
        bedroom_entities=bedroom_entities,
        bathroom_entities=bathroom_entities,
    )
    if not curves:
        return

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


async def _wait_for_stable[T](
    page: Page,
    measure: Callable[[], Awaitable[T]],
    metric: Callable[[T], float],
    *,
    interval_ms: int = 80,
    max_checks: int = 8,
) -> T:
    """Poll ``measure`` until two consecutive readings agree within 2 px."""
    prev = await measure()
    for _ in range(max_checks):
        await page.wait_for_timeout(interval_ms)
        cur = await measure()
        if abs(metric(cur) - metric(prev)) <= 2.0 and metric(cur) > 0:
            return cur
        prev = cur
    return prev


async def _measure_selectors_bottom(page: Page, selectors: tuple[str, ...]) -> float:
    max_bottom = 0.0
    for selector in selectors:
        loc = page.locator(selector)
        for idx in range(await loc.count()):
            box = await loc.nth(idx).bounding_box()
            if box is not None and box["width"] > 0 and box["height"] > 0:
                max_bottom = max(max_bottom, float(box["y"] + box["height"]))
    return max_bottom


def _clamp_capture_height(
    max_bottom: float,
    *,
    padding: int = BOTTOM_PADDING_PX,
    min_height: int = 400,
    max_height: int = MEASURE_HEIGHT,
) -> int:
    if max_bottom <= 0:
        return min_height
    return max(min_height, min(max_height, math.ceil(max_bottom) + padding))


async def _blur_and_reset_pointer(page: Page) -> None:
    await page.evaluate("() => document.activeElement?.blur?.()")
    await page.mouse.move(0, 0)
    await _wait_for_paint(page)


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
    result: dict[str, Any] = await page.evaluate(
        _MEASURE_SHADOW_JS,
        {"hostTag": host_tag, "itemSelectors": list(item_selectors)},
    )
    cards: list[dict[str, Any]] = result.get("cards", [])
    stop_prefixes = tuple(h.casefold() for h in stop_before_headers)
    max_bottom = float(result.get("maxBottom", 0))
    effective_pad = padding

    if stop_prefixes and cards:
        cutoff_top = min(
            (
                float(card["top"])
                for card in cards
                if any(str(card.get("header", "")).casefold().startswith(p) for p in stop_prefixes)
            ),
            default=None,
        )
        if cutoff_top is not None:
            kept = [card for card in cards if float(card["bottom"]) <= cutoff_top + 1.0]
            max_bottom = max((float(card["bottom"]) for card in kept), default=0.0)
            gap = cutoff_top - max_bottom
            effective_pad = max(10, min(padding, math.floor(gap) - 2)) if max_bottom > 0 else 0

    target_h = _clamp_capture_height(
        max_bottom,
        padding=effective_pad,
        min_height=min_height,
        max_height=max_height,
    )
    return target_h, max_bottom, effective_pad, len(cards)


async def _prepare_cross_vent_view(page: Page) -> None:
    """Apply the first cross-ventilation suggestion (or fallback role buttons) for capture."""
    suggestion_btn = page.locator("meltem-cross-ventilation-card .mv-cv-suggestion-btn").first
    if await suggestion_btn.count() > 0:
        await suggestion_btn.click()
        await _blur_and_reset_pointer(page)
        return
    rows = page.locator("meltem-cross-ventilation-card .mv-cv-unit-row")
    if await rows.count() >= 3:
        await rows.nth(0).locator(".role-supply").click()
        await rows.nth(1).locator(".role-supply").click()
        await rows.nth(2).locator(".role-extract").click()
        await _blur_and_reset_pointer(page)


async def _prepare_maintenance_view(page: Page, *, logbook_timeout_ms: int = 4000) -> None:
    """Wait optionally for logbook entries and expand the first unit diagnostics row."""
    try:
        await page.locator("hui-logbook-card .entry-container").first.wait_for(
            timeout=logbook_timeout_ms
        )
    except Exception:  # noqa: BLE001 - logbook entries are optional during demo capture
        pass
    unit_toggle = page.locator("meltem-system-health-card .sh-unit-summary").first
    if await unit_toggle.count() > 0:
        await unit_toggle.click()
        await _blur_and_reset_pointer(page)


@dataclass(slots=True)
class _ThemeCapture:
    """Single reusable Playwright page driving all post-setup captures for one theme."""

    page: Page
    mode: str
    selected: set[str]
    submit_png: Callable[[bytes, Path], None]
    viewport_width: int = VIEWPORT_MAIN["width"]
    viewport_height: int = MEASURE_HEIGHT

    def wants(self, shot_name: str) -> bool:
        return shot_name in self.selected

    async def capture_clip(self, width: int, height: int, out_path: Path) -> None:
        png_bytes = await self.page.screenshot(
            clip={"x": 0.0, "y": 0.0, "width": float(width), "height": float(height)},
            animations="disabled",
        )
        self.submit_png(png_bytes, out_path)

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
        if self.viewport_width != width or self.viewport_height != height:
            await self.page.set_viewport_size({"width": width, "height": height})
            self.viewport_width = width
            self.viewport_height = height
        await self.page.goto(f"{BASE_URL}{path}", wait_until="domcontentloaded")
        await _wait_for_view_ready(
            self.page,
            scope_tags=scope_tags,
            required_tags=required_tags,
            required_text=required_text,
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
        max_bottom = await _wait_for_stable(
            self.page,
            lambda: _measure_selectors_bottom(self.page, selectors),
            lambda value: value,
        )
        target_h = _clamp_capture_height(
            max_bottom,
            padding=padding,
            min_height=min_height,
            max_height=max_height,
        )
        print(f"  {shot_name}-{self.mode}: {width}x{target_h} (content bottom={max_bottom:.0f}px)")
        await self.capture_clip(width, target_h, OUTPUT_DIR / f"{shot_name}-{self.mode}.webp")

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
        target_h, max_bottom, eff_pad, item_count = await _wait_for_stable(
            self.page,
            lambda: _measure_shadow_content_height(
                self.page,
                host_tag,
                item_selectors,
                stop_before_headers=stop_before_headers,
                padding=padding,
                min_height=min_height,
                max_height=max_height,
            ),
            lambda result: result[1],
        )
        print(
            f"  {shot_name}-{self.mode}: {width}x{target_h} "
            f"(content bottom={max_bottom:.0f}px, pad={eff_pad}px, items={item_count})"
        )
        await self.capture_clip(width, target_h, OUTPUT_DIR / f"{shot_name}-{self.mode}.webp")


async def _capture_climate_view(cap: _ThemeCapture) -> None:
    await cap.navigate(
        "/meltem-ventilation/climate",
        width=VIEWPORT_CLIMATE["width"],
        required_tags=("meltem-climate-chart-card", "meltem-heat-recovery-card"),
    )
    await _wait_for_stable(
        cap.page,
        lambda: _measure_selectors_bottom(
            cap.page, ("meltem-climate-chart-card", "meltem-heat-recovery-card")
        ),
        lambda value: value,
    )
    hrv_cards = cap.page.locator("meltem-heat-recovery-card")
    hrv_boxes = [
        box
        for idx in range(await hrv_cards.count())
        if (box := await hrv_cards.nth(idx).bounding_box()) is not None
        and box["width"] > 0
        and box["height"] > 0
    ]
    width = VIEWPORT_CLIMATE["width"]
    target_h = VIEWPORT_CLIMATE["height"]
    if hrv_boxes:
        first_row_y = min(box["y"] for box in hrv_boxes)
        first_row_bottom = max(
            box["y"] + box["height"] for box in hrv_boxes if box["y"] <= first_row_y + 12
        )
        next_row_tops = [box["y"] for box in hrv_boxes if box["y"] > first_row_y + 12]
        pad = (
            max(12, min(BOTTOM_PADDING_PX, math.floor(min(next_row_tops) - first_row_bottom) - 2))
            if next_row_tops
            else BOTTOM_PADDING_PX
        )
        target_h = max(760, math.ceil(first_row_bottom) + pad)
        print(
            f"  dashboard-climate-{cap.mode}: {width}x{target_h} "
            f"(row1 bottom={first_row_bottom:.0f}px, pad={pad}px)"
        )
    await cap.capture_clip(width, target_h, OUTPUT_DIR / f"dashboard-climate-{cap.mode}.webp")


async def _capture_desktop_views(cap: _ThemeCapture, metadata: _DemoMetadata) -> None:
    """Capture all selected desktop dashboard, integration, and device views."""
    if cap.wants("dashboard-overview"):
        overview_tags = ("meltem-house-control-card", "meltem-room-card")
        await cap.navigate(
            "/meltem-ventilation/overview",
            width=VIEWPORT_MAIN["width"],
            required_tags=overview_tags,
        )
        await cap.capture_selectors("dashboard-overview", VIEWPORT_MAIN["width"], overview_tags)

    if cap.wants("dashboard-room") and (living_path := metadata.get("livingPath")):
        room_tags = (
            "meltem-room-card",
            "meltem-unit-settings-card",
            "meltem-heat-recovery-card",
            "meltem-climate-chart-card",
        )
        await cap.navigate(
            f"/meltem-ventilation/{living_path}",
            width=VIEWPORT_ROOM["width"],
            required_tags=room_tags,
        )
        await cap.capture_selectors("dashboard-room", VIEWPORT_ROOM["width"], room_tags)

    if cap.wants("dashboard-cross-vent"):
        cv_tags = ("meltem-cross-ventilation-card", "meltem-climate-chart-card")
        await cap.navigate(
            "/meltem-ventilation/cross-ventilation",
            width=VIEWPORT_CROSS_VENT["width"],
            required_tags=cv_tags,
        )
        await _prepare_cross_vent_view(cap.page)
        await cap.capture_selectors("dashboard-cross-vent", VIEWPORT_CROSS_VENT["width"], cv_tags)

    if cap.wants("dashboard-climate"):
        await _capture_climate_view(cap)

    if cap.wants("dashboard-maintenance"):
        await cap.navigate(
            "/meltem-ventilation/maintenance",
            width=VIEWPORT_MAINTENANCE["width"],
            required_tags=("meltem-filter-maintenance-card", "meltem-system-health-card"),
        )
        await _prepare_maintenance_view(cap.page, logbook_timeout_ms=4000)
        await cap.capture_selectors(
            "dashboard-maintenance",
            VIEWPORT_MAINTENANCE["width"],
            ("meltem-filter-maintenance-card", "meltem-system-health-card", "hui-logbook-card"),
        )

    if cap.wants("integration-overview"):
        await cap.navigate(
            "/config/integrations/integration/meltem_ventilation",
            width=VIEWPORT_INTEGRATION["width"],
            scope_tags=("ha-config-integration-page",),
            required_text="Meltem",
        )
        await cap.capture_shadow_page(
            "integration-overview",
            VIEWPORT_INTEGRATION["width"],
            "ha-config-integration-page",
            ("ha-card", "ha-expansion-panel", ".container > *"),
        )

    if cap.wants("device-unit"):
        await cap.navigate(
            f"/config/devices/device/{metadata['unitBySlave']['2']}",
            width=VIEWPORT_DEVICE["width"],
            scope_tags=("ha-config-device-page",),
            required_text="Living Room",
        )
        await cap.capture_shadow_page(
            "device-unit",
            VIEWPORT_DEVICE["width"],
            "ha-config-device-page",
            ("ha-card",),
            stop_before_headers=("Configuration", "Diagnostic"),
        )

    if cap.wants("device-gateway"):
        await cap.navigate(
            f"/config/devices/device/{metadata['gatewayId']}",
            width=VIEWPORT_DEVICE["width"],
            scope_tags=("ha-config-device-page",),
            required_text="Gateway",
        )
        await cap.capture_shadow_page(
            "device-gateway",
            VIEWPORT_DEVICE["width"],
            "ha-config-device-page",
            ("ha-card",),
        )


async def _capture_responsive_views(
    cap: _ThemeCapture,
    *,
    metadata: _DemoMetadata,
    out_dir: Path,
) -> None:
    """Capture mobile (360px, 390px) and tablet (768px) views and verify zero horizontal overflow."""
    await asyncio.to_thread(out_dir.mkdir, parents=True, exist_ok=True)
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
    if living_path := metadata.get("livingPath"):
        views.insert(1, ("room", f"/meltem-ventilation/{living_path}", "meltem-unit-settings-card"))

    total_checked_cards = 0
    total_views = 0
    total_overflows = 0
    for bp_label, width in (("mobile-360", 360), ("mobile-390", 390), ("tablet-768", 768)):
        for view_slug, rel_url, wait_sel in views:
            if bp_label == "mobile-390" and view_slug not in ("overview", "room"):
                continue
            total_views += 1
            await cap.navigate(rel_url, width=width, height=3200, required_tags=(wait_sel,))
            if view_slug == "cross-vent":
                await _prepare_cross_vent_view(cap.page)
            elif view_slug == "maintenance":
                await _prepare_maintenance_view(cap.page, logbook_timeout_ms=3000)

            bottom = await _wait_for_stable(
                cap.page,
                lambda: _measure_selectors_bottom(cap.page, card_selectors),
                lambda value: value,
            )
            target_h = _clamp_capture_height(
                bottom, padding=BOTTOM_PADDING_PX, min_height=720, max_height=3200
            )
            overflow_result: dict[str, Any] = await cap.page.evaluate(
                _OVERFLOW_CHECK_JS, list(card_selectors[:-1])
            )
            checked_cards = int(overflow_result.get("checkedCards", 0))
            overflows: list[str] = list(overflow_result.get("bad") or [])
            total_checked_cards += checked_cards
            total_overflows += len(overflows)
            if checked_cards == 0:
                print(
                    f"WARNING: responsive overflow check found 0 Meltem cards on "
                    f"{bp_label} {view_slug} ({cap.mode})",
                    file=sys.stderr,
                )
            if overflows:
                print(
                    f"WARNING: horizontal overflow on {bp_label} {view_slug} ({cap.mode}): "
                    f"{overflows}",
                    file=sys.stderr,
                )
            await cap.capture_clip(
                width, target_h, out_dir / f"{bp_label}-{view_slug}-{cap.mode}.webp"
            )

    print(
        f"Responsive overflow audit ({cap.mode}): checked {total_checked_cards} Meltem card(s) "
        f"across {total_views} view(s), {total_overflows} overflow(s)"
    )


type _DarkAudit = tuple[str, int, int, int]
type _EncodeResult = tuple[int, int, _DarkAudit | None]


def _audit_dark_rgb(name: str, rgb: _RgbImageLike) -> _DarkAudit | None:
    """Measure trailing uniform-color rows at the bottom of a dark-mode image using row bytes."""
    if not name.endswith("-dark.webp"):
        return None
    w, h = rgb.size
    if w <= 0 or h <= 0:
        return None
    raw = memoryview(rgb.tobytes())
    stride = w * 3
    bg = raw[(h * stride) - 3 : h * stride]
    step = max(1, w // 40)
    sample_offsets = tuple(x * 3 for x in range(0, w, step))
    empty_bottom = 0
    for y in range(h - 1, -1, -1):
        row_start = y * stride
        if all(raw[row_start + off : row_start + off + 3] == bg for off in sample_offsets):
            empty_bottom += 1
        else:
            break
    return (name, w, h, empty_bottom)


def _write_bytes_atomic(path: Path, data: bytes) -> None:
    """Write ``data`` to ``path`` via a sibling temp file so interrupts never leave partial files."""
    tmp_fd, tmp_name = tempfile.mkstemp(prefix=f".{path.name}.", suffix=".tmp", dir=path.parent)
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(tmp_fd, "wb") as handle:
            handle.write(data)
        with contextlib.suppress(OSError):
            os.chmod(tmp_path, 0o644)
        tmp_path.replace(path)
    except BaseException:
        with contextlib.suppress(OSError):
            tmp_path.unlink()
        raise


def _encode_rgb_webp_and_audit(
    img: Any, name: str, *, lossless: bool = True
) -> tuple[bytes, _DarkAudit | None]:
    """Encode an open Pillow image to RGB WebP bytes and run the dark framing audit."""
    with img.convert("RGB") as rgb:
        buf = io.BytesIO()
        rgb.save(
            buf,
            format="WEBP",
            lossless=lossless,
            quality=WEBP_LOSSLESS_QUALITY if lossless else WEBP_LOSSY_QUALITY,
            method=WEBP_LOSSLESS_METHOD,
        )
        return buf.getvalue(), _audit_dark_rgb(name, rgb)


def _encode_webp_and_audit_worker(
    png_bytes: bytes, path_str: str, lossless: bool = True
) -> _EncodeResult:
    """Top-level picklable worker: encode raw PNG bytes to RGB WebP and audit dark framing."""
    from PIL import Image

    path = Path(path_str)
    with Image.open(io.BytesIO(png_bytes)) as img:
        data, audit = _encode_rgb_webp_and_audit(img, path.name, lossless=lossless)
    _write_bytes_atomic(path, data)
    return len(png_bytes), len(data), audit


def _reoptimize_webp_and_audit_worker(path_str: str, lossless: bool = True) -> _EncodeResult:
    """Top-level picklable worker: re-encode an existing WebP in place and audit dark framing."""
    from PIL import Image

    path = Path(path_str)
    before = path.stat().st_size
    with Image.open(path) as img:
        data, audit = _encode_rgb_webp_and_audit(img, path.name, lossless=lossless)
    if len(data) < before:
        _write_bytes_atomic(path, data)
        return before, len(data), audit
    return before, before, audit


def _create_image_executor(max_tasks: int | None = None) -> ProcessPoolExecutor:
    """Use a process pool to encode WebP across CPU cores without GIL contention."""
    max_workers = max(1, min(os.cpu_count() or 4, 8))
    if max_tasks is not None:
        max_workers = max(1, min(max_workers, max_tasks))
    return ProcessPoolExecutor(max_workers=max_workers)


def _report_optimization_and_audit(results: list[_EncodeResult], *, lossless: bool = True) -> None:
    if not results:
        return
    total_before = sum(b for b, _, _ in results)
    total_after = sum(a for _, a, _ in results)
    saved_pct = (100.0 * (total_before - total_after) / total_before) if total_before else 0.0
    mode_label = "lossless RGB" if lossless else f"lossy q={WEBP_LOSSY_QUALITY}"
    print(
        f"Encoded {len(results)} WebPs ({mode_label}): "
        f"{total_before / 1024:.0f} KB -> {total_after / 1024:.0f} KB (-{saved_pct:.0f}%)"
    )
    audits = sorted((a for _, _, a in results if a is not None), key=lambda item: item[0])
    if audits:
        print("Screenshot framing audit (dark mode):")
        for name, w, h, empty_bottom in audits:
            flag = " [WARN: >80px blank bottom]" if empty_bottom > 80 else ""
            print(f"  {name:<39} {w:4d}x{h:<4d} (bottom margin ~{empty_bottom:3d}px){flag}")


def _optimize_screenshots(directory: Path = OUTPUT_DIR, *, lossless: bool = True) -> None:
    """Re-optimize and audit all generated light/dark WebP screenshots in ``directory``."""
    targets = sorted(
        p for p in directory.glob("*.webp") if p.name.endswith(("-light.webp", "-dark.webp"))
    )
    if not targets:
        return
    with _create_image_executor(max_tasks=len(targets)) as executor:
        results = list(
            executor.map(
                _reoptimize_webp_and_audit_worker,
                (str(p) for p in targets),
                repeat(lossless),
            )
        )
    _report_optimization_and_audit(results, lossless=lossless)


def _print_hass_log_tail(log_path: Path, *, lines: int = 50) -> None:
    """Print the last ``lines`` lines of the demo HA log to stderr when non-empty."""
    if lines <= 0 or not log_path.is_file():
        return
    tail = log_path.read_text(encoding="utf-8", errors="replace").splitlines()[-lines:]
    if tail:
        print(f"--- Last {lines} lines of {log_path.name} ---", file=sys.stderr)
        print("\n".join(tail), file=sys.stderr)


def _find_cached_chromium() -> Path | None:
    """Return the newest cached Playwright Chromium binary if the pinned build is absent."""
    roots: list[Path] = []
    if (env_dir := os.environ.get("PLAYWRIGHT_BROWSERS_PATH")) and env_dir != "0":
        roots.append(Path(env_dir))
    if local_app_data := os.environ.get("LOCALAPPDATA"):
        roots.append(Path(local_app_data) / "ms-playwright")
    roots.extend(
        [
            Path.home() / "Library" / "Caches" / "ms-playwright",
            Path.home() / ".cache" / "ms-playwright",
        ]
    )
    patterns = (
        "chromium-*/chrome-mac-*/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing",
        "chromium-*/chrome-linux*/chrome",
        "chromium-*/chrome-win*/chrome.exe",
        "chromium_headless_shell-*/chrome-headless-shell-*/chrome-headless-shell",
        "chromium_headless_shell-*/chrome-headless-shell-win*/chrome-headless-shell.exe",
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
    try:
        await _inject_auth(ctx, tokens, dark=dark)
    except BaseException:
        await ctx.close()
        raise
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


async def _capture_theme(
    context: BrowserContext,
    *,
    mode: str,
    metadata: _DemoMetadata,
    selected: set[str],
    submit_png: Callable[[bytes, Path], None],
    responsive_dir: Path | None,
) -> None:
    """Capture all selected desktop and optional responsive views for one theme on a single page."""
    async with _open_demo_page(context) as page:
        cap = _ThemeCapture(page=page, mode=mode, selected=selected, submit_png=submit_png)
        await _capture_desktop_views(cap, metadata)
        if responsive_dir is not None:
            print(f"Capturing {mode} responsive mobile & tablet screenshots...")
            await _capture_responsive_views(cap, metadata=metadata, out_dir=responsive_dir)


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


async def _stop_subprocess(proc: asyncio.subprocess.Process) -> None:
    """Terminate ``proc`` gracefully, escalating to SIGKILL if it does not exit in time."""
    if proc.returncode is not None:
        return
    with contextlib.suppress(ProcessLookupError):
        proc.terminate()
    try:
        await asyncio.wait_for(proc.wait(), timeout=15)
        return
    except TimeoutError:
        pass
    with contextlib.suppress(ProcessLookupError):
        proc.kill()
    with contextlib.suppress(TimeoutError):
        await asyncio.wait_for(proc.wait(), timeout=5)


async def _run_demo_session(
    *,
    demo_dir: Path,
    selected: set[str],
    themes: tuple[tuple[str, bool], ...],
    lossless: bool,
    responsive_dir: Path | None,
    t_total_start: float,
    async_playwright_fn: Any | None = None,
) -> None:
    if async_playwright_fn is None:
        from playwright.async_api import async_playwright

        async_playwright_fn = async_playwright

    await asyncio.to_thread(OUTPUT_DIR.mkdir, parents=True, exist_ok=True)
    gateway = RtuTcpMockGateway(
        {2: "ii_fc", 3: "ii_f", 4: "s_f"},
        register_maps=[_build_demo_register_map()],
    )
    print(f"Starting mock Meltem gateway on {MOCK_GATEWAY_HOST}:{MOCK_GATEWAY_PORT}...")
    await gateway.start(MOCK_GATEWAY_HOST, MOCK_GATEWAY_PORT)
    try:
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        hass_log_path = demo_dir / "capture-hass.log"
        with hass_log_path.open("w", encoding="utf-8") as hass_log:
            proc = await asyncio.create_subprocess_exec(
                sys.executable,
                "-m",
                "tools.capture_screenshots",
                "--run-demo-hass",
                str(demo_dir),
                DEMO_FIXED_NOW.isoformat(),
                stdout=hass_log,
                stderr=asyncio.subprocess.STDOUT,
                env=env,
            )
            try:
                await _drive_browser_session(
                    demo_dir=demo_dir,
                    selected=selected,
                    themes=themes,
                    lossless=lossless,
                    responsive_dir=responsive_dir,
                    t_total_start=t_total_start,
                    async_playwright_fn=async_playwright_fn,
                    hass_proc=proc,
                )
            except BaseException:
                hass_log.flush()
                _print_hass_log_tail(hass_log_path)
                raise
            finally:
                await _stop_subprocess(proc)
    finally:
        await gateway.close()


async def _drive_browser_session(
    *,
    demo_dir: Path,
    selected: set[str],
    themes: tuple[tuple[str, bool], ...],
    lossless: bool,
    responsive_dir: Path | None,
    t_total_start: float,
    async_playwright_fn: Any,
    hass_proc: asyncio.subprocess.Process | None = None,
) -> None:
    timeout = aiohttp.ClientTimeout(total=30)
    connector = aiohttp.TCPConnector(limit=16)

    async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
        client = _DemoClient(session=session)
        try:
            print("Starting local Home Assistant demo instance...")
            await _wait_for_ha(client, timeout_s=90.0, proc=hass_proc)
            t_ha_ready = time.perf_counter()

            print("Completing onboarding...")
            tokens = await _complete_onboarding(client)
            encode_futures: list[Future[_EncodeResult]] = []

            with _create_image_executor() as image_executor:

                def _submit(png_bytes: bytes, path: Path) -> None:
                    encode_futures.append(
                        image_executor.submit(
                            _encode_webp_and_audit_worker, png_bytes, str(path), lossless
                        )
                    )

                async with (
                    async_playwright_fn() as pw,
                    contextlib.AsyncExitStack() as browser_stack,
                ):
                    browser = await _launch_browser(pw)
                    browser_stack.push_async_callback(browser.close)
                    contexts: dict[str, BrowserContext] = {}
                    for mode, dark in themes:
                        ctx = await _create_theme_context(browser, tokens, dark=dark)
                        browser_stack.push_async_callback(ctx.close)
                        contexts[mode] = ctx

                    t_setup_start = time.perf_counter()
                    if selected & {"setup-connection", "setup-profiles"}:
                        theme_modes = list(contexts.keys())
                        print(f"Capturing {', '.join(theme_modes)} setup wizard screenshots...")
                        for idx, (mode, ctx) in enumerate(contexts.items()):
                            await _open_setup_flow_and_capture(
                                ctx,
                                mode=mode,
                                selected=selected,
                                submit_final=(idx == len(contexts) - 1),
                                submit_png=_submit,
                            )
                    else:
                        print("Creating Meltem Modbus demo entry via REST API...")
                        await _create_meltem_entry_via_rest(client)
                    t_setup_done = time.perf_counter()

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
                    await asyncio.to_thread(
                        _seed_recorder_history,
                        demo_dir / "home-assistant_v2.db",
                        metadata["byDevice"][metadata["unitBySlave"]["2"]],
                        metadata["byDevice"].get(metadata["gatewayId"]),
                        bedroom_entities=metadata["byDevice"].get(metadata["unitBySlave"]["3"]),
                        bathroom_entities=metadata["byDevice"].get(metadata["unitBySlave"]["4"]),
                    )
                    t_seed_done = time.perf_counter()

                    post_setup_shots = selected - {"setup-connection", "setup-profiles"}
                    t_cap_start = time.perf_counter()
                    if post_setup_shots or responsive_dir is not None:
                        print(
                            f"Capturing {len(post_setup_shots)} configured view(s) in "
                            f"{', '.join(contexts.keys())} mode..."
                        )
                        await asyncio.gather(
                            *(
                                _capture_theme(
                                    ctx,
                                    mode=mode,
                                    metadata=metadata,
                                    selected=selected,
                                    submit_png=_submit,
                                    responsive_dir=responsive_dir,
                                )
                                for mode, ctx in contexts.items()
                            )
                        )
                    t_cap_done = time.perf_counter()

                t_opt_start = time.perf_counter()
                results = [await asyncio.to_thread(fut.result) for fut in encode_futures]
                t_opt_done = time.perf_counter()
                _report_optimization_and_audit(results, lossless=lossless)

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

    try:
        from homeassistant.__main__ import main as ha_main
    except ImportError:
        print(
            f"ERROR: homeassistant is not installed in {sys.executable}",
            file=sys.stderr,
        )
        return 1

    repo_str = str(REPO_ROOT)
    sys.path[:] = [p for p in sys.path if p not in ("", repo_str)]

    with time_machine.travel(iso_timestamp, tick=True):
        sys.argv = ["hass", "-c", config_dir]
        return int(ha_main() or 0)


def main(argv: list[str] | None = None) -> int:
    raw_args = list(sys.argv[1:] if argv is None else argv)
    if raw_args and raw_args[0] == "--run-demo-hass":
        if len(raw_args) != 3:
            print(
                "ERROR: --run-demo-hass requires <config_dir> <iso_timestamp>",
                file=sys.stderr,
            )
            return 2
        return _run_demo_hass(raw_args[1], raw_args[2])

    args = _parse_args(raw_args)
    lossless = not args.quantize
    responsive_dir = (
        args.responsive_dir.expanduser().resolve() if args.responsive_dir is not None else None
    )
    if responsive_dir is not None and responsive_dir.exists() and not responsive_dir.is_dir():
        print(
            f"ERROR: --responsive-dir is not a directory: {responsive_dir}",
            file=sys.stderr,
        )
        return 2

    if args.optimize_only:
        t0 = time.perf_counter()
        _optimize_screenshots(OUTPUT_DIR, lossless=lossless)
        if responsive_dir is not None and responsive_dir != OUTPUT_DIR.resolve():
            _optimize_screenshots(responsive_dir, lossless=lossless)
        print(f"Optimize-only finished in {time.perf_counter() - t0:.2f}s")
        return 0

    try:
        selected = _resolve_selected_shots(args.only)
    except ValueError as err:
        print(f"ERROR: {err}", file=sys.stderr)
        return 2

    themes: tuple[tuple[str, bool], ...] = (
        (("light", False), ("dark", True))
        if args.theme == "both"
        else ((args.theme, args.theme == "dark"),)
    )

    if importlib.util.find_spec("homeassistant") is None:
        print(
            f"ERROR: homeassistant is not installed in {sys.executable}",
            file=sys.stderr,
        )
        return 1

    t_total_start = time.perf_counter()
    with tempfile.TemporaryDirectory(prefix="meltem-demo-config-") as demo_dir_str:
        demo_dir = Path(demo_dir_str)
        _prepare_demo_dir(demo_dir)
        asyncio.run(
            _run_demo_session(
                demo_dir=demo_dir,
                selected=selected,
                themes=themes,
                lossless=lossless,
                responsive_dir=responsive_dir,
                t_total_start=t_total_start,
            )
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
