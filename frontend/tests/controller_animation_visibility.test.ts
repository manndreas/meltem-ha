import { describe, expect, it, vi } from "vitest";

import {
  AnimationVisibilityController,
  type AnimationVisibilityHost,
} from "../src/controllers/animation_visibility.ts";
import { createElementHost, setDocumentVisibility } from "./helpers/controllers.ts";

interface MockIntersectionObserverHarness {
  readonly observed: Element[];
  readonly options: ReadonlyArray<IntersectionObserverInit | undefined>;
  readonly observerCount: () => number;
  readonly disconnectCount: () => number;
  readonly emit: (
    observerIndex: number,
    entries: ReadonlyArray<{ readonly isIntersecting: boolean }>,
  ) => void;
}

function installMockIntersectionObserver(): MockIntersectionObserverHarness {
  const instances: Array<{
    observer: IntersectionObserver;
    cb: IntersectionObserverCallback;
  }> = [];
  const observed: Element[] = [];
  const options: Array<IntersectionObserverInit | undefined> = [];
  let disconnects = 0;

  class MockIntersectionObserver implements IntersectionObserver {
    readonly root = null;
    readonly rootMargin = "";
    readonly scrollMargin = "";
    readonly thresholds = [0];
    constructor(cb: IntersectionObserverCallback, init?: IntersectionObserverInit) {
      instances.push({ observer: this, cb });
      options.push(init);
    }
    observe(target: Element): void {
      observed.push(target);
    }
    unobserve(): void {}
    disconnect(): void {
      disconnects += 1;
    }
    takeRecords(): IntersectionObserverEntry[] {
      return [];
    }
  }

  vi.stubGlobal("IntersectionObserver", MockIntersectionObserver);

  return {
    observed,
    options,
    observerCount: () => instances.length,
    disconnectCount: () => disconnects,
    emit: (observerIndex, entries) => {
      const entry = instances[observerIndex];
      expect(entry).toBeDefined();
      entry.cb(entries as unknown as IntersectionObserverEntry[], entry.observer);
    },
  };
}

describe("AnimationVisibilityController", () => {
  it("falls back to unpaused when IntersectionObserver is unavailable while still tracking visibilitychange", () => {
    const host = createElementHost();
    const ctrl = new AnimationVisibilityController(host);
    expect(host.controllers).toEqual([ctrl]);
    expect(ctrl.paused).toBe(false);

    ctrl.hostConnected();
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(0);

    // Hidden document pauses via document.hidden and visibilityState === "hidden".
    setDocumentVisibility(document, true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Deduplicated hidden event does not request another update.
    setDocumentVisibility(document, false, "hidden");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Returning visible unpauses and requests a single update.
    setDocumentVisibility(document, false, "visible");
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(2);

    ctrl.hostDisconnected();
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(2);
  });

  it("combines IntersectionObserver and document visibility, deduplicates updates, and ignores stale observers", () => {
    const io = installMockIntersectionObserver();
    const addSpy = vi.spyOn(document, "addEventListener");
    const removeSpy = vi.spyOn(document, "removeEventListener");
    const host = createElementHost();
    const ctrl = new AnimationVisibilityController(host);

    // Idempotent hostConnected() attaches observer and visibility listener once.
    ctrl.hostConnected();
    ctrl.hostConnected();
    expect(io.observerCount()).toBe(1);
    expect(io.observed).toEqual([host]);
    expect(io.options).toEqual([{ threshold: 0 }]);
    expect(addSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(0);

    // Empty entry batches are no-ops; batched entries follow the latest entry.
    io.emit(0, []);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(0);

    io.emit(0, [{ isIntersecting: true }, { isIntersecting: false }]);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Repeated off-screen or hiding the tab while already off-screen does not trigger redundant updates.
    io.emit(0, [{ isIntersecting: false }]);
    setDocumentVisibility(document, true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Becoming visible while still off-screen stays paused without requesting an update.
    setDocumentVisibility(document, false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(1);

    // Scrolling back on-screen while visible unpauses with a single update.
    io.emit(0, [{ isIntersecting: true }]);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(2);

    // Moving off-screen, then disconnecting resets paused -> false cleanly (idempotent disconnect).
    io.emit(0, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(3);

    ctrl.hostDisconnected();
    ctrl.hostDisconnected();
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(4);
    expect(io.disconnectCount()).toBe(1);
    expect(removeSpy).toHaveBeenCalledTimes(1);

    // Stale observer callback after disconnect is ignored.
    io.emit(0, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(4);

    // Reconnecting while document is already hidden pauses immediately and ignores previous observer.
    setDocumentVisibility(document, true);
    ctrl.hostConnected();
    expect(io.observerCount()).toBe(2);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(5);

    io.emit(0, [{ isIntersecting: true }]);
    setDocumentVisibility(document, false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);
    expect(host.updates).toBe(6);

    io.emit(0, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(false);
    io.emit(1, [{ isIntersecting: false }]);
    expect(ctrl.paused).toBe(true);
    expect(host.updates).toBe(7);

    ctrl.hostDisconnected();
  });

  it("targets host.ownerDocument across secondary documents, migrates on adoption, and handles missing document safely", () => {
    const subDoc = document.implementation.createHTMLDocument("sub");
    const hostEl = createElementHost(subDoc);
    subDoc.body.appendChild(hostEl);
    setDocumentVisibility(subDoc, true);

    const ctrl = new AnimationVisibilityController(hostEl);
    ctrl.hostConnected();
    expect(ctrl.paused).toBe(true);
    expect(hostEl.updates).toBe(1);

    // Global document visibility events do not affect a host owned by subDoc.
    setDocumentVisibility(document, false);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);

    // Unhiding subDoc resumes the controller.
    setDocumentVisibility(subDoc, false);
    subDoc.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);
    expect(hostEl.updates).toBe(2);

    // Adopting into main document migrates the visibility listener on reconnect.
    document.adoptNode(hostEl);
    document.body.appendChild(hostEl);
    ctrl.hostConnected();

    setDocumentVisibility(subDoc, true);
    subDoc.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(false);

    setDocumentVisibility(document, true);
    document.dispatchEvent(new Event("visibilitychange"));
    expect(ctrl.paused).toBe(true);
    expect(hostEl.updates).toBe(3);

    // Host with null ownerDocument falls back to global document while available.
    const fallbackDocHost = {
      ownerDocument: null,
      addController() {},
      removeController() {},
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    } as unknown as AnimationVisibilityHost;
    setDocumentVisibility(document, true);
    const fallbackCtrl = new AnimationVisibilityController(fallbackDocHost);
    fallbackCtrl.hostConnected();
    expect(fallbackCtrl.paused).toBe(true);
    fallbackCtrl.hostDisconnected();
    expect(fallbackCtrl.paused).toBe(false);

    // Losing global document before disconnect still removes the original listener cleanly.
    const removeSpy = vi.spyOn(document, "removeEventListener");
    vi.stubGlobal("document", undefined);
    ctrl.hostDisconnected();
    expect(removeSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.paused).toBe(false);

    // SSR host with null ownerDocument and undefined global document connects and disconnects safely.
    const ssrHost = {
      ownerDocument: null,
      addController() {},
      removeController() {},
      requestUpdate: vi.fn(),
      updateComplete: Promise.resolve(true),
    } as unknown as AnimationVisibilityHost;
    const ssrCtrl = new AnimationVisibilityController(ssrHost);
    ssrCtrl.hostConnected();
    expect(ssrCtrl.paused).toBe(false);
    ssrCtrl.hostDisconnected();
    expect(ssrCtrl.paused).toBe(false);
  });
});
