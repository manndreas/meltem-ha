# Releasing Meltem Modbus

End-to-end release checklist for maintainers and AI agents cutting a new
**Meltem Modbus** (`meltem_ventilation`) release. Standard branch, PR, and
local setup conventions live in [AGENTS.md](../../AGENTS.md) and
[CONTRIBUTING.md](../../CONTRIBUTING.md).

## Responsibility split

Manual release steps and GitHub Actions automation have distinct boundaries so
they never disagree:

| Stage | Maintainer / Agent | `.github/workflows/release.yml` + `tools/release_helpers.py` |
| --- | --- | --- |
| Version & changelog | Pick SemVer version, bump `manifest.json`, move `CHANGELOG.md` entries, update compare links, check `hacs.json` | Validates SemVer tag format (`vX.Y.Z` or `vX.Y.Z-<pre>`) and verifies `manifest.json` domain and version parity |
| Quality & assets | Run `make sync`, `make check-full`, `make brand-assets-check` (if needed), `make screenshots` (if UI/copy changed), the mandatory ~10-minute live-gateway smoke checklist (`make deploy`), and deeper `LIVE_GATEWAY_TESTS.md` checks when Modbus/polling/write paths changed | Verifies a completed successful `CI` (`ci.yml`) run on `main` for the exact release commit SHA (polls up to 30 min if in progress) |
| Local rehearsal | Run `python3 -m tools.release_helpers dry-run` to inspect parity, ZIP contents, and extracted notes | Re-runs the same deterministic archive builder and changelog extractor on the tagged commit |
| Release PR & tag | Open `chore(release): prepare vX.Y.Z` PR (including the §3 live-gateway smoke-check block), squash-merge to `main`, confirm `main` CI is green, push tag `vX.Y.Z` (or dispatch `release.yml`) | Ensures any existing `refs/tags/vX.Y.Z` (unwrapping annotated tags) resolves to the same commit SHA |
| Publish & verify | Verify GitHub Release page, ZIP asset, and notes; optionally test live with `make deploy-official` | Builds deterministic `meltem-ha-vX.Y.Z.zip`, sets `--prerelease` for prerelease tags, extracts `CHANGELOG.md` notes, and creates/updates the GitHub Release |

---

## 1. Scope & version policy

- **Semantic Versioning (`X.Y.Z`):**
  - **Patch (`X.Y.Z+1`):** backwards-compatible bug fixes, translation/doc
    fixes, and internal refactors with no breaking entity, service, or config
    changes.
  - **Minor (`X.Y+1.0`):** backwards-compatible new features, entities,
    services, options, or dashboard cards.
  - **Major (`X+1.0.0`):** breaking changes (removed/renamed entities or
    services without migration, breaking minimum Home Assistant bumps, or
    control/config changes requiring user action).
  - **Prerelease (`X.Y.Z-<label>`, e.g. `7.0.0-rc.1`):** any hyphenated
    prerelease suffix automatically sets `--prerelease` in `release.yml`.
- **Single source of truth for the version:**
  [`custom_components/meltem_ventilation/manifest.json`](../../custom_components/meltem_ventilation/manifest.json)
  (`"version"`). [`pyproject.toml`](../../pyproject.toml) reads it dynamically
  via `[tool.hatch.version]`, `package.json` carries no version, and
  `tests/components/meltem_ventilation/test_metadata_and_translations.py`
  enforces this invariant.
- **Minimum Home Assistant version check:** Review
  [`hacs.json`](../../hacs.json) (`"homeassistant"`),
  [`pyproject.toml`](../../pyproject.toml) (`[dependency-groups] dev` pins for
  `homeassistant` and `modbus-connection`),
  [`manifest.json`](../../custom_components/meltem_ventilation/manifest.json)
  (`"requirements"`), and the Home Assistant badge in
  [`README.md`](../../README.md) whenever Home Assistant APIs or Modbus library
  requirements changed.

## 2. Pre-release quality & sync

1. Start from an up-to-date `main` and create a release branch:

   ```bash
   git checkout main && git pull --ff-only
   git checkout -b chore/release-vX.Y.Z
   ```

2. Regenerate derived artifacts (`ws_types.ts`, `translations/en.json`,
   per-card `frontend/src/generated/i18n/*.ts`, frontend bundle) and
   auto-format Python and TypeScript:

   ```bash
   make sync
   ```

3. Run the full local CI mirror, including real-Chromium Vitest Browser Mode
   tests (Ruff, hygiene, strict `mypy`, `i18n-check`, `js-check`, `docs-lint`,
   parallel `pytest` with `>= 99.5%` branch coverage, and Chromium layout checks):

   ```bash
   make check-full
   ```

4. **Brand assets (if artwork changed):** When `tools/generate_brand_assets.py`
   or brand assets were touched, verify parity with `make brand-assets-check`
   (or regenerate with `make brand-assets`).
5. **Screenshots (whenever visible UI or copy changed):** Regenerate the
   documentation screenshots whenever dashboard views, custom cards,
   setup/options flow text, or entity presentation changed:

   ```bash
   make screenshots
   ```

   Review every updated WebP under `docs/images/screenshots/` (light and dark
   themes) and check output for `[WARN: >80px blank bottom]` layout warnings.
   *(CI's `tools/check_changed.py --screenshot-staleness` emits a non-blocking
   hint if UI or locale files change without refreshing screenshots.)*
6. **Snapshots:** Confirm any intentional entity or diagnostics changes already
   have updated, line-reviewed snapshots under
   `tests/components/meltem_ventilation/snapshots/`.

## 3. Live-gateway & hardware sanity expectations

### Mandatory pre-release hardware smoke checklist (~10 minutes)

Run a short live-gateway hardware smoke check before **every** release —
regardless of which files changed (including frontend, dashboard, translation,
or refactoring releases). End-to-end regressions can arise from coordinator,
overlay, or card interactions even when the raw register write sequences did
not change.

1. Deploy the release branch to a Home Assistant instance connected to a live
   `M-WRG-GW` gateway (using local gitignored `.env`; see
   [CONTRIBUTING.md](../../CONTRIBUTING.md#deploying-to-a-home-assistant-instance)):

   ```bash
   make deploy-check
   make deploy
   ```

2. Work through the checklist on a released test unit (and two units for
   cross-ventilation), restoring the baseline state afterwards:
   1. **Clean startup:** check `ha core logs | grep meltem_ventilation` for
      zero new errors or warnings, and confirm entities and dashboard cards
      render normally.
   2. **Quick modes:** select `Low`, `Medium`, and `High` on one unit and
      verify target confirmation and airflow response.
   3. **Intensive override:** switch Intensive **on** (verify active airflow),
      then switch Intensive **off** (verify return to the previous base mode);
      also test switching **Intensive on → `Low`** directly.
   4. **Custom airflow:** set a custom balanced airflow and a custom unbalanced
      airflow (different supply and extract targets) and verify confirmation.
   5. **House-wide power off / on:** test **All off** and **All on** from the
      House card (or restore baseline) and verify every unit responds cleanly.
   6. **Cross-ventilation:** start and stop cross-ventilation across two units
      and restore baseline.
   7. **Clean feedback & logs:** confirm zero stale "deviating feedback"
      (`mismatch` / `unconfirmed`) warnings on cards or entities and zero new
      errors in `ha core logs`.

3. **Record in the release PR:** include a compact smoke-check block in the
   `chore(release): prepare vX.Y.Z` PR description:

   ```markdown
   ### Live-gateway hardware smoke check

   - **Date:** YYYY-MM-DD
   - **Target version:** `vX.Y.Z`
   - **Tested unit(s):** <model / profile / firmware, e.g. M-WRG-II (`ii_f`), FW 2584>
   - **Results:**
     - [ ] 1. Clean startup & card rendering
     - [ ] 2. Quick modes (`Low`, `Medium`, `High`)
     - [ ] 3. Intensive on → off and Intensive on → `Low`
     - [ ] 4. Custom airflow (balanced & unbalanced)
     - [ ] 5. House card All off / All on (or baseline restore)
     - [ ] 6. Cross-ventilation start / stop & baseline restore
     - [ ] 7. Zero stale deviating-feedback warnings & zero new errors in `ha core logs`
   - **Notes:** <any observations, anomalies, or follow-up links>
   ```

### Automated mock tests, deeper live tests, and mock smoke checks

- **Automated CI control-sequence tests vs. live smoke check:** The automated
  end-to-end control-sequence tests
  (`tests/components/meltem_ventilation/test_control_sequences.py` against
  `tools/mock_gateway.py`) catch software and state-machine regressions in CI.
  The mandatory 10-minute live checklist above covers what the mock cannot
  reproduce: 868.3 MHz radio timing, real gateway and unit firmware behavior,
  and real Home Assistant frontend interaction.
- **Deeper live-gateway validation (mandatory for Modbus/write changes):**
  Whenever `device/components.py`, `device/transport.py`, `modbus_client.py`,
  `mode_codec.py`, `polling.py`, or `write_controller.py` changed, also
  validate the affected behavior on a live `M-WRG-GW` gateway using the deeper
  phases and hard safety rules in
  [LIVE_GATEWAY_TESTS.md](LIVE_GATEWAY_TESTS.md) (one process on the serial
  port; never write `30000`/`30002`; never read gateway `41030..41098`; keep
  component `register_ranges` unchanged unless backed by benchmarks). Record
  each measurement once under its item in
  [HARDWARE_BACKLOG.md](HARDWARE_BACKLOG.md) or topic in
  [MELTEM.md](MELTEM.md).
- **Local mock gateway (optional during development):** For pre-PR development
  and UI iteration without physical hardware, use the local mock gateway
  ([MOCK_GATEWAY.md](MOCK_GATEWAY.md)). It does not replace the mandatory
  pre-release live smoke check above.

## 4. Documentation & changelog preparation

1. Bump `"version"` in
   [`custom_components/meltem_ventilation/manifest.json`](../../custom_components/meltem_ventilation/manifest.json)
   to `X.Y.Z`.
2. Update [`CHANGELOG.md`](../../CHANGELOG.md):
   - Move user-facing entries from `## [Unreleased]` under a new dated heading
     `## [X.Y.Z] - YYYY-MM-DD` (matching Keep a Changelog so
     `tools/release_helpers.py` extracts the exact section; call out breaking
     changes clearly).
   - Update the compare links at the bottom of `CHANGELOG.md`:

     ```markdown
     [Unreleased]: https://github.com/manndreas/meltem-ha/compare/vX.Y.Z...HEAD
     [X.Y.Z]: https://github.com/manndreas/meltem-ha/compare/v<prev>...vX.Y.Z
     ```

3. Re-check repository documentation against what is shipping:
   - [`README.md`](../../README.md) — Home Assistant version badge, feature
     summary, screenshots, and installation notes.
   - User guides under `docs/` — [`SETUP.md`](../SETUP.md),
     [`CONTROLS.md`](../CONTROLS.md), [`DASHBOARD.md`](../DASHBOARD.md),
     [`DIAGNOSTICS.md`](../DIAGNOSTICS.md),
     [`AUTOMATION_EXAMPLES.md`](../AUTOMATION_EXAMPLES.md),
     [`CONDITION_FILTER_CHANGE_DUE.md`](../CONDITION_FILTER_CHANGE_DUE.md),
     [`TRIGGER_FILTER_CHANGE_DUE.md`](../TRIGGER_FILTER_CHANGE_DUE.md), and
     [`REMOVE_INTEGRATION.md`](../REMOVE_INTEGRATION.md).
   - Living backlogs — remove completed items (never reusing IDs) and refresh
     statuses in [`TECHNICAL_DEBT.md`](TECHNICAL_DEBT.md),
     [`IDEAS.md`](IDEAS.md), and [`HARDWARE_BACKLOG.md`](HARDWARE_BACKLOG.md).

## 5. Local release rehearsal

Before opening or merging the release PR, run the local dry run:

```bash
python3 -m tools.release_helpers dry-run
```

This rehearses the release-workflow checks locally without publishing to GitHub:

- verifies `manifest.json` domain (`meltem_ventilation`) and tag/version parity;
- builds the deterministic release archive (`meltem-ha-vX.Y.Z.zip`), refusing
  symlinks or non-regular files and verifying ZIP integrity, required files,
  and SHA-256;
- extracts the `## [X.Y.Z]` release notes from `CHANGELOG.md` so you can verify
  formatting and ensure the workflow will not silently fall back to
  `--generate-notes`.

Confirm `git status` contains no stray build artifacts (such as `dist/`) before
committing.

## 6. Release PR & `main` CI verification

1. Re-run `make check-full` (or `make check-ai` if only metadata and Markdown
   changed after your full run) so every gate is green on the final release
   diff.
2. Commit on the release branch using Conventional Commits:

   ```bash
   git commit -m "chore(release): prepare vX.Y.Z"
   ```

3. Push, open the pull request, and arm squash auto-merge (or use `make ship` /
   `python -m tools.ship_pr`):

   ```bash
   git push -u origin chore/release-vX.Y.Z
   gh pr create --title "chore(release): prepare vX.Y.Z"
   gh pr merge --auto --squash
   ```

4. After `CI Gate` turns green and GitHub squash-merges the PR, switch back to
   `main` and fast-forward:

   ```bash
   git checkout main && git pull --ff-only
   ```

5. Verify the `CI` workflow run on the merged `main` commit succeeded:

   ```bash
   gh run list --branch main --workflow CI --limit 3
   ```

   Wait until the `CI` run for `main` `HEAD` reports `completed` / `success`
   before tagging.

## 7. Tagging & automated publish

Trigger [`.github/workflows/release.yml`](../../.github/workflows/release.yml)
from the verified `main` commit using either option:

- **Option A — Tag and push from `main` (preferred):**

  ```bash
  git tag -s vX.Y.Z -m "Release vX.Y.Z"   # or: git tag vX.Y.Z (without signing)
  git push origin vX.Y.Z
  ```

- **Option B — Manual workflow dispatch on `main`:**

  ```bash
  gh workflow run release.yml --ref main -f tag_name=vX.Y.Z
  ```

**What `.github/workflows/release.yml` + `tools/release_helpers.py` automates:**

- Validates the SemVer tag (`vX.Y.Z` or `vX.Y.Z-<prerelease>`), derives
  `meltem-ha-vX.Y.Z.zip`, and flags prereleases with `--prerelease`.
- Verifies `custom_components/meltem_ventilation/manifest.json` has
  `domain == "meltem_ventilation"` and `version == X.Y.Z`.
- Requires a completed `success` run of [`.github/workflows/ci.yml`](../../.github/workflows/ci.yml)
  on `main` for the exact release commit SHA (polling up to 30 minutes if still
  in progress).
- Checks that if `refs/tags/vX.Y.Z` already exists on GitHub, it resolves
  (unwrapping annotated tags) to the same commit SHA.
- Builds a reproducible `dist/meltem-ha-vX.Y.Z.zip` directly from the verified
  commit via `git archive` (UTC commit timestamp, `0o644` permissions, deflate
  level 9, sorted entries for `blueprints/` and `custom_components/` minus
  caches/OS junk plus `CHANGELOG.md`, `LICENSE`, `README.md`, and `hacs.json`;
  refuses symlinks and non-regular files; verifies `testzip()`, blueprints
  presence, and manifest presence).
- Extracts the `## [X.Y.Z]` section from `CHANGELOG.md` into release notes
  (falling back to `--generate-notes` only if the section is missing or empty).
- Creates the GitHub Release targeting the verified commit SHA and uploads
  `meltem-ha-vX.Y.Z.zip` (or replaces the ZIP with `--clobber` if the release
  already exists).

## 8. Post-release verification & rollback

1. **Verify the GitHub Release:**

   ```bash
   gh release view vX.Y.Z
   ```

   Confirm the tag points to the intended `main` commit, the prerelease flag is
   correct, `meltem-ha-vX.Y.Z.zip` is attached, and the release notes match
   `CHANGELOG.md`.

2. **Optional live Home Assistant install test of the published ZIP:**

   ```bash
   make deploy-official
   ```

   Downloads the latest official GitHub Release ZIP, verifies file count and
   `manifest.json` SHA-256, saves a pre-deploy backup in `tmp/ha-backups/`,
   atomically swaps the install, and restarts Home Assistant Core.

3. **Rollback / recovery on a Home Assistant instance:**
   - Restore a pre-deploy local backup archive from `tmp/ha-backups/`:

     ```bash
     python -m tools.deploy_ha --rollback tmp/ha-backups/<file>.tar.gz --apply --restart
     ```

   - Or restore the previous official release tag directly (pass
     `--release-source git` for an offline `git archive` fallback):

     ```bash
     python -m tools.deploy_ha --release v<prev> --apply --restart
     ```

4. **Public regression policy:** Never delete or force-move a published
   `vX.Y.Z` tag. Ship a forward patch release (`vX.Y.Z+1`) via the normal PR →
   `main` CI → tag sequence, and optionally add a brief warning note to the
   affected GitHub Release pointing users to the patch release.
