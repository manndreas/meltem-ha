# Feature Ideas & Backlog

Living backlog for open **Meltem Modbus** feature ideas, staged enhancements,
and exploratory concepts.

- Technical debt and verified UX defects live in
  [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md).
- Open items that need live-gateway measurements live in
  [HARDWARE_BACKLOG.md](./HARDWARE_BACKLOG.md) (`HW-n`).
- Hardware observations live in [MELTEM.md](./MELTEM.md), implementation notes
  in [DEVELOPER.md](./DEVELOPER.md), and manufacturer facts in
  [reference/](./reference/README.md).
- Completed items are removed once shipped (user-facing changes go into
  [CHANGELOG.md](../../CHANGELOG.md)), and their IDs are never reused.

## How to Use This Backlog

- **IDs are permanent and monotonic** (`#1..#15`; *next free ID: `#16`*) so
  cross-references in [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md),
  [HARDWARE_BACKLOG.md](./HARDWARE_BACKLOG.md), design plans, and git history
  stay valid. *(Items migrated from the retired `docs/dev/TODO.md` note their
  former `TODO-n` ID so historical and cross-repo references stay searchable.)*
- **Promoting an idea:** Compact `S`/`M` slices can be built directly on a
  feature branch (`feat/<topic>`). Larger multi-slice features — especially
  anything that introduces autonomous Modbus writes or safety boundaries (such
  as `#3`, `#10`, `#11`, `#14`) — require a design plan under `docs/dev/plans/`
  first (see [plans/external-sensor-demand-control.md](plans/external-sensor-demand-control.md)).
- **Closing an idea:** Once shipped, add a user-facing entry to
  [CHANGELOG.md](../../CHANGELOG.md), update affected docs, and remove the
  finished item without reusing its ID.
- **Legend:**
  - **Priority:** `P1` (Next / High Value) · `P2` (High Impact) · `P3`
    (Medium-Term) · `P4` (Exploratory / Major Subsystems & Nice-to-Have)
  - **Effort:** `S` (compact, single slice) · `M` (moderate, 1–2 sessions) ·
    `L` (major subsystem)
  - **Risk:** `Low` (docs/UI) · `Medium` (flows/entities/Modbus reads) ·
    `High` (continuous autonomous Modbus writes / combustion or building safety)

## Prioritized Overview

| Prio | ID | Area | Topic | Effort | Risk | Depends on / Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **P2** | **#6** | History / UX | Whole-house temperature view in the Ventilation & Climate History chart | `M` | `Low` | ex `TODO-13`; data/plumbing mostly exist |
| **P2** | **#8** | Release / DX | Release checklist for maintainers and agents | `S` | `Low` | ex `TODO-21`; kraut-control `#47`; related: `TD-02`, `TD-03` |
| **P3** | **#15** | Frontend / UX | Align dashboard look more closely with Home Assistant (applies to both repos) | `M`–`L` | `Medium` | ex `TODO-35`; kraut-control `#53`; combine with `TD-06` |
| **P3** | **#4** | Frontend / UX | Subtle motion: spinning fan icon and other UX animations | `S`–`M` | `Low` | ex `TODO-11`; kraut-control `#43`; WCAG 1.4.1 / reduced motion |
| **P3** | **#7** | Frontend / UX | "House in the middle" airflow graphic | `M` | `Low` | ex `TODO-18`; distinct from HRV schematic; related: `#4`, `UX-06` |
| **P3** | **#10** | Cross-vent | Cross-ventilation scenarios, guards, and recommendations (fireplace guard, timed scenes, entities, energy preview) | `M`–`L` | `Medium`–`High` | ex `TODO-23`; includes `#9` |
| **P3** | **#5** | Dashboard / UX | Dedicated "Settings" dashboard view for dashboard and device settings | `M` | `Low`–`Medium` | ex `TODO-12`; define concrete scope first (after `TD-06`) |
| **P4** | **#1** | Diagnostics | Raw register diagnostics (`async_read_raw()`) | `S`–`M` | `Medium` | ex `TODO-5`; must exclude gateway `41030..41098` |
| **P4** | **#2** | Discovery | Discover RTU-over-TCP bridges via mDNS (`_modbus._tcp`) | `S`–`M` | `Low`–`Medium` | ex `TODO-7`; verify HA mDNS reliability |
| **P4** | **#9** | Cross-vent | Floor/zone awareness for cross-ventilation | `M` | `Low`–`Medium` | ex `TODO-22`; could reuse HA floor/area registries |
| **P4** | **#12** | Energy | Estimated electrical power per airflow level (datasheet or own measurements) | `M` | `Low` | ex `TODO-29`; clearly label as model; depends on `HW-16` / `UX-04` |
| **P4** | **#13** | Dashboard / UX | Subtle donation/support links in the dashboard (as in kraut-control) | `S` | `Low` | ex `TODO-30`; kraut-control `UX-22` |
| **P4** | **#3** | Automation | External sensor coupling and demand control for base units | `L` | `High` | ex `TODO-9`; design plan in `plans/external-sensor-demand-control.md` |
| **P4** | **#11** | Automation | Cooling and heat-retention automation ("Kühl-Automatik" / "Wärme-Automatik") | `L` | `High` | ex `TODO-28`; overlaps `#3`, `#10`; gateway write limits (`HW-16`) |
| **P4** | **#14** | Automation | Own schedules and CO2/RH automations in the integration (independent of the app) | `L` | `High` | ex `TODO-34`; overlaps `#3`, `TD-07`; bridge vs. controller decision |

---

## Open Ideas

### 1. Raw register diagnostics

- **Priority:** `P4` · **Effort:** `S`–`M` · **Risk:** `Medium` · **Status:** open *(formerly `TODO-5`)*
- **Finding:**
  - The device-modelling framework of `modbus-connection` offers
    `async_read_raw()`, so raw register diagnostics need almost no own code.
- **Next step:**
  - Decide which ranges may be read and how often, so the diagnostics cannot
    flood the gateway.
  - Exclude gateway (unit ID `1`) registers `41030..41098`: the Meltem app's
    setup writes the gateway credential and its cloud binding there
    ([APK_ANALYSIS.md](APK_ANALYSIS.md#gateway-modbus-tcp-frames)).

### 2. Discover RTU-over-TCP bridges via mDNS

- **Priority:** `P4` · **Effort:** `S`–`M` · **Risk:** `Low`–`Medium` · **Status:** open, follow-up feature request *(formerly `TODO-7`)*
- **Finding:**
  - The ESP bridge can advertise an `_modbus._tcp` service, but the first
    RTU-over-TCP connection uses manual host and port entry to keep setup
    straightforward.
- **Next step:**
  - Assess discovering and selecting these services from the config flow.
  - Verify Home Assistant can resolve the advertised service and hostname
    reliably before depending on mDNS for setup.

### 3. External sensor coupling and demand control for base units

- **Priority:** `P4` · **Effort:** `L` · **Risk:** `High` · **Status:** open, future idea *(formerly `TODO-9`)*
- **Finding:**
  - Base `M-WRG-S` and `M-WRG-II` units only carry the exhaust-air temperature
    sensor for frost protection and have no built-in humidity, CO2, or
    indoor/outdoor temperature sensors ([models.md](reference/models.md#sensor-equipment)).
  - Coupling external Home Assistant indoor and outdoor sensors (CO2,
    temperature, relative humidity) could give base units demand-driven airflow
    control with absolute-humidity gating (reusing `environment.py`), summer
    temperature/night-cooling logic (`set_cross_ventilation`), and acoustic
    limits, provided writes stay conservative for the 868.3 MHz `M-WRG-GW` link.
- **Next step:**
  - Review the architecture options, gateway constraints, and open questions in
    [plans/external-sensor-demand-control.md](plans/external-sensor-demand-control.md).
  - Decide whether to start with Home Assistant Blueprints, read-only external
    sensor linking, or an opt-in built-in demand controller.

### 4. Subtle motion: spinning fan icon and other UX animations

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open *(formerly `TODO-11`)*
- **Finding:**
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
- **User idea:** rotate the fan icon while ventilation is active; and other
  subtle animations ("there is surely potential").
- **Assessment (score `B+` for the fan icon, `B` for further animations):**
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

### 5. Dedicated "Settings" dashboard view for dashboard and device settings

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low`–`Medium` · **Status:** open, scope to be defined first *(formerly `TODO-12`)*
- **Finding:**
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
  - Open work that would add more settings: app program naming
    ([TD-11](TECHNICAL_DEBT.md#td-11--name-the-app-programs-and-the-time-program-state)),
    external-sensor demand control (`#3`), raw register diagnostics (`#1`), and
    shortcut configuration
    ([TD-09](TECHNICAL_DEBT.md#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx)).
- **User idea:** a new dashboard tab for (yet to be defined) dashboard and
  device settings.
- **Assessment (score `C+` as a free-form tab, `B` as a thin composed view):**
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

### 6. Whole-house temperature view in the Ventilation & Climate History chart

- **Priority:** `P2` · **Effort:** `M` · **Risk:** `Low` · **Status:** open, design to be decided *(formerly `TODO-13`)*
- **Finding:**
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
- **User request:** show the temperatures of the whole house in the graph; find
  a nice way to present them.
- **Assessment (score `A-`):** high value; the data and plumbing mostly exist,
  the open design question is readability with many rooms and how much context
  (outdoor, supply, aggregate, comfort range) belongs in the same plot.
- **Open questions:**
  - Only Meltem units (data available), or also external HA temperature sensors
    for rooms without a unit (would need an options-flow entity picker and a new
    WS meta field)?

### 7. "House in the middle" airflow graphic

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low` · **Status:** open, design to be decided *(formerly `TODO-18`)*
- **Finding:**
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
- **User idea:** possibly a (animated?) graphic with a house in the middle and
  the airflow shown in the respective directions.
- **Assessment (score `A-`):** intuitive, could make balance and
  cross-ventilation instantly understandable, and the animation primitive
  already exists. Costs and risks: a new SVG scene, accessibility (direction and
  imbalance must not depend on color or speed alone), CPU load with several
  animated scenes, and keeping it distinct from the technical HRV schematic.
  Related: `#4`, [UX-06](TECHNICAL_DEBT.md#ux-06--coupled-airflow-mode-same-two-slider-layout-as-split-mode).

### 8. Release checklist for maintainers and agents

- **Priority:** `P2` · **Effort:** `S` · **Risk:** `Low` · **Status:** open, idea only (not yet written) *(formerly `TODO-21`)*
- **Finding:**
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
      `hacs.json` minimum HA version, `HARDWARE_BACKLOG.md` / `TECHNICAL_DEBT.md`
      / `IDEAS.md` statuses), version-number policy, live-gateway validation
      expectations before a release, post-release checks (assets,
      `make deploy-official`), and rollback.
- **Assessment (score `A-`):** cheap and high leverage; it gives agents an
  explicit procedure and reduces forgotten steps. Because `release.yml` already
  does part of the work, the checklist should separate what a human or agent
  does from what CI does so the two cannot disagree.
- **Open questions:**
  - Where should it live (a `docs/dev/RELEASING.md`, a section in `AGENTS.md`,
    the PR template for release PRs, an agent skill/workflow)?
  - Shared structure with kraut-control (`IDEAS.md #47`) or repo-specific?
  - Hardware validation: which live-gateway checks (see `LIVE_GATEWAY_TESTS.md`,
    `HARDWARE_BACKLOG.md`) must pass before a release?
  - Interaction with [TD-03](TECHNICAL_DEBT.md#td-03--non-trivial-scripts-embedded-in-the-github-actions-workflows)
    (release scripts and a dry run) and
    [TD-02](TECHNICAL_DEBT.md#td-02--always-capture-mobile-and-tablet-screenshots-for-ui-analysis)
    (screenshots).

### 9. Floor/zone awareness for cross-ventilation (general question)

- **Priority:** `P4` · **Effort:** `M` · **Risk:** `Low`–`Medium` · **Status:** open, idea (from a general ventilation question) *(formerly `TODO-22`)*
- **Finding:**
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
- **User wish (follow-up):** floor awareness and presets for the
  cross-ventilation dashboard derived from it would be nice; more ideas in this
  direction are collected in `#10`.
- **Assessment (score `B-`):** useful as guidance and as presentation context
  (grouping by floor, scenarios such as summer night cooling, a warning that
  cross-ventilation costs heat recovery in winter), but only if users actually
  run floor-split scenarios; the physics needs a clear disclaimer because
  building layout, overflow paths, and fire protection are outside what the
  integration can know. Related: `#7` (house graphic, floors would add layers)
  and `#3` (demand control).
- **Open questions:**
  - Is there real demand for floor-split cross-ventilation among users?
  - Should floor or zone be a per-unit option at all, or only free text in the
    unit name? Correction: Home Assistant already has **floors and areas**
    (device to area to floor registry), and `set_airflow` already accepts
    `area_id`, `floor_id`, and `label_id` targets (`docs/CONTROLS.md`). A floor
    model may therefore not need any new integration option; it could reuse the
    registry the user maintains anyway.

### 10. Cross-ventilation scenarios, guards, and recommendations (idea collection)

- **Priority:** `P3` · **Effort:** `M`–`L` · **Risk:** `Medium`–`High` · **Status:** open, idea collection (nothing designed) *(formerly `TODO-23`)*
- **Finding:**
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
- **Entity and action state (question 2026-12-26: can cross-ventilation be started without the dashboard?):**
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
- **Idea collection (each is only an idea; score is value for effort and risk):**
  1. **Floor/zone awareness and floor-based presets** (`#9`), the user's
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
     limit noise; overlaps with app time programs
     ([TD-11](TECHNICAL_DEBT.md#td-11--name-the-app-programs-and-the-time-program-state)).
  10. **Demand-driven roles from CO2/humidity** (score `B-`): rooms with the
      highest CO2 get supply, wet rooms with a humidity spike get extract,
      automatically and temporarily; complex and overlaps `#3`.
  11. **Per-floor balance and pressure display** (score `B+`): show supply vs.
      extract per floor and for the whole house with a warning when the
      imbalance is large; fits the house graphic in `#7`.
  12. **Result feedback** (score `B`): after a scene ends, summarize what it
      achieved (temperature drop, duration, estimated energy) in a toast or the
      logbook.
  13. **Observable state and standard targets** (score `B+`): an entity that
      reports "cross-ventilation active" (and which units) so automations and
      dashboards can use it as a condition or trigger, and area, floor, and label
      targets for the action like `set_airflow` has.
  14. **Wind-aware supply side** (score `C`): would need a wind sensor and
      façade geometry; probably too speculative.
- **Assessment:** items 2, 3, 4, 5, and 6 give the most value (safety,
  convenience, automation, and transparency) before any floor model exists. The
  floor model (item 1) mainly unlocks 11 and a better presentation. Open
  question: which of these match real user scenarios (night cooling, cooking,
  showers, fireplace)?

### 11. Cooling and heat-retention automation ("Kühl-Automatik" / "Wärme-Automatik")

- **Priority:** `P4` · **Effort:** `L` · **Risk:** `High` · **Status:** open, idea (user question 2026-12-27) *(formerly `TODO-28`)*
- **Finding:**
  - User idea: an automation that always steers the unit(s) so that the indoor
    temperature stays as low as possible in summer (cooling automation), or in
    winter minimizes heat loss (heat-retention automation).
  - This is a specific, narrower control goal inside the already recorded
    external-sensor demand control (`#3`) and the cross-ventilation scenario
    collection (`#10`, items on temperature-based recommendation and energy
    impact). Neither is built; today the integration has **no control logic** of
    its own: it only writes what the user or an external automation requests
    (`set_airflow`, `set_cross_ventilation`, presets), and
    `docs/AUTOMATION_EXAMPLES.md` has a "Summer night cross ventilation" example
    built from time and external conditions.
  - Available inputs on the Meltem side: base `M-WRG-S` / `M-WRG-II` units only
    have the exhaust-air temperature sensor (see `#3`); the outdoor-air
    temperature register `41002` exists for models with sensors
    (`REGISTER_OUTDOOR_AIR_TEMPERATURE`, `const.py`), and bypass mode/status
    registers `41050` / `41051` are documented but read only the value `0x02` on
    all six measured units (`MELTEM.md`), so their meaning/usability is unclear.
    Indoor temperatures would have to come from external Home Assistant sensors
    (or from the room data in the unit). The house temperature display wish is
    `#6`.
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
      recovery, see `#9`/`#10`); this overlaps with a demand controller driven
      by CO2/humidity (`#3`).
- **Manufacturer statement (user, 2026-12-27, Meltem, "Frische Luft und angenehme Raumtemperaturen"; summarized, source text not stored here):**
  - In hot summers rooms heat up quickly; cooling and ventilation should happen
    at **night** at lower outdoor temperatures, and Meltem units help keep the
    cool longer.
  - The cross-counterflow heat exchanger moves heat between extract and supply
    air without mixing them. In winter the warm extract warms the supply air; on
    warm summer days the process **reverses**: warm outdoor air is cooled by the
    cooler extract air, so the rooms temporarily keep their cool.
  - Night cross-ventilation is also possible and preferred over window
    ventilation for noise- or pollen-sensitive people: from a chosen time, the
    units run **only supply or only extract at a higher level**; this turns heat
    recovery off. With different settings per unit (supply-only vs. extract-only)
    a cross flow lets cool outdoor air in and takes warm used air out.
  - Combination with a room air conditioner is a good complement: the AC cools
    actively, the ventilation unit provides fresh air.
  - Consequence for the idea: the vendor itself describes two summer behaviors
    (daytime: normal balanced operation with heat recovery acts as a "reverse"
    buffer; night: time-based cross-ventilation with heat recovery off). That
    matches the existing `set_cross_ventilation` scenario collection (`#10`,
    "Summer night cross ventilation" in `docs/AUTOMATION_EXAMPLES.md`); the gap
    is the automatic switching between the two based on temperatures instead of
    only a start time. The vendor text names a *time* trigger ("ab einer
    gewünschten Uhrzeit"), not a temperature-driven controller.
- **Assessment (score `B-`):**
  - Pros: clear user value and a natural home for the already collected
    temperature and floor ideas; a differentiator versus plain schedules;
    seasonal hints could be useful even without full automation.
  - Cons / risks: needs reliable indoor/outdoor temperature data (not available
    on base units); a closed-loop controller on top of the slow 868.3 MHz gateway
    and the weak write feedback (`HW-16`, no write confirmation) is hard to make
    stable (oscillation, rate limit); comfort and hygiene limits (minimum
    ventilation, noise, humidity, frost protection, windows open) must override
    it; the goals "cooling" and "heat retention" have different inputs and logic,
    so they are two features, not one; automation can surprise users (unexpected
    high airflow at night); overlaps with `#3` and `#10`.
  - Related: `#3` (demand control), `#6` (house temperatures), `#9`/`#10`
    (floors, cross-ventilation scenarios), `HW-16`.
- **Open questions:**
  - Which of the two vendor-described summer behaviors is wanted: only the
    night cross-ventilation (time- or temperature-triggered), or also a daytime
    mode (for example keeping balanced operation at a limited airflow when
    outdoor air is warmer than indoors)?
  - Is the wish a full automatic controller, or first a recommendation/hint
    ("night cooling is sensible now")?
  - Which temperature sensors exist in the user's installation (units with
    indoor/outdoor sensors, or external Home Assistant sensors)?
  - What are the hard limits (minimum airflow, maximum noise, night schedule,
    open windows, humidity)?
  - Do the bypass registers (`41050`/`41051`) matter for the installed models?

### 12. Estimated electrical power per airflow level (datasheet or own measurements)

- **Priority:** `P4` · **Effort:** `M` · **Risk:** `Low` · **Status:** open, idea (user question 2026-12-27) *(formerly `TODO-29`)*
- **Finding:**
  - User idea: measure the unit's power consumption manually at several airflow
    levels and expose it as an estimate, or use datasheet values if they exist;
    first for the measured models, perhaps coarsely for all (do the few sensors
    matter for the consumption?).
  - Today the integration exposes only **thermal** estimates (heat recovery and
    heat loss power/energy from temperatures and airflow, `thermal_energy.py`,
    `docs/CONTROLS.md`, disabled by default) and **no electrical power**; the
    units report no consumption over Modbus (no register for it is known in
    `MELTEM.md`/`reference`).
  - Datasheet data already collected in `docs/dev/reference/models.md`
    (sources: Meltem datasheets; "free-blowing" conditions):
    - Power consumption: `M-WRG-II P` 4.6–52.4 W, `M-WRG-II E` 4.5–51.2 W,
      `M-WRG-S` 2.5–37 W over the airflow range (10–100 m³/h, S: 15–97 m³/h).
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
    heat-exchanger family, not per sensor variant (see the note above the table
    in `models.md`). Expected effect is a fraction of a watt, but that is an
    assumption, not a measurement, and constant standby-like draw matters in a
    continuous-operation 24/7 device (0.8 W is about 7 kWh per year).
  - No power measurement exists in the repository (no HW item for it).
- **Assessment (score `B-`):**
  - Pros: the Home Assistant Energy dashboard could show an approximate
    ventilation consumption; useful for running-cost and efficiency comparisons
    (also against the heat-recovery estimate); datasheet endpoints and an own
    measurement series (smart plug per unit at several levels) are cheap to
    obtain; a coarse model for all units would already be useful.
  - Cons / risks: the estimate is an approximation and may look more accurate
    than it is; real consumption depends on the installation (duct resistance,
    filter loading, extract vs. supply, unbalanced settings) and varies between
    units; a per-level table needs the real airflow/level mapping, which lags and
    does not always follow targets (`HW-16`,
    [UX-04](TECHNICAL_DEBT.md#ux-04--confusing-target-vs-measured-airflow-display-in-the-room-card));
    an "estimated" energy sensor that integrates the model over time accumulates
    error and needs clear labeling as a model; many units share one gateway and
    the unit family differs (`II P/E`, `S`, others have no datasheet values at
    hand); it adds a new sensor class and maintenance for tables.
  - Related: heat-recovery sensors (`thermal_energy.py`), `#3` (demand control),
    `#11` (automation goals), `HW-16` (airflow behavior).
- **Open questions:**
  - Which models are in the user's installation, and can a smart plug per unit
    be used for a measurement series?
  - At which airflow levels (and with which duct/filter state) should it be
    measured: all quick-select keys, or a grid?
  - Is an estimate per unit (and total) wanted as a normal sensor (Energy
    dashboard capable) or only as a diagnostic value?
  - Should sensor variants and unbalanced operation be modeled, or ignored?

### 13. Subtle donation/support links in the dashboard (as in kraut-control)

- **Priority:** `P4` · **Effort:** `S` · **Risk:** `Low` · **Status:** open, idea (user wish 2026-12-27) *(formerly `TODO-30`)*
- **Finding:**
  - User wish: add subtle donation links in meltem-ha, like in kraut-control.
  - Current state in meltem-ha: `.github/FUNDING.yml` (GitHub Sponsors and Ko-fi,
    user `manndreas`, the same as kraut-control) and a closing sentence in
    `README.md` ("Optional development support: GitHub Sponsors · Ko-fi") exist.
    There is **no link inside the Home Assistant UI** (`frontend/src` has no
    sponsor/Ko-fi/footer text).
  - How kraut-control does it: only the **Field Guide card** has a footer
    (`cards/field_guide/field-guide-card.ts` ~L766: `kc-card-footer card-footer`
    with the translated sentence "KrautControl is free & open source · Support
    development:" and two external links, GitHub Sponsors and Ko-fi, built with
    the shared `renderExternalLink` helper; texts `footer_prefix`,
    `footer_sponsors`, `footer_kofi` in `locale/field_guide/{en,de}.json`; link
    color is the muted secondary color and only turns accent on hover). Other
    cards have no support links. README and `FUNDING.yml` carry the same links
    there. (See also `kraut-control` `UX-22`: the external link icon in that
    footer is not aligned with the text.)
  - meltem-ha has no equivalent of a guide card; the cards are `room`, `house`,
    `hrv`, `climate_chart`, `climate_matrix`, `cross_vent`, `filters`,
    `system_health`, `unit_settings` plus a dashboard strategy (`strategy.ts`).
    Shared card chrome sits in `cards/chrome.ts` and `styles/`. Where such a
    footer would live (one card, the dashboard strategy, or the integration's
    config/system page) is not obvious.
- **Assessment (score `C`):**
  - Pros: low effort; gives interested users a visible, optional way to support
    the project; consistent with kraut-control and with the existing
    `FUNDING.yml` and README line.
  - Cons / risks: in a utility dashboard every extra line competes with
    controls; must stay clearly optional and non-intrusive (no popups, no
    repeated nudges), also on small mobile screens; a footer on several cards is
    repetitive, so placement matters; Home Assistant/HACS reviewers and users may
    react to promotional elements in an integration UI (a strictly small, static,
    non-tracking link is the norm, but it is a judgment call); texts need
    translations (en/de) and the external-link handling (new tab, `rel`, aria
    label suffix) as in kraut-control; marketplace/README exclude markers
    (`kraut-control` idea `#7` note) may apply to the README line.
  - Related: kraut-control `UX-22`.
- **Open questions:**
  - Where should it appear: one specific card (e.g. system health or unit
    settings), the dashboard strategy footer, or only in docs?
  - Same wording and the same two links as in kraut-control, or a
    Meltem-specific sentence?
  - Should it be hideable (e.g. an option or a card config flag)?

### 14. Own schedules and CO2/RH automations in the integration (independent of the app)

- **Priority:** `P4` · **Effort:** `L` · **Risk:** `High` · **Status:** open, idea (user question 2026-12-27; nothing designed) *(formerly `TODO-34`)*
- **Finding:**
  - User question: does it make sense for the integration to offer **its own
    schedules** and **CO2/RH automations**, independent of the Meltem app?
  - Today the integration has no control logic of its own: it only writes what
    the user or an external Home Assistant automation requests (`set_airflow`,
    `set_cross_ventilation`, presets). It has no schedule feature (see
    [TD-07](TECHNICAL_DEBT.md#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status)
    for the state of the device-side weekly schedule: registers known and
    execution confirmed on one unit, but editing is not exposed).
  - Related, already recorded: `#3` /
    [plans/external-sensor-demand-control.md](plans/external-sensor-demand-control.md)
    (CO2/RH/temperature-driven airflow for base units from external HA sensors,
    absolute-humidity gating via `environment.py`), `#11` (cooling /
    heat-retention automation), `#10` (cross-ventilation scenarios, no
    duration/automatic return), `docs/AUTOMATION_EXAMPLES.md` (user-built
    examples such as summer night cross-ventilation).
  - Device side (`reference/models.md`): only `-F` / `-FC` variants have built-in
    humidity / CO2 / automatic control; base `M-WRG-S` / `M-WRG-II` do not. The
    data sheets list an adjustable time program only for some operating variants
    (see the feature tables there). The sensor-control sub-modes are written
    through `41120` and documented, but none of the test units was ever seen in
    sensor control (`MELTEM.md`, "Status values without hardware evidence").
  - Home Assistant itself already provides schedules (Schedule helper, time
    triggers), automations, blueprints and PID/threshold helpers; the
    integration's own contribution would be device knowledge (frost protection,
    balance, unit capabilities) that a generic automation does not have.
  - Gateway constraints that apply to any autonomous writer: `HW-2` (writes block
    for seconds), `HW-8` (interrupted writes leave staged registers), `HW-16`
    (airflow does not follow small targets, no write confirmation), 868.3 MHz
    duty-cycle pacing. A control loop that writes periodically would load this
    bus and can collide with app/user writes.
- **Assessment (score `C`):**
  - Pros: the main value is for base units without sensors (the majority of
    installs), which cannot do demand control at all; schedules and sensor logic
    without the cloud app match the integration's local-only positioning;
    device-aware guards (frost protection, balance, rate limiting) are hard to
    get right in user YAML; results are visible in the dashboard and diagnostics.
  - Cons: HA already offers the generic building blocks, and a bespoke scheduler
    or control loop duplicates them and brings its own UX (editor, time zones,
    weekday semantics, conflicts with the device's own schedule and the app);
    maintenance and safety burden (a bug writes to ventilation hardware
    continuously); gateway writes are slow and unconfirmed; the control logic
    could not be validated on sensor variants (`-F` / `-FC`); the integration
    would change from "bridge" to "controller", with expectations about
    reliability (what happens when HA restarts or the gateway is unreachable).
  - Split by sub-topic: **own schedules** are the weaker case (HA Schedule helper
    plus an automation covers it, and the device's own schedule is the more
    robust option if it becomes writable,
    [TD-07](TECHNICAL_DEBT.md#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status));
    **CO2/RH demand control** from external sensors is the stronger case, but
    already recorded as `#3` and is only worth doing if it stays optional and
    conservative.
  - Effort is large (control loop, options flow, UI, tests, hardware validation);
    risk medium to high (continuous hardware writes, user expectations).
- **Open questions:**
  - Is the target "convenience feature inside the integration" or "documented
    blueprints/examples on top of the existing services"? (decision for the user)
  - Should a controller exist at all inside the integration, or stay in HA
    automations?
  - Which persona is served: users with base units, or also `-F` / `-FC` owners
    whose units already control themselves?
  - If a controller exists: what is the behaviour on HA restart, gateway outage,
    and parallel app use? (to be thought through before any design)

### 15. Align the dashboard look more closely with Home Assistant (applies to both repos)

- **Priority:** `P3` · **Effort:** `M`–`L` · **Risk:** `Medium` · **Status:** open, idea (user wish 2026-12-27; no comparison with native HA cards made yet) *(formerly `TODO-35`)*
- **Finding:**
  - User wish (both repos): the dashboards should lean more on the look of Home
    Assistant itself, e.g. hover states, paddings/margins, text and icon sizes,
    and many other adjustment points. The same entry exists in kraut-control
    (`IDEAS.md #53`, with the full analysis).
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
    - 407 color literals (partly fallbacks inside `var(--x, #fff)`, not
      separated).
    - Not verified which `--ha-space-*` / `--ha-border-radius-*` variables the
      targeted HA frontend provides.
  - Related: [TD-06](TECHNICAL_DEBT.md#td-06--holistic-dashboard-ux-review)
    (holistic dashboard UX review), `#5` (settings tab).
- **Assessment (score `B`):**
  - Pros: cards feel native next to other HA cards; better behavior with
    third-party themes; same token structure in both repos makes a shared change
    tractable; natural to combine with the dashboard UX review
    ([TD-06](TECHNICAL_DEBT.md#td-06--holistic-dashboard-ux-review)).
  - Cons / risks: touches every card and hundreds of rules, so layout regressions
    are likely; "like HA" is a moving target between HA releases and needs a
    reference surface; deliberate deviations exist (12px text floor, custom
    airflow slider, climate chart, house graphic have no HA equivalent); sizes
    tied to HA variables depend on the user's HA font-size setting; pixel-pinned
    screenshots/tests need regenerating. Effort medium to large, risk medium.
- **Open questions:**
  - Which HA surface is the reference (default dashboard cards, tile card, HA
    settings pages, more-info dialog)?
  - Is the 12px readability floor more important than matching HA sizes?
  - Which aspects bother you most (hover, spacing, sizes, other)? Concrete
    examples would help scoping.
  - One cross-repo effort, or card by card within
    [TD-06](TECHNICAL_DEBT.md#td-06--holistic-dashboard-ux-review)?
