# Polling, read health, and diagnostics

## Polling and refreshes

The integration polls the gateway; it does not receive pushed updates. The
request-rate setting is a shared cap on individual Modbus read requests across
all configured units. Retries and post-write readbacks count toward it.
Poll-job starts are also spaced at the configured rate, so this is not an
update interval for every entity. It defaults to **4 read requests per second**
and can be set from **0.5 to 10 requests per second** in steps of 0.5. Write
sequences retain their separate hardware timing.

After a read receives no usable response, is interrupted, or loses its
connection, further reads to that unit pause for five seconds. This recovery
pause does not block writes or reads to other units. Polling resumes on its
normal schedule. A single unanswered read does not make the unit unavailable:
its last values stay valid until the failure threshold below is reached. The
pause reduces the chance that a delayed serial response is mistaken for a
current value, but cannot eliminate it.

Each unit's values are refreshed in groups:

| Data group | Normal refresh interval |
| --- | ---: |
| Airflow and operating mode | 10 seconds |
| Status flags (error, frost protection; plus RF communication when enabled) | 60 seconds |
| RF last-seen age, RF signal strength (RSSI), fault status, and value-error status *(when enabled)* | 60 seconds |
| Temperatures and air-quality sensors (humidity, CO2, VOC) | 60 seconds |
| Filter status and days until filter change | 1 hour |
| Firmware version (plus device and fan operating hours when enabled) | 1 hour |
| Humidity and CO2 control settings | 1 hour |

The scheduler staggers jobs across units and processes due jobs sequentially.
At startup, values appear progressively rather than in one snapshot. More
configured units, a lower request-rate cap, or transport retries can delay the
initial scan and later refreshes; the intervals above are targets, not
guaranteed delivery times.

On units with humidity sensors, **Absolute extract air humidity** and
**Absolute supply air humidity** estimate g/m³ from the matching temperature
and relative humidity (disabled by default); stale temperature or humidity data
makes them and **Dehumidification possible** unavailable. The same profiles
also derive optional (disabled-by-default) **Dehumidification possible**,
enabled-by-default **Heat recovery efficiency** (`%`),
and optional (disabled-by-default) **Heat recovery power** (`W`), **Recovered
heat energy** (`kWh`), **Heat loss power** (`W`), and **Lost heat energy**
(`kWh`) without extra Modbus reads. Derived temperature-and-airflow entities
require both the temperature and airflow read groups to be available; the
cumulative `kWh` sensors restore their totals across restarts and skip
integrating across communication outages. When at least one configured unit supports these
estimates, the gateway device also offers optional (disabled-by-default)
**Total heat recovery power** (`W`), **Total heat loss power** (`W`), **Total
recovered heat energy** (`kWh`), and **Total lost heat energy** (`kWh`) across
all capable units.

## Read health and availability

After three consecutive transport failures (timeouts or lost connections),
polling backs off from 5 seconds, doubling up to 60 seconds. A valid gateway
response resumes the normal schedule.

Airflow data is considered stale after 30 seconds without a successful read;
other groups become stale after three times their normal interval. Read-only
sensors and control-threshold numbers become unavailable when their own read
group is stale or has failed three times in a row. Temperatures and the
air-quality sensors have separate read groups, so a unit that refuses its
humidity readings still shows its temperatures. Likewise, if an individual
temperature channel reports no valid reading while at least one other
temperature sensor on the unit reports a valid value, only that missing sensor
shows `unknown` and the remaining temperature readings stay available. Fans,
mode selectors, and
the intensive switch stay available as long as the unit itself answers, so
commands can still be sent. A unit as a whole is marked unavailable after
three consecutive failed read jobs or more than 120 seconds without a
successful unit response.

## Diagnostic entities

Each Meltem unit provides these per-unit diagnostic entities:

| Entity | Key / domain | Meaning | Enabled by default |
| --- | --- | --- | --- |
| Filter change due | `filter_change_due` (`binary_sensor`) | Unit reports its annual filter replacement interval is due | Yes |
| Days until filter change | `days_until_filter_change` (`sensor`) | Remaining runtime days reported by the unit | Yes |
| Filter check recommended | `filter_check_recommended` (`binary_sensor`) | Intermediate DIN 1946-6 / custom filter inspection reminder derived locally from **Days until filter change** with zero extra Modbus traffic | Yes |
| Last filter change | `last_filter_change` (`sensor`, timestamp) | Timestamp of the most recent automatically detected filter reset, persisted locally per unit | No |
| Data health | `data_health` (`binary_sensor`) | Reports stale read groups or recent failed, mismatched, or unconfirmed commands | No |
| Reachable | `connectivity` (`binary_sensor`) | Unit availability based on recent successful unit responses | Yes |
| Last successful update | `last_successful_update` (`sensor`, timestamp) | Latest successful supported read group answered by the unit itself | No |
| Operating hours | `operating_hours` (`sensor`) | Total unit operating hours (`h`) | No |
| Fan operating hours | `fan_motor_hours` (`sensor`) | Separate fan-motor operating hours counter (`h`) | No |
| RF communication status | `rf_comm_status` (`binary_sensor`) | Unit RF communication status flag | No |
| RF last-seen age | `rf_last_seen_age_seconds` (`sensor`) | Gateway-reported seconds since last RF reception | No |
| RF signal strength | `rf_signal_strength` (`sensor`) | Gateway-reported RSSI (provisional `dBm`) | No |
| Device fault | `device_fault` (`binary_sensor`) | Gateway-reported unit fault flag | No |
| Value error | `value_error_status` (`binary_sensor`) | Gateway-reported invalid-value flag | No |
| Modbus slave ID | `modbus_slave_id` (`sensor`) | Configured Modbus address of the unit | No |
| App setup code | `app_setup_code` (`sensor`) | One-shot read of the unit's R-code | No |
| Mold risk | `mold_risk` (`sensor`, `-F`/`-FC`/`O/VOC-AUL`) | Local orientation estimate (`low` / `elevated` / `high`) from extract air and optional surface temperature | No |

**Filter change due**, **Days until filter change**, **Filter check
recommended**, and **Reachable** are enabled diagnostic entities by default.
**Data health** is disabled by default:
the built-in **System** tab (`meltem-system-health-card`) displays live
data-freshness status and command outcomes directly even while the entity is
disabled, and enabling **Data health** on a unit's device page adds it to the
maintenance logbook and lets you trigger automations on it without extra Modbus
traffic. **Filter check recommended** (`filter_check_recommended`,
`binary_sensor`, enabled by default so the built-in filter check automation
trigger and condition work out of the box) derives locally from **Days until
filter change** with zero extra Modbus traffic and exposes `acknowledged`,
`threshold_days`, and `heating_season_hint` as unrecorded attributes. **Last filter change** (`last_filter_change`, timestamp
`sensor`, disabled by default) is persisted locally per unit across restarts
(updated automatically when **Days until filter change** jumps upward by at
least `30` days to at least `200` days, bounded to `<= 400` days, after a
physical filter reset) and exposes `previous_remaining_days`,
`new_remaining_days`, and `history_count` as unrecorded attributes.
**Operating hours**, **RF communication status**, **Modbus slave ID**, and
**Modbus endpoint** (on the gateway) remain disabled by default. **App setup
code** is also disabled by default; enabling it reads the unit's identity once
for that entity load and exposes the R-code printed below the unit's
DataMatrix. This is an app-setup identifier, not the manufacturer's serial
number. It is not polled with room data. Firmware and hardware details are shown
on the device card instead of as separate version sensors.

**Fan operating hours**, **RF last-seen age**, and **RF signal strength** are
also disabled by default. Device operating hours and fan operating hours are
separate counters, both in hours. RF last-seen age reports the gateway's age
value in seconds since the last RF reception, sampled about once a minute; it is
not extrapolated locally. RF signal strength (RSSI) displays a provisional
**dBm** unit: upstream documentation specifies the signed encoding but does not
establish the exact physical unit. See the [hardware observations](dev/MELTEM.md)
for the measured values and raw Modbus register map.

The gateway's RF link status is polled once per minute per unit alongside
status flags so powered-off or out-of-range units are detected even while the
gateway keeps answering from cache: **Data health** warns after **10 minutes**
without a radio frame, and the unit's measurements and controls become
**unavailable** once the gateway reports RF communication loss after **30
minutes** (matching the official Meltem app). Both **RF communication status**
and **RF last-seen age** entities remain disabled by default to avoid
unnecessary recorder writes.

The remaining five disabled-by-default room diagnostic and operating-hour
entities (**RF signal strength**, **Device fault**, **Value error**,
**Operating hours**, and **Fan operating hours**) use separate reads and
read-health groups; an unsupported diagnostic does not invalidate the existing
measurements or controls. **They are polled strictly on demand while enabled in
Home Assistant:** leaving them disabled skips their reads completely (saving 18
requests/min and 12 requests/hr on a 6-unit installation while still reading
device error, frost protection, RF link health, and firmware version normally).
Enabling one triggers a targeted refresh; disabling it stops those reads and
clears its cached value and read health. Because gateway-side RF diagnostics
(**RF communication status**, **RF last-seen age**, **RF signal strength**,
**Device fault**, and **Value error**) are served directly by the gateway, they
stay available during a unit RF outage as long as the gateway keeps returning
fresh reads for them; **Modbus slave ID** and **App setup code** likewise stay
available as static or one-shot diagnostics.

**External control input level**, **External control input switch-on delay**,
and **External control input run-on time** are configurable `number` entities
for the unit's physical external control input. The manufacturer describes this
as a mains-voltage input for a compatible switch, timer, motion detector, or
similar accessory; an active input takes priority over Modbus commands. These
entities read and write the configured parameters, **not** whether the input is
currently active, and they do not switch the input itself.

The entities are disabled by default; enabling one polls only that setting
approximately once per hour, and writing a value normalizes it to the
manufacturer step (`10 %` for the level, `1 min` for delays) and reads back the
stored value. Disabling it stops those reads. The level is shown in percent and
the delays in minutes; values outside the supported ranges are rejected. A
failed or unsupported read does not make the room or other entities
unavailable. A failed read is retried after one minute, then after two, four,
and so on, up to the hourly interval; units occasionally refused these reads
temporarily while their radio link was starting. A cached value expires after
three hours without a successful read. Do not connect an HA GPIO or relay
directly to the unit's mains-voltage input; wiring and compatible accessories
must follow the unit manual and be handled by a qualified installer.

The `-FC` profiles provide extract-air CO2 and the `O/VOC-AUL` profile also
supply-air VOC. Both use ppm and the Home Assistant CO2 or VOC device class,
and are enabled by default on the profiles that carry the sensor. The
`O/VOC-AUL` profile additionally offers **Supply air CO₂** and **Extract air
VOC**. Only the Meltem app documentation lists these two sensors, and no unit
has yet reported a value for them, so both sensors are disabled by default and
never raise a repair issue. They come from the same request as the other
air-quality values and add no Modbus reads. Unset or out-of-range values are
reported as unknown.

**Device fault** and **Value error** are disabled by default. An unknown
reading clears the previous binary state instead of retaining a healthy value.
**Device fault** is distinct from the existing **Device error** sensor; it is
not specifically labelled as a fan failure. The Meltem app calls it "Device
Fault" and advises restarting the unit and contacting Meltem if either fault
flag is active. **Value error** indicates one or more invalid values, not which
sensor failed. These meanings have not been independently confirmed by inducing
faults on Meltem hardware (see [hardware observations](dev/MELTEM.md) for raw
register details).

Each unit also provides **Reachable**, enabled by default, and an optional
**Last successful update** timestamp. These diagnostics remain visible during
an outage and refresh locally every 10 seconds without extra Modbus requests.
**Reachable** is unknown before the first read attempt, then follows the unit
availability rules above. **Last successful update** is the latest successful
supported read group answered by that unit itself (excluding gateway-local RF
diagnostics), not the time another unit was polled. It stays at the last
successful time during an outage; it does not promise that every group is
current.

**Data health** stays available even when a unit or individual read group is
unavailable. It turns on when a read group is stale (three consecutive failed
read jobs or its stale interval has elapsed), when the unit refused a required
group it has never delivered (for example a mode status the unit does not
support; unsupported optional RF and fan-hour diagnostics do not trigger it), or
while a recent command has failed, mismatched, or remained unconfirmed (pending
commands become unconfirmed after 30 seconds, and unhealthy command outcomes
flag **Data health** for 10 minutes). Its attributes show details per group and
for recent commands and are excluded from the recorder. It checks locally every
10 seconds, without extra Modbus requests, so stale readings, confirmation
deadlines, and expired command warnings are reflected even while polling is
paused, while routine healthy polls that only advance timestamps do not emit
redundant state changes. Before any unit state is known, it reports unknown
rather than unavailable.

An interrupted command may already have reached the unit. It is marked
unconfirmed, and direction or operating-mode changes that depend on the old
airflow are refused until a fresh mode read is available. A unit whose mode
status cannot be read reports its measured airflow instead, so for such a unit
the next successful airflow read ends the refusal.

### Diagnostics download privacy

The diagnostics download, System Health, and **Data health** error attributes
redact the configured serial port or network host (including IPv6 forms,
link-local scoped IPv6 zone IDs, and resolved IPv4/IPv6 socket endpoints in
transport error messages) and R-codes, including R-codes in legacy unit
previews and error messages; the diagnostics download also redacts
`surface_temperature_entities` in `entry.options` so external room sensor
entity IDs are never exported. Raw user pairing input strings, gateway MAC
addresses, and gateway cloud credentials (permanently blocked from all Modbus
reads and writes) are never exported in logs, dashboard data, or
diagnostics downloads. This does not change the saved configuration, device
registry, or optional app setup code entity. Review any download before sharing
it because other contextual data, such as unit names, may still be present.

The download lists every unit under `entry.units` with its stored address,
profile, and identity. Under `coordinator`, `next_poll_delay_seconds` is the
time the scheduler waits after its current tick, `poll_scheduled` shows that
the next tick is planned, and `write_confirmations` lists recent command
outcomes per unit. It also includes cached hardware and commissioning
diagnostics from memory so diagnostics downloads complete immediately without
extra Modbus traffic:

- `coordinator.gateway_identity`: cached read-only gateway identity
  (`model_id`, `product_id`, `sw_version`, `hw_version`, `sw_build_date`, and
  `oem_number`), omitting raw MAC addresses.
- `coordinator.gateway_clock`: cached gateway clock and timezone fields
  (`utc_timestamp`, `local_timestamp`, `uptime_seconds`, `dst_type`,
  `tz_offset_minutes`) together with a live timezone/drift `evaluation`
  (`state`: `synced` / `no_ntp` / `tz_mismatch` / `clock_drift`,
  `drift_seconds`, `expected_dst_type`, `expected_tz_offset_minutes`,
  `observed_offset_minutes`, `dst_rule_supported`).
- `coordinator.unit_diagnostics`: per-unit cached `software_build_date` and
  read-only `available_internal_sensors` (formatted as
  `{raw, bitmask, set_bits}` and populated lazily in the background during idle
  bus intervals so diagnostics downloads add no extra Modbus traffic).

Each room state also includes the last raw mode-status values before mode
decoding, without adding extra reads during polling (see
[hardware observations](dev/MELTEM.md) for the underlying register map). Their `fresh` flag distinguishes a
current successful mode read from retained older values; the accompanying
flow-control read health records its last successful time. Generating the
download itself also performs one live gateway unit-list scan for
`coordinator.gateway_units` (bounded by a 10-second timeout, and skipped
cleanly if the entry is unloading or Home Assistant is shutting down); if the
scan fails or times out, the error is recorded under
`coordinator.gateway_probe_error` and the download still completes. If a
per-unit self-test has been run since the last reload, its latest results are
also included under `coordinator.self_test`. Under
`coordinator.building_physics`, the download includes a compact summary of the
DIN 1946-6 configuration (living area, insulation level, planner targets,
`room_volume_count`, `surface_sensor_count`, whether an external outdoor
temperature sensor is configured, and any active under-ventilation tracking
state) without raw room names, entity IDs, or secrets
(`surface_temperature_entities` and `outdoor_temperature_entity` are redacted
in `entry.options`). Under `coordinator.filter_maintenance`, the download
includes a per-unit automatic filter lifecycle summary (`last_observed_days`,
`check_acknowledged_at`, `history_count`, and `last_changed_at`).

### Reporting a problem

Home Assistant administrators can click **Report a problem** in the System
Health card (`meltem-system-health-card`) to expand an on-demand preview of the
anonymized diagnostics (with **Copy diagnostics** and **Open on GitHub**
actions) without triggering any Modbus requests or sending data until you
choose to open GitHub. The preview prefills only compact, redacted diagnostic
metadata:

- Integration and Home Assistant versions, installation type, connection type,
  and configured request-rate cap
- Anonymized unit list (`Unit 1`, `Unit 2`, ...) with model profiles, firmware
  versions, and online/health status
- Gateway link quality, active repair issue types, recent read or write issues,
  and — when available — a compact summary of the latest per-unit self-test

Hosts, ports, serial device paths, app setup codes (R-codes), custom room or
unit names, gateway MAC addresses, and gateway credentials are strictly omitted
and scrubbed from error snippets, and the encoded URL is capped at 4096
characters. Review the prefilled report before submitting and attach the full
Diagnostics download (**Settings** → **Devices & services** → **Meltem Modbus**
→ **Download diagnostics**) whenever detailed diagnostic or timing context is
helpful.

### Per-unit self-test

The opt-in per-unit self-test checks whether one unit or all configured units
respond to airflow commands and reach their target flow within tolerance.
Administrators can start or cancel it from the **Unit self-test** panel in the
System Health card, or run it via the
[`meltem_ventilation.run_self_test`](./CONTROLS.md#meltem_ventilationrun_self_test)
service action. During the brief startup phase right after a Home Assistant
restart or integration reload, **System & Modbus Status** shows an initializing
state and temporarily disables the self-test start button until initial startup
readings finish so test results stay reliable.

Each selected unit is tested sequentially over the shared gateway link:

1. **Preflight check:** performs a live airflow and status read and captures
   the unit's current preset, sensor mode, off state, or manual airflow. Units
   that are unavailable, in frost protection, reporting a device error or fault,
   running intensive ventilation, or in an unknown/non-restorable state are
   skipped without writing.
2. **Stepped airflow test:** writes balanced targets of `20`, `50`, and
   `80 m³/h` (`low`, `medium`, and `high` steps — valid on both `M-WRG-S` and
   `M-WRG-II` and independent of customized app quick-mode presets). After an
   initial 5-second settle pause, the test polls airflow and status every
   5 seconds for up to 45 seconds per step until both measured supply and
   extract airflows settle within tolerance (`±5 m³/h` = pass, `±12 m³/h` =
   warning; larger deviations or missing readings fail). If the unit has not
   yet responded halfway through a step, the test automatically resends that
   step's airflow command once to recover from a dropped radio frame.
3. **Safety aborts & guaranteed restoration:** if frost protection, a unit
   fault, unavailability, or a read/write error occurs mid-test — or if you
   cancel the run — the test stops cooperatively between Modbus requests and
   always restores the unit's pre-test preset, sensor mode, off state, or
   manual airflow in its cleanup path.

Live progress and per-step verdicts appear in the System Health card, the
latest run is included in the diagnostics download under
`coordinator.self_test` (and returned by `meltem_ventilation.run_self_test`
when called with a response), and an anonymized summary is automatically
included in the **Report a problem** link.

### Repair notices

Home Assistant shows these notices under **Settings** → **System** → **Repairs**. A notice
you ignore stays ignored across reloads of the integration. Notices that no
longer apply, for example after a profile change, disappear with the next
reload or check.

- **Unconfigured Meltem M-WRG units on gateway**: about five minutes after
  startup and then hourly, the integration reads the unit list from the gateway
  (two small requests). Units paired in the Meltem app that are not yet set up
  in Home Assistant raise an interactive repair notice. Open the repair notice
  to probe the new units and assign their profiles in one step (or use **Add
  unit** / **Rescan gateway units** on the integration page). The notice
  disappears once every reported unit is set up. A check the gateway does not
  answer keeps the notice as it is and is retried after one minute, doubling up
  to the hourly interval.
- **Sensors of a unit are not reported**: the selected profile includes a
  humidity, extract-air CO2, or supply-air VOC sensor, but the unit reports
  that it has no reading for about three minutes in a row. Multiple missing
  sensors on the same unit are grouped into one repair notice. Each missing
  sensor shows unknown meanwhile instead of its last value. Open the repair
  notice (or **Change profile** on the unit) to choose the profile matching the
  type plate; if the profile is already correct, close the dialog and ignore
  the notice (the sensor may be faulty). The notice disappears once the affected
  sensors report real values again.

### Gateway diagnostics

The gateway device provides these overview and diagnostic entities:

| Entity | Meaning | Enabled by default |
| --- | --- | --- |
| Modbus connection | The gateway replied within the last 30 seconds | Yes |
| Modbus endpoint | Configured serial path or normalized network endpoint URI | No |
| Last Modbus response | Time of the most recent valid Modbus response | No |
| Connected device count | Number of devices registered with the gateway | No |
| RF messages sent this hour | Gateway RF messages sent during the current hour | No |
| RF messages sent previous hour | Gateway RF messages sent during the previous hour | No |
| RF load this hour | Gateway-reported current-hour RF load in percent | No |
| RF load previous hour | Gateway-reported previous-hour RF load in percent | No |
| Total supply air flow | Sum of measured supply airflow in m³/h | Yes |
| Total extract air flow | Sum of measured extract airflow in m³/h | Yes |
| Total airflow balance | Total supply minus total extract airflow in m³/h | Yes |
| DIN 1946-6 nominal ventilation coverage | Whole-home airflow coverage as a percentage of the configured DIN 1946-6 nominal target, plus whole-house air change rate when all room volumes are configured (unknown until configured) | No |
| Total heat recovery power | Sum of estimated heat recovery power in W across capable units (present when at least one `-F`, `-FC`, or `O/VOC-AUL` unit is configured) | No |
| Total recovered heat energy | Cumulative total recovered heat energy in kWh across capable units (present when at least one `-F`, `-FC`, or `O/VOC-AUL` unit is configured) | No |
| Total heat loss power | Sum of estimated ventilation heat loss power in W across capable units (present when at least one `-F`, `-FC`, or `O/VOC-AUL` unit is configured) | No |
| Total lost heat energy | Cumulative total ventilation heat loss energy in kWh across capable units (present when at least one `-F`, `-FC`, or `O/VOC-AUL` unit is configured) | No |
| Mean response time | Mean successful request duration in milliseconds over the last 5 minutes | No |
| Successful Modbus requests (5 min) | Successful attempts as a percentage of all attempts over the last 5 minutes | No |
| Uptime | Gateway uptime, in days | No |
| UTC clock | Gateway UTC time as a timestamp | No |
| Clock status | Gateway clock and timezone health (`synced`, `no_ntp`, `tz_mismatch`, or `clock_drift`), derived from cached gateway clock evaluation with zero extra Modbus traffic | No |
| Modbus request attempts | Persisted cumulative count of Modbus request attempts | No |
| Failed Modbus requests | Persisted cumulative count of failed Modbus request attempts | No |
| Modbus link recycles | Persisted cumulative count of forced Modbus link recycles | No |
| Failed read groups | Persisted cumulative count of failed room read groups | No |
| Write command issues | Persisted cumulative count of failed, mismatched, or unconfirmed commands | No |
| Reset diagnostic counters | Reset the persisted cumulative communication counters and start a new period (admin-only) | No |
| Soft-reboot gateway | Non-destructive `~3 s` soft-reboot of `M-WRG-GW` (`button.<gateway>_soft_reboot`, configuration entity, admin-only; preserves all pairings and settings) | No |

Except for the connected-device count, RF statistics, uptime, and UTC clock reads described
below, these entities use existing runtime data and do not send additional
Modbus requests or discover units. Runtime diagnostics refresh locally every
10 seconds as well as on coordinator updates, including during polling backoff
(the cumulative counters refresh locally once a minute and on reset). Most
runtime diagnostics remain visible when communication fails; the separately read
count, RF statistics, uptime, and UTC clock become unavailable when stale, and
**Total recovered heat energy** and **Total lost heat energy** become
unavailable when no capable unit has available temperature and airflow data or
when the latest coordinator update failed.

**Modbus connection** detects recent gateway responses, not whether every unit behind
it is reachable. On an empty gateway with `0` configured units, a lightweight
`20 s` liveness heartbeat (paused during active pairing) keeps **Modbus
connection** steadily `on` while no room polls are scheduled. A valid
Modbus error response also proves that the link answered. Behind a separate
Modbus TCP/MBAP bridge, the bridge itself usually sends a gateway target or
path error response when it cannot reach the gateway (see
[hardware observations](dev/MELTEM.md) for raw Modbus exception details), so
**Modbus connection** can stay on while all units are unavailable. Before the first response, this entity
and **Last Modbus response** are unknown. Once a response has been received,
**Modbus connection** turns off after more than 30 seconds without another
response, with up to 10 seconds of local refresh delay.

**Last Modbus response** records the Home Assistant host's UTC time when any
valid read or write response arrives, including Modbus error replies. It stays
unchanged through timeouts and outages, and resets to unknown on integration
reload until another reply arrives. This is not the gateway's own **UTC clock**.
Home Assistant displays the timestamp in the user's time zone.

Current consecutive timeout counts remain available in the diagnostics
download, while lifetime communication and link-recycle totals are exposed
through the optional cumulative counter entities below. Per-unit device-error
and filter-change entities remain unchanged.

### Airflow totals

The three gateway airflow aggregates expose `complete` and `unknown_units` (and
**Total heat recovery power** and **Total heat loss power** use the same
attributes across capable `-F`, `-FC`, and `O/VOC-AUL` units). A missing,
unavailable, or stale required value makes the total unknown, not zero or a
partial sum. A known zero airflow is included. Only `unknown_units` is excluded
from the recorder.

The totals use only configured units and their supported, available read
groups; they do not discover other gateway nodes. They combine the most recent
usable measured readings, not fan targets or optimistic writes, and are not
a simultaneous measurement of every unit. **Airflow balance** on each unit
(disabled by default; enable it on the unit's device page if needed) is
measured supply minus extract airflow in m³/h: positive means more supply,
negative means more extract. Both directions must be known and the flow group
must be available. This is an ordinary measurement, not a command or diagnostic.
The gateway **Total airflow balance** is calculated from its two complete airflow
totals using the same sign convention; positive means net supply airflow.

### Communication quality

The rolling five-minute window counts actual Modbus request attempts, including
retries and writes. A timed-out write followed by a successful retry counts as
one failed and one successful attempt. An unanswered read pauses further reads
of that unit for five seconds; the next scheduled job then retries. A valid
Modbus error reply proves gateway connectivity but counts as a failed operation.
Cancellation and attempts refused because the client is closed are excluded.

A room becomes unavailable only after three consecutive failed read jobs or
more than 120 seconds without a unit answer, not after a single unanswered
read. Home Assistant
automatically retries a failed initial gateway setup. The five-second pause is
not a guarantee that delayed replies have been discarded; other integrations
sharing the connection are not blocked by this policy.

The mean response time uses successful attempts only and excludes waiting for
the gateway lock, read-rate limit, and retry delays. Both sensors expose
`sample_count` and `window_seconds` (both excluded from the recorder). With no
samples the success rate is unknown; with no successful samples the mean
response time is unknown. Samples expire even without further traffic. The
window resets on integration reload and is bounded to 10,000 attempts.

### Connected device count

**Connected device count** reads the gateway's paired-device count about every
60 seconds while enabled. It counts devices registered with the gateway,
including ones not configured in Home Assistant. It is not an instantaneous
count of reachable RF devices and does not indicate individual room health.
Zero is a valid count.

The sensor is disabled by default — the built-in **System** tab already shows
live configured and online unit counts directly. Enabling **Connected device
count** on the gateway device page starts polling every 60 seconds; its reads
share the gateway lock and
read-rate limit; scheduling, retries, or backoff may delay them. Disabling the
entity stops the reads. A failed read preserves the last count until it becomes
unavailable after more than 180 seconds without a successful read. A count-read
failure does not make room entities unavailable.

### Gateway RF statistics

Enabling any of the four RF statistics entities adds one shared gateway
RF-statistics read about every 60 seconds. Disabling the last enabled entity
stops these reads. The read shares the gateway lock and request-rate cap and
cannot make room entities unavailable. A read failure preserves the previous
observation until it expires after more than 180 seconds without a successful
RF statistics read.

The sent-message counts are hourly buckets, not lifetime counters or counts of
Home Assistant Modbus requests. Both use `measurement`, not `total_increasing`;
the previous-hour bucket can fall as well as rise. The exact bucket-rollover
timing has not been isolated on Meltem hardware.

RF load values are displayed directly as percentages with two decimal places so
small loads stay visible. Non-finite or out-of-range percentages become
unavailable without invalidating the counters or the other load value. The
physical percentage calibration has not been independently verified for this
Meltem gateway. Additional temperature and mode reads correlated with more RF
traffic in the live tests, whereas repeated airflow-only reads did not reliably
do so. These values do not prove that every room measurement is fresh; see the
[hardware observations](dev/MELTEM.md).

### Gateway uptime

Enabling **Uptime** adds one gateway uptime read about every 60 seconds and
displays the gateway's uptime in days with one decimal place. The read shares
the gateway lock and read-rate limit; scheduling, retries, or backoff may delay
it. Disabling the entity stops these reads, and an uptime failure does not make
room data unavailable. After more than 180 seconds without a successful uptime
read the sensor becomes unavailable.

The sensor reports the gateway's uptime value without local extrapolation. It
is deliberately disabled by default and uses a measurement state class, not
`total_increasing`.

### Gateway UTC clock

Enabling **UTC clock** adds one gateway clock read about every 60 seconds,
exposed as a normal Home Assistant timestamp (see
[hardware observations](dev/MELTEM.md) for the raw register map). Home
Assistant displays it in the user's time zone; no separate gateway local-time
sensor is created. It reports the sampled gateway time, not the computer's
current time, and does not advance locally between reads.

The clock is disabled by default, shares the gateway lock and read-rate limit,
and is independent of uptime and room polling. Disabling the entity stops its
reads. A failed read preserves the last observation until it becomes unavailable
after more than 180 seconds without a successful clock read. It cannot make
room entities unavailable. Unset or unknown gateway timestamps are rejected and
reported as `unknown`.

The gateway also provides a disabled-by-default **Clock status** enum diagnostic
sensor (`gateway_clock_status`) reporting `synced`, `no_ntp`, `tz_mismatch`, or
`clock_drift`. It derives from the cached gateway clock evaluation without
adding periodic Modbus reads, making it convenient for automations that alert
when the gateway loses NTP time or needs a timezone sync.

### Cumulative communication counters

Five disabled-by-default gateway diagnostic sensors expose cumulative Modbus
request attempts, failed attempts, link recycles, failed read groups, and write
command issues. They use `total_increasing` and do not cause additional Modbus
requests. Their state is refreshed locally once a minute; detailed breakdowns
are available as attributes and in the diagnostics download, even if the
entities remain disabled.

**Modbus request attempts** counts each request that reaches the transport,
including retries, config-entry setup validation, writes, and runtime
discovery probes. Config-flow scans before an entry is created are not
included. **Failed Modbus requests** counts failed attempts, not failed reads;
its attributes split failures into no-answer errors, valid Modbus exception
responses, and other errors. A retry that succeeds therefore still leaves one
failed attempt in the counter. A valid gateway target/path exception is a
Modbus response, not a timeout.

**Failed read groups** counts each room/read-group outcome that remains failed
after the transport retry policy. If one group fails while another group in the
same scheduled job succeeds, only the failed group is counted. **Write command
issues** counts a command once if it fails to send, has a mismatching readback,
or remains unconfirmed; later status changes for the same command do not count
it again. Attributes identify affected rooms, groups, issue types, and command
keys. A data group skipped during its backoff (such as after a temporary unit-busy
acknowledgement or a refused optional or mode group; see
[hardware observations](dev/MELTEM.md) for raw Modbus exception details) keeps
its previous read health and does not add another failed-group count until the
next actual read attempt.

Counters are stored per config entry and include `period_started_at`. They are
saved periodically and flushed when the entry unloads or Home Assistant stops.
A hard power loss can lose changes since the latest save. Enabling and pressing
the gateway's **Reset diagnostic counters** button (or removing and re-adding
the config entry) clears the counters and starts a new counter period. **Modbus
link recycles** counts forced connection disconnects after at least three
consecutive timeouts or protocol errors (no-answer errors) and at least ten
seconds for USB serial (twenty seconds for network connections) without any
valid link response; it does not mean the physical gateway rebooted.

## Troubleshooting

| Symptom | Likely cause | Action |
| --- | --- | --- |
| Gateway reports `0` units during setup or rescan | Brand-new/empty gateway, or units not yet paired | Complete the Day-1 empty-gateway setup and pair units locally via **Settings → Advanced & gateway → Pair first unit** or **Add unit → Pair new ventilation unit**; if the gateway itself does not answer, verify power, a data-capable USB cable, or TCP bridge settings (`5020` for RTU over TCP, `502` for MBAP). |
| Gateway clock shows `No NTP`, `Timezone mismatch`, or `Clock drift` | Gateway lacks Ethernet/LAN NTP access (the gateway UTC clock is read-only over USB Modbus) or its timezone/DST settings do not match Home Assistant | Click **Sync timezone** under **Settings → Advanced & gateway** (or call `meltem_ventilation.sync_gateway_time_settings`) for timezone/DST mismatches; for `No NTP` or `Clock drift` on air-gapped LANs, provide a local NTP server (e.g. via router DHCP Option 42). |
| Entities populate gradually over 60–90 s after startup | Normal staggered polling under the shared request-rate cap (`4 req/s` default) protecting the 868.3 MHz radio bus | Wait for initial groups (airflow → status → temperatures → filter/settings) to complete; avoid raising `max_requests_per_second` if retries or timeouts appear. |
| A single unit is unavailable / **Reachable** is `off` | Unit powered off, RF link dropout, or `>= 3` failed read jobs / `> 120 s` without a unit reply | Check unit power and radio range, inspect the unit's read-group details in the **System** tab (or enable **Data health** on the unit's device page to inspect its attributes), and check **Last read error per unit** in System Information; see [A single unit is unavailable](#a-single-unit-is-unavailable). |
| **Modbus connection** stays `on` while all units are unavailable | Separate Modbus TCP (MBAP) bridge answers with gateway target or path error responses while the gateway or RF bus is unreachable | Check the bridge-to-gateway serial link and set the bridge timeout to ~1 s; see [Modbus TCP through a separate bridge](#modbus-tcp-through-a-separate-bridge). |
| Setup reports port already in use or requests time out slowly | Another integration uses the same serial/TCP endpoint with different parameters or a longer timeout | Align link settings (`19200 8E1` for USB; `115200 8N1` for `rtuovertcp`) or isolate the port; see [Serial port shared with another integration](#serial-port-shared-with-another-integration). |
| **Data health** is `on` or command shows `mismatch`, `unconfirmed`, or `unverifiable` | Read group stale (`>= 3` failures or past stale window), command readback did not match, or an intensive override / physical 230 V input took precedence | Expand the unit in `meltem-system-health-card` (or enable `binary_sensor.<unit>_data_health` on the unit device page to inspect its attributes) to see the exact failing group or write outcome; cancel intensive or wait for the next fresh mode read. |
| Unit airflow does not follow target or measured flow diverges | Active physical 230 V external input, frost protection, intensive override, clogged filter, or fan/sensor fault | Run [Per-unit self-test](#per-unit-self-test) (`20 → 50 → 80 m³/h`) from the **System** tab or `meltem_ventilation.run_self_test` to verify measured flow tracking across all three steps. |
| Cross-ventilation refuses to start or a room toggle is locked | One or more participating units report active **Frost protection** or are offline/unavailable | Wait for frost protection to clear or remove the affected/offline unit from the cross-ventilation group before starting. |
| Repair notice for unconfigured units or missing profile sensors | Newly paired unit on the gateway, or selected profile includes a humidity/CO₂/VOC sensor the unit did not report for 3 consecutive reads | Open **Settings → System → Repairs** to add the unit or fix the profile against the unit's type plate; see [Repair notices](#repair-notices). |
| Sensor-curve edits, counter reset, self-test, or **Mark checked** fail with `Unauthorized` or are hidden | Signed-in Home Assistant user is not an administrator | Sign in as a Home Assistant administrator for configuration and maintenance actions (everyday airflow controls and automations remain available to non-admin users; see [SECURITY.md](../SECURITY.md)). |
| Optional entities (persistent unit settings, humidity/CO₂ curve controls, **Airflow balance**, **Dehumidification possible**, **Data health**, **Connected device count**, RF, operating hours, thermal energy, dew point, mold risk, air change rate, DIN 1946-6 coverage) are missing or `unknown` | Entities are disabled by default to keep device pages lean and protect bus traffic and the recorder, or room volumes / DIN 1946-6 options are not yet configured | Enable the desired entities on the unit or gateway device page (persistent unit settings, sensor curves, and unit health are also available directly in the built-in **Meltem** dashboard); for air change rate and DIN 1946-6 coverage, also fill in **Configure → Building physics & ventilation concept**. |
| High recorder / database write volume | High-churn optional diagnostics (`last_successful_update`, `last_modbus_response`, `rf_last_seen_age`, `uptime`, `utc_clock`) were enabled | Disable unused high-churn diagnostics or apply the [Recommended `recorder:` exclusions](#recommended-recorder-exclusions). |

In the **System** tab (`meltem-system-health-card`), connection and unit read
failures are summarized as clear, localized English or German status messages
instead of raw protocol errors. Administrators can expand **Technical
details** to inspect the underlying redacted error message when troubleshooting.
When all read groups of a unit are stale at the same time (for example during a
gateway disconnect), the per-group list collapses into a single summary line
that can still be expanded to inspect individual groups.

## A single unit is unavailable

After 120 seconds without a successful read, airflow polling for that unit is
spaced to 60 seconds to reduce its load on the shared link; other units
continue to be polled. The unit becomes available automatically after a
successful read. Check its power supply and radio link to the gateway. The
unit's read-group details in the **System** tab (or the optional **Data
health** entity's attributes once enabled on the unit's device page) and the
diagnostics download show which reads failed.
Home Assistant's system information page lists the last read error of each
unit with its time under **Last read error per unit**; the diagnostics
download has the same under `last_room_errors`. Both keep the error of a unit
that has recovered since, so check the time.

## Serial port shared with another integration

The serial link is handled by Home Assistant's Modbus integration, so other
integrations can use the same port. They must use the same link settings;
otherwise setup reports that the port is already in use. For USB these are
19200 baud, 8E1. An RTU-over-TCP endpoint is opened as a `socket://` link with
115200 baud, 8N1; Home Assistant's own Modbus integration uses the same
settings for an `rtuovertcp` hub, while the gateway's serial settings apply on
the bridge side. A Modbus TCP/MBAP endpoint uses normal TCP framing and does
not set serial parameters on the Home Assistant side.
The longest timeout any of them asks for applies to all requests on that
endpoint, so a long timeout elsewhere slows down this integration when a unit
does not answer. The integration requests 0.8 seconds for USB and 5 seconds
for either network connection type. The network timeout covers both connection
establishment and Modbus responses.

When reconfiguring a loaded network connection, the integration disconnects
the current shared link while it checks the replacement. Other integrations
using that link can be interrupted and will reconnect on their next request.
If another integration reconnects during the check, a bridge that accepts only
one client may still reject the replacement connection.

## Modbus TCP through a separate bridge

A separate MBAP-to-RTU bridge has its own response timeout for the gateway.
Set it to about 1 second: longer than the 0.8 seconds the integration allows
the gateway over USB, and well below the integration's 5-second network
timeout, so that the bridge's error response arrives before the integration
gives up on the request. Because the bridge itself sends these gateway target or path error
responses (see [hardware observations](dev/MELTEM.md) for raw Modbus exception
details), **Modbus connection** can stay on while units
behind it are unavailable; see [Gateway diagnostics](#gateway-diagnostics).

## Recorder and database footprint

Although the integration polls airflow every 10 seconds and temperatures every
60 seconds, Home Assistant only writes a recorder row when an entity's state or
attributes actually change.

### Measured 6-unit baseline

For a typical 6-unit residential setup (**2× M-WRG-II**, **2× M-WRG-II (-F)**,
**2× M-WRG-II (-FC)** plus the gateway device):

| Scope | Enabled by default | Disabled by default | Total |
| --- | ---: | ---: | ---: |
| `M-WRG-S` (plain) | 15 | 39 | 54 |
| `M-WRG-II` (plain) | 15 | 44 | 59 |
| `M-WRG-S (-F)` | 21 | 54 | 75 |
| `M-WRG-II (-F)` | 21 | 59 | 80 |
| `M-WRG-S (-FC)` | 22 | 57 | 79 |
| `M-WRG-II (-FC)` | 22 | 62 | 84 |
| `M-WRG-II (O/VOC-AUL)` | 23 | 68 | 91 |
| Gateway (with humidity-capable units) | 4 | 23 | 27 |
| **6-unit reference setup (total)** | **120** | **353** | **473** |

In steady state (healthy polling with unchanged physical readings), the default
entity set produces **0 recorder state rows per day**. On a realistic active
heating day with diurnal temperature, humidity, and CO2 drift, shower/cooking
peaks, sensor-controlled airflow modulation, and a daily boost:

| Entity group | Estimated state rows / day | Share |
| --- | ---: | ---: |
| Temperatures (6 units, 18 sensors) | ~2,050 | ~42 % |
| Heat recovery efficiency (4 units) | ~830 | ~17 % |
| Humidity and CO2 (4 units) | ~670 | ~14 % |
| Room airflow sensors (6 units) | ~440 | ~9 % |
| Directional fans (6 units, 12 fans) | ~440 | ~9 % |
| Gateway airflow aggregates (3 sensors) | ~420 | ~9 % |
| Filter countdown, status flags, and controls | ~10 | < 1 % |
| Connectivity (healthy day) | 0 | 0 % |
| **Total (active day, default entities)** | **~4,860** | **100 %** |

Using Home Assistant's typical SQLite overhead (~120–180 bytes per `states` row
including indexes and shared `state_attributes`), this corresponds to roughly
**0.6–0.9 MB/day**, or **6–9 MB** across Home Assistant's default 10-day purge
window.

Enabling optional high-churn entities increases writes proportionally:

- **Last successful update** (`last_successful_update`) and **Last Modbus
  response** (`gateway_last_answer`) update on every poll (~13,000 rows/day per
  unit or ~78,000/day on the gateway).
- **Mean response time** (`gateway_response_time`) and **Successful Modbus
  requests (5 min)** (`gateway_success_rate`) refresh on rolling-window changes.
- **Heat recovery energy** / **Heat loss energy** (per-unit and gateway)
  integrate power continuously during heating periods.
- **Uptime** (`gateway_uptime`), **UTC clock** (`gateway_utc_clock`), and **RF
  last-seen age** (`rf_last_seen_age_seconds`) advance every 60 seconds
  (~1,440 rows/day each).

### Automatic recorder optimizations

The integration minimizes recorder growth out of the box:

- **Disabled-by-default configuration, derived, and diagnostic entities**: 353
  of 473 entities on the 6-unit reference setup stay disabled unless you
  explicitly enable them (all settings and system-health details remain
  accessible directly in the built-in **Meltem** dashboard).
- **Attribute exclusions (`_unrecorded_attributes`)**: volatile and UI-helper
  attributes stay available live in Home Assistant without bloating the
  `state_attributes` table — including per-group read health and `writes` on
  **Data health**, `opposite_airflow` / `level_source` / write-fallback flags
  on directional `fan` entities, `unknown_units` on gateway aggregates,
  `sample_count` / `window_seconds` on rolling transport diagnostics, and
  per-category breakdowns on cumulative gateway counters.
- **Change-gated diagnostic updates**: **Data health** skips state writes when
  only healthy poll timestamps advance, **Mold risk** and **DIN 1946-6 nominal
  ventilation coverage** skip writes when only volatile breakdown values or
  elapsed timer intervals advance, and cumulative gateway counters only write
  when a counter value or reset timestamp changes.
- **Long-term statistics (`state_class`)**: continuous measurements use
  `measurement`, monotonic counters and cumulative energy sensors use
  `total_increasing`, and timestamps/identifiers omit `state_class`, so
  Home Assistant compacts hourly statistics cleanly while purging raw states
  after 10 days.

### Recommended `recorder:` exclusions

For SD-card or minimal-database installations, you can add an exclusion block
to `configuration.yaml` (adjust the entity globs if you renamed devices or
created entity IDs in another language).

**Conservative (keeps all climate, air-quality, airflow, and Climate History
card data intact):** excludes diagnostic entities and any optional sensors you
may have enabled (`data_health` and the sensors below it are already disabled
by default, so keeping these globs protects you if you enable them later):

```yaml
recorder:
  exclude:
    entity_globs:
      - binary_sensor.meltem_*_data_health
      - binary_sensor.meltem_*_reachable
      - binary_sensor.meltem_*_modbus_connection
      - sensor.meltem_*_last_successful_update
      - sensor.meltem_*_last_modbus_response
      - sensor.meltem_*_mean_response_time
      - sensor.meltem_*_successful_modbus_requests*
      - sensor.meltem_*_rf_last_seen_age
      - sensor.meltem_*_rf_signal_strength
      - sensor.meltem_*_uptime
      - sensor.meltem_*_utc_clock
```

**Aggressive (smallest footprint):** also excludes airflow, fan, balance,
efficiency, and gateway aggregate history. Note that excluding airflow or heat
recovery efficiency removes those series from Home Assistant history graphs and
from the integration's **Climate History** card (live values in room and house
cards continue to work normally):

```yaml
recorder:
  exclude:
    entity_globs:
      - binary_sensor.meltem_*_data_health
      - binary_sensor.meltem_*_reachable
      - binary_sensor.meltem_*_modbus_connection
      - fan.meltem_*
      - sensor.meltem_*_airflow_balance
      - sensor.meltem_*_extract_air_flow
      - sensor.meltem_*_supply_air_flow
      - sensor.meltem_*_total_airflow_balance
      - sensor.meltem_*_total_extract_air_flow
      - sensor.meltem_*_total_supply_air_flow
      - sensor.meltem_*_heat_recovery_efficiency
```

## Logs

In Home Assistant:

1. Open **Settings**.
2. Open **System**.
3. Open **Logs**.

With the `Terminal & SSH` add-on:

```bash
ha core logs | grep meltem_ventilation
```

The Modbus link itself is handled by Home Assistant's Modbus integration. To
see its traffic, enable debug logging in `configuration.yaml`:

```yaml
logger:
  logs:
    custom_components.meltem_ventilation: debug
    modbus_connection: debug
    tmodbus: debug
```
