# AGENTS.md

Guidance for AI agents and contributors working in this repository. Durable
architectural decisions, rationale, hardware observations, and visual standards
live in [docs/dev/ADRS.md](./docs/dev/ADRS.md),
[docs/dev/DEVELOPER.md](./docs/dev/DEVELOPER.md),
[docs/dev/MELTEM.md](./docs/dev/MELTEM.md), and
[docs/dev/UI_STYLE_GUIDE.md](./docs/dev/UI_STYLE_GUIDE.md); this file holds the
actionable rules.

## Project

- **Meltem Modbus** — Home Assistant custom integration for decentralized Meltem
  `M-WRG-S` and `M-WRG-II` ventilation units via the `M-WRG-GW` gateway (USB
  serial, raw RTU over TCP, or experimental Modbus TCP/MBAP)
- Repository slug: `meltem-ha` · integration domain: `meltem_ventilation` ·
  Python `>= 3.14.2` · Home Assistant `>= 2026.12.3` · Node.js `>= 22.0`
  (CI `26`)

## Setup & Quick Check

The local virtual environment lives in `.venv` (tools are not on `PATH` unless
it is activated; see [CONTRIBUTING.md](./CONTRIBUTING.md) for Windows
workarounds):

```bash
uv sync --frozen --group dev && npm ci  # one-time
source .venv/bin/activate
```

Fast iteration & local CI mirror (mirrors `.github/workflows/ci.yml`):

- `make sync`: auto-format Python + TypeScript (`format`) first, then
  regenerate all derived artifacts (`ws-types`, `i18n-sync`, `frontend-build`)
  in one command (`format` runs first so Biome import sorting never invalidates
  the built bundle)
- `make check-changed` (or `QUIET=1 make check-changed`; pass extra flags via
  `CHECK_CHANGED_ARGS`, e.g. `--base <ref>`): run only checks affected by
  branch and working-tree changes
- `make check-ai`: parallel full local CI mirror with compact, low-noise output
  (`QUIET=1`) ideal for AI agents (`make check` for full interactive output;
  `make check-full` to include real-Chromium browser tests; pass
  `PYTEST_WORKERS=3` on parallel worktrees to cap xdist worker count)
- `make pre-push`: 2–3 s sanity gate (Ruff, hygiene, i18n, `ws-types`, Biome,
  bundle check); run `make install-hooks` once to wire it into
  `.git/hooks/pre-push` (`FORCE=1` to replace a custom hook)

Individual `Makefile` targets (run `make help` for the full list):

```bash
make lint hygiene mypy i18n-check ws-types-check js-check docs-lint
make test coverage-tools test-browser
```

Standalone developer helpers (not wired into `sync`, `pre-push`, or `check`):

- `make screenshots` / `make screenshots-debug`: regenerate docs screenshots or
  responsive debug captures using `.venv-screenshots`
- `make deploy-check` / `make deploy` / `make deploy-official`: dry-run,
  deploy local files, or restore an official GitHub Release on Home Assistant
  (pass `DEPLOY_ARGS="--blueprints"` to also sync automation blueprints)

Focused pytest runs are usually enough while iterating, for example:

```bash
pytest tests/components/meltem_ventilation/test_modbus_client.py
pytest tests/components/meltem_ventilation/test_transport.py
pytest tests/components/meltem_ventilation/test_config_flow.py
pytest tests/components/meltem_ventilation/test_entity_descriptions.py
```

After an intended change to entities, the diagnostics download, or the
generated dashboard, regenerate snapshots with
`pytest tests/components/meltem_ventilation/test_snapshots.py --snapshot-update`
and review the diff line by line.

## Repository Map

| Path | Contents |
| --- | --- |
| `custom_components/meltem_ventilation/__init__.py` | Integration setup (`async_setup`, `async_setup_entry`), device/entity pruning, live-option update listener, teardown/unload, and `async_remove_entry` storage cleanup |
| `const.py`, `platforms.py`, `coercion.py`, `models.py`, `identifiers.py`, `units.py` | HA-free profile/register/entity-domain metadata & domain `StrEnum`s (`const.py`), HA `Platform` mappings (`platforms.py`), pure type guards & UTC ISO parsers (`coercion.py`), room state/health/runtime snapshots & `room_has_entity` (`models.py`), entry/unit unique IDs & identifiers (`identifiers.py`), and config-subentry unit helpers (`units.py`) |
| `gateway_connection.py`, `modbus_client.py`, `mode_codec.py`, `modbus_helpers.py`, `device/` (`components.py`, `device.py`, `transport.py`) | Serial / RTU-over-TCP / Modbus TCP (MBAP) link models, async room reads and write sequences, mode/quick-mode register codec & airflow scaling, error translation/serial resolution/discovery/setup probes, `modbus-connection` register blocks (`components.py`), room/probe/gateway devices (`device.py`), and shared retry/quarantine/recycle policy (`transport.py`) |
| `coordinator/` (`__init__.py`, `_types.py`, `_device_config_bulk.py`, `_device_config_schedule.py`, `_device_config_trickle.py`, `availability.py`, `building_physics.py`, `device_config.py`, `filter_maintenance.py`, `gateway_management.py`, `optional_entities.py`, `polling.py`), `polling.py`, `gateway_reads.py`, `read_health.py`, `levels.py`, `overlay.py`, `write_confirmation.py`, `write_controller.py`, `debounced_store.py`, `cross_vent_favorites_store.py`, `integration_settings.py`, `device_settings.py`, `device_config_store.py`, `modbus_device_config.py`, `schedule.py`, `gateway_pairing.py` | Coordinator package facade (`coordinator/__init__.py`) and focused delegate submodules (availability/RF-outage health, DIN 1946-6 building physics, persistent device-config/schedule sync in `device_config.py` backed by `_device_config_trickle.py`, `_device_config_schedule.py`, and `_device_config_bulk.py`, filter maintenance, gateway `GatewayMaintenanceState`/clock/reboot/pairing/unbinding in `gateway_management.py`, optional-entity registry gating, serialized poll/write loop) preserving all package-level patch targets; delegates staggered poll scheduling to `polling.py` (`PollScheduler`), on-demand gateway/external-input reads to `gateway_reads.py` (`OnDemandReads`), read freshness to `read_health.py`, airflow target computation to `levels.py`, optimistic overlays to `overlay.py`, write readback tracking to `write_confirmation.py`, latest-wins coalesced write orchestration to `write_controller.py` (`WriteController`), debounced JSON storage to `debounced_store.py`, backend-synced cross-ventilation favorites to `cross_vent_favorites_store.py`, shared integration options validation to `integration_settings.py`, 33-tag persistent settings & schedules to `device_settings.py` / `device_config_store.py` / `modbus_device_config.py` / `schedule.py`, and HA-free RF pairing & EU-DST clock logic to `gateway_pairing.py` |
| `entity.py`, `fan.py`, `select.py`, `switch.py`, `number.py`, `sensor.py`, `binary_sensor.py`, `button.py` | Shared entity base classes (`entity.py`) and all 7 Home Assistant entity platforms: directional fans (`fan.py`), quick/sensor mode selects (`select.py`), intensive, link-airflow, household `weekly_schedule`, and admin-gated persistent device-setting switches (`MeltemDeviceSettingSwitch`) (`switch.py`), admin-gated humidity/CO₂ curve, opt-in 230 V external-input, and persistent device-setting numbers (`MeltemDeviceSettingNumber`) (`number.py`), room/gateway/thermal/building-physics/filter sensors (`sensor.py`), status/health/dehumidification/filter binary sensors (`binary_sensor.py`), and admin-gated gateway counter reset and disabled-by-default soft-reboot (`button.<gateway>_soft_reboot`) buttons (`button.py`) |
| `environment.py`, `thermal_energy.py`, `ventilation_concept.py`, `filter_maintenance.py`, `reference_facts.py` | Local zero-Modbus-load calculations and catalogs: psychrometrics, dew point, mold risk, and dehumidification (`environment.py`), sensible heat recovery/loss power and `RestoreSensor` kWh integrators (`thermal_energy.py`), DIN 1946-6 dwelling ventilation concept & air change rate (`ventilation_concept.py`), persisted auto-detected filter-change history & half-year inspection reminders (`filter_maintenance.py`), and curated Meltem series filter/maintenance facts (`reference_facts.py`) |
| `self_test.py`, `diagnostics.py`, `cumulative_diagnostics.py`, `system_health.py`, `issue_report.py` | Opt-in sequential per-unit airflow self-test runner (`20 → 50 → 80 m³/h`) with guaranteed state restore (`self_test.py`), redacted config-entry diagnostics download (`diagnostics.py`), persisted cumulative communication counters (`cumulative_diagnostics.py`), HA System Health (`system_health.py`), and admin-only redacted GitHub bug-report URL builder (`issue_report.py`) |
| `config_flow.py`, `options_flow.py`, `subentry_flow.py`, `flow_helpers.py`, `migration.py`, `missing_sensors.py`, `new_units.py`, `repairs.py` | Setup, USB discovery, and gateway reconfigure (`config_flow.py`), 5-item options menu (`options_flow.py`), unit subentry add/change-profile flow (`subentry_flow.py`), shared gateway probes & profile forms (`flow_helpers.py`), schema migrations (`migration.py`), and interactive repair detection & fix flows for missing sensors and newly paired gateway units (`missing_sensors.py`, `new_units.py`, `repairs.py`) |
| `services.py` + `services.yaml`, `automation.py`, `trigger.py` + `triggers.yaml`, `condition.py` + `conditions.yaml` | All 15 service actions (`set_airflow`, `set_cross_ventilation`, `export_dashboard_config`, `run_self_test`, `cancel_self_test`, `acknowledge_filter_check`, `sync_device_settings`, `copy_device_settings`, `get_schedule`, `set_schedule_point`, `delete_schedule_point`, `clear_schedule`, `copy_schedule`, `reboot_gateway`, `sync_gateway_time_settings`) and both purpose-specific filter automation triggers & conditions (`filter_change_due`, `filter_check_recommended`) |
| `manifest.json`, `strings.json`, `translations/{en,de}.json`, `icons.json`, `i18n.py`, `locale/{en,de}.json`, `brand/` | HA integration metadata & single source of truth for version (`manifest.json`), English/German HA UI strings & state-aware icons, zero-dependency runtime localization synced into `frontend/src/generated/i18n/*.ts`, and local `256×256` / `@2x` HA brand PNGs |
| `frontend/` (repo root) & `custom_components/meltem_ventilation/frontend/` | TypeScript + Lit Lovelace strategies, Design System 2.0 split (`styles/tokens.ts` barrel over `tokens-core.ts`, `menu.ts`, `disclosure.ts`, `forms.ts`, `dialog.ts`, `card_patterns.ts` with `/* @__PURE__ */`), `<mv-airflow-slider>`, Top-Layer Popover `<mv-tooltip>` & menus, 3-zone sticky `<dialog>` shell & lazy `<mv-pairing-dialog>` (`frontend/src/components/pairing_dialog.ts`), 11 ReactiveControllers, and 12 code-split custom cards compiled via `esbuild` (`frontend/build.mjs`) into `bundle/meltem-ventilation-strategy.js` + `bundle/chunks/`, backed by Python builders (`dashboard.py`), widget payload builders (`widgets.py` facade over `widgets_overview.py`, `widgets_climate.py`, `widgets_config.py`, `widgets_maintenance.py`, `_widget_common.py`), sidebar panel (`panel.py`), 43 declarative WS commands (`ws_api.py`), typed WS schemas (`schemas.py` → `frontend/src/generated/ws_types.ts`), constants (`const.py`), and `FrontendBroker` coalesced push subscriptions (`subscriptions.py`) |
| `blueprints/automation/meltem_ventilation/` | 4 ready-to-import Home Assistant automation blueprints (`bathroom_humidity_boost.yaml`, `window_open_pause.yaml`, `away_mode.yaml`, `maintenance_and_fault_notifications.yaml`), schema- and runtime-validated by `tests/components/meltem_ventilation/test_blueprints.py` |
| `docs/` & `docs/dev/` | User-facing integration, setup, dashboard, control, automation, diagnostics, and removal guides (`docs/`); developer docs (`docs/dev/`): [ADRS.md](./docs/dev/ADRS.md) (durable architectural decisions `ADR-1`–`ADR-13`), `DEVELOPER.md`, `MELTEM.md`, `UI_STYLE_GUIDE.md`, [plans/README.md](./docs/dev/plans/README.md) (active multi-slice plans & Remove-on-Ship lifecycle), `reference/` (summaries of manufacturer PDFs; originals live in gitignored `docs/meltem/`), `HARDWARE_BACKLOG.md`, `LIVE_GATEWAY_TESTS.md`, `TECHNICAL_DEBT.md`, `IDEAS.md`, `RELEASING.md`, `MOCK_GATEWAY.md`, `INTEGRATION_QUALITY_SCALE.md`, and `FEATURE_INVENTORY.md` |
| `tests/` | Integration tests (`tests/components/meltem_ventilation/`, incl. shared `common.py`, E2E `test_mock_gateway.py`, `test_module_purity.py`, `test_module_exports.py`, `test_security_surface.py`, `test_blueprints.py`, `test_snapshots.py`), developer-tool & docs-governance tests (`tests/tooling/`, incl. [test_docs_links.py](./tests/tooling/test_docs_links.py) for PR-blocking relative Markdown links, GFM heading anchors, and ADR reference integrity), repository-wide tracking-ID and typing hygiene (`tests/test_code_hygiene.py`, enforcing zero `Any` in `tools/` and zero `# type: ignore` in runtime & `tools/`), and shared `tests/_paths.py` (`REPO_ROOT`) |
| `tools/` | Live-gateway scripts (`tools/_link.py`, `mock_gateway.py`, benchmarks, register scanners/watchers) and local/CI workflows (`_atomic_io.py`, `_codegen.py`, `_gh_actions.py`, `check_changed.py`, `ci_helpers.py`, `release_helpers.py`, `scheduled_ci_helpers.py`, `generate_ws_types.py`, `sync_translations.py`, `capture_screenshots.py` + `_screenshots/`, and slim single-file `deploy_ha.py` using local `.env` from `.env.example` with optional `--blueprints` sync) |

## Invariants

1. **Serialized gateway pacing & conservative Modbus timing:** All Modbus
   requests share one gateway lock under start-to-start `max_requests_per_second`
   (`0.5–10 req/s`, default `4.0`) pacing with a `REQUEST_GAP_SECONDS` (`0.1 s`)
   completion-to-start floor, and non-idempotent commands run with
   `no_retry=True`. Keep reads compact and staggered; the 868.3 MHz `M-WRG-GW`
   radio link is sensitive to bursts.
2. **Stable component `register_ranges` & hardware quirks:** Keep the
   `register_ranges` in `custom_components/meltem_ventilation/device/components.py`
   unchanged unless a live-gateway benchmark backs the change (`TestRequestShapes`
   in `tests/components/meltem_ventilation/test_modbus_client.py` guards them).
   Never remove or rewrite observed hardware quirks without checking
   [docs/dev/MELTEM.md](./docs/dev/MELTEM.md) and
   [docs/dev/DEVELOPER.md](./docs/dev/DEVELOPER.md).
3. **Never touch gateway cloud/credential registers:** Registers `41030..41098`
   on Modbus unit ID `1` must never be read or written anywhere in the
   integration, diagnostics probes, or `tools/`.
4. **Target-readback write confirmation:** Confirm airflow and mode writes via
   target readback (`41121` / mode status), not slow-settling measured airflow
   (`41020`/`41021`), and preserve honest `pending` / `confirmed` / `mismatch` /
   `unconfirmed` / `unverifiable` / `failed` / `superseded` tracking.
5. **Pure & Home-Assistant-free module boundaries:** Keep the 23 HA-free
   backend modules (16 pure domain modules + 7 HA-free I/O/clock modules) free
   of transitive `homeassistant` runtime imports, and keep the 9 stdlib-only
   leaf modules free of third-party, clock, async, and I/O primitives;
   `tests/components/meltem_ventilation/test_module_purity.py` enforces this
   via AST analysis.
6. **Zero Modbus I/O on frontend reads & fail-closed admin boundaries:**
   Read-only WebSocket queries/subscriptions, dashboard builders, and
   `export_dashboard_config` read strictly from in-memory state with zero
   Modbus traffic. Admin-only services, WebSocket commands, `number.py` config
   entities (curve, external-input, and `MeltemDeviceSettingNumber`),
   persistent device-setting switches (`MeltemDeviceSettingSwitch`), and
   gateway buttons (counter reset & `button.<gateway>_soft_reboot`) raise
   `Unauthorized` / fail closed (`is_admin is True`) for non-admin interactive
   users while keeping automations (`context.user_id is None`) permitted.
7. **Stable identities, link parity, single version source & Hassfest rules:**
   Derive `unique_id`s from `entry_id` / subentries (`identifiers.py`), keep
   `has_entity_name = True`, keep `tools/_link.py` aligned with `const.py` and
   `gateway_connection.py` (`tests/tooling/test_tools.py`), keep
   `custom_components/meltem_ventilation/manifest.json` as the single source of
   truth for version (`pyproject.toml` declares `dynamic = ["version"]`,
   `package.json` has none; `test_metadata_and_translations.py` enforces this),
   and declare every imported `homeassistant.components.*` dependency in
   `manifest.json`.
8. **Manufacturer terminology & documentation discipline:** Keep user-visible
   terminology aligned with the Meltem manuals where practical. Keep
   `README.md`, `docs/*.md`, and user-facing `CHANGELOG.md` entries written for
   end users — describe what features do and how to use them, free of
   UI-styling/redesign jargon (`flat hairline`, `borderless Material 3`, `pill`,
   `chip`, `disclosure`, `360 px`), internal architecture jargon
   (`Tier-1`/`Tier-2`, `2-tier trickle`, `0 ms`, `Shadow DOM`), and raw Modbus
   register/tag numbers; keep all technical, visual-design, and protocol specs
   under `docs/dev/`. Never commit original Meltem PDFs; summarize facts in
   your own words under `docs/dev/reference/` with a source ID and record
   hardware observations in `docs/dev/MELTEM.md`. Write up each live
   measurement in detail only once (under its `HW-n` item in
   `docs/dev/HARDWARE_BACKLOG.md` or under the matching topic in
   `docs/dev/MELTEM.md`; `docs/dev/LIVE_GATEWAY_TESTS.md` holds procedures, not
   results). Track debt/defects in `docs/dev/TECHNICAL_DEBT.md` (`TD-xx` /
   `UX-xx`) and feature ideas in `docs/dev/IDEAS.md` (`#n`), referencing items
   only by permanent ID. Record durable architectural decisions in
   [docs/dev/ADRS.md](./docs/dev/ADRS.md) and retire completed multi-slice plans
   per [docs/dev/plans/README.md](./docs/dev/plans/README.md).

## Change Checklist

When you change… update all of these together:

| Change | Also update |
| --- | --- |
| Any UI string, error message, or card copy | `strings.json` + `translations/de.json`, and for runtime dashboard/card copy `locale/{en,de}.json`; run `make i18n-sync` (syncs `translations/en.json` from `strings.json`, regenerates `frontend/src/generated/i18n/*.ts`, and validates parity/Hassfest rules) plus `make frontend-build` (or `make sync`) when `locale/*.json` changed |
| Modbus registers, components, or link settings | `device/components.py`, `const.py`, `gateway_connection.py`, `tools/_link.py`, `TestRequestShapes` (`test_modbus_client.py`), `docs/dev/MELTEM.md`, and `docs/dev/DEVELOPER.md` |
| New or changed entity or profile capability | `const.py` (`ENTITY_DOMAIN_BY_KEY` / `ENTITY_PROFILES` / `OPTIONAL_ROOM_ENTITY_KEYS`), `strings.json` + translations, `icons.json`, `docs/CONTROLS.md` / `docs/DIAGNOSTICS.md`, dashboard/widgets if visible, and Syrupy snapshots (`pytest tests/components/meltem_ventilation/test_snapshots.py --snapshot-update`) |
| New or changed service action | `services.yaml`, `services.py`, admin/auth guard + `test_security_surface.py`, `strings.json` + translations, `icons.json`, `docs/CONTROLS.md`, `SECURITY.md`, and `README.md` |
| Trigger, condition, or blueprint | `automation.py`, `trigger.py` / `condition.py`, `triggers.yaml` / `conditions.yaml`, `strings.json` + translations, `icons.json`, `blueprints/automation/meltem_ventilation/`, `test_blueprints.py`, `docs/AUTOMATION_EXAMPLES.md`, and `README.md` |
| WebSocket payload schemas (`frontend/schemas.py`) | `make ws-types` (`frontend/src/generated/ws_types.ts`), `npm run typecheck`, `make frontend-build` (or `make sync`), and `test_ws_contracts.py` |
| Config-entry data or options schema | `migration.py` (if data schema changed), `config_flow.py` / `options_flow.py` / `subentry_flow.py`, `diagnostics.py` redaction, `docs/SETUP.md`, and `docs/CONTROLS.md` |
| Visible frontend cards, tooltips, or dashboard layout | Follow [docs/dev/UI_STYLE_GUIDE.md](./docs/dev/UI_STYLE_GUIDE.md) (HA-native M3 tokens, Top-Layer Popover tooltips, `@media (forced-colors: active)`, Light/Dark WCAG 2.2 AA contrast, `360px` mobile zero-overflow, RTL); run `make sync && make check-full`; update `test_snapshots.py` if dashboard JSON changed; refresh canonical Linux visual baselines via `.github/workflows/update-visual-baselines.yml` (`workflow_dispatch --ref <branch>`) if intentional visual changes affect card snapshots; regenerate README/docs screenshots via `make screenshots` when visuals change noticeably |
| Release version metadata | `custom_components/meltem_ventilation/manifest.json` + `CHANGELOG.md`, rehearse with `python3 -m tools.release_helpers dry-run`, and follow [docs/dev/RELEASING.md](./docs/dev/RELEASING.md) |

## Code Comments

Comments in this codebase act as local guardrails (*Chesterton's Fence*), not
narration:

- **Do not write "what" comments.** Strict types, clear names, and concise
  one-line docstrings already state what the code does.
- **Do write brief (1–2 line) "why" comments** directly above non-obvious code:
  Modbus timing or gateway quirks, hardware register invariants, security and
  admin-auth boundaries, Home Assistant / browser / Popover quirks,
  load-bearing ordering, and regression guards a future refactor might
  otherwise remove.
- **Keep comments fresh.** Update or remove adjacent comments whenever code
  behavior changes.
- **No stale tracking IDs.** Never leave internal review, backlog,
  work-package, or roadmap tracking IDs (e.g. `TD-xx`, `UX-xx`, `WP-xx`,
  `CG-xx`, `AP-xx`, `Slice N`, `H1:`/`M2:`) in code, comments, or test names
  (`tests/test_code_hygiene.py` enforces this across `custom_components/`,
  `frontend/`, `tools/`, `tests/`, and root JS/TS configs).

## Validation & Quality Gates

- **Python coverage gate:** CI enforces `fail_under = 94.0` (`94%`) branch
  coverage (`precision = 2`) across `custom_components/meltem_ventilation`
  (`pyproject.toml`). Use `make coverage-tools` to inspect branch coverage for
  `tools/` separately, and set `PYTEST_WORKERS` (default `auto`) when limiting
  xdist parallelism.
- **Python lint, typing & purity:** `ruff format --check`, `ruff check`
  (`line-length = 100`, McCabe `max-complexity = 15`, strict rule sets
  including `C4`, `PLE`, `PLW`, `RUF006`, `RUF022`, `SLOT`, `W`), `mypy --strict`
  (plus extra strict error codes in `pyproject.toml`) across
  `custom_components/meltem_ventilation`, `tests`, and `tools`, AST purity
  tests (`test_module_purity.py`), security surface tests
  (`test_security_surface.py`), and `test_code_hygiene.py`.
- **Frontend TypeScript + Lit & Docs:** `ws-types-check`, `i18n-check`, Biome
  (`format:check`, `noExplicitAny`, `noNonNullAssertion` outside tests,
  `noSkippedTests`, `noTsIgnore`, across `frontend/**/*.{ts,mts,mjs}`,
  `tools/**/*.{mts,mjs}`, and root configs), `tsc --noEmit` (`strict`,
  `noImplicitReturns`, `noUncheckedSideEffectImports`, `erasableSyntaxOnly`,
  `verbatimModuleSyntax`), non-mutating `build:check`, parallel `node --check`,
  2-tier Vitest V8 coverage gates (`92/90/92/92` aggregate + `80/80/80/80`
  per-file floors in `vitest.config.ts`, excluding `*-styles.ts`, `types.ts`,
  and `generated/**`), Markdownlint (`markdownlint-cli2`, zero raw `<a>` tags),
  PR-blocking [tests/tooling/test_docs_links.py](./tests/tooling/test_docs_links.py)
  (relative Markdown links, GFM heading anchors, and ADR reference integrity,
  run even on docs-only PRs via the `docs_only_py` CI path), and real-Chromium
  Playwright Vitest Browser Mode (`make test-browser`;
  `vitest.browser.config.ts` enforces canonical `*-chromium-linux.png` visual
  regression baselines fail-closed on Linux CI — refresh via
  `update-visual-baselines.yml` `workflow_dispatch --ref <branch>`).
- **CI, security & repo hygiene:** `make hygiene`
  (`tools/check_changed.py --hygiene`) verifies `.github/workflows/codeql.yml`
  exists, every third-party GitHub Action in `.github/` is pinned to a 40-char
  commit SHA, and tracked `100755` files start with a `#!` shebang.
  `.github/workflows/ci.yml` gathers path-filtered jobs (including Hassfest and
  Marketplace Validation) into `CI Gate`, complemented by `codeql.yml`
  (`security-extended` for Python, JS/TS excluding `bundle/`, and Actions),
  `ha-compat.yml`, `link-check.yml`, `update-visual-baselines.yml`, and
  `release.yml`.

## Git, PR & Release Workflow

- **Never commit or push directly to `main`.** Always work on a dedicated
  feature, fix, docs, or chore branch created from up-to-date `main`
  (e.g. `feat/<topic>`, `fix/<topic>`, `docs/<topic>`, `chore/<topic>`).
- **Update changelog & docs in the same branch:** For every notable feature,
  user-facing change, or fix, update `CHANGELOG.md` (under `## [Unreleased]`,
  written for users), `README.md`, and the affected docs in `docs/` and
  `docs/dev/` before committing.
- **Standard PR flow (end-to-end):**
  1. Ensure `main` is up to date (`git checkout main && git pull --ff-only`)
     and create a topic branch (`git checkout -b <type>/<topic>`).
  2. Implement the change, update `CHANGELOG.md` and affected docs, run
     `make sync` to format code first and then regenerate derived artifacts,
     and pass validation (`make check-ai`, or `make check-full` when UI/browser
     layout changed).
  3. Commit using Conventional Commits (`feat(scope): …`, `fix(scope): …`,
     `docs: …`, `chore(scope): …`), push (`git push -u origin <branch>`), open
     a PR (`gh pr create`), and arm GitHub auto-merge
     (`gh pr merge --auto --squash`). GitHub squash-merges and deletes the
     branch automatically once `CI Gate` turns green (use
     `gh pr checks --watch` only when actively babysitting a run).
  4. After merge, return to `main` and fast-forward
     (`git checkout main && git pull --ff-only`).
- **Pre-release screenshots:** Before cutting a release with visible UI or
  dashboard changes, regenerate all light/dark screenshots via
  `make screenshots` and inspect the updated images under
  `docs/images/screenshots/`.
- **Versioning & releases:** `custom_components/meltem_ventilation/manifest.json`
  is the single source of truth for the version (`pyproject.toml` declares it
  as `dynamic`, `package.json` has none; `test_metadata_and_translations.py`
  enforces this). Bump it together with `CHANGELOG.md` via a release PR
  (`chore(release): …`). After the release PR is merged and the `CI` run on
  `main` is green (`gh run list --branch main --workflow CI --limit 3`), tag
  and push `vX.Y.Z` on `main`; `release.yml` rejects tags that disagree with
  `manifest.json` or whose `main` CI run has not passed, and extracts release
  notes directly from `CHANGELOG.md`. Follow
  [docs/dev/RELEASING.md](./docs/dev/RELEASING.md) for the full pre-release,
  rehearsal, tagging, and post-release/rollback checklist.
