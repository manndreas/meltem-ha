# Contributing

Thanks for helping improve the Meltem Home Assistant integration.

## Before you start

- This project talks to real Meltem Modbus hardware via the `M-WRG-GW` gateway.
- Please be conservative with write behavior, timing, retries, and register handling.
- Read [docs/dev/DEVELOPER.md](./docs/dev/DEVELOPER.md) for implementation notes
  and [docs/dev/UI_STYLE_GUIDE.md](./docs/dev/UI_STYLE_GUIDE.md) before changing
  dashboard views or custom cards.
- Read [docs/dev/reference/](./docs/dev/reference/README.md) for the manufacturer reference
  and [docs/dev/MELTEM.md](./docs/dev/MELTEM.md) for observed hardware behavior.
- Read [docs/dev/HARDWARE_BACKLOG.md](./docs/dev/HARDWARE_BACKLOG.md) before changing
  behavior that still needs verification on a live gateway, and
  [docs/dev/LIVE_GATEWAY_TESTS.md](./docs/dev/LIVE_GATEWAY_TESTS.md) before running
  anything against one.

## Development setup

The integration targets Python `>= 3.14.2`, Node.js `26`, and Home Assistant
`2026.12.3` (Python dependencies are lockfile-pinned in `uv.lock` via
`pyproject.toml` `[dependency-groups]`):

```bash
uv sync --frozen --group dev
npm ci                                        # Frontend TypeScript + Lit toolchain & Vitest
npx playwright install --only-shell chromium  # One-time Chromium setup for make test-browser
source .venv/bin/activate                     # Windows: .venv\Scripts\Activate.ps1
```

The official `pytest-homeassistant` test helpers are pinned to the Home
Assistant Core `2026.12.3` source tag.
They do not install the requirements of Home Assistant's Modbus integration, so
`pyproject.toml` (`[dependency-groups] dev`) adds the
`modbus-connection`, `tmodbus` and `pymodbus` versions pinned in
`homeassistant/components/modbus/manifest.json`. Compare them again when
updating Home Assistant. Most tests use
`modbus_connection.mock.MockModbusConnection`. On POSIX, the RTU protocol tests
also open a local pseudo-terminal pair; they never access a physical serial port.
Those tests are skipped on Windows.

Run tests, formatting, lint, hygiene, type checks, and frontend checks with
`make check` (`make check-ai` for compact output, `make check-changed` for
affected scopes only, `make check-full` to include real-Chromium browser tests,
or `make pre-push` for the fast 2–3 s sanity gate — run `make install-hooks`
once to wire it into your local Git `pre-push` hook), or run targets
individually:

```bash
pytest -n auto --dist worksteal
ruff format --check custom_components tests tools
ruff check custom_components tests tools
mypy
make hygiene
make i18n-check
make js-check
make docs-lint
make test-browser
```

After changing `frontend/src/`,
`custom_components/meltem_ventilation/frontend/schemas.py`, or
`custom_components/meltem_ventilation/{locale/*.json,strings.json}`, regenerate
derived artifacts and auto-format with `make sync` (runs `ws-types`,
`i18n-sync`, `format`, and `frontend-build`). If you update brand artwork in
`tools/generate_brand_assets.py`, regenerate SVGs and PNGs with
`make brand-assets` (requires `rsvg-convert` and Pillow; verify with
`make brand-assets-check`).

CI (`.github/workflows/ci.yml`) runs the tests as
`uv run --no-sync pytest -n auto --dist worksteal --cov --cov-report=term`,
which fails below the branch coverage threshold configured in `pyproject.toml`
(`>= 98%`). CI also runs Ruff, repository hygiene, strict `mypy`
(`uv run --no-sync mypy` across `custom_components/meltem_ventilation`, `tests`,
and `tools`), `Frontend JS` (`ws-types-check`, `i18n-check`, Biome, TypeScript,
non-mutating `build:check`, `check:js-syntax`, Vitest per-file coverage from
`vitest.config.ts`, and Markdownlint), `Frontend Browser (Chromium)`, Hassfest,
and `Marketplace Validation`, gathered in `CI Gate` (plus CodeQL in
`.github/workflows/codeql.yml` on public repositories).

Useful focused test runs:

```bash
pytest tests/components/meltem_ventilation/test_modbus_client.py
pytest tests/components/meltem_ventilation/test_transport.py
pytest tests/components/meltem_ventilation/test_serial_protocol.py
pytest tests/components/meltem_ventilation/test_config_flow.py
pytest tests/components/meltem_ventilation/test_entity_descriptions.py
```

`test_snapshots.py` compares every entity and the diagnostics download with
the stored snapshots in `tests/components/meltem_ventilation/snapshots/`.
After an intended change, regenerate them and review the diff before
committing:

```bash
pytest tests/components/meltem_ventilation/test_snapshots.py --snapshot-update
```

### Running the tests on Windows

The Home Assistant test harness assumes a POSIX host. The test suite handles
both Windows incompatibilities automatically without modifying your virtual
environment:

- Home Assistant imports the POSIX-only modules `fcntl` and `resource` during
  startup. `tests/components/meltem_ventilation/_windows_shims.py` (loaded
  early via `pyproject.toml`) registers minimal in-memory shims on `win32`
  before `pytest-homeassistant` imports Home Assistant.
- `pytest-socket` blocks `socket.socketpair()` on Windows because it is
  implemented through a real loopback connection. The integration's
  `tests/components/meltem_ventilation/conftest.py` contains a narrow
  workaround that only re-enables `socketpair` and still blocks outbound
  sockets, so do not widen it.

## Deploying to a Home Assistant instance

To test local changes directly on a Home Assistant instance — or switch back to
the latest official GitHub Release — copy `.env.example` to `.env` (gitignored)
and fill in your SSH and optional Home Assistant REST API credentials (or reuse
a shared file via `--env-file /path/to/.env`):

```bash
make deploy-check                                       # read-only preflight + file diff
make deploy                                             # install/update local tree + HA restart
make deploy DEPLOY_ARGS="--build --yes"                 # pass extra CLI flags via DEPLOY_ARGS
make deploy-official                                    # restore latest official GitHub Release
python -m tools.deploy_ha --release v6.0.2 --apply --restart
python -m tools.deploy_ha --rollback tmp/ha-backups/<file>.tar.gz --apply --restart
```

- **Dry run by default:** `python -m tools.deploy_ha` never writes without `--apply`.
- **Safe transfer:** Uploads a clean `.tar.gz` (excluding `__pycache__`/`.DS_Store`),
  verifies file count and `manifest.json` SHA-256 in a same-filesystem staging
  directory outside `custom_components/`, backs up existing installs to
  `tmp/ha-backups/`, and performs an atomic swap.
- **Offline fallback:** Pass `--release --release-source git` to extract an official
  `vX.Y.Z` tag via `git archive` without touching your working tree, or
  `--transport local --config-dir /path/to/config` for mounted Samba/Docker dirs.

## Working with a real gateway

The scripts in `tools/` talk to a gateway on a local serial port or over a
network endpoint (`socket://HOST[:PORT]` for RTU over TCP, `tcp://HOST[:PORT]`
for Modbus TCP/MBAP) without Home Assistant. Run them as modules from the
repository root:

```bash
python -m tools.raw_requests --help
```

- Use the port from one process at a time. Stop Home Assistant or anything
  else that uses the gateway first, and run the tools one after another.
- Some tools write registers. Follow the safety rules in
  [docs/dev/LIVE_GATEWAY_TESTS.md](./docs/dev/LIVE_GATEWAY_TESTS.md), and never write
  the baud rate or the Modbus address of a unit.
- The tools keep their own copy of the link settings in `tools/_link.py`;
  `tests/components/meltem_ventilation/test_tools.py` keeps it in line with
  `const.py` and `gateway_connection.py`.
- `tools.raw_requests` continues after failed requests and prints their error
  counts. Its exit code is `1` if any request failed, including a partial
  failure; `0` means all requests succeeded.

## Contribution guidelines

- Keep user-visible terminology aligned with the Meltem manuals where practical.
- Prefer small, focused changes.
- Add or update tests for behavior changes.
- Do not remove documented hardware quirks unless you have confirmed different
  behavior on real hardware; they are listed in [docs/dev/MELTEM.md](./docs/dev/MELTEM.md).
- Put manufacturer facts into the matching file under `docs/dev/reference/` with a
  source ID, and hardware observations into `docs/dev/MELTEM.md`. Never commit the
  original Meltem PDFs.
- Write up each live measurement in detail only once, under its HW item in
  `docs/dev/HARDWARE_BACKLOG.md` or, without an HW item, in `docs/dev/MELTEM.md`;
  other documents summarise it and link there. See "Recording results" in
  [docs/dev/LIVE_GATEWAY_TESTS.md](./docs/dev/LIVE_GATEWAY_TESTS.md#recording-results).
- Keep translations and card locales in parity (`strings.json`, non-English
  `translations/*.json`, and `locale/*.json` under
  `custom_components/meltem_ventilation/`) and run `make sync` afterward.
- If you change release metadata, keep `custom_components/meltem_ventilation/manifest.json` (single source of truth for the version) and `CHANGELOG.md` in sync.

## Pull request expectations

- **Never push directly to `main`.** Work on a dedicated topic branch based on
  the latest `main`, open a pull request, wait for `CI Gate` to turn green, and
  squash-merge (deleting the branch afterward). CI (repository hygiene, Ruff,
  strict `mypy`, pytest with coverage gate, Frontend JS & Markdownlint,
  Frontend Browser (Chromium), **Hassfest**, and **Marketplace Validation**)
  runs on every pull request (path-filtered by changed scope) and every push to
  `main`. Optional helper: `python -m tools.ship_pr` (or `make ship`; pass
  `--no-auto-merge` on forks or when auto-merge is not wanted) runs local
  checks, pushes the branch, and opens or updates the PR via `gh`.
- **One topic per pull request**, based on the latest `main`.
- **Conventional Commits** for commit messages, for example
  `feat(fan): add airflow preset` or `fix(coordinator): respect request cap`.
- **Local check:** run `make check-full` (or `make check` plus
  `make test-browser`) before opening the pull request; together they mirror CI.
- **Tests:** Add or update tests for behavior changes; coverage gates are
  configured in `pyproject.toml` (Python) and `vitest.config.ts` (frontend).
  Review changed snapshots line by line.
- **Changelog & docs:** Add a user-facing entry under `## [Unreleased]` in
  [CHANGELOG.md](./CHANGELOG.md) and update the affected docs.
- Fill in the [pull request template](./.github/pull_request_template.md):
  summary, why, hardware assumptions or test setup, and screenshots or redacted
  logs (no app setup codes, tokens, or private details) if setup, discovery,
  entities, or UI change.
- **Releases** are handled by the maintainer: the version lives only in
  `custom_components/meltem_ventilation/manifest.json` and is bumped together
  with `CHANGELOG.md` via a `chore(release): …` pull request; after `CI` is
  green on `main`, the tag `vX.Y.Z` triggers `release.yml`, which verifies the
  CI run and version, extracts notes from `CHANGELOG.md`, and publishes the
  GitHub release. See [docs/dev/RELEASING.md](./docs/dev/RELEASING.md) for the
  full pre-release, rehearsal, and post-release checklist.
