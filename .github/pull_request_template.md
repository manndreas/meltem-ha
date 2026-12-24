<!-- markdownlint-disable-file MD041 -->
## Summary

<!-- What does this change and why? Link related issues (e.g. "Fixes #123"). -->

## Hardware / test setup

<!-- Hardware assumptions, gateway model, firmware, or "no hardware needed". Add logs or screenshots if setup, discovery, or entities change. -->

## Checklist

- [ ] Focused tests added or updated; full local check passes (see `AGENTS.md` → Validation)
- [ ] Coverage stays above the `pyproject.toml` threshold; changed snapshots were reviewed line by line
- [ ] Strings added to `strings.json` / `translations/*.json` or `locale/*.json`, and derived artifacts updated with `make sync`
- [ ] User-facing entry added under `## Unreleased` in `CHANGELOG.md`; affected docs updated
- [ ] Documented hardware quirks and register ranges untouched (or verified on a live gateway)
