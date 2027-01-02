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
    status, and review tasks *(next free: `TD-49`)*
  - `UX-xx` — Verified user-facing UI/UX defects and layout polish *(next free:
    `UX-15`)*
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

1. **HA Core compatibility & remaining `M-WRG-S` / sensor-unit verification (`S`–`M`):**
   Cloud-free local app parity (`40911`/`40949` 33-tag allowlist + read-only
   `Tag 33`, local app programs, `490xx`/`41126` weekly schedule CRUD,
   the split-pane `Settings` workspace, offline RF pairing/unbinding, EU-DST
   sync, soft-reboot, and streamlined default entities) has shipped and passed
   live `M-WRG-II` acceptance
   ([ADR-6](ADRS.md#adr-6-four-tab-dashboard-architecture-and-split-pane-settings-workspace),
   [ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync),
   [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save),
   [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs),
   [ADR-13](ADRS.md#adr-13-streamlined-default-entity-set-with-coordinator-backed-dashboard-and-opt-in-automation-entities)).
   Remaining open work focuses on `TD-12` (Home Assistant `2027.1`
   compatibility review, proactively monitored by `.github/workflows/ha-compat.yml`),
   `TD-05` (startup timings when user measurements are available), and
   `M-WRG-S` / sensor-unit hardware checks (`TD-07`, `TD-10`, `TD-17`).
2. **Cross-repo alignment execution (all 5 waves completed on `meltem-ha`):**
   All 18 `meltem-ha` work packages across Waves 1–5 (`#129`–`#154`, retiring
   `TD-30`–`TD-47`) have shipped to `main`, including the zero-`Any` canonical
   `tools/` reference (`#152`), the `coordinator/` package split and
   `tools/check_cross_repo_drift.py` (`#153`), and `StrEnum` / sorted `__all__`
   / `i18n.py` / frontend prototype-lookup hardening (`#154`).
   [plans/cross-repo-alignment-2026-12.md](plans/cross-repo-alignment-2026-12.md)
   remains in place only for Section 5's `kraut-control` handoff brief until
   the sibling repo completes Waves K1–K3.

---

## Overview

### Technical Debt (`TD`)

| ID | Area | Item | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| [`TD-05`](#td-05--slow-initialization-on-a-medium-sized-installation) | Runtime / Startup | Investigate slow initialization on medium-sized installations | `S` | Low | ex `TODO-27`; needs user timings; kraut-control `TD-44` |
| [`TD-07`](#td-07--learn-more-about-the-gateway-and-unit-settings-schedules-etc--reverse-engineering-status) | Protocol / RE | Reverse-engineering status for gateway & unit settings (schedules etc.) | `S` | Low | ex `TODO-32`; `M-WRG-II` local `409xx` & `490xx` shipped (`ADR-10`/`ADR-11`); only `M-WRG-S` remains |
| [`TD-09`](#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx) | Protocol / RE | Shortcut configuration in shadow ranges `511xx` / `520xx` | `S` | Low | ex `TODO-1`; unit shortcut params `42..47` shipped via `40911`/`40949` (`ADR-10`) |
| [`TD-10`](#td-10--decode-product_id) | Protocol / Discovery | Decode unknown `40002 PRODUCT_ID` values & capture `40011` on `M-WRG-S` | `S` | Low | ex `TODO-2`; `116819` reported on `M-WRG-S` (`#113`), other IDs unknown |
| [`TD-12`](#td-12--home-assistant-20271-compatibility-review-frontend-state-model--skeleton-overlay) | HA Core / Frontend | Home Assistant `2027.1` review (`set hass()` state model, `ha-skeleton-overlay`, API deprecations) | `S`–`M` | Low–Medium | kraut-control `TD-40` counterpart |
| [`TD-17`](#td-17--side-by-side-functional-review-against-the-official-meltem-app) | Review / Protocol | Side-by-side functional review against the official Meltem app (every app function ↔ registers ↔ HA state ↔ cards) | `S` | Low | `M-WRG-II` matrix completed & app parity shipped (`ADR-10`/`ADR-11`); only sensor-mode (`AUTO`/`CO2`/`RH`) units remain |
| [`TD-48`](#td-48--native-ha-options-flow-for-rf-unbinding-units-from-the-gateway) | Config / Options Flow | Expose confirmed gateway RF unit unbinding in the native HA Options Flow (dashboard-free parity) | `M` | Low | 6 of 7 gateway management actions already work without the sidebar dashboard; RF unbind is currently dashboard-only |

### UX Defects (`UX`)

| ID | Area | Item | Effort | Risk | Notes |
| --- | --- | --- | --- | --- | --- |
| [`UX-14`](#ux-14--room-card-visual-calming-linked-slider-collapse-warm-color-separation-filter-badge-threshold--uniform-card-height) | Frontend / Room card | Room Card visual calming (linked slider collapse, warm-color separation, filter badge threshold & uniform card height) | `M` | Low | deferred from dashboard UX review for dedicated design, contrast & visual-baseline pass |

*UX-01–UX-13 resolved.*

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

Assessment (score `B`): mostly expected behavior, and dashboard cards now
show a calm **Initializing…** state with faster cold-cache recovery while
initial startup readings populate (PRs `#195`–`#197`). Remaining open work is
collecting real timing numbers from user installations to judge whether any
setup-specific bottleneck exists.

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

- **Priority:** low · **Effort:** `S` (remaining: `M-WRG-S` / other firmware verification only) · **Risk:** Low · **Status:** `M-WRG-II` local `409xx` settings (33 allowlisted user tags + read-only `Tag 33`) and `490xx`/`41126` weekly schedule CRUD shipped and live-verified ([ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync), [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save), [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)); only `M-WRG-S` / sensor-variant verification remains *(formerly `TODO-32`)*
- **Evidence:** `docs/dev/SETTING_RE_BACKLOG.md`, `docs/dev/APK_ANALYSIS.md`, `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`, `docs/dev/LIVE_GATEWAY_TESTS.md`, `docs/dev/reference/`

Completed (`M-WRG-II`, `fw 2326` and `fw 2584`):

- Local persistent device settings (`40911` → `40901..40902` read,
  `40949..40952` → `40954` write) are implemented and live-verified for all 33
  user-facing allowlisted tags plus read-only diagnostic `Tag 33` (`ADR-10`,
  `ADR-12`), while service/calibration/factory-reset tags remain permanently
  excluded.
- Local on-device weekly schedule CRUD (`49000..49002`, `49011..49017`,
  `41126` sticky-latch handling, `41106` state decoding) is implemented and
  live-verified (`ADR-11`).
- Offline RF unit pairing/unbinding, gateway identity/clock/EU-DST sync, and
  locked non-destructive soft-reboot (`41107 = 12345`, blocking `56789`) are
  implemented (`ADR-12`).

Remaining open scope:

- Verify `409xx` tag read/write behavior, `490xx` weekly schedule CRUD, and
  weekday/step semantics on `M-WRG-S` units, sensor-equipped variants (`-F`,
  `-FC`, `O/VOC-AUL`), and other firmware generations when hardware or community
  captures become available.
- Keep service, calibration, frost-tuning, boot, and factory-reset tags
  strictly outside `ALLOWED_USER_TAG_IDS`.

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
- A user field report on 2026-12-28 (issue `#113`, `M-WRG-S` with humidity
  sensor, `sw 3873`) reported `product_id = 116819` (`VMD-22RES22`), matching
  the older-series app catalog entry, though no direct `40011` register dump
  was captured. Unknown IDs still remain raw, and a mapping to concrete model
  variants is not known. See [APP_CATALOG.md](APP_CATALOG.md).

Next step:

- Collect values and type-plate details from more units, especially M-WRG-S,
  to verify the `116819` mapping on real hardware and determine whether other
  IDs or concrete model variants can be identified without manual
  confirmation.
- The manufacturer documents contain neither `116852` nor `VMD-22RPS44`; the
  article numbers do not match, see `docs/dev/reference/models.md`.

### TD-12 — Home Assistant `2027.1` compatibility review (frontend state model & skeleton overlay)

- **Priority:** medium · **Effort:** `S`–`M` · **Risk:** Low–Medium · **Status:** open (counterpart to kraut-control `TD-40`)
- **Evidence:** `frontend/src/cards/base_card.ts` (`set hass`), `frontend/src/cards/*/*-card.ts`, `frontend/src/cards/lazy_wrappers.ts`, `frontend/src/cards/chrome.ts` (`.mv-skeleton`), `frontend/src/controllers/widget_data.ts`, `pyproject.toml`, `hacs.json`

Finding:

- Home Assistant `2027.1` introduces frontend runtime changes tracked in
  kraut-control `TD-40` that also affect `meltem-ha`'s custom cards:
  1. **State-update model (`frontend#57067`):** HA stops rebuilding the root
     `hass` object on every state change while keeping a compatibility boundary
     through the public `set hass()` setter for custom cards. All 11 Meltem
     cards (via `MeltemWidgetCard` in `base_card.ts`) plus `lazy_wrappers.ts`
     and `<mv-pairing-dialog>` use `set hass()` and read `hass.states` in
     `_watchKey()` / render paths, which should remain compatible on standard
     dashboards, but needs verification against real `2027.1` (especially
     `WidgetDataController` watch keys, unit/locale reactivity, and cards
     mounted in dialogs or popups).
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

### TD-17 — Side-by-side functional review against the official Meltem app

- **Priority:** low · **Effort:** `S` (remaining: sensor-equipped units only) · **Risk:** Low · **Status:** `M-WRG-II` matrix completed on 2026-12-29 and full cloud-free app parity shipped ([ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync), [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save))
- **Evidence:** [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md), [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md), [MELTEM.md](MELTEM.md), [docs/dev/measurements/2026-12-29/](measurements/2026-12-29/td11-app-programs-watch.txt)

Completed on 2026-12-29 / 2026-12-30 (`M-WRG-II`, `ii_plain` units):

1. **Modes & directional shortcuts:** Standby, LOW/MED/HIGH, manual, unbalanced,
   and `200+n` extract/supply shortcuts verified (`HW-3`, `HW-12`, `HW-16`).
2. **Intensive/BOOST:** Modbus, App, Keypad (H-6), and natural timeout (`W-9`)
   all verified and `TD-16` root cause proven (`HW-1`, `HW-13`).
3. **App programs & weekly schedules:** Interval (`3/231`), Temperature
   (`2/224`), Summer-Night (`3/226`), `41106` scheduler state, local `41126`
   toggle & sticky-latch clearing, and full local `490xx` schedule CRUD
   (`READ/ADD/EDIT/DELETE/DELETEALL`) verified and shipped ([ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save)).
4. **Device settings:** all 27/27 user-facing app tags, 3 Summer-Night tags,
   and 3 extra comfort tags (`19`, `122`, `132`) plus read-only `Tag 33`
   verified locally via `40911`/`40901..40902`/`40949..40952`/`40954` and
   shipped ([ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync),
   [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)).
   No filter-reset button exists in the app.
5. **Link failure (`H-14` / `HW-14`):** exact 30-min (`1800 s`) `40101`
   threshold confirmed matching the app's offline error to the second.
6. **Remaining open matrix cell:** sensor-equipped units (`AUTO`/`CO2`/`RH`
   modes and `42000..42005` control curves) — greyed out on `ii_plain` hardware.

Next step:

- When a sensor-equipped (`-F`, `-FC`, or `O/VOC-AUL`) unit is available, run
  the remaining sensor-mode and `42000..42005` curve comparison from
  [H-15](LIVE_GATEWAY_TESTS.md#h-15--side-by-side-app-parity-review-and-intensive-override-diagnosis)
  and record findings under `docs/dev/measurements/<date>/` and in `MELTEM.md`.

### TD-48 — Native HA options flow for RF-unbinding units from the gateway

- **Priority:** medium · **Effort:** `M` · **Risk:** Low · **Status:** open
- **Context:** Users who disable the built-in Meltem sidebar dashboard can already perform 6 of 7 gateway-management workflows natively in Home Assistant (empty-gateway Day-1 setup, RF pairing via **Add unit → Pair new ventilation unit**, rescan/profile changes, timezone/EU-DST sync service, soft-reboot button/service, and persistent settings/schedules). Removing a unit's 868.3 MHz RF binding on the `M-WRG-GW` gateway (`coordinator.async_unbind_unit`) is currently only reachable via the dashboard Settings card (`WS_TYPE_UNBIND_UNIT`).
- **Direction:** Add a confirmed **Unbind ventilation unit from gateway** step in `custom_components/meltem_ventilation/options_flow.py` (unit selector + explicit confirmation warning that physical pairing mode is required to re-pair the unit later; never expose RF unbind as a one-click button or automation service), keep normal HA subentry deletion non-destructive to gateway RF bindings, and cover with EN/DE translations, docs (`docs/SETUP.md`, `docs/REMOVE_INTEGRATION.md`), and full branch-coverage tests.

---

## Open UX Defects (`UX`)

### UX-14 — Room Card visual calming (linked slider collapse, warm-color separation, filter badge threshold & uniform card height)

- **Priority:** medium · **Effort:** `M` · **Risk:** Low · **Status:** open
- **Context & scope:** Deferred from the dashboard UX review so the core Overview room card gets dedicated design, contrast, and visual-baseline attention:
  1. Collapse Supply and Extract into a single combined airflow slider when `Linked`, expanding into two separate sliders when unlinked (`Split`).
  2. Separate overlapping warm amber/orange hues across Extract airflow, Intensive mode, and warning badges.
  3. Show the green/info filter badge on Room Cards only below a short threshold (e.g. `<= 7–14 days`) rather than permanently, and align Room Card heights across uniform vs. sensor-equipped rooms.
  4. Soften the prominent slider thumb visual weight while in Automatic / Sensor control mode.
- **Guardrails:** Check [ADR-5](ADRS.md#adr-5-interactive-controls-waapi-motion-and-architectural-house-flow) and [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md), verify Light/Dark WCAG 2.2 AA contrast in `a11y_contrast_cards.browser.test.ts` and `360 px` mobile reflow, and refresh all 6 canonical Linux `room-*` visual regression baselines via `.github/workflows/update-visual-baselines.yml`.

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
