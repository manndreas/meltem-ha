# Comprehensive Review Action Plan: `meltem-ha` (v6.0.1)

Plan date: **2026-12-17**
Baseline: `main` at `v6.0.1` (`c840f4d`)
Working branch: `chore/comprehensive-review`

## Purpose and Scope

Since the last full review at `v4.2.0`
([2026-10-16-architecture-and-code-review.md](../reviews/2026-10-16-architecture-and-code-review.md)),
`meltem-ha` has grown substantially through `v5.0.0`, `v5.1.0`, and `v6.0.1`:
config subentries per unit, raw RTU-over-TCP and Modbus TCP/MBAP transports,
split air-quality reads, ventilation service actions (`set_airflow`,
`set_cross_ventilation`), psychrometric and thermal-energy `RestoreSensor`
entities, writable external-input numbers, interactive missing-sensor repairs,
cumulative diagnostics with reset, and network-capable CLI tools.

The codebase currently spans:

- **Integration code:** 47 Python modules (~13,051 LOC) under
  `custom_components/meltem_ventilation/`, plus `manifest.json`, `icons.json`,
  `strings.json`, 10 translation files, YAML schemas, and brand assets
- **Test suite:** 44 Python test modules (~24,700 LOC) plus entity and
  diagnostics snapshots
- **Hardware and simulation tools:** 15 Python modules (~4,500 LOC) under `tools/`
- **Documentation and CI:** 7 user guides, 10 developer docs, 8 manufacturer
  reference docs, `Makefile`, `pyproject.toml`, `hacs.json`, and 3 GitHub
  Actions workflows

Reviewing everything in a single pass risks shallow findings and unwieldy
changes. This plan divides the entire repository into **12 sequential,
bottom-up review phases** so that each phase stays focused (~600–2,000 LOC of
production code), builds on verified lower-layer invariants, and implements and
validates its findings before moving on.

## Review Methodology and Guardrails

### Severity Scale

Every finding recorded during a phase is prioritized using the same scale as
the `v4.2.0` review:

- **P1 — Critical:** Broken state machines, race conditions, data corruption,
  unsafe Modbus writes, or availability deadlocks.
- **P2 — High:** Protocol or hardware mismatches, incorrect physical formulas,
  silent data loss, or broken upgrade/migration paths.
- **P3 — Medium:** Event loop, lock contention, lifecycle/cleanup risks,
  resource leaks, or security/redaction weaknesses.
- **P4 — Test Quality:** Mock tautologies, fake/real divergence, missing edge
  cases, or false confidence despite high line/branch coverage.
- **P5 — Quality Scale, UX & Maintenance:** Home Assistant Integration Quality
  Scale (IQS) gaps, translation/schema inconsistencies, documentation drift,
  maintainability, and CI hygiene.

### Hardware and Repository Guardrails

All reviews and fixes must respect the repository rules in
[AGENTS.md](../../../AGENTS.md) and [CONTRIBUTING.md](../../../CONTRIBUTING.md):

1. **Preserve documented hardware quirks:** Never remove or alter behavior
   backed by [MELTEM.md](../MELTEM.md) or [DEVELOPER.md](../DEVELOPER.md)
   without hardware evidence.
2. **Keep `register_ranges` conservative:** Do not merge or widen register read
   blocks unless backed by a gateway benchmark (guarded by the parity test in
   `tests/components/meltem_ventilation/test_modbus_client.py`).
3. **Separate code bugs from hardware unknowns:** Findings that require a live
   `M-WRG-GW` check go into [HARDWARE_BACKLOG.md](../HARDWARE_BACKLOG.md) and
   [LIVE_GATEWAY_TESTS.md](../LIVE_GATEWAY_TESTS.md) instead of speculative
   code changes.
4. **Keep `tools/_link.py` aligned with `const.py`:** Verified by
   `test_tools.py`.
5. **Maintain CI standards on every phase:** Keep `make check` green (`ruff`,
   `mypy --strict`, `pyright`, `markdownlint-cli2`, and `pytest` with the
   `>= 98%` branch coverage gate).
6. **Do not bump release versions during review phases:** Record user-visible
   fixes under a `## Unreleased` section in [CHANGELOG.md](../../../CHANGELOG.md).

## Standard Per-Phase Execution Loop

Each phase follows the same six steps:

1. **Deep Audit:** Inspect every file in the phase scope against lower-layer
   contracts, hardware notes, Home Assistant APIs, and matching tests.
2. **Report Findings:** Write a dated phase review document under
   `docs/dev/reviews/` (e.g., `2026-12-XX-phase-01-transport-and-blocks.md`)
   with exact file/line references, triggering sequences, concrete impact, and
   proposed fixes.
3. **Approval Checkpoint:** Present the phase summary and proposed fixes for
   user review and sign-off (confirming any tradeoffs, breaking-change
   avoidance, or scope deferrals) before editing production code.
4. **Implement Findings:** Fix approved P1–P5 items in priority order, starting
   with reproducing regression tests for behavioral bugs. Update snapshots only
   for intended changes and review snapshot diffs line by line. Update
   `CHANGELOG.md` and affected docs in the same pass.
5. **Validate:** Run targeted tests while iterating, then run the full local CI
   mirror (`make check`) before concluding the phase.
6. **Record & Commit:** Update the Phase Progress Tracker below and the phase
   review status table, commit cleanly with Conventional Commits, and wait for
   confirmation (or continue as agreed) before starting the next phase.

### Branching and PR Strategy

Agreed workflow: **Option B** — execute all 12 phases as sequential,
cleanly scoped commits on `chore/comprehensive-review` and open one combined
PR at the end, pausing at the **Approval Checkpoint** (Step 3) after each
phase review before implementing fixes.

## Phase Progress Tracker

| Phase | Area | Prod LOC | Status | Review Report | Notes |
| --- | --- | --- | --- | --- | --- |
| 01 | Transport, Connection Models & Register Blocks | ~2,004 | Done | [Phase 01](../reviews/2026-12-17-phase-01-transport-and-blocks.md) | 7 findings + `utc_clock == 0` fixed & validated |
| 02 | Modbus Client, Mode Codec & Discovery Helpers | ~1,633 | Done | [Phase 02](../reviews/2026-12-17-phase-02-client-codec-discovery.md) | 9 findings (P2-1..P4-1) fixed & validated |
| 03 | Coordinator Core, Scheduler & Read Health | ~2,540* | Done | [Phase 03](../reviews/2026-12-17-phase-03-coordinator-scheduler-health.md) | 12 findings (P2-1..P2-7, P3-1..P3-3, P5-1, P4-1) fixed & validated |
| 04 | Write Orchestration, Overlays, Confirmation & Services | ~1,263* | Done | [Phase 04](../reviews/2026-12-17-phase-04-writes-overlays-services.md) | 14 findings (P2-1..P2-8, P3-1..P3-4, P5-1, P4-1) fixed & validated |
| 05 | Config, Options & Subentry Flows | ~1,642 | Done | [Phase 05](../reviews/2026-12-17-phase-05-config-options-subentry-flows.md) | 7 findings (P1-1, P2-1..P2-2, P3-1..P3-2, P5-1, P4-1) fixed & validated |
| 06 | Lifecycle, Migration, Identity, Units & Repairs | ~1,045 | Done | [Phase 06](../reviews/2026-12-17-phase-06-lifecycle-migration-repairs.md) | 10 findings (P2-1..P2-4, P3-1..P3-5, P4-1) fixed & validated |
| 07 | Entity Base, Control Platforms & Automations | ~966 | Done | [Phase 07](../reviews/2026-12-17-phase-07-entities-controls-automations.md) | 8 findings (P2-1, P3-1..P3-5, P4-1..P4-2) fixed & validated |
| 08 | Sensor & Binary Sensor Platforms, Psychrometrics & Energy | ~1,554 | Done | [Phase 08](../reviews/2026-12-17-phase-08-sensors-psychrometrics-thermal.md) | 10 findings (P2-1..P2-3, P3-1..P3-5, P4-1..P4-2) fixed & validated |
| 09 | Diagnostics, Cumulative Telemetry & System Health | ~604 | Done | [Phase 09](../reviews/2026-12-17-phase-09-diagnostics-telemetry-health.md) | 9 findings (P2-1..P2-4, P3-1..P3-4, P4-1) fixed & validated |
| 10 | Translations, Icons, Metadata & Quality Scale (IQS) | Assets | Done | [Phase 10](../reviews/2026-12-17-phase-10-translations-icons-metadata-iqs.md) | 8 actionable findings (P2-1..P2-3, P3-1..P3-4, P4-1) fixed & validated; P3-5 informational |
| 11 | Test Suite Quality, Mock Fidelity & Hardware Tools | Tools/Tests | Done | [Phase 11](../reviews/2026-12-18-phase-11-tests-mocks-and-tools.md) | 10 findings (P2-1..P2-4, P3-1..P3-3, P4-1..P4-3) fixed & validated |
| 12 | Documentation, CI/CD, Security & Final Verification | Docs/CI | Done | [Phase 12](../reviews/2026-12-18-phase-12-docs-ci-security-and-final-verification.md) | 8 findings (P2-1..P2-4, P3-1..P3-4) fixed & final `make check` validated |

\* `coordinator.py` (1,688 LOC) is reviewed across Phases 3 and 4 by
responsibility (read/scheduling/availability in Phase 3; write
orchestration/confirmation/overlay interactions in Phase 4).

## Detailed Phase Breakdown

### Phase 01 — Transport, Connection Models, Register Blocks & Hardware Contract

- **Production files (~2,004 LOC):**
  - `custom_components/meltem_ventilation/const.py` (582)
  - `custom_components/meltem_ventilation/models.py` (360)
  - `custom_components/meltem_ventilation/gateway_connection.py` (188)
  - `custom_components/meltem_ventilation/device/__init__.py` (12)
  - `custom_components/meltem_ventilation/device/components.py` (262)
  - `custom_components/meltem_ventilation/device/device.py` (256)
  - `custom_components/meltem_ventilation/device/transport.py` (344)
- **Tests in scope:** `test_gateway_connection.py`, `test_transport.py`,
  `test_serial_protocol.py`, `test_rtu_tcp_protocol.py`.
- **Reference docs:** `docs/dev/MELTEM.md`, `docs/dev/HARDWARE_BACKLOG.md`,
  `docs/dev/reference/modbus.md`, `docs/dev/reference/models.md`.
- **Review focus:**
  - Serial RTU, raw RTU-over-TCP (`socket://`), and Modbus TCP/MBAP connection
    modeling, endpoint normalization, unique-ID stability, and validation edge
    cases (IPv6, hostnames, port bounds, legacy serial config entries).
  - `TransportPolicy` retry, timeout, inter-request gap, unit quarantine,
    shared serial port contention, and transport counter accuracy.
  - Register block definitions (`register_ranges`) across all 7 profiles,
    specifically verifying the `v6.0.1` split air-quality blocks (`-F`/`-FC`
    vs `O/VOC-AUL`) and ensuring unfitted registers are never read in combined
    blocks.
  - Sentinel filtering (`NaN`, `239`, `32767`), `PLAUSIBLE_RANGES`, signed vs
    unsigned register decoding, and word-order assumptions.
  - Redaction and formatting helpers for serial paths and short network
    hostnames.

### Phase 02 — Modbus Client, Mode Codec & Discovery Helpers

- **Production files (~1,633 LOC):**
  - `custom_components/meltem_ventilation/modbus_client.py` (988)
  - `custom_components/meltem_ventilation/mode_codec.py` (203)
  - `custom_components/meltem_ventilation/modbus_helpers.py` (442)
- **Tests in scope:** `test_modbus_client.py`, `test_modbus_client_runtime.py`,
  `test_modbus_helpers.py`.
- **Review focus:**
  - Room state reads across groups (`flow`, `temperature`, `air_quality`,
    `status`, `thresholds`, `external_input`), ensuring partial block failures
    are surfaced accurately without silently swallowing Modbus errors or
    breaking unaffected groups (regression check on `v4.2.0` P1-1 and `v6.0.1`
    `outdoor_air_temperature` / `air_quality` fixes).
  - Write sequences for balanced, unbalanced, quick-select, sensor-controlled,
    intensive, threshold, and external-input registers (`41120..41124`,
    `41132`, `42000..42009`).
  - `mode_codec.py` airflow scaling between `M-WRG-S` and `M-WRG-II`,
    status-map decoding (`41100..41102`), unknown/app-program code handling,
    and edge cases around `> 200` encodings (cross-checking `HW-3` and
    `TODO-8`).
  - Gateway discovery, unit probing, device cache keying by `(slave, profile)`,
    connection open/close lifecycle, and exception classification (`0x02`,
    `0x05`, `0x0A`, `0x0B`, timeout, connection reset, late replies).

### Phase 03 — Coordinator Core, Polling Scheduler & Read Health

- **Production files (~2,540 LOC, read/scheduler portion of `coordinator.py`):**
  - `custom_components/meltem_ventilation/coordinator.py` (1,688 — scheduler,
    read jobs, backoff, availability, lifecycle, gateway lock)
  - `custom_components/meltem_ventilation/polling.py` (210)
  - `custom_components/meltem_ventilation/read_health.py` (271)
  - `custom_components/meltem_ventilation/room_runtime.py` (33)
  - `custom_components/meltem_ventilation/gateway_reads.py` (338)
- **Tests in scope:** `test_coordinator_scheduler.py`,
  `test_coordinator_and_config_helpers.py`, `test_read_health.py`,
  `test_optional_gateway_reads.py`, `test_coordinator_integration.py` (read and
  availability cases).
- **Review focus:**
  - Custom poll scheduler fairness across 1..N rooms, request-rate cap
    enforcement, dynamic rate-change rescheduling, and starvation prevention
    under high room counts or slow bridges.
  - Exponential gateway backoff, single-unit failure counters vs gateway-level
    failures, silence detection (`ROOM_SILENT_AFTER_SECONDS`), and
    `log-when-unavailable` transition accuracy (no side effects on reads).
  - Read-health group freshness, stale expiration, and quarantine/recovery
    pauses.
  - `OnDemandReads` subscription tracking, cache expiry, and ensuring optional
    gateway/room reads never run when no entity or diagnostic check needs them.
  - Cancellation safety, shutdown cleanup, background timer handles, and
    device-registry version update throttling.

### Phase 04 — Write Orchestration, Optimistic Overlays, Confirmation & Services

- **Production files (~1,263 LOC + write orchestration in `coordinator.py`):**
  - `custom_components/meltem_ventilation/write_confirmation.py` (425)
  - `custom_components/meltem_ventilation/overlay.py` (137)
  - `custom_components/meltem_ventilation/levels.py` (182)
  - `custom_components/meltem_ventilation/services.py` (319)
  - `custom_components/meltem_ventilation/services.yaml`
  - Write paths in `custom_components/meltem_ventilation/coordinator.py`
- **Tests in scope:** `test_coordinator_writes.py`,
  `test_write_confirmation.py`, `test_services.py`,
  `test_coordinator_integration.py` (write cases).
- **Review focus:**
  - Concurrency between scheduled polls, user entity writes, and multi-room
    service actions under the gateway lock.
  - Write behavior during unit read quarantine and during gateway backoff
    (including immediate polling resumption when a post-write readback
    succeeds, and skipping readback after a connection-open failure).
  - Optimistic overlay settling, timestamp monotonicity, small-step (`±1..2%`)
    writes, rapid A→B→A overrides, and balanced target readback carry-over
    (regression check on `v4.2.0` P1-2, P1-3, P1-4).
  - `write_confirmation.py` state transitions, uncertain-airflow marking,
    fallback notices, and clearing of stale unconfirmed warnings.
  - `set_airflow` and `set_cross_ventilation` input validation, target
    resolution (area/device/entity), multi-unit airflow balancing math,
    frost-protection guards, partial-failure semantics across rooms, and
    translated `ServiceValidationError` / `HomeAssistantError` behavior.

### Phase 05 — Config, Options & Subentry Flows

- **Production files (~1,642 LOC):**
  - `custom_components/meltem_ventilation/config_flow.py` (368)
  - `custom_components/meltem_ventilation/options_flow.py` (391)
  - `custom_components/meltem_ventilation/subentry_flow.py` (254)
  - `custom_components/meltem_ventilation/flow_helpers.py` (629)
- **Tests in scope:** `test_config_flow.py`, `test_options_flow.py`,
  `test_subentry_flow.py`, `test_flow_helpers.py`.
- **Review focus:**
  - User setup, USB discovery, and Reconfigure flows across all three
    transports (USB serial, RTU over TCP, Modbus TCP/MBAP), ensuring
    `unique_id` normalization prevents duplicate entries and Reconfigure
    preserves config-entry ID, unit subentries, and entity IDs.
  - Temporary client creation and guaranteed teardown in `finally` blocks on
    errors, cancellations, or aborts.
  - Options flow: request-rate updates, gateway rescan detection of added and
    missing units, explicit user confirmation before removing missing units,
    and interaction with an active coordinator (lock/port sharing during
    rescan!).
  - Subentry flows: adding newly paired units, reconfiguring a unit's profile,
    handling concurrent gateway unavailability, and form schema/default
    correctness.

### Phase 06 — Integration Lifecycle, Migration, Identity, Units & Repair Flows

- **Production files (~1,045 LOC):**
  - `custom_components/meltem_ventilation/__init__.py` (336)
  - `custom_components/meltem_ventilation/platforms.py` (21)
  - `custom_components/meltem_ventilation/units.py` (93)
  - `custom_components/meltem_ventilation/identifiers.py` (49)
  - `custom_components/meltem_ventilation/migration.py` (192)
  - `custom_components/meltem_ventilation/new_units.py` (78)
  - `custom_components/meltem_ventilation/missing_sensors.py` (114)
  - `custom_components/meltem_ventilation/repairs.py` (162)
- **Tests in scope:** `test_init.py`, `test_new_units.py`,
  `test_missing_sensors.py`.
- **Review focus:**
  - `async_setup`, `async_setup_entry`, `async_unload_entry`,
    `async_remove_config_entry_device`, and reload error handling: verify no
    leaked listeners, clients, tasks, or services when setup fails partway.
  - `migration.py`: idempotency and safety of config-entry migrations from
    legacy schemas (`1.x` → `2.x` subentries, options rate migration, `6.0.0`
    external-input `sensor` → `number` entity-registry cleanup).
  - `identifiers.py` and `units.py`: unique-ID stability, device-identifier
    consistency, and subentry-to-`RoomConfig` mapping edge cases.
  - `new_units.py`, `missing_sensors.py`, and `repairs.py`: hourly discovery
    scheduling, false-positive prevention on transient read errors, repair
    issue creation/auto-clearing, and interactive profile-change repair flow
    (reloading cleanly and cleaning up obsolete entities).

### Phase 07 — Entity Base, Control Platforms & Automations

- **Production files (~966 LOC + YAML):**
  - `custom_components/meltem_ventilation/entity.py` (242)
  - `custom_components/meltem_ventilation/fan.py` (200)
  - `custom_components/meltem_ventilation/select.py` (114)
  - `custom_components/meltem_ventilation/switch.py` (66)
  - `custom_components/meltem_ventilation/number.py` (204)
  - `custom_components/meltem_ventilation/button.py` (48)
  - `custom_components/meltem_ventilation/automation.py` (32)
  - `custom_components/meltem_ventilation/trigger.py` (30)
  - `custom_components/meltem_ventilation/condition.py` (30)
  - `custom_components/meltem_ventilation/triggers.yaml`
  - `custom_components/meltem_ventilation/conditions.yaml`
- **Tests in scope:** `test_fan_platform.py`, `test_select_platform.py`,
  `test_switch_platform.py`, `test_number_platform.py`,
  `test_button_platform.py`, `test_platform_matrix.py`,
  `test_entity_descriptions.py` (control entities).
- **Review focus:**
  - `room_has_entity` as the single source of truth across all 7 profiles and
    platforms (`entity.py` vs platform setup).
  - `PARALLEL_UPDATES = 0`, `has_entity_name = True`, availability semantics
    for control vs read-dependent entities, and `DeviceInfo` attributes.
  - `fan.py`: directional supply/extract fans, percentage ↔ native `m³/h`
    conversion and rounding, `RestoreEntity` speed memory across restarts,
    `turn_on`/`turn_off`/`set_percentage` edge cases (0%, low speeds, sensor
    modes, cross-ventilation).
  - `select.py`, `switch.py`, `number.py`, `button.py`: mode/preset/intensive
    conflicts, per-series humidity/CO2 threshold bounds, external-input
    (`42007..42009`) step normalization and readback confirmation, and
    diagnostic-counter reset button behavior.
  - `automation.py`, `trigger.py`, `condition.py`, and YAML definitions:
    Home Assistant target/behavior/`for` semantics and entity-availability
    handling for the filter-change trigger and condition.

### Phase 08 — Sensor & Binary Sensor Platforms, Psychrometrics & Thermal Energy

- **Production files (~1,554 LOC):**
  - `custom_components/meltem_ventilation/sensor.py` (888)
  - `custom_components/meltem_ventilation/binary_sensor.py` (210)
  - `custom_components/meltem_ventilation/environment.py` (172)
  - `custom_components/meltem_ventilation/thermal_energy.py` (284)
- **Tests in scope:** `test_sensor_platform.py`,
  `test_binary_sensor_platform.py`, `test_environment.py`,
  `test_snapshots.py` (entity snapshots).
- **Review focus:**
  - Psychrometric formulas in `environment.py`: absolute humidity calculation,
    dehumidification readiness conditions/hysteresis, edge temperatures
    (sub-zero outdoor air, extreme humidity), and `None`/missing-input safety.
  - Thermal calculations in `thermal_energy.py`: air density/specific heat
    assumptions, heat recovery efficiency (`%`) clamping and division-by-zero
    guards (when indoor ≈ outdoor temperature), heat recovery/loss power (`W`)
    sign conventions, and `kWh` integration accuracy.
  - `RestoreSensor` energy integrators: restart restoration, stale/unavailable
    gap capping (avoiding giant energy spikes after outages or clock jumps),
    monotonicity for `SensorStateClass.TOTAL_INCREASING` in Home Assistant's
    Energy dashboard, and unit/gateway aggregate totals consistency.
  - Multi-group availability (`temperature` + `air_quality` for derived
    humidity/dehumidification/thermal entities), `device_class`, `state_class`,
    `entity_category`, `entity_registry_enabled_default`, suggested display
    precision, and read-health extra state attributes.

### Phase 09 — Diagnostics, Cumulative Telemetry & System Health

- **Production files (~604 LOC):**
  - `custom_components/meltem_ventilation/diagnostics.py` (215)
  - `custom_components/meltem_ventilation/cumulative_diagnostics.py` (298)
  - `custom_components/meltem_ventilation/system_health.py` (91)
- **Tests in scope:** `test_diagnostics_and_system_health.py`,
  `test_cumulative_diagnostics.py`, `test_snapshots.py` (diagnostics
  snapshots).
- **Review focus:**
  - Completeness of PII/secret redaction across diagnostics downloads, System
    Health, and Read Health error strings (serial paths, network hostnames/IPs,
    short hostnames, app setup codes, ensuring gateway credential registers
    `41030..41098` are never exposed).
  - Counter ordering relative to live discovery reads (regression check on
    `v4.2.0` P3-1) and per-unit write-confirmation diagnostics payload.
  - `cumulative_diagnostics.py` `Store` persistence: write throttling/debounce,
    corrupt/future-version storage recovery, reset race conditions with active
    polls, and clean flush on shutdown.
  - `system_health.py`: non-blocking execution, multi-entry/unloaded-entry
    handling, and accurate connection/availability reporting.

### Phase 10 — Translations, Icons, Metadata & Integration Quality Scale (IQS)

- **Files in scope:**
  - `custom_components/meltem_ventilation/manifest.json`
  - `hacs.json`
  - `custom_components/meltem_ventilation/icons.json`
  - `custom_components/meltem_ventilation/strings.json`
  - `custom_components/meltem_ventilation/translations/{ar,de,en,es,fr,it,pl,pt,tr,uk}.json`
  - `custom_components/meltem_ventilation/brand/{icon,logo}.png`
  - `docs/dev/INTEGRATION_QUALITY_SCALE.md`
- **Tests in scope:** `test_entity_descriptions.py`, `test_snapshots.py`.
- **Review focus:**
  - Automated and manual parity check across `strings.json` and all 10
    translation files: missing/extra keys, mismatched `{placeholder}` names,
    untranslated English fallbacks, stale serial-only wording, and terminology
    consistency with Meltem manuals.
  - `icons.json` completeness against all entity translation keys (leaving
    device-class icons to HA defaults).
  - `manifest.json` & `hacs.json` compliance (Home Assistant `2026.11.0`,
    dependencies, USB matchers, `single_config_entry`, `loggers`, Hassfest and
    HACS requirements).
  - Fresh audit of `docs/dev/INTEGRATION_QUALITY_SCALE.md` against the `v6.0.1`
    codebase across Bronze, Silver, Gold, and Platinum rules.

### Phase 11 — Test Suite Quality, Mock Fidelity & Hardware Tools

- **Files in scope:**
  - All 15 scripts under `tools/` (~4,500 LOC), including `mock_gateway.py`,
    `_mock_model.py`, `_link.py`, `_pymodbus_compat.py`, and benchmark/probe/
    write scripts
  - Test infrastructure: `tests/components/meltem_ventilation/{common.py,conftest.py,_coordinator_test_helpers.py,_flow_helpers.py,_windows_shims.py}`
  - Tool and mock tests: `test_mock_gateway.py`, `test_mock_gateway_model.py`,
    `test_tools.py`, plus cross-suite sampling of all platform/coordinator tests
- **Review focus:**
  - **Mock fidelity (P4):** Check whether `FakeCoordinatorClient`,
    `mock_coordinator`, `mock_gateway.py`, and `_mock_model.py` accurately
    reflect real `MeltemModbusClient` and `M-WRG-GW` behavior (exceptions,
    timing, read-health side effects, MBAP bridge exception codes `0x0A`/`0x0B`,
    late-reply fault injection).
  - **Test blind spots:** Identify high-risk branches masked by mocks,
    cross-platform (`macOS`/`Linux`/`Windows`) assumptions, flaky timing
    assertions, and missing end-to-end integration tests with the real client.
  - **Hardware tools safety:** Audit write guards in `tools/` (blocking writes
    to gateway unit ID `1`, broadcast `0`, and bus-configuration registers),
    CLI argument validation, exit codes, and `_link.py` ↔ `const.py` parity.

### Phase 12 — Documentation, CI/CD, Security & Final Cross-Cutting Verification

- **Files in scope:**
  - User docs: `README.md`, `SUPPORT.md`, `CHANGELOG.md`, `CONTRIBUTING.md`,
    `docs/{AUTOMATION_EXAMPLES,CONDITION_FILTER_CHANGE_DUE,CONTROLS,DIAGNOSTICS,REMOVE_INTEGRATION,SETUP,TRIGGER_FILTER_CHANGE_DUE}.md`
  - Developer docs: `AGENTS.md`,
    `docs/dev/{DEVELOPER,MELTEM,TODO,HARDWARE_BACKLOG,LIVE_GATEWAY_TESTS,MOCK_GATEWAY}.md`
  - CI/CD & repo config: `.github/workflows/{ci,codeql,release}.yml`,
    `.github/dependabot.yml`, `.github/ISSUE_TEMPLATE/*`,
    `.github/pull_request_template.md`, `Makefile`, `pyproject.toml`,
    `requirements-test.txt`, `.editorconfig`, `.gitattributes`,
    `.markdownlint-cli2.jsonc`
- **Review focus:**
  - Documentation accuracy against the reviewed `v6.0.1` + post-review code
    (defaults, entity lists, service schemas, troubleshooting steps, internal
    relative links, anchor validity, and `CHANGELOG.md` `## Unreleased`
    completeness).
  - CI/CD & supply-chain security: pinned GitHub Actions SHAs, least-privilege
    `permissions`, CodeQL coverage, `requirements-test.txt` alignment with HA
    `2026.11.0`, Ruff/mypy/Pyright configuration gaps, and release workflow
    checks.
  - Final cross-cutting audit: run the full `make check` suite, verify zero
    untracked/stray artifacts, and write a concise executive summary linking
    all 12 phase reports and any deferred `TODO` or `HW` backlog items.

## Current Checkpoint

**All 12 phases complete** — 112 of 113 findings resolved (plus Phase 01
`utc_clock == 0` hardening; Phase 10 `P3-5` remains informational), full
cross-cutting verification green (`1,896` tests, `99.14%` statement + branch
coverage, 30 of 47 modules at 100%). See the Executive Summary in
[Phase 12](../reviews/2026-12-18-phase-12-docs-ci-security-and-final-verification.md#comprehensive-review-executive-summary-phases-0112).
Branch `chore/comprehensive-review` is ready for final review and PR creation.
