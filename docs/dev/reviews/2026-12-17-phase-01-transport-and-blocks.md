# Phase 01 Review: Transport, Connection Models, Register Blocks & Hardware Contract

Review date: **2026-12-17**
Reviewed state: `v6.0.1` (`0cb7699` on `chore/comprehensive-review`)
Action plan: [2026-12-17-comprehensive-review-plan.md](../plans/2026-12-17-comprehensive-review-plan.md#phase-01--transport-connection-models-register-blocks--hardware-contract)

## Scope Reviewed

- **Production modules (~2,004 LOC):**
  - `custom_components/meltem_ventilation/const.py`
  - `custom_components/meltem_ventilation/models.py`
  - `custom_components/meltem_ventilation/gateway_connection.py`
  - `custom_components/meltem_ventilation/device/__init__.py`
  - `custom_components/meltem_ventilation/device/components.py`
  - `custom_components/meltem_ventilation/device/device.py`
  - `custom_components/meltem_ventilation/device/transport.py`
- **Tests cross-checked:** `test_gateway_connection.py`, `test_transport.py`,
  `test_serial_protocol.py`, `test_rtu_tcp_protocol.py`, plus MBAP loopback
  coverage in `test_mock_gateway.py` and client/coordinator interactions in
  `modbus_client.py` and `coordinator.py`.
- **Reference docs cross-checked:** `docs/dev/reference/modbus.md`,
  `docs/dev/reference/models.md`, `docs/dev/reference/gateway.md`,
  `docs/dev/MELTEM.md`, `docs/dev/DEVELOPER.md`, `docs/dev/HARDWARE_BACKLOG.md`.

## Findings Summary

| ID | Severity | Area | Summary | Status |
| --- | --- | --- | --- | --- |
| P1-1 | P1 | `models.py` | `RoomState.has_data` counts bridge-local `401xx` RF fields as unit data | Fixed |
| P2-1 | P2 | `gateway_connection.py` | `_normalize_host` accepts invalid IPv4-like strings and bracketed non-IPv6 hosts | Fixed |
| P2-2 | P2 | `gateway_connection.py` | `SerialGatewayConnection` lacks validation (allows empty strings and `serialx` URIs) | Fixed |
| P2-3 | P2 | `device/device.py` | `MeltemGateway.async_read_node_count` / `async_read_node_addresses` diverge on `None` and bounds | Fixed |
| P3-1 | P3 | `device/transport.py` | `TransportPolicy.shutdown()` does not wake sleepers or skip the 5 s write retry sleep | Fixed |
| P3-2 | P3 | `device/transport.py` | Fragile read-retry guard in `run()` and redundant `_request_lock` | Fixed |
| P5-1 | P5 | `models.py` | `RoomState.read_health_for()` allocates a temporary dict on every entity availability check | Fixed |

## Detailed Findings

### [P1-1] `RoomState.has_data` counts bridge-local `401xx` RF fields as real unit data

- **Severity:** P1 (Critical — availability state machine inconsistency)
- **Location:** `custom_components/meltem_ventilation/models.py:203-225`
  (`RoomState.has_data`, `_ROOM_VALUE_FIELDS`), interacting with
  `coordinator.py:580-583` (`room_available`) and `coordinator.py:787`
  (startup data check).
- **Root cause:**
  The `M-WRG-GW` gateway answers the five `401xx` RF diagnostic registers
  (`40100`, `40101`, `40103`, `40104`, `40109`) from its own local bridge
  state even when the ventilation unit behind it is powered off or unreachable
  over RF. Three parts of the codebase already enforce this invariant:
  1. `device/transport.py:219` excludes `BRIDGE_RF_REGISTERS` from updating
     `_last_read_answer[unit_id]` and clearing quarantine.
  2. `modbus_client.py:595` excludes `_BRIDGE_RF_COMPONENTS` from
     `job.unit_success_groups`.
  3. `modbus_client.py:942` excludes `_BRIDGE_RF_COMPONENTS` from
     `job.value_groups`.

  However, `_ROOM_VALUE_FIELDS` in `models.py:221-225` only excludes
  `{"group_read_health", "mode_status_raw"}`, leaving `rf_comm_status`,
  `device_fault`, `value_error_status`, `rf_last_seen_age_seconds`, and
  `rf_signal_strength` inside `_ROOM_VALUE_FIELDS`.
- **Verified reproduction:**
  Running `MeltemModbusClient.read_room(..., RefreshPlan.only(refresh_status=True))`
  against a unit where `41016..41018` fails with `AcknowledgeError` (`0x05`)
  and only bridge-local `40101 = 1` (`rf_comm_status = True`) answers produces:
  - `state.rf_comm_status == True`, `state.error_status is None`
  - `outcome.unit_success_groups == frozenset()`
  - `outcome.value_groups == frozenset()`
  - `client.seconds_since_successful_read(2) is None`
  - **`state.has_data is True`**
- **Impact:**
  At startup (or after reload), if an unreachable unit gets its `status` job
  polled before reaching `ROOM_UNAVAILABLE_AFTER_FAILURES = 3`,
  `coordinator.room_available()` returns `True` (since `read_failures < 3` and
  `seconds_since_successful_read` is `None`). Control entities (`fan`,
  `select`, `switch`, `number` with `_requires_fresh_read_group = False`) and
  room `connectivity` falsely become available/connected for a dead unit, and
  `coordinator.py:787` (`not any(state.has_data ...)`) treats the integration
  as having real unit data even when every unit behind the gateway is offline.
- **Proposed fix:**
  Exclude the five bridge-local RF fields (`rf_comm_status`, `device_fault`,
  `value_error_status`, `rf_last_seen_age_seconds`, `rf_signal_strength`) from
  `_ROOM_VALUE_FIELDS` in `models.py`, and add unit + coordinator regression
  tests confirming a bridge-only `40101` answer leaves `has_data is False` and
  `room_available(...) is False`.

### [P2-1] `_normalize_host()` accepts invalid IPv4-like strings and bracketed non-IPv6 hosts

- **Severity:** P2 (High — host input validation gap)
- **Location:** `custom_components/meltem_ventilation/gateway_connection.py:36-66`
- **Root cause:**
  1. Lines 40–41 strip `[` and `]` unconditionally before checking whether the
     inner string is an `IPv6Address`, allowing `"[example.com]"` and
     `"[192.168.1.1]"` to pass and normalize silently.
  2. When `ipaddress.ip_address(host)` raises `ValueError` (for example on a
     typo like `"192.168.1.999"`, `"999.999.999.999"`, `"192.168.1.1."`, or a
     bare integer `"12345"`), `_normalize_host()` falls through to the DNS
     hostname check where `_HOST_LABEL` permits all-numeric labels with no
     all-numeric TLD check.
- **Impact:**
  Mistyped IPv4 addresses bypass immediate form validation (`invalid_host`)
  and stall waiting for DNS resolution before surfacing a generic
  `cannot_connect` error. Bare integers like `"12345"` are accepted and can be
  interpreted by OS `getaddrinfo` as 32-bit IPv4 addresses.
- **Proposed fix:**
  - If the input is wrapped in `[...]`, require `isinstance(address, ipaddress.IPv6Address)`
    (reject bracketed IPv4 or DNS names).
  - After IDNA encoding, reject hostnames whose rightmost non-empty label is
    all ASCII digits (RFC 3696 §2 / WHATWG URL host validation), while
    continuing to allow valid single-label LAN hostnames such as `bridge`,
    `esp-01`, or `bridge.local`.
  - Add parametrized regression tests in `test_gateway_connection.py`.

### [P2-2] `SerialGatewayConnection` has no input validation and accepts empty strings or `serialx` URIs

- **Severity:** P2 (High — connection model boundary gap)
- **Location:** `custom_components/meltem_ventilation/gateway_connection.py:69-94`
  (also exposed via `config_flow.py:157` in `async_step_confirm_usb`).
- **Root cause:**
  Unlike `_NetworkGatewayConnection`, `SerialGatewayConnection` has no
  `__post_init__`. Direct construction accepts `""`, `"   "`, surrounding
  whitespace, non-string types, and `serialx` URI schemes such as
  `"socket://host:5020"` or `"tcp://host:5020"`, which `serialx` silently
  opens as a TCP connection even though `connection_type == "serial"`.
- **Proposed fix:**
  Add `__post_init__` to `SerialGatewayConnection` that validates
  `isinstance(self.port, str)`, strips surrounding whitespace, and rejects
  empty strings or strings containing `"://"` (raising `ValueError`). Add
  regression tests in `test_gateway_connection.py`.

### [P2-3] `MeltemGateway.async_read_node_count()` and `async_read_node_addresses()` diverge on `None` and bounds

- **Severity:** P2 (High — protocol error handling & bounds safety)
- **Location:** `custom_components/meltem_ventilation/device/device.py:232-256`
- **Root cause:**
  1. `async_read_node_count()` (line 236) returns
     `int(self.node_count.value or 0)`, silently converting `None` to `0`,
     whereas every other `MeltemGateway` reader (`async_read_rf_statistics`,
     `async_read_mac`, `async_read_uptime`, `async_read_utc_clock`) raises
     `ModbusProtocolError` when a register decodes as `None`.
  2. `async_read_node_addresses(count)` (lines 247–256) creates an invalid
     reversed range `(43902, 43901)` when `count <= 0`, does not enforce the
     Modbus FC `0x03` single-request limit of `125` registers, and raises
     `TypeError` instead of `ModbusProtocolError` if `values[key]` is `None`.
- **Proposed fix:**
  - In `async_read_node_count()`, raise `ModbusProtocolError` when
    `self.node_count.value is None`.
  - In `async_read_node_addresses(count)`, return `[]` for `count == 0`, raise
    `ValueError` when `count < 0` or `count > 125`, and raise
    `ModbusProtocolError` if any decoded register value is `None`.
  - Add unit tests covering these edge cases.

### [P3-1] `TransportPolicy.shutdown()` does not wake sleepers or short-circuit the 5 s write retry delay

- **Severity:** P3 (Medium — unload/shutdown responsiveness)
- **Location:** `custom_components/meltem_ventilation/device/transport.py:88-91`,
  `116-120`, `209-213`
- **Root cause:**
  `shutdown()` sets `self._closed = True` without signalling tasks sleeping in
  `_wait_for_read_slot()` (up to `2.0 s` at `0.5 req/s`) or sleeping in
  `run()`'s `await async_sleep(self._connection_retry_delay)` (`5.0 s` on a
  write `ModbusConnectionError`). In addition, `run()` line 212 enters the
  `5.0 s` retry sleep without checking `self._closed` first, holding
  `_operation_lock` for the full delay during config-entry unload or Home
  Assistant shutdown.
- **Proposed fix:**
  Track shutdown with an `asyncio.Event` (set in `shutdown()`) and introduce a
  small `_sleep_until_closed(seconds)` helper that checks `self._closed` first
  and wakes immediately if `shutdown()` is called during `async_sleep(seconds)`
  (preserving compatibility with `async_sleep` test monkeypatches). Add
  regression tests in `test_transport.py` verifying immediate wakeup on
  `shutdown()` during both read-slot pacing and write retry delay.

### [P3-2] Fragile read-retry guard in `TransportPolicy.run()` and redundant `_request_lock`

- **Severity:** P3 (Medium — concurrency clarity & defensive hardening)
- **Location:** `custom_components/meltem_ventilation/device/transport.py:73-74`,
  `209-217`, `243`
- **Root cause:**
  1. For `ModbusConnectionError` and `NO_ANSWER_ERRORS`, `_attempt()` already
     unconditionally sets `_unanswered_reads[unit_id]` for every read.
     Checking `if is_read and self.read_delayed(unit_id): raise` in `run()`
     works only as long as less than `TRANSPORT_READ_RECOVERY_SECONDS` (`5 s`)
     elapsed between `_attempt()` and the `except` handler; under a scheduling
     stall or GC pause `>= 5 s`, a lost-link or timed-out read would
     unexpectedly retry (and sleep `5 s` on `ModbusConnectionError`).
  2. `self._request_lock` (line 74, 243) is acquired only inside `_attempt()`,
     which is called solely from `run()` while `self._operation_lock` (line
     202) is already held.
- **Proposed fix:**
  - In `run()`, unconditionally re-raise `ModbusConnectionError` when
    `is_read` is `True`; split `except _GATEWAY_TARGET_ERRORS:` (always retry
    once) from `except NO_ANSWER_ERRORS:` (immediately re-raise if `is_read`,
    retry once for writes).
  - Remove the redundant `self._request_lock`.

### [P5-1] Repeated temporary `dict` allocation in `RoomState.read_health_for()`

- **Severity:** P5 (Low — hot-path allocation cleanliness)
- **Location:** `custom_components/meltem_ventilation/models.py:209-212`
- **Root cause:**
  `read_health_for()` constructs `dict(self.group_read_health)` on every call,
  even though it is invoked per entity on every coordinator update and
  availability check.
- **Proposed fix:**
  Iterate directly over `self.group_read_health` (`<= 14` entries) and return
  the matching `ReadHealth` or `EMPTY_READ_HEALTH`.

## Verified Clean & Open Design Notes

- **Register blocks and hardware contract (`const.py`, `device/components.py`,
  `device/device.py`):** Verified consistent with `docs/dev/reference/modbus.md`,
  `docs/dev/reference/models.md`, and `docs/dev/MELTEM.md`. Specifically:
  - `ExtractAirQuality` + `SupplyAirQuality` + `SupplyTemperature` on `-F`/`-FC`
    and `AirQuality` + `SupplyTemperature` on `O/VOC-AUL` preserve the `v6.0.1`
    `HW-10` split-read guarantee.
  - `restrict_fields()` shrinks `register_ranges` as intended: `(41004, 41005)`
    on plain temperatures, `(41006, 41006)` on `-F` extract air quality, and
    `(42000, 42002)` on `-F` control settings.
  - All `const.py` cross-tables (`ENTITY_DOMAIN_BY_KEY`, `ENTITY_PROFILES`,
    `READ_GROUP_ENTITY_KEYS`, `GATEWAY_REQUIRED_ROOM_ENTITY`,
    `CONTROL_SETTING_LIMITS`, `EXTERNAL_INPUT_LIMITS`) and
    `RefreshPlan.read_groups()` are 100% consistent.
- **IPv6 & MBAP transport:** Verified that `serialx` `SocketSerialTransport`
  preserves IPv6 scope IDs cleanly (`socket://[fe80::1%en0]:5020`), and that
  `test_mock_gateway.py` already exercises `ModbusTcpGatewayConnection` (MBAP)
  end-to-end against a real local bridge.
- **Resolved design note — `MeltemGateway.async_read_utc_clock()` rejecting `0`:**
  `device/device.py:249` now rejects `0` alongside `None` and `0xFFFFFFFF`, so
  an offline gateway whose RTC has not synced reports `unknown` instead of
  `1970-01-01T00:00:00Z`. Updated `test_modbus_client.py` accordingly.
