# Active Implementation Plans

Temporary home for active multi-slice implementation plans in **Meltem Modbus**.

## Conventions

- Create a plan here (`<topic>.md` or `<topic>-YYYY-MM.md`, kebab-case, in
  English) for complex multi-slice features or refactors — **mandatory** before
  implementing autonomous Modbus writers or safety-critical control subsystems.
- Place temporary supporting assets (mockups, interactive prototypes) in a
  kebab-case subfolder alongside the plan (`<topic>/`).
- Compact single-slice work can be implemented directly from
  [IDEAS.md](../IDEAS.md) or [TECHNICAL_DEBT.md](../TECHNICAL_DEBT.md) without
  a plan file.

## Remove-on-Ship Policy

When a plan finishes and ships to `main`:

1. Record user-visible changes in [CHANGELOG.md](../../../CHANGELOG.md) and
   update affected user documentation under `docs/` plus implementation notes
   in [DEVELOPER.md](../DEVELOPER.md) and
   [UI_STYLE_GUIDE.md](../UI_STYLE_GUIDE.md).
2. Graduate any lasting architectural decisions into [ADRS.md](../ADRS.md) and
   repoint any surviving cross-references in [IDEAS.md](../IDEAS.md) or
   [TECHNICAL_DEBT.md](../TECHNICAL_DEBT.md) to the corresponding ADR anchors.
3. Remove completed items from [IDEAS.md](../IDEAS.md) and
   [TECHNICAL_DEBT.md](../TECHNICAL_DEBT.md) without reusing their monotonic
   IDs, and **delete the finished plan file together with any companion asset
   subfolder** (git history preserves the full record).
