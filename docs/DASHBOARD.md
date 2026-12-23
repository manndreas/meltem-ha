# Dashboard & custom cards

## Built-in Meltem sidebar dashboard

Once the integration is configured, Home Assistant automatically adds a live
**Meltem** (`mdi:air-filter`) dashboard (`/meltem-ventilation`) to your sidebar
— with no manual YAML or external HACS frontend resources required. The sidebar
dashboard renders through `custom:meltem-ventilation` so every connected browser
automatically sees tabs, headings, and cards in its own Home Assistant profile
language, and it refreshes live whenever Meltem entities are enabled, disabled,
or renamed. You can show or hide it at any time under **Settings** → **Devices
& services** → **Meltem Modbus** → **Configure** → **Dashboard settings**
(without reloading your Modbus link).

The dashboard adapts automatically to your configured units and profiles:

| Tab / Subview | Path | Shown when | Highlights |
| --- | --- | --- | --- |
| **Overview** | `overview` | Always | Whole-house balance & preset cockpit (`meltem-house-control-card`) + responsive grid of directly operable `meltem-room-card` tiles with one-tap jump to each room detail view. |
| **Cross-ventilation** | `cross-ventilation` | `>= 2` units | Interactive Supply / Unchanged / Extract studio (`meltem-cross-ventilation-card`) + whole-house airflow trend chart. |
| **Climate & HRV** | `climate` | `>= 1` `-F`/`-FC`/`O/VOC-AUL` unit | Multi-unit climate trend chart with unit selector + heat recovery schematics for all climate-capable units. |
| **Maintenance & System** | `maintenance` | Always | Filter countdown sorted by urgency, gateway Modbus link telemetry, expandable unit read-group & write health, opt-in cumulative counters (`meltem-health-maintenance-card`), and a 24 h native HA `logbook`. |
| **Room detail** *(subview)* | `room-<unit_key>` | Per configured unit | Full `meltem-room-card`, sensor control curves (`meltem-unit-settings-card`), 4-airstream HRV schematic (`meltem-heat-recovery-card`), room history chart (`meltem-climate-chart-card`), and a 24 h room `logbook`. |

## Four ways to use the Meltem frontend

1. **Automatic sidebar dashboard:** Enabled by default at `/meltem-ventilation`.
2. **Lovelace strategies:** Embed the full dashboard, a single view (`overview`,
   `cross-ventilation`, `climate`, `maintenance`, or `room`), or a single
   section (`house`, `room`, `cross_ventilation`, `hrv`, `climate_chart`,
   `unit_settings`, or `maintenance`) in any existing dashboard:

   ```yaml
   # Example: embed the Maintenance & System tab as a view in another dashboard
   strategy:
     type: custom:meltem-ventilation
     view: maintenance
   ```

3. **Standalone custom cards:** Add any of the 7 built-in cards below via Home
   Assistant's visual Card Picker (`+ Add card`).
4. **Editable YAML / JSON export:** Call `meltem_ventilation.export_dashboard_config`
   in **Developer Tools** → **Actions** to export the entire dashboard (or one
   view) as plain YAML or JSON that you can customize freely — without issuing
   any Modbus requests:

   ```yaml
   action: meltem_ventilation.export_dashboard_config
   data:
     format: yaml # yaml | json
     language: en # optional: en | de
     view: overview # optional: omit for the complete multi-view dashboard
   ```

## Built-in custom cards

The integration registers native-`m³/h` Lovelace cards in the Home Assistant
Card Picker (`+ Add card`). Unit-scoped cards accept either `unit` (unit key or
device name) or `entity` (any entity belonging to that Meltem unit), and every
card accepts an optional `language: en | de` override (defaulting to your
active Home Assistant language):

### `custom:meltem-room-card`

Controls a single Meltem unit in native `m³/h` (`0..97` for `M-WRG-S`, `0..100`
for `M-WRG-II`) with coupled or unified compact inline split native-`m³/h`
sliders (with floating drag-value preview, clickable scale ticks, hatched
auto-modulated styling, and one-tap balance equalization) using atomic
`meltem_ventilation.set_airflow` writes, quick modes (`Low`, `Medium`, `High`),
intensive ventilation, capability-gated sensor control (`-F`, `-FC`,
`O/VOC-AUL`), persistent power-on airflow memory, zero-shift inline write
confirmation feedback, alerts, and clickable climate/air-quality chips.

```yaml
type: custom:meltem-room-card
unit: slave_2 # or entity: fan.meltem_living_room_supply_air
layout: full # or compact
show_header: true
show_profile_badge: true
kpi_mode: all # all | air_quality | none (legacy show_kpis: false still supported)
navigation_path: room-slave-2 # optional link to a room detail subview
```

### `custom:meltem-house-control-card`

Provides a compact whole-house ventilation command bar (2-zone side-by-side
layout on desktop, stacked on mobile): a unified supply/extract/balance strip
with house capacity utilization bars and a centered bidirectional balance
gauge, a capability-gated outdoor temperature chip in the header (in-memory,
zero extra Modbus reads), optional thermal recovery/loss chips (when enabled),
an active cross-ventilation banner with one-tap return to balanced airflow,
collapsible house alerts (opening native `more-info` dialogs on standalone
dashboards, or jumping to room subviews when `room_navigation_enabled: true`),
aggregate pending/write-issue confirmation badges, and whole-house Meltem quick
presets (**Low**, **Medium**, **High** applying each online unit's configured
Meltem quick mode sequentially), whole-house **Intensive** override (with
partial-state support), a full-width expandable **Custom `m³/h`** (`1–max`)
slider, and **All Off** with inline confirmation.

```yaml
type: custom:meltem-house-control-card
show_header: true
cross_ventilation_path: cross-ventilation # optional link to Cross-ventilation Studio
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
```

### `custom:meltem-cross-ventilation-card`

Visual studio for `meltem_ventilation.set_cross_ventilation`: assigns each unit
to **Supply**, **Unchanged**, or **Extract** with live temperature/humidity/CO₂ and
outdoor-temperature context, gateway-offline and real-time frost-protection
guards, per-unit Modbus write-confirmation status badges, a visual slider
capacity limit and live airflow distribution preview matching backend
balancing, capacity warnings with a one-tap max-value shortcut, an
**Auto-balance total flow** switch, **Swap direction**, optional YAML scene
presets, and one-tap return to balanced airflow. Automatically shown in the
sidebar dashboard's **Cross-ventilation** tab when two or more units are
configured.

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
central HRV efficiency badge with direct `calculation_status` tooltip and
standby/`ΔT < 2 °C` cues, clickable `ΔT` temperature gain/cooling with indoor
comfort delta (`vs. room`), human-readable dehumidification potential (`g/m³`
drier/moister), optional room-detail and climate-chart shortcuts on the
built-in sidebar dashboard, and strictly opt-in recovered heat / heat loss
power (`W`) and energy (`kWh`) KPIs. Automatically shown in room detail
subviews and the **Climate & HRV** tab for `-F`, `-FC`, and `O/VOC-AUL` units.

```yaml
type: custom:meltem-heat-recovery-card
unit: slave_2
show_header: true
show_unit_badge: true
room_navigation_enabled: false # set true automatically on the Climate & HRV tab
chart_sync_enabled: false # set true automatically on multi-unit Climate & HRV tabs
```

### `custom:meltem-climate-chart-card`

Renders interactive `6h`, `24h` (`history/history_during_period`), `7d`
(hourly), and `30d` (daily `recorder/statistics_during_period`) SVG trend
charts for a single unit or the whole house (`scope: room | house`):

- **Airflow (`m³/h`):** honest `step-after` plateaus (`6h`/`24h`) for supply
  and extract airflow together with live balance `Δ`
- **Temps (`°C`):** room (extract), supply, outdoor, and exhaust
  temperatures with shaded `ΔT` heating-gain / summer-cooling bands and
  average `ΔT` summary
- **CO₂ (`ppm`), VOC (`ppm`) & Humidity (`% RH`):** capability-gated curves
  with inline dashed reference lines at the unit's configured sensor-control
  starting points (reflecting active vs. manual mode)
- **HRV (`%`):** sensible heat recovery efficiency

Includes peak-preserving downsampling, clean visual breaks across
`unavailable`/`unknown` outages, Home Assistant display-unit adaptation,
interactive series legend toggles with live readings and auto-rescaling,
day-aligned `7d`/`30d` ticks and `24h` midnight boundaries, docked mobile
scrubbing + desktop crosshair tooltips, keyboard scrubbing, Home Assistant
`more-info` drill-down, and an adaptive unit switcher (1-click pills on wide
cards with `≤ 4` units, dropdown otherwise when `show_unit_selector: true`).
Automatically appears in the **Climate & HRV** tab, beside the
**Cross-ventilation** studio, and in every room detail subview.

```yaml
type: custom:meltem-climate-chart-card
scope: room # room | house
unit: slave_2
default_metric: temp # airflow | temp | co2 | voc | humidity | hrv
default_range: 24h # 6h | 24h | 7d | 30d
show_unit_selector: true
show_profile_badge: true
show_header: true
```

### `custom:meltem-unit-settings-card`

Visualizes and safely edits a unit's humidity and CO₂ sensor-control curves
(`40–80 %` / `500–1200 ppm` starting points and `10 %` min/max level steps)
with a live measured value marker on each curve, instant `min ≤ max` range
validation, and a batched **Save / Discard** bar that writes only modified
settings sequentially in a safe order to avoid Modbus bus flooding. Both curves
start collapsed by default with at-a-glance trigger/level summaries, active-mode
badges, and live values so room views stay calm day to day (set
`default_expand_curves: true` to keep them expanded on dedicated settings
dashboards). Includes a collapsible **230 V external input** section that stays
strictly opt-in until you enable those entities on the Home Assistant device
page. Automatically appears in room detail subviews for `-F`, `-FC`,
`O/VOC-AUL`, and units with enabled external-input entities.

```yaml
type: custom:meltem-unit-settings-card
unit: slave_2
show_header: true
show_profile_badge: true
default_expand_curves: false
```

### `custom:meltem-health-maintenance-card`

Central maintenance and Modbus diagnostics cockpit for the gateway and all
configured ventilation units:

- **Gateway & Modbus link:** live connectivity pill, transport badge (USB
  serial / RTU over TCP / Modbus TCP), units online vs. reported, mean response
  time (`ms`), 5-minute request success rate (`%`), last answer age, plus
  strictly opt-in RF load, RF messages/h, and uptime chips when enabled.
- **Filter maintenance:** urgency-sorted usage bars (`0%` new → `100%` due,
  `< 30 d` warning, healthy) with one-tap `more-info` drill-down (or room
  subview links when `room_navigation_enabled: true`) and optional operating
  and fan motor hours.
- **Unit communication & read health:** expandable per-unit matrix showing
  unit error and optional fault flags, interactive `more-info` telemetry chips,
  every supported read group, consecutive failure counts, recent write
  confirmation outcomes (`confirmed`, `pending`, `mismatch`, `unconfirmed`,
  `unverifiable`, `failed`, `superseded`), redacted error details, optional RF
  signal/age telemetry, and links to the room subview (or `more-info` fallback
  on standalone dashboards) and device page.
- **Cumulative diagnostics & quick links:** collapsible section showing enabled
  persistent cumulative counters with an inline-confirmed **Reset counters**
  button (`gateway_reset_diagnostics`), plus shortcuts to Integration options,
  Repairs, and Gateway diagnostics.

```yaml
type: custom:meltem-health-maintenance-card
show_header: true
sections: all # all | overview | diagnostics
default_expand_diagnostics: false
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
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

All screenshots adapt automatically to light and dark themes and show the
built-in **Meltem** sidebar dashboard and its 7 custom cards. Click any image
to open it full-size, or use the **Light / Dark** links for a specific theme.

### Overview (`meltem-house-control-card` & `meltem-room-card`)

Full size: [Light](./images/screenshots/dashboard-overview-light.webp) · [Dark](./images/screenshots/dashboard-overview-dark.webp)

<a href="./images/screenshots/dashboard-overview-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-overview-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-overview-light.webp">
    <img alt="Meltem built-in sidebar dashboard overview showing whole-house cockpit and room cards" src="./images/screenshots/dashboard-overview-dark.webp">
  </picture>
</a>

### Room detail (`meltem-room-card`, `meltem-unit-settings-card`, `meltem-heat-recovery-card`, `meltem-climate-chart-card`)

Full size: [Light](./images/screenshots/dashboard-room-light.webp) · [Dark](./images/screenshots/dashboard-room-dark.webp)

<a href="./images/screenshots/dashboard-room-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-room-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-room-light.webp">
    <img alt="Meltem room detail subview showing full room card, humidity and CO2 control curves, heat recovery schematic, and history chart" src="./images/screenshots/dashboard-room-dark.webp">
  </picture>
</a>

### Cross-ventilation Studio (`meltem-cross-ventilation-card` & `meltem-climate-chart-card`)

Full size: [Light](./images/screenshots/dashboard-cross-vent-light.webp) · [Dark](./images/screenshots/dashboard-cross-vent-dark.webp)

<a href="./images/screenshots/dashboard-cross-vent-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-cross-vent-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-cross-vent-light.webp">
    <img alt="Meltem Cross-ventilation Studio showing room role assignment, balanced distribution preview, and whole-house airflow trend" src="./images/screenshots/dashboard-cross-vent-dark.webp">
  </picture>
</a>

### Climate & HRV (`meltem-climate-chart-card` & `meltem-heat-recovery-card`)

Full size: [Light](./images/screenshots/dashboard-climate-light.webp) · [Dark](./images/screenshots/dashboard-climate-dark.webp)

<a href="./images/screenshots/dashboard-climate-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-climate-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-climate-light.webp">
    <img alt="Meltem Climate and HRV tab showing 24-hour temperature recovery chart and per-room heat exchanger schematics" src="./images/screenshots/dashboard-climate-dark.webp">
  </picture>
</a>

### Maintenance & System (`meltem-health-maintenance-card`)

Full size: [Light](./images/screenshots/dashboard-maintenance-light.webp) · [Dark](./images/screenshots/dashboard-maintenance-dark.webp)

<a href="./images/screenshots/dashboard-maintenance-dark.webp">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-maintenance-dark.webp">
    <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-maintenance-light.webp">
    <img alt="Meltem Maintenance and System tab showing gateway telemetry, filter countdown bars, and expandable per-unit read-group health" src="./images/screenshots/dashboard-maintenance-dark.webp">
  </picture>
</a>
