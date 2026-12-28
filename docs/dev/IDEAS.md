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

- **IDs are permanent and monotonic** (`#1..#35`; *next free ID: `#36`*) so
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
| **P1** | **#15** | Frontend / UX | Material 3 design refresh that fits Home Assistant (absorbs `UX-07`–`UX-12`; applies to both repos) | `L` | `Medium` | ex `TODO-35`; plan in `plans/ui-redesign-material3.md`; kraut-control `#53` |
| **P2** | **#16** | House / Cross-vent | Start saved cross-ventilation favorites from the "Gesamtlüftung" card ("Alle Geräte" area) | `S`–`M` / `M` | `Low`–`Medium` | Stage 1 frontend-only (per browser); Stage 2 server-side favorites; links `#10` (4), `#15` |
| **P2** | **#19** | Automation / Docs | Ship Home Assistant automation blueprints (bathroom humidity boost, away mode, filter/fault notifications, window open → room off) | `S`–`M` | `Low` | proposal 2026-12-28; uses existing services/triggers; low-risk stepping stone before `#14` / `#3` |
| **P2** | **#27** | Support / DX | "Report a problem" button: prefilled GitHub issue with versions and a redacted diagnostics summary | `S` | `Low` | cross-repo; kraut-control `#63` |
| **P2** | **#30** | Building physics | DIN 1946-6 ventilation concept check: moisture protection / reduced / nominal / intensive airflow for the dwelling, coverage of the current total, air change rate per room, hint when ventilation stays below moisture protection | `S`–`M` | `Low` | advisory, read-only; formulas to be verified against the standard; planner values may be entered instead |
| **P2** | **#33** | Diagnostics | Per-unit self-test: step through `Low`/`Medium`/`High`, check that measured airflow follows within tolerance, report, restore the previous state | `M` | `Medium` | opt-in, sequential, write pacing (`HW-2`, `HW-16`); helps `TD-16`; kraut-control `#71` |
| **P2** | **#35** | Safety / Fire | Smoke detector coupling: a bound HA smoke/heat detector switches all units off (latched, with notification) | `S`–`M` | `Medium` | proposal 2026-12-28; hardware input `O/EGG-AUS` exists but is optional and not Modbus-visible; links `#10` (fireplace guard); kraut-control `#66` |
| **P3** | **#17** | Maintenance | Half-year filter check reminder (DIN 1946-6: change every 6 months, at the latest after 1 year) | `S`–`M` | `Low` | derived from `41027`, no Modbus traffic; Meltem documents no filter *cleaning* |
| **P3** | **#18** | Docs / UX | Bring small, helpful facts from the official Meltem documentation into the integration (e.g. filter change info) | `S`–`M` (open) | `Low` | idea only, not analyzed; related `#17`, `reference/` |
| **P3** | **#20** | Frontend / HA fit | Tile card features: quick controls (presets, airflow) inside HA's native tile card | `M` | `Low` | proposal 2026-12-28; fits `#15` ("fit perfectly into HA") |
| **P3** | **#21** | Climate / Health | Dew point and mold risk per room from extract-air temperature and humidity (`-F`/`-FC` units) | `S`–`M` | `Low` | proposal 2026-12-28; read-only, derived; optional ventilation hint |
| **P3** | **#23** | Scenes | Away mode with snapshot/restore of all units | `M` | `Medium` | proposal 2026-12-28; check `scene.create` snapshots first; overlaps `#10` |
| **P3** | **#25** | Ecosystem | Exposure check for HomeKit Bridge, Google/Alexa (Nabu Casa) and Matter bridges | `S` | `Low` | proposal 2026-12-28; review task, may yield entity tweaks or docs |
| **P3** | **#26** | Frontend / Cross-repo | Shared design tokens and primitives after the redesign (shared package or synced copies with a parity check) | `L` | `Medium` | decide in joint `#15` phases 0–3; kraut-control `#62` |
| **P3** | **#28** | Frontend / UX | "What's new" hint after updates (dismissible changelog highlights in the dashboard) | `S`–`M` | `Low` | cross-repo; kraut-control `#64` |
| **P3** | **#29** | Docs | User documentation website (e.g. MkDocs Material on GitHub Pages, bilingual, search) built from `docs/` | `M` | `Low` | cross-repo; kraut-control `#65` |
| **P3** | **#32** | Energy / Reports | Heating cost savings in € (recovered heat × heating price, heat pump COP, minus fan power from `#12`) plus a monthly/annual ventilation report | `S`–`M` | `Low` | builds on `heat_recovery_energy`; net savings need `#12` |
| **P3** | **#34** | Maintenance | Maintenance history: detect filter changes from the `41027` countdown reset, store date per unit (optional article number), show "last changed" and history | `S` | `Low` | no extra Modbus traffic; complements `#17`; kraut-control `#72` |
| **P3** | **#10** | Cross-vent | Cross-ventilation scenarios, guards, and recommendations (fireplace guard, timed scenes, entities, energy preview) | `M`–`L` | `Medium`–`High` | ex `TODO-23`; includes `#9` |
| **P3** | **#5** | Dashboard / UX | Dedicated "Settings" dashboard view for dashboard and device settings | `M` | `Low`–`Medium` | ex `TODO-12`; define concrete scope first |
| **P4** | **#1** | Diagnostics | Raw register diagnostics (`async_read_raw()`) | `S`–`M` | `Medium` | ex `TODO-5`; must exclude gateway `41030..41098` |
| **P4** | **#2** | Discovery | Discover RTU-over-TCP bridges via mDNS (`_modbus._tcp`) | `S`–`M` | `Low`–`Medium` | ex `TODO-7`; verify HA mDNS reliability |
| **P4** | **#9** | Cross-vent | Floor/zone awareness for cross-ventilation | `M` | `Low`–`Medium` | ex `TODO-22`; could reuse HA floor/area registries |
| **P4** | **#12** | Energy | Estimated electrical power per airflow level (datasheet or own measurements) | `M` | `Low` | ex `TODO-29`; clearly label as model; depends on `HW-16` |
| **P4** | **#3** | Automation | External sensor coupling and demand control for base units | `L` | `High` | ex `TODO-9`; design plan in `plans/external-sensor-demand-control.md` |
| **P4** | **#11** | Automation | Cooling and heat-retention automation ("Kühl-Automatik" / "Wärme-Automatik") | `L` | `High` | ex `TODO-28`; overlaps `#3`, `#10`; gateway write limits (`HW-16`) |
| **P4** | **#14** | Automation | Own schedules and CO2/RH automations in the integration (independent of the app) | `L` | `High` | ex `TODO-34`; overlaps `#3`, `TD-07`; bridge vs. controller decision |
| **P4** | **#22** | Voice | Assist voice control for presets, intensive and cross-ventilation | `S`–`M` | `Low` | proposal 2026-12-28; built-in fan intents cover speed only |
| **P4** | **#24** | Architecture | Support more than one gateway (drop `single_config_entry`) | `L` | `High` | proposal 2026-12-28; only for large installations; touches config flow, services, frontend panel |
| **P4** | **#31** | Acoustics | Estimated sound level per airflow from datasheet values, shown at the custom-value slider and usable as a cap for quiet scenes (`#10`) | `S` | `Low` | datasheet range 11.6–48 dB(A) in `reference/models.md`; estimate only |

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
  integration can know. Related: the shipped architectural house airflow
  graphic (floors would add layers) and `#3` (demand control).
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
     YAML. *(Server-side favorites from `#16` Stage 2 would be the natural data
     source.)*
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
      imbalance is large; extends the architectural house airflow graphic.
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
    (or from the room data in the unit). Whole-house temperature charting is
    already implemented in `meltem-climate-chart-card`.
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
  - Related: `#3` (demand control), `#9`/`#10`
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
    target-to-measured airflow relationship);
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

- **Priority:** `P1` · **Effort:** `L` · **Risk:** `Medium` · **Status:** prepared, design plan in [plans/ui-redesign-material3.md](plans/ui-redesign-material3.md); next step Phase 0/1 (reference screenshots + interactive prototype) *(formerly `TODO-35`)*
- **Update 2026-12-28 (user request, Material 3 redesign):**
  - Scope widened to a general design update: fewer borders, tonal surfaces,
    modern Material 3 / HA tile-card look that still blends in seamlessly with
    HA. Six inspiration mockups and an SVG template for the house graphic are
    stored in [plans/ui-redesign/](plans/ui-redesign/).
  - Process: baseline + native HA references → interactive prototype with
    switchable variants (`V1`–`V10`) → joint review → exact style guide/token
    update → foundation slice (tokens, primitives, slider, motion) → parallel
    per-card agents → parallel review by angle (visual, a11y/RTL, regression,
    HA-native feel).
  - Combined items (rated in the plan): `D1` tonal surfaces · `D2` room header
    (icon badge, bigger fan icon, chevron next to the name) · `D3` no numbers
    after the sliders · `D4` slider handle redesign · `D5` link toggle in place
    of the bracket · `D6` house-with-arrow supply/extract icons · `D7` fan
    animation ramps (Web Animations API instead of phase-jumping CSS duration
    buckets) · `D8` house-graphic redesign from the template · `D9` house
    custom panel with two sliders · `D10` full-width presets · `D11` chart
    legend chips · `D12` theme hooks. Assessment of the Gemini review (PDF):
    mostly accepted; "one combined slider when coupled" rejected (layout
    shift).
  - Absorbs the verified defects `UX-07`–`UX-12` in
    [TECHNICAL_DEBT.md](./TECHNICAL_DEBT.md); recommendation: do not fix them
    separately beforehand.
  - Overall assessment: high benefit (visible quality, HA-native feel, clears
    the open UX list), `L` effort, medium risk (every card, slider used
    everywhere, contrast tokens, screenshots/snapshots). `meltem-ha` is the
    pilot; port the tokens to kraut-control (`#53`) afterwards.
- **Finding (2026-12-27):**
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
  - Related: `#5` (settings tab).
- **Assessment (score `B`):**
  - Pros: cards feel native next to other HA cards; better behavior with
    third-party themes; same token structure in both repos makes a shared change
    tractable.
  - Cons / risks: touches every card and hundreds of rules, so layout regressions
    are likely; "like HA" is a moving target between HA releases and needs a
    reference surface; deliberate deviations exist (12px text floor, custom
    airflow slider, climate chart, house graphic have no HA equivalent); sizes
    tied to HA variables depend on the user's HA font-size setting; pixel-pinned
    screenshots/tests need regenerating. Effort medium to large, risk medium.
- **Open questions:**
  - Which HA surface is the reference? *(2026-12-28: tile card, entities card,
    more-info dialog, and settings page, captured in Phase 0 of the plan)*
  - Is the 12px readability floor more important than matching HA sizes?
    *(plan `V6`; recommendation: keep the floor)*
  - Which aspects bother you most? *(2026-12-28: answered by the mockups and
    the `D`/`UX` items in the plan)*
  - One cross-repo effort, or card by card? *(2026-12-28: `meltem-ha` first as
    pilot, foundation slice then card by card; kraut-control afterwards)*

### 16. Start saved cross-ventilation favorites from the "Gesamtlüftung" card

- **Priority:** `P2` · **Effort:** Stage 1 `S`–`M`, Stage 2 `M` · **Risk:** `Low`–`Medium` · **Status:** open (user wish 2026-12-28)
- **Wish:**
  - Saved cross-ventilation favorites should be available on the house card
    (`meltem-house-control-card`), somewhere in the "Alle Geräte" area, so a
    favorite scene can be started without opening the cross-ventilation
    subview.
- **Finding (code, 2026-12-28):**
  - Favorites are **browser-local only**: `localStorage` key
    `meltem_cross_vent_favorites_v1:<entry_id>`, max. 5, shape
    `{id, name, supply_units, extract_units, airflow, balance_airflow}` with
    unit **keys** (`cross-vent-logic.ts` `createLocalFavorite()`,
    `cross-vent-favorites.ts`, `docs/DASHBOARD.md`).
  - In the studio, a favorite only fills the draft (`_applyFavorite()`); the
    start goes through `computeCrossVentPlan()` (feasibility, clamp to the
    max. feasible airflow) and then `meltem_ventilation.set_cross_ventilation`
    with `device_id` lists. Missing units only produce a warning toast.
  - The house payload (`HouseOverviewPayload`) already has `entry_id` and
    per-unit `key`, `device_id`, `max_airflow`, and `available`, so it can find
    the same storage key and resolve the units. However, the plan math expects
    `CrossVentilationUnitPayload`, so it needs an adapter or a shared pure
    helper.
  - YAML `presets` of the cross-vent card live in that card's configuration
    and are invisible to the house card.
- **Proposal:**
  - **Stage 1 (frontend-only, `S`–`M`):** move the favorite loading and plan
    helpers into a shared pure module (house chunk must not pull in the whole
    cross-vent card). In "Alle Geräte", show the favorites only if there are
    any: a compact row of chips (`mdi:star-outline` + name) or a split button
    on the existing "Querlüftung ›" link (main part opens the studio, menu
    lists the favorites). One tap starts the favorite immediately with a toast
    "sent" (honest write feedback); the existing active banner offers the
    return to balanced. If a favorite cannot start cleanly (missing/offline
    units, frost, airflow above the feasible max.), do not start it partially;
    open the studio with the favorite applied instead (deep link with the
    favorite id). Cross-tab sync via the `storage` event like the studio.
  - **Stage 2 (server-side favorites, `M`):** store favorites per config entry
    in a HA `Store` (WS list/save/delete, `ws_types` contract, one-time
    migration of existing `localStorage` favorites), so they are available on
    every device (wall tablet, phone) and can later become entities/actions by
    name (`#10` item 4) or timed scenes (`#10` item 3).
- **Assessment (score `B+`):**
  - Pros: high everyday value (one tap instead of subview + apply + start),
    reuses the existing service and plan logic, no new Modbus paths, fits the
    house card's "Alle Geräte" role.
  - Cons / risks: with Stage 1 alone, favorites saved on the desktop are
    missing on the wall tablet or phone. That is the biggest limitation and
    can surprise users, so the UI should say "saved in this browser".
    One-tap start of an unbalanced scene without the studio's distribution
    preview; with `balance_airflow: false` the house can end up in
    under/overpressure (fireplace, cf. `#10` item 2). Space in "Alle Geräte" is
    tight (5 favorites + presets + "Eigener Wert" + "Alle aus") and should be
    designed together with `#15` (`UX-11`, plan `D9`/`V9`). Bundle and chunk
    boundaries must stay clean (Lit-free shared logic).
  - Recommendation: if `#10` item 4 (entities) is planned within the
    foreseeable future, go straight to Stage 2 so favorites are not tied to
    the browser. Otherwise Stage 1 as a quick win with a clear hint.
- **Open questions:**
  - Chip row or split-button menu? (Decide in the `#15` prototype.)
  - Should the YAML card presets also show up on the house card (via the
    dashboard builder), or only user favorites?
  - Start immediately, or with a short confirmation for unbalanced favorites
    (`balance_airflow: false`)?

### 17. Half-year filter check reminder

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (user wish 2026-12-28)
- **Wish:**
  - A reminder for filter cleaning. Question: don't the official documents say
    the filter should be cleaned every few months before it is replaced after
    a year?
- **Finding (manufacturer documents, [reference/maintenance.md](reference/maintenance.md)):**
  - **No cleaning interval is documented for the filters.** Meltem
    (`MB-II` 6.3, `WA-II` 4.1, `WA-S` 4.1) recommends *changing* them:
    **DIN 1946-6 recommends a change every six months**; for hygiene reasons
    change outdoor and extract filters **after one year at the latest, ideally
    before the heating season**; every six months with heavy air pollution
    (traffic, industry, dust); always change both filters together.
  - The yearly maintenance plan A (user) cleans cover, filter cover, filter
    ring, filter base, grilles, and the outdoor air pipe, and **replaces** both
    filters. It does not clean the filters themselves. The memory of "clean
    every few months" probably comes from the six-month recommendation or from
    other HRV manufacturers that allow vacuuming coarse filters.
  - Vacuuming or washing the fine filter (`M-WRG-II FA`, ISO ePM1 / F7) is not
    intended and can damage the filter medium; the filters are disposable.
    So the reminder should say **"check / change"**, not "clean".
  - The integration already exposes `filter_change_due` (`41017`, one year of
    runtime) and `days_until_filter_change` (`41027`, countdown), the
    filter maintenance card, and a `filter_change_due` trigger/condition. There
    is no interim reminder.
- **Proposal:**
  - Derive a **"filter check recommended"** state purely from `41027`: active
    once the remaining days fall to or below half the interval (about
    182 days), until the next filter reset (countdown jumps back up). No extra
    Modbus reads or writes, no own timer.
  - Surface it as (a) a hint in the filter maintenance card / room alert
    ("half-time: check filters, change them if heavily soiled (DIN 1946-6)"),
    (b) a binary sensor `filter_check_recommended` (diagnostic, disabled by
    default), and (c) optionally a `filter_check_recommended` trigger, analogous
    to `filter_change_due`, for notification automations.
  - Option in the options flow: off / six months (default) / custom lead time.
    Optional bonus: a "change before the heating season" hint (e.g. in
    September when the change would otherwise fall into winter), matching
    the manufacturer recommendation.
  - Acknowledgement: either a button "filter checked" (stored per filter cycle)
    or simply an alert that is visible only for a limited time (e.g. 14 days),
    so it does not nag for six months.
- **Assessment (score `B`):**
  - Pros: covers a real manufacturer/DIN recommendation that the device itself
    does not signal, helps with hygiene and efficiency (soiled filters raise
    fan power and frost-protection activations), low risk (derived, read-only),
    small effort.
  - Cons / risks: an extra alert can be seen as nagging (hence opt-out and
    time limit); `41027` behavior is only known for "one year of runtime".
    `M-WRG-S` / `M-WRG-K` up to build 05/2017 monitor soiling instead of
    runtime, so hide the feature there or base it on the date. The countdown
    counts runtime days, not calendar days (half time ≠ exactly 6 calendar
    months if the unit was off). "Acknowledged" needs persistent state
    (`RestoreEntity` / `Store`).
- **Open questions:**
  - Time-limited alert or acknowledge button?
  - Add the "before the heating season" hint as well?
  - Default on or off?

### 18. Bring small facts from the official documentation into the integration

- **Priority:** `P3` · **Effort:** `S`–`M` (open) · **Risk:** `Low` · **Status:** idea only, **not analyzed yet** (user wish 2026-12-28; explicitly recorded without evaluation)
- **Wish:**
  - Use selected information from the official Meltem documentation inside
    the integration to support users or as a basis for new features. Not a
    rebuild of the manual, but small things such as the filter change
    information (intervals, filter types/article numbers, "always change both
    filters").
  - Collect further candidates ("what else comes to mind?").
- **Starting points (not evaluated):**
  - The manufacturer facts are already collected in
    [reference/](reference/README.md) (e.g. `maintenance.md`, `functions.md`,
    `models.md`, `device-parameters.md`).
  - Related: `#17` (half-year filter check reminder).
- **Next step:**
  - Collect candidates from `reference/` and decide where they fit (tooltips,
    filter card, repairs, entity descriptions, docs), then rate them.

### 19. Ship Home Assistant automation blueprints

- **Priority:** `P2` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Ship a few ready-made blueprints (`blueprints/automation/meltem_ventilation/`,
    importable via "My Home Assistant" links from the README) on top of the
    existing services, triggers, and conditions:
    - **Bathroom humidity boost:** humidity rise or threshold (unit sensor or
      any external HA sensor) → higher level or intensive for N minutes →
      back to the previous mode.
    - **Away / vacation:** person/zone or input_boolean → all units `Low`
      (or off) → restore on return (simple variant of `#23`).
    - **Notifications:** filter change due, unit offline/silent, error status
      → notify service of choice.
    - **Window open → room off:** window/door contact → room unit off after a
      delay, restore when closed.
- **Assessment (score `A-`):**
  - Pros: high user value for little code; no new autonomous logic inside the
    integration (the user owns the automation); covers the most common
    requests and serves as a low-risk stepping stone before `#14` / `#3`;
    good documentation material.
  - Cons / risks: blueprints are public API (input names must stay stable);
    each needs a short test (blueprint schema validation in CI); write
    bursts on the radio link if users combine many automations (document
    sensible delays, `HW-2`).
- **Open questions:**
  - Which three to start with?
  - Repository location and validation (`hass --script check_config` or a
    schema test)?

### 20. Tile card features for Meltem units

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Register custom tile card features (`window.customCardFeatures`) so users
    can control a unit directly from HA's native tile card: quick-mode chips
    (`Low`/`Medium`/`High`/`Intensive`), a combined airflow slider, and
    possibly a balance indicator.
  - Users who prefer their own HA dashboards get Meltem controls without the
    custom cards.
- **Assessment (score `B`):**
  - Pros: strongest possible "fits perfectly into Home Assistant" signal
    (goal of `#15`); reuses the existing frontend services and write
    confirmation; small surface.
  - Cons / risks: the tile-feature API is a frontend contract that changed
    between HA releases (watch `TD-12`); another bundle entry point; must
    respect the same write-confirmation and deviation feedback as the cards.
- **Next step:** decide during the `#15` design phase whether tile features
  are part of the redesign scope.

### 21. Dew point and mold risk per room

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Derive the dew point (and absolute humidity) from extract-air temperature
    and relative humidity on humidity-equipped units (`-F`, `-FC`,
    `O/VOC-AUL`), as read-only sensors.
  - Optional mold-risk indicator (e.g. sustained RH above about 70–80 % or a
    small dew point margin against an optional user-supplied surface/wall
    temperature sensor) with a hint such as "increase ventilation".
- **Assessment (score `B`):**
  - Pros: pure derivation without extra Modbus traffic; useful in bathrooms
    and bedrooms; good input for `#19` (humidity boost) and `#11`.
  - Cons / risks: extract-air values approximate the room air only while the
    unit runs; real mold risk depends on the coldest surface, which the unit
    does not measure (label clearly as an estimate); avoid alarmist wording.
- **Open questions:**
  - Sensors only, or also a card hint / repair issue?
  - Support an optional external surface temperature sensor?

### 22. Assist voice control for presets, intensive and cross-ventilation

- **Priority:** `P4` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Make sentences such as "Lüftung im Wohnzimmer auf hoch", "Intensivlüftung
    im Bad", or "Querlüftung starten" work with Home Assistant Assist.
  - The built-in fan intents cover on/off and speed percentage, but not
    Meltem quick modes, intensive, or cross-ventilation.
- **Assessment (score `B-`):**
  - Pros: natural control path for voice satellites; maps onto existing
    services.
  - Cons / risks: custom integrations cannot ship sentences to the default
    agent the same way core does; options are registered intents plus
    documented custom sentences (`config/custom_sentences/`), or sentence
    triggers in blueprints (`#19`). Needs a German and English sentence set.
- **Next step:** check the current mechanism for integration-provided
  intents/sentences, then decide between built-in support and documented
  examples.

### 23. Away mode with snapshot and restore of all units

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Medium` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - One action stores the current state of all units (mode, supply/extract
    targets, on/off), switches them to an away profile (e.g. all `Low`), and a
    second action restores the stored state.
- **Assessment (score `B-`):**
  - Pros: common real-world need (vacation, longer absence); restoring
    unbalanced custom values by hand is tedious.
  - Cons / risks: first check whether HA's `scene.create` with
    `snapshot_entities` already restores the directional fan and mode
    entities correctly (reproduce state); if yes, a blueprint (`#19`) or
    documentation may be enough. A built-in version needs persistent storage
    and burst-safe restore writes across all units (`HW-2`); overlaps the
    timed scenes in `#10`.
- **Next step:** test `scene.create` snapshot/restore on the mock gateway
  and on hardware before deciding on built-in support.

### 24. Support more than one gateway

- **Priority:** `P4` · **Effort:** `L` · **Risk:** `High` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Allow several config entries (one per `M-WRG-GW` / serial bus), e.g. for
    large houses, separate buildings, or installations beyond one gateway's
    radio range.
- **Assessment (score `C+`):**
  - Pros: removes an architectural limit early, before more code assumes a
    single entry.
  - Cons / risks: `single_config_entry: true` is assumed in several places
    (services resolving the entry, frontend panel, dashboard widgets, repairs,
    missing-sensor checks, unique IDs and identifiers); cross-ventilation and
    house totals would have to span gateways. Demand is unclear.
- **Next step:** wait for a real user request; until then, avoid adding new
  single-entry assumptions and note them where they exist.

### 25. Exposure check for HomeKit, Google, Alexa and Matter bridges

- **Priority:** `P3` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28; review task)
- **Idea:**
  - Check how the Meltem entities appear through HA's HomeKit Bridge,
    Google Assistant / Alexa (Nabu Casa or manual), and Matter bridges: room
    fan with modes vs. two directional fans, intensive, off, sensors.
- **Assessment (score `B`):**
  - Pros: many users control ventilation from phone or voice ecosystems; a
    short review can reveal confusing duplicates (supply and extract as two
    separate fans) or missing controls.
  - Cons / risks: results may require entity changes that affect existing
    users (keep compatibility) or just documentation ("expose these
    entities").
- **Next step:** expose one unit per ecosystem, document what appears, and
  derive concrete entity or documentation tweaks.

### 26. Shared design tokens and primitives after the redesign

- **Priority:** `P3` · **Effort:** `L` · **Risk:** `Medium` · **Status:** open (cross-repo proposal 2026-12-28; counterpart: kraut-control `#62`)
- **Idea:**
  - After (or during) the joint `#15` / kraut-control `#53` redesign, keep
    design tokens (colors, spacing, radii, typography, motion) and common
    primitives (chips, segmented buttons, sliders, chart frame, tooltips,
    section headers) in one place instead of building and maintaining them
    twice.
  - Options: (a) a small shared npm package consumed by both bundles, (b)
    synchronized copies with a CI parity check (similar to the existing
    `css_parity` tests), (c) shared tokens only, primitives per repo.
- **Assessment (score `B`):**
  - Pros: the redesign is done once; both integrations stay visually
    consistent; fixes (e.g. `UX-07` optical centering, `UX-09` slider ends)
    land in both.
  - Cons / risks: coupling of release cycles; versioning and publishing
    overhead for a package; repo-specific needs (house card, Field Guide) must
    not leak into the shared layer.
- **Next step:** decide the option in the joint redesign phases 0–3; start
  with tokens (low risk), then primitives.

### 27. "Report a problem" button with a prefilled GitHub issue

- **Priority:** `P2` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (cross-repo proposal 2026-12-28; counterpart: kraut-control `#63`)
- **Idea:**
  - A button (maintenance view, system/diagnostics card, or repairs) that
    opens a new GitHub issue with a prefilled template: integration version,
    HA version, installation type, connection type, unit models and firmware,
    read-health summary, and active repairs.
  - Points the user to the full diagnostics download for attaching.
- **Assessment (score `B+`):**
  - Pros: fewer round trips on issues (versions and setup are always
    included); small effort; reuses the diagnostics data.
  - Cons / risks: must never include personal or sensitive data in the URL
    (room names optional, no serial paths/hosts, no gateway cloud data); URL
    length limits (keep the summary short, attach diagnostics separately).
- **Open questions:** Where to place it? Include room names (opt-in)?

### 28. "What's new" hint after updates

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (cross-repo proposal 2026-12-28; counterpart: kraut-control `#64`)
- **Idea:**
  - After an update, show a small dismissible hint in the dashboard with the
    two or three user-facing highlights of the new version and a link to the
    full changelog. Remember the last seen version per user.
- **Assessment (score `B-`):**
  - Pros: new features (e.g. favorites, filter reminder) are actually
    noticed, especially with silent HACS updates.
  - Cons / risks: must not nag (one hint per version, easy to dismiss,
    option to disable); highlights need to be curated per release (part of
    the release checklist) and translated.
- **Open questions:** Per-user (frontend storage) or per-installation? Source
  of highlights: a short section in `CHANGELOG.md` or a separate file?

### 29. User documentation website

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low` · **Status:** open (cross-repo proposal 2026-12-28; counterpart: kraut-control `#65`)
- **Idea:**
  - Publish the user documentation (installation, configuration, dashboard,
    automations, FAQ, troubleshooting) as a website, e.g. MkDocs Material on
    GitHub Pages, built from the existing `docs/` in CI, German and English,
    with search and screenshots.
  - Same structure and look in both repos.
- **Assessment (score `B-`):**
  - Pros: easier to read and search than README and loose Markdown files;
    good entry point for new users and for links from the integration (help
    links, repairs, "Report a problem").
  - Cons / risks: extra build and link checks; docs must stay the single
    source (no duplicated content); internal developer docs stay out.
- **Next step:** inventory existing user docs, define a shared navigation,
  prototype with one repo.

### 30. DIN 1946-6 ventilation concept check

- **Priority:** `P2` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - The user enters the living area of the dwelling (and optionally the
    volume per room, or the planned values from their own ventilation
    concept). The integration derives the four DIN 1946-6 ventilation levels
    for the dwelling: moisture protection (Feuchteschutz), reduced, nominal,
    and intensive ventilation.
  - Show whether the current total supply/extract airflow covers moisture
    protection and nominal ventilation, the air change rate per room (when a
    volume is known), and a hint when the total stays below moisture
    protection for a longer time or all units are off for days (mold risk).
- **Assessment (score `A-`):**
  - Pros: core domain knowledge of the ventilation trade that no part of the
    integration covers yet; answers the common question "do I ventilate
    enough?"; read-only and advisory; clearly differentiates the
    integration from the app.
  - Cons / risks: DIN 1946-6 is a copyrighted standard (use the commonly
    published formulas and verify them, do not reproduce tables); decentral
    systems are often planned with infiltration and window ventilation, so the
    result must be worded as orientation, not as compliance proof; planner
    values should take precedence over computed ones.
- **Open questions:**
  - Where to enter area/volume (options flow, per-room subentry, dashboard
    settings `#5`)?
  - Card section on the house card, a repair issue, or both?

### 31. Estimated sound level per airflow

- **Priority:** `P4` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Use the datasheet sound pressure values (`reference/models.md`: about
    11.6–48 dB(A) depending on model and installation) to show an estimated
    sound level next to the airflow, e.g. at the custom-value slider
    ("≈ 25 dB(A)").
  - Optional: a dB(A) cap per room for quiet scenes (`#10`, item 9) instead of
    a raw airflow cap.
- **Assessment (score `B-`):**
  - Pros: helps choose bedroom airflow without trial and error; small effort.
  - Cons / risks: datasheet values are measured under lab conditions (10 m²
    reference room, installation type); real perception differs, so label as
    an estimate; interpolation between datasheet points needs care.

### 32. Heating cost savings in € and a ventilation report

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28)
- **Idea:**
  - Convert the existing `heat_recovery_energy` (kWh) into avoided heating
    cost: heating price (fixed value or price entity) by heating type (gas,
    oil, district heating, heat pump with COP), minus the estimated fan
    electricity (`#12`) for a net figure.
  - A monthly/annual report (card section and optional notification/export):
    running hours per level, average airflow, recovered heat, savings, filter
    status, faults.
- **Assessment (score `B`):**
  - Pros: makes the benefit of the system visible; most inputs already exist;
    fits the HA energy dashboard mindset.
  - Cons / risks: estimates on top of estimates (sensible heat model, COP,
    fan power), so show assumptions and avoid false precision; currency and
    price handling; net savings depend on `#12`.
- **Open questions:** Price entity or fixed value? Report as card, notification,
  or both?

### 33. Per-unit self-test

- **Priority:** `P2` · **Effort:** `M` · **Risk:** `Medium` · **Status:** open (proposal 2026-12-28; counterpart: kraut-control `#71`)
- **Idea:**
  - An opt-in button/service per unit (and "all units, one after another")
    that steps through `Low`, `Medium`, and `High`, waits for the airflow to
    settle, checks that the measured airflow (`41020`/`41021`) follows the
    target within a tolerance, and restores the previous state afterwards.
  - Result as a short report (per step: target, measured, deviation, verdict)
    in the dashboard and diagnostics.
- **Assessment (score `B+`):**
  - Pros: detects clogged filters, fan problems, radio/write issues, and
    regressions such as `TD-16` without the app; useful for installers and
    for support (attach the report to issues, `#27`).
  - Cons / risks: performs real writes over the radio link (pace them,
    `HW-2`), measured airflow lags and may not change for small steps
    (`HW-16`, so use large steps and settle times), must abort cleanly and
    restore state on errors, intensive and frost protection need special
    handling.
- **Next step:** define tolerances and settle times from existing
  measurements in `HARDWARE_BACKLOG.md`; prototype against the mock gateway.

### 34. Maintenance history

- **Priority:** `P3` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (proposal 2026-12-28; counterpart: kraut-control `#72`)
- **Idea:**
  - Detect filter changes from the reset of the `41027` countdown (jump back
    up) and store the date per unit; optionally let the user add the filter
    article number or a note.
  - Show "last changed on …" and a short history in the filter maintenance
    card; expose the last change date as a diagnostic sensor.
- **Assessment (score `B`):**
  - Pros: no extra Modbus traffic; complements the half-year reminder (`#17`)
    and the official change interval facts (`#18`).
  - Cons / risks: needs persistent storage (`Store`); resets that happen while
    HA is offline are only detected at the next read (date approximate);
    countdown semantics differ on old `M-WRG-S` units with soiling monitoring.

### 35. Smoke detector coupling (all units off on alarm)

- **Priority:** `P2` · **Effort:** `S`–`M` · **Risk:** `Medium` (house-wide writes, safety wording) · **Status:** open (proposal 2026-12-28; counterpart: kraut-control `#66`)
- **Idea:**
  - Optional binding of one or more HA smoke/heat detector entities
    (`binary_sensor` with device class `smoke`/`heat`, or a detector group).
    On alarm, the integration switches **all units off** (no supply air that
    feeds a fire, no extract or cross-ventilation that spreads smoke through
    the dwelling), keeps them off until the user acknowledges (latched), and
    raises a repair/notification. Optionally restore the previous state after
    acknowledgement.
  - Show the state clearly on the house card ("Rauchalarm: Lüftung gesperrt").
- **Current state:**
  - The `M-WRG-II` supports a hardware "device off" input for a smoke detector
    or window contact via the factory-fitted option `O/EGG-AUS`
    ([reference/functions.md](reference/functions.md)); remote-control
    parameters `133`/`134` configure it
    ([reference/device-parameters.md](reference/device-parameters.md)). It is
    an optional, wired, per-unit extra and none of these parameters is visible
    via Modbus, so most installations do not have it and the integration
    cannot see it.
  - Cross-ventilation ideas already contain a fireplace/flue guard (`#10`
    item 2), but nothing reacts to a fire or smoke alarm.
- **Assessment (score `B+`):**
  - Pros: switching ventilation off on a fire alarm is common fire-safety
    practice; many users already have wireless smoke detectors in HA; the
    action is simple (a sequenced "all off" via the existing write path) and
    errs on the safe side.
  - Cons / risks: it only works while HA and the gateway work, so it must be
    framed as an **additional** layer, never a substitute for the hardware
    input or building fire protection; the house-wide off is a write burst on
    the radio link (sequence it, confirm each unit, retry, `HW-2`); false
    alarms (steam, cooking) stop ventilation until acknowledged, so the
    acknowledgement must be easy; active cross-ventilation and automations
    (`#10`, `#14`, blueprints `#19`) must not restart units while latched.
- **Open questions:**
  - Latched until acknowledged, or auto-release after the alarm clears?
  - Also offer it as a blueprint (`#19`) first, before a built-in option?
  - Per floor/zone (`#9`) or always the whole dwelling?
