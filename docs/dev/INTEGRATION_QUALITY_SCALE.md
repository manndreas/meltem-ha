# Home Assistant Integration Quality Scale

Repository review date: **December 27, 2026**.

This document records an internal assessment against the official
[Quality Scale](https://developers.home-assistant.io/docs/core/integration-quality-scale/),
[checklist](https://developers.home-assistant.io/docs/core/integration-quality-scale/checklist),
and [rules](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules).
It is not an official assessment by the Home Assistant Core team.

## Result

The integration is distributed through Home Assistant Marketplace / HACS as a
community integration and therefore formally belongs to the special **Custom**
category. The Bronze, Silver, Gold, and Platinum tiers are awarded to Core
integrations. No `quality_scale.yaml` defining a target or achieved tier is
present.

Since Home Assistant 2026.3, Custom integrations can ship their brand images
in their own `brand/` directory, so no brands repository pull request is needed
for this integration as a Custom integration. See the
[Home Assistant announcement](https://contributors.home-assistant.io/blog/2026/02/24/brands-proxy-api/).

If assessed as a candidate for Home Assistant Core, this review finds that the
integration **does not yet meet Bronze**. All other applicable Bronze rules are
met; the remaining gap is publishing the brand assets in the central
repository for Core integrations. A brands pull request can be submitted early
when preparing a Core contribution; it does not depend on the integration
already being part of Core.

If `brands` is excluded from the theoretical assessment, all other applicable
Bronze rules and all applicable Silver rules are met. This would make the
integration theoretically Silver; formally, it remains a Custom integration
and therefore does not receive an official Silver rating.

Some higher-tier rules also fail independently of whether Bronze has been
achieved. The Quality Scale is cumulative: a tier is met only when all
applicable rules for that tier and every lower tier are met.

In addition to the Python backend (`custom_components/meltem_ventilation/`),
the integration ships a self-contained **Thin-JS / Fat-Python** Lovelace
dashboard and 9 custom cards (`frontend/` +
`custom_components/meltem_ventilation/frontend/`), verified by TypeScript
`strict` (`tsc --noEmit`), Biome lint/format (`noExplicitAny`), code-generated
Python↔TypeScript WebSocket contracts (`ws_types.ts`), code-generated per-card
i18n bundles, Vitest V8 coverage gates, and real-Chromium Playwright Browser
Mode tests.

## Status legend

- ✅ **Met** — demonstrated in the repository by code, tests, or documentation.
- ⚠️ **Partial** — relevant implementation exists, but the rule is not yet
  fully met.
- ❌ **Open** — a requirement is missing or a measurable threshold is not met.
- ➖ **Not applicable** — the rule does not apply to this integration; the
  reason is given.

Rule names link to their official descriptions. File paths link to the
reviewed locations in the repository.

## Bronze

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`action-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/action-setup) | `set_airflow`, `set_cross_ventilation`, and `export_dashboard_config` are registered in `async_setup`, with 3-way parity verified across `services.yaml`, `strings.json`, and registered schemas. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [services.py](../../custom_components/meltem_ventilation/services.py), [test_metadata_and_translations.py](../../tests/components/meltem_ventilation/test_metadata_and_translations.py) |
| ✅ | [`appropriate-polling`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/appropriate-polling) | The coordinator limits the request rate, staggers read jobs, and uses backoff on transport failures; WebSocket dashboard subscriptions coalesce updates over 50 ms from in-memory state without adding Modbus reads. [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), [subscriptions.py](../../custom_components/meltem_ventilation/frontend/subscriptions.py) |
| ❌ | [`brands`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/brands) | The custom integration ships verified `256×256` PNG (and `512×512` `@2x`) [icon](../../custom_components/meltem_ventilation/brand/icon.png) and [logo](../../custom_components/meltem_ventilation/brand/logo.png) assets locally; no central brands pull request is needed for that. For a Core candidacy, an entry under [`core_integrations/meltem_ventilation`](https://github.com/home-assistant/brands/tree/master/core_integrations) is still required. |
| ✅ | [`common-modules`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/common-modules) | Shared responsibilities are split across focused modules such as [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), [read_health.py](../../custom_components/meltem_ventilation/read_health.py), [write_controller.py](../../custom_components/meltem_ventilation/write_controller.py), [device/](../../custom_components/meltem_ventilation/device), and [frontend/](../../custom_components/meltem_ventilation/frontend). |
| ✅ | [`config-flow-test-coverage`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-flow-test-coverage) | [test_config_flow.py](../../tests/components/meltem_ventilation/test_config_flow.py), [test_options_flow.py](../../tests/components/meltem_ventilation/test_options_flow.py), and [test_subentry_flow.py](../../tests/components/meltem_ventilation/test_subentry_flow.py) test recovery from errors in the user, USB, options, subentry, and reconfigure flows, as well as duplicate-gateway guards, under the CI `>= 98%` statement and branch coverage gate. |
| ✅ | [`config-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-flow) | UI setup, field-level `data_description` text for every config, options, subentry, and repair flow field, and English and German (`en`, `de`) translations are provided. The gateway connection (serial path, or transport, host, and TCP port) is stored in `ConfigEntry.data`, each unit with its profile in a config subentry, and runtime options (request rate, sidebar dashboard toggle) in `ConfigEntry.options`. [strings.json](../../custom_components/meltem_ventilation/strings.json), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py), [migration.py](../../custom_components/meltem_ventilation/migration.py) |
| ✅ | [`dependency-transparency`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/dependency-transparency) | Dependencies are declared in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). The reviewed runtime dependency `modbus-connection` is available on PyPI and in a public repository with an OSI license, release tag, and CI. |
| ✅ | [`docs-actions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-actions) | The [control guide](../CONTROLS.md#service-actions), [dashboard guide](../DASHBOARD.md), and [automation examples](../AUTOMATION_EXAMPLES.md) document `set_airflow`, `set_cross_ventilation`, and `export_dashboard_config` and their parameters. |
| ✅ | [`docs-triggers`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-triggers) | The [trigger guide](../TRIGGER_FILTER_CHANGE_DUE.md) explains its purpose and target selection, describes `behavior` and `for`, and includes UI steps and a usable YAML example. The [README.md](../../README.md) links to it. |
| ✅ | [`docs-conditions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-conditions) | The [condition guide](../CONDITION_FILTER_CHANGE_DUE.md) explains its purpose and parameters (`behavior`, `for`), and includes UI steps and a YAML example. The [README.md](../../README.md) links to it. |
| ✅ | [`docs-high-level-description`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-high-level-description) | The [README.md](../../README.md) explains the integration's purpose, manufacturer, gateway, product families, and built-in dashboard. |
| ✅ | [`docs-installation-instructions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-installation-instructions) | The [README.md](../../README.md) explains the requirements and Marketplace, HACS, and manual installation. |
| ✅ | [`docs-removal-instructions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-removal-instructions) | The [removal guide](../REMOVE_INTEGRATION.md) explains how to remove the config entry (or a single unit) and uninstall through Marketplace, HACS, or manually. It is linked from the [README.md](../../README.md). |
| ✅ | [`entity-event-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-event-setup) | Entities register coordinator, on-demand read, and cumulative-diagnostics reset listeners in `async_added_to_hass` and tear them down via `self.async_on_remove`. [entity.py](../../custom_components/meltem_ventilation/entity.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [number.py](../../custom_components/meltem_ventilation/number.py) |
| ✅ | [`entity-unique-id`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-unique-id) | Unit and gateway entities receive stable unique IDs that include the config entry ID ([identifiers.py](../../custom_components/meltem_ventilation/identifiers.py)); the migration to config entry `2.1` moved existing entities to them. |
| ✅ | [`has-entity-name`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/has-entity-name) | Both shared entity base classes (`MeltemEntity` and `MeltemGatewayBaseEntity`) set `_attr_has_entity_name = True`, covering every room and gateway entity across all platforms. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`runtime-data`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/runtime-data) | The coordinator and runtime data are managed through `ConfigEntry.runtime_data`. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [models.py](../../custom_components/meltem_ventilation/models.py) |
| ✅ | [`test-before-configure`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-before-configure) | The config flow validates the port and scans and probes the gateway before creating the entry. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py) |
| ✅ | [`test-before-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-before-setup) | The gateway is validated during setup, and the initial reads are started. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py) |
| ✅ | [`unique-config-entry`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/unique-config-entry) | The serial port or normalized network endpoint (`rtu-over-tcp://host:port` or `modbus-tcp://host:port`) is used as the unique ID, and `single_config_entry` is set in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). |

The `config-flow` rule also includes the requirements to provide context for
input fields through `data_description` and to use `ConfigEntry.data` and
`ConfigEntry.options` appropriately. Both are met; the test
[`test_all_config_flow_fields_have_descriptions`](../../tests/components/meltem_ventilation/test_metadata_and_translations.py)
checks the descriptions for every config, options, subentry, and repair flow
field.

## Silver

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`action-exceptions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/action-exceptions) | Service actions raise translated `ServiceValidationError` on invalid targets, ranges, or active frost protection and translated `HomeAssistantError` on failed Modbus writes. [services.py](../../custom_components/meltem_ventilation/services.py), [write_controller.py](../../custom_components/meltem_ventilation/write_controller.py) |
| ✅ | [`config-entry-unloading`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-entry-unloading) | Platforms are unloaded and the coordinator and client are shut down when the entry is unloaded. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py) |
| ✅ | [`docs-configuration-parameters`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-configuration-parameters) | The [README.md](../../README.md) and [SETUP.md](../SETUP.md) explain how to change the port, edit profiles, change the request rate, toggle the sidebar dashboard, and rescan the gateway. |
| ✅ | [`docs-installation-parameters`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-installation-parameters) | The [README.md](../../README.md) and [SETUP.md](../SETUP.md) explain the gateway, USB and TCP connections, requirements, port, and profile selection. |
| ✅ | [`entity-unavailable`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-unavailable) | Entities are marked unavailable when rooms are unavailable or read groups are stale. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`integration-owner`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/integration-owner) | `codeowners` is set in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). |
| ✅ | [`log-when-unavailable`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/log-when-unavailable) | Each room is logged once at Info level when it reaches the failure threshold or has been silent too long, and once when it recovers. The check runs after every read job of the room, so availability queries from entities, diagnostics, and system health have no side effects. Single failed read jobs and gateway backoff changes are logged at Debug level. [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), [test_coordinator_resilience.py](../../tests/components/meltem_ventilation/test_coordinator_resilience.py) |
| ✅ | [`parallel-updates`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/parallel-updates) | Entity platforms set `PARALLEL_UPDATES = 0`; serialization is handled centrally by the coordinator. Examples: [fan.py](../../custom_components/meltem_ventilation/fan.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py). |
| ➖ | [`reauthentication-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reauthentication-flow) | There are no credentials or authentication to renew. |
| ✅ | [`test-coverage`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-coverage) | CI enforces `>= 98%` Python statement and branch coverage ([pyproject.toml](../../pyproject.toml)), Vitest V8 frontend coverage thresholds (`>= 95%` statements / `>= 88%` branches / `>= 92%` functions, with higher controller/core thresholds in [vitest.config.ts](../../vitest.config.ts)), and real-Chromium Vitest Browser Mode Lit component tests ([vitest.browser.config.ts](../../vitest.browser.config.ts)) in [ci.yml](../../.github/workflows/ci.yml). |

## Gold

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/devices) | The gateway and configured ventilation units are registered as devices. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`diagnostics`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/diagnostics) | Diagnostics are implemented with fail-closed redaction of serial device paths, network hostnames/IPs (case-insensitive and trailing-dot aware, including inside entry titles), and unit app setup codes; coordinator state is snapshotted before a 10-second-bounded live gateway discovery probe. [diagnostics.py](../../custom_components/meltem_ventilation/diagnostics.py) |
| ➖ | [`discovery-update-info`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/discovery-update-info) | Network bridges have no network discovery protocol (entered manually and updated through Reconfigure). USB discovery passes `updates={CONF_PORT: connection.port}` (for non-ignored entries) to `_abort_if_unique_id_configured` when matched, while the M-WRG-GW USB bridge exposes no path-independent hardware serial ID across USB adapters. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py) |
| ✅ | [`discovery`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/discovery) | USB discovery and gateway-based unit scanning are implemented. [manifest.json](../../custom_components/meltem_ventilation/manifest.json), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py) |
| ✅ | [`docs-data-update`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-data-update) | [DIAGNOSTICS.md](../DIAGNOSTICS.md) (linked from [README.md](../../README.md)) specifies the default rate of 4 requests/s and its range, documents the normal intervals for each data group and the staggered scheduler, and explains the effects of more units, a lower rate, and transport backoff. [const.py](../../custom_components/meltem_ventilation/const.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py) |
| ✅ | [`docs-examples`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-examples) | [AUTOMATION_EXAMPLES.md](../AUTOMATION_EXAMPLES.md) (linked from [README.md](../../README.md)) contains executable YAML automations for intensive ventilation while a room is occupied, scheduled quick modes, and read-health notifications; the filter-change [trigger](../TRIGGER_FILTER_CHANGE_DUE.md) and [condition](../CONDITION_FILTER_CHANGE_DUE.md) guides include additional reminder examples. |
| ✅ | [`docs-known-limitations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-known-limitations) | The [README.md](../../README.md) identifies unverified hardware profiles and the need to select profiles manually as limitations. |
| ✅ | [`docs-supported-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-supported-devices) | The [README.md](../../README.md) lists the supported profiles and specifies which hardware has been tested. |
| ✅ | [`docs-supported-functions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-supported-functions) | The [README.md](../../README.md), [CONTROLS.md](../CONTROLS.md), and [DASHBOARD.md](../DASHBOARD.md) describe sensors, fan entities, modes, switches, thresholds, options, service actions, and custom cards. |
| ✅ | [`docs-troubleshooting`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-troubleshooting) | The [README.md](../../README.md) and [DIAGNOSTICS.md](../DIAGNOSTICS.md) provide help for missing or unreachable units, port conflicts, read health, and logs. |
| ✅ | [`docs-use-cases`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-use-cases) | The usage description in the [README.md](../../README.md) and [DASHBOARD.md](../DASHBOARD.md) explains practical cases such as balanced or unbalanced operation, cross ventilation, sensor control, and intensive ventilation. |
| ⚠️ | [`dynamic-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/dynamic-devices) | The gateway's unit list is checked hourly, and unconfigured units raise an interactive fixable repair issue that probes and adds all new units in one step; **Add unit** also adds individual subentries. Units are not added without the user, because only the type plate settles the profile, and a wrong profile creates wrong entities and airflow scaling. [new_units.py](../../custom_components/meltem_ventilation/new_units.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py), [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) |
| ✅ | [`entity-category`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-category) | Diagnostic and configuration entities are categorized appropriately. [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py), [number.py](../../custom_components/meltem_ventilation/number.py) |
| ✅ | [`entity-device-class`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-device-class) | Appropriate device classes are used for sensors and binary sensors. [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py) |
| ✅ | [`entity-disabled-by-default`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-disabled-by-default) | Less central diagnostic and operating-hours entities are disabled by default. [sensor.py](../../custom_components/meltem_ventilation/sensor.py) |
| ✅ | [`entity-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-translations) | Entity names, backend strings, and generated per-card frontend i18n modules (`frontend/src/generated/i18n/*.ts`) are localized in English and German (`en`, `de`) and enforced in CI (key parity, placeholder parity, Hassfest key/placeholder rules) by [sync_translations.py](../../tools/sync_translations.py). [en.json](../../custom_components/meltem_ventilation/translations/en.json), [de.json](../../custom_components/meltem_ventilation/translations/de.json), [locale/](../../custom_components/meltem_ventilation/locale) |
| ✅ | [`exception-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/exception-translations) | Integration-specific exception messages are localized in English and German (`en`, `de`). [strings.json](../../custom_components/meltem_ventilation/strings.json) |
| ✅ | [`icon-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/icon-translations) | Custom entity, service, trigger, and condition icons are defined in [icons.json](../../custom_components/meltem_ventilation/icons.json) (including state-aware mappings for domain-specific problem sensors), while standard device-class icons (temperature, humidity, CO2, VOC, power, energy, signal strength, connectivity, and generic problem) use Home Assistant defaults. |
| ✅ | [`reconfiguration-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reconfiguration-flow) | The gateway connection can be changed or switched among serial, raw RTU over TCP, and Modbus TCP/MBAP through Reconfigure; each unit profile can be changed through its subentry. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) |
| ✅ | [`repair-issues`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/repair-issues) | Two user-fixable cases raise translated repair issues: units the gateway reports but that are not set up with an interactive add-units fix flow ([new_units.py](../../custom_components/meltem_ventilation/new_units.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py)), and sensors of the selected profile that keep reporting no value (grouped per unit into one notice with an interactive profile-selection fix flow: [missing_sensors.py](../../custom_components/meltem_ventilation/missing_sensors.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py)). Both disappear once the cause is gone. Connection problems are reported during setup and through **Data health**. |
| ✅ | [`stale-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/stale-devices) | Deleting a unit subentry removes its device; a rescan removes the subentries of units the gateway no longer reports after the user confirms them, and setup removes devices of units that are no longer configured. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py) |

## Platinum

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`async-dependency`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/async-dependency) | Modbus communication uses asynchronous APIs; blocking serial path resolution, port discovery, and bundle metadata reads run in the executor. [modbus_client.py](../../custom_components/meltem_ventilation/modbus_client.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [panel.py](../../custom_components/meltem_ventilation/frontend/panel.py) |
| ➖ | [`inject-websession`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/inject-websession) | The integration does not use an HTTP dependency or web session. |
| ✅ | [`strict-typing`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/strict-typing) | [pyproject.toml](../../pyproject.toml) enforces `mypy --strict` across all integration modules (`custom_components/meltem_ventilation`), `tests`, and `tools` with runtime-data-typed `MeltemIntegrationConfigEntry`. The built-in frontend adds TypeScript `strict` (`tsc --noEmit`), Biome `noExplicitAny`, and code-generated Python↔TypeScript WebSocket schemas (`custom_components/meltem_ventilation/frontend/schemas.py` → `frontend/src/generated/ws_types.ts`, verified by [generate_ws_types.py](../../tools/generate_ws_types.py)). |

## Verification

Repository checks reflect the **December 27, 2026** baseline pinned to Home
Assistant `2026.12.3` and Python `3.14` (`uv.lock` + `package-lock.json`):

- **Python test suite:** `3,500+` automated pytest cases across `61` Python
  modules under `custom_components/meltem_ventilation/` (including POSIX
  pseudo-terminal RTU protocol tests in `test_serial_protocol.py`,
  `/dev/serial/by-id` symlink tests, `155` Syrupy snapshots covering every
  entity and diagnostics export, WebSocket contract tests, frontend bundle-size
  budget checks, and repo-wide hygiene/metadata parity checks).
- **Python coverage gate:** CI enforces `>= 98%` combined statement and branch
  coverage via `pytest --cov --cov-report=term` ([pyproject.toml](../../pyproject.toml)).
- **Frontend unit & coverage suite:** `325+` Vitest unit tests (`happy-dom`)
  across `52` non-generated TypeScript modules under `frontend/src/`, enforcing
  V8 per-file coverage floors (`>= 95%` statements, `>= 88%` branches, `>= 92%`
  functions; `>= 96%` statements / `>= 90%` branches / `>= 95%` functions on
  controllers, shared utilities, components, and card logic) plus CSS/DOM parity
  and Lit-free code-split build pipeline checks.
- **Frontend browser suite:** `28` real-Chromium Playwright Vitest Browser
  Mode tests (`vitest.browser.config.ts`) verifying all 9 Lit custom cards
  across mobile (`360px`) and desktop viewports, Light/Dark themes, RTL layout,
  WCAG 2.1 AA contrast, `prefers-reduced-motion`, and hover/focus interactions.
- **Static analysis & hygiene:** `ruff format --check`, `ruff check`,
  `mypy --strict` across `custom_components`, `tests`, and `tools`, Biome
  (`format:check`), `tsc --noEmit`, non-mutating `build:check`,
  `check:js-syntax` (`node --check`), `tools/sync_translations.py --check`,
  `tools/generate_ws_types.py --check`, `tools/check_changed.py --hygiene`
  (CodeQL workflow, 40-char workflow action SHA pins, executable bits),
  `markdownlint-cli2` (`0.25.0`), Hassfest, Marketplace validation
  ([ci.yml](../../.github/workflows/ci.yml)), and CodeQL
  ([codeql.yml](../../.github/workflows/codeql.yml)).

## Recommended next steps

1. **If pursuing a Core candidacy:** submit suitable brand assets to the central
   `core_integrations/meltem_ventilation` directory. The local
   [icon](../../custom_components/meltem_ventilation/brand/icon.png) can serve
   as a starting point; check the current brands repository requirements before
   submitting.
2. **Improve Gold:** decide whether a unit the gateway reports may be added
   automatically with a provisional profile, which would complete
   `dynamic-devices`; today a repair issue asks the user to add it.
