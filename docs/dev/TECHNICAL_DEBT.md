# Technical Debt & UX Defects

Living backlog for **Meltem Modbus** architectural, tooling, CI, protocol, and
review debt (`TD-xx`) as well as verified UI/UX defects (`UX-xx`).

- New product features and design concepts live in [IDEAS.md](./IDEAS.md).
- Open items that need live-gateway measurements live in
  [HARDWARE_BACKLOG.md](./HARDWARE_BACKLOG.md) (`HW-n`).
- Parked local setting reverse-engineering logs live in
  [SETTING_RE_BACKLOG.md](./SETTING_RE_BACKLOG.md).
- Hardware observations live in [MELTEM.md](./MELTEM.md), implementation notes
  and decisions in [DEVELOPER.md](./DEVELOPER.md), and manufacturer facts in
  [reference/](./reference/README.md).
- Completed items are removed once shipped (user-facing changes go into
  [CHANGELOG.md](../../CHANGELOG.md)), and their IDs are never reused.

## How to Use This Register

- **ID namespaces (strictly monotonic — never reuse retired IDs):**
  - `TD-xx` — Architecture, tooling, CI, protocol decoding, reverse-engineering
    status, and review tasks *(next free: `TD-48`)*
  - `UX-xx` — Verified user-facing UI/UX defects and layout polish *(next free:
    `UX-13`)*
  - *(Items migrated from the retired `docs/dev/TODO.md` note their former
    `TODO-n` ID so git history and cross-repo references stay searchable.)*
- **Workflow:**
  1. Pick an item by ID, re-verify the referenced files against current `main`,
     and work on a dedicated branch (`refactor/<topic>`, `fix/<topic>`, or
     `docs/<topic>`) per [AGENTS.md](../../AGENTS.md).
  2. Add a focused regression test **first** for every defect or behavior
     change; keep component `register_ranges` (`TestRequestShapes`) and
     documented hardware quirks intact unless backed by live-gateway benchmarks.
  3. Never put `TD-xx` or `UX-xx` tracking IDs in code, comments, or test
     names (`test_code_hygiene.py` enforces this).
  4. When completed: add a `CHANGELOG.md` entry if user-visible, update
     affected docs, and remove the finished item without reusing its ID.
- **Legend:** Effort `S` (< 0.5 day) · `M` (1–2 days) · `L` (> 2 days). Risk is
  regression risk.

## Recommended Next Steps

1. **Bug, high (`M` fix — root cause proven live 2026-12-29!):** `TD-16`
   (`clear_intensive()` silently fails whenever `41120..41121` is `0x05` or
   `[0, 0]`, proven across Modbus, App, and Keypad triggers; writing the base
   mode alongside `41123/41124 = 0` ends intensive in 2–3 s) together with
   `HW-13` (`41100..41106` benchmarked 180/180 in `T-13`) and `TD-11`
   (`3/231`, `2/224`, `3/226`, `41106` live-verified). Ready for immediate fix
   PR and live gateway verification.
2. **Productize cloud-free local app parity (`L`, recorded in `IDEAS.md`):**
   2026-12-29 live tests cracked both the local `40911`/`40949` parameter tag
   protocol (27/27 user tags via `FC 0x06`/`FC 0x03`, tracked as
   [IDEAS.md #36](IDEAS.md#36-full-local-device-settings-via-the-4091140949-tag-protocol))
   and the local app-program & `490xx`/`41126` weekly schedule CRUD protocol
   (tracked as
   [IDEAS.md #37](IDEAS.md#37-local-app-programs-and-weekly-schedule-parity-41120--41126--490xx)),
   resolving the `TD-07` and `TD-17` research blockers for `M-WRG-II`.
3. **Cross-repo alignment execution (Waves 1–4 completed; optional Wave 5 gated on `TD-16`):**
   [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md)
   captures the verified `meltem-ha` ↔ `kraut-control` alignment analysis
   (retiring `TD-18`) and splits follow-up work into 18 disjoint work packages
   across 5 waves: **Waves 1–4 (`#129`–`#147`) are completed** (Wave 1
   `#129`–`#134`, Wave 2 `#136`–`#137`, Wave 3 `#139`–`#142`, Wave 4
   `#144`–`#147`); only optional **Wave 5 (`TD-42`–`TD-44`, deeper
   architecture & cross-repo drift check)** remains — gated on diagnosing and
   fixing live regression `TD-16` first.
4. **HA Core compatibility & lower-priority hygiene (`S`–`M`):** `TD-12` (Home
   Assistant `2027.1` frontend/API compatibility review once `2027.1` ships;
   proactively monitored by `.github/workflows/ha-compat.yml`) and `TD-05`
   (startup timings when user measurements are available).

---

## Overview

### Technical Debt (`TD`)

| ID | Area | Item | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| [`TD-05`](#td-05--slow-initialization-on-a-medium-sized-installation) | Runtime / Startup | Investigate slow initialization on medium-sized installations | `S` | Low | ex `TODO-27`; needs user timings; kraut-control `TD-44` |
| [`TD-07`](#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status) | Protocol / RE | Reverse-engineering status for gateway & unit settings (schedules etc.) | `S` | Low | ex `TODO-32`; `M-WRG-II` local `409xx` & `490xx` solved 2026-12-29 → `IDEAS.md #36`/`#37`; only `M-WRG-S` remains |
| [`TD-09`](#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx) | Protocol / RE | Shortcut configuration in shadow ranges `511xx` / `520xx` | `S` | Low | ex `TODO-1`; unit shortcut params `42..47` now readable/writable via `40911`/`40949` (`#36`) |
| [`TD-10`](#td-10--decode-product_id) | Protocol / Discovery | Verify `116819` / decode unknown `40002 PRODUCT_ID` values | `S` | Low | ex `TODO-2`; needs `M-WRG-S` hardware data |
| [`TD-11`](#td-11--name-the-app-programs-and-the-time-program-state) | Protocol / State | Decode app programs (`3/226`, `3/231`, `2/224`) & time-program state (`41106`) | `S`–`M` | Low | ex `TODO-8`; **live-verified 2026-12-29** (`T-13` 180/180 + live captures); ready for implementation with `TD-16` |
| [`TD-12`](#td-12--home-assistant-20271-compatibility-review-frontend-state-model--skeleton-overlay) | HA Core / Frontend | Home Assistant `2027.1` review (`set hass()` state model, `ha-skeleton-overlay`, API deprecations) | `S`–`M` | Low–Medium | kraut-control `TD-40` counterpart |
| [`TD-16`](#td-16--intensive-ventilation-cannot-be-switched-off-quick-modes-have-no-effect) | Protocol / Writes | **Bug:** intensive cannot be switched off ("expected off, unit reports on") whenever `41120..41121` is `0x05` or `[0, 0]` | `M` | Medium | **root cause proven live 2026-12-29** across Modbus/App/Keypad (`HW-13`); ready for immediate fix PR |
| [`TD-17`](#td-17--side-by-side-functional-review-against-the-official-meltem-app) | Review / Protocol | Side-by-side functional review against the official Meltem app (every app function ↔ registers ↔ HA state ↔ cards) | `S` | Low | `M-WRG-II` matrix completed 2026-12-29; gaps promoted to `IDEAS.md #36`/`#37`; only sensor-mode (`AUTO`/`CO2`/`RH`) units remain |
| [`TD-42`](#td-42--eliminate-any-in-tools-and-tighten-coordinatorclient-typing) | Python Quality | Eliminate all 72 AST `Any` in `tools/**/*.py`, remove `button.py:65` ignore, add `disabled_entities` to `CoordinatorClient.read_room` + test doubles (0 runtime `# type: ignore`) | `M` | Low | Alignment Wave 5a (`WP-4A`, gated on `TD-16`) |
| [`TD-43`](#td-43--adopt-strenum-sorted-__all__-richer-i18npy-helpers-and-optional-logbookpy) | Backend / Quality | `StrEnum` for closed domain enums (lockstep `schemas.py`), sorted `__all__`, richer `i18n.py`, optional native `logbook.py`, frontend `Object.create(null)` hygiene | `M` | Low–Medium | Alignment Wave 5b (`WP-4B`, gated on `TD-16`) |
| [`TD-44`](#td-44--decompose-coordinatorpy-package-style-and-add-cross-repo-drift-check) | Architecture / Tooling | Package-split 1,871-LOC `coordinator.py` (`coordinator/` facade preserving `conftest.py` patches) & add `tools/check_cross_repo_drift.py` | `L` | Medium | Alignment Wave 5b (`WP-4C`, gated on `TD-16`) |

### UX Defects (`UX`)

*UX-01–UX-12 resolved. No open UX defects.*

---

## Open Technical Debt (`TD`)

### TD-05 — Slow initialization on a medium-sized installation

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, needs numbers (user question 2026-12-27; applies to **both** projects, kraut-control counterpart: `TD-44`) *(formerly `TODO-27`)*
- **Evidence:** `custom_components/meltem_ventilation/__init__.py`, `coordinator.py`, `polling.py`, `docs/dev/DEVELOPER.md`, `docs/dev/MELTEM.md`

Finding:

- User question: initialization takes quite long on a medium-sized
  installation; is that normal? The repository was not named; this entry
  assumes meltem-ha (a similar look at kraut-control is noted below).
- What startup does in meltem-ha (`__init__.py`, `docs/dev/DEVELOPER.md`
  around "setup starts a background refresh"): setup validates the gateway,
  creates the coordinator, forwards the platforms, syncs the sidebar, and then
  starts the first refresh **as a background task**, so Home Assistant setup
  itself is not blocked by the full read. Reads then run on the integration's
  own pacing: a global limit of `max_requests_per_second` (default `4.0`, option
  in the flow; the 2026-10-09 H-9 runs used `3 req/s`), `REQUEST_GAP_SECONDS =
  0.1`, and compact per-group jobs per room. The first pass reads airflow for
  every room first, then status, RF diagnostics, temperature, filter, operating
  hours, and control settings, and publishes each job as it completes; groups
  not read yet stay unknown, so entities fill in progressively.
- Documented numbers (`MELTEM.md`, "Home Assistant startup on 2026-10-09"; six
  units, `3 req/s`): first airflow reads for all six units finished about
  `10–17 s` after the rate was applied, first filter reads after about
  `1 min`, first operating-hours reads after about `1 min 10 s`, with about
  `370` function-`0x03` requests in the first minutes. After a
  reload/re-enable the first airflow reads for all six units were done in
  about `9–10 s`. So roughly one to one and a half minutes until all
  entities have a value is consistent with the measurements, and it scales
  with the number of units and with a lower request rate.
- Slower than that can come from: a gateway or unit that answers with errors
  or timeouts (for example exception `0x05` on the mode group on several
  units, which is retried later, or a powered-off unit, whose timeouts end its
  jobs), retry/backoff after transport errors, a low configured request rate,
  an RTU-over-TCP bridge or USB link with extra latency, or Home Assistant's
  own startup load (the integration starts together with everything else).
- The gateway is sensitive to pacing and the rate limit is deliberate
  (`HW-6`, `HW-7`), so a longer startup is partly the price of a stable bus.

Assessment (score `B`): mostly expected behavior, but it cannot be judged
without numbers from the user's installation, and there is no in-product
indication of "still loading" per unit beyond entities being unknown.

Open questions:

- How many units, which connection type, which request rate, and how long until
  which entity becomes available?
- Which log lines (`meltem_first_refresh`, transport errors, `0x05`,
  timeouts) appear during that time, and is the data-health entity off for
  some units?
- Is "initialization" the time until the dashboard shows values, or until the
  setup step in the config flow finishes (discovery of units behind the
  gateway)?

Note for kraut-control (recorded there as `TD-44`): setup awaits
`coordinator.async_config_entry_first_refresh()` before forwarding the
platforms (a blocking first control tick), uses a `90 s` startup grace
(`DEFAULT_STARTUP_GRACE_SECONDS`), and then syncs the sidebar; a slow first tick
per growbox would delay setup of that entry.

### TD-07 — Learn more about the gateway and unit settings (schedules etc.) — reverse-engineering status

- **Priority:** low · **Effort:** `L` · **Risk:** Medium · **Status:** open (user question 2026-12-27; hardware available: one gateway and `M-WRG-II` units; Android app can be decompiled; documents are in the repository) *(formerly `TODO-32`)*
- **Evidence:** `docs/dev/SETTING_RE_BACKLOG.md`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`, `docs/dev/LIVE_GATEWAY_TESTS.md`, `docs/dev/reference/`

Finding (status as documented in the repository, no new measurements made):

- Existing documents: `SETTING_RE_BACKLOG.md` (local Modbus reverse-engineering
  backlog with measurement log, priority families, stop criteria),
  `APK_ANALYSIS.md` (static app analysis, cloud API and tag protocol,
  weekly schedule editor), `MELTEM.md` and `HARDWARE_BACKLOG.md` (`HW-1`..`HW-16`),
  `LIVE_GATEWAY_TESTS.md` (safety rules for tests), `reference/` (manufacturer
  documents). So the topic is **not new**; most obvious avenues were already
  used, with raw captures partly kept only as results.
- Schedules (state known): the app edits a weekly schedule through the cloud
  `timeprogram` calls and, locally, the registers `49000..49002` (action/state)
  and `49011..49017` (indexed switch point: day, hour, minute and the mode
  registers `49015..49017`) plus `41106` (scheduler state) and `41120` (a
  13-element write with an element set to `1`/`3` activates/deactivates). A
  passive test on 2026-11-03 confirmed on one unit that two stored switch points
  were executed (MED at 12:05, HIGH at 12:10) and that `41106` changes with the
  schedule state; weekday behavior and other firmware are not covered. The
  integration itself uses only `REGISTER_MODE = 41120` and has **no schedule
  feature** today (no read, enable, or edit; no entities).
- Settings still without a confirmed local write path (`SETTING_RE_BACKLOG.md`):
  intensive ventilation airflow/duration, keypad LOW/MED/HIGH defaults,
  cross-ventilation/one-sided airflow defaults, humidity and CO2 families,
  standby, acoustic signal, VOC/CO2 special configuration, interval/temperature
  pages. The 2026-11-03 A-B-A tests found no direct per-setting register (only
  shadow/meta words, RF readings, temperatures); the vendor Modbus table does not
  document them; the log states that further progress needs a documented local
  write sequence or a reviewed change to the live-test safety rules.
- Hardware limits for new findings: only one gateway and `M-WRG-II` units are
  available, so `M-WRG-S`, sensor-equipped variants, other firmware, and other
  gateway generations stay unverified (many register meanings and the weekday
  mapping come from one unit/one firmware).

Which directions might still yield information (assessment, not a plan; each has
open risk):

- App-side, static: the APK analysis does not cover everything equally; open
  items are the "legacy `490xx` helper" (alternate workflow found but with no
  caller in the bundle), the cloud tag protocol behind keypad/intensive
  settings, and the pages not yet captured. This costs no hardware risk. Limit:
  the app talks to the unit through the vendor cloud/radio path, so local
  register meaning cannot always be derived.
- Dynamic observation of the app with the gateway (passive monitoring while
  the app changes a setting): was the method for most results; remaining pages
  (standby, buzzer, VOC/CO2, interval/temperature) were not captured because
  opening a page already writes selector tags, so a baseline must be taken before.
- Schedule-specific: read the schedule registers for several stored points,
  all weekdays, and the maximum count (6 per day, 42 per unit per manual) to
  understand index order and limits; observe the activate/deactivate sequence via
  `41120`; test what happens at the day boundary and after power loss/clock
  change. Writing schedule points locally would be a **write path to unit
  memory** and falls under the live-test safety rules (`HW-1`/`HW-8`: interrupted
  writes can leave staged registers).
- Other: official Meltem documentation/support request for the Modbus table
  of the missing parameters; comparing with other sources (OpenHAB/ioBroker
  Meltem projects, other gateway integrations) for register hints.

Assessment (score `C+`):

- Pros: schedules are a user-visible feature (and a natural input for the
  automation ideas [IDEAS.md #10](IDEAS.md#10-cross-ventilation-scenarios-guards-and-recommendations-idea-collection),
  [IDEAS.md #11](IDEAS.md#11-cooling-and-heat-retention-automation-kühl-automatik--wärme-automatik));
  a big part of the groundwork (register layout, execution evidence) already
  exists; hardware and the APK are on hand.
- Cons / risks: repeated A-B-A tests have produced little for settings so
  far (stop criteria already apply); writing settings or schedules to unit memory
  may have side effects (staged registers, `HW-8`); the gateway is slow and
  sensitive (`HW-2`); results depend on firmware and a single hardware
  configuration; the vendor can change firmware; legal/ToS aspects of
  decompilation are limited to interoperability analysis already documented in
  the repo.
- Effort is open-ended unless narrowed to one family (schedules first).

Open questions:

- Which of the unresolved items matters most for the user: schedules, keypad
  and intensive defaults, or sensor-related settings?
- Is a reviewed relaxation of the live-test safety rules for schedule writes
  acceptable, or only passive/read-only work?
- Should the next step be a read-only schedule inventory on the user's hardware
  (all weekdays, several points) before anything else?
- Is contact with the manufacturer for the Modbus table of the missing
  parameters an option?

### TD-09 — Shortcut configuration in the shadow ranges `511xx` / `520xx`

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open, reverse engineering interest only *(formerly `TODO-1`)*
- **Evidence:** `docs/dev/SETTING_RE_BACKLOG.md`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/reference/device-parameters.md`

Finding:

- Switching the local panel to `Abluft` / `Zuluft` does not change
  `41120..41124`, but shadow/meta ranges in `511xx` / `520xx`.
- Where the unit stores its own shortcut configuration, that is the airflows
  of these shortcuts, is still unknown. The Meltem app does not use it: the
  static app analysis shows that the app keeps the airflows of its
  `Abluft` / `Zuluft` buttons on the phone and sends them with every command
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#extract-only-and-supply-only-airflows)).

Assessment:

- Not a bug and not a user problem: since 3.0.0 supply and extract air are
  controlled directly through the two fan entities, and the guessed write path
  was removed.
- The read path still detects when the unit or the app activated such a
  shortcut.

Next step:

- Only investigate further when convenient, see `docs/dev/SETTING_RE_BACKLOG.md`.
- The manufacturer documents the supply/extract airflows as device parameters
  (IDs 42–47) without a Modbus mapping, see
  `docs/dev/reference/device-parameters.md`.

### TD-10 — Decode `PRODUCT_ID`

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open *(formerly `TODO-2`)*
- **Evidence:** `custom_components/meltem_ventilation/const.py`, `entity.py`, `flow_helpers.py`, `docs/dev/APP_CATALOG.md`, `docs/dev/reference/models.md`

Finding:

- `40002 PRODUCT_ID` is read and shown as the raw hardware version in the
  device information. For the two app-catalog values (`116852` / `116819`),
  the integration already maps the product identifier (`VMD-22RPS44` /
  `VMD-22RES22`) to the device `model_id`, shows the series hint during setup,
  preselects an `M-WRG-S` default profile for `116819`, and warns (with
  confirmation) on series mismatches; the M-WRG-II entry also matches the
  observed product name.
- The older-series entry (`116819` / `VMD-22RES22`) has not been checked on
  hardware, unknown IDs remain raw, and a mapping to concrete model variants
  is not known. See [APP_CATALOG.md](APP_CATALOG.md).

Next step:

- Collect values and type-plate details from more units, especially M-WRG-S,
  to verify the `116819` mapping on real hardware and determine whether other
  IDs or concrete model variants can be identified without manual
  confirmation.
- The manufacturer documents contain neither `116852` nor `VMD-22RPS44`; the
  article numbers do not match, see `docs/dev/reference/models.md`.

### TD-11 — Name the app programs and the time-program state

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low · **Status:** ready for implementation (live-verified 2026-12-29; implement together with `TD-16` / `HW-13`) *(formerly `TODO-8`)*
- **Evidence:** `custom_components/meltem_ventilation/mode_codec.py`, `device/components.py`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`, `docs/dev/measurements/2026-12-29/td11-app-programs-watch.txt`, `docs/dev/measurements/2026-12-29/t13-mode-status-benchmark.txt`

Finding:

- **Live-verified on 2026-12-29 (slaves `3` and `6`, `M-WRG-II`):**
  - Interval (`3/231`), Temperature (`2/224`), and Summer-Night (`3/226`) all
    report directly in `41100..41101` (with `41103..41105 = [0, 0, 0]`) — and
    can even be started locally via `41120/41121 + 41132 = 0` (tracked for
    control parity in [IDEAS.md #37](IDEAS.md#37-local-app-programs-and-weekly-schedule-parity-41120--41126--490xx)).
  - `41106` transitions cleanly: `0` (no stored schedule), `3` (stored,
    inactive), and `1` (active schedule).
  - `T-13` benchmark confirmed `41100..41106` (`ModeStatus`, 7 registers)
    succeeds 180/180 across all six units (`fw 2326` and `2584`) at identical
    latency to `41100..41102`.

Next step:

- Expand `ModeStatus` to `41100..41106` together with `TD-16` / `HW-13`
  Candidate B, decode `3/231`, `2/224`, `3/226`, and expose `41106` schedule
  active state with translations and tests.

### TD-12 — Home Assistant `2027.1` compatibility review (frontend state model & skeleton overlay)

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low–Medium · **Status:** open (counterpart to kraut-control `TD-40`)
- **Evidence:** `frontend/src/cards/base_card.ts` (`set hass`), `frontend/src/cards/*/*-card.ts`, `frontend/src/cards/lazy_wrappers.ts`, `frontend/src/cards/chrome.ts` (`.mv-skeleton`), `frontend/src/controllers/widget_data.ts`, `pyproject.toml`, `hacs.json`

Finding:

- Home Assistant `2027.1` introduces frontend runtime changes tracked in
  kraut-control `TD-40` that also affect `meltem-ha`'s custom cards:
  1. **State-update model (`frontend#57067`):** HA stops rebuilding the root
     `hass` object on every state change while keeping a compatibility boundary
     through the public `set hass()` setter for custom cards. All 9 Meltem
     cards (via `MeltemWidgetCard` in `base_card.ts`) plus `lazy_wrappers.ts`
     use `set hass()` and read `hass.states` in `_watchKey()` / render paths,
     which should remain compatible on standard dashboards, but needs
     verification against real `2027.1` (especially `WidgetDataController`
     watch keys, unit/locale reactivity, and cards mounted in dialogs or
     popups).
  2. **Card skeleton overlay (`#56106`):** HA wraps cards in
     `ha-skeleton-overlay`, remembering previous dimensions. Interaction with
     our lazy-loaded custom-element wrappers (`lazy_wrappers.ts`), our own
     `.mv-skeleton` (`chrome.ts`), `getGridOptions()`, and screenshot captures
     is unverified.
  3. **Backend & platform APIs:** Static check confirms `meltem-ha` does **not**
     import deprecated `climate` platform constants and only uses `<ha-card>`
     and `<ha-icon>` (no private `<ha-*>` elements such as
     `<ha-camera-stream>`). Still verify final `2027.1` release notes against
     `homeassistant.components.modbus`, `lovelace`, `repairs`, and
     `modbus-connection`.

Next step:

- Once Home Assistant `2027.1` ships, run the full Python + Vitest + Chromium
  suite and a live/demo smoke test against `2027.1`, verify `ha-skeleton-overlay`
  and `set hass()` behavior, and update `pyproject.toml` / `hacs.json` if
  appropriate.

### TD-16 — Intensive ventilation cannot be switched off, quick modes have no effect

- **Priority:** high · **Effort:** `M` (fix — root cause proven live 2026-12-29) · **Risk:** Medium (mode decode, write path) · **Status:** diagnosed, ready for fix PR
- **Evidence:** `custom_components/meltem_ventilation/mode_codec.py`, `modbus_client.py` (`clear_intensive()`, `_write_mode_registers()`), `write_controller.py` (`async_deactivate_intensive()`, `async_set_preset_mode()`), [HW-13](HARDWARE_BACKLOG.md#t-13-benchmark-keypad-h-6-and-td-16-root-cause-proof-on-2026-12-29), [HW-8](HARDWARE_BACKLOG.md#w-19-measurement-on-2026-12-29), [td16-hw13-override-repro.txt](measurements/2026-12-29/td16-hw13-override-repro.txt)

Root cause (proven live on real hardware on 2026-12-29 across Modbus, App, and Keypad):

- `clear_intensive()` writes ONLY `41123 = 0`, `41124 = 0`, `41132 = 0` without
  writing a base mode to `41120..41122`.
- On real `M-WRG-II` hardware, committing `41123/41124 = 0` alone **silently
  fails to exit intensive** whenever `41120..41121` does not already hold a
  valid base mode — which happens after any gateway/USB restart (`41120..41121`
  is `0x05`, verified on slaves `6` & `3`) OR after an App-started BOOST
  (`41120..41121 = [0, 0]`, verified on slave `7`). Readback then keeps
  reporting `41100..41106 = [0, 0, 0, 3, 227, 0, <sched>]` and `80/80 m³/h`,
  producing the exact HA mismatch *"abweichende Rückmeldung: erwartet aus,
  Gerät meldet ein"*.
- Writing a valid base mode to `41120..41122` in the same commit as
  `41123 = 0`, `41124 = 0`, `41132 = 0` ends intensive immediately within
  2–3 s across all three trigger sources (Modbus, App BOOST, and Keypad H-6)
  and simultaneously prevents staged-register leakage proven in `HW-8` / `W-19`.
- **Why `v6.0.2` appeared unaffected:** whenever a unit had previously received
  any Modbus base-mode write in the current gateway session (`41120..41121`
  populated, e.g. `[3, 228]`), `clear_intensive()` succeeded in 2 s (reproduced
  on slaves `6` & `5`). The failure depends on gateway set-register state
  (`0x05` or `[0, 0]`), not on a `v6.0.2` code change.
- **Secondary UX defect:** during an override, the base preset must not be
  highlighted as active ("applies after override" instead).

Next step (ready for immediate fix PR + live gateway verification):

1. **Expand `ModeStatus` to `41100..41106`** (backed by `T-13` 180/180
   benchmark) and implement `HW-13` Candidate B (`intensive_active` only when
   `41103/41104 = 3/227`; foreign overrides exposed as read-only override state
   rather than intensive) together with `TD-11` (`3/231`, `2/224`, `3/226`, and
   `41106` schedule status).
2. **Fix `clear_intensive()` / `async_deactivate_intensive()`:** always include
   the unit's last known pre-override base mode (`41120..41122`) alongside
   `41123 = 0`, `41124 = 0`, `41132 = 0` (replaying known preset, off, manual,
   unbalanced, or sensor-control mode; falling back cleanly if no base mode was
   ever observed before intensive started).
3. **Mock-gateway & regression tests:** emulate the real `0x05` / `[0, 0]`
   `clear_intensive()` rejection in `tools/_mock_model.py`, add full
   red → green tests in `test_control_sequences.py`, `test_mode_codec.py`, and
   frontend room-card override UX tests, then verify live on the real gateway.

### TD-17 — Side-by-side functional review against the official Meltem app

- **Priority:** low · **Effort:** `S` (remaining: sensor-equipped units only) · **Risk:** Low · **Status:** `M-WRG-II` matrix completed on 2026-12-29; full app-parity feature gaps promoted to [IDEAS.md #36](IDEAS.md#36-full-local-device-settings-via-the-4091140949-tag-protocol) and [IDEAS.md #37](IDEAS.md#37-local-app-programs-and-weekly-schedule-parity-41120--41126--490xx)
- **Evidence:** [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md), [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md), [MELTEM.md](MELTEM.md), [docs/dev/measurements/2026-12-29/](measurements/2026-12-29/td11-app-programs-watch.txt)

Completed on 2026-12-29 (`M-WRG-II`, `ii_plain` units):

1. **Modes & directional shortcuts:** Standby, LOW/MED/HIGH, manual, unbalanced,
   and `200+n` extract/supply shortcuts verified (`HW-3`, `HW-12`, `HW-16`).
2. **Intensive/BOOST:** Modbus, App, Keypad (H-6), and natural timeout (`W-9`)
   all verified and `TD-16` root cause proven (`HW-1`, `HW-13`).
3. **App programs & weekly schedules:** Interval (`3/231`), Temperature
   (`2/224`), Summer-Night (`3/226`), `41106` scheduler state, local `41126`
   toggle, and full local `490xx` schedule CRUD (`READ/ADD/EDIT/DELETE`)
   verified (`TD-11`, `IDEAS.md #37`).
4. **Device settings:** all 27/27 user-facing app tags verified locally via
   `40911`/`40901..40902`/`40949..40952`/`40954` with physical write proof
   (`IDEAS.md #36`). No filter-reset button exists in the app.
5. **Link failure (`H-14` / `HW-14`):** exact 30-min (`1800 s`) `40101`
   threshold confirmed matching the app's offline error to the second.
6. **Remaining open matrix cell:** sensor-equipped units (`AUTO`/`CO2`/`RH`
   modes and `42000..42005` control curves) — greyed out on `ii_plain` hardware.

Assessment (score `A-`):

- Worth it, if scoped and recorded systematically. The app is the only
  reference for the manufacturer's intended semantics; the open bug `TD-16` and
  the hypotheses in `HW-13`/`TD-11` can only be settled with such a comparison,
  and it surfaces concrete parity gaps for `IDEAS.md` as a side effect. The
  largest benefit is in states the integration does not model yet (override
  sources, programs, parallel use), not in re-checking the basics already
  covered by tests.
- Costs: needs the user's time at the device and app; the exclusive serial
  port forces two passes; app and cloud latency make the timing fuzzy; every
  persistent setting needs a careful restore.

Next step:

1. Checklist prepared as
   [H-15](LIVE_GATEWAY_TESTS.md#h-15--side-by-side-app-parity-review-and-intensive-override-diagnosis)
   in `LIVE_GATEWAY_TESTS.md`; choose the released unit in `P-4`.
2. Session 1 (priority): items 1, 2, and 5 (also covers `TD-16`). Session 2:
   items 3, 4, 6, and 7.
3. Record the results under `docs/dev/measurements/<date>/` and in `MELTEM.md`,
   turn findings into `TD`/`UX`/`HW` entries, and record parity gaps in
   `IDEAS.md`.

### TD-42 — Eliminate `Any` in `tools/` and tighten `CoordinatorClient` typing

- **Priority:** medium · **Effort:** `M` · **Risk:** Low · **Status:** open — Alignment Wave 5a (`WP-4A`, optional, gated on `TD-16` fix, branch `refactor/tools-zero-any-and-protocols`)
- **Evidence:** `tools/**/*.py` (72 AST `Any`), `custom_components/meltem_ventilation/{models.py:520,coordinator.py:1550-1575,button.py:65}`, `tests/components/meltem_ventilation/common.py:323`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-37`)

Finding & next step:

- Replace all 72 AST `Any` references across `tools/**/*.py` (incl. `tools/_ha_deploy/` & `tools/_screenshots/`) with `dict[str, object]` and Playwright Protocols, remove `button.py:65` `# type: ignore[misc]`, and add `disabled_entities: frozenset[str] = frozenset()` to `CoordinatorClient.read_room` + `FakeCoordinatorClient` & custom 3-arg `read_room` test doubles (0 runtime `# type: ignore`).

### TD-43 — Adopt `StrEnum`, sorted `__all__`, richer `i18n.py` helpers, and optional `logbook.py`

- **Priority:** medium · **Effort:** `M` · **Risk:** Low–Medium · **Status:** open — Alignment Wave 5b (`WP-4B`, optional, gated on `TD-16` fix, branch `refactor/strenum-i18n-and-logbook`)
- **Evidence:** `custom_components/meltem_ventilation/{const.py,models.py,i18n.py}`, `frontend/src/`, `tests/components/meltem_ventilation/snapshots/test_snapshots.ambr`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-38`, `A-39`)

Finding & next step:

- Migrate closed domain string sets (`OperationMode`, `PresetMode`, `WriteStatus`, `DiagnosticSensorKey`) to `StrEnum` (keeping `Literal[...]` aliases in `frontend/schemas.py` lockstep-tested against enums; updating `test_snapshots.ambr` if reprs change), declare sorted `__all__` on public facades, adopt kraut-control's `i18n.py` numeric/unit helpers, optionally add native `logbook.py` (+ `strings.json`/translations/`test_logbook.py`), and add `Object.create(null)` lookup hygiene in frontend maps.

### TD-44 — Decompose `coordinator.py` package-style and add cross-repo drift check

- **Priority:** medium · **Effort:** `L` · **Risk:** Medium · **Status:** open — Alignment Wave 5b (`WP-4C`, optional, gated on `TD-16` fix, branch `refactor/coordinator-package-split-and-drift-check`)
- **Evidence:** `custom_components/meltem_ventilation/coordinator.py` (1,871 LOC / 114 methods), `tests/components/meltem_ventilation/conftest.py`, `tools/`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-39`, Sections 1.1–1.2)

Finding & next step:

- Decompose `MeltemDataUpdateCoordinator` into a focused `coordinator/` package behind a thin `__init__.py` facade while preserving all Modbus lock/rate/register invariants and resolving `time`/`async_sleep`/`async_call_later`/`async_track_time_interval`/`async_notify_frontend_update` via the `coordinator` package facade (preserving `conftest.py` patch targets).
- Add `tools/check_cross_repo_drift.py` enforcing parity on canonical pure-stdlib `tools/` modules, byte-identical headless TS controllers, and prefix-normalized M3 `tokens.ts` core.

---

## Out of Scope (Intentional Architecture — Keep As Is)

See [DEVELOPER.md](./DEVELOPER.md) and [MELTEM.md](./MELTEM.md) for the full
rationale behind these boundaries:

- Conservative serialized gateway lock and read rate limiting (`max_requests_per_second`,
  `REQUEST_GAP_SECONDS`) to protect the 868.3 MHz `M-WRG-GW` radio link.
- Preserving component `register_ranges` (`TestRequestShapes`) unless backed by
  live-gateway benchmarks.
- Confirming writes via target readback (`41121`) rather than measured airflow
  (`41020`/`41021`).
- Typed Python↔TypeScript WebSocket schemas (`frontend/schemas.py` →
  `frontend/src/generated/ws_types.ts`) and code-split lazy-loaded Lit card
  chunks.
- Never reading gateway `41030..41098` (cloud credentials/binding).
