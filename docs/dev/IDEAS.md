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

- **IDs are permanent and monotonic** (`#1..#41`; *next free ID: `#42`*) so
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
| **P1** | **#36** | Protocol / Config | Full local device settings via `40911`/`40949` tag protocol (27 user tags: intensive flow/duration, keypad LOW/MED/HIGH & key 4, cross-air, standby, buzzer, interval/temp params, 2-sensor VOC; all configurable via HA entities + collapsible dashboard sections) | `L` | `Medium` | hardware-proven 2026-12-29 (`fw 2326` & `2584`); cloud-free app parity; strict user-tag allowlist; feeds `#5` (`ADR-6`) |
| **P2** | **#37** | Protocol / Schedule | Local app programs (`3/231` Interval, `2/224` Temp, `3/226` Summer-Night) & full weekly schedule CRUD (`41126` toggle + `49000..49017` `READ/ADD/EDIT/DELETE`) with HA entities + dashboard UI | `L` | `Medium` | hardware-proven 2026-12-29 on `M-WRG-II`; builds on `TD-11`; feeds `#5` (`ADR-6`) |
| **P2** | **#16** | House / Cross-vent | Cross-ventilation favorites: HA server-side `Store` sync across devices + YAML preset unification *(Stage 1 browser-local dropdown shipped)* | `M` | `Low`–`Medium` | Stage 1 shipped in Material 3 redesign; Stage 2 open; links `#10` (4) |
| **P2** | **#35** | Safety / Fire | Smoke detector coupling: a bound HA smoke/heat detector switches all units off (latched, with notification) | `S`–`M` | `Medium` | proposal 2026-12-28; hardware input `O/EGG-AUS` exists but is optional and not Modbus-visible; links `#10` (fireplace guard); kraut-control `#66` |
| **P3** | **#20** | Frontend / HA fit | Tile card features: quick controls (presets, airflow) inside HA's native tile card | `M` | `Low` | proposal 2026-12-28; deferred post-`TD-12`; `<mv-airflow-slider>` kept decoupled in M3 redesign |
| **P3** | **#23** | Scenes | Away mode with snapshot/restore of all units | `M` | `Medium` | proposal 2026-12-28; check `scene.create` snapshots first; overlaps `#10` |
| **P3** | **#25** | Ecosystem | Exposure check for HomeKit Bridge, Google/Alexa (Nabu Casa) and Matter bridges | `S` | `Low` | proposal 2026-12-28; review task, may yield entity tweaks or docs |
| **P3** | **#26** | Frontend / Cross-repo | Shared design tokens and primitives after the redesign (shared package or synced copies with a parity check) | `L` | `Medium` | meltem-ha M3 tokens/primitives shipped; decide before/during kraut-control `#53`; kraut-control `#62` |
| **P3** | **#28** | Frontend / UX | "What's new" hint after updates (dismissible changelog highlights in the dashboard) | `S`–`M` | `Low` | cross-repo; kraut-control `#64` |
| **P3** | **#29** | Docs | User documentation website (e.g. MkDocs Material on GitHub Pages, bilingual, search) built from `docs/` | `M` | `Low` | cross-repo; kraut-control `#65` |
| **P3** | **#32** | Energy / Reports | Heating cost savings in € (recovered heat × heating price, heat pump COP, minus fan power from `#12`) plus a monthly/annual ventilation report | `S`–`M` | `Low` | builds on `heat_recovery_energy`; net savings need `#12` |
| **P3** | **#10** | Cross-vent | Cross-ventilation scenarios, guards, and recommendations (fireplace guard, timed scenes, entities, energy preview) | `M`–`L` | `Medium`–`High` | ex `TODO-23`; includes `#9` |
| **P3** | **#5** | Dashboard / UX | Dedicated "Settings" dashboard view for dashboard and device settings | `M` | `Low`–`Medium` | ex `TODO-12`; [ADR-6](ADRS.md#adr-6-three-tab-and-two-subview-dashboard-architecture-and-deferred-settings-view): deferred until 2–3 dashboard-editable features ship |
| **P3** | **#38** | Protocol / Setup | Local unit pairing & unbinding via gateway Modbus registers (`430xx`/`43399`/`43900` on Airios `BRDG-02EM23` slave `1`) for 100% cloud-free commissioning | `M`–`L` | `High` | Phases 1 & 2 verified live 2026-12-30 (`43000..43003`, `43006`, `43900..43933` open; Meltem OEM `0x006B`; `43004`/`43005`/`43399` W-only `0x02`); next: passive app bind/unbind trace |
| **P3** | **#39** | Protocol / Diagnostics | Airios `BRDG-02EM23` telemetry & offline clock sync: gateway RF duty-cycle load (`42100..42105`), node RSSI (`40109`), UTC/DST clock (`41015..41022`), build dates (`40009`), `51xxx` status words, fault/RF stats (`40120..40131`, `40300..40307`), and accessory-intercept binding | `M` | `Low`–`Medium` | live-verified read-only 2026-12-30 on `M-WRG-GW` (`RF_LOAD 0.78%`, RSSI `-43..-70 dBm`, UTC/DST clock, OEM `0x006B`); clock sync directly strengthens cloud-free `#37` schedules |
| **P4** | **#40** | Gateway / Control | Gateway soft reboot & reset evaluation (`41107`: `12345` soft reset vs. `56789` factory reset) | `S` | `Medium`–`High` | sourced from `pyairios` (`BRDG-02EM23`); evaluate admin-only Soft-Reset button/service while deciding whether Factory Reset stays blocked |
| **P4** | **#41** | Gateway / Diagnostics | Read-only gateway cloud-binding & credential inspection (`41030..41098` on slave `1`) | `S` | `Medium`–`High` | evaluate opt-in admin-only read-only status or backup before a reset, with strict zero-leak guardrails (never in logs, entities, or diagnostics) |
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

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low`–`Medium` · **Status:** deferred ([ADR-6](ADRS.md#adr-6-three-tab-and-two-subview-dashboard-architecture-and-deferred-settings-view), 2026-12-28; re-evaluate once 2–3 concrete dashboard-editable features ship) *(formerly `TODO-12`)*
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
  - The generated dashboard has the views Overview, Climate (or History),
    System, the cross-ventilation subview, and one subview per room
    (`_overview_view`, `_climate_view`, `_maintenance_view`, `_room_subview`).
    System combines filter maintenance, system health, and the 24 h logbook.
  - Open work that would add more settings: full local device settings (`#36`),
    local app programs and weekly schedule parity (`#37`), external-sensor
    demand control (`#3`), and raw register diagnostics (`#1`). Note that `#36`
    and `#37` together satisfy the `ADR-6` re-evaluation trigger once they ship.
- **User idea:** a new dashboard tab for (yet to be defined) dashboard and
  device settings.
- **UX review verdict ([ADR-6](ADRS.md#adr-6-three-tab-and-two-subview-dashboard-architecture-and-deferred-settings-view), 2026-12-28 — deferred):**
  - Keep the 3-tab (`Overview`, `Climate` / `History`, `System`) + 2-subview
    (`Cross-ventilation`, `Room`) macro-architecture
    ([ADR-6](ADRS.md#adr-6-three-tab-and-two-subview-dashboard-architecture-and-deferred-settings-view),
    [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md)).
  - Integration options (`show_sidebar_dashboard`, `max_requests_per_second`,
    gateway/unit setup, rescans) stay in native HA flows; per-room control
    curves (`meltem-unit-settings-card`) remain next to live room telemetry and
    24 h history; base-unit installs would otherwise see an empty tab, and a
    4th top-level tab hurts `360 px` mobile tab ergonomics.
  - **Re-evaluation triggers** (revisit as a subview under `System`, not a 4th
    top-level tab): only once at least **2–3 concrete dashboard-editable
    features** ship — (a) server-side presets/favorites/away editor (`#16`
    Stage 2, `#23`), (b) safety guards & external sensor bindings (`#10`
    fireplace guard, `#35` smoke detector coupling, `#3` external demand
    control), (c) editable weekly schedules (`TD-07`), or (d) heating-cost
    inputs (`#32`; DIN 1946-6 building-physics options already live in the
    integration options flow).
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
  - kraut-control keeps hardware wiring in native HA flows (see kraut-control
    `ADRS.md`) and shows only a read-only overview in its Settings Hub
    (`IDEAS.md #40`).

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
     (see [#37](#37-local-app-programs-and-weekly-schedule-parity-41120--41126--490xx)).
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

### 16. Start saved cross-ventilation favorites from the "Gesamtlüftung" card

- **Priority:** `P2` · **Effort:** Stage 2 `M` *(Stage 1 shipped)* · **Risk:** `Low`–`Medium` · **Status:** **Stage 1 shipped (2026-12-28)**; Stage 2 open (server-side sync & YAML preset unification)
- **Shipped — Stage 1 (Material 3 dashboard redesign, 2026-12-28):**
  - Browser-local favorites (`localStorage` key
    `meltem_cross_vent_favorites_v1:<entry_id>`, max. 5 per config entry) are
    now directly launchable from the House card's `Cross-ventilation ▾` /
    `Querlüftung ▾` dropdown menu inside the 5-pill **All units** row (with
    per-favorite imbalance warning badges, a "saved in this browser" hint,
    studio fallback if blocked/incomplete, cross-tab `storage` sync, and a
    direct Studio link pill when 0 favorites exist).
- **Remaining — Stage 2 (server-side `Store` sync & YAML preset unification):**
  - **Limitation today:** Stage 1 favorites live only in browser `localStorage`,
    so favorites saved on a desktop are missing on a wall tablet or phone, and
    YAML `presets` configured on `meltem-cross-ventilation-card` remain
    separate and invisible to the house card and automations.
  - **Proposal:** Store favorites per config entry in a Home Assistant `Store`
    (WebSocket list/save/delete commands, typed `ws_types` contract, one-time
    migration of existing `localStorage` favorites) and unify them with YAML
    presets so wall tablets, phones, the House card dropdown, the Studio, and
    future entities/timed scenes (`#10` items 3 & 4) all share one source of
    truth.
- **Open questions (Stage 2):**
  - Should YAML card presets remain read-only overrides merged on top of
    server-side favorites, or be migrated into the HA `Store`?
  - Should unbalanced server-side favorites (`balance_airflow: false`) require
    a one-tap confirmation when launched from the House card dropdown?

### 20. Tile card features for Meltem units

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low` · **Status:** open, deferred post-`TD-12` (2026-12-28 redesign decision)
- **Idea:**
  - Register custom tile card features (`window.customCardFeatures`) so users
    can control a unit directly from HA's native tile card: quick-mode chips
    (`Low`/`Medium`/`High`/`Intensive`), a combined airflow slider, and
    possibly a balance indicator.
  - Users who prefer their own HA dashboards get Meltem controls without the
    custom cards.
- **Assessment (score `B`):**
  - Pros: strongest possible "fits perfectly into Home Assistant" signal;
    reuses the existing frontend services and write confirmation; small surface.
  - Cons / risks: the tile-feature API is a frontend contract that changed
    between HA releases (watch `TD-12`); another bundle entry point; must
    respect the same write-confirmation and deviation feedback as the cards.
- **Preparation done (2026-12-28):**
  - In the Material 3 redesign
    ([ADR-5](ADRS.md#adr-5-interactive-controls-waapi-motion-and-architectural-house-flow),
    [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md)),
    `<mv-airflow-slider>` and the pure airflow/preset helpers were intentionally
    kept decoupled from `MeltemWidgetCard` so post-`TD-12` Tile card features
    can wrap the tested Material 3 primitives directly. Until then,
    `meltem-room-card` already supports `layout: "tile"` for compact native-HA
    tile density.
- **Next step:** revisit after `TD-12` (Home Assistant `2027.1` compatibility
  review) confirms the `window.customCardFeatures` contract.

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
    triggers in automation blueprints (`blueprints/automation/meltem_ventilation/`). Needs a German and English sentence set.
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
    entities correctly (reproduce state); if yes, an automation blueprint (extending `away_mode.yaml`) or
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
  - Now that `meltem-ha`'s Material 3 redesign
    ([ADR-4](ADRS.md#adr-4-material-3-tonal-surfaces-borderless-primitives-and-forced-colors-accessibility),
    [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md)) has
    shipped, keep design tokens (colors, spacing, radii, typography, motion) and
    common primitives (chips, segmented buttons, menus, sliders, chart frame,
    tooltips, section headers) in one place when porting to kraut-control
    (`#53`) instead of maintaining drifting copies.
  - Options: (a) a small shared npm package consumed by both bundles, (b)
    synchronized copies with a CI parity check (similar to the existing
    `css_parity` tests), (c) shared tokens only, primitives per repo.
- **Assessment (score `B`):**
  - Pros: both integrations stay visually consistent; shared fixes (optical
    centering, M3 slider semantics, WCAG 2.2 AA contrast tokens) land in both.
  - Cons / risks: coupling of release cycles; versioning and publishing
    overhead for a package; repo-specific needs (house card, Field Guide) must
    not leak into the shared layer.
- **Decision (2026-12-29 alignment, recorded in [ADR-9](ADRS.md#adr-9-scoped-frontend-custom-elements-and-three-tier-cross-repo-parity)):**
  - **Reject Option (a) (shared npm custom-element package):** Home Assistant
    shares one global `window.customElements` registry; two integrations
    shipping different versions of an unprefixed element silently pin whichever
    loads first, and external packages break static `css_parity.test.ts`
    parsing.
  - **Adopt 3-tier repo-local parity model (enforced by `tools/check_cross_repo_drift.py`):**
    1. *Custom elements & tags:* strictly integration-scoped (`<mv-*>` vs.
       `<kc-*>`, `--mv-*` vs. `--kc-*`).
    2. *Pure headless Lit controllers & helpers* (`confirm_action.ts`,
       `card_width.ts`, `animation_visibility.ts`, `interval.ts`, `escape.ts`,
       `registry.ts`): zero custom elements or CSS prefixes — maintain as
       **byte-identical** files guarded by `tools/check_cross_repo_drift.py`.
    3. *Core M3 `tokens.ts` & `<*-tooltip>`:* delimit the
       shared core block above domain palettes and enforce prefix-normalized
       (`mv` ↔ `kc`) parity via `tools/check_cross_repo_drift.py` once
       kraut-control `#53` lands.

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
    (`#10`, `#14`, and the shipped automation blueprints) must not restart units while latched.
- **Open questions:**
  - Latched until acknowledged, or auto-release after the alarm clears?
  - Also offer it as an automation blueprint first, before a built-in option?
  - Per floor/zone (`#9`) or always the whole dwelling?

### 36. Full local device settings via the `40911`/`40949` tag protocol

- **Priority:** `P1` · **Effort:** `L` · **Risk:** `Medium` (NVM writes on unit, shared tag selector bus pacing) · **Status:** open (hardware-proven 2026-12-29 on `M-WRG-II` `fw 2326` & `2584`; user priority: full cloud-free app parity, all configurable via HA entities + clear dashboard UI)
- **Protocol evidence (2026-12-29):**
  - Standard `FC 0x06` + `FC 0x03` (no `FC 0x10`, no cloud) reads all **27/27**
    user-facing Meltem app parameters via `40911 = <tag>` → `40901..40902`
    (32-bit low-word-first; settled in `< 250 ms` across all 6 units including
    previously cold `0x05` units) and persists changes via four `FC 0x06`
    writes `40949..40952 = [tag, 0, val_lo, val_hi]` → status `40954 == 2` +
    readback verification. Physically verified on tag `12` (intensive run-on
    duration) and tag `13` (keypad LOW airflow). See
    [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md) and
    [tags-409xx-w9-hw1-programs.txt](measurements/2026-12-29/tags-409xx-w9-hw1-programs.txt).
- **Idea (Option B — complete user-setting parity):**
  - Expose every safe user-facing setting as a dedicated `EntityCategory.CONFIG`
    entity (`number` / `switch`) per unit (profile-gated where needed, e.g.
    `M-WRG-II` key 4 and 2-sensor VOC/CO2 only on matching profiles):
    - **Intensive:** airflow (`11`), run-on duration (`12`)
    - **Keypad presets:** `LOW` (`13`), `MED` (`14`), `HIGH` (`15`), plus key 4
      extract/supply (`44`, `45` on `M-WRG-II`)
    - **Cross-ventilation defaults:** supply-only supply/extract (`43`, `42`),
      extract-only supply/extract (`47`, `46`)
    - **Standby & acoustics:** standby pause (`7`), sample time (`8`), sample
      airflow (`9`), close flaps (`10`), filter buzzer (`76`)
    - **App program parameters:** interval operating/pause airflow (`66`, `67`)
      and operating/pause time (`68`, `69`); temperature program airflow (`65`)
      and min/max supply temperature (`81`, `82`, raw `°C × 2`)
    - **Two-sensor VOC/CO2 (VOC profile only):** enable (`151`), VOC threshold
      (`152`), min supply airflow (`153`), delay (`154`)
  - **Dashboard UX:** organize all settings cleanly in collapsible sections on
    the unit settings card (with batched Save/Discard to avoid Modbus write
    bursts) and show the actual configured `m³/h` values on the Room Card's
    `LOW`/`MED`/`HIGH`/`Intensive` buttons (plus configured duration for
    intensive).
- **Guardrails & architecture:**
  - **Strict compile-time allowlist** of verified user-facing tags ONLY — never
    expose or write service, calibration, frost-tuning, boot, RF-disable, or
    factory-reset tags (`APK_ANALYSIS.md`).
  - **Bus-friendly refresh:** serialize all `40911`/`40901`/`40949` accesses
    under the gateway lock; read tags once on startup (low-priority background
    pass) and on-demand after writes (or infrequent hourly refresh) so normal
    polling is never slowed down and app-selector contention is avoided.
  - Because `M-WRG-S` tag behavior is not yet hardware-checked, gate/gracefully
    skip tags that return `0x02`/`0x05` on older firmware.
- **Design prerequisite:** write a focused design plan under `docs/dev/plans/`
  before implementation (entity matrix, profile gating, bus budget, collapsible
  `meltem-unit-settings-card` layout, and mock-gateway tag emulation).

### 37. Local app programs and weekly schedule parity (`41120` / `41126` / `490xx`)

- **Priority:** `P2` · **Effort:** `L` · **Risk:** `Medium` (unit schedule NVM writes, weekday/index handling) · **Status:** open (hardware-proven 2026-12-29 on `M-WRG-II` `fw 2326`; builds on `TD-11` read-only decode; user priority: full app parity via HA entities + dashboard UI)
- **Protocol evidence (2026-12-29):**
  - **App programs start/stop locally** via `41120/41121 + 41132 = 0`:
    Interval (`3/231`), Temperature (`2/224`), and even Summer-Night (`3/226`,
    which has no button in the official app!).
  - **Weekly schedule enable/disable locally** via `41126 = 1` (enable) /
    `41126 = 3` (disable) + `41132 = 0`, reflected immediately in `41106`
    (`0` = none, `1` = active, `3` = stored/inactive).
  - **Full weekly schedule CRUD locally** via `FC 0x06` + `FC 0x03` on
    `49011..49017` (`[idx, dayOfWeek(0=Mon..6=Sun), hour, minute, mode, sub1,
    sub2]`) + `49000` (`READ = 0`, `EDIT = 1`, `DELETE = 2`, `DELETEALL = 3`,
    `ADD = 4`), confirmed by `49001 == 3` (finished) and `49002 == 0` (OK; `1`
    on empty slot). Raw trace:
    [schedule-490xx-crud-slave3.txt](measurements/2026-12-29/schedule-490xx-crud-slave3.txt).
- **Idea:**
  - Allow starting/stopping Interval, Temperature, and Summer-Night programs
    through HA entities/services (building on the `TD-11` read-only decode).
  - Expose a `switch` entity per unit to enable/disable the stored weekly
    schedule (`41126 = 1/3` ↔ `41106`).
  - Expose schedule inspection and full CRUD (`READ`/`ADD`/`EDIT`/`DELETE`, up
    to 42 points / 6 per day) via HA services + WebSocket API + a clean
    dashboard schedule editor (using `#36` / `#5` settings architecture).
- **Design prerequisite:** write a focused design plan under `docs/dev/plans/`
  covering slot compaction/indexing semantics on `DELETE`, concurrent app edits,
  weekday boundaries, bus budget, and mock-gateway schedule emulation.

### 38. Local unit pairing and unbinding via gateway Modbus registers (`430xx` / `43399` / `43900`)

- **Priority:** `P3` · **Effort:** `M`–`L` · **Risk:** `High` (gateway RF binding table & slave slot mutations) · **Status:** open (Phase-1 OEM research completed 2026-12-30; final remaining Meltem app capability after `#36` + `#37`)
- **Phase-1 OEM Research Findings (`scabrero/pyairios` `BRDG-02EM23` vs. `APK_ANALYSIS.md`, 2026-12-30):**
  - The Meltem `M-WRG-GW` gateway is hardware-identical to the OEM Airios
    `BRDG-02EM23` Ethernet RF bridge
    ([MELTEM.md](MELTEM.md#network-settings-mac-address-and-uptime-width)),
    which already exposes unit discovery (`43901` count, `43902..43917` slave
    addresses) on Modbus address `1`.
  - **1:1 forensic proof linking Meltem Cloud to Airios `43900`:** Every single
    binding error code in Meltem's Android app (`APK_ANALYSIS.md`: `1`, `3`,
    `10`, `100`, `101`, `102`, `103`, `104`, `105`, `200`, `201`) matches
    Airios `BRDG-02EM23`'s `ACTUAL_BINDING_STATUS` register `43900`
    (`BindingStatus` enum in `pyairios/constants.py`) to the exact integer.
  - **Airios `BRDG-02EM23` bridge register map (slave `1`, `U32` little-word-order):**
    - `43000..43001` (`U32`, R/W, `BINDING_PRODUCT_ID`): `0x0001C874`
      (`M-WRG-II` / `VMD-22RPS44`) or `0x0001C853` (`M-WRG-S` / `VMD-22RES22`).
    - `43002..43003` (`U32`, R/W, `BINDING_PRODUCT_SERIAL`): optional target RF
      serial (`int(serial_hex, 16)` from the unit QR `Rxxxxxx` segment) for
      targeted P2P binding (`skipP2P=false`).
    - `43004` (`U16`, W, `BINDING_COMMAND`):
      - `0x00C8` (`200`): `ABORT` (aborts ongoing bind, resets `43900` → `0`)
      - `((device_id & 0xFF) << 8) | 0x0003`: `OUTGOING_SINGLE_PRODUCT`
        (broadcast bind to unit in 5-min power-cycle binding mode; `skipP2P=true`)
      - `((device_id & 0xFF) << 8) | 0x0004`:
        `OUTGOING_SINGLE_PRODUCT_PLUS_SERIAL` (P2P bind using `43002..43003`)
      - `((device_id & 0xFF) << 8) | 0x0014`: `INCOMING_ON_EXISTING_NODE`
        (accessory intercept binding, e.g. remote/sensor)
    - `43005` (`U16`, W, `CREATE_NODE`, `2..247`): allocates virtual Modbus
      slave node `device_id` prior to triggering `43004`.
    - `43006` (`U16`, R/W, `FIRST_ADDRESS_TO_ASSIGN`): default starting address.
    - `43399` (`U16`, W, `REMOVE_NODE`): unbinds and removes `device_id`.
    - `43900` (`U16`, R, `ACTUAL_BINDING_STATUS`): `0` idle, `1` outgoing init,
      `2` outgoing completed (success), `3` incoming active, `4` incoming
      completed, `5` learning completed, `10` window closed, `100` no answer,
      `101` incompatible device, `102` node list full, `103` invalid Modbus
      address, `104` incoming timeout, `105` invalid serial, `200` unknown
      command, `201` unknown product type.
    - `43901` (`U16`, R, `NUMBER_OF_NODES`) & `43902..43933` (`ADDRESS_NODE_1..32`).
    - `41101` (`U16`, R/W, `OEM_CODE`): must match unit `40005` (`OEM_NUMBER`);
      already configured to Meltem's OEM code on `M-WRG-GW`.
    - **Bonus read-only diagnostic registers on `BRDG-02EM23` (worth probing in
      Phase 2):** bridge `42100`/`42101` (`MESSAGES_SEND_CURRENT_HOUR`/
      `LAST_HOUR`), `42102..42105` (`FLOAT32` `RF_LOAD_CURRENT_HOUR`/
      `LAST_HOUR` in `%` duty cycle!), and node `40005` (`OEM_NUMBER`), `40109`
      (`I16` `RF_LAST_RSSI`), `40110` (`BOUND_STATUS`).
  - **Exact `bind_controller` sequence (`pyairios/bridge.py`):**
    1. Write `43004 = 0x00C8` (`ABORT`), read `43900` and verify `== 0`.
    2. Write `43000..43001` = `product_id` (`U32` little-word-order).
    3. Write `43005` = free `device_id` (`2..16`).
    4. If serial provided: write `43002..43003` = `serial_int` (`U32`
       little-word-order).
    5. Write `43004` = `((device_id & 0xFF) << 8) | (0x0004 if serial else 0x0003)`.
    6. Poll `43900` every 2–3 s until `2` (success) or error/timeout (~60 s);
       on error/cancel send `43004 = 0x00C8` (`ABORT`) and remove any unused
       node via `43399 = device_id`.
    7. Verify node `40021` (`RECEIVED_PRODUCT_ID`) matches `product_id`
       (mirroring Meltem APK's post-bind check; unbind via `43399` on mismatch).
  - **Exact `unbind` sequence:** write `43399 = device_id` (`REMOVE_NODE`) and
    verify `device_id` disappears from `43901`/`43902..`.
- **Risks & guardrails:**
  - Unknown whether Meltem's `BRDG-02EM23` cloud firmware leaves `43000..43006`,
    `43399`, and `43900` open over USB Modbus, and whether `U32` writes to
    `43000..43001`/`43002..43003` require `FC 0x10` or accept two `FC 0x06`
    writes.
  - **Never touch `41030..41098`** (cloud credentials/URL) or **`41107`**
    (`RESET_DEVICE`: `12345` soft reset, `56789` factory reset) on slave `1`.
  - Local bind/unbind changes will desync the Meltem cloud device list if the
    official app is used in parallel; zero-cloud commissioning from a
    factory-reset gateway ([gateway.md](reference/gateway.md#factory-reset))
    should only be proven on a spare/reset gateway.
- **Remaining investigation & implementation phases:**
  1. ~~**Phase 1 — OEM research:**~~ done (2026-12-30, documented above).
  2. ~~**Phase 2 — Read-only slave `1` probe (zero write risk):**~~ **verified
     live 2026-12-30** ([airios-bridge-readonly-probe.txt](measurements/2026-12-30/airios-bridge-readonly-probe.txt)):
     gateway identifies as `BRDG-02EM23` (`0x0001C848`, sw `65332`, build
     `2023-10-18`, **Meltem OEM code `0x006B` / `107`** on both gateway
     `40005`/`41101` and unit `40005`); `43000..43003`, `43006` (`1`), `43900`
     (`0`), `43901` (`6`), and all 32 node address slots `43902..43933` are
     open and readable, while `43004`, `43005`, and `43399` return `0x02` on
     `FC 0x03` exactly as expected for write-only registers.
  3. **Phase 3 — Passive observation (optional, low risk):** monitor `43900`,
     `43901`, `43902..43917`, and `43000..43003` read-only over USB while
     performing one unbind + bind via the official Meltem app.
  4. **Phase 4 — Controlled single-unit test:** with explicit user sign-off and
     confirmed register access, unbind (`43399`) and locally re-bind one easily
     reachable unit (checking `FC 0x06` vs `FC 0x10` for `43000..43003`, P2P
     serial mode `0x0004` vs `0x0003`, `43900` transitions, and `43901`/`43902..`
     recovery).
  5. **Phase 5 — Integration & UX (requires design plan under `docs/dev/plans/`):**
     admin-only pairing/unbinding wizard in the config/options flow or System
     UI (QR-code/serial input, guided 5 s power-cycle prompt, live `43900`
     status countdown + Abort, `40021` post-bind verification, automatic
     subentry discovery/cleanup, and clear cloud-desync warning).

### 39. Airios `BRDG-02EM23` telemetry, RF diagnostics, and offline clock sync

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low`–`Medium` (read-only probes + optional bridge clock write) · **Status:** open (live read-only probe verified on `M-WRG-GW` 2026-12-30; trace: [airios-bridge-readonly-probe.txt](measurements/2026-12-30/airios-bridge-readonly-probe.txt))
- **Features present in `pyairios` (`BRDG-02EM23` / `AiriosNode`) not yet in `meltem-ha`:**
  1. **Gateway 868.3 MHz RF duty-cycle & TX telemetry (slave `1`):**
     - `42100` / `42101` (`U16`, R): `MESSAGES_SEND_CURRENT_HOUR` / `LAST_HOUR`
     - `42102..42103` / `42104..42105` (`FLOAT32`, R): `RF_LOAD_CURRENT_HOUR`
       / `LAST_HOUR` (actual radio duty cycle in `%` — directly observable in
       System Health & diagnostics!).
  2. **Per-unit RF signal quality, statistics & hardware metadata (slaves `2..16`):**
     - `40109` (`I16`, R): `RF_LAST_RSSI` (dBm signal strength) and `40110`
       (`U8`, R): `BOUND_STATUS` (`0=no_change`, `1=rebound`, `2=new_bound`).
     - `40120..40131`: per-peer `RF_STATS` table (average/stddev/min/max RSSI,
       missed `%`, received count, beacon age; cleared via `40120 = 255`).
     - `40000..40001` (`U32` `RF_ADDRESS` / RAMSES-II serial), `40005`
       (`OEM_NUMBER`), `40006` (`RF_CAPABILITIES`), `40007..40008`
       (`MANUFACTURE_DATE`), `40009..40010` (`SOFTWARE_BUILD_DATE`).
  3. **Per-register bridge cache status (`address + 10000`, e.g. `51020`):**
     - `pyairios/client.py` reads a 16-bit metadata word at `reg + 10000`
       encoding cached value age (seconds/hours), source (`RF` vs. `Modbus`),
       and flags (`VALID`, `ERROR`, `READ_PENDING`, `WRITE_PENDING`,
       `NEW_VALUE`). If supported on `M-WRG-GW`, this would expose exact RF
       freshness and pending-write status without guesswork.
  4. **Unit fault history (`40300..40307`):** indexed fault log (`INDEX`,
     `LENGTH`, `TIMESTAMP`, `FAULTCODE`, `STATUS_INFO`, `COMM_STATUS`).
  5. **Bridge UTC / local clock & timezone sync (slave `1`):**
     - `41015..41016` (`U32`, R/W `UTC_TIME`), `41017..41018` (`U32`, R
       `LOCAL_TIME`), `41021` (`DAYLIGHT_SAVING_TYPE`), `41022`
       (`TIMEZONE_OFFSET`). Highly relevant for 100% cloud-free installations
       running on-device weekly schedules (`#37`) if the gateway has no internet
       NTP/cloud time source.
  6. **Accessory intercept binding (`M-WRG-FT` / `FSF` / `FSC`):** `pyairios`
     documents `BindingMode.INCOMING_ON_EXISTING_NODE` (`0x0014`) to intercept
     wireless remotes/sensors as virtual Modbus nodes (exposing button presses
     and battery status `40102` in HA).
- **Live read-only verification on `M-WRG-GW` (2026-12-30):**
  - **Confirmed live & readable:** gateway `42100..42105` (`38` messages,
    `0.7826%` RF duty cycle), gateway identity (`BRDG-02EM23`, sw `65332`,
    build `2023-10-18`, OEM `0x006B`, `MODBUS_EVENTS = 3`), gateway clock
    `41015..41022` (exact UTC & CET local time, `DST = 4`, `offset = +60 min`),
    all 6 units' `40109` (`RF_LAST_RSSI` `-43..-70 dBm`), `40110`
    (`BOUND_STATUS = 0`), `40005` (`OEM = 0x006B`), and `40009..40010`
    (`SOFTWARE_BUILD_DATE = 2021-07-15` on `fw 2326`).
  - **Present but needs follow-up decoding:** `51000..52000` (`addr + 10000`)
    exist and returned `0x0001` (whereas `50101` returned `0x02`) — verify
    after an active sensor/mode refresh to confirm exact bit/byte layout;
    `40121..40131` (`RF_STATS`) and `40300..40307` (`FAULT_HISTORY`) returned
    `0x05` (`AcknowledgeError`, not `0x02`), confirming they exist in firmware
    but are cold/unpopulated until indexed (`40120 = 255`).
- **Next step:** Prioritize the highest-value zero-write diagnostics first
  (`42100..42105` RF duty cycle, `40109` per-unit RSSI, gateway clock/DST
  readout & offline time sync for `#37`).

### 40. Gateway reboot & reset evaluation (`41107`)

- **Priority:** `P4` · **Effort:** `S` · **Risk:** `Medium`–`High` (connectivity drop on soft reset; total pairing & credential loss on factory reset) · **Status:** open (evaluation item added 2026-12-30)
- **Background (`pyairios/bridge.py` & `pyairios/constants.py`):**
  - Slave `1` register `41107` (`U16`, write-only `RESET_DEVICE`) accepts two
    magic values on Airios `BRDG-02EM23`:
    - `12345` (`ResetMode.SOFT_RESET`): soft reboot of the bridge (preserves
      RF pairings and configuration).
    - `56789` (`ResetMode.FACTORY_RESET`): full factory reset (wipes **all**
      RF pairings and cloud credentials — identical to holding the rear reset
      pin for 10 s, [gateway.md](reference/gateway.md#factory-reset)).
- **Evaluation questions:**
  - Confirm whether `41107` is accepted on Meltem's `M-WRG-GW` firmware.
  - Decide whether to expose an admin-only **Soft Reset** button/service
    (`button.gateway_reboot`, disabled by default or behind confirmation) as a
    remote recovery tool when the gateway stalls.
  - Decide whether **Factory Reset (`56789`)** should remain **permanently
    forbidden** in code (safest default, preventing accidental loss of all
    pairings and cloud credentials) or only ever be reachable via an explicit
    admin CLI/service with double confirmation and backup warning (`#41`).

### 41. Read-only gateway cloud-binding & credential inspection (`41030..41098`)

- **Priority:** `P4` · **Effort:** `S` · **Risk:** `Medium`–`High` (credential exposure risk if mishandled) · **Status:** open (evaluation item added 2026-12-30)
- **Background:**
  - On slave `1`, the Meltem app writes the gateway cloud credential to
    `41030..41033`, the cloud URL with bridge ID to `41034..41090`, and a GUID
    block to `41091..41098`
    ([APK_ANALYSIS.md](APK_ANALYSIS.md#gateway-modbus-tcp-frames),
    [MELTEM.md](MELTEM.md#network-settings-mac-address-and-uptime-width)).
  - `pyairios`'s README explicitly warns to back up cloud configuration before
    ever performing a hard reset on a `BRDG-02EM23`, because wiping those
    registers permanently breaks cloud connectivity until re-provisioned.
- **Evaluation questions & strict security guardrails:**
  - Check whether `41030..41098` are actually readable (`FC 0x03`) over USB on
    `M-WRG-GW` (currently explicitly excluded from all scans and `#1`).
  - Evaluate safe read-only use cases:
    1. **Boolean / masked status only** (e.g. *Cloud configured: yes/no* and
       sanitized host/scheme without secret words) — zero secret exposure.
    2. **Explicit on-demand admin-only backup export** (never stored in HA
       entity states, never logged, never included in `diagnostics.py` exports,
       strictly gated behind `@require_admin` + explicit user opt-in).
  - Never allow writing `41030..41098` from normal integration flows.
