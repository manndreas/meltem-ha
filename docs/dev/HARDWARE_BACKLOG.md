# Hardware Verification Backlog

Open findings from code review and live testing that still need verification on
an `M-WRG-GW` gateway and real `M-WRG` units. How to measure each item is
documented in [LIVE_GATEWAY_TESTS.md](LIVE_GATEWAY_TESTS.md).

Completed hardware items (`HW-1`, `HW-2`, `HW-3`, `HW-5`, `HW-8`, `HW-9`,
`HW-12`, `HW-13`, `HW-14`, `HW-16`) have been retired from this backlog; their
established behaviour and decisions live in [MELTEM.md](MELTEM.md),
[DEVELOPER.md](DEVELOPER.md), and [ADRS.md](ADRS.md) (with historical raw
captures preserved in git history).

Related documents:

- `docs/dev/reference/` — manufacturer reference extracted from the Meltem documents
- `docs/dev/MELTEM.md` — observed register behaviour and traced register writes
- `docs/dev/DEVELOPER.md` — implementation notes and the decisions behind them
- `docs/dev/TECHNICAL_DEBT.md` — architectural, tooling, protocol, and UX backlog (`TD-xx` / `UX-xx`)
- `docs/dev/IDEAS.md` — open feature ideas and exploratory concepts (`#n`)
- `docs/dev/LIVE_GATEWAY_TESTS.md` — test plan for live-gateway measurements

Status legend: `open` (needs measurement), `in progress` (code changed, live
validation pending), `parked` (measured, decision deferred).

## Open Items Summary

| ID | Status | Topic |
| --- | --- | --- |
| [`HW-4`](#hw-4--units-that-reject-the-five-register-mode-block) | `in progress` | Controlled `M-WRG-S` & sensor-mode (`41100..41106`) validation |
| [`HW-6`](#hw-6--verify-the-reduced-read-and-retry-pattern) | `open` | Live validation of reduced read/retry pattern and silent-unit handling |
| [`HW-7`](#hw-7--validate-the-tmodbus-transport-on-the-real-gateway) | `open` | Post-release `tmodbus` transport validation (Busy `0x06`, full soak, competing hub) |
| [`HW-10`](#hw-10--merged-air-quality-block-on-sensor-equipped-units) | `in progress` | Air-quality block register survey on `-F`, `-FC`, and `O/VOC-AUL` hardware |
| [`HW-11`](#hw-11--rtu-over-tcp-through-a-real-bridge) | `open` | Sustained RTU-over-TCP validation through a real hardware bridge |
| [`HW-15`](#hw-15--verify-reliable-modbus-tcpmbap-operation) | `open` | Dedicated MBAP-to-RTU bridge validation and `0x0A`/`0x0B` exception handling |
| [`HW-17`](#hw-17--can-home-assistant-set-a-real-key-4-supply-only--extract-only-mode) | `open` | Verify whether Home Assistant can set a real "Key 4" supply/extract-only mode |

---

## HW-4 — Units that reject the five-register mode block

Priority: low
Status: in progress
Affected code: `const.MODE_STATUS_SENSOR_MODE_TO_RAW_VALUE`,
`device/components.ModeStatus`, `modbus_client._read_mode_block`

### Current implementation

All supported `M-WRG-S` and `M-WRG-II` profiles read current mode state from
read-only `41100..41106`; `41120..41124` are used for writes only (and a single
bounded `41121` confirmation read after a balanced manual airflow write).
Direct register captures (`R-9`, `W-5`, `H-2`, `R-12`) are from `M-WRG-II`,
where pre-write reads of `41120×5` returned `0x05` and `41100×3` / `41100×7`
answered reliably across power cycles. A user reported normal operation across
seven `M-WRG-S` and one `M-WRG-S/Z-T-F` unit without dedicated test runs
([MELTEM.md](MELTEM.md#read-only-mode-status-at-4110041102)).

### Remaining validation

- **Controlled `M-WRG-S` register capture (`R-12` / `W-17`):** verify the
  `41100..41106` status map and balanced write confirmation on real `M-WRG-S`
  hardware. Since `4.1.0` there is no fallback to set registers.
- **Sensor-mode subcodes (`W-13`):** the read-side codes `48` (automatic),
  `112` (humidity control), and `176` (CO2 control) — plus app-listed `80`,
  `144`, `208` ([APK_ANALYSIS.md](APK_ANALYSIS.md#mode-buttons-and-displayed-state))
  — come from static sources; verify on sensor-equipped `-F` / `-FC` units via
  [W-13](LIVE_GATEWAY_TESTS.md#w-13--sensor-control-modes).

---

## HW-6 — Verify the reduced read and retry pattern

Priority: medium
Status: open
Affected code: `modbus_client._read_mode_block`, `device/transport.py`,
`polling.PollJob.interval`

### Observation (HW-6)

Three bus-saving choices were made ahead of full multi-day hardware validation:

1. Routine mode polling reads `41100..41106` rather than `41120..41124`.
2. `TransportPolicy` retries idempotent reads/writes at most once (`no_retry`
   on non-idempotent commands).
3. A unit silent beyond `ROOM_SILENT_AFTER_SECONDS` is throttled to
   `SILENT_ROOM_POLL_SECONDS`.

In the controlled `H-1` run on 2026-10-14 (slave `4` physically powered off for
5 min), all 480 jobs succeeded without timeouts because the gateway kept
returning cached `60/60 m³/h` responses; link-loss detection via `40100..40101`
was later verified in `H-14` ([MELTEM.md](MELTEM.md#reads-while-a-unit-is-powered-off)).

### What to measure (HW-6)

1. Confirm status-block parity after balanced, unbalanced, and preset changes
   ([R-12](LIVE_GATEWAY_TESTS.md#r-12--read-only-mode-status-map),
   [W-10](LIVE_GATEWAY_TESTS.md#w-10--unbalanced-write-and-readback)).
2. Run a clean 24-hour soak with all units online and inspect transient failure
   rates ([T-10](LIVE_GATEWAY_TESTS.md#t-10--24-hour-soak),
   [H-9](LIVE_GATEWAY_TESTS.md#h-9--real-home-assistant-instance)).
3. Confirm silent-unit throttling protects neighboring units' responsiveness
   ([T-5](LIVE_GATEWAY_TESTS.md#t-5--silent-address-in-the-integration-client),
   [H-1](LIVE_GATEWAY_TESTS.md#h-1--powered-off-unit)).

### Candidate solutions (HW-6)

- **A — keep the changes** if all three measurements are clean.
- **B — add a second retry** in `TransportPolicy` if soak logs show avoidable
  transient read failures.
- **C — investigate the status map** if step 1 shows mismatched values.

---

## HW-7 — Validate the tmodbus transport on the real gateway

Priority: high (post-release validation)
Status: open
Affected code: `device/transport.py`, `device/components.py`,
`modbus_helpers.prepare_unit`, `modbus_client._poll`,
`modbus_client._read_mode_block`

### Observation (HW-7)

Version `4.0.0` moved transport onto Home Assistant's shared `modbus-connection`
(`tmodbus`) client. Key behaviors left open until observed on live hardware:

- **Code `0x0A`/`0x0B` for a powered-off unit:** silent units currently end a
  job on timeout, whereas gateway-path exceptions continue the job.
- **Busy (code `0x06`):** `tmodbus` retries internally up to 60 s while holding
  `_gateway_lock`.
- **Delayed responses after a read timeout:** the 5-second per-unit read pause
  cannot quarantine other consumers sharing the port
  ([DEVELOPER.md](DEVELOPER.md#transport-home-assistants-shared-modbus-connection)).
- **Competing-hub port conflicts & clean 24-hour soak** on the `41100..41106`
  status path.

Tests per measurement are listed under
[HW-7 post-release validation](LIVE_GATEWAY_TESTS.md#hw-7--post-release-tmodbus-validation).

### Partial measurement: HW-7 on 2026-10-02

- **Benchmarks & gap sweep:** `tmodbus` completed 1,440 alternating requests
  with zero errors (mean `15.8 ms`, p95 `15.9..16.8 ms`, faster than the
  `18.6..19.5 ms` pymodbus baseline). Gap `0` timed out in `T-3`; positive gaps
  `0.05..0.3 s` passed 60/60.
- **Silent & powered-off units (`G-5`, `T-5`, `H-1`):** unconfigured slave `8`
  timed out in `~0.8 s` with `link_recycles = 0`; no Busy (`0x06`) errors
  appeared.
- **24-hour soak (`T-10`):** 8,640 rounds over 24 h 1 min completed with zero
  transport timeouts, protocol errors, Busy responses, or link recycles
  (`link_recycles = 0`), though the old set-register mode reads returned known
  `0x05` exceptions before the switch to `41100..41106`.

### Follow-up measurements on 2026-10-09

Live six-node (`/dev/ttyACM0`, slaves `[3, 2, 4, 5, 7, 6]`) follow-up (raw
captures preserved in git history):

- Direct `tmodbus` scenarios completed 720 requests cleanly (mean
  `15.6..15.8 ms`); `T-3` passed 60/60 at `0.05..0.3 s`.
- `T-7` port locking passed (20/20 reopens after release).
- `H-9` (`4.0.1` at `3 req/s`) verified progressive startup across three Core
  restarts with zero timeouts or link recycles
  ([MELTEM.md](MELTEM.md#home-assistant-startup-on-2026-10-09)).
- `H-3` USB disconnect reopened `/dev/ttyACM0` automatically, with staggered
  per-room `0x05` recovery over several minutes
  ([MELTEM.md](MELTEM.md#usb-disconnect-and-port-recovery-on-2026-10-09)).

### H-3 USB reconnect retest on 2026-10-15

After a 61-second USB disconnect (`01:44:07`–`01:45:08 CEST`), `/dev/ttyACM0`
re-enumerated cleanly; all six flow groups initially returned `0x05` and
recovered automatically within `1 min 49 s` to `9 min 51 s` (all healthy at
`01:55:51`).

### H-3 USB reconnect follow-up on 2026-10-15 at 11:19 CEST

After a 2 min 30 s USB disconnect (`11:19:19`–`11:21:49 CEST`), all six units
recovered automatically (`link_recycles = 0`, `consecutive_timeouts = 0`), with
units `2` and `3` taking over 5 minutes to clear `0x05` on `41020×2`.

#### Passive read-health observation after reconnect

A 10-minute passive observation window (`11:42:18`–`11:52:19 CEST` at `4 req/s`)
recorded 459 group updates with zero failures, stale flags, or log errors.

### H-3 raw reconnect trace on 2026-10-15 at 12:41 CEST

A `30.9 s` read-only USB disconnect (`12:41:34`–`12:42:05 CEST`) captured raw
RTU traffic through full recovery (`12:49:34 CEST`, slowest first airflow
success `7 min 16 s` after re-enumeration).

#### RTU request and response correlation

All `1,676` reassembled request/response pairs passed CRC and framing checks.
During recovery (`627` transactions), `193` `0x05` exceptions occurred on
`41020×2` (`137`), `41004×2` (`25`), `41016×3` (`26`), and `41100×3` (`5`),
with `0` on `40101×1`; once a block/slave answered once, all `730` subsequent
transactions were exception-free (`link_recycles = 0`).

#### Passive read-health observation after 12:41 raw trace

A subsequent 10-minute `/api/states` window (`13:29:16`–`13:39:16 CEST`, 458
group updates) recorded zero failures or stale transitions.

### H-3 `v4.1.1` tag comparison on 2026-10-15 at 14:38 CEST

Repeating the 32 s USB unplug/replug against archived tag `v4.1.1` produced the
same gateway-side `0x05` staggered recovery pattern (`43 s` to `9 min 21 s`,
`0` exceptions on `40101×1`, `1,239` valid RTU pairs), confirming no code
regression. The `H-3` campaign is closed for this round; the rare manual
unplug/replug recovery delay is operationally accepted.

### T-3 50-ms repeat on 2026-11-03

Read-only `benchmark_gateway` (`airflow_block`, slaves `2..7`, `0.05 s` sleep)
completed 60/60 reads cleanly (mean `16.8 ms`, p95 `17.4 ms`). The integration
retains `REQUEST_GAP_SECONDS = 0.1 s` as its completion-to-start safety floor.

### Current disposition

- **Still open for HW-7:** Busy (`0x06`) behavior on real hardware, competing
  shared-port hub conflict test, and a clean 24-hour soak on the `41100..41106`
  mode-status path.

### Candidate solutions (HW-7)

- **A — leave the transport unchanged** once the remaining checks confirm no
  regression.
- **B — tune** `REQUEST_GAP_SECONDS`, `FIXED_TIMEOUT`,
  `TRANSPORT_DISCONNECT_AFTER_TIMEOUTS`, or `TRANSPORT_LINK_QUIET_SECONDS`.
- **C — skip the rest of a job on code `0x0A`/`0x0B`** if a powered-off unit
  reports those exceptions.
- **D — cap jobs/writes with `asyncio.timeout`** if gateway Busy (`0x06`)
  retries ever stall the UI.

---

## HW-10 — Merged air-quality block on sensor-equipped units

Priority: medium
Status: in progress (an `M-WRG-S/Z-T-F` refused the merged block; the user
reports all sensors working again on `5.1.0`, while `T-12` single-register
validation remains open)
Affected code: `device/components.AirQuality`, `device/components.ExtractAirQuality`,
`device/device.MeltemRoomDevice` (`supply_air_quality`),
`modbus_client._due_fields`, `const.READ_GROUP_ENTITY_KEYS`

### Observation (HW-10)

Version `5.0.0` merged extract humidity/CO2/VOC, supply temperature, and supply
humidity into a single `41006..41011` (`41006..41013` on `O/VOC-AUL`) read. A
merged block fails as a whole if a unit refuses any unequipped register inside
the span.

### Field report on 2026-11-06

A user reported missing temperature and humidity sensors on an `M-WRG-S/Z-T-F`
unit (slave `7`, `M-WRG-S (-F)` profile, version `5.0.0`): the merged
`41006×6` read returned exception `0x05` on every attempt, making the entire
`temperature` group fail even though `41000×6` answered normally.

### Field report follow-up on 2026-11-06

After updating to `5.1.0`, the user confirmed all sensors on the
`M-WRG-S/Z-T-F` worked again. No per-register `T-12` dump was captured, so the
exact refusing register (`41007` vs. `41008`) remains unknown.

### Current implementation (HW-10)

- `-F` and `-FC` profiles use split reads (`41006:1` or `41006:2`, `41009:2`,
  `41011:1`), and air-quality entities live in a separate `air_quality` read
  group so a refused AQ read never invalidates `temperature`.
- `O/VOC-AUL` reads `41009:2` separately and retains `41006..41013` until real
  `O/VOC-AUL` hardware is measured.

### What to measure (HW-10)

Run [T-12](LIVE_GATEWAY_TESTS.md#t-12--merged-air-quality-block-on-sensor-units)
on real `-F`, `-FC`, and `O/VOC-AUL` units to identify the exact refused
register(s) and confirm `O/VOC-AUL` block behavior.

---

## HW-11 — RTU over TCP through a real bridge

Priority: medium
Status: open
Affected code: `gateway_connection.RtuTcpGatewayConnection`, `config_flow.py`,
`flow_helpers.py`, `modbus_helpers.detect_slave_details`,
`modbus_helpers.discover_gateway_nodes`

### Observation (HW-11)

Raw Modbus RTU over TCP (`socket://host:port`, `5 s` `NETWORK_TIMEOUT`) has
only been validated against local software servers (including
[MOCK_GATEWAY.md](MOCK_GATEWAY.md)), not a physical ESP32/`ser2net` serial
bridge attached to a live `M-WRG-GW`. Bridge frame delimiting, packet
splitting, single-client reconnects, and network-drop recovery remain unmeasured
on real hardware.

### What to measure (HW-11)

Run [H-10](LIVE_GATEWAY_TESTS.md#h-10--rtu-over-tcp-through-a-real-bridge):
1-hour polling vs. USB baseline, write readback, bridge reboot / cable pull
recovery, and IP↔hostname↔USB reconfigure.

### Candidate solutions (HW-11)

- **A — no change** if polling, writes, and recovery match the USB baseline.
- **B — tune `NETWORK_TIMEOUT` or pacing** if physical bridges require it.
- **C — document required bridge settings** (frame gap, single client, keepalive).

---

## HW-15 — Verify reliable Modbus TCP/MBAP operation

Priority: medium
Status: open
Affected code: `gateway_connection.ModbusTcpGatewayConnection`,
config flow, `device/transport.py`, `tools.mock_gateway.MbapRtuTcpMockBridge`

### Observation (HW-15)

A brief read-only comparison on 2026-11-03 read matching values from the
`M-WRG-GW` on TCP port `502`, after which further connections were refused
([MELTEM.md](MELTEM.md#read-only-modbus-tcp-comparison-on-2026-11-03)). A
`T-14` re-check on 2026-12-29 reproduced immediate `ConnectionRefusedError`
(`Errno 61`) on the cloud-bound gateway's port `502`. Native gateway MBAP
therefore remains unreliable; sustained operation through a dedicated
MBAP-to-RTU hardware bridge remains unverified.

### Exception replies from a bridge (HW-15)

`device/transport.py` currently treats exceptions `0x0A` (gateway path
unavailable) and `0x0B` (gateway target failed to respond) as a gateway reply
(retrying once and keeping **Modbus connection** on). Behind a separate
MBAP-to-RTU bridge, an unplugged gateway can therefore leave **Modbus
connection** on while every unit goes unavailable (simulated by
`--mbap-bridge-exceptions` in [MOCK_GATEWAY.md](MOCK_GATEWAY.md#failure-scenarios)).

### What to measure (HW-15)

Run [T-14](LIVE_GATEWAY_TESTS.md#t-14--modbus-tcpmbap-read-only-check) through
a dedicated MBAP-to-RTU bridge, recording its response timeout and its exception
codes for silent units and an unplugged gateway.

### Candidate solutions (HW-15)

- **A/B — keep MBAP / document compatible bridge settings** if stable.
- **C — mark native gateway MBAP unsupported** if port `502` remains closed.
- **D — treat `0x0A`/`0x0B` on MBAP links like timeouts** if bridges emit them
  for a silent gateway.

---

## HW-17 — Can Home Assistant set a real "Key 4" supply-only / extract-only mode?

Priority: medium
Status: open (added 2026-12-31; blocks [IDEAS #44](IDEAS.md#44-supply-only--extract-only-as-a-key-4-quick-mode-in-all-dropdowns))
Affected code: none yet; `mode_codec` decodes the shortcuts, `select.py` and
the write controller express one-sided operation by setting one fan to `0`

### Observation (HW-17)

The Meltem app and physical `M-WRG-II` keypad ("Key 4") offer dedicated
`Zuluftbetrieb` (supply-only) and `Abluftbetrieb` (extract-only) modes. The
integration decodes `supply_only` / `extract_only` on read, and earlier runs
([MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior)) showed that
`41101` normalizes multiples of `10 m³/h` into `200 + n`, `41113` returns
`0x09A9` across manual/unbalanced/directional modes alike, and Modbus/app
writes leave keypad LEDs dark. It is not yet verified whether the Meltem app
displays `Abluft` / `Zuluft` as the active mode after a standard one-sided
Modbus write vs. a `200 + n` shortcut write.

### What to measure (HW-17)

Run [H-16](LIVE_GATEWAY_TESTS.md#h-16--key-4-supply-only--extract-only-modes)
comparing app display, `41100..41102` / `41113` status, keypad LEDs, and mode
transitions for one-sided writes at multiples of `10`, non-multiples, explicit
`200 + n` shortcuts, and physical Key-4 presses across `M-WRG-II` and `M-WRG-S`.

### Candidate solutions (HW-17)

- **A — real mode via the verified shortcut path** using synced Key-4 airflows
  (tags `44`/`45`).
- **B — normalized one-sided write** restricted to multiples of `10 m³/h`.
- **C — emulated convenience buttons** or keep **Split** as the only route.
