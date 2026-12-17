# Changelog

## Unreleased

### Fixes (Unreleased)

- Prevent bridge-local `401xx` RF diagnostics from marking an unreachable unit
  available before it has answered any real unit register.
- Reject invalid IPv4-like hostnames (such as `192.168.1.999` or bare
  integers), bracketed non-IPv6 hosts, empty serial paths, and `serialx` URI
  schemes in serial gateway configuration.
- Treat an unset gateway UTC clock value of `0` (`1970-01-01 UTC`) as unknown
  and validate missing or out-of-range gateway node-list reads consistently.
- Wake waiting read-rate and write-retry sleeps immediately when shutting down
  the gateway transport policy, and enforce non-retry of failed reads
  unconditionally.
- Preserve cached airflow targets, balanced target readbacks, and derived
  absolute-humidity values when a transient poll timeout or component backoff
  produces no new register readings.
- Surface quarantined gateway discovery and node-count reads as
  `MeltemReadQuarantinedError` instead of reporting zero devices during
  rescans, and classify TCP connect timeouts (`not unit.connected`) consistently
  as `MeltemConnectionError` so failed writes skip redundant post-write
  readbacks.
- Prevent unread groups from being marked as freshly read in `group_read_health`,
  anchor component and mode backoff timers to response completion rather than
  poll start, validate control-setting profiles before writing, guard against
  missing mode-status fields and negative target decodes, and handle `OSError`
  safely when listing `/dev/serial/by-id`.
- Restore normal poll intervals immediately when a silent unit recovers (or
  answers a post-write readback), preventing airflow entities and **Read health**
  from flapping back to stale 30 seconds after recovery, and reset per-room
  read failure counts on successful post-write readbacks.
- Retry scheduled poll jobs and optional gateway/external-input reads after the
  5-second read-recovery pause when skipped due to read quarantine instead of
  backing off for up to an hour or starving sibling units, and stop sending
  optional gateway reads on idle/skipped ticks during active gateway backoff.
- Guard optional gateway reads against concurrent disable races when a read
  resolves, avoid polluting coordinator rate spacing when a read is cancelled
  by disable, and reset optional-read failure backoff on disable.
- Exclude bridge-local `401xx` RF groups from **Last successful update**, record
  raised transport errors as timed-out in read health so optional diagnostic
  groups are not falsely marked unsupported, and avoid counting optional
  `fan_hours` refusals toward room unavailability when `hours` is backed off.
- Prevent `OPERATION_MODE_OFF` and active quick modes (`preset_mode`) from
  reading set-side register `41121` to confirm balanced airflow writes (so OFF
  confirms `(0, 0)` directly and mismatches non-zero writes), and report known
  inactive quick-mode readbacks (`preset_mode=None` with known `operation_mode`)
  as `"mismatch"` instead of `"unconfirmed"`.
- Supersede open `intensive` confirmations and clear `_optimistic_intensive`
  only after intensive-clearing commands (`preset_mode`, `level == 0`,
  `OPERATION_MODE_OFF`) succeed, clear unrelated overlays post-send to avoid
  pre-write flicker and overlay loss on failures, and clear `uncertain_flow`
  after accepted explicit airflow or OFF writes while allowing OFF and
  sensor-control mode writes during uncertain flow.
- Clear active gateway polling backoff on any accepted write, reschedule early
  5-second recovery readbacks on cancelled `control_settings`/`external_input`
  writes and mismatched `external_input` readbacks, normalize expected values
  for stepped setting writes before sending, ignore stale `operation_mode` and
  zero-airflow averaging in directional fan planning, and prevent `flow`-only
  refreshes from prematurely settling `_optimistic_levels` against pre-write
  `flow_control` targets.
- Keep `set_cross_ventilation` frost-protection checks aligned with the
  `frost_protection_active` binary sensor (`read_group_available`) across
  transient status timeouts, make remainder distribution order-independent for
  mixed `M-WRG-S`/`M-WRG-II` groups, track write-confirmation aging
  monotonically without counting expired `unverifiable` writes as new issues,
  and scope single-room write/overlay notifications to the affected unit.
- Prevent gateway rescans from reusing a removed unit's internal key when a
  newly paired unit takes its former Modbus address, ensuring the removal
  confirmation dialog is shown instead of silently overwriting the removed
  unit's subentry, device, and entity history.
- Use strict gateway discovery across Config, Options, and Subentry flows so
  connected-link timeouts and protocol errors report `cannot_connect` instead
  of misleading `no_devices_found` / `no_new_units` messages.
- Validate edited serial paths in USB discovery confirmation (`confirm_usb`)
  without crashing on empty or URI-scheme inputs, resolve serial port paths
  before mutating subentries during rescans (updating `unique_id` alongside
  `port`), and pass explicit `reason="reconfigure_successful"` so custom
  reconfigure abort translations are shown.
- Guarantee Modbus client shutdown and cumulative-diagnostics flushing when
  entry setup is cancelled or fails unexpectedly during gateway validation or
  coordinator creation, skip optional gateway MAC reads after coordinator
  shutdown, normalize trimmed serial paths without colliding with another
  entry's `unique_id`, and raise `ConfigEntryError` for invalid stored
  connection settings.
- Guard v1-to-v2 entity migrations against existing target unique IDs and
  missing legacy `rooms` data, ignore boolean `product_id` values and blank
  `app_setup_code` strings when building unit configs/device identifiers, and
  clear active `new_units` repair issues with empty/malformed placeholders on
  restore.
- Clear inactive post-restart missing-sensor issues when a sensor reports valid
  readings again, refresh changed unit/profile placeholders on active issues
  while preserving ignored status, prevent `entry_id` prefix collisions in
  missing-sensor restore and repair target resolution, and remove orphaned
  issues when the profile repair flow aborts with `unknown_unit`.
- Keep directional fan state attributes (`operating_mode_known`,
  `fan_write_may_override_mode`, and `next_write_fallback`) aligned with actual
  write planning across stale `flow_control`, pending writes, and uncertain
  flow, preserve pre-intensive restored fan speeds during sensor-controlled or
  optimistic intensive activation and startup restore races, and avoid wiping
  persisted device `sw_version`/`hw_version` registry fields before late version
  reads complete.
- Report unsupported sensor-control modes on mismatched unit profiles as
  `unknown` instead of `"inactive"`, ignore unselectable optimistic preset
  values, keep the `filter_change_due` trigger and condition working when a
  user customizes the binary sensor's "Show as" `device_class`, and validate
  non-finite (`NaN`/`±inf`) number service inputs as `ServiceValidationError`.
- Restore persisted `TOTAL_INCREASING` thermal energy totals before subscribing
  to coordinator/timer updates, integrate elapsed time with `time.monotonic()`
  while rejecting non-finite/negative power and validating/converting restored
  energy units (including `Decimal`), and reset integrators when coordinator
  updates fail or rooms become unavailable.
- Keep bridge-local `401xx` RF diagnostic entities (`rf_last_seen_age_seconds`,
  `rf_signal_strength`, `device_fault`, `value_error_status`) and the static
  `modbus_slave_id` sensor available during unit RF outages while their gateway
  reads remain fresh, respect `last_update_success` in gateway aggregate
  sensors, and reject `bool` inputs consistently in `absolute_humidity()`.
- Close `CumulativeDiagnostics` and suppress late transport-policy callbacks on
  shutdown so in-flight requests finishing after unload cannot schedule delayed
  storage writes, clamp loaded `request_attempts` to at least the sum of loaded
  `request_failures`, notify reset listeners even if flush fails, and preserve
  concurrent save-throttling timestamps across `async_flush()`.
- Harden diagnostics and System Health redaction for case-variant hostnames,
  uppercase IPv6 literals, trailing-dot FQDNs, Windows COM ports, `entry.title`,
  and partially invalid `entry.data`; snapshot all coordinator diagnostics
  fields before the live gateway probe with a 10-second timeout; and guard
  `system_health_info()` against missing `runtime_data` while aggregating
  multiple loaded entries.
- Let Home Assistant render dynamic state-aware icons for `CONNECTIVITY` and
  generic `PROBLEM` binary sensors (`connectivity`, `gateway_connectivity`,
  `error_status`, `device_fault`, `value_error_status`), add state-aware icons
  for `data_health` and `rf_comm_status`, add icons for `modbus_device_path`,
  `modbus_slave_id`, and the `filter_change_due` trigger and condition, and
  align `options.step.init.description` across all 10 locales with each unit
  subentry's localized **Change profile** action label (along with German
  localization polish and language-neutral USB discovery fallbacks).
- Harden the hardware CLI tools (`tools/_link.py`, `tools/write_registers.py`,
  and sibling diagnostic/benchmark scripts) to guard all mutating `TmodbusUnit`
  methods, unsafe FC `0x08` diagnostics sub-functions, broadcast `0`, and
  pre-validated write sequences; propagate lost-link `ModbusConnectionError`
  with exit code `2`; eliminate the `--single-client` backend race in
  `tools/mock_gateway.py`'s MBAP bridge; and improve mock/test-double fidelity
  and branch coverage.

### Other Changes (Unreleased)

- Align user and developer documentation (`README.md`, `CONTROLS.md`,
  `DIAGNOSTICS.md`, `DEVELOPER.md`, `LIVE_GATEWAY_TESTS.md`,
  `INTEGRATION_QUALITY_SCALE.md`, `TODO.md`) with post-review UI labels,
  availability rules, and tool behavior; SHA-pin `github/codeql-action` in
  `codeql.yml`, enforce strict `vX.Y.Z` tag validation in `release.yml`, set
  `persist-credentials: false` on read-only workflow checkouts, and add the CI
  repository-hygiene check to `Makefile` (`make check`).

## 6.0.1 - 2026-12-14

### Fixes (6.0.1)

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

## 6.0.0 - 2026-12-07

### Breaking Changes (6.0.0)

- **Breaking:** The optional external control input entities
  (`external_input_level`, `external_input_on_delay`, `external_input_run_on`)
  are now configurable `number` entities instead of read-only `sensor`
  entities. Old `sensor` registry entries are removed automatically on startup;
  update any dashboards or automations that referenced them to use the `number`
  entities.

### New Features (6.0.0)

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

### Fixes (6.0.0)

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

### Other Changes (6.0.0)

- Document user-reported operation on `M-WRG-S` and `M-WRG-S/Z-T-F` units.

## 5.1.0 - 2026-11-05

### New Features (5.1.0)

- **Modbus TCP:** Connect through a Modbus TCP/MBAP endpoint as well as USB
  serial or a raw RTU-over-TCP bridge. The connection type and TCP port can be
  changed later without replacing the integration entry or unit devices.

### Improvements (5.1.0)

- Extend the local mock gateway with an optional MBAP-to-RTU bridge for
  software testing. With `--mbap-bridge-exceptions`, it answers like most real
  bridges with exception `0x0A` or `0x0B` when the gateway side is unreachable
  or silent.
- The README shows which type plate belongs to which profile, for example
  `M-WRG-S/Z-T-F` → `M-WRG-S (-F)`.

### Fixes (5.1.0)

- `-F` and `-FC` units read only the registers of their fitted sensors again,
  as before 5.0.0. An `M-WRG-S/Z-T-F` refused the combined read of 5.0.0,
  which left all of its temperature and humidity sensors unavailable. The
  `O/VOC-AUL` profile still reads its sensors together and now reads the
  supply air temperature separately.
- Temperatures stay available when only the humidity, CO2, or VOC values of a
  unit cannot be read. **Read health** and the diagnostics download show those
  values as a separate `air_quality` group.

## 5.0.0 - 2026-11-04

### Breaking Changes (5.0.0)

- **Breaking:** Requires Home Assistant `2026.11.0` or newer.
- **Breaking:** Each unit is now stored as its own entry under the gateway.
  The update moves existing units automatically and keeps their devices,
  entities, entity IDs, and settings. An earlier release cannot load the
  updated configuration; restore a backup to go back.
- **Breaking:** The profile editor in the options is replaced by
  **Reconfigure** on each unit. **Scan for new units** still lets you change
  the profiles of all units in one step.

### New Features (5.0.0)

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

### Improvements (5.0.0)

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

### Fixes (5.0.0)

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

### Other Changes (5.0.0)

- List the integration in the fans and ventilation category in the Home
  Assistant community catalog.
- The diagnostics download format has changed and now includes more unit and
  operating-mode details.

## 4.6.1 - 2026-10-22

### New Features (4.6.1)

- Add optional gateway sensors counting requests, communication failures,
  reconnections, and read and command problems. They are disabled by default and
  do not generate additional gateway requests.
- Include detailed counts by unit and command in the diagnostics download.
  Counts survive restarts, start fresh for a new integration entry, and are
  deleted when that entry is removed.

### Fixes (4.6.1)

- Keep successful unit updates when optional gateway diagnostics return an
  invalid value, and improve recovery from invalid communication responses.

## 4.6.0 - 2026-10-21

### Improvements (4.6.0)

- Show each unit's app setup code during setup and rescans, making it easier to
  match the listed units to their physical labels.
- Improve how Home Assistant identifies units without losing existing details.

## 4.5.1 - 2026-10-21

### Improvements (4.5.1)

- Display gateway uptime in days with one decimal place instead of raw seconds.
- Show RF load with two decimal places, and mean response time and successful
  Modbus requests with no decimal places.

## 4.5.0 - 2026-10-21

### Requirements (4.5.0)

- Requires Home Assistant `2026.10.2` and HACS `2.0.5` or newer.

### Breaking Changes (4.5.0)

- Remove the gateway available/unavailable unit counts, device-error
  and due-filter counts, consecutive timeout count, stale read-group count, and
  link-reconnection count, as well as each unit's **Last command status**.
  Replace the last-response-age entity with **Last Modbus response**. Update
  automations and dashboards that use the removed entities; their registry
  entries are cleaned up automatically.
- Rename gateway **Reachable** to **Modbus connection** and detect a connection
  outage after 30 seconds instead of 120 seconds.
- Rename the optional success-rate sensor to **Successful Modbus requests
  (5 min)**.

### New Features (4.5.0)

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

### Improvements (4.5.0)

- Failed or unconfirmed commands still appear in Read health diagnostics.
- Prevent overlapping gateway requests when reading its identity at startup.
- Add the gateway MAC address to its Home Assistant device information and
  update diagnostic labels, icons, and documentation.

## 4.4.0 - 2026-10-21

### New Features (4.4.0)

- Add gateway diagnostics for connection problems, unit availability, device
  errors, and filters due for replacement.
- Show total measured supply and extract airflow. If readings are missing, the
  totals stay unknown and identify the affected units.
- Add optional gateway response-time, request-success-rate, and experimental
  uptime sensors. Uptime behavior after a restart still needs hardware testing.
- Add per-unit diagnostics for availability, the last successful update,
  command status, and the difference between supply and extract airflow.

### Documentation and Translations (4.4.0)

- Add English and German labels and documentation for the new diagnostics.

Some of these diagnostics were removed or renamed in 4.5.0; see its migration
notes above.

## 4.3.1 - 2026-10-17

### Documentation (4.3.1)

- Simplify the README and move detailed control, polling, and availability
  guidance into focused user documentation.

### New Features (4.3.1)

- Add automation examples for scheduled quick modes and Read health alerts.

## 4.3.0 - 2026-10-16

### Fixes (4.3.0)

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

### Improvements (4.3.0)

- Improve airflow, quick-mode, and intensive-ventilation feedback after a
  command, including when a confirmation is delayed.
- Reduce unnecessary requests for sensors a unit does not have and improve
  recovery from connection and setup failures.
- Show clearer, translated messages for gateway connection and command errors.

## 4.2.0 - 2026-10-16

### Fixes (4.2.0)

- Improve confirmation of balanced airflow changes. Changes made during
  intensive ventilation can be confirmed after it ends, within ten minutes of
  the command.
- Report unit outages and recoveries more consistently and reduce repeated
  messages in the logs.

## 4.1.1 - 2026-10-14

### Improvements (4.1.1)

- Preserve the configured maximum request rate when moving it into integration
  options.
- Log when a unit becomes unavailable or recovers, with fewer repetitive
  connection messages.

### Fixes (4.1.1)

- Report invalid humidity or CO2 control ranges as input validation errors.

### Documentation and Translations (4.1.1)

- Add English and German descriptions to setup and options fields, and clarify
  how the shared request-rate limit works.
- Expand the documentation for controls, updates, automations, filter changes,
  and removing the integration.

## 4.1.0 - 2026-10-09

### Improvements (4.1.0)

- Improve operating-mode and airflow feedback, including on units that do not
  report their settings until after a change. The change still needs testing
  with M-WRG-S hardware.
- During intensive ventilation, the operating mode, airflow targets, and quick
  mode keep their last known values. After a restart during intensive
  ventilation, they remain unknown until it ends.
- Check airflow and mode changes made during intensive ventilation after the
  override ends, instead of incorrectly reporting a mismatch.
- Retry readings that fail at startup sooner.

### Fixes (4.1.0)

- Clear previous read-health errors when operating-mode status reads succeed.

## 4.0.1 - 2026-10-08

### Improvements (4.0.1)

- Apply the configured request-rate limit across all units and read retries.
  Changes to the limit take effect immediately.
- Show available startup data progressively, starting with airflow, instead of
  waiting for every reading. Values not yet read remain unknown.
- Improve read-health reporting during startup and after recovery.

### Fixes (4.0.1)

- Clear an outdated intensive-ventilation read error when the shorter
  operating-mode read succeeds but intensive status is unavailable.

## 4.0.0 - 2026-10-03

### Requirements (4.0.0)

- Requires Home Assistant `2026.10` or newer.

### New Features (4.0.0)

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

### Improvements (4.0.0)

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

### Fixes (4.0.0)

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

## 3.1.0 - 2026-09-30

### New Features (3.1.0)

- Add optional diagnostic sensors for the gateway port and unit addresses.

### Fixes (3.1.0)

- Prevent an error after repeated failures to read optional device information.

## 3.0.2 - 2026-08-18

### Improvements (3.0.2)

- Update the airflow and operating-hours icons.

## 3.0.1 - 2026-08-18

### Compatibility (3.0.1)

- Allow an earlier version of the Modbus library to be installed.

## 3.0.0 - 2026-08-07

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

### New Features (3.0.0)

- Select **Individual** in quick mode to leave a running quick mode.

### Breaking Changes (3.0.0)

- Requires Home Assistant `2025.1` and `pymodbus` `3.14` or newer.
- Control airflow with separate **Supply air** and **Extract air** fans. Equal
  settings run the unit balanced; different settings run it unbalanced. Set
  both to zero to switch the unit off. Turning it back on starts both directions,
  as does the first fan adjustment after a sensor-driven mode.
- **Quick mode** no longer offers `Extract` and `Supply`; set one fan to zero
  instead. When such a mode is selected in the Meltem app, quick mode shows
  `Individual` and the fans show the airflow.
- **Sensor control** offers sensor-driven modes and `Off`; units without a
  humidity or CO2 sensor no longer have this entity. Its `Off` option ends
  sensor control without switching the unit off.
- Intensive ventilation is now a switch, so it can also be stopped. The old
  button and status sensor are removed automatically.
- Units without humidity or CO2 sensors no longer offer outdoor, extract, or
  supply air temperature sensors; they retain the exhaust air temperature.

### Fixes (3.0.0)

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

### Improvements (3.0.0)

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

## 2.0.0 - 2026-04-01

### New Features (2.0.0)

- Add quick modes for low, medium, high, supply-only, and extract-only
  ventilation.
- Add a button to start intensive ventilation and a sensor showing whether it
  is active.

### Breaking Changes (2.0.0)

- Remove two diagnostic status sensors whose meaning was not yet clear.

### Improvements (2.0.0)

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

Airflow and intensive-ventilation controls changed again in 3.0.0; see its
migration notes above.

## 1.1.0 - 2026-04-01

### Improvements (1.1.0)

- Reduce gateway traffic by combining sensor readings and avoid unnecessary
  Home Assistant updates when values have not changed.

## 1.0.0 - 2026-03-16 (Initial version)

### Features (1.0.0)

- Initial release of the Meltem Home Assistant integration, with USB and
  gateway-backed discovery for Meltem `M-WRG-GW`.
- Support for `M-WRG-S` and `M-WRG-II` profile variants.
- Sensors, airflow controls, and operating modes including humidity and CO2
  control on supported units.
- Config and options flows, diagnostics, and System Health.
- Polling and write behavior tuned against real gateway hardware.
