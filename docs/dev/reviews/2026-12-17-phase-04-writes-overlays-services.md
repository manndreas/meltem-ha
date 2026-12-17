# Phase 04 Review: Write Orchestration, Optimistic Overlays, Confirmation & Services

Review date: **2026-12-17**
Reviewed state: `v6.0.1` + Phase 01–03 fixes (`b402b4e` on `chore/comprehensive-review`)
Action plan: [2026-12-17-comprehensive-review-plan.md](../plans/2026-12-17-comprehensive-review-plan.md#phase-04--write-orchestration-optimistic-overlays-confirmation--services)

## Scope Reviewed

- **Production modules (~1,263 LOC + write paths in `coordinator.py`):**
  - `custom_components/meltem_ventilation/write_confirmation.py`
  - `custom_components/meltem_ventilation/overlay.py`
  - `custom_components/meltem_ventilation/levels.py`
  - `custom_components/meltem_ventilation/services.py`
  - `custom_components/meltem_ventilation/services.yaml`
  - Write orchestration in `custom_components/meltem_ventilation/coordinator.py`
- **Tests cross-checked:** `test_coordinator_writes.py`,
  `test_write_confirmation.py`, `test_services.py`,
  `test_coordinator_and_config_helpers.py`, `test_optional_gateway_reads.py`,
  and write cases in `test_coordinator_integration.py`.
- **Cross-layer callers & contracts verified:** `fan.py`, `select.py`,
  `switch.py`, `number.py`, `mode_codec.py`, `modbus_client.py`,
  `modbus_helpers.py`, `read_health.py`, `models.py`, `strings.json`.
- **Reference docs cross-checked:** `docs/CONTROLS.md`, `docs/dev/MELTEM.md`.

## Findings Summary

| ID | Severity | Area | Summary | Status |
| --- | --- | --- | --- | --- |
| P2-1 | P2 | `write_confirmation.py` | `OPERATION_MODE_OFF` and active quick modes (`preset_mode`) read set-side register `41121` and can falsely confirm or stall `airflow_levels` writes | Fixed |
| P2-2 | P2 | `write_confirmation.py` | `preset_mode` readback treats known `"inactive"` (`preset_mode=None` with known `operation_mode`) as missing readback instead of `"mismatch"` | Fixed |
| P2-3 | P2 | `coordinator.py`, `write_confirmation.py` | Intensive-clearing writes (`preset_mode`, `level == 0`, `off`) do not supersede pending `intensive` confirmations or consistently clear `_optimistic_intensive`; unrelated overlays are cleared before the write succeeds | Fixed |
| P2-4 | P2 | `coordinator.py` | Explicit full-airflow writes (`set_airflow`, `set_level`, `set_unbalanced_levels`) leave `runtime.uncertain_flow` stuck, and `async_set_operation_mode` blocks `off`/sensor modes during `uncertain_flow` | Fixed |
| P2-5 | P2 | `coordinator.py` | Accepted writes do not clear active gateway polling backoff, stranding non-readback and read-quarantined writes behind up to 60 s backoff | Fixed |
| P2-6 | P2 | `coordinator.py` | Cancelled writes and post-write readback cancellations/mismatches on slow groups (`control_settings` 5 min, `external_input` 1 h) do not schedule an early recovery readback | Fixed |
| P2-7 | P2 | `levels.py` | `plan_direction_write()` trusts stale `state.operation_mode` when `flow_control` is not fresh, and averages `0` with `1..2 m³/h` as a balanced target | Fixed |
| P2-8 | P2 | `services.py` | `set_cross_ventilation` frost-protection guard checks `read_group_fresh` instead of `read_group_available`, bypassing protection on a single transient status-read error | Fixed |
| P3-1 | P3 | `coordinator.py` | Cancelled/failed stepped setting writes (`control_settings`, `external_input`) record raw unnormalized `expected_value`, causing false `control_level_range` rejections and false mismatches | Fixed |
| P3-2 | P3 | `coordinator.py`, `overlay.py` | A `flow`-only refresh settles `_optimistic_levels` from pre-write `flow_control` targets while `flow_control` is still fresh | Fixed |
| P3-3 | P3 | `write_confirmation.py`, `models.py` | `WriteConfirmation` timeout/retention uses wall-clock `dt_util.utcnow()` (NTP jump sensitive), and expired `unverifiable` writes can still fire `on_issue` after `WRITE_HEALTH_RETENTION_SECONDS` | Fixed |
| P3-4 | P3 | `services.py` | Remainder distribution in `set_cross_ventilation` is device-order dependent for mixed `M-WRG-S` (97 m³/h) and `M-WRG-II` (100 m³/h) groups | Fixed |
| P5-1 | P5 | `coordinator.py`, `overlay.py` | Single-room write and overlay notifications broadcast to all rooms instead of scoping via `_limit_next_update_to((room_key,))` | Fixed |
| P4-1 | P4 | Phase 04 tests | Missing regression tests for the write confirmation, overlay, backoff recovery, level planning, and service guard findings above | Fixed |

## Detailed Findings

### [P2-1] `OPERATION_MODE_OFF` and active quick modes can falsely confirm or stall `airflow_levels` write confirmations

- **Severity:** P2 (High — false positive write confirmation / stuck pending confirmation)
- **Location:** `custom_components/meltem_ventilation/write_confirmation.py:168-174, 204, 400-405`.
- **Root cause:**
  Both `prepare_balanced_target_readback()` and `_readback_value()` handle
  `OPERATION_MODE_OFF` identically to `OPERATION_MODE_MANUAL` by reading the
  set-side register `41121` (`balanced_target_readback`), and neither checks
  `state.preset_mode is None` when a write still needs confirmation:

  ```python
  if state.operation_mode in (OPERATION_MODE_MANUAL, OPERATION_MODE_OFF):
      readback = state.balanced_target_readback
      return (readback, readback) if readback is not None else None
  ```

- **Triggering sequences & impact:**
  1. **False confirmation while unit is OFF:** The user sends
     `async_set_level(room, 60)`, writing `41120=3`, `41121=120`, `APPLY`. If
     the unit has not applied the mode change yet (or the wall keypad switches
     the unit OFF while set register `41121` still holds `120`), `41100..41102`
     reports `operation_mode="off"`. `prepare_balanced_target_readback()` still
     reads `41121` (`60`) and `_readback_value()` returns `(60, 60)` —
     **falsely confirming `(60, 60)` while the unit is OFF**.
  2. **Stalled OFF confirmation & wasted bus read:** Conversely, when the user
     sends `async_set_level(room, 0)` and `41100..41102` unambiguously reports
     `operation_mode="off"`, the coordinator performs an unnecessary read of
     `41121`; if `41121` is unreadable or holds a quick-mode code (`> 200`),
     the OFF write never confirms and times out to `"unconfirmed"`, even though
     `levels.target_levels()` already treats `OPERATION_MODE_OFF` as `(0, 0)`.
  3. **Premature confirmation during quick mode:** While the unit is still
     reporting a quick mode (`operation_mode="manual"`, `preset_mode="low"`) in
     `41100..41102` after `async_set_level(room, 60)`, set register `41121`
     already holds our newly written `120` before the unit switches over RF.
     Reading `41121` while `state.preset_mode is not None` falsely confirms
     `(60, 60)` and attaches `balanced_target_readback=60` to a quick-mode
     state.
- **Proposed fix:**
  - In `_readback_value(..., "airflow_levels")`: return `(0, 0)` directly when
    `state.operation_mode == OPERATION_MODE_OFF`. For `OPERATION_MODE_MANUAL`,
    only return `(readback, readback)` when `state.preset_mode is None` and
    `readback is not None`.
  - In `prepare_balanced_target_readback()`: require
    `state.operation_mode == OPERATION_MODE_MANUAL` (and
    `state.preset_mode is None` before returning `should_read=True`),
    discarding `_balanced_flow_converged` when leaving non-intensive manual
    mode.

### [P2-2] `preset_mode` readback treats known `"inactive"` as missing readback instead of `"mismatch"`

- **Severity:** P2 (High — misclassified write outcome and misleading error text)
- **Location:** `custom_components/meltem_ventilation/write_confirmation.py:389-396, 412-413`.
- **Root cause:**
  `_readback_value(state, "preset_mode")` returns `state.preset_mode` directly.
  In `mode_codec.py`, a unit running manual, off, unbalanced, or sensor mode
  (i.e. no quick mode) decodes to `state.preset_mode = None` with a non-`None`
  `state.operation_mode` (compare `select.py:104-108`, which maps that state to
  `PRESET_MODE_INACTIVE`).

  Because `_checked_confirmation()` returns `None` whenever `actual is None`, a
  valid post-write readback showing the unit remained in manual/sensor mode
  after `async_set_preset_mode("unit_1", "high")` is ignored by
  `_checked_confirmation()`:
  - On the immediate post-write readback (`coordinator.py:1393`), it falls
    through to `mark_unconfirmed(..., "No matching device readback was received")`
    even though a valid `flow_control` readback was received.
  - When immediate readback was skipped (quarantine), subsequent polls never
    mark `"mismatch"` and the write sits `"pending"` until timeout.
- **Proposed fix:**
  In `_readback_value(state, "preset_mode")`, return `state.preset_mode` when
  not `None`, else `PRESET_MODE_INACTIVE` when `state.operation_mode is not None`,
  else `None`. Because `"mismatch"` stays in `_CONFIRMABLE_STATUSES`, a later
  poll reporting the expected quick mode still upgrades it to `"confirmed"`.

### [P2-3] Intensive-clearing commands do not supersede `intensive` confirmations or clear `_optimistic_intensive` consistently, and unrelated overlays are cleared before the write succeeds

- **Severity:** P2 (High — false `mismatch` / `write_issues` and UI flicker on failed writes)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:961-971, 1004-1013, 1076-1089, 1094-1105, 1225-1231`; `custom_components/meltem_ventilation/write_confirmation.py:103-118`.
- **Root cause:**
  1. Per HW-1 Candidate A (`mode_codec.py:66, 91`), non-intensive quick modes
     (`async_set_preset_mode`), `write_level(0)`, and `OPERATION_MODE_OFF` all
     send `CLEAR_INTENSIVE`. Yet:
     - `async_set_preset_mode()` does not clear `_optimistic_intensive`, leaving
       the intensive switch optimistically `True` during settle or if readback
       is quarantined.
     - `WriteConfirmations.supersede()` only supersedes `_BASE_MODE_WRITES` and
       never supersedes `"intensive"`. If an `"intensive"` write is still open
       (`pending`/`unconfirmed`/`mismatch`, e.g. under read quarantine) and the
       user turns the unit off or selects `low`, the subsequent readback with
       `intensive_active=False` marks `"intensive"` as `"mismatch"`, flagging
       `data_health` and incrementing `cumulative_diagnostics.write_issues`.
     - Non-zero manual/unbalanced/sensor writes do **not** send
       `CLEAR_INTENSIVE` and must continue leaving `"intensive"` untouched
       (`test_base_write_keeps_independent_write_confirmations`).
  2. `_async_set_level_locked()`, `_async_set_unbalanced_levels_locked()`,
     `_async_set_operation_mode_locked()`, and `async_set_preset_mode()` all
     clear unrelated overlays (`_optimistic_presets`, `_optimistic_levels`,
     `_optimistic_intensive`) *before* awaiting `_async_write_with_confirmation_locked()`.
     That emits a premature listener notification before the write runs and
     destroys valid prior optimistic state even when the new write fails before
     or during transmission (e.g. `MeltemConnectionError` or programming error).
- **Proposed fix:**
  - Add an optional `extra_supersede: tuple[str, ...] = ()` (or
    `clears_intensive: bool = False`) parameter to `WriteConfirmations.supersede()`
    and `_async_write_with_confirmation_locked()` / `_async_send_write_locked()`,
    passed as `True` for `level == 0`, `operation_mode == OPERATION_MODE_OFF`,
    and non-intensive `preset_mode`.
  - Pass `clear_overlays` to `_async_write_with_confirmation_locked()` so
    unrelated overlays (including `_optimistic_intensive` on intensive-clearing
    writes) are cleared *only after* `_async_send_write_locked()` succeeds,
    right before setting the new overlay (avoiding both premature failure clears
    and double UI notifications).

### [P2-4] Explicit full-airflow writes leave `runtime.uncertain_flow` stuck, and `async_set_operation_mode` blocks `off`/sensor modes during `uncertain_flow`

- **Severity:** P2 (High — broken recovery from interrupted writes)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:683-702, 957-1014, 1047-1075, 1367-1382`.
- **Root cause:**
  1. When a flow write is cancelled or fails without a readback,
     `runtime.uncertain_flow` is set so single-direction fan writes and
     manual-mode writes do not build on stale pre-write airflow. An explicit
     full-state write (`async_set_airflow`, `async_set_level`,
     `async_set_unbalanced_levels`) specifies both directions and is allowed to
     run — and succeeds, recording `_optimistic_levels`. However,
     `runtime.uncertain_flow` is never cleared on success. Consequently,
     `_resolve_levels()` immediately returns `(None, None), None` despite the
     accepted optimistic level, keeping both fans `unknown` and rejecting
     follow-up directional fan writes until the next poll.
  2. `_async_set_operation_mode_locked()` unconditionally raises
     `airflow_unknown` whenever `_flow_write_uncertain(room_key)` is `True`,
     even for `OPERATION_MODE_OFF` and `SENSOR_OPERATION_MODES`
     (`humidity_control`, `co2_control`, `automatic`), none of which use
     `balanced_level` or `extract_level` (`mode_codec.py:65-80`).
- **Proposed fix:**
  - Clear `self._runtimes[room.key].uncertain_flow = None` once a write for
    `write_key == "airflow_levels"` (or `write_key == "operation_mode"` with
    `expected_value == OPERATION_MODE_OFF`) succeeds in
    `_async_write_with_confirmation_locked()`.
  - In `_async_set_operation_mode_locked()`, only check
    `self._flow_write_uncertain(room_key)` when `operation_mode` is one of
    `(OPERATION_MODE_INACTIVE, OPERATION_MODE_MANUAL, OPERATION_MODE_UNBALANCED)`.

### [P2-5] Accepted writes do not clear active gateway polling backoff

- **Severity:** P2 (High — delayed write confirmation and polling recovery up to 60 s)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:896-918, 1220-1232, 1390-1392, 1407-1421`.
- **Root cause:**
  Every `write_method(*write_args)` inside `_async_send_write_locked()` awaits
  Modbus responses from the gateway, proving the link is healthy. However,
  `_async_send_write_locked()` never calls `self._on_transport_success()`.

  When the gateway is in polling backoff (`self._backoff_seconds` up to 60 s):
  1. Non-readback writes (`async_set_level`, `async_set_unbalanced_levels`,
     `async_set_direction_level`, `async_set_airflow`) leave backoff active, so
     no confirmation poll runs for up to 60 s — outliving
     `TARGET_OPTIMISTIC_SECONDS` (20 s, snapping the UI back to stale values)
     and risking `WRITE_CONFIRMATION_TIMEOUT_SECONDS` (60 s).
  2. Readback writes (`async_set_preset_mode`, `async_set_operation_mode`,
     `async_set_control_setting`, `async_set_external_input_setting`) whose
     immediate readback is skipped by per-unit read quarantine call
     `_reschedule_readback_job()` / `schedule_external_input_retry()`, which
     call `_schedule_next_tick()`. Because `_schedule_next_tick()` returns
     immediately when `self._backoff_seconds is not None`, the rescheduled 5 s
     recovery readback never wakes up early.
- **Proposed fix:**
  Call `self._on_transport_success()` in `_async_send_write_locked()` as soon
  as `write_method(*write_args)` succeeds.

### [P2-6] Cancelled writes and readback cancellations/mismatches on slow groups do not schedule an early recovery readback

- **Severity:** P2 (High — stale state and health flags for 5 min to 1 hour)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:1245-1296, 1348-1396`.
- **Root cause:**
  1. In `async_set_external_input_setting()`:
     - If cancelled during `write_method`, `async_sleep`,
       `_async_wait_for_read_slot`, or `async_read_external_input_setting`,
       `schedule_external_input_retry(..., TRANSPORT_READ_RECOVERY_SECONDS)` is
       not called.
     - If the immediate readback returns a `"mismatch"` (e.g. unit still
       committing EEPROM after 3 s), `store_external_input_value()` advances
       the optional read's next due time by **3,600 s (1 hour)** and no retry
       is scheduled, so the number entity displays the old value for an hour
       and `"mismatch"` can never recover within the 5-minute health retention.
  2. In `_async_write_with_confirmation_locked()`:
     - If cancelled during `write_method` (`_handle_cancelled`), or during the
       post-write `async_sleep` / `_async_refresh_room_after_write`,
       `_reschedule_readback_job(room.key, readback_plan)` is not called. For
       `control_settings` (5-minute poll interval), the cancelled setting stays
       `"unconfirmed"`/`"pending"` (and pins `unconfirmed_control_setting()` in
       `check_control_level_range()`) for up to 5 minutes instead of
       reconciling after 5 seconds.
- **Proposed fix:**
  - Call `self._reschedule_readback_job(room.key, readback_plan)` in
    `_handle_cancelled` and when `asyncio.CancelledError` occurs during
    post-write settle/readback in `_async_write_with_confirmation_locked()`.
  - In `async_set_external_input_setting()`, schedule
    `schedule_external_input_retry(room.key, setting_key, TRANSPORT_READ_RECOVERY_SECONDS)`
    on cancellation (both send and settle/readback) and when
    `confirm_external_input()` leaves the confirmation in `"mismatch"`.

### [P2-7] `plan_direction_write()` trusts stale `state.operation_mode` and averages `0` with `1..2 m³/h`

- **Severity:** P2 (High — unintended balanced overwrite when `flow_control` is stale)
- **Location:** `custom_components/meltem_ventilation/levels.py:155-179`.
- **Root cause:**
  1. When `flow_control` is not fresh (`group_fresh(state, "flow_control")` is
     `False`) while `flow` is fresh, `reported_levels()` correctly ignores
     stale `state.operation_mode` and reports measured `(supply, extract)` with
     `LEVEL_SOURCE_MEASURED`. However, `plan_direction_write()` reads
     `operation_mode = state.operation_mode` directly without checking
     `group_fresh(state, "flow_control")`. If the stale mode was `"off"` or a
     sensor mode (`"co2_control"`), `starting_from_off` or
     `leaving_sensor_control` evaluates to `True`, causing a single-direction
     fan write to silently overwrite the opposite direction into balanced mode
     and omitting `LEVEL_WRITE_FALLBACK_UNKNOWN_MODE`.
  2. Lines 164–171 compute `other = round((supply + extract) / 2)` whenever
     `abs(supply - extract) <= LEVEL_CONFIRM_TOLERANCE (2)` without requiring
     `supply > 0 and extract > 0`. If one fan is OFF (`0`) and the other runs
     at `2 m³/h`, `other` becomes `1` instead of `0`, so turning off the
     running fan writes unbalanced `(1, 0)` instead of stopping the unit
     `(0, 0)`.
- **Proposed fix:**
  - Initialize `operation_mode = state.operation_mode if group_fresh(state, "flow_control") else None`
    before the `LEVEL_SOURCE_PENDING` override.
  - Require `supply > 0 and extract > 0` before averaging measured airflows for
    jitter (matching `levels_balanced()`).

### [P2-8] `set_cross_ventilation` frost-protection guard uses `read_group_fresh` instead of `read_group_available`

- **Severity:** P2 (High — safety guard bypass on a single transient status-read error)
- **Location:** `custom_components/meltem_ventilation/services.py:265-274`.
- **Root cause:**
  `set_cross_ventilation` checks:

  ```python
  if (
      unit.coordinator.read_group_fresh(unit.room.key, "status")
      and state.frost_protection_active is True
  ):
      raise ServiceValidationError(...)
  ```

  `read_group_fresh()` returns `False` after a *single* transient timeout or
  read failure (`consecutive_failures == 1`), whereas the
  `frost_protection_active` binary sensor remains `ON` (`available` uses
  `read_group_available()`, which tolerates `< READ_FAILURE_THRESHOLD (3)`
  transient failures within the 180 s stale window). A single lost Modbus
  status telegram therefore lets `set_cross_ventilation` bypass the frost
  protection guard while Home Assistant still shows frost protection active.
- **Proposed fix:**
  Use `unit.coordinator.read_group_available(unit.room.key, "status")` so the
  service safety guard matches the `frost_protection_active` binary sensor.

### [P3-1] Cancelled/failed stepped setting writes record raw unnormalized `expected_value`

- **Severity:** P3 (Medium — false `control_level_range` rejection and false mismatch after cancellation)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:1152-1171, 1234-1264`.
- **Root cause:**
  `async_set_control_setting()` and `async_set_external_input_setting()` pass
  the raw `value` as `expected_value` and rely on `use_write_result=True` to
  replace it with the stepped value returned by the client. If the write is
  cancelled mid-flight (or fails), `record_pending()` stores the unnormalized
  raw `value` (e.g. `54` instead of `50` for `humidity_min_level`, or `46`
  instead of `50` for `external_input_level`):
  - `unconfirmed_control_setting()` then returns `54`, causing a valid sibling
    write `humidity_max_level=50` to fail `check_control_level_range()` with
    `54 > 50`.
  - When the recovery readback reads `50` from the unit, write confirmation
    reports `"mismatch"` (`50 != 54`) even though the unit stored the exact
    normalized value.
- **Proposed fix:**
  Compute the normalized `expected_value` via `normalize_control_setting()` /
  `normalize_external_input_setting()` (falling back to raw `value` only if the
  key is unknown so the client raises its usual `MeltemModbusError`) before
  calling `_async_write_with_confirmation()` / `_async_send_write_locked()`,
  while still forwarding raw `value` to the client write method.

### [P3-2] A `flow`-only refresh settles `_optimistic_levels` from pre-write `flow_control` targets

- **Severity:** P3 (Medium — premature overlay drop on small-step / A→B→A writes)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:150-164, 261-268`; `custom_components/meltem_ventilation/overlay.py:73-95`.
- **Root cause:**
  `_optimistic_levels` is configured with `read_groups=("flow", "flow_control")`,
  and `OptimisticOverlay.read_since_set()` uses `any(read_since(...))`. If
  `flow_control` is still fresh from *before* the write (for example,
  `mode_status` was temporarily backed off) and only `flow` updates after the
  write, `read_since_set()` returns `True` and `reported_levels()` returns the
  pre-write `flow_control` target — prematurely dropping a small-step
  (`±1..2 m³/h`) or A→B→A pending level. By contrast, `_levels_reported_since()`
  (`coordinator.py:150-164`, used for `uncertain_flow`) already requires
  `flow_control` to have updated whenever `flow_control` is fresh.
- **Proposed fix:**
  Add an optional `read_since_fn: Callable[[RoomState, tuple[ReadHealth, ...]], bool] | None = None`
  hook to `OptimisticOverlay` and wire `_optimistic_levels` with
  `read_groups=("flow_control", "flow")` and
  `read_since_fn=lambda state, baselines: _levels_reported_since(state, baselines[0], baselines[1])`.

### [P3-3] `WriteConfirmation` aging is wall-clock sensitive and expired `unverifiable` writes can still count write issues

- **Severity:** P3 (Medium — NTP jump sensitivity and stale `write_issues` accounting)
- **Location:** `custom_components/meltem_ventilation/write_confirmation.py:61-70, 265-286, 328-330`; `custom_components/meltem_ventilation/models.py:139-151`.
- **Root cause:**
  1. Unlike `ReadHealth` (`last_success_monotonic`) and `OptimisticOverlay`
     (`time.monotonic()`), `WriteConfirmation` computes timeout
     (`WRITE_CONFIRMATION_TIMEOUT_SECONDS`) and retention
     (`WRITE_HEALTH_RETENTION_SECONDS`) solely from `dt_util.utcnow() - started_at`.
     On hosts without an RTC, a forward NTP jump immediately times out pending
     writes and disables `needs_confirmation`, while a backward jump extends
     stale health flags.
  2. When a base-mode write issued during a 15-minute intensive override
     becomes `"unverifiable"` (`issue_counted=False`), once intensive ends
     after `> 300 s` (`not _recent`), a manual keypad change in the meantime
     transitions `"unverifiable"` to `"mismatch"` and invokes `self._on_issue()`
     for an already-expired write that `unhealthy()` no longer considers active.
- **Proposed fix:**
  1. Add `started_monotonic: float | None = None` to `WriteConfirmation`,
     populated by `record_pending()` via `time.monotonic()`, and compute age
     monotonically when present (falling back to wall-clock `started_at` when
     `None`, matching `ReadHealth.last_success_monotonic`). Update the 5 test
     sites that age `record_pending()` entries via `replace(..., started_at=...)`.
  2. In `WriteConfirmations.confirm()`, only invoke `self._on_issue()` (and
     mutate expired `unverifiable` writes into issues) while
     `_recent(confirmation)` holds.

### [P3-4] `set_cross_ventilation` remainder distribution is order-dependent on mixed `M-WRG-S` / `M-WRG-II` groups

- **Severity:** P3 (Low-Medium — order-dependent validation error on mixed-model homes)
- **Location:** `custom_components/meltem_ventilation/services.py:227-232, 276-289`.
- **Root cause:**
  `_distribute_airflow(total, count)` always adds `+1` remainders to the first
  `remainder` indices. In a mixed group with one `M-WRG-S` (max 97 m³/h) and
  one `M-WRG-II` (max 100 m³/h) needing `total_flow = 195` (e.g. 3 extract
  units at 65 m³/h), passing `[s_unit, ii_unit]` assigns `[98, 97]` and fails
  with `airflow_out_of_range`, whereas `[ii_unit, s_unit]` assigns `[98, 97]`
  and succeeds.
- **Proposed fix:**
  Assign `+1` remainders to units with higher `profile_max_airflow(unit.room.profile)`
  first (preserving input order as tiebreaker).

### [P5-1] Single-room write and overlay notifications broadcast to all rooms

- **Severity:** P5 (Low — avoidable entity update churn on multi-unit gateways)
- **Location:** `custom_components/meltem_ventilation/coordinator.py:246-268, 731, 749, 1201, 1355, 1364, 1381, 1396`; `custom_components/meltem_ventilation/overlay.py:26-35, 65, 71, 137`.
- **Root cause:**
  Unlike `async_set_external_input_setting()` and
  `_async_refresh_room_after_write()`, `OptimisticOverlay` (`set`, `clear`,
  `_expire`), `_apply_level_fallback()`, `_async_send_write_locked()` (on
  cancel), and `_async_write_with_confirmation_locked()` invoke
  `self.async_update_listeners()` without `_limit_next_update_to((room_key,))`,
  causing every `MeltemEntity` of every unrelated unit to re-evaluate on
  single-unit writes and overlay expirations.
- **Proposed fix:**
  Add `_notify_room_listeners(self, room_key: str)` on the coordinator (calling
  `self._limit_next_update_to((room_key,))` then `self.async_update_listeners()`),
  pass it to `OptimisticOverlay` (`on_change: Callable[[str], None]`), and use
  it across the single-room write/fallback notification paths.

### [P4-1] Phase 04 test coverage gaps

- **Severity:** P4 (Test quality & regression protection)
- **Location:** `tests/components/meltem_ventilation/test_write_confirmation.py`,
  `test_coordinator_writes.py`, `test_coordinator_and_config_helpers.py`,
  `test_optional_gateway_reads.py`, `test_services.py`.
- **Gaps identified:**
  - `OPERATION_MODE_OFF` confirming `(0, 0)` without reading `41121` and
    mismatching non-zero writes despite stale `41121`; active `preset_mode`
    preventing premature `41121` confirmation (`P2-1`).
  - `async_set_preset_mode` readback returning `operation_mode="manual"`,
    `preset_mode=None` producing `"mismatch"` with `actual_value="inactive"`
    (`P2-2`).
  - Intensive-clearing commands (`preset_mode`, `level == 0`, `off`) clearing
    `_optimistic_intensive` and superseding open `"intensive"` confirmations,
    and failed writes preserving prior unrelated overlays (`P2-3`).
  - Explicit `set_airflow`/`set_level` clearing `uncertain_flow`, and
    `async_set_operation_mode(..., "off" | "co2_control")` succeeding while
    `uncertain_flow` is active (`P2-4`).
  - Accepted writes clearing active gateway backoff (both non-readback and
    read-quarantined readback writes) (`P2-5`).
  - Cancelled `control_settings`/`external_input` writes and mismatched
    `external_input` readbacks scheduling early recovery retries (`P2-6`).
  - `plan_direction_write()` ignoring stale `operation_mode` when
    `flow_control` is not fresh, and not averaging `0` with `2 m³/h` (`P2-7`).
  - `set_cross_ventilation` blocking on frost protection after 1 transient
    status-read error (`P2-8`), and order-independent mixed `M-WRG-S`/`M-WRG-II`
    remainder distribution (`P3-4`).
  - Normalized `expected_value` on cancelled stepped settings (`P3-1`),
    `flow`-only refresh not settling `_optimistic_levels` while `flow_control`
    is fresh (`P3-2`), monotonic confirmation aging & expired `unverifiable`
    not counting issues (`P3-3`), and room-scoped notifications on single-room
    writes/overlays (`P5-1`).

## Verified Clean / Non-Issues

- **Gateway lock serialization (`_gateway_lock`):** All writes, reads,
  on-demand reads, discovery/probe helpers, and replacement validation properly
  serialize through `_gateway_lock` with lock release guaranteed on exceptions
  and cancellation.
- **Connection-open failure readback skip:** Passing `connection_error=err` for
  `MeltemConnectionError` in `_handle_failed()` avoids a redundant timeout while
  marking `flow`/`flow_control`/`control_settings` read health failed and
  keeping `last_update_success=False` intact during outages.
- **Fail-fast multi-unit service contract:** `set_airflow` and
  `set_cross_ventilation` validate all targets, ranges, overlaps, and frost
  protection before sending any write, then write sequentially and stop on the
  first failed unit — matching `docs/CONTROLS.md:93-98`.
- **Service target resolution & coercion (`services.py`):** `_coerce_int()`
  cleanly rejects `bool`, non-integer floats, `inf`/`nan`, and invalid strings;
  gateway expansion only triggers for direct `device_ids` targets (never area
  spillover) and honors `exclude`.
- **Control-level range guard (`check_control_level_range`):** Serialized under
  `_gateway_lock` and properly checks `unconfirmed_control_setting()` against
  concurrent min/max writes and mismatched readbacks.
- **Balanced target carry-over & multi-step ramp clearing:** Converged-flow
  tracking correctly preserves fine-grained balanced targets across post-write
  lag and clears them when measured airflow ramps back to the coarse step.
