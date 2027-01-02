# Security Policy

## Supported Versions

Security fixes are provided for the
**[latest release](https://github.com/manndreas/meltem-ha/releases/latest)**
only, running on a Home Assistant version meeting [`hacs.json`](./hacs.json)
(`Home Assistant >= 2026.12.3`). Please update to the newest version before
reporting an issue.

## Reporting a Vulnerability

Please **do not** open a public issue for security problems. Instead, report
them privately via
[GitHub Security Advisories](https://github.com/manndreas/meltem-ha/security/advisories/new).

Please include:

- A description of the vulnerability and its potential impact
- Steps to reproduce or a proof of concept
- Affected Meltem Modbus and Home Assistant versions

Please omit live credentials (Home Assistant access tokens, SSH keys or
passwords, or local `.env` values) from reports, and review any diagnostics
downloads before attaching them (diagnostics downloads automatically redact
endpoints, R-codes, and external sensor entity IDs — see
[Diagnostics download privacy](./docs/DIAGNOSTICS.md#diagnostics-download-privacy)).

You will receive an acknowledgement as soon as possible. Once a fix is
available, the advisory is published together with the release.

## Scope & Security Boundaries

Meltem Modbus runs locally inside Home Assistant (`iot_class: local_polling`)
and communicates with physical Meltem ventilation units over Modbus RTU/TCP.
Reports about unintended Modbus writes, bypassing write-confirmation or safety
guards, privilege escalation across admin/non-admin boundaries, credential
leakage, or unsafe exposure of frontend WebSocket commands are treated as
security issues.

### Sidebar Panel & WebSocket API

- The built-in Meltem Lovelace sidebar dashboard registers with
  `require_admin=False` in read-only YAML mode (`frontend/panel.py`) so
  non-admin Home Assistant users can view room climate status and control
  day-to-day ventilation. Static asset registration exposes only the compiled
  frontend bundle (`bundle/meltem-ventilation-strategy.js` and `bundle/chunks/`)
  and never overwrites foreign Lovelace dashboards or panels.
- All 41 `meltem_ventilation/*` WebSocket commands (`frontend/ws_api.py`)
  comprise **21** non-admin-accessible strictly read-only commands (1 dashboard
  configuration command, 10 one-shot card queries, and 10 push subscriptions)
  that perform zero Modbus I/O, plus **20** admin-only commands (**2**
  zero-Modbus-I/O integration-settings read/subscription commands and **18**
  control, configuration, commissioning, and maintenance mutations):
  - Integration & dashboard settings:
    `meltem_ventilation/integration_settings`,
    `meltem_ventilation/subscribe_integration_settings`,
    `meltem_ventilation/set_integration_settings`
  - Self-test: `meltem_ventilation/start_self_test`,
    `meltem_ventilation/cancel_self_test`
  - Filter maintenance: `meltem_ventilation/acknowledge_filter_check`
  - Persistent unit settings: `meltem_ventilation/set_unit_settings`,
    `meltem_ventilation/sync_device_settings`,
    `meltem_ventilation/copy_device_settings`
  - On-device weekly schedules: `meltem_ventilation/refresh_schedule`,
    `meltem_ventilation/save_schedule_point`,
    `meltem_ventilation/delete_schedule_point`,
    `meltem_ventilation/clear_schedule`, `meltem_ventilation/copy_schedule`
  - Offline commissioning & gateway management:
    `meltem_ventilation/start_unit_pairing`,
    `meltem_ventilation/cancel_unit_pairing`,
    `meltem_ventilation/complete_unit_pairing`,
    `meltem_ventilation/unbind_unit`,
    `meltem_ventilation/sync_gateway_time_settings`,
    `meltem_ventilation/reboot_gateway`

  Every admin-only command is guarded by `@websocket_api.require_admin`,
  fail-closed `_connection_is_admin` (`connection.user.is_admin is True` and
  `getattr(connection.user, "is_active", True) is True`) checks, bounded input
  schemas that reject oversized strings, control characters, and unknown
  view/section/scope/group values, and uniform `entry_id`-scoped secret
  redaction on all WebSocket action error responses. Active admin-only
  `subscribe_integration_settings` subscriptions terminate immediately without
  emitting further payloads if admin privileges are revoked or the account is
  deactivated. Active push subscriptions (`frontend/subscriptions.py`) are
  capped at `64` per WebSocket connection (`too_many_subscriptions`) to bound
  listener fan-out, and duplicate message IDs tear down prior subscriptions
  before re-registering.
- Curated filter replacement reference guides (`reference_facts.py`) expose
  read-only manufacturer links strictly under `https://shop.meltem.com/`
  (series catalog pages and article search URLs derived from curated numeric
  article numbers).
- `meltem_ventilation/dashboard_config` remains accessible to non-admin users
  so the built-in Lovelace sidebar strategy can render views (its payload
  contains no secrets), whereas the
  `meltem_ventilation.export_dashboard_config` YAML/JSON export service action
  is admin-only.
- WebSocket builders default to fail-closed (`is_admin=False`) and evaluate
  `_connection_is_admin` (`connection.user.is_admin is True` and active user,
  failing closed when missing or non-boolean) on every one-shot call and on
  every live subscription push so admin revocation takes effect immediately.
  `meltem_ventilation/integration_settings` and
  `meltem_ventilation/subscribe_integration_settings` are strictly admin-only
  (`Unauthorized` for non-admin users), preventing non-admin exposure of
  external surface/outdoor sensor entity IDs, Modbus request-rate throttling,
  commissioning slot lists, and `gateway.self_test_running`. Across
  non-admin-accessible widgets, non-admin users never receive `/config/...`
  admin URLs, raw redacted transport/write error strings, writable
  unit-setting entity IDs, the gateway diagnostic reset button entity ID, or
  `can_manage: true` in `meltem_ventilation/filter_maintenance` payloads.
  Non-admin `system_health` payloads additionally omit gateway
  hardware/firmware metadata (`model_id`, `sw_version`, `sw_build_date`),
  clock status (`"unknown"`), commissioning slot availability (`free_slaves`,
  `free_slot_count`), unit Modbus slave addresses, transport error
  classifications (`last_job_error_kind`, `last_room_error_kind`), admin-only
  write confirmations (`device_setting:*`, `control_setting:*`,
  `external_input:*`), `can_manage_gateway`, `pairing`, `issue_report_url`,
  and `self_test`.

### Non-Admin vs. Admin Authorization Matrix

- **Interactive users vs. automations (`Context.user_id` propagation):**
  Home Assistant automations, timers, and system callbacks execute with
  `context.user_id is None` and remain permitted across all entities and
  service actions. When an interactive user triggers an entity write, script,
  or service call, Home Assistant propagates `Context.user_id` to downstream
  calls; Meltem Modbus looks up the live user via
  `hass.auth.async_get_user(context.user_id)` and raises `Unauthorized`
  whenever `user is None` or `user.is_admin is not True` on admin-only actions.
- **Intentionally non-admin allowed (day-to-day ventilation control):**
  - Viewing the built-in sidebar dashboard (`/meltem-ventilation`)
  - Directional fan airflow/presets (`fan.py`), quick mode and operating/sensor
    mode selects (`select.py`), intensive (`MeltemIntensiveSwitch`),
    link-airflow (`MeltemLinkAirflowSwitch`), and weekly schedule
    (`switch.<unit>_weekly_schedule` / `MeltemTimeProgramSwitch`) switches
    (`switch.py`)
  - `meltem_ventilation.set_airflow`,
    `meltem_ventilation.set_cross_ventilation`, and read-only cached
    `meltem_ventilation.get_schedule` (`refresh: false`, default)
    (`services.py`)
- **Admin-only entities (`Unauthorized` for non-admin interactive users):**
  - Writing unit configuration settings (`MeltemControlSettingNumber`,
    `MeltemExternalInputNumber`, and `MeltemDeviceSettingNumber` in
    `number.py`, plus `MeltemDeviceSettingSwitch` in `switch.py`)
  - Resetting cumulative gateway diagnostic counters
    (`button.<gateway>_reset_diagnostics` /
    `MeltemGatewayResetDiagnosticsButton` in `button.py`) and triggering a
    non-destructive gateway soft-reboot (`button.<gateway>_soft_reboot` /
    `MeltemGatewaySoftRebootButton` in `button.py`); both share
    `_MeltemAdminGatewayButton` to block both the gateway action and pre-auth
    `ButtonEntity` press-timestamp mutation until admin verification succeeds
- **Admin-only service actions & WebSocket commands (`Unauthorized` for
  non-admin interactive users):**
  - Reading, subscribing to, or updating integration and dashboard settings
    (`meltem_ventilation/integration_settings`,
    `meltem_ventilation/subscribe_integration_settings`, and
    `meltem_ventilation/set_integration_settings` in `frontend/ws_api.py`)
  - Exporting Lovelace dashboard YAML/JSON configuration
    (`meltem_ventilation.export_dashboard_config` in `services.py`)
  - Running or cancelling per-unit self-tests
    (`meltem_ventilation.run_self_test` in `services.py`, and
    `meltem_ventilation/start_self_test` / `meltem_ventilation/cancel_self_test`
    in `frontend/ws_api.py`)
  - Acknowledging intermediate filter check reminders
    (`meltem_ventilation.acknowledge_filter_check` in `services.py`, and
    `meltem_ventilation/acknowledge_filter_check` in `frontend/ws_api.py`)
  - Synchronizing, editing, or copying persistent device settings
    (`meltem_ventilation.sync_device_settings` and
    `meltem_ventilation.copy_device_settings` in `services.py`, and
    `meltem_ventilation/set_unit_settings`,
    `meltem_ventilation/sync_device_settings`, and
    `meltem_ventilation/copy_device_settings` in `frontend/ws_api.py`)
  - Refreshing or modifying on-device weekly schedules
    (`meltem_ventilation.get_schedule` with `refresh: true`,
    `meltem_ventilation.set_schedule_point`,
    `meltem_ventilation.delete_schedule_point`,
    `meltem_ventilation.clear_schedule`, and
    `meltem_ventilation.copy_schedule` in `services.py`, and
    `meltem_ventilation/refresh_schedule`,
    `meltem_ventilation/save_schedule_point`,
    `meltem_ventilation/delete_schedule_point`,
    `meltem_ventilation/clear_schedule`, and
    `meltem_ventilation/copy_schedule` in `frontend/ws_api.py`)
  - Synchronizing gateway timezone/DST rules, soft-rebooting the gateway, and
    locally pairing or unbinding RF units
    (`meltem_ventilation.sync_gateway_time_settings` and
    `meltem_ventilation.reboot_gateway` in `services.py`, and
    `meltem_ventilation/sync_gateway_time_settings`,
    `meltem_ventilation/reboot_gateway`,
    `meltem_ventilation/start_unit_pairing`,
    `meltem_ventilation/cancel_unit_pairing`,
    `meltem_ventilation/complete_unit_pairing`, and
    `meltem_ventilation/unbind_unit` in `frontend/ws_api.py`)

### Diagnostics & Hardware Register Safety

- Diagnostics downloads (`diagnostics.py`), Home Assistant `system_health`, and
  `data_health` entity attributes recursively redact serial device paths
  (`CONF_PORT`), network hosts (`CONF_HOST`, including raw/normalized/expanded
  IPv6 forms, link-local scoped IPv6 zone IDs, bracketed IPv6 literals,
  trailing dots, and Unicode/punycode IDN hostnames), resolved IPv4/IPv6 socket
  endpoint literals in `OSError`/transport messages, external cold-surface
  temperature sensor entity IDs (`CONF_SURFACE_TEMPERATURE_ENTITIES`), and unit
  app setup codes (`R` + 6 hex digits and `app_setup_code` fields) across
  config entry metadata, unit subentries, room configs, nested transport
  diagnostics, write confirmations, and read/probe error messages. Diagnostics
  serialization is cycle-safe and skips the live Modbus discovery probe while
  an entry is unloading or Home Assistant is shutting down.
- Note that Home Assistant's state machine exposes standard entity attributes
  (including redacted per-group `last_error` strings on
  `binary_sensor.<unit>_data_health`) to authenticated users, whereas Meltem's
  custom WebSocket payloads omit raw error details entirely for non-admin
  connections. Default generated device/subentry names (`flow_helpers.py`)
  never embed `app_setup_code` (`Rxxxxxx`), keeping setup credentials out of
  entity IDs and UI payloads. If an administrator explicitly enables the
  disabled-by-default diagnostic entity `sensor.<unit>_app_setup_code`, its
  state is subject to Home Assistant's standard state-machine read permissions
  (visible to all authenticated Home Assistant users).
- **Slave-1 transport allowlist & permanent factory-reset block
  ([ADR-12](./docs/dev/ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)):**
  The shared `PolicyUnit` choke point in `device/transport.py` permanently
  rejects any read or write on Modbus unit ID `1` overlapping gateway
  cloud/credential registers `41030..41098`, restricts slave-1 writes strictly
  to `{41021, 41022, 41107, 43000..43005, 43399}`, forbids `FC 0x10` writes
  overlapping `41107`, and requires `FC 0x06` with exact integer `12345`
  (`no_retry=True`) on `41107`. Destructive gateway factory reset (`56789`) is
  permanently blocked across transport, component, client, and mock layers.
  Persistent per-unit settings are likewise restricted to the compile-time
  33-tag `ALLOWED_USER_TAG_IDS` allowlist (`const.py`, enforced in
  `device/device.py` and `device_settings.py`, keeping service, calibration,
  and factory-reset tags unreachable) plus the disjoint read-only diagnostic
  `Tag 33` (`READ_ONLY_DIAGNOSTIC_TAG_IDS`).
- **Pairing-code input scrubbing:** `meltem_ventilation/start_unit_pairing`
  (`frontend/ws_api.py`) rejects non-string, oversized (`> 256` characters), or
  control-character-containing WebSocket payloads (`[\x00-\x1f\x7f]`), while
  `parse_pairing_code()` (`gateway_pairing.py`) strips ASCII control characters
  from scanner inputs, rejects empty strings, `R000000`, and gateway QR codes,
  and returns localized validation errors without ever echoing or logging raw
  user pairing strings.
- The admin-only prefilled **Report a problem** GitHub issue link
  (`issue_report.py`) uses the same recursive redaction rules, anonymizes unit
  names (`Unit 1`, `Unit 2`, ...), omits hosts, ports, serial device paths, app
  setup codes, gateway MAC addresses, and cloud registers, and caps the encoded
  URL length at `4096` characters.

### Frontend Rendering

- Custom Lovelace cards render exclusively via Lit `html` / `svg` tagged
  templates (automatic escaping) or `textContent` DOM nodes. Raw HTML/script
  sinks (`unsafeHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`,
  `document.write`, `eval`, `new Function`) are forbidden across
  `frontend/src/`, and all navigation and external `href` bindings pass through
  strict URL/path normalizers that reject executable schemes, protocol-relative
  URLs, backslashes, and control characters.

### Developer Deploy Tooling (`tools/deploy_ha.py`)

- The repository-only CLI (`tools/deploy_ha.py`, backed by `tools/_ha_deploy/`,
  not packaged in releases) installs or updates the local integration (and
  optionally syncs `blueprints/automation/meltem_ventilation/` via
  `--blueprints`) or restores official GitHub Releases over SSH or a local
  mounted Home Assistant config directory.
- It reads SSH and optional Home Assistant REST API credentials from a local
  gitignored `.env` file (see [`.env.example`](./.env.example); use
  `chmod 600 .env`). `.env` loading rejects symbolic links (`O_NOFOLLOW`),
  non-regular files, world-writable files, control characters, and files larger
  than `1 MiB`.
- SSH transport enforces host-key verification (`yes` or `accept-new`;
  disabling verification is disallowed) and disables TTY/agent/X11/port
  forwarding. Authenticated Home Assistant API calls block all HTTP redirects
  (`NoRedirectHandler`) to prevent token leakage, enforce TLS `>= 1.2` with
  certificate verification enabled by default, warn explicitly on non-loopback
  cleartext `http://` URLs or `HA_VERIFY_TLS=false`, and redact tokens,
  passwords, and ANSI/VT terminal escapes from error and log output.
- Archive packaging and extraction reject path traversal, symlinks, special
  files, excessive file counts/sizes, and compression bombs
  (`MAX_COMPRESSION_RATIO = 100.0`), and apply updates via same-filesystem
  atomic directory swaps with pre-deploy backups. Archive traversal, argument
  injection, or credential leakage in repository tooling is in scope.

## Out of Scope

- **Upstream components:** Vulnerabilities in Home Assistant Core,
  `modbus-connection` / `tmodbus` / `pymodbus`, third-party integrations,
  Meltem gateway or unit firmware, or the official Meltem app/cloud should be
  reported to their respective upstream projects.
- **Unencrypted local Modbus network transports:** Raw **RTU over TCP** and
  experimental **Modbus TCP (MBAP)** provide no encryption or authentication by
  protocol design and must only be used on a trusted local network (see
  [Network bridges and protocols](./docs/SETUP.md#network-bridges-and-protocols)).
- **Hardware electrical and combustion-appliance safety:** Wiring the 230 V
  external control input must follow the Meltem unit manual and be carried out
  by a qualified installer. Software airflow caps and cross-ventilation
  imbalance warnings do not replace required pressure switches or local safety
  interlocks for room-air-dependent fireplaces or combustion appliances.
- **Shared Home Assistant admin accounts:** Limiting actions between multiple
  Home Assistant administrators or preventing users with direct physical/local
  access to the gateway, serial port, or Home Assistant configuration files
  from bypassing controls.

## Automated Security Checks

Pull requests, pushes to `main`, and a weekly schedule run
[CodeQL](./.github/workflows/codeql.yml) (`security-extended`) across Python,
frontend JavaScript/TypeScript (`frontend/src/`, excluding compiled `bundle/`),
and GitHub Actions workflows. All third-party GitHub Actions are pinned to
40-character commit SHAs (enforced in CI by `tools/check_changed.py --hygiene`)
and updated via [Dependabot](./.github/dependabot.yml) with a 7-day
supply-chain cooldown. Authorization, redaction, panel, and rendering
boundaries are regression-tested in
[`tests/components/meltem_ventilation/test_security_surface.py`](./tests/components/meltem_ventilation/test_security_surface.py).
