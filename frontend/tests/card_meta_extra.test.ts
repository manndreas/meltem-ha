import { describe, expect, it } from "vitest";

import {
  CARD_METAS,
  cardMeta,
  findCardMeta,
  resolveCardSize,
  resolveGridOptions,
} from "../src/cards/meta.ts";

describe("card metadata helpers & integration settings layout sizing", () => {
  it("resolves workspace and default cardSize and gridOptions for meltem-integration-settings-card", () => {
    const meta = cardMeta("meltem-integration-settings-card");

    expect(resolveCardSize(meta)).toBe(4);
    expect(resolveCardSize(meta, null)).toBe(4);
    expect(resolveCardSize(meta, { layout: "compact" })).toBe(4);
    expect(resolveCardSize(meta, { layout: "workspace" })).toBe(9);

    expect(resolveGridOptions(meta)).toEqual({
      columns: "full",
      min_columns: 6,
      rows: "auto",
    });
    expect(resolveGridOptions(meta, null)).toEqual({
      columns: "full",
      min_columns: 6,
      rows: "auto",
    });
    expect(resolveGridOptions(meta, { layout: "workspace" })).toEqual({
      columns: "full",
      rows: "auto",
    });
  });

  it("returns fresh gridOptions clones and throws on unknown card tags", () => {
    const healthMeta = cardMeta("meltem-system-health-card");
    const gridA = resolveGridOptions(healthMeta);
    const gridB = resolveGridOptions(healthMeta);
    expect(gridA).toEqual({ columns: "full", rows: "auto" });
    expect(gridA).not.toBe(gridB);

    expect(() => findCardMeta(CARD_METAS, "meltem-unknown-card")).toThrow(
      "Unknown Meltem card tag: meltem-unknown-card",
    );
    expect(() => cardMeta("meltem-nonexistent-card")).toThrow(
      "Unknown Meltem card tag: meltem-nonexistent-card",
    );
  });
});
