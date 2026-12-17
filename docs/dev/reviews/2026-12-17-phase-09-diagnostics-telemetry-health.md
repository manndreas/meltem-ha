# Phase 09 Review: Diagnostics, Cumulative Telemetry & System Health

Review date: **2026-12-17**
Branch: `chore/comprehensive-review` (baseline after Phase 08 commit `8ef3d45`)
Scope:

- `custom_components/meltem_ventilation/diagnostics.py` (215 LOC)
- `custom_components/meltem_ventilation/cumulative_diagnostics.py` (298 LOC)
- `custom_components/meltem_ventilation/system_health.py` (91 LOC)
- Cross-module interactions in `__init__.py`, `coordinator.py`, `device/transport.py`, `read_health.py`, `write_confirmation.py`, `gateway_connection.py`, `sensor.py`, and `button.py`
- Tests: `test_diagnostics_and_system_health.py`, `test_cumulative_diagnostics.py`, `test_snapshots.py` (diagnostics snapshot), and `test_init.py` (lifecycle flush/remove tests)

## Summary

Phase 09 audited the diagnostics download, persistent cumulative telemetry counters, and Home Assistant System Health reporting (~604 LOC) together with their cross-module lifecycle hooks and tests. The overall architecture is clean and well-considered: gateway credential registers (`41030..41098` on gateway unit `1`) are never read or exposed anywhere in the integration; `diagnostics.py` already captures `transport_diagnostics()`, `cumulative_diagnostics`, and `write_confirmations` before running the live gateway discovery probe (preserving the `v4.2.0` P3-1 fix); `system_health.py` is strictly non-blocking and matches every key in `strings.json`; and `CumulativeDiagnostics` cleanly throttles writes via Home Assistant's `Store.async_delay_save` (which registers an `EVENT_HOMEASSISTANT_FINAL_WRITE` flush hook on HA shutdown) while recovering gracefully from missing or malformed counter fields.

The audit identified **9 findings** across P2–P4 (no P0 or P1 findings):

- **4 P2 (High):**
  - A late transport callback from an in-flight Modbus request that finishes after `async_unload_entry()` (or failed `async_setup_entry()`) can still call `CumulativeDiagnostics._schedule_save()`, arming a zombie `Store.async_delay_save()` timer on the unloaded instance that later overwrites a reloaded entry's counters or resurrects a deleted entry's storage file.
  - `redact_port()` performs case-sensitive exact matching and does not tolerate omitted trailing FQDN dots, allowing mixed-case DNS hostnames, uppercase IPv6 addresses, Windows COM port case variants, and trailing-dot FQDNs to leak unredacted in diagnostics downloads, System Health, and Read Health attributes.
  - `connection_secret()` returns `""` whenever `gateway_connection_from_data()` raises `KeyError` or `ValueError`, silently failing open and disabling all port/host redaction on partially invalid `entry.data`.
  - `CumulativeDiagnostics.__init__()` validates `request_attempts` and `request_failures` independently without enforcing `request_attempts >= request_failures`, so partially corrupt storage can report negative `successful_attempts` and more failures than total attempts.
- **4 P3 (Medium):**
  - `system_health_info()` accesses `entries[0].runtime_data` without guarding against missing `runtime_data`, and reports `"loaded_entries": len(entries)` while silently ignoring `entries[1:]` on legacy multi-entry installations.
  - `async_get_config_entry_diagnostics()` reads half of the coordinator fields *after* `await coordinator.async_discover_gateway_units()` (mixing pre- and post-poll state when a poll finishes during the probe) and places no timeout cap on the live discovery probe.
  - `CumulativeDiagnostics.async_reset()` only notifies reset listeners *after* `await self.async_flush()` (leaving sensors stale if flush is cancelled or raises), `async_flush()` updates `_last_save_scheduled_at` *after* `await` (risking clobbering a concurrent `_schedule_save()`), and timestamps use `datetime.now(UTC)` instead of `dt_util.utcnow()`.
  - `_serialize_entry()` does not pass `entry.title` through `redact_port()`, so a user-renamed entry containing the serial path or gateway host/IP leaks verbatim in diagnostics downloads.
- **1 P4 (Low / Tests):**
  - Phase 09 tests do not yet cover `CumulativeDiagnostics.async_create()` error/non-mapping recovery, `async_remove()`, `sensor_value()`/`sensor_attributes()`, closed-store late callbacks, case/IPv6/FQDN/`entry.title`/fallback redaction, discovery probe timeouts/cancellation, or multi-entry / missing-`runtime_data` System Health paths.

## Findings

### P2-1 — Late transport callbacks after unload/shutdown can arm zombie `Store.async_delay_save` timers

- **Severity:** P2 — High (data corruption on reload or resurrection of deleted storage after entry removal)
- **Locations:**
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L120-L151) (`record_*` → `_schedule_save`)
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L216-L238) (`async_flush`, `_schedule_save`)
  - [coordinator.py](../../../custom_components/meltem_ventilation/coordinator.py#L546-L555) (`async_shutdown`)
  - [`__init__.py`](../../../custom_components/meltem_ventilation/__init__.py#L287-L298) & [`__init__.py`](../../../custom_components/meltem_ventilation/__init__.py#L341-L349) (`async_setup_entry` cleanup & `async_unload_entry`)
  - [transport.py](../../../custom_components/meltem_ventilation/device/transport.py#L269-L292) (`TransportPolicy._attempt`)
- **Triggering sequence:**
  1. A Modbus request is already awaiting `operation(*args)` inside `TransportPolicy._attempt()`.
  2. `async_unload_entry()` runs: `coordinator.async_shutdown()` flushes `cumulative_diagnostics.async_flush()`, then `client.shutdown()` sets `TransportPolicy._closed = True`, and unload finishes.
  3. The in-flight `operation(*args)` returns (or raises a disconnect/timeout error). Because `TransportPolicy._attempt()` only checked `self._closed` *before* `await operation(*args)`, it still invokes `self._notify_request(...)` → `cumulative_diagnostics.record_request(...)` → `_schedule_save()` → `self._store.async_delay_save(self._stored_data, delay)` on the **unloaded** `CumulativeDiagnostics` instance.
  4. If the entry is reloaded, the old `Store` timer fires 10–60 s later and overwrites the reloaded entry's newer storage file with stale pre-reload counters.
  5. If the entry is deleted (`async_remove_entry()`), `CumulativeDiagnostics.async_remove()` constructs a *new* `Store` instance whose `async_remove()` cannot cancel the unloaded `Store`'s delayed timer, so the deleted `.storage/meltem_ventilation_cumulative_diagnostics_<entry_id>` file is recreated on disk 10–60 s later.
- **Concrete impact:** Stale counter overwrites after reload or orphaned storage files resurrected after config entry removal whenever unload coincides with an in-flight Modbus request.
- **Proposed fix:**
  1. Add a `close()` method (with a `_closed: bool = False` flag) on `CumulativeDiagnostics` so once closed, `record_*()` and `_schedule_save()` become no-ops and can never arm a new `Store.async_delay_save()` timer.
  2. Call `cumulative_diagnostics.close()` *before* `await cumulative_diagnostics.async_flush()` in `coordinator.async_shutdown()` and in failed-setup cleanup in `__init__.py` (so even callbacks arriving *during* the `await` of `async_flush()` cannot re-arm a delayed save, while existing tests patching `CumulativeDiagnostics.async_flush` remain compatible).
  3. Additionally check `if not self._closed:` in `TransportPolicy._attempt()` before calling `_notify_request` (or guard `_notify_request`/`_notify_link_recycle` with `if self._closed: return`) as defense in depth.

### P2-2 — `redact_port()` is case-sensitive and misses trailing-dot FQDNs

- **Severity:** P2 — High (privacy/PII redaction bypass for hostnames, IPv6, and COM ports)
- **Locations:**
  - [diagnostics.py](../../../custom_components/meltem_ventilation/diagnostics.py#L62-L76) (`redact_port`, `redact_error`)
  - [gateway_connection.py](../../../custom_components/meltem_ventilation/gateway_connection.py#L57-L72) (`_normalize_host`)
- **Triggering sequence:**
  1. `_normalize_host()` stores DNS hostnames and IPv6 addresses in lowercase and preserves a trailing FQDN dot (`"private-bridge.local."`).
  2. `redact_port()` executes `re.sub(f"{prefix}{re.escape(port)}{suffix}", REDACTED, message)` without `re.IGNORECASE` and with an exact match on `port`.
  3. When an OS, DNS resolver, socket library, or serial driver formats an error with different casing (`"Cannot resolve Private-Bridge.local"`, `"Connect to [2001:DB8::1A]:502 failed"`, `"could not open port 'com3'"`) or omits the trailing FQDN dot (`"socket://private-bridge.local:5020 timed out"`), the secret does not match and is emitted verbatim into diagnostics downloads, System Health, and Read Health attributes.
- **Concrete impact:** Configured network hostnames, IPv6 addresses, and Windows serial port names can leak unredacted into user-shared diagnostics and System Health dumps.
- **Proposed fix:**
  1. Run `re.sub(..., flags=re.IGNORECASE)` in `redact_port()`.
  2. If `port` does not start with a path separator (`/` or `\`) and ends with `.` (with a non-empty `target = port.rstrip(".")`), match `re.escape(target) + r"\.?"` using alphanumeric boundaries computed from `target` so both `"private-bridge.local."` and `"private-bridge.local"` are redacted while unrelated words (`"radio"`, `"IOError"`, `"ModbusIOException"`, `"private-bridge.localhost"`) stay intact.

### P2-3 — `connection_secret()` fails open (`""`) on partially invalid `entry.data`

- **Severity:** P2 — High (redaction silently disabled on malformed config entry data)
- **Locations:**
  - [diagnostics.py](../../../custom_components/meltem_ventilation/diagnostics.py#L52-L59) (`connection_secret`)
- **Triggering sequence:**
  1. `connection_secret(data)` delegates to `gateway_connection_from_data(data)` and catches `(KeyError, ValueError)` by returning `""`.
  2. If `entry.data` has a missing or out-of-range `CONF_NETWORK_PORT`, an unrecognized `CONF_CONNECTION_TYPE`, or a non-standard `CONF_PORT` (such as a legacy `"socket://private-bridge.local:5020"` value), `gateway_connection_from_data()` raises `KeyError` or `ValueError`.
  3. `connection_secret()` returns `""`, so every subsequent `redact_port()` / `redact_error()` call returns error messages completely unredacted even though `CONF_HOST` or `CONF_PORT` is present in `entry.data`.
- **Concrete impact:** Broken or legacy config entries—the exact cases where users are most likely to download diagnostics or paste System Health into an issue—silently skip error-string redaction.
- **Proposed fix:** In the `except (KeyError, ValueError):` branch of `connection_secret()`, fall back to returning the first non-empty stripped string from `(CONF_PORT, CONF_HOST)` (preferring `CONF_HOST` when `CONF_CONNECTION_TYPE` is not serial).

### P2-4 — Corrupted storage with `request_attempts < request_failures` yields negative `successful_attempts`

- **Severity:** P2 — High (invariant violation in persisted telemetry sensors and diagnostics)
- **Locations:**
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L45-L52) (`CumulativeDiagnostics.__init__`)
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L169) (`sensor_attributes`)
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L185) (`diagnostics`)
- **Triggering sequence:**
  1. Stored JSON is partially corrupted or manually edited so `request_attempts` is invalid (e.g., `"many"` → defaults to `0`) or smaller than the sum of `request_failures` (e.g., `{"no_answer": 5}`).
  2. `CumulativeDiagnostics.__init__()` loads `self._request_attempts = 0` and `self._request_failures = {"no_answer": 5, ...}`.
  3. Both `sensor_attributes()` and `diagnostics()` compute `self._request_attempts - self.request_failures`, reporting `successful_attempts = -5` alongside `request_attempts = 0, request_failures = 5`.
- **Concrete impact:** Impossible negative counter attributes and violated `request_attempts >= request_failures` invariants after partial storage corruption.
- **Proposed fix:** Normalize `self._request_attempts = max(_count(transport.get("request_attempts")), sum(self._request_failures.values()))` on load and compute `successful_attempts` via `max(0, self._request_attempts - self.request_failures)`.

### P3-1 — `system_health_info()` assumes `runtime_data` is set and ignores additional loaded entries

- **Severity:** P3 — Medium (crash risk on missing `runtime_data` and incomplete reporting for legacy multi-entry installs)
- **Locations:**
  - [system_health.py](../../../custom_components/meltem_ventilation/system_health.py#L33-L58) (`system_health_info`)
- **Triggering sequence:**
  1. `system_health_info()` retrieves `entries = hass.config_entries.async_loaded_entries(DOMAIN)` and immediately reads `entries[0].runtime_data` without `getattr(..., None)` guarding (unlike `diagnostics.py#L135`). If a config entry is in a transitional state without `runtime_data`, System Health raises `AttributeError`.
  2. Even though `manifest.json` now sets `"single_config_entry": true`, `system_health_info()` reports `"loaded_entries": len(entries)` and then reads only `entries[0]`, silently hiding units, errors, unavailable rooms, and stale read groups belonging to `entries[1:]` on legacy multi-entry setups.
- **Concrete impact:** Potential System Health failure during transitional states and misleading partial health data whenever more than one entry is loaded.
- **Proposed fix:** Filter to loaded entries whose `getattr(entry, "runtime_data", None)` is not `None` (returning `{"loaded_entries": 0}` if empty). Preserve the exact current output format for a single loaded entry; when multiple entries are loaded, sum `configured_units` and `state_units`, AND `last_update_success`, and aggregate `last_job_error`, `last_unit_errors`, `unavailable_units`, and `stale_read_groups` across all loaded entries (prefixed with entry title/ID to disambiguate).

### P3-2 — Diagnostics snapshot mixes pre- and post-probe state and has no timeout on live gateway discovery

- **Severity:** P3 — Medium (inconsistent snapshot across `await` and slow/hung downloads when gateway is unresponsive)
- **Locations:**
  - [diagnostics.py](../../../custom_components/meltem_ventilation/diagnostics.py#L142-L214) (`async_get_config_entry_diagnostics`)
- **Triggering sequence:**
  1. Lines 144–164 capture `transport`, `cumulative_snapshot`, and `write_confirmations` before `await coordinator.async_discover_gateway_units()`.
  2. Lines 173–211 read `last_update_success`, `next_poll_delay`, `poll_scheduled`, `state_room_count`, `last_job_error`, `last_room_errors`, `unavailable_rooms`, `rooms`, and `room_states` *after* the `await`. If a poll job finishes while the discovery probe waits for `_gateway_lock`, the returned diagnostics JSON mixes pre-poll counters with post-poll room states and errors.
  3. Because `await coordinator.async_discover_gateway_units()` has no timeout cap, a down network bridge or a poll holding `_gateway_lock` across multiple 5 s network timeouts can block the diagnostics download for 20+ seconds.
- **Concrete impact:** Diagnostics downloads can contain internally inconsistent snapshots or stall during the exact gateway outages users are trying to diagnose.
- **Proposed fix:**
  1. Snapshot all coordinator state synchronously *before* awaiting `coordinator.async_discover_gateway_units()`.
  2. Wrap the probe in `async with asyncio.timeout(DIAGNOSTICS_PROBE_TIMEOUT_SECONDS):` (e.g., `10.0` s) so a hung link or congested lock surfaces as `TimeoutError` in `gateway_probe_error` while external task cancellation (`asyncio.CancelledError`) still propagates cleanly.

### P3-3 — `CumulativeDiagnostics.async_reset()` and `async_flush()` resilience and timestamp consistency

- **Severity:** P3 — Medium (stale sensors on cancelled reset, timestamp clobber on concurrent save, wall-clock helper consistency)
- **Locations:**
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L203-L221) (`async_reset`, `async_flush`)
  - [cumulative_diagnostics.py](../../../custom_components/meltem_ventilation/cumulative_diagnostics.py#L260-L269) (`_valid_timestamp`)
- **Triggering sequence:**
  1. `async_reset()` zeroes all in-memory counters, awaits `self.async_flush()`, and only notifies `_reset_listeners` afterwards. If `async_flush()` is cancelled or raises, the counters are already `0` in memory while diagnostic sensor entities stay stale until the next 60 s timer refresh.
  2. `async_flush()` sets `self._last_save_scheduled_at = time.monotonic()` *after* `await self._store.async_save(...)`. If a concurrent `record_*()` calls `_schedule_save()` during that `await`, `_schedule_save()` advances `_last_save_scheduled_at`, and `async_flush()` then overwrites it upon resume.
  3. `async_reset()` and `_valid_timestamp()` call `datetime.now(UTC)` directly instead of `dt_util.utcnow()` used elsewhere in the integration.
- **Concrete impact:** UI sensors can lag behind an interrupted reset, concurrent save throttling can drift slightly after a reset flush, and timestamp generation diverges from Home Assistant conventions.
- **Proposed fix:**
  1. Wrap `await self.async_flush()` in `async_reset()` with `try ... finally:` so `_reset_listeners` are always notified after the in-memory reset.
  2. Record `self._last_save_scheduled_at = time.monotonic()` immediately before `await self._store.async_save(...)` in `async_flush()`.
  3. Use `dt_util.utcnow()` instead of `datetime.now(UTC)` in `cumulative_diagnostics.py`.

### P3-4 — `_serialize_entry()` does not redact the connection secret from `entry.title`

- **Severity:** P3 — Medium (privacy/PII leak when users include a host/IP or serial path in the entry title)
- **Locations:**
  - [diagnostics.py](../../../custom_components/meltem_ventilation/diagnostics.py#L79-L97) (`_serialize_entry`)
  - [diagnostics.py](../../../custom_components/meltem_ventilation/diagnostics.py#L135-L140) (`async_get_config_entry_diagnostics` unloaded branch)
- **Triggering sequence:**
  1. A user renames their Meltem config entry in Home Assistant to include the gateway host/IP or serial path (e.g., `"Meltem (192.168.1.50)"` or `"Meltem /dev/serial/by-id/usb-Honeywell_1234"`).
  2. `_serialize_entry()` redacts `TO_REDACT` keys inside `entry.data` and `entry.options`, and the outer `_redact_setup_codes()` redacts R-codes everywhere, but `entry.title` is never passed through `redact_port()`.
- **Concrete impact:** The configured host/IP or serial path leaks verbatim via `entry.title` in both loaded and unloaded diagnostics downloads.
- **Proposed fix:** Compute `port = connection_secret(entry.data)` at the top of `async_get_config_entry_diagnostics()` and redact `entry.title` via `redact_port(entry.title, port)` inside `_serialize_entry(entry, port)`.

### P4-1 — Missing Phase 09 test coverage for storage recovery, shutdown races, redaction edge cases, probe timeouts, and multi-entry System Health

- **Severity:** P4 — Low (test coverage and regression protection)
- **Locations:**
  - [test_cumulative_diagnostics.py](../../../tests/components/meltem_ventilation/test_cumulative_diagnostics.py)
  - [test_diagnostics_and_system_health.py](../../../tests/components/meltem_ventilation/test_diagnostics_and_system_health.py)
- **Observation:** Current Phase 09 unit tests leave several important resilience and privacy paths untested:
  - `CumulativeDiagnostics.async_create()` recovering from non-mapping stored JSON or `Store.async_load()` raising an exception (e.g., `UnsupportedStorageVersionError` or `OSError`).
  - `CumulativeDiagnostics.async_remove()`, `sensor_value()`, `sensor_attributes()`, `record_write_issue()` ignoring non-issue statuses, `request_attempts < request_failures` clamping, and closed-instance suppression of late delayed saves.
  - Case-insensitive hostnames, uppercase IPv6 addresses, trailing-dot FQDNs, `entry.title` redaction, and `connection_secret()` fallback on partially invalid `entry.data`.
  - Discovery probe timeout (`TimeoutError` → `gateway_probe_error`), `asyncio.CancelledError` propagation, and pre-probe snapshot consistency in `async_get_config_entry_diagnostics()`.
  - `system_health_info()` handling missing `runtime_data` and aggregating multiple loaded entries.
- **Proposed fix:** Add focused regression tests covering all of the above in `test_cumulative_diagnostics.py` and `test_diagnostics_and_system_health.py`.

## Verification Checklist (Post-Fix)

- [x] All approved findings implemented cleanly on `chore/comprehensive-review`
- [x] Regression tests added for every fixed finding
- [x] `CHANGELOG.md` updated under `## Unreleased`
- [x] `ruff format --check` and `ruff check` clean
- [x] `mypy --strict` and `pyright@1.1.414` clean
- [x] `markdownlint-cli2@0.24.0` clean
- [x] Full `pytest -n auto --dist worksteal --cov --cov-report=term` passes with branch coverage `>= 98.0%`
- [x] Diagnostics snapshot diff reviewed (no unintended snapshot changes)

## Status

**Completed** — all 9 findings (P2-1..P2-4, P3-1..P3-4, P4-1) implemented, tested, and verified.
