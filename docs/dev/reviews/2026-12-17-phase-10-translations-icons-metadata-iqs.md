# Phase 10 Review: Translations, Icons, Metadata & Integration Quality Scale

Review date: **2026-12-17**
Branch: `chore/comprehensive-review` (baseline after Phase 09 commit `7d2c77b`)
Scope:

- `custom_components/meltem_ventilation/manifest.json` (35 lines)
- `hacs.json` (6 lines)
- `custom_components/meltem_ventilation/icons.json` (185 lines)
- `custom_components/meltem_ventilation/strings.json` (796 lines)
- `custom_components/meltem_ventilation/translations/{ar,de,en,es,fr,it,pl,pt,tr,uk}.json` (10 locales, 796 lines each)
- `custom_components/meltem_ventilation/brand/{icon,logo}.png`
- `docs/dev/INTEGRATION_QUALITY_SCALE.md` (178 lines)
- Cross-references in `config_flow.py`, `options_flow.py`, `subentry_flow.py`, `flow_helpers.py`, `repairs.py`, `services.py`, `services.yaml`, `triggers.yaml`, `conditions.yaml`, `system_health.py`, `sensor.py`, `binary_sensor.py`, `number.py`, `entity.py`
- Tests: `tests/components/meltem_ventilation/test_entity_descriptions.py`, `test_snapshots.py`

## Summary

Phase 10 audited all localization assets (10 locales + `strings.json`), icon translations, integration and HACS metadata, local brand assets, and the internal Home Assistant Integration Quality Scale (IQS) assessment. The foundation is remarkably strong:

- `manifest.json` follows Hassfest key ordering (`domain`, `name`, then alphabetical), declares `"single_config_entry": true`, `"integration_type": "hub"`, `"iot_class": "local_polling"`, `"dependencies": ["modbus"]` (used for `async_get_unit` / `async_get_temporary_unit`), `"categories": ["climate.fans_ventilation"]`, and uppercase 4-hex USB matchers (`vid: "10AC"`, `pid: "010A"`).
- `hacs.json` matches the pinned Home Assistant `2026.11.0` target in `requirements-test.txt`.
- `translations/en.json` matches `strings.json` verbatim, all 10 locales have 100% key and placeholder parity (including placeholder multiplicity and proper RTL arrow typography `←` in Arabic), and all 4 HVAC airstreams (exhaust, outdoor, extract, supply) are translated consistently across all 10 locales.
- All 54 Home Assistant `2026.11.0` IQS rules are accounted for in `docs/dev/INTEGRATION_QUALITY_SCALE.md`.

The audit identified **9 findings** across P2–P4 (no P0 or P1 findings):

- **3 P2 (High):**
  - `icons.json` overrides 7 binary sensors that have state-aware Home Assistant device classes (`CONNECTIVITY` and `PROBLEM`) with single static `"default"` icons, causing healthy units (`off`) to display alert icons (`mdi:alert-circle-outline`, `mdi:fan-alert`, `mdi:wifi-alert`) and disconnected/connected entities to share the identical `mdi:connection` icon.
  - `options.step.init.description` in `strings.json` and all 10 translation files tells users to select **"Reconfigure"** on a unit subentry, even though `config_subentries.unit.initiate_flow.reconfigure` overrides that action's label to **"Change profile"** (and its localized equivalents).
  - `docs/dev/INTEGRATION_QUALITY_SCALE.md` misclassifies `entity-event-setup` as `➖ Not applicable` (should be `✅ Met`), gives an inaccurate rationale for `discovery-update-info` (confusing connection-info rediscovery updates with gateway software updates), contradicts `icons.json` on `icon-translations`, and reports stale verification numbers from December 1, 2026.
- **5 P3 (Medium / Low):**
  - `icons.json` omits custom icons for the two non-device-class sensors (`modbus_device_path`, `modbus_slave_id`, which fall back to `mdi:eye`) and omits the HA `2026.11` `triggers` and `conditions` icon sections for `filter_change_due`.
  - Entity keys in `icons.json` (`entity.binary_sensor` and `entity.sensor`) are not sorted alphabetically.
  - `translations/de.json` leaves `"Last-seen"` untranslated in `entity.sensor.rf_last_seen_age_seconds.name` (`"RF-Last-seen-Alter"`), mixes German compound hyphenation (`"Meltem App"` vs `"Meltem-App"`, `"M-WRG-GW Gateway"` vs `"Meltem-Gateway"`, `"Meltem M-WRG Geräte"` vs `"Meltem-Geräte"`), mixes `"Home-Assistant-Log"` with `"Home-Assistant-Protokoll"`, and switches from informal `"du"` to impersonal `"Bitte ..."` in two exception messages.
  - `config_flow.py` falls back to hardcoded English strings (`"Unknown"`, `"Unknown USB device"`) in `confirm_usb` `description_placeholders`, which appear untranslated inside non-English UIs.
  - `brand/logo.png` (256×256, 12.3 KB RGBA) is visually identical to `brand/icon.png` (256×256, 1.6 KB indexed PNG) and no high-DPI 512×512 `icon@2x.png` exists *(informational — requires source vector artwork, no blind upscaling)*.
- **1 P4 (Tests):**
  - `test_entity_descriptions.py` does not verify `triggers.yaml` / `conditions.yaml` / `system_health.py` / `exceptions` / `issues` translation parity, placeholder multiplicity, UI cross-reference parity across locales, `manifest.json` / `hacs.json` Hassfest invariants, or semantic `icons.json` invariants (currently it only asserts a verbatim copy of the `icons.json` dictionary).

## Findings

### P2-1 — State-blind static icon overrides on `CONNECTIVITY` and `PROBLEM` binary sensors

- **Severity:** P2 — High (misleading UI state indicators on healthy and disconnected entities)
- **Locations:**
  - [icons.json](../../../custom_components/meltem_ventilation/icons.json#L3-L34) (`entity.binary_sensor`)
  - [binary_sensor.py](../../../custom_components/meltem_ventilation/binary_sensor.py#L40-L154) (`device_class=BinarySensorDeviceClass.PROBLEM` / `CONNECTIVITY`)
- **Problem:**
  - Home Assistant Core defines dynamic state-aware icons for `BinarySensorDeviceClass.CONNECTIVITY` (`mdi:close-network-outline` when `off`, `mdi:check-network-outline` when `on`) and `BinarySensorDeviceClass.PROBLEM` (`mdi:check-circle` when `off`, `mdi:alert-circle` when `on`).
  - `icons.json` currently overrides 7 of these binary sensors with a single static `"default"` icon and no `"state"` mapping:
    - `connectivity` and `gateway_connectivity` (`CONNECTIVITY`): `{"default": "mdi:connection"}` — shows the exact same icon whether reachable or unreachable.
    - `error_status`, `device_fault`, and `value_error_status` (`PROBLEM`): `{"default": "mdi:alert-circle-outline"}` — displays three alert icons on every healthy unit even when state is `off` (OK).
    - `data_health` (`PROBLEM`): `{"default": "mdi:fan-alert"}` — displays a fan-alert icon even when read health is healthy (`off`).
    - `rf_comm_status` (`PROBLEM`): `{"default": "mdi:wifi-alert"}` — displays a Wi-Fi alert icon even when RF communication is healthy (`off`).
- **Concrete impact:** Users inspecting healthy ventilation units in Home Assistant see persistent alert icons across diagnostic and status entities, and cannot tell connectivity state from the icon shape alone.
- **Proposed fix:**
  1. Remove `connectivity`, `gateway_connectivity`, `error_status`, `device_fault`, and `value_error_status` from `icons.json` so Home Assistant's built-in state-aware `CONNECTIVITY` and `PROBLEM` icons apply automatically.
  2. Give domain-specific problem sensors explicit state-aware mappings using verified MDI icons:
     - `data_health`: `{"default": "mdi:fan", "state": {"on": "mdi:fan-alert"}}`
     - `rf_comm_status`: `{"default": "mdi:wifi-check", "state": {"on": "mdi:wifi-alert"}}`
  3. Keep `filter_change_due` (`mdi:air-filter`), `dehumidification_possible` (`mdi:water-check-outline`), and `frost_protection_active` (`mdi:snowflake-thermometer`), which are neutral or have `device_class=None`.

### P2-2 — `options.step.init.description` names the wrong subentry action across all 10 locales

- **Severity:** P2 — High (user-facing UI instruction mismatch in every supported language)
- **Locations:**
  - [strings.json](../../../custom_components/meltem_ventilation/strings.json#L132) vs [strings.json](../../../custom_components/meltem_ventilation/strings.json#L713)
  - `custom_components/meltem_ventilation/translations/{ar,de,en,es,fr,it,pl,pt,tr,uk}.json`
- **Problem:**
  - In `strings.json` line 713, `config_subentries.unit.initiate_flow.reconfigure` sets the subentry overflow-menu label to `"Change profile"` (`"Profil ändern"` in German, `"Cambiar perfil"` in Spanish, `"Modifier le profil"` in French, `"Cambia profilo"` in Italian, `"Zmień profil"` in Polish, `"Alterar perfil"` in Portuguese, `"Profili değiştir"` in Turkish, `"Змінити профіль"` in Ukrainian, `"تغيير الملف التعريفي"` in Arabic).
  - Yet `options.step.init.description` in all 10 locales instructs users to click **"Reconfigure"** (`"use Reconfigure on that unit"`, `"über „Neu konfigurieren“ an diesem Gerät"`, etc.) on the unit—a menu item label that does not exist on unit subentries (only on the parent gateway entry).
- **Concrete impact:** Users opening Options to change a single unit's profile are directed to look for a `"Reconfigure"` button on the unit subentry instead of the actual `"Change profile"` action.
- **Proposed fix:** Update `options.step.init.description` in `strings.json` and all 10 `translations/*.json` files so every locale references its exact localized `config_subentries.unit.initiate_flow.reconfigure` label (e.g., EN: `To change the profile of a single unit, use **Change profile** on that unit.`, DE: `Das Profil eines einzelnen Geräts änderst du über **Profil ändern** an diesem Gerät.`).

### P2-3 — Inaccurate IQS rule classifications and stale verification evidence

- **Severity:** P2 — High (misleading internal compliance documentation)
- **Locations:**
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L3) (review date)
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L59) (`config-flow-test-coverage`)
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L68) (`entity-event-setup`)
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L95) (`test-coverage`)
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L102-L103) (`diagnostics`, `discovery-update-info`)
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L117-L118) (`exception-translations`, `icon-translations`)
  - [INTEGRATION_QUALITY_SCALE.md](../INTEGRATION_QUALITY_SCALE.md#L131-L167) (`Verification`)
- **Problem:**
  1. **`entity-event-setup` (Bronze) is marked `➖ Not applicable`**, claiming the integration does not subscribe to entity events requiring lifecycle registration. In reality, entities register runtime callbacks and on-demand read subscriptions in `async_added_to_hass()` and unregister them via `self.async_on_remove(...)` ([entity.py](../../../custom_components/meltem_ventilation/entity.py#L117-L120), [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L724-L775), [number.py](../../../custom_components/meltem_ventilation/number.py#L200-L206)). The rule is **`✅ Met`**.
  2. **`discovery-update-info` (Gold) gives the wrong rationale**, stating `"The integration does not discover gateway software updates."` In Home Assistant IQS, `discovery-update-info` refers to updating a config entry's connection/network information (such as host IP or serial port) when an already-configured device is rediscovered—not firmware/software updates. The rule remains `➖ Not applicable`, but for the actual reason: manual TCP bridges have no network discovery protocol (no Zeroconf/SSDP/DHCP), and USB discovery already passes `updates={CONF_PORT: normalized_port}` in `_abort_if_unique_id_configured` ([config_flow.py](../../../custom_components/meltem_ventilation/config_flow.py#L140)) because the M-WRG-GW USB bridge exposes no path-independent hardware serial ID.
  3. **`icon-translations` (Gold)** claims `"device-class icons are left to Home Assistant defaults"`, which contradicted `icons.json` (which overrode 24 device-class entities and omitted 2 non-device-class sensors plus triggers/conditions).
  4. **`diagnostics` (Gold)** omits Phase 09 hardening (`entry.title` redaction, fail-closed `connection_secret`, bounded 10 s live discovery timeout after snapshotting coordinator state), and **`exception-translations` (Gold)** only cites `strings.json` and `de.json` rather than all 10 translated locales.
  5. **`Verification`, `config-flow-test-coverage`, and `test-coverage`** still cite December 1, 2026 numbers (`1,611 passed and 25 skipped`, `98.2%`, `32 Markdown files`) instead of the current post-review suite (`1,848+ passed`, `0 skipped` on POSIX, `98.7%+` branch coverage).
- **Concrete impact:** Maintainers and potential Core reviewers reading `INTEGRATION_QUALITY_SCALE.md` get incorrect rule rationales and outdated verification data.
- **Proposed fix:** Update all five areas in `docs/dev/INTEGRATION_QUALITY_SCALE.md` with accurate rule classifications, evidence, and freshly measured test/coverage/lint metrics after Phase 10 implementation.

### P3-1 — Missing icons for non-device-class sensors and `filter_change_due` trigger/condition

- **Severity:** P3 — Medium (generic fallback icons in entity lists and automation editor)
- **Locations:**
  - [icons.json](../../../custom_components/meltem_ventilation/icons.json#L85-L185)
  - [sensor.py](../../../custom_components/meltem_ventilation/sensor.py#L510-L535) (`MODBUS_DEVICE_PATH_DESCRIPTION`, `MODBUS_SLAVE_ID_DESCRIPTION`)
  - [triggers.yaml](../../../custom_components/meltem_ventilation/triggers.yaml), [conditions.yaml](../../../custom_components/meltem_ventilation/conditions.yaml)
- **Problem:**
  1. `sensor.modbus_device_path` and `sensor.modbus_slave_id` have `device_class=None` and no entry in `icons.json`, so Home Assistant displays the generic `mdi:eye` icon for both.
  2. Home Assistant `2026.11` natively supports top-level `triggers` and `conditions` sections in `icons.json` (used by 51 Core integrations, including device integrations such as `fumis`), but `meltem_ventilation/icons.json` omits `triggers.filter_change_due` and `conditions.filter_change_due`.
- **Proposed fix:** Add `entity.sensor.modbus_device_path` (`{"default": "mdi:connection"}`), `entity.sensor.modbus_slave_id` (`{"default": "mdi:numeric"}`), `triggers.filter_change_due` (`{"trigger": "mdi:air-filter"}`), and `conditions.filter_change_due` (`{"condition": "mdi:air-filter"}`) to `icons.json` (all verified MDI icons present in Home Assistant Core).

### P3-2 — Unsorted keys in `icons.json`

- **Severity:** P3 — Low (maintainability and diff noise)
- **Locations:**
  - [icons.json](../../../custom_components/meltem_ventilation/icons.json#L28) (`entity.binary_sensor.device_fault`)
  - [icons.json](../../../custom_components/meltem_ventilation/icons.json#L92-L121) (`entity.sensor.app_setup_code`, `gateway_airflow_delta`, `gateway_extract_air_flow`)
- **Problem:** `entity.binary_sensor` and `entity.sensor` keys are out of alphabetical order, making manual inspection harder and inconsistent with Home Assistant Core `icons.json` formatting.
- **Proposed fix:** Sort all top-level and nested key mappings in `icons.json` alphabetically and enforce alphabetical order in unit tests.

### P3-3 — German localization polish in `translations/de.json`

- **Severity:** P3 — Low (untranslated English fragment, compound hyphenation, and register inconsistency)
- **Locations:**
  - [de.json](../../../custom_components/meltem_ventilation/translations/de.json#L57-L58) (`Meltem Modbus Gateway`, `M-WRG-GW Gateway`, `Meltem App`)
  - [de.json](../../../custom_components/meltem_ventilation/translations/de.json#L120) (`Home-Assistant-Log`) vs [de.json](../../../custom_components/meltem_ventilation/translations/de.json#L546) (`Home-Assistant-Protokoll`)
  - [de.json](../../../custom_components/meltem_ventilation/translations/de.json#L307) (`RF-Last-seen-Alter`)
  - [de.json](../../../custom_components/meltem_ventilation/translations/de.json#L549-L552) (`Bitte erneut versuchen`, `Bitte den Volumenstrom ... setzen`)
- **Problem:**
  1. `entity.sensor.rf_last_seen_age_seconds.name` is `"RF-Last-seen-Alter"`, leaving English `"Last-seen"` untranslated (every other non-English locale translated it cleanly into its native language).
  2. Compound nouns mix unhyphenated and hyphenated forms: `"Meltem App"` (line 58) vs `"Meltem-App"` (lines 22, 790); `"M-WRG-GW Gateway"` (lines 58, 118, 207) and `"Meltem Modbus Gateway"` (line 57) vs `"Meltem-Gateway"` elsewhere; `"Home-Assistant-Log"` (line 120) vs `"Home-Assistant-Protokoll"` (line 546).
  3. `exceptions.opposite_airflow_unknown.message` and `exceptions.airflow_unknown.message` use impersonal `"Bitte ..."` infinitives while all other strings in `de.json` use informal `"du"` imperative (`"Prüfe"`, `"Wähle"`, `"Gib"`).
- **Proposed fix:**
  1. Translate `rf_last_seen_age_seconds.name` to `"Zeit seit letztem RF-Signal"`.
  2. Standardize `"Meltem-App"`, `"M-WRG-GW-Gateway"`, `"Meltem-Modbus-Gateway"`, and `"Home-Assistant-Protokoll"` across `de.json`.
  3. Align `exceptions.opposite_airflow_unknown` and `exceptions.airflow_unknown` to the same `"du"` imperative tone (`"Versuche es erneut, sobald das Gerät seinen Volumenstrom meldet."` / `"Setze den Volumenstrom stattdessen über die Lüfter-Entitäten."`).

### P3-4 — Hardcoded English fallback placeholders in USB discovery flow

- **Severity:** P3 — Low (untranslated English words in non-English USB confirmation dialogs)
- **Locations:**
  - [config_flow.py](../../../custom_components/meltem_ventilation/config_flow.py#L143-L147) (`async_step_usb`)
  - [config_flow.py](../../../custom_components/meltem_ventilation/config_flow.py#L182-L187) (`_show_confirm_usb_form`)
- **Problem:** When `UsbServiceInfo.manufacturer` or `description` is `None` (or when `_show_confirm_usb_form` falls back without `_usb_title_placeholders`), `config_flow.py` injects literal English `"Unknown"` and `"Unknown USB device"` into `description_placeholders`, producing mixed-language dialogs such as `"(Unknown, Unknown USB device)"` in German, Spanish, Arabic, etc.
- **Proposed fix:** Replace the hardcoded English fallbacks with a language-neutral placeholder (`"—"`), so missing USB descriptor fields never inject untranslated English prose into non-English UIs.

### P3-5 — Duplicate `brand/logo.png` and missing `@2x` high-DPI brand icon (Informational / Deferred)

- **Severity:** P3 — Low (informational asset quality note; no code change)
- **Locations:**
  - [icon.png](../../../custom_components/meltem_ventilation/brand/icon.png) (256×256, 1,603 bytes, 4-bit indexed PNG)
  - [logo.png](../../../custom_components/meltem_ventilation/brand/logo.png) (256×256, 12,334 bytes, 8-bit RGBA PNG)
- **Observation:** `brand/logo.png` is visually identical to `brand/icon.png` (both are the 256×256 square Meltem "M" mark, differing only in PNG encoding), and no 512×512 `icon@2x.png` asset is shipped. Home Assistant's Brands Proxy API (`homeassistant/components/brands/const.py`) already defines fallback chains (`logo.png` → `icon.png`, `icon@2x.png` → `icon.png`), so the current files work properly in Home Assistant `2026.11`. Generating a crisp 512×512 `icon@2x.png` (or a horizontal wordmark `logo.png`) requires original vector source artwork rather than upscaling the 256×256 PNG; left as an informational asset note for a future design pass.

### P4-1 — Metadata, translation cross-reference, and icon invariant gaps in `test_entity_descriptions.py`

- **Severity:** P4 — Tests (missing guardrails against future localization/metadata regressions)
- **Locations:**
  - [test_entity_descriptions.py](../../../tests/components/meltem_ventilation/test_entity_descriptions.py#L509-L755) (`TestTranslations`, `TestReleaseAndTestHarnessMetadata`)
- **Problem:**
  1. `test_translation_files_match_strings_json_keys_and_placeholders` compares placeholder *sets* rather than sorted lists (missing duplicated/dropped placeholder counts) and does not check UI cross-references (`options.step.init.description` ↔ `config_subentries.unit.initiate_flow.reconfigure`; `issues.new_units_found.description` bold labels ↔ `initiate_flow.user` and `options.step.init.menu_options.rescan_units`).
  2. No test verifies parity between `strings.json` and `triggers.yaml`, `conditions.yaml`, `system_health.py`, `missing_sensors.py` / `new_units.py` issues, or `translation_domain=DOMAIN` exception keys raised in Python modules.
  3. No test checks `manifest.json` Hassfest invariants (key ordering `domain`, `name`, then alphabetical; uppercase 4-hex USB `vid`/`pid`; `single_config_entry: true`) or `hacs.json` `homeassistant` alignment with `requirements-test.txt`.
  4. `test_icon_translations_cover_custom_entity_icons` duplicates the entire `icons.json` dictionary verbatim instead of asserting semantic invariants (valid `mdi:*` identifiers, alphabetical key ordering, every icon key exists in `strings.json`, every entity with `device_class=None` defines an icon, no `CONNECTIVITY` or `PROBLEM` binary sensor uses a state-blind static icon override, and `triggers`/`conditions`/`services` icons match YAML keys).
- **Proposed fix:** Add focused metadata, localization cross-reference, and icon invariant tests to `test_entity_descriptions.py` (keeping clear assertions without brittle copy-paste duplication).

## Resolution & Verification

- **Status:** Completed — all 8 actionable findings (**P2-1..P2-3**, **P3-1..P3-4**, **P4-1**) implemented, tested, and verified on `chore/comprehensive-review`; **P3-5** remains an informational brand-asset note requiring original vector artwork.
- **Validation results:**
  - `ruff format --check custom_components tests tools`: 106 files formatted.
  - `ruff check custom_components tests tools`: 0 issues.
  - `mypy`: 0 issues in 47 source files (`strict = true`).
  - `pyright@1.1.414`: 0 errors, 0 warnings, 0 informations.
  - `markdownlint-cli2@0.24.0`: 0 issues across all modified Markdown files.
  - `pytest -n auto --dist worksteal --cov --cov-report=term`: **1,863 passed**, **153 snapshots passed**, **98.71% total statement and branch coverage** (`config_flow.py` 100%, `options_flow.py` 100%, `migration.py` 100%).
