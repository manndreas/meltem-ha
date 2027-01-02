import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type EmbeddedMeltemCardTag,
  MvEmbeddedCardHost,
} from "../src/cards/integration_settings/embedded-card-host.ts";
import { makeMockHass, settle } from "./helpers/hass.ts";

afterEach(() => {
  document.body.innerHTML = "";
  vi.restoreAllMocks();
});

describe("MvEmbeddedCardHost", () => {
  it("stays idle when cardTag is undefined", async () => {
    const host = document.createElement("mv-embedded-card-host") as MvEmbeddedCardHost;
    expect(host).toBeInstanceOf(MvEmbeddedCardHost);
    document.body.append(host);
    await settle(host);
    const slot = host.shadowRoot?.querySelector(".ig-embed-slot");
    expect(slot).not.toBeNull();
    expect(slot?.childElementCount).toBe(0);
  });

  it("lazy-loads and mounts all three supported embedded Meltem cards", async () => {
    const tags: readonly EmbeddedMeltemCardTag[] = [
      "meltem-device-config-hub-card",
      "meltem-unit-settings-card",
      "meltem-schedule-card",
    ];
    const hass = makeMockHass({ callWS: async () => ({ found: false }) });

    for (const tag of tags) {
      const host = document.createElement("mv-embedded-card-host") as MvEmbeddedCardHost;
      host.cardTag = tag;
      host.cardConfig = { show_header: false, unit: "living" };
      host.hass = hass;
      document.body.append(host);

      await vi.waitFor(() => {
        const slot = host.shadowRoot?.querySelector(".ig-embed-slot");
        expect(slot?.firstElementChild?.tagName.toLowerCase()).toBe(tag);
      });
      const child = host.shadowRoot!.querySelector(".ig-embed-slot")!.firstElementChild!;
      expect(child.hasAttribute("data-mv-embedded")).toBe(true);
      expect(customElements.get(tag)).toBeDefined();
      host.remove();
    }
  });

  it("syncs hass and only re-applies setConfig when cardConfig shallowly changes", async () => {
    const tag = "meltem-device-config-hub-card" as const;
    const host = document.createElement("mv-embedded-card-host") as MvEmbeddedCardHost;
    host.cardTag = tag;
    // Start with undefined cardConfig & undefined hass to cover fallback branches
    document.body.append(host);

    await vi.waitFor(() => {
      expect(host.shadowRoot?.querySelector(tag)).not.toBeNull();
    });

    const child = host.shadowRoot!.querySelector(tag) as HTMLElement & {
      setConfig: (cfg: Record<string, unknown>) => void;
      hass?: unknown;
    };
    const setConfigSpy = vi.spyOn(child, "setConfig");

    // Same empty config -> should NOT call setConfig again
    host.cardConfig = {};
    await settle(host);
    expect(setConfigSpy).toHaveBeenCalledTimes(0);

    // Different key count -> calls setConfig
    host.cardConfig = { show_header: false };
    await settle(host);
    expect(setConfigSpy).toHaveBeenCalledTimes(1);
    expect(setConfigSpy).toHaveBeenLastCalledWith({ show_header: false });

    // Same key & value (new object reference) -> does NOT call setConfig, still syncs hass
    const hass1 = makeMockHass({ callWS: async () => ({ found: false }) });
    host.cardConfig = { show_header: false };
    host.hass = hass1;
    await settle(host);
    expect(setConfigSpy).toHaveBeenCalledTimes(1);
    expect(child.hass).toBe(hass1);

    // Same key count, different value -> calls setConfig
    host.cardConfig = { show_header: true };
    await settle(host);
    expect(setConfigSpy).toHaveBeenCalledTimes(2);
    expect(setConfigSpy).toHaveBeenLastCalledWith({ show_header: true });

    // Same key count, different key name -> calls setConfig
    host.cardConfig = { entry_id: "entry_1" };
    await settle(host);
    expect(setConfigSpy).toHaveBeenCalledTimes(3);
    expect(setConfigSpy).toHaveBeenLastCalledWith({ entry_id: "entry_1" });

    // Switching cardTag replaces the mounted child element
    host.cardTag = "meltem-schedule-card";
    host.cardConfig = { unit: "bath", show_header: false };
    await vi.waitFor(() => {
      expect(host.shadowRoot?.querySelector("meltem-schedule-card")).not.toBeNull();
    });
    expect(host.shadowRoot?.querySelector(tag)).toBeNull();
  });

  it("aborts mounting if disconnected or switched while async loader is in flight", async () => {
    const getSpy = vi.spyOn(customElements, "get").mockReturnValue(undefined);
    const host = document.createElement("mv-embedded-card-host") as MvEmbeddedCardHost;
    host.cardTag = "meltem-unit-settings-card";
    document.body.append(host);
    await host.updateComplete;
    // Disconnect immediately before the dynamic import resolves
    host.remove();
    await settle(host);
    expect(host.shadowRoot?.querySelector("meltem-unit-settings-card")).toBeNull();
    getSpy.mockRestore();
  });

  it("surfaces explicit error and Retry UI for an unknown or failing card tag", async () => {
    const host = document.createElement("mv-embedded-card-host") as MvEmbeddedCardHost;
    host.language = "en";
    host.cardTag = "meltem-nonexistent-card" as EmbeddedMeltemCardTag;
    document.body.append(host);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    expect(host.shadowRoot?.querySelector(".ig-embed-slot")?.childElementCount).toBe(0);
    expect(host.shadowRoot?.querySelector(".mv-retry-btn")).not.toBeNull();

    // Switching to a valid tag clears the error box and mounts cleanly, supporting DirtyGuard & action delegation.
    host.cardTag = "meltem-unit-settings-card";
    host.cardConfig = { show_header: false, unit: "living" };
    await vi.waitFor(() => {
      expect(host.shadowRoot?.querySelector("meltem-unit-settings-card")).not.toBeNull();
    });
    expect(host.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    const discardSpy = vi.fn();
    Object.assign(host.mountedElement!, {
      hasUnsavedChanges: () => true,
      discardUnsavedChanges: discardSpy,
    });
    expect(host.hasUnsavedChanges()).toBe(true);
    host.discardUnsavedChanges();
    expect(discardSpy).toHaveBeenCalledTimes(1);
  });

  it("handles internal no-element sync guard and same-reference config short-circuit", async () => {
    const host = document.createElement("mv-embedded-card-host") as MvEmbeddedCardHost;
    document.body.append(host);
    await settle(host);
    const internal = host as unknown as {
      _syncMountedElement(): void;
      _appliedConfig: Readonly<Record<string, unknown>> | null;
    };
    // Calling sync before any child is mounted is a safe no-op
    internal._syncMountedElement();

    host.cardTag = "meltem-device-config-hub-card";
    host.cardConfig = { show_header: false };
    await vi.waitFor(() => {
      expect(host.shadowRoot?.querySelector("meltem-device-config-hub-card")).not.toBeNull();
    });
    const child = host.shadowRoot!.querySelector("meltem-device-config-hub-card") as HTMLElement & {
      setConfig: (cfg: Record<string, unknown>) => void;
    };
    const setConfigSpy = vi.spyOn(child, "setConfig");
    // Re-sync with the exact same applied config reference hits reference-equality short-circuit
    host.cardConfig = internal._appliedConfig ?? undefined;
    internal._syncMountedElement();
    expect(setConfigSpy).not.toHaveBeenCalled();
  });
});
