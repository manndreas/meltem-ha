# Home Assistant Integration Quality Scale

Repository review date: **December 18, 2026**.

This document records an internal assessment against the official
[Quality Scale](https://developers.home-assistant.io/docs/core/integration-quality-scale/),
[checklist](https://developers.home-assistant.io/docs/core/integration-quality-scale/checklist),
and [rules](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules).
It is not an official assessment by the Home Assistant Core team.

## Result

The integration is distributed through HACS as a community integration and
therefore formally belongs to the special **Custom** category. The Bronze,
Silver, Gold, and Platinum tiers are awarded to Core integrations. No
`quality_scale.yaml` defining a target or achieved tier is present.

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
| ✅ | [`action-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/action-setup) | `set_airflow` and `set_cross_ventilation` are registered in `async_setup`. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [services.py](../../custom_components/meltem_ventilation/services.py) |
| ✅ | [`appropriate-polling`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/appropriate-polling) | The coordinator limits the request rate, staggers read jobs, and uses backoff on transport failures. [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py), [polling.py](../../custom_components/meltem_ventilation/polling.py) |
| ❌ | [`brands`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/brands) | The HACS custom integration ships its [icon](../../custom_components/meltem_ventilation/brand/icon.png) and [logo](../../custom_components/meltem_ventilation/brand/logo.png) locally; no central brands pull request is needed for that. For a Core candidacy, an entry under [`core_integrations/meltem_ventilation`](https://github.com/home-assistant/brands/tree/master/core_integrations) is still required. |
| ✅ | [`common-modules`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/common-modules) | Shared responsibilities are split across modules such as [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), and [read_health.py](../../custom_components/meltem_ventilation/read_health.py). |
| ✅ | [`config-flow-test-coverage`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-flow-test-coverage) | The full test suite covers [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py) and [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py) at 100%, [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py) at 99%, and [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) at 97%. [test_config_flow.py](../../tests/components/meltem_ventilation/test_config_flow.py), [test_options_flow.py](../../tests/components/meltem_ventilation/test_options_flow.py), and [test_subentry_flow.py](../../tests/components/meltem_ventilation/test_subentry_flow.py) test recovery from errors in the user, USB, options, subentry, and reconfigure flows, as well as preventing the same gateway from being configured twice. |
| ✅ | [`config-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-flow) | UI setup, field-level `data_description` text for every config and options form field, and English, German, Spanish, French, Italian, Polish, Portuguese, Turkish, Ukrainian, and Arabic translations are provided. The gateway connection (legacy serial path or transport, host, and TCP port) is stored in `ConfigEntry.data`, each unit with its profile in a config subentry, and the request rate in `ConfigEntry.options`. The migration moves the existing rate from `data` to `options` without overwriting an existing options value. [strings.json](../../custom_components/meltem_ventilation/strings.json), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py), [migration.py](../../custom_components/meltem_ventilation/migration.py) |
| ✅ | [`dependency-transparency`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/dependency-transparency) | Dependencies are declared in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). The reviewed runtime dependency `modbus-connection` is available on PyPI and in a public repository with an OSI license, release tag, and CI. |
| ✅ | [`docs-actions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-actions) | The [control guide](../CONTROLS.md#service-actions) and [automation examples](../AUTOMATION_EXAMPLES.md) document `set_airflow` and `set_cross_ventilation` and their parameters. |
| ✅ | [`docs-triggers`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-triggers) | The [trigger guide](../TRIGGER_FILTER_CHANGE_DUE.md) explains its purpose and target selection, describes `behavior` and `for`, and includes UI steps and a usable YAML example. The [README.md](../../README.md) links to it. |
| ✅ | [`docs-conditions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-conditions) | The [condition guide](../CONDITION_FILTER_CHANGE_DUE.md) explains its purpose and parameters (`behavior`, `for`), and includes UI steps and a YAML example. The [README.md](../../README.md) links to it. |
| ✅ | [`docs-high-level-description`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-high-level-description) | The [README.md](../../README.md) explains the integration's purpose, manufacturer, gateway, and product families. |
| ✅ | [`docs-installation-instructions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-installation-instructions) | The [README.md](../../README.md) explains the requirements and HACS and manual installation. |
| ✅ | [`docs-removal-instructions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-removal-instructions) | The [removal guide](../REMOVE_INTEGRATION.md) explains how to remove the config entry and uninstall through HACS or manually. It is linked from the [README.md](../../README.md). |
| ✅ | [`entity-event-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-event-setup) | Entities register coordinator, on-demand read, and cumulative-diagnostics reset listeners in `async_added_to_hass` and tear them down via `self.async_on_remove`. [entity.py](../../custom_components/meltem_ventilation/entity.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [number.py](../../custom_components/meltem_ventilation/number.py) |
| ✅ | [`entity-unique-id`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-unique-id) | Unit and gateway entities receive stable unique IDs that include the config entry ID ([identifiers.py](../../custom_components/meltem_ventilation/identifiers.py)); the migration to config entry `2.1` moved existing entities to them. |
| ✅ | [`has-entity-name`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/has-entity-name) | The shared entity base class sets `has_entity_name`; the additional sensor sets it as well. [entity.py](../../custom_components/meltem_ventilation/entity.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py) |
| ✅ | [`runtime-data`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/runtime-data) | The coordinator and runtime data are managed through `ConfigEntry.runtime_data`. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [models.py](../../custom_components/meltem_ventilation/models.py) |
| ✅ | [`test-before-configure`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-before-configure) | The config flow validates the port and scans and probes the gateway before creating the entry. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py) |
| ✅ | [`test-before-setup`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-before-setup) | The gateway is validated during setup, and the initial reads are started. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py) |
| ✅ | [`unique-config-entry`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/unique-config-entry) | The serial port or normalized network endpoint (`rtu-over-tcp://host:port` or `modbus-tcp://host:port`) is used as the unique ID, and `single_config_entry` is set in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). |

The `config-flow` rule also includes the requirements to provide context for
input fields through `data_description` and to use `ConfigEntry.data` and
`ConfigEntry.options` appropriately. Both are met; the test
[`test_all_config_flow_fields_have_descriptions`](../../tests/components/meltem_ventilation/test_entity_descriptions.py)
checks the descriptions for every config and options flow field.

## Silver

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`action-exceptions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/action-exceptions) | Service actions raise translated `ServiceValidationError` on invalid targets, ranges, or active frost protection and translated `HomeAssistantError` on failed Modbus writes. [services.py](../../custom_components/meltem_ventilation/services.py), [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py) |
| ✅ | [`config-entry-unloading`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/config-entry-unloading) | Platforms are unloaded and the coordinator and client are shut down when the entry is unloaded. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py) |
| ✅ | [`docs-configuration-parameters`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-configuration-parameters) | The [README.md](../../README.md) explains how to change the port, edit profiles, change the request rate, and rescan the gateway. |
| ✅ | [`docs-installation-parameters`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-installation-parameters) | The [README.md](../../README.md) explains the gateway, USB connection, requirements, port, and profile selection. |
| ✅ | [`entity-unavailable`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-unavailable) | Entities are marked unavailable when rooms are unavailable or read groups are stale. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`integration-owner`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/integration-owner) | `codeowners` is set in [manifest.json](../../custom_components/meltem_ventilation/manifest.json). |
| ✅ | [`log-when-unavailable`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/log-when-unavailable) | Each room is logged once at Info level when it reaches the failure threshold or has been silent too long, and once when it recovers. The check runs after every read job of the room, so availability queries from entities, diagnostics, and system health have no side effects. Single failed read jobs and gateway backoff changes are logged at Debug level. [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py), [test_coordinator_and_config_helpers.py](../../tests/components/meltem_ventilation/test_coordinator_and_config_helpers.py) |
| ✅ | [`parallel-updates`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/parallel-updates) | Entity platforms set `PARALLEL_UPDATES = 0`; serialization is handled centrally by the coordinator. Examples: [fan.py](../../custom_components/meltem_ventilation/fan.py), [sensor.py](../../custom_components/meltem_ventilation/sensor.py). |
| ➖ | [`reauthentication-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reauthentication-flow) | There are no credentials or authentication to renew. |
| ✅ | [`test-coverage`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/test-coverage) | The CI test run fails below 98% statement and branch coverage ([ci.yml](../../.github/workflows/ci.yml), threshold in [pyproject.toml](../../pyproject.toml)). The full POSIX test run reaches 99.14% total statement and branch coverage (30 of 47 modules at 100%, including [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py), [migration.py](../../custom_components/meltem_ventilation/migration.py), [modbus_helpers.py](../../custom_components/meltem_ventilation/modbus_helpers.py), and [services.py](../../custom_components/meltem_ventilation/services.py)). |

## Gold

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/devices) | The gateway and configured ventilation units are registered as devices. [entity.py](../../custom_components/meltem_ventilation/entity.py) |
| ✅ | [`diagnostics`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/diagnostics) | Diagnostics are implemented with fail-closed redaction of serial device paths, network hostnames/IPs (case-insensitive and trailing-dot aware), entry titles, and unit app setup codes; coordinator state is snapshotted before a 10-second-bounded live gateway discovery probe. [diagnostics.py](../../custom_components/meltem_ventilation/diagnostics.py) |
| ➖ | [`discovery-update-info`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/discovery-update-info) | Network bridges have no network discovery protocol (entered manually and updated through Reconfigure). USB discovery passes `updates={CONF_PORT: normalized_port}` in `_abort_if_unique_id_configured` when matched, while the M-WRG-GW USB bridge exposes no path-independent hardware serial ID across USB adapters. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py) |
| ✅ | [`discovery`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/discovery) | USB discovery and gateway-based unit scanning are implemented. [manifest.json](../../custom_components/meltem_ventilation/manifest.json), [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [flow_helpers.py](../../custom_components/meltem_ventilation/flow_helpers.py) |
| ✅ | [`docs-data-update`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-data-update) | [DIAGNOSTICS.md](../DIAGNOSTICS.md) (linked from [README.md](../../README.md)) specifies the default rate of 4 requests/s and its range, documents the normal intervals for each data group and the staggered scheduler, and explains the effects of more units, a lower rate, and transport backoff. [const.py](../../custom_components/meltem_ventilation/const.py), [polling.py](../../custom_components/meltem_ventilation/polling.py), [coordinator.py](../../custom_components/meltem_ventilation/coordinator.py) |
| ✅ | [`docs-examples`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-examples) | [AUTOMATION_EXAMPLES.md](../AUTOMATION_EXAMPLES.md) (linked from [README.md](../../README.md)) contains executable YAML automations for intensive ventilation while a room is occupied, scheduled quick modes, and read-health notifications; the filter-change [trigger](../TRIGGER_FILTER_CHANGE_DUE.md) and [condition](../CONDITION_FILTER_CHANGE_DUE.md) guides include additional reminder examples. |
| ✅ | [`docs-known-limitations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-known-limitations) | The [README.md](../../README.md) identifies unverified hardware profiles and the need to select profiles manually as limitations. |
| ✅ | [`docs-supported-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-supported-devices) | The [README.md](../../README.md) lists the supported profiles and specifies which hardware has been tested. |
| ✅ | [`docs-supported-functions`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-supported-functions) | The [README.md](../../README.md) describes sensors, fan entities, modes, switches, thresholds, and options. |
| ✅ | [`docs-troubleshooting`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-troubleshooting) | The [README.md](../../README.md) provides help for missing or unreachable units, port conflicts, and logs. |
| ✅ | [`docs-use-cases`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/docs-use-cases) | The usage description in the [README.md](../../README.md) explains practical cases such as balanced or unbalanced operation, sensor control, and intensive ventilation. |
| ⚠️ | [`dynamic-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/dynamic-devices) | The gateway's unit list is checked hourly, and a unit that is not set up raises a repair issue; **Add unit** adds it as a subentry. Units are not added without the user, because only the type plate settles the profile, and a wrong profile creates wrong entities and airflow scaling. [new_units.py](../../custom_components/meltem_ventilation/new_units.py), [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) |
| ✅ | [`entity-category`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-category) | Diagnostic and configuration entities are categorized appropriately. [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py), [number.py](../../custom_components/meltem_ventilation/number.py) |
| ✅ | [`entity-device-class`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-device-class) | Appropriate device classes are used for sensors and binary sensors. [sensor.py](../../custom_components/meltem_ventilation/sensor.py), [binary_sensor.py](../../custom_components/meltem_ventilation/binary_sensor.py) |
| ✅ | [`entity-disabled-by-default`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-disabled-by-default) | Less central diagnostic and operating-hours entities are disabled by default. [sensor.py](../../custom_components/meltem_ventilation/sensor.py) |
| ✅ | [`entity-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/entity-translations) | Entity names are localized in English, German, Spanish, French, Italian, Polish, Portuguese, Turkish, Ukrainian, and Arabic. [en.json](../../custom_components/meltem_ventilation/translations/en.json), [de.json](../../custom_components/meltem_ventilation/translations/de.json), [es.json](../../custom_components/meltem_ventilation/translations/es.json), [fr.json](../../custom_components/meltem_ventilation/translations/fr.json), [it.json](../../custom_components/meltem_ventilation/translations/it.json), [pl.json](../../custom_components/meltem_ventilation/translations/pl.json), [pt.json](../../custom_components/meltem_ventilation/translations/pt.json), [tr.json](../../custom_components/meltem_ventilation/translations/tr.json), [uk.json](../../custom_components/meltem_ventilation/translations/uk.json), [ar.json](../../custom_components/meltem_ventilation/translations/ar.json) |
| ✅ | [`exception-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/exception-translations) | Integration-specific exception messages are localized in all 10 supported languages (`ar`, `de`, `en`, `es`, `fr`, `it`, `pl`, `pt`, `tr`, `uk`). [strings.json](../../custom_components/meltem_ventilation/strings.json) |
| ✅ | [`icon-translations`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/icon-translations) | Custom entity, service, trigger, and condition icons are defined in [icons.json](../../custom_components/meltem_ventilation/icons.json) (including state-aware mappings for domain-specific problem sensors), while standard device-class icons (temperature, humidity, CO2, VOC, power, energy, signal strength, connectivity, and generic problem) use Home Assistant defaults. |
| ✅ | [`reconfiguration-flow`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/reconfiguration-flow) | The gateway connection can be changed or switched among serial, raw RTU over TCP, and Modbus TCP/MBAP through Reconfigure; each unit profile can be changed through its subentry. [config_flow.py](../../custom_components/meltem_ventilation/config_flow.py), [subentry_flow.py](../../custom_components/meltem_ventilation/subentry_flow.py) |
| ✅ | [`repair-issues`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/repair-issues) | Two user-fixable cases raise translated repair issues: units the gateway reports but that are not set up ([new_units.py](../../custom_components/meltem_ventilation/new_units.py)), and a sensor of the selected profile that keeps reporting no value, which usually means a wrong profile and offers an interactive profile-selection repair flow ([missing_sensors.py](../../custom_components/meltem_ventilation/missing_sensors.py), [repairs.py](../../custom_components/meltem_ventilation/repairs.py)). Both disappear once the cause is gone. Connection problems are reported during setup and through Read health. |
| ✅ | [`stale-devices`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/stale-devices) | Deleting a unit subentry removes its device; a rescan removes the subentries of units the gateway no longer reports after the user confirms them, and setup removes devices of units that are no longer configured. [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py), [options_flow.py](../../custom_components/meltem_ventilation/options_flow.py) |

## Platinum

| Status | Rule | Assessment and evidence |
| --- | --- | --- |
| ✅ | [`async-dependency`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/async-dependency) | Modbus communication uses asynchronous APIs; blocking path resolution is moved to an executor. [modbus_client.py](../../custom_components/meltem_ventilation/modbus_client.py), [`__init__.py`](../../custom_components/meltem_ventilation/__init__.py) |
| ➖ | [`inject-websession`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/inject-websession) | The integration does not use an HTTP dependency or web session. |
| ✅ | [`strict-typing`](https://developers.home-assistant.io/docs/core/integration-quality-scale/rules/strict-typing) | [pyproject.toml](../../pyproject.toml) enables mypy strict mode; the integration uses the runtime-data-typed `MeltemIntegrationConfigEntry`. Unneeded `type: ignore[override]` directives were removed; the executor return value is narrowed to `str` at the Home Assistant boundary based on the typed worker. [models.py](../../custom_components/meltem_ventilation/models.py) |

## Verification

Tests and static checks were last run on December 18, 2026, on macOS (POSIX)
with Python 3.14.8 and the test dependencies pinned by the repository:

- **Coverage run:** 1,896 passed and 0 skipped (including the POSIX
  pseudo-terminal RTU protocol tests in `test_serial_protocol.py`, the
  `/dev/serial/by-id` symlink tests, and 153 snapshot tests covering every
  entity and the diagnostics download).
- **Overall test coverage:** 99.14% of statements and branches; CI enforces at
  least 98%. 30 of 47 modules are at 100%; only two modules are below 98%:
  `binary_sensor.py` (97%) and `subentry_flow.py` (97%).
- **Flows:** `config_flow.py`, `options_flow.py`, and `migration.py` at 100% of
  statements and branches, `flow_helpers.py` at 99%, and `subentry_flow.py` at
  97%.
- **Ruff:** `ruff format --check` and `ruff check` passed for
  `custom_components`, `tests`, and `tools`.
- **mypy --strict:** no findings in 47 source files; the Home Assistant
  executor's `Any` return value is treated as `str` at the call boundary based
  on the annotated worker result.
- **Pyright 1.1.414 (standard mode):** passed locally with zero errors and
  warnings across `custom_components`, `tests`, and `tools`. The entity modules
  disable only `reportIncompatibleVariableOverride`, because Home Assistant
  types entity state as `cached_property` while the integration overrides it
  with plain properties.
- **Markdownlint, Hassfest, and HACS validation:** `markdownlint-cli2` 0.24.0
  passed locally; Hassfest and HACS validation are configured in
  [ci.yml](../../.github/workflows/ci.yml).

The coverage figures come from `pytest --cov --cov-report=term`, the command
CI runs; the measured source and the threshold are configured in
[pyproject.toml](../../pyproject.toml).

## Recommended next steps

1. **If pursuing a Core candidacy:** submit suitable brand assets to the central
   `core_integrations/meltem_ventilation` directory. The local
   [icon](../../custom_components/meltem_ventilation/brand/icon.png) can serve
   as a starting point; check the current brands repository requirements before
   submitting.
2. **Improve Gold:** decide whether a unit the gateway reports may be added
   automatically with a provisional profile, which would complete
   `dynamic-devices`; today a repair issue asks the user to add it.
