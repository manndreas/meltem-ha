# Developer Notes

This document captures the implementation details of the `Meltem M-WRG`
Home Assistant integration and the decisions behind them.

Related documents:

- [ADRS.md](ADRS.md): durable architectural decision records (core Modbus/HA
  invariants, Material 3 UI, dashboard IA, and cross-repo sharing boundaries)
- [plans/README.md](plans/README.md): active multi-slice implementation plans
  and Remove-on-Ship lifecycle
- `docs/dev/reference/`: manufacturer reference extracted from the original Meltem
  documents
- `docs/dev/MELTEM.md`: observed register behaviour, gateway quirks, and traced
  app writes
- `docs/dev/HARDWARE_BACKLOG.md`: review findings that need a live gateway before
  they can be decided
- `docs/dev/LIVE_GATEWAY_TESTS.md`: how to measure them
- `docs/dev/MOCK_GATEWAY.md`: how to run software-only RTU-over-TCP and simulated
  Modbus TCP/MBAP smoke tests
- `docs/dev/APK_ANALYSIS.md`: static Android app and cloud-protocol reference
- `docs/dev/UI_STYLE_GUIDE.md`: Home Assistant–first visual, accessibility, and
  Modbus-safe UX standards for Lovelace cards and dashboard views

## Safety and liability

This is an unofficial community project. It is provided without warranty, and
the authors do not accept liability for damage to Meltem units, gateways,
building systems, Home Assistant hosts, or other connected equipment.

When changing write behavior, timing, or register usage, prefer conservative
defaults and validate against real hardware carefully.

## Current state summary

These are the most important practical findings from the latest hardware tests:

- gateway-backed discovery via `43901` / `43902..` is stable
- a small positive request gap works better than no gap at all
- `REQUEST_GAP_SECONDS = 0.1` was stable on the tested setup
- a zero request gap was unstable in the pymodbus measurements and timed out
  during the 2026 tmodbus gap sweep; see HW-7 in
  [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md)
- read-only current mode, override, and scheduler state come from
  `41100..41106` (`ModeStatus`, 7 registers; benchmarked 180/180 in `T-13` on
  2026-12-29) for all supported M-WRG-S and M-WRG-II profiles; register-level
  measurements are from M-WRG-II, while M-WRG-S (`7 × M-WRG-S`,
  `1 × M-WRG-S/Z-T-F`) has a general user report of normal operation without
  dedicated register captures
  ([MELTEM.md](MELTEM.md#read-only-mode-status-at-4110041102))
- `41120..41124` are set registers and are not used for routine polling
- `41020/41021` behave like the effective/current airflow and may lag behind
- many devices refuse reads of the set registers, the five-register block even
  after a write; routine polling therefore never reads them, and only a recent
  balanced airflow write is confirmed by a single read of `41121` (see HW-4)
- immediate write confirmation polling created unnecessary bus load and was
  removed for airflow writes
- short read failures preserve the previous state, but a unit that keeps
  failing or stays silent is marked unavailable instead of showing frozen
  values; a single unanswered read only pauses the unit's reads
- room entities stay unavailable until the first poll returns at least one
  state value
- unloading shuts the client down for good, so a late post-write readback
  cannot reach the link; Home Assistant's `modbus` integration releases the
  serial or TCP connection once the entry has released its units
- since `4.0.0` all of this runs over Home Assistant's shared Modbus
  connection (tmodbus) instead of an own pymodbus client; partial live
  tmodbus-vs-pymodbus results and remaining post-release validation are tracked
  in HW-7

## Runtime overview entities

Gateway and room diagnostics, including Read health, use cached coordinator
state and one shared ten-second timer per coordinator. Entities unregister
their callbacks on unload; the last one removes the timer. Their availability
does not follow a failed coordinator update: a disconnected state and the last
read timestamp must remain visible. Room reachability is unknown until its
first read attempt. The timestamp is the latest successful supported group for
that room only.

Absolute humidity is computed only when the matching temperature and humidity
arrive in the same room read; a partial or invalid pair clears the derived
value instead of combining fresh and stale inputs. On the same `-F`, `-FC`, and
`O/VOC-AUL` profiles, `environment.py` also derives `heat_recovery_efficiency`
plus default-disabled `dehumidification_possible` (`supply < extract` absolute
humidity; `ADR-13`), `heat_recovery_power`, and `heat_loss_power` (`0.34 Wh/(m³·K)`
sensible heating recovery and remaining ventilation heat loss; `heat_loss_power`
returns `0 W` when both fans are stopped and `None` during one-sided airflow),
while `MeltemHeatRecoveryEnergySensor` and `MeltemGatewayHeatRecoveryEnergySensor`
(`thermal_energy.py`) integrate fresh power samples into default-disabled
persisted `kWh` (`RestoreSensor`, room and gateway totals) and skip outage gaps
over 180 seconds.

Building-physics and DIN 1946-6 calculations add zero Modbus traffic and keep
all four dedicated sensors (`dew_point_extract_air`, `mold_risk`,
`air_change_rate`, and `gateway_din_ventilation_coverage`) disabled by default
with volatile breakdown attributes excluded via `_unrecorded_attributes` and
change-gated state writes on `MeltemMoldRiskSensor` and
`MeltemGatewayDinCoverageSensor`. Pure psychrometric and room helpers in
`environment.py` (`dew_point`, `surface_relative_humidity`, `mold_risk` /
`MoldRiskAssessment`, `air_change_rate`, and their `room_*` wrappers) pair with
`ventilation_concept.py` (`VentilationConceptConfig`,
`din_1946_6_base_nominal` using the DIN 1946-6:2019-12 quadratic curve up to
`210 m²` with `C¹` tangent continuation above `210 m²`,
`resolve_ventilation_targets`, `validate_planner_levels`,
`validate_ventilation_concept_config` enforcing `FL ≤ RL ≤ NL ≤ IL`
monotonicity across merged formula and planner overrides,
`evaluate_ventilation_concept` including optional whole-house
`total_room_volume_m3` / `house_air_change_rate` when all configured rooms have
a volume, and monotonic `UnderVentilationTracker` with
`UNDER_VENTILATION_OUTAGE_GRACE_SECONDS` outage-pause handling).
Options saved under **Building physics & ventilation concept** (where the
planner overrides section expands automatically when overrides are configured
or a validation error occurs) apply live
without reloading the config entry: `_async_reload_on_change` in `__init__.py`
calls `coordinator.refresh_building_physics_options()`, which re-evaluates
under-ventilation timers, notifies `async_add_building_physics_listener`
entities, and dynamically binds or clears `async_track_state_change_event`
subscriptions for configured external cold-surface temperature sensors
(converting non-`°C` units via `TemperatureConverter`, redacting
`surface_temperature_entities` in diagnostics downloads, and pushing room
frontend updates on sensor changes).

Filter lifecycle tracking, DIN 1946-6 check reminders, and Meltem reference
facts likewise add **zero extra Modbus traffic**:

- `reference_facts.py` holds immutable, series-aware Meltem filter and
  maintenance facts (`ReferenceFilterSpec`, `SeriesMaintenanceGuide`,
  `maintenance_guides_for_profiles`) mirrored from
  [reference/maintenance.md](reference/maintenance.md) for `M-WRG-II` and
  `M-WRG-S / M-WRG-K`, including `M-WRG-II` end-disc colour coding
  (`end_disc_color`), standard kit strings (`recommended_kit_articles`), and
  curated read-only Meltem Online Shop URLs (`MELTEM_SHOP_BASE_URL` =
  `https://shop.meltem.com/`, `filter_shop_search_url`).
- `filter_maintenance.py` (`FilterMaintenanceStore`) persists per-entry
  automatic filter lifecycle state and bounded detected-change history
  (`MAX_HISTORY_PER_UNIT = 20`) in Home Assistant `Store` v1
  (`meltem_ventilation_filter_maintenance_<entry_id>`) using throttled delayed
  saves (`SAVE_DELAY_SECONDS` / `SAVE_INTERVAL_SECONDS`) for passive `41027`
  observations and immediate flushes on admin check acknowledgements
  (`async_acknowledge_check`) and entry unload. `observe_days` detects physical
  filter resets automatically via `detect_filter_reset` when `41027` jumps
  upward by at least `30` days to at least `200` days (within `<= 400` days),
  recording `FilterChangeRecord` (`changed_at`, `previous_remaining_days`,
  `new_remaining_days`) and clearing any prior check acknowledgement.
  `diagnostics()` returns a detached per-unit lifecycle summary
  (`last_observed_days`, `check_acknowledged_at`, `history_count`,
  `last_changed_at`).
- `filter_check_recommended` (`binary_sensor.py`) and `last_filter_change`
  (`sensor.py`, exposing `previous_remaining_days`, `new_remaining_days`, and
  `history_count` as unrecorded attributes) remain disabled by default; options
  saved under **Filter maintenance & reminders** apply live via
  `coordinator.refresh_filter_maintenance_options()` without reloading the
  config entry.

Raw `41100..41102` values
are retained before mode normalization for the diagnostics download.
External-input configuration numbers (`42007..42009`, `number.py`) use
independent single-register reads only while enabled and single-register FC06
writes with post-write settle and readback confirmation, sharing the gateway
lock and transport rate limit. At most one such room read is added per scheduler tick; disabled entities
trigger none. Fourteen integration service actions (`services.py`,
`services.yaml`) are registered in `async_setup`: `set_airflow`,
`set_cross_ventilation` (both writing explicit `m³/h` targets in one
Mode-1/3/4 commit per unit via `coordinator.async_set_airflow`),
`export_dashboard_config`, `run_self_test`, `acknowledge_filter_check`,
`sync_device_settings`, `copy_device_settings`, `get_schedule`,
`set_schedule_point`, `delete_schedule_point`, `clear_schedule`,
`copy_schedule`, `sync_gateway_time_settings`, and `reboot_gateway`.
The CO2/VOC measurements use ppm and normal air-quality polling. Supply-air
CO2 (`41012`) and extract-air VOC (`41008`) exist only on the VOC profile,
where they are decoded from the `41006..41013` block it reads anyway; the
`-FC` profiles carry only extract-air CO2 (unit matrix in
[reference/models.md](reference/models.md)) and do not read `41012`.
Component register ranges remain unchanged.

`WriteConfirmations` keeps outcomes per room and write key for internal
read-health evaluation. Confirmation deadlines and recent failed or
unconfirmed writes remain available through Read health and the diagnostics
download without an additional entity or poll; serial paths, network hostnames,
and R-codes are redacted from their `last_error` strings. When an immediate
post-write readback is skipped because the unit is in its five-second read
recovery pause, the write stays `pending` and the group's poll job (or
external-input retry) is moved to the end of the pause instead of recording a
false unconfirmed write.

Everything else the coordinator tracks for one unit between reads and writes
is a `RoomRuntime` (`models.py`, `coordinator.room_runtime(key)`): the
run of failed read jobs, the last read error, whether its unavailability was
logged, the target-read failure streak, the mode-group health of an interrupted
flow write, the fallback of the last fan write, and whether directional airflow
is linked. Pending display values stay in the `OptimisticOverlay` instances and
write outcomes in `WriteConfirmations` (coordinated by `WriteController` in
`write_controller.py`, while `PollScheduler` in `polling.py` owns poll jobs and
gateway backoff).

Gateway measured flow totals use room and read-group
availability. Missing contributors make the native total unknown, with
`complete` and `unknown_units` attributes. They
must not silently show partial totals or substitute optimistic fan values.
Per-room balance belongs to the existing flow health group and adds no read.
All new IDs belong in the domain maps in `const.py` (wrapped as `Platform`
values by `platforms.py`), and hardware-specific ones in `ENTITY_PROFILES`, so
`supported_entity_keys_for_profile` and `entity.room_has_entity` stay aligned
and registry pruning keeps user customizations on reload.

`CumulativeDiagnostics` (`cumulative_diagnostics.py`) persists per-entry
communication counters (request attempts, categorized failures, link recycles,
failed read groups, and write issues) in Home Assistant storage with throttled
delayed writes (`SAVE_DELAY_SECONDS` / `SAVE_INTERVAL_SECONDS`), flushes on
entry unload, and resets immediately via the optional
`gateway_reset_diagnostics` button (`button.py`). Five disabled-by-default
`TOTAL_INCREASING` gateway sensors expose the totals on one shared 60-second
coordinator timer, skip state writes when neither the total nor
`period_started_at` changed, and exclude breakdown attributes from the
recorder. Directional fans (`fan.py`) persist their last non-zero speed via
`RestoreEntity` (`ExtraStoredData`), ignoring temporary intensive-override
measured readings when reloaded before the base mode is known again.

`TransportPolicy` keeps a bounded rolling 300-second deque of individual
request attempts. Each retry is a separate sample. Response-time measurements
start after locking and rate-limit waits; only successful operations enter the
latency mean. Modbus exception responses are failed operations even though they
reset the link timeout counter. Cancellation and closed-client refusals are
excluded. Reading the transport diagnostics snapshot also expires old samples
without bus activity. A config-entry diagnostics export additionally performs
a gateway discovery through the shared coordinator lock; it reads the node
count and, when available, the node address list, so it can briefly delay
polling.

The gateway MAC (`41012..41014`) is read once after the initial coordinator
refresh, through the shared coordinator lock and transport policy; failure is
best-effort and leaves the gateway device without that connection. Gateway
uptime (`41019..41020`, low-word-first U32 seconds), UTC clock
(`41015..41016`, rejecting both unset `0` and `0xFFFFFFFF` as unknown),
registered-device count (`43901`), and RF statistics
(`42100..42105`) use optional 60-second reads on gateway unit `1` through the
same lock and policy. Their errors are isolated from room availability/backoff
counters. Cached observations expire after 180 seconds. Uptime, clock, RF, and
`gateway_connected_devices` (registered count) entities are all disabled by
default (`ADR-13`), so each polls on demand only while enabled.
The four RF entities register consumers of one shared read, cancelled only
when the last consumer disables it or the entry unloads. Existing component
ranges remain unchanged; RF statistics have their own six-register component,
matching the live read shape.

RF message buckets use `measurement`, not `total_increasing`. RF loads decode
low-word-first Float32 percentages without rescaling, following pyairios;
physical calibration remains unverified on Meltem. The room RF job also reads
`40103` and `40104` as individual `Register` components, each with independent
health. Unsupported optional RF reads do not count as room failures, unlike
timeouts. `40103 = 0xFFFF` and unrecognised `40104` values clear the affected
field to unknown. Hardware observations are recorded in [MELTEM.md](MELTEM.md).

## Scope

The integration targets Meltem M-WRG units behind an `M-WRG-GW` gateway over
Modbus RTU via USB, a raw RTU-over-TCP bridge, or a Modbus TCP/MBAP endpoint.

Supported series/profiles:

- `M-WRG-S`
- `M-WRG-S (-F)`
- `M-WRG-S (-FC)`
- `M-WRG-II`
- `M-WRG-II (-F)`
- `M-WRG-II (-FC)`
- `M-WRG-II (O/VOC-AUL)`

## Gateway network interface

Previous app traffic captures showed cloud communication for normal control,
and earlier LAN probes did not find a useful local service. A later
[read-only comparison](MELTEM.md#read-only-modbus-tcp-comparison-on-2026-11-03)
did obtain matching gateway and unit values over native Modbus TCP, but the
port subsequently refused new connections. The reason and the conditions for
reliable access remain unknown.

The integration now also has a Modbus TCP/MBAP connection type, tested through
the software MBAP-to-RTU bridge in [MOCK_GATEWAY.md](MOCK_GATEWAY.md). The
brief hardware comparison did not validate sustained use of the gateway's
native TCP endpoint, writes, or coexistence with the app. Do not reset or
reconfigure the gateway merely to make its LAN port accessible; see
[HW-15](HARDWARE_BACKLOG.md#hw-15--verify-reliable-modbus-tcpmbap-operation).

## Gateway and Modbus behavior

The gateway is slow and should be treated conservatively, see
[MELTEM.md](MELTEM.md#request-pacing-and-block-reads) for the measurements.

Implementation rules:

- Keep a pause between Modbus requests.
  Current implementation: `REQUEST_GAP_SECONDS = 0.1`
- Retry a request at most once, see [Transport](#transport-home-assistants-shared-modbus-connection).
- Serialize all periodic reads and writes through one shared gateway lock.
- Use one scheduled read job at a time.
- Prefer grouped block reads over single-register reads.

## Transport: Home Assistant's shared Modbus connection

Since `4.0.0` the integration has no serial client of its own. It asks Home
Assistant's `modbus` integration for one `ModbusUnit` per Modbus address:

- `async_get_unit(hass, entry, params, unit_id)` at runtime; the units are
  released when the entry unloads, and the link closes after the last holder
- `async_get_temporary_unit(hass, params, unit_id)` in the config flow
- `gateway_connection.py` interprets existing entries without a connection
  type as serial and builds parameters for serial, raw RTU-over-TCP, or
  Modbus TCP/MBAP links
- the backend is always tmodbus via `modbus-connection`; HA `2026.12.3` pins
  `modbus-connection[tmodbus]==4.12.8` (manifest lower bound `>=4.12.7`).
  Version `4.12.3` first added `require_timeout` and the device-modelling
  framework used here; the dev test pin in `pyproject.toml` tracks the
  supported HA baseline
- serial parameters from `SerialGatewayConnection` are fixed at 19200 baud, 8E1,
  RTU; raw RTU-over-TCP uses `socket://host:port` with RTU framing; MBAP uses
  `ModbusTcpParams` with the host and TCP port
- another integration that uses the same endpoint with incompatible link
  settings makes setup fail with `ConfigEntryError` (config flow:
  `port_in_use`)
- every unit asks for `set_message_spacing(REQUEST_GAP_SECONDS)` and a
  transport-specific timeout before its first request (`prepare_unit`);
  both are floors, so another consumer of the same endpoint can only raise
  them. USB uses `FIXED_TIMEOUT` (0.8 s); both network protocols use
  `NETWORK_TIMEOUT` (5 s), including DNS and connection establishment. The
  shared Modbus API does not separate connect and response timeouts, so a
  silent unit over TCP can take 5 s per attempt
- the config flow reads the unit list and probes every unit on one temporary
  link, so the endpoint is opened once per step
- when changing a loaded network connection (or switching between serial paths
  that resolve to the same device), the coordinator holds its gateway
  lock while disconnecting the old link and checking the replacement. This
  lets a single-client bridge accept the check; on failure the unchanged old
  connection is reopened by the next request. The link can be shared with
  other integrations, which can reconnect while the check is running; their
  requests cannot be serialized by this coordinator

Register blocks are `Component`s in `device/components.py`. Each one pins
`register_ranges` to a block read on the gateway. `Temperatures` reads
`41000..41005` and `SupplyTemperature` reads `41009..41010`. `-F` and `-FC`
units read their air-quality sensors with `ExtractAirQuality` (`41006`, or
`41006..41007` with CO2) and `supply_air_quality` (`Register` at `41011`). Only `O/VOC-AUL`
reads the merged `AirQuality` block `41006..41013`. 5.0.0 had merged the `-F`
and `-FC` reads into `41006..41011` as well, until an `M-WRG-S/Z-T-F` refused
that block, see
[HW-10](HARDWARE_BACKLOG.md#hw-10--merged-air-quality-block-on-sensor-equipped-units).
T-8 benchmarked the merged blocks only on sensorless `M-WRG-II` units, which
never send them at runtime.
`tests/components/meltem_ventilation/test_modbus_client.py` checks the request
shapes with the mock's `read_events`. Do not merge blocks without a benchmark
on the real gateway, and on a sensor-equipped unit for the air-quality
registers: a block read fails as a whole as soon as one register in it is
refused.

The retry rules live in `device/transport.py` (`TransportPolicy`, one shared
instance per gateway link):

| Error | Behavior |
| --- | --- |
| `ModbusTimeoutError`, `ModbusProtocolError` | pause unanswered reads for 5 s; retry writes once; counts toward the timeout counter |
| `GatewayTargetError`, `GatewayPathUnavailableError` | retry once; resets the counter, the gateway answered |
| `ModbusConnectionError` | pause reads for 5 s; for writes wait `TRANSPORT_RETRY_DELAY_SECONDS` (5 s), then retry once |
| `ClientClosedError` | no retry |
| other `ModbusExceptionError` | no retry; resets the counter |
| `TRANSPORT_DISCONNECT_AFTER_TIMEOUTS` timeouts in a row, across all units, and no answer at all for at least `TRANSPORT_LINK_QUIET_SECONDS` (`new_transport_policy` extends this to 20 s on network links) | `disconnect()`; the next request reopens the link, and a new quiet window starts |

Over Modbus TCP through a separate bridge, `0x0A` and `0x0B` usually come from
the bridge rather than the gateway, so a silent unit or an unplugged gateway
behind it still counts as an answer of the link. Whether to treat them like a
timeout there is open as
[HW-15](HARDWARE_BACKLOG.md#exception-replies-from-a-bridge-hw-15).

After an unanswered, malformed, disconnected or cancelled holding-register read,
the policy pauses further reads of that unit for `TRANSPORT_READ_RECOVERY_SECONDS`
(5 s). It does not immediately retry or send a synchronization request. During
the pause, skipped jobs do not change read health or failure counters. After
the pause, the next scheduled read is attempted; a further failure starts a new
pause. The pause only affects scheduling: the values cached before the
unanswered read were valid, so the coordinator does not make the room
unavailable for it. Availability follows the failure threshold and the silence
limit described in [Per-unit availability on read failures](#per-unit-availability-on-read-failures),
so one lost telegram does not flap every entity of the unit. Writes and other unit IDs are not
blocked. A gateway-unit timeout also delays its diagnostic and discovery reads;
Home Assistant retries a failed initial setup through its normal backoff.

Five seconds is a conservative recovery delay, not a measured or guaranteed
maximum response time. A stale RTU response may still arrive after the pause and
be mistaken for a later response to the same unit and length. This is not a
bus-wide quarantine: other holders of the Home Assistant connection can send
requests without this policy's lock. Reload or setup retry creates a new policy;
disconnecting or reopening the port is not a verified reset of the gateway.
Without an exclusive shared-link quarantine and a proven release condition,
stale answers remain possible. See HW-7.

An exception response is not retried immediately by the transport. For a
polled component, `AcknowledgeError` (`0x05`) starts a per-slave/component
backoff of 10, 20, 40, then at most 60 seconds. Optional room diagnostics
(`fan_motor_hours` and the optional `401xx` RF diagnostic registers `40100`,
`40103`, `40104`, `40109`) apply the same component
backoff on any `ModbusExceptionError`, including `IllegalDataAddressError`
(`0x02`), and do not mark `data_health` stale while they have never succeeded.
The next due read retries the
same register block; a successful block read clears its backoff. Other
exception codes do not start this component backoff. The separate current-mode
status read retains its existing 30-to-300-second exception backoff. While a
component is backed off, its cached values and read health are left unchanged;
the skipped poll is not counted as another failed read group. Other components
and rooms continue polling. The setup probe does not use the runtime component
backoff. It gives up on a unit after a timeout before the unit answered
anything, since every further read would only time out as well. Once the unit
has answered, one lost or garbled reply, or a read refused by the recovery
pause, is read again after `TRANSPORT_READ_RECOVERY_SECONDS`; without that
retry a single lost telegram would turn a sensor unit into a `plain` proposal.
During a rescan the runtime client probes under the gateway lock, so that rare
wait also delays polling by up to five seconds.
A timeout while the link is not connected is a failed connect, for example to
an unreachable bridge, and raises `MeltemConnectionError` like discovery does.

The quiet window keeps silent units from recycling a link their neighbours
still answer on, also when two silent units or two jobs of one silent unit
follow each other. Any answer counts, including exception responses. The
diagnostics download shows `link_recycles`, `consecutive_timeouts`, and
`seconds_since_any_answer` under `coordinator.transport`; a recycle is logged
at info level.

`ModbusUnit.disconnect()` drops the whole shared connection, not just the
Meltem units: every other holder of the port reconnects on its next request,
and a request that is still in flight is cut after a short grace period. This
is accepted because the port is the gateway's own USB adapter, so any other
holder talks to the same gateway, which is not answering either. The quiet
window only counts answers to Meltem requests, so a recycle can still hit
another integration that keeps the gateway busy with its own traffic.

The client maps `ModbusConnectionError` to `MeltemConnectionError` and every
other `ModbusError` to `MeltemModbusError`. Gateway readers also report missing
or invalid payloads as `ModbusProtocolError`, so optional gateway reads cannot
discard successful room updates because of an invalid value. Transport and
read health share `NO_ANSWER_ERRORS` for timeouts and protocol errors; both
count as missing valid answers for the coordinator's transport backoff and
skip subsequent mode reads in the job.

When a unit times out before any of its blocks answered in a job, the rest of
that job is skipped and its groups are marked failed. Jobs during the recovery
pause are skipped without another request or failure count. If a timeout occurs
after another block answered, later blocked components are skipped. Only an
exception response starts the mode backoff.

So far an unconfigured address timed out after about 0.8 s, while a
physically powered-off unit caused no timeout at all: the gateway kept
answering its airflow jobs, possibly from cached data. No Busy/code-6 response
has been observed. The per-job skip therefore stays tied to timeouts until
HW-7 shows how the gateway reports a powered-off unit; the measurements are in
[HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md#hw-7--validate-the-tmodbus-transport-on-the-real-gateway)
and [MELTEM.md](MELTEM.md#reads-while-a-unit-is-powered-off).

The `homeassistant.components.modbus` API is new and still changing
(`get_hub` is already deprecated). Keep the lower bound in the manifest tight
and check the breaking changes of every Home Assistant release.

How the hardware findings are implemented now:

| Finding | Implementation |
| --- | --- |
| The gateway needs a pause between requests | `REQUEST_GAP_SECONDS` via `set_message_spacing` in `prepare_unit` |
| 0.8 s is enough for the gateway to answer | `FIXED_TIMEOUT` via `require_timeout` in `prepare_unit` |
| pymodbus' default resend turned one unanswered register into about eight timeouts | `TransportPolicy` pauses reads after the first unanswered attempt |
| M-WRG-S and M-WRG-II status is read separately from the set registers (HW-4) | Every supported profile reads `41100..41102`; writes remain on `41120..41122` plus `41132`. Direct register captures are from M-WRG-II; a user reported normal operation on M-WRG-S and M-WRG-S/Z-T-F without dedicated tests ([MELTEM.md](MELTEM.md#read-only-mode-status-at-4110041102)). |
| Read-side sensor subcodes differ from write values | `mode_codec._decode_operation_mode` normalizes `41101` status codes before decoding sensor modes; the codes come from the ioBroker decode and are not yet observed on hardware (HW-4) |
| `41000` and `41004` are swapped on the gateway | field mapping of `Temperatures` in `device/components.py` |
| 32-bit values are word-swapped | `word_order="little"` on `float32` and `uint32` fields |
| Mode writes only take effect after `41132` | `Command` component, written last in every mode and preset sequence |
| Discovery runs on the gateway's own unit 1 | `MeltemGateway` in `device/device.py` |
| A silent unit must not drag down the others | per-job skip in `MeltemModbusClient._poll` and `_read_mode_block`, quiet window in `TransportPolicy`, `SILENT_ROOM_POLL_SECONDS` in `polling.py` |

## Discovery model

There is no true Modbus auto-discovery. The integration performs a best-effort
gateway-backed discovery on the Meltem bridge path.

Current assumptions:

- the gateway exposes its configured unit list on bridge `device_id=1`
- `43901` returns the number of configured units
- `43902..` returns the configured unit addresses
- USB discovery finds the gateway, not the individual ventilation units

The values seen on the tested gateway are in
[MELTEM.md](MELTEM.md#discovery-and-unit-list).

## Polling strategy

The integration uses a serialized scheduler with an adjustable maximum
read-request rate. The shared `TransportPolicy` enforces the limit across
all units; the coordinator owns the gateway lock, poll ticks, and state
dispatch, delegating scheduling, writes, and on-demand reads to focused
modules:

| Module | Content |
| --- | --- |
| `polling.py` | job groups, intervals, `PollScheduler` job planning/selection, rate spacing, and gateway backoff |
| `write_controller.py` | `WriteController` serialized writes, optimistic overlays, and readback orchestration |
| `gateway_reads.py` | `OnDemandReads` and `OptionalGatewayRead` for optional gateway and room reads |
| `read_health.py` | freshness, availability, and staleness of a read group |
| `levels.py` | supply/extract targets of a unit and their tolerances |
| `overlay.py` | pending values shown until a readback confirms them |
| `write_confirmation.py` | outcome of each write against its readback |
| `device_settings.py` | compile-time **33-tag** user allowlist (`ALLOWED_USER_TAG_IDS`, `33`/`29`/`26`/`24`/`21` per profile incl. `keypad_enabled` and `M-WRG-II` LED on-times), profile gating, scaling, and plausibility validation ([ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync), [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)) |
| `gateway_pairing.py` | HA-free offline RF pairing state machine (`GatewayPairingRunner`), DataMatrix/R-code parser, EU-DST winter-offset resolver, `GatewayClockEvaluation`, and shielded rollback ([ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)) |
| `schedule.py` | weekly schedule `49011..49017` codec, profile/capacity/duplicate validators ([ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save)) |
| `modbus_device_config.py` | wire-level tag read/write (`40911`/`40901..40902`/`40949..40952`/`40954`), read-only diagnostic `Tag 33` (`READ_ONLY_DIAGNOSTIC_TAG_IDS`), and split-block schedule CRUD (`49000..49002`, `49011..49017`) |
| `debounced_store.py` | shared `DebouncedJsonStore` base class unifying debounced HA `Store` persistence, dirty-flag rollback, and tolerant loading across `filter_maintenance.py`, `cumulative_diagnostics.py`, and `device_config_store.py` |
| `device_config_store.py` | persistent HA `Store` cache (`meltem_ventilation_device_config_<entry_id>`) kept strictly outside `RoomState` and `READ_GROUP_ENTITY_KEYS` |
| `coordinator/device_config.py` | 2-tier low-priority background sync (chained into `coordinator/polling.py:schedule_next_tick` with 16-unit fairness floor, `6 h` restart preservation, and lazy Tier-2 `Tag 33` caching), per-room `schedule_lock`, and bus-safe bulk copy |
| `coordinator/gateway_management.py` | locked gateway clock/DST sync, non-destructive soft-reboot orchestration (`41107 = 12345`), local RF pairing lifecycle (`start`/`cancel`/`complete`), and atomic unbind with HA subentry/metadata cleanup ([ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)) |

Current design:

- each read operation is scheduled as one room-scoped job
- jobs use block reads where possible
- only one job runs at a time
- `max_requests_per_second` limits both job starts and individual read
  attempts, including optional mode-status reads and retries; the policy waits
  at least `1 / rate` after the previous read attempt finishes, not merely
  after it was submitted, so a slow connect or link queue cannot cause a burst
- this read limit is configured before gateway validation and is shared by
  discovery, probes, polling, and post-write readbacks on the runtime client;
  option changes update the policy as well as the scheduler without a reload
- post-write readbacks still wait for a job-start slot; writes do not consume
  read slots or receive extra pacing, and the read limit leaves
  `REQUEST_GAP_SECONDS`, register ranges, retry counts, and write order as
  they were
- setup starts a background refresh as before; startup uses the existing
  compact jobs instead of a full scan of all rooms in one coordinator refresh
- the first pass reads airflow for each supported room first, followed by
  status, RF diagnostics, temperature, filter, hours, and control settings; each
  job publishes its state immediately, and unattempted groups remain unknown
- pending first-pass jobs alternate with overdue jobs of already-read groups
  when both are available, so slower startup groups progress without blocking
  all periodic airflow reads; first-pass jobs are rescheduled from completion
- before any room has state values, an unsuccessful job reports `UpdateFailed`
  and retries after `TRANSPORT_BACKOFF_START_SECONDS`; failed group health is
  retained internally and published alongside subsequent successful reads
- a job whose group has never been read successfully is retried after
  `STARTUP_UNREAD_RETRY_SECONDS` (`15 s`) while within
  `STARTUP_UNREAD_RETRY_WINDOW_SECONDS` (`120 s`) for non-silent rooms, before
  falling back to `UNREAD_GROUP_RETRY_SECONDS` (`60 s`) or the current uptime,
  whichever is longer, capped at its normal interval; units can refuse every
  read for minutes after a gateway restart (H-3), and the hourly groups would
  otherwise stay unknown for an hour. The growing delay bounds the extra reads
  per group to a few.
- shutdown rejects reads still waiting for a rate slot; cancellation releases
  the policy lock without sending the waiting request
- the coordinator plans its own poll ticks: it passes no `update_interval` to
  Home Assistant's `DataUpdateCoordinator`, and every tick (`async_poll`)
  schedules the next one with `async_call_later` from `next_poll_delay`. The
  wake-up time is therefore exact, and a new request rate, a newly enabled
  optional read, or the end of a write readback moves a waiting tick at once
  instead of after the old interval. Earlier releases tuned `update_interval`
  and compensated Home Assistant's whole-second alignment, which relied on an
  internal detail of Home Assistant. The gateway-facing pace is unchanged: the
  transport's read slot and `REQUEST_GAP_SECONDS` still space every request,
  so a tick can only start a request when the request-rate cap allows it.
  Because the integration schedules itself, it also honours what Home
  Assistant's own scheduling did: no tick starts once Home Assistant is
  stopping (entries are not unloaded on stop), and with "Enable polling for
  updates" turned off only the first tick and user-requested refreshes run.
  The resolved `HW-9` gateway timing checks (`T-11` / rate sweep, recorded in
  [MELTEM.md](MELTEM.md#request-pacing-and-block-reads)) confirmed no read
  broke `1 / rate`, also across live rate changes and a reload, so the wake-up
  needs no extra margin
- on an empty gateway (`len(rooms) == 0`), the coordinator runs a lightweight
  `20 s` `43901` liveness heartbeat (`EMPTY_GATEWAY_LIVENESS_SECONDS`, paused
  during active pairing) so `gateway_connectivity` (`30 s` timeout) stays
  steadily online with zero room poll jobs; slave-1 writes and soft-reboot
  guardrails (`PolicyUnit`, `41030..41098` blocked, `41107 = 12345` only with
  `no_retry=True` and locked disconnect/reconnect) are documented in
  [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)
- the optional gateway values (uptime, UTC clock, device count, RF statistics,
  and the unit list for the new-unit repair issue) are `OptionalGatewayRead`
  instances managed by `OnDemandReads` (`gateway_reads.py`): read in the poll
  tick under the gateway lock while at least one consumer needs them, and
  cancelled when the last consumer goes away; the unit list has an internal
  consumer and waits five minutes before its first read;
  `coordinator.optional_gateway_reads` exposes them and
  `coordinator.optional_gateway_value` /
  `coordinator.set_optional_gateway_read_enabled` connect them to
  `MeltemGatewayDiagnosticSensor`. A failed read is
  retried after `OPTIONAL_READ_RETRY_SECONDS` (60 s), doubling with each
  further failure up to its regular interval, so an hourly value is not lost
  for an hour after one refused request; the 60-second reads are unaffected
- one job can perform several grouped or optional Modbus reads, each subject
  to the shared read limit and the link's minimum `REQUEST_GAP_SECONDS`
- airflow-level writes rely on the normal scheduler for later readback instead
  of forcing an immediate confirmation poll
- M-WRG-S and M-WRG-II flow jobs read current mode/targets from `41100..41102`;
  mode writes use `41120..41122` and commit at `41132`
- a unit that has not answered for `ROOM_SILENT_AFTER_SECONDS` is polled at
  most every `SILENT_ROOM_POLL_SECONDS`, because every unanswered read costs
  timeouts on the shared bus
- every request is retried at most once (see
  [Transport](#transport-home-assistants-shared-modbus-connection)); the
  pymodbus client's default `retries=3` had turned one unanswered register
  into about eight timeouts

Current job groups (`polling.JOB_GROUPS`):

- `flow`: measured airflow (`flow`), plus read-only mode status
  (`flow_control` and `intensive` read-health groups)
- `status`: fault and frost flags (`status`, `41016..41018`) plus bridge-local
  RF age and communication-loss status (`rf_last_seen`, `40100..40101` in one
  2-register `RfStatus` block)
- `rf`: optional bridge-local RF diagnostics (`rf_signal`, `device_fault`, and
  `value_error` read-health groups)
- `temperature`: temperatures (`temperature`), plus humidity, CO2, and VOC
  values in their own read-health group `air_quality`, so that a refused
  air-quality read leaves the temperatures available
- `filter`: filter values (`filter`)
- `hours`: operating hours and software version (`hours`), plus optional fan
  motor hours (`fan_hours`)
- `control_settings`: humidity and CO2 settings (`control_settings`)

Current target intervals:

- `flow`: `10s` (covers `flow`, `flow_control`, and `intensive`)
- `status`, `rf`, and `temperature`: `60s`
- `filter`, `hours`, and `control_settings`: `1h`

These are target intervals, not throughput guarantees: at a low request rate
or with many fallback reads, the serialized link can take longer. Freshness
limits are not relaxed to hide that overload. The startup log motivating this
change is summarized once in
[MELTEM.md](MELTEM.md#home-assistant-restart-on-2026-10-08); the live check for
the revised behavior is part of H-9 in [LIVE_GATEWAY_TESTS.md](LIVE_GATEWAY_TESTS.md).

## Read health and write confirmation

Each supported read group tracks its own last attempt, last successful read,
consecutive failures, and most recent error. Optional Modbus failures preserve
the last cached value, but only affect the health of the group that performed
the read. Out-of-range hardware sentinels such as `239` or `32767` on
humidity, CO2, and VOC registers (`PLAUSIBLE_RANGES`), as well as an
individual IEEE-754 `NaN` (decoded to `None`) on a float32 temperature
register while at least one other temperature sensor in the poll returned a
valid finite value, only mean that one sensor reports nothing: that field
becomes unknown instead of keeping a value that no longer tracks the room, it
is logged at debug level, and the rest of the group stays healthy. Non-finite
`±Inf` floats, unexpected `None` readbacks on non-temperature registers, and
temperature polls where every updated temperature register decoded to `NaN`
(such as `exhaust_temperature` on a plain unit or all four channels on a
sensor-equipped unit) still preserve the last cached values and mark their
read group as failed. A successful read in another group does not clear that
failure. When one or more sensors of the selected profile
report such a placeholder `MISSING_SENSOR_ISSUE_AFTER_READS` times in a row
(about three minutes), `missing_sensors.py` raises one grouped non-persistent
fixable repair issue for that unit; `repairs.py` lets the user change the
unit's profile directly from Repairs (with the same model-family mismatch
confirmation as unit reconfigure), and the issue disappears once the unit
reports real values for the affected sensors or the profile no longer expects
them. Only the
sensors that define a profile (`modbus_client.PROFILE_SENSORS`: both
humidities, extract-air CO2, supply-air VOC) raise one. Supply-air CO2
(`41012`) and extract-air VOC (`41008`) come only from the app's register map
and are offered, disabled by default, on the `O/VOC-AUL` profile, where they
are decoded from the `41006..41013` block that profile reads anyway. A
placeholder there says nothing about the profile, so they neither raise an
issue nor take part in the setup probe's profile detection.
`test_missing_sensors.py` checks that every issue sensor has a translation.
Expected groups are derived from each room's supported entities, so a register
that a device profile does not expose is not reported as a failed read. The
group-to-entity mapping lives in `const.READ_GROUP_ENTITY_KEYS` and
`RefreshPlan.read_groups()`; the client and the coordinator both use it.
Groups with no successful read remain unknown until the existing failure
threshold is reached, unless the unit refused the group with an exception
response: such a group is only retried after a backoff while its entities are
already unavailable, so `read_health.group_stale` reports it at once. Optional
diagnostic groups are the exception to that; a refusal there means the unit
lacks the register. The aggregate `data_health` status is also unknown when
there is only inconclusive read health and no write outcome; a failed attempt
alone is not a healthy reading. Existing confirmed failures and stale values
continue to flag a problem during startup.

Read-only entities are available only while their own group's last successful
read is fresh. Bridge-local `401xx` RF diagnostic entities (`rf_comm_status`,
`rf_last_seen_age_seconds`, `rf_signal_strength`, `device_fault`,
`value_error_status`) stay available while their gateway-side read group is
fresh even during unit RF outages, and `modbus_slave_id` and `app_setup_code`
stay available as static/on-demand room sensors. The five opt-in
disabled-by-default room diagnostic and operating-hours entities
(`OPTIONAL_ROOM_ENTITY_KEYS`: `device_fault`, `value_error_status`,
`rf_signal_strength`, `operating_hours`, `fan_motor_hours`) are skipped by the
Modbus client and poll scheduler while disabled in Home Assistant, and trigger
an immediate targeted refresh when enabled (while keeping `error_status`,
`frost_protection_active`, `software_version`, and the combined `40100..40101`
RF link check polled; `rf_comm_status` and `rf_last_seen_age_seconds` entities
stay disabled by default to avoid recorder churn). Airflow uses a
30-second freshness limit; other groups use three
times their polling interval. Control entities (fans, selects, the intensive
switch) stay available while the unit answers and report `unknown` values
instead, so a command can still be sent. The `data_health` diagnostic binary
sensor (disabled by default per `ADR-13`) exposes per-group read status and write confirmation details without
issuing extra gateway requests; it gates state updates on semantic health
changes (ignoring routine poll-timestamp advances) and excludes its attributes
from the recorder, alongside volatile directional-fan and gateway-transport
attributes. The Home Assistant system-health page lists
stale groups per unit as plain text, because its dialog does not render nested
values.

A successful Modbus write call confirms only that the write operation was
accepted at the transport/protocol layer. Control entities show the written
value as pending (`level_source: pending` on the fans) until the associated
group has been read after the write, or until the pending window expires.
Only target registers confirm an airflow write; the measured airflow lags
behind and never does. A target derived from measured airflow is only used for
display, not confirmation. A matching readback confirms the write; a different
value is reported as a mismatch, and a failed readback remains unconfirmed.
Cached values from before the write cannot confirm it. A failed write drops any
pending value. Failed, mismatched, or unconfirmed writes flag `data_health` for
`WRITE_HEALTH_RETENTION_SECONDS` and then only remain visible as attributes.

An accepted airflow, operating-mode, or quick-mode command marks earlier
unsettled commands of the other two kinds as `superseded` and clears their
pending displays. This outcome is final and does not flag `data_health`.
Failed replacements do not supersede earlier commands. Accepted
intensive-clearing writes (`preset_mode`, `level == 0`, `OPERATION_MODE_OFF`)
also supersede open `intensive` confirmations; other intensive and control
setting writes remain independent.

Cancellation while sending is different from a definite failure: the device
may already have applied some or all of the command. The new outcome is
`unconfirmed`, and affected pending overlays are cleared without doing I/O
during cancellation. After an interrupted flow-control write, directional and
operating-mode changes that depend on the old state are refused until a later
successful read of the group the unit's levels come from: the flow-control
read, or, while the mode status map is not fresh, the airflow read
(`write_controller._levels_reported_since`, following `levels.reported_levels`).
Without that fallback a unit that refuses `41100..41102` would stay
uncontrollable until a reload. An explicit balanced or unbalanced command can
still be sent. Cancellation while merely waiting for the gateway lock leaves
the previous state unchanged.

Pending values are dropped when a readback confirms them
(`_confirm_pending_writes`), never as a side effect of reading an entity
state. A pending value that is not confirmed expires through a timer, which
also updates the entities. All overlays (airflow levels, quick mode, and
intensive) only settle against a read of their own group that succeeded after
the write; a matching cached value from before the write leaves them pending.

"After the write" is decided without the wall clock. Each write, overlay,
interrupted flow write, and fan-write fallback keeps the read health its group
had when the write was sent. Reads and writes share the gateway lock, so only
a later read changes that health; a read counts as later exactly when the
group's health differs from that baseline (`read_health.read_since`,
`mode_read_since`, `WriteConfirmation.baseline`). Comparing timestamps instead
refused fan changes after the system clock was set back, until it caught up
again. The freshness limits of the read groups use the monotonic clock as well
(`ReadHealth.last_success_monotonic`, `read_health.read_too_old`), so a forward
jump, such as the first NTP sync of a host without a real-time clock, does not
make every group stale until its next read. Write confirmation timeouts and
health retention likewise prefer the monotonic clock
(`WriteConfirmation.started_monotonic`), falling back to the wall-clock
timestamp (`started_at`) only when the monotonic timestamp is absent;
wall-clock times remain for displayed times.

`MeltemModbusClient.read_room` returns the new state together with a
`ReadJobOutcome`: the groups it attempted and recorded, their errors, whether
any request got an answer, and which groups yielded values from the unit
itself. The coordinator judges a job only by that outcome; `RoomState` holds
values and read health only. `read_room_state` returns just the state for
callers that do not need the outcome, such as the gateway tools.

Selecting inactive sensor control is decided under the gateway lock. It is a
no-op only when a fresh mode read already reports off, manual, or unbalanced
operation. Otherwise it writes manual mode using the known airflow, so a stale
manual-mode cache cannot silently discard the command.

The minimum level of a sensor control must not exceed its maximum level;
`async_set_control_setting` refuses such a write with a
`ServiceValidationError` (`control_level_range`) before it reaches the unit. Validation runs under the same gateway lock as
the write, so concurrent changes cannot both pass against an old range.
Accepted settings without a successful readback are used instead of cached
values for the opposite bound. Both values are compared after rounding to
the register step.

M-WRG-S and M-WRG-II mode, override, and scheduler state are decoded from
`41100..41106` (`ModeStatus`, 7 registers, benchmarked 180/180 in `T-13` on
2026-12-29). Direct register-level validation is from M-WRG-II, supplemented
by a user report of normal operation on M-WRG-S and M-WRG-S/Z-T-F without
dedicated test captures
([MELTEM.md](MELTEM.md#read-only-mode-status-at-4110041102)). The status block
reports intensive mode (`41103..41104 = 3/227` while `41100..41101 = 0/0`, or
the community decode `3/227` in `41100..41101`), non-intensive external
overrides (`41100..41101 = 0/0` with any other `41103..41104`), app programs
(`3/231` interval, `2/224` temperature program, `3/226` night ventilation),
and the weekly time-program scheduler state (`41106`), so routine polling does
not read the write-side `41120..41124` block.

An intensive or external override status hides the base mode. The client keeps
the last known operating mode, targets, and quick mode and sets only
`intensive_active` or `external_override_active`. After a restart during an
override these base values stay unknown until the override ends. Cancelling an
intensive override via `clear_intensive()` rewrites the known pre-override base
mode (`41120..41122`) alongside `41123 = 0`, `41124 = 0`, `41132 = 0` because
hardware ignores a bare `41123/41124 = 0` commit whenever `41120..41121` is
unwritten (`0x05`) or zeroed by an app-started BOOST (`[0, 0]`), and rewriting
the base mode also overwrites any staged registers left by an earlier
interrupted command (resolved `HW-13` and `HW-8`, summarized in
[MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior)).
Attempting to cancel intensive while a non-intensive external override is
active raises a translated `HomeAssistantError` (`external_override_active`)
instead of sending a write that cannot clear the external source. A non-zero
airflow or operating-mode write does not clear the intensive registers (and
base writes during an external override stay hidden underneath it), so a
readback that still reports an override cannot show it: the write is recorded
as `unverifiable`, which does not flag `data_health`. Unlike `confirmed` or
`superseded` it is not final; the first readback after the override ends
confirms or mismatches it. A balanced airflow write needs the `41121` read for
that, so it is only judged within `WRITE_HEALTH_RETENTION_SECONDS` of the
write. Power-off writes (`write_level(0)` and `write_operating_mode("off")`)
and quick-mode writes clear `41123/41124` in the same commit so an active
intensive override cannot keep the fans running after the unit is switched off
(resolved `HW-1` / `W-8` in
[MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior)). The unit keeps
`41123/41124` after an override runs out, so manual (`> 0`), unbalanced, and
sensor-control writes also clear them once while a fresh status read reports no
override and no intensive start awaits confirmation: after startup and after
each override seen on the unit (resolved `HW-1` / issue `#98`).

The set-register block `41120..41124` is used for writes; the only read is
the single-register confirmation read of `41121` described under
[Target readback and measured airflow](#target-readback-and-measured-airflow).
`41132` is still written last as the apply latch. Registers written before an
interrupted command stay staged until the next `41132` (confirmed in `W-19` on
2026-12-29 to persist ≥ 5 min and apply on the next commit); the client
remembers them per unit, logs a warning when a later commit would also apply
some it does not write again, and overwrites them when `clear_intensive()`
replays the known base mode (resolved `HW-8`,
[MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior)).

Write errors reach the UI as translated `HomeAssistantError`s (`exceptions` in
`strings.json`) instead of an "Unknown error". Only Modbus errors and Home
Assistant errors, such as a port conflict, count as a failed write; any other
exception is a programming error and propagates unchanged.

## Directional fan writes

Both fans write through `coordinator.async_set_direction_level`, which resolves
the opposite direction and writes under the gateway lock shared by polls and
all mode writes. Two quick or concurrent commands (for example a scene setting
both fans) therefore build on each other's pending value instead of on the
stale cache. A fan command queued behind a preset or operating-mode change
resolves the opposite airflow after that change and its readback finish, not
before it waits for the bus. Internal `_locked` helpers require the caller to
hold this lock; the write sequences remain unchanged.

While an airflow pair is pending, it also determines whether the unit is off,
balanced, or unbalanced. Starting from off or leaving sensor control therefore
only forces the first command to be balanced; subsequent commands keep the
other pending direction. Restarting after a pending off command still starts
both directions.

Decision rules, in order:

- airflow linked (`link_airflow` switch enabled): balanced write to both
  directions
- opposite direction unknown: a non-zero value is written balanced to both
  directions and reported as `last_write_fallback`; switching a single
  direction off is refused with `opposite_airflow_unknown`
- measured opposite airflow within `LEVEL_CONFIRM_TOLERANCE` of the own
  measured airflow counts as one balanced value, so jitter does not force
  unbalanced operation
- levels at most `BALANCED_LEVEL_TOLERANCE` apart, a stopped unit, or leaving
  sensor control with a non-zero value: balanced write
- otherwise: unbalanced write with the opposite direction kept

`fan.turn_on` without a percentage does nothing on a running fan, because
re-sending the measured level would end a running sensor mode.

## Integration-like gateway benchmarks

`tools/benchmark_integration_like.py` and `tools/count_requests.py` share the
integration bootstrap and `UnitProbeResult` setup probe in
`tools/_integration.py`. Supported entity keys follow the selected
profile, including a `--profile` override, just as they do in the integration.

An integration-like polling sample fails when a due group reports an error
from that read, even when the runtime client swallowed the Modbus exception.
The errors come from the read's own `ReadJobOutcome`, so errors left over from
an earlier, skipped group do not count toward the sample.

`benchmark_integration_like` uses the integration's request gap and request
rate unless `--gap` or `--rate` says otherwise, and reads its raw register
snapshots through `MeltemModbusClient.unit_for`, so they share the client's
rate limit and read quarantine and cannot pick up a late reply to an
unanswered request. The tool loads the integration modules without Home
Assistant through a small stub; `test_benchmark_runs_without_home_assistant`
runs it in a separate process with Home Assistant blocked, because the test
session itself always has the real package loaded.

Every write experiment attempts its airflow restore on normal completion,
exceptions, or cancellation, including a failed initial write that may have
partially reached the unit. A restore error is reported separately and does
not replace an earlier experiment error. The link stays open until restoration
finishes. This is best-effort airflow restoration, not a replacement for the
full before/after snapshot procedure in `LIVE_GATEWAY_TESTS.md`.

## Register and state caveats

### App presets and settings

The quick mode and intensive codes the integration writes were traced from the
Meltem app, see [MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior):

- `LOW` / `MED` / `HIGH`: clear `41123`/`41124`, then `41120 = 3`,
  `41121 = 228` / `229` / `230`, then `41132 = 0`
- intensive ventilation: `41123 = 3`, `41124 = 227`, then `41132 = 0`

Decisions:

- `Abluft` / `Zuluft` are not written as app shortcuts. The app keeps the
  airflows for these buttons on the phone and sends them with every command
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#extract-only-and-supply-only-airflows));
  nothing on the unit exposes them, so the integration would have to guess.
  Both states are set by turning one of the two fans to zero, which uses the
  documented unbalanced write sequence. The shortcut encoding
  `200 + airflow / 10` is still decoded on read, so a shortcut started on the
  unit or in the app stays visible.
- Missing keypad LEDs for `Abluft` / `Zuluft` are not an integration defect;
  the Meltem app leaves them dark as well.
- Persistent device parameters stored on the unit (intensive airflow/duration
  `11..12`, keypad `LOW`/`MED`/`HIGH` & Key 4 `13..15, 44..45`, hardware
  cross-air defaults `42..43, 46..47`, standby & buzzer `7..10, 76`, interval
  `66..69`, temperature program `65, 81, 82`, Summer-Night `58, 60, 61`, and
  2-sensor VOC `151..154`) are read and written locally through the allowlisted
  `40911`/`40901..40902`/`40949..40952`/`40954` tag protocol (`device_settings.py`,
  `modbus_device_config.py`, `device_config_store.py`,
  `coordinator/device_config.py`; see
  [ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync)).
  Service/calibration/RF-binding/factory-reset tags remain permanently
  forbidden.
- Local app programs (`interval` `3/231`, `temperature_program` `2/224`,
  `night_ventilation` `3/226`) and on-device weekly schedules (`41126` sticky
  latch + `41106` states `0/1/2/3` + split-block `49000..49002` /
  `49011..49017` CRUD) are implemented in `mode_codec.py`, `schedule.py`,
  `modbus_device_config.py`, and `coordinator/device_config.py` (see
  [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save)).
- The values in Meltem's Modbus-KNX document describe KNX objects, not the
  holding registers of the USB gateway, and are not used.

### Target readback and measured airflow

The current-state map at `41100..41102` reports the operating mode and targets;
`41020/41021` show the effective airflow and can lag behind, see
[MELTEM.md](MELTEM.md). Therefore:

- `41101` can provide a status target for display; values are scaled using the
  selected profile's airflow range
- `41020/41021` stay the authoritative current airflow and never confirm a
  write
- balanced airflow writes are confirmed by a single-register read of the exact
  set-side target at `41121` while the write remains eligible for confirmation
- in unbalanced mode the status values `41101/41102` provide supply/extract
  targets; the previous target is kept if the status read fails

W-1 on 2026-10-14 disproved the earlier assumption that `41101` echoes the
raw `41121` target: it reports balanced targets as `200 + airflow / 10`, see
[MELTEM.md](MELTEM.md#target-readback-and-measured-airflow).

The client decodes `41101` as either the raw `0..200` value or the app encoding
`200 + airflow / 10` when the resulting airflow is within the selected profile's
maximum, for display only. It does not use this coarse status value or measured
airflow to confirm a balanced write. While a write is pending, unconfirmed,
mismatched, or unverifiable, and at most for `WRITE_HEALTH_RETENTION_SECONDS`
after it started, the coordinator reads `41121` separately on airflow polls
and scales its exact raw value with the profile range. Keeping mismatches eligible lets a later exact read recover from a transient
stale mode/target read; the time limit stops the extra request once the write
could no longer flag `data_health`. Once `41121` has been read, its exact
value is carried forward across subsequent airflow polls as long as the unit
remains in manual mode without an active preset, the coarse status target
`41101` does not change, and measured airflow does not indicate the unit
returned to the coarse step after converging, so the displayed fan target does
not jump back to a 10 m³/h step after the confirmation window ends. While
intensive ventilation hides the base mode, the read is skipped, and an
`unverifiable` write is judged by the first exact read after the override
ends, provided that happens within the same window; otherwise it stays
`unverifiable`, which does not flag `data_health`. A value outside
`0..200`, such as a quick-mode code written by the app or keypad, is no
airflow target and leaves the write unconfirmed.
If the set-side read fails, the write is not confirmed and a later airflow
poll may retry it rather than falling back to another source; the first
failure of a streak is logged as a warning, repeats at debug level. Preset
codes `227..230` keep their separate mode meanings. `W-17` confirmed this path
on an M-WRG-II unit ([MELTEM.md](MELTEM.md#target-readback-and-measured-airflow)).

### Readback after mode writes

Operating-mode, quick-mode, and intensive writes read their group back once,
`WRITE_SETTLE_SECONDS` (`0.5 s`) after the commit, while the coordinator still
holds the gateway lock. Control settings wait `CONTROL_SETTING_SETTLE_SECONDS`
(`1.5 s`). A write this readback does not confirm stays `mismatch` or
`unconfirmed`, and the regular polls of its group can still confirm it.
Balanced and unbalanced airflow writes have no immediate readback.

Until `5.0.0` mode writes waited `1.5 s` and read back up to twice, 2.5 s
apart, so a write held the lock for up to about 5.5 s and several quick-mode
commands in a row could leave every unit unpolled for longer than the 30 s
freshness limit. Resolved `HW-2` measured on six M-WRG-II units that the status
map `41100..41102` shows the committed state at the first read, 36 of 36 times,
and that reads of other units during the settle window change nothing. The
delay was therefore shortened and the second readback dropped (candidates A
and C); `0.5 s` is a margin for units and radio conditions that were not
measured. Releasing the lock during the wait (candidate B) is backed by the
same data but buys at most that half second. Control settings exist only on
`-F` and `-FC` units, none of which was available, so their delay is
unchanged ([MELTEM.md](MELTEM.md#target-readback-and-measured-airflow)).

### Per-unit availability on read failures

When the gateway is unplugged or otherwise unavailable, the integration keeps
the previous entity state in memory for a short while and logs each failed
read job at debug level. This avoids flapping on transient outages.

Beyond that grace period the entities of an affected unit are marked
unavailable rather than showing frozen values:

- before the first successful state read, room entities are unavailable rather
  than accepting commands built from unknown fallback values
- **Bounded startup-initializing state:** right after setup or reload, the
  coordinator tracks a bounded startup warmup (`room_initializing` per room and
  `startup_in_progress` across the entry) capped at the `120 s` startup window.
  `room_initializing` clears per unit as soon as its first valid reading arrives
  (or when the unit fails out), while `startup_in_progress` stays `True` while
  `startup_jobs` drains first-pass groups (up to `120 s`) and clears immediately
  when the gateway is disconnected or transport `backoff_seconds` activates.
  During that `120 s` startup window, cold-cache retries run on a `15 s`
  cadence so freshly restarted units recover promptly. Read-only widget
  WebSocket payloads expose this contract via the boolean `initializing` field
  so frontend cards render a calm neutral state instead of error panic while
  preserving `gateway_connected === false` precedence and gating the self-test
  start action until startup completes.
- a unit is considered unavailable after `ROOM_UNAVAILABLE_AFTER_FAILURES`
  consecutive failures, after `ROOM_SILENT_AFTER_SECONDS` without any
  successful read, or when the gateway sets `40101 = 1` (`rf_comm_status = True`,
  indicating 30 minutes without a radio frame even while the gateway keeps
  answering with cached readings; resolved `HW-14` in
  [MELTEM.md](MELTEM.md#reads-while-a-unit-is-powered-off))
- when `40100` (`rf_last_seen_age_seconds`) exceeds
  `RF_LAST_SEEN_STALE_SECONDS` (`600 s` = 10 minutes), `read_health` flags the
  `rf_last_seen` group stale in **Data health** as an early warning before the
  30-minute offline cutoff
- silent units (both unanswered and `rf_comm_status = True`) are polled less
  often (`SILENT_ROOM_POLL_SECONDS`) so they do not starve the others, and
  recover normal cadence as soon as radio contact or unit answers return
- units that still respond keep working independently
- polling backs off progressively while the gateway stays unreachable, that is
  after timeouts or lost connections; a unit that refuses reads with Modbus
  exception responses still proves the link works and does not start a backoff
- writes fail until communication is restored

A unit's change to unavailable and its recovery are each logged once at info
level. The check runs after every read job of that unit, so availability
queries from entities, diagnostics, or system health have no side effects. A
job whose attempted primary read groups all swallowed their Modbus errors
still records a failed group (`read_health.job_read_failure`); groups skipped
by component backoff do not mask failures from the groups actually attempted.
A partially failed group still keeps the room reachable if it delivered a usable
value. The job outcome separately tracks actual attempts and valid responses,
including exception responses before a retry. This avoids classifying the whole
gateway as unanswered merely because another block in the same group timed out.
It also recognizes successful reads when a different block in that group is
paused, without rewriting the group's cached read health. Bridge-local RF
registers (`40100`, `40101`, `40103`, `40104`, `40109`) alone do not clear a
room's failure streak.
Once any room has data, a job with no attempted groups neither increments nor
clears the transport failure streak. With no room data at all, the startup
failure still backs off. Bridge-local `401xx` (`BRIDGE_RF_REGISTERS`)
responses do not count as a unit read answer in `TransportPolicy`, so a silent
unit cannot appear reachable through gateway status or RF diagnostic reads.

The most recent failed job of each unit is kept with its time
(`coordinator.last_room_errors`) and shown in the diagnostics download and on
the system-health page. `last_job_error` only reflects the most recent job of
any unit, so with several units a unit that keeps failing would show there
only now and then.

### Listener updates per unit

A read job changes the state of one unit only, so the listener update after it
skips the entities of every other unit (`coordinator.room_updated`); gateway
entities always update. Single-room write and overlay updates likewise notify
only the affected unit and gateway entities (`_notify_room_listeners`), while an
update after a failed coordinator refresh still reaches every entity. Diagnostics
that age without a read, such as connectivity and the last Modbus answer, share
one 10-second timer (`async_add_diagnostic_listener`) instead of one per
entity.

### Temperatures are not identical conceptually

Even if values may sometimes look the same on specific models:

- exhaust air temperature
- extract air temperature
- supply air temperature
- outdoor air temperature

represent different airflow positions in the system.

Do not assume identical semantics just because some models expose identical
values in practice. The gateway swaps `41000` and `41004`
([MELTEM.md](MELTEM.md#temperature-register-quirk)); the field mapping of
`Temperatures` in `device/components.py` maps the logical sensors to the
values actually seen.

## Profile detection

The integration can infer sensor capabilities reasonably well:

- humidity present -> `-F` or better
- CO2 present -> `-FC` or better
- VOC present -> `O/VOC-AUL`

Current limitation:

- the integration cannot reliably distinguish `M-WRG-S` from `M-WRG-II`
  automatically

The product registers `40002` / `40011` / `40021`
([MELTEM.md](MELTEM.md#product-registers-and-readable-islands)) are the best
current path to improve this. The [app catalog](APP_CATALOG.md#product-entries)
provides a matching M-WRG-II identifier and an unverified M-WRG candidate.
The integration displays these as hints and device model IDs, uses them to
preselect the matching series and warn on a series mismatch
(`flow_helpers.py`), and still requires user confirmation rather than selecting
a profile automatically.

That means:

- capability auto-detection is possible
- exact series selection still requires user confirmation

## Why the series is not auto-detected by forcing max airflow

A theoretical idea is:

- drive the fan to maximum
- observe whether it tops out at `97 m3/h` or `100 m3/h`

This is intentionally not implemented automatically.

Reasons:

- it would be intrusive and noisy
- it would visibly change the user's ventilation state during setup
- it is not a safe or polite default behavior

If implemented in the future, it should be:

- opt-in
- clearly labeled
- treated as a diagnostic action

## Model-specific airflow scaling

The UI works in `m³/h`, not in raw Modbus level units.

Current mapping:

- `M-WRG-II`: max airflow `100 m³/h`
- `M-WRG-S`: max airflow `97 m³/h`

Writes convert from UI airflow to raw Modbus values:

- raw register range is `0..200`
- conversion is series-dependent

## Setup flow notes

Important setup behavior:

- the connection type and endpoint are editable; USB discovery still
  pre-fills the serial device path
- users need to select the exact model profile manually
- setup previews are best-effort only
- the setup probe is intentionally minimal and reads product/capability
  registers only
- the config, options, and subentry flows share discovery, probing, and the
  profile form in `flow_helpers.py`

Known UX caveat:

- previews may be missing if the setup probe times out or a register does not
  answer quickly enough

## Config entries, units, and profile changes

Since config entry version `2.1` (current: `2.2`), the entry data holds the gateway connection
(a serial port for existing entries, or a transport type, host and TCP port);
every unit is a config subentry of type `unit` (`units.py`). Its title is the
unit's initial name, its unique ID is the Modbus address, and its data holds
the room key, address, profile, and the identity values of the setup probe.
Home Assistant shows each unit as its own entry under the gateway, with
**Add unit** (`subentry_flow.MeltemUnitSubentryFlow.async_step_user`) and
**Change profile** (`async_step_reconfigure`). The options flow
(`options_flow.py`) provides **Change request rate**, **Dashboard settings**
(toggling the built-in sidebar dashboard), **Building physics & ventilation
concept** (dwelling DIN 1946-6 targets, room volumes, and optional external
cold-surface temperature sensors), **Filter maintenance & reminders**
(intermediate inspection threshold and autumn pre-heating-season hint), and
**Rescan gateway units**, which
adds, updates, and removes unit subentries in one step. Before removing units
the gateway no longer reports, the `confirm_remove` step names them and
defaults to keeping missing units with unused addresses (while removing any
missing unit whose Modbus address was reassigned to another detected unit).
Deleting a unit subentry lets Home Assistant remove its device and entities.

The entities and the device of a unit belong to its subentry: the platforms
add them per unit with `config_subentry_id` (`entity.async_add_room_entities`).
Entity unique IDs are unique per integration, not per entry, so they include
the entry ID (`identifiers.room_entity_unique_id`); gateway entities already
did. Device identifiers stay `(DOMAIN, room key)` plus the app setup code,
because Home Assistant `2026.11` keeps device identifiers unique per config
entry. Units of a second gateway therefore no longer collide with the first;
lifting `single_config_entry` is a separate product decision.

An update listener reloads the entry when the gateway connection or unit subentries
differ from what setup used (`_setup_snapshot`). Request-rate, dashboard,
building-physics, and filter-maintenance settings apply live without a reload,
and a rescan that changes several units schedules one reload.
Flows that change a loaded entry therefore finish with `async_update_and_abort`
and leave the reload to the listener; for an entry that is not loaded they
reload directly.

Setup never probes the gateway for entity metadata:

- each unit's entities follow from its profile alone, derived on load, so
  entries from older releases gain new entities without a rewrite
- `entity.room_has_entity` is the only rule for which entity a unit has; the
  platforms create exactly those, and setup removes registry entries of every
  other one (`_async_remove_unsupported_entities`), so a profile with fewer
  capabilities loses its extra entities and user settings of the remaining
  ones survive reloads
- one-time schema changes run in `async_migrate_entry` (`migration.py`): `1.2` renamed the
  airflow-only `airflow_data_stale` entity to `data_health`, `1.3` moved the
  request rate to the options, `1.4` moved identity values out of the preview,
  and `2.1` moved every unit into a subentry, gave unit entities entry-scoped
  unique IDs, and moved the entities and devices to their subentries with all
  user settings; entity keys that releases before `4.0.0` stored with a unit
  are dropped then. `2.2` renamed the unit entity key `rf_fault_status` to
  `device_fault` (`40103`, named after the Meltem app) and moves existing
  entities to the new unique ID with their entity ID and settings
- devices of units no longer configured are removed on setup; unit devices are
  linked to the gateway device via `via_device_id`

A fresh setup should therefore not be needed for normal profile changes or
upgrades. Remove and re-add the config entry only when its stored data is
actually corrupt or when debugging a setup problem that cannot be reproduced
otherwise. Removing only the gateway device does not reset the config entry.

The gateway connection is changed with the reconfigure flow, which checks the
new endpoint before saving it. Network endpoint identity uses the normalized
hostname or IP address and port; switching transports preserves the entry ID.

A unit device also carries its app setup code as an identifier
(`identifiers.room_identifiers`). When units change addresses, for example
after being paired to the gateway again, a rescan stores each code with its new
address. Setup then removes codes a device no longer reports before the
platforms load, because Home Assistant rejects device info whose identifiers
belong to another device and drops every entity of that unit. A rescan also
drops a stored code of a unit it could not probe when another unit now reports
that code, and a code stored for several units identifies none of them until
the next rescan. A rescan reserves the room keys of all matched units before it
names new ones: a new unit at a moved unit's old address gets a suffixed key
instead of taking over the moved unit's subentry, device, and entities.

### Repair issues

- `new_units.py`: the coordinator reads the gateway's unit list about five
  minutes after startup and then hourly, as an `OptionalGatewayRead` without an
  entity consumer, and raises a fixable `new_units_found` issue (`repairs.py`,
  `NewUnitsRepairFlow`) while the gateway reports addresses that have no unit
  subentry. The profile cannot be detected reliably, so units are never added
  without the user. This read uses `discover_gateway_nodes(strict=True)`: a
  check the gateway does not answer raises instead of returning an empty list,
  which would delete the issue and with it the user's "Ignore".
- `missing_sensors.py`: see
  [Read health and write confirmation](#read-health-and-write-confirmation).

Both are non-persistent and linked to the config entry (and, for
`missing_sensors.py`, to the unit's config subentry), so Home Assistant
removes them with the entry or subentry. Unloading the entry keeps them:
deleting an issue would also delete the user's "Ignore", and reloads are
frequent (every unit change or rescan). Instead, `NewUnitIssue.restore` drops
newly configured addresses on startup before the first unit-list check updates
or removes the new-unit issue, and `MissingSensorIssues.restore` migrates
legacy per-sensor issues, deletes issues of units or sensors that are no longer
configured, and takes over the active ones until a reading decides about them.

## Self-test and issue reporting

- **Per-unit self-test (`self_test.py`):** `SelfTestRunner` exercises selected
  units sequentially through balanced `20`, `50`, and `80 m³/h` targets
  (`SELF_TEST_STEPS`, giving `30 m³/h` steps clear of the `HW-16` deadband
  while staying within both `M-WRG-S` and `M-WRG-II` airflow limits). Each
  preflight and settle poll uses
  `coordinator.async_refresh_room_for_self_test`, which runs
  `RefreshPlan.only(refresh_airflow=True, refresh_status=True)` so existing
  `TestRequestShapes` register blocks stay unchanged. Cooperative cancellation
  uses an `asyncio.Event` (`_cancel_event`) checked between writes and during
  settle waits rather than cancelling an in-flight Modbus write, avoiding
  `HW-8` staged-register frame corruption. After any write to a unit, a
  `finally` block unconditionally restores the captured preset, sensor mode,
  off state, or manual airflow within `SELF_TEST_RESTORE_TIMEOUT_SECONDS`
  (`15 s`), and entry unload awaits cooperative shutdown before closing the
  link.
- **Prefilled GitHub issue URL (`issue_report.py`):** `build_issue_report_url`
  builds a strictly redacted bug-report link purely from in-memory coordinator
  state (zero Modbus I/O). `manifest.json` version and validated GitHub
  `.../issues/new` URL are cached via `lru_cache`, while Home Assistant's
  `installation_type` is fetched asynchronously once during setup
  (`async_cache_installation_type`) and read synchronously from `hass.data`.
  Unit names are replaced with deterministic anonymized labels (`Unit 1 (#2)`),
  secrets and private names are scrubbed via `connection_secrets` and
  `redact_error`, and URL construction applies progressive compaction plans
  followed by a binary-search hard trim (`_hard_trim_to_limit`) to guarantee
  the encoded URL never exceeds `MAX_ISSUE_URL_LENGTH` (`4096` characters).

## Built-in Lovelace dashboard and custom cards

The integration ships a self-contained **Thin-JS / Fat-Python** Lovelace
frontend (`custom_components/meltem_ventilation/frontend/` + `frontend/`),
requiring no external HACS frontend resources:

- **Strict Modbus-bus protection:** Every WebSocket payload builder under
  `custom_components/meltem_ventilation/frontend/widgets.py`
  (`widgets_overview.py`, `widgets_climate.py`, `widgets_config.py`,
  `widgets_maintenance.py`) and every dashboard/export builder in
  `custom_components/meltem_ventilation/frontend/dashboard.py` reads strictly
  from in-memory coordinator state (`safe_data`, `rooms`, `device_config`,
  `write_confirmations`, `transport_diagnostics()`, `cumulative_diagnostics`)
  and Home Assistant registries. Builders never issue Modbus requests and never
  enable disabled-by-default on-demand entities (`gateway_connected_devices`,
  `gateway_uptime`, `gateway_rf_*`, `external_input_*`, `operating_hours`,
  `fan_motor_hours`, `rf_*`, cumulative counters, or thermal power/energy).
  Those values appear automatically only while the corresponding entity is
  enabled in Home Assistant.
- **Permission boundaries & WebSocket surface:** `frontend/ws_api.py` registers
  **43** `meltem_ventilation/*` WebSocket commands in total: **21** strictly
  read-only commands (1 dashboard configuration command, 10 one-shot card
  queries, and 10 push subscriptions) that perform zero Modbus I/O, **2**
  public active-user cross-ventilation favorite commands
  (`meltem_ventilation/save_cross_vent_favorite`,
  `meltem_ventilation/delete_cross_vent_favorite`), plus **20** admin-only
  commands (**2** zero-Modbus-I/O integration-settings read/subscribe commands
  `meltem_ventilation/integration_settings` &
  `meltem_ventilation/subscribe_integration_settings`, plus **18** control,
  configuration, commissioning, and maintenance mutations including
  `meltem_ventilation/set_integration_settings`,
  `meltem_ventilation/start_self_test`, `meltem_ventilation/cancel_self_test`,
  `meltem_ventilation/start_unit_pairing`,
  `meltem_ventilation/cancel_unit_pairing`,
  `meltem_ventilation/complete_unit_pairing`,
  `meltem_ventilation/unbind_unit`,
  `meltem_ventilation/sync_gateway_time_settings`,
  `meltem_ventilation/reboot_gateway`,
  `meltem_ventilation/acknowledge_filter_check`,
  `meltem_ventilation/set_unit_settings`,
  `meltem_ventilation/sync_device_settings`,
  `meltem_ventilation/copy_device_settings`,
  `meltem_ventilation/refresh_schedule`,
  `meltem_ventilation/save_schedule_point`,
  `meltem_ventilation/delete_schedule_point`,
  `meltem_ventilation/clear_schedule`, and
  `meltem_ventilation/copy_schedule`). All commands validate bounded inputs
  with `probatio`, re-evaluate `connection.user.is_admin` on every build/push,
  and suppress admin config URLs, raw error strings, `"pairing"` payloads, and
  writable unit-setting entity IDs for non-admins; `set_unit_settings` writes
  canonical native values (`°C`, `m³/h`, `min`, `s`, `ppm`, `bool`) to prevent
  HA imperial-unit conversion corruption. Backend writes to configuration
  entities, diagnostic counter resets, gateway soft-reboot, timezone sync, and
  dashboard config exports also enforce `Unauthorized` for authenticated
  non-admin users (see [SECURITY.md](../../SECURITY.md)).
- **Typed wire contracts & coalesced push updates:**
  `custom_components/meltem_ventilation/frontend/schemas.py` (`TypedDict`) is
  compiled into `frontend/src/generated/ws_types.ts` by
  `tools/generate_ws_types.py` (`make ws-types`). All **11** card payload
  schemas propagate gateway connectivity (`gateway_connected: bool | None`, or
  `gateway.connected` on `SystemHealthPayload`) so cards distinguish a
  whole-gateway disconnect from an isolated offline unit, and
  `SystemHealthGatewayPayload` / `SystemHealthUnitPayload` expose a structured
  `TransportErrorKind` classification (`last_job_error_kind`,
  `last_room_error_kind`) alongside admin-gated redacted raw error strings.
  `custom_components/meltem_ventilation/frontend/subscriptions.py`
  (`FrontendBroker`) shares coalesced 50 ms push streams across browser tabs,
  deduplicates semantic payloads with Blake2b (ignoring volatile
  `server_now_utc`), and scopes pushes by fine-grained `FrontendUpdateTopic`,
  config entry, and (for single-room cards) unit key; static card labels live
  in per-card generated TypeScript bundles rather than WebSocket payloads.
- **Code-splitting & Card Picker metadata:** `frontend/build.mjs` compiles
  TypeScript + Lit into a tiny uncached strategy/lazy-shell entry bundle
  (`meltem-ventilation-strategy.js`, loaded with `?v=<manifest.version>-<sha256>`)
  and content-hashed immutable chunks under
  `custom_components/meltem_ventilation/frontend/bundle/chunks/` for all **12**
  custom cards (`meltem-room-card`, `meltem-house-control-card`,
  `meltem-cross-ventilation-card`, `meltem-heat-recovery-card`,
  `meltem-climate-chart-card`, `meltem-climate-matrix-card`,
  `meltem-integration-settings-card`, `meltem-unit-settings-card`,
  `meltem-schedule-card`, `meltem-device-config-hub-card`,
  `meltem-filter-maintenance-card`, `meltem-system-health-card`), plus the
  lazy-loaded code-split native Shadow-DOM `<mv-pairing-dialog>` at
  `frontend/src/components/pairing_dialog.ts` ([ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs)),
  with `frontend/src/cards/schedule/` and
  `frontend/src/cards/device_config_hub/` implementing the unified 24 h
  schedule editor and whole-house comparison hub.
- **Live sidebar toggle & editable export:** `CONF_SHOW_SIDEBAR_DASHBOARD`
  (`options_flow.py`, default `True`) synchronizes the `/meltem-ventilation`
  panel live (`async_sync_sidebar_dashboard`) without triggering a config-entry
  reload or interrupting Modbus polling. `meltem_ventilation.export_dashboard_config`
  (`SupportsResponse.ONLY`) exports the generated dashboard or any single view
  (`overview`, `cross-ventilation`, `climate`, `maintenance`, `settings`,
  `device-config`, or `room`) as editable YAML or JSON.
- **Bilingual (`en` / `de`) parity & verification:** Integration translations
  (`strings.json`, `translations/{en,de}.json`) and card catalogs
  (`locale/{en,de}.json` → `frontend/src/generated/i18n/*.ts`) are kept in
  strict key and placeholder parity by `tools/sync_translations.py`
  (`make i18n-check`). Frontend checks (`make js-check` and `make test-browser`)
  run Biome, `tsc --noEmit`, esbuild, Vitest (2-tier V8 coverage floors in
  `vitest.config.ts`: `92/90/92/92` aggregate and `80/80/80/80` per-file,
  excluding `*-styles.ts`, `types.ts`, and `generated/**`), and real Chromium
  browser tests (including cross-card `device-config` sibling coordination,
  dirty-draft protection, WCAG 2.2 AA contrast, Forced Colors, custom themes,
  200 % text zoom, RTL, and `320px`/`360px`/`1280px` reflow checks).
  Visual and accessibility standards live in
  [UI_STYLE_GUIDE.md](UI_STYLE_GUIDE.md).

## USB discovery

The current USB matcher is based on real hardware observations:

- `vid`: `10AC`
- `pid`: `010A`
- `manufacturer`: `Honeywell`
- `description`: `Modbus`

This is good enough for development, but it may still match a generic USB/Modbus
bridge in some environments.

## Important files

The repository layout is documented in [AGENTS.md](../../AGENTS.md#repository-map).

## Tests

The test suite runs against a real Home Assistant test environment provided by
`pytest-homeassistant`, which requires Python 3.14. Modbus
traffic runs against `modbus_connection.mock.MockModbusConnection`, an
in-memory register bank, so the request shapes, the retry policy, and the
decoding are tested together. It covers the Modbus layer, the coordinator,
and every entity platform, including:

- request parity with the blocks the pymodbus client read
- the retry policy: one retry, the quiet window before recycling the link,
  gateway errors
- setup and unload through Home Assistant's real `modbus` integration on an
  in-memory link, including the release of the port
- Home Assistant fan, number, select, and switch services through the entity,
  coordinator, and in-memory link, including successful readback and rejected
  writes, plus a lost response after an applied write
- gateway-backed discovery via `43901` / `43902..`
- minimal setup-time capability probing
- balanced airflow derivation and per-profile scaling
- target-level scaling during room-state reads
- `NaN` and out-of-range sentinel filtering for temperature and air-quality reads
- scheduler job construction and due-job selection
- coordinator write-then-refresh behavior, optimistic state, transport backoff
- mixed read failures and responses within and across groups, skipped backed-off
  registers, recovery, and read-health freshness and availability boundaries
- a shared-link outage followed by per-room `0x05` responses and staggered
  recovery, using a controlled clock and Home Assistant entity states
- setup metadata repair, profile-aware entity cleanup, cancellation during
  setup, and serial unload synchronization, including a queued write, shutdown
  errors, and persisted diagnostics
- interrupted multi-register writes, including lost responses after the write
  was applied, cancellation, and a complete subsequent write sequence
- control-setting range and manufacturer-step normalization
- config-flow helper functions for defaults and room mapping
- the unit subentry flows, the migration to subentries, and the reload on unit
  changes
- entity creation per model profile across all platforms, and that every unit
  entity keeps its registry entry across reloads
- snapshots of every entity and of the diagnostics download
  (`test_snapshots.py`; regenerate with `pytest --snapshot-update` after an
  intended change and review the diff)
- the link settings in `tools/_link.py` against `const.py`

On POSIX, the separate RTU protocol tests connect the real tmodbus client to a
local pseudo-terminal simulator with separate per-unit register maps. They
exercise reads, writes, unknown registers, exception frames, fragmented,
missing, truncated, corrupted, delayed, and mismatched responses, retries,
and reconnection. Home Assistant fan service tests also run through its shared
Modbus integration and the real RTU client to the simulated serial device.
The tests exercise the local read quarantine: a read during the pause sends no
request, and late replies that arrive during the pause are discarded before
the next request. A late reply that arrives only after the pause, while the
next request of the same length is open, would still be accepted; the tests do
not cover that case, which the pause can make less likely but not prevent.
They do not prove safety across reloads or for other holders of the
shared connection, as described above.
A write whose reply was lost may likewise have been applied more than once.
These tests do not establish that repeated writes are harmless on physical
hardware or that the simulated post-write readback models the physical latch.
They are skipped on Windows. Neither simulator establishes physical gateway
behavior; live validation and its safety rules remain in
[HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md) and
[LIVE_GATEWAY_TESTS.md](LIVE_GATEWAY_TESTS.md).

The platform tests use `common.mock_coordinator()`, a `create_autospec` of
the coordinator, so a renamed or removed coordinator member fails them. The
scheduler tests drive single steps of a real coordinator through the helpers in
`common.py` (`run_job`, `run_tick`, `skip_startup`, `allow_next_read`), the one
place that reaches into its internals for that.

CI (`.github/workflows/ci.yml`) enforces the following jobs behind `CI Gate`,
alongside the separate `.github/workflows/codeql.yml` workflow:

- **Detect Changes & Hygiene:** runs `python3 -m tools.check_changed --hygiene`
  (verifying `codeql.yml`, 40-char commit-SHA pinning on all GitHub Actions,
  and executable bits), classifies changed PR scopes (`ha_meta`, `python`,
  `docs_only_py`, `frontend`, `frontend_browser`, `docs`), and emits a
  non-blocking hint if UI or locale files changed without refreshing
  screenshots.
- **Ruff:** `ruff format --check` and `ruff check` across `custom_components`,
  `tests`, and `tools`.
- **Pytest:** when `python == true`, runs `mypy --strict` (configured in
  `pyproject.toml`) across `custom_components/meltem_ventilation`, `tests`, and
  `tools`, plus parallel `pytest` with the `>= 94%` branch coverage gate. On
  docs-only PRs (`python == false` and `docs_only_py == true`), runs the fast
  PR-blocking `pytest tests/tooling/test_docs_links.py` suite (relative links,
  GFM heading anchors, and `ADRS.md` reference integrity) without spinning up
  the full Home Assistant suite.
- **Frontend JS:** `tools/generate_ws_types.py --check`,
  `tools/sync_translations.py --check`, Biome (`format:check`),
  `tsc --noEmit`, non-mutating `build:check`, JS syntax check, Vitest with V8
  coverage gates, and `markdownlint-cli2` (`lint:md`).
- **Frontend Browser (Chromium):** real-Chromium Vitest Browser Mode suite
  (`vitest.browser.config.ts`) checking Lit layout, RTL, hover states, and
  overflow at mobile and desktop widths.
- **Hassfest, Marketplace Validation (HACS) & CodeQL:** manifest/translation
  validation, HACS integration checks, and GitHub Actions, Python, and
  JavaScript/TypeScript CodeQL static analysis (`codeql.yml`).

Two separate, non-blocking scheduled workflows (triggering only on `schedule`
and `workflow_dispatch`, never blocking `main` or PRs) provide early warning:

- **HA Beta/Dev Compatibility (`.github/workflows/ha-compat.yml`):** weekly
  compatibility check against the latest Home Assistant beta (and optional
  `dev` on dispatch), running `pytest`, `hassfest`, and the Chromium browser
  suite and reconciling at most one open tracking issue per HA version (or one
  rolling issue for `dev`) via `tools/scheduled_ci_helpers.py`.
- **Docs Link Check (`.github/workflows/link-check.yml` + `.lychee.toml`):**
  weekly `lychee` scan across root `*.md` files and `docs/` (including
  manufacturer PDFs in `docs/dev/reference/`), reconciling one single tracking
  issue on broken links and closing it automatically on recovery.

### Developer workflow & tooling

Common local `Makefile` targets:

- `make sync`: formats Python and TypeScript first (`format`), then
  regenerates `ws_types.ts`, `translations/en.json`, and
  `frontend/src/generated/i18n/*.ts`, and rebuilds the frontend bundle.
- `make check` / `make check-ai` / `make check-changed` / `make check-full`:
  parallel local CI mirrors (`check-ai` uses compact output, `check-changed`
  runs only affected scopes, `check-full` adds real-Chromium browser tests).
- `make pre-push` / `make install-hooks`: 2–3 s sanity gate (`lint`, `hygiene`,
  `i18n-check`, `ws-types-check`, Biome, `build:check`).
- `make ws-types` / `make ws-types-check`, `make i18n-sync` / `make i18n-check`,
  `make hygiene`, `make js-check`, `make test-browser`, `make docs-lint`.
- `make deploy-check` / `make deploy` / `make deploy-official`: safe local HA
  deploy, rollback, and official GitHub Release restore via `tools/deploy_ha.py`.
- `make screenshots` / `make screenshots-debug`: regenerate README/docs shots
  (`docs/images/screenshots/`) or capture responsive + graded fixture debug
  shots into git-ignored `tmp/screenshots-debug/<fixture>/` (supports
  space-separated `DEBUG_FIXTURES`, comma-separated `DEBUG_BREAKPOINTS`, and
  `DEBUG_THEMES` overrides).

Key automation scripts:

- `tools/check_changed.py`: single source of truth for `--hygiene` (CodeQL,
  action SHA pins, executable bits), single-pass CI scope classification and PR
  screenshot staleness hints (`--github-output`, including `docs_only_py`), and
  `make check-changed`.
- `tools/scheduled_ci_helpers.py`: pure-stdlib helpers for resolving HA
  beta/dev targets, packing bounded log/lychee reports, and marker-based
  GitHub tracking-issue upsert/close in the scheduled workflows.
- `tools/deploy_ha.py` (`make deploy-check` / `make deploy` /
  `make deploy-official`): streamlined single-file CLI for local HA deploys and
  official GitHub Release restores.
- `tools/capture_screenshots.py` (backed by `tools/_screenshots/{fixtures,seeding,imaging}.py`,
  `make screenshots` / `make screenshots-debug`): boots a deterministic local
  Home Assistant demo instance backed by `RtuTcpMockGateway` using
  `.venv-screenshots` (installed from the `screenshots` dependency group in
  `pyproject.toml` via `SCREENSHOT_PYTHON`), encodes lossless WebP screenshots
  across CPU cores with `ProcessPoolExecutor`, audits dark-mode bottom margins
  (`[WARN: >80px blank bottom]`), and prints the last 50 lines of
  `capture-hass.log` on failure. Supports `--fixture {default,minimal,full,states}`
  (graded equipment-level fixtures: standard 3-unit README demo, single-unit
  base `M-WRG-S`, 5-unit multi-climate with `ii_fc_voc` + matrix card +
  optional thermal/230 V entities, and 3-unit operational stress states),
  `--theme {both,light,dark}`, `--only PATTERN` (repeatable or comma-separated),
  `--optimize-only`, `--quantize` (lossy q=88), `--out-dir DIR`,
  `--responsive-dir DIR`, `--breakpoints LIST` (comma-separated subset of
  `mobile-360`, `mobile-390`, `mobile-412`, `tablet-768`, `tablet-1024`,
  `desktop-1280`; defaults to all six when `--responsive-dir` is given), and
  `--responsive-only` (skips writing desktop README shots). A hard CLI safety
  guardrail refuses to write any non-default `--fixture` into
  `docs/images/screenshots/`, requiring `--responsive-only --responsive-dir` or
  `--out-dir` outside `docs/images/screenshots/`.

See `CONTRIBUTING.md` for environment setup, the test commands, and the
Windows-specific workarounds.

## Suggested debugging workflow

If something breaks:

1. Verify the integration loads at all.
2. Check logs:

   ```bash
   ha core logs | grep meltem_ventilation
   ```

3. Confirm scan results.
4. Confirm the correct connection type and endpoint are configured.
5. Confirm the correct model profiles were chosen.
6. Only then investigate individual register behavior.

Useful local tools in this repo (async, on `modbus-connection` with tmodbus
since `4.0.0`; any earlier commit has the pymodbus versions):

- `tools/benchmark_gateway.py`
  compares different request patterns, gaps, block-read candidates, and
  per-register read profiles (`--scenario profile`) against a locally attached
  gateway; the gap is slept outside the measured latency
- `tools/benchmark_integration_like.py`
  drives the integration's own client through scheduler-like loops and write
  experiments
- `tools/raw_requests.py`
  sends single requests to one unit (or bridge registers on `--slave 1`) and
  prints the answer or exception class with its latency
- `tools/count_requests.py`
  runs the integration's client with refresh plans and counts the requests per
  unit, including retries

The tools run without Home Assistant and keep their own copy of the link
settings in `tools/_link.py`; `tests/tooling/test_tools.py` keeps it in line with
`const.py`. Run them as modules from the repository root, e.g.
`python -m tools.raw_requests --help`. `tools/write_registers.py` stops at the
first failed write unless `--keep-going` is given, so a trailing apply never
activates a half-written sequence.

## Things to be careful with in future changes

- Do not remove request pacing unless you have tested the gateway thoroughly.
- Do not make polling user-configurable again without a strong reason.
- Be careful when touching scan timing; it can affect how many devices are found.
- Use `41100..41102`, not the write-side `41120..41122`, for current mode state.
- Keep `M-WRG-S` and `M-WRG-II` airflow scaling separate.
- Compute entity state in plain `@property` overrides, as Home Assistant Core
  does; a `cached_property` override would freeze the value between coordinator
  updates.
