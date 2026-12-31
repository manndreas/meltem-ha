# <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/images/logo-banner-dark.png"><source media="(prefers-color-scheme: light)" srcset="./docs/images/logo-banner.png"><img alt="Meltem Modbus — Local M-WRG airflow, heat recovery, and cross-ventilation" src="./docs/images/logo-banner-dark.png"></picture>

[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.12%2B-18BCF2.svg?logo=homeassistant&logoColor=white)](https://www.home-assistant.io)
[![HA Marketplace Custom](https://img.shields.io/badge/HA%20Marketplace-Custom-41BDF5.svg)](https://www.home-assistant.io/integrations/marketplace)
[![GitHub Release](https://img.shields.io/github/v/release/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/manndreas/meltem-ha/ci.yml?branch=main&label=CI)](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml)
[![Local Polling](https://img.shields.io/badge/IoT%20Class-Local%20Polling-2EA44F.svg)](https://www.home-assistant.io/blog/2016/02/12/classifying-the-internet-of-things/#local-polling)
[![License](https://img.shields.io/github/license/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/blob/main/LICENSE)

Meltem Modbus (`meltem_ventilation`) is an unofficial Home Assistant integration for decentralized Meltem `M-WRG-S` and `M-WRG-II` ventilation units connected through the Meltem `M-WRG-GW` gateway.

It communicates 100% locally over USB serial, raw RTU over TCP, or experimental Modbus TCP (MBAP) with no cloud dependency — including Day-1 empty-gateway setup and local RF unit pairing/unbinding without the Meltem app. A rate-limited coordinator serializes gateway access to avoid overloading the gateway's internal radio bus, exposes native-`m³/h` airflow, sensor-curve, and persistent device-setting controls, calculates psychrometric, building-physics, and heat-recovery values locally, and registers an optional bilingual (EN / DE) sidebar dashboard without requiring third-party frontend packages.

[Features](#features) · [Architecture](#architecture-and-polling) · [Dashboard](#dashboard) · [Installation](#installation-and-setup) · [Supported Profiles](#supported-profiles) · [Troubleshooting](#troubleshooting-and-diagnostics) · [Docs](#documentation)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-overview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-overview-light.webp">
  <img alt="Meltem Modbus whole-house ventilation overview showing supply and extract totals and room control cards" src="./docs/images/screenshots/dashboard-overview-dark.webp">
</picture>

## Features

- **Directional and linked airflow:** Separate **Supply air** and **Extract air** `fan` entities for balanced, unbalanced, or one-sided airflow, a **Link supply and extract air** switch (off by default), and atomic `meltem_ventilation.set_airflow` writes in native `m³/h`.
- **Multi-room cross-ventilation:** Room role assignment (**Supply**, **Unchanged**, **Extract**) via `meltem_ventilation.set_cross_ventilation` and `meltem-cross-ventilation-card`, including draft suggestions, saved local favorites, automatic total-flow balancing across unequal room counts, capacity caps, and frost-protection lockouts.
- **Operating modes, sensor curves, and 230 V input:** **Quick mode** (`Low`, `Medium`, `High`), whole-house **Auto** sensor control, temporary **Intensive ventilation** override, capability-gated **Sensor control** (humidity, CO₂, auto, plus local **Interval**, **Temperature**, and **Summer-Night** programs), editable humidity and CO₂ curve thresholds, and optional wired 230 V external input parameters.
- **100% cloud-free commissioning & gateway management:** Set up an empty `M-WRG-GW` gateway (`0` units) on Day 1, pair and unbind ventilation units locally over 868.3 MHz RF without the Meltem app (via DataMatrix/R-code P2P or Broadcast mode with automatic `M-WRG-II` / `M-WRG-S` detection), sync Home Assistant's timezone and EU DST rules locally to the gateway with live NTP clock diagnostics, inspect gateway hardware identity and build dates, and trigger a non-destructive admin-only gateway soft-reboot.
- **Persistent device settings and weekly schedules:** Cloud-free read/write access to 21–33 profile-gated persistent unit settings (keypad presets, physical keypad lock, intensive airflow and duration, directional Key 4, cross-ventilation defaults, standby/acoustics, `M-WRG-II` mode/status LED on-times, and 2-sensor VOC), autonomous on-device weekly schedules (`switch.<unit>_weekly_schedule`, up to 42 switchpoints per unit), house-wide comparison, and bus-safe room-to-room copy.
- **Climate, 4-stream heat recovery, building physics, and energy:** Outdoor, supply, extract, and exhaust temperatures, multi-room climate comparison charts and room matrix, measured airflow and balance, humidity (`% RH` and `g/m³`), CO₂, VOC, extract-air dew point and **Mold risk** orientation indicator (with optional cold-surface sensor), DIN 1946-6 ventilation concept check and room air change rates (`h⁻¹`), psychrometric **Dehumidification possible**, sensible **Heat recovery efficiency** (`%`), and opt-in thermal power (`W`) and energy (`kWh`).
- **Built-in dashboard and custom cards:** Automatic `/meltem-ventilation` sidebar dashboard (`mdi:fan`) with 4 top-level tabs (**Overview**, **Climate**, **System**, and **Settings**), unified configurable room sorting (**Floor & Name**, **Alphabetical**, **Modbus ID**, or **Custom**), embeddable `custom:meltem-ventilation` Lovelace strategies, 12 standalone Card Picker cards (including compact `tile` room cards, the split-pane **Settings** workspace, device-settings and 7-day weekly-schedule editors, and a house-wide comparison table — mobile-friendly with High Contrast support), and YAML/JSON export.
- **Maintenance, self-test, health, and repairs:** Filter countdown with **Filter change due** and **Filter check recommended** (DIN 1946-6 half-year / custom) automation triggers and conditions, automatic filter-change history, series-aware Meltem filter guide, opt-in per-unit airflow self-test (`meltem_ventilation.run_self_test`), per-unit **Data health** and write-confirmation tracking, gateway link metrics, opt-in operating hours and RF telemetry, redacted **Report a problem** links, and interactive **Repairs** for newly paired units or sensors reporting no value.

## Architecture and Polling

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/how-it-works-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/how-it-works-light.svg">
  <img alt="Meltem Modbus architecture: decentralized M-WRG room units communicate over local RF with the M-WRG-GW gateway, connected via local Modbus to the rate-limited coordinator driving Home Assistant entities and the built-in dashboard" src="./docs/images/how-it-works-dark.svg">
</picture>

The `M-WRG-GW` gateway relays Modbus requests to each room unit over Meltem's internal radio link. Uncoordinated polling bursts can saturate this bus and cause dropped RF replies. The coordinator therefore serializes all gateway traffic under a shared request-rate cap (`4 req/s` by default, configurable from `0.5` to `10 req/s`), reads data in grouped blocks, applies per-unit backoff on errors, and schedules read groups by priority:

- **Airflow and operating mode (`10 s`):** Tracks `pending` → `target` / `measured` airflow (`level_source`) and verifies writes via readback.
- **Temperatures, air quality, and status (`60 s`):** Separate read groups for 4 airstream temperatures, humidity / CO₂ / VOC, and device / frost-protection flags, plus opt-in per-unit RF diagnostics and on-demand gateway status and RF counters polled only when enabled in Home Assistant.
- **Filters, control curves, and firmware (`1 h`):** Remaining filter days, humidity and CO₂ curve thresholds, and firmware version, plus opt-in operating hours, fan-motor hours, and 230 V external-input parameters polled only when enabled.
- **Persistent device settings and weekly schedules (`6 h`, background sync):** Loads keypad presets and intensive settings first, then syncs the remaining settings and weekly schedules gently in the background during idle bus intervals and caches them across restarts so startup never bursts the radio link.
- **Psychrometrics, building physics, heat recovery, thermal energy, and filter reminders (`0` extra bus reads):** Computed locally from existing readings — absolute humidity (`g/m³`), dew point, mold-risk indicator, dehumidification margin, air change rate (`h⁻¹`), DIN 1946-6 ventilation coverage, sensible heat-recovery efficiency (`%`), restart-safe `W` / `kWh` totals, and half-year filter check reminders / change history.

Opening the dashboard, browsing `6h` / `24h` / `7d` / `30d` / `1y` history charts, acknowledging a filter check, or calling `meltem_ventilation.export_dashboard_config` does not trigger additional Modbus reads. Airflow sliders commit only on release via atomic `set_airflow` writes, and control entities remain operable as long as a unit responds even if an optional sensor read group is unavailable.

## Dashboard

After configuration, Meltem Modbus registers a **Meltem** (`mdi:fan`) sidebar dashboard (`/meltem-ventilation`) with no external Marketplace frontend packages required. Views adapt to the configured setup across 4 top-level tabs — **Overview** (single-unit layout for 1 unit, whole-house summary and room grid for 2 or more units), **Climate** (or **History** for units without climate sensors), **System**, and **Settings** (split-pane workspace for integration options, room sorting, device overview, per-room device settings, and weekly schedules) — plus **Cross-ventilation** and per-unit room detail subviews.

### Room Detail

Per-unit native-`m³/h` airflow control with live-synced presets, operating-mode and weekly-schedule controls, 4-airstream heat-recovery schematic, 24h history chart, persistent device settings, and on-device weekly schedule.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-room-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-room-light.webp">
  <img alt="Meltem room detail view showing native m³/h controls, 4-airstream heat recovery schematic, 24h history chart, collapsible device settings sections, and 7-day weekly schedule" src="./docs/images/screenshots/dashboard-room-dark.webp">
</picture>

### Cross-Ventilation

Multi-room Supply / Unchanged / Extract assignment with balanced airflow preview, draft suggestions, saved favorites, and multi-room temperature history.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-cross-vent-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-cross-vent-light.webp">
  <img alt="Meltem Cross-ventilation view showing Supply, Unchanged, and Extract room assignments, balanced distribution preview, and multi-room temperature trend" src="./docs/images/screenshots/dashboard-cross-vent-dark.webp">
</picture>

### Settings Workspace (Integration, Devices & Schedules)

Split-pane **Settings** tab combining live **Integration & dashboard** options (unified room sorting, DIN 1946-6 building physics & external outdoor sensor, filter reminders, Modbus request rate) with **Devices & schedules**: a house-wide **Device overview** table, room-to-room settings copy, and an auto-collapsing per-room tree opening each device category (**Keypad & intensive**, **App programs**, **Cross-ventilation**, **Standby & LEDs**, **Sensor curves**, **External 230 V input**, and **Weekly schedule**) as a clean, accordion-free page.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-settings-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-settings-light.webp">
  <img alt="Meltem Settings workspace showing the split-pane tree sidebar for integration options and ventilation units alongside flat keypad and intensive airflow controls" src="./docs/images/screenshots/dashboard-settings-dark.webp">
</picture>

### Maintenance and System Health

Urgency-sorted filter countdowns with half-year check reminders, auto-detected change history, and Meltem filter guide, paired with gateway Modbus link metrics, expandable per-unit read-group health, admin gateway management & unit pairing, per-unit self-test, and system logbook.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-maintenance-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-maintenance-light.webp">
  <img alt="Meltem System view showing filter countdown bars, system logbook, gateway Modbus metrics, and expandable per-unit read health" src="./docs/images/screenshots/dashboard-maintenance-dark.webp">
</picture>

### Frontend Usage Options

- **Automatic sidebar dashboard:** Enabled at `/meltem-ventilation` and toggleable live under **Meltem → Settings → Dashboard & room order** (or **Configure → Dashboard settings**) without restarting Modbus.
- **Lovelace strategies:** Embed the full dashboard, any view (`overview`, `cross-ventilation`, `climate`, `maintenance`, `settings`, `device-config`, `room`), or a single section (`custom:meltem-ventilation`) in existing dashboards.
- **12 standalone Card Picker cards:** `meltem-house-control-card`, `meltem-room-card` (`full`, `compact`, `tile`), `meltem-cross-ventilation-card`, `meltem-heat-recovery-card`, `meltem-climate-chart-card`, `meltem-climate-matrix-card`, `meltem-integration-settings-card`, `meltem-unit-settings-card`, `meltem-schedule-card`, `meltem-device-config-hub-card`, `meltem-filter-maintenance-card`, and `meltem-system-health-card`.
- **YAML / JSON export:** Export the complete dashboard or any single view via `meltem_ventilation.export_dashboard_config`.

Additional screenshots — including **Climate**, gateway and unit device pages, unit subentries, and the setup wizard — along with YAML card options are documented in [Dashboard & Custom Cards](./docs/DASHBOARD.md#screenshots) and [Setup & Configuration](./docs/SETUP.md#screenshots).

## Installation and Setup

### Requirements

- Home Assistant `2026.12.3` or newer
- Meltem `M-WRG-GW` gateway (with already-paired `M-WRG-S` / `M-WRG-II` units or a brand-new empty gateway with `0` units)
- Connection: a data-capable USB cable (charge-only cables do not work) to the Home Assistant host, or a reachable local TCP endpoint/bridge carrying raw **RTU over TCP** (default port `5020`) or experimental **Modbus TCP (MBAP)** (default port `502`)

> [!NOTE]
> **100% cloud-free commissioning & local NTP:** You can set up an empty `M-WRG-GW` gateway and pair or unbind units entirely inside Home Assistant without the Meltem app or cloud access. Because the gateway's UTC clock is read-only over USB Modbus (populated via Ethernet NTP) while timezone and EU DST rules are synced locally, completely air-gapped LANs should provide a local NTP server (for example via router DHCP Option 42) if you use on-device weekly schedules.

### Installation

1. Open **Settings → Marketplace** in Home Assistant.
2. Select **Add from link**, enter `https://github.com/manndreas/meltem-ha`, and connect GitHub when prompted for the custom repository (alternatively, add it as a custom repository in HACS or copy `custom_components/meltem_ventilation/` into the Home Assistant configuration directory manually).
3. Install **Meltem Modbus** and restart Home Assistant.

### Gateway Connection and Unit Setup

1. Open **Settings → Devices & services → Add integration → Meltem Modbus** (or confirm the auto-discovered USB gateway).
2. Select **USB serial**, **RTU over TCP**, or **Modbus TCP** and enter the serial path (stable `/dev/serial/by-id/...` links are recommended) or bridge hostname/IP and TCP port.
3. If units are already paired on the gateway, the setup flow probes optional sensors (`rH`, `CO₂`, `VOC`), displays each unit's App setup code (`R-code`) to match physical labels, and lets you select each unit's [profile](#supported-profiles) from its type plate. If the gateway currently has `0` units paired, finish setup directly as an empty gateway and pair your first unit locally from **Meltem → System → Gateway management & unit pairing → + Pair first unit** or **Settings → Devices & services → Meltem Modbus → Add unit → Pair new ventilation unit**.

Ongoing changes are managed from **Settings → Devices & services → Meltem Modbus** (and the **System** tab): **Add unit** (**Pair new ventilation unit** or **Add already paired unit**, or via **Repairs** when newly paired units appear), **Change profile** or **Delete** on any unit subentry (or **Unbind from gateway…** in System Health to remove both the gateway RF binding and the HA subentry), **Reconfigure** to switch USB/TCP endpoints while preserving entity IDs, or **Configure** to adjust the request rate (`0.5–10 req/s`), toggle **Dashboard settings**, configure **Building physics & ventilation concept** (DIN 1946-6 living area, planner overrides, room volumes, cold-surface sensors), configure **Filter maintenance & reminders** (half-year / custom check threshold and pre-heating-season hints), or **Rescan gateway units** (missing units are kept by default). See [Setup & Configuration](./docs/SETUP.md) and [Removing the Integration](./docs/REMOVE_INTEGRATION.md).

> [!WARNING]
> **Network bridges:** **RTU over TCP** and experimental **Modbus TCP (MBAP)** provide no encryption or authentication; use them only on a trusted local network. See [Network Bridges & Protocols](./docs/SETUP.md#network-bridges-and-protocols) for bridge timeouts and MBAP limitations.

## Supported Profiles

Select the profile matching the unit series and sensor suffix (`-F`, `-FC`, or `O/VOC-AUL`) on the type plate. Operating variants (`T` touch sensor, `M` Modbus, `Z-T`, `P` plate heat exchanger, `E` enthalpy heat exchanger) do not require separate profiles.

**`M-WRG-S` series**

- `M-WRG-S` — type plates such as `M-WRG-S`, `M-WRG-S M`, `M-WRG-S/Z-T` (no optional air-quality sensors)
- `M-WRG-S (-F)` — type plates such as `M-WRG-S M-F`, `M-WRG-S/Z-T-F` (humidity sensor)
- `M-WRG-S (-FC)` — type plates such as `M-WRG-S M-FC`, `M-WRG-S/Z-T-FC` (humidity and CO₂ sensors)

**`M-WRG-II` series**

- `M-WRG-II` — type plates such as `M-WRG-II P`, `M-WRG-II E-T` (no optional air-quality sensors)
- `M-WRG-II (-F)` — type plates such as `M-WRG-II P-F`, `M-WRG-II E-T-F` (humidity sensor)
- `M-WRG-II (-FC)` — type plates such as `M-WRG-II P-FC`, `M-WRG-II E-T-FC` (humidity and CO₂ sensors)
- `M-WRG-II (O/VOC-AUL)` — `M-WRG-II` with `O/VOC-AUL` option (humidity, CO₂, and VOC sensors)

> [!NOTE]
> **Profile verification and hardware testing status:** Setup probes optional sensors (humidity, CO₂, VOC) and preselects the series from known product IDs, but because the `M-WRG-S` product-ID mapping is unverified on hardware and unknown IDs default to `M-WRG-II`, always verify the selected profile against each unit's type plate.
>
> Direct protocol testing and register-level validation were performed on `M-WRG-II` units. Normal operation has also been reported by a user with one `M-WRG-S/Z-T-F` and seven `M-WRG-S` units without dedicated hardware tests. Other variants and register details remain unverified by direct measurements; hardware observations from other setups are welcome.

## Service Actions, Automations, and Localization

- **14 service actions:** `meltem_ventilation.set_airflow` for atomic native-`m³/h` supply/extract targets, `meltem_ventilation.set_cross_ventilation` for auto-balanced multi-room cross-ventilation with frost-protection guards, `meltem_ventilation.export_dashboard_config` for YAML/JSON dashboard export (admin-only), `meltem_ventilation.run_self_test` for opt-in sequential airflow self-tests with automatic state restore (admin-only), `meltem_ventilation.acknowledge_filter_check` for acknowledging intermediate filter inspection reminders (admin-only, zero Modbus traffic), `meltem_ventilation.sync_device_settings` and `meltem_ventilation.copy_device_settings` for persistent device-settings sync and bus-safe room-to-room copy (admin-only), `meltem_ventilation.get_schedule`, `meltem_ventilation.set_schedule_point`, `meltem_ventilation.delete_schedule_point`, `meltem_ventilation.clear_schedule`, and `meltem_ventilation.copy_schedule` for local weekly schedule management (mutations and forced refresh admin-only), and `meltem_ventilation.sync_gateway_time_settings` and `meltem_ventilation.reboot_gateway` for local gateway timezone/DST synchronization and non-destructive soft-reboot (admin-only).
- **Filter triggers and conditions:** Native [Filter change due trigger](./docs/TRIGGER_FILTER_CHANGE_DUE.md) and [condition](./docs/CONDITION_FILTER_CHANGE_DUE.md) (`meltem_ventilation.filter_change_due`), plus intermediate **Filter check recommended** (`meltem_ventilation.filter_check_recommended`) trigger and condition (see [Filter maintenance & reminders](./docs/CONTROLS.md#filter-maintenance-and-reminders) and [Automation Examples](./docs/AUTOMATION_EXAMPLES.md)).
- **Ready-to-import automation blueprints:** Four tested blueprints under [`blueprints/automation/meltem_ventilation/`](./blueprints/automation/meltem_ventilation/) with conservative debounce defaults for the 868.3 MHz gateway radio link (details and input notes in [Automation Examples](./docs/AUTOMATION_EXAMPLES.md#ready-to-import-automation-blueprints)):

| Blueprint | Purpose | Import |
| --- | --- | --- |
| [Bathroom humidity boost](./blueprints/automation/meltem_ventilation/bathroom_humidity_boost.yaml) | Boost on high humidity (built-in or external sensor) with hysteresis reset and safety timeout | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fbathroom_humidity_boost.yaml) |
| [Pause ventilation when window opens](./blueprints/automation/meltem_ventilation/window_open_pause.yaml) | Turn off or lower a room unit when one or more windows/doors stay open, and restore once all close | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fwindow_open_pause.yaml) |
| [Away and vacation mode](./blueprints/automation/meltem_ventilation/away_mode.yaml) | Lower units when `zone.home`, a `person`, or an `input_boolean` switches to away, and restore on return | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Faway_mode.yaml) |
| [Filter, fault, and offline notifications](./blueprints/automation/meltem_ventilation/maintenance_and_fault_notifications.yaml) | Alert on filter change due, optional half-year filter checks, device/data-health faults, and offline units | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fmaintenance_and_fault_notifications.yaml) |

- **Localization:** English and German (`en` / `de`) across config/options flows, entities, repair notices, dashboard views, and custom cards.

## Troubleshooting and Diagnostics

Readings populate progressively after startup through the rate-limited scheduler, during which dashboard cards show a calm **Initializing…** state; if the gateway disconnects, cards display a single **Gateway offline** indicator rather than repeating per-room errors. See [Polling, Read Health & Diagnostics](./docs/DIAGNOSTICS.md) for refresh intervals, read-group health, write confirmation outcomes, per-unit self-tests, the symptom troubleshooting table, and debug logging.

- **No units paired yet:** Empty gateways (`0` units) complete setup directly so you can pair units locally via **System → Gateway management & unit pairing → + Pair first unit** or **Add unit → Pair new ventilation unit**; if the gateway itself cannot be reached, verify power, a data-capable USB cable, or TCP bridge settings.
- **Single unit unavailable:** Inspect the unit's read-group details in the **System** tab (or enable **Data health** on the unit's device page to inspect its attributes) and download diagnostics; see [Unit Availability Troubleshooting](./docs/DIAGNOSTICS.md#a-single-unit-is-unavailable).
- **Serial port shared with another integration:** Review shared-port settings and timeout behavior in [Serial-Port Troubleshooting](./docs/DIAGNOSTICS.md#serial-port-shared-with-another-integration).
- **Collecting logs and diagnostics:** Follow [Log Collection Steps](./docs/DIAGNOSTICS.md#logs) to enable debug logging and download automatically redacted diagnostics.

## Documentation

### User Guides

- [Setup & Configuration](./docs/SETUP.md) — Identifying units via `R-code`, network bridges, MBAP notes, integration options, and setup screenshots
- [Dashboard & Custom Cards](./docs/DASHBOARD.md) — Built-in sidebar dashboard, Lovelace strategies, all 12 custom cards, YAML/JSON export, and standard Home Assistant cards
- [Control Behavior & Service Actions](./docs/CONTROLS.md) — Setting-location map, directional and linked fans, quick/sensor/program modes, persistent device settings, weekly schedules, intensive ventilation, 230 V external input, gateway management, building physics, filter reminders, and all 14 service actions
- [Automation Examples & Blueprints](./docs/AUTOMATION_EXAMPLES.md) — One-click Home Assistant blueprints, YAML automations, plus the [Filter change due trigger](./docs/TRIGGER_FILTER_CHANGE_DUE.md) and [condition](./docs/CONDITION_FILTER_CHANGE_DUE.md)
- [Polling, Read Health & Diagnostics](./docs/DIAGNOSTICS.md) — Refresh intervals, read-group health, write confirmation, per-unit self-test, gateway counters, recorder guide, and troubleshooting
- [Removing the Integration](./docs/REMOVE_INTEGRATION.md) — Removing single units, deleting the config entry, cleaning up blueprints, and uninstalling

### Protocol and Developer Docs

- [Developer Guide](./docs/dev/DEVELOPER.md) · [Observed Hardware & Register Quirks](./docs/dev/MELTEM.md) · [Manufacturer Reference](./docs/dev/reference/README.md) · [UI Style Guide](./docs/dev/UI_STYLE_GUIDE.md) · [Live Gateway Test Plan](./docs/dev/LIVE_GATEWAY_TESTS.md) · [Hardware Backlog](./docs/dev/HARDWARE_BACKLOG.md) · [Quality Scale](./docs/dev/INTEGRATION_QUALITY_SCALE.md) · [Security Policy](./SECURITY.md)

## Contributing, License, and Disclaimer

Bug reports, hardware observations, and pull requests are welcome. See [Contributing](./CONTRIBUTING.md), [Support](./SUPPORT.md) (include Home Assistant logs, a redacted diagnostics download, and your unit/gateway setup), [Security Policy](./SECURITY.md), and the [Changelog](./CHANGELOG.md).

> [!CAUTION]
> **Unofficial integration — use at your own risk.** This project is not affiliated with or endorsed by Meltem and comes with no warranty. The authors are not liable for damage to Meltem devices, gateways, Home Assistant hosts, or other connected equipment.

Meltem Modbus is free open-source software released under the [MIT License](./LICENSE). Optional development support: [GitHub Sponsors](https://github.com/sponsors/manndreas) · [Ko-fi](https://ko-fi.com/manndreas).
