import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import {
  ConfirmActionController,
  type ConfirmActionHost,
  MAX_CONFIRM_TIMEOUT_MS,
} from "../src/controllers/confirm_action.ts";
import { defineElementOnce } from "../src/registry.ts";
import { createDeferred } from "./helpers/hass.ts";

class FakeConfirmHost extends HTMLElement implements ConfirmActionHost {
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

defineElementOnce("mv-test-confirm-host", FakeConfirmHost);

function createConfirmHost(shadowHtml?: string, attach = true): FakeConfirmHost {
  const host = document.createElement("mv-test-confirm-host") as FakeConfirmHost;
  if (shadowHtml !== undefined) {
    const shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = shadowHtml;
  }
  if (attach) {
    document.body.appendChild(host);
  }
  return host;
}

describe("ConfirmActionController", () => {
  it("manages open, toggle-to-close, close, cancel, reset, reconcile, and custom equality", async () => {
    const host = createConfirmHost(`
      <button class="trigger-a">A</button>
      <button class="trigger-b">B</button>
      <button class="cancel-btn">Cancel</button>
      <button class="fallback-btn">Fallback</button>
    `);
    const onCancel = vi.fn();
    const onClose = vi.fn();
    let busy = false;

    type Action = { kind: "reset"; id: string } | { kind: "off" };
    const ctrl = new ConfirmActionController<Action>(host, {
      isEqual: (a, b) =>
        a.kind === b.kind && (a.kind !== "reset" || (b.kind === "reset" && a.id === b.id)),
      isBusy: () => busy,
      onCancel,
      onClose,
    });

    expect(ctrl.pending).toBeNull();
    expect(ctrl.isOpen).toBe(false);
    expect(ctrl.is({ kind: "off" })).toBe(false);

    // Closing or cancelling while idle is a safe no-op.
    const idleUpdates = host.updates;
    ctrl.close(true);
    ctrl.cancel();
    ctrl.reconcile(() => false);
    ctrl.reset();
    expect(host.updates).toBe(idleUpdates);
    expect(onCancel).not.toHaveBeenCalled();
    expect(onClose).not.toHaveBeenCalled();

    // Open focuses first enabled open selector and marks action pending.
    expect(
      ctrl.open(
        { kind: "reset", id: "u1" },
        { open: ".cancel-btn", returnPrimary: ".trigger-a", returnFallback: ".fallback-btn" },
      ),
    ).toBe(true);
    expect(ctrl.isOpen).toBe(true);
    expect(ctrl.is({ kind: "reset", id: "u1" })).toBe(true);
    expect(ctrl.is({ kind: "reset", id: "u2" })).toBe(false);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("cancel-btn")).toBe(true);
    });

    // Busy blocks toggle-to-close and cancel.
    busy = true;
    expect(ctrl.open({ kind: "reset", id: "u1" })).toBe(true);
    ctrl.cancel();
    expect(ctrl.isOpen).toBe(true);
    busy = false;

    // Opening a different action notifies onClose for the previous action.
    expect(
      ctrl.open(
        { kind: "off" },
        {
          open: ["", ".cancel-btn"],
          returnPrimary: ".trigger-b",
          returnFallback: ["", ".fallback-btn"],
        },
      ),
    ).toBe(true);
    expect(onClose).toHaveBeenCalledWith({ kind: "reset", id: "u1" });
    expect(ctrl.is({ kind: "off" })).toBe(true);

    // Re-opening the same action toggles it closed (default restoreFocusOnToggle=false).
    expect(ctrl.open({ kind: "off" })).toBe(false);
    expect(ctrl.isOpen).toBe(false);
    expect(onClose).toHaveBeenCalledWith({ kind: "off" });

    // Cancel invokes onCancel and restores focus to returnPrimary, or returnFallback when primary is disabled.
    ctrl.open(
      { kind: "off" },
      { open: ".cancel-btn", returnPrimary: ".trigger-b", returnFallback: ".fallback-btn" },
    );
    ctrl.cancel();
    expect(onCancel).toHaveBeenCalledWith({ kind: "off" });
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("trigger-b")).toBe(true);
    });

    const triggerB = host.shadowRoot?.querySelector<HTMLButtonElement>(".trigger-b");
    expect(triggerB).not.toBeNull();
    if (triggerB) triggerB.disabled = true;
    ctrl.open(
      { kind: "off" },
      { open: ".cancel-btn", returnPrimary: ".trigger-b", returnFallback: ".fallback-btn" },
    );
    ctrl.cancel();
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("fallback-btn")).toBe(true);
    });

    // reconcile() closes silently when predicate returns false and keeps open when true.
    ctrl.open({ kind: "reset", id: "u1" }, { returnPrimary: ".trigger-a" });
    ctrl.reconcile((p) => p.kind === "reset" && p.id === "u1");
    expect(ctrl.isOpen).toBe(true);
    ctrl.reconcile(() => false);
    expect(ctrl.isOpen).toBe(false);

    // reset() clears pending without requesting an extra host render.
    ctrl.open({ kind: "off" });
    const updatesBeforeReset = host.updates;
    ctrl.reset();
    expect(ctrl.isOpen).toBe(false);
    expect(host.updates).toBe(updatesBeforeReset);
  });

  it("handles restoreFocusOnToggle, Escape dismissal on host and document, modifiers, and busy gating", async () => {
    const host = createConfirmHost(`
      <button class="trigger">Trigger</button>
      <button class="cancel">Cancel</button>
    `);
    let busy = false;
    const ctrl = new ConfirmActionController<string>(host, {
      restoreFocusOnToggle: true,
      isBusy: () => busy,
    });

    // Toggle closes and restores focus when restoreFocusOnToggle is enabled.
    ctrl.open("all_off", { open: ".cancel", returnPrimary: ".trigger" });
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("cancel")).toBe(true);
    });
    expect(ctrl.open("all_off")).toBe(false);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("trigger")).toBe(true);
    });

    // Host handleKeydown ignores non-Escape, modifiers, repeat, composing, pre-prevented, and busy states.
    ctrl.open("all_off", { returnPrimary: ".trigger" });
    for (const init of [
      { key: "Enter" },
      { key: "Escape", isComposing: true },
      { key: "Escape", repeat: true },
      { key: "Escape", altKey: true },
      { key: "Escape", ctrlKey: true },
      { key: "Escape", metaKey: true },
      { key: "Escape", shiftKey: true },
    ] satisfies KeyboardEventInit[]) {
      expect(ctrl.handleKeydown(new KeyboardEvent("keydown", init))).toBe(false);
    }
    const prevented = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    prevented.preventDefault();
    expect(ctrl.handleKeydown(prevented)).toBe(false);
    busy = true;
    expect(ctrl.handleKeydown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    expect(ctrl.isOpen).toBe(true);

    // Plain host Escape dismisses and stops propagation.
    busy = false;
    const hostEsc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    const stopSpy = vi.spyOn(hostEsc, "stopPropagation");
    expect(ctrl.handleKeydown(hostEsc)).toBe(true);
    expect(hostEsc.defaultPrevented).toBe(true);
    expect(stopSpy).toHaveBeenCalledOnce();
    expect(ctrl.isOpen).toBe(false);

    // Plain document Escape dismisses and stops immediate propagation.
    ctrl.open("all_off", { returnPrimary: ".trigger" });
    const docEsc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    const stopImmediateSpy = vi.spyOn(docEsc, "stopImmediatePropagation");
    document.dispatchEvent(docEsc);
    expect(docEsc.defaultPrevented).toBe(true);
    expect(stopImmediateSpy).toHaveBeenCalledOnce();
    expect(ctrl.isOpen).toBe(false);
  });

  it("auto-disarms after timeout with 32-bit clamping, busy guard, and disconnect/reconnect cleanup", () => {
    vi.useFakeTimers();
    const setTimeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const host = createConfirmHost();
    let busy = false;

    const ctrl = new ConfirmActionController<string>(host, {
      autoDisarmMs: 3_000_000_000,
      isBusy: () => busy,
    });
    ctrl.open("reset");
    expect(setTimeoutSpy).toHaveBeenLastCalledWith(expect.any(Function), MAX_CONFIRM_TIMEOUT_MS);

    // Disconnecting clears timer and detaches listener; reconnecting re-arms them.
    host.remove();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(ctrl.isOpen).toBe(true);
    document.body.appendChild(host);
    expect(ctrl.isOpen).toBe(true);

    // Short timer skips disarm while busy and disarms cleanly when idle.
    const timedHost = createConfirmHost();
    const timedCtrl = new ConfirmActionController<string>(timedHost, {
      autoDisarmMs: 500,
      isBusy: () => busy,
    });
    busy = true;
    timedCtrl.open("a");
    vi.advanceTimersByTime(500);
    expect(timedCtrl.isOpen).toBe(true);

    busy = false;
    timedCtrl.open("b");
    vi.advanceTimersByTime(499);
    expect(timedCtrl.isOpen).toBe(true);
    vi.advanceTimersByTime(1);
    expect(timedCtrl.isOpen).toBe(false);

    // Non-positive or non-finite autoDisarmMs never arms a timer.
    const callsBefore = setTimeoutSpy.mock.calls.length;
    const noTimerCtrl = new ConfirmActionController<string>(timedHost, {
      autoDisarmMs: Number.NaN,
    });
    noTimerCtrl.open("c");
    expect(setTimeoutSpy).toHaveBeenCalledTimes(callsBefore);
  });

  it("handles re-entrant callbacks, invalid selectors, hidden/disabled targets, rejected updates, silent detach, and SSR", async () => {
    const host = createConfirmHost(`
      <button class="target" disabled>Disabled</button>
      <button class="target" hidden>Hidden</button>
      <button class="ok-target">OK</button>
    `);

    // Re-entrant open inside onCancel takes precedence over cancel's close().
    let reopenOnCancel = true;
    const ctrl = new ConfirmActionController<string>(host, {
      onCancel: () => {
        if (reopenOnCancel) {
          reopenOnCancel = false;
          ctrl.open("second");
        }
      },
    });
    ctrl.open("first", { open: ["[[[invalid", ".target", ".ok-target"] });
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("ok-target")).toBe(true);
    });
    ctrl.cancel();
    expect(ctrl.is("second")).toBe(true);

    // Stale focus callback after disconnect and rejected updateComplete never throw or focus.
    const pendingUpdate = createDeferred<boolean>();
    host.nextUpdateComplete = pendingUpdate.promise;
    const okBtn = host.shadowRoot?.querySelector<HTMLButtonElement>(".ok-target");
    const focusSpy = okBtn ? vi.spyOn(okBtn, "focus") : null;
    ctrl.open("third", { open: ".ok-target" });
    host.remove();
    pendingUpdate.resolve(true);
    await Promise.resolve();
    expect(focusSpy).not.toHaveBeenCalled();

    document.body.appendChild(host);
    host.nextUpdateComplete = Promise.reject(new Error("teardown"));
    ctrl.open("fourth", { open: ".ok-target", returnPrimary: ".missing" });
    ctrl.close(true);
    await Promise.resolve();

    // Host without shadowRoot and requireConnected: false still operate safely.
    const noShadowHost = createConfirmHost(undefined, false);
    const detachedCtrl = new ConfirmActionController<string>(noShadowHost, {
      requireConnected: false,
    });
    detachedCtrl.open("detached", { open: ".missing", returnPrimary: ".missing" });
    await Promise.resolve();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(detachedCtrl.isOpen).toBe(false);

    // Silent DOM detach (isConnected flipped without hostDisconnected) detaches Escape listener safely.
    const silentDetachHost = createConfirmHost();
    const silentCtrl = new ConfirmActionController<string>(silentDetachHost);
    silentCtrl.open("active");
    Object.defineProperty(silentDetachHost, "isConnected", { configurable: true, value: false });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(silentCtrl.isOpen).toBe(true);

    // _focusFirstSelector returning false when no candidates match, plus document adoption migration.
    host.nextUpdateComplete = Promise.resolve(true);
    ctrl.open("miss", { open: [".missing-open"], returnFallback: [".missing-return"] });
    await Promise.resolve();
    ctrl.close(true);
    await Promise.resolve();

    const subDoc = document.implementation.createHTMLDocument("sub");
    const adoptHost = createConfirmHost();
    const adoptCtrl = new ConfirmActionController<string>(adoptHost);
    adoptCtrl.open("adopt-me");
    subDoc.adoptNode(adoptHost);
    subDoc.body.appendChild(adoptHost);
    adoptCtrl.open("adopt-me-2");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(adoptCtrl.isOpen).toBe(true);
    subDoc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    expect(adoptCtrl.isOpen).toBe(false);

    // SSR / missing document or partial ownerDocument without addEventListener is safe.
    const ssrHost = createConfirmHost(undefined, false);
    Object.defineProperty(ssrHost, "ownerDocument", { configurable: true, value: {} });
    const ssrCtrl = new ConfirmActionController<string>(ssrHost, { requireConnected: false });
    expect(() => ssrCtrl.open("ssr")).not.toThrow();
    Object.defineProperty(ssrHost, "ownerDocument", { configurable: true, value: null });
    vi.stubGlobal("document", undefined);
    try {
      expect(() => ssrCtrl.open("ssr2")).not.toThrow();
      expect(() => ssrCtrl.close(false)).not.toThrow();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
