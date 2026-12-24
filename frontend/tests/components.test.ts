import { render } from "lit";
import { afterEach, describe, expect, it, vi } from "vitest";

import "../src/components/airflow_slider.ts";
import "../src/components/tooltip.ts";
import {
  alertSeverityIcon,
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

async function flush(el: { updateComplete: Promise<boolean> }): Promise<void> {
  await el.updateComplete;
}

describe("<mv-tooltip>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("opens on click/hover/focus, pins on click, flips/clamps to viewport, and closes cleanly", async () => {
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.text = "Balanced airflow info";
    tip.label = "Airflow info";
    document.body.appendChild(tip);
    await flush(tip);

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
    await flush(tip);
    expect(bubble?.classList.contains("is-open")).toBe(true);
    expect(bubble?.classList.contains("is-bottom")).toBe(true);

    btn!.dispatchEvent(new MouseEvent("mouseleave"));
    await flush(tip);
    expect(bubble?.classList.contains("is-open")).toBe(false);

    btn!.dispatchEvent(new FocusEvent("focus"));
    await flush(tip);
    expect(bubble?.classList.contains("is-open")).toBe(true);
    btn!.dispatchEvent(new FocusEvent("blur"));
    await flush(tip);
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
    await flush(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("true");
    expect(bubble?.classList.contains("is-top")).toBe(true);
    // While pinned, mouseleave and blur keep tooltip open.
    btn!.dispatchEvent(new MouseEvent("mouseleave"));
    btn!.dispatchEvent(new FocusEvent("blur"));
    await flush(tip);
    expect(bubble?.classList.contains("is-open")).toBe(true);

    // Second click unpins and closes; Enter/Space stops propagation.
    const parentKey = vi.fn();
    document.body.addEventListener("keydown", parentKey);
    btn!.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    expect(parentKey).not.toHaveBeenCalled();
    document.body.removeEventListener("keydown", parentKey);

    btn!.click();
    await flush(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await flush(tip);
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await flush(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await flush(tip);
    tip.close();
    await flush(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await flush(tip);
    document.body.dispatchEvent(new Event("pointerdown", { bubbles: true, composed: true }));
    await flush(tip);
    expect(btn!.getAttribute("aria-expanded")).toBe("false");

    btn!.click();
    await flush(tip);
    tip.text = "";
    await flush(tip);
    expect(tip.shadowRoot?.querySelector("button")).toBeNull();
  });

  it("dismisses a pinned tooltip on keyboard Tab / external blur and re-clamps on resize", async () => {
    const tip = document.createElement("mv-tooltip") as MeltemTooltip;
    tip.text = "Detailed explanation";
    tip.label = "Info";
    const externalBtn = document.createElement("button");
    document.body.append(tip, externalBtn);
    await flush(tip);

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
    await flush(tip);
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
    await flush(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);

    // Focus moving via blur to an external element also closes a pinned tooltip.
    btn.click();
    await flush(tip);
    expect(bubble.classList.contains("is-open")).toBe(true);
    btn.dispatchEvent(new FocusEvent("blur", { relatedTarget: externalBtn }));
    await flush(tip);
    expect(bubble.classList.contains("is-open")).toBe(false);
  });
});

describe("<mv-airflow-slider>", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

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
    await flush(slider);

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
    await flush(slider);
    expect(previewSpy).toHaveBeenCalledWith(65);
    expect(commitSpy).not.toHaveBeenCalled();
    const bubble = slider.shadowRoot?.querySelector(".mv-drag-bubble");
    expect(bubble?.textContent).toContain("65");
    expect(bubble?.textContent).toContain("→ Manual");

    // Release commits once and hides floating drag bubble.
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(slider);
    expect(commitSpy).toHaveBeenCalledWith(65);
    expect(slider.value).toBe(65);
    expect(slider.shadowRoot?.querySelector(".mv-drag-bubble")).toBeNull();

    // Clicking a tick commits once; clicking current tick in manual mode is a no-op, while auto mode commits.
    commitSpy.mockClear();
    slider.autoModulated = false;
    slider.value = 40;
    await flush(slider);
    const tickBtns = Array.from(
      slider.shadowRoot?.querySelectorAll<HTMLButtonElement>("button.mv-tick") ?? [],
    );
    expect(tickBtns.length).toBeGreaterThanOrEqual(4);
    tickBtns.find((b) => b.textContent?.trim() === "40")?.click();
    expect(commitSpy).not.toHaveBeenCalled();
    tickBtns.find((b) => b.textContent?.trim() === "60")?.click();
    await flush(slider);
    expect(commitSpy).toHaveBeenCalledWith(60);

    commitSpy.mockClear();
    slider.autoModulated = true;
    await flush(slider);
    tickBtns.find((b) => b.textContent?.trim() === "60")?.click();
    expect(commitSpy).toHaveBeenCalledWith(60);

    // Clamps out-of-range values to model max (97 for M-WRG-S).
    input!.value = "120";
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(slider);
    expect(slider.value).toBe(97);

    // Disabled, hidden ticks, close measured value, and non-finite fallback bounds.
    slider.disabled = true;
    slider.showTicks = false;
    slider.measured = 0;
    slider.min = Number.NaN;
    slider.max = 0;
    slider.value = Number.NaN;
    await flush(slider);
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
      await flush(slider);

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
    await flush(slider);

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
    await flush(slider);
    expect(slider.value).toBe(30);
    expect(input.value).toBe("30");
    slider.removeEventListener("airflow-commit", rejectListener);

    // Inverted bounds (min > max) still guarantee hi > lo on the native input.
    slider.min = 120;
    slider.max = 100;
    await flush(slider);
    expect(input.getAttribute("min")).toBe("120");
    expect(input.getAttribute("max")).toBe("121");

    // Disabled slider ignores programmatic input/change events.
    const commitSpy = vi.fn();
    const previewSpy = vi.fn();
    slider.addEventListener("airflow-commit", commitSpy);
    slider.addEventListener("airflow-preview", previewSpy);
    slider.disabled = true;
    await flush(slider);
    input.value = "121";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    expect(previewSpy).not.toHaveBeenCalled();
    expect(commitSpy).not.toHaveBeenCalled();
  });
});

describe("shared card chrome templates", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  it("renders error box, post-load banner, empty state, and loading skeleton cleanly", () => {
    const host = document.createElement("div");
    const onRetry = vi.fn();

    render(renderErrorBox("Gateway timeout", "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box[role='alert']")?.textContent).toContain(
      "Gateway timeout",
    );
    host.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    expect(onRetry).toHaveBeenCalledOnce();

    render(renderPostLoadErrorBanner(null, "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")).toBeNull();
    render(renderPostLoadErrorBanner("Refresh failed", "Retry", onRetry), host);
    expect(host.querySelector(".mv-error-box")?.textContent).toContain("Refresh failed");

    render(renderEmptyState("No units configured"), host);
    expect(host.querySelector(".mv-empty-state")?.textContent).toContain("No units configured");
    expect(host.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:information-outline");

    render(renderEmptyState("Custom icon", "mdi:fan-off"), host);
    expect(host.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:fan-off");

    render(renderCardSkeleton([16, 48], "Loading unit"), host);
    const skel = host.querySelector(".mv-skeleton");
    expect(skel?.getAttribute("aria-busy")).toBe("true");
    expect(skel?.getAttribute("aria-label")).toBe("Loading unit");
    const boxes = host.querySelectorAll(".mv-skel-box");
    expect(boxes).toHaveLength(2);
    expect(boxes[0]?.getAttribute("style")).toContain("width:45%");
    expect(boxes[1]?.getAttribute("style")).toContain("height:48px");

    render(renderCardSkeleton([24]), host);
    expect(host.querySelector(".mv-skeleton")?.hasAttribute("aria-label")).toBe(false);
    expect(host.querySelector(".mv-skel-box")?.getAttribute("style")).toBe("height:24px");

    const onDismiss = vi.fn();
    render(renderDismissibleErrorBox("Write failed", "Close", onDismiss), host);
    expect(host.querySelector(".mv-error-box[role='alert']")?.textContent).toContain(
      "Write failed",
    );
    host.querySelector<HTMLButtonElement>(".mv-retry-btn")?.click();
    expect(onDismiss).toHaveBeenCalledOnce();
  });

  it("renders chrome states, card headers, alert rows, and polymorphic entity chips", () => {
    const host = document.createElement("div");
    const onRetry = vi.fn();

    // renderCardChromeState covers errorFirst, loading, error, empty, and ready (null).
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
      onRetry,
    });
    render(errState!, host);
    expect(host.querySelector(".mv-error-box")?.textContent).toContain("Timeout");

    const emptyState = renderCardChromeState({
      loading: false,
      hasData: false,
      error: null,
      lang: "en",
      skeletonHeights: [20],
      onRetry,
      emptyIcon: "mdi:fan-off",
    });
    render(emptyState!, host);
    expect(host.querySelector(".mv-empty-state")?.textContent).toContain("No Meltem units");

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
        loading: false,
        hasData: true,
        error: null,
        lang: "en",
        skeletonHeights: [20],
        onRetry,
      }),
    ).toBeNull();

    // renderCardHeader with and without extra classes/slots.
    render(
      renderCardHeader({
        icon: "mdi:fan",
        title: "Living",
        headerClass: "custom-head",
        titleClass: "custom-title",
      }),
      host,
    );
    expect(host.querySelector(".mv-card-header.custom-head")).not.toBeNull();
    expect(host.querySelector(".mv-card-title.custom-title")?.textContent).toContain("Living");
    render(renderCardHeader({ icon: "mdi:fan", title: "Plain" }), host);
    expect(host.querySelector(".mv-card-header")).not.toBeNull();

    // alertSeverityIcon + renderAlertRow
    expect(alertSeverityIcon("error")).toBe("mdi:alert-circle-outline");
    expect(alertSeverityIcon("warning")).toBe("mdi:alert-outline");
    expect(alertSeverityIcon("info")).toBe("mdi:information-outline");
    render(
      renderAlertRow({
        severity: "warning",
        title: "Frost",
        detail: "Paused",
        extraClass: "extra-alert",
        role: "alert",
      }),
      host,
    );
    expect(
      host.querySelector(".mv-alert-row.sev-warning.extra-alert[role='alert']"),
    ).not.toBeNull();
    expect(host.querySelector(".mv-alert-row-detail")?.textContent).toBe("Paused");
    render(renderAlertRow({ severity: "info", icon: "mdi:bell", title: "Note" }), host);
    expect(host.querySelector(".mv-alert-row-detail")).toBeNull();

    // chipToneClass + renderEntityChip (button when entityId or onClick, span otherwise).
    expect(chipToneClass("neutral")).toBe("");
    expect(chipToneClass(undefined)).toBe("");
    expect(chipToneClass("warn")).toBe(" is-warn");

    let moreInfoId = "";
    host.addEventListener("hass-more-info", (ev) => {
      moreInfoId = (ev as CustomEvent<{ entityId: string }>).detail.entityId;
    });
    render(
      renderEntityChip(host, {
        entityId: "sensor.co2",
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
    chipBtn?.click();
    expect(moreInfoId).toBe("sensor.co2");

    const customClick = vi.fn();
    render(renderEntityChip(host, { label: "Action", onClick: customClick }), host);
    host.querySelector<HTMLButtonElement>("button.mv-chip")?.click();
    expect(customClick).toHaveBeenCalledOnce();

    render(renderEntityChip(host, { label: "Static", tone: "ok" }), host);
    expect(host.querySelector("span.mv-chip.is-ok")?.textContent).toContain("Static");
  });
});
