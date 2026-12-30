# External sensor coupling and demand control (future idea)

> Concept note and design options for coupling Home Assistant indoor and
> outdoor climate sensors to Meltem units without built-in `-F` / `-FC`
> sensors. Tracked as
> [IDEAS.md #3](../IDEAS.md#3-external-sensor-coupling-and-demand-control-for-base-units).

## Motivation and scope

Base `M-WRG-S` and `M-WRG-II` units only carry the exhaust-air temperature
sensor used for frost protection ([models.md](../reference/models.md#sensor-equipment)).
They expose no indoor/outdoor temperature, humidity, or CO2 readings and have
no native `operation_mode` sensor control. Meltem addresses this with external
868 MHz radio sensors (`M-WRG-II FSF` for humidity, `M-WRG-II FSC` for CO2).

Coupling existing Home Assistant sensors (Zigbee, Thread/Matter, ESPHome, KNX,
weather stations, or a `-F` / `-FC` unit in another room) to plain Meltem
units can provide equivalent — and in some respects richer — demand-driven
ventilation:

- **Better measurement placement:** A room sensor measures where occupants
  actually live, sleep, or shower rather than inside the extract duct, which
  also removes the need for Meltem's sniffing mode at low airflow.
- **Absolute-humidity gating (indoor vs. outdoor):** Combining indoor and
  outdoor temperature and relative humidity enables the same dew-point /
  absolute-humidity check Meltem uses natively (already implemented as
  `absolute_humidity()` and `dehumidification_possible()` in
  `custom_components/meltem_ventilation/environment.py`), preventing humid
  summer air from being pulled indoors.
- **Temperature-aware summer control:** Native `-F` / `-FC` modes do not
  regulate on indoor-vs-outdoor temperature. External sensors allow daytime
  heat-gain caps and automated summer night cooling via
  `meltem_ventilation.set_cross_ventilation`.
- **Comfort limits:** Per-room acoustic caps (for example limiting a bedroom
  unit overnight), window-contact pauses, or fast humidity-rise detection in
  bathrooms.

### Explicit boundaries

- **No heat-recovery efficiency or thermal power estimates:** Calculating
  `heat_recovery_efficiency`, `heat_recovery_power`, and `heat_loss_power`
  requires `supply_air_temperature` measured directly behind the heat
  exchanger, which external room/outdoor sensors cannot provide.
- **No device-level autonomy:** Unlike built-in `-F` / `-FC` control, a Home
  Assistant controller stops adjusting airflow if Home Assistant, a sensor, or
  the gateway goes offline, leaving the unit on its last written airflow. Safe
  fallback behavior is therefore mandatory.

## Control model and Meltem hardware constraints

Regardless of whether the controller lives in Blueprints or Python, the
control behavior should respect Meltem's ventilation physics and the
`M-WRG-GW` radio/Modbus constraints.

### Demand calculation

- **Parallel sub-controllers (highest demand wins, matching Meltem automatic
  mode):**
  - **CO2 ramp:** Linearly map CO2 from `co2_start` (for example 750-800 ppm)
    up to `co2_max` (1200-1400 ppm) across `min_flow..max_flow`.
  - **Humidity ramp with absolute-humidity guard:** Map indoor relative
    humidity from `rh_start` (for example 55-60 %) up to `rh_max` (75 %),
    optionally with a fast-rise (`d(rH)/dt`) boost for showers, but only
    allow humidity-driven increases when outdoor absolute humidity is lower
    than indoor absolute humidity by a safety margin (around `0.5-1.0 g/m³`,
    or `1.0-1.5 g/m³` for `M-WRG-II E` enthalpy heat exchangers). When outdoor
    air is more humid, clamp the humidity sub-controller to `min_flow`.
    Optionally cap airflow at `min_flow` during winter dry-air conditions
    (for example indoor rH below 35 % while CO2 is acceptable).
  - **Optional temperature rules:** Cap non-urgent airflow during summer
    daytime heat (`T_out > T_in + 2 K` and warm room), and optionally trigger
    `set_cross_ventilation` for summer night cooling when
    `T_out < T_in - 2 K`, `T_out > 10 °C` (well clear of frost protection),
    and outdoor air is not too humid.
  - **Final target:** Take the maximum of the active sub-controllers and apply
    any active comfort/night cap.
- **Mixed-unit homes:** If at least one `-F` / `-FC` unit exists in the house,
  its derived `absolute_humidity_supply_air` sensor can serve as a shared
  outdoor moisture reference. Never pair `humidity_supply_air` with
  `outdoor_air_temperature`, because supply humidity is measured after the
  heat exchanger; a dedicated shaded outdoor sensor is cleaner.

### Gateway and 868.3 MHz RF protection

Every Modbus write through `M-WRG-GW` travels over the 868.3 MHz radio link
and holds the serialized gateway lock while committing the write sequence
(with balanced airflow writes also adding a follow-up `41121` confirmation
read on subsequent airflow polls, and mode/setting writes additionally
holding the lock through settle and immediate readback;
[gateway.md](../reference/gateway.md#relevance-for-this-integration)). A
controller must avoid frequent fine-grained writes:

- **Step quantization:** Round computed targets to coarse steps (5 or
  10 m³/h) instead of writing 1 m³/h increments.
- **Hysteresis / deadband:** Require readings to drop below the threshold
  minus hysteresis (for example `-50 ppm`, `-3 % rH`, `0.5 g/m³`) before
  stepping back down.
- **Minimum write interval:** Enforce a per-unit write cooldown of roughly
  3-5 minutes (with an optional bypass for rapid bathroom humidity spikes).
- **No-op suppression and single commits:** Skip writes when the quantized
  target already matches the unit's current target, and apply balanced
  changes in one commit via `set_airflow`.

### Device interaction and safety

- **Frost protection (`frost_protection_active`):** Pause demand writes while
  frost protection is active, and never start cross ventilation or unbalanced
  operation during frost protection
  ([functions.md](../reference/functions.md#frost-protection)).
- **Intensive ventilation (`intensive`):** Do not overwrite an active
  temporary intensive boost.
- **Manual override detection:** If the unit's mode or target changes via
  local keypad/InControl, the Meltem app, or Home Assistant sliders to a value
  the controller did not write, pause automatic control for a configurable
  hold window (for example 30-60 minutes) instead of fighting the user.
- **External 230 V control input:** Physical input triggers on the unit take
  precedence over Modbus writes anyway; the controller should treat unexpected
  airflow during such events calmly.
- **Sensor failure / staleness:** Ignore a single `unavailable` / `unknown` /
  stale sensor while another sub-sensor remains valid. If all bound sensors
  for a unit fail, fall back to a safe base airflow (for example 20-30 m³/h)
  and never leave a unit stuck at `0 m³/h` (standby) in winter.

## Implementation options

### Option A — Official Home Assistant Blueprints

Keep `meltem_ventilation` strictly as a hardware/gateway integration and ship
maintained automation Blueprints (for example under `blueprints/automation/`
alongside `docs/AUTOMATION_EXAMPLES.md`):

1. **Per-unit demand control** (indoor T/rH/CO2 + optional outdoor T/rH)
   calling `meltem_ventilation.set_airflow`.
2. **Summer night cross ventilation** calling
   `meltem_ventilation.set_cross_ventilation`.

- **Pros:** Matches Home Assistant's separation between device integrations
  and automations; transparent automation traces; easy for users to add
  presence, window-contact, or schedule conditions; zero added complexity in
  the coordinator or config flows.
- **Cons:** Non-trivial control math (Magnus absolute humidity, proportional
  ramp, hysteresis, manual-override detection, stale-sensor fallback) becomes
  hard to read, maintain, and unit-test in YAML/Jinja; no native entities or
  dashboard integration on the unit device.

### Option B — Optional built-in external sensor coupling in `meltem-ha`

Make external sensors an opt-in feature of the integration:

- **Configuration:**
  - Gateway options flow (`options_flow.py`): optional shared outdoor
    temperature and humidity entity selectors.
  - Unit subentry flow (`subentry_flow.py`): optional indoor temperature,
    humidity, and CO2 entity selectors (plus an optional per-unit outdoor
    override).
- **Architecture:**
  - Add an isolated `demand_control.py` module decoupled from the Modbus
    coordinator, subscribing via `async_track_state_change_event` plus a
    periodic cooldown/staleness check.
  - Reuse `absolute_humidity()` and `dehumidification_possible()` from
    `environment.py`.
  - Send targets through `coordinator.async_set_airflow(...)` so gateway
    locking, transport frame spacing and retries, write confirmation, and
    read-health diagnostics apply automatically (the `max_requests_per_second`
    cap only throttles reads, not writes), while allowing writes across
    multiple rooms to be staggered centrally.
- **Entities and UI (created only when external sensors are configured):**
  - `switch` to enable/disable external demand control.
  - `number` entities for thresholds and min/max airflow (mirroring
    `CONTROL_SETTING_LIMITS` in `const.py`).
  - Diagnostic status `sensor` reporting the active state/reason (`idle`,
    `co2_demand`, `humidity_demand`, `outdoor_too_humid`, `manual_override`,
    `frost_protection`, `sensor_unavailable`) and derived
    `dehumidification_possible` `binary_sensor`.
  - Integration into `meltem-room-card` and the built-in dashboard.

- **Pros:** Seamless UX comparable to retrofitting `-F` / `-FC` hardware;
  full Python unit-test coverage for edge cases; central gateway write
  staggering across units.
- **Cons:** Substantial long-term maintenance surface (config flows, restored
  state, override reconciliation, translations, frontend cards, tests); blurs
  the line between hardware integration and climate automation.

### Option C — Staged approach (recommended)

1. **Stage 1 (low risk):** Prototype and validate the control parameters,
   hysteresis, cooldowns, and override behavior as Blueprints (and optionally
   explore read-only external sensor linking for dashboard room climate and
   `dehumidification_possible` on plain units first).
2. **Stage 2 (if real usage justifies it):** Promote the proven parameter set
   into an opt-in built-in controller (`Option B`), keeping the feature
   completely inactive unless external sensors are configured.

## Open questions before committing to an implementation

- Should `meltem-ha` stay a pure hardware integration (Blueprints only) or
  carry an optional demand-control layer?
- Should external sensor linking also be available on `-F` units (for example
  adding an external CO2 sensor or overriding the duct sensor with a
  better-placed room sensor)?
- Should read-only external sensor coupling (room climate display and
  `dehumidification_possible` on plain units) be kept separate from active
  airflow automation?
- What is the cleanest way to detect manual overrides reliably across
  Home Assistant restarts, write-confirmation windows, and unit time programs
  (`41106` / [ADR-11](../ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save))?
- How should multi-unit summer night cross ventilation coordinate with
  per-room CO2/humidity demand without conflicting writes?
