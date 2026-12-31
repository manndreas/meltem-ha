import { describe, expect, it, vi } from "vitest";

import {
  disclosureStorageKey,
  loadDisclosureOpen,
  saveDisclosureOpen,
  saveSettingsWorkspaceTarget,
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

  it("resolves host ownerDocument storage and falls back to null when storage is undefined", () => {
    const store = new Map<string, string>();
    const customStorage = {
      getItem: vi.fn((key: string) => store.get(key) ?? null),
      setItem: vi.fn((key: string, value: string) => {
        store.set(key, value);
      }),
    };
    const fakeHost = {
      ownerDocument: {
        defaultView: {
          localStorage: customStorage,
        },
      },
    } as unknown as Node;

    saveDisclosureOpen("host:key", true, fakeHost);
    expect(customStorage.setItem).toHaveBeenCalledWith("meltem_disclosure_v1:host:key", "1");
    expect(loadDisclosureOpen("host:key", fakeHost)).toBe(true);

    // When both host defaultView storage and globalThis.localStorage are absent, resolve null cleanly.
    const hostWithoutStorage = {
      ownerDocument: {
        defaultView: {},
      },
    } as unknown as Node;
    const origDesc = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
    const winDesc = Object.getOwnPropertyDescriptor(window, "localStorage");
    Object.defineProperty(globalThis, "localStorage", {
      value: undefined,
      configurable: true,
      writable: true,
    });
    if (window !== globalThis) {
      Object.defineProperty(window, "localStorage", {
        value: undefined,
        configurable: true,
        writable: true,
      });
    }
    try {
      expect(loadDisclosureOpen("host:key", hostWithoutStorage)).toBeNull();
      expect(() => saveDisclosureOpen("host:key", false, hostWithoutStorage)).not.toThrow();
    } finally {
      if (origDesc) {
        Object.defineProperty(globalThis, "localStorage", origDesc);
      }
      if (window !== globalThis && winDesc) {
        Object.defineProperty(window, "localStorage", winDesc);
      }
    }
  });

  it("pre-selects Settings Workspace room & subpage safely via saveSettingsWorkspaceTarget", () => {
    window.localStorage.clear();
    saveSettingsWorkspaceTarget("  slave_2 ", " schedule ");
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_nav")).toBe(
      "room:slave_2",
    );
    expect(
      window.localStorage.getItem("meltem_disclosure_v1:settings_workspace:devices_branch"),
    ).toBe("1");
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_room_tab")).toBe(
      "schedule",
    );

    // Omitting subpage leaves existing subpage untouched; blank roomKey and null/throwing storage are no-ops.
    saveSettingsWorkspaceTarget("slave_3");
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_nav")).toBe(
      "room:slave_3",
    );
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_room_tab")).toBe(
      "schedule",
    );
    saveSettingsWorkspaceTarget("   ", "keypad");
    saveSettingsWorkspaceTarget(null, "keypad");
    expect(window.localStorage.getItem("meltem_disclosure_v1:settings_workspace_nav")).toBe(
      "room:slave_3",
    );
    expect(() => saveSettingsWorkspaceTarget("slave_2", "keypad", null, null)).not.toThrow();
    const throwingStorage = {
      getItem: vi.fn(() => null),
      setItem: vi.fn(() => {
        throw new Error("quota");
      }),
    };
    expect(() =>
      saveSettingsWorkspaceTarget("slave_2", "keypad", null, throwingStorage),
    ).not.toThrow();
  });
});
