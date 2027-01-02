# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Built-in Meltem dashboard & 12 custom cards:** Automatically adds a
  ready-to-use **Meltem** dashboard to the Home Assistant sidebar in English or
  German (matching your user profile), with light/dark theme support,
  consistent configurable room sorting across all tabs (**Floor & Name**
  default, **Alphabetical**, **Modbus ID**, or **Custom** order), persisted
  accordion disclosure states across browser reloads, and no extra Modbus reads.
  You can show or hide the dashboard live under **Settings** → **Dashboard &
  room order** (or **Configure** → **Dashboard settings**), or add any of the
  12 cards individually from the Card Picker:
  - **Whole-house control (`custom:meltem-house-control-card`):** Isometric
    whole-house airflow and balance visualization with smooth laminar intake
    and exhaust streams, translucent cross-ventilation pass-through view,
    theme-adaptive sky and foliage accents, net-balance badge and pressure bar,
    outdoor temperature (with optional external outdoor sensor fallback) and
    filter status, unified whole-house **Mode** dropdown (**Low**, **Medium**,
    **High**, **Auto**, plus operating modes), distinct deep-orange
    **Intensive** indicator, desktop popouts for coupled or split **Custom**
    airflow and **All off** confirmation, quick-launch **Cross-ventilation**
    favorites, and interactive DIN 1946-6 stage cards (highlighting all
    fulfilled stages with one-click balanced target application and concise
    inline stage explanations).
  - **Room control (`custom:meltem-room-card`):** Adjust supply and extract
    airflow directly in `m³/h`, switch between **Linked** and **Split**
    airflow, inline one-tap balance equalization, unified **Mode / Quick mode /
    Weekly schedule** dropdown (showing live synced `m³/h` targets, operating
    modes across all profiles, and direct link to schedule setup when empty)
    paired with a one-tap **Intensive** toggle, optimistic target-airflow
    feedback immediately on quick-mode and intensive changes, top-right power
    toggle, and live room climate and command confirmation (`full`, `compact`,
    and `tile` layouts).
  - **Cross-ventilation studio (`custom:meltem-cross-ventilation-card`):**
    Assign rooms to supply or extract, preview house balance in the isometric
    cross-ventilation stage with smart suggestions and frost/offline
    protection, save browser favorites, and return to balanced or
    sensor-controlled ventilation in one tap.
  - **Heat recovery (`custom:meltem-heat-recovery-card`):** Live 4-airstream
    heat-exchanger schematic with hexagonal core, laminar airstreams aligned
    directly to outdoor, exhaust, extract, and supply temperatures, central
    efficiency indicator, split-flow status badge when unbalanced, temperature
    gain, and dehumidification status.
  - **Climate history & room overview (`custom:meltem-climate-chart-card`,
    `custom:meltem-climate-matrix-card`):** Interactive `6h` / `24h` / `7d` /
    `30d` / `1y` (`365d`) charts for airflow (whole-house totals + per-room
    comparison, time-weighted mean, clickable/toggleable DIN 1946-6 `FL`/`NL`
    reference lines with automatic Y-axis rescaling, and `6h`/`24h` Intensive /
    Frost / Cross-vent status bands), temperatures / exhaust (whole-house
    summary and room comparison, including plain-unit exhaust houses and
    external outdoor temperature sensor fallback), humidity, CO₂, VOC, and heat
    recovery efficiency, remembering your last chosen metric, time range, and
    sub-view per scope, plus a compact room comparison table.
  - **Settings workspace (`custom:meltem-integration-settings-card` & 4th
    top-level `Settings` tab):** Dedicated split-pane Settings workspace
    combining **Integration & dashboard** settings (Dashboard & room sorting,
    DIN 1946-6 & building physics + external outdoor temperature sensor, Filter
    maintenance, and **Advanced & gateway** with admin **Gateway management &
    unit pairing** — 4-step Pairing Wizard, timezone sync, confirmed soft-reboot,
    and collapsible **Paired ventilation units** unbind list — alongside live
    Modbus request throttling, direct **Gateway device** / Home Assistant
    integration links, and optional project support footer) with **Devices &
    schedules** (**Device overview** comparison table plus an auto-collapsing
    per-room tree giving every device category — **Keypad & intensive**, **App
    programs**, **Cross-ventilation**, **Standby & LEDs**, **Sensor curves**,
    **External 230 V input**, and **Weekly schedule** — its own page with direct
    **Device page**, **Open room**, and admin **Unbind from gateway…**
    actions). Also available standalone via the Card Picker.
  - **Unit settings (`custom:meltem-unit-settings-card`):** Available on all
    unit profiles (both flat single-section mode inside the Settings workspace
    and 6-section collapsible mode standalone/on room subviews), covering
    persistent keypad presets ordered by physical Keys 1–5 (with Key 5
    intensive on `M-WRG-II`) and keypad lock, local app programs (Interval,
    Temperature, Summer-Night), hardware cross-ventilation defaults, standby,
    acoustics & `M-WRG-II` LED on-times, visual humidity/CO₂/2-sensor VOC
    control curves, and optional 230 V external input settings, saving changes
    together in native device units with contextual room-to-room copy popout.
  - **Weekly schedule (`custom:meltem-schedule-card`):** Unified 7-day 24 h
    weekly timeline with today pre-selected, overnight carry-over context,
    contextual desktop popouts for switchpoint add/edit/copy, delete and clear
    controls, weekly schedule toggle, and room-to-room schedule copy.
  - **Device overview (`custom:meltem-device-config-hub-card`):** Whole-house
    comparison table for persistent device settings and weekly schedules with
    sequential **Copy settings** popout (copying settings and/or schedules from
    a chosen source room to selected rooms) and synchronized room selection with
    unsaved-changes protection.
  - **Filter maintenance & system health (`custom:meltem-filter-maintenance-card`,
    `custom:meltem-system-health-card`):** Remaining filter-life bars and
    remaining-day countdowns sorted by urgency (with clean empty-gateway
    onboarding), gateway hardware identity and clock/NTP status badge, gateway
    connection metrics, per-unit communication health, admin unit self-test,
    cumulative diagnostic counters, and diagnostic shortcuts (including
    **Report a problem**).
  - **Dashboard export (`meltem_ventilation.export_dashboard_config`):** Export
    the generated dashboard or any individual view (`overview`,
    `cross-ventilation`, `climate`, `maintenance`, `settings`, `device-config`,
    or `room`) as editable YAML or JSON.
- **100% offline commissioning, gateway management & extra comfort settings:**
  - **Day-1 empty gateway (`0` units) & local RF unit pairing / unbinding:**
    Set up a brand-new or empty `M-WRG-GW` gateway directly (via USB
    auto-discovery or manual setup) with a `20 s` liveness heartbeat, pair new
    ventilation units 100% locally without the Meltem app or cloud via either
    **Settings → Advanced & gateway → Pair unit** (4-step Pairing Wizard,
    opened automatically on empty gateways) or **Settings → Devices & services →
    Meltem Modbus → Add unit → Pair new ventilation unit** (supporting
    DataMatrix / R-code P2P and Broadcast modes, automatic `M-WRG-II` →
    `M-WRG-S` detection, multi-tab rehydration, and Step 4 Undo), and unbind
    units atomically (**Unbind from gateway…** in **Settings → Advanced &
    gateway → Paired ventilation units** or each room's `⋮` menu) with
    automatic Home Assistant subentry and metadata cleanup.
  - **Gateway timezone/DST sync, NTP clock diagnostics & hardware identity:**
    Sync Home Assistant's timezone and EU daylight-saving rules locally to the
    gateway (**Sync timezone** under **Settings → Advanced & gateway** or
    admin-only `meltem_ventilation.sync_gateway_time_settings`, using
    winter-standard offsets for EU DST zones to prevent summer double-offsets),
    display live clock/NTP status (`Clock synced`, `No NTP`, `Timezone
    mismatch`, `Clock drift`) and cached gateway hardware/firmware build dates,
    and include cached `gateway_identity`, `gateway_clock`, per-unit
    `software_build_date`, and read-only `available_internal_sensors` in
    diagnostics downloads without extra Modbus traffic.
  - **Admin-only gateway soft-reboot:** Perform a non-destructive ~3 s
    soft-reboot of `M-WRG-GW` via **Settings → Advanced & gateway** (**Reboot
    gateway…**), disabled-by-default `button.<gateway>_soft_reboot`, or
    `meltem_ventilation.reboot_gateway` — preserving all RF pairings,
    schedules, and settings while permanently blocking destructive factory
    resets and gateway cloud credentials.
  - **Three extra comfort device settings (`21–33` per profile):** Added
    `switch.<unit>_keypad_enabled` (physical unit keypad lock, all profiles)
    and `M-WRG-II` LED on-time controls (`number.<unit>_mode_led_on_time` and
    `number.<unit>_status_led_on_time`, `0..180 s`) across entities and
    `meltem-unit-settings-card`.
- **100% cloud-free Meltem App parity (persistent device settings, local app
  programs & on-device weekly schedules):**
  - **Persistent device settings:** Provides 21–33 profile-gated persistent unit
    settings (keypad `Low`/`Medium`/`High`/Key 4, physical keypad lock,
    intensive airflow & duration, hardware cross-ventilation defaults, standby
    pause/sample/flaps, filter buzzer, `M-WRG-II` mode/status LED on-times,
    Interval/Temperature/Summer-Night program parameters, and 2-sensor VOC
    settings) directly in the built-in dashboard and as opt-in configuration
    entities on each unit's device page, loading keypad presets and intensive
    settings first, syncing the remaining settings gently in the background
    during idle bus intervals, and caching them across restarts without extra
    history database attributes.
  - **Local app programs, external override badges & writable weekly schedule
    toggle:** Promoted `select.<unit>_sensor_control` to **all** unit profiles
    with writable **Interval**, **Night ventilation**, and (on humidity
    profiles) **Temperature program** modes, displayed active app programs and
    **External override** badges in the room card with no extra Modbus
    requests, and added a primary household `switch.<unit>_weekly_schedule`
    entity to arm and disarm on-device weekly schedules directly.
  - **Full on-device weekly schedule editing & 7 new service actions:** Added
    `meltem_ventilation.sync_device_settings`,
    `meltem_ventilation.copy_device_settings`,
    `meltem_ventilation.get_schedule`,
    `meltem_ventilation.set_schedule_point`,
    `meltem_ventilation.delete_schedule_point`,
    `meltem_ventilation.clear_schedule`, and `meltem_ventilation.copy_schedule`
    with pre-mutation slot verification (including advanced
    `expected_day`/`expected_hour`/`expected_minute` concurrency-guard options
    in the Home Assistant service UI), auto-sort/compaction handling,
    auto-disarm on clearing an armed schedule, and bus-safe per-step lock
    yielding with diff/skip bulk copy.
- **DIN 1946-6 ventilation concept check & air change rate:** Configure living
  area, thermal insulation level, optional specialist planner targets (with
  monotonic `FL ≤ RL ≤ NL ≤ IL` validation across formula and planner values),
  optional external outdoor temperature sensor fallback, and per-room volumes
  live under **Meltem → Settings → DIN 1946-6 & building physics** (or
  **Configure → Building physics & ventilation concept**, without restarting the
  Modbus link) to show a compact DIN 1946-6 status trigger on the whole-house
  card that opens a modal dialog with the reached level, 4-segment
  `FL | RL | NL | IL` stage progress bar, interactive 4-stage cards
  highlighting all fulfilled levels with concise descriptions and one-click
  balanced target application, automatic whole-house air change rate in `h⁻¹`
  when all room volumes are configured, per-room air change rate chips with
  directional band indicators in `h⁻¹`, and a sustained under-ventilation hint
  alongside optional disabled-by-default **DIN 1946-6 nominal ventilation
  coverage** and per-room **Air change rate** sensors.
- **Room dew point & mold-risk indicator:** Derived locally from existing
  extract-air temperature and humidity readings on `-F`, `-FC`, and `O/VOC-AUL`
  units with zero extra Modbus traffic — adds touch- and keyboard-visible dew
  point (`DP` / `TP`) readouts and consistent humidity / **Mold risk**
  orientation highlighting (with non-color icons and screen-reader labels)
  across room (`full`, `compact`, `tile`) and climate-matrix views, optional
  disabled-by-default **Extract air dew point** and **Mold risk** sensors, and
  optional external cold-surface temperature sensor binding (redacted in
  diagnostics downloads) for refined surface-humidity and dew-point margin
  estimates.
- **DIN 1946-6 half-year filter check reminder & heating-season hint:**
  Recommends inspecting or replacing filters halfway through the annual cycle
  (default `182` days remaining, or a custom `30–330` day threshold,
  configurable or disableable live under **Configure** → **Filter maintenance
  & reminders** with zero extra Modbus traffic), with an optional autumn
  pre-heating-season tip (September–October when replacement falls in winter),
  one-tap admin **Mark checked** acknowledgement
  (`meltem_ventilation.acknowledge_filter_check`), a
  `meltem_ventilation.filter_check_recommended` automation trigger and
  condition, and an optional disabled-by-default **Filter check recommended**
  diagnostic binary sensor.
- **Automatic filter-change history & built-in Meltem maintenance guide:**
  Automatically detects filter replacements when a unit's filter countdown
  resets and persists change timestamps and remaining-days transitions locally
  in Home Assistant (surfacing the latest detected change on the optional
  disabled-by-default **Last filter change** sensor and expandable per-unit
  history on units with multiple detected changes), paired with a compact
  series-aware Meltem filter & maintenance reference guide (`M-WRG-II` and/or
  `M-WRG-S / M-WRG-K`, with series tabs on mixed setups, end-disc color
  coding, recommended standard kits, safety rules, and direct links to the
  official Meltem Online Shop) in `custom:meltem-filter-maintenance-card`.
- **Unit self-test (`meltem_ventilation.run_self_test` & System Health card):**
  Opt-in sequential airflow test (`20 → 50 → 80 m³/h`) for one or all units
  with tolerance checks, frost/fault/intensive safety guards, automatic state
  restoration, and results in the System Health card and diagnostics download.
- **Report a problem link:** Admin shortcut in the System Health card that
  opens a prefilled GitHub bug report with redacted Home Assistant, Python,
  integration, and gateway firmware versions, gateway clock and connection
  summary, anonymized unit hardware/mode/RF health, and any recent self-test
  summary.
- **Link supply and extract air switch:** Added a per-unit switch (off by
  default) that keeps supply and extract airflow balanced in one command when
  adjusting either fan.
- **One-step repair flow for new units:** Newly paired units on the gateway now
  appear under **Settings** → **System** → **Repairs** so you can add them in
  one step.
- **Ready-to-import Home Assistant automation blueprints:** Added four
  schema- and runtime-tested blueprints under
  `blueprints/automation/meltem_ventilation/` with one-click My Home Assistant
  import links in `README.md` and `docs/AUTOMATION_EXAMPLES.md`: **Bathroom
  humidity boost** (built-in or external humidity sensor with hysteresis,
  safety timeout, and optional intensive switch), **Pause ventilation when
  window opens** (multi-contact grace delays and automatic restore), **Away and
  vacation mode** (`zone.home`, `person`, or `input_boolean`, restart-safe),
  and **Filter, fault, and offline notifications** (native
  `meltem_ventilation.filter_change_due` trigger, optional half-year filter
  check, device/data-health faults, and offline alerts).
- **Dashboard guide & documentation:** Added
  [docs/DASHBOARD.md](./docs/DASHBOARD.md), refreshed the Home Assistant
  integration icon and adaptive light/dark README banner and architecture
  diagram, and updated [README.md](./README.md) with light/dark screenshots.

### Changed

- **Weekly schedule clarity & controls:** Made disabled weekly schedules
  visually distinct with an inline status note, added the overnight carry-over
  pattern to the timeline legend, added a current-time marker on today's
  timeline, and separated **Clear all** from **Refresh** to reduce accidental
  clears.
- **Settings & device settings usability:** Added a live preview of calculated
  DIN 1946-6 target airflows and total room volume in **DIN 1946-6 & building
  physics**, hid the wall-temperature sensor column when no room has a humidity
  sensor, added clearer labels and units on quick-select duration buttons and
  filter/Modbus hints, explained standby sampling intervals in **Standby,
  Acoustics & LEDs**, added an airflow preview and trigger-to-run-on timing
  summary to **230 V External Input**, and placed saved-value checkmarks inline
  next to each setting readout without shifting the layout.
- **Whole-house DIN overview & Climate view layout:** Displayed DIN 1946-6
  airflow targets consistently as whole numbers, showed a calm **Ventilation
  off** status when ventilation is intentionally switched off (while still
  surfacing the sustained under-ventilation warning after 6 hours below
  moisture protection), clarified how per-room volumes affect air change rate
  calculations, placed the live room climate overview and heat-recovery cards
  above the 24-hour history chart on the **Climate** tab, softened the
  heat-recovery dehumidification tile, and cleaned up `CO₂` and split-airflow
  formatting in the room climate overview.
- **Filter maintenance & System health clarity:** Changed filter progress bars
  to show remaining filter life (`100 %` fresh down to `0 %` when due),
  consolidated repeated half-year filter inspection reminders into a single
  banner with compact per-room confirmation buttons, and stopped showing
  disabled optional sensors as permanently waiting read groups on the **System
  health** card.
- **Calm post-restart initialization state & faster startup recovery:** Right
  after a Home Assistant restart or integration reload, all dashboard cards now
  show a calm **Initializing…** state while initial readings are collected
  instead of flashing temporary offline errors, recover faster when a unit's
  first readings arrive right after startup, and pause the System Health
  self-test start button until initial startup readings finish so test results
  remain reliable. A real gateway disconnect or unresponsive unit continues to
  surface immediately once detected.
- **Clearer gateway-offline & error states across all dashboard cards:**
  When the Meltem gateway disconnects, the **Overview** and **System** tabs now
  surface the gateway outage once instead of cascading duplicate offline and
  stale-data alerts for every room. System Health translates connection and
  unit timeouts into clear English and German messages (with an expandable
  admin-only **Technical details** view for redacted error strings and a
  collapsed summary when every read group of a unit is stale), and every
  dashboard card shows a single calm **Gateway offline** indicator rather than
  repeating per-room unavailable banners while still highlighting individual
  offline units whenever the gateway itself is connected.
- **Streamlined default entity set (~60 % fewer default entities per unit):**
  Newly configured gateways and units now enable only everyday ventilation
  controls, live measurements, and core alerts by default (`15–23` entities per
  unit depending on model profile, plus `4` gateway entities). Secondary
  configuration entities (persistent unit settings and humidity/CO₂ control
  curves), derived helpers (**Airflow balance**, **Dehumidification possible**),
  and optional diagnostics (**Data health**, **Connected device count**) now
  start disabled by default to keep Home Assistant device pages tidy and reduce
  Recorder database noise. The built-in **Meltem** dashboard continues to show
  and edit every setting, schedule, and system-health detail directly without
  requiring those entities to be enabled; any disabled entity can be enabled in
  one click on the unit or gateway device page for automations or
  dashboard-free use, and existing installations keep already-enabled entities
  untouched.
- **Breaking — Minimum Home Assistant version:** Requires Home Assistant
  `2026.12.3` or newer.
- **Setup, rescans, and repairs:** Added a serial port picker with clearer
  connection errors, marked Modbus TCP (MBAP) as experimental, renamed **Scan
  for new units** to **Rescan gateway units** (now keeping missing units by
  default), improved model-profile hints and `M-WRG-S` detection, and grouped
  multiple missing sensors on one unit into a single repair notice.
- **Entities, services, and translations:** Moved **Sensor control** to primary
  **Controls** and **Filter change due** to **Diagnostics**, switched 10 %
  control-level numbers to sliders, used each unit's renamed Home Assistant
  device name across gateway attributes, added state-aware icons and clearer
  English/German labels, lowered the `set_cross_ventilation` default airflow
  from `50` to `30 m³/h`, and excluded the gateway device from filter
  automation pickers.
- **Lower gateway traffic & database writes:** Stopped polling opt-in
  disabled-by-default room diagnostic and operating-hours entities until
  enabled in Home Assistant (saving ~18 requests/min and 12 requests/hr on a
  6-unit installation while still polling gateway RF link health once per
  minute), eliminated redundant `data_health` recorder rows on routine healthy polls, excluded volatile fan and gateway-transport
  attributes from the recorder, and added a recorder footprint guide to
  [docs/DIAGNOSTICS.md](./docs/DIAGNOSTICS.md).
- **Administrator permissions & security hardening:** Required Home Assistant
  administrator rights to change unit configuration settings, reset gateway
  diagnostic counters, run unit self-tests, or export dashboard configuration
  while keeping everyday ventilation controls and automations available to
  non-admin users, tightened dashboard and service input validation, applied
  consistent connection-secret redaction across all dashboard action errors
  (including self-test and filter-check actions), and broadened privacy
  redaction in diagnostics downloads (documented in
  [SECURITY.md](./SECURITY.md)).
- **Windows High Contrast / Forced Colors accessibility:** Added native
  high-contrast styling and unified form-control and divider-list styles across
  all Meltem Lovelace cards so borders, selection states, dropdowns, and
  dividers remain clearly legible when Windows High Contrast Mode (Forced
  Colors) is enabled.
- **Localized errors, terminology polish & resilient dashboard loading:**
  Localized dashboard and service error messages in German and English,
  polished English and German terminology, typography, and room, filter, and
  system-health card layouts, added safe fallback dashboard views, and hardened
  confirmation prompts, RTL keyboard navigation, card loading placeholders, and
  live dashboard updates.
- **More resilient per-unit self-tests:** Increased the per-step self-test
  timeout from 30 seconds to 45 seconds and added a single automatic midpoint
  command retry when a unit has not yet responded, improving reliability over
  busy wireless links.

### Removed

- **Unused community locales:** Removed the 8 unused community translation files
  (`ar`, `es`, `fr`, `it`, `pl`, `pt`, `tr`, `uk`) to focus maintenance on
  English (`en`) and German (`de`). Other languages automatically fall back to
  English.

### Fixed

- **Partial missing temperature readings (`M-WRG-S (-F)`):** Fixed a single
  missing temperature reading (for example `outdoor_air_temperature` on an
  `M-WRG-S` with humidity sensor) causing the entire temperature group to fail,
  making all temperature sensors and derived dew-point, mold-risk, and
  absolute-humidity sensors unavailable and flagging **Data health** (`#113`).
  An individual missing temperature reading now reports `unknown` while keeping
  the unit's remaining valid temperatures available; units reporting no valid
  or out-of-range temperatures still flag the temperature group as failed.
- **Transient readback mismatch on airflow changes:** Prevented false
  **Readback mismatch** warnings right after switching between balanced,
  unbalanced, quick-mode, or sensor-controlled airflow while the gateway's
  wireless status registers are still finishing their update; genuine
  mismatches after the brief confirmation window continue to be reported.
- **Transient room airflow divergence flicker:** Removed the separate measured
  airflow row from room cards with sliders (relying on the slider's live
  measured-airflow marker and hover tooltip instead) and suppressed brief
  divergence notices while fans ramp to a new target.
- **Detecting powered-off or RF-silent units:** Polled gateway RF link health
  once per minute per unit so a powered-off or out-of-range unit no longer
  appears healthy with frozen cached readings: **Data health** warns after 10
  minutes without radio contact, the unit's measurements and controls become
  unavailable once the gateway reports RF communication loss after 30 minutes
  (matching the official Meltem app), flow polling slows down until radio
  contact returns, and **RF communication status** stays available during the
  outage so the cause remains visible.
- **Stopping intensive ventilation reliably & external override handling:**
  Fixed stopping intensive ventilation failing with a mismatch ("expected off,
  unit reports on") after a gateway restart or when intensive was started from
  the Meltem app or wall keypad by restoring the known pre-override base mode
  together with the intensive stop command in the same write. Distinguished
  non-intensive external overrides from intensive ventilation so they no longer
  falsely appear as intensive, disabled the intensive toggle with an
  explanation while an external override is active, and annotated preserved
  quick-mode presets with *"Applies after override"*.
- **Intensive ventilation restarting by itself:** After an intensive override
  ends on its own, the next manual, sensor-control, or unbalanced airflow
  command no longer starts it again.
- **Modbus polling & command confirmation:** Improved gateway outage and
  startup recovery, prevented missed or premature command confirmations during
  intensive ventilation, and improved humidity profile detection during setup.
- **Setup, repairs, entities & services:** Kept stored firmware versions and
  **Link supply and extract air** intact across reloads, validated control
  writes and thermal energy calculations more strictly, prevented duplicate
  addresses during rescans, fixed `entity_id: all` and exclusion targeting in
  services, and hardened privacy redaction in diagnostics downloads.
- **Release archive blueprints:** Included automation `blueprints/` in GitHub
  Release ZIP archives so manual ZIP installations ship all blueprints
  alongside the integration.
- **Lifecycle, diagnostics & dashboard reliability:** Preserved unit
  self-test airflow restoration during config-entry unload, cleaned up partial
  platform setups and minor-version downgrades safely, eliminated blocking
  startup reads and duplicate live-update or sidebar listener leaks, made
  diagnostics serialization cycle-safe during shutdown, and hardened automation
  entity-registry filtering.
- **Dashboard tooltips above neighboring cards:** Rendered card tooltips above
  neighboring cards and clipped sections so open tooltips never get cut off,
  with automatic scroll dismissal and RTL support.
- **Scoped IPv6 diagnostics redaction:** Fixed a Python 3.14.4
  `AddressValueError` when redacting link-local IPv6 gateway hosts with zone
  IDs (such as `fe80::1%eth0`) in diagnostics downloads.
- **Schedule, self-test, soft-reboot & shutdown safety:** Prevented automatic
  retries on non-idempotent schedule and gateway node commands, switched
  schedule switchpoint edits to add-before-delete with rollback on failure,
  added clean Home Assistant shutdown handling for active self-tests and
  uncommitted unit pairing, shielded gateway soft-reboot disconnect and
  self-test airflow restoration against cancellation, and blocked unbalanced
  airflow or cross-ventilation commands when units are offline or in frost
  protection.
- **Access control & privacy hardening:** Restricted integration-settings
  WebSocket queries and subscriptions to administrators, hid administrator
  gateway and unit metadata from non-admin System Health views, removed unit
  setup codes from default device names, validated internal settings links, and
  fixed saving integration settings when custom filter reminder days are
  disabled.
- **Heat-recovery physics, filter history & blueprints:** Accounted for cold
  outdoor infiltration air in heat-loss and heat-recovery efficiency during
  unbalanced frost-protection operation, preserved last valid absolute humidity
  during partial poll errors, required two consecutive readings before logging
  an automatic filter replacement, enabled **Filter check recommended** by
  default so the built-in filter check trigger works immediately, fixed
  contradictory filter-check acknowledgement attributes, and hardened all four
  automation blueprints against Home Assistant restarts and temporary sensor
  outages.
- **High-contrast visibility, theme reactivity & layout fixes:** Fixed
  black-on-black active controls and weekly schedule blocks in Windows High
  Contrast mode, ensured dashboard cards react to in-place theme and locale
  updates, restored multi-unit Card Picker previews for single-room cards, and
  fixed mid-letter text clipping and unnecessary room-name truncation in
  climate and settings cards.
- **Overlays, mobile dialogs, touch sliders & custom themes:** Promoted room
  and house mode menus to the browser top layer with viewport-aware flipping
  and scrolling so menus never clip off-screen, gave all modal dialogs a sticky
  header/footer layout so action buttons remain reachable on landscape phones,
  fixed touch track taps and minimum-value fill bars on airflow sliders,
  stopped tooltip `Escape` presses from closing parent dialogs, guaranteed
  opaque floating menus and improved contrast on custom and translucent themes,
  and isolated unit strings properly in right-to-left layouts.
- **Gateway pacing, large-installation scaling & dashboard efficiency:**
  Switched Modbus request pacing to start-to-start timing while preserving the
  inter-frame quiet floor, scaled read-staleness and warmup thresholds for
  large 8–16 unit installations, serialized persistent store flushes, and
  introduced shared topic-scoped WebSocket push streams with automatic
  reconnect recovery.
- **Write confirmation, DIN 1946-6 consistency, recorder load & native services:**
  Coalesced rapid airflow slider writes so intermediate values in flight no
  longer trigger false readback mismatches, preserved base-mode writes made
  while intensive ventilation is active, aligned DIN 1946-6 stage targets and
  attainment checks on whole integer `m³/h` values with a `15 m³/h` floor for
  `M-WRG-S` units, throttled heat-recovery and heat-loss energy sensor state
  writes to cut recorder database churn while preserving sub-Wh accuracy, added
  mold-risk hysteresis smoothing, corrected `M-WRG-S` dual-filter cartridge
  part guidance (`2× 200095`), persisted cross-ventilation favorites on the
  Home Assistant backend for multi-device sync, added the admin-only
  `cancel_self_test` service and optional `entry_id` targeting across gateway
  services, added a disabled-by-default **Clock status** gateway diagnostic
  sensor, and applied native restart, humidity, and CO₂ device classes.
- **Dashboard cards, zoom/mobile polish, settings safety & chart reliability:**
  Updated the isometric house visualization to theme-adaptive colors and
  smoother desktop/mobile transitions, surfaced measured-vs-target airflow
  divergence notices across all room card layouts, fixed narrow 2-up mobile
  room tile overlap, grouped 7–16 unit overviews into a balanced grid, synced
  cross-ventilation favorites via Home Assistant, improved 200% text-zoom
  resilience in Climate Matrix and Heat Recovery cards, added bulk filter-check
  acknowledgement, added 2-step confirmation, scrollable result tables, and
  on-demand bug-report previews in System Health, added unsaved-draft guards,
  URL-hash navigation, and compact mobile navigation in Settings, unified bulk
  copy reporting across device settings and schedules, added schedule manual
  override/clock notices and 2-step switchpoint deletion, and upgraded the
  Climate Chart with 16-room band-and-focus view, touch scroll deadzone,
  server-timezone handling, and unified imperial/metric units.
- **Documentation & setup guidance:** Added direct USB and RTU-over-TCP
  gateway connection instructions to the setup guide, corrected the
  filter-change condition empty-target documentation, and aligned dashboard,
  controls, diagnostics, and security guides with the current cards and
  services.

## [6.0.2] - 2026-12-18

### Changed

- Harden the standalone hardware CLI tools and local mock gateway (`tools/`),
  expand automated test coverage to 99.1%, bring user and developer
  documentation in line with current behavior, and harden CI, CodeQL, and
  release workflows.

### Fixed

- **Availability and polling reliability:** Prevent gateway-side RF diagnostic
  reads from falsely marking an unreachable unit as available or updating
  **Last successful update**, while keeping bridge-local RF diagnostics and
  **Modbus slave ID** available during unit RF outages. Restore normal polling
  speed immediately when a silent unit answers again, avoid hour-long stalls
  after a read-recovery pause, and treat an unset gateway **UTC clock** (`0`)
  as unknown.
- **Ventilation controls and command confirmation:** Fix false mismatches and
  display flicker when switching units off, changing quick modes, or cancelling
  intensive ventilation; preserve restored fan speeds across restarts and
  intensive overrides; and align `meltem_ventilation.set_cross_ventilation`
  frost-protection checks and multi-unit airflow distribution across mixed
  `M-WRG-S` / `M-WRG-II` groups.
- **Setup, rescans, and repairs:** Prevent gateway rescans from reusing a
  removed unit's entry when a newly paired unit takes its former Modbus
  address, ensuring the removal confirmation dialog is shown. Report connection
  errors accurately instead of "no units found" during setup and rescans,
  validate edited serial and network endpoints more strictly, and keep
  missing-sensor and new-unit repair notices in sync across reloads and profile
  changes.
- **Sensors, thermal energy, and automations:** Restore saved cumulative heat
  recovery and heat loss energy totals before live updates begin and use
  monotonic timing so clock adjustments cannot skew energy totals or command
  timeouts. Keep the **Filter change due** trigger and condition working when a
  user customizes the sensor's **Show as** type, and report unsupported sensor
  control modes as `unknown`.
- **Diagnostics, privacy, and shutdown:** Harden redaction of hostnames, IPv6
  addresses, Windows COM ports, and entry titles in diagnostics downloads and
  System Health, limit live diagnostics gateway probes to a 10-second timeout,
  and stop pending waits and flush communication counters cleanly on unload.
- **Icons and translations:** Let Home Assistant render state-aware icons for
  connectivity and generic problem binary sensors, add state-aware icons for
  **Read health** and **RF communication status** (along with missing entity
  and automation icons), and align options and localized strings with each
  unit's **Change profile** action.

## [6.0.1] - 2026-12-14

### Fixed

- Restore split air-quality register reads on `-F` and `-FC` units so they no
  longer request unfitted registers (`41007`/`41008`) that caused missing
  humidity and temperature readings on `M-WRG-S (-F)` units in `6.0.0`.
- Restore the separate `air_quality` read-health group so a refused humidity,
  CO2, or VOC read leaves temperature entities available; derived
  **Absolute extract/supply air humidity** and **Dehumidification possible**
  entities now require both the `temperature` and `air_quality` read groups.
- Fix `outdoor_air_temperature` being skipped during temperature-only refreshes
  (it is read in the same `41000..41005` block as the other temperatures).
- Restore `5.1.0` changes accidentally reverted in `6.0.0`: RTU-over-TCP port
  translations (including default `5020`), README type-plate table,
  `gateway_connection.py` cleanup, MBAP mock bridge exception/timeout options
  (`--mbap-bridge-exceptions`, `--mbap-response-timeout`), and the CodeQL
  workflow, and reset stray executable file permissions.

## [6.0.0] - 2026-12-07

### Added

- **Ventilation service actions:** Add `meltem_ventilation.set_airflow` to set
  supply and extract airflow directly in `m³/h` in a single command per unit,
  and `meltem_ventilation.set_cross_ventilation` to run paired groups of units
  in supply-only and extract-only cross ventilation with optional total-airflow
  balancing and a frost-protection check.
- **Heat recovery, heat loss, and dehumidification entities:** Add
  **Dehumidification possible** and **Heat recovery efficiency** (`%`), plus
  optional (disabled-by-default) **Heat recovery power** (`W`), **Recovered
  heat energy** (`kWh`), **Heat loss power** (`W`), and **Lost heat energy**
  (`kWh`, persisted across restarts for the Home Assistant Energy dashboard) on
  `-F` and `-FC` profiles and matching gateway totals without extra Modbus
  requests.
- **Writable external control input settings:** Promote the optional external
  control input airflow, switch-on delay, and run-on time (`42007..42009`) to
  writable configuration `number` entities with step normalization and readback
  confirmation.
- **Reset diagnostic counters:** Add an optional gateway button to clear
  persisted cumulative communication counters and start a new measurement
  period without removing the integration entry.
- **Interactive sensor repairs:** Missing-sensor repair notices can now update
  the affected unit's model profile directly from **Settings -> Repairs**.
- **Fan speed memory:** Directional fans now keep their last non-zero speed
  across Home Assistant restarts and integration reloads.
- **Network gateway tools:** The standalone scripts in `tools/` now connect to
  `socket://HOST[:PORT]` (RTU over TCP) and `tcp://HOST[:PORT]` (Modbus
  TCP/MBAP) endpoints in addition to local serial ports.

### Changed

- **Breaking:** The optional external control input entities
  (`external_input_level`, `external_input_on_delay`, `external_input_run_on`)
  are now configurable `number` entities instead of read-only `sensor`
  entities. Old `sensor` registry entries are removed automatically on startup;
  update any dashboards or automations that referenced them to use the `number`
  entities.
- Document user-reported operation on `M-WRG-S` and `M-WRG-S/Z-T-F` units.

### Fixed

- Avoid false unconfirmed command warnings and delayed threshold updates when
  a command runs during a unit's five-second read recovery pause, and resume
  normal polling immediately once a post-command readback answers during
  gateway backoff.
- Skip an extra readback attempt after a command already failed to open the
  gateway connection, and mark airflow uncertain if a failed command's
  readback was paused by read quarantine.
- Redact serial device paths, network hostnames, and app setup codes from
  **Read health** error attributes as well as System Health and diagnostics,
  keep short network hostnames from mangling unrelated words in error
  messages, and include per-unit write confirmation details in the diagnostics
  download.
- Update remaining serial-only error and options messages for network gateway
  connections across all translations.
- Fix the simulated Modbus TCP/MBAP mock bridge when listening on wildcard
  addresses (`0.0.0.0` / `::`), preserve late-reply fault injection across
  bridged MBAP requests, and guard `tools/` against writes to the gateway,
  broadcast address, or unit bus-configuration registers.

## [5.1.0] - 2026-11-05

### Added

- **Modbus TCP:** Connect through a Modbus TCP/MBAP endpoint as well as USB
  serial or a raw RTU-over-TCP bridge. The connection type and TCP port can be
  changed later without replacing the integration entry or unit devices.

### Changed

- Extend the local mock gateway with an optional MBAP-to-RTU bridge for
  software testing. With `--mbap-bridge-exceptions`, it answers like most real
  bridges with exception `0x0A` or `0x0B` when the gateway side is unreachable
  or silent.
- The README shows which type plate belongs to which profile, for example
  `M-WRG-S/Z-T-F` → `M-WRG-S (-F)`.

### Fixed

- `-F` and `-FC` units read only the registers of their fitted sensors again,
  as before 5.0.0. An `M-WRG-S/Z-T-F` refused the combined read of 5.0.0,
  which left all of its temperature and humidity sensors unavailable. The
  `O/VOC-AUL` profile still reads its sensors together and now reads the
  supply air temperature separately.
- Temperatures stay available when only the humidity, CO2, or VOC values of a
  unit cannot be read. **Read health** and the diagnostics download show those
  values as a separate `air_quality` group.

## [5.0.0] - 2026-11-04

### Added

- **Network connection:** Connect the gateway through a raw RTU-over-TCP
  bridge, or switch between USB and TCP without replacing the integration
  entry. TCP connections are unencrypted and unauthenticated; use them only on
  a trusted local network. This option has only been tested with software
  simulators, not a real bridge and gateway. See the
  [installation requirements](./README.md#requirements).
- **Unit management:** Add or remove individual units from the integration
  page. Home Assistant shows a repair notice when the gateway reports units
  that have not been added, and asks for confirmation before removing units
  that are no longer reported during a scan.
- **Humidity:** Optional sensors estimate absolute supply- and extract-air
  humidity on units with humidity sensors.
- **Air quality:** The `O/VOC-AUL` profile offers optional supply-air CO2 and
  extract-air VOC sensors. These have not yet been confirmed on hardware and
  are disabled by default.
- **External control input:** Optional, read-only diagnostics show its
  configured airflow and switch-on and run-on delays.
- **More languages:** Setup, entities, and repair notices are now also
  available in Spanish, French, Italian, Polish, Portuguese, Turkish,
  Ukrainian, and Arabic.

### Changed

- **Breaking:** Requires Home Assistant `2026.11.0` or newer.
- **Breaking:** Each unit is now stored as its own entry under the gateway.
  The update moves existing units automatically and keeps their devices,
  entities, entity IDs, and settings. An earlier release cannot load the
  updated configuration; restore a backup to go back.
- **Breaking:** The profile editor in the options is replaced by
  **Reconfigure** on each unit. **Scan for new units** still lets you change
  the profiles of all units in one step.
- Known product information is shown during setup and in unit details to help
  identify devices. Setup lists the family and setup code, and warns before
  accepting a profile from a different family. The mapping for older units has
  not yet been verified on hardware.
- New units receive an editable device name based on the selected model family
  and setup code, making them easier to identify when assigning areas.
- Communication and updates are more efficient and recover more reliably from
  temporary errors. A unit is no longer marked unavailable after a single
  unanswered read.
- Quick modes, intensive ventilation, and operating-mode changes are confirmed
  faster. Changing a unit's profile no longer requires another gateway probe.
- Unit updates put less load on Home Assistant when several units are
  configured.
- The last read error for each unit is available in system information and the
  diagnostics download. See the [diagnostics guide](./docs/DIAGNOSTICS.md) for
  details.
- The optional **RF fault status** diagnostic is now called **Device fault**,
  matching the Meltem app. Existing entity IDs and settings are kept.
- List the integration in the fans and ventilation category in the Home
  Assistant community catalog.
- The diagnostics download format has changed and now includes more unit and
  operating-mode details.

### Fixed

- Humidity, CO2, and VOC sensors now show an unknown value when a reading is
  missing instead of retaining an outdated value. A repair notice can point
  out a potentially incorrect profile.
- Units keep their entities after a rescan even if their gateway address has
  changed.
- Switching off a unit also stops an active intensive ventilation override.
  Fan targets also update correctly after changes on the unit or in the app.
- After an interrupted airflow change, dependent changes wait until the unit
  reports its state again.
- Connection interruptions, system clock changes, and setup errors are
  handled more reliably. Unit availability and read health also remain more
  accurate during communication problems.
- App setup codes are hidden in diagnostics downloads, including in error
  messages and unit details. Diagnostic counters and saved setup codes are
  preserved more reliably.

## [4.6.1] - 2026-10-22

### Added

- Add optional gateway sensors counting requests, communication failures,
  reconnections, and read and command problems. They are disabled by default and
  do not generate additional gateway requests.
- Include detailed counts by unit and command in the diagnostics download.
  Counts survive restarts, start fresh for a new integration entry, and are
  deleted when that entry is removed.

### Fixed

- Keep successful unit updates when optional gateway diagnostics return an
  invalid value, and improve recovery from invalid communication responses.

## [4.6.0] - 2026-10-21

### Changed

- Show each unit's app setup code during setup and rescans, making it easier to
  match the listed units to their physical labels.
- Improve how Home Assistant identifies units without losing existing details.

## [4.5.1] - 2026-10-21

### Changed

- Display gateway uptime in days with one decimal place instead of raw seconds.
- Show RF load with two decimal places, and mean response time and successful
  Modbus requests with no decimal places.

## [4.5.0] - 2026-10-21

### Added

- Add **Connected device count**, enabled by default. It counts devices
  registered with the gateway, not necessarily devices that are currently
  reachable or configured in Home Assistant.
- Make gateway uptime a regular, optional diagnostic.
- Add optional diagnostics for each unit's last radio contact, signal strength,
  fan operating hours, radio fault status, and value errors. Fan hours are
  separate from device operating hours; the signal strength unit is provisional.
  These values are read during normal polling even when their entities are
  disabled.
- Add optional gateway diagnostics for radio messages and load during the
  current and previous hour.
- Add the enabled-by-default gateway **Total airflow delta**, calculated as
  supply minus extract airflow. If readings are missing, the delta stays unknown
  and identifies the affected units.
- Add an optional **App setup code** sensor for manual app pairing and an
  optional gateway **UTC clock** sensor.

### Changed

- **Requirements:** Requires Home Assistant `2026.10.2` and HACS `2.0.5` or
  newer.
- **Breaking:** Remove the gateway available/unavailable unit counts,
  device-error and due-filter counts, consecutive timeout count, stale
  read-group count, and link-reconnection count, as well as each unit's
  **Last command status**. Replace the last-response-age entity with
  **Last Modbus response**. Update automations and dashboards that use the
  removed entities; their registry entries are cleaned up automatically.
- **Breaking:** Rename gateway **Reachable** to **Modbus connection** and detect
  a connection outage after 30 seconds instead of 120 seconds.
- **Breaking:** Rename the optional success-rate sensor to **Successful Modbus
  requests (5 min)**.
- Failed or unconfirmed commands still appear in Read health diagnostics.
- Prevent overlapping gateway requests when reading its identity at startup.
- Add the gateway MAC address to its Home Assistant device information and
  update diagnostic labels, icons, and documentation.

## [4.4.0] - 2026-10-21

### Added

- Add gateway diagnostics for connection problems, unit availability, device
  errors, and filters due for replacement.
- Show total measured supply and extract airflow. If readings are missing, the
  totals stay unknown and identify the affected units.
- Add optional gateway response-time, request-success-rate, and experimental
  uptime sensors. Uptime behavior after a restart still needs hardware testing.
- Add per-unit diagnostics for availability, the last successful update,
  command status, and the difference between supply and extract airflow.
- Add English and German labels and documentation for the new diagnostics.

Some of these diagnostics were removed or renamed in 4.5.0; see its migration
notes above.

## [4.3.1] - 2026-10-17

### Added

- Add automation examples for scheduled quick modes and Read health alerts.

### Changed

- Simplify the README and move detailed control, polling, and availability
  guidance into focused user documentation.

## [4.3.0] - 2026-10-16

### Changed

- Improve airflow, quick-mode, and intensive-ventilation feedback after a
  command, including when a confirmation is delayed.
- Reduce unnecessary requests for sensors a unit does not have and improve
  recovery from connection and setup failures.
- Show clearer, translated messages for gateway connection and command errors.

### Fixed

- Keep other temperature and air-quality readings up to date when a humidity,
  CO2, or VOC sensor reports an invalid value; the affected sensor keeps its
  last valid reading.
- Mark units that repeatedly fail to provide readings unavailable and show the
  latest error in diagnostics.
- Stop background polling cleanly if the integration fails to finish setup.
- Avoid reporting a fan-command fallback when the command was not accepted.
- Preserve distinct supply and extract readings when they differ and no shared
  target is known.
- Capture connection counters before the diagnostics download probes the gateway,
  so the probe does not overwrite the exported counters.
- Back off gateway polling after timeouts or lost connections, but not when a
  unit responds with an error.

## [4.2.0] - 2026-10-16

### Fixed

- Improve confirmation of balanced airflow changes. Changes made during
  intensive ventilation can be confirmed after it ends, within ten minutes of
  the command.
- Report unit outages and recoveries more consistently and reduce repeated
  messages in the logs.

## [4.1.1] - 2026-10-14

### Changed

- Preserve the configured maximum request rate when moving it into integration
  options.
- Log when a unit becomes unavailable or recovers, with fewer repetitive
  connection messages.
- Add English and German descriptions to setup and options fields, and clarify
  how the shared request-rate limit works.
- Expand the documentation for controls, updates, automations, filter changes,
  and removing the integration.

### Fixed

- Report invalid humidity or CO2 control ranges as input validation errors.

## [4.1.0] - 2026-10-09

### Changed

- Improve operating-mode and airflow feedback, including on units that do not
  report their settings until after a change. The change still needs testing
  with M-WRG-S hardware.
- During intensive ventilation, the operating mode, airflow targets, and quick
  mode keep their last known values. After a restart during intensive
  ventilation, they remain unknown until it ends.
- Check airflow and mode changes made during intensive ventilation after the
  override ends, instead of incorrectly reporting a mismatch.
- Retry readings that fail at startup sooner.

### Fixed

- Clear previous read-health errors when operating-mode status reads succeed.

## [4.0.1] - 2026-10-08

### Changed

- Apply the configured request-rate limit across all units and read retries.
  Changes to the limit take effect immediately.
- Show available startup data progressively, starting with airflow, instead of
  waiting for every reading. Values not yet read remain unknown.
- Improve read-health reporting during startup and after recovery.

### Fixed

- Clear an outdated intensive-ventilation read error when the shorter
  operating-mode read succeeds but intensive status is unavailable.

## [4.0.0] - 2026-10-03

### Added

- Add filter-change triggers and conditions for device automations.
- Link unit devices to the gateway in Home Assistant and remove devices that are
  no longer found during a rescan.
- Gateway communication now uses Home Assistant's built-in Modbus integration;
  existing entities are unchanged.
- Change the serial port using **Reconfigure** on the integration entry. The
  options still contain the request rate, unit profiles, and rescan.
- Report conflicting serial-port settings clearly during setup, and check that
  the gateway responds before completing setup. Home Assistant's `modbus.*`
  actions are now available.
- Include link reconnection counts in the diagnostics download.

### Changed

- **Requirements:** Requires Home Assistant `2026.10` or newer.
- Improve recovery when the gateway or a unit stops responding. A silent unit
  is less likely to interrupt other units, and an unavailable gateway is retried
  at a reduced rate.
- Keep airflow, operating-mode, quick-mode, and intensive controls available
  when the unit is reachable but individual status readings are outdated.
- Keep the last valid sensor reading when the device reports an invalid value,
  while showing the reading problem in diagnostics.
- Avoid polling readings outside the selected device profile on installations
  upgraded from older releases.
- Improve confirmation and expiry of airflow, quick-mode, and intensive
  ventilation changes. A failed mode read no longer clears the last known supply
  target in unbalanced mode.
- Hide the serial port path from scheduler errors on the system information page.
- Show outdated readings and command problems in data-health diagnostics, and
  outdated readings in System Health. Hide the serial port path from errors in
  diagnostic downloads.

### Fixed

- Keep sensor-controlled operation when turning on an already running fan
  without specifying a speed, and restore the last speed when restarting it.
- Preserve custom settings for the gateway port sensor when the integration
  reloads.
- Avoid reporting a command problem when a unit cannot confirm the intensive
  ventilation status, and detect an already configured gateway before scanning.
- Reject a humidity or CO2 minimum above its maximum before sending it to the
  unit, and fix duplicate default names for units added by a rescan.
- Preserve the first airflow target when changing both directions in quick
  succession, and avoid false warnings for commands replaced by newer ones.
- Show operating-mode and intensive-ventilation states as unknown when their
  readings are outdated, while keeping pending changes visible.
- Fix request-rate limits below one second, reloads after writes, and quick-mode
  feedback after a restart during intensive ventilation.

## [3.1.0] - 2026-09-30

### Added

- Add optional diagnostic sensors for the gateway port and unit addresses.

### Fixed

- Prevent an error after repeated failures to read optional device information.

## [3.0.2] - 2026-08-18

### Changed

- Update the airflow and operating-hours icons.

## [3.0.1] - 2026-08-18

### Changed

- Allow an earlier version of the Modbus library to be installed.

## [3.0.0] - 2026-08-07

### Migration

Every airflow control entity was replaced. Automations referencing the old
entities stop working and have to be updated. The examples below use English
names; actual entity IDs may differ, especially after renaming or upgrading:

| Removed | Replacement |
| --- | --- |
| `number.<unit>_common_airflow` (2.x) / `number.<unit>_airflow` (1.x) | `fan.<unit>_supply_air` **and** `fan.<unit>_extract_air` |
| `number.<unit>_supply_air_flow` (2.x) / `number.<unit>_supply_setpoint` (1.x) | `fan.<unit>_supply_air` |
| `number.<unit>_extract_air_flow` (2.x) / `number.<unit>_extract_setpoint` (1.x) | `fan.<unit>_extract_air` |
| `button.<unit>_start_intensive_ventilation` | `switch.<unit>_intensive_ventilation` |
| `binary_sensor.<unit>_intensive_ventilation_active` | the same switch |
| `select.<unit>_quick_mode` options `Extract` / `Supply` | set one fan to `0` |
| `select.<unit>_control_mode` options `Off` / `Manual` / `Unbalanced` | the fan entities |

`select.<unit>_control_mode` is now named `Sensor control` and keeps only the
sensor-driven modes. Selecting its `Off` option ends a running sensor mode and
returns the unit to manual airflow; it does not switch the unit off, and it does
nothing when no sensor mode is running.

All removed entities are deleted from the entity registry automatically on the
first start after the update.

### Added

- Select **Individual** in quick mode to leave a running quick mode.

### Changed

- **Breaking:** Requires Home Assistant `2025.1` and `pymodbus` `3.14` or newer.
- **Breaking:** Control airflow with separate **Supply air** and **Extract air**
  fans. Equal settings run the unit balanced; different settings run it
  unbalanced. Set both to zero to switch the unit off. Turning it back on starts
  both directions, as does the first fan adjustment after a sensor-driven mode.
- **Breaking:** **Quick mode** no longer offers `Extract` and `Supply`; set one
  fan to zero instead. When such a mode is selected in the Meltem app, quick
  mode shows `Individual` and the fans show the airflow.
- **Breaking:** **Sensor control** offers sensor-driven modes and `Off`; units
  without a humidity or CO2 sensor no longer have this entity. Its `Off` option
  ends sensor control without switching the unit off.
- **Breaking:** Intensive ventilation is now a switch, so it can also be
  stopped. The old button and status sensor are removed automatically.
- **Breaking:** Units without humidity or CO2 sensors no longer offer outdoor,
  extract, or supply air temperature sensors; they retain the exhaust air
  temperature.
- Identify units in setup and options by address, hardware details, and their
  Home Assistant device name. Rename units on their device pages.
- Allow devices no longer found during a rescan to be removed from their device
  pages. Also clean up the remaining registry entries for sensors removed in
  2.0.0.
- Show fan and intensive-ventilation changes immediately while they await
  confirmation. Fans show measured airflow during humidity, CO2, or automatic
  control.
- Refuse a fan adjustment when the opposite airflow is unknown, because both
  directions must be sent together.
- Mark an unreachable unit unavailable while other units continue working. If
  the gateway cannot be reached at setup, Home Assistant retries automatically.
- Allow diagnostics downloads after an incomplete setup, and avoid an extra
  gateway request when viewing system health.
- Avoid adding the same gateway twice through automatic and manual discovery.
- Include English translations for the integration's entities and setup.

### Fixed

- Fix reloads leaving the serial port locked, improve recovery from connection
  losses, and keep the options dialog usable after a failed setup.
- Keep unit entities unavailable until their first successful reading, rather
  than accepting commands with unknown values.
- Fix fan and quick-mode feedback, including readings above 100%, unknown fans
  appearing off, and incorrect targets in unbalanced mode.
- Fix switching one fan off during sensor control, starting intensive
  ventilation, and immediately clearing a quick mode.
- Make humidity and CO2 threshold controls available with the correct ranges
  and steps, including the full 40-80% humidity starting-point range. Successful
  changes remain visible even if immediate confirmation fails.
- Repair missing unit information and remove unsupported entities when a unit's
  profile changes.

## [2.0.0] - 2026-04-01

### Added

- Add quick modes for low, medium, high, supply-only, and extract-only
  ventilation.
- Add a button to start intensive ventilation and a sensor showing whether it
  is active.

### Changed

- Improve quick-mode feedback after changes. Simplify airflow controls, remove
  redundant sensors, and improve labels and icons. The shared airflow slider
  remains the main control for balanced use.
- Keep the last valid values during short communication interruptions instead
  of immediately marking entities unavailable.
- Show firmware and hardware information on the device card and remove the
  separate software-version sensor.
- Show the configured device name when editing a unit's profile and clarify
  diagnostic names.
- Rename the integration to **Meltem Modbus**.
- Hide the serial port path in Home Assistant's System Health information.

### Removed

- **Breaking:** Remove two diagnostic status sensors whose meaning was not yet
  clear.

Airflow and intensive-ventilation controls changed again in 3.0.0; see its
migration notes above.

## [1.1.0] - 2026-04-01

### Changed

- Reduce gateway traffic by combining sensor readings and avoid unnecessary
  Home Assistant updates when values have not changed.

## [1.0.0] - 2026-03-16

### Added

- Initial release of the Meltem Home Assistant integration, with USB and
  gateway-backed discovery for Meltem `M-WRG-GW`.
- Support for `M-WRG-S` and `M-WRG-II` profile variants.
- Sensors, airflow controls, and operating modes including humidity and CO2
  control on supported units.
- Config and options flows, diagnostics, and System Health.
- Polling and write behavior tuned against real gateway hardware.

[Unreleased]: https://github.com/manndreas/meltem-ha/compare/v6.0.2...HEAD
[6.0.2]: https://github.com/manndreas/meltem-ha/compare/v6.0.1...v6.0.2
[6.0.1]: https://github.com/manndreas/meltem-ha/compare/v6.0.0...v6.0.1
[6.0.0]: https://github.com/manndreas/meltem-ha/compare/v5.1.0...v6.0.0
[5.1.0]: https://github.com/manndreas/meltem-ha/compare/v5.0.0...v5.1.0
[5.0.0]: https://github.com/manndreas/meltem-ha/compare/v4.6.1...v5.0.0
[4.6.1]: https://github.com/manndreas/meltem-ha/compare/v4.6.0...v4.6.1
[4.6.0]: https://github.com/manndreas/meltem-ha/compare/v4.5.1...v4.6.0
[4.5.1]: https://github.com/manndreas/meltem-ha/compare/v4.5.0...v4.5.1
[4.5.0]: https://github.com/manndreas/meltem-ha/compare/v4.4.0...v4.5.0
[4.4.0]: https://github.com/manndreas/meltem-ha/compare/v4.3.1...v4.4.0
[4.3.1]: https://github.com/manndreas/meltem-ha/compare/v4.3.0...v4.3.1
[4.3.0]: https://github.com/manndreas/meltem-ha/compare/v4.2.0...v4.3.0
[4.2.0]: https://github.com/manndreas/meltem-ha/compare/v4.1.1...v4.2.0
[4.1.1]: https://github.com/manndreas/meltem-ha/compare/v4.1.0...v4.1.1
[4.1.0]: https://github.com/manndreas/meltem-ha/compare/v4.0.1...v4.1.0
[4.0.1]: https://github.com/manndreas/meltem-ha/compare/v4.0.0...v4.0.1
[4.0.0]: https://github.com/manndreas/meltem-ha/compare/v3.1.0...v4.0.0
[3.1.0]: https://github.com/manndreas/meltem-ha/compare/v3.0.2...v3.1.0
[3.0.2]: https://github.com/manndreas/meltem-ha/compare/v3.0.1...v3.0.2
[3.0.1]: https://github.com/manndreas/meltem-ha/compare/v3.0.0...v3.0.1
[3.0.0]: https://github.com/manndreas/meltem-ha/compare/v2.0.0...v3.0.0
[2.0.0]: https://github.com/manndreas/meltem-ha/compare/v1.1.0...v2.0.0
[1.1.0]: https://github.com/manndreas/meltem-ha/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/manndreas/meltem-ha/releases/tag/v1.0.0
