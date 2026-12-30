# Cloud-Free Meltem App Parity Implementation Plan (2026-12)

> Master multi-wave implementation plan for full local Meltem App parity in
> **Meltem Modbus** (`meltem-ha`), covering persistent device settings
> ([IDEAS.md #36](../IDEAS.md#36-full-local-device-settings-via-the-4091140949-tag-protocol)),
> local app programs and weekly schedule CRUD
> ([IDEAS.md #37](../IDEAS.md#37-local-app-programs-and-weekly-schedule-parity-41120--41126--490xx)),
> and the dashboard configuration & hub architecture
> ([IDEAS.md #5](../IDEAS.md#5-dedicated-settings-dashboard-view-for-dashboard-and-device-settings),
> [ADR-6](../ADRS.md#adr-6-three-tab-and-two-subview-dashboard-architecture-and-deferred-settings-view)).

- **Status:** Approved by user (2026-12-30) after UI mockups, 3-perspective
  `Gemini Carbon (High)` review, and live hardware `41126` sticky-latch
  verification; executing Wave 1.
- **Repository scope:** `meltem-ha` only (no changes to sibling
  `kraut-control`).
- **Remove-on-Ship:** Per [plans/README.md](./README.md), graduate durable
  protocol/UI architecture decisions into [ADRS.md](../ADRS.md), update user &
  developer documentation and `CHANGELOG.md`, retire `#36`, `#37`, and `#5`
  from [IDEAS.md](../IDEAS.md), and delete this plan file once shipped.

---

## 1. Goals & Approved Design Decisions

The goal is **100% cloud-free parity with the Meltem Android app** (plus the
hidden on-device Summer-Night ventilation program and parameters that exist in
firmware but have no button in the official app), strictly respecting the
868.3 MHz gateway bus constraints ([ADR-1](../ADRS.md#adr-1-serialized-gateway-lock-shared-rate-cap-and-shared-modbus-transport)),
target-register write confirmation ([ADR-2](../ADRS.md#adr-2-target-register-write-confirmation-and-optimistic-overlays)),
thin-JS/fat-Python WebSocket contracts ([ADR-3](../ADRS.md#adr-3-thin-js-and-fat-python-frontend-with-typed-websocket-contracts-and-lazy-chunks)),
and Material 3 / WCAG 2.2 AA UI standards ([ADR-4](../ADRS.md#adr-4-material-3-tonal-surfaces-borderless-primitives-and-forced-colors-accessibility),
[UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md)).

### Locked-in Scope Decisions (Confirmed with User 2026-12-30)

1. **Tag scope (30 parameters):** Include all **27** official user-facing app
   setting tags **plus** the **3** hardware-verified Summer-Night ventilation
   parameter tags (`58` duration on `M-WRG-II`, `60` supply airflow, `61`
   extract airflow), enforced by a **strict compile-time allowlist + profile
   gate** (`is_strict_int(tag_id)` and `room.profile in spec.profiles`).
   Service, calibration, frost-tuning, RF-binding, boot, and factory-reset tags
   are permanently forbidden.
2. **Entity defaults & bus protection:** All 20–30 configuration entities per
   unit (`number` and `switch`, `EntityCategory.CONFIG`, zero
   `extra_state_attributes` to prevent HA Recorder bloat) are **enabled by
   default** so every setting is immediately available in Home Assistant
   automations, device pages, and the dashboard without manual entity
   activation. Bus load is kept negligible via a **persistent HA `Store`
   cache** (stored outside `RoomState` so offline units are never falsely
   marked available at boot) and a **2-tier low-priority background trickle
   sync** wired into the coordinator's tick scheduler (Tier 1: keypad/intensive
   tags `11..15` after `startup_jobs` complete; Tier 2: remaining tags
   one-by-one with a bounded 16-unit fairness floor + 6 h staggered refresh).
3. **Dashboard placement & finalized UI design (`ADR-6` compliant, verified via
   interactive mockups 2026-12-30):** Keep the **3 top-level tabs** (`Overview`,
   `Climate` / `History`, `System` — no 4th top-level tab so `360 px` mobile
   tab bars never clip), show **zero Modbus register or internal tag numbers**
   anywhere in end-user UI copy, and reuse `<mv-airflow-slider>` for all
   airflow inputs:
   - **Room Card (`meltem-room-card`, minimal-invasive enhancement):** keep the
     entire existing card intact (dual supply/extract slider + `Linked`/`Split`
     chip & bracket, WAAPI fan animation, divergence readout, layouts, KPIs,
     alerts). Add only: (a) two-line preset pills showing live synced `m³/h`
     values (`Low`/`Med`/`High`, plus duration minutes on `Intensive`),
     (b) interactive Mode menu on all profiles (adding `Interval`, `Night
     ventilation`, and `Temperature program` on `HUMIDITY_PROFILES`), and
     (c) a compact header weekly-schedule toggle chip (omitted in `tile`
     layout; collapses cleanly at `<= 440 px` for `320 px` reflow).
   - **Unit Settings Card (`meltem-unit-settings-card`, flat hairline layout):**
     rendered on every Room detail subview (all profiles) using **6 flat
     hairline-separated `<button aria-expanded>` disclosures** directly on the
     `<ha-card>` surface (**zero nested card-in-card boxes**, unmounting
     collapsed bodies so hidden sliders aren't eagerly mounted). Inside each
     disclosure, settings are semantically grouped with typographic
     subheadings, 1 px dividers, `<mv-airflow-slider>` controls (with
     color-coded supply/extract/intensive fills + fine `−`/`+` nudges),
     numeric/decimal steppers (with quick chips for common durations), native
     switches, and existing SVG control curves. Saves route through a dedicated
     admin WebSocket command (`meltem_ventilation/set_unit_settings`) immune to
     HA imperial (`°F`/`CFM`) conversions.
   - **Weekly Schedule Card (`meltem-schedule-card`, unified 24 h timeline):**
     no view-switcher bloat — one unified **7-day 24 h weekly timeline**
     (`Mon–Sun`) using `role="tablist"` (`aria-orientation="vertical"`) +
     `roving_tab.ts` + `role="tabpanel"` with **today pre-selected** (provided
     by HA's server timezone, active row highlight + right chevron affordance),
     hatched overnight carry-over context from the previous day, and the
     selected day's switchpoints immediately editable below (plus a quiet
     `Show all N` chip and `<mv-airflow-slider>` inputs in the Add/Edit form).
   - **New `device-config` subview under `System`** (`back_path: maintenance`,
     emitted for `len(rooms) >= 1`) composed via **event-coordinated sibling
     sections** (zero nested `<ha-card>`s!): full-width
     `meltem-device-config-hub-card` (`column_span: 2`) above side-by-side
     `meltem-unit-settings-card` (`column_span: 1`) and `meltem-schedule-card`
     (`column_span: 1`), synchronized via cancelable
     `DEVICE_CONFIG_SELECT_UNIT_EVENT` with unsaved-draft protection.
4. **Hardware-verified protocol foundation:** All protocol behaviors —
   including `41126` sticky-latch semantics and activation directly from `OFF`
   — were verified live on real hardware (`M-WRG-II`, `fw 2326` and `fw 2584`)
   before starting Wave 1 — see Section 2.

---

## 2. Hardware-Verified Protocol Contract

All three protocol surfaces use standard `FC 0x06` (Write Single Register) and
`FC 0x03` (Read Holding Registers) exclusively through `MeltemModbusClient`
(wire logic factored into `modbus_device_config.py` to keep `modbus_client.py`
below McCabe `C901 <= 15`) under the single coordinator `gateway_lock` and
`TransportPolicy`. No `FC 0x10` multi-register writes and no cloud endpoints
are needed.

### 2.1 Evidence Traces

- 2026-12-29 tag read/write, settle-time benchmark, all 27 tags, and app
  program activation:
  [tags-409xx-w9-hw1-programs.txt](../measurements/2026-12-29/tags-409xx-w9-hw1-programs.txt)
- 2026-12-29 schedule `READ`/`ADD`/`EDIT`/`DELETE` and `41126` toggle:
  [schedule-490xx-crud-slave3.txt](../measurements/2026-12-29/schedule-490xx-crud-slave3.txt)
- 2026-12-30 Phase-0 verification on Slave 4 (auto-sorting on `ADD`, slot
  compaction on middle `DELETE`, standalone `41126 = 1/3`, `DELETEALL`,
  scaled Tag `81` `°C × 2`, and Night Tag `58`):
  [app-parity-phase0-slave4.txt](../measurements/2026-12-30/app-parity-phase0-slave4.txt)

### 2.2 Persistent Device Settings Tag Protocol (`40911` / `40901..40902` / `40949..40952` / `40954`)

| Operation | Exact Register Sequence | Timing, Retries & Verification |
| --- | --- | --- |
| **Read one tag** | Check `not policy.read_delayed(slave)` → pace via `max_requests_per_second` → `FC 0x06` `40911 = tag_id` → interruptible `policy.async_sleep(0.30)` → `FC 0x03` `40901..40902` (`2` regs) | Decodes unsigned 32-bit little-word-order (`lo \| (hi << 16)`). Measured settled in `< 250 ms` across all 6 units. Because `40901` carries no tag-ID header, perform **1 settle retry** (`+0.35 s`, re-read `40901..40902`) if `40901..40902` returns `0x05`, falls outside plausible range, or mismatches right after a write. Atomic inside `gateway_lock`. |
| **Write one tag** | Always send all `4 × FC 0x06` (`40949 = tag_id`, `40950 = 0`, `40951 = raw & 0xFFFF`, `40952 = (raw >> 16) & 0xFFFF`) → `policy.async_sleep(0.50)` → `FC 0x03` `40954` (`1` reg) → readback via `40911`/`40901..40902` | Track `_staged_tag_id[slave]` if a 4-register sequence fails mid-flight (queueing Tier-1 readback of interrupted + current tag on recovery). Expect `40954 == 2`; catch `AcknowledgeError (0x05)` inside the status retry loop (up to 2× at `0.30 s`). Always attempt `40911` → `40901..40902` readback afterward so cache reflects ground-truth NVM even if `40954 != 2`, raising `MeltemModbusError` on status or readback mismatch. |

#### Typed Error Classification & Interruptible Sleeps

- **`modbus_helpers.py`:** Introduce `MeltemUnsupportedSettingError(MeltemModbusError)`
  (mapped from `IllegalDataAddressError (0x02)` / `IllegalDataValueError (0x03)`)
  and `MeltemSettingBusyError(MeltemModbusError)` (mapped from
  `AcknowledgeError (0x05)`) so `coordinator/device_config.py` distinguishes
  permanent firmware refusal from transient busy without inspecting raw error
  strings.
- **`device/transport.py`:** Expose `await self._policy.async_sleep(seconds)`
  delegating to `_sleep_until_closed` + `_ensure_open()`, so all protocol
  settle sleeps (`0.30 s`, `0.35 s`, `0.50 s`) wake immediately on entry unload
  and stay 100% compatible with virtual `clock` / `sleeps` test fixtures.
- **`TransportPolicy` quarantine & rate-cap protection on selector writes:**
  `40911` (tag read selector) and `49011`/`49000 = 0` (schedule read selector)
  are `FC 0x06` (`is_read=False`), which otherwise bypass `read_delayed()`
  quarantine, bypass `max_requests_per_second`, and retry once on timeout
  (holding `gateway_lock` for `2 × 5.0 s = 10 s` on silent TCP units and
  consuming 2/3 of `TRANSPORT_DISCONNECT_AFTER_TIMEOUTS`). Therefore:
  - `MeltemModbusClient` checks `self._policy.read_delayed(room.slave)` *before*
    every selector write (raising `MeltemReadQuarantinedError` without touching
    the wire).
  - Selector writes and bulk-write loops pace through `max_requests_per_second`
    (respecting the configured bus rate cap on both `FC 0x06` and `FC 0x03`).
  - Background tag/schedule reads skip any room where `read_quarantined` is
    `True`, `runtime.read_failures > 0`, or `not room_available`.

#### Complete 30-Tag Compile-Time Allowlist

Every tag below is unsigned (`hi == 0`, raw `>= 0`).

- **Nominal `0..100` scale on ALL profiles (no `97` clamping on `M-WRG-S`):**
  Both `M-WRG-FBH` Table 8 and `APK_ANALYSIS.md` define `M-WRG-S` airflow
  parameters on the nominal **`0..100`** scale (`10..100` for Tag `9`, factory
  default Tag `11 = 100`), matching existing `42001..42007` in `const.py`.
  Clamping to `97` with `step = 10` would overflow `_normalize_stepped_setting`
  (`97 -> 100`), lock HTML5 sliders at `90`, and reject factory defaults. Use
  `0..100` (`10..100` for Tag `9`) across all profiles (`step = 1` on
  `II_PROFILES`, `step = 10` on `S_PROFILES`), with readback plausibility
  checking `min <= raw <= max` only (never `raw % step == 0`, so values written
  by the Meltem app at `step = 1` never fail readback). Keep
  `profile_max_airflow(profile)` (`97` vs `100`) strictly for live direct
  airflow (`41121`/`41122` `0..200` scaling).
- **Temperature program profile gating (`65`, `81`, `82`):** Gated to
  `HUMIDITY_PROFILES` (`-F`, `-FC`, `-FC-VOC`), matching `temperature_program`
  in `select.operation_mode` (plain units have no supply temperature sensor
  `41009`), eliminating 3 dead entities and 6 wasted telegrams per plain unit.
- **Per-profile config entity counts:** `s_plain`: `20` (18 number, 2 switch);
  `s_f`/`s_fc`/`ii_plain`: `23` (21 number, 2 switch); `ii_f`/`ii_fc`: `26`
  (24 number, 2 switch); `ii_fc_voc`: `30` (27 number, 3 switch).

| Group | Sync Tier | Tag | Entity Key | Domain | Profiles | Unit / Scale | Write Range (Step) | Read Plausible | Default (HW/App) |
| --- | --- | ---: | --- | --- | --- | --- | --- | --- | ---: |
| `intensive` | Tier 1 | `11` | `intensive_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `100` |
| `intensive` | Tier 1 | `12` | `intensive_duration` | `number` | All | `min` (1:1) | `0..240` (`1`) | `0..240` | `15` |
| `keypad` | Tier 1 | `13` | `keypad_low_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `10` |
| `keypad` | Tier 1 | `14` | `keypad_medium_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `30` |
| `keypad` | Tier 1 | `15` | `keypad_high_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `60` |
| `keypad` | Tier 2 | `44` | `keypad_key4_extract_airflow` | `number` | `II_PROFILES` | `m³/h` (1:1) | `0..100` (`1`) | `0..100` | `70` |
| `keypad` | Tier 2 | `45` | `keypad_key4_supply_airflow` | `number` | `II_PROFILES` | `m³/h` (1:1) | `0..100` (`1`) | `0..100` | `70` |
| `cross_air` | Tier 2 | `43` | `cross_air_supply_mode_supply_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `50` |
| `cross_air` | Tier 2 | `42` | `cross_air_supply_mode_extract_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `0` |
| `cross_air` | Tier 2 | `47` | `cross_air_extract_mode_supply_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `0` |
| `cross_air` | Tier 2 | `46` | `cross_air_extract_mode_extract_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `50` |
| `standby` | Tier 2 | `7` | `standby_pause_time` | `number` | All | `min` (1:1) | `1..255` (`1`) | `1..255` | `60` |
| `standby` | Tier 2 | `8` | `standby_sample_time` | `number` | All | `min` (1:1) | `5..255` (`1`) | `1..255` | `5` |
| `standby` | Tier 2 | `9` | `standby_sample_airflow` | `number` | All | `m³/h` (1:1) | `10..100` (`1`/`10`) | `10..100` | `20` |
| `standby` | Tier 2 | `10` | `standby_close_flaps` | `switch` | All | bool (`0`/`1`) | `0..1` | `0..1` | `1` |
| `standby` | Tier 2 | `76` | `filter_buzzer_enabled` | `switch` | All | bool (`0`/`1`) | `0..1` | `0..1` | `1` |
| `interval` | Tier 2 | `66` | `interval_operating_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `30` |
| `interval` | Tier 2 | `67` | `interval_pause_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `0` |
| `interval` | Tier 2 | `68` | `interval_operating_time` | `number` | All | `min` (1:1) | `1..1440` (`1`) | `1..1440` | `60` |
| `interval` | Tier 2 | `69` | `interval_pause_time` | `number` | All | `min` (1:1) | `1..1440` (`1`) | `1..1440` | `60` |
| `temperature` | Tier 2 | `65` | `temperature_program_airflow` | `number` | `HUMIDITY_PROFILES` | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `30` |
| `temperature` | Tier 2 | `81` | `temperature_program_min_supply_temp` | `number` | `HUMIDITY_PROFILES` | `°C` (`× 2`) | `0.0..50.0` (`0.5`) | `0..100` raw | `3.0` |
| `temperature` | Tier 2 | `82` | `temperature_program_max_supply_temp` | `number` | `HUMIDITY_PROFILES` | `°C` (`× 2`) | `0.0..50.0` (`0.5`) | `0..100` raw | `30.0` |
| `night` | Tier 2 | `58` | `night_ventilation_duration` | `number` | `II_PROFILES` | `min` (1:1) | `0..1440` (`1`) | `0..1440` | `360` |
| `night` | Tier 2 | `60` | `night_ventilation_supply_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `10` |
| `night` | Tier 2 | `61` | `night_ventilation_extract_airflow` | `number` | All | `m³/h` (1:1) | `0..100` (`1`/`10`) | `0..100` | `10` |
| `two_sensor` | Tier 2 | `151` | `two_sensor_voc_enabled` | `switch` | `VOC_PROFILES` | bool (`0`/`1`) | `0..1` | `0..1` | `1` |
| `two_sensor` | Tier 2 | `152` | `two_sensor_voc_threshold` | `number` | `VOC_PROFILES` | `ppm` (1:1) | `0..4000` (`10`) | `0..4000` | `1500` (`1000` app) |
| `two_sensor` | Tier 2 | `153` | `two_sensor_voc_min_supply_airflow` | `number` | `VOC_PROFILES` | `m³/h` (1:1) | `0..100` (`1`) | `0..100` | `10` |
| `two_sensor` | Tier 2 | `154` | `two_sensor_voc_delay` | `number` | `VOC_PROFILES` | `min` (1:1) | `0..120` (`1`) | `0..120` | `10` |

**Important safety & compatibility notes:**

- **Strict allowlist + profile enforcement:** Both `device_settings.py` and
  `modbus_client.py` enforce `is_strict_int(tag_id)` (rejecting `bool`) **and**
  `tag_id in ALLOWED_USER_TAG_IDS` **and** `room.profile in TAG_SPECS[tag_id].profiles`
  on every read and write. Keep raw `40911` and `40949..40952` components
  private inside `MeltemRoomDevice` so no caller can bypass validation. A
  dedicated unit test asserts rejection across
  `(set(range(0, 256)) - ALLOWED_USER_TAG_IDS) | {60110, 0xFFFF, -1}` plus
  `True`/`False` and asserts profile-gated tags (`44, 45, 58, 65, 81, 82,
  151..154`) raise `MeltemModbusError` on incompatible profiles (protecting
  `M-WRG-S`, where Tag `58` is start time rather than duration).
- **`0.5 °C` fractional tags (`81`, `82`) & `WriteValue`:** Add `float` to
  `WriteValue` (`models.py`), `WriteController` result handling
  (`isinstance(write_result, (str, int, float, bool))`), `WriteConfirmations`
  pending cross-field range checks, and `_widget_common.py:_format_write_value`.
  Normalize `°C × 2` using deterministic half-up integer math
  (`raw = max(0, min(100, math.floor(value * 2.0 + 0.5)))`, `display = raw / 2.0`).
  Enforce `temperature_program_min_supply_temp <= temperature_program_max_supply_temp`
  in Python (`WriteController` + entity setter — reading an unsynced sibling
  tag on-demand under `gateway_lock` if still `None`) and TypeScript
  (`unit-settings-logic.ts`), with safe `max`-first/`min`-first write ordering.
- **Tag `7` / `8` / `68` / `69` / `152` tolerances:** Tag `7` allows `1..255`
  (matching `FBH` Table 7/8 & APK); Tag `8` enforces `5..255` on interactive
  writes per manufacturer manual while `Read Plausible: 1..255` accepts
  existing lower values (frontend validates only *dirty* fields so untouched
  values never block unrelated saves; `copy_device_settings` clamps with a
  warning if a source value is below write minimum). Tags `68`/`69` store raw
  `1:1` minutes (`step = 1`). Tag `152` hardware factory default is `1500` ppm
  (app UI default `1000`, `step = 10`); readback accepts any `0..4000`
  regardless of `step = 10`.
- **`M-WRG-S` resilience:** Any tag returning `MeltemUnsupportedSettingError`
  (`0x02`/`0x03`) is marked unsupported for that room (marking only that entity
  `unavailable`, purging any stale cached value, and skipping future trickle
  cycles), while `MeltemSettingBusyError` (`0x05`) triggers exponential
  per-`(slave, tag)` backoff (`30 s` → `300 s`).

### 2.3 Local App Programs (`41120`/`41121` + `41132 = 0`)

| Operation Mode | Register Writes (`+ 41132 = 0`) | Supported Profiles | Live Verified |
| --- | --- | --- | --- |
| `interval` | `41120 = 3`, `41121 = 231` (+ `CLEAR_INTENSIVE` if stale) | All profiles | Yes (`ii_plain`, 2026-12-29) |
| `night_ventilation` | `41120 = 3`, `41121 = 226` (+ `CLEAR_INTENSIVE` if stale) | All profiles | Yes (`ii_plain`, 2026-12-29) |
| `temperature_program` | `41120 = 2`, `41121 = 224` (+ `CLEAR_INTENSIVE` if stale) | `HUMIDITY_PROFILES` (`-F`, `-FC`, `-FC-VOC`) | Yes (runs on `ii_plain` with `0/0` flow because supply temp sensor is absent; gated to `HUMIDITY_PROFILES`) |

- **`select.operation_mode` availability:** Promote `select.operation_mode` from
  `SENSOR_CONTROL_PROFILES`-only to **all profiles** via
  `operation_mode_options(room)`:
  - Plain units: `["inactive", "interval", "night_ventilation"]`
  - `-F` units: `["inactive", "humidity_control", "interval", "temperature_program", "night_ventilation"]`
  - `-FC` / `-FC-VOC` units: `["inactive", "humidity_control", "co2_control", "automatic", "interval", "temperature_program", "night_ventilation"]`
- Keep `sensor_control_options(room)` intact for sensor-only consumers (e.g.
  House card `Auto` button and climate curve activation checks).
- **Exiting app programs during `0 / 0 m³/h` pauses & ripple fixes:**
  - `write_controller.py`: selecting `"inactive"` on `select.operation_mode`
    while `interval` or `temperature_program` is in a `0/0` pause must fall
    back to the unit's synced `keypad_medium_airflow` (or `30 m³/h` default)
    instead of writing `MODE_MANUAL, 0` (which would stop the unit or trigger a
    `WriteStatus.MISMATCH`).
  - `levels.py`: include app programs (`interval`, `temperature_program`,
    `night_ventilation`) alongside `SENSOR_OPERATION_MODES` in
    `leaving_program_or_sensor_control` so adjusting one fan entity from `0`
    during a pause writes balanced `L/L` instead of unbalanced `L/0`.
  - `self_test.py`: include profile-gated writable app programs in
    `_RESTORABLE_OPERATION_MODES` and preserve/restore `time_program_active` in
    `_SavedUnitState` so running a self-test never destroys an active program
    or weekly schedule.
  - `mode_codec.py`: fix `_decode_target_level` for schedule/app codes
    `201..210` to return `min((raw_level - APP_UNBALANCED_PRESET_BASE) * 10,
    profile_max_airflow(room.profile))` so code `210` (`100`) on `M-WRG-S`
    (`max = 97`) resolves to `97` instead of `None`.

### 2.4 Weekly Schedule Protocol (`41126` + `49000..49002` + `49011..49017`)

Phase-0 testing on 2026-12-30 established four crucial firmware invariants that
govern the implementation:

1. **Firmware auto-sorts chronologically on `ADD` (`49000 = 4`):** Inserting
   `Wed 14:00`, `Mon 08:00`, `Fri 20:00` produces slots `0 = Mon 08:00`,
   `1 = Wed 14:00`, `2 = Fri 20:00`, `3 = empty`.
2. **Firmware auto-compacts densely on `DELETE` (`49000 = 2`):** Deleting
   middle slot `1` immediately shifts slot `2` into slot `1` and marks slot `2`
   empty (`49002 == 1`). Therefore:
   - `READ ALL` stops immediately at the first empty slot (`49002 == 1` or
     all-zero `49012..49017`): **1 slot read** on an empty unit, **N + 1** on
     a unit with `N` points.
   - **Safe `EDIT` vs `DELETE + ADD`:** Use in-place `EDIT (49000 = 1)`
     **only** when `(day_of_week, hour, minute)` is unchanged (mode/airflow
     edit); when the timestamp changes, execute **`DELETE (old_slot)` + `ADD
     (new_point)`** so firmware's verified auto-sort maintains strict
     chronological slot order (in-place timestamp re-sorting on `EDIT` is
     unverified).
   - **Concurrent edit protection:** Before `EDIT` or `DELETE` on `slot`,
     perform a 1-slot `READ (slot)` and verify `(day_of_week, hour, minute)`
     matches the target switchpoint (accepting optional
     `expected_day/hour/minute` from WS/service callers), then re-read the
     compacted list after mutating so the cache never drifts from firmware
     indices.
3. **Register holes & `41126` / `41125` / `WriteConfirmations` invariants:**
   - **`49003..49010` are `0x02` holes:** `49000..49002` (3 regs) and
     `49011..49017` (7 regs) MUST be two separate ranges / two `FC 0x03`
     requests. Always write `49011` (or `49011..49017`) *before* `49000 = cmd`,
     wait `0.25–0.35 s` before polling `49000..49002` (avoiding stale
     `49001 == 3`), and verify `49000 == cmd`, `49001 == 3`, `49011 == slot`
     (on `READ`), and `49002 == 0` (`in {0, 1}` on `READ`).
   - **`ModeBlock` & `41125` (`0x02`):** Never widen `ModeBlock` across
     `41125` (asserted unwritable `0x02` in tests); use
     `register_ranges = ((41120, 41124), (41126, 41126))` routed through
     `_write_mode_registers` so `HW-8` tracks interrupted `41126` writes.
   - **Standalone `41126 = 1` / `41126 = 3` + `41132 = 0` & PROVEN sticky-latch
     guard (Test F, 2026-12-30):**
     - `41126 = 1` activates directly even from `OFF` (`41100 = 1` → `[3, 229,
       ..., 1]`), and `41126 = 3` deactivates (`41106 -> 3`) and restores prior
       base mode. Always include `CLEAR_INTENSIVE` when
       `_clears_stale_intensive` is active (`HW-1`).
     - **`41126` IS A STICKY LATCH (identical class to `HW-1`):** leaving
       `41126 = 1` in the set-register buffer caused a subsequent `LOW` write
       (`41120 = 3, 41121 = 228, 41132 = 0`) to be completely ignored/clobbered
       (`[3, 229, ..., 1]`), whereas clearing **`41126 = 0`** alongside
       `41120..41121 + 41132 = 0` immediately applied `LOW` and transitioned
       `41106: 1 -> 2` (manual override while schedule stays armed). Stale
       `41126 = 3` also persists across sessions. Therefore, track
       `runtime.scheduler_register_set` (mirroring `HW-1`'s
       `intensive_registers_set`) and include `41126 = 0` (`CLEAR_SCHEDULER`)
       on normal non-schedule mode commits whenever
       `runtime.scheduler_register_set` is `True` **or**
       `state.time_program_active` is `True` (`41106 in {1, 2, 4}`).
   - **`WriteConfirmations`:** Put `"time_program"` in `_FLOW_CONTROL_WRITES`
     (**never** in `BASE_MODE_WRITES`, so fan/intensive writes do not supersede
     or mark `time_program` `UNVERIFIABLE`). Add `time_program_overlay`
     (`OptimisticOverlay[bool]`, `read_groups=("flow_control",)`), superseding
     `BASE_MODE_WRITES` and clearing `levels_overlay`/`presets_overlay` when
     enabling `time_program`.
   - **`41106` subtlety:** `41106` stays `0` after `ADD` while `OFF`, and stays
     `3` after `DELETEALL` until a mode change. Never skip slot-0 probing
     solely because `41106 == 0`; use `41106` strictly for active
     (`in {1, 2, 4}`) vs inactive (`not in {1, 2, 4}`).
4. **`DELETEALL` (`49000 = 3`) & automatic disarm:** Clears all slots
   atomically (`49000..49002 = [3, 3, 0]`, slot `0` -> `49002 == 1`). When
   `clear_schedule` or deleting the final remaining switchpoint executes while
   `state.time_program_active` is `True`, automatically send `41126 = 3,
   41132 = 0` so `switch.time_program` never remains `on` over an empty
   0-point schedule.

#### Schedule Switchpoint Register Layout & Mode Matrix

| Register | Field | Encoding / Limits |
| --- | --- | --- |
| `49000` | Command | `0` = `READ`, `1` = `EDIT`, `2` = `DELETE`, `3` = `DELETEALL`, `4` = `ADD` |
| `49001` | Execution status | `3` = finished (wait `0.25–0.35 s` initially, then poll up to 3× at `0.35 s` if still busy) |
| `49002` | Result code | `0` = OK; `1` = empty slot / end of list on `READ` |
| `49011` | Slot index | `0..41` (max 42 switchpoints total, max 6 per weekday) |
| `49012` | Weekday | `0` = Monday … `6` = Sunday (Monday-zero, matching app & firmware) |
| `49013` | Hour | `0..23` |
| `49014` | Minute | `0..59` |
| `49015..49017` | Mode tuple `(m, s1, s2)` | See table below |

| Schedule Mode | `49015` | `49016` | `49017` | Profile Gate | Notes |
| --- | ---: | ---: | ---: | --- | --- |
| `off` | `1` | `0` | `0` | All | Standby / off |
| `low` / `medium` / `high` | `3` | `228` / `229` / `230` | `0` | All | Uses unit's configured keypad airflows |
| `manual` | `3` | `201..210` | `0` | All | `200 + airflow // 10`, `airflow` in `10..100` step `10` on all profiles |
| `unbalanced` | `4` | `0` or `201..210` | `0` or `201..210` | All | Supply & extract `0..100` step `10` on all profiles; `0/0` rejected |
| `humidity_control` | `2` | `112` | `0` | `HUMIDITY_PROFILES` | Matches app schedule editor |
| `co2_control` | `2` | `144` | `0` | `CO2_PROFILES` | Matches app schedule editor |
| `automatic` | `2` | `16` | `0` | `CO2_PROFILES` | Matches app schedule editor |

- **Entity transition (`binary_sensor.time_program_active` → `switch.time_program`):**
  Replace unreleased `binary_sensor.time_program_active` cleanly with writable
  `switch.time_program` (`MeltemTimeProgramSwitch`, primary household control
  alongside `switch.intensive`), updating both
  `READ_GROUP_ENTITY_KEYS["flow_control"]` and `ENTITY_DOMAIN_BY_KEY` in
  `const.py` so existing dev instances prune the old entity automatically. If
  `switch.time_program` is turned `on` before Tier-2 has synced that room's
  schedule (`schedule_synced_at is None`), probe **slot `0` on-demand** under
  `gateway_lock` (~0.65 s); if verified empty, raise a localized
  `HomeAssistantError`.

---

## 3. Bus Budget & Persistent Cache Architecture

On a 6-unit (or 16-unit) gateway, naive startup polling or unpaced bulk copies
would saturate the 868.3 MHz radio (ETSI EN 300 220 1% duty cycle = `36 s/h`),
exceed `AIRFLOW_STALE_AFTER_SECONDS = 30 s`, and trip house-wide
`binary_sensor.data_health`. Four cooperating mechanisms prevent this:

### 3.1 Persistent Local Cache (`device_config_store.py`)

One Home Assistant `Store` per config entry using the existing underscore
naming convention (`f"{DOMAIN}_device_config_{entry_id}"`, version `1`, atomic
writes via HA `Store.async_save`):

```text
{
  "version": 1,
  "rooms": {
    "<room_key>": {
      "tags": {"intensive_airflow": 80, "keypad_low_airflow": 10, ...},
      "tags_synced_at": {"intensive_airflow": "2026-12-30T01:00:00+00:00", ...},
      "schedule": [
        {"slot": 0, "day_of_week": 0, "hour": 8, "minute": 0, "mode": "medium", ...}
      ],
      "schedule_synced_at": "2026-12-30T01:05:00+00:00"
    }
  }
}
```

- **Strict separation from `RoomState` & `READ_GROUP_ENTITY_KEYS`:** Cached tag
  values, sync timestamps, unsupported-tag sets, and schedules live **solely in
  `coordinator.device_config`** (backed by `DeviceConfigStore`), **never** in
  `RoomState._ROOM_VALUE_FIELDS` (which would make `state.has_data == True` at
  boot and falsely mark powered-off units `available = True` for 3 minutes) and
  **never** in `READ_GROUP_ENTITY_KEYS` (which would crash `read_health.py`).
  Tag writes confirm explicitly via `DEVICE_SETTING_WRITE_PREFIX =
  "device_setting:"` + `WriteConfirmations.confirm_device_setting()`.
- **Full 5-hook lifecycle wiring:**
  1. `async_setup_entry`: load `DeviceConfigStore`, `prune_unknown_rooms`, and
     drop any cached tags or schedule modes incompatible with each room's
     current `room.profile` (handles profile edits/rescans).
  2. `_async_cleanup_failed_setup`: close & flush store if setup fails before
     coordinator creation.
  3. `coordinator.async_shutdown()`: cancel any active `device_config` task,
     close store, and `await device_config_store.async_flush()` in
     `try ... finally`.
  4. `async_remove_entry`: `await DeviceConfigStore.async_remove(hass,
     entry.entry_id)` in nested `try ... finally`.
  5. Debounced saves (`5 s` coalesce during trickle, immediate save on explicit
     writes/schedule mutations) + `"device_config_store"` added to `conftest.py`
     `clock_fixture`.

### 3.2 Two-Tier Low-Priority Background Sync (`coordinator/device_config.py`)

Wired explicitly into `coordinator/polling.py:schedule_next_tick` (chaining
`coordinator._device_config.next_due_seconds(seconds, tick_seconds=tick)` after
`_optional_reads.next_due_seconds(...)`) so idle gaps wake cleanly instead of
starving until the next `10 s` poll:

1. **Execution gate:** Runs **at most 1 tag read (~0.52 s) or 1 schedule slot
   read (~0.80 s) per tick** exclusively when `job is None` (or bounded
   16-unit fairness below), `coordinator.last_update_success` is `True`,
   `not coordinator._scheduler.startup_jobs` (never contends with initial
   availability of Rooms 2..16), `backoff_seconds is None`,
   `read_spacing_remaining(now) == 0`, `optional == EMPTY_OPTIONAL_READ_RESULT`,
   and `not coordinator.self_test.is_running`, calling
   `coordinator._scheduler.mark_read_started()` on every attempted read.
2. **Tier 1 — High-Value Startup Priority (`11, 12, 13, 14, 15`):**
   - Queued for unsynced/expired Tier-1 tags once `startup_jobs` finishes
     (6 units = `60` telegrams, ~`28 s` interleaved; 16 units = `160`
     telegrams, ~`95 s` interleaved).
3. **Tier 2 — Gentle Background Trickle (remaining 15–25 tags + schedule):**
   - At most 1 tag or 1 schedule slot per idle tick (`DEVICE_CONFIG_TRICKLE_GAP_SECONDS
     = 2.0 s`), buffering multi-slot schedule reads across ticks in
     `_partial_schedule[room_key]` and committing only when `49002 == 1` (or
     slot `41`) is reached (invalidating any partial buffer on live mutations).
   - **16-unit anti-starvation floor:** On 16-unit gateways (`select_job()` is
     rarely `None`), allow 1 trickle step whenever
     `now - last_trickle_at >= max(2.0, tick_seconds * 4)` **and** no `flow`
     job is overdue by `> 2.0 s`.
4. **Restart preservation & steady-state refresh (6 h):**
   - On HA restart, cached tags/schedules with `synced_at` age `< 6 h`
     schedule their next refresh at `synced_at + 21_600 s` (staggered),
     preventing redundant `1,300–3,488`-telegram re-crawls on restart.
   - Manual `sync_device_settings(unit=...)` deduplicates queued entries and
     paces `unit=None` (all-rooms) syncs with `>= 0.5–1.0 s` gaps.
   - **Failure isolation:** `MeltemUnsupportedSettingError` (`0x02`/`0x03`)
     marks the tag unsupported for the room (entity `unavailable`, cache
     purged); `MeltemSettingBusyError` (`0x05`) applies per-`(slave, tag)`
     backoff (`30 s` → `300 s`); timeouts/quarantine skip immediately without
     penalizing room availability.

### 3.3 Bulk Copy Bus Protection (`copy_device_settings` & `copy_schedule`)

A naive 42-point `copy_schedule` across 5 targets sends `2,740` telegrams
(`~8.6 min`; `8,220` telegrams / `~25.7 min` on 15 targets), exceeding
`AIRFLOW_STALE_AFTER_SECONDS = 30 s`, WS timeouts, and the 868.3 MHz duty cycle.
Both bulk copy operations enforce five mandatory safeguards:

1. **Per-step lock yield:** Acquire `_gateway_lock` only for **one** tag write
   (~1.85 s) or **one** schedule command (`DELETEALL` / single `ADD` / single
   slot `READ`), then yield `>= 0.25–0.50 s` outside `_gateway_lock` so `10 s`
   airflow polls interleave with zero `data_health` staleness.
2. **Per-room `schedule_lock` (outside `_gateway_lock`):** Serializes schedule
   reads/mutations per `room_key` so Tier-2 trickle or concurrent WS requests
   cannot inspect or mutate a half-copied schedule while `_gateway_lock` is
   yielded between `ADD`s.
3. **Diff & skip unchanged (80–95% RF reduction):** `copy_device_settings`
   skips tags whose target value already equals the source value;
   `copy_schedule` skips targets whose normalized schedule list already matches
   the source schedule.
4. **Disarm-before-`DELETEALL` & clean abort:** If a target unit has
   `time_program_active == True`, send `41126 = 3, 41132 = 0` before
   `DELETEALL` and re-arm `41126 = 1, 41132 = 0` only after all `ADD`s succeed.
   Abort cleanly between steps on `coordinator.is_unloading`, `hass.is_stopping`,
   or cancellation.
5. **No multi-minute WS timeouts:** Multi-unit copies from the UI dispatch
   sequentially **one target unit per WS call** with live `"Unit X of Y"`
   progress + an inline `Cancel` button (preserving HA service batch calls for
   automations).

---

## 4. Dashboard & Frontend Architecture

All UI changes follow [ADR-3](../ADRS.md#adr-3-thin-js-and-fat-python-frontend-with-typed-websocket-contracts-and-lazy-chunks)–[ADR-7](../ADRS.md#adr-7-top-layer-popover-api-for-inter-card-tooltips),
[ADR-9](../ADRS.md#adr-9-scoped-frontend-custom-elements-and-three-tier-cross-repo-parity),
and [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md): zero private `<ha-*>` elements,
zero Modbus I/O in WS builders, typed Python→TS wire contracts (`schemas.py` →
`ws_types.ts`), bilingual `en`/`de` i18n bundles, WCAG 2.2 AA contrast +
Forced Colors fallbacks, `>= 24×24 px` / `40–44 px` touch targets, `320 px`
mobile reflow, and strict `ADR-9` cross-repo parity (**never** modify
`frontend/src/styles/tokens.ts`, `registry.ts`, or the 5 Tier-2 headless
controllers `confirm_action.ts`, `card_width.ts`, `animation_visibility.ts`,
`interval.ts`, `escape.ts`).

### 4.1 Dashboard Information Architecture (Updating `ADR-6`)

```mermaid
flowchart LR
  Overview["Tab 1: Overview (House + Room Cards)"] --> Room["Subview: Room Detail"]
  Overview --> CrossVent["Subview: Cross-ventilation"]
  Climate["Tab 2: Climate / History"] --> Room
  System["Tab 3: System (Filters + Health + Logbook)"] --> DeviceConfig["NEW Subview: Device Settings & Schedules"]
  Room --> UnitSettings["Unit Settings Card (6 flat disclosures)"]
  Room --> ScheduleCard["NEW Schedule Card (Unified 24 h Timeline)"]
  DeviceConfig --> HubSection["Section 1 (span 2): Device Config Hub Matrix"]
  DeviceConfig --> SettingsSection["Section 2 (span 1): Synced Unit Settings Card"]
  DeviceConfig --> ScheduleSection["Section 3 (span 1): Synced Schedule Card"]
```

- **Top-level tab bar remains 3 tabs** (`Overview`, `Climate` / `History`,
  `System`), preserving mobile ergonomics at `360 px`.
- **Every Room Detail subview** renders:
  1. `meltem-room-card` (`layout: "full"`)
  2. `meltem-heat-recovery-card` (climate profiles only)
  3. `meltem-climate-chart-card` (24 h history)
  4. `meltem-unit-settings-card` (**all profiles**, collapsed by default with
     live summary headers)
  5. `meltem-schedule-card` (**all profiles**, unified 24 h weekly editor)
- **Event-coordinated sibling sections on `device-config` subview (`System` →
  `Device Settings & Schedules`):**
  - Emitted for **`len(coordinator.rooms) >= 1`** (so single-unit installs
    never get a dead `System` navigation link!), `path: "device-config"`,
    `subview: true`, `back_path: "maintenance"`, `max_columns: 2`:
    - **Section 1 (`column_span: 2`):** `custom:meltem-device-config-hub-card`
      (full-width comparison matrix pre-selecting `rooms[0].key`).
    - **Section 2 (`column_span: 1`):** `custom:meltem-unit-settings-card`
      (`unit: rooms[0].key`, `sync_selected_unit: true`).
    - **Section 3 (`column_span: 1`):** `custom:meltem-schedule-card`
      (`unit: rooms[0].key`, `sync_selected_unit: true`).
  - **Zero nested `<ha-card>`s** (no Shadow-DOM card nesting, no double
    Forced-Colors borders, no `256 px` crushed mobile width, and no silent
    `MeltemWidgetCard.hass` propagation bug). On desktop (`1280 px`), Settings
    and Schedule sit side-by-side cleanly beneath the full-width matrix; on
    mobile (`320–430 px`), all three stack naturally.
  - **Cancelable event coordination (`DEVICE_CONFIG_SELECT_UNIT_EVENT`):**
    Clicking a matrix row dispatches cancelable
    `meltem-device-config-select-unit` (`{ unitKey, entryId, force }`). If a
    listening sibling card has unsaved drafts (dirty settings or open schedule
    form), it calls `ev.preventDefault()` so the hub displays an inline
    *"Discard unsaved changes on that room?"* confirmation bar before
    re-dispatching with `force: true`. When `meltem-device-config-hub-card` is
    placed standalone on a user dashboard (no sibling consumer), row click
    navigates to the room subview (`room_navigation_enabled`) or opens
    `more-info`.
  - Keep `frontend/const.py` (`DEVICE_CONFIG_VIEW_PATH = "device-config"`),
    `frontend/ws_api.py` (`_DASHBOARD_VIEWS`, `_DASHBOARD_SECTIONS`),
    `frontend/dashboard.py` (`build_view_config`, `build_section_config`),
    `services.py` (`_EXPORT_VIEWS`), `services.yaml`, and `strings.json` in
    strict lockstep.

### 4.2 Card-by-Card UX Specification

> **End-user copy rule (locked 2026-12-30):** Never expose raw Modbus register
> numbers (`409xx`, `411xx`, `420xx`, `490xx`) or firmware parameter/tag IDs
> (`Tag 13`, `49000=1`, etc.) in any card label, button, tooltip, or toast.
> Reuse `<mv-airflow-slider>` (upgraded in `WP-3A` for `lo > 0` colored fill
> floor, `@media (forced-colors: active)`, `@media (pointer: coarse)` `40 px`,
> tight English `"60%"` formatting, and `@airflow-preview` + `@airflow-commit`
> draft binding) for every airflow control across all cards.

1. **`meltem-room-card` (Minimal-Invasive App-Parity Enhancement) + `shared.ts` / `house-logic.ts`:**
   - **Preserve everything existing:** keep the dual supply/extract
     `<mv-airflow-slider>` + `Linked`/`Split` chip & coupling bracket
     ([ADR-5](../ADRS.md#adr-5-interactive-controls-waapi-motion-and-architectural-house-flow)),
     WAAPI fan animation, measured-vs-target divergence readout, `full` /
     `compact` / `tile` layouts, KPIs, alerts, and write-status/retry chrome
     completely intact.
   - **Automated-mode helper (`isAutomatedOperationMode` in `shared.ts`):**
     Covers both sensor modes and the 3 app programs (`interval`,
     `temperature_program`, `night_ventilation`) while keeping
     `isSensorControlledOperationMode` for sensor-only consumers. Fixes:
     (a) `_onSelectMode("inactive")` exiting active app programs instead of
     silently returning, (b) `isManualActive` no longer setting duplicate
     `aria-checked="true"` alongside an active app program, (c) preset pills
     and `_onTogglePower`, and (d) `house-logic.ts` not falsely reporting
     `"All off"` when units are in an `interval` / `temperature_program` `0/0`
     pause.
   - **Two-line quick-mode preset pills (`LOW`, `MED`, `HIGH`, `Intensive`):**
     Line 1 shows the preset name; line 2 (`>= 12 px`, `--mv-font-xs`,
     separated by whitespace for clean WCAG 2.5.3 accessible names) shows real
     synced airflow (`10 m³/h`, `30 m³/h`, `60 m³/h`; `Intensive` shows
     `80 · 15m`), falling back to single-line while unsynced. Raise the `2×2`
     preset grid-wrap breakpoint from `332 px` to `~390 px` so pills never
     truncate at `333–390 px`.
   - **Interactive Mode dropdown (`MV_MENU_STYLES`):** Driven by
     `operation_mode_options` on **all** profiles (keeping
     `sensor_control_options` intact for House `Auto` / Cross-Ventilation).
   - **Header weekly-schedule chip:** Rendered in `full` / `compact` layouts
     (omitted in `tile` layout where width is `180–220 px`). Below `@container
     (max-width: 440px)` collapses to a compact icon+active-dot toggle button
     (`mdi:calendar-clock`, `aria-pressed`, localized `aria-label`) or cleanly
     wraps below `380 px` so `320 px` reflow never overflows.
2. **`meltem-unit-settings-card` (Flat Hairline 6-Section Layout — Zero Box-in-Box):**
   - Renders cleanly on **every** profile (no empty state on `ii_plain`);
     supports `sync_selected_unit` listener for
     `DEVICE_CONFIG_SELECT_UNIT_EVENT` with dirty-draft `preventDefault()`.
   - **Anti-card-hell flat hairline disclosures:** Render the 6
     collapsed-by-default sections as **flat hairline-separated `<button
     type="button" aria-expanded>` disclosure rows directly on `<ha-card>`**
     (`background: transparent`, `border-top: 1px solid var(--mv-divider)`,
     `min-height: 44px` on coarse pointers, **unmounting collapsed bodies** so
     20 hidden sliders aren't mounted eagerly and avoiding native `<details>`
     async toggle bounce loops), with **zero nested inner card boxes or tile
     wrappers**. Separate logical subgroups strictly via uppercase typographic
     subheadings and `1 px` dividers:
     1. **Keypad & Intensive** — summary: `10 / 30 / 60 m³/h · Intensive 80
        m³/h (15 min)`: Keys 1–3 3-col `<mv-airflow-slider>` + fine `−`/`+`
        nudges; Intensive 2-col pair (intensive slider + duration stepper with
        `15`/`30`/`60 min` quick chips); Key 4 (`M-WRG-II` only) directional
        supply/extract slider pair.
     2. **App Programs (Interval · Temperature · Night):**
        - *Interval:* header + `Start` pill; 2-col airflow sliders + 2-col time
          steppers with quick chips.
        - *Temperature* (`HUMIDITY_PROFILES` only): header + `Start` pill;
          target airflow slider + `dir="ltr"` visual `0–50 °C` temperature-window
          bar + 2-col `0.5 °C` decimal steppers (`inputmode="decimal"`,
          `formatDecimal`, `min <= max` validation & `{ curve: "temperature" }`
          ordered write pair).
        - *Summer-Night:* header + `Start` pill; 2-col supply/extract sliders +
          duration stepper (`M-WRG-II` only, quick chips `180`/`360`/`480 min`).
     3. **Cross-ventilation Defaults:** subtle note clarifying these configure
        the unit's hardware supply-only / extract-only programs (not HA
        Cross-Ventilation Studio targets); 2-column split separated by a single
        vertical hairline (*Supply mode* left, *Extract mode* right).
     4. **Standby & Acoustics:** 2-col pause/sample steppers + sample airflow
        slider; two flat hairline-separated `role="switch"` rows (*Close flaps
        in standby*, *Filter buzzer*) with `@media (forced-colors: active)`
        fallbacks.
     5. **Humidity / CO₂ Curves & 2-Sensor VOC** (`-F`/`-FC`/`-FC VOC` only):
        existing `unit-settings-curve-svg.ts` plots side by side with
        `<mv-airflow-slider>` min/max levels, followed by flat 2-Sensor VOC
        subgroup (`VOC_PROFILES` only: master switch + 3-col threshold / min
        supply / delay, visually disabled while switch is off).
     6. **230 V External Input** (existing strictly opt-in `42007..42009`):
        level `<mv-airflow-slider>` + 2-col on-delay / run-on steppers.
   - **Shared controls & save path:** Unified **Batched Save / Discard** bar
     (`Save changes (N)`), validating only *dirty* fields and submitting one
     ordered `meltem_ventilation/set_unit_settings` WS call (writing
     `two_sensor_voc_enabled = true` before VOC sub-fields, `max`-first/
     `min`-first on pairs), subtle dirty dot + accented value text, header
     `Expand/Collapse all`, admin `Refresh`, and `Copy` panel (sequential
     per-target progress + `Cancel`). Update `meta.ts` Card Picker title and
     cold-start `cardSize` (`3 -> 5`).
3. **`meltem-schedule-card` (New Lazy-Chunk Card — Unified 24 h Weekly Timeline):**
   - **Zero view-switcher bloat:** one unified **7-day 24 h weekly timeline**
     (`Mon–Sun`) as a master-detail selector (`role="tablist"`
     `aria-orientation="vertical"` + `handleRovingTabKeydown` from
     `roving_tab.ts` + `role="tabpanel"`). Supports `sync_selected_unit`
     listener for `DEVICE_CONFIG_SELECT_UNIT_EVENT` with dirty-draft guard.
   - **Header & permissions:** circular `36 px` calendar badge, title, count
     subtitle (`N of 42 switchpoints · Runs autonomously on the unit`), and
     master `switch.time_program` toggle (available to household users);
     admin-only action row (`can_manage`): `+ Switchpoint`, `Copy`, `Refresh`,
     `Clear all` (2-step inline confirmation bar), wrapping cleanly at `320 px`.
   - **Weekly 24 h bars (`Mon–Sun`):**
     - **Today pre-selected by default** using server-provided
       `today_day_of_week` (`0..6` Monday-zero from HA's timezone — never
       browser `Date.getDay()`), highlighted with active border, today dot,
       count, and trailing chevron affordance.
     - Visual 24 h track is `aria-hidden="true"` and `dir="ltr"` (with compact
       `00 · 06 · 12 · 18 · 24` axis labels `>= 12 px` below `420 px`); each
       `<button role="tab">` preserves visible weekday/count text and appends a
       `.mv-sr-only` window summary (WCAG 2.5.3).
     - **Overnight carry-over** from the preceding day renders with **diagonal
       stripe hatching** (`repeating-linear-gradient`, never low opacity
       `< 3:1`!), `1 px` card-surface segment dividers, `min-width: 3px`, and
       explicit `@media (forced-colors: active)` styles (`border: 1px solid
       CanvasText`, `background: Highlight`, dashed carry-over).
   - **Immediate detail pane below timeline:** selected day's switchpoints,
     quiet overnight-context line, quick `+ For <Day>` button, quiet
     `Show all N` chip, inline **Add / Edit** form (multi-day chips on Add,
     `HH:MM` input, profile-gated mode selector, `<mv-airflow-slider>` with
     `max = 100, step = 10` on all profiles, real-time validation, passing
     `expected_day/hour/minute` on Edit/Delete), and sequential per-target
     **Copy schedule** panel with profile warnings + `Cancel`.
4. **`meltem-device-config-hub-card` (New Lazy-Chunk Card for `System` →
   `Device Settings & Schedules`):**
   - Responsive all-units comparison matrix (`<table>` with `@container
     (width < 580px)` stacked-card transformation) showing `Room`,
     `Low / Med / High`, `Intensive`, `Schedule`, `Standby / Buzzer`, and
     `Sync status`, highlighting cross-room differences.
   - Row click emits cancelable `DEVICE_CONFIG_SELECT_UNIT_EVENT` to update
     sibling `meltem-unit-settings-card` and `meltem-schedule-card` (with
     inline *"Discard unsaved changes?"* prompt if cancelled, or room-nav /
     `more-info` fallback when standalone). Includes `Sync all` and sequential
     per-target `Align to reference unit` with live progress + `Cancel`.

---

## 5. Home Assistant Entities, Services & WebSocket Contracts

### 5.1 New / Updated Entities

- **`entity.py`:** Move `_async_require_admin_if_user` onto `MeltemEntity` so
  all config `number` and `switch` entities share one admin guard.
- **`number.py`:** `MeltemDeviceSettingNumber` (`EntityCategory.CONFIG`,
  `enabled_default=True`, admin-guarded, **zero `extra_state_attributes`** for
  Recorder hygiene): 18–27 entities per unit depending on profile. Keep
  `device_class=None` on raw firmware `°C` (`81`/`82`) and `m³/h` airflow tags
  so HA never corrupts hardware step grids under imperial `°F`/`CFM` unit
  systems; use `NumberDeviceClass.DURATION` (`min`) and
  `NumberDeviceClass.VOLATILE_ORGANIC_COMPOUNDS_PARTS` (`ppm`, HA 2027.5
  compliant); add deterministic half-up `_coerce_native_half_step` with `float`
  literals (`0.0`, `50.0`, `0.5`) for Tags `81`/`82` and `NumberMode.BOX`.
- **`switch.py`:**
  - `MeltemDeviceSettingSwitch` (`EntityCategory.CONFIG`,
    `enabled_default=True`, admin-guarded, **zero `extra_state_attributes`**):
    `standby_close_flaps`, `filter_buzzer_enabled`, and (`VOC_PROFILES`)
    `two_sensor_voc_enabled`.
  - `MeltemTimeProgramSwitch` (primary household control, `enabled_default=True`,
    usable by non-admin users): `time_program` (replaces unreleased
    `binary_sensor.time_program_active`).
- **`select.py`:** `MeltemOperationModeSelect` enabled on **all** profiles with
  `operation_mode_options(room)`.

### 5.2 New Services (`services.py` + `services.yaml`)

All multi-unit services resolve target units via a unified `_resolve_unit_list`
helper (accepting device IDs, room keys, or display names across loaded
coordinators, rejecting empty lists and `source == target`).

| Service | Parameters | `SupportsResponse` | Notes |
| --- | --- | --- | --- |
| `meltem_ventilation.sync_device_settings` | `unit` (optional), `include_schedule` (bool, default `true`) | `OPTIONAL` | Admin-guarded; deduplicates & paces multi-room Tier-1 sync |
| `meltem_ventilation.copy_device_settings` | `source_unit`, `target_units`, `groups` (optional) | `OPTIONAL` | Admin-guarded; skips unchanged tags, clamps below-min with warning, yields `_gateway_lock` per tag |
| `meltem_ventilation.get_schedule` | `unit`, `refresh` (bool, default `false`) | `ONLY` | Admin-guarded when `refresh=True`; returns cached schedule + `active` flag without bus flood |
| `meltem_ventilation.set_schedule_point` | `unit`, `days` (`0..6`), `hour`, `minute`, `mode`, `supply_airflow`, `extract_airflow`, `slot` (optional), `expected_day/hour/minute` (optional) | `OPTIONAL` | Admin-guarded; rejects `slot is not None and len(days) != 1`; atomically pre-validates multi-day adds (`<= 6`/day, `<= 42` total, duplicates, profile) before first write |
| `meltem_ventilation.delete_schedule_point` | `unit`, `slot`, `expected_day/hour/minute` (optional) | `OPTIONAL` | Admin-guarded; verifies slot before `DELETE`, auto-disarms `41126=3` if last point removed while active |
| `meltem_ventilation.clear_schedule` | `unit` | `OPTIONAL` | Admin-guarded; disarms `41126=3` if active, sends `DELETEALL` (`49000=3`) |
| `meltem_ventilation.copy_schedule` | `source_unit`, `target_units` | `OPTIONAL` | Admin-guarded; validates profile compatibility, skips identical schedules, disarms/re-arms `41126`, holds per-room `schedule_lock`, yields `_gateway_lock` per `ADD` |

### 5.3 New / Extended WebSocket Commands (`frontend/ws_api.py` + `frontend/schemas.py`)

- **Subscriptions (zero Modbus I/O, Blake2b deduped, 50 ms coalesced; reuse
  existing `FRONTEND_TOPIC_ROOM` + `FRONTEND_TOPIC_CONFIG`):**
  - Extended: `room_overview` / `subscribe_room_overview` (add
    `operation_mode_options: list[str]`, keep `sensor_control_options: list[str]`,
    add `"time_program"` entity & write key, omit `tags_synced_at` for Blake2b
    hygiene), `unit_settings` / `subscribe_unit_settings` (widen
    `SettingFieldPayload` to `float | None` + `synced: bool`, add dedicated
    `SwitchSettingFieldPayload`, gate config `entity_id`s &
    `write_status_detail` on `is_admin`).
  - New: `unit_schedule` / `subscribe_unit_schedule` (`scope_to_room=True`,
    `pass_is_admin=True`, includes `today_day_of_week: int` from
    `dt_util.now().weekday()` and `can_manage: bool`), `device_config_hub` /
    `subscribe_device_config_hub` (`scope_to_room=False`, `pass_is_admin=True`,
    includes `can_manage: bool`).
- **Admin-only Mutations (`@websocket_api.require_admin` +
  `@websocket_api.async_response`, validated with `probatio`):**
  - `meltem_ventilation/set_unit_settings` (canonical native values, ordered
    server-side write via `WriteController`, immune to HA `°F`/unit conversion)
  - `meltem_ventilation/sync_device_settings`
  - `meltem_ventilation/copy_device_settings`
  - `meltem_ventilation/refresh_schedule`
  - `meltem_ventilation/save_schedule_point`
  - `meltem_ventilation/delete_schedule_point`
  - `meltem_ventilation/clear_schedule`
  - `meltem_ventilation/copy_schedule`

---

## 6. Work Packages & Execution Waves

Execution follows strict **one-PR-per-WP** discipline on Conventional Commit
topic branches (`feat/...`), executed via `Gemini Neon (High)` subagents
(using isolated git worktrees under `/Users/andreas/Code/.meltem-worktrees/`
for parallel WPs), with **explicit user approval before each wave** and a
holistic cross-wave review once all waves complete.

### Quality Gates (Every Single PR)

- Python: `pytest` 100% pass, **branch coverage `>= 99.5%`** on
  `custom_components/meltem_ventilation`, `mypy` 0 errors, `ruff` 0 issues,
  **0 AST `Any` in `tools/**/*.py`**, **0 `# type: ignore` in
  `custom_components/` and `tools/`**, RUF022-sorted `__all__` on all public
  modules, **0 forbidden tracking IDs** (`TD-xx`, `WP-xx`, `Idea #n`, `#36`,
  `test_phase0_*`, `test_step1_*`) in code/comments/test names (`HW-xx`
  allowed).
- Frontend: `npm run check` (Biome + `tsc --noEmit` + `ws_types` check + i18n
  check + bundle `--check` + Vitest + CSS parity + prototype hygiene), `npm run
  lint:md` + explicit `npx markdownlint-cli2` 0 issues,
  `tests/tooling/test_docs_links.py` green, `make drift-check` green, all
  affected Chromium visual regression & WCAG 2.2 AA browser tests green in CI
  (each Wave 4 PR updates its own affected baselines in
  `frontend/tests/browser/__screenshots__/`).
- Privacy: zero real IPs, R-codes, MACs, or USB serial numbers in any file,
  fixture, test, or PR description.

---

### Wave 1 — Protocol Core, Codecs & Mock-Gateway Emulation

| WP | Scope | Key Files | Parallelism |
| --- | --- | --- | --- |
| **WP-1A** | **Tag Protocol Core & Allowlist + App-Program & Schedule Codecs** — Define the strict 30-tag catalog (`device_settings.py`: allowlist, `is_strict_int` + profile gating, `0..100` nominal airflow scale on all profiles, Tags `65/81/82` gated to `HUMIDITY_PROFILES`, Tag `7` `1..255`, half-up `°C × 2` scaling, plausibility validators), schedule codec (`schedule.py`: `49011..49017` encode/decode, 6/day & 42-max & duplicate & profile validators), typed `MeltemUnsupportedSettingError` / `MeltemSettingBusyError` (`modbus_helpers.py`), interruptible `TransportPolicy.async_sleep()` + pre-selector quarantine check (`device/transport.py`), `const.py` constants (`II_PROFILES`, `REGISTER_TAG_*`, `REGISTER_SCHEDULER_COMMAND = 41126`, `REGISTER_SCHEDULE_*`, `time_program` entity key), `models.py` (`WriteValue` + `float`, `CoordinatorClient`, `ScheduleSwitchPoint` — **no** cached tags on `RoomState`), `device/components.py` + `device/device.py` (private raw tag components, `49000..49002` and `49011..49017` separate blocks avoiding `49003..49010`, `ModeBlock` excluding `41125`), `mode_codec.py` (writable app programs, `time_program_writes()`, `_decode_target_level` `210` clamp fix), `modbus_device_config.py` + `modbus_client.py` (staged-tag tracking, `40954`/`40901` settle retries, timestamp-change `EDIT` via `DELETE + ADD`, pre-mutation 1-slot read verification), plus exhaustive unit tests (`>= 99.5%` branch coverage, full forbidden-tag set `0..255` + `60110` + `bool` + `s_*` profile checks). | `const.py`, `models.py`, `modbus_helpers.py`, `device_settings.py`, `schedule.py`, `mode_codec.py`, `device/transport.py`, `device/components.py`, `device/device.py`, `modbus_device_config.py`, `modbus_client.py`, `tests/` | Sequential foundation PR (merge first so WP-1B & Wave 2 build cleanly on final types) |
| **WP-1B** | **Mock-Gateway Tag & Schedule Emulation + Loopback E2E** — Hardware-faithful emulation in `tools/_mock_model.py` + `tools/mock_gateway.py` (0 AST `Any`, 0 `# type: ignore`): initialize mock unit tags to Slave 3's existing `QUICK_MODE_AIRFLOW` defaults (`11=80, 12=15, 13=20, 14=30, 15=60`) coupling live preset/program airflows to tag store so all existing tests stay green; `SET_REGISTERS` excluding `41125`; separate read-only (`40901..40902, 40954, 49001..49002`), write-only (`40911, 40949..40952, 41132`), read/write (`49000, 49011..49017`, `49003..49010` unmapped `0x02`), and cold-`0x05` (`40901..40902, 40954, 41126`) registers; `_apply_values` exclusion & faithful `41126` sticky-latch behavior in `_commit()` (applying active schedule while `41126 == 1`, transitioning `41106: 1 -> 2` when `41126 == 0` commits a normal mode, and disabling on `41126 == 3`); `0x02` rejection on unknown/service/optional `M-WRG-S` tags; `READ`/`ADD` auto-sort / `EDIT` / `DELETE` auto-compaction / `DELETEALL`; plus dedicated loopback E2E suite `test_mock_gateway_app_parity.py`. | `tools/_mock_model.py`, `tools/mock_gateway.py`, `tests/tooling/test_mock_gateway*.py`, `tests/components/meltem_ventilation/test_mock_gateway_app_parity.py` | Can run in parallel with WP-2A in an isolated worktree after WP-1A merges |

---

### Wave 2 — Persistent Store, Background Sync, Coordinator, Entities & Services

| WP | Scope | Key Files | Parallelism |
| --- | --- | --- | --- |
| **WP-2A** | **Cache Store, 2-Tier Background Sync & Coordinator / WriteController** — Implement `device_config_store.py` (`f"{DOMAIN}_device_config_{entry_id}"`, debounced saves, corruption fallback, profile-incompatible tag/schedule pruning, all 5 lifecycle hooks in `__init__.py` & `coordinator/__init__.py`, `conftest.py` `clock_fixture`), `coordinator/device_config.py` (Tier-1 `11..15` after `startup_jobs`, Tier-2 1-step trickle chained into `coordinator/polling.py:schedule_next_tick` with 16-unit bounded fairness floor, `_partial_schedule` cross-tick buffering, `synced_at + 6 h` restart preservation, `0x05` backoff, `0x02`/`0x03` unsupported-tag tracking, per-room `schedule_lock`, per-step `_gateway_lock` yield & diff/skip bulk copy, disarm/re-arm on `DELETEALL`, on-demand slot-0 & sibling `81`/`82` probes), `write_controller.py` + `write_confirmation.py` (`float` result handling, `DEVICE_SETTING_WRITE_PREFIX`, `"time_program"` in `_FLOW_CONTROL_WRITES` + `time_program_overlay`, non-zero fallback exiting `0/0` app-program pauses), `levels.py` (`leaving_program_or_sensor_control`), `self_test.py` (app-program & `time_program_active` restore). | `device_config_store.py`, `coordinator/device_config.py`, `coordinator/__init__.py`, `coordinator/polling.py`, `write_controller.py`, `write_confirmation.py`, `levels.py`, `self_test.py`, `__init__.py`, `tests/` | Can run in parallel with WP-1B in an isolated worktree after WP-1A |
| **WP-2B** | **Full HA Entity Parity & Services** — Move `_async_require_admin_if_user` onto `MeltemEntity` (`entity.py`); add `MeltemDeviceSettingNumber` (`number.py`, `device_class=None` on `°C`/`m³/h`, `VOLATILE_ORGANIC_COMPOUNDS_PARTS` on Tag `152`, `DURATION` on `min`, half-up `_coerce_native_half_step`, zero `extra_state_attributes`), `MeltemDeviceSettingSwitch` & `MeltemTimeProgramSwitch` (`switch.py`, cleanly replacing unreleased `binary_sensor.time_program_active` in `binary_sensor.py`), promote `MeltemOperationModeSelect` (`select.py`) to all profiles; add all 7 services (`SupportsResponse.ONLY` for `get_schedule` with admin check on `refresh=True`, `OPTIONAL` for the 6 action services, `_resolve_unit_list`, atomic multi-day validation) in `services.py` + `services.yaml`; update `strings.json`, `translations/{en,de}.json`, `icons.json`, `diagnostics.py` (JSON-safe `sorted(...)` unsupported tags, redacted errors), `test_control_sequences.py`, and Syrupy snapshots. | `entity.py`, `number.py`, `switch.py`, `binary_sensor.py`, `select.py`, `services.py`, `services.yaml`, `strings.json`, `translations/`, `icons.json`, `diagnostics.py`, `tests/` | Immediately after WP-2A merges |

---

### Wave 3 — Typed WebSocket API, Dashboard IA, `<mv-airflow-slider>` & i18n

| WP | Scope | Key Files | Parallelism |
| --- | --- | --- | --- |
| **WP-3A** | **WS Schemas, Zero-I/O Builders, Admin Mutations, Dashboard IA & Shared TS Prerequisites** — Extend `frontend/schemas.py` (`RoomOverviewPayload` + `operation_mode_options` without `tags_synced_at`, `SettingFieldPayload` `float \| None` + `synced`, `SwitchSettingFieldPayload`, `UnitSchedulePayload` + `today_day_of_week` + `can_manage`, `DeviceConfigHubPayload` + `can_manage`) and regenerate `ws_types.ts`; create `frontend/widgets_config.py` (0 Modbus I/O); update `frontend/_widget_common.py` (`float` formatting, `"time_program"`, app-program write keys), `widgets_overview.py`, `system-health-logic.ts`; register new subscriptions and 8 `@require_admin` + `@async_response` (`probatio`) WS mutations including `set_unit_settings` in `frontend/ws_api.py` + `frontend/const.py`; update `frontend/dashboard.py` (every Room subview gets `unit-settings` + `schedule`; new `device-config` subview under `System` for `len(rooms) >= 1` using 3 event-coordinated sibling sections) + lockstep `_EXPORT_VIEWS` in `services.py`/`services.yaml`/`strings.json`; add `en`/`de` strings in `locale/{en,de}.json` and register `schedule_card` + `device_config_hub_card` in `tools/sync_translations.py`; land `<mv-airflow-slider>` upgrades (`lo > 0` fill floor, Forced Colors, coarse `40 px`, tight `"60%"` formatting) and update `frontend/tests/helpers/fixtures.ts` + `browser_helpers.ts` so `tsc --noEmit` is green and Wave 4 worktrees never collide. | `frontend/schemas.py`, `frontend/widgets_config.py`, `frontend/_widget_common.py`, `frontend/widgets_overview.py`, `frontend/widgets_maintenance.py`, `frontend/ws_api.py`, `frontend/const.py`, `frontend/dashboard.py`, `services.py`, `services.yaml`, `strings.json`, `locale/{en,de}.json`, `tools/sync_translations.py`, `frontend/src/components/airflow_slider.ts`, `frontend/src/cards/system_health/system-health-logic.ts`, `frontend/src/generated/`, `frontend/tests/helpers/fixtures.ts`, `frontend/tests/browser/browser_helpers.ts`, `tests/` | Single cohesive contract PR after WP-2B (freezes wire contract & shared TS primitives for parallel Wave 4!) |

---

### Wave 4 — Frontend Cards & Dashboard UX (3 Parallel WPs + 1 Integration WP)

> **Mandatory prerequisites for all Wave 4 subagents:** Consult the
> `modern-web-guidance` skill and [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md)
> before authoring any HTML/CSS/Lit templates; follow `ADR-4`, `ADR-5`,
> `ADR-7`, and `ADR-9` (`<mv-*>` / `--mv-*`, zero private `<ha-*>` elements,
> `ownGet`/`ownSet` + `PROTO_KEYS` prototype hygiene, Forced Colors, `320 px`
> reflow, **never modify `tokens.ts`, `registry.ts`, or Tier-2 headless
> controllers**). Each PR updates its own affected Chromium baselines in
> `frontend/tests/browser/__screenshots__/` and rebuilds `bundle/` sequentially
> on merge.

| WP | Scope | Key Files | Parallelism |
| --- | --- | --- | --- |
| **WP-4A** | **Room Card App-Parity (`meltem-room-card`, minimal-invasive) + `shared.ts` / `house-logic.ts`** — Add `isAutomatedOperationMode(mode)` in `shared.ts` (fixing app-program exit, duplicate `aria-checked="true"`, power toggle, and `house-logic.ts` `"All off"` during `0/0` pause); preserve all existing Room Card controls; add two-line synced `m³/h` preset pills (`>= 12 px`, whitespace between spans, `2×2` grid wrap raised to `~390 px`), interactive Mode menu on all profiles via `operation_mode_options`, and header weekly-schedule chip (omitted in `tile`, icon+dot collapse `<= 440 px` for `320 px` reflow); update Vitest, `room-*.png` browser baselines, rebuild bundle. | `frontend/src/cards/shared.ts`, `frontend/src/cards/house/house-logic.ts`, `frontend/src/cards/room/*`, `frontend/tests/room_*.test.ts`, `frontend/tests/house_*.test.ts`, `frontend/tests/browser/*room*`, `custom_components/.../frontend/bundle/` | **Parallel** with WP-4B & WP-4C in isolated worktree |
| **WP-4B** | **Unit Settings Card Flat Hairline Redesign (`meltem-unit-settings-card`)** — 6 flat hairline-separated `<button aria-expanded>` disclosures directly on `<ha-card>` (unmounting collapsed bodies, zero nested boxes), semantic typographic subgroups, `<mv-airflow-slider>` (`@airflow-preview` + `@airflow-commit`) + fine `−`/`+` nudges, `0.5 °C` decimal steppers (`inputmode="decimal"`, `formatDecimal`, `temperature` pair in `_LEVEL_PAIRS`) + `dir="ltr"` `0–50 °C` window bar, flat `role="switch"` rows, Cross-Air subtitle, preserved SVG curves, unified save via `set_unit_settings` WS (dirty-only validation, zero register/tag IDs), `sync_selected_unit` listener for `DEVICE_CONFIG_SELECT_UNIT_EVENT` with dirty-draft `preventDefault()`, sequential per-target Copy with progress/`Cancel`, `meta.ts` Card Picker title + `cardSize: 5`, Forced Colors / coarse `44 px`, `ownGet`/`ownSet` + `PROTO_KEYS`, update `unit-settings-*.png` baselines, rebuild bundle. | `frontend/src/cards/unit_settings/*`, `frontend/src/cards/meta.ts`, `frontend/tests/unit_settings_*.test.ts`, `frontend/tests/prototype_hygiene.test.ts`, `frontend/tests/browser/*unit_settings*`, `custom_components/.../frontend/bundle/` | **Parallel** with WP-4A & WP-4C |
| **WP-4C** | **New Unified 24 h Schedule Editor (`meltem-schedule-card`)** — New lazy-chunk Lit card: 7-day 24 h weekly timeline (`role="tablist"` `aria-orientation="vertical"` + `roving_tab.ts` + `role="tabpanel"`), server-provided `today_day_of_week` pre-selected, `dir="ltr"` `aria-hidden="true"` track + `.mv-sr-only` window summary (WCAG 2.5.3), diagonal stripe hatching for overnight carry-over + Forced Colors rules, immediate day detail pane + `Show all N` chip, inline Add/Edit form with `<mv-airflow-slider>` (`max = 100, step = 10`) & `expected_day/hour/minute`, `can_manage` admin gating (household users can toggle `switch.time_program`), `sync_selected_unit` listener with dirty-draft guard, sequential per-target Copy with profile warnings + `Cancel`, 2-step `Clear all`, `ownGet`/`ownSet` + `PROTO_KEYS`, unit & browser tests + `schedule-*.png` baselines. | `frontend/src/cards/schedule/*`, `frontend/tests/schedule_*.test.ts`, `frontend/tests/browser/*schedule*` | **Parallel** with WP-4A & WP-4B (registered into `meta.ts`/`lazy_wrappers.ts` cleanly in WP-4D to avoid merge conflicts!) |
| **WP-4D** | **Device Config Hub (`meltem-device-config-hub-card`), `System` Nav & Final Lazy Wiring** — Implement `meltem-device-config-hub-card` (`@container`-responsive comparison matrix highlighting cross-room differences, `DEVICE_CONFIG_SELECT_UNIT_EVENT` dispatch with inline *"Discard unsaved changes?"* guard & standalone fallback, `Sync all`, sequential per-target `Align to reference unit` with progress/`Cancel`), add `System` tab navigation entry in `meltem-system-health-card`, wire both new lazy chunks in Lit-free `meta.ts` + `lazy_wrappers.ts`, update `css_parity.test.ts` (`CHECKED_PREFIXES` + `9 -> 11`) + `core_lazy_cards.test.ts` (`9 -> 11`) + `prototype_hygiene.test.ts`, update `system-health-*.png` & add `device-config-hub-*.png` baselines, rebuild final bundle. | `frontend/src/cards/device_config_hub/*`, `frontend/src/cards/system_health/*`, `frontend/src/cards/meta.ts`, `frontend/src/cards/lazy_wrappers.ts`, `frontend/tests/css_parity.test.ts`, `frontend/tests/core_lazy_cards.test.ts`, `frontend/tests/prototype_hygiene.test.ts`, `frontend/tests/browser/`, `custom_components/.../frontend/bundle/` | Sequential integration PR immediately after WP-4A, WP-4B & WP-4C merge |

---

### Wave 5 — Cross-Card Visual Suite, Live Hardware Acceptance, ADRs & Close-out

| WP | Scope | Key Files | Parallelism |
| --- | --- | --- | --- |
| **WP-5A** | **Cross-Card Browser Tests, WCAG 2.2 AA Audit & Documentation Screenshots** — Add cross-card browser tests for the `device-config` subview (sibling unit selection + dirty-draft cancellation guard + all-profile Room detail, Light/Dark, `320 px`/`360 px`/`1280 px`, WCAG 2.2 AA contrast, keyboard nav, Forced Colors, RTL), update `tools/capture_screenshots.py` (`_room_detail_required_tags`, `_responsive_views_for_preset`, 0 AST `Any`), seed realistic weekly switchpoints in `tools/_screenshots/fixtures.py`, await `meltem_ventilation/sync_device_settings` completion in `tools/_screenshots/seeding.py` so screenshots never capture cold-cache blanks, and verify canonical `ubuntu-26.04` Linux Chromium baselines in CI. | `frontend/tests/browser/*.browser.test.ts`, `frontend/tests/browser/__screenshots__/`, `tools/capture_screenshots.py`, `tools/_screenshots/` | After Wave 4 merges |
| **WP-5B** | **Live Hardware Acceptance, ADRs, User Docs & Plan Retirement** — Execute live acceptance test on `/dev/cu.usbmodem*` across all 6 `M-WRG-II` units (2-tier sync pacing, zero airflow-poll regressions, live tag write/readback/restore, live schedule CRUD/restore), graduate two new ADRs (strict user-tag allowlist & tiered background sync; local schedule CRUD & System Device-Config subview) and update `ADR-6` in `docs/dev/ADRS.md`, update `CHANGELOG.md`, `docs/CONTROLS.md`, `docs/DASHBOARD.md`, `docs/dev/FEATURE_INVENTORY.md`, `docs/dev/DEVELOPER.md`, `docs/dev/UI_STYLE_GUIDE.md`, `docs/dev/MELTEM.md` (including a compact all-register quick-reference table at the top covering manufacturer, gateway, `409xx`, `41126`, and `490xx` registers), `docs/dev/SETTING_RE_BACKLOG.md`, and `docs/dev/MOCK_GATEWAY.md`, add optional CLI flags in `tools/mock_gateway.py` for pre-seeded schedules and per-unit `refused_tags` (0 AST `Any`), remove `#36`, `#37`, and `#5` from `docs/dev/IDEAS.md`, and remove this plan file per Remove-on-Ship policy. | `docs/dev/ADRS.md`, `CHANGELOG.md`, `docs/`, `tools/mock_gateway.py`, `docs/dev/IDEAS.md`, delete `docs/dev/plans/app-parity-2026-12.md` | Final PR after WP-5A |

---

## 7. Risk Register & Mitigations

| Risk | Likelihood | Impact | Mitigation |
| --- | --- | --- | --- |
| **868.3 MHz bus saturation, 16-unit starvation, or bulk-copy `data_health` trips** | Medium | High | 2-tier trickle wired into `schedule_next_tick` after `startup_jobs` with 16-unit bounded fairness floor, `synced_at + 6 h` restart preservation, pre-selector quarantine + `max_requests_per_second` pacing, per-step `_gateway_lock` yield + diff/skip + per-room `schedule_lock` + sequential per-target UI copy with `Cancel`. |
| **HA Imperial (`°F`/`CFM`) silent NVM corruption on config writes** | Medium | High | Route frontend saves through canonical native-unit `meltem_ventilation/set_unit_settings` WS command; keep `device_class=None` on raw firmware `°C` / `m³/h` tag `NumberEntity` instances; add `float` to `WriteValue` & `WriteController`. |
| **Silent offline units falsely marked `available` at boot** | Low–Medium | High | Store cached tags & schedules strictly in `coordinator.device_config` (backed by `DeviceConfigStore`), never in `RoomState._ROOM_VALUE_FIELDS` or `READ_GROUP_ENTITY_KEYS`. |
| **`M-WRG-S` firmware differences & Tag `58` collision** | Medium | High | Enforce `is_strict_int(tag_id)` + `room.profile in spec.profiles` on every read/write; use nominal `0..100` airflow scale on all profiles; mark `0x02`/`0x03` tags unsupported per room cleanly. |
| **Shared `40911` selector race or interrupted `40949..40952` write** | Medium | Medium | Atomic `gateway_lock` across `40911` + `0.30 s` + `40901..40902`; track `_staged_tag_id`; 1 settle retry (`+0.35 s`) on `40901..40902`; always readback after `40954` retry loop. |
| **Schedule slot drift, unverified `EDIT` re-sort, or stale `41126` latch** | Low–Medium | Medium | Pre-mutation 1-slot `(day, hour, minute)` verification; `DELETE + ADD` on timestamp change; `41126` sticky-latch spot-check & `runtime.scheduler_register_set` tracking; auto-disarm `41126=3` on `DELETEALL`/last-point delete; `"time_program"` in `_FLOW_CONTROL_WRITES` (never `BASE_MODE_WRITES`). |
| **Accidental write to service/calibration tags** | Low | High | Compile-time `ALLOWED_USER_TAG_IDS` + profile gate in `device_settings.py` & `modbus_client.py`; private raw tag components; unit test covering `(0..255 - allowlist) \| {60110, 0xFFFF, -1}` + `bool` + `s_*`; admin-only writes. |
| **HA Recorder bloat on 120–180 new config entities** | Low | Medium | Zero `extra_state_attributes` (no `synced_at`, no `stale`) on `MeltemDeviceSettingNumber` / `Switch`; expose sync metadata solely via WS payloads & `diagnostics.py`. |
| **Frontend bundle bloat, nested `<ha-card>`s, or `ADR-9` drift** | Low | Medium | Event-coordinated sibling sections on `device-config` (zero nested `<ha-card>`s); code-split lazy chunks; never modify `tokens.ts` or Tier-2 controllers; per-PR Chromium baselines & `make drift-check`. |

---

## 8. Review & Approval Checklist

Before executing Wave 1:

- [x] Interactive UI mockups aligned and approved by user (2026-12-30).
- [x] Independent 3-perspective architectural review (`Gemini Carbon (High)`:
  Protocol & Modbus Safety, HA Backend & Architecture, Frontend UX & WS
  Contracts) completed and all findings incorporated into this plan
  (2026-12-30).
- [x] Live hardware spot-check on Slave 4 completed (2026-12-30, Test F):
  confirmed `41126 = 1` works directly from `OFF (41100 = 1)`, proved `41126`
  is a sticky latch like `HW-1` (must write `41126 = 0` on normal mode commits
  when `scheduler_register_set` or `time_program_active` is true), and verified
  `41106: 1 -> 2` temporary manual override transition.
- [x] User approval received to commit & squash-merge this plan + Phase-0
  measurement trace via `docs/app-parity-plan` and launch **Wave 1 (`WP-1A` →
  `WP-1B`)** using `Gemini Neon (High)` (with a holistic review once all waves
  complete).
