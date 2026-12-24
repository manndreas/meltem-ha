# <img src="./custom_components/meltem_ventilation/brand/logo.png" alt="Meltem logo" width="36" align="absmiddle"> Meltem Modbus

[![Home Assistant](https://img.shields.io/badge/Home%20Assistant-2026.12%2B-18BCF2.svg?logo=homeassistant&logoColor=white)](https://www.home-assistant.io)
[![HA Marketplace Custom](https://img.shields.io/badge/HA%20Marketplace-Custom-41BDF5.svg)](https://www.home-assistant.io/integrations/marketplace)
[![GitHub Release](https://img.shields.io/github/v/release/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/releases)
[![CI](https://img.shields.io/github/actions/workflow/status/manndreas/meltem-ha/ci.yml?branch=main&label=CI)](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml)
[![Local Polling](https://img.shields.io/badge/IoT%20Class-Local%20Polling-2EA44F.svg)](https://www.home-assistant.io/blog/2016/02/12/classifying-the-internet-of-things/#local-polling)
[![License](https://img.shields.io/github/license/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/blob/main/LICENSE)

**Bring your decentralized Meltem `M-WRG-S` and `M-WRG-II` ventilation units into Home Assistant — 100% local, bus-safe, and complete with a zero-YAML whole-house cockpit.**

Meltem Modbus (`meltem_ventilation`) is an unofficial integration that talks directly to the Meltem `M-WRG-GW` gateway over **USB serial**, raw **RTU over TCP**, or experimental **Modbus TCP (MBAP)** — providing native-`m³/h` supply/extract control, multi-room cross ventilation, sensor control curves, 4-airstream heat recovery, filter reminders, and an automatic bilingual (EN / DE) sidebar dashboard with zero cloud dependencies after pairing.

[Why Meltem Modbus](#why-meltem-modbus) · [Features](#what-it-controls) · [How It Works](#how-it-works) · [Dashboard](#inside-the-dashboard) · [Quick Start](#quick-start) · [Supported Profiles](#supported-profiles) · [Troubleshooting](#troubleshooting--diagnostics) · [Docs](#documentation)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-overview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-overview-light.webp">
  <img alt="Meltem Modbus whole-house ventilation cockpit showing total supply/extract balance and directly operable room cards" src="./docs/images/screenshots/dashboard-overview-dark.webp">
</picture>

## Why Meltem Modbus?

| The usual headache | How Meltem Modbus solves it |
| --- | --- |
| **Cloud-tied app & isolated rooms** — the vendor app cannot react to Home Assistant presence, windows, or room schedules | **100% local after pairing** — talks directly to `M-WRG-GW` over USB or LAN and exposes native HA entities, service actions, and filter triggers. |
| **Fragile raw YAML Modbus maps** — polling flat register lists at fixed intervals swamps the sensitive `M-WRG-GW` bus and drops RF replies | **Gateway-safe coordinator** — staggered `0.5–10 req/s` scheduler, grouped register blocks, per-unit backoff, and explicit write readback confirmation. |
| **Coarse percentage fan sliders** — generic fan entities hide real `m³/h` flows, unbalanced/one-sided operation, and cross ventilation | **Native-`m³/h` precision** — directional or linked supply/extract controls, atomic `set_airflow` writes, and auto-balanced multi-room `set_cross_ventilation`. |
| **Dashboard YAML sprawl** — hours spent wiring third-party cards for sensor curves, HRV schematics, and link diagnostics | **Zero-config sidebar dashboard** — auto-registered **Meltem** dashboard and 9 responsive Lit cards with zero extra Marketplace frontend packages. |

## What It Controls

| Subsystem | Highlights |
| --- | --- |
| 🌬️ **Directional & Linked Airflow** | Separate **Supply air** and **Extract air** `fan` entities for balanced, unbalanced, or one-sided airflow, a **Link supply and extract air** switch (off by default), and atomic `meltem_ventilation.set_airflow` commits in native `m³/h`. |
| 🔀 **Cross-Ventilation Studio** | Multi-room **Supply / Unchanged / Extract** assignment via `meltem_ventilation.set_cross_ventilation` and `meltem-cross-ventilation-card`, with smart 1-click draft suggestions, saved local favorites, automatic total-flow balancing across unequal room counts, capacity caps, and frost-protection lockouts. |
| 🎛️ **Modes, Curves & 230 V Input** | **Quick mode** (`Low`, `Medium`, `High`), whole-house **Auto** sensor control, temporary **Intensive ventilation** override, capability-gated **Sensor control** (humidity, CO₂, auto), editable humidity & CO₂ curve thresholds, and optional wired 230 V external input parameters. |
| ♻️ **Climate, 4-Stream HRV & Energy** | Outdoor, supply, extract, and exhaust temperatures, multi-room climate comparison charts & room matrix, measured airflow & balance, humidity (`% RH` & `g/m³`), CO₂, VOC, psychrometric **Dehumidification possible**, **Heat recovery efficiency** (`%`), and opt-in thermal power (`W`) & energy (`kWh`). |
| 📊 **Built-In Dashboard & 9 Cards** | Automatic `/meltem-ventilation` sidebar dashboard, embeddable `custom:meltem-ventilation` Lovelace strategies, 9 standalone Card Picker cards (incl. native-HA `tile` room cards, `360 px` mobile to full-width), and zero-Modbus YAML/JSON export. |
| 🛠️ **Health, Filters & Repairs** | Filter countdown with **Filter change due** automation trigger/condition, per-unit **Read health** & write confirmation tracking, gateway link KPIs, opt-in operating hours & RF telemetry, and interactive **Repairs** for new units or missing sensors. |

## How It Works

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/how-it-works-dark.svg">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/how-it-works-light.svg">
  <img alt="Meltem Modbus architecture: decentralized M-WRG room units communicate over local RF with the M-WRG-GW gateway, connected via local Modbus to the bus-safe Meltem Modbus coordinator driving Home Assistant entities and the built-in dashboard" src="./docs/images/how-it-works-dark.svg">
</picture>

Because the `M-WRG-GW` gateway relays Modbus requests to each room unit over Meltem's internal radio link, timing matters. Instead of firing uncoordinated poll bursts, the coordinator serializes gateway access under a shared request-rate cap (**`4 req/s`** by default, adjustable from `0.5` to `10 req/s`) and refreshes register groups by priority:

| Register / Derived Group | Cadence | Behaviour |
| --- | --- | --- |
| **Airflow & operating mode** | `10 s` | Tracks `pending` → `target` / `measured` airflow (`level_source`) and verifies writes via readback |
| **Temperatures, air quality & status** | `60 s` | Separate read groups for 4 airstream temperatures, rH / CO₂ / VOC, device/frost flags, and gateway RF link stats |
| **Filters, curves & operating hours** | `1 h` | Filter days remaining, humidity/CO₂ curve thresholds, firmware/hours, plus on-demand 230 V input settings when enabled |
| **Psychrometrics, HRV % & `kWh`** | Derived (`0` extra reads) | Computes absolute humidity (`g/m³`), dehumidification margin, sensible HRV efficiency, and restart-safe `W`/`kWh` totals locally |

> [!TIP]
> **Bus-safe UI by design.** Opening the dashboard, scrubbing `6h` / `24h` / `7d` / `30d` history charts, or calling `meltem_ventilation.export_dashboard_config` never issues extra Modbus reads. Sliders commit only on release via atomic `set_airflow` writes, and control entities stay operable as long as a unit answers even if an optional sensor group is unavailable.

## Inside the Dashboard

Once configured, Meltem Modbus registers a live **Meltem** (`mdi:air-filter`) sidebar dashboard (`/meltem-ventilation`) with **zero third-party Marketplace cards**. Views adapt automatically to your setup — **Overview** (direct 2-column room cockpit for 1 unit, whole-house cockpit + room grid for 2+ units), **Climate & HRV** (or **History** for plain-unit setups), **Maintenance & System**, plus **Cross-ventilation** and per-unit **Room detail** subviews. Every screenshot below adapts automatically to your GitHub light/dark theme.

### Room Detail — Native `m³/h`, Sensor Curves, 4-Stream HRV & History

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-room-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-room-light.webp">
  <img alt="Meltem room detail view showing native m³/h room controls, interactive humidity and CO2 control curves, 4-airstream heat recovery schematic, and 24h history chart" src="./docs/images/screenshots/dashboard-room-dark.webp">
</picture>

| Cross-Ventilation Studio & Multi-Room Trend | Multi-Room Climate Trends & 4-Airstream HRV |
| --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-cross-vent-dark.webp"><source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-cross-vent-light.webp"><img alt="Meltem Cross-ventilation Studio showing smart suggestions, Supply/Unchanged/Extract room assignments, balanced distribution preview, and multi-room temperature trend" src="./docs/images/screenshots/dashboard-cross-vent-dark.webp"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-climate-dark.webp"><source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-climate-light.webp"><img alt="Meltem Climate and HRV tab showing 24-hour multi-room temperature comparison chart and 3-column counterflow heat exchanger schematics" src="./docs/images/screenshots/dashboard-climate-dark.webp"></picture> |

| Filter Countdown, System Logbook & Modbus Health | Native Device Pages & Unit Subentries |
| --- | --- |
| <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-maintenance-dark.webp"><source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-maintenance-light.webp"><img alt="Meltem Maintenance and System tab showing urgency-sorted filter bars, system logbook, gateway Modbus link KPIs, and expandable per-unit read health" src="./docs/images/screenshots/dashboard-maintenance-dark.webp"></picture> | <picture><source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/device-unit-dark.webp"><source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/device-unit-light.webp"><img alt="Meltem native Home Assistant room unit device page showing directional fan controls, sensors, and linked automations" src="./docs/images/screenshots/device-unit-dark.webp"></picture> |

### Four Ways to Use the Frontend

- **Automatic sidebar dashboard:** Enabled out of the box at `/meltem-ventilation` and toggleable live under **Configure → Dashboard settings** without restarting Modbus.
- **Lovelace strategies:** Embed the full dashboard, any view (`overview`, `cross-ventilation`, `climate`, `maintenance`, `room`), or a single section (`custom:meltem-ventilation`) inside existing dashboards.
- **9 standalone Card Picker cards:** `meltem-house-control-card`, `meltem-room-card` (`full`, `compact`, `tile`), `meltem-cross-ventilation-card`, `meltem-heat-recovery-card`, `meltem-climate-chart-card`, `meltem-climate-matrix-card`, `meltem-unit-settings-card`, `meltem-filter-maintenance-card`, and `meltem-system-health-card`.
- **Editable YAML / JSON export:** Export the complete dashboard or any single view via `meltem_ventilation.export_dashboard_config`.

More screenshots — including the gateway device page, unit subentries, and setup wizard — along with YAML card options live in the [Dashboard & Custom Cards Guide](./docs/DASHBOARD.md) and [Setup Guide](./docs/SETUP.md#screenshots).

## Quick Start

### Requirements

- **Home Assistant `2026.12.3`** or newer
- **Meltem `M-WRG-GW` gateway** with supported `M-WRG-S` or `M-WRG-II` units paired in the Meltem app
- **Connection:** a **data-capable USB cable** (charge-only cables will not work) to the Home Assistant host, or a reachable local TCP endpoint/bridge carrying raw **RTU over TCP** (default port `5020`) or experimental **Modbus TCP (MBAP)** (default port `502`)

> [!IMPORTANT]
> **Pair units once in the Meltem app first.** Initial pairing between ventilation units and the `M-WRG-GW` gateway requires the Meltem app and internet access (this integration cannot pair units). Once paired, all polling and control run 100% locally offline.

### 1. Install via Home Assistant Marketplace

1. Open **Settings → Marketplace** in Home Assistant.
2. Select **Add from link**, enter `https://github.com/manndreas/meltem-ha`, and connect GitHub when prompted for the custom repository *(or add as a custom integration repository in HACS, or copy `custom_components/meltem_ventilation/` into your HA config folder manually)*.
3. Install **Meltem Modbus** and restart Home Assistant.

### 2. Connect Gateway & Assign Profiles

1. Go to **Settings → Devices & services → Add integration → Meltem Modbus**.
2. Select **USB serial**, **RTU over TCP**, or **Modbus TCP** and enter the serial path (prefer stable `/dev/serial/by-id/...` links) or bridge hostname/IP and TCP port.
3. Let the setup flow read the gateway's unit list, probe optional sensors (`rH`, `CO₂`, `VOC`), and display each unit's App setup code (`R-code`) to match physical labels.
4. Pick the matching [profile](#supported-profiles) from each unit's type plate.

Manage your setup anytime from **Settings → Devices & services → Meltem Modbus**: **Add unit** (or via **Repairs** when newly paired units appear), **Change profile** or **Delete unit** on any unit subentry, **Reconfigure** to switch USB/TCP endpoints while preserving entity IDs, or **Configure** to adjust the **request rate** (`0.5–10 req/s`), toggle **Dashboard settings**, or **Rescan gateway units** (missing units are kept by default). See the [Setup & Configuration Guide](./docs/SETUP.md) and [Removing the Integration](./docs/REMOVE_INTEGRATION.md).

> [!WARNING]
> **Network bridges:** **RTU over TCP** and experimental **Modbus TCP (MBAP)** have no encryption or authentication — use them only on a trusted local network. See [Network Bridges & Protocols](./docs/SETUP.md#network-bridges-and-protocols) for bridge timeouts and MBAP limitations.

## Supported Profiles

Choose the profile matching the series and sensor suffix (`-F`, `-FC`, or `O/VOC-AUL`) on the unit's type plate. Operating variants (`T` touch sensor, `M` Modbus, `Z-T`, `P` plate heat exchanger, or `E` enthalpy heat exchanger) do not need separate profiles:

| Series | Type plate examples | Profile | Optional sensors |
| --- | --- | --- | --- |
| `M-WRG-S` | `M-WRG-S`, `M-WRG-S M`, `M-WRG-S/Z-T` | `M-WRG-S` | — |
| `M-WRG-S` | `M-WRG-S M-F`, `M-WRG-S/Z-T-F` | `M-WRG-S (-F)` | Humidity |
| `M-WRG-S` | `M-WRG-S M-FC`, `M-WRG-S/Z-T-FC` | `M-WRG-S (-FC)` | Humidity, CO₂ |
| `M-WRG-II` | `M-WRG-II P`, `M-WRG-II E-T` | `M-WRG-II` | — |
| `M-WRG-II` | `M-WRG-II P-F`, `M-WRG-II E-T-F` | `M-WRG-II (-F)` | Humidity |
| `M-WRG-II` | `M-WRG-II P-FC`, `M-WRG-II E-T-FC` | `M-WRG-II (-FC)` | Humidity, CO₂ |
| `M-WRG-II` | `M-WRG-II` with `O/VOC-AUL` option | `M-WRG-II (O/VOC-AUL)` | Humidity, CO₂, VOC |

> [!NOTE]
> **Manual profile selection & hardware testing status:** While setup probes optional sensors (humidity, CO₂, VOC), it cannot yet reliably distinguish `M-WRG-S` from `M-WRG-II` automatically — select the exact profile manually during setup.
>
> Direct protocol testing and register-level validation were carried out on `M-WRG-II` devices. A user has also reported normal operation with one `M-WRG-S/Z-T-F` and seven `M-WRG-S` units without dedicated hardware tests. Other variants and register details remain unverified by dedicated measurements; feedback from users with other hardware is very welcome.

### Automations, Service Actions & Localization

- **3 native service actions:** `meltem_ventilation.set_airflow` for atomic native-`m³/h` supply/extract targets, `meltem_ventilation.set_cross_ventilation` for auto-balanced multi-room cross ventilation with frost-protection guards, and `meltem_ventilation.export_dashboard_config` for zero-Modbus YAML/JSON dashboard export.
- **Native filter trigger & condition:** Build maintenance reminders in the visual editor or YAML using the built-in [Filter change due trigger](./docs/TRIGGER_FILTER_CHANGE_DUE.md), [Filter change due condition](./docs/CONDITION_FILTER_CHANGE_DUE.md), and ready-to-copy [Automation Examples](./docs/AUTOMATION_EXAMPLES.md).
- **Full English & German localization:** Every config/options flow, entity, repair notice, dashboard view, and custom card is localized in **English** and **German** (`en` / `de`).

## Troubleshooting & Diagnostics

Readings appear progressively after startup through the staggered rate-limited scheduler. See the [Polling & Diagnostics Guide](./docs/DIAGNOSTICS.md) for refresh intervals, read-group health, write confirmation outcomes, and debug logging.

| Problem | What to check |
| --- | --- |
| **No units found** | Verify the gateway is powered and reachable over the configured connection, and that all units are paired and configured in the Meltem app. |
| **A single unit is unavailable** | Inspect the unit's **Read health** attributes and download diagnostics — see [Unit Availability Troubleshooting](./docs/DIAGNOSTICS.md#a-single-unit-is-unavailable). |
| **Serial port shared with another integration** | Review shared-port settings and timeout behavior in [Serial-Port Troubleshooting](./docs/DIAGNOSTICS.md#serial-port-shared-with-another-integration). |
| **Collecting logs & diagnostics** | Follow the [Log Collection Steps](./docs/DIAGNOSTICS.md#logs) to enable debug logging and download automatically redacted diagnostics. |

## Documentation

### Using Meltem Modbus

| Guide | Covers |
| --- | --- |
| [Setup & Configuration](./docs/SETUP.md) | Identifying units via `R-code`, network bridges, MBAP notes, integration options, and setup screenshots |
| [Dashboard & Custom Cards](./docs/DASHBOARD.md) | Built-in sidebar dashboard, Lovelace strategies, all 9 custom cards, YAML/JSON export, and standard HA cards |
| [Control Behavior & Service Actions](./docs/CONTROLS.md) | Directional & linked fans, quick and sensor modes, intensive ventilation, 230 V external input, and actions |
| [Automation Examples](./docs/AUTOMATION_EXAMPLES.md) | Ready-to-use YAML automations, plus the [Filter change due trigger](./docs/TRIGGER_FILTER_CHANGE_DUE.md) and [condition](./docs/CONDITION_FILTER_CHANGE_DUE.md) |
| [Polling, Read Health & Diagnostics](./docs/DIAGNOSTICS.md) | Refresh intervals, read-group health, write confirmation, gateway counters, and troubleshooting |
| [Removing the Integration](./docs/REMOVE_INTEGRATION.md) | Removing single units, deleting the config entry, and uninstalling cleanly |

### Protocol & Developer Docs

- **Architecture & Hardware:** [Developer Guide](./docs/dev/DEVELOPER.md) · [Observed Hardware & Register Quirks](./docs/dev/MELTEM.md) · [Manufacturer Reference](./docs/dev/reference/README.md) · [UI Style Guide](./docs/dev/UI_STYLE_GUIDE.md) · [Live Gateway Test Plan](./docs/dev/LIVE_GATEWAY_TESTS.md) · [Hardware Backlog](./docs/dev/HARDWARE_BACKLOG.md) · [Quality Scale](./docs/dev/INTEGRATION_QUALITY_SCALE.md)

## Contributing, Support & Disclaimer

Bug reports, hardware observations, and pull requests are welcome — please read [Contributing](./CONTRIBUTING.md) and [Support](./SUPPORT.md) (including Home Assistant logs, a redacted diagnostics download, and your unit/gateway setup) first. All notable changes are listed in the [Changelog](./CHANGELOG.md).

If Meltem Modbus helps your smart home, you can optionally support ongoing development via [GitHub Sponsors](https://github.com/sponsors/manndreas) or [Ko-fi](https://ko-fi.com/manndreas).

> [!CAUTION]
> **Unofficial integration — use at your own risk.** This project is not affiliated with or endorsed by Meltem and comes with no warranty. The authors are not liable for damage to Meltem devices, gateways, Home Assistant hosts, or other connected equipment.

Meltem Modbus is released under the [MIT License](./LICENSE).
