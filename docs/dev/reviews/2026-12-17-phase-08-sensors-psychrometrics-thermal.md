# Phase 08 Review: Sensor & Binary Sensor Platforms, Psychrometrics & Thermal Energy

Review date: **2026-12-17**
Branch: `chore/comprehensive-review` (baseline after Phase 07 commit `90e71f4`)
Scope:

- `custom_components/meltem_ventilation/sensor.py` (888 LOC)
- `custom_components/meltem_ventilation/binary_sensor.py` (210 LOC)
- `custom_components/meltem_ventilation/environment.py` (172 LOC)
- `custom_components/meltem_ventilation/thermal_energy.py` (284 LOC)
- Cross-module interactions in `entity.py`, `coordinator.py`, `read_health.py`, `modbus_client.py`, `models.py`, and `const.py`
- Tests: `test_sensor_platform.py`, `test_binary_sensor_platform.py`, `test_environment.py`, `test_snapshots.py` (entity snapshots), `test_platform_matrix.py`, `test_entity_descriptions.py`

## Summary

Phase 08 audited the sensor and binary sensor platforms, psychrometric calculations, sensible heat-recovery/loss power formulas, and persisted `RestoreSensor` kWh energy integrators (~1,554 LOC) along with their unit, platform-matrix, and snapshot tests. Overall the implementation is solid and thermodynamically sound: Bolton's saturation vapor pressure formula in `environment.py` matches standard literature values across sub-zero and elevated temperatures without overflow risks; `VOLUMETRIC_HEAT_CAPACITY_WH_PER_M3_K = 0.34` (DIN V 18599 / EN 12792), `heat_recovery_efficiency` (clamped `[0, 100]` with a `2.0 K` minimum spread guard), `heat_recovery_power`, and `heat_loss_power` obey sensible energy conservation; multi-group availability (`temperature` + `air_quality` for absolute humidity and `dehumidification_possible`, `temperature` + `flow` for thermal efficiency/power/energy) is wired consistently across `const.py`, `sensor.py`, `binary_sensor.py`, and `thermal_energy.py`; `_unrecorded_attributes` protects the recorder from high-churn attributes (`unknown_units`, `data_health` group timestamps, cumulative counter breakdowns); and `MeltemGatewayDiagnosticSensor._async_write_ha_state` caches `_gateway_aggregate` so `native_value` and `extra_state_attributes` stay atomic within a single state write.

The audit identified **10 findings** across P2–P4 (no P0 or P1 findings):

- **3 P2 (High):**
  - `MeltemHeatRecoveryEnergySensor.async_added_to_hass()` and `MeltemGatewayHeatRecoveryEnergySensor.async_added_to_hass()` subscribe to coordinator updates (and for the gateway sensor, the 10-second diagnostic timer) **before** `await self.async_get_last_sensor_data()` restores `self._energy_kwh`, creating an async window where a `TOTAL_INCREASING` sensor can write `0.0` and then jump back to its restored total (producing a phantom Energy dashboard spike).
  - `_HeatRecoveryEnergyIntegrator` measures elapsed time with wall-clock `dt_util.utcnow()` instead of `time.monotonic()` (unlike the rest of the integration) and does not reject non-finite or negative `power_w`, so NTP wall-clock steps can inflate or drop kWh and an invalid power sample could break `TOTAL_INCREASING` monotonicity.
  - Bridge-local 401xx RF diagnostic entities (`rf_last_seen_age_seconds`, `rf_signal_strength`, `device_fault`, `value_error_status`) require `coordinator.room_available(room.key)` via `MeltemEntity.available`, turning `unavailable` right when a unit loses RF communication — even though the gateway keeps answering their dedicated bridge-local read groups.
- **5 P3 (Medium):**
  - `MeltemHeatRecoveryEnergySensor._sample_power()` and `MeltemGatewayHeatRecoveryEnergySensor._sample_rooms()` integrate cached power even when `coordinator.last_update_success` is `False` or `coordinator.room_available(room.key)` is `False` instead of resetting their integration baselines.
  - `_restored_energy_kwh()` ignores `restored.native_unit_of_measurement` and rejects `Decimal` values, risking a unit-mismatch spike (e.g., treating restored `Wh` as `kWh`) or dropping valid `Decimal` extra stored data.
  - `MeltemModbusSlaveSensor` does not override `available`, hiding a unit's statically configured Modbus slave ID behind `unavailable` during outages or before the first poll (inconsistent with `MeltemModbusDevicePathSensor` and `MeltemRoomAppSetupCodeSensor`).
  - `_gateway_aggregate()` does not check `coordinator.last_update_success` (and `isinstance(..., int)` accepts `bool`), so gateway aggregate sensors keep reporting `complete: True` with cached totals if `last_update_success` turns `False` while `safe_data` is still within its staleness window.
  - `environment.absolute_humidity()` does not reject `bool` inputs, unlike `_finite_number()` used by every other function in `environment.py`.
- **2 P4 (Low / Polish & Tests):**
  - `sensor.py` uses raw `"dBm"` instead of `SIGNAL_STRENGTH_DECIBELS_MILLIWATT` from `homeassistant.const` for `rf_signal_strength`, and redundantly sets `translation_key="modbus_device_path"` on `MODBUS_DEVICE_PATH_DESCRIPTION`.
  - `test_binary_sensor_platform.py` hardcodes a partial `read_group_for_entity` map in `_fake_coordinator()` that omits `device_fault` and `value_error_status`, masking read-group availability regressions for those entities.

## Findings

### P2-1 — Thermal energy sensors subscribe to updates before restoring their `TOTAL_INCREASING` baseline

- **Severity:** P2 — High (potential false counter reset / phantom Energy dashboard spike)
- **Locations:**
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L185-L189) (`MeltemHeatRecoveryEnergySensor.async_added_to_hass`)
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L240-L244) (`MeltemGatewayHeatRecoveryEnergySensor.async_added_to_hass`)
- **Triggering sequence:**
  1. Both `MeltemHeatRecoveryEnergySensor` and `MeltemGatewayHeatRecoveryEnergySensor` initialize `self._energy_kwh = 0.0` in `__init__`.
  2. In `async_added_to_hass()`, both call `await super().async_added_to_hass()` **before** `await self.async_get_last_sensor_data()`.
  3. `super().async_added_to_hass()` immediately registers `_handle_coordinator_update` on the coordinator (and, for `MeltemGatewayHeatRecoveryEnergySensor` via `MeltemLocalDiagnosticEntity`, also registers `self.async_write_ha_state` on the 10-second diagnostic timer).
  4. If a coordinator update or diagnostic timer runs while `await self.async_get_last_sensor_data()` yields (or if restore state loading awaits I/O), the entity writes `0.0` to Home Assistant while `available` is `True`, and then overwrites `self._energy_kwh` with the restored total (e.g., `125.4 kWh`). Home Assistant's `TOTAL_INCREASING` statistics interpret `125.4 -> 0.0 -> 125.4` as a counter reset and record a permanent **+125.4 kWh** spike.
- **Concrete impact:** Risk of corrupting long-term energy statistics on restart/reload and discarding any incremental kWh integrated during the `await`.
- **Proposed fix:** Restore `self._energy_kwh = _restored_energy_kwh(await self.async_get_last_sensor_data())` and seed the integrator (`self._sample_power()` / `self._sample_rooms(only_updated=False)`) **before** calling `await super().async_added_to_hass()`. (`RestoreEntity.async_internal_added_to_hass()` has already run before `async_added_to_hass()`, so restore state is already available.)

### P2-2 — `_HeatRecoveryEnergyIntegrator` uses wall-clock `dt_util.utcnow()` instead of `time.monotonic()` and lacks non-finite/negative power guards

- **Severity:** P2 — High (NTP clock-jump energy distortion and `TOTAL_INCREASING` monotonicity hygiene)
- **Locations:**
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L140-L166) (`_HeatRecoveryEnergyIntegrator`)
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L205-L208) (`MeltemHeatRecoveryEnergySensor._sample_power`)
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L260-L278) (`MeltemGatewayHeatRecoveryEnergySensor._sample_rooms`)
- **Triggering sequence:**
  1. Every other elapsed-time calculation in the integration (`read_health.py`, `overlay.py`, `write_confirmation.py`, `gateway_reads.py`, `coordinator.py`) uses `time.monotonic()` so NTP adjustments on hosts without an RTC cannot skew durations.
  2. `_HeatRecoveryEnergyIntegrator.sample()` instead computes `elapsed = (now - self._last_sample_at).total_seconds()` from `dt_util.utcnow()`.
  3. A forward NTP step of e.g. `+120 s` (within `HEAT_RECOVERY_ENERGY_MAX_GAP_SECONDS = 180 s`) silently integrates 2 minutes of phantom kWh; a backward NTP step yields `elapsed <= 0`, silently dropping real energy for that interval.
  4. In addition, `sample()` only checks `if power_w is None:` without checking `math.isfinite(power_w)` or `power_w < 0.0`. If a `power_fn` ever produced `NaN`, `±inf`, or a negative number, `self._energy_kwh` would become permanently `NaN` or decrease (violating `SensorStateClass.TOTAL_INCREASING`).
- **Concrete impact:** Host clock adjustments corrupt cumulative energy totals; defensive monotonicity is not enforced at the integrator boundary.
- **Proposed fix:**
  1. Track `_last_sample_at: float | None` using `time.monotonic()` (which `freezegun` also advances cleanly in tests).
  2. In `_HeatRecoveryEnergyIntegrator.sample(power_w, now)`, reject `power_w is None or not math.isfinite(power_w) or power_w < 0.0` by calling `self.reset()` and returning `0.0`.

### P2-3 — Bridge-local RF diagnostics turn `unavailable` when a unit loses RF communication

- **Severity:** P2 — High (diagnostics disappear during the exact failure mode they diagnose)
- **Locations:**
  - [entity.py](../../../custom_components/meltem_ventilation/entity.py#L153-L210) (`MeltemEntity.available`)
  - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L563-L583) (`rf_last_seen_age_seconds`, `rf_signal_strength`)
  - [binary_sensor.py](../../../custom_components/meltem_ventilation/binary_sensor.py#L79-L92) (`device_fault`, `value_error_status`)
  - [coordinator.py](../../../custom_components/meltem_ventilation/coordinator.py#L145-L149) (`_BRIDGE_LOCAL_READ_GROUPS`)
- **Triggering sequence:**
  1. A ventilation unit loses RF connectivity to the `M-WRG-GW` gateway (power loss, RF interference, or unit turned off).
  2. The gateway itself remains reachable and continues answering bridge-local `401xx` reads (`40100` `rf_last_seen_age_seconds` climbing past 120 s, `40103` `device_fault`, `40104` `value_error_status`, `40109` `rf_signal_strength`), so their dedicated read groups (`rf_last_seen`, `rf_signal`, `device_fault`, `value_error`) stay fresh (`read_group_available(...) == True`).
  3. Meanwhile, the unit's own `410xx` registers stop answering, so `coordinator.room_available(room.key)` becomes `False` (correctly marking unit measurements and controls `unavailable`).
  4. Because `rf_last_seen_age_seconds`, `rf_signal_strength`, `device_fault`, and `value_error_status` inherit `MeltemEntity.available` with `room_available(room.key)` required, all four bridge-local RF diagnostics immediately flip to `unavailable` as well — hiding the climbing `rf_last_seen_age_seconds` and fault flags right when the user needs them to diagnose the RF drop.
- **Concrete impact:** Users enabling optional RF diagnostics specifically to troubleshoot flaky RF links lose visibility into those sensors whenever a unit drops off RF (and `test_platform_matrix.py` had to inject unrelated `supply_air_flow=30` / `fan_motor_hours=38423` values just to keep them available).
- **Proposed fix:**
  1. Add `_requires_room_available: bool = True` to `MeltemEntity` and check `if self._requires_room_available and not self.coordinator.room_available(self.room.key): return False` in `MeltemEntity.available`.
  2. Add `requires_room_available: bool = True` to `MeltemSensorDescription` and `MeltemBinarySensorDescription`, propagate it in `MeltemSensorEntity.__init__` / `MeltemBinarySensorEntity.__init__`, and set `requires_room_available=False` on `rf_last_seen_age_seconds`, `rf_signal_strength`, `device_fault`, and `value_error_status`.
  3. Their availability then follows `coordinator.last_update_success` and their own `read_group_available(room.key, group)` — staying available while the gateway delivers fresh `401xx` data during a unit RF outage, and still becoming `unavailable` if the gateway fails or the optional register is refused/stale.
  4. **Scope note on `rf_comm_status` (`40101`):** `rf_comm_status` currently shares the `"status"` read group with unit-backed `error_status` (`41016`) and `frost_protection_active` (`41018`), so keeping `rf_comm_status` untouched avoids altering `READ_GROUP_ENTITY_KEYS` and `data_health` attributes/snapshots (can be revisited separately if desired).

### P3-1 — Energy integrators continue integrating cached power when the coordinator fails or a room is unavailable

- **Severity:** P3 — Medium (integrating stale power across unavailable state transitions)
- **Locations:**
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L198-L208) (`MeltemHeatRecoveryEnergySensor._sample_power`)
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L260-L284) (`MeltemGatewayHeatRecoveryEnergySensor._sample_rooms`)
- **Triggering sequence:**
  1. A room has fresh `temperature` and `flow` read groups (e.g., read 5 s ago).
  2. Either the coordinator suffers an `UpdateFailed` (`last_update_success = False`) or the room becomes unavailable (`room_available(room.key) == False` due to 3 consecutive failures on another group or >120 s silence).
  3. `_handle_coordinator_update()` fires. Even though `self.available` is now `False`, `_sample_power()` and `_sample_rooms()` only check `read_group_fresh("temperature")` and `read_group_fresh("flow")`, so they integrate cached power on that failure tick and keep the old baseline active instead of resetting it.
- **Concrete impact:** Energy can still accumulate on failure/outage transitions while the entity itself transitions to `unavailable`.
- **Proposed fix:**
  1. In `MeltemHeatRecoveryEnergySensor._sample_power()`, also require `self.coordinator.last_update_success and self.coordinator.room_available(self.room.key)`, otherwise reset `self._integrator` and return.
  2. In `MeltemGatewayHeatRecoveryEnergySensor._sample_rooms()`, if `not self.coordinator.last_update_success`, reset all integrators in `self._integrators` and return `True` (so `_handle_coordinator_update()` still writes `unavailable`); inside the room loop, also require `self.coordinator.room_available(room.key)`, otherwise reset that room's integrator and continue.

### P3-2 — `_restored_energy_kwh()` ignores `native_unit_of_measurement` and rejects `Decimal`

- **Severity:** P3 — Medium (restoration unit-mismatch risk and `SensorExtraStoredData` compatibility)
- **Locations:**
  - [thermal_energy.py](../../../custom_components/meltem_ventilation/thermal_energy.py#L128-L137) (`_restored_energy_kwh`)
- **Triggering sequence:**
  1. `SensorExtraStoredData` stores `(native_value, native_unit_of_measurement)` and explicitly supports `Decimal` deserialization in Home Assistant's `SensorExtraStoredData.from_dict()`.
  2. `_restored_energy_kwh()` only checks `isinstance(raw, (int, float))` (rejecting `Decimal`) and completely ignores `restored.native_unit_of_measurement`.
  3. If restored extra data ever carries another energy unit (e.g., `"Wh"` or `"MJ"` from a unit change or manual/imported state), `_restored_energy_kwh()` interprets `1250 Wh` as `1250 kWh` (a 1,000x jump) or accepts an unrelated unit string.
- **Concrete impact:** Silent 1,000x energy spike on unit mismatch or silent reset to `0.0` if Home Assistant deserializes a `Decimal`.
- **Proposed fix:** Accept `isinstance(raw, (int, float, Decimal))` (excluding `bool`), and validate `restored.native_unit_of_measurement`: accept `None` or `UnitOfEnergy.KILO_WATT_HOUR` as-is, convert other units in `EnergyConverter.VALID_UNITS` to `UnitOfEnergy.KILO_WATT_HOUR` via `EnergyConverter.convert()`, and return `0.0` for unrecognized units or non-finite/negative values.

### P3-3 — `MeltemModbusSlaveSensor` becomes `unavailable` when a unit is offline

- **Severity:** P3 — Medium (static config diagnostic hidden during outages)
- **Locations:**
  - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L870-L879) (`MeltemModbusSlaveSensor`)
- **Triggering sequence:**
  1. `MeltemModbusSlaveSensor` exposes `room.slave`, a static value from config-entry subentry data (never polled from Modbus).
  2. Unlike `MeltemModbusDevicePathSensor` (`MeltemGatewayBaseEntity`, always available) and `MeltemRoomAppSetupCodeSensor` (which explicitly overrides `available -> True`), `MeltemModbusSlaveSensor` inherits `MeltemEntity.available` without overriding it.
  3. Whenever a unit fails to respond (or before the first poll completes), `MeltemModbusSlaveSensor.available` becomes `False` (`unavailable`), hiding the configured Modbus slave ID at the exact moment a user is debugging why that unit does not answer.
- **Concrete impact:** Inconsistent availability across the three static/config diagnostic sensors and reduced outage debuggability.
- **Proposed fix:** Override `@property def available(self) -> bool: return True` on `MeltemModbusSlaveSensor`, matching `MeltemRoomAppSetupCodeSensor` and `MeltemModbusDevicePathSensor`.

### P3-4 — `_gateway_aggregate()` ignores `coordinator.last_update_success` and allows `bool` in integer checks

- **Severity:** P3 — Medium (inconsistent aggregate availability on coordinator failure)
- **Locations:**
  - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L138-L209) (`_gateway_aggregate`)
- **Triggering sequence:**
  1. If `coordinator.last_update_success` turns `False` while `coordinator.safe_data` still contains recently polled room states, every room sensor (`MeltemSensorEntity`) and `MeltemGatewayHeatRecoveryEnergySensor` become `unavailable`.
  2. `_gateway_aggregate()` only checks `coordinator.room_available(room.key)` and `coordinator.read_group_available(...)`, not `coordinator.last_update_success`.
  3. Consequently, `gateway_supply_air_flow`, `gateway_extract_air_flow`, `gateway_airflow_delta`, `gateway_heat_recovery_power`, and `gateway_heat_loss_power` keep reporting `complete: True` with cached totals until the read-group staleness timers expire.
  4. Additionally, lines 151–152 and 198 check `isinstance(value, int)` without excluding `bool` (Python `bool` subclasses `int`).
- **Concrete impact:** Gateway airflow and thermal power totals briefly disagree with room sensors and gateway energy sensors when `last_update_success` becomes `False`.
- **Proposed fix:** Include `not coordinator.last_update_success` in the unknown-unit guards of `_gateway_aggregate()` (so all contributing rooms appear in `unknown_units` and `complete` becomes `False` / value `None`) and check `isinstance(value, int) and not isinstance(value, bool)` via a small helper.

### P3-5 — `environment.absolute_humidity()` accepts `bool` inputs

- **Severity:** P3 — Medium (type-guard inconsistency across psychrometric helpers)
- **Locations:**
  - [environment.py](../../../custom_components/meltem_ventilation/environment.py#L17-L39) (`_finite_number`, `absolute_humidity`)
- **Triggering sequence:**
  1. `_finite_number()` on line 17 explicitly rejects `bool` (`not isinstance(value, bool)`) and is used by `dehumidification_possible()`, `heat_recovery_efficiency()`, `heat_recovery_power()`, and `heat_loss_power()`.
  2. `absolute_humidity()` instead checks `not math.isfinite(temperature) or temperature <= -243.5 or not 0 <= humidity <= 100`, which accepts `True`/`False` as `1`/`0` (returning `0.052 g/m³` for `(True, True)` instead of `None`).
- **Concrete impact:** Inconsistent input validation across `environment.py`.
- **Proposed fix:** Validate `not _finite_number(temperature) or not _finite_number(humidity)` inside `absolute_humidity()` after the `None` check, keeping the warning log and `None` return for invalid non-`None` inputs.

### P4-1 — Raw `"dBm"` unit literal and redundant `translation_key` in `sensor.py`

- **Severity:** P4 — Low (metadata consistency / polish)
- **Locations:**
  - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L101-L106) (`MODBUS_DEVICE_PATH_DESCRIPTION`)
  - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L573-L582) (`rf_signal_strength`)
- **Triggering sequence:**
  1. `rf_signal_strength` uses the raw string literal `native_unit_of_measurement="dBm"` instead of Home Assistant's `SIGNAL_STRENGTH_DECIBELS_MILLIWATT` constant, unlike every other sensor in `sensor.py` which uses `UnitOf*` / `PERCENTAGE` constants.
  2. `MODBUS_DEVICE_PATH_DESCRIPTION` explicitly sets `translation_key="modbus_device_path"` even though `MeltemGatewayBaseEntity.__init__` already sets `self._attr_translation_key = key`, whereas `MODBUS_SLAVE_ID_DESCRIPTION` and `APP_SETUP_CODE_DESCRIPTION` omit it.
- **Concrete impact:** Cosmetic inconsistency only; zero runtime or snapshot change.
- **Proposed fix:** Import and use `SIGNAL_STRENGTH_DECIBELS_MILLIWATT` from `homeassistant.const` for `rf_signal_strength`, and drop the redundant `translation_key` argument from `MODBUS_DEVICE_PATH_DESCRIPTION`.

### P4-2 — `test_binary_sensor_platform.py` uses an incomplete hardcoded `read_group_for_entity` map

- **Severity:** P4 — Low (test double drift)
- **Locations:**
  - [test_binary_sensor_platform.py](../../../tests/components/meltem_ventilation/test_binary_sensor_platform.py#L45-L51) (`_fake_coordinator`)
- **Triggering sequence:**
  1. `_fake_coordinator()` hardcodes a 5-entry dict for `read_group_for_entity` that omits `"device_fault"` and `"value_error_status"`.
  2. By contrast, `test_sensor_platform.py` delegates `read_group_for_entity` directly to `MeltemDataUpdateCoordinator.read_group_for_entity`.
  3. Because the hardcoded dict returns `None` for `device_fault` and `value_error_status`, any availability test using `_fake_coordinator()` would fail to catch broken read-group availability for those two binary sensors.
- **Concrete impact:** Test double can mask read-group availability regressions for `device_fault` and `value_error_status`.
- **Proposed fix:** Delegate `coordinator.read_group_for_entity.side_effect = MeltemDataUpdateCoordinator.read_group_for_entity` in `test_binary_sensor_platform.py` and add explicit availability tests for `device_fault` and `value_error_status` (covering both fresh bridge-local reads during unit RF outages and stale/failed RF groups).

## Verification Notes

All 10 findings were implemented, covered with 26 new regression tests across `test_environment.py`, `test_sensor_platform.py`, and `test_binary_sensor_platform.py`, and verified with the full local CI suite:

- `ruff format --check custom_components tests tools`: 106 files already formatted
- `ruff check custom_components tests tools`: All checks passed
- `mypy`: 0 issues in 47 source files (`strict = true`)
- `pyright@1.1.414`: 0 errors, 0 warnings, 0 informations
- `markdownlint-cli2@0.24.0`: 0 issues across modified Markdown files
- `pytest -n auto --dist worksteal --cov --cov-report=term`: **1,827 passed**, **153 snapshots passed**, **98.59% branch coverage** (`environment.py` 100%, `thermal_energy.py` 99%, `entity.py` 99%, `sensor.py` 97%, `binary_sensor.py` 97%)

## Resolution Status

- **Status:** Fixed — all 10 findings implemented, tested, and verified on `chore/comprehensive-review`.
- **Summary of findings:**

| ID | Severity | File(s) | Summary | Status |
| --- | --- | --- | --- | --- |
| P2-1 | P2 | `thermal_energy.py` | Subscribe to coordinator/timer updates only after restoring `TOTAL_INCREASING` kWh baseline | Fixed |
| P2-2 | P2 | `thermal_energy.py` | Use `time.monotonic()` in `_HeatRecoveryEnergyIntegrator` and guard non-finite/negative power | Fixed |
| P2-3 | P2 | `entity.py`, `sensor.py`, `binary_sensor.py` | Keep bridge-local 401xx RF diagnostics available when their read groups are fresh during unit RF outages | Fixed |
| P3-1 | P3 | `thermal_energy.py` | Reset energy integrators and stop integrating when `last_update_success` or `room_available` is `False` | Fixed |
| P3-2 | P3 | `thermal_energy.py` | Validate/convert `native_unit_of_measurement` and accept `Decimal` in `_restored_energy_kwh()` | Fixed |
| P3-3 | P3 | `sensor.py` | Keep static `MeltemModbusSlaveSensor` available during outages (`available -> True`) | Fixed |
| P3-4 | P3 | `sensor.py` | Check `coordinator.last_update_success` and exclude `bool` in `_gateway_aggregate()` | Fixed |
| P3-5 | P3 | `environment.py` | Reject `bool` inputs consistently in `absolute_humidity()` via `_finite_number()` | Fixed |
| P4-1 | P4 | `sensor.py` | Use `SIGNAL_STRENGTH_DECIBELS_MILLIWATT` constant and remove redundant `translation_key` | Fixed |
| P4-2 | P4 | `test_binary_sensor_platform.py` | Delegate `read_group_for_entity` to real coordinator method and cover `device_fault` / `value_error_status` availability | Fixed |
