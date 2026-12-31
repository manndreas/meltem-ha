import { describe, expect, it, vi } from "vitest";

import {
  disclosureStorageKey,
  loadDisclosureOpen,
  saveDisclosureOpen,
} from "../src/shared/disclosure_state.ts";

describe("disclosure_state localStorage helpers", () => {
  it("loads, saves, and ignores malformed values cleanly", () => {
    expect(disclosureStorageKey("house:din")).toBe("meltem_disclosure_v1:house:din");
    expect(loadDisclosureOpen("house:din")).toBeNull();

    saveDisclosureOpen("house:din", true);
    expect(window.localStorage.getItem("meltem_disclosure_v1:house:din")).toBe("1");
    expect(loadDisclosureOpen("house:din")).toBe(true);

    saveDisclosureOpen("house:din", false);
    expect(window.localStorage.getItem("meltem_disclosure_v1:house:din")).toBe("0");
    expect(loadDisclosureOpen("house:din")).toBe(false);

    window.localStorage.setItem("meltem_disclosure_v1:house:din", "invalid");
    expect(loadDisclosureOpen("house:din")).toBeNull();
  });

  it("handles missing or throwing storage without errors", () => {
    expect(loadDisclosureOpen("house:din", null, null)).toBeNull();
    expect(() => saveDisclosureOpen("house:din", true, null, null)).not.toThrow();

    const throwingStorage = {
      getItem: vi.fn(() => {
        throw new Error("denied");
      }),
      setItem: vi.fn(() => {
        throw new Error("quota");
      }),
    };
    expect(loadDisclosureOpen("house:din", null, throwingStorage)).toBeNull();
    expect(() => saveDisclosureOpen("house:din", true, null, throwingStorage)).not.toThrow();

    const storageGetterSpy = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("restricted");
    });
    try {
      expect(loadDisclosureOpen("house:din")).toBeNull();
      expect(() => saveDisclosureOpen("house:din", true)).not.toThrow();
    } finally {
      storageGetterSpy.mockRestore();
    }
  });
});
