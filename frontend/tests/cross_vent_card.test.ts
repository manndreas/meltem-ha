import { describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import type { CrossVentCardConfig } from "../src/cards/cross_vent/cross-vent-logic.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { CROSS_VENT_CARD_I18N } from "../src/generated/i18n/cross_vent.ts";
import type { CrossVentilationPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  clickButton,
  mountSubCrossVentCard,
  queryRequired,
  setUnitRole,
} from "./helpers/cross_vent.ts";
import {
  makeActiveCrossVentilation,
  makeCrossVentPayload as makePayload,
  makeCrossVentUnit as makeUnit,
} from "./helpers/fixtures.ts";
import {
  createDeferred,
  type MockHomeAssistant,
  makeMockHass,
  mockCallService,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

function sliderEl(card: MeltemCrossVentilationCard): MeltemAirflowSlider {
  return queryRequired<MeltemAirflowSlider>(card, "mv-airflow-slider");
}

async function dispatchSliderEvent(
  card: MeltemCrossVentilationCard,
  type: "airflow-preview" | "airflow-commit" | "airflow-cancel",
  value?: number,
): Promise<void> {
  const slider = sliderEl(card);
  const event =
    value === undefined ? new CustomEvent(type) : new CustomEvent(type, { detail: { value } });
  slider.dispatchEvent(event);
  await card.updateComplete;
}

describe("MeltemCrossVentilationCard states, assignment & writes", () => {
  it("renders loading skeleton, error/retry, post-load banner, found:false, and < 2 units states", async () => {
    const card = mountCard<MeltemCrossVentilationCard>("mv-test-cross-vent-card");
    expect(() => card.setConfig(null as unknown as CrossVentCardConfig)).toThrow(
      "Invalid configuration",
    );
    card.setConfig({ show_header: true });

    const firstFetch = createDeferred<CrossVentilationPayload>();
    let mode: "pending" | "not_found" | "one_unit" | "ok" | "post_error" = "pending";
    const callWS = mockCallWS(() => {
      if (mode === "pending") return firstFetch.promise;
      if (mode === "not_found") return makePayload({ found: false, units: [] });
      if (mode === "one_unit") {
        return makePayload({ units: [makeUnit({ key: "slave_2", name: "Only" })] });
      }
      if (mode === "ok") return makePayload();
      return Promise.reject(new Error("post-load refresh failed"));
    });

    const hass: MockHomeAssistant = makeMockHass({
      states: {
        "binary_sensor.meltem_gateway_conn": {
          state: "on",
          last_updated: "2026-12-22T20:00:00Z",
          attributes: {},
        },
      },
      callWS,
    });
    card.hass = hass;
    await card.updateComplete;

    const skel = queryRequired(card, ".mv-skeleton");
    expect(skel.getAttribute("aria-busy")).toBe("true");

    // Reject initial fetch -> full error chrome with retry
    firstFetch.reject(new Error("ws offline"));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });

    // Retry -> found: false empty state
    mode = "not_found";
    clickButton(card, ".mv-retry-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
        "No Meltem units configured",
      );
    });

    // Reload -> < 2 units empty state (language change triggers fresh callWS)
    mode = "one_unit";
    card.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
        "mindestens zwei",
      );
    });

    // Reload -> valid data, then state change triggers callWS fallback _watchKey refresh -> post-load error banner
    mode = "ok";
    card.setConfig({ show_header: true, language: "en" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-unit-row").length).toBe(3);
    });

    mode = "post_error";
    card.hass = {
      ...hass,
      states: {
        "binary_sensor.meltem_gateway_conn": {
          state: "off",
          last_updated: "2026-12-22T20:01:00Z",
          attributes: {},
        },
      },
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "post-load refresh failed",
      );
    });
  });

  it("supports 3-way assignment, YAML presets (including partial presets), capacity recovery, direction swap, and start", async () => {
    const { card, hass, callService } = await mountSubCrossVentCard(makePayload(), {
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
      presets: [
        {
          name: "Night cool",
          supply_units: ["slave_2", "slave_3"],
          extract_units: ["slave_4"],
          airflow: 60,
          balance_airflow: true,
        },
        {
          name: "Roles only",
          supply_units: ["slave_2"],
          extract_units: ["slave_3"],
        },
      ],
    });
    expect(card.hass).toBe(hass);

    // Header uses Material 3 circular icon badge, h2 landmark, and omits idle "Select rooms" / "Ready" noise pills
    expect(card.shadowRoot?.querySelector("h2.mv-card-title")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-icon-badge")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-header-right")?.textContent).not.toContain(
      "Select rooms",
    );
    // Idle state hides bulk-return buttons so accidental taps cannot blast N Modbus writes
    expect(card.shadowRoot?.querySelector(".mv-cv-resume-btn")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).toBeNull();

    // Persistent status live regions exist even when idle/empty
    expect(
      card.shadowRoot?.querySelector(".mv-cv-live-region.is-empty[role='status']"),
    ).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-alert-stack.is-empty[role='status']"),
    ).not.toBeNull();
    expect(queryRequired(card, "ha-card").className).toContain("tone-green");
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).toBeNull();

    // Presets group and aria-pressed semantics
    const presetsRow = queryRequired(card, ".mv-cv-presets-row");
    expect(presetsRow.getAttribute("role")).toBe("group");
    const presetButtons = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-cv-preset-btn");
    expect(presetButtons).toHaveLength(2);
    const overloadPresetBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-preset-btn");
    expect(overloadPresetBtn.getAttribute("aria-pressed")).toBe("false");

    // Tooltip label is distinct from switch label
    const balanceTooltip = queryRequired<MeltemTooltip>(card, ".mv-cv-balance-wrap mv-tooltip");
    expect(balanceTooltip.label).not.toBe(CROSS_VENT_CARD_I18N.en.balance_toggle);

    // Apply preset that overloads Bath (2 * 60 = 120 > 97) -> capacity warning, aria-invalid on slider, Reset button, & quick-fix button
    overloadPresetBtn.click();
    await card.updateComplete;
    expect(overloadPresetBtn.getAttribute("aria-pressed")).toBe("true");
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-header-right")?.textContent).toContain(
      "Check setup",
    );
    const startBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn");
    expect(startBtn.disabled).toBe(true);
    expect(card.shadowRoot?.textContent).toContain("48 m³/h");

    const slider = sliderEl(card);
    expect(slider.showTicks).toBe(false);
    expect(slider.invalid).toBe(true);
    expect(slider.description).toContain("48");

    // Screen-reader text on overloaded preview pill & live flow
    expect(queryRequired(card, ".mv-cv-flow-pill.is-overloaded .mv-sr-only").textContent).toContain(
      "exceeds max 97",
    );
    expect(queryRequired(card, ".mv-cv-ctx-item .mv-sr-only").textContent).toContain(
      "Supply 35 m³/h, Extract 35 m³/h",
    );

    // Click "Use 48 m³/h" to fix capacity overflow and re-enable Start; Ready noise pill remains omitted
    clickButton(card, ".mv-cv-issue-action");
    await card.updateComplete;
    expect(startBtn.disabled).toBe(false);
    expect(slider.invalid).toBe(false);
    expect(card.shadowRoot?.querySelector(".mv-cv-header-right")?.textContent).not.toContain(
      "Ready",
    );

    // Toggle auto-balance off on 2:1 draft -> positive overpressure shows overpressure phrasing (not fireplace underpressure)
    const balanceBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-balance-btn");
    expect(balanceBtn.getAttribute("role")).toBe("switch");
    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("false");
    const overpressureWarning = queryRequired(card, ".mv-cv-unbalanced-warning");
    expect(overpressureWarning.textContent).toContain("+48 m³/h");
    expect(overpressureWarning.textContent).toContain("overpressure");
    expect(overpressureWarning.textContent).not.toContain("fireplace/flue safety");

    // Swapping to 1:2 underpressure surfaces the fireplace/flue safety warning, then swap back
    clickButton(card, ".mv-cv-swap-btn");
    await card.updateComplete;
    const underpressureWarning = queryRequired(card, ".mv-cv-unbalanced-warning");
    expect(underpressureWarning.textContent).toContain("−48 m³/h");
    expect(underpressureWarning.textContent).toContain("fireplace/flue safety");
    clickButton(card, ".mv-cv-swap-btn");
    await card.updateComplete;

    // Partial YAML preset with equal 1:1 groups clears unbalanced warning while preserving airflow & balance_airflow
    presetButtons?.[1]?.click();
    await card.updateComplete;
    expect(presetButtons?.[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("48\u00a0m³/h");
    expect(balanceBtn.getAttribute("aria-checked")).toBe("false");
    expect(card.shadowRoot?.querySelector(".mv-cv-unbalanced-warning")).toBeNull();

    // Direct role clicks on supply & extract buttons
    await setUnitRole(card, "slave_2", "extract");
    await setUnitRole(card, "slave_3", "supply");
    await setUnitRole(card, "slave_4", "supply");
    expect(queryRequired(card, ".mv-cv-flow-group").textContent).toContain("Bath");

    // Swap direction and toggle auto-balance back on
    clickButton(card, ".mv-cv-swap-btn");
    await card.updateComplete;
    const flowGroups = card.shadowRoot?.querySelectorAll(".mv-cv-flow-group");
    expect(flowGroups?.[1]?.textContent).toContain("Bath");

    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("true");

    // Slider preview & commit update airflow live
    await dispatchSliderEvent(card, "airflow-preview", 35);
    await dispatchSliderEvent(card, "airflow-commit", 35);

    // Start cross-ventilation -> exact service call & resets _userDirty (hiding Reset button)
    startBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("meltem_ventilation", "set_cross_ventilation", {
        supply_devices: ["dev_slave_2"],
        extract_devices: ["dev_slave_3", "dev_slave_4"],
        airflow: 35,
        balance_airflow: true,
      });
    });
    await settle(card);
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).toBeNull();
  });

  it("handles active banner, balanced return clamping, frost locks, write-issue severities, neutral note, and service errors", async () => {
    const { card, push, callService } = await mountSubCrossVentCard(
      makePayload({
        max_common_airflow: 25,
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living Room", "Bedroom"],
          extract_units: ["Bath"],
          supply_flow: 70,
          extract_flow: 70,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            level_source: "pending",
            supply_air_flow: 35,
            extract_air_flow: 0,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            write_status: "pending",
            supply_air_flow: 35,
            extract_air_flow: 0,
          }),
          makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 70 }),
        ],
      }),
      { show_header: true, default_airflow: 35 },
      {},
      ".mv-cross-banner",
    );

    const startBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn");
    const pendingChip = queryRequired(card, ".mv-cv-banner-pending");
    expect(pendingChip.classList.contains("mv-pending-pulse")).toBe(true);
    expect(card.shadowRoot?.querySelector('[data-write-kind="pending"]')).not.toBeNull();
    expect(startBtn.textContent).toContain("Update cross-ventilation");
    // Balanced return lives directly inside the Tier-1 Active Banner
    const bannerResumeBtn = queryRequired<HTMLButtonElement>(
      card,
      ".mv-cross-banner .mv-cv-resume-btn",
    );
    expect(bannerResumeBtn.textContent).toContain("25 m³/h");

    // Balanced return clamps to max_common_airflow (25 < 35)
    bannerResumeBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 25, extract_airflow: 25 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Warning-only write issue (mismatch without detail) renders warning severity + inline Retry without empty "()"
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living Room" }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            write_status: "mismatch",
            write_status_detail: null,
          }),
          makeUnit({ key: "slave_4", name: "Bath" }),
        ],
      }),
    );
    await card.updateComplete;
    const warnAlert = queryRequired(card, ".mv-cv-write-alert");
    expect(warnAlert.className).toContain("sev-warning");
    expect(warnAlert.textContent).toContain("Bedroom");
    expect(warnAlert.textContent).not.toContain("()");
    const retryBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-write-retry");
    expect(retryBtn.textContent).toContain("Retry");
    expect(retryBtn.disabled).toBe(false);

    // Clicking Retry re-issues the last action (balanced return here)
    callService.mockClear();
    retryBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Frost protection & offline units disable Supply/Extract buttons and block Start while keeping Unchanged enabled;
    // write mismatch/failed surface unit badges + tooltip + error-severity system alert.
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", frost_protection_active: true }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            available: false,
            supply_air_flow: 20,
            extract_air_flow: 35,
            write_status: "mismatch",
            write_status_detail: "Expected 35, unit reported 20.",
          }),
          makeUnit({
            key: "slave_4",
            name: "Bath",
            write_status: "failed",
            write_status_detail: "Modbus timeout",
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_2"] .role-supply').disabled,
    ).toBe(true);
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_3"] .role-supply').disabled,
    ).toBe(true);
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_3"] .role-extract').disabled,
    ).toBe(true);
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_3"] .role-neutral').disabled,
    ).toBe(false);
    expect(startBtn.disabled).toBe(true);
    expect(
      card.shadowRoot?.querySelector('[data-write-kind="mismatch"] mv-tooltip'),
    ).not.toBeNull();
    expect(card.shadowRoot?.querySelector('[data-write-kind="failed"]')).not.toBeNull();
    const failAlert = queryRequired(card, ".mv-cv-write-alert");
    expect(failAlert.className).toContain("sev-error");
    expect(failAlert.textContent).toContain("Modbus timeout");

    // Unassigning frost & offline units back to Neutral and assigning Bath supply + Living extract -> re-enables Start
    await setUnitRole(card, "slave_2", "neutral");
    await setUnitRole(card, "slave_3", "neutral");
    await setUnitRole(card, "slave_4", "supply");
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living Room" }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            supply_air_flow: 20,
            extract_air_flow: 35,
          }),
          makeUnit({ key: "slave_4", name: "Bath" }),
        ],
      }),
    );
    await card.updateComplete;
    await setUnitRole(card, "slave_2", "extract");
    expect(startBtn.disabled).toBe(false);
    expect(queryRequired(card, ".mv-cv-neutral-note").textContent).toContain("Bedroom");

    // Service error renders dismissible error box, and slider adjustment clears stale error
    callService.mockRejectedValueOnce(new Error("Frost lock rejected"));
    startBtn.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Frost lock rejected",
      );
    });
    await dispatchSliderEvent(card, "airflow-commit", 30);
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // Active banner resume error path & close button
    push(
      makePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Bath"],
          extract_units: ["Living Room"],
          supply_flow: 30,
          extract_flow: 30,
        }),
      }),
    );
    await card.updateComplete;
    callService.mockRejectedValueOnce(new Error("Gateway busy"));
    clickButton(card, ".mv-cv-resume-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Gateway busy",
      );
    });
    clickButton(card, ".mv-error-box .mv-retry-btn");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("handles gateway offline, busy locking, aria-busy, callWS refresh after actions, and unmount safety", async () => {
    const resumeCall = createDeferred<void>();
    const startCall = createDeferred<void>();
    const callService = mockCallService()
      .mockReturnValueOnce(resumeCall.promise)
      .mockReturnValueOnce(startCall.promise);
    const activeCv = makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living Room"],
      extract_units: ["Bath"],
      supply_flow: 30,
      extract_flow: 30,
    });
    const activeUnits = [
      makeUnit({ key: "slave_2", name: "Living Room", supply_air_flow: 30, extract_air_flow: 0 }),
      makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 35, extract_air_flow: 35 }),
      makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 30 }),
    ];
    const callWS = mockCallWS(async () =>
      makePayload({
        gateway_connected: false,
        active_cross_ventilation: activeCv,
        units: activeUnits,
      }),
    );
    const hass = makeMockHass({ callWS, callService });
    const card = mountCard<MeltemCrossVentilationCard>(
      "mv-test-cross-vent-card",
      {
        show_header: false,
        presets: [
          {
            name: "Overload",
            supply_units: ["slave_2", "slave_3"],
            extract_units: ["slave_4"],
            airflow: 60,
            balance_airflow: true,
          },
        ],
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-gateway-offline")).not.toBeNull();
    });
    const startBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn");
    const resumeBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-resume-btn");
    expect(startBtn.disabled).toBe(true);
    expect(resumeBtn.disabled).toBe(true);
    expect(queryRequired(card, "ha-card").className).toContain("tone-red");

    // Bring gateway back online via hass.states watchKey change (callWS fallback)
    callWS.mockResolvedValue(
      makePayload({
        gateway_connected: true,
        active_cross_ventilation: activeCv,
        units: activeUnits,
      }),
    );
    card.hass = {
      ...hass,
      states: {
        "binary_sensor.meltem_gateway_conn": {
          state: "on",
          last_updated: "2026-12-22T20:05:00Z",
          attributes: {},
        },
      },
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-gateway-offline")).toBeNull();
    });

    // Trigger overload preset -> quick-fix button visible; start resume while busy -> disables quick-fix & sets aria-busy
    clickButton(card, ".mv-cv-preset-btn");
    await card.updateComplete;
    const quickFix = queryRequired<HTMLButtonElement>(card, ".mv-cv-issue-action");
    expect(quickFix.disabled).toBe(false);

    const callsBeforeResume = callWS.mock.calls.length;
    resumeBtn.click();
    await card.updateComplete;
    expect(resumeBtn.getAttribute("aria-busy")).toBe("true");
    expect(resumeBtn.disabled).toBe(true);
    expect(quickFix.disabled).toBe(true);

    // Second click while busy is ignored
    resumeBtn.click();
    expect(callService).toHaveBeenCalledTimes(1);

    resumeCall.resolve();
    await vi.waitFor(() => {
      expect(resumeBtn.getAttribute("aria-busy")).toBe("false");
    });
    // Non-subscribed mode triggers callWS refresh after resume & resets _userDirty cleanly
    expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforeResume);
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).toBeNull();

    // Re-apply overload preset, fix capacity, and verify Start busy + unmount mid-flight safety
    clickButton(card, ".mv-cv-preset-btn");
    await card.updateComplete;
    clickButton(card, ".mv-cv-issue-action");
    await card.updateComplete;
    startBtn.click();
    await card.updateComplete;
    expect(startBtn.getAttribute("aria-busy")).toBe("true");
    card.remove();
    startCall.resolve();
    await settle(card);
    expect(callService).toHaveBeenCalledTimes(2);
  });

  it("hydrates active roles, airflow, and balance mode cleanly without clobbering user edits", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        language: "de",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Wohnzimmer"],
          extract_units: ["Bad"],
          supply_flow: 50,
          extract_flow: 50,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Wohnzimmer",
            supply_air_flow: 50,
            extract_air_flow: 0,
          }),
          makeUnit({ key: "slave_4", name: "Bad", supply_air_flow: 0, extract_air_flow: 50 }),
        ],
      }),
      { show_header: false },
      {},
      ".mv-cross-banner",
    );

    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("50\u00a0m³/h");
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_2"] .role-supply').getAttribute(
        "aria-pressed",
      ),
    ).toBe("true");

    // User edits slider -> Reset appears and subsequent WS push must NOT clobber user's edited draft
    await dispatchSliderEvent(card, "airflow-commit", 65);
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).not.toBeNull();
    push(
      makePayload({
        language: "de",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Wohnzimmer"],
          extract_units: ["Bad"],
          supply_flow: 40,
          extract_flow: 40,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Wohnzimmer",
            supply_air_flow: 40,
            extract_air_flow: 0,
          }),
          makeUnit({ key: "slave_4", name: "Bad", supply_air_flow: 0, extract_air_flow: 40 }),
        ],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("65\u00a0m³/h");

    // Clicking Reset reverts draft back to live active cross-ventilation (40 m³/h) and hides Reset button
    clickButton(card, ".mv-cv-reset-btn");
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("40\u00a0m³/h");
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).toBeNull();
  });

  it("syncs M-WRG-S 97 m³/h clamp, handles preset > 97, resets cleared defaults, and guards impossible capacity & missing gateway/device", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        gateway_device_id: null,
        max_common_airflow: 97,
        units: [
          makeUnit({ key: "slave_2", name: "Living", profile: "s_f" }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
        ],
      }),
      {
        default_airflow: 100,
        default_balance_airflow: false,
        presets: [
          {
            name: "Full 100",
            supply_units: ["slave_2"],
            extract_units: ["slave_3"],
            airflow: 100,
            balance_airflow: true,
          },
        ],
      },
      {},
      "mv-airflow-slider",
    );

    // Initial default_airflow: 100 clamps cleanly to 97 on all-M-WRG-S house; idle hides bulk-return buttons
    const slider = sliderEl(card);
    expect(slider.max).toBe(97);
    expect(slider.value).toBe(97);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("97\u00a0m³/h");
    expect(card.shadowRoot?.querySelector(".mv-cv-resume-btn")).toBeNull();

    // Preset with airflow 100 clamps cleanly to _safeUnitMaxAirflow (97) on all-M-WRG-S house
    clickButton(card, ".mv-cv-preset-btn");
    await card.updateComplete;
    expect(slider.max).toBe(97);
    expect(slider.value).toBe(97);
    expect(slider.invalid).toBe(false);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("97\u00a0m³/h");

    // Clicking Reset when idle clears assigned roles and restores default_airflow (clamped to 97) & default_balance_airflow
    clickButton(card, ".mv-cv-reset-btn");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-reset-btn")).toBeNull();
    expect(
      queryRequired(card, '[data-unit-key="slave_2"] .role-neutral').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(queryRequired(card, ".mv-cv-balance-btn").getAttribute("aria-checked")).toBe("false");

    // Active banner falls back to online unit device_ids when gateway_device_id is null,
    // and disables balanced return only when neither gateway nor online unit device_ids exist.
    push(
      makePayload({
        gateway_device_id: null,
        max_common_airflow: 97,
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        }),
        units: [
          makeUnit({ key: "slave_2", name: "Living", profile: "s_f", device_id: null }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain", device_id: null }),
        ],
      }),
    );
    await card.updateComplete;
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-resume-btn").disabled).toBe(true);

    // Re-calling setConfig with cleared defaults resets airflow=30, balance=true, and activePreset=null
    card.setConfig({});
    await card.updateComplete;
    expect(slider.max).toBe(97);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("30\u00a0m³/h");
    expect(queryRequired(card, ".mv-cv-balance-btn").getAttribute("aria-checked")).toBe("true");
    expect(card.shadowRoot?.querySelector(".mv-cv-presets")).toBeNull();

    // Missing device_id disables supply/extract; impossible 0-capacity does NOT render "0 m³/h" or quick-fix
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living", max_airflow: 0 }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_f", device_id: null }),
        ],
      }),
    );
    await card.updateComplete;
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_3"] .role-supply').disabled,
    ).toBe(true);
    const alertText = card.shadowRoot?.querySelector(".mv-alert-stack")?.textContent ?? "";
    expect(alertText).not.toContain("0 m³/h");
    expect(card.shadowRoot?.querySelector(".mv-cv-issue-action")).toBeNull();

    // Outdoor temp context chip, Unchanged role label, and filled primary Start CTA when idle
    expect(queryRequired(card, ".mv-cv-header-right").textContent).toContain("6.2\u00a0°C");
    expect(queryRequired(card, ".role-neutral").textContent?.trim()).toBe("Unchanged");
    expect(queryRequired(card, ".mv-cv-start-btn").className).toContain("mv-btn-primary");
    expect(queryRequired(card, ".mv-cv-slider-head").textContent).toContain("auto-balanced");
  });

  it("exposes Lovelace sizing/editor metadata and preserves drafts on slider cancel and display-only setConfig", async () => {
    expect(MeltemCrossVentilationCard.getStubConfig()).toMatchObject({
      type: "custom:meltem-cross-ventilation-card",
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
    });
    expect(MeltemCrossVentilationCard.getConfigForm()).toHaveProperty("schema");

    const callService = mockCallService();
    const callWS = mockCallWS(async () => makePayload());
    const basePresets = [
      {
        name: "Evening",
        supply_units: ["slave_2", "slave_3"],
        extract_units: ["slave_4"],
        airflow: 40,
        balance_airflow: false,
      },
      {
        name: "Supply only",
        supply_units: ["slave_2"],
      },
    ];
    const card = mountCard<MeltemCrossVentilationCard>(
      "mv-test-cross-vent-card",
      {
        show_header: true,
        default_airflow: 30,
        default_balance_airflow: true,
        presets: basePresets,
      },
      makeMockHass({ callWS, callService }),
    );
    expect(card.getCardSize()).toBe(5);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-preset-btn")).not.toBeNull();
    });
    await card.updateComplete;

    // Omitted-side preset stays selected across display-only setConfig (identical undefined extract_units).
    const presetButtons = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(".mv-cv-preset-btn");
    expect(presetButtons).toHaveLength(2);
    presetButtons?.[1]?.click();
    await card.updateComplete;
    expect(presetButtons?.[1]?.getAttribute("aria-pressed")).toBe("true");
    card.setConfig({
      show_header: false,
      default_airflow: 30,
      default_balance_airflow: true,
      presets: basePresets,
    });
    await card.updateComplete;
    expect(presetButtons?.[1]?.getAttribute("aria-pressed")).toBe("true");

    // Apply Evening preset -> clicking an already-active role is a no-op that preserves preset selection.
    const presetBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-preset-btn");
    presetBtn.click();
    await card.updateComplete;
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true");
    await setUnitRole(card, "slave_2", "supply");
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true");

    // Slider preview updates readout & distribution preview without overwriting committed value or clearing preset;
    // airflow-cancel reverts cleanly, and non-finite preview/commit payloads are ignored.
    const slider = sliderEl(card);
    await dispatchSliderEvent(card, "airflow-preview", 65);
    expect(slider.value).toBe(40);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("65\u00a0m³/h");
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true");

    await dispatchSliderEvent(card, "airflow-cancel");
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("40\u00a0m³/h");
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true");

    await dispatchSliderEvent(card, "airflow-preview", Number.NaN);
    await dispatchSliderEvent(card, "airflow-commit", Number.POSITIVE_INFINITY);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("40\u00a0m³/h");

    // Display-only setConfig (show_header toggle) keeps draft airflow, balance, preset highlight,
    // open save bar, and does not trigger an unnecessary callWS refetch.
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    const wsCallsBefore = callWS.mock.calls.length;
    card.setConfig({
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
      presets: basePresets,
    });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(wsCallsBefore);
    expect(card.shadowRoot?.querySelector(".mv-card-header")).not.toBeNull();
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("40\u00a0m³/h");
    expect(queryRequired(card, ".mv-cv-balance-btn").getAttribute("aria-checked")).toBe("false");
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true");
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();

    // Editing an active preset's definition clears stale selection highlight.
    card.setConfig({
      show_header: true,
      default_airflow: 30,
      default_balance_airflow: true,
      presets: [
        {
          name: "Evening",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 40,
          balance_airflow: false,
        },
      ],
    });
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-preset-btn").getAttribute("aria-pressed")).toBe("false");

    // Starting while a slider preview is active sends & commits the previewed airflow matching the preview plan.
    await dispatchSliderEvent(card, "airflow-preview", 45);
    clickButton(card, ".mv-cv-start-btn");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("meltem_ventilation", "set_cross_ventilation", {
        supply_devices: ["dev_slave_2", "dev_slave_3"],
        extract_devices: ["dev_slave_4"],
        airflow: 45,
        balance_airflow: false,
      });
    });
    await settle(card);
    expect(slider.value).toBe(45);
  });

  it("handles document Escape, aria-controls, hass teardown, and payload loss cleanup for the save bar", async () => {
    const serviceCall = createDeferred<void>();
    const callService = mockCallService(() => serviceCall.promise);
    const { card, push } = await mountSubCrossVentCard(
      makePayload({ entry_id: "esc_house" }),
      { show_header: true },
      { callService },
    );

    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");

    const saveTrigger = queryRequired<HTMLButtonElement>(card, ".mv-cv-save-trigger");
    expect(saveTrigger.getAttribute("aria-expanded")).toBe("false");
    expect(saveTrigger.hasAttribute("aria-controls")).toBe(false);

    // Opening mounts #mv-cv-save-bar and wires aria-controls; clicking trigger again closes it.
    saveTrigger.click();
    await card.updateComplete;
    expect(saveTrigger.getAttribute("aria-expanded")).toBe("true");
    expect(saveTrigger.getAttribute("aria-controls")).toBe("mv-cv-save-bar");
    expect(card.shadowRoot?.getElementById("mv-cv-save-bar")).not.toBeNull();
    saveTrigger.click();
    await card.updateComplete;
    expect(card.shadowRoot?.getElementById("mv-cv-save-bar")).toBeNull();
    expect(saveTrigger.hasAttribute("aria-controls")).toBe(false);

    // Reopen, move focus outside save bar, and press document Escape -> closes bar & restores focus.
    saveTrigger.click();
    await card.updateComplete;
    saveTrigger.focus();
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
      expect(card.shadowRoot?.activeElement).toBe(saveTrigger);
    });

    // Document Escape is suppressed while an action is busy; active update shows "Updating…" and
    // slider preview/commit events while busy are ignored.
    push(
      makePayload({
        entry_id: "esc_house",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living Room"],
          extract_units: ["Bedroom"],
          supply_flow: 30,
          extract_flow: 30,
        }),
      }),
    );
    await card.updateComplete;
    saveTrigger.click();
    await card.updateComplete;
    clickButton(card, ".mv-cv-start-btn");
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-start-btn").textContent).toContain(
      "Updating cross-ventilation…",
    );
    await dispatchSliderEvent(card, "airflow-preview", 80);
    await dispatchSliderEvent(card, "airflow-commit", 80);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("30\u00a0m³/h");
    document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
    serviceCall.resolve();
    await vi.waitFor(() => {
      expect(queryRequired(card, ".mv-cv-start-btn").getAttribute("aria-busy")).toBe("false");
    });

    // Live push removing assigned supply unit closes stale save bar cleanly so it doesn't pop back open.
    push(
      makePayload({
        entry_id: "esc_house",
        units: [
          makeUnit({ key: "slave_3", name: "Bedroom" }),
          makeUnit({ key: "slave_4", name: "Bath" }),
        ],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
    await setUnitRole(card, "slave_4", "supply");
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();

    // Clearing hass closes open save bar, disables footer and active-banner service actions, and exposes undefined getter.
    push(
      makePayload({
        entry_id: "esc_house",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Bath"],
          extract_units: ["Bedroom"],
          supply_flow: 30,
          extract_flow: 30,
        }),
        units: [
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f" }),
          makeUnit({ key: "slave_4", name: "Bath", profile: "s_plain" }),
        ],
      }),
    );
    await card.updateComplete;
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
    card.hass = undefined;
    await card.updateComplete;
    expect(card.hass).toBeUndefined();
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn").disabled).toBe(true);
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-resume-btn").disabled).toBe(true);
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-sensor-btn").disabled).toBe(true);
  });

  it("supports inline write-issue Retry across start, sensor, balanced fallback, and disabled offline states", async () => {
    const { card, push, callService } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "retry_house",
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            operation_mode: "manual",
            write_status: "failed",
            write_status_detail: "Timeout",
          }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f", operation_mode: "manual" }),
        ],
      }),
      { show_header: true },
      {},
      ".mv-cv-write-retry",
    );

    // With no prior session action and no assigned draft roles, Retry falls back to balanced return
    clickButton(card, ".mv-cv-write-retry");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Uncommitted user draft after entry switch clearing _lastAction does NOT hijack Retry;
    // once Start is invoked and fails/reports issue, Retry re-sends set_cross_ventilation.
    push(
      makePayload({
        entry_id: "retry_house_2",
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            operation_mode: "manual",
            write_status: "failed",
            write_status_detail: "Timeout",
          }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f", operation_mode: "manual" }),
        ],
      }),
    );
    await card.updateComplete;
    callService.mockClear();
    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-write-retry").disabled).toBe(true);

    clickButton(card, ".mv-cv-start-btn");
    await settle(card);
    callService.mockClear();
    clickButton(card, ".mv-cv-write-retry");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("meltem_ventilation", "set_cross_ventilation", {
        supply_devices: ["dev_slave_2"],
        extract_devices: ["dev_slave_3"],
        airflow: 30,
        balance_airflow: true,
      });
    });
    await settle(card);

    // After a sensor return attempt, Retry re-invokes sensor return
    push(
      makePayload({
        entry_id: "retry_house",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living Room"],
          extract_units: ["Bedroom"],
          supply_flow: 30,
          extract_flow: 30,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            operation_mode: "manual",
            write_status: "mismatch",
          }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f", operation_mode: "manual" }),
        ],
      }),
    );
    await card.updateComplete;
    callService.mockClear();
    clickButton(card, ".mv-cv-sensor-btn");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    await settle(card);

    callService.mockClear();
    clickButton(card, ".mv-cv-write-retry");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("select", "select_option", {
        entity_id: "select.slave_2_operation_mode",
        option: "automatic",
      });
    });
    await settle(card);

    // When gateway is offline or no target can be retried, Retry button is disabled
    push(
      makePayload({
        entry_id: "retry_house",
        gateway_connected: false,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", write_status: "failed" }),
          makeUnit({ key: "slave_3", name: "Bedroom" }),
        ],
      }),
    );
    await card.updateComplete;
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-write-retry").disabled).toBe(true);

    push(
      makePayload({
        entry_id: "retry_house",
        gateway_device_id: null,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "s_plain",
            available: false,
            write_status: "failed",
          }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_plain", available: false }),
        ],
      }),
    );
    await card.updateComplete;
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-write-retry").disabled).toBe(true);
  });

  it("renders a device-missing issue banner when an assigned unit loses device_id", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", device_id: "dev_slave_2" }),
          makeUnit({ key: "slave_3", name: "Bedroom", device_id: "dev_slave_3" }),
        ],
      }),
    );

    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", device_id: null }),
          makeUnit({ key: "slave_3", name: "Bedroom", device_id: "dev_slave_3" }),
        ],
      }),
    );
    await card.updateComplete;

    const alertText = card.shadowRoot?.querySelector(".mv-alert-row")?.textContent ?? "";
    expect(alertText).toContain("Living Room");
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn").disabled).toBe(true);
  });

  it("suppresses per-unit offline chips, row error styling, and redundant banner during gateway outage", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        gateway_connected: false,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", profile: "ii_fc", available: false }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f", available: false }),
        ],
      }),
      { show_header: true, language: "en" },
    );
    await vi.waitFor(() => {
      expect(
        card.shadowRoot?.querySelector(".mv-cv-header-right .mv-chip.is-error"),
      ).not.toBeNull();
    });
    const root = card.shadowRoot!;
    expect(root.querySelector(".mv-cv-header-right .mv-chip.is-error")?.textContent).toContain(
      "Gateway offline",
    );
    // Body gateway-offline alert banner and per-unit error chips / .is-error rows are suppressed.
    expect(root.querySelector(".mv-cv-gateway-offline")).toBeNull();
    expect(root.querySelectorAll(".mv-cv-unit-row.is-error")).toHaveLength(0);
    expect(root.querySelectorAll(".mv-cv-unit-row .mv-chip.is-error")).toHaveLength(0);
    // Controls remain disabled.
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn").disabled).toBe(true);

    // Headerless fallback shows the inline gateway-offline alert row.
    card.setConfig({ show_header: false, language: "en" });
    await card.updateComplete;
    expect(root.querySelector(".mv-cv-gateway-offline")).not.toBeNull();

    // When gateway is connected, an individual offline unit keeps its red Unavailable chip + .is-error row.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makePayload({
        gateway_connected: true,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", profile: "ii_fc", available: true }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f", available: false }),
        ],
      }),
    );
    await card.updateComplete;
    expect(root.querySelectorAll(".mv-cv-unit-row.is-error")).toHaveLength(1);
    expect(root.querySelector(".mv-cv-unit-row.is-error .mv-chip.is-error")?.textContent).toContain(
      "Unavailable",
    );
  });

  it("renders calm neutral Initializing header and row badges during startup while keeping role controls disabled and prioritizing gateway disconnect", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        gateway_connected: true,
        initializing: true,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            available: false,
            initializing: true,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            profile: "s_f",
            available: false,
            initializing: true,
          }),
        ],
      }),
      { show_header: true, language: "en" },
    );
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-icon-badge.is-off")).not.toBeNull();
    });
    const root = card.shadowRoot!;
    const headerChips = Array.from(root.querySelectorAll(".mv-cv-header-right .mv-chip"));
    const headerChip = headerChips.find((chip) => chip.textContent?.includes("Initializing…"));
    expect(headerChip).toBeDefined();
    expect(headerChip?.classList.contains("is-error")).toBe(false);
    expect(headerChip?.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");

    expect(root.querySelectorAll(".mv-cv-unit-row.is-error")).toHaveLength(0);
    const rowChips = Array.from(root.querySelectorAll(".mv-cv-unit-row .mv-chip.is-muted"));
    expect(rowChips).toHaveLength(2);
    for (const chip of rowChips) {
      expect(chip.textContent).toContain("Initializing…");
      expect(chip.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:progress-clock");
    }
    // Role assignment controls remain disabled until live data arrives.
    const supplyBtns = Array.from(root.querySelectorAll<HTMLButtonElement>(".role-supply"));
    const extractBtns = Array.from(root.querySelectorAll<HTMLButtonElement>(".role-extract"));
    expect(supplyBtns.every((btn) => btn.disabled)).toBe(true);
    expect(extractBtns.every((btn) => btn.disabled)).toBe(true);

    // Real gateway disconnect takes priority over initializing.
    push(
      makePayload({
        gateway_connected: false,
        initializing: true,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", available: false, initializing: true }),
          makeUnit({ key: "slave_3", name: "Bedroom", available: false, initializing: true }),
        ],
      }),
    );
    await card.updateComplete;
    expect(root.querySelector(".mv-cv-header-right .mv-chip.is-error")?.textContent).toContain(
      "Gateway offline",
    );
    expect(root.querySelectorAll(".mv-cv-unit-row .mv-chip.is-muted")).toHaveLength(0);
  });
});
