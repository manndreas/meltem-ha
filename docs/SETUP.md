# Setup and configuration

For installation and the initial setup steps, see the [README](../README.md).

## Hardware and connection

- **Direct USB (recommended):** Connect the `M-WRG-GW` gateway directly to your
  Home Assistant host with a **data-capable micro-USB-B cable**. The gateway has
  a built-in USB serial bridge that powers the device and exposes Modbus RTU
  over USB — no external RS-485 converter is needed, and the integration
  configures `19200 8E1` automatically.
- **Local RTU-over-TCP bridge:** If the gateway is placed away from your Home
  Assistant host, attach it to a small network bridge on the same trusted LAN —
  for example a Raspberry Pi running `ser2net` forwarding the gateway's USB
  serial port at `19200 8E1` to TCP port `5020`, or a local ESP32 / ESPHome
  serial stream server. See [Network bridges and protocols](#network-bridges-and-protocols)
  below for bridge timeouts and security notes.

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
after the selected model family, for example `Meltem M-WRG-II` (with numeric
suffixes `(2)`, `(3)`, and so on for additional units of the same family;
setup codes are never embedded in default device names). Home Assistant shows
this editable name when assigning devices to areas.

Each unit appears as its own entry under the gateway on the integration page.
Use **Add unit** on the integration page to either **Pair new ventilation unit**
locally over radio or **Add already paired unit** reported by the gateway, or
**Change profile** on a unit to update its profile without rescanning. Rename
devices like any other Home Assistant device; the new name is also shown when
you change a profile later. Existing device names are not changed.

## Day-1 empty gateway setup (0 units)

You do not need the Meltem app or cloud access to commission a brand-new or
factory-reset `M-WRG-GW` gateway:

- Both **USB auto-discovery** and **manual setup** (USB serial, RTU over TCP,
  or Modbus TCP) detect when the gateway reports `0` paired units and offer an
  **Empty gateway** confirmation step instead of failing setup.
- Completing setup creates the gateway hub device and opens the built-in
  **Meltem** dashboard with an empty-gateway onboarding prompt while a
  lightweight `20 s` liveness heartbeat keeps **Modbus connection** online.
- Pair your first unit right away from the dashboard (**Settings → Advanced &
  gateway → Pair first unit**) or from **Settings → Devices & services → Meltem
  Modbus → Add unit → Pair new ventilation unit**.

## Local unit pairing and unbinding (100% cloud-free)

Up to `15` ventilation units (Modbus addresses `2..16`) can be paired to and
unbound from the `M-WRG-GW` gateway completely locally over Modbus without the
Meltem app or cloud account.

### Pairing a new unit

Start pairing from either of two equivalent entry points (Home Assistant
administrator rights required):

1. **Meltem Dashboard:** open **Meltem → Settings → Advanced & gateway → Pair
   unit** (or **Pair first unit** on an empty gateway, which opens directly to
   **Advanced & gateway**) to launch the 4-step Pairing Wizard (*1. Identify →
   2. Power cycle → 3. Pairing → 4. Save unit*).
2. **Home Assistant Settings:** open **Settings → Devices & services → Meltem
   Modbus → Add unit → Pair new ventilation unit** (use **Add already paired
   unit** if the unit is already bound to the gateway).

Both paths support:

- **Code / QR (P2P mode, recommended):** scan or type the unit's DataMatrix
  string or 6-digit hexadecimal `R-code` (from the label on the ventilation
  unit) to bind that exact unit. Gateway QR codes and `R000000` are rejected,
  and raw codes are never echoed in logs, error messages, or diagnostics.
- **Broadcast mode:** leave the pairing code empty (or select **Broadcast**)
  to pair whichever single ventilation unit is currently in its 5-minute
  power-cycle pairing window. Make sure only one unit is in pairing mode at a
  time.
- **Automatic `M-WRG-II` / `M-WRG-S` detection:** leaving the series on
  **Automatic** runs a `45 s` `M-WRG-II` pass followed by a `45 s` `M-WRG-S`
  pass (or you can preselect `M-WRG-II` / `M-WRG-S` and an explicit free
  gateway address under **Advanced options**). After binding succeeds, the
  integration verifies the unit's product ID and firmware; if an `M-WRG-S` unit
  responded during the `M-WRG-II` pass and exited pairing mode, the wizard
  guides you to power-cycle it for 5 seconds and retry pre-locked to `M-WRG-S`.
- **Save or undo:** once paired, assign the room/unit name and verify the model
  profile against the unit's type plate. In the dashboard wizard, you can also
  click **Undo pairing** on Step 4 to release the gateway slot immediately
  without adding the unit to Home Assistant. Newly paired units typically
  populate full airflow and sensor telemetry within `60–75 s` after binding.

> [!NOTE]
> **Air-gapped LANs and local NTP for weekly schedules:** On `M-WRG-GW`,
> the gateway's UTC clock is read-only over USB Modbus and is populated via
> Ethernet NTP, whereas timezone offset and EU daylight-saving rules are synced
> locally from Home Assistant via **Settings → Advanced & gateway → Sync
> timezone** or `meltem_ventilation.sync_gateway_time_settings`. If your
> gateway runs on a completely air-gapped LAN without internet access and you
> use on-device weekly schedules, provide a local NTP server on that LAN (for
> example via router DHCP Option 42) so the gateway clock stays synced.

### Unbinding a unit

To remove a unit from both the gateway's radio binding table and Home
Assistant, open **Meltem → Settings** and either expand **Paired ventilation
units** under **Advanced & gateway** or open a room's `⋮` menu and choose
**Unbind from gateway…** (admin-only, confirmation dialog). Unbinding
frees the gateway slot, removes the Home Assistant unit subentry, prunes its
local filter-maintenance and building-physics options, and clears cached Home
Assistant device names if that gateway slot is reused later.
*(Deleting a unit subentry directly under Settings removes it only from Home
Assistant without unbinding it from the gateway.)*

> [!WARNING]
> **Parallel Meltem app usage:** Local pairing and unbinding modify the
> gateway's RF binding table directly and do not update the Meltem cloud device
> list. If you still use the official Meltem app in parallel, cloud and local
> unit lists can diverge.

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

All everyday integration options can be edited live either directly in the
built-in dashboard under **Meltem → Settings** (**Integration & dashboard**) or
via Home Assistant's **Settings** → **Devices & services** → **Meltem Modbus** →
**Configure** (both share the same backend validation and apply immediately
without reloading the Modbus link):

- **Change request rate** adjusts the shared read-request cap immediately
  without reloading. It defaults to **4 requests per second** and can be set
  from **0.5 to 10** in steps of **0.5**. See
  [polling and diagnostics](./DIAGNOSTICS.md) for details.
- **Dashboard & room order** (*Configure → Dashboard settings* or *Meltem →
  Settings → Dashboard & room order*) toggles the built-in **Meltem** Lovelace
  sidebar dashboard on or off and chooses the unified room ordering applied
  across **Overview**, **Climate**, **System**, **Settings**, and all widgets:
  **Floor & Name** (default, using Home Assistant floor levels and area/device
  names), **Alphabetical**, **Modbus ID**, or **Custom** order (reorderable via
  up/down controls). Applies immediately without reloading the Modbus
  connection. See [Dashboard](./DASHBOARD.md) for details.
- **Building physics & ventilation concept** applies immediately without
  reloading the Modbus connection and adds zero extra Modbus traffic. It opens
  two sub-steps:
  - **Dwelling ventilation concept (DIN 1946-6):** enter the dwelling living
    area (`10–1000 m²`; standard DIN 1946-6 formula range `30–210 m²`),
    thermal insulation level (**High** from 1995 / WSchV 95, `f_WS = 0.30`, or
    **Low** for older buildings, `f_WS = 0.40`) to compute moisture-protection
    (`FL`), reduced (`RL`), nominal (`NL`), and intensive (`IL`) airflow
    targets, optional **Specialist planner targets** (`FL ≤ RL ≤ NL ≤ IL`), and
    an optional **External outdoor temperature sensor** (used as fallback for
    the whole-house outdoor chip and temperature history curves when no Meltem
    outdoor sensor is present). Clear all numeric fields to disable.
  - **Room volumes & surface temperature sensors:** enter per-room volumes in
    `m³` (for room and whole-house air change rate estimation in `h⁻¹`) and, on
    humidity-capable units, optional external temperature sensors mounted on an
    exterior wall or cold surface (for refined mold risk estimation). Leave a
    field empty to disable it for that room. *(On an empty `0`-unit gateway,
    this step reports that no units are configured yet.)*
  See [Dashboard](./DASHBOARD.md#custommeltem-house-control-card) and
  [Controls and entities](./CONTROLS.md) for details.
- **Filter maintenance & reminders** applies immediately without reloading the
  Modbus connection and adds zero extra Modbus traffic. Choose whether to show
  intermediate filter inspection reminders (**Off**, **Half-yearly** at `182`
  days remaining per DIN 1946-6, or a **Custom threshold** from `30` to `330`
  remaining days) and toggle the autumn **Pre-heating-season hint**
  (September–October when a filter change falls into the winter heating season).
  See [Dashboard](./DASHBOARD.md#custommeltem-filter-maintenance-card) for
  details.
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

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/setup-connection-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/setup-connection-light.webp">
  <img alt="Meltem Modbus setup wizard gateway connection step" src="./images/screenshots/setup-connection-dark.webp">
</picture>

### Setup Wizard — Unit Profiles

Full size: [Light](./images/screenshots/setup-profiles-light.webp) · [Dark](./images/screenshots/setup-profiles-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/setup-profiles-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/setup-profiles-light.webp">
  <img alt="Meltem Modbus setup wizard detected units and profile assignment" src="./images/screenshots/setup-profiles-dark.webp">
</picture>

### Integration & Unit Subentries

Full size: [Light](./images/screenshots/integration-overview-light.webp) · [Dark](./images/screenshots/integration-overview-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/integration-overview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/integration-overview-light.webp">
  <img alt="Meltem Modbus integration overview with gateway hub and unit subentries" src="./images/screenshots/integration-overview-dark.webp">
</picture>

### Gateway Device Page

Full size: [Light](./images/screenshots/device-gateway-light.webp) · [Dark](./images/screenshots/device-gateway-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/device-gateway-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/device-gateway-light.webp">
  <img alt="Meltem Gateway M-WRG-GW device page" src="./images/screenshots/device-gateway-dark.webp">
</picture>

### Room Unit Device Page

Full size: [Light](./images/screenshots/device-unit-light.webp) · [Dark](./images/screenshots/device-unit-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/device-unit-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/device-unit-light.webp">
  <img alt="Meltem room unit device page showing directional fan controls, sensors, and linked automations" src="./images/screenshots/device-unit-dark.webp">
</picture>
