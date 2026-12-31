# Automation examples and blueprints

## Ready-to-import automation blueprints

Four tested Home Assistant automation blueprints live under
[`blueprints/automation/meltem_ventilation/`](../blueprints/automation/meltem_ventilation/)
and can be imported directly via **My Home Assistant**:

| Blueprint | What it does | Key defaults | Import |
| --- | --- | --- | --- |
| [Bathroom humidity boost](../blueprints/automation/meltem_ventilation/bathroom_humidity_boost.yaml) | Boosts one or more units when humidity (unit sensor or external HA sensor) stays above the high threshold and restores once humidity drops below the hysteresis reset threshold or the safety timeout expires. Optional **Intensive ventilation** switch or custom restore actions under **Advanced**. | High `65 %` (`1 min`), reset `55 %` (`5 min`), max `45 min`, boost `80 m³/h`, restore `30 m³/h` | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fbathroom_humidity_boost.yaml) |
| [Pause ventilation when window opens](../blueprints/automation/meltem_ventilation/window_open_pause.yaml) | Turns off or lowers a room unit after one or more window/door sensors stay open past a grace delay, and restores ventilation once **all** selected openings are closed again. Optional custom restore actions under **Advanced**. | Open delay `30 s`, close delay `30 s`, open `0 m³/h`, restore `30 m³/h` | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fwindow_open_pause.yaml) |
| [Away and vacation mode](../blueprints/automation/meltem_ventilation/away_mode.yaml) | Switches targeted units to a low away airflow (or off) when `zone.home` reaches `0`, a `person` leaves `home`, or an `input_boolean` turns `on`, and restores normal ventilation on return. Survives Home Assistant restarts and ignores `unknown`/`unavailable` states. | Departure `15 min`, return `1 min`, away `15 m³/h`, home `30 m³/h` | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Faway_mode.yaml) |
| [Filter, fault, and offline notifications](../blueprints/automation/meltem_ventilation/maintenance_and_fault_notifications.yaml) | Alerts via Home Assistant persistent notifications and/or custom notification actions (`notify.mobile_app_*`, etc.) when **Filter change due** triggers, an optional **Filter check recommended** sensor activates, an error/data-health sensor stays active, or a unit/gateway goes offline. | Problem delay `5 min`, offline delay `10 min`, persistent notifications on | [![Open your Home Assistant instance and show the blueprint import dialog with a specific blueprint pre-filled.](https://my.home-assistant.io/badges/blueprint_import.svg)](https://my.home-assistant.io/redirect/blueprint_import/?blueprint_url=https%3A%2F%2Fgithub.com%2Fmanndreas%2Fmeltem-ha%2Fblob%2Fmain%2Fblueprints%2Fautomation%2Fmeltem_ventilation%2Fmaintenance_and_fault_notifications.yaml) |

> [!TIP]
> **Gateway pacing and debounce advice:** The `M-WRG-GW` gateway relays commands
> over an 868.3 MHz radio link where each unit write takes roughly `1.5 s`
> sequentially. Keep the debounce and grace delays (`30 s` for window contacts,
> `1–5 min` for humidity, `15 min` for departures), prefer a single
> `meltem_ventilation.set_airflow` target over separate supply/extract fan
> calls, and avoid stacking multiple competing automations on the same unit.
>
> For custom notification actions in the notifications blueprint, templates can
> reference `{{ alert_title }}`, `{{ alert_message }}`, `{{ alert_category }}`,
> `{{ unit_name }}`, and `{{ trigger_entity_id }}`.

---

## Manual YAML examples

Replace example entity and device IDs with the IDs from your Home Assistant instance.

## Run intensive ventilation while a room is occupied

This starts the Meltem **Intensive ventilation** switch when occupancy is
detected and turns it off after the room has been clear for 10 minutes.

```yaml
alias: Ventilate while the bathroom is occupied
description: Run Meltem intensive ventilation while occupancy is detected.
triggers:
  - trigger: state
    entity_id: binary_sensor.bathroom_occupancy
    to: "on"
    id: occupied
  - trigger: state
    entity_id: binary_sensor.bathroom_occupancy
    to: "off"
    for: "00:10:00"
    id: unoccupied
conditions: []
actions:
  - choose:
      - conditions:
          - condition: trigger
            id: occupied
        sequence:
          - action: switch.turn_on
            target:
              entity_id: switch.meltem_bathroom_intensive_ventilation
      - conditions:
          - condition: trigger
            id: unoccupied
        sequence:
          - action: switch.turn_off
            target:
              entity_id: switch.meltem_bathroom_intensive_ventilation
mode: single
```

The unit's configured intensive duration (editable locally under **Unit
settings** → **Keypad & Intensive**, via `number.<unit>_intensive_duration`, or
in the Meltem app) still applies, so it may end the override before the
occupancy sensor has been clear for 10 minutes.

## Set quick mode on a schedule

This example uses the `Low` quick mode overnight and `Medium` during the day.
You can configure the airflow values for the `Low`, `Medium`, and `High` quick
modes locally under **Unit settings** (**Keypad & Intensive**) in the built-in
**Meltem** dashboard, via the optional **Low / Medium / High preset airflow**
configuration entities on each unit's device page, or in the Meltem app.

```yaml
alias: Set Meltem quick mode by time
description: Use Low overnight and Medium during the day.
triggers:
  - trigger: time
    at: "22:00:00"
    id: night
  - trigger: time
    at: "07:00:00"
    id: day
conditions: []
actions:
  - choose:
      - conditions:
          - condition: trigger
            id: night
        sequence:
          - action: select.select_option
            target:
              entity_id: select.meltem_bathroom_quick_mode
            data:
              option: low
      - conditions:
          - condition: trigger
            id: day
        sequence:
          - action: select.select_option
            target:
              entity_id: select.meltem_bathroom_quick_mode
            data:
              option: medium
mode: single
```

The option values in YAML are lowercase (`low`, `medium`); they correspond to
the `Low` and `Medium` choices shown in Home Assistant.

## Notify when Data health reports a problem

The **Data health** binary sensor reports a problem (`on`) when a read group is
stale or a recent command has failed, mismatched, or remained unconfirmed.
**Note:** `binary_sensor.<unit>_data_health` is disabled by default (the
built-in **System** tab displays live read-group freshness directly) — enable
it on each unit's Home Assistant device page before using this automation or
selecting it in the notifications blueprint. This example waits five minutes
before creating a persistent notification to avoid notifying on brief problems.

```yaml
alias: Notify when Meltem data health needs attention
description: Alert if Meltem data health reports a problem for five minutes.
triggers:
  - trigger: state
    entity_id: binary_sensor.meltem_bathroom_data_health
    to: "on"
    for: "00:05:00"
conditions: []
actions:
  - action: persistent_notification.create
    data:
      title: Meltem data health
      message: >-
        Data health has reported a problem for five minutes. Check the entity
        attributes and download the integration diagnostics.
mode: single
```

## Filter change reminders

For examples using the integration's **Filter change due** trigger or
condition, see the [trigger guide](./TRIGGER_FILTER_CHANGE_DUE.md) and
[condition guide](./CONDITION_FILTER_CHANGE_DUE.md).

Following DIN 1946-6 (which recommends inspecting and changing filters every
six months, and after one year at the latest), the integration also provides a
**Filter check recommended** trigger and condition
(`meltem_ventilation.filter_check_recommended`) backed by each unit's optional
disabled-by-default diagnostic binary sensor
(`binary_sensor.<unit>_filter_check_recommended`). **Important:** you must
enable `binary_sensor.<unit>_filter_check_recommended` on every targeted unit
before triggers or conditions can match it (disabled entities are ignored, and
conditions require at least one enabled participating entity). You can adjust
the reminder threshold (`30–330` days, default `182` days) under **Configure**
→ **Filter maintenance & reminders**, and administrators can acknowledge an
active reminder via **Mark checked** in the **Filter maintenance** card or the
`meltem_ventilation.acknowledge_filter_check` service action. Meltem filters
are disposable cartridges — check and replace both outdoor and extract filters
rather than washing or vacuuming them.

```yaml
alias: Notify for half-year Meltem filter check
description: Remind me halfway through the filter cycle (DIN 1946-6) to check or replace filters.
triggers:
  - trigger: meltem_ventilation.filter_check_recommended
    target:
      entity_id:
        - binary_sensor.meltem_living_room_filter_check_recommended
    options:
      behavior: each
      for: "00:00:00"
conditions: []
actions:
  - action: persistent_notification.create
    data:
      title: Meltem filter check recommended
      message: >-
        Half-year filter check recommended for
        {{ device_attr(trigger.entity_id, 'name') }}. Inspect the filters and
        replace both cartridges if soiled (do not wash or vacuum fine filters).
mode: single
```

## Summer night cross ventilation

This example uses `meltem_ventilation.set_cross_ventilation` at 23:00 on warm
evenings to supply cool outdoor air into two bedrooms (`40 m³/h` each) while
extracting the matching `80 m³/h` through the bathroom unit, and restores
balanced `25 m³/h` operation at 06:30 with `meltem_ventilation.set_airflow`.

```yaml
alias: Summer night cross ventilation
description: Flush warm indoor air overnight while keeping total airflow balanced.
triggers:
  - trigger: time
    at: "23:00:00"
    id: start
  - trigger: time
    at: "06:30:00"
    id: stop
conditions: []
actions:
  - choose:
      - conditions:
          - condition: trigger
            id: start
        sequence:
          - action: meltem_ventilation.set_cross_ventilation
            data:
              supply_devices:
                - 0123456789abcdef0123456789abcdef
                - fedcba9876543210fedcba9876543210
              extract_devices:
                - 11112222333344445555666677778888
              airflow: 40
              balance_airflow: true
      - conditions:
          - condition: trigger
            id: stop
        sequence:
          - action: meltem_ventilation.set_airflow
            target:
              device_id:
                - 0123456789abcdef0123456789abcdef
                - fedcba9876543210fedcba9876543210
                - 11112222333344445555666677778888
            data:
              supply_airflow: 25
              extract_airflow: 25
mode: single
```

## Quiet bathroom switch trigger overnight

If a bathroom light switch is wired to the unit's external control input,
enable the **External control input level** number entity (`10–100 %`, step
`10 %`) on that device to lower the triggered level overnight and restore it in
the morning.

```yaml
alias: Quiet external switch level at night
description: Reduce external control input level overnight.
triggers:
  - trigger: time
    at: "22:30:00"
    id: quiet
  - trigger: time
    at: "07:00:00"
    id: normal
conditions: []
actions:
  - choose:
      - conditions:
          - condition: trigger
            id: quiet
        sequence:
          - action: number.set_value
            target:
              entity_id: number.meltem_bathroom_external_control_input_level
            data:
              value: 20
      - conditions:
          - condition: trigger
            id: normal
        sequence:
          - action: number.set_value
            target:
              entity_id: number.meltem_bathroom_external_control_input_level
            data:
              value: 60
mode: single
```
