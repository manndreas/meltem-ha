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
"""

from __future__ import annotations

import argparse
import io
import subprocess
import sys
from dataclasses import dataclass
from pathlib import Path

from PIL import Image

REPO_ROOT = Path(__file__).resolve().parents[1]
DOCS_IMAGES_DIR = REPO_ROOT / "docs" / "images"
BRAND_SVG_DIR = DOCS_IMAGES_DIR / "brand"
HA_BRAND_DIR = REPO_ROOT / "custom_components" / "meltem_ventilation" / "brand"

# Frameless banner geometry (exact outer bounds [0, 1048] x [0, 192], zero outer padding).
BANNER_W = 1048
BANNER_H = 192
BANNER_PNG_BASE_SCALE = 2.0  # 2096x384 Retina PNG at --scale 1.0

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


@dataclass(frozen=True)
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


def render_svg_to_image(
    svg: str,
    width: int | None = None,
    height: int | None = None,
) -> Image.Image:
    """Rasterize an SVG string to an RGBA Pillow image via ``rsvg-convert``."""
    cmd = ["rsvg-convert", "-f", "png"]
    if width is not None:
        cmd.extend(["-w", str(width)])
    if height is not None:
        cmd.extend(["-h", str(height)])
    proc = subprocess.run(cmd, input=svg.encode("utf-8"), capture_output=True, check=True)
    return Image.open(io.BytesIO(proc.stdout)).convert("RGBA")


def assert_zero_padding(im: Image.Image, label: str) -> None:
    """Verify the rendered RGBA image touches all four outer edges with no transparent border."""
    bbox = im.getbbox()
    expected = (0, 0, im.width, im.height)
    if bbox != expected:
        msg = f"{label} has unexpected transparent margin: bbox={bbox}, expected={expected}"
        raise RuntimeError(msg)


def build_turbine_inner(prefix: str = "mm") -> str:
    """Build the full-bleed Sculpted Satin Triad turbine icon (exact 0..256 space).

    Three 120-degree aerodynamic fan blades around a machined center hub inside a
    dark obsidian-slate squircle:
      - Sky-Cyan: fresh supply airflow
      - Warm Amber: warm room extract airflow
      - Cool Teal: outdoor intake / heat-recovery stream
    """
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
    <g transform="rotate(0 128 128)">
      <path d="{BLADE_PATH}" fill="url(#{prefix}-c1)" stroke="url(#{prefix}-hi)" stroke-width="1.2"/>
      <path d="{BLADE_FACET_PATH}" fill="#FFFFFF" fill-opacity="0.11"/>
      <path d="{BLADE_SHEEN_PATH}" fill="none" stroke="#FFFFFF" stroke-opacity="0.38" stroke-width="3.0" stroke-linecap="round"/>
    </g>
    <g transform="rotate(120 128 128)">
      <path d="{BLADE_PATH}" fill="url(#{prefix}-c2)" stroke="url(#{prefix}-hi)" stroke-width="1.2"/>
      <path d="{BLADE_FACET_PATH}" fill="#FFFFFF" fill-opacity="0.10"/>
      <path d="{BLADE_SHEEN_PATH}" fill="none" stroke="#FFFFFF" stroke-opacity="0.34" stroke-width="3.0" stroke-linecap="round"/>
    </g>
    <g transform="rotate(240 128 128)">
      <path d="{BLADE_PATH}" fill="url(#{prefix}-c3)" stroke="url(#{prefix}-hi)" stroke-width="1.2"/>
      <path d="{BLADE_FACET_PATH}" fill="#FFFFFF" fill-opacity="0.11"/>
      <path d="{BLADE_SHEEN_PATH}" fill="none" stroke="#FFFFFF" stroke-opacity="0.36" stroke-width="3.0" stroke-linecap="round"/>
    </g>
  </g>
  <circle cx="128" cy="128" r="30" fill="#0D131A"/>
  <circle cx="128" cy="128" r="24" fill="url(#{prefix}-hub)" stroke="#E2F1FA" stroke-opacity="0.42" stroke-width="2.2"/>
  <circle cx="128" cy="128" r="10" fill="#E2F1FA" fill-opacity="0.96"/>"""


def build_icon_svg(size: int = 512) -> str:
    """Build standalone editable SVG for the Meltem Modbus turbine icon."""
    inner = build_turbine_inner("mm-icon")
    return (
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{size}" height="{size}" '
        'viewBox="0 0 256 256" role="img" aria-label="Meltem Modbus icon">\n'
        f"{inner}\n"
        "</svg>\n"
    )


def build_bento_tiles(pid: str, palette: BannerPalette) -> str:
    """Build the 2x2 visual-first HVAC Bento tiles flush to the top, right, and bottom edges.

    Each tile uses an inset stroke (``x=0.6, y=0.6, width=w-1.2, height=h-1.2``) so its
    rendered outer stroke sits strictly on ``[0, TILE_W] x [0, TILE_H]`` without overhang.
    """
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
    <text x="32" y="26.5" font-family="{SANS_FONT}" font-weight="600" font-size="15.5" letter-spacing="-0.2" fill="{palette.tile_title}">Airflow</text>
    <text x="{w - 14}" y="25.5" text-anchor="end" font-family="{MONO_FONT}" font-size="10.5" fill="{palette.tile_unit}">m³/h</text>
    <line x1="14" y1="76" x2="{w - 14}" y2="76" stroke="{palette.grid_line}" stroke-width="1.2"/>
    <path d="M 16 68 L 52 68 L 52 54 L 96 54 L 96 46 L 122 46 L 122 57 L 161 57 L 161 76 L 16 76 Z" fill="url(#{pid}-af)"/>
    <path d="M 16 68 L 52 68 L 52 54 L 96 54 L 96 46 L 122 46 L 122 57 L 161 57" fill="none" stroke="#38BDF8" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M 16 68 L 52 68 L 52 57 L 96 57 L 96 49 L 122 49 L 122 57 L 161 57" fill="none" stroke="#F59E0B" stroke-opacity="0.72" stroke-width="1.4" stroke-dasharray="3 3" stroke-linecap="round" stroke-linejoin="round"/>
    <circle cx="161" cy="57" r="3.2" fill="#38BDF8"/>
  </g>
  <g transform="translate({x1}, {y0})">
    {tile_rect}
    <rect x="15.5" y="16.5" width="9" height="9" rx="2.2" transform="rotate(45 20 21)" fill="#F59E0B"/>
    <text x="32" y="26.5" font-family="{SANS_FONT}" font-weight="600" font-size="15.5" letter-spacing="-0.2" fill="{palette.tile_title}">Heat Recovery</text>
    <text x="{w - 14}" y="25.5" text-anchor="end" font-family="{MONO_FONT}" font-size="10.5" fill="{palette.tile_unit}">%</text>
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
    <text x="32" y="26.5" font-family="{SANS_FONT}" font-weight="600" font-size="15.5" letter-spacing="-0.2" fill="{palette.tile_title}">Sensor Curves</text>
    <text x="{w - 14}" y="25.5" text-anchor="end" font-family="{MONO_FONT}" font-size="10.5" fill="{palette.tile_unit}">CO₂</text>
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
    <text x="32" y="26.5" font-family="{SANS_FONT}" font-weight="600" font-size="15.5" letter-spacing="-0.2" fill="{palette.tile_title}">Cross-Vent</text>
    <text x="{w - 14}" y="25.5" text-anchor="end" font-family="{MONO_FONT}" font-size="10.5" fill="{palette.tile_unit}">BAL</text>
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


def generate_all(scale: float = 1.0) -> None:
    """Write all SVG source files and rasterize all brand/banner PNG assets."""
    if sys.platform != "darwin":
        print(
            "WARNING: generate_brand_assets.py targets macOS 'Avenir Next' and 'Menlo' "
            "font metrics; fallback fonts on this platform may shift banner text spacing.",
            file=sys.stderr,
        )
    BRAND_SVG_DIR.mkdir(parents=True, exist_ok=True)
    HA_BRAND_DIR.mkdir(parents=True, exist_ok=True)

    # 1. Standalone full-bleed Sculpted Satin Triad icon SVG + Home Assistant 256/512 PNGs
    icon_svg = build_icon_svg(512)
    icon_svg_path = BRAND_SVG_DIR / "logo-icon.svg"
    icon_svg_path.write_text(icon_svg, encoding="utf-8")
    print(f"Wrote {icon_svg_path.relative_to(REPO_ROOT)}")

    im_256 = render_svg_to_image(icon_svg, width=256, height=256)
    im_512 = render_svg_to_image(icon_svg, width=512, height=512)
    assert_zero_padding(im_256, "icon.png")
    assert_zero_padding(im_512, "icon@2x.png")
    for name, im in (
        ("icon.png", im_256),
        ("icon@2x.png", im_512),
        ("logo.png", im_256),
        ("logo@2x.png", im_512),
    ):
        out_path = HA_BRAND_DIR / name
        im.save(out_path, format="PNG", optimize=True)
        print(f"Wrote {out_path.relative_to(REPO_ROOT)} ({im.size[0]}x{im.size[1]}, RGBA)")

    # 2. Frameless Light & Dark README banners — exact zero-padding SVG viewBox + Retina PNGs
    png_w = int(round(BANNER_W * BANNER_PNG_BASE_SCALE * scale))
    png_h = int(round(BANNER_H * BANNER_PNG_BASE_SCALE * scale))

    for stem, is_dark in (
        ("logo-banner", False),
        ("logo-banner-dark", True),
    ):
        banner_svg = build_banner_svg(dark=is_dark)
        svg_path = BRAND_SVG_DIR / f"{stem}.svg"
        svg_path.write_text(banner_svg, encoding="utf-8")
        print(f"Wrote {svg_path.relative_to(REPO_ROOT)}")

        png_1x = render_svg_to_image(banner_svg, width=BANNER_W, height=BANNER_H)
        assert_zero_padding(png_1x, f"{stem}.svg (1x)")

        png_im = render_svg_to_image(banner_svg, width=png_w, height=png_h)
        assert_zero_padding(png_im, f"{stem}.png")
        png_path = DOCS_IMAGES_DIR / f"{stem}.png"
        png_im.save(png_path, format="PNG", optimize=True)
        print(f"Wrote {png_path.relative_to(REPO_ROOT)} ({png_im.size[0]}x{png_im.size[1]}, RGBA)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate Meltem Modbus brand SVGs and PNGs.")
    parser.add_argument(
        "--scale",
        type=float,
        default=1.0,
        help="Banner PNG export multiplier (default: 1.0 -> 2096x384 Retina; e.g. 2.0 for 4K).",
    )
    args = parser.parse_args()
    generate_all(scale=args.scale)


if __name__ == "__main__":
    main()
