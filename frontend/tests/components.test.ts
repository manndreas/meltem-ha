import { html, nothing, render } from "lit";
import { describe, expect, it, vi } from "vitest";

import "../src/components/airflow_slider.ts";
import "../src/components/tooltip.ts";
import {
  alertSeverityIcon,
  type ChipToneOption,
  chipToneClass,
  handleMenuKeydown,
  type IconBadgeTone,
  iconBadgeToneClass,
  renderActionErrorBox,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderCardSkeleton,
  renderCouplingBracket,
  renderDismissibleErrorBox,
  renderEmptyState,
  renderEntityChip,
  renderErrorBox,
  renderExternalLink,
  renderLiveRegion,
  renderMenuPanel,
  renderPostLoadErrorBanner,
} from "../src/cards/chrome.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import type { AlertSeverity } from "../src/types.ts";
import { captureEvents, settle } from "./helpers/hass.ts";

function queryRequired<T extends Element>(
  root: ParentNode | null | undefined,
  selector: string,
): T {
  const el = root?.querySelector<T>(selector) ?? null;
  expect(el, `expected selector "${selector}"`).not.toBeNull();
  if (!el) {
    throw new Error(`Expected element matching "${selector}"`);
  }
  return el;
}

function makeRect(edges: { top: number; bottom: number; left: number; right: number }): DOMRect {
  return {
    top: edges.top,
    bottom: edges.bottom,
    left: edges.left,
    right: edges.right,
    width: edges.right - edges.left,
    height: edges.bottom - edges.top,
    x: edges.left,
    y: edges.top,
    toJSON: () => ({}),
  };
}

function makeVisualViewport(
  overrides: Partial<Pick<VisualViewport, "width" | "height" | "offsetLeft" | "offsetTop">> = {},
): VisualViewport {
  const offsetLeft = overrides.offsetLeft ?? 20;
  const offsetTop = overrides.offsetTop ?? 10;
  return Object.assign(new EventTarget(), {
    width: overrides.width ?? 320,
    height: overrides.height ?? 180,
    offsetLeft,
    offsetTop,
    pageLeft: offsetLeft,
    pageTop: offsetTop,
    scale: 1,
    onresize: null,
    onscroll: null,
    onscrollend: null,
  });
}

function makePointerEvent(
  type: string,
  props: { pointerId?: number; pointerType?: string; button?: number } = {},
): Event {
  return Object.assign(new Event(type, { bubbles: true }), props);
}

type TooltipMountProps = Partial<Pick<MeltemTooltip, "text" | "label" | "position" | "rich">> & {
  slotted?: Node[];
};

async function mountTooltip(props: TooltipMountProps = {}): Promise<{
  tip: MeltemTooltip;
  btn: HTMLButtonElement;
  bubble: HTMLElement;
}> {
  const tip = document.createElement("mv-tooltip");
  if (props.rich !== undefined) tip.rich = props.rich;
  tip.text = props.text ?? (props.rich ? "" : "Balanced airflow info");
  if (props.label !== undefined) tip.label = props.label;
  if (props.position !== undefined) tip.position = props.position;
  if (props.slotted) tip.append(...props.slotted);
  document.body.appendChild(tip);
  await settle(tip);
  return {
    tip,
    btn: queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn"),
    bubble: queryRequired<HTMLElement>(tip.shadowRoot, "#mv-tip-bubble"),
  };
}

type SliderMountProps = Partial<
  Pick<
    MeltemAirflowSlider,
    | "value"
    | "measured"
    | "measuredText"
    | "min"
    | "max"
    | "softMax"
    | "step"
    | "tone"
    | "disabled"
    | "invalid"
    | "pending"
    | "paused"
    | "autoModulated"
    | "overrideHint"
    | "label"
    | "description"
    | "unitLabel"
    | "language"
    | "showTicks"
  >
>;

async function mountSlider(props: SliderMountProps = {}): Promise<{
  slider: MeltemAirflowSlider;
  input: HTMLInputElement;
}> {
  const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
  Object.assign(slider, props);
  document.body.appendChild(slider);
  await settle(slider);
  return {
    slider,
    input: queryRequired<HTMLInputElement>(slider.shadowRoot, "input.mv-range-input"),
  };
}

function getTickButtons(slider: MeltemAirflowSlider): HTMLButtonElement[] {
  return Array.from(slider.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-tick") ?? []);
}

function findTick(slider: MeltemAirflowSlider, label: string): HTMLButtonElement {
  const match = getTickButtons(slider).find((btn) => btn.textContent?.trim() === label);
  expect(match, `expected tick button "${label}"`).toBeDefined();
  if (!match) {
    throw new Error(`Expected tick button "${label}"`);
  }
  return match;
}

function renderChrome(tpl: ReturnType<typeof renderCardChromeState>, host: HTMLElement): void {
  expect(tpl).not.toBeNull();
  render(tpl ?? nothing, host);
}

describe("<mv-tooltip>", () => {
  it("opens on hover/focus/click, syncs ARIA state, pins on click, and closes via Escape, outside tap, close(), or empty text", async () => {
    const { tip, btn, bubble } = await mountTooltip({
      text: "Balanced airflow info",
      label: "Airflow info",
    });

    // Closed baseline ARIA & host state: aria-describedby stays statically wired without aria-hidden.
    expect(bubble.classList.contains("is-open")).toBe(false);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(btn.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.hasAttribute("aria-hidden")).toBe(false);
    expect(tip.shadowRoot?.querySelector(".mv-tip-glyph")).not.toBeNull();
    expect(tip.hasAttribute("data-open")).toBe(false);

    // Hover opens while keeping Shadow-DOM-local aria-describedby wired; mouseleave closes.
    btn.dispatchEvent(new MouseEvent("mouseenter"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(btn.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.hasAttribute("aria-hidden")).toBe(false);
    expect(tip.hasAttribute("data-open")).toBe(true);

    btn.dispatchEvent(new MouseEvent("mouseleave"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
    expect(btn.getAttribute("aria-describedby")).toBe("mv-tip-bubble");
    expect(bubble.hasAttribute("aria-hidden")).toBe(false);

    // Focus opens; blur closes when unpinned.
    btn.dispatchEvent(new FocusEvent("focus"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    btn.dispatchEvent(new FocusEvent("blur"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Click pins tooltip without bubbling to parent clickable rows/headers.
    const bodyClicks = captureEvents(document.body, "click");
    btn.click();
    await settle(tip);
    expect(bodyClicks.rawEvents).toHaveLength(0);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    // While pinned, mouseleave and blur without external relatedTarget keep tooltip open.
    btn.dispatchEvent(new MouseEvent("mouseleave"));
    btn.dispatchEvent(new FocusEvent("blur"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Second click unpins and closes.
    btn.click();
    await settle(tip);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    // Escape closes an open tooltip and stops propagation so enclosing dialogs stay open;
    // when closed, Escape reaches body listeners normally.
    const bodyEscapes = captureEvents(document.body, "keydown");
    btn.click();
    await settle(tip);
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(tip);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(bodyEscapes.rawEvents).toHaveLength(0);

    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    expect(bodyEscapes.rawEvents).toHaveLength(1);

    // Programmatic close() and outside pointerdown both dismiss a pinned tooltip.
    btn.click();
    await settle(tip);
    tip.close();
    await settle(tip);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    btn.click();
    await settle(tip);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await settle(tip);
    expect(btn.getAttribute("aria-expanded")).toBe("false");

    // Synchronous text clearing before Lit re-renders refuses to reopen; after update renders nothing.
    tip.text = "";
    btn.click();
    expect(tip.hasAttribute("data-open")).toBe(false);
    await settle(tip);
    expect(tip.shadowRoot?.querySelector("button")).toBeNull();

    // Clearing text while open closes cleanly and clears data-open.
    tip.text = "Reopened info";
    await settle(tip);
    const reopenedBtn = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
    reopenedBtn.click();
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(true);
    tip.text = "   ";
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(false);
    expect(tip.shadowRoot?.querySelector("button")).toBeNull();
  });

  it("handles hover+focus composition, slotted light-DOM children, and internal vs external pointer/blur targets", async () => {
    const slottedIcon = document.createElement("span");
    slottedIcon.textContent = "!";
    const externalBtn = document.createElement("button");
    document.body.appendChild(externalBtn);

    const { tip, btn, bubble } = await mountTooltip({
      text: "  Slotted tooltip text  ",
      label: "   ",
      slotted: [slottedIcon],
    });

    // Whitespace-only label falls back to "Info"; bubble text is trimmed.
    expect(btn.getAttribute("aria-label")).toBe("Info");
    expect(bubble.textContent?.trim()).toBe("Slotted tooltip text");

    // Moving pointer between trigger, bubble, and slotted light-DOM child keeps tooltip open.
    btn.dispatchEvent(new MouseEvent("mouseenter"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    bubble.dispatchEvent(new MouseEvent("mouseenter"));
    bubble.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: slottedIcon }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    btn.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: bubble }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Focus + mouse brush keeps tooltip open while focused, then closes on blur.
    btn.dispatchEvent(new FocusEvent("focus"));
    btn.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: document.body }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    btn.dispatchEvent(new FocusEvent("blur"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Hover + focus + blur keeps tooltip open while still hovered, then closes on mouseleave.
    btn.dispatchEvent(new MouseEvent("mouseenter"));
    btn.dispatchEvent(new FocusEvent("focus"));
    btn.dispatchEvent(new FocusEvent("blur"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    btn.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: document.body }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Pinned pointerdown or blur staying inside the tooltip keeps it open; external target closes.
    btn.click();
    await settle(tip);
    slottedIcon.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    bubble.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    btn.dispatchEvent(new FocusEvent("blur", { relatedTarget: slottedIcon }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    btn.dispatchEvent(new FocusEvent("blur", { relatedTarget: externalBtn }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("stops Enter/Space propagation across Shadow DOM, dismisses on Tab/Shift+Tab, and ignores guarded keys", async () => {
    const { tip, btn, bubble } = await mountTooltip({
      text: "Keyboard guards",
      label: "Keyboard info",
    });

    // Tab while closed is a safe no-op.
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true, composed: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    btn.click();
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // IME composing, repeated, modified, non-Escape, and defaultPrevented Escape keys do not close.
    const ignoredEscapes: KeyboardEventInit[] = [
      { key: "Escape", isComposing: true },
      { key: "Escape", repeat: true },
      { key: "Escape", ctrlKey: true },
      { key: "Escape", altKey: true },
      { key: "Escape", metaKey: true },
      { key: "Escape", shiftKey: true },
      { key: "a" },
    ];
    for (const init of ignoredEscapes) {
      document.dispatchEvent(new KeyboardEvent("keydown", { ...init, bubbles: true }));
    }
    const preventedEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    preventedEsc.preventDefault();
    document.dispatchEvent(preventedEsc);
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Composing or modified trigger keys cross Shadow DOM and do not dismiss.
    const bodyKeys = captureEvents(document.body, "keydown");
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Enter",
        ctrlKey: true,
        bubbles: true,
        composed: true,
      }),
    );
    btn.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "Tab",
        isComposing: true,
        bubbles: true,
        composed: true,
      }),
    );
    expect(bodyKeys.rawEvents).toHaveLength(2);
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Unmodified Enter and Space stop propagation across Shadow DOM (composed: true).
    bodyKeys.clear();
    btn.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, composed: true }),
    );
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, composed: true }));
    expect(bodyKeys.rawEvents).toHaveLength(0);

    // Both Tab and Shift+Tab dismiss an open pinned tooltip.
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    btn.click();
    await settle(tip);
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("flips top/bottom on viewport overflow, clamps horizontally, and re-clamps on window resize", async () => {
    const { tip, btn, bubble } = await mountTooltip({
      text: "Detailed explanation",
      label: "Info",
    });

    // In-bounds tooltip keeps default top placement with zero horizontal shift.
    const rectSpy = vi.spyOn(bubble, "getBoundingClientRect").mockReturnValue(
      makeRect({
        top: 100,
        bottom: 140,
        left: 100,
        right: 260,
      }),
    );
    btn.dispatchEvent(new MouseEvent("mouseenter"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    expect(bubble.classList.contains("is-top")).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("0px");

    // Top tooltip overflowing top & right edges flips to bottom and clamps inward.
    rectSpy.mockReturnValue(
      makeRect({
        top: 2,
        bottom: 42,
        left: window.innerWidth - 150,
        right: window.innerWidth + 30,
      }),
    );
    window.dispatchEvent(new Event("resize"));
    expect(bubble.classList.contains("is-bottom")).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-38px");

    btn.dispatchEvent(new MouseEvent("mouseleave"));
    await settle(tip);

    // Bottom tooltip overflowing bottom & left edges flips upward and shifts right.
    tip.position = "bottom";
    rectSpy.mockReturnValue(
      makeRect({
        top: window.innerHeight - 10,
        bottom: window.innerHeight + 30,
        left: -20,
        right: 120,
      }),
    );
    btn.click();
    await settle(tip);
    expect(bubble.classList.contains("is-top")).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("28px");

    // Dynamic window resize re-clamps a pinned tooltip.
    rectSpy.mockReturnValue(
      makeRect({
        top: 100,
        bottom: 140,
        left: window.innerWidth - 100,
        right: window.innerWidth + 40,
      }),
    );
    window.dispatchEvent(new Event("resize"));
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-48px");

    // Wide bubble overflowing both right and left edges preserves the left viewport margin.
    rectSpy.mockReturnValue(
      makeRect({
        top: 100,
        bottom: 140,
        left: 20,
        right: window.innerWidth + 100,
      }),
    );
    window.dispatchEvent(new Event("resize"));
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-12px");
  });

  it("supports visualViewport geometry, short-viewport room comparison, scroll updates, and disconnect/reconnect cleanup", async () => {
    const fakeVisualViewport = makeVisualViewport();
    vi.stubGlobal("visualViewport", fakeVisualViewport);

    const addDocSpy = vi.spyOn(document, "addEventListener");
    const removeDocSpy = vi.spyOn(document, "removeEventListener");
    const removeWinSpy = vi.spyOn(window, "removeEventListener");
    const vvAddSpy = vi.spyOn(fakeVisualViewport, "addEventListener");
    const vvRemoveSpy = vi.spyOn(fakeVisualViewport, "removeEventListener");

    const { tip, btn, bubble } = await mountTooltip({
      text: "Viewport info",
      label: "Viewport",
    });

    const hostRectSpy = vi
      .spyOn(tip, "getBoundingClientRect")
      .mockReturnValue(makeRect({ top: 110, bottom: 128, left: 260, right: 278 }));
    const bubbleRectSpy = vi
      .spyOn(bubble, "getBoundingClientRect")
      .mockReturnValue(makeRect({ top: -20, bottom: 100, left: 190, right: 332.4 }));

    // Short viewport: top overflows, but spaceAbove (100px) > spaceBelow (62px), so stays top;
    // fractional right overflow (332.4 > 340 - 8 = 332) clamps strictly inward to -1px.
    btn.click();
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(true);
    expect(bubble.classList.contains("is-top")).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-1px");
    expect(vvAddSpy).toHaveBeenCalledWith("resize", expect.any(Function), { passive: true });
    expect(vvAddSpy).toHaveBeenCalledWith("scroll", expect.any(Function), { passive: true });

    // Scrolling trigger near top edge gives more room below -> flips to bottom (throttled via rAF);
    // fractional left overflow (27.6 < 20 + 8 = 28) clamps strictly inward to +1px.
    hostRectSpy.mockReturnValue(makeRect({ top: 24, bottom: 42, left: 40, right: 58 }));
    bubbleRectSpy.mockReturnValue(makeRect({ top: -100, bottom: 17, left: 27.6, right: 170 }));
    document.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(bubble.classList.contains("is-bottom")).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("1px");

    // Bottom position in short viewport: tall bubble overflows bottom (42+7+150 > 182),
    // but spaceBelow (148px) > spaceAbove (14px), so stays bottom until visualViewport scroll
    // moves trigger near the bottom edge where spaceAbove > spaceBelow.
    bubbleRectSpy.mockReturnValue(makeRect({ top: 0, bottom: 150, left: 40, right: 180 }));
    tip.position = "bottom";
    await settle(tip);
    expect(bubble.classList.contains("is-bottom")).toBe(true);

    hostRectSpy.mockReturnValue(makeRect({ top: 145, bottom: 163, left: 140, right: 158 }));
    fakeVisualViewport.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(bubble.classList.contains("is-top")).toBe(true);

    // Zero-size bubble resets placement/shift cleanly.
    bubbleRectSpy.mockReturnValue(makeRect({ top: 0, bottom: 0, left: 0, right: 0 }));
    fakeVisualViewport.dispatchEvent(new Event("resize"));
    expect(bubble.classList.contains("is-bottom")).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("0px");

    // Disconnecting while open detaches every document/window/visualViewport listener and clears data-open.
    removeDocSpy.mockClear();
    removeWinSpy.mockClear();
    vvRemoveSpy.mockClear();
    tip.remove();
    expect(tip.hasAttribute("data-open")).toBe(false);
    expect(removeDocSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(removeDocSpy).toHaveBeenCalledWith("keydown", expect.any(Function), true);
    expect(removeDocSpy).toHaveBeenCalledWith("scroll", expect.any(Function), true);
    expect(removeWinSpy).toHaveBeenCalledWith("resize", expect.any(Function));
    expect(vvRemoveSpy).toHaveBeenCalledWith("resize", expect.any(Function));
    expect(vvRemoveSpy).toHaveBeenCalledWith("scroll", expect.any(Function));

    // Opening while disconnected does not attach document listeners; reconnecting attaches them cleanly.
    addDocSpy.mockClear();
    btn.click();
    await settle(tip);
    expect(addDocSpy).not.toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    document.body.appendChild(tip);
    await settle(tip);
    expect(addDocSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
    expect(tip.hasAttribute("data-open")).toBe(true);
  });

  it("promotes popover before measuring geometry, anchors to trigger button, and guards InvalidStateError", async () => {
    const { tip, btn, bubble } = await mountTooltip({
      text: "Top-layer popover info",
      label: "Popover info",
    });

    expect(bubble.getAttribute("popover")).toBe("manual");

    let nativeOpen = false;
    let openDuringMeasure: boolean | null = null;
    const showPopover = vi.fn(() => {
      nativeOpen = true;
    });
    const hidePopover = vi.fn(() => {
      nativeOpen = false;
    });
    const nativeMatches = bubble.matches.bind(bubble);
    vi.spyOn(bubble, "matches").mockImplementation((selector: string) =>
      selector === ":popover-open" ? nativeOpen : nativeMatches(selector),
    );
    Object.assign(bubble, { showPopover, hidePopover });

    const btnRectSpy = vi
      .spyOn(btn, "getBoundingClientRect")
      .mockReturnValue(makeRect({ top: 120, bottom: 144, left: 200, right: 224 }));
    vi.spyOn(bubble, "getBoundingClientRect").mockImplementation(() => {
      openDuringMeasure = nativeOpen;
      return makeRect({ top: 0, bottom: 40, left: 132, right: 292 });
    });

    // Opening calls showPopover() BEFORE getBoundingClientRect(), sets fixed coords & viewport width.
    btn.click();
    await settle(tip);
    expect(showPopover).toHaveBeenCalledTimes(1);
    expect(openDuringMeasure).toBe(true);
    expect(bubble.style.getPropertyValue("--mv-tip-x")).toBe("212px");
    expect(bubble.style.getPropertyValue("--mv-tip-y")).toBe("73px");
    expect(bubble.style.getPropertyValue("--mv-tip-vp-width")).toBe(`${window.innerWidth}px`);

    // Resize while already open repositions without redundantly calling showPopover().
    tip.position = "bottom";
    await settle(tip);
    expect(showPopover).toHaveBeenCalledTimes(1);
    expect(bubble.style.getPropertyValue("--mv-tip-y")).toBe("151px");

    // Closing calls hidePopover() once; repeat close() does not call hidePopover() again.
    tip.close();
    await settle(tip);
    expect(hidePopover).toHaveBeenCalledTimes(1);
    tip.close();
    await settle(tip);
    expect(hidePopover).toHaveBeenCalledTimes(1);

    // Externally open :popover-open skips redundant showPopover() and still hides on close.
    nativeOpen = true;
    btn.click();
    await settle(tip);
    expect(showPopover).toHaveBeenCalledTimes(1);
    tip.close();
    await settle(tip);
    expect(hidePopover).toHaveBeenCalledTimes(2);

    // InvalidStateError from showPopover/hidePopover and unsupported :popover-open selector never throw.
    vi.spyOn(bubble, "matches").mockImplementation((selector: string) => {
      if (selector === ":popover-open") {
        throw new DOMException("Unsupported selector", "SyntaxError");
      }
      return nativeMatches(selector);
    });
    showPopover.mockImplementation(() => {
      throw new DOMException("Invalid state", "InvalidStateError");
    });
    hidePopover.mockImplementation(() => {
      throw new DOMException("Invalid state", "InvalidStateError");
    });
    btn.click();
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(true);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Even if hidePopover throws after successful showPopover, disconnect/close cleans up cleanly.
    showPopover.mockImplementation(() => {
      nativeOpen = true;
    });
    tip.close();
    await settle(tip);
    btn.click();
    await settle(tip);
    tip.remove();
    expect(tip.hasAttribute("data-open")).toBe(false);
    btnRectSpy.mockRestore();
  });

  it("clamps RTL tooltips inline-start-first and handles zero-width viewports safely", async () => {
    const { tip, btn, bubble } = await mountTooltip({
      text: "RTL clamping info",
      label: "RTL",
    });
    tip.style.direction = "rtl";

    const origGetComputedStyle = window.getComputedStyle.bind(window);
    vi.spyOn(window, "getComputedStyle").mockImplementation((el: Element) => {
      const style = origGetComputedStyle(el);
      if (el === tip) {
        return new Proxy(style, {
          get(target, prop) {
            if (prop === "direction") return "rtl";
            const value = Reflect.get(target, prop, target);
            return typeof value === "function" ? value.bind(target) : value;
          },
        });
      }
      return style;
    });

    // Left overflow in RTL shifts rightward into the viewport margin.
    const bubbleRectSpy = vi
      .spyOn(bubble, "getBoundingClientRect")
      .mockReturnValue(makeRect({ top: 100, bottom: 140, left: -24, right: 136 }));
    btn.click();
    await settle(tip);
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("32px");

    // Wide bubble overflowing both edges in RTL pins the right (reading-start) edge.
    bubbleRectSpy.mockReturnValue(
      makeRect({ top: 100, bottom: 140, left: -40, right: window.innerWidth + 60 }),
    );
    window.dispatchEvent(new Event("resize"));
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-68px");

    // Zero-width viewport bounds exit cleanly without throwing during resize or scroll.
    const clientWidthSpy = vi
      .spyOn(document.documentElement, "clientWidth", "get")
      .mockReturnValue(0);
    vi.stubGlobal("innerWidth", 0);
    vi.stubGlobal("visualViewport", null);
    window.dispatchEvent(new Event("resize"));
    document.dispatchEvent(new Event("scroll"));
    expect(bubble.classList.contains("is-top")).toBe(true);
    clientWidthSpy.mockRestore();
  });

  it("dismisses on capture-phase scroll when trigger leaves viewport or clipped shadow ancestor scrollport", async () => {
    const outerHost = document.createElement("div");
    const outerShadow = outerHost.attachShadow({ mode: "open" });
    const scrollBox = document.createElement("div");
    scrollBox.style.overflowX = "auto";
    scrollBox.style.overflowY = "auto";
    const tip = document.createElement("mv-tooltip");
    tip.text = "Scrolled tooltip";
    tip.label = "Scroll";
    scrollBox.appendChild(tip);
    outerShadow.appendChild(scrollBox);
    document.body.appendChild(outerHost);
    await settle(tip);

    const btn = queryRequired<HTMLButtonElement>(tip.shadowRoot, "button.mv-tip-btn");
    const bubble = queryRequired<HTMLElement>(tip.shadowRoot, "#mv-tip-bubble");
    const shadowAddSpy = vi.spyOn(outerShadow, "addEventListener");
    const shadowRemoveSpy = vi.spyOn(outerShadow, "removeEventListener");

    const scrollBoxRectSpy = vi
      .spyOn(scrollBox, "getBoundingClientRect")
      .mockReturnValue(makeRect({ top: 50, bottom: 250, left: 20, right: 320 }));
    const btnRectSpy = vi
      .spyOn(btn, "getBoundingClientRect")
      .mockReturnValue(makeRect({ top: 120, bottom: 144, left: 100, right: 124 }));
    vi.spyOn(bubble, "getBoundingClientRect").mockReturnValue(
      makeRect({ top: 80, bottom: 113, left: 40, right: 184 }),
    );

    // Opening attaches capture-phase scroll listener to the enclosing ShadowRoot as well as document.
    btn.click();
    await settle(tip);
    expect(shadowAddSpy).toHaveBeenCalledWith("scroll", expect.any(Function), {
      capture: true,
      passive: true,
    });
    expect(tip.hasAttribute("data-open")).toBe(true);

    // Scrolling while anchor remains visible inside viewport and scrollBox keeps tooltip open.
    outerShadow.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(true);

    // Anchor scrolled vertically outside ancestor scrollBox dismisses tooltip and detaches shadow listener.
    btnRectSpy.mockReturnValue(makeRect({ top: 10, bottom: 34, left: 100, right: 124 }));
    outerShadow.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(false);
    expect(shadowRemoveSpy).toHaveBeenCalledWith("scroll", expect.any(Function), true);

    // Anchor scrolled horizontally outside ancestor scrollBox dismisses tooltip.
    btnRectSpy.mockReturnValue(makeRect({ top: 120, bottom: 144, left: 100, right: 124 }));
    btn.click();
    await settle(tip);
    btnRectSpy.mockReturnValue(makeRect({ top: 120, bottom: 144, left: 340, right: 364 }));
    document.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(false);

    // Anchor scrolled above/outside the viewport itself dismisses tooltip.
    scrollBoxRectSpy.mockReturnValue(makeRect({ top: 0, bottom: 0, left: 0, right: 0 }));
    btnRectSpy.mockReturnValue(makeRect({ top: 120, bottom: 144, left: 100, right: 124 }));
    btn.click();
    await settle(tip);
    btnRectSpy.mockReturnValue(makeRect({ top: -30, bottom: -6, left: 100, right: 124 }));
    document.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(false);

    // Anchor scrolled horizontally outside the viewport dismisses tooltip.
    btnRectSpy.mockReturnValue(makeRect({ top: 120, bottom: 144, left: 100, right: 124 }));
    btn.click();
    await settle(tip);
    btnRectSpy.mockReturnValue(makeRect({ top: 120, bottom: 144, left: -40, right: -16 }));
    document.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(false);

    // Zero-size anchor rect does not spuriously dismiss on scroll.
    btnRectSpy.mockReturnValue(makeRect({ top: 0, bottom: 0, left: 0, right: 0 }));
    btn.click();
    await settle(tip);
    document.dispatchEvent(new Event("scroll"));
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(true);
  });

  it("supports rich slotted content with region ARIA, Tab passthrough, nested shadow nodes, and Escape focus return", async () => {
    const contentWrap = document.createElement("div");
    contentWrap.setAttribute("slot", "content");
    const link = document.createElement("a");
    link.href = "#details";
    link.textContent = "Read guide";
    const nestedShadowHost = document.createElement("span");
    const nestedShadow = nestedShadowHost.attachShadow({ mode: "open" });
    const nestedInner = document.createElement("em");
    nestedInner.textContent = "Badge";
    nestedShadow.appendChild(nestedInner);
    contentWrap.append(link, nestedShadowHost);

    const externalBtn = document.createElement("button");
    document.body.appendChild(externalBtn);

    const { tip, btn, bubble } = await mountTooltip({
      label: "Heat recovery details",
      slotted: [contentWrap],
    });

    // Presence of [slot="content"] automatically enables rich mode & ARIA region semantics.
    expect(bubble.classList.contains("is-rich")).toBe(true);
    expect(bubble.getAttribute("role")).toBe("region");
    expect(bubble.getAttribute("aria-label")).toBe("Heat recovery details");
    expect(btn.getAttribute("aria-controls")).toBe("mv-tip-bubble");
    expect(btn.hasAttribute("aria-describedby")).toBe(false);

    // Clicking inside the bubble stops propagation to enclosing clickable containers.
    const bodyClicks = captureEvents(document.body, "click");
    btn.click();
    await settle(tip);
    bubble.click();
    expect(bodyClicks.rawEvents).toHaveLength(0);

    // Tab on trigger in rich mode keeps the popover open; blur to slotted link or nested shadow child stays open.
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    btn.dispatchEvent(new FocusEvent("blur", { relatedTarget: link }));
    bubble.dispatchEvent(new MouseEvent("mouseleave", { relatedTarget: nestedInner }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Escape while focus is inside slotted content closes and restores focus to trigger without reopening.
    link.focus();
    const btnFocusSpy = vi.spyOn(btn, "focus").mockImplementation(() => {
      btn.dispatchEvent(new FocusEvent("focus"));
    });
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
    expect(btnFocusSpy).toHaveBeenCalledTimes(1);
    btnFocusSpy.mockRestore();

    // Focus moving from slotted link to an external control closes via bubble focusout.
    btn.dispatchEvent(new FocusEvent("focus"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    bubble.dispatchEvent(new FocusEvent("focusout", { relatedTarget: externalBtn }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Rich mode inside a ShadowRoot host restores focus when slotted child holds shadowRoot.activeElement.
    const cardHost = document.createElement("div");
    const cardShadow = cardHost.attachShadow({ mode: "open" });
    const shadowTip = document.createElement("mv-tooltip");
    shadowTip.rich = true;
    shadowTip.label = "Shadow rich";
    const shadowSlotBtn = document.createElement("button");
    shadowSlotBtn.setAttribute("slot", "content");
    shadowSlotBtn.textContent = "Action";
    shadowTip.appendChild(shadowSlotBtn);
    cardShadow.appendChild(shadowTip);
    document.body.appendChild(cardHost);
    await settle(shadowTip);

    const shadowTrigger = queryRequired<HTMLButtonElement>(
      shadowTip.shadowRoot,
      "button.mv-tip-btn",
    );
    shadowTrigger.click();
    await settle(shadowTip);
    shadowSlotBtn.focus();
    const shadowFocusSpy = vi.spyOn(shadowTrigger, "focus");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(shadowTip);
    expect(shadowTip.hasAttribute("data-open")).toBe(false);
    expect(shadowFocusSpy).toHaveBeenCalledTimes(1);

    // Clearing rich flag with no slotted content and empty text closes and renders nothing.
    shadowSlotBtn.remove();
    shadowTrigger.click();
    await settle(shadowTip);
    expect(shadowTip.hasAttribute("data-open")).toBe(true);
    shadowTip.rich = false;
    await settle(shadowTip);
    expect(shadowTip.hasAttribute("data-open")).toBe(false);
    expect(shadowTip.shadowRoot?.querySelector("button")).toBeNull();
  });

  it("enforces single-active tooltip singleton, calls preventDefault on Escape, and coalesces scroll via rAF", async () => {
    const first = await mountTooltip({ text: "First tooltip", label: "First" });
    const second = await mountTooltip({ text: "Second tooltip", label: "Second" });

    // Opening second tooltip immediately closes the previously active first tooltip.
    first.btn.click();
    await settle(first.tip);
    expect(first.tip.hasAttribute("data-open")).toBe(true);
    expect(second.tip.hasAttribute("data-open")).toBe(false);

    second.btn.click();
    await settle(second.tip);
    expect(first.tip.hasAttribute("data-open")).toBe(false);
    expect(second.tip.hasAttribute("data-open")).toBe(true);

    // Pressing Escape cancels default action as well as propagation so enclosing dialogs remain open.
    const escEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(escEv);
    await settle(second.tip);
    expect(escEv.defaultPrevented).toBe(true);
    expect(second.tip.hasAttribute("data-open")).toBe(false);

    // Multiple scroll events within one animation frame coalesce into a single rAF callback and cancel on disconnect.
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
    try {
      first.btn.click();
      await settle(first.tip);
      document.dispatchEvent(new Event("scroll"));
      document.dispatchEvent(new Event("scroll"));
      document.dispatchEvent(new Event("scroll"));
      expect(rafSpy).toHaveBeenCalledTimes(1);
      first.tip.remove();
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });
});

describe("<mv-airflow-slider>", () => {
  it("emits deduplicated preview during drag without committing until change, and updates visual flags, tones, and measured marker", async () => {
    const { slider, input } = await mountSlider({
      value: 30,
      measured: 50,
      measuredText: "Actual: 50 m³/h",
      max: 97,
      softMax: 48,
      autoModulated: true,
      overrideHint: "→ Manual",
      tone: "supply",
      pending: true,
      paused: true,
      label: "Supply airflow",
    });

    const previews = captureEvents<{ value: number }>(slider, "airflow-preview");
    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");

    expect(slider.showTicks).toBe(false);
    expect(slider.shadowRoot?.querySelector(".mv-ticks")).toBeNull();
    expect(input.getAttribute("aria-valuetext")).toBe("30 m³/h (Actual: 50 m³/h) — → Manual");
    expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-soft-limit-zone")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-handle")).not.toBeNull();
    expect(
      slider.shadowRoot?.querySelector(".mv-track-shell.tone-supply.is-auto.is-pending.is-paused"),
    ).not.toBeNull();

    // Drag updates preview only (Modbus safe: zero commit events during drag), deduplicates repeats,
    // drops auto hatched styling while dragging, and displays floating drag bubble with override hint.
    input.value = "65";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(slider);
    expect(previews.events).toEqual([{ value: 65 }]);
    expect(commits.events).toEqual([]);
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-dragging")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-auto")).toBeNull();
    const bubble = slider.shadowRoot?.querySelector(".mv-drag-bubble");
    expect(bubble?.textContent).toContain("65");
    expect(bubble?.textContent).toContain("→ Manual");

    // Release commits once, updates value, hides floating drag bubble, and restores auto styling.
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(commits.events).toEqual([{ value: 65 }]);
    expect(slider.value).toBe(65);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-dragging")).toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-auto")).not.toBeNull();

    // In manual mode (autoModulated: false), overrideHint is omitted from the drag bubble.
    slider.autoModulated = false;
    await settle(slider);
    input.value = "55";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble-hint")).toBeNull();

    // Out-of-range commits clamp to model max (97 for M-WRG-S) and mark fill at max; min marks fill at min.
    commits.clear();
    input.value = "120";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(commits.events).toEqual([{ value: 97 }]);
    expect(slider.value).toBe(97);
    expect(slider.shadowRoot?.querySelector(".mv-fill.is-at-max")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-fill.is-at-min")).toBeNull();

    slider.value = 0;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-fill.is-at-min")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-handle.is-at-min")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-fill.is-at-max")).toBeNull();

    // Non-zero lower bound (lo > 0) collapses active fill to zero width (.is-at-min) at active === lo.
    slider.min = 10;
    slider.max = 100;
    slider.value = 10;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-fill.is-at-min")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-handle.is-at-min")).not.toBeNull();

    // Drag bubble formats English percentages tightly ("60%"), German percentages with NBSP ("60\u00a0%"),
    // and non-percent units with NBSP ("60\u00a0m³/h").
    slider.min = 0;
    slider.max = 100;
    slider.unitLabel = "%";
    slider.language = "en";
    await settle(slider);
    input.value = "60";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble span")?.textContent).toBe("60%");

    slider.language = "de";
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble span")?.textContent).toBe("60\u00a0%");

    slider.unitLabel = "m³/h";
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble span")?.textContent).toBe(
      "60\u00a0m³/h",
    );
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);

    slider.max = 97;
    slider.value = 97;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-handle.is-at-min")).toBeNull();

    // Every supported tone renders its CSS class; invalid tone attribute falls back to balanced.
    for (const tone of ["balanced", "supply", "extract", "intensive"] as const) {
      slider.tone = tone;
      await settle(slider);
      expect(slider.shadowRoot?.querySelector(`.mv-track-shell.tone-${tone}`)).not.toBeNull();
    }
    slider.setAttribute("tone", "unknown");
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.tone-balanced")).not.toBeNull();

    // Measured marker requires >= 2 m³/h difference from active target; measuredText is omitted when aligned.
    slider.value = 50;
    slider.measured = 51;
    slider.measuredText = "Actual: 51 m³/h";
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).toBeNull();
    expect(input.getAttribute("aria-valuetext")).toBe("50 m³/h");
    slider.measured = 52;
    slider.measuredText = "Actual: 52 m³/h";
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).not.toBeNull();
    expect(input.getAttribute("aria-valuetext")).toBe("50 m³/h (Actual: 52 m³/h)");
    slider.value = 97;
    slider.measured = 120;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).toBeNull();
  });

  it("renders opt-in scale ticks with aria-hidden, proximity skipping, and manual vs auto click semantics", async () => {
    const { slider } = await mountSlider({
      value: 40,
      max: 97,
      autoModulated: false,
      showTicks: true,
      label: "Supply airflow",
    });
    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");

    expect(slider.shadowRoot?.querySelector(".mv-ticks")?.getAttribute("aria-hidden")).toBe("true");
    const ticks = getTickButtons(slider);
    expect(ticks.map((btn) => btn.textContent?.trim())).toEqual([
      "0",
      "20",
      "40",
      "60",
      "80",
      "97",
    ]);
    expect(ticks[0]?.classList.contains("is-start")).toBe(true);
    expect(ticks.at(-1)?.classList.contains("is-end")).toBe(true);
    for (const tick of ticks) {
      expect(tick.getAttribute("tabindex")).toBe("-1");
    }
    const tick40 = findTick(slider, "40");
    expect(tick40.classList.contains("is-current")).toBe(true);
    expect(tick40.getAttribute("aria-label")).toBe("Supply airflow: 40 m³/h");

    // Clicking the current tick in manual mode is a no-op; clicking another tick commits once.
    tick40.click();
    expect(commits.events).toEqual([]);
    findTick(slider, "60").click();
    await settle(slider);
    expect(commits.events).toEqual([{ value: 60 }]);

    // Clicking the current tick in auto mode commits to transition into manual control.
    commits.clear();
    slider.autoModulated = true;
    await settle(slider);
    findTick(slider, "60").click();
    expect(commits.events).toEqual([{ value: 60 }]);

    // Symmetric tick proximity skipping omits interior ticks within 12 units of min or max.
    slider.min = 15;
    slider.max = 85;
    await settle(slider);
    expect(getTickButtons(slider).map((btn) => btn.textContent?.trim())).toEqual([
      "15",
      "40",
      "60",
      "85",
    ]);

    // showTicks: false hides the entire tick bar.
    slider.showTicks = false;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-ticks")).toBeNull();
  });

  it("sanitizes bounds, softMax slivers, blank labels, cancelable commits, and disabled guards", async () => {
    const { slider, input } = await mountSlider({
      value: 30,
      min: Number.NaN,
      max: 0,
      step: -5,
      softMax: 0,
      invalid: true,
      description: "Limited by frost protection",
    });

    expect(input.getAttribute("min")).toBe("0");
    expect(input.getAttribute("max")).toBe("100");
    expect(input.getAttribute("step")).toBe("1");
    expect(input.getAttribute("aria-describedby")).toBe("mv-slider-desc");
    expect(input.getAttribute("aria-invalid")).toBe("true");
    expect(slider.shadowRoot?.getElementById("mv-slider-desc")?.textContent).toBe(
      "Limited by frost protection",
    );
    expect(
      slider.shadowRoot?.querySelector(".mv-soft-limit-zone")?.getAttribute("style"),
    ).toContain("0.00%");

    // Fractional softMax that rounds to max produces no degenerate sliver; blank labels normalize.
    slider.min = 15;
    slider.max = 85;
    slider.value = 40;
    slider.softMax = 84.6;
    slider.label = "   ";
    slider.unitLabel = "   ";
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-soft-limit-zone")).toBeNull();
    expect(input.getAttribute("aria-label")).toBe("Airflow");
    expect(input.getAttribute("aria-valuetext")).toBe("40");
    input.value = "70";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")?.textContent?.trim()).toBe("70");
    input.dispatchEvent(new Event("pointercancel", { bubbles: true }));
    await settle(slider);

    // Empty input value falls back cleanly to min (15), never NaN or 0.
    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");
    Object.defineProperty(input, "value", { configurable: true, writable: true, value: "" });
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(commits.events).toEqual([{ value: 15 }]);
    Reflect.deleteProperty(input, "value");

    // Rejected cancelable commit preserves authoritative .value and snaps input back.
    slider.value = 30;
    await settle(slider);
    const rejectListener = (ev: Event) => {
      ev.preventDefault();
    };
    slider.addEventListener("airflow-commit", rejectListener);
    input.value = "75";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(slider.value).toBe(30);
    expect(input.value).toBe("30");
    slider.removeEventListener("airflow-commit", rejectListener);

    // Inverted bounds (min > max) still guarantee hi > lo on the native input.
    slider.min = 120;
    slider.max = 100;
    await settle(slider);
    expect(input.getAttribute("min")).toBe("120");
    expect(input.getAttribute("max")).toBe("121");

    // Disabled slider applies .is-disabled and ignores programmatic events and unlocked tick clicks.
    const previews = captureEvents<{ value: number }>(slider, "airflow-preview");
    commits.clear();
    slider.showTicks = true;
    slider.disabled = true;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-disabled")).not.toBeNull();
    input.value = "121";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const disabledTick = slider.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tick");
    disabledTick?.removeAttribute("disabled");
    disabledTick?.click();
    expect(previews.events).toEqual([]);
    expect(commits.events).toEqual([]);
  });

  it("debounces keyboard stepping, flushes on Enter/blur, cancels on Escape, deduplicates blur-to-tick, and clamps shrunk bounds", async () => {
    vi.useFakeTimers();
    const { slider, input } = await mountSlider({ value: 30, max: 100, showTicks: true });

    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");
    const cancels = captureEvents(slider, "airflow-cancel");
    const bodyKeys = captureEvents(document.body, "keydown");

    // Multiple arrow steps coalesce into a single debounced commit after 750ms (protects 868.3 MHz bus).
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "31";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "32";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(600);
    expect(commits.events).toEqual([]);

    vi.advanceTimersByTime(200);
    expect(commits.events).toEqual([{ value: 32 }]);

    // Blur to outside flushes pending keyboard commit immediately; idle blur is a safe no-op.
    commits.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "35";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new Event("blur"));
    expect(commits.events).toEqual([{ value: 35 }]);
    input.dispatchEvent(new Event("blur"));
    expect(commits.events).toEqual([{ value: 35 }]);

    // Keyboard stepping aborted by unmodified Escape cancels pending commit, restores input, and stops propagation.
    commits.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "37";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).not.toBeNull();

    // Modified Escape does not cancel the pending keyboard draft.
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    expect(cancels.rawEvents).toHaveLength(0);

    const escEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    input.dispatchEvent(escEv);
    await settle(slider);
    expect(escEv.defaultPrevented).toBe(true);
    expect(cancels.rawEvents).toHaveLength(1);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
    expect(input.value).toBe("35");
    vi.advanceTimersByTime(800);
    expect(commits.events).toEqual([]);

    // Escape when no draft is active bubbles cleanly and resets armed keyboard stepping.
    bodyKeys.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    const idleEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      composed: true,
      cancelable: true,
    });
    input.dispatchEvent(idleEsc);
    expect(idleEsc.defaultPrevented).toBe(false);
    expect(bodyKeys.rawEvents).toHaveLength(1);
    // Because Escape reset _keyboardStepping, a subsequent change commits immediately.
    input.value = "36";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(commits.events).toEqual([{ value: 36 }]);

    // Enter immediately flushes a pending keyboard commit without waiting for debounce.
    commits.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "38";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await settle(slider);
    expect(commits.events).toEqual([{ value: 38 }]);

    // Modified step keys do not arm keyboard debouncing (change commits immediately).
    commits.clear();
    input.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }),
    );
    input.value = "40";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(commits.events).toEqual([{ value: 40 }]);

    // Blurring from input onto a shadow tick button does not emit a duplicate commit before click.
    commits.clear();
    cancels.clear();
    const tick60 = findTick(slider, "60");
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "42";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(new FocusEvent("blur", { relatedTarget: tick60 }));
    expect(commits.events).toEqual([]);
    tick60.click();
    await settle(slider);
    expect(commits.events).toEqual([{ value: 60 }]);

    // Clicking the already-current tick in manual mode cancels an active keyboard draft cleanly.
    commits.clear();
    cancels.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "62";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    tick60.click();
    await settle(slider);
    expect(commits.events).toEqual([]);
    expect(cancels.rawEvents).toHaveLength(1);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();

    // Shrinking max mid-keyboard-debounce clamps both rendered aria-valuetext and flushed commit.
    commits.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "82";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    slider.max = 55;
    await settle(slider);
    expect(input.getAttribute("aria-valuetext")).toBe("55 m³/h");
    vi.advanceTimersByTime(800);
    expect(commits.events).toEqual([{ value: 55 }]);
  });

  it("tracks pointer lifecycle, handles tap/drag-back/pointercancel, and cancels pending keyboard commits on pointerdown", async () => {
    vi.useFakeTimers();
    const { slider, input } = await mountSlider({ value: 60, max: 100 });

    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");
    const cancels = captureEvents(slider, "airflow-cancel");

    // Tap without drag (pointerdown -> pointerup with no input) detaches cleanly with zero events.
    input.dispatchEvent(
      makePointerEvent("pointerdown", { pointerId: 10, pointerType: "mouse", button: 0 }),
    );
    window.dispatchEvent(makePointerEvent("pointerup", { pointerId: 10 }));
    vi.advanceTimersByTime(10);
    expect(commits.events).toEqual([]);
    expect(cancels.rawEvents).toHaveLength(0);

    // Non-primary mouse button is ignored; secondary pointerdown while active is ignored.
    input.dispatchEvent(
      makePointerEvent("pointerdown", { pointerId: 9, pointerType: "mouse", button: 2 }),
    );
    input.dispatchEvent(
      makePointerEvent("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0 }),
    );
    input.dispatchEvent(
      makePointerEvent("pointerdown", { pointerId: 2, pointerType: "touch", button: 0 }),
    );

    // Drag returning to start value (pointerup with no change) cancels draft on next turn.
    input.value = "80";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.value = "60";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).not.toBeNull();

    // Different pointerId on window does not end the active drag.
    window.dispatchEvent(makePointerEvent("pointerup", { pointerId: 2 }));
    vi.advanceTimersByTime(10);
    expect(cancels.rawEvents).toHaveLength(0);

    // Matching pointerup without change clears draft and emits airflow-cancel.
    window.dispatchEvent(makePointerEvent("pointerup", { pointerId: 1 }));
    vi.advanceTimersByTime(0);
    await settle(slider);
    expect(cancels.rawEvents).toHaveLength(1);
    expect(commits.events).toEqual([]);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();

    // Normal pointerup followed synchronously by change commits once with zero cancel.
    commits.clear();
    cancels.clear();
    input.dispatchEvent(makePointerEvent("pointerdown", { pointerId: 3, pointerType: "touch" }));
    input.value = "72";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    window.dispatchEvent(makePointerEvent("pointerup", { pointerId: 3 }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    vi.advanceTimersByTime(10);
    await settle(slider);
    expect(commits.events).toEqual([{ value: 72 }]);
    expect(cancels.rawEvents).toHaveLength(0);

    // Input or matching window pointercancel cancels draft; mismatched/idle pointercancel is ignored.
    cancels.clear();
    input.dispatchEvent(makePointerEvent("pointerdown", { pointerId: 4, pointerType: "touch" }));
    input.value = "85";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    window.dispatchEvent(makePointerEvent("pointercancel", { pointerId: 99 }));
    expect(cancels.rawEvents).toHaveLength(0);
    window.dispatchEvent(makePointerEvent("pointercancel", { pointerId: 4 }));
    expect(cancels.rawEvents).toHaveLength(1);
    expect(slider.value).toBe(72);

    // Pointerdown without pointerId (e.g. synthetic Event) still tracks and cancels on input pointercancel.
    cancels.clear();
    input.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    input.value = "78";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("pointercancel", { bubbles: true }));
    expect(cancels.rawEvents).toHaveLength(1);
    expect(slider.value).toBe(72);

    // Idle pointercancel after draft cleared is a no-op.
    input.dispatchEvent(new Event("pointercancel", { bubbles: true }));
    expect(cancels.rawEvents).toHaveLength(1);

    // Starting a pointer drag cancels a pending keyboard debounce timer so it never fires mid-drag.
    commits.clear();
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.value = "74";
    input.dispatchEvent(new Event("change", { bubbles: true }));
    input.dispatchEvent(
      makePointerEvent("pointerdown", { pointerId: 5, pointerType: "mouse", button: 0 }),
    );
    vi.advanceTimersByTime(800);
    expect(commits.events).toEqual([]);
    window.dispatchEvent(makePointerEvent("pointercancel", { pointerId: 5 }));
  });

  it("cleans up pending keyboard timers and window pointer listeners on disable and disconnect", async () => {
    vi.useFakeTimers();
    const { slider, input } = await mountSlider({ value: 40, max: 100 });
    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");
    const removeWinSpy = vi.spyOn(window, "removeEventListener");

    // Disabling mid-keyboard-debounce clears draft bubble and cancels pending timer.
    input.value = "45";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    slider.disabled = true;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
    vi.advanceTimersByTime(800);
    expect(commits.events).toEqual([]);

    // Disabling mid-pointer-drag detaches window pointerup/pointercancel listeners.
    slider.disabled = false;
    await settle(slider);
    removeWinSpy.mockClear();
    input.dispatchEvent(makePointerEvent("pointerdown", { pointerId: 1, pointerType: "touch" }));
    slider.disabled = true;
    await settle(slider);
    expect(removeWinSpy).toHaveBeenCalledWith("pointerup", expect.any(Function));
    expect(removeWinSpy).toHaveBeenCalledWith("pointercancel", expect.any(Function));

    // Disconnecting while both a pointer drag and keyboard timer are active cleans up completely.
    slider.disabled = false;
    await settle(slider);
    input.value = "50";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    slider.remove();
    vi.advanceTimersByTime(800);
    expect(commits.events).toEqual([]);

    document.body.appendChild(slider);
    await settle(slider);
    removeWinSpy.mockClear();
    input.dispatchEvent(makePointerEvent("pointerdown", { pointerId: 2, pointerType: "touch" }));
    slider.remove();
    expect(removeWinSpy).toHaveBeenCalledWith("pointerup", expect.any(Function));
    expect(removeWinSpy).toHaveBeenCalledWith("pointercancel", expect.any(Function));
  });

  it("preserves fractional steps and handles pointer track taps, drags, and vertical touch scroll aborts", async () => {
    const { slider, input } = await mountSlider({
      min: 18,
      max: 26,
      step: 0.5,
      value: 20.5,
      unitLabel: "°C",
    });
    expect(input.value).toBe("20.5");
    expect(input.getAttribute("aria-valuetext")).toBe("20.5 °C");

    const track = queryRequired<HTMLElement>(slider.shadowRoot, ".mv-track-shell");
    vi.spyOn(track, "getBoundingClientRect").mockReturnValue(
      makeRect({ top: 0, bottom: 40, left: 0, right: 200 }),
    );
    const commits = captureEvents<{ value: number }>(slider, "airflow-commit");

    // Touch single tap at 50% of [18, 26] commits 22.
    input.dispatchEvent(
      Object.assign(new Event("pointerdown", { bubbles: true, cancelable: true }), {
        pointerId: 11,
        pointerType: "touch",
        isPrimary: true,
        clientX: 100,
        clientY: 20,
      }),
    );
    window.dispatchEvent(
      Object.assign(new Event("pointerup", { bubbles: true }), {
        pointerId: 11,
        pointerType: "touch",
        isPrimary: true,
        clientX: 100,
        clientY: 20,
      }),
    );
    await settle(slider);
    expect(commits.events).toEqual([{ value: 22 }]);

    // Vertical touch swipe aborts tracking so page scroll proceeds without committing.
    commits.clear();
    input.dispatchEvent(
      Object.assign(new Event("pointerdown", { bubbles: true, cancelable: true }), {
        pointerId: 12,
        pointerType: "touch",
        isPrimary: true,
        clientX: 50,
        clientY: 20,
      }),
    );
    window.dispatchEvent(
      Object.assign(new Event("pointermove", { bubbles: true }), {
        pointerId: 12,
        pointerType: "touch",
        isPrimary: true,
        clientX: 52,
        clientY: 45,
      }),
    );
    window.dispatchEvent(
      Object.assign(new Event("pointerup", { bubbles: true }), {
        pointerId: 12,
        pointerType: "touch",
        isPrimary: true,
        clientX: 52,
        clientY: 45,
      }),
    );
    await settle(slider);
    expect(commits.events).toEqual([]);
  });
});

describe("shared card chrome templates", () => {
  it("renders error boxes, post-load banners, and dismissible error boxes with fallbacks", () => {
    const host = document.createElement("div");
    const onRetry = vi.fn();

    render(renderErrorBox("  Gateway timeout  ", "  Retry  ", onRetry), host);
    const errBox = host.querySelector(".mv-error-box[role='alert']");
    expect(errBox?.textContent).toContain("Gateway timeout");
    expect(errBox?.querySelectorAll("ha-icon[aria-hidden='true']")).toHaveLength(2);
    const retryBtn = queryRequired<HTMLButtonElement>(host, ".mv-retry-btn");
    expect(retryBtn.type).toBe("button");
    expect(retryBtn.textContent).toContain("Retry");
    retryBtn.click();
    expect(onRetry).toHaveBeenCalledOnce();

    // Blank retryLabel falls back to English "Retry"; missing onRetry omits the button; blank message renders nothing.
    render(renderErrorBox("Timeout", "   ", onRetry), host);
    expect(host.querySelector(".mv-retry-btn")?.textContent).toContain("Retry");
    render(renderErrorBox("Read-only error", "Retry", null), host);
    expect(host.querySelector(".mv-error-box[role='alert']")?.textContent).toContain(
      "Read-only error",
    );
    expect(host.querySelector(".mv-retry-btn")).toBeNull();
    render(renderErrorBox("   ", "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();

    // Post-load error banner stays mounted inside a persistent .mv-live-region[role="alert"].
    render(renderPostLoadErrorBanner(null, "Retry", onRetry), host);
    expect(host.querySelector(".mv-live-region.is-empty[role='alert']")).not.toBeNull();
    expect(host.querySelector(".mv-error-box")).toBeNull();
    render(renderPostLoadErrorBanner(undefined, "Retry", onRetry), host);
    expect(host.querySelector(".mv-live-region.is-empty[role='alert']")).not.toBeNull();
    expect(host.querySelector(".mv-error-box")).toBeNull();
    render(renderPostLoadErrorBanner("   ", "Retry", onRetry), host);
    expect(host.querySelector(".mv-live-region.is-empty[role='alert']")).not.toBeNull();
    expect(host.querySelector(".mv-error-box")).toBeNull();
    render(renderPostLoadErrorBanner("Refresh failed", "Retry", onRetry, "custom-live"), host);
    const liveRegion = queryRequired<HTMLElement>(
      host,
      ".mv-live-region.custom-live[role='alert']",
    );
    expect(liveRegion.classList.contains("is-empty")).toBe(false);
    expect(liveRegion.getAttribute("aria-live")).toBe("assertive");
    expect(liveRegion.querySelector(".mv-error-box")?.hasAttribute("role")).toBe(false);
    expect(liveRegion.querySelector(".mv-error-box")?.textContent).toContain("Refresh failed");

    // renderLiveRegion supports status/polite, non-atomic, and null role configurations.
    render(
      renderLiveRegion({
        content: html`<span class="status-msg">Saved</span>`,
        role: "status",
        atomic: false,
      }),
      host,
    );
    const statusRegion = queryRequired<HTMLElement>(host, ".mv-live-region[role='status']");
    expect(statusRegion.getAttribute("aria-live")).toBe("polite");
    expect(statusRegion.getAttribute("aria-atomic")).toBe("false");
    expect(statusRegion.querySelector(".status-msg")?.textContent).toBe("Saved");

    render(renderLiveRegion({ content: nothing, role: null, politeness: "off" }), host);
    const offRegion = queryRequired<HTMLElement>(host, ".mv-live-region.is-empty");
    expect(offRegion.hasAttribute("role")).toBe(false);
    expect(offRegion.getAttribute("aria-live")).toBe("off");

    // Dismissible error box renders an accessible X icon with custom/fallback label, optional handler, and optional role.
    const onDismiss = vi.fn();
    render(renderDismissibleErrorBox("Write failed", "Close", onDismiss), host);
    expect(host.querySelector(".mv-error-box[role='alert']")?.textContent).toContain(
      "Write failed",
    );
    const dismissBtn = queryRequired<HTMLButtonElement>(host, ".mv-retry-btn");
    expect(dismissBtn.type).toBe("button");
    expect(dismissBtn.getAttribute("aria-label")).toBe("Close");
    expect(dismissBtn.querySelector('ha-icon[icon="mdi:close"]')).not.toBeNull();
    dismissBtn.click();
    expect(onDismiss).toHaveBeenCalledOnce();

    render(renderDismissibleErrorBox("Nested alert", "   ", onDismiss, null), host);
    expect(host.querySelector(".mv-error-box")?.hasAttribute("role")).toBe(false);
    expect(host.querySelector(".mv-retry-btn")?.getAttribute("aria-label")).toBe("Close");

    render(renderDismissibleErrorBox("Whitespace role", "Close", undefined, "   "), host);
    expect(host.querySelector(".mv-error-box")?.hasAttribute("role")).toBe(false);
    expect(host.querySelector(".mv-retry-btn")).toBeNull();

    render(renderDismissibleErrorBox("   ", "Close", onDismiss), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();
  });

  it("renders empty states and loading skeletons with sanitized dimensions", () => {
    const host = document.createElement("div");

    // Empty state uses role="status", trims message/icon, and suppresses blank messages.
    render(renderEmptyState("No units configured"), host);
    const emptyEl = host.querySelector(".mv-empty-state[role='status']");
    expect(emptyEl?.textContent).toContain("No units configured");
    expect(emptyEl?.querySelector("ha-icon[aria-hidden='true']")?.getAttribute("icon")).toBe(
      "mdi:information-outline",
    );

    render(renderEmptyState("Custom icon", "  mdi:fan-off  "), host);
    expect(host.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:fan-off");
    render(renderEmptyState("Blank icon fallback", "   "), host);
    expect(host.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:information-outline");
    render(renderEmptyState("   "), host);
    expect(host.querySelector(".mv-empty-state")).toBeNull();

    // Skeleton exposes role="status", aria-busy="true", sanitized heights, and optional label.
    render(renderCardSkeleton([16, 48], "Loading unit"), host);
    const skel = queryRequired<HTMLElement>(host, ".mv-skeleton");
    expect(skel.getAttribute("role")).toBe("status");
    expect(skel.getAttribute("aria-busy")).toBe("true");
    expect(skel.getAttribute("aria-label")).toBe("Loading unit");
    const boxes = host.querySelectorAll(".mv-skel-box");
    expect(boxes).toHaveLength(2);
    expect(boxes[0]?.getAttribute("style")).toBe("height:16px;width:45%");
    expect(boxes[1]?.getAttribute("style")).toBe("height:48px");

    render(renderCardSkeleton([24]), host);
    expect(host.querySelector(".mv-skeleton")?.hasAttribute("aria-label")).toBe(false);
    expect(host.querySelector(".mv-skel-box")?.getAttribute("style")).toBe("height:24px");

    render(renderCardSkeleton([0, -5, Number.NaN, 0.2, Number.POSITIVE_INFINITY], "   "), host);
    expect(host.querySelector(".mv-skeleton")?.hasAttribute("aria-label")).toBe(false);
    const sanitizedStyles = Array.from(host.querySelectorAll(".mv-skel-box")).map((el) =>
      el.getAttribute("style"),
    );
    expect(sanitizedStyles).toEqual([
      "height:16px;width:45%",
      "height:16px",
      "height:16px",
      "height:1px",
      "height:16px",
    ]);
  });

  it("applies card chrome state precedence for loading, error, empty, and ready states", () => {
    const host = document.createElement("div");
    const onRetry = vi.fn();

    // errorFirst shows error ahead of loading and wires retry button.
    renderChrome(
      renderCardChromeState({
        loading: true,
        hasData: false,
        error: "Early err",
        lang: "en",
        skeletonHeights: [20],
        onRetry,
        errorFirst: true,
      }),
      host,
    );
    expect(host.querySelector("ha-card.is-chrome-state .mv-error-box")).not.toBeNull();
    queryRequired<HTMLButtonElement>(host, ".mv-retry-btn").click();
    expect(onRetry).toHaveBeenCalledOnce();

    // Whitespace-only error does not block the loading skeleton even with errorFirst.
    renderChrome(
      renderCardChromeState({
        loading: true,
        hasData: false,
        error: "   ",
        lang: "de",
        skeletonHeights: [20, 40],
        errorFirst: true,
      }),
      host,
    );
    expect(
      host.querySelector("ha-card.is-chrome-state .mv-skeleton")?.getAttribute("aria-label"),
    ).toBe("Wird geladen…");

    // Default precedence prefers loading skeleton over error when no data has loaded.
    renderChrome(
      renderCardChromeState({
        loading: true,
        hasData: false,
        error: "Hidden while loading",
        lang: "de",
        skeletonHeights: [20, 40],
        onRetry,
      }),
      host,
    );
    expect(
      host.querySelector("ha-card.is-chrome-state .mv-skeleton")?.getAttribute("aria-label"),
    ).toBe("Wird geladen…");

    renderChrome(
      renderCardChromeState({
        loading: false,
        hasData: false,
        error: "Timeout",
        lang: "en",
        skeletonHeights: [20],
      }),
      host,
    );
    expect(host.querySelector(".mv-error-box")?.textContent).toContain("Timeout");
    expect(host.querySelector(".mv-retry-btn")).toBeNull();

    // Missing data with blank emptyMessage falls back to localized no-units copy.
    renderChrome(
      renderCardChromeState({
        loading: false,
        hasData: false,
        error: null,
        lang: "en",
        skeletonHeights: [20],
        emptyMessage: "   ",
        emptyIcon: "mdi:fan-off",
      }),
      host,
    );
    expect(host.querySelector(".mv-empty-state")?.textContent).toContain("No Meltem units");
    expect(host.querySelector(".mv-empty-state ha-icon")?.getAttribute("icon")).toBe("mdi:fan-off");

    renderChrome(
      renderCardChromeState({
        loading: false,
        hasData: true,
        error: null,
        lang: "en",
        skeletonHeights: [20],
        onRetry,
        emptyMessage: "Unsupported",
      }),
      host,
    );
    expect(host.querySelector(".mv-empty-state")?.textContent).toContain("Unsupported");

    // Ready state returns null so the card renders its body.
    expect(
      renderCardChromeState({
        loading: true,
        hasData: true,
        error: "Refresh error",
        lang: "en",
        skeletonHeights: [20],
        onRetry,
        emptyMessage: "   ",
      }),
    ).toBeNull();
  });

  it("renders card headers with circular icon badges, default h2 landmarks, and titleSuffix outside h2", () => {
    const host = document.createElement("div");

    // iconBadgeToneClass validates known badge tones and rejects unknown/prototype keys.
    expect(iconBadgeToneClass("primary")).toBe("");
    expect(iconBadgeToneClass(undefined)).toBe("");
    expect(iconBadgeToneClass(null)).toBe("");
    expect(iconBadgeToneClass("")).toBe("");
    expect(iconBadgeToneClass(" fan " as IconBadgeTone)).toBe(" is-fan");
    expect(iconBadgeToneClass("ok")).toBe(" is-ok");
    expect(iconBadgeToneClass("info")).toBe(" is-info");
    expect(iconBadgeToneClass("warn")).toBe(" is-warn");
    expect(iconBadgeToneClass("error")).toBe(" is-error");
    expect(iconBadgeToneClass("intensive")).toBe(" is-intensive");
    expect(iconBadgeToneClass("off")).toBe(" is-off");
    expect(iconBadgeToneClass("toString" as IconBadgeTone)).toBe("");

    // Default heading is true; badgeTone tints the 36px icon badge; interactive titleSuffix stays outside <h2>.
    render(
      renderCardHeader({
        icon: "mdi:fan",
        badgeTone: "fan",
        title: "Living",
        titleSuffix: html`<button type="button" class="hdr-suffix">Auto</button>`,
        trailing: html`<span class="hdr-trail">OK</span>`,
      }),
      host,
    );
    expect(host.querySelector(".mv-card-header .mv-icon-badge.is-fan ha-icon")).not.toBeNull();
    const h2 = queryRequired<HTMLElement>(host, ".mv-card-header h2.mv-card-title");
    expect(h2.textContent?.trim()).toBe("Living");
    expect(h2.querySelector(".hdr-suffix")).toBeNull();
    expect(host.querySelector(".mv-card-header-start .hdr-suffix")?.textContent).toBe("Auto");
    expect(host.querySelector(".hdr-trail")?.textContent).toBe("OK");

    // Explicit heading: false renders a <div> title and custom iconContent mounts inside the badge.
    render(
      renderCardHeader({
        iconContent: html`<span class="custom-rotor">R</span>`,
        badgeTone: "off",
        title: "Plain",
        heading: false,
      }),
      host,
    );
    expect(host.querySelector(".mv-card-header h2")).toBeNull();
    expect(host.querySelector(".mv-card-header div.mv-card-title")?.textContent).toContain("Plain");
    expect(host.querySelector(".mv-icon-badge.is-off .custom-rotor")?.textContent).toBe("R");

    // Blank title omits <h2> even with titleSuffix to avoid emitting an empty heading landmark.
    render(
      renderCardHeader({
        icon: "   ",
        title: "   ",
        titleSuffix: html`<span class="hdr-suffix">Badge</span>`,
      }),
      host,
    );
    expect(host.querySelector(".mv-card-header h2")).toBeNull();
    expect(host.querySelector(".mv-card-header .mv-icon-badge")).toBeNull();
    expect(host.querySelector(".mv-card-header-start .hdr-suffix")?.textContent).toBe("Badge");
  });

  it("renders accessible dropdown menus and handles Arrow/Home/End/Escape/Tab keyboard navigation", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);
    const trigger = document.createElement("button");
    document.body.appendChild(trigger);
    const triggerFocus = vi.spyOn(trigger, "focus");
    const onSelectAuto = vi.fn();
    const onClose = vi.fn();

    // Closed menu renders nothing.
    render(
      renderMenuPanel({
        open: false,
        items: [{ label: "Auto", onSelect: onSelectAuto }],
      }),
      host,
    );
    expect(host.querySelector(".mv-menu-panel")).toBeNull();

    // Open menu renders items, active radio state, meta, divider, safe link, and footer.
    render(
      renderMenuPanel({
        open: true,
        ariaLabel: "Operation mode",
        align: "start",
        extraClass: "custom-menu",
        onClose,
        restoreFocusTo: trigger,
        items: [
          {
            label: "Auto",
            icon: "mdi:auto-fix",
            meta: "CO₂",
            active: true,
            onSelect: onSelectAuto,
          },
          { label: "Disabled option", disabled: true },
          { label: "   " },
          "divider",
          { label: "Manual", icon: "mdi:hand-back-right", active: false },
          { label: "Studio", icon: "mdi:open-in-new", href: "/meltem/cross-vent" },
          { label: "Blocked link", href: "javascript:alert(1)" },
        ],
        footer: html`<span>Hint</span>`,
      }),
      host,
    );

    const panel = queryRequired<HTMLElement>(host, ".mv-menu-panel.is-align-start.custom-menu");
    expect(panel.getAttribute("role")).toBe("menu");
    expect(panel.getAttribute("aria-label")).toBe("Operation mode");
    expect(panel.querySelector("hr.mv-menu-divider[aria-hidden='true']")).not.toBeNull();
    expect(panel.querySelector(".mv-menu-footer")?.textContent).toBe("Hint");

    const items = Array.from(panel.querySelectorAll<HTMLElement>(".mv-menu-item"));
    expect(items).toHaveLength(5);
    expect(items[0]?.classList.contains("is-active")).toBe(true);
    expect(items[0]?.getAttribute("role")).toBe("menuitemradio");
    expect(items[0]?.getAttribute("aria-checked")).toBe("true");
    expect(items[0]?.querySelector(".mv-menu-item-meta")?.textContent).toBe("CO₂");
    expect((items[1] as HTMLButtonElement).disabled).toBe(true);
    expect(items[3]?.tagName).toBe("A");
    expect(items[3]?.getAttribute("href")).toBe("/meltem/cross-vent");
    // Unsafe href falls back safely to a plain button rather than an <a>.
    expect(items[4]?.tagName).toBe("BUTTON");

    items[0]?.click();
    expect(onSelectAuto).toHaveBeenCalledOnce();

    // Keyboard navigation skips disabled items and wraps around on ArrowDown / ArrowUp / Home / End.
    items[0]?.focus();
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(items[2]);
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "End", bubbles: true }));
    expect(document.activeElement).toBe(items[4]);
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true }));
    expect(document.activeElement).toBe(items[0]);
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true }));
    expect(document.activeElement).toBe(items[4]);
    panel.dispatchEvent(new KeyboardEvent("keydown", { key: "Home", bubbles: true }));
    expect(document.activeElement).toBe(items[0]);

    // Escape closes and restores focus to trigger; Tab closes without preventing default.
    const escEv = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
    panel.dispatchEvent(escEv);
    expect(escEv.defaultPrevented).toBe(true);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(triggerFocus).toHaveBeenCalledOnce();

    const tabEv = new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true });
    panel.dispatchEvent(tabEv);
    expect(tabEv.defaultPrevented).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(2);

    // Unhandled / modified / empty-container keys return false cleanly.
    expect(
      handleMenuKeydown(new KeyboardEvent("keydown", { key: "ArrowDown", ctrlKey: true }), {
        container: panel,
      }),
    ).toBe(false);
    expect(
      handleMenuKeydown(new KeyboardEvent("keydown", { key: "a" }), { container: panel }),
    ).toBe(false);
    expect(
      handleMenuKeydown(new KeyboardEvent("keydown", { key: "ArrowDown" }), { container: null }),
    ).toBe(false);
    expect(
      handleMenuKeydown(new KeyboardEvent("keydown", { key: "ArrowDown" }), {
        container: document.createElement("div"),
      }),
    ).toBe(false);
  });

  it("blocks backslash and protocol-relative menu hrefs and enforces rel on external menu links", () => {
    const host = document.createElement("div");
    document.body.appendChild(host);

    render(
      renderMenuPanel({
        open: true,
        ariaLabel: "Navigation links",
        items: [
          { label: "Internal", href: "/meltem/cross-vent" },
          { label: "External HTTPS", href: "https://example.com/docs" },
          { label: "External HTTP", href: "http://example.com/help" },
          { label: "Leading slash backslash", href: "/\\evil.example" },
          { label: "Protocol relative", href: "//evil.example" },
          { label: "Double backslash", href: "\\\\evil.example" },
          { label: "External backslash", href: "https://example.com\\foo" },
        ],
      }),
      host,
    );

    const items = Array.from(host.querySelectorAll<HTMLElement>(".mv-menu-item"));
    expect(items).toHaveLength(7);

    // Root-relative internal link renders <a> without external rel.
    expect(items[0]?.tagName).toBe("A");
    expect(items[0]?.getAttribute("href")).toBe("/meltem/cross-vent");
    expect(items[0]?.hasAttribute("rel")).toBe(false);

    // Valid external links render <a> with rel="noopener noreferrer".
    expect(items[1]?.tagName).toBe("A");
    expect(items[1]?.getAttribute("href")).toBe("https://example.com/docs");
    expect(items[1]?.getAttribute("rel")).toBe("noopener noreferrer");

    expect(items[2]?.tagName).toBe("A");
    expect(items[2]?.getAttribute("href")).toBe("http://example.com/help");
    expect(items[2]?.getAttribute("rel")).toBe("noopener noreferrer");

    // Backslash and protocol-relative URLs fall back safely to <button>.
    for (const idx of [3, 4, 5, 6]) {
      expect(items[idx]?.tagName).toBe("BUTTON");
      expect(items[idx]?.hasAttribute("href")).toBe(false);
    }
  });

  it("renders static and interactive alert rows with severity fallbacks", () => {
    const host = document.createElement("div");

    expect(alertSeverityIcon("error")).toBe("mdi:alert-circle-outline");
    expect(alertSeverityIcon("warning")).toBe("mdi:alert-outline");
    expect(alertSeverityIcon("info")).toBe("mdi:information-outline");
    expect(alertSeverityIcon("critical")).toBe("mdi:information-outline");
    expect(alertSeverityIcon(null)).toBe("mdi:information-outline");

    render(
      renderAlertRow({
        severity: "warning",
        title: "Frost",
        detail: "Paused",
        extraClass: "extra-alert",
        titleClass: "custom-title",
        role: "alert",
        action: html`<span class="row-act">Fix</span>`,
      }),
      host,
    );
    const warnRow = queryRequired<HTMLElement>(
      host,
      "div.mv-alert-row.sev-warning.extra-alert[role='alert']",
    );
    expect(warnRow.querySelector(".custom-title")?.textContent).toBe("Frost");
    expect(warnRow.querySelector(".mv-alert-row-detail")?.textContent).toBe("Paused");
    expect(warnRow.querySelector(".row-act")?.textContent).toBe("Fix");

    render(
      renderAlertRow({
        severity: "unknown" as AlertSeverity,
        icon: "   ",
        title: "Note",
        detail: "   ",
        extraClass: "   ",
        titleClass: "   ",
        role: "   ",
      }),
      host,
    );
    const fallbackRow = queryRequired<HTMLElement>(host, "div.mv-alert-row.sev-info");
    expect(fallbackRow.hasAttribute("role")).toBe(false);
    expect(fallbackRow.querySelector(".mv-alert-row-icon")?.getAttribute("icon")).toBe(
      "mdi:information-outline",
    );
    expect(fallbackRow.querySelector(".mv-alert-row-title")?.textContent).toBe("Note");
    expect(fallbackRow.querySelector(".mv-alert-row-detail")).toBeNull();

    // Interactive button alert row uses phrasing <span class="mv-alert-row-text"> and fires onClick.
    const onAlertClick = vi.fn();
    render(
      renderAlertRow({
        severity: "error",
        icon: "mdi:lan-disconnect",
        title: "Unit offline",
        detail: "Check gateway",
        role: "status",
        onClick: onAlertClick,
        action: html`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`,
      }),
      host,
    );
    const alertBtn = queryRequired<HTMLButtonElement>(host, "button.mv-alert-row.sev-error");
    expect(alertBtn.type).toBe("button");
    expect(alertBtn.hasAttribute("role")).toBe(false);
    expect(alertBtn.querySelector("span.mv-alert-row-text")).not.toBeNull();
    expect(alertBtn.querySelector("div")).toBeNull();
    expect(alertBtn.querySelector(".mv-alert-row-icon")?.getAttribute("icon")).toBe(
      "mdi:lan-disconnect",
    );
    expect(alertBtn.querySelector(".mv-drill-icon")).not.toBeNull();
    alertBtn.click();
    expect(onAlertClick).toHaveBeenCalledOnce();

    render(
      renderAlertRow({ severity: "warning", title: "Filter due", onClick: onAlertClick }),
      host,
    );
    expect(host.querySelector("button.mv-alert-row.sev-warning")?.textContent).toContain(
      "Filter due",
    );

    // Detail-only alert row omits empty title span; fully blank alert row renders nothing.
    render(renderAlertRow({ severity: "info", title: "   ", detail: "Detail only" }), host);
    expect(host.querySelector(".mv-alert-row-title")).toBeNull();
    expect(host.querySelector(".mv-alert-row-detail")?.textContent).toBe("Detail only");

    render(renderAlertRow({ severity: "info", title: "   ", onClick: onAlertClick }), host);
    expect(host.querySelector(".mv-alert-row")).toBeNull();
  });

  it("validates chipToneClass and renders polymorphic entity chips", () => {
    const host = document.createElement("div");

    // chipToneClass validates against known CSS modifiers and ignores unknown/prototype keys.
    expect(chipToneClass("neutral")).toBe("");
    expect(chipToneClass(undefined)).toBe("");
    expect(chipToneClass(null)).toBe("");
    expect(chipToneClass("")).toBe("");
    expect(chipToneClass("   " as ChipToneOption)).toBe("");
    expect(chipToneClass(" warn " as ChipToneOption)).toBe(" is-warn");
    expect(chipToneClass("ok")).toBe(" is-ok");
    expect(chipToneClass("error")).toBe(" is-error");
    expect(chipToneClass("info")).toBe(" is-info");
    expect(chipToneClass("subtle")).toBe(" is-subtle");
    expect(chipToneClass("muted")).toBe(" is-muted");
    expect(chipToneClass("intensive")).toBe(" is-intensive");
    expect(chipToneClass("bogus" as ChipToneOption)).toBe("");
    expect(chipToneClass("toString" as ChipToneOption)).toBe("");

    // Entity-backed chip renders <button> and dispatches trimmed hass-more-info.
    const moreInfo = captureEvents<{ entityId: string }>(host, "hass-more-info");
    render(
      renderEntityChip(host, {
        entityId: "  sensor.co2  ",
        icon: "mdi:molecule-co2",
        label: "820 ppm",
        tone: "warn",
        compact: true,
        muted: true,
        extraClass: "extra-chip",
        title: "CO2",
        ariaLabel: "Open CO2",
      }),
      host,
    );
    const chipBtn = queryRequired<HTMLButtonElement>(
      host,
      "button.mv-chip.is-compact.is-muted.is-warn.extra-chip",
    );
    expect(chipBtn.type).toBe("button");
    expect(chipBtn.getAttribute("title")).toBe("CO2");
    expect(chipBtn.getAttribute("aria-label")).toBe("Open CO2");
    chipBtn.click();
    expect(moreInfo.events).toEqual([{ entityId: "sensor.co2" }]);

    // Explicit onClick overrides hass-more-info and supports TemplateResult labels + trailing slot.
    moreInfo.clear();
    const customClick = vi.fn();
    render(
      renderEntityChip(host, {
        entityId: "sensor.ignored",
        label: html`<span class="rich-label">Action</span>`,
        onClick: customClick,
        title: "   ",
        ariaLabel: "   ",
        trailing: html`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`,
      }),
      host,
    );
    const actionChip = queryRequired<HTMLButtonElement>(host, "button.mv-chip");
    expect(actionChip.hasAttribute("title")).toBe(false);
    expect(actionChip.hasAttribute("aria-label")).toBe(false);
    expect(actionChip.querySelector(".rich-label")?.textContent).toBe("Action");
    expect(actionChip.querySelector(".mv-drill-icon")).not.toBeNull();
    actionChip.click();
    expect(customClick).toHaveBeenCalledOnce();
    expect(moreInfo.events).toEqual([]);

    // Static span chip: whitespace entityId degrades to <span>, omits invalid aria-label,
    // deduplicates is-muted, and omits empty icon/label spans.
    render(
      renderEntityChip(host, {
        entityId: "   ",
        icon: "   ",
        label: "Static",
        tone: "muted",
        muted: true,
        extraClass: "   ",
        title: "Static tip",
        ariaLabel: "Should not appear on generic span",
      }),
      host,
    );
    const staticChip = queryRequired<HTMLSpanElement>(host, "span.mv-chip.is-muted");
    expect(staticChip.className).toBe("mv-chip is-muted");
    expect(staticChip.getAttribute("title")).toBe("Static tip");
    expect(staticChip.hasAttribute("aria-label")).toBe(false);
    expect(staticChip.querySelector("ha-icon")).toBeNull();
    expect(staticChip.textContent?.trim()).toBe("Static");

    render(renderEntityChip(host, { icon: "mdi:fan", label: "   " }), host);
    const iconOnlyChip = queryRequired<HTMLSpanElement>(host, "span.mv-chip");
    expect(iconOnlyChip.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:fan");
    expect(iconOnlyChip.querySelector("span")).toBeNull();

    // Embedded tooltip inside interactive pill renders non-nested composite button + sibling <mv-tooltip>.
    moreInfo.clear();
    render(
      renderEntityChip(host, {
        entityId: "sensor.living_mold_risk",
        icon: "mdi:water-alert-outline",
        label: "Elevated moisture",
        tone: "warn",
        compact: true,
        tooltip: { text: "Extract air 66%", label: "Elevated moisture", position: "bottom" },
      }),
      host,
    );
    const compositeChip = queryRequired<HTMLSpanElement>(
      host,
      "span.mv-chip.is-compact.is-warn.has-tip.is-interactive",
    );
    const mainBtn = queryRequired<HTMLButtonElement>(compositeChip, "button.mv-chip-main");
    const tipEl = queryRequired<MeltemTooltip>(compositeChip, "mv-tooltip.mv-chip-tip");
    expect(tipEl.closest("button")).toBeNull();
    expect(tipEl.text).toBe("Extract air 66%");
    expect(tipEl.label).toBe("Elevated moisture");
    expect(tipEl.position).toBe("bottom");
    mainBtn.click();
    expect(moreInfo.events).toEqual([{ entityId: "sensor.living_mold_risk" }]);

    // Embedded tooltip inside static pill renders static span + sibling <mv-tooltip>; blank tooltip is omitted.
    render(
      renderEntityChip(host, {
        icon: "mdi:alert-outline",
        label: "1/3 mismatch",
        tone: "warn",
        tooltip: { text: "Bathroom differed", label: "1/3 mismatch" },
      }),
      host,
    );
    const staticTipChip = queryRequired<HTMLSpanElement>(host, "span.mv-chip.is-warn.has-tip");
    expect(staticTipChip.classList.contains("is-interactive")).toBe(false);
    expect(staticTipChip.querySelector("button.mv-chip-main")).toBeNull();
    expect(queryRequired<MeltemTooltip>(staticTipChip, "mv-tooltip.mv-chip-tip").position).toBe(
      "top",
    );

    render(
      renderEntityChip(host, {
        label: "No tip",
        tooltip: { text: "   ", label: "Ignored" },
      }),
      host,
    );
    expect(host.querySelector("mv-tooltip")).toBeNull();
    expect(queryRequired<HTMLSpanElement>(host, "span.mv-chip").classList.contains("has-tip")).toBe(
      false,
    );
  });

  it("renders clickable coupling brackets across linked, split, locked, and disabled states", () => {
    const host = document.createElement("div");
    const onToggle = vi.fn();

    render(
      renderCouplingBracket({
        linked: true,
        ariaLabel: "Link supply and extract air",
        title: "Linked — Link supply and extract air",
        extraClass: "mv-custom-bracket",
        onClick: onToggle,
      }),
      host,
    );
    const linkedBtn = queryRequired<HTMLButtonElement>(
      host,
      'button.mv-coupling-bracket.is-linked.mv-custom-bracket[role="switch"]',
    );
    expect(linkedBtn.getAttribute("aria-checked")).toBe("true");
    expect(linkedBtn.hasAttribute("aria-disabled")).toBe(false);
    expect(linkedBtn.getAttribute("aria-label")).toBe("Link supply and extract air");
    expect(linkedBtn.getAttribute("title")).toBe("Linked — Link supply and extract air");
    expect(linkedBtn.querySelectorAll(".mv-coupling-arm.is-linked")).toHaveLength(2);
    expect(linkedBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:link-variant");
    linkedBtn.click();
    expect(onToggle).toHaveBeenCalledOnce();

    render(
      renderCouplingBracket({
        linked: false,
        ariaLabel: "Link supply and extract air",
        onClick: onToggle,
      }),
      host,
    );
    const splitBtn = queryRequired<HTMLButtonElement>(host, "button.mv-coupling-bracket.is-split");
    expect(splitBtn.getAttribute("aria-checked")).toBe("false");
    expect(splitBtn.getAttribute("title")).toBe("Link supply and extract air");
    expect(splitBtn.querySelector(".mv-coupling-arm.is-supply")).not.toBeNull();
    expect(splitBtn.querySelector(".mv-coupling-arm.is-extract")).not.toBeNull();
    expect(splitBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:link-variant-off");

    render(
      renderCouplingBracket({
        linked: true,
        locked: true,
        disabled: true,
        ariaLabel: "   ",
        title: "   ",
        extraClass: "   ",
        onClick: onToggle,
      }),
      host,
    );
    const lockedBtn = queryRequired<HTMLButtonElement>(
      host,
      "button.mv-coupling-bracket.is-linked.is-locked",
    );
    expect(lockedBtn.disabled).toBe(true);
    expect(lockedBtn.getAttribute("aria-disabled")).toBe("true");
    expect(lockedBtn.hasAttribute("aria-label")).toBe(false);
    expect(lockedBtn.hasAttribute("title")).toBe(false);
    expect(lockedBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:lock-outline");
  });

  it("renders accessible external links with strict http/https URL validation", () => {
    const host = document.createElement("div");

    // Valid https URL with trimmed fields, newTabLabel aria-label, extraClass, and decorative icon.
    render(
      renderExternalLink({
        href: "  https://github.com/sponsors/manndreas  ",
        label: "  GitHub Sponsors  ",
        newTabLabel: "  opens in a new tab  ",
        extraClass: "  custom-ext  ",
      }),
      host,
    );
    const httpsLink = queryRequired<HTMLAnchorElement>(host, "a.mv-ext-link.custom-ext");
    expect(httpsLink.className).toBe("mv-ext-link custom-ext");
    expect(httpsLink.getAttribute("href")).toBe("https://github.com/sponsors/manndreas");
    expect(httpsLink.getAttribute("target")).toBe("_blank");
    expect(httpsLink.getAttribute("rel")).toBe("noopener noreferrer");
    expect(httpsLink.getAttribute("aria-label")).toBe("GitHub Sponsors (opens in a new tab)");
    const labelSpan = queryRequired<HTMLSpanElement>(httpsLink, "span");
    expect(labelSpan.className).toBe("");
    expect(labelSpan.textContent).toBe("GitHub Sponsors");
    const extIcon = queryRequired<HTMLElement>(httpsLink, "ha-icon.mv-ext-link-icon");
    expect(extIcon.getAttribute("icon")).toBe("mdi:open-in-new");
    expect(extIcon.getAttribute("aria-hidden")).toBe("true");

    // Valid http URL (case-insensitive scheme) without newTabLabel or extraClass omits aria-label.
    render(
      renderExternalLink({
        href: "HTTP://example.com/docs?ref=meltem",
        label: "Docs",
      }),
      host,
    );
    const httpLink = queryRequired<HTMLAnchorElement>(host, "a.mv-ext-link");
    expect(httpLink.className).toBe("mv-ext-link");
    expect(httpLink.getAttribute("href")).toBe("HTTP://example.com/docs?ref=meltem");
    expect(httpLink.hasAttribute("aria-label")).toBe(false);

    // Whitespace-only newTabLabel and extraClass are omitted cleanly.
    render(
      renderExternalLink({
        href: "https://ko-fi.com/manndreas",
        label: "Ko-fi",
        newTabLabel: "   ",
        extraClass: "   ",
      }),
      host,
    );
    const kofiLink = queryRequired<HTMLAnchorElement>(host, "a.mv-ext-link");
    expect(kofiLink.className).toBe("mv-ext-link");
    expect(kofiLink.hasAttribute("aria-label")).toBe(false);

    // Reject empty, whitespace, relative, protocol-relative, unsafe schemes, malformed URLs, control chars, and blank labels.
    const invalidUrls = [
      "",
      "   ",
      "/config/repairs",
      "room-slave-2",
      "//github.com/sponsors/manndreas",
      "javascript:alert(1)",
      "JAVASCRIPT:void(0)",
      "java\tscript:alert(1)",
      "data:text/html,<script>alert(1)</script>",
      "mailto:test@example.com",
      "https:no-slashes.example",
      "https://",
      "http://:invalid",
      "https://example.com/\npath",
      "https://example.com/\r\npath",
      "https://example.com\t",
      "https://example.com\\foo",
      "http://example.com\\bar",
      "/\\evil.example",
      "\\\\evil.example",
      "\u0000https://example.com",
      "\u001fhttps://example.com",
    ];
    for (const href of invalidUrls) {
      expect(renderExternalLink({ href, label: "Support" }), `should reject "${href}"`).toBe(
        nothing,
      );
    }
    render(renderExternalLink({ href: "https://example.com\\foo", label: "Support" }), host);
    expect(host.querySelector("a")).toBeNull();
    expect(renderExternalLink({ href: "https://ko-fi.com/manndreas", label: "" })).toBe(nothing);
    expect(renderExternalLink({ href: "https://ko-fi.com/manndreas", label: "   " })).toBe(nothing);
    expect(renderExternalLink({ href: null as unknown as string, label: "Support" })).toBe(nothing);
    expect(
      renderExternalLink({
        href: "https://ko-fi.com/manndreas",
        label: undefined as unknown as string,
      }),
    ).toBe(nothing);
  });

  it("renders action error boxes with optional retry and text or icon-only dismiss controls", () => {
    expect(
      renderActionErrorBox({
        message: "   ",
        dismissLabel: "Close",
        onDismiss: vi.fn(),
      }),
    ).toBe(nothing);

    const host = document.createElement("div");
    document.body.appendChild(host);
    const onRetry = vi.fn();
    const onDismiss = vi.fn();

    render(
      renderActionErrorBox({
        message: "Write failed",
        actionsClass: "us-error-actions",
        retry: {
          label: "Retry",
          onRetry,
          busy: true,
          disabled: false,
          extraClass: "mv-house-retry-remaining",
          dataAction: "retry-remaining",
        },
        dismissLabel: "Close",
        onDismiss,
        dismissIconOnly: true,
        dismissDataAction: "dismiss-error",
      }),
      host,
    );

    const box = queryRequired<HTMLElement>(host, ".mv-error-box");
    expect(box.getAttribute("role")).toBeNull();
    expect(box.textContent).toContain("Write failed");
    const retryBtn = queryRequired<HTMLButtonElement>(box, 'button[data-action="retry-remaining"]');
    expect(retryBtn.classList.contains("mv-house-retry-remaining")).toBe(true);
    expect(retryBtn.getAttribute("aria-busy")).toBe("true");
    retryBtn.click();
    expect(onRetry).toHaveBeenCalledTimes(1);

    const dismissBtn = queryRequired<HTMLButtonElement>(box, 'button[data-action="dismiss-error"]');
    expect(dismissBtn.getAttribute("aria-label")).toBe("Close");
    expect(dismissBtn.querySelector('ha-icon[icon="mdi:close"]')).not.toBeNull();
    dismissBtn.click();
    expect(onDismiss).toHaveBeenCalledTimes(1);

    // Default (omitted dismissIconOnly) renders X icon; explicit dismissIconOnly: false renders labeled text button.
    render(
      renderActionErrorBox({
        message: "Partial failure",
        role: "alert",
        dismissLabel: "Dismiss",
        onDismiss,
      }),
      host,
    );
    expect(queryRequired<HTMLElement>(host, ".mv-error-box").getAttribute("role")).toBe("alert");
    expect(host.querySelectorAll("button.mv-retry-btn")).toHaveLength(1);
    const defaultDismissBtn = queryRequired<HTMLButtonElement>(host, "button.mv-retry-btn");
    expect(defaultDismissBtn.getAttribute("aria-label")).toBe("Dismiss");
    expect(defaultDismissBtn.querySelector('ha-icon[icon="mdi:close"]')).not.toBeNull();

    render(
      renderActionErrorBox({
        message: "Partial failure",
        role: "alert",
        dismissLabel: "Dismiss",
        dismissIconOnly: false,
        onDismiss,
      }),
      host,
    );
    expect(queryRequired<HTMLButtonElement>(host, "button.mv-retry-btn").textContent).toContain(
      "Dismiss",
    );
  });
});
