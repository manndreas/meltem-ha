# Technical Debt & UX Defects

Living backlog for **Meltem Modbus** architectural, tooling, CI, protocol, and
review debt (`TD-xx`) as well as verified UI/UX defects (`UX-xx`).

- New product features and design concepts live in [IDEAS.md](./IDEAS.md).
- Open items that need live-gateway measurements live in
  [HARDWARE_BACKLOG.md](./HARDWARE_BACKLOG.md) (`HW-n`).
- Parked local setting reverse-engineering logs live in
  [SETTING_RE_BACKLOG.md](./SETTING_RE_BACKLOG.md).
- Hardware observations live in [MELTEM.md](./MELTEM.md), implementation notes
  and decisions in [DEVELOPER.md](./DEVELOPER.md), and manufacturer facts in
  [reference/](./reference/README.md).
- Completed items are removed once shipped (user-facing changes go into
  [CHANGELOG.md](../../CHANGELOG.md)), and their IDs are never reused.

## How to Use This Register

- **ID namespaces (strictly monotonic — never reuse retired IDs):**
  - `TD-xx` — Architecture, tooling, CI, protocol decoding, reverse-engineering
    status, and review tasks *(next free: `TD-16`)*
  - `UX-xx` — Verified user-facing UI/UX defects and layout polish *(next free:
    `UX-07`)*
  - *(Items migrated from the retired `docs/dev/TODO.md` note their former
    `TODO-n` ID so git history and cross-repo references stay searchable.)*
- **Workflow:**
  1. Pick an item by ID, re-verify the referenced files against current `main`,
     and work on a dedicated branch (`refactor/<topic>`, `fix/<topic>`, or
     `docs/<topic>`) per [AGENTS.md](../../AGENTS.md).
  2. Add a focused regression test **first** for every defect or behavior
     change; keep component `register_ranges` (`TestRequestShapes`) and
     documented hardware quirks intact unless backed by live-gateway benchmarks.
  3. Never put `TD-xx` or `UX-xx` tracking IDs in code, comments, or test
     names (`test_code_hygiene.py` enforces this).
  4. When completed: add a `CHANGELOG.md` entry if user-visible, update
     affected docs, and remove the finished item without reusing its ID.
- **Legend:** Effort `S` (< 0.5 day) · `M` (1–2 days) · `L` (> 2 days). Risk is
  regression risk.

## Recommended Next Steps

1. **Trust & room-card UX (`M`):** `UX-04` (confusing `Ist` vs. target airflow
   display, paired with `HW-16`) together with `UX-06` (two-slider layout in
   coupled mode) and `UX-03` (redundant link tooltips).
2. **UI analysis foundation (`S`–`M`):** `TD-02` (mobile/tablet screenshots)
   and `TD-04` (graded equipment-level fixtures) under `tmp/` to feed `TD-06`
   (holistic dashboard UX review), `UX-01`, `UX-02`, and `UX-05`.
3. **Tooling & hygiene (`S`–`M`):** `TD-15` (shared `tools/_atomic_io.py`),
   `TD-14` (`test_tools.py` split), `TD-01` (`ES2023` target/lib alignment),
   `TD-03` (extracting non-trivial inline workflow scripts into `tools/`), and
   `TD-12` (Home Assistant `2027.1` frontend/API compatibility review).
4. **Frontend card architecture (`M`):** `TD-13` (shared `MeltemWidgetCard`
   base class across all 9 Lit cards to eliminate duplicated lifecycle,
   `setConfig`, navigation, and `hass`-reactivity boilerplate).

---

## Overview

### Technical Debt (`TD`)

| ID | Area | Item | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| [`TD-01`](#td-01--align-the-jsts-language-level-es2022-target-vs-es2023-lib) | Build / TS | Align JS/TS language level (`ES2022` vs. `ES2023`) | `S` | Low | ex `TODO-10`; kraut-control `TD-39` |
| [`TD-02`](#td-02--always-capture-mobile-and-tablet-screenshots-for-ui-analysis) | Tooling / UI | Extend responsive mobile/tablet screenshot capture for UI analysis | `S`–`M` | Low | ex `TODO-19`; kraut-control `TD-41` |
| [`TD-03`](#td-03--non-trivial-scripts-embedded-in-the-github-actions-workflows) | CI / Release | Extract non-trivial inline scripts from GitHub Actions workflows | `M` | Low–Medium | ex `TODO-20`; kraut-control `TD-42` |
| [`TD-04`](#td-04--screenshot-fixtures-for-different-equipment-levels-debugging-only) | Tooling / UI | Add graded equipment-level screenshot fixtures (debugging only) | `M` | Low | ex `TODO-25`; extends `TD-02`; kraut-control `TD-43` |
| [`TD-05`](#td-05--slow-initialization-on-a-medium-sized-installation) | Runtime / Startup | Investigate slow initialization on medium-sized installations | `S` | Low | ex `TODO-27`; needs user timings; kraut-control `TD-44` |
| [`TD-06`](#td-06--holistic-dashboard-ux-review) | Dashboard / UX | Holistic dashboard UX review across views and subviews | `M` | Low | ex `TODO-31`; builds on `TD-02`, `TD-04` |
| [`TD-07`](#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status) | Protocol / RE | Reverse-engineering status for gateway & unit settings (schedules etc.) | `L` | Medium | ex `TODO-32`; see `SETTING_RE_BACKLOG.md` |
| [`TD-08`](#td-08--low-level-feature-inventory-with-ratings-applies-to-both-repos) | Product / Docs | Pending review task: low-level feature inventory with ratings | `M` | Low | ex `TODO-33`; kraut-control `TD-46` |
| [`TD-09`](#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx) | Protocol / RE | Shortcut configuration in shadow ranges `511xx` / `520xx` | `S` | Low | ex `TODO-1`; RE interest only |
| [`TD-10`](#td-10--decode-product_id) | Protocol / Discovery | Verify `116819` / decode unknown `40002 PRODUCT_ID` values | `S` | Low | ex `TODO-2`; needs `M-WRG-S` hardware data |
| [`TD-11`](#td-11--name-the-app-programs-and-the-time-program-state) | Protocol / State | Decode app programs (`3/226`, `3/231`, `2/224`) & time-program state (`41106`) | `S`–`M` | Low | ex `TODO-8`; waits for `H-13` / `HW-13` |
| [`TD-12`](#td-12--home-assistant-20271-compatibility-review-frontend-state-model--skeleton-overlay) | HA Core / Frontend | Home Assistant `2027.1` review (`set hass()` state model, `ha-skeleton-overlay`, API deprecations) | `S`–`M` | Low–Medium | kraut-control `TD-40` counterpart |
| [`TD-13`](#td-13--shared-base-class-for-the-9-lit-frontend-cards) | Frontend / Arch | Extract shared `MeltemWidgetCard` base class for duplicated lifecycle, `setConfig`, navigation & `hass` reactivity | `M` | Low–Medium | Deduplicates 9 cards; eases `TD-12` & future cards |
| [`TD-14`](#td-14--split-oversized-test-and-tooling-monoliths) | Tests / Tooling | Split `test_tools.py` (~7k L) by tool and modularize oversized card/screenshot files opportunistically | `S`–`M` | Low | Improves focus & `pytest -n auto` balance |
| [`TD-15`](#td-15--unify-atomic-file-write-helpers-in-tools) | Tooling / Security | Consolidate 5 separate atomic-write helpers in `tools/` into a shared `tools/_atomic_io.py` | `S` | Low | Prevents `fsync`/`chmod` & CodeQL drift |

### UX Defects (`UX`)

| ID | Area | Item | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| [`UX-01`](#ux-01--metric-tabs-of-the-history-chart-are-too-wide-on-desktop) | History chart | Metric tabs stretch too wide on desktop (`auto-fit` / `1fr`) | `S` | Low | ex `TODO-14`; visual check needed |
| [`UX-02`](#ux-02--uneven-size-and-height-of-the-history-chart-controls) | History chart | Uneven width and height (`28px`/`30px`/`34px`) in history toolbar | `S` | Low | ex `TODO-15`; related to `UX-01` |
| [`UX-03`](#ux-03--tooltips-on-the-coupledsplit-airflow-toggle-in-the-room-card) | Room card | Redundant hover tooltips on coupled/split airflow toggle | `S` | Low | ex `TODO-16`; related to `UX-06` |
| [`UX-04`](#ux-04--confusing-target-vs-measured-airflow-display-in-the-room-card) | Room card | Confusing target vs. measured (`Ist`) airflow display & hidden marker | `M` | Low–Medium | ex `TODO-24`; trust issue; companion to `HW-16` |
| [`UX-05`](#ux-05--airflow-slider-handle-does-not-reach-the-track-ends-at-0-and-100) | Airflow slider | Slider handle leaves ~3 px visual gap at track ends (`0` and `100`) | `S` | Low | ex `TODO-26`; needs `1x`/`2x` DPR pixel check |
| [`UX-06`](#ux-06--coupled-airflow-mode-same-two-slider-layout-as-split-mode) | Room card | Coupled mode replaces two-slider layout and hides per-direction flows | `M` | Low–Medium | ex `TODO-17`; tightly coupled to `UX-03`, `UX-04` |

---

## Open Technical Debt (`TD`)

### TD-01 — Align the JS/TS language level (`ES2022` target vs. `ES2023` lib)

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open *(formerly `TODO-10`)*
- **Evidence:** `tsconfig.json`, `frontend/build.mjs` (`target`), `hacs.json`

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

### TD-02 — Always capture mobile and tablet screenshots for UI analysis

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low · **Status:** open, working agreement plus tooling check *(formerly `TODO-19`)*
- **Evidence:** `tools/capture_screenshots.py` (`_capture_responsive_views`), `Makefile` (`screenshots`)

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
- Related open items that depend on width: `UX-01`, `UX-02`, `UX-06`,
  [IDEAS.md #7](IDEAS.md#7-house-in-the-middle-airflow-graphic), and the
  history chart layout in general. Counterpart in kraut-control: `TD-41`.

Assessment (score `A-`): high leverage for every future UI item; mostly
extending an existing mode. The images are for analysis, so they belong in an
untracked directory (`tmp/` is git-ignored), not in `docs/images/`.

Open questions:

- Which breakpoints are the standard set (360, 390, 412, 768, 1024, 1280)?
- Should responsive capture become a default (`make screenshots-responsive`)
  or stay an option?
- Which states beyond the default demo state must be captured?

### TD-03 — Non-trivial scripts embedded in the GitHub Actions workflows

- **Priority:** low · **Effort:** `M` · **Risk:** Low–Medium · **Status:** open *(formerly `TODO-20`)*
- **Evidence:** `.github/workflows/release.yml`, `.github/workflows/ci.yml`, `tools/`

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

### TD-04 — Screenshot fixtures for different equipment levels (debugging only)

- **Priority:** medium · **Effort:** `M` · **Risk:** Low · **Status:** open (extends `TD-02`) *(formerly `TODO-25`)*
- **Evidence:** `tools/capture_screenshots.py`, `tools/mock_gateway.py`, `const.py` (`PROFILE_METADATA`)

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
  see `UX-02`), units without temperature sensors (excluded from the house
  curves, see [IDEAS.md #6](IDEAS.md#6-whole-house-temperature-view-in-the-ventilation--climate-history-chart)),
  and optional features such as thermal power/energy entities, 230 V external
  input, or sensor-controlled modes.
- Cards show different structures depending on capabilities (metric tabs in
  the history chart, humidity/CO2 curves in `meltem-unit-settings-card`,
  sensor-control options, `supports_hrv`), so layout issues such as `UX-01`
  (tab widths) or `UX-06` can look different on a minimal unit than on the
  fully equipped one.

User statement (2026-12-27): screenshots with different equipment levels would
be useful, for example a fully configured device vs. minimal equipment; **for
debugging only, like the mobile screenshots (`TD-02`), not for the archive**
(output under the git-ignored `tmp/`, not `docs/images/`).

Follow-up (user, 2026-12-27): several graded equipment levels, not only a
minimal and a maximal one. Axes along which levels could be graded: *model*
(`M-WRG-S` vs. `M-WRG-II`, rated maximum `97` vs. `100 m³/h`), *sensors*
(none, humidity, humidity + CO2, + VOC), *number of units* (1, 2, 3, 4+, 6;
thresholds for the house card, cross-ventilation, matrix card, unit pills),
*pairing* (paired vs. unpaired units), *optional entities* (thermal
power/energy, 230 V external input, sensor-controlled modes), *gateway*
(single, multiple, offline), and *states* (offline, frost protection,
intensive, write pending/failed, stale measurements). Counterpart in
kraut-control: `TD-43`.

Assessment (score `A-`): inexpensive and likely to expose real bugs in the
most common setup (a single unit or a base model without sensors); variants
multiply with viewports (`TD-02`) and themes, so the number of fixtures needs
a deliberate limit.

Open questions:

- Which equipment axes matter most: sensors (none, humidity, CO2, VOC), number
  of units (1, 3, 6), model (S vs. II), paired vs. unpaired, extra entities?
- Should variants and states (offline, frost protection, write pending) share
  one parametrized mechanism with the responsive capture?

### TD-05 — Slow initialization on a medium-sized installation

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, needs numbers (user question 2026-12-27; applies to **both** projects, kraut-control counterpart: `TD-44`) *(formerly `TODO-27`)*
- **Evidence:** `custom_components/meltem_ventilation/__init__.py`, `coordinator.py`, `polling.py`, `docs/dev/DEVELOPER.md`, `docs/dev/MELTEM.md`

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
  every room first, then status, RF diagnostics, temperature, filter, operating
  hours, and control settings, and publishes each job as it completes; groups
  not read yet stay unknown, so entities fill in progressively.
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
  (`HW-6`, `HW-7`), so a longer startup is partly the price of a stable bus.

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

Note for kraut-control (recorded there as `TD-44`): setup awaits
`coordinator.async_config_entry_first_refresh()` before forwarding the
platforms (a blocking first control tick), uses a `90 s` startup grace
(`DEFAULT_STARTUP_GRACE_SECONDS`), and then syncs the sidebar; a slow first tick
per growbox would delay setup of that entry.

### TD-06 — Holistic dashboard UX review

- **Priority:** medium · **Effort:** `M` · **Risk:** Low · **Status:** open (user request 2026-12-27; no review done yet) *(formerly `TODO-31`)*
- **Evidence:** `docs/dev/UI_STYLE_GUIDE.md`, `docs/DASHBOARD.md`, `frontend/src/strategy.ts`, `custom_components/meltem_ventilation/frontend/dashboard.py`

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
  settings ([IDEAS.md #5](IDEAS.md#5-dedicated-settings-dashboard-view-for-dashboard-and-device-settings)),
  house temperatures in the history chart ([IDEAS.md #6](IDEAS.md#6-whole-house-temperature-view-in-the-ventilation--climate-history-chart)),
  inconsistent control sizes and tab widths (`UX-01`, `UX-02`), coupled vs.
  split room card layout and airflow graphic (`UX-06`,
  [IDEAS.md #7](IDEAS.md#7-house-in-the-middle-airflow-graphic)), confusing
  target vs. measured display (`UX-04`), floor-aware presets
  ([IDEAS.md #9](IDEAS.md#9-floorzone-awareness-for-cross-ventilation-general-question),
  [IDEAS.md #10](IDEAS.md#10-cross-ventilation-scenarios-guards-and-recommendations-idea-collection)),
  support links placement ([IDEAS.md #13](IDEAS.md#13-subtle-donationsupport-links-in-the-dashboard-as-in-kraut-control)),
  subtle animation polish ([IDEAS.md #4](IDEAS.md#4-subtle-motion-spinning-fan-icon-and-other-ux-animations)),
  and mobile/tablet and equipment-level screenshots as an analysis basis
  (`TD-02`, `TD-04`).

Assessment (score `B`):

- Pros: single cards can all pass their checklist and still produce an
  inconsistent whole; a review would give the pending items above a common
  frame and prevent each from being decided in isolation; it is the logical
  next step after the card refactor and before the settings tab
  ([IDEAS.md #5](IDEAS.md#5-dedicated-settings-dashboard-view-for-dashboard-and-device-settings))
  and new features ([IDEAS.md #10](IDEAS.md#10-cross-ventilation-scenarios-guards-and-recommendations-idea-collection),
  [IDEAS.md #11](IDEAS.md#11-cooling-and-heat-retention-automation-kühl-automatik--wärme-automatik))
  add more surface.
- Cons / risks: broad scope with no clear end unless limited (which user
  scenarios, which setups, which viewports); findings can conflict with
  current per-card decisions; the result is only useful if it leads to a
  prioritized list; depends on screenshots of different equipment levels and
  viewports (`TD-02`, `TD-04`) and on real usage by more than one user.
- Review inputs that exist or are easy to obtain: screenshot tool with
  responsive mode, UI style guide, tab structure above.

Open questions:

- Which user tasks and setups define the review (single unit, 2–6 units, with
  and without sensors; daily use vs. setup vs. maintenance)?
- Which viewports and which languages (en/de) are in scope?
- Should the review also cover the configuration flows and the Home Assistant
  device/entity pages, or only the custom dashboard?
- Who reviews: the user alone, or with test users?

### TD-07 — Learn more about the gateway and unit settings (schedules etc.) — reverse-engineering status

- **Priority:** low · **Effort:** `L` · **Risk:** Medium · **Status:** open (user question 2026-12-27; hardware available: one gateway and `M-WRG-II` units; Android app can be decompiled; documents are in the repository) *(formerly `TODO-32`)*
- **Evidence:** `docs/dev/SETTING_RE_BACKLOG.md`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`, `docs/dev/LIVE_GATEWAY_TESTS.md`, `docs/dev/reference/`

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
  automation ideas [IDEAS.md #10](IDEAS.md#10-cross-ventilation-scenarios-guards-and-recommendations-idea-collection),
  [IDEAS.md #11](IDEAS.md#11-cooling-and-heat-retention-automation-kühl-automatik--wärme-automatik));
  a big part of the groundwork (register layout, execution evidence) already
  exists; hardware and the APK are on hand.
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

### TD-08 — Low-level feature inventory with ratings (applies to both repos)

- **Priority:** medium · **Effort:** `M` · **Risk:** Low · **Status:** open (user request 2026-12-27; recorded as a planned action, **not created yet**, no findings) *(formerly `TODO-33`)*
- **Evidence:** `custom_components/meltem_ventilation/`, `frontend/src/cards/`, `docs/CONTROLS.md`, `docs/DASHBOARD.md`, `README.md`, `docs/dev/reference/`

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
  [IDEAS.md](./IDEAS.md), and this file.
- Rating dimensions proposed so far: usefulness (value to users, how often needed), usability today, potential usability after improvements, keep / simplify / merge / remove recommendation, user segment (beginner ... expert), maturity (stable / experimental / unverified on hardware), maintenance cost (code size, tests, translations, docs), risk (safety, data loss, hardware/bus load), dependencies (other features, HA versions, external hardware), discoverability (is it findable in UI and docs), test and documentation coverage, uniqueness versus plain Home Assistant, evidence of real use (own use vs. reports), and effort to improve.

Assessment (score `B`): a feature map is a good base for the other pending
reviews (`TD-06` dashboard UX review, [IDEAS.md #5](IDEAS.md#5-dedicated-settings-dashboard-view-for-dashboard-and-device-settings)
settings tab) and for deciding what to simplify; a rating done by one person is
subjective, so it needs the user's correction. Effort is large unless the
granularity is capped; risk is low (documentation only).

Open questions:

- Format and location of the result (table in `docs/dev/`, spreadsheet, or
  generated from code), and the scale (S–F as used here or numeric).
- Should the agent rate first and the user correct, or the other way round?
- Should removal/simplification candidates be turned into entries
  immediately?

### TD-09 — Shortcut configuration in the shadow ranges `511xx` / `520xx`

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, reverse engineering interest only *(formerly `TODO-1`)*
- **Evidence:** `docs/dev/SETTING_RE_BACKLOG.md`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/reference/device-parameters.md`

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
  (IDs 42–47) without a Modbus mapping, see
  `docs/dev/reference/device-parameters.md`.

### TD-10 — Decode `PRODUCT_ID`

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open *(formerly `TODO-2`)*
- **Evidence:** `custom_components/meltem_ventilation/const.py`, `entity.py`, `flow_helpers.py`, `docs/dev/APP_CATALOG.md`, `docs/dev/reference/models.md`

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

### TD-11 — Name the app programs and the time-program state

- **Priority:** low · **Effort:** `S`–`M` · **Risk:** Low · **Status:** open, waits for [H-13](LIVE_GATEWAY_TESTS.md#h-13--override-and-program-status) *(formerly `TODO-8`)*
- **Evidence:** `custom_components/meltem_ventilation/mode_codec.py`, `device/components.py`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`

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

### TD-12 — Home Assistant `2027.1` compatibility review (frontend state model & skeleton overlay)

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low–Medium · **Status:** open (counterpart to kraut-control `TD-40`)
- **Evidence:** `frontend/src/cards/*/*-card.ts` (`set hass`), `frontend/src/cards/lazy_wrappers.ts`, `frontend/src/cards/chrome.ts` (`.mv-skeleton`), `frontend/src/controllers/widget_data.ts`, `pyproject.toml`, `hacs.json`

Finding:

- Home Assistant `2027.1` introduces frontend runtime changes tracked in
  kraut-control `TD-40` that also affect `meltem-ha`'s custom cards:
  1. **State-update model (`frontend#57067`):** HA stops rebuilding the root
     `hass` object on every state change while keeping a compatibility boundary
     through the public `set hass()` setter for custom cards. All 9 Meltem
     cards plus `lazy_wrappers.ts` use `set hass()` and read `hass.states` in
     `_watchKey()` / render paths, which should remain compatible on standard
     dashboards, but needs verification against real `2027.1` (especially
     `WidgetDataController` watch keys, unit/locale reactivity, and cards
     mounted in dialogs or popups).
  2. **Card skeleton overlay (`#56106`):** HA wraps cards in
     `ha-skeleton-overlay`, remembering previous dimensions. Interaction with
     our lazy-loaded custom-element wrappers (`lazy_wrappers.ts`), our own
     `.mv-skeleton` (`chrome.ts`), `getGridOptions()`, and screenshot captures
     is unverified.
  3. **Backend & platform APIs:** Static check confirms `meltem-ha` does **not**
     import deprecated `climate` platform constants and only uses `<ha-card>`
     and `<ha-icon>` (no private `<ha-*>` elements such as
     `<ha-camera-stream>`). Still verify final `2027.1` release notes against
     `homeassistant.components.modbus`, `lovelace`, `repairs`, and
     `modbus-connection`.

Next step:

- Once Home Assistant `2027.1` ships, run the full Python + Vitest + Chromium
  suite and a live/demo smoke test against `2027.1`, verify `ha-skeleton-overlay`
  and `set hass()` behavior, and update `pyproject.toml` / `hacs.json` if
  appropriate.

### TD-13 — Shared base class for the 9 Lit frontend cards

- **Priority:** medium · **Effort:** `M` · **Risk:** Low–Medium · **Status:** open (emerged from full codebase audit)
- **Evidence:** `frontend/src/cards/*/*-card.ts`, `frontend/src/cards/shared.ts`, `frontend/src/cards/chrome.ts`, `frontend/src/controllers/{widget_data,card_width,escape}.ts`

Finding:

- Across the 9 Lit custom cards (`room`, `house`, `cross_vent`, `hrv`,
  `climate_matrix`, `climate_chart`, `unit_settings`, `filters`,
  `system_health`), identical lifecycle, reactivity, and safety boilerplate is
  duplicated in every card:
  - display-only `setConfig()` guards so layout-only YAML changes do not
    trigger unnecessary WebSocket resubscriptions;
  - `set hass()` forwarding, connection/language/temperature-unit reactivity,
    and disconnect cleanup;
  - safe internal navigation (`_safeInternalUrl` / `canNavigateRoom`);
  - wiring of `WidgetDataController`, `CardWidthController`, `EscapeController`,
    and `renderCardChromeState()`.
- During the full codebase audit, the same defensive fixes had to be applied
  7–9 times across individual cards. Six card files also exceed `1,445–2,057`
  lines (`room-card.ts` `2,057 L`, `cross-vent-card.ts` `1,804 L`,
  `climate-chart-logic.ts` `1,763 L`, `unit-settings-card.ts` `1,627 L`,
  `house-card.ts` `1,536 L`, `system-health-card.ts` `1,501 L`).

Assessment:

- A thin shared base class (e.g. `MeltemWidgetCard<TConfig, TPayload> extends LitElement`)
  or shared controller composition centralizes `setConfig`, `set hass`,
  navigation safety, and chrome state handling in one place, reduces per-card
  drift, and makes HA frontend migrations (`TD-12`) a single-point change.
- Keep the eager entry bundle (`frontend/src/index.ts`) Lit-free so code
  splitting into `bundle/chunks/` stays intact (guarded by
  `build_pipeline.test.ts` and `test_metadata_and_translations.py`).
- Splitting render submodules out of `room-card.ts` and `cross-vent-card.ts`
  (following the `climate_chart` pattern) can be done opportunistically while
  working on `UX-04` / `UX-06`.

### TD-14 — Split oversized test and tooling monoliths

- **Priority:** low · **Effort:** `S`–`M` · **Risk:** Low · **Status:** open (emerged from full codebase audit)
- **Evidence:** `tests/components/meltem_ventilation/test_tools.py` (`~7,000 L`), `frontend/tests/climate_chart_card.test.ts` (`~6,700 L`), `tests/components/meltem_ventilation/test_deploy_ha.py` (`~5,000 L`), `tools/capture_screenshots.py` (`~2,300 L`)

Finding:

- `tests/components/meltem_ventilation/test_tools.py` (~7,000 lines) bundles
  unit tests for ~12 unrelated CLI scripts (`sync_translations`,
  `generate_ws_types`, `generate_brand_assets`, `capture_screenshots`,
  `check_changed`, `ship_pr`, `raw_requests`, `scan_register_windows`,
  `watch_register_changes`, `write_registers`, `capture_setting_family`,
  `benchmark_*`, `count_requests`), while `test_mock_gateway.py` and
  `test_deploy_ha.py` already have dedicated files.
- `frontend/tests/climate_chart_card.test.ts` (~6,700 lines) tests 6 separate
  source modules (`logic`, `series`, `scrub`, `plot`, `chrome`, `card`) in one
  file.
- `tools/capture_screenshots.py` (~2,300 lines) mixes HA demo seeding,
  Playwright capture orchestration, and image/layout audits in one module.

Next step:

- Split `test_tools.py` into focused per-tool test modules (improves
  readability, review speed, and `pytest -n auto` worksteal balance).
- Split `climate_chart_card.test.ts` along the existing `logic`/`series`/`scrub`/`plot`/`card`
  boundaries when convenient, and modularize `tools/capture_screenshots.py`
  when implementing `TD-02` / `TD-04`.

### TD-15 — Unify atomic file write helpers in `tools/`

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open (emerged from PR #81 CodeQL audit)
- **Evidence:** `tools/_ha_deploy/archives.py` (`write_atomic_archive`), `tools/capture_setting_family.py` (`write_json_atomic`), `tools/capture_screenshots.py` (`_write_bytes_atomic`), `tools/generate_brand_assets.py` (`_write_bytes_atomic`), `tools/generate_ws_types.py` (`_write_text_atomic`)

Finding:

- Five separate modules under `tools/` each implement their own sibling-temp
  atomic write helper, with diverging behavior (`tempfile.mkstemp` vs.
  `NamedTemporaryFile`, `os.fsync` present in some and absent in others, and
  previously inconsistent `os.chmod` calls that triggered 4 high-severity
  CodeQL `py/overly-permissive-file` alerts in PR #81).

Next step:

- Extract a small stdlib-only `tools/_atomic_io.py` providing
  `write_bytes_atomic()` and `write_text_atomic()` (same-directory `mkstemp`
  with `0o600` permissions, `flush()` + `os.fsync()`, atomic `replace()`, and
  exception-safe temp cleanup), reuse it across all 5 tools, and cover edge
  cases once in a focused unit test.

---

## Open UX Defects (`UX`)

### UX-01 — Metric tabs of the history chart are too wide on desktop

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, cosmetic (static analysis, needs a visual check) *(formerly `TODO-14`)*
- **Evidence:** `frontend/src/cards/climate_chart/climate-chart-styles.ts` (`.mc-tabs`, `.mc-tab`, `.mc-skel-tabs`)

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
  sizes too (`UX-02`).

Assessment (score `B+`): small cosmetic issue with a clear visual impact; the
narrow and mobile layouts are not affected.

### UX-02 — Uneven size and height of the history chart controls

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, cosmetic (static analysis, needs a visual check) *(formerly `TODO-15`)*
- **Evidence:** `frontend/src/cards/climate_chart/climate-chart-chrome.ts`, `climate-chart-styles.ts`, `frontend/src/styles/tokens.ts`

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
  - **Metric tabs** (`.mc-tab`): see `UX-01`.
- The same toolbar therefore mixes `28px`, `30px`, and `34px` control heights
  and content-driven widths, and the switch between pills (`<= 4` units) and a
  select (`>= 5`) changes the header height and look abruptly.

User observation: buttons/tabs in the history view are sometimes very long and
irregularly sized.

Assessment (score `B+`): purely visual, confined to the history card.

### UX-03 — Tooltips on the coupled/split airflow toggle in the room card

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, trivial UX cleanup *(formerly `TODO-16`)*
- **Evidence:** `frontend/src/cards/room/room-card.ts` (`mv-hero-actions`)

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
`UX-06`, which changes where the toggle lives.

### UX-04 — Confusing target vs. measured airflow display in the room card

- **Priority:** medium · **Effort:** `M` · **Risk:** Low–Medium · **Status:** open (user report 2026-12-27; companion to `HW-16`) *(formerly `TODO-24`)*
- **Evidence:** `frontend/src/cards/room/room-logic.ts` (`computeActualMismatchText`, `_MEASURED_MISMATCH_MIN_DELTA`), `room-card.ts`, `frontend/src/components/airflow_slider.ts` (`.mv-measured-marker`)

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
  measurements, which can hide a per-direction difference (see `UX-06`).

User statement: the UI for this is confusing and must be improved.

Assessment (score `A-`): this is a trust problem. A user who cannot tell
"command accepted, unit did not follow" from "command not sent" will assume the
integration is broken. Related items: `HW-16` (what the hardware does),
`UX-06` (slider layout with per-direction measured values), `UX-03`, and
[IDEAS.md #7](IDEAS.md#7-house-in-the-middle-airflow-graphic) (graphic).

Open questions:

- What should the card communicate: the measured value always, only when it
  differs, or a three-state status (reached, converging, not following)?
- How long may a difference last before it is treated as "unit not following"
  rather than "still ramping"? This depends on measurements from `HW-16`.
- Should the wording avoid "Ist" in favor of a plain label (for example
  "measured" / "gemessen")?

### UX-05 — Airflow slider handle does not reach the track ends at 0 and 100

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, cosmetic (static analysis, needs a visual check at `1x` and `2x` DPR) *(formerly `TODO-26`)*
- **Evidence:** `frontend/src/components/airflow_slider.ts` (`.mv-track-shell`, `_innerTrackPos`, `_outerTrackPos`)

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

### UX-06 — Coupled airflow mode: same two-slider layout as split mode

- **Priority:** medium · **Effort:** `M` · **Risk:** Low–Medium · **Status:** open, design to be decided *(formerly `TODO-17`)*
- **Evidence:** `frontend/src/cards/room/room-card.ts` (`_renderSliders`), `room-logic.ts` (`averageMeasuredAirflow`)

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

---

## Out of Scope (Intentional Architecture — Keep As Is)

See [DEVELOPER.md](./DEVELOPER.md) and [MELTEM.md](./MELTEM.md) for the full
rationale behind these boundaries:

- Conservative serialized gateway lock and read rate limiting (`max_requests_per_second`,
  `REQUEST_GAP_SECONDS`) to protect the 868.3 MHz `M-WRG-GW` radio link.
- Preserving component `register_ranges` (`TestRequestShapes`) unless backed by
  live-gateway benchmarks.
- Confirming writes via target readback (`41121`) rather than measured airflow
  (`41020`/`41021`).
- Typed Python↔TypeScript WebSocket schemas (`frontend/schemas.py` →
  `frontend/src/generated/ws_types.ts`) and code-split lazy-loaded Lit card
  chunks.
- Never reading gateway `41030..41098` (cloud credentials/binding).
