# Phase 11 Review: Test Suite Quality, Mock Fidelity & Hardware Tools

Review date: **2026-12-18**
Branch: `chore/comprehensive-review` (baseline after Phase 10 commit `55a6e92`)
Scope:

- All 15 scripts under `tools/` (~4,530 LOC):
  - `tools/_link.py` (335), `tools/_mock_model.py` (817), `tools/_pymodbus_compat.py` (59)
  - `tools/mock_gateway.py` (1,155), `tools/benchmark_integration_like.py` (612)
  - `tools/capture_setting_family.py` (326), `tools/count_requests.py` (240)
  - `tools/scan_register_windows.py` (159), `tools/raw_requests.py` (153)
  - `tools/benchmark_gateway.py` (145), `tools/profile_register_reads.py` (113)
  - `tools/watch_register_changes.py` (88), `tools/probe_airios_bridge.py` (81)
  - `tools/run_pymodbus_baseline.py` (80), `tools/write_registers.py` (64)
- Test infrastructure:
  - `tests/components/meltem_ventilation/common.py` (324)
  - `tests/components/meltem_ventilation/conftest.py` (23)
  - `tests/components/meltem_ventilation/_coordinator_test_helpers.py` (209)
  - `tests/components/meltem_ventilation/_flow_helpers.py` (273)
  - `tests/components/meltem_ventilation/_windows_shims.py` (48)
- Tool, mock, and protocol tests:
  - `tests/components/meltem_ventilation/test_mock_gateway.py` (1,372)
  - `tests/components/meltem_ventilation/test_mock_gateway_model.py` (451)
  - `tests/components/meltem_ventilation/test_tools.py` (682)
  - Cross-suite sampling of `test_serial_protocol.py`, `test_rtu_tcp_protocol.py`, `test_coordinator_integration.py`, `test_coordinator_writes.py`, `test_platform_matrix.py`, `test_snapshots.py`, plus full branch-coverage audit (`1,863` tests, `98.71%` total coverage)

## Summary

Phase 11 audited the hardware CLI tools, the stateful RTU-over-TCP/MBAP mock gateway, shared test doubles, cross-platform/timing hygiene, and test-suite blind spots. Overall engineering quality is high:

- The integration maintains **1,863 passing tests** (153 Syrupy snapshots) and **98.71% statement + branch coverage** (27 of 47 production modules at 100%), with genuine end-to-end tests exercising real `tmodbus` over POSIX PTYs (`test_serial_protocol.py`), RTU-over-TCP (`test_rtu_tcp_protocol.py`), and Modbus TCP/MBAP (`test_mock_gateway.py`).
- Cross-platform support (`macOS`, `Linux`, `Windows`) is thoughtfully structured (`_windows_shims.py`, `conftest.py` loopback socketpair guard, `skipif(sys.platform == "win32")` only on POSIX PTY and symlink tests), and wall-clock timing assertions are minimal and have generous margins.
- `test_tools.py` enforces constant parity between `tools/_link.py` and `custom_components/meltem_ventilation/const.py`, and `GuardedModbusConnection` blocks the gateway credential range (`41030..41098`) and unit bus-config registers (`30000..30002`) on standard holding/input register calls.

The audit identified **10 actionable findings** across P2–P4 (no P0 or P1 findings):

- **4 P2 (High — tool safety & mock concurrency):**
  - `tools/write_registers.py` executes writes sequentially without pre-validating `check_write_allowed` or register/value bounds across all `--write` arguments first, so a rejected command like `--write 41120=3 --write 30000=1` sends `41120=3` to live hardware before aborting on `30000=1`.
  - `tools/_link.py` `GuardedUnit` only guards `read_holding_registers`, `read_input_registers`, `write_register`, and `write_registers`, leaving mutating `TmodbusUnit` methods (`mask_write_register`, `read_write_registers`, `write_coil`, `write_coils`, `write_file_record`), dangerous FC `0x08` sub-functions (`diagnostics(sub_function != 0)`), and broadcast unit ID `0` on `diagnostics`/`report_server_id`/`read_device_identification`/other methods unguarded.
  - Four tools (`write_registers.py`, `raw_requests.py`, `benchmark_gateway.py`, `profile_register_reads.py`) catch `ModbusError` without re-raising its subclass `ModbusConnectionError` first, causing dropped links to keep looping and exit with code `1` (or `0` in `profile_register_reads.py`) instead of aborting with lost-link exit code `2`.
  - `tools/mock_gateway.py` `MbapRtuTcpMockBridge._exchange()` opens and closes a fresh TCP backend connection to `RtuTcpMockGateway` on every single MBAP request, creating a teardown race under `--single-client` where back-to-back MBAP requests can be spuriously rejected before the previous RTU handler decrements `_active_clients`.
- **3 P3 (Medium / Low — tool parity, state hygiene & CLI validation):**
  - `tools/_link.py` `discover_units()` drifts from `modbus_helpers.discover_gateway_nodes()`: on `node_count == 0` it still reads register `43902` (`max(1, min(32, 0))`), risking stale phantom nodes, and does not filter out gateway ID `1`, invalid addresses, or duplicates; `_link.run()` also still prints stale `"lost the serial connection"` wording for TCP links.
  - `tools/count_requests.py` stores counts in a class-level mutable global (`CountingUnit.counts`) that leaks across runs, reports stale group errors from `read_room_state()` instead of `read_room()` + `outcome.errors`, and crashes with `ZeroDivisionError` on `--diagnostics-every 0`.
  - Multiple CLI tools lack basic argument validation (`--rounds`, `--cycles`, `--gap`, `--interval`, `--sample-interval`, `--start`/`--end`, `parse_register_range` bounds), `raw_requests.py` collides duplicate `--read` labels in `tallies`, `capture_setting_family.py` does not sanitize path separators in `--label`, `watch_register_changes.py` has overlapping default ranges (`41016:6` and `41020:2`), and `run_pymodbus_baseline.py` uses a bare `from _pymodbus_compat` import that fails under `python -m tools.run_pymodbus_baseline`.
- **3 P4 (Mock fidelity & test blind spots):**
  - `tests/components/meltem_ventilation/common.py` drifted from real `MeltemModbusClient`: `make_read_result()` never populates `value_groups` (so `job_read_received_values()` is always `False` under `FakeCoordinatorClient`), `with_fresh_read_groups()` has no monotonic timestamp support, `write_control_setting()` skips `normalize_control_setting()`, and `discover_gateway_units()` / `write_operating_mode()` drop call arguments (`strict`, `balanced_level`, `extract_level`).
  - `tools/_mock_model.py` leaves `REGISTER_SOFTWARE_VERSION` (`40004`) and `REGISTER_RF_SIGNAL_STRENGTH` (`40109`) at `0`, so end-to-end tests against `mock_gateway.py` never exercise negative signed-16-bit RSSI decoding (`value >= 0x8000`) or realistic firmware readback.
  - Seven production modules remain below 98% coverage (`device/device.py` 96%, `binary_sensor.py` 97%, `gateway_reads.py` 97%, `modbus_helpers.py` 97%, `sensor.py` 97%, `services.py` 97%, `subentry_flow.py` 97%) with real untested branches (e.g., `None`-register protocol errors in `MeltemGateway`, broken symlinks in `resolve_preferred_port_path`, foreign/unloaded devices in `services.py`), and 7 of the 15 `tools/` scripts currently have no unit tests.

## Findings

### P2-1 — `tools/write_registers.py` sends partial writes before rejecting forbidden or out-of-range arguments

- **Severity:** P2 — High (live hardware safety guard gap)
- **Locations:**
  - [write_registers.py](../../../tools/write_registers.py#L16-L60)
- **Problem:**
  - `main()` iterates over `args.write` and calls `await unit.write_register(address, value)` one by one. Because `check_write_allowed()` only runs inside `GuardedUnit.write_register()`, a multi-write invocation such as `--slave 2 --write 41120=3 --write 30000=1` transmits `41120=3` onto the live Modbus bus before `ForbiddenWriteError` aborts on `30000=1`.
  - `parse_write()` parses arbitrary Python integers without checking `0 <= address <= 0xFFFF` or `0 <= value <= 0xFFFF`, and `--slave` is not validated to `1..247`.
- **Recommendation:**
  - Validate `0 <= address <= 0xFFFF` and `0 <= value <= 0xFFFF` in `parse_write()` (raising `argparse.ArgumentTypeError`).
  - Pre-validate `check_write_allowed(args.slave, address)` for every `(address, value)` pair before calling `open_link()`, so any forbidden unit ID (`0`, `1`, out-of-range) or forbidden register (`30000..30002`) aborts cleanly with zero frames sent.

### P2-2 — `GuardedUnit` leaves mutating `TmodbusUnit` methods, dangerous FC `0x08` sub-functions, and broadcast checks unguarded

- **Severity:** P2 — High (hardware safety guard gap across tool connection layer)
- **Locations:**
  - [_link.py](../../../tools/_link.py#L58-L119)
  - [raw_requests.py](../../../tools/raw_requests.py#L103-L109)
- **Problem:**
  - `TmodbusUnit` exposes 25 public methods including `mask_write_register` (FC `0x16`), `read_write_registers` (FC `0x17`), `write_coil`, `write_coils`, `write_file_record`, `diagnostics` (FC `0x08`), `report_server_id` (FC `0x11`), `read_device_identification` (FC `0x2B/0x0E`), `read_coils`, `read_discrete_inputs`, `read_exception_status`, `get_comm_event_counter`, `get_comm_event_log`, `read_file_record`, and `read_fifo_queue`.
  - `GuardedUnit` currently overrides only `read_holding_registers`, `read_input_registers`, `write_register`, and `write_registers`:
    - `mask_write_register` and `read_write_registers` can bypass `check_write_allowed()` (writing `30000..30002` or gateway unit `1`) and `read_write_registers` can bypass `check_read_allowed()` (reading `41030..41098` on unit `1`).
    - `write_coil`, `write_coils`, and `write_file_record` can write to broadcast `0` or gateway `1`.
    - `diagnostics(sub_function, data)` allows non-zero sub-functions (such as `1` Restart Communications or `4` Force Listen Only Mode), which `docs/dev/LIVE_GATEWAY_TESTS.md` explicitly prohibits because sub-function `4` silences a unit until a power cycle.
    - `raw_requests.py --slave 0 --diagnostics` (or `--server-id` / `--device-id`) sends broadcast frames to unit `0` without tripping `ForbiddenReadError`.
  - `check_read_allowed()` and `check_write_allowed()` also accept invalid Modbus addresses outside `1..247` (e.g., negative IDs or `> 247`) and register bounds outside `0..65535`.
- **Recommendation:**
  - Reject `unit_id < 1` or `unit_id > 247` (preserving the explicit broadcast `0` error message) and invalid register ranges (`address < 0` or `end > 0xFFFF`) in `check_read_allowed()` / `check_write_allowed()`.
  - Override `mask_write_register`, `read_write_registers`, `write_coil`, `write_coils`, `write_file_record`, `diagnostics` (allowing only `sub_function == 0` and non-broadcast unit IDs), and broadcast-0 checks on `report_server_id`, `read_device_identification`, `read_coils`, `read_discrete_inputs`, `read_exception_status`, `get_comm_event_counter`, `get_comm_event_log`, `read_file_record`, and `read_fifo_queue` in `GuardedUnit`.

### P2-3 — Four tools swallow `ModbusConnectionError` under `except ModbusError` instead of exiting with lost-link code `2`

- **Severity:** P2 — High (broken lost-link abort and exit-code contract in CLI tools)
- **Locations:**
  - [write_registers.py](../../../tools/write_registers.py#L51-L58)
  - [raw_requests.py](../../../tools/raw_requests.py#L128-L130)
  - [benchmark_gateway.py](../../../tools/benchmark_gateway.py#L65-L66)
  - [profile_register_reads.py](../../../tools/profile_register_reads.py#L84-L109)
  - [_link.py](../../../tools/_link.py#L329-L331)
- **Problem:**
  - In `modbus_connection`, `ModbusConnectionError` inherits from `ModbusError` (`issubclass(ModbusConnectionError, ModbusError) is True`).
  - `_link.run()` documents and implements exit code `2` for lost-link errors (`ModbusConnectionError`), and `_link.read_or_none()` plus `scan_register_windows.py` explicitly re-raise `ModbusConnectionError` before catching `ModbusError`.
  - Four tools omit that re-raise:
    - `write_registers.py` catches `ModbusConnectionError` as a normal write error, continues looping if `--keep-going` is set, and exits `1` instead of `2`.
    - `raw_requests.py` and `benchmark_gateway.py` catch `ModbusConnectionError`, keep hammering the dead link for all remaining units/requests/rounds, and exit `1` instead of `2`.
    - `profile_register_reads.py` catches `ModbusConnectionError`, keeps looping across all units/specs/cycles, and always returns exit code `0` even when 100% of requests failed.
  - Additionally, `_link.py:330` prints `"ERROR: lost the serial connection: ..."` even when connected over `socket://` or `tcp://`.
- **Recommendation:**
  - Add `except ModbusConnectionError: raise` before `except ModbusError:` in `write_registers.py`, `raw_requests.py`, `benchmark_gateway.py`, and `profile_register_reads.py`.
  - Return `1 if any(failures.values()) else 0` in `profile_register_reads.py`.
  - Update `_link.py:330` wording to `"ERROR: lost the gateway connection: {err}"`.

### P2-4 — `MbapRtuTcpMockBridge` has a per-request backend teardown race under `--single-client`

- **Severity:** P2 — High (flaky/broken `--mbap-port --single-client` mock mode)
- **Locations:**
  - [mock_gateway.py](../../../tools/mock_gateway.py#L383-L388) (`RtuTcpMockGateway._handle_client`)
  - [mock_gateway.py](../../../tools/mock_gateway.py#L825-L847) (`MbapRtuTcpMockBridge._exchange`)
- **Problem:**
  - `MbapRtuTcpMockBridge._exchange()` opens a brand-new TCP connection to `RtuTcpMockGateway` for every single MBAP request and closes it in `finally:`.
  - Under `--single-client`, `RtuTcpMockGateway._handle_client()` rejects any incoming TCP connection while `self._active_clients > 0`. When an MBAP client sends two consecutive requests, `MbapRtuTcpMockBridge` can open the second backend TCP socket before `RtuTcpMockGateway`'s server-side coroutine for the first socket finishes `finally: self._active_clients -= 1`, causing the RTU backend to spuriously drop the bridge's own connection.
  - Existing `test_cli_applies_single_client_limit_to_mbap_bridge` only checks socket acceptance without exchanging consecutive MBAP requests.
- **Recommendation:**
  - Maintain a reusable backend `(reader, writer)` per MBAP client session in `MbapRtuTcpMockBridge` (closing and dropping the cached backend socket on any `OSError`, `IncompleteReadError`, or `TimeoutError` so stale bytes can never leak into a subsequent request, and closing cleanly in `finally:`).
  - Add a regression test in `test_mock_gateway.py` verifying that rapid consecutive MBAP requests succeed with `--single-client` enabled while a second concurrent MBAP client is still rejected.

### P3-1 — `tools/_link.py` `discover_units()` drifts from `modbus_helpers.discover_gateway_nodes()`

- **Severity:** P3 — Medium (stale phantom units on empty gateways)
- **Locations:**
  - [_link.py](../../../tools/_link.py#L233-L242)
  - [modbus_helpers.py](../../../custom_components/meltem_ventilation/modbus_helpers.py#L214-L238)
- **Problem:**
  - When `node_count == 0`, `_link.discover_units()` still reads 1 register at `REGISTER_GATEWAY_NODE_ADDRESS_1` (`43902`) because of `max(1, min(32, node_count))`. If register `43902` retains a stale non-zero slot, the tools report a non-existent unit instead of `[]`.
  - Unlike `modbus_helpers.discover_gateway_nodes()`, `_link.discover_units()` does not exclude `GATEWAY_DEVICE_ID` (`1`), out-of-range addresses (`not 2 <= address <= 247`), or duplicate entries.
- **Recommendation:**
  - Return `[]` immediately when `node_count <= 0`; filter discovered addresses to valid unit IDs (`2 <= address <= 247`) while deduplicating in pairing order.

### P3-2 — `tools/count_requests.py` leaks global counter state, reports stale errors, and lacks CLI guards

- **Severity:** P3 — Medium (inaccurate diagnostics tool & crash on `--diagnostics-every 0`)
- **Locations:**
  - [count_requests.py](../../../tools/count_requests.py#L30-L57) (`CountingUnit.counts`)
  - [count_requests.py](../../../tools/count_requests.py#L147-L165) (`run_job`)
  - [count_requests.py](../../../tools/count_requests.py#L89-L123) (`parse_args`)
- **Problem:**
  - `CountingUnit.counts` is a class-level mutable `Counter[int]` that is never cleared, leaking counts across repeated invocations in the same process.
  - `run_job()` uses `client.read_room_state()` and inspects `state.read_health_for(group).consecutive_failures` instead of `client.read_room()` + `outcome.errors` (as `benchmark_integration_like.py` already fixed), so historical errors on skipped/backed-off groups are falsely logged as failures on subsequent jobs.
  - `--diagnostics-every 0` triggers `ZeroDivisionError` at `round_number % args.diagnostics_every == 0`; `--rounds <= 0` and `--interval < 0` are not rejected.
- **Recommendation:**
  - Allow an explicit `counts: Counter[int] | None = None` on `CountingUnit` / `counting_client()` (defaulting to `CountingUnit.counts` for compatibility, and using a fresh `Counter` inside `poll()` or resetting cleanly).
  - Switch `run_job()` to `client.read_room()` and report only `outcome.errors` for groups in `plan.read_groups()`.
  - Validate `--rounds >= 1`, `--diagnostics-every >= 1`, and `--interval >= 0` in `parse_args()`.

### P3-3 — Missing CLI validation, label collisions, path sanitization, and import inconsistency across `tools/`

- **Severity:** P3 — Low (CLI ergonomics, edge-case crashes, and path safety)
- **Locations:**
  - [_link.py](../../../tools/_link.py#L291-L306) (`parse_register_range`)
  - [raw_requests.py](../../../tools/raw_requests.py#L91-L149)
  - [benchmark_integration_like.py](../../../tools/benchmark_integration_like.py#L287) (`_observe`), [L548-L590](../../../tools/benchmark_integration_like.py#L548-L590)
  - [capture_setting_family.py](../../../tools/capture_setting_family.py#L139-L145), [L289-L302](../../../tools/capture_setting_family.py#L289-L302)
  - [scan_register_windows.py](../../../tools/scan_register_windows.py#L37-L75)
  - [benchmark_gateway.py](../../../tools/benchmark_gateway.py#L107-L108)
  - [profile_register_reads.py](../../../tools/profile_register_reads.py#L51-L52)
  - [watch_register_changes.py](../../../tools/watch_register_changes.py#L30-L56)
  - [run_pymodbus_baseline.py](../../../tools/run_pymodbus_baseline.py#L14)
- **Problem:**
  - `parse_register_range()` does not check `0 <= start <= end <= 0xFFFF` (or convert non-integer `ValueError` to `argparse.ArgumentTypeError`).
  - `raw_requests.py` keys `tallies` by `request.label`, so repeating the same `--read` (e.g., `--read 41100:3 --read 41100:3`) merges both requests into one tally and prints impossible ratios like `ok=2/1`; `--rounds <= 0` and `--interval < 0` are accepted.
  - `benchmark_integration_like.py` divides `observe_seconds / sample_interval` without checking `--sample-interval > 0` (`ZeroDivisionError`), accepts negative `--gap`/`--rate`/`--settle-seconds`/`--poll-interval`/`--idle-seconds`/`--observe-seconds` or non-positive `--cycles`/`--max-polls`, and prints `"between 1 and 0"` when `len(rooms) == 0` in single-room modes.
  - `capture_setting_family.py` `build_output_path()` only replaces whitespace in `--label`, so labels containing `/`, `\`, or `..` (e.g., `low/60`) fail with `FileNotFoundError` or escape `--output-dir`; it also creates `--output-dir` before `open_link()` succeeds.
  - `scan_register_windows.py` does not validate `0 <= --start <= --end <= 65535`.
  - `benchmark_gateway.py`, `profile_register_reads.py`, and `watch_register_changes.py` do not validate positive `--cycles` or non-negative `--gap`/`--interval`; `watch_register_changes.py` `DEFAULT_RANGES` reads `41020..41021` twice (`41016:6` already includes `41020..41021`).
  - `run_pymodbus_baseline.py` uses `from _pymodbus_compat import ...`, failing with `ModuleNotFoundError` when invoked as `python -m tools.run_pymodbus_baseline` (unlike every other script in `tools/`).
- **Recommendation:**
  - Add register-range bounds (`0..65535`) in `_link.parse_register_range()` and `scan_register_windows.py`.
  - Track per-request tallies by list index (or deduplicated `(request, Tally)` pairs) in `raw_requests.py`, and validate numeric CLI options across `raw_requests.py`, `benchmark_integration_like.py`, `benchmark_gateway.py`, `profile_register_reads.py`, and `watch_register_changes.py` (and remove the overlapping `41020:2` duplicate from `watch_register_changes.DEFAULT_RANGES`).
  - Handle empty `rooms` cleanly in `benchmark_integration_like.py` single-room mode (`ERROR: no rooms discovered`).
  - Sanitize non-filename characters (including `/`, `\`, `..`) in `capture_setting_family.build_output_path()` and defer `output_dir.mkdir(...)` until after `capture_snapshot()` succeeds.
  - Support `from tools._pymodbus_compat import ...` (with fallback to `_pymodbus_compat` for direct script invocation) in `run_pymodbus_baseline.py`.

### P4-1 — `FakeCoordinatorClient` and `common.py` helpers drifted from `MeltemModbusClient`

- **Severity:** P4 — Medium (mock fidelity gap masking real coordinator paths)
- **Locations:**
  - [common.py](../../../tests/components/meltem_ventilation/common.py#L31-L63) (`make_read_result`, `with_fresh_read_groups`)
  - [common.py](../../../tests/components/meltem_ventilation/common.py#L118-L262) (`FakeCoordinatorClient`)
- **Problem:**
  - `make_read_result()` constructs `ReadJobOutcome` without `value_groups` (defaulting to `frozenset()`). Consequently, `read_health.job_read_received_values()` is **always `False`** in every coordinator test driven by `FakeCoordinatorClient` or `_read_result()`, silently bypassing the primary `value_groups` branch in `read_health.py:194` and only passing `job_read_succeeded()` via the `unit_success_groups` fallback.
  - `with_fresh_read_groups()` never sets `last_success_monotonic`, whereas real `MeltemModbusClient._updated_read_health()` always stamps `last_success_monotonic=time.monotonic()`. (Note: default behavior must remain compatible with `freezegun` tests that advance wall clock without patching `time.monotonic`, so exposing an optional `monotonic: float | None = None` parameter preserves backward compatibility while enabling monotonic fidelity tests.)
  - `FakeCoordinatorClient.write_control_setting()` returns `value` un-normalized instead of calling `normalize_control_setting(setting_key, value)` (inconsistent with real `MeltemModbusClient.write_control_setting()` and with `FakeCoordinatorClient.async_write_external_input_setting()`).
  - `FakeCoordinatorClient.discover_gateway_units()` accepts `strict: bool = False` but discards `strict` instead of recording it (preventing tests from asserting strict vs non-strict discovery calls), and `write_operating_mode()` discards `balanced_level` and `extract_level`.
- **Recommendation:**
  - Populate `value_groups=frozenset(ok)` by default in `make_read_result()` (with an optional `value_groups: Iterable[str] | None = None` override so tests can still simulate placeholder-only / RF-only answers explicitly).
  - Add optional `monotonic: float | None = None` to `with_fresh_read_groups()`.
  - Normalize values via `normalize_control_setting(setting_key, value)` in `FakeCoordinatorClient.write_control_setting()`.
  - Record `strict` calls (e.g. `discover_strict_calls` or optional attribute without breaking existing `discover_calls` tuple checks) and full operating-mode arguments (`write_operating_mode_details`) on `FakeCoordinatorClient`.

### P4-2 — `tools/_mock_model.py` leaves `REGISTER_SOFTWARE_VERSION` and `REGISTER_RF_SIGNAL_STRENGTH` at `0`

- **Severity:** P4 — Low (mock register defaults mask signed-16-bit RSSI decoding in E2E tests)
- **Locations:**
  - [_mock_model.py](../../../tools/_mock_model.py#L205-L264) (`unit_registers`)
  - [modbus_client.py](../../../custom_components/meltem_ventilation/modbus_client.py#L974-L975) (`rf_signal_strength` two's-complement decode)
- **Problem:**
  - `unit_registers()` leaves `REGISTER_SOFTWARE_VERSION` (`40004`) at `0` instead of a realistic firmware version (e.g., `2326`) and leaves `REGISTER_RF_SIGNAL_STRENGTH` (`40109`) at `0` (`0 dBm`) instead of a realistic negative signed 16-bit RSSI (e.g., `-43 dBm` encoded as `65493` / `0xFFD5`).
  - As a result, end-to-end integration tests against `mock_gateway.py` never exercise `modbus_client.py`'s negative two's-complement conversion (`if value >= 0x8000: value -= 0x10000`) or realistic software-version display.
- **Recommendation:**
  - Seed `REGISTER_SOFTWARE_VERSION = 2326` and `REGISTER_RF_SIGNAL_STRENGTH = 65493` (`-43 dBm` two's complement) in `unit_registers()` (keeping `REGISTER_RF_LAST_SEEN_AGE = 0`, which is asserted by `test_mock_gateway.py`), and verify decoded `-43` dBm and `2326` in `test_mock_gateway.py`.

### P4-3 — Coverage gaps in sub-98% production modules and untested `tools/` scripts

- **Severity:** P4 — Medium (test blind spots across production error branches and CLI tools)
- **Locations:**
  - Production modules below 98% coverage:
    - [device.py](../../../custom_components/meltem_ventilation/device/device.py#L193) (`96%`: `193, 213, 231` — `None`-register `ModbusProtocolError` paths for RF stats, MAC, uptime)
    - [gateway_reads.py](../../../custom_components/meltem_ventilation/gateway_reads.py#L285-L321) (`97%`: unsupported external-input key, disabling never-enabled external input, retry when disabled)
    - [modbus_helpers.py](../../../custom_components/meltem_ventilation/modbus_helpers.py#L106-L113) (`97%`: non-matching / broken symlinks raising `OSError` in `resolve_preferred_port_path`; unknown profile fallback at line `406`)
    - [services.py](../../../custom_components/meltem_ventilation/services.py#L75-L101) (`97%`: loaded entry without `runtime_data`, device with `config_entry_id=None`, foreign/unloaded entry device, non-Meltem device identifiers)
    - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L736-L743) (`97%`: cancelled app setup code read, `None` setup code preserving prior value, `cumulative_diagnostics is None` fallback at lines `873, 880`)
  - Untested CLI tools: `benchmark_gateway.py`, `capture_setting_family.py`, `count_requests.py`, `probe_airios_bridge.py`, `profile_register_reads.py`, `scan_register_windows.py`, `watch_register_changes.py`.
- **Recommendation:**
  - Add targeted unit tests for the uncovered error/edge branches in `device/device.py`, `gateway_reads.py`, `modbus_helpers.py`, `services.py`, and `sensor.py` (bringing all of those modules above 98%).
  - Expand `test_tools.py` to test the safety guards, lost-link exit codes, CLI validation, `discover_units()`, `count_requests.py`, `capture_setting_family.py`, `benchmark_gateway.py`, `profile_register_reads.py`, `scan_register_windows.py`, `probe_airios_bridge.py`, and `watch_register_changes.py`.

## Proposed Implementation Plan

If approved, Phase 11 implementation will:

1. **Harden `tools/_link.py` & `tools/write_registers.py` (`P2-1`, `P2-2`, `P3-1`):**
   - Expand `GuardedUnit` to guard all mutating `TmodbusUnit` methods, FC `0x08` sub-functions (`sub_function != 0`), and broadcast `0` on all raw methods; validate unit IDs (`1..247`) and register bounds (`0..65535`).
   - Pre-validate all `--write` entries and bounds in `write_registers.py` before calling `open_link()`.
   - Align `_link.discover_units()` with `modbus_helpers.discover_gateway_nodes()` (return `[]` on `node_count == 0`, filter invalid/gateway IDs, deduplicate) and update `_link.run()` lost-link wording.
2. **Fix lost-link handling, state hygiene, and CLI validation across `tools/` (`P2-3`, `P3-2`, `P3-3`):**
   - Re-raise `ModbusConnectionError` before `except ModbusError` in `write_registers.py`, `raw_requests.py`, `benchmark_gateway.py`, and `profile_register_reads.py`; return non-zero on failures in `profile_register_reads.py`.
   - Fix `count_requests.py` counter isolation, switch `run_job()` to `client.read_room()` + `outcome.errors`, and validate CLI args.
   - Fix `raw_requests.py` duplicate `--read` tallies, `capture_setting_family.py` label sanitization & deferred directory creation, `benchmark_integration_like.py` / `scan_register_windows.py` / `watch_register_changes.py` CLI validation & duplicate default range, and `run_pymodbus_baseline.py` module import compatibility.
3. **Fix `MbapRtuTcpMockBridge` `--single-client` race & mock defaults (`P2-4`, `P4-2`):**
   - Reuse a per-client backend RTU socket in `MbapRtuTcpMockBridge` (reconnecting cleanly after any backend error/timeout).
   - Seed realistic `REGISTER_SOFTWARE_VERSION` (`2326`) and `REGISTER_RF_SIGNAL_STRENGTH` (`65493`, `-43 dBm`) in `tools/_mock_model.py`.
4. **Improve test double fidelity & close test blind spots (`P4-1`, `P4-3`):**
   - Update `tests/components/meltem_ventilation/common.py` (`make_read_result`, `with_fresh_read_groups`, `FakeCoordinatorClient`).
   - Add targeted regression tests across `test_tools.py`, `test_mock_gateway.py`, `test_mock_gateway_model.py`, `test_modbus_client.py`, `test_modbus_helpers.py`, `test_optional_gateway_reads.py`, `test_services.py`, and `test_sensor_platform.py`.
5. **Run full validation** (`ruff format --check`, `ruff check`, `mypy --strict`, `pyright@1.1.414`, `markdownlint-cli2@0.24.0`, `pytest -n auto --dist worksteal --cov`) and commit on `chore/comprehensive-review`.

## Status

- **Audit:** Complete (2026-12-18)
- **Implementation:** Complete and verified (2026-12-18) — all 10 findings (`P2-1..P2-4`, `P3-1..P3-3`, `P4-1..P4-3`) implemented with regression tests, bringing total branch coverage to **99.14%** (`1,896` passing tests, `30/47` production modules at `100%`, `153` snapshots passing) with zero lint/type/markdown errors.
