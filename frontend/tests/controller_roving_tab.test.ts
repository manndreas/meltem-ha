import { describe, expect, it, vi } from "vitest";

import { handleRovingTabKeydown, resolveNextTabIndex } from "../src/controllers/roving_tab.ts";

describe("roving_tab helpers", () => {
  it("resolves horizontal, vertical, and both orientations with Home/End, RTL mirroring, and disabled skipping", () => {
    expect(resolveNextTabIndex("ArrowRight", 0, 0)).toBeNull();
    expect(resolveNextTabIndex("ArrowRight", 0, -1)).toBeNull();
    expect(resolveNextTabIndex("ArrowRight", 0, 1.5)).toBeNull();
    expect(resolveNextTabIndex("Tab", 0, 3)).toBeNull();

    // Horizontal LTR wraps cleanly and handles negative currentIndex.
    expect(resolveNextTabIndex("ArrowRight", 0, 3)).toBe(1);
    expect(resolveNextTabIndex("ArrowRight", 2, 3)).toBe(0);
    expect(resolveNextTabIndex("ArrowLeft", 0, 3)).toBe(2);
    expect(resolveNextTabIndex("ArrowRight", -1, 3)).toBe(0);
    expect(resolveNextTabIndex("ArrowLeft", -1, 3)).toBe(2);
    expect(resolveNextTabIndex("Home", 2, 3)).toBe(0);
    expect(resolveNextTabIndex("End", 0, 3)).toBe(2);
    expect(resolveNextTabIndex("ArrowDown", 0, 3, "horizontal")).toBeNull();
    expect(resolveNextTabIndex("ArrowUp", 0, 3, "horizontal")).toBeNull();

    // Horizontal RTL reverses ArrowLeft and ArrowRight.
    expect(resolveNextTabIndex("ArrowLeft", 0, 3, "horizontal", true)).toBe(1);
    expect(resolveNextTabIndex("ArrowRight", 0, 3, "horizontal", true)).toBe(2);

    // Vertical and both orientations.
    expect(resolveNextTabIndex("ArrowDown", 0, 3, "vertical")).toBe(1);
    expect(resolveNextTabIndex("ArrowUp", 0, 3, "vertical")).toBe(2);
    expect(resolveNextTabIndex("ArrowRight", 0, 3, "vertical")).toBeNull();
    expect(resolveNextTabIndex("ArrowDown", 1, 3, "both")).toBe(2);
    expect(resolveNextTabIndex("ArrowLeft", 1, 3, "both", true)).toBe(2);

    // Disabled tabs are skipped in forward, backward, Home, and End navigation.
    const disabledMiddle = (idx: number) => idx === 1;
    expect(resolveNextTabIndex("ArrowRight", 0, 3, "horizontal", false, disabledMiddle)).toBe(2);
    expect(resolveNextTabIndex("ArrowLeft", 2, 3, "horizontal", false, disabledMiddle)).toBe(0);
    const disabledEdges = (idx: number) => idx === 0 || idx === 2;
    expect(resolveNextTabIndex("Home", 1, 3, "horizontal", false, disabledEdges)).toBe(1);
    expect(resolveNextTabIndex("End", 1, 3, "horizontal", false, disabledEdges)).toBe(1);

    // Returns null when every tab is disabled.
    expect(resolveNextTabIndex("ArrowRight", 0, 3, "horizontal", false, () => true)).toBeNull();
  });

  it("handles keydown events with RTL detection from computedStyle, :dir(rtl), [dir], documentElement, and options", () => {
    const keys = ["temp", "humidity", "co2"] as const;
    const selected: Array<{ key: string; idx: number }> = [];
    const onSelect = (nextKey: (typeof keys)[number], nextIndex: number) => {
      selected.push({ key: nextKey, idx: nextIndex });
    };

    // Ignores modifiers, composing, defaultPrevented, unknown currentKey, and unhandled keys.
    for (const init of [
      { key: "ArrowRight", isComposing: true },
      { key: "ArrowRight", altKey: true },
      { key: "ArrowRight", ctrlKey: true },
      { key: "ArrowRight", metaKey: true },
      { key: "ArrowRight", shiftKey: true },
      { key: "Enter" },
    ] satisfies KeyboardEventInit[]) {
      expect(
        handleRovingTabKeydown(new KeyboardEvent("keydown", init), keys, "temp", onSelect),
      ).toBe(false);
    }
    const prevented = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    prevented.preventDefault();
    expect(handleRovingTabKeydown(prevented, keys, "temp", onSelect)).toBe(false);
    expect(
      handleRovingTabKeydown(
        new KeyboardEvent("keydown", { key: "ArrowRight" }),
        keys,
        "unknown" as (typeof keys)[number],
        onSelect,
      ),
    ).toBe(false);

    // Explicit LTR and RTL overrides + isDisabled skipping.
    const ltrEv = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    expect(
      handleRovingTabKeydown(ltrEv, keys, "temp", onSelect, {
        rtl: false,
        isDisabled: (k) => k === "humidity",
      }),
    ).toBe(true);
    expect(ltrEv.defaultPrevented).toBe(true);
    expect(selected.at(-1)).toEqual({ key: "co2", idx: 2 });

    const rtlEv = new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true });
    expect(handleRovingTabKeydown(rtlEv, keys, "temp", onSelect, { rtl: true })).toBe(true);
    expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });

    // Auto-detects RTL via getComputedStyle on dirElement.
    const host = document.createElement("div");
    document.body.appendChild(host);
    const origGetComputedStyle = globalThis.getComputedStyle;
    const csSpy = vi.spyOn(globalThis, "getComputedStyle").mockImplementation((el) => {
      if (el === host) {
        return { direction: "rtl" } as CSSStyleDeclaration;
      }
      return origGetComputedStyle(el);
    });
    expect(
      handleRovingTabKeydown(
        new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true }),
        keys,
        "temp",
        onSelect,
        { dirElement: host },
      ),
    ).toBe(true);
    expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });
    csSpy.mockRestore();

    // Auto-detects RTL via :dir(rtl) and [dir="rtl"] ancestor fallback (including when :dir() throws).
    const rtlWrap = document.createElement("div");
    rtlWrap.setAttribute("dir", "rtl");
    const tabBtn = document.createElement("button");
    rtlWrap.appendChild(tabBtn);
    document.body.appendChild(rtlWrap);
    vi.spyOn(tabBtn, "matches").mockImplementation(() => {
      throw new DOMException("unsupported");
    });
    const evWithTarget = new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true });
    Object.defineProperty(evWithTarget, "target", { value: tabBtn });
    expect(handleRovingTabKeydown(evWithTarget, keys, "temp", onSelect)).toBe(true);
    expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });

    // Matches :dir(rtl) directly when supported.
    vi.spyOn(tabBtn, "matches").mockReturnValue(true);
    expect(
      handleRovingTabKeydown(
        new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true }),
        keys,
        "temp",
        onSelect,
        { dirElement: tabBtn },
      ),
    ).toBe(true);
    expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });

    // Auto-detects RTL from document.documentElement.dir.
    const prevDir = document.documentElement.dir;
    try {
      document.documentElement.dir = "rtl";
      expect(
        handleRovingTabKeydown(
          new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true }),
          keys,
          "temp",
          onSelect,
        ),
      ).toBe(true);
      expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });
    } finally {
      document.documentElement.dir = prevDir;
    }

    // Auto-detects RTL from document.documentElement computed direction.
    const docCsSpy = vi.spyOn(globalThis, "getComputedStyle").mockImplementation((el) => {
      if (el === document.documentElement) {
        return { direction: "rtl" } as CSSStyleDeclaration;
      }
      return origGetComputedStyle(el);
    });
    expect(
      handleRovingTabKeydown(
        new KeyboardEvent("keydown", { key: "ArrowLeft", cancelable: true }),
        keys,
        "temp",
        onSelect,
      ),
    ).toBe(true);
    expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });
    docCsSpy.mockRestore();

    // SSR without document / Element falls back cleanly to LTR.
    vi.stubGlobal("document", undefined);
    try {
      expect(
        handleRovingTabKeydown(
          new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true }),
          keys,
          "temp",
          onSelect,
        ),
      ).toBe(true);
      expect(selected.at(-1)).toEqual({ key: "humidity", idx: 1 });
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
