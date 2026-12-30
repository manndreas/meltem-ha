# Local mock gateway

Use this stateful RTU-over-TCP simulator and its optional MBAP bridge to
smoke-test Home Assistant setup and runtime flows without a physical gateway.
The simulator serves raw RTU frames; the bridge presents Modbus TCP/MBAP and
translates requests to the simulator. Neither is a substitute for the live
hardware checks in
[LIVE_GATEWAY_TESTS.md](LIVE_GATEWAY_TESTS.md).

The register model is in `tools/_mock_model.py`; `tools/mock_gateway.py` adds
the network side, fault injection, runtime commands, and the command line.

## Start the simulator

Run from the repository root with the project test environment:

```bash
.venv/bin/python -m tools.mock_gateway
```

On Windows, use:

```powershell
.\.venv\Scripts\python.exe -m tools.mock_gateway
```

By default, it listens on `127.0.0.1:5020` and reports two units:

| Address | Profile | Simulated sensors |
| --- | --- | --- |
| 2 | `ii_fc_voc` | humidity, CO2, VOC |
| 3 | `ii_f` | humidity |

Sensor registers of a unit without that sensor return what sensorless units
returned on hardware: `239` for humidity and `32767` for CO2 and VOC. The
app-only registers `41008` (extract VOC) and `41012` (supply CO2) carry values
only on `ii_fc_voc`; real units have not confirmed them yet.

Use `--help` for all options. For example, choose different models or a free
port. Add `--mbap-port` to expose a simulated Modbus TCP/MBAP bridge that
forwards requests to the raw RTU mock:

```bash
.venv/bin/python -m tools.mock_gateway \
  --units 2:ii_plain,3:s_fc --port 55020 --mbap-port 1502
```

The raw RTU endpoint listens on port `55020`; the simulated MBAP endpoint
listens on port `1502`. In Home Assistant, choose **Modbus TCP (MBAP,
experimental)** and connect to the latter. This exercises the integration's
MBAP transport and a software RTU-to-MBAP bridge, but does not validate any
physical bridge firmware.

By default, the bridge leaves a request unanswered when the RTU side does not
reply, so the integration sees a timeout. Most real MBAP-to-RTU bridges answer
with an exception instead; `--mbap-bridge-exceptions` imitates them with
`0x0B` for a missing or invalid RTU reply and `0x0A` when the RTU side cannot
be reached. The bridge waits `--mbap-response-timeout` seconds for the RTU
reply: by default `6` seconds, longer than the integration's 5-second network
timeout, and `1` second with `--mbap-bridge-exceptions`, as recommended for a
real bridge, so the exception arrives before the integration gives up.

The simulated product IDs follow the app catalog: `116852` for `ii_*` and
`116819` for `s_*`. The latter remains unconfirmed on real hardware; the
simulation is not evidence that an M-WRG-S unit reports that value.

In Home Assistant, add the integration with **RTU over TCP**, host
`127.0.0.1`, and the raw endpoint port. With `--mbap-port`, you can instead
choose **Modbus TCP (MBAP, experimental)** and use the MBAP endpoint port.
Select the matching profile for each unit. The simulator prints each Modbus
read, write, and injected fault; `Ctrl+C` stops it. The scripts in `tools/`
also connect to either endpoint with `--port socket://127.0.0.1:55020` or
`--port tcp://127.0.0.1:1502`.

If Home Assistant runs in a container or on another host, bind to a reachable
interface, for example `--host 0.0.0.0`, and connect to that host's address.
With wildcard bindings (`0.0.0.0` or `::`), the MBAP bridge connects to the
local RTU mock through `127.0.0.1` or `::1`; both listeners keep the requested
bind address.
Modbus has no authentication or encryption: expose the simulator only on a
trusted network.

## Modeled behavior

Each rule below follows an observation in [MELTEM.md](MELTEM.md). Values that
no observation backs are marked as mock choices.

| Behavior | Source |
| --- | --- |
| A unit answers only its readable register islands (`40000..40022`, `40024..40033`, `40041`, `40050..40051`, `40071`, `40100..40104`, `40109..40110`, `40120`, `40200..40209`, `40901..40902`, `40954`, `41000..41034`, `41100..41113`, `42000..42009`, `49000..49002`, `49011..49017`). A block read touching any unmapped register (including `41125` or the `49003..49010` hole) fails as a whole with `0x02`. | [Product registers and readable islands](MELTEM.md#product-registers-and-readable-islands), [Quick-reference register map](MELTEM.md#quick-reference-register-map) |
| Register access classes enforce read-only (`40901..40902`, `40954`, `49001..49002` reject FC06 with `0x02`), write-only (`40911`, `40949..40952`, `41132` reject FC03 with `0x02`), read/write (`49000`, `49011..49017`), and cold-`0x05` (`40901..40902` until a tag is selected, `40954` until a tag write commits, and set registers `41120..41124` + `41126` until written in this session). | [MELTEM.md](MELTEM.md#quick-reference-register-map); `reboot` re-locks cold registers while preserving NVM tag values |
| Persistent device-setting tag protocol (`40911` select → `40901..40902` u32 read; `40949..40952` write → `40954 = 2`): initialized per profile (`33` user tags incl. `19`, `122`, `132` plus read-only diagnostic `Tag 33` `available_internal_sensors`; `11=80, 12=15, 13=20, 14=30, 15=60` defaults matching Slave 3), coupled live to active preset/app-program airflows, rejecting unknown/service/profile-incompatible/`refused_tags` with `0x02` and out-of-range values or non-zero subindex with `0x03`. | [ADR-10](ADRS.md#adr-10-strict-persistent-device-settings-tag-allowlist-separate-config-store-and-two-tier-paced-sync), [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs), [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md) |
| Weekly schedule CRUD (`49000..49002` + `49011..49017`, `49003..49010` unmapped `0x02`): supports `READ = 0`, `EDIT = 1`, `DELETE = 2` (dense auto-compaction), `DELETEALL = 3`, and `ADD = 4` (chronological auto-sort, max 42 slots / 6 per weekday, profile & duplicate validation). | [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save) |
| Scheduler sticky latch (`41126` + `41132 = 0` ↔ `41106`): `41126 = 1` activates directly from any mode (including `OFF`) and latches `41106 = 1` (clobbering subsequent normal `41120..41121` commits unless `41126 = 0` is also written, which applies the override and sets `41106 = 2`); `41126 = 3` disarms (`41106 = 3`) and restores prior status. | [ADR-11](ADRS.md#adr-11-local-on-device-weekly-schedule-crud-41126-sticky-latch-handling-and-canonical-native-unit-settings-save), [MELTEM.md](MELTEM.md#live-hardware-acceptance-on-2026-12-30) |
| Gateway (address `1`, `BRDG-02EM23`) identity, clock/DST, soft-reboot & local binding emulation: serves read-only identity & build dates (`40002..40005`, `40009..40020` `"BRDG-02EM23"`, `41101 = 0x006B`, plus unit `40009..40010`), MAC (`41012..41014`), read-only `UTC_TIME` (`41015..41016`, `0x02` on write, `0` with `--mock-no-ntp`), `LOCAL_TIME` (`41017..41018`), uptime (`41019..41020`), writable `DAYLIGHT_SAVING_TYPE` (`41021` `{0, 4}`, default `4`) & signed `TIMEZONE_OFFSET` (`41022` `-720..840`, default `+60`), RF stats (`42100..42105`), non-destructive soft-reboot (`41107 = 12345` via `FC 0x06` only; `56789` factory reset permanently rejected and `41030..41098` permanently blocked), and local RF binding/unbinding (`43000..43005`, `43399`, `43900..43933`). Other gateway registers return `0x02`. | [ADR-12](ADRS.md#adr-12-local-100-offline-commissioning-slave-1-transport-guardrails-eu-dst-winter-offset-sync-and-shadow-dom-native-dialogs), [Gateway registers and function codes](MELTEM.md#gateway-registers-and-function-codes) |
| An address without a paired unit gets no reply, so its requests time out. | [Discovery and unit list](MELTEM.md#discovery-and-unit-list) |
| The set registers `41120..41124` and `41126` answer reads with `0x05` until they are written in the current gateway session; written ones read back. `41125` and `41132` are never readable. | [Set-register readback](MELTEM.md#set-register-readback-at-4112041124) |
| During an RF warm-up (`--warmup-seconds`, `reboot`, `warmup`), units answer `41000..41006`, `41009..41011`, and `41016..41021` with `0x05` while other blocks answer. | [Request pacing and block reads](MELTEM.md#request-pacing-and-block-reads), T-8 |
| Writing `41132 = 0` commits the set registers to the status map `41100..41102` and the airflow `41020..41021`, optionally after `--settle-ms`. | [Operating mode and set registers](MELTEM.md#operating-mode-and-set-registers) |
| Intensive (`41123 = 3`, `41124 = 227`) keeps running, also after switching off, while both registers still hold `3`/`227` (clearing either ends it on commit); its status reads `3/227/227` by default, or `0/0/0` with `41103..41105 = 3/227/0` when `intensive_status_encoding="0/0"`. An intensive start from the app (`app ADDR intensive`) reads `0/0/0` with `41103..41105 = 3/227/0`. | [Read-only mode status](MELTEM.md#read-only-mode-status-at-4110041102), W-8, [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105); `3/227/227` is a mock choice |
| Sensor control reports the written value with bit `32` set (`112`, `176`, `48`). | Community decode, see [Status values without hardware evidence](MELTEM.md#status-values-without-hardware-evidence) |
| Uptime counts up from `12345` s and restarts at `0` after `reboot`; the UTC clock follows the host clock plus `clock OFFSET_S`. | Mock choice |
| Quick-mode airflow: LOW 20, MEDIUM 30, HIGH 60, intensive 80 m³/h (capped at the profile maximum). | Mock choice; intensive ran at 80/80 m³/h in W-8 |
| `41015 = 49144`, `41019 = 31`, `41113 = 425`, and `42006 = 12` on every unit; external input level 60 %, on-delay 1 min, run-on 15 min. | [App-derived register survey](MELTEM.md#app-derived-register-survey-on-2026-11-03), [reference](reference/modbus.md) |

The RTU simulator does not model request pacing: by default it answers as fast
as it can, including to several clients at once. `--single-client` rejects a
second connection on both the RTU endpoint and the optional MBAP bridge. How
the real gateway degrades under too many requests is not characterized well
enough to imitate.

## Suggested smoke sequence

1. Confirm both discovered units appear in the setup profile form and finish
   setup. Confirm the integration loads and creates sensor, binary sensor,
   button (disabled by default on the gateway), fan, number, select, and switch
   entities. Unit 2 has the CO2 and VOC entities, with supply-air CO2 and
   extract-air VOC disabled by default; unit 3 has humidity entities.
2. Set a fan level or select an operating mode. Confirm the terminal shows
   writes to `41120..41124` ending with `41132 = 0`, plus a readback of
   `41121` after a balanced manual airflow write. The mock commits the mode to
   `41100..41102` and the airflow to `41020..41021` when it receives that final
   write.
3. Change a humidity or CO2 setting on unit 2. Confirm its `42000..42005`
   register write appears in the terminal.
4. Download diagnostics. The configured host should be redacted. Check the
   integration's System Health page and the gateway and unit entities.
5. Change the request rate in the options. To test **Add unit**, start the
   mock with only unit 2, set it up, then type `pair 3 ii_f` in the simulator's
   terminal and add the unit in Home Assistant. Also try a rescan or profile
   change.
6. To exercise bridge replacement, start the simulator with `--single-client`
   and reconfigure the loaded entry from `127.0.0.1` to `localhost` using the
   same port. The old connection must be released before the new endpoint is
   checked.

## Runtime commands

While the simulator runs, type commands on its standard input. With
`--control-port PORT` it also accepts them line by line on that TCP port, for
example from a script or `nc 127.0.0.1 PORT`; port `0` picks a free one. Each
command prints a one-line confirmation or `error: ...`. Address `1` is the
gateway.

| Command | Effect |
| --- | --- |
| `help`, `status` | List the commands; show units, pairing, overrides, delays, and scripted faults. |
| `pair ADDR PROFILE`, `unpair ADDR` | Add or re-pair a unit and list it in the gateway, or remove it from the list so its requests time out. |
| `silent ADDR on\|off` | Drop or answer the requests of a unit that stays listed. |
| `set ADDR REG VALUE`, `get ADDR REG [COUNT]` | Change or show raw registers. `set` makes the register readable; `get` ignores the read rules. |
| `refuse ADDR REG[-REG]`, `allow ADDR REG[-REG]` | Answer reads and writes of these registers with `0x02`, or undo it. |
| `flag ADDR error\|filter\|frost on\|off` | Set a status flag in `41016..41018`. |
| `app ADDR off\|low\|medium\|high\|intensive`, `app ADDR SUPPLY [EXTRACT]` | Change the unit as the Meltem app would: status map and airflow change, the set registers do not. |
| `reboot [WARMUP_S]` | Restart the gateway: uptime starts at `0`, a warm-up begins, and the set registers are unreadable again. |
| `warmup SECONDS`, `clock OFFSET_S`, `settle MS` | Start a warm-up, shift the gateway clock, or delay status and airflow after each commit. |
| `delay MS`, `delay ADDR MS` | Delay all replies, or additionally the replies of one unit. |
| `drop-rate P`, `corrupt-rate P` | Drop the replies, or break their CRC, with probability `P` (`0..1`). |
| `fault ADDR\|* ACTION [COUNT]`, `fault clear` | Apply a fault to the next `COUNT` replies to a unit or to any address. |
| `dump FILE` | Write the current registers as a register map. |

Fault actions:

| Action | Reply |
| --- | --- |
| `timeout` | The request is lost and not applied; no reply. |
| `lost-reply` | The request is applied, but no reply is sent. |
| `late` | The reply is held back and sent just before the next reply on that connection. |
| `fragmented` | The reply arrives in two parts, 20 ms apart. |
| `bad-crc`, `short` | The reply has a broken CRC, or lacks its CRC. |
| `wrong-unit`, `wrong-function` | A valid frame from another address, or with function `0x04`. |
| `wrong-length` | A read reply with one register more than requested. |
| `wrong-address`, `wrong-value` | A write echo with the next address or value. |
| `illegal-address`, `ack`, `busy`, `gateway-path`, `gateway-target` | Exception `0x02`, `0x05`, `0x06`, `0x0A`, or `0x0B` instead of the reply. |

## Failure scenarios

- `--units none` (or `--units ""`, or `--no-units`): starts a Day-1 empty
  gateway reporting `0` paired units so you can test the empty-gateway setup
  flow, `20 s` liveness heartbeat, and local RF pairing directly (or type
  `pair 2 ii_fc_voc` on stdin).
- `--mock-tz-offset MINUTES` (`-720..840`, default `60`): sets the initial
  gateway signed timezone offset in `41022` (e.g. `0` to trigger a timezone
  mismatch against `Europe/Berlin`).
- `--mock-dst-type {0,4}` (default `4`): sets the initial gateway daylight
  saving mode in `41021` (`0` = off, `4` = EU DST).
- `--mock-no-ntp`: reports `UTC_TIME = 0` on `41015..41016` to emulate an
  air-gapped gateway without NTP synchronization (`No NTP`).
- `--mock-pair-outcome {success,no_answer,series_mismatch_s}` (default
  `success`): controls the simulated result of local Modbus pairing sessions
  (`no_answer` returns `43900 = 100`; `series_mismatch_s` returns an `M-WRG-S`
  product ID during Pass 1 to exercise the 2-pass fallback & retry flow).
- `--mock-pair-delay SECONDS` (default `0.5`): duration a local pairing session
  stays in progress (`43900 = 1`) before completing or failing.
- `--mock-pair-profile PROFILE` (default `ii_plain`): default sensor profile
  assigned to newly paired units created through the Modbus binding registers.
- `--silent-unit 3`: drop all requests to unit 3 while the gateway remains
  online. Requests to that unit will time out; the gateway and unit 2 remain
  reachable. Setup probes can take up to the configured network timeout.
- `--warmup-seconds 120`: the sensor, status, and airflow blocks return
  Acknowledge for two minutes after the start, as after connecting a real
  gateway. Use `reboot 120` later for the same after a gateway restart.
- `--refuse 3:41007`: unit 3 (`ii_f`) refuses the CO2 register, so a raw
  read of the merged block `41006×6` fails as a whole, as an
  `M-WRG-S/Z-T-F` did in
  [HW-10](HARDWARE_BACKLOG.md#hw-10--merged-air-quality-block-on-sensor-equipped-units).
  The integration does not read `41007` on `-F` units, so its humidity
  sensors must keep working. Which register the real unit refused is not
  known.
- `--refuse 1:41019-41020`: the gateway refuses its uptime, so the optional
  uptime read keeps failing and retries with a growing delay.
- `--refuse-tag 3:58,60,61` (repeatable, format `ADDR:TAG[,TAG...]` with
  address `1..247` and tag IDs `0..65535`): unit `3` rejects reads and writes
  for the listed device-setting tags with `0x02` (`Illegal Data Address`) so
  firmware-dependent unsupported-tag handling can be tested interactively.
- `--schedule-file FILE`: seeds pre-configured weekly schedules from a JSON
  object mapping unit address strings (`"2"`..`"16"`) to arrays of switchpoint
  objects (`{day_of_week, hour, minute, mode, supply_airflow?,
  extract_airflow?}`), validated against each unit's profile and sorted
  chronologically on load:

  ```json
  {
    "2": [
      {"day_of_week": 0, "hour": 7, "minute": 30, "mode": "medium"},
      {"day_of_week": 0, "hour": 22, "minute": 0, "mode": "low"},
      {"day_of_week": 2, "hour": 18, "minute": 0, "mode": "unbalanced", "supply_airflow": 30, "extract_airflow": 60}
    ]
  }
  ```

- `--settle-ms 3000`: status and airflow change three seconds after each
  command, so pending values and write confirmation can be watched.
- `--response-delay-ms 300` and `--unit-delay 3:500`: delay every reply, or
  additionally those of unit 3.
- `--drop-rate 0.05 --corrupt-rate 0.02 --seed 1`: lose or break a share of
  the replies for a soak test of the retry and recovery paths; `--seed` makes
  a run repeatable.
- `MbapRtuTcpMockBridge.inject_late_reply()` in a Python test holds one MBAP
  response until the next request, then sends it with its original transaction
  ID. This exercises late-response handling without changing the RTU mock's
  existing raw-frame fault behavior.
- `--mbap-bridge-exceptions --silent-unit 3` with `--mbap-port`: the bridge
  answers requests to unit 3 with `0x0B` after one second instead of staying
  silent, so the integration sees an answered request rather than a timeout,
  see [HW-15](HARDWARE_BACKLOG.md#exception-replies-from-a-bridge-hw-15).
- Stop the simulator with `Ctrl+C` to test an unavailable gateway. Restart it
  to check recovery.

The simulator handles holding-register reads (`FC 0x03`), single-register
writes (`FC 0x06`), and multi-register writes (`FC 0x10`, across both raw RTU
and the optional MBAP bridge). Other function codes close the client
connection.

## Register maps

`--register-map FILE` (repeatable) applies a JSON file on top of the generated
registers; `--dump-register-map FILE` writes the resulting registers and exits,
and the `dump FILE` command does the same at runtime. A register map looks like
this:

```json
{
  "format": 1,
  "gateway": {"registers": {"42100": 75}},
  "units": {
    "2": {"profile": "ii_plain", "paired": true, "registers": {"41006": 239, "41007": null}}
  }
}
```

Units in the map are added or re-paired with the given profile; `"paired":
false` keeps a unit configured but unlisted. A value overrides the register and
makes it readable (and writable on units), even outside the islands above.
`null` makes a register refuse with `0x02`. The unit list on the gateway always
follows the paired units.

Captures written by `tools.capture_setting_family`
(`{"metadata": {"slave": N, ...}, "values": {...}}`) load the same way into the
unit `N`, which must already be set with `--units`. A `null` for a set register
or `41132` in a capture only means it was not readable yet, which the model
already covers, so it is ignored.

## Limits and tests

The defaults are intended for integration smoke tests, not for validating
manufacturer behavior, timing, or unsupported Modbus operations. The rules in
[Modeled behavior](#modeled-behavior) only repeat what the cited measurements
showed on M-WRG-II units; they say nothing about M-WRG-S units or other
firmware.

In tests, `RtuTcpMockGateway.start()` binds a free port unless one is given,
so a simulator left running on `5020` does not collide with the test suite.
`RtuTcpMockGateway.execute()` runs the runtime commands directly, and
`MockGatewayModel` takes injectable clocks to step through warm-ups and settle
delays.

`MockGatewayModel` also exposes Python-only helpers for end-to-end control
tests (such as `tests/components/meltem_ventilation/test_control_sequences.py`):

- **Write history:** `write_history` records every accepted FC06 write as
  `(address, register, value)`; `writes_for(address)` returns the
  `(register, value)` sequence for one unit, and `clear_write_history()` resets
  the log between actions without changing the cumulative `writes` counter.
- **Intensive status encoding:** `intensive_status_encoding="0/0"` switches
  Modbus-committed intensive from the default `3/227/227` status map to the
  observed `41100..41102 = 0/0/0` plus `41103..41105 = 3/227/0` encoding
  ([HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105)).
- **Intensive self-expiry (`expire_intensive(address)`):** emulates the unit
  ending an intensive run on its own while `41123`/`41124` stay latched at
  `3`/`227`, so any later commit that omits clearing them re-triggers intensive
  ([HW-1](HARDWARE_BACKLOG.md#hw-1--intensive-shadow-registers-survive-a-power-off-write)).
- **External temporary override (`set_external_override(address, active, ...)`):**
  forces `41100..41102 = 0/0/0`, `41103..41105 = [override_mode, override_sub_mode, 0]`,
  and override airflow (defaulting to `42007` capped at the profile maximum)
  across Modbus commits until released, at which point status and airflow
  immediately recompute from the committed set registers
  ([HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105)).
- **Staged registers:** writing `41120..41122` without `41132 = 0` stages
  those registers on the unit until the next commit, matching
  [HW-8](HARDWARE_BACKLOG.md#hw-8--an-interrupted-mode-command-leaves-staged-registers-for-the-next-commit).

The POSIX-only RTU protocol tests in `test_serial_protocol.py` keep their own
pseudo-terminal simulator: they test the serial transport, which the TCP mock
does not exercise. The fault actions above cover the same reply defects, so
they can also be reproduced over TCP on Windows.
