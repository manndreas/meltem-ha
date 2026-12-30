# Implementation Plan: 100% Offline Commissioning, Gateway Management & Extra Comfort Tags

> **Status:** Carbon-reviewed (`2026-12-30`), approved for execution.
> **Scope:** Local unit pairing & unbinding (`#38`), gateway timezone/DST sync,
> NTP drift diagnostics, gateway/unit identity & build dates, read-only sensor
> capability diagnostics (`#39`), admin-only gateway soft-reboot (`#40`, with
> factory reset permanently hard-blocked), and three hardware-verified extra
> comfort tags (`19`, `122`, `132`).
> **Remove-on-ship:** Graduate architectural decisions into
> [ADRS.md](../ADRS.md) once shipped and delete this plan file per
> [plans/README.md](README.md).

---

## 1. Hardware-Verified Protocol Baseline (2026-12-30)

Verified live on a USB `M-WRG-GW` (`BRDG-02EM23`, `sw 65332`, build
`2023-10-18`, OEM `0x006B`) with six `M-WRG-II` (`ii_plain`) units on slaves
`2..7` ([live trace](../measurements/2026-12-30/offline-commissioning-live-tests.txt),
[MELTEM.md](../MELTEM.md)):

1. **Gateway identity & build date (slave `1`, read-only):**
   - `40002..40003` (`U32` LE) = `0x0001C848` (`116808`), `40004` = `65332`,
     `40005` / `41101` = `0x006B` (`107`).
   - `40009..40010` (`U32` LE date: `w0 = year`, `w1 & 0xFF = month`,
     `(w1 >> 8) & 0xFF = day`; `0xFFFFFFFF` unset) = `2023-10-18`.
   - `40011..40020` (big-endian ASCII words, truncate at **first** `\x00` byte,
     printable ASCII `0x20..0x7E`) = `"BRDG-02EM23"`.
   - Units `2..7`: `40009..40010` decoded cleanly to `2021-07-15` (`fw 2326`)
     and `2022-12-07` (`fw 2584`).
2. **Gateway clock, timezone & DST (slave `1`):**
   - `41015..41016` (`UTC_TIME`): **read-only (`0x02` on `FC 0x06` & `FC 0x10`)**
     on `BRDG-02EM23` (populated by Ethernet NTP within ~14 s of boot; reads `0`
     before NTP sync).
   - `41017..41018` (`LOCAL_TIME`): read-only, computed live as
     `UTC_TIME + 60 * TZ_OFFSET + DST_DELTA(DST_TYPE, UTC_TIME)`.
   - `41021` (`DAYLIGHT_SAVING_TYPE`, `U16` R/W via `FC 0x06`, persists in
     flash): verified `0` (off) and `4` (EU CET/CEST). Writes allowlisted
     strictly to `{0, 4}`.
   - `41022` (`TIMEZONE_OFFSET`, **signed `I16`** minutes `-720..840`, R/W via
     `FC 0x06`, persists in flash): verified `0` and `60`.
3. **Gateway pairing & unbinding engine (slave `1`):**
   - `43000..43001` (`BINDING_PRODUCT_ID`, `U32` LE) & `43002..43003`
     (`BINDING_PRODUCT_SERIAL`, `U32` LE): both `FC 0x06` and `FC 0x10` work
     live; integration writes via paced `FC 0x06` low/high words for maximum
     RS-485/RTU-over-TCP compatibility.
   - `43005` (`CREATE_NODE`, `U16` W-only `2..16`): accepts both `0x0001C874`
     (`M-WRG-II`) and `0x0001C853` (`M-WRG-S`); rejects `0` with `43900 = 201`.
     Immediately allocates an unbound virtual node (`43900 = 5`, node answers
     with `40000..40001 = 0`).
   - `43004` (`BINDING_COMMAND`, `U16` W-only): `0x00C8` (`ABORT`),
     `(slave << 8) | 0x0004` (`P2P + serial`), `(slave << 8) | 0x0003`
     (`Broadcast`).
   - `43399` (`REMOVE_NODE`, `U16` W-only): removes node immediately; safe no-op
     on non-existent slot.
   - `43900` (`ACTUAL_BINDING_STATUS`, `U16` R): live P2P re-bind of slave `2`
     finished in `1.0 s` (`43900 = 2`), `40021`/`40004` ready at `~4 s`, first
     RSSI beacon at `~43 s`, full airflow/mode/status telemetry at `~60–75 s`,
     NVM unit settings untouched, persisted in gateway flash across reboot, and
     official Meltem app continued working seamlessly.
4. **Gateway soft-reboot (slave `1`):**
   - `41107 = 12345` (`FC 0x06`): ACK in `0.02 s`, USB re-enumeration & recovery
     in `3.0 s`, `uptime` resets to `1 s`, all bound nodes and `DST`/`TZ`
     survive in flash.
   - **`56789` (`FACTORY_RESET`) is permanently hard-blocked** at transport,
     component, client, and mock layers.
   - **Never read or write `41030..41098`** on slave `1`.
5. **Extra comfort device tags (`40911` / `40901..40902` / `40949..40952` / `40954`):**
   - `Tag 19` (`keypad_enabled`, `ALL_PROFILES`): `2` = enabled, `0` = locked
     (`2 -> 0 -> 2`, `40954 = 2`).
   - `Tag 122` (`mode_led_on_time`, `II_PROFILES`, `0..180 s`, default `10`):
     `10 -> 15 -> 10`, `40954 = 2`.
   - `Tag 132` (`status_led_on_time`, `II_PROFILES`, `0..180 s`, default `10`):
     `10 -> 15 -> 10`, `40954 = 2`.
   - `Tag 33` (`available_internal_sensors`, read-only diagnostic): returned `8`
     (`0b1000`) on `ii_plain`; strictly read-only via paced Tier-2 trickle cache.

---

## 2. Architecture & Hardening Invariants

1. **Defense-in-depth slave-1 choke point (`PolicyUnit` in `device/transport.py`):**
   - Reject any slave-1 read overlapping `41030..41098`.
   - Reject any slave-1 write outside
     `{41021, 41022, 41107, 43000..43005, 43399}`, forbid `FC 0x10` overlapping
     `41107`, and require `is_strict_int(value) and value == 12345` for `41107`.
   - Dynamically introspect `vars(gateway)` in `test_security_surface.py`.
2. **Soft-reboot double-reboot & USB re-enumeration safety:**
   - Send `41107 = 12345` with `no_retry=True` (preventing `TransportPolicy`
     5 s write-retry from rebooting twice if USB drops before the echo drains).
   - Hold `coordinator._gateway_lock` across: send `41107 = 12345`
     (`no_retry=True`) → immediate `await client.async_disconnect_gateway()`
     (closes serial FD / TCP socket before 3 s USB reset to prevent Linux
     `ttyACM0 -> ttyACM1` shifts) → interruptible `3.5 s` wait → bounded
     readiness probe (`<= 5 × 1.0 s`) → clear component/mode backoffs & staged
     registers → refresh gateway clock/uptime.
3. **EU DST summer double-offset & signed timezone offset (`41021`/`41022`):**
   - Model `41022` with `WritableSignedRegister` (`-720..840`).
   - Test `ZoneInfo(tz_name)` against March/October last-Sunday `01:00 UTC` EU
     transitions:
     - Verified EU DST zone → `dst_type = 4`,
       `tz_offset = winter_standard_offset_minutes` (`+60` year-round for
       `Europe/Berlin`, preventing `UTC+3` summer double-offset).
     - Fixed-offset / no-DST zone → `dst_type = 0`,
       `tz_offset = current_utcoffset_minutes`.
     - Non-EU DST zone (`America/New_York`, `Australia/Sydney`) →
       `dst_type = 0`, `tz_offset = current_effective_utcoffset_minutes` (exact
       immediately; UI flags drift after seasonal DST shifts).
   - Dedicated `GatewayClockStatus` (`41015..41022` 8-word read) maps
     `UTC = 0 / 0xFFFFFFFF` cleanly to `utc_timestamp = None` ("No NTP") instead
     of raising `ModbusProtocolError`.
4. **Empty gateway (`len(rooms) == 0`) liveness & full UX continuity:**
   - Run a lightweight `20.0 s` `43901` liveness poll when `not coordinator.rooms`
     (and pairing is idle) so `gateway_connectivity` (`30.0 s` timeout) never
     flaps every 60 s.
   - Route both `config_flow.py` `async_step_user` and `async_step_confirm_usb`
     to `async_step_empty_gateway`; update `options_flow.py` (`_async_rescan`
     with `0` slaves + stale subentries → `confirm_remove`; `room_physics` with
     `0` units → `no_units_configured`).
   - Fix `MeltemGatewayAggregateSensor._has_relevant_room_update()` for `0`
     rooms; mount `meltem-house-control-card` on empty-gateway Overview; give
     `FilterMaintenanceCard` a proper `<h2>` header + empty state when
     `filters.length === 0`; show `+ Pair first unit` CTA in `SystemHealthCard`.
5. **Pairing state machine, shielded rollback, `"auto"` fallback & warm-up:**
   - Live `discover_gateway_units(..., strict=True)` preflight under
     `_gateway_lock` before `CREATE_NODE`; track `node_created_by_session` so
     rollback `REMOVE_NODE` can never delete a pre-existing unit.
   - Execute rollback (`ABORT` + conditional `REMOVE_NODE` + zero
     `43000..43003`) inside `asyncio.shield(hass.async_create_task(...))`.
   - Split `"auto"` into `45 s` Pass 1 (`M-WRG-II`) + `45 s` Pass 2 (`M-WRG-S`),
     never falling back on hard errors (`102`, `103`, `105`, `200`, `201`). Poll
     `40021..40022` up to `15 s`; if Pass 1 gets `43900 == 2` +
     `40021 == 0x0001C853` (`M-WRG-S`), unbind & auto-retry Pass 2 as `M-WRG-S`
     (and if Pass 2 gets `100` because the unit exited binding mode on Pass 1,
     emit `power_cycle_retry_s` pre-locked to `m_wrg_s`).
   - Pause `DeviceConfigManager`, `SelfTestRunner`, `OnDemandReads`
     (`unit_list`), and non-`flow` polls during active pairing; exclude
     `pairing.slave` from `NewUnitIssue` while active/`awaiting_completion`.
   - Map `40100 = 0xFFFF -> None` and use short `10..60 s` backoff on
     `AcknowledgeError (0x05)` in `_read_mode_block` for smooth 60–75 s
     post-bind warm-up.
   - HA `ConfigSubentryFlow` `async_show_progress` strictly returns
     `async_show_progress_done(next_step_id=...)` on completion and overrides
     `@callback async_remove()` to cancel owned runs.
6. **Atomic unbind, slot reuse & reload holdover:**
   - Unbind removes the gateway RF node (`43399`) and its HA unit subentry
     (`async_remove_subentry`), prunes `FilterMaintenanceStore.prune_unknown_rooms()`,
     `CONF_ROOM_VOLUMES`, and `CONF_SURFACE_TEMPERATURE_ENTITIES`, and clears
     HA `DeviceRegistry._deleted_devices` `name_by_user` on `complete_unit_pairing`.
   - Suppress `async_notify_frontend_update(hass, topic="config")` inside
     `async_unload_entry` when `runtime_data.reload_scheduled` is `True`, and
     hold the last valid `SystemHealthPayload` for up to `10 s` during
     expected reloads so `<dialog>` closes cleanly with a toast instead of
     flashing `"No Meltem units configured."`.
7. **Extra comfort tags, redaction & frontend architecture:**
   - Add `"s"` to `SettingUnitKind` (`schemas.py`), `"s": "s"` to
     `_SETTING_UNIT_WIRE` (`widgets_config.py`), and
     `"s": (UnitOfTime.SECONDS, NumberDeviceClass.DURATION)` to
     `_DEVICE_SETTING_UNIT_CLASS` (`number.py`).
   - `Tag 19` (`keypad_enabled`): `write_min=0, write_max=2, read_min_raw=0,
     read_max_raw=3, raw_true=2, default=True`, semantic switch readback
     tolerance, registered in `ENTITY_DOMAIN_BY_KEY` (not `ENTITY_PROFILES`).
     `Tag 122`/`132` registered in both `ENTITY_DOMAIN_BY_KEY` and
     `ENTITY_PROFILES` (`II_PROFILES`).
   - Keep `Tag 33` in `READ_ONLY_DIAGNOSTIC_TAG_IDS = frozenset({33})` (disjoint
     from `ALLOWED_USER_TAG_IDS`), cached lazily during paced Tier-2 trickle so
     `diagnostics.py` reads it in `0 ms`.
   - Place lazy `<mv-pairing-dialog>` at
     `frontend/src/components/pairing_dialog.ts` (outside `cards/system_health/`
     for `css_parity.test.ts` + `esbuild` code-splitting). Keep pure helpers in
     `system-health-logic.ts`.
   - `parsePairingCode` / `parse_pairing_code` parity: case-insensitive, reject
     `R000000` (`serial == 0`), detect gateway QR codes (`?P...`/`BRDG-`), never
     echo raw user input in logs/errors/WS snapshots, emit `"pairing": None` for
     non-admins.
   - Reuse `_optStepper(ctx, ..., { quickChips: [0, 10, 30, 180] })` in
     `UnitSettingsCard`, keep section title dynamic (`Standby, acoustics & LEDs`
     on `M-WRG-II` vs `Standby & acoustics` on `M-WRG-S`), and keep
     `DeviceConfigHub` majority-diff signatures scoped to visible columns.
   - Use native `<dialog>` inside Shadow DOM (`dialog[open]` layout,
     `overscroll-behavior: contain`, `autofocus` on Cancel, explicit `type` on
     every button, `mv-btn-secondary is-danger`, `>= 24×24px` inputs / switches,
     100% `<ha-icon>` MDI icons, Forced Colors, Reduced Motion, RTL `dir="ltr"`
     QR input, `320px`-safe stepper, multi-tab rehydration, Step 4 Undo).

---

## 3. Waves & Work Packages (Every PR Independently CI-Green)

| Wave | WP | Scope | Parallel | Deliverables |
| --- | --- | --- | --- | --- |
| **0** | **WP-0** | Plan & Live Evidence | Single PR | This plan, sanitized 2026-12-30 traces, `MELTEM.md` update. |
| **1** | **WP-1A** | Protocol Core, Pairing Engine & Extra Tags | Parallel w/ `WP-1B` | `const.py`, `device/{components,device,transport}.py`, `gateway_pairing.py`, `device_settings.py`, `modbus_device_config.py`, `modbus_client.py`, `modbus_helpers.py`, `number.py`, `frontend/{schemas,widgets_config}.py` + `ws_types.ts`, unit tests (`>= 99.5%` branch cov). |
| **1** | **WP-1B** | Mock Gateway Emulation | Parallel w/ `WP-1A` | `tools/mock_gateway.py` (full `FC 0x10` RTU & MBAP) & `tools/_mock_model.py` (Slave-1 identity/clock `DEMO_TIMEZONE` defaults/soft-reboot/binding, unit `40009..40010`, tags `19`/`122`/`132`/`33`, CLI flags, zero `typing.Any`), mock tests. |
| **2** | **WP-2A** | HA Flows, Empty Gateway, Services, Soft-Reboot Button & Diagnostics | Parallel w/ `WP-2B` | `config_flow.py`, `options_flow.py`, `subentry_flow.py`, `coordinator/`, `__init__.py`, `button.py`, `sensor.py`, `services.py`, `services.yaml`, `diagnostics.py`, `dashboard.py`, `strings.json`/`translations/{en,de}.json`/`icons.json`, `FakeCoordinatorClient`, Syrupy snapshots. |
| **2** | **WP-2B** | Frontend Extra Comfort Tags | Parallel w/ `WP-2A` | `frontend/src/cards/unit_settings/`, `frontend/src/cards/device_config_hub/`, `locale/{en,de}.json`, Vitest + Chromium tests. |
| **3** | **WP-3A** | Gateway WS API + System Health Option 1A + Lazy Pairing Dialog | Atomic PR (3-way WS parity) | 6 admin WS commands (`frontend/{const,schemas,ws_api,widgets_maintenance}.py` + `ws_types.ts`), `frontend/src/components/pairing_dialog.ts`, `frontend/src/cards/system_health/` Option 1A, `FilterMaintenanceCard`/`HouseControlCard` empty states, Vitest + Chromium a11y/contrast/forced-colors/RTL/`320px` tests + Linux visual baseline refresh. |
| **4** | **WP-4** | Docs, ADR, Screenshots & Live Acceptance | Single PR | Graduate a new ADR in [ADRS.md](../ADRS.md), update `README.md`, `docs/{SETUP,DASHBOARD,CONTROLS,DIAGNOSTICS}.md`, `UI_STYLE_GUIDE.md`, `CHANGELOG.md`, retire `#38`/`#40`/covered `#39` in `IDEAS.md`, refresh screenshots (`dashboard-maintenance`, `dashboard-device-config`, `device-gateway`, `device-unit`; keep `setup-connection` sanitized), and run live hardware acceptance on connected `M-WRG-GW`. |
| **5** | **WP-5** | Holistic Review & Hardening Fixes | 3 parallel Carbon-High reviewers → Neon-High fix PR(s) | Run 3-perspective `Gemini Carbon (High)` holistic code review (Protocol & Modbus Safety · HA Backend & WS Contracts · Frontend UX, A11y & Docs) across the merged Waves 0–4 implementation, ship all verified hardening fixes, confirm 100% green CI, and delete this plan file per [plans/README.md](README.md). |
