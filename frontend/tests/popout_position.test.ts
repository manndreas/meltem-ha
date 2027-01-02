import type { ReactiveController } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  clampPopoutToBounds,
  PopoutPositionController,
  type PopoutPositionHost,
} from "../src/cards/popout_position.ts";

function setViewportSize(width: number, height: number): () => void {
  const origW = Object.getOwnPropertyDescriptor(window, "innerWidth");
  const origH = Object.getOwnPropertyDescriptor(window, "innerHeight");
  Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
  Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
  return () => {
    if (origW) Object.defineProperty(window, "innerWidth", origW);
    if (origH) Object.defineProperty(window, "innerHeight", origH);
  };
}

function setVisualViewport(vv: Partial<VisualViewport> | undefined): () => void {
  const orig = Object.getOwnPropertyDescriptor(window, "visualViewport");
  Object.defineProperty(window, "visualViewport", {
    value: vv,
    configurable: true,
    writable: true,
  });
  return () => {
    if (orig) {
      Object.defineProperty(window, "visualViewport", orig);
    } else {
      Reflect.deleteProperty(window, "visualViewport");
    }
  };
}

class StubPopoutHost {
  public isConnected: boolean;
  public ownerDocument: Document | null;
  public shadowRoot: ShadowRoot | null;
  private readonly _controllers: ReactiveController[] = [];

  constructor(opts?: {
    isConnected?: boolean;
    ownerDocument?: Document | null;
    shadowRoot?: ShadowRoot | null;
  }) {
    this.isConnected = opts?.isConnected ?? true;
    this.ownerDocument = opts && "ownerDocument" in opts ? (opts.ownerDocument ?? null) : document;
    this.shadowRoot = opts && "shadowRoot" in opts ? (opts.shadowRoot ?? null) : null;
  }

  addController(controller: ReactiveController): void {
    this._controllers.push(controller);
  }

  removeController(controller: ReactiveController): void {
    const idx = this._controllers.indexOf(controller);
    if (idx !== -1) this._controllers.splice(idx, 1);
  }

  requestUpdate(): void {}

  get updateComplete(): Promise<boolean> {
    return Promise.resolve(true);
  }

  getBoundingClientRect(): DOMRect {
    return new DOMRect(0, 0, 600, 400);
  }

  connect(): void {
    this.isConnected = true;
    for (const c of this._controllers) c.hostConnected?.();
  }

  disconnect(): void {
    this.isConnected = false;
    for (const c of this._controllers) c.hostDisconnected?.();
  }

  asHost(): PopoutPositionHost {
    return this as unknown as PopoutPositionHost;
  }
}

describe("clampPopoutToBounds", () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it("resets styles and no-ops when panel is disconnected or window is unavailable", () => {
    const panel = document.createElement("div");
    panel.style.position = "absolute";
    panel.setAttribute("data-popout-shifted", "");
    panel.dataset.popoutPlacement = "above";
    panel.style.setProperty("--mv-popout-shift-x", "12px");

    const disconnectedRes = clampPopoutToBounds(panel, null);
    expect(disconnectedRes).toEqual({ applied: false, shiftX: 0, placement: null });
    expect(panel.hasAttribute("data-popout-shifted")).toBe(false);
    expect(panel.hasAttribute("data-popout-placement")).toBe(false);
    expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("");

    // Missing window branch (SSR / detached ownerDocument without global window).
    const fakePanel = {
      isConnected: true,
      ownerDocument: null,
      removeAttribute: vi.fn(),
      style: { removeProperty: vi.fn() },
    } as unknown as HTMLElement;
    vi.stubGlobal("window", undefined);
    try {
      const noWinRes = clampPopoutToBounds(fakePanel, null);
      expect(noWinRes).toEqual({ applied: false, shiftX: 0, placement: null });
      expect(fakePanel.removeAttribute).toHaveBeenCalledWith("data-popout-shifted");
      expect(fakePanel.removeAttribute).toHaveBeenCalledWith("data-popout-placement");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("supports position: fixed and resolves anchor via offsetParent, parentElement, or null", () => {
    cleanups.push(setViewportSize(800, 600));
    cleanups.push(setVisualViewport(undefined));

    const card = document.createElement("div");
    const parent = document.createElement("div");
    const offsetParent = document.createElement("div");
    const panel = document.createElement("div");
    panel.style.position = "fixed";
    parent.appendChild(panel);
    card.appendChild(parent);
    document.body.appendChild(card);

    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(new DOMRect(10, 50, 500, 400));
    vi.spyOn(offsetParent, "getBoundingClientRect").mockReturnValue(new DOMRect(40, 480, 100, 40));
    vi.spyOn(parent, "getBoundingClientRect").mockReturnValue(new DOMRect(40, 120, 100, 40));
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(300, 528, 300, 200));
    Object.defineProperty(panel, "offsetHeight", { value: 0, configurable: true });
    Object.defineProperty(panel, "offsetParent", { value: offsetParent, configurable: true });

    // Default preferredPlacement ("below") flips to "above" because spaceBelow < panelHeight && spaceBelow < spaceAbove.
    // Also panel overflows right (600 > 502) so shiftX is negative.
    const res1 = clampPopoutToBounds(panel, card);
    expect(res1.applied).toBe(true);
    expect(res1.placement).toBe("above");
    expect(res1.shiftX).toBe(-98);
    expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("-98px");

    // When offsetParent is null, falls back to parentElement and stays "below" when spaceBelow >= panelHeight.
    Object.defineProperty(panel, "offsetParent", { value: null, configurable: true });
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 168, 200, 150));
    const res2 = clampPopoutToBounds(panel, card, {
      viewportMargin: 10,
      cardInset: 10,
      topClearance: 70,
      gap: 6,
    });
    expect(res2).toEqual({ applied: true, shiftX: 0, placement: "below" });
    expect(panel.hasAttribute("data-popout-shifted")).toBe(false);

    // When neither offsetParent nor parentElement exists, keeps preferred placement.
    Object.defineProperty(panel, "parentElement", { value: null, configurable: true });
    const res3 = clampPopoutToBounds(panel, null, { preferredPlacement: "above" });
    expect(res3).toEqual({ applied: true, shiftX: 0, placement: "above" });
  });

  it("handles all vertical placement tie-breakers for above and below", () => {
    cleanups.push(setViewportSize(600, 500));
    cleanups.push(
      setVisualViewport({
        offsetLeft: 10,
        offsetTop: 20,
        width: 580,
        height: 460,
      }),
    );

    const anchor = document.createElement("div");
    const panel = document.createElement("div");
    panel.style.position = "absolute";
    anchor.appendChild(panel);
    document.body.appendChild(anchor);

    // vpTop = 20 + 64 = 84, vpBottom = 20 + 460 - 8 = 472.
    // Case 1: preferred "above" with enough headroom (spaceAbove >= panelHeight).
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 350, 80, 30));
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 150, 200, 180));
    Object.defineProperty(panel, "offsetHeight", { value: 180, configurable: true });
    expect(
      clampPopoutToBounds(panel, null, { preferredPlacement: "above", anchor }).placement,
    ).toBe("above");

    // Case 2: preferred "above", panel taller than both sides, but spaceAbove >= spaceBelow -> stays "above".
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 300, 80, 30));
    Object.defineProperty(panel, "offsetHeight", { value: 400, configurable: true });
    expect(
      clampPopoutToBounds(panel, null, { preferredPlacement: "above", anchor }).placement,
    ).toBe("above");

    // Case 3: preferred "below", panel taller than both sides, but spaceBelow >= spaceAbove -> stays "below".
    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 200, 80, 30));
    expect(
      clampPopoutToBounds(panel, null, { preferredPlacement: "below", anchor }).placement,
    ).toBe("below");
  });

  it("handles zero-size panels, zero-width or off-screen containers, sub-pixel shifts, and oversized panels", () => {
    cleanups.push(setViewportSize(500, 700));
    cleanups.push(setVisualViewport(undefined));

    const card = document.createElement("div");
    const panel = document.createElement("div");
    panel.style.position = "absolute";
    card.appendChild(panel);
    document.body.appendChild(card);

    // Zero-size panel returns early without shifting.
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 0, 0));
    expect(clampPopoutToBounds(panel, card)).toEqual({
      applied: true,
      shiftX: 0,
      placement: "below",
    });

    // Zero-width container ignores card bounds; sub-pixel overflow (< 0.5px) rounds to 0.
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 0, 300));
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(7.7, 100, 200, 100));
    expect(clampPopoutToBounds(panel, card).shiftX).toBe(0);
    expect(panel.hasAttribute("data-popout-shifted")).toBe(false);

    // Off-screen container (mergedRight < mergedLeft) falls back to viewport bounds.
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(new DOMRect(900, 0, 300, 300));
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(350, 100, 200, 100));
    // vpRight = 492, panel.right = 550 -> shiftX = -58.
    expect(clampPopoutToBounds(panel, card).shiftX).toBe(-58);

    // Oversized panel wider than container shifts right edge in, then re-clamps left edge to boundLeft.
    vi.spyOn(card, "getBoundingClientRect").mockReturnValue(new DOMRect(100, 0, 200, 300));
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(150, 100, 260, 100));
    // effectiveInset = 0, boundLeft = 100, boundRight = 300.
    // panel right 410 > 300 -> shiftX = -110; panel left + shiftX = 40 < 100 -> shiftX += 60 -> -50.
    expect(clampPopoutToBounds(panel, card).shiftX).toBe(-50);
  });

  it("falls back to global window when panel.ownerDocument is null", () => {
    cleanups.push(setViewportSize(600, 600));
    const panel = document.createElement("div");
    panel.style.position = "absolute";
    document.body.appendChild(panel);
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(50, 100, 100, 100));
    Object.defineProperty(panel, "ownerDocument", { value: null, configurable: true });

    const res = clampPopoutToBounds(panel, null);
    expect(res.applied).toBe(true);
    expect(res.shiftX).toBe(0);
  });
});

describe("PopoutPositionController", () => {
  const cleanups: Array<() => void> = [];

  afterEach(() => {
    while (cleanups.length > 0) {
      cleanups.pop()?.();
    }
  });

  it("attaches window & visualViewport listeners, coalesces RAF repositioning, and cancels pending RAF on stop", () => {
    cleanups.push(setViewportSize(600, 600));

    const vvListeners = new Map<string, Set<EventListener>>();
    const mockVv = {
      offsetLeft: 0,
      offsetTop: 0,
      width: 600,
      height: 600,
      addEventListener: vi.fn((type: string, cb: EventListener) => {
        const set = vvListeners.get(type) ?? new Set();
        set.add(cb);
        vvListeners.set(type, set);
      }),
      removeEventListener: vi.fn((type: string, cb: EventListener) => {
        vvListeners.get(type)?.delete(cb);
      }),
    };
    cleanups.push(setVisualViewport(mockVv as unknown as VisualViewport));

    let nextRafId = 1;
    const rafQueue = new Map<number, FrameRequestCallback>();
    const rafSpy = vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      const id = nextRafId++;
      rafQueue.set(id, cb);
      return id;
    });
    const cancelSpy = vi.spyOn(window, "cancelAnimationFrame").mockImplementation((id) => {
      rafQueue.delete(id);
    });

    const haCard = document.createElement("ha-card");
    const panel = document.createElement("div");
    panel.style.position = "absolute";
    haCard.appendChild(panel);
    document.body.appendChild(haCard);

    vi.spyOn(haCard, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 500, 400));
    const panelRectSpy = vi
      .spyOn(panel, "getBoundingClientRect")
      .mockReturnValue(new DOMRect(350, 100, 200, 100));

    const fakeShadowRoot = {
      querySelector: vi.fn((sel: string) => (sel === "ha-card" ? haCard : null)),
    } as unknown as ShadowRoot;

    const host = new StubPopoutHost({ isConnected: true, shadowRoot: fakeShadowRoot });
    const ctrl = new PopoutPositionController(host.asHost());
    expect(ctrl.active).toBe(false);

    // Include a null panel target to verify null targets are skipped.
    const getTargets = vi.fn(() => [
      { panel: null },
      { panel, preferredPlacement: "below" as const },
    ]);

    ctrl.sync(true, getTargets);
    expect(ctrl.active).toBe(true);
    expect(getTargets).toHaveBeenCalledTimes(1);
    expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("-58px");
    expect(mockVv.addEventListener).toHaveBeenCalledWith("resize", expect.any(Function), {
      passive: true,
    });
    expect(mockVv.addEventListener).toHaveBeenCalledWith("scroll", expect.any(Function), {
      passive: true,
    });

    // Re-syncing while already attached to the same window reuses listeners and repositions synchronously.
    ctrl.sync(true, getTargets);
    expect(mockVv.addEventListener).toHaveBeenCalledTimes(2);
    expect(getTargets).toHaveBeenCalledTimes(2);

    // Trigger multiple resize/scroll events before RAF fires -> coalesced into a single RAF call.
    window.dispatchEvent(new Event("resize"));
    window.dispatchEvent(new Event("scroll"));
    for (const cb of vvListeners.get("resize") ?? []) cb(new Event("resize"));
    expect(rafSpy).toHaveBeenCalledTimes(1);

    // Flush the RAF callback and observe updated clamping.
    panelRectSpy.mockReturnValue(new DOMRect(400, 100, 200, 100));
    const [firstId, firstCb] = [...rafQueue.entries()][0];
    rafQueue.delete(firstId);
    firstCb(16);
    expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("-108px");

    // Schedule another RAF and call sync(false) before it fires -> cancels pending RAF and detaches.
    window.dispatchEvent(new Event("resize"));
    expect(rafQueue.size).toBe(1);
    ctrl.sync(false);
    expect(cancelSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.active).toBe(false);
    expect(mockVv.removeEventListener).toHaveBeenCalledTimes(2);
  });

  it("handles disconnect/reconnect lifecycle, host fallback container, and missing requestAnimationFrame", () => {
    cleanups.push(setViewportSize(600, 600));
    cleanups.push(setVisualViewport(undefined));

    const panel = document.createElement("div");
    panel.style.position = "absolute";
    document.body.appendChild(panel);
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(450, 100, 200, 100));

    // Start disconnected with no shadowRoot (container falls back to host).
    const host = new StubPopoutHost({ isConnected: false, shadowRoot: null });
    const ctrl = new PopoutPositionController(host.asHost());

    const getTargets = vi.fn(() => [{ panel }]);
    ctrl.sync(true, getTargets);
    expect(ctrl.active).toBe(false);
    expect(getTargets).not.toHaveBeenCalled();

    // Connecting activates listeners and positions synchronously.
    host.connect();
    expect(ctrl.active).toBe(true);
    expect(getTargets).toHaveBeenCalledTimes(1);
    expect(panel.style.getPropertyValue("--mv-popout-shift-x")).toBe("-58px");

    // Disconnecting detaches cleanly.
    host.disconnect();
    expect(ctrl.active).toBe(false);

    // Connecting when stopped (no targets) stays inactive.
    ctrl.stop();
    host.connect();
    expect(ctrl.active).toBe(false);

    // Mock window without requestAnimationFrame exercises synchronous fallback in _schedulePosition,
    // and switching windows exercises detach + re-attach.
    const captured: { resize: (() => void) | null } = { resize: null };
    const fakeWin = {
      addEventListener: vi.fn((type: string, cb: () => void) => {
        if (type === "resize") captured.resize = cb;
      }),
      removeEventListener: vi.fn(),
      visualViewport: null,
    } as unknown as Window;

    host.ownerDocument = { defaultView: fakeWin } as unknown as Document;
    ctrl.sync(true, getTargets);
    expect(ctrl.active).toBe(true);
    const callsBefore = getTargets.mock.calls.length;
    captured.resize?.();
    expect(getTargets.mock.calls.length).toBe(callsBefore + 1);

    // Calling captured resize listener after stop() is a no-op.
    ctrl.stop();
    captured.resize?.();
    expect(getTargets.mock.calls.length).toBe(callsBefore + 1);

    // When neither ownerDocument.defaultView nor global window is available, stays inactive.
    host.ownerDocument = null;
    vi.stubGlobal("window", undefined);
    try {
      ctrl.sync(true, getTargets);
      expect(ctrl.active).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("promotes topLayer menus via popover API, flips above when below space is tight, clamps max-height, and listens to ancestor ShadowRoot scroll", () => {
    cleanups.push(setViewportSize(360, 800));
    cleanups.push(setVisualViewport(undefined));

    const outerHost = document.createElement("div");
    const outerShadow = outerHost.attachShadow({ mode: "open" });
    const cardHost = document.createElement("div");
    const cardShadow = cardHost.attachShadow({ mode: "open" });
    const anchor = document.createElement("button");
    const panel = document.createElement("div");
    panel.className = "mv-menu-panel is-align-start";
    cardShadow.append(anchor, panel);
    outerShadow.appendChild(cardHost);
    document.body.appendChild(outerHost);

    let popoverOpen = false;
    const showPopover = vi.fn(() => {
      popoverOpen = true;
    });
    const hidePopover = vi.fn(() => {
      popoverOpen = false;
    });
    Object.defineProperty(panel, "showPopover", { value: showPopover, configurable: true });
    Object.defineProperty(panel, "hidePopover", { value: hidePopover, configurable: true });
    const nativeMatches = panel.matches.bind(panel);
    vi.spyOn(panel, "matches").mockImplementation((sel: string) =>
      sel === ":popover-open" ? popoverOpen : nativeMatches(sel),
    );

    vi.spyOn(anchor, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 720, 180, 36));
    vi.spyOn(panel, "getBoundingClientRect").mockReturnValue(new DOMRect(20, 0, 260, 560));
    Object.defineProperty(panel, "scrollHeight", { value: 560, configurable: true });
    Object.defineProperty(panel, "offsetHeight", { value: 560, configurable: true });

    const shadowAddSpy = vi.spyOn(outerShadow, "addEventListener");
    const shadowRemoveSpy = vi.spyOn(outerShadow, "removeEventListener");

    const host = Object.assign(cardHost, {
      addController() {},
      removeController() {},
      requestUpdate() {},
      updateComplete: Promise.resolve(true),
    }) as unknown as PopoutPositionHost;

    const ctrl = new PopoutPositionController(host);
    ctrl.sync(true, () => [
      {
        panel,
        anchor,
        preferredPlacement: "below",
        topLayer: true,
        align: "start",
        minWidth: 248,
        maxHeight: 420,
      },
    ]);

    expect(showPopover).toHaveBeenCalledTimes(1);
    expect(panel.getAttribute("popover")).toBe("manual");
    expect(panel.dataset.popoutPlacement).toBe("above");
    expect(panel.style.position).toBe("fixed");
    const topPx = Number.parseFloat(panel.style.top);
    const maxHeightPx = Number.parseFloat(panel.style.maxHeight);
    const leftPx = Number.parseFloat(panel.style.left);
    expect(topPx).toBeGreaterThanOrEqual(12);
    expect(maxHeightPx).toBeLessThanOrEqual(420);
    expect(topPx + maxHeightPx).toBeLessThanOrEqual(800);
    expect(leftPx).toBeGreaterThanOrEqual(8);
    expect(shadowAddSpy).toHaveBeenCalledWith("scroll", expect.any(Function), {
      passive: true,
      capture: true,
    });

    ctrl.stop();
    expect(hidePopover).toHaveBeenCalledTimes(1);
    expect(shadowRemoveSpy).toHaveBeenCalledWith("scroll", expect.any(Function), {
      capture: true,
    });
    outerHost.remove();
  });
});
