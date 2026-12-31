import { describe, expect, it, vi } from "vitest";

import { MeltemHouseControlCard } from "../src/cards/house/house-card.ts";
import type { HouseCardConfig } from "../src/cards/house/house-logic.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { defineElementOnce } from "../src/registry.ts";
import { makeAlertItem, makeHousePayload, makeHouseUnit } from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type MockHomeAssistant,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  settle,
} from "./helpers/hass.ts";
import {
  CARD_TAG,
  clickPresetMenuOption,
  makeHouseWithUnits,
  makeRichHousePayload,
  mountHouse,
  queryAll,
  queryEl,
  requireButton,
  requireButtonByText,
  requireEl,
  seedCrossVentFavorites,
  WS_HOUSE_TYPE,
} from "./helpers/house_card.ts";

defineElementOnce(CARD_TAG, MeltemHouseControlCard);

describe("<meltem-house-control-card> outages, lifecycle & data refresh", () => {
  it("handles partial and total outages, write status badges, and malformed config safely", async () => {
    const callService = mockCallService();
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const partialPayload = makeHouseWithUnits(
      [
        makeHouseUnit({ key: "slave_2", name: "Living", available: true }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true }),
      ],
      { pending_unit_count: 1, max_common_airflow: 100 },
    );
    const { hass, push } = makeSubHass(partialPayload, { callService });
    // Non-string config fields must not crash render.
    const card = mountHouse(
      {
        show_header: true,
        cross_ventilation_path: 123 as unknown as string,
        language: true as unknown as string,
      },
      hass,
    );

    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-status-live")).not.toBeNull();
    });

    // Pending badge shown in live status region alongside its tooltip with pulsing feedback.
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("Confirming 1 unit…");
    expect(
      requireEl(card, ".mv-house-status-live .mv-chip").classList.contains("mv-pending-pulse"),
    ).toBe(true);
    expect(requireEl<MeltemTooltip>(card, ".mv-house-status-live mv-tooltip").text).toContain(
      "Modbus readback confirmation",
    );

    // Partial All-Off confirm bar mentions 2 of 3 online units, targets online device_ids, and emits partial toast.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(requireEl(card, ".mv-confirm-bar").textContent).toContain("2 of 3");
    requireButton(card, ".mv-confirm-actions .is-danger").click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 0, extract_airflow: 0 },
        { device_id: ["dev_slave_2", "dev_slave_4"] },
      );
    });
    await settle(card);
    expect(toasts.events.map((e) => e.message)).toContain("Turn-off command sent to 2/3 units");

    // Write issue badge updates live status region and tooltip detail (non-pulsing).
    push({
      ...partialPayload,
      pending_unit_count: 0,
      write_issue_unit_count: 1,
      units: [
        makeHouseUnit({
          key: "slave_2",
          name: "Living",
          available: true,
          write_status: "failed",
          write_status_detail: "CRC error",
        }),
        makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        makeHouseUnit({ key: "slave_4", name: "Bath", available: true }),
      ],
    });
    await card.updateComplete;
    expect(requireEl(card, ".mv-house-status-live").textContent).toContain("1 write issue");
    expect(
      requireEl(card, ".mv-house-status-live .mv-chip").classList.contains("mv-pending-pulse"),
    ).toBe(false);
    expect(requireEl<MeltemTooltip>(card, ".mv-house-status-live mv-tooltip").text).toBe(
      "Living: CRC error",
    );

    // Total unit outage (available_unit_count === 0 while gateway is connected) escalates badge to error and disables controls.
    push(
      makeHousePayload({
        gateway_connected: true,
        available_unit_count: 0,
        units: [
          makeHouseUnit({ key: "slave_2", name: "Living", available: false }),
          makeHouseUnit({ key: "slave_3", name: "Bedroom", available: false }),
        ],
      }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-icon-badge").classList.contains("is-error")).toBe(true);
    const presetBtns = queryAll<HTMLButtonElement>(card, ".mv-preset-btn");
    expect(presetBtns.length).toBeGreaterThan(0);
    for (const btn of presetBtns) {
      expect(btn.disabled).toBe(true);
    }
  });

  it("dismisses confirm bar and custom drawer on document-level Escape even when focus moved outside, ignoring while busy", async () => {
    const pendingApply = createDeferred<void>();
    const callService = mockCallService(() => pendingApply.promise);
    const { hass } = makeSubHass(makeRichHousePayload(), { callService });
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-off")).not.toBeNull();
    });

    // Open All Off confirm bar, focus an external button, and press Escape on document.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();
    const externalBtn = document.createElement("button");
    document.body.appendChild(externalBtn);
    externalBtn.focus();
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();

    // Document Escape is ignored while Custom Apply is in flight.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    requireButton(card, ".mv-custom-actions .mv-btn-tonal").click();
    await card.updateComplete;
    document.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();

    pendingApply.resolve();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    });

    // Disconnecting removes the document Escape listener and reconnecting keeps confirm bar closed.
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    card.remove();
    const detachedEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    document.dispatchEvent(detachedEsc);
    expect(detachedEsc.defaultPrevented).toBe(false);
    document.body.appendChild(card);
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
  });

  it("clears stale drawers and expanded alerts on offline transitions, empty payloads, and hass detach", async () => {
    const richPayload = makeRichHousePayload();
    const { hass, push } = makeSubHass(richPayload);
    const card = mountHouse({ show_header: true }, hass);
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-alerts-toggle")).not.toBeNull();
    });

    // Expand alerts and open All Off confirm bar.
    requireButton(card, ".mv-house-alerts-toggle").click();
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(3);
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();

    // Gateway offline clears the open confirm bar and collapsing alerts resets expansion state.
    push({ ...richPayload, gateway_connected: false, alerts: [] });
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();

    // Gateway back online -> confirm bar stays closed and alerts start collapsed again.
    push(richPayload);
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).toBeNull();
    expect(queryAll(card, ".mv-alert-row")).toHaveLength(2);

    // Empty payload also closes an open Custom drawer.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    push(makeHousePayload({ found: false, configured_unit_count: 0 }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-empty-state")).not.toBeNull();
    push(richPayload);
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();

    // Detaching hass closes open drawer, disables controls, and clears hass getter.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-custom-panel")).not.toBeNull();
    card.hass = undefined;
    await card.updateComplete;
    expect(card.hass).toBeUndefined();
    expect(queryEl(card, ".mv-custom-panel")).toBeNull();
    expect(requireButton(card, ".mv-preset-custom").disabled).toBe(true);
  });

  it("aborts in-flight sequential batch and airflow writes cleanly on disconnect without stale writes or toasts", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");

    // 1) Sequential batch aborts before unit #2 when card disconnects mid-write, and reconnecting clears busy lock.
    const unit1Write = createDeferred<void>();
    const batchService = mockCallService(() => unit1Write.promise);
    const card1 = mountHouse(
      { show_header: true },
      makeSubHass(makeHousePayload(), { callService: batchService }).hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card1, ".mv-preset-menu-trigger")).not.toBeNull();
    });
    await clickPresetMenuOption(card1, "Low");
    expect(batchService).toHaveBeenCalledTimes(1);
    card1.remove();
    unit1Write.resolve();
    await settle();
    expect(batchService).toHaveBeenCalledTimes(1);
    expect(toasts.events).toHaveLength(0);

    document.body.appendChild(card1);
    await card1.updateComplete;
    expect(requireButton(card1, ".mv-preset-menu-trigger").disabled).toBe(false);
    card1.remove();

    // 2) Airflow write resolving after disconnect emits no stale toast.
    const okWrite = createDeferred<void>();
    const card2 = mountHouse(
      { show_header: true },
      makeSubHass(makeRichHousePayload(), { callService: mockCallService(() => okWrite.promise) })
        .hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card2, '[data-action="return-balanced"]')).not.toBeNull();
    });
    requireButton(card2, '[data-action="return-balanced"]').click();
    await card2.updateComplete;
    card2.remove();
    okWrite.resolve();
    await settle();
    expect(toasts.events).toHaveLength(0);

    // 3) Airflow write rejecting after disconnect emits no stale error toast.
    const errWrite = createDeferred<void>();
    const card3 = mountHouse(
      { show_header: true },
      makeSubHass(makeRichHousePayload(), { callService: mockCallService(() => errWrite.promise) })
        .hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card3, '[data-action="return-balanced"]')).not.toBeNull();
    });
    requireButton(card3, '[data-action="return-balanced"]').click();
    await card3.updateComplete;
    card3.remove();
    errWrite.reject(new Error("late failure"));
    await settle();
    expect(toasts.events).toHaveLength(0);

    // 4) Cross-vent favorite resolving/rejecting after disconnect emits no stale toast.
    seedCrossVentFavorites("entry_1", [
      {
        id: "fav_abort",
        name: "Night Flush",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
        airflow: 35,
        balance_airflow: true,
      },
    ]);
    const favOk = createDeferred<void>();
    const card4 = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      makeSubHass(makeHousePayload({ entry_id: "entry_1" }), {
        callService: mockCallService(() => favOk.promise),
      }).hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card4, ".mv-preset-cv")).not.toBeNull();
    });
    requireButton(card4, ".mv-preset-cv").click();
    await card4.updateComplete;
    requireButtonByText(card4, '[data-menu="cv"] .mv-menu-item', "Night Flush").click();
    await card4.updateComplete;
    card4.remove();
    favOk.resolve();
    await settle();
    expect(toasts.events).toHaveLength(0);

    const favErr = createDeferred<void>();
    const card5 = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      makeSubHass(makeHousePayload({ entry_id: "entry_1" }), {
        callService: mockCallService(() => favErr.promise),
      }).hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card5, ".mv-preset-cv")).not.toBeNull();
    });
    requireButton(card5, ".mv-preset-cv").click();
    await card5.updateComplete;
    requireButtonByText(card5, '[data-menu="cv"] .mv-menu-item', "Night Flush").click();
    await card5.updateComplete;
    card5.remove();
    favErr.reject(new Error("late fav fail"));
    await settle();
    expect(toasts.events).toHaveLength(0);
  });

  it("supports callWS-only fallback watching, post-load WS error banner recovery, and clean disconnect", async () => {
    let shouldFail = false;
    const payload = makeHousePayload({
      alerts: [
        makeAlertItem({
          code: "w1",
          severity: "warning",
          title: "Filter due",
          detail: "Replace",
          unit_key: "slave_2",
          entity_id: "binary_sensor.living_filter",
        }),
      ],
    });
    const callWS = mockCallWS(async () => {
      if (shouldFail) throw new Error("refresh lost");
      return payload;
    });
    const callService = mockCallService();
    const makeFallbackHass = (presetState: string, updated: string): MockHomeAssistant =>
      makeMockHass({
        states: {
          "select.slave_2_preset_mode": { state: presetState, last_updated: updated },
          "switch.slave_2_intensive": { state: "off", last_updated: "t1" },
          "binary_sensor.living_filter": { state: "on", last_updated: "t1" },
        },
        callWS,
        callService,
      });

    const card = mountHouse({ show_header: true }, makeFallbackHass("medium", "t1"));
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();
    });
    expect(callWS).toHaveBeenCalledWith({ type: WS_HOUSE_TYPE, language: "en" });
    const initialCalls = callWS.mock.calls.length;

    // Updating a watched unit preset_mode entity triggers fallback refresh.
    card.hass = makeFallbackHass("low", "t2");
    await vi.waitFor(() => {
      expect(callWS.mock.calls.length).toBeGreaterThan(initialCalls);
    });

    // Post-action fallback refresh failure shows error banner while keeping live KPIs visible, and Retry recovers.
    shouldFail = true;
    await clickPresetMenuOption(card, "Low");
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain("refresh lost");
    });
    expect(queryEl(card, ".mv-house-kpis")).not.toBeNull();

    shouldFail = false;
    requireButton(card, ".mv-error-box .mv-retry-btn").click();
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-error-box")).toBeNull();
    });

    card.remove();
    expect(card.isConnected).toBe(false);
  });

  it("avoids redundant fallback refetches on display-only setConfig, refetches on language change, rejects unsafe paths, and refreshes after writes", async () => {
    const payload = makeRichHousePayload();
    const callWS = mockCallWS(async () => payload);
    const callService = mockCallService();
    const card = mountHouse(
      {
        type: "custom:meltem-house-control-card",
        show_header: true,
        cross_ventilation_path: "javascript:alert(1)",
      },
      makeMockHass({ callWS, callService }),
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-cross-banner")).not.toBeNull();
    });

    // Unsafe cross_ventilation_path schemes/protocol-relative URLs are rejected.
    expect(queryEl(card, ".mv-preset-cv")).toBeNull();
    card.setConfig({ show_header: true, cross_ventilation_path: "https://evil.example/cv" });
    await card.updateComplete;
    expect(queryEl(card, ".mv-preset-cv")).toBeNull();
    card.setConfig({ show_header: true, cross_ventilation_path: "//evil.example/cv" });
    await card.updateComplete;
    expect(queryEl(card, ".mv-preset-cv")).toBeNull();

    // Display-only setConfig (including null/array/blank inputs) must not refetch or close an open confirm bar.
    const callsAfterInit = callWS.mock.calls.length;
    requireButton(card, ".mv-preset-off").click();
    await card.updateComplete;
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();

    card.setConfig({ show_header: false, cross_ventilation_path: "   ", language: "   " });
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(callsAfterInit);
    expect(queryEl(card, ".mv-card-header")).toBeNull();
    expect(queryEl(card, ".mv-confirm-bar")).not.toBeNull();

    card.setConfig(null);
    card.setConfig(["bad"] as unknown as HouseCardConfig);
    await card.updateComplete;
    expect(callWS).toHaveBeenCalledTimes(callsAfterInit);

    // Changing language in setConfig triggers a fresh WS fetch with the new language.
    card.setConfig({ show_header: true, language: "de" });
    await vi.waitFor(() => {
      expect(callWS).toHaveBeenCalledWith({ type: WS_HOUSE_TYPE, language: "de" });
    });

    // Fallback airflow write triggers post-action WS refresh.
    const callsBeforeAirflow = callWS.mock.calls.length;
    requireButton(card, '[data-action="return-balanced"]').click();
    await vi.waitFor(() => {
      expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforeAirflow);
    });
    await settle(card);

    // Fallback 1-tap Cross-vent favorite also triggers post-action WS refresh.
    seedCrossVentFavorites(payload.entry_id, [
      {
        id: "fav_fallback",
        name: "Quick Flush",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
        airflow: 35,
        balance_airflow: true,
      },
    ]);
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    await card.updateComplete;
    const callsBeforeFav = callWS.mock.calls.length;
    requireButton(card, ".mv-preset-cv").click();
    await card.updateComplete;
    requireButtonByText(card, '[data-menu="cv"] .mv-menu-item', "Quick Flush").click();
    await vi.waitFor(() => {
      expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforeFav);
    });
    await settle(card);

    // Fallback partial sequential batch failure also refreshes so unit #1's updated state is reflected.
    const callsBeforePartial = callWS.mock.calls.length;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("unit 2 offline"));
    await clickPresetMenuOption(card, "Niedrig");
    await vi.waitFor(() => {
      expect(requireEl(card, ".mv-error-box").textContent).toContain(
        "Bereits aktualisiert: Living",
      );
      expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforePartial);
    });
  });

  it("handles outside pointer clicks, ArrowUp menu trigger navigation, storage filtering, and custom slider cancel", async () => {
    seedCrossVentFavorites("entry_1", [
      {
        id: "fav_nav",
        name: "Evening Flush",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
        airflow: 35,
        balance_airflow: true,
      },
    ]);
    const { hass } = makeSubHass(makeHousePayload({ entry_id: "entry_1" }));
    const card = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(card, ".mv-preset-menu-trigger")).not.toBeNull();
    });

    // Storage event for unrelated key is ignored; null key triggers sync.
    window.dispatchEvent(new StorageEvent("storage", { key: "unrelated_key" }));
    await card.updateComplete;
    expect(queryEl(card, ".mv-preset-cv")).not.toBeNull();

    // ArrowUp on preset trigger opens preset menu and focuses last item; pointerdown outside closes it.
    const presetTrigger = requireButton(card, ".mv-preset-menu-trigger");
    presetTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("true");
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("false");

    // ArrowUp on CV trigger opens CV menu; Escape closes it; pointerdown inside anchor keeps it open.
    const cvTrigger = requireButton(card, ".mv-preset-cv");
    cvTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowUp", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    cvTrigger.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    document.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, composed: true }));
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("false");

    // Custom drawer slider preview + cancel restores committed display value cleanly.
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    const supplySlider = requireEl(card, 'mv-airflow-slider[data-stream="supply"]');
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-preview", { detail: { value: 75 }, bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-custom-headline").textContent).toContain("75");
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-cancel", { bubbles: true, composed: true }),
    );
    await card.updateComplete;
    expect(requireEl(card, ".mv-custom-headline").textContent).not.toContain("75");

    // Non-finite slider preview/commit values are ignored, and toggling custom button again closes drawer.
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-preview", {
        detail: { value: Number.NaN },
        bubbles: true,
        composed: true,
      }),
    );
    supplySlider.dispatchEvent(
      new CustomEvent("airflow-commit", {
        detail: { value: Number.NaN },
        bubbles: true,
        composed: true,
      }),
    );
    requireButton(card, ".mv-preset-custom").click();
    await card.updateComplete;
    expect(queryEl(card, "#mv-house-custom-panel")).toBeNull();

    // Non-arrow / modified keys on menu trigger are ignored; Escape closes open CV menu.
    presetTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "Enter", bubbles: true, cancelable: true }),
    );
    presetTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", ctrlKey: true, bubbles: true }),
    );
    expect(presetTrigger.getAttribute("aria-expanded")).toBe("false");

    cvTrigger.click();
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("true");
    cvTrigger.dispatchEvent(
      new KeyboardEvent("keydown", { key: "ArrowDown", bubbles: true, cancelable: true }),
    );
    requireEl(card, ".mv-house-body").dispatchEvent(
      new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true }),
    );
    await card.updateComplete;
    expect(cvTrigger.getAttribute("aria-expanded")).toBe("false");

    // StorageEvent before payload loads and foreign storageArea are ignored; storage errors return null safely.
    const uninitCard = mountHouse({ show_header: true }, makeMockHass());
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    uninitCard.remove();

    window.dispatchEvent(
      new StorageEvent("storage", { key: null, storageArea: window.sessionStorage }),
    );
    const storageSpy = vi.spyOn(window, "localStorage", "get").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    try {
      window.dispatchEvent(new StorageEvent("storage", { key: null }));
    } finally {
      storageSpy.mockRestore();
    }

    // Busy guards prevent drawer toggles and forbid-all-zero airflow calls cleanly.
    const deferred = createDeferred<void>();
    const busyCard = mountHouse(
      { show_header: true, cross_ventilation_path: "cross-ventilation" },
      makeSubHass(makeRichHousePayload(), {
        callService: mockCallService(() => deferred.promise),
      }).hass,
    );
    await vi.waitFor(() => {
      expect(queryEl(busyCard, '[data-action="return-balanced"]')).not.toBeNull();
    });
    const priv = busyCard as unknown as {
      _togglePresetMenu(): void;
      _toggleCvMenu(): void;
      _toggleCustomSlider(d: unknown): void;
      _toggleConfirmAllOff(): void;
      _toggleCustomCoupled(cap: number): void;
      _cancelCustomPanel(): void;
      _onIntensiveClick(d: unknown, h: unknown): void;
      _applyHouseAirflow(
        d: unknown,
        s: number,
        e: number,
        t: { full: string; partial: string },
        o?: { forbidAllZero?: boolean },
      ): Promise<boolean>;
    };
    const richPayload = makeRichHousePayload();
    expect(
      await priv._applyHouseAirflow(
        richPayload,
        0,
        0,
        { full: "", partial: "" },
        { forbidAllZero: true },
      ),
    ).toBe(false);
    requireButton(busyCard, '[data-action="return-balanced"]').click();
    await busyCard.updateComplete;
    priv._togglePresetMenu();
    priv._toggleCvMenu();
    priv._toggleCustomSlider(richPayload);
    priv._toggleConfirmAllOff();
    priv._toggleCustomCoupled(100);
    priv._cancelCustomPanel();
    priv._onIntensiveClick(richPayload, {});
    expect(await priv._applyHouseAirflow(richPayload, 40, 40, { full: "", partial: "" })).toBe(
      false,
    );
    deferred.resolve();
    await settle(busyCard);
  });
});
