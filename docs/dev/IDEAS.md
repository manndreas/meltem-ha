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

- **IDs are permanent and monotonic** (`#1..#55`; *next free ID: `#56`*) so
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
| **P2** | **#16** | House / Cross-vent | Cross-ventilation favorites: HA server-side `Store` sync across devices + YAML preset unification *(Stage 1 browser-local dropdown shipped)* | `M` | `Low`–`Medium` | Stage 1 shipped in Material 3 redesign; Stage 2 open; links `#10` (4) |
| **P2** | **#35** | Safety / Fire | Smoke detector coupling: a bound HA smoke/heat detector switches all units off (latched, with notification) | `S`–`M` | `Medium` | proposal 2026-12-28; hardware input `O/EGG-AUS` exists but is optional and not Modbus-visible; links `#10` (fireplace guard); kraut-control `#66` |
| **P3** | **#20** | Frontend / HA fit | Tile card features: quick controls (presets, airflow) inside HA's native tile card | `M` | `Low` | proposal 2026-12-28; deferred post-`TD-12`; `<mv-airflow-slider>` kept decoupled in M3 redesign |
| **P3** | **#23** | Scenes | Away mode with snapshot/restore of all units | `M` | `Medium` | proposal 2026-12-28; check `scene.create` snapshots first; overlaps `#10` |
| **P3** | **#25** | Ecosystem | Exposure check for HomeKit Bridge, Google/Alexa (Nabu Casa) and Matter bridges | `S` | `Low` | proposal 2026-12-28; review task, may yield entity tweaks or docs |
| **P3** | **#26** | Frontend / Cross-repo | Shared design tokens and primitives after the redesign (shared package or synced copies with a parity check) | `L` | `Medium` | meltem-ha M3 tokens/primitives shipped; decide before/during kraut-control `#53`; kraut-control `#62` |
| **P3** | **#28** | Frontend / UX | "What's new" hint after updates (dismissible changelog highlights in the dashboard) | `S`–`M` | `Low` | cross-repo; kraut-control `#64` |
| **P3** | **#29** | Docs | User documentation website (e.g. MkDocs Material on GitHub Pages, bilingual, search) built from `docs/` | `M` | `Low` | cross-repo; kraut-control `#65` |
| **P3** | **#32** | Energy / Reports | Heating cost savings in € (recovered heat × heating price, heat pump COP, minus fan power from `#12`) plus a monthly/annual ventilation report | `S`–`M` | `Low` | builds on `heat_recovery_energy` and `#48` (heating-active gating); net savings need `#12` |
| **P3** | **#10** | Cross-vent | Cross-ventilation scenarios, guards, and recommendations (fireplace guard, timed scenes, entities, energy preview) | `M`–`L` | `Medium`–`High` | ex `TODO-23`; includes `#9` |
| **P3** | **#39** | Protocol / Diagnostics | Remaining Airios `BRDG-02EM23` telemetry: `51xxx` register-status shadow words, per-peer RF stats (`40120..40131`), fault history (`40300..40307`), and accessory-intercept binding (`0x0014`) | `M` | `Low`–`Medium` | Gateway/unit identity & build dates (`40002..40020`), timezone/DST sync & NTP clock diagnostics (`41015..41022`), and read-only `Tag 33` shipped in [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs) |
| **P3** | **#42** | Climate / Base units | Optional read-only per-room external HA indoor climate sensors (temperature, humidity, CO₂) for base units without internal sensors | `S`–`M` | `Low` | builds on global `outdoor_temperature_entity`; read-only display/history only (zero Modbus writes, unlike `#3`) |
| **P3** | **#47** | Settings / Device settings | **Restore default values** for device settings (per page such as keypad presets or app programs, possibly per room or all rooms) from the Settings workspace | `S`–`M` | `Low`–`Medium` | idea only, not designed yet; device setting specs already carry per-tag defaults (`DEVICE_SETTING_SPECS`) |
| **P3** | **#46** | DIN 1946-6 / Presets | **Adopt DIN stages as device presets:** map `FL` / `RL` / `NL` / `IL` onto the keypad/app **Low / Medium / High / Intensive** airflows of every unit (one-shot, previewed, undoable apply from Settings) so the preset buttons deliver exactly the DIN volume flows | `M` | `Medium` | needs DIN living area configured; writes persistent keypad tags `13..15` + `11` on all units via existing `set_unit_settings` path; builds on the shipped DIN stage cards (temporary balanced writes) |
| **P3** | **#45** | Climate / Outdoor | Optional **external outdoor humidity sensor** (next to the outdoor temperature entity): outdoor absolute humidity & dew point, true drying potential per room/house, summer-condensation and cross-ventilation guards, outdoor RH chip/curve | `S`–`M` | `Low` | builds on `outdoor_temperature_entity`; read-only, zero Modbus traffic; pairs with `#42` (indoor sensors) and feeds `#10` / `#11` / `#3` as a gating input |
| **P3** | **#44** | Frontend / Controls | Key-4-style **Supply only** / **Extract only** (`Zuluftbetrieb` / `Abluftbetrieb`) next to Low / Medium / High in every Mode dropdown (room + house card), if the unit registers it as a real separate mode (app mode, wall-keypad LED) | `M` | `Medium` | blocked by `HW-17` live verification (`41120..41122` = `4 / 200+n/10`); keypad LEDs may stay dark (see `MELTEM.md`); frost + combustion-appliance guards; related `#10` |
| **P3** | **#48** | Energy / Physics | **Heating-active / heating-season gating** for `heat_recovery_energy` and cost savings (optional `binary_sensor` / `climate` state or outdoor heating-limit threshold) so summer-night heat transfer does not inflate heating savings | `S` | `Low` | read-only, zero Modbus load; improves `thermal_energy.py` accuracy and feeds `#32` |
| **P3** | **#49** | Climate / Outdoor | Optional read-only **outdoor air-quality & pollen context** (`PM2.5` / `PM10` / `AQI` / `O₃` / pollen from a nearby public station or local façade sensor): dashboard chip, cross-vent/purge warnings, optional particulate-load filter context | `S`–`M` | `Low` | read-only, zero Modbus load; pairs with `#45` (`weather.*`); must distinguish G4 vs. F7/carbon filters and fog false positives |
| **P3** | **#50** | Automation / Blueprints | Additional **external-sensor automation blueprints**: outdoor smoke/PM pause (with fog + CO₂/RH safety override), TV/meeting quiet cap with pre/post-purge, AC-cooling HRV coordination, indirect bathroom shower trigger, and kitchen-hood / flue-temp coupling | `S`–`M` | `Low` | extends the 4 shipped blueprints in `blueprints/automation/meltem_ventilation/`; keeps household-specific active control out of core |
| **P3** | **#52** | Climate / UX | **Room micro-trends (`↘ → ↗`) for humidity and CO₂**: in-memory short-window delta tracking in the coordinator surfaced as subtle directional trend arrows on Overview / Climate Matrix | `S`–`M` | `Low` | zero extra Modbus reads; requires `.mv-sr-only` labels and RTL-aware glyph handling |
| **P3** | **#53** | Cross-vent / UX | **Cross-Ventilation Studio inline current→target flow & Swap direction placement**: show live-to-target airflow per room row and move `Swap direction` into the room list header | `S` | `Low` | faster spatial scanning; links `#10`, `#16` |
| **P3** | **#54** | Settings / UX | **Drag-and-drop (`⋮⋮`) room reordering in Settings**: pointer drag handle for custom room order in Integration Settings while preserving `↑`/`↓` and keyboard WCAG 2.2 SC 2.5.7 parity | `S`–`M` | `Low` | complements existing up/down buttons in **Dashboard & room order** |
| **P3** | **#55** | Settings / Opt-in | **Admin-only one-click activation of disabled 230 V external-input entities**: optional WebSocket helper in Unit Settings to enable the 3 disabled-by-default 230 V entities directly | `S` | `Medium` | strictly explicit admin click (never auto-enable); covered by `test_security_surface.py`; disclose extra Modbus polling cost |
| **P4** | **#41** | Gateway / Diagnostics | Read-only gateway cloud-binding & credential inspection (`41030..41098` on slave `1`) | `S` | `Medium`–`High` | currently hard-blocked in `PolicyUnit` ([ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)); evaluate opt-in admin-only read-only status or backup with strict zero-leak guardrails |
| **P4** | **#1** | Diagnostics | Raw register diagnostics (`async_read_raw()`) | `S`–`M` | `Medium` | ex `TODO-5`; must exclude gateway `41030..41098` |
| **P4** | **#2** | Discovery | Discover RTU-over-TCP bridges via mDNS (`_modbus._tcp`) | `S`–`M` | `Low`–`Medium` | ex `TODO-7`; verify HA mDNS reliability |
| **P4** | **#9** | Cross-vent | Floor/zone awareness for cross-ventilation | `M` | `Low`–`Medium` | ex `TODO-22`; could reuse HA floor/area registries |
| **P4** | **#12** | Energy | Estimated electrical power per airflow level (datasheet or own measurements) | `M` | `Low` | ex `TODO-29`; clearly label as model; depends on `HW-16` |
| **P4** | **#3** | Automation | External sensor coupling and demand control for base units | `L` | `High` | ex `TODO-9`; design plan in `plans/external-sensor-demand-control.md` |
| **P4** | **#11** | Automation | Cooling and heat-retention automation ("Kühl-Automatik" / "Wärme-Automatik") | `L` | `High` | ex `TODO-28`; overlaps `#3`, `#10`; gateway write limits (`HW-16`) |
| **P4** | **#14** | Automation | Built-in HA-side CO2/RH automations & schedules *(on-device weekly schedules shipped in `ADR-11`; overlaps `#3`)* | `L` | `High` | ex `TODO-34`; overlaps `#3`; bridge vs. controller decision |
| **P4** | **#22** | Voice | Assist voice control for presets, intensive and cross-ventilation | `S`–`M` | `Low` | proposal 2026-12-28; built-in fan intents cover speed only |
| **P4** | **#24** | Architecture | Support more than one gateway (drop `single_config_entry`) | `L` | `High` | proposal 2026-12-28; only for large installations; touches config flow, services, frontend panel |
| **P4** | **#31** | Acoustics | Estimated sound level per airflow from datasheet values, shown at the custom-value slider and usable as a cap for quiet scenes (`#10`) | `S` | `Low` | datasheet range 11.6–48 dB(A) in `reference/models.md`; estimate only |
| **P4** | **#43** | Frontend / Controls | Estimated remaining duration for Intensive ventilation (`~X min`) derived from observed `False → True` transition + Tag 12 `intensive_duration` | `S` | `Low` | hardware exposes no countdown register (`41103..41105` is static `[3, 227, 0]`); estimate-only with restart/re-trigger caveats |
| **P4** | **#51** | Safety / Health | **Radon-safe pressure guard & ventilation boost** (optional HA radon sensor in basement/ground floor: block negative-pressure / extract-heavy modes and raise balanced/slight-overpressure airflow on elevated Bq/m³) | `S`–`M` | `Low` | niche health feature for radon-prone regions; blueprint first, optional studio/dashboard guard |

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
     limit noise; overlaps with on-device weekly schedules
     ([ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save)).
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
  - Optional complement to a datasheet model: linking a real per-unit smart-plug
    power entity (`sensor.*_power`) would also give exact Energy-dashboard kWh,
    distinguish real power loss from 868.3 MHz RF timeouts, and over time reveal
    filter-clogging drift (rising watt draw at constant airflow).

### 14. Own schedules and CO2/RH automations in the integration (independent of the app)

- **Priority:** `P4` · **Effort:** `L` · **Risk:** `High` · **Status:** partially superseded — on-device weekly schedules shipped locally ([ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save)); HA-hosted schedules & external-sensor CO2/RH controllers remain open *(formerly `TODO-34`)*
- **Shipped (2026-12-30):**
  - Local, cloud-free management of the unit's own autonomous weekly schedule
    (`switch.<unit>_weekly_schedule`, `meltem-schedule-card`, and
    `get_schedule` / `set_schedule_point` / `delete_schedule_point` /
    `clear_schedule` / `copy_schedule`) has shipped ([ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save)),
    removing the Meltem app dependency for weekly time programs.
  - Ready-to-import Home Assistant automation blueprints
    (`bathroom_humidity_boost.yaml`, `window_open_pause.yaml`,
    `away_mode.yaml`, `maintenance_and_fault_notifications.yaml`) cover common
    humidity-boost and presence workflows on top of existing services.
- **Remaining open question:**
  - Whether the integration should also embed its own **HA-side** autonomous
    CO2/RH demand controller or scheduler for base units (without built-in
    sensors) rather than remaining a bridge backed by blueprints and HA
    automations. This overlaps directly with `#3`
    ([plans/external-sensor-demand-control.md](plans/external-sensor-demand-control.md))
    and `#11`, and carries the same 868.3 MHz gateway write-pacing (`HW-2`,
    `HW-8`, `HW-16`) and restart/outage responsibility trade-offs.
- **Assessment (score `C`):**
  - On-device weekly schedules (`ADR-11`) plus HA Schedule helpers and
    blueprints already solve scheduling robustly without adding a bespoke
    HA-side scheduler. Any remaining demand-control work belongs under `#3` as
    an optional, conservative external-sensor controller.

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
  or both? Pair with `#48` so heating cost savings only accumulate while the
  heating system is active.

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

### 39. Remaining Airios `BRDG-02EM23` telemetry & accessory-intercept binding

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Low`–`Medium` · **Status:** open (partially shipped in [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs); retired `#38` local unit pairing/unbinding and `#40` gateway soft-reboot — with factory reset `56789` permanently hard-blocked — shipped in the same release)
- **Already shipped (do not re-scope here):**
  - Gateway RF duty-cycle & TX telemetry (`42100..42105`) and per-unit RSSI (`40109`).
  - Gateway & unit identity and software build dates (`40002..40020`), timezone/DST sync (`41021`/`41022`), NTP clock diagnostics (`41015..41022`), and read-only diagnostic `Tag 33` (`available_internal_sensors`) per [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs).
- **Remaining unshipped `pyairios` (`BRDG-02EM23` / `AiriosNode`) capabilities:**
  1. **Per-register bridge cache status (`address + 10000`, e.g. `51020`):**
     - `pyairios/client.py` reads a 16-bit shadow metadata word at `reg + 10000`
       encoding cached value age (seconds/hours), source (`RF` vs. `Modbus`),
       and flags (`VALID`, `ERROR`, `READ_PENDING`, `WRITE_PENDING`,
       `NEW_VALUE`). Live probe on 2026-12-30
       ([airios-bridge-readonly-probe.txt](measurements/2026-12-30/airios-bridge-readonly-probe.txt))
       confirmed `51000..52000` exist and returned `0x0001` (whereas `50101`
       returned `0x02`); verify bit/byte layout after an active sensor/mode
       refresh.
  2. **Per-peer RF statistics (`40120..40131`):**
     - Average/stddev/min/max RSSI, missed `%`, received count, and beacon age
       (indexed/cleared via `40120 = 255`); live probe returned `0x05`
       (`AcknowledgeError`), confirming firmware support when indexed.
  3. **Unit fault history (`40300..40307`):**
     - Indexed fault log (`INDEX`, `LENGTH`, `TIMESTAMP`, `FAULTCODE`,
       `STATUS_INFO`, `COMM_STATUS`); live probe returned `0x05`
       (`AcknowledgeError`), confirming firmware presence when populated/indexed.
  4. **Accessory intercept binding (`M-WRG-FT` / `FSF` / `FSC`):**
     - `BindingMode.INCOMING_ON_EXISTING_NODE` (`0x0014`) to intercept wireless
       remotes/sensors as virtual Modbus nodes (exposing button presses and
       battery status `40102` in HA).
- **Next step:** Verify the `51xxx` shadow-word bit layout during live refreshes
  and evaluate read-only `40120..40131` / `40300..40307` indexing before
  considering accessory-intercept binding.

### 41. Read-only gateway cloud-binding & credential inspection (`41030..41098`)

- **Priority:** `P4` · **Effort:** `S` · **Risk:** `Medium`–`High` (credential exposure risk if mishandled) · **Status:** open (evaluation item added 2026-12-30; currently hard-blocked in `PolicyUnit` per [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs))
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

### 42. Optional read-only external per-room indoor climate sensors for base units

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2026-12-31)
- **Background:**
  - Base `M-WRG-S` and `M-WRG-II` units only measure exhaust air temperature for
    frost protection and lack internal room temperature, relative humidity, and
    CO₂ sensors.
  - Many homes already have Zigbee/Matter/BLE room sensors in Home Assistant.
    Unlike `#3` (closed-loop demand control with continuous Modbus writes),
    linking optional read-only per-room HA `sensor` entities (`temperature`,
    `humidity`, `carbon_dioxide`) requires **zero Modbus writes** and carries
    no control-loop risk.
- **Scope:**
  - Optional per-room entity pickers under **Options → Building Physics**
    (alongside the existing global `outdoor_temperature_entity` and per-room
    `surface_temp` sensors).
  - Surface linked room readings read-only in the Room Card, Climate Matrix,
    and Climate History Chart (including whole-house room temperature /
    humidity / CO₂ comparisons and dew-point / mold-risk calculations where
    temperature + humidity are both linked).
  - Redact configured external entity IDs in `diagnostics.py` and handle
    unavailable/non-numeric states gracefully without blocking Modbus polling.
- **Next step:**
  - Keep read-only display/history strictly separate from `#3` autonomous
    demand control; consider implementing once users validate the global
    `outdoor_temperature_entity` UX in v7.0.0.

### 43. Estimated remaining duration for Intensive ventilation (`~X min`)

- **Priority:** `P4` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (added 2026-12-31)
- **Background:**
  - `M-WRG-II` / `M-WRG-GW` does **not** expose a live remaining-time register
    for active Intensive ventilation (`41103..41105` stays static at
    `[3, 227, 0]`, and `41008` / `41009` only report the active status bit).
  - The configured duration is known once device settings are synced
    (Tag 12 `intensive_duration`, `0–240 min`, where `0` disables the automatic
    timeout).
- **Proposed approach:**
  - Track the timestamp of the observed `intensive_active: False → True`
    transition (or the confirmed HA write that activated Intensive) in the
    coordinator and expose an estimated `intensive_estimated_end_at` /
    remaining minutes value in the room payload when `intensive_duration > 0`.
  - Render explicitly as an approximation (e.g. `~12 min` / `ca. 12 Min.`) in
    the Room Card while Intensive is active, omitting the label whenever no
    reliable start timestamp is known.
- **Known limitations (must be clearly communicated / handled):**
  - **HA restart mid-Intensive:** if `intensive_active` is already `True` on
    startup, the true start time is unknown unless persisted across restarts
    (and even then a restart gap can miss a stop/restart).
  - **Wall-keypad / remote re-trigger:** pressing the physical Intensive key
    again while Intensive is already active resets the unit's internal timer
    without producing a `False → True` edge on Modbus.
  - **RF polling lag:** if started at the unit rather than via HA, the
    observed start lags by up to one poll interval (~10–20 s).
  - **`intensive_duration == 0`:** continuous Intensive mode has no countdown.
- **Next step:**
  - Re-evaluate after `v7.0.0` if users request a countdown indicator despite
    the hardware limitations, or if future gateway firmware exposes a timer
    register.

### 44. Supply-only / Extract-only as a "Key 4" quick mode in all dropdowns

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Medium` · **Status:** open (added 2026-12-31)
- **Idea:** Offer **Supply only** (`Zuluftbetrieb`) and **Extract only**
  (`Abluftbetrieb`) next to **Low / Medium / High** in every quick-mode dropdown
  of the dashboard (room card, whole-house **Mode** menu, and tile/compact
  variants), i.e. the equivalent of pressing "Key 4" on the wall keypad or the
  `Abluft` / `Zuluft` buttons in the Meltem app.
- **Core question (must be answered on live hardware first):** can the
  integration set this mode so that the **unit itself registers it as a
  separate operating mode** — visible as its own mode in the Meltem app and
  lighting its own LED on the Meltem wall keypad — instead of merely emulating
  it by driving one fan to `0`?
- **What is already known** (see [MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior),
  [APK_ANALYSIS.md](APK_ANALYSIS.md#extract-only-and-supply-only-airflows),
  [reference/device-parameters.md](reference/device-parameters.md)):
  - Today the integration expresses one-sided operation by setting one fan to
    zero (balanced/unbalanced writes); it **decodes** the app shortcuts on read
    but never writes them.
  - The app's `Abluft` / `Zuluft` shortcuts encode the airflow as
    `200 + m³/h / 10` on the active side (`41120 = 4`, `41121`/`41122` = the two
    sides, then `41132` apply); raw writes with this encoding were observed to
    drive the airflow (e.g. `Abluft 50 → 50/0 m³/h`) and read back unchanged.
  - Those raw writes **did not light the keypad LEDs**, and the official app also
    leaves the keypad LEDs dark for `Abluft` / `Zuluft` (the keypad LEDs only
    light for ~10 s after a physical key press). A separate Key-4 LED on the
    wall keypad may therefore be impossible to trigger remotely.
  - The airflow of each shortcut is kept by the **app on the phone** (both sides
    sent with every command), not read from the unit; the unit's own Key-4
    airflows are device settings `44` / `45` (`M-WRG-II` only), already exposed
    in the Settings workspace as `keypad_key4_supply_airflow` /
    `keypad_key4_extract_airflow`.
  - Mode codes `7` (supply-only) and `10` (extract-only) exist in the device
    mode table and the "Key 4 program" parameter (`119`), which suggests a
    first-class device mode — but no local runtime register mapping for it is
    verified.
  - The unit normalizes multiples of `10 m³/h` into `200 + n` in `41101`
    (`HW-16` sweep), and the legacy mode word `41113` reads `0x09A9` for
    balanced manual, unbalanced, extract-only, and supply-only alike
    (`HW-12`), so the firmware does not expose a distinct directional mode
    nibble; an ordinary one-sided write may already look like the shortcut.
- **Verification plan** (tracked as
  [HW-17](HARDWARE_BACKLOG.md#hw-17--can-home-assistant-set-a-real-key-4-supply-only--extract-only-mode),
  test [H-16](LIVE_GATEWAY_TESTS.md#h-16--key-4-supply-only--extract-only-modes);
  required before any implementation):
  1. Write the app-style shortcut (`41120 = 4` + `200 + n/10` on one side +
     apply) from a scratch script on one released test unit and check in the
     **Meltem app** whether it shows `Abluft` / `Zuluft` as the active mode
     (rather than a plain manual airflow).
  2. Check `41100..41102` after the write and compare with a physical Key-4
     press and an app press (status decode already knows `4/0/203..207` and
     `4/205/0`).
  3. Check the wall-keypad LED for all three paths (physical press, app,
     Modbus) and record whether a Modbus-set mode can ever light it.
  4. Verify behavior on `M-WRG-S` (no physical Key 4) and on `-F`/`-FC` units.
  5. Confirm leaving the mode (back to Low/Medium/High, Auto, Manual) and
     interaction with Intensive, schedules, and sensor control.
- **If verification succeeds — implementation sketch:**
  - Add `supply_only` / `extract_only` quick-mode options (backend preset
    select + `RoomOverviewPayload.preset_options`), written via the verified
    shortcut path with the synced Key-4 airflow (fallback: current or default
    airflow).
  - Show them in the unified room-card Mode dropdown and the house-card Mode
    menu (house: skip units already in the requested mode, skip `M-WRG-S`
    without support), with the same imbalance / combustion-appliance warning as
    **Split**, and disable them while frost protection is active (like split
    writes).
  - Write confirmation via the existing status decode (`41100..41102`), not
    `41121` balanced readback; update README / CONTROLS / DASHBOARD docs.
- **If the unit cannot register it as a real mode:** keep the current behavior
  (one fan at `0` via **Split**), but consider exposing explicit
  *Supply only* / *Extract only* convenience buttons that simply apply the Key-4
  airflows through the normal one-sided write path, clearly labelled as
  emulated (no separate app mode, no keypad LED).
- **Related:** `#10` (cross-ventilation scenarios and guards), `#23` (away mode
  snapshot/restore must cover this mode), Settings keypad page (Key 4 airflows).

### 45. Optional external outdoor humidity sensor (and what it unlocks beyond charts)

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2026-12-31)
- **Idea:** Next to the global `outdoor_temperature_entity` (Settings →
  *DIN 1946-6 & building physics*), allow an optional **outdoor humidity**
  source: a `sensor` with `device_class: humidity`, or a `weather.*` entity
  (its `humidity` attribute; ideally one `weather` pick can also supply the
  temperature).
- **Why Meltem cannot provide it:** units measure outdoor-air **temperature**
  (`-F` and up) but only the humidity of the *supply air after the heat
  exchanger*, which is not outdoor humidity (and on enthalpy `E` exchangers
  it is additionally moisturized by the exchanger). Base units have no
  humidity sensor at all. An external source is the only true outdoor value.
- **What it unlocks (besides history curves and an `Outdoor 7.4 °C · 82 %` chip):**
  1. **True drying potential.** Today `dehumidification_possible` compares
     post-exchanger supply air with extract air. With outdoor temperature +
     humidity we can compute **outdoor absolute humidity** (g/m³, already
     available via `environment.absolute_humidity`) and compare it with the
     room's absolute humidity: "ventilating dries this room" / "ventilating
     adds moisture". This also works for **base units** once indoor humidity
     is available (`#42`) and for enthalpy exchangers where the current check
     is skewed.
  2. **Summer-condensation / cellar warning.** Warm, humid outdoor air in a
     cool room raises relative humidity on cold surfaces. With the existing
     per-room *cold surface* temperature sensor (`surface_relative_humidity`)
     we can warn "outdoor dew point is above this wall's temperature —
     ventilating now risks condensation" (orientation only, like **Mold
     risk**).
  3. **Smarter suggestions and guards.** Gate the Cross-ventilation Studio's
     *Summer night cooling* and *Purge stale air* suggestions (and `#10`
     scenarios, `#11` cooling automation) on outdoor absolute humidity / dew
     point, so cooling with very humid night air or "purging" a room with
     moister outdoor air is not recommended.
  4. **Whole-house hint.** A house-card chip / DIN-section hint such as
     "Outdoor air is drier than indoors — good time to ventilate" or "Outdoor
     air is more humid — keep ventilation low", derived from outdoor vs. mean
     indoor absolute humidity.
  5. **Optional derived entities for automations** (disabled by default per
     `ADR-13`, zero Modbus load): `Outdoor absolute humidity`, `Outdoor dew
     point`, and a gateway-level `Ventilation can dry rooms` binary sensor
     (outdoor vs. mean indoor absolute humidity), usable in blueprints. The
     *Bathroom humidity boost* blueprint could skip boosting when outdoor air
     is more humid than the bathroom.
  6. **Input for future control:** a gating signal for demand control (`#3`)
     and cooling/heat-retention automation (`#11`), avoiding humidity-blind
     decisions.
  7. **Exploratory:** a rough latent/enthalpy recovery estimate for `E`
     exchangers (outdoor RH vs. supply RH); low confidence, not a first-stage
     goal.
- **Suggested staging:**
  - **Stage 1 (`S`):** option + validation + options-flow / WS / diagnostics
    redaction parity with `outdoor_temperature_entity`; outdoor RH in the
    outdoor chip (whole-house card, climate chart) and as an optional dashed
    outdoor curve on the humidity tab (`% RH` / `g/m³` toggle already exists).
  - **Stage 2 (`M`):** outdoor absolute humidity / dew point helpers in
    `environment.py` (pure, unit-tested), improved drying-potential check,
    summer-condensation hint, and humidity gating of the cross-ventilation
    suggestions.
  - **Stage 3 (`M`):** optional derived entities and blueprint updates; hand
    the signals to `#3` / `#10` / `#11` when those are designed.
- **Design notes and caveats:**
  - Absolute humidity needs temperature **and** RH: use the Meltem outdoor
    sensor or the external temperature entity; with RH only, show RH but skip
    g/m³-based decisions.
  - Ignore unavailable / non-numeric / out-of-range (`0..100 %`) or stale
    readings; never block Modbus polling.
  - Sun- or wall-exposed outdoor sensors read too warm / too dry; document
    placement and keep every hint orientation-only (no automatic actions in
    Stage 1-2).
  - Keep it read-only and Modbus-free (unlike `#3`); redact the entity ID in
    diagnostics like the other external sensors.
- **Open questions:**
  - Accept `weather.*` entities (single pick for temperature + humidity) in
    addition to plain sensors? Likely yes: most users already have one. Picking
    a `weather.*` entity also opens a natural path for later read-only hints
    using **weather forecasts** (proactive night pre-cooling ahead of a hot
    forecast day) and **wind speed / gust / storm hints** (wind pressure on
    decentralized wall units and wind-aligned cross-ventilation) without adding
    more entity pickers.
  - Which thresholds/margins for "dries" vs. "adds moisture" (e.g. `≥ 1 g/m³`
    hysteresis) to avoid flapping hints?
- **Related:** `#42` (indoor room sensors, needed for base-unit drying
  potential), `#10` / `#11` / `#3` (consumers), existing
  `outdoor_temperature_entity` and per-room `surface_temperature_entities`.

### 46. Adopt DIN 1946-6 stages as the Low / Medium / High / Intensive presets

- **Priority:** `P3` · **Effort:** `M` · **Risk:** `Medium` · **Status:** open (added 2026-12-31)
- **Idea:** Map the four DIN 1946-6 ventilation stages onto the four quick
  levels of every unit so that the preset buttons deliver *exactly* the
  planned volume flows:

  | DIN stage | Meltem preset | Device tag |
  | --- | --- | --- |
  | `FL` moisture protection | **Low** (Key 1) | `13` `keypad_low_airflow` |
  | `RL` reduced ventilation | **Medium** (Key 2) | `14` `keypad_medium_airflow` |
  | `NL` nominal ventilation | **High** (Key 3) | `15` `keypad_high_airflow` |
  | `IL` intensive ventilation | **Intensive** (Key 5 / intensive) | `11` `intensive_airflow` |

  Surfaced as an explicit action such as **"Use DIN stages as presets"**
  (name tbd), most naturally in **Settings → DIN 1946-6 & building physics**
  (and/or the Device overview), with the house card's DIN section linking to
  it.
- **How it differs from what exists:** the interactive DIN stage cards on the
  house card (shipped) *temporarily* write a balanced per-room airflow once.
  This idea changes the **persistent presets stored in the units** (and shown
  in the Meltem app and on the wall keypad), so Low/Medium/High/Intensive
  everywhere — dashboard, app, keypad, schedules, automations — mean the DIN
  stages from then on.
- **Per-room split (design decision):** DIN `FL/RL/NL/IL` are *dwelling
  totals* in m³/h, while presets are *per unit*.
  - Today's stage cards split equally (`perUnitM3h`).
  - Better default when all room volumes are configured: split
    **proportionally to room volume**, falling back to equal split.
  - Possible later refinement: per-room weights / pinned values (e.g. bath
    gets a fixed minimum), but keep the first version simple.
  - Round to each profile's step (`M-WRG-II` 1 m³/h, `M-WRG-S` 10 m³/h) and clamp
    to the tag range `0..100`; always show the resulting **achieved total vs.
    DIN target** (e.g. `NL 133 m³/h → 130 m³/h`) so rounding or clamping is
    transparent. Use planner overrides when configured, formula values
    otherwise; unavailable until a living area (or planner values) exists.
- **Safety / UX guardrails:**
  - **Explicit, previewed, one-shot apply** — never silent sync. Show a table
    `Room | Low | Medium | High | Intensive` with `old → new` values and the
    achieved totals; admin-only; confirmation popout on desktop.
  - **Undo:** keep the previous preset values (e.g. HA `Store`) and offer
    *Restore previous presets*.
  - **Write path:** reuse the existing ordered, paced `set_unit_settings`
    machinery (Tier-1 tags, sequential per unit, bus-safe, with readback and
    per-unit result reporting); skip units that are offline/unsynced and report
    them, never block on one failing unit. Persistent NVM writes happen only on
    this explicit action (endurance of the unit's NVM is not documented, so no
    automatic re-sync loop).
  - Intensive **duration** (tag `12`) stays untouched; only the airflow is
    mapped. Key 4 / supply- and extract-only values (`#44`) are out of scope.
  - A mapping whose stages are not strictly ascending after rounding (for
    example `RL == NL` on tiny dwellings or `M-WRG-S` steps) must be flagged
    before applying.
- **Open questions:**
  - Is the 4:4 mapping above (`FL→Low, RL→Medium, NL→High, IL→Intensive`)
    what users expect? Alternative: `FL→Low, NL→Medium, IL→High` and keep a
    free Intensive. Make the mapping a documented default, possibly selectable.
  - After applying, should the dashboard show a **"Presets match DIN"** chip
    and warn when presets drift (manual edits, new unit, changed living area)?
    A drift hint is cheap; automatic re-application is **not** proposed.
  - Should units with different profiles or sensor-controlled automatic modes
    follow the same split? (Automatic/humidity/CO₂ curves keep their own
    min/max levels and are unaffected.)
- **Related:** shipped DIN stage cards and DIN settings (*Building physics*),
  Settings workspace keypad pages, Device overview *Copy settings*, `#44`
  (Key 4 modes), `#10` / `#11` / `#3` (scenarios and controllers will benefit
  from presets that match the planned flows).

### 47. Restore default values for device settings

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low`–`Medium` · **Status:** open, idea only (added 2026-12-31; not designed yet)
- **Idea:** In **Settings**, let users restore the **default values** of
  device settings, for example for the **keypad presets** (Low / Medium / High
  / Key 4) or the **app programs** (Interval, Temperature, Summer-Night), so
  experimenting with values can always be undone.
- **Starting point (fact only):** the persistent device settings already carry
  per-setting default values in their specifications
  (`device_settings.py`, `DEVICE_SETTING_SPECS`).
- **Open:** scope (single field, page, room, all rooms), confirmation and undo
  behavior, and the write path are intentionally left open until this is
  picked up.
- **Related:** `#46` (DIN stages as presets), Settings workspace pages, Device
  overview *Copy settings*.

### 48. Heating-active / heating-season gating for heat-recovery energy and savings

- **Priority:** `P3` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Problem:**
  - Today `heat_recovery_power` in `environment.py` (and therefore the
    `heat_recovery_energy` kWh integrators in `thermal_energy.py`) counts
    sensible recovered heat whenever `extract_air_temperature >
    outdoor_air_temperature` and both fans run — including cool summer evenings
    or transitional days when the building's heating system is off (and heat
    retention may actually be undesirable).
  - That inflates cumulative recovered-heat totals and would skew the heating
    cost savings planned in `#32`.
- **Idea:**
  - Add an optional **heating-active** input under **Settings → Building
    physics**: either a HA `binary_sensor` / `climate` entity (`hvac_action ==
    "heating"` or heating-mode active), or a simple outdoor heating-limit
    threshold (e.g. rolling 24 h mean outdoor temperature below a configurable
    limit such as `15 °C`, default off/always-on for backwards compatibility).
  - Either gate `heat_recovery_energy` accumulation when heating is inactive or
    surface a separate "effective heating-season recovery" metric so raw
    thermodynamic heat transfer remains visible while energy/cost savings stay
    honest.
- **Design notes:**
  - 100 % read-only with zero Modbus traffic; redact any configured entity ID
    in `diagnostics.py` and handle unavailable states safely.
  - Decide whether gating applies to existing `heat_recovery_energy` sensors
    (opt-in only when configured, zero breaking change by default) or as an
    additional derived figure in `#32`.
- **Related:** `#32` (heating cost savings in €), `#45` (outdoor weather
  source), `environment.py` / `thermal_energy.py`.

### 49. Optional read-only outdoor air-quality & pollen context

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Idea:**
  - Allow optional read-only external HA sensors for outdoor air quality —
    e.g. `PM2.5`, `PM10`, `AQI`, `O₃`, outdoor `VOC`, or pollen count — sourced
    either from a **nearby public air-quality/weather station** (e.g. UBA,
    WAQI, Sensor.Community, DWD pollen, which in some locations sits just a few
    hundred meters away) or from a **local façade sensor** (e.g. ESPHome
    `SEN55`/`SPS30`, AirGradient Outdoor, PurpleAir).
- **What it unlocks (read-only, zero Modbus traffic):**
  1. **Outdoor status chip & history overlay:** show outdoor PM2.5 / AQI /
     pollen alongside outdoor temperature (`#45` humidity) so users can see
     when outside air is degraded (winter PM inversions, summer afternoon ozone,
     nearby wood smoke, construction dust).
  2. **Cross-ventilation & purge hints:** surface a non-intrusive warning in the
     Cross-ventilation Studio and house recommendations (`#10`) when outdoor
     particulate or ozone load is elevated ("Outdoor air quality is poor —
     consider deferring intensive/cross-ventilation").
  3. **Filter-load context (exploratory):** roughly integrate `supply_airflow ×
     outdoor PM10/PM2.5` as an orientation-only particulate-load indicator
     alongside the fixed day-based filter timer so users can see why a filter
     may darken faster after a dusty season.
- **Important physics & UX caveats:**
  - **Filter class matters:** `M-WRG` units can run standard **G4** coarse
    filters, **F7** fine-dust/pollen filters, or **activated-carbon** filters.
    With **F7** filters, closed windows + filtered ventilation *protects*
    allergy sufferers from pollen — so high pollen must never emit a blanket
    "turn ventilation off" warning (unlike G4 or gases/ozone/smoke odors).
  - **Optical PM sensor fog false positives:** low-cost optical particle
    sensors (`SDS011`, `SPS30`, etc.) heavily over-read during fog or outdoor
    `RH > 80–85 %`; combine with outdoor RH (`#45`) or flag uncertain readings
    in hints/blueprints.
  - **Distance & latency:** regional APIs (5–30 km away, hourly averages) miss
    short local events (neighbor's wood stove, BBQ), whereas stations within a
    few hundred meters or façade sensors react much better; document the
    difference clearly.
  - Keep active pause/throttling actions out of the core integration and ship
    them as an explicit blueprint (`#50`) with bounded duration and indoor
    CO₂/RH safety overrides.
- **Related:** `#45` (outdoor humidity / `weather.*`), `#50` (outdoor
  smoke/PM pause blueprint), `#10` (cross-ventilation recommendations),
  `filter_maintenance.py`.

### 50. Additional external-sensor automation blueprints

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Idea:**
  - Expand `blueprints/automation/meltem_ventilation/` (currently 4 shipped
    blueprints) with focused, bus-safe blueprints that connect common Home
    Assistant household sensors to `meltem_ventilation` services without adding
    autonomous write loops or household-specific rules to the core integration:
    1. **Outdoor smoke / PM2.5 pause:** temporarily drop selected units to
       `Off` or `Low` for a bounded window (e.g. 30–60 min) on an outdoor
       PM2.5/VOC spike (local façade sensor or nearby station), with an
       optional outdoor-RH fog guard (`< 85 %`) and indoor CO₂/humidity safety
       override so air quality cannot degrade unchecked.
    2. **Quiet mode (TV / Home-Office meeting / sleep):** cap a room unit to a
       quiet airflow (e.g. `≤ 20–25 m³/h`) while a `media_player`, meeting
       binary sensor, or sleep mode is active, with optional pre-purge or
       post-ventilation recovery once it ends.
    3. **Air-conditioning coordination:** while a `climate.*` entity is
       actively cooling, keep participating units in balanced HRV operation at
       minimum hygienic airflow (letting the heat exchanger pre-cool warm
       outdoor air) and prevent energy-wasting cross-ventilation.
    4. **Indirect bathroom shower boost (base units):** trigger `intensive` or
       higher airflow on plain units without an internal humidity sensor using
       hot-water flow / pipe temperature or bathroom light duration (`> N min`).
    5. **Kitchen exhaust hood & wood-stove flue coupling:** detect an active
       exhaust hood via a smart-plug power sensor (optional temporary supply
       assist when no combustion appliance is present) or an active wood stove
       via a flue-pipe temperature sensor (force balanced operation / block
       unbalanced extract), always with a prominent disclaimer that HA
       automations never replace a certified differential-pressure safety
       switch.
- **Assessment:**
  - High everyday utility with minimal maintenance risk; blueprints stay
    transparent in Home Assistant automation traces, respect user-chosen
    thresholds and filter classes, and are already schema- and
    runtime-validated by `tests/components/meltem_ventilation/test_blueprints.py`.
- **Related:** `#3` (demand control), `#10` (fireplace guard & quiet scenes),
  `#11` (summer cooling), `#31` (acoustics), `#49` (outdoor air quality).

### 51. Radon-safe pressure guard & ventilation boost

- **Priority:** `P4` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Idea:**
  - For homes in radon-prone areas using a Home Assistant radon sensor (e.g.
    Airthings, EcoQube) in the basement or ground floor:
    1. **No negative pressure:** prevent or warn against extract-heavy /
       unbalanced operation in affected floors/zones because indoor
       underpressure draws radon soil gas into the building.
    2. **Radon-triggered boost:** raise balanced (or slight positive-pressure)
       airflow when radon exceeds a configurable `Bq/m³` threshold (e.g.
       `> 100 Bq/m³`, aligned with WHO/BfS reference levels), with hysteresis
       and coarse write pacing to stay gentle on the 868.3 MHz bus.
- **Approach:**
  - Start as an opt-in automation blueprint (part of or alongside `#50`) using
    existing `set_airflow` controls; optionally add a negative-pressure warning
    in the Cross-ventilation Studio (`#10`) if a radon guard is enabled.
- **Assessment:**
  - Clear, physically grounded health benefit for affected households, though
    relevant only to a narrow subset of installations (`P4`).
- **Related:** `#9` (floor awareness), `#10` (cross-ventilation pressure
  guards), `#50` (external-sensor blueprints).

### 52. Room micro-trends (`↘ → ↗`) for humidity and CO₂

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Idea:**
  - Track a lightweight in-memory short-window delta (zero extra Modbus reads)
    for per-room humidity and CO₂ inside the coordinator and surface subtle
    directional trend arrows (`↘`, `→`, `↗`) on Overview room cards and in
    `meltem-climate-matrix-card` so users can immediately tell whether room air
    quality is improving or worsening without opening a history chart.
- **Design notes & guardrails:**
  - Keep trend computation purely in-memory with a deadband/hysteresis window
    so sensor noise does not flicker arrows.
  - Pair every directional arrow with a localized `.mv-sr-only` label
    ("rising", "steady", "falling") and RTL-aware glyph handling so direction
    semantics remain clear across screen readers and RTL locales.
- **Related:** `meltem-room-card`, `meltem-climate-matrix-card`,
  `coordinator/` in-memory state.

### 53. Cross-Ventilation Studio inline current→target flow & Swap direction placement

- **Priority:** `P3` · **Effort:** `S` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Idea:**
  - Show live-to-target airflow (`current → target m³/h`) inline on each room
    row inside `meltem-cross-ventilation-card` and move the **Swap direction**
    action directly into the room list header so users can scan role
    assignments and flip supply/extract groups in one place.
- **Assessment:**
  - Compact layout improvement that reduces eye travel between the room list
    and the footer/preview controls while keeping the preview and imbalance
    guards intact.
- **Related:** `#10` (cross-ventilation scenarios & guards), `#16`
  (cross-ventilation favorites).

### 54. Drag-and-drop (`⋮⋮`) room reordering in Settings

- **Priority:** `P3` · **Effort:** `S`–`M` · **Risk:** `Low` · **Status:** open (added 2027-01-02)
- **Idea:**
  - Add a pointer drag handle (`⋮⋮`) to custom room rows in
    `meltem-integration-settings-card` (**Dashboard & room order**) so users
    with many rooms can drag rooms directly into their preferred order.
- **Accessibility guardrail:**
  - Keep the existing `↑` / `↓` buttons and full keyboard reordering intact to
    preserve strict WCAG 2.2 SC 2.5.7 (Dragging Movements) single-pointer
    parity, with clear focus management and live-region announcements after
    each move.
- **Related:** `meltem-integration-settings-card`, `UI_STYLE_GUIDE.md`.

### 55. Admin-only one-click activation of disabled 230 V external-input entities

- **Priority:** `P3` · **Effort:** `S` · **Risk:** `Medium` · **Status:** open (added 2027-01-02)
- **Idea:**
  - Add an optional admin-only WebSocket helper invoked from the **External
    230 V input** page in `meltem-unit-settings-card` so administrators can
    enable the 3 disabled-by-default 230 V external-input entities directly in
    one click instead of leaving the Settings workspace for the Home Assistant
    device page.
- **Security & bus-load guardrails:**
  - Must require an explicit admin click (never auto-enable entities on page
    open or setup), fail closed for non-admin users (`is_admin is True`), and
    be covered by `tests/components/meltem_ventilation/test_security_surface.py`.
  - Clearly disclose the additional Modbus polling cost next to the action
    before the administrator enables the entities.
- **Related:** [ADR-13](ADRS.md#adr-13-streamlined-default-entity-set-with-coordinator-backed-dashboard-and-opt-in-automation-entities),
  `meltem-unit-settings-card`, `ws_api.py`.
