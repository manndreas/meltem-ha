# Architecture Decision Records (ADRs)

Durable **"why is it built this way?"** decisions for **Meltem Modbus**
(`meltem-ha`). Active coding rules and invariants live in
[AGENTS.md](../../AGENTS.md); module internals live in
[DEVELOPER.md](./DEVELOPER.md); frontend visual and accessibility rules live
in [UI_STYLE_GUIDE.md](./UI_STYLE_GUIDE.md).

When a multi-slice implementation plan under [plans/](./plans/README.md) ships,
graduate any lasting architectural rationale here before retiring the plan.

## Quick Index

| ID | Topic | Summary |
| --- | --- | --- |
| [ADR-1](#adr-1-serialized-gateway-lock-shared-rate-cap-and-shared-modbus-transport) | Serialized Gateway Lock & Shared Transport | One gateway lock + shared `TransportPolicy` over Home Assistant's `modbus` (`tmodbus`) link |
| [ADR-2](#adr-2-target-register-write-confirmation-and-optimistic-overlays) | Target-Register Write Confirmation | `41100..41102` polling, bounded `41121` readback, monotonic overlays, never confirm via `41020`/`41021` |
| [ADR-3](#adr-3-thin-js-and-fat-python-frontend-with-typed-websocket-contracts-and-lazy-chunks) | Thin-JS / Fat-Python Frontend & Lazy Chunks | Zero-Modbus-I/O WS builders, generated TS contracts & i18n, code-split chunks, zero private `<ha-*>` |
| [ADR-4](#adr-4-material-3-tonal-surfaces-borderless-primitives-and-forced-colors-accessibility) | Material 3 Tonal Surfaces & Forced Colors | Theme-derived tonal ramp, HA radii, `36 px` icon badges, WCAG 2.2 AA, centralized Forced Colors |
| [ADR-5](#adr-5-interactive-controls-waapi-motion-and-architectural-house-flow) | Controls, WAAPI Motion & House Flow | Unified room header/mode menu, borderless slider + `Linked` chip, WAAPI motion, 5-pill house row |
| [ADR-6](#adr-6-three-tab-and-two-subview-dashboard-architecture-and-deferred-settings-view) | Dashboard IA & Deferred Settings View | 3-tab + 2-subview macro-architecture; defer Settings tab until 2–3 dashboard-editable features ship |
| [ADR-7](#adr-7-top-layer-popover-api-for-inter-card-tooltips) | Top-Layer Popover Tooltips | Render `<mv-tooltip>` via `popover="manual"` to prevent Sections-grid inter-card clipping |
| [ADR-8](#adr-8-repo-local-pure-stdlib-tooling-core-with-deterministic-drift-check) | Repo-Local Pure-Stdlib Tooling Core | Converged `Spec`-driven stdlib `tools/` + drift check instead of external package/Copier/reusable release |
| [ADR-9](#adr-9-scoped-frontend-custom-elements-and-three-tier-cross-repo-parity) | Scoped Frontend Elements & 3-Tier Parity | `<mv-*>`/`--mv-*` scoping, byte-identical headless controllers, prefix-normalized M3 `tokens.ts` |

---

## Core Integration Architecture (ADR-1 – ADR-3)

### ADR-1: Serialized Gateway Lock, Shared Rate Cap, and Shared Modbus Transport

- **Context:** The Meltem `M-WRG-GW` 868.3 MHz gateway is slow and drops
  concurrent or back-to-back Modbus requests (`REQUEST_GAP_SECONDS = 0.1` is
  stable on hardware; a zero gap caused timeouts). Running a private serial
  client also conflicted with Home Assistant's built-in `modbus` integration
  and blocked clean serial/TCP link sharing.
- **Decision:** Run all USB serial, raw RTU-over-TCP, and experimental Modbus
  TCP/MBAP links through Home Assistant's shared `modbus` (`modbus-connection`
  / `tmodbus`) API (`async_get_unit` / `async_get_temporary_unit`), and
  serialize every scheduled poll, optional gateway read, probe, and write
  through one coordinator-owned gateway lock backed by a single shared
  `TransportPolicy` (`max_requests_per_second`, at-most-once retry, 5 s
  per-unit read recovery pause, quiet window before link recycle, component
  exception backoff, and silent-room poll throttling). Frontend builders and
  dashboard exports never issue Modbus I/O.
- **Consequences:** Prevents 868.3 MHz bus saturation, frame interleaving, and
  silent units starving healthy neighbors or forcing link recycles. Overall
  poll throughput scales with the configured request-rate cap rather than
  parallelizing across units, and the integration tracks Home Assistant's
  `modbus` API evolution tightly.

### ADR-2: Target-Register Write Confirmation and Optimistic Overlays

- **Context:** Measured airflow registers (`41020`/`41021`) lag behind fan
  changes and never immediately confirm a write; many units refuse routine
  reads of the write-side `41120..41124` block; and read-only status register
  `41101` reports balanced targets in coarse `200 + airflow / 10` steps.
  Meanwhile, wall-clock comparisons break across NTP jumps or clock rollbacks.
- **Decision:** Poll read-only status registers (`41100..41102`) for routine
  mode and target state. Display pending commands via `OptimisticOverlay`
  instances settled strictly against subsequent group readbacks detected via
  read-health baselines and monotonic clocks (`ReadHealth.last_success_monotonic`,
  `WriteConfirmation.started_monotonic`). Confirm balanced manual airflow
  writes with a bounded single-register read of `41121` while eligible within
  `WRITE_HEALTH_RETENTION_SECONDS`, carry its exact value forward while status
  is unchanged, and track explicit outcomes (`pending`, `confirmed`, `mismatch`,
  `unconfirmed`, `unverifiable`, `failed`, `superseded`) in `WriteConfirmations`.
- **Consequences:** Entities present honest pending, confirmed, and issue
  states without flooding the gateway with immediate post-airflow confirmation
  loops; system clock jumps cannot stall confirmations; and intensive
  overrides that mask base targets settle safely once the override finishes.

### ADR-3: Thin-JS and Fat-Python Frontend with Typed WebSocket Contracts and Lazy Chunks

- **Context:** The built-in sidebar dashboard and 9 custom cards must operate
  100% locally with zero extra Modbus traffic, full bilingual (`en` / `de`)
  parity, standalone Lovelace composability, and minimal maintenance risk
  across Home Assistant frontend releases.
- **Decision:** Build dashboard views, sections, and card payloads in Python
  (`custom_components/meltem_ventilation/frontend/`) strictly from in-memory
  coordinator state and Home Assistant registries. Generate TypeScript wire
  contracts from Python `TypedDict` definitions (`schemas.py` →
  `frontend/src/generated/ws_types.ts`) and per-card static i18n bundles from
  `locale/{en,de}.json`, coalesce push subscriptions over a 50 ms window with
  Blake2b semantic deduplication, and compile TypeScript + Lit via
  `frontend/build.mjs` into a tiny uncached strategy/lazy-shell entry bundle
  plus content-hashed immutable per-card chunks without embedding private
  `<ha-*>` components.
- **Consequences:** Opening dashboards or exporting YAML/JSON never touches
  the Modbus bus; Python↔TypeScript wire drift is caught at CI time; Lovelace
  loads only the cards rendered on screen; and custom cards stay resilient
  against private Home Assistant frontend component changes.

---

## Material 3 UI, Dashboard IA & Frontend UX (ADR-4 – ADR-7)

### ADR-4: Material 3 Tonal Surfaces, Borderless Primitives, and Forced-Colors Accessibility

- **Context:** Box-in-box card borders felt dated beside modern Home Assistant
  tile cards, while naive borderless pastel fills collapse below WCAG 2.2 AA
  contrast in HA Light Mode (`1.07:1` on subtle grey fills) and disappear in
  Windows High Contrast / Forced Colors Mode.
- **Decision:** Adopt a Material 3 / Home Assistant–native design system
  ([UI_STYLE_GUIDE.md](./UI_STYLE_GUIDE.md)) grounded in theme-derived tonal
  surface tokens (`--mv-surface-tonal`, `--mv-surface-tonal-hover`,
  `--mv-surface-recessed`, `--mv-active-fill`, `--mv-tint-*`), Home Assistant
  border radii (`--mv-radius-*`), circular `36 px` tinted header icon badges
  replacing outer `3 px` card edge stripes (while retaining `3 px`
  `border-inline-start` on inner Tier-1 alert banners), kept hairline card
  header dividers, a `>= 12 px` font-size floor, symmetric pill padding with
  progressive `@supports (text-box: trim-both cap alphabetic)` on non-truncated
  text `<span>` labels (retiring the legacy `+1px/-1px` optical hack),
  mandatory `--mv-control-border` on `<input>` and `<select>` controls, and
  centralized `@media (forced-colors: active)` fallbacks in `tokens.ts`. Never
  override `<ha-card>`'s theme-controlled outer border or radius.
- **Consequences:** Cards integrate seamlessly with Light, Dark, and custom
  Home Assistant themes while meeting WCAG 2.2 AA (`>= 4.5:1` text, `>= 3.0:1`
  non-text/controls, `>= 24×24 px` / `40–44 px` coarse targets, `320 px`
  reflow) and staying legible in Forced Colors Mode.

### ADR-5: Interactive Controls, WAAPI Motion, and Architectural House Flow

- **Context:** Prior card layouts duplicated numeric readouts next to sliders,
  left sensor-mode exits hard to discover on touch/compact screens, jumped
  rotation phase whenever fan speeds changed, hardcoded dark hex colors in the
  house graphic, and allowed redundant or unsafe 868.3 MHz bulk writes.
- **Decision:** Standardize the 9 cards around these durable interaction rules:
  - **Unified room header & mode menu:** circular `36 px` fan icon badge
    honoring `--state-fan-active-color` via WCAG-mixed tokens, clickable title
    and inline chevron (with `dispatchMoreInfo()` fallback on standalone
    dashboards), top-right Power button, and an interactive accessible Mode
    dropdown chip (`MV_MENU_STYLES`, plain display chip on base units, removing
    the redundant bottom sensor row).
  - **Borderless M3 slider & explicit coupling:** `<mv-airflow-slider>` uses an
    inside-track `4 px` vertical indicator (`min-width: 16 px` fill floor for
    small non-zero values, muted `>= 3:1` indicator at `0`), `showTicks = false`
    by default, no duplicated right-side numbers, measured-vs-target
    divergence readout visible in all layouts, circle-arrow direction icons
    with RTL mirroring, and a labeled **Linked** / **Split** switch chip paired
    with a passive decorative bracket. Keep `<mv-airflow-slider>` and pure
    airflow/preset helpers decoupled from `MeltemWidgetCard` so future native
    Home Assistant Tile card features (`window.customCardFeatures`,
    [IDEAS.md #20](./IDEAS.md#20-tile-card-features-for-meltem-units)) can wrap
    the tested primitives directly.
  - **Phase-preserving WAAPI motion:** drive fan rotation and airstream dashes
    via `FlowAnimationController` (`updatePlaybackRate()`), honoring
    `AnimationVisibilityController` (off-screen/background pause) and
    `prefers-reduced-motion`.
  - **Token-driven architectural house SVG:** pure-geometry SVG using MV tokens
    (zero `<text>` nodes, `>= 12 px` HTML overlays, symmetric RTL mirroring).
  - **5-pill house action row & bus-safe write guards:** consolidate whole-house
    controls into `Preset ▾`, `Intensive` (2-way confirmation when partial),
    `Cross-ventilation ▾` (dropdown for browser-saved favorites with imbalance
    warning badges, or direct Studio link when none are saved), inline
    `max-width: 480 px` `Custom ▾` coupled/split panel (imbalance warning and
    `0/0` guard), and `All off`. Skip already-matching units on bulk preset
    writes, block cross-ventilation start when participating units are offline,
    guard split writes during frost protection, keep climate charts borderless
    with tonal legend chips (no plot-to-legend divider), and unify inline
    write-error details + retry controls across cards.
- **Consequences:** Calmer visual hierarchy, zero layout shift during drag or
  write confirmation, consistent mobile/touch ergonomics, and fewer unnecessary
  or partially applied 868.3 MHz radio writes.

### ADR-6: Three-Tab and Two-Subview Dashboard Architecture and Deferred Settings View

- **Context:** Multi-unit installations need whole-house control, climate
  comparison, and filter/Modbus diagnostics without overflowing `360 px` mobile
  tab bars or duplicating Home Assistant's native integration configuration
  flows.
- **Decision:** Keep the 3-tab (`Overview`, `Climate` / `History`, `System`) +
  2-subview (`Cross-ventilation` with `back_path: overview`, `Room` detail with
  dynamic browser history back) macro-architecture: 2×2 room grids for 4 units,
  `meltem-climate-matrix-card` from `>= 2` climate units (omitting the
  redundant wall of full HRV cards at `>= 4` climate units), mobile room
  ordering placing live telemetry ahead of `meltem-unit-settings-card`, and
  Home Assistant's 24 h `logbook` below Filters and System Health. Defer a
  dedicated **Settings** dashboard view
  ([IDEAS.md #5](./IDEAS.md#5-dedicated-settings-dashboard-view-for-dashboard-and-device-settings)):
  integration options (`options_flow.py`), gateway/unit setup, and rescans
  remain in native Home Assistant flows, and per-room curves stay beside live
  room telemetry. Re-evaluate only as a subview under **System** (never a 4th
  top-level tab) once at least 2–3 concrete dashboard-editable features ship
  (e.g., server-side presets/favorites/away editor, safety guards and external
  sensor bindings, editable weekly schedules, or heating-cost inputs).
- **Consequences:** Prevents mobile tab clipping at `360 px`, avoids an empty
  settings tab on base-unit installations, and preserves one authoritative
  configuration path for gateway-sensitive options.

### ADR-7: Top-Layer Popover API for Inter-Card Tooltips

- **Context:** Home Assistant's Sections grid isolates stacking contexts per
  card, and `:host(:has(mv-tooltip[data-open]))` cannot pierce Shadow DOM
  boundaries — causing open tooltips near card edges to clip behind adjacent
  cards.
- **Decision:** Render `<mv-tooltip>` bubbles in the browser Top Layer via the
  HTML Popover API (`popover="manual"`) with explicit `position: fixed; inset:
  auto; margin: 0; overflow: visible;` (preserving the `::after` WCAG 1.4.13
  hover bridge), post-`showPopover()` viewport clamping (`--mv-tip-shift`,
  RTL-first, pinch-zoom `max-width`), `capture: true` scroll dismissal or
  repositioning, and feature-detected fallback for DOM environments without
  `showPopover` / `hidePopover` (such as `happy-dom`). Retain
  `:host(:hover), :host(:focus-within)` elevation in `tokens.ts` for in-flow
  `.mv-menu-panel` dropdowns.
- **Consequences:** Tooltips never clip behind neighboring Lovelace cards or
  scroll containers across mouse, touch, and keyboard interactions, while unit
  tests remain deterministic.

---

## Cross-Repo Tooling & Frontend Sharing Boundaries (ADR-8 – ADR-9)

### ADR-8: Repo-Local Pure-Stdlib Tooling Core with Deterministic Drift Check

- **Context:** `meltem-ha` and sibling Home Assistant integration
  `kraut-control` share CI, release, deployment, codegen, and hygiene tooling.
  Unguarded copy-syncing drifted rapidly under parallel audits, whereas an
  external Python package, `.pyz` zipapps, Copier Jinja templates, or external
  GitHub reusable release workflows break bare-`/usr/bin/python3` CI jobs,
  blind Ruff/Mypy/CodeQL/diffs, or weaken single-commit local release
  dry-runs.
- **Decision:** Maintain shared developer tooling repo-local as converged,
  parameterized `Spec`-driven pure-stdlib Python modules (`tools/_ha_deploy/*`,
  `tools/_atomic_io.py`, `tools/_codegen.py`, `tools/ship_pr.py`,
  `tools/ci_helpers.py`, `tools/release_helpers.py`,
  `tools/scheduled_ci_helpers.py`, `tools/generate_ws_types.py`, and core
  engines of `check_changed.py`, `sync_translations.py`, `test_code_hygiene.py`,
  and `_screenshots/imaging.py`) alongside repo-local root configs and
  SHA-pinned GitHub Actions workflows, guarded by a deterministic cross-repo
  drift check rather than an external package, Copier, or reusable release
  workflows. Keep domain-specific Modbus/mock-gateway scripts, screenshot
  seeding, and brand artwork strictly repo-local. Revisit an external package
  only if a 3rd+ integration repository is added (and never for bare-stdlib
  CI/release/pre-push entrypoints).
- **Consequences:** Lightweight GitHub Actions jobs run directly on
  `/usr/bin/python3` with zero package-install overhead or extra supply-chain
  hops; full static analysis and diff review stay local; and release workflows
  remain self-contained and locally dry-runnable.

### ADR-9: Scoped Frontend Custom Elements and Three-Tier Cross-Repo Parity

- **Context:** Following the Material 3 redesign in `meltem-ha`, both
  `meltem-ha` and `kraut-control` need consistent M3 design tokens, contrast
  guarantees, and Lit controllers without diverging copies
  ([IDEAS.md #26](./IDEAS.md#26-shared-design-tokens-and-primitives-after-the-redesign)).
- **Decision:** Do not publish a shared unprefixed npm custom-element package:
  Home Assistant shares one global `window.customElements` registry across all
  installed integrations, so different versions of an unprefixed tag silently
  pin whichever integration loads first, and external packages break local
  static `css_parity.test.ts` parsing. Instead, enforce a 3-tier repo-local
  parity boundary:
  1. **Custom elements & CSS prefixes:** strictly integration-scoped
     (`<mv-*>` / `--mv-*` in `meltem-ha` vs. `<kc-*>` / `--kc-*` in
     `kraut-control`).
  2. **Pure headless Lit controllers & helpers** (`confirm_action.ts`,
     `card_width.ts`, `animation_visibility.ts`, `interval.ts`, `escape.ts`,
     `registry.ts`): zero custom elements or CSS prefixes — kept byte-identical
     across both repositories and checked by drift tooling.
  3. **Core M3 `tokens.ts` & `<*-tooltip>`:** delimit the shared core block
     above domain-specific palettes and enforce prefix-normalized (`mv` ↔ `kc`)
     parity once both repositories share the Material 3 token layer.
- **Consequences:** Eliminates global `customElements` registry collisions
  when both integrations run in the same Home Assistant instance, keeps release
  cycles independent, preserves static CSS parity enforcement, and allows
  contrast/accessibility fixes to propagate cleanly between both repositories.
