# Meltem Modbus Home Assistant Custom Integration

[![HACS Custom](https://img.shields.io/badge/HACS-Custom-41BDF5.svg)](https://github.com/hacs/integration)
[![CI](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/manndreas/meltem-ha/actions/workflows/ci.yml)
[![GitHub Release](https://img.shields.io/github/v/release/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/releases)
[![License](https://img.shields.io/github/license/manndreas/meltem-ha)](https://github.com/manndreas/meltem-ha/blob/main/LICENSE)

**Unofficial** Home Assistant custom integration for Meltem `M-WRG-S` and `M-WRG-II`
ventilation units via the Meltem `M-WRG-GW` gateway using Modbus RTU over USB,
raw RTU-over-TCP, or Modbus TCP/MBAP through a compatible bridge.

Use this integration at your own risk. It is an unofficial project and comes
with no warranty. The authors are not liable for damage to Meltem devices,
gateways, Home Assistant hosts, or other connected equipment.

<a href="./docs/images/screenshots/dashboard-overview-dark.png">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/images/screenshots/dashboard-overview-dark.png">
    <source media="(prefers-color-scheme: light)" srcset="./docs/images/screenshots/dashboard-overview-light.png">
    <img alt="Meltem Modbus Home Assistant ventilation dashboard" src="./docs/images/screenshots/dashboard-overview-dark.png">
  </picture>
</a>

## Features

- **Device support:** Connect Meltem `M-WRG-S` and `M-WRG-II` units through
  their `M-WRG-GW` gateway via USB or a network bridge.
- **Simple setup:** Find units already configured in the Meltem app and manage
  each one as a separate Home Assistant device.
- **Built-in sidebar dashboard & 7 custom cards:** Automatically adds a live
  **Meltem** (`mdi:air-filter`) Lovelace dashboard in the Home Assistant
  sidebar (toggleable live under **Configure** → **Dashboard settings** without
  reloading Modbus) plus 7 native-`m³/h` custom cards in the Card Picker:
  room control, whole-house cockpit, interactive cross-ventilation studio,
  4-airstream heat recovery schematic, Recorder history charts, visual sensor
  control-curve editor, and a maintenance & Modbus system-health cockpit — plus
  editable YAML/JSON export via `meltem_ventilation.export_dashboard_config`.
- **Ventilation control:** Adjust supply and extract air separately, use quick
  and sensor-based modes, and switch on intensive ventilation. Service actions
  set supply and extract airflow directly in m³/h or coordinate cross
  ventilation across multiple rooms. Supported units allow you to adjust
  humidity and CO2 thresholds, plus optional external control input settings.
- **Air, heat recovery, and unit status:** See temperatures, airflow and filter
  status, plus humidity, CO2, VOC, dehumidification readiness, heat recovery
  efficiency, and optional recovered or lost heating power and energy where
  supported by your unit.
- **Maintenance and automations:** Use filter-change triggers and conditions
  to create reminders and automations.
- **Diagnostics:** Check connection and unit health, view optional information
  such as operating hours, and receive repair notices for newly detected units
  or sensors that report no value.

See the [control guide](./docs/CONTROLS.md),
[dashboard & custom cards guide](./docs/DASHBOARD.md), and
[diagnostics guide](./docs/DIAGNOSTICS.md) for details.

## Controls

Each unit has separate supply-air and extract-air `fan` entities plus a
**Link supply and extract air** switch (off by default) for single-slider
balanced control. Quick mode, sensor control, intensive ventilation,
external-input configuration numbers, and the `meltem_ventilation.set_airflow`
and `meltem_ventilation.set_cross_ventilation` actions complement the fans. See
the [control guide](./docs/CONTROLS.md) for how these controls interact,
including balanced and one-sided airflow, cross ventilation, and sensor modes.

## Automations

Use the **Filter change due** trigger and condition to create filter-change
automations. See the [trigger guide](./docs/TRIGGER_FILTER_CHANGE_DUE.md),
[condition guide](./docs/CONDITION_FILTER_CHANGE_DUE.md), and
[ventilation automation example](./docs/AUTOMATION_EXAMPLES.md).

## Screenshots

All screenshots adapt automatically to your light/dark theme. Click any image
to open it full-size, or use the **Light / Dark** links to view a specific
theme in full resolution. The hero image above shows the built-in **Overview**
tab (`meltem-house-control-card` and `meltem-room-card`); expand any view below
to inspect the remaining dashboard tabs, device pages, and setup wizard. Full
walkthroughs are also in the [dashboard guide](./docs/DASHBOARD.md#screenshots)
and [setup guide](./docs/SETUP.md#screenshots).

<details open>
<summary><strong>Room detail</strong> — room control, humidity &amp; CO2 curves, HRV schematic, and history</summary>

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
<summary><strong>Cross-ventilation Studio</strong> — room supply/extract pairing, live balance preview, and airflow history</summary>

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

## Installation

### Requirements

- Home Assistant `2026.11.0` or newer
- a Meltem `M-WRG-GW` gateway
- supported `M-WRG-S` / `M-WRG-II` units paired with the gateway using the
  Meltem app
- either the gateway connected to the Home Assistant host via USB, or a
  reachable TCP endpoint on the gateway or a bridge that transports raw
  Modbus RTU frames or Modbus TCP/MBAP
  > **Note:** Use a USB cable that is fully wired for data — charge-only cables will not work.

> **Pairing and internet access:** Pair each unit with the gateway in the Meltem
> app; pairing requires an internet connection. This integration cannot pair
> units. After pairing, it communicates locally with the gateway, so ongoing
> use of the integration does not require internet access or the Meltem cloud.

Network connections (**RTU over TCP** and experimental **Modbus TCP (MBAP)**)
have no encryption or authentication and should only be used on a trusted local
network; see the [setup guide](./docs/SETUP.md#network-bridges-and-protocols)
for bridge requirements and MBAP limitations.

### Marketplace

1. Open `Settings` -> `Marketplace`
2. Select `Add from link` and enter `https://github.com/manndreas/meltem-ha`
3. Connect GitHub when prompted for the custom repository
4. Install `Meltem Modbus` and continue to setup

Updates still require a Home Assistant restart.

### Manual

Copy `custom_components/meltem_ventilation/` into your Home Assistant config
directory and restart Home Assistant.

To remove the config entry and uninstall the integration, follow the
[removal instructions](./docs/REMOVE_INTEGRATION.md).

## Setup

1. Open `Settings` -> `Devices & Services`
2. Click `Add Integration`
3. Search for `Meltem Modbus`
4. Choose USB serial, RTU over TCP, or Modbus TCP and enter the required serial
   port or bridge hostname/IP address and TCP port
5. Let the integration read the configured unit list from the gateway
6. Assign the correct profile to each detected unit

When available, the App setup code helps you match a detected unit to its
label. Choose its profile using the model on the type plate. New devices are
initially named after the selected model family and, when available, their
setup code (for example `Meltem M-WRG-II (R000001)`), and can be renamed in
Home Assistant. See the [setup guide](./docs/SETUP.md) for more on identifying
units.

### Units

- **Add unit** on the integration page (or the interactive repair notice under
  **Settings** -> **System** -> **Repairs**) adds units paired in the Meltem
  app after the initial setup.
- **Change profile** on a unit changes its profile. The integration reloads
  afterwards.
- Deleting a unit removes its device and entities. A later **Rescan gateway
  units** or **Add unit** adds it again if the gateway still reports it.

## Supported profiles

- `M-WRG-S (-F, -FC)`
- `M-WRG-II (-F, -FC, O/VOC-AUL)`

Choose the profile by the sensor suffix on the type plate (`-F` or `-FC`).
The operating variant does not change the profile, for example `T` with the
InControl touch sensor or `M` with Modbus:

| Type plate, for example | Profile |
| --- | --- |
| `M-WRG-S`, `M-WRG-S M`, `M-WRG-S/Z-T` | `M-WRG-S` |
| `M-WRG-S M-F`, `M-WRG-S/Z-T-F` | `M-WRG-S (-F)` |
| `M-WRG-S M-FC`, `M-WRG-S/Z-T-FC` | `M-WRG-S (-FC)` |
| `M-WRG-II P`, `M-WRG-II E-T` | `M-WRG-II` |
| `M-WRG-II P-F`, `M-WRG-II E-T-F` | `M-WRG-II (-F)` |
| `M-WRG-II P-FC`, `M-WRG-II E-T-FC` | `M-WRG-II (-FC)` |
| `M-WRG-II` with the `O/VOC-AUL` option | `M-WRG-II (O/VOC-AUL)` |

The `M-WRG-S` profiles also cover `M-WRG-S/Z-T` variants paired with the
gateway (for example `M-WRG-S (-F)` for `M-WRG-S/Z-T-F`). The `M-WRG-II`
profiles support both `P` units with a plate heat exchanger and `E` units with
an enthalpy heat exchanger that also recovers moisture. Choose the profile
based on the unit's sensors; no separate `Z-T`, `P`, or `E` profile is needed.

The integration can detect optional sensors such as humidity, CO2 and VOC, but
it cannot yet reliably distinguish `M-WRG-S` from `M-WRG-II` automatically.
During setup, choose the exact profile manually.

Direct protocol testing and register-level validation were carried out on
`M-WRG-II` devices. A user has also reported the integration working as
intended in normal use with one `M-WRG-S/Z-T-F` unit and seven `M-WRG-S` units,
without specifying further details or running dedicated hardware tests. Other
variants and register details remain unverified by dedicated measurements;
feedback from users with different hardware is very welcome.

## Options

Open the integration options via `Settings` -> `Devices & Services` -> `Meltem Modbus`
-> `Configure`.

- **Change request rate** — adjust how often the integration queries the
  gateway.
- **Dashboard settings** — show or hide the built-in **Meltem** ventilation
  dashboard in the Home Assistant sidebar (applies immediately without
  restarting the Modbus connection).
- **Rescan gateway units** — find changes to units registered with the gateway.
  If previously configured units are not reported, you can choose whether to
  keep or remove them.

To change the gateway connection, choose `Reconfigure` in the integration
menu. Existing units and entity IDs remain. See the
[setup guide](./docs/SETUP.md) for details about these options and network
connections.

## Polling and diagnostics

Readings update periodically and may take a little time to appear after
startup. The [diagnostics guide](./docs/DIAGNOSTICS.md) covers refresh times,
connection health, optional sensors, and collecting logs.

## Troubleshooting

### No units found

Check that:

- the gateway is powered and reachable over the configured connection
- the units were already added in the Meltem app
- the units are fully configured in the `M-WRG-GW` gateway

### A single unit is unavailable

Check the **Read health** attributes and download diagnostics. See
[unit availability troubleshooting](./docs/DIAGNOSTICS.md#a-single-unit-is-unavailable)
for details.

### Serial port shared with another integration

See the
[serial-port troubleshooting guide](./docs/DIAGNOSTICS.md#serial-port-shared-with-another-integration)
for shared-port settings and timeout behavior.

### Logs

Follow the [log collection steps](./docs/DIAGNOSTICS.md#logs).

## Support

Please include Home Assistant logs and a short description of your unit/gateway
setup when opening an issue; [SUPPORT.md](./SUPPORT.md) lists what helps.

For release notes and development guidance, see [CHANGELOG.md](./CHANGELOG.md)
and [CONTRIBUTING.md](./CONTRIBUTING.md).
