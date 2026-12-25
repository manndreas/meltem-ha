import { html, nothing, render } from "lit";
import { describe, expect, it, vi } from "vitest";

import "../src/components/airflow_slider.ts";
import "../src/components/tooltip.ts";
import {
  alertSeverityIcon,
  type ChipToneOption,
  chipToneClass,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderCardSkeleton,
  renderDismissibleErrorBox,
  renderEmptyState,
  renderEntityChip,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../src/cards/chrome.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import type { AlertSeverity } from "../src/types.ts";
import { settle } from "./helpers/hass.ts";

describe("<mv-tooltip>", () => {
  it("opens on click/hover/focus, pins on click, flips/clamps to viewport, and closes cleanly", async () => {
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.text = "Balanced airflow info";
    tip.label = "Airflow info";
    document.body.appendChild(tip);
    await settle(tip);

    const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
    const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
    expect(btn).not.toBeNull();
    expect(bubble?.classList.contains("is-open")).toBe(false);

    // Mock viewport overflow on top and right edges to exercise flip + clamping.
    vi.spyOn(bubble!, "getBoundingClientRect").mockReturnValue({
      top: 2,
      bottom: 42,
      left: 300,
      right: window.innerWidth + 30,
      width: 180,
      height: 40,
      x: 300,
      y: 2,
      toJSON: () => ({}),
    });

    btn!.dispatchEvent(new MouseEvent("mouseenter"));
    await settle(tip);
    expect(bubble?.classList.contains("is-open")).toBe(true);
    expect(bubble?.classList.contains("is-bottom")).toBe(true);

    btn!.dispatchEvent(new MouseEvent("mouseleave"));
    await settle(tip);
    expect(bubble?.classList.contains("is-open")).toBe(false);

    btn!.dispatchEvent(new FocusEvent("focus"));
    await settle(tip);
    expect(bubble?.classList.contains("is-open")).toBe(true);
    btn!.dispatchEvent(new FocusEvent("blur"));
    await settle(tip);
    expect(bubble?.classList.contains("is-open")).toBe(false);

    // Bottom tooltip overflowing bottom and left edges flips upward and shifts right.
    tip.position = "bottom";
    vi.spyOn(bubble!, "getBoundingClientRect").mockReturnValue({
      top: window.innerHeight - 10,
      bottom: window.innerHeight + 30,
      left: -20,
      right: 120,
      width: 140,
      height: 40,
      x: -20,
      y: window.innerHeight - 10,
      toJSON: () => ({}),
    });

    btn!.click();
    await settle(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("true");
    expect(bubble?.classList.contains("is-top")).toBe(true);
    // While pinned, mouseleave and blur keep tooltip open.
    btn!.dispatchEvent(new MouseEvent("mouseleave"));
    btn!.dispatchEvent(new FocusEvent("blur"));
    await settle(tip);
    expect(bubble?.classList.contains("is-open")).toBe(true);

    // Second click unpins and closes; Enter/Space stops propagation.
    const parentKey = vi.fn();
    document.body.addEventListener("keydown", parentKey);
    btn!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(parentKey).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", parentKey);

    btn!.click();
    await settle(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await settle(tip);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await settle(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await settle(tip);
    tip.close();
    await settle(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await settle(tip);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await settle(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await settle(tip);
    tip.text = "";
    await settle(tip);
    expect(tip.shadowRoot?.querySelector("button")).toBeNull();
  });

  it("dismisses a pinned tooltip on keyboard Tab / external blur and re-clamps on resize", async () => {
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.text = "Detailed explanation";
    tip.label = "Info";
    const externalBtn = document.createElement("button");
    document.body.append(tip, externalBtn);
    await settle(tip);

    const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
    const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
    expect(btn).not.toBeNull();
    expect(bubble).not.toBeNull();
    if (!btn || !bubble) return;
    const rectSpy = vi.spyOn(bubble, "getBoundingClientRect").mockReturnValue({
      top: 100,
      bottom: 140,
      left: 100,
      right: 260,
      width: 160,
      height: 40,
      x: 100,
      y: 100,
      toJSON: () => ({}),
    });

    // Pin via click, then trigger window resize with overflow to verify dynamic reclamp.
    btn.click();
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    rectSpy.mockReturnValue({
      top: 100,
      bottom: 140,
      left: window.innerWidth - 100,
      right: window.innerWidth + 40,
      width: 140,
      height: 40,
      x: window.innerWidth - 100,
      y: 100,
      toJSON: () => ({}),
    });
    window.dispatchEvent(new Event("resize"));
    expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-48px");

    // Keyboard Tab keydown closes pinned tooltip.
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Focus moving via blur to an external element also closes a pinned tooltip.
    btn.click();
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    btn.dispatchEvent(new FocusEvent("blur", { relatedTarget: externalBtn }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("handles hover+focus composition, slotted light-DOM children, and non-composed pointerdown", async () => {
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.text = "  Slotted tooltip text  ";
    tip.label = "   ";
    const slottedIcon = document.createElement("span");
    slottedIcon.textContent = "!";
    tip.appendChild(slottedIcon);
    document.body.appendChild(tip);
    await settle(tip);

    const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
    const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
    expect(btn).not.toBeNull();
    expect(bubble).not.toBeNull();
    if (!btn || !bubble) return;

    // Whitespace-only label falls back to "Info"; bubble text is trimmed.
    expect(btn.getAttribute("aria-label")).toBe("Info");
    expect(bubble.textContent?.trim()).toBe("Slotted tooltip text");

    // Moving pointer from bubble onto slotted light-DOM child or shadow button keeps tooltip open.
    btn.dispatchEvent(new MouseEvent("mouseenter"));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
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

    // Pinned pointerdown inside tooltip (slotted child or bubble) stays open; outside closes.
    btn.click();
    await settle(tip);
    slottedIcon.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    bubble.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Non-string/whitespace-only text renders nothing and closes cleanly.
    btn.click();
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(true);
    tip.text = "   ";
    await settle(tip);
    expect(tip.hasAttribute("data-open")).toBe(false);
    expect(tip.shadowRoot?.querySelector("button")).toBeNull();
  });

  it("ignores IME composing, repeated, defaultPrevented, and modified Escape or trigger keys", async () => {
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.text = "Keyboard guards";
    tip.label = "Keyboard info";
    document.body.appendChild(tip);
    await settle(tip);

    const btn = tip.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
    const bubble = tip.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
    expect(btn).not.toBeNull();
    expect(bubble).not.toBeNull();
    if (!btn || !bubble) return;

    btn.click();
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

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

    // Composing or modified trigger keys propagate across Shadow DOM and do not dismiss.
    const parentKey = vi.fn();
    document.body.addEventListener("keydown", parentKey);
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
    expect(parentKey).toHaveBeenCalledTimes(2);
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);

    // Unmodified Space stops propagation; Shift+Tab still closes the tooltip.
    parentKey.mockClear();
    btn.dispatchEvent(new KeyboardEvent("keydown", { key: " ", bubbles: true, composed: true }));
    expect(parentKey).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", parentKey);

    btn.dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", shiftKey: true, bubbles: true }));
    await settle(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });

  it("cleans up listeners on disconnect, avoids detached leaks, and supports visualViewport, scroll, and short viewports", async () => {
    const vvTarget = new EventTarget();
    const fakeVisualViewport = Object.assign(vvTarget, {
      width: 320,
      height: 180,
      offsetLeft: 20,
      offsetTop: 10,
      pageLeft: 20,
      pageTop: 10,
      scale: 1,
      onresize: null,
      onscroll: null,
    });
    const origVvDesc = Object.getOwnPropertyDescriptor(window, "visualViewport");
    Object.defineProperty(window, "visualViewport", {
      value: fakeVisualViewport,
      configurable: true,
    });

    const addDocSpy = vi.spyOn(document, "addEventListener");
    const removeDocSpy = vi.spyOn(document, "removeEventListener");
    const vvAddSpy = vi.spyOn(fakeVisualViewport, "addEventListener");
    const vvRemoveSpy = vi.spyOn(fakeVisualViewport, "removeEventListener");

    try {
      // Detached tooltip must not attach global listeners when opened before connection.
      const detached = document.createElement("mv-tooltip") as MeltemTooltip;
      detached.text = "Detached info";
      detached.label = "Detached";
      // Trigger internal open via property/update after rendering only once connected.
      addDocSpy.mockClear();
      document.body.appendChild(detached);
      await settle(detached);
      const btn = detached.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tip-btn");
      const bubble = detached.shadowRoot?.querySelector<HTMLElement>("[role='tooltip']");
      expect(btn).not.toBeNull();
      expect(bubble).not.toBeNull();
      if (!btn || !bubble) return;

      const hostRectSpy = vi.spyOn(detached, "getBoundingClientRect").mockReturnValue({
        top: 110,
        bottom: 128,
        left: 260,
        right: 278,
        width: 18,
        height: 18,
        x: 260,
        y: 110,
        toJSON: () => ({}),
      });
      const bubbleRectSpy = vi.spyOn(bubble, "getBoundingClientRect").mockReturnValue({
        top: -20,
        bottom: 100,
        left: 190,
        right: 332.4,
        width: 142.4,
        height: 120,
        x: 190,
        y: -20,
        toJSON: () => ({}),
      });

      // Short viewport: top overflows, but spaceAbove (100px) > spaceBelow (62px), so stays top;
      // fractional right overflow (332.4 > 340 - 8 = 332) clamps strictly inward to -1px.
      btn.click();
      await settle(detached);
      expect(detached.hasAttribute("data-open")).toBe(true);
      expect(bubble.classList.contains("is-top")).toBe(true);
      expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("-1px");
      expect(vvAddSpy).toHaveBeenCalledWith("resize", expect.any(Function), { passive: true });
      expect(vvAddSpy).toHaveBeenCalledWith("scroll", expect.any(Function), { passive: true });

      // Scrolling trigger near top edge gives more room below -> flips to bottom, fractional left overflow -> +1px.
      hostRectSpy.mockReturnValue({
        top: 24,
        bottom: 42,
        left: 40,
        right: 58,
        width: 18,
        height: 18,
        x: 40,
        y: 24,
        toJSON: () => ({}),
      });
      bubbleRectSpy.mockReturnValue({
        top: -100,
        bottom: 17,
        left: 27.6,
        right: 170,
        width: 142.4,
        height: 117,
        x: 27.6,
        y: -100,
        toJSON: () => ({}),
      });
      document.dispatchEvent(new Event("scroll"));
      expect(bubble.classList.contains("is-bottom")).toBe(true);
      expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("1px");

      // Bottom position in short viewport: stays bottom when spaceBelow > spaceAbove, flips top when spaceAbove > spaceBelow.
      detached.position = "bottom";
      await settle(detached);
      expect(bubble.classList.contains("is-bottom")).toBe(true);

      hostRectSpy.mockReturnValue({
        top: 145,
        bottom: 163,
        left: 140,
        right: 158,
        width: 18,
        height: 18,
        x: 145,
        y: 145,
        toJSON: () => ({}),
      });
      fakeVisualViewport.dispatchEvent(new Event("scroll"));
      expect(bubble.classList.contains("is-top")).toBe(true);

      // Zero-size bubble resets placement/shift cleanly.
      bubbleRectSpy.mockReturnValue({
        top: 0,
        bottom: 0,
        left: 0,
        right: 0,
        width: 0,
        height: 0,
        x: 0,
        y: 0,
        toJSON: () => ({}),
      });
      fakeVisualViewport.dispatchEvent(new Event("resize"));
      expect(bubble.classList.contains("is-bottom")).toBe(true);
      expect(bubble.style.getPropertyValue("--mv-tip-shift")).toBe("0px");

      // Disconnecting while open detaches every document/window/visualViewport listener and clears data-open.
      removeDocSpy.mockClear();
      vvRemoveSpy.mockClear();
      detached.remove();
      expect(detached.hasAttribute("data-open")).toBe(false);
      expect(removeDocSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
      expect(removeDocSpy).toHaveBeenCalledWith("keydown", expect.any(Function), true);
      expect(removeDocSpy).toHaveBeenCalledWith("scroll", expect.any(Function), true);
      expect(vvRemoveSpy).toHaveBeenCalledWith("resize", expect.any(Function));
      expect(vvRemoveSpy).toHaveBeenCalledWith("scroll", expect.any(Function));

      // Opening while disconnected does not attach document listeners; reconnecting attaches them cleanly.
      addDocSpy.mockClear();
      btn.click();
      await settle(detached);
      expect(addDocSpy).not.toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
      document.body.appendChild(detached);
      await settle(detached);
      expect(addDocSpy).toHaveBeenCalledWith("pointerdown", expect.any(Function), true);
      expect(detached.hasAttribute("data-open")).toBe(true);
      detached.remove();
    } finally {
      addDocSpy.mockRestore();
      removeDocSpy.mockRestore();
      if (origVvDesc) {
        Object.defineProperty(window, "visualViewport", origVvDesc);
      } else {
        Object.defineProperty(window, "visualViewport", { value: null, configurable: true });
      }
    }
  });
});

describe("<mv-airflow-slider>", () => {
  it("emits preview on drag without committing until change, and handles tones/flags/clamping", async () => {
    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    slider.value = 30;
    slider.measured = 50;
    slider.max = 97;
    slider.softMax = 48;
    slider.autoModulated = true;
    slider.tone = "supply";
    slider.pending = true;
    slider.label = "Supply airflow";
    document.body.appendChild(slider);
    await settle(slider);

    const previewSpy = vi.fn();
    const commitSpy = vi.fn();
    slider.addEventListener("airflow-preview", (ev) =>
      previewSpy((ev as CustomEvent<{ value: number }>).detail.value),
    );
    slider.addEventListener("airflow-commit", (ev) =>
      commitSpy((ev as CustomEvent<{ value: number }>).detail.value),
    );

    const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
    expect(input).not.toBeNull();
    expect(input!.getAttribute("aria-valuetext")).toBe("30 m³/h");
    expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-soft-limit-zone")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-auto")).not.toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-pending")).not.toBeNull();

    // Drag updates preview only (Modbus safe: zero commit events during drag) and shows floating drag bubble.
    slider.overrideHint = "→ Manual";
    input!.value = "65";
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await settle(slider);
    expect(previewSpy).toHaveBeenCalledWith(65);
    expect(commitSpy).not.toHaveBeenCalled();
    const bubble = slider.shadowRoot?.querySelector(".mv-drag-bubble");
    expect(bubble?.textContent).toContain("65");
    expect(bubble?.textContent).toContain("→ Manual");

    // Release commits once and hides floating drag bubble.
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(commitSpy).toHaveBeenCalledWith(65);
    expect(slider.value).toBe(65);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();

    // Clicking a tick commits once; clicking current tick in manual mode is a no-op, while auto mode commits.
    commitSpy.mockClear();
    slider.autoModulated = false;
    slider.value = 40;
    await settle(slider);
    const tickBtns = Array.from(
      slider.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-tick") ?? [],
    );
    expect(tickBtns.length).toBeGreaterThanOrEqual(4);
    tickBtns.find((b) => b.textContent?.trim() === "40")?.click();
    expect(commitSpy).not.toHaveBeenCalled();
    tickBtns.find((b) => b.textContent?.trim() === "60")?.click();
    await settle(slider);
    expect(commitSpy).toHaveBeenCalledWith(60);

    commitSpy.mockClear();
    slider.autoModulated = true;
    await settle(slider);
    tickBtns.find((b) => b.textContent?.trim() === "60")?.click();
    expect(commitSpy).toHaveBeenCalledWith(60);

    // Clamps out-of-range values to model max (97 for M-WRG-S).
    input!.value = "120";
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    await settle(slider);
    expect(slider.value).toBe(97);

    // Disabled, hidden ticks, close measured value, and non-finite fallback bounds.
    slider.disabled = true;
    slider.showTicks = false;
    slider.measured = 0;
    slider.min = Number.NaN;
    slider.max = 0;
    slider.value = Number.NaN;
    await settle(slider);
    expect(slider.shadowRoot?.querySelector(".mv-ticks")).toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).toBeNull();
    expect(slider.shadowRoot?.querySelector(".mv-track-shell.is-disabled")).not.toBeNull();
  });

  it("debounces keyboard stepping commits and cancels draft on pointercancel", async () => {
    vi.useFakeTimers();
    try {
      const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
      slider.value = 30;
      slider.max = 100;
      document.body.appendChild(slider);
      await settle(slider);

      const commitSpy = vi.fn();
      const cancelSpy = vi.fn();
      slider.addEventListener("airflow-commit", (ev) =>
        commitSpy((ev as CustomEvent<{ value: number }>).detail.value),
      );
      slider.addEventListener("airflow-cancel", () => cancelSpy());

      const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
      expect(input).not.toBeNull();
      if (!input) return;
      // Multiple arrow steps only emit one debounced commit.
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "31";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "32";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      expect(commitSpy).not.toHaveBeenCalled();

      vi.advanceTimersByTime(450);
      expect(commitSpy).toHaveBeenCalledTimes(1);
      expect(commitSpy).toHaveBeenCalledWith(32);

      // Keyboard blur immediately flushes a pending keyboard commit; plain blur resets stepping.
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "35";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new Event("blur"));
      expect(commitSpy).toHaveBeenCalledWith(35);
      input.dispatchEvent(new Event("blur"));

      // Interrupted drag via pointercancel clears draft and emits airflow-cancel.
      input.dispatchEvent(new Event("pointerdown", { bubbles: true }));
      input.value = "70";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("pointercancel", { bubbles: true }));
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(slider.value).toBe(35);
    } finally {
      vi.useRealTimers();
    }
  });

  it("sanitizes input bounds, supports softMax === min, description, disabled guards, and cancelable commits", async () => {
    const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
    slider.value = 30;
    slider.min = Number.NaN;
    slider.max = 0;
    slider.step = -5;
    slider.softMax = 0;
    slider.invalid = true;
    slider.description = "Limited by frost protection";
    document.body.appendChild(slider);
    await settle(slider);

    const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
    expect(input).not.toBeNull();
    if (!input) return;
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

    // Rejected cancelable commit preserves authoritative `.value` and snaps input back.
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

    // Disabled slider ignores programmatic input/change/keydown/pointerdown/tick events.
    const commitSpy = vi.fn();
    const previewSpy = vi.fn();
    slider.addEventListener("airflow-commit", commitSpy);
    slider.addEventListener("airflow-preview", previewSpy);
    slider.disabled = true;
    await settle(slider);
    input.value = "121";
    input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
    input.dispatchEvent(new Event("pointerdown", { bubbles: true }));
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    const disabledTick = slider.shadowRoot?.querySelector<HTMLButtonElement>("button.mv-tick");
    disabledTick?.removeAttribute("disabled");
    disabledTick?.click();
    expect(previewSpy).not.toHaveBeenCalled();
    expect(commitSpy).not.toHaveBeenCalled();
  });

  it("handles Escape/Enter keyboard controls, blur-to-tick deduplication, and pointer-up without change", async () => {
    vi.useFakeTimers();
    try {
      const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
      slider.value = 30;
      slider.max = 100;
      document.body.appendChild(slider);
      await settle(slider);

      const commitSpy = vi.fn();
      const cancelSpy = vi.fn();
      const parentEscSpy = vi.fn();
      slider.addEventListener("airflow-commit", (ev) =>
        commitSpy((ev as CustomEvent<{ value: number }>).detail.value),
      );
      slider.addEventListener("airflow-cancel", () => cancelSpy());
      document.body.addEventListener("keydown", parentEscSpy);

      const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
      expect(input).not.toBeNull();
      if (!input) return;

      // Keyboard stepping aborted by Escape cancels pending commit, restores input, and stops propagation.
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "32";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await settle(slider);
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).not.toBeNull();

      // Modified Escape does not cancel the pending keyboard draft.
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
      );
      expect(cancelSpy).not.toHaveBeenCalled();

      const escEv = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      input.dispatchEvent(escEv);
      await settle(slider);
      expect(escEv.defaultPrevented).toBe(true);
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
      expect(input.value).toBe("30");
      vi.advanceTimersByTime(500);
      expect(commitSpy).not.toHaveBeenCalled();

      // Second Escape when no draft is active bubbles cleanly to enclosing listeners.
      parentEscSpy.mockClear();
      const idleEsc = new KeyboardEvent("keydown", {
        key: "Escape",
        bubbles: true,
        composed: true,
        cancelable: true,
      });
      input.dispatchEvent(idleEsc);
      expect(idleEsc.defaultPrevented).toBe(false);
      expect(parentEscSpy).toHaveBeenCalledTimes(1);
      document.body.removeEventListener("keydown", parentEscSpy);

      // Enter immediately flushes a pending keyboard commit without waiting for debounce.
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "34";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
      await settle(slider);
      expect(commitSpy).toHaveBeenCalledTimes(1);
      expect(commitSpy).toHaveBeenCalledWith(34);

      // Modified step keys do not arm keyboard debouncing (change commits immediately).
      commitSpy.mockClear();
      input.dispatchEvent(
        new KeyboardEvent("keydown", { key: "ArrowRight", altKey: true, bubbles: true }),
      );
      input.value = "40";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await settle(slider);
      expect(commitSpy).toHaveBeenCalledTimes(1);
      expect(commitSpy).toHaveBeenCalledWith(40);

      // Blurring from input onto a shadow tick button does not emit a duplicate commit before click.
      commitSpy.mockClear();
      cancelSpy.mockClear();
      const tickBtns = Array.from(
        slider.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-tick") ?? [],
      );
      const tick60 = tickBtns.find((b) => b.textContent?.trim() === "60");
      const tick40 = tickBtns.find((b) => b.textContent?.trim() === "40");
      expect(tick60).toBeDefined();
      expect(tick40).toBeDefined();

      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "42";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      input.dispatchEvent(new FocusEvent("blur", { relatedTarget: tick60 }));
      expect(commitSpy).not.toHaveBeenCalled();
      tick60!.click();
      await settle(slider);
      expect(commitSpy).toHaveBeenCalledTimes(1);
      expect(commitSpy).toHaveBeenCalledWith(60);

      // Clicking the already-current tick in manual mode cancels an active keyboard draft cleanly.
      commitSpy.mockClear();
      cancelSpy.mockClear();
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "62";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      tick60!.click();
      await settle(slider);
      expect(commitSpy).not.toHaveBeenCalled();
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();

      // Pointer drag that returns to start value (pointerup with no change) cancels draft cleanly.
      commitSpy.mockClear();
      cancelSpy.mockClear();
      const makePointerEv = (
        type: string,
        props: { pointerId?: number; pointerType?: string; button?: number },
      ) => Object.assign(new Event(type, { bubbles: true }), props);

      // Non-primary mouse button is ignored.
      input.dispatchEvent(
        makePointerEv("pointerdown", { pointerId: 9, pointerType: "mouse", button: 2 }),
      );
      input.dispatchEvent(
        makePointerEv("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0 }),
      );
      // Secondary pointerdown while active is ignored.
      input.dispatchEvent(
        makePointerEv("pointerdown", { pointerId: 2, pointerType: "touch", button: 0 }),
      );
      input.value = "80";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.value = "60";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      await settle(slider);
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).not.toBeNull();

      // Different pointerId on window does not end the active drag.
      window.dispatchEvent(makePointerEv("pointerup", { pointerId: 2 }));
      vi.advanceTimersByTime(10);
      expect(cancelSpy).not.toHaveBeenCalled();

      // Matching pointerup without change clears draft & emits airflow-cancel on next turn.
      window.dispatchEvent(makePointerEv("pointerup", { pointerId: 1 }));
      vi.advanceTimersByTime(0);
      await settle(slider);
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      expect(commitSpy).not.toHaveBeenCalled();
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();

      // Normal pointerup followed synchronously by change commits once with zero cancel.
      commitSpy.mockClear();
      cancelSpy.mockClear();
      input.dispatchEvent(makePointerEv("pointerdown", { pointerId: 3, pointerType: "touch" }));
      input.value = "72";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      window.dispatchEvent(makePointerEv("pointerup", { pointerId: 3 }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      vi.advanceTimersByTime(10);
      await settle(slider);
      expect(commitSpy).toHaveBeenCalledTimes(1);
      expect(commitSpy).toHaveBeenCalledWith(72);
      expect(cancelSpy).not.toHaveBeenCalled();

      // Window pointercancel matching active pointerId cancels draft; idle pointercancel is a no-op.
      cancelSpy.mockClear();
      input.dispatchEvent(makePointerEv("pointerdown", { pointerId: 4, pointerType: "touch" }));
      input.value = "85";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      window.dispatchEvent(makePointerEv("pointercancel", { pointerId: 99 }));
      expect(cancelSpy).not.toHaveBeenCalled();
      window.dispatchEvent(makePointerEv("pointercancel", { pointerId: 4 }));
      expect(cancelSpy).toHaveBeenCalledTimes(1);
      input.dispatchEvent(new Event("pointercancel", { bubbles: true }));
      expect(cancelSpy).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("cleans up timers on disconnect/disable, clamps shrunk bounds mid-draft, and normalizes edge inputs", async () => {
    vi.useFakeTimers();
    try {
      const slider = document.createElement("mv-airflow-slider") as MeltemAirflowSlider;
      slider.value = 40;
      slider.min = 15;
      slider.max = 85;
      slider.measured = 95;
      slider.softMax = 84.6;
      slider.label = "   ";
      slider.unitLabel = "   ";
      slider.tone = "unknown" as never;
      document.body.appendChild(slider);
      await settle(slider);

      const input = slider.shadowRoot?.querySelector<HTMLInputElement>("input.mv-range-input");
      expect(input).not.toBeNull();
      if (!input) return;

      // Normalized ARIA attributes, tone fallback, symmetric tick proximity skipping (skips 20 & 80).
      expect(input.getAttribute("aria-label")).toBe("Airflow");
      expect(input.getAttribute("aria-valuetext")).toBe("40");
      expect(slider.shadowRoot?.querySelector(".mv-track-shell.tone-balanced")).not.toBeNull();
      // Fractional softMax that clamps to max produces no degenerate sliver.
      expect(slider.shadowRoot?.querySelector(".mv-soft-limit-zone")).toBeNull();
      const tickLabels = Array.from(
        slider.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-tick") ?? [],
      ).map((b) => b.textContent?.trim());
      expect(tickLabels).toEqual(["15", "40", "60", "85"]);

      // Clamped measured value matching active max hides redundant marker.
      slider.value = 85;
      await settle(slider);
      expect(slider.shadowRoot?.querySelector(".mv-measured-marker")).toBeNull();

      // Deduplicates identical preview values and safely parses empty input to lo.
      const previewSpy = vi.fn();
      const commitSpy = vi.fn();
      slider.addEventListener("airflow-preview", (ev) =>
        previewSpy((ev as CustomEvent<{ value: number }>).detail.value),
      );
      slider.addEventListener("airflow-commit", (ev) =>
        commitSpy((ev as CustomEvent<{ value: number }>).detail.value),
      );

      input.value = "70";
      input.dispatchEvent(new Event("input", { bubbles: true }));
      input.dispatchEvent(new Event("input", { bubbles: true }));
      expect(previewSpy).toHaveBeenCalledTimes(1);
      expect(previewSpy).toHaveBeenCalledWith(70);
      await settle(slider);
      // Bubble renders cleanly without unitLabel or overrideHint.
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")?.textContent?.trim()).toBe("70");

      // Shrinking max mid-keyboard-debounce clamps both rendered bubble and flushed commit.
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.value = "82";
      input.dispatchEvent(new Event("change", { bubbles: true }));
      slider.max = 60;
      await settle(slider);
      expect(input.getAttribute("aria-valuetext")).toBe("60");
      vi.advanceTimersByTime(450);
      expect(commitSpy).toHaveBeenCalledWith(60);

      // Empty input value falls back cleanly to min (15), never NaN or 0.
      commitSpy.mockClear();
      Object.defineProperty(input, "value", { configurable: true, writable: true, value: "" });
      input.dispatchEvent(new Event("change", { bubbles: true }));
      await settle(slider);
      expect(commitSpy).toHaveBeenCalledWith(15);
      delete (input as unknown as { value?: string }).value;

      // Disabling mid-drag cancels pending keyboard timers and clears draft cleanly.
      commitSpy.mockClear();
      input.value = "45";
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      slider.disabled = true;
      await settle(slider);
      expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();
      vi.advanceTimersByTime(500);
      expect(commitSpy).not.toHaveBeenCalled();

      // Disconnecting while a keyboard debounce timer is pending cancels cleanly.
      slider.disabled = false;
      await settle(slider);
      input.value = "50";
      input.dispatchEvent(new KeyboardEvent("keydown", { key: "ArrowRight", bubbles: true }));
      input.dispatchEvent(new Event("change", { bubbles: true }));
      slider.remove();
      vi.advanceTimersByTime(500);
      expect(commitSpy).not.toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });
});

describe("shared card chrome templates", () => {
  it("renders error boxes, post-load banners, empty states, and skeletons with edge cases", () => {
    const host = document.createElement("div");
    const onRetry = vi.fn();

    render(renderErrorBox("  Gateway timeout  ", "  Retry  ", onRetry), host);
    const errBox = host.querySelector(".mv-error-box[role='alert']");
    expect(errBox?.textContent).toContain("Gateway timeout");
    expect(errBox?.querySelectorAll("ha-icon[aria-hidden='true']")).toHaveLength(2);
    const retryBtn = host.querySelector<HTMLButtonElement>(".mv-retry-btn");
    expect(retryBtn?.type).toBe("button");
    expect(retryBtn?.textContent).toContain("Retry");
    retryBtn?.click();
    expect(onRetry).toHaveBeenCalledOnce();

    // Blank retryLabel falls back to English "Retry"; missing onRetry omits the button.
    render(renderErrorBox("Timeout", "   ", onRetry), host);
    expect(host.querySelector(".mv-retry-btn")?.textContent).toContain("Retry");
    render(renderErrorBox("Read-only error", "Retry", null), host);
    expect(host.querySelector(".mv-error-box[role='alert']")?.textContent).toContain(
      "Read-only error",
    );
    expect(host.querySelector(".mv-retry-btn")).toBeNull();
    render(renderErrorBox("   ", "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();

    // Post-load error banner skips null, undefined, and whitespace-only strings.
    render(renderPostLoadErrorBanner(null, "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();
    render(renderPostLoadErrorBanner("   ", "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();
    render(renderPostLoadErrorBanner("Refresh failed", "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")?.textContent).toContain("Refresh failed");

    // Dismissible error box supports custom/fallback labels, optional handler, and optional role.
    const onDismiss = vi.fn();
    render(renderDismissibleErrorBox("Write failed", "Close", onDismiss), host);
    expect(host.querySelector(".mv-error-box[role='alert']")?.textContent).toContain(
      "Write failed",
    );
    const dismissBtn = host.querySelector<HTMLButtonElement>(".mv-retry-btn");
    expect(dismissBtn?.type).toBe("button");
    expect(dismissBtn?.textContent).toBe("Close");
    dismissBtn?.click();
    expect(onDismiss).toHaveBeenCalledOnce();

    render(renderDismissibleErrorBox("Nested alert", "   ", onDismiss, null), host);
    const rolelessErr = host.querySelector(".mv-error-box");
    expect(rolelessErr?.hasAttribute("role")).toBe(false);
    expect(host.querySelector(".mv-retry-btn")?.textContent).toBe("Close");

    render(renderDismissibleErrorBox("Whitespace role", "Close", undefined, "   "), host);
    expect(host.querySelector(".mv-error-box")?.hasAttribute("role")).toBe(false);
    expect(host.querySelector(".mv-retry-btn")).toBeNull();

    render(renderDismissibleErrorBox("   ", "Close", onDismiss), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();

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
    const skel = host.querySelector(".mv-skeleton");
    expect(skel?.getAttribute("role")).toBe("status");
    expect(skel?.getAttribute("aria-busy")).toBe("true");
    expect(skel?.getAttribute("aria-label")).toBe("Loading unit");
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

  it("handles chrome state precedence, card headers, alert rows, and polymorphic chips", () => {
    const host = document.createElement("div");
    const onRetry = vi.fn();

    // renderCardChromeState precedence: errorFirst vs loading, blank error/emptyMessage, ready.
    const errFirst = renderCardChromeState({
      loading: true,
      hasData: false,
      error: "Early err",
      lang: "en",
      skeletonHeights: [20],
      onRetry,
      errorFirst: true,
    });
    expect(errFirst).not.toBeNull();
    render(errFirst!, host);
    expect(host.querySelector("ha-card.is-chrome-state .mv-error-box")).not.toBeNull();

    // Whitespace-only error does not block the loading skeleton even with errorFirst.
    const blankErrLoading = renderCardChromeState({
      loading: true,
      hasData: false,
      error: "   ",
      lang: "de",
      skeletonHeights: [20, 40],
      errorFirst: true,
    });
    render(blankErrLoading!, host);
    expect(
      host.querySelector("ha-card.is-chrome-state .mv-skeleton")?.getAttribute("aria-label"),
    ).toBe("Wird geladen…");

    const loadingState = renderCardChromeState({
      loading: true,
      hasData: false,
      error: "Hidden while loading",
      lang: "de",
      skeletonHeights: [20, 40],
      onRetry,
    });
    render(loadingState!, host);
    expect(
      host.querySelector("ha-card.is-chrome-state .mv-skeleton")?.getAttribute("aria-label"),
    ).toBe("Wird geladen…");

    const errState = renderCardChromeState({
      loading: false,
      hasData: false,
      error: "Timeout",
      lang: "en",
      skeletonHeights: [20],
    });
    render(errState!, host);
    expect(host.querySelector(".mv-error-box")?.textContent).toContain("Timeout");
    expect(host.querySelector(".mv-retry-btn")).toBeNull();

    const emptyFallback = renderCardChromeState({
      loading: false,
      hasData: false,
      error: null,
      lang: "en",
      skeletonHeights: [20],
      emptyMessage: "   ",
      emptyIcon: "mdi:fan-off",
    });
    render(emptyFallback!, host);
    expect(host.querySelector(".mv-empty-state")?.textContent).toContain("No Meltem units");
    expect(host.querySelector(".mv-empty-state ha-icon")?.getAttribute("icon")).toBe("mdi:fan-off");

    const customEmpty = renderCardChromeState({
      loading: false,
      hasData: true,
      error: null,
      lang: "en",
      skeletonHeights: [20],
      onRetry,
      emptyMessage: "Unsupported",
    });
    render(customEmpty!, host);
    expect(host.querySelector(".mv-empty-state")?.textContent).toContain("Unsupported");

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

    // renderCardHeader: <h2> vs <div>, empty-heading guard, optional icon/suffix/trailing.
    render(
      renderCardHeader({
        icon: "mdi:fan",
        title: "Living",
        heading: true,
        trailing: html`<span class="hdr-trail">OK</span>`,
      }),
      host,
    );
    expect(host.querySelector(".mv-card-header h2.mv-card-title")?.textContent).toContain("Living");
    expect(host.querySelector(".hdr-trail")?.textContent).toBe("OK");

    render(renderCardHeader({ icon: "mdi:fan", title: "Plain" }), host);
    expect(host.querySelector(".mv-card-header div.mv-card-title")?.textContent).toContain("Plain");

    render(
      renderCardHeader({ icon: "   ", title: "   ", heading: true, titleSuffix: nothing }),
      host,
    );
    expect(host.querySelector(".mv-card-header h2")).toBeNull();
    expect(host.querySelector(".mv-card-header div.mv-card-title")).not.toBeNull();
    expect(host.querySelector(".mv-card-title ha-icon")).toBeNull();
    expect(host.querySelector(".mv-card-title span")).toBeNull();

    render(
      renderCardHeader({
        title: "   ",
        heading: true,
        titleSuffix: html`<span class="hdr-suffix">Badge</span>`,
      }),
      host,
    );
    expect(host.querySelector(".mv-card-header h2.mv-card-title .hdr-suffix")?.textContent).toBe(
      "Badge",
    );

    // alertSeverityIcon + renderAlertRow (div, interactive button, fallback severity, blank guards).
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
    const warnRow = host.querySelector("div.mv-alert-row.sev-warning.extra-alert[role='alert']");
    expect(warnRow).not.toBeNull();
    expect(warnRow?.querySelector(".custom-title")?.textContent).toBe("Frost");
    expect(warnRow?.querySelector(".mv-alert-row-detail")?.textContent).toBe("Paused");
    expect(warnRow?.querySelector(".row-act")?.textContent).toBe("Fix");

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
    const fallbackRow = host.querySelector("div.mv-alert-row.sev-info");
    expect(fallbackRow).not.toBeNull();
    expect(fallbackRow?.hasAttribute("role")).toBe(false);
    expect(fallbackRow?.querySelector(".mv-alert-row-icon")?.getAttribute("icon")).toBe(
      "mdi:information-outline",
    );
    expect(fallbackRow?.querySelector(".mv-alert-row-title")?.textContent).toBe("Note");
    expect(fallbackRow?.querySelector(".mv-alert-row-detail")).toBeNull();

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
    const alertBtn = host.querySelector<HTMLButtonElement>("button.mv-alert-row.sev-error");
    expect(alertBtn).not.toBeNull();
    expect(alertBtn?.type).toBe("button");
    expect(alertBtn?.hasAttribute("role")).toBe(false);
    expect(alertBtn?.querySelector("span.mv-alert-row-text")).not.toBeNull();
    expect(alertBtn?.querySelector("div")).toBeNull();
    expect(alertBtn?.querySelector(".mv-alert-row-icon")?.getAttribute("icon")).toBe(
      "mdi:lan-disconnect",
    );
    expect(alertBtn?.querySelector(".mv-drill-icon")).not.toBeNull();
    alertBtn?.click();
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
    expect(chipToneClass("bogus" as ChipToneOption)).toBe("");
    expect(chipToneClass("toString" as ChipToneOption)).toBe("");

    // renderEntityChip: polymorphic <button> vs <span>, deduplication, and ARIA hygiene.
    let moreInfoId = "";
    host.addEventListener("hass-more-info", (ev) => {
      moreInfoId = (ev as CustomEvent<{ entityId: string }>).detail.entityId;
    });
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
    const chipBtn = host.querySelector<HTMLButtonElement>(
      "button.mv-chip.is-compact.is-muted.is-warn.extra-chip",
    );
    expect(chipBtn).not.toBeNull();
    expect(chipBtn?.type).toBe("button");
    expect(chipBtn?.getAttribute("title")).toBe("CO2");
    expect(chipBtn?.getAttribute("aria-label")).toBe("Open CO2");
    chipBtn?.click();
    expect(moreInfoId).toBe("sensor.co2");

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
    const actionChip = host.querySelector<HTMLButtonElement>("button.mv-chip");
    expect(actionChip?.hasAttribute("title")).toBe(false);
    expect(actionChip?.hasAttribute("aria-label")).toBe(false);
    expect(actionChip?.querySelector(".rich-label")?.textContent).toBe("Action");
    expect(actionChip?.querySelector(".mv-drill-icon")).not.toBeNull();
    moreInfoId = "";
    actionChip?.click();
    expect(customClick).toHaveBeenCalledOnce();
    expect(moreInfoId).toBe("");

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
    const staticChip = host.querySelector<HTMLSpanElement>("span.mv-chip.is-muted");
    expect(staticChip).not.toBeNull();
    expect(staticChip?.className).toBe("mv-chip is-muted");
    expect(staticChip?.getAttribute("title")).toBe("Static tip");
    expect(staticChip?.hasAttribute("aria-label")).toBe(false);
    expect(staticChip?.querySelector("ha-icon")).toBeNull();
    expect(staticChip?.textContent?.trim()).toBe("Static");

    render(renderEntityChip(host, { icon: "mdi:fan", label: "   " }), host);
    const iconOnlyChip = host.querySelector<HTMLSpanElement>("span.mv-chip");
    expect(iconOnlyChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:fan");
    expect(iconOnlyChip?.querySelector("span")).toBeNull();
  });
});
