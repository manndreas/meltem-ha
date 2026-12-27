# Meltem Integration TODO

Status: 6.0.2

This list only holds open items. Everything that used to be listed here as
done is described in `CHANGELOG.md`. Hardware observations and reverse
engineering notes are in `docs/dev/MELTEM.md`, implementation notes in
`docs/dev/DEVELOPER.md`, manufacturer facts in `docs/dev/reference/`.

Open items that need a measurement on real hardware before a decision are in
`docs/dev/HARDWARE_BACKLOG.md`.

Item IDs are permanent, like the `HW-n` IDs: a finished item is removed, and
its ID is not reused, so references such as `TODO-4` stay valid. Link to an
item by its ID, never by its position in the list.

## TODO-1 — Shortcut configuration in the shadow ranges `511xx` / `520xx`

Priority: low
Status: open, reverse engineering interest only

Finding:

- Switching the local panel to `Abluft` / `Zuluft` does not change
  `41120..41124`, but shadow/meta ranges in `511xx` / `520xx`.
- Where the unit stores its own shortcut configuration, that is the airflows
  of these shortcuts, is still unknown. The Meltem app does not use it: the
  static app analysis shows that the app keeps the airflows of its
  `Abluft` / `Zuluft` buttons on the phone and sends them with every command
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#extract-only-and-supply-only-airflows)).

Assessment:

- Not a bug and not a user problem: since 3.0.0 supply and extract air are
  controlled directly through the two fan entities, and the guessed write path
  was removed.
- The read path still detects when the unit or the app activated such a
  shortcut.

Next step:

- Only investigate further when convenient, see `docs/dev/SETTING_RE_BACKLOG.md`.
- The manufacturer documents the supply/extract airflows as device parameters
  (IDs 42-47) without a Modbus mapping, see
  `docs/dev/reference/device-parameters.md`.

## TODO-2 — Decode `PRODUCT_ID`

Priority: low
Status: open

Finding:

- `40002 PRODUCT_ID` is read and shown as the raw hardware version in the
  device information. For the two app-catalog values (`116852` / `116819`),
  the integration already maps the product identifier (`VMD-22RPS44` /
  `VMD-22RES22`) to the device `model_id`, shows the series hint during setup,
  preselects an `M-WRG-S` default profile for `116819`, and warns (with
  confirmation) on series mismatches; the M-WRG-II entry also matches the
  observed product name.
- The older-series entry (`116819` / `VMD-22RES22`) has not been checked on
  hardware, unknown IDs remain raw, and a mapping to concrete model variants
  is not known. See [APP_CATALOG.md](APP_CATALOG.md).

Next step:

- Collect values and type-plate details from more units, especially M-WRG-S,
  to verify the `116819` mapping on real hardware and determine whether other
  IDs or concrete model variants can be identified without manual
  confirmation.
- The manufacturer documents contain neither `116852` nor `VMD-22RPS44`; the
  article numbers do not match, see `docs/dev/reference/models.md`.

## TODO-5 — Raw register diagnostics

Priority: low
Status: open

Finding:

- The device-modelling framework of `modbus-connection` offers
  `async_read_raw()`, so raw register diagnostics need almost no own code.

Next step:

- Decide which ranges may be read and how often, so the diagnostics cannot
  flood the gateway.
- Exclude gateway (unit ID `1`) registers `41030..41098`: the Meltem app's
  setup writes the gateway credential and its cloud binding there
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#gateway-modbus-tcp-frames)).

## TODO-7 — Discover RTU-over-TCP bridges via mDNS

Priority: low
Status: open, follow-up feature request

Finding:

- The ESP bridge can advertise an `_modbus._tcp` service, but the first
  RTU-over-TCP connection uses manual host and port entry to keep setup
  straightforward.

Next step:

- Assess discovering and selecting these services from the config flow.
- Verify Home Assistant can resolve the advertised service and hostname
  reliably before depending on mDNS for setup.

## TODO-8 — Name the app programs and the time-program state

Priority: low
Status: open, waits for
[H-13](LIVE_GATEWAY_TESTS.md#h-13--override-and-program-status)

Finding:

- The Meltem app starts its interval and temperature programs with `41120`
  arrays beginning `[3, 231]` and `[2, 224]`, and shows night ventilation,
  interval and temperature program as active when `41100/41101` read `3/226`,
  `3/231` or `2/224` ([APK_ANALYSIS.md](APK_ANALYSIS.md#mode-buttons-and-displayed-state)).
  The integration shows the interval and night programs as manual operation
  with the measured airflow, and the temperature program as an unknown
  operating mode.
- The app reads `41106` and treats `1`, `2` and `4` as an active time program.
  Local captures showed `1` for an active program, `3` for a stored but
  inactive one and `0` without a program
  ([MELTEM.md](MELTEM.md#app-time-program-comparison-on-2026-11-03)). An
  active time program changes the mode at its switch points without any
  command from Home Assistant.

Next step:

- Once H-13 confirms the codes, decode them as read-only states with
  translations and updated snapshots.
- A "time program active" sensor needs `41106`, which lies outside the
  current `ModeStatus` block. Add it together with
  [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105)
  candidate B (block `41100..41106`, benchmarked in T-13) instead of adding a
  separate request.

## TODO-9 — External sensor coupling and demand control for base units

Priority: low
Status: open, future idea

Finding:

- Base `M-WRG-S` and `M-WRG-II` units only carry the exhaust-air temperature
  sensor for frost protection and have no built-in humidity, CO2, or
  indoor/outdoor temperature sensors ([models.md](reference/models.md#sensor-equipment)).
- Coupling external Home Assistant indoor and outdoor sensors (CO2,
  temperature, relative humidity) could give base units demand-driven airflow
  control with absolute-humidity gating (reusing `environment.py`), summer
  temperature/night-cooling logic (`set_cross_ventilation`), and acoustic
  limits, provided writes stay conservative for the 868.3 MHz `M-WRG-GW` link.

Next step:

- Review the architecture options, gateway constraints, and open questions in
  [plans/external-sensor-demand-control.md](plans/external-sensor-demand-control.md).
- Decide whether to start with Home Assistant Blueprints, read-only external
  sensor linking, or an opt-in built-in demand controller.

## TODO-10 — Align the JS/TS language level (`ES2022` target vs. `ES2023` lib)

Priority: low
Status: open

Finding:

- `tsconfig.json` has `target: ES2022` but `lib: [ES2023, DOM, DOM.Iterable]`,
  and `frontend/build.mjs` (esbuild) hard-codes `target: ["es2022"]`. The three
  values are not tied together.
- `tsc` runs with `noEmit`, so `target` only affects type checking. esbuild
  lowers almost nothing between `es2022` and `es2025` (no relevant new syntax),
  so a bump hardly changes the bundle.

Assessment (score `B` for ES2023, `C` for ES2025):

- Aligning `target`, `lib`, and the esbuild target on `ES2023` is a risk-free
  consistency matter.
- `ES2025` mostly adds typings (`Set` methods, iterator helpers,
  `Promise.withResolvers`, `Object.groupBy`) without polyfills, so it needs
  Safari 17.4+/18.4+ (iOS companion app WebView) and Chrome 122+/Firefox
  127–131+. The gain is small against the risk for older WebViews.
- Open: the minimum Home Assistant frontend/WebView baseline behind
  `hacs.json` (`2026.12.3`). Same finding in kraut-control (`TD-39`).

## TODO-11 — Subtle motion: spinning fan icon and other UX animations

Priority: low
Status: open

Finding:

- Motion exists in only three places: the HRV duct flow stream
  (`mv-hrv-flow`, duration quantized into 5 buckets by
  `flowAnimationDurationSeconds()` in `frontend/src/cards/hrv/hrv-logic.ts`,
  paused off-screen via `IntersectionObserver`, disabled under
  `prefers-reduced-motion`), the skeleton pulse (`mv-pulse`), and the airflow
  slider pending state (`mv-slider-pending`). Everything else is static or a
  short `0.15s` color/border transition (73 `transition` rules).
- The room card header icon (`computeRoomHeaderIcon()` in
  `frontend/src/cards/room/room-logic.ts`) picks `mdi:fan`, `mdi:fan-auto`,
  `mdi:fan-plus`, `mdi:fan-off`, `mdi:fan-alert`, or `mdi:snowflake-alert`
  from the live state, but never moves, so "running" and "idle at a low level"
  look alike apart from the pill text.

User idea: rotate the fan icon while ventilation is active; and other subtle
animations ("there is surely potential").

Assessment (score `B+` for the fan icon, `B` for further animations):

- A rotating fan icon whose speed follows the airflow is cheap and glanceable,
  and fits the existing quantized-duration pattern.
- Points to consider: only the plain `mdi:fan` glyph rotates sensibly
  (`fan-auto` / `fan-plus` carry an `A` / `+`); several room cards on the
  house view would spin at once; wall tablets and low-power hosts; reduced
  motion; motion must never be the only state cue (WCAG 1.4.1).
- Other areas with potential: confirmation after a (slow) gateway write, value
  changes in the climate matrix and KPI numbers, alert enter/leave, intensive
  mode countdown, airflow bar level changes, link health indicator, section
  expand/collapse. Shared motion tokens would help; see kraut-control
  `IDEAS.md #43`.

## TODO-12 — Dedicated "Settings" dashboard view for dashboard and device settings

Priority: low
Status: open, scope to be defined first

Finding:

- Settings are spread over four places today:
  1. **Integration options flow** (`options_flow.py`): only
     `show_sidebar_dashboard` and `max_requests_per_second` (gateway request
     rate, see `docs/dev/DEVELOPER.md` for the stability measurements).
  2. **Subentries / reconfigure** for connection, units, and names.
  3. **Per-room detail subviews** (`_room_detail_sections()` in
     `frontend/dashboard.py`): the `meltem-unit-settings-card` with humidity
     and CO2 control curves and the opt-in 230 V external input, written as a
     batched Save/Discard to avoid a Modbus write flood.
  4. **Config-category entities** (`number.py`, `EntityCategory.CONFIG`) in
     the HA device page.
- The generated dashboard has the views Overview, History, Maintenance, the
  cross-ventilation subview, and one subview per room (`_overview_view`,
  `_climate_view`, `_maintenance_view`, `_room_subview`). Maintenance already
  mixes the maintenance filter, logbook, and system health.
- Open work that would add more settings: app program naming (`TODO-8`),
  external-sensor demand control (`TODO-9`), raw register diagnostics
  (`TODO-5`), and shortcut configuration (`TODO-1`).

User idea: a new dashboard tab for (yet to be defined) dashboard and device
settings.

Assessment (score `C+` as a free-form tab, `B` as a thin composed view):

- *Pros:* one findable place instead of four; room views stay calm (curves are
  collapsed by default for that reason); a natural home for future per-unit
  settings; an admin-only surface can carry warnings for risky options.
- *Cons:* a tab without a concrete settings list is premature; duplicating the
  options flow creates two write paths for `show_sidebar_dashboard` and
  `max_requests_per_second`, and the request rate can overload the 868.3 MHz
  gateway; per-room curves would move away from the live room context; a
  dashboard strategy view has no storage of its own, so "dashboard
  preferences" would need integration options or per-browser `localStorage`.
- kraut-control keeps hardware wiring in native HA flows (`ADR-13`) and shows
  only a read-only overview in its Settings Hub (`IDEAS.md #40`).
- Blocking question: which dashboard preferences and device settings would
  users actually want to change?

## TODO-13 — Whole-house temperature view in the Ventilation & Climate History chart

Priority: medium
Status: open, design to be decided

Finding:

- The history card (`custom:meltem-climate-chart-card`, view *Ventilation &
  Climate*) already has a `house` scope. With two or more climate units,
  `_multi_climate_sections()` in `frontend/dashboard.py` mounts it with
  `scope: house` and `default_metric: temp`, and `seriesForMetric()` in
  `frontend/src/cards/climate_chart/climate-chart-logic.ts` draws **one
  extract-air (room) temperature curve per unit**, colored from an 8-entry
  palette (`_MULTI_ROOM_PALETTE`, dashes beyond 4 colors).
- Gaps compared with a "whole house" picture:
  1. No outdoor reference and no supply-air temperatures in `house` scope
     (they exist only in single-room scope).
  2. No house aggregate (mean, min/max spread); with 5+ rooms the curves turn
     into spaghetti and the legend is the only way to tell them apart.
  3. With exactly one climate unit (plus non-climate units) the view falls back
     to `room` scope, so there is no house curve at all.
  4. Units without temperature sensors (`_is_climate_room()` is false) are
     excluded without a hint.

User request: show the temperatures of the whole house in the graph; find a
nice way to present them.

Assessment (score `A-`): high value; the data and plumbing mostly exist, the
open design question is readability with many rooms and how much context
(outdoor, supply, aggregate, comfort range) belongs in the same plot.
Open question: only Meltem units (data available), or also external HA
temperature sensors for rooms without a unit (would need an options-flow
entity picker and a new WS meta field)?

## TODO-14 — Metric tabs of the history chart are too wide on desktop

Priority: low
Status: open, cosmetic (static analysis, needs a visual check)

Finding:

- Interpretation: with a single room selected, the history card shows only the
  metrics that room has (typically airflow, temperature, relative humidity,
  plus CO2/VOC/heat-recovery on equipped units) as a row of metric tabs with
  an icon, a name, and the current value (`.mc-tab`, `.mc-tab-label`,
  `.mc-tab-val` in `frontend/src/cards/climate_chart/climate-chart-styles.ts`).
- The row is `.mc-tabs { display: grid; grid-template-columns:
  repeat(auto-fit, minmax(92px, 1fr)); }`. With `auto-fit` and `1fr`, each tab
  absorbs the free width, so with 2 to 4 tabs on a wide desktop card
  (container `>= 680px`) every tab is several hundred pixels wide and holds
  only a short label and value.
- The `data-count` rules below `680px` / `580px` / `520px` / `340px` only
  rebalance narrow layouts; nothing limits the width on desktop. The loading
  skeleton (`.mc-skel-tabs { repeat(3, 1fr) }`) stretches the same way.
- Related: unit pills, range buttons, and toggles of the same card have uneven
  sizes too (`TODO-15`).

Assessment (score `B+`): small cosmetic issue with a clear visual impact; the
narrow and mobile layouts are not affected.

## TODO-15 — Uneven size and height of the history chart controls

Priority: low
Status: open, cosmetic (static analysis, needs a visual check)

Finding:

- The history card header and toolbar combine several controls built on the
  shared `.mv-segmented` / `.mv-seg-btn` primitive
  (`frontend/src/styles/tokens.ts`), each sized by its content:
  - **Unit pills** (`.mc-unit-pills`, rendered by `climate-chart-chrome.ts` when
    the header is wide, `>= 680px`, and there are `<= 4` units): `House` plus
    one pill per room, `min-height: 28px`, `max-width: 150px`, ellipsis. Room
    names of different length give pills of clearly different widths, and
    `House` + 4 rooms can reach ~750px, which forces the range switcher to
    wrap.
  - **Range buttons** (`.mc-ranges`) and the **humidity mode toggle**
    (`.mc-hum-mode`): `min-height: 30px`, `padding-inline: 8px`.
  - **Unit `<select>`** fallback (`.mc-unit-select`): `height: 34px`.
  - **Metric tabs** (`.mc-tab`): see `TODO-14`.
- The same toolbar therefore mixes `28px`, `30px`, and `34px` control heights
  and content-driven widths, and the switch between pills (`<= 4` units) and a
  select (`>= 5`) changes the header height and look abruptly.

User observation: buttons/tabs in the history view are sometimes very long and
irregularly sized.

Assessment (score `B+`): purely visual, confined to the history card.

## TODO-16 — Tooltips on the coupled/split airflow toggle in the room card

Priority: low
Status: open, trivial UX cleanup

Finding:

- The room card hero (`frontend/src/cards/room/room-card.ts`, around
  `mv-hero-actions`) shows the link toggle (`mdi:link-variant` when coupled,
  `mdi:link-variant-off` when split) with **two** hover texts:
  1. the native `title` on the button (`link_coupled` / `link_split`, in
     German "Gekoppelt" / "Getrennt");
  2. a `?` info bubble (`<mv-tooltip>` with `link_tooltip`: "Switch between
     one balanced airflow slider and separate supply/extract sliders. Syncs
     with the 'Link supply and extract air' switch."), rendered only in the
     non-compact layout.
- The state is readable without them: the icon changes between linked and
  unlinked, the pressed state is exposed with `aria-pressed`, and the slider
  area switches right after the click. The compact layout already hides the
  `?` bubble.

User request: the tooltip at the "coupled" button can go, the symbol is
self-explanatory. Ambiguity: it is not certain whether the native `title`, the
`?` bubble, or both are meant.

Assessment (score `B`): removes clutter and a redundant hover text at almost
no risk; not essential. Touch devices cannot hover anyway. Related:
`TODO-17`, which changes where the toggle lives.

## TODO-17 — Coupled airflow mode: same two-slider layout as split mode

Priority: medium
Status: open, design to be decided

Finding:

- The room card has two different slider layouts (`_renderSliders()` in
  `frontend/src/cards/room/room-card.ts`):
  - **Split:** two rows (`.mv-split-slider-row`): label with icon
    (`Supply` / `Extract`), one `mv-airflow-slider` each, and the value after
    it, each with its own measured marker.
  - **Coupled:** one wide `mv-airflow-slider.mv-coupled-slider` with no side
    label, no per-side value, and one *averaged* measured marker
    (`averageMeasuredAirflow()`); the value is shown elsewhere in the hero.
- Toggling the link therefore changes the whole structure of the control
  (height, labels, where the number is) instead of only its behavior, and the
  coupled view hides that supply and extract are separate actual flows that can
  differ while their targets are equal.

User request: the coupled mode should look exactly like the split mode (label
in front, two sliders, value behind), only with synchronized sliders, and the
synchronization should also be visible.

Assessment (score `A-`): the split layout is the better base; one layout with
two modes is easier to learn and shows both measured flows in coupled mode.
Points to decide: how the coupling is shown visually, where the toggle lives,
how to treat linked-but-differing targets, the extra height in coupled mode
(layout shift when toggling), and what compact/tile layouts do.

## TODO-18 — "House in the middle" airflow graphic

Priority: low
Status: open, design to be decided

Finding:

- Airflow is shown today as numbers, sliders, and chips. The only graphic is
  the technical 4-airstream heat-exchanger schematic in
  `custom:meltem-heat-recovery-card` (`hrv-card.ts`: SVG with box, fins, four
  ports; flow stream animation `mv-hrv-flow` with quantized durations, off-screen
  pause, reduced-motion support). It explains the *unit*, not the *house*.
- The whole-house card (`custom:meltem-house-control-card`) shows totals and a
  balance gauge, and the cross-ventilation studio
  (`custom:meltem-cross-ventilation-card`) assigns units to
  Supply / Unchanged / Extract roles; both are abstract, where a picture of
  "air goes in here and out there" could be quicker to read.

User idea: possibly a (animated?) graphic with a house in the middle and the
airflow shown in the respective directions.

Assessment (score `A-`): intuitive, could make balance and cross-ventilation
instantly understandable, and the animation primitive already exists. Costs and
risks: a new SVG scene, accessibility (direction and imbalance must not depend
on color or speed alone), CPU load with several animated scenes, and keeping it
distinct from the technical HRV schematic. Related: `TODO-11`, `TODO-17`.

## TODO-19 — Always capture mobile and tablet screenshots for UI analysis

Priority: medium
Status: open, working agreement plus tooling check

Finding:

- Working agreement (user, 2026-12-26, both repositories): UI analysis should
  always include mobile and tablet screenshots, not only desktop.
- `tools/capture_screenshots.py` (`make screenshots`) captures desktop
  viewports (`VIEWPORT_MAIN` 1320, `VIEWPORT_ROOM` 1280, `VIEWPORT_CLIMATE`
  1320, `VIEWPORT_DEVICE` 1200, `VIEWPORT_DIALOG` 1000, and so on) for the
  README and docs.
- A responsive mode already exists but is opt-in: `--responsive-dir DIR`
  (`_capture_responsive_views()`) captures `mobile-360`, `mobile-390`
  (only overview and room), and `tablet-768` for the overview, one room,
  cross-ventilation, climate, and maintenance views, and runs the horizontal
  overflow audit over the Meltem cards. Gaps for analysis purposes: no
  412px (common Android width) and no tablet landscape or 10" wall-tablet
  size (about 1024–1280 wide), no dialogs/lightboxes or card states other than
  the default demo state (write pending, offline, frost protection, intensive,
  split vs. coupled), and the output is not part of a regular workflow
  (`make screenshots` alone produces none).
- Related open items that depend on width: `TODO-14`, `TODO-15`, `TODO-17`,
  `TODO-18`, and the history chart layout in general.

Assessment (score `A-`): high leverage for every future UI item; mostly
extending an existing mode. The images are for analysis, so they belong in an
untracked directory (`tmp/` is git-ignored), not in `docs/images/`.

Open questions:

- Which breakpoints are the standard set (360, 390, 412, 768, 1024, 1280)?
- Should responsive capture become a default (`make screenshots-responsive`)
  or stay an option?
- Which states beyond the default demo state must be captured?

## TODO-20 — Non-trivial scripts embedded in the GitHub Actions workflows

Priority: low
Status: open

Finding:

- `.github/workflows/release.yml` (380 lines, about half inline script) holds
  a lot of logic inside `run: |` blocks: *Determine release tag* (24 lines),
  *Check release version* (23, Python), *Require successful CI run for this
  commit* (46, `gh`/`jq`), *Ensure release tag does not point to another
  commit* (57, Python heredoc walking annotated tags through `gh api`),
  *Build release archive* (70, Python heredoc: deterministic ZIP, symlink and
  non-regular-file refusal, required files, timestamp from the release commit),
  *Extract release notes from CHANGELOG.md* (26, Python regex), *Create or
  update GitHub release* (23).
- `ci.yml`: *Verify all required CI checks passed* (50 lines of Python over
  `toJSON(needs)`), *Install ruff from pyproject.toml pin*, *Resolve Playwright
  version* (inline Node).
- kraut-control has the same steps in a smaller, partly different form
  (`TD-42`), so the same logic exists twice and has already diverged (this
  repo's archive and tag checks are stricter).
- Precedent for repository scripts called from CI exists: `tools/check_changed.py`
  (`--github-outputs`, screenshot staleness hints), `tools/ship_pr.py`.

Assessment (score `B+`): inline Python/jq cannot be linted by Ruff or mypy,
cannot be run or unit-tested locally (the release path is exercised only on a
real release), and is hard to read with heredocs and environment indirection.
Counterpoints: one- or two-line steps are fine inline; scripts in the repo add
no third-party action (the repo pins actions by SHA and checks that in
`make hygiene`); a shared repository or reusable workflow for only two
consumers adds versioning overhead; a release path that relies on local scripts
needs a way to be rehearsed before release day.

## TODO-21 — Release checklist for maintainers and agents

Priority: medium
Status: open, idea only (not yet written)

Finding:

- User idea (2026-12-26, both repositories): a release checklist the
  maintainer and agents can follow when a new release is cut: build
  everything, screenshots, update README / CHANGELOG / other docs, bump the
  version, create the GitHub release, copy the changelog into the release, and
  so on. To be recorded as an idea only.
- The release process is spread over several places:
  - `AGENTS.md` ("Git, PR & release workflow"): the version lives only in
    `custom_components/meltem_ventilation/manifest.json`; bump it together with
    `CHANGELOG.md` via a `chore(release): …` PR; after merge and a green `CI`
    run on `main`, tag and push `vX.Y.Z`.
  - `CONTRIBUTING.md`: "Releases are handled by the maintainer ... after `CI`
    is green on `main`, the tag `vX.Y.Z` triggers `release.yml`".
  - `release.yml` (tag push or `workflow_dispatch`) already automates the tag
    vs. `manifest.json` check, the passed-CI check, the tag-points-to-commit
    check, the deterministic release ZIP, release-note extraction from
    `CHANGELOG.md`, and the GitHub release.
  - Not written down as one sequence: pre-release verification (full check
    run, frontend bundle in sync), screenshot refresh (`make screenshots`,
    documented only in `DEVELOPER.md`, with no release trigger, unlike
    kraut-control's `AGENTS.md`), which docs to re-check (README, `docs/*.md`,
    `hacs.json` minimum HA version, HARDWARE_BACKLOG / TODO statuses),
    version-number policy, live-gateway validation expectations before a
    release, post-release checks (assets, `make deploy-official`), and
    rollback.

Assessment (score `A-`): cheap and high leverage; it gives agents an explicit
procedure and reduces forgotten steps. Because `release.yml` already does part
of the work, the checklist should separate what a human or agent does from
what CI does so the two cannot disagree.

Open questions:

- Where should it live (a `docs/dev/RELEASING.md`, a section in `AGENTS.md`,
  the PR template for release PRs, an agent skill/workflow)?
- Shared structure with kraut-control (`IDEAS.md #47`) or repo-specific?
- Hardware validation: which live-gateway checks (see `LIVE_GATEWAY_TESTS.md`,
  `HARDWARE_BACKLOG.md`) must pass before a release?
- Interaction with `TODO-20` (release scripts and a dry run) and `TODO-19`
  (screenshots).

## TODO-22 — Floor/zone awareness for cross-ventilation (general question)

Priority: low
Status: open, idea (from a general ventilation question)

Finding:

- User question (2026-12-26): should supply and extract air be on the same
  floor, or does it also make sense to run only supply on the lower floors and
  extract on the top floor?
- Short answer from the analysis: a split by floor is physically sensible, but
  as a temporary mode rather than a permanent regime (reasoning below).
  - *For it:* in winter the stack effect makes the upper floors overpressured
    (warm, moist air leaves through the envelope) and the lower floors
    underpressured (cold air leaks in); supply low and extract high counteracts
    that pressure profile and moves air in the direction it wants to go. In
    summer night cooling, cool outdoor air in at the bottom and warm air out at
    the top is also effective. The stack pressure is a few pascals for a
    house of 6–8 m height at about 20 K difference, which is comparable to
    what decentral fans add.
  - *Against it as a permanent mode:* heat recovery only works in a unit that
    supplies and extracts at the same time; a supply-only or extract-only unit
    recovers nothing, so a floor split loses recovery. The air must travel
    between floors through overflow paths (open doors, stairwell), which are
    fire-protection and noise relevant (a stairwell is usually an escape
    route). Bedrooms on the extract floor would be ventilated with already used
    air instead of outdoor air. Per-floor imbalance only works if the whole
    envelope stays balanced overall.
  - Usual rule: supply in living and sleeping rooms, extract in wet and
    utility rooms (kitchen, bath, WC), independent of the floor; same-floor,
    balanced units remain the most robust default.
- Current state: the integration has no notion of floors or zones. Units are
  rooms with names; the cross-ventilation studio
  (`custom:meltem-cross-ventilation-card`) assigns Supply / Unchanged / Extract
  per unit without any hint about where a unit sits in the house.

User wish (follow-up): floor awareness and presets for the cross-ventilation
dashboard derived from it would be nice; more ideas in this direction are
collected in `TODO-23`.

Assessment (score `B-`): useful as guidance and as presentation context
(grouping by floor, scenarios such as summer night cooling, a warning that
cross-ventilation costs heat recovery in winter), but only if users actually
run floor-split scenarios; the physics needs a clear disclaimer because
building layout, overflow paths, and fire protection are outside what the
integration can know. Related: `TODO-18` (house graphic, floors would add
layers) and `TODO-9` (demand control).

Open questions:

- Is there real demand for floor-split cross-ventilation among users?
- Should floor or zone be a per-unit option at all, or only free text in the
  unit name? Correction: Home Assistant already has **floors and areas**
  (device to area to floor registry), and `set_airflow` already accepts
  `area_id`, `floor_id`, and `label_id` targets (`docs/CONTROLS.md`). A floor
  model may therefore not need any new integration option; it could reuse the
  registry the user maintains anyway.

## TODO-23 — Cross-ventilation scenarios, guards, and recommendations (idea collection)

Priority: low
Status: open, idea collection (nothing designed)

Finding:

- Starting point: `set_cross_ventilation` takes `supply_devices`,
  `extract_devices`, `airflow`, and `balance_airflow`, with no duration or
  automatic return. The studio card
  (`custom:meltem-cross-ventilation-card`) offers 3-way roles, direction
  swap, a one-click balanced return, YAML-configured presets
  (`CrossVentPresetConfig`) and user favorites. The payload has per-unit
  extract temperature, humidity, CO2, frost-protection state, and the outdoor
  temperature; `environment.py` / `thermal_energy.py` already compute absolute
  humidity and heat recovery / heat loss power. Presets exist only as card
  configuration, not as integration objects, so automations cannot trigger
  them by name.

Entity and action state (question 2026-12-26: can cross-ventilation be started
without the dashboard?):

- Yes via an action, but not via entities. `meltem_ventilation.set_cross_ventilation`
  is a normal Home Assistant action (usable in automations, scripts, and
  Developer Tools; `docs/AUTOMATION_EXAMPLES.md` has a "Summer night cross
  ventilation" example). It writes supply-only airflow to the `supply_devices`
  and extract-only airflow to the `extract_devices` in one commit per unit,
  rejects overlapping groups, and refuses to start when frost protection is
  active on a participating unit.
- There is no dedicated entity: no button, switch, or select to start it, and no
  binary sensor for "cross-ventilation active". The dashboard banner derives the
  state from the per-unit airflows (`detect_active_cross_ventilation()`: one
  group supply-only and another extract-only). Manually, one can set the unit
  `fan` entities `Supply air` / `Extract air` after turning off the
  `Link supply and extract air` switch.
- Limits compared with `set_airflow`: `set_cross_ventilation` accepts only
  explicit device lists (no `area_id`, `floor_id`, or `label_id` targets) and
  has no duration or "restore previous state" (returning to balanced needs a
  second `set_airflow` call with explicit values).

Idea collection (each is only an idea; score is value for effort and risk):

1. **Floor/zone awareness and floor-based presets** (`TODO-22`), the user's
   wish, e.g. summer night cooling (cooler or lower side supply, upper side
   extract). Score `B`.
2. **Fireplace / flue safety guard** (score `A-`, safety): unbalanced
   extract creates underpressure, a backdraft risk for open fires, wood stoves,
   and atmospheric gas appliances. A user-declared "combustion appliance in
   operation" signal (binary sensor) could force balanced operation or block
   extract-heavy scenes. Needs a clear safety disclaimer; not a substitute for
   the installer's concept.
3. **Timed scenes with automatic return** (score `A-`): shower, cooking, or
   party scenes that revert to balanced operation after N minutes, which
   today requires an external automation.
4. **Presets as integration entities** (score `B+`): expose presets as HA
   `scene`/`button`/`select` entities or services by name, so automations,
   voice assistants, and dashboards share one definition instead of per-card
   YAML.
5. **Weather- and temperature-based recommendation** (score `B+`): a
   non-intrusive "night cooling is sensible now" hint when outdoor air is
   cooler than the indoor mean by a margin and not too humid (absolute
   humidity), possibly using a forecast; the user confirms, nothing starts
   automatically.
6. **Energy impact preview** (score `B+`): show the estimated additional heat
   loss of a scenario versus balanced operation before applying it (the
   thermal power calculations exist), plus a winter warning that
   cross-ventilation forfeits heat recovery.
7. **Window and door contacts** (score `B`): pause or limit scenes for rooms
   with an open window; avoids pointless supply into an open room and
   unwanted draw during extract.
8. **Facade orientation / sun exposure** (score `B-`): prefer shaded
   (north) units for supply during hot days; needs unit metadata that most
   users will not maintain.
9. **Sleep / quiet scenes** (score `B`): cap airflow in bedrooms at night to
   limit noise; overlaps with app time programs (`TODO-8`).
10. **Demand-driven roles from CO2/humidity** (score `B-`): rooms with the
    highest CO2 get supply, wet rooms with a humidity spike get extract,
    automatically and temporarily; complex and overlaps `TODO-9`.
11. **Per-floor balance and pressure display** (score `B+`): show supply vs.
    extract per floor and for the whole house with a warning when the
    imbalance is large; fits the house graphic in `TODO-18`.
12. **Result feedback** (score `B`): after a scene ends, summarize what it
    achieved (temperature drop, duration, estimated energy) in a toast or the
    logbook.
13. **Observable state and standard targets** (score `B+`): an entity that
    reports "cross-ventilation active" (and which units) so automations and
    dashboards can use it as a condition or trigger, and area, floor, and label
    targets for the action like `set_airflow` has.
14. **Wind-aware supply side** (score `C`): would need a wind sensor and
    façade geometry; probably too speculative.

Assessment: items 2, 3, 4, 5, and 6 give the most value (safety, convenience,
automation, and transparency) before any floor model exists. The floor model
(item 1) mainly unlocks 11 and a better presentation. Open question: which of
these match real user scenarios (night cooling, cooking, showers, fireplace)?

## TODO-24 — Confusing target vs. measured airflow display in the room card

Priority: medium
Status: open (user report 2026-12-27; companion to `HW-16`)

Finding:

- Report: the living room card shows `20 m³/h · Ist 18`, and the "Ist" value does
  not change when the slider is moved back and forth, which looks like the
  slider is broken (probable cause: the unit does not follow small target
  changes, see `HW-16`).
- What the card shows in that situation (screenshot of 2026-12-27, `M-WRG-II`,
  manual mode):
  - A large target number (`20`) with the unit, followed by a small grey
    `· Ist 18` (`measured_actual`, "Actual {value}"). "Ist" is jargon for
    "measured airflow" and is not explained anywhere in the card.
  - The measured value appears only when it differs from the target by at
    least `2 m³/h` (`_MEASURED_MISMATCH_MIN_DELTA`) and no write is pending
    (`computeActualMismatchText()`), so it appears and disappears without
    warning, and "no Ist shown" means both "equal" and "not available".
  - On the slider, the measured value is a small white marker
    (`.mv-measured-marker`) next to the thumb; when target and measured are
    close, the marker is largely hidden behind the thumb and cannot be told
    apart from a handle artifact.
  - There is no statement of what the difference means ("unit has not reached
    the target", "unit ignores small changes", "measurement is stale"). The
    write status chip (`Wird gesendet…` while pending, confirmation via Modbus
    read-back of the target) ends as soon as the target is read back, which
    only proves the target register, not that the fans moved; the integration
    does not confirm writes from the measured airflow (`MELTEM.md`).
  - There is no age or staleness hint for the measured value, and no reaction
    when the unit keeps the previous airflow after a successful write.
- In coupled mode the shown `Ist` is an average of supply and extract
  measurements, which can hide a per-direction difference (see `TODO-17`).

User statement: the UI for this is confusing and must be improved.

Assessment (score `A-`): this is a trust problem. A user who cannot tell
"command accepted, unit did not follow" from "command not sent" will assume the
integration is broken. Related items: `HW-16` (what the hardware does),
`TODO-17` (slider layout with per-direction measured values), `TODO-16`, and
`TODO-18` (graphic).

Open questions:

- What should the card communicate: the measured value always, only when it
  differs, or a three-state status (reached, converging, not following)?
- How long may a difference last before it is treated as "unit not following"
  rather than "still ramping"? This depends on measurements from `HW-16`.
- Should the wording avoid "Ist" in favor of a plain label (for example
  "measured" / "gemessen")?

## TODO-25 — Screenshot fixtures for different equipment levels (debugging only)

Priority: medium
Status: open, idea (extends `TODO-19`)

Finding:

- `tools/capture_screenshots.py` runs a deterministic demo with `RtuTcpMockGateway`
  and three units: living room `ii_fc` (M-WRG-II with humidity and CO2),
  bedroom `ii_f` (M-WRG-II with humidity), and bathroom `s_f` (M-WRG-S with
  humidity). All three have at least a humidity sensor, all are paired, and
  there is one gateway.
- `PROFILE_METADATA` knows seven profiles: `s_plain`, `s_f`, `s_fc`, `ii_plain`,
  `ii_f`, `ii_fc`, and `ii_fc_voc`. Not covered by the demo: units without any
  sensors (`s_plain`, `ii_plain`), the fully equipped unit with VOC
  (`ii_fc_voc`), a single-unit installation (no house card, no
  cross-ventilation, no unit selector or house scope in the history chart),
  installations with 4+ climate units (the matrix card threshold
  `_CLIMATE_MATRIX_THRESHOLD`, unit pills vs. select in the history chart,
  see `TODO-15`), units without temperature sensors (excluded from the house
  curves, see `TODO-13`), and optional features such as thermal power/energy
  entities, 230 V external input, or sensor-controlled modes.
- Cards show different structures depending on capabilities (metric tabs in
  the history chart, humidity/CO2 curves in `meltem-unit-settings-card`,
  sensor-control options, `supports_hrv`), so layout issues such as `TODO-14`
  (tab widths) or `TODO-17` can look different on a minimal unit than on the
  fully equipped one.

User statement (2026-12-27): screenshots with different equipment levels would
be useful, for example a fully configured device vs. minimal equipment; **for
debugging only, like the mobile screenshots (`TODO-19`), not for the archive**
(output under the git-ignored `tmp/`, not `docs/images/`).

Follow-up (user, 2026-12-27): several graded equipment levels, not only a
minimal and a maximal one. Axes along which levels could be graded: *model*
(`M-WRG-S` vs. `M-WRG-II`, rated maximum `97` vs. `100 m³/h`), *sensors*
(none, humidity, humidity + CO2, + VOC), *number of units* (1, 2, 3, 4+, 6;
thresholds for the house card, cross-ventilation, matrix card, unit pills),
*pairing* (paired vs. unpaired units), *optional entities* (thermal
power/energy, 230 V external input, sensor-controlled modes), *gateway*
(single, multiple, offline), and *states* (offline, frost protection,
intensive, write pending/failed, stale measurements).

Assessment (score `A-`): inexpensive and likely to expose real bugs in the
most common setup (a single unit or a base model without sensors); variants
multiply with viewports (`TODO-19`) and themes, so the number of fixtures needs
a deliberate limit.

Open questions:

- Which equipment axes matter most: sensors (none, humidity, CO2, VOC), number
  of units (1, 3, 6), model (S vs. II), paired vs. unpaired, extra entities?
- Should variants and states (offline, frost protection, write pending) share
  one parametrized mechanism with the responsive capture?

## TODO-26 — Airflow slider handle does not reach the track ends at 0 and 100

Priority: low
Status: open, cosmetic (static analysis, needs a visual check at `1x` and `2x` DPR)

Finding:

- User report (2026-12-27): at value 0 the handle does not appear fully at the
  left end of the track, and at 100 not fully at the right end.
- `mv-airflow-slider` (`frontend/src/components/airflow_slider.ts`) layers a
  native `<input type="range">` over a custom track (`.mv-track-shell`). The
  geometry that explains the gap (static reading, not measured):
  - `.mv-track-shell` has `border: 1px solid var(--mv-divider)` with
    `box-sizing: border-box` and `overflow: hidden`; the range input fills the
    padding box, so the native thumb stops `1px` inside the outer edge at 0 and
    100.
  - The thumb (`::-webkit-slider-thumb` / `::-moz-range-thumb`, width
    `--mv-thumb-w`, `14–18px` depending on the card) has its own
    `border: 2px solid var(--mv-surface-card)` in the card background color.
    That ring is meant as a separation outline, but at the track ends it reads
    as an empty gap: the colored part of the handle starts about `3px` from the
    outer track edge (`1px` track border + `2px` ring), on both sides.
  - The track uses a large radius (`--mv-track-radius`, default `10px`, handle
    height `26px` in a `40px` track), so the rounded corner visually enlarges
    the gap at the ends.
  - The fill and measured marker use a thumb-aware formula
    (`calc((100% - thumb) * frac + thumb / 2 ...)`, `_innerTrackPos`,
    `_outerTrackPos`), so their positions are consistent with the native thumb;
    the same offset therefore applies to the fill end and the measured marker
    at 0 and 100, and the tick labels below the track (`0`, `20`, ... `100`)
    are positioned with the same travel range, so they sit slightly inside the
    visual track edge, too.
- The effect depends on browser and theme (the ring color is the card
  background, so it is more visible in dark mode), and probably differs
  between the compact (`14px` thumb), normal (`18px`), and split rows.

Assessment (score `B`): small visual polish with no functional impact; it
affects the most prominent control of the card on every view. Needs a pixel
check before deciding what the intended resting position of the handle is
(flush with the border, or inset by a defined margin).

Open questions:

- Should the handle be flush with the visible track edge at 0 and 100, or is a
  small uniform inset intended (and then the same inset on both sides, equal
  in light and dark mode)?
- Do the fill, the measured marker, the soft-limit zone, and the tick labels
  need to follow whatever travel range the handle gets?

## TODO-27 — Slow initialization on a medium-sized installation

Priority: low
Status: open, needs numbers (user question 2026-12-27; user confirmed it concerns **both** projects, kraut-control counterpart: `TD-44` in its `docs/dev/TECHNICAL_DEBT.md`)

Finding:

- User question: initialization takes quite long on a medium-sized
  installation; is that normal? The repository was not named; this entry
  assumes meltem-ha (a similar look at kraut-control is noted below).
- What startup does in meltem-ha (`__init__.py`, `docs/dev/DEVELOPER.md`
  around "setup starts a background refresh"): setup validates the gateway,
  creates the coordinator, forwards the platforms, syncs the sidebar, and then
  starts the first refresh **as a background task**, so Home Assistant setup
  itself is not blocked by the full read. Reads then run on the integration's
  own pacing: a global limit of `max_requests_per_second` (default `4.0`, option
  in the flow; the 2026-10-09 H-9 runs used `3 req/s`), `REQUEST_GAP_SECONDS =
  0.1`, and compact per-group jobs per room. The first pass reads airflow for
  every room first, then status, temperature, filter, operating hours, and
  control settings, and publishes each job as it completes; groups not read yet
  stay unknown, so entities fill in progressively.
- Documented numbers (`MELTEM.md`, "Home Assistant startup on 2026-10-09"; six
  units, `3 req/s`): first airflow reads for all six units finished about
  `10–17 s` after the rate was applied, first filter reads after about
  `1 min`, first operating-hours reads after about `1 min 10 s`, with about
  `370` function-`0x03` requests in the first minutes. After a
  reload/re-enable the first airflow reads for all six units were done in
  about `9–10 s`. So roughly one to one and a half minutes until all
  entities have a value is consistent with the measurements, and it scales
  with the number of units and with a lower request rate.
- Slower than that can come from: a gateway or unit that answers with errors
  or timeouts (for example exception `0x05` on the mode group on several
  units, which is retried later, or a powered-off unit, whose timeouts end its
  jobs), retry/backoff after transport errors, a low configured request rate,
  an RTU-over-TCP bridge or USB link with extra latency, or Home Assistant's
  own startup load (the integration starts together with everything else).
- The gateway is sensitive to pacing and the rate limit is deliberate
  (`TODO`/`HW-6`, `HW-7`), so a longer startup is partly the price of a stable
  bus.

Assessment (score `B`): mostly expected behavior, but it cannot be judged
without numbers from the user's installation, and there is no in-product
indication of "still loading" per unit beyond entities being unknown.

Open questions:

- How many units, which connection type, which request rate, and how long until
  which entity becomes available?
- Which log lines (`meltem_first_refresh`, transport errors, `0x05`,
  timeouts) appear during that time, and is the data-health entity off for
  some units?
- Is "initialization" the time until the dashboard shows values, or until the
  setup step in the config flow finishes (discovery of units behind the
  gateway)?

Note for kraut-control (now recorded there as `TD-44`): setup awaits
`coordinator.async_config_entry_first_refresh()` before forwarding the
platforms (a blocking first control tick), uses a `90 s` startup grace
(`DEFAULT_STARTUP_GRACE_SECONDS`), and then syncs the sidebar; a slow first tick
per growbox would delay setup of that entry.

## TODO-28 — Cooling and heat-retention automation ("Kühl-Automatik" / "Wärme-Automatik")

Priority: low
Status: open, idea (user question 2026-12-27)

Finding:

- User idea: an automation that always steers the unit(s) so that the indoor
  temperature stays as low as possible in summer (cooling automation), or in
  winter minimizes heat loss (heat-retention automation).
- This is a specific, narrower control goal inside the already recorded
  external-sensor demand control (`TODO-9`) and the cross-ventilation scenario
  collection (`TODO-23`, items on temperature-based recommendation and energy
  impact). Neither is built; today the integration has **no control logic** of
  its own: it only writes what the user or an external automation requests
  (`set_airflow`, `set_cross_ventilation`, presets), and
  `docs/AUTOMATION_EXAMPLES.md` has a "Summer night cross ventilation" example
  built from time and external conditions.
- Available inputs on the Meltem side: base `M-WRG-S` / `M-WRG-II` units only
  have the exhaust-air temperature sensor (see `TODO-9`); the outdoor-air
  temperature register `41002` exists for models with sensors
  (`REGISTER_OUTDOOR_AIR_TEMPERATURE`, `const.py`), and bypass mode/status
  registers `41050` / `41051` are documented but read only the value `0x02` on all
  six measured units (`MELTEM.md`), so their meaning/usability is unclear.
  Indoor temperatures would have to come from external Home Assistant sensors
  (or from the room data in the unit). The house temperature display wish is
  `TODO-13`.
- Physics and device behavior (not verified against this installation):
  - A ventilation unit with heat recovery cannot actively cool; it can only
    bring in outdoor air. "As low as possible" therefore means: ventilate more
    (and with supply-heavy or cross-ventilation) **only when outdoor air is
    cooler than indoors**, and as little as hygienically necessary when it is
    warmer. Cooling is limited by outdoor temperature and by humidity (absolute
    humidity gating exists in `environment.py`) and by noise at higher airflow.
  - Correction after the manufacturer text below: my earlier assumption that
    active heat recovery weakens the cooling effect holds only for **night
    cooling** (cool outdoor air should come in directly, so heat recovery must
    be off). During **hot days** the heat exchanger works in reverse and helps:
    warm outdoor supply air is cooled by the cooler extract air, so the cool
    indoor temperature is kept longer.
  - Winter: heat loss is minimized by the lowest airflow that meets
    air-quality needs and by avoiding cross-ventilation (which forfeits heat
    recovery, see `TODO-22`/`TODO-23`); this overlaps with a demand controller
    driven by CO2/humidity (`TODO-9`).

Manufacturer statement (user, 2026-12-27, Meltem, "Frische Luft und angenehme
Raumtemperaturen"; summarized, source text not stored here):

- In hot summers rooms heat up quickly; cooling and ventilation should happen
  at **night** at lower outdoor temperatures, and Meltem units help keep the cool
  longer.
- The cross-counterflow heat exchanger moves heat between extract and supply air
  without mixing them. In winter the warm extract warms the supply air; on warm
  summer days the process **reverses**: warm outdoor air is cooled by the cooler
  extract air, so the rooms temporarily keep their cool.
- Night cross-ventilation is also possible and preferred over window ventilation
  for noise- or pollen-sensitive people: from a chosen time, the units run
  **only supply or only extract at a higher level**; this turns heat recovery
  off. With different settings per unit (supply-only vs. extract-only) a
  cross flow lets cool outdoor air in and takes warm used air out.
- Combination with a room air conditioner is a good complement: the AC cools
  actively, the ventilation unit provides fresh air.
- Consequence for the idea: the vendor itself describes two summer behaviors
  (daytime: normal balanced operation with heat recovery acts as a "reverse"
  buffer; night: time-based cross-ventilation with heat recovery off). That
  matches the existing `set_cross_ventilation` scenario collection
  (`TODO-23`, "Summer night cross ventilation" in
  `docs/AUTOMATION_EXAMPLES.md`); the gap is the automatic switching between the
  two based on temperatures instead of only a start time. The vendor text names a
  *time* trigger ("ab einer gewünschten Uhrzeit"), not a temperature-driven
  controller.

Assessment (score `B-`):

- Pros: clear user value and a natural home for the already collected temperature
  and floor ideas; a differentiator versus plain schedules; seasonal hints
  could be useful even without full automation.
- Cons / risks: needs reliable indoor/outdoor temperature data (not available on
  base units); a closed-loop controller on top of the slow 868.3 MHz gateway and
  the weak write feedback (`HW-16`, no write confirmation) is hard to make
  stable (oscillation, rate limit); comfort and hygiene limits (minimum
  ventilation, noise, humidity, frost protection, windows open) must override
  it; the goals "cooling" and "heat retention" have different inputs and
  logic, so they are two features, not one; automation can surprise users
  (unexpected high airflow at night); overlaps with `TODO-9` and `TODO-23`.
- Related: `TODO-9` (demand control), `TODO-13` (house temperatures),
  `TODO-22`/`TODO-23` (floors, cross-ventilation scenarios), `HW-16`.

Open questions:

- Which of the two vendor-described summer behaviors is wanted: only the
  night cross-ventilation (time- or temperature-triggered), or also a daytime
  mode (for example keeping balanced operation at a limited airflow when outdoor
  air is warmer than indoors)?
- Is the wish a full automatic controller, or first a recommendation/hint
  ("night cooling is sensible now")?
- Which temperature sensors exist in the user's installation (units with
  indoor/outdoor sensors, or external Home Assistant sensors)?
- What are the hard limits (minimum airflow, maximum noise, night schedule, open
  windows, humidity)?
- Do the bypass registers (`41050`/`41051`) matter for the installed models?

## TODO-29 — Estimated electrical power per airflow level (datasheet or own measurements)

Priority: low
Status: open, idea (user question 2026-12-27)

Finding:

- User idea: measure the unit's power consumption manually at several airflow
  levels and expose it as an estimate, or use datasheet values if they exist; first
  for the measured models, perhaps coarsely for all (do the few sensors matter for
  the consumption?).
- Today the integration exposes only **thermal** estimates (heat recovery and
  heat loss power/energy from temperatures and airflow, `thermal_energy.py`,
  `docs/CONTROLS.md`, disabled by default) and **no electrical power**; the
  units report no consumption over Modbus (no register for it is known in
  `MELTEM.md`/`reference`).
- Datasheet data already collected in `docs/dev/reference/models.md`
  (sources: Meltem datasheets; "free-blowing" conditions):
  - Power consumption: `M-WRG-II P` 4.6-52.4 W, `M-WRG-II E` 4.5-51.2 W,
    `M-WRG-S` 2.5-37 W over the airflow range (10-100 m³/h, S: 15-97 m³/h).
  - Standby: 0.8 W (`II`), about 1 W (`S`).
  - Specific fan power (SFP) at single points: `P` 0.33 W/(m³/h) at 70 m³/h,
    `E` 0.31 W/(m³/h) at 70 m³/h, `S` 0.14 at 40 and 0.24 at 69 m³/h.
  - Max. current 0.42 A (`II`) / 0.16 A (`S`).
  So the datasheet gives only the **range endpoints and a few points**, not a
  curve per level, and the values are for free-blowing operation (no duct
  pressure drop), so the real consumption in an installation (ducts, filter
  state, unbalanced operation, one fan only) differs. The fan power rises
  roughly with the cube of airflow in theory; the S points (0.14 to 0.24 at 40
  to 69 m³/h) show it is clearly non-linear.
- Whether sensors matter: sensor variants (`-F`, `-FC`) add small electronics
  (CO2/humidity/VOC sensing); the datasheet columns are stated for the
  heat-exchanger family, not per sensor variant (see the note above the table in
  `models.md`). Expected effect is a fraction of a watt, but that is an
  assumption, not a measurement, and constant standby-like draw matters in a
  continuous-operation 24/7 device (0.8 W is about 7 kWh per year).
- No power measurement exists in the repository (no HW item for it).

Assessment (score `B-`):

- Pros: the Home Assistant Energy dashboard could show an approximate ventilation
  consumption; useful for running-cost and efficiency comparisons (also against
  the heat-recovery estimate); datasheet endpoints and an own measurement series
  (smart plug per unit at several levels) are cheap to obtain; a coarse model
  for all units would already be useful.
- Cons / risks: the estimate is an approximation and may look more accurate than
  it is; real consumption depends on the installation (duct resistance, filter
  loading, extract vs. supply, unbalanced settings) and varies between units; a
  per-level table needs the real airflow/level mapping, which lags and does
  not always follow targets (`HW-16`, `TODO-24`); an "estimated" energy sensor
  that integrates the model over time accumulates error and needs clear labeling
  as a model; many units share one gateway and the unit family differs
  (`II P/E`, `S`, others have no datasheet values at hand); it adds a new
  sensor class and maintenance for tables.
- Related: heat-recovery sensors (`thermal_energy.py`), `TODO-9` (demand
  control), `TODO-28` (automation goals), `HW-16` (airflow behavior).

Open questions:

- Which models are in the user's installation, and can a smart plug per unit
  be used for a measurement series?
- At which airflow levels (and with which duct/filter state) should it be
  measured: all quick-select keys, or a grid?
- Is an estimate per unit (and total) wanted as a normal sensor (Energy
  dashboard capable) or only as a diagnostic value?
- Should sensor variants and unbalanced operation be modeled, or ignored?

## TODO-30 — Subtle donation/support links in the dashboard (as in kraut-control)

Priority: low
Status: open, idea (user wish 2026-12-27)

Finding:

- User wish: add subtle donation links in meltem-ha, like in kraut-control.
- Current state in meltem-ha: `.github/FUNDING.yml` (GitHub Sponsors and Ko-fi,
  user `manndreas`, the same as kraut-control) and a closing sentence in
  `README.md` (L179: "Optional development support: GitHub Sponsors · Ko-fi") exist.
  There is **no link inside the Home Assistant UI** (`frontend/src` has no
  sponsor/Ko-fi/footer text).
- How kraut-control does it: only the **Field Guide card** has a footer
  (`cards/field_guide/field-guide-card.ts` ~L766: `kc-card-footer card-footer`
  with the translated sentence "KrautControl is free & open source · Support
  development:" and two external links, GitHub Sponsors and Ko-fi, built with the
  shared `renderExternalLink` helper; texts `footer_prefix`, `footer_sponsors`,
  `footer_kofi` in `locale/field_guide/{en,de}.json`; link color is the muted
  secondary color and only turns accent on hover). Other cards have no support
  links. README and `FUNDING.yml` carry the same links there. (See also
  `kraut-control` `UX-22`: the external link icon in that footer is not aligned
  with the text.)
- meltem-ha has no equivalent of a guide card; the cards are `room`, `house`,
  `hrv`, `climate_chart`, `climate_matrix`, `cross_vent`, `filters`,
  `system_health`, `unit_settings` plus a dashboard strategy (`strategy.ts`).
  Shared card chrome sits in `cards/chrome.ts` and `styles/`. Where such a
  footer would live (one card, the dashboard strategy, or the integration's
  config/system page) is not obvious.

Assessment (score `C`):

- Pros: low effort; gives interested users a visible, optional way to support the
  project; consistent with kraut-control and with the existing `FUNDING.yml` and
  README line.
- Cons / risks: in a utility dashboard every extra line competes with
  controls; must stay clearly optional and non-intrusive (no popups, no repeated
  nudges), also on small mobile screens; a footer on several cards is
  repetitive, so placement matters; Home Assistant/HACS reviewers and users may
  react to promotional elements in an integration UI (a strictly small, static,
  non-tracking link is the norm, but it is a judgment call); texts need
  translations (en/de) and the external-link handling (new tab, `rel`, aria label
  suffix) as in kraut-control; marketplace/README exclude markers (`kraut-control`
  idea `#7` note) may apply to the README line.
- Related: `TODO-10`..`TODO-27` do not cover this; kraut-control `UX-22`.

Open questions:

- Where should it appear: one specific card (e.g. system health or unit
  settings), the dashboard strategy footer, or only in docs?
- Same wording and the same two links as in kraut-control, or a
  Meltem-specific sentence?
- Should it be hideable (e.g. an option or a card config flag)?

## TODO-31 — Holistic dashboard UX review (technical debt)

Priority: medium
Status: open (user request 2026-12-27; recorded as technical debt, no review done yet)

Finding:

- User view: the individual cards have been refactored, but a **holistic review
  of the dashboard as a whole** is still missing.
- What exists today (static view of the repository, no new analysis of the live
  UI): the per-card quality bar is documented in `docs/dev/UI_STYLE_GUIDE.md`
  (section 8 "Card UX Review Checklist": tokens, contrast, responsive widths from
  360 px to 1280 px, urgency/stripe discipline, accessibility, honest states).
  That checklist is **per card**. The dashboard-level structure is described in
  `docs/DASHBOARD.md` (built-in sidebar dashboard, path `/meltem-ventilation`,
  tabs `overview`, `climate`, `maintenance`, subviews `cross-ventilation` and
  one `room-<unit-slug>` per unit, adapting to the number of units and
  profiles), produced by the view strategy in `frontend/src/strategy.ts` and
  the backend dashboard config. There is no documented review of how the
  views work **together**: information architecture, navigation between views
  and subviews, what is on which tab, duplication of the same information across
  cards, consistent wording, and the overall flow for typical tasks.
- Open observations already recorded elsewhere that are dashboard-level rather
  than card-level, and would feed such a review: new tab for dashboard/device
  settings (`TODO-12`), house temperatures in the history chart (`TODO-13`),
  inconsistent control sizes and tab widths (`TODO-14`, `TODO-15`), coupled vs.
  split room card layout and airflow graphic (`TODO-17`, `TODO-18`), confusing
  target vs. measured display (`TODO-24`), floor-aware presets (`TODO-22`,
  `TODO-23`), support links placement (`TODO-30`), subtle animation polish
  (`TODO-11`), mobile/tablet and equipment-level screenshots as an analysis basis
  (`TODO-19`, `TODO-25`).

Assessment (score `B`):

- Pros: single cards can all pass their checklist and still produce an
  inconsistent whole; a review would give the pending items above a common
  frame and prevent each from being decided in isolation; it is the logical
  next step after the card refactor and before the settings tab (`TODO-12`) and
  new features (`TODO-23`, `TODO-28`) add more surface.
- Cons / risks: broad scope with no clear end unless limited (which user
  scenarios, which setups, which viewports); findings can conflict with
  current per-card decisions; the result is only useful if it leads to a
  prioritized list; depends on screenshots of different equipment levels and
  viewports (`TODO-19`, `TODO-25`) and on real usage by more than one user.
- Review inputs that exist or are easy to obtain: screenshot tool with
  responsive mode, UI style guide, tab structure above.

Open questions:

- Which user tasks and setups define the review (single unit, 2-6 units, with
  and without sensors; daily use vs. setup vs. maintenance)?
- Which viewports and which languages (en/de) are in scope?
- Should the review also cover the configuration flows and the Home Assistant
  device/entity pages, or only the custom dashboard?
- Who reviews: the user alone, or with test users?

## TODO-32 — Learn more about the gateway and unit settings (schedules etc.) — reverse-engineering status (technical debt)

Priority: low
Status: open (user question 2026-12-27: is there still a way to find out more, e.g. about schedules; hardware is available: one gateway and `M-WRG-II` units; Android app can be decompiled; documents are in the repository)

Finding (status as documented in the repository, no new measurements made):

- Existing documents: `SETTING_RE_BACKLOG.md` (local Modbus reverse-engineering
  backlog with measurement log, priority families, stop criteria),
  `APK_ANALYSIS.md` (static app analysis, cloud API and tag protocol,
  weekly schedule editor), `MELTEM.md` and `HARDWARE_BACKLOG.md` (`HW-1`..`HW-16`),
  `LIVE_GATEWAY_TESTS.md` (safety rules for tests), `reference/` (manufacturer
  documents). So the topic is **not new**; most obvious avenues were already
  used, with raw captures partly kept only as results.
- Schedules (state known): the app edits a weekly schedule through the cloud
  `timeprogram` calls and, locally, the registers `49000..49002` (action/state)
  and `49011..49017` (indexed switch point: day, hour, minute and the mode
  registers `49015..49017`) plus `41106` (scheduler state) and `41120` (a
  13-element write with an element set to `1`/`3` activates/deactivates). A
  passive test on 2026-11-03 confirmed on one unit that two stored switch points
  were executed (MED at 12:05, HIGH at 12:10) and that `41106` changes with the
  schedule state; weekday behavior and other firmware are not covered. The
  integration itself uses only `REGISTER_MODE = 41120` and has **no schedule
  feature** today (no read, enable, or edit; no entities).
- Settings still without a confirmed local write path (`SETTING_RE_BACKLOG.md`):
  intensive ventilation airflow/duration, keypad LOW/MED/HIGH defaults,
  cross-ventilation/one-sided airflow defaults, humidity and CO2 families,
  standby, acoustic signal, VOC/CO2 special configuration, interval/temperature
  pages. The 2026-11-03 A-B-A tests found no direct per-setting register (only
  shadow/meta words, RF readings, temperatures); the vendor Modbus table does not
  document them; the log states that further progress needs a documented local
  write sequence or a reviewed change to the live-test safety rules.
- Hardware limits for new findings: only one gateway and `M-WRG-II` units are
  available, so `M-WRG-S`, sensor-equipped variants, other firmware, and other
  gateway generations stay unverified (many register meanings and the weekday
  mapping come from one unit/one firmware).

Which directions might still yield information (assessment, not a plan; each has
open risk):

- App-side, static: the APK analysis does not cover everything equally; open
  items are the "legacy `490xx` helper" (alternate workflow found but with no
  caller in the bundle), the cloud tag protocol behind keypad/intensive
  settings, and the pages not yet captured. This costs no hardware risk. Limit:
  the app talks to the unit through the vendor cloud/radio path, so local
  register meaning cannot always be derived.
- Dynamic observation of the app with the gateway (passive monitoring while
  the app changes a setting): was the method for most results; remaining pages
  (standby, buzzer, VOC/CO2, interval/temperature) were not captured because
  opening a page already writes selector tags, so a baseline must be taken before.
- Schedule-specific: read the schedule registers for several stored points,
  all weekdays, and the maximum count (6 per day, 42 per unit per manual) to
  understand index order and limits; observe the activate/deactivate sequence via
  `41120`; test what happens at the day boundary and after power loss/clock
  change. Writing schedule points locally would be a **write path to unit
  memory** and falls under the live-test safety rules (`HW-1`/`HW-8`: interrupted
  writes can leave staged registers).
- Other: official Meltem documentation/support request for the Modbus table
  of the missing parameters; comparing with other sources (OpenHAB/ioBroker
  Meltem projects, other gateway integrations) for register hints.

Assessment (score `C+`):

- Pros: schedules are a user-visible feature (and a natural input for the
  automation ideas `TODO-23`, `TODO-28`); a big part of the groundwork (register
  layout, execution evidence) already exists; hardware and the APK are on hand.
- Cons / risks: repeated A-B-A tests have produced little for settings so
  far (stop criteria already apply); writing settings or schedules to unit memory
  may have side effects (staged registers, `HW-8`); the gateway is slow and
  sensitive (`HW-2`); results depend on firmware and a single hardware
  configuration; the vendor can change firmware; legal/ToS aspects of
  decompilation are limited to interoperability analysis already documented in
  the repo.
- Effort is open-ended unless narrowed to one family (schedules first).

Open questions:

- Which of the unresolved items matters most for the user: schedules, keypad
  and intensive defaults, or sensor-related settings?
- Is a reviewed relaxation of the live-test safety rules for schedule writes
  acceptable, or only passive/read-only work?
- Should the next step be a read-only schedule inventory on the user's hardware
  (all weekdays, several points) before anything else?
- Is contact with the manufacturer for the Modbus table of the missing
  parameters an option?

## TODO-33 — Low-level feature inventory with ratings (applies to both repos)

Priority: medium
Status: open (user request 2026-12-27; recorded as a planned action, **not created yet**, no findings)

Finding:

- User request: create an overview of **all features** of the integration down to
  a low level and rate each one for usefulness, usability, potential usability
  after improvements, whether it should be kept, and other interesting metrics.
  The same request exists for kraut-control (`TD-46` in its
  `docs/dev/TECHNICAL_DEBT.md`).
- Intended granularity for meltem-ha: from top-level areas (gateway/transport,
  unit discovery and profiles, airflow control and presets, cross-ventilation,
  sensor and air-quality entities, heat recovery/loss estimates, filter and
  operating-hours maintenance, diagnostics/data health, repairs, services and
  automation triggers/conditions, dashboard strategy and cards, configuration
  and options flows, translations) down to single entities, services, options,
  card functions.
- Sources for the inventory (not analyzed now): `custom_components/meltem_ventilation/`
  (platforms, `services.yaml`, `strings.json`, translations), `frontend/src/cards/`,
  `docs/CONTROLS.md`, `docs/DASHBOARD.md`, `README.md`, `docs/dev/reference/`,
  this file.
- Rating dimensions proposed so far: usefulness (value to users, how often needed), usability today, potential usability after improvements, keep / simplify / merge / remove recommendation, user segment (beginner ... expert), maturity (stable / experimental / unverified on hardware), maintenance cost (code size, tests, translations, docs), risk (safety, data loss, hardware/bus load), dependencies (other features, HA versions, external hardware), discoverability (is it findable in UI and docs), test and documentation coverage, uniqueness versus plain Home Assistant, evidence of real use (own use vs. reports), and effort to improve.

Assessment (score `B`): a feature map is a good base for the other pending
reviews (`TODO-31` dashboard UX review, `TODO-12` settings tab) and for deciding
what to simplify; a rating done by one person is subjective, so it needs the
user's correction. Effort is large unless the granularity is capped; risk is low
(documentation only).

Open questions:

- Format and location of the result (table in `docs/dev/`, spreadsheet, or
  generated from code), and the scale (S-F as used here or numeric).
- Should the agent rate first and the user correct, or the other way round?
- Should removal/simplification candidates be turned into entries
  immediately?

## TODO-34 — Own schedules and CO2/RH automations in the integration (independent of the app)

Priority: low
Status: open, idea (user question 2026-12-27; nothing designed)

Finding:

- User question: does it make sense for the integration to offer **its own
  schedules** and **CO2/RH automations**, independent of the Meltem app?
- Today the integration has no control logic of its own: it only writes what the
  user or an external Home Assistant automation requests (`set_airflow`,
  `set_cross_ventilation`, presets). It has no schedule feature
  (see `TODO-32` for the state of the device-side weekly schedule: registers
  known and execution confirmed on one unit, but editing is not exposed).
- Related, already recorded: `TODO-9` / `docs/dev/plans/external-sensor-demand-control.md`
  (CO2/RH/temperature-driven airflow for base units from external HA sensors,
  absolute-humidity gating via `environment.py`), `TODO-28` (cooling /
  heat-retention automation), `TODO-23` (cross-ventilation scenarios, no
  duration/automatic return), `docs/AUTOMATION_EXAMPLES.md` (user-built
  examples such as summer night cross-ventilation).
- Device side (`reference/models.md`): only `-F` / `-FC` variants have built-in
  humidity / CO2 / automatic control; base `M-WRG-S` / `M-WRG-II` do not. The
  data sheets list an adjustable time program only for some operating variants
  (see the feature tables there). The sensor-control sub-modes are written
  through `41120` and documented, but none of the test units was ever seen in
  sensor control (`MELTEM.md`, "Status values without hardware evidence").
- Home Assistant itself already provides schedules (Schedule helper,
  time triggers), automations, blueprints and PID/threshold helpers; the
  integration's own contribution would be device knowledge (frost protection,
  balance, unit capabilities) that a generic automation does not have.
- Gateway constraints that apply to any autonomous writer: `HW-2` (writes block
  for seconds), `HW-8` (interrupted writes leave staged registers), `HW-16`
  (airflow does not follow small targets, no write confirmation), 868.3 MHz
  duty-cycle pacing. A control loop that writes periodically would load this
  bus and can collide with app/user writes.

Assessment (score `C`):

- Pros: the main value is for base units without sensors (the majority of
  installs), which cannot do demand control at all; schedules and sensor logic
  without the cloud app match the integration's local-only positioning;
  device-aware guards (frost protection, balance, rate limiting) are hard to get
  right in user YAML; results are visible in the dashboard and diagnostics.
- Cons: HA already offers the generic building blocks, and a bespoke scheduler
  or control loop duplicates them and brings its own UX (editor, time zones,
  weekday semantics, conflicts with the device's own schedule and the app);
  maintenance and safety burden (a bug writes to ventilation hardware
  continuously); gateway writes are slow and unconfirmed; the control logic
  could not be validated on sensor variants (`-F` / `-FC`); the integration
  would change from "bridge" to "controller", with expectations about
  reliability (what happens when HA restarts or the gateway is unreachable).
- Split by sub-topic: **own schedules** are the weaker case (HA Schedule helper
  plus an automation covers it, and the device's own schedule is the more robust
  option if it becomes writable, `TODO-32`); **CO2/RH demand control** from
  external sensors is the stronger case, but already recorded as `TODO-9` and
  is only worth doing if it stays optional and conservative.
- Effort is large (control loop, options flow, UI, tests, hardware validation);
  risk medium (continuous hardware writes, user expectations).

Open questions:

- Is the target "convenience feature inside the integration" or "documented
  blueprints/examples on top of the existing services"? (decision for the user)
- Should a controller exist at all inside the integration, or stay in HA
  automations?
- Which persona is served: users with base units, or also `-F` / `-FC` owners
  whose units already control themselves?
- If a controller exists: what is the behaviour on HA restart, gateway outage,
  and parallel app use? (to be thought through before any design)

## TODO-35 — Align the dashboard look more closely with Home Assistant (applies to both repos)

Priority: medium
Status: open, idea (user wish 2026-12-27; no comparison with native HA cards made yet)

Finding:

- User wish (both repos): the dashboards should lean more on the look of Home
  Assistant itself, e.g. hover states, paddings/margins, text and icon sizes, and
  many other adjustment points. The same entry exists in kraut-control
  (`IDEAS.md` `#53`, with the full analysis).
- Static analysis of `frontend/src` (no screenshots compared):
  - Colors mostly come from HA theme variables (`--primary-text-color` 130×,
    `--primary-color`, `--secondary-text-color`, `--error-color`,
    `--ha-card-background` via `--mv-surface-card`), so theming works; the
    differences are geometry and behavior.
  - `styles/tokens.ts` pins HA values: `--mv-font-xs: max(12px, var(--ha-font-size-s, …))`,
    `--mv-font-s: max(12.5px, …)` (floor above HA size); radii fixed at `6px` /
    `10px` / pill instead of HA radius variables; `--mv-hover-bg` is a 7 %
    primary-color tint (20 uses).
  - 57 `:hover` rules, mostly the tinted background (20×), some `opacity` and
    `filter: brightness(0.92)`; native HA controls use a ripple / state layer.
    Only `<ha-card>` (24) and `<ha-icon>` (105) are used from HA; buttons,
    sliders, chips, tabs and toggles are custom.
  - 10 distinct `font-size` values outside the tokens (`12px`, `12.5px`, `13px`,
    `1.15rem` .. `1.55rem`); `gap` / `padding` values mixed (`2/3/4/5/6/8/10px`);
    no HA spacing variables; icon size via `--mdc-icon-size` (22 uses).
  - 407 color literals (partly fallbacks inside `var(--x, #fff)`, not separated).
  - Not verified which `--ha-space-*` / `--ha-border-radius-*` variables the
    targeted HA frontend provides.
- Related: `TODO-31` (holistic dashboard UX review), `TODO-12` (settings tab).

Assessment (score `B`):

- Pros: cards feel native next to other HA cards; better behavior with third-party
  themes; same token structure in both repos makes a shared change tractable;
  natural to combine with the dashboard UX review (`TODO-31`).
- Cons / risks: touches every card and hundreds of rules, so layout regressions
  are likely; "like HA" is a moving target between HA releases and needs a
  reference surface; deliberate deviations exist (12px text floor, custom
  airflow slider, climate chart, house graphic have no HA equivalent); sizes
  tied to HA variables depend on the user's HA font-size setting; pixel-pinned
  screenshots/tests need regenerating. Effort medium to large, risk medium.

Open questions:

- Which HA surface is the reference (default dashboard cards, tile card, HA
  settings pages, more-info dialog)?
- Is the 12px readability floor more important than matching HA sizes?
- Which aspects bother you most (hover, spacing, sizes, other)? Concrete examples
  would help scoping.
- One cross-repo effort, or card by card within `TODO-31`?
