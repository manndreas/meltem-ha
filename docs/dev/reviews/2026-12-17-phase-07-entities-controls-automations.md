# Phase 07 Review: Entity Base, Control Platforms & Automations

Review date: **2026-12-17**
Branch: `chore/comprehensive-review` (baseline after Phase 06 commit `b1c9d82`)
Scope:

- `custom_components/meltem_ventilation/entity.py` (242 LOC)
- `custom_components/meltem_ventilation/fan.py` (200 LOC)
- `custom_components/meltem_ventilation/select.py` (114 LOC)
- `custom_components/meltem_ventilation/switch.py` (66 LOC)
- `custom_components/meltem_ventilation/number.py` (204 LOC)
- `custom_components/meltem_ventilation/button.py` (48 LOC)
- `custom_components/meltem_ventilation/automation.py` (32 LOC)
- `custom_components/meltem_ventilation/trigger.py` (30 LOC)
- `custom_components/meltem_ventilation/condition.py` (30 LOC)
- `custom_components/meltem_ventilation/triggers.yaml` (16 lines)
- `custom_components/meltem_ventilation/conditions.yaml` (16 lines)
- Cross-module interactions in `coordinator.py`, `levels.py`, `mode_codec.py`, `gateway_reads.py`, and `const.py`
- Tests: `test_fan_platform.py`, `test_select_platform.py`, `test_switch_platform.py`, `test_number_platform.py`, `test_button_platform.py`, `test_platform_matrix.py`, `test_entity_descriptions.py`

## Summary

Phase 07 audited the shared entity base classes, all five control platforms (`fan`, `select`, `switch`, `number`, `button`), and the purpose-specific Home Assistant 2026.11 automation trigger and condition (`filter_change_due`) (~966 LOC + YAML) together with their test suites. Overall the entity architecture is clean and well-tested: `room_has_entity` is consistently the single source of truth across all 7 profiles and platforms; every control platform sets `PARALLEL_UPDATES = 0` and `_attr_has_entity_name = True`; `MeltemDirectionalFanEntity` follows Home Assistant's exact `int_states_in_range` / `percentage_to_ranged_value` / `ranged_value_to_percentage` scaling for both `M-WRG-S` (1..97 m³/h) and `M-WRG-II` (1..100 m³/h); `MeltemIntensiveSwitch` and `MeltemGatewayResetDiagnosticsButton` are concise and correct; and `MeltemEntity._handle_coordinator_update` properly skips unrelated unit updates while preserving full updates on coordinator failure and recovery (`_limit_next_update_to` guards on `self.last_update_success`).

The audit identified **8 findings** across P2–P4 (no P0 or P1 findings):

- **1 P2 (High):**
  - `MeltemDirectionalFanEntity.extra_state_attributes` diverges from `levels.plan_direction_write()` and `coordinator.async_set_direction_level()`: it ignores `flow_control` staleness and pending overlays when reporting `operating_mode_known` / `fan_write_may_override_mode`, and advertises `next_write_fallback: "both_directions_balanced_manual"` while a flow write is uncertain (`uncertain_flow`), even though the coordinator actually rejects writes with `airflow_unknown`.
- **5 P3 (Medium):**
  - `MeltemEntity._async_update_device_registry_versions()` passes `sw_version=None` to `dr.async_update_device()` on the first poll after restart/reload before the hourly `hours` job reads `software_version`, wiping the persisted `sw_version` from the device registry for every unit that has `product_id` set.
  - `MeltemDirectionalFanEntity._remember_current_speed()` only skips intensive airflow when `state.operation_mode is None`, so activating intensive ventilation while running in a sensor mode (or during the optimistic intensive window) overwrites `_last_on_percentage` with the measured ~100% intensive airflow.
  - `MeltemOperationModeSelect.current_option` maps any unsupported `operation_mode` (such as `co2_control` or `automatic` on a unit misconfigured with an `-F` profile) to `"inactive"` instead of `None` (`unknown`), and `MeltemPresetModeSelect.current_option` does not guard optimistic values against `self._attr_options`.
  - `automation.FILTER_CHANGE_DUE_DOMAIN_SPECS` pins `device_class=BinarySensorDeviceClass.PROBLEM`, silently breaking both the `filter_change_due` trigger and condition if a user customizes "Show as" (`device_class`) on the binary sensor, even though `filter_change_due_entities()` already uniquely matches `(platform, unique_id)`.
  - `MeltemControlSettingNumber.async_set_native_value()` and `MeltemExternalInputNumber.async_set_native_value()` call `round(value)` without checking `math.isfinite(value)`, raising an unhandled `ValueError` / `OverflowError` when `NaN` or `±inf` bypasses Home Assistant's `number.set_value` range check.
- **2 P4 (Low / Polish & Tests):**
  - Minor async race in `MeltemDirectionalFanEntity.async_added_to_hass()`: a coordinator update arriving during `await self.async_get_last_extra_data()` has its live `_last_on_percentage` overwritten by the older restored value.
  - Minor metadata & formatting consistency: `CONTROL_SETTING_DESCRIPTIONS` omits `entity_category=EntityCategory.CONFIG` while `MeltemExternalInputNumber` duplicates it on both description and class; `triggers.yaml` and `conditions.yaml` lack trailing newlines; and `filter_change_due` lacks end-to-end Home Assistant trigger/condition tests (validation, device target resolution, `behavior`/`for`, customized `device_class`).

## Findings

### P2-1 — `MeltemDirectionalFanEntity.extra_state_attributes` diverges from write-planning semantics on stale `flow_control`, pending writes, and uncertain flow

- **Severity:** P2 — High (inaccurate control-safety attributes / misleading fallback contract)
- **Locations:**
  - [fan.py](../../../custom_components/meltem_ventilation/fan.py#L143-L160) (`MeltemDirectionalFanEntity.extra_state_attributes`)
  - [coordinator.py](../../../custom_components/meltem_ventilation/coordinator.py#L711-L719) (`MeltemDataUpdateCoordinator._flow_write_uncertain`)
  - [levels.py](../../../custom_components/meltem_ventilation/levels.py#L155-L177) (`plan_direction_write`)
- **Triggering sequence:**
  1. **Stale `flow_control` with cached mode:** Register block `41100..41102` fails or ages past 30 s while `room_state.operation_mode` still retains a cached `"co2_control"` or `"manual"`. `plan_direction_write()` evaluates `operation_mode = state.operation_mode if group_fresh(state, "flow_control") else None` and applies `LEVEL_WRITE_FALLBACK_UNKNOWN_MODE` on the next write, yet `fan.py:157` only checks `if self.room_state.operation_mode is None:` and omits `operating_mode_known: False` and `fan_write_may_override_mode: True`.
  2. **Pending write after unknown mode:** A directional write is pending (`level_source == LEVEL_SOURCE_PENDING`) with both supply and extract levels known while `room_state.operation_mode` has not yet been read back (`None`). `plan_direction_write()` derives the mode from the pending pair (lines 156–163), yet `fan.py:157` still warns `operating_mode_known: False` and `fan_write_may_override_mode: True`.
  3. **Uncertain flow write:** After a cancelled or unrefreshed failed flow write, `_flow_write_uncertain(room_key)` is `True` and `effective_levels()` returns `(None, None)`. `fan.py:155-156` sees `other_level is None` and publishes `next_write_fallback: "both_directions_balanced_manual"`, even though `coordinator.async_set_direction_level()` rejects writes with `HomeAssistantError("airflow_unknown")` instead of falling back to balanced manual mode.
- **Concrete impact:** Dashboards, automations, and users inspecting fan state attributes receive false assurances when `flow_control` is stale, false warnings during pending writes, and an inaccurate `next_write_fallback` when flow writes are blocked as uncertain.
- **Proposed fix:**
  1. Expose a public read-only `coordinator.flow_write_uncertain(room_key)` helper (wrapping `_flow_write_uncertain`).
  2. In `MeltemDirectionalFanEntity.extra_state_attributes`, suppress `next_write_fallback` when `coordinator.flow_write_uncertain(self.room.key)` is `True`.
  3. Compute `mode_known` to match `levels.plan_direction_write()`:
     - `True` when `level_source == LEVEL_SOURCE_PENDING` and both `own_level` and `other_level` are not `None`;
     - otherwise `self.room_state.operation_mode is not None and self.coordinator.read_group_fresh(self.room.key, "flow_control")`.
     Emit `operating_mode_known: False` and `fan_write_may_override_mode: True` whenever `not mode_known`.

### P3-1 — `_async_update_device_registry_versions()` wipes persisted `sw_version` on restart/reload before the `hours` job runs

- **Severity:** P3 — Medium (device-registry churn & loss of firmware version on restart)
- **Locations:**
  - [entity.py](../../../custom_components/meltem_ventilation/entity.py#L218-L234) (`MeltemEntity._async_update_device_registry_versions`)
- **Triggering sequence:**
  1. A configured unit has `product_id = 116852` (`self._hw_version = "116852"`) and already has `sw_version = "2326"` persisted in Home Assistant's device registry from a prior run.
  2. After a Home Assistant restart or integration reload, the first poll job (`flow`) completes before the hourly `hours` job (which reads register `40004` `software_version`).
  3. `self._sw_version` is `None`, so `versions = (None, "116852") != self._exported_versions ((None, None))` and `!= ("2326", "116852")`.
  4. Line 232 calls `dr.async_get(self.hass).async_update_device(device.id, sw_version=None, hw_version="116852")`, which explicitly clears `device.sw_version` to `None` (unlike `DeviceInfo` during `async_get_or_create`, `async_update_device` treats explicit `None` as a deletion rather than `UNDEFINED`).
  5. Symmetrically, if a unit lacks `product_id` (`hw_version=None`) while the device registry still has an older `hw_version`, receiving `sw_version` wipes `hw_version`.
- **Concrete impact:** Every restart/reload triggers unnecessary device-registry write events and blanks out `sw_version` in the UI until the `hours` job completes — or permanently if the `hours` read fails.
- **Proposed fix:** In `_async_update_device_registry_versions()`, only update fields that are non-`None` and differ from the current registry entry, passing `UNDEFINED` (from `homeassistant.helpers.typing`) for fields that are `None` or already up to date, and skip `async_update_device()` entirely when neither field changed.

### P3-2 — `_remember_current_speed()` overwrites `_last_on_percentage` with intensive airflow during sensor modes and optimistic intensive activation

- **Severity:** P3 — Medium (wrong restored fan speed after intensive override)
- **Locations:**
  - [fan.py](../../../custom_components/meltem_ventilation/fan.py#L102-L111) (`MeltemDirectionalFanEntity._remember_current_speed`)
- **Triggering sequence:**
  1. A unit runs in `co2_control`, `humidity_control`, or `automatic` at 35 m³/h (`_last_on_percentage = 35`).
  2. The user activates `switch.intensive`. `mode_codec.apply_mode_read()` keeps `state.operation_mode = "co2_control"` while setting `state.intensive_active = True`, and `levels.reported_levels()` reports the measured intensive airflow (~95–100 m³/h).
  3. Because `state.operation_mode is None` is `False`, the guard on lines 104–109 does not trigger, and `_remember_current_speed()` overwrites `_last_on_percentage` with `100`.
  4. The same happens in the brief window after `switch.turn_on` when `coordinator.optimistic_intensive(room.key)` is `True` and measured airflow ramps up before the next mode-status read sets `state.intensive_active = True`.
- **Concrete impact:** Turning the fan off and back on later resumes at ~100% intensive speed instead of the user's pre-intensive speed.
- **Proposed fix:** Guard `_remember_current_speed()` with:

  ```python
  if (
      (state.intensive_active or self.coordinator.optimistic_intensive(self.room.key))
      and self.coordinator.level_source(self.room.key) != LEVEL_SOURCE_PENDING
  ):
      return
  ```

  This protects reloads during intensive (`operation_mode is None`), sensor/preset modes during intensive (`operation_mode is not None`), and the optimistic activation window, while still recording explicit manual speed writes (`LEVEL_SOURCE_PENDING`).

### P3-3 — `MeltemOperationModeSelect` misreports unsupported sensor modes as `"inactive"` and `MeltemPresetModeSelect` does not guard optimistic options

- **Severity:** P3 — Medium (misleading mode reporting on profile mismatch / option invariant)
- **Locations:**
  - [select.py](../../../custom_components/meltem_ventilation/select.py#L71-L79) (`MeltemOperationModeSelect.current_option`)
  - [select.py](../../../custom_components/meltem_ventilation/select.py#L94-L98) (`MeltemPresetModeSelect.current_option`)
- **Triggering sequence:**
  1. A `-FC` unit is configured with an `-F` profile (`options = ["inactive", "humidity_control"]`), while the physical unit runs in `co2_control` or `automatic` (e.g., started via the Meltem app).
  2. `MeltemOperationModeSelect.current_option` sees `operation_mode = "co2_control"` not in `self._attr_options` and falls through to `return OPERATION_MODE_INACTIVE`, falsely reporting that no sensor-driven mode is running.
  3. In `MeltemPresetModeSelect.current_option`, `if optimistic is not None: return optimistic` returns the raw optimistic string without verifying `optimistic in self._attr_options`.
- **Concrete impact:** Users with a mismatched profile see `"inactive"` instead of `unknown` while a CO₂/automatic sensor mode is actively controlling the unit; `MeltemPresetModeSelect` relies implicitly on callers never populating an unselectable preset string.
- **Proposed fix:**
  1. In `MeltemOperationModeSelect.current_option`, return `OPERATION_MODE_INACTIVE` only when `operation_mode in DIRECT_OPERATION_MODES`, and `None` otherwise.
  2. In `MeltemPresetModeSelect.current_option`, check `if optimistic in self._attr_options: return optimistic`.

### P3-4 — `FILTER_CHANGE_DUE_DOMAIN_SPECS` breaks `filter_change_due` trigger/condition when the user customizes "Show as" (`device_class`)

- **Severity:** P3 — Medium (silently broken automations after harmless UI customization)
- **Locations:**
  - [automation.py](../../../custom_components/meltem_ventilation/automation.py#L15-L32) (`FILTER_CHANGE_DUE_DOMAIN_SPECS`, `filter_change_due_entities`)
  - [trigger.py](../../../custom_components/meltem_ventilation/trigger.py#L10-L20) (`FilterChangeDueTrigger`)
  - [condition.py](../../../custom_components/meltem_ventilation/condition.py#L10-L20) (`FilterChangeDueCondition`)
- **Triggering sequence:**
  1. A user customizes the `filter_change_due` binary sensor's "Show as" (`device_class`) in Home Assistant's UI (e.g., from `problem` to `none` or `safety`).
  2. When a `meltem_ventilation.filter_change_due` trigger or condition resolves its device target, `super().entity_filter(entities)` runs `filter_by_domain_specs()`, which checks `get_device_class_or_undefined(hass, entity_id) != BinarySensorDeviceClass.PROBLEM` and drops the entity before `filter_change_due_entities()` even runs.
- **Concrete impact:** Existing filter-change automations stop firing and conditions stop matching without any error or warning, even though `filter_change_due_entities()` already uniquely identifies the sensor via `entity.platform == DOMAIN and entity.unique_id.endswith("_filter_change_due")`.
- **Proposed fix:** Use `DomainSpec()` (`ANY_DEVICE_CLASS`) for `BINARY_SENSOR_DOMAIN` in `FILTER_CHANGE_DUE_DOMAIN_SPECS` so `super().entity_filter()` filters by the `binary_sensor` domain while `filter_change_due_entities()` selects exclusively `meltem_ventilation`'s `_filter_change_due` sensor regardless of UI display-class customization.

### P3-5 — `number.py` crashes with unhandled `ValueError` / `OverflowError` on non-finite floats (`NaN` / `±inf`)

- **Severity:** P3 — Medium (unhandled exception in service handler)
- **Locations:**
  - [number.py](../../../custom_components/meltem_ventilation/number.py#L158-L161) (`MeltemControlSettingNumber.async_set_native_value`)
  - [number.py](../../../custom_components/meltem_ventilation/number.py#L201-L204) (`MeltemExternalInputNumber.async_set_native_value`)
- **Triggering sequence:**
  1. A service call `number.set_value` passes `value: "nan"` (or `async_set_native_value` is called directly with `float("nan")` or `float("inf")`).
  2. Home Assistant's `number` service schema uses `probatio.Coerce(float)`, which accepts `"nan"` and `"inf"`. In Home Assistant's `_async_set_value`, `nan < min_value or nan > max_value` evaluates to `False`, and `min(max(nan, min_value), max_value)` still returns `nan`.
  3. `round(value)` in `MeltemControlSettingNumber` / `MeltemExternalInputNumber` raises an unhandled `ValueError: cannot convert float NaN to integer` (or `OverflowError` for `inf`).
- **Concrete impact:** Automation or API calls passing non-finite values trigger an unhandled exception instead of a clean translated `ServiceValidationError`.
- **Proposed fix:** Add a small helper `_coerce_native_int(entity: NumberEntity, value: float) -> int` in `number.py` that verifies `math.isfinite(value)` and otherwise raises `ServiceValidationError(translation_domain=NUMBER_DOMAIN, translation_key="out_of_range", translation_placeholders=...)` (reusing Home Assistant's built-in `number.out_of_range` translation across all locales).

### P4-1 — Minor async race in `MeltemDirectionalFanEntity.async_added_to_hass()` during state restoration

- **Severity:** P4 — Low (startup race condition)
- **Locations:**
  - [fan.py](../../../custom_components/meltem_ventilation/fan.py#L113-L125) (`MeltemDirectionalFanEntity.async_added_to_hass`)
- **Triggering sequence:**
  1. `await super().async_added_to_hass()` registers the coordinator listener before `await self.async_get_last_extra_data()` suspends.
  2. If a coordinator update arrives during that `await`, `_handle_coordinator_update()` -> `_remember_current_speed()` sets `self._last_on_percentage` from fresh live data.
  3. When `async_get_last_extra_data()` resumes, line 125 overwrites `self._last_on_percentage` with the stale restored value without re-checking `self._last_on_percentage is None`.
- **Concrete impact:** Rare race on startup/reload where a newly observed live fan speed is overwritten by an older persisted speed.
- **Proposed fix:** Guard assignment after `await self.async_get_last_extra_data()` with `if self._last_on_percentage is None and (...)`.

### P4-2 — Metadata consistency (`number.py`), trailing EOF newlines (`triggers.yaml`, `conditions.yaml`), and automation E2E test coverage

- **Severity:** P4 — Low (maintainability & test coverage)
- **Locations:**
  - [number.py](../../../custom_components/meltem_ventilation/number.py#L48-L81) (`_control_setting`, `_external_input_setting`)
  - [number.py](../../../custom_components/meltem_ventilation/number.py#L141) (`MeltemControlSettingNumber._attr_entity_category`)
  - [number.py](../../../custom_components/meltem_ventilation/number.py#L169) (`MeltemExternalInputNumber._attr_entity_category`)
  - [triggers.yaml](../../../custom_components/meltem_ventilation/triggers.yaml#L1-L16)
  - [conditions.yaml](../../../custom_components/meltem_ventilation/conditions.yaml#L1-L16)
  - [test_entity_descriptions.py](../../../tests/components/meltem_ventilation/test_entity_descriptions.py#L360-L441) (`TestPurposeSpecificAutomation`)
- **Details:**
  1. `_control_setting()` leaves `entity_category=None` on `CONTROL_SETTING_DESCRIPTIONS` (setting `_attr_entity_category = EntityCategory.CONFIG` on the class), whereas `_external_input_setting()` sets `entity_category=EntityCategory.CONFIG` on `EXTERNAL_INPUT_NUMBER_DESCRIPTIONS` *and* duplicates `_attr_entity_category = EntityCategory.CONFIG` on `MeltemExternalInputNumber`. Putting `entity_category=EntityCategory.CONFIG` on both descriptions and removing the redundant class-level attributes keeps all entity descriptions self-describing (matching `binary_sensor.py` and `button.py`).
  2. `triggers.yaml` and `conditions.yaml` are missing trailing newlines at EOF.
  3. `TestPurposeSpecificAutomation` only unit-tests `is_valid_state`, `is_valid_transition`, and `entity_filter`; adding tests for `async_validate_config` (`behavior`, `for`, `target`), customized `device_class`, and device-target exclusion of unrelated entities (including the gateway device) strengthens regression coverage.

## Verified Clean

The following areas in Phase 07 were audited and confirmed sound:

- **Single source of truth (`entity.py`):** `room_has_entity`, `room_entity_platforms`, `gateway_has_entity`, and `gateway_entity_platforms` align 1:1 with `const.py` (`ENTITY_DOMAIN_BY_KEY`, `ENTITY_PROFILES`, `GATEWAY_ENTITY_DOMAIN_BY_KEY`, `GATEWAY_REQUIRED_ROOM_ENTITY`) and every platform's `async_setup_entry`.
- **Concurrency & naming conventions:** All five control platforms (`fan.py`, `select.py`, `switch.py`, `number.py`, `button.py`) declare `PARALLEL_UPDATES = 0` and inherit `_attr_has_entity_name = True`.
- **Coordinator update filtering & recovery:** `MeltemEntity._handle_coordinator_update()` safely skips unrelated unit updates while `_limit_next_update_to()` preserves full-fleet notifications on both coordinator failure (`last_update_success == False`) and recovery (before HA flips `last_update_success` back to `True`).
- **Fan percentage ↔ m³/h scaling (`fan.py`):** `int_states_in_range((1, max_airflow))`, `math.ceil(percentage_to_ranged_value(...))`, and `min(100, ranged_value_to_percentage(...))` match Home Assistant Core's `FanEntity._async_adjust_speed` for both `M-WRG-S` (97 m³/h) and `M-WRG-II` (100 m³/h) and safely cap over-rated measured speeds at 100%.
- **Fan MRO & restore registration:** `BaseCoordinatorEntity.async_added_to_hass()` calls `await super().async_added_to_hass()`, so `RestoreEntity` registers properly for `MeltemDirectionalFanEntity` (and for `ButtonEntity` on `MeltemGatewayResetDiagnosticsButton`).
- **Intensive switch & gateway reset button (`switch.py`, `button.py`):** Both have clean availability, optimistic/stale state handling (`switch.py`), and local-only reset semantics (`button.py`, remaining available during gateway outages).
- **External-input on-demand lifecycle (`number.py`):** `MeltemExternalInputNumber.async_added_to_hass()` enables `OptionalGatewayRead` on attach, disables and cancels in-flight reads on removal via `async_on_remove`, and keeps the entity `unavailable` until a fresh reading exists.
- **YAML parsing of `triggers.yaml` & `conditions.yaml`:** Verified with PyYAML `safe_load` and HA 2026.11 `async_validate_config` that `default: 00:00:00` parses as the string `"00:00:00"` (not a YAML 1.1 sexagesimal integer) and validates cleanly to `timedelta(0)`, matching Home Assistant Core's `siren` / `vibration` / `schedule` definitions.

## Resolution Status

- **Status:** All 8 findings (`P2-1`, `P3-1`..`P3-5`, `P4-1`..`P4-2`) implemented and verified with regression tests and full CI validation.
