<!-- markdownlint-disable-file MD041 -->
## Summary

<!-- What does this change and why? Link related issues (e.g. "Fixes #123"). -->

## Hardware / test setup

<!-- Hardware assumptions (unit model, gateway/connection type, firmware) or "no hardware needed". Add screenshots or redacted logs (no app setup codes, tokens, or private details) if setup, discovery, entities, or UI change. -->

## Checklist

- [ ] Focused tests added or updated; `make check` passes (or `make check-full` if frontend/UI changed; see `CONTRIBUTING.md`)
- [ ] Coverage stays above the `pyproject.toml` and `vitest.config.ts` thresholds; changed snapshots were reviewed line by line
- [ ] Translations kept in parity (`strings.json`, non-English `translations/*.json`, `locale/*.json`) and `make sync` run after string, WS schema, or `frontend/src/` changes
- [ ] User-facing entry added under `## [Unreleased]` in `CHANGELOG.md`; affected docs updated
- [ ] Documented hardware quirks (`docs/dev/MELTEM.md`) and register ranges untouched (or verified on a live gateway)
