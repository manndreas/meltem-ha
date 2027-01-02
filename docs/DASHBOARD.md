# Dashboard & custom cards

## Built-in Meltem sidebar dashboard

Once the integration is configured, Home Assistant automatically adds a live
**Meltem** (`mdi:fan`) dashboard (`/meltem-ventilation`) to your sidebar — with
no manual YAML or external HACS frontend resources required. The sidebar
dashboard renders through `custom:meltem-ventilation` so every connected browser
automatically sees tabs, headings, and cards in its own Home Assistant profile
language, and it refreshes live whenever Meltem entities are enabled, disabled,
or renamed. You can show or hide it at any time under **Settings** → **Devices
& services** → **Meltem Modbus** → **Configure** → **Dashboard settings**
(without reloading your Modbus link).

The dashboard adapts automatically to your configured units and profiles:

| Tab / Subview | Path | Shown when | Highlights |
| --- | --- | --- | --- |
| **Overview** *(DE: **Übersicht**)* | `overview` *(icon `mdi:home-outline`)* | Always | For `>= 2` units: whole-house balance, quick-preset, and **Auto** sensor-control cockpit (`meltem-house-control-card`, with a **Cross-ventilation ▾** menu and active banner to synced favorites or the Studio) + responsive grid of directly operable `meltem-room-card` cards (2-column grid for 2 or 4 units so 4 rooms form a balanced 2×2 layout, 3-column grid for 3, 5, or 6 units; automatically switches to a balanced multi-column tile grid for `7–16` units so rooms fill rows evenly without orphan single-card rows). For `1` unit: renders the balanced 2-column room cockpit directly on Overview with no extra subview click. For `0` units (Day-1 empty gateway): mounts `meltem-house-control-card` cleanly with an empty-gateway onboarding state linking to **Settings → Advanced & gateway** to pair your first unit. |
| **Climate** *(or **History**; DE: **Klima** / **Verlauf**)* | `climate` | `>= 2` units | Live room-comparison overview (`meltem-climate-matrix-card`, from `>= 2` climate units) and 4-airstream HRV schematics (`meltem-heat-recovery-card`, in a 2- or 3-column grid for up to `3` climate units, omitted at `>= 4` climate units where the matrix already provides 1-tap drill-down to each room's HRV view) appear above the full-width whole-house climate & temperature history chart (`meltem-climate-chart-card`, defaulting to `scope: house` whenever at least one climate unit is present) so current room conditions are visible immediately without scrolling. On plain-unit-only setups (`>= 2` units without humidity sensors), adapts to a **History** tab showing whole-house and per-unit airflow trends. |
| **System** *(DE: **Wartung**)* | `maintenance` | Always | 2-column desktop layout pairing urgency-sorted filter countdown & opt-in operating hours (`meltem-filter-maintenance-card`) alongside gateway Modbus link telemetry, urgency-sorted auto-expanded per-unit read-group & write health, admin unit self-test, opt-in cumulative counters, and diagnostic quick links (`meltem-system-health-card`), with the 24 h native HA system `logbook` (about 8 entries tall, scrolling) full-width underneath so Filters and System Health always stay ahead of the logbook on mobile. |
| **Settings** *(DE: **Einstellungen**)* | `settings` *(icon `mdi:cog-outline`; legacy `device-config` alias preserved)* | Always | Full-width split-pane Settings workspace (`meltem-integration-settings-card`, `layout: "workspace"`) combining **Integration & dashboard** options (unified room sorting & sidebar toggle, DIN 1946-6 building physics & external outdoor sensor, filter maintenance reminders, admin **Gateway management & unit pairing**, and Modbus request rate) with **Devices & schedules**: a house-wide **Device overview** table (`meltem-device-config-hub-card`) plus an auto-collapsing per-room tree opening each device category (**Keypad & intensive**, **App programs**, **Cross-ventilation**, **Standby & LEDs**, **Sensor curves**, **External 230 V input**, and **Weekly schedule**) as an accordion-free page. |
| **Cross-ventilation** *(subview)* | `cross-ventilation` *(`back_path: overview`)* | `>= 2` units *(via House card)* | Interactive Supply / Unchanged / Extract studio (`meltem-cross-ventilation-card`) with smart 1-click draft suggestions and backend-synced favorites, paired beside a multi-room climate comparison chart (`meltem-climate-chart-card` with `default_house_temp_mode: "rooms"` on climate setups, or `scope: "house"` airflow on plain-unit setups). |
| **Room detail** *(subview)* | `room-<unit-slug>` *(e.g. `room-slave-2`)* | Per configured unit *(when `>= 2` units)* | Focused 2-column live/telemetry cockpit across **all profiles**: on climate units, `meltem-room-card` (with a direct gear shortcut to that room in **Settings**) and `meltem-heat-recovery-card` sit above a full-width `meltem-climate-chart-card` (`column_span: 2`); on plain units, `meltem-room-card` and `meltem-climate-chart-card` sit side by side. Persistent device settings and weekly schedules live centrally in the **Settings** tab (and remain available standalone in the Card Picker). Also works as a normal visible view when embedded standalone via `view: room`. |

### Disconnected gateway vs. single offline unit

Right after a Home Assistant restart or integration reload, dashboard cards
calmly display an **Initializing…** status while initial readings are collected
from the gateway and units, rather than flagging false offline errors. Once a
unit responds, its card switches straight to live readings; if a unit or the
gateway still does not respond after the brief startup phase, the card switches
to the offline status below.

When the Meltem gateway loses its connection, the dashboard highlights the
gateway outage once at the top of the view instead of repeating error banners
for every individual room. Each card shows a single calm **Gateway offline**
status indicator in its header (with a dash `—` where live measurements are
paused), while controls that require an active connection stay disabled until
the gateway reconnects. If only one individual ventilation unit goes offline
while the gateway itself remains connected, that room's card and overview
tables continue to highlight that unit as **Unavailable** so you can spot the
affected room immediately.

## Four ways to use the Meltem frontend

1. **Automatic sidebar dashboard:** Enabled by default at `/meltem-ventilation`.
2. **Lovelace strategies:** Embed the full dashboard, a single view (`overview`,
   `cross-ventilation`, `climate`, `maintenance`, `settings`, `device-config`,
   or `room`), or a single section (`house`, `room`, `cross_ventilation`, `hrv`,
   `climate_chart`, `climate_matrix`, `integration_settings`, `unit_settings`,
   `schedule`, `device_config_hub`, `filters`, or `system_health`) in any
   existing dashboard:

   ```yaml
   # Example: embed the System tab as a view in another dashboard
   strategy:
     type: custom:meltem-ventilation
     view: maintenance
   ```

3. **Standalone custom cards:** Add any of the 12 built-in cards below via Home
   Assistant's visual Card Picker (`+ Add card`). Unit-scoped cards provide a
   native Home Assistant device picker filtered to your Meltem ventilation
   units (excluding the gateway).
4. **Editable YAML / JSON export:** Call `meltem_ventilation.export_dashboard_config`
   in **Developer Tools** → **Actions** (with localized dropdown selectors and a
   Meltem unit device picker for single-room exports) to export the entire
   dashboard or one view as plain YAML or JSON that you can customize freely —
   without issuing any Modbus requests:

   ```yaml
   action: meltem_ventilation.export_dashboard_config
   data:
     format: yaml # yaml | json
     language: en # optional: en | de (defaults to Home Assistant's language)
     view: overview # optional: overview | cross-ventilation | climate | maintenance | settings | device-config | room (omit for full dashboard)
     # unit: slave_2 # optional with view: room (unit device picker in UI, or device ID / unit key / name)
   ```

## Built-in custom cards

The integration registers 12 native-`m³/h` Lovelace cards in the Home Assistant
Card Picker (`+ Add card`). Unit-scoped cards accept either `unit` (device ID
from the visual device picker, unit key, or device name) or `entity` (any
entity belonging to that Meltem unit), and every card accepts an optional
`language: en | de` override (defaulting to your active Home Assistant
language):

### `custom:meltem-room-card`

Controls a single Meltem unit in native `m³/h` (`0..97` for `M-WRG-S`, `0..100`
for `M-WRG-II`) with an airflow-proportional spinning fan icon (automatically
paused when off-screen or in a background tab, and static when reduced motion
is enabled). The header pairs the clickable room title (opening the room
detail view or native `more-info`) with a top-right Power button (remembering
your last manual airflow). Below the hero readout (with inline one-tap balance
equalization when linked on asymmetric airflow) sit supply and extract sliders
(using Meltem supply/extract icons, live drag-value previews, optimistic
target-airflow feedback on preset and intensive changes, auto-modulated
indicators during sensor control, and measured-vs-target divergence readouts
across all layouts) paired with a **Linked** / **Split** toggle, frost-protection
guard on split writes, and atomic `meltem_ventilation.set_airflow` writes. A
single-row control bar combines the unified **Mode / Quick mode / Weekly
schedule** dropdown (live synced `m³/h` presets, operating modes across **all**
profiles — `Manual`, `Interval`, `Night ventilation`, plus `Humidity`, `CO₂`,
`Auto`, and `Temperature program` on sensor-capable units — and an independent
weekly-schedule toggle with a direct link to schedule setup when empty) beside
a one-tap deep-orange **Intensive** button, followed by inline write
confirmation and retry feedback, alerts, and clickable climate/air-quality
readouts (including touch- and keyboard-accessible extract-air dew point `DP` /
`TP` alongside humidity, consistent humidity and concise **Mold risk** /
**Schimmelrisiko** orientation indicators across `full`, `compact`, and `tile`
layouts with icons and screen-reader labels — plus a fan-off note when extract
air is stopped — and a room air change rate readout in `h⁻¹` whenever a room
volume is configured, automatically hidden while the unit is stopped or
offline).

Supports three layouts: `full` (complete room controls for room detail views
and standalone dashboards), `compact` (tighter spacing for multi-room grids),
and `tile` (a compact Home Assistant-style tile layout defaulting to `6`
section columns so two room tiles fit side by side next to lights and climate
tiles, showing the header/status bar, compact airflow slider, and an optional
3-metric summary row).

```yaml
type: custom:meltem-room-card
unit: slave_2 # device ID (visual picker), unit key, or entity: fan.meltem_living_room_supply_air
layout: full # full | compact | tile
show_header: true
show_profile_badge: false # optional: true to display model/profile badge (default: false)
kpi_mode: all # all | overview | air_quality | none (legacy show_kpis: false still supported)
navigation_path: room-slave-2 # optional link to a room detail subview
settings_path: settings # optional link to the Settings workspace (pre-selects this room)
```

### `custom:meltem-house-control-card`

Provides a compact whole-house ventilation command bar (side-by-side on desktop,
stacked on mobile): a house cross-section airflow graphic framing **Total
supply** and **Total extract** with flow-proportional intake/exhaust arrows
(automatically paused off-screen or in background tabs and static when reduced
motion is enabled), house capacity utilization bars (plus an explanatory
capacity tooltip), a centered bidirectional balance readout and indicator, and
— whenever cross-ventilation is active — a curved interior cross-flow streamline
with compact per-side room breakdowns. Also includes a capability-gated outdoor
temperature badge in the header (in-memory, zero extra Modbus reads), a compact
filter-soon badge whenever any unit's filter is within `30` days of replacement
(linking to the **System** tab on the built-in dashboard), optional thermal
recovery/loss indicators (when enabled), an active cross-ventilation banner with
one-tap return to balanced airflow or **Sensor control** (when sensor-capable
units are configured), collapsible house alerts (opening native `more-info`
dialogs on standalone dashboards, or jumping to room subviews when
`room_navigation_enabled: true`), and an optional **DIN 1946-6 ventilation concept** trigger
(shown only when configured under **Meltem → Settings → DIN 1946-6 & building physics** or
**Configure → Building physics & ventilation concept**, opening a modal dialog
displaying the reached ventilation level (or a calm **Ventilation off** status
when ventilation is intentionally switched off), whole-number DIN airflow
targets across a 4-segment stage progress bar `FL | RL | NL | IL`, interactive
4-stage `FL` / `RL` / `NL` / `IL` cards highlighting all fulfilled levels with
concise inline descriptions and one-click balanced target application, optional
automatic whole-house air change rate `h⁻¹` when all room volumes are
configured (with a brief room-volume explanation), per-room air change rate
indicators in `h⁻¹`, a sustained under-ventilation warning once airflow stays
below moisture protection for 6 hours, and an orientation-only disclaimer), and
aggregate pending/write-issue confirmation badges.

The **All units** action row consolidates whole-house controls into 5 actions:

- **Mode ▾:** unified dropdown applying quick modes (**Low**, **Medium**,
  **High**) or operating modes (**Auto** sensor control switching
  `-FC`/`O/VOC-AUL` units to `automatic` and `-F` units to `humidity_control`,
  plus **Interval**, **Temperature program**, and **Night ventilation**),
  skipping any unit already in the requested mode to minimize 868.3 MHz bus
  traffic.
- **Intensive:** whole-house intensive override (styled in distinct
  deep-orange) with a contextual 2-way confirmation popout (**Start
  remaining** / **Stop active**) whenever intensive is active on only a subset
  of rooms.
- **Cross-ventilation ▾:** dropdown launching saved cross-ventilation favorites
  synced in Home Assistant across all your devices (with imbalance warning
  indicators) or opening the Cross-ventilation Studio (renders as a direct
  **Cross-vent ›** Studio link when no favorites are saved).
- **Custom ▾:** opens a contextual desktop popout (inline sheet on mobile) with
  coupled or split supply/extract sliders matching the room card style, a
  **Linked** / **Split** toggle, an imbalance / combustion-appliance safety
  warning when split, and a `0/0` guard directing users to **All off**.
- **All off:** contextual confirmation popout shutting down all reachable units.

```yaml
type: custom:meltem-house-control-card
show_header: true
cross_ventilation_path: cross-ventilation # optional link to Cross-ventilation Studio subview
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
compact_alerts: false # set true automatically on the Meltem Overview tab (collapsible summary bar)
```

### `custom:meltem-cross-ventilation-card`

Visual studio for `meltem_ventilation.set_cross_ventilation`: assigns each unit
to **Supply**, **Unchanged**, or **Extract** with live temperature/humidity/CO₂ and
outdoor-temperature context, gateway-offline, per-unit offline (disabling role
toggles and blocking start when participating units are unavailable), and
real-time frost-protection guards, per-unit Modbus write-confirmation status
badges, smart 1-click **draft-only suggestions** derived purely from live values
(for summer night cooling and CO₂/humidity air-quality relief — respecting frost
and offline locks and never sending Modbus commands automatically), a visual slider capacity limit and an architectural house cross-section
distribution preview matching backend balancing (with flow-proportional intake,
interior, and exhaust streamlines, balanced vs. overpressure/underpressure
cues, a fireplace imbalance warning when auto-balance is off, and aligned
Supply and Extract room badges), capacity warnings with a one-tap max-value
shortcut, an **Auto-balance total flow** switch, **Swap direction**, read-only
YAML scene `presets` plus up to 5 backend-synced favorites stored in Home
Assistant (shared across all devices and browsers for the gateway, with inline
delete confirmation), and one-tap return to balanced airflow or **Sensor
control** inside the active cross-ventilation banner (hidden when idle) with
automatic draft reset after start/return. Reached from the **Cross-ventilation**
button or active banner in `meltem-house-control-card` on the built-in sidebar
dashboard when two or more units are configured (with `back_path: overview`).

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
and **Extract → Exhaust**) with flow-proportional animation (respecting
reduced-motion preferences and showing stopped or one-sided flow accurately), a
central HRV efficiency badge with direct `calculation_status` tooltip and
standby/`ΔT < 2 °C` cues, clickable `ΔT` temperature gain/cooling with indoor
comfort delta (`vs. room`), calm human-readable dehumidification status
(`g/m³` drier/moister), optional room-detail and climate-chart shortcuts on the
built-in sidebar dashboard, and strictly opt-in recovered heat / heat loss power
(`W`) and energy (`kWh`) KPIs. Automatically shown in room detail subviews (or
directly on Overview for single-unit setups) and above the 24-hour history chart
on the **Climate** tab for up to `3` climate-capable (`-F`, `-FC`, `O/VOC-AUL`)
units.

```yaml
type: custom:meltem-heat-recovery-card
unit: slave_2
show_header: true
show_unit_badge: true
room_navigation_enabled: false # set true automatically on the Climate tab
chart_sync_enabled: false # set true automatically on multi-unit Climate tabs
```

### `custom:meltem-climate-chart-card`

Renders interactive `6h`, `24h` (detailed history), `7d` (hourly), `30d`, and
`365d` (`1y` / `1J`, daily long-term statistics) trend charts with an
interactive legend for a single unit or the whole house (`scope: room | house`):

- **Airflow (`m³/h`):** honest step plateaus (`6h`/`24h`) for supply and
  extract airflow together with live balance `Δ`, time-weighted average (`Avg`
  / `Ø`), and stacked bottom status bands highlighting **Intensive**,
  **Frost protection**, and **Cross-vent / 1-way** periods. In `scope: house`,
  shows whole-house totals alongside clickable/toggleable DIN 1946-6 moisture
  protection (`FL`) and nominal ventilation (`NL`) reference lines (hiding a
  line rescales the Y-axis dynamically), with an instant **`Total` ↔ `Rooms`**
  toggle (`>= 2` units; or preset via `default_house_airflow_mode: "rooms"`) to
  compare per-room airflow curves
- **Temps (`°C`) / Exhaust (`°C`):** in `scope: room`, shows room (extract),
  supply, outdoor, and exhaust temperatures with shaded `ΔT` heating-gain /
  summer-cooling bands and average `ΔT` summary — automatically labeling the tab
  **Exhaust** on plain units that expose only exhaust air temperature; in
  `scope: house`, defaults to a calm **Summary** view (`default_house_temp_mode:
  "summary"`) combining the house-wide room mean, a shaded min–max room spread
  corridor (naming the coolest and warmest rooms on hover), average supply air
  temperature, and dashed outdoor reference curve (falling back automatically to
  an external outdoor temperature sensor when configured on plain-unit houses) —
  with an instant **`Summary` ↔ `Rooms`** toggle (`>= 2` units; or preset via
  `default_house_temp_mode: "rooms"`, used automatically on the
  Cross-ventilation subview) to switch to zoomed per-room comparison curves plus
  a one-click outdoor overlay, full support for plain-unit **Exhaust** houses
  and single-climate mixed installations, and an inline note whenever units
  without room or exhaust temperature sensors are omitted
- **CO₂ (`ppm`), VOC (`ppm`) & Humidity (`% RH` / `g/m³`):** capability-gated
  single-room curves with inline dashed reference lines at the unit's
  configured sensor-control starting points (reflecting active vs. manual
  mode), an inline **`% RH` ↔ `g/m³`** absolute-humidity toggle in single-room
  humidity mode to inspect the dehumidification window directly, and multi-room
  comparison curves in `scope: house`
- **HRV (`%`):** sensible heat recovery efficiency (single-room or multi-room
  comparison in `scope: house`)
- **Thermal (`W`, strictly opt-in):** appears automatically when a unit's (or
  the gateway's) optional heat recovery power / ventilation heat loss sensors
  are enabled in Home Assistant, comparing recovered heat against ventilation
  loss

Includes a color-blind-friendly 8-color multi-room palette with dash patterns
for `> 4` rooms, peak-preserving downsampling for dense short-term histories,
clean visual breaks across outages, Home Assistant display-unit adaptation,
interactive series and room legend items with live readings and auto-rescaling,
calendar-aligned `7d`/`30d`/`365d` ticks and `24h` midnight boundaries, docked
mobile scrubbing + desktop crosshair tooltips (sorted descending in multi-room
comparison mode), keyboard scrubbing, Home Assistant `more-info` drill-down,
and an adaptive unit switcher (quick-select buttons on wide cards with `≤ 4`
units, dropdown otherwise when `show_unit_selector: true`). Automatically
appears in the **Climate** (or **History**) tab, beside the
**Cross-ventilation** studio, and in every room detail view.

```yaml
type: custom:meltem-climate-chart-card
scope: house # room | house
unit: slave_2 # used when scope: room (ignored when scope: house)
default_metric: temp # airflow | temp | co2 | voc | humidity | hrv | thermal
default_house_temp_mode: summary # summary | rooms (used when scope: house and metric is temp)
default_house_airflow_mode: total # total | rooms (used when scope: house and metric is airflow)
default_range: 24h # 6h | 24h | 7d | 30d | 365d
show_unit_selector: true
show_profile_badge: false # optional: true to display model/profile badge (default: false)
show_header: true
```

### `custom:meltem-climate-matrix-card`

Compact, streamlined live room-by-room comparison table showing one row per
configured unit: room name, active mode badge (hiding routine `Manual` labels
so active modes and alerts stand out), native `m³/h` airflow (with clean
split-airflow formatting when supply and extract differ), indoor temperature
(`°C`), relative humidity (`%`, with inline touch- and keyboard-visible
extract-air dew point `DP` / `TP` and consistent humidity / **Mold risk** /
**Schimmelrisiko** highlighting using non-color warning icons and screen-reader
labels), `CO₂`/VOC (`ppm`), HRV efficiency (`%`), and dehumidification status
icon, with one-tap drill-down to each room subview (when
`room_navigation_enabled: true`) or `more-info` fallback on standalone
dashboards. Automatically placed at the top of the **Climate** tab above the
24-hour history chart whenever `2` or more climate-capable units are configured
(omitting the redundant per-room HRV card wall at `>= 4` climate units), and
available standalone in the Card Picker for wall tablets.

```yaml
type: custom:meltem-climate-matrix-card
show_header: true
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
```

### `custom:meltem-integration-settings-card`

Central integration, dashboard, and device configuration card powering the 4th
top-level **Settings** tab (`layout: "workspace"`) and also available
standalone in the Card Picker (`layout: "compact"`):

- **`layout: "workspace"` (built-in **Settings** tab):** split-pane view
  (collapsing cleanly into a 2-selector navigation bar below `740 px`) with two
  sidebar groups:
  - **Integration & dashboard:** live editors for **Dashboard & room order**
    (sidebar toggle + unified **Floor & Name**, **Alphabetical**, **Modbus
    ID**, or **Custom** ordering with up/down reordering), **DIN 1946-6 &
    building physics** (living area, insulation level, live preview of
    calculated DIN 1946-6 target airflows and total room volume, specialist
    planner overrides, external outdoor temperature sensor, and per-room
    volumes — showing the optional cold-surface sensor column only when at
    least one room has a humidity sensor), **Filter maintenance** (half-year /
    custom reminder threshold with clearer interval guidance and
    pre-heating-season hint), and **Advanced & gateway**
    (admin-only **Gateway management & unit pairing** with hardware/clock status
    summary, free gateway slots, **Pair unit** / **Pair first unit** launching
    the 4-step Pairing Wizard, **Sync timezone**, confirmed non-destructive
    **Reboot gateway…**, and a collapsible **Paired ventilation units** list
    with confirmed **Unbind…** buttons — alongside live Modbus request-rate
    throttling with clearer pacing guidance and Home Assistant
    gateway/integration links). On an empty
    gateway (`0` paired units), the workspace automatically opens to **Advanced
    & gateway** so **Pair first unit** is immediately visible.
  - **Devices & schedules:** links to the house-wide **Device overview**
    (`meltem-device-config-hub-card`) and an auto-collapsing **Ventilation
    units** tree where expanding a room shows direct, accordion-free subpages
    for **Keypad & intensive**, **App programs**, **Cross-ventilation**,
    **Standby & LEDs**, **Sensor curves** (when supported), **External 230 V
    input** (showing live controls when enabled or a direct HA device-page link
    when disabled), and **Weekly schedule** (with switchpoint count badge).
    Each room header includes a `⋮` menu with refresh, copy, device/room links,
    and admin-only **Unbind from gateway…** (confirmation dialog). Each room dot
    reflects live online/offline/initializing status.
- **4-step Pairing Wizard:** opens in a modal dialog guiding you through
  *1. Identify* (**Code / QR** P2P or **Broadcast** mode + optional series and
  gateway-address overrides) → *2. Power cycle* (guided 5-second power-cycle
  checklist) → *3. Pairing* (live countdown, pass progress, **Minimize** to
  continue in background, or **Cancel pairing**) → *4. Save unit* (room name,
  profile selector, **Add to Home Assistant**, or **Undo pairing** to release
  the slot immediately). Holds the previous card state briefly during the
  expected post-add/unbind/reboot reload so the UI closes cleanly with a
  confirmation toast instead of flashing an empty state.
- **`layout: "compact"` (default standalone card):** renders the 4 Integration
  & dashboard groups as collapsible sections with live summaries, a unified
  Save/Discard bar, and optional project support links (GitHub Sponsors &
  Ko-fi; hideable via `show_support_links: false`).

```yaml
type: custom:meltem-integration-settings-card
layout: compact # compact | workspace
show_header: true
room_navigation_enabled: false # set true automatically on the Meltem Settings tab
show_support_links: true
```

### `custom:meltem-unit-settings-card`

Full local persistent device-settings editor available on **every** unit
profile. On the built-in dashboard it lives centrally in the **Settings** tab
(opening each category on its own clean single-section page via
`active_section`), and it can also be placed standalone via the Card Picker in
6-section collapsible mode with live at-a-glance summary headers and an
**Expand / Collapse all** toggle:

1. **Keypad & Intensive:** ordered by physical unit keys — Keys 1–3 (`Low` /
   `Medium` / `High`), `M-WRG-II` Key 4 directional supply/extract airflows,
   Key 5 intensive airflow and duration (with clearly unit-labeled
   quick-duration buttons), and the **Unit keypad** lock toggle
   (`keypad_enabled`, all profiles).
2. **App Programs:** **Interval**, **Temperature** (humidity profiles only,
   with a `0–50 °C` temperature-window bar and `0.5 °C` step controls), and
   **Summer-Night** parameters, each with a direct **Start** button.
3. **Cross-ventilation Defaults:** Hardware supply-only and extract-only
   directional airflow targets.
4. **Standby, Acoustics & LEDs** *(titled **Standby & acoustics** on
   `M-WRG-S`)*: Standby pause/sample timers (with a brief explanation of how
   standby sampling works), sample airflow, **Close flaps in standby** and
   **Filter buzzer** switches, and on `M-WRG-II` units **Mode LED on-time** and
   **Status LED on-time** (`0..180 s` with `0 / 10 / 30 / 180 s` quick-select
   buttons).
5. **Humidity / CO₂ Curves & 2-Sensor VOC** (`-F`, `-FC`, `O/VOC-AUL`): visual
   control curves with live measured value markers plus `O/VOC-AUL` 2-sensor
   VOC threshold, minimum supply airflow, and delay controls.
6. **230 V External Input** (strictly opt-in once enabled on the unit device
   page): level slider with live airflow preview, switch-on and run-on delay
   controls with a trigger-to-run-on timing summary (or an opt-in explanation
   with **Open device page** link when opened as a workspace subpage while
   disabled).

Validates only changed fields, saves all edits together in native device units
(even when Home Assistant is configured for imperial `°F`/`CFM` units) with
calm inline save confirmation next to each value readout without shifting the
layout, supports admin **Refresh** and sequential per-target room-to-room
**Copy** (contextual desktop popout with live progress and **Cancel**), and
optionally synchronizes with a sibling `meltem-device-config-hub-card`
(`sync_selected_unit: true`) with unsaved-changes protection.

```yaml
type: custom:meltem-unit-settings-card
unit: slave_2
show_header: true
show_unit_badge: true # optional: false to hide the unit label on a room-specific view
show_profile_badge: false # optional: true to display model/profile badge (default: false)
active_section: keypad # optional: keypad | programs | cross_air | standby | sensors | external_input (omit for 6-section collapsible mode)
default_expand_curves: false
sync_selected_unit: false
```

### `custom:meltem-schedule-card`

Unified **7-day 24 h weekly schedule editor** living centrally in the
**Settings** tab (per-room **Weekly schedule** subpage, all profiles) and
available standalone via the Card Picker:

- **24 h weekly timeline (`Mon–Sun`):** Pre-selects today (using Home
  Assistant's server timezone), displays a current-time marker on today's
  timeline, shows overnight carry-over context from the previous day (including
  the carry-over pattern in the legend), makes a turned-off schedule clearly
  distinguishable with an inline status note, and supports full keyboard
  navigation and screen-reader window summaries.
- **Direct switchpoint editing (admin-only) & household toggle:** Household
  users can toggle the unit's weekly schedule (`switch.<unit>_weekly_schedule`);
  administrators can add, edit (contextual desktop popout with multi-day add or
  single-slot edit, airflow sliders, and concurrency timestamp verification),
  delete, clear all (separated from **Refresh** with a contextual confirmation
  popout), refresh, or copy the schedule to other profile-compatible rooms
  sequentially with progress and **Cancel**.
- **Synchronized room selection:** Supports `sync_selected_unit: true` with
  unsaved-changes protection when paired beside
  `meltem-device-config-hub-card`.

```yaml
type: custom:meltem-schedule-card
unit: slave_2
show_header: true
show_unit_badge: true # optional: false to hide the unit label on a room-specific view
show_profile_badge: false
sync_selected_unit: false
```

### `custom:meltem-device-config-hub-card`

Whole-house comparison table for persistent device settings and weekly
schedules (embedded under **Settings → Device overview**, or standalone in the
Card Picker):

- **Cross-room comparison table:** Displays synced keypad presets, intensive
  configuration, standby/buzzer flags, and weekly schedule status/point counts
  for every unit, adapting cleanly into stacked unit cards on narrower screens.
- **Room jump & synchronized switching:** Clicking a unit row opens that room
  directly in the **Settings** workspace (or switches paired
  `sync_selected_unit: true` editors with an inline *"Discard unsaved
  changes?"* guard, or falls back to room navigation / `more-info` standalone).
- **House-wide copy settings:** Sequential per-target **Copy settings** popout
  copying settings and/or schedules from any chosen source unit to selected
  target rooms with live progress and **Cancel**.

```yaml
type: custom:meltem-device-config-hub-card
show_header: true
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
```

### `custom:meltem-filter-maintenance-card`

Resident-focused filter replacement and maintenance card without Modbus or
admin clutter:

- **Urgency-sorted countdowns & reminders:** clean empty state when `0` units
  are paired, header urgency summary (*All OK* / *check recommended* / *due
  soon* / *due*), remaining filter-life progress bars (`100 %` fresh down to
  `0 %` when due, with a warning at `≤ 30 d` remaining) and 2-line healthy
  readouts (days left + estimated due date), a single consolidated DIN 1946-6
  half-year inspection banner (default `≤ 182` days remaining, or custom
  `30–330` days under **Configure** → **Filter maintenance & reminders**) with
  compact per-room admin **Mark checked** buttons plus a **Mark all checked**
  button to acknowledge every due inspection reminder in one step
  (`meltem_ventilation.acknowledge_filter_check`), optional autumn
  pre-heating-season tips (September–October when replacement falls into
  November–March), automatic hiding of uniform profile badges when all units
  share the same model/profile, strictly opt-in device and fan-motor operating
  hours, and one-tap `more-info` drill-down (or room subview navigation when
  `room_navigation_enabled: true`).
- **Automatic filter-change history:** automatically detects physical filter
  replacements when a unit's remaining filter days reset (jumping upward by
  `>= 30` days to `>= 200` days, bounded to `<= 400` days) and stores change
  timestamps and remaining-days transitions locally in Home Assistant — showing
  the latest detected change date per unit alongside an inline expandable
  history list on units with `>= 2` detected changes.
- **Meltem filter & maintenance reference guide (opens in a modal dialog):**
  filtered to the Meltem series installed in your setup
  (`M-WRG-II` and/or `M-WRG-S / M-WRG-K`, with series tabs when mixed), listing
  permitted filter article numbers, filter classes, `M-WRG-II` end-disc color
  coding (turquoise outdoor / yellow extract), recommended standard kits,
  direct links to the official
  [Meltem Online Shop](https://shop.meltem.com/), DIN 1946-6 / annual
  replacement intervals, and practical safety rules — explicitly noting that
  disposable fine filters must not be washed or vacuumed (always replace
  outdoor and extract filters together), that the unit must be switched off
  before changing cartridges (on `M-WRG-S`, open flaps block removal while
  powered), and that `M-WRG-S` heat exchangers must not be vacuumed.

Shown in the **System** tab and designed to drop cleanly into any general Home
Assistant maintenance dashboard.

```yaml
type: custom:meltem-filter-maintenance-card
show_header: true
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
```

### `custom:meltem-system-health-card`

Dedicated gateway and Modbus diagnostics cockpit for administrators and
troubleshooting:

- **Gateway & Modbus link:** live connectivity status badge, gateway hardware
  subtitle (model name, firmware version, and firmware build date when
  available), live **Clock / NTP** status badge (`Clock synced`, `No NTP`,
  `Timezone mismatch`, `Clock drift`), transport badge (USB serial / RTU over
  TCP / Modbus TCP), units online vs. reported, mean response time (`ms`),
  5-minute request success rate (`%`), combined **Last answer** + opt-in
  **Uptime** tile, plus strictly opt-in RF load and RF messages/h readouts when
  enabled.
- **Unit communication & read health:** urgency-sorted expandable per-unit
  matrix (unhealthy units with faults, offline state, stale groups, or write
  issues auto-expand on load) showing unit error, optional fault flags, and
  dedicated **Write issue** badges, interactive `more-info` telemetry readouts,
  every active read group (disabled optional sensors are omitted rather than
  shown as permanently waiting), consecutive failure counts, recent write
  confirmation outcomes (`confirmed`, `pending`, `mismatch`, `unconfirmed`,
  `unverifiable`, `failed`, `superseded`), redacted error details, optional RF
  signal/age telemetry, and links to the room subview (or `more-info` fallback
  on standalone dashboards) and device page. On an empty gateway (`0` units),
  administrators see a direct **Open gateway settings** link to **Settings →
  Advanced & gateway**.
- **Unit self-test (admin-only):** collapsible panel to run or cancel a
  sequential airflow self-test (`20 → 50 → 80 m³/h`) for one or all units with
  live step progress, per-step deviation verdicts, and restoration status.
- **Cumulative diagnostics & footer links:** collapsible section showing
  enabled persistent cumulative counters with an inline-confirmed **Reset
  counters** button (`gateway_reset_diagnostics`) and admin-only shortcuts to
  Repairs, Gateway & diagnostics, and **Report a problem** (which expands an
  on-demand preview of the anonymized diagnostics—including any recent
  self-test summary—with **Copy diagnostics** and **Open on GitHub** actions,
  so nothing is sent until you choose to open GitHub).

```yaml
type: custom:meltem-system-health-card
show_header: true
default_expand_diagnostics: false
room_navigation_enabled: false # set true automatically on the Meltem sidebar dashboard
```

## Standard Home Assistant card examples

If you prefer building a dashboard purely from built-in Home Assistant cards
(`tile`, `entities`, and `grid`), replace the example entity and device IDs
below with the IDs from your Home Assistant instance.

### Room ventilation card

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
      # Disabled by default — enable on the unit's device page first (or omit).
      - entity: binary_sensor.meltem_living_room_dehumidification_possible
        name: Dehumidification possible
```

### Whole-house overview card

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
      # Disabled by default — enable on the gateway device page first (or omit).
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
built-in **Meltem** sidebar dashboard and its custom cards. Click any image to
open it full-size, or use the **Light / Dark** links for a specific theme.

### Overview (`meltem-house-control-card` & `meltem-room-card`)

Full size: [Light](./images/screenshots/dashboard-overview-light.webp) · [Dark](./images/screenshots/dashboard-overview-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-overview-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-overview-light.webp">
  <img alt="Meltem built-in sidebar dashboard overview showing whole-house cockpit with Auto sensor control and room cards" src="./images/screenshots/dashboard-overview-dark.webp">
</picture>

### Room detail (`meltem-room-card`, `meltem-heat-recovery-card` & `meltem-climate-chart-card`)

Full size: [Light](./images/screenshots/dashboard-room-light.webp) · [Dark](./images/screenshots/dashboard-room-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-room-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-room-light.webp">
  <img alt="Meltem room detail subview showing full room card with direct settings shortcut, heat recovery schematic, and 24h history chart" src="./images/screenshots/dashboard-room-dark.webp">
</picture>

### Cross-ventilation Studio (`meltem-cross-ventilation-card` & `meltem-climate-chart-card`)

Full size: [Light](./images/screenshots/dashboard-cross-vent-light.webp) · [Dark](./images/screenshots/dashboard-cross-vent-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-cross-vent-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-cross-vent-light.webp">
  <img alt="Meltem Cross-ventilation Studio subview showing smart suggestions, room role assignment, balanced distribution preview, and multi-room temperature comparison chart" src="./images/screenshots/dashboard-cross-vent-dark.webp">
</picture>

### Climate (`meltem-climate-chart-card`, `meltem-climate-matrix-card` & `meltem-heat-recovery-card`)

Full size: [Light](./images/screenshots/dashboard-climate-light.webp) · [Dark](./images/screenshots/dashboard-climate-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-climate-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-climate-light.webp">
  <img alt="Meltem Climate tab showing the live room climate overview and heat exchanger schematics above the 24-hour multi-room temperature comparison chart" src="./images/screenshots/dashboard-climate-dark.webp">
</picture>

### System (`meltem-filter-maintenance-card` & `meltem-system-health-card`)

Full size: [Light](./images/screenshots/dashboard-maintenance-light.webp) · [Dark](./images/screenshots/dashboard-maintenance-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-maintenance-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-maintenance-light.webp">
  <img alt="Meltem System tab showing filter countdown bars, gateway Modbus telemetry, expandable per-unit read-group health, and system logbook" src="./images/screenshots/dashboard-maintenance-dark.webp">
</picture>

### Settings Workspace (`meltem-integration-settings-card`, `meltem-device-config-hub-card`, `meltem-unit-settings-card` & `meltem-schedule-card`)

Full size: [Light](./images/screenshots/dashboard-settings-light.webp) · [Dark](./images/screenshots/dashboard-settings-dark.webp)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="./images/screenshots/dashboard-settings-dark.webp">
  <source media="(prefers-color-scheme: light)" srcset="./images/screenshots/dashboard-settings-light.webp">
  <img alt="Meltem Settings tab showing the split-pane tree sidebar for integration options and ventilation units alongside flat keypad and intensive airflow controls" src="./images/screenshots/dashboard-settings-dark.webp">
</picture>
