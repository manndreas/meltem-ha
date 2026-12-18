# Control behavior

## Directional fans

Each unit is exposed as two `fan` entities:

- **Supply air** — target airflow of the supply fan
- **Extract air** — target airflow of the extract fan

Each unit also provides a **Link supply and extract air** switch (off by
default, restored across Home Assistant restarts):

- When **off** (default), setting both fans to the same value runs the unit
  balanced, setting them to different values runs unbalanced operation, and
  setting one to zero runs extract-only or supply-only (like the `Abluft` /
  `Zuluft` shortcuts of the Meltem app, with the airflow you set). When both
  are zero, the unit is switched off; turning either direction back on starts
  both directions again.
- When **on**, adjusting or toggling either **Supply air** or **Extract air**
  writes balanced airflow to both directions in one Modbus command, and turning
  either fan off switches the whole unit off (`0/0`). External commands such as
  `meltem_ventilation.set_airflow`, `meltem_ventilation.set_cross_ventilation`,
  or the Meltem app can still set unbalanced airflow at any time.

See the [dashboard examples](./DASHBOARD.md) for ready-to-copy Lovelace room
and whole-house cards.

A new fan value is shown immediately. The `level_source` attribute identifies
whether the displayed airflow is a `pending` write, a confirmed `target`, or
`measured` airflow. Turning on a fan that is already running changes nothing,
so it does not end a running sensor mode. Turning on a stopped direction restores its last non-zero speed, including
across Home Assistant restarts; if none is stored yet, it starts at 50 %. If the opposite direction cannot be read, a non-zero
value is applied to both directions, and switching off a single direction is
refused instead of stopping the whole unit.

## Quick mode

The **Quick mode** selector provides the Meltem app shortcuts `Low`, `Medium`
and `High`. The airflow behind these modes is configured in the Meltem app and
cannot be read over Modbus. `Individual` means no selectable `Low`, `Medium`
or `High` quick mode is active. Extract-only and supply-only operation also
appears as `Individual` in this selector and is shown through the two fan
values.

## Sensor control

Where supported, sensor control provides humidity, CO2 or automatic
regulation. Selecting `Off` ends a running sensor mode and returns the unit to
manual airflow; it does nothing when no sensor mode is active. While a sensor
mode is active, the unit chooses the airflow itself, so the fans show measured
values instead of targets. Setting a non-zero fan speed leaves sensor control
with a balanced airflow; setting one direction to zero selects one-sided
operation without stopping the whole unit.

## Intensive ventilation

Intensive ventilation is a separate switch because it is a temporary override
that does not replace the active quick mode. It can be cancelled before the
runtime configured in the Meltem app has elapsed.

## External control input

Each unit offers optional configuration numbers (disabled by default) for its
wired 230 V external control input (`Externer Steuereingang`):

- **External control input airflow** (`10..100 %`, step `10 %`)
- **External control input switch-on delay** (`0..240 min`)
- **External control input run-on time** (`0..240 min`)

Enabling any of these entities reads its register approximately once per hour;
writing a new value updates the register and reads back the stored setting.
Commands triggered by an active physical external input take precedence over
Modbus airflow commands on the unit.

## Service actions

### `meltem_ventilation.set_airflow`

Sets explicit supply and extract airflow targets in **m³/h** for one or more
targeted Meltem units (or all units behind a targeted gateway device) in a
single Modbus write commit per unit:

- `supply_airflow`: target supply airflow in m³/h (`0` up to the unit's
  rated maximum: `97 m³/h` on `M-WRG-S`, `100 m³/h` on `M-WRG-II`).
- `extract_airflow`: target extract airflow in m³/h (`0` up to the unit's
  rated maximum).

Equal values write balanced operation (`0/0` switches the unit off and clears
any active intensive override); differing values write unbalanced operation in
one commit without needing two separate fan slider writes.

### `meltem_ventilation.set_cross_ventilation`

Configures cross ventilation (`Querlüftung`) across two disjoint groups of
Meltem units:

- `supply_devices`: units to run supply-only (`extract = 0 m³/h`).
- `extract_devices`: units to run extract-only (`supply = 0 m³/h`).
- `airflow`: target airflow in m³/h (`1..100 m³/h`, default `30 m³/h`), per
  unit on the larger group when balancing is enabled (for example, 2 supply +
  1 extract at `30 m³/h` sets `30 m³/h` per supply unit and `60 m³/h` on the
  extract unit).
- `balance_airflow` (optional, default `true`): when enabled, distributes
  airflow so total supply m³/h matches total extract m³/h even when the two
  groups contain different numbers of units. When `false`, every unit runs at
  `airflow` in its assigned direction.

The action validates every unit's model-specific maximum airflow and refuses
to start cross ventilation if frost protection is currently active on any
participating unit, before sending any Modbus writes. Multi-unit actions write
to each unit sequentially over the shared gateway link and stop on the first
failed write; if earlier units were already updated before the error, the error
message lists those updated units so you know the system is in a partial state.

## Measured airflow, heat recovery, and command feedback

**Airflow balance** is measured supply minus extract airflow, in m³/h. Positive
values mean more supply and negative values more extract. It uses the same
readings as the directional airflow sensors, not the fan targets; both
directions must be known. The gateway's total supply and extract sensors add
the usable measured values across all configured units and remain unknown if
any required unit value is unavailable.

Write readback and failure details are available through the unit's **Read
health** diagnostic and the integration diagnostics download. An accepted
command is not automatically confirmed; during intensive ventilation a
base-mode write may temporarily be unverifiable. See the
[diagnostics guide](DIAGNOSTICS.md#diagnostic-entities).

On `-F`, `-FC`, and `O/VOC-AUL` units, the integration derives additional
entities from the existing temperature, humidity, and airflow readings without
extra Modbus traffic:

- **Dehumidification possible** (`binary_sensor`): on when supply air has a
  lower absolute humidity than extract air, matching the condition under which
  humidity control can dry the room.
- **Heat recovery efficiency** (`%`): sensible temperature-transfer ratio
  $(T_{\text{supply}} - T_{\text{outdoor}}) / (T_{\text{extract}} - T_{\text{outdoor}})$,
  clamped to `0..100 %` while both fans run and the indoor-to-outdoor spread is
  at least `2 °C` (`unknown` otherwise; the `calculation_status` attribute
  reports `ok`, `fans_stopped`, `temperature_spread_too_small`, or
  `missing_readings`).
- **Heat recovery power** (`W`) and **Recovered heat energy** (`kWh`, both
  disabled by default): estimated sensible heating power recovered from extract
  air and its cumulative integral (compatible with the Home Assistant Energy
  dashboard).
- **Heat loss power** (`W`) and **Lost heat energy** (`kWh`, both disabled by
  default): estimated remaining sensible ventilation heating loss
  $\dot{V}_{\text{supply}} \cdot 0.34 \cdot (T_{\text{extract}} - T_{\text{supply}})$
  while both fans run (`0 W` when both fans are stopped, `unknown` during
  one-sided airflow or cross ventilation where the stopped duct's temperature
  is unventilated) and its cumulative integral.

When at least one configured unit supports these thermal estimates, the gateway
device also offers optional **Total heat recovery power** (`W`), **Total
recovered heat energy** (`kWh`), **Total heat loss power** (`W`), and **Total
lost heat energy** (`kWh`) sensors (disabled by default) across those units.
