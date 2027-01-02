# ![Meltem Modbus — Local M-WRG airflow, heat recovery & cross-ventilation](./docs/images/logo-banner.svg)

[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.12%2B-18BCF2.svg?logo=homeassistant&logoColor=white)](https://www.home-assistant.io)
[![HA Marketplace Custom](https://img.shields.io/badge/HA%20Marketplace-Custom-41BDF5.svg)](https://www.home-assistant.io/integrations/marketplace)
[![GitHub Release](https://img.shields.io/github/v/release/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/manndreas/meltem-ha/ci.yml?branch=main&label=CI)](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml)
[![Local Polling](https://img.shields.io/badge/IoT%20Class-Local%20Polling-2EA44F.svg)](https://www.home-assistant.io/blog/2016/02/12/classifying-the-internet-of-things/#local-polling)
[![License](https://img.shields.io/github/license/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/blob/main/LICENSE)

> [!CAUTION]
> **Unofficial integration — use at your own risk.** This project is not affiliated with or endorsed by Meltem and comes with no warranty. The authors are not liable for damage to Meltem devices, gateways, Home Assistant hosts, or other connected equipment.

Meltem Modbus (`meltem_ventilation`) is an unofficial Home Assistant integration for decentralized Meltem `M-WRG-S` and `M-WRG-II` ventilation units via the `M-WRG-GW` gateway.

It runs **100% locally** over USB serial, raw RTU over TCP, or experimental Modbus TCP (MBAP) — with no Meltem cloud or app required, bilingual English & German UI, and a built-in sidebar dashboard with zero extra frontend dependencies.

[Features](#features) · [How It Works](#how-it-works) · [Dashboard](#dashboard) · [Installation](#installation-and-setup) · [Supported Profiles](#supported-profiles) · [Automations](#automations-and-blueprints) · [Docs](#documentation)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-overview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-overview-light.webp">
  <img alt="Meltem Modbus whole-house ventilation overview showing supply and extract totals and room control cards" src="./docs/images/screenshots/dashboard-overview-dark.webp">
</picture>

## Features

- **Native `m³/h` airflow & cross-ventilation:** Independent or linked supply/extract control per room, quick & intensive modes, sensor-controlled and local program modes, and auto-balanced multi-room cross-ventilation with frost guards and saved favorites.
- **100% cloud-free commissioning & gateway management:** Set up an empty gateway (`0` units) on Day 1, pair or unbind units locally over 868.3 MHz RF, sync Home Assistant's timezone and EU DST rules, and trigger an admin-only gateway soft-reboot.
- **Persistent device settings & weekly schedules:** Read and write profile-gated unit settings (keypad presets, keypad lock, intensive duration, standby/LEDs, sensor curves, 230 V external input), copy settings between rooms, and manage autonomous on-device 7-day weekly schedules.
- **Climate, heat recovery & building physics:** 4-stream temperatures, humidity (`% RH` & `g/m³`), CO₂, VOC, dew point, mold-risk indicator, dehumidification margin, sensible heat recovery (`%`, `W`, `kWh`), air change rates (`h⁻¹`), and DIN 1946-6 ventilation concept check — calculated locally with zero extra bus traffic.
- **Built-in dashboard & 12 custom cards:** Automatic `/meltem-ventilation` sidebar dashboard (**Overview**, **Climate**, **System**, **Settings**), embeddable Lovelace strategies, 12 standalone Card Picker cards, configurable room sorting, and YAML/JSON export.
- **Maintenance, diagnostics & repairs:** Filter countdowns, half-year check reminders, automatic change history, native filter automation triggers/conditions, opt-in per-unit airflow self-test, read-group & write-confirmation health, and interactive Home Assistant Repairs.

## How It Works

![Meltem Modbus architecture: local M-WRG-II and M-WRG-S units communicate over 868 MHz RF with the M-WRG-GW gateway and local Modbus into the Home Assistant rate-limited coordinator, controls, automations, local physics, and built-in dashboard](./docs/images/how-it-works.svg)

Because the `M-WRG-GW` gateway relays Modbus requests over Meltem's internal 868.3 MHz radio link, all traffic is serialized under a configurable rate cap (`4 req/s` default, `0.5–10 req/s`), grouped by priority (airflow every `10 s`, climate/status every `60 s`, filters/curves every `1 h`, persistent settings gently in the background), and backed off per unit on errors.

Psychrometrics, heat recovery, DIN 1946-6 metrics, filter reminders, and browsing the dashboard or history charts add **zero** extra Modbus traffic. See [Polling, Read Health & Diagnostics](./docs/DIAGNOSTICS.md) for intervals and health tracking.

## Dashboard

Meltem Modbus registers a **Meltem** (`mdi:fan`) sidebar dashboard at `/meltem-ventilation` with 4 views (**Overview**, **Climate**, **System**, **Settings**) plus **Cross-ventilation** and per-room detail views. You can also embed views via `custom:meltem-ventilation` Lovelace strategies, place any of the 12 standalone cards via the Card Picker, or export YAML/JSON — see [Dashboard & Custom Cards](./docs/DASHBOARD.md) for all cards, options, and additional screenshots.

### Room Detail

Native-`m³/h` airflow sliders, operating modes, direct room-settings shortcut, 4-airstream heat-recovery schematic, and 24h history.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-room-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-room-light.webp">
  <img alt="Meltem room detail view showing native m³/h controls with direct settings shortcut, 4-airstream heat recovery schematic, and 24h history chart" src="./docs/images/screenshots/dashboard-room-dark.webp">
</picture>

### Cross-Ventilation

Assign rooms to **Supply**, **Unchanged**, or **Extract** with balanced flow preview, draft suggestions, saved favorites, and temperature history.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-cross-vent-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-cross-vent-light.webp">
  <img alt="Meltem Cross-ventilation view showing Supply, Unchanged, and Extract room assignments, balanced distribution preview, and multi-room temperature trend" src="./docs/images/screenshots/dashboard-cross-vent-dark.webp">
</picture>

### Settings Workspace

Manage integration options, room sorting, DIN 1946-6 parameters, gateway pairing/reboot, house-wide device overview, per-room device settings, and weekly schedules in one place.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-settings-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-settings-light.webp">
  <img alt="Meltem Settings workspace showing the split-pane tree sidebar for integration options and ventilation units alongside flat keypad and intensive airflow controls" src="./docs/images/screenshots/dashboard-settings-dark.webp">
</picture>

### System & Maintenance

Urgency-sorted filter countdowns, change history, Meltem filter guide, gateway link metrics, expandable per-unit read health, self-test, and system logbook.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-maintenance-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-maintenance-light.webp">
  <img alt="Meltem System view showing filter countdown bars, system logbook, gateway Modbus metrics, and expandable per-unit read health" src="./docs/images/screenshots/dashboard-maintenance-dark.webp">
</picture>

## Installation and Setup

### Requirements

- Home Assistant `2026.12.3` or newer
- Meltem `M-WRG-GW` gateway (with paired units or brand-new with `0` units)
- Direct USB connection via a data-capable micro-USB-B cable to the gateway's built-in USB serial bridge (no external RS-485 converter needed; `19200 8E1` is configured automatically), or a local network bridge such as a Raspberry Pi running `ser2net` or an ESP32/ESPHome stream server (**RTU over TCP** port `5020`, or experimental **Modbus TCP / MBAP** port `502`)

### Install

1. In Home Assistant, open **Settings → Marketplace → Add from link** and enter `https://github.com/manndreas/meltem-ha` (or add it as a custom repository in HACS / copy `custom_components/meltem_ventilation/` manually).
2. Install **Meltem Modbus** and restart Home Assistant.
3. Open **Settings → Devices & services → Add integration → Meltem Modbus** (or confirm the auto-discovered USB gateway), pick USB serial or TCP, and verify each unit's [profile](#supported-profiles) against its type plate — or finish with `0` units and pair locally via **Meltem → Settings → Advanced & gateway**.

> [!NOTE]
> **Cloud-free commissioning & NTP:** Pairing, unbinding, and timezone/EU-DST sync work locally without the Meltem app. If you run on-device weekly schedules in an air-gapped LAN, provide a local NTP server (e.g. via DHCP Option 42) so the gateway receives UTC time over Ethernet.

See [Setup & Configuration](./docs/SETUP.md) for bridge settings, ongoing options, and [Removing the Integration](./docs/REMOVE_INTEGRATION.md).

> [!WARNING]
> **Network bridges:** **RTU over TCP** and **Modbus TCP (MBAP)** are unencrypted and unauthenticated — use them only on a trusted local network.

## Supported Profiles

Pick the profile matching your unit's series and sensor suffix (`-F`, `-FC`, or `O/VOC-AUL`). Variants such as `T`, `M`, `Z-T`, `P`, or `E` do not need separate profiles.

| Series | Profile | Example type plates | Optional sensors |
| --- | --- | --- | --- |
| `M-WRG-S` | `M-WRG-S` | `M-WRG-S`, `M-WRG-S M`, `M-WRG-S/Z-T` | None |
| `M-WRG-S` | `M-WRG-S (-F)` | `M-WRG-S M-F`, `M-WRG-S/Z-T-F` | Humidity |
| `M-WRG-S` | `M-WRG-S (-FC)` | `M-WRG-S M-FC`, `M-WRG-S/Z-T-FC` | Humidity, CO₂ |
| `M-WRG-II` | `M-WRG-II` | `M-WRG-II P`, `M-WRG-II E-T` | None |
| `M-WRG-II` | `M-WRG-II (-F)` | `M-WRG-II P-F`, `M-WRG-II E-T-F` | Humidity |
| `M-WRG-II` | `M-WRG-II (-FC)` | `M-WRG-II P-FC`, `M-WRG-II E-T-FC` | Humidity, CO₂ |
| `M-WRG-II` | `M-WRG-II (O/VOC-AUL)` | `M-WRG-II` with `O/VOC-AUL` | Humidity, CO₂, VOC |

> [!NOTE]
> Always verify the preselected profile against each unit's type plate. Register-level testing was performed on `M-WRG-II`; normal operation has also been reported on `M-WRG-S` / `M-WRG-S/Z-T-F` setups, and hardware observations from other variants are welcome.

## Automations and Blueprints

Meltem Modbus provides **15 service actions** (airflow, cross-ventilation, schedules, device settings, self-test start/cancel, gateway time/reboot, dashboard export) plus native **Filter change due** and **Filter check recommended** triggers and conditions — documented in [Control Behavior & Service Actions](./docs/CONTROLS.md) and [Automation Examples](./docs/AUTOMATION_EXAMPLES.md).

Import ready-made blueprints tuned for the gateway's 868.3 MHz radio link:

| Blueprint | Purpose | Import |
| --- | --- | --- |
| [Bathroom humidity boost](./blueprints/automation/meltem_ventilation/bathroom_humidity_boost.yaml) | Boost on high humidity with hysteresis reset and safety timeout | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fbathroom_humidity_boost.yaml) |
| [Pause ventilation when window opens](./blueprints/automation/meltem_ventilation/window_open_pause.yaml) | Lower or pause a unit while windows/doors stay open and restore on close | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fwindow_open_pause.yaml) |
| [Away and vacation mode](./blueprints/automation/meltem_ventilation/away_mode.yaml) | Lower units when away and restore on return | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Faway_mode.yaml) |
| [Filter, fault, and offline notifications](./blueprints/automation/meltem_ventilation/maintenance_and_fault_notifications.yaml) | Alert on filter due/check reminders, faults, and offline units | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fmaintenance_and_fault_notifications.yaml) |

## Troubleshooting

- **No units paired yet:** Finish setup with `0` units and pair locally under **Settings → Advanced & gateway**; if the gateway itself is unreachable, check power, a data-capable USB cable, or TCP bridge settings.
- **Single unit unavailable:** Check read-group health in the **System** tab and see [Unit Availability Troubleshooting](./docs/DIAGNOSTICS.md#a-single-unit-is-unavailable).
- **Shared serial port:** See [Serial-Port Troubleshooting](./docs/DIAGNOSTICS.md#serial-port-shared-with-another-integration).
- **Logs & diagnostics:** Follow [Log Collection Steps](./docs/DIAGNOSTICS.md#logs) to enable debug logging and download redacted diagnostics.

## Documentation

**User Guides:** [Setup & Configuration](./docs/SETUP.md) · [Dashboard & Custom Cards](./docs/DASHBOARD.md) · [Control Behavior & Service Actions](./docs/CONTROLS.md) · [Automation Examples & Blueprints](./docs/AUTOMATION_EXAMPLES.md) · [Polling, Read Health & Diagnostics](./docs/DIAGNOSTICS.md) · [Removing the Integration](./docs/REMOVE_INTEGRATION.md)

**Developer & Reference:** [Developer Guide](./docs/dev/DEVELOPER.md) · [Hardware & Register Quirks](./docs/dev/MELTEM.md) · [Manufacturer Reference](./docs/dev/reference/README.md) · [UI Style Guide](./docs/dev/UI_STYLE_GUIDE.md) · [Live Gateway Tests](./docs/dev/LIVE_GATEWAY_TESTS.md) · [Quality Scale](./docs/dev/INTEGRATION_QUALITY_SCALE.md) · [Security Policy](./SECURITY.md)

## Contributing & License

Bug reports, hardware observations, and pull requests are welcome — see [Contributing](./CONTRIBUTING.md), [Support](./SUPPORT.md), and the [Changelog](./CHANGELOG.md).

Meltem Modbus is open-source software under the [MIT License](./LICENSE). Optional support: [GitHub Sponsors](https://github.com/sponsors/manndreas) · [Ko-fi](https://ko-fi.com/manndreas).
