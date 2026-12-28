# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- **Built-in Lovelace sidebar dashboard & 9 custom cards:** Automatically
  registers a live **Meltem** (`mdi:fan`) dashboard in the Home Assistant
  sidebar (toggleable live under **Configure** → **Dashboard settings** without
  restarting Modbus), backed by `custom:meltem-ventilation` Lovelace strategies
  and 9 responsive cards in the Home Assistant Card Picker with automatic
  per-user EN/DE language, live entity sync, `°C`/`°F` unit support, WCAG 2.2 AA
  accessibility, and zero extra Modbus reads:
  - **`custom:meltem-room-card`:** Coupled or split native-`m³/h` Material 3
    inside-track airflow sliders without tick clutter (`full`, `compact`, and
    native-HA `tile` layouts), smoothly ramped Web Animations API
    (`updatePlaybackRate`) airflow-proportional spinning fan icon without phase
    jumps (paused off-screen and in background tabs, static under
    `prefers-reduced-motion`), clickable header title with inline chevron (and
    standalone `more-info` fallback), top-right Power button with restore
    tooltip, inline header mode dropdown on sensor units (replacing the former
    bottom sensor row), zero-shift hero readout, labeled **Linked** switch chip,
    frost-protection split lock, quick modes, intensive override, inline write
    confirmation with error retry, alerts, and configurable climate KPIs.
  - **`custom:meltem-house-control-card`:** Redesigned architectural house
    cross-section airflow graphic (double roof beam, recessed wall ducts,
    conditional interior cross-flow streams, and dynamic balance gauge) framing
    whole-house supply, extract, and capacity bars with smoothly ramped Web
    Animations API (`updatePlaybackRate`) intake/exhaust airflow streams (paused
    off-screen/in background tabs and static under `prefers-reduced-motion`),
    outdoor temperature and upcoming-filter chips, active cross-ventilation
    banner with one-tap balanced or **Sensor control** return, and a
    consolidated 5-pill **All units** toolbar (**Preset ▾**, **Intensive**,
    **Cross-ventilation ▾**, inline coupled/split dual-slider **Custom ▾**, and
    inline-confirmed **All off**).
  - **`custom:meltem-cross-ventilation-card`:** Supply / Unchanged / Extract
    room assignment blocking offline units alongside frost-protection and
    capacity guards, read-only smart draft suggestions (summer cooling and
    stale-air purge), architectural house cross-section distribution preview
    with fireplace imbalance warning when auto-balance is off, Tier-1
    active-banner return buttons with automatic draft reset after start/return,
    direction swap, YAML scene presets, and browser-saved favorites with 2-step
    delete confirmation.
  - **`custom:meltem-heat-recovery-card`:** 4-airstream counterflow
    heat-exchanger schematic with smooth flow-proportional animation, HRV
    efficiency badge, `ΔT` temperature gain/cooling, dehumidification status,
    and optional thermal `W`/`kWh` KPIs.
  - **`custom:meltem-climate-chart-card`:** Interactive `6h` / `24h` / `7d` /
    `30d` borderless floating history charts with tonal legend chips (no
    plot-to-legend divider) for single-room or whole-house airflow, HRV
    temperatures (with shaded `ΔT`), **`Exhaust`** tab label on plain units,
    whole-house temperature **Summary** (room average, min–max room spread
    corridor with coolest/warmest room hover, average supply, outdoor reference,
    and omitted-sensor hints) and instant **Rooms** comparison mode
    (configurable via `default_house_temp_mode`, including 1-climate mixed
    setups), humidity (`% RH` / `g/m³`), CO₂, VOC, HRV efficiency, and optional
    thermal power.
  - **`custom:meltem-climate-matrix-card`:** Compact, de-noised live
    room-by-room comparison table (mode, airflow, temperature, humidity,
    CO₂/VOC, HRV efficiency, and dehumidification), shown automatically in
    **Climate** from `>= 2` climate units (omitting the redundant multi-HRV
    wall at `>= 4` climate units) and available standalone.
  - **`custom:meltem-unit-settings-card`:** Collapsible visual humidity and
    CO₂ control curves with live sensor markers, live typing sync into the
    batched save bar (removing immediate-write field-label bypasses) and instant
    `min ≤ max` validation, Modbus-safe sequential saving, and an opt-in
    **230 V external input** section.
  - **`custom:meltem-filter-maintenance-card` &
    `custom:meltem-system-health-card`:** Urgency-sorted remaining-life filter
    bars with 2-line healthy due-date typography, automatic uniform-profile
    hiding, and optional operating hours, separated from gateway Modbus link
    KPIs (including a combined uptime KPI), urgency-sorted auto-expanded
    faulted/unhealthy per-unit read/write health with dedicated write-issue
    badges, opt-in cumulative diagnostic counters with inline-confirmed reset,
    and admin quick links.
  - **Optional project support links in `custom:meltem-system-health-card`:**
    Subtle footer links to GitHub Sponsors and Ko-fi in the **System** health
    card (localized in EN/DE, opening safely in a new tab, and hideable via
    `show_support_links: false` in YAML or the visual card editor).
  - **`meltem_ventilation.export_dashboard_config` action:** Exports the
    generated dashboard or any single view (`overview`, `cross-ventilation`,
    `climate`, `maintenance`, `room`) as editable YAML or JSON without issuing
    Modbus reads.
- **Airflow coupling switch:** Added a per-unit **Link supply and extract air**
  switch (off by default for backwards compatibility, restored across restarts).
  When enabled, adjusting or toggling either **Supply air** or **Extract air**
  applies balanced airflow to both directions in one Modbus write and switches
  both fans off together.
- **Interactive new-units repair flow:** Newly detected gateway units now raise
  a fixable repair notice so all newly paired units can be probed and added in
  one step directly from **Settings** → **System** → **Repairs**.
- **Dashboard guide & refreshed documentation:** Added
  [docs/DASHBOARD.md](./docs/DASHBOARD.md) covering the built-in dashboard,
  Lovelace strategies, all nine custom cards, and YAML/JSON export, and
  overhauled [README.md](./README.md) with light/dark architecture diagrams and
  screenshots.
- **Local Home Assistant deploy, rollback & official-release CLI:** Added
  `tools/deploy_ha.py` (`.env.example`, `make deploy-check` / `make deploy` /
  `make deploy-official`) to install, update, roll back, or restore official
  GitHub Releases on a Home Assistant instance over SSH or a local config mount.

### Changed

- **Breaking — Minimum Home Assistant version:** Requires Home Assistant
  `2026.12.3` or newer.
- **Setup, options, and subentry flows:** Added a local serial port picker with
  custom-value entry, field-specific connection validation errors, an
  experimental label for Modbus TCP (MBAP), `M-WRG-S` profile preselection when
  the older product family is detected, per-unit detected-sensor hints in
  profile forms, descriptive unit labels in the **Add unit** radio list, and
  clearer **Change request rate** guidance with `1/s` unit display.
- **Safe rescan removal:** Renamed **Scan for new units** to **Rescan gateway
  units** and changed the missing-unit confirmation step to default to keeping
  missing units rather than deleting them on submit.
- **Grouped missing-sensor repairs:** Multiple missing sensors on the same unit
  now consolidate into a single repair notice per unit, and submitting an
  unchanged profile in the repair flow displays an inline hint instead of
  silently clearing and re-raising the notice.
- **Services and automation targets:** Excluded the gateway device from the
  **Filter change due** trigger and condition pickers, switched the
  `export_dashboard_config` unit field to a filtered Meltem unit picker with
  a localized format selector (while still accepting a unit name or key in
  YAML), lowered the `set_cross_ventilation` default airflow from `50` to
  `30 m³/h` with a calculation example, and reported already-updated units
  when a multi-unit service write fails mid-way.
- **Entities, icons, and translations:** Used each unit's renamed Home
  Assistant device name across gateway aggregate attributes and System Health;
  moved **Sensor control** from Configuration to primary Controls; grouped
  **Filter change due** with **Days until filter change** under Diagnostics;
  exposed `calculation_status` on **Heat recovery efficiency**; switched coarse
  10 % control-level numbers to slider mode; added state-aware icons for
  **Dehumidification possible**, **Frost protection active**, **Quick mode**,
  and **Sensor control**; aligned **Total airflow balance** naming and improved
  English/German phrasing and DIN 5008 number/unit typography.
- **Material 3 / Home Assistant–native dashboard refresh:** Replaced nested
  card-in-card borders with theme-adaptive tonal surfaces, circular `36 px`
  tinted icon badges (honoring `--state-fan-active-color`), kept card header
  dividers, inside-track Material 3 airflow sliders without tick clutter, smooth
  Web Animations API (`updatePlaybackRate`) fan-spin and airflow-stream ramping
  without phase jumps (paused off-screen and in background tabs, static under
  `prefers-reduced-motion`), optical pill centering (`text-box: trim-both`),
  and WCAG 2.2 AA compliance across all 9 cards (semantic `<h2>` landmarks,
  `>= 24×24 px` raw touch targets, `320 px` RTL reflow, and persistent live
  regions).
- **Streamlined House & Room controls:** Redesigned the architectural
  house-flow graphic (double roof beam, recessed wall ducts, conditional
  interior streams, dynamic balance gauge) and consolidated the House card
  **All units** toolbar into 5 pills (**Preset ▾** dropdown covering Low,
  Medium, High, and Auto with bus-safe skip of already-active units;
  **Intensive** with safe partial-state confirmation; **Cross-ventilation ▾**
  quick-launch favorites menu or Studio link; compact inline **Custom ▾**
  coupled/split dual-slider panel with imbalance warning; and **All off**).
  Room cards now combine the clickable room title + chevron (with standalone
  `more-info` fallback), move Power with restore tooltip to the header, expose
  an interactive header mode dropdown on sensor-equipped units (replacing the
  bottom sensor row), add a labeled **Linked** switch chip, keep the airflow
  headline rock-steady during drags/writes, show measured-vs-target divergence
  across all layouts, enforce frost-protection split locks, and offer inline
  write-error retry.
- **Dashboard navigation & layout improvements:** Shortened `360 px`-safe tab
  titles (**Overview** / **Climate** / **System**; German: **Übersicht** /
  **Klima** / **Wartung**), separated the sidebar (`mdi:fan`) and Overview
  (`mdi:home-outline`) icons from `mdi:air-filter` (reserved for filters),
  switched 4-unit grids to balanced 2×2 layouts, enabled the Climate Matrix from
  `>= 2` climate units (omitting the redundant multi-HRV wall at `>= 4` climate
  units), put live room telemetry ahead of settings on mobile, fixed standalone
  `view: room` View Strategy exports/embeds (`subview: false`), and moved the
  Maintenance logbook below Filters and System Health on mobile.
- **Card reliability & UX fixes:** Added live typing save-bar sync in Unit
  Settings (removing immediate-write field-label bypasses), blocked offline
  units in Cross-Ventilation with Tier-1 active-banner return buttons, automatic
  draft reset, fireplace imbalance warning, and 2-step favorite delete
  confirmation, switched Filter Maintenance to remaining-life bars with 2-line
  healthy due-date typography and uniform-profile hiding, auto-expanded
  urgency-sorted faulted/unhealthy units with write-issue badges and a combined
  uptime KPI in System Health, de-noised Climate Matrix rows, and switched
  Climate Chart to borderless floating plots with tonal legend chips (no
  divider), `default_house_temp_mode`, and **`Exhaust`** tab labels on plain
  units.
- **Dashboard live permissions, sync & motion polish:** Re-evaluated admin
  permissions live on every WebSocket push update, eliminated sidebar flicker
  and leftover panels during integration reloads, isolated SVG definitions
  across multiple cards on the same view, synced live `°C`/`°F` unit changes,
  unified pending-write pulses and post-write confirmation feedback, added a
  collapsible compact alert summary bar (`compact_alerts`) to the House card,
  suppressed duplicate filter-due chips on compact room cards when a filter
  alert banner is already shown, and enforced strict navigation URL validation.
- **Developer tools, testing, metadata & release pipeline:** Added a Chromium
  visual regression baseline suite (`make update-visual-baselines`) and an
  automated WCAG 2.2 AA browser test suite covering all 9 cards; hardened
  `tools/deploy_ha.py` with secret redaction, TLS enforcement, redirect-token
  protection, SHA-256 verification and atomic rollback for official GitHub
  Releases, bounded HTTP streaming, backup archive sanitization, and an
  `ha core logs` fallback on Home Assistant OS; improved
  `tools/mock_gateway.py` and standalone live-gateway CLI error recovery and
  bounds checks; updated integration connectivity and HACS metadata; and
  hardened CI, CodeQL, and deterministic release workflows.

### Removed

- **Unused community locales:** Removed the 8 unused community translation files
  (`ar`, `es`, `fr`, `it`, `pl`, `pt`, `tr`, `uk`) to focus maintenance on
  English (`en`) and German (`de`). Home Assistant instances using other
  languages automatically fall back to English.

### Fixed

- **Intensive ventilation restarting by itself:** After an intensive override
  has run out on its own, the next sensor-control, manual, or unbalanced
  airflow command no longer starts it again. The unit keeps the intensive
  registers after the run-on time ends; the first such command after an
  expired override, or after a Home Assistant restart, now zeroes them in the
  same commit, while a running or just-started override is still kept.
- **Modbus polling, command confirmation & startup resilience:** Preserved
  gateway outage and startup-recovery state across failed post-write readbacks,
  stopped quarantined readbacks from consuming request-rate slots, skipped
  unnecessary mode-status reads on plain units, preserved base mode state when
  a mode read fails during intensive ventilation, prevented premature or lost
  command confirmations during intensive ventilation, and detected humidity
  profiles from either extract or supply humidity sensors during probes.
- **Entities, controls & thermal calculations:** Preserved each unit's stored
  firmware version in the device registry across reloads until the next hourly
  read, kept **Link supply and extract air** intact across reloads and in-place
  entity ID renames while uncoupling when the switch is disabled or deleted,
  guarded against non-positive fan turn-on percentages, validated
  control-setting ranges, select options, and profile-supported sensor modes
  before writing to Modbus, and guarded thermal energy integration against
  non-finite values and float overflow.
- **Setup, rescans, repairs, automations & services:** Prevented duplicate
  Modbus address assignments during gateway rescans, hardened repair-issue
  cleanup across profile updates, preserved ignored missing-sensor repair
  notices across restarts, and reactivated new-unit notices cleanly; handled
  USB symlink collisions, duplicate discovery reloads, mid-flow unit removals,
  retry-safe config-entry migrations, and setup-failure rollbacks; fixed
  `entity_id: all`, label/entity/gateway exclusions, colliding room export
  filenames, and localized empty-target errors in ventilation services; and
  tightened **Filter change due** trigger and condition entity matching.
- **Diagnostics, privacy & dashboard stability:** Guaranteed strictly valid
  JSON in diagnostics downloads, hardened IPv6 and whitespace-padded endpoint
  and secret redaction in diagnostics and System Health, fixed cross-entry
  entity/device resolution and offline optimistic overlay leaks in dashboard
  payloads, and prevented stale subscriptions, detached listener leaks, or
  stale write-status banners across reconnects, unit switches, and partial
  outages.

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
