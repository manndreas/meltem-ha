# Control behavior

## Where is each setting?

Meltem Modbus organizes controls and settings across four layers so everyday
airflow operation stays immediate while gateway wiring and unit configuration
remain safe:

- **Dashboard cards & device entities (immediate):** Adjust directional or
  linked airflow, quick modes, operating modes & local app programs, intensive
  ventilation, weekly schedule (`switch.<unit>_weekly_schedule`), and
  cross-ventilation directly on the built-in **Meltem** dashboard or each
  unit's Home Assistant device page.
- **Unit configuration entities (admin-only for interactive users, disabled by
  default):** Edit persistent device settings (keypad presets, intensive
  airflow & duration, app program parameters, hardware cross-ventilation
  defaults, standby & acoustics, humidity/CO₂/2-sensor VOC curves, and opt-in
  230 V external-input parameters once enabled) and on-device weekly schedules
  directly in the built-in **Meltem** dashboard (**Settings** tab,
  `meltem-unit-settings-card`, and `meltem-schedule-card`) — or
  enable any individual configuration entity on the unit's Home Assistant
  device page for automations or dashboard-free use; writes commit directly to
  the unit with readback.
- **Integration options (*Meltem → Settings* or *Settings → Devices & services
  → Meltem Modbus → Configure*):** Tune the shared Modbus request rate, sidebar
  dashboard visibility, unified room sorting, DIN 1946-6 building physics &
  external outdoor temperature sensor, and filter inspection reminders live
  without reloading the Modbus link, or rescan gateway units in Home Assistant.
- **Gateway Reconfigure & unit subentries:** Change USB serial / TCP transport
  (**Reconfigure**), add or remove units (**Add unit** / **Delete**), or switch
  a unit's hardware profile (**Change profile**); these structural changes
  reload the integration cleanly while preserving entity IDs.

| Topic / Setting | Where to change it | Scope | Takes effect |
| --- | --- | --- | --- |
| **Room airflow & fan linking** (`Supply air`, `Extract air`, `Link supply and extract air`, custom balanced/split targets) | **Room** card (`meltem-room-card`), **House** card (`meltem-house-control-card` **Custom** / **All off**), unit device page, or `meltem_ventilation.set_airflow` | Unit / All units | Immediate (single Modbus commit per unit; link switch is local HA state) |
| **Quick modes, operating modes, app programs & intensive override** (`Low` / `Medium` / `High`, `Interval` / `Temperature program` / `Night ventilation`, `Humidity` / `CO₂` / `Auto`, `Intensive ventilation`) | **Room** card (unified mode dropdown & Intensive button), **House** card (**Mode ▾** & **Intensive**), or unit device page | Unit / All units | Immediate Modbus write (with optimistic target feedback) |
| **Weekly schedule (on-device schedule)** (`switch.<unit>_weekly_schedule` toggle + up to 42 weekly switchpoints / 6 per day) | **Room** card unified mode dropdown, **Weekly schedule** card (`meltem-schedule-card`), **Meltem → Settings** (per-room **Weekly schedule** subpage), unit device page, or `get_schedule` / `set_schedule_point` / `delete_schedule_point` / `clear_schedule` / `copy_schedule` | Unit / Multiple units | Toggle is immediate household control; schedule edits are admin-only and saved directly on the unit |
| **Multi-room cross-ventilation & favorites** (Supply / Unchanged / Extract roles, auto-balance, saved favorites) | **Cross-ventilation** subview (`meltem-cross-ventilation-card`), **House** card **Cross-ventilation ▾** menu, or `meltem_ventilation.set_cross_ventilation` | Multiple units | Immediate sequential Modbus writes (favorites synced in Home Assistant across devices) |
| **Persistent device settings** (21–33 profile-gated parameters: keypad presets & keypad lock, intensive flow/duration, app programs, hardware cross-air defaults, standby, filter buzzer, `M-WRG-II` LED on-times, 2-sensor VOC) | **Meltem → Settings** (per-room subpages & **Device overview**), **Unit settings** card (`meltem-unit-settings-card`), opt-in disabled-by-default configuration entities on the unit device page (admin-only for interactive users), or `sync_device_settings` / `copy_device_settings` | Unit / Multiple units | Immediate write to the unit with readback; cached locally and synced gently in the background |
| **Humidity & CO₂ sensor-control curves** (`starting point`, `minimum level`, `maximum level`) | **Meltem → Settings** (per-room **Sensor curves** subpage), **Unit settings** card (`meltem-unit-settings-card`, batched Save/Discard), or opt-in disabled-by-default configuration entities on the unit device page (admin-only for interactive users) | Unit (`-F` / `-FC` / `O/VOC-AUL`) | Immediate Modbus write with readback |
| **Wired 230 V external control input** (`level`, `switch-on delay`, `run-on time`) | Opt-in disabled-by-default `number` entities on unit device page (also surfaced under **Meltem → Settings → External 230 V input** and `meltem-unit-settings-card` once enabled; admin-only for interactive users) | Unit | Enabling starts hourly polling; writes apply immediately with readback |
| **Gateway request rate, sidebar dashboard & room sorting** (`max_requests_per_second`, `show_sidebar_dashboard`, `room_sort_mode`, `room_order`) | **Meltem → Settings** (**Dashboard & room order** / **Advanced & gateway**) or **Configure → Change request rate** / **Dashboard settings** | Gateway | Immediate in place (no Modbus reload) |
| **Building physics & DIN 1946-6 ventilation concept** (living area, insulation level, planner `FL/RL/NL/IL` targets, external outdoor temperature sensor, room volumes, cold-surface sensors) | **Meltem → Settings → DIN 1946-6 & building physics** or **Configure → Building physics & ventilation concept** | Gateway & per-unit | Immediate in place (no Modbus reload; dedicated sensors disabled by default) |
| **Filter inspection reminders & acknowledgements** (`filter_check_mode`, `filter_check_days`, `filter_heating_season_hint`; **Mark checked**) | **Meltem → Settings → Filter maintenance** or **Configure → Filter maintenance & reminders**; acknowledge via **Mark checked** in `meltem-filter-maintenance-card` or `meltem_ventilation.acknowledge_filter_check` (admin-only) | Gateway / Unit | Immediate in place (zero Modbus traffic) |
| **Per-unit self-test & diagnostic counter reset** (`run_self_test`, `cancel_self_test`, `Reset diagnostic counters`) | **System** tab (`meltem-system-health-card`, admin-only), `meltem_ventilation.run_self_test` / `cancel_self_test`, or gateway device page (`Reset diagnostic counters` button, disabled by default, admin-only) | Unit / Gateway | Immediate (self-test runs sequentially and restores state afterwards) |
| **Gateway commissioning, timezone sync & soft-reboot** (local RF unit pairing/unbinding, EU-DST/timezone sync, non-destructive soft-reboot) | **Settings** tab (`meltem-integration-settings-card` → **Advanced & gateway** and room `⋮` menu, admin-only), **Add unit → Pair new ventilation unit**, `button.<gateway>_soft_reboot` (disabled by default), or `sync_gateway_time_settings` / `reboot_gateway` | Gateway / Unit | Immediate (`~3 s` reconnect on soft-reboot; pairing/unbinding reloads integration cleanly) |
| **Gateway connection, units & hardware profiles** (USB / RTU over TCP / MBAP, add/remove units, change profile) | **Reconfigure** (gateway link), **Add unit** / **Change profile** / **Delete** on unit subentries, **Configure → Rescan gateway units**, or **Settings → System → Repairs** | Gateway / Unit | Reloads integration |
| **Physical unit / app-only actions** (physical filter counter reset) | Official Meltem app or physical unit keypad | Unit | Managed outside Modbus |

## Directional fans

Each unit is exposed as two `fan` entities (`1 m³/h` per speed step, up to
`97 m³/h` on `M-WRG-S` and `100 m³/h` on `M-WRG-II`):

- **Supply air** — target airflow of the supply fan
- **Extract air** — target airflow of the extract fan

Each unit also provides a **Link supply and extract air** switch (off by
default, restored across Home Assistant restarts; disabling or removing the
switch while loaded automatically uncouples the fans):

- When **off** (default), setting both fans to the same value runs the unit
  balanced, setting them to different values runs unbalanced operation, and
  setting one to zero runs extract-only or supply-only (like the `Abluft` /
  `Zuluft` shortcuts of the Meltem app, with the airflow you set). When both
  are zero, the unit is switched off; turning either direction back on starts
  both directions again.
- When **on**, adjusting or toggling either **Supply air** or **Extract air**
  writes balanced airflow to both directions in one Modbus command, and turning
  either fan off switches the whole unit off (`0/0`). External commands such as
  `meltem_ventilation.set_airflow`, `meltem_ventilation.set_cross_ventilation`,
  or the Meltem app can still set unbalanced airflow at any time.

See the [dashboard guide](./DASHBOARD.md) for the built-in Meltem sidebar
dashboard, custom cards, and ready-to-copy standard Lovelace card examples.

A new fan value is shown immediately. The `level_source` attribute identifies
whether the displayed airflow is a `pending` write, a confirmed `target`, or
`measured` airflow. Turning on a fan that is already running (without a target
speed) changes nothing, so it does not end a running sensor mode. Turning on a
stopped direction restores its last non-zero manual speed, including across
Home Assistant restarts (speeds during intensive ventilation are not stored);
if none is stored yet, it starts at 50 %. When **Link supply and extract air**
is off and the opposite direction cannot be read, a non-zero value is applied
to both directions, and switching off a single direction is refused instead of
stopping the whole unit.

## Quick mode

The **Quick mode** selector provides the Meltem app shortcuts `Low`, `Medium`
and `High`. Their configured airflow targets (`keypad_low_airflow`,
`keypad_medium_airflow`, `keypad_high_airflow`) are synced locally from each
unit and displayed directly on the Room card's quick-select preset buttons. Selecting `Low`,
`Medium` or `High` also clears an active intensive override. `Individual` means
no selectable `Low`, `Medium` or `High` quick mode is active; selecting
`Individual` leaves an active quick mode while keeping the current airflow
behavior. Extract-only and supply-only operation also appears as `Individual`
in this selector and is shown through the two fan values.

## Operating mode, sensor control & local app programs

The **Sensor control** selector (`select.<unit>_sensor_control`) is available
on **all** unit profiles and combines local Meltem app programs with
profile-gated sensor-driven modes:

- **All profiles (`s_plain`, `ii_plain`, and sensor models):** `Off`
  (`inactive`), `Interval` (`interval`), and `Night ventilation`
  (`night_ventilation`, Summer-Night program — writable locally even though the
  official app has no dedicated button).
- **Humidity-capable profiles (`-F`, `-FC`, `O/VOC-AUL`):** additionally
  `Humidity control` (`humidity_control`) and `Temperature program`
  (`temperature_program`, gated to profiles with a supply-air temperature
  sensor).
- **CO₂-capable profiles (`-FC`, `O/VOC-AUL`):** additionally `CO₂ control`
  (`co2_control`) and `Automatic` (`automatic`).

Selecting `Off` (`inactive`) ends a running sensor mode or app program and
returns the unit to manual airflow (falling back to the unit's synced
`keypad_medium_airflow` or `30 m³/h` if the program was in a `0/0 m³/h` pause);
it does nothing when no automated mode is active. While a sensor mode or app
program is active, the unit chooses airflow itself, so the fans show measured
values instead of targets. Setting a non-zero fan speed leaves the active mode
with a balanced airflow; when **Link supply and extract air** is off, setting
one direction to zero selects one-sided operation without stopping the whole
unit.

Sensor-capable units also provide writable configuration `number` entities
(disabled by default — all curve parameters remain directly editable in the
built-in **Meltem** dashboard under **Unit settings**, and any individual
entity can be enabled on the unit's Home Assistant device page for automations
or dashboard-free use; refreshed approximately once per hour):

- On `-F`, `-FC`, and `O/VOC-AUL` units: **Humidity starting point**
  (`40..80 %`, step `1 %`), **Humidity minimum level** (`0..100 %`, step
  `10 %`), and **Humidity maximum level** (`10..100 %`, step `10 %`).
- Additionally on `-FC` and `O/VOC-AUL` units: **CO₂ starting point**
  (`500..1200 ppm`, step `1 ppm`), **CO₂ minimum level** (`0..100 %`, step
  `10 %`), and **CO₂ maximum level** (`10..100 %`, step `10 %`).

A minimum level cannot be set above the corresponding maximum level (or vice
versa). Each write normalizes to the manufacturer step and reads back the
stored value from the gateway. Interactive writes require Home Assistant
administrator rights (automations and system contexts remain allowed).

## Weekly schedule (`switch.<unit>_weekly_schedule`)

Each unit exposes a primary household **Weekly schedule** switch
(`switch.<unit>_weekly_schedule`, usable by non-admin household users alongside
`switch.<unit>_intensive_ventilation`) that arms or disarms the unit's stored
on-device weekly schedule (up to 42 switchpoints total, max 6 per weekday).

- Turning the switch **on** activates the unit's stored weekly schedule
  directly (even from `Off`); if the schedule has not synced yet, the
  integration probes slot `0` on demand and refuses to arm an empty schedule.
- Sending a normal manual or preset command while the weekly schedule is armed
  temporarily overrides the current period while keeping the schedule armed for
  the next switchpoint.
- Turning the switch **off** disarms the weekly schedule without deleting its
  stored switchpoints and restores the prior base mode. Clearing the schedule
  or deleting its final switchpoint while armed automatically disarms the
  switch.

## Persistent device settings

Each unit provides **21–33** persistent configuration `number` and `switch`
entities (`33` on `M-WRG-II (O/VOC-AUL)`, `29` on `M-WRG-II (-F)` / `(-FC)`,
`26` on `M-WRG-II`, `24` on `M-WRG-S (-F)` / `(-FC)`, and `21` on `M-WRG-S`;
disabled by default under **Configuration** on the device page to keep the
entity list tidy — all settings remain directly accessible in the built-in
**Meltem** dashboard under **Meltem → Settings**, and any entity can be enabled
in one click on the unit's Home Assistant device page for automations or
dashboard-free use; zero extra state
attributes to keep the Recorder compact, admin-only for interactive users;
automations and system contexts remain allowed). Values are cached locally in
Home Assistant and synced gently in the background (loading keypad presets and
intensive settings first, then syncing the remaining settings during idle bus
intervals without delaying 10 s airflow polls), so enabling any entity exposes
its live value immediately. Airflow settings use the nominal `0..100 m³/h` range (`step = 1` on `M-WRG-II`,
`step = 10` on `M-WRG-S`):

| Group | Entities (`number` / `switch`) | Profiles | Range & Step |
| --- | --- | --- | --- |
| **Intensive** | `intensive_airflow`, `intensive_duration` | All | `0..100 m³/h`, `0..240 min` (`1`) |
| **Keypad** | `keypad_low_airflow`, `keypad_medium_airflow`, `keypad_high_airflow`, `keypad_enabled` (`switch.<unit>_keypad_enabled` — enables/locks the physical unit keypad) | All | `0..100 m³/h`; `bool` |
| **Keypad (Key 4)** | `keypad_key4_extract_airflow`, `keypad_key4_supply_airflow` | `M-WRG-II` | `0..100 m³/h` (`1`) |
| **Cross-air defaults** | `cross_air_supply_mode_supply_airflow`, `cross_air_supply_mode_extract_airflow`, `cross_air_extract_mode_supply_airflow`, `cross_air_extract_mode_extract_airflow` | All | `0..100 m³/h` |
| **Standby, acoustics & LEDs** | `standby_pause_time` (`1..255 min`), `standby_sample_time` (`5..255 min`), `standby_sample_airflow` (`10..100 m³/h`), `standby_close_flaps` (`switch`), `filter_buzzer_enabled` (`switch`) (All); `mode_led_on_time` (`number.<unit>_mode_led_on_time`, `0..180 s`), `status_led_on_time` (`number.<unit>_status_led_on_time`, `0..180 s`) (`M-WRG-II`) | All / `M-WRG-II` | per-entity |
| **Interval program** | `interval_operating_airflow`, `interval_pause_airflow`, `interval_operating_time` (`1..1440 min`), `interval_pause_time` (`1..1440 min`) | All | per-entity |
| **Temperature program** | `temperature_program_airflow` (`0..100 m³/h`), `temperature_program_min_supply_temp` (`0.0..50.0 °C`, `0.5`), `temperature_program_max_supply_temp` (`0.0..50.0 °C`, `0.5`, enforces `min ≤ max`) | `-F`, `-FC`, `O/VOC-AUL` | per-entity |
| **Summer-Night program** | `night_ventilation_supply_airflow`, `night_ventilation_extract_airflow` (All); `night_ventilation_duration` (`0..1440 min`, `M-WRG-II` only) | All / `M-WRG-II` | per-entity |
| **2-sensor VOC** | `two_sensor_voc_enabled` (`switch`), `two_sensor_voc_threshold` (`0..4000 ppm`, step `10`), `two_sensor_voc_min_supply_airflow` (`0..100 m³/h`), `two_sensor_voc_delay` (`0..120 min`) | `O/VOC-AUL` | per-entity |

If an older firmware model refuses an optional parameter, only that individual
entity becomes `unavailable` while all other settings continue working.

## Intensive ventilation

**Intensive ventilation** is a separate switch because it is a temporary
override that does not replace the active quick mode. It can be cancelled
before the configured intensive duration (editable locally under **Unit
settings** → **Keypad & Intensive** or via `number.<unit>_intensive_duration`,
as well as in the Meltem app) has elapsed; switching the unit
off (`0/0`) or selecting a `Low`, `Medium` or `High` quick mode also ends an
active intensive override. Other airflow and sensor-control commands leave a
running override in place; once it has run out, the next such command also
resets the unit's intensive setting so that it does not start again.

## External control input

Each unit offers optional configuration numbers (disabled by default) for its
wired 230 V external control input (`Externer Steuereingang`):

- **External control input level** (`10..100 %`, step `10 %`)
- **External control input switch-on delay** (`0..240 min`, step `1 min`)
- **External control input run-on time** (`0..240 min`, step `1 min`)

Enabling any of these entities polls its setting approximately once per hour
(disabling it stops those reads); writing a new value saves it to the unit and
reads back the stored setting (admin-only for interactive users; automations
and system contexts remain allowed). Commands triggered by an active physical
external input take precedence over Modbus airflow commands on the unit.

## Gateway soft-reboot button (`button.<gateway>_soft_reboot`)

The gateway device exposes a disabled-by-default configuration button
(`button.<gateway>_soft_reboot`, listed under **Configuration**, admin-only for
interactive users; automations and system contexts remain allowed). Pressing it
sends a non-destructive soft-reboot to `M-WRG-GW`, cleanly disconnects the
USB/TCP link while the gateway restarts (`~3 s`), probes until ready, and clears
transient read/mode backoffs. All RF unit pairings, weekly schedules, and
persistent settings stay stored in gateway memory. Destructive factory reset is
permanently blocked and cannot be triggered by any entity, service, or UI
action.

## Service actions

### `meltem_ventilation.set_airflow`

Sets explicit supply and extract airflow targets in **m³/h** for one or more
targeted Meltem units in a single Modbus write commit per unit:

- **Target:** accepts standard Home Assistant targets — Meltem unit
  `device_id`, any Meltem `fan` `entity_id` (multiple fan entities of the same
  unit deduplicate to one write; `entity_id: all` targets every active unit
  across loaded gateways), `area_id`, `floor_id`, `label_id`, or an explicit
  gateway `device_id` to update all units behind that gateway. Targeting an
  area, floor, or label that contains the gateway device only resolves units in
  that target and does not spill over to the gateway's other units. Supports
  standard `exclude` filters (`device_id`, Meltem `fan` `entity_id`, `area_id`,
  `floor_id`, `label_id`, including excluding a gateway via `exclude.device_id`).
- `supply_airflow` (required, UI default `30 m³/h`): integer target supply
  airflow in m³/h (`0` up to each unit's rated maximum: `97 m³/h` on `M-WRG-S`,
  `100 m³/h` on `M-WRG-II`).
- `extract_airflow` (required, UI default `30 m³/h`): integer target extract
  airflow in m³/h (`0` up to each unit's rated maximum).

Every targeted unit is validated against its model-specific maximum before any
Modbus write is sent. Equal values write balanced operation (`0/0` switches the
unit off and clears any active intensive override); differing values write
unbalanced operation in one commit without needing two separate fan slider
writes.

### `meltem_ventilation.set_cross_ventilation`

Configures cross-ventilation (`Querlüftung`) across two disjoint groups of
Meltem units:

- `supply_devices` (required): Meltem unit device IDs to run supply-only
  (`extract = 0 m³/h`).
- `extract_devices` (required): Meltem unit device IDs to run extract-only
  (`supply = 0 m³/h`).
- `airflow` (required, UI default `30 m³/h`): target airflow in m³/h
  (`1..100 m³/h` selector range, validated per unit against `1` up to its
  model-specific maximum), per unit on the larger group when balancing is
  enabled (for example, 2 supply + 1 extract at `30 m³/h` sets `30 m³/h` per
  supply unit and `60 m³/h` on the extract unit; any integer remainder m³/h is
  assigned to higher-capacity units first).
- `balance_airflow` (optional, default `true`): when enabled, distributes
  airflow so total supply m³/h matches total extract m³/h even when the two
  groups contain different numbers of units. When `false`, every unit runs at
  `airflow` in its assigned direction.

The action validates every participating unit's model-specific maximum airflow
and refuses to start cross-ventilation if frost protection is currently
reported active on any participating unit, before sending any Modbus writes.

Multi-unit actions (`set_airflow` and `set_cross_ventilation`) write to each
unit sequentially over the shared gateway link and stop on the first failed
write; if earlier units were already updated before the error, the error
message lists those updated units so you know the system is in a partial state.

### `meltem_ventilation.export_dashboard_config`

Response-only action that returns the generated Meltem Lovelace dashboard (or a
single view) as editable YAML or JSON without issuing any Modbus requests:

- `format` (optional, default `yaml`): `yaml` or `json`.
- `language` (optional): `en` or `de` (defaults to Home Assistant's configured
  language).
- `view` (optional): export a single view (`overview`, `cross-ventilation`,
  `climate`, `maintenance`, `settings`, `device-config`, or `room`) instead of
  the full multi-view dashboard.
- `unit` (optional, used with `view: room`): Meltem unit device ID, unit name,
  or unit key.
- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).
- **Permissions:** requires Home Assistant administrator rights when invoked by
  an interactive user (automations and system contexts remain allowed).

See the [dashboard guide](./DASHBOARD.md) for an example call.

### `meltem_ventilation.run_self_test`

Runs an opt-in sequential airflow self-test (`20 → 50 → 80 m³/h` balanced
targets) on one unit or all configured units, checks whether measured supply
and extract airflows follow within tolerance, and restores each unit's previous
operating state afterwards:

- `unit` (optional): single Meltem unit device ID, unit key, or unit name;
  omit to test all configured units sequentially.
- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).
- **Permissions:** requires Home Assistant administrator rights when invoked by
  an interactive user (automations and system contexts remain allowed).
- **Response:** optionally returns response data containing run status,
  timestamps, per-unit verdicts, per-step targets, measured flows, deviations,
  settle times, and restoration status.

See [Per-unit self-test](./DIAGNOSTICS.md#per-unit-self-test) for tolerance
thresholds, safety guards, and where results appear.

### `meltem_ventilation.cancel_self_test`

Cancels an active per-unit airflow self-test cooperatively between Modbus
requests and restores the active unit's previous operating state:

- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).
- **Permissions:** requires Home Assistant administrator rights when invoked by
  an interactive user (automations and system contexts remain allowed).

### `meltem_ventilation.acknowledge_filter_check`

Acknowledges the current intermediate filter inspection reminder for one Meltem
unit until the unit's filter countdown resets (or remaining days rise above the
acknowledged value), performing zero Modbus traffic:

- `unit` (required): Meltem unit device ID, unit key, or unit name.
- **Permissions:** requires Home Assistant administrator rights when invoked by
  an interactive user (automations and system contexts remain allowed).

### `meltem_ventilation.sync_device_settings`

Refreshes cached persistent device settings (and optionally the weekly
schedule) from one unit or all configured units (optionally returns response
data; admin-only for interactive users):

- `unit` (optional): single Meltem unit device ID, unit key, or unit name;
  omit to sync all configured units with bus-safe pacing.
- `include_schedule` (optional, default `true`): also refresh the unit's
  on-device weekly schedule.
- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).

### `meltem_ventilation.copy_device_settings`

Copies persistent device settings from one source unit to one or more target
units (optionally returns response data; admin-only for interactive users),
skipping unchanged parameters and yielding the gateway lock between writes so
routine airflow polling stays fresh:

- `source_unit` (required): source Meltem unit device ID, unit key, or unit name.
- `target_units` (required): one or more target Meltem units (cannot include
  `source_unit`).
- `groups` (optional): subset of setting groups (`intensive`, `keypad`,
  `cross_air`, `standby`, `interval`, `temperature`, `night`, `two_sensor`);
  omit to copy all profile-compatible groups.
- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).

### `meltem_ventilation.get_schedule`

Response-only action returning a unit's weekly schedule switchpoints and
`active` flag:

- `unit` (required): Meltem unit device ID, unit key, or unit name.
- `refresh` (optional, default `false`): read fresh switchpoints from the
  gateway instead of returning the local cache (requires administrator rights
  when `refresh: true`).

### `meltem_ventilation.set_schedule_point`

Adds one or more weekly schedule switchpoints (across one or more selected
weekdays) or edits an existing slot (optionally returns response data;
admin-only for interactive users):

- `unit` (required): Meltem unit device ID, unit key, or unit name.
- `days` (required): list of weekday indices (`0` = Monday … `6` = Sunday; must
  contain exactly 1 day when `slot` is provided).
- `hour` (`0..23`), `minute` (`0..59`), and `mode` (`off`, `low`, `medium`,
  `high`, `manual`, `unbalanced`, `humidity_control`, `co2_control`,
  `automatic`; sensor modes are profile-gated).
- `supply_airflow` / `extract_airflow` (optional, `0..100 m³/h` in steps of
  `10`): required for `manual` (`supply_airflow`, `10..100`) and `unbalanced`
  (both directions, `0/0` rejected).
- `slot` (optional, `0..41`): edits that slot (using in-place `EDIT` when the
  timestamp is unchanged or `DELETE + ADD` when the timestamp moves).
- `expected_day`, `expected_hour`, `expected_minute` (optional, all three
  together when provided): concurrency guard verifying the target slot before
  mutating.

### `meltem_ventilation.delete_schedule_point`

Deletes one switchpoint slot from a unit's weekly schedule (optionally returns
response data; admin-only for interactive users), verifying the slot first and
automatically disarming `switch.<unit>_weekly_schedule` if the final
switchpoint is removed while armed:

- `unit` (required): Meltem unit device ID, unit key, or unit name.
- `slot` (required, `0..41`): compacted slot index to delete.
- `expected_day`, `expected_hour`, `expected_minute` (optional, all three
  together): concurrency guard verifying the slot before deletion.

### `meltem_ventilation.clear_schedule`

Clears all switchpoints on a unit atomically (optionally returns response data;
admin-only for interactive users) and disarms `switch.<unit>_weekly_schedule` if
currently active:

- `unit` (required): Meltem unit device ID, unit key, or unit name.

### `meltem_ventilation.copy_schedule`

Copies a unit's weekly schedule to one or more profile-compatible target units
(optionally returns response data; admin-only for interactive users), skipping
targets whose schedule already matches, temporarily disarming and re-arming
active schedules around replacement, and yielding the gateway lock between
writes:

- `source_unit` (required): source Meltem unit device ID, unit key, or unit name.
- `target_units` (required): one or more target Meltem units (cannot include
  `source_unit`).
- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).

### `meltem_ventilation.sync_gateway_time_settings`

Synchronizes Home Assistant's configured timezone offset and daylight-saving
mode to the `M-WRG-GW` gateway (saved in gateway memory; admin-only for
interactive users, optionally returns response data):

- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).
- For verified EU DST timezones (such as `Europe/Berlin`), enables the
  gateway's built-in automatic EU daylight-saving rule and writes the **winter
  standard offset** (e.g. `+60 min` year-round) so summer time is not applied
  twice. For fixed-offset and non-EU DST timezones, disables automatic
  daylight-saving switching and writes the current effective UTC offset (re-run
  after seasonal DST transitions in non-EU zones).
- Note: the gateway's UTC clock is read-only over USB Modbus and populated by
  Ethernet/LAN NTP (see [Setup](./SETUP.md#local-unit-pairing-and-unbinding-100-cloud-free)).

### `meltem_ventilation.reboot_gateway`

Triggers a non-destructive soft-reboot of the `M-WRG-GW` gateway (admin-only
for interactive users; takes approx. `3 s`):

- `entry_id` (optional): Meltem config entry ID (resolved automatically when
  only one gateway entry is loaded).
- Cleanly disconnects and reconnects the Modbus link across the reboot, clears
  transient backoffs, refreshes gateway clock/uptime, and preserves all paired
  units, schedules, and persistent settings. Destructive factory reset is
  permanently blocked.

## Measured airflow, heat recovery, and command feedback

**Airflow balance** (disabled by default; enable it on the unit's device page
if you want a dedicated entity) is measured supply minus extract airflow, in
m³/h. Positive values mean more supply and negative values more extract. It
uses the same readings as the directional airflow sensors, not the fan targets;
both directions must be known (the built-in dashboard displays per-room balance
directly from the supply and extract sensors). The gateway's **Total supply air
flow**, **Total extract air flow**, and **Total airflow balance** sensors
aggregate the usable measured values across all configured units and remain
unknown if any required unit value is unavailable or stale.

Write readback and failure details are shown live in the dashboard's **System**
tab, through the unit's optional **Data health** diagnostic (disabled by
default; enable it on the unit's device page for automations or the logbook),
and in the integration diagnostics download. An accepted
command is not automatically confirmed; during intensive ventilation a non-zero
airflow or sensor-control write leaves the override active and may temporarily
be `unverifiable` until intensive ends. See the
[diagnostics guide](./DIAGNOSTICS.md#diagnostic-entities).

On `-F`, `-FC`, and `O/VOC-AUL` units, the integration derives additional
entities from the existing temperature, humidity, and airflow readings without
extra Modbus traffic:

- **Absolute extract air humidity** and **Absolute supply air humidity**
  (`g/m³`, both disabled by default), plus **Dehumidification possible**
  (`binary_sensor`, disabled by default — shown directly in the dashboard's
  **Heat recovery** and **Climate** views, or enable it on the unit's device
  page for automations and custom cards): on when supply air has a lower
  absolute humidity than extract air, matching the condition under which
  humidity control can dry the room.
- **Heat recovery efficiency** (`%`): sensible temperature-transfer ratio
  $(T_{\text{supply}} - T_{\text{outdoor}}) / (T_{\text{extract}} - T_{\text{outdoor}})$,
  clamped to `0..100 %` while both fans run and the indoor-to-outdoor spread is
  at least `2 °C` (`unknown` otherwise; the `calculation_status` attribute
  reports `ok`, `fans_stopped`, `temperature_spread_too_small`, or
  `missing_readings`).
- **Heat recovery power** (`W`) and **Recovered heat energy** (`kWh`, both
  disabled by default): estimated sensible heating power recovered from extract
  air (`0 W` when either fan is stopped or outdoor air is at or above extract
  or supply temperature) and its cumulative integral (compatible with the Home
  Assistant Energy dashboard).
- **Heat loss power** (`W`) and **Lost heat energy** (`kWh`, both disabled by
  default): estimated remaining sensible ventilation heating loss
  $\dot{V}_{\text{supply}} \cdot 0.34 \cdot (T_{\text{extract}} - T_{\text{supply}})$
  while both fans run (`0 W` when both fans are stopped or no heating loss
  applies, `unknown` during one-sided airflow or cross-ventilation where the
  stopped duct's temperature is unventilated) and its cumulative integral.

When at least one configured unit supports these thermal estimates, the gateway
device also offers optional **Total heat recovery power** (`W`), **Total
recovered heat energy** (`kWh`), **Total heat loss power** (`W`), and **Total
lost heat energy** (`kWh`) sensors (disabled by default) across those units.

### Building physics and DIN 1946-6 ventilation concept

All building-physics and DIN 1946-6 calculations run locally from existing
measurements and optional Home Assistant configuration with **zero extra Modbus
traffic**. Their dedicated sensors are **disabled by default** to keep the
recorder database compact unless you opt in:

- **Extract air dew point** (`°C`, disabled by default, `-F`, `-FC`, and
  `O/VOC-AUL` units): derived from extract-air temperature and relative
  humidity.
- **Mold risk** (`low` / `elevated` / `high`, diagnostic enum sensor, disabled
  by default, `-F`, `-FC`, and `O/VOC-AUL` units): orientation estimate based
  on extract-air humidity and dew point. When an optional external cold-surface
  or exterior-wall temperature sensor is assigned to the room, the estimate is
  refined with calculated surface relative humidity and dew-point margin (`K`),
  and attributes also report whether extract air is currently flowing. This is
  an orientation estimate only — actual mold risk depends on the coldest wall
  surface and thermal bridges, and does not replace a professional building
  inspection.
- **Air change rate** (`h⁻¹`, disabled by default, all units): estimated from
  `max(supply, extract)` measured airflow divided by the room's optional
  configured volume in `m³` (`unknown` until a room volume is configured).
- **DIN 1946-6 nominal ventilation coverage** (`%` of nominal ventilation on
  the gateway device, disabled by default): evaluates whole-home measured
  airflow (`max(total supply, total extract)` when every configured unit
  reports valid airflow) against the four DIN 1946-6 ventilation levels
  (moisture protection `FL`, reduced `RL`, nominal `NL`, and intensive `IL`),
  exposing the resolved targets, reached level, coverage booleans,
  under-ventilation hint, and — when every configured room has a volume in
  `m³` and airflow totals are complete — total dwelling volume and whole-house
  air change rate (`h⁻¹`) in its attributes.

Configure the optional inputs under **Settings** → **Devices & services** →
**Meltem Modbus** → **Configure** → **Building physics & ventilation concept**:

- **Dwelling ventilation concept (DIN 1946-6):** enter the dwelling's living
  area (`10–1000 m²`; DIN 1946-6 standard formula range is `30–210 m²`) and
  thermal insulation level (`high` for buildings from 1995 / WSchV 95,
  `f_WS = 0.30`; or `low` for older buildings, `f_WS = 0.40`), and/or enter
  optional specialist planner targets (`FL ≤ RL ≤ NL ≤ IL`) that take
  precedence over the living-area formula. Ordering (`FL ≤ RL ≤ NL ≤ IL`) is
  validated across the merged formula and planner values, and the planner
  overrides section expands automatically whenever overrides are configured or
  a validation error occurs. Clear all numeric fields to disable the concept
  check.
- **Room volumes & surface temperature sensors:** enter optional per-room
  volumes (`m³`) for per-room (and, when all rooms have a volume, whole-house)
  air change rate estimation, and optional external cold-surface temperature
  sensors (`sensor` with `temperature` device class) for humidity-capable
  units.

Changes apply **live without reloading** the integration or interrupting Modbus
polling. Because natural infiltration and window ventilation are not measured,
the DIN 1946-6 check is strictly an orientation aid and not a formal compliance
proof. When configured, a calm **sustained under-ventilation hint** appears if
whole-home measured airflow remains continuously below the moisture-protection
target for at least `6` hours (including while all units are switched off; the
timer pauses during short communication outages).

### Filter maintenance and reminders

All intermediate filter check reminders, pre-heating-season hints, and local
maintenance history tracking derive from the unit's existing **Days until
filter change** readings with **zero extra Modbus traffic**. When the remaining
days jump upward by at least `30` days to at least `200` days (within
`<= 400` days), the integration automatically records the detected filter
replacement timestamp and remaining-days transition locally in Home Assistant,
clears any prior inspection acknowledgement, and surfaces the latest detected
change on the optional disabled-by-default `sensor.<unit>_last_filter_change`
(`TIMESTAMP`) entity as well as in the **Filter maintenance** card. Meltem
filters are disposable cartridges and should be checked and replaced (both
outdoor and extract filters together) rather than washed or vacuumed.

Configure reminder behavior under **Settings** → **Devices & services** →
**Meltem Modbus** → **Configure** → **Filter maintenance & reminders**:

- **Filter inspection reminder (`filter_check_mode`):** choose between
  `half_year` (default: recommends an intermediate filter check once remaining
  days reach `182` or below, following the DIN 1946-6 six-month recommendation),
  `custom` (your own threshold), or `off` (unit annual countdown only).
- **Custom reminder threshold (`filter_check_days`):** remaining days threshold
  (`30–330` days, default `182`) used when `filter_check_mode` is set to
  `custom`.
- **Pre-heating-season hint (`filter_heating_season_hint`):** enabled by
  default; shows a seasonal autumn hint (September–October) when a unit's
  estimated filter replacement falls into the winter heating season
  (November–March).

Administrators can acknowledge an active inspection reminder with **Mark
checked** (or **Mark all checked**) in the **Filter maintenance** card or via
`meltem_ventilation.acknowledge_filter_check`. The diagnostic binary sensor
`binary_sensor.<unit>_filter_check_recommended` is enabled by default so the
built-in `meltem_ventilation.filter_check_recommended` automation trigger and
condition work out of the box (disabled entities are not matched by triggers or
conditions).

Changes apply **live without reloading** the integration or interrupting Modbus
polling. See [Filter maintenance card](./DASHBOARD.md#custommeltem-filter-maintenance-card)
and [Diagnostic entities](./DIAGNOSTICS.md#diagnostic-entities) for the
dashboard controls and optional per-unit entities.
