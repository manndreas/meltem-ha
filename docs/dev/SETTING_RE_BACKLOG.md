# Meltem Setting Reverse-Engineering Backlog

This document is the local Modbus-side working backlog for device settings that
exist in the Meltem app but are not yet mapped to a confirmed local register
write path in this repository.

Purpose:

- keep the work scoped to concrete setting families
- separate confirmed local facts from plausible hypotheses
- avoid broad blind scans across the full register space
- make before/after captures reproducible

This document is intentionally about local Modbus-facing reverse engineering.
The static APK analysis, including the cloud API calls found in the app, is
summarized in [APK_ANALYSIS.md](APK_ANALYSIS.md); cloud API register names do
not imply corresponding local Modbus registers.

The original raw captures for the March/April 2026 experiments were local
working files and are not archived in this repository. Their recorded
measurements and interpretations are retained below. Selected October and
November 2026 evidence is preserved under [`measurements/`](measurements/).

## Current local conclusion

What is already clear:

- runtime control over Modbus RTU via USB serial works; RTU over TCP is
  implemented but not yet tested with a real bridge
  ([HW-11](HARDWARE_BACKLOG.md#hw-11--rtu-over-tcp-through-a-real-bridge)),
  and Modbus TCP/MBAP is implemented with sustained operation and writes still
  unverified
  ([HW-15](HARDWARE_BACKLOG.md#hw-15--verify-reliable-modbus-tcpmbap-operation))
- app-side settings such as keypad airflow defaults and intensive ventilation
  parameters appear to remain effective offline later on the physical device
- therefore the effective configuration is very likely persisted locally
- however, the concrete local register write path for many app settings is not
  yet identified in the tested holding-register ranges
- APK 1.17 confirms that tags `11..15` (intensive airflow/duration and keypad
  LOW/MED/HIGH) use the app's cloud tag protocol, not direct writes to their
  tag numbers. No equivalent local Modbus mapping or safe write sequence was
  found; see [APK_ANALYSIS.md](APK_ANALYSIS.md#what-the-app-settings-screen-does).
  The airflows behind the app's own extract/supply buttons are not read from
  the unit: the app stores them on the phone and sends them with every
  command. The unit's supply-only/extract-only settings (tags `42..47`) are
  separate. Night-ventilation tags `58..61` have no reachable page in the app.
- New app-only A-B-A tests for LOW, MED, intensive airflow, intensive
  duration, and both extract/supply shortcuts on slave `4` made local `40901`
  follow each newly saved value and its restore. Before tests after LOW it held
  the preceding setting's restored value. Expanded snapshots of known
  readable islands exposed no direct per-setting value; only undecoded `520xx`
  shadow/meta words, RF fields, and temperature readings varied. See the
  [LOW](MELTEM.md#app-saved-low-setting-a-b-a-on-2026-11-03),
  [MED](MELTEM.md#app-saved-med-setting-a-b-a-on-2026-11-03),
  [intensive airflow](MELTEM.md#app-saved-intensive-airflow-a-b-a-on-2026-11-03),
  [intensive duration](MELTEM.md#app-saved-intensive-duration-a-b-a-on-2026-11-03),
  [extract shortcut](MELTEM.md#app-saved-extract-shortcut-a-b-a-on-2026-11-03),
  and [supply shortcut](MELTEM.md#app-saved-supply-shortcut-a-b-a-on-2026-11-03)
  measurements.
- A complete FC03 scan of `0..65535` on slave `4` initially made `59001`
  look MED-dependent (`4482 -> 4484 -> 4482`), but a targeted MED-40 repeat
  did not reproduce it: isolated reads stayed at `4482`. Treat `59001` as an
  unconfirmed scan-context lead, not a local setting register. The three
  exhaustive snapshots are archived under
  [measurements/2026-11-03/med-full-range](measurements/2026-11-03/med-full-range/).
- A read-only H-12 watch while loading Settings, Interval and Temperature
  Program pages saw `40901` step through sampled values; the last samples
  matched tags `76`, `68`, and `82`, respectively. The one-second sampling
  missed intermediates, so this supports the app's page-load selector path
  but does not map local Modbus setting registers. See
  [MELTEM.md](MELTEM.md#read-only-app-settings-page-selector-watch-on-2026-11-03)
  and the archived
  [trace](measurements/2026-11-03/app-settings-selector-watch.txt).

What is not yet justified:

- claiming direct Modbus support for app configuration pages such as intensive
  ventilation runtime or keypad preset airflow targets
- assuming that app-visible settings map cleanly onto one flat range of simple
  holding registers

Current project decision as of `2026-12-30`:

- **IMPLEMENTED & LIVE-VERIFIED — Full local Modbus RTU support for all 27
  official user-facing app tags, the 3 hardware-verified Summer-Night
  ventilation tags (`58`, `60`, `61`), local app programs (`interval`,
  `temperature_program`, `night_ventilation`), and full weekly schedule CRUD
  (`49000..49017` + `41126`/`41106`) has shipped and passed live hardware
  acceptance across all 6 `M-WRG-II` units!**
- With explicit user authorization for a scoped exception to the `40xxx` rule
  on slave `3`, live tests on `2026-12-29` established:
  - **Tag read (`40911` → `40901..40902`):** writing a tag number to `40911`
    via `FC 0x06` makes `40901..40902` (32-bit low-word-first) return the
    stored setting on **all 6 units** (including previously cold `0x05` units)
    in **< 250 ms** (already settled at the first `249 ms` sample, zero stale
    values). All **27/27 user-facing app tags** (intensive flow/duration `11..12`,
    keypad LOW/MED/HIGH & key 4 `13..15, 44..45`, cross-air `42..43, 46..47`,
    2-sensor VOC/CO2 `151..154`, standby `7..10`, filter buzzer `76`, interval
    `66..69`, temperature program `65, 81, 82`) plus Summer-Night tags
    (`58, 60, 61`) read cleanly with `41016 = 0`.
  - **Tag write (`40949..40952` → `40954`):** writing `[tag, 0, val_lo, val_hi]`
    via four individual `FC 0x06` writes persisted cleanly with `40954 = 2`,
    verified physically on slave `3` (`fw 2326`):
    - Tag `12` (intensive duration) `30 → 15 min` (read back `15`; separately
      setting `15 → 1 min` on slave `4` physically shortened the unit's
      intensive run-on timer to ~63 s before restoring `15 min`).
    - Tag `13` (keypad LOW) `20 → 10 m³/h` physically lowered measured airflow
      from `[20, 20]` to `[10, 10]` within 2.5 s while staying in `[3, 228]`.
  - **Weekly schedule CRUD (`49000..49002`, `49011..49017`, `41126`):** all
    five `49000` operations (`READ = 0`, `EDIT = 1`, `DELETE = 2`,
    `DELETEALL = 3`, `ADD = 4`) plus schedule enable/disable (`41126 = 1/3` +
    `41132 = 0` and sticky-latch clearing `41126 = 0`) succeeded via `FC 0x06`
    on slaves `3` and `4` (`49001 = 3` finished, `49002 = 0` OK / `1` empty).
  - **2026-12-30 end-to-end acceptance across all 6 `M-WRG-II` units (slaves
    `2..7`):** Tier-1 sync (`30` tag reads + `36` interleaved airflow polls)
    finished in `37.0 s` (`0` errors); Tier-2 + full schedule sync (`138/138`
    allowlisted `ii_plain` tags = `23/23` per unit, `0` unsupported, `49` real
    switchpoints decoded across 4 units, `72` interleaved airflow polls)
    finished in `145.9 s` (`0` errors); live numeric (`Tag 13`), duration
    (`Tag 12`), and boolean (`Tag 10`) tag write/readback/restore and full
    weekly schedule CRUD + `41126`/`41106` lifecycle (`183` requests, `0`
    errors) all passed cleanly on Slave 4.
  - **Safety boundary:** service/calibration/NVM/factory-reset/RF-disable tags
    remain **permanently forbidden** via the compile-time allowlist
    `ALLOWED_USER_TAG_IDS` in `device_settings.py`
    ([ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync)).
- **Architecture & evidence:** see
  [ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync),
  [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save),
  [MELTEM.md](MELTEM.md#live-hardware-acceptance-on-2026-12-30), and raw
  sanitized traces
  [tags-409xx-w9-hw1-programs.txt](measurements/2026-12-29/tags-409xx-w9-hw1-programs.txt),
  [schedule-490xx-crud-slave3.txt](measurements/2026-12-29/schedule-490xx-crud-slave3.txt),
  and
  [app-parity-phase0-slave4.txt](measurements/2026-12-30/app-parity-phase0-slave4.txt).

## Measurement log

Offline persistence checks, the cloud dependency of the app, and the panel-side
`Abluft` / `Zuluft` diffs are in
[MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior).

### 2026-03-30 — first traces on slave 5

Changing app settings such as the intensive airflow and leaving the page via
`Zurueck` produced no visible change in these holding-register windows:

- unit `slave 5`: `42000..42560`
- gateway `slave 1`: `41980..42540`

Single-register scans then found readable shadow ranges on `slave 5` that
block reads had hidden, because a window with one unreadable register fails as
a whole: `51100..51113`, `51120..51133`, `51150..51151`, `52000..52010`.

Observed diff patterns there:

- intensive airflow changed `51100..51112`
- intensive run-on time produced a broad `+1` increment across
  `51100..51113`, `51120..51133`, `51150..51151`, and `52000..52010`
- `Bedienfolie LOW` and `Bedienfolie HIGH` produced the same broad `+1`
  pattern
- one `Bedienfolie MED` change produced no diff in these ranges

Interpretation: the shadow words behave like change counters, commit markers,
version words, or status bitfields, not like the configured values.

### 2026-03-31 — intensive family on slave 2

First targeted `intensive` family capture on `2026-03-31`:

- changed in app: one intensive ventilation setting

Observed diff shape:

- `41120..41124` and `41132` did not expose a direct new plain-value readback
- `51100..51112` changed in lockstep from `4352` to `4354`
- `51113`, `51120..51133`, `51150..51151`, and `52006..52010` changed from
  `1` to `3`

Current interpretation:

- the app change clearly triggers a local state transition on the Modbus side
- however, the visible effect currently looks like a family-wide commit or
  version bump, not an obvious decoded parameter value
- this strengthens the case that app settings are persisted locally, but also
  suggests the important values may be packed, indirect, or only visible across
  repeated multi-value experiments

Second targeted `intensive` family capture on `2026-03-31`:

- changed in app: intensive ventilation airflow to `40`

Observed diff shape:

- `41120..41124` and `41132` again showed no direct plain-value readback
- `51100..51112` changed in lockstep from `4356` to `4357`
- `51113`, `51120..51133`, `51150..51151`, and `52006..52010` changed from
  `5` to `6`
- `52000..52005` changed from `4353` to `4354`

Updated interpretation:

- the second run reproduced the same broad family-level change pattern rather
  than revealing a dedicated airflow register
- the observed changes look more like commit counters, version words, or
  payload sequence markers than direct decoded setting values
- because the pre-change snapshot already differed from the earlier follow-up
  snapshot, any future experiment should always use an immediate before/after
  pair and avoid comparing across wider app interaction gaps

Third targeted `all_known` family capture on `2026-03-31`:

- changed in app: intensive ventilation airflow to `60`

Observed diff shape:

- `41120..41124`, `41132`, and the documented config range `42000..42009`
  still showed no direct plain-value readback
- `51100..51112` changed in lockstep from `4352` to `4353`
- `51113`, `51120..51133`, and `51150..51151` changed from `11` to `12`
- `52008..52010` changed from `11` to `12`
- `52007` jumped from `11` to `4352`, effectively mirroring the `52xxx`
  family base word rather than exposing a decoded airflow target

Current interpretation after the broader capture:

- widening the capture window still did not reveal a dedicated local register
  for the chosen intensive airflow value
- the broader run reinforces the idea that app-side writes are locally
  persisted through family-level commit/meta state, not as one obvious plain
  setting register in the currently known windows

Fourth targeted `all_known` family capture on `2026-03-31`:

- changed in app: intensive ventilation airflow back to `40`

Observed diff shape:

- `41120..41124`, `41132`, and `42000..42009` still showed no direct plain-
  value readback
- `51100..51112` changed in lockstep from `4353` to `4355`
- `51113`, `51120..51133`, and `51150..51151` changed from `12` to `14`
- `52009..52010` changed from `12` to `14`
- `52008` jumped from `12` to `4352`
- compared to the original `40` baseline, no register in the captured window
  returned to a distinct earlier plain-value shape for the airflow target

Current interpretation after the A-B-A sequence:

- the `40 -> 60 -> 40` cycle still produced only monotonic family-level meta
  changes, not a decoded local value for the chosen airflow target
- this is strong evidence that the app write is persisted locally but exposed
  to us only through commit/version-like words in the currently known windows
- the intensive-family search should therefore be parked for now unless a new
  register family, payload path, or independent hardware hint appears

### 2026-04-01 — keypad LOW on slave 2

First keypad/LOW airflow measurement on `2026-04-01`:

- changed in app: LOW airflow target

Observed diff shape:

- no change was visible in `40000..40025`, `40200..40209`, `41000..41029`,
  `41100..41124`, or `42000..42009`
- `51120..51133` changed together from `69` to `71`
- `51150..51151` changed from `69` to `71`
- `52010` changed from `69` to `71`
- `52008` changed from `5376` to `4352`
- `52009` changed from `5376` to `5378`, then drifted back to `5376` during
  the immediate stability check
- the `71` values in `51120..51133`, `51150..51151`, and `52010` remained
  stable during the immediate no-change recapture

Current interpretation after the first keypad run:

- unlike the intensive-family experiments, the keypad-family write left one
  small stable value block instead of only a broad monotonic commit pattern
- that block is not decoded yet, but it is a much better candidate for a real
  persisted preset/default value or a closely related payload slot
- the next best test is one more LOW change to a clearly different target value
  to see whether `51120..51133` and `52010` move proportionally

Second keypad/LOW airflow measurement on `2026-04-01`:

- changed in app: LOW airflow target to a second distinct value

Observed diff shape:

- the readable islands in `40000..42009` again stayed unchanged, including the
  documented config block `42000..42009`
- `51120..51133`, `51150..51151`, and `52010` changed from `71` to `73`
- the immediate no-change recapture then changed the same block again from `73`
  to `74`
- `52007..52009` moved alongside the write, but also drifted again on the
  no-change recapture

Updated interpretation after the second keypad run:

- the keypad family still looks more promising than the intensive family,
  because it produces a compact repeatable block instead of only broad
  `51100..` / `52000..` family jumps
- however, the second run weakens the earlier hypothesis that `51120..51133`
  and `52010` are a directly readable LOW airflow value or one-to-one payload
  slot for that value
- the observed `69 -> 71 -> 71 -> 73 -> 74` series now looks more like family
  metadata, commit state, or a payload sequence marker that reacts to the
  keypad-default write path, not like a stable decoded airflow target
- recommendation: pause the LOW-default hypothesis as a direct register mapping
  and only revisit this family if a wider register window or independent clue
  reveals where the actual payload value lives

### 2026-04-01 — control write on `42000`

- a direct local Modbus write on `slave 2` changed `42000` from `70 -> 71`
  and back to `70`, with exact plain-value readback in `42000`
- the matching snapshots only changed `42000` itself and one small side effect
  in `52008..52009` (`5377 -> 5376`) on the forward step; the restore step then
  changed only `42000`
- this is a useful contrast to the intensive-default experiments, where app-
  side changes only produced broad `511xx` / `520xx` meta-word jumps without a
  directly readable value slot

### 2026-10-02 — shadow-range idle comparison

Two `all_known` captures about 13 minutes apart were taken on all six
configured units with no app or keypad action; read-only gateway and
integration benchmarks continued between captures. Across every unit,
`51120..51133`, `51150..51151`, and `52010` moved from `48` to `61`.
`51100..51112` also changed, and `52008/52009` changed from values around
`5376..5379` to `5387`. The documented configuration values stayed unchanged.
This confirms that the shadow/meta ranges have substantial background or
poll-related drift and are not a reliable direct setting readback without
subtracting a measured noise floor.

### 2026-10-09 — intensive run-on time on slave 2

The app showed a 15-minute intensive run-on time. The user changed only that
setting to 20 minutes, then restored it to 15 minutes. Three read-only
`intensive` family captures were taken:

- baseline: [15-minute capture](measurements/2026-10-09/intensive-duration-slave2-before-15m.json)
- after 20 minutes: [20-minute capture](measurements/2026-10-09/intensive-duration-slave2-after-20m.json)
- after restore: [restored 15-minute capture](measurements/2026-10-09/intensive-duration-slave2-restored-15m.json)

`41120..41124` and `41132` remained unreadable in all three captures. The
20-minute capture differed only in shadow/meta counters: `51100..51112`
advanced `4354 -> 4356`; most of `511xx` and `52006..52010` advanced
`112 -> 114`; `52000..52005` advanced `4352 -> 4353`. The restore capture had
no further raw differences from the 20-minute capture. Given the idle drift
already measured above, these changes do not establish a duration-related
field or a reversible A-B-A signature. The app setting was restored, but its
stored value remains unreadable through the captured ranges.

### 2026-10-16 — local keypad readback on slave 4

A controlled app-side LOW A-B-A changed the saved airflow on unit `slave 4`
from 10 to 20 m³/h and restored it to 10. Focused read-only Modbus requests
returned holding register `40901` as `10`, `20`, then `10`. During these
focused reads, current mode was `[3, 229, 0]` and measured airflow was
`[30, 30]`.

Further app-side checks found that `40901` is not a stable, dedicated
LOW/MED/HIGH register:

- Before the MED test, it returned `1` while the app showed LOW `10`, MED `30`,
  and the unit was running MED at `30/30`; HIGH `60` was confirmed later.
- Changing MED `30 -> 40` changed measured airflow `30/30 -> 40/40` while the
  runtime mode stayed `[3, 229, 0]`. Register `40901` returned `20`, not `40`.
  Restoring MED to `30` returned the airflow to `30/30` and `40901` to `30`.
- Before the HIGH test, `40901` again returned `1`. Changing HIGH
  `60 -> 70` made `40901` return `70`; restoring HIGH to `60` made it return
  `60`. The unit remained in MED at `30/30` throughout.

The official Modbus manual's register table documents configuration
`42000..42009` and runtime control `41120..41132`; it does not list `409xx` or
map the persistent keypad defaults to local Modbus registers
([reference](reference/modbus.md)).

On the same unit, reads of `40911` and `40949` returned Modbus exception
`0x02` (`Illegal Data Address`); reading `13..15` did as well. Gateway address
`1` also rejected those candidate addresses while its discovery register
`43901` reported six units. These are read results only: they do not establish
whether any candidate address is write-only.

A broader keypad capture around the same session showed `51120..51133`,
`51150..51151`, and `52010` changing from `43` to `53` after the app edit;
`52009` changed from `4352` to `5386`. On restoring LOW, those values did not
return to their original state. That capture also included a runtime transition
from MED/30 to HIGH/60, followed by an explicit restore to MED/30, so its
shadow-range changes are not a clean setting-only diff.

Interpretation:

- `40901` is locally readable and sometimes reflects a setting just changed
  through the app, but the idle value `1` and the MED mismatch show that it is
  likely shared, selected, or otherwise overwritten. Do not treat it as a
  stable per-setting address.
- A static explanation exists for that pattern: opening the app's Settings
  page selects all of its tags one after another through `40911` and reads
  each through `40901`, ending with tags `9` (default 20), `10` and `76`
  (default 1 each). A save does not cancel a read already in progress, and the
  write itself (`40949 = [tag, 0, raw, 0]`) does not touch the selector. If
  the cloud forwards these selector writes to the unit, `40901` would show the
  last tag read or written, not a fixed setting
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#reads-triggered-by-opening-a-page)). This
  is unconfirmed; the read-only check is
  [H-12](LIVE_GATEWAY_TESTS.md#h-12--app-settings-page-and-40901).
- App changes to MED and HIGH did affect the device as expected, but this does
  not establish a local Modbus write sequence.
- The cloud API uses `40911` to select a field and `40949` to write it. Neither
  has been proven as a local Modbus write target; the official Modbus manual
  does not document them.
- No `40xxx` register was written. The local live-test safety rules prohibit
  such writes; a local write path remains unverified.

## Confirmed local evidence

- documented configuration writes exist for `42000..42009`
  - humidity control thresholds and airflow bounds
  - CO2 control thresholds and airflow bounds
  - external control input airflow and delays
- on slave `4`, `40901` tracked app-saved LOW, MED, intensive airflow/duration,
  and extract/supply shortcut values in A-B-A tests, but at each test after LOW
  began with the previous setting's restored value; it is a shared/readback
  lead, not an established persistent per-setting register or local write target
- runtime preset writes exist in `41120..41124` plus commit register `41132`
- additional local shadow/meta ranges exist and do move when settings or panel
  actions change:
  - `51100..51113`
  - `51120..51133`
  - `51150..51151`
  - `52000..52010`
- those shadow changes do not currently decode like direct plain-text setting
  values; they look more like meta words, counters, family payloads, or commit
  state

## Working assumptions

- the Meltem app likely writes setting families, not isolated one-off values
- one app screen may trigger a structured local payload or a write sequence
- some values may only become visible through shadow/meta ranges rather than a
  directly readable holding register with the same semantic meaning
- a complete implementation should wait for either a new register family or a
  payload-level decoding hint before more time is spent on the intensive
  family specifically

## Priority families

### 1. Intensive ventilation

Manufacturer documentation: device parameters 11 (airflow, default 100 m3/h)
and 12 (duration, 0-240 min, default 15 min), stored permanently in the unit;
no Modbus mapping documented. See `docs/dev/reference/device-parameters.md`.

Target settings:

- intensive ventilation airflow
- intensive ventilation run-on time

Why this family matters:

- it is clearly user-visible
- it is already partially represented in the integration through the runtime
  intensive start path
- the configured defaults appear to persist offline

Known local ranges worth capturing:

- `41120..41124`
- `41132`
- `51100..51113`
- `51120..51133`
- `51150..51151`
- `52000..52010`

Recommended experiment:

1. capture baseline snapshot
2. change only the intensive airflow in the app
3. capture again and diff
4. repeat with a second distinct airflow value
5. reset to original value and capture once more
6. repeat the same sequence for intensive runtime

Success condition:

- one stable address or payload position changes in line with the chosen values
- or one stable family-level sequence can be observed repeatedly

Current status:

- the first A-B-A airflow experiment is complete
- result: local persistence looks real, but no directly usable setting register
  has been identified
- recommendation: pause this family and move effort to a better control group
  or a different setting family

### 2. Keypad and preset defaults

Manufacturer documentation: LOW / MEDIUM / HIGH are device parameters 13 / 14 /
15, key 4 (`HIGH I`) is 44 / 45. See `docs/dev/reference/device-parameters.md`.

Target settings:

- LOW airflow target
- MEDIUM airflow target
- HIGH airflow target
- extract-only default airflow
- supply-only default airflow

Why this family matters:

- these shortcuts are exposed in the UI already
- they are the clearest user-facing gap between runtime shortcuts and persisted
  app configuration

Known local ranges worth capturing:

- `41120..41124`
- `41132`
- `51100..51113`
- `51120..51133`
- `51150..51151`
- `52000..52010`

Recommended experiment:

1. pick one shortcut only, for example LOW airflow
2. baseline capture
3. change LOW to one distinct value
4. capture and diff
5. change LOW to a second distinct value
6. capture and diff
7. only after one setting is stable, repeat for MEDIUM and HIGH

Important caution:

- do not change several shortcut defaults in one run
- otherwise it becomes hard to separate payload slots inside one family

Current status:

- two LOW runs are done, see
  [2026-04-01 — keypad LOW on slave 2](#2026-04-01--keypad-low-on-slave-2)
- result: the compact `51120..` / `51150..` / `52010` block reacts, but behaves
  like sequence metadata, not like the LOW airflow; parked

### 3. Cross-ventilation and one-sided airflow defaults

Manufacturer documentation: device parameters 42 / 43 (supply-only) and
46 / 47 (extract-only), plus 196 (cross-ventilation runtime, default 120 min).
See `docs/dev/reference/device-parameters.md`.

Target settings:

- supply-air mode airflow supply
- supply-air mode airflow extract
- extract-air mode airflow supply
- extract-air mode airflow extract

Why this family matters:

- it is a plausible source for the app-side `Abluft` and `Zuluft` shortcut
  defaults
- it may explain why runtime shortcut writes work but the stored defaults are
  still unreadable

Static app evidence (2026-11-03): the app's `Abluft` / `Zuluft` buttons do not
use these unit parameters. They keep both airflows on the phone per device and
send them with each `41120` mode-`4` command. The unit parameters 42..47 are
edited only on the app's Settings page through the tag protocol (German labels
`Zuluftbetrieb Zuluft/Abluft` and `Abluftbetrieb Zuluft/Abluft`), and the
manufacturer says they apply to InControl and the remote control. See
[APK_ANALYSIS.md](APK_ANALYSIS.md#extract-only-and-supply-only-airflows).

Status:

- lower priority than intensive ventilation and keypad defaults
- likely worth pursuing only after one of the two higher-priority families has
  produced a reproducible pattern

### 4. Humidity and CO2 families

Target settings:

- humidity start/min/max
- CO2 start/min/max

Why this family matters:

- these already have documented writes in `42000..42005`
- they are useful as a control group for validating that the new capture tool
  sees known local configuration changes correctly

Recommended use:

- use one humidity or CO2 setting first as a sanity check capture
- then compare the shape of known documented changes against unknown families

Control result: see
[2026-04-01 — control write on `42000`](#2026-04-01--control-write-on-42000).

### Other unresolved app pages

Not yet captured at all:

- standby settings
- acoustic signals
- VOC / CO2 special configuration pages

The app's Settings page shows standby (`7..10`), buzzer (`76`) and, on
M-WRG-II, the two-sensor VOC/CO2 control (`151..154`); the Interval and
Temperature pages show `66..69` and `65`, `81`, `82`. Opening any of these
pages already performs one selector write per tag
([APK_ANALYSIS.md](APK_ANALYSIS.md#reads-triggered-by-opening-a-page)), so a
capture baseline must be taken before the page is opened, not after.

## Capture workflow

Use the family capture tool in `tools/capture_setting_family.py`.

Example:

```bash
capture_dir="$HOME/.local/share/meltem-ha/setting-captures"

python -m tools.capture_setting_family \
  --port /dev/ttyACM0 \
  --slave 2 \
  --family intensive \
  --label baseline \
  --output-dir "$capture_dir"

python -m tools.capture_setting_family \
  --port /dev/ttyACM0 \
  --slave 2 \
  --family intensive \
  --label airflow-90 \
  --compare-latest \
  --output-dir "$capture_dir"
```

Suggested workflow rules:

- keep one capture directory per device or test session
- use explicit labels that describe the user action
- repeat interesting changes at least twice with different values
- prefer one changed variable per run
- always take the baseline immediately before the app-side change
- keep screenshots or handwritten notes of the app-side values outside the JSON
  snapshot files
- leave the app page in a known way, such as `Zurueck`, before the follow-up
  capture
- record negative findings, including every searched range without a hit, so
  the same search space is not scanned again

For ranges outside the known families, `capture_setting_family --range`
reads arbitrary register ranges (repeatable, `start:count` or `start-end`)
instead of a family; `--compare-latest` then prints only the differences to
the previous `custom` capture for that slave. Suggested order when a new clue
justifies a search:

1. higher holding-register windows on gateway `slave 1`
2. higher holding-register windows on the unit itself
3. other trigger moments: save, back navigation, activating the related
   runtime mode, app restart

## Stop criteria

Stop pursuing a family for now if:

- repeated two-value tests show no reproducible local pattern
- only broad counter-like changes appear without value correlation
- the experiment starts requiring noisy full-register blind scans

The point is to find a stable local write model, not to spend unlimited time
on speculative search.

Current status after the 2026-12-30 implementation and live hardware acceptance:

- All 27 official user-facing app tags plus the 3 Summer-Night tags
  (`58`/`60`/`61`) and full weekly schedule CRUD
  (`49000..49002`/`49011..49017`/`41126`/`41106`) are implemented and
  live-verified on all 6 `M-WRG-II` units (`fw 2326` and `fw 2584`) using
  standard `FC 0x06` + `FC 0x03`.
- Remaining open RE scope is limited to `M-WRG-S` verification (hardware not on
  hand) and keeping service/calibration tags strictly excluded. Architectural
  decisions are documented in
  [ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync)
  and
  [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save).
