# Low-Level Feature Inventory (`TD-08`)

**Review date:** 2027-01-02 *(12 lazy custom cards, 43 WS commands, 15 service actions)*

**Scope:** Complete `meltem-ha` stack — **Backend** (`custom_components/meltem_ventilation/`: **7** platforms, **15** services, **2** triggers, **2** conditions, **4** flows, **2** repair types, **4** automation blueprints) and **Frontend & Dashboard** (`custom_components/meltem_ventilation/frontend/` + `frontend/src/`: **12** lazy-loaded Lit cards + lazy `<mv-pairing-dialog>`, shared primitives, ReactiveControllers, Design System 2.0 `styles/` modules, and **43** WebSocket commands across 6 views and 12 section keys).

## Rating Legend

- **Usefulness / Usability Today / Potential:** `S` (essential / best-in-class) · `A` (high) · `B` (solid / mixed) · `C` (niche / flawed) · `D` (low / redundant)
- **Action:** `Keep` · `Improve` · `Simplify` · `Merge` · `Remove`
- **Segment:** `All` · `Standard` · `Power` · `Admin`
- **Maturity:** `Verified` (unit/browser-tested & live/hardware-validated) · `Partial` (tested with known UX, compatibility, or hardware gaps) · `Unverified-HW` (code-tested, lacks live target hardware proof) · `Experimental`
- **Maint. Cost / Risk:** `Low` · `Med` · `High`

---

## Part 1: Backend Features

### 1.1 Transport & Connection

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| USB serial transport (`19200 8E1`, `0.8 s` timeout) + `/dev/serial/by-id` discovery & runtime normalization | S | S | S | Keep | All | Verified | Low | Med | Primary link (`gateway_connection.py`, `modbus_helpers.py`); stable symlink auto-resolution prevents `/dev/ttyACM*` drift. |
| USB auto-discovery (`manifest.json` VID `10AC` / PID `010A` + `confirm_usb`) | A | A | A | Keep | All | Verified | Low | Low | Plug-and-play Honeywell/Airios bridge detection; deduplicates with manual path via resolved unique ID. |
| RTU-over-TCP transport (`rtu_over_tcp`, default port `5020`, `5 s` timeout) | A | B | A | Keep | Power | Unverified-HW | Low | Med | Manual host/port, no TLS/auth; `HW-11` open (tested against software bridge only). |
| Modbus TCP / MBAP experimental transport (`modbus_tcp`, default port `502`, `5 s` timeout) | B | C | A | Improve | Power | Unverified-HW | Med | Med | `HW-15` open; brief read-only compare worked, later connects refused; sustained ops/writes unverified; bridge `0x0A`/`0x0B` keeps `gateway_connectivity` on. |
| Shared HA `modbus` hub link (`async_get_unit` / `async_get_temporary_unit`) | A | A | A | Keep | Admin | Verified | Low | Med | Allows coexisting integrations on one port (`port_in_use` on conflicting settings); max timeout applies globally; reconfigure drops live link. |
| `TransportPolicy` & Slave-1 `PolicyUnit` guardrails: wire rate-cap, 5 s per-unit read quarantine, 1x retry, link recycle, `41030..41098` & `56789` hard-blocks (`device/transport.py`) | S | A | A | Keep | All | Verified | High | High | Protects slow RS-485/RF bridge; Slave-1 choke point enforces strict write allowlist & `41107 == 12345` (`no_retry=True`, `ADR-12`); `HW-6`/`HW-7` post-release validation still open. |
| Group-based staggered `PollScheduler`, opt-in room diagnostic gating, Day-1 empty-gateway `20 s` heartbeat (`EMPTY_GATEWAY_LIVENESS_SECONDS`), gateway backoff (5–60 s), non-blocking background first refresh (`polling.py`) | S | A | S | Keep | All | Verified | High | Med | `HW-9` resolved; skips disabled-by-default room RF/hours entities until enabled; keeps `gateway_connectivity` live at `0` units (`ADR-12`). |
| Component/mode exception backoff & silent-unit throttling (60 s interval, 120 s / 3-failure unavailable) | A | A | A | Keep | All | Verified | Med | Med | Prevents offline units or `0x05`-refusing blocks from starving the shared bus. |
| On-demand optional read scheduler (`gateway_reads.py`: `OptionalGatewayRead` / `OnDemandReads`) | A | A | A | Keep | Power | Verified | Med | Low | Polls optional gateway telemetry & external-input registers only while `>= 1` consumer/entity is enabled, with exponential retry backoff. |
| Pure & HA-free module boundaries (`coercion.py` + 23 HA-free modules, `test_module_purity.py`) | A | S | S | Keep | Admin | Verified | Low | Low | Transitive AST guard enforces 16 pure domain modules (9 stdlib-only) and 7 HA-free I/O/clock modules with zero `homeassistant` runtime imports. |

### 1.2 Discovery & Profiles

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gateway node discovery (`43901` count + `43902..` address block, slaves `2..16`) | S | S | S | Keep | All | Verified | Low | Low | Fast 2-request discovery via bridge registers; avoids brute-force bus scanning. |
| Setup-time capability probe (`MeltemProbe`: `40002` Product ID, `40000..40001` R-code, rH/CO2/VOC plausibility) | S | A | S | Improve | All | Partial | Med | Low | `116852` (M-WRG-II) verified, `116819` (M-WRG-S) unverified on HW (`TD-10`); silent unit defaults to `plain`. |
| 7 hardware profiles (`s_plain`/`s_f`/`s_fc`, `ii_plain`/`ii_f`/`ii_fc`/`ii_fc_voc`) + dynamic entity derivation | S | B | A | Keep | All | Partial | Med | Med | Type-plate check still required; `ii_plain` verified, `s_plain`/`s_f` community-reported, `-FC`/`O/VOC-AUL` unverified (`HW-10` split AQ block). |
| Product-family mismatch guard (`confirm_profile_mismatch` across all 4 flows) | B | A | A | Keep | Standard | Partial | Low | Low | Prevents selecting `M-WRG-S` on `M-WRG-II` (or vice versa) with explicit override; `116819` unverified. |
| R-code (`app_setup_code`) identity tracking & rescan matching (`match_existing_rooms`, `identifiers.py`) | A | A | A | Keep | Standard | Verified | Med | Low | Preserves devices/entities if Modbus slave IDs shift; cleans stale identifiers on collision. |
| HA Area-aware unit naming (`resolve_unit_display_name`), gateway MAC (`41012..41014`) & late `sw_version` sync | A | A | A | Keep | All | Verified | Low | Low | Clean `{area} · {device}` disambiguation; populates device registry `connections`, `model_id`, `hw_version`, `sw_version`. |

### 1.3 Airflow & Mode Control

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Directional fans (`fan.<room>_supply_level`, `fan.<room>_extract_level`, 1 m³/h steps, restore last speed) | S | A | S | Keep | All | Verified | Med | Med | Equal → balanced, differing → unbalanced, `0/0` → off; restores speed across restarts; `HW-16` small-delta lag open; M-WRG-S `97 m³/h` scaling unverified on HW. |
| Link supply & extract air switch (`switch.<room>_link_airflow`, local HA state + `RestoreEntity`) | A | A | A | Keep | Standard | Verified | Low | Low | Couples directional sliders into single balanced write; off by default; disabling entity auto-uncouples; external actions/app still allow unbalanced. |
| Quick mode select (`select.<room>_preset_mode`: `inactive`/`low`/`medium`/`high`) | S | S | S | Keep | All | Verified | Low | Low | Live synced keypad airflows (`Tags 13..15`) shown on Room card pills; clears intensive override cleanly. |
| Operating mode & local app programs select (`select.<room>_operation_mode`: `inactive`, `interval`, `night_ventilation` on all profiles + `humidity_control`/`temperature_program`/`co2_control`/`automatic` on sensor profiles) | S | S | S | Keep | All | Verified | Low | Med | Promoted to all profiles (`ADR-10`/`ADR-11`); exits `0/0` pauses safely to synced medium airflow. |
| Intensive ventilation switch (`switch.<room>_intensive`) + stale `41123`/`41124` auto-clearing | S | S | S | Keep | All | Verified | Med | Med | Base-mode rewrite on exit + external override guard verified live (`HW-1`/`HW-13`). |
| Weekly time program switch (`switch.<room>_time_program`, `41126` sticky-latch clearing + `41106` states `0/1/2/3`) & on-device weekly schedule CRUD (`49000..49017`, `schedule.py`) | S | S | S | Keep | All | Verified | Med | Med | Household toggle + admin CRUD (up to 42 points / 6 per day), pre-mutation slot check, `DELETE + ADD` on timestamp move, auto-disarm on clear (`ADR-11`). Live-verified on `M-WRG-II` (2026-12-30). |
| Offline RF unit pairing, unbinding & EU-DST/clock helpers (`gateway_pairing.py`, `GatewayPairingRunner`) | S | S | S | Keep | Admin | Verified | Med | Med | HA-free state machine: strict live preflight, `node_created_by_session` + `asyncio.shield` rollback, 2-pass `"auto"` `M-WRG-II`→`M-WRG-S`, P2P/Broadcast, atomic unbind + `name_by_user` reset, EU-DST winter-offset sync (`ADR-12`). |
| Gateway identity (`40002..40020`), clock/NTP evaluation (`41015..41022`) & locked admin soft-reboot (`41107 = 12345`, `button.<gateway>_soft_reboot`) | S | S | S | Keep | Admin | Verified | Low | Med | Cached gateway hardware/build-date & clock/NTP diagnostics (`0 ms` export); locked disconnect/3.5 s/probe soft-reboot prevents double-reboot and `ttyACM0→ttyACM1` shifts; `56789` permanently blocked (`ADR-12`). |
| Persistent device settings (`device_settings.py`, `device_config_store.py`, `coordinator/device_config.py` — 21–33 profile-gated `EntityCategory.CONFIG` `number`/`switch` entities per unit, disabled default per `ADR-13`, + read-only `Tag 33`) | S | S | S | Keep | Admin | Verified | Med | Med | Strict **33-tag** allowlist (`ALLOWED_USER_TAG_IDS`: `33`/`29`/`26`/`24`/`21` per profile incl. `keypad_enabled` & `M-WRG-II` LED on-times), read-only `Tag 33` (`READ_ONLY_DIAGNOSTIC_TAG_IDS`, Tier-2 cached), separate `DeviceConfigStore` (0 Recorder attrs), 2-tier paced sync, canonical native-unit WS save (`ADR-10`/`ADR-11`/`ADR-12`/`ADR-13`). |
| Humidity & CO2 control thresholds (6 admin-gated `number` entities, `42000..42005`, disabled default per `ADR-13`, hourly poll, `min <= max` check) | A | A | A | Keep | Admin | Unverified-HW | Low | Med | Normalized to vendor steps (`1%`/`1ppm`/`10%` sliders); interactive writes require HA admin (`Unauthorized` for non-admins; automations allowed); `CONTROL_SETTING_SETTLE_SECONDS=1.5` unmeasured. |
| External 230 V control input settings (3 admin-gated `number` entities, `42007..42009`, disabled default, on-demand hourly poll) | B | B | A | Keep | Admin | Partial | Med | Med | Configures level/on-delay/run-on only (cannot read active state); admin-only for interactive users; physical input overrides Modbus. |
| Mode codec (`41100..41106` status decode, `41120..41124`/`41126` + `41132` APPLY commit, `200+n` shortcuts, staged-register tracking) | S | S | S | Keep | All | Verified | Med | Med | Decodes and writes app programs (`3/226`, `3/231`, `2/224`), `41106` scheduler states (`0/1/2/3`), and `41126` sticky-latch clearing; `M-WRG-S` code `210` clamps cleanly to `97`. |
| `WriteController` + `OptimisticOverlay` (15 s) + `WriteConfirmations` + exact `41121` balanced readback + uncertain-flow guard | S | B | A | Keep | All | Verified | High | High | Honest mismatch tracking (`W-17`/`W-20`/`W-21`); intensive-off base-mode rewrite and `coordinator/` package split landed (`#150`, `#153`). |

### 1.4 Sensors & Derived Physics

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Measured room airflow & balance (`supply_air_flow`, `extract_air_flow`; `airflow_balance` disabled default per `ADR-13`) | S | S | S | Keep | All | Verified | Low | Low | 10 s poll (`41020..41021`), 30 s stale window; zero extra traffic for derived balance (`supply - extract`). |
| Gateway house-wide airflow totals (`gateway_supply_air_flow`, `gateway_extract_air_flow`, `gateway_airflow_delta`) | A | A | A | Keep | All | Verified | Low | Low | Enabled default; `complete`/`unknown_units` attrs (`unknown_units` unrecorded); becomes unknown if any unit is stale/offline. |
| Air temperatures (`exhaust` on all; `outdoor`, `extract`, `supply` on `-F`+; gateway `41000`/`41004` swap handled) | S | S | S | Keep | All | Partial | Low | Low | 60 s poll; `exhaust` verified on plain M-WRG-II, 4-temp layout community-confirmed; separate read group from AQ. |
| Relative humidity (`humidity_extract_air`, `humidity_supply_air` on `-F`+) | S | A | S | Keep | All | Partial | Low | Low | 60 s poll; `HW-10` split components avoid `M-WRG-S/Z-T-F` block refusal; `0..100%` plausibility check. |
| Derived moisture physics (`absolute_humidity_{extract,supply}_air` and `dehumidification_possible` disabled default per `ADR-13`) | A | A | A | Keep | Standard | Verified | Low | Low | Pure Magnus calc (`environment.py`), zero Modbus load; `dehumidification_possible` opt-in for automations. |
| Room dew point & mold-risk orientation (`dew_point_extract_air`, `mold_risk`, disabled default on `-F`+, optional cold-surface temp sensor) | A | A | A | Keep | Standard | Verified | Low | Low | Zero Modbus load; refined surface RH & dew-point margin when external surface sensor bound (redacted in diagnostics); change-gated state updates. |
| DIN 1946-6 ventilation concept & air change rate (`ventilation_concept.py`, `air_change_rate`, `gateway_din_ventilation_coverage`, disabled default) | A | A | A | Keep | Standard | Verified | Low | Low | Zero Modbus load; `FL/RL/NL/IL` living-area formula + specialist overrides, per-room & whole-house `h⁻¹`, 6 h sustained under-ventilation tracking, live options without reload. |
| CO2 & VOC sensors (`co2_extract_air` on `-FC`+, `voc_supply_air` on `O/VOC-AUL`) | A | A | A | Keep | Standard | Unverified-HW | Low | Low | Enabled default on matching profiles; plausibility-checked (`250..10000` / `0..10000` ppm); no lab `-FC`/`VOC` captures. |
| APK-only unverified AQ sensors (`co2_supply_air` `41012`, `voc_extract_air` `41008`, disabled default on `O/VOC-AUL`) | D | C | C | Remove | Power | Unverified-HW | Low | Low | Zero units ever reported values; read from merged `O/VOC-AUL` block; exempted from missing-sensor repairs; prune or verify once HW data arrives. |
| Heat recovery efficiency (`heat_recovery_efficiency` `%` + `calculation_status`, enabled default on `-F`+) | A | A | A | Keep | All | Partial | Low | Low | Clamped `0..100%`, `>= 2 °C` spread guard, explicit status (`ok`/`fans_stopped`/`temperature_spread_too_small`/`missing_readings`). |
| Derived thermal power (`heat_recovery_power`, `heat_loss_power` per room + `gateway_*` totals, all disabled default) | B | B | A | Keep | Power | Partial | Low | Low | DIN V 18599 `0.34 Wh/(m³·K)` sensible approximation; `heat_loss_power` unknown during one-sided/cross-vent; zero Modbus load. |
| Cumulative thermal energy (`heat_recovery_energy`, `heat_loss_energy` per room + `gateway_*` totals, `RestoreSensor`, disabled default) | B | B | A | Keep | Power | Partial | Med | Low | `thermal_energy.py`; trapezoidal kWh (`total_increasing`), Energy-dashboard compatible, skips outage gaps `> 180 s`, restores across restarts. |
| Unit status binary sensors (`error_status` `41016`, `frost_protection_active` `41018`, enabled default) | S | S | S | Keep | All | Verified | Low | Low | 60 s poll; `frost_protection_active` also guards `set_cross_ventilation` and room split writes. |

### 1.5 Maintenance, Self-Test & Diagnostics

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Filter status (`filter_change_due`, `days_until_filter_change`, enabled default, hourly poll) | S | A | S | Keep | All | Verified | Low | Low | Core diagnostic maintenance sensors; no known Modbus filter-reset command (`TD-17`). |
| Half-year filter check reminder, heating-season hint, auto-detected change history & Meltem reference guide (`filter_maintenance.py`, `reference_facts.py`) | S | S | S | Keep | All | Verified | Low | Low | Zero Modbus load; persists auto-detected `41027` resets (`last_filter_change`), DIN 1946-6 `<= 182 d` / custom `30–330 d` reminder (`filter_check_recommended`, enabled by default per `ADR-13`), per-unit & bulk admin ack, curated `https://shop.meltem.com/` series catalog. |
| Per-unit airflow self-test (`self_test.py`, `20 → 50 → 80 m³/h`, admin-only) | A | S | S | Keep | Admin | Verified | Med | Low | Sequential stepped flow verification (`±5`/`±12 m³/h` tolerances), frost/fault/intensive safety guards, guaranteed state restoration (including on entry unload). |
| Redacted GitHub **Report a problem** builder (`issue_report.py`, admin-only) | A | S | S | Keep | Admin | Verified | Low | Low | Zero Modbus I/O; anonymized `Unit 1..N`, versions, link quality, repair types, self-test summary, `<= 4096` chars, import-time manifest cache. |
| Operating & fan motor hours (`operating_hours` `41030`, `fan_motor_hours` `41032`, disabled default) | B | A | A | Keep | Power | Verified | Low | Low | Strictly opt-in polled (`OPTIONAL_ROOM_ENTITY_KEYS`): skipped until enabled (saving 12 req/hr on 6 units) while `software_version` (`40004`) stays hourly. |
| Room connectivity & freshness (`connectivity` enabled default, `last_successful_update` disabled default) | A | A | A | Keep | Standard | Verified | Low | Low | Stay available during outages via shared 10 s local timer; exclude bridge-local `401xx` cache hits. |
| Unit `data_health` binary sensor (disabled default per `ADR-13`, per-group health + `writes` attrs) | A | A | A | Keep | Power | Verified | Med | Low | Change-gated (0 redundant healthy recorder rows); flags stale groups, refused required groups, and 10 min write issues; attrs excluded from recorder. |
| Bridge-local per-room RF & fault diagnostics (`rf_comm_status`, `rf_last_seen_age_seconds`, `rf_signal_strength`, `device_fault`, `value_error_status`, all disabled default) | A | A | A | Keep | Admin | Verified | Med | Low | `40100..40101` polled in one 2-reg block/min for 10 min RF stale warning (`Data health`) & 30 min offline detection (`HW-14` resolved); `rf_signal_strength`/`device_fault`/`value_error_status` remain opt-in (`OPTIONAL_ROOM_ENTITY_KEYS`, saving 18 req/min on 6 units); RSSI unit provisional. |
| Static/one-shot identity sensors (`modbus_slave_id`, `app_setup_code`, `modbus_device_path`, all disabled default) | B | B | B | Keep | Admin | Verified | Low | Low | Zero periodic load (`app_setup_code` reads `40000..40001` once when enabled). |
| Gateway connectivity & 5-min rolling link quality (`gateway_connectivity` enabled default; `gateway_last_answer`, `gateway_response_time`, `gateway_success_rate` disabled default) | A | A | A | Keep | Standard | Verified | Low | Low | Zero extra Modbus load; bounded 10k-sample 5 min window; 10 s local refresh; volatile attrs unrecorded. |
| Gateway on-demand bridge telemetry (`gateway_connected_devices`, `gateway_uptime`, `gateway_utc_clock`, `gateway_clock_status`, 4x `gateway_rf_*` — all disabled default per `ADR-13`) | B | A | B | Keep | Admin | Partial | Med | Low | Cleanly on-demand (60 s poll only when enabled; `gateway_clock_status` derives from cached clock evaluation with zero extra Modbus traffic); RF load % calibration & hourly bucket rollover unverified. |
| Persisted cumulative communication counters (5 `total_increasing` sensors + admin-gated `gateway_reset_diagnostics` button + `.storage` `Store`) | B | B | B | Keep | Admin | Verified | Med | Low | Change-gated; all 6 entities disabled default; reset button blocks non-admin press/state mutation (`button.py`). |
| Config-entry diagnostics download (`diagnostics.py`, recursive secret/IPv6/R-code/sensor redaction, raw `41100..41106`, 10 s live scan) | S | S | S | Keep | Admin | Verified | Low | Low | Cycle-safe, skips live probe on unload/shutdown, includes `0 ms` cached `gateway_identity`, `gateway_clock`, per-unit `software_build_date` & `Tag 33` (`unit_diagnostics`), `self_test`, `building_physics`, `filter_maintenance`; redacts scoped IPv6 zone IDs and `surface_temperature_entities`. |
| Home Assistant System Health (`system_health.py`) | A | A | A | Keep | Admin | Verified | Low | Low | Passive on-demand summary (configured/live units, redacted last job/unit errors, stale groups); zero extra bus traffic. |

### 1.6 Services, Triggers, Conditions & Blueprints

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `meltem_ventilation.set_airflow` service | S | A | S | Keep | Standard | Verified | Med | Med | Single-commit supply+extract m³/h; full HA target + `exclude` (unit/fan/gateway/area/floor/label); pre-validates profile maxes; reports partial failure. |
| `meltem_ventilation.set_cross_ventilation` service | A | A | S | Keep | Standard | Verified | Low | Med | Disjoint supply/extract device groups, optional mass-flow balancing (`balance_airflow`), frost-protection pre-check; UI blocks offline participating units before dispatch. |
| `meltem_ventilation.export_dashboard_config` response-only service (admin-only) | B | A | A | Keep | Admin | Verified | Low | Low | `SupportsResponse.ONLY`, zero Modbus I/O; exports full dashboard or single view (`yaml`/`json`, `en`/`de`); `view: room` exports with `subview: false`. |
| `meltem_ventilation.run_self_test` & `meltem_ventilation.cancel_self_test` services (admin-only) | A | S | S | Keep | Admin | Verified | Low | Low | `run_self_test` (`SupportsResponse.OPTIONAL`) runs sequential `20 → 50 → 80 m³/h` airflow checks with safety guards and state restoration; `cancel_self_test` cancels cooperatively with guaranteed restore. |
| `meltem_ventilation.acknowledge_filter_check` service (admin-only) | A | S | S | Keep | Admin | Verified | Low | Low | Zero Modbus I/O; acknowledges intermediate filter check reminder until next reset. |
| Gateway management services (`sync_gateway_time_settings`, `reboot_gateway`) | S | S | S | Keep | Admin | Verified | Low | Med | Admin-only EU-DST/timezone sync (`41021`/`41022`) and locked non-destructive soft-reboot (`41107 = 12345`); `56789` factory reset permanently blocked (`ADR-12`). |
| Device settings & weekly schedule services (`sync_device_settings`, `copy_device_settings`, `get_schedule`, `set_schedule_point`, `delete_schedule_point`, `clear_schedule`, `copy_schedule`) | S | S | S | Keep | Admin | Verified | Med | Low | 7 services (`get_schedule` `SupportsResponse.ONLY`; 6 action services `OPTIONAL`, admin-only); bus-safe lock yielding, diff/skip copy, pre-mutation slot verification, auto-disarm on clear. |
| Filter triggers & conditions (`filter_change_due`, `filter_check_recommended` in `automation.py`, `trigger.py`, `condition.py`) | A | A | A | Keep | Standard | Verified | Low | Low | Purpose-specific automation blocks (`behavior` + `for`), strict enabled-entity & canonical-ID registry filtering, non-vacuous `behavior='all'` condition. |
| 4 ready-to-import automation blueprints (`blueprints/automation/meltem_ventilation/`) | S | S | S | Keep | All | Verified | Low | Low | `bathroom_humidity_boost`, `window_open_pause`, `away_mode`, `maintenance_and_fault_notifications`; validated by `test_blueprints.py`, bundled in release ZIPs, syncable via `deploy_ha.py --blueprints`. |

### 1.7 Config, Options & Repairs

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Initial config flow (`user` / `confirm_usb` → `empty_gateway` or `profiles` → optional `confirm_profile_mismatch`, `single_config_entry: true`) | S | S | S | Keep | All | Verified | Med | Low | Supports Day-1 `0`-unit empty gateways directly (both USB discovery & manual) plus existing-unit discovery, serial port picker, R-code hints, and sensor probe defaults (`ADR-12`). |
| Reconfigure flow (`async_step_reconfigure`: change serial / RTU-over-TCP / MBAP) | A | A | A | Keep | Admin | Partial | Med | Med | Preserves devices/entities; validates replacement first; network swap unverified on HW. |
| Unit config subentries & `MeltemUnitSubentryFlow` (`Pair new ventilation unit` / `Add already paired unit` / `Change profile`) | S | S | S | Keep | All | Verified | Med | Low | Hub + subentry architecture; native `async_show_progress` + `async_remove()` cancellation for local RF pairing, existing-unit adoption, and per-unit profile edits (`ADR-12`). |
| Live Options: `edit_request_rate` (`0.5..10` req/s), `dashboard_settings`, `building_physics` (`dwelling_concept` + `room_physics`), `maintenance_settings` | S | S | S | Keep | All | Verified | Low | Low | All 4 runtime option paths apply live in place without reloading the gateway link or interrupting polling. |
| Options: `rescan_units` (`rescan_units` → `profiles` → `confirm_profile_mismatch` / `confirm_remove`) | A | B | A | Simplify | Admin | Verified | High | Med | Safe default keeps missing units; reuses live coordinator lock; shares profile plumbing via `flow_helpers.py`. |
| Unconfigured units hourly check & interactive repair (`new_units.py`, `NewUnitsRepairFlow`) | A | S | S | Keep | All | Verified | Med | Low | 5 min startup delay + hourly check (2 small reads); 1-click repair probes & adds all new units; preserves ignore state across reloads. |
| Missing profile sensors detection & interactive repair (`missing_sensors.py`, `MissingSensorRepairFlow`) | A | A | A | Simplify | Standard | Verified | High | Low | Catches wrong profile after 3 placeholder reads and groups per unit; legacy multi-entry guards could be trimmed in future cleanup. |
| Config entry migrations (`migration.py`: v1.1 → v1.4 → v2.1 subentries → v2.2 key rename + tuple downgrade guard) | A | S | A | Keep | All | Verified | Low | Med | Preserves entity/device/history across major versions; tuple `(version, minor_version)` downgrade guard added in Wave 1. |
| Backend i18n & icon maps (`strings.json`, `translations/{en,de}`, `locale/{en,de}`, `i18n.py`, `icons.json`) | S | S | S | Keep | All | Verified | Med | Low | Focused EN/DE parity (8 unused community locales removed) + state-aware icons; `sync_translations.py` enforces Hassfest & placeholder parity. |

---

## Part 2: Frontend & Dashboard Features

### 2.1 Sidebar Panel, Lovelace Strategies & Card Registration

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Auto-registered Sidebar Panel (`/meltem-ventilation`, `mdi:fan`, `panel.py`) | S | S | S | Keep | All | Verified | Med | Low | `MeltemLovelaceDashboard` (`MODE_YAML`, `require_admin=False`); icon separated from filter UI; foreign-owner guard, rollback on error, stop-cleanup of all 4 listeners & `call_soon` handles. |
| Live Registry Auto-Sync (`register_entity_registry_sync`) | A | S | S | Keep | All | Verified | Low | Low | Coalesces entity (`disabled_by`/`name`/`entity_id`), device, and area updates; pushes `config` WS event + Lovelace reload. |
| Static Asset Serving & Code-Split Lazy Wrappers (`panel.py`, `lazy_wrappers.ts`) | S | A | S | Improve | All | Partial | Med | Med | 11.2 KB Lit-free entry (`?v=<ver>-<sha8>`, no-cache) + immutable `/chunks/*` for all 12 cards; forwards `data-mv-embedded`; localized error card w/ 15 s retry cooldown. Check HA `2027.1` (`TD-12`). |
| Dashboard Strategy (`ll-strategy-dashboard-meltem-ventilation`) | S | A | S | Keep | All | Verified | Low | Low | Powers sidebar + custom embeds; per-browser `hass.locale.language`; localized fallback views & bounds guards. |
| View Strategy (`ll-strategy-view-meltem-ventilation`) | A | A | A | Keep | Power | Verified | Low | Low | Embeds 1 of 6 views (`overview`, `cross-ventilation`, `climate`, `maintenance`, `settings` / `device-config`, `room`); standalone `view: room` / `settings` emit `subview: false`. |
| Section Strategy (`ll-strategy-section-meltem-ventilation`, 12 sections) | C | C | B | Simplify | Power | Verified | Low | Low | All 12 section keys wrap 1 custom card in `_grid_section`; YAML-only and largely redundant with visual Card Picker. |
| Visual Card Picker & Editor Forms (`meta.ts`, 735 LOC) | S | B | A | Improve | Standard | Verified | Med | Low | Meltem fan-device picker (excludes gateway), `preview: true`, `getGridOptions`; still hardcodes EN/DE strings outside `locale/*.json`. |

### 2.2 Generated Dashboard Views (`frontend/dashboard.py`)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Overview — single-unit direct cockpit (`1` unit) | S | S | S | Keep | All | Verified | Low | Low | Renders focused 2-col live/telemetry cockpit (`[Room \| HRV]` above `History`, or `[Room \| History]` on plain units) with direct room-settings shortcut into **Settings**. |
| Overview — multi-unit house + room grid (`>= 2` units, auto `tile` at `>= 7`) | S | S | S | Keep | All | Verified | Low | Low | Full-span `house-control-card` + balanced room grid (2×2 at 4 units, 3-col for 3 or `>= 5` units); concise 360 px tab labels (`Overview` / `Climate` / `System`). |
| Climate tab (`climate`, `>= 2` units; `History` fallback on plain setups) | S | S | S | Keep | Standard | Verified | Low | Low | Full-width chart + Climate Matrix from `>= 2` climate units + HRV grid capped at `<= 3` climate units (omits HRV wall at `>= 4` where matrix drills into room views). |
| System tab (`maintenance`) | S | S | S | Keep | All | Verified | Low | Low | 2-col desktop (`filters` + `system_health`) with 24 h native HA `logbook` full-width underneath so Filters and System Health stay ahead on mobile. |
| Settings tab (`settings`, `device-config` alias) | S | S | S | Keep | All / Admin | Verified | Low | Low | 4th top-level tab (`mdi:cog-outline`): full-width split-pane `meltem-integration-settings-card` (`layout: "workspace"`) unifying Integration & Dashboard options, Device overview, and auto-collapsing per-room flat device-settings/schedule subpages (`ADR-6`). |
| Cross-ventilation subview (`cross-ventilation`, `>= 2` units) | A | S | S | Keep | Standard | Verified | Low | Low | `back_path: overview`; pairs studio + chart (`default_house_temp_mode: "rooms"` on climate setups, `scope: "house"` airflow on plain setups). |
| Room detail subviews (`room-<slug>`, per unit when `>= 2`, all profiles) | S | S | S | Keep | All | Verified | Low | Low | Collision-safe slugs; focused live/telemetry layout (`Room → HRV → History`) with direct gear shortcut to that room in **Settings** across all profiles. |
| Empty / unconfigured state fallback | A | A | A | Keep | All | Verified | Low | Low | Localized Markdown card pointing to Integration setup when no coordinator/units exist. |

### 2.3 Custom Cards (12 Cards — Post-App Parity, M3 & Settings Workspace)

#### `custom:meltem-room-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Coupled & split M3 native-`m³/h` sliders + atomic `set_airflow` | S | S | S | Keep | All | Verified | High | Med | Borderless M3 track, inside-track indicator, floating drag preview, labeled **Linked** / **Split** chip, frost-protection guard on split writes. |
| Clean header (Power button & WAAPI fan badge; offline/initializing chip only when unavailable) | S | S | S | Keep | All | Verified | Low | Low | Keeps long room names untruncated in 3-column grids; single-signal offline/initializing status chip appears only when unavailable. |
| Unified quick-mode / operating-mode / weekly-schedule dropdown + one-tap Intensive button | S | S | S | Keep | All | Verified | Med | Low | Single-row toolbar combining `Low`/`Medium`/`High` presets (with live synced `m³/h`), operating modes/programs, and the weekly-schedule toggle (`menuitemcheckbox`, passive calendar badge when active) beside a one-tap `Intensive` toggle; inline `Balance ({value})` sits in the hero row for uniform card heights. |
| Inline write confirmation, retry feedback, dew point, mold risk & room ACH | S | S | S | Keep | All | Verified | Med | Low | Zero-shift confirmation/retry, measured-divergence readout across layouts, inline touch/keyboard dew point (`DP`/`TP`), non-color mold-risk badges, and room `h⁻¹` chip when volume configured. |
| 3 layouts (`full`/`compact`/`tile`) & KPI modes (`all`/`overview`/`air_quality`/`none`) | A | A | A | Keep | All | Verified | High | Low | `tile` defaults to 6 section cols (2-up next to native HA tiles); legacy `show_kpis` retained for backwards compatibility. |

#### `custom:meltem-house-control-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 2-zone command bar, architectural `house_flow` graphic, header telemetry & alerts | S | S | S | Keep | All | Verified | Med | Low | Smooth WAAPI streamlines (off-screen paused), outdoor temp + filter-soon chips (linking to **System**), collapsible alerts, optional thermal chips. |
| Consolidated 5-pill action row (`Preset ▾`, `Intensive`, `Cross-ventilation ▾`, `Custom ▾`, `All off`) | S | S | S | Keep | All | Verified | Med | Low | `Preset ▾` skips units already in mode; partial `Intensive` offers safe 2-way **Start remaining / Stop active** confirm; `Custom ▾` constrained (`<= 480 px`) with coupled/split sliders, imbalance warning & `0/0` guard; `All off` inline confirmed. |
| Collapsible **DIN 1946-6 ventilation concept** disclosure | A | S | S | Keep | Standard | Verified | Low | Low | Shown only when configured; reached level badge, 4-segment `FL \| RL \| NL \| IL` progress bar, targets, whole-house & room `h⁻¹` chips, sustained under-ventilation hint, orientation disclaimer. |

#### `custom:meltem-cross-ventilation-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3-way room role matrix (`Supply`/`Unchanged`/`Extract`) & offline/frost guards | S | S | S | Keep | Standard | Verified | Med | Low | Offline & frost-protected units disable toggles and block start cleanly before dispatching Modbus writes. |
| Target airflow, soft capacity limit, `Auto-balance`, `Swap`, `house_flow` preview & smart suggestions | S | S | S | Keep | Standard | Verified | Med | Low | Exact TS port of Python `_distribute_airflow`; fireplace imbalance warning when auto-balance is off; read-only summer cooling / air-quality draft suggestions. |
| YAML scene `presets` & backend-synced favorites (`cross_vent_favorites_store.py`, max 5) | A | S | S | Keep | Standard | Verified | Low | Low | Persisted per config entry in Home Assistant storage (synced across devices via 2 public active-user WS commands) with inline delete confirmation and clamped flow; YAML `presets` remain supported alongside. |
| Tier-1 active banner & Return to balanced / Sensor control | S | S | S | Keep | Standard | Verified | Low | Low | Return controls live inside active banner (hidden when idle) with automatic draft reset and shared `ConfirmActionController`. |

#### `custom:meltem-heat-recovery-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4-airstream heat-exchanger SVG schematic + central HRV badge, `ΔT`, dehum & opt-in thermal KPIs | A | S | S | Keep | Standard | Verified | Med | Low | Streamlined M3 schematic (`<= 440 px` container reflow), WAAPI flow animation, direct `calculation_status` tooltip, standby/`ΔT < 2 °C` cues, room link & chart-sync. |

#### `custom:meltem-climate-chart-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Dual Recorder (`6h`/`24h`) & Statistics (`7d`/`30d`/`365d`) borderless M3 SVG plot engine | S | S | S | Keep | All | Verified | High | Med | Peak-preserving downsampling, `step-after` airflow plateaus + `6h`/`24h` status bands, time-weighted mean, DIN `FL`/`NL` reference lines, min–max bands, external outdoor temp fallback, outage gaps, live-tail stitching; tonal legend chips without divider. |
| 7 capability-gated metric tabs, whole-house `Summary ↔ Rooms` comparison & WCAG 2.2 AA scrubbing | S | S | S | Keep | All | Verified | High | Low | `Airflow`, `Temps`/`Exhaust`, `CO₂`, `VOC`, `Humidity` (`% RH`/`g/m³`), `HRV`, opt-in `Thermal`; 8-color palette + dashes; shared `RovingTabController` & RTL support. |

#### `custom:meltem-climate-matrix-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Live multi-room climate comparison table (dynamic capability columns) | S | S | S | Keep | Standard | Verified | Low | Low | Shown from `>= 2` climate units; suppresses normal `Manual` pill; inline dew point `DP`/`TP`, mold-risk indicators, dehumidification tooltip, room/`more-info` drill-down. |

#### `custom:meltem-unit-settings-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Flat hairline 6-section persistent device-settings editor (all profiles) | S | S | S | Keep | Admin | Verified | Med | Med | Zero box-in-box nesting (unmounts collapsed bodies), `<mv-airflow-slider>` + fine nudges, **Unit keypad** lock (`keypad_enabled`), dynamic **Standby, acoustics & LEDs** (`M-WRG-II` LED on-times w/ `0/10/30/180 s` chips), `0.5 °C` decimal steppers, preserved SVG curves, dirty-only validation, canonical native-unit `set_unit_settings` WS save, sequential per-target Copy w/ Cancel, `sync_selected_unit` sibling guard. |
| Strictly opt-in 230 V External Input section | B | A | A | Keep | Admin | Verified | Low | Low | Shown only once enabled on the unit device page. |

#### `custom:meltem-schedule-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Unified 7-day 24 h weekly schedule timeline & CRUD editor (all profiles) | S | S | S | Keep | All / Admin | Verified | Med | Low | Server-TZ today pre-selected, diagonal carry-over hatching + Forced Colors, roving `tablist`/`tabpanel`, household `switch.time_program` toggle, admin Add/Edit/Delete/Clear/Copy w/ `<mv-airflow-slider>` & `expected_*` guard, `sync_selected_unit` sibling coordination. |

#### `custom:meltem-integration-settings-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Split-pane Settings workspace (`layout: "workspace"`) & standalone compact disclosures (`layout: "compact"`) | S | S | S | Keep | All / Admin | Verified | Med | Low | Unifies shared-validator Integration & Dashboard options (room sorting, DIN 1946-6 & external outdoor sensor, filter reminders, admin **Gateway management & unit pairing** with `+ Pair unit` / `+ Pair first unit` Day-1 onboarding, `Sync timezone`, confirmed `Reboot gateway…`, collapsible **Paired ventilation units** unbind list, reload holdover, request throttling, and project support footer) with Device overview and auto-collapsing per-room subpages (`Keypad & intensive`, `App programs`, `Cross-ventilation`, `Standby & LEDs`, `Sensor curves`, `External 230 V input`, `Weekly schedule`, plus room `⋮` menu confirmed **Unbind from gateway…**). |

#### `custom:meltem-device-config-hub-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Whole-house settings & schedule comparison table + room-to-room copy | S | S | S | Keep | Admin | Verified | Low | Low | Clean calm comparison table (stacked unit cards `< 580 px`), atomic two-phase `DEVICE_CONFIG_SELECT_UNIT_EVENT` room selection w/ dirty-draft prompt, sequential per-target `Copy settings` popout w/ Cancel. |

#### `custom:meltem-filter-maintenance-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Urgency-sorted filter life bars (`100%` fresh → `0%` due), DIN 1946-6 check strip, bulk ack, auto history & Meltem shop guide | S | S | S | Keep | All | Verified | Low | Low | Remaining filter-life bar polarity (`100%` fresh → `0%` due), hides uniform profile badges, per-unit **Mark checked** & bulk **Mark all checked** admin actions, autumn pre-heating-season tip, expandable change history (`>= 2` changes), tabbed series-aware Meltem filter guide (`https://shop.meltem.com/`). |

#### `custom:meltem-system-health-card`

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gateway link telemetry, hardware/clock chips, auto-expanded per-unit health matrix, Unit self-test, Reset & on-demand **Report a problem** preview | S | S | S | Keep | Admin | Verified | Med | Low | Read-only diagnostics cockpit: gateway HW subtitle + Clock/NTP chip, urgency-sorted auto-expanded per-unit read/write health, empty-gateway link to Settings, Unit self-test, Reset counters, and on-demand anonymized **Report a problem** preview/copy panel (`ADR-12`). |

### 2.4 Shared UI Primitives, Components & Controllers

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `<mv-airflow-slider>` (`components/airflow_slider.ts`) | S | S | S | Keep | All | Verified | High | Med | Borderless M3 recessed track, inside-track indicator, pointer-event iOS Safari track tapping, floating drag preview, commit-on-release, `softMax`, auto hatch, RTL, WCAG 2.2 AA targets. |
| `<mv-pairing-dialog>` (`components/pairing_dialog.ts`, lazy code-split chunk) | S | S | S | Keep | Admin | Verified | Med | Low | Native Shadow-DOM `<dialog>` on shared 3-zone sticky shell (`styles/dialog.ts`, `showModal()`, `dialog[open]`, `overscroll-behavior: contain`) 4-step offline RF pairing wizard (`Identify` → `Power cycle` → `Pairing` → `Save unit` / `Undo`), multi-tab rehydration, `320 px` stepper, RTL `dir="ltr"` code input (`ADR-12`). |
| `<mv-tooltip>` (`components/tooltip.ts`) | S | S | S | Keep | All | Verified | Med | Low | Native **Top-Layer Popover API** (`popover="manual"`) with single-active coordination, `preventDefault()` on `Escape`, `happy-dom` fallback, rich-slot mode, WCAG 1.4.13 hover bridge, `>= 24×24 px` hitbox, capture-phase scroll dismiss, RTL-first `visualViewport` clamping. |
| Design System 2.0 Tokens & Shared Chrome (`styles/`, `chrome.ts`, `shared.ts`, `toast.ts`, `errors.ts`) | S | S | S | Keep | All | Verified | High | Med | Tree-shakeable `/* @__PURE__ */` split (`tokens-core.ts`, `menu.ts`, `disclosure.ts`, `forms.ts`, `dialog.ts`, `card_patterns.ts`), opaque `--mv-surface-overlay`, HCM `forced-color-adjust: none`, `rem` breakpoints, semantic `<h2>` landmarks, localized error helpers, and hardened toast notifications. |
| Shared ReactiveControllers (`controllers/`) | A | S | S | Keep | All | Verified | Low | Low | `AnimationVisibility`, `BulkCopy`, `CardWidth`, `ConfirmAction`, `DeviceConfigUnitSync`, `Escape`, `FlowAnimation`, `Interval`, `OutsidePointer`, `RovingTab`, `WidgetData`. |

### 2.5 Real-Time Subscriptions, WebSocket API, Codegen & i18n

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Declarative WS Command Layer (`ws_api.py`, 43 commands) & In-Memory Builders (`widgets*.py`, `widgets_config.py`) | S | S | S | Keep | All | Verified | Med | Med | 21 strictly read-only commands (zero Modbus I/O: 1 dashboard config + 10 queries + 10 push subscriptions) + 2 public active-user cross-ventilation favorite commands + 20 admin-only commands (2 integration-settings read/sub + 18 mutations); fail-closed per-push `is_admin` evaluation; `test_security_surface.py`. |
| `FrontendBroker` Coalesced Push Subscriptions (`subscriptions.py`) | S | S | S | Keep | All | Verified | Low | Low | Cross-tab shared streams, 50 ms debounce, fine-grained `FrontendUpdateTopic` filtering, 64-sub/connection cap, duplicate `msg_id` teardown, `blake2b` semantic diff ignoring `server_now_utc`. |
| `WidgetDataController` (`controllers/widget_data.ts`) | S | A | S | Keep | All | Partial | Med | Med | `subscribeMessage` primary + `callWS` watch-key fallback + clock offset sync + race/boundary guards; HA `2027.1` `set hass()` check in `TD-12`. |
| Python → TS WS Type Codegen (`schemas.py` → `ws_types.ts`) | S | S | S | Keep | All | Verified | Low | Low | Stdlib AST parser (`tools/generate_ws_types.py`), zero HA runtime import, CI-verified contract parity. |
| Unified i18n Pipeline (`locale/*.json` → `i18n.py` & per-card `generated/i18n/*.ts`) + `shared/format.ts` | S | A | S | Improve | All | Verified | Med | Low | Per-chunk string splitting + DIN 5008 / HA unit formatting. Remaining gap: `meta.ts`, `lazy_wrappers.ts`, and `errors.ts` still carry inline EN/DE strings. |

---

## Top Open Priorities

| Rank | Stack | Priority & Tracking ID | Verified Context & Impact |
| --- | --- | --- | --- |
| **1** | **HA Core / Frontend** | **Home Assistant `2027.1` compatibility review (`TD-12`)** | Proactively monitored by `.github/workflows/ha-compat.yml`; verify `set hass()` state model, `ha-skeleton-overlay`, and API deprecations once `2027.1` ships. |
| **2** | **Config / Options Flow** | **Native HA Options Flow for gateway RF unbinding (`TD-48`)** | Exposes confirmed gateway RF unit unbinding natively for dashboard-free setups (all other 6 gateway workflows already work natively). |
| **3** | **Protocol / Diagnostics** | **Remaining Airios `BRDG-02EM23` telemetry (`IDEAS.md #39`)** | `51xxx` register-status shadow words, per-peer RF stats (`40120..40131`), unit fault history (`40300..40307`), and `0x0014` accessory-intercept binding (`#38`, `#40`, and identity/clock/DST/Tag-33 parts of `#39` shipped in `ADR-12`). |
| **4** | **Backend** | **Verify/prune unverified APK-only AQ sensors & measure startup timings (`TD-05`, `TD-10`, `TD-17`)** | Evaluate removing never-observed `co2_supply_air` (`41012`) & `voc_extract_air` (`41008`) until `-FC`/`O/VOC-AUL` hardware proof arrives; verify `116819` `PRODUCT_ID` on `M-WRG-S`; collect user startup numbers (`TD-05`). |
| **5** | **Frontend** | **Compile remaining inline bilingual strings & simplify redundant Section Strategy (`meta.ts`, `lazy_wrappers.ts`, `dashboard.py`)** | Moves remaining inline EN/DE strings in `meta.ts` / `lazy_wrappers.ts` / `errors.ts` into `locale/*.json` and evaluates simplifying the YAML-only 11-key Section Strategy. |
