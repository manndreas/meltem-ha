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

### Root-Cause First & Single Signal per Card (Offline & Gateway Outage)

When the `M-WRG-GW` gateway loses connectivity (`gateway_connected === false`),
all downstream units become unavailable simultaneously. Cards follow a strict
**Root-Cause First & Single Signal per Card** hierarchy so a gateway outage
never turns a multi-room dashboard into a wall of duplicate red banners:

- **One root-cause alert per view:** The primary overview card
  (`meltem-house-control-card` on Overview, `meltem-system-health-card` on
  System) highlights the gateway disconnect prominently in red and suppresses
  cascading per-unit `unit_offline` and `unit_data_health` alerts while
  retaining real hardware faults.
- **Header status chip vs. `show_header: false` fallback:** Secondary and
  detail cards (`meltem-room-card`, `meltem-heat-recovery-card`,
  `meltem-climate-chart-card`, `meltem-unit-settings-card`,
  `meltem-schedule-card`, `meltem-cross-ventilation-card`,
  `meltem-climate-matrix-card`, `meltem-filter-maintenance-card`,
  `meltem-device-config-hub-card`) communicate offline state through **one**
  compact header status chip (`Gateway offline` / `Unavailable` / `Live
  paused`) and suppress duplicate body alert rows and per-row `Unavailable`
  pills while the header is shown. When `show_header: false`, each card falls
  back to a single inline alert row so standalone headerless placements never
  lose outage feedback.
- **Calm muted secondary cards during gateway disconnect vs. red single-unit
  offline:** When `gateway_connected === false`, secondary overview/detail
  cards (compact/tile room cards below the red House Card, HRV, Climate Chart,
  Unit Settings, Schedule, Filter Maintenance) use calm muted/neutral header
  chips and `off` icon badges (with `—` + `.mv-sr-only` status in readouts),
  whereas primary standalone views (`full` Room card, Cross-Ventilation Studio,
  Climate Matrix, Device Config Hub) display one prominent error header chip.
  When `gateway_connected !== false` and an individual unit is offline, cards
  continue to flag that specific unit in error/warn tone so single-unit RF or
  power loss stands out immediately.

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
| `--mv-font-s` .. `--mv-font-2xl` | `MV_TOKENS` | HA-native 1:1 type scale (`--ha-font-size-s` `12px` .. `--ha-font-size-2xl` `24px`, with a `>= 12px` readability floor; HA `xs=10px` omitted) |
| `--mv-card-title-size` | `MV_TOKENS` | Card header title (`calc(var(--ha-font-size-l, 1rem) + 2px)`, `18px`) |
| `--mv-lh-tight` / `--mv-lh-normal` | `MV_TOKENS` | Condensed (`1.25–1.28`) for headings/pills, normal (`1.45`) for body copy |
| `--mv-radius-s` / `-m` / `-l` / `-card` / `-pill` | `MV_TOKENS` | HA-aligned radii (`--ha-border-radius-md: 8px`, `-lg: 12px`, `-xl: 16px`, `--ha-card-border-radius: 12px`, `-pill: 9999px`) |
| `--mv-space-1` .. `--mv-space-5` | `MV_TOKENS` | Shared `4px`-based spacing ramp (`4px`, `8px`, `12px`, `16px`, `20px`) for padding, stack gaps, and section rhythm |
| `--mv-badge-size` | `MV_TOKENS` | Circular header icon badge diameter (`36px`) housing a `20px` MDI icon |
| `--mv-surface-card` | `MV_TOKENS` | Card surface (`var(--ha-card-background, var(--card-background-color, #fff))`) |
| `--mv-surface-tonal` / `--mv-surface-tonal-hover` | `MV_TOKENS` | Borderless Material 3 tonal surface fills (`6%` and `11%` `--primary-text-color` mixed into `--mv-surface-card`) for inner tiles, panels, chips, and tonal buttons |
| `--mv-surface-recessed` | `MV_TOKENS` | Deeper recessed tonal well (`9%` `--primary-text-color` mixed into `--mv-surface-card`) for slider tracks and segmented-control shells |
| `--mv-state-hover` | `MV_TOKENS` | Subtle transparent hover state layer (`6%` `--primary-text-color`) for borderless title buttons, ghost controls, and menu items |
| `--mv-active-fill` | `MV_TOKENS` | Tinted primary active/selected fill (`15%` `--primary-color` mixed into `--mv-surface-card`, paired with a `>= 3:1` accent/icon) |
| `--mv-tint-*` (`ok`, `warn`, `error`, `info`, `intensive`) | `MV_TOKENS` | Semantic tinted tonal fills (`~15–17%` semantic color mixed into `--mv-surface-card`) for status badges, chips, alerts, and active banners |
| `--mv-fan-color` / `--mv-fan-accent` / `--mv-fan-badge-bg` | `MV_TOKENS` | Theme-hooked active fan tokens derived from `--state-fan-active-color` (fallback `--primary-color`) with WCAG AA accent mix and tinted header badge background |
| `--mv-divider` / `--mv-control-border` | `MV_TOKENS` | Hairline separators (card headers, flat lists) & WCAG 2.2 SC 1.4.11 form-control border (`>= 3.59:1` Light / `4.70:1` Dark) mandatory on `<input>` and `<select>` elements |
| `--mv-focus-ring` | `MV_TOKENS` | Unified WCAG 2.2 SC 1.4.11 / SC 2.4.7 `:focus-visible` outline (`2px solid var(--mv-primary-accent)`) |
| `--mv-shadow-popover` | `MV_TOKENS` | Elevated shadow for floating dropdown menus (`MV_MENU_STYLES`) and popovers |
| `--mv-warn-accent` / `--mv-intensive-accent` | `MV_TOKENS` | WCAG 2.2 AA amber warning (`64%`) and warm intensive (`76%`) accents mixed toward `--primary-text-color` (`>= 3.0:1` on Light & Dark card and tonal surfaces) |
| `--mv-primary-accent` / `--mv-primary-ink` / `--mv-primary-fill` | `MV_TOKENS` | WCAG 2.2 AA primary tokens: icons (`68%`) and hover/link text (`60%`) mixed toward `--primary-text-color`, plus filled CTA background (`74%` primary mixed with `#000`) |
| `--mv-subtle-muted` | `MV_TOKENS` | WCAG 2.2 AA muted copy (`70%` `--secondary-text-color` mixed with `--primary-text-color`) safe over card, `--mv-surface-tonal`, and `--mv-tint-*` surfaces |
| `--mv-*-accent` (`supply`, `extract`, `outdoor`, `exhaust`, `recovery`, `co2`, `voc`) | `MV_TOKENS` | WCAG 2.2 AA graphical/icon/stroke mixes (`>= 3.0:1` on both Light & Dark card and tonal surfaces) |
| `--mv-slider-fill-*` (`balanced`, `supply`, `extract`, `intensive`) | `MV_TOKENS` | Saturated M3 airflow slider fills meeting `>= 3.0:1` vs `--mv-surface-recessed` and `>= 3.0:1` vs the white inside-track indicator |
| `--mv-dur-fast` / `-normal` / `-slow` / `-enter` & `--mv-ease-standard` / `-out` | `MV_TOKENS` | Shared motion timing (`120ms`, `160–180ms`, `220–260ms`, `180ms`) and easing curves for consistent transitions and panel reveals |
| `MV_CARD_CHROME_STYLES` | `styles/tokens-core.ts` (via `tokens.ts`) | Standard `<ha-card>` shell, `.mv-card-header` (with `.mv-icon-badge`, `<h2>`, `.mv-title-btn` inline chevron, and kept hairline divider), utilities (`.mv-stack`, `.mv-truncate`, `.mv-drill-icon`, `.mv-live-region.is-empty`), pulsing skeleton, pending write pulse (`.mv-pending-pulse` + `.is-paused`), confirmed write enter animation (`.mv-confirm-enter`), empty states, and retryable/dismissible error boxes (`.mv-error-box`; `.mv-sr-only` lives in `MV_TOKENS`) |
| `FlowAnimationController` | `controllers/` | WAAPI phase-preserving fan and airstream motion (`updatePlaybackRate()`, `1.2s` ease-out ramp, `< 2.5 Hz` cap, live `prefers-reduced-motion` listener, `AnimationVisibilityController` pause/play) |
| `MV_BUTTON_STYLES` | `styles/tokens-core.ts` | Borderless tonal & HA-native pill buttons: `.mv-btn-primary` (single CTA), `.mv-btn-tonal`, `.mv-btn-secondary` (incl. `a.mv-btn-secondary`), circular `.mv-icon-btn` |
| `MV_MENU_STYLES` | `styles/menu.ts` | Shared accessible Top-Layer Popover dropdown menu primitive (`popover="auto"`, opaque `--mv-surface-overlay`, bounded `max-height` + scroll, zero private `<ha-*>` elements, `--mv-shadow-popover`, keyboard navigation, `>= 36px` / `44px` coarse items) |
| `MV_SEGMENTED_STYLES` | `styles/forms.ts` | Recessed tonal segmented track (`.mv-segmented` / `.mv-seg-btn`) on `--mv-surface-recessed` for metric, range, and role switchers |
| `MV_SELECT_STYLES` | `styles/forms.ts` | Touch-friendly `40px` `<select>` dropdowns (`.mv-select`) retaining `--mv-control-border`, themed `<option>` colors, RTL chevron mirroring, and Forced Colors native-select fallback |
| `MV_DIVIDER_LIST_STYLES` | `styles/tokens-core.ts` | Flat divider-separated rows (`.mv-divider-list` / `.mv-divider-item` with `padding: 10px 0`, `.is-warn`/`.is-error`, own `prefers-reduced-motion` and Forced Colors rules) — no box-in-box border soup |
| `MV_BORDERED_LIST_STYLES` | `styles/tokens-core.ts` | Rounded tonal/hairline list container and rows (`.mv-bordered-list` / `.mv-bordered-row`) |
| `MV_DISCLOSURE_STYLES` | `styles/disclosure.ts` | Collapsible accordion/disclosure container on tonal surface, trigger button, rotating chevron (`.mv-disclosure-chevron` + `.is-open`), and animated reveal body (`.mv-disclosure-body` via `mv-panel-in`) |
| `MV_DIALOG_STYLES` / `MV_DIALOG_SHELL_STYLES` | `styles/dialog.ts` | Shared 3-zone sticky `<dialog>` shell (sticky header, scrollable `100dvh`-bounded body, sticky footer, opaque `--mv-surface-overlay`, `overscroll-behavior: contain`) used by `<mv-pairing-dialog>`, DIN concept, filter guide, and confirmations |
| `MV_ALERT_STYLES` | `styles/tokens-core.ts` | Persistent alert-row stacks (`.mv-alert-stack`, `.mv-alert-stack.is-empty`) and polymorphic Tier-1 alert rows (`.mv-alert-row`, `button.mv-alert-row`, `.sev-error`/`.sev-warning`/`.sev-info`) retaining `3px` `border-inline-start` |
| `MV_CONFIRM_BAR_STYLES` | `styles/tokens-core.ts` | Shared inline confirmation bar (`.mv-confirm-bar` with `mv-panel-in` reveal + `.is-warn` / `.is-danger`, `.mv-confirm-actions`) for single-question in-card confirmations |
| `<mv-pairing-dialog>` | `components/pairing_dialog.ts` | Lazy-loaded code-split native Shadow-DOM `<dialog>` 4-step offline RF pairing wizard (`showModal()`, `dialog[open]`, 3-zone sticky shell, `320px`-safe stepper, `dir="ltr"` code input) |
| `MV_CHIP_STYLES` | `styles/tokens-core.ts` | Shared borderless tonal status/metadata pills (`.mv-chip`, `.mv-chip.is-compact`, `.mv-chip.is-muted`, `.mv-chip-truncate`, interactive `button.mv-chip`, semantic `.is-ok`/`.is-warn`/`.is-error`/`.is-info`/`.is-intensive`/`.is-subtle`) |
| `MV_KPI_TILE_STYLES` | `styles/tokens-core.ts` | Shared responsive KPI grid & polymorphic tonal tile primitives (`.mv-kpi-grid`, `.mv-kpi-tile` + `button.mv-kpi-tile` + `.is-warn`/`.is-error`, `.mv-kpi-val`) |
| `MV_CROSS_BANNER_STYLES` | `styles/tokens-core.ts` | Shared active cross-ventilation status banner (`.mv-cross-banner`, `.mv-cross-banner-info`, `.mv-cross-banner-text`, `.mv-cross-banner-title`, `.mv-cross-banner-flow`) |
| `MV_EXTERNAL_LINK_STYLES` | `styles/tokens-core.ts` | Shared external link primitive (`.mv-ext-link`, `.mv-ext-link-icon`) with WCAG 2.2 AA rest/hover contrast, `>= 24×24px` target floor, `:focus-visible` ring, RTL icon mirroring, and reduced-motion guard |
| `MV_HOUSE_FLOW_STYLES` / `renderHouseFlowSvg()` | `cards/house_flow/` | Pure-geometry architectural house cross-section SVG using MV tokens (zero `<text>` nodes; crisp overlaid HTML readouts for `>= 12px` legibility, WCAG 2.2 AA contrast, and symmetric RTL mirroring), WAAPI flow motion via `FlowAnimationController`, kept outside `styles/` so unrelated card chunks stay untouched |
| `renderCardChromeState()` / `renderCardHeader()` / `renderAlertRow()` / `renderEntityChip()` / `renderExternalLink()` / `renderFanIcon()` / `renderDismissibleErrorBox()` / `renderCardSkeleton()` / `renderErrorBox()` / `renderPostLoadErrorBanner()` / `renderEmptyState()` / `chipToneClass()` / `alertSeverityIcon()` | `chrome.ts` | Shared resilient card chrome, header (with `36px` icon badge + `<h2>`), alert-row, polymorphic chip, validated external-link, and fan-icon templates and tone/icon helpers |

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

### Polymorphic Reset, Unified Chips & Symmetric Pill Centering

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
- **Symmetric pill padding + progressive `text-box` trim (`V7 = a`):** Do
  **not** use the legacy `+1px`/`-1px` asymmetric padding hack or
  `transform: translateY(-1px)` on icons (which shifted text down and icons up
  by `2px` relative to each other and overcorrected non-12px labels). Instead:
  - Use **symmetric `padding-block`** and `align-items: center` across chips,
    pill buttons, segmented controls, and menu triggers.
  - Apply progressive optical cap-to-baseline trimming inside
    `@supports (text-box: trim-both cap alphabetic)` **strictly to
    non-truncated text label `<span>` children** — never on `<ha-icon>` boxes
    and never on truncated `.mv-chip-truncate` (`overflow: hidden;
    text-overflow: ellipsis`) nodes where cap/alphabetic trimming can clip
    descenders.
  - Keep every `<ha-icon>` inside a deterministic `inline-flex; align-items:
    center; justify-content: center; width: var(--mdc-icon-size); height:
    var(--mdc-icon-size); line-height: 1` box with zero vertical `translateY`
    offset. Constrain `.mv-drill-icon` to the same exact `inline-flex` box so
    chevrons and `mdi:open-in-new` glyphs align deterministically with adjacent
    labels.

### Shared Accessible Dropdown Menu Primitive (`MV_MENU_STYLES`)

Use `MV_MENU_STYLES` for every compact action/mode menu — specifically the
**Room mode menu** (`Manual` / `Humidity` / `CO₂` / `Auto`, `V3 = b`), the
**House preset menu** (`Auto` / `Low` / `Medium` / `High`, `V10`
consolidation), and the **House cross-ventilation menu** (saved favorites +
Studio link, `V10`):

- **Zero private `<ha-*>` elements:** Build menus strictly with semantic HTML
  `<button>` / `<a>` + `MV_MENU_STYLES` (never private HA menu/popover
  elements, keeping `TD-12` upgrade compatibility risk low).
- **Surface & layering:** Style the floating panel with `--mv-surface-card`,
  `--mv-radius-m`, `--mv-shadow-popover`, and a `1px solid var(--mv-divider)`
  hairline, elevated cleanly above neighboring Sections cards (relying on
  `:host(:focus-within)` / open-menu elevation so menus never clip under
  adjacent cards).
- **Keyboard & WAI-ARIA contract:** Trigger exposes `aria-haspopup="menu"` and
  `aria-expanded`; menu container uses `role="menu"` with `role="menuitem"` /
  `role="menuitemradio"` (`aria-checked` on the active option). Support
  `ArrowDown` / `ArrowUp` (wrapping), `Home` / `End`, `Enter` / `Space` to
  select, and `Escape` / outside click / `Tab` to close with deterministic
  focus return to the trigger button.
- **Touch targets:** Enforce `min-height: 36px` per menu item by default and
  `min-height: 44px` under `@media (pointer: coarse)`.

---

## 3. Contrast, Color & Tonal Surface Discipline

Every card MUST be verified mathematically and visually in **both** Home
Assistant Light Mode (`#ffffff` card, `#f0f0f0` secondary background,
`#ffa600` warning, `#db4437` error) and Dark Mode (`#1c1c1c` card, `#202020`
secondary background).

### Contrast & Accessibility Baseline (WCAG 2.2 AA)

Meltem Modbus cards target **WCAG 2.2 Level AA**, verified automatically in
real Chromium via `a11y_contrast.browser.test.ts` and
`a11y_wcag.browser.test.ts`:

- **Body, label, and chip text (SC 1.4.3):** `>= 4.5:1` contrast against its
  actual rendered background (`--mv-surface-card`, `--mv-surface-tonal`,
  `--mv-surface-recessed`, or `--mv-tint-*`) in both themes.
- **Icons, control borders, switch tracks, focus rings, and graphical
  indicators (SC 1.4.11):** `>= 3.0:1` contrast in both themes (e.g.,
  `color-mix(in srgb, var(--primary-text-color) 54%, var(--mv-surface-card))`
  for inactive switch tracks).
- **Reflow (SC 1.4.10):** Zero horizontal overflow down to **`320px`** CSS
  viewport width (in addition to the `360px` card layout baseline).
- **Focus Not Obscured (SC 2.4.11):** Keyboard-focused controls must remain
  unobscured by sticky containers, open tooltips/menus, or neighboring cards.
- **Label in Name (SC 2.5.3):** Every interactive control with visible text
  MUST preserve that exact visible label inside its accessible name
  (`aria-label`).
- **Dragging Movements (SC 2.5.7):** Every drag gesture (airflow sliders,
  climate-chart scrubbing) MUST have an equivalent single-pointer (track tap,
  preset/menu pick) and keyboard alternative — dragging is never mandatory.
- **Target Size (SC 2.5.8):** Hard `>= 24×24px` minimum on every interactive
  control (verified at `360px` and `1280px`), plus **`40–44px`** touch targets
  under `@media (pointer: coarse)` for primary controls (sliders, header power
  button, dropdown menu items, preset pills, and confirm actions).

### Tonal Surface & Borderless Contrast Contract (SC 1.4.11)

Material 3 tonal elevation replaces box-in-box borders while preserving
non-text contrast across Light, Dark, and third-party themes:

- **Borderless containers & labeled buttons:** Use `--mv-surface-tonal` (`6%`
  `--primary-text-color` mixed with `--mv-surface-card`) and
  `--mv-surface-tonal-hover` (`11%`) for inner panels, KPI tiles, chips, and
  labeled tonal/action buttons instead of hard `1px` perimeter borders. Never
  override `<ha-card>`'s theme-controlled outer radius or border.
- **Form inputs & `<select>` MUST keep `--mv-control-border`:** Text/number
  `<input>` fields and `<select>` dropdowns MUST keep a visible
  `1px solid var(--mv-control-border)` boundary (`>= 3.59:1` in Light Mode /
  `>= 4.70:1` in Dark Mode) so fillable fields satisfy WCAG 2.2 SC 1.4.11.
- **Selected/active states need a `>= 3:1` carrier:** Never distinguish an
  active pill, segment, toggle, or chip in Light Mode solely via a pale pastel
  fill. Always pair `--mv-active-fill` / `--mv-tint-*` with a `>= 3.0:1`
  indicator, accent icon (`--mv-primary-accent`, `--mv-fan-accent`,
  `--mv-intensive-accent`, `--mv-supply-accent`), bold active text, or filled
  track indicator.
- **Separate semantic color from readable text:** Keep numeric KPI values,
  status titles, and alert copy in `var(--primary-text-color)` and convey
  semantics via a colored `<ha-icon>`, tinted icon badge, dot, `3px` alert
  border, and `--mv-tint-*` fill — never color primary values or labels with
  low-contrast accents (`--primary-color`, `--mv-supply-color`,
  `--mv-extract-color`, `--mv-recovery-color`, `--success-color`,
  `--warning-color`, `--error-color`) on light surfaces.
- **Never use raw `--primary-color` (`#03a9f4`), `--warning-color` (`#ffa600`),
  `--state-fan-active-color`, or `--disabled-text-color` (`#bdbdbd`) directly
  for text/icons on Light cards:**
  - HA's default `--primary-color` (`#03a9f4`) yields only **2.63:1** on `#fff`
    — failing both text (`>= 4.5:1`) and UI icon (`>= 3.0:1`) thresholds. Always
    use `var(--mv-primary-ink)` (`60%` primary mixed with `--primary-text-color`,
    `>= 4.7:1` Light / `>= 6.9:1` Dark) for hover/link text,
    `var(--mv-primary-accent)` (`68%` primary mixed with `--primary-text-color`,
    `>= 4.2:1` Light / `>= 7.3:1` Dark across card and tonal surfaces) for
    icons and `--mv-focus-ring`, and `var(--mv-primary-fill)` (`74%` primary
    mixed with `#000`, `>= 4.5:1` with white text and `>= 3.0:1` vs Light & Dark
    card surfaces) for filled `.mv-btn-primary` CTAs.
  - Always route `--state-fan-active-color` through `var(--mv-fan-accent)` (and
    `--mv-fan-badge-bg` for the circular badge background) so custom themes
    stay WCAG AA safe.
  - HA's default `--warning-color` (`#ffa600`) fails AA on white cards; use
    `var(--mv-warn-accent)` for amber icons, borders, and warning stripes,
    `var(--mv-intensive-accent)` for warm intensive icons/accents, and
    `var(--primary-text-color)` for alert/chip copy.
  - Use the paired WCAG 2.2 AA graphical/icon mix tokens (`--mv-supply-accent`,
    `--mv-extract-accent`, `--mv-outdoor-accent`, `--mv-exhaust-accent`,
    `--mv-recovery-accent`, `--mv-intensive-accent`, `--mv-co2-accent`,
    `--mv-voc-accent`) for icons, strokes, dots, and borders rather than raw
    `--mv-*-color` tokens; verify every text label and accent icon directly
    over `--mv-surface-tonal` in both themes.
- **Never dim readable text with container `opacity < 1` or place raw
  `--secondary-text-color` on tonal surfaces:**
  - Avoid applying `opacity: 0.7` to idle cards or schematic nodes containing
    text (desaturate only surface, badge, or icon chrome instead).
  - Raw `--secondary-text-color` falls below `4.5:1` over light tonal and
    tinted fills (`--mv-surface-tonal`, `--mv-surface-tonal-hover`,
    `--mv-surface-recessed`, `--mv-tint-*`). Always use `var(--mv-subtle-muted)`
    (`70%` `--secondary-text-color` / `30%` `--primary-text-color`, `>= 6.0:1`
    in both themes) for muted chips, captions, and detail copy on tonal or
    tinted surfaces.
- **Calm visual hierarchy:** Keep tonal surfaces airy like native Home
  Assistant tile cards. Reserve filled `.mv-btn-primary` for the single primary
  call to action and borderless tonal buttons for secondary controls (avoiding
  permanent `.is-danger` red borders on resting controls such as **All Off**).
- **Forced Colors (`@media (forced-colors: active)`):** Windows High Contrast
  Mode strips borderless Material 3 tonal fills (`--mv-surface-tonal`,
  `--mv-tint-*`) and inset `box-shadow` active rings. All shared borderless M3
  primitives (focus outlines, buttons, chips, segmented controls, KPI tiles,
  icon badges, dropdown menus, disclosures, divider lists, form selects, and
  coupling brackets) define centralized `@media (forced-colors: active)`
  fallbacks in [tokens-core.ts](../../frontend/src/styles/tokens-core.ts) (and
  companion `styles/*.ts` modules re-exported via
  [tokens.ts](../../frontend/src/styles/tokens.ts)) using CSS system colors
  (`Canvas`, `CanvasText`, `ButtonBorder`, `ButtonFace`, `ButtonText`, `Field`,
  `FieldText`, `Highlight`, `HighlightText`, `GrayText`, `LinkText`), guarded
  statically by [css_parity.test.ts](../../frontend/tests/css_parity.test.ts).
  Card-local borderless surfaces, custom CSS switches, and active indicators
  relying on `box-shadow` MUST provide matching card-scoped
  `@media (forced-colors: active)` fallbacks. Never place `transition` or
  `animation` declarations inside `@media (forced-colors: active)` blocks;
  always pair `background: Highlight; color: HighlightText;` blocks with
  `forced-color-adjust: none` (as well as semantic color swatches such as
  filter end-disc color markers) so Chromium does not paint a black `Canvas`
  text backplate over `HighlightText`.

### Status Signals, Alert Stripes & Visual Halos

- **Circular `36px` icon badge + semantic header chip replace the outer `3px`
  card edge stripe (`V5 = a`):** Do **not** render the legacy `3px` outer
  `ha-card::before` edge stripe on redesigned cards. Communicate card-level
  status via the circular `36px` tinted header icon badge (`.mv-icon-badge`
  using `--mv-fan-badge-bg` / `--mv-tint-*` or neutral `--mv-surface-tonal`
  when off/idle) paired with a concise semantic header chip (`.mv-chip.is-ok`,
  `.is-warn`, `.is-error`, `.is-info`, `.is-intensive`). Keep normal balanced
  operation calm and neutral.
- **Keep `3px` `border-inline-start` on inner Tier-1 `.mv-alert-row` banners:**
  Inner Tier-1 alert rows (`.mv-alert-row`, `.mv-error-box`, and danger
  `.mv-confirm-bar`) retain
  `border-inline-start: 3px solid var(--mv-alert-icon-color, var(--mv-alert-color))`
  (mapping `.sev-warning` to `--mv-warn-accent`, `.sev-info` to
  `--mv-supply-accent`, and `.sev-error` to `--error-color` so every stripe
  exceeds `3.0:1` against both card and tinted row backgrounds). Removing the
  outer card stripe guarantees a single, unmistakable `3px` urgency signal
  without parallel vertical bars.
- **Halo rule for markers over multi-colored visuals:** Any scrub marker,
  cursor, needle, or slider measured-actual dot crossing contrasting regions
  MUST include a `2px` contrasting halo (`var(--mv-surface-card)`) so it stays
  legible in both Light and Dark themes.

---

## 4. Card Header, Slider & Motion Anatomy

### Card Header Anatomy (`D2`, `V5 = a`, `V8 = b`) & 4-Tier Visual Hierarchy

Structure cards consistently from highest to lowest urgency:

1. **Tier 0 — Header (`show_header !== false`):**
   - Both the built-in Meltem dashboard (`dashboard.py`) and standalone cards
     default to `show_header: true` so every card owns its title; users placing
     a card beneath an HA `heading` card can pass `show_header: false`.
   - **Circular `36px` icon badge (`--mv-badge-size: 36px`):** Leading tinted
     circle (`.mv-icon-badge`) housing a `20px` MDI `<ha-icon>` (e.g., spinning
     fan rotor tinted via `--mv-fan-badge-bg` / `--mv-fan-accent` on room
     cards; semantic status tints for active overrides, warnings, or errors;
     neutral `--mv-surface-tonal` when stopped/off).
   - **Required `<h2>` heading landmark on all 12 cards:** Every card's visible
     header title MUST render as an `<h2>` heading (`--mv-card-title-size`,
     `font-weight: 600`; zero non-heading title exceptions across all 12 cards,
     enforced in the Chromium accessibility suite). When the title is clickable,
     place `<button class="mv-title-btn">` *inside* `<h2>` — never nest `<h2>`
     or `role="heading"` inside `<button>`.
   - **Inline title chevron (`D2`):** On navigable cards (such as
     `meltem-room-card`), place an inline `mdi:chevron-right` directly beside
     the room name inside `.mv-title-btn` (replacing the detached `>` box
     button). Clicking navigates to the room subview when
     `room_navigation_enabled: true` and falls back to `dispatchMoreInfo()` on
     standalone dashboards.
   - **End slot:** Compact mode/status chip (`V3 = b`: interactive Mode
     dropdown chip on all profiles — offering Manual, Interval, and Night
     ventilation on base units plus Humidity, CO₂, Auto, and Temperature
     program on sensor-equipped rooms) and top-right circular power button on
     room cards.
   - **Kept hairline header divider (`V8 = b`):** Separate `.mv-card-header`
     from the card body with `border-block-end: 1px solid var(--mv-divider)`.
2. **Tier 1 — Active Alerts (`0px` when healthy):**
   - Render device errors, gateway or unit unreachable notices, frost
     protection, stale/write issues (with inline `Retry`), and filter-due
     alerts directly at the top with `3px` `border-inline-start`, even when
     `show_header: false`.
3. **Tier 2 — Primary Controls & Status:**
   - Tactile M3 `<mv-airflow-slider>`, labeled `Gekoppelt` / `Linked` switch
     chip (`V2 = b`) + passive decorative bracket on split-capable controls,
     consolidated preset/action controls (`D10`, House 5-pill row `V10`), and
     honest pending/measured write feedback — without duplicating the same live
     value across adjacent tiers.
4. **Tier 3 — Capability-Gated Telemetry & Visuals:**
   - Omit sections for sensors unsupported by the unit's profile (zero empty
     boxes).
   - Render chart axis labels, timestamps, and callouts as crisp HTML (or
     guaranteed `>= 12px` scaled labels), position axis ticks directly on
     coordinates, and use flat divider lists (`.mv-divider-list`) inside lists
     to avoid box-in-box border soup.
5. **Tier 4 — Interactive Chips & Lightweight Legend:**
   - Separate interactive telemetry/action controls from calm tonal legend
     chips (`D11`, no divider under the plot), hide single-series legends
     already shown in the active tab, and match every drawn chart series color
     with a corresponding legend swatch.

### M3 Airflow Slider Anatomy (`<mv-airflow-slider>`, `V1 = a`, `D3`, `D4`)

- **Inside-track `4px` vertical pill indicator (`V1 = a`):** Render a
  borderless recessed track (`--mv-surface-recessed`, `34px` default height,
  `40px` under `@media (pointer: coarse)`) with a saturated semantic fill
  (`--mv-slider-fill-balanced` / `-supply` / `-extract` / `-intensive`) and a
  `4px` vertical white pill indicator nested *inside* the active fill edge.
- **Small-value floor, zero state & Light contrast halo:**
  - Apply a `min-width: 16px` fill floor for small non-zero values (`> 0`) so
    the fill and inside-track indicator remain legible at low airflows.
  - At `0`, collapse the fill (`width: 0`) and switch the indicator to a muted
    tone achieving `>= 3.0:1` contrast against `--mv-surface-recessed`.
  - Pair the white indicator with a subtle dark contrast halo (e.g.
    `rgba(0, 0, 0, 0.22)` ring/shadow) so it remains crisp against Light-mode
    fills.
- **Clean track (`D3`):** Default `showTicks = false` (removes tick clutter and
  prevents accidental 1-tap `0` commits) and omit trailing numerical readouts
  after sliders (the hero headline and floating drag bubble show live values).
  Preserve hatched sensor-auto fills and soft-limit indicators on the track.
- **Keyboard debounce & non-drag parity (SC 2.5.7):** Use a **`750ms` keyboard
  commit debounce** on `<mv-airflow-slider>` so stepping through values with
  Arrow/Page keys does not flood the 868.3 MHz Modbus link (committing
  immediately on pointer release, `Enter`, or `blur`), and always pair slider
  dragging with tap-on-track, keyboard stepping, and preset/menu alternatives.
- **Measured divergence marker & `aria-valuetext`:** When measured airflow
  diverges from the target, render the measured dot on the track with a
  **`2px` `var(--mv-surface-card)` halo**, show a visible `.mv-measured-note`
  summary (never hide divergence solely in a `pointer-events: none` track
  marker tooltip), and include the live measured divergence in
  `aria-valuetext`.

### WAAPI Motion Contract (`D7` — `FlowAnimationController`)

Drive continuous fan blade rotation and architectural/HRV airstream dash
animations with the Web Animations API via the shared `FlowAnimationController`
instead of phase-jumping CSS `animation-duration` buckets:

- **Smooth phase-preserving ramps:** Update speed with
  `animation.updatePlaybackRate()` using a **`1.2s` ease-out ramp** when
  airflow changes so rotation/dash phase never jumps.
- **Graceful stop & teardown:** When airflow drops to `0`, decelerate
  `playbackRate` smoothly to `0` and then call `animation.cancel()`. Always
  cancel in-flight `requestAnimationFrame` handles on `disconnectedCallback()`
  / `hostDisconnected()`.
- **Frequency ceiling:** Cap continuous fan blade rotation and dash cycles
  strictly below **`< 2.5 Hz`** for visual calm and WCAG 2.3.1 safety.
- **Mandatory live `prefers-reduced-motion` listener:** Attach a live
  `window.matchMedia("(prefers-reduced-motion: reduce)")` `change` listener
  inside `FlowAnimationController` that immediately cancels active WAAPI
  animations whenever the user enables reduced motion (and keeps animations
  unstarted while active).
- **Visibility pausing:** Pair `FlowAnimationController` with
  `AnimationVisibilityController` so off-screen cards and background tabs call
  `animation.pause()` and resume cleanly with `animation.play()` on return.

### Persistent Live Regions (SC 4.1.3) & RTL Mirroring

- **Persistent live regions (WCAG 2.2 SC 4.1.3):** Keep `role="status"` and
  `role="alert"` announcement containers persistently mounted in Shadow DOM and
  collapse empty containers visually via `.is-empty` (`height: 0; overflow:
  hidden;` with compensating negative block-end margin) — never mount a live
  region simultaneously with its first message and never rely on CSS `:empty`
  (which Lit comment markers break).
- **RTL mirroring (`:host(:dir(rtl))`):** Author layouts with CSS logical
  properties (`inset-inline-*`, `padding-inline`, `margin-inline-*`,
  `border-inline-start`, `text-align: start`) and explicitly mirror directional
  icons, controls, and graphics under `:host(:dir(rtl))`:
  - `mdi:open-in-new` (external links `.mv-ext-link-icon`)
  - `mdi:arrow-right-circle-outline` / `mdi:arrow-left-circle-outline`
    (supply/extract indicators per `V4 = a`)
  - `mdi:chevron-right` (inline title chevron `D2`, drill-down icons, links)
  - Symmetric `house-flow-svg` (`cards/house_flow/` — mirrored outer stream
    geometry with upright HTML overlays)
  - Slider fill/thumb/drag-bubble transforms, `.mv-select` dropdown chevrons,
    and custom toggle switch thumbs.

### Iconography, Typography & Baseline Discipline

- **100% MDI vector icons (`<ha-icon icon="mdi:...">`):** Never use raw system
  emojis in card UI. Always set `aria-hidden="true"` on decorative icons paired
  with visible text labels.
- **Standard icon sizes:** Header badge icon `20px` inside a `36px`
  `.mv-icon-badge` (`--mv-badge-size`); primary status/alert `17–18px`;
  chip/inline control `14–15px` (supply/extract circle arrows per `V4 = a`);
  inline title chevron `16px`; compact drill-down affordance (`mdi:open-in-new`
  / `mdi:chevron-right`) `11–12px` (`opacity: 0.78–0.85` at rest; `opacity: 1`
  and `var(--mv-primary-accent)` on hover).
- **Readability floor & tabular digits:** Never render text smaller than `12px`
  (`--mv-font-s`), including SVG labels after `viewBox` scaling at `360px`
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
    `formatInteger()`, `formatPercent()`, `formatDashSep()`, `formatAirflow()`,
    `formatTemperature()`, `formatSignedTemperatureDelta()`, and cached
    `formatDateTime()` (`resolveIntlLocale()` maps `de` → `de-DE` and
    `en` → `en-GB`).
  - **German (`de`) DIN 5008 numeric & date formatting:**
    - Insert a non-breaking space (`U+00A0` / `\u00a0`) before units and `%`
      (`21,8 °C`, `84,7 %`, `40 m³/h`, `685 ppm`), before numeric duration
      counts (`15 Min.`, `6 Std.`, `7 T.`), inside multi-part abbreviations
      (`z. B.`, `u. a.`), and after leading abbreviations (`ca. 20 Min.`,
      `max. 100 m³/h`).
    - Use decimal comma (`,`), thousands dot (`.` via `formatInteger()`, e.g.,
      `1.400`), tight en-dash (`–`) for numeric ranges (`40–60 %`,
      `18,0–22,0 °C`), spaced en-dash (` – `) for parenthetical separators
      (`formatDashSep("de")`), true minus (`−`, `U+2212`, never `−0,0`),
      horizontal ellipsis (`…`), and `de-DE` numeric dates (`DD.MM.YYYY` /
      `DD.MM.`, 24-hour clock `HH:MM`) via `formatDateTime()`.
  - **English (`en`) idiomatic typography:**
    - Use a tight percent sign (`84.7%`), non-breaking space before units
      (`21.8 °C`, `40 m³/h`), decimal point (`.`), thousands comma (`,`, e.g.,
      `1,400`), tight en-dash (`–`) for ranges (`40–60%`), spaced em-dash
      (` — `) for parenthetical separators (`formatDashSep("en")`), true minus
      (`−`, never `−0.0`), ellipsis (`…`), and `en-GB` dates via
      `formatDateTime()`.
  - Keep chip and legend labels concise (especially in German) so pills do not
    wrap awkwardly at `360px`; put detailed explanations into `<mv-tooltip>`.

---

## 5. Responsive Layout, Container Queries & RTL

- **320px reflow (WCAG 2.2 SC 1.4.10) & critical widths:** Every card MUST
  render with zero horizontal overflow
  (`haCard.scrollWidth <= haCard.clientWidth + 1`) down to `320px` reflow as
  well as `360px` mobile, narrow 1-column widths (`412px`, `440px`, `480px`),
  split-layout edges (`840px`/`880px`), and `1280px` desktop, verified in real
  Chromium via `make test-browser`.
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
  - Explicitly mirror directional icons (`mdi:open-in-new`,
    `mdi:arrow-right-circle-outline` / `mdi:arrow-left-circle-outline`,
    `mdi:chevron-right`), physical `transform: translateX(...)` offsets,
    `.mv-select` chevrons, slider markers/bubbles, custom switch thumbs, and
    the symmetric `house-flow-svg` schematic under `:host(:dir(rtl))` (see §4).
  - Keep physical `dir="ltr"` (or `<bdi dir="ltr">`) on chronological
    time-series plots/charts, 24 h schedule timelines, `0–50 °C` temperature
    window bars, SVG control curves, signed numeric readouts and ranges, and
    `<input type="number">` fields so left-to-right time axes (`00:00 → 24:00`,
    `start → now`) and signed numeric values remain unambiguous in RTL locales.

### Flat Hairline Disclosures, 24 h Timelines, `< 580px` Matrices & Sibling Coordination

The device-configuration and weekly-schedule cards follow four additional
composition rules to stay flat, responsive, and free of nested cards:

- **Flat hairline disclosures (`meltem-unit-settings-card`):** Render
  multi-section editors as flat hairline-separated `<button type="button"
  aria-expanded>` disclosure rows directly on `<ha-card>` (`background:
  transparent`, `border-top: 1px solid var(--mv-divider)`, `min-height: 44px`
  on coarse pointers) with **zero nested inner `<ha-card>` or box-in-box tile
  wrappers**. Unmount collapsed section bodies (`${open ? ... : nothing}`) so
  hidden sliders are not mounted eagerly and native `<details>` toggle-bounce
  loops are avoided; separate logical subgroups with uppercase typographic
  subheadings and `1px` dividers.
- **24 h weekly timeline carry-over hatching & Forced Colors
  (`meltem-schedule-card`):** Keep the 7-day 24 h timeline `dir="ltr"` with
  `aria-hidden="true"` visual tracks paired with `.mv-sr-only` window summaries
  (WCAG 2.5.3), `role="tablist"` (`aria-orientation="vertical"`) +
  `roving_tab.ts` + `role="tabpanel"`, and diagonal `repeating-linear-gradient`
  hatching for overnight carry-over windows from the previous day. Under
  `@media (forced-colors: active)`, replace color-mixed timeline segments with
  explicit `Canvas`/`Highlight`/`ButtonBorder` system-color borders and keep
  carry-over segments visually distinct with dashed/patterned borders so
  schedule spans never collapse into blank strips.
- **Responsive comparison table transformation `< 580px`
  (`meltem-device-config-hub-card`):** Above `580px` container width, render a
  compact multi-column comparison matrix highlighting cross-room differences;
  below `@container (max-width: 580px)`, transform each row cleanly into a
  stacked hairline-separated unit card (`320px` reflow safe, zero horizontal
  scroll).
- **Two-phase atomic sibling coordination
  (`DEVICE_CONFIG_SELECT_UNIT_EVENT`):** On **System → Device Settings &
  Schedules** (`device-config`), compose `meltem-device-config-hub-card`,
  `meltem-unit-settings-card`, and `meltem-schedule-card` as sibling Lovelace
  sections (zero nested `<ha-card>`s). Selecting a unit dispatches cancelable
  `meltem-device-config-select-unit` in two phases:
  1. **Phase 1 (`checkOnly: true`):** probes every listening sibling card
     without mutating state; any sibling with unsaved drafts calls
     `ev.preventDefault()`, prompting the hub to display an inline
     *"Discard unsaved changes?"* confirmation bar (preventing a clean sibling
     from switching while another sibling cancels).
  2. **Phase 2 (commit):** once unblocked (or confirmed with `force: true`),
     dispatches the commit event so all listening sibling cards switch units
     atomically together. When no sibling listens (standalone placement), row
     click falls back to room navigation or `dispatchMoreInfo()`.

---

## 6. Interactivity, Tooltips, WAI-ARIA & Motion

### Interactive Controls, Forms & Confirmation Bars

- **Buttons & dropdown menus (`MV_BUTTON_STYLES` + `MV_MENU_STYLES`):** Use
  `.mv-btn-primary` (single CTA), `.mv-btn-tonal`, `.mv-btn-secondary`
  (`>= 32px`), circular `.mv-icon-btn`, and shared accessible menus (see §2).
  Set `aria-busy="true"` during in-flight actions.
- **Inline confirmation bars (`MV_CONFIRM_BAR_STYLES`) vs. native Shadow-DOM
  modal `<dialog>`:** Never use browser `window.confirm()`. Choose the pattern
  that matches action scope:
  - **Use inline `MV_CONFIRM_BAR_STYLES`** for single-question, in-card
    confirmations (**All Off**, **Reset counters**, **Clear schedule**,
    **Discard unsaved changes**, favorite delete) that belong in flow inside
    the card (`role="region"` or `role="alertdialog"`, `Escape` cancels via
    `EscapeController`, focus moves cleanly and restores on close).
  - **Use a native Shadow-DOM modal `<dialog>`** (via `dialog.showModal()`) for
    multi-step workflows (such as the lazy-loaded 4-step `<mv-pairing-dialog>`
    in `frontend/src/components/pairing_dialog.ts`) or multi-option /
    high-impact destructive actions (**Unbind from gateway**, **Soft-reboot
    gateway**) that require browser top-layer focus trapping and inert
    background behavior. Follow these mandatory `<dialog>` invariants:
    - Scope flex/grid layout strictly to `dialog[open]` (never `display: flex`
      on closed `dialog`, which breaks UA hidden state) and keep a single
      persistent `<dialog>` mounted across multi-step transitions so focus
      containment and top-layer state never drop.
    - Place `autofocus` on the safe **Cancel** action in destructive
      confirmation dialogs, specify explicit `type="button"` (or
      `type="submit"`) on every `<button>`, and style destructive confirmation
      actions with `mv-btn-secondary is-danger`.
    - Set `overscroll-behavior: contain` on `dialog:modal` and
      `dialog::backdrop` to prevent background scroll chaining, keep `dir="ltr"`
      on code/serial inputs under RTL, provide a `320px`-safe compact stepper
      for multi-step wizards, and add `@media (forced-colors: active)` border
      and indicator fallbacks.
- **Segmented tabs & selects (`MV_SEGMENTED_STYLES` + `MV_SELECT_STYLES`):**
  Use `.mv-segmented` / `.mv-seg-btn` (`aria-selected` / `aria-pressed`) on
  `--mv-surface-recessed` and `40px` `.mv-select` with `--mv-control-border`.
- **Form inputs & switches:**
  - Keep `1px solid var(--mv-control-border)` on `<input>` and `<select>`
    elements (SC 1.4.11).
  - On `<input type="number">`, always guard `el.value.trim() === ""` before
    `Number(...)` (in JavaScript `Number("") === 0`), snapping empty or
    non-finite values back to the persisted setting.
  - Custom CSS toggle switches (`role="switch"`) must meet WCAG 2.2 SC 1.4.11
    (`>= 3.0:1`) in both **off** and **on** states across Light and Dark themes.

### Tooltips (`<mv-tooltip>`) & Hitboxes (WCAG 2.2 SC 2.5.8)

- Keep `overflow: visible` on `ha-card` so popovers never clip. `<mv-tooltip>`
  auto-clamps horizontally, flips top/bottom, elevates `:host([data-open])`,
  and dismisses on `Escape`, `Tab`, or outside tap.
- Never nest `<mv-tooltip>` inside a `<button>` — mount it as a sibling (or
  positioned sibling inside a tile wrapper) with a contextual `label` (never
  generic `"Info"`).
- Maintain a touch/pointer hit area of `>= 24×24px` hard minimum on every
  interactive control (prefer `>= 28px`, primary actions `>= 36px`, and
  **`40–44px` under `@media (pointer: coarse)`** for primary controls, sliders,
  and dropdown menu items) — place padding directly inside `<button>`, never on
  a wrapper `<div>` around a `padding: 0` button.
- `<mv-tooltip>` wraps its compact `18px` visual glyph badge (`.mv-tip-glyph`,
  `--mv-tip-size: 18px`) inside a genuine `>= 24×24px` DOM trigger button
  (`.mv-tip-btn`, `--mv-tip-hit-size: 24px`) satisfying WCAG 2.2 SC 2.5.8
  directly, and adds an invisible `10px` hover bridge via
  `.mv-tip-bubble::after` (WCAG 1.4.13). Keep sufficient spacing between
  `<mv-tooltip>` triggers and adjacent interactive controls so bounding boxes
  never collide on wrapped `360px` / `412px` rows, enforced in Chromium browser
  tests via `getBoundingClientRect()`.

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
    (meeting WCAG 2.2 SC 1.4.11 `>= 3.0:1` in Light and Dark themes). Always
    write `outline: var(--mv-focus-ring);` — never
    `outline: 2px solid var(--mv-focus-ring);` and never pass
    `var(--mv-focus-ring)` into `box-shadow` (which browsers silently drop).
  - Restore focus deterministically to the triggering control (or a safe
    fallback) whenever a dropdown menu, inline confirmation bar, disclosure
    bar, or dismissible alert closes, ensuring focused elements stay visible
    and unobscured (WCAG 2.2 SC 2.4.11).

### Reduced Motion & Animation Performance

- Use the shared motion tokens from `MV_TOKENS` (`--mv-dur-fast: 120ms`,
  `--mv-dur-normal: 160–180ms`, `--mv-dur-slow: 220–260ms`,
  `--mv-dur-enter: 180ms`, `--mv-ease-standard`, `--mv-ease-out`) rather than
  ad-hoc durations/easings.
- Guard every CSS `transition` and `animation` with
  `@media (prefers-reduced-motion: reduce)` and **match or exceed the animated
  rule's selector specificity** (e.g., `.mv-track-shell.is-pending .mv-fill` or
  `.mv-fan-rotor.is-spinning`, not just `.mv-fill` / `.mv-fan-rotor`).
- For continuous fan and airstream animations (room fan rotors, HRV airstream
  dashes, and `cards/house_flow/` streams), follow the **WAAPI Motion Contract**
  in §4 (`FlowAnimationController` with `updatePlaybackRate()`, `1.2s` ease-out
  ramp, decelerate to `0` → `cancel()`, `< 2.5 Hz` cap, mandatory live
  `matchMedia("(prefers-reduced-motion: reduce)")` cancellation listener, and
  `AnimationVisibilityController` `pause()`/`play()`), and avoid `will-change`
  on idle elements.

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
   variables (incl. `--state-fan-active-color`), borderless tonal surfaces
   (`--mv-surface-tonal` / `--mv-surface-recessed`), symmetric pill padding +
   progressive `text-box` trim (on non-truncated label `<span>`s only),
   polymorphic `<button>`/`<div>` resets, `MV_MENU_STYLES` (zero private
   `<ha-*>` elements), `chrome.ts`, and MDI `<ha-icon>` only (zero emojis).
2. **Light, Dark & Forced Colors WCAG 2.2 AA contrast:** Verified
   mathematically and visually in Light (`#fff`) and Dark (`#1c1c1c`) across
   both card and `--mv-surface-tonal` surfaces (`>= 4.5:1` text, `>= 3.0:1`
   icons, focus rings, switches, slider indicators, and `--mv-control-border`
   on form inputs/selects; active states pair tint + `>= 3:1` accent/icon; no
   raw `#03a9f4`/`#ffa600`/`#bdbdbd` or raw `--secondary-text-color` on tonal
   surfaces; reuse `--mv-subtle-muted`, `--mv-intensive-accent`, and
   `--mv-*-accent`), with `@media (forced-colors: active)` fallbacks for
   borderless M3 primitives and `box-shadow` active rings.
3. **Responsive layout, baselines & RTL:** Zero horizontal overflow at `320px`
   reflow (SC 1.4.10), `360px`, `412px`, `440px`/`480px`, `840px`/`880px`, and
   `1280px`; 2-layer baseline alignment; nested `@container` + `<ha-card>`
   `ResizeObserver` (`CardWidthController`) alignment; logical CSS properties +
   `:dir(rtl)` mirroring verified (`mdi:open-in-new`, circle arrows,
   `mdi:chevron-right`, symmetric `house-flow-svg`, `dir="ltr"` on numeric
   plots/charts).
4. **Header anatomy, top-first urgency & status discipline:** `36px` tinted
   icon badge + required `<h2>` heading on all 12 cards + kept hairline header
   divider (`V8 = b`) + inline title chevron (`D2`); outer `3px` card edge
   stripe replaced by badge + semantic header chip (`V5 = a`); Tier-1
   `.mv-alert-row` banners retain `3px` `border-inline-start`; no metric or
   badge duplicated across adjacent tiers.
5. **Modbus safety & backend parity:** Zero extra Modbus reads, disabled-by-default
   on-demand entities stay disabled, release-only / `750ms` keyboard-debounced
   slider commits, honest write-confirmation states, fresh `server_now_utc`,
   and Recorder left-edge / outage parity.
6. **Drill-down, tooltips, targets & non-drag parity:** Entity chips open
   `more-info` (safe fallback on standalone dashboards); `<mv-tooltip>` stays
   outside `<button>`, keeps `overflow: visible` on `ha-card`, and meets
   `>= 24×24px` touch targets (`40–44px` under `@media (pointer: coarse)` for
   primary controls, sliders, and menu items; SC 2.5.8) with `0px` hitbox
   overlap at `360px`/`412px`; every drag gesture has single-pointer + keyboard
   parity (SC 2.5.7).
7. **Resilient lifecycle & sizing:** Height-matched skeleton loader, cold-start
   `getCardSize()` matching `meta.ts`, display-only `setConfig()` guards,
   sequence-guarded async actions, `disconnectedCallback()` / `connectedCallback()`
   fetch & rAF cleanup/resume, post-load error banner, and Retry recovery.
8. **Accessibility & WAAPI motion:** Valid HTML5/ARIA (required `<h2>` on all 12
   cards, no `<div>` or `role="heading"` inside `<button>`), persistent Lit
   live regions (SC 4.1.3, `.is-empty`), Label in Name (SC 2.5.3), Focus Not
   Obscured (SC 2.4.11), no empty `title=""`, full keyboard navigation & focus
   return, valid `:focus-visible` rings, selector-matched
   `prefers-reduced-motion: reduce`, and WAAPI `FlowAnimationController`
   (`updatePlaybackRate()`, `1.2s` ramp, `< 2.5 Hz`, live reduced-motion
   listener, `AnimationVisibilityController` pause/play).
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
| `--mv-intensive-color` | `#e64a19` | Intensive ventilation override |
| `--mv-co2-color` | `#8b5cf6` | CO₂ curve / air-quality series accent |
| `--mv-voc-color` | `#db2777` | VOC curve / air-quality series accent |

Each stream/air-quality base token above has a paired WCAG 2.2 AA
graphical/icon mix in `MV_TOKENS` (`--mv-supply-accent`, `--mv-extract-accent`,
`--mv-outdoor-accent`, `--mv-exhaust-accent`, `--mv-recovery-accent`,
`--mv-intensive-accent`, `--mv-co2-accent`, `--mv-voc-accent`, all `>= 3.0:1`
on both Light and Dark card and `--mv-surface-tonal` surfaces). Use the
`*-accent` token for icons, borders, strokes, and alert stripes, and reserve
raw `*-color` tokens for low-opacity `color-mix()` / `--mv-tint-*` fills.

For multi-room comparison charts (`meltem-climate-chart-card` in `scope: "house"`),
assign each room a deterministic color from the WCAG-checked 8-color
color-blind-friendly series palette and pair rooms beyond the first 4 with
distinct SVG `stroke-dasharray` patterns so curves remain distinguishable
without relying on hue alone.
