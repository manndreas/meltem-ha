# Live gateway test plan

Tests an AI agent can run on its own against a live `M-WRG-GW` gateway connected
over USB to the development machine. Command examples use Windows PowerShell;
the Python tools also run on Linux/POSIX from the repository root with
`.venv/bin/python` and a port such as `/dev/ttyACM0` or `/dev/serial/by-id/...`.
Adapt only the shell-specific loops, paths, and process-control commands. The
plan checks the hardware assumptions the integration relies on and works through
the open items in [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md) (HW-1 to HW-17),
[SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md), and
[TECHNICAL_DEBT.md](TECHNICAL_DEBT.md). HW-7
is the [post-release validation checklist](#hw-7--post-release-tmodbus-validation)
for the tmodbus transport introduced in `4.0.0`.

Tests that need a person (app, power switch, USB cable, keypad) are listed
separately in [H](#h--tests-that-need-a-person). The agent prepares them,
asks for the one physical step, and measures.

For setup and runtime checks without physical hardware, use the
[local mock gateway](MOCK_GATEWAY.md). It does not validate any live hardware
assumptions or replace this plan.

## How to use this plan

1. Work through the phases in order: [P](#p--preparation) →
   [G](#g--gateway-and-link-read-only) → [R](#r--register-map-and-decoding-read-only) →
   [T](#t--transport-and-timing) → [W](#w--writes-on-a-released-test-unit) →
   [H](#h--tests-that-need-a-person). Do not start W before G and R have passed.
2. Every test names the assumption it checks and its source, its type, the
   commands, a pass criterion, and where the result goes.
3. Save raw output to a local results directory outside the repository and
   keep the summary described in [Recording results](#recording-results).
4. Do not change code or constants during a run, and do not commit or push.
   Report the findings and the candidate solution they support; the decision
   is made afterwards.

| Type | Meaning | Runs without a person |
| --- | --- | --- |
| `R` | read-only | yes |
| `W` | writes runtime or configuration registers on a released unit and restores them | yes, once released in [P-4](#p-4--ask-the-person-once) |
| `S` | long run (hours) in the background | yes |
| `H` | needs a person for one physical or app step | the agent prepares, asks, and measures |

## Safety rules

### Hard limits

- **One process on the port.** Stop Home Assistant and every other tool that
  uses the gateway. The port is opened exclusively, and the tools in `tools/`
  cannot run at the same time; run them one after another.
- **Never write** `30000` (baud rate) or `30002` (slave address): a wrong value
  makes a unit unreachable on the bus. Never write `40xxx`, `41000..41099`,
  `42006`, `43xxx`, the shadow ranges `511xx` / `520xx`, or anything on
  the gateway itself (slave `1`).
- **Never read** `41030..41098` on the gateway (slave `1`), not even in a
  window scan: the Meltem app's setup writes the gateway's credential and its
  cloud binding there
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#gateway-modbus-tcp-frames)). The tools in
  `tools/` refuse such reads and exit with an error. On units,
  `41030..41033` are the ordinary operating-hour registers.
- **Allowed writes**, only on slaves released in [P-4](#p-4--ask-the-person-once):
  - `41120`, `41121`, `41122`, `41123`, `41124`, `41132` with values from the
    documented tables in [reference/modbus.md](reference/modbus.md#setting-the-ventilation-level)
    or the traced values in [MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior)
  - `42000..42005` within the documented limits; [W-15](#w-15--control-settings)
    names the one exception
  - `42007..42009` (external control input airflow `10..100` in steps of `10`,
    switch-on delay `0..240`, run-on time `0..240`) within the documented limits
    when explicitly testing external-input configuration on a released unit
- **Mode writes end with `41132 = 0`.** Only [W-6](#w-6--41132-commit-latch)
  and [W-19](#w-19--staged-registers-and-a-later-partial-commit) delay it on
  purpose, and still write it at the end.
- **Function codes:** `0x03`, `0x04`, `0x06`. For [G-6](#g-6--other-function-codes)
  also `0x08` with sub-function `0` (return query data), `0x11` (report server
  ID) and `0x2B/0x0E` (read device identification). Never any other `0x08`
  sub-function: `1` restarts the communication, `4` forces listen-only mode and
  silences the unit until a power cycle. Never `0x10`; the manuals do not list
  it.
- **Pacing:** request gap at least `0.1 s`, except the sweep in
  [T-3](#t-3--request-gap-sweep). Never use the broadcast address `0`.
- **Write pacing:** at most one write sequence per unit every 10 s. Nonzero
  airflow targets stay between 10 m³/h and the profile maximum. Zero is only
  used where a documented off or one-sided mode explicitly requires it; do not
  use zero as a balanced running target. A unit stays off for at most 5 minutes.

### Before and after every W test

1. Snapshot:
   `& $py -m tools.capture_setting_family --port $port --slave $s --family all_known --label before-<ID> --output-dir $out\captures`
2. Run the test.
3. Restore the state from the snapshot, see [Appendix A](#appendix-a--restoring-a-unit).
4. Check:
   `& $py -m tools.capture_setting_family --port $port --slave $s --family all_known --label after-<ID> --output-dir $out\captures --compare-latest`.
   Expected differences in the `all_known` diff: counters in `511xx` / `520xx`
   (see [R-11](#r-11--shadow-ranges-and-their-noise)). `41020/41021` are
   outside `all_known`; read them separately (for example with
   `raw_requests --read 41020:2`) and recheck after 2 minutes once the fans
   have settled.

The integration-like write benchmarks attempt an airflow restore even after
an error or cancellation, and print restore errors separately. This cannot
restore an unreachable unit and does not restore its complete mode or preset
state. Always carry out the full snapshot restore and verification above.

### Abort criteria

Stop all writes, restore every touched unit, and report when:

- `41016` (error message) turns `1` on any unit
- the gateway does not answer `43901` for 60 s
- a write answers with an exception the test does not expect
- a unit is not back at its restored airflow after 2 minutes
- the person reports unexpected noise or behavior

## P — Preparation

### P-1 — Find the serial port

On Windows:

```powershell
Get-CimInstance Win32_PnPEntity |
    Where-Object { $_.PNPDeviceID -match 'VID_10AC&PID_010A' } |
    Select-Object Name, Manufacturer, PNPDeviceID
```

The `Name` ends in `(COMx)`. On Linux, run:

```bash
python3.14 -m serial.tools.list_ports -v
```

The Meltem adapter matches VID `10AC` / PID `010A`; use its `/dev/ttyACM*` or
`/dev/serial/by-id/...` path. If no matching port appears, ask the person.

### P-2 — Python environment

The development venv created from [pyproject.toml](../../pyproject.toml)
(`uv sync --frozen --group dev`) has everything needed, including `pymodbus`
and `pyserial`.

```powershell
uv sync --frozen --group dev
$py   = (Resolve-Path ".venv\Scripts\python.exe").Path
$port = "COM5"                                             # from P-1
$out  = Join-Path (Get-Location) "tmp\live-tests\$(Get-Date -Format yyyy-MM-dd)"
New-Item -ItemType Directory -Force "$out\captures", "$out\scripts" | Out-Null
$env:PYTHONPATH = (Get-Location).Path                      # lets scripts import tools.*
& $py -m pip show modbus-connection tmodbus pymodbus pyserial | Select-String '^(Name|Version)'
```

Run every command from the repository root. Pipe tool output into the results
folder, for example `... | Tee-Object "$out\G-2.txt"`. Start runs that take
longer than a few minutes in the background and redirect their output to a
file.

Linux setup equivalent:

```bash
uv sync --frozen --group dev
export PYTHONPATH="$PWD"
port=/dev/ttyACM0
out="$HOME/.local/share/meltem-ha/live-tests/$(date +%F)"
mkdir -p "$out/captures" "$out/scripts"
```

Then invoke the same modules as `.venv/bin/python -m tools.<name> --port "$port"`.

### P-3 — Port is free and the gateway answers

```powershell
& $py -m tools.raw_requests --port $port --slave 1 --read 43901:1 --read 43902:16 --read 41019:2 |
    Tee-Object "$out\P-3.txt"
```

Pass: exit code `0`, `43901`, `43902..43917`, and `41019..41020` (32-bit uptime,
low word first) answer. Exit code `2` means the port is held by another process
or missing.

### P-4 — Ask the person once

Ask in one round, then work without further questions until the H tests:

1. Which slave addresses may be written (W tests)? Default: none, skip W.
2. Is a person available now for H tests, and for which ones?
3. May a 24-hour run ([T-10](#t-10--24-hour-soak)) hold the port?
4. Model and variant of each unit from the type plate (`M-WRG-II` or `M-WRG-S`,
   `-F`, `-FC`, `O/VOC-AUL`), if known.
5. Which rooms are occupied, and at which times must the units not change?

### P-5 — Baseline worktree (completed)

Completed for [HW-7](HARDWARE_BACKLOG.md#hw-7--validate-the-tmodbus-transport-on-the-real-gateway)
measurement 1: the pre-`4.0.0` `pymodbus` baseline (commit `4009a32`) has been
recorded in `HARDWARE_BACKLOG.md`, and the temporary `pymodbus` compatibility
launcher has since been retired. Keep this section only as a pointer if a
historical comparison against `4009a32` ever needs to be reproduced manually.

### P-6 — Results summary

Create `$out\SUMMARY.md` with the table from
[Recording results](#recording-results) and fill it in after each test.

## G — Gateway and link (read-only)

### G-1 — USB identity

- **Checks:** USB matcher in [manifest.json](../../custom_components/meltem_ventilation/manifest.json):
  vid `10AC`, pid `010A`, manufacturer `*honeywell*`, description `*modbus*`
  ([DEVELOPER.md](DEVELOPER.md#usb-discovery)).
- **Type:** R
- **Run:** P-1 command plus `& $py -m serial.tools.list_ports -v`.
- **Pass:** all four fields match the patterns (case-insensitive).

### G-2 — Serial settings and bridge registers

- **Checks:** 19200 baud, 8E1 ("Startbits 8" means 8 data bits,
  [reference/modbus.md](reference/modbus.md#serial-settings)); the gateway
  answers as bridge on `device_id=1`, including discovery and the uptime
  at `41019`. The tested gateway rejects `41998..42001` with `0x02`; this is
  known behavior, not a requirement that those undocumented fields exist
  ([MELTEM.md](MELTEM.md#gateway-registers-and-function-codes)).
- **Type:** R
- **Run:** take the output of P-3 and read `41998`, `41999`, `42000`, and
  `42001` individually with `tools.raw_requests`; repeat both after at least
  5 minutes. P-3's `None` alone does not distinguish an exception from a
  timeout. `raw_requests` exits with code `1` when the expected `0x02`
  responses occur, so inspect the individual error classes rather than
  treating its exit code as a pass.
- **Pass on the tested gateway:** each of the four individual reads returns
  `IllegalDataAddressError` (`0x02`), discovery count and address list are
  valid and stable, and the 32-bit uptime increases by approximately the
  elapsed time. A timeout, `0x05`, connection failure, unexpected exception,
  or unstable discovery fails the check. A different gateway's responses are
  inconclusive until reviewed; do not treat them as equivalent automatically.

### G-3 — Discovery stability

- **Checks:** `43901` = unit count, `43902..` = addresses
  ([MELTEM.md](MELTEM.md#discovery-and-unit-list): `6`, `[3, 2, 4, 5, 7, 6, 0, ...]`);
  at most 15 units ([reference/gateway.md](reference/gateway.md#capacity-and-radio));
  `discover_gateway_nodes` ignores addresses outside `2..16`.
- **Type:** R
- **Run:** P-3 ten times in a row (`1..10 | ForEach-Object { ... }`).
- **Pass:** identical count and list every time; count ≤ 15; all addresses in
  `2..16`.

### G-4 — Gateway registers are not on the units

- **Checks:** `43900..43905` are unreadable on the units and readable on slave
  `1` ([MELTEM.md](MELTEM.md#product-registers-and-readable-islands)).
- **Type:** R
- **Run:** for slave `1` and two units:
  `& $py -m tools.scan_register_windows --port $port --slave <s> --start 43900 --end 43917 --window 1 --show-ok`
- **Pass:** slave `1` answers; the units do not.

### G-5 — What an unconfigured address returns

- **Checks:** whether the gateway answers a request for a unit it does not know
  with a timeout or with code 10/11. Autonomous stand-in for a powered-off unit
  (HW-7 measurement 2, candidate C); [H-1](#h-1--powered-off-unit) confirms it
  with a real unit.
- **Type:** R
- **Run:** pick the first address in `2..16` that is not in the G-3 list.
  `& $py -m tools.raw_requests --port $port --slave <address> --read 41020:2 --rounds 3`
  ([B.1](#b1--raw-requests-with-exception-class-and-latency)).
- **Pass:** informational. Record the exception class and latency:
  `ModbusTimeoutError` after about 0.8 s, `GatewayTargetError` (code 11), or
  `GatewayPathUnavailableError` (code 10).

### G-6 — Other function codes

- **Checks:** the manuals list `0x04`, `0x08`, `0x11`
  ([reference/modbus.md](reference/modbus.md#function-codes)); unknown whether
  the gateway forwards them.
- **Type:** R
- **Run:** on slave `1` and one unit:
  - `0x04`: `& $py -m tools.scan_register_windows --port $port --slave <s> --start 41020 --end 41021 --window 2 --function input --show-ok`
  - `0x08` sub-function `0`, `0x11`, `0x2B/0x0E`:
    `& $py -m tools.raw_requests --port $port --slave <s> --diagnostics --server-id --device-id`
- **Pass:** informational. Record per code: answer, exception class, or
  timeout. `0x08` must echo `0x1234`.

## R — Register map and decoding (read-only)

Run R on every unit unless the test says otherwise.

### R-1 — Product and identity registers

- **Checks:** `40002` PRODUCT_ID = `116852`, `40011` PRODUCT_NAME =
  `VMD-22RPS44`, `40021` = `40002`, `40004` software version `2326` / `2584`
  ([MELTEM.md](MELTEM.md#product-registers-and-readable-islands)). Raw material
  for decoding the product ID ([TD-10](TECHNICAL_DEBT.md#td-10--decode-product_id)) and for telling
  `M-WRG-S` from `M-WRG-II`.
- **Type:** R
- **Run:** per unit
  `& $py -m tools.capture_setting_family --port $port --slave $s --family keypad --label baseline --output-dir $out\captures`
  (the `keypad` family includes `40000..40025`, `41000..41029`, and
  `41100..41113` in addition to the `all_known` ranges).
- **Evaluate:** decode `40002/40003` and `40021/40022` as UINT32, low word
  first; decode `40011..40020` as ASCII in both byte orders.
- **Pass:** values match the documented ones, or the difference is recorded
  together with the type plate from P-4.

### R-2 — Readable register islands

- **Checks:** the 2026-10-02 single-register scans on slaves `3` and `5`
  reported islands `40000..40022`, `40024..40033`, `40041`, `40050..40051`,
  `40071`, `40100..40104`, `40109..40110`, `40120`, `40200..40209`,
  `41000..41034`, `41100..41112`, and `42000..42009`
  ([MELTEM.md](MELTEM.md#product-registers-and-readable-islands)).
- **Interpretation gaps:** `40009/40010` differ on slave `5`; `41106` differs
  between unit groups; `41113` was not readable in that scan and has since
  answered inconsistently. Their meanings are unknown. `41120..41124` remain
  set registers, not the current-mode status path (HW-4).
- **Earlier scan differences:** the 2026-03-31 sweep ended its `41000` island
  at `41029` and did not list `40100..40104`; the expanded R-2 scan later
  confirmed `41030..41034` and `40100..40104` readable on slaves `3` and `5`.
  `41041..41051` still did not answer on the tested setup.
- **Evaluate:** keep raw readings separate from semantic interpretations.
  Compare P/E labels against `40009/40010` and repeat `41106/41113` in known
  operating states. Keep the undocumented addresses listed in
  [MELTEM.md](MELTEM.md#readable-areas-with-incomplete-meanings) unmapped until
  their values correlate reproducibly. R-6 covers the documented fan-motor
  hours at `41032..41033`. Do not extend this into a blind `50000+` sweep;
  only targeted shadow ranges have been captured.
- **Type:** R
- **Run:** single-register scans on two units, if possible with different
  software versions (R-1):

  ```powershell
  foreach ($range in @(@(40000, 40300), @(41000, 41140), @(42000, 42020))) {
      & $py -m tools.scan_register_windows --port $port --slave $s --start $range[0] --end $range[1] --window 1 --only-ok |
          Tee-Object -Append "$out\R-2-slave$s.txt"
  }
  ```

  On the other units scan the same ranges with `--window 10`.
- **Pass:** islands match. Record the readability of `40101`, `40103`,
  `40104`, `41030..41033`, `41120..41124` separately.

### R-3 — Word order of 32-bit values

- **Checks:** Float32 and UINT32 are stored low word first
  (`word_order="little"` in [components.py](../../custom_components/meltem_ventilation/device/components.py));
  the manuals do not say.
- **Type:** R
- **Run:** evaluate the R-1 captures (`41000`, `41002`, `41004`, `41009` as
  Float32 and `40002` as UINT32), plus `41030` and `41032` read with
  `raw_requests --read 41030:4` (outside `keypad`'s `41000..41029` range),
  each in both word orders.
- **Pass:** low word first gives plausible values (temperatures −30..60 °C,
  hours below 200 000, product ID `116852`), high word first does not.

### R-4 — Temperature swap `41000` / `41004`

- **Checks:** `41000` behaves like extract air (room air) and `41004` like
  exhaust air ([MELTEM.md](MELTEM.md#temperature-register-quirk)).
- **Type:** R
- **Run:** read `41000..41011` from the captures on every unit with
  temperature sensors (`-F` and better).
- **Evaluate:** needs at least 8 K between outdoor (`41002`) and room
  temperature. Extract air is the value closest to room temperature (warmest in
  the heating season). Exhaust air lies between outdoor and extract air, closer
  to outdoor.
- **Pass:** `41000` is extract air and `41004` exhaust air on every unit.
  Inconclusive with less than 8 K; repeat at another time of day.

### R-5 — Sensor registers and profile detection

- **Checks:** `41006` humidity extract, `41007` CO2, `41011` humidity supply,
  `41013` VOC (not in any manufacturer document, [MELTEM.md](MELTEM.md#registers-not-covered-by-the-collected-manufacturer-documents));
  what units without a sensor return (undocumented); `detect_slave_details`
  derives the right variant.
- **Type:** R
- **Run:** `& $py -m tools.count_requests --port $port`: its `rooms:` output
  shows per unit the profile and preview that `detect_slave_details` derived
  ([B.2](#b2--integration-client-with-request-counter)); raw values from the
  R-1 captures; read `41012` and `41013` five times within 10 minutes:
  `& $py -m tools.raw_requests --port $port --slave $s --read 41012:2 --rounds 5 --interval 120`.
- **Pass:** the detected suffix matches the type plate (P-4). Record per
  variant what missing sensors return (`0`, `0xFFFF`, exception). VOC counts
  as confirmed only if a `O/VOC-AUL` unit shows plausible, changing values.

### R-6 — Status, filter, and operating hours

- **Checks:** `41016..41018` are flags; `41027` days until the filter change;
  `41030` unit hours include standby, `41032` counts only fan motor time
  ([reference/modbus.md](reference/modbus.md#status-and-measurement-registers-read-only)).
- **Type:** R
- **Run:** evaluate the R-1 captures; read `41030..41033` on each selected
  unit if its capture does not contain the raw four-register response.
- **Pass:** flags are `0` or `1`; `41017 = 1` only if `41027 = 0`;
  `41030 ≥ 41032`.

### R-7 — Control settings

- **Checks:** `42000..42005` within the limits of `CONTROL_SETTING_LIMITS`;
  `42006` is undocumented; `42007..42009` within the documented ranges.
- **Type:** R
- **Run:** evaluate the R-1 captures.
- **Pass:** all values are in range. Record `42006` per unit.

### R-8 — Setting registers `30000` / `30002`

- **Checks:** whether baud rate and slave address can be read over the bus
  ([reference/modbus.md](reference/modbus.md#setting-and-addressing-registers)).
  **Read only, never write.**
- **Type:** R
- **Run:** on one unit:
  `& $py -m tools.scan_register_windows --port $port --slave $s --start 30000 --end 30002 --window 1 --function both --show-ok`
- **Pass:** informational. If readable, `30000` should be `1` (19200) and
  `30002` the slave address.

### R-9 — Mode block before any write

- **Checks:** many units reject `41120..41124` until a write occurred (HW-4
  measurement 1, [MELTEM.md](MELTEM.md#set-register-readback-at-4112041124)).
- **Type:** R
- **Run:** before any W test touches the unit, run
  `& $py -m tools.raw_requests --port $port --slave $s` without request
  options ([B.1](#b1--raw-requests-with-exception-class-and-latency)): it
  reads current status `41100` ×3, then the write-side `41120` block and
  individual target registers for comparison.
- **Pass:** informational. Record per unit: answer or exception class. Note
  whether Home Assistant or the app wrote to the unit since its last power-up;
  only [H-2](#h-2--freshly-powered-unit) gives a clean "never written" state.

### R-10 — Set-register read comparison

- **Checks:** diagnostic comparison of `41120..41122` block and single reads.
  These are set registers and are no longer the runtime status-read path.
- **Type:** R
- **Run:** on every unit where R-9 read the block: 20 rounds of `41120` ×5,
  then `41121` ×1 and `41122` ×1:
  `& $py -m tools.raw_requests --port $port --slave $s --read 41120:5 --read 41121:1 --read 41122:1 --rounds 20`.
- **Pass:** record whether block and single responses agree. This result does
  not gate the current-state reads; the status-map comparison is [R-12](#r-12--read-only-mode-status-map).

### R-11 — Shadow ranges and their noise

- **Checks:** `51100..51113`, `51120..51133`, `51150..51151`, `52000..52010`
  are readable ([MELTEM.md](MELTEM.md)); which registers drift without any
  change (`52009` drifted before). This is the noise floor for
  [H-7](#h-7--setting-families).
- **Type:** R
- **Run:** two captures 5 minutes apart with no app or keypad action:
  `capture_setting_family --family all_known --label idle-1`, then
  `--label idle-2 --compare-latest`.
- **Pass:** all ranges readable. List the registers that changed.

### R-12 — Read-only mode status map

- **Checks:** whether the status map `41100..41102` provides current mode and
  supply/extract state independently of the set registers `41120..41122`
  (HW-4; community template
  [ioBroker/modbus-templates#57](https://github.com/ioBroker/modbus-templates/pull/57)).
- **Type:** R
- **Run:** when units of both supported series are available, read `41100` ×3
  and then `41100`, `41101`, and `41102` singly on each, with function `0x03`;
  compare block and single responses with decoded state and airflow. Current
  six-unit evidence is M-WRG-II only. If intensive is already active during
  normal operation, capture the status then too; do not start it or write any
  mode register just for this test.
- **Pass:** the block and singles agree and the values decode consistently.
  Record firmware/profile, intensive status if observed, and any read
  exception; this is observed status-map behavior, not manufacturer-guaranteed
  readback. Report any unbalanced slot above `210` (for example `[4, 0, 228]`
  on slave `4`) and any sensor-mode subcode other than `16`, `48`, `80`, `112`,
  `144`, `176`, or `208` together with the app state and `41020/41021`; the
  client cannot decode them (HW-3, HW-4).

## T — Transport and timing

### T-1 — Baseline with the pymodbus tools (completed)

- **Checks:** historical reference measurement for HW-7 measurement 1.
- **Status:** completed and recorded in
  [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md#hw-7--validate-the-tmodbus-transport-on-the-real-gateway);
  the pre-`4.0.0` `pymodbus` compatibility launcher has been retired. Compare
  new [T-2](#t-2--same-measurement-with-the-current-tools) runs against the
  recorded baseline figures there.

### T-2 — Same measurement with the current tools

- **Checks:** HW-7 measurement 1.
- **Type:** R
- **Run:** run the direct scenarios and profile scenario with the current tools:

  ```powershell
  foreach ($scenario in "airflow_single", "airflow_block", "status_single", "status_block", "temps_single", "temps_mixed_block") {
      & $py -m tools.benchmark_gateway --port $port --scenario $scenario --cycles 10 --gap 0.1 |
          Tee-Object "$out\T-2-$scenario.txt"
  }
  & $py -m tools.benchmark_gateway --port $port --scenario profile --gap 0.1 --cycles 5 |
      Tee-Object "$out\T-2-profile.txt"
  & $py -m tools.benchmark_integration_like --port $port --gap 0.1 --mode full --cycles 3 |
      Tee-Object "$out\T-2-full.txt"
  & $py -m tools.benchmark_integration_like --port $port --gap 0.1 --mode scheduler --cycles 10 |
      Tee-Object "$out\T-2-scheduler.txt"
  ```

  Record the integration version from `custom_components/meltem_ventilation/manifest.json`.
- **Pass (proposed):** no scenario with a lower success rate, no new error
  classes, average latency at most 20 % and p95 at most 30 % above the
  baseline. Any miss points to HW-7 candidate B.

### T-3 — Request gap sweep

- **Checks:** `REQUEST_GAP_SECONDS = 0.1` is stable; a gap of `0` inflates
  latency ([DEVELOPER.md](DEVELOPER.md#current-state-summary)).
- **Type:** R
- **Run:**
  `foreach ($gap in 0, 0.05, 0.1, 0.2, 0.3) { & $py -m tools.benchmark_gateway --port $port --scenario airflow_block --cycles 10 --gap $gap | Tee-Object "$out\T-3-gap$gap.txt" }`
- **Pass:** `0.1` is the smallest gap without failures and without inflated
  latency.

### T-4 — Timeout headroom

- **Checks:** `FIXED_TIMEOUT = 0.8 s` is enough for the gateway to answer.
- **Type:** R
- **Run:** evaluate the T-2 outputs.
- **Pass:** p99 of successful requests below 0.5 s, no successful answer above
  0.7 s, no `ModbusProtocolError` or `ModbusDesyncError` (signs of late
  answers). Otherwise HW-7 candidate B.

### T-5 — Silent address in the integration client

- **Checks:** a silent unit costs one timeout per attempted job and pauses
  subsequent reads for five seconds,
  the link is not recycled while other units answer (`link_recycles` stays `0`), and
  the other units are not slowed down (HW-7 measurement 2; per-job skip and
  quiet window in [DEVELOPER.md](DEVELOPER.md#transport-home-assistants-shared-modbus-connection)).
- **Type:** R, 10 minutes
- **Run:** the discovered rooms plus a ghost room on the G-5 address; every
  10 s an airflow plan for all rooms, every 60 s also the temperature and
  status plans ([B.2](#b2--integration-client-with-request-counter)):

  ```powershell
  & $py -m tools.count_requests --port $port --ghost <address from G-5> --plan airflow --plan temperatures/6 --plan status/6 --rounds 60 --interval 10 --diagnostics-every 6 |
      Tee-Object "$out\T-5.txt"
  ```

  Every job line shows room, requests, duration, and the failed read groups;
  `client.transport_diagnostics()` follows every minute.
- **Pass if G-5 showed a timeout:** at most 1 request per attempted ghost job,
  `link_recycles = 0`, 100 % success on the real rooms, one airflow round over
  all rooms finishes within 10 s.
- **If G-5 showed code 10/11:** record the requests per job (in-memory
  estimate: 8 per airflow job, 28 per full read) as evidence for HW-7
  candidate C.

### T-6 — Busy answers (code 6)

- **Checks:** whether the gateway ever answers `SERVER_DEVICE_BUSY`. tmodbus
  retries it for up to 60 s while the link is held (HW-7 measurement 5).
- **Type:** R
- **Run:**
  1. Search all T outputs for `ServerDeviceBusyError` and for single requests
     slower than 2 s.
  2. Do not run the old active stimulus with `--gap 0`: it conflicts with the
     hard pacing rule, which permits zero gap only in T-3. No safe Busy
     stimulus is currently documented, so active provocation is blocked pending
     a separately reviewed, paced method.
- **Pass:** informational. Record any occurrence with its duration. Code 6
  that blocks for seconds is evidence for HW-7 candidate D. A passive run with
  no occurrence does not establish that the gateway never returns code 6.

### T-7 — Port release and reopening

- **Checks:** the port is opened exclusively on the host OS; a second process
  fails cleanly (tools exit with code `2`); the port is free again right after
  a process dies. Autonomous part of HW-7 measurement 6.
- **Type:** R
- **Run:**
  1. Start `& $py -m tools.watch_register_changes --port $port --slave $s --range 41020:2`
     in the background.
  2. Run P-3: expect exit code `2` and "could not open gateway connection".
  3. Stop the background process by PID (`Stop-Process` on Windows, `kill <PID>`
     on Linux), then run P-3 again.
  4. Run P-3 twenty times in a row.
- **Pass:** step 2 exits with `2`, steps 3 and 4 exit with `0`.

### T-8 — Wider block reads (optional)

- **Checks:** groundwork for wider block reads (`TODO-4`, see
  [MELTEM.md](MELTEM.md#request-pacing-and-block-reads)).
  Not part of HW-7 post-release validation. The `register_ranges` stay
  unchanged until a benchmark backs a change.
- **Type:** R
- **Run:** [`raw_requests`](#b1--raw-requests-with-exception-class-and-latency)
  with `--rounds 30`, once per variant: `--read 41016:6` against
  `--read 41016:3 --read 41020:2`; `--read 41000:14` against the current blocks
  `--read 41000:6 --read 41006:2 --read 41009:2 --read 41011:3`.
- **Record:** success rate and total time per variant.

### T-9 — Live setup in the test harness (optional)

- **Checks:** setup and unload through Home Assistant's `modbus` integration
  on the real port; the port is free after unload (HW-7 measurement 6).
- **Type:** R
- **Run:** a throwaway test in `$out\scripts\` along the lines of
  `TestSharedModbusConnection` in [test_init.py](../../tests/components/meltem_ventilation/test_init.py),
  without patching `ModbusConnection`, with the real port and the discovered
  rooms. After the unload, P-3 must succeed.
- **Limits:** the configured harness uses HA `2026.12.3` with
  `modbus-connection 4.12.8`, but it is not a separate live HA deployment. If
  the harness's checks for lingering
  tasks or threads fail on the serial backend, mark the test as blocked;
  [H-9](#h-9--real-home-assistant-instance) covers it.

### T-10 — 24-hour soak

- **Checks:** HW-7 measurement 7, HW-6 measurement 2; whether
  `TRANSPORT_LINK_QUIET_SECONDS = 10` fits (the longest pause between two
  answers in normal operation).
- **Type:** S, only if released in P-4
- **Run:** in the background, with the coordinator intervals from [const.py](../../custom_components/meltem_ventilation/const.py):
  airflow every 10 s, temperatures and status every 60 s, filter, hours and
  control settings every 3600 s:

  ```powershell
  & $py -m tools.count_requests --port $port --plan airflow --plan temperatures/6 --plan status/6 --plan slow/360 --rounds 8640 --interval 10 --diagnostics-every 30 --csv "$out\T-10.csv" > "$out\T-10.txt"
  ```

  The CSV has one line per job (time, slave, plan, result, requests,
  `latency_ms`); the log has `client.transport_diagnostics()` every 5 minutes.
  This is a long-running read-only client test, not a real Home Assistant
  coordinator soak; [H-9](#h-9--real-home-assistant-instance) covers the
  installed integration. Record any app/keypad/manual operation with its time
  and slave, because it can change mode-register readability or the mode being
  observed without a Modbus write.
- **Pass (proposed):** at least 99.5 % successful jobs per unit;
  `link_recycles = 0`, or every recycle explained; no busy wait above 2 s;
  longest pause between two answers below 5 s; no latency trend over the day.
  Also report the job-level result separately from transport diagnostics:
  known mode-register exceptions such as HW-4 code `0x05` remain failed
  groups/jobs and must not be silently removed from the total-job rate, but
  they are not timeouts or link failures. If they prevent the proposed
  threshold, report the soak as transport-stable but not a full pass.

### T-11 — Scheduler timing in the test harness

- **Checks:** HW-9: successive function-`0x03` requests keep at least
  `1 / rate` apart while the coordinator schedules its own ticks, also across
  live rate changes and a reload.
- **Type:** R, about 12 minutes
- **Run:** a throwaway test in `$out\scripts\` that runs the real config flow
  on the port (accepting the detected profiles), so the entry polls through the
  real `modbus` integration. Attach a handler to `tmodbus.raw_traffic` at
  `DEBUG` that stamps every frame with `time.perf_counter()`, and log markers
  for every rate change. Phases: the default rate after setup (150 s); 2
  requests/s through the options flow while polling runs (150 s); 3 requests/s
  followed by `async_reload` (150 s); 1 request/s (90 s); 4 requests/s
  (60 s). Export the diagnostics, then unload; P-3 must succeed afterwards.
- **Pass:** no interval between two `0x03` requests of the entry below
  `1 / rate` minus 1 ms of the rate in force; after a change, at most the one
  request already waiting for its slot keeps the old spacing. Record the
  answer-to-request gaps below `0.1 s` with their cause, the first airflow
  value per unit after setup and reload, and every exception response. The
  config flow's scan is paced by the request gap only and is evaluated
  separately.

### T-12 — Merged air-quality block on sensor units

- **Checks:** HW-10: `-F`, `-FC`, and `O/VOC-AUL` units answer the
  `AirQuality` block in one request, including registers they have no sensor
  for (`41007`/`41008` on `-F`, `41008` on `-FC`). T-8 ran on sensorless
  units only.
- **Type:** R; needs at least one sensor-equipped unit. Ask in
  [P-4](#p-4--ask-the-person-once) which slaves are `-F`, `-FC`, or
  `O/VOC-AUL` according to the type plate; skip if there is none.
- **Run:** [`raw_requests`](#b1--raw-requests-with-exception-class-and-latency)
  with `--rounds 30` per sensor unit, the merged block against the 4.6.1
  split reads of the same unit: `--read 41006:6` against
  `--read 41006:1 --read 41009:2 --read 41011:1` (`-F`) or
  `--read 41006:2 --read 41009:2 --read 41011:1` (`-FC`), and
  `--read 41006:8` against `--read 41006:2 --read 41009:2 --read 41011:3`
  (`O/VOC-AUL`). On a unit that refuses the merged block, also read
  `41006` to `41013` one register at a time with `--rounds 5`.
- **Pass:** 30/30 merged reads succeed with the same values as the split
  reads. Any exception response on the merged block fails HW-10. Record what
  each variant returns in the registers it has no sensor for, and which
  single register a refusing unit rejects. The split reads must succeed
  30/30 on every `-F` and `-FC` unit, since the integration uses them.

### T-13 — Mode status block with override registers

- **Checks:** HW-13 candidate B: the wider status block `41100..41106` is as
  reliable as the current `41100..41102` block on every unit.
- **Type:** R
- **Run:** [`raw_requests`](#b1--raw-requests-with-exception-class-and-latency)
  with `--rounds 30` per unit: `--read 41100:7` against `--read 41100:3`.
- **Pass:** 30/30 wide reads succeed on every unit that answers the narrow
  block, with the same `41100..41102` values. Any exception response on the
  wide block fails candidate B for that unit. Record success rate and total
  time per variant.

### T-14 — Modbus TCP/MBAP read-only check

- **Checks:** HW-15: the M-WRG-GW's TCP/502 endpoint or a physical MBAP-to-RTU
  bridge remains available for setup and normal read-only polling.
- **Type:** R; needs an approved gateway and a unit that can be read over USB
  serial for comparison.
- **Before:** Follow the
  [safety rules](#safety-rules), use only one client at a
  time, and record which endpoint/bridge firmware is being tested. Do not reset
  or reconfigure the gateway.
- **Run:** Configure Home Assistant with **Modbus TCP (MBAP)** and perform
  setup plus at least 30 minutes of normal polling. Do not use any controls or
  services that write registers. Compare gateway discovery and selected
  read-only unit values with the USB serial connection. With a separate
  bridge, also read one address without a paired unit with any Modbus TCP
  client while the Home Assistant entry is disabled, and ask the person
  whether the bridge may be unplugged from the gateway for a minute while
  Home Assistant keeps polling.
- **Pass:** The endpoint stays connected for the entire run, setup completes,
  read groups recover normally, and the compared values match USB. Record any
  connection refusals, timeouts, and the interval before the first failure.
  With a separate bridge, record its RTU response timeout, what it returned
  for the unpaired address and while unplugged (no reply, `0x0A`, or `0x0B`),
  and whether **Modbus connection** turned off. Any write is out of scope for
  this test.

## W — Writes on a released test unit

Only on slaves released in [P-4](#p-4--ask-the-person-once), one unit at a
time, with the snapshot and restore steps from the
[safety rules](#before-and-after-every-w-test).

Notes on the tools:

- `--room-index` of `benchmark_integration_like` is the 1-based position in
  its `rooms:` output, not the slave address. The write modes require it.
- `benchmark_integration_like` uses the integration's request gap and request
  rate by default (`--gap 0.1`, `--rate 4`), and its raw register snapshots
  share the client's rate limit and read quarantine. Runs before `5.0.0` used
  `--gap 0.3` and no rate limit; pass `--gap 0.3 --rate 0` to compare with them.
- The write modes of `benchmark_integration_like` restore with a balanced
  manual write. A unit that was in a preset, unbalanced, or sensor mode must be
  restored from the snapshot ([Appendix A](#appendix-a--restoring-a-unit)).
- The series cannot be probed, so `benchmark_integration_like` and
  `count_requests` treat every unit as `M-WRG-II` (max 100 m³/h). On an
  `M-WRG-S` pass `--profile <slave>=s_plain` (or `s_f`, `s_fc`); the `rooms:`
  output shows the profile in use.
- Client decode: `& $py -m tools.count_requests --port $port --slaves $s --show-state`
  reads an airflow plan and prints the decoded state (`operation_mode`,
  `preset_mode`, `target_level`, `intensive_active`, ...).
- `write_registers` stops on the first failed write by default (so a trailing
  `41132=0` never activates a half-written sequence); pass `--keep-going` only
  when you explicitly want later writes to run anyway. Check that every line
  ends in `ok`.
- `--delta` is added to the current airflow. Use a negative delta when the
  unit runs within 20 m³/h of its maximum, so the target stays in range.
- Wait at least 10 s between runs on the same unit.

### W-1 — Balanced write: status readback and airflow lag

- **Checks:** status register `41101` reports a balanced target in the app
  encoding `200 + airflow / 10` (60 m³/h ↔ `206`), while the set register
  `41121` holds the raw value (`120`); `41020/41021` lag behind
  ([MELTEM.md](MELTEM.md#target-readback-and-measured-airflow)); HW-2
  measurement 3; HW-7 measurement 4.
- **Type:** W
- **Run:** choose from `--delta` values `-20`, `-4`, `4`, `20`, but run only
  deltas that keep the target within the hard limits of 10 m³/h and the
  profile maximum. For example, from a 20 m³/h baseline, skip `-20` because
  it would target 0; `-4`, `4`, and `20` are in range:
  `& $py -m tools.benchmark_integration_like --port $port --gap 0.1 --mode write_observe --room-index $ri --delta <d> --observe-seconds 60 --sample-interval 1`.
- **Pass:** the client decodes the new target from `41100..41102` in the first
  sample. Record the time until `41020/41021` reach the target (±1) per delta.
  Record raw `41101` and `41121` in every sample. The integration confirms a
  balanced write only from the exact `41121` readback and uses `41101` for
  display ([DEVELOPER.md](DEVELOPER.md#target-readback-and-measured-airflow));
  a `41101` value that fits neither the raw nor the `200 + airflow / 10` form
  is a finding for HW-4.

### W-2 — Settle delay sweep

- **Checks:** the settle delay before the readback of a write and whether one
  readback is enough (HW-2 measurement 1, candidates A and C). W-20 measures
  the same for mode writes through the coordinator.
- **Type:** W
- **Run:**

  ```powershell
  foreach ($settle in 0, 0.5, 1.0, 1.5) {
      foreach ($i in 1..3) {
          & $py -m tools.benchmark_integration_like --port $port --gap 0.1 --mode write_refresh --room-index $ri --delta 10 --settle-seconds $settle --poll-interval 0.5 --max-polls 20 |
              Tee-Object "$out\W-2-settle$settle-$i.txt"
      }
  }
  ```

- **Pass:** record the smallest settle time at which the first `post_write`
  poll is `OK` in all three repetitions. If that already holds at `0`,
  candidate C (one refresh) is backed as well. This poll confirms the
  integration's target readback; separately record `41020/41021`, because a
  confirmed target does not prove the fans have already reached that airflow.

### W-3 — Settle delay with interleaved traffic

- **Checks:** whether traffic to another unit during the settle time delays
  the write or disturbs the other unit (HW-2 measurement 2, candidate B).
- **Type:** W on the test unit, R on a second unit
- **Run:** a script built from [B.2](#b2--integration-client-with-request-counter): write
  with `client.write_level(room, level)`, then poll with an airflow plan as in
  W-2, while a second task reads the airflow of another room every 0.5 s on
  the same link. Use the W-2 settle times; three repetitions each.
- **Pass:** the polls needed match W-2, and the second unit has no failures and
  no latency outliers during the write.

### W-4 — Target holds without polling

- **Checks:** a written target is still active after an idle phase with no
  reads.
- **Type:** W
- **Run:** `& $py -m tools.benchmark_integration_like --port $port --gap 0.1 --mode write_idle_check --room-index $ri --delta 10 --idle-seconds 12`
- **Pass:** `read_after_idle` and `read_after_restore` are `OK`.

### W-5 — Mode block after the first write

- **Checks:** whether a write unlocks the five-register read (HW-4
  measurements 2 and 3).
- **Type:** W
- **Run:** on a released unit where R-9 found the block unreadable, first take
  the required all-known snapshot and read `41020/41021`. These are extract
  and supply airflow, respectively; do not assume `41021` is a valid balanced
  target. If the baseline is one-sided or the chosen target would be zero,
  stop and obtain approval for an explicit nonzero balanced test target and
  restore sequence. Encode the approved target as
  `round(target × 200 / max airflow)`. Otherwise write
  `41120=3`, `41121=<approved raw target>`, `41132=0`, then run R-9 again
  after 1 s, 10 s, and 60 s. Restore and verify the full pre-test state using
  the safety rules above.
- **Pass:** informational. Readable afterwards points to HW-4 candidate A,
  still refused to candidate B. Stickiness after a power cycle is checked in
  [H-2](#h-2--freshly-powered-unit).

### W-6 — `41132` commit latch

- **Checks:** the unit takes over `41120..41132` only when `41132` is written
  ([reference/modbus.md](reference/modbus.md#write-order)); whether current
  status `41100..41102` changes before or only after the apply latch.
- **Type:** W
- **Run:**
  1. Record `41020/41021`, `41100..41102`, and the set-side `41121`.
  2. `write_registers --write 41120=3 --write 41121=<raw of current + 20 m³/h>`, without `41132`.
  3. Read `41020/41021` and `41100..41102` every 2 s for 20 s; record
     set-register values separately if readable.
  4. `write_registers --write 41132=0`.
  5. Read `41020/41021` and `41100..41102` every 2 s for 60 s.
  6. Restore.
- **Pass:** status and airflow change only after step 4. Record any difference
  between the read-only target in `41101` and the written value in `41121`.

### W-7 — Quick presets `228` / `229` / `230`

- **Checks:** LOW / MED / HIGH as `41120=3`, `41121=228/229/230`, `41132=0`
  ([MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior)); the
  integration decodes `preset_mode` from current status at `41100..41102`.
- **Type:** W
- **Run:** per code: write the sequence; after 60 s read `41100..41102`,
  `41020/41021`, and the client decode. Set-register reads are optional
  diagnostics only.
- **Pass:** status decodes LOW / MED / HIGH; airflow settles at the matching
  airflows stored on the unit. LEDs: [H-6](#h-6--keypad-leds-and-physical-state).

### W-8 — Intensive and power-off

- **Checks:** HW-1: whether `41123/41124` survive a power-off write, and which
  candidate (A, C, D) fits.
- **Type:** W, requires current-state reads from R-12
- **Run:**
  - **Run A, pre-HW-1 sequence:** write `41123=3`, `41124=227`, `41132=0`; after
    30 s read `41100..41102`, `41123/41124`, and `41020/41021`. Then write
    `41120=1`, `41121=0`, `41132=0` (without clearing `41123/41124`); read the
    same values after 5, 30 and 60 s.
  - **Run B, candidate A (current `write_level(0)` behavior):** intensive on
    again, then `41123=0`, `41124=0`, `41120=1`, `41121=0`, `41132=0` as one
    sequence; read the same way.
  - **Run C, manual write during intensive:** intensive on, then `41120=3`,
    `41121=<raw>`, `41132=0`; read the same way (relevant for candidate B).
  - After each run, run the client decode (`intensive_active`,
    `operation_mode`).
  - Record the `41100..41102` status for the integration's own intensive
    write: only `0/0/0` from an app-started override has been observed.
  - In run A, also read `41103..41106` together with `41100..41102` after
    30 s and after the power-off write (HW-13).
- **Pass:** informational, decides HW-1:
  - fans stop and `41123/41124` are `0` in run A: candidate D
  - fans stop but `41124` stays `227` in run A: candidate C, or A if run B
    clears it cleanly
  - fans do not stop in run A: candidate A is required, report immediately
- **Restore:** never leave intensive running; end with the snapshot state.

### W-9 — Intensive ends by itself

- **Checks:** intensive ends after the configured time (default 15 min,
  [reference/device-parameters.md](reference/device-parameters.md)); whether
  `41123/41124` are cleared then (HW-1, reason 1).
- **Type:** W, about 20 minutes
- **Run:** start intensive as in W-8, then
  `& $py -m tools.watch_register_changes --port $port --slave $s --range 41120:5 --range 41020:2 --interval 30`
  until 5 minutes after the expected end.
- **Pass:** informational. Record when the airflow drops and whether
  `41123/41124` change.

### W-10 — Unbalanced write and readback

- **Checks:** `41101` reports the supply target and `41102` the extract target;
  `41020` is extract and `41021` supply airflow. The current-state block and
  single reads are compared in R-12.
- **Type:** W
- **Run:** write `41120=4`, `41121=<raw 40 m³/h>`, `41122=<raw 60 m³/h>`,
  `41132=0`. After 60 s read `41100..41102` and `41020/41021`; run the
  client decode. Set-register reads may be recorded separately.
- **Pass:** `41021 ≈ 40` and `41020 ≈ 60`; status values decode correctly;
  `operation_mode = unbalanced`, `target_level = 40`,
  `extract_target_level = 60`. Repeat the block/single comparison in W-1, W-7,
  and W-11.

### W-11 — Shortcut encoding `200 + n` on the unit

- **Checks:** HW-3, unit side: does the unit run `n × 10` m³/h for
  `41122 = 200 + n`, or its stored shortcut airflow whatever `n` is?
  ([MELTEM.md](MELTEM.md#reverse-engineered-app-preset-behavior) saw `201`
  and `205` change the airflow.)
- **Type:** W
- **Run:** for `n` in `3`, `5`, `7`: write `41120=4`, `41121=0`, `41122=200+n`,
  `41132=0`; read `41100..41102` and `41020/41021` after 60 s; run the client
  decode. Then once on the supply side (`41121=205`, `41122=0`).
- **Pass:**
  - `41020 ≈ n × 10` for each `n`: the linear decode is right, HW-3 candidate
    A or C
  - the same airflow for every `n`: the value only selects the stored shortcut,
    and the target the integration reports is wrong. Report it.
  - `preset_mode` decodes `extract_only` / `supply_only`

### W-12 — Single-direction start from off

- **Checks:** HW-5: does a stopped unit accept `41120 = 4` with one side at
  `0`?
- **Type:** W
- **Run:** write `41120=1`, `41121=0`, `41132=0`; wait until `41020/41021`
  read `0` (at most 60 s). Then write `41120=4`, `41121=0`,
  `41122=<raw 40 m³/h>`, `41132=0`; read `41020/41021` after 10, 30, 60 s.
- **Pass:** `41020 ≈ 40` and `41021 = 0` back HW-5 candidate B. Both fans
  running or none: keep candidate A.

### W-13 — Sensor control modes

- **Checks:** `41120=2` with `41121 = 112` (humidity, `-F`), `144` (CO2,
  `-FC`), `16` (automatic, `-FC`); read back and decode
  (`_decode_operation_mode`).
- **Type:** W, only on units with the matching sensors
- **Run:** per supported selector: write `41120=2`, `41121=<selector>`,
  `41132=0`; after 10 s read `41100..41102` and run the client decode.
- **Pass:** status decodes the selected mode; `operation_mode` is
  `humidity_control`, `co2_control`, or `automatic`. Record raw `41101`: the
  client maps the read-side codes `112` (humidity), `144`/`176`/`208` (CO2),
  and `16`/`48`/`80` (automatic) from the ioBroker decode and Meltem app
  catalog (HW-4), which have not been observed on hardware yet.

### W-14 — Airflow scaling

- **Checks:** `M-WRG-II`: raw `0..200` ↔ `0..100` m³/h (raw `70` → 35,
  `100` → 50). `M-WRG-S`: `raw / 2` or `raw × 97 / 200`? (open question in
  [reference/modbus.md](reference/modbus.md#open-questions-and-contradictions)).
- **Type:** W
- **Run:** balanced raw writes with `write_registers`: raw `70` and `100` on an
  `M-WRG-II`. On an `M-WRG-S`, if one exists (R-1, P-4): raw `80` and `200`.
  Read `41020/41021` after 60 s each.
- **Pass:** `M-WRG-II` shows 35 and 50. `M-WRG-S` shows 40 and 100
  (`raw / 2`) or 39 and 97 (`× 97 / 200`); the result decides
  `scale_airflow_to_raw`.

### W-15 — Control settings

- **Checks:** exact readback of `42000..42005` without side effects (control
  experiment in [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md)); CO2 starting
  point range `500..1200` (Modbus) against `400..1400` (remote control).
- **Type:** W
- **Run:**
  1. `42000`: original → original + 1 → original, with
     `capture_setting_family --family humidity --label <step> --compare-latest` after each step.
  2. Optional, `-FC` units only: `42003 = 1300` (inside the remote control
     range), read back, restore at once. This is the one write outside the
     Modbus limits allowed by this plan.
- **Pass:** step 1 reads back exactly and changes nothing else. Step 2:
  record whether the unit accepts `1300` or answers `IllegalDataValueError`.

### W-16 — Integration write paths end to end

- **Checks:** the `4.0.0` write sequences and their decode against real
  hardware.
- **Type:** W
- **Run:** a script built from [B.2](#b2--integration-client-with-request-counter). Call in
  order, 15 s apart, and after each call `read_room_state` with an airflow
  plan (and a control settings plan for the last step):
  1. `client.write_level(room, 40)`: `operation_mode = manual`, `target_level = 40`
  2. `client.write_unbalanced_levels(room, 30, 50)`: `unbalanced`, `30` / `50`
  3. `client.write_preset_mode(room, "low")`: `preset_mode = low`
  4. `client.write_preset_mode(room, "intensive")`: `intensive_active = True`
  5. `client.clear_intensive(room)`: `intensive_active = False`
  6. `client.write_operating_mode(room, "off", 0, 0)`: `operation_mode = off`
  7. `client.write_control_setting(room, "humidity_starting_point", <original + 1>)`,
     then back to the original
- **Pass:** each decoded field matches within two refreshes. Restore from the
  snapshot.

### W-17 — Home Assistant coordinator balanced-write confirmation

- **Checks:** the live coordinator's exact `41121` readback for a balanced
  directional-fan write, separately from the time taken for measured airflow
  to change (HW-2, HW-7 measurement 4).
- **Type:** W
- **Run:**
  1. Use the real Home Assistant integration and a mapped room on the live
     gateway. Record the baseline and take a settings snapshot. Confirm the
     unit is not in an error state.
  2. Call `fan.set_percentage` for the supply fan at `63%`. Wait at least
     10 seconds, then call it for the extract fan at `63%`.
  3. For up to 60 seconds, record the `airflow_levels` write status,
     `expected_value`, `actual_value`, `last_error`, and read-health freshness.
  4. Stop Home Assistant before using any raw Modbus tool. Read the relevant
     status and set registers individually; do not issue raw requests while
     Home Assistant owns the serial port.
  5. Restore the exact pre-test state using the captured values. Verify the
     raw registers and measured airflow, then restart Home Assistant.
- **Pass:** the first directional write is confirmed at `63/60`; the second
  balanced write is confirmed at `63/63` within 60 seconds. Measured airflow
  may lag and is not the immediate pass criterion. Restore and verify the
  baseline before ending the test.

### W-18 — Measured airflow under the full polling load

- **Checks:** whether the integration's full read schedule for all units
  delays the measured airflow response after a write, separately from Home
  Assistant's 10-second flow polling (HW-2).
- **Type:** W on the test unit, R on all other units
- **Run:** stop Home Assistant and take the all-known snapshot. A throwaway
  script in `$out\scripts\`, built from
  [B.2](#b2--integration-client-with-request-counter), runs the integration's
  `build_jobs` plans for every discovered unit on one link at the configured
  request rate (for example 4 requests/s with 0.1 s spacing), while a second
  task reads `41020..41021` of the test unit about once per second. Write a
  balanced manual target, wait until it is measured, then write the previous
  preset with the integration's preset sequence and observe for 60 seconds.
- **Pass:** informational. Record per write the time from the returned write
  call to the first sample at the target, the largest sample gap, and the
  scheduler's read failures, timeouts, and link recycles. Restore from the
  snapshot and compare the after-capture.

### W-19 — Staged registers and a later partial commit

- **Checks:** HW-8: whether a commit that only writes `41123/41124` also
  applies `41120..41122` staged by an interrupted command, and whether staged
  registers expire.
- **Type:** W
- **Run:**
  1. Record `41020/41021` and `41100..41102`.
  2. Stage an unbalanced command without its commit:
     `write_registers --write 41120=4 --write 41121=<raw of current − 10 m³/h> --write 41122=<raw of current>`.
  3. Switch intensive on: `write_registers --write 41123=3 --write 41124=227 --write 41132=0`.
     Read `41020/41021` and `41100..41102` every 2 s for 30 s.
  4. Switch intensive off: `write_registers --write 41123=0 --write 41124=0 --write 41132=0`.
     Read the same registers every 2 s for 60 s.
  5. Restore from the snapshot and wait 10 s.
  6. Repeat step 2, wait 5 minutes, then `write_registers --write 41132=0`
     alone. Read the same registers every 2 s for 60 s.
  7. Restore from the snapshot.
- **Pass:** informational, decides HW-8: the staged unbalanced airflow
  becomes active after step 3 or 4 points to candidate B or C; it does not to
  candidate A. Step 6 shows whether staged registers expire. Record which
  commit applied the staged values, and the status values before and after.
- **Restore:** never leave intensive running; end with the snapshot state.

### W-20 — Readback timing of mode writes

- **Checks:** how soon after a mode write the coordinator's readback confirms
  it, for quick modes, intensive on and off, and leaving a quick mode
  (HW-2 candidates A and C).
- **Type:** W, about 5 minutes
- **Run:** a throwaway test in `$out\scripts\` that sets up the entry with
  polling switched off (`pref_disable_polling`) and reads every unit once with
  the full plan. Set the coordinator's settle delay to `0` and repeat its
  immediate readback back to back until the write is confirmed, at 10
  requests/s. Wrap the client's read and write methods to log start, end, and
  the decoded state. Write 12 s apart: LOW, intensive on, intensive off, leave
  the quick mode, MEDIUM, HIGH (or end on the snapshot's quick mode); three
  repetitions.
- **Pass:** informational. Record per write the number of readbacks until
  confirmation and the time after the write call. A write that needs a second
  readback argues against candidate C.

### W-21 — Mode-write readback with interleaved traffic

- **Checks:** whether reads of the other units during the settle window
  disturb the write or the other units (HW-2 candidate B, follow-up to W-3).
- **Type:** W on the test unit, R on all other units
- **Run:** as W-20 at 4 requests/s with a settle delay of `1.5 s`. A second
  task reads the airflow plan of the other units in turn, with 0.5 s pauses.
  A lock held only for each write sequence and each room read, not for the
  waits in between, lets these reads into the settle window.
- **Pass:** every write is confirmed by the same readback as in W-20, and the
  reads of the other units have no failures and no latency outliers inside the
  settle windows compared with outside.

## H — Tests that need a person

The agent prepares the measurement, asks for exactly one action, measures, and
repeats if needed.

### H-1 — Powered-off unit

- **Checks:** HW-7 measurement 2, HW-6 measurement 3: the
  answer for a really powered-off unit, its cost per job, and the effect on the
  other units.
- **Run:** start the T-5 scheduler without a ghost room in the background.
  Ask the person to switch one unit off (fuse or plug), wait 5 minutes, then
  switch it on again and wait 5 more minutes.
- **Pass:** as in T-5, with the real unit as the silent one. Also record how
  long the unit takes to answer again after power-up.
- **Result on 2026-10-14 — partial/inconclusive:** the T-5 scheduler ran for
  60 airflow rounds, with temperature and status plans every sixth round.
  The user-reported off/on confirmations were 19:17:34 and 19:20:56 CEST,
  about 3 min 22 s apart and below the five-minute limit. All 480 jobs across
  the six units succeeded, with 150 requests per slave and zero transport
  timeouts or link recycles. While powered off, slave `4` continued returning
  `60/60 m³/h`, manual/HIGH, in two requests per airflow job (231.7-232.2 ms);
  the other five units also continued to answer. The same values were returned
  after power-up, so recovery time was not measurable. The user confirmed the
  unit was disconnected and its fans had stopped; whether the gateway retained
  those values is unresolved. See
  [MELTEM.md](MELTEM.md#reads-while-a-unit-is-powered-off).

### H-2 — Freshly powered unit

- **Checks:** HW-4 measurements 1 and 4: whether the five-register read is
  refused after power-up and whether the unlock survives a power cycle.
- **Run:** right after the power-up in H-1, run R-9 before any write. Then run
  W-5. Ask for a second power cycle and run R-9 again.
- **Pass:** informational, decides HW-4 (A: unlocked by the first write;
  B: never readable on this unit).
- **Result on 2026-10-15 — cycle observed; persistence attribution
  inconclusive:** on
  slave `4`, the reported first power-off/on times were 00:45/00:46 CEST
  (minute precision). Across 120 read-only R-9 rounds at five-second
  intervals, `41100×3` stayed `[3, 230, 0]`, while all `41120`/`41121`/
  `41122` reads returned `0x05`; airflow stayed `[60, 60]`.
  The approved W-5 write (`41120=3`, `41121=120`, `41132=0`) made the
  two-register read and `41121` readable as `[3, 120]` / `120`, but
  `41120×5` and `41122` still returned `0x05`. The first follow-up was at
  about 21 s; the planned 1 s and 10 s samples were missed, while the 60 s
  sample repeated the same result. Slave `4` was restored to HIGH
  (`41120=3`, `41121=230`, `41132=0`) and verified at `[3, 230, 0]`,
  `60/60 m³/h`, error `0`. The first follow-up observer window
  (01:08:15–01:18:11 CEST) had no power cycle. In the repeat window
  (01:23:20–01:33:16), the reported off/on times were 01:25/01:26 CEST
  (minute precision). All 120 rounds kept `41100×3=[3, 230, 0]`,
  `41120×2=[3, 230]`, and `41121=230`; `41120×5` and `41122` remained at
  `0x05` in every round. The post-cycle airflow was `60/60 m³/h`, error `0`.
  This supports persistence of short-read availability at the gateway, but
  unchanged replies during power-off cannot exclude gateway caching. Details
  and the snapshot diff are under
  [HW-4](HARDWARE_BACKLOG.md#hw-4--units-that-reject-the-five-register-mode-block).

### H-3 — USB unplug and replug

- **Checks:** HW-7 measurement 6: the client recovers after
  the link disappears.
- **Run:** with the T-10 scheduler running, ask the person to unplug the USB
  cable for 30 s and plug it back in.
- **Pass:** `ModbusConnectionError` while unplugged; the client reconnects on
  its own within one airflow round after the replug; the COM port number stays
  the same (P-1). Record the recovery time and `link_recycles`.
- **Note:** a standalone `count_requests` run exits when its serial connection
  is lost. It can confirm link-loss reporting, but cannot pass the automatic
  recovery criterion; use a client that remains alive and schedules another
  job after replug, ideally the Home Assistant coordinator in H-9.
- **Raw-traffic follow-up:** after confirming a fresh baseline, start kernel
  and Home Assistant log capture before the unplug. Enable
  `tmodbus.raw_traffic` at `debug` with `logger.set_level`, then unplug the
  USB cable for 30 s and replug it. Keep the capture to this reconnect and at
  most 10 minutes of recovery; do not run another serial client or test writes.
  Record the first successful airflow read for each unit from the raw frames
  and state observer. After the window, restore `tmodbus.raw_traffic` to
  `warning` and only then request diagnostics, since the diagnostics read adds
  gateway traffic.
- **Results:** record outcomes under HW-7 in
  [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md#hw-7--validate-the-tmodbus-transport-on-the-real-gateway);
  keep this file focused on test procedures.

### H-4 — App shortcut encoding

- **Checks:** HW-3, app side: `Abluft` / `Zuluft` shortcut airflow encoded as
  `200 + airflow / 10` over the whole range.
- **Run:** run
  `watch_register_changes --range 41100:3 --range 41120:5 --interval 2` in the
  background. Ask the person to set the `Abluft` shortcut in the app to 10, 20,
  40, 60, 80, 90, and 100 m³/h and to activate it each time; then two values
  for `Zuluft`. The app reaches the unit over radio, so the USB port stays
  free for the agent.
- **Pass:** compare current target status in `41101/41102` with
  `200 + airflow / 10` for all seven values: HW-3 candidate A or C. Otherwise
  candidate B (code table). Record set-side readbacks separately.

### H-5 — Intensive from the app

- **Checks:** HW-1 measurement 5: the app writes the same `41123 = 3`,
  `41124 = 227`; then the Home Assistant power-off path.
- **Run:** ask the person to start intensive in the app; read `41100..41102`
  and `41120..41124`; then run W-8 run A from the power-off step.
- **Pass:** informational; compare with W-8.

### H-6 — Keypad LEDs and physical state

- **Checks:** the keypad LEDs for presets written over Modbus; `Abluft` /
  `Zuluft` LEDs stay dark, as with the app ([MELTEM.md](MELTEM.md)).
- **Run:** during W-7, W-8, and W-11 ask the person to check the LEDs within
  10 s of the write (they light only that long) and whether the fans run.
- **Pass:** informational.

### H-7 — Setting families

- **Checks:** [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md) (families
  `intensive`, `keypad`, `cross_ventilation`, `humidity`, `co2`);
  [TD-09](TECHNICAL_DEBT.md#td-09--shortcut-configuration-in-the-shadow-ranges-511xx--520xx)
  (shortcut configuration in `511xx` / `520xx`).
- **Run:** follow the capture workflow and stop criteria in
  SETTING_RE_BACKLOG.md: `capture_setting_family --family <f> --label baseline`;
  the person changes one app setting; capture with `--compare-latest`; the
  person reverts it; capture again. Subtract the noise from R-11.
- **Pass:** informational. A register that follows the setting value in both
  directions is a finding for MELTEM.md.

### H-8 — Unit of the control level registers

- **Checks:** `%` or m³/h for `42001`, `42002`, `42004`, `42005`, `42007`; on
  `M-WRG-S` whether `100 %` means 97 or 100 m³/h
  ([reference/modbus.md](reference/modbus.md#open-questions-and-contradictions)).
- **Run:** ask the person for the values shown in the app or on the remote
  control; compare with the R-7 values. Only conclusive on an `M-WRG-S` or
  with values that are not multiples of 10.
- **Pass:** informational.

### H-9 — Real Home Assistant instance

- **Checks:** HW-7 measurements 6 and 7 in a real installation; HW-6 measurement 2
  (log comparison with the previous release); HW-9 (poll timing of the own
  scheduler).
- **Run:** the person installs the branch on HA `2026.11` or newer on a Linux host with
  the gateway attached and shares the logs and the diagnostics download. The
  agent checks: setup with USB discovery; `port_in_use` with a second Modbus
  hub on the same port with other settings; reload and unload release the port;
  `coordinator.transport` in the diagnostics; 24 hours of logs without
  "Recycling the Meltem gateway link", compared with logs of the previous
  release.
- **Port-conflict safety:** the built-in `modbus:` YAML integration is not a
  suitable competing hub for this check. It creates and connects its own
  PyModbus serial client instead of using Home Assistant's shared
  `modbus-connection` registry; even a hub with no entities opens the port
  during setup. Do not configure it on the live Meltem port. Use only a second
  integration that acquires the endpoint through `async_get_unit` or
  `async_get_temporary_unit`, so the shared registry can reject incompatible
  link settings before another serial client opens. A duplicate Meltem entry
  is also not a port-conflict test because its configured-port unique ID
  aborts the flow first.
- **Startup follow-up:** for the progressive startup and telegram-level read
  limit, keep a fixed request rate (for example `3 req/s`) and capture three
  Core restarts with startup debug logging, including `tmodbus.raw_traffic`.
  Use only one process on the port and do not send test writes. For each run:
  1. Check successive function-`0x03` send timestamps, across all slaves and
     retry/fallback reads, against a minimum `1 / rate` interval (allow 1 ms
     for log timestamp precision). Write timing is intentionally not retuned.
  2. Record when each room's first airflow and subsequent groups appear,
     rather than waiting for a single full scan to publish all rooms.
  3. Export diagnostics and capture the data-health entity's history: groups
     not yet read must remain unknown; actual failures must remain visible.
     Compare code-5 register refusals separately from transport errors.
  4. Check that ongoing airflow polls and all slow first-pass jobs progress,
     with no new transport errors. Lower rates may lengthen the scan; record
     actual freshness rather than assuming the target intervals are met.
  5. For HW-9, change the request rate in the options while polling runs, and
     check that the new spacing starts with the next request and that no
     request breaks the old or the new minimum interval. T-11 runs the same
     check in the test harness.
  The motivating observation is recorded once in
  [MELTEM.md](MELTEM.md#home-assistant-restart-on-2026-10-08). The revised
  behavior is covered by in-memory tests, not yet verified on the live host.
- **Pass:** no new transient read failures compared with the previous release;
  every recycle explained.

### H-10 — RTU over TCP through a real bridge

- **Checks:** HW-11: setup, polling, writes, reconnects, and reconfigure over
  a raw RTU-over-TCP bridge (for example the ESP32 bridge from
  [issue #7](https://github.com/manndreas/meltem-ha/issues/7)) that exposes
  the gateway's serial link. The gateway's own LAN interface is not part of
  this test.
- **Type:** H; the person sets up the bridge, gives its address and port, and
  restarts it or pulls its network cable on request. Writes only on a unit
  released in [P-4](#p-4--ask-the-person-once).
- **Run:** in a throwaway harness test or a real Home Assistant instance, set
  up the integration with **RTU over TCP**, accept the detected profiles, and
  let it poll for at least an hour with `tmodbus.raw_traffic` logging. Then
  send one fan command and one quick mode to the released unit, ask the person
  to restart the bridge and later to pull its network cable for a minute, and
  finally reconfigure the entry from the IP address to the hostname and to USB
  and back. Export diagnostics before and after.
- **Pass:** the discovered units and profiles match USB; response times,
  timeouts, and link recycles are comparable with a USB baseline of the same
  units apart from the bridge's added latency; both writes are confirmed by
  their readbacks; polling recovers by itself after each interruption; the
  reconfigured entry keeps its units, devices, and entities. Record the
  bridge's firmware and frame-gap setting and the longest response time.

### H-11 — App modes and `41113`

- **Checks:** HW-12: whether bits `11..8` of `41113` follow the program
  selected in the app, as the app's legacy mode-word layout suggests.
- **Type:** H, read-only; the person selects modes in the app. No Modbus write.
- **Run:** on one unit that answers `41113`, run
  `& $py -m tools.watch_register_changes --port $port --slave $s --range 41100:6 --range 41113:1 --range 41020:2 --interval 2`
  in the background. Ask the person to select, one at a time with about 30 s
  in between: LOW, MED, HIGH, MANUAL 40, the extract button, the supply
  button, intensive ventilation and standby; on a sensor unit also AUTO, CO2
  and humidity. Finally ask the person to restore the original mode. Repeat
  single reads of `41113` on the other units to record which answer with
  `0x05`.
- **Pass:** informational. For every step record `41113` in hex, its bits
  `15..12` and `11..8`, and `41100..41105`. The nibble matches the app layout
  if presets and MANUAL give `1`, intensive `2` or `3`, the supply button `4`
  and the extract button `5`.
- **Partial result (2026-11-03, slave `4`):** LOW, MED, HIGH, MANUAL 40, BOOST,
  and standby were observed; `41113` was `0x01A9`, `0x41A9`, `0x02A9`, and
  `0x00A9` respectively, with a brief unclassified LOW transition value `6`.
  The extract/supply buttons opened a two-airflow settings dialog at `60/60`;
  it was cancelled without saving. A subsequent passive read found `41113`
  answering on slaves `2` and `4`, with exception `0x05` on slaves `3`, `5`,
  `6`, and `7`; `41100..41102` and `41020..41021` answered on all six. See
  [HW-12](HARDWARE_BACKLOG.md#hw-12--legacy-mode-word-41113). For any follow-up,
  cancel that dialog without saving unless a separate one-sided-flow test is
  explicitly authorized.

### H-12 — App settings page and `40901`

- **Checks:** [SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md): whether simply
  opening the app's Settings page makes local `40901` step through the values
  of the page's tags, as the app's selector sequence suggests
  ([APK_ANALYSIS.md](APK_ANALYSIS.md#reads-triggered-by-opening-a-page)).
- **Type:** H, read-only; the person only opens and closes app pages and
  changes nothing. No Modbus write, and no read of `40911`, `40949` or
  `40954`.
- **Run:** on a unit where `40901` is readable, run
  `& $py -m tools.watch_register_changes --port $port --slave $s --range 40901:1 --range 41100:3 --interval 1`
  in the background. Ask the person to open the unit's Settings page in the
  app, wait until every value is shown, note the displayed values in page
  order, and close the page. Repeat with the Interval page and the
  Temperature page.
- **Pass:** informational. The hypothesis is supported if `40901` changes
  while a page loads and its last value equals the last tag of the page
  (Settings: `76`, the buzzer; Interval: `68`; Temperature: `82` in raw units
  of 0.5 °C); it is refuted if `40901` stays constant. Intermediate values
  may be missed at a 1 s interval.

### H-13 — Override and program status

- **Checks:** HW-13: what `41103..41105` report while an override is active,
  and whether other overrides also read `0/0` in `41100/41101`.
  App programs & scheduler state (former `TD-11`, resolved):
  the status codes of the app's interval and temperature programs and the
  time-program state in `41106`.
- **Type:** H, read-only; the person operates the app, the keypad or an
  external input. No Modbus write.
- **Run:** on one unit, run
  `& $py -m tools.watch_register_changes --port $port --slave $s --range 41100:7 --range 41020:2 --interval 2`
  in the background. Ask the person for one step at a time, with at least
  60 s between steps:
  1. start intensive ventilation in the app, and after two minutes select the
     unit's original mode again; in the 2026-11-03 run, tapping BOOST a second
     time did not stop the override;
  2. start intensive ventilation on the unit's keypad, and stop it there;
  3. only where the unit has a wired external input: activate it until the
     airflow changes, release it, and wait for its run-on time (`42009`);
  4. start the interval program on the app's Interval page;
  5. start the temperature program on the app's Temperature page;
  6. only if the unit already has a time program: activate it in the app and
     deactivate it again. Do not create or change switch points.

  Finally ask the person to restore the original mode in the app and confirm
  it with a snapshot.
- **Pass:** informational. Record `41100..41106` for every step. HW-13
  candidate B is supported if intensive ventilation reads `3/227` in
  `41103/41104` while `41100/41101` read `0/0`; record the override code of
  the external input separately. For TD-11, record whether the interval and
  temperature programs read `3/231` and `2/224` in `41100/41101`, and the
  `41106` values for an active and an inactive time program.

### H-14 — Silent unit and `40101`

- **Checks:** HW-14: whether `40101` reports a powered-off unit, after how
  long, and how `40100` behaves meanwhile.
- **Type:** H, read-only, about 50 minutes. This test deliberately keeps one
  unit off longer than the five minutes of H-1. Run it only if the person
  explicitly agrees for that unit and its room, and stop as soon as they ask.
- **Run:** ask the person which unit may stay off for 35 minutes. Start
  `& $py -m tools.raw_requests --port $port --slave $s --read 40100:2 --read 41020:2 --read 41100:3 --rounds 110 --interval 30`
  in the background (about 55 minutes). Ask the person to switch the unit off
  at the fuse or plug and note the time, to wait at least 35 minutes, and then
  to switch it on again; keep reading until the rounds end.
- **Pass:** informational. Record when `40101` changes to `1` and back to
  `0`, the course of `40100`, and whether any read of the unit fails while it
  is off. HW-14 candidate B needs `40101 = 1` within the off period; candidate
  C needs `40100` to rise steadily while the unit is off.

### H-15 — Side-by-side app parity review and intensive-override diagnosis

- **Checks:**
  - Former `TD-16` (resolved, see
    [HW-13](HARDWARE_BACKLOG.md#t-13-benchmark-keypad-h-6-and-td-16-root-cause-proof-on-2026-12-29)):
    intensive ventilation cannot be switched off and `Low` has no effect
    (regression check against `v6.0.2`).
  - [TD-17](TECHNICAL_DEBT.md#td-17--side-by-side-functional-review-against-the-official-meltem-app):
    systematic side-by-side functional parity check against the official
    Meltem app (app action ↔ registers ↔ HA entity state ↔ dashboard cards,
    plus HA → app).
  - [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105):
    override source decoding in `41103..41105` (app, HA, keypad, external
    input).
  - Former `TD-11` (resolved):
    app program codes (`3/226`, `3/231`, `2/224`) and time-program state in
    `41106`.
  - [HW-14](HARDWARE_BACKLOG.md#hw-14--detecting-a-silent-unit-through-40101):
    `40101` / `40100` and app vs. HA offline display during link loss.
- **Type:** H; the person operates the official Meltem app, Home Assistant UI,
  keypad, and (where wired) external input. The agent prepares the checklist,
  watches registers and logs, evaluates findings, and records the outcome.
- **Guardrails:**
  - Run only on unit(s) released in [P-4](#p-4--ask-the-person-once); follow
    every limit, write-pacing rule, and abort criterion in
    [Safety rules](#safety-rules).
  - **Two-pass workflow on USB serial:** Home Assistant holds the gateway's
    USB serial port exclusively, so `tools/` cannot run while Home Assistant
    is connected (unless the gateway is accessed through an RTU-over-TCP
    bridge that allows a separate observation session, and still never run two
    Modbus clients on the serial port simultaneously):
    - **Pass A (Home Assistant running):** inspect entities, dashboard cards,
      debug logs, and diagnostics downloads (including `mode_status_raw`).
    - **Pass B (Home Assistant stopped, serial port free):** run read-only
      `tools/` reads and watchers (`tools.raw_requests`,
      `tools.watch_register_changes`, `tools.capture_setting_family`) while
      repeating the app, keypad, or external-input actions.
  - **Hard warning — never open the app's gateway setup or pairing pages:**
    those pages write gateway credentials and cloud binding into
    `41030..41098` on slave `1`
    ([APK_ANALYSIS.md](APK_ANALYSIS.md#gateway-modbus-tcp-frames)). Never read
    `41030..41098` on slave `1` either.
  - Verify every action physically (fan sound/airflow, keypad LEDs within
    ~10 s) and account for the app's cloud round-trip latency.
  - For every persistent setting change, follow an A-B-A cycle (snapshot
    before, change one setting, capture diff, restore baseline, verify after;
    see [Before and after every W test](#before-and-after-every-w-test),
    [H-7](#h-7--setting-families), and
    [Appendix A](#appendix-a--restoring-a-unit)). Never leave intensive
    running or a unit switched off longer than agreed.

#### Session 1 — `TD-16` control test, bisect, and core mode/override parity (priority)

##### Step 1A — `v6.0.2` control test and bisect prep

1. On a single released test unit, deploy the current tree with `make deploy`
   (note the exact commit SHA) and test two transitions: **intensive on →
   off** and **intensive on → `Low`**. Record entity states, card warnings,
   and whether physical airflow drops.
2. Deploy official release `v6.0.2` to the same Home Assistant instance (pass
   `--release-source git` if offline; `deploy_ha` saves a pre-deploy backup
   under `tmp/ha-backups/`):

   ```powershell
   & $py -m tools.deploy_ha --release v6.0.2 --apply --restart
   ```

   POSIX equivalent (from the repository root):

   ```bash
   .venv/bin/python -m tools.deploy_ha --release v6.0.2 --apply --restart
   ```

3. Repeat **intensive on → off** and **intensive on → `Low`** on the exact
   same unit using Home Assistant's entity controls (`v6.0.2` predates the
   custom dashboard cards).
4. Restore the local tree afterwards using the pre-deploy backup or
   `make deploy`:

   ```powershell
   & $py -m tools.deploy_ha --rollback tmp\ha-backups\<file>.tar.gz --apply --restart
   ```

   POSIX equivalent:

   ```bash
   .venv/bin/python -m tools.deploy_ha --rollback tmp/ha-backups/<file>.tar.gz --apply --restart
   # or: make deploy
   ```

5. **Branch rule:**
   - **If `v6.0.2` works and current `main` fails:** confirmed code
     regression — run `git bisect` over `v6.0.2..main` (roughly 7 steps),
     checking `#99`/`#101` (stale intensive clear), `#81` (`write_controller.py`
     extraction), and `#33` (backend hardening) first.
   - **If `v6.0.2` fails too:** device or configuration state (for example a
     foreign override or RF-link state) — proceed straight to Step 1B.

##### Step 1B — Read-only capture while override is active

- **Pass A (Home Assistant running):**
  1. Enable debug logging for `custom_components.meltem_ventilation` (for
     example via `logger.set_level`).
  2. Record:
     - unit slave address, configured profile, and firmware version (`40004`);
     - deployed integration version / commit SHA;
     - how intensive started (room card, house card, Meltem app, keypad, or
       external 230 V input);
     - whether an external 230 V control input is wired or enabled in unit
       settings;
     - whether the fan physically remains at intensive airflow and whether
       the override stops by itself after the run-on time (or when an external
       contact opens);
     - `rf_comm_status` and any mismatch / "deviating feedback" text shown on
       cards or entities.
  3. Download the Home Assistant diagnostics JSON while the override is active
     and after attempting to stop it (confirm `mode_status_raw` is present).
- **Pass B (Home Assistant stopped, serial port free):**
  Verify the port is free ([P-3](#p-3--port-is-free-and-the-gateway-answers)),
  then capture the active override state read-only. On USB serial, either stop
  Home Assistant right after triggering the override in Pass A, or trigger and
  clear intensive via the Meltem app, unit keypad, and (if wired) external
  input while the watcher runs. (Watching live while Home Assistant writes
  requires an RTU-over-TCP bridge; never open a USB serial port from two
  processes.)

  Point-in-time read-only snapshot (`tools.raw_requests`):

  ```powershell
  & $py -m tools.raw_requests --port $port --slave $s --read 41100:7 --read 41123:3 --read 41020:2 --read 40100:2 --read 42006:4 |
      Tee-Object "$out\H-15-override-snapshot-slave$s.txt"
  ```

  POSIX equivalent:

  ```bash
  .venv/bin/python -m tools.raw_requests --port "$port" --slave "$s" \
    --read 41100:7 --read 41123:3 --read 41020:2 --read 40100:2 --read 42006:4 |
    tee "$out/H-15-override-snapshot-slave$s.txt"
  ```

  Live change watcher (`tools.watch_register_changes`) while starting and
  stopping intensive via HA (between restarts or over a bridge), the Meltem
  app, keypad, and (if wired) external input:

  ```powershell
  & $py -m tools.watch_register_changes --port $port --slave $s --range 41100:7 --range 41123:3 --range 41020:2 --range 40101:1 --interval 2 |
      Tee-Object "$out\H-15-override-watch-slave$s.txt"
  ```

  POSIX equivalent:

  ```bash
  .venv/bin/python -m tools.watch_register_changes --port "$port" --slave "$s" \
    --range 41100:7 --range 41123:3 --range 41020:2 --range 40101:1 --interval 2 |
    tee "$out/H-15-override-watch-slave$s.txt"
  ```

  *(Note: `41123..41125` may return exception `0x05` if no set write occurred
  since the last gateway restart; `raw_requests` and `watch_register_changes`
  report that per range and continue reading the remaining ranges.)*

##### Step 1C — Session 1 parity matrix (modes, intensive/overrides, parallel use)

Copy this table into `$out\SUMMARY.md` and run Pass A (HA running, compare
entities/cards and app) and Pass B (HA stopped, watcher active for app/keypad/
external-input steps) on the released unit. Check both directions (app → HA
and HA → app) where applicable.

| Case | App / HA Action | Registers to Watch | Expected HA Entity & Card State | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Standby / off | Switch unit off in app; repeat from HA and verify app display | `41100..41102` (`1/0/0`), `41020..41021` (`0/0`) | `operation_mode = off`, fans `0/0 m³/h`, card shows Off, no mismatch | | |
| Quick modes (`LOW` / `MED` / `HIGH`) | Select `LOW`, `MED`, `HIGH` in app; repeat from HA room card and verify app display | `41100..41102` (`3/228`, `3/229`, `3/230`), `41020..41021` | `preset_mode` matches `low` / `medium` / `high`, target confirmed, matching card pill active | | |
| Manual balanced target | Set balanced target (e.g. `40 m³/h`) in app; repeat via HA slider/fan entity | `41100..41102` (`3 / 200+airflow/10`), `41121`, `41020..41021` | `operation_mode = manual`, `target_level = 40`, balanced airflow shown, no preset active | | |
| Unbalanced / one-sided | Set different supply/extract targets (e.g. `30 / 50 m³/h`) in HA; test app `Abluft` / `Zuluft` shortcut (cancel settings dialog unless authorized per [H-11](#h-11--app-modes-and-41113)) | `41100..41102`, `41020..41021` | `operation_mode = unbalanced` (or `extract_only` / `supply_only`), supply/extract targets and measured flows match | | |
| Sensor modes (if fitted: `-F` / `-FC`) | Select humidity control, CO2 control, and automatic in app and HA | `41100..41102` (`2/112`, `2/144\|176\|208`, `2/16\|48\|80`), `41020..41021` | `operation_mode` matches `humidity_control` / `co2_control` / `automatic`; record raw `41101` ([W-13](#w-13--sensor-control-modes)) | | |
| Intensive — app start & stop | Start BOOST/intensive in app, wait ≥ 30 s, stop via original mode in app (note [H-13](#h-13--override-and-program-status)); repeat stopping via HA `intensive off` and `Low` | `41100..41106`, `41123..41125`, `41020..41021` | `41100..41101 = 0/0`, `41103..41104 = 3/227`, `intensive_active = True`; stops cleanly to base mode without mismatch | | |
| Intensive — HA start & stop (`TD-16`) | Start intensive from HA room card and house card; test `intensive on → off`, `intensive on → Low`, and `intensive on → unit off` | `41100..41106`, `41123..41125`, `41020..41021` | Intensive activates, clears cleanly on stop/`Low`/off; card does not falsely show `Low` active while override persists; zero deviating-feedback warnings | | |
| Intensive — keypad start & stop | Start intensive on the unit keypad ([H-6](#h-6--keypad-leds-and-physical-state)), inspect HA/registers, stop on keypad; repeat trying to stop from HA | `41100..41106`, `41123..41125`, `41020..41021` | Record `41103..41105` code (`HW-13`); verify whether HA reports intensive and whether HA can end a keypad override | | |
| Intensive — natural timeout | Start intensive (HA or app), let it run out ([W-9](#w-9--intensive-ends-by-itself)), then send a non-preset write (manual or humidity control) | `41100..41106`, `41123..41125`, `41020..41021` | Base mode resumes at timeout; subsequent APPLY does not restart intensive | | |
| External 230 V input override (if wired) | Activate external input until airflow rises; try HA `intensive off` and `Low`; release contact and wait for run-on time (`42009`) | `41100..41106`, `41123..41125`, `41020..41021`, `42006..42009` | Record `41100..41105` (`HW-13` / `TD-16`); note whether `0/0` causes false intensive display and mismatch on HA stop | | |
| Parallel app change during pending HA write / optimistic overlay | Send a mode or airflow command in HA and immediately select a different mode in the app while HA confirmation or optimistic overlay is active | `41100..41106`, `41020..41021`, HA logs & card state | HA supersedes cleanly and converges to the unit's actual state after refresh; no stuck overlay or permanent mismatch warning | | |

#### Session 2 — App programs, persistent settings, link failure, and feature gaps

Before changing any persistent setting, take a baseline capture with
`capture_setting_family --family all_known --label before-H15-<setting>`,
change one setting at a time, capture with `--compare-latest`, revert to the
original value, and verify the post-restore diff (subtracting noise from
[R-11](#r-11--shadow-ranges-and-their-noise); see
[SETTING_RE_BACKLOG.md](SETTING_RE_BACKLOG.md)).

| Case | App / HA Action | Registers to Watch | Expected HA Entity & Card State | Result | Notes |
| --- | --- | --- | --- | --- | --- |
| Time program (`TD-11`) | If a schedule already exists, activate and deactivate it in the app without editing switch points ([H-13](#h-13--override-and-program-status)) | `41100..41106` (`41106`: `0`/`1`/`3` or `2`/`4`), `41020..41021` | Record `41106` values; verify HA reflects any switch-point mode change without false mismatch warnings | | |
| Interval program (`TD-11`) | Start interval program on app Interval page, observe ≥ 60 s, restore original mode | `41100..41106` (check `3/231`), `41020..41021` | Record raw `41100..41106` and current HA display (manual with measured airflow pending `TD-11`) | | |
| Temperature / night program (`TD-11`) | Start temperature program on app Temperature page (and night ventilation if exposed), observe ≥ 60 s, restore original mode | `41100..41106` (check `2/224`, `3/226`), `41020..41021` | Record raw `41100..41106` and current HA display (unknown mode / manual pending `TD-11`) | | |
| Preset airflows (`LOW` / `MED` / `HIGH`, A-B-A) | Change one preset airflow by one step in app, verify effect, restore original value | `41020..41021`, `all_known` (`511xx`/`520xx`), optional `40901` ([H-12](#h-12--app-settings-page-and-40901)) | Note any register that moves in both directions; HA reflects updated measured airflow while preset is active | | |
| Intensive airflow & duration (A-B-A) | Change intensive airflow or duration by one step in app, verify, restore original value | `all_known`, `41020..41021` (if tested while active) | Note any register tracking the change; restore baseline cleanly | | |
| Humidity & CO2 curves (A-B-A, sensor units) | Change one setting (`42000..42005`) in app, compare with HA `number` entities & Unit Settings card, restore; repeat HA → app | `42000..42005`, `all_known` | HA and app agree on every parameter value and unit; no side effects on other registers | | |
| External 230 V input settings (A-B-A) | Compare app values with HA external-input entities / Unit Settings card; change one of `42007..42009` A-B-A and restore (never write `42006` over Modbus) | `42006..42009`, `all_known` | HA and app agree on level (`42007`), switch-on delay (`42008`), and run-on time (`42009`); record `42006` read-only | | |
| Buzzer / acoustic signal (A-B-A) | Toggle acoustic signal in app, capture diff, restore original state | `all_known` (subtracting [R-11](#r-11--shadow-ranges-and-their-noise) noise) | Record whether any register follows the toggle in both directions | | |
| Filter days & filter reset check | Compare remaining filter days (`41027`) and filter-due flag (`41017`) between app and HA; inspect whether the app offers a filter reset (do **not** trigger a real reset without explicit approval) | `41027`, `41017`, `all_known` | HA filter days and filter-due sensor match app; if a reset is explicitly approved, capture whether any undocumented register changes | | |
| Link failure — mains-off / RF loss (`HW-14`) | With explicit agreement (≤ 5 min quick check or combined with [H-14](#h-14--silent-unit-and-40101) for > 30 min), switch unit off at fuse/plug, compare app offline state vs. HA availability, Data Health, and `rf_comm_status`, then power back on | `40100..40101`, `41020..41021`, `41100..41102` | Record exact time `40101` flips, `40100` progression, and when app vs. HA mark the unit offline and recovered | | |
| Feature-gap inventory | Review remaining app pages (never gateway setup/pairing!) and list functions present only in the app or only in HA | *(none — UI inspection)* | Gap list ready for [IDEAS.md](IDEAS.md) | | |

#### Pass and recording

- **Pass:** informational and diagnostic. Restore every touched unit to its
  baseline state and confirm `41016 = 0` and settled airflow before finishing.
- **Recording:** keep raw captures, logs, and HA diagnostics downloads in
  `$out` and summarize them in `$out\SUMMARY.md` per
  [Recording results](#recording-results). Copy essential reviewed captures
  into `docs/dev/measurements/<date>/`. Write each finding up once in its
  canonical document:
  - Override register evidence (`41103..41105`, `TD-16` field report) under
    [HW-13](HARDWARE_BACKLOG.md#hw-13--temporary-override-status-4110341105)
    in [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md), and link-loss evidence
    under [HW-14](HARDWARE_BACKLOG.md#hw-14--detecting-a-silent-unit-through-40101).
  - Confirmed register, program, and app-parity observations in
    [MELTEM.md](MELTEM.md).
  - Diagnosis outcome, bisect commit (if regression), and updated status in
    [TECHNICAL_DEBT.md](TECHNICAL_DEBT.md) (`TD-16`, `TD-17`, `TD-11`,
    `TD-07`).
  - Feature-gap inventory in [IDEAS.md](IDEAS.md).

## HW-7 — Post-release tmodbus validation

`4.0.0` has been released. The measurements below remain open post-release
validation for the tmodbus transport; they are not a release gate for that
version. Record each result as `pass`, `fail`, `inconclusive`, `blocked`, or
`skipped`, and keep HW-7 open while required observations remain incomplete or
incomparable.

| HW-7 measurement | Question | Tests |
| --- | --- | --- |
| 1. Benchmarks | latency and timeout rate against the pymodbus baseline | T-1, T-2, T-3, T-4 |
| 2. Powered-off unit | timeout or code 10/11, requests per job, unwanted `disconnect()` | G-5, T-5, H-1 |
| 3. Mode status map | block/single parity and M-WRG-S validation (HW-4) | R-12, H-2 |
| 4. Writes | write confirmation via the exact `41121` readback, settle time, lock duration (HW-2) | W-1, W-2, W-3, W-6, W-17, W-20, W-21 |
| 5. Busy | does the gateway answer code 6, and for how long | T-6 |
| 6. Link lifecycle | USB replug, reload, unload release and reopen the port | T-7, T-9, H-3, H-9 |
| 7. Soak | 24 hours of operation with all units | T-10, H-9 |

## Not covered

- Switching to 9600 baud via `30000` or changing the slave address via
  `30002`: changes the bus settings; never written by this plan.
- The gateway LAN interface and the cloud API.
- A gateway factory reset: removes all radio pairings.

### H-16 — Key 4 supply-only / extract-only modes

- **Checks:** HW-17: whether a Modbus write can put the unit into the
  supply-only / extract-only mode that the Meltem app and the `M-WRG-II` Key 4
  show as a mode of its own, and whether the keypad lights a Key-4 LED.
- **Type:** H and W; the person operates the app and watches the keypad. Writes
  only on a unit released in [P-4](#p-4--ask-the-person-once) and its state is
  restored afterwards ([Appendix A](#appendix-a--restoring-a-unit)).
- **Run:** with `watch_register_changes --range 41100:6 --range 41113:1 --range 41020:2 --interval 2`
  in a second session (or one after another when only USB is available), for
  each path below record the registers and ask the person what the app shows
  and whether a keypad LED lights within 10 s:
  1. physical Key-4 press (`Abluft`, then `Zuluft`; `M-WRG-II` only);
  2. app `Abluft` / `Zuluft` shortcut at 50 m³/h;
  3. Modbus shortcut write `41120=4`, one side `205`, other `0`, `41132=0`
     (as in [W-11](#w-11--shortcut-encoding-200--n-on-the-unit));
  4. Modbus one-sided write through the integration path at `50` and at a
     non-multiple such as `45` m³/h;
  5. leave the mode via LOW, MANUAL, Intensive and the schedule switch.
  Repeat 2-4 on an `M-WRG-S` and on a `-F` / `-FC` unit if available.
- **Pass:** informational. Candidate A needs the app to show the mode and the
  status registers to match a physical press for path 3; candidate B needs the
  same for path 4 at the multiple of `10`; otherwise candidate C
  ([HW-17](HARDWARE_BACKLOG.md#hw-17--can-home-assistant-set-a-real-key-4-supply-only--extract-only-mode)).
  Record whether any Modbus path can ever light a keypad LED.

## Recording results

Keep raw output in the local results directory outside the repository; do not
link to files that are not checked in. Keep the summary in `$out\SUMMARY.md`.
If raw evidence is essential to a durable hardware finding, copy only the
relevant, reviewed capture into `docs/dev/measurements/<date>/` and link that
tracked copy. When a write-up names a capture that stays local, mark it as
"local, not archived" so nobody looks for it in the repository:

| ID | Time | Units | Result | Key numbers | Raw file |
| --- | --- | --- | --- | --- | --- |
| G-5 | 2026-05-01 10:12 | 15 | pass | `ModbusTimeoutError`, 805 ms | `G-5.txt` |

Result is one of `pass`, `fail`, `inconclusive`, `blocked`, or `skipped`, with
a reason for every result other than `pass`.

Afterwards, move the findings into the documentation. Write each run up in
detail exactly once; every other document gets at most a short summary and a
link to that write-up:

- **HW items:** add a dated subsection with the numbers to the item in
  [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md), update its status, and name the
  candidate the numbers support. This is the detailed write-up of the run.
- **Behavior the run establishes:** a short finding under the matching topic
  in [MELTEM.md](MELTEM.md) that links to the HW subsection. For resolved items
  the decision moves to [DEVELOPER.md](DEVELOPER.md).
- **Hardware observations without an open HW item** (islands, encodings,
  product IDs, word order, swap, host and link behavior): the detailed
  write-up goes under the matching topic in [MELTEM.md](MELTEM.md), with the
  date and the software version of the unit.
- **Answers to manufacturer open questions:** do not edit the manufacturer
  tables in `docs/dev/reference/`. Record the observation in MELTEM.md and link it
  from the open question.
- **HW-7 validation:** note under HW-7 which of its seven measurements passed,
  see [HW-7 post-release validation](#hw-7--post-release-tmodbus-validation).
- **This plan:** do not add results to the test descriptions; it only
  describes how to measure. A new procedure, such as a new test ID, is added
  here as a test.

Report to the person: failed and inconclusive tests, the candidate solutions
the data supports, and the H tests still open.

## Appendix A — Restoring a unit

Restore from the `before-<ID>` snapshot. Write in the order shown, with
`write_registers --write ...`, and check that every line ends in `ok`.

| `41120` in the snapshot | Restore sequence |
| --- | --- |
| `1` (off) | `41120=1`, `41121=0`, `41132=0` |
| `2` (sensor control) | `41120=2`, `41121=<112, 144 or 16>`, `41132=0` |
| `3` (manual or preset) | `41120=3`, `41121=<raw or 228..230>`, `41132=0` |
| `4` (unbalanced or shortcut) | `41120=4`, `41121=<value>`, `41122=<value>`, `41132=0` |
| unreadable (HW-4) | Do not infer a restoration target from `41021`; stop unless an explicit nonzero balanced restore target and sequence were approved. |
| `0` or another unrecognised value | No restoration sequence is established; stop until a separate restoration plan has been reviewed. |

- If the snapshot shows intensive (`41123=3`, `41124=227`), restore the base
  mode only; restarting intensive would restart its timer. Record it.
- If the mode is unreadable and either airflow direction is zero, do not use
  the unreadable-mode balanced fallback without an explicit restore target.
  A zero target is not a valid balanced running target; stop and clarify the
  restore sequence before any W test.
- Control settings: write back every changed `42000..42005` register.
- For nonzero balanced targets, raw is `round(target × 200 / max airflow)`;
  `max airflow` is 100 for `M-WRG-II` and 97 for `M-WRG-S`.

## Appendix B — Request tools and custom scripts

Custom scripts go to `$out\scripts\` and run from the repository root, for
example `& $py "$out\scripts\w16.py" $port 3`. `PYTHONPATH` from P-2 makes
`tools.*` importable.

### B.1 — Raw requests with exception class and latency

`tools/raw_requests.py` sends single requests to one unit and prints the
answer or the exception class with the latency. The summary counts answers,
error classes, and the total time per request.

- no request options: `41100` ×3, then `41120` ×5, `41120` ×2, `41121` ×1,
  `41122` ×1 (R-9)
- `--read 41020:2` or `--read 41000-41013`: holding registers, repeatable,
  sent in this order; `--read input:41020:2` uses function `0x04`
- `--diagnostics`, `--server-id`, `--device-id`: `0x08` sub-function `0` with
  `0x1234`, `0x11`, `0x2B/0x0E`
- `--rounds 20 --interval 120`: repeat the requests; the interval runs from
  the start of one round to the next

### B.2 — Integration client with request counter

`tools/count_requests.py` runs the integration's own client, loaded via
`tools/_integration.py` with a small package stub, and counts the requests per
slave, including retries.

- `--plan airflow|temperatures|status|slow|full`, repeatable; `NAME/EVERY`
  runs a plan only in every EVERY-th round, so `--plan temperatures/6` with
  `--interval 10` runs it every 60 s
- `--rounds`, `--interval`: number of rounds and seconds from one round to the
  next
- `--slaves 3,5`: poll only these units; `--ghost 15`: add an unconfigured
  address as an `ii_plain` room
- `--profile 3=s_plain`: the profile of an `M-WRG-S` (see the notes in [W](#w--writes-on-a-released-test-unit))
- `--show-state`: print the decoded room state after every job
- `--diagnostics-every N`: print `client.transport_diagnostics()` and the
  request counts every N rounds
- `--csv FILE`: append one line per job (time, slave, plan, result, requests,
  `latency_ms`)

Tests with their own sequence (W-3, W-16) import the module in a script:

```python
"""Decode every room through the integration client and count the requests."""

import asyncio
import sys

import tools.count_requests as cr

bil = cr.bil


async def main(port: str) -> None:
    link = bil.open_connection(port)
    try:
        rooms = await bil.discover_rooms(link, port)
        client = cr.counting_client(link, port)
        for room in rooms:
            state = await client.read_room_state(room, bil.RoomState(), cr.PLANS["airflow"])
            print(room.slave, cr.describe(state))
        print(client.transport_diagnostics(), dict(cr.CountingUnit.counts))
    finally:
        await link.close()


asyncio.run(main(sys.argv[1]))
```

Building blocks for the tests:

- rooms: `await bil.discover_rooms(link, port, {slave: profile})`; ghost room:
  `bil.RoomConfig(key="ghost", name="Ghost", profile="ii_plain", slave=15)`
- plans: `cr.PLANS[name]`, `bil.RefreshPlan()` (everything) or
  `bil.RefreshPlan.only(...)` with
  `refresh_airflow`, `refresh_temperatures`, `refresh_environment`,
  `refresh_status`, `refresh_filter`, `refresh_operating_hours`,
  `refresh_rf_diagnostics`, `refresh_control_settings`
- probe: `await bil.detect_slave_details(bil.prepare_unit(link.for_unit(s), s, bil.new_transport_policy()))`
- writes: `client.write_level`, `write_unbalanced_levels`,
  `write_operating_mode`, `write_preset_mode`, `clear_intensive`,
  `write_control_setting`
- counters: `client.transport_diagnostics()`, `cr.CountingUnit.counts`
- tmodbus retries, including busy: `logging.basicConfig(level=logging.DEBUG)`
