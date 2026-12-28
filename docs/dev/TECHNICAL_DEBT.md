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
    status, and review tasks *(next free: `TD-30`)*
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

1. **Bug, high (`S` diagnosis, `M` fix):** `TD-16` (intensive cannot be
   switched off; `Low` does not take effect while the unit keeps running at
   80 m³/h; regression since `v6.0.2`). First a `v6.0.2` control test and
   bisect, then field data and the override decode.
2. **Safety net from the `TD-16` lesson (`S`–`M`):** `TD-21` (end-to-end
   control-sequence tests against the mock gateway, written together with the
   `TD-16` fix), `TD-22` (mandatory hardware smoke checklist before every
   release), and `TD-20` (flaky MBAP recovery test).
3. **Security, bus efficiency & proactive CI (`S`–`M`):** `TD-25` (security
   review of the HTTP/WebSocket, panel permissions, frontend rendering, and
   diagnostics redaction surface), `TD-27` (recorder/database footprint review
   on a 6-unit installation), `TD-29` (skip unconditional polling of 7
   disabled-by-default room diagnostic & operating-hours entities), and `TD-24`
   (scheduled CI against Home Assistant beta/dev).
4. **App parity review (`M`, needs the user):** `TD-17` (side-by-side
   feature check against the official Meltem app; best done together with the
   `TD-16` diagnosis).
5. **Cross-repo alignment (`M` analysis):** `TD-18` (deep comparison with
   kraut-control; parallel read-only subagents, then consolidated `TD`
   entries in both repos, including porting the shipped Material 3 tokens and
   primitives to kraut-control `#53`).
6. **HA Core compatibility & lower-priority hygiene (`S`–`M`):** `TD-12` (Home
   Assistant `2027.1` frontend/API compatibility review once `2027.1` ships),
   `TD-05` (startup timings when user measurements are available), and `TD-28`
   (scheduled link check for docs and manufacturer references).

---

## Overview

### Technical Debt (`TD`)

| ID | Area | Item | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| [`TD-05`](#td-05--slow-initialization-on-a-medium-sized-installation) | Runtime / Startup | Investigate slow initialization on medium-sized installations | `S` | Low | ex `TODO-27`; needs user timings; kraut-control `TD-44` |
| [`TD-07`](#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status) | Protocol / RE | Reverse-engineering status for gateway & unit settings (schedules etc.) | `L` | Medium | ex `TODO-32`; see `SETTING_RE_BACKLOG.md` |
| [`TD-09`](#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx) | Protocol / RE | Shortcut configuration in shadow ranges `511xx` / `520xx` | `S` | Low | ex `TODO-1`; RE interest only |
| [`TD-10`](#td-10--decode-product_id) | Protocol / Discovery | Verify `116819` / decode unknown `40002 PRODUCT_ID` values | `S` | Low | ex `TODO-2`; needs `M-WRG-S` hardware data |
| [`TD-11`](#td-11--name-the-app-programs-and-the-time-program-state) | Protocol / State | Decode app programs (`3/226`, `3/231`, `2/224`) & time-program state (`41106`) | `S`–`M` | Low | ex `TODO-8`; waits for `H-13` / `HW-13` |
| [`TD-12`](#td-12--home-assistant-20271-compatibility-review-frontend-state-model--skeleton-overlay) | HA Core / Frontend | Home Assistant `2027.1` review (`set hass()` state model, `ha-skeleton-overlay`, API deprecations) | `S`–`M` | Low–Medium | kraut-control `TD-40` counterpart |
| [`TD-16`](#td-16--intensive-ventilation-cannot-be-switched-off-quick-modes-have-no-effect) | Protocol / Writes | **Bug:** intensive cannot be switched off ("expected off, unit reports on"); `Low` shown as active but the unit keeps running at 80 m³/h | `S` + `M` | Medium | user report 2026-12-28; **did not occur in `v6.0.2`** (regression window `v6.0.2..main`); `HW-13` suspected |
| [`TD-17`](#td-17--side-by-side-functional-review-against-the-official-meltem-app) | Review / Protocol | Side-by-side functional review against the official Meltem app (every app function ↔ registers ↔ HA state ↔ cards) | `M` | Low–Medium | user proposal 2026-12-28; feeds `TD-16`, `TD-07`/`TD-11`, `HW-13` |
| [`TD-18`](#td-18--cross-repo-alignment-with-kraut-control-analysis-plan) | Cross-repo / Quality | Deep cross-repo alignment analysis with kraut-control (recent changes, code, tools, CI, tests, docs): bring both to the same high standard | `M` (analysis) + `L` (follow-ups) | Low (analysis) | user request 2026-12-28; plan only, not started; kraut-control `TD-47` |
| [`TD-20`](#td-20--flaky-mbap-recovery-test-under-parallel-runs) | Tests / CI | Flaky `test_mbap_bridge_single_client_recovers_when_gateway_idle_wait_times_out`: fails under parallel `make check-changed`, passes alone | `S` | Low | seen during PR #106 |
| [`TD-21`](#td-21--end-to-end-control-sequence-tests-against-the-mock-gateway) | Tests / Writes | End-to-end control-sequence tests against the mock gateway (intensive on → off → `Low`, off → preset, cross-vent start/stop) asserting register sequence and final state | `M` | Low | lesson from `TD-16`; complements its decode tests |
| [`TD-22`](#td-22--mandatory-hardware-smoke-checklist-before-every-release) | Release / Process | Mandatory short hardware smoke checklist on a live gateway before **every** release, not only for Modbus changes | `S` | Low | lesson from `TD-16`; extends `RELEASING.md` §3 |
| [`TD-24`](#td-24--scheduled-ci-against-home-assistant-beta-and-dev) | CI / HA Core | Scheduled CI run against Home Assistant beta/dev (allowed to fail, opens an issue) | `S`–`M` | Low | both repos pin exactly `homeassistant==2026.12.3`; kraut-control `TD-53` |
| [`TD-25`](#td-25--security-review-of-the-httpwebsocket-and-rendering-surface) | Security | Security review of WebSocket commands, panel, frontend rendering, and diagnostics redaction | `S`–`M` | Low (review) | kraut-control `TD-54` |
| [`TD-27`](#td-27--recorder-and-database-footprint-review) | Runtime / Recorder | Measure the recorder/database footprint (rows per day for a 6-unit install) and tune entity defaults and recorder exclusions | `S` | Low | proposal 2026-12-28; kraut-control `TD-57` |
| [`TD-28`](#td-28--scheduled-link-check-for-docs-and-reference-sources) | Docs / CI | Scheduled link check for user docs and the manufacturer sources in `reference/` | `S` | Low | proposal 2026-12-28; kraut-control `TD-56` |
| [`TD-29`](#td-29--skip-unconditional-polling-of-disabled-by-default-diagnostic-and-operating-hours-entities) | Runtime / Polling | Skip polling 7 disabled-by-default room diagnostic & operating-hours entities when disabled in the entity registry | `S`–`M` | Low–Medium | verified 2026-12-28 (`polling.py:72-95`; ~30 bridge-local req/min on 6 units + 2 hourly req/unit) |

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

- **Priority:** low · **Effort:** `S`–`M` · **Risk:** Low · **Status:** open, waits for [H-13](LIVE_GATEWAY_TESTS.md#h-13--override-and-program-status) *(formerly `TODO-8`)*
- **Evidence:** `custom_components/meltem_ventilation/mode_codec.py`, `device/components.py`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`

Finding:

- The Meltem app starts its interval and temperature programs with `41120`
  arrays beginning `[3, 231]` and `[2, 224]`, and shows night ventilation,
  interval and temperature program as active when `41100/41101` read `3/226`,
  `3/231` or `2/224` ([APK_ANALYSIS.md](APK_ANALYSIS.md#mode-buttons-and-displayed-state)).
  The integration shows the interval and night programs as manual operation
  with the measured airflow, and the temperature program as an unknown
  operating mode.
- The app reads `41106` and treats `1`, `2` and `4` as an active time program.
  Local captures showed `1` for an active program, `3` for a stored but
  inactive one and `0` without a program
  ([MELTEM.md](MELTEM.md#app-time-program-comparison-on-2026-11-03)). An
  active time program changes the mode at its switch points without any
  command from Home Assistant.

Next step:

- Once H-13 confirms the codes, decode them as read-only states with
  translations and updated snapshots.
- A "time program active" sensor needs `41106`, which lies outside the
  current `ModeStatus` block. Add it together with
  [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105)
  candidate B (block `41100..41106`, benchmarked in T-13) instead of adding a
  separate request.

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

- **Priority:** high · **Effort:** `S` (diagnosis) + `M` (fix) · **Risk:** Medium (mode decode, write path) · **Status:** open, **regression since `v6.0.2`** (user: the bug did not occur in release `6.0.2`), needs field data (user report 2026-12-28)
- **Evidence:** `custom_components/meltem_ventilation/mode_codec.py` (`_mode_status_reports_intensive()`, `CLEAR_INTENSIVE`, `preset_mode_writes()`), `modbus_client.py` (`clear_intensive()`, `_write_mode_registers()`), `write_controller.py` (`async_deactivate_intensive()`, `async_set_preset_mode()`, `_confirmed_preset_mode()`), [HW-1](HARDWARE_BACKLOG.md#hw-1--intensive-shadow-registers-survive-a-power-off-write), [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105), [HW-14](HARDWARE_BACKLOG.md#hw-14--detecting-a-silent-unit-through-40101)

Finding:

- User report: switching intensive off shows **"abweichende Rückmeldung" –
  "erwartet: aus, Gerät meldet: ein"**, and intensive keeps running. Clicking
  **Niedrig** afterwards shows `Niedrig` as active, but the fan keeps running
  at **80 m³/h** (the configured intensive airflow on the user's units).
- **Code path (static analysis):** "intensive off" writes only
  `41123=0`, `41124=0` + APPLY (`41132`). A quick mode writes
  `41123=0`, `41124=0`, `41120=3`, `41121=<code>` + APPLY. Both clear the
  intensive shadow registers. In W-8 Run C (slave `4`, software `2326`)
  exactly this clear ended an override **started over Modbus** within 15 s.
  The mismatch message is therefore honest: the readback still reports
  `41100..41101 = 0/0` after the write.
- **Regression since `v6.0.2` (user addendum 2026-12-28):** the bug **did not
  occur in release `6.0.2`**. The window `v6.0.2..main` has about 80 commits,
  including the post-`v6.0.2` backend hardening (`#33`), the full codebase
  audit that extracted `write_controller.py` from the coordinator (`#81`), the
  intensive fixes `#99`/`#101`, and all custom dashboard cards (`#27` ff.;
  `6.0.2` had no cards, so it was operated through the entities).
  A static comparison with `v6.0.2` found the register-level write path
  **equivalent**: `clear_intensive()` (`41123=0`, `41124=0` + APPLY),
  `preset_mode_writes()` (always with `CLEAR_INTENSIVE`), the decode
  `_mode_status_reports_intensive()` (`0/0` or `3/227`), the mode register
  addresses, and the intensive switch (`async_turn_off` →
  `async_deactivate_intensive`). The cause is therefore more likely in
  confirmation/overlay/runtime state, transport/write ordering, the new card
  paths, or a changed configuration (e.g. an external input enabled through
  the new unit settings card).
- **Related to the recently fixed issue #98 (`#99`/`#101`)?** Not the same
  symptom: #98 was the opposite case (registers *not* cleared after the
  override ran out, so the next APPLY restarted it). Static analysis shows
  `#99`/`#101` change neither `clear_intensive()` nor `preset_mode_writes()`,
  but given the regression window they stay **suspects** until a bisect rules
  them out (same mechanism family: `41123/41124` + APPLY latch).
- **Hypotheses (in order of likelihood):**
  1. **The override is not an intensive started via `41123/41124`**
     (documented `HW-13` hypothesis; the decode is unchanged since `v6.0.2`,
     so this would only explain the symptom together with a changed
     configuration such as a newly enabled external input): `_mode_status_reports_intensive()`
     treats **any** `41100..41101 = 0/0` as intensive. In the app's model,
     `0` in `41100` only means "a temporary override is active" (source in
     `41103..41105`). An override from the **external 230 V input** (e.g.
     bathroom light, override level in `42007`), the **keypad**, or an app
     program would show up as intensive, cannot be ended by zeroing
     `41123/41124`, and keeps base-mode writes underneath the override (as in
     W-8 Run C). That matches all three symptoms.
  2. **Unit not reachable over RF (`HW-14`):** the gateway keeps answering
     with the last values (status `0/0`, `80/80 m³/h`) and acknowledges writes
     that never reach the unit. Check whether the fan is physically still
     running at 80 m³/h and look at `rf_comm_status`.
  3. **Firmware-specific:** the clear was only verified on software `2326`;
     other units run `2584`, and M-WRG-S is unverified.
- **Secondary UX defect:** during an override the room card highlights the
  freshly written base preset (`Niedrig`) as active, although the airflow
  comes from the override. `_confirmed_preset_mode()` cannot confirm the
  preset while intensive is reported, so the optimistic state is shown.
  The UI should show "Override active, `Niedrig` applies afterwards".

Next step:

1. **Control test & bisect (`S`, needs the user):** roll the same unit back to
   `v6.0.2` (`tools/deploy_ha.py` deploy/rollback) and repeat "intensive on →
   off" and "intensive on → `Low`". If `6.0.2` works, it is a code regression,
   so run `git bisect` over `v6.0.2..main` (about 7 steps; check `#99`/`#101`,
   `#81`, and `#33` first). If `6.0.2` fails too, the cause is device state or
   configuration (continue with step 2).
2. **Diagnosis (`S`, needs the user):** Which unit/slave and profile? How
   was intensive started (room card, house card, app, keypad)? Is an external
   input wired or enabled in the unit settings? Does the override end by itself
   after the run-on time or when the contact opens? Which integration version
   is deployed? While the state lasts, read `41100..41106`, `41123..41125`,
   `41020..41021`, and `40101` read-only (`tools/raw_requests.py` /
   `tools/watch_register_changes.py`) and enable HA debug logs for
   `custom_components.meltem_ventilation`. Record the result in `HW-13` as a
   field report.
3. **Fix (`M`, after the diagnosis):** implement `HW-13` candidate B/C: read
   `41103..41105` with the status map (block `41100..41106` per T-13
   benchmark; also enables `TD-11`), report intensive only for
   `41103/41104 = 3/227`, and any other override as its own read-only state
   (e.g. "external control active") instead of intensive. While a foreign
   override is active, mark the intensive switch as not applicable and say so
   honestly: "This override cannot be ended over Modbus" instead of a generic
   mismatch.
4. **UX:** while an override is active, do not highlight the base preset as
   active; show it as "applies after the override" (applies to the room card,
   house card, and the `select` entity).
5. Regression tests for: decoding `0/0` with `41103..41105 = 0/0/0` vs.
   `3/227/0` vs. another code, the deactivate mismatch message, and the preset
   display during an override.

### TD-17 — Side-by-side functional review against the official Meltem app

- **Priority:** medium–high · **Effort:** `M` (prep `S`, 1–2 sessions of 2–3 h with the user, evaluation `S`–`M`) · **Risk:** Low–Medium (writes on real units via the app and HA) · **Status:** open, proposal (user idea 2026-12-28)
- **Evidence:** [LIVE_GATEWAY_TESTS.md](LIVE_GATEWAY_TESTS.md) (safety rules, `H-4`–`H-7`, `H-11`–`H-14`, `W-9`), [APK_ANALYSIS.md](APK_ANALYSIS.md), [APP_CATALOG.md](APP_CATALOG.md), [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md), [MELTEM.md](MELTEM.md) (app tests of 2026-11-03), `tools/watch_register_changes.py`, `tools/capture_setting_family.py`, `TD-07`, `TD-11`, `TD-16`, [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105)

Finding:

- User proposal: open the official app on the computer, go through **every
  app function** and check side by side whether the integration shows and
  does the same. Goals: functional verification, bug analysis, edge cases
  not thought of yet.
- **Practical limit:** the assistant has no tool to operate a native
  (iOS/Android/macOS) app; the browser tool only covers web pages. Clicking
  via coordinate-based AppleScript automation would need accessibility
  permissions and would be fragile. Workable division of labor: **the user
  operates the app** (and reports or sends screenshots), the assistant
  provides the checklist, watches registers and HA states, evaluates, and
  records the results.
- **Exclusive serial port:** HA holds the gateway's USB/RS-485 port, and the
  tools in `tools/` cannot run at the same time. So run two passes per
  function: (A) HA running → compare entities and cards with the app (HA
  history/logbook, diagnostics download with `mode_status_raw`); (B) HA
  stopped → the read-only watcher captures the registers the app action
  changes. With an RTU-over-TCP bridge, both could run in parallel.
- Earlier app tests (2026-11-03) covered only selected functions (BOOST,
  quick modes, `41113`, settings page `40901`, time program). A systematic
  matrix has never been done.

Proposed matrix (app action → registers → HA entity state → card display,
plus the reverse direction HA → app display):

1. **Modes:** standby, `LOW`/`MED`/`HIGH`, manual value, unbalanced/one-sided,
   humidity/CO2/automatic (sensor units).
2. **Intensive/BOOST:** start and stop from the app, start from the keypad
   (`H-6`), let it run out (`W-9`), external input if wired. This directly
   answers `TD-16`/`HW-13` (which override source produces `0/0`, what does
   `41103..41105` show, what ends it).
3. **App programs:** time, interval, and temperature programs (`TD-11`,
   `41106`, `H-13`).
4. **Settings:** `LOW`/`MED`/`HIGH` airflows, intensive airflow/duration,
   humidity/CO2 curves, external input, buzzer, filter days, and **filter
   reset** (if the app can reset the filter, look for an undocumented Modbus
   path). Persistent settings only as A-B-A with restore (`H-7`/`H-12`
   protocol).
5. **Parallel use:** an app change while an HA write is pending or under an HA
   optimistic overlay (supersede, false mismatch, stale card state).
6. **Link failure:** unit off at the mains / RF loss (`H-1`, `HW-14`): what do
   the app and HA show?
7. **Feature gaps:** everything the app can do and the integration cannot (and
   the other way round) goes as a gap list into `IDEAS.md`.

Guardrails: the safety rules of `LIVE_GATEWAY_TESTS.md` apply (released test
unit, write pacing, abort criteria, snapshot/restore). **Never open the app's
gateway setup/pairing pages**, since they write the gateway credential and
cloud binding (`41030..41098` on slave `1`). Verify every app action
physically (fan noise, keypad LEDs) and note the cloud latency of the app.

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

1. Prepare the checklist as an `H-15` test entry in `LIVE_GATEWAY_TESTS.md`
   (columns: app action, expected registers, HA entity, card, result, notes)
   and choose the released unit.
2. Session 1 (priority): items 1, 2, and 5 (also covers `TD-16`). Session 2:
   items 3, 4, and 6.
3. Record the results under `docs/dev/measurements/<date>/` and in `MELTEM.md`,
   turn findings into `TD`/`UX`/`HW` entries, and record parity gaps in
   `IDEAS.md`.

### TD-18 — Cross-repo alignment with kraut-control (analysis plan)

- **Priority:** medium–high · **Effort:** `M` for the analysis (about 1 day of agent time + 1 review with the user), `L` for the follow-ups · **Risk:** Low (the analysis is read-only) · **Status:** open, **plan only, not started** (user request 2026-12-28; counterpart: kraut-control `TD-47`)
- **Evidence:** both repos (`custom_components/`, `frontend/`, `tests/`, `frontend/tests/`, `tools/`, `Makefile`, `.github/workflows/`, `pyproject.toml`, `package.json`, `biome.json`, `docs/dev/`, `AGENTS.md`); earlier one-way alignments meltem-ha `#23`, `#64`, `#71` (kraut-control → meltem-ha); meltem-ha audit `#81`; kraut-control audit branch `refactor/full-codebase-audit` (Phases 1–8, **not merged into `main` yet**)

Finding:

- User request: both repos were refactored and improved several times, but
  mostly independently. Since the integrations are partly similar, many
  learnings from one project very likely apply to the other but have not been
  transferred. Goal: **both on the same high quality standard, tools working
  alike.** Do a deep analysis of all recent changes, compare the code in
  general, and find out what can be improved.
- Size (2026-12-28, rough): meltem-ha about 22k lines of Python, 38k TS,
  114k lines of tests, 278 commits (243 since 2026-10-01); kraut-control about
  70k Python, 76k TS, 139k lines of tests, 202 commits. Same top-level layout
  (Makefile targets, `tools/deploy_ha.py`, `ship_pr.py`, `check_changed.py`,
  `sync_translations.py`, `generate_ws_types.py`, `capture_screenshots.py`,
  `ci.yml`/`codeql.yml`/`release.yml`), but each repo has tools the other lacks
  (meltem-ha: `release_helpers.py`, `ci_helpers.py`, `_atomic_io.py`,
  `screenshots-debug`; kraut-control: `simulate_climate.py`, export-schema and
  SVG generators, `ADRS.md`, backlog `archive/`).
- Earlier alignments went only kraut-control → meltem-ha. Meltem-ha's later
  audit (`#81`), test splits (`#102`/`#103`/`#105`), and tool hardening have
  not flowed back.
- Domain differences must be respected: meltem-ha is a Modbus device
  integration (gateway safety, polling, write confirmation), kraut-control a
  controller (pure `engine/`, `P0`–`P4`, multiple entries, irrigation). Every
  finding needs a transferability verdict.

Analysis plan (parallel, read-only subagents):

1. **Phase 0 — Baseline (lead agent, `S`):** pin both `origin/main` SHAs.
   Decide how to treat kraut-control's unmerged audit branch
   (recommendation: merge it first or analyze it as the kraut-control
   baseline, otherwise findings duplicate work already done). Build a change
   inventory since the last alignment (`#71`) from the Conventional Commit
   scopes, list existing cross-repo mentions in both backlogs, and fix the
   output schema for all agents.
2. **Phase 1 — Dimension analysis (parallel, one research agent per
   dimension, each looks at both repos):**
   1. Developer tooling: Makefile targets, hooks, `tools/*`, `pyproject.toml`,
      `package.json`, ruff/mypy/biome configs, deploy/ship scripts.
   2. CI/CD & release: workflows, release helpers, versioning, changelog and
      release checklist, dependency pinning/overrides, CodeQL, hassfest/HACS.
   3. HA backend architecture: config entries/subentries/flows, coordinator,
      entity base classes, services, repairs, diagnostics, storage/migration,
      translations, quality-scale docs.
   4. Python code quality: typing strictness, error handling, logging,
      hygiene tests, constants, module size, dead code.
   5. Python tests: structure, fixtures, snapshots, speed, coverage gaps,
      simulation/mock tools.
   6. Frontend architecture: base card, controllers, lazy loading, WS
      contract and type generation, i18n generation, errors/toasts, registry,
      build pipeline.
   7. Frontend primitives & style guide: `tokens.ts`, chrome helpers,
      `UI_STYLE_GUIDE.md` section by section (align kraut-control `#53` with
      the shipped Material 3 tokens and primitives in
      [plans/ui-redesign-material3.md](plans/ui-redesign-material3.md)).
   8. Frontend tests: Vitest, browser tests, CSS parity, contrast/a11y tests,
      helpers.
   9. Docs & process: README, user docs, `DEVELOPER.md`, `AGENTS.md`, backlog
      formats (remove-on-ship vs. `archive/`, ADRs), plans.
   10. **Learnings miners (2 agents, one per direction):** go through the
       `fix`/`refactor` commits of one repo since `#71` and check whether the
       other repo has the same bug class or lacks the improvement (e.g. race
       guards, restart state, tooltip stacking, test splits).
   11. Security & robustness: WS admin checks, input validation, secrets,
       `SECURITY.md`, dependency advisories.
3. **Output schema per finding:** dimension, title, state in meltem-ha, state
   in kraut-control, better variant, direction (`M→K`, `K→M`, both to a new
   standard), transferability (yes/partly/no + reason), benefit, effort, risk,
   evidence (paths, commits). No edits, no commits.
4. **Phase 2 — Verification (parallel verifier agents):** re-check the
   evidence of every finding rated medium or higher, drop false positives,
   merge duplicates across dimensions.
5. **Phase 3 — Consolidation (lead agent):** one alignment matrix, prioritized;
   review with the user; then create `TD` entries in both repos with
   cross-references. Also evaluate whether shared tooling (shared dev package,
   template, or a drift-check script) beats copy-sync for tools that should
   stay identical.
6. **Phase 4 (separate, later):** implement per item on feature branches.

Guardrails: read-only; exclude generated and vendored code (`bundle/`,
`generated/`, `node_modules/`, `tmp/`, `uv.lock`, `package-lock.json`); fixed
baseline SHAs; time-box per agent; findings must carry evidence. Suitable for
a `run_workflow` fan-out (Phase 1 parallel → Phase 2 verification →
consolidation).

Note (2026-12-28, shared developer tooling):

- One explicit expected outcome of Phase 3 is a decision on **maintaining the
  developer tooling jointly** instead of drifting copies. Candidates:
  `tools/check_changed` (`make check-changed`), the code-hygiene tests,
  screenshot capture (`tools/capture_screenshots.py`), release and changelog
  scripts, markdownlint/docs-lint configuration, and the shared CI building
  blocks (including the scheduled HA beta/dev run, `TD-24`).
- Options to compare: a shared dev package (e.g. a small Python package or Git
  submodule), a repository template (e.g. Copier) with periodic updates, or a
  drift-check script that flags diverging copies in CI.
- Also consider the other mirrored cross-repo items as alignment inputs:
  kraut-control `TD-50` (visual regression, already shipped in meltem-ha),
  `TD-25`/`TD-54` (security), kraut-control `TD-55` (WCAG 2.2 AA accessibility
  suite, already shipped in meltem-ha), and `IDEAS.md #26`/`#62` (shared design
  tokens and primitives).

Next step:

- Decide on the kraut-control audit branch (merge first or include), then
  start Phase 0/1.

### TD-20 — Flaky MBAP recovery test under parallel runs

- **Priority:** medium · **Effort:** `S` · **Risk:** Low · **Status:** open (observed 2026-12-28 during PR #106)
- **Evidence:** `tests/components/meltem_ventilation/test_mock_gateway.py`
  (`test_mbap_bridge_single_client_recovers_when_gateway_idle_wait_times_out`),
  `make check-changed` (parallel pytest)

Finding:

- The test failed once during a parallel `make check-changed` run on a
  docs-only change and passed when run alone. The name suggests a timing
  dependency (idle-wait timeout of the single-client MBAP bridge), which is
  sensitive to CPU contention from parallel workers.
- Assessment (score `B+`): small effort, real value. Flaky tests erode trust
  in CI, cause needless re-runs, and can hide real regressions in exactly the
  transport code they are meant to protect.

Proposal:

1. Reproduce with repeated parallel runs (e.g. `pytest -n auto --count=50`
   or a loop) and capture the failing assertion.
2. Replace wall-clock waits with deterministic synchronization (events,
   injected clock, or explicit readiness signals of the mock bridge) instead
   of only widening timeouts.
3. If a quick fix is not possible, mark the test `serial` or isolate it with a
   documented reason, never silently skip it.

### TD-21 — End-to-end control-sequence tests against the mock gateway

- **Priority:** high (together with the `TD-16` fix) · **Effort:** `M` · **Risk:** Low (tests only) · **Status:** open (proposal 2026-12-28)
- **Evidence:** `TD-16`, `tools/mock_gateway` / `MOCK_GATEWAY.md`,
  `write_controller.py`, `mode_codec.py`, `write_confirmation.py`,
  `tests/components/meltem_ventilation/test_mock_gateway.py`

Finding:

- `TD-16` is a regression since `v6.0.2` that no test caught, even though the
  write path itself is statically equivalent. Existing tests mostly cover
  single writes and decoding in isolation, not **sequences of user actions**
  with the resulting register writes, readback, and the HA state shown
  afterwards.
- Assessment (score `A-`): high value, low risk. It turns the user-visible
  control flows into executable specifications and protects the most
  sensitive area (writes over the 868 MHz radio link) against the next
  refactoring.

Proposal:

1. Scenario tests that drive the real coordinator and services against the
   mock gateway: intensive on → off → `Low`; off → preset; preset → custom
   airflow (balanced and unbalanced); cross-ventilation start → stop; mode
   change while a previous write is still unconfirmed.
2. Assert (a) the exact register write sequence including `APPLY`, (b) the
   readback/confirmation result, and (c) the final entity state (no stale
   "deviating feedback" warning).
3. Let the mock gateway emulate the known device quirks (`HW-1`, `HW-8`,
   `HW-13` override status) so the scenarios also cover the suspected
   `TD-16` path.
4. Write the `TD-16` reproduction as the first scenario (red), then fix.

### TD-22 — Mandatory hardware smoke checklist before every release

- **Priority:** medium · **Effort:** `S` · **Risk:** Low · **Status:** open (proposal 2026-12-28)
- **Evidence:** `docs/dev/RELEASING.md` §3 "Live-gateway & hardware sanity
  expectations", `docs/dev/LIVE_GATEWAY_TESTS.md`, `TD-16`

Finding:

- `RELEASING.md` currently requires live-gateway validation only when Modbus,
  register, transport, polling, or write-sequence files changed; frontend,
  dashboard, and refactoring releases rely on `make check-full` plus an
  optional mock smoke check. About 80 commits after `v6.0.2` (cards,
  coordinator, audit refactorings) produced `TD-16` without touching the write
  sequence itself, so the file-based rule did not trigger a live check.
- Assessment (score `B+`): cheap insurance; ten minutes on real hardware
  before a tag catches regressions that only show up end-to-end.

Proposal:

1. Add a short, mandatory checklist to `RELEASING.md` for **every** release
   (about 10 minutes on a live gateway via `make deploy`): each quick mode
   on one unit, intensive on/off, custom airflow balanced/unbalanced, all
   off/on from the house card, start/stop cross-ventilation, no "deviating
   feedback" warnings, no new errors in `ha core logs`.
2. Record the result (date, version, firmware, pass/fail) in the release PR
   description.
3. Keep the deeper phases in `LIVE_GATEWAY_TESTS.md` for Modbus changes as
   today. Once `TD-21` exists, the checklist can shrink to what the mock
   cannot reproduce (radio timing, real firmware behavior).

### TD-24 — Scheduled CI against Home Assistant beta and dev

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low · **Status:** open (cross-repo proposal 2026-12-28; counterpart: kraut-control `TD-53`)
- **Evidence:** `pyproject.toml` (`homeassistant==2026.12.3`, matching
  `pytest-homeassistant` tag), `.github/workflows/ci.yml` (no `schedule`
  trigger), `TD-12`

Finding:

- CI tests exactly one pinned Home Assistant version and only runs on pushes
  and PRs. Breaking changes in HA (APIs, frontend contracts, deprecations
  turned into errors) are only noticed after an HA release, as with the
  reactive `TD-12` review.
- Assessment (score `B+`): small effort; a few weeks of early warning per HA
  release, and the same job can be shared with kraut-control.

Proposal:

1. A scheduled workflow (e.g. nightly or weekly) that installs the current HA
   beta (and optionally `dev`) with the matching `pytest-homeassistant`,
   then runs pytest, hassfest, and the frontend browser tests.
2. The job may fail without blocking `main`; on failure it opens or updates
   one tracking issue with the log excerpt.
3. Keep the pinned version for normal CI; bump it deliberately after a green
   beta run.

Risks/costs: beta dependency resolution can break for unrelated reasons
(noise); limit to one issue per HA version.

### TD-25 — Security review of the HTTP/WebSocket and rendering surface

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low (review only) · **Status:** open (cross-repo proposal 2026-12-28; counterpart: kraut-control `TD-54`)
- **Evidence:** `frontend/ws_api.py`, `frontend/subscriptions.py`,
  `frontend/panel.py` (panel registered with `require_admin=False`),
  `diagnostics.py`, `frontend/schemas.py`, `frontend/src/`

Finding:

- The integration exposes custom WebSocket commands and subscriptions that
  read state and trigger Modbus writes, a sidebar panel available to
  non-admin users, and diagnostics downloads. There has been no dedicated
  security pass over who may call what and what leaves the system.
- Assessment (score `B`): low effort; a write path to physical devices and
  the diagnostics output are worth one explicit review.

Proposal:

1. Inventory all WebSocket commands and services: read vs. write, admin vs.
   non-admin, input validation (schemas, ranges, unit IDs), and rate limits
   against write bursts on the radio link.
2. Decide and document the intended permission model (e.g. non-admin users
   may control ventilation but not change dashboard or integration settings).
3. Check frontend rendering for unescaped user-controlled strings (room
   names, entity names) and confirm no raw HTML rendering is used.
4. Verify diagnostics redaction (serial paths, host names, gateway data; never
   the cloud range `41030..41098`).
5. Record findings as `TD` items; add regression tests for any fix.

### TD-27 — Recorder and database footprint review

- **Priority:** medium · **Effort:** `S` · **Risk:** Low · **Status:** open (proposal 2026-12-28; counterpart: kraut-control `TD-57`)
- **Evidence:** `sensor.py`, `binary_sensor.py`, `thermal_energy.py`,
  `cumulative_diagnostics.py` (entity descriptions, `entity_registry_enabled_default`,
  `_unrecorded_attributes`), `polling.py` (refresh intervals),
  `docs/dev/DEVELOPER.md` (recorder notes)

Finding:

- Each unit creates many entities (airflows, temperatures, humidity/CO2/VOC
  on sensor units, levels, modes, diagnostics), and airflow values refresh
  frequently. Some attributes are already excluded from the recorder and
  some entities are disabled by default, but nobody has measured how much
  the Home Assistant database grows per day on a typical installation.
- On SD-card or small-SSD systems (Raspberry Pi), high-frequency state
  changes inflate the database, slow down history graphs, and wear storage.
- Assessment (score `B`): small effort, prevents a slow-burning problem that
  users usually blame on the integration only much later.

Proposal:

1. Measure on a 6-unit installation (live or mock gateway with realistic
   timing): state changes and attribute writes per entity per day, database
   growth per day.
2. Review per entity: needed in history? Right `state_class` for long-term
   statistics? Suitable default (disabled for diagnostics)? Suppress no-op
   updates and jitter (e.g. rounding, only write on real change).
3. Document recommended `recorder` exclusions and the expected footprint in
   the user docs.
4. Add a regression check (test) for the number of recorded attributes and
   default-enabled entities per unit profile.

### TD-28 — Scheduled link check for docs and reference sources

- **Priority:** low · **Effort:** `S` · **Risk:** Low · **Status:** open (proposal 2026-12-28; counterpart: kraut-control `TD-56`)
- **Evidence:** `docs/dev/reference/` (about 40 external links to Meltem
  manuals, datasheets, and product pages), `docs/`, `README.md`,
  `.github/workflows/` (no link check)

Finding:

- The manufacturer facts in `reference/` cite external PDFs and product
  pages by URL. Manufacturer sites reorganize regularly, so sources rot
  silently and the traceability of documented facts (filter intervals,
  parameters, register semantics) degrades.
- Assessment (score `B-`): small effort, protects the reference base that
  `#17`, `#18`, and `TD-17` build on.

Proposal:

1. Scheduled link check (e.g. `lychee`) over `docs/` and `README.md`, opening
   or updating one tracking issue on failures; no hard gate on `main`.
2. For important manufacturer PDFs, note the retrieval date and document
   version next to the link (already partly done in `reference/README.md`),
   so a moved file can be re-found.
3. Share the workflow with kraut-control (`TD-56`) or fold it into the
   scheduled CI of `TD-24`.

Risks/costs: false positives from bot protection or rate limits (allowlist,
retries, cache).

### TD-29 — Skip unconditional polling of disabled-by-default diagnostic and operating-hours entities

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low–Medium (scheduler & diagnostic availability) · **Status:** open (verified 2026-12-28 during feature inventory)
- **Evidence:** `custom_components/meltem_ventilation/polling.py` (`JOB_GROUPS`, lines `72–95`), `custom_components/meltem_ventilation/const.py` (`READ_GROUP_ENTITY_KEYS`, `OPTIONAL_DIAGNOSTIC_READ_GROUPS`, `STATUS_REFRESH_SECONDS`, `OPERATING_HOURS_REFRESH_SECONDS`), `custom_components/meltem_ventilation/modbus_client.py` (`_BRIDGE_RF_COMPONENTS`, `operating_hours`, `fan_motor_hours`), `custom_components/meltem_ventilation/sensor.py`, `custom_components/meltem_ventilation/binary_sensor.py`

Finding:

- Seven room diagnostic and operating-hours entities are disabled by default in
  Home Assistant (`entity_registry_enabled_default=False`), yet `JOB_GROUPS` in
  `polling.py:72–95` still schedules and executes their Modbus read groups
  unconditionally for every configured unit:
  - `rf_comm_status` (polled every `60 s` in the `status` group)
  - `device_fault`, `value_error_status`, `rf_last_seen_age_seconds`, and
    `rf_signal_strength` (polled every `60 s` in the `rf` group — 4
    bridge-local requests/min per unit; together with `rf_comm_status`, ~30
    bridge-local requests/min on a 6-unit installation)
  - `operating_hours` and `fan_motor_hours` (polled every `3600 s` in the
    `hours` group — 2 hourly requests/unit)
- Although gateway-local RF registers do not consume 868.3 MHz radio airtime,
  they still share the serialized Modbus gateway lock and
  `max_requests_per_second` token bucket (`HW-2`, `HW-6`), slowing startup
  (`TD-05`) and competing with airflow polls and user commands even when all 7
  entities remain disabled.
- Note that the `status` group also carries enabled entities (`error_status`,
  `frost_protection_active`) and `hours` carries firmware reads; gating must
  skip only disabled individual components or jobs whose entities are all
  disabled, while preserving `TestRequestShapes` register ranges and opt-in
  payload semantics in `system_health` and `filter_maintenance`.

Proposal:

1. Check the Home Assistant entity registry before scheduling optional
   diagnostic/hours jobs or adding individual optional components in
   `modbus_client.py` (mirroring how the 230 V external-input entities are
   already gated).
2. Trigger a targeted refresh when a user enables one of these entities in the
   UI via the existing entity-registry listener, and stop polling it again if
   later disabled.
3. Add coordinator/scheduler unit tests covering disabled vs. enabled
   transitions and verify zero regressions in `TestRequestShapes` and
   `system_health` / `filter_maintenance` card payloads.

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
