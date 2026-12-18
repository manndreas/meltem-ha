# Dashboard examples

Replace the example entity and device IDs with the IDs from your Home
Assistant instance. These examples use built-in Home Assistant cards (`tile`,
`entities`, and `grid`) and require no custom frontend cards.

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
