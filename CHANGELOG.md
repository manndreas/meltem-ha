# Changelog

## Unreleased

### Added

- **Built-in Lovelace sidebar dashboard & custom core cards:** Automatically
  registers a live **Meltem** (`mdi:air-filter`) dashboard in the Home
  Assistant sidebar (with a new **Dashboard settings** toggle under
  **Configure** that applies immediately without reloading the Modbus
  connection), backed by typed WebSocket push subscriptions, Lovelace
  `custom:meltem-ventilation` dashboard/view/section strategies, and
  native-`m³/h` custom cards registered in the Home Assistant Card Picker:
  - **Responsive from `360 px` mobile to `100 %` full-width custom dashboards:**
    Container-query (`@container`) layouts adapt every custom card cleanly from
    narrow phones (`360 px`, zero horizontal overflow) up to full-width panel
    and wide section dashboards (2-zone desktop Whole-House command bar,
    side-by-side Humidity/CO₂ control curves, 2-column Cross-ventilation studio,
    2-column Filter maintenance + System health, side-aligned HRV KPIs, and
    single-row wide Room controls).
  - **Adaptive sidebar dashboard & native device pickers:** 3-tab top-level
    navigation (**Overview**, **Climate & HRV** — adapting to **History** on
    plain-unit setups — and **Maintenance & System**), with
    **Cross-ventilation** and per-unit **Room detail** as subviews (omitting
    the redundant room subview for single-unit setups by placing the balanced
    2-column room cockpit directly on Overview; expanding **Climate & HRV** to
    3 columns at `>= 3` climate units and inserting the compact room matrix at
    `>= 4`; switching Overview room cards to compact `tile` layout at `>= 7`
    units). Unit-scoped visual card editors use Home Assistant's native device
    picker filtered to Meltem ventilation units (excluding the gateway).
  - **`custom:meltem-room-card`** (`full`, `compact`, and native-HA `tile`
    layouts): coupled or unified compact inline split native-`m³/h` sliders
    (with floating drag-value bubbles, clickable scale ticks, hatched
    sensor-auto visuals, touch-friendly split heights, a 2-segment
    coupled/split toggle with one-tap balance equalization, and persistent
    per-room power-on airflow memory) committing atomically via
    `meltem_ventilation.set_airflow`, icon-aligned quick modes (`Low`,
    `Medium`, `High`), intensive override, unified blue capability-gated sensor
    control, zero-shift inline write confirmation and measured-vs-target
    feedback, alerts, and configurable `kpi_mode` (`all` | `overview` |
    `air_quality` | `none`, keeping Overview cards calm with core climate +
    filter alerts and room detail cards paired cleanly beside the HRV
    schematic).
  - **`custom:meltem-house-control-card`**: compact 2-zone desktop command bar
    pairing a unified supply/extract/balance strip (with house capacity
    utilization bars + tooltip and centered bidirectional balance gauge)
    alongside whole-house controls, header outdoor temperature chip
    (capability-gated, zero extra Modbus reads), compact filter-soon chip
    (`<= 30 d`), optional opt-in thermal recovery/loss chips, active
    cross-ventilation banner with one-tap return to balanced ventilation or
    **Sensor auto**, collapsible house alerts, segmented whole-house Meltem
    quick presets (**Low**, **Medium**, **High** with active-state highlight),
    whole-house **Auto** sensor-control button (`automatic` for `-FC`/`O/VOC-AUL`,
    `humidity_control` for `-F`, honestly skipping plain/offline units),
    whole-house **Intensive** override, a full-width expandable **Custom
    `m³/h`** disclosure slider, and calm **All Off** with inline confirmation.
  - **`custom:meltem-cross-ventilation-card`** & **Cross-ventilation** subview
    (reached via `meltem-house-control-card` when 2+ units are configured):
    3-way Supply / Unchanged / Extract room assignment, outdoor temperature
    context, real-time frost-protection and capacity guards (with visual slider
    capacity limit), smart 1-click read-only draft suggestions (summer cooling
    and CO₂/humidity air-quality relief, respecting frost/offline locks),
    auto-balance switch, live distribution preview matching
    `meltem_ventilation.set_cross_ventilation`, direction swap, read-only YAML
    scene `presets` plus up to 5 per-browser local favorites (`localStorage`,
    scoped per config entry), and one-tap return to balanced airflow or
    **Sensor auto**.
  - **`custom:meltem-heat-recovery-card`** in room detail views and the
    **Climate & HRV** tab (`-F`, `-FC`, `O/VOC-AUL`): 4-airstream hexagonal
    counterflow SVG+HTML heat-exchanger schematic (adapting to vertical
    top-to-bottom flow on narrow mobile and 3-column desktop cards) with room
    badge, flow-proportional animation (respecting `prefers-reduced-motion`),
    central HRV efficiency badge with `calculation_status` tooltip, `ΔT`
    temperature gain, dehumidification margin (`g/m³`), and opt-in thermal
    `W`/`kWh` KPIs.
  - **`custom:meltem-climate-chart-card`** & **Climate & HRV** / **History**
    tab: interactive `6h`/`24h` (`history`) and `7d`/`30d` (`recorder`
    statistics) SVG trend charts for single-room or whole-house (`scope: house`)
    airflow, HRV temperatures (with shaded `ΔT` gain), multi-room comparison
    curves (Room `°C`, Humidity, CO₂, VOC, HRV `%` with an 8-color
    color-blind-friendly palette, dash patterns, room legend toggles, and
    sorted crosshair spread readout), room humidity `% RH` ↔ `g/m³` toggle,
    opt-in thermal power (`W`) curves (room & gateway), dashed configured
    starting-point lines, peak-preserving downsampling, unit switching, and
    pointer/keyboard scrubbing.
  - **`custom:meltem-climate-matrix-card`**: compact live room-by-room
    comparison table (mode chip, `m³/h`, `°C`, `% RH`, CO₂/VOC, HRV `%`,
    dehumidification status) with room-subview or `more-info` drill-down,
    auto-inserted into **Climate & HRV** at `>= 4` climate units and available
    standalone in the Card Picker.
  - **`custom:meltem-unit-settings-card`** in room detail views: collapsible
    humidity and CO₂ sensor-control curves (collapsed by default with compact
    trigger/level summaries, active-mode badges, optional `show_unit_badge`,
    and live readings; optional `default_expand_curves: true`), visual curve
    plots with live measured markers, instant `min ≤ max` validation, batched
    Modbus-safe sequential saving, and a collapsible strictly opt-in **230 V
    external input** section.
  - **`custom:meltem-filter-maintenance-card`** &
    **`custom:meltem-system-health-card`** in the **Maintenance & System** tab
    (balanced 2-column split and independent standalone Card Picker cards):
    resident-focused urgency-sorted filter countdown bars with estimated due
    dates and opt-in operating/fan hours (`meltem-filter-maintenance-card`,
    paired with a titled 24-hour system `logbook`), separated cleanly from
    gateway Modbus link KPIs (transport type, online vs. reported units,
    response time, 5-minute success rate, last answer age, plus strictly opt-in
    RF load/messages and uptime), expandable per-unit read-group and
    write-confirmation health with redacted errors, collapsible opt-in
    cumulative communication counters with inline-confirmed reset, and admin
    quick links to Integration options / Repairs / Gateway diagnostics
    (`meltem-system-health-card`).
  - **`meltem_ventilation.export_dashboard_config` action:** Exports the
    generated multi-view dashboard or any single view (`overview`,
    `cross-ventilation`, `climate`, `maintenance`, `room`) as editable YAML or
    JSON without issuing any Modbus requests.
- **Airflow coupling switch:** Added a per-unit **Link supply and extract air**
  switch (off by default for backwards compatibility, restored across restarts).
  When enabled, adjusting or toggling either **Supply air** or **Extract air**
  applies balanced airflow to both directions in one Modbus write and switches
  both fans off together.
- **Interactive new-units repair flow:** Newly detected gateway units now raise
  a fixable repair notice so all newly paired units can be probed and added in
  one step directly from **Settings** → **System** → **Repairs**.
- **Dashboard guide:** Added comprehensive documentation for the built-in
  sidebar dashboard, Lovelace strategies, all nine custom cards, YAML/JSON
  export, and copy-pasteable standard Home Assistant card examples in
  [docs/DASHBOARD.md](./docs/DASHBOARD.md).
- **Documentation & visual overview:** Overhauled [README.md](./README.md) with
  a theme-adaptive light/dark architecture diagram
  (`docs/images/how-it-works-{light,dark}.svg`) and screenshot gallery across
  [README.md](./README.md), [docs/DASHBOARD.md](./docs/DASHBOARD.md), and
  [docs/SETUP.md](./docs/SETUP.md), along with a reproducible local capture
  script (`make screenshots`).

### Changed

- **Unified & faster CI/CD pipeline (`uv.lock`, strict `mypy`, release notes):**
  Migrated Python dev/screenshot dependencies from `requirements-test.txt` to
  `pyproject.toml` `[dependency-groups]` + `uv.lock`, made `manifest.json` the
  single version source of truth (`dynamic = ["version"]`), extended
  `mypy --strict` and Ruff (`BLE`, `C901`, `RUF100`) across `custom_components`,
  `tests`, and `tools` (removing the duplicate Pyright job), ported non-mutating
  `frontend/build.mjs --check` with atomic swaps, sped up `test_mock_gateway.py`
  by 71% via loopback bus-timing overrides, added PR path filtering,
  `.mypy_cache` caching, version-pinned Playwright headless-shell caching,
  `ubuntu-slim` glue runners, a PR screenshot-staleness hint, `Marketplace Validation`
  job naming, Dependabot `uv` +
  `npm` tracking, `CHANGELOG.md` release-note extraction in `release.yml`,
  GitHub auto-merge support, and fast local developer targets (`make sync`,
  parallel `make check`, compact `make check-ai`, `make check-changed`,
  `make pre-push`, `make install-hooks`, and `make ship`).
- **Lossless WebP documentation screenshots & faster parallel capture:**
  Migrated all 20 light/dark documentation screenshots under
  `docs/images/screenshots/` from PNG to lossless RGB WebP (−59% total size)
  and refactored `tools/capture_screenshots.py` to parallel `async_playwright`
  with persistent HTTP/WebSocket API setup, client-side SPA navigation,
  Shadow-DOM readiness checks, full read-group readiness before capture,
  pipelined WebP encoding, and `--workers`/`--theme`/`--only` CLI flags.
- **Home Assistant `2026.12.3`, toolchain upgrades, DIN 5008 typography & dead-code cleanup:**
  - **Breaking:** Requires Home Assistant `2026.12.3` or newer (migrated
    `homeassistant.helpers.typing.UNDEFINED` to `Undefined`, bumped pinned
    `modbus-connection[tmodbus]` to `4.12.8`, `tmodbus` to `1.1.0`, `pymodbus`
    to `3.13.1`, `habluetooth` to `7.2.1`, TypeScript to `7.1.2`, Biome to
    `2.6.12`, Ruff to `0.17.8`, mypy to `2.5.0`, Playwright to `1.66.1`, and
    `markdownlint-cli2` to `0.25.0`, and added Playwright Chromium binary
    caching in CI).
  - **DIN 5008 & German typography compliance:** Added non-breaking spaces
    (`\u00a0`) before German `%`, `m³/h`, `ppm`, `°C`, `dBm`, and abbreviated
    units (`Min.`, `Std.`, `ca.`, `z. B.`, `Nr.`), standardized bare numeric
    slashes (`40/30 m³/h`), hyphenated German compounds (`Meltem-M-WRG-Geräte`,
    `Home-Assistant-Recorder`, `Geräteschlüssel`), used typographic minus (`−`)
    for negative RSSI values, localized dash separators (` – ` in DE vs. ` — `
    in EN), and fixed card language precedence (`config → hass.locale →
    payload`).
  - **Dead code & deprecated CSS cleanup:** Removed unused WebSocket label
    override/caching shims, unused coordinator/widget/logic helpers, unused CSS
    custom properties, and deprecated `clip: rect(0, 0, 0, 0)` rules (replaced
    with centralized `.mv-sr-only` using `clip-path: inset(50%)` and standard
    `appearance: textfield`).
- **Per-user sidebar dashboard language, live entity sync & AA contrast:**
  The built-in **Meltem** sidebar dashboard now delegates rendering to the
  `custom:meltem-ventilation` Lovelace strategy so each connected browser
  renders views and headings in its own Home Assistant profile language,
  refreshes live when Meltem entities are enabled, disabled, or renamed, avoids
  empty-dashboard flashes during config reloads, and refines Light-mode primary
  icon, hover-link, and muted-chip contrast to WCAG 2.1 AA.
- **Localization focus (`en` / `de`):** Streamlined translations to English and
  German (`en`, `de`) across config flows, entities, and the new runtime
  dashboard/frontend localization catalog, removing unused community locales.
- **Setup, options, and subentry flows:** Added a local serial port picker with
  custom-value entry, field-specific connection validation errors, an
  experimental label for Modbus TCP (MBAP), `M-WRG-S` profile preselection when
  the older product family is detected, per-unit detected-sensor hints in
  profile forms, descriptive unit labels in the **Add unit** radio list, and
  clearer **Change request rate** guidance with `1/s` unit display.
- **Safe rescan removal:** Renamed **Scan for new units** to **Rescan gateway
  units** and changed the missing-unit confirmation step to default to keeping
  missing units rather than deleting them on submit.
- **Grouped missing-sensor repairs:** Multiple missing sensors on the same unit
  now consolidate into a single repair notice per unit, and submitting an
  unchanged profile in the repair flow displays an inline hint instead of
  silently clearing and re-raising the notice.
- **Services and automation targets:** Excluded the gateway device from the
  **Filter change due** trigger and condition pickers, lowered the
  `set_cross_ventilation` default airflow from `50` to `30 m³/h` with a
  calculation example, and reported already-updated units when a multi-unit
  service write fails mid-way.
- **Entities, icons, and translations:** Used each unit's renamed Home
  Assistant device name across error toasts, gateway aggregate attributes, and
  System Health; moved **Sensor control** from Configuration to primary
  Controls; grouped **Filter change due** with **Days until filter change**
  under Diagnostics; exposed `calculation_status` on **Heat recovery
  efficiency**; switched coarse 10 % control-level numbers to slider mode;
  added state-aware icons for **Dehumidification possible**, **Quick mode**,
  **Sensor control**, and **Link supply and extract air**; aligned
  **Total airflow balance** naming and fixed singular/plural wording across
  English and German.

### Removed

- **Breaking — Replaced combined `custom:meltem-health-maintenance-card` with
  dedicated Filter Maintenance & System Health cards:** Removed
  `custom:meltem-health-maintenance-card`, the `meltem_ventilation/maintenance_overview`
  WebSocket command, and `section: "maintenance"` in the Lovelace section
  strategy in favor of two focused standalone cards and endpoints:
  - Replace `type: custom:meltem-health-maintenance-card` in manual dashboards
    with `type: custom:meltem-filter-maintenance-card` (resident filter
    countdowns & operating hours) and/or `type: custom:meltem-system-health-card`
    (gateway Modbus telemetry, per-unit read/write health, cumulative counters,
    and admin links).
  - Replace `section: maintenance` in `custom:meltem-ventilation` section
    strategies with `section: filters` and/or `section: system_health` (the
    built-in sidebar dashboard and `view: maintenance` view strategy update
    automatically).
  - Replace WebSocket calls to `meltem_ventilation/maintenance_overview` with
    `meltem_ventilation/filter_maintenance` and `meltem_ventilation/system_health`.
- **Unused community locales:** Removed the 8 unused community translation files
  (`ar`, `es`, `fr`, `it`, `pl`, `pt`, `tr`, `uk`) to focus maintenance on
  English (`en`) and German (`de`). Home Assistant instances using other
  languages automatically fall back to English.

### Fixed

- **Frontend reduced-motion specificity, chart boundary anchoring, typography/baseline alignment, Chromium matrix & docs/screenshots sync:**
  Fixed a CSS specificity bug in `<mv-airflow-slider>` where the pending pulse
  animation (`.mv-track-shell.is-pending .mv-fill`) continued running under
  `@media (prefers-reduced-motion: reduce)`; fixed `parseHistorySeries()` in
  `custom:meltem-climate-chart-card` to project pre-window
  `include_start_time_state` readings onto `windowStartMs` (eliminating left-edge
  plot gaps) and carry the last finite reading forward to the exact
  `unknown`/`unavailable` outage start timestamp (preserving constant-airflow
  history across brief HA restarts); unified polymorphic `<button>`/`<div>` KPI
  tile and `.mv-chip` box/line-height metrics, consolidated all compact/secondary
  card pills onto shared `.mv-chip.is-compact`/`.is-muted`/`.mv-chip-truncate`
  primitives with optical `+0.5 px` Roboto vertical padding and
  `--mv-warn-accent` WCAG AA icon tinting, fixed `Filter maintenance` row
  chevron/label centering via a 2-layer baseline wrapper and constrained
  `.mv-drill-icon` box with RTL mirroring, refined flush-left room metric rows
  and symmetric card footers, split-airflow hero sizing (`m³/h`), value+unit
  input baselines (`%` / `ppm`), crisp primary-text info banners, and wrapped
  mobile header badges across the card suite; added a static CSS-class parity
  guard (`frontend/tests/css_parity.test.ts`), expanded the real-Chromium
  browser verification matrix (`vitest.browser.config.ts`,
  `frontend/tests/browser/*.browser.test.ts`) across `360 px`–`1280 px`,
  Light/Dark themes, RTL mirroring, open tooltips, `Escape` dismissal, keyboard
  `:focus-visible`, sub-pixel KPI/filter-row baseline and chip-height/padding
  checks, and Playwright `prefers-reduced-motion: reduce` emulation; synchronized
  [docs/DASHBOARD.md](./docs/DASHBOARD.md) and
  [docs/dev/UI_STYLE_GUIDE.md](./docs/dev/UI_STYLE_GUIDE.md), pinned
  `tools/capture_screenshots.py` to a deterministic fixed clock (`time-machine`
  and Playwright `page.clock.set_fixed_time`), and refreshed all Light/Dark
  documentation screenshots.
- **Cross-ventilation card resilience, write confirmation, config guards, RTL, and accessibility:**
  Surfaced gateway-offline states explicitly in
  `custom:meltem-cross-ventilation-card` with a red `"Gateway offline"` header
  pill and a Tier-1 error alert so disabled Start/Resume controls are always
  explained (even with `show_header: false`); rendered per-unit
  `level_source` (`pending`) and `write_status` (`pending` / `mismatch` /
  `unconfirmed` / `unverifiable` / `failed`) chips with `<mv-tooltip>` details,
  an honest `"Confirming via Modbus…"` indicator in the active banner, and a
  top-level write-issue alert (with `"sent"` confirmation toasts); validated
  and normalized `setConfig()`, YAML `presets`, and unit reference matching
  against malformed/scalar inputs while resetting cleared defaults and stale
  active presets; kept slider bounds, readout, and distribution plan in sync
  on all-`M-WRG-S` (`97 m³/h`) houses across both `default_airflow` clamping
  and presets exceeding `97 m³/h`; hydrated active cross-ventilation roles,
  target airflow, and auto-balance mode via `draftFromActiveCrossVent()`
  without overwriting user edits; fixed RTL switch thumb translation
  (`:host(:dir(rtl))`), logical switch padding, and mirrored preview arrow;
  aligned `computeCrossVentCardTone()` and `computeCrossVentStatusPill()` with
  the style guide (omitting the resting grey bar, showing `"Select rooms"`
  until both sides are assigned, and surfacing `device_missing`, `offline`, and
  write issues); implemented live `callWS`-fallback `_watchKey()` tracking and
  migrated chrome/post-load errors to `chrome.ts`; added
  `prefers-reduced-motion` transition guards, `>= 3:1` inactive switch-track
  contrast, and `text-align: start` for narrow wrapped buttons; added
  screen-reader labels for `↑`/`↓` airflow indicators and overloaded preview
  pills, `role="group"` + `aria-pressed` on scene presets, distinct tooltip
  accessible names, `aria-invalid` / `aria-describedby` soft-limit feedback on
  `<mv-airflow-slider>`, persistently mounted status/alert live regions, and
  `aria-busy` on in-flight Start/Update/Resume actions; disabled the capacity
  quick-fix action while busy with wrapped `360 px` alignment, guarded
  impossible `0 m³/h` group ratios, updated the CTA label to `"Update
  cross-ventilation"` when active, pre-validated frost/offline/missing-device
  issues on single-sided assignments, and removed the unused `issue_need_both`
  translation key.
- **Heat recovery card responsive sync, WCAG contrast, RTL mirroring, accessibility, and animation performance:**
  Observed `<ha-card>` content-box width synchronously instead of `:host` in
  `custom:meltem-heat-recovery-card` so wide/narrow SVG orientation matches
  `@container (max-width: 420px)` across `421–454 px` card widths without an
  initial mobile flash; mirrored the exchanger SVG horizontally in RTL
  (`:host(:dir(rtl))`) so airstreams and arrowheads align with flipped CSS Grid
  columns; fixed WCAG 2.1 AA text contrast by keeping positive dehumidification
  values at `var(--primary-text-color)` and replacing `.mv-hrv-node.is-idle`
  container opacity dimming with desaturated chrome; converted the
  dehumidification KPI tile to a full-tile accessible `<button>` with an
  outside absolute-positioned `<mv-tooltip>` sibling to eliminate tiny inline
  touch targets and hit-area overlap; restricted `schematicAirflows()` target
  fallback to `level_source === "pending"` so missing measured flow renders
  honestly as idle/unavailable; aligned `computeHrvCardTone()` with the style
  guide and `room-card` (omitting the stripe during normal operation, using
  `red` for offline and `blue` for frost protection or one-sided flow) and
  matched `.is-good` to the rounded integer efficiency; selected thermal KPI
  drill-down entities to match the displayed power or energy value; rendered a
  Tier-1 offline alert when `show_header: false`, offline tooltip wording, and
  inline post-load WebSocket refresh error banners via `chrome.ts`; prevented
  unit wrapping in narrow KPI/stream tiles and raised the side-panel 2-column
  KPI breakpoint to `1280 px`; kept the alert live region persistently mounted,
  removed duplicate native `title` tooltips and added core-badge hover/hit-area
  padding, and switched negative summer `ΔT` cooling KPIs to
  `mdi:thermometer-minus` with localized cooling copy; paused off-screen flow
  animations via `IntersectionObserver`, isolated SVG paint with
  `contain: layout paint`, and quantized flow speed durations into 5 buckets;
  normalized `setConfig()` YAML inputs, expanded fallback `_watchKey()` entity
  coverage, fixed live `hass.language` precedence and `formatPercent`/finite
  guards, deduplicated wide/narrow SVG and thermal KPI templates, and
  documented `show_unit_badge` in `docs/DASHBOARD.md`.
- **Filter maintenance & System health cards CSS consolidation, localization, timer gating, and style-guide polish:**
  Migrated `custom:meltem-filter-maintenance-card` and
  `custom:meltem-system-health-card` buttons, confirmation bar,
  KPI grid/tiles, callouts, pills/badges, loading skeleton, error boxes, and
  empty states onto shared `MV_*` design-system primitives (`MV_BUTTON_STYLES`,
  `MV_CHIP_STYLES`, `MV_CONFIRM_BAR_STYLES`, `MV_KPI_TILE_STYLES`,
  `MV_ALERT_STYLES`, `MV_STATUS_TONE_STYLES`, and `chrome.ts`), removing ~580
  lines of duplicated CSS and duplicate `@keyframes mv-pulse`, adding semantic
  `tone-*` card accent stripes (`is-chrome-state` during loading/error/empty),
  completing `prefers-reduced-motion` transition guards, and displaying an
  explanatory hint when cumulative diagnostics are enabled with zero active
  counter sensors; disambiguated Humidity vs. CO₂ control-setting command
  labels, moved RF age duration units into `locale/{en,de}.json`, applied
  locale-aware integer grouping (`formatInteger`) across cumulative counters,
  operating/fan hours, and RF message counts, switched dates and cross-year
  estimated filter due dates to cached `formatDateTime()`, and refined English
  (`"{count} failed"`) and German (`"Aktuelle Gruppen ausblenden"`) copy; and
  gated the 10-second relative-timestamp timer to views with visible relative
  timestamps alongside a cleaned-up `visibilitychange` refresh on tab return.
- **Filter maintenance & System health accuracy, monotonic filter bar, drill-downs, accessibility, and responsive layout:**
  Included the default-enabled `error_status` flag in unit fault detection,
  overall health classification, fallback entity watching, and expanded unit
  diagnostics so active unit errors never display under a healthy status;
  resolved startup and status contradictions by adding a `"waiting"` header
  state, aligning gateway success-rate (`< 98 %`), backoff (`> 0 s`), and
  timeout thresholds, decoupling `"fault"` from `"stale"` on unit rows,
  keeping `0/0` unit tiles neutral, and showing `"Unavailable"`, `"Waiting"`,
  or `"{ok}/{total} OK"` instead of `"All OK"` when filter readings are
  missing; switched filter progress bars to a monotonic `0 % → 100 %` usage
  scale with indeterminate ARIA attributes when unknown; aligned read-group
  row styling with issue counts (`Retrying` vs. `Unsupported` optional groups);
  added interactive `hass-more-info` drill-down chips for active fault flags
  and all enabled unit diagnostic entities; kept `.sh-kpi-value` text at
  `var(--primary-text-color)` with semantic dots and WCAG AA contrast;
  removed overriding `aria-label` on `.sh-unit-summary` so
  screen readers announce unit status and fault badges alongside
  `aria-controls`; enforced `>= 28 px` interactive touch targets and added
  `Escape` dismissal, focus restoration, and non-wrapping `role="status"` on
  the counter-reset confirmation bar; added `container-type: inline-size` to
  the card containers so nested KPI and read-group
  grids never crush on narrow panes; degraded unbacked optional gateway chips
  to non-interactive `<span>` elements; gated relative `room-*` links behind
  opt-in `room_navigation_enabled: true` (set automatically on the Meltem
  dashboard) with native `hass-more-info` fallback on standalone dashboards;
  and added guarded `setConfig()`, full fallback `_watchKey()` + post-reset
  refresh, and post-load WebSocket error banners.
- **Climate chart card mobile touch scrubbing, accessibility, contrast, and layout polish:**
  Preserved touch-pinned crosshairs across `pointerleave` on mobile screens
  with second-tap and outside-tap dismissal, and dynamically clamped
  `.mc-tooltip` strictly within plot bounds so scrubbing never overflows at
  `360 px` or covers the Y-axis; completed WAI-ARIA `tablist`/`tab`/`tabpanel`
  semantics with roving `tabindex` and RTL-aware arrow/Home/End keyboard
  navigation, replaced `role="img"` on the keyboard-operable plot with
  `role="application"` and localized `aria-roledescription`, added contextual
  `aria-label`s for the range switcher and legend tooltips, enriched plot
  `aria-label` with target name and observed bounds, and gated `.mc-sr-live`
  (`aria-atomic="true"`, including balance/`ΔT`/`7d` min–max details) to
  keyboard and touch scrubbing; eliminated tab-switch layout shift by keeping
  the previous metric rendered dimmed under `.is-stale` while loading and
  switched all chart colors and fills to contrast-safe `MV_TOKENS`-derived
  variables (`>= 3:1` in Light and Dark themes); added cross-day date labels
  for `24h` tooltips, whole-house unavailable wording, recovery unit-selector
  headers on `unit_not_found`, non-duplicate threshold labels, narrow-card
  (`<= 340 px`) quarter X-axis label hiding, series-matched plain-unit `7d`
  min–max fills, and `cardMeta(...).cardSize` delegation.
- **Climate chart card lifecycle, outage gaps, units, and scrubbing performance:**
  Fixed a reconnect bug where disconnecting `custom:meltem-climate-chart-card`
  during an in-flight history fetch left the chart permanently stuck empty;
  kept the unit selector dropdown bound to the newly chosen target during unit
  switches with a loading skeleton, cleared stale series errors, and surfaced
  post-load WebSocket errors with working retry; preserved `unavailable`/
  `unknown` history outages and `7d` hourly statistics gaps (`> 1.5 h`) as
  disjoint SVG line, area, min–max, and temperature-gain segments instead of
  bridging gaps with interpolated values; traced crossing outdoor/supply
  temperature-gain polygons cleanly without over-filling rectangles; aligned
  `7d` multi-series Y-axis scaling and toolbar ranges with rendered means
  (excluding hidden hourly `min`/`max` extremes); disabled end-clamped
  crosshair interpolation so partial series never render floating dots or
  fabricated tooltips; anchored history windows and live point timestamps to
  `WidgetDataController.serverNowMs()` with `visibilitychange` refresh on tab
  return; normalized `setConfig()` YAML parameters, preserved user tab/range
  selections across unrelated config updates, and clamped unsupported
  `default_metric` changes to available metrics; honored Home Assistant display
  units (`°F`, `ft³/min`, `L/s`, `m³/min`) across axes, tooltips, live
  fallbacks, and `recorder/statistics_during_period` requests; and memoized
  chart geometry, cached `Intl.DateTimeFormat` formatters, and cached watched
  entity keys so pointer scrubbing avoids redundant SVG recomputations.
- **Whole-house card bulk-command safety, write status, accessibility, and RTL polish:**
  Filtered bulk quick-mode, intensive, and balanced-airflow targets to online
  units, disabled whole-house controls when zero units are online, executed
  bulk quick-mode and intensive writes sequentially with stop-on-error partial-
  failure reporting, and reported actual targeted unit counts in busy badges,
  All-Off confirmations, and honest sent-command toasts; prevented simultaneous
  `All Off` and `Intensive` active highlights, ignored sensor-controlled units
  idling at `0 m³/h` when computing `All Off`, required unanimous online units
  before highlighting whole-house presets, and surfaced partial Intensive
  overrides via the amber card stripe and `aria-pressed="mixed"` (targeting
  only inactive units on activation); gated relative `room-*` alert links
  behind opt-in `room_navigation_enabled: true` (set automatically on the
  built-in Meltem dashboard) so standalone cards fall back cleanly to native
  `hass-more-info`; surfaced aggregate pending-confirmation and write-issue
  badges with tooltips; enforced `min=1` and sanitized/clamped values on the
  Custom airflow slider while preserving input on failed writes; expanded
  fallback entity watching with post-action refresh and post-load WS error
  banners; hardened keyboard `Escape`/focus return on the All-Off confirmation
  bar and Custom panel, added unique alert action labels, `<mv-tooltip>` hints,
  non-button static KPI tiles, AA contrast and `32 px` height on the
  Cross-vent link, calm resting styling on `All Off`, RTL balance-center and
  chevron mirroring, and `tabular-nums` on live action buttons.
- **Room card safety, accessibility, contrast, and layout polish:** Preserved
  unknown (`null`) airflow readings honestly as `—` instead of collapsing them
  to `0 m³/h` ("Off") and blocked split-mode writes whenever the opposite
  direction target is unknown; bound `<mv-airflow-slider>` with `live(...)` and
  disabled/cancelable commit guards while busy so previews and slider thumbs
  never desynchronize; rendered split airflow numbers in high-contrast
  `var(--primary-text-color)` with colored directional arrows and semantic
  Supply/Extract ARIA labels (WCAG AA); removed contradictory `aria-pressed`
  attributes on dynamic-label Power and Coupled/Split buttons; prevented false
  `Confirmed` flashes on in-memory `link_airflow` toggles and timestamp-gated
  readback confirmation; treated sensor-controlled units idling at `0 m³/h` as
  active rather than stopped; aligned coupled slider position during one-sided
  operation (`0 / 50`), matched VOC drill-downs to the displayed supply/extract
  sensor, matched `fan.set_percentage` fallback rounding to Home Assistant's
  `M-WRG-S` (`97 m³/h`) range, and short-circuited no-op Off/preset clicks;
  eliminated mid-drag `→ Manual` slider layout shifts and widened the narrow
  hero wrap breakpoint; added a persistent `role="status"` write live region,
  `>= 28 px` KPI touch targets, room-scoped detail button labels, post-load WS
  error banners, full fallback telemetry entity watching, localized missing
  target errors and accurate `hrv_fans_stopped` copy, `prefers-reduced-motion`
  transition guards, and decomposed `render()` into focused section helpers.
- **Unit settings card layout, accessibility, SVG readability, and drill-downs:**
  Added named `@container us-section` queries so 3-field stepper grids switch
  cleanly to 1+2 columns on both narrow single-column (`441–510 px`) and
  2-column desktop (`780–1020 px`) layouts without crushing inputs; replaced
  `title`-only write-status spans with accessible `<mv-tooltip>` popovers and
  `role="img"` labels; scoped Humidity, CO₂, and External Input ARIA labels,
  added `role="group"`, `aria-invalid`, `aria-describedby`, `aria-controls`,
  AA stepper hover contrast, and a visible `:focus-visible` ring on
  `.us-num-wrap`; switched CO₂ curve accents to `--mv-co2-color`, rendered SVG
  level labels in high-contrast `var(--primary-text-color)` at `>= 12 px` even
  on `360 px` viewports, and removed the heuristic ramp-end axis tick; replaced
  the inline card toast with native Home Assistant `showToast()` notifications
  and added `hass-more-info` entity drill-downs on setting labels and live
  sensor badges; fixed German/English `%` spacing and removed spatial wording
  from `manual_mode_hint`; displayed the unit room name in standalone card
  headers alongside the optional profile badge; and computed `getCardSize()`
  dynamically from supported curves and disclosure state.
- **Unit settings card safety, lifecycle, and state handling:** Prevented a
  permanent `_saving` UI deadlock when `custom:meltem-unit-settings-card`
  disconnects or switches target units mid-save; blocked saves and aborted
  in-flight multi-write batches whenever the unit or owning read group goes
  offline or a curve `min`/`max` partner value is unknown; prevented optimistic
  `_applied` values from overriding immediate Modbus readbacks or showing a
  green "Saved" toast when a write settles with `mismatch`/`unconfirmed`/
  `failed`; preserved in-progress keyboard input across incoming WebSocket
  pushes; aligned `.is-dirty` indicators with `computeDirtyKeys()`; eliminated
  the pre-`hass` "Unit not found" flash; surfaced explicit offline alerts on
  both curve and plain units, dismissible action errors, and post-load refresh
  error banners; and expanded `callWS`-fallback watching to unit connectivity,
  operation mode, and live sensor entities.
- **Frontend shared accessibility, tokens, formatters, and editor defaults:**
  Fixed the invisible keyboard focus ring on `<mv-airflow-slider>` (invalid
  `outline: 2px solid var(--mv-focus-ring)` syntax), sanitized slider bounds and
  added RTL tick/marker alignment, `softMax === min` support, cancelable commits,
  and Shadow-DOM `aria-describedby` support; hardened `<mv-tooltip>` to dismiss
  pinned popovers on keyboard `Tab` navigation and re-clamp on viewport resize;
  added `--mv-co2-color`, fixed WCAG AA hover contrast on secondary/retry/icon/
  tooltip buttons, fixed `.mv-select` RTL chevron positioning, added wrapping
  and `prefers-reduced-motion` guards in `tokens.ts`, and elevated cards with
  open tooltips on iOS Safari; optimized `WidgetDataController` to avoid
  `JSON.stringify()` allocations on every HA state tick and removed redundant
  double `requestUpdate()` calls; added shared locale-aware integer, signed
  decimal, and cached date formatters; centralized `CardTone`, `ChipTone`,
  `DEFAULT_BALANCED_RETURN_AIRFLOW`, and Lit chrome helpers; localized lazy
  card chunk error fallbacks with `:focus-visible` styling and accurate per-card
  `getCardSize()`; and aligned visual editor defaults and HA-language detection
  in `meta.ts`.
- **Frontend WebSocket security and payload contracts:** Hardened WebSocket
  admin checks to fail closed when connection user metadata is missing, gated
  the unit settings `device_url`, raw setting write errors, and cumulative
  diagnostic counter reset handle behind Home Assistant admin permissions,
  surfaced the default-enabled unit `error_status` flag in the System health
  payload, added localized readback mismatch/timeout details and retention
  expiry across room, settings, cross-ventilation, and system health payloads,
  prevented stale quick-mode/operation-mode leaks during pending airflow writes,
  and narrowed climate history metadata subscriptions to room updates.

## 6.0.2 - 2026-12-18

### Fixes (6.0.2)

- **Availability and polling reliability:** Prevent gateway-side RF diagnostic
  reads from falsely marking an unreachable unit as available or updating
  **Last successful update**, while keeping bridge-local RF diagnostics and
  **Modbus slave ID** available during unit RF outages. Restore normal polling
  speed immediately when a silent unit answers again, avoid hour-long stalls
  after a read-recovery pause, and treat an unset gateway **UTC clock** (`0`)
  as unknown.
- **Ventilation controls and command confirmation:** Fix false mismatches and
  display flicker when switching units off, changing quick modes, or cancelling
  intensive ventilation; preserve restored fan speeds across restarts and
  intensive overrides; and align `meltem_ventilation.set_cross_ventilation`
  frost-protection checks and multi-unit airflow distribution across mixed
  `M-WRG-S` / `M-WRG-II` groups.
- **Setup, rescans, and repairs:** Prevent gateway rescans from reusing a
  removed unit's entry when a newly paired unit takes its former Modbus
  address, ensuring the removal confirmation dialog is shown. Report connection
  errors accurately instead of "no units found" during setup and rescans,
  validate edited serial and network endpoints more strictly, and keep
  missing-sensor and new-unit repair notices in sync across reloads and profile
  changes.
- **Sensors, thermal energy, and automations:** Restore saved cumulative heat
  recovery and heat loss energy totals before live updates begin and use
  monotonic timing so clock adjustments cannot skew energy totals or command
  timeouts. Keep the **Filter change due** trigger and condition working when a
  user customizes the sensor's **Show as** type, and report unsupported sensor
  control modes as `unknown`.
- **Diagnostics, privacy, and shutdown:** Harden redaction of hostnames, IPv6
  addresses, Windows COM ports, and entry titles in diagnostics downloads and
  System Health, limit live diagnostics gateway probes to a 10-second timeout,
  and stop pending waits and flush communication counters cleanly on unload.
- **Icons and translations:** Let Home Assistant render state-aware icons for
  connectivity and generic problem binary sensors, add state-aware icons for
  **Read health** and **RF communication status** (along with missing entity
  and automation icons), and align options and localized strings with each
  unit's **Change profile** action.

### Other Changes (6.0.2)

- Harden the standalone hardware CLI tools and local mock gateway (`tools/`),
  expand automated test coverage to 99.1%, bring user and developer
  documentation in line with current behavior, and harden CI, CodeQL, and
  release workflows.

## 6.0.1 - 2026-12-14

### Fixes (6.0.1)

- Restore split air-quality register reads on `-F` and `-FC` units so they no
  longer request unfitted registers (`41007`/`41008`) that caused missing
  humidity and temperature readings on `M-WRG-S (-F)` units in `6.0.0`.
- Restore the separate `air_quality` read-health group so a refused humidity,
  CO2, or VOC read leaves temperature entities available; derived
  **Absolute extract/supply air humidity** and **Dehumidification possible**
  entities now require both the `temperature` and `air_quality` read groups.
- Fix `outdoor_air_temperature` being skipped during temperature-only refreshes
  (it is read in the same `41000..41005` block as the other temperatures).
- Restore `5.1.0` changes accidentally reverted in `6.0.0`: RTU-over-TCP port
  translations (including default `5020`), README type-plate table,
  `gateway_connection.py` cleanup, MBAP mock bridge exception/timeout options
  (`--mbap-bridge-exceptions`, `--mbap-response-timeout`), and the CodeQL
  workflow, and reset stray executable file permissions.

## 6.0.0 - 2026-12-07

### Breaking Changes (6.0.0)

- **Breaking:** The optional external control input entities
  (`external_input_level`, `external_input_on_delay`, `external_input_run_on`)
  are now configurable `number` entities instead of read-only `sensor`
  entities. Old `sensor` registry entries are removed automatically on startup;
  update any dashboards or automations that referenced them to use the `number`
  entities.

### New Features (6.0.0)

- **Ventilation service actions:** Add `meltem_ventilation.set_airflow` to set
  supply and extract airflow directly in `m³/h` in a single command per unit,
  and `meltem_ventilation.set_cross_ventilation` to run paired groups of units
  in supply-only and extract-only cross ventilation with optional total-airflow
  balancing and a frost-protection check.
- **Heat recovery, heat loss, and dehumidification entities:** Add
  **Dehumidification possible** and **Heat recovery efficiency** (`%`), plus
  optional (disabled-by-default) **Heat recovery power** (`W`), **Recovered
  heat energy** (`kWh`), **Heat loss power** (`W`), and **Lost heat energy**
  (`kWh`, persisted across restarts for the Home Assistant Energy dashboard) on
  `-F` and `-FC` profiles and matching gateway totals without extra Modbus
  requests.
- **Writable external control input settings:** Promote the optional external
  control input airflow, switch-on delay, and run-on time (`42007..42009`) to
  writable configuration `number` entities with step normalization and readback
  confirmation.
- **Reset diagnostic counters:** Add an optional gateway button to clear
  persisted cumulative communication counters and start a new measurement
  period without removing the integration entry.
- **Interactive sensor repairs:** Missing-sensor repair notices can now update
  the affected unit's model profile directly from **Settings -> Repairs**.
- **Fan speed memory:** Directional fans now keep their last non-zero speed
  across Home Assistant restarts and integration reloads.
- **Network gateway tools:** The standalone scripts in `tools/` now connect to
  `socket://HOST[:PORT]` (RTU over TCP) and `tcp://HOST[:PORT]` (Modbus
  TCP/MBAP) endpoints in addition to local serial ports.

### Fixes (6.0.0)

- Avoid false unconfirmed command warnings and delayed threshold updates when
  a command runs during a unit's five-second read recovery pause, and resume
  normal polling immediately once a post-command readback answers during
  gateway backoff.
- Skip an extra readback attempt after a command already failed to open the
  gateway connection, and mark airflow uncertain if a failed command's
  readback was paused by read quarantine.
- Redact serial device paths, network hostnames, and app setup codes from
  **Read health** error attributes as well as System Health and diagnostics,
  keep short network hostnames from mangling unrelated words in error
  messages, and include per-unit write confirmation details in the diagnostics
  download.
- Update remaining serial-only error and options messages for network gateway
  connections across all translations.
- Fix the simulated Modbus TCP/MBAP mock bridge when listening on wildcard
  addresses (`0.0.0.0` / `::`), preserve late-reply fault injection across
  bridged MBAP requests, and guard `tools/` against writes to the gateway,
  broadcast address, or unit bus-configuration registers.

### Other Changes (6.0.0)

- Document user-reported operation on `M-WRG-S` and `M-WRG-S/Z-T-F` units.

## 5.1.0 - 2026-11-05

### New Features (5.1.0)

- **Modbus TCP:** Connect through a Modbus TCP/MBAP endpoint as well as USB
  serial or a raw RTU-over-TCP bridge. The connection type and TCP port can be
  changed later without replacing the integration entry or unit devices.

### Improvements (5.1.0)

- Extend the local mock gateway with an optional MBAP-to-RTU bridge for
  software testing. With `--mbap-bridge-exceptions`, it answers like most real
  bridges with exception `0x0A` or `0x0B` when the gateway side is unreachable
  or silent.
- The README shows which type plate belongs to which profile, for example
  `M-WRG-S/Z-T-F` → `M-WRG-S (-F)`.

### Fixes (5.1.0)

- `-F` and `-FC` units read only the registers of their fitted sensors again,
  as before 5.0.0. An `M-WRG-S/Z-T-F` refused the combined read of 5.0.0,
  which left all of its temperature and humidity sensors unavailable. The
  `O/VOC-AUL` profile still reads its sensors together and now reads the
  supply air temperature separately.
- Temperatures stay available when only the humidity, CO2, or VOC values of a
  unit cannot be read. **Read health** and the diagnostics download show those
  values as a separate `air_quality` group.

## 5.0.0 - 2026-11-04

### Breaking Changes (5.0.0)

- **Breaking:** Requires Home Assistant `2026.11.0` or newer.
- **Breaking:** Each unit is now stored as its own entry under the gateway.
  The update moves existing units automatically and keeps their devices,
  entities, entity IDs, and settings. An earlier release cannot load the
  updated configuration; restore a backup to go back.
- **Breaking:** The profile editor in the options is replaced by
  **Reconfigure** on each unit. **Scan for new units** still lets you change
  the profiles of all units in one step.

### New Features (5.0.0)

- **Network connection:** Connect the gateway through a raw RTU-over-TCP
  bridge, or switch between USB and TCP without replacing the integration
  entry. TCP connections are unencrypted and unauthenticated; use them only on
  a trusted local network. This option has only been tested with software
  simulators, not a real bridge and gateway. See the
  [installation requirements](./README.md#requirements).
- **Unit management:** Add or remove individual units from the integration
  page. Home Assistant shows a repair notice when the gateway reports units
  that have not been added, and asks for confirmation before removing units
  that are no longer reported during a scan.
- **Humidity:** Optional sensors estimate absolute supply- and extract-air
  humidity on units with humidity sensors.
- **Air quality:** The `O/VOC-AUL` profile offers optional supply-air CO2 and
  extract-air VOC sensors. These have not yet been confirmed on hardware and
  are disabled by default.
- **External control input:** Optional, read-only diagnostics show its
  configured airflow and switch-on and run-on delays.
- **More languages:** Setup, entities, and repair notices are now also
  available in Spanish, French, Italian, Polish, Portuguese, Turkish,
  Ukrainian, and Arabic.

### Improvements (5.0.0)

- Known product information is shown during setup and in unit details to help
  identify devices. Setup lists the family and setup code, and warns before
  accepting a profile from a different family. The mapping for older units has
  not yet been verified on hardware.
- New units receive an editable device name based on the selected model family
  and setup code, making them easier to identify when assigning areas.
- Communication and updates are more efficient and recover more reliably from
  temporary errors. A unit is no longer marked unavailable after a single
  unanswered read.
- Quick modes, intensive ventilation, and operating-mode changes are confirmed
  faster. Changing a unit's profile no longer requires another gateway probe.
- Unit updates put less load on Home Assistant when several units are
  configured.
- The last read error for each unit is available in system information and the
  diagnostics download. See the [diagnostics guide](./docs/DIAGNOSTICS.md) for
  details.
- The optional **RF fault status** diagnostic is now called **Device fault**,
  matching the Meltem app. Existing entity IDs and settings are kept.

### Fixes (5.0.0)

- Humidity, CO2, and VOC sensors now show an unknown value when a reading is
  missing instead of retaining an outdated value. A repair notice can point
  out a potentially incorrect profile.
- Units keep their entities after a rescan even if their gateway address has
  changed.
- Switching off a unit also stops an active intensive ventilation override.
  Fan targets also update correctly after changes on the unit or in the app.
- After an interrupted airflow change, dependent changes wait until the unit
  reports its state again.
- Connection interruptions, system clock changes, and setup errors are
  handled more reliably. Unit availability and read health also remain more
  accurate during communication problems.
- App setup codes are hidden in diagnostics downloads, including in error
  messages and unit details. Diagnostic counters and saved setup codes are
  preserved more reliably.

### Other Changes (5.0.0)

- List the integration in the fans and ventilation category in the Home
  Assistant community catalog.
- The diagnostics download format has changed and now includes more unit and
  operating-mode details.

## 4.6.1 - 2026-10-22

### New Features (4.6.1)

- Add optional gateway sensors counting requests, communication failures,
  reconnections, and read and command problems. They are disabled by default and
  do not generate additional gateway requests.
- Include detailed counts by unit and command in the diagnostics download.
  Counts survive restarts, start fresh for a new integration entry, and are
  deleted when that entry is removed.

### Fixes (4.6.1)

- Keep successful unit updates when optional gateway diagnostics return an
  invalid value, and improve recovery from invalid communication responses.

## 4.6.0 - 2026-10-21

### Improvements (4.6.0)

- Show each unit's app setup code during setup and rescans, making it easier to
  match the listed units to their physical labels.
- Improve how Home Assistant identifies units without losing existing details.

## 4.5.1 - 2026-10-21

### Improvements (4.5.1)

- Display gateway uptime in days with one decimal place instead of raw seconds.
- Show RF load with two decimal places, and mean response time and successful
  Modbus requests with no decimal places.

## 4.5.0 - 2026-10-21

### Requirements (4.5.0)

- Requires Home Assistant `2026.10.2` and HACS `2.0.5` or newer.

### Breaking Changes (4.5.0)

- Remove the gateway available/unavailable unit counts, device-error
  and due-filter counts, consecutive timeout count, stale read-group count, and
  link-reconnection count, as well as each unit's **Last command status**.
  Replace the last-response-age entity with **Last Modbus response**. Update
  automations and dashboards that use the removed entities; their registry
  entries are cleaned up automatically.
- Rename gateway **Reachable** to **Modbus connection** and detect a connection
  outage after 30 seconds instead of 120 seconds.
- Rename the optional success-rate sensor to **Successful Modbus requests
  (5 min)**.

### New Features (4.5.0)

- Add **Connected device count**, enabled by default. It counts devices
  registered with the gateway, not necessarily devices that are currently
  reachable or configured in Home Assistant.
- Make gateway uptime a regular, optional diagnostic.
- Add optional diagnostics for each unit's last radio contact, signal strength,
  fan operating hours, radio fault status, and value errors. Fan hours are
  separate from device operating hours; the signal strength unit is provisional.
  These values are read during normal polling even when their entities are
  disabled.
- Add optional gateway diagnostics for radio messages and load during the
  current and previous hour.
- Add the enabled-by-default gateway **Total airflow delta**, calculated as
  supply minus extract airflow. If readings are missing, the delta stays unknown
  and identifies the affected units.
- Add an optional **App setup code** sensor for manual app pairing and an
  optional gateway **UTC clock** sensor.

### Improvements (4.5.0)

- Failed or unconfirmed commands still appear in Read health diagnostics.
- Prevent overlapping gateway requests when reading its identity at startup.
- Add the gateway MAC address to its Home Assistant device information and
  update diagnostic labels, icons, and documentation.

## 4.4.0 - 2026-10-21

### New Features (4.4.0)

- Add gateway diagnostics for connection problems, unit availability, device
  errors, and filters due for replacement.
- Show total measured supply and extract airflow. If readings are missing, the
  totals stay unknown and identify the affected units.
- Add optional gateway response-time, request-success-rate, and experimental
  uptime sensors. Uptime behavior after a restart still needs hardware testing.
- Add per-unit diagnostics for availability, the last successful update,
  command status, and the difference between supply and extract airflow.

### Documentation and Translations (4.4.0)

- Add English and German labels and documentation for the new diagnostics.

Some of these diagnostics were removed or renamed in 4.5.0; see its migration
notes above.

## 4.3.1 - 2026-10-17

### Documentation (4.3.1)

- Simplify the README and move detailed control, polling, and availability
  guidance into focused user documentation.

### New Features (4.3.1)

- Add automation examples for scheduled quick modes and Read health alerts.

## 4.3.0 - 2026-10-16

### Fixes (4.3.0)

- Keep other temperature and air-quality readings up to date when a humidity,
  CO2, or VOC sensor reports an invalid value; the affected sensor keeps its
  last valid reading.
- Mark units that repeatedly fail to provide readings unavailable and show the
  latest error in diagnostics.
- Stop background polling cleanly if the integration fails to finish setup.
- Avoid reporting a fan-command fallback when the command was not accepted.
- Preserve distinct supply and extract readings when they differ and no shared
  target is known.
- Capture connection counters before the diagnostics download probes the gateway,
  so the probe does not overwrite the exported counters.
- Back off gateway polling after timeouts or lost connections, but not when a
  unit responds with an error.

### Improvements (4.3.0)

- Improve airflow, quick-mode, and intensive-ventilation feedback after a
  command, including when a confirmation is delayed.
- Reduce unnecessary requests for sensors a unit does not have and improve
  recovery from connection and setup failures.
- Show clearer, translated messages for gateway connection and command errors.

## 4.2.0 - 2026-10-16

### Fixes (4.2.0)

- Improve confirmation of balanced airflow changes. Changes made during
  intensive ventilation can be confirmed after it ends, within ten minutes of
  the command.
- Report unit outages and recoveries more consistently and reduce repeated
  messages in the logs.

## 4.1.1 - 2026-10-14

### Improvements (4.1.1)

- Preserve the configured maximum request rate when moving it into integration
  options.
- Log when a unit becomes unavailable or recovers, with fewer repetitive
  connection messages.

### Fixes (4.1.1)

- Report invalid humidity or CO2 control ranges as input validation errors.

### Documentation and Translations (4.1.1)

- Add English and German descriptions to setup and options fields, and clarify
  how the shared request-rate limit works.
- Expand the documentation for controls, updates, automations, filter changes,
  and removing the integration.

## 4.1.0 - 2026-10-09

### Improvements (4.1.0)

- Improve operating-mode and airflow feedback, including on units that do not
  report their settings until after a change. The change still needs testing
  with M-WRG-S hardware.
- During intensive ventilation, the operating mode, airflow targets, and quick
  mode keep their last known values. After a restart during intensive
  ventilation, they remain unknown until it ends.
- Check airflow and mode changes made during intensive ventilation after the
  override ends, instead of incorrectly reporting a mismatch.
- Retry readings that fail at startup sooner.

### Fixes (4.1.0)

- Clear previous read-health errors when operating-mode status reads succeed.

## 4.0.1 - 2026-10-08

### Improvements (4.0.1)

- Apply the configured request-rate limit across all units and read retries.
  Changes to the limit take effect immediately.
- Show available startup data progressively, starting with airflow, instead of
  waiting for every reading. Values not yet read remain unknown.
- Improve read-health reporting during startup and after recovery.

### Fixes (4.0.1)

- Clear an outdated intensive-ventilation read error when the shorter
  operating-mode read succeeds but intensive status is unavailable.

## 4.0.0 - 2026-10-03

### Requirements (4.0.0)

- Requires Home Assistant `2026.10` or newer.

### New Features (4.0.0)

- Add filter-change triggers and conditions for device automations.
- Link unit devices to the gateway in Home Assistant and remove devices that are
  no longer found during a rescan.
- Gateway communication now uses Home Assistant's built-in Modbus integration;
  existing entities are unchanged.
- Change the serial port using **Reconfigure** on the integration entry. The
  options still contain the request rate, unit profiles, and rescan.
- Report conflicting serial-port settings clearly during setup, and check that
  the gateway responds before completing setup. Home Assistant's `modbus.*`
  actions are now available.
- Include link reconnection counts in the diagnostics download.

### Improvements (4.0.0)

- Improve recovery when the gateway or a unit stops responding. A silent unit
  is less likely to interrupt other units, and an unavailable gateway is retried
  at a reduced rate.
- Keep airflow, operating-mode, quick-mode, and intensive controls available
  when the unit is reachable but individual status readings are outdated.
- Keep the last valid sensor reading when the device reports an invalid value,
  while showing the reading problem in diagnostics.
- Avoid polling readings outside the selected device profile on installations
  upgraded from older releases.
- Improve confirmation and expiry of airflow, quick-mode, and intensive
  ventilation changes. A failed mode read no longer clears the last known supply
  target in unbalanced mode.
- Hide the serial port path from scheduler errors on the system information page.
- Show outdated readings and command problems in data-health diagnostics, and
  outdated readings in System Health. Hide the serial port path from errors in
  diagnostic downloads.

### Fixes (4.0.0)

- Keep sensor-controlled operation when turning on an already running fan
  without specifying a speed, and restore the last speed when restarting it.
- Preserve custom settings for the gateway port sensor when the integration
  reloads.
- Avoid reporting a command problem when a unit cannot confirm the intensive
  ventilation status, and detect an already configured gateway before scanning.
- Reject a humidity or CO2 minimum above its maximum before sending it to the
  unit, and fix duplicate default names for units added by a rescan.
- Preserve the first airflow target when changing both directions in quick
  succession, and avoid false warnings for commands replaced by newer ones.
- Show operating-mode and intensive-ventilation states as unknown when their
  readings are outdated, while keeping pending changes visible.
- Fix request-rate limits below one second, reloads after writes, and quick-mode
  feedback after a restart during intensive ventilation.

## 3.1.0 - 2026-09-30

### New Features (3.1.0)

- Add optional diagnostic sensors for the gateway port and unit addresses.

### Fixes (3.1.0)

- Prevent an error after repeated failures to read optional device information.

## 3.0.2 - 2026-08-18

### Improvements (3.0.2)

- Update the airflow and operating-hours icons.

## 3.0.1 - 2026-08-18

### Compatibility (3.0.1)

- Allow an earlier version of the Modbus library to be installed.

## 3.0.0 - 2026-08-07

### Migration

Every airflow control entity was replaced. Automations referencing the old
entities stop working and have to be updated. The examples below use English
names; actual entity IDs may differ, especially after renaming or upgrading:

| Removed | Replacement |
| --- | --- |
| `number.<unit>_common_airflow` (2.x) / `number.<unit>_airflow` (1.x) | `fan.<unit>_supply_air` **and** `fan.<unit>_extract_air` |
| `number.<unit>_supply_air_flow` (2.x) / `number.<unit>_supply_setpoint` (1.x) | `fan.<unit>_supply_air` |
| `number.<unit>_extract_air_flow` (2.x) / `number.<unit>_extract_setpoint` (1.x) | `fan.<unit>_extract_air` |
| `button.<unit>_start_intensive_ventilation` | `switch.<unit>_intensive_ventilation` |
| `binary_sensor.<unit>_intensive_ventilation_active` | the same switch |
| `select.<unit>_quick_mode` options `Extract` / `Supply` | set one fan to `0` |
| `select.<unit>_control_mode` options `Off` / `Manual` / `Unbalanced` | the fan entities |

`select.<unit>_control_mode` is now named `Sensor control` and keeps only the
sensor-driven modes. Selecting its `Off` option ends a running sensor mode and
returns the unit to manual airflow; it does not switch the unit off, and it does
nothing when no sensor mode is running.

All removed entities are deleted from the entity registry automatically on the
first start after the update.

### New Features (3.0.0)

- Select **Individual** in quick mode to leave a running quick mode.

### Breaking Changes (3.0.0)

- Requires Home Assistant `2025.1` and `pymodbus` `3.14` or newer.
- Control airflow with separate **Supply air** and **Extract air** fans. Equal
  settings run the unit balanced; different settings run it unbalanced. Set
  both to zero to switch the unit off. Turning it back on starts both directions,
  as does the first fan adjustment after a sensor-driven mode.
- **Quick mode** no longer offers `Extract` and `Supply`; set one fan to zero
  instead. When such a mode is selected in the Meltem app, quick mode shows
  `Individual` and the fans show the airflow.
- **Sensor control** offers sensor-driven modes and `Off`; units without a
  humidity or CO2 sensor no longer have this entity. Its `Off` option ends
  sensor control without switching the unit off.
- Intensive ventilation is now a switch, so it can also be stopped. The old
  button and status sensor are removed automatically.
- Units without humidity or CO2 sensors no longer offer outdoor, extract, or
  supply air temperature sensors; they retain the exhaust air temperature.

### Fixes (3.0.0)

- Fix reloads leaving the serial port locked, improve recovery from connection
  losses, and keep the options dialog usable after a failed setup.
- Keep unit entities unavailable until their first successful reading, rather
  than accepting commands with unknown values.
- Fix fan and quick-mode feedback, including readings above 100%, unknown fans
  appearing off, and incorrect targets in unbalanced mode.
- Fix switching one fan off during sensor control, starting intensive
  ventilation, and immediately clearing a quick mode.
- Make humidity and CO2 threshold controls available with the correct ranges
  and steps, including the full 40-80% humidity starting-point range. Successful
  changes remain visible even if immediate confirmation fails.
- Repair missing unit information and remove unsupported entities when a unit's
  profile changes.

### Improvements (3.0.0)

- Identify units in setup and options by address, hardware details, and their
  Home Assistant device name. Rename units on their device pages.
- Allow devices no longer found during a rescan to be removed from their device
  pages. Also clean up the remaining registry entries for sensors removed in
  2.0.0.
- Show fan and intensive-ventilation changes immediately while they await
  confirmation. Fans show measured airflow during humidity, CO2, or automatic
  control.
- Refuse a fan adjustment when the opposite airflow is unknown, because both
  directions must be sent together.
- Mark an unreachable unit unavailable while other units continue working. If
  the gateway cannot be reached at setup, Home Assistant retries automatically.
- Allow diagnostics downloads after an incomplete setup, and avoid an extra
  gateway request when viewing system health.
- Avoid adding the same gateway twice through automatic and manual discovery.
- Include English translations for the integration's entities and setup.

## 2.0.0 - 2026-04-01

### New Features (2.0.0)

- Add quick modes for low, medium, high, supply-only, and extract-only
  ventilation.
- Add a button to start intensive ventilation and a sensor showing whether it
  is active.

### Breaking Changes (2.0.0)

- Remove two diagnostic status sensors whose meaning was not yet clear.

### Improvements (2.0.0)

- Improve quick-mode feedback after changes. Simplify airflow controls, remove
  redundant sensors, and improve labels and icons. The shared airflow slider
  remains the main control for balanced use.
- Keep the last valid values during short communication interruptions instead
  of immediately marking entities unavailable.
- Show firmware and hardware information on the device card and remove the
  separate software-version sensor.
- Show the configured device name when editing a unit's profile and clarify
  diagnostic names.
- Rename the integration to **Meltem Modbus**.
- Hide the serial port path in Home Assistant's System Health information.

Airflow and intensive-ventilation controls changed again in 3.0.0; see its
migration notes above.

## 1.1.0 - 2026-04-01

### Improvements (1.1.0)

- Reduce gateway traffic by combining sensor readings and avoid unnecessary
  Home Assistant updates when values have not changed.

## 1.0.0 - 2026-03-16 (Initial version)

### Features (1.0.0)

- Initial release of the Meltem Home Assistant integration, with USB and
  gateway-backed discovery for Meltem `M-WRG-GW`.
- Support for `M-WRG-S` and `M-WRG-II` profile variants.
- Sensors, airflow controls, and operating modes including humidity and CO2
  control on supported units.
- Config and options flows, diagnostics, and System Health.
- Polling and write behavior tuned against real gateway hardware.
