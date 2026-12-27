# UI & UX Style Guide

This guide defines the visual, interaction, layout, RTL, accessibility, Lit
lifecycle, Modbus-safety, backend-parity, and bilingual (`en` / `de`) copy
standards for all Meltem Modbus Lovelace cards (`frontend/src/cards/`), shared
UI components (`frontend/src/components/`), and Python dashboard builders
(`custom_components/meltem_ventilation/frontend/`).

---

## 1. Core Philosophy: Home Assistant First

Meltem Modbus cards must feel like **first-party Home Assistant components** —
never like a foreign embedded dashboard.

- **Inherit the active HA theme:** Always build on Home Assistant's CSS custom
  properties (`--ha-card-background`, `--ha-font-size-*`, `--primary-text-color`,
  `--secondary-text-color`, `--divider-color`, `--primary-color`,
  `--warning-color`, `--error-color`, `--info-color`, `--success-color`) via
  `MV_TOKENS` in [tokens.ts](../../frontend/src/styles/tokens.ts).
- **Respect HA layout contracts:** Wrap every card in `<ha-card>`, expose
  accurate `getCardSize()` and `getGridOptions()`
  (`{ columns: "full", rows: "auto" }` by default so standalone cards fill 100%
  of both `column_span: 1` 12-column and `column_span: 2` 24-column HA Sections
  grids, or `{ columns: 6, min_columns: 6, rows: "auto" }` for
  `meltem-room-card` in `layout: "tile"` so two tiles sit cleanly side by side),
  and let HA's Sections view manage outer margins and section headings.
- **Native drill-down & standalone safety:** Prefer Home Assistant's native
  `hass-more-info` dialog (`dispatchMoreInfo()`) over inventing duplicate
  history or entity dialogs. Keep relative `room-*` subview links opt-in
  (`room_navigation_enabled: true`, enabled automatically on the built-in
  Meltem sidebar dashboard) and fall back to `dispatchMoreInfo()` on standalone
  user dashboards so clicks never route to dead paths.
- **Calm normal state, unmistakable exceptions:** Normal balanced ventilation
  should look quiet and airy like native HA tile cards; device errors, offline
  units, frost protection, write issues, and due filters must stand out
  immediately at the top of the card.

---

## 2. Design Tokens, Shared Primitives & Surface Architecture

Every Lit card MUST include `MV_TOKENS` as the first entry in
`static override styles = [MV_TOKENS, ...]` and reuse shared style sheets and
chrome helpers instead of copy-pasting diverging card-local CSS. When a pattern
is shared by two or more cards, promote it into
[tokens.ts](../../frontend/src/styles/tokens.ts) or
[chrome.ts](../../frontend/src/cards/chrome.ts).

| Token / Primitive | Source | Purpose |
| --- | --- | --- |
| `--mv-font-xs` .. `--mv-font-l` | `MV_TOKENS` | HA-native type scale with a `>= 12px` readability floor |
| `--mv-card-title-size` | `MV_TOKENS` | Card header title (`var(--ha-font-size-l, 1rem)`) |
| `--mv-lh-tight` / `--mv-lh-normal` | `MV_TOKENS` | Condensed (`1.28`) for headings/pills, normal (`1.45`) for body copy |
| `--mv-radius-s` / `-m` / `-pill` | `MV_TOKENS` | Consistent radii (`6px`, `10px`, `999px`) |
| `--mv-surface-card` / `--mv-surface-subtle` | `MV_TOKENS` | Card surface & softly blended chip/tile fill |
| `--mv-divider` / `--mv-border-strong` | `MV_TOKENS` | Hairline separators & stronger interactive control borders (`84%` `--mv-divider` mixed with `--primary-text-color`) |
| `--mv-hover-bg` / `--mv-focus-ring` | `MV_TOKENS` | Unified hover tint & WCAG 2.1 SC 1.4.11 `:focus-visible` outline (`2px solid var(--mv-primary-accent)`) |
| `--mv-warn-accent` | `MV_TOKENS` | WCAG 2.1 AA amber warning icon/accent (`64%` `--warning-color` mixed with `--primary-text-color`) |
| `--mv-primary-accent` / `--mv-primary-ink` / `--mv-primary-fill` | `MV_TOKENS` | WCAG 2.1 AA primary tokens: icons (`68%`) and hover/link text (`60%`) mixed toward `--primary-text-color`, plus filled CTA background (`74%` primary mixed with `#000`) |
| `--mv-subtle-muted` | `MV_TOKENS` | WCAG 2.1 AA muted copy (`70%` `--secondary-text-color` mixed with `--primary-text-color`) over subtle and tinted surfaces |
| `--mv-*-accent` (`supply`, `extract`, `outdoor`, `exhaust`, `recovery`, `co2`, `voc`) | `MV_TOKENS` | WCAG 2.1 AA graphical/icon/stroke mixes (`>= 3.0:1` on both Light & Dark card and subtle surfaces) |
| `--mv-dur-fast` / `-normal` / `-slow` / `-enter` & `--mv-ease-standard` / `-out` | `MV_TOKENS` | Shared motion timing (`120ms`, `160ms`, `220ms`, `180ms`) and easing curves for consistent transitions and panel reveals |
| `MV_CARD_CHROME_STYLES` | `tokens.ts` | Standard `<ha-card>` shell, optional header bar (`.mv-card-header`), utilities (`.mv-stack`, `.mv-drill-icon`, `.mv-live-region.is-empty`), pulsing skeleton, pending write pulse (`.mv-pending-pulse` + `.is-paused`), confirmed write enter animation (`.mv-confirm-enter`), empty states, and error-with-retry/dismissible error box (`.mv-error-box`, `.mv-sr-only` lives in `MV_TOKENS`) |
| `MV_FAN_ICON_STYLES` | `tokens.ts` | Quantized airflow-proportional fan icon rotation (`.mv-fan-rotor`, `.is-spinning`, `.is-paused`) without `will-change` and with `prefers-reduced-motion` guard |
| `MV_STATUS_TONE_STYLES` | `tokens.ts` | Shared `3px` start status accent strip (`ha-card::before`) using WCAG 2.1 SC 1.4.11 `.tone-*` accents (`--mv-supply-accent`, `--mv-warn-accent`, `--error-color`, `--secondary-text-color`; suppressed on `.tone-green` and `.is-chrome-state`) |
| `MV_BUTTON_STYLES` | `tokens.ts` | HA-native buttons: `.mv-btn-primary` (single CTA), `.mv-btn-tonal`, `.mv-btn-secondary` (incl. `a.mv-btn-secondary`), `.mv-icon-btn` |
| `MV_SEGMENTED_STYLES` | `tokens.ts` | Recessed segmented tab/filter track (`.mv-segmented` / `.mv-seg-btn`) for metric, range, and mode switchers |
| `MV_SELECT_STYLES` | `climate-chart-styles.ts` | Touch-friendly `40px` `<select>` dropdowns (`.mv-select`) with RTL chevron mirroring |
| `.mv-divider-list` / `.mv-divider-item` | `cross-vent-styles.ts` | Flat divider-separated rows — no box-in-box border soup |
| `MV_BORDERED_LIST_STYLES` | `tokens.ts` | Rounded bordered list container and rows (`.mv-bordered-list` / `.mv-bordered-row`) |
| `MV_DISCLOSURE_STYLES` | `tokens.ts` | Collapsible accordion/disclosure container, trigger button, rotating chevron (`.mv-disclosure-chevron` + `.is-open`), and animated reveal body (`.mv-disclosure-body` via `mv-panel-in`) |
| `MV_ALERT_STYLES` | `tokens.ts` | Persistent alert-row stacks (`.mv-alert-stack`, `.mv-alert-stack.is-empty`) and polymorphic alert rows (`.mv-alert-row`, `button.mv-alert-row`, `.sev-error`/`.sev-warning`/`.sev-info`, `.mv-alert-row-*`) |
| `MV_CONFIRM_BAR_STYLES` | `tokens.ts` | Shared inline confirmation bar (`.mv-confirm-bar` with `mv-panel-in` reveal + `.is-warn` / `.is-danger`, `.mv-confirm-actions`) |
| `MV_CHIP_STYLES` | `tokens.ts` | Shared status/metadata pills (`.mv-chip`, `.mv-chip.is-compact`, `.mv-chip.is-muted`, `.mv-chip-truncate`, interactive `button.mv-chip`, semantic `.is-ok`/`.is-warn`/`.is-error`/`.is-info`/`.is-subtle`) |
| `MV_KPI_TILE_STYLES` | `tokens.ts` | Shared responsive KPI grid & polymorphic tile primitives (`.mv-kpi-grid`, `.mv-kpi-tile` + `button.mv-kpi-tile` + `.is-warn`/`.is-error`, `.mv-kpi-val`) |
| `MV_CROSS_BANNER_STYLES` | `tokens.ts` | Shared active cross-ventilation status banner (`.mv-cross-banner`, `.mv-cross-banner-info`, `.mv-cross-banner-text`, `.mv-cross-banner-title`, `.mv-cross-banner-flow`) |
| `MV_EXTERNAL_LINK_STYLES` | `tokens.ts` | Shared external link primitive (`.mv-ext-link`, `.mv-ext-link-icon`) with WCAG 2.1 AA rest/hover contrast, `>= 24×24px` target floor, `:focus-visible` ring, RTL icon mirroring, and reduced-motion guard |
| `MV_HOUSE_FLOW_STYLES` / `renderHouseFlowSvg()` | `cards/house_flow/` | Pure-geometry architectural house cross-section SVG (zero `<text>` nodes; crisp overlaid HTML readouts for `>= 12px` legibility, WCAG 2.1 AA contrast, and upright RTL mirroring), quantized flow motion via `shared/flow_motion.ts`, kept outside `tokens.ts` so unrelated card chunks stay untouched |
| `renderCardChromeState()` / `renderCardHeader()` / `renderAlertRow()` / `renderEntityChip()` / `renderExternalLink()` / `renderFanIcon()` / `renderDismissibleErrorBox()` / `renderCardSkeleton()` / `renderErrorBox()` / `renderPostLoadErrorBanner()` / `renderEmptyState()` / `chipToneClass()` / `alertSeverityIcon()` | `chrome.ts` | Shared resilient card chrome, header, alert-row, polymorphic chip, validated external-link, and spinning fan-icon templates and tone/icon helpers |

### `ha-card` Baseline & Elevation

```css
ha-card {
  display: block;
  box-sizing: border-box;
  container-type: inline-size;
  position: relative;
  /* Required whenever <mv-tooltip> or floating popovers are inside the card. */
  overflow: visible;
  padding: 14px 16px;
  color: var(--primary-text-color, #212121);
  background: var(--mv-surface-card);
}
```

`MV_TOKENS` elevates `:host(:hover), :host(:focus-within), :host(:has(mv-tooltip[data-open]))`
to `z-index: 20` so open `<mv-tooltip>` bubbles and dropdown menus never clip
underneath neighboring cards in Home Assistant's Sections grid — including on
touch devices where hover is absent.

### Polymorphic Reset, Unified Chips & Optical Pill Centering

- **Reset `<button>` UA metrics on polymorphic tiles & chips:** Whenever a
  shared class (`.mv-kpi-tile`, `.mv-chip`, `.mv-metric-item`) renders as
  `<button>` when backed by an entity and `<div>`/`<span>` otherwise,
  explicitly set `margin: 0`, `font-size`, `line-height`, `min-height`,
  `justify-content`, and `align-items` on the base class so browser `<button>`
  defaults (`line-height: normal`, vertical centering, UA margins) never shift
  sibling baselines or pill heights.
- **Unified chip primitives:** Build status, filter, profile, and compact
  badges on `.mv-chip` / `.mv-chip.is-compact` (with `.mv-chip-truncate` for
  ellipsized labels) instead of re-declaring card-local bespoke pill CSS. Keep
  every template class covered by the static CSS parity guard in
  [css_parity.test.ts](../../frontend/tests/css_parity.test.ts).
- **Optical vertical centering for Roboto pills & buttons:** `Roboto` at `12px`
  has ~`1px` more font-box space below the baseline than above capital letters
  (`fontAscent = 11px`, `capHeight = 9px`, `fontDescent = 3px`), so
  mathematically symmetric padding looks bottom-heavy (especially on `1×` DPR
  and `2×` Retina screens). Counter this with a `+1px` top / `-1px` bottom
  integer optical padding shift (a `2px` top-minus-bottom delta = exact `1px`
  downward content-box shift, avoiding `0.5px` subpixel rounding loss:
  `4px 9px 2px` on `.mv-chip`, `3px 8px 1px` on `.mv-chip.is-compact`,
  `5px 10px 3px` on `.mv-seg-btn`, `6px 12px 4px` on `.mv-btn-secondary`,
  `7px 14px 5px` on `.mv-btn-tonal`, `7px 15px 5px` on `.mv-btn-primary`)
  paired with `transform: translateY(-1px)` on constrained `<ha-icon>` boxes
  (`display: inline-flex; align-items: center; justify-content: center; width: var(--mdc-icon-size); height: var(--mdc-icon-size); line-height: 1`).
  When a card needs narrower or wider horizontal padding on a shared pill or
  button primitive, override **`padding-inline`** only — never shorthand
  `padding:` — so the shared optical `padding-block` is never accidentally
  reset to symmetric values. Constrain `.mv-drill-icon` to the same exact
  `inline-flex` box so chevrons and `mdi:open-in-new` glyphs align
  deterministically with neighboring text.

---

## 3. Color, Contrast & Theming (Light & Dark Mode)

Every card MUST be verified mathematically and visually in **both** Home
Assistant Light Mode (`#ffffff` card, `#f0f0f0` subtle, `#ffa600` warning,
`#db4437` error) and Dark Mode (`#1c1c1c` card, `#282828` subtle).

### Contrast Rules (WCAG 2.1 AA)

- **Body, label, and chip text:** `>= 4.5:1` contrast against its rendered
  background in both themes.
- **Icons, borders, switch tracks, and graphical indicators:** `>= 3.0:1`
  contrast in both themes (e.g.,
  `color-mix(in srgb, var(--primary-text-color) 54%, var(--mv-surface-card))`
  for inactive switch tracks).
- **Separate semantic color from readable text:** Keep numeric KPI values,
  status titles, and alert copy in `var(--primary-text-color)` and convey
  semantics via a colored `<ha-icon>`, dot, `3px` start border, and `10–14%`
  `color-mix()` tint — never color primary values or labels with low-contrast
  accents (`--primary-color`, `--mv-supply-color`, `--mv-extract-color`,
  `--mv-recovery-color`, `--success-color`,
  `--warning-color`, `--error-color`) on light surfaces.
- **Never use raw `--primary-color` (`#03a9f4`), `--warning-color` (`#ffa600`),
  or `--disabled-text-color` (`#bdbdbd`) on Light cards:**
  - HA's default `--primary-color` (`#03a9f4`) yields only **2.63:1** on `#fff`
    — failing both text (`>= 4.5:1`) and UI icon (`>= 3.0:1`) thresholds. Always
    use `var(--mv-primary-ink)` (`60%` primary mixed with `--primary-text-color`,
    `>= 4.7:1` Light / `>= 6.9:1` Dark) for hover/link text,
    `var(--mv-primary-accent)` (`68%` primary mixed with `--primary-text-color`,
    `>= 4.2:1` Light / `>= 7.3:1` Dark across card and subtle surfaces) for
    icons and `--mv-focus-ring`, and `var(--mv-primary-fill)` (`74%` primary
    mixed with `#000`, `>= 4.5:1` with white text and `>= 3.0:1` vs Light & Dark
    card surfaces) for filled `.mv-btn-primary` CTAs.
  - HA's default `--warning-color` (`#ffa600`) fails AA on white cards; use
    `var(--mv-warn-accent)` for amber icons, borders, and warning stripes and
    `var(--primary-text-color)` for alert/chip copy.
  - Use the paired WCAG 2.1 AA graphical/icon mix tokens (`--mv-supply-accent`,
    `--mv-extract-accent`, `--mv-outdoor-accent`, `--mv-exhaust-accent`,
    `--mv-recovery-accent`, `--mv-co2-accent`, `--mv-voc-accent`) for icons,
    strokes, dots, and borders rather than raw `--mv-*-color` tokens; frame
    bright markers over multi-colored regions with a contrasting hairline.
- **Never dim readable text with container `opacity < 1` or place raw
  `--secondary-text-color` over `--mv-surface-subtle`:**
  - Avoid applying `opacity: 0.7` to idle cards or schematic nodes containing
    text (desaturate only surface, border, or icon chrome instead).
  - Raw `--secondary-text-color` over HA's `#f0f0f0` secondary background sits
    at only **4.22:1** in Light mode (`< 4.5:1`) and leaves almost no headroom
    over `--mv-surface-subtle` or tinted chip/alert fills. Use
    `var(--mv-subtle-muted)` (`70%` `--secondary-text-color` / `30%`
    `--primary-text-color`, `>= 6.0:1` in both themes) for muted chips,
    captions, and detail copy over subtle or tinted surfaces.
- **Calm visual hierarchy:** Keep `--mv-surface-subtle` softly blended with the
  active card surface so Light and Dark modes feel airy like native Home
  Assistant tile cards. Reserve filled `.mv-btn-primary` for the single primary
  call to action and `.mv-btn-secondary` for secondary controls (avoiding
  permanent `.is-danger` red borders on resting controls such as **All Off**).

### Status Stripes & Visual Halos

- **Status stripe discipline (`ha-card.tone-*`):** Show the `3px` start accent
  bar (`MV_STATUS_TONE_STYLES`) **only** for active special overrides/modes
  (`tone-blue` → `var(--mv-supply-accent)`), warnings/intensive/mismatches
  (`tone-amber` → `var(--mv-warn-accent)`), errors/offline/faults
  (`tone-red` → `var(--error-color, #e53935)`), or genuinely stopped/off
  hardware (`tone-grey` → `var(--secondary-text-color, #727272)`). All four
  active stripes meet WCAG 2.1 SC 1.4.11 (`>= 3.0:1` vs card surface in Light
  and Dark). Use `tone-green` (no visible bar) during normal balanced operation
  and resting idle studio states, and always add `.is-chrome-state` on
  loading/error/empty cards to suppress the bar.
- **Single `3px` start accent bar hierarchy (no parallel stripes):** Never nest
  two `3px` vertical accent bars inside the same card. When `ha-card::before`
  shows an outer `3px` strip, inner alert items use a clean `1px` perimeter
  border + colored icon; cards without `ha-card::before` use
  `border-inline-start: 3px solid var(--mv-alert-icon-color, var(--mv-alert-color))`
  on inner `.mv-alert-row` banners (mapping `.sev-warning` to
  `--mv-warn-accent` and `.sev-info` to `--mv-supply-accent` so stripes stay
  `>= 3.0:1` against both card and tinted row backgrounds).
- **Halo rule for markers over multi-colored visuals:** Any scrub marker,
  cursor, or needle crossing contrasting regions MUST include a contrasting
  border/halo (`var(--mv-surface-card)`) so it stays legible in both themes.

---

## 4. Card Anatomy, 4-Tier Visual Hierarchy & Typography

### 4-Tier Visual Hierarchy

Structure cards consistently from highest to lowest urgency:

1. **Tier 0 — Optional Header (`show_header !== false`):**
   - Both the built-in Meltem dashboard (`dashboard.py`) and standalone cards
     default to `show_header: true` so every card owns its title; users placing
     a card beneath an HA `heading` card can pass `show_header: false`.
   - Start: `<ha-icon>` (`20px`, `var(--mv-primary-accent)`) + card title
     (`--mv-card-title-size`, `font-weight: 600`).
   - End: compact profile/status chip, separated from the body by
     `1px solid var(--mv-divider)`.
2. **Tier 1 — Active Alerts (`0px` when healthy):**
   - Render device errors, gateway or unit unreachable notices, frost
     protection, stale/write issues, and filter-due alerts directly at the top,
     even when `show_header: false`.
3. **Tier 2 — Primary Controls & Status:**
   - Tactile `<mv-airflow-slider>`, quick/sensor mode selectors, primary status
     summary, and honest pending/measured write feedback — without duplicating
     the same live value across adjacent tiers.
4. **Tier 3 — Capability-Gated Telemetry & Visuals:**
   - Omit sections for sensors unsupported by the unit's profile (zero empty
     boxes).
   - Render chart axis labels, timestamps, and callouts as crisp HTML (or
     guaranteed `>= 12px` scaled labels), position axis ticks directly on
     coordinates, and use flat divider lists (`.mv-divider-list`) inside lists to avoid
     box-in-box border soup.
5. **Tier 4 — Interactive Chips & Lightweight Legend:**
   - Separate interactive telemetry/action controls from static legends
     (avoiding chip soup), and match every drawn chart series color with a
     corresponding legend swatch.

### Iconography, Typography & Baseline Discipline

- **100% MDI vector icons (`<ha-icon icon="mdi:...">`):** Never use raw system
  emojis in card UI. Always set `aria-hidden="true"` on decorative icons paired
  with visible text labels.
- **Standard icon sizes:** Card header `20px`; primary status/alert `17–18px`;
  chip/inline control `14–15px`; drill-down affordance (`mdi:open-in-new` /
  `mdi:chevron-right`) `11–12px` (`opacity: 0.78–0.85` at rest; `opacity: 1` +
  `var(--mv-primary-accent)` on hover).
- **Readability floor & tabular digits:** Never render text smaller than `12px`
  (`--mv-font-xs`), including SVG labels after `viewBox` scaling at `360px`
  width (`cssFontSize * scale >= 12`). Apply
  `font-variant-numeric: tabular-nums` to all airflows (`m³/h`), temperatures,
  CO₂, humidity, percentages, and timestamps.
- **2-layer baseline rule for mixed-size text + icons:** Use
  `align-items: baseline` whenever a value and its unit or secondary tag sit
  side by side (`60 %`, `800 ppm`, `40 m³/h`, `Living Room max 100 m³/h`,
  `Bathroom M-WRG-S (-F)`). Never put `align-items: baseline` directly on a
  `min-height` flex container or alongside `<ha-icon>` siblings — CSS Flexbox
  pins baseline items to `flex-start` (top edge), which misaligns centered
  icons and creates excess bottom gap. Always wrap the text spans in an inner
  `inline-flex; align-items: baseline` wrapper centered by an outer
  `align-items: center` container.
- **Flush alignment on clickable inline metrics:** Give clickable inline metric
  buttons negative inline-start margin compensation matching their horizontal
  padding so text stays flush with the card's start content edge.
- **Prose formatting & wrap-safe links:**
  - Emphasize prose words with bold (`<strong>`), never ALL-CAPS (technical
    acronyms such as `HRV`, `CO₂`, `VOC`, `Modbus` and decorative CSS eyebrows
    excepted).
  - Bind trailing words + inline drill icons inside `white-space: nowrap` spans
    when multi-word links can wrap so icons never strand alone on a new line.
- **Locale-aware formatting & concise bilingual microcopy (`en` / `de`):**
  - Use shared cached formatters in
    [shared/format.ts](../../frontend/src/shared/format.ts): `formatDecimal()`,
    `formatSignedDecimal()` (typographic minus `−`, never `−0.0`),
    `formatInteger()`, `formatPercent()` (DIN 5008
    `84,7 %` with non-breaking space `\u00a0` in DE vs. `84.7%` EN),
    `formatAirflow()`, `formatTemperature()`, `formatSignedTemperatureDelta()`,
    and cached `formatDateTime()`.
  - Keep chip and legend labels concise (especially in German) so pills do not
    wrap awkwardly at `360px`; put detailed explanations into `<mv-tooltip>`.

---

## 5. Responsive Layout, Container Queries & RTL

- **360px mobile baseline & critical intermediate widths:** Every card MUST
  render with zero horizontal overflow
  (`haCard.scrollWidth <= haCard.clientWidth + 1`) across `360px` mobile,
  narrow 1-column widths (`412px`, `440px`, `480px`), split-layout edges
  (`840px`/`880px`), and `1280px` desktop, verified in real Chromium via
  `make test-browser`.
- **Container queries (`@container`) & real HA column widths:** Prefer
  `@container` over `@media` viewport queries. In Home Assistant's 3-column
  Sections layout, a standard `column_span: 1` section is **`360px–430px` wide
  even on desktop monitors**, whereas `column_span: 2` sections are
  `~760px–900px` wide. Treat `~380–430px` as the normal 1-column desktop &
  mobile layout, and reserve wide multi-column grids for `@container` widths
  `>= 560px` / `820px`.
  - **Nested container contexts on split layouts:** Whenever a card splits into
    2 columns on wide screens (`>= 820px`, e.g. `unit_settings` curves or
    `system_health` telemetry/diagnostics grids), declare `container-type: inline-size`
    on each column/section so nested KPI and field grids respond to *column*
    width instead of full card width and never get crushed at `840–880px`.
  - **Align `ResizeObserver` with `<ha-card>` content box:** `@container`
    queries measure `<ha-card>`'s content box (excluding horizontal card
    padding, `~32px` narrower than `:host`). Use the shared
    `CardWidthController` ([card_width.ts](../../frontend/src/controllers/card_width.ts))
    so any JS breakpoint paired with CSS `@container` observes `<ha-card>`
    directly via `contentBoxSize?.[0]?.inlineSize ?? contentRect.width` — never
    `:host` — and seeds initial width in `hostConnected()` (`clientWidth - 32px`)
    rather than mutating reactive state synchronously inside `updated()`.
- **RTL (`dir="rtl"`) completeness:**
  - Default to CSS logical properties (`inset-inline-start`, `padding-inline`,
    `margin-inline-start`, `border-inline-start`, `text-align: start`).
  - Explicitly mirror any physical `transform: translateX(...)`,
    background-positioned chevron (`.mv-select`), directional icons
    (`mdi:chevron-right`), slider ticks/markers, switch thumbs, or directional
    arrows/schematics under `:host(:dir(rtl))`.

---

## 6. Interactivity, Tooltips, WAI-ARIA & Motion

### Interactive Controls, Forms & Confirmation Bars

- **Buttons (`MV_BUTTON_STYLES`):** Use `.mv-btn-primary` (single CTA),
  `.mv-btn-tonal`, `.mv-btn-secondary` (`>= 32px`), and `.mv-icon-btn`. Set
  `aria-busy="true"` during in-flight actions.
- **Inline confirmation bars (`MV_CONFIRM_BAR_STYLES`):** Guard destructive or
  high-impact actions (**All Off**, **Reset counters**) with an inline
  confirmation bar (`role="region"` or `role="alertdialog"`, `Escape` cancels
  via `EscapeController`, focus moves cleanly and restores on close) — never
  browser `window.confirm()`.
- **Segmented tabs & selects (`MV_SEGMENTED_STYLES` + `MV_SELECT_STYLES`):**
  Use `.mv-segmented` / `.mv-seg-btn` (`aria-selected` / `aria-pressed`) and
  `40px` `.mv-select`.
- **Form inputs & switches:**
  - On `<input type="number">`, always guard `el.value.trim() === ""` before
    `Number(...)` (in JavaScript `Number("") === 0`), snapping empty or
    non-finite values back to the persisted setting.
  - Custom CSS toggle switches (`role="switch"`) must meet WCAG 1.4.11
    (`>= 3.0:1`) in both **off** and **on** states across Light and Dark themes.

### Tooltips (`<mv-tooltip>`) & Hitboxes (WCAG 2.5.8)

- Keep `overflow: visible` on `ha-card` so popovers never clip. `<mv-tooltip>`
  auto-clamps horizontally, flips top/bottom, elevates `:host([data-open])`,
  and dismisses on `Escape`, `Tab`, or outside tap.
- Never nest `<mv-tooltip>` inside a `<button>` — mount it as a sibling (or
  positioned sibling inside a tile wrapper) with a contextual `label` (never
  generic `"Info"`).
- Maintain a touch/pointer hit area of `>= 24×24px` (prefer `>= 28px`, primary
  actions `>= 36px`) on every interactive control — place padding directly
  inside `<button>`, never on a wrapper `<div>` around a `padding: 0` button.
- `<mv-tooltip>` expands its compact trigger circle via `::after { inset: -7px }`
  (`>= 29×29px`). Keep at least `>= 8px` gap between an `<mv-tooltip>` and
  adjacent interactive buttons, avoid negative margins or tight `row-gap` that
  cause halos to collide on wrapped `360px` / `412px` rows, and enforce `0px`
  overlap in Chromium browser tests via `getBoundingClientRect()`.

### Interactive Visualizations & Keyboard Access

- Charts and sliders MUST work across **mouse**, **touch tap/drag**, and
  **keyboard** (`tabindex="0"`, `ArrowLeft`/`ArrowRight`, `Home`/`End`,
  `Escape`/`blur` to clear scrub overlays).
- On wide plots, anchor floating inspection tooltips cleanly inside the plot
  with `max-width: min(236px, calc(100% - 16px))`; on narrow plots (`< 480px`),
  switch to a zero-CLS docked scrub readout (`.mc-scrub-dock`) above the plot
  so inspection values never clip outside narrow cards.
- Expose a dynamic, data-rich `aria-label` on `role="img"` visualizations —
  never just the static card title.

### Semantic HTML5, WAI-ARIA, Live Regions & Focus Hygiene

- **Valid button content & heading hierarchy:** Never nest block `<div>`
  elements or `role="heading"` inside `<button>`, and never put
  `role="listitem"` directly on `<button>`. Render unbacked optional KPI
  tiles/chips as `<div>`/`<span>` rather than `<button disabled>`.
- **Persistent live regions (never `:empty` on Lit):** Lit inserts comment
  markers that prevent CSS `:empty` from matching, and screen readers often
  miss updates when `role="status"` / `role="alert"` mounts at the same instant
  as its text. Keep live-region containers persistently mounted and collapse
  them visually when empty via an `.is-empty` class (`height: 0; overflow: hidden;`
  with compensating negative block-end margin).
- **Clean, non-duplicated accessible names:**
  - Provide `.mv-sr-only` labels for symbolic glyphs (`↑`/`↓`, overloaded
    limits), avoid overriding rich disclosure-button text with a redundant
    `aria-label`, and preserve WCAG 2.5.3 Label-in-Name when scoping repeated
    row/unit controls.
  - Never toggle both a button's visible label and `aria-pressed` simultaneously;
    omit empty `title=""` attributes (pass `nothing`), omit `"— Open details"`
    suffixes on disabled buttons, and set `aria-controls` only while the target
    element is mounted.
- **Focus-ring shorthand & focus return:**
  - `--mv-focus-ring` already expands to `2px solid var(--mv-primary-accent)`
    (meeting WCAG 2.1 SC 1.4.11 `>= 3.0:1` in Light and Dark themes). Always
    write `outline: var(--mv-focus-ring);` — never
    `outline: 2px solid var(--mv-focus-ring);` and never pass
    `var(--mv-focus-ring)` into `box-shadow` (which browsers silently drop).
  - Restore focus deterministically to the triggering control (or a safe
    fallback) whenever an inline confirmation bar, disclosure bar, or
    dismissible alert closes.

### Reduced Motion & Animation Performance

- Use the shared motion tokens from `MV_TOKENS` (`--mv-dur-fast: 120ms`,
  `--mv-dur-normal: 160ms`, `--mv-dur-slow: 220ms`, `--mv-dur-enter: 180ms`,
  `--mv-ease-standard`, `--mv-ease-out`) rather than ad-hoc durations/easings.
- Guard every CSS `transition` and `animation` with
  `@media (prefers-reduced-motion: reduce)` and **match or exceed the animated
  rule's selector specificity** (e.g., `.mv-track-shell.is-pending .mv-fill` or
  `.mv-fan-rotor.is-spinning`, not just `.mv-fill` / `.mv-fan-rotor`).
- Pause continuous animations (such as HRV airstream dashes, the architectural
  house cross-section airflow arrows in `cards/house_flow/`, and the spinning
  room fan icon from `MV_FAN_ICON_STYLES` / `renderFanIcon()`) whenever a card
  is scrolled off-screen or its document tab is hidden using the shared
  `AnimationVisibilityController`
  ([animation_visibility.ts](../../frontend/src/controllers/animation_visibility.ts)),
  avoid `will-change` on idle elements, and quantize dynamic animation durations
  into discrete buckets (`flowAnimationDurationSeconds()` in
  [shared/flow_motion.ts](../../frontend/src/shared/flow_motion.ts)) to prevent
  continuous style churn.

---

## 7. Honest States, Lit Lifecycle & Backend Parity

### Resilient Card Chrome

- **Loading (Skeleton):** Render a subtle, height-matched pulsing skeleton
  (`renderCardSkeleton()`, `aria-busy="true"`, animations disabled under
  `prefers-reduced-motion`) to prevent layout shift (CLS).
- **Empty / Not Found:** Display a calm, helpful message (`renderEmptyState()`).
- **Error Recovery & Refresh Resilience:** Render a `role="alert"` error box
  (`renderErrorBox()`) with an explicit **Retry** button, and use inline
  `renderPostLoadErrorBanner()` when a refresh fails *after* initial load
  without wiping already-rendered telemetry.
- **Unavailable Hardware:** Distinguish `null` (unavailable/unknown) from
  `0 m³/h` (stopped), rely on fresh measured readings unless
  `level_source === "pending"`, and display `Unavailable` / `Nicht verfügbar`
  honestly.

### Card Lifecycle, Sizing, Bundle & Backend Parity

- **Display-only `setConfig()` guards:** Validate and normalize `setConfig()`
  against malformed YAML, reset cleared optional defaults and stale
  drafts/presets, and avoid spamming WebSocket refetches or discarding open
  confirmations when purely visual options change.
- **Async race guards & reconnect/tab-resume hygiene:** Guard in-flight
  commands and WS history fetches with generation/sequence counters against
  target switches and disconnects. Track `_fetchedSeriesKey` vs.
  `_inFlightSeriesKey` (e.g. in `ChartSeriesController`) so
  `disconnectedCallback()` / `hostDisconnected()` cancels stale loading flags
  cleanly and `connectedCallback()` / `hostConnected()` resumes interrupted
  fetches. Gate periodic UI timers to visible timestamps +
  `document.visibilitychange` (via `IntervalController`).
- **Complete fallback watch keys & language resolution:** Implement complete
  `getWatchKey` (`_watchKey()`) entity sets in `WidgetDataController` so
  `callWS`-fallback mode updates live without missing state transitions, and
  resolve UI language via `config.language` →
  `hass.locale?.language || hass.language` → `data.language`.
- **Cold-start `getCardSize()` & Lit-free entrypoint:** Match cold-start
  `getCardSize()` to `CARD_METAS` (`meta.ts`) so lazy chunk load causes zero
  masonry height jump, and keep the eager bundle entrypoint
  (`index.ts` → `lazy_wrappers.ts` → `meta.ts` → `shared/format.ts`) Lit-free.
- **Backend↔Frontend contract parity:**
  - Emit fresh wall-clock `dt_util.utcnow()` for `server_now_utc` and align
    rounded displayed metrics with alert/status classification flags.
  - Query HA Recorder history with `include_start_time_state: true`, project
    the pre-window carry-forward point onto `startMs` so flat curves reach the
    left edge cleanly, and carry forward valid readings to outage start while
    breaking polylines across genuine `unavailable` / `unknown` gaps.

---

## 8. Card UX Review Checklist

Verify every new or redesigned card against this checklist before merging:

1. **HA-native look & unified primitives:** Uses `MV_TOKENS`, HA theme
   variables, shared chip/button/tile primitives (with optical pill padding and
   polymorphic `<button>`/`<div>` resets), `chrome.ts`, and MDI `<ha-icon>`
   only (zero emojis).
2. **Light & Dark WCAG 2.1 AA contrast:** Verified mathematically and visually
   in Light (`#fff`/`#f0f0f0`) and Dark (`#1c1c1c`/`#282828`) (`>= 4.5:1` text,
   `>= 3.0:1` icons/borders/switches/focus rings/status stripes — no raw
   `#03a9f4`/`#ffa600`/`#bdbdbd` or raw `--secondary-text-color` on subtle
   surfaces; reuse `--mv-subtle-muted` and `--mv-*-accent`).
3. **Responsive layout, baselines & RTL:** Zero horizontal overflow at `360px`,
   `412px`, `440px`/`480px`, `840px`/`880px`, and `1280px`; 2-layer baseline
   alignment; nested `@container` + `<ha-card>` `ResizeObserver`
   (`CardWidthController`) alignment; logical CSS properties + `:dir(rtl)`
   mirroring verified.
4. **Top-first urgency & stripe discipline:** Active alerts appear at the top
   without nested `3px` stripes; `.tone-green` and `.is-chrome-state` suppress
   the outer stripe; no metric or badge is duplicated across adjacent tiers.
5. **Modbus safety & backend parity:** Zero extra Modbus reads, disabled-by-default
   on-demand entities stay disabled, release-only slider commits, honest
   write-confirmation states, fresh `server_now_utc`, and Recorder left-edge /
   outage parity.
6. **Drill-down, tooltips & hitboxes:** Entity chips open `more-info` (safe
   fallback on standalone dashboards); `<mv-tooltip>` stays outside `<button>`,
   aligns optically, keeps `overflow: visible` on `ha-card`, and meets
   `>= 24×24px` touch targets with `0px` halo overlap at `360px`/`412px`.
7. **Resilient lifecycle & sizing:** Height-matched skeleton loader, cold-start
   `getCardSize()` matching `meta.ts`, display-only `setConfig()` guards,
   sequence-guarded async actions, `disconnectedCallback()` / `connectedCallback()`
   fetch cleanup & resume, post-load error banner, and Retry recovery.
8. **Accessibility & motion:** Valid HTML5/ARIA (no `<div>` or `role="heading"`
   inside `<button>`), persistent Lit live regions (`.is-empty`), clean
   non-duplicated `aria-label`s, no empty `title=""`, keyboard support, focus
   return, valid `:focus-visible` rings, and selector-matched
   `prefers-reduced-motion: reduce`.
9. **Bilingual copy & formatting (`en` / `de`):** Concise labels in
   `custom_components/meltem_ventilation/locale/{en,de}.json` synced via
   `make i18n-sync`, cached `Intl` formatters, typographic minus, DIN 5008
   German percent spacing, and native `m³/h` units.
10. **Quality gates:** `make check` (`ruff`, `hygiene`, `mypy`, `i18n-check`,
    `js-check` incl. `ws-types-check` and `css_parity.test.ts`, `docs-lint`,
    `pytest`) and `make test-browser` (real Chromium, combined in
    `make check-full`) all pass.

---

## Appendix A: Meltem-Specific Standards, Modbus Safety & Semantic Palette

### Modbus Bus Protection & Write Discipline

- **Never trigger extra Modbus reads** from WebSocket builders or UI hydration.
- **Never auto-enable disabled-by-default on-demand entities** (`gateway_uptime`,
  `gateway_rf_*`, `external_input_*`, `heat_recovery_power`, etc.).
- **Release-only slider commits:** Sliders commit **only on release or keyboard
  change** (`<mv-airflow-slider>` `airflow-commit`) and prefer atomic
  `meltem_ventilation.set_airflow` writes over pairs of separate fan writes.
- **Honest readback & toast phrasing:** Surface write confirmation outcomes
  (`confirmed` / `pending` / `mismatch` / `unconfirmed` / `unverifiable` /
  `failed` / `superseded`) honestly. Never toast "saved" or "started" before
  Modbus readback confirms — toast "sent" on command dispatch.
- **Safe bulk controls:** Filter multi-unit bulk actions (presets, intensive,
  custom airflow) to currently online (`available`) units, disable bulk
  controls when zero units are online, report actual target counts, and require
  inline confirmation for destructive actions (**All Off**, **Reset counters**).

### Native Units

- Always show airflow in `m³/h` (`0..97` for `M-WRG-S`, `0..100` for
  `M-WRG-II`), never raw percentages, and adapt display units (e.g. `°C` / `°F`
  in history charts) when Home Assistant reports them.

### Semantic Accent Palette

| Token | Value / Fallback | Meaning |
| --- | --- | --- |
| `--mv-supply-color` | `var(--info-color, #0288d1)` | Supply air (`Zuluft`) |
| `--mv-extract-color` | `#f57c00` | Extract air (`Abluft`) |
| `--mv-outdoor-color` | `#26a69a` | Outdoor air (`Außenluft`) |
| `--mv-exhaust-color` | `#78909c` | Exhaust air (`Fortluft`) |
| `--mv-recovery-color` | `var(--success-color, #10b981)` | Heat recovery / optimal range |
| `--mv-intensive-color` | `#ef6c00` | Intensive ventilation override |
| `--mv-co2-color` | `#8b5cf6` | CO₂ curve / air-quality series accent |
| `--mv-voc-color` | `#db2777` | VOC curve / air-quality series accent |

Each stream/air-quality base token above (aside from `--mv-intensive-color`)
has a paired WCAG 2.1 AA graphical/icon mix in `MV_TOKENS`
(`--mv-supply-accent`, `--mv-extract-accent`, `--mv-outdoor-accent`,
`--mv-exhaust-accent`, `--mv-recovery-accent`, `--mv-co2-accent`,
`--mv-voc-accent`, all `>= 3.0:1` on both Light and Dark card and subtle
surfaces). Use the `*-accent` token for icons, borders, strokes, and status
stripes, and reserve raw `*-color` tokens for low-opacity `color-mix()` fills.

For multi-room comparison charts (`meltem-climate-chart-card` in `scope: "house"`),
assign each room a deterministic color from the WCAG-checked 8-color
color-blind-friendly series palette and pair rooms beyond the first 4 with
distinct SVG `stroke-dasharray` patterns so curves remain distinguishable
without relying on hue alone.
