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
| [ADR-6](#adr-6-four-tab-dashboard-architecture-and-split-pane-settings-workspace) | Dashboard IA & Settings Workspace | 4 top-level tabs (`Overview`, `Climate`/`History`, `System`, `Settings` with `device-config` alias), all-profile Room detail, split-pane auto-collapse Settings tree, 12 lazy cards |
| [ADR-7](#adr-7-top-layer-popover-api-for-inter-card-tooltips) | Top-Layer Popover Tooltips | Render `<mv-tooltip>` via `popover="manual"` to prevent Sections-grid inter-card clipping |
| [ADR-8](#adr-8-repo-local-pure-stdlib-tooling-core-with-deterministic-drift-check) | Repo-Local Pure-Stdlib Tooling Core | Converged `Spec`-driven stdlib `tools/` + drift check instead of external package/Copier/reusable release |
| [ADR-9](#adr-9-scoped-frontend-custom-elements-and-three-tier-cross-repo-parity) | Scoped Frontend Elements & 3-Tier Parity | `<mv-*>`/`--mv-*` scoping, byte-identical headless controllers, prefix-normalized M3 `tokens.ts` |
| [ADR-10](#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync) | Persistent Tag Allowlist & 2-Tier Sync | Compile-time 30-tag allowlist (expanded to 33 in `ADR-12`), separate `DeviceConfigStore`, zero Recorder attrs, Tier-1/Tier-2 paced trickle |
| [ADR-11](#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save) | Schedule CRUD, `41126` Latch & Native Save | `490xx` split CRUD + `DELETE+ADD`, `41126` sticky-latch clearing, `41106` states `0/1/2/3`, imperial-safe WS save |
| [ADR-12](#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs) | Offline Commissioning, Slave-1 Guardrails & Native Dialogs | Slave-1 choke point (`56789`/`41030..41098` blocked), locked soft-reboot, EU-DST winter offset, HA-free pairing, `<mv-pairing-dialog>`, 33 tags + RO `Tag 33` |
| [ADR-13](#adr-13-streamlined-default-entity-set-with-coordinator-backed-dashboard-and-opt-in-automation-entities) | Streamlined Default Entities & Opt-In Config | 43 secondary config/derived/diagnostic entities default disabled (`15–23`/unit + `4` gateway); dashboard reads coordinator directly; opt-in entities work immediately |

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

- **Context:** The built-in sidebar dashboard and 12 custom cards must operate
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
- **Decision:** Standardize the 12 cards around these durable interaction rules:
  - **Clean room header & unified control bar:** circular `36 px` fan icon badge
    honoring `--state-fan-active-color` via WCAG-mixed tokens, clickable title
    and inline chevron (with `dispatchMoreInfo()` fallback on standalone
    dashboards), and top-right Power button (with a single-signal status chip
    only when offline or initializing). One-tap `Balance ({value})` renders
    inline inside the hero row when linked on asymmetric airflow (zero extra
    height jump), and a single-row toolbar combines a unified accessible
    quick-mode / operating-mode / weekly-schedule dropdown (`MV_MENU_STYLES`,
    with live synced `m³/h` preset targets, local app programs, sensor modes,
    and an independent `menuitemcheckbox` schedule toggle with passive active
    calendar indicator) alongside a one-tap **Intensive** button.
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

### ADR-6: Four-Tab Dashboard Architecture and Split-Pane Settings Workspace

- **Context:** Multi-unit installations need whole-house control, climate
  comparison, filter/Modbus diagnostics, live integration options (unified room
  sorting, DIN 1946-6 building physics, filter reminders, Modbus throttling),
  and local device-setting / weekly schedule management in one cohesive place
  without forcing users to hunt across two separate settings surfaces or
  stacking nested accordions inside device panels.
- **Decision:** Structure the built-in dashboard around **4 top-level tabs**
  (`Overview`, `Climate` / `History`, `System`, `Settings` — preserving
  `device-config` as a backwards-compatible path alias) across **12 lazy-loaded
  custom cards**, plus two subviews (`cross-ventilation` and
  `room-<unit-slug>`):
  1. **Cross-ventilation** (`cross-ventilation`, `back_path: overview`,
     `>= 2` units).
  2. **Room detail** (`room-<unit-slug>`, `>= 2` units, or directly on
     `Overview` for single-unit setups): focused live/telemetry view emitting
     `meltem-room-card` (with a direct gear shortcut into that room in
     **Settings**), `meltem-heat-recovery-card` (climate profiles), and
     `meltem-climate-chart-card` across **all profiles**; device settings and
     schedules live centrally in **Settings** (remaining standalone in the Card
     Picker).
  3. **Settings workspace** (`settings`, `mdi:cog-outline`, with `device-config`
     alias): mounts one full-width `meltem-integration-settings-card`
     (`layout: "workspace"`) combining a shared-validator **Integration &
     dashboard** editor (unified `room_sort_mode` / `room_order`, DIN 1946-6
     building physics & external outdoor sensor, filter reminders, live request
     rate) with **Devices & schedules** (`meltem-device-config-hub-card` and an
     auto-collapsing per-room tree opening each `meltem-unit-settings-card`
     category via flat `active_section` mode plus `meltem-schedule-card`,
     borderlessly embedded via `data-mv-embedded` without double card chrome or
     nested accordions).
  Keep 2×2 room grids for 4 units, `meltem-climate-matrix-card` from `>= 2`
  climate units (omitting the redundant HRV card wall at `>= 4` climate units),
  and Home Assistant's 24 h `logbook` below Filters and System Health. On the
  `Climate` view, place live status cards (`meltem-climate-matrix-card` and
  `meltem-heat-recovery-card`) above the 24-hour `meltem-climate-chart-card` so
  current room conditions are visible immediately without scrolling.
  Gateway/unit commissioning and destructive rescans remain anchored in native
  Home Assistant flows (with direct admin links from Settings/System).
- **Consequences:** Consolidates everyday integration and per-device settings
  into one predictable split-pane workspace (collapsing to a 2-select bar on
  mobile `< 740 px`), keeps standalone cards intact for custom dashboards, and
  guarantees consistent room ordering across every tab and flow.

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

---

## Local Device Configuration & Weekly Schedules (ADR-10 – ADR-11)

### ADR-10: Strict Persistent Device-Settings Tag Allowlist, Separate Config Store, and Two-Tier Paced Sync

- **Context:** Meltem `M-WRG-GW` units persist 27 user-facing app parameters
  plus 3 hardware-verified Summer-Night ventilation parameters (`58`, `60`,
  `61`) behind a shared tag selector (`40911` → `40901..40902` read,
  `40949..40952` → `40954` write). The same tag namespace contains dangerous
  service, calibration, frost-tuning, RF-binding, boot, and factory-reset tags.
  Meanwhile, exposing 20–30 enabled-by-default configuration entities per unit
  across 6–16 units risks saturating the 868.3 MHz gateway bus, bloating the
  Home Assistant Recorder database, or falsely marking powered-off units
  available at boot if cached NVM values were placed in `RoomState`.
- **Decision:**
  - **Strict compile-time allowlist & profile gate:** Enforce
    `is_strict_int(tag_id)` (rejecting `bool`), `tag_id in ALLOWED_USER_TAG_IDS`
    (initially the 30 verified user tags; later expanded to 33 user tags in
    [ADR-12](#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)),
    and `room.profile in spec.profiles` on
    every read and write in both `device_settings.py` and `modbus_client.py`,
    keeping raw `40911`/`40949..40952` components private inside
    `MeltemRoomDevice`. Use the nominal `0..100` airflow scale across all
    profiles (`step = 1` on `II_PROFILES`, `step = 10` on `S_PROFILES`),
    profile-gate temperature-program tags (`65/81/82`) to `HUMIDITY_PROFILES`
    and Tag `58` to `II_PROFILES`, and normalize `0.5 °C` tags (`81`/`82`) via
    deterministic half-up `°C × 2` integer math.
  - **Separate persistent store & Recorder hygiene:** Persist cached tag
    values, sync timestamps, and schedules exclusively in `DeviceConfigStore`
    (`meltem_ventilation_device_config_<entry_id>`, owned by
    `coordinator.device_config`), strictly outside `RoomState._ROOM_VALUE_FIELDS`
    and `READ_GROUP_ENTITY_KEYS` (confirming tag writes via
    `DEVICE_SETTING_WRITE_PREFIX`). Emit **zero `extra_state_attributes`** on
    `MeltemDeviceSettingNumber` and `MeltemDeviceSettingSwitch` entities,
    surfacing sync metadata solely via WebSocket payloads and diagnostics.
  - **Two-tier paced background sync:** Chain `coordinator._device_config`
    into `coordinator/polling.py:schedule_next_tick` under the shared gateway
    lock and pre-selector quarantine checks: **Tier 1** (`Tags 11..15`,
    keypad/intensive) runs after `startup_jobs` finish; **Tier 2** (remaining
    tags + schedule slots) trickles at most 1 tag or 1 schedule slot per idle
    tick (`DEVICE_CONFIG_TRICKLE_GAP_SECONDS = 2.0 s`) with a bounded 16-unit
    anti-starvation floor, cross-tick `_partial_schedule` buffering,
    `synced_at + 6 h` restart preservation, per-room `0x02`/`0x03`
    unsupported-tag marking, and exponential `0x05` per-`(slave, tag)` backoff.
- **Consequences:** All 20–30 persistent settings per unit are immediately
  usable in automations and the dashboard with zero Recorder attribute bloat,
  zero false boot availability on offline units, zero exposure of service tags,
  and verified coexistence with 10 s airflow polling (live acceptance on
  2026-12-30 across 6 `M-WRG-II` units: Tier-1 `30` tag reads + `36`
  interleaved airflow polls in `37.0 s`; Tier-2 + schedule `138/138` tags +
  `49` switchpoints + `72` interleaved airflow polls in `145.9 s`; `0` errors
  and `0` airflow-poll regressions).

### ADR-11: Local On-Device Weekly Schedule CRUD, `41126` Sticky-Latch Handling, and Canonical Native-Unit Settings Save

- **Context:** Local weekly schedules use split holding-register blocks
  (`49000..49002` and `49011..49017`, separated by an unmapped `49003..49010`
  `0x02` hole) plus scheduler control register `41126` (separated from
  `41120..41124` by unmapped `41125`) and status register `41106`. Live
  hardware testing proved that `41126` is a sticky latch (identical in class
  to `HW-1`'s `41123`/`41124`), that `ADD` auto-sorts and `DELETE` compacts
  slots densely, and that writing raw `°C`/`m³/h` tag numbers through HA's
  generic `number.set_value` service can silently corrupt NVM values on
  imperial (`°F` / `CFM`) Home Assistant instances.
- **Decision:**
  - **Split-block schedule CRUD & slot safety:** Read/write `49000..49002` and
    `49011..49017` as two distinct components. Before any `EDIT` or `DELETE`,
    run a 1-slot `READ` verifying `(day_of_week, hour, minute)` matches
    `expected_day/hour/minute`; use in-place `EDIT` (`49000 = 1`) only when the
    timestamp is unchanged and **`DELETE + ADD`** whenever the timestamp moves
    so firmware auto-sorting preserves chronological order. Automatically
    disarm (`41126 = 3`) when `clear_schedule` (`DELETEALL`, `49000 = 3`) or
    deleting the final switchpoint runs while armed. Guard multi-step schedule
    mutations and bulk copies with a per-room `schedule_lock` outside
    `_gateway_lock`, yielding `_gateway_lock` per step and skipping identical
    targets.
  - **`41126` sticky-latch clearing & `41106` decoding:** Keep `41125` out of
    `ModeBlock` (`((41120, 41124), (41126, 41126))`), track
    `runtime.scheduler_register_set`, and send `41126 = 0`
    (`clear_stale_scheduler=True`) on normal non-schedule mode commits whenever
    `scheduler_register_set` or `time_program_active` is true — allowing manual
    overrides to transition `41106: 1 -> 2` cleanly instead of being clobbered.
    Decode `41106` states (`0` = off/empty, `1` = active, `2` = temporary
    manual override while armed, `3` = saved-in-NVM but disabled after
    `41126 = 3`) as `time_program_active = state in {1, 2, 4}`, and register
    `"time_program"` in `_FLOW_CONTROL_WRITES` (never `BASE_MODE_WRITES`) with
    its own `time_program_overlay`.
  - **Canonical native-unit settings save:** Route frontend unit-settings saves
    through the admin-only `meltem_ventilation/set_unit_settings` WebSocket
    command accepting canonical native values (`°C`, `m³/h`, `min`, `ppm`,
    `bool`) with server-side dependency ordering (`two_sensor_voc_enabled`,
    `min`/`max` curve and temperature pairs) and `device_class=None` on raw
    `°C`/`m³/h` tag `NumberEntity` instances so HA imperial unit conversions
    cannot corrupt device NVM.
- **Consequences:** Weekly schedules stay index-safe across concurrent edits
  and auto-compaction, manual commands reliably override an armed schedule
  without getting clobbered, and imperial HA users can edit all device settings
  without silent `°F`/`CFM` corruption (live acceptance on 2026-12-30 on
  Slave 4: `183` schedule/latch requests with `0` errors across `ADD`,
  timestamp-moving `EDIT`, `41126 = 1/0/3`, `DELETE`, `DELETEALL`, and restore,
  plus live numeric/duration/boolean tag write/readback/restore).

---

## Offline Commissioning & Gateway Management (ADR-12)

### ADR-12: Local 100% Offline Commissioning, Slave-1 Transport Guardrails, EU-DST Winter-Offset Sync, and Shadow-DOM Native Dialogs

- **Context:** After persistent device settings ([ADR-10](#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync))
  and weekly schedules ([ADR-11](#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save))
  shipped, initial RF unit pairing/unbinding, gateway timezone/DST alignment,
  and non-destructive gateway recovery still depended on the cloud-backed
  Meltem app. Writing to Airios `BRDG-02EM23` slave `1` carries high blast
  radius: registers `41030..41098` hold cloud credentials, `41107 = 56789`
  factory-resets the gateway and wipes every RF binding, naive summer
  timezone writes cause `UTC+3` EU-DST double-offsets, `41015..41016`
  (`UTC_TIME`) is read-only over USB Modbus, unguarded USB soft-reboots can
  retry into double-reboots or trigger Linux `ttyACM0` → `ttyACM1` shifts,
  and pairing a brand-new `0`-unit gateway requires keeping `gateway_connectivity`
  alive without any room poll jobs. Three additional hardware-verified comfort
  tags (`19`, `122`, `132`) and read-only diagnostic `Tag 33` also needed to
  join the tag pipeline safely.
- **Decision:**
  - **Defense-in-depth Slave-1 choke point (`PolicyUnit` in
    `device/transport.py`):** Permanently reject any slave-1 read or write
    overlapping `41030..41098`, allowlist slave-1 writes strictly to
    `{41021, 41022, 41107, 43000..43005, 43399}`, forbid `FC 0x10` writes
    overlapping `41107`, and require `is_strict_int(value) and value == 12345`
    for `41107` (`FC 0x06` only, with `no_retry=True`). Factory reset
    (`56789`) is permanently unsendable across transport, component, client,
    and mock layers, verified dynamically via `vars(gateway)` introspection in
    `test_security_surface.py`.
  - **Locked gateway soft-reboot sequence:** Hold `coordinator._gateway_lock`
    across `41107 = 12345` (`no_retry=True`) → immediate
    `await client.async_disconnect_gateway()` (closing serial FDs / TCP
    sockets before the `~3 s` USB reset to avoid Linux `ttyACM0` → `ttyACM1`
    device shifts) → interruptible `3.5 s` wait → bounded readiness probe
    (`<= 5 × 1.0 s`) → clearing component/mode backoffs and staged registers →
    refreshing gateway clock and uptime.
  - **EU-DST winter-standard-offset sync & non-raising clock status:** Model
    `41022` in `GatewayTimeSettings` (`integer(..., signed=True)`,
    `-720..840` min) and allowlist `41021`
    strictly to `{0, 4}`. Test `ZoneInfo(tz_name)` against March/October
    last-Sunday `01:00 UTC` transitions: verified EU DST zones write
    `dst_type = 4` plus the **winter standard offset** (`+60` year-round for
    `Europe/Berlin`, preventing summer `UTC+3` double-offset); fixed-offset
    and non-EU DST zones write `dst_type = 0` plus the current effective UTC
    offset (with the UI flagging seasonal drift). Read `41015..41022` via a
    dedicated non-raising `GatewayClockStatus` mapping `UTC = 0 / 0xFFFFFFFF`
    cleanly to `"no_ntp"` because `41015..41016` is read-only (`0x02`) on
    `BRDG-02EM23` and relies on Ethernet/LAN NTP.
  - **HA-free `GatewayPairingRunner`, Day-1 empty gateway & atomic unbind:**
    Implement the pairing state machine, DataMatrix/R-code parser (never
    echoing raw input; rejecting `R000000` and gateway QR codes), and clock
    evaluator in HA-free `gateway_pairing.py`. Run live
    `discover_gateway_units(..., strict=True)` preflight under `_gateway_lock`
    before `CREATE_NODE` (`43005`), track `node_created_by_session` so
    rollback `REMOVE_NODE` (`43399`) can never delete a pre-existing unit, and
    execute cleanup (`ABORT` + conditional `REMOVE_NODE` + zeroing
    `43000..43003`) inside `asyncio.shield(hass.async_create_task(...))`.
    Split `"auto"` into `45 s` Pass 1 (`M-WRG-II`) + `45 s` Pass 2
    (`M-WRG-S`), polling `40021..40022` up to `15 s` and emitting
    `power_cycle_retry_s` when an `M-WRG-S` unit answers Pass 1 and exits
    binding mode. On empty gateways (`len(rooms) == 0`), run a lightweight
    `20 s` `43901` liveness heartbeat (`EMPTY_GATEWAY_LIVENESS_SECONDS`) while
    pairing is idle so `gateway_connectivity` (`30 s` timeout) stays steady,
    and route both USB discovery and manual setup to `async_step_empty_gateway`.
    Atomic unbind removes the gateway RF node (`43399`), deletes the HA unit
    subentry, prunes `FilterMaintenanceStore`, room volumes, and surface
    sensors, and clears HA `DeviceRegistry` `name_by_user` on slot reuse.
  - **Shadow-DOM native `<dialog>`, expanded 33-tag allowlist & read-only
    `Tag 33`:** Place the lazy-loaded code-split 4-step `<mv-pairing-dialog>`
    at `frontend/src/components/pairing_dialog.ts` using a single persistent
    native `<dialog>` (`showModal()`, `dialog[open]`, `overscroll-behavior:
    contain`, reload holdover suppressing transient empty-config flashes during
    expected entry reloads). Expand `ALLOWED_USER_TAG_IDS` from 30 to **33**
    tags with `Tag 19` (`keypad_enabled`, all profiles, `raw_true = 2`),
    `Tag 122` (`mode_led_on_time`, `M-WRG-II`, `0..180 s`), and `Tag 132`
    (`status_led_on_time`, `M-WRG-II`, `0..180 s`), yielding `33`/`29`/`26`/
    `24`/`21` settings per profile. Keep `Tag 33` (`available_internal_sensors`)
    strictly read-only in `READ_ONLY_DIAGNOSTIC_TAG_IDS` (disjoint from
    `ALLOWED_USER_TAG_IDS`), populated lazily during paced Tier-2 trickle so
    `diagnostics.py` reads it in `0 ms`.
- **Consequences:** Enables 100% cloud-free Day-1 commissioning, local unit
  pairing/unbinding, accurate EU-DST schedule timing, and safe remote gateway
  recovery without risking credential leaks, factory resets, or USB port
  shifts; on completely air-gapped LANs without internet, a local NTP server
  (e.g. router DHCP Option 42) remains required to populate read-only
  `UTC_TIME` for on-device weekly schedules.

---

## Entity Ergonomics & Recorder Hygiene (ADR-13)

### ADR-13: Streamlined Default Entity Set with Coordinator-Backed Dashboard and Opt-In Automation Entities

- **Context:** After persistent device settings ([ADR-10](#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync))
  and extra comfort tags ([ADR-12](#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs))
  landed, a single `M-WRG-II (-FC)` unit created `60` enabled-by-default
  entities (`323` on a 6-unit reference setup), cluttering Home Assistant's
  device pages, entity pickers, and Recorder even though the built-in dashboard
  already manages persistent settings, humidity/CO₂ curves, airflow balance,
  dehumidification, and system health directly through coordinator-backed
  WebSocket payloads (PR #186). Meanwhile, Home Assistant users who run without
  the built-in dashboard or automate specific settings still need every
  parameter available as a native entity.
- **Decision:** Set `entity_registry_enabled_default = False` for 43 secondary
  entities (42 per room + 1 gateway):
  - All 33 persistent device-setting entities (`29` `MeltemDeviceSettingNumber`
    and `4` `MeltemDeviceSettingSwitch`) and all `6` `CONTROL_SETTING_DESCRIPTIONS`
    (`humidity_*` and `co2_*` curve numbers).
  - Derived helpers `airflow_balance` (`sensor.py`) and
    `dehumidification_possible` (`binary_sensor.py`).
  - Diagnostics `data_health` (`binary_sensor.py`) and
    `gateway_connected_devices` (`sensor.py`).
  Keep `DeviceConfigManager` background trickle sync and hourly
  `control_settings` polling active unconditionally so the built-in dashboard
  operates identically and enabling any disabled config entity exposes live
  values and writes immediately without extra setup. Keep
  `gateway_connected_devices` gated behind its on-demand `connected_devices`
  gateway read so disabling it by default eliminates 1 gateway poll/min until
  opted in. Keep all primary controls, core measurements, and key alerts
  enabled by default (`15` on `s_plain`/`ii_plain`, `21` on `s_f`/`ii_f`,
  `22` on `s_fc`/`ii_fc`, `23` on `ii_fc_voc`, and `4` on the gateway:
  `gateway_connectivity`, `gateway_supply_air_flow`,
  `gateway_extract_air_flow`, `gateway_airflow_delta`).
- **Consequences:** Reduces default enabled entities by ~60–65 % (`323 → 120`
  on the 6-unit reference setup) and drops one idle gateway poll per minute
  while preserving 100 % dashboard parity, 100 % dashboard-free opt-in
  usability, and zero breaking changes for existing installations (Home
  Assistant never retroactively disables already-enabled registry entries).
