# UI & UX Style Guide

This guide defines the visual, interaction, accessibility, Modbus-safety, and
bilingual (`en` / `de`) copy standards for all Meltem Modbus Lovelace cards
(`frontend/src/cards/`), shared UI components (`frontend/src/components/`), and
Python dashboard builders (`custom_components/meltem_ventilation/frontend/`).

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
- **Native drill-down over custom dialogs:** Prefer `hass-more-info`
  (`dispatchMoreInfo()`) over inventing duplicate history or entity dialogs.
- **Modbus bus protection is non-negotiable:**
  - Never trigger extra Modbus reads from WebSocket builders or UI hydration.
  - Never auto-enable disabled-by-default on-demand entities (`gateway_uptime`,
    `gateway_rf_*`, `external_input_*`, `heat_recovery_power`, etc.).
  - Sliders commit **only on release or keyboard change** (`<mv-airflow-slider>`
    `airflow-commit`) and prefer atomic `meltem_ventilation.set_airflow` writes
    over pairs of separate fan writes.
  - Surface `level_source` (`pending` / `target` / `measured`) and write
    confirmation outcomes (`confirmed` / `mismatch` / `unconfirmed` /
    `unverifiable` / `failed`) honestly.

---

## 2. Design Tokens & Semantic Air-Stream Palette

Every Lit card MUST include `MV_TOKENS` as the first entry in
`static override styles = [MV_TOKENS, ...]`.

| Token | Value / Fallback | Meaning |
| --- | --- | --- |
| `--mv-supply-color` | `var(--info-color, #0288d1)` | Supply air (`Zuluft`) |
| `--mv-extract-color` | `#f57c00` | Extract air (`Abluft`) |
| `--mv-outdoor-color` | `#26a69a` | Outdoor air (`Außenluft`) |
| `--mv-exhaust-color` | `#78909c` | Exhaust air (`Fortluft`) |
| `--mv-recovery-color` | `var(--success-color, #10b981)` | Heat recovery / optimal range |
| `--mv-intensive-color` | `#ef6c00` | Intensive ventilation override |
| `--mv-frost-color` | `#29b6f6` | Frost protection active |
| `--mv-co2-color` | `#8b5cf6` | CO₂ curve / air-quality series accent |

Use CSS logical properties (`inset-inline-start`, `border-inline-start`,
`margin-inline-start`, `text-align: start`) for layout alignment.

---

## 3. Contrast, Iconography & Typography

- **WCAG 2.1 AA in Light & Dark:** Body/chip text `>= 4.5:1`, graphical
  indicators `>= 3:1`. Avoid raw `--warning-color` / `--error-color` as body
  text on tinted boxes; pair `var(--primary-text-color)` with a semantic
  `<ha-icon>`, `3px` start border, and `10–14%` `color-mix()` background.
- **Calm visual hierarchy:** Keep `--mv-surface-subtle` softly blended with the
  active card surface so Light and Dark modes feel airy like native Home
  Assistant tile cards. Reserve filled `.mv-btn-primary` for the single primary
  call to action, use `.mv-btn-secondary` for secondary controls (avoiding
  permanent `.is-danger` red borders on resting controls such as **All Off**),
  and show the 3 px start status bar (`ha-card::before`) only for active
  special overrides/locks (frost protection, intensive ventilation, active
  cross-ventilation), warnings, errors, or stopped/offline states — omitting it
  during normal manual or automatic sensor-controlled operation.
- **100% MDI icons (`<ha-icon icon="mdi:...">`):** No system emojis in card UI.
  Set `aria-hidden="true"` on decorative icons paired with visible labels.
- **Readability floor:** Never render text smaller than `12px` (`--mv-font-xs`).
  Apply `font-variant-numeric: tabular-nums` to all airflows (`m³/h`),
  temperatures, CO₂, humidity, percentages, and timestamps.
- **Native units:** Always show airflow in `m³/h` (`0..97` for `M-WRG-S`,
  `0..100` for `M-WRG-II`), not raw percentages.

---

## 4. Card Hierarchy & Resilient States

1. **Tier 0 — Optional Header (`show_header !== false`):** Card icon + title +
   compact profile/status pill.
2. **Tier 1 — Active Alerts (`0px` when healthy):** Device error, unreachable
   unit, frost protection, stale/write issues, filter due — rendered at the top
   in a `role="status" aria-live="polite"` stack.
3. **Tier 2 — Primary Controls / Status:** Tactile `<mv-airflow-slider>`,
   quick/sensor mode selectors, and honest pending/measured feedback.
4. **Tier 3 — Capability-Gated Telemetry / Visuals:** Omit sections for sensors
   unsupported by the unit's profile (zero empty boxes).
5. **Honest States:** Zero-CLS pulsing skeleton (`aria-busy="true"`), calm empty
   state, `role="alert"` error box with **Retry** button, and explicit
   `Unavailable` / `Nicht verfügbar` labels when readings are stale or offline.

---

## 5. Responsive Layout, Accessibility & Quality Gates

- **360px Mobile Baseline:** Zero horizontal overflow
  (`haCard.scrollWidth <= haCard.clientWidth + 1`), verified in real Chromium
  via `npm run test:browser`.
- **Container Queries:** Use `@container` over `@media` viewport queries.
- **Tooltips (`<mv-tooltip>`):** Keep `overflow: visible` on `ha-card`; tooltips
  auto-clamp horizontally, flip top/bottom, and dismiss on `Escape` or outside
  tap.
- **Accessibility:** Keyboard-operable sliders/charts, `:focus-visible` rings,
  dynamic `aria-label` on visualizations, and `@media (prefers-reduced-motion: reduce)`.
- **Languages:** Bilingual `en` + `de` catalogs in
  `custom_components/meltem_ventilation/locale/{en,de}.json`, synced into
  `frontend/src/generated/card_i18n.ts` via `make i18n-sync`.
