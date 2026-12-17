# Phase 03 Review: Coordinator Core, Polling Scheduler & Read Health

Review date: **2026-12-17**
Reviewed state: `v6.0.1` + Phase 01–02 fixes (`c3d65e9` on `chore/comprehensive-review`)
Action plan: [2026-12-17-comprehensive-review-plan.md](../plans/2026-12-17-comprehensive-review-plan.md#phase-03--coordinator-core-polling-scheduler--read-health)

## Scope Reviewed

- **Production modules (~2,540 LOC; read/scheduler side of `coordinator.py`):**
  - `custom_components/meltem_ventilation/coordinator.py` (scheduler, read jobs,
    backoff, availability, lifecycle, gateway lock, shared diagnostic timers,
    post-write readback recovery)
  - `custom_components/meltem_ventilation/polling.py`
  - `custom_components/meltem_ventilation/read_health.py`
  - `custom_components/meltem_ventilation/room_runtime.py`
  - `custom_components/meltem_ventilation/gateway_reads.py`
- **Tests cross-checked:** `test_coordinator_scheduler.py`,
  `test_coordinator_and_config_helpers.py`, `test_read_health.py`,
  `test_optional_gateway_reads.py`, and read/availability cases in
  `test_coordinator_integration.py`.
- **Cross-layer callers & contracts verified:** `__init__.py`, `entity.py`,
  `models.py`, `const.py`, `modbus_client.py`, `modbus_helpers.py`,
  `new_units.py`, `missing_sensors.py`, `options_flow.py`, `subentry_flow.py`,
  `diagnostics.py`.
- **Reference docs cross-checked:** `docs/DIAGNOSTICS.md`, `docs/dev/MELTEM.md`.

## Findings Summary

| ID | Severity | Area | Summary | Status |
| --- | --- | --- | --- | --- |
| P2-1 | P2 | `coordinator.py` | Silent-unit recovery leaves `flow` stretched to 60 s (`SILENT_ROOM_POLL_SECONDS`), causing a guaranteed 30 s availability flap after recovery | Fixed |
| P2-2 | P2 | `gateway_reads.py` | `OptionalGatewayRead` completion can overwrite cleared state and invoke `_on_value` after concurrent disable; cancel-by-disable still signals `attempted=True` | Fixed |
| P2-3 | P2 | `gateway_reads.py` | `OptionalGatewayRead` treats `MeltemReadQuarantinedError` as a failure (60 s..3600 s backoff, burns rate-limit slot, starves sibling room reads) | Fixed |
| P2-4 | P2 | `coordinator.py` | `last_successful_room_update()` includes bridge-local `401xx` RF groups, advancing every 60 s even while a unit is powered off | Fixed |
| P2-5 | P2 | `read_health.py`, `coordinator.py` | `record_read_failures()` records `last_error_timed_out=False` for raised connection/link errors, misclassifying optional and never-read groups | Fixed |
| P2-6 | P2 | `coordinator.py`, `models.py` | Scheduled poll jobs skipped during a 5 s read quarantine are pushed out by their full interval (up to 1 hour) and consume a rate-limit slot | Fixed |
| P2-7 | P2 | `coordinator.py` | Successful post-write readback clears gateway backoff but does not reset `runtime.read_failures` or log room recovery | Fixed |
| P3-1 | P3 | `coordinator.py` | `optional_rejection` inspects `plan.read_groups()` instead of recorded failing groups, so a refused `fan_hours` read increments `read_failures` when `hours` is backed off | Fixed |
| P3-2 | P3 | `gateway_reads.py` | `OptionalGatewayRead` retains stale `_failures` backoff across disable/re-enable (`_SharedTimerListeners` verified intentionally entity-owned) | Fixed |
| P3-3 | P3 | `coordinator.py` | Optional gateway reads still fire on `job is None` / skipped ticks during active gateway backoff, and rate-limited startup ticks overwrite the 5 s startup throttle | Fixed |
| P5-1 | P5 | `read_health.py` | Precompute O(1) entity-to-group map in `read_group_for_entity()` and include `last_success_monotonic` in `mode_read_since()` | Fixed |
| P4-1 | P4 | Phase 03 tests | Missing regression and boundary tests for the scheduler, quarantine, cancellation, and health findings above | Fixed |

## Detailed Findings

### [P2-1] Silent-unit recovery leaves `flow` stretched to 60 s and causes a guaranteed post-recovery availability flap

- **Severity:** P2 (High — availability state-machine bug after outage recovery)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:772-786`.
- **Root cause:**
  Before executing the selected job, `_async_update_data()` advances `job.next_due`:

  ```python
  job.next_due = now + self._job_interval(job)
  ...
  job_result = await self._async_execute_job(...)
  ...
  never_read = job.never_read(self._rooms_by_key[job.room_key], updated_data)
  if startup or never_read:
      job.next_due = time.monotonic() + self._job_interval(job, never_read=never_read)
  ```

  `self._job_interval(job)` evaluates `self._room_silent(job.room_key)` *before*
  the read runs. For a unit that has been silent for more than
  `ROOM_SILENT_AFTER_SECONDS` (120 s), `job.interval(..., room_silent=True)`
  stretches the 10-second `flow` job to `SILENT_ROOM_POLL_SECONDS` (60 s).

  When that unit comes back online and answers the `flow` job, `startup` is
  `False` and `never_read` is `False` (the unit was read before the outage), so
  `flow.next_due` is never recalculated and stays at `now + 60 s`.
- **Triggering sequence & impact:**
  1. `unit_1` is offline for > 120 s (`_room_silent("unit_1") == True`).
  2. At `t = 200 s`, `unit_1` is powered back on and answers its `flow` poll.
     Its entities recover to `available` and `Read health` clears.
  3. Because `flow.next_due` was set to `t = 260 s` before the read, no airflow
     poll runs at `t = 210`, `220`, or `230`.
  4. At `t = 230.1 s`, `read_too_old("flow", health)` exceeds
     `AIRFLOW_STALE_AFTER_SECONDS` (30 s): every airflow sensor and
     `Read health` immediately flaps back to `unavailable` / `problem` for 30
     full seconds right after a healthy recovery.
  5. Similarly, if a silent unit recovers on a `status` or `temperature` job
     while `flow.next_due` was previously stretched to 60 s, airflow sensors
     stay stale for up to 60 s even though the unit is already reachable.
- **Proposed fix:**
  Record `was_silent = self._room_silent(job.room_key)` before
  `_async_execute_job()`. If `was_silent and not self._room_silent(job.room_key)`
  after the job completes, clamp every job of that room back to its normal
  cadence (`room_job.next_due = min(room_job.next_due, completion + room_job.interval_seconds)`).

### [P2-2] `OptionalGatewayRead` completion can race disable and cancel-by-disable signals an attempted read

- **Severity:** P2 (High — state/callback race on disable)
- **Location:** `custom_components/meltem_ventilation/gateway_reads.py:160-183`.
- **Root cause:**
  In `OptionalGatewayRead.async_read_if_due()`:
  1. If `self._task` resolves on the same event-loop turn that
     `set_enabled(..., False)` increments `_disable_generation` (and clears
     `_value`/`_read_at` when `clear_on_disable=True`), `self._task.cancel()`
     returns `False`, `await self._task` returns the result instead of raising
     `CancelledError`, and lines 164–168 still store `_value`/`_read_at` and
     invoke `_on_value` after disable.
  2. When a read is cancelled by `set_enabled(..., False)` (`_disable_generation != generation`),
     `async_read_if_due()` still returned `True`, causing `OnDemandReads` to
     call `on_read()` (`_mark_read_started()`) and report the room as updated.
  (Note: outer task cancellation already propagates directly into `await task`
  via `asyncio.Task.cancel()` before waking the waiter; a regression test was
  added to lock in this invariant.)
- **Resolution:**
  Guard value storage, `_read_at`, `_failures = 0`, and `_on_value(value)` with
  `if self._disable_generation == generation:`, and return `False` when
  cancelled due to disable.

### [P2-3] `OptionalGatewayRead` treats `MeltemReadQuarantinedError` as a failure, backing off 60 s..3600 s and starving sibling reads

- **Severity:** P2 (High — false sensor expiration and false unconfirmed write warnings after transient timeouts)
- **Location:** `custom_components/meltem_ventilation/gateway_reads.py:172-183, 316-330`.
- **Root cause:**
  `MeltemReadQuarantinedError` subclasses `MeltemModbusError`, so
  `OptionalGatewayRead.async_read_if_due()` catches it in the generic
  `except MeltemModbusError:` branch, increments `self._failures`, schedules a
  60 s..3600 s exponential retry (`OPTIONAL_READ_RETRY_SECONDS`), and returns
  `True` (calling `on_read()` → `_mark_read_started()`).
- **Triggering sequences & impact:**
  1. **Gateway sensors sharing slave 1:** `uptime`, `utc_clock`,
     `connected_devices`, `rf_statistics` (all 60 s refresh / 180 s stale), and
     `unit_list` run back-to-back in `OnDemandReads.async_read_due()`. If the
     first read hits one transient timeout, `TransportPolicy` quarantines slave
     1 for 5 s. The remaining four reads immediately raise
     `MeltemReadQuarantinedError` (including `connected_devices` and `unit_list`
     after Phase 02 `P2-3`) without sending a telegram, increment `_failures`,
     and jump to a 60 s..3600 s retry — causing healthy gateway sensors to cross
     their 180 s stale limit and become `unavailable`.
  2. **External-input write confirmation:** When `async_set_external_input_setting()`
     defers readback via `schedule_external_input_retry(..., 5.0)`, if another
     poll re-quarantines that room right before the retry runs, the optional read
     treats the 5 s quarantine as a failure and backs off to **60 s** — past
     `WRITE_CONFIRMATION_TIMEOUT_SECONDS` (30 s), causing a false `unconfirmed`
     write issue.
  3. **Sibling room starvation & wasted rate slot:** `OnDemandReads.async_read_due()`
     picks only the single `min(due_reads)` room read; if that room is
     quarantined, another healthy room's due external-input read is skipped on
     that tick, while `on_read()` still consumes a coordinator rate-limit slot
     despite sending zero bytes.
- **Proposed fix:**
  - Catch `MeltemReadQuarantinedError` before `MeltemModbusError` in
    `OptionalGatewayRead.async_read_if_due()`: leave `_failures` unchanged, set
    `delay = TRANSPORT_READ_RECOVERY_SECONDS`, log at debug level, and return
    `False` so `on_read()` is not called.
  - In `OnDemandReads.async_read_due()`, iterate
    `sorted(due_reads, key=lambda item: item[0])` and stop after the first read
    whose `async_read_if_due()` returns `True`.

### [P2-4] `last_successful_room_update()` includes bridge-local `401xx` RF groups

- **Severity:** P2 (High — misleading diagnostic timestamp for dead/unreachable units)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:609-622`.
- **Root cause:**
  `last_successful_room_update()` returns the maximum `last_successful_read`
  over all supported groups in `state.group_read_health`, including
  `rf_last_seen`, `rf_signal`, `device_fault`, and `value_error`. Those four
  `401xx` groups are served locally by the `M-WRG-GW` bridge cache even when the
  ventilation unit itself is powered off or out of RF range (which is why
  `models.py` excludes them from `_ROOM_VALUE_FIELDS` and `modbus_client.py`
  excludes them from `unit_success_groups` and `seconds_since_read_answer`).
- **Impact:**
  While a unit is completely unreachable (`Reachable` is `False`, all
  measurement entities are `unavailable`), its **Last successful update**
  timestamp keeps advancing every 60 seconds, contradicting
  `docs/DIAGNOSTICS.md` ("It stays at the last successful time during an
  outage").
- **Proposed fix:**
  Exclude bridge-local RF groups (`rf_last_seen`, `rf_signal`, `device_fault`,
  `value_error`) in `last_successful_room_update()`. Real unit-backed groups
  (including `fan_hours`) continue to update the timestamp.

### [P2-5] `read_health.record_read_failures()` records `last_error_timed_out=False` for raised transport errors

- **Severity:** P2 (High — wrong staleness/optional-group classification on link errors)
- **Location:** `custom_components/meltem_ventilation/read_health.py:104-115`;
  called from `coordinator.py:1436, 1458, 1641`.
- **Root cause:**
  All three call sites of `record_read_failures()` handle raised
  `MeltemConnectionError` / `MeltemModbusError` transport failures (unit-level
  Modbus exception refusals are returned via `ReadJobOutcome.errors`, never
  raised). However, `record_read_failures()` calls
  `health.failed(attempted_at, str(error))` with the default `timed_out=False`.
- **Impact:**
  1. For optional diagnostic groups (`rf_last_seen`, `rf_signal`, `device_fault`,
     `value_error`, `fan_hours`) that have not succeeded yet,
     `last_error_timed_out=False` causes `_unsupported_optional_group()`
     (`read_health.py:79-85`) to classify the link failure as a permanent unit
     refusal, suppressing `group_stale()` to `None` even after 3+ consecutive
     connection failures and disabling `PollJob.never_read()` early retry.
  2. For primary groups that have not succeeded yet (e.g. during startup or
     before first read), `group_stale()` (`read_health.py:100`) immediately
     returns `True` (`Read health` ON) on the very first connection blip instead
     of waiting for `READ_FAILURE_THRESHOLD` (3).
- **Proposed fix:**
  Add `*, timed_out: bool = True` to `record_read_failures()` and pass
  `timed_out=timed_out` to `ReadHealth.failed(...)`.

### [P2-6] Regular poll jobs skipped during a 5 s read quarantine are deferred by their full interval and consume a rate-limit slot

- **Severity:** P2 (High — 1-hour blind spot on slow jobs / spurious sensor staleness on 60 s jobs)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:772-787`,
  `custom_components/meltem_ventilation/models.py:315-350`.
- **Root cause:**
  Before calling `_async_execute_job()`, `_async_update_data()` unconditionally
  sets `job.next_due = now + self._job_interval(job)` and
  `self._last_read_started = now`. When `client.read_room()` skips every
  component because the unit is currently in its 5-second read quarantine
  (`job_result.attempted == False`):
  - Slow jobs (`filter`, `hours`, `control_settings`) with a previous read stay
    deferred for **3600 s (1 full hour)** instead of retrying after the 5 s
    quarantine clears; 60 s jobs (`temperature`, `status`) stay deferred for a
    full 60 s, which can push aging sensors past their 180 s stale limit.
  - Startup jobs popped from `_startup_jobs` while the unit is quarantined
    (e.g. `status` right after a `flow` timeout) are deferred for 60 s instead
    of 5 s.
  - `self._last_read_started = now` forces a full `_tick_seconds` pause before
    polling the next healthy room even though zero Modbus telegrams were sent.
- **Proposed fix:**
  - Expose `def read_quarantined(self, slave: int) -> bool: ...` on
    `CoordinatorClient` (already implemented on `MeltemModbusClient` and test
    fakes).
  - Save `previous_read_started = self._last_read_started` before running the
    job and restore it if `not job_result.attempted`.
  - When `not job_result.attempted and self.client.read_quarantined(room.slave)`,
    clamp `job.next_due = min(job.next_due, time.monotonic() + TRANSPORT_READ_RECOVERY_SECONDS)`.
    Jobs skipped solely due to per-component backoff (`not read_quarantined`)
    keep their full interval so they do not busy-poll.

### [P2-7] Successful post-write readback does not reset `runtime.read_failures` or log room recovery

- **Severity:** P2 (High — unit stays `unavailable` after a successful write + readback)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:1445-1482`.
- **Root cause:**
  In `_async_refresh_room_after_write()`, when `self.client.read_room()`
  succeeds, `self._on_transport_success()` clears gateway backoff when
  `outcome.answered`, but `runtime.read_failures` is never reset to `0`,
  `_log_room_availability()` is never called, and stretched silent-room poll
  jobs are never restored.
- **Impact:**
  If a unit had reached `read_failures >= ROOM_UNAVAILABLE_AFTER_FAILURES` (3),
  and a user or automation executes a write whose post-write readback confirms
  the unit is answering again (`job_read_succeeded == True`), every entity of
  that unit remains `unavailable` (and recovery is not logged) until the next
  scheduled poll job runs (up to 60 s later for a silent unit).
- **Proposed fix:**
  In `_async_refresh_room_after_write()`, track
  `was_silent = self._room_silent(room.key)` before the read; when
  `not failed and read_health.job_read_succeeded(room, outcome, refresh_plan)`,
  reset `self._runtimes[room.key].read_failures = 0`, call
  `self._log_room_availability(room.key, refreshed_room, None)`, and if
  `was_silent and not self._room_silent(room.key)`, un-stretch that room's poll
  jobs via the same helper as `P2-1`.

### [P3-1] `optional_rejection` inspects `plan.read_groups()` instead of recorded failing groups

- **Severity:** P3 (Medium — optional diagnostic refusal can count toward room unavailability)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:1653-1663`.
- **Root cause:**
  `_async_execute_job()` computes:

  ```python
  optional_rejection = not failure.link_failure and all(
      group in OPTIONAL_DIAGNOSTIC_READ_GROUPS
      for group in plan.read_groups()
      if room.supports_any(READ_GROUP_ENTITY_KEYS[group])
  )
  ```

  For the `hours` job (`("hours", "fan_hours")`), if `"hours"` is skipped due
  to component backoff while `"fan_hours"` (an optional diagnostic group) is
  attempted and refused (`answered=True`), `job_read_failure()` returns a
  non-link failure for `"fan_hours"`. Because `"hours"` is in
  `plan.read_groups()` and not in `OPTIONAL_DIAGNOSTIC_READ_GROUPS`,
  `optional_rejection` evaluates to `False` and `runtime.read_failures += 1`
  runs solely due to an optional diagnostic refusal.
- **Proposed fix:**
  Check the groups that actually recorded an error in this job:

  ```python
  recorded_errors = outcome.recorded_groups & outcome.errors.keys()
  optional_rejection = (
      not failure.link_failure
      and bool(recorded_errors)
      and recorded_errors.issubset(OPTIONAL_DIAGNOSTIC_READ_GROUPS)
  )
  ```

### [P3-2] `OptionalGatewayRead` retains stale `_failures` backoff across disable/re-enable

- **Severity:** P3 (Medium — backoff state hygiene)
- **Location:** `custom_components/meltem_ventilation/gateway_reads.py:122-130`.
- **Root cause:**
  `OptionalGatewayRead.set_enabled()` resets `_next_due` when re-enabled, but
  never resets `self._failures`. Disabling and re-enabling a previously
  backed-off entity causes a single transient failure to jump straight back to
  the maximum backoff interval instead of `retry_seconds`.
  (Note: `_SharedTimerListeners` timers were confirmed to be intentionally
  owned by each `MeltemLocalDiagnosticEntity`'s `async_on_remove` callback plus
  `cancel_on_shutdown=True`, so local diagnostics keep updating even when
  polling is shut down, and are torn down on entry unload as verified by
  `test_platform_matrix.py`.)
- **Resolution:**
  Reset `self._failures = 0` on disable in `OptionalGatewayRead.set_enabled()`.

### [P3-3] Optional gateway reads run during active gateway backoff on idle/skipped ticks, and rate-limited startup ticks overwrite the 5 s startup throttle

- **Severity:** P3 (Medium — unnecessary bus load during gateway outages)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:759-783`.
- **Root cause:**
  1. When `self._backoff_seconds is not None` (gateway is already in transport
     backoff), a tick where `job is None` (e.g. waking at 5 s backoff while a
     10 s `flow` job is not yet due) or where `job` was skipped
     (`not job_result.attempted`) still executes
     `_async_read_optional_gateway_values_due()`, sending up to 5 gateway reads
     against a down link.
  2. During a failed startup before reaching 3 failures (`self._startup_states`
     non-empty and `_backoff_seconds is None`), a `job is None` tick (e.g.
     rate-limited refresh) calls `self._schedule_next_tick()`, which overwrites
     the 5 s `TRANSPORT_BACKOFF_START_SECONDS` delay set at line 814 back down
     to `self._tick_seconds` (`0.25 s` at 4 req/s).
- **Proposed fix:**
  - Skip `_async_read_optional_gateway_values_due()` when
    `self._backoff_seconds is not None` on `job is None` or
    `not job_result.attempted` (while still running optional reads once a room
    job succeeds and proves the link is back).
  - When `job is None` and `self._startup_states` is non-empty with
    `self._backoff_seconds is None`, keep `next_poll_delay` at least
    `TRANSPORT_BACKOFF_START_SECONDS`.

### [P5-1] `read_health.py` lookup efficiency and monotonic check in `mode_read_since()`

- **Severity:** P5 (Maintenance / minor robustness)
- **Location:** `custom_components/meltem_ventilation/read_health.py:22-32, 118-130`.
- **Details:**
  1. `read_group_for_entity()` linearly scans `READ_GROUP_ENTITY_KEYS` on every
     `MeltemEntity.available` property access; a precomputed module-level
     `_ENTITY_READ_GROUP: dict[str, str]` makes this an O(1) lookup.
  2. `mode_read_since()` compares only `health.last_successful_read != baseline.last_successful_read`,
     unlike `read_since()` which compares the full `ReadHealth` (including
     `last_success_monotonic`). Comparing
     `(health.last_successful_read, health.last_success_monotonic)` makes
     `mode_read_since()` resilient even if the wall clock steps back to an
     identical timestamp.

### [P4-1] Phase 03 regression and boundary test gaps

- **Severity:** P4 (Test Quality)
- **Location:** `tests/components/meltem_ventilation/test_coordinator_scheduler.py`,
  `test_optional_gateway_reads.py`, `test_read_health.py`,
  `test_coordinator_and_config_helpers.py`, `test_coordinator_integration.py`.
- **Gaps identified:**
  - No test for silent-room recovery un-stretching `flow` back to 10 s (`P2-1`).
  - No test cancelling the outer poll task while an `OptionalGatewayRead` is in
    flight (`P2-2`), nor testing a disable racing task completion.
  - No test for `MeltemReadQuarantinedError` inside `OptionalGatewayRead` or
    sibling room starvation in `OnDemandReads.async_read_due()` (`P2-3`).
  - No test verifying `last_successful_room_update()` ignores bridge-local
    `401xx` RF groups (`P2-4`).
  - No test verifying `record_read_failures()` preserves `last_error_timed_out=True`
    for raised transport errors (`P2-5`).
  - No test verifying a slow scheduled job skipped during 5 s quarantine
    retries after `TRANSPORT_READ_RECOVERY_SECONDS` without burning a rate slot
    (`P2-6`).
  - No test verifying a successful post-write readback clears
    `runtime.read_failures` and restores room availability (`P2-7`).
  - No test for `hours` skipped + `fan_hours` refused (`P3-1`), timer shutdown
    cleanup / `_failures` reset on disable (`P3-2`), or skipping optional reads
    during active gateway backoff (`P3-3`).

## Verified-Clean Areas (No Changes Needed)

- **Scheduler fairness & starvation resistance (`polling.py`):** `build_jobs()`
  evenly staggers rooms across each group's interval, `select_due_job()` picks
  the earliest `next_due` (longest overdue) so slow jobs and high room counts
  (up to 15 units) cannot starve, and startup 1:1 interleaving prevents slow
  startups from starving periodic `flow` refreshes.
- **Zero-room gateway edge case:** With `rooms == []`, `next_tick_seconds()`
  falls back to `IDLE_TICK_SECONDS` (60 s) clamped to due optional gateway
  reads so `connected_devices`, `unit_list` (`NewUnitIssue`), and other gateway
  sensors still operate cleanly.
- **Exponential backoff math (`polling.py:198-210`):** Caps exponent via
  `math.ceil(math.log2(...))` so 1,100+ consecutive failures never overflow
  floats; `update_request_rate()` preserves active backoff and immediately
  retunes waiting timers when not backed off.
- **Listener room scoping (`coordinator.py:316-337`):** `_updated_rooms` is
  safely scoped per tick, always widens to all units after a failed update
  (`not self.last_update_success`), and resets in `finally:`.
- **Device-registry version update throttling (`entity.py:218-235`):**
  Short-circuits per entity via `_exported_versions` and skips redundant
  `async_update_device()` calls across sibling entities of the same unit.
- **Non-side-effecting availability queries (`coordinator.py:573-644`):**
  `room_available()` and `room_connectivity()` perform no logging or state
  mutation; `_log_room_availability()` logs once per transition.
