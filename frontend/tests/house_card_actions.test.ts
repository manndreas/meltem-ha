import { describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeActiveCrossVentilation,
  makeAlertItem,
  makeHousePayload,
  makeHouseUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeSubHass,
  mockCallService,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  clickPresetMenuOption,
  makeHouseWithUnits,
  makeMixedSensorHousePayload,
  makePlainOnlyHousePayload,
  makeRichHousePayload,
  mountHouse,
  openPresetMenu,
  queryAll,
  queryEl,
  requireButton,
  requireButtonByText,
  requireEl,
  seedCrossVentFavorites,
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

    // Offline gateway switches header icon badge to error and disables both cross-vent return buttons.
    push(makeRichHousePayload({ gateway_connected: false }));
    await card.updateComplete;
    expect(requireEl(card, ".mv-icon-badge").classList.contains("is-error")).toBe(true);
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

  it("requires inline confirmation for All Off without conflicting aria-pressed, restores focus, and reflects balance directions", async () => {
    const offWrite = createDeferred<void>();
    const callService = mockCallService(() => offWrite.promise);
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-off")).not.toBeNull();
    });

    const allOffBtn = requireButton(card, ".mv-preset-off");
    expect(allOffBtn.hasAttribute("aria-pressed")).toBe(false);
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

    // Active All-Off state highlights .mv-preset-off visually without conflicting aria-pressed.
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
    expect(allOffBtn.hasAttribute("aria-pressed")).toBe(false);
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

  it("operates Preset dropdown menu with bus-safe deduplication, keyboard nav, live batch progress, and Retry remaining on partial failure", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-menu-trigger")).not.toBeNull();
    });

    // Unanimous Medium displays directly on the Preset trigger pill.
    const presetTrigger = requireButton(card, ".mv-preset-menu-trigger");
    expect(presetTrigger.textContent).toContain("Medium");
    expect(presetTrigger.classList.contains("is-active")).toBe(true);

    // Selecting already-active Medium is a bus-safe no-op (zero Modbus writes).
    await clickPresetMenuOption(card, "Medium");
    expect(callService).not.toHaveBeenCalled();

    // ArrowDown opens menu and focuses first enabled item; non-arrow/modified keys are ignored; Tab on panel closes it.
    presetTrigger.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    presetTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", ctrlKey: true, bubbles: true }),
    );
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("false");

    presetTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("true");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement?.textContent).toContain("Low");
    });
    requireEl(card, '[data-menu="preset"] .mv-menu-panel').dispatchEvent(
      new KeyboardEvent("keydown", { key: "Tab", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("false");

    // Outside pointerdown also closes an open preset menu.
    await openPresetMenu(card);
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("false");

    // ArrowUp opens menu and focuses last enabled item (Night ventilation).
    presetTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement?.textContent).toContain("Night ventilation");
    });
    // Escape closes preset menu and restores focus to trigger.
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("false");

    // Selecting Low runs sequentially across all 3 units with live batch_progress updates.
    const unit1 = createDeferred<void>();
    const unit2 = createDeferred<void>();
    const unit3 = createDeferred<void>();
    callService
      .mockImplementationOnce(() => unit1.promise)
      .mockImplementationOnce(() => unit2.promise)
      .mockImplementationOnce(() => unit3.promise);

    await clickPresetMenuOption(card, "Low");
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 3 units…");
    unit1.resolve();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying 1/3…");
    });
    unit2.resolve();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying 2/3…");
    });
    unit3.resolve();
    await vi.waitFor(() => {
      expect(presetTrigger.disabled).toBe(false);
    });
    expect(callService.mock.calls).toEqual([
      ["select", "select_option", { entity_id: "select.slave_2_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_3_preset_mode", option: "low" }],
      ["select", "select_option", { entity_id: "select.slave_4_preset_mode", option: "low" }],
    ]);
    expect(toasts.events.map((e) => e.message)).toContain("Sent “Low” to all units");

    // Mixed presets show generic "Preset" label and skip units already running target preset.
    callService.mockReset();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "high" }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false, preset_mode: "low" }),
      ]),
    );
    await card.updateComplete;
    // Partial outage where every online unit already runs "high" is a bus-safe no-op.
    await clickPresetMenuOption(card, "High");
    expect(callService).not.toHaveBeenCalled();

    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "high" }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", preset_mode: "low" }),
        makeHouseUnit({ key: "slave_4", name: "Bath", preset_mode: "medium" }),
      ]),
    );
    await card.updateComplete;
    expect(presetTrigger.textContent).toContain("Mode");
    expect(presetTrigger.classList.contains("is-active")).toBe(false);

    await clickPresetMenuOption(card, "High");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      ["select", "select_option", { entity_id: "select.slave_3_preset_mode", option: "high" }],
      ["select", "select_option", { entity_id: "select.slave_4_preset_mode", option: "high" }],
    ]);
    await settle(card);

    // Mid-batch failure in DE shows localized error + "Verbleibende wiederholen" which retries ONLY remaining units.
    card.setConfig({ show_header: true, language: "de" });
    push(
      makeHouseWithUnits(
        [
          makeHouseUnit({ key: "slave_2", name: "Living", preset_mode: "low" }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", preset_mode: "low" }),
          makeHouseUnit({ key: "slave_4", name: "Bath", preset_mode: "low" }),
        ],
        { language: "de" },
      ),
    );
    await card.updateComplete;

    callService.mockReset();
    toasts.clear();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("timeout"));
    await clickPresetMenuOption(card, "Mittel");
    await vi.waitFor(() => {
      const errText = requireEl(card, ".mv-error-box").textContent ?? "";
      expect(errText).toContain("Bedroom fehlgeschlagen");
      expect(errText).toContain("Bereits aktualisiert: Living");
    });
    const retryRemainingBtn = requireButton(card, '[data-action="retry-remaining"]');
    expect(retryRemainingBtn.textContent).toContain("Verbleibende wiederholen");

    // Clicking Retry remaining calls ONLY Bedroom and Bath (never re-writes Living!).
    callService.mockReset();
    callService.mockResolvedValue(undefined);
    retryRemainingBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      ["select", "select_option", { entity_id: "select.slave_3_preset_mode", option: "medium" }],
      ["select", "select_option", { entity_id: "select.slave_4_preset_mode", option: "medium" }],
    ]);
    await settle(card);
    expect(queryEl(card, ".mv-error-box")).toBeNull();
    expect(toasts.events.map((e) => e.message)).toContain("„Mittel“ an alle Geräte gesendet");
  });

  it("toggles whole-house Intensive, guards partial intensive with a 2-option inline confirm bar, and hides when unsupported", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-intensive")).not.toBeNull();
    });

    // Turn on all 3 intensive switches sequentially.
    const intensiveBtn = requireButton(card, ".mv-preset-intensive");
    expect(intensiveBtn.getAttribute("aria-pressed")).toBe("false");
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

    // Partial intensive (1 of 3 active): inline count `Intensive (1/3)` + 2-option confirm bar instead of blind toggle!
    callService.mockReset();
    toasts.clear();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", available: true, intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true, intensive_active: false }),
      ]),
    );
    await card.updateComplete;
    expect(intensiveBtn.textContent).toContain("Intensive (1/3)");
    expect(intensiveBtn.classList.contains("is-partial")).toBe(true);
    expect(intensiveBtn.hasAttribute("aria-pressed")).toBe(false);
    expect(intensiveBtn.getAttribute("aria-expanded")).toBe("false");

    // Clicking opens 2-option inline confirm bar with ZERO immediate service writes.
    intensiveBtn.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(intensiveBtn.getAttribute("aria-expanded")).toBe("true");
    const confirmBar = requireEl(card, "#mv-house-intensive-confirm-bar");
    expect(confirmBar.textContent).toContain("Intensive active in 1 of 3 rooms");
    expect(requireButton(card, '[data-action="intensive-start-remaining"]').textContent).toContain(
      "Start remaining (1)",
    );
    expect(requireButton(card, '[data-action="intensive-stop-active"]').textContent).toContain(
      "Stop active (1)",
    );

    // Escape and Cancel both dismiss partial confirm bar and restore focus.
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-intensive-confirm-bar")).toBeNull();

    intensiveBtn.click();
    await card.updateComplete;
    requireButton(card, "#mv-house-intensive-confirm-bar .mv-confirm-cancel").click();
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-intensive-confirm-bar")).toBeNull();

    // Payload leaving partial intensive state auto-closes the open partial confirm bar.
    intensiveBtn.click();
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-intensive-confirm-bar")).not.toBeNull();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", available: true, intensive_active: false }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true, intensive_active: false }),
      ]),
    );
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-intensive-confirm-bar")).toBeNull();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", available: true, intensive_active: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true, intensive_active: false }),
      ]),
    );
    await card.updateComplete;

    // Reopen and choose "Stop active (1)" -> turns OFF only Living!
    intensiveBtn.click();
    await card.updateComplete;
    requireButton(card, '[data-action="intensive-stop-active"]').click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith("switch", "turn_off", {
      entity_id: "switch.slave_2_intensive",
    });
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Intensive stop sent to 1/3 units");

    // Reopen and choose "Start remaining (1)" -> turns ON only Bath!
    const pendingIntensive = createDeferred<void>();
    callService.mockReset();
    callService.mockImplementationOnce(() => pendingIntensive.promise);
    toasts.clear();
    intensiveBtn.click();
    await card.updateComplete;
    requireButton(card, '[data-action="intensive-start-remaining"]').click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 1 unit…");
    expect(intensiveBtn.disabled).toBe(true);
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

  it("renders Cross-ventilation favorites dropdown, invokes 1-tap set_cross_ventilation, falls back to Studio when blocked, and syncs cross-tab storage", async () => {
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    seedCrossVentFavorites("entry_1", [
      {
        id: "fav_bal",
        name: "Summer Cooling",
        supply_units: ["slave_2", "slave_3"],
        extract_units: ["slave_4"],
        airflow: 35,
        balance_airflow: true,
      },
      {
        id: "fav_unbal",
        name: "Kitchen Boost",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
        airflow: 50,
        balance_airflow: false,
      },
    ]);

    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(makeHousePayload({ entry_id: "entry_1" }), { callService });
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, '.mv-menu-anchor[data-menu="cv"]')).not.toBeNull();
    });

    const cvTrigger = requireButton(card, ".mv-preset-cv");
    expect(cvTrigger.getAttribute("aria-haspopup")).toBe("menu");
    // ArrowDown opens CV menu, Escape closes it, and pointerdown inside anchor keeps it open.
    cvTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    cvTrigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("false");

    // Escape on menu panel itself also closes CV menu cleanly.
    cvTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    requireEl(card, '[data-menu="cv"] .mv-menu-panel').dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("false");

    cvTrigger.click();
    await card.updateComplete;

    // Menu shows both favorites (with Unbalanced badge on second), divider, Studio link, and browser-local footer.
    const menuItems = queryAll<HTMLButtonElement>(card, '[data-menu="cv"] .mv-menu-item');
    expect(menuItems).toHaveLength(3);
    expect(menuItems[0].textContent).toContain("Summer Cooling");
    expect(menuItems[0].textContent).toContain("2→1 · 35\u00a0m³/h");
    expect(menuItems[1].textContent).toContain("Kitchen Boost");
    expect(menuItems[1].textContent).toContain("Unbalanced");
    expect(menuItems[1].classList.contains("mv-house-fav-unbalanced")).toBe(true);
    expect(menuItems[2].textContent).toContain("Open cross-ventilation studio");
    expect(requireEl(card, '[data-menu="cv"] .mv-menu-footer').textContent).toContain(
      "Saved in this browser",
    );

    // 1-tap invokes meltem_ventilation.set_cross_ventilation cleanly.
    menuItems[0].click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("meltem_ventilation", "set_cross_ventilation", {
        supply_devices: ["dev_slave_2", "dev_slave_3"],
        extract_devices: ["dev_slave_4"],
        airflow: 35,
        balance_airflow: true,
      });
    });
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Sent “Summer Cooling” to all units");

    // Service error from 1-tap favorite surfaces inline error banner.
    callService.mockRejectedValueOnce(new Error("Cross-vent failed"));
    cvTrigger.click();
    await card.updateComplete;
    requireButtonByText(card, '[data-menu="cv"] .mv-menu-item', "Kitchen Boost").click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Cross-vent failed");
    });

    // When a participating unit is frosted, clicking the favorite falls back to navigating to Studio instead of calling service.
    callService.mockClear();
    push(
      makeHousePayload({
        entry_id: "entry_1",
        alerts: [
          makeAlertItem({
            code: "unit_frost",
            severity: "warning",
            unit_key: "slave_4",
            title: "Bath frost",
          }),
        ],
      }),
    );
    await card.updateComplete;
    const nav = captureEvents<{ replace: boolean }>(window, "location-changed");
    cvTrigger.click();
    await card.updateComplete;
    requireButtonByText(card, '[data-menu="cv"] .mv-menu-item', "Summer Cooling").click();
    expect(callService).not.toHaveBeenCalled();
    expect(nav.events).toHaveLength(1);
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    // Clicking "Open cross-ventilation studio" menu item also navigates cleanly.
    window.history.replaceState(null, "", "/meltem-ventilation/overview");
    cvTrigger.click();
    await card.updateComplete;
    requireButtonByText(
      card,
      '[data-menu="cv"] .mv-menu-item',
      "Open cross-ventilation studio",
    ).click();
    expect(window.location.pathname).toBe("/meltem-ventilation/cross-ventilation");

    // Cross-tab storage event for unrelated key is ignored; clearing storage closes open CV menu and reverts pill.
    cvTrigger.click();
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated_key" }));
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");

    window.localStorage.clear();
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    await card.updateComplete;
    expect(queryEl(card, '[data-menu="cv"]')).toBeNull();
    expect(requireButton(card, ".mv-preset-cv").hasAttribute("aria-haspopup")).toBe(false);
  });

  it("manages inline Custom panel with 2 coupled/split sliders, Linked switch, fireplace warning, 0/0 guard, and split set_airflow writes", async () => {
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

    // Open Custom panel: defaults to coupled (`role="switch"`, `aria-checked="true"`) with 2 sliders.
    customBtn.click();
    await card.updateComplete;
    expect(customBtn.getAttribute("aria-expanded")).toBe("true");
    expect(customBtn.getAttribute("aria-controls")).toBe("mv-house-custom-panel");

    const linkSwitch = requireButton(card, '.mv-custom-bracket[role="switch"]');
    expect(linkSwitch.getAttribute("aria-checked")).toBe("true");
    expect(requireEl(card, ".mv-custom-link-status").textContent?.trim()).toBe("Airflow · Linked");

    const supplySlider = requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="supply"]',
    );
    const extractSlider = requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="extract"]',
    );
    expect(supplySlider.min).toBe(0);
    expect(supplySlider.max).toBe(97);
    expect(supplySlider.value).toBe(35);
    expect(extractSlider.value).toBe(35);
    expect(requireEl(card, ".mv-custom-headline").textContent?.trim()).toBe("35m³/h");

    // Coupled preview & commit synchronize both sliders together; non-finite values are ignored.
    const applyBtn = requireButton(card, ".mv-custom-actions .mv-btn-tonal");
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: Number.NaN } }),
    );
    extractSlider.dispatchEvent(
      new CustomEvent("airflow-commit", { detail: { value: Number.POSITIVE_INFINITY } }),
    );
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("35 m³/h");

    extractSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 60 } }));
    await card.updateComplete;
    expect(requireEl(card, ".mv-custom-headline").textContent?.trim()).toBe("60m³/h");
    expect(applyBtn.textContent).toContain("60 m³/h");

    supplySlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 48 } }));
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("48 m³/h");

    supplySlider.dispatchEvent(
      new CustomEvent("airflow-cancel", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("35 m³/h");

    // 0/0 guard prevents bypassing All Off confirmation and shows custom_use_all_off hint.
    supplySlider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 0 } }));
    await card.updateComplete;
    expect(applyBtn.disabled).toBe(true);
    expect(requireEl(card, ".mv-custom-guard-hint").textContent).toContain(
      "Use “All off” to stop all units.",
    );

    // Unlink -> Split mode allows independent supply/extract, shows imbalance fireplace warning, and sends split set_airflow.
    linkSwitch.click();
    await card.updateComplete;
    expect(linkSwitch.getAttribute("aria-checked")).toBe("false");
    expect(requireEl(card, ".mv-custom-link-status").textContent?.trim()).toBe("Airflow · Split");
    expect(queryEl(card, ".mv-custom-bracket.is-split")).not.toBeNull();

    supplySlider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    extractSlider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 30 } }));
    await card.updateComplete;
    const customHeadline = requireEl(card, ".mv-custom-headline");
    expect(customHeadline.querySelector(".mv-sr-only")?.textContent?.trim()).toBe(
      "Supply 55 m³/h, Extract 30 m³/h",
    );
    const splitVisual = customHeadline.querySelector<HTMLElement>("bdi.mv-custom-split-nums");
    expect(splitVisual?.getAttribute("dir")).toBe("ltr");
    expect(splitVisual?.getAttribute("aria-hidden")).toBe("true");
    expect(splitVisual?.textContent?.trim()).toBe("55↑/30↓");
    expect(customHeadline.querySelector(".mv-custom-hero-unit")?.getAttribute("aria-hidden")).toBe(
      "true",
    );
    const warnLive = requireEl(card, '.mv-custom-warn-live[role="alert"]');
    expect(warnLive.classList.contains("is-empty")).toBe(false);
    expect(warnLive.textContent).toContain("+25 m³/h");
    expect(warnLive.textContent).toContain("combustion appliances");
    expect(applyBtn.disabled).toBe(false);
    expect(applyBtn.textContent).toContain("55/30 m³/h");

    // Negative delta formats with typographic minus.
    extractSlider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 75 } }));
    await card.updateComplete;
    expect(warnLive.textContent).toContain("\u221220 m³/h");
    extractSlider.dispatchEvent(
      new CustomEvent("airflow-cancel", { bubbles: true, composed: true }),
    );
    await card.updateComplete;

    // Shrinking max_common_airflow while open clamps Apply label & service payload.
    supplySlider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 95 } }));
    await card.updateComplete;
    push(makeRichHousePayload({ max_common_airflow: 80 }));
    await card.updateComplete;
    expect(applyBtn.textContent).toContain("80/30 m³/h");

    // Failed Apply keeps Custom panel open and shows error box.
    callService.mockRejectedValueOnce(new Error("Modbus busy"));
    applyBtn.click();
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Modbus busy");
    });
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    // In-flight Split Apply sends supply_airflow=80, extract_airflow=30, disables Cancel, closes on success, restores focus.
    const pendingApply = createDeferred<void>();
    const cancelBtn = requireButton(card, ".mv-custom-actions .mv-btn-secondary");
    callService.mockReset();
    callService.mockImplementationOnce(() => pendingApply.promise);
    applyBtn.focus();
    applyBtn.click();
    await card.updateComplete;
    expect(cancelBtn.disabled).toBe(true);
    expect(applyBtn.getAttribute("aria-busy")).toBe("true");
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Applying to 3 units…");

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
      { supply_airflow: 80, extract_airflow: 30 },
      { device_id: "dev_gateway" },
    );
    expect(toasts.events.map((e) => e.message)).toContain("Sent 80/30 m³/h to all units");

    // Re-linking from positive split (55/30) syncs extract to supply (55/55); re-linking from 0/45 recovers 45/45!
    customBtn.click();
    await card.updateComplete;
    const linkAgain = requireButton(card, '.mv-custom-bracket[role="switch"]');
    expect(linkAgain.getAttribute("aria-checked")).toBe("true");
    linkAgain.click();
    await card.updateComplete;
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="supply"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 55 } }));
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="extract"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 30 } }));
    await card.updateComplete;
    linkAgain.click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-custom-headline").textContent?.trim()).toBe("55m³/h");

    linkAgain.click();
    await card.updateComplete;
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="supply"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 0 } }));
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="extract"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 45 } }));
    await card.updateComplete;
    linkAgain.click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-custom-headline").textContent?.trim()).toBe("45m³/h");

    // Inside pointerdown keeps Custom popout open; outside pointerdown closes it cleanly.
    const customPanelEl = requireEl(card, ".mv-custom-panel");
    customPanelEl.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    // Re-open and verify Cancel closes Custom panel and restores focus.
    customBtn.click();
    await card.updateComplete;
    requireButton(card, ".mv-custom-actions .mv-btn-secondary").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
  });

  it("hides Auto menu option on plain-only setups and handles mixed-house Auto and cross-vent Sensor return", async () => {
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

    // Plain-only house hides Auto inside Preset menu and hides banner Sensor control button.
    await openPresetMenu(card);
    expect(queryAll(card, '[data-menu="preset"] .mv-menu-item')).toHaveLength(3);
    expect(queryEl(card, '[data-action="return-sensor"]')).toBeNull();
    expect(
      requireButton(card, '[data-action="return-balanced"]').classList.contains("mv-btn-tonal"),
    ).toBe(true);

    // Mixed house: Preset pill displays `Auto (1/3)` partial badge and targets only non-sensor Living.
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
    const presetTrigger = requireButton(card, ".mv-preset-menu-trigger");
    expect(presetTrigger.textContent).toContain("Auto (1/3)");
    expect(presetTrigger.classList.contains("is-partial")).toBe(true);

    await clickPresetMenuOption(card, "Auto");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
    });
    expect(callService).toHaveBeenCalledWith("select", "select_option", {
      entity_id: "select.slave_2_operation_mode",
      option: "automatic",
    });
    await vi.waitFor(() => {
      expect(presetTrigger.disabled).toBe(false);
    });
    expect(toasts.events.map((e) => e.message)).toContain("Sensor control sent to 1/3 units");

    // Banner Sensor control on mixed house switches Living -> automatic AND Bath -> 35/35.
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
    expect(presetTrigger.textContent).toContain("Auto (2/3)");
    callService.mockClear();
    toasts.clear();
    await clickPresetMenuOption(card, "Auto");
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

    // Pure sensor house promotes Sensor control (tonal, rightmost) and switches sequentially.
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

    // Mid-batch failure on Auto menu item reports already-updated unit.
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bus timeout"));
    await clickPresetMenuOption(card, "Auto");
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
      expect(queryEl(card, ".mv-preset-menu-trigger")).not.toBeNull();
    });

    // All sensor-capable rooms active -> Preset pill reads unanimous "Auto" with .is-active.
    expect(requireButton(card, ".mv-preset-menu-trigger").textContent).toContain("Auto");
    expect(requireButton(card, ".mv-preset-menu-trigger").classList.contains("is-active")).toBe(
      true,
    );

    // Empty error object falls back to localized German "Unbekannter Fehler".
    await clickPresetMenuOption(card, "Niedrig");
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("Unbekannter Fehler");
    });

    // Selecting Auto when already active sends 0 writes, clears _actionError, and shows DE info toast.
    callService.mockClear();
    await clickPresetMenuOption(card, "Auto");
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

  it("dismisses the open custom airflow panel on Escape", async () => {
    const { hass } = makeSubHass(makeHousePayload());
    const card = mountHouse({ show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-custom")).not.toBeNull();
    });

    // Escape closes the open Custom airflow panel.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    const customEsc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    document.dispatchEvent(customEsc);
    await card.updateComplete;
    expect(customEsc.defaultPrevented).toBe(true);
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
  });

  it("renders sectioned Mode dropdown with local program modes, partial states, and already-active toast", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { hass, push } = makeSubHass(
      makeHouseWithUnits([
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "night_ventilation",
          preset_mode: null,
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          operation_mode: "manual",
          preset_mode: "low",
        }),
        makeHouseUnit({
          key: "slave_4",
          name: "Hall",
          operation_mode: "manual",
          default_sensor_mode: null,
          operation_mode_options: ["inactive", "interval", "night_ventilation"],
        }),
      ]),
      { callService },
    );
    const card = mountHouse({ show_header: true, language: "en" }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-menu-trigger")).not.toBeNull();
    });

    const trigger = requireButton(card, ".mv-preset-menu-trigger");
    expect(trigger.textContent).toContain("Night ventilation (1/3)");
    expect(trigger.classList.contains("is-partial")).toBe(true);

    // Open menu: verify Quick mode + Operating mode headings and all expected options.
    await openPresetMenu(card);
    const headings = Array.from(
      card.shadowRoot?.querySelectorAll(".mv-house-menu-heading") ?? [],
    ).map((el) => el.textContent?.trim());
    expect(headings).toEqual(["Quick mode", "Operating mode"]);
    const itemLabels = Array.from(
      card.shadowRoot?.querySelectorAll('[data-menu="preset"] .mv-menu-item') ?? [],
    ).map((el) => el.textContent?.replace(/\s+/g, " ").trim());
    expect(itemLabels).toEqual([
      "Low",
      "Medium",
      "High",
      "Auto",
      "Interval",
      "Temp. program",
      "Night ventilation 1/3",
    ]);

    // Selecting Night ventilation skips Living (already active) and updates Bedroom + Hall.
    requireButton(card, '[data-menu="preset"] .mv-menu-item:last-of-type').click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      [
        "select",
        "select_option",
        { entity_id: "select.slave_3_operation_mode", option: "night_ventilation" },
      ],
      [
        "select",
        "select_option",
        { entity_id: "select.slave_4_operation_mode", option: "night_ventilation" },
      ],
    ]);
    await settle(card);

    // Temp. program targets only capable units (Living + Bedroom, skipping plain Hall).
    callService.mockReset();
    await clickPresetMenuOption(card, "Temp. program");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(2);
    });
    expect(callService.mock.calls).toEqual([
      [
        "select",
        "select_option",
        { entity_id: "select.slave_2_operation_mode", option: "temperature_program" },
      ],
      [
        "select",
        "select_option",
        { entity_id: "select.slave_3_operation_mode", option: "temperature_program" },
      ],
    ]);
    await settle(card);

    // Unanimous Night ventilation shows active trigger and toasts when clicked again.
    callService.mockReset();
    toasts.clear();
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", operation_mode: "night_ventilation" }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", operation_mode: "night_ventilation" }),
        makeHouseUnit({
          key: "slave_4",
          name: "Hall",
          operation_mode: "night_ventilation",
          default_sensor_mode: null,
          operation_mode_options: ["inactive", "interval", "night_ventilation"],
        }),
      ]),
    );
    await card.updateComplete;
    expect(trigger.textContent).toContain("Night ventilation");
    expect(trigger.textContent).not.toContain("(");
    expect(trigger.classList.contains("is-active")).toBe(true);
    await clickPresetMenuOption(card, "Night ventilation");
    expect(callService).not.toHaveBeenCalled();
    expect(toasts.events.map((e) => e.message)).toContain("“Night ventilation” is already active");

    // Mixed active automated modes (Auto + Night ventilation) show neutral "Mode" trigger honestly.
    push(
      makeHouseWithUnits([
        makeHouseUnit({ key: "slave_2", name: "Living", operation_mode: "automatic" }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", operation_mode: "night_ventilation" }),
      ]),
    );
    await card.updateComplete;
    expect(trigger.textContent).toContain("Mode");
    expect(trigger.classList.contains("is-active")).toBe(false);
    expect(trigger.classList.contains("is-partial")).toBe(false);

    // Disjoint capability subsets simultaneously "all" (sensor unit on Auto + plain unit on Interval)
    // must never check two menuitemradio entries at once.
    push(
      makeHouseWithUnits([
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          operation_mode: "automatic",
          default_sensor_mode: "automatic",
          operation_mode_options: ["inactive", "automatic"],
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Hall",
          operation_mode: "interval",
          default_sensor_mode: null,
          operation_mode_options: ["inactive", "interval"],
        }),
      ]),
    );
    await card.updateComplete;
    trigger.click();
    await card.updateComplete;
    const checkedRadios = card.shadowRoot?.querySelectorAll(
      '.mv-house-mode-menu .mv-menu-item[role="menuitemradio"][aria-checked="true"]',
    );
    expect(checkedRadios?.length ?? 0).toBe(0);
  });

  it("handles inside/outside pointerdown across preset, cross-vent, custom, all-off, and intensive-partial popouts and custom uncoupled preview", async () => {
    window.localStorage.clear();
    seedCrossVentFavorites("entry_1", [
      {
        id: "fav_1",
        name: "Night flush",
        supply_units: ["slave_2"],
        extract_units: ["slave_3"],
        airflow: 50,
        balance_airflow: true,
      },
    ]);
    const payload = makeHouseWithUnits(
      [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          intensive_active: true,
          intensive_entity_id: "switch.slave_2_intensive",
        }),
        makeHouseUnit({
          key: "slave_3",
          name: "Bedroom",
          intensive_active: false,
          intensive_entity_id: "switch.slave_3_intensive",
        }),
      ],
      { entry_id: "entry_1" },
    );
    const { hass } = makeSubHass(payload);
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-menu-trigger")).not.toBeNull();
    });

    // 1) Preset menu: inside pointerdown keeps open; outside closes.
    requireButton(card, ".mv-preset-menu-trigger").click();
    await card.updateComplete;
    requireEl<HTMLElement>(card, ".mv-house-mode-menu").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-mode-menu")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-mode-menu")).toBeNull();

    // 2) Cross-vent favorites menu: inside keeps open; outside closes.
    requireButton(card, ".mv-preset-cv").click();
    await card.updateComplete;
    requireEl<HTMLElement>(card, ".mv-house-fav-menu").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-fav-menu")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-house-fav-menu")).toBeNull();

    // 3) Custom drawer: uncouple, fire non-finite preview (ignored) & extract preview, inside keeps open, outside closes.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    requireButton(card, ".mv-custom-bracket").click();
    await card.updateComplete;
    const sliders = queryAll<MeltemAirflowSlider>(card, ".mv-custom-panel mv-airflow-slider");
    expect(sliders.length).toBeGreaterThanOrEqual(2);
    sliders[0].dispatchEvent(
      new CustomEvent("airflow-input", { detail: { value: Number.NaN }, bubbles: true }),
    );
    sliders[1].dispatchEvent(
      new CustomEvent("airflow-input", { detail: { value: 45 }, bubbles: true }),
    );
    await card.updateComplete;
    requireEl<HTMLElement>(card, ".mv-custom-panel").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    // 4) All-off confirm popout: inside keeps open; outside closes.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    requireEl<HTMLElement>(card, "#mv-house-confirm-bar").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-confirm-bar")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-confirm-bar")).toBeNull();

    // 5) Intensive-partial confirm popout: inside keeps open; outside closes.
    requireButton(card, ".mv-preset-intensive").click();
    await card.updateComplete;
    requireEl<HTMLElement>(card, "#mv-house-intensive-confirm-bar").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-intensive-confirm-bar")).not.toBeNull();
    document.body.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-intensive-confirm-bar")).toBeNull();
    window.localStorage.clear();
  });

  it("blocks Custom split uncoupling and split writes during active frost protection while keeping balanced writes available", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const frostedPayload = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "unit_frost",
          severity: "warning",
          unit_key: "slave_4",
          title: "Bath frost",
        }),
      ],
    });
    const { hass, push } = makeSubHass(frostedPayload, { callService });
    const card = mountHouse({}, hass);
    await settle(card);

    // Open Custom drawer while frost protection is active: bracket is locked and notice is visible.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    const bracket = requireButton(card, '.mv-custom-bracket[role="switch"]');
    expect(bracket.classList.contains("is-locked")).toBe(true);
    expect(bracket.getAttribute("aria-checked")).toBe("true");
    expect(bracket.getAttribute("aria-disabled")).toBe("true");
    expect(requireEl(card, ".mv-custom-warn-live").textContent).toContain(
      "Frost protection active",
    );

    // Attempting to uncouple shows the frost warning toast and keeps sliders coupled.
    bracket.click();
    await card.updateComplete;
    expect(bracket.getAttribute("aria-checked")).toBe("true");
    expect(queryEl(card, ".mv-custom-bracket.is-split")).toBeNull();
    expect(toasts.events.at(-1)?.message).toContain("Frost protection active");

    // Balanced custom airflow still applies normally during frost protection.
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="supply"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 45 } }));
    await card.updateComplete;
    requireButton(card, ".mv-custom-actions .mv-btn-tonal").click();
    await settle(card);
    expect(callService).toHaveBeenCalledWith(
      "meltem_ventilation",
      "set_airflow",
      { supply_airflow: 45, extract_airflow: 45 },
      { device_id: "dev_gateway" },
    );

    // Clearing frost allows uncoupling; if frost activates live while uncoupled, sliders auto-recouple.
    callService.mockClear();
    push(makeHousePayload({ alerts: [] }));
    await settle(card);
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    const unlockedBracket = requireButton(card, '.mv-custom-bracket[role="switch"]');
    expect(unlockedBracket.classList.contains("is-locked")).toBe(false);
    unlockedBracket.click();
    await card.updateComplete;
    expect(unlockedBracket.getAttribute("aria-checked")).toBe("false");
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="supply"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 65 } }));
    requireEl<MeltemAirflowSlider>(
      card,
      '.mv-custom-panel mv-airflow-slider[data-stream="extract"]',
    ).dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 25 } }));
    await card.updateComplete;
    expect(requireEl(card, ".mv-custom-headline").textContent).toContain("65");
    expect(requireEl(card, ".mv-custom-headline").textContent).toContain("25");

    // Frost protection arrives mid-edit: drawer automatically re-couples to balanced 65/65.
    push(frostedPayload);
    await settle(card);
    const relockedBracket = requireButton(card, '.mv-custom-bracket[role="switch"]');
    expect(relockedBracket.classList.contains("is-locked")).toBe(true);
    expect(relockedBracket.getAttribute("aria-checked")).toBe("true");
    expect(requireEl(card, ".mv-custom-headline").textContent?.trim()).toBe("65m³/h");

    // Direct split write guard refuses service call if invoked with supply !== extract under frost.
    const applySplit = (
      card as unknown as {
        _applyHouseAirflow: (
          data: ReturnType<typeof makeHousePayload>,
          supply: number,
          extract: number,
          toasts: { readonly full: string; readonly partial: string },
        ) => Promise<boolean>;
      }
    )._applyHouseAirflow.bind(card);
    const applied = await applySplit(frostedPayload, 65, 25, { full: "ok", partial: "ok" });
    expect(applied).toBe(false);
    expect(callService).not.toHaveBeenCalled();
    expect(toasts.events.at(-1)?.message).toContain("Frost protection active");
  });
});
