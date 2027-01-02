"""Generate compact, high-quality README and docs screenshots using local HA + Playwright."""

from __future__ import annotations

import argparse
import asyncio
import contextlib
import fnmatch
import importlib.util
import json
import math
import os
import re
import stat
import sys
import tempfile
import time
from collections.abc import AsyncIterator, Awaitable, Callable, Mapping, Sequence
from concurrent.futures import Future
from dataclasses import dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Final, Protocol, TextIO, runtime_checkable

import aiohttp

from tools._screenshots.fixtures import (
    CLIMATE_MATRIX_THRESHOLD,
    FIXTURE_PRESET_NAMES,
    FIXTURE_PRESETS,
    FixturePreset,
    FixtureUnitSpec,
    _build_demo_register_map,
    apply_fixture_device_config,
    build_fixture_register_map,
    get_fixture_preset,
)
from tools._screenshots.imaging import (
    WEBP_LOSSLESS_METHOD,
    WEBP_LOSSLESS_QUALITY,
    WEBP_LOSSY_QUALITY,
    _audit_dark_rgb,
    _create_image_executor,
    _DarkAudit,
    _encode_rgb_webp_and_audit,
    _encode_webp_and_audit_worker,
    _EncodeResult,
    _optimize_screenshots,
    _reoptimize_webp_and_audit_worker,
    _report_optimization_and_audit,
    _RgbImageLike,
)
from tools._screenshots.seeding import (
    BASE_URL,
    CLIENT_ID,
    DEMO_FIXED_NOW,
    DEMO_FIXED_NOW_UTC,
    DEMO_TIMEZONE,
    HA_PORT,
    MOCK_GATEWAY_HOST,
    MOCK_GATEWAY_PORT,
    REPO_ROOT,
    _apply_post_setup_fixture_states,
    _build_demo_history_curves,
    _complete_onboarding,
    _configure_demo_devices_and_dashboard,
    _create_meltem_entry_via_rest,
    _demo_outdoor_temp,
    _DemoClient,
    _DemoMetadata,
    _prepare_demo_dir,
    _redact_secrets,
    _required_initial_entity_counts,
    _required_post_config_entity_counts,
    _seed_recorder_history,
    _sync_demo_device_settings,
    _validate_base_url,
    _wait_for_ha,
    _wait_for_populated_entities,
    build_fixture_history_curves,
    find_available_port,
    seed_fixture_recorder_history,
)
from tools.mock_gateway import RtuTcpMockGateway

if TYPE_CHECKING:
    from playwright.async_api import Browser, BrowserContext, Page


@runtime_checkable
class _BrowserTypeLike(Protocol):
    """Minimal Playwright BrowserType interface used to launch headless Chromium."""

    async def launch(
        self,
        *,
        headless: bool = ...,
        executable_path: str | None = ...,
    ) -> Browser: ...


@runtime_checkable
class _PlaywrightLike(Protocol):
    """Minimal Playwright root interface exposing the Chromium launcher."""

    @property
    def chromium(self) -> _BrowserTypeLike: ...


type _AsyncPlaywrightFactory = Callable[[], contextlib.AbstractAsyncContextManager[object]]


def _as_float(value: object, default: float = 0.0) -> float:
    """Narrow a JSON numeric value to ``float``, returning ``default`` otherwise."""
    if isinstance(value, (int, float)) and not isinstance(value, bool):
        return float(value)
    return default


SCREENSHOT_DIR: Final = REPO_ROOT / "docs" / "images" / "screenshots"
OUTPUT_DIR: Final = SCREENSHOT_DIR

VIEWPORT_MAIN: Final = {"width": 1320, "height": 1400}
VIEWPORT_ROOM: Final = {"width": 1280, "height": 2000}
VIEWPORT_CROSS_VENT: Final = {"width": 1280, "height": 1200}
VIEWPORT_CLIMATE: Final = {"width": 1320, "height": 1600}
VIEWPORT_MAINTENANCE: Final = {"width": 1280, "height": 1400}
VIEWPORT_SETTINGS: Final = {"width": 1320, "height": 1800}
VIEWPORT_DEVICE: Final = {"width": 1200, "height": 2800}
VIEWPORT_INTEGRATION: Final = {"width": 1200, "height": 1800}
VIEWPORT_DIALOG: Final = {"width": 1000, "height": 740}
MEASURE_HEIGHT: Final = 2800
BOTTOM_PADDING_PX: Final = 24
_MAX_LOG_TAIL_BYTES: Final = 64 * 1024
_FILE_MODE_PRIVATE: Final = 0o600

RESPONSIVE_BREAKPOINTS: Final[tuple[tuple[str, int], ...]] = (
    ("mobile-360", 360),
    ("mobile-390", 390),
    ("mobile-412", 412),
    ("tablet-768", 768),
    ("tablet-1024", 1024),
    ("desktop-1280", 1280),
)

ALL_SHOT_NAMES: Final[tuple[str, ...]] = (
    "setup-connection",
    "setup-profiles",
    "dashboard-overview",
    "dashboard-room",
    "dashboard-cross-vent",
    "dashboard-climate",
    "dashboard-maintenance",
    "dashboard-settings",
    "integration-overview",
    "device-unit",
    "device-gateway",
)

__all__ = [
    "ALL_SHOT_NAMES",
    "BASE_URL",
    "CLIENT_ID",
    "CLIMATE_MATRIX_THRESHOLD",
    "DEMO_FIXED_NOW",
    "DEMO_FIXED_NOW_UTC",
    "DEMO_TIMEZONE",
    "FIXTURE_PRESETS",
    "FIXTURE_PRESET_NAMES",
    "HA_PORT",
    "MOCK_GATEWAY_HOST",
    "MOCK_GATEWAY_PORT",
    "OUTPUT_DIR",
    "REPO_ROOT",
    "RESPONSIVE_BREAKPOINTS",
    "SCREENSHOT_DIR",
    "WEBP_LOSSLESS_METHOD",
    "WEBP_LOSSLESS_QUALITY",
    "WEBP_LOSSY_QUALITY",
    "FixturePreset",
    "FixtureUnitSpec",
    "ResponsiveViewSpec",
    "_DarkAudit",
    "_DemoClient",
    "_DemoMetadata",
    "_EncodeResult",
    "_RgbImageLike",
    "_audit_dark_rgb",
    "_build_demo_history_curves",
    "_build_demo_register_map",
    "_complete_onboarding",
    "_configure_demo_devices_and_dashboard",
    "_create_image_executor",
    "_create_meltem_entry_via_rest",
    "_demo_outdoor_temp",
    "_encode_rgb_webp_and_audit",
    "_encode_webp_and_audit_worker",
    "_optimize_screenshots",
    "_prepare_demo_dir",
    "_redact_secrets",
    "_reoptimize_webp_and_audit_worker",
    "_report_optimization_and_audit",
    "_seed_recorder_history",
    "_sync_demo_device_settings",
    "_validate_base_url",
    "_wait_for_ha",
    "_wait_for_populated_entities",
    "apply_fixture_device_config",
    "build_fixture_history_curves",
    "build_fixture_register_map",
    "find_available_port",
    "get_fixture_preset",
    "main",
    "seed_fixture_recorder_history",
]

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


@dataclass(frozen=True, slots=True)
class ResponsiveViewSpec:
    """One responsive dashboard view to navigate, wait on, audit, and capture."""

    slug: str
    rel_url: str
    required_tags: tuple[str, ...]


def _room_detail_required_tags(unit: FixtureUnitSpec) -> tuple[str, ...]:
    """Return the custom card tags mounted by ``_room_detail_sections`` for ``unit``."""
    tags: list[str] = ["meltem-room-card"]
    if unit.is_climate_unit:
        tags.append("meltem-heat-recovery-card")
    tags.append("meltem-climate-chart-card")
    return tuple(tags)


def _overview_required_tags(preset: FixturePreset) -> tuple[str, ...]:
    """Return the custom card tags mounted on the overview tab for ``preset``."""
    if preset.has_house_card:
        return ("meltem-house-control-card", "meltem-room-card")
    return _room_detail_required_tags(preset.primary_unit)


def _climate_required_tags(preset: FixturePreset) -> tuple[str, ...]:
    """Return the custom card tags mounted on the climate/history tab for ``preset``."""
    if preset.has_climate_matrix:
        return (
            "meltem-climate-chart-card",
            "meltem-climate-matrix-card",
            "meltem-heat-recovery-card",
        )
    if preset.climate_units:
        return ("meltem-climate-chart-card", "meltem-heat-recovery-card")
    return ("meltem-climate-chart-card",)


def _responsive_views_for_preset(
    preset: FixturePreset, metadata: _DemoMetadata
) -> tuple[ResponsiveViewSpec, ...]:
    """Return the responsive dashboard views that actually exist for ``preset``."""
    views: list[ResponsiveViewSpec] = [
        ResponsiveViewSpec(
            "overview",
            "/meltem-ventilation/overview",
            _overview_required_tags(preset),
        ),
    ]
    if preset.has_room_subview and (living_path := metadata.get("livingPath")):
        views.append(
            ResponsiveViewSpec(
                "room",
                f"/meltem-ventilation/{living_path}",
                _room_detail_required_tags(preset.primary_unit),
            )
        )
    if preset.has_cross_ventilation:
        views.append(
            ResponsiveViewSpec(
                "cross-vent",
                "/meltem-ventilation/cross-ventilation",
                ("meltem-cross-ventilation-card", "meltem-climate-chart-card"),
            )
        )
    if preset.has_climate_view:
        views.append(
            ResponsiveViewSpec(
                "climate",
                "/meltem-ventilation/climate",
                _climate_required_tags(preset),
            )
        )
    views.append(
        ResponsiveViewSpec(
            "maintenance",
            "/meltem-ventilation/maintenance",
            ("meltem-filter-maintenance-card", "meltem-system-health-card"),
        )
    )
    views.append(
        ResponsiveViewSpec(
            "settings",
            "/meltem-ventilation/settings",
            ("meltem-integration-settings-card",),
        )
    )
    return tuple(views)


def _is_within_screenshot_dir(path: Path, protected_dir: Path = SCREENSHOT_DIR) -> bool:
    """Return True if ``path`` resolves to ``protected_dir`` or a path inside it.

    Checks both lexical resolution (covers non-existent target trees) and
    ``os.path.samefile`` across existing ancestors (prevents case-insensitive
    filesystem bypasses on macOS/Windows such as ``DOCS/images/screenshots``).
    """
    resolved_path = path.expanduser().resolve()
    resolved_protected = protected_dir.expanduser().resolve()
    if resolved_path == resolved_protected or resolved_path.is_relative_to(resolved_protected):
        return True
    if resolved_protected.exists():
        for candidate in (resolved_path, *resolved_path.parents):
            try:
                if candidate.exists() and os.path.samefile(candidate, resolved_protected):
                    return True
            except OSError:
                continue
    return False


def _validate_output_paths(
    *,
    fixture: str,
    out_dir_arg: Path | None,
    responsive_dir_arg: Path | None,
    responsive_only: bool,
    protected_dir: Path = SCREENSHOT_DIR,
) -> tuple[Path | None, Path | None]:
    """Validate CLI output directories and enforce screenshot directory guardrails."""
    responsive_dir = (
        responsive_dir_arg.expanduser().resolve() if responsive_dir_arg is not None else None
    )
    if responsive_dir is not None:
        if responsive_dir.exists() and not responsive_dir.is_dir():
            raise ValueError(f"--responsive-dir is not a directory: {responsive_dir}")
        if _is_within_screenshot_dir(responsive_dir, protected_dir):
            raise ValueError(
                f"Cannot write responsive screenshots into {protected_dir}; "
                "choose a --responsive-dir outside docs/images/screenshots/."
            )

    if responsive_only:
        if responsive_dir is None:
            raise ValueError("--responsive-only requires --responsive-dir <dir>")
        if out_dir_arg is not None:
            raise ValueError("--responsive-only cannot be combined with --out-dir")
        out_dir: Path | None = None
    else:
        out_dir = (
            out_dir_arg.expanduser().resolve()
            if out_dir_arg is not None
            else protected_dir.expanduser().resolve()
        )
        if out_dir.exists() and not out_dir.is_dir():
            raise ValueError(f"--out-dir is not a directory: {out_dir}")

    if (
        fixture != "default"
        and out_dir is not None
        and _is_within_screenshot_dir(out_dir, protected_dir)
    ):
        raise ValueError(
            f"--fixture {fixture!r} cannot write into {protected_dir}; "
            "pass --responsive-only --responsive-dir <dir> or --out-dir <dir> "
            "outside docs/images/screenshots/."
        )
    return out_dir, responsive_dir


def _resolve_breakpoints(raw: str | None) -> tuple[tuple[str, int], ...]:
    """Parse a comma-separated breakpoint list against ``RESPONSIVE_BREAKPOINTS``."""
    if raw is None:
        return RESPONSIVE_BREAKPOINTS
    by_label = dict(RESPONSIVE_BREAKPOINTS)
    parts = [part.strip() for part in raw.split(",") if part.strip()]
    if not parts:
        valid = ", ".join(by_label)
        raise ValueError(
            f"--breakpoints must specify at least one breakpoint. Valid breakpoints: {valid}"
        )
    unknown = [part for part in parts if part not in by_label]
    if unknown:
        valid = ", ".join(by_label)
        raise ValueError(
            f"Unknown --breakpoints value(s): {', '.join(unknown)}. Valid breakpoints: {valid}"
        )
    return tuple((label, by_label[label]) for label in dict.fromkeys(parts))


async def _inject_auth(
    context: BrowserContext,
    tokens: Mapping[str, object],
    *,
    dark: bool = False,
    base_url: str = BASE_URL,
) -> None:
    validated_url = _validate_base_url(base_url)
    hass_tokens = json.dumps(
        {
            "hassUrl": validated_url,
            "clientId": f"{validated_url}/",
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
    out_dir: Path = OUTPUT_DIR,
    base_url: str = BASE_URL,
    gateway_port: int = MOCK_GATEWAY_PORT,
) -> None:
    """Open the Meltem Modbus config flow, capture Step 1 & Step 2, and optionally finish setup."""
    async with _open_demo_page(context) as page:
        await page.set_viewport_size(VIEWPORT_DIALOG)
        await page.goto(f"{base_url}/config/integrations/dashboard", wait_until="domcontentloaded")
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
                out_dir / f"setup-connection-{mode}.webp",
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
        await port_field.first.fill(str(gateway_port))

        await page.get_by_role("button", name="Submit").first.click()
        await page.get_by_text("Detected Meltem M-WRG units").first.wait_for(timeout=25000)
        await _wait_for_paint(page)
        await page.wait_for_timeout(120)
        if "setup-profiles" in selected:
            submit_png(
                await page.screenshot(animations="disabled"),
                out_dir / f"setup-profiles-{mode}.webp",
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
    raw_result: object = await page.evaluate(
        _MEASURE_SHADOW_JS,
        {"hostTag": host_tag, "itemSelectors": list(item_selectors)},
    )
    result: Mapping[str, object] = raw_result if isinstance(raw_result, Mapping) else {}
    raw_cards = result.get("cards")
    cards: list[Mapping[str, object]] = (
        [item for item in raw_cards if isinstance(item, Mapping)]
        if isinstance(raw_cards, list)
        else []
    )
    stop_prefixes = tuple(h.casefold() for h in stop_before_headers)
    max_bottom = _as_float(result.get("maxBottom"))
    effective_pad = padding

    if stop_prefixes and cards:
        cutoff_top = min(
            (
                _as_float(card.get("top"))
                for card in cards
                if any(str(card.get("header", "")).casefold().startswith(p) for p in stop_prefixes)
            ),
            default=None,
        )
        if cutoff_top is not None:
            kept = [card for card in cards if _as_float(card.get("bottom")) <= cutoff_top + 1.0]
            max_bottom = max((_as_float(card.get("bottom")) for card in kept), default=0.0)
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
    """Apply the first enabled cross-ventilation suggestion (or fallback role buttons)."""
    suggestion_btn = page.locator("meltem-cross-ventilation-card .mv-cv-suggestion-btn").first
    if await suggestion_btn.count() > 0 and await suggestion_btn.is_enabled():
        await suggestion_btn.click()
        await _blur_and_reset_pointer(page)
        return
    rows = page.locator("meltem-cross-ventilation-card .mv-cv-unit-row")
    if await rows.count() >= 3:
        for idx, role_sel in ((0, ".role-supply"), (1, ".role-supply"), (2, ".role-extract")):
            btn = rows.nth(idx).locator(role_sel)
            if await btn.count() > 0 and await btn.is_enabled():
                await btn.click()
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


async def _prepare_settings_view(page: Page) -> None:
    """Expand the first room in the Settings Workspace tree so live device controls render."""
    first_room = page.locator("meltem-integration-settings-card .ig-ws-room-btn").first
    if (
        await first_room.count() > 0
        and await first_room.is_visible()
        and await first_room.get_attribute("aria-expanded") != "true"
    ):
        await first_room.click()
        await page.locator(
            "meltem-integration-settings-card meltem-unit-settings-card .us-single-section"
        ).first.wait_for(state="visible", timeout=15000)
        await _blur_and_reset_pointer(page)


@dataclass(slots=True)
class _ThemeCapture:
    """Single reusable Playwright page driving all post-setup captures for one theme."""

    page: Page
    mode: str
    selected: set[str]
    submit_png: Callable[[bytes, Path], None]
    out_dir: Path = OUTPUT_DIR
    base_url: str = BASE_URL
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
        await self.page.goto(f"{self.base_url}{path}", wait_until="domcontentloaded")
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
        await self.capture_clip(width, target_h, self.out_dir / f"{shot_name}-{self.mode}.webp")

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
        await self.capture_clip(width, target_h, self.out_dir / f"{shot_name}-{self.mode}.webp")


async def _capture_climate_view(cap: _ThemeCapture, *, preset: FixturePreset) -> None:
    climate_tags = _climate_required_tags(preset)
    await cap.navigate(
        "/meltem-ventilation/climate",
        width=VIEWPORT_CLIMATE["width"],
        required_tags=climate_tags,
    )
    await _wait_for_stable(
        cap.page,
        lambda: _measure_selectors_bottom(cap.page, climate_tags),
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
    await cap.capture_clip(width, target_h, cap.out_dir / f"dashboard-climate-{cap.mode}.webp")


async def _capture_desktop_dashboard_views(
    cap: _ThemeCapture,
    metadata: _DemoMetadata,
    preset: FixturePreset,
) -> None:
    """Capture desktop Meltem dashboard views that exist for ``preset``."""
    if cap.wants("dashboard-overview"):
        overview_tags = _overview_required_tags(preset)
        await cap.navigate(
            "/meltem-ventilation/overview",
            width=VIEWPORT_MAIN["width"],
            required_tags=overview_tags,
        )
        await cap.capture_selectors("dashboard-overview", VIEWPORT_MAIN["width"], overview_tags)

    if (
        cap.wants("dashboard-room")
        and preset.has_room_subview
        and (living_path := metadata.get("livingPath"))
    ):
        room_tags = _room_detail_required_tags(preset.primary_unit)
        await cap.navigate(
            f"/meltem-ventilation/{living_path}",
            width=VIEWPORT_ROOM["width"],
            required_tags=room_tags,
        )
        await cap.capture_selectors("dashboard-room", VIEWPORT_ROOM["width"], room_tags)

    if cap.wants("dashboard-cross-vent") and preset.has_cross_ventilation:
        cv_tags = ("meltem-cross-ventilation-card", "meltem-climate-chart-card")
        await cap.navigate(
            "/meltem-ventilation/cross-ventilation",
            width=VIEWPORT_CROSS_VENT["width"],
            required_tags=cv_tags,
        )
        await _prepare_cross_vent_view(cap.page)
        await cap.capture_selectors("dashboard-cross-vent", VIEWPORT_CROSS_VENT["width"], cv_tags)

    if cap.wants("dashboard-climate") and preset.has_climate_view:
        await _capture_climate_view(cap, preset=preset)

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

    if cap.wants("dashboard-settings"):
        settings_tags = ("meltem-integration-settings-card",)
        await cap.navigate(
            "/meltem-ventilation/settings",
            width=VIEWPORT_SETTINGS["width"],
            required_tags=settings_tags,
        )
        await _prepare_settings_view(cap.page)
        await cap.capture_selectors("dashboard-settings", VIEWPORT_SETTINGS["width"], settings_tags)


async def _capture_desktop_views(
    cap: _ThemeCapture,
    metadata: _DemoMetadata,
    *,
    preset: FixturePreset | None = None,
) -> None:
    """Capture all selected desktop dashboard, integration, and device views."""
    active_preset = preset if preset is not None else get_fixture_preset("default")
    await _capture_desktop_dashboard_views(cap, metadata, active_preset)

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

    primary = active_preset.primary_unit
    if cap.wants("device-unit"):
        await cap.navigate(
            f"/config/devices/device/{metadata['unitBySlave'][str(primary.slave)]}",
            width=VIEWPORT_DEVICE["width"],
            scope_tags=("ha-config-device-page",),
            required_text=primary.display_name,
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
    preset: FixturePreset | None = None,
    breakpoints: tuple[tuple[str, int], ...] = RESPONSIVE_BREAKPOINTS,
) -> None:
    """Capture responsive views across ``breakpoints`` and verify zero horizontal overflow."""
    active_preset = preset if preset is not None else get_fixture_preset("default")
    await asyncio.to_thread(out_dir.mkdir, parents=True, exist_ok=True)
    card_selectors = (
        "meltem-house-control-card",
        "meltem-room-card",
        "meltem-cross-ventilation-card",
        "meltem-heat-recovery-card",
        "meltem-climate-chart-card",
        "meltem-climate-matrix-card",
        "meltem-unit-settings-card",
        "meltem-schedule-card",
        "meltem-device-config-hub-card",
        "meltem-integration-settings-card",
        "meltem-filter-maintenance-card",
        "meltem-system-health-card",
        "hui-logbook-card",
    )
    views = _responsive_views_for_preset(active_preset, metadata)

    total_checked_cards = 0
    total_views = 0
    total_overflows = 0
    for bp_label, width in breakpoints:
        for view in views:
            total_views += 1
            await cap.navigate(
                view.rel_url,
                width=width,
                height=3200,
                required_tags=view.required_tags,
            )
            if view.slug == "cross-vent":
                await _prepare_cross_vent_view(cap.page)
            elif view.slug == "maintenance":
                await _prepare_maintenance_view(cap.page, logbook_timeout_ms=3000)
            elif view.slug == "settings":
                await _prepare_settings_view(cap.page)

            bottom = await _wait_for_stable(
                cap.page,
                lambda: _measure_selectors_bottom(cap.page, card_selectors),
                lambda value: value,
            )
            target_h = _clamp_capture_height(
                bottom, padding=BOTTOM_PADDING_PX, min_height=720, max_height=3200
            )
            raw_overflow: object = await cap.page.evaluate(
                _OVERFLOW_CHECK_JS, list(card_selectors[:-1])
            )
            overflow_result: Mapping[str, object] = (
                raw_overflow if isinstance(raw_overflow, Mapping) else {}
            )
            raw_checked = overflow_result.get("checkedCards", 0)
            checked_cards = (
                raw_checked
                if isinstance(raw_checked, int) and not isinstance(raw_checked, bool)
                else 0
            )
            raw_bad = overflow_result.get("bad")
            overflows: list[str] = (
                [str(item) for item in raw_bad] if isinstance(raw_bad, list) else []
            )
            total_checked_cards += checked_cards
            total_overflows += len(overflows)
            if checked_cards == 0:
                print(
                    f"WARNING: responsive overflow check found 0 Meltem cards on "
                    f"{bp_label} {view.slug} ({cap.mode})",
                    file=sys.stderr,
                )
            if overflows:
                print(
                    f"WARNING: horizontal overflow on {bp_label} {view.slug} ({cap.mode}): "
                    f"{overflows}",
                    file=sys.stderr,
                )
            await cap.capture_clip(
                width, target_h, out_dir / f"{bp_label}-{view.slug}-{cap.mode}.webp"
            )

    print(
        f"Responsive overflow audit ({cap.mode}, fixture={active_preset.name}): "
        f"checked {total_checked_cards} Meltem card(s) across {total_views} view(s), "
        f"{total_overflows} overflow(s)"
    )


def _open_log_file_safely(log_path: Path) -> TextIO:
    """Create or truncate a private regular log file without following symlinks."""
    try:
        st = log_path.lstat()
    except FileNotFoundError:
        st = None
    if st is not None:
        if stat.S_ISLNK(st.st_mode):
            raise ValueError(f"Refusing to follow symlink: {log_path}")
        if not stat.S_ISREG(st.st_mode):
            raise ValueError(f"Expected regular file: {log_path}")
    flags = os.O_WRONLY | os.O_CREAT | os.O_TRUNC | getattr(os, "O_NOFOLLOW", 0)
    fd = os.open(log_path, flags, _FILE_MODE_PRIVATE)
    try:
        if hasattr(os, "fchmod"):
            os.fchmod(fd, _FILE_MODE_PRIVATE)
        return os.fdopen(fd, "w", encoding="utf-8")
    except BaseException:
        os.close(fd)
        raise


def _read_log_tail(
    log_path: Path,
    *,
    lines: int = 80,
    max_bytes: int = _MAX_LOG_TAIL_BYTES,
    secrets: Sequence[str] = (),
) -> list[str]:
    """Read at most the trailing ``max_bytes`` of a regular log file and redact secrets."""
    if lines <= 0 or max_bytes <= 0:
        return []
    try:
        lst = log_path.lstat()
    except OSError:
        return []
    if stat.S_ISLNK(lst.st_mode) or not stat.S_ISREG(lst.st_mode):
        return []
    flags = os.O_RDONLY | getattr(os, "O_NOFOLLOW", 0) | getattr(os, "O_BINARY", 0)
    try:
        fd = os.open(log_path, flags)
    except OSError:
        return []
    try:
        st = os.fstat(fd)
    except OSError:
        os.close(fd)
        return []
    if not stat.S_ISREG(st.st_mode):
        os.close(fd)
        return []
    start = max(0, st.st_size - max_bytes)
    try:
        fh = os.fdopen(fd, "rb")
    except BaseException:
        os.close(fd)
        raise
    try:
        with fh:
            if start:
                fh.seek(start)
            raw = fh.read(max_bytes)
    except OSError:
        return []
    text = _redact_secrets(raw.decode("utf-8", errors="replace"), secrets)
    return text.splitlines()[-lines:]


def _print_hass_log_tail(
    log_path: Path,
    lines: int = 80,
    *,
    max_bytes: int = _MAX_LOG_TAIL_BYTES,
    secrets: Sequence[str] = (),
) -> None:
    """Print the last ``lines`` redacted lines of a bounded demo HA log tail to stderr."""
    tail = _read_log_tail(log_path, lines=lines, max_bytes=max_bytes, secrets=secrets)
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
    browser: Browser,
    tokens: Mapping[str, object],
    *,
    dark: bool,
    base_url: str = BASE_URL,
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
        await _inject_auth(ctx, tokens, dark=dark, base_url=base_url)
    except BaseException:
        await ctx.close()
        raise
    return ctx


async def _launch_browser(pw: object) -> Browser:
    if not isinstance(pw, _PlaywrightLike):
        raise TypeError(f"Expected Playwright instance, got {type(pw).__name__}")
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
    out_dir: Path | None = OUTPUT_DIR,
    preset: FixturePreset | None = None,
    breakpoints: tuple[tuple[str, int], ...] = RESPONSIVE_BREAKPOINTS,
    base_url: str = BASE_URL,
) -> None:
    """Capture all selected desktop and optional responsive views for one theme on a single page."""
    async with _open_demo_page(context) as page:
        cap = _ThemeCapture(
            page=page,
            mode=mode,
            selected=selected,
            submit_png=submit_png,
            out_dir=out_dir if out_dir is not None else OUTPUT_DIR,
            base_url=base_url,
        )
        if out_dir is not None and selected:
            await _capture_desktop_views(cap, metadata, preset=preset)
        if responsive_dir is not None:
            print(f"Capturing {mode} responsive mobile & tablet screenshots...")
            await _capture_responsive_views(
                cap,
                metadata=metadata,
                out_dir=responsive_dir,
                preset=preset,
                breakpoints=breakpoints,
            )


def _parse_args(argv: list[str]) -> argparse.Namespace:
    parser = argparse.ArgumentParser(
        description="Generate deterministic Meltem Modbus screenshots via local HA + Playwright."
    )
    parser.add_argument(
        "--fixture",
        choices=FIXTURE_PRESET_NAMES,
        default="default",
        help="Mock gateway equipment-level fixture preset (default: default).",
    )
    parser.add_argument(
        "--out-dir",
        type=Path,
        default=None,
        help="Optional desktop output directory (defaults to docs/images/screenshots for default).",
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
        help=(
            "Optional directory for responsive mobile/tablet/desktop screenshots "
            "(defaults to all standard breakpoints when given)."
        ),
    )
    parser.add_argument(
        "--breakpoints",
        type=str,
        default=None,
        help=(
            "Comma-separated responsive breakpoint labels "
            f"(valid: {', '.join(label for label, _ in RESPONSIVE_BREAKPOINTS)})."
        ),
    )
    parser.add_argument(
        "--responsive-only",
        action="store_true",
        help="Skip writing desktop README screenshots and only capture into --responsive-dir.",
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
    async_playwright_fn: _AsyncPlaywrightFactory | None = None,
    preset: FixturePreset | None = None,
    out_dir: Path | None = OUTPUT_DIR,
    breakpoints: tuple[tuple[str, int], ...] = RESPONSIVE_BREAKPOINTS,
    ha_port: int | None = None,
    gateway_port: int | None = None,
) -> None:
    active_preset = preset if preset is not None else get_fixture_preset("default")
    resolved_ha_port = ha_port if ha_port is not None else find_available_port("127.0.0.1", HA_PORT)
    if resolved_ha_port != HA_PORT:
        print(
            f"Port {HA_PORT} is already in use; "
            f"using port {resolved_ha_port} for demo Home Assistant."
        )
    resolved_gateway_port = (
        gateway_port
        if gateway_port is not None
        else find_available_port(MOCK_GATEWAY_HOST, MOCK_GATEWAY_PORT)
    )
    if resolved_gateway_port != MOCK_GATEWAY_PORT:
        print(
            f"Port {MOCK_GATEWAY_PORT} is already in use; "
            f"using port {resolved_gateway_port} for mock gateway."
        )
    if not (demo_dir / "configuration.yaml").exists():
        _prepare_demo_dir(demo_dir, ha_port=resolved_ha_port)
    base_url = f"http://127.0.0.1:{resolved_ha_port}"
    if async_playwright_fn is None:
        from playwright.async_api import async_playwright

        async_playwright_fn = async_playwright

    if out_dir is not None:
        await asyncio.to_thread(out_dir.mkdir, parents=True, exist_ok=True)
    gateway = RtuTcpMockGateway(
        active_preset.unit_profiles,
        register_maps=[build_fixture_register_map(active_preset.name, initial_setup=True)],
    )
    gateway.model.clock_offset = int(DEMO_FIXED_NOW.timestamp() - time.time())
    apply_fixture_device_config(gateway, active_preset)
    print(
        f"Starting mock Meltem gateway (fixture={active_preset.name}) "
        f"on {MOCK_GATEWAY_HOST}:{resolved_gateway_port}..."
    )
    await gateway.start(MOCK_GATEWAY_HOST, resolved_gateway_port)
    try:
        env = os.environ.copy()
        env["PYTHONUNBUFFERED"] = "1"
        hass_log_path = demo_dir / "capture-hass.log"
        with _open_log_file_safely(hass_log_path) as hass_log:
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
                    preset=active_preset,
                    out_dir=out_dir,
                    breakpoints=breakpoints,
                    gateway=gateway,
                    base_url=base_url,
                    gateway_port=resolved_gateway_port,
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
    async_playwright_fn: _AsyncPlaywrightFactory,
    hass_proc: asyncio.subprocess.Process | None = None,
    preset: FixturePreset | None = None,
    out_dir: Path | None = OUTPUT_DIR,
    breakpoints: tuple[tuple[str, int], ...] = RESPONSIVE_BREAKPOINTS,
    gateway: RtuTcpMockGateway | None = None,
    base_url: str = BASE_URL,
    gateway_port: int = MOCK_GATEWAY_PORT,
) -> None:
    active_preset = preset if preset is not None else get_fixture_preset("default")
    timeout = aiohttp.ClientTimeout(total=30)
    connector = aiohttp.TCPConnector(limit=16)

    async with aiohttp.ClientSession(timeout=timeout, connector=connector) as session:
        client = _DemoClient(session=session, base_url=base_url)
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
                        ctx = await _create_theme_context(
                            browser, tokens, dark=dark, base_url=base_url
                        )
                        browser_stack.push_async_callback(ctx.close)
                        contexts[mode] = ctx

                    t_setup_start = time.perf_counter()
                    if out_dir is not None and (selected & {"setup-connection", "setup-profiles"}):
                        theme_modes = list(contexts.keys())
                        print(f"Capturing {', '.join(theme_modes)} setup wizard screenshots...")
                        for idx, (mode, ctx) in enumerate(contexts.items()):
                            await _open_setup_flow_and_capture(
                                ctx,
                                mode=mode,
                                selected=selected,
                                submit_final=(idx == len(contexts) - 1),
                                submit_png=_submit,
                                out_dir=out_dir,
                                base_url=base_url,
                                gateway_port=gateway_port,
                            )
                    else:
                        print(
                            f"Creating Meltem Modbus demo entry via REST API "
                            f"(fixture={active_preset.name})..."
                        )
                        await _create_meltem_entry_via_rest(
                            client, active_preset, gateway_port=gateway_port
                        )
                    t_setup_done = time.perf_counter()

                    print("Waiting for Meltem entities to populate from mock gateway...")
                    await _wait_for_populated_entities(
                        client, _required_initial_entity_counts(active_preset)
                    )
                    metadata = await _configure_demo_devices_and_dashboard(client, active_preset)
                    await _wait_for_populated_entities(
                        client, _required_post_config_entity_counts(active_preset)
                    )
                    print("Seeding 24h Recorder history for dashboard charts...")
                    await asyncio.to_thread(
                        seed_fixture_recorder_history,
                        demo_dir / "home-assistant_v2.db",
                        active_preset,
                        metadata,
                    )
                    if gateway is not None:
                        await _apply_post_setup_fixture_states(
                            gateway, client, active_preset, metadata
                        )
                    t_seed_done = time.perf_counter()

                    post_setup_shots = (
                        selected - {"setup-connection", "setup-profiles"}
                        if out_dir is not None
                        else set()
                    )
                    t_cap_start = time.perf_counter()
                    if post_setup_shots or responsive_dir is not None:
                        print(
                            f"Capturing {len(post_setup_shots)} desktop view(s)"
                            f"{' + responsive matrix' if responsive_dir is not None else ''} "
                            f"in {', '.join(contexts.keys())} mode..."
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
                                    out_dir=out_dir,
                                    preset=active_preset,
                                    breakpoints=breakpoints,
                                    base_url=base_url,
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
            saved_targets = [str(p) for p in (out_dir, responsive_dir) if p is not None]
            print(f"Done! Screenshots saved to {', '.join(saved_targets)}")
        finally:
            await client.close()


def _run_demo_hass(config_dir: str, iso_timestamp: str) -> int:
    """Boot Home Assistant in-process under a ticking fixed wall-clock anchor."""
    try:
        import time_machine
    except ImportError:
        print(
            "ERROR: time-machine is required for deterministic screenshots. "
            "Install via: uv pip install "
            "--python .venv-screenshots/bin/python time-machine",
            file=sys.stderr,
        )
        return 1

    try:
        from homeassistant import config_entries as ha_config_entries
        from homeassistant.__main__ import main as ha_main
    except ImportError:
        print(
            f"ERROR: homeassistant is not installed in {sys.executable}",
            file=sys.stderr,
        )
        return 1

    # Shorten Home Assistant's 30 s debounced entity-registry auto-reload so enabling
    # optional entities triggers one immediate reload instead of firing mid-capture.
    if hasattr(ha_config_entries, "RELOAD_AFTER_UPDATE_DELAY"):
        setattr(ha_config_entries, "RELOAD_AFTER_UPDATE_DELAY", 0.2)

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
    try:
        preset = get_fixture_preset(args.fixture)
        out_dir, responsive_dir = _validate_output_paths(
            fixture=preset.name,
            out_dir_arg=args.out_dir,
            responsive_dir_arg=args.responsive_dir,
            responsive_only=args.responsive_only,
        )
        if args.breakpoints is not None and responsive_dir is None:
            raise ValueError("--breakpoints requires --responsive-dir <dir>")
        if args.responsive_only and args.only:
            raise ValueError("--responsive-only cannot be combined with --only")
        breakpoints = _resolve_breakpoints(args.breakpoints)
        selected = set() if args.responsive_only else _resolve_selected_shots(args.only)
    except ValueError as err:
        print(f"ERROR: {err}", file=sys.stderr)
        return 2

    if args.optimize_only:
        t0 = time.perf_counter()
        if out_dir is not None:
            _optimize_screenshots(out_dir, lossless=lossless)
        if responsive_dir is not None and responsive_dir != out_dir:
            _optimize_screenshots(responsive_dir, lossless=lossless)
        print(f"Optimize-only finished in {time.perf_counter() - t0:.2f}s")
        return 0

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
        asyncio.run(
            _run_demo_session(
                demo_dir=demo_dir,
                selected=selected,
                themes=themes,
                lossless=lossless,
                responsive_dir=responsive_dir,
                t_total_start=t_total_start,
                preset=preset,
                out_dir=out_dir,
                breakpoints=breakpoints,
            )
        )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
