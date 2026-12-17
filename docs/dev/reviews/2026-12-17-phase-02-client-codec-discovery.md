# Phase 02 Review: Modbus Client, Mode Codec & Discovery Helpers

Review date: **2026-12-17**
Reviewed state: `v6.0.1` + Phase 01 fixes (`4305a18` on `chore/comprehensive-review`)
Action plan: [2026-12-17-comprehensive-review-plan.md](../plans/2026-12-17-comprehensive-review-plan.md#phase-02--modbus-client-mode-codec--discovery-helpers)

## Scope Reviewed

- **Production modules (~1,633 LOC):**
  - `custom_components/meltem_ventilation/modbus_client.py`
  - `custom_components/meltem_ventilation/mode_codec.py`
  - `custom_components/meltem_ventilation/modbus_helpers.py`
- **Tests cross-checked:** `test_modbus_client.py`,
  `test_modbus_client_runtime.py`, `test_modbus_helpers.py`.
- **Cross-layer callers verified:** `device/device.py`, `device/transport.py`,
  `models.py`, `read_health.py`, `coordinator.py`, `flow_helpers.py`,
  `options_flow.py`, `gateway_reads.py`, and `modbus-connection==4.12.7`
  (`Device.async_poll`, `Component.async_update`, exception hierarchy).
- **Reference docs cross-checked:** `docs/dev/MELTEM.md`,
  `docs/dev/DEVELOPER.md`, `docs/dev/HARDWARE_BACKLOG.md` (HW-1, HW-3, HW-4,
  HW-8, HW-10, HW-15), `docs/dev/TODO.md` (TODO-8),
  `docs/dev/reference/modbus.md`.

## Findings Summary

| ID | Severity | Area | Summary | Status |
| --- | --- | --- | --- | --- |
| P2-1 | P2 | `modbus_client.py` | Unanswered flow polls call `apply_mode_read(..., None)`, mutating `target_level` and clearing `balanced_target_readback` | Fixed |
| P2-2 | P2 | `modbus_client.py` | `_fresh_values()` clears `absolute_humidity_*` even when neither temperature nor humidity was read | Fixed |
| P2-3 | P2 | `modbus_helpers.py` | `discover_gateway_nodes()` and `read_gateway_node_count()` swallow or downgrade `ReadQuarantinedError` | Fixed |
| P2-4 | P2 | `modbus_helpers.py`, `modbus_client.py` | Connect timeouts (`ModbusTimeoutError` with `not unit.connected`) are not classified as `MeltemConnectionError` in `read_gateway_node_count` and `_gateway_operation` | Fixed |
| P2-5 | P2 | `modbus_client.py` | `_updated_read_health()` marks unattempted groups as fresh; `_MODE_ENTITY_KEYS` omits `supply_level` and `extract_level` | Fixed |
| P3-1 | P3 | `modbus_client.py` | Component and mode backoff timers anchor to poll start instead of response completion | Fixed |
| P3-2 | P3 | `modbus_client.py`, `mode_codec.py`, `modbus_helpers.py` | Missing profile/shutdown/`None`/negative-input guards in `write_control_setting`, external-input accessors, `_read_mode_block`, `_decode_target_level`, and `detect_slave_details` | Fixed |
| P3-3 | P3 | `modbus_helpers.py` | `resolve_preferred_port_path()` leaves `iterdir()` unguarded against `OSError`; stale serial-only docstrings | Fixed |
| P4-1 | P4 | Phase 02 tests | Missing regression tests for the findings above and direct `mode_codec` boundary tests | Fixed |

## Detailed Findings

### [P2-1] Unanswered flow polls mutate `target_level` and clear `balanced_target_readback`

- **Severity:** P2 (High — state corruption on transient read timeout)
- **Location:** `custom_components/meltem_ventilation/modbus_client.py:503-508`,
  interacting with `mode_codec.py:94-149` (`apply_mode_read`).
- **Root cause:**
  In `MeltemModbusClient.read_room()`, whenever `refresh_plan.refresh_airflow`
  is `True` and the unit is not already in quarantine, `apply_mode_read(room,
  state, block)` is called unconditionally even when `_poll()` returned an
  empty `updated` set (e.g., `airflow` timed out or was backed off) and
  `_read_mode_block()` returned `None` (skipped due to `job.silent_error` or
  `_mode_backoff`).

  Inside `apply_mode_read(room, state, None)`:
  - For `operation_mode in ("off", "manual")` (and unknown/sensor modes),
    `raw_current_level` is `None`, so `_decode_target_level()` returns `None`
    and `target_level` is overwritten with `derive_balanced_airflow(state.extract_air_flow, state.supply_air_flow)`.
  - `balanced_target_readback` is unconditionally reset to `None`.
- **Triggering sequence:**
  1. A room is set to manual balanced `60 m³/h` (`operation_mode="manual"`,
     `target_level=60`, `balanced_target_readback=60`), while measured airflow
     is still lagging at `30/30 m³/h` (or diverging `30/40`).
  2. The next 10-second flow poll hits a single `ModbusTimeoutError` on
     `airflow` (`41020..41021`). `_poll()` returns `set()`, `_read_mode_block()`
     records `job.silent_error` and returns `None`.
  3. `apply_mode_read(room, state, None)` runs and overwrites `target_level`
     from `60` back to `30` (or `None` if extract/supply diverge) and drops
     `balanced_target_readback`, even though zero registers were answered.
  By contrast, if the unit had already been in quarantine (`read_delayed`),
  `apply_mode_read()` is skipped and `previous_state` is preserved intact.
- **Proposed fix:**
  Only call `apply_mode_read(room, state, block)` when new flow or mode data
  actually arrived: `if block is not None or "airflow" in updated:`.
  When `airflow` succeeds and `mode_status` fails/backs off (`"airflow" in updated`,
  `block is None`), the existing fallback to `derive_balanced_airflow()` still
  runs unchanged.

### [P2-2] `_fresh_values()` clears `absolute_humidity_*` when neither input component was read

- **Severity:** P2 (High — spurious `unknown` state on transient read failure or backoff)
- **Location:** `custom_components/meltem_ventilation/modbus_client.py:944-951`.
- **Root cause:**

  ```python
  for result_key, temperature_key, humidity_key in (
      ("absolute_humidity_extract_air", "extract_air_temperature", "humidity_extract_air"),
      ("absolute_humidity_supply_air", "supply_air_temperature", "humidity_supply_air"),
  ):
      if temperature_key in due or humidity_key in due:
          values[result_key] = absolute_humidity(
              values.get(temperature_key), values.get(humidity_key)
          )
  ```

  The check tests membership in `due` (what the plan *wanted* to read) instead
  of whether either contributing component is in `updated` (what actually
  returned a reply).
- **Impact:**
  On `-F`, `-FC`, and `O/VOC-AUL` profiles, if a temperature/environment poll
  suffers a single lost telegram on the first block (`temperatures` timeout →
  `updated == set()`) or if both components are in `_component_backoff`:
  - `extract_air_temperature` and `humidity_extract_air` preserve their cached
    values from `previous_state` (and both read-health groups stay available),
  - yet `absolute_humidity_extract_air`, `absolute_humidity_supply_air`, and
    derived `dehumidification_possible` immediately drop to `None` (`unknown`).
  This contradicts `docs/dev/DEVELOPER.md` ("short read failures preserve the
  previous state" / "While a component is backed off, its cached values and
  read health are left unchanged").
- **Proposed fix:**
  Only recompute (or clear on mismatch/partial read/invalid value) when at
  least one of the pair's due components is in `updated`:

  ```python
  temp_source = due.get(temperature_key)
  hum_source = due.get(humidity_key)
  if (temp_source is not None and temp_source.component in updated) or (
      hum_source is not None and hum_source.component in updated
  ):
      values[result_key] = absolute_humidity(
          values.get(temperature_key), values.get(humidity_key)
      )
  ```

  Partial-plan reads (`refresh_temperatures=True` only), single-sided failures
  (`temperatures` updated while `extract_air_quality` failed), and `NaN` or
  sentinel readings (`239`) still clear `absolute_humidity_*` to `None` as
  tested.

### [P2-3] `discover_gateway_nodes()` and `read_gateway_node_count()` swallow or downgrade `ReadQuarantinedError`

- **Severity:** P2 (High — false "no devices found" on rescan & broken quarantine signaling)
- **Location:** `custom_components/meltem_ventilation/modbus_helpers.py:171-183`
  (`read_gateway_node_count`), `modbus_helpers.py:186-250`
  (`discover_gateway_nodes`, `_discovery_failed`), interacting with
  `modbus_client.py:345-348` (`_gateway_operation`), `options_flow.py:240`,
  `subentry_flow.py:76`, `diagnostics.py:168`, and `gateway_reads.py:240`.
- **Root cause:**
  `ReadQuarantinedError` subclasses `ModbusProtocolError` → `ModbusError`.
  When gateway unit `1` is in its 5-second read recovery pause (e.g., right
  after a timeout on `gateway_uptime`, `gateway_utc_clock`, or
  `gateway_rf_statistics`):
  1. `discover_gateway_nodes(..., strict=False)` catches `ReadQuarantinedError`
     in `except ModbusError`, enters `_discovery_failed()`, logs a warning,
     and returns `[]` (no configured units).
     - In `options_flow.py:240`, the user clicking Rescan gets
       `no_devices_found` instead of `cannot_connect`, even though no request
       was sent.
     - In `diagnostics.py:168`, the export reports `gateway_units: []` instead
       of a skipped/error state.
  2. `discover_gateway_nodes(..., strict=True)` (used by `gateway_reads.py:240`)
     and `read_gateway_node_count()` downgrade `ReadQuarantinedError` to plain
     `MeltemModbusError`, so `MeltemModbusClient._gateway_operation()`'s
     `except ReadQuarantinedError: raise MeltemReadQuarantinedError(...)` is
     never reached.
- **Proposed fix:**
  Import `ReadQuarantinedError` in `modbus_helpers.py` and raise
  `MeltemReadQuarantinedError` explicitly in both `read_gateway_node_count()`
  and `_discovery_failed()` (before the `if strict:` check, alongside
  `ModbusConnectionError`).

### [P2-4] Connect timeouts (`ModbusTimeoutError` with `not unit.connected`) are not classified as `MeltemConnectionError`

- **Severity:** P2 (High — inconsistent network error classification and redundant post-write readbacks)
- **Location:** `custom_components/meltem_ventilation/modbus_helpers.py:171-183`
  (`read_gateway_node_count`) and
  `custom_components/meltem_ventilation/modbus_client.py:336-358`
  (`_gateway_operation`).
- **Root cause:**
  Over RTU-over-TCP or Modbus TCP/MBAP, a failed TCP connect to an unreachable
  host raises `ModbusTimeoutError` while `unit.connected` is still `False`.
  `_discovery_failed()` (`modbus_helpers.py:237-240`) and `_probe_read()`
  (`modbus_helpers.py:313-316`) already translate this to
  `MeltemConnectionError`.

  However:
  1. `read_gateway_node_count()` catches `ModbusTimeoutError` under
     `except ModbusError` and raises plain `MeltemModbusError` instead of
     `MeltemConnectionError`.
  2. `MeltemModbusClient._gateway_operation()` also catches
     `ModbusTimeoutError` under `except ModbusError` regardless of
     `unit.connected`. When a write (`write_level`, `write_operating_mode`,
     `write_preset_mode`, `write_control_setting`,
     `async_write_external_input_setting`) fails because TCP connect timed
     out, `coordinator._handle_failed()` (`coordinator.py:1327`) sees
     `isinstance(err, MeltemConnectionError) == False` and immediately issues a
     redundant post-write readback against the unreachable endpoint (another
     5-second connect timeout) instead of skipping readback as intended.
- **Proposed fix:**
  1. In `read_gateway_node_count()`, raise `MeltemConnectionError` when
     `isinstance(err, ModbusTimeoutError) and not unit.connected`.
  2. Pass `unit` (or resolve it inside `_gateway_operation` after the shutdown
     check) and classify `ModbusTimeoutError` with `not unit.connected` as
     `MeltemConnectionError` in `_gateway_operation()`.

### [P2-5] `_updated_read_health()` marks unattempted groups as fresh; `_MODE_ENTITY_KEYS` omits fan level keys

- **Severity:** P2 (High — false healthy read-health timestamps for unread groups)
- **Location:** `custom_components/meltem_ventilation/modbus_client.py:95`,
  `modbus_client.py:751`, and `modbus_client.py:973-988`.
- **Root cause:**
  1. In `_updated_read_health()`:

     ```python
     elif group_key not in job.skipped_groups:
         group_health[group_key] = ReadHealth(
             last_attempt=now, last_successful_read=now, last_success_monotonic=time.monotonic()
         )
         recorded.add(group_key)
     ```

     This assumes every supported group in `refresh_plan.read_groups()` that
     was neither in `job.errors` nor in `job.skipped_groups` must have been
     read successfully. That assumption fails whenever `_due_fields()` or
     `_read_mode_block()` scheduled zero reads for that group — for example, on
     a `RoomConfig(profile="ii_plain")` with `supported_entity_keys=None` (the
     default used by tools and unit tests), `RefreshPlan.only(refresh_temperatures=True, refresh_environment=True)`
     reads zero air-quality registers yet marks `air_quality` as
     `last_successful_read=now` and includes it in `outcome.recorded_groups`.
     The same happens for `control_settings` on `ii_plain` or for a custom
     `supported_entity_keys` containing only `airflow_balance` or
     `supply_level`.
  2. `_MODE_ENTITY_KEYS` (`modbus_client.py:95`) lists only
     `("operation_mode", "preset_mode", "intensive")`, omitting
     `"supply_level"` and `"extract_level"` even though both belong to
     `READ_GROUP_ENTITY_KEYS["flow_control"]` (`const.py:448`) and depend on
     `mode_status` (`target_level`, `extract_target_level`).
- **Proposed fix:**
  1. Gate the success branch in `_updated_read_health()` on
     `elif group_key in job.attempted_groups and group_key not in job.skipped_groups:`.
  2. Define `_MODE_ENTITY_KEYS` from
     `READ_GROUP_ENTITY_KEYS["flow_control"] | READ_GROUP_ENTITY_KEYS["intensive"]`
     so `const.py` remains the single source of truth.

### [P3-1] Component and mode backoff timers anchor to poll start instead of response completion

- **Severity:** P3 (Medium — premature backoff expiry on multi-block polls or slow bridges)
- **Location:** `custom_components/meltem_ventilation/modbus_client.py:577, 608`
  (`_poll`) and `modbus_client.py:763, 772` (`_read_mode_block`).
- **Root cause:**
  `_poll()` records `started_at = time.monotonic()` *before*
  `await device.async_poll(list(active_reads))`, then passes `now=started_at` to
  `self._component_backoff.mark_failure(...)`. On a full poll with up to 15
  components at a low request rate (e.g., `1.0 req/s` → ~15 s total) or over a
  slow TCP bridge (`NETWORK_TIMEOUT = 5.0 s`), by the time a later component
  (`control_settings`, `fan_motor_hours`, or RF diagnostics) returns `0x05` or
  `0x02`, `started_at + 10.0` (`_COMPONENT_READ_BACKOFF_START_SECONDS`) can
  already be in the past, collapsing the first backoff pause to `0 s`.
  Similarly, `_read_mode_block()` captures `started_at` before waiting on the
  rate-limit read slot and bus reply.
- **Proposed fix:**
  Capture `finished_at = time.monotonic()` *after* `await device.async_poll(...)`
  completes in `_poll()`, and call `self._mode_backoff.mark_failure(key)`
  without a pre-request `now=started_at` in `_read_mode_block()`.

### [P3-2] Missing defensive guards across `modbus_client.py`, `mode_codec.py`, and `modbus_helpers.py`

- **Severity:** P3 (Medium — raw `AttributeError`/`TypeError`, post-shutdown unit acquisition, negative decode)
- **Locations:**
  1. `modbus_client.py:679-692` (`write_control_setting`): does not check
     whether `room.profile` supports `setting_key`. Calling it with `co2_*` on
     a `-F` profile triggers `AttributeError: unknown field '...'` on the
     restricted `ControlSettings` component (logged as an unexpected error
     instead of raising `MeltemModbusError`), and calling it with `humidity_*`
     on a `plain` profile sends a Modbus write to `42000..42002` on a unit
     without humidity control.
  2. `modbus_client.py:376, 391` (`async_read_external_input_setting`,
     `async_write_external_input_setting`): calls `self._room_device(room)`
     *before* entering `async with self._gateway_operation(...)`, so after
     `client.shutdown()` it can still invoke `self._unit_factory(room.slave)`
     before `_gateway_operation()` raises `MeltemConnectionError`.
  3. `modbus_client.py:778-782` (`_read_mode_block`): uses `cast(int, ...)` on
     `status.mode`, `status.current_level`, and `status.extract_target_level`
     without checking for `None`; an unexpected `None` would pass through and
     crash `apply_mode_read()` with `TypeError`.
  4. `mode_codec.py:152-160` (`_decode_target_level`): negative `raw_level`
     values skip `0 <= raw_level <= 200` and compute
     `(raw_level - 200) * 10 <= max_airflow`, returning a negative airflow
     instead of `None`.
  5. `modbus_helpers.py:353` (`detect_slave_details`): assigns
     `component.product_id` / `component.value` into `values: dict[str, int]`
     without guarding against `None`.
- **Proposed fix:**
  1. Validate `room.profile` against `HUMIDITY_PROFILES` / `CO2_PROFILES` in
     `write_control_setting()` and raise `MeltemModbusError` if unsupported.
  2. Move `self._room_device(room)` inside `async with self._gateway_operation(...)`
     in both external-input methods.
  3. Replace the three `cast(int, ...)` calls in `_read_mode_block()` with an
     explicit `None` check that calls `job.record_error(_MODE_GROUPS, ...)` and
     returns `None` before clearing backoff or marking `unit_success_groups`.
  4. In `_decode_target_level()`, check `if raw_level is None or raw_level < 0: return None`.
  5. In `detect_slave_details()`, only store `values[name] = int(value)` when
     `value is not None`.

### [P3-3] Unguarded `iterdir()` in `resolve_preferred_port_path()` and stale docstrings

- **Severity:** P3 (Medium — unhandled `OSError` on USB disconnect race or permission error)
- **Location:** `custom_components/meltem_ventilation/modbus_helpers.py:70-76, 88-112, 171-195`.
- **Root cause:**
  `resolve_preferred_port_path()` catches `OSError` around `port_path.resolve()`
  and `candidate.resolve()`, but leaves `serial_by_id_dir.iterdir()` unguarded.
  If `/dev/serial/by-id` disappears between `exists()` and `iterdir()` (udev
  disconnect race) or raises `PermissionError` / `NotADirectoryError`, an
  unhandled `OSError` escapes.
  Additionally, docstrings for `MeltemConnectionError`,
  `read_gateway_node_count`, and `discover_gateway_nodes` still refer only to
  "serial link" / "serial connection" despite RTU-over-TCP and Modbus TCP
  support.
- **Proposed fix:**
  Wrap `sorted(serial_by_id_dir.iterdir())` in `try ... except OSError: return port`
  (and check `serial_by_id_dir.is_dir()`), and generalize the docstrings to
  "gateway link" / "gateway connection".

### [P4-1] Missing regression tests and direct `mode_codec` boundary coverage

- **Severity:** P4 (Test Quality — edge cases not locked down)
- **Location:** `tests/components/meltem_ventilation/test_modbus_client.py`,
  `test_modbus_client_runtime.py`, `test_modbus_helpers.py`.
- **Gaps identified:**
  - No test verifies that an unanswered flow poll leaves `target_level` and
    `balanced_target_readback` untouched (`P2-1`).
  - No test verifies that a timeout or double-backoff on
    temperatures/environment preserves cached `absolute_humidity_*` (`P2-2`).
  - No test exercises `ReadQuarantinedError` through `discover_gateway_nodes()`
    (strict and non-strict) or `read_gateway_node_count()` (`P2-3`).
  - No test exercises TCP connect timeout (`ModbusTimeoutError` with
    `not unit.connected`) through `read_gateway_node_count()` or
    `MeltemModbusClient` write methods (`P2-4`).
  - No test checks that unread groups on a plain profile with
    `supported_entity_keys=None` stay unrecorded in `group_read_health` (`P2-5`).
  - No test checks monotonic backoff anchoring after a slow poll (`P3-1`),
    profile validation in `write_control_setting()`, external-input calls after
    `shutdown()`, `None` mode status registers, negative `raw_level` in
    `_decode_target_level()`, or `OSError` in `resolve_preferred_port_path()`
    (`P3-2`, `P3-3`).

## Verified Clean (No Changes Needed)

- **Write register sequences & HW-1/HW-8 compliance:**
  - `write_level(0)` and `write_operating_mode("off")` clear `41123/41124`
    before `41120=1, 41121=0, 41132=0` (HW-1 Candidate A).
  - Non-zero manual, unbalanced, and sensor-mode writes leave `41123/41124`
    untouched so base-mode changes take effect when an active intensive
    override ends.
  - `_write_mode_registers()` stages registers written before an interrupted
    command, excludes registers refused with `ModbusExceptionError`, and logs
    leftover staged registers on a subsequent `APPLY` (HW-8) without performing
    I/O during cancellation.
- **Profile sensor isolation & HW-10 compliance:**
  - `_due_fields()` and `_AIR_QUALITY_FIELDS` cleanly separate `-F`
    (`41006`, `41011`), `-FC` (`41006..41007`, `41011`), and `O/VOC-AUL`
    (`41006..41013`), and `placeholder_sensors()` excludes app-only
    `voc_extract_air` (`41008`) and `co2_supply_air` (`41012`).
- **Control setting reads (42000..42005):**
  - Intentionally not clamped/rejected against write limits on read because the
    app/remote control allows wider ranges (e.g., CO2 `400..1400 ppm` vs Modbus
    write `500..1200 ppm`, per `docs/dev/reference/modbus.md`).
- **Mode scaling & HW-3 / TODO-8 compliance:**
  - `scale_airflow_to_raw()` and `scale_raw_level_to_airflow()` round-trip
    bijectively for every integer level `0..97` (`M-WRG-S`) and `0..100`
    (`M-WRG-II`).
  - `> 200` unbalanced status decoding (`200 + airflow / 10` vs preset codes
    `227..230`) matches documented HW-3 behavior; app program codes (`3/226`,
    `3/231`, `2/224`, `41106`) remain properly deferred under TODO-8 / H-13.
- **Bridge RF isolation:**
  - `_BRIDGE_RF_COMPONENTS` are excluded from `job.unit_success_groups` and
    `job.value_groups`, and `40103=0xFFFF` / unrecognized `40104` clear to
    `None`, while `40109` converts signed 16-bit two's complement accurately.
- **Device cache keying:**
  - `MeltemModbusClient._devices` is keyed by `(room.slave, room.profile)`,
    preventing cross-profile register restriction leakage.
