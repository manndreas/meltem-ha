# Setup and configuration

For installation and the initial setup steps, see the [README](../README.md).

## Identifying units

During setup, the profile list shows each unit's App setup code when available
and lists the sensors detected during probing (`rH`, `CO2`, `VOC`, `–` for no
optional sensors, or `?` if probing did not answer). Match the App setup code
in parentheses to the code below the DataMatrix on the unit label (or in the
Meltem app) to identify which Modbus address belongs to each physical unit.
Choose the profile using the model information on the type plate; the
[README](../README.md#supported-profiles) shows which type plate belongs to
which profile.

For known product IDs, the setup list also shows the device family from the
app catalog and preselects the matching series (`M-WRG-S` or `M-WRG-II`). The
older-family mapping has not yet been verified on hardware. If the selected
profile belongs to a different family, a warning lets you correct the selection
or explicitly continue. Unknown or unreadable product IDs do not cause a
warning. Existing units with a known ID show the product identifier in their
device details.

Units are listed by their Modbus address. New devices are initially named
after the selected model family and, when available, their setup code, for
example `Meltem M-WRG-II (R000001)`. Home Assistant shows this editable name
when assigning devices to areas. If a code cannot be read, the name contains
only the model family; duplicate initial names receive a numeric suffix.

Each unit appears as its own entry under the gateway on the integration page.
Use **Add unit** on the integration page to add an unconfigured unit reported
by the gateway, or **Change profile** on a unit to update its profile without
rescanning. Rename devices like any other Home Assistant device; the new name
is also shown when you change a profile later. Existing device names are not
changed.

## Changing the gateway connection

Choose **Reconfigure** in the integration entry menu to change the gateway
connection or switch between USB serial, RTU over TCP, and experimental Modbus
TCP (MBAP). For USB serial connections, setup and reconfigure list detected
local serial paths (preferring stable `/dev/serial/by-id/...` links) and also
accept custom paths. The new connection is checked before it is saved; existing
units and entity IDs remain.

### Network bridges and protocols

Enter the network endpoint or bridge hostname/IP address and TCP port manually.
Hostnames, including `.local` names, must be resolvable by the Home Assistant
host. Raw RTU-over-TCP uses port `5020` by default; Modbus TCP/MBAP uses `502`.
Automatic network discovery is not supported.

The **RTU over TCP** option uses raw RTU frames; **Modbus TCP (MBAP,
experimental)** uses MBAP framing. They are separate protocols and require a
bridge that supports the selected one. The M-WRG Modbus bus itself is RTU, and
the M-WRG-GW is not documented as a native Modbus TCP/MBAP server. A brief
read-only MBAP comparison with a real gateway returned matching values, but
later connections were refused; sustained operation and writes remain
unverified. The integration's MBAP path and simulated bridge are tested in
software, not with a real bridge in normal operation; see the
[hardware notes](./dev/MELTEM.md#read-only-modbus-tcp-comparison-on-2026-11-03).
On a separate MBAP-to-RTU bridge, set its response timeout to about 1 second;
see [Diagnostics](./DIAGNOSTICS.md#modbus-tcp-through-a-separate-bridge) for
why. Network connections have no encryption or authentication: use them only on
a trusted local network. Reports from users who test real bridges are welcome.

## Integration options

Open the options via **Settings** → **Devices & services** → **Meltem Modbus** →
**Configure**.

- **Change request rate** adjusts the shared read-request cap immediately
  without reloading. It defaults to **4 requests per second** and can be set
  from **0.5 to 10** in steps of **0.5**. See
  [polling and diagnostics](./DIAGNOSTICS.md) for details.
- **Dashboard settings** toggles the built-in **Meltem** Lovelace sidebar
  dashboard on or off immediately without reloading the Modbus connection. See
  [Dashboard](./DASHBOARD.md) for details.
- **Rescan gateway units** reads the gateway's unit list again: new units are
  added and moved units are updated, and the profiles of all units can be
  changed in the same step. If previously configured units are no longer
  reported, you are asked whether to keep them (the safe default for unused
  addresses, for example when a unit is temporarily switched off) or remove
  them together with their devices and entities; missing units whose Modbus
  address was reassigned to another detected unit are always removed to avoid
  duplicate addresses.

## Screenshots

All screenshots adapt automatically to your GitHub light/dark theme. Click any
image to open it full-size, or use the **Light / Dark** links for a specific
theme.

### Setup Wizard — Gateway Connection

Full size: [Light](./images/screenshots/setup-connection-light.webp) · [Dark](./images/screenshots/setup-connection-dark.webp)

<a href="./images/screenshots/setup-connection-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/setup-connection-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/setup-connection-light.webp">
    <img alt="Meltem Modbus setup wizard gateway connection step" src="./images/screenshots/setup-connection-dark.webp">
  </picture>
</a>

### Setup Wizard — Unit Profiles

Full size: [Light](./images/screenshots/setup-profiles-light.webp) · [Dark](./images/screenshots/setup-profiles-dark.webp)

<a href="./images/screenshots/setup-profiles-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/setup-profiles-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/setup-profiles-light.webp">
    <img alt="Meltem Modbus setup wizard detected units and profile assignment" src="./images/screenshots/setup-profiles-dark.webp">
  </picture>
</a>

### Integration & Unit Subentries

Full size: [Light](./images/screenshots/integration-overview-light.webp) · [Dark](./images/screenshots/integration-overview-dark.webp)

<a href="./images/screenshots/integration-overview-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/integration-overview-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/integration-overview-light.webp">
    <img alt="Meltem Modbus integration overview with gateway hub and unit subentries" src="./images/screenshots/integration-overview-dark.webp">
  </picture>
</a>

### Gateway Device Page

Full size: [Light](./images/screenshots/device-gateway-light.webp) · [Dark](./images/screenshots/device-gateway-dark.webp)

<a href="./images/screenshots/device-gateway-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/device-gateway-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/device-gateway-light.webp">
    <img alt="Meltem Gateway M-WRG-GW device page" src="./images/screenshots/device-gateway-dark.webp">
  </picture>
</a>

### Room Unit Device Page

Full size: [Light](./images/screenshots/device-unit-light.webp) · [Dark](./images/screenshots/device-unit-dark.webp)

<a href="./images/screenshots/device-unit-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/device-unit-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/device-unit-light.webp">
    <img alt="Meltem room unit device page showing directional fan controls, sensors, and linked automations" src="./images/screenshots/device-unit-dark.webp">
  </picture>
</a>
