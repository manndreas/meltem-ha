import { afterEach, describe, expect, it, vi } from "vitest";

import "../src/components/airflow_slider.ts";
import "../src/components/tooltip.ts";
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

    // Drag updates preview only (Modbus safe: zero commit events during drag).
    input!.value = "65";
    input!.dispatchEvent(new Event("input", { bubbles: true }));
    await flush(slider);
    expect(previewSpy).toHaveBeenCalledWith(65);
    expect(commitSpy).not.toHaveBeenCalled();

    // Release commits once.
    input!.dispatchEvent(new Event("change", { bubbles: true }));
    await flush(slider);
    expect(commitSpy).toHaveBeenCalledWith(65);
    expect(slider.value).toBe(65);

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
});
