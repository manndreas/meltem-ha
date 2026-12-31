import { describe, expect, it, vi } from "vitest";

import {
  DeviceConfigUnitSyncController,
  type DeviceConfigUnitSyncHost,
} from "../src/controllers/device_config_unit_sync.ts";
import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
} from "../src/shared/ws_commands.ts";

function makeHost(ownerDocument: Document | null = document): DeviceConfigUnitSyncHost {
  return {
    isConnected: false,
    ownerDocument,
    addController: vi.fn(),
    removeController: vi.fn(),
    requestUpdate: vi.fn(),
    updateComplete: Promise.resolve(true),
  };
}

describe("DeviceConfigUnitSyncController", () => {
  it("attaches on hostConnected, dispatches sibling-ready on attach/detach/entry change, and syncs unit selection", () => {
    let enabled = true;
    let blocked = false;
    let configEntryId: string | null = "entry_a";
    let configUnitKey: string | null = "slave_2";
    let dataUnitName: string | null = "Living";
    const onUnitChanged = vi.fn();

    const readyEvents: Event[] = [];
    const onReady = (ev: Event) => readyEvents.push(ev);
    window.addEventListener(DEVICE_CONFIG_SIBLING_READY_EVENT, onReady);

    const host = makeHost();
    const ctrl = new DeviceConfigUnitSyncController(host, {
      isEnabled: () => enabled,
      getConfigEntryId: () => configEntryId,
      getConfigUnitKey: () => configUnitKey,
      getDataEntryId: () => configEntryId,
      getDataUnitKey: () => configUnitKey,
      getDataUnitName: () => dataUnitName,
      isBlocked: () => blocked,
      onUnitChanged,
    });

    try {
      expect(ctrl.attached).toBe(false);
      ctrl.hostConnected();
      expect(ctrl.attached).toBe(true);
      expect(readyEvents).toHaveLength(1);

      // Re-syncing without entry change is a no-op; with notifyIfEntryChanged dispatches ready.
      ctrl.sync();
      expect(readyEvents).toHaveLength(1);
      ctrl.sync({ notifyIfEntryChanged: true });
      expect(readyEvents).toHaveLength(2);

      // Mismatched entryId is ignored completely (does not mark handled).
      const wrongEntry = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_3", entryId: "entry_other" },
        },
      );
      window.dispatchEvent(wrongEntry);
      expect(wrongEntry.detail.handled).toBeUndefined();
      expect(onUnitChanged).not.toHaveBeenCalled();

      // Same unit + entry marks handled without firing onUnitChanged.
      const sameUnit = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_2", entryId: "entry_a" },
        },
      );
      window.dispatchEvent(sameUnit);
      expect(sameUnit.detail.handled).toBe(true);
      expect(onUnitChanged).not.toHaveBeenCalled();

      // Blocked switch prevents default and populates blockedByUnitName.
      blocked = true;
      const blockedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_3", entryId: "entry_a" },
        },
      );
      window.dispatchEvent(blockedEv);
      expect(blockedEv.defaultPrevented).toBe(true);
      expect(blockedEv.detail.handled).toBe(true);
      expect(blockedEv.detail.blockedByUnitName).toBe("Living");
      expect(onUnitChanged).not.toHaveBeenCalled();

      // checkOnly allows dry-run inspection without mutating state when unblocked.
      blocked = false;
      const checkEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_3", entryId: "entry_a", checkOnly: true },
        },
      );
      window.dispatchEvent(checkEv);
      expect(checkEv.defaultPrevented).toBe(false);
      expect(checkEv.detail.handled).toBe(true);
      expect(ctrl.unitKey).toBeNull();
      expect(onUnitChanged).not.toHaveBeenCalled();

      // Forced switch succeeds even when blocked.
      blocked = true;
      const forcedEv = new CustomEvent<DeviceConfigSelectUnitDetail>(
        DEVICE_CONFIG_SELECT_UNIT_EVENT,
        {
          cancelable: true,
          detail: { unitKey: "slave_3", entryId: "entry_a", force: true },
        },
      );
      window.dispatchEvent(forcedEv);
      expect(forcedEv.defaultPrevented).toBe(false);
      expect(ctrl.unitKey).toBe("slave_3");
      expect(ctrl.entryId).toBe("entry_a");
      expect(onUnitChanged).toHaveBeenCalledWith("slave_3", "entry_a");

      // clear() resets synced overrides; disabling detaches and emits sibling-ready.
      ctrl.clear();
      expect(ctrl.unitKey).toBeNull();
      expect(ctrl.entryId).toBeNull();

      enabled = false;
      ctrl.sync();
      expect(ctrl.attached).toBe(false);
      expect(readyEvents).toHaveLength(3);

      // Re-enable and verify hostDisconnected detaches cleanly.
      enabled = true;
      ctrl.sync();
      expect(ctrl.attached).toBe(true);
      expect(readyEvents).toHaveLength(4);
      ctrl.hostDisconnected();
      expect(ctrl.attached).toBe(false);
      expect(readyEvents).toHaveLength(5);

      // Suppress unused-let warnings in strict checks while testing fallback to currentUnitKey.
      configEntryId = null;
      configUnitKey = "slave_4";
      dataUnitName = null;
    } finally {
      window.removeEventListener(DEVICE_CONFIG_SIBLING_READY_EVENT, onReady);
    }
  });

  it("detaches from the exact Window instance it originally attached to even if ownerDocument changes", () => {
    const winA = new EventTarget() as unknown as Window;
    const winB = new EventTarget() as unknown as Window;
    const removeSpyA = vi.spyOn(winA, "removeEventListener");
    const addSpyA = vi.spyOn(winA, "addEventListener");
    const removeSpyB = vi.spyOn(winB, "removeEventListener");
    const onUnitChanged = vi.fn();

    let currentDoc = { defaultView: winA } as unknown as Document;
    const host: DeviceConfigUnitSyncHost = {
      isConnected: false,
      get ownerDocument() {
        return currentDoc;
      },
      addController: vi.fn(),
      removeController: vi.fn(),
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    };

    const ctrl = new DeviceConfigUnitSyncController(host, {
      isEnabled: () => true,
      getConfigEntryId: () => null,
      getConfigUnitKey: () => "slave_2",
      getDataEntryId: () => null,
      getDataUnitKey: () => "slave_2",
      getDataUnitName: () => null,
      isBlocked: () => false,
      onUnitChanged,
    });

    ctrl.hostConnected();
    expect(addSpyA).toHaveBeenCalledTimes(1);

    // Reparent host to a different document/window before disconnecting.
    currentDoc = { defaultView: winB } as unknown as Document;
    ctrl.hostDisconnected();

    expect(removeSpyA).toHaveBeenCalledTimes(1);
    expect(removeSpyB).not.toHaveBeenCalled();

    // Events on winA after detach are ignored.
    winA.dispatchEvent(
      new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        detail: { unitKey: "slave_3", entryId: null },
      }),
    );
    expect(onUnitChanged).not.toHaveBeenCalled();
  });

  it("ignores invalid/disabled events, handles null-entry fallbacks, and re-attaches cleanly across windows", () => {
    let enabled = true;
    let blocked = true;
    let configEntryId: string | null = null;
    let dataEntryId: string | null = null;
    let configUnitKey: string | null = "slave_2";
    let dataUnitKey: string | null = null;
    let dataUnitName: string | null = null;
    const onUnitChanged = vi.fn();

    const winA = new EventTarget() as unknown as Window;
    const winB = new EventTarget() as unknown as Window;
    let currentDoc: Document | null = null;

    const host: DeviceConfigUnitSyncHost = {
      get ownerDocument() {
        return currentDoc;
      },
      addController: vi.fn(),
      removeController: vi.fn(),
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    };

    const ctrl = new DeviceConfigUnitSyncController(host, {
      isEnabled: () => enabled,
      getConfigEntryId: () => configEntryId,
      getConfigUnitKey: () => configUnitKey,
      getDataEntryId: () => dataEntryId,
      getDataUnitKey: () => dataUnitKey,
      getDataUnitName: () => dataUnitName,
      isBlocked: () => blocked,
      onUnitChanged,
    });

    // Connected with null ownerDocument falls back to global window.
    ctrl.hostConnected();
    expect(ctrl.attached).toBe(true);

    // Non-CustomEvent, null detail, and blank unitKey are ignored cleanly.
    window.dispatchEvent(new Event(DEVICE_CONFIG_SELECT_UNIT_EVENT));
    window.dispatchEvent(new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: null }));
    window.dispatchEvent(
      new CustomEvent(DEVICE_CONFIG_SELECT_UNIT_EVENT, { detail: { unitKey: "   " } }),
    );
    expect(onUnitChanged).not.toHaveBeenCalled();

    // Blocked switch falls back to currentUnitKey when dataUnitName is null,
    // and preserves a pre-populated blockedByUnitName from an earlier sibling.
    const fallbackBlocked = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      { cancelable: true, detail: { unitKey: "slave_3", entryId: null } },
    );
    window.dispatchEvent(fallbackBlocked);
    expect(fallbackBlocked.defaultPrevented).toBe(true);
    expect(fallbackBlocked.detail.blockedByUnitName).toBe("slave_2");

    // When both dataUnitName and currentUnitKey are null, blockedByUnitName stays undefined.
    configUnitKey = null;
    const unknownBlocked = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      { cancelable: true, detail: { unitKey: "slave_3", entryId: null } },
    );
    window.dispatchEvent(unknownBlocked);
    expect(unknownBlocked.defaultPrevented).toBe(true);
    expect(unknownBlocked.detail.blockedByUnitName).toBeUndefined();

    // Same unit with null entryId is treated as already active.
    configUnitKey = "slave_2";
    const sameNullEntry = new CustomEvent<DeviceConfigSelectUnitDetail>(
      DEVICE_CONFIG_SELECT_UNIT_EVENT,
      { cancelable: true, detail: { unitKey: "slave_2", entryId: null } },
    );
    window.dispatchEvent(sameNullEntry);
    expect(sameNullEntry.detail.handled).toBe(true);
    expect(sameNullEntry.defaultPrevented).toBe(false);

    // Disabled check inside listener ignores event even before sync() detaches.
    enabled = false;
    blocked = false;
    window.dispatchEvent(
      new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        detail: { unitKey: "slave_5", entryId: null },
      }),
    );
    expect(onUnitChanged).not.toHaveBeenCalled();

    // Re-enable and migrate across winA -> winB via sync().
    enabled = true;
    currentDoc = { defaultView: winA } as unknown as Document;
    ctrl.sync();
    currentDoc = { defaultView: winB } as unknown as Document;
    ctrl.sync();
    winB.dispatchEvent(
      new CustomEvent<DeviceConfigSelectUnitDetail>(DEVICE_CONFIG_SELECT_UNIT_EVENT, {
        detail: { unitKey: "slave_6", entryId: "entry_b" },
      }),
    );
    expect(onUnitChanged).toHaveBeenCalledWith("slave_6", "entry_b");

    // Suppress unused-let warnings while keeping fallback getters exercised.
    configEntryId = "entry_b";
    dataEntryId = "entry_b";
    dataUnitKey = "slave_6";
    dataUnitName = "Bath";

    ctrl.hostDisconnected();
  });
});
