import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  CrossVentFavoritesController,
  type CrossVentFavoritesHost,
} from "../src/cards/cross_vent/cross-vent-favorites.ts";
import {
  type CrossVentLocalFavorite,
  type CrossVentRole,
  localFavoritesStorageKey,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  saveLocalFavorites,
} from "../src/cards/cross_vent/cross-vent-logic.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeSeedFavorites,
  queryRequired,
  withLocalStorageDescriptor,
} from "./helpers/cross_vent.ts";
import { makeCrossVentPayload as makePayload } from "./helpers/fixtures.ts";
import { captureEvents, createDeferred } from "./helpers/hass.ts";

class FakeFavoritesHost extends HTMLElement implements CrossVentFavoritesHost {
  public controllers: ReactiveController[] = [];
  public updates = 0;
  public nextUpdateComplete: Promise<boolean> = Promise.resolve(true);

  addController(controller: ReactiveController): void {
    this.controllers.push(controller);
  }

  removeController(controller: ReactiveController): void {
    this.controllers = this.controllers.filter((c) => c !== controller);
  }

  requestUpdate(): void {
    this.updates += 1;
  }

  get updateComplete(): Promise<boolean> {
    return this.nextUpdateComplete;
  }

  connectedCallback(): void {
    for (const c of this.controllers) c.hostConnected?.();
  }

  disconnectedCallback(): void {
    for (const c of this.controllers) c.hostDisconnected?.();
  }
}

defineElementOnce("mv-test-fav-host", FakeFavoritesHost);

function mountFavoritesController(options: {
  shadowHtml?: string;
  getEntryId: () => string | null | undefined;
  getLang?: () => string;
  attach?: boolean;
}) {
  const host = document.createElement("mv-test-fav-host") as FakeFavoritesHost;
  let shadow: ShadowRoot | null = null;
  if (options.shadowHtml !== undefined) {
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = options.shadowHtml;
  }
  const onSyncFavorites = vi.fn();
  const onSaved = vi.fn();
  const onDeleted = vi.fn();
  const ctrl = new CrossVentFavoritesController(host, {
    getEntryId: options.getEntryId,
    getLang: options.getLang ?? (() => "en"),
    onSyncFavorites,
    onSaved,
    onDeleted,
  });
  if (options.attach !== false) {
    document.body.appendChild(host);
  }
  return { host, shadow, ctrl, onSyncFavorites, onSaved, onDeleted };
}

describe("CrossVentFavoritesController", () => {
  it("guards keyboard Escape/Enter against IME composition, modifiers, repeat, defaultPrevented, and disabled state", async () => {
    const payload = makePayload({ entry_id: "kbd_house" });
    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const { host, ctrl, onSaved } = mountFavoritesController({
      shadowHtml: `
        <div class="mv-cv-save-bar">
          <input class="mv-cv-save-input" />
        </div>
        <button class="mv-cv-save-trigger">Save</button>
      `,
      getEntryId: () => payload.entry_id,
    });

    // Handlers are no-ops when save bar is closed.
    expect(ctrl.handleSaveBarKeyDown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
    expect(
      ctrl.handleSaveInputKeyDown(
        new KeyboardEvent("keydown", { key: "Enter" }),
        payload,
        roles,
        35,
        true,
      ),
    ).toBe(false);

    expect(ctrl.openSave(payload, roles)).toBe(true);
    expect(ctrl.saveOpen).toBe(true);

    // Non-plain or disabled Escape events never cancel.
    const ignoredEscapeOpts: KeyboardEventInit[] = [
      { key: "Tab" },
      { key: "Escape", isComposing: true },
      { key: "Escape", repeat: true },
      { key: "Escape", altKey: true },
      { key: "Escape", ctrlKey: true },
      { key: "Escape", metaKey: true },
      { key: "Escape", shiftKey: true },
    ];
    for (const init of ignoredEscapeOpts) {
      expect(ctrl.handleSaveBarKeyDown(new KeyboardEvent("keydown", init))).toBe(false);
    }
    const prePreventedEsc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    prePreventedEsc.preventDefault();
    expect(ctrl.handleSaveBarKeyDown(prePreventedEsc)).toBe(false);
    expect(ctrl.handleSaveBarKeyDown(new KeyboardEvent("keydown", { key: "Escape" }), true)).toBe(
      false,
    );
    expect(ctrl.saveOpen).toBe(true);

    // Non-plain or disabled Enter events never submit.
    const ignoredEnterOpts: KeyboardEventInit[] = [
      { key: "a" },
      { key: "Enter", isComposing: true },
      { key: "Enter", repeat: true },
      { key: "Enter", altKey: true },
      { key: "Enter", ctrlKey: true },
      { key: "Enter", metaKey: true },
      { key: "Enter", shiftKey: true },
    ];
    for (const init of ignoredEnterOpts) {
      expect(
        ctrl.handleSaveInputKeyDown(new KeyboardEvent("keydown", init), payload, roles, 35, true),
      ).toBe(false);
    }
    expect(
      ctrl.handleSaveInputKeyDown(
        new KeyboardEvent("keydown", { key: "Enter" }),
        payload,
        roles,
        35,
        true,
        true,
      ),
    ).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();

    // Plain Escape prevents default, stops propagation, closes bar, and restores focus.
    const plainEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    const stopSpy = vi.spyOn(plainEsc, "stopPropagation");
    expect(ctrl.handleSaveBarKeyDown(plainEsc)).toBe(true);
    expect(plainEsc.defaultPrevented).toBe(true);
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Plain Enter prevents default and saves the favorite.
    expect(ctrl.openSave(payload, roles)).toBe(true);
    const plainEnter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    expect(ctrl.handleSaveInputKeyDown(plainEnter, payload, roles, 40, false)).toBe(true);
    expect(plainEnter.defaultPrevented).toBe(true);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.favorites).toHaveLength(1);
  });

  it("enforces save-state invariants, name clamping, blank/incomplete drafts, concurrent limits, and concurrent deletes", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const payload = makePayload({ entry_id: "state_house" });
    const validRoles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const invalidRoles: Record<string, CrossVentRole> = { slave_2: "supply" };
    const { host, ctrl, onSaved, onDeleted } = mountFavoritesController({
      shadowHtml: `
        <span class="mv-cv-fav-pill" data-favorite-id="fav_other"><button class="mv-cv-fav-apply">Other</button></span>
        <span class="mv-cv-fav-pill" data-favorite-id="fav_1"><button class="mv-cv-fav-apply">Fav 1</button></span>
        <button class="mv-cv-save-trigger">Save</button>
        <button class="mv-cv-start-btn">Start</button>
      `,
      getEntryId: () => payload.entry_id,
    });

    // Closed-bar guards: closeSave, cancelSave, setSaveName, and confirmSave are safe no-ops.
    const updatesBefore = host.updates;
    ctrl.closeSave();
    ctrl.cancelSave();
    ctrl.setSaveName("Ignored while closed");
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");
    expect(host.updates).toBe(updatesBefore);

    // openSave rejects incomplete draft without both supply and extract.
    expect(ctrl.openSave(payload, invalidRoles)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);

    // setSaveName clamps overlong names and skips redundant updates on identical value.
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    const longName = "X".repeat(MAX_FAVORITE_NAME_LENGTH + 15);
    ctrl.setSaveName(longName);
    expect(ctrl.saveName).toHaveLength(MAX_FAVORITE_NAME_LENGTH);
    const updatesAfterClamp = host.updates;
    ctrl.setSaveName(longName);
    expect(host.updates).toBe(updatesAfterClamp);

    // Blank/whitespace name keeps save bar open without writing or toasting.
    ctrl.setSaveName("   ");
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();

    // Draft losing supply/extract while save bar is open closes bar cleanly.
    ctrl.setSaveName("Still named");
    expect(ctrl.confirmSave(payload, invalidRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");

    // closeSave clears both saveOpen and saveName.
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    ctrl.setSaveName("Draft name");
    ctrl.closeSave();
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");

    // Another tab hits MAX_LOCAL_FAVORITES while save bar is open -> confirmSave closes & focuses favorite pill.
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    saveLocalFavorites(payload.entry_id, makeSeedFavorites(MAX_LOCAL_FAVORITES));
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.favorites).toHaveLength(MAX_LOCAL_FAVORITES);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-apply")).toBe(true);
    });

    // openSave while already at MAX_LOCAL_FAVORITES refuses to open and restores focus.
    expect(ctrl.openSave(payload, validRoles)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);

    // Concurrent delete of a favorite already removed in another tab skips localStorage.setItem.
    const setItemSpy = vi.spyOn(window.localStorage, "setItem");
    const ghostFav: CrossVentLocalFavorite = {
      id: "fav_already_gone",
      name: "Ghost scene",
      supply_units: ["slave_2"],
      extract_units: ["slave_3"],
      airflow: 35,
      balance_airflow: true,
    };
    expect(ctrl.deleteFavorite(payload, ghostFav)).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(onDeleted).toHaveBeenCalledWith("fav_already_gone");
    expect(toasts.events.some((e) => e.message.includes("Ghost scene"))).toBe(true);
    setItemSpy.mockRestore();

    // Save 5th favorite focuses newly created favorite pill when it exists, and falls back if missing.
    saveLocalFavorites(payload.entry_id, makeSeedFavorites(MAX_LOCAL_FAVORITES - 1));
    ctrl.syncForEntry("other_entry");
    ctrl.syncForEntry(payload.entry_id);
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    ctrl.setSaveName("Fifth scene");
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(true);
    expect(ctrl.favorites).toHaveLength(MAX_LOCAL_FAVORITES);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-apply")).toBe(true);
    });

    // Matching pill exists ("fav_1") but its apply button is disabled -> falls back to .mv-cv-save-trigger.
    saveLocalFavorites(payload.entry_id, makeSeedFavorites(2));
    ctrl.syncForEntry("reset_entry");
    ctrl.syncForEntry(payload.entry_id);
    const fav1Btn = queryRequired<HTMLButtonElement>(
      host,
      '[data-favorite-id="fav_1"] .mv-cv-fav-apply',
    );
    fav1Btn.disabled = true;
    expect(ctrl.deleteFavorite(payload, ctrl.favorites[1])).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });
  });

  it("handles storageArea filtering, cross-tab limit closure, entry-ID focus return, and disabled save input", async () => {
    const payloadA = makePayload({ entry_id: "entry_a" });
    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const { host, ctrl, onSyncFavorites } = mountFavoritesController({
      shadowHtml: `
        <div class="mv-cv-save-bar">
          <input class="mv-cv-save-input" />
        </div>
        <span class="mv-cv-fav-pill" data-favorite-id="fav_1"><button class="mv-cv-fav-apply">Fav 1</button></span>
        <button class="mv-cv-save-trigger">Save</button>
        <button class="mv-cv-start-btn">Start</button>
      `,
      getEntryId: () => undefined,
      getLang: () => "de",
    });

    // Idempotent double hostConnected does not duplicate window storage listener.
    const addSpy = vi.spyOn(window, "addEventListener");
    ctrl.hostConnected();
    expect(addSpy).not.toHaveBeenCalled();
    addSpy.mockRestore();

    // Storage event before any scope is loaded is ignored.
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(onSyncFavorites).not.toHaveBeenCalled();

    // Load entry_a (and verify whitespace-equivalent syncForEntry is a no-op).
    saveLocalFavorites("entry_a", makeSeedFavorites(1));
    ctrl.syncForEntry("entry_a");
    expect(ctrl.favorites).toHaveLength(1);
    const syncCountAfterLoad = onSyncFavorites.mock.calls.length;
    ctrl.syncForEntry("  entry_a  ");
    expect(onSyncFavorites).toHaveBeenCalledTimes(syncCountAfterLoad);

    // sessionStorage event (even with key: null) is ignored; unrelated key is ignored.
    window.dispatchEvent(
      new StorageEvent("storage", { key: null, storageArea: window.sessionStorage }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: localFavoritesStorageKey("entry_other"),
        storageArea: window.localStorage,
      }),
    );
    expect(onSyncFavorites).toHaveBeenCalledTimes(syncCountAfterLoad);

    // Open save bar & focus input, then another tab pushes localStorage to MAX_LOCAL_FAVORITES -> closes bar & restores focus.
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-input")).toBe(true);
    });
    saveLocalFavorites("entry_a", makeSeedFavorites(MAX_LOCAL_FAVORITES));
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: localFavoritesStorageKey("entry_a"),
        storageArea: window.localStorage,
      }),
    );
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-apply")).toBe(true);
    });

    // localStorage.clear() (key: null) reloads empty favorites cleanly.
    window.localStorage.clear();
    window.dispatchEvent(
      new StorageEvent("storage", { key: null, storageArea: window.localStorage }),
    );
    expect(ctrl.favorites).toEqual([]);

    // Switching entry while focus is inside .mv-cv-save-bar closes save bar and restores focus to trigger.
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-input")).toBe(true);
    });
    ctrl.syncForEntry(null);
    expect(ctrl.saveOpen).toBe(false);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Disabled save input is never focused/selected by openSave.
    const saveInput = queryRequired<HTMLInputElement>(host, ".mv-cv-save-input");
    saveInput.disabled = true;
    const focusSpy = vi.spyOn(saveInput, "focus");
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await Promise.resolve();
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("handles reconnect resets, updateComplete races, null shadowRoot, restricted localStorage, and SSR", async () => {
    const payloadA = makePayload({ entry_id: "entry_a" });
    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const { host, ctrl } = mountFavoritesController({
      shadowHtml: `
        <div class="mv-cv-save-bar">
          <input class="mv-cv-save-input" />
        </div>
        <button class="mv-cv-save-trigger">Save</button>
      `,
      getEntryId: () => undefined,
    });
    const saveInput = queryRequired<HTMLInputElement>(host, ".mv-cv-save-input");

    // Disconnect with open save bar and 0 favorites, then reconnect with getEntryId() === undefined -> flushes update.
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    const updatesBeforeDisconnect = host.updates;
    host.remove();
    expect(ctrl.saveOpen).toBe(false);
    document.body.appendChild(host);
    expect(host.updates).toBe(updatesBeforeDisconnect + 1);

    // Disconnect with non-empty favorites, then reconnect with getEntryId() === undefined -> clears stale favorites.
    saveLocalFavorites("entry_a", makeSeedFavorites(2));
    ctrl.syncForEntry("entry_a");
    expect(ctrl.favorites).toHaveLength(2);
    host.remove();
    document.body.appendChild(host);
    expect(ctrl.favorites).toEqual([]);

    // Stale focus generation & rejected updateComplete never throw or steal focus.
    const pendingUpdate = createDeferred<boolean>();
    host.nextUpdateComplete = pendingUpdate.promise;
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    ctrl.closeSave();
    const inputFocusSpy = vi.spyOn(saveInput, "focus");
    pendingUpdate.resolve(true);
    await Promise.resolve();
    expect(inputFocusSpy).not.toHaveBeenCalled();
    inputFocusSpy.mockRestore();

    host.nextUpdateComplete = Promise.reject(new Error("teardown"));
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await Promise.resolve();
    ctrl.closeSave();

    // Host without shadowRoot never throws on openSave focus scheduling.
    host.nextUpdateComplete = Promise.resolve(true);
    const { ctrl: noShadowCtrl } = mountFavoritesController({ getEntryId: () => undefined });
    expect(noShadowCtrl.openSave(payloadA, roles)).toBe(true);
    await Promise.resolve();

    // Blocking/missing window.localStorage is handled safely.
    withLocalStorageDescriptor(
      window,
      {
        get() {
          throw new Error("SecurityError");
        },
      },
      () => {
        expect(ctrl.openSave(payloadA, roles)).toBe(true);
        expect(ctrl.confirmSave(payloadA, roles, 35, true)).toBe(false);
      },
    );
    withLocalStorageDescriptor(window, { value: undefined }, () => {
      expect(ctrl.confirmSave(payloadA, roles, 35, true)).toBe(false);
    });

    // Detached document with defaultView: null falls back to window while present, and SSR (window === undefined) is safe.
    const { host: ssrHost, ctrl: ssrCtrl } = mountFavoritesController({
      getEntryId: () => "ssr_entry",
      attach: false,
    });
    Object.defineProperty(ssrHost, "ownerDocument", {
      configurable: true,
      value: { defaultView: null },
    });
    ssrCtrl.hostConnected();
    ssrCtrl.hostDisconnected();
    try {
      vi.stubGlobal("window", undefined);
      ssrCtrl.hostConnected();
      expect(ssrCtrl.favorites).toEqual([]);
      ssrCtrl.hostDisconnected();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
