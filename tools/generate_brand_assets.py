"""Generate Meltem Modbus brand SVGs and PNGs from parametric vector source.

Writes editable SVG sources to ``docs/images/brand/``, Retina frameless banners
to ``docs/images/logo-banner*.png``, and Home Assistant local brand icons to
``custom_components/meltem_ventilation/brand/``.

Design system (original artwork — no official Meltem trademark elements):
    - Icon: Sculpted Satin Triad (full-bleed 0..256 obsidian-slate squircle with
      three 120-degree aerodynamic turbine blades representing Supply, Heat Recovery,
      and Extract airflow — zero transparent margin).
    - Banner: Frameless Native Fach-Bento (transparent background, exact 1048x192
      geometry matching KrautControl, Avenir Next Unified 600/600 wordmark, and
      2x2 visual-first HVAC physics tiles — zero transparent padding on all edges).

Requires ``rsvg-convert`` (librsvg) on ``PATH`` and Pillow.

Font note:
    Banner wordmark and subtitle rendering rely on macOS ``Avenir Next`` and ``Menlo``
    font metrics. Running on non-macOS systems falls back to system sans-serif/monospace
    fonts, which may slightly alter kerning.

Usage:
    .venv/bin/python tools/generate_brand_assets.py
    .venv/bin/python tools/generate_brand_assets.py --scale 2  # 2x larger PNG export
    .venv/bin/python tools/generate_brand_assets.py --check
    .venv/bin/python tools/generate_brand_assets.py --check --svg-only
"""

from __future__ import annotations

import argparse
import io
import math
import os
import re
import subprocess
import sys
import tempfile
import xml.etree.ElementTree as ET
from collections.abc import Sequence
from dataclasses import dataclass
from pathlib import Path
from typing import Final

from PIL import Image, UnidentifiedImageError

REPO_ROOT = Path(__file__).resolve().parents[1]
DOCS_IMAGES_DIR = REPO_ROOT / "docs" / "images"
BRAND_SVG_DIR = DOCS_IMAGES_DIR / "brand"
HA_BRAND_DIR = REPO_ROOT / "custom_components" / "meltem_ventilation" / "brand"

# Frameless banner geometry (exact outer bounds [0, 1048] x [0, 192], zero outer padding).
BANNER_W = 1048
BANNER_H = 192
BANNER_PNG_BASE_SCALE = 2.0  # 2096x384 Retina PNG at --scale 1.0
MAX_BANNER_SCALE: Final = 8.0  # 16768x3072 ceiling (below Pillow's decompression bomb limit)

ICON_SIZE_IN_BANNER = 150.0
ICON_Y_IN_BANNER = (BANNER_H - ICON_SIZE_IN_BANNER) / 2.0  # 21.0
WORDMARK_X = 188.0

TILE_W = 180
TILE_H = 90
TILE_GAP = 12
BENTO_X0 = BANNER_W - (2 * TILE_W + TILE_GAP)  # 676
BENTO_Y0 = 0

SANS_FONT = "Avenir Next, -apple-system, 'Segoe UI', system-ui, sans-serif"
MONO_FONT = "Menlo, ui-monospace, SFMono-Regular, monospace"

_EXIT_NOT_FOUND: Final = 127
_RSVG_TIMEOUT_SECONDS: Final = 30.0
_SVG_NS: Final = "http://www.w3.org/2000/svg"
_SVG_ID_PREFIX_RE: Final = re.compile(r"^[A-Za-z_][A-Za-z0-9_.-]*$")
_SVG_URL_REF_RE: Final = re.compile(r"url\(#([^)]+)\)")

# Sculpted aerodynamic turbine blade (120-degree canonical blade in 0..256 icon space).
BLADE_PATH = (
    "M 116 105 "
    "C 103 77, 108 38, 140 34 "
    "C 178 30, 212 61, 212 98 "
    "C 212 115, 200 124, 186 120 "
    "C 170 115, 160 105, 144 104 "
    "C 132 103, 123 108, 116 105 Z"
)

BLADE_FACET_PATH = (
    "M 116 105 C 103 77, 108 38, 140 34 C 178 30, 212 61, 212 98 C 192 78, 158 76, 116 105 Z"
)

BLADE_SHEEN_PATH = "M 124 53 C 147 43, 182 52, 198 79"

# (rotation_deg, gradient_suffix, facet_opacity, sheen_opacity)
_BLADE_SPECS: Final[tuple[tuple[int, str, str, str], ...]] = (
    (0, "c1", "0.11", "0.38"),
    (120, "c2", "0.10", "0.34"),
    (240, "c3", "0.11", "0.36"),
)

# Home Assistant local brand icon targets: (filename, square_px)
_HA_ICON_SPECS: Final[tuple[tuple[str, int], ...]] = (
    ("icon.png", 256),
    ("icon@2x.png", 512),
    ("logo.png", 256),
    ("logo@2x.png", 512),
)

_BANNER_VARIANTS: Final[tuple[tuple[str, bool], ...]] = (
    ("logo-banner", False),
    ("logo-banner-dark", True),
)


class _CommandError(RuntimeError):
    """Error raised when invoking ``rsvg-convert`` fails."""

    def __init__(self, message: str, *, returncode: int = 1) -> None:
        super().__init__(message)
        self.returncode = returncode


@dataclass(frozen=True, slots=True)
class BannerPalette:
    """Color tokens for Light or Dark frameless banner rendering."""

    ink: str
    accent: str
    subtitle: str
    kicker: str
    tile_bg: str
    tile_border: str
    tile_title: str
    tile_unit: str
    grid_line: str


@dataclass(frozen=True, slots=True)
class GeneratedAsset:
    """One generated brand SVG or PNG artifact ready to write or verify."""

    path: Path
    data: bytes
    detail: str | None = None


LIGHT_PALETTE = BannerPalette(
    ink="#0F1923",
    accent="#0284C7",
    subtitle="#4C6277",
    kicker="#5B7287",
    tile_bg="#F6FAFD",
    tile_border="#D2E0EC",
    tile_title="#101B26",
    tile_unit="#5E748A",
    grid_line="#DFEAEF",
)

DARK_PALETTE = BannerPalette(
    ink="#F1F6FA",
    accent="#38BDF8",
    subtitle="#8A9FB4",
    kicker="#7890A6",
    tile_bg="#131922",
    tile_border="#243142",
    tile_title="#EAF2FA",
    tile_unit="#73889E",
    grid_line="#1F2B3A",
)


def _validate_positive_int(value: int, *, label: str) -> int:
    if isinstance(value, bool) or not isinstance(value, int) or value < 1:
        raise ValueError(f"{label} must be a positive integer, got {value!r}")
    return value


def _validate_svg_id_prefix(prefix: str, *, label: str) -> str:
    if not isinstance(prefix, str) or not _SVG_ID_PREFIX_RE.fullmatch(prefix):
        raise ValueError(f"{label} must be a valid SVG id prefix, got {prefix!r}")
    return prefix


def banner_png_dimensions(scale: float) -> tuple[int, int]:
    """Validate banner export ``scale`` and return target ``(width, height)`` in pixels."""
    if (
        isinstance(scale, bool)
        or not isinstance(scale, (int, float))
        or not math.isfinite(scale)
        or scale <= 0
        or scale > MAX_BANNER_SCALE
    ):
        raise ValueError(
            f"scale must be a finite number in (0, {MAX_BANNER_SCALE:g}], got {scale!r}"
        )
    png_w = round(BANNER_W * BANNER_PNG_BASE_SCALE * scale)
    png_h = round(BANNER_H * BANNER_PNG_BASE_SCALE * scale)
    if png_w < 1 or png_h < 1:
        raise ValueError(f"scale {scale!r} produces empty banner dimensions ({png_w}x{png_h})")
    return png_w, png_h


def parse_scale(raw: str) -> float:
    """Parse and validate a ``--scale`` CLI argument."""
    if not isinstance(raw, str):
        raise argparse.ArgumentTypeError(f"invalid scale value: {raw!r}")
    try:
        scale = float(raw.strip())
    except ValueError as exc:
        raise argparse.ArgumentTypeError(f"invalid scale value {raw!r}: expected a number") from exc
    try:
        banner_png_dimensions(scale)
    except ValueError as exc:
        raise argparse.ArgumentTypeError(str(exc)) from exc
    return scale


def validate_svg(svg: str, label: str) -> None:
    """Verify an SVG document is well-formed XML with unique IDs and resolved ``url(#...)`` refs."""
    try:
        root = ET.fromstring(svg)
    except ET.ParseError as exc:
        raise ValueError(f"{label} is not valid SVG XML: {exc}") from exc
    if root.tag != f"{{{_SVG_NS}}}svg":
        raise ValueError(f"{label} has unexpected root element {root.tag!r}")

    seen_ids: set[str] = set()
    referenced_ids: set[str] = set()
    for elem in root.iter():
        elem_id = elem.attrib.get("id")
        if elem_id is not None:
            if elem_id in seen_ids:
                raise ValueError(f"{label} contains duplicate SVG id {elem_id!r}")
            seen_ids.add(elem_id)
        for value in elem.attrib.values():
            referenced_ids.update(_SVG_URL_REF_RE.findall(value))

    missing_refs = sorted(referenced_ids - seen_ids)
    if missing_refs:
        raise ValueError(f"{label} references undefined SVG id(s): {', '.join(missing_refs)}")


def render_svg_to_image(
    svg: str,
    width: int | None = None,
    height: int | None = None,
    *,
    timeout: float = _RSVG_TIMEOUT_SECONDS,
) -> Image.Image:
    """Rasterize an SVG string to an RGBA Pillow image via ``rsvg-convert``."""
    cmd = ["rsvg-convert", "-f", "png"]
    if width is not None:
        cmd.extend(["-w", str(_validate_positive_int(width, label="width"))])
    if height is not None:
        cmd.extend(["-h", str(_validate_positive_int(height, label="height"))])
    if (
        isinstance(timeout, bool)
        or not isinstance(timeout, (int, float))
        or not math.isfinite(timeout)
        or timeout <= 0
    ):
        raise ValueError(f"timeout must be a positive finite number, got {timeout!r}")

    try:
        proc = subprocess.run(
            cmd,
            input=svg.encode("utf-8"),
            capture_output=True,
            check=False,
            timeout=timeout,
        )
    except FileNotFoundError as exc:
        raise _CommandError(
            "Required command 'rsvg-convert' not found on PATH; "
            "install librsvg (e.g. 'brew install librsvg' or 'apt install librsvg2-bin').",
            returncode=_EXIT_NOT_FOUND,
        ) from exc
    except subprocess.TimeoutExpired as exc:
        raise _CommandError(f"rsvg-convert timed out after {timeout:g}s") from exc
    except OSError as exc:
        raise _CommandError(f"Failed to execute rsvg-convert: {exc}") from exc

    if proc.returncode != 0:
        stderr = proc.stderr.decode("utf-8", errors="replace").strip()
        detail = f": {stderr}" if stderr else ""
        raise _CommandError(f"rsvg-convert failed with exit code {proc.returncode}{detail}")
    if not proc.stdout:
        raise RuntimeError("rsvg-convert produced empty PNG output")

    try:
        with Image.open(io.BytesIO(proc.stdout)) as raw:
            image = raw.convert("RGBA")
    except (UnidentifiedImageError, Image.DecompressionBombError, OSError, ValueError) as exc:
        raise RuntimeError(f"Failed to decode PNG output from rsvg-convert: {exc}") from exc

    if (width is not None and image.width != width) or (
        height is not None and image.height != height
    ):
        actual = f"{image.width}x{image.height}"
        expected = f"{width or '*'}x{height or '*'}"
        image.close()
        raise RuntimeError(f"rsvg-convert produced {actual} image, expected {expected}")
    return image


def assert_zero_padding(im: Image.Image, label: str) -> None:
    """Verify the rendered RGBA image touches all four outer edges with no transparent border."""
    if im.mode != "RGBA":
        raise ValueError(f"{label} must be RGBA, got {im.mode!r}")
    bbox = im.getbbox(alpha_only=True)
    expected = (0, 0, im.width, im.height)
    if bbox != expected:
        msg = f"{label} has unexpected transparent margin: bbox={bbox}, expected={expected}"
        raise RuntimeError(msg)


def _encode_png(im: Image.Image) -> bytes:
    """Encode an RGBA Pillow image to deterministic optimized PNG bytes."""
    buf = io.BytesIO()
    im.save(buf, format="PNG", optimize=True)
    return buf.getvalue()


def _display_path(path: Path) -> str:
    """Format ``path`` relative to ``REPO_ROOT`` when inside the repository."""
    try:
        return path.relative_to(REPO_ROOT).as_posix()
    except ValueError:
        return str(path)


def _write_bytes_atomic(path: Path, data: bytes) -> None:
    """Atomically write ``data`` to ``path`` via a sibling temp file, cleaning up on failure."""
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp_path: Path | None = None
    try:
        with tempfile.NamedTemporaryFile(
            mode="wb",
            prefix=f".{path.name}.",
            suffix=".tmp",
            dir=path.parent,
            delete=False,
        ) as handle:
            tmp_path = Path(handle.name)
            handle.write(data)
        os.chmod(tmp_path, 0o644)
        os.replace(tmp_path, path)
        tmp_path = None
    finally:
        if tmp_path is not None:
            tmp_path.unlink(missing_ok=True)


def build_turbine_inner(prefix: str = "mm") -> str:
    """Build the full-bleed Sculpted Satin Triad turbine icon (exact 0..256 space).

    Three 120-degree aerodynamic fan blades around a machined center hub inside a
    dark obsidian-slate squircle:
      - Sky-Cyan: fresh supply airflow
      - Warm Amber: warm room extract airflow
      - Cool Teal: outdoor intake / heat-recovery stream
    """
    _validate_svg_id_prefix(prefix, label="prefix")
    blades_svg = "\n".join(
        f"""    <g transform="rotate({angle} 128 128)">
      <path d="{BLADE_PATH}" fill="url(#{prefix}-{grad})" stroke="url(#{prefix}-hi)" stroke-width="1.2"/>
      <path d="{BLADE_FACET_PATH}" fill="#FFFFFF" fill-opacity="{facet_opacity}"/>
      <path d="{BLADE_SHEEN_PATH}" fill="none" stroke="#FFFFFF" stroke-opacity="{sheen_opacity}" stroke-width="3.0" stroke-linecap="round"/>
    </g>"""
        for angle, grad, facet_opacity, sheen_opacity in _BLADE_SPECS
    )
    return f"""  <defs>
    <linearGradient id="{prefix}-bg" x1="15%" y1="0%" x2="85%" y2="100%">
      <stop offset="0%" stop-color="#141C24"/>
      <stop offset="55%" stop-color="#0D131A"/>
      <stop offset="100%" stop-color="#080B10"/>
    </linearGradient>
    <radialGradient id="{prefix}-ga" cx="30%" cy="28%" r="44%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.16"/>
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="{prefix}-gb" cx="72%" cy="72%" r="44%">
      <stop offset="0%" stop-color="#F59E0B" stop-opacity="0.14"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="{prefix}-rim" x1="20%" y1="0%" x2="80%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.28"/>
      <stop offset="35%" stop-color="#38BDF8" stop-opacity="0.24"/>
      <stop offset="72%" stop-color="#273645" stop-opacity="0.34"/>
      <stop offset="100%" stop-color="#F59E0B" stop-opacity="0.24"/>
    </linearGradient>
    <linearGradient id="{prefix}-hi" x1="0%" y1="0%" x2="100%" y2="100%">
      <stop offset="0%" stop-color="#FFFFFF" stop-opacity="0.46"/>
      <stop offset="48%" stop-color="#FFFFFF" stop-opacity="0.06"/>
      <stop offset="100%" stop-color="#000000" stop-opacity="0.22"/>
    </linearGradient>
    <linearGradient id="{prefix}-hub" x1="15%" y1="10%" x2="85%" y2="90%">
      <stop offset="0%" stop-color="#2B3B4C"/>
      <stop offset="55%" stop-color="#15202B"/>
      <stop offset="100%" stop-color="#0B1118"/>
    </linearGradient>
    <linearGradient id="{prefix}-c1" x1="15%" y1="5%" x2="85%" y2="95%">
      <stop offset="0%" stop-color="#BAE6FD"/>
      <stop offset="44%" stop-color="#38BDF8"/>
      <stop offset="100%" stop-color="#0284C7"/>
    </linearGradient>
    <linearGradient id="{prefix}-c2" x1="15%" y1="5%" x2="85%" y2="95%">
      <stop offset="0%" stop-color="#FDE68A"/>
      <stop offset="44%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#D97706"/>
    </linearGradient>
    <linearGradient id="{prefix}-c3" x1="15%" y1="5%" x2="85%" y2="95%">
      <stop offset="0%" stop-color="#99F6E4"/>
      <stop offset="44%" stop-color="#2DD4BF"/>
      <stop offset="100%" stop-color="#0D9488"/>
    </linearGradient>
  </defs>
  <rect x="0" y="0" width="256" height="256" rx="60" fill="url(#{prefix}-bg)"/>
  <rect x="0" y="0" width="256" height="256" rx="60" fill="url(#{prefix}-ga)"/>
  <rect x="0" y="0" width="256" height="256" rx="60" fill="url(#{prefix}-gb)"/>
  <rect x="5.5" y="5.5" width="245" height="245" rx="54.5" fill="none" stroke="#FFFFFF" stroke-opacity="0.045" stroke-width="1.1"/>
  <rect x="0.9" y="0.9" width="254.2" height="254.2" rx="59.1" fill="none" stroke="url(#{prefix}-rim)" stroke-width="1.8"/>
  <circle cx="128" cy="128" r="101" fill="none" stroke="#FFFFFF" stroke-opacity="0.075" stroke-width="1.6"/>
  <g transform="rotate(-14 128 128)">
{blades_svg}
  </g>
  <circle cx="128" cy="128" r="30" fill="#0D131A"/>
  <circle cx="128" cy="128" r="24" fill="url(#{prefix}-hub)" stroke="#E2F1FA" stroke-opacity="0.42" stroke-width="2.2"/>
  <circle cx="128" cy="128" r="10" fill="#E2F1FA" fill-opacity="0.96"/>"""


def build_icon_svg(size: int = 512) -> str:
    """Build standalone editable SVG for the Meltem Modbus turbine icon."""
    _validate_positive_int(size, label="size")
    inner = build_turbine_inner("mm-icon")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        'viewBox="0 0 256 256" role="img" aria-label="Meltem Modbus icon">\n'
        f"{inner}\n"
        "</svg>\n"
    )


def _tile_header(title: str, unit: str, palette: BannerPalette) -> str:
    """Render shared Bento tile title and right-aligned unit label elements."""
    return (
        f'<text x="32" y="26.5" font-family="{SANS_FONT}" font-weight="600" '
        f'font-size="15.5" letter-spacing="-0.2" fill="{palette.tile_title}">{title}</text>\n'
        f'    <text x="{TILE_W - 14}" y="25.5" text-anchor="end" font-family="{MONO_FONT}" '
        f'font-size="10.5" fill="{palette.tile_unit}">{unit}</text>'
    )


def build_bento_tiles(pid: str, palette: BannerPalette) -> str:
    """Build the 2x2 visual-first HVAC Bento tiles flush to the top, right, and bottom edges.

    Each tile uses an inset stroke (``x=0.6, y=0.6, width=w-1.2, height=h-1.2``) so its
    rendered outer stroke sits strictly on ``[0, TILE_W] x [0, TILE_H]`` without overhang.
    """
    _validate_svg_id_prefix(pid, label="pid")
    x0 = BENTO_X0
    x1 = BENTO_X0 + TILE_W + TILE_GAP
    y0 = BENTO_Y0
    y1 = BENTO_Y0 + TILE_H + TILE_GAP
    w = TILE_W
    h = TILE_H

    tile_rect = (
        f'<rect x="0.6" y="0.6" width="{w - 1.2:.1f}" height="{h - 1.2:.1f}" '
        f'rx="13.4" fill="{palette.tile_bg}" stroke="{palette.tile_border}" stroke-width="1.2"/>'
    )

    return f"""  <defs>
    <linearGradient id="{pid}-af" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#38BDF8" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#38BDF8" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="{pid}-sc" x1="50%" y1="0%" x2="50%" y2="100%">
      <stop offset="0%" stop-color="#818CF8" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="#818CF8" stop-opacity="0"/>
    </linearGradient>
    <linearGradient id="{pid}-hx1" x1="18" y1="47" x2="{w - 18}" y2="75" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#2DD4BF"/>
      <stop offset="100%" stop-color="#38BDF8"/>
    </linearGradient>
    <linearGradient id="{pid}-hx2" x1="{w - 18}" y1="47" x2="18" y2="75" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#F59E0B"/>
      <stop offset="100%" stop-color="#64748B"/>
    </linearGradient>
  </defs>
  <g transform="translate({x0}, {y0})">
    {tile_rect}
    <path d="M 14 21 C 14 17.7, 16.7 15, 20 15 C 23.3 15, 26 17.7, 26 21 V 25.6 C 26 26.4, 25.4 27, 24.6 27 H 20 C 16.7 27, 14 24.3, 14 21 Z" fill="#38BDF8"/>
    {_tile_header("Airflow", "m³/h", palette)}
    <line x1="14" y1="76" x2="{w - 14}" y2="76" stroke="{palette.grid_line}" stroke-width="1.2"/>
    <path d="M 16 68 L 52 68 L 52 54 L 96 54 L 96 46 L 122 46 L 122 57 L 161 57 L 161 76 L 16 76 Z" fill="url(#{pid}-af)"/>
    <path d="M 16 68 L 52 68 L 52 54 L 96 54 L 96 46 L 122 46 L 122 57 L 161 57" fill="none" stroke="#38BDF8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M 16 68 L 52 68 L 52 57 L 96 57 L 96 49 L 122 49 L 122 57 L 161 57" fill="none" stroke="#F59E0B" stroke-opacity="0.72" stroke-width="1.4" stroke-dasharray="3 3" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="161" cy="57" r="3.2" fill="#38BDF8"/>
  </g>
  <g transform="translate({x1}, {y0})">
    {tile_rect}
    <rect x="15.5" y="16.5" width="9" height="9" rx="2.2" transform="rotate(45 20 21)" fill="#F59E0B"/>
    {_tile_header("Heat Recovery", "%", palette)}
    <rect x="76" y="49" width="28" height="24" rx="6" fill="#2DD4BF" fill-opacity="0.12" stroke="#2DD4BF" stroke-opacity="0.45" stroke-width="1.2"/>
    <path d="M 162 47 C 132 47, 114 56, 90 61 C 66 66, 48 75, 18 75" fill="none" stroke="url(#{pid}-hx2)" stroke-width="2.2" stroke-linecap="round"/>
    <path d="M 18 47 C 48 47, 66 56, 90 61 C 114 66, 132 75, 162 75" fill="none" stroke="url(#{pid}-hx1)" stroke-width="2.2" stroke-linecap="round"/>
    <circle cx="18" cy="47" r="2.7" fill="#2DD4BF"/>
    <circle cx="162" cy="47" r="2.7" fill="#F59E0B"/>
    <circle cx="18" cy="75" r="2.7" fill="#64748B"/>
    <circle cx="162" cy="75" r="3.0" fill="#38BDF8"/>
  </g>
  <g transform="translate({x0}, {y1})">
    {tile_rect}
    <circle cx="20" cy="21" r="5.6" fill="#818CF8"/>
    {_tile_header("Sensor Curves", "CO₂", palette)}
    <line x1="14" y1="76" x2="{w - 14}" y2="76" stroke="{palette.grid_line}" stroke-width="1.2"/>
    <rect x="52" y="45" width="70" height="31" rx="2" fill="#818CF8" fill-opacity="0.09"/>
    <path d="M 16 70 L 52 70 L 122 47 L 161 47 L 161 76 L 16 76 Z" fill="url(#{pid}-sc)"/>
    <path d="M 16 70 L 52 70 L 122 47 L 161 47" fill="none" stroke="#818CF8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="88" cy="58.2" r="3.3" fill="#A5B4FC" stroke="{palette.tile_bg}" stroke-width="1.3"/>
  </g>
  <g transform="translate({x1}, {y1})">
    {tile_rect}
    <rect x="14" y="16" width="12" height="4.4" rx="2.2" fill="#2DD4BF"/>
    <rect x="14" y="21.6" width="12" height="4.4" rx="2.2" fill="#34D399"/>
    {_tile_header("Cross-Vent", "BAL", palette)}
    <line x1="90" y1="43" x2="90" y2="79" stroke="#34D399" stroke-opacity="0.55" stroke-width="1.4" stroke-dasharray="2.5 2.5"/>
    <rect x="18" y="46" width="144" height="7" rx="3.5" fill="{palette.grid_line}"/>
    <rect x="36" y="46" width="54" height="7" rx="3.5" fill="#38BDF8" fill-opacity="0.9"/>
    <rect x="90" y="46" width="44" height="7" rx="3.5" fill="#F59E0B" fill-opacity="0.88"/>
    <rect x="18" y="58" width="144" height="7" rx="3.5" fill="{palette.grid_line}"/>
    <rect x="52" y="58" width="38" height="7" rx="3.5" fill="#38BDF8" fill-opacity="0.72"/>
    <rect x="90" y="58" width="48" height="7" rx="3.5" fill="#F59E0B" fill-opacity="0.72"/>
    <rect x="18" y="70" width="144" height="6" rx="3" fill="{palette.grid_line}"/>
    <rect x="64" y="70" width="52" height="6" rx="3" fill="#34D399" fill-opacity="0.32"/>
    <circle cx="90" cy="73" r="3.4" fill="#34D399"/>
  </g>"""


def build_banner_svg(*, dark: bool) -> str:
    """Build editable SVG for the zero-padding frameless Meltem Modbus banner."""
    palette = DARK_PALETTE if dark else LIGHT_PALETTE
    pid = f"mm-{'d' if dark else 'l'}"
    icon_scale = ICON_SIZE_IN_BANNER / 256.0
    icon_inner = build_turbine_inner(f"{pid}-ico")
    tiles_svg = build_bento_tiles(pid, palette)

    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{BANNER_W}" height="{BANNER_H}" '
        f'viewBox="0 0 {BANNER_W} {BANNER_H}" role="img" aria-label="Meltem Modbus banner">\n'
        f'  <g transform="translate(0, {ICON_Y_IN_BANNER:.1f}) scale({icon_scale:.6f})">\n'
        f"{icon_inner}\n"
        "  </g>\n"
        f'  <text x="{WORDMARK_X:.1f}" y="46" font-family="{MONO_FONT}" font-weight="700" '
        f'font-size="11" letter-spacing="1.5" fill="{palette.kicker}">HOME ASSISTANT INTEGRATION</text>\n'
        f'  <text x="{WORDMARK_X - 4:.1f}" y="113" font-family="{SANS_FONT}" font-weight="600" '
        f'font-size="62" letter-spacing="-1.5"><tspan fill="{palette.ink}">Meltem</tspan>'
        f'<tspan dx="10" fill="{palette.accent}">Modbus</tspan></text>\n'
        f'  <text x="{WORDMARK_X - 2:.1f}" y="151" font-family="{SANS_FONT}" font-weight="500" '
        f'font-size="17" fill="{palette.subtitle}">Local M-WRG airflow, heat recovery, and cross-ventilation.</text>\n'
        f"{tiles_svg}\n"
        "</svg>\n"
    )


def _resolve_output_dirs(
    *,
    docs_images_dir: Path | None,
    brand_svg_dir: Path | None,
    ha_brand_dir: Path | None,
) -> tuple[Path, Path, Path]:
    resolved_docs = DOCS_IMAGES_DIR if docs_images_dir is None else docs_images_dir
    if brand_svg_dir is not None:
        resolved_svgs = brand_svg_dir
    elif docs_images_dir is not None:
        resolved_svgs = resolved_docs / "brand"
    else:
        resolved_svgs = BRAND_SVG_DIR
    resolved_ha = HA_BRAND_DIR if ha_brand_dir is None else ha_brand_dir
    return resolved_docs, resolved_svgs, resolved_ha


def _render_icon_pngs(icon_svg: str, ha_brand_dir: Path) -> list[GeneratedAsset]:
    """Rasterize unique Home Assistant icon sizes once and reuse encoded bytes across aliases."""
    encoded_by_size: dict[int, bytes] = {}
    for size in sorted({spec_size for _, spec_size in _HA_ICON_SPECS}):
        label = "icon.png" if size == 256 else f"icon@{size // 256}x.png"
        with render_svg_to_image(icon_svg, width=size, height=size) as im:
            assert_zero_padding(im, label)
            encoded_by_size[size] = _encode_png(im)

    return [
        GeneratedAsset(
            path=ha_brand_dir / filename,
            data=encoded_by_size[size],
            detail=f"{size}x{size}, RGBA",
        )
        for filename, size in _HA_ICON_SPECS
    ]


def _render_banner_png(stem: str, banner_svg: str, png_w: int, png_h: int) -> bytes:
    """Validate 1x zero-padding geometry and rasterize the banner PNG at ``(png_w, png_h)``."""
    with render_svg_to_image(banner_svg, width=BANNER_W, height=BANNER_H) as png_1x:
        assert_zero_padding(png_1x, f"{stem}.svg (1x)")
        if (png_w, png_h) == (BANNER_W, BANNER_H):
            return _encode_png(png_1x)

    with render_svg_to_image(banner_svg, width=png_w, height=png_h) as png_im:
        assert_zero_padding(png_im, f"{stem}.png")
        return _encode_png(png_im)


def render_all_assets(
    scale: float = 1.0,
    *,
    docs_images_dir: Path | None = None,
    brand_svg_dir: Path | None = None,
    ha_brand_dir: Path | None = None,
    svg_only: bool = False,
) -> tuple[GeneratedAsset, ...]:
    """Build, validate, and optionally rasterize all brand assets in memory."""
    png_w, png_h = banner_png_dimensions(scale)
    resolved_docs, resolved_svgs, resolved_ha = _resolve_output_dirs(
        docs_images_dir=docs_images_dir,
        brand_svg_dir=brand_svg_dir,
        ha_brand_dir=ha_brand_dir,
    )

    if not svg_only and sys.platform != "darwin":
        print(
            "WARNING: generate_brand_assets.py targets macOS 'Avenir Next' and 'Menlo' "
            "font metrics; fallback fonts on this platform may shift banner text spacing.",
            file=sys.stderr,
        )

    assets: list[GeneratedAsset] = []

    # 1. Standalone full-bleed Sculpted Satin Triad icon SVG + Home Assistant 256/512 PNGs
    icon_svg = build_icon_svg(512)
    validate_svg(icon_svg, "logo-icon.svg")
    assets.append(
        GeneratedAsset(path=resolved_svgs / "logo-icon.svg", data=icon_svg.encode("utf-8"))
    )
    if not svg_only:
        assets.extend(_render_icon_pngs(icon_svg, resolved_ha))

    # 2. Frameless Light & Dark README banners — exact zero-padding SVG viewBox + Retina PNGs
    for stem, is_dark in _BANNER_VARIANTS:
        banner_svg = build_banner_svg(dark=is_dark)
        validate_svg(banner_svg, f"{stem}.svg")
        assets.append(
            GeneratedAsset(path=resolved_svgs / f"{stem}.svg", data=banner_svg.encode("utf-8"))
        )
        if not svg_only:
            banner_png = _render_banner_png(stem, banner_svg, png_w, png_h)
            assets.append(
                GeneratedAsset(
                    path=resolved_docs / f"{stem}.png",
                    data=banner_png,
                    detail=f"{png_w}x{png_h}, RGBA",
                )
            )

    return tuple(assets)


def check_assets(
    scale: float = 1.0,
    *,
    docs_images_dir: Path | None = None,
    brand_svg_dir: Path | None = None,
    ha_brand_dir: Path | None = None,
    svg_only: bool = False,
) -> list[Path]:
    """Return paths of generated brand assets that are missing or out of sync on disk."""
    assets = render_all_assets(
        scale=scale,
        docs_images_dir=docs_images_dir,
        brand_svg_dir=brand_svg_dir,
        ha_brand_dir=ha_brand_dir,
        svg_only=svg_only,
    )
    return [
        asset.path
        for asset in assets
        if not asset.path.is_file() or asset.path.read_bytes() != asset.data
    ]


def generate_all(
    scale: float = 1.0,
    *,
    docs_images_dir: Path | None = None,
    brand_svg_dir: Path | None = None,
    ha_brand_dir: Path | None = None,
    svg_only: bool = False,
) -> tuple[Path, ...]:
    """Write SVG source files and rasterize brand/banner PNG assets atomically."""
    assets = render_all_assets(
        scale=scale,
        docs_images_dir=docs_images_dir,
        brand_svg_dir=brand_svg_dir,
        ha_brand_dir=ha_brand_dir,
        svg_only=svg_only,
    )
    written: list[Path] = []
    for asset in assets:
        _write_bytes_atomic(asset.path, asset.data)
        suffix = f" ({asset.detail})" if asset.detail else ""
        print(f"Wrote {_display_path(asset.path)}{suffix}")
        written.append(asset.path)
    return tuple(written)


def main(argv: Sequence[str] | None = None) -> int:
    """CLI entrypoint for generating or verifying brand assets."""
    parser = argparse.ArgumentParser(description="Generate Meltem Modbus brand SVGs and PNGs.")
    parser.add_argument(
        "--scale",
        type=parse_scale,
        default=1.0,
        help=(
            f"Banner PNG export multiplier in (0, {MAX_BANNER_SCALE:g}] "
            "(default: 1.0 -> 2096x384 Retina; e.g. 2.0 for 4K)."
        ),
    )
    parser.add_argument(
        "--check",
        action="store_true",
        help="Verify generated brand assets are in sync without modifying any files.",
    )
    parser.add_argument(
        "--svg-only",
        action="store_true",
        help="Generate or check only editable SVG sources (skips rsvg-convert PNG rasterization).",
    )
    args = parser.parse_args(argv)
    try:
        if args.check:
            stale = check_assets(scale=args.scale, svg_only=args.svg_only)
            if stale:
                for path in stale:
                    print(f"ERROR: {_display_path(path)} is out of sync.", file=sys.stderr)
                print("Run `make brand-assets` to regenerate.", file=sys.stderr)
                return 1
            scope = "SVG" if args.svg_only else "brand"
            print(f"OK: all {scope} assets are in sync.")
            return 0
        generate_all(scale=args.scale, svg_only=args.svg_only)
    except _CommandError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return exc.returncode
    except (OSError, RuntimeError, ValueError) as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
