# UI & UX Style Guide

This guide defines the visual, interaction, accessibility, RTL, Modbus-safety,
Lit lifecycle, and bilingual (`en` / `de`) copy standards for all Meltem Modbus
Lovelace cards (`frontend/src/cards/`), shared UI components
(`frontend/src/components/`), and Python dashboard builders
(`custom_components/meltem_ventilation/frontend/`).

---

## 1. Core Philosophy: Home Assistant First & Modbus-Safe

- **Inherit the active HA theme:** Build every card on Home Assistant's CSS
  custom properties (`--ha-card-background`, `--primary-text-color`,
  `--secondary-text-color`, `--divider-color`, `--primary-color`,
  `--warning-color`, `--error-color`, `--info-color`, `--success-color`) via
  `MV_TOKENS` in `frontend/src/styles/tokens.ts`.
- **Respect HA layout contracts:** Wrap every card in `<ha-card>`, expose
  accurate `getCardSize()` and `getGridOptions()` (`{ columns: "full", rows: "auto" }`),
  and let Home Assistant's Sections view manage outer margins.
- **Native drill-down & standalone safety:** Prefer `hass-more-info`
  (`dispatchMoreInfo()`) over inventing duplicate history or entity dialogs.
  Keep relative `room-*` subview links opt-in (`room_navigation_enabled: true`,
  enabled automatically on the built-in Meltem sidebar dashboard) and fall back
  to `dispatchMoreInfo()` on standalone user dashboards so clicks never route
  to dead paths.
- **Modbus bus protection is non-negotiable:**
  - Never trigger extra Modbus reads from WebSocket builders or UI hydration.
  - Never auto-enable disabled-by-default on-demand entities (`gateway_uptime`,
    `gateway_rf_*`, `external_input_*`, `heat_recovery_power`, etc.).
  - Sliders commit **only on release or keyboard change** (`<mv-airflow-slider>`
    `airflow-commit`) and prefer atomic `meltem_ventilation.set_airflow` writes
    over pairs of separate fan writes.
  - Distinguish `null` (unavailable/unknown) from `0 m³/h` (stopped), rely on
    fresh measured readings unless `level_source === "pending"`, and surface
    write confirmation outcomes (`confirmed` / `pending` / `mismatch` /
    `unconfirmed` / `unverifiable` / `failed` / `superseded`) honestly.
  - Never toast "saved" or "started" before Modbus readback confirms — toast
    "sent" when dispatching commands and surface pending/failure states clearly.
  - Filter multi-unit bulk actions (presets, intensive, custom airflow) to
    currently online (`available`) units, disable bulk controls when zero units
    are online, report actual target counts, and require inline confirmation
    for destructive actions (**All Off**, **Reset counters**).

---

## 2. Design Tokens, Shared Primitives & Semantic Palette

Every Lit card MUST include `MV_TOKENS` as the first entry in
`static override styles = [MV_TOKENS, ...]` and reuse the shared style sheets
and chrome helpers instead of duplicating card-local CSS:

- **Shared style sheets (`frontend/src/styles/tokens.ts`):** `MV_TOKENS`,
  `MV_CARD_CHROME_STYLES`, `MV_STATUS_TONE_STYLES`, `MV_BUTTON_STYLES`,
  `MV_SEGMENTED_STYLES`, `MV_SELECT_STYLES`, `MV_CHIP_STYLES`,
  `MV_KPI_TILE_STYLES`, `MV_ALERT_STYLES`, `MV_CONFIRM_BAR_STYLES`, and
  `MV_DIVIDER_LIST_STYLES`.
- **Shared chrome templates (`frontend/src/cards/chrome.ts`):**
  `renderCardSkeleton()`, `renderErrorBox()`, `renderPostLoadErrorBanner()`,
  and `renderEmptyState()`.
- **Shared locale formatters (`frontend/src/shared/format.ts`):**
  `formatDecimal()`, `formatSignedDecimal()` (typographic minus `−`, never
  `−0.0`), `formatCompactDecimal()`, `formatInteger()`, `formatPercent()`,
  `formatAirflow()`, and cached `formatDateTime()`.

| Token | Value / Fallback | Meaning |
| --- | --- | --- |
| `--mv-supply-color` | `var(--info-color, #0288d1)` | Supply air (`Zuluft`) |
| `--mv-extract-color` | `#f57c00` | Extract air (`Abluft`) |
| `--mv-outdoor-color` | `#26a69a` | Outdoor air (`Außenluft`) |
| `--mv-exhaust-color` | `#78909c` | Exhaust air (`Fortluft`) |
| `--mv-recovery-color` | `var(--success-color, #10b981)` | Heat recovery / optimal range |
| `--mv-intensive-color` | `#ef6c00` | Intensive ventilation override |
| `--mv-frost-color` | `#29b6f6` | Frost protection icon / border accent |
| `--mv-co2-color` | `#8b5cf6` | CO₂ curve / air-quality series accent |

---

## 3. Contrast, Iconography & Typography

- **WCAG 2.1 AA in Light & Dark:** Body/chip text `>= 4.5:1`, graphical
  indicators and non-text UI chrome `>= 3:1`.
  - **Separate semantic color from readable text:** Never color numeric KPI
    values or primary labels with low-contrast theme accents (`--primary-color`,
    `--mv-supply-color`, `--mv-extract-color`, `--mv-recovery-color`,
    `--mv-frost-color`, `--success-color`, `--warning-color`, `--error-color`)
    on light surfaces. Keep values and prose at `var(--primary-text-color)` and
    convey semantics via an `<ha-icon>`, colored dot, `3px` start border, and
    `10–14%` `color-mix()` tint. For amber warning icons on card surfaces, use
    `var(--mv-warn-accent)` (`color-mix` towards `--primary-text-color`) so
    icons stay AA-legible on bright light themes.
  - **Never dim readable text with container `opacity < 1`:** Avoid applying
    `opacity: 0.7` to idle cards or schematic nodes containing text (it drops
    contrast below AA). Keep text at full `opacity: 1` and desaturate only
    surface, border, or icon chrome.
  - **Non-text UI chrome contrast (`>= 3:1`):** Inactive switch tracks, chart
    threshold lines, and borders must remain clearly visible in both themes
    (e.g. `color-mix(in srgb, var(--primary-text-color) 54%, var(--mv-surface-card))`
    for inactive switch tracks).
  - **Focus-ring shorthand:** `--mv-focus-ring` already expands to
    `2px solid var(--primary-color, #03a9f4)`. Always write
    `outline: var(--mv-focus-ring);` — never `outline: 2px solid var(--mv-focus-ring);`,
    which is invalid CSS and silently disables the focus ring.
- **Calm visual hierarchy:** Keep `--mv-surface-subtle` softly blended with the
  active card surface so Light and Dark modes feel airy like native Home
  Assistant tile cards. Reserve filled `.mv-btn-primary` for the single primary
  call to action and `.mv-btn-secondary` for secondary controls (avoiding
  permanent `.is-danger` red borders on resting controls such as **All Off**).
- **100% MDI icons (`<ha-icon icon="mdi:...">`):** No system emojis in card UI.
  Set `aria-hidden="true"` on decorative icons paired with visible labels.
- **Readability floor & baseline discipline:** Never render text smaller than
  `12px` (`--mv-font-xs`), including SVG labels after `viewBox` scaling at
  `360px` width (`cssFontSize * scale >= 12`). Apply
  `font-variant-numeric: tabular-nums` to all airflows (`m³/h`), temperatures,
  CO₂, humidity, percentages, and timestamps.
  - **Reset `<button>` UA metrics on polymorphic tiles & chips:** Whenever a
    shared class (`.mv-kpi-tile`, `.mv-chip`, `.mv-metric-item`) renders as
    `<button>` when backed by an entity and `<div>`/`<span>` otherwise,
    explicitly set `margin: 0`, `line-height`, `min-height`, and `justify-content`
    on the base class so browser `<button>` defaults (`line-height: normal`,
    vertical centering) never shift sibling baselines or pill heights.
  - **Lock mixed-size value + unit pairs to a shared baseline (2-layer rule):**
    Use `align-items: baseline` whenever a value and its unit or secondary tag
    sit side by side (`60 %`, `800 ppm`, `40 m³/h`, `Living Room max 100 m³/h`,
    `Bathroom M-WRG-S (-F)`). Never put `align-items: baseline` directly on a
    `min-height` flex container or alongside `<ha-icon>` siblings — CSS Flexbox
    pins baseline items to `flex-start` (top edge), which misaligns centered
    icons and creates excess bottom gap. Always wrap the text spans in an inner
    `inline-flex; align-items: baseline` wrapper centered by an outer
    `align-items: center` container.
  - **Unified chips & optical vertical centering in pills:** Always build
    secondary/compact badges on `.mv-chip` / `.mv-chip.is-compact` (with
    `.mv-chip-truncate` for ellipsized labels) instead of card-local bespoke
    pills. Counter Roboto's descender bias (`+1.12px` more font-box space below
    the baseline than above caps) with a `+0.5px` top / `-0.5px` bottom optical
    padding offset (e.g. `3.5px 9px 2.5px` on `.mv-chip`, `2.5px 8px 1.5px` on
    `.mv-chip.is-compact`) paired with `transform: translateY(-0.5px)` on
    constrained `<ha-icon>` boxes (`display: inline-flex; width/height: var(--mdc-icon-size); line-height: 1`).
    Give clickable inline metric rows negative margin compensation so text stays
    flush with the card's left content edge.
- **Native units:** Always show airflow in `m³/h` (`0..97` for `M-WRG-S`,
  `0..100` for `M-WRG-II`), not raw percentages, and adapt display units
  (e.g. `°C` / `°F` in history charts) when Home Assistant reports them.

---

## 4. Card Hierarchy, Status Stripes & Resilient States

1. **Tier 0 — Optional Header (`show_header !== false`):** Card icon + title +
   compact profile/status pill.
2. **Tier 1 — Active Alerts (`0px` when healthy):** Device error, gateway or
   unit unreachable, frost protection, stale/write issues, filter due —
   rendered at the top even when `show_header: false`.
3. **Tier 2 — Primary Controls / Status:** Tactile `<mv-airflow-slider>`,
   quick/sensor mode selectors, and honest pending/measured feedback.
4. **Tier 3 — Capability-Gated Telemetry / Visuals:** Omit sections for sensors
   unsupported by the unit's profile (zero empty boxes).
5. **Status stripe discipline (`ha-card.tone-*`):** Show the 3 px start accent
   bar (`MV_STATUS_TONE_STYLES`) **only** for active special overrides/modes
   (`tone-blue`), warnings/intensive/mismatches (`tone-amber`),
   errors/offline/faults (`tone-red`), or genuinely stopped/off hardware
   (`tone-grey`). Use `tone-green` (no visible bar) during normal balanced
   operation and resting idle studio states, and always add `.is-chrome-state`
   on loading/error/empty cards to suppress the bar.
6. **Honest & resilient chrome:** Zero-CLS pulsing skeleton (`aria-busy="true"`),
   calm empty state, `role="alert"` error box with **Retry** button, inline
   `renderPostLoadErrorBanner()` when a refresh fails after initial load
   (without wiping already-rendered telemetry), and explicit `Unavailable` /
   `Nicht verfügbar` labels when readings are stale or offline.

---

## 5. Responsive Layout, Container Queries & RTL

- **360px Mobile Baseline & Intermediate Widths:** Zero horizontal overflow
  (`haCard.scrollWidth <= haCard.clientWidth + 1`) across `360px` mobile,
  critical intermediate widths (`440px`, `480px`, `840px`/`880px`), and
  `1280px` desktop, verified in real Chromium via `make test-browser`.
- **Container Queries (`@container`):** Prefer `@container` over `@media`
  viewport queries so cards adapt equally well in narrow sidebar columns and
  full-width sections.
  - **Nested container contexts on split layouts:** Whenever a card splits into
    2 columns on wide screens (`>= 820px`, e.g. `unit_settings` curves or
    `maintenance` overview/diagnostics), declare `container-type: inline-size`
    on each column/section so nested KPI and field grids respond to *column*
    width instead of full card width and never get crushed at `840–880px`.
  - **Align `ResizeObserver` with `<ha-card>` content box:** `@container`
    queries measure `<ha-card>`'s content box (excluding horizontal card
    padding, `~32px` narrower than `:host`). Any JS `ResizeObserver` paired
    with a CSS `@container` breakpoint MUST observe `<ha-card>` directly via
    `contentRect.width` — never `:host` — to prevent breakpoint dead zones.
    Seed initial responsive state in `connectedCallback()` rather than mutating
    reactive state synchronously inside `updated()`.
- **RTL (`dir="rtl"`) Completeness:**
  - Default to CSS logical properties (`inset-inline-start`, `padding-inline`,
    `margin-inline-start`, `border-inline-start`, `text-align: start`).
  - Explicitly mirror any physical `transform: translateX(...)`,
    background-positioned chevron (`.mv-select`), slider ticks/markers, switch
    thumbs, or directional arrows/schematics under `:host(:dir(rtl))`.

---

## 6. Accessibility, Motion & Lit Lifecycle

- **Persistent live regions (never `:empty` on Lit):** Lit inserts comment
  markers that prevent CSS `:empty` from matching, and screen readers often
  miss updates when `role="status"` / `role="alert"` is mounted conditionally
  at the same time as its text. Keep live-region containers persistently
  mounted and collapse them visually when empty via an `.is-empty` class
  (`height: 0; overflow: hidden;` with compensating negative block-end margin).
- **Tooltips (`<mv-tooltip>`):** Keep `overflow: visible` on `ha-card`;
  tooltips auto-clamp horizontally, flip top/bottom, and dismiss on `Escape`,
  `Tab`, or outside tap. Never nest `<mv-tooltip>` inside a `<button>` — mount
  it as a sibling (or positioned sibling inside a tile wrapper) with a
  contextual `label` (never generic `"Info"`).
- **Interactive semantics & keyboard ergonomics:**
  - Render unbacked optional KPI tiles/chips as `<div>`/`<span>` rather than
    `<button disabled>`.
  - Keep clickable touch targets `>= 24px` (WCAG 2.5.8; prefer `>= 28px`,
    primary actions `>= 36px`), set `aria-busy` during in-flight actions,
    provide `.mv-sr-only` labels for symbolic glyphs (`↑`/`↓`, overloaded
    limits), avoid overriding rich disclosure-button text with a redundant
    `aria-label`, and support `Escape` + focus restoration on inline
    confirm/disclosure bars.
- **Reduced motion & SVG performance:**
  - Guard every CSS `transition` and `animation` with
    `@media (prefers-reduced-motion: reduce)` and **match or exceed the
    animated rule's selector specificity** (e.g.
    `.mv-track-shell.is-pending .mv-fill`, not just `.mv-fill`).
  - Pause off-screen continuous SVG animations via `IntersectionObserver` and
    quantize dynamic animation durations to avoid continuous style churn.
- **Config, subscriptions, timers & bundle hygiene:**
  - Validate and normalize `setConfig()` against malformed YAML, reset cleared
    optional defaults and stale drafts/presets, and cancel timers and async
    generation guards in `disconnectedCallback()`.
  - Implement complete `_watchKey()` entity sets in `WidgetDataController` so
    `callWS`-fallback mode updates live without missing state transitions, and
    resolve UI language via `config.language` →
    `hass.locale?.language || hass.language` → `data.language`.
  - Gate periodic relative-time UI timers to visible timestamps +
    `document.visibilitychange`, use cached `Intl` formatters
    (`frontend/src/shared/format.ts`), and keep the eager bundle entrypoint
    (`index.ts` → `lazy_wrappers.ts` → `meta.ts` → `shared/format.ts`)
    Lit-free.
- **Languages & Quality Gates:** Maintain bilingual `en` + `de` catalogs in
  `custom_components/meltem_ventilation/locale/{en,de}.json`, synced into
  `frontend/src/generated/card_i18n.ts` via `make i18n-sync`, keep all
  template classes covered by `frontend/tests/css_parity.test.ts`, and verify
  every change against `make check` and `make test-browser`.
