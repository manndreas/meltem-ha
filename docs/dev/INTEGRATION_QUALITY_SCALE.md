# Home Assistant Integration Quality Scale

Repository review date: **December 31, 2026**.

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
dashboard and 11 custom cards (`frontend/` +
`custom_components/meltem_ventilation/frontend/`), verified by TypeScript
`strict` (`tsc --noEmit`), Biome lint/format (`noExplicitAny`,
`noNonNullAssertion` outside tests, `noSkippedTests`), code-generated
Python↔TypeScript WebSocket contracts (`ws_types.ts`), code-generated per-card
i18n bundles, Vitest V8 aggregate and per-file coverage gates, and
real-Chromium Playwright Browser Mode tests.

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
| ✅ | [`action-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/action-setup) | All 14 service actions (`set_airflow`, `set_cross_ventilation`, `export_dashboard_config`, `run_self_test`, `acknowledge_filter_check`, `sync_device_settings`, `copy_device_settings`, `get_schedule`, `set_schedule_point`, `delete_schedule_point`, `clear_schedule`, `copy_schedule`, `sync_gateway_time_settings`, and `reboot_gateway`) are registered in `async_setup`, with 3-way parity verified across `services.yaml`, `strings.json`, and registered schemas. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [services.py](../../custom_components/meltem_ventilation/services.py), [test_metadata_and_translations.py](../../tests/components/meltem_ventilation/test_metadata_and_translations.py) |
| ✅ | [`appropriate-polling`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/appropriate-polling) | The coordinator limits the request rate, staggers read jobs, skips disabled-by-default room diagnostic and operating-hours entities until enabled (`test_optional_room_polling.py`), and uses backoff on transport failures; WebSocket dashboard subscriptions coalesce updates over 50 ms from in-memory state without adding Modbus reads. [coordinator/](../../custom_components/meltem_ventilation/coordinator), [polling.py](../../custom_components/meltem_ventilation/polling.py), [subscriptions.py](../../custom_components/meltem_ventilation/frontend/subscriptions.py) |
| ❌ | [`brands`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/brands) | The custom integration ships verified `256×256` PNG (and `512×512` `@2x`) [icon](../../custom_components/meltem_ventilation/brand/icon.png) and [logo](../../custom_components/meltem_ventilation/brand/logo.png) assets locally; no central brands pull request is needed for that. For a Core candidacy, an entry under [`core_integrations/meltem_ventilation`](https://github.com/home-assistant/brands/tree/master/core_integrations) is still required. |
| ✅ | [`common-modules`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/common-modules) | Shared responsibilities are split across 81 focused modules (68 core + 13 `frontend/`) including [coordinator/](../../custom_components/meltem_ventilation/coordinator), [polling.py](../../custom_components/meltem_ventilation/polling.py), [read_health.py](../../custom_components/meltem_ventilation/read_health.py), [write_controller.py](../../custom_components/meltem_ventilation/write_controller.py), [device_settings.py](../../custom_components/meltem_ventilation/device_settings.py), [schedule.py](../../custom_components/meltem_ventilation/schedule.py), [gateway_pairing.py](../../custom_components/meltem_ventilation/gateway_pairing.py), [ventilation_concept.py](../../custom_components/meltem_ventilation/ventilation_concept.py), [filter_maintenance.py](../../custom_components/meltem_ventilation/filter_maintenance.py), [self_test.py](../../custom_components/meltem_ventilation/self_test.py), [issue_report.py](../../custom_components/meltem_ventilation/issue_report.py), [coercion.py](../../custom_components/meltem_ventilation/coercion.py), [device/](../../custom_components/meltem_ventilation/device), and [frontend/](../../custom_components/meltem_ventilation/frontend), with AST purity boundaries (23 HA-free modules: 16 pure domain + 7 I/O/clock) enforced by [test_module_purity.py](../../tests/components/meltem_ventilation/test_module_purity.py). |
| ✅ | [`config-flow-test-coverage`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-flow-test-coverage) | [test_config_flow.py](../../tests/components/meltem_ventilation/test_config_flow.py), [test_options_flow.py](../../tests/components/meltem_ventilation/test_options_flow.py), and [test_subentry_flow.py](../../tests/components/meltem_ventilation/test_subentry_flow.py) test recovery from errors in the user, USB, options (all 5 menu paths), subentry, and reconfigure flows, as well as duplicate-gateway guards, under the CI `>= 99.5%` branch coverage gate. |
| ✅ | [`config-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-flow) | UI setup, field-level `data_description` text for every config, options, subentry, and repair flow field, and English and German (`en`, `de`) translations are provided. The gateway connection (serial path, or transport, host, and TCP port) is stored in `ConfigEntry.data`, each unit with its profile in a config subentry, and runtime options (request rate, sidebar dashboard toggle, building physics / DIN 1946-6, and filter maintenance reminders) in `ConfigEntry.options`. [strings.json](../../custom_components/meltem_ventilation/strings.json), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py), [migration.py](../../custom_components/meltem_ventilation/migration.py) |
| ✅ | [`dependency-transparency`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/dependency-transparency) | Dependencies are declared in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). The reviewed runtime dependency `modbus-connection` is available on PyPI and in a public repository with an OSI license, release tag, and CI. |
| ✅ | [`docs-actions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-actions) | The [control guide](../CONTROLS.md#service-actions), [dashboard guide](../DASHBOARD.md), [diagnostics guide](../DIAGNOSTICS.md#per-unit-self-test), and [automation examples](../AUTOMATION_EXAMPLES.md) document all 14 service actions (`set_airflow`, `set_cross_ventilation`, `export_dashboard_config`, `run_self_test`, `acknowledge_filter_check`, `sync_device_settings`, `copy_device_settings`, `get_schedule`, `set_schedule_point`, `delete_schedule_point`, `clear_schedule`, `copy_schedule`, `sync_gateway_time_settings`, and `reboot_gateway`) and their parameters and permissions. |
| ✅ | [`docs-triggers`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-triggers) | The [trigger guide](../TRIGGER_FILTER_CHANGE_DUE.md) explains `filter_change_due` target selection, `behavior`, and `for` with UI steps and YAML; `filter_check_recommended` is documented in [CONTROLS.md](../CONTROLS.md#filter-maintenance-and-reminders) and [AUTOMATION_EXAMPLES.md](../AUTOMATION_EXAMPLES.md), and [README.md](../../README.md) links to both. [automation.py](../../custom_components/meltem_ventilation/automation.py), [trigger.py](../../custom_components/meltem_ventilation/trigger.py) |
| ✅ | [`docs-conditions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-conditions) | The [condition guide](../CONDITION_FILTER_CHANGE_DUE.md) explains `filter_change_due` parameters (`behavior`, `for`) with UI steps and YAML; `filter_check_recommended` is documented in [CONTROLS.md](../CONTROLS.md#filter-maintenance-and-reminders) and [AUTOMATION_EXAMPLES.md](../AUTOMATION_EXAMPLES.md), and [README.md](../../README.md) links to both. [automation.py](../../custom_components/meltem_ventilation/automation.py), [condition.py](../../custom_components/meltem_ventilation/condition.py) |
| ✅ | [`docs-high-level-description`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-high-level-description) | The [README.md](../../README.md) explains the integration's purpose, manufacturer, gateway, product families, building physics, maintenance features, blueprints, and built-in dashboard. |
| ✅ | [`docs-installation-instructions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-installation-instructions) | The [README.md](../../README.md) explains the requirements (`Home Assistant >= 2026.12.3`) and Marketplace, HACS, and manual installation. |
| ✅ | [`docs-removal-instructions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-removal-instructions) | The [removal guide](../REMOVE_INTEGRATION.md) explains how to remove the config entry (or a single unit), clean up imported blueprints and custom cards, and uninstall through Marketplace, HACS, or manually. It is linked from the [README.md](../../README.md). |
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
| ✅ | [`action-exceptions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/action-exceptions) | Service actions raise translated `ServiceValidationError` on invalid targets, ranges, or active frost protection, translated `HomeAssistantError` on failed Modbus writes, and `Unauthorized` when non-admin interactive users invoke admin-only actions. [services.py](../../custom_components/meltem_ventilation/services.py), [write_controller.py](../../custom_components/meltem_ventilation/write_controller.py), [test_security_surface.py](../../tests/components/meltem_ventilation/test_security_surface.py) |
| ✅ | [`config-entry-unloading`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-entry-unloading) | Platforms are unloaded (including partial-setup rollback), running self-tests restore airflow before shutdown, persisted stores flush, and the coordinator and client shut down cleanly when the entry unloads. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py) |
| ✅ | [`docs-configuration-parameters`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-configuration-parameters) | The [README.md](../../README.md), [SETUP.md](../SETUP.md), and [CONTROLS.md](../CONTROLS.md) explain how to change the port, edit profiles, change the request rate, toggle the sidebar dashboard, configure building physics and filter reminders, and rescan the gateway. |
| ✅ | [`docs-installation-parameters`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-installation-parameters) | The [README.md](../../README.md) and [SETUP.md](../SETUP.md) explain the gateway, USB and TCP connections, requirements, port, and profile selection. |
| ✅ | [`entity-unavailable`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-unavailable) | Entities are marked unavailable when rooms are unavailable or read groups are stale. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`integration-owner`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/integration-owner) | `codeowners` is set in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). |
| ✅ | [`log-when-unavailable`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/log-when-unavailable) | Each room is logged once at Info level when it reaches the failure threshold or has been silent too long, and once when it recovers. The check runs after every read job of the room, so availability queries from entities, diagnostics, and system health have no side effects. Single failed read jobs and gateway backoff changes are logged at Debug level. [coordinator/](../../custom_components/meltem_ventilation/coordinator), [polling.py](../../custom_components/meltem_ventilation/polling.py), [test_coordinator_resilience.py](../../tests/components/meltem_ventilation/test_coordinator_resilience.py) |
| ✅ | [`parallel-updates`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/parallel-updates) | Entity platforms set `PARALLEL_UPDATES = 0`; serialization is handled centrally by the coordinator. Examples: [fan.py](../../custom_components/meltem_ventilation/fan.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py). |
| ➖ | [`reauthentication-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reauthentication-flow) | There are no credentials or authentication to renew. |
| ✅ | [`test-coverage`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-coverage) | CI enforces `>= 99.5%` Python branch coverage (`precision = 2`; `99.85%` measured on `custom_components/meltem_ventilation`, with `make coverage-tools` tracking `tools/` separately; [pyproject.toml](../../pyproject.toml)), Vitest V8 frontend coverage floors (`>= 98%` statements/functions/lines and `>= 96%` branches aggregate, plus `perFile` floors of `>= 96%` statements/functions/lines and `>= 90%` branches — up to `>= 98%` on `shared/`, `styles/`, and `*-styles.ts` in [vitest.config.ts](../../vitest.config.ts)), and real-Chromium Playwright Vitest Browser Mode Lit component tests ([vitest.browser.config.ts](../../vitest.browser.config.ts)) in [ci.yml](../../.github/workflows/ci.yml). |

## Gold

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/devices) | The gateway and configured ventilation units are registered as devices. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`diagnostics`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/diagnostics) | Cycle-safe diagnostics download with fail-closed recursive redaction of serial device paths, network hostnames/IPs (including link-local scoped IPv6 zone IDs and resolved socket endpoints in transport errors), `surface_temperature_entities`, and unit app setup codes; snapshots coordinator state (including `gateway_identity`, `gateway_clock`, `unit_diagnostics`, `self_test`, `building_physics`, and `filter_maintenance`) and bounds the live gateway probe to 10 s (skipping it on unload/shutdown), complemented by the admin-only redacted GitHub **Report a problem** builder. [diagnostics.py](../../custom_components/meltem_ventilation/diagnostics.py), [issue_report.py](../../custom_components/meltem_ventilation/issue_report.py) |
| ➖ | [`discovery-update-info`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/discovery-update-info) | Network bridges have no network discovery protocol (entered manually and updated through Reconfigure). USB discovery passes `updates={CONF_PORT: connection.port}` (for non-ignored entries) to `_abort_if_unique_id_configured` when matched, while the M-WRG-GW USB bridge exposes no path-independent hardware serial ID across USB adapters. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py) |
| ✅ | [`discovery`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/discovery) | USB discovery and gateway-based unit scanning are implemented. [manifest.json](../../custom_components/meltem_ventilation/manifest.json), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py) |
| ✅ | [`docs-data-update`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-data-update) | [DIAGNOSTICS.md](../DIAGNOSTICS.md) (linked from [README.md](../../README.md)) specifies the default rate of 4 requests/s and its range, documents the normal intervals for each data group, opt-in room/gateway polling, and the staggered scheduler, and explains the effects of more units, a lower rate, and transport backoff. [const.py](../../custom_components/meltem_ventilation/const.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), [coordinator/](../../custom_components/meltem_ventilation/coordinator) |
| ✅ | [`docs-examples`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-examples) | Four ready-to-import, schema- and runtime-tested blueprints under [blueprints/automation/meltem_ventilation/](../../blueprints/automation/meltem_ventilation/) ([test_blueprints.py](../../tests/components/meltem_ventilation/test_blueprints.py)) plus executable YAML automations in [AUTOMATION_EXAMPLES.md](../AUTOMATION_EXAMPLES.md) (linked from [README.md](../../README.md)), alongside the filter-change [trigger](../TRIGGER_FILTER_CHANGE_DUE.md) and [condition](../CONDITION_FILTER_CHANGE_DUE.md) guides. |
| ✅ | [`docs-known-limitations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-known-limitations) | The [README.md](../../README.md) identifies unverified hardware profiles and the need to select profiles manually as limitations. |
| ✅ | [`docs-supported-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-supported-devices) | The [README.md](../../README.md) lists the supported profiles and specifies which hardware has been tested. |
| ✅ | [`docs-supported-functions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-supported-functions) | The [README.md](../../README.md), [CONTROLS.md](../CONTROLS.md), and [DASHBOARD.md](../DASHBOARD.md) describe sensors, fan entities, modes, switches, thresholds, options, building physics, filter reminders, service actions, and custom cards. |
| ✅ | [`docs-troubleshooting`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-troubleshooting) | The [README.md](../../README.md) and [DIAGNOSTICS.md](../DIAGNOSTICS.md) provide a symptom troubleshooting table plus detailed guides for missing or unreachable units, port conflicts, MBAP bridges, read health, per-unit self-tests, recorder footprint, and logs. |
| ✅ | [`docs-use-cases`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-use-cases) | The usage description in the [README.md](../../README.md) and [DASHBOARD.md](../DASHBOARD.md) explains practical cases such as balanced or unbalanced operation, cross ventilation, sensor control, intensive ventilation, building-physics checks, and filter maintenance. |
| ⚠️ | [`dynamic-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/dynamic-devices) | The gateway's unit list is checked hourly, and unconfigured units raise an interactive fixable repair issue that probes and adds all new units in one step; **Add unit** also adds individual subentries. Units are not added without the user, because only the type plate settles the profile, and a wrong profile creates wrong entities and airflow scaling. [new_units.py](../../custom_components/meltem_ventilation/new_units.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py), [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) |
| ✅ | [`entity-category`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-category) | Diagnostic and configuration entities are categorized appropriately. [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py), [number.py](../../custom_components/meltem_ventilation/number.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [button.py](../../custom_components/meltem_ventilation/button.py) |
| ✅ | [`entity-device-class`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-device-class) | Appropriate device classes are used for sensors and binary sensors. [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py) |
| ✅ | [`entity-disabled-by-default`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-disabled-by-default) | Secondary configuration entities (persistent device settings, humidity/CO₂ curves, 230 V external input), derived helpers (`airflow_balance`, `dehumidification_possible`), diagnostic entities (`data_health`, `gateway_connected_devices`, RF, operating hours, cumulative counters), thermal power/energy, building-physics, and intermediate filter entities are disabled by default (~60 % fewer default entities per unit), while the built-in dashboard operates directly against the coordinator and disabled-by-default room RF, operating-hours, and `gateway_connected_devices` entities skip Modbus polling completely until enabled. [number.py](../../custom_components/meltem_ventilation/number.py), [switch.py](../../custom_components/meltem_ventilation/switch.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py), [test_optional_room_polling.py](../../tests/components/meltem_ventilation/test_optional_room_polling.py), [test_recorder_footprint.py](../../tests/components/meltem_ventilation/test_recorder_footprint.py) |
| ✅ | [`entity-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-translations) | Entity names, backend strings, and generated per-card frontend i18n modules (`frontend/src/generated/i18n/*.ts`) are localized in English and German (`en`, `de`) and enforced in CI (key parity, placeholder parity, Hassfest key/placeholder rules) by [sync_translations.py](../../tools/sync_translations.py). [en.json](../../custom_components/meltem_ventilation/translations/en.json), [de.json](../../custom_components/meltem_ventilation/translations/de.json), [locale/](../../custom_components/meltem_ventilation/locale) |
| ✅ | [`exception-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/exception-translations) | Integration-specific exception messages are localized in English and German (`en`, `de`). [strings.json](../../custom_components/meltem_ventilation/strings.json) |
| ✅ | [`icon-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/icon-translations) | Custom entity, service, trigger, and condition icons are defined in [icons.json](../../custom_components/meltem_ventilation/icons.json) (including state-aware mappings for domain-specific problem sensors), while standard device-class icons (temperature, humidity, CO2, VOC, power, energy, signal strength, connectivity, and generic problem) use Home Assistant defaults. |
| ✅ | [`reconfiguration-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reconfiguration-flow) | The gateway connection can be changed or switched among serial, raw RTU over TCP, and Modbus TCP/MBAP through Reconfigure; each unit profile can be changed through its subentry. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) |
| ✅ | [`repair-issues`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/repair-issues) | Two user-fixable cases raise translated repair issues: units the gateway reports but that are not set up with an interactive add-units fix flow ([new_units.py](../../custom_components/meltem_ventilation/new_units.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py)), and sensors of the selected profile that keep reporting no value (grouped per unit into one notice with an interactive profile-selection fix flow: [missing_sensors.py](../../custom_components/meltem_ventilation/missing_sensors.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py)). Both disappear once the cause is gone. Connection problems are reported during setup and through **Data health**. |
| ✅ | [`stale-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/stale-devices) | Deleting a unit subentry removes its device; a rescan removes the subentries of units the gateway no longer reports after the user confirms them, and setup removes devices of units that are no longer configured. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py) |

## Platinum

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`async-dependency`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/async-dependency) | Modbus communication uses asynchronous APIs; blocking serial path resolution, port discovery, and bundle metadata reads run in the executor, and `issue_report.py` caches manifest metadata at import time. [modbus_client.py](../../custom_components/meltem_ventilation/modbus_client.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [panel.py](../../custom_components/meltem_ventilation/frontend/panel.py), [issue_report.py](../../custom_components/meltem_ventilation/issue_report.py) |
| ➖ | [`inject-websession`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/inject-websession) | The integration does not use an HTTP dependency or web session. |
| ✅ | [`strict-typing`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/strict-typing) | [pyproject.toml](../../pyproject.toml) enforces `mypy --strict` plus extra strict error codes (`deprecated`, `exhaustive-match`, `ignore-without-code`, `possibly-undefined`, `redundant-self`, `truthy-bool`, `truthy-iterable`, `unimported-reveal`, `unused-awaitable`) across all integration modules (`custom_components/meltem_ventilation`), `tests`, and `tools`, with AST import-boundary guards ([test_module_purity.py](../../tests/components/meltem_ventilation/test_module_purity.py)) and runtime-data-typed `MeltemIntegrationConfigEntry`. The built-in frontend adds TypeScript `strict` (`noImplicitReturns`, `noUncheckedSideEffectImports`, `erasableSyntaxOnly`, `verbatimModuleSyntax`), Biome `noExplicitAny` / `noNonNullAssertion`, and code-generated Python↔TypeScript WebSocket schemas (`custom_components/meltem_ventilation/frontend/schemas.py` → `frontend/src/generated/ws_types.ts`, verified by [generate_ws_types.py](../../tools/generate_ws_types.py)). |

## Verification

Repository checks reflect the **December 31, 2026** baseline pinned to Home
Assistant `2026.12.3` and Python `3.14` (`uv.lock` + `package-lock.json`):

- **Python test suite:** `4,594` automated pytest cases across `81` Python
  modules under `custom_components/meltem_ventilation/` (`68` core + `13`
  `frontend/`, including POSIX pseudo-terminal RTU protocol tests in
  `test_serial_protocol.py`, `/dev/serial/by-id` symlink tests, `238` Syrupy
  snapshots in `test_snapshots.py` covering every entity, diagnostics export,
  and generated dashboard, AST import-boundary & purity guards across `23`
  HA-free modules (`16` pure domain + `7` I/O/clock) in
  `test_module_purity.py`, consolidated authorization/redaction/panel/Slave-1
  guardrail security tests in `test_security_surface.py`, schema- and
  runtime-validated blueprint tests in `test_blueprints.py`, WebSocket contract
  tests, frontend bundle-size budget checks, and repo-wide hygiene/metadata
  parity checks).
- **Python coverage gate:** CI enforces `>= 99.5%` branch coverage
  (`fail_under = 99.5`, `precision = 2`; `99.85%` measured on
  `custom_components/meltem_ventilation`) via `pytest --cov --cov-report=term`
  ([pyproject.toml](../../pyproject.toml)), with `make coverage-tools`
  measuring `tools/` branch coverage separately.
- **Frontend unit & coverage suite:** `538` Vitest unit tests (`happy-dom`,
  across `63` test files) covering `85` non-generated TypeScript modules under
  `frontend/src/` (including `9` ReactiveControllers), enforcing V8 aggregate
  (`>= 98%` statements/functions/lines, `>= 96%` branches) and per-file
  coverage floors (`>= 96%` statements/functions/lines and `>= 90%` branches
  overall; up to `>= 98%` across `shared/`, `styles/`, and `*-styles.ts`), plus
  CSS/DOM parity and Lit-free code-split build pipeline checks.
- **Frontend browser suite:** `15` real-Chromium Playwright Vitest Browser Mode
  test suites (`vitest.browser.config.ts`: `14` behavioral and WCAG
  accessibility suites on macOS/Linux plus `visual_regression.browser.test.ts`
  enforcing all `35` canonical `*-chromium-linux.png` visual regression
  baselines on Linux CI) verifying all `11` Lit custom cards, lazy
  `<mv-pairing-dialog>`, and Top-Layer Popover `<mv-tooltip>` rendering across
  mobile (`320px`/`360px`) and desktop viewports, Light/Dark themes, RTL
  layout, WCAG 2.2 AA semantics/targets/contrast, `prefers-reduced-motion`,
  `@media (forced-colors: active)`, and hover/focus interactions.
- **Static analysis & hygiene:** `ruff format --check`, `ruff check` (strict
  rule sets including `C4`, `PLE`, `PLW`, `RUF006`, `RUF022`, `SLOT`, `W`),
  `mypy --strict` across `custom_components`, `tests`, and `tools`, Biome
  (`format:check`, `noExplicitAny`, `noNonNullAssertion` outside tests,
  `noSkippedTests`), `tsc --noEmit`, non-mutating `build:check`,
  `check:js-syntax` (`node --check`), `tools/sync_translations.py --check`,
  `tools/generate_ws_types.py --check`, `tools/check_changed.py --hygiene`
  (CodeQL workflow, 40-char workflow action SHA pins, executable bits),
  `markdownlint-cli2` (`0.25.0`), Hassfest, Marketplace validation
  ([ci.yml](../../.github/workflows/ci.yml)), CodeQL
  ([codeql.yml](../../.github/workflows/codeql.yml)), weekly HA compatibility
  ([ha-compat.yml](../../.github/workflows/ha-compat.yml)), and external link
  checks ([link-check.yml](../../.github/workflows/link-check.yml)).

## Recommended next steps

1. **If pursuing a Core candidacy:** submit suitable brand assets to the central
   `core_integrations/meltem_ventilation` directory. The local
   [icon](../../custom_components/meltem_ventilation/brand/icon.png) can serve
   as a starting point; check the current brands repository requirements before
   submitting.
2. **Improve Gold:** decide whether a unit the gateway reports may be added
   automatically with a provisional profile, which would complete
   `dynamic-devices`; today a repair issue asks the user to add it.
