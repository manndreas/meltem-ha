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
| [ADR-1](#adr-1-serialized-gateway-lock-shared-rate-cap-and-shared-modbus-transport) | Serialized Gateway Lock & Shared Transport | One gateway lock, start-to-start pacing (`0.1 s` floor), fail-closed `PolicyUnit` & `no_retry` semantics |
| [ADR-2](#adr-2-target-register-write-confirmation-and-optimistic-overlays) | Target-Register Write Confirmation | `41100..41106` polling, `41121` readback, latest-wins airflow coalescing & `GatewayMaintenanceState` |
| [ADR-3](#adr-3-thin-js-and-fat-python-frontend-with-typed-websocket-contracts-and-lazy-chunks) | Thin-JS / Fat-Python Frontend & Lazy Chunks | Zero-Modbus-I/O WS builders, `FrontendBroker`, unified i18n, generated TS contracts & lean chunks |
| [ADR-4](#adr-4-material-3-tonal-surfaces-borderless-primitives-and-forced-colors-accessibility) | Material 3 Tonal Surfaces & Forced Colors | Design System 2.0 split (`/* @__PURE__ */`), opaque `--mv-surface-overlay`, HCM `forced-color-adjust: none`, `rem` breakpoints |
| [ADR-5](#adr-5-interactive-controls-waapi-motion-and-architectural-house-flow) | Controls, WAAPI Motion & House Flow | 2.5D Iso House on MV tokens, dual room sliders (`Linked`/`Split`), iOS pointer slider, backend-synced cross-vent favorites |
| [ADR-6](#adr-6-four-tab-dashboard-architecture-and-split-pane-settings-workspace) | Dashboard IA & Settings Workspace | 4 tabs (`Overview`, `Climate`/`History`, `System`, `Settings` + `device-config`), 7–16 unit tile grid, dirty-guarded Settings, 12 lazy cards |
| [ADR-7](#adr-7-top-layer-popover-api-for-inter-card-tooltips) | Top-Layer Popover & Dialog Shell | Top-Layer `popover` for tooltips (`manual`) & menus/popouts (`auto`) + unified 3-zone sticky `<dialog>` shell |
| [ADR-8](#adr-8-repo-local-pure-stdlib-tooling-core-with-deterministic-drift-check) | Repo-Local Pure-Stdlib Tooling Core | Lean repo-local stdlib `tools/` & slim single-file `deploy_ha.py` (drift checker & `ship_pr` retired) |
| [ADR-9](#adr-9-scoped-frontend-custom-elements-and-three-tier-cross-repo-parity) | Scoped Frontend Elements & Controllers | `<mv-*>`/`--mv-*` scoping & pure headless controllers (Tier 3 cross-repo token drift parity retired) |
| [ADR-10](#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync) | Persistent Tag Allowlist & 2-Tier Sync | Compile-time 33-tag allowlist + RO `Tag 33`, split `coordinator/device_config.py`, `DeviceConfigStore`, 2-tier trickle |
| [ADR-11](#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save) | Schedule CRUD, `41126` Latch & Native Save | `490xx` (`no_retry=True`, `ADD`-before-`DELETE`), `41126` latch, `41106` override states, imperial-safe WS save |
| [ADR-12](#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs) | Offline Commissioning, Slave-1 Guardrails & Native Dialogs | Slave-1 choke point, `GatewayMaintenanceState`, `EVENT_HOMEASSISTANT_STOP`, EU-DST sync, sticky `<mv-pairing-dialog>` |
| [ADR-13](#adr-13-streamlined-default-entity-set-with-coordinator-backed-dashboard-and-opt-in-automation-entities) | Streamlined Default Entities & Opt-In Config | Secondary config/derived/diagnostic entities default disabled; `filter_check_recommended` default-on; thermal energy write throttling |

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
  `TransportPolicy` and fail-closed `PolicyUnit` facade (`device/transport.py`):
  - **Start-to-start pacing with `0.1 s` floor:** Pace requests start-to-start
    against `max_requests_per_second` while always preserving at least
    `REQUEST_GAP_SECONDS = 0.1 s` of completion-to-start idle gap on the bus
    (avoiding finish-to-start latency compounding while honoring the hardware
    inter-frame floor).
  - **Fail-closed `PolicyUnit` & non-idempotent `no_retry`:** `PolicyUnit`
    exposes only explicitly allowlisted `ModbusUnit` methods (no `__getattr__`
    pass-through to unguarded transport handles), blocks `41030..41098` and
    factory reset (`56789`) on slave `1`, guards slave `2..16` tag-selector
    operations, retries idempotent reads/writes at most once, and enforces
    strict `no_retry=True` on non-idempotent commands (`41107`, `43005`,
    `43399`, `49000`).
  - **Fault isolation & 16-unit scaling:** Retain the 5 s per-unit read
    recovery pause, quiet window before link recycle, component exception
    backoff, silent-room poll throttling, and dynamic staleness/fairness scaling
    for up to 16 units. Frontend builders and dashboard exports never issue
    Modbus I/O.
- **Consequences:** Prevents 868.3 MHz bus saturation, frame interleaving,
  duplicate non-idempotent command execution on lost ACKs, and silent units
  starving healthy neighbors or forcing link recycles, while improving poll
  throughput under start-to-start pacing.

### ADR-2: Target-Register Write Confirmation and Optimistic Overlays

- **Context:** Measured airflow registers (`41020`/`41021`) lag behind fan
  changes and never immediately confirm a write; many units refuse routine
  reads of the write-side `41120..41124` block; read-only status register
  `41101` reports balanced targets in coarse `200 + airflow / 10` steps;
  wall-clock comparisons break across NTP jumps; rapid slider drags can queue
  redundant writes behind `_gateway_lock`; and bus-critical maintenance
  workflows (soft-reboot, RF pairing, self-test) must never interleave.
- **Decision:** Poll read-only status registers (`41100..41106`) for routine
  mode, override, and scheduler state. Display pending commands via
  `OptimisticOverlay` instances settled strictly against subsequent group
  readbacks detected via read-health baselines and monotonic clocks
  (`ReadHealth.last_success_monotonic`, `WriteConfirmation.started_monotonic`).
  Coalesce concurrent per-room airflow slider bursts latest-wins in
  `WriteController` while waiting for `_gateway_lock` (fenced whenever a
  non-airflow command arrives), confirm balanced manual airflow writes with a
  bounded single-register read of `41121` while eligible within
  `WRITE_HEALTH_RETENTION_SECONDS`, track explicit outcomes (`pending`,
  `confirmed`, `mismatch`, `unconfirmed`, `unverifiable`, `failed`,
  `superseded`) in `WriteConfirmations`, and guard gateway-wide maintenance
  workflows (`SOFT_REBOOT`, `PAIRING`, `SELF_TEST`) with the exclusive
  `GatewayMaintenanceState` state machine (`coordinator/gateway_management.py`).
- **Consequences:** Entities present honest pending, confirmed, and issue
  states without flooding the gateway with redundant slider bursts or
  immediate confirmation loops; system clock jumps cannot stall confirmations;
  and maintenance workflows stay mutually exclusive across restarts and UI/service
  triggers.

### ADR-3: Thin-JS and Fat-Python Frontend with Typed WebSocket Contracts and Lazy Chunks

- **Context:** The built-in sidebar dashboard and 12 custom cards must operate
  100% locally with zero extra Modbus traffic, full bilingual (`en` / `de`)
  parity, standalone Lovelace composability, multi-tab scalability, and minimal
  maintenance risk across Home Assistant frontend releases.
- **Decision:** Build dashboard views, sections, and card payloads in Python
  (`custom_components/meltem_ventilation/frontend/`) strictly from in-memory
  coordinator state and Home Assistant registries. Share coalesced 50 ms
  Blake2b-deduplicated push streams across connected browser tabs via
  `FrontendBroker` (`frontend/subscriptions.py`) with fine-grained
  `FrontendUpdateTopic` filtering so unrelated polls do not rebuild heavy
  maintenance or settings payloads. Generate TypeScript wire contracts from
  Python `TypedDict` definitions (`schemas.py` →
  `frontend/src/generated/ws_types.ts`) and unify card/strategy/editor copy
  through the single `locale/{en,de}.json` → `frontend/src/generated/i18n/*.ts`
  pipeline. Persist cross-ventilation favorites server-side in
  `CrossVentFavoritesStore` (`cross_vent_favorites_store.py`) rather than
  browser-local storage. Compile TypeScript + Lit via a lean `frontend/build.mjs`
  `esbuild` pipeline (without a custom template lexer) into a tiny uncached
  strategy/lazy-shell entry bundle plus content-hashed immutable per-card and
  shared-core chunks without embedding private `<ha-*>` components.
- **Consequences:** Opening dashboards or exporting YAML/JSON never touches
  the Modbus bus; multi-tab event-loop load drops substantially via
  `FrontendBroker`; Python↔TypeScript wire drift and EN/DE copy drift are
  caught at CI time; and custom cards stay resilient against private Home
  Assistant frontend component changes.

---

## Material 3 UI, Dashboard IA & Frontend UX (ADR-4 – ADR-7)

### ADR-4: Material 3 Tonal Surfaces, Borderless Primitives, and Forced-Colors Accessibility

- **Context:** Box-in-box card borders felt dated beside modern Home Assistant
  tile cards, while naive borderless pastel fills collapse below WCAG 2.2 AA
  contrast in Light Mode, translucent custom themes (e.g. Glassmorphism) make
  floating overlays unreadable, `Highlight`/`HighlightText` blocks without
  `forced-color-adjust: none` render black-on-black in Windows High Contrast,
  and monolithic CSS exports defeated bundler tree-shaking.
- **Decision:** Adopt Design System 2.0 ([UI_STYLE_GUIDE.md](./UI_STYLE_GUIDE.md))
  split across focused modules under `frontend/src/styles/` (`tokens-core.ts`,
  `menu.ts`, `disclosure.ts`, `forms.ts`, `dialog.ts`, `card_patterns.ts`,
  re-exported via the `tokens.ts` barrel) with explicit `/* @__PURE__ */`
  annotations on every `css` export so `esbuild` tree-shakes unused sheets per
  card chunk. Ground every card in theme-derived tonal surface tokens
  (`--mv-surface-tonal`, `--mv-surface-tonal-hover`, `--mv-surface-recessed`,
  `--mv-active-fill`, `--mv-tint-*`), a guaranteed opaque
  `--mv-surface-overlay` layer for menus/tooltips/dialogs on translucent themes,
  Home Assistant border radii (`--mv-radius-*`), circular `36 px` tinted header
  icon badges (retaining `3 px` `border-inline-start` on inner alert banners),
  kept hairline card header dividers, `>= 12 px` font-size floor, `rem`-based
  container/responsive breakpoints for WCAG 200 % text zoom, block-level text
  truncation (`.mv-truncate`), mandatory `--mv-control-border` on `<input>` and
  `<select>`, and centralized `@media (forced-colors: active)` fallbacks using
  `forced-color-adjust: none` on `Highlight`/`HighlightText` surfaces. Never
  override `<ha-card>`'s theme-controlled outer border or radius.
- **Consequences:** Cards integrate cleanly with Light, Dark, Solarized,
  Catppuccin, Glassmorphism, and custom Home Assistant themes while meeting
  WCAG 2.2 AA (`>= 4.5:1` text, `>= 3.0:1` non-text/controls, `>= 24×24 px` /
  `40–44 px` coarse targets, `320 px` reflow, `200 %` text zoom), staying
  legible in Forced Colors Mode, and keeping per-card CSS payloads lean.

### ADR-5: Interactive Controls, WAAPI Motion, and Architectural House Flow

- **Context:** Cards need immediate native-`m³/h` airflow control across
  desktop, mobile, and iOS touchscreens without duplicating numeric readouts,
  hiding measured-vs-target divergence, hardcoding dark hex colors in the
  house illustration, or allowing redundant or unsafe 868.3 MHz bulk writes.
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
  - **Dual room sliders & explicit coupling:** Retain both supply and extract
    `<mv-airflow-slider>` controls on room cards paired with the labeled
    **Linked** / **Split** switch chip and passive decorative bracket so both
    directions stay immediately inspectable and directly operable.
    `<mv-airflow-slider>` uses an inside-track `4 px` vertical indicator
    (`min-width: 16 px` fill floor for small non-zero values above `min`, muted
    `>= 3:1` indicator at `min`/`0`), pointer-event track tapping for iOS
    Safari SC 2.5.7 parity, `showTicks = false` by default, measured-vs-target
    divergence readout visible in all layouts, and circle-arrow direction icons
    with RTL mirroring. Keep `<mv-airflow-slider>` and pure airflow/preset
    helpers decoupled from `MeltemWidgetCard` so future native Home Assistant
    Tile card features (`window.customCardFeatures`,
    [IDEAS.md #20](./IDEAS.md#20-tile-card-features-for-meltem-units)) can wrap
    the tested primitives directly.
  - **Phase-preserving WAAPI motion:** drive fan rotation and airstream dashes
    via `FlowAnimationController` (`updatePlaybackRate()`), honoring
    `AnimationVisibilityController` (off-screen/background pause) and
    `prefers-reduced-motion`.
  - **2.5D Iso House on theme tokens:** Keep the architectural 2.5D Iso Glass
    Stage house visual (`frontend/src/cards/house/` and `house_flow/`) driven
    strictly by theme-adaptive MV tokens (zero hardcoded dark hex colors, zero
    SVG `<text>` nodes, `>= 12 px` HTML overlays, symmetric RTL mirroring).
  - **5-pill house action row, backend-synced favorites & bus-safe write guards:**
    Consolidate whole-house controls into `Mode ▾`, `Intensive` (2-way
    confirmation when partial), `Cross-ventilation ▾` (dropdown launching
    backend-synced Home Assistant favorites from `cross_vent_favorites_store.py`
    with imbalance warning indicators, or direct Studio link when none are
    saved), contextual `Custom ▾` coupled/split panel (frost-protection check,
    imbalance warning, and `0/0` guard), and `All off`. Skip already-matching
    units on bulk preset writes, block cross-ventilation start when
    participating units are offline or in frost protection, guard split writes
    during frost protection, keep climate charts borderless with tonal legend
    chips, and unify inline write-error details + retry controls across cards.
- **Consequences:** Preserves immediate two-direction airflow visibility and
  the signature Iso House overview while ensuring full theme adaptability,
  cross-device cross-ventilation favorites sync, iOS touch reliability, and
  safer 868.3 MHz radio writes.

### ADR-6: Four-Tab Dashboard Architecture and Split-Pane Settings Workspace

- **Context:** Multi-unit installations need whole-house control, climate
  comparison, filter/Modbus diagnostics, live integration options (unified room
  sorting, DIN 1946-6 building physics, filter reminders, Modbus throttling),
  and local device-setting / weekly schedule management in one cohesive place
  scaling smoothly from 0 to 16 units.
- **Decision:** Structure the built-in dashboard around **4 top-level tabs**
  (`Overview`, `Climate` / `History`, `System`, `Settings` — preserving
  `device-config` as a backwards-compatible path alias) across **12 lazy-loaded
  custom cards**, plus two subviews (`cross-ventilation` and
  `room-<unit-slug>`):
  1. **Overview (`overview`):** Balanced room grid (2-col for 2/4 units, 3-col
     for 3/5/6 units, and a shared multi-column `tile` section for `7–16` units
     eliminating orphan single-card rows); single-unit setups render directly
     without an extra subview click; empty gateways (`0` units) link straight
     to **Settings → Advanced & gateway**.
  2. **Cross-ventilation (`cross-ventilation`, `back_path: overview`, `>= 2` units):**
     Interactive studio with backend-synced favorites paired beside the
     multi-room climate comparison chart.
  3. **Room detail (`room-<unit-slug>`, `>= 2` units):** Focused live/telemetry
     view emitting `meltem-room-card` (with a direct gear shortcut into that
     room in **Settings**), `meltem-heat-recovery-card` (climate profiles), and
     `meltem-climate-chart-card` across **all profiles**; persistent device
     settings and weekly schedules live centrally in **Settings** (remaining
     standalone in the Card Picker).
  4. **System (`maintenance`):** Pairs `meltem-filter-maintenance-card` (with
     per-room and bulk **Mark all checked** acknowledgement) alongside
     `meltem-system-health-card` (with on-demand anonymized issue-report
     preview/copy) above the 24 h native HA `logbook`.
  5. **Settings workspace (`settings`, `mdi:cog-outline`, with `device-config`
     alias):** Mounts one full-width `meltem-integration-settings-card`
     (`layout: "workspace"`) combining a shared-validator **Integration &
     dashboard** editor (including admin **Gateway management & unit pairing**)
     with **Devices & schedules** (`meltem-device-config-hub-card` and an
     auto-collapsing per-room tree opening each `meltem-unit-settings-card`
     category via flat `active_section` mode plus `meltem-schedule-card`,
     protected by dirty-draft guards across room and section switches).
  Keep `meltem-climate-matrix-card` from `>= 2` climate units (omitting the
  redundant HRV card wall at `>= 4` climate units) and place live status cards
  above the 24-hour `meltem-climate-chart-card` on the `Climate` tab.
- **Consequences:** Consolidates everyday integration, gateway, and per-device
  settings into one predictable split-pane workspace, scales cleanly up to 16
  units, prevents silent draft loss, and preserves standalone Card Picker usage.

### ADR-7: Top-Layer Popover API for Inter-Card Tooltips

- **Context:** Home Assistant's Sections grid isolates stacking contexts per
  card, and `overflow: hidden` / `position: absolute` menus or modals clip near
  card edges or lose their action buttons in mobile landscape viewports.
- **Decision:** Render both tooltips and floating dropdown menus/popouts in the
  browser Top Layer via the HTML Popover API, and standardize modal dialogs on
  a shared 3-zone sticky shell:
  - **`<mv-tooltip>` (`popover="manual"`):** explicit `position: fixed; inset:
    auto; margin: 0; overflow: visible;` (preserving the `::after` WCAG 1.4.13
    hover bridge), single-active tooltip coordination, `Escape` handling with
    `preventDefault()` so dismissing a tooltip never closes an enclosing
    `<dialog>`, post-`showPopover()` viewport clamping (`--mv-tip-shift`,
    RTL-first, pinch-zoom `max-width`), capture-phase scroll handling, and
    feature-detected fallback for `happy-dom`.
  - **Floating menus & popouts (`styles/menu.ts`, `popover="auto"`):** promote
    `.mv-menu-panel` dropdowns and contextual popouts into the Top Layer with
    viewport-clamped `max-height` + vertical scrolling, guaranteed opaque
    `--mv-surface-overlay`, and capture-phase `OutsidePointerController`
    dismissal.
  - **Unified 3-zone sticky `<dialog>` shell (`styles/dialog.ts`):** all modal
    dialogs (pairing wizard, DIN concept, filter guide, confirmations) use a
    sticky header, scrollable body (`100dvh`-bounded), and sticky action footer
    so primary actions remain reachable even in smartphone landscape viewports.
- **Consequences:** Tooltips, dropdown menus, and modal action footers never
  clip behind neighboring Lovelace cards, scroll containers, or short mobile
  landscape viewports while remaining deterministic in unit tests.

---

## Cross-Repo Tooling & Frontend Sharing Boundaries (ADR-8 – ADR-9)

### ADR-8: Repo-Local Pure-Stdlib Tooling Core with Deterministic Drift Check

- **Context:** Maintaining a multi-thousand-line multi-module SSH deploy
  framework (`tools/_ha_deploy/`), a PR-wrapper script (`tools/ship_pr.py`),
  and an unscheduled cross-repo drift checker (`tools/check_cross_repo_drift.py`)
  created disproportionate maintenance overhead for a single-maintainer
  integration without adding CI value.
- **Decision:** Keep developer tooling strictly repo-local, lean, and
  pure-stdlib — focusing on high-value codegen, simulation, hygiene, and
  release primitives (`tools/generate_ws_types.py`, `tools/sync_translations.py`,
  `tools/mock_gateway.py` + `_mock_model.py`, `tools/check_changed.py`,
  `tools/ci_helpers.py`, `tools/release_helpers.py`, `tools/scheduled_ci_helpers.py`,
  `tools/_atomic_io.py`, `tools/_codegen.py`, `tools/capture_screenshots.py`,
  and live-gateway scripts) plus a slim single-file `tools/deploy_ha.py`
  (`make deploy-check`, `make deploy`, `make deploy-official`). Retire
  `tools/check_cross_repo_drift.py` (`make drift-check`), `tools/ship_pr.py`
  (`make ship`), `tools/capture_setting_family.py`, and the multi-module
  `tools/_ha_deploy/` package. Standard PR workflow uses `git push` and `gh pr`
  directly.
- **Consequences:** Cuts tens of thousands of lines of meta-tooling and
  tooling-test maintenance overhead while preserving bare-`/usr/bin/python3`
  CI execution, local release dry-runs, and zero-dependency codegen/hygiene.

### ADR-9: Scoped Frontend Custom Elements and Three-Tier Cross-Repo Parity

- **Context:** Home Assistant shares one global `window.customElements`
  registry across all installed integrations, so different versions of an
  unprefixed custom element silently pin whichever integration loads first.
  Meanwhile, automated cross-repo Tier-3 `tokens.ts` marker parity was never
  wired into CI and is superseded by retiring the cross-repo drift checker
  ([ADR-8](#adr-8-repo-local-pure-stdlib-tooling-core-with-deterministic-drift-check)).
- **Decision:** Keep custom elements and CSS custom properties strictly
  integration-scoped (`<mv-*>` / `--mv-*`) and retain pure headless Lit
  controllers (`confirm_action.ts`, `card_width.ts`, `animation_visibility.ts`,
  `interval.ts`, `escape.ts`, `outside_pointer.ts`, `bulk_copy.ts`,
  `roving_tab.ts`) decoupled from domain styles. **Retire Tier 3** (no
  `SHARED-M3-CORE` markers in `styles/tokens-core.ts` and no automated
  cross-repo drift checker); evolve `meltem-ha`'s Design System 2.0 styles
  directly in `frontend/src/styles/`.
- **Consequences:** Eliminates global `customElements` registry collisions
  when multiple custom integrations coexist in Home Assistant while removing
  unnecessary cross-repo synchronization ceremony.

---

## Local Device Configuration & Weekly Schedules (ADR-10 – ADR-11)

### ADR-10: Strict Persistent Device-Settings Tag Allowlist, Separate Config Store, and Two-Tier Paced Sync

- **Context:** Meltem `M-WRG-GW` units persist 33 hardware-verified user-facing
  parameters behind a shared tag selector (`40911` → `40901..40902` read,
  `40949..40952` → `40954` write). The same tag namespace contains dangerous
  service, calibration, frost-tuning, RF-binding, boot, and factory-reset tags.
  Meanwhile, exposing 21–33 configuration entities per unit across 6–16 units
  risks saturating the 868.3 MHz gateway bus, bloating the Recorder database,
  or falsely marking powered-off units available at boot if cached NVM values
  were placed in `RoomState`.
- **Decision:**
  - **Strict compile-time allowlist & profile gate:** Enforce
    `is_strict_int(tag_id)` (rejecting `bool`), `tag_id in ALLOWED_USER_TAG_IDS`
    (33 user tags; `READ_ONLY_DIAGNOSTIC_TAG_IDS` kept disjoint for `Tag 33`),
    and `room.profile in spec.profiles` on every read and write in both
    `device_settings.py` and `modbus_client.py`, keeping raw
    `40911`/`40949..40952` components private inside `MeltemRoomDevice`.
  - **Separate persistent store, modular coordinator delegate & Recorder hygiene:**
    Persist cached tag values, sync timestamps, and schedules exclusively in
    `DeviceConfigStore` (`meltem_ventilation_device_config_<entry_id>`, managed
    by `coordinator/device_config.py` split into `_device_config_trickle.py`,
    `_device_config_schedule.py`, and `_device_config_bulk.py`), strictly
    outside `RoomState._ROOM_VALUE_FIELDS` and `READ_GROUP_ENTITY_KEYS`, and
    prune removed units cleanly on unbind. Emit **zero `extra_state_attributes`**
    on `MeltemDeviceSettingNumber` and `MeltemDeviceSettingSwitch` entities.
  - **Two-tier paced background sync:** Chain `coordinator._device_config`
    into `coordinator/polling.py:schedule_next_tick` under the shared gateway
    lock and pre-selector quarantine checks: **Tier 1** (`Tags 11..15`,
    keypad/intensive) runs after `startup_jobs` finish; **Tier 2** (remaining
    tags + schedule slots) trickles at most 1 tag or 1 schedule slot per idle
    tick (`DEVICE_CONFIG_TRICKLE_GAP_SECONDS = 2.0 s`) with a dynamic 16-unit
    anti-starvation floor, cross-tick `_partial_schedule` buffering,
    `synced_at + 6 h` restart preservation, per-room `0x02`/`0x03`
    unsupported-tag marking, and exponential `0x05` per-`(slave, tag)` backoff.
- **Consequences:** All 21–33 persistent settings per unit stay cleanly
  separated from live room state with zero Recorder attribute bloat, zero
  false boot availability on offline units, zero exposure of service tags,
  and verified coexistence with 10 s airflow polling.

### ADR-11: Local On-Device Weekly Schedule CRUD, `41126` Sticky-Latch Handling, and Canonical Native-Unit Settings Save

- **Context:** Local weekly schedules use split holding-register blocks
  (`49000..49002` and `49011..49017`, separated by an unmapped `49003..49010`
  `0x02` hole) plus scheduler control register `41126` (separated from
  `41120..41124` by unmapped `41125`) and status register `41106`. Live
  hardware testing proved that `41126` is a sticky latch, that `ADD` auto-sorts
  and `DELETE` compacts slots densely (making blind transport retries on
  `49000` or `DELETE`-before-`ADD` edits destructive), and that writing raw
  `°C`/`m³/h` tag numbers through HA's generic `number.set_value` service can
  silently corrupt NVM values on imperial (`°F` / `CFM`) Home Assistant
  instances.
- **Decision:**
  - **Split-block schedule CRUD & slot safety:** Read/write `49000..49002` and
    `49011..49017` as two distinct components with strict `no_retry=True` on
    non-idempotent `49000` commands so a lost ACK after `DELETE` or `ADD` can
    never silently shift and delete an adjacent switchpoint. Before any `EDIT`
    or `DELETE`, run a 1-slot `READ` verifying `(day_of_week, hour, minute)`
    matches `expected_day/hour/minute`; use in-place `EDIT` (`49000 = 1`) when
    the timestamp is unchanged, and **`ADD`-before-`DELETE`** (when `< 42`
    slots exist, with rollback on abort/failure) whenever a timestamp moves so
    a mid-edit failure never loses the switchpoint. Automatically disarm
    (`41126 = 3`) when `clear_schedule` (`DELETEALL`, `49000 = 3`) or deleting
    the final switchpoint runs while armed. Guard multi-step schedule mutations
    and bulk copies with a per-room `schedule_lock` outside `_gateway_lock`,
    yielding `_gateway_lock` per step and skipping identical targets.
  - **`41126` sticky-latch clearing & `41106` decoding:** Keep `41125` out of
    `ModeBlock` (`((41120, 41124), (41126, 41126))`), track
    `runtime.scheduler_register_set`, and send `41126 = 0`
    (`clear_stale_scheduler=True`) on normal non-schedule mode commits whenever
    `scheduler_register_set` or `time_program_active` is true — allowing manual
    overrides to transition `41106: 1 -> 2` cleanly (surfaced in the schedule
    UI). Decode `41106` states (`0` = off/empty, `1` = active, `2` = temporary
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
- **Consequences:** Weekly schedules stay slot-safe across retries, mid-edit
  failures, concurrent edits, and auto-compaction; manual overrides work
  reliably; and imperial HA users can edit all device settings without silent
  `°F`/`CFM` corruption.

---

## Offline Commissioning & Gateway Management (ADR-12)

### ADR-12: Local 100% Offline Commissioning, Slave-1 Transport Guardrails, EU-DST Winter-Offset Sync, and Shadow-DOM Native Dialogs

- **Context:** Initial RF unit pairing/unbinding, gateway timezone/DST
  alignment, and non-destructive gateway recovery must run 100% locally without
  the cloud-backed Meltem app while protecting high-blast-radius Airios
  `BRDG-02EM23` slave-1 registers (`41030..41098` cloud credentials,
  `41107 = 56789` factory reset), avoiding `UTC+3` EU-DST double-offsets,
  preventing USB `ttyACM0` → `ttyACM1` shifts on soft-reboot, ensuring clean
  teardown on Home Assistant stop, and keeping `gateway_connectivity` alive on
  Day-1 `0`-unit gateways.
- **Decision:**
  - **Defense-in-depth Slave-1 choke point (`PolicyUnit` in
    `device/transport.py`):** Fail-closed facade (no `__getattr__`) permanently
    rejecting any slave-1 read or write overlapping `41030..41098`,
    allowlisting slave-1 writes strictly to
    `{41021, 41022, 41107, 43000..43005, 43399}`, forbidding `FC 0x10` writes
    overlapping `41107`, and requiring `is_strict_int(value) and value == 12345`
    for `41107` (`FC 0x06`, `no_retry=True`). Factory reset (`56789`) is
    permanently unsendable across transport, component, client, and mock
    layers, verified in `test_security_surface.py`.
  - **Exclusive `GatewayMaintenanceState`, locked soft-reboot & `EVENT_HOMEASSISTANT_STOP`:**
    Coordinate soft-reboot, RF pairing, and per-unit self-tests through
    `GatewayMaintenanceState` (`IDLE` / `SOFT_REBOOT` / `PAIRING` /
    `SELF_TEST`) so bus-critical maintenance operations never overlap. Register
    an `EVENT_HOMEASSISTANT_STOP` listener in `__init__.py` so active
    self-tests restore unit airflow, pending pairing sessions roll back cleanly
    inside `asyncio.shield(...)`, and debounced stores flush before shutdown.
    Hold `coordinator._gateway_lock` across `41107 = 12345` (`no_retry=True`) →
    shielded `await client.async_disconnect_gateway()` → interruptible `3.5 s`
    wait → bounded readiness probe (`<= 5 × 1.0 s`) → clearing transient
    backoffs → refreshing gateway clock and uptime.
  - **EU-DST winter-standard-offset sync & clock status:** Model `41022` in
    `GatewayTimeSettings` (`integer(..., signed=True)`, `-720..840` min) and
    allowlist `41021` strictly to `{0, 4}`. Verified EU DST zones write
    `dst_type = 4` plus the **winter standard offset** (`+60` year-round for
    `Europe/Berlin`); fixed-offset and non-EU DST zones write `dst_type = 0`
    plus the current effective UTC offset. Read `41015..41022` via non-raising
    `GatewayClockStatus` mapping `UTC = 0 / 0xFFFFFFFF` cleanly to `"no_ntp"`
    (also surfaced on the disabled-by-default `gateway_clock_status` diagnostic
    enum sensor).
  - **HA-free `GatewayPairingRunner`, Day-1 empty gateway & atomic unbind:**
    Implement the pairing state machine, DataMatrix/R-code parser (never
    echoing raw input; rejecting `R000000` and gateway QR codes), and clock
    evaluator in HA-free `gateway_pairing.py`. Run live
    `discover_gateway_units(..., strict=True)` preflight under `_gateway_lock`
    before `CREATE_NODE` (`43005`, `no_retry=True`), track
    `node_created_by_session` so rollback `REMOVE_NODE` (`43399`,
    `no_retry=True`) never deletes a pre-existing unit, and execute cleanup
    inside `asyncio.shield(...)`. Split `"auto"` into `45 s` Pass 1
    (`M-WRG-II`) + `45 s` Pass 2 (`M-WRG-S`), run a `20 s` `43901` liveness
    heartbeat on `0`-unit empty gateways, and prune all stores, options, and
    reused `DeviceRegistry` `name_by_user` values on atomic unbind.
  - **3-zone sticky `<dialog>` shell, 33-tag allowlist & read-only `Tag 33`:**
    Mount the lazy-loaded `<mv-pairing-dialog>` (`frontend/src/components/pairing_dialog.ts`)
    on the shared 3-zone sticky `<dialog>` shell (`MV_DIALOG_SHELL_STYLES` in
    `styles/dialog.ts`, `showModal()`, `overscroll-behavior: contain`, reload
    holdover). Maintain the 33-tag `ALLOWED_USER_TAG_IDS` allowlist (including
    `Tag 19` `keypad_enabled`, `Tag 122` `mode_led_on_time`, `Tag 132`
    `status_led_on_time`) and disjoint read-only `Tag 33`
    (`READ_ONLY_DIAGNOSTIC_TAG_IDS`).
- **Consequences:** Enables 100% cloud-free Day-1 commissioning, safe local
  unit pairing/unbinding, accurate EU-DST schedule timing, crash/shutdown-safe
  maintenance restoration, and reliable mobile-landscape dialog ergonomics.

---

## Entity Ergonomics & Recorder Hygiene (ADR-13)

### ADR-13: Streamlined Default Entity Set with Coordinator-Backed Dashboard and Opt-In Automation Entities

- **Context:** Exposing all 33 persistent device settings, 6 sensor-curve
  numbers, and secondary diagnostic/derived helpers enabled by default
  cluttered Home Assistant device pages and bloated the Recorder database even
  though the built-in dashboard reads the coordinator directly. Conversely,
  leaving `binary_sensor.<unit>_filter_check_recommended` disabled by default
  rendered the integration's own native `filter_check_recommended` automation
  trigger/condition inactive out of the box, and unthrottled cumulative thermal
  energy updates wrote redundant sub-Wh rows to the Recorder.
- **Decision:** Keep secondary configuration, derived helper, and diagnostic
  entities disabled by default (`entity_registry_enabled_default = False`) —
  all 33 persistent device-setting entities, all 6 `CONTROL_SETTING_DESCRIPTIONS`,
  `airflow_balance`, `dehumidification_possible`, `data_health`,
  `gateway_connected_devices`, `gateway_clock_status`, RF/operating-hour/thermal
  and building-physics entities — with two refinements:
  1. **`filter_check_recommended` enabled by default:** Keep
     `binary_sensor.<unit>_filter_check_recommended` (`entity_registry_enabled_default = True`)
     enabled out of the box (zero Modbus traffic, zero state churn while
     healthy) so the built-in `meltem_ventilation.filter_check_recommended`
     automation trigger and condition work immediately without manual entity
     activation.
  2. **Thermal energy Recorder write throttling (`thermal_energy.py`):** Gate
     Home Assistant state writes on opt-in cumulative `kWh` sensors through
     `_EnergyPublishGate` (`ENERGY_PUBLISH_MIN_DELTA_KWH = 0.01`,
     `ENERGY_PUBLISH_MAX_INTERVAL_SECONDS = 900`), retaining full sub-Wh
     integration precision in memory while eliminating ~95 % of tiny
     every-60-second Recorder writes.
  Keep `DeviceConfigManager` background trickle sync and hourly
  `control_settings` polling active unconditionally so the built-in dashboard
  operates identically and enabling any disabled config entity exposes live
  values immediately; keep `gateway_connected_devices` and opt-in room
  RF/operating-hour entities gated behind on-demand polling until enabled.
- **Consequences:** Cuts default enabled entities by ~60 % and slashes Recorder
  churn on opt-in thermal energy sensors while ensuring native filter-check
  automations work out of the box and preserving full dashboard-free opt-in
  usability.
