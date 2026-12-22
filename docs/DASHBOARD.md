# Dashboard & custom cards

## Built-in Meltem sidebar dashboard

Once the integration is configured, Home Assistant automatically adds a live
**Meltem** (`mdi:air-filter`) dashboard to your sidebar — with no manual YAML
or external HACS frontend resources required. You can show or hide it at any
time under **Settings** → **Devices & services** → **Meltem Modbus** →
**Configure** → **Dashboard settings** (without reloading your Modbus link).

## Built-in custom cards

The integration registers native-`m³/h` Lovelace cards in the Home Assistant
Card Picker (`+ Add card`):

### `custom:meltem-room-card`

Controls a single Meltem unit in native `m³/h` (`0..97` for `M-WRG-S`, `0..100`
for `M-WRG-II`) with coupled or split supply/extract sliders using atomic
`meltem_ventilation.set_airflow` writes, quick modes, intensive ventilation,
capability-gated sensor control (`-F`, `-FC`, `O/VOC-AUL`), honest write
confirmation feedback, alerts, and clickable climate/air-quality chips.

```yaml
type: custom:meltem-room-card
unit: slave_2
layout: full # or compact
show_header: true
```

### `custom:meltem-house-control-card`

Provides the whole-house ventilation overview: total supply/extract flows, a
centered balance gauge, optional thermal recovery/loss chips (when enabled),
an active cross-ventilation banner with one-tap return to balanced airflow,
collapsible house alerts, and whole-house presets (**All Off** with inline
confirmation, **Night**, **Daily**, **Boost**, and **Custom `m³/h`**).

```yaml
type: custom:meltem-house-control-card
show_header: true
cross_ventilation_path: cross-ventilation # optional link to Cross-ventilation Studio
```

### `custom:meltem-cross-ventilation-card`

Visual studio for `meltem_ventilation.set_cross_ventilation`: assigns each unit
to **Supply**, **Neutral**, or **Extract** with live temperature/humidity/CO₂
context, real-time frost-protection lockouts, a live airflow distribution
preview matching backend balancing, capacity warnings with a one-tap max-value
shortcut, **Swap direction**, optional YAML scene presets, and one-tap return
to balanced airflow. Automatically shown in the sidebar dashboard's
**Cross-ventilation** tab when two or more units are configured.

```yaml
type: custom:meltem-cross-ventilation-card
show_header: true
default_airflow: 30
default_balance_airflow: true
presets:
  - name: Summer night cooling
    supply_units: [slave_2, slave_3]
    extract_units: [slave_4]
    airflow: 35
    balance_airflow: true
```

### `custom:meltem-heat-recovery-card`

Visualizes the four airstreams of a Meltem heat exchanger (**Outdoor → Supply**
and **Extract → Exhaust**) with flow-proportional animation (honoring
`prefers-reduced-motion` and showing stopped or one-sided flow honestly), a
central HRV efficiency badge with `calculation_status` tooltip, clickable `ΔT`
temperature gain, dehumidification potential (`g/m³`), and strictly opt-in
recovered heat / heat loss power (`W`) and energy (`kWh`) KPIs. Automatically
shown in room detail subviews for `-F`, `-FC`, and `O/VOC-AUL` units.

```yaml
type: custom:meltem-heat-recovery-card
unit: slave_2
show_header: true
```

## Standard Home Assistant card examples

If you prefer building a dashboard purely from built-in Home Assistant cards
(`tile`, `entities`, and `grid`), replace the example entity and device IDs
below with the IDs from your Home Assistant instance.

## Room ventilation card

This section combines balanced/directional fan control, the **Link supply and
extract air** switch, quick mode, intensive ventilation, and key room sensors
for one `-FC` unit.

If you enable **Link supply and extract air**, adjusting either **Supply air**
or **Extract air** updates both directions together in one balanced command, so
a single fan tile is enough for day-to-day control.

```yaml
type: grid
columns: 2
square: false
title: Living room ventilation
cards:
  - type: tile
    entity: fan.meltem_living_room_supply_air
    name: Supply air
    features:
      - type: fan-speed
  - type: tile
    entity: fan.meltem_living_room_extract_air
    name: Extract air
    features:
      - type: fan-speed
  - type: tile
    entity: switch.meltem_living_room_link_supply_and_extract_air
    name: Link supply & extract
  - type: tile
    entity: switch.meltem_living_room_intensive_ventilation
    name: Intensive
  - type: tile
    entity: select.meltem_living_room_quick_mode
    name: Quick mode
    features:
      - type: select-options
  - type: tile
    entity: select.meltem_living_room_sensor_control
    name: Sensor control
    features:
      - type: select-options
  - type: entities
    grid_options:
      columns: full
    entities:
      - entity: sensor.meltem_living_room_extract_air_temperature
        name: Indoor temperature
      - entity: sensor.meltem_living_room_outdoor_air_temperature
        name: Outdoor temperature
      - entity: sensor.meltem_living_room_extract_air_humidity
        name: Indoor humidity
      - entity: sensor.meltem_living_room_extract_air_co2
        name: CO2
      - entity: sensor.meltem_living_room_heat_recovery_efficiency
        name: Heat recovery efficiency
      - entity: binary_sensor.meltem_living_room_dehumidification_possible
        name: Dehumidification possible
```

## Whole-house overview card

This card shows the gateway's whole-house airflow totals, connection status,
and quick actions for balanced night ventilation or cross ventilation.

```yaml
type: vertical-stack
cards:
  - type: grid
    columns: 3
    square: false
    title: Whole-house ventilation
    cards:
      - type: tile
        entity: sensor.meltem_gateway_m_wrg_gw_total_supply_air_flow
        name: Total supply
      - type: tile
        entity: sensor.meltem_gateway_m_wrg_gw_total_extract_air_flow
        name: Total extract
      - type: tile
        entity: sensor.meltem_gateway_m_wrg_gw_total_airflow_balance
        name: Balance
  - type: entities
    entities:
      - entity: binary_sensor.meltem_gateway_m_wrg_gw_modbus_connection
        name: Gateway connection
      - entity: sensor.meltem_gateway_m_wrg_gw_connected_device_count
        name: Connected units
  - type: horizontal-stack
    cards:
      - type: button
        name: All units 25 m³/h
        icon: mdi:fan
        tap_action:
          action: perform-action
          perform_action: meltem_ventilation.set_airflow
          target:
            device_id: 00000000000000000000000000000001
          data:
            supply_airflow: 25
            extract_airflow: 25
      - type: button
        name: Night cross-ventilation
        icon: mdi:swap-horizontal
        tap_action:
          action: perform-action
          perform_action: meltem_ventilation.set_cross_ventilation
          data:
            supply_devices:
              - 0123456789abcdef0123456789abcdef
              - fedcba9876543210fedcba9876543210
            extract_devices:
              - 11112222333344445555666677778888
            airflow: 30
            balance_airflow: true
```

In the **All units 25 m³/h** button, replace `00000000000000000000000000000001`
with the device ID of your **Meltem Gateway M-WRG-GW** device.

## Screenshots

Both examples combined on a Home Assistant Sections dashboard (adapts
automatically to light and dark themes):

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-overview-dark.png">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-overview-light.png">
  <img alt="Meltem Modbus room and whole-house Home Assistant dashboard" src="./images/screenshots/dashboard-overview-dark.png">
</picture>
