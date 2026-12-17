# Phase 05 Review: Config, Options & Subentry Flows

Review date: **2026-12-17**
Branch: `chore/comprehensive-review` (baseline after Phase 04 commit `88f2a96`)
Scope:

- `custom_components/meltem_ventilation/config_flow.py` (368 LOC)
- `custom_components/meltem_ventilation/options_flow.py` (391 LOC)
- `custom_components/meltem_ventilation/subentry_flow.py` (254 LOC)
- `custom_components/meltem_ventilation/flow_helpers.py` (629 LOC)
- Cross-module discovery contract in `custom_components/meltem_ventilation/coordinator.py` (`async_discover_gateway_units`)
- Tests: `_flow_helpers.py`, `test_flow_helpers.py`, `test_config_flow.py`, `test_options_flow.py`, `test_subentry_flow.py`

## Summary

Phase 05 audited all user setup, USB discovery, gateway reconfigure, options/rescan, and unit subentry flows (~1,642 LOC) together with their Home Assistant flow-engine contracts and tests. Overall the flow architecture is clean — `temporary_units` uses `AsyncExitStack` for guaranteed link teardown, `connection_schema` cleanly separates Serial / RTU-over-TCP / Modbus-TCP visibility and defaults, and address swaps clear stale subentry `unique_id`s before reassignment.

The audit identified **7 findings** across P1–P5:

- **1 P1 (Critical):** Rescan can silently hijack a removed unit's subentry, device, custom name, and entity history — while bypassing `confirm_remove` — when a brand-new unit receives the removed unit's `key`.
- **2 P2 (High):**
  - Gateway discovery in Config, Options, and Subentry flows runs with `strict=False`, turning connected-link timeouts and protocol errors into misleading `no_devices_found` / `no_new_units` errors (and hiding `gateway_probe_error` in diagnostics).
  - `async_step_confirm_usb` crashes with an unhandled `ValueError` (HTTP 500) on blank, whitespace, or URI-scheme serial paths after Phase 01's `SerialGatewayConnection` validation hardening.
- **2 P3 (Medium):**
  - `_async_save_profiles` awaits `async_resolve_port` *after* mutating subentries, letting `_async_reload_on_change` race ahead of `CONF_PORT` and `options` persistence (and never updates `unique_id` when the port resolves to a new `by-id` path).
  - `match_existing_rooms` accepts `Iterable[int]` but iterates `slaves` three times; `stored_unit_probe` treats `bool` as `int` for `product_id`.
- **1 P5 (UX / Translations):** `async_update_and_abort` / `async_update_reload_and_abort` omit `reason="reconfigure_successful"`, so Home Assistant renders generic core strings instead of the integration's custom translated messages in `strings.json`.
- **1 P4 (Test Quality):** Test doubles and flow tests bypassed real connected-link discovery failures, invalid `confirm_usb` / `reconfigure` inputs, loaded network→network reconfigure (`async_validate_replacement`), stale-key collisions, and rescan port resolution.

## Findings

### P1-1 — Rescan can silently hijack a removed unit's subentry and bypass `confirm_remove`

- **Severity:** P1 — Critical (data corruption / identity hijacking)
- **Locations:**
  - [flow_helpers.py](../../../custom_components/meltem_ventilation/flow_helpers.py#L401-L447) (`build_rooms_from_profiles`)
  - [options_flow.py](../../../custom_components/meltem_ventilation/options_flow.py#L162-L207) (`_async_save_profiles`)
  - [options_flow.py](../../../custom_components/meltem_ventilation/options_flow.py#L267-L391) (`async_step_profiles`, `async_step_confirm_profile_mismatch`, `async_step_confirm_remove`, `_stale_subentries`)
- **Triggering sequence:**
  1. Unit A was initially set up at Modbus address 3 (`key="slave_3"`, `app_setup_code="R0000AA"`, user renamed the device to "Bedroom") and moved to address 4 during an earlier rescan (preserving `key="slave_3"`).
  2. Unit A is later removed from the gateway, and a brand-new Unit C (`R0000CC`) is paired at address 3.
  3. During **Options → Scan for new units**, `options_flow.py` calls `match_existing_rooms(...)` first (which drops unmatched Unit A) and passes the pre-filtered dict into `_stale_subentries` and `_async_save_profiles` → `build_rooms_from_profiles(...)`.
  4. Inside `build_rooms_from_profiles` (`flow_helpers.py:425-427`), `reserved_room_keys` only reserves keys from `matched_rooms.values()`, not all `existing_rooms_by_slave.values()`.
  5. Brand-new Unit C at address 3 gets `preferred_room_key = "slave_3"`, which is not in `reserved_room_keys`, so it is assigned `key = "slave_3"`.
  6. `_stale_subentries` computes `kept_keys = {str(room["key"]) for room in rooms}`, finds `"slave_3"` in `kept_keys`, and returns `[]` — skipping `confirm_remove` completely.
  7. `_async_save_profiles` runs `subentries.pop("slave_3", None)` and updates Unit A's subentry in place with Unit C's data.
- **Concrete impact:** The explicit removal confirmation dialog (`confirm_remove`) is silently bypassed, and the brand-new physical unit overwrites the removed unit's subentry, inheriting its `subentry_id`, HA device, user-assigned name ("Bedroom"), entity IDs, disabled-entity settings, automations, and energy/sensor history.
- **Proposed fix:**
  1. In `build_rooms_from_profiles` (`flow_helpers.py:425-427`), reserve every key present in `(existing_rooms_by_slave or {}).values()` (not only `matched_rooms.values()`), so a brand-new unit can never claim the key of either a kept or a removed subentry.
  2. In `options_flow.py`, pass the complete `self._existing_rooms` (rather than the pre-filtered `matched_rooms`) into `build_rooms_from_profiles` inside `_stale_subentries` and `_async_save_profiles`, keeping `match_existing_rooms(...)` only for form defaults and user-defined device names in `async_step_profiles`. This also removes redundant double-matching.

### P2-1 — Gateway discovery in Config, Options, and Subentry flows runs with `strict=False`

- **Severity:** P2 — High (protocol / error misclassification across all setup and rescan flows)
- **Locations:**
  - [flow_helpers.py](../../../custom_components/meltem_ventilation/flow_helpers.py#L555-L577) (`async_discover_units`, called by `config_flow.py:215`)
  - [coordinator.py](../../../custom_components/meltem_ventilation/coordinator.py#L1494-L1501) (`async_discover_gateway_units`, called by `options_flow.py:240`, `subentry_flow.py:76`, and `diagnostics.py:168`)
- **Triggering sequence:**
  1. The serial device exists (e.g., USB-to-RS485 adapter plugged in while the M-WRG-GW is powered off or miswired) or a TCP bridge accepts the socket (`unit.connected == True`), while the gateway does not answer `43901`/`43902` (`ModbusTimeoutError` with `unit.connected == True`), returns invalid framing (`ModbusProtocolError`, such as selecting Modbus TCP against an RTU-over-TCP bridge), or replies with a Modbus exception (`0x0B` Gateway Target Device Failed to Respond / `0x02` Illegal Data Address).
  2. `discover_gateway_nodes` defaults to `strict=False`, so `_discovery_failed` swallows every non-connection, non-quarantine `ModbusError` and returns `[]`.
- **Concrete impact:**
  - **Config flow (user & USB setup):** Shows `no_devices_found` ("Make sure the units are already added and configured in the M-WRG-GW gateway...") instead of `cannot_connect`.
  - **Options flow (`rescan_units`):** Shows `no_devices_found` instead of `cannot_connect`.
  - **Subentry flow (`Add unit`):** Aborts with `no_new_units` ("The gateway reports no units that are not set up yet. Add the unit in the Meltem app first.") instead of `cannot_connect`.
  - **Diagnostics (`diagnostics.py:168`):** Records `"gateway_units": []` and `"gateway_probe_error": null` instead of capturing the failure.
  - Note that `gateway_reads.py:256` already passes `strict=True`, and a healthy gateway reporting `43901 == 0` still returns `[]` under `strict=True` (verified by `test_modbus_helpers.py:295-300`).
- **Proposed fix:** Pass `strict=True` in both `flow_helpers.py:566` (`discover_gateway_nodes`) and `coordinator.py:1498` (`self.client.discover_gateway_units`). All three flows already catch `MeltemModbusError` (including `MeltemConnectionError` and `MeltemReadQuarantinedError`) and map it to `cannot_connect`.

### P2-2 — `async_step_confirm_usb` crashes with unhandled `ValueError` on invalid serial paths

- **Severity:** P2 — High (unhandled UI exception / HTTP 500)
- **Locations:**
  - [config_flow.py](../../../custom_components/meltem_ventilation/config_flow.py#L151-L181) (`async_step_confirm_usb`, `_show_confirm_usb_form`)
  - [config_flow.py](../../../custom_components/meltem_ventilation/config_flow.py#L194-L209) (`_async_connection`)
- **Triggering sequence:**
  1. Home Assistant discovers a USB device and opens `confirm_usb`.
  2. The user edits the serial port field to blank (`""`), whitespace (`"   "`), or a URI scheme (`"socket://bridge:5020"`) and submits.
  3. Line 157 calls `SerialGatewayConnection(str(user_input[CONF_PORT]))` without catching `ValueError` (raised since Phase 01's `SerialGatewayConnection.__post_init__` hardening).
  4. Separately, in `_async_connection` (line 208), `async_resolve_port` executes blocking filesystem I/O in the executor *before* validating `SerialGatewayConnection(port)`, unnecessarily probing paths like `"socket://..."`.
- **Concrete impact:** Unhandled `ValueError` aborts the request with an internal server error instead of rendering `confirm_usb` with `errors={"base": "invalid_connection"}` (matching `async_step_user` and `async_step_reconfigure`).
- **Proposed fix:**
  1. In `async_step_confirm_usb`, wrap `SerialGatewayConnection(str(user_input[CONF_PORT]))` in `try/except ValueError` and re-render `_show_confirm_usb_form(errors={"base": "invalid_connection"}, port=str(user_input[CONF_PORT]))` so the user's input is preserved for correction.
  2. In `_async_connection`, validate `SerialGatewayConnection(port)` before calling `async_resolve_port`, and wrap the resolved path in `SerialGatewayConnection(...)`.

### P3-1 — `_async_save_profiles` awaits `async_resolve_port` mid-mutation, racing `_async_reload_on_change`

- **Severity:** P3 — Medium (lifecycle / reload ordering race)
- **Locations:**
  - [options_flow.py](../../../custom_components/meltem_ventilation/options_flow.py#L162-L214) (`_async_save_profiles`)
- **Triggering sequence:**
  1. A loaded serial entry was previously saved with a raw path (`/dev/ttyACM0`) while `/dev/serial/by-id/...` now exists.
  2. A rescan updates or adds a subentry in lines 184–207. Each `async_remove_subentry` / `async_update_subentry` / `async_add_subentry` call immediately calls `_async_save_and_notify(entry)`, scheduling `_async_reload_on_change` on the event loop.
  3. Line 211 then awaits `async_resolve_port(...)` in the executor thread. While suspended, `_async_reload_on_change` executes and schedules a reload using the old `CONF_PORT` and old `entry.options`.
  4. When `async_resolve_port` resumes, line 212 unconditionally calls `async_update_entry(entry, data={**entry.data, CONF_PORT: port})` (even when unchanged, and without updating `unique_id`), racing with the in-flight reload or triggering a second reload, followed by `async_create_entry` updating `entry.options`.
- **Proposed fix:**
  1. Resolve `port = await async_resolve_port(...)` *before* any subentry mutations so all subentry edits, the conditional `CONF_PORT` update, and `async_create_entry` execute synchronously within one event-loop tick before `_async_reload_on_change` runs.
  2. Only call `async_update_entry` when `port != entry.data[CONF_PORT]`, also updating `unique_id=port` when no other config entry owns that `unique_id`.

### P3-2 — `match_existing_rooms` exhausts single-pass iterables; `stored_unit_probe` accepts `bool` as `product_id`

- **Severity:** P3 — Medium (defensive helper contract)
- **Locations:**
  - [flow_helpers.py](../../../custom_components/meltem_ventilation/flow_helpers.py#L283-L294) (`stored_unit_probe`)
  - [flow_helpers.py](../../../custom_components/meltem_ventilation/flow_helpers.py#L360-L398) (`match_existing_rooms`)
- **Triggering sequence:**
  - Passing a generator/iterator to `match_existing_rooms(slaves, ...)` (which is typed `Iterable[int]`) exhausts `slaves` during the `probed_codes` `Counter` comprehension on line 376, leaving lines 387 and 394 empty and silently returning `{}`.
  - Passing `{"product_id": True}` to `stored_unit_probe` passes `isinstance(product_id, int)` because `bool` subclasses `int`.
- **Proposed fix:** Convert `slave_list = list(slaves)` once at the top of `match_existing_rooms`, and guard `not isinstance(product_id, bool)` in `stored_unit_probe`.

### P5-1 — Custom `reconfigure_successful` abort messages are never displayed

- **Severity:** P5 — Quality Scale, UX & Maintenance
- **Locations:**
  - [config_flow.py](../../../custom_components/meltem_ventilation/config_flow.py#L352-L361) (`async_step_reconfigure`)
  - [subentry_flow.py](../../../custom_components/meltem_ventilation/subentry_flow.py#L178-L185) (`_finish_profile`)
  - [strings.json](../../../custom_components/meltem_ventilation/strings.json#L125) & [strings.json](../../../custom_components/meltem_ventilation/strings.json#L792)
- **Detail:** Both `ConfigFlow.async_update[_reload]_and_abort` and `ConfigSubentryFlow.async_update[_reload]_and_abort` default `translation_domain` to `HOMEASSISTANT_DOMAIN` when `reason` is omitted, displaying Home Assistant's generic message instead of the custom translated strings already defined in `strings.json` and all 10 `translations/*.json` files (`"The connection to the Meltem gateway was updated."` / `"The unit was updated."`).
- **Proposed fix:** Explicitly pass `reason="reconfigure_successful"` in all four calls (`config_flow.py:353-361` and `subentry_flow.py:178-185`) so Home Assistant uses the integration's own translated abort strings.

### P4-1 — Flow tests miss connected-link discovery failures, invalid `confirm_usb`/`reconfigure` inputs, loaded network reconfigure, and stale-key collisions

- **Severity:** P4 — Test Quality
- **Locations:**
  - [test_config_flow.py](../../../tests/components/meltem_ventilation/test_config_flow.py)
  - [test_options_flow.py](../../../tests/components/meltem_ventilation/test_options_flow.py)
  - [test_subentry_flow.py](../../../tests/components/meltem_ventilation/test_subentry_flow.py)
  - [test_flow_helpers.py](../../../tests/components/meltem_ventilation/test_flow_helpers.py)
- **Gaps identified:**
  1. `test_config_flow.py` only tests `_connect_client` timeout (`unit.connected == False`) and patches `discover_gateway_nodes` everywhere else, masking `P2-1` on connected-link gateway timeouts / protocol errors.
  2. `test_config_flow.py` never exercises invalid serial inputs on `confirm_usb` (`P2-2`), editing `confirm_usb` to an already-configured port, invalid connections on `reconfigure`, or network→network `reconfigure` on a `LOADED` entry (`async_validate_replacement`, `config_flow.py:326-334`).
  3. `test_options_flow.py` and `test_subentry_flow.py` mock `coordinator.async_discover_gateway_units` directly, masking `P2-1` (connected-link timeout through real `MeltemModbusClient` + `MeltemDataUpdateCoordinator`) and never testing `MeltemReadQuarantinedError`.
  4. `test_options_flow.py` and `test_flow_helpers.py` lack regression tests for stale-key hijacking (`P1-1`), atomic port resolution during loaded rescan (`P3-1`), and generator/bool edge cases (`P3-2`).
- **Proposed fix:** Add targeted regression tests for all 6 production findings above across `test_flow_helpers.py`, `test_config_flow.py`, `test_options_flow.py`, and `test_subentry_flow.py`, including connected-link discovery failures through real `discover_gateway_nodes` and `MeltemModbusClient`.

## Verified Clean / Invariants Checked

- **`temporary_units` cleanup (`flow_helpers.py:498-520`):** `AsyncExitStack` releases every acquired temporary `ModbusUnit` on success, exception, or cancellation; `HomeAssistantError` from HA's `modbus` component maps cleanly to `PortInUseError` → `port_in_use`.
- **Transport schema & visibility (`flow_helpers.py:113-186`):** Conditional field visibility for `serial`, `rtu_over_tcp`, and `modbus_tcp`, independent default TCP ports (`5020` / `502`), and port range validation (`1..65535`) align with `gateway_connection.py` and `strings.json`.
- **Reconfigure preservation (`config_flow.py:299-368`):** Transport switches drop obsolete connection keys without touching `entry_id`, subentries, or entity registry entries, avoid double-reloads when `entry.update_listeners` is active, and skip validation/reload on equivalent serial paths.
- **Options rate updates & address swaps (`options_flow.py`):** `edit_request_rate` retunes live coordinators without reload and reloads unloaded entries safely; address swaps clear conflicting subentry `unique_id`s before reassigning.
- **Subentry flow guards (`subentry_flow.py`):** `entry_not_loaded` check, multi-unit conditional profile visibility, concurrent-addition `already_configured` check in `_create_unit`, and `confirm_profile_mismatch` back-navigation across `user`, `profile`, and `reconfigure` sources are sound.
- **Model-family mismatch confirmation (`flow_helpers.py:296-312`):** Intentionally keeps `M-WRG-II` as default while warning on known `M-WRG` (`116819`) / `M-WRG-II` (`116852`) family conflicts without blocking explicit confirmation.

## Resolution Status

| ID | Severity | Status | Notes |
| --- | --- | --- | --- |
| P1-1 | P1 | Fixed | Reserved all existing keys in `build_rooms_from_profiles` and passed full `self._existing_rooms` in `options_flow.py` |
| P2-1 | P2 | Fixed | Enabled `strict=True` in `flow_helpers.async_discover_units` and `coordinator.async_discover_gateway_units` |
| P2-2 | P2 | Fixed | Caught `ValueError` in `async_step_confirm_usb` preserving user input, and validated `SerialGatewayConnection` before `async_resolve_port` |
| P3-1 | P3 | Fixed | Moved `async_resolve_port` ahead of subentry mutations in `_async_save_profiles` and conditionally updated `CONF_PORT` + `unique_id` |
| P3-2 | P3 | Fixed | Materialized `list(slaves)` in `match_existing_rooms` and excluded `bool` from `product_id` in `stored_unit_probe` |
| P5-1 | P5 | Fixed | Passed explicit `reason="reconfigure_successful"` in `config_flow.py` and `subentry_flow.py` |
| P4-1 | P4 | Fixed | Added regression tests across `test_flow_helpers.py`, `test_config_flow.py`, `test_options_flow.py`, and `test_subentry_flow.py` |
