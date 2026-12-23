# AGENTS.md

## Project

- Home Assistant custom integration for Meltem `M-WRG` ventilation units via the `M-WRG-GW` gateway
- Integration domain: `meltem_ventilation`

## Important files

- `custom_components/meltem_ventilation/manifest.json`: Home Assistant metadata and integration version
- `custom_components/meltem_ventilation/const.py`, `platforms.py`: Home Assistant-free profile/register/entity-domain metadata and Home Assistant `Platform` mappings
- `custom_components/meltem_ventilation/modbus_client.py`: async room reads and write sequences
- `custom_components/meltem_ventilation/mode_codec.py`: mode and quick-mode register writes, airflow scaling, and decoding of the mode status map
- `custom_components/meltem_ventilation/modbus_helpers.py`: link parameters, unit preparation, discovery, setup probes
- `custom_components/meltem_ventilation/device/`: register blocks as `modbus-connection` components (`components.py`), room/probe/gateway devices (`device.py`), and the shared retry policy (`transport.py`)
- `custom_components/meltem_ventilation/coordinator.py`: own poll scheduler, gateway lock, request-rate cap, backoff, and write orchestration
- `custom_components/meltem_ventilation/room_runtime.py`: the coordinator's bookkeeping per unit between reads and writes
- `custom_components/meltem_ventilation/gateway_reads.py`: on-demand gateway and room values (`OnDemandReads`), read only while an entity or check needs them
- `custom_components/meltem_ventilation/polling.py`, `read_health.py`, `levels.py`, `overlay.py`, `write_confirmation.py`: job planning, read freshness, airflow targets, pending values, and write outcomes used by the coordinator
- `custom_components/meltem_ventilation/diagnostics.py`, `cumulative_diagnostics.py`, `button.py`, `system_health.py`: diagnostics download, persisted communication counters and their reset button, and Home Assistant System Health
- `custom_components/meltem_ventilation/missing_sensors.py`, `repairs.py`, `new_units.py`: repair issues and fix flows for sensors that report no value and for units the gateway reports but that are not set up
- `custom_components/meltem_ventilation/units.py`, `identifiers.py`: units as config subentries, and the unique IDs and device identifiers derived from them
- `custom_components/meltem_ventilation/entity.py`: shared entity base classes and `room_has_entity`, the single rule for which entities a unit has
- `custom_components/meltem_ventilation/environment.py`, `thermal_energy.py`: derived absolute humidity, dehumidification readiness, heat recovery/loss power, and cumulative `kWh` `RestoreSensor` integrators
- `custom_components/meltem_ventilation/gateway_connection.py`: serial, RTU-over-TCP, and Modbus TCP/MBAP connection models and link parameters
- `custom_components/meltem_ventilation/config_flow.py`: setup, USB discovery, reconfigure (serial or network connection); `options_flow.py`: request rate, dashboard settings, and unit rescans; `subentry_flow.py`: add a unit, change its profile; `flow_helpers.py`: their shared gateway-backed discovery, probes, and profile form
- `custom_components/meltem_ventilation/migration.py`: config entry migrations from older schemas
- `custom_components/meltem_ventilation/fan.py`: the two directional airflow controls, the primary control path
- `custom_components/meltem_ventilation/services.py`, `services.yaml`: `set_airflow` (native m³/h), `set_cross_ventilation`, and `export_dashboard_config` (YAML/JSON response) actions
- `custom_components/meltem_ventilation/number.py`: per-series humidity/CO2 thresholds and optional external-input settings
- `custom_components/meltem_ventilation/strings.json`: English entity/config strings
- `custom_components/meltem_ventilation/translations/`: localized entity/config strings (`en`, `de`)
- `custom_components/meltem_ventilation/i18n.py`, `locale/{en,de}.json`: zero-dependency runtime localization for dashboard headings and frontend cards (synced into `frontend/src/generated/card_i18n.ts`)
- `frontend/` (repo root) & `custom_components/meltem_ventilation/frontend/`: TypeScript + Lit Lovelace strategies, design system, and custom cards compiled via `esbuild` into `bundle/meltem-ventilation-strategy.js` + `bundle/chunks/`, backed by Python Lovelace builders (`dashboard.py`), sidebar panel (`panel.py`), typed WS schemas (`schemas.py` → `frontend/src/generated/ws_types.ts`), and coalesced push subscriptions (`subscriptions.py`)
- `docs/dev/UI_STYLE_GUIDE.md`: Home Assistant–first visual, accessibility, and Modbus-safe UX guide for all custom cards and dashboard views
- `tools/`: scripts for a live gateway, run as modules from the repository root (`python -m tools.<name>`); their link settings are in `tools/_link.py`
- `docs/`: user-facing integration and automation documentation
- `docs/dev/reference/`: manufacturer reference extracted from the original Meltem documents (originals in gitignored `docs/meltem/`)
- `docs/dev/MELTEM.md`: observed register behavior, gateway quirks, and traced app writes
- `docs/dev/DEVELOPER.md`: implementation notes and the decisions behind them
- `docs/dev/HARDWARE_BACKLOG.md`: open findings that require live-gateway testing
- `docs/dev/LIVE_GATEWAY_TESTS.md`: test plan for running those checks on the live gateway; follow its safety rules
- `docs/dev/SETTING_RE_BACKLOG.md`: parked reverse engineering of app settings, with its measurement log
- `CHANGELOG.md`: release history
- `tests/components/meltem_ventilation/common.py`: shared test doubles (`mock_coordinator`, `FakeCoordinatorClient`) and the helpers that drive single scheduler steps

## Working rules

- Keep user-visible terminology aligned with the Meltem manuals where practical
- Put new manufacturer facts into the matching file under `docs/dev/reference/` with a source ID; put hardware observations into `docs/dev/MELTEM.md`
- Write up each live measurement in detail only once: under its HW item in `docs/dev/HARDWARE_BACKLOG.md`, or under the matching topic in `docs/dev/MELTEM.md` when no HW item applies; elsewhere summarise and link. `docs/dev/LIVE_GATEWAY_TESTS.md` describes procedures, not results
- Refer to items in `docs/dev/TODO.md` by their permanent `TODO-n` ID, never by list position
- Never commit the original Meltem PDFs; summarize facts in own words instead of copying text or figures
- Be conservative with Modbus timing and grouped reads; gateway behavior is sensitive
- Keep the `register_ranges` of the components unchanged unless a gateway benchmark backs the change; the parity test in `tests/components/meltem_ventilation/test_modbus_client.py` guards them
- Do not remove or rewrite observed hardware quirks without checking `docs/dev/MELTEM.md` and `docs/dev/DEVELOPER.md`
- Keep the link settings in `tools/_link.py` in line with `const.py`; `tests/components/meltem_ventilation/test_tools.py` checks them
- When changing versioned release metadata, update `custom_components/meltem_ventilation/manifest.json` (single source of truth; `pyproject.toml` declares `dynamic = ["version"]`) and `CHANGELOG.md`; the release workflow rejects a tag that differs from `manifest.json` (see Git, PR & release workflow)

## Validation

- Tests need Python `>= 3.14.2` (`uv sync --frozen --group dev && npm ci`); see `CONTRIBUTING.md` for the setup and the Windows workarounds
- Run everything CI runs with `make check` (or `make check-full` to include real-Chromium browser tests). Run tests with `pytest -n auto --dist worksteal`, lint with `ruff check custom_components tests tools`, type-check with `mypy` (strict across `custom_components/meltem_ventilation`, `tests`, and `tools`), and check the TypeScript + Lit frontend with `make js-check` and `make test-browser`; CI runs all of these plus `ruff format --check`, repository hygiene, Markdownlint, hassfest, and HACS validation (with PR path filtering and `.mypy_cache` / Playwright caching), gathered in a final `CI Gate` job (`.github/workflows/ci.yml`)
- Focused runs are usually enough while iterating, for example:
  - `pytest tests/components/meltem_ventilation/test_modbus_client.py`
  - `pytest tests/components/meltem_ventilation/test_transport.py`
  - `pytest tests/components/meltem_ventilation/test_config_flow.py`
  - `pytest tests/components/meltem_ventilation/test_entity_descriptions.py`
- After an intended change to entities or the diagnostics download, regenerate the snapshots with `pytest tests/components/meltem_ventilation/test_snapshots.py --snapshot-update` and review the diff

## Git, PR & release workflow

- **Never commit or push directly to `main`.** Always work on a dedicated
  feature, fix, docs, or chore branch created from up-to-date `main`
  (e.g. `feat/<topic>`, `fix/<topic>`, `docs/<topic>`, `chore/<topic>`).
- **Update changelog & docs in the same branch:** For every notable feature,
  user-facing change, or fix, update `CHANGELOG.md` (a new `## Unreleased`
  section above the latest release, written for users), `README.md`, and the
  affected docs in `docs/` and `docs/dev/` before committing.
- **Standard PR flow (end-to-end):**
  1. Ensure `main` is up to date (`git checkout main && git pull --ff-only`)
     and create a topic branch (`git checkout -b <type>/<topic>`).
  2. Implement the change, update `CHANGELOG.md` and affected docs, and pass
     the full local validation suite (`make check`).
  3. Commit using Conventional Commits (`feat(scope): …`, `fix(scope): …`,
     `docs: …`, `chore(scope): …`) and push the branch (`git push -u origin <branch>`).
  4. Open a pull request (`gh pr create`) with a clear summary and validation
     checklist.
  5. Wait for all required GitHub Actions checks (including `CI Gate`) to pass
     (`gh pr checks --watch`) — never merge with red or pending checks.
  6. Merge cleanly via squash-merge and delete the remote/local branch
     (`gh pr merge --squash --delete-branch`), then return to `main` and fast-forward
     (`git checkout main && git pull --ff-only`).
- **Versioning & releases:** `custom_components/meltem_ventilation/manifest.json`
  is the single source of truth for the version (`pyproject.toml` declares it as
  `dynamic`, `package.json` has none; `test_entity_descriptions.py` enforces
  this). Bump it together with `CHANGELOG.md` via a release PR
  (`chore(release): …`). After the release PR is merged and the `CI` run on
  `main` is green (`gh run list --branch main --limit 3`), tag and push `vX.Y.Z`
  on `main`; `release.yml` rejects tags that disagree with `manifest.json` or
  whose `main` CI run has not passed, and extracts release notes directly from
  `CHANGELOG.md`.
