import { describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeActiveCrossVentilation, makeHousePayload, makeHouseUnit } from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeSubHass,
  mockCallService,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  makeHouseWithUnits,
  makeMixedSensorHousePayload,
  makePlainOnlyHousePayload,
  makeRichHousePayload,
  mountHouse,
  queryAll,
  queryEl,
  requireButton,
  requireButtonByText,
  requireEl,
} from "./helpers/house_card.ts";

defineElementOnce(CARD_TAG, MeltemHouseControlCard);

describe("<meltem-house-control-card> whole-house actions", () => {
  it("returns active cross-ventilation to balanced flow, clamps to cap, closes Custom drawer, and disables when offline", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Opening Custom panel then clicking Return to balanced closes Custom and sends 35/35.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    const returnBtn = requireButton(card, '.mv-cross-banner [data-action="return-balanced"]');
    expect(returnBtn.textContent).toContain("35 m³/h");
    returnBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(toasts.events.map((e) => e.message)).toContain(
      "Balanced ventilation (35 m³/h) sent to all units",
    );

    // Lower max_common_airflow clamps cross-ventilation return flow accordingly.
    callService.mockClear();
    push(makeRichHousePayload({ max_common_airflow: 25 }));
    await card.updateComplete;
    const clampedBtn = requireButton(card, '.mv-cross-banner [data-action="return-balanced"]');
    expect(clampedBtn.textContent).toContain("25 m³/h");
    clampedBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 25, extract_airflow: 25 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Offline gateway switches header icon, sets tone-red, and disables both cross-vent return buttons.
    push(makeRichHousePayload({ gateway_connected: false }));
    await card.updateComplete;
    expect(requireEl(card, "ha-card").classList.contains("tone-red")).toBe(true);
    expect(requireEl(card, ".mv-card-header ha-icon").getAttribute("icon")).toBe(
      "mdi:lan-disconnect",
    );
    expect(requireButton(card, '.mv-cross-banner [data-action="return-balanced"]').disabled).toBe(
      true,
    );
    expect(requireButton(card, '.mv-cross-banner [data-action="return-sensor"]').disabled).toBe(
      true,
    );
  });

  it("requires inline confirmation for All Off, handles toggle/Escape/Cancel, restores focus, and reflects active All Off", async () => {
    const offWrite = createDeferred<void>();
    const callService = mockCallService(() => offWrite.promise);
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-off")).not.toBeNull();
    });

    const allOffBtn = requireButton(card, ".mv-preset-off");
    expect(allOffBtn.getAttribute("aria-controls")).toBeNull();

    // Opening All Off closes an open Custom drawer, sets ARIA disclosure attrs, and focuses Cancel.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    allOffBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(allOffBtn.getAttribute("aria-expanded")).toBe("true");
    expect(allOffBtn.getAttribute("aria-controls")).toBe("mv-house-confirm-bar");
    expect(requireEl(card, ".mv-confirm-bar").getAttribute("role")).toBe("region");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(requireButton(card, ".mv-confirm-cancel"));
    });

    // Clicking All Off again toggles the confirm bar closed cleanly.
    allOffBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(allOffBtn.getAttribute("aria-controls")).toBeNull();

    // Escape and Cancel both dismiss without calling any service.
    allOffBtn.click();
    await card.updateComplete;
    allOffBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();

    allOffBtn.click();
    await card.updateComplete;
    requireButton(card, ".mv-confirm-cancel").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(callService).not.toHaveBeenCalled();

    // Confirming closes bar immediately, calls set_airflow(0, 0), emits toast, and restores focus.
    allOffBtn.click();
    await card.updateComplete;
    const confirmBtn = requireButton(card, ".mv-confirm-actions .is-danger");
    confirmBtn.focus();
    confirmBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 0, extract_airflow: 0 },
      { device_id: "dev_gateway" },
    );

    offWrite.resolve();
    await vi.waitFor(() => {
      expect(allOffBtn.disabled).toBe(false);
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(allOffBtn);
    });
    expect(toasts.events.map((e) => e.message)).toContain("Turn-off command sent to all units");

    // Active All-Off state highlights .mv-preset-off with aria-pressed="true" and keeps 0% fills mounted for smooth transitions.
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "off",
            supply_air_flow: 0,
            extract_air_flow: 0,
          }),
        ],
        { total_supply_air_flow: 0, total_extract_air_flow: 0, total_airflow_balance: 0 },
      ),
    );
    await card.updateComplete;
    expect(allOffBtn.classList.contains("is-active")).toBe(true);
    expect(allOffBtn.getAttribute("aria-pressed")).toBe("true");
    expect(requireEl(card, ".mv-flow-fill.is-supply").getAttribute("style")).toBe("width: 0%;");
    expect(requireEl(card, ".mv-flow-fill.is-extract").getAttribute("style")).toBe("width: 0%;");
    expect(requireEl(card, ".mv-balance-fill.dir-negative").getAttribute("style")).toBe(
      "width: 0%;",
    );
    expect(requireEl(card, ".mv-balance-fill.dir-positive").getAttribute("style")).toBe(
      "width: 0%;",
    );

    // Negative extract-dominant balance activates the negative half while keeping positive at 0%.
    push(
      makeHousePayload({
        total_supply_air_flow: 40,
        total_extract_air_flow: 100,
        total_airflow_balance: -60,
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-balance-fill.dir-negative").getAttribute("style")).not.toBe(
      "width: 0%;",
    );
    expect(requireEl(card, ".mv-balance-fill.dir-positive").getAttribute("style")).toBe(
      "width: 0%;",
    );
  });

  it("applies sequential house presets and reports partial mid-batch failures in DE", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-presets-seg")).not.toBeNull();
    });

    // Direct Low preset calls select.select_option sequentially for all 3 available units.
    requireButtonByText(card, ".mv-preset-btn", "Low").click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["select", "select_option", { entity_id: "select.slave_2_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_3_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_4_preset_mode", option: "low" }],
    ]);
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Sent “Low” to all units");

    // Mid-batch failure in DE stops on unit #2, reports unit #1 as updated, and dismisses cleanly.
    card.setConfig({ show_header: true, language: "de" });
    push(makeHousePayload({ language: "de" }));
    await card.updateComplete;

    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("timeout"));
    requireButtonByText(card, ".mv-preset-btn", "Mittel").click();
    await vi.waitFor(() => {
      const errText = requireEl(card, ".mv-error-box").textContent ?? "";
      expect(errText).toContain("Bedroom fehlgeschlagen");
      expect(errText).toContain("Bereits aktualisiert: Living");
    });
    expect(callService).toHaveBeenCalledTimes(2);

    requireButton(card, ".mv-error-box .mv-retry-btn").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-error-box")).toBeNull();
  });

  it("toggles whole-house Intensive, handles partial intensive with busy lock and errors, and hides when unsupported", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-intensive")).not.toBeNull();
    });

    // Turn on all 3 intensive switches sequentially.
    const intensiveBtn = requireButton(card, ".mv-preset-intensive");
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["switch", "turn_on", { entity_id: "switch.slave_2_intensive" }],
      ["switch", "turn_on", { entity_id: "switch.slave_3_intensive" }],
      ["switch", "turn_on", { entity_id: "switch.slave_4_intensive" }],
    ]);
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain(
      "Intensive ventilation sent to all units",
    );

    // When all units are active, clicking turns off all 3 sequentially.
    push(
      makeHousePayload({
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", intensive_active: true }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", intensive_active: true }),
          makeHouseUnit({ key: "slave_4", name: "Bath", intensive_active: true }),
        ],
      }),
    );
    await card.updateComplete;
    expect(intensiveBtn.getAttribute("aria-pressed")).toBe("true");
    callService.mockClear();
    toasts.clear();
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
    });
    expect(callService.mock.calls).toEqual([
      ["switch", "turn_off", { entity_id: "switch.slave_2_intensive" }],
      ["switch", "turn_off", { entity_id: "switch.slave_3_intensive" }],
      ["switch", "turn_off", { entity_id: "switch.slave_4_intensive" }],
    ]);
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Intensive stop sent to all units");

    // Partial intensive (1 of 2 online active, 1 offline): aria-pressed="mixed", hint tooltip, busy lock, partial toast.
    const pendingIntensive = createDeferred<void>();
    callService.mockReset();
    callService.mockImplementationOnce(() => pendingIntensive.promise);
    toasts.clear();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", available: true, intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true, intensive_active: false }),
      ]),
    );
    await card.updateComplete;
    expect(intensiveBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(intensiveBtn.classList.contains("is-partial")).toBe(true);
    expect(requireEl<MeltemTooltip>(card, ".mv-actions-head-left mv-tooltip").text).toContain(
      "Intensive active on 1 of 2 online units",
    );

    intensiveBtn.click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 1 unit…");
    expect(intensiveBtn.disabled).toBe(true);
    intensiveBtn.click();
    expect(callService).toHaveBeenCalledTimes(1);
    expect(callService).toHaveBeenCalledWith("switch", "turn_on", {
      entity_id: "switch.slave_4_intensive",
    });

    pendingIntensive.resolve();
    await vi.waitFor(() => {
      expect(intensiveBtn.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain(
      "Intensive ventilation sent to 1/3 units",
    );

    // Mid-batch sequential failure stops on unit #2 and reports unit #1.
    push(makeHousePayload());
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus err"));
    intensiveBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bedroom failed (bus err). Already updated: Living.",
      );
    });
    expect(callService).toHaveBeenCalledTimes(2);

    // Units without intensive_entity_id hide the Intensive button completely.
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", intensive_entity_id: null }),
        makeHouseUnit({ key: "slave_3", name: "Bath", intensive_entity_id: null }),
      ]),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-preset-intensive")).toBeNull();
  });

  it("manages Custom slider drawer, preview/cancel, cap clamping, error retention, busy state, and focus restoration", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const richPayload = makeRichHousePayload();
    const { hass, push } = makeSubHass(richPayload, { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-custom")).not.toBeNull();
    });

    const customBtn = requireButton(card, ".mv-preset-custom");
    expect(customBtn.getAttribute("aria-controls")).toBeNull();

    // Open, toggle closed, Escape dismiss, Cancel dismiss.
    customBtn.click();
    await card.updateComplete;
    expect(customBtn.getAttribute("aria-expanded")).toBe("true");
    expect(customBtn.getAttribute("aria-controls")).toBe("mv-house-custom-panel");
    const initialSlider = requireEl<MeltemAirflowSlider>(
      card,
      ".mv-custom-panel mv-airflow-slider",
    );
    expect(initialSlider.min).toBe(1);
    expect(initialSlider.max).toBe(97);
    expect(initialSlider.value).toBe(35);
    const customChevron = requireEl(card, ".mv-preset-custom .mv-disclosure-chevron");
    expect(customChevron.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(customChevron.classList.contains("is-open")).toBe(true);

    customBtn.click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(customChevron.getAttribute("icon")).toBe("mdi:chevron-down");
    expect(customChevron.classList.contains("is-open")).toBe(false);

    customBtn.click();
    await card.updateComplete;
    customBtn.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    customBtn.click();
    await card.updateComplete;
    requireButton(card, ".mv-custom-actions .mv-btn-secondary").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    // Preview, non-finite payloads, modified/prevented Escape, and airflow-cancel.
    customBtn.click();
    await card.updateComplete;
    const slider = requireEl<MeltemAirflowSlider>(card, ".mv-custom-panel mv-airflow-slider");
    const applyBtn = requireButton(card, ".mv-custom-actions .mv-btn-tonal");
    const cancelBtn = requireButton(card, ".mv-custom-actions .mv-btn-secondary");
    expect(applyBtn.textContent).toContain("35 m³/h");

    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: Number.NaN } }));
    slider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: Number.POSITIVE_INFINITY } }),
    );
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("35 m³/h");

    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 72 } }));
    await card.updateComplete;
    expect(slider.value).toBe(35);
    expect(applyBtn.textContent).toContain("72 m³/h");

    slider.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", ctrlKey: true, bubbles: true }),
    );
    const preventedEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    preventedEsc.preventDefault();
    slider.dispatchEvent(preventedEsc);
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    slider.dispatchEvent(new CustomEvent("airflow-cancel", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(slider.value).toBe(35);
    expect(applyBtn.textContent).toContain("35 m³/h");
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    // Shrinking max_common_airflow while open clamps Apply label & service payload.
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 95 } }));
    await card.updateComplete;
    push(makeRichHousePayload({ max_common_airflow: 80 }));
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("80 m³/h");

    // Failed Apply keeps Custom panel open and shows error box.
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    applyBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Modbus busy");
    });
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    // In-flight Apply disables Cancel, marks aria-busy, shows plural Applying chip, then closes & restores focus.
    const pendingApply = createDeferred<void>();
    callService.mockReset();
    callService.mockImplementationOnce(() => pendingApply.promise);
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    await card.updateComplete;
    applyBtn.focus();
    applyBtn.click();
    await card.updateComplete;
    expect(cancelBtn.disabled).toBe(true);
    expect(applyBtn.getAttribute("aria-busy")).toBe("true");
    expect(requireEl(card, ".mv-presets-row").getAttribute("aria-busy")).toBe("true");
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 3 units…");
    expect(
      requireEl(card, ".mv-house-status-live .mv-chip").classList.contains("mv-pending-pulse"),
    ).toBe(true);

    pendingApply.resolve();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement).toBe(customBtn);
    });
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 55, extract_airflow: 55 },
      { device_id: "dev_gateway" },
    );
    expect(toasts.events.map((e) => e.message)).toContain("Sent 55 m³/h to all units");
  });

  it("hides sensor actions on plain-only setups and handles mixed-house Auto and cross-vent Sensor return", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(
      makePlainOnlyHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Hall"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        }),
      }),
      { callService },
    );
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Plain-only house hides Auto button and banner Sensor control button.
    expect(queryEl(card, ".mv-preset-sensor")).toBeNull();
    expect(queryEl(card, '[data-action="return-sensor"]')).toBeNull();
    expect(
      requireButton(card, '[data-action="return-balanced"]').classList.contains("mv-btn-tonal"),
    ).toBe(true);

    // Mixed house: Auto button shows partial state + hint tooltip, targets only non-sensor Living.
    push(
      makeMixedSensorHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      }),
    );
    await card.updateComplete;
    const autoBtn = requireButton(card, ".mv-preset-sensor");
    expect(autoBtn.getAttribute("aria-pressed")).toBe("mixed");
    expect(autoBtn.classList.contains("is-partial")).toBe(true);
    expect(requireEl<MeltemTooltip>(card, ".mv-actions-head-left mv-tooltip").text).toContain(
      "Sensor control active on 1 of 2 online sensor-equipped units",
    );

    autoBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.slave_2_operation_mode",
      option: "automatic",
    });
    await vi.waitFor(() => {
      expect(autoBtn.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control sent to 1/3 units");

    // Banner Sensor control on mixed house is secondary (before tonal Balanced), switches Living -> automatic AND Bath -> 35/35.
    const bannerActions = queryAll<HTMLButtonElement>(
      card,
      '.mv-cross-banner [data-action^="return-"]',
    ).map((b) => b.dataset.action);
    expect(bannerActions).toEqual(["return-sensor", "return-balanced"]);
    const bannerSensorBtn = requireButton(card, '.mv-cross-banner [data-action="return-sensor"]');
    expect(bannerSensorBtn.classList.contains("mv-btn-secondary")).toBe(true);

    callService.mockClear();
    toasts.clear();
    bannerSensorBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      [
        "select",
        "select_option",
        { entity_id: "select.slave_2_operation_mode", option: "automatic" },
      ],
      [
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_slave_4" },
      ],
    ]);
    await vi.waitFor(() => {
      expect(bannerSensorBtn.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain(
      "Sent sensor control (1) and balanced 35 m³/h (1 without sensors)",
    );

    // When all sensor units are already active while plain Bath is unbalanced: Auto sends 0 writes; banner restores Bath.
    push(
      makeMixedSensorHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
        units: [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "automatic",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bedroom",
            operation_mode: "humidity_control",
            default_sensor_mode: "humidity_control",
          }),
          makeHouseUnit({
            key: "slave_4",
            name: "Bath",
            supply_air_flow: 0,
            extract_air_flow: 60,
            operation_mode_entity_id: null,
            default_sensor_mode: null,
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(autoBtn.getAttribute("aria-pressed")).toBe("true");
    expect(autoBtn.classList.contains("is-active")).toBe(true);
    callService.mockClear();
    toasts.clear();
    autoBtn.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();

    bannerSensorBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 35, extract_airflow: 35 },
      { device_id: "dev_slave_4" },
    );
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain(
      "Balanced ventilation (35 m³/h) sent to 1/3 units",
    );
  });

  it("promotes Sensor control on pure sensor setups and reports mid-batch sequential failures", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "unbalanced",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bedroom",
            operation_mode: "unbalanced",
            default_sensor_mode: "humidity_control",
          }),
        ],
        {
          active_cross_ventilation: makeActiveCrossVentilation({
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bedroom"],
            supply_flow: 40,
            extract_flow: 40,
          }),
        },
      ),
      { callService },
    );
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Pure sensor house promotes Sensor control (tonal, rightmost) and switches -FC + -F sequentially.
    const bannerActions = queryAll<HTMLButtonElement>(
      card,
      '.mv-cross-banner [data-action^="return-"]',
    ).map((b) => b.dataset.action);
    expect(bannerActions).toEqual(["return-balanced", "return-sensor"]);
    const promotedSensorBtn = requireButton(card, '.mv-cross-banner [data-action="return-sensor"]');
    expect(promotedSensorBtn.classList.contains("mv-btn-tonal")).toBe(true);

    promotedSensorBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      [
        "select",
        "select_option",
        { entity_id: "select.slave_2_operation_mode", option: "automatic" },
      ],
      [
        "select",
        "select_option",
        { entity_id: "select.slave_3_operation_mode", option: "humidity_control" },
      ],
    ]);
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control sent to all units");

    // Mid-batch failure on Auto button reports already-updated unit.
    const autoBtn = requireButton(card, ".mv-preset-sensor");
    await vi.waitFor(() => {
      expect(autoBtn.disabled).toBe(false);
    });
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus timeout"));
    autoBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bedroom failed (bus timeout). Already updated: Living.",
      );
    });

    // Mid-batch failure on plain unit during banner Sensor control also reports already-updated sensor unit.
    push(
      makeMixedSensorHousePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      }),
    );
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bath timeout"));
    requireButton(card, '.mv-cross-banner [data-action="return-sensor"]').click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bath failed (bath timeout). Already updated: Living.",
      );
    });
  });

  it("toasts when sensor control is already active and localizes empty errors in DE", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const callService = mockCallService(async () => {
      throw {};
    });
    const { hass, push } = makeSubHass(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Wohnzimmer",
            operation_mode: "co2_control",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Büro",
            operation_mode: "humidity_control",
            default_sensor_mode: "humidity_control",
          }),
        ],
        { language: "de" },
      ),
      { callService },
    );
    const card = mountHouse({ show_header: true, language: "de" }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-sensor")).not.toBeNull();
    });

    // Empty error object falls back to localized German "Unbekannter Fehler".
    requireButton(card, ".mv-house-presets-seg .mv-preset-btn").click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Unbekannter Fehler");
    });

    // Clicking Auto when already active sends 0 writes, clears _actionError, and shows DE info toast.
    callService.mockClear();
    requireButton(card, ".mv-preset-sensor").click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(queryEl(card, ".mv-error-box")).toBeNull();
    expect(toasts.events.map((e) => e.message)).toContain("Sensorregelung ist bereits aktiv");

    // Banner Sensor control when sensor units are active & plain units already balanced also toasts with 0 writes.
    card.setConfig({ show_header: true, language: "en" });
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({
            key: "slave_2",
            name: "Living",
            operation_mode: "automatic",
            default_sensor_mode: "automatic",
          }),
          makeHouseUnit({
            key: "slave_3",
            name: "Bath",
            operation_mode_entity_id: null,
            default_sensor_mode: null,
            supply_air_flow: 35,
            extract_air_flow: 35,
          }),
        ],
        {
          language: "en",
          active_cross_ventilation: makeActiveCrossVentilation({
            active: true,
            supply_units: ["Living"],
            extract_units: ["Bath"],
            supply_flow: 35,
            extract_flow: 35,
          }),
        },
      ),
    );
    await card.updateComplete;
    toasts.clear();
    requireButton(card, '.mv-cross-banner [data-action="return-sensor"]').click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control is already active");
  });
});
