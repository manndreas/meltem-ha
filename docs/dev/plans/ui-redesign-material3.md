# UI Redesign: Material 3 Look That Fits Home Assistant

Design plan for retired `IDEAS.md #15` (see [IDEAS.md](../IDEAS.md)).
Status: **completed (2026-12-28)** across Phases 0–6. Inputs and
deliverables: holistic UX audit (`docs/dev/plans/ux-review-2026-12.md`, retired
`TD-19`), low-level feature inventory (`docs/dev/FEATURE_INVENTORY.md`, retired
`TD-08`), interactive Phase 1 workbench in
[prototype/index.html](ui-redesign/prototype/index.html), and updated standards
in [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md). Resolved the defects
`UX-07`–`UX-12` plus `TD-08`, `TD-19`, `TD-23`, and `TD-26` in
[TECHNICAL_DEBT.md](../TECHNICAL_DEBT.md).

## Goal

A general design update for all Meltem cards: **fewer borders, tonal surfaces,
more modern (Material 3 / HA tile-card style)**, while the cards still blend
in seamlessly with native Home Assistant cards in Light and Dark mode and with
third-party themes. `meltem-ha` is the pilot; the token structure is later
ported to kraut-control (`IDEAS.md #53`).

**Cross-repo (2026-12-28):** kraut-control has its own counterpart plan
(`docs/dev/plans/2026-12-28_UI_REDESIGN_MATERIAL3.md` there, three more
mockups). Recommendation: run Phases 0–3 jointly (one prototype with a shared
token block and one page per repo, one decision log for the shared
decisions), then implement meltem-ha first as the smaller pilot.

Non-goals: new control features beyond the items listed below, new Modbus
reads or writes, use of private `<ha-*>` elements (keeps the `TD-12`
compatibility risk low).

## Inspiration (user-provided, 2026-12-28)

| File | Shows |
| --- | --- |
| [01-filters-system-health.jpg](ui-redesign/01-filters-system-health.jpg) | Filter maintenance list, system & Modbus status, KPI tiles, log card |
| [02-climate-chart-house.jpg](ui-redesign/02-climate-chart-house.jpg) | Climate chart, house scope: legend chips, no divider, segmented range |
| [03-house-and-room-cards.jpg](ui-redesign/03-house-and-room-cards.jpg) | House cockpit + three room cards (normal / normal / off) |
| [04-room-card-detail.jpg](ui-redesign/04-room-card-detail.jpg) | Room card detail: icon badge, mode chip, power, `Gekoppelt` chip, presets |
| [05-cross-vent-and-chart.jpg](ui-redesign/05-cross-vent-and-chart.jpg) | Cross-ventilation studio + room-scope chart with KPI tiles |
| [06-house-flow-silhouette.png](ui-redesign/06-house-flow-silhouette.png) | House-flow graphic "Architecture silhouette (Modern Clean)" |
| [house-flow-template.svg](ui-redesign/house-flow-template.svg) | SVG template for the house graphic (user may still change it) |

Common traits of the mockups: no card-in-card borders, inner tiles as tonal
fills, round icon badges in the header, pill-shaped buttons and chips, a
filled active state (tinted primary) instead of borders, large radii, more
whitespace, legend chips instead of a divider.

## Proposed Process

The user's proposal (prototype agent → joint review → style guide → several
implementation agents → 1–n review agents) is kept. **Run the holistic UX
review `TD-19` (what the dashboards show and where) before Phase 1**, so the
prototype does not polish cards that should be merged, moved, or removed. The
changes below are mine, with the reason for each:

1. **Phase 0 — Baseline & reference (S, 1 agent):** Capture the current
   dashboard (`make screenshots`) **and native HA reference surfaces** (tile
   card, entities card, more-info dialog, settings page; Light/Dark) from the
   local demo HA, plus an inventory of all cards × states (normal, pending,
   split, sensor-auto, intensive, off, offline, error, loading).
   *Why:* "fits perfectly into HA" needs an objective reference; without it
   the review turns into a matter of taste.
2. **Phase 1 — Interactive prototype (M, 1 agent):** One self-contained,
   build-free `prototype/index.html` under `docs/dev/plans/ui-redesign/`
   (no network fonts or CDNs). Toggles: Light/Dark, width (`360`, `412`,
   `880`, `1280` px), state (see Phase 0), DE/EN optional. Screens: house
   cockpit incl. new house graphic (D8) and custom panel (D9), room card
   (normal + `layout: tile`), climate chart, filter list + system health,
   one cross-vent row. **Only HA theme variables and the proposed `--mv-*`
   tokens in a single `:root` block**, so the decisions can be turned into
   `tokens.ts` one to one. **Open design questions (V1–V10) are switchable as
   variants** instead of being decided up front.
3. **Phase 2 — Joint review:** Decide V1–V10, record the outcome in a decision
   log at the end of this file.
4. **Phase 3 — Style guide & token spec (S–M):** Adjust
   [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md) to match the decisions exactly
   (radii, spacing scale, surfaces, state layers, type ramp, icon badge, slider
   anatomy, motion) and list the test expectations that change (CSS parity,
   contrast browser tests, snapshots).
5. **Phase 4a — Foundation slice (M, 1 agent, sequential):** `tokens.ts`,
   `chrome.ts`, shared buttons/chips/segmented/KPI tiles, `mv-airflow-slider`
   (D3/D4), fan motion (D7).
   *Why:* all cards depend on these files; parallel agents would conflict
   there all the time.
6. **Phase 4b — Card fan-out (parallel agents, separate working copies,
   disjoint file ownership):** (1) house + `house_flow`, (2) room,
   (3) climate chart + climate matrix, (4) cross-vent, (5) filters + system
   health, (6) HRV + unit settings. Integrate sequentially onto the feature
   branch.
7. **Phase 5 — Review (parallel reviewers by angle):** (a) visual match with
   the prototype (Light/Dark × widths, screenshots), (b) a11y/contrast/RTL/
   keyboard, (c) regressions and code quality (`make check-full`, snapshot
   diffs), (d) HA-native feel against the Phase 0 references. Then a fix loop.
8. **Phase 6 — Wrap-up:** Regenerate screenshots, `CHANGELOG.md`,
   `docs/DASHBOARD.md`, close `UX-07`–`UX-12`; port to kraut-control as a
   follow-up.

Recommendation: do **not** fix `UX-07`–`UX-12` separately beforehand. Almost
all of them touch exactly the primitives the redesign replaces, so they would
be built twice.

## Items, Assessment & Ratings

Benefit / effort / risk per item (effort `S` < 0.5 day, `M` 1–2 days, `L` > 2
days; risk = regression risk).

| ID | Item | Benefit | Effort | Risk | Assessment |
| --- | --- | --- | --- | --- | --- |
| D1 | Tonal surfaces instead of borders, larger radii, filled active states (all cards) | high | `L` | Medium | Core of the redesign. Touches hundreds of rules (`#15` analysis); contrast tokens (`--mv-border-strong`, borders as WCAG 1.4.11 carriers) must be replaced by surface contrasts that still reach `>= 3:1` for controls. |
| D2 | Room header: round icon badge with a **larger fan icon**, chevron directly next to the name (whole title opens the room/more-info), mode chip, power at the top right | high | `M` | Low–Medium | Saves the separate `>` button, matches the HA tile card. Keep the standalone fallback (`dispatchMoreInfo()`). |
| D3 | **Remove the numbers after the sliders** (and the tick row) | medium | `S` | Low | Agreed: the value is already in the headline and the drag bubble. Careful: the same column also shows the **measured divergence** (`measured_actual`, `room-card.ts` `_renderSplitSliderRow`). It needs a new home (measured marker on the track + tooltip). Keep `aria-valuetext`. |
| D4 | **Slider redesign:** nicer handle (thin pill indicator as in the mockups), handle reaches the ends → `UX-09` | high | `M` | Medium | Used in every card. Conflicts with the M3/HA control-slider pattern (indicator sits *inside* the fill), see V1. |
| D5 | **Link toggle in place of the bracket** (bracket becomes the toggle, possibly slightly bigger) | medium | `S`–`M` | Low–Medium | Elegant: the bracket already shows the coupling, so it can also be the control, and it saves a button. Requirements: hit area `>= 24×24px` (bracket area incl. padding), `role="switch"` + `aria-checked` + label, clear "open bracket" look when split, hover/focus state. Alternative from the mockups: a labeled `Gekoppelt` chip (more explicit, takes more space), see V2. |
| D6 | Supply/extract icons as **house with arrow in/out** | low–medium | `S` | Low | MDI has e.g. `mdi:home-import-outline` / `mdi:home-export-outline` (check against HA's bundled MDI version). Matches the house cockpit semantically. Risk: house glyphs get fiddly at `14–15px`, so compare at real size in the prototype (V4). |
| D7 | **Fan animation ramps up/down** instead of jumping | medium | `S`–`M` | Low | Today `--mv-fan-dur` changes the CSS `animation-duration`, which causes a phase jump; that is why it is quantized into 5 buckets (`shared/flow_motion.ts`). Fix: Web Animations API (`animation.updatePlaybackRate()` / rAF-tweened `playbackRate`, about 1–1.5 s ramp, decelerate to 0 on stop, then `cancel()`), keeps the phase. Also usable for house/HRV flow dashes. `prefers-reduced-motion` = static, keep the `AnimationVisibilityController` pause. Could ship on its own. |
| D8 | **Redesign the house graphic** from the [template](ui-redesign/house-flow-template.svg) | high (eye-catcher) | `M` | Low–Medium | Good basis (rounded walls, double roof beam, recessed wall ducts, fanning inner streams). Needed changes: (1) hard-coded dark hex colors → MV tokens (as-is, `#232323` on a white card breaks Light mode), (2) `<text>` nodes → keep HTML overlays (style guide: 0 `<text>` nodes, `>= 12px` floor; the "Ausgeglichen" pill is `10.5px` in the viewBox, i.e. < 12px at 240px render width), (3) RTL mirroring, (4) dash speed from airflow + D7, (5) show inner streams only at flow > 0, drive the balance bar with the real imbalance, (6) update `house_flow` tests/snapshots. |
| D9 | **House "custom value" panel:** two sliders + coupling like the room card, no longer full width on desktop → `UX-12` | medium–high | `M` | Medium | `meltem_ventilation.set_airflow` already takes `supply_airflow`/`extract_airflow` separately, so no backend change is needed. Risks: bulk writes across units with an active `link_airflow` switch (handle per unit as the room card does), house-wide imbalance = under/overpressure (fireplace! cf. `#10` fireplace guard), so default to coupled and show a warning when split. Layout: `max-width` (about 480px) or an anchored popover below the button (V9). |
| D10 | Presets spread evenly over the full width, clear active state, Intensive via a warm icon accent | medium | `S` | Low | From the PDF/mockups; agreed. Active state only on honest matching (target readback). |
| D11 | Climate chart: legend chips instead of a divider, more breathing room under the plot → `UX-10` | low–medium | `S` | Low | Mockup 02 has no divider at all; this solves `UX-10` as a side effect. |
| D12 | Theme hooks: e.g. `--state-fan-active-color` for the active fan icon, keep the semantic tokens | low–medium | `S` | Low | Better compatibility with custom themes, at nearly no cost. |

### Assessment of the Gemini Suggestions (PDF, 2026-12-28)

| Suggestion | Verdict | Reasoning |
| --- | --- | --- |
| Fewer borders, tonal surfaces | **accept** (D1) | Core of the redesign; contrast caveat see D1. |
| Power button at the top right in the header | **accept** (D2) | Where users expect it; separates it from the coupling logic. |
| Chevron next to the name instead of a `>` box; whole header clickable | **accept** (D2) | Saves a button, HA-native pattern. |
| Remove the divider under the header | **accept** (V8) | Spacing + icon badge give enough structure. |
| "Manuell" as a neutral dropdown chip instead of green | **accept the look, check the function** (V3) | Neutral chip: yes. Making it a real mode dropdown is a functional change (needs its own menu without private HA elements; today modes are switched via the sensor row). Decide in the prototype. |
| Remove the tick row / numbers | **accept** (D3) | See D3 (measured divergence needs a new home). |
| `ha-control-slider` look (full fill + vertical indicator) | **accept the look, do not embed** (D4) | `ha-control-slider` is private, so recreate it visually. Conflicts with `UX-09` (V1). |
| Labeled `Gekoppelt` chip instead of a chain icon | **variant** (V2) | Clearer than the icon-only button, but competes with D5 (bracket = toggle, saves space). |
| Presets full width + active state, Intensive with a warm accent | **accept** (D10) | — |
| One combined slider when coupled | **reject** | Switching between 1 and 2 sliders causes layout shift (see `UX-08`) and breaks the visual continuity of the bracket. |
| Headline `↑ 20 · ↓ 40 m³/h` when split | **already exists** | `_renderSplitReadout()` in `room-card.ts`; only adapt the look. |
| Use native HA CSS variables | **already exists, extend** (D12) | `MV_TOKENS` builds on HA variables; add `--state-fan-active-color`. |

## Open Design Decisions (prototype variants)

| ID | Question | Options |
| --- | --- | --- |
| V1 | Slider handle position | (a) M3/HA: indicator inside the fill, keeps an inset at 0/max; (b) user wish `UX-09`: handle center over the outer track edge at 0/max |
| V2 | Coupling control | (a) bracket = toggle (D5); (b) labeled `Gekoppelt` chip; (c) status quo icon button |
| V3 | Mode chip | (a) display chip + existing sensor row; (b) chip as a mode dropdown |
| V4 | Supply/extract icons | (a) circle arrows (today); (b) `home-import`/`home-export` |
| V5 | `3px` status stripe (`MV_STATUS_TONE_STYLES`) | keep / replace by a tinted icon badge + chip |
| V6 | `12px` readability floor vs. HA sizes | keep the floor (recommended) / follow HA sizes |
| V7 | Optical `+1px` pill centering (style guide §2) | keep / replace by `text-box: trim-both cap alphabetic` (Chromium 133+, Safari 18.2+) with a fallback, see `UX-07` |
| V8 | Divider under the card header | remove (recommended) / keep |
| V9 | House custom panel | inline panel with `max-width` / anchored popover |
| V10 | Cross-vent favorites on the house card ([IDEAS.md #16](../IDEAS.md)) | chip row in "Alle Geräte" / split button on the "Querlüftung ›" link (plan the space together with `UX-11`) |

## Style Guide Rules Affected

All affected sections of [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md) have been
updated in Phase 3 to match the approved decisions below:

- §2 radii (`--mv-radius-s/m/l/card/pill`), spacing scale (`--mv-space-1..5`),
  `--mv-badge-size: 36px`, tonal surface tokens (`--mv-surface-tonal`,
  `--mv-surface-tonal-hover`, `--mv-surface-recessed`, `--mv-state-hover`,
  `--mv-active-fill`, `--mv-tint-*`), theme hooks (`--mv-fan-*`), slider fills
  (`--mv-slider-fill-*`), and shared accessible dropdown menus
  (`MV_MENU_STYLES`).
- §2 optical pill centering (`+1px`/`-1px` + `-1px` icon `translateY`) replaced
  by symmetric padding + progressive `@supports (text-box: trim-both cap alphabetic)`
  on non-truncated label `<span>`s (`V7 = a`).
- §3 upgraded from WCAG 2.1 AA to **WCAG 2.2 AA** with the Tonal Surface &
  Borderless Contrast Contract (`--mv-control-border` required on form inputs
  and selects; active states pair tint with a `>= 3:1` accent/indicator; never
  use raw `--secondary-text-color` on tonal surfaces).
- §3 status stripe discipline updated: circular `36px` tinted icon badge +
  semantic header chip replace the outer `3px` card edge stripe (`V5 = a`);
  inner Tier-1 `.mv-alert-row` banners retain `3px` `border-inline-start`.
- §4 Tier 0 header updated: `36px` icon badge, required `<h2>` heading landmark
  on all 9 cards, inline title chevron (`D2`), and **kept** hairline header
  divider (`V8 = b`); M3 slider anatomy (`V1 = a`), WAAPI Motion Contract
  (`D7` / `FlowAnimationController`), persistent live regions (SC 4.1.3), and
  RTL mirroring rules documented.
- `MV_HOUSE_FLOW_STYLES` (0 `<text>` nodes, `>= 12px` HTML overlays, symmetric
  outer streams for RTL mirroring) remains mandatory; the house SVG template is
  adapted to MV tokens.

## Decision Log

Recorded after the Phase 2 joint review on **2026-12-28** using
[prototype/index.html](ui-redesign/prototype/index.html) and the code-verified
`TD-19` UX audit.

### Approved Variant Decisions (`V1`–`V10` & House Action Row Consolidation)

| ID | Decision | Approved Specification & Rationale |
| --- | --- | --- |
| `V1` | **a** | **M3/HA inside-track `4px` vertical pill indicator** inside the saturated semantic fill (`--mv-slider-fill-*`). Enforce a `min-width: 16px` fill floor for small non-zero values (`> 0`), render a muted `>= 3:1` indicator on `--mv-surface-recessed` at `0`, and add a subtle dark contrast halo around the white indicator on Light fills. Supersedes `UX-09`'s earlier edge-centered-handle wish; keeps `showTicks = false` default, `750ms` keyboard debounce, `2px` `--mv-surface-card` halo on the measured-actual dot, visible `.mv-measured-note` divergence readout, and `aria-valuetext` including live measured divergence. |
| `V2` | **b** | **Labeled `Gekoppelt` / `Linked` switch chip** (`role="switch"`, `aria-checked`) paired with a **passive decorative coupling bracket** along the two sliders. More explicit and discoverable than an unlabeled bracket toggle (`V2 = a`) or icon-only chain button (`V2 = c`). |
| `V3` | **b** | **Interactive Mode dropdown chip** in the room header (`Manual` / `Humidity` / `CO₂` / `Auto`) using the shared accessible menu primitive (`MV_MENU_STYLES`, zero private `<ha-*>` elements, full keyboard navigation). Renders as a plain non-interactive display chip on base units without sensor modes and **removes the redundant bottom sensor-control row** from `meltem-room-card`. |
| `V4` | **a** | **Keep circle arrows** (`mdi:arrow-right-circle-outline` / `mdi:arrow-left-circle-outline`) with explicit `:host(:dir(rtl))` mirroring. Cleaner and easier to parse at `14–15px` than `mdi:home-import-outline` / `mdi:home-export-outline`. |
| `V5` | **a** | **Replace the `3px` outer card edge stripe** (`ha-card::before` / `MV_STATUS_TONE_STYLES`) with the **circular `36px` tinted icon badge** (`.mv-icon-badge`) + semantic header chip. **Keep `border-inline-start: 3px solid`** on inner Tier-1 `.mv-alert-row` banners (plus error/danger inline banners) so urgency signals stay unmistakable without parallel-stripe clutter. |
| `V6` | **a** | **Keep the `>= 12px` readability floor** (`--mv-font-xs: max(12px, var(--ha-font-size-s, ...))`), including overlaid HTML labels on `house-flow-svg` and chart axes. |
| `V7` | **a** | **Remove the `+1px/-1px` optical padding hack and `-1px` icon `translateY`** (resolves `UX-07`). Use symmetric block padding + `align-items: center` and progressive `@supports (text-box: trim-both cap alphabetic)` strictly on non-truncated text label `<span>` children (never on icons or ellipsized containers). |
| `V8` | **b** | **Keep the hairline divider under `.mv-card-header`** (`border-block-end: 1px solid var(--mv-divider)`). Overrides the earlier Gemini/Phase 1 suggestion to remove it; preserves crisp separation between card header chrome and Tier-1 alerts or Tier-2 controls. |
| `V9` | **a** | **Inline tonal custom-value panel** (`max-width: 480px`) on `meltem-house-control-card` with coupled/split two-slider controls (same coupling pattern as `meltem-room-card`, coupled by default), live headline preview, imbalance / fireplace under- or overpressure warning when split, and a `0/0` guard preventing bypass of the **All off** confirmation flow (resolves `UX-12`). |
| `V10` + House action row | **b + extension** | **House `"All units"` 5-pill consolidation** (user extension of `V10 = b`): fold **`Auto` / `Low` / `Medium` / `High`** into a single **`Preset ▾` dropdown pill**, and move **`Cross-ventilation`** directly into the same pill row — rendering as a **`Querlüftung ▾` / `Cross-ventilation ▾` dropdown menu** listing saved favorites (with per-favorite imbalance warning badges + Studio link) when `>= 1` favorite exists, or a direct **`Querlüftung ›` / `Cross-ventilation ›` link pill** when `0` favorites exist. Together with **`Intensive`**, **`Custom value ▾`**, and **`All off`**, the action row becomes **5 compact pills total**, eliminating 2 buttons and the detached header link while resolving `UX-11` and preparing the `#16` Stage 1 favorite slot at `0px` extra vertical height. |

### `TD-19` Scope Decisions (2026-12-28)

Based on the code-verified holistic UX review (`TD-19`), the following scope
boundaries were approved for `#15`:

1. **`IDEAS.md #5` (Dedicated Settings tab) — rejected / deferred:**
   - Keep the 3-tab (`Overview`, `Climate` / `History`, `Maintenance`) +
     2-subview (`Cross-ventilation`, `Room`) macro-architecture.
   - Integration options (`show_sidebar_dashboard`, `max_requests_per_second`,
     `rescan_units`) and gateway/unit setup stay in native HA flows; per-room
     control curves (`meltem-unit-settings-card`) remain next to live room
     telemetry and 24-hour history; base-unit installs would otherwise get an
     empty tab, and a 4th top-level tab worsens `360px` mobile tab overflow.
   - **Re-evaluation triggers** (revisit as a subview under `Maintenance`, not
     a 4th top-level tab): only once at least **2–3** settings-heavy features
     exist — (a) server-side scene/favorite/away editor (`#16` Stage 2, `#23`),
     (b) external sensor & safety bindings (fireplace guard `#10`, smoke
     detector coupling `#35`, external demand control `#3`), (c) editable
     weekly schedules / device parameters (`TD-07`), or (d) persistent advisory
     / cost inputs (DIN 1946-6 targets `#30`, heating/power pricing `#32`).
2. **`IDEAS.md #20` (Native HA Tile card features, `window.customCardFeatures`) — deferred post-redesign & post-`TD-12`:**
   - Do not add a new HA frontend contract and extra bundle entrypoint inside
     `#15`; wait until the redesign has landed and `TD-12` (Home Assistant
     `2027.1` compatibility review) is complete. `meltem-room-card` already
     provides `layout: "tile"` for compact tile density.
   - **Zero-cost Phase 4a preparation:** keep `<mv-airflow-slider>` and pure
     airflow/preset service helpers decoupled from `MeltemWidgetCard` so future
     tile features can wrap the tested M3 primitives directly.
3. **Verified P0/P1 UX & dashboard IA fixes folded into Phase 4:**
   - *868.3 MHz bus & control safety:* skip already-matching units and no-op on
     active house presets in `collectPresetModeTargets()` / `_applyHousePreset()`;
     guard partial house `Intensive` with a 2-way inline confirm or defensive
     stop; block cross-ventilation start when participating units are offline
     (`blocking: true` + disable role toggles for unavailable units); move
     cross-vent return buttons into the Tier-1 active banner, hide/disable in
     idle, and reset `_userDirty` after start/return; sync valid numbers into
     `_drafts` during `_onNumberTyping()` in `unit-settings-card` and remove
     `>` `more-info` buttons on editable curve labels so users cannot bypass
     batched Save/Discard; guard unbalanced room split writes during frost
     protection; clear `intensive_active` optimistically in `_effectiveData()`
     only when `supply === 0 && extract === 0`; unify inline write-error
     details + `Retry` / `Retry remaining` and sequential batch progress across
     control cards.
   - *Dashboard IA (`dashboard.py`) & card decluttering:* shorten mobile tab
     titles (`Climate`/`History`, `Maintenance`) and reserve `mdi:air-filter`
     for filters; use `max_columns=2` (`2×2` instead of `3+1`) on 4-unit grids;
     fix `build_view_config(view="room")` to pass `subview=False`; reorder
     mobile room subviews so live telemetry comes before settings
     (`Room` → `HRV` → `History` → `Unit Settings`); enable
     `meltem-climate-matrix-card` from `>= 2` climate units and drop the
     redundant wall of full `hrv-card`s at `>= 4` climate units; set
     `back_path` and `default_house_temp_mode: "rooms"` on the cross-vent
     subview (and `scope="house"` fallback on base-only setups); place HA's
     logbook below `Filters` and `System Health` on Maintenance; require `<h2>`
     headings across all 9 cards; route house header status chips (`Filter`,
     `X/Y online`, `gateway_offline`) to Maintenance (with `more-info`
     fallback); suppress healthy filter footers on `room-card`, noisy normal
     `Manual` pills in `climate-matrix-card`, and redundant `>` drill chevrons
     on `hrv-card`.
   - *Explicitly kept out of Phase 4 (`[Defer]`):* backend override register
     decode (`TD-16`/`HW-13` — reserve status slot only), server-side HA
     `Store` favorites (`#16` Stage 2 — `V10` menu slot ready), disabled
     diagnostic polling optimization (`TD-29`, extracted during `TD-08`), and
     domain feature backlog items (`#10`, `#12`, `#17`/`#18`/`#34`, `#21`,
     `#23`, `#30`, `#32`, `TD-11`, `TD-25`).

### Verification & Test Expectations (Phase 3–5)

- **Static CSS parity (`frontend/tests/css_parity.test.ts`):** Cover new shared
  classes (`.mv-icon-badge`, `.mv-title-btn`, `MV_MENU_STYLES` menu/item/divider
  classes, updated tonal buttons/chips/tiles).
- **Contrast & WCAG 2.2 AA browser suites
  (`a11y_contrast.browser.test.ts`, `a11y_wcag.browser.test.ts`):** Verify all
  text and `--mv-*-accent` icons over `--mv-surface-tonal` in Light & Dark,
  `--mv-control-border` on inputs/selects (`>= 3.0:1`), `<h2>` headings on all
  9 cards (removing `KNOWN_NON_HEADING_TITLE_CARDS`), keyboard menu navigation
  and focus return, `>= 24×24px` targets (`40–44px` coarse pointer), `320px`
  reflow, and live `prefers-reduced-motion` cancellation of WAAPI animations.
- **Visual regression baselines (`visual_regression.browser.test.ts`):**
  Regenerate and review Chromium baselines deliberately as redesigned cards
  land across Phase 4a–4b.

## Completion Status (2026-12-28)

All planned phases (**Phases 0–6**) are implemented on
`feat/ui-redesign-material3`:

- **Phase 0–2:** Baseline captured, holistic UX review (`TD-19`) completed,
  interactive [prototype/index.html](ui-redesign/prototype/index.html) built,
  and all `V1`–`V10` + 5-pill House action-row decisions approved.
- **Phase 3:** [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md) updated with
  Material 3 tonal surface tokens, optical label centering (`text-box:
  trim-both`), WAAPI motion rules, and the WCAG 2.2 AA contrast/interaction
  contract.
- **Phase 4a–4b:** Foundation tokens, shared primitives (`MV_MENU_STYLES`,
  `.mv-icon-badge`, borderless `<mv-airflow-slider>`, `FlowAnimationController`),
  dashboard IA (`dashboard.py`), and all 9 custom cards migrated and bundled.
- **Phase 5:** Shipped **29** Chromium visual regression baselines (`TD-23`,
  updated via `make update-visual-baselines`) and **12** automated WCAG 2.2 AA
  Chromium tests (`TD-26`, `a11y_wcag.browser.test.ts` + contrast suite), with
  **72/72** browser tests passing, CSS parity green, and **98.8%+** unit test
  coverage.
- **Phase 6:** [CHANGELOG.md](../../../CHANGELOG.md),
  [docs/DASHBOARD.md](../../DASHBOARD.md),
  [TECHNICAL_DEBT.md](../TECHNICAL_DEBT.md) (closed `TD-08`, `TD-19`, `TD-23`,
  `TD-26`, `UX-07`–`UX-12`; opened `TD-29`), and [IDEAS.md](../IDEAS.md)
  (closed `#15`; updated `#5`, `#16`, `#20`, `#26`) updated.
- **Deferred follow-ups:** Refresh README / `docs/DASHBOARD.md` live-instance
  screenshots via `make screenshots` the next time a local demo Home Assistant
  instance is running; port the Material 3 token and primitive layer to
  kraut-control (`#53` / `#62`).
