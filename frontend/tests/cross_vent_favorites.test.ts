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
import { captureEvents, createDeferred, makeMockHass } from "./helpers/hass.ts";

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

  it("manages 2-step delete confirmation, keyboard Escape, focus restoration, and cross-tab deletion safely", async () => {
    const payload = makePayload({ entry_id: "confirm_del_house" });
    const seed = makeSeedFavorites(2);
    saveLocalFavorites(payload.entry_id, seed);
    const { host, ctrl, onDeleted } = mountFavoritesController({
      shadowHtml: `
        <span class="mv-cv-fav-pill" data-favorite-id="fav_1">
          <button class="mv-cv-fav-apply">Fav 1</button>
          <button class="mv-cv-fav-delete">Delete 1</button>
        </span>
        <span class="mv-cv-fav-pill" data-favorite-id="fav_2">
          <button class="mv-cv-fav-apply">Fav 2</button>
          <button class="mv-cv-fav-delete">Delete 2</button>
        </span>
        <div class="mv-cv-fav-confirm">
          <button class="mv-cv-fav-delete-cancel">Cancel</button>
          <button class="mv-cv-fav-delete-confirm">Delete</button>
        </div>
        <button class="mv-cv-save-trigger">Save</button>
      `,
      getEntryId: () => payload.entry_id,
    });

    // No-op guards when no delete confirmation is open.
    expect(ctrl.pendingDeleteId).toBeNull();
    expect(ctrl.pendingDeleteFavorite).toBeNull();
    ctrl.cancelDelete();
    ctrl.closeDeleteConfirm();
    expect(ctrl.confirmDelete(payload)).toBe(false);
    expect(ctrl.handleDeleteConfirmKeyDown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(
      false,
    );
    expect(
      ctrl.requestDelete({
        id: "fav_missing",
        name: "Missing",
        supply_units: ["slave_2"],
        extract_units: ["slave_3"],
        airflow: 35,
        balance_airflow: true,
      }),
    ).toBe(false);

    // Opening requestDelete while save bar is open closes save bar and focuses Cancel safely.
    expect(ctrl.openSave(payload, { slave_2: "supply", slave_3: "extract" })).toBe(true);
    expect(ctrl.requestDelete(seed[0])).toBe(true);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.pendingDeleteId).toBe("fav_1");
    expect(ctrl.pendingDeleteFavorite?.id).toBe("fav_1");
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-delete-cancel")).toBe(
        true,
      );
    });

    // Clicking delete again on the same favorite toggles confirmation closed and restores focus to its delete button.
    expect(ctrl.requestDelete(seed[0])).toBe(false);
    expect(ctrl.pendingDeleteId).toBeNull();
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement).toBe(
        queryRequired(host, '[data-favorite-id="fav_1"] .mv-cv-fav-delete'),
      );
    });

    // Disabled cancel button falls back to focusing confirm button; Escape key cancels.
    const cancelBtn = queryRequired<HTMLButtonElement>(host, ".mv-cv-fav-delete-cancel");
    cancelBtn.disabled = true;
    expect(ctrl.requestDelete(seed[0])).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-delete-confirm")).toBe(
        true,
      );
    });
    expect(
      ctrl.handleDeleteConfirmKeyDown(new KeyboardEvent("keydown", { key: "Escape" }), true),
    ).toBe(false);
    expect(ctrl.handleDeleteConfirmKeyDown(new KeyboardEvent("keydown", { key: "Enter" }))).toBe(
      false,
    );
    const escEv = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    expect(ctrl.handleDeleteConfirmKeyDown(escEv)).toBe(true);
    expect(escEv.defaultPrevented).toBe(true);
    expect(ctrl.pendingDeleteId).toBeNull();
    cancelBtn.disabled = false;

    // Disabled delete button falls back to apply button on cancelDelete; disabled both falls back to save trigger.
    const del1Btn = queryRequired<HTMLButtonElement>(
      host,
      '[data-favorite-id="fav_1"] .mv-cv-fav-delete',
    );
    const apply1Btn = queryRequired<HTMLButtonElement>(
      host,
      '[data-favorite-id="fav_1"] .mv-cv-fav-apply',
    );
    del1Btn.disabled = true;
    expect(ctrl.requestDelete(seed[0])).toBe(true);
    ctrl.cancelDelete();
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement).toBe(apply1Btn);
    });
    apply1Btn.disabled = true;
    expect(ctrl.requestDelete(seed[0])).toBe(true);
    ctrl.cancelDelete();
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });
    del1Btn.disabled = false;
    apply1Btn.disabled = false;

    // Cross-tab removal of the pending favorite clears confirmation and restores focus to remaining favorite.
    expect(ctrl.requestDelete(seed[0])).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-delete-cancel")).toBe(
        true,
      );
    });
    saveLocalFavorites(payload.entry_id, [seed[1]]);
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: localFavoritesStorageKey(payload.entry_id),
        storageArea: window.localStorage,
      }),
    );
    expect(ctrl.pendingDeleteId).toBeNull();
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement).toBe(
        queryRequired(host, '[data-favorite-id="fav_2"] .mv-cv-fav-apply'),
      );
    });

    // Entry switch while focus is inside delete confirm closes confirmation and restores fallback focus.
    expect(ctrl.requestDelete(seed[1])).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-delete-cancel")).toBe(
        true,
      );
    });
    ctrl.syncForEntry("other_confirm_house");
    expect(ctrl.pendingDeleteId).toBeNull();
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Switch back, confirmDelete deletes cleanly, and disconnect clears pendingDeleteId.
    ctrl.syncForEntry(payload.entry_id);
    expect(ctrl.requestDelete(seed[1])).toBe(true);
    expect(ctrl.confirmDelete(payload)).toBe(true);
    expect(onDeleted).toHaveBeenCalledWith("fav_2");
    expect(ctrl.pendingDeleteId).toBeNull();

    saveLocalFavorites(payload.entry_id, seed);
    ctrl.syncForEntry("tmp_reset");
    ctrl.syncForEntry(payload.entry_id);
    expect(ctrl.requestDelete(seed[0])).toBe(true);
    ctrl.closeDeleteConfirm();
    expect(ctrl.pendingDeleteId).toBeNull();

    expect(ctrl.requestDelete(seed[0])).toBe(true);
    host.remove();
    expect(ctrl.pendingDeleteId).toBeNull();
  });

  it("reads backend saved_favorites and persists saves/deletes via Home Assistant WS commands with graceful fallback", async () => {
    const callWS = vi.fn(async (msg: Record<string, unknown>) => {
      if (msg.type === "meltem_ventilation/save_cross_vent_favorite") {
        return {
          favorite: {
            id: "ws_fav_1",
            name: String(msg.name),
            supply_rooms: msg.supply_rooms,
            extract_rooms: msg.extract_rooms,
            flow: msg.flow,
            created_at: "2026-12-22T20:00:00Z",
          },
          saved_favorites: [
            {
              id: "ws_fav_1",
              name: String(msg.name),
              supply_rooms: msg.supply_rooms,
              extract_rooms: msg.extract_rooms,
              flow: msg.flow,
              created_at: "2026-12-22T20:00:00Z",
            },
          ],
        };
      }
      if (msg.type === "meltem_ventilation/delete_cross_vent_favorite") {
        return { deleted: true, id: msg.favorite_id, saved_favorites: [] };
      }
      return {};
    });

    const host = document.createElement("mv-test-fav-host") as FakeFavoritesHost;
    host.attachShadow({ mode: "open" });
    document.body.appendChild(host);
    const onSyncFavorites = vi.fn();
    const onSaved = vi.fn();
    const onDeleted = vi.fn();
    const ctrl = new CrossVentFavoritesController(host, {
      getEntryId: () => "ws_house",
      getHass: () => makeMockHass({ callWS }),
      getLang: () => "en",
      onSyncFavorites,
      onSaved,
      onDeleted,
    });

    const backendPayload = makePayload({
      entry_id: "ws_house",
      saved_favorites: [
        {
          id: "existing_1",
          name: "Night Cool",
          supply_rooms: ["slave_2"],
          extract_rooms: ["slave_3"],
          flow: 40,
          created_at: "2026-12-22T19:00:00Z",
        },
      ],
    });
    ctrl.syncFromPayload(backendPayload);
    expect(ctrl.fromBackend).toBe(true);
    expect(ctrl.favorites).toHaveLength(1);
    expect(ctrl.favorites[0].id).toBe("existing_1");

    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    expect(ctrl.openSave(backendPayload, roles)).toBe(true);
    ctrl.setSaveName("Summer Breeze");
    expect(ctrl.confirmSave(backendPayload, roles, 45, true)).toBe(true);
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "meltem_ventilation/save_cross_vent_favorite",
        entry_id: "ws_house",
        name: "Summer Breeze",
        supply_rooms: ["slave_2"],
        extract_rooms: ["slave_3"],
        flow: 45,
      });
      expect(onSaved).toHaveBeenCalledWith("ws_fav_1");
    });
    expect(ctrl.favorites).toHaveLength(1);
    expect(ctrl.favorites[0].name).toBe("Summer Breeze");

    expect(ctrl.deleteFavorite(backendPayload, ctrl.favorites[0])).toBe(true);
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({
        type: "meltem_ventilation/delete_cross_vent_favorite",
        entry_id: "ws_house",
        favorite_id: "ws_fav_1",
      });
      expect(onDeleted).toHaveBeenCalledWith("ws_fav_1");
    });
    expect(ctrl.favorites).toEqual([]);
    host.remove();
  });
});
