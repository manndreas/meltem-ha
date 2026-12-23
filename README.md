<div align="center">

<img src="./custom_components/meltem_ventilation/brand/logo.png" alt="Meltem Modbus logo" width="72">

# Meltem Modbus

**Unofficial Home Assistant integration & live ventilation dashboard for Meltem `M-WRG-S` and `M-WRG-II` units**

Local control and monitoring via the Meltem `M-WRG-GW` gateway over USB serial, raw RTU-over-TCP, or experimental Modbus TCP (MBAP) — no cloud required after pairing.

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/integration)
[![Home Assistant 2026.11+](https://img.shields.io/badge/Home%20Assistant-2026.11%2B-18BCF2.svg)](https://www.home-assistant.io/)
[![Local Polling](https://img.shields.io/badge/IoT%20Class-Local%20Polling-2EA44F.svg)](https://www.home-assistant.io/blog/2016/02/12/classifying-the-internet-of-things/#local-polling)
[![CI](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml)
[![GitHub Release](https://img.shields.io/github/v/release/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/releases)
[![License](https://img.shields.io/github/license/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/blob/main/LICENSE)

[Highlights](#highlights) · [Dashboard & Cards](#built-in-dashboard--custom-cards) · [Screenshots](#screenshots) · [Controls](#controls--automations) · [Supported Profiles](#supported-profiles) · [Installation](#installation) · [Documentation](#documentation)

<a href="./docs/images/screenshots/dashboard-overview-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-overview-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-overview-light.png">
    <img alt="Meltem Modbus Home Assistant ventilation dashboard" src="./docs/images/screenshots/dashboard-overview-dark.png">
  </picture>
</a>

<sub>Built-in <strong>Meltem</strong> sidebar dashboard — adapts automatically to light &amp; dark themes · Full size: <a href="./docs/images/screenshots/dashboard-overview-light.png">Light</a> · <a href="./docs/images/screenshots/dashboard-overview-dark.png">Dark</a></sub>

</div>

---

## Highlights

| Area | What you get |
| --- | --- |
| **Local by design** | Direct `M-WRG-GW` communication over USB serial, raw RTU-over-TCP, or experimental Modbus TCP (MBAP) — no cloud after initial pairing. |
| **Built-in dashboard & 7 cards** | Automatic **Meltem** (`mdi:air-filter`) sidebar dashboard (`en` / `de`), Lovelace strategies, 7 native-`m³/h` cards, and editable YAML/JSON export. |
| **Precision ventilation control** | Separate or linked supply/extract `fan` entities, quick & sensor modes, intensive override, and native-`m³/h` actions including multi-room cross ventilation. |
| **Air quality, HRV & energy** | Temperatures, airflow & balance, humidity, CO₂, VOC, dehumidification readiness, heat recovery efficiency, and optional thermal power (`W`) & energy (`kWh`). |
| **Maintenance & diagnostics** | Filter countdown with automation triggers/conditions, per-unit read-health & write confirmation, optional operating hours, and interactive Repairs. |

## Built-in dashboard & custom cards

Once configured, the integration automatically adds a responsive **Meltem** dashboard (`/meltem-ventilation`) to your Home Assistant sidebar — with no manual YAML or extra frontend packages required. You can toggle it live under **Configure → Dashboard settings**, embed views or sections via Lovelace strategies, pick any card individually from the Card Picker, or export editable YAML/JSON via `meltem_ventilation.export_dashboard_config`.

| Custom card | What it provides |
| --- | --- |
| `meltem-house-control-card` | Whole-house supply/extract totals, balance gauge, optional thermal KPIs, quick presets, intensive override, and one-tap cross-ventilation exit |
| `meltem-room-card` | Single-unit native-`m³/h` control (`coupled` or `split` sliders), quick modes, intensive override, capability-gated sensor control, and clickable climate chips |
| `meltem-cross-ventilation-card` | Interactive Supply / Unchanged / Extract studio with frost-protection & capacity guards, live balanced distribution preview, and scene presets |
| `meltem-heat-recovery-card` | 4-airstream counterflow heat-exchanger schematic with HRV efficiency badge, `ΔT` gain, dehumidification margin, and optional `W`/`kWh` KPIs |
| `meltem-climate-chart-card` | Interactive `6h` / `24h` / `7d` Recorder history charts for airflow, temperatures (`ΔT` band), CO₂, humidity (with threshold lines), and HRV |
| `meltem-unit-settings-card` | Visual humidity & CO₂ sensor-control curve editor with live markers, validation, batched Modbus-safe saving, and optional 230 V external input settings |
| `meltem-health-maintenance-card` | Gateway Modbus telemetry, urgency-sorted filter countdown bars, expandable per-unit read-group & write health, and optional cumulative counters |

See the [dashboard & custom cards guide](./docs/DASHBOARD.md) for YAML options, Lovelace strategies, and copy-pasteable standard Home Assistant card examples.

## Screenshots

All screenshots adapt automatically to your light/dark theme. Click any preview to open it full-size, or use the **Light / Dark** links. Full walkthroughs are available in the [dashboard guide](./docs/DASHBOARD.md#screenshots) and [setup guide](./docs/SETUP.md#screenshots).

<details open>
<summary><strong>Room detail</strong> — room control, humidity &amp; CO₂ curves, HRV schematic, and history chart</summary>

Cards: `meltem-room-card`, `meltem-unit-settings-card`, `meltem-heat-recovery-card`, `meltem-climate-chart-card` · Full size: [Light](./docs/images/screenshots/dashboard-room-light.png) · [Dark](./docs/images/screenshots/dashboard-room-dark.png)

<a href="./docs/images/screenshots/dashboard-room-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-room-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-room-light.png">
    <img alt="Meltem room detail view showing full room control, sensor control curves, heat recovery schematic, and history chart" src="./docs/images/screenshots/dashboard-room-dark.png">
  </picture>
</a>

</details>

<details>
<summary><strong>Cross-ventilation Studio</strong> — supply/extract room pairing, live balance preview, and airflow history</summary>

Cards: `meltem-cross-ventilation-card`, `meltem-climate-chart-card` · Full size: [Light](./docs/images/screenshots/dashboard-cross-vent-light.png) · [Dark](./docs/images/screenshots/dashboard-cross-vent-dark.png)

<a href="./docs/images/screenshots/dashboard-cross-vent-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-cross-vent-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-cross-vent-light.png">
    <img alt="Meltem Cross-ventilation Studio showing room supply/extract assignments, live balanced flow preview, and whole-house airflow history" src="./docs/images/screenshots/dashboard-cross-vent-dark.png">
  </picture>
</a>

</details>

<details>
<summary><strong>Climate &amp; HRV</strong> — 24-hour temperature recovery chart and per-room heat exchanger schematics</summary>

Cards: `meltem-climate-chart-card`, `meltem-heat-recovery-card` · Full size: [Light](./docs/images/screenshots/dashboard-climate-light.png) · [Dark](./docs/images/screenshots/dashboard-climate-dark.png)

<a href="./docs/images/screenshots/dashboard-climate-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-climate-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-climate-light.png">
    <img alt="Meltem Climate and HRV tab showing 24-hour heat recovery temperature chart and room heat exchanger schematics" src="./docs/images/screenshots/dashboard-climate-dark.png">
  </picture>
</a>

</details>

<details>
<summary><strong>Maintenance &amp; System</strong> — gateway link KPIs, filter countdown bars, and expandable per-unit read health</summary>

Card: `meltem-health-maintenance-card` · Full size: [Light](./docs/images/screenshots/dashboard-maintenance-light.png) · [Dark](./docs/images/screenshots/dashboard-maintenance-dark.png)

<a href="./docs/images/screenshots/dashboard-maintenance-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-maintenance-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-maintenance-light.png">
    <img alt="Meltem Maintenance and System tab showing gateway link KPIs, filter countdown bars, and expandable per-unit read health" src="./docs/images/screenshots/dashboard-maintenance-dark.png">
  </picture>
</a>

</details>

<details>
<summary><strong>Device pages</strong> — room unit controls &amp; sensors and gateway whole-house totals</summary>

**Room Unit (`M-WRG-II -FC`)** · Full size: [Light](./docs/images/screenshots/device-unit-light.png) · [Dark](./docs/images/screenshots/device-unit-dark.png)

<a href="./docs/images/screenshots/device-unit-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/device-unit-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/device-unit-light.png">
    <img alt="Meltem room unit device page showing controls, sensors, and automations" src="./docs/images/screenshots/device-unit-dark.png">
  </picture>
</a>

**Gateway (`M-WRG-GW`)** · Full size: [Light](./docs/images/screenshots/device-gateway-light.png) · [Dark](./docs/images/screenshots/device-gateway-dark.png)

<a href="./docs/images/screenshots/device-gateway-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/device-gateway-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/device-gateway-light.png">
    <img alt="Meltem gateway device page showing whole-house airflow totals and connection status" src="./docs/images/screenshots/device-gateway-dark.png">
  </picture>
</a>

</details>

<details>
<summary><strong>Setup wizard &amp; integration overview</strong> — unit discovery, profile assignment, and subentries</summary>

**Integration & Unit Subentries** · Full size: [Light](./docs/images/screenshots/integration-overview-light.png) · [Dark](./docs/images/screenshots/integration-overview-dark.png)

<a href="./docs/images/screenshots/integration-overview-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/integration-overview-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/integration-overview-light.png">
    <img alt="Meltem Modbus integration overview page with gateway hub and unit subentries" src="./docs/images/screenshots/integration-overview-dark.png">
  </picture>
</a>

**Setup — Unit Discovery & Profiles** · Full size: [Light](./docs/images/screenshots/setup-profiles-light.png) · [Dark](./docs/images/screenshots/setup-profiles-dark.png)

<a href="./docs/images/screenshots/setup-profiles-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/setup-profiles-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/setup-profiles-light.png">
    <img alt="Meltem Modbus setup wizard showing detected units and model profile assignment" src="./docs/images/screenshots/setup-profiles-dark.png">
  </picture>
</a>

</details>

## Controls & automations

- **Directional & linked fans:** Each unit exposes separate **Supply air** and **Extract air** `fan` entities for balanced, unbalanced, or one-sided operation, plus a **Link supply and extract air** switch (off by default) for single-slider balanced control.
- **Modes & overrides:** Switch between **Quick mode** (`Low`, `Medium`, `High`), capability-gated **Sensor control** (humidity, CO₂, auto), and temporary **Intensive ventilation** overrides.
- **Thresholds & external input:** Adjust humidity and CO₂ control-curve thresholds on supported units, plus optional (disabled by default) wired 230 V external control input settings.
- **Service actions:** Use `meltem_ventilation.set_airflow` for atomic native-`m³/h` supply/extract targets, `meltem_ventilation.set_cross_ventilation` for auto-balanced cross ventilation across rooms, and `meltem_ventilation.export_dashboard_config` for editable dashboard YAML/JSON.
- **Filter reminders:** Build maintenance automations with the built-in **Filter change due** trigger and condition.

Explore the full guides: [Control behavior & actions](./docs/CONTROLS.md) · [Automation examples](./docs/AUTOMATION_EXAMPLES.md) · [Filter change trigger](./docs/TRIGGER_FILTER_CHANGE_DUE.md) · [Filter change condition](./docs/CONDITION_FILTER_CHANGE_DUE.md)

## Supported profiles

Choose the profile matching the series and sensor suffix (`-F`, `-FC`, or `O/VOC-AUL`) on the unit's type plate. Operating variants (`T` touch sensor, `M` Modbus, `Z-T`, `P` plate heat exchanger, or `E` enthalpy heat exchanger) do not need separate profiles:

| Series | Type plate examples | Profile | Optional sensors | Max flow |
| --- | --- | --- | --- | --- |
| `M-WRG-S` | `M-WRG-S`, `M-WRG-S M`, `M-WRG-S/Z-T` | `M-WRG-S` | — | `97 m³/h` |
| `M-WRG-S` | `M-WRG-S M-F`, `M-WRG-S/Z-T-F` | `M-WRG-S (-F)` | Humidity | `97 m³/h` |
| `M-WRG-S` | `M-WRG-S M-FC`, `M-WRG-S/Z-T-FC` | `M-WRG-S (-FC)` | Humidity, CO₂ | `97 m³/h` |
| `M-WRG-II` | `M-WRG-II P`, `M-WRG-II E-T` | `M-WRG-II` | — | `100 m³/h` |
| `M-WRG-II` | `M-WRG-II P-F`, `M-WRG-II E-T-F` | `M-WRG-II (-F)` | Humidity | `100 m³/h` |
| `M-WRG-II` | `M-WRG-II P-FC`, `M-WRG-II E-T-FC` | `M-WRG-II (-FC)` | Humidity, CO₂ | `100 m³/h` |
| `M-WRG-II` | `M-WRG-II` with `O/VOC-AUL` option | `M-WRG-II (O/VOC-AUL)` | Humidity, CO₂, VOC | `100 m³/h` |

> [!NOTE]
> **Manual profile selection & hardware testing status:**
> While setup probes optional sensors (humidity, CO₂, VOC), it cannot yet reliably distinguish `M-WRG-S` from `M-WRG-II` automatically — select the exact profile manually during setup.
>
> Direct protocol testing and register-level validation were carried out on `M-WRG-II` devices. A user has also reported normal operation with one `M-WRG-S/Z-T-F` and seven `M-WRG-S` units without dedicated hardware tests. Other variants and register details remain unverified by dedicated measurements; feedback from users with other hardware is very welcome.

## Installation

### Requirements

- **Home Assistant** `2026.11.0` or newer
- **Meltem `M-WRG-GW` gateway** with supported `M-WRG-S` / `M-WRG-II` units paired in the Meltem app
- **Connection:** either a **data-capable USB cable** (charge-only cables will not work) to the Home Assistant host, or a reachable TCP endpoint/bridge carrying raw **RTU over TCP** or experimental **Modbus TCP (MBAP)**

> [!IMPORTANT]
> **Pairing and internet access:** Pair each unit with the gateway in the Meltem app first (pairing requires internet access; this integration cannot pair units). Once paired, all communication runs locally with no internet or Meltem cloud required.

### Marketplace (recommended)

1. Open **Settings → Marketplace**.
2. Select **Add from link** and enter `https://github.com/manndreas/meltem-ha`.
3. Connect GitHub when prompted for the custom repository.
4. Install **Meltem Modbus** and continue to setup.

Updates still require a Home Assistant restart.

### Manual

Copy `custom_components/meltem_ventilation/` into your Home Assistant config directory and restart Home Assistant.

To remove the config entry and uninstall the integration, follow the [removal instructions](./docs/REMOVE_INTEGRATION.md).

## Setup & configuration

### Initial setup

1. Open **Settings → Devices & Services → Add Integration** and search for **Meltem Modbus**.
2. Choose **USB serial**, **RTU over TCP**, or **Modbus TCP** and enter the serial port or bridge hostname/IP address and TCP port.
3. Let the integration read the configured unit list from the gateway.
4. Assign the correct [profile](#supported-profiles) to each detected unit.

When available, the App setup code helps match a detected unit to its physical label. New devices are initially named after their model family and setup code (for example `Meltem M-WRG-II (R000001)`) and can be renamed freely in Home Assistant. See the [setup guide](./docs/SETUP.md) for more on identifying units.

> [!WARNING]
> **Network bridges:** **RTU over TCP** and experimental **Modbus TCP (MBAP)** have no encryption or authentication and should only be used on a trusted local network. See [network bridges and protocols](./docs/SETUP.md#network-bridges-and-protocols) for bridge requirements and MBAP limitations.

### Managing units & options

- **Add unit** *(integration page or **Settings → System → Repairs**)* — adds units paired in the Meltem app after initial setup.
- **Change profile** *(unit entry menu)* — updates a unit's profile and reloads the integration.
- **Delete unit** *(unit entry menu)* — removes the unit's device and entities; a later **Rescan gateway units** or **Add unit** re-adds it if the gateway still reports it.
- **Configure** *(**Settings → Devices & Services → Meltem Modbus → Configure**)*:
  - **Change request rate** — adjust how often the gateway is polled (`0.5–10` req/s, default `4`).
  - **Dashboard settings** — show or hide the built-in **Meltem** sidebar dashboard immediately without restarting Modbus.
  - **Rescan gateway units** — detect added, moved, or removed units; missing units are kept by default unless you choose to remove them.
- **Reconfigure** *(integration menu)* — change the serial port, network endpoint, or protocol while preserving existing units and entity IDs.

## Troubleshooting & diagnostics

Readings update periodically via a staggered rate-limited scheduler and may take a short while to appear after startup. See the [diagnostics guide](./docs/DIAGNOSTICS.md) for polling intervals, connection health, optional sensors, and log collection.

| Problem | What to check |
| --- | --- |
| **No units found** | Verify the gateway is powered and reachable over the configured connection, and that all units are paired and fully configured in the Meltem app. |
| **A single unit is unavailable** | Inspect the unit's **Read health** attributes and download diagnostics — see [unit availability troubleshooting](./docs/DIAGNOSTICS.md#a-single-unit-is-unavailable). |
| **Serial port shared with another integration** | Review shared-port settings and timeout behavior in the [serial-port troubleshooting guide](./docs/DIAGNOSTICS.md#serial-port-shared-with-another-integration). |
| **Collecting logs** | Follow the [log collection steps](./docs/DIAGNOSTICS.md#logs) to enable debug logs and download redacted diagnostics. |

## Documentation

| Guide | Topics |
| --- | --- |
| [Setup & configuration](./docs/SETUP.md) | Identifying units, network bridges, MBAP notes, integration options, and setup screenshots |
| [Dashboard & custom cards](./docs/DASHBOARD.md) | Built-in sidebar dashboard, Lovelace strategies, all 7 custom cards, YAML/JSON export, and standard HA cards |
| [Control behavior](./docs/CONTROLS.md) | Directional & linked fans, quick and sensor modes, intensive ventilation, external input, and service actions |
| [Automation examples](./docs/AUTOMATION_EXAMPLES.md) | Ready-to-use YAML automations, plus the [Filter change due trigger](./docs/TRIGGER_FILTER_CHANGE_DUE.md) and [condition](./docs/CONDITION_FILTER_CHANGE_DUE.md) |
| [Polling & diagnostics](./docs/DIAGNOSTICS.md) | Refresh intervals, read health, write confirmation, gateway counters, and troubleshooting |
| [Removing the integration](./docs/REMOVE_INTEGRATION.md) | Removing single units, deleting the config entry, and uninstalling |
| [Support](./SUPPORT.md) · [Changelog](./CHANGELOG.md) · [Contributing](./CONTRIBUTING.md) | Issue report checklist, release history, and development setup |

## Support & disclaimer

Please include Home Assistant logs, a diagnostics download, and a short description of your unit/gateway setup when opening an issue — [SUPPORT.md](./SUPPORT.md) lists everything that helps.

> [!CAUTION]
> **Unofficial integration — use at your own risk.** This project is not affiliated with or endorsed by Meltem and comes with no warranty. The authors are not liable for damage to Meltem devices, gateways, Home Assistant hosts, or other connected equipment.
