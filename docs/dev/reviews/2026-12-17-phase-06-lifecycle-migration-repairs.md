# Phase 06 Review: Integration Lifecycle, Migration, Identity, Units & Repair Flows

Review date: **2026-12-17**
Branch: `chore/comprehensive-review` (baseline after Phase 05 commit `3d1f47c`)
Scope:

- `custom_components/meltem_ventilation/__init__.py` (336 LOC)
- `custom_components/meltem_ventilation/platforms.py` (21 LOC)
- `custom_components/meltem_ventilation/units.py` (93 LOC)
- `custom_components/meltem_ventilation/identifiers.py` (49 LOC)
- `custom_components/meltem_ventilation/migration.py` (192 LOC)
- `custom_components/meltem_ventilation/new_units.py` (78 LOC)
- `custom_components/meltem_ventilation/missing_sensors.py` (114 LOC)
- `custom_components/meltem_ventilation/repairs.py` (162 LOC)
- Cross-module lifecycle interactions in `coordinator.py` and `gateway_reads.py`
- Tests: `test_init.py`, `test_new_units.py`, `test_missing_sensors.py`

## Summary

Phase 06 audited the integration lifecycle, config-entry schema migrations, device and entity identifiers, unit subentry mapping, and both repair-issue subsystems (~1,045 LOC) together with their test suites. Overall the lifecycle design is solid: `TestSharedModbusConnection` verifies real Home Assistant `modbus` link sharing, unload/reload isolation, write cancellation, and diagnostics persistence; `platforms.py` cleanly decouples HA `Platform` enums from `const.py`; `_async_remove_unsupported_entities` automatically cleans up domain-changed entities (including the v6.0.0 `sensor` → `number` external-input transition); and `OnDemandReads.unit_list` runs with `strict=True` so transient gateway errors never falsely clear ignored `new_units` issues.

The audit identified **10 findings** across P2–P4 (no P0 or P1 findings):

- **4 P2 (High):**
  - `async_setup_entry` leaks the Modbus client and skips flushing `cumulative_diagnostics` if `async_validate_gateway()` is cancelled (`asyncio.CancelledError`) or raises an unexpected error, or if `MeltemDataUpdateCoordinator(...)` raises before platform forwarding.
  - `entry_id` prefix matching in `MissingSensorIssues.restore()` and fallback scanning in `repairs._resolve_missing_sensor_target()` can delete another config entry's missing-sensor issues or mutate the wrong config entry's subentry when one `entry_id` is a prefix of another (e.g. `entry` vs `entry_2`) or the target entry was deleted.
  - `MissingSensorIssues.record()` never deletes an inactive (`active=False`) or previously ignored issue restored across a Home Assistant restart once the sensor starts reporting valid readings again.
  - `_async_migrate_units_to_subentries` (v1 → v2.1) calls `entity_registry.async_update_entity(..., new_unique_id=...)` without checking whether the target `(domain, unique_id)` already exists, and v1 migration steps index `entry.data[CONF_ROOMS]` directly without `.get(CONF_ROOMS, [])`.
- **5 P3 (Medium):**
  - `_async_normalize_port` re-reads raw `entry.data[CONF_PORT]` instead of trimmed `connection.port`, unconditionally sets `unique_id=port` without checking for collisions with another config entry, and `async_setup_entry` lets invalid stored connection data escape as raw `ValueError` instead of `ConfigEntryError`.
  - `_async_initial_refresh_and_gateway_mac` still runs `async_read_gateway_mac()` and registers the gateway device even when `coordinator.async_poll()` returned immediately because the coordinator is already stopped or Home Assistant is stopping.
  - `NewUnitIssue.restore()` sets `self._reported = ()` when an active issue has empty or unparseable `addresses` placeholders, causing `update()` to short-circuit (`() == ()`) and leave the broken issue stuck forever.
  - `MissingSensorIssues.restore()` does not refresh stale `unit`/`profile` placeholders or legacy missing `data` on active fixable issues, `record()` increments `_missing_reads` unboundedly while an issue is already raised, and `MissingSensorRepairFlow` leaves orphaned issues behind when aborting with `unknown_unit`.
  - `units.room_config` coerces boolean `product_id` values (`True` → `1`) and preserves empty/whitespace `app_setup_code` strings, which causes `identifiers.room_identifiers` to emit a malformed `(DOMAIN, "app_setup_code:")` identifier.
- **1 P4 (Test Quality):** Missing regression tests for setup validation cancellation, v6.0.0 `sensor` → `number` registry cleanup, `_async_normalize_port` whitespace/collision handling, post-stop MAC read skipping, migration collision/missing-rooms resilience, empty `new_units` restore, post-restart inactive issue clearing, placeholder refresh on reload, cross-entry prefix isolation, and `unknown_unit` orphan cleanup.

## Findings

### P2-1 — Partial-setup cleanup gap on cancellation or unexpected errors before platform forwarding

- **Severity:** P2 — High (lifecycle / resource leak & cancellation safety)
- **Locations:**
  - [\_\_init\_\_.py](../../../custom_components/meltem_ventilation/__init__.py#L222-L278) (`async_setup_entry`)
- **Triggering sequence:**
  1. `async_setup_entry` loads `cumulative_diagnostics`, creates `client`, and awaits `client.async_validate_gateway()`.
  2. Home Assistant cancels the setup task (`asyncio.CancelledError`, e.g., on shutdown or rapid reload) or an unexpected non-`MeltemModbusError`/`HomeAssistantError` exception occurs during `async_validate_gateway()`, or an error occurs while constructing `MeltemDataUpdateCoordinator(...)` (lines 255–262).
  3. Lines 236–253 only catch `MeltemModbusError` and `HomeAssistantError`, and lines 267–278 only guard `async_forward_entry_setups`.
- **Concrete impact:** `client.shutdown()` is never called, leaving the client open until garbage collection, and any `cumulative_diagnostics` attempts recorded during validation remain pending on a delayed save timer instead of being flushed cleanly.
- **Proposed fix:** Wrap the entire setup sequence from `client` creation through `async_forward_entry_setups` in a single `try/finally` structure (keeping the existing `MeltemModbusError` → `ConfigEntryNotReady` and `HomeAssistantError` → `ConfigEntryError` translations):
  1. If setup does not complete forwarding and `coordinator` was already created, call `await coordinator.async_shutdown()` (with `client.shutdown()` and conditional `del entry.runtime_data` in an inner `finally`).
  2. If setup fails before `coordinator` is created, guarantee `client.shutdown()` and `await cumulative_diagnostics.async_flush()` (with `client.shutdown()` in an inner `finally` so it always runs even if flushing fails or is cancelled).

### P2-2 — `entry_id` prefix collision in `MissingSensorIssues.restore()` and `repairs._resolve_missing_sensor_target()`

- **Severity:** P2 — High (cross-entry safety / wrong-target mutation)
- **Locations:**
  - [missing_sensors.py](../../../custom_components/meltem_ventilation/missing_sensors.py#L55-L61) (`MissingSensorIssues.restore`)
  - [repairs.py](../../../custom_components/meltem_ventilation/repairs.py#L27-L54) (`_resolve_missing_sensor_target`)
- **Triggering sequence:**
  1. Suppose an issue belongs to config entry `entry_2` (`issue_id = "missing_sensor_entry_2_unit_1_co2_extract_air"`, `data = {"entry_id": "entry_2", "room_key": "unit_1", ...}`) while another config entry has `entry_id = "entry"`.
  2. In `MissingSensorIssues.restore()` for `entry`, `issue_id.startswith("missing_sensor_entry_")` evaluates `True`, `expected.get(issue_id)` is `None`, and `ir.async_delete_issue` deletes `entry_2`'s issue.
  3. In `repairs._resolve_missing_sensor_target()`, if `entry_2` has been deleted, `hass.config_entries.async_get_entry("entry_2")` returns `None`, so lines 38–42 fall through to `else: hass.config_entries.async_entries(DOMAIN)` (scanning *all* entries). Because `issue_id.startswith("missing_sensor_entry_")` is `True` and line 52 checks `room_key == unit_key` without verifying `remainder in valid_remainders`, it returns `entry`'s `unit_1` subentry and lets the repair flow overwrite the wrong config entry's profile.
- **Concrete impact:** Deleting a config entry or running with prefix-related entry IDs can cross-delete another entry's repair issues or silently mutate the wrong config entry's unit profile.
- **Proposed fix:**
  1. In `MissingSensorIssues.restore()`, skip any issue whose `issue.config_entry_id` (when set) or `issue.data["entry_id"]` (when a string) does not equal `self._entry_id`.
  2. In `repairs._resolve_missing_sensor_target()`, when `entry_id is not None`, look up only that entry and return `None` immediately if it no longer exists (never fall back to scanning all entries). Always require `remainder in valid_remainders` in addition to `room_key is None or room_key == unit_key`.

### P2-3 — Inactive missing-sensor issue after HA restart is never deleted when the sensor recovers

- **Severity:** P2 — High (stale repair issue / silenced future alerts)
- **Locations:**
  - [missing_sensors.py](../../../custom_components/meltem_ventilation/missing_sensors.py#L68-L77) (`MissingSensorIssues.record`)
- **Triggering sequence:**
  1. Before a Home Assistant restart, a unit's sensor triggers a missing-sensor issue (and optionally the user ignores it, setting `dismissed_version`).
  2. On restart, Home Assistant loads non-persistent issues from storage with `active=False` (as documented in `test_missing_sensors.py:146`).
  3. `MissingSensorIssues.restore()` only adds `issue.active` issues to `self._raised`, so `key` is not in `self._raised`.
  4. On subsequent polls, the sensor reports valid readings (`sensor in outcome.sensor_values`).
  5. `record()` checks `if key in self._raised:` (line 75), which is `False`, and skips `ir.async_delete_issue`.
- **Concrete impact:** The stale inactive issue remains in Home Assistant's issue registry indefinitely. If the sensor fails again months later, Home Assistant reuses the stale entry together with its old `dismissed_version`, silently hiding the new warning from the user.
- **Proposed fix:** In `MissingSensorIssues.record()`, when a sensor reports a valid value (`sensor in outcome.sensor_values & PROFILE_SENSORS`), discard `key` from `self._raised` and delete the issue whenever `registry.async_get_issue(DOMAIN, issue_id) is not None` (an O(1) dictionary lookup with zero registry writes when absent).

### P2-4 — `1.x → 2.1` entity migration can crash on existing target `unique_id` and assumes `CONF_ROOMS` exists

- **Severity:** P2 — High (migration crash / `MIGRATION_ERROR`)
- **Locations:**
  - [migration.py](../../../custom_components/meltem_ventilation/migration.py#L61-L71) (`async_migrate_entry`)
  - [migration.py](../../../custom_components/meltem_ventilation/migration.py#L85-L123) (`_async_migrate_units_to_subentries`)
  - [migration.py](../../../custom_components/meltem_ventilation/migration.py#L150-L167) (`_async_migrate_data_health_entities`)
  - [migration.py](../../../custom_components/meltem_ventilation/migration.py#L169-L192) (`_async_migrate_renamed_entity_keys`)
- **Triggering sequence:**
  1. In `_async_migrate_units_to_subentries` (lines 106–113), unlike `_async_migrate_data_health_entities` (line 163) and `_async_migrate_renamed_entity_keys` (line 188), `entity_registry.async_update_entity(entity.entity_id, new_unique_id=..., config_subentry_id=...)` is called without checking whether `new_unique_id` already exists in the entity registry (for the same domain/platform). If a target entity already exists (e.g., after a partial restore or manual recovery), Home Assistant raises `ValueError: Unique id ... is already in use`, aborting migration into `MIGRATION_ERROR`.
  2. `entities` (line 87), `entry_entities` (line 156), and `unique_ids` (line 181) key only by `entity.unique_id` rather than `(entity.domain, entity.unique_id)`, even though HA scopes entity uniqueness by `(domain, platform, unique_id)`.
  3. Lines 63 and 160 index `entry.data[CONF_ROOMS]` directly instead of `.get(CONF_ROOMS, [])` (unlike line 92), and line 68 checks `if entry.minor_version < 2:` without confirming `entry.version == 2`.
- **Concrete impact:** A partially migrated or restored v1 entry fails permanently with `MIGRATION_ERROR` instead of leaving the duplicate legacy entity for `_async_remove_unsupported_entities` to clean up (which is the documented strategy in `_async_migrate_data_health_entities` and `_async_migrate_renamed_entity_keys`).
- **Proposed fix:**
  1. In `_async_migrate_units_to_subentries`, look up the target entity by `(domain, unique_id)` and skip updating `new_unique_id` if `(entity.domain, new_unique_id)` is already registered on this platform (or globally for `(entity.domain, DOMAIN, new_unique_id)` via `entity_registry.async_get_entity_id`), leaving the duplicate legacy entry for setup cleanup.
  2. Use `(entity.domain, entity.unique_id)` in `_async_migrate_data_health_entities` and `_async_migrate_renamed_entity_keys` (plus `async_get_entity_id` check against other entries), use `entry.data.get(CONF_ROOMS, [])` in lines 63 and 160, use `CONF_UNIT_KEY` / `legacy_room_entity_unique_id` in `_async_migrate_data_health_entities`, and guard line 68 with `if entry.version == 2 and entry.minor_version < 2:`.

### P3-1 — `_async_normalize_port` uses untrimmed `CONF_PORT`, skips `unique_id` collision check, and invalid stored data raises raw `ValueError`

- **Severity:** P3 — Medium (setup robustness & consistency with Phase 05)
- **Locations:**
  - [\_\_init\_\_.py](../../../custom_components/meltem_ventilation/__init__.py#L99-L111) (`_async_normalize_port`)
  - [\_\_init\_\_.py](../../../custom_components/meltem_ventilation/__init__.py#L208-L211) (`async_setup_entry`)
- **Triggering sequence:**
  1. `async_setup_entry` builds `connection = gateway_connection_from_data(entry.data)`, which trims whitespace in `connection.port`, but `_async_normalize_port(hass, entry)` reads raw `entry.data[CONF_PORT]` — so `" /dev/ttyACM0 "` fails `Path.exists()` inside `resolve_preferred_port_path`.
  2. `_async_normalize_port` unconditionally passes `unique_id=port` to `async_update_entry` without checking whether another config entry of `DOMAIN` already owns `unique_id == port` (inconsistent with `options_flow.py` after Phase 05 `P3-1`).
  3. If stored `entry.data` contains corrupted connection settings, `gateway_connection_from_data(entry.data)` raises a raw `ValueError` instead of `ConfigEntryError`.
- **Concrete impact:** Whitespace-padded legacy serial paths are not normalized to `/dev/serial/by-id/...`, multi-entry setups can acquire duplicate `unique_id`s, and corrupted config data surfaces as an unexpected traceback instead of a clean `ConfigEntryError`.
- **Proposed fix:**
  1. Pass `connection.port` into `_async_normalize_port(hass, entry, connection.port)`.
  2. Update `unique_id=port` only when no other config entry of `DOMAIN` owns `port` (while still updating `CONF_PORT` if `port != entry.data.get(CONF_PORT)`).
  3. Catch `ValueError` from `gateway_connection_from_data(entry.data)` in `async_setup_entry` and re-raise as `ConfigEntryError`.

### P3-2 — `_async_initial_refresh_and_gateway_mac` attempts MAC read and device registration after coordinator shutdown

- **Severity:** P3 — Medium (unload/shutdown race hygiene)
- **Locations:**
  - [\_\_init\_\_.py](../../../custom_components/meltem_ventilation/__init__.py#L189-L203) (`_async_initial_refresh_and_gateway_mac`)
  - [coordinator.py](../../../custom_components/meltem_ventilation/coordinator.py#L366-L384) (`async_poll`)
- **Triggering sequence:**
  1. `coordinator.async_poll()` returns early without raising when `self._polling_stopped or self.hass.is_stopping` is `True`.
  2. `_async_initial_refresh_and_gateway_mac` immediately proceeds to `await coordinator.async_read_gateway_mac()` and `_async_register_gateway_device(hass, entry, gateway_mac)` without checking whether the coordinator was stopped, Home Assistant is stopping, or the config entry still exists.
- **Concrete impact:** Unnecessary Modbus read attempt during shutdown/unload and potential device-registry write against a stopping/removed entry.
- **Proposed fix:** Expose a read-only `coordinator.polling_stopped` property and check `if coordinator.polling_stopped or hass.is_stopping: return` before `async_read_gateway_mac()`, and verify `not coordinator.polling_stopped and not hass.is_stopping and hass.config_entries.async_get_entry(entry.entry_id) is not None` before calling `_async_register_gateway_device`.

### P3-3 — `NewUnitIssue.restore()` leaves an active issue with empty/malformed placeholders stuck forever

- **Severity:** P3 — Medium (self-healing bug on corrupted issue state)
- **Locations:**
  - [new_units.py](../../../custom_components/meltem_ventilation/new_units.py#L41-L65) (`NewUnitIssue.restore`, `NewUnitIssue.update`)
- **Triggering sequence:**
  1. An active `new_units_{entry_id}` issue exists in the registry with missing, empty, or non-numeric `addresses` placeholder.
  2. `restore()` parses `reported = []`, sets `self._reported = ()`, and calls `self.update((), configured)`.
  3. Inside `update()`, `new_units = () == self._reported`, so line 60 returns early without calling `ir.async_delete_issue`.
  4. Subsequent clean gateway scans returning no new units also compute `new_units = () == self._reported` and return early.
- **Concrete impact:** A malformed active `new_units` issue can never be cleared by `restore()` or by subsequent clean gateway scans.
- **Proposed fix:** In `NewUnitIssue.restore()`, assign `self._reported = tuple(sorted(set(reported))) or None` before calling `self.update(reported, configured)`. Non-empty restored issues keep the existing no-op optimization when nothing changed, while empty/malformed ones trigger `() != None` and are deleted cleanly.

### P3-4 — Stale missing-sensor placeholders on reload, unbounded missing-read counter, and orphaned issue on `unknown_unit` abort

- **Severity:** P3 — Medium (UX accuracy & repair-lifecycle hygiene)
- **Locations:**
  - [missing_sensors.py](../../../custom_components/meltem_ventilation/missing_sensors.py#L62-L66) (`MissingSensorIssues.restore`)
  - [missing_sensors.py](../../../custom_components/meltem_ventilation/missing_sensors.py#L78-L90) (`MissingSensorIssues.record`)
  - [repairs.py](../../../custom_components/meltem_ventilation/repairs.py#L76-L78) and [repairs.py](../../../custom_components/meltem_ventilation/repairs.py#L124-L126) (`MissingSensorRepairFlow`)
- **Triggering sequence:**
  1. If a unit changes profile to another profile that still expects the same sensor (e.g., `ii_fc` → `ii_fc_voc` for `co2_extract_air`) or the user renames the device, `restore()` skips `self._create_issue(...)` whenever `issue.is_fixable` is already `True`, leaving outdated `{unit}` / `{profile}` placeholders (and any legacy missing `data`) in the active repair issue.
  2. In `record()`, once an issue is raised, `self._missing_reads[key]` keeps incrementing on every poll indefinitely (`3, 4, 5, ...`).
  3. In `MissingSensorRepairFlow`, when `_resolve_missing_sensor_target` returns `None`, the flow aborts with `unknown_unit` ("This unit is no longer configured.") but leaves the orphaned issue in the Repairs dashboard until the next reload.
- **Concrete impact:** Stale unit names or old profile labels remain displayed in the Repairs UI after reload, and unfixable orphaned issues linger in the Repairs UI even after the user opens them and is told the unit no longer exists.
- **Proposed fix:**
  1. In `MissingSensorIssues.restore()`, call `self._create_issue(rooms_by_key[key[0]], key[1])` for every expected active issue — HA's `IssueRegistry.async_get_or_create` preserves `dismissed_version` and is a complete no-op when the replacement matches the existing issue.
  2. In `MissingSensorIssues.record()`, after checking whether an already-raised issue was externally deleted, skip incrementing when `key in self._raised`.
  3. In `MissingSensorRepairFlow`, delete the orphaned issue via `ir.async_delete_issue(self.hass, DOMAIN, self.issue_id)` before returning `self.async_abort(reason="unknown_unit")`.

### P3-5 — `units.room_config` coerces boolean `product_id` and empty `app_setup_code` produces a malformed device identifier

- **Severity:** P3 — Medium (defensive normalization & identifier hygiene)
- **Locations:**
  - [units.py](../../../custom_components/meltem_ventilation/units.py#L71-L93) (`room_config`)
  - [identifiers.py](../../../custom_components/meltem_ventilation/identifiers.py#L17-L27) (`room_identifiers`)
- **Triggering sequence:**
  1. `room_config` computes `product_id=int(data["product_id"])` when not `None` (accepting `bool` values like `True` → `1`, inconsistent with `flow_helpers.stored_unit_probe` after Phase 05 `P3-2`).
  2. `room_config` computes `app_setup_code=str(data["app_setup_code"])` when not `None`. If `data["app_setup_code"]` is `""` or whitespace, `room.app_setup_code` becomes `""` (not `None`).
  3. `__init__._room_configs` treats `""` as falsy and skips ambiguity checks, whereas `identifiers.room_identifiers` checks `if room.app_setup_code is not None:` and adds `(DOMAIN, "app_setup_code:")` to every affected unit — causing a device-identifier collision across units.
- **Concrete impact:** Inconsistent truthiness between `_room_configs` and `room_identifiers` can emit a malformed empty `app_setup_code:` identifier.
- **Proposed fix:**
  1. In `units.room_config`, ignore `bool` for `product_id` (matching `stored_unit_probe`) and strip `app_setup_code`, turning empty/whitespace strings into `None`.
  2. In `identifiers.room_identifiers`, check `if room.app_setup_code:` instead of `if room.app_setup_code is not None:`.

### P4-1 — Missing regression tests across lifecycle, migration, and repair edge cases

- **Severity:** P4 — Test Quality
- **Locations:**
  - [test_init.py](../../../tests/components/meltem_ventilation/test_init.py)
  - [test_new_units.py](../../../tests/components/meltem_ventilation/test_new_units.py)
  - [test_missing_sensors.py](../../../tests/components/meltem_ventilation/test_missing_sensors.py)
- **Gaps identified:**
  - No test for `asyncio.CancelledError` or unexpected error during `async_validate_gateway()` verifying `client.shutdown()` and `cumulative_diagnostics.async_flush()`.
  - No explicit regression test for v6.0.0 external-input entity cleanup where an obsolete `sensor` entity shares the exact `unique_id` of the replacement `number` entity (`domain` mismatch).
  - No tests for `_async_normalize_port` with whitespace-padded `CONF_PORT` or a colliding `unique_id` owned by another entry, nor for corrupted `entry.data` raising `ConfigEntryError`.
  - No test verifying `_async_initial_refresh_and_gateway_mac` skips `async_read_gateway_mac()` when the coordinator is already stopped.
  - No tests for `async_migrate_entry` when the target `2.1` `unique_id` already exists or `CONF_ROOMS` is absent.
  - No test for `NewUnitIssue.restore()` clearing an active issue with empty/malformed `addresses`.
  - No tests for `MissingSensorIssues.record()` clearing an inactive post-restart issue on valid data, `restore()` refreshing changed `unit`/`profile` placeholders while preserving `dismissed_version`, cross-entry prefix isolation (`entry` vs `entry_2`) in `restore()` and `_resolve_missing_sensor_target()`, and `MissingSensorRepairFlow` deleting an orphaned issue on `unknown_unit` abort.
- **Proposed fix:** Add focused regression tests covering each of the scenarios above across `test_init.py`, `test_new_units.py`, and `test_missing_sensors.py`, keeping branch coverage ≥ 98.0%.

## Verified Clean

- **`platforms.py`:** Clean 21-line separation of HA `Platform` enums from `const.py` so CLI/hardware tools can import `const.py` without Home Assistant.
- **`async_setup` and `async_remove_entry`:** Service registration is idempotent; entry deletion cleans up persisted `CumulativeDiagnostics` storage while HA removes subentries, devices, entities, and linked issues automatically.
- **`async_unload_entry`:** Unloads platforms first, only tears down coordinator and client when platform unload succeeds, and always executes `client.shutdown()` in `finally` even if `coordinator.async_shutdown()` raises or is cancelled.
- **Absence of `async_remove_config_entry_device`:** Intentional and correct for a subentry-based integration — individual ventilation units are managed (and removed with their devices) via their `SUBENTRY_TYPE_UNIT` config subentries or Options rescan, while the gateway device represents the config entry itself.
- **v6.0.0 `sensor` → `number` external-input cleanup:** `_async_remove_unsupported_entities` compares `expected.get(existing.unique_id) == existing.domain`, so legacy `sensor` registry entries for `external_input_*` are automatically removed on first setup without requiring a config-entry schema bump.
- **Hourly new-unit discovery (`OnDemandReads.unit_list` + `NewUnitIssue`):** Runs with `strict=True`, so transient gateway timeouts or protocol errors raise `MeltemModbusError` and never invoke `on_value`, preventing false clearing of active or ignored `new_units` issues.
- **Missing-sensor false-positive protection:** Requires `MISSING_SENSOR_ISSUE_AFTER_READS = 3` consecutive placeholder readings, restricts issues strictly to `PROFILE_SENSORS` (excluding APK-only `co2_supply_air` / `voc_extract_air`), and preserves user `dismissed_version` across reloads.
- **Reload debouncing (`_async_reload_on_change` + `_setup_snapshot`):** Ignores live request-rate option changes, schedules at most one reload across multi-subentry rescan batches, and safely handles late listener calls after unload.

## Resolution Status

- **Status:** All 10 findings (`P2-1`..`P2-4`, `P3-1`..`P3-5`, `P4-1`) implemented, tested, and validated.
