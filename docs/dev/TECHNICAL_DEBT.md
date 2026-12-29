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

1. **Bug, high (`S` diagnosis, `M` fix):** `TD-16` (intensive cannot be
   switched off; `Low` does not take effect while the unit keeps running at
   80 m³/h; regression since `v6.0.2`). Run the prepared
   [H-15 Session 1](LIVE_GATEWAY_TESTS.md#h-15--side-by-side-app-parity-review-and-intensive-override-diagnosis)
   `v6.0.2` control test/bisect and read-only capture, then add the exact
   live-captured reproduction to `test_control_sequences.py` and fix.
2. **App parity review (`M`, needs the user):** `TD-17` (side-by-side
   feature check against the official Meltem app; `H-15` checklist is ready in
   `LIVE_GATEWAY_TESTS.md`, best run together with the `TD-16` diagnosis).
3. **Cross-repo alignment execution (5 gated, conflict-free waves):**
   [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md)
   captures the verified `meltem-ha` ↔ `kraut-control` alignment analysis
   (retiring `TD-18`) and splits follow-up work into 18 disjoint work packages
   across 5 waves: **Wave 1 (`TD-30`–`TD-34` Step 1, `TD-45`, immediate
   bugs/security/CI)**, **Wave 2 (`TD-35`, `TD-38`, strict static & frontend
   gates first)**, **Wave 3 (`TD-36`, `TD-37`, `TD-40`, `TD-46`, canonical
   tooling/coverage/Popover tooltips)**, **Wave 4 (`TD-34` Step 2, `TD-39`,
   `TD-41`, `TD-47`, frontend resilience/docs/ADRs/Linux baselines)**, and
   **Wave 5 (`TD-42`–`TD-44`, optional deeper architecture & drift check —
   gated on fixing `TD-16` first)**.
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
| [`TD-07`](#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status) | Protocol / RE | Reverse-engineering status for gateway & unit settings (schedules etc.) | `L` | Medium | ex `TODO-32`; see `SETTING_RE_BACKLOG.md` |
| [`TD-09`](#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx) | Protocol / RE | Shortcut configuration in shadow ranges `511xx` / `520xx` | `S` | Low | ex `TODO-1`; RE interest only |
| [`TD-10`](#td-10--decode-product_id) | Protocol / Discovery | Verify `116819` / decode unknown `40002 PRODUCT_ID` values | `S` | Low | ex `TODO-2`; needs `M-WRG-S` hardware data |
| [`TD-11`](#td-11--name-the-app-programs-and-the-time-program-state) | Protocol / State | Decode app programs (`3/226`, `3/231`, `2/224`) & time-program state (`41106`) | `S`–`M` | Low | ex `TODO-8`; waits for `H-13` / `HW-13` |
| [`TD-12`](#td-12--home-assistant-20271-compatibility-review-frontend-state-model--skeleton-overlay) | HA Core / Frontend | Home Assistant `2027.1` review (`set hass()` state model, `ha-skeleton-overlay`, API deprecations) | `S`–`M` | Low–Medium | kraut-control `TD-40` counterpart |
| [`TD-16`](#td-16--intensive-ventilation-cannot-be-switched-off-quick-modes-have-no-effect) | Protocol / Writes | **Bug:** intensive cannot be switched off ("expected off, unit reports on"); `Low` shown as active but the unit keeps running at 80 m³/h | `S` + `M` | Medium | user report 2026-12-28; **did not occur in `v6.0.2`** (regression window `v6.0.2..main`); `HW-13` suspected |
| [`TD-17`](#td-17--side-by-side-functional-review-against-the-official-meltem-app) | Review / Protocol | Side-by-side functional review against the official Meltem app (every app function ↔ registers ↔ HA state ↔ cards) | `M` | Low–Medium | user proposal 2026-12-28; feeds `TD-16`, `TD-07`/`TD-11`, `HW-13` |
| [`TD-30`](#td-30--include-blueprints-in-release-zips-and-port-release-gate-hardening) | Release / CI | **Bug:** include PR `#126` `blueprints/` in release ZIPs, `_HA_META_RE`, & YAML checks + release-gate & `ci_helpers` hardening | `S` | Low | Alignment Wave 1 (`WP-1A`) |
| [`TD-31`](#td-31--harden-dependabot-supply-chain-config-and-remediate-open-uvlock-advisories) | Security / Deps | Add 7-day Dependabot cooldown/commit-prefixes/action-grouping; remediate `pillow` override & audit-dismiss `meteorjson`-mitigated `orjson` alerts | `S` | Low–Medium | Alignment Wave 1 (`WP-1B`) |
| [`TD-32`](#td-32--harden-core-lifecycle-hardware-safe-teardown-diagnostics-and-test-config_dir-isolation) | Backend / Lifecycle | Add `coordinator._unloading` (protecting `self_test` restore!), cycle-safe `diagnostics.py`, partial-platform cleanup, minor downgrade & UUID guards, `hass_config_dir` isolation | `M` | Medium | Alignment Wave 1 (`WP-1C1`) |
| [`TD-33`](#td-33--centralize-forced-colors-and-form-styles-for-m3-primitives-and-harden-screenshot-runner) | Frontend / Tooling | Centralize `@media (forced-colors: active)` & form/divider styles in `tokens.ts`, update `UI_STYLE_GUIDE.md`, bind `capture_screenshots` to `127.0.0.1` + redacted logs | `S`–`M` | Low | Alignment Wave 1 (`WP-1D`) |
| [`TD-34`](#td-34--enforce-canonical-linux-chromium-visual-regression-baselines-in-ci) | CI / Frontend Tests | 2-step Linux baselines (`WP-1E1` workflow + pinned fonts + RPC check in Wave 1; `WP-1E2` 29 Linux PNGs + retire `darwin` PNGs in Wave 4) | `M` | Low | Alignment Waves 1 & 4 (`WP-1E1`/`1E2`); kraut `TD-50` |
| [`TD-35`](#td-35--tighten-ruffmypy-static-gates-add-ast-purity-tests-and-unify-coercionpy-utc-helpers) | Python Quality | Add +7 Ruff rule sets, +5 Mypy error codes, transitive AST purity tests for 18 HA-free modules, unify `coercion.py` UTC parsers, remove `test_mock_gateway` sleeps | `M` | Low | Alignment Wave 2 (`WP-2A`) |
| [`TD-36`](#td-36--harden-python-test-coverage-anti-flake-test-doubles-and-code-hygiene) | Python Tests | Close `custom_components` branch-coverage drift & raise gate (`precision=2`), remove remaining `time.monotonic`/sleep flakes, canonical `FakeWsConnection`, dashboard snapshot, unify `test_code_hygiene.py` | `M` | Low | Alignment Wave 3 (`WP-2B`) |
| [`TD-37`](#td-37--converge-tools_ha_deploy-with-blueprints-and-security-hardening) | Developer Tooling | Add `--blueprints`, hardened `.env` (`O_NOFOLLOW`/`S_IWOTH`/1 MiB), `MAX_COMPRESSION_RATIO`, redirect ANSI/Bearer scrub, random-hex backups, `http://` warning to `_ha_deploy` & `.env.example` | `M` | Medium | Alignment Wave 3 (`WP-2C1`); canonical reference |
| [`TD-38`](#td-38--tighten-frontend-toolchain-vitest-coverage-gates-and-cssbuildcontrast-tests) | Frontend Tooling | Merge Biome (fix 4 `!` hits)/`tsconfig`/`package.json`/`build.mjs`, include `index.ts` & cards in Vitest 98% gates, harden `setup.ts`, `css_parity`, `build_pipeline`, `#e5e5e5`/`::placeholder` probes | `M` | Low–Medium | Alignment Wave 2 (`WP-2D`) |
| [`TD-39`](#td-39--adopt-confirmactioncontroller-strategy-fallbacks-ux-10-error-localization-and-controller-guards) | Frontend / WS | Adopt `ConfirmActionController` & RTL tabs, localized/Jinja2-safe `strategy.ts`, `UX-10` error localization (`ws_api`/`subscriptions`/`callHaService`), `SUPPORTED_CARD_LOCALES`, hardened `toast.ts`/controllers/`lazy_wrappers` | `M`–`L` | Low–Medium | Alignment Wave 4 (`WP-3A`); kraut `UX-10` |
| [`TD-40`](#td-40--solve-inter-card-tooltip-stacking-via-top-layer-popover-api) | Frontend / UX | Replace broken Shadow-DOM `:host(:has(...))` stacking with Top-Layer Popover API (`popover="manual"`, UA reset, `--mv-tip-shift`, scroll dismiss, `happy-dom` fallback) + rich-slot/RTL clamping | `M` | Medium | Alignment Wave 3 (`WP-3B`); kraut `UX-13` |
| [`TD-41`](#td-41--add-adrsmd-plans-lifecycle-markdownlint-hardening-and-pr-blocking-link-tests) | Docs / CI Governance | Add `ADRS.md` & `plans/README.md`, retire `#114` plans + fix `IDEAS.md` links, harden `.markdownlint-cli2.jsonc`, PR-blocking link/anchor/ADR tests + `docs_only_py` CI path, `hacs.json`/`bug_report.yml` | `M` | Low | Alignment Wave 4 (`WP-3C1`) |
| [`TD-42`](#td-42--eliminate-any-in-tools-and-tighten-coordinatorclient-typing) | Python Quality | Eliminate all 72 AST `Any` in `tools/**/*.py`, remove `button.py:65` ignore, add `disabled_entities` to `CoordinatorClient.read_room` + test doubles (0 runtime `# type: ignore`) | `M` | Low | Alignment Wave 5a (`WP-4A`, gated on `TD-16`) |
| [`TD-43`](#td-43--adopt-strenum-sorted-__all__-richer-i18npy-helpers-and-optional-logbookpy) | Backend / Quality | `StrEnum` for closed domain enums (lockstep `schemas.py`), sorted `__all__`, richer `i18n.py`, optional native `logbook.py`, frontend `Object.create(null)` hygiene | `M` | Low–Medium | Alignment Wave 5b (`WP-4B`, gated on `TD-16`) |
| [`TD-44`](#td-44--decompose-coordinatorpy-package-style-and-add-cross-repo-drift-check) | Architecture / Tooling | Package-split 1,871-LOC `coordinator.py` (`coordinator/` facade preserving `conftest.py` patches) & add `tools/check_cross_repo_drift.py` | `L` | Medium | Alignment Wave 5b (`WP-4C`, gated on `TD-16`) |
| [`TD-45`](#td-45--fix-event-loop-manifest-read-ws-msg_id-leak-and-panel-listener-leaks) | Frontend Backend / WS | Warm `issue_report.py` `@lru_cache` at import, unsubscribe duplicate WS `msg_id`, tear down all 4 panel listeners + `call_soon` on stop, manifest guard, `has_js_file`, dashboard rollback | `S` | Low | Alignment Wave 1 (`WP-1C2`) |
| [`TD-46`](#td-46--converge-shared-stdlib-tooling-core-ship_pr-check_changed-codegen-_atomic_io-and-makefile) | Developer Tooling | Harden `ship_pr`, `check_changed` (single-pass `ci.yml`), `_atomic_io` (`lstat`), `_codegen`/WS-types/i18n (zero-TS-diff), `tools/__init__.py`, `Makefile` (`sync: format`, `PYTEST_WORKERS`, `coverage-tools`) | `M` | Low | Alignment Wave 3 (`WP-2C2`); canonical reference |
| [`TD-47`](#td-47--upgrade-agentsmd-and-run-documentation-freshness-audit) | Docs / Governance | Upgrade `AGENTS.md` (Repo Map, Invariants, Change Checklist, Comments) & fix `#114`–`#126` drift across `README`, `SECURITY`, `CONTROLS`, `DIAGNOSTICS`, `REMOVE_INTEGRATION`, `QUALITY_SCALE`, `FEATURE_INVENTORY` | `S` | Low | Alignment Wave 4 (`WP-3C2`) |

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

1. **Control test & bisect (`S`, needs the user):** follow
   [H-15 Step 1A](LIVE_GATEWAY_TESTS.md#step-1a--v602-control-test-and-bisect-prep)
   to roll the same unit back to `v6.0.2` (`tools/deploy_ha.py`
   deploy/rollback) and repeat "intensive on → off" and "intensive on →
   `Low`". If `6.0.2` works, it is a code regression, so run `git bisect` over
   `v6.0.2..main` (about 7 steps; check `#99`/`#101`, `#81`, and `#33` first).
   If `6.0.2` fails too, the cause is device state or configuration (continue
   with step 2).
2. **Diagnosis (`S`, needs the user):** follow
   [H-15 Step 1B](LIVE_GATEWAY_TESTS.md#step-1b--read-only-capture-while-override-is-active)
   to capture metadata, HA debug logs, diagnostics (`mode_status_raw`), and
   read-only registers (`41100..41106`, `41123..41125`, `41020..41021`,
   `40100..40101`, `42006..42009`). Record the result in `HW-13` as a field
   report.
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
5. **Regression tests:** extend the end-to-end mock-gateway suite
   (`tests/components/meltem_ventilation/test_control_sequences.py` and
   `tools/_mock_model.py`, which already provide `0/0` override status and
   external-override emulation) with the live-captured `TD-16` reproduction
   (red → green), plus unit tests for decoding `0/0` with `41103..41105 =
   0/0/0` vs. `3/227/0` vs. another code, the deactivate mismatch message, and
   the preset display during an override.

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

1. Checklist prepared as
   [H-15](LIVE_GATEWAY_TESTS.md#h-15--side-by-side-app-parity-review-and-intensive-override-diagnosis)
   in `LIVE_GATEWAY_TESTS.md`; choose the released unit in `P-4`.
2. Session 1 (priority): items 1, 2, and 5 (also covers `TD-16`). Session 2:
   items 3, 4, 6, and 7.
3. Record the results under `docs/dev/measurements/<date>/` and in `MELTEM.md`,
   turn findings into `TD`/`UX`/`HW` entries, and record parity gaps in
   `IDEAS.md`.

### TD-30 — Include `blueprints/` in release ZIPs and port release-gate hardening

- **Priority:** high · **Effort:** `S` · **Risk:** Low · **Status:** open — Alignment Wave 1 (`WP-1A`, branch `fix/release-blueprints-and-gates`)
- **Evidence:** `tools/release_helpers.py`, `tools/ci_helpers.py`, `.github/workflows/release.yml`, `tools/check_changed.py` (`_HA_META_RE`), `tests/components/meltem_ventilation/test_metadata_and_translations.py`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-24`, `A-16`)

Finding & next step:

- PR `#126` added four automation blueprints under `blueprints/automation/meltem_ventilation/`, but `tools/release_helpers.py:_collect_archive_entries` packages only `custom_components/` and `REQUIRED_TOP_LEVEL_FILES`, omitting `blueprints/` from manual release ZIPs. `tools/check_changed.py:_HA_META_RE` and `test_yaml_files_have_no_duplicate_keys` also omit `blueprints/`.
- Include `blueprints/` in release archives, duplicate-YAML tests, and `_HA_META_RE` (keep `hacs.json` without `zip_release: true`), add `--git-ref <sha>` `git archive` CI mode while preserving filesystem `dry-run` and `tmp_path` tests, port `workflow_dispatch` ref guard, `gh api --paginate --slurp` + 30 s grace, strict SemVer regex, `hacs.json` name parity (updating `_make_release_repo`), `.pyd`/`.pyz`/cache excludes, and `expected_jobs` completeness in `tools/ci_helpers.py`.

### TD-31 — Harden Dependabot supply-chain config and remediate open `uv.lock` advisories

- **Priority:** high · **Effort:** `S` · **Risk:** Low–Medium · **Status:** open — Alignment Wave 1 (`WP-1B`, branch `fix/dependabot-and-uv-advisories`)
- **Evidence:** `.github/dependabot.yml`, `pyproject.toml`, `uv.lock`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-01`)

Finding & next step:

- GitHub Dependabot flags 5 open pip advisories in dev-only `uv.lock`: 4 in `orjson==3.13.0` and 1 in `pillow==13.0.0`, both hard-pinned (`==`) by `homeassistant==2026.12.3` (which neutralizes `orjson==3.13.0` at runtime via `meteorjson-orjson==0.1.0` `.pth` redirect; no patched `orjson > 3.13.0` exists on PyPI). `.github/dependabot.yml` also lacks a 7-day supply-chain cooldown, `chore(scope)` prefixes, and wildcard `github-actions` grouping.
- Port kraut-control's cooldown, commit-message, and `github-actions` grouping config (preserving Modbus ignores); test `[tool.uv] override-dependencies` (never `constraint-dependencies`) for `pillow > 13.0.0` if available; and dismiss the unpatched dev-only `orjson==3.13.0` (and `pillow` if unpatched) alerts via GitHub API with explicit audit rationale.

### TD-32 — Harden core lifecycle, hardware-safe teardown, diagnostics, and test `config_dir` isolation

- **Priority:** high · **Effort:** `M` · **Risk:** Medium · **Status:** open — Alignment Wave 1 (`WP-1C1`, branch `fix/core-lifecycle-diagnostics-and-isolation`)
- **Evidence:** `custom_components/meltem_ventilation/{__init__.py,migration.py,coordinator.py,units.py,diagnostics.py,automation.py}`, `tests/components/meltem_ventilation/conftest.py`, `.gitignore`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-20`, `A-33`, `A-08`)

Finding & next step:

- Add a dedicated `coordinator._unloading = True` (`is_unloading`) flag + cancel poll timer **before** `await self.self_test.async_shutdown()`, keeping `self._polling_stopped = True` **after** `self_test.async_shutdown()` finishes so cooperative self-test hardware baseline restoration is never aborted mid-unload.
- Check `getattr(c, "is_unloading", False) is True or getattr(c, "polling_stopped", False) is True` in `units.py:loaded_coordinator()`; skip only the live Modbus `async_discover_gateway_units()` probe on unload/shutdown in `diagnostics.py` (preserving `NOT_LOADED` unit tests) and replace `dataclasses.asdict()` with a cycle-safe `fields(obj)` walker preserving `tuple` and `datetime` intact (zero `test_snapshots.ambr` diff).
- Unwind partial platform setup in `__init__.py` via `entity_platform.async_get_platforms()`, check tuple `(version, minor_version)` downgrades in `migration.py`, add `entry.entity_id != entity_id` UUID guard in `automation.py`, and override native `hass_config_dir` (`tmp_path / "ha_config"`) in `conftest.py` + gitignore `tests/testing_config/`.

### TD-33 — Centralize Forced Colors and form styles for M3 primitives and harden screenshot runner

- **Priority:** high · **Effort:** `S`–`M` · **Risk:** Low · **Status:** open — Alignment Wave 1 (`WP-1D`, branch `fix/m3-forced-colors-and-screenshots-security`)
- **Evidence:** `frontend/src/styles/tokens.ts`, `frontend/src/cards/{climate_chart,cross_vent,system_health,unit_settings}`, `docs/dev/UI_STYLE_GUIDE.md`, `tools/_screenshots/seeding.py`, `tools/capture_screenshots.py`, `tests/tooling/test_tool_screenshots.py`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-25`, `A-22a`, `A-12d`, `A-05`)

Finding & next step:

- Centralize `@media (forced-colors: active)` fallbacks, `MV_SELECT_STYLES` (incl. `.sh-selftest-select`, re-exporting from `climate-chart-styles.ts`), and `MV_DIVIDER_LIST_STYLES` (preserving exact `padding: 10px 0` + own `prefers-reduced-motion` block) in `tokens.ts`, and update `UI_STYLE_GUIDE.md` (Forced Colors, DIN 5008, `dir="ltr"` plots, fix stale tooltip `::after` text at L557).
- Bind ephemeral demo Home Assistant explicitly to `server_host: 127.0.0.1` in `tools/_screenshots/seeding.py`, and add `_validate_base_url`, `_redact_secrets`, and `getattr(os, "O_NOFOLLOW", 0)` / 64 KiB bounded tail reading (preserving `_print_hass_log_tail(log_path, lines=80)`) to `tools/capture_screenshots.py`.

### TD-34 — Enforce canonical Linux Chromium visual regression baselines in CI

- **Priority:** high · **Effort:** `M` · **Risk:** Low · **Status:** open — Alignment Waves 1 & 4 (`WP-1E1` + `WP-1E2`; counterpart: kraut-control `TD-50`)
- **Evidence:** `vitest.browser.config.ts`, `frontend/tests/browser/__screenshots__/visual_regression.browser.test.ts/`, `.github/workflows/ci.yml`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-04`, `A-23a`)

Finding & next step:

- **Step 1 (`WP-1E1`, Wave 1):** Add `.github/workflows/update-visual-baselines.yml` (`workflow_dispatch` with `branch` input + explicit `fonts-liberation fonts-noto-core`), add failure-diff artifact upload + pinned fonts to `ci.yml`, and validate `setReducedMotion` RPC arguments + set `testTimeout: 15000` in `vitest.browser.config.ts`.
- **Step 2 (`WP-1E2`, Wave 4 after `WP-3A` merges):** Dispatch `update-visual-baselines.yml` on `ubuntu-26.04`, commit all 29 canonical `*-chromium-linux.png` baselines, retire the 29 `*-chromium-darwin.png` files, and lock `vitest.browser.config.ts` (`exclude: process.platform === "linux" || updatingSnapshots ? [] : [VISUAL_REGRESSION_TEST]`) so Linux CI never skips visual tests.

### TD-35 — Tighten Ruff/Mypy static gates, add AST purity tests, and unify `coercion.py` UTC helpers

- **Priority:** high · **Effort:** `M` · **Risk:** Low · **Status:** open — Alignment Wave 2 (`WP-2A`, branch `refactor/strict-ruff-mypy-and-purity`)
- **Evidence:** `pyproject.toml`, `custom_components/meltem_ventilation/{coercion.py,cumulative_diagnostics.py,filter_maintenance.py,self_test.py,coordinator.py}`, `tests/components/meltem_ventilation/test_mock_gateway.py`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-26`, `A-27`, `A-07`, `A-12a`)

Finding & next step:

- Enable kraut-control's +7 Ruff rule sets (`C4`, `PLE`, `PLW`, `RUF006`, `RUF022`, `SLOT`, `W`) and +5 Mypy error codes (`deprecated`, `exhaustive-match`, `redundant-self`, `unimported-reveal`, `unused-awaitable`), remove `yaml.*` override, and fix the 4 Mypy + 9 Ruff hits (using bound named helper methods for `coordinator.py:318,339,366` `PLW0108` — note `L339` runs before `self.write_confirmations` is assigned at `L368`).
- Add transitive AST import-boundary & purity tests guarding all 18 genuinely HA-free backend modules (excluding `frontend/widgets.py`; permitting `asyncio`/`time.monotonic` in `device/transport.py` & `modbus_client.py`), centralize the 3 duplicated ISO/UTC parsers into `coercion.py`, and remove the 6 `asyncio.sleep` waits in `test_mock_gateway.py`.

### TD-36 — Harden Python test coverage, anti-flake, test doubles, and code hygiene

- **Priority:** high · **Effort:** `M` · **Risk:** Low · **Status:** open — Alignment Wave 3 (`WP-2B`, branch `test/python-coverage-antiflake-and-hygiene`)
- **Evidence:** `pyproject.toml`, `.gitattributes`, `tests/test_code_hygiene.py`, `tests/components/meltem_ventilation/{_frontend_helpers.py,test_snapshots.py,test_coordinator_writes.py,test_rtu_tcp_protocol.py}`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-11`, `A-12a`, `A-12b`, `A-13`, `A-22d`, `A-23b`)

Finding & next step:

- Close `custom_components/meltem_ventilation` branch-coverage drift (99.24% → ≥99.6–99.8%) and raise `fail_under` with `precision = 2` (keeping `source = ["custom_components/meltem_ventilation"]` strictly separate from live-Playwright/hardware `tools/`).
- Eliminate remaining global `time.monotonic` patches (`test_sensor_platform`, `test_recorder_footprint`, `test_read_health:40`), 8 wall-clock assertions, and 2 `test_rtu_tcp_protocol.py` sleeps; enrich `FakeWsConnection` with `send_error()` (deleting 6 copies); add a Syrupy dashboard snapshot and uncollapse `*.ambr` diffs in `.gitattributes`; merge kraut-control's expanded hygiene rules, `EXCLUDED_DIRS` check, and ReDoS guard into `tests/test_code_hygiene.py` (excluding `(#2)`/`(M6)` collisions; defer `ADRS.md` check to Wave 4 `TD-41`).

### TD-37 — Converge `tools/_ha_deploy` with blueprints and security hardening

- **Priority:** medium–high · **Effort:** `M` · **Risk:** Medium · **Status:** open — Alignment Wave 3 (`WP-2C1`, branch `refactor/ha-deploy-hardening-and-blueprints`; canonical reference for `kraut-control` Wave K2)
- **Evidence:** `tools/{deploy_ha.py,_ha_deploy/*}`, `.env.example`, `tests/tooling/test_deploy_ha_*.py`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-02`, `A-22d`)

Finding & next step:

- Add `--blueprints` (`blueprints_relpath`), hardened `.env` loading (`O_NOFOLLOW`/`S_IWOTH`/1 MiB/control-chars), `MAX_COMPRESSION_RATIO=100.0`, redirect ANSI/Bearer scrubbing in `sources.py`, random-hex backups, and cleartext `http://` warnings to `tools/_ha_deploy/` and `.env.example`.

### TD-38 — Tighten frontend toolchain, Vitest coverage gates, and CSS/build/contrast tests

- **Priority:** high · **Effort:** `M` · **Risk:** Low–Medium · **Status:** open — Alignment Wave 2 (`WP-2D`, branch `chore/frontend-toolchain-and-coverage-gates`)
- **Evidence:** `biome.json`, `tsconfig.json`, `package.json`, `frontend/build.mjs`, `vitest.config.ts`, `frontend/src/{cards/climate_chart/climate-chart-plot.ts,cards/system_health/system-health-card.ts,shared/format.ts}`, `frontend/tests/{setup.ts,helpers/*,css_parity.test.ts,build_pipeline.test.ts,browser/a11y_contrast.browser.test.ts}`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-12c`, `A-15`, `A-23a`, `A-28`)

Finding & next step:

- Enable Biome `noNonNullAssertion: error` (overridden in `frontend/tests/**`; fix all 4 verified `!` hits in `climate-chart-plot.ts`, `system-health-card.ts`, `shared/format.ts`), `noSkippedTests`, `noUnusedFunctionParameters/PrivateClassMembers`, `tools/**/*.{mts,mjs}`; add `noImplicitReturns` (fix `css_parity.test.ts:766`) & `noUncheckedSideEffectImports` to `tsconfig.json`; add `license`/`engines.node` to `package.json`; harden `frontend/build.mjs` (`--check` in `os.tmpdir()`, `absWorkingDir`, `preserveSymlinks`, `emptyDirs`/`specials`, stateful `_createCssState()` + `<code>/<script>/<style>` preservation).
- Include `frontend/src/index.ts` and `*-card`/`*-styles.ts` in Vitest 98% aggregate + Vitest 5 object `perFile` coverage gates without regressing the non-card 96% floor (`testTimeout: 30000`), isolate `setup.ts` teardown via `runStep()`, adopt browser-safe `createMockHass`, add HA Core `#e5e5e5` & `::placeholder` contrast probes, orphaned `*-styles.ts` & `.push()` check in `css_parity.test.ts`, and ReDoS/CWD checks in `build_pipeline.test.ts`.

### TD-39 — Adopt `ConfirmActionController`, strategy fallbacks, `UX-10` error localization, and controller guards

- **Priority:** high · **Effort:** `M`–`L` · **Risk:** Low–Medium · **Status:** open — Alignment Wave 4 (`WP-3A`, branch `feat/frontend-resilience-confirm-and-ux10`; counterpart: kraut-control `UX-10`)
- **Evidence:** `custom_components/meltem_ventilation/frontend/{ws_api.py,subscriptions.py}`, `tools/sync_translations.py`, `frontend/src/{strategy.ts,errors.ts,toast.ts,registry.ts}`, `frontend/src/controllers/`, `frontend/src/cards/{shared.ts,lazy_wrappers.ts,cross_vent/cross-vent-card.ts}`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-10`, `A-18`, `A-21`, `A-23c`, `A-29`, `A-30`)

Finding & next step:

- Adopt `ConfirmActionController` (removing duplicate `EscapeController` confirm wiring in `cross-vent-card.ts`) & shared RTL `handleRovingTabKeydown()`, and add localized fallback error views, shape/bounds validation (`column_span` 1..4), and Jinja2/Markdown escaping in `strategy.ts`.
- Resolve `UX-10` end to end: localize standard HA WS/core errors, add `language` + centralized `_send_ws_action_error` to the 3 admin WS commands in `ws_api.py`, localize `subscriptions.py:284` quota error and `callHaService` errors, emit `SUPPORTED_CARD_LOCALES` in `sync_translations.py` & wire into `cards/shared.ts:397`, and add 32-bit timer clamp, re-entrancy guard, and DE/EN aria-labels to `toast.ts`.
- Harden `WidgetDataController` (`_gen` before `_teardown`, `adminChanged`, `refreshIfBoundaryExpired`), `IntervalController` (`_gen`/`_isHostConnected`/`_invoke`), `lazy_wrappers.ts` (`minHeight`, `aria-busy`, `aria-disabled`, card-scoped Retry `aria-label`), and `registry.ts` (`customElements` shape validation, shallow-copy, duplicate pruning).

### TD-40 — Solve inter-card tooltip stacking via Top-Layer Popover API

- **Priority:** high · **Effort:** `M` · **Risk:** Medium · **Status:** open — Alignment Wave 3 (`WP-3B`, branch `fix/tooltip-popover-top-layer`; counterpart: kraut-control `UX-13`)
- **Evidence:** `frontend/src/components/tooltip.ts`, `frontend/src/styles/tokens.ts` (L226), `frontend/src/cards/unit_settings/unit-settings-styles.ts` (L49–L52), [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-06`)

Finding & next step:

- `:host(:has(mv-tooltip[data-open]))` in `tokens.ts` cannot pierce Shadow DOM, leaving `<mv-tooltip>` bubbles clipped behind sibling cards.
- Migrate `<mv-tooltip>` to Top-Layer Popover API (`popover="manual"`): reset UA `[popover]` styles (`position: fixed; inset: auto; margin: 0; overflow: visible;` to preserve the `::after` WCAG 1.4.13 hover bridge), call `showPopover()` before measuring `bubble.getBoundingClientRect()`, preserve `--mv-tip-shift` for clamping tests, dismiss/reposition via `capture: true` scroll listeners + pinch-zoom `max-width`, feature-detect `showPopover`/`hidePopover` with `InvalidStateError`-safe fallback for `happy-dom`, preserve `:host(:hover), :host(:focus-within)` in `tokens.ts:224-225` for `.mv-menu-panel`, and add rich-slot mode + RTL-first clamping.

### TD-41 — Add `ADRS.md`, plans lifecycle, markdownlint hardening, and PR-blocking link tests

- **Priority:** high · **Effort:** `M` · **Risk:** Low · **Status:** open — Alignment Wave 4 (`WP-3C1`, branch `docs/adrs-link-checks-and-ci-governance`)
- **Evidence:** `.markdownlint-cli2.jsonc`, `hacs.json`, `.github/ISSUE_TEMPLATE/bug_report.yml`, `.github/workflows/{ci.yml,link-check.yml}`, `tools/{check_changed.py,ci_helpers.py}`, `docs/{DASHBOARD.md,SETUP.md}`, `docs/dev/{DEVELOPER.md,IDEAS.md,plans/}`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-09`, `A-22c`, `A-23d`, `A-35`, `A-36`)

Finding & next step:

- Add `docs/dev/ADRS.md` (distilling durable M3 `D1`–`D8`, 3-tab/2-subview UX, shared-tooling & scoped-token decisions) and `docs/dev/plans/README.md` (Remove-on-Ship, no `archive/` links); retire shipped `#114` plans + repoint all 6 links/refs in `docs/dev/IDEAS.md` (`L53,114,138,141,574,660`) & link `ADRS.md`/`plans/README.md` in `docs/dev/DEVELOPER.md`.
- Harden `.markdownlint-cli2.jsonc`, remove 10 `-dark.webp` `<a>` wrappers in `docs/{DASHBOARD,SETUP}.md`, & document the 2 missing `options_flow.py` menu options (`building_physics` & `maintenance_settings`) in `docs/SETUP.md:67-86`; add `tests/tooling/test_docs_links.py` (relative links + GFM anchors with `assert len(md_files) >= 30` + ADR check); wire `docs_only_py` end-to-end across `check_changed.py`, `ci_helpers.py`, `ci.yml`, and tooling tests; widen `link-check.yml` to root `*.md`; align `hacs.json` (`hacs`, `render_readme`, NO `zip_release`) & `bug_report.yml`.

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

### TD-45 — Fix event-loop manifest read, WS `msg_id` leak, and panel listener leaks

- **Priority:** high · **Effort:** `S` · **Risk:** Low · **Status:** open — Alignment Wave 1 (`WP-1C2`, branch `fix/panel-subscriptions-and-issue-report`)
- **Evidence:** `custom_components/meltem_ventilation/{issue_report.py,frontend/__init__.py,frontend/panel.py,frontend/subscriptions.py}`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-03`, `A-19`, `A-32`)

Finding & next step:

- Keep `@lru_cache(maxsize=1)` on `cached_manifest_metadata()` and warm once at import in `issue_report.py` (making `_clear_manifest_cache` non-autouse in `test_issue_report.py` with re-warm teardown).
- In `frontend/subscriptions.py:_send_initial`, unsubscribe any prior subscription sharing `msg_id` before overwriting `connection.subscriptions[msg_id]`.
- Preserve `_FrontendSetupState` + `state.lock`, store & tear down all 4 listener unsubs (`frontend/__init__.py` dispatcher + `panel.py` ER/DR/AR) and pending `call_soon` handles on `EVENT_HOMEASSISTANT_STOP`, guard `_read_manifest_version` against `OSError`/`ValueError`, add `has_js_file` static-route guard, and roll back `lovelace_data.dashboards` on panel registration failure.

### TD-46 — Converge shared stdlib tooling core (`ship_pr`, `check_changed`, codegen, `_atomic_io`, and `Makefile`)

- **Priority:** medium–high · **Effort:** `M` · **Risk:** Low · **Status:** open — Alignment Wave 3 (`WP-2C2`, branch `refactor/shared-tooling-core-and-makefile`; canonical reference for `kraut-control` Wave K2)
- **Evidence:** `tools/{ship_pr.py,check_changed.py,_atomic_io.py,generate_ws_types.py,sync_translations.py}`, `Makefile`, `.github/workflows/ci.yml`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-16`, `A-17`, `A-18`, `A-22d`, `A-34`)

Finding & next step:

- Port kraut-control's `ship_pr.py` hardening (timeouts, `GH_PROMPT_DISABLED`, rebase/conflict checks, `gh` rc=4), `check_changed.py` hardening (`.github/actions/`, `core.quotepath=false`, `O_NOFOLLOW`, dynamic fences, single-pass `--github-output` in `ci.yml`), `lstat` symlink checks in `_atomic_io.py`, shared `_codegen.py` + `Annotated`/`Record`-key/union-dedup in `generate_ws_types.py` + BOM/CRLF/NaN/prototype guards in `sync_translations.py` (zero emitted-TS diff; `SUPPORTED_CARD_LOCALES` emit lands in `TD-39`), `tools/__init__.py`, and hardened `Makefile` (`.DEFAULT_GOAL`, atomic `FORCE=1` `install-hooks`, `sync: format ...` ordering, direct `./node_modules/.bin/*` incl. L153, `PYTEST_WORKERS ?= auto`, `*_ARGS`, plus a separate `coverage-tools` target for Tier-1 unit-tested `tools` modules).

### TD-47 — Upgrade `AGENTS.md` and run documentation freshness audit

- **Priority:** high · **Effort:** `S` · **Risk:** Low · **Status:** open — Alignment Wave 4 (`WP-3C2`, branch `docs/agents-upgrade-and-freshness-audit`)
- **Evidence:** `AGENTS.md`, `README.md`, `SECURITY.md`, `docs/{CONTROLS.md,DIAGNOSTICS.md,REMOVE_INTEGRATION.md}`, `docs/dev/{INTEGRATION_QUALITY_SCALE.md,FEATURE_INVENTORY.md}`, [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md) (`A-22b`, `A-31`)

Finding & next step:

- Upgrade `AGENTS.md` to kraut-control's structured Repo Map, numbered Invariants, Change Checklist, and Code Comments policy, adding the 5 missing backend modules and 2 missing services.
- Fix verified `#114`–`#126` drift across `README.md`, `REMOVE_INTEGRATION.md`, `INTEGRATION_QUALITY_SCALE.md`, and `FEATURE_INVENTORY.md` (pre-`#114` snapshot stamp), and adopt `CONTROLS.md` setting-location map, `DIAGNOSTICS.md` symptom table, and `SECURITY.md` Out of Scope/`deploy_ha.py`/CodeQL/version-floor sections.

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
