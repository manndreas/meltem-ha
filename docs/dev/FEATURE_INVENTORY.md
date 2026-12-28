# Low-Level Feature Inventory (`TD-08`)

**Review date:** 2026-12-28

**Scope:** Complete `meltem-ha` stack — **Backend** (`custom_components/meltem_ventilation/`, 46 Python modules, ~16.6k LOC, 25 gateway + 52 per-room entity keys across 7 platforms, 3 services, 1 trigger, 1 condition, 4 flows, 2 repair types) and **Frontend & Dashboard** (`custom_components/meltem_ventilation/frontend/` + `frontend/src/`, ~41.1k LOC across Python builders, 9 lazy-loaded Lit cards, shared primitives, controllers, and styles; 7.4 KB Lit-free entrypoint + 9 card chunks 11–116 KB). Verified directly against source code and cross-checked with `TD-19` UX review findings.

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
| `TransportPolicy`: wire rate-cap, 5 s per-unit read quarantine, 1x retry, link recycle (`device/transport.py`) | S | A | A | Keep | All | Partial | High | High | 367 LOC; protects slow RS-485/RF bridge; `HW-6`/`HW-7` post-release validation still open. |
| Group-based staggered `PollScheduler`, gateway backoff (5–60 s), non-blocking background first refresh (`polling.py`) | S | B | A | Improve | All | Verified | High | Med | `HW-9` resolved; progressive startup takes ~60–70 s on 6 units with no loading indicator (`TD-05`); unconditionally polls disabled-by-default room diagnostic/hours jobs. |
| Component/mode exception backoff & silent-unit throttling (60 s interval, 120 s / 3-failure unavailable) | A | A | A | Keep | All | Verified | Med | Med | Prevents offline units or `0x05`-refusing blocks from starving the shared bus. |
| On-demand optional read scheduler (`gateway_reads.py`: `OptionalGatewayRead` / `OnDemandReads`) | A | A | A | Keep | Power | Verified | Med | Low | 374 LOC; polls optional gateway telemetry & external-input registers only while >= 1 consumer/entity is enabled, with exponential retry backoff. |

### 1.2 Discovery & Profiles

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gateway node discovery (`43901` count + `43902..` address block, slaves `2..16`) | S | S | S | Keep | All | Verified | Low | Low | Fast 2-request discovery via bridge registers; avoids brute-force bus scanning. |
| Setup-time capability probe (`MeltemProbe`: `40002` Product ID, `40000..40001` R-code, rH/CO2/VOC plausibility) | S | A | S | Improve | All | Partial | Med | Low | `116852` (M-WRG-II) verified, `116819` (M-WRG-S) unverified on HW (`TD-10`); silent unit silently defaults to `plain`. |
| 7 hardware profiles (`s_plain`/`s_f`/`s_fc`, `ii_plain`/`ii_f`/`ii_fc`/`ii_fc_voc`) + dynamic entity derivation | S | B | A | Keep | All | Partial | Med | Med | Type-plate check still required; `ii_plain` verified, `s_plain`/`s_f` community-reported, `-FC`/`O/VOC-AUL` unverified (`HW-10` split AQ block). |
| Product-family mismatch guard (`confirm_profile_mismatch` across all 4 flows) | B | A | A | Keep | Standard | Partial | Low | Low | Prevents selecting `M-WRG-S` on `M-WRG-II` (or vice versa) with explicit override; `116819` unverified. |
| R-code (`app_setup_code`) identity tracking & rescan matching (`match_existing_rooms`, `identifiers.py`) | A | A | A | Keep | Standard | Verified | Med | Low | Preserves devices/entities if Modbus slave IDs shift; cleans stale identifiers on collision. |
| HA Area-aware unit naming (`resolve_unit_display_name`), gateway MAC (`41012..41014`) & late `sw_version` sync | A | A | A | Keep | All | Verified | Low | Low | Clean `{area} · {device}` disambiguation; populates device registry `connections`, `model_id`, `hw_version`, `sw_version`. |

### 1.3 Airflow & Mode Control

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Directional fans (`fan.<room>_supply_level`, `fan.<room>_extract_level`, 1 m³/h steps, restore last speed) | S | A | S | Keep | All | Verified | Med | Med | Equal -> balanced, differing -> unbalanced, `0/0` -> off; restores speed across restarts; `HW-16` small-delta airflow lag open; M-WRG-S `97 m³/h` scaling unverified on HW. |
| Link supply & extract air switch (`switch.<room>_link_airflow`, local HA state + `RestoreEntity`) | A | B | A | Keep | Standard | Verified | Low | Low | Couples directional sliders into single balanced write; off by default; disabling entity auto-uncouples; external actions/app still allow unbalanced. |
| Quick mode select (`select.<room>_preset_mode`: `inactive`/`low`/`medium`/`high`) | S | B | A | Improve | All | Partial | Low | Med | App-configured preset airflows unreadable over Modbus; `TD-16` secondary UX defect highlights optimistic preset during active override. |
| Sensor control select (`select.<room>_operation_mode`: `inactive`/`humidity_control`/`co2_control`/`automatic`) | A | A | A | Keep | Standard | Partial | Low | Med | Profile-gated (`-F`/`-FC`/`O/VOC-AUL`); community/APK-derived subcodes (`48/80/112/144/176/208`); limited field verification (`#98`). |
| Intensive ventilation switch (`switch.<room>_intensive`) + stale `41123`/`41124` auto-clearing | S | C | S | Improve | All | Partial | Med | High | Active `TD-16` bug: any `41100..41101 = 0/0` override (external input/keypad/app) decodes as intensive and fails turn-off; needs `HW-13` (`41103..41105`). |
| Humidity & CO2 control thresholds (6 `number` entities, `42000..42005`, enabled default, hourly poll, `min <= max` check) | A | A | A | Keep | Standard | Unverified-HW | Low | Med | Normalized to vendor steps (`1%`/`1ppm`/`10%`); `CONTROL_SETTING_SETTLE_SECONDS=1.5` unmeasured (no `-F`/`-FC` lab HW). |
| External 230 V control input settings (3 `number` entities, `42007..42009`, disabled default, on-demand hourly poll) | B | B | A | Keep | Power | Partial | Med | Med | Configures level/on-delay/run-on only (cannot read active state); separate readback path in `WriteController`; physical input overrides Modbus. |
| Mode codec (`41100..41102` status decode, `41120..41124` + `41132` APPLY commit, `200+n` shortcuts, staged-register tracking) | S | B | S | Improve | All | Partial | Med | High | `HW-4` read-only map; `HW-3` (`200+n` heuristic) parked; `HW-8` staged-register warning log-only; app programs (`3/226`, `3/231`, `2/224`) & time program (`41106`) undecoded (`TD-11`). |
| `WriteController` + `OptimisticOverlay` (15 s) + `WriteConfirmations` + exact `41121` balanced readback + uncertain-flow guard | S | B | A | Simplify | All | Verified | High | High | ~1,560 LOC across 3 modules (`write_controller.py`, `write_confirmation.py`, `overlay.py`); honest mismatch tracking (`W-17`/`W-20`/`W-21`); `set_airflow` uses `read_back=False` (`write_controller.py:553, 574, 690`). |

### 1.4 Sensors & Derived Physics

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Measured room airflow & balance (`supply_air_flow`, `extract_air_flow`, `airflow_balance`) | S | S | S | Keep | All | Verified | Low | Low | 10 s poll (`41020..41021`), 30 s stale window; zero extra traffic for derived balance (`supply - extract`). |
| Gateway house-wide airflow totals (`gateway_supply_air_flow`, `gateway_extract_air_flow`, `gateway_airflow_delta`) | A | A | A | Keep | All | Verified | Low | Low | Enabled default; `complete`/`unknown_units` attrs (`unknown_units` unrecorded); becomes unknown if any unit is stale/offline. |
| Air temperatures (`exhaust` on all; `outdoor`, `extract`, `supply` on `-F`+; gateway `41000`/`41004` swap handled) | S | S | S | Keep | All | Partial | Low | Low | 60 s poll; `exhaust` verified on plain M-WRG-II, 4-temp layout community-confirmed; separate read group from AQ. |
| Relative humidity (`humidity_extract_air`, `humidity_supply_air` on `-F`+) | S | A | S | Keep | All | Partial | Low | Low | 60 s poll; `HW-10` split components avoid `M-WRG-S/Z-T-F` block refusal; `0..100%` plausibility check. |
| Derived moisture physics (`absolute_humidity_{extract,supply}_air` disabled default; `dehumidification_possible` enabled default) | A | A | A | Keep | Standard | Verified | Low | Low | Pure Magnus calc (`environment.py`), zero Modbus load; `dehumidification_possible` directly usable in automations. |
| CO2 & VOC sensors (`co2_extract_air` on `-FC`+, `voc_supply_air` on `O/VOC-AUL`) | A | A | A | Keep | Standard | Unverified-HW | Low | Low | Enabled default on matching profiles; plausibility-checked (`250..10000` / `0..10000` ppm); no lab `-FC`/`VOC` captures. |
| APK-only unverified AQ sensors (`co2_supply_air` `41012`, `voc_extract_air` `41008`, disabled default on `O/VOC-AUL`) | D | C | C | Remove | Power | Unverified-HW | Low | Low | Zero units ever reported values; read from merged `O/VOC-AUL` block; exempted from missing-sensor repairs; pure spec bloat until HW proof. |
| Heat recovery efficiency (`heat_recovery_efficiency` `%` + `calculation_status`, enabled default on `-F`+) | A | A | A | Keep | All | Partial | Low | Low | Clamped `0..100%`, `>= 2 °C` spread guard, explicit status (`ok`/`fans_stopped`/`temperature_spread_too_small`/`missing_readings`). |
| Derived thermal power (`heat_recovery_power`, `heat_loss_power` per room + `gateway_*` totals, all disabled default) | B | B | A | Keep | Power | Partial | Low | Low | DIN V 18599 `0.34 Wh/(m³·K)` sensible approximation; `heat_loss_power` unknown during one-sided/cross-vent; zero Modbus load. |
| Cumulative thermal energy (`heat_recovery_energy`, `heat_loss_energy` per room + `gateway_*` totals, `RestoreSensor`, disabled default) | B | B | A | Keep | Power | Partial | Med | Low | `thermal_energy.py` (283 LOC); trapezoidal kWh (`total_increasing`), Energy-dashboard compatible, skips outage gaps > 180 s, restores across restarts. |
| Unit status binary sensors (`error_status` `41016`, `frost_protection_active` `41018`, enabled default) | S | S | S | Keep | All | Verified | Low | Low | 60 s poll; `frost_protection_active` also guards `set_cross_ventilation`. |

### 1.5 Maintenance & Diagnostics

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Filter status (`filter_change_due`, `days_until_filter_change`, enabled default, hourly poll) | S | A | S | Keep | All | Verified | Low | Low | Core maintenance sensors; no known Modbus filter-reset command (`TD-17`). |
| Operating & fan motor hours (`operating_hours` `41030`, `fan_motor_hours` `41032`, disabled default) | B | B | A | Improve | Power | Verified | Low | Low | Verified in `polling.py:85-88` & `modbus_client.py:929-943`: both disabled by default (`sensor.py:424-441`) yet **polled hourly unconditionally**; move to `OnDemandReads` while keeping `software_version` separate. |
| Room connectivity & freshness (`connectivity` enabled default, `last_successful_update` disabled default) | A | A | A | Keep | Standard | Verified | Low | Low | Stay available during outages via shared 10 s local timer; exclude bridge-local `401xx` cache hits. |
| Unit `data_health` binary sensor (enabled default, per-group health + `writes` attrs) | A | B | A | Keep | Power | Verified | Med | Low | Flags stale groups, refused required groups, and 10 min write issues (`coordinator.py:1094`); attrs excluded from recorder (`_unrecorded_attributes`); 10 s local refresh. |
| Bridge-local per-room RF & fault diagnostics (`rf_comm_status`, `rf_last_seen_age_seconds`, `rf_signal_strength`, `device_fault`, `value_error_status`, all disabled default) | B | C | A | Improve | Admin | Partial | Med | Low | Verified in `polling.py:74-75`, `modbus_client.py:959-987`, `sensor.py:442-460`, `binary_sensor.py:73-93`: **all 5 disabled by default yet polled every 60 s per unit (5 req/unit/min = 30 req/min on 6 units)**; RSSI unit provisional; `HW-14` open. |
| Static/one-shot identity sensors (`modbus_slave_id`, `app_setup_code`, `modbus_device_path`, all disabled default) | B | B | B | Keep | Admin | Verified | Low | Low | Zero periodic load (`app_setup_code` reads `40000..40001` once when enabled). |
| Gateway connectivity & 5-min rolling link quality (`gateway_connectivity` enabled default; `gateway_last_answer`, `gateway_response_time`, `gateway_success_rate` disabled default) | A | A | A | Keep | Standard | Verified | Low | Low | Zero extra Modbus load; bounded 10k-sample 5 min window; 10 s local refresh. |
| Gateway on-demand bridge telemetry (`gateway_connected_devices` enabled default; `gateway_uptime`, `gateway_utc_clock`, 4x `gateway_rf_*` disabled default) | B | A | B | Simplify | Admin | Partial | Med | Low | Cleanly on-demand (60 s poll only when enabled); RF load % calibration & hourly bucket rollover unverified; `utc_clock` & 4 RF sensors are niche admin clutter. |
| Persisted cumulative communication counters (5 `total_increasing` sensors + `gateway_reset_diagnostics` button + `.storage` `Store`) | B | B | B | Simplify | Admin | Verified | Med | Low | `cumulative_diagnostics.py` (354 LOC); all 6 entities disabled default yet always persisted to disk; overlaps with 5-min rolling stats & diagnostics download. |
| Config-entry diagnostics download (`diagnostics.py`, secret/R-code redaction, raw `41100..41102`, 10 s live unit scan) | S | S | S | Keep | Admin | Verified | Low | Low | Essential for issue debugging (`TD-16`); redacts port/host/R-codes; degrades gracefully on gateway outage (`TD-25` security review pending). |
| Home Assistant System Health (`system_health.py`) | A | A | A | Keep | Admin | Verified | Low | Low | Passive on-demand summary (configured/live units, redacted last job/unit errors, stale groups); zero extra bus traffic. |

### 1.6 Services, Triggers & Conditions

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `meltem_ventilation.set_airflow` service | S | A | S | Keep | Standard | Verified | Med | Med | Single-commit supply+extract m³/h; full HA target + `exclude` (unit/fan/gateway/area/floor/label); pre-validates profile maxes; reports partial failure. |
| `meltem_ventilation.set_cross_ventilation` service | A | A | S | Keep | Standard | Verified | Low | Med | Disjoint supply/extract device groups, optional mass-flow balancing (`balance_airflow`), frost-protection pre-check; sequential writes (`services.py:357-373`) can partially fail if an offline unit is targeted. |
| `meltem_ventilation.export_dashboard_config` response-only service | B | B | A | Keep | Power | Verified | Low | Low | `SupportsResponse.ONLY`, zero Modbus I/O; exports full dashboard or single view (`yaml`/`json`, `en`/`de`); single-room export inherits `build_view_config(view="room")` `subview=True` bug (`dashboard.py:557-560`). |
| `meltem_ventilation.filter_change_due` trigger & condition (`trigger.py`, `condition.py`, `automation.py`) | B | A | B | Keep | Standard | Verified | Low | Low | 181 LOC; modern HA purpose-specific automation blocks (`behavior` + `for`), strictly filtered to enabled Meltem filter sensors; narrow single-topic scope. |

### 1.7 Config, Options & Repairs

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Initial config flow (`user` -> `profiles` -> optional `confirm_profile_mismatch`, `single_config_entry: true`) | S | A | S | Keep | All | Verified | Med | Low | Smooth gateway-backed wizard with R-code hints and sensor probe defaults. |
| Reconfigure flow (`async_step_reconfigure`: change serial / RTU-over-TCP / MBAP) | A | A | A | Keep | Admin | Partial | Med | Med | Preserves devices/entities; validates replacement first (temporarily disconnects live network/same-serial link); network swap unverified on HW. |
| Unit config subentries & `MeltemUnitSubentryFlow` (`Add unit` / `Change profile`) | S | S | S | Keep | All | Verified | Med | Low | Modern hub + subentry architecture; per-unit profile edits & single-unit addition without full rescan; auto-prunes unsupported entities on reload. |
| Options: `edit_request_rate` (`0.5..10` req/s, step `0.5`, default `4.0`) | A | A | A | Keep | Power | Verified | Low | Low | Hot-applies immediately to scheduler and transport policy without reloading the gateway link. |
| Options: `dashboard_settings` (`show_sidebar_dashboard` toggle, default `True`) | A | A | A | Keep | All | Verified | Low | Low | Hot-applies immediately to sidebar panel without touching the Modbus connection. |
| Options: `rescan_units` (`rescan_units` -> `profiles` -> `confirm_profile_mismatch` / `confirm_remove`) | A | B | A | Simplify | Admin | Verified | High | Med | Safe default keeps missing units; reuses live coordinator lock; duplicates profile/mismatch/unit plumbing across `config_flow`, `options_flow`, `subentry_flow`, `repairs`. |
| Unconfigured units hourly check & interactive repair (`new_units.py`, `NewUnitsRepairFlow`) | A | S | S | Keep | All | Verified | Med | Low | 5 min startup delay + hourly check (2 small reads); 1-click repair probes & adds all new units; preserves ignore state across reloads. |
| Missing profile sensors detection & interactive repair (`missing_sensors.py`, `MissingSensorRepairFlow`) | A | A | A | Simplify | Standard | Verified | High | Low | 422 LOC; catches wrong profile after 3 placeholder reads and groups per unit; heavy legacy per-sensor migration & multi-entry prefix guards despite `single_config_entry: true`. |
| Config entry migrations (`migration.py`: v1.1 -> v1.4 -> v2.1 subentries -> v2.2 key rename) | A | S | A | Keep | All | Verified | Low | Med | 241 LOC; seamless entity/device/history preservation across major versions; v1 steps can eventually be retired in a future major release. |
| Backend i18n & icon maps (`strings.json`, `translations/{en,de}`, `locale/{en,de}`, `i18n.py`, `icons.json`) | S | S | S | Keep | All | Verified | Med | Low | Full EN/DE parity + dynamic state icons; `strings.json` (971 LOC) repeats `slave_2..slave_16` and 4x missing-sensor fix-flow schemas. |

---

## Part 2: Frontend & Dashboard Features

### 2.1 Sidebar Panel, Lovelace Strategies & Card Registration

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Auto-registered Sidebar Panel (`/meltem-ventilation`, `panel.py`) | S | A | S | Keep | All | Verified | Med | Low | `MeltemLovelaceDashboard` (`MODE_YAML`, `require_admin=False`); foreign-owner guard + deferred unload teardown; `DASHBOARD_ICON` (`mdi:air-filter`) collides with filter UI; permission review pending (`TD-25`). |
| Live Registry Auto-Sync (`register_entity_registry_sync`) | A | S | S | Keep | All | Verified | Low | Low | Coalesces entity (`disabled_by`/`name`/`entity_id`), device, and area updates; pushes `config` WS event + Lovelace reload. |
| Static Asset Serving & Code-Split Lazy Wrappers (`panel.py`, `lazy_wrappers.ts`) | S | A | S | Improve | All | Partial | Med | Med | 7.4 KB Lit-free entry (`?v=<ver>-<sha8>`, no-cache) + immutable `/chunks/*`; localized error card w/ 15 s retry cooldown. Check `ha-skeleton-overlay` in HA `2027.1` (`TD-12`). |
| Dashboard Strategy (`ll-strategy-dashboard-meltem-ventilation`) | S | A | S | Keep | All | Verified | Low | Low | Powers sidebar + custom embeds; per-browser `hass.locale.language`; supports `title`/`entry_id`/`language`. |
| View Strategy (`ll-strategy-view-meltem-ventilation`) | B | C | A | Improve | Power | Partial | Low | Low | Embeds 1 of 5 views (`overview`, `cross-ventilation`, `climate`, `maintenance`, `room`); **verified bug:** `build_view_config(view="room")` (`dashboard.py:557-560`) forces `subview=True`, hiding standalone room views from tab bars. |
| Section Strategy (`ll-strategy-section-meltem-ventilation`, 9 sections) | C | C | B | Simplify | Power | Verified | Low | Low | All 9 section keys merely wrap 1 custom card in `_grid_section`; YAML-only and largely redundant with visual Card Picker. |
| Visual Card Picker & Editor Forms (`meta.ts`, 735 LOC) | S | B | A | Improve | Standard | Verified | Med | Low | Meltem fan-device picker (excludes gateway), `preview: true`, `getGridOptions`. Hardcodes EN/DE strings outside `locale/*.json` and exposes internal strategy flags (`room_navigation_enabled`, `chart_sync_enabled`, `compact_alerts`). |

### 2.2 Generated Dashboard Views (`frontend/dashboard.py`)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Overview — single-unit direct cockpit (`1` unit) | S | A | S | Improve | All | Verified | Low | Low | Renders 2-col room detail directly on Overview; inherits mobile stacking issue where `unit_settings` precedes `hrv` + `climate_chart`. |
| Overview — multi-unit house + room grid (`>= 2` units, auto `tile` at `>= 7`) | S | B | S | Improve | All | Partial | Low | Low | Full-span `house-control-card` + room grid. Verified defects: 3+1 orphan grid at 4 units (`dashboard.py:299`), 360 px tab overflow from forced `show_icon_and_title: True` + long labels (`dashboard.py:121`), `UX-07`–`UX-12`. |
| Climate & HRV tab (`climate`, `>= 2` units; `History` fallback on plain setups) | A | B | S | Improve | Standard | Partial | Low | Low | Verified defects: stacks Chart + Matrix + **N full `hrv-card`s** at `>= 4` climate units (`dashboard.py:350-388`), 3+1 orphan at 4 units (`432`), 50% width chart on 1-climate mixed setups (`414-430`), hides Matrix at 2–3 units. |
| Maintenance & System tab (`maintenance`) | A | B | A | Improve | All | Partial | Low | Low | 2-col desktop split (`filters` + 24 h native `logbook` left, `system_health` right). Verified defects: long title clips 360 px tabs; `logbook` shows routine `OK` events and pushes `system_health` to bottom on mobile (`dashboard.py:456-464`). |
| Cross-ventilation subview (`cross-ventilation`, `>= 2` units) | A | B | S | Improve | Standard | Partial | Low | Low | Pairs studio + chart; verified bugs: plain-only fallback uses `scope="room"` on `rooms[0]` (`dashboard.py:325-336`), chart starts in `Summary` instead of `Rooms`, missing `back_path: overview`. |
| Room detail subviews (`room-<slug>`, per unit when `>= 2`) | S | B | S | Improve | All | Partial | Low | Low | Collision-safe slugs; verified mobile defect: `_room_detail_sections()` (`dashboard.py:249-280`) stacks `unit_settings` before `hrv` + `climate_chart` while `kpi_mode="air_quality"` hides Room Temp/RH on card #1. |
| Empty / unconfigured state fallback | A | A | A | Keep | All | Verified | Low | Low | Localized Markdown card pointing to Integration setup when no coordinator/units exist. |

### 2.3 Custom Cards (9 Cards)

#### `custom:meltem-room-card` (~4,042 TS LOC · 63 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Coupled & split native-`m³/h` sliders + atomic `set_airflow` | S | B | S | Improve | All | Partial | High | Med | 3 s `_committedTarget` hold + `fan.set_percentage` fallback. Verified bugs: `_effectiveData()` (`room-card.ts:342-352`) falsely clears `intensive_active` on non-zero writes; missing `frost_protection_active` guard on split writes; `UX-08` hero shift; `UX-09` thumb travel. |
| Power button w/ `localStorage` airflow memory | S | A | A | Keep | All | Verified | Low | Low | Restores last non-zero flow per unit (default 40 m³/h); move to header top-right (`D2`) with visible `title=` restore hint. |
| Header, spinning fan icon & mode pill | A | B | A | Improve | All | Partial | Low | Low | 5 quantized speeds (`<= 2.5 Hz` WCAG safe). Verified gap: `full`/`compact` header (`room-card.ts:897-920`) has no `more-info` fallback without `navPath` (unlike `tile` at `1750-1765`); duplicate nav button; `UX-07` chip alignment. |
| Quick mode presets (`Low`/`Medium`/`High`) & Intensive override | S | C | S | Improve | All | Partial | Med | Med | Degraded by `TD-16` (base preset highlights during active override; foreign override cannot clear) and `UX-07` label alignment. |
| Capability-gated Sensor control (`Humidity`/`CO₂`/`Auto`) | S | B | A | Improve | Standard | Partial | Low | Low | Re-clicking active mode exits to manual, but `sensor_manual_hint` is hover-only and `<mv-tooltip>` is omitted in `compact` (`room-card.ts:1370-1373`); add explicit `Manual` option. |
| Inline write confirmation & measured-divergence callouts | A | B | A | Simplify | All | Partial | Med | Low | 3x divergence UI in `full`, yet `.mv-measured-note` is hidden in `compact` (`room-card.ts:1337`) while `.mv-measured-marker` has `pointer-events: none` under `<input>` (`airflow_slider.ts:214-234`); readback errors lack Retry. |
| 3 layouts (`full`/`compact`/`tile`) & KPI rows (`kpi_mode` + legacy `show_kpis`) | A | B | A | Simplify | All | Verified | High | Low | 3 templates in one 2,129-LOC class; healthy `Filter: 175 d` creates dedicated footer in `full`; deprecate legacy `show_kpis`; defer `#20` HA Tile features post-`#15`/`TD-12`. |

#### `custom:meltem-house-control-card` (~3,135 TS LOC + 743 shared `house_flow` · 52 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Header telemetry (online ratio, outdoor temp, filter-soon chip) | A | B | A | Improve | All | Partial | Low | Low | Verified gaps: `Filter: 22 d` (`house-card.ts:654-663`) is a dead click standalone & routes 1-unit to room instead of `maintenance`; `2/3 online` (`666-671`) opens `gateway_connectivity` instead of `maintenance`. |
| Architectural `house_flow` graphic, totals, capacity bars & balance gauge | A | A | S | Improve | All | Verified | Med | Low | Redesign SVG (`D8`); drop redundant capacity bars; show partial sums (`5/6`) instead of blanking all totals to `—` when 1 unit is offline (`TD-05`). |
| Whole-house quick modes (`Low`/`Medium`/`High`), `Auto` & `Intensive` | S | C | S | Improve | All | Partial | Med | High | **Verified P0 bugs:** `collectPresetModeTargets()` (`house-logic.ts:288-302`) never skips units already in that preset; partial-intensive click (`house-card.ts:1374-1375`) passes `turnOff = allOnlineActive` (`false`), turning remaining rooms **ON**; `UX-11` detached desktop label. |
| Expandable `Custom m³/h` slider drawer | A | C | A | Improve | Standard | Partial | Med | Med | `UX-12`: spans full desktop width with single coupled slider only; rebuild (`D9`/`V9`) with constrained width, coupled/split sliders, imbalance warning, and `0/0` guard. |
| `All off` inline confirmation bar | S | A | S | Keep | All | Verified | Low | Low | Safe two-step confirmation filtering offline units, `Escape` dismissal, and focus restoration. |
| Active cross-ventilation banner, studio link & favorites slot (`#16` / `V10`) | A | A | S | Improve | Standard | Verified | Low | Low | Deduplicate `Studio` vs `Cross-vent >` and flow breakdown; reserve `V10` (`Cross-vent v` menu) for 0-px-height favorite quick-launch. |
| Collapsible house alerts (`compact_alerts`) & opt-in thermal chips | A | A | A | Simplify | All | Verified | Low | Low | Merge 4 verbose thermal chips into 2 `W · kWh` chips; route `gateway_offline` alert (`widgets_overview.py:238-246`) to `maintenance`; trim internal flags from editor. |

#### `custom:meltem-cross-ventilation-card` (~4,301 TS LOC · 70 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 3-way room role matrix (`Supply`/`Unchanged`/`Extract`) & safety guards | S | B | S | Improve | Standard | Partial | Med | High | **Verified P0 bug:** `_appendOfflineIssue()` (`cross-vent-logic.ts:802-814`) sets `blocking: false` and `cross-vent-card.ts:753` leaves offline toggles enabled, allowing mid-batch failures in `services.py:357-373`. |
| Target airflow, soft capacity limit, `Auto-balance`, `Swap` & `house_flow` preview | S | A | S | Simplify | Standard | Verified | Med | Low | Exact TS port of Python `_distribute_airflow`; remove 3x duplicate balance pill in preview header & slider ticks (`D3`); add fireplace/underpressure caution when `balance_airflow: false`. |
| Smart draft-only suggestions (Summer cooling / Air-quality purge) | A | A | S | Keep | Standard | Partial | Med | Low | Read-only draft fill respecting frost/offline locks; thresholds hardcoded. |
| YAML scene `presets` vs browser-local `localStorage` favorites (max 5) | A | C | S | Merge | Standard | Partial | High | Low | Fragmented (YAML-only presets vs per-browser 409-LOC `localStorage` controller); `.mv-cv-fav-delete` (`cross-vent-card.ts:1168`) has no confirm/undo; clamp loaded flow to `_safeUnitMaxAirflow`; unify into HA `Store` (`#16` Stage 2). |
| Active banner & Return to balanced / Sensor control footer | S | B | S | Improve | Standard | Partial | Low | Med | **Verified bugs:** footer return buttons (`cross-vent-card.ts:1697-1725`) stay enabled when cross-vent is idle; `_userDirty` (`221, 459, 592`) never resets after Start/Return; Active Banner lacks return buttons for mobile. |

#### `custom:meltem-heat-recovery-card` (~1,924 TS LOC · 31 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 4-airstream heat-exchanger SVG schematic (wide + narrow `<= 420 px`) | A | B | A | Simplify | Standard | Verified | Med | Low | Verified clutter: 4 stream nodes (`hrv-card.ts:435`) + 2–4 KPI tiles (`535, 622, 661`) show 6–8 `>` chevrons; remove `>` chevrons and keep hover/focus `more-info`. |
| Central HRV % badge, `ΔT`, dehumidification & opt-in thermal KPIs | A | A | A | Simplify | Standard | Verified | Low | Low | Core `<mv-tooltip>` (`hrv-card.ts:494`, `hrv-logic.ts:207`) shows even when healthy (`status === "ok"`) — restrict tooltip to `eff === null` (incl. explicit one-sided/cross-vent copy). |
| Header unit badge, room link & chart-sync (`chart_sync_enabled`) | B | B | B | Simplify | Power | Partial | Low | Low | Use room name as primary title when tiled on Climate view; trim internal wiring flags from user editor; chart-sync silently no-ops without paired chart. |

#### `custom:meltem-climate-chart-card` (~6,645 TS LOC across 7 files · 116 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Dual Recorder (`6h`/`24h`) & Statistics (`7d`/`30d`) SVG plot engine | S | A | S | Improve | All | Verified | High | Med | Peak-preserving 90-bucket downsampling, `step-after` airflow plateaus, min–max bands, outage gap breaks, live-tail stitching. Largest card chunk (116 KB); `UX-10` legend divider too close to plot (`D11`). |
| 7 capability-gated metric tabs + live summaries & single-room enrichments | S | A | S | Simplify | All | Verified | High | Low | `Airflow`, `Temps` (relabel `Exhaust` on plain units), `CO₂`, `VOC`, `Humidity` (`% RH`/`g/m³`), `HRV`, opt-in `Thermal`; ΔT shading & control threshold lines. Suppress duplicate legend on single-series tabs. |
| Whole-house multi-room comparison (`Summary` <-> `Rooms`) & unit switcher | A | A | S | Improve | Standard | Verified | High | Low | 8-color palette + Summary min–max corridor naming coolest/warmest rooms; add `default_house_temp_mode: "rooms"` for cross-vent view; fold `no_temp_sensor_hint` into tooltip. |
| Interactive scrubbing (crosshair, mobile dock, keyboard) & legend toggles | A | B | S | Improve | All | Partial | High | Low | Visually distinguish clickable series toggles from passive band/threshold notes (`D11`); complete `TD-26` keyboard/SR audit; hide `unit`/`entity` editor fields when `scope: house`. |

#### `custom:meltem-climate-matrix-card` (~1,197 TS LOC · 19 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Live multi-room climate comparison table (dynamic capability columns) | A | B | S | Improve | Standard | Verified | Low | Low | Lean 19 KB card. Verified issues: includes sensorless base units with `—` rows (`widgets_climate.py:488`), repeats green `Manual` pill on normal rows (`climate-matrix-logic.ts:218`), hidden below 4 climate units (`dashboard.py:40`). Lower threshold to `>= 2`, suppress normal `Manual` pill, drop N x `hrv-card` wall at `>= 4`. |
| Row & cell drill-down (room subview / `more-info`) + dehum tooltip | A | A | A | Keep | Standard | Verified | Low | Low | Clean 2-toggle editor (`show_header`, `room_navigation_enabled`); candidate for future column sorting & chart-sync. |

#### `custom:meltem-unit-settings-card` (~3,052 TS LOC · 48 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Collapsible Humidity & CO2 curves w/ SVG plot & batched Save/Discard | A | C | S | Improve | Power | Partial | Med | Med | **Verified P0 bugs:** `_onNumberTyping()` (`unit-settings-card.ts:440-443`) hides Save bar & skips SVG update until blur; `>` `more-info` buttons on editable labels (`965-979`) bypass safe ordered batch save; error box (`1525`) sits far above Save bar (`1572`). Hide live chip on collapsed headers; shorten title when external input off. |
| Strictly opt-in 230 V External Input section | C | C | B | Simplify | Admin | Partial | Low | Low | Never auto-enables entities, but shows disabled accordion to non-admins with a "device page" hint and no link (`unit-settings-card.ts:1165, 1223-1230`). Hide for non-admins when disabled; 1-line footnote for admins. |

#### `custom:meltem-filter-maintenance-card` (~680 TS LOC · 11 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Urgency-sorted filter countdown bars, due dates & opt-in operating hours | S | B | S | Improve | All | Verified | Low | Low | Smallest, cleanest card (11 KB). Verified issues: inverted bar polarity (`usedRatio = 1 - days/365` in `filter-maintenance-logic.ts:53-61` under `"days left"` text), uniform `profile_label` repeated per row (`filter-maintenance-card.ts:289`), heavy pill on healthy rows, missing `errorFirst: true` (`368`). |

#### `custom:meltem-system-health-card` (~2,483 TS LOC · 44 KB chunk)

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Gateway & Modbus link telemetry KPIs + opt-in RF/uptime/backoff chips | A | A | A | Simplify | Admin | Verified | Med | Low | Combine `uptime` + `last_answer` in KPI grid; soften triple healthy green in header; add `errorFirst: true` (`system-health-card.ts:1470`). |
| Expandable per-unit read-group & recent-write health matrix | S | B | S | Improve | Admin | Partial | Med | Low | Verified defects: `_expandedUnits` starts empty on faults (`system-health-card.ts:285`), recent write errors label collapsed row as `Stale` (and show `OK` after 10 min while old failures remain in `recent_writes`), duplicate RF chips (`857-865` & `981-1002`), empty `"Recent commands"` block (`1113-1137`). |
| Collapsible Cumulative Diagnostics, confirmed Reset, admin & support links | B | B | B | Simplify | Admin | Verified | Low | Low | Verified clutter: disabled accordion duplicates `"Gateway & diagnostics"` button (`system-health-card.ts:1322` & `1367`); Reset button stays active even with 0 counter sensors enabled (`1303-1319`) and lacks inline error box. |

### 2.4 Shared UI Primitives, Components & Controllers

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `<mv-airflow-slider>` (`components/airflow_slider.ts`, 839 LOC) | S | B | S | Improve | All | Partial | High | Med | Drag preview / commit-on-release, 400 ms keyboard debounce (raise to ~700–800 ms), `softMax`, auto hatch, RTL. Hit by `UX-09` (thumb travel), accidental-tap tick row (`D3`), and unreachable `.mv-measured-marker` (`pointer-events: none` under `<input>`, lines `214-234`). |
| `<mv-tooltip>` (`components/tooltip.ts`, 508 LOC) | A | A | A | Keep | All | Partial | Med | Low | Shadow-DOM `aria-describedby`, hover/focus/tap-pin, `visualViewport` clamping & flip; audit in `TD-26`. |
| Design Tokens & Shared Chrome (`tokens.ts` 1,375 LOC, `chrome.ts`, `shared.ts`, `toast.ts`, `errors.ts`) | S | B | S | Improve | All | Partial | High | Med | Centralizes CSS, alerts, chips, safe SPA nav, `runSequentialUnitWrites()` (add progress callback). Hosts `UX-07` optical shift & `--mv-surface-subtle` Light-mode contrast trap (`D1`); target of `#15` & `#26`. |
| Shared ReactiveControllers (`AnimationVisibility`, `CardWidth`, `Escape`, `Interval`) | A | S | S | Keep | All | Verified | Low | Low | Small (91–159 LOC each), leak-safe; wire WAAPI `pause()`/`play()` for `D7`. |

### 2.5 Real-Time Subscriptions, WebSocket API, Codegen & i18n

| Feature | Usefulness | Usability Today | Potential | Action | Segment | Maturity | Maint. Cost | Risk | Notes |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Declarative WS Command Layer (`ws_api.py`, 17 commands) & In-Memory Builders (`widgets*.py`, ~3.1k LOC) | S | S | S | Keep | All | Verified | Med | Med | Strict in-memory reads (zero Modbus I/O), single-pass `EntryEntityIndex`, per-push `is_admin` redaction (`TD-25` review pending); provide safe generic non-admin failure hint instead of blank `write_status_detail: null`. |
| Coalesced, Digest-Deduplicated Push Subscriptions (`subscriptions.py`, 249 LOC) | S | S | S | Keep | All | Verified | Low | Low | 50 ms debounce, topic + entry/room scoping, `blake2b` semantic diff ignoring `server_now_utc`. |
| `WidgetDataController` (`controllers/widget_data.ts`, 488 LOC) | S | S | S | Keep | All | Partial | Med | Med | `subscribeMessage` primary (auto-resubscribes via HA WS) + `callWS` watch-key fallback + clock offset sync. Verify against HA `2027.1` `set hass()` model (`TD-12`). |
| Python -> TS WS Type Codegen (`schemas.py` -> `ws_types.ts`) | S | S | S | Keep | All | Verified | Low | Low | Stdlib AST parser (`tools/generate_ws_types.py`), zero HA runtime import, CI-verified contract parity. |
| Unified i18n Pipeline (`locale/*.json` -> `i18n.py` & per-card `generated/i18n/*.ts`) + `shared/format.ts` | S | A | S | Improve | All | Verified | Med | Low | Per-chunk string splitting + DIN 5008 / HA unit formatting. **Gap:** `meta.ts` (735 LOC), `lazy_wrappers.ts`, `errors.ts`, and `services.yaml` hardcode EN/DE strings outside `locale/*.json`. |

---

## Top 10 Cross-Stack Simplification & Improvement Priorities

| Rank | Stack | Priority & Initiative | Verified Evidence & Impact |
| --- | --- | --- | --- |
| **1** | **Frontend** | **Execute Material 3 / HA-Native Redesign + Verified P0 Safety Fixes (`#15`, `TD-19`, `UX-07`–`UX-12`, `TD-23`, `TD-26`)** | Fixes all 6 open UX defects plus verified P0 bugs in one coherent pass: `collectPresetModeTargets()` redundant bulk writes (`house-logic.ts:288`), partial-intensive hazard (`house-card.ts:1374`), non-blocking offline cross-vent (`cross-vent-logic.ts:802`), idle return buttons (`cross-vent-card.ts:1697`), live typing Save-bar & `more-info` bypass (`unit-settings-card.ts:440, 965`), and unified write-error + Retry UX. |
| **2** | **Backend** | **Make Disabled-by-Default Room Diagnostics & Operating Hours On-Demand (`polling.py`, `modbus_client.py`, `gateway_reads.py`)** | Verified unconditional polling of 7 disabled-by-default entities (`rf_comm_status`, `device_fault`, `value_error_status`, `rf_last_seen_age_seconds`, `rf_signal_strength` = **5 req/unit/min**, plus `operating_hours` & `fan_motor_hours` hourly). Moving them onto `OnDemandReads` cuts **~30 req/min on 6-unit systems** and speeds up startup (`TD-05`). |
| **3** | **Cross-Stack** | **Extend `ModeStatus` to `41100..41106` & Fix Override UX (`HW-13`, `TD-16`, `TD-11`)** | Zero-extra-request block read distinguishes Modbus intensive from 230 V / keypad / app overrides, fixes `TD-16` turn-off mismatch & false base-preset highlight, resolves `room-card.ts:342` `_effectiveData()` split-brain, and unlocks read-only time-program states (`TD-11`). |
| **4** | **Frontend** | **Fix Dashboard IA, Mobile Stacking & Standalone View Strategy (`dashboard.py`)** | Shortens 360 px tab labels & separates `DASHBOARD_ICON` from filters, fixes `build_view_config(view="room")` `subview=True` (`dashboard.py:557`), reorders mobile Room detail (`Room -> HRV -> Chart -> Settings`), fixes 4-unit `3+1` orphans (`299, 432`), drops N x `hrv-card` wall at `>= 4` climate units (`350-388`), lowers Matrix threshold to `>= 2`, and fixes plain-unit cross-vent chart scope (`325-336`). |
| **5** | **Cross-Stack** | **Unify Cross-Ventilation Favorites & YAML Presets in Server-Side HA `Store` + `V10` House Menu (`#16`)** | Replaces fragmented YAML-only `presets` + per-browser `localStorage` controller (409 LOC) with device-synced HA storage, surfaced with **0 px layout cost** via the `"Cross-vent v"` menu (`V10`) on `meltem-house-control-card` (with unbalanced pressure warning). |
| **6** | **Backend** | **Simplify Write / Overlay / Confirmation State Machine (`write_controller.py`, `write_confirmation.py`, `overlay.py` — ~1,560 LOC)** | Consolidates the separate external-input readback path and scattered runtime flags (`uncertain_flow`, `level_fallback`, `intensive_registers_set`, `41121` convergence) into one cohesive unit-write state machine backed by `TD-21` mock-gateway E2E tests. |
| **7** | **Frontend** | **Right-Size `meltem-room-card` (4k LOC) & `meltem-climate-chart-card` (6.6k LOC / 116 KB)** | Removes legacy `show_kpis`, strips triple airflow/divergence UI (`D3`) and duplicate single-series legends (`D11`), adds `room-card` frost-lock & explicit `Manual` sensor-control exit, and defers `#20` HA Tile features until post-`#15` & post-`TD-12`. |
| **8** | **Backend** | **Prune Unverified / Low-Value Diagnostic Surface (`const.py`, `sensor.py`, `cumulative_diagnostics.py`)** | Removes never-observed APK-only `co2_supply_air` (`41012`) & `voc_extract_air` (`41008`) until hardware proof; trims or folds low-usage persisted cumulative counters / niche gateway RF & UTC sensors to reduce entity, storage, and translation bloat. |
| **9** | **Frontend** | **Eliminate Bilingual String, Editor-Knob & Strategy Fragmentation (`meta.ts`, `lazy_wrappers.ts`, `dashboard.py`)** | Compiles `meta.ts` (735 LOC), `lazy_wrappers.ts`, and `errors.ts` strings from `locale/*.json`; hides dashboard-internal wiring flags (`room_navigation_enabled`, `chart_sync_enabled`, `compact_alerts`) from user card editors; deprecates or simplifies the redundant 9-key Section Strategy. |
| **10** | **Cross-Stack** | **Consolidate Multi-Flow Profile/Repair Plumbing & Complete Security/Compat Audits (`flow_helpers.py`, `missing_sensors.py`, `TD-12`, `TD-25`)** | Deduplicates profile/mismatch/unit creation across 4 flows, trims legacy v1/multi-entry code in `missing_sensors.py` (422 LOC), verifies HA `2027.1` frontend compatibility (`TD-12`), and completes the non-admin panel/WS permission review (`TD-25`). |
