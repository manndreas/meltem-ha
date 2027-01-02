import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import type { ChartPoint } from "../src/cards/climate_chart/climate-chart-logic.ts";
import {
  ChartScrubController,
  type ChartScrubHost,
} from "../src/cards/climate_chart/climate-chart-scrub.ts";
import { assertNonNull, makeRect } from "./helpers/climate_chart.ts";

describe("ChartScrubController", () => {
  const SAMPLE_POINTS: readonly ChartPoint[] = Array.from({ length: 15 }, (_, idx) => ({
    t: 1_000_000 + idx * 1_000,
    v: 20 + idx,
  }));
  const START_MS = 1_000_000;
  const END_MS = 1_014_000;

  function createScrubHarness(opts?: {
    isConnected?: boolean;
    narrow?: boolean;
    ownerDocument?: Document | null;
    withPlot?: boolean;
    withTooltip?: boolean;
    withDock?: boolean;
    shadowRoot?: ParentNode | null;
  }) {
    const controllers: ReactiveController[] = [];
    let connected = opts?.isConnected;
    let narrow = opts?.narrow ?? false;
    let ownerDoc: Document | null | undefined = opts?.ownerDocument;
    const requestUpdate = vi.fn();

    let shadowRoot: ParentNode | null;
    let plotWrap: HTMLDivElement | null = null;
    let tooltip: HTMLDivElement | null = null;
    let scrubDock: HTMLDivElement | null = null;

    if (opts && "shadowRoot" in opts) {
      shadowRoot = opts.shadowRoot ?? null;
    } else {
      const doc = ownerDoc ?? document;
      const root = doc.createElement("div");
      if (opts?.withPlot !== false) {
        plotWrap = doc.createElement("div");
        plotWrap.className = "mc-plot-wrap";
        vi.spyOn(plotWrap, "getBoundingClientRect").mockReturnValue(makeRect(0, 280));
        root.appendChild(plotWrap);
      }
      if (opts?.withTooltip) {
        tooltip = doc.createElement("div");
        tooltip.className = "mc-tooltip";
        tooltip.dataset.hoverX = "50";
        vi.spyOn(tooltip, "getBoundingClientRect").mockReturnValue(makeRect(0, 120));
        (plotWrap ?? root).appendChild(tooltip);
      }
      if (opts?.withDock) {
        scrubDock = doc.createElement("div");
        scrubDock.className = "mc-scrub-dock";
        root.appendChild(scrubDock);
      }
      shadowRoot = root;
    }

    const host: ChartScrubHost & {
      connect: () => void;
      disconnect: () => void;
      update: () => void;
      setNarrow: (val: boolean) => void;
      setOwnerDocument: (doc: Document | null | undefined) => void;
      setShadowRoot: (root: ParentNode | null) => void;
    } = {
      get shadowRoot() {
        return shadowRoot;
      },
      get ownerDocument() {
        return ownerDoc;
      },
      get isConnected() {
        return connected;
      },
      addController(c: ReactiveController) {
        controllers.push(c);
      },
      removeController(c: ReactiveController) {
        const idx = controllers.indexOf(c);
        if (idx >= 0) controllers.splice(idx, 1);
      },
      requestUpdate,
      updateComplete: Promise.resolve(true),
      connect() {
        connected = true;
        for (const c of controllers) c.hostConnected?.();
      },
      disconnect() {
        connected = false;
        for (const c of controllers) c.hostDisconnected?.();
      },
      update() {
        for (const c of controllers) c.hostUpdated?.();
      },
      setNarrow(val: boolean) {
        narrow = val;
      },
      setOwnerDocument(doc: Document | null | undefined) {
        ownerDoc = doc;
      },
      setShadowRoot(root: ParentNode | null) {
        shadowRoot = root;
      },
    };

    const ctrl = new ChartScrubController(host, () => narrow);
    return { host, ctrl, requestUpdate, plotWrap, tooltip, scrubDock };
  }

  function makePointerEvent(
    type: string,
    init: PointerEventInit & {
      currentTarget?: EventTarget | null;
      isTrusted?: boolean;
      target?: EventTarget | null;
      composedPath?: () => EventTarget[];
      omitComposedPath?: boolean;
    } = {},
  ): PointerEvent {
    const ev = new PointerEvent(type, init);
    if ("currentTarget" in init) {
      Object.defineProperty(ev, "currentTarget", { value: init.currentTarget, configurable: true });
    }
    if ("isTrusted" in init) {
      Object.defineProperty(ev, "isTrusted", { value: init.isTrusted, configurable: true });
    }
    if ("target" in init) {
      Object.defineProperty(ev, "target", { value: init.target, configurable: true });
    }
    if (init.omitComposedPath) {
      Object.defineProperty(ev, "composedPath", { value: undefined, configurable: true });
    } else if (init.composedPath) {
      Object.defineProperty(ev, "composedPath", { value: init.composedPath, configurable: true });
    }
    return ev;
  }

  it("tracks primary pointers, manages pointer capture safely, guards invalid geometry, and avoids redundant requestUpdate()", () => {
    const h = createScrubHarness({ withPlot: true });
    const plot = assertNonNull(h.plotWrap, "plotWrap");

    // Mouse hover sets hoverIdx/hoverTimeMs once; same-bucket moves trigger ZERO redundant updates.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 1,
        clientX: 40, // frac = 40/280 -> idx = 2 (t = 1_002_000)
        buttons: 0,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    expect(h.ctrl.hoverTimeMs).toBe(1_002_000);
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);
    expect(h.ctrl.hoverAnnounceLive).toBe(false);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    // Moving 2px within same point does NOT request an update.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 1,
        clientX: 42,
        buttons: 0,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    // Same index with a changed timestamp DOES request an update.
    const shiftedPoints: ChartPoint[] = SAMPLE_POINTS.map((p) => ({ t: p.t + 50, v: p.v }));
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 1,
        clientX: 40,
        buttons: 0,
        currentTarget: plot,
      }),
      shiftedPoints,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    expect(h.ctrl.hoverTimeMs).toBe(1_002_050);
    expect(h.requestUpdate).toHaveBeenCalledTimes(2);

    // Right-click, middle-click, right-drag, and touch move with buttons=0 are ignored.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        button: 2,
        buttons: 2,
        clientX: 200,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        buttons: 2,
        clientX: 200,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        buttons: 0,
        clientX: 200,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    // Pointer capture acquire, reuse on same pointerId, ignore secondary pointer, and release on pointerup.
    let capturedId: number | null = null;
    const setCap = vi.fn((id: number) => {
      capturedId = id;
    });
    const hasCap = vi.fn((id: number) => capturedId === id);
    const relCap = vi.fn((id: number) => {
      if (capturedId === id) capturedId = null;
    });
    Object.defineProperty(plot, "setPointerCapture", { value: setCap, configurable: true });
    Object.defineProperty(plot, "hasPointerCapture", { value: hasCap, configurable: true });
    Object.defineProperty(plot, "releasePointerCapture", { value: relCap, configurable: true });

    // Touch pointerdown waits in pending deadzone (no immediate capture/flash so vertical mobile scroll isn't hijacked).
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 7,
        button: 0,
        buttons: 1,
        clientX: 60, // idx = 3
        clientY: 100,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(setCap).not.toHaveBeenCalled();
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);

    // Vertical touch drag (> 8px, |dy| >= |dx|) yields to native vertical scrolling without capturing or pinning.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 7,
        buttons: 1,
        clientX: 63,
        clientY: 120,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(setCap).not.toHaveBeenCalled();
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch", pointerId: 7 }));
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);

    // Clean touch tap (pointerdown + pointerup within deadzone) pins the tapped point and announces live.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 7,
        button: 0,
        buttons: 1,
        clientX: 60, // idx = 3
        clientY: 100,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch", pointerId: 7 }));
    expect(h.ctrl.hoverIdx).toBe(3);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    expect(h.ctrl.hoverAnnounceLive).toBe(true);

    // Horizontal touch drag (> 8px, |dx| > |dy| * 1.4) acquires pointer capture and scrubs live.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 7,
        button: 0,
        buttons: 1,
        clientX: 60, // idx = 3
        clientY: 100,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 7,
        buttons: 1,
        clientX: 74, // dx=14 > 8, dy=2 -> enters scrubbing
        clientY: 102,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(setCap).toHaveBeenCalledTimes(1);
    expect(setCap).toHaveBeenCalledWith(7);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);

    // Secondary pointer (pointerId: 8) cannot hijack down/move/up/cancel/leave while pointer 7 is active.
    const idxBeforeSecondary = h.ctrl.hoverIdx;
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        pointerId: 8,
        button: 0,
        clientX: 260,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 8,
        buttons: 1,
        clientX: 260,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch", pointerId: 8 }));
    h.ctrl.handlePointerCancel(
      makePointerEvent("pointercancel", { pointerType: "touch", pointerId: 8 }),
    );
    h.ctrl.handlePointerLeave(
      makePointerEvent("pointerleave", { pointerType: "mouse", pointerId: 8 }),
    );
    expect(h.ctrl.hoverIdx).toBe(idxBeforeSecondary);
    expect(relCap).not.toHaveBeenCalled();

    // Trusted non-primary events are ignored across all pointer handlers.
    const nonPrimary = { isTrusted: true, isPrimary: false, pointerId: 7, currentTarget: plot };
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { ...nonPrimary, clientX: 260 }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { ...nonPrimary, buttons: 1, clientX: 260 }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", nonPrimary));
    h.ctrl.handlePointerCancel(makePointerEvent("pointercancel", nonPrimary));
    expect(h.ctrl.hoverIdx).toBe(idxBeforeSecondary);

    // Dragging primary touch pointer to idx 6 stays pinned on pointerup.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "touch",
        pointerId: 7,
        buttons: 1,
        clientX: 120,
        clientY: 102,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(6);
    expect(h.ctrl.hoverAnnounceLive).toBe(false);
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch", pointerId: 7 }));
    expect(relCap).toHaveBeenCalledWith(7);
    expect(h.ctrl.hoverIdx).toBe(6);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);

    // Subsequent mouse pointermove unpins touch mode; mouse drag released outside frees capture on buttons=0 move.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 11,
        button: 0,
        buttons: 1,
        clientX: 140,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);
    expect(setCap).toHaveBeenCalledWith(11);
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        pointerId: 11,
        buttons: 0,
        clientX: 160,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(relCap).toHaveBeenCalledWith(11);
    expect(h.ctrl.hoverIdx).toBe(8);

    // No-arg handlePointerCancel() clears active hover cleanly.
    h.ctrl.handlePointerCancel();
    expect(h.ctrl.hoverIdx).toBeNull();

    // Capture methods throwing DOMException or missing hasPointerCapture/setPointerCapture are handled safely.
    const throwingCap = vi.fn(() => {
      throw new DOMException("Not active", "NotFoundError");
    });
    Object.defineProperty(plot, "setPointerCapture", { value: throwingCap, configurable: true });
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 12,
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(2);
    h.ctrl.clear();

    // Missing hasPointerCapture + throwing releasePointerCapture still cleans up cleanly.
    Object.defineProperty(plot, "setPointerCapture", { value: vi.fn(), configurable: true });
    Object.defineProperty(plot, "hasPointerCapture", { value: undefined, configurable: true });
    Object.defineProperty(plot, "releasePointerCapture", {
      value: throwingCap,
      configurable: true,
    });
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 13,
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(() => h.ctrl.clear()).not.toThrow();

    // Missing setPointerCapture and non-finite pointerId still scrub cleanly.
    Object.defineProperty(plot, "setPointerCapture", { value: undefined, configurable: true });
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "mouse",
        pointerId: 14,
        clientX: 60,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(3);
    h.ctrl.clear();

    const nanIdEv = makePointerEvent("pointerdown", {
      pointerType: "mouse",
      clientX: 80,
      currentTarget: plot,
    });
    Object.defineProperty(nanIdEv, "pointerId", { value: Number.NaN, configurable: true });
    h.ctrl.handlePointerDown(nanIdEv, SAMPLE_POINTS, START_MS, END_MS);
    expect(h.ctrl.hoverIdx).toBe(4);

    // Fallback to shadowRoot .mc-plot-wrap when currentTarget is null; empty anchorPoints clears hover.
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", {
        pointerType: "mouse",
        clientX: 100,
        buttons: 0,
        currentTarget: null,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(5);
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { pointerType: "mouse", clientX: 100, currentTarget: plot }),
      [],
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();

    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { pointerType: "mouse", clientX: 100, currentTarget: plot }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBe(5);
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { pointerType: "mouse", clientX: 100, currentTarget: plot }),
      [],
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();

    // Invalid coordinates/bounds and missing plot element are safe no-ops.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: plot }),
      SAMPLE_POINTS,
      Number.NaN,
      END_MS,
    );
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: plot }),
      SAMPLE_POINTS,
      END_MS,
      START_MS,
    );
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 140, currentTarget: plot }),
      SAMPLE_POINTS,
      -1e308,
      1e308,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { clientX: Number.NaN, currentTarget: plot }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    vi.spyOn(plot, "getBoundingClientRect").mockReturnValue(makeRect(0, 0));
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: plot }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();

    h.host.setShadowRoot(null);
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", { clientX: 40, currentTarget: null }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerMove(
      makePointerEvent("pointermove", { clientX: 40, currentTarget: null }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    expect(h.ctrl.hoverIdx).toBeNull();
    h.host.disconnect();
  });

  it("handles keyboard stepping, IME/modifier guards, Escape propagation, out-of-bounds recovery, and empty series", () => {
    const h = createScrubHarness({ withPlot: true });

    const fireKey = (init: KeyboardEventInit & { defaultPrevented?: boolean }) => {
      const ev = new KeyboardEvent("keydown", { cancelable: true, ...init });
      if (init.defaultPrevented) ev.preventDefault();
      const stopProp = vi.spyOn(ev, "stopPropagation");
      h.ctrl.handlePlotKeydown(ev, SAMPLE_POINTS);
      return { ev, stopProp };
    };

    // Ignored keys: IME composing, already defaultPrevented, Alt/Ctrl/Meta, Shift+Home/End/Escape, unrecognized key.
    for (const init of [
      { key: "ArrowRight", isComposing: true },
      { key: "ArrowRight", altKey: true },
      { key: "ArrowLeft", ctrlKey: true },
      { key: "Home", metaKey: true },
      { key: "Home", shiftKey: true },
      { key: "End", shiftKey: true },
      { key: "ArrowUp" },
      { key: "Escape" }, // nothing hovered -> does not preventDefault or stopPropagation
    ]) {
      const { ev, stopProp } = fireKey(init);
      expect(ev.defaultPrevented).toBe(false);
      expect(stopProp).not.toHaveBeenCalled();
    }
    expect(fireKey({ key: "ArrowRight", defaultPrevented: true }).ev.defaultPrevented).toBe(true);
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(h.requestUpdate).not.toHaveBeenCalled();

    // ArrowLeft from null starts at lastIdx; Shift+ArrowLeft steps by 10; Home at 0 keeps preventDefault without redundant update.
    expect(fireKey({ key: "ArrowLeft" }).ev.defaultPrevented).toBe(true);
    expect(h.ctrl.hoverIdx).toBe(14);
    expect(h.ctrl.hoverAnnounceLive).toBe(true);
    expect(h.requestUpdate).toHaveBeenCalledTimes(1);

    fireKey({ key: "ArrowLeft", shiftKey: true });
    expect(h.ctrl.hoverIdx).toBe(4);
    fireKey({ key: "ArrowRight", shiftKey: true });
    expect(h.ctrl.hoverIdx).toBe(14);
    fireKey({ key: "Home" });
    expect(h.ctrl.hoverIdx).toBe(0);
    const updatesBeforeRepeatHome = h.requestUpdate.mock.calls.length;
    expect(fireKey({ key: "Home" }).ev.defaultPrevented).toBe(true);
    expect(fireKey({ key: "ArrowLeft" }).ev.defaultPrevented).toBe(true);
    expect(h.requestUpdate).toHaveBeenCalledTimes(updatesBeforeRepeatHome);

    // Touch-pinned hover cleared by keyboard navigation so blur dismisses cleanly.
    const plot = assertNonNull(h.plotWrap, "plotWrap");
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch" }));
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    fireKey({ key: "End" });
    expect(h.ctrl.hoverIdx).toBe(14);
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);

    // Shrunk anchorPoints (hoverIdx=14 > new lastIdx=2) normalizes currentIdx so ArrowLeft/ArrowRight land in bounds.
    const shortPts = SAMPLE_POINTS.slice(0, 3);
    h.ctrl.handlePlotKeydown(new KeyboardEvent("keydown", { key: "ArrowLeft" }), shortPts);
    expect(h.ctrl.hoverIdx).toBe(2);

    // Shift+Escape does not dismiss; plain Escape dismisses and stops propagation (even when anchorPoints is empty).
    const shiftEsc = fireKey({ key: "Escape", shiftKey: true });
    expect(shiftEsc.ev.defaultPrevented).toBe(false);
    expect(h.ctrl.hoverIdx).toBe(2);

    const escOnEmpty = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    const escStop = vi.spyOn(escOnEmpty, "stopPropagation");
    h.ctrl.handlePlotKeydown(escOnEmpty, []);
    expect(escOnEmpty.defaultPrevented).toBe(true);
    expect(escStop).toHaveBeenCalledTimes(1);
    expect(h.ctrl.hoverIdx).toBeNull();

    // Non-Escape keydown on empty anchorPoints clears stale hover without calling preventDefault.
    fireKey({ key: "ArrowRight" });
    expect(h.ctrl.hoverIdx).toBe(0);
    const emptyRight = new KeyboardEvent("keydown", { key: "ArrowRight", cancelable: true });
    h.ctrl.handlePlotKeydown(emptyRight, []);
    expect(emptyRight.defaultPrevented).toBe(false);
    expect(h.ctrl.hoverIdx).toBeNull();

    // Clear on blur when keyboard-scrubbing.
    fireKey({ key: "ArrowRight" });
    expect(h.ctrl.hoverIdx).toBe(0);
    h.ctrl.handleBlur();
    expect(h.ctrl.hoverIdx).toBeNull();
    h.host.disconnect();
  });

  it("manages ownerDocument/defaultView listeners, document adoption, tooltip clamping edge cases, hostUpdated cleanup, and SSR safety", () => {
    const subDoc = document.implementation.createHTMLDocument("sub");
    const subAddSpy = vi.spyOn(subDoc, "addEventListener");
    const subRemoveSpy = vi.spyOn(subDoc, "removeEventListener");
    const mainAddSpy = vi.spyOn(document, "addEventListener");
    const winAddSpy = vi.spyOn(window, "addEventListener");
    const winRemoveSpy = vi.spyOn(window, "removeEventListener");

    // Start disconnected -> scrubbing does not attach global listeners until hostConnected().
    const h = createScrubHarness({
      isConnected: false,
      ownerDocument: subDoc,
      withPlot: true,
      withTooltip: true,
      withDock: true,
    });
    const plot = assertNonNull(h.plotWrap, "plotWrap");
    const tip = assertNonNull(h.tooltip, "tooltip");
    const scrubDock = assertNonNull(h.scrubDock, "scrubDock");

    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch" }));
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    expect(subAddSpy).not.toHaveBeenCalled();
    expect(winAddSpy).not.toHaveBeenCalled();

    // Connect attaches outside pointerdown, focusin, and Escape keydown on subDoc (not main document) and resize on window.
    h.host.connect();
    expect(subAddSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(subAddSpy).toHaveBeenCalledWith("focusin", expect.any(Function), true);
    expect(subAddSpy).toHaveBeenCalledWith("keydown", expect.any(Function));
    expect(mainAddSpy).not.toHaveBeenCalled();
    expect(winAddSpy).toHaveBeenCalledWith("resize", expect.any(Function), { passive: true });

    // Trusted non-primary outside pointerdown on subDoc is ignored.
    subDoc.dispatchEvent(
      makePointerEvent("pointerdown", { isTrusted: true, isPrimary: false, bubbles: true }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    // Click inside .mc-scrub-dock (via composedPath) and inside .mc-plot-wrap (via target fallback without composedPath) keep scrub pinned.
    const dockChild = subDoc.createElement("button");
    scrubDock.appendChild(dockChild);
    subDoc.dispatchEvent(
      makePointerEvent("pointerdown", {
        bubbles: true,
        composedPath: () => [dockChild, scrubDock, subDoc.body],
      }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    const plotChild = subDoc.createElement("span");
    plot.appendChild(plotChild);
    const registeredOutside = subAddSpy.mock.calls.find(([type]) => type === "pointerdown")?.[1] as
      | ((ev: PointerEvent) => void)
      | undefined;
    expect(registeredOutside).toBeTypeOf("function");

    // Empty composedPath and omitted composedPath both fall back to target containment safely.
    registeredOutside?.(
      makePointerEvent("pointerdown", {
        composedPath: () => [],
        target: plotChild,
      }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    registeredOutside?.(
      makePointerEvent("pointerdown", {
        omitComposedPath: true,
        target: plotChild,
      }),
    );
    expect(h.ctrl.hoverIdx).toBe(2);

    // Empty composedPath + non-Node target dismisses safely without throwing.
    registeredOutside?.(
      makePointerEvent("pointerdown", {
        composedPath: () => [],
        target: window,
      }),
    );
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(subRemoveSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(subRemoveSpy).toHaveBeenCalledWith("focusin", expect.any(Function), true);
    expect(subRemoveSpy).toHaveBeenCalledWith("keydown", expect.any(Function));
    expect(winRemoveSpy).toHaveBeenCalledWith("resize", expect.any(Function));

    // Real outside pointerdown dispatched on subDoc.body dismisses touch-pinned scrub.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch" }));
    expect(h.ctrl.hoverIdx).toBe(2);
    subDoc.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(h.ctrl.hoverIdx).toBeNull();

    // Adopting into main document migrates outside pointerdown, focusin, Escape keydown, and resize cleanly.
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch" }));
    const fakeWin = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    } as unknown as Window;
    const altDoc = {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      defaultView: fakeWin,
    } as unknown as Document;
    h.host.setOwnerDocument(altDoc);
    h.host.connect();
    expect(subRemoveSpy.mock.calls.filter(([type]) => type === "pointerdown")).toHaveLength(3);
    expect(subRemoveSpy.mock.calls.filter(([type]) => type === "focusin")).toHaveLength(3);
    expect(subRemoveSpy.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(3);
    expect(altDoc.addEventListener).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(altDoc.addEventListener).toHaveBeenCalledWith("focusin", expect.any(Function), true);
    expect(altDoc.addEventListener).toHaveBeenCalledWith("keydown", expect.any(Function));
    expect(fakeWin.addEventListener).toHaveBeenCalledWith("resize", expect.any(Function), {
      passive: true,
    });
    h.host.setOwnerDocument(document);
    h.host.connect();
    expect(altDoc.removeEventListener).toHaveBeenCalledWith(
      "pointerdown",
      expect.any(Function),
      true,
    );
    expect(altDoc.removeEventListener).toHaveBeenCalledWith("focusin", expect.any(Function), true);
    expect(altDoc.removeEventListener).toHaveBeenCalledWith("keydown", expect.any(Function));
    expect(fakeWin.removeEventListener).toHaveBeenCalledWith("resize", expect.any(Function));

    // Window resize skips tooltip sync when narrow and clamps accurately when wide.
    h.host.setNarrow(true);
    tip.style.left = "";
    tip.style.right = "";
    window.dispatchEvent(new Event("resize"));
    expect(tip.style.left).toBe("");
    h.host.update();
    expect(tip.style.left).toBe("");

    h.host.setNarrow(false);
    // Empty, missing, and NaN data-hover-x plus non-positive/NaN widths are guarded safely.
    tip.dataset.hoverX = "   ";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("");
    delete tip.dataset.hoverX;
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("");
    tip.dataset.hoverX = "not-a-number";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("");

    tip.dataset.hoverX = "120"; // clamps to 100% -> places gap (10px) from right edge
    vi.spyOn(plot, "getBoundingClientRect").mockReturnValue(makeRect(0, 260.6));
    vi.spyOn(tip, "getBoundingClientRect").mockReturnValue(makeRect(0, 210));
    window.dispatchEvent(new Event("resize"));
    expect(tip.style.right).toBe("10px");
    expect(tip.style.left).toBe("auto");

    // Fractional width rounding never overflows maxOffset; ultra-tight plot clamps to 0px.
    tip.dataset.hoverX = "42";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("46px");

    vi.spyOn(plot, "getBoundingClientRect").mockReturnValue(makeRect(0, 212));
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("0px");

    vi.spyOn(tip, "getBoundingClientRect").mockReturnValue(makeRect(0, 0));
    tip.style.left = "77px";
    h.ctrl.syncTooltipPosition();
    expect(tip.style.left).toBe("77px");

    // hostUpdated() clears stale hover + global listeners when .mc-plot-wrap unmounts (e.g. empty series/error).
    plot.remove();
    h.requestUpdate.mockClear();
    h.host.update();
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(h.requestUpdate).not.toHaveBeenCalled();

    // hostUpdated() with null shadowRoot or idle hover does not throw; outside pointerdown with null shadowRoot clears cleanly.
    h.host.update();
    h.host.setShadowRoot(null);
    h.ctrl.handlePointerDown(
      makePointerEvent("pointerdown", {
        pointerType: "touch",
        clientX: 40,
        currentTarget: plot,
      }),
      SAMPLE_POINTS,
      START_MS,
      END_MS,
    );
    h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch" }));
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    expect(h.ctrl.hoverIdx).toBeNull();

    h.ctrl.handlePlotKeydown(new KeyboardEvent("keydown", { key: "Home" }), SAMPLE_POINTS);
    h.host.update();
    expect(h.ctrl.hoverIdx).toBe(0);
    h.ctrl.syncTooltipPosition();
    h.host.disconnect();

    // Missing global document & window (SSR) never throws during attach/detach (setup.ts restores globals).
    const ssr = createScrubHarness({
      ownerDocument: undefined,
      shadowRoot: null,
    });
    vi.stubGlobal("document", undefined);
    vi.stubGlobal("window", undefined);
    ssr.ctrl.handlePlotKeydown(new KeyboardEvent("keydown", { key: "Home" }), SAMPLE_POINTS);
    expect(ssr.ctrl.hoverIdx).toBe(0);
    ssr.host.disconnect();
    expect(ssr.ctrl.hoverIdx).toBeNull();
  });

  it("dismisses touch-pinned dock on Escape (restoring plot focus from dock) and on outside focusin", () => {
    const h = createScrubHarness({ withPlot: true, withDock: true, narrow: true });
    const plot = assertNonNull(h.plotWrap, "plotWrap");
    const dock = assertNonNull(h.scrubDock, "scrubDock");
    const dismissBtn = document.createElement("button");
    dismissBtn.className = "mc-scrub-dismiss";
    dock.appendChild(dismissBtn);
    const outsideBtn = document.createElement("button");
    document.body.appendChild(outsideBtn);
    const plotFocusSpy = vi.spyOn(plot, "focus");

    const pinTouch = () => {
      h.ctrl.handlePointerDown(
        makePointerEvent("pointerdown", {
          pointerType: "touch",
          clientX: 40,
          currentTarget: plot,
        }),
        SAMPLE_POINTS,
        START_MS,
        END_MS,
      );
      h.ctrl.handlePointerUp(makePointerEvent("pointerup", { pointerType: "touch" }));
      expect(h.ctrl.hoverPinnedByTouch).toBe(true);
    };

    // Focus moving into .mc-scrub-dock or .mc-plot-wrap keeps the pinned dock open.
    pinTouch();
    const dockFocusEv = new FocusEvent("focusin", { bubbles: true, composed: true });
    Object.defineProperty(dockFocusEv, "composedPath", {
      value: () => [dismissBtn, dock, document.body],
    });
    document.dispatchEvent(dockFocusEv);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);

    const plotFocusEv = new FocusEvent("focusin", { bubbles: true, composed: true });
    Object.defineProperty(plotFocusEv, "composedPath", {
      value: () => [plot, document.body],
    });
    document.dispatchEvent(plotFocusEv);
    expect(h.ctrl.hoverPinnedByTouch).toBe(true);

    // Pressing Escape while focus is inside .mc-scrub-dock dismisses the dock and returns focus to .mc-plot-wrap.
    const escInDock = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(escInDock, "composedPath", {
      value: () => [dismissBtn, dock, document.body],
    });
    const stopInDock = vi.spyOn(escInDock, "stopPropagation");
    document.dispatchEvent(escInDock);
    expect(escInDock.defaultPrevented).toBe(true);
    expect(stopInDock).toHaveBeenCalledTimes(1);
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(plotFocusSpy).toHaveBeenCalledTimes(1);

    // Pressing Escape while focus is outside the dock dismisses without stealing focus to .mc-plot-wrap.
    pinTouch();
    plotFocusSpy.mockClear();
    const escOutside = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    Object.defineProperty(escOutside, "composedPath", {
      value: () => [outsideBtn, document.body],
    });
    document.dispatchEvent(escOutside);
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(plotFocusSpy).not.toHaveBeenCalled();

    // focusin outside .mc-scrub-dock / .mc-plot-wrap (e.g. reverse-tabbing to toolbar) auto-dismisses the pinned dock.
    pinTouch();
    outsideBtn.dispatchEvent(new FocusEvent("focusin", { bubbles: true, composed: true }));
    expect(h.ctrl.hoverIdx).toBeNull();
    expect(h.ctrl.hoverPinnedByTouch).toBe(false);

    outsideBtn.remove();
    h.host.disconnect();
  });
});
