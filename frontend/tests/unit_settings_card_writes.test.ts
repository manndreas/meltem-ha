import { describe, expect, it, vi } from "vitest";

import { MeltemUnitSettingsCard } from "../src/cards/unit_settings/unit-settings-card.ts";
import type { UnitSettingsPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeUnitSettingsPayload as sampleSettings, TEST_NOW_MS } from "./helpers/fixtures.ts";
import { createDeferred, makeMockHass, makeSubHass, mockCallService } from "./helpers/hass.ts";
import {
  CARD_TAG,
  commitInput,
  getNumInput,
  getNumInputs,
  getSaveBtn,
  getValidationAlert,
  mountSettingsCard,
  requireEl,
} from "./helpers/unit_settings.ts";

defineElementOnce(CARD_TAG, MeltemUnitSettingsCard);

function getDiscardBtn(card: MeltemUnitSettingsCard): HTMLButtonElement {
  return requireEl<HTMLButtonElement>(card, ".mv-confirm-actions .mv-btn-secondary");
}

async function typeInput(
  card: MeltemUnitSettingsCard,
  input: HTMLInputElement,
  value: string,
): Promise<void> {
  input.value = value;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  await card.updateComplete;
}

describe("MeltemUnitSettingsCard editing & writes", () => {
  it("renders curves, validates min <= max, batches sequential writes, and recovers from partial failures", async () => {
    const payload = sampleSettings();
    let failSecond = false;
    let callCount = 0;
    const callService = mockCallService(async () => {
      callCount += 1;
      if (failSecond && callCount === 2) {
        throw new Error("Modbus bus busy");
      }
    });

    const hass = makeMockHass({ callWS: async () => payload, callService });
    const el = mountSettingsCard({ unit: "slave_2", default_expand_curves: true }, hass);
    expect(el.getCardSize()).toBe(6);

    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelectorAll(".us-curve-svg")).toHaveLength(2);
    });

    // Raise humidity_min_level to 60 (exceeds max=50) -> validation error disables Save.
    await commitInput(el, getNumInput(el, 1), "60");
    expect(getValidationAlert(el).textContent).toContain("cannot exceed");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Raise humidity_max_level to 80 -> valid; clicking Save writes max FIRST, then min.
    await commitInput(el, getNumInput(el, 2), "80");
    expect(getSaveBtn(el).disabled).toBe(false);

    failSecond = true;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Modbus bus busy",
      );
    });
    // Action error box mounts inside a persistent .mv-live-region directly ABOVE the Save bar (not at card top).
    const errorBox = requireEl(el, ".mv-error-box");
    const errorLiveRegion = errorBox.closest(".mv-live-region");
    const saveBar = requireEl(el, ".mv-confirm-bar");
    const saveLiveRegion = saveBar.closest(".mv-live-region");
    const curvesGrid = requireEl(el, ".us-curves-grid");
    expect(errorLiveRegion?.getAttribute("role")).toBe("alert");
    expect(
      Boolean(curvesGrid.compareDocumentPosition(errorBox) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(
      Boolean(errorBox.compareDocumentPosition(saveBar) & Node.DOCUMENT_POSITION_FOLLOWING),
    ).toBe(true);
    expect(errorLiveRegion?.nextElementSibling).toBe(saveLiveRegion);
    expect(callService).toHaveBeenCalledTimes(2);
    expect(callService.mock.calls[0]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_humidity_max", value: 80 },
    ]);
    expect(callService.mock.calls[1]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_humidity_min", value: 60 },
    ]);

    // First write cleared from draft; retry writes only the remaining failed field and shows toast.
    failSecond = false;
    requireEl<HTMLButtonElement>(el, ".mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")).not.toBeNull();
    });
    expect(el.shadowRoot?.querySelector(".us-toast")).toBeNull();
    expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-success")).toBe(
      true,
    );
    expect(callService).toHaveBeenCalledTimes(3);
    expect(callService.mock.calls[2]).toEqual([
      "number",
      "set_value",
      { entity_id: "number.living_humidity_min", value: 60 },
    ]);

    // Stepper (+ and -) toggles dirty bar and clears automatically when returning to baseline.
    const stepBtns = Array.from(
      el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn") ?? [],
    );
    stepBtns[1].click(); // +1 on humidity_starting_point (60 -> 61)
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    stepBtns[0].click(); // -1 returns to 60 -> dirty state cleared automatically
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Out-of-range edit + CO2 min > max alert + Discard button.
    await commitInput(el, getNumInput(el, 0), "95"); // humidity_starting_point out of 40..80
    await commitInput(el, getNumInput(el, 4), "90"); // co2_min_level > co2_max_level (80)
    const alertText = getValidationAlert(el).textContent ?? "";
    expect(alertText).toContain("between 40 and 80%.");
    expect(alertText).toContain("Humidity control curve: Starting point");
    expect(alertText).toContain("CO₂");
    getDiscardBtn(el).click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
  });

  it("shows plural success and readback-warning toasts for multi-setting batches", async () => {
    let pushSub!: (next: UnitSettingsPayload) => void;
    let emitReadbackIssue = false;
    const callService = mockCallService(async (_domain, _service, data) => {
      if (emitReadbackIssue && data?.entity_id === "number.living_co2_start") {
        const next = sampleSettings();
        next.co2_settings[0] = {
          ...next.co2_settings[0],
          value: 810,
          write_status: "mismatch",
          write_status_detail: "Expected 900, read 810",
        };
        pushSub(next);
      }
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // Batch of 2 clean writes emits plural success toast.
    await commitInput(el, getNumInput(el, 0), "65");
    await commitInput(el, getNumInput(el, 3), "850");
    expect(requireEl(el, ".mv-confirm-bar").textContent).toContain("2 unsaved changes");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast?.classList.contains("is-success")).toBe(true);
      expect(toast?.textContent).toBe("Sent 2 settings to unit");
    });

    // Batch of 2 writes where one gets an immediate readback mismatch emits plural warning toast.
    emitReadbackIssue = true;
    await commitInput(el, getNumInput(el, 0), "66");
    await commitInput(el, getNumInput(el, 3), "900");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast?.classList.contains("is-warning")).toBe(true);
      expect(toast?.textContent).toBe("Sent 2 settings, but device readback needs attention");
    });
  });

  it("resyncs empty/snapped number inputs, allows reverting applied values, and clears applied on failed WS push", async () => {
    const { hass, push, callService } = makeSubHass(sampleSettings());
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    const humMin = getNumInput(el, 1); // step=10, value=20
    await commitInput(el, humMin, "");
    expect(humMin.value).toBe("20");
    await commitInput(el, humMin, "24");
    expect(humMin.value).toBe("20");

    await commitInput(el, humMin, "40");
    getSaveBtn(el).click();
    await vi.waitFor(() => expect(callService).toHaveBeenCalledTimes(1));
    await el.updateComplete;
    expect(humMin.value).toBe("40");

    // Reverting back to pre-applied 20 before WS confirms marks .us-field.is-dirty consistently with computeDirtyKeys.
    await commitInput(el, humMin, "20");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    const humMinField = el.shadowRoot?.querySelectorAll(".us-field")[1];
    expect(humMinField?.classList.contains("is-dirty")).toBe(true);
    expect(humMinField?.querySelector(".us-dirty-dot")).not.toBeNull();

    // Terminal error status from WS clears optimistic _applied so draft 20 matches live 20 and confirm bar closes.
    const failedSettings = sampleSettings();
    failedSettings.humidity_settings[1] = {
      ...failedSettings.humidity_settings[1],
      write_status: "failed",
      write_status_detail: "timeout",
    };
    push(failedSettings);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(humMin.value).toBe("20");
    expect(humMinField?.classList.contains("is-dirty")).toBe(false);
    expect(humMinField?.querySelector("mv-tooltip.us-write-tip.is-error")).not.toBeNull();
  });

  it("recovers from disconnect mid-save, clears drafts on target switch, blocks offline writes, and aborts mid-batch offline", async () => {
    let pushSub!: (p: UnitSettingsPayload) => void;
    const hangingWrite = createDeferred<void>();
    let callCount = 0;
    const callService = mockCallService(() => {
      callCount += 1;
      if (callCount === 1) {
        return hangingWrite.promise;
      }
      // Second scenario: unit goes offline mid-batch after first write.
      if (callCount === 2) {
        pushSub(sampleSettings({ available: false }));
      }
      return undefined;
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: 2 as unknown as string, language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // Normalizing numeric 2 -> "2" and "" vs undefined does not clear unsaved draft.
    await commitInput(el, getNumInput(el, 0), "70");
    el.setConfig({ unit: "2", entity: "", language: "en", default_expand_curves: true });
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();

    // Start hanging save, then disconnect and reconnect -> must NOT deadlock _saving.
    getSaveBtn(el).click();
    await el.updateComplete;
    expect(getSaveBtn(el).disabled).toBe(true);
    el.remove();
    hangingWrite.resolve();
    await Promise.resolve();
    document.body.appendChild(el);
    await vi.waitFor(() => {
      expect(getSaveBtn(el).disabled).toBe(false);
    });

    // Switching target clears drafts cleanly; going offline disables Save & shows explicit offline alert.
    el.setConfig({ unit: "slave_3", language: "en", default_expand_curves: true });
    await el.updateComplete;
    push(sampleSettings());
    await el.updateComplete;
    await commitInput(el, getNumInput(el, 0), "72");
    await commitInput(el, getNumInput(el, 1), "30");

    // Persistent status live region is mounted with .is-empty while online and populated when offline.
    const statusLive = requireEl(el, '.mv-alert-stack[role="status"]');
    expect(statusLive.getAttribute("aria-live")).toBe("polite");
    expect(statusLive.classList.contains("is-empty")).toBe(true);

    // Push offline -> Save disabled, explicit offline banner visible, draft preserved.
    push(sampleSettings({ available: false }));
    await el.updateComplete;
    expect(statusLive.classList.contains("is-empty")).toBe(false);
    expect(requireEl(el, ".mv-alert-row.sev-error").textContent).toContain("unreachable");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Back online -> start 2-write batch where unit drops offline during write #1 -> aborts before write #2.
    push(sampleSettings({ available: true }));
    await el.updateComplete;
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain("went offline");
    });
    expect(callService).toHaveBeenCalledTimes(2);
    // Error box can be dismissed via its close button.
    requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]').click();
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // Plain unit offline also renders explicit offline alert.
    push(
      sampleSettings({
        available: false,
        supports_humidity_control: false,
        supports_co2_control: false,
        humidity_settings: [],
        co2_settings: [],
      }),
    );
    await el.updateComplete;
    expect(requireEl(el, ".mv-alert-row.sev-error").textContent).toContain("unreachable");
  });

  it("handles mid-save disconnect during fallback refresh and post-disconnect service rejections cleanly", async () => {
    // 1) Fallback (non-subscribed) mode: disconnect while post-save refresh() is pending suppresses toast.
    const refreshDeferred = createDeferred<UnitSettingsPayload>();
    let wsCalls = 0;
    const fbEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({
        callWS: () => {
          wsCalls += 1;
          return wsCalls === 1 ? sampleSettings() : refreshDeferred.promise;
        },
        callService: async () => undefined,
      }),
    );
    await vi.waitFor(() => {
      expect(getNumInputs(fbEl)).toHaveLength(6);
    });
    await commitInput(fbEl, getNumInput(fbEl, 0), "64");
    getSaveBtn(fbEl).click();
    await vi.waitFor(() => {
      expect(wsCalls).toBe(2);
    });
    fbEl.remove();
    refreshDeferred.resolve(sampleSettings());
    await Promise.resolve();
    await Promise.resolve();
    expect(document.getElementById("mv-fallback-toast")).toBeNull();

    // 2) Subscribed mode: service rejection arriving after disconnect does not leave a stale action error.
    const rejectedWrite = createDeferred<void>();
    const { hass } = makeSubHass(sampleSettings(), {
      callService: () => rejectedWrite.promise,
    });
    const subEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(subEl)).toHaveLength(6);
    });
    await commitInput(subEl, getNumInput(subEl, 0), "67");
    getSaveBtn(subEl).click();
    await subEl.updateComplete;
    subEl.remove();
    rejectedWrite.reject(new Error("Late disconnect failure"));
    await Promise.resolve();
    await Promise.resolve();
    document.body.appendChild(subEl);
    await subEl.updateComplete;
    expect(subEl.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("preserves typing across WS pushes, handles immediate readback races honestly, and surfaces post-load fallback WS errors", async () => {
    let pushSub!: (p: UnitSettingsPayload) => void;
    let mode: "mismatch" | "confirmed" = "mismatch";
    const callService = mockCallService(async () => {
      if (mode === "mismatch") {
        // Immediate WS readback push BEFORE callService resolves.
        const mismatchPayload = sampleSettings();
        mismatchPayload.humidity_settings[0] = {
          ...mismatchPayload.humidity_settings[0],
          value: 70,
          write_status: "mismatch",
          write_status_detail: "Expected 75, device reported 70",
        };
        pushSub(mismatchPayload);
      } else {
        const confirmedPayload = sampleSettings();
        confirmedPayload.humidity_settings[0] = {
          ...confirmedPayload.humidity_settings[0],
          value: 68,
          write_status: "confirmed",
        };
        pushSub(confirmedPayload);
      }
    });

    const { hass, push } = makeSubHass(sampleSettings(), {
      callWS: async () => {
        throw new Error("Refresh timeout");
      },
      callService,
    });
    pushSub = push;
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    // 1) Typing mid-keystroke is NOT clobbered by incoming WS sensor ticks; blur commits value.
    const co2Start = getNumInput(el, 3);
    await typeInput(el, co2Start, "9");
    push(sampleSettings({ humidity_extract_air: 73 }));
    await el.updateComplete;
    expect(co2Start.value).toBe("9");
    await typeInput(el, co2Start, "950");
    co2Start.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(co2Start.value).toBe("950");
    getDiscardBtn(el).click();
    await el.updateComplete;

    // 2) Immediate mismatch readback BEFORE callService resolves is NOT overridden by
    // optimistic _applied and shows global warning toast instead of green "Sent".
    const humStart = getNumInput(el, 0);
    await commitInput(el, humStart, "75");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(document.getElementById("mv-fallback-toast")?.classList.contains("is-warning")).toBe(
        true,
      );
    });
    expect(humStart.value).toBe("70");
    expect(document.getElementById("mv-fallback-toast")?.textContent).toContain(
      "readback needs attention",
    );

    // 3) Confirmed immediate readback shows clean honest "Sent" success toast.
    mode = "confirmed";
    await commitInput(el, humStart, "68");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      const toast = document.getElementById("mv-fallback-toast");
      expect(toast).not.toBeNull();
      expect(toast?.classList.contains("is-success")).toBe(true);
    });
    expect(document.getElementById("mv-fallback-toast")?.textContent).toBe(
      "Sent 1 setting to unit",
    );
    expect(humStart.value).toBe("68");
    el.remove();

    // 4) Fallback mode watches data.entities and surfaces post-load WS refresh errors while keeping curves visible.
    let failFallback = false;
    const fbEl = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      makeMockHass({
        states: {
          "binary_sensor.living_connectivity": { state: "on" },
          "sensor.living_mode": { state: "automatic" },
        },
        callWS: async () => {
          if (failFallback) throw new Error("Fallback poll failed");
          return sampleSettings({
            entities: {
              connectivity: "binary_sensor.living_connectivity",
              operation_mode: "sensor.living_mode",
            },
          });
        },
      }),
    );
    await vi.waitFor(() => {
      expect(fbEl.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
    });
    failFallback = true;
    fbEl.hass = {
      ...fbEl.hass,
      states: {
        "binary_sensor.living_connectivity": { state: "off" },
        "sensor.living_mode": { state: "automatic" },
      },
    };
    await vi.waitFor(() => {
      expect(fbEl.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Fallback poll failed",
      );
    });
    expect(fbEl.shadowRoot?.querySelectorAll("svg.us-curve-svg")).toHaveLength(2);
  });

  it("expires optimistic applied values after 20s and re-arms expiry across disconnect/reconnect", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);

    const { hass } = makeSubHass(sampleSettings());
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    const humStart = getNumInput(el, 0);
    expect(humStart.value).toBe("60");
    await commitInput(el, humStart, "72");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("72");

    // After 20s with no WS confirmation, optimistic override expires back to live 60.
    await vi.advanceTimersByTimeAsync(20_100);
    await el.updateComplete;
    expect(humStart.value).toBe("60");

    // Detach before expiry, advance 10s, reconnect -> still 72, then expires after remaining 10s.
    await commitInput(el, humStart, "72");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("72");

    el.remove();
    await vi.advanceTimersByTimeAsync(10_000);
    document.body.appendChild(el);
    await el.updateComplete;
    expect(humStart.value).toBe("72");
    await vi.advanceTimersByTimeAsync(10_100);
    await el.updateComplete;
    expect(humStart.value).toBe("60");

    // Detach and advance >= 20s -> reconnect immediately prunes expired optimistic value.
    await commitInput(el, humStart, "76");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("76");
    el.remove();
    await vi.advanceTimersByTimeAsync(25_000);
    document.body.appendChild(el);
    await el.updateComplete;
    expect(humStart.value).toBe("60");
  });

  it("avoids false warning toasts from pre-existing write failures and resets transient state on unit_key change, offline, or not-found", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(TEST_NOW_MS);

    const { hass, push } = makeSubHass(sampleSettings());
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    // co2_min_level starts with pre-existing write_status="failed". Saving it before a new push
    // arrives must NOT misreport the stale pre-save failure as a readback warning.
    const co2Min = getNumInput(el, 4);
    await commitInput(el, co2Min, "40");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;

    const toast = document.getElementById("mv-fallback-toast");
    expect(toast?.classList.contains("is-success")).toBe(true);
    expect(toast?.textContent).toBe("Sent 1 setting to unit");
    expect(co2Min.value).toBe("40");

    // Backend switching unit_key clears stale drafts & applied overrides cleanly.
    await commitInput(el, co2Min, "60");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).not.toBeNull();
    push(sampleSettings({ unit_key: "slave_3", name: "Bedroom" }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(requireEl(el, ".us-unit-name").textContent).toBe("Bedroom");

    // Offline push clears optimistic applied values so unavailable state is never masked.
    const humStart = getNumInput(el, 0);
    await commitInput(el, humStart, "74");
    getSaveBtn(el).click();
    await vi.advanceTimersByTimeAsync(10);
    await el.updateComplete;
    expect(humStart.value).toBe("74");

    const offlinePayload = sampleSettings({ unit_key: "slave_3", available: false });
    offlinePayload.humidity_settings[0] = { ...offlinePayload.humidity_settings[0], value: null };
    push(offlinePayload);
    await el.updateComplete;
    expect(humStart.value).toBe("");

    // Pushing found: false resets tracked unit cleanly.
    push(sampleSettings({ found: false }));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-empty-state")).not.toBeNull();
  });

  it("updates dirty state and SVG curve live while typing, validates invalid partials, supports Enter/Escape, exposes aria-busy, and restores focus", async () => {
    let pendingSave = createDeferred<void>();
    let failWrite = false;
    const callService = mockCallService(() => {
      if (failWrite) {
        return Promise.reject(new Error("Gateway timeout"));
      }
      return pendingSave.promise;
    });

    const { hass, push } = makeSubHass(sampleSettings(), { callService });
    const el = mountSettingsCard(
      { unit: "slave_2", language: "en", default_expand_curves: true },
      hass,
    );
    await vi.waitFor(() => {
      expect(getNumInputs(el)).toHaveLength(6);
    });

    const humStart = getNumInput(el, 0);
    const co2Start = getNumInput(el, 3);

    // Idle blur without prior typing is a clean no-op.
    humStart.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();

    // Typing a valid numeric string updates _drafts, Save bar, and SVG control curve LIVE before blur or Enter.
    await typeInput(el, humStart, "68");
    expect(requireEl(el, ".mv-confirm-bar").textContent).toContain("1 unsaved change");
    expect(requireEl(el, "svg.us-curve-svg .us-svg-trigger").textContent?.trim()).toBe("68%");

    // Pressing Enter commits raw typing cleanly without losing the draft.
    humStart.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await el.updateComplete;
    expect(requireEl(el, ".mv-confirm-bar").textContent).toContain("1 unsaved change");

    // Pressing Escape while actively typing cancels only the in-flight keystroke and restores the previous draft (68).
    await typeInput(el, humStart, "99");
    expect(getValidationAlert(el).textContent).toContain("between 40 and 80%.");
    const cancelEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    humStart.dispatchEvent(cancelEv);
    await el.updateComplete;
    expect(cancelEv.defaultPrevented).toBe(true);
    expect(humStart.value).toBe("68");
    expect(getValidationAlert(el).classList.contains("is-empty")).toBe(true);

    // Pressing Escape with modifiers or when not actively typing leaves event unhandled.
    humStart.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", ctrlKey: true, bubbles: true }),
    );
    const passthroughEv = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    humStart.dispatchEvent(passthroughEv);
    expect(passthroughEv.defaultPrevented).toBe(false);

    // Typing back to live baseline (60) clears dirty state and closes Save bar LIVE without blur.
    await typeInput(el, humStart, "60");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    humStart.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(callService).not.toHaveBeenCalled();

    // Out-of-range typing and invalid partial strings (e.g. non-finite or badInput) show live validation feedback & block Save.
    await commitInput(el, humStart, "68");
    await typeInput(el, co2Start, "2500");
    expect(getValidationAlert(el).textContent).toContain("between 500 and 1,200\u00a0ppm");
    expect(getSaveBtn(el).disabled).toBe(true);

    // Non-finite numeric string (e.g. "1e999") stays in _editingRaw with live validation feedback and restores on blur.
    await typeInput(el, co2Start, "1e999");
    expect(co2Start.value).toBe("1e999");
    expect(getValidationAlert(el).textContent).toContain("between 500 and 1,200\u00a0ppm");
    expect(getSaveBtn(el).disabled).toBe(true);
    co2Start.dispatchEvent(new Event("blur"));
    await el.updateComplete;
    expect(co2Start.value).toBe("800");
    expect(getValidationAlert(el).classList.contains("is-empty")).toBe(true);
    expect(getSaveBtn(el).disabled).toBe(false);

    // Native browser badInput (value === "" with validity.badInput === true, e.g. typing "-" or "1e") triggers live validation feedback.
    const badInputDesc = Object.getOwnPropertyDescriptor(co2Start, "validity");
    Object.defineProperty(co2Start, "validity", {
      configurable: true,
      value: { badInput: true },
    });
    await typeInput(el, co2Start, "");
    expect(getValidationAlert(el).textContent).toContain("between 500 and 1,200\u00a0ppm");
    expect(getSaveBtn(el).disabled).toBe(true);
    if (badInputDesc) {
      Object.defineProperty(co2Start, "validity", badInputDesc);
    } else {
      Reflect.deleteProperty(co2Start, "validity");
    }

    // Discard clears drafts, invalid raw state, and restores focus to an expanded disclosure button.
    const discardBtn = getDiscardBtn(el);
    discardBtn.focus();
    discardBtn.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("us-disclosure-btn")).toBe(true);

    // In-flight save sets aria-busy, mounts inside persistent polite live region, disables controls, and ignores late events.
    await commitInput(el, humStart, "66");
    // Uncommitted empty raw text on another input restores its pre-edit draft without blocking the valid save.
    await typeInput(el, co2Start, "   ");
    const saveBtn = getSaveBtn(el);
    saveBtn.click();
    await el.updateComplete;
    expect(saveBtn.getAttribute("aria-busy")).toBe("true");
    expect(getDiscardBtn(el).disabled).toBe(true);
    expect(el.shadowRoot?.querySelectorAll<HTMLButtonElement>(".us-step-btn")[1]?.disabled).toBe(
      true,
    );
    const summaryEl = requireEl(el, ".us-save-summary");
    const saveRegion = summaryEl.closest(".mv-live-region");
    expect(saveRegion?.getAttribute("role")).toBe("status");
    expect(saveRegion?.getAttribute("aria-live")).toBe("polite");
    expect(summaryEl.textContent).toContain("Saving 0/1");

    // Late input / change events dispatched while saving are ignored.
    humStart.value = "70";
    humStart.dispatchEvent(new Event("input", { bubbles: true }));
    humStart.dispatchEvent(new Event("change", { bubbles: true }));
    pendingSave.resolve();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    });

    // Dismissing action error restores focus cleanly to the Save button.
    failWrite = true;
    pendingSave = createDeferred<void>();
    await commitInput(el, humStart, "71");
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    const closeErrBtn = requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]');
    closeErrBtn.focus();
    closeErrBtn.click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("mv-btn-tonal")).toBe(true);

    // If a WS push matches the failed draft while the error box is open, Retry hides and Close focuses a disclosure button.
    getSaveBtn(el).click();
    await vi.waitFor(() => {
      expect(el.shadowRoot?.querySelector(".mv-error-box .mv-retry-btn")).not.toBeNull();
    });
    const synced = sampleSettings();
    synced.humidity_settings[0] = { ...synced.humidity_settings[0], value: 71 };
    push(synced);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    expect(el.shadowRoot?.querySelectorAll(".mv-error-box .mv-retry-btn")).toHaveLength(1);
    requireEl<HTMLButtonElement>(el, 'button[aria-label="Close"]').click();
    await el.updateComplete;
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    expect(el.shadowRoot?.activeElement?.classList.contains("us-disclosure-btn")).toBe(true);

    // Pressing Escape while typing into a field with null live value resets the input back to "" and clears its live draft.
    const nullCo2Start = sampleSettings();
    nullCo2Start.humidity_settings[0] = { ...nullCo2Start.humidity_settings[0], value: 71 };
    nullCo2Start.co2_settings[0] = { ...nullCo2Start.co2_settings[0], value: null };
    push(nullCo2Start);
    await el.updateComplete;
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
    await typeInput(el, co2Start, "950");
    expect(requireEl(el, ".mv-confirm-bar").textContent).toContain("1 unsaved change");
    co2Start.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await el.updateComplete;
    expect(co2Start.value).toBe("");
    expect(el.shadowRoot?.querySelector(".mv-confirm-bar")).toBeNull();
  });
});
