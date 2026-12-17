# Phase 12 Review Report — Documentation, CI/CD, Security & Final Cross-Cutting Verification

- **Date:** 2026-12-18
- **Branch:** `chore/comprehensive-review` (post-Phase 11 baseline `299f30a`)
- **Status:** Completed — all 8 findings (`P2-1`..`P2-4`, `P3-1`..`P3-4`) implemented and verified, concluding the 12-phase comprehensive review.

## Scope Reviewed

- **User documentation:** `README.md`, `SUPPORT.md`, `CONTRIBUTING.md`,
  `CHANGELOG.md`, `docs/SETUP.md`, `docs/CONTROLS.md`, `docs/DIAGNOSTICS.md`,
  `docs/AUTOMATION_EXAMPLES.md`, `docs/TRIGGER_FILTER_CHANGE_DUE.md`,
  `docs/CONDITION_FILTER_CHANGE_DUE.md`, `docs/REMOVE_INTEGRATION.md`
- **Developer documentation & backlogs:** `AGENTS.md`,
  `docs/dev/DEVELOPER.md`, `docs/dev/MELTEM.md`, `docs/dev/TODO.md`,
  `docs/dev/HARDWARE_BACKLOG.md`, `docs/dev/LIVE_GATEWAY_TESTS.md`,
  `docs/dev/MOCK_GATEWAY.md`, `docs/dev/INTEGRATION_QUALITY_SCALE.md`,
  `docs/dev/SETTING_RE_BACKLOG.md`, `docs/dev/plans/rtu-over-tcp.md`
- **CI/CD, templates & repository config:** `.github/workflows/ci.yml`,
  `.github/workflows/codeql.yml`, `.github/workflows/release.yml`,
  `.github/dependabot.yml`, `.github/pull_request_template.md`,
  `.github/ISSUE_TEMPLATE/bug_report.yml`,
  `.github/ISSUE_TEMPLATE/feature_request.yml`, `Makefile`, `pyproject.toml`,
  `requirements-test.txt`, `hacs.json`, `manifest.json`, `.editorconfig`,
  `.gitattributes`, `.gitignore`, `.markdownlint-cli2.jsonc`
- **Automated cross-cutting audits:** full relative-link and heading-anchor
  verification across all 45 tracked Markdown files, `markdownlint-cli2@0.24.0`
  across all tracked Markdown files, git index EOL check, executable-bit
  hygiene check, and `MOCK_GATEWAY.md` ↔ `tools/mock_gateway.py` CLI flag
  parity check.

## Summary

| Severity | Count | Finding IDs |
| --- | ---: | --- |
| P0 (Critical / Safety) | 0 | — |
| P1 (High / Data or Functional Bug) | 0 | — |
| P2 (Medium / Security & Documentation Accuracy) | 4 | `P2-1`, `P2-2`, `P2-3`, `P2-4` |
| P3 (Low / Drift, Hardening & Hygiene) | 4 | `P3-1`, `P3-2`, `P3-3`, `P3-4` |
| P4 (Test / Mock Gap) | 0 | — |

## Findings

### P2-1 — Unpinned `github/codeql-action` major tags in `codeql.yml`

- **Location:** `.github/workflows/codeql.yml` lines 29 and 36
- **Observation:** `github/codeql-action/init@v4` and
  `github/codeql-action/analyze@v4` are pinned to the mutable major tag `@v4`
  rather than a 40-character commit SHA. Every other workflow action across
  `ci.yml`, `codeql.yml` (`actions/checkout`), and `release.yml` is pinned to a
  commit SHA, and `.github/dependabot.yml` explicitly assumes SHA-pinned
  actions (`# Keeps the SHA-pinned workflow actions current.`). In addition,
  `codeql.yml` has no `concurrency` group to cancel redundant pull-request runs
  on rapid pushes.
- **Impact:** Breaks the repository's supply-chain SHA-pinning invariant and
  leaves CodeQL workflow updates outside Dependabot's SHA-pinning workflow.
- **Proposed fix:** Pin both `github/codeql-action/init` and
  `github/codeql-action/analyze` to the latest `v4.x.y` 40-character commit SHA
  with `# v4.x.y` comments, and add a `concurrency` group matching `ci.yml`
  (cancelling in-progress PR runs while preserving `main` / scheduled runs).

### P2-2 — Missing `vX.Y.Z` tag format validation in `release.yml`

- **Location:** `.github/workflows/release.yml` lines 116–148
- **Observation:** `Determine release tag` accepts `workflow_dispatch`
  `inputs.tag_name` directly and builds `ZIP_NAME="meltem-ha-${TAG_NAME}.zip"`
  and `refs/tags/${TAG_NAME}` without validating the tag format. In `Check
  release version`, `${TAG_NAME#v}` only strips an optional leading `v`, so a
  manual dispatch with `6.0.1` (missing the leading `v`) passes
  `[ "${TAG_NAME#v}" != "${MANIFEST_VERSION}" ]` and creates a non-conforming
  tag `6.0.1` and archive `meltem-ha-6.0.1.zip` (breaking the `v*` tag
  convention documented in `AGENTS.md` and `CONTRIBUTING.md`).
- **Impact:** A mistyped manual release dispatch can publish an incorrectly
  named tag and release archive, and validating `TAG_NAME` upfront also
  eliminates any unexpected characters before constructing paths or git refs.
- **Proposed fix:** Validate
  `[[ "${TAG_NAME}" =~ ^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$ ]]`
  immediately in `Determine release tag` (failing with `::error::` if it does
  not match) before computing `ZIP_NAME` or checking `manifest.json` and
  `pyproject.toml`.

### P2-3 — Outdated hardware write-safety rules and tool behavior in `LIVE_GATEWAY_TESTS.md`

- **Location:** `docs/dev/LIVE_GATEWAY_TESTS.md` lines 9, 52, 595, and 766
- **Observation:** Four statements in the live-gateway test plan drifted from
  current code and backlog state:
  1. Line 9 still refers to `(HW-1 to HW-14)`, even though
     `docs/dev/HARDWARE_BACKLOG.md` defines `HW-1` through `HW-15` and `T-14`
     (line 716) already covers `HW-15`.
  2. Line 52 (`Hard limits`) still lists `42006..42009` under **Never write**,
     contradicting v6.0.0+ writable external-input settings (`42007..42009`),
     `docs/CONTROLS.md`, `docs/DIAGNOSTICS.md`, and `tools/_link.py`. Only
     undocumented `42006` belongs under **Never write**; `42007..42009` are
     documented configurable registers allowed on released units within
     `EXTERNAL_INPUT_LIMITS`.
  3. Line 595 (`T-7`) still expects `"could not open serial connection"`,
     whereas `tools/_link.py` reports `"could not open gateway connection"`.
  4. Line 766 (`W` tool notes) claims `` `write_registers` keeps going after a
     failed write ``, directly contradicting `tools/write_registers.py` (which
     stops on the first failed write by default unless `--keep-going` is given
     so a trailing `41132=0` never commits a half-written sequence) and
     `docs/dev/DEVELOPER.md` line 1225.
- **Impact:** Misleads operators or agents running live gateway checks about
  which registers are writable and how `tools.write_registers` behaves on write
  failures.
- **Proposed fix:** Update all four locations in `docs/dev/LIVE_GATEWAY_TESTS.md`
  to match `HARDWARE_BACKLOG.md` (`HW-1` to `HW-15`), `const.py`
  (`EXTERNAL_INPUT_LIMITS`), `tools/_link.py`, and `tools/write_registers.py`.

### P2-4 — User documentation drift against post-review behavior

- **Location:** `README.md` line 125; `docs/DIAGNOSTICS.md` lines 132–151,
  208, 217–240, and 374; `docs/CONTROLS.md` line 115
- **Observation:** Several user-facing details lag behind Phase 01–10 fixes and
  v6.0.0+ additions:
  1. `README.md` line 125 and `docs/DIAGNOSTICS.md` line 208 refer to
     `**Reconfigure** on a unit`, whereas the unit subentry's UI action label
     (`config_subentries.unit.initiate_flow.reconfigure`) is **`Change
     profile`** (aligned across all 10 locales in Phase 10).
  2. `docs/DIAGNOSTICS.md` line 374 (`Gateway UTC clock`) mentions only that
     `0xFFFFFFFF` is rejected as unknown, omitting that an unset clock value of
     `0` (`1970-01-01 UTC`) is also treated as unknown (Phase 01).
  3. `docs/DIAGNOSTICS.md` lines 132–151 (`Diagnostic entities`) do not note
     that bridge-local `401xx` RF diagnostics (`RF last-seen age`, `RF RSSI`,
     `Device fault`, `Value error`) and static `Modbus slave ID` remain
     available during unit RF outages while their gateway-side reads stay fresh
     (Phase 08), and line 149 (`Last successful update`) does not clarify that
     bridge-local `401xx` RF reads are excluded so it reflects real unit
     replies (Phase 03).
  4. `docs/DIAGNOSTICS.md` lines 217–240 (`Gateway diagnostics` table) omit the
     four optional gateway thermal aggregate sensors (**Total heat recovery
     power**, **Total recovered heat energy**, **Total heat loss power**,
     **Total lost heat energy**) that are created on the gateway device when at
     least one capable unit is configured.
  5. `docs/CONTROLS.md` line 115 says `On -F and -FC units`, omitting
     `O/VOC-AUL` (all humidity-equipped profiles — `-F`, `-FC`, and
     `O/VOC-AUL` — carry these derived entities).
- **Impact:** Users following the UI instructions or troubleshooting outages
  see slightly different labels, availability behavior, or gateway entity
  lists than documented.
- **Proposed fix:** Update `README.md`, `docs/DIAGNOSTICS.md`, and
  `docs/CONTROLS.md` to reflect the exact post-review UI labels, gateway
  entities, and availability semantics.

### P3-1 — Developer documentation drift in `docs/dev/DEVELOPER.md`

- **Location:** `docs/dev/DEVELOPER.md` lines 76, 157, 569, 594, 627–628,
  857, 897–898, and 1007
- **Observation:** Seven implementation notes in `DEVELOPER.md` describe
  pre-review behavior superseded in Phases 01–10:
  1. Line 76: mentions `-F` and `-FC` profiles without `O/VOC-AUL`.
  2. Line 157: `UTC clock` note omits that `0` (`1970-01-01 UTC`) is rejected
     alongside `0xFFFFFFFF` (Phase 01).
  3. Lines 569 / 857: do not note that bridge-local `401xx` RF diagnostic
     entities remain available during unit RF outages while their gateway-side
     read group is fresh, and `modbus_slave_id` remains available as static
     config (Phase 08).
  4. Line 594: states `Intensive and control setting writes remain
     independent`, whereas accepted intensive-clearing writes (`preset_mode`,
     `level == 0`, `OPERATION_MODE_OFF`) now supersede open `intensive`
     confirmations (Phase 04).
  5. Lines 627–628: state `Wall-clock times are still used for the confirmation
     timeout, the health retention, and the displayed times`, whereas
     confirmation timeout and health retention now prefer the monotonic clock
     (`started_monotonic`, `completed_monotonic`) (Phase 04).
  6. Lines 897–898: state that updates from overlays and write outcomes still
     reach every entity, whereas single-room write/overlay updates now notify
     only the affected room and gateway entities via
     `_notify_room_updated(room_key)` (Phase 04).
  7. Line 1007: refers to `**Reconfigure** for the profile` instead of
     `**Change profile**`.
- **Impact:** Future maintainers or contributors reading `DEVELOPER.md` could
  rely on outdated design notes when modifying write confirmations, entity
  availability, or coordinator listener notifications.
- **Proposed fix:** Update all seven notes in `docs/dev/DEVELOPER.md` to match
  the current implementation.

### P3-2 — Stale verification metrics and status header in `INTEGRATION_QUALITY_SCALE.md` and `TODO.md`

- **Location:** `docs/dev/INTEGRATION_QUALITY_SCALE.md` lines 3, 95, and
  133–147; `docs/dev/TODO.md` line 3
- **Observation:**
  - `docs/dev/INTEGRATION_QUALITY_SCALE.md` still records pre-Phase-11 metrics
    (`December 17, 2026`, `1,863 passed`, `98.71%` coverage, `27 of 47` modules
    at 100%, listing `device/device.py` at 96% and `modbus_helpers.py` /
    `services.py` at 97%). After Phase 11, the suite runs `1,896 passed` with
    `99.14%` statement and branch coverage and `30 of 47` modules at 100%
    (including `device/device.py`, `modbus_helpers.py`, and `services.py`).
  - `docs/dev/TODO.md` line 3 still reads `Status: 6.0.0` (repository baseline
    is `6.0.1` plus post-review fixes; all five open items `TODO-1`, `TODO-2`,
    `TODO-5`, `TODO-7`, and `TODO-8` remain legitimately open).
- **Impact:** Minor documentation staleness.
- **Proposed fix:** Refresh the review date and verification metrics in
  `docs/dev/INTEGRATION_QUALITY_SCALE.md` after the final verification run and
  update `docs/dev/TODO.md`'s status header to `6.0.1`.

### P3-3 — Workflow `persist-credentials` hardening and `Makefile` CI-hygiene parity

- **Location:** `.github/workflows/ci.yml` (all `actions/checkout` steps),
  `.github/workflows/codeql.yml` line 26, `.github/workflows/release.yml` line
  39 (`verify_ci`), and `Makefile`
- **Observation:**
  - Read-only `actions/checkout` steps omit `persist-credentials: false`,
    leaving the workflow token written in `.git/config` even though those jobs
    never push or fetch authenticated remotes.
  - `Makefile` `make check` runs `lint`, `mypy`, `pyright`, `docs-lint`, and
    `test`, but omits the repository-hygiene check in `ci.yml` (verifying
    `.github/workflows/codeql.yml` exists and no tracked `100755` file lacks a
    `#!` shebang).
- **Impact:** Minor defense-in-depth and local-vs-CI parity gap.
- **Proposed fix:** Add `with: persist-credentials: false` to read-only
  `actions/checkout` steps in `ci.yml`, `codeql.yml`, and `release.yml`
  (`verify_ci`), and add a lightweight `hygiene` target to `Makefile` wired
  into `make check`.

### P3-4 — Pull request template `CHANGELOG.md` heading mismatch

- **Location:** `.github/pull_request_template.md` line 15
- **Observation:** The checklist references ``## [Unreleased]`` (with square
  brackets), whereas `CHANGELOG.md` line 3 and `AGENTS.md` line 74 use
  `## Unreleased` (without brackets).
- **Impact:** Minor contributor friction / inconsistent changelog headings.
- **Proposed fix:** Change ``## [Unreleased]`` to ``## Unreleased`` in
  `.github/pull_request_template.md`.

## Verified Clean

- **Markdown lint & links:** `markdownlint-cli2@0.24.0` passes with 0 issues
  across all 45 tracked Markdown files; an automated relative-link and
  GitHub-anchor scan across all 45 files found 0 broken file targets and 0
  broken heading anchors.
- **Repository hygiene:** 0 tracked files have CRLF in the git index
  (`* text=auto eol=lf`), 0 tracked files carry stray executable (`100755`)
  bits, and `.gitignore` properly excludes `docs/meltem/`, `tmp/`, `.venv`,
  and caches.
- **Metadata & dependency alignment:** `manifest.json`, `pyproject.toml`,
  `hacs.json`, `requirements-test.txt`, and `.github/dependabot.yml` are
  mutually consistent (`6.0.1`, Home Assistant `2026.11.0`,
  `modbus-connection==4.12.7`, `tmodbus==1.1.0`, `pymodbus==3.13.1`, Python
  `>=3.14`, `mypy --strict`, `pyright@1.1.414`, coverage gate `>= 98%`).
- **Remaining user & mock docs:** `docs/SETUP.md`,
  `docs/AUTOMATION_EXAMPLES.md`, `docs/TRIGGER_FILTER_CHANGE_DUE.md`,
  `docs/CONDITION_FILTER_CHANGE_DUE.md`, `docs/REMOVE_INTEGRATION.md`,
  `SUPPORT.md`, `CONTRIBUTING.md`, and `docs/dev/MOCK_GATEWAY.md` (100% CLI
  flag parity with `tools/mock_gateway.py`) accurately match the post-review
  codebase.
- **Backlogs:** All open `TODO-*` items (`TODO-1`, `TODO-2`, `TODO-5`,
  `TODO-7`, `TODO-8`) and open/in-progress `HW-*` items (`HW-3`, `HW-4`,
  `HW-6`–`HW-8`, `HW-10`–`HW-15`) remain legitimately open and were not
  invalidated by Phases 01–11.

## Resolution Summary (Phase 12)

| ID | Status | Summary of change |
| --- | --- | --- |
| `P2-1` | Fixed | Pinned `github/codeql-action/init` and `analyze` in `.github/workflows/codeql.yml` to commit SHA `536ab0cf61cdc964bbc218ac93b5274e7c297b2c` (`# v4.39.7`) and added a PR-cancelling `concurrency` group. |
| `P2-2` | Fixed | Added strict `^v[0-9]+\.[0-9]+\.[0-9]+([.-][0-9A-Za-z.-]+)?$` tag format validation in `.github/workflows/release.yml` before building `ZIP_NAME` or comparing versions. |
| `P2-3` | Fixed | Updated `docs/dev/LIVE_GATEWAY_TESTS.md` (`HW-1` to `HW-15`, moved `42007..42009` from "Never write" to documented allowed writes on released units while keeping `42006` forbidden, updated T-7 error text to `"could not open gateway connection"`, and corrected `write_registers` stop-on-first-failure default). |
| `P2-4` | Fixed | Updated `README.md`, `docs/CONTROLS.md`, and `docs/DIAGNOSTICS.md` (`**Change profile**` UI label, `O/VOC-AUL` derived entities, `UTC clock == 0` rejection, bridge-local `401xx`/`modbus_slave_id` availability and `last_successful_update` exclusion, and the 4 optional gateway thermal sensors in the gateway diagnostics table). |
| `P3-1` | Fixed | Updated all seven outdated implementation notes in `docs/dev/DEVELOPER.md` to match Phase 01–10 behavior. |
| `P3-2` | Fixed | Refreshed `docs/dev/INTEGRATION_QUALITY_SCALE.md` verification date and coverage metrics (`1,896` tests, `99.14%`, 30/47 modules at 100%) and updated `docs/dev/TODO.md` status header to `6.0.1`. |
| `P3-3` | Fixed | Added `persist-credentials: false` to read-only `actions/checkout` steps in `ci.yml`, `codeql.yml`, and `release.yml` (`verify_ci`), and added the `hygiene` target to `Makefile` (`make check`). |
| `P3-4` | Fixed | Aligned `.github/pull_request_template.md` changelog checklist entry from ``## [Unreleased]`` to ``## Unreleased``. |

## Comprehensive Review Executive Summary (Phases 01–12)

Across all 12 phases on branch `chore/comprehensive-review` (branched from
`main` at `c840f4d`, baseline `v6.0.1`), every production module, test module,
hardware tool, translation/metadata asset, documentation file, and CI workflow
was audited bottom-up:

| Phase | Area | Report | Findings (P1 / P2 / P3 / P4 / P5) | Status |
| --- | --- | --- | --- | --- |
| 01 | Transport, Connection Models & Register Blocks | [Phase 01](2026-12-17-phase-01-transport-and-blocks.md) | 7 (1 / 3 / 2 / 0 / 1) + `utc_clock == 0` | Fixed |
| 02 | Modbus Client, Mode Codec & Discovery Helpers | [Phase 02](2026-12-17-phase-02-client-codec-discovery.md) | 9 (0 / 5 / 3 / 1 / 0) | Fixed |
| 03 | Coordinator Core, Scheduler & Read Health | [Phase 03](2026-12-17-phase-03-coordinator-scheduler-health.md) | 12 (0 / 7 / 3 / 1 / 1) | Fixed |
| 04 | Write Orchestration, Overlays, Confirmation & Services | [Phase 04](2026-12-17-phase-04-writes-overlays-services.md) | 14 (0 / 8 / 4 / 1 / 1) | Fixed |
| 05 | Config, Options & Subentry Flows | [Phase 05](2026-12-17-phase-05-config-options-subentry-flows.md) | 7 (1 / 2 / 2 / 1 / 1) | Fixed |
| 06 | Lifecycle, Migration, Identity, Units & Repairs | [Phase 06](2026-12-17-phase-06-lifecycle-migration-repairs.md) | 10 (0 / 4 / 5 / 1 / 0) | Fixed |
| 07 | Entity Base, Control Platforms & Automations | [Phase 07](2026-12-17-phase-07-entities-controls-automations.md) | 8 (0 / 1 / 5 / 2 / 0) | Fixed |
| 08 | Sensor & Binary Sensor Platforms, Psychrometrics & Energy | [Phase 08](2026-12-17-phase-08-sensors-psychrometrics-thermal.md) | 10 (0 / 3 / 5 / 2 / 0) | Fixed |
| 09 | Diagnostics, Cumulative Telemetry & System Health | [Phase 09](2026-12-17-phase-09-diagnostics-telemetry-health.md) | 9 (0 / 4 / 4 / 1 / 0) | Fixed |
| 10 | Translations, Icons, Metadata & Quality Scale (IQS) | [Phase 10](2026-12-17-phase-10-translations-icons-metadata-iqs.md) | 9 (0 / 3 / 5 / 1 / 0) | 8 fixed; `P3-5` informational |
| 11 | Test Suite Quality, Mock Fidelity & Hardware Tools | [Phase 11](2026-12-18-phase-11-tests-mocks-and-tools.md) | 10 (0 / 4 / 3 / 3 / 0) | Fixed |
| 12 | Documentation, CI/CD, Security & Final Verification | [Phase 12](2026-12-18-phase-12-docs-ci-security-and-final-verification.md) | 8 (0 / 4 / 4 / 0 / 0) | Fixed |
| **Total** | **Full repository** | **12 reports** | **113 (2 P1, 48 P2, 45 P3, 14 P4, 4 P5)** | **112 resolved (+ `utc_clock == 0`), 1 informational** |

### Deferred & Open Backlog Items

- **Informational (not actionable without external assets):** Phase 10 `P3-5`
  (original vector artwork needed to regenerate higher-resolution `brand/`
  assets for a future Core `brands` PR).
- **Non-hardware `TODO` items ([TODO.md](../TODO.md)):** `TODO-1`, `TODO-2`,
  `TODO-5`, `TODO-7`, and `TODO-8` remain intentionally open.
- **Hardware-gated backlog items ([HARDWARE_BACKLOG.md](../HARDWARE_BACKLOG.md)):**
  `HW-3` (parked), `HW-4`, `HW-6`, `HW-7`, `HW-8`, `HW-10`, `HW-11`, `HW-12`,
  `HW-13`, `HW-14`, and `HW-15` remain gated on live gateway/unit hardware
  measurements and were left intact per the hardware guardrails.

### Final Cross-Cutting Verification

- `ruff format --check custom_components tests tools` — passed (106 files).
- `ruff check custom_components tests tools` — passed.
- `mypy` (`strict = true`) — 0 issues across 47 source files.
- `pyright@1.1.414` (`custom_components`, `tests`, `tools`) — 0 errors,
  0 warnings.
- `markdownlint-cli2@0.24.0` across all 46 tracked `.md` files — 0 issues.
- Repository hygiene (`make hygiene` / `ci.yml` check) — CodeQL workflow
  present, 0 unexpected executable bits, 0 CRLF index files, 0 broken relative
  links or heading anchors.
- `pytest -n auto --dist worksteal --cov --cov-report=term` — **1,896 passed**
  (0 skipped), **153 snapshots passed**, **99.14% total statement + branch
  coverage** (30 of 47 production modules at 100%, remaining modules `>= 97%`).
