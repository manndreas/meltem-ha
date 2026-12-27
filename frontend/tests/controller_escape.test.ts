import { describe, expect, it, vi } from "vitest";

import { EscapeController, type EscapeHandler } from "../src/controllers/escape.ts";
import { createElementHost, TestHost } from "./helpers/controllers.ts";

describe("EscapeController", () => {
  it("listens on document only while active, filters non-plain Escape events, swaps handlers without duplicate listeners, and cleans up on disconnect", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const host = new TestHost();
    const ctrl = new EscapeController(host);
    const onEscape = vi.fn();
    const onEscape2 = vi.fn();

    expect(ctrl.active).toBe(false);
    ctrl.sync(false, onEscape);
    ctrl.stop();
    expect(ctrl.active).toBe(false);

    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);

    // Non-Escape, prevented, composing, repeat, and modifier-chord Escape events are ignored.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    const prevented = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    prevented.preventDefault();
    document.dispatchEvent(prevented);
    for (const init of [
      { isComposing: true },
      { repeat: true },
      { altKey: true },
      { ctrlKey: true },
      { metaKey: true },
      { shiftKey: true },
    ]) {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", bubbles: true, ...init }),
      );
    }
    expect(onEscape).not.toHaveBeenCalled();

    const plainEscape = new KeyboardEvent("keydown", { key: "Escape", bubbles: true });
    document.dispatchEvent(plainEscape);
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(onEscape).toHaveBeenCalledWith(plainEscape);

    // Updating the handler while active reuses the existing document listener.
    ctrl.sync(true, onEscape2);
    expect(addSpy).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
    expect(onEscape2).toHaveBeenCalledTimes(1);

    // Missing runtime callback or enabled=false detaches cleanly.
    ctrl.sync(true, undefined as unknown as EscapeHandler);
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    ctrl.sync(true, onEscape);
    ctrl.sync(false);
    expect(ctrl.active).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);

    ctrl.sync(true, onEscape);
    host.disconnect();
    expect(ctrl.active).toBe(false);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
  });

  it("avoids leaking listeners while detached, resumes on reconnect, and stays idempotent across lifecycle calls", () => {
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const detachedEl = createElementHost();

    const ctrl = new EscapeController(detachedEl);
    const onEscape1 = vi.fn();
    const onEscape2 = vi.fn();

    // Syncing before connect remembers the handler without leaking a document listener.
    ctrl.sync(true, onEscape1);
    expect(ctrl.active).toBe(false);
    expect(addSpy).not.toHaveBeenCalled();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape1).not.toHaveBeenCalled();

    // Connecting attaches once; repeated hostConnected() is idempotent.
    ctrl.hostConnected();
    ctrl.hostConnected();
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape1).toHaveBeenCalledTimes(1);

    // Disconnecting detaches once; repeated hostDisconnected() is idempotent.
    ctrl.hostDisconnected();
    ctrl.hostDisconnected();
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    // Syncing a new handler while disconnected does not attach until reconnected.
    ctrl.sync(true, onEscape2);
    expect(ctrl.active).toBe(false);
    expect(addSpy).toHaveBeenCalledTimes(1);

    ctrl.hostConnected();
    expect(ctrl.active).toBe(true);
    expect(addSpy).toHaveBeenCalledTimes(2);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape1).toHaveBeenCalledTimes(1);
    expect(onEscape2).toHaveBeenCalledTimes(1);

    // Stopping while disconnected prevents re-attaching on subsequent reconnect.
    ctrl.hostDisconnected();
    ctrl.stop();
    ctrl.hostConnected();
    expect(ctrl.active).toBe(false);
    expect(addSpy).toHaveBeenCalledTimes(2);
  });

  it("targets host.ownerDocument across Shadow DOM and secondary documents and migrates on document adoption", () => {
    const subDoc = document.implementation.createHTMLDocument("sub");
    const wrapper = subDoc.createElement("div");
    subDoc.body.appendChild(wrapper);
    const shadow = wrapper.attachShadow({ mode: "open" });
    const hostEl = createElementHost(subDoc);
    shadow.appendChild(hostEl);

    const innerBtn = subDoc.createElement("button");
    const hostShadow = hostEl.attachShadow({ mode: "open" });
    hostShadow.appendChild(innerBtn);

    const ctrl = new EscapeController(hostEl);
    const onEscape = vi.fn();
    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);

    // Global document Escape does not affect a host owned by subDoc.
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).not.toHaveBeenCalled();

    // Composed Escape bubbling out of Shadow DOM reaches subDoc.
    innerBtn.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, composed: true }),
    );
    expect(onEscape).toHaveBeenCalledTimes(1);

    // Inner Shadow DOM handler calling preventDefault() suppresses EscapeController.
    const innerPrevent = (ev: KeyboardEvent): void => ev.preventDefault();
    innerBtn.addEventListener("keydown", innerPrevent);
    innerBtn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      }),
    );
    expect(onEscape).toHaveBeenCalledTimes(1);
    innerBtn.removeEventListener("keydown", innerPrevent);

    // Adopting the element into the main document migrates the listener off subDoc cleanly.
    document.adoptNode(hostEl);
    document.body.appendChild(hostEl);
    ctrl.sync(true, onEscape);
    subDoc.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(1);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(onEscape).toHaveBeenCalledTimes(2);

    ctrl.stop();
    expect(ctrl.active).toBe(false);
  });

  it("handles SSR / missing global document safely without throwing or leaving stale state", () => {
    const host = new TestHost();
    const ctrl = new EscapeController(host);
    const onEscape = vi.fn();
    const removeSpy = vi.spyOn(document, "removeEventListener");

    // Attaching while document exists, then losing global document, still detaches cleanly.
    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(true);

    vi.stubGlobal("document", undefined);
    ctrl.stop();
    expect(ctrl.active).toBe(false);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    // Syncing and lifecycle hooks with no document are safe no-ops.
    ctrl.sync(true, onEscape);
    expect(ctrl.active).toBe(false);
    ctrl.hostDisconnected();
    ctrl.hostConnected();
    expect(ctrl.active).toBe(false);
    ctrl.stop();
  });
});
