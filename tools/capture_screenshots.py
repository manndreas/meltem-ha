"""Generate compact, high-quality README and docs screenshots using local HA + Playwright."""

from __future__ import annotations

import asyncio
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
import urllib.error
import urllib.parse
import urllib.request
from datetime import UTC, datetime
from pathlib import Path
from typing import TYPE_CHECKING, Any
from zoneinfo import ZoneInfo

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
    from playwright.sync_api import Page  # pyright: ignore[reportMissingImports]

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
VIEWPORT_CLIMATE = {"width": 1280, "height": 1600}
VIEWPORT_MAINTENANCE = {"width": 1280, "height": 1400}
VIEWPORT_DEVICE = {"width": 1200, "height": 2800}
VIEWPORT_INTEGRATION = {"width": 1200, "height": 1800}
VIEWPORT_DIALOG = {"width": 1000, "height": 740}
BOTTOM_PADDING_PX = 24


def _http_json(
    method: str,
    path: str,
    payload: dict[str, Any] | None = None,
    *,
    token: str | None = None,
) -> Any:
    url = f"{BASE_URL}{path}"
    data = json.dumps(payload).encode("utf-8") if payload is not None else None
    headers = {"Content-Type": "application/json"}
    if token:
        headers["Authorization"] = f"Bearer {token}"
    req = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(req, timeout=15) as resp:
            body = resp.read().decode("utf-8")
            return json.loads(body) if body else {}
    except urllib.error.HTTPError as err:
        detail = err.read().decode("utf-8", errors="replace")
        raise RuntimeError(f"HTTP {err.code} on {method} {path}: {detail}") from err


def _post_form(path: str, form: dict[str, str]) -> Any:
    url = f"{BASE_URL}{path}"
    data = urllib.parse.urlencode(form).encode("utf-8")
    req = urllib.request.Request(
        url,
        data=data,
        headers={"Content-Type": "application/x-www-form-urlencoded"},
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=15) as resp:
        return json.loads(resp.read().decode("utf-8"))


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
        str(REGISTER_HUMIDITY_EXTRACT_AIR): 62,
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
        except BaseException as err:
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


def _wait_for_ha(timeout_s: float = 90.0) -> None:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        try:
            _http_json("GET", "/api/onboarding")
            return
        except urllib.error.URLError as err:
            if isinstance(err.reason, PermissionError):
                raise err.reason from err
            time.sleep(0.5)
        except PermissionError:
            raise
        except OSError, json.JSONDecodeError, ValueError:
            time.sleep(0.5)
    raise TimeoutError("Home Assistant did not become ready in time")


def _complete_onboarding() -> dict[str, Any]:
    user_resp = _http_json(
        "POST",
        "/api/onboarding/users",
        {
            "client_id": CLIENT_ID,
            "name": "Meltem Demo",
            "username": "demo",
            "password": "demo-password-123",
            "language": "en",
        },
    )
    tokens = _post_form(
        "/auth/token",
        {
            "grant_type": "authorization_code",
            "code": user_resp["auth_code"],
            "client_id": CLIENT_ID,
        },
    )
    access_token = tokens["access_token"]
    _http_json("POST", "/api/onboarding/core_config", {}, token=access_token)
    _http_json("POST", "/api/onboarding/analytics", {}, token=access_token)
    _http_json(
        "POST",
        "/api/onboarding/integration",
        {"client_id": CLIENT_ID, "redirect_uri": CLIENT_ID},
        token=access_token,
    )
    return dict(tokens)


def _wait_for_populated_entities(
    token: str, required_suffixes: tuple[str, ...], timeout_s: float = 45.0
) -> list[dict[str, Any]]:
    deadline = time.monotonic() + timeout_s
    while time.monotonic() < deadline:
        states = _http_json("GET", "/api/states", token=token)
        populated = [
            s
            for s in states
            if s["state"] not in (None, "", "unknown", "unavailable") and "meltem" in s["entity_id"]
        ]
        eids = [s["entity_id"] for s in populated]
        if all(any(eid.endswith(suffix) for eid in eids) for suffix in required_suffixes):
            return states
        time.sleep(0.5)
    raise TimeoutError(f"Timed out waiting for populated Meltem entities: {required_suffixes}")


def _inject_auth(page: Page, tokens: dict[str, Any], *, dark: bool = False) -> None:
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
    page.add_init_script(
        f"""
        localStorage.setItem('hassTokens', {json.dumps(hass_tokens)});
        localStorage.setItem('selectedTheme', {json.dumps(selected_theme)});
        localStorage.setItem('dockedSidebar', '"always_hidden"');
        """
    )


def _dismiss_http_confirm_if_present(page: Page) -> None:
    confirm_btn = page.get_by_role("button", name="Confirm", exact=True)
    try:
        confirm_btn.wait_for(timeout=3000)
        confirm_btn.click()
        page.wait_for_timeout(500)
    except Exception:
        pass


def _settle_ui(page: Page, extra_ms: int = 1200) -> None:
    page.wait_for_load_state("networkidle")
    page.wait_for_timeout(extra_ms)


def _open_setup_flow_and_capture(page: Page, *, mode: str, submit_final: bool) -> None:
    """Open the Meltem Modbus config flow, capture Step 1 & Step 2, and optionally finish setup."""
    page.set_viewport_size(VIEWPORT_DIALOG)
    page.goto(f"{BASE_URL}/config/integrations/dashboard")
    page.locator("ha-config-integrations-dashboard").first.wait_for(timeout=20000)
    _dismiss_http_confirm_if_present(page)
    _settle_ui(page, 1200)

    # Open Add Integration dialog and select Meltem Modbus
    page.get_by_role("button", name="Add integration").first.click()
    page.wait_for_timeout(600)
    search_input = page.locator("input[placeholder*='Search'], ha-textfield input").first
    search_input.wait_for(timeout=15000)
    search_input.fill("Meltem Modbus")
    page.wait_for_timeout(600)
    page.get_by_text("Meltem Modbus").first.click()

    # Wait for Step 1 (connection form)
    page.get_by_text("Connection type").first.wait_for(timeout=20000)
    _settle_ui(page, 900)
    page.screenshot(path=str(OUTPUT_DIR / f"setup-connection-{mode}.png"))

    # Switch Connection type to RTU over TCP and enter mock gateway endpoint
    page.locator("ha-select").first.click()
    page.wait_for_timeout(400)
    rtu_option = page.locator(
        "ha-dropdown-item, ha-list-item, mwc-list-item, md-select-option, "
        "[role='menuitem'], [role='option']"
    ).filter(has_text="RTU over TCP")
    rtu_option.first.click()
    page.wait_for_timeout(500)

    host_field = page.locator("input[name='host']").or_(
        page.get_by_label("TCP endpoint hostname or IP address")
    )
    host_field.first.wait_for(timeout=15000)
    host_field.first.fill(MOCK_GATEWAY_HOST)

    port_field = page.locator("input[type='number']")
    port_field.first.wait_for(timeout=15000)
    port_field.first.fill(str(MOCK_GATEWAY_PORT))
    page.wait_for_timeout(200)

    page.get_by_role("button", name="Submit").first.click()

    # Wait for Step 2 (Detected Meltem M-WRG units & profile assignment)
    page.get_by_text("Detected Meltem M-WRG units").first.wait_for(timeout=25000)
    _settle_ui(page, 1000)
    page.screenshot(path=str(OUTPUT_DIR / f"setup-profiles-{mode}.png"))

    if submit_final:
        page.get_by_role("button", name="Submit").first.click()
        page.get_by_role("button", name="Finish").first.wait_for(timeout=25000)
        page.get_by_role("button", name="Finish").first.click()
        _settle_ui(page, 1200)
    else:
        close_btn = page.get_by_role("button", name="Close").or_(
            page.locator("ha-dialog-header ha-icon-button").first
        )
        close_btn.first.click()
        page.wait_for_timeout(500)


def _configure_demo_devices_and_dashboard(page: Page, token: str) -> dict[str, Any]:
    """Rename units, assign areas, create demo automation, and save the Lovelace dashboard."""
    page.goto(f"{BASE_URL}/config/integrations/integration/meltem_ventilation")
    page.locator("ha-config-integration-page").first.wait_for(timeout=20000)
    _settle_ui(page, 1000)

    metadata: dict[str, Any] = page.evaluate(
        """async () => {
            const ha = document.querySelector('home-assistant');
            const areas = await ha.hass.callWS({ type: 'config/area_registry/list' });
            const ensureArea = async (name, icon) => {
                let area = areas.find(a => a.name === name);
                if (!area) {
                    area = await ha.hass.callWS({
                        type: 'config/area_registry/create',
                        name,
                        icon,
                    });
                }
                return area.area_id;
            };

            const areaIds = {
                living: await ensureArea('Living Room', 'mdi:sofa'),
                bedroom: await ensureArea('Bedroom', 'mdi:bed-king'),
                bathroom: await ensureArea('Bathroom', 'mdi:shower'),
                utility: await ensureArea('Utility Room', 'mdi:home-automation'),
            };

            const devices = await ha.hass.callWS({ type: 'config/device_registry/list' });
            const meltemDevices = devices.filter(d => d.manufacturer === 'Meltem');

            let gatewayId = null;
            const unitBySlave = {};
            for (const d of meltemDevices) {
                const name = d.name || '';
                if (name.includes('Gateway')) {
                    gatewayId = d.id;
                    await ha.hass.callWS({
                        type: 'config/device_registry/update',
                        device_id: d.id,
                        area_id: areaIds.utility,
                    });
                } else if (name.includes('R00A002')) {
                    unitBySlave['2'] = d.id;
                    await ha.hass.callWS({
                        type: 'config/device_registry/update',
                        device_id: d.id,
                        name_by_user: 'Living Room',
                        area_id: areaIds.living,
                    });
                } else if (name.includes('R00A003')) {
                    unitBySlave['3'] = d.id;
                    await ha.hass.callWS({
                        type: 'config/device_registry/update',
                        device_id: d.id,
                        name_by_user: 'Bedroom',
                        area_id: areaIds.bedroom,
                    });
                } else if (name.includes('R00A004')) {
                    unitBySlave['4'] = d.id;
                    await ha.hass.callWS({
                        type: 'config/device_registry/update',
                        device_id: d.id,
                        name_by_user: 'Bathroom',
                        area_id: areaIds.bathroom,
                    });
                }
            }

            const entities = await ha.hass.callWS({ type: 'config/entity_registry/list' });
            const byDevice = {};
            for (const e of entities) {
                if (!e.device_id || e.disabled_by) continue;
                if (!byDevice[e.device_id]) byDevice[e.device_id] = {};
                const tk = e.translation_key || e.entity_id;
                byDevice[e.device_id][tk] = e.entity_id;
            }

            const house = await ha.hass.callWS({
                type: 'meltem_ventilation/house_overview',
                language: 'en',
            });
            const livingUnit = (house.units || []).find(u => u.slave === 2) || null;
            return {
                gatewayId,
                unitBySlave,
                byDevice,
                livingPath: livingUnit ? livingUnit.navigation_path : null,
            };
        }"""
    )

    living_id = metadata["unitBySlave"]["2"]
    bedroom_id = metadata["unitBySlave"]["3"]
    bathroom_id = metadata["unitBySlave"]["4"]
    gateway_id = metadata["gatewayId"]

    living_entities = metadata["byDevice"][living_id]

    # Enable "Link supply and extract air" on Living Room & apply a balanced command
    # so the device Activity card and Maintenance recent-writes section show crisp events.
    link_switch = living_entities["link_airflow"]
    _http_json("POST", "/api/services/switch/turn_on", {"entity_id": link_switch}, token=token)
    time.sleep(0.6)
    _http_json(
        "POST",
        "/api/services/meltem_ventilation/set_airflow",
        {
            "device_id": living_id,
            "supply_airflow": 40,
            "extract_airflow": 40,
        },
        token=token,
    )
    # Wait for Modbus readback confirmation so overview-light captures the settled steady state.
    confirm_deadline = time.monotonic() + 20.0
    while time.monotonic() < confirm_deadline:
        pending = page.evaluate(
            """async () => {
                const ha = document.querySelector('home-assistant');
                if (!ha || !ha.hass) return 1;
                const house = await ha.hass.callWS({
                    type: 'meltem_ventilation/house_overview',
                    language: 'en',
                });
                return Number(house.pending_unit_count || 0);
            }"""
        )
        if pending == 0:
            break
        time.sleep(0.5)

    # Create a demo Filter change reminder automation linked to the units
    _http_json(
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
        token=token,
    )

    # Create a demo whole-house night setback automation linked to the gateway device
    _http_json(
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
        token=token,
    )

    return metadata


def _seed_recorder_history(
    living_entities: dict[str, str],
    gateway_entities: dict[str, str] | None = None,
) -> None:
    """Insert 24h of realistic temperature, airflow, and CO2 telemetry into Recorder SQLite."""
    db_path = DEMO_CONFIG_DIR / "home-assistant_v2.db"
    if not db_path.exists():
        return

    now_ts = DEMO_FIXED_NOW_UTC.timestamp()
    steps = 49
    step_s = 1800  # 30 minutes across 48 intervals -> full 24h window

    def _indoor_temp(i: int) -> float:
        frac = i / (steps - 1)
        val = 21.3 + 0.5 * math.cos((1.0 - frac) * 2.0 * math.pi)
        return round(21.8 if i == steps - 1 else val, 1)

    def _outdoor_temp(i: int) -> float:
        frac = i / (steps - 1)
        val = 5.4 + 2.0 * math.cos((1.0 - frac) * 2.0 * math.pi)
        return round(7.4 if i == steps - 1 else val, 1)

    def _supply_temp(i: int) -> float:
        indoor = _indoor_temp(i)
        outdoor = _outdoor_temp(i)
        # Realistic ~84.7% sensible heat recovery efficiency
        val = outdoor + 0.847 * (indoor - outdoor)
        return round(19.6 if i == steps - 1 else val, 1)

    def _exhaust_temp(i: int) -> float:
        indoor = _indoor_temp(i)
        outdoor = _outdoor_temp(i)
        val = outdoor + 0.17 * (indoor - outdoor)
        return round(9.8 if i == steps - 1 else val, 1)

    def _hrv_efficiency(i: int) -> float:
        if i == steps - 1:
            return 84.7
        frac = i / (steps - 1)
        return round(84.2 + 1.1 * math.sin(frac * 2.0 * math.pi), 1)

    def _living_flow(i: int) -> int:
        if i == steps - 1:
            return 40
        return 25 if i < 16 else (45 if 20 <= i <= 26 else 40)

    def _house_supply(i: int) -> int:
        return _living_flow(i) + 55

    def _house_extract(i: int) -> int:
        return _living_flow(i) + 60

    def _house_delta(i: int) -> int:
        return _house_supply(i) - _house_extract(i)

    def _living_co2(i: int) -> int:
        if i == steps - 1:
            return 685
        frac = i / (steps - 1)
        return round(640 + 210 * max(0.0, math.sin(frac * 2.0 * math.pi)))

    def _living_rh(i: int) -> int:
        if i == steps - 1:
            return 48
        frac = i / (steps - 1)
        return round(47 + 6 * math.sin(frac * math.pi))

    def _living_balance(_i: int) -> int:
        return 0

    curves: dict[str, Any] = {
        living_entities["extract_air_temperature"]: _indoor_temp,
        living_entities["supply_air_temperature"]: _supply_temp,
        living_entities["outdoor_air_temperature"]: _outdoor_temp,
    }
    for key, fn in (
        ("exhaust_temperature", _exhaust_temp),
        ("heat_recovery_efficiency", _hrv_efficiency),
        ("supply_air_flow", _living_flow),
        ("extract_air_flow", _living_flow),
        ("airflow_balance", _living_balance),
        ("co2_extract_air", _living_co2),
        ("humidity_extract_air", _living_rh),
    ):
        if entity_id := living_entities.get(key):
            curves[entity_id] = fn
    if gateway_entities:
        if entity_id := gateway_entities.get("gateway_supply_air_flow"):
            curves[entity_id] = _house_supply
        if entity_id := gateway_entities.get("gateway_extract_air_flow"):
            curves[entity_id] = _house_extract
        if entity_id := gateway_entities.get("gateway_airflow_delta"):
            curves[entity_id] = _house_delta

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
        time.sleep(0.5)
    print(f"Seeded 24h Recorder history for {seeded}/{len(curves)} entities.")


def _fit_viewport_to_selectors(
    page: Page,
    width: int,
    selectors: tuple[str, ...],
    *,
    padding: int = BOTTOM_PADDING_PX,
    min_height: int = 400,
    max_height: int = 3600,
    label: str = "",
) -> int:
    """Resize viewport height tightly to the lowest visible card matching ``selectors``."""
    max_bottom = 0.0
    for selector in selectors:
        loc = page.locator(selector)
        for idx in range(loc.count()):
            box = loc.nth(idx).bounding_box()
            if box is not None and box["width"] > 0 and box["height"] > 0:
                max_bottom = max(max_bottom, box["y"] + box["height"])
    target_h = (
        max(min_height, min(max_height, math.ceil(max_bottom) + padding))
        if max_bottom > 0
        else min_height
    )
    page.set_viewport_size({"width": width, "height": target_h})
    page.wait_for_timeout(200)
    if label:
        print(f"  {label}: {width}x{target_h} (content bottom={max_bottom:.0f}px)")
    return target_h


def _fit_viewport_to_shadow_content(
    page: Page,
    width: int,
    host_tag: str,
    item_selectors: tuple[str, ...],
    *,
    stop_before_headers: tuple[str, ...] = (),
    padding: int = BOTTOM_PADDING_PX,
    min_height: int = 400,
    max_height: int = 3600,
    label: str = "",
) -> int:
    """Resize viewport height tightly to cards inside a Home Assistant shadow-DOM page.

    When ``stop_before_headers`` is given, cards whose header starts with any of those
    titles are excluded and the viewport stops cleanly in the vertical gap above them so
    every shown card keeps its complete bottom border without peeking into the next card.
    """
    result: dict[str, Any] = page.evaluate(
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
    page.set_viewport_size({"width": width, "height": target_h})
    page.wait_for_timeout(200)
    if label:
        print(
            f"  {label}: {width}x{target_h} "
            f"(content bottom={max_bottom:.0f}px, pad={effective_pad}px, items={len(cards)})"
        )
    return target_h


def _capture_configured_theme(page: Page, *, mode: str, metadata: dict[str, Any]) -> None:
    """Capture built-in Meltem dashboard views, integration overview, and device pages."""
    # 1) Built-in Meltem Sidebar Dashboard — Overview (hero screenshot)
    page.set_viewport_size(VIEWPORT_MAIN)
    page.goto(f"{BASE_URL}/meltem-ventilation/overview")
    _dismiss_http_confirm_if_present(page)
    page.locator("meltem-house-control-card").first.wait_for(timeout=25000)
    page.locator("meltem-room-card").first.wait_for(timeout=25000)
    _settle_ui(page, 2200)
    _fit_viewport_to_selectors(
        page,
        VIEWPORT_MAIN["width"],
        ("meltem-house-control-card", "meltem-room-card"),
        label=f"dashboard-overview-{mode}",
    )
    page.screenshot(path=str(OUTPUT_DIR / f"dashboard-overview-{mode}.png"))

    # 2) Built-in Room Detail Subview (full room card, settings curves, HRV schematic & chart)
    if living_path := metadata.get("livingPath"):
        page.set_viewport_size(VIEWPORT_ROOM)
        page.goto(f"{BASE_URL}/meltem-ventilation/{living_path}")
        page.locator("meltem-room-card").first.wait_for(timeout=25000)
        page.locator("meltem-unit-settings-card").first.wait_for(timeout=25000)
        page.locator("meltem-heat-recovery-card").first.wait_for(timeout=25000)
        page.locator("meltem-climate-chart-card").first.wait_for(timeout=25000)
        _settle_ui(page, 2400)
        _fit_viewport_to_selectors(
            page,
            VIEWPORT_ROOM["width"],
            (
                "meltem-room-card",
                "meltem-unit-settings-card",
                "meltem-heat-recovery-card",
                "meltem-climate-chart-card",
                "hui-logbook-card",
            ),
            label=f"dashboard-room-{mode}",
        )
        page.screenshot(path=str(OUTPUT_DIR / f"dashboard-room-{mode}.png"))

    # 3) Built-in Cross-Ventilation Studio tab (stage an active Supply/Extract preview)
    page.set_viewport_size(VIEWPORT_CROSS_VENT)
    page.goto(f"{BASE_URL}/meltem-ventilation/cross-ventilation")
    page.locator("meltem-cross-ventilation-card").first.wait_for(timeout=25000)
    page.locator("meltem-climate-chart-card").first.wait_for(timeout=25000)
    _settle_ui(page, 1800)
    rows = page.locator("meltem-cross-ventilation-card .mv-cv-unit-row")
    if rows.count() >= 3:
        rows.nth(0).locator(".role-supply").click()
        rows.nth(1).locator(".role-supply").click()
        rows.nth(2).locator(".role-extract").click()
        page.wait_for_timeout(450)
    _fit_viewport_to_selectors(
        page,
        VIEWPORT_CROSS_VENT["width"],
        ("meltem-cross-ventilation-card", "meltem-climate-chart-card"),
        label=f"dashboard-cross-vent-{mode}",
    )
    page.screenshot(path=str(OUTPUT_DIR / f"dashboard-cross-vent-{mode}.png"))

    # 4) Built-in Climate & HRV tab (wide 24h HRV temperature chart + top two unit HRV schematics)
    page.set_viewport_size(VIEWPORT_CLIMATE)
    page.goto(f"{BASE_URL}/meltem-ventilation/climate")
    page.locator("meltem-climate-chart-card").first.wait_for(timeout=25000)
    page.locator("meltem-heat-recovery-card").first.wait_for(timeout=25000)
    _settle_ui(page, 2200)
    hrv_cards = page.locator("meltem-heat-recovery-card")
    hrv_boxes = [
        box
        for idx in range(hrv_cards.count())
        if (box := hrv_cards.nth(idx).bounding_box()) is not None
        and box["width"] > 0
        and box["height"] > 0
    ]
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
        clip_h = math.ceil(first_row_bottom) + pad
        page.set_viewport_size({"width": VIEWPORT_CLIMATE["width"], "height": max(760, clip_h)})
        page.wait_for_timeout(200)
        print(
            f"  dashboard-climate-{mode}: {VIEWPORT_CLIMATE['width']}x{max(760, clip_h)} "
            f"(row1 bottom={first_row_bottom:.0f}px, pad={pad}px)"
        )
    page.screenshot(path=str(OUTPUT_DIR / f"dashboard-climate-{mode}.png"))

    # 5) Built-in Maintenance & System tab (expand Living Room unit health matrix)
    page.set_viewport_size(VIEWPORT_MAINTENANCE)
    page.goto(f"{BASE_URL}/meltem-ventilation/maintenance")
    page.locator("meltem-health-maintenance-card").first.wait_for(timeout=25000)
    _settle_ui(page, 1800)
    unit_toggle = page.locator("meltem-health-maintenance-card .hm-unit-summary").first
    if unit_toggle.count() > 0:
        unit_toggle.click()
        page.mouse.move(0, 0)
        page.wait_for_timeout(450)
    _fit_viewport_to_selectors(
        page,
        VIEWPORT_MAINTENANCE["width"],
        ("meltem-health-maintenance-card", "hui-logbook-card"),
        label=f"dashboard-maintenance-{mode}",
    )
    page.screenshot(path=str(OUTPUT_DIR / f"dashboard-maintenance-{mode}.png"))

    # 6) Integration overview page (hub + unit subentries)
    page.set_viewport_size(VIEWPORT_INTEGRATION)
    page.goto(f"{BASE_URL}/config/integrations/integration/meltem_ventilation")
    page.locator("ha-config-integration-page").first.wait_for(timeout=20000)
    _settle_ui(page, 1400)
    _fit_viewport_to_shadow_content(
        page,
        VIEWPORT_INTEGRATION["width"],
        "ha-config-integration-page",
        ("ha-card", "ha-expansion-panel", ".container > *"),
        label=f"integration-overview-{mode}",
    )
    page.screenshot(path=str(OUTPUT_DIR / f"integration-overview-{mode}.png"))

    # 7) Living Room unit device page (Controls, Sensors, Related Automations, Activity;
    # stop cleanly above Configuration/Diagnostic so the screenshot stays compact without
    # clipping any visible card or hiding default entities)
    living_id = metadata["unitBySlave"]["2"]
    page.set_viewport_size(VIEWPORT_DEVICE)
    page.goto(f"{BASE_URL}/config/devices/device/{living_id}")
    page.locator("ha-config-device-page").first.wait_for(timeout=20000)
    _settle_ui(page, 1400)
    _fit_viewport_to_shadow_content(
        page,
        VIEWPORT_DEVICE["width"],
        "ha-config-device-page",
        ("ha-card",),
        stop_before_headers=("Configuration", "Diagnostic"),
        label=f"device-unit-{mode}",
    )
    page.screenshot(path=str(OUTPUT_DIR / f"device-unit-{mode}.png"))

    # 8) Gateway device page (whole-house totals, connection health, diagnostics)
    gateway_id = metadata["gatewayId"]
    page.set_viewport_size(VIEWPORT_DEVICE)
    page.goto(f"{BASE_URL}/config/devices/device/{gateway_id}")
    page.locator("ha-config-device-page").first.wait_for(timeout=20000)
    _settle_ui(page, 1400)
    _fit_viewport_to_shadow_content(
        page,
        VIEWPORT_DEVICE["width"],
        "ha-config-device-page",
        ("ha-card",),
        label=f"device-gateway-{mode}",
    )
    page.screenshot(path=str(OUTPUT_DIR / f"device-gateway-{mode}.png"))


def _optimize_png(path: Path, *, lossless: bool = True) -> tuple[int, int]:
    """Optimize a PNG offline while preserving Truecolor RGB/RGBA by default."""
    before = path.stat().st_size

    if not lossless:
        pngquant = shutil.which("pngquant")
        if pngquant:
            tmp_path = path.with_suffix(".quant.tmp.png")
            try:
                res = subprocess.run(
                    [
                        pngquant,
                        "--quality=75-92",
                        "--speed",
                        "1",
                        "--strip",
                        "--force",
                        "--output",
                        str(tmp_path),
                        "--",
                        str(path),
                    ],
                    check=False,
                    capture_output=True,
                )
                if res.returncode == 0 and tmp_path.exists() and tmp_path.stat().st_size < before:
                    tmp_path.replace(path)
            finally:
                tmp_path.unlink(missing_ok=True)
        else:
            from PIL import Image  # pyright: ignore[reportMissingImports]

            with Image.open(path) as img:
                rgba = img.convert("RGBA") if img.mode not in ("RGB", "RGBA") else img
                quantized = rgba.quantize(
                    colors=256,
                    method=Image.Quantize.FASTOCTREE,
                    dither=Image.Dither.FLOYDSTEINBERG,
                )
                buf = io.BytesIO()
                quantized.save(buf, format="PNG", optimize=True, compress_level=9)
                q_data = buf.getvalue()
            if len(q_data) < path.stat().st_size:
                path.write_bytes(q_data)

    oxipng = shutil.which("oxipng")
    if oxipng:
        cmd = [oxipng, "-o", "4", "--strip", "safe", "--quiet"]
        if lossless:
            cmd.append("--nc")
        cmd.append(str(path))
        subprocess.run(cmd, check=False, capture_output=True)
        return before, path.stat().st_size

    optipng = shutil.which("optipng")
    if optipng:
        cmd = [optipng, "-o2", "-quiet"]
        if lossless:
            cmd.append("-nc")
        cmd.append(str(path))
        subprocess.run(cmd, check=False, capture_output=True)
        return before, path.stat().st_size

    from PIL import Image  # pyright: ignore[reportMissingImports]

    current_size = path.stat().st_size
    with Image.open(path) as img:
        out_img = img.convert("RGBA") if lossless and img.mode == "P" else img
        buf = io.BytesIO()
        out_img.save(buf, format="PNG", optimize=True, compress_level=9)
        data = buf.getvalue()
    if len(data) < current_size:
        path.write_bytes(data)

    return before, path.stat().st_size


def _optimize_screenshots(directory: Path = OUTPUT_DIR, *, lossless: bool = True) -> None:
    """Optimize all generated light/dark PNG screenshots in ``directory``."""
    targets = sorted(
        p for p in directory.glob("*.png") if p.name.endswith(("-light.png", "-dark.png"))
    )
    if not targets:
        return
    total_before = 0
    total_after = 0
    for png in targets:
        b, a = _optimize_png(png, lossless=lossless)
        total_before += b
        total_after += a
    saved_pct = (100.0 * (total_before - total_after) / total_before) if total_before else 0.0
    print(
        f"Optimized {len(targets)} PNGs: "
        f"{total_before / 1024:.0f} KB -> {total_after / 1024:.0f} KB (-{saved_pct:.0f}%)"
    )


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


def _capture_responsive_views(
    page: Page, *, mode: str, metadata: dict[str, Any], out_dir: Path
) -> None:
    """Capture mobile (360px, 390px) and tablet (768px) views and verify zero horizontal overflow."""
    out_dir.mkdir(parents=True, exist_ok=True)
    living_path = metadata.get("livingPath")
    card_selectors = (
        "meltem-house-control-card",
        "meltem-room-card",
        "meltem-cross-ventilation-card",
        "meltem-heat-recovery-card",
        "meltem-climate-chart-card",
        "meltem-unit-settings-card",
        "meltem-health-maintenance-card",
        "hui-logbook-card",
    )

    views: list[tuple[str, str, str]] = [
        ("overview", "/meltem-ventilation/overview", "meltem-room-card"),
        ("cross-vent", "/meltem-ventilation/cross-ventilation", "meltem-cross-ventilation-card"),
        ("climate", "/meltem-ventilation/climate", "meltem-heat-recovery-card"),
        ("maintenance", "/meltem-ventilation/maintenance", "meltem-health-maintenance-card"),
    ]
    if living_path:
        views.insert(1, ("room", f"/meltem-ventilation/{living_path}", "meltem-unit-settings-card"))

    for bp_label, width in (("mobile-360", 360), ("mobile-390", 390), ("tablet-768", 768)):
        for view_slug, rel_url, wait_sel in views:
            if bp_label == "mobile-390" and view_slug not in ("overview", "room"):
                continue
            page.set_viewport_size({"width": width, "height": 2400})
            page.goto(f"{BASE_URL}{rel_url}")
            _dismiss_http_confirm_if_present(page)
            page.locator(wait_sel).first.wait_for(timeout=25000)
            _settle_ui(page, 1600)

            if view_slug == "cross-vent":
                rows = page.locator("meltem-cross-ventilation-card .mv-cv-unit-row")
                if rows.count() >= 3:
                    rows.nth(0).locator(".role-supply").click()
                    rows.nth(1).locator(".role-supply").click()
                    rows.nth(2).locator(".role-extract").click()
                    page.wait_for_timeout(350)
            elif view_slug == "room":
                try:
                    page.locator("hui-logbook-card .entry-container").first.wait_for(timeout=6000)
                except Exception:
                    page.wait_for_timeout(800)
            elif view_slug == "maintenance":
                toggle = page.locator("meltem-health-maintenance-card .hm-unit-summary").first
                if toggle.count() > 0:
                    toggle.click()
                    page.mouse.move(0, 0)
                    page.wait_for_timeout(350)

            max_bottom = 720
            for sel in card_selectors:
                loc = page.locator(sel)
                for idx in range(loc.count()):
                    box = loc.nth(idx).bounding_box()
                    if box is not None:
                        max_bottom = max(max_bottom, int(box["y"] + box["height"] + 24))

            page.set_viewport_size({"width": width, "height": min(3200, max_bottom)})
            page.wait_for_timeout(200)

            overflows: list[str] = page.evaluate(
                """(selectors) => {
                    const bad = [];
                    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
                        bad.push(`document(${document.documentElement.scrollWidth}>${window.innerWidth})`);
                    }
                    for (const sel of selectors) {
                        for (const host of document.querySelectorAll(sel)) {
                            const card = host.shadowRoot && host.shadowRoot.querySelector('ha-card');
                            if (card && card.scrollWidth > card.clientWidth + 1) {
                                bad.push(`${sel}(${card.scrollWidth}>${card.clientWidth})`);
                            }
                        }
                    }
                    return bad;
                }""",
                list(card_selectors[:-1]),
            )
            if overflows:
                print(
                    f"WARNING: horizontal overflow on {bp_label} {view_slug} ({mode}): {overflows}",
                    file=sys.stderr,
                )

            out_path = out_dir / f"{bp_label}-{view_slug}-{mode}.png"
            page.screenshot(path=str(out_path))


def _capture_all(
    tokens: dict[str, Any],
    *,
    lossless: bool = True,
    responsive_dir: Path | None = None,
) -> None:
    from playwright.sync_api import sync_playwright  # pyright: ignore[reportMissingImports]

    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)
    token = tokens["access_token"]

    with sync_playwright() as p:
        try:
            browser = p.chromium.launch(headless=True)
        except Exception as err:
            if "Executable doesn't exist" not in str(err):
                raise
            fallback = _find_cached_chromium()
            if fallback is None:
                raise
            print(f"Using cached Playwright Chromium binary: {fallback}")
            browser = p.chromium.launch(headless=True, executable_path=str(fallback))

        # Phase 1: Setup wizard screenshots in light (cancel) then dark (submit to create entry)
        for mode, dark, submit_final in (("light", False, False), ("dark", True, True)):
            print(f"Capturing {mode} setup wizard screenshots...")
            ctx = browser.new_context(
                viewport=VIEWPORT_DIALOG,
                device_scale_factor=1,
                color_scheme="dark" if dark else "light",
                timezone_id=DEMO_TIMEZONE,
                locale="en-US",
            )
            page = ctx.new_page()
            page.clock.set_fixed_time(DEMO_FIXED_NOW)
            _inject_auth(page, tokens, dark=dark)
            _open_setup_flow_and_capture(page, mode=mode, submit_final=submit_final)
            ctx.close()

        # Phase 2: Wait for Modbus polling, rename rooms, create automation & dashboard, seed history
        print("Waiting for Meltem entities to populate from mock gateway...")
        _wait_for_populated_entities(
            token,
            (
                "extract_air_temperature",
                "supply_air_temperature",
                "outdoor_air_temperature",
                "heat_recovery_efficiency",
                "days_until_filter_change",
                "total_supply_air_flow",
            ),
        )

        setup_ctx = browser.new_context(
            viewport=VIEWPORT_MAIN,
            device_scale_factor=1,
            timezone_id=DEMO_TIMEZONE,
            locale="en-US",
        )
        setup_page = setup_ctx.new_page()
        setup_page.clock.set_fixed_time(DEMO_FIXED_NOW)
        _inject_auth(setup_page, tokens, dark=False)
        metadata = _configure_demo_devices_and_dashboard(setup_page, token)
        setup_ctx.close()

        time.sleep(2.0)
        print("Seeding 24h Recorder history for dashboard charts...")
        living_id = metadata["unitBySlave"]["2"]
        gateway_id = metadata["gatewayId"]
        _seed_recorder_history(
            metadata["byDevice"][living_id],
            metadata["byDevice"].get(gateway_id),
        )

        # Phase 3: Capture configured views in light and dark modes
        for mode, dark in (("light", False), ("dark", True)):
            print(f"Capturing {mode} dashboard & device screenshots...")
            ctx = browser.new_context(
                viewport=VIEWPORT_MAIN,
                device_scale_factor=1,
                color_scheme="dark" if dark else "light",
                timezone_id=DEMO_TIMEZONE,
                locale="en-US",
            )
            page = ctx.new_page()
            page.clock.set_fixed_time(DEMO_FIXED_NOW)
            _inject_auth(page, tokens, dark=dark)
            _capture_configured_theme(page, mode=mode, metadata=metadata)
            if responsive_dir is not None:
                print(f"Capturing {mode} responsive mobile & tablet screenshots...")
                _capture_responsive_views(
                    page, mode=mode, metadata=metadata, out_dir=responsive_dir
                )
            ctx.close()

        browser.close()

    _optimize_screenshots(OUTPUT_DIR, lossless=lossless)
    if responsive_dir is not None:
        _optimize_screenshots(responsive_dir, lossless=lossless)


def _run_demo_hass(config_dir: str, iso_timestamp: str) -> int:
    """Boot Home Assistant in-process under a ticking fixed wall-clock anchor."""
    try:
        import time_machine  # pyright: ignore[reportMissingImports]
    except ImportError:
        print(
            "ERROR: time-machine is required for deterministic screenshots. "
            "Install via: .venv-screenshots/bin/uv pip install "
            "--python .venv-screenshots/bin/python time-machine",
            file=sys.stderr,
        )
        return 1

    from homeassistant.__main__ import main as ha_main  # pyright: ignore[reportMissingImports]

    # Remove REPO_ROOT from sys.path so Home Assistant resolves `custom_components`
    # from `config_dir` via the demo symlink.
    repo_str = str(REPO_ROOT)
    sys.path[:] = [p for p in sys.path if p not in ("", repo_str)]

    with time_machine.travel(iso_timestamp, tick=True):
        sys.argv = ["hass", "-c", config_dir]
        return int(ha_main() or 0)


def main() -> int:
    args = sys.argv[1:]
    if len(args) >= 3 and args[0] == "--run-demo-hass":
        return _run_demo_hass(args[1], args[2])

    lossless = "--quantize" not in args
    responsive_dir: Path | None = None
    for idx, arg in enumerate(args):
        if arg == "--responsive-dir" and idx + 1 < len(args):
            responsive_dir = Path(args[idx + 1]).expanduser().resolve()
        elif arg.startswith("--responsive-dir="):
            responsive_dir = Path(arg.split("=", 1)[1]).expanduser().resolve()
    if "--optimize-only" in args:
        _optimize_screenshots(OUTPUT_DIR, lossless=lossless)
        if responsive_dir is not None:
            _optimize_screenshots(responsive_dir, lossless=lossless)
        return 0

    hass_bin = Path(sys.executable).parent / "hass"
    if not hass_bin.exists():
        print(f"ERROR: hass binary not found at {hass_bin}", file=sys.stderr)
        return 1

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
            print("Starting local Home Assistant demo instance...")
            _wait_for_ha(timeout_s=90.0)
            print("Completing onboarding...")
            tokens = _complete_onboarding()
            print("Capturing screenshots with Playwright...")
            _capture_all(tokens, lossless=lossless, responsive_dir=responsive_dir)
            print(f"Done! Screenshots saved to {OUTPUT_DIR}")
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
