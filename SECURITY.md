# Security Policy

## Supported Versions

Security fixes are provided for the **latest release** only. Please update to
the newest version before reporting an issue.

## Reporting a Vulnerability

Please **do not** open a public issue for security problems. Instead, report
them privately via
[GitHub Security Advisories](https://github.com/manndreas/meltem-ha/security/advisories/new).

Please include:

- A description of the vulnerability and its potential impact
- Steps to reproduce or a proof of concept
- Affected Meltem Modbus and Home Assistant versions

You will receive an acknowledgement as soon as possible. Once a fix is
available, the advisory is published together with the release.

## Scope

Meltem Modbus runs locally inside Home Assistant and communicates with physical
Meltem ventilation units over Modbus TCP/RTU. Reports about unintended Modbus
writes, bypassing write-confirmation or safety guards, or unsafe exposure of
frontend WebSocket commands are treated as security issues as well.

## Permission Model & Security Boundaries

### Sidebar Panel & WebSocket API

- The built-in Meltem Lovelace sidebar dashboard registers with `require_admin=False`
  in read-only YAML mode so non-admin Home Assistant users can view room climate
  status and control day-to-day ventilation. Static asset registration exposes only
  the compiled frontend bundle (`bundle/meltem-ventilation-strategy.js` and
  `bundle/chunks/`) and never overwrites foreign Lovelace dashboards or panels.
- All 21 `meltem_ventilation/*` WebSocket commands comprise 17 strictly
  read-only commands (1 dashboard configuration command, 8 one-shot card
  queries, and 8 push subscriptions) that perform zero Modbus I/O, plus 4
  admin-only control and maintenance commands
  (`meltem_ventilation/start_self_test`, `meltem_ventilation/cancel_self_test`,
  `meltem_ventilation/acknowledge_filter_check`, and
  `meltem_ventilation/log_filter_change`, all guarded by
  `@websocket_api.require_admin` and fail-closed `_connection_is_admin`
  (`connection.user.is_admin is True`) checks with bounded string schemas,
  including `article_number <= 32`, `note <= 200`, and `changed_at <= 64`). All
  inputs are validated against bounded schemas that reject oversized strings,
  control characters, and unknown view/section/scope values. Active push
  subscriptions are capped at `64` per WebSocket connection
  (`too_many_subscriptions`) to bound listener fan-out.
- `meltem_ventilation/dashboard_config` remains accessible to non-admin users so the
  built-in Lovelace sidebar strategy can render views (its payload contains no
  secrets), whereas the `meltem_ventilation.export_dashboard_config` YAML/JSON export
  service action is admin-only.
- WebSocket builders default to fail-closed (`is_admin=False`) and check
  `connection.user.is_admin is True` (failing closed when missing or non-boolean) on
  every one-shot call and on every live subscription push so admin revocation takes
  effect immediately. Non-admin users never receive `/config/...` admin URLs, raw
  redacted transport/write error strings, writable unit-setting entity IDs, the
  gateway diagnostic reset button entity ID, `can_manage: true` in
  `meltem_ventilation/filter_maintenance` payloads, or `issue_report_url` and
  `self_test` fields in `system_health` payloads.

### Non-Admin vs. Admin Capabilities

- **Non-admin users** may view the sidebar dashboard and perform day-to-day
  ventilation control: fan airflow/presets, operation mode select, intensive and
  link-airflow switches, `meltem_ventilation.set_airflow`, and
  `meltem_ventilation.set_cross_ventilation`.
- **Admin-only actions** raise Home Assistant `Unauthorized` when invoked by an
  authenticated non-admin user (`context.user_id is not None` and `user is None` or
  `user.is_admin is not True`):
  - Writing unit configuration settings (`MeltemControlSettingNumber` and
    `MeltemExternalInputNumber` in `number.py`)
  - Resetting cumulative gateway diagnostic counters
    (`button.<gateway>_reset_diagnostics` / `MeltemGatewayResetDiagnosticsButton` in
    `button.py`), which blocks both the counter reset and entity state/event mutation
    for non-admin users
  - Exporting Lovelace dashboard YAML/JSON configuration
    (`meltem_ventilation.export_dashboard_config` in `services.py`)
  - Running or cancelling per-unit self-tests
    (`meltem_ventilation.run_self_test` in `services.py`, and
    `meltem_ventilation/start_self_test` / `meltem_ventilation/cancel_self_test`
    in `frontend/ws_api.py`)
  - Acknowledging intermediate filter check reminders and logging or annotating
    filter replacements (`meltem_ventilation.acknowledge_filter_check` and
    `meltem_ventilation.log_filter_change` in `services.py`, and
    `meltem_ventilation/acknowledge_filter_check` /
    `meltem_ventilation/log_filter_change` in `frontend/ws_api.py`)
- **Automations & system contexts** (`context.user_id is None`) remain permitted
  for all entity and service actions so Home Assistant automations and scripts
  continue to work without requiring an interactive user context.

### Diagnostics & Hardware Register Safety

- Diagnostics downloads, Home Assistant `system_health`, and `data_health` entity
  attributes recursively redact serial device paths (`CONF_PORT`), network hosts
  (`CONF_HOST`, including raw/normalized/expanded IPv6 forms, bracketed IPv6 literals,
  trailing dots, and Unicode/punycode IDN hostnames), resolved IPv4/IPv6 socket
  endpoint literals in `OSError`/transport messages, and unit app setup codes (`R` +
  6 hex digits and `app_setup_code` fields) across config entry metadata, unit
  subentries, room configs, nested transport diagnostics, write confirmations, and
  read/probe error messages.
- Note that Home Assistant's state machine exposes standard entity attributes
  (including redacted per-group `last_error` strings on
  `binary_sensor.<unit>_data_health`) to authenticated users, whereas Meltem's custom
  WebSocket payloads omit raw error details entirely for non-admin connections.
- Gateway cloud/credential registers `41030..41098` on Modbus unit ID `1` are never
  read or written anywhere in the integration or diagnostics probes.
- The prefilled **Report a problem** GitHub issue link (`issue_report.py`) uses
  the same recursive redaction rules, anonymizes unit names (`Unit 1`, `Unit 2`,
  ...), omits hosts, ports, serial device paths, app setup codes, gateway MAC
  addresses, cloud registers, and free-text maintenance notes, and caps the
  encoded URL length at 4096 characters. Free-text maintenance notes stored on
  filter replacement records are also intentionally omitted from diagnostics
  downloads (`coordinator.filter_maintenance`).

### Frontend Rendering

- Custom Lovelace cards render exclusively via Lit `html` tagged templates
  (automatic escaping) or `textContent` DOM nodes. Raw HTML/script sinks
  (`unsafeHTML`, `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write`,
  `eval`, `new Function`) are forbidden, and all navigation and external `href`
  bindings pass through strict URL/path normalizers that reject executable schemes,
  protocol-relative URLs, backslashes, and control characters.
