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

## Features

- **Device support:** Connect Meltem `M-WRG-S` and `M-WRG-II` units through
  their `M-WRG-GW` gateway via USB or a network bridge.
- **Simple setup:** Find units already configured in the Meltem app and manage
  each one as a separate Home Assistant device.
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

See the [control guide](./docs/CONTROLS.md) and
[diagnostics guide](./docs/DIAGNOSTICS.md) for details.

## Controls

Each unit has separate supply-air and extract-air `fan` entities. Quick mode,
sensor control, intensive ventilation, external-input configuration numbers,
and the `meltem_ventilation.set_airflow` and
`meltem_ventilation.set_cross_ventilation` actions complement the fans. See
the [control guide](./docs/CONTROLS.md) for how these controls interact,
including balanced and one-sided airflow, cross ventilation, and sensor modes.

## Automations

Use the **Filter change due** trigger and condition to create filter-change
automations. See the [trigger guide](./docs/TRIGGER_FILTER_CHANGE_DUE.md),
[condition guide](./docs/CONDITION_FILTER_CHANGE_DUE.md), and
[ventilation automation example](./docs/AUTOMATION_EXAMPLES.md).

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

The **RTU over TCP** option uses raw RTU frames; **Modbus TCP** uses MBAP
framing. They are separate protocols and require a bridge that supports the
selected one. The M-WRG Modbus bus itself is RTU, and the M-WRG-GW is not
documented as a native Modbus TCP/MBAP server. A brief read-only MBAP
comparison with a real gateway returned matching values, but later connections
were refused; sustained operation and writes remain unverified. The
integration's MBAP path and simulated bridge are tested in software, not with a
real bridge in normal operation. See the
[hardware notes](./docs/dev/MELTEM.md#read-only-modbus-tcp-comparison-on-2026-11-03).
Network connections have no encryption or authentication: use them only on a
trusted local network. Reports from users who test real bridges are welcome.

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

- **Add unit** on the integration page adds a unit that was paired in the
  Meltem app after the initial setup. Home Assistant shows a repair notice when
  the gateway reports such a unit.
- **Change profile** on a unit changes its profile. The integration reloads
  afterwards.
- Deleting a unit removes its device and entities. A later **Scan for new
  units** adds it again if the gateway still reports it.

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
- **Scan for new units** — find changes to units registered with the gateway.
  You are asked before units that are no longer reported are removed.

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
