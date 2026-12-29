# AGENTS.md

## Project

- Home Assistant custom integration for Meltem `M-WRG` ventilation units via the `M-WRG-GW` gateway
- Integration domain: `meltem_ventilation`

## Important files

- `custom_components/meltem_ventilation/manifest.json`: Home Assistant metadata and integration version
- `custom_components/meltem_ventilation/const.py`, `platforms.py`: Home Assistant-free profile/register/entity-domain metadata and Home Assistant `Platform` mappings
- `custom_components/meltem_ventilation/modbus_client.py`: async room reads and write sequences
- `custom_components/meltem_ventilation/mode_codec.py`: mode and quick-mode register writes, airflow scaling, and decoding of the mode status map
- `custom_components/meltem_ventilation/modbus_helpers.py`: error translation, serial port resolution, unit preparation, discovery, and setup probes
- `custom_components/meltem_ventilation/device/`: register blocks as `modbus-connection` components (`components.py`), room/probe/gateway devices (`device.py`), and the shared retry policy (`transport.py`)
- `custom_components/meltem_ventilation/coordinator.py`: coordinator lifecycle, gateway lock, request-rate cap, and state dispatch; delegates poll scheduling to `polling.py` (`PollScheduler`) and write orchestration to `write_controller.py` (`WriteController`)
- `custom_components/meltem_ventilation/models.py`: room configuration/state snapshots, read health, per-unit `RoomRuntime` bookkeeping between reads and writes, and `room_has_entity` (the single rule for which entities a unit has)
- `custom_components/meltem_ventilation/gateway_reads.py`: on-demand gateway and room values (`OnDemandReads`), read only while an entity or check needs them
- `custom_components/meltem_ventilation/polling.py`, `read_health.py`, `levels.py`, `overlay.py`, `write_confirmation.py`, `write_controller.py`: job planning, read freshness, airflow targets, pending values, write outcomes, and serialized write orchestration used by the coordinator
- `custom_components/meltem_ventilation/diagnostics.py`, `cumulative_diagnostics.py`, `button.py`, `system_health.py`: diagnostics download, persisted communication counters and their reset button, and Home Assistant System Health
- `custom_components/meltem_ventilation/missing_sensors.py`, `repairs.py`, `new_units.py`: repair issues and fix flows for sensors that report no value and for units the gateway reports but that are not set up
- `custom_components/meltem_ventilation/units.py`, `identifiers.py`: units as config subentries, and the unique IDs and device identifiers derived from them
- `custom_components/meltem_ventilation/entity.py`: shared entity base classes, platform lookup helpers, and `room_has_entity` re-export
- `custom_components/meltem_ventilation/environment.py`, `thermal_energy.py`: derived absolute humidity, dehumidification readiness, heat recovery/loss power, and cumulative `kWh` `RestoreSensor` integrators
- `custom_components/meltem_ventilation/gateway_connection.py`: serial, RTU-over-TCP, and Modbus TCP/MBAP connection models and link parameters
- `custom_components/meltem_ventilation/config_flow.py`: setup, USB discovery, reconfigure (serial or network connection); `options_flow.py`: request rate, dashboard settings, and unit rescans; `subentry_flow.py`: add a unit, change its profile; `flow_helpers.py`: their shared gateway-backed discovery, probes, and profile form
- `custom_components/meltem_ventilation/migration.py`: config entry migrations from older schemas
- `custom_components/meltem_ventilation/fan.py`: the two directional airflow controls, the primary control path
- `custom_components/meltem_ventilation/services.py`, `services.yaml`: `set_airflow` (native m³/h), `set_cross_ventilation`, and `export_dashboard_config` (YAML/JSON response) actions
- `custom_components/meltem_ventilation/number.py`: per-series humidity/CO2 thresholds and optional external-input settings
- `custom_components/meltem_ventilation/strings.json`: English entity/config strings
- `custom_components/meltem_ventilation/translations/`: localized entity/config strings (`en`, `de`)
- `custom_components/meltem_ventilation/i18n.py`, `locale/{en,de}.json`: zero-dependency runtime localization for dashboard headings and frontend cards (synced into per-card `frontend/src/generated/i18n/*.ts`)
- `frontend/` (repo root) & `custom_components/meltem_ventilation/frontend/`: TypeScript + Lit Lovelace strategies, design system, and custom cards compiled via `esbuild` into `bundle/meltem-ventilation-strategy.js` + `bundle/chunks/`, backed by Python Lovelace builders (`dashboard.py`), widget payload builders (`widgets.py` facade over `widgets_overview.py`, `widgets_climate.py`, `widgets_maintenance.py`, `_widget_common.py`), sidebar panel (`panel.py`), WS commands (`ws_api.py`), typed WS schemas (`schemas.py` → `frontend/src/generated/ws_types.ts`), and coalesced push subscriptions (`subscriptions.py`)
- `docs/dev/UI_STYLE_GUIDE.md`: Home Assistant–first visual, accessibility, and Modbus-safe UX guide for all custom cards and dashboard views
- `tools/`: scripts for a live gateway and local developer workflows, run as modules from the repository root (`python -m tools.<name>`); gateway link settings are in `tools/_link.py`, `tools/check_changed.py` drives CI path filtering and repository hygiene, `tools/ci_helpers.py` and `tools/release_helpers.py` back CI gate and release-workflow checks (including local `dry-run` rehearsal), and `tools/deploy_ha.py` (backed by `tools/_ha_deploy/`) installs/updates the local integration or restores official releases on a Home Assistant instance using local `.env` credentials (template in `.env.example`)
- `blueprints/automation/meltem_ventilation/`: ready-to-import Home Assistant automation blueprints (validated by `tests/components/meltem_ventilation/test_blueprints.py`, linked from `README.md` and `docs/AUTOMATION_EXAMPLES.md`)
- `docs/`: user-facing integration and automation documentation
- `docs/dev/reference/`: manufacturer reference extracted from the original Meltem documents (originals in gitignored `docs/meltem/`)
- `docs/dev/MELTEM.md`: observed register behavior, gateway quirks, and traced app writes
- `docs/dev/DEVELOPER.md`: implementation notes and the decisions behind them
- `docs/dev/HARDWARE_BACKLOG.md`: open findings that require live-gateway testing
- `docs/dev/LIVE_GATEWAY_TESTS.md`: test plan for running those checks on the live gateway; follow its safety rules
- `docs/dev/SETTING_RE_BACKLOG.md`: parked reverse engineering of app settings, with its measurement log
- `docs/dev/TECHNICAL_DEBT.md`: living register of architectural/tooling/CI/protocol debt (`TD-xx`) and verified UI/UX defects (`UX-xx`)
- `docs/dev/IDEAS.md`: living backlog of open feature ideas and exploratory concepts (`#1..`)
- `docs/dev/RELEASING.md`: end-to-end maintainer and agent release checklist, local dry-run rehearsal, and rollback procedure
- `CHANGELOG.md`: release history
- `tests/components/meltem_ventilation/common.py`: shared test doubles (`mock_coordinator`, `FakeCoordinatorClient`) and the helpers that drive single scheduler steps
- Test layout: `tests/components/meltem_ventilation/` holds the integration tests (including the end-to-end `test_mock_gateway.py`), `tests/tooling/` the tests of the developer tools in `tools/`, and `tests/test_code_hygiene.py` the repository-wide hygiene checks; `tests/_paths.py` provides `REPO_ROOT`

## Working rules

- Keep user-visible terminology aligned with the Meltem manuals where practical
- Put new manufacturer facts into the matching file under `docs/dev/reference/` with a source ID; put hardware observations into `docs/dev/MELTEM.md`
- Write up each live measurement in detail only once: under its HW item in `docs/dev/HARDWARE_BACKLOG.md`, or under the matching topic in `docs/dev/MELTEM.md` when no HW item applies; elsewhere summarise and link. `docs/dev/LIVE_GATEWAY_TESTS.md` describes procedures, not results
- Track architectural/tooling/protocol debt and verified UI/UX defects in `docs/dev/TECHNICAL_DEBT.md` (`TD-xx` / `UX-xx`) and park feature ideas in `docs/dev/IDEAS.md` (`#n`); refer to items by their permanent ID, never by list position
- Never commit the original Meltem PDFs; summarize facts in own words instead of copying text or figures
- Be conservative with Modbus timing and grouped reads; gateway behavior is sensitive
- Keep the `register_ranges` of the components unchanged unless a gateway benchmark backs the change; `TestRequestShapes` in `tests/components/meltem_ventilation/test_modbus_client.py` guards them
- Do not remove or rewrite observed hardware quirks without checking `docs/dev/MELTEM.md` and `docs/dev/DEVELOPER.md`
- Keep the link settings in `tools/_link.py` in line with `const.py` and `gateway_connection.py`; `tests/tooling/test_tools.py` checks them
- Never leave internal review, backlog, or roadmap tracking IDs in code, comments, or test names (`tests/test_code_hygiene.py` enforces this across `custom_components/`, `frontend/`, `tools/`, `tests/`, and root JS/TS configs); write "why" comments instead
- When changing versioned release metadata, update `custom_components/meltem_ventilation/manifest.json` (single source of truth; `pyproject.toml` declares `dynamic = ["version"]`) and `CHANGELOG.md`; the release workflow rejects a tag that differs from `manifest.json` (see Git, PR & release workflow)

## Validation

- Tests need Python `>= 3.14.2` (`uv sync --frozen --group dev && npm ci`); see `CONTRIBUTING.md` for the setup and the Windows workarounds
- **Fast iteration commands:**
  - `make sync`: regenerate derived artifacts (`ws-types`, `i18n-sync`, `frontend-build`) and auto-format Python + TypeScript in one command (use `make brand-assets` / `make brand-assets-check` for brand SVGs and PNGs)
  - `make check-changed` (or `QUIET=1 make check-changed`): run only checks affected by branch and working-tree changes
  - `make check-ai`: parallel full local CI mirror with compact, low-noise output (`QUIET=1`) ideal for AI agents (`make check` for full interactive output; `make check-full` to include real-Chromium browser tests)
  - `make pre-push`: 2–3 s sanity gate (Ruff, hygiene, i18n, `ws-types`, Biome, bundle check); run `make install-hooks` once to wire it into the local Git `pre-push` hook
- CI runs `ruff format --check`, `ruff check`, repository hygiene, `mypy --strict` across `custom_components/meltem_ventilation`, `tests`, and `tools`, `pytest -n auto --dist worksteal --cov` (>= 98% branch coverage on `custom_components/meltem_ventilation`), Frontend JS (`ws-types`, `i18n-check`, Biome across `frontend/**/*.{ts,mts,mjs}` and root configs, `tsc`, `build:check`, parallel `node --check`, Vitest per-file coverage, Markdownlint), Frontend Browser (Chromium), Hassfest, and Marketplace Validation (with PR path filtering and `.mypy_cache` / Playwright caching), gathered in a final `CI Gate` job (`.github/workflows/ci.yml`)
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
  2. Implement the change, update `CHANGELOG.md` and affected docs, run
     `make sync` to keep derived artifacts and formatting aligned, and pass
     validation (`make check-ai`, or `make check-full` when UI/browser layout
     changed).
  3. Commit using Conventional Commits (`feat(scope): …`, `fix(scope): …`,
     `docs: …`, `chore(scope): …`), push (`git push -u origin <branch>`), open
     a PR (`gh pr create`), and arm GitHub auto-merge
     (`gh pr merge --auto --squash`) — or run `python -m tools.ship_pr`
     (`make ship`) to validate, push, open the PR, and arm auto-merge in one
     step. GitHub squash-merges and deletes the branch automatically once
     `CI Gate` turns green (use `gh pr checks --watch` only when actively
     babysitting a run).
  4. After merge, return to `main` and fast-forward
     (`git checkout main && git pull --ff-only`).
- **Versioning & releases:** `custom_components/meltem_ventilation/manifest.json`
  is the single source of truth for the version (`pyproject.toml` declares it as
  `dynamic`, `package.json` has none; `test_metadata_and_translations.py` enforces
  this). Bump it together with `CHANGELOG.md` via a release PR
  (`chore(release): …`). After the release PR is merged and the `CI` run on
  `main` is green (`gh run list --branch main --workflow CI --limit 3`), tag and
  push `vX.Y.Z` on `main`; `release.yml` rejects tags that disagree with
  `manifest.json` or whose `main` CI run has not passed, and extracts release
  notes directly from `CHANGELOG.md`. Follow
  [docs/dev/RELEASING.md](docs/dev/RELEASING.md) for the full pre-release,
  rehearsal, tagging, and post-release/rollback checklist.
