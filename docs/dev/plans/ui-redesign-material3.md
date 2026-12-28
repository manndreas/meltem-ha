# UI Redesign: Material 3 Look That Fits Home Assistant

Design plan for [IDEAS.md #15](../IDEAS.md#15-align-the-dashboard-look-more-closely-with-home-assistant-applies-to-both-repos).
Status: **preparation only** (recorded 2026-12-28; nothing implemented). The
defects it absorbs are `UX-07`–`UX-12` in
[TECHNICAL_DEBT.md](../TECHNICAL_DEBT.md#ux-defects-ux).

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

- §2 radii `6px`/`10px` (`--mv-radius-s/-m`) → larger, check HA radius variables.
- §2 optical pill padding (`+1px`/`-1px`) → V7.
- §3 borders as contrast carriers (`--mv-border-strong`, `.mv-btn-secondary`) → surface contrast.
- §3 status stripe discipline → V5.
- §4 Tier 0 header divider → V8; header icon `20px` → icon badge.
- `MV_HOUSE_FLOW_STYLES` (0 `<text>` nodes) stays; the template has to be adapted to it, not the other way round.

## Decision Log

To be filled after the Phase 2 review.
