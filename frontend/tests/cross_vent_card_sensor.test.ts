import { describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import type { CrossVentilationPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { clickButton, mountSubCrossVentCard, queryRequired } from "./helpers/cross_vent.ts";
import {
  makeActiveCrossVentilation,
  makeCrossVentPayload as makePayload,
  makeCrossVentUnit as makeUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  makeMockHass,
  mockCallService,
  mockCallWS,
  mountCard,
  settle,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

function makeMixedActiveCrossVent(): CrossVentilationPayload {
  return makePayload({
    active_cross_ventilation: makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living Room", "Bedroom"],
      extract_units: ["Bath"],
      supply_flow: 60,
      extract_flow: 60,
    }),
    units: [
      makeUnit({
        key: "slave_2",
        name: "Living Room",
        profile: "ii_fc",
        supply_air_flow: 30,
        extract_air_flow: 0,
        operation_mode: "unbalanced",
      }),
      makeUnit({
        key: "slave_3",
        name: "Bedroom",
        profile: "s_f",
        supply_air_flow: 30,
        extract_air_flow: 0,
        operation_mode: "unbalanced",
      }),
      makeUnit({
        key: "slave_4",
        name: "Bath",
        profile: "s_plain",
        supply_air_flow: 0,
        extract_air_flow: 60,
        operation_mode: "unbalanced",
      }),
    ],
  });
}

describe("MeltemCrossVentilationCard Sensor auto & balanced return", () => {
  it("hides return actions when idle and adapts active-banner prominence across plain-only, mixed, and pure-sensor setups", async () => {
    const activePlainPayload = makePayload({
      active_cross_ventilation: makeActiveCrossVentilation({
        active: true,
        supply_units: ["Hall"],
        extract_units: ["Bath"],
        supply_flow: 35,
        extract_flow: 35,
      }),
      units: [
        makeUnit({ key: "slave_2", name: "Hall", profile: "ii_plain" }),
        makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
      ],
    });
    const idlePayload = makePayload({
      units: [
        makeUnit({ key: "slave_2", name: "Hall", profile: "ii_fc" }),
        makeUnit({ key: "slave_3", name: "Bath", profile: "s_f" }),
      ],
    });
    const { card, push, callService } = await mountSubCrossVentCard(
      idlePayload,
      { show_header: true },
      {},
      ".mv-cv-unit-row",
    );

    // Idle state hides both bulk-return buttons to prevent accidental idle Modbus bursts.
    expect(card.shadowRoot?.querySelector(".mv-cv-resume-btn")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).toBeNull();

    // Plain-only active setup shows Balanced primary inside Tier-1 Active Banner and hides Sensor auto.
    push(activePlainPayload);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cross-banner .mv-cv-resume-btn")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).toBeNull();

    // Mixed active setup shows Balanced (primary) + Sensor auto (tonal) inside Active Banner and executes sequentially.
    push(makeMixedActiveCrossVent());
    await card.updateComplete;
    const getSensorBtn = () =>
      queryRequired<HTMLButtonElement>(card, ".mv-cross-banner .mv-cv-sensor-btn");
    const getResumeBtn = () =>
      queryRequired<HTMLButtonElement>(card, ".mv-cross-banner .mv-cv-resume-btn");
    expect(getSensorBtn().classList.contains("mv-btn-tonal")).toBe(true);
    expect(getResumeBtn().classList.contains("mv-btn-primary")).toBe(true);

    getSensorBtn().click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(3);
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
      [
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_slave_4" },
      ],
    ]);
    await settle(card);

    // Pure sensor active setup promotes Sensor auto to primary and Balanced to secondary.
    push(
      makePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living Room"],
          extract_units: ["Bedroom"],
          supply_flow: 40,
          extract_flow: 40,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            supply_air_flow: 40,
            extract_air_flow: 0,
            operation_mode: "unbalanced",
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            profile: "s_f",
            supply_air_flow: 0,
            extract_air_flow: 40,
            operation_mode: "unbalanced",
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(getSensorBtn().classList.contains("mv-btn-primary")).toBe(true);
    expect(getResumeBtn().classList.contains("mv-btn-secondary")).toBe(true);

    callService.mockClear();
    getSensorBtn().click();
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
  });

  it("handles already-active Sensor auto no-op toast, unbalanced plain restore, partial failures, and offline disabling", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const activeCv = makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living Room"],
      extract_units: ["Bath"],
      supply_flow: 40,
      extract_flow: 40,
    });
    const { card, push, callService } = await mountSubCrossVentCard(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            operation_mode: "automatic",
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            profile: "s_f",
            operation_mode: "humidity_control",
          }),
          makeUnit({
            key: "slave_4",
            name: "Bath",
            profile: "s_plain",
            supply_air_flow: 35,
            extract_air_flow: 35,
          }),
        ],
      }),
      { show_header: true },
      {},
      ".mv-cv-sensor-btn",
    );
    const getSensorBtn = () => queryRequired<HTMLButtonElement>(card, ".mv-cv-sensor-btn");

    // When all sensor units are already in target sensor mode and plain units are balanced, 0 service calls are sent.
    getSensorBtn().click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(toasts.events.map((e) => e.message)).toContain(
      COMMON_UI_I18N.en.toast_sensor_already_active,
    );

    // When sensor units are already in Auto while plain Bath is unbalanced, restores Bath cleanly.
    push(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            operation_mode: "automatic",
          }),
          makeUnit({
            key: "slave_4",
            name: "Bath",
            profile: "s_plain",
            supply_air_flow: 0,
            extract_air_flow: 40,
          }),
        ],
      }),
    );
    await card.updateComplete;
    callService.mockClear();
    getSensorBtn().click();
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

    // Partial failure on 2nd sensor unit stops and reports already-updated 1st unit.
    push(makeMixedActiveCrossVent());
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("timeout"));
    getSensorBtn().click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Bedroom failed (timeout). Already updated: Living Room.",
      );
    });

    // Partial failure on plain unit restores error reporting with previously updated sensor units.
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bath bus error"));
    getSensorBtn().click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Bath failed (bath bus error). Already updated: Living Room, Bedroom.",
      );
    });

    // Offline sensor units disable the Sensor auto button cleanly.
    push(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", profile: "ii_fc", available: false }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
        ],
      }),
    );
    await card.updateComplete;
    expect(getSensorBtn().disabled).toBe(true);
  });

  it("filters balanced return to online units during partial outages and toasts partial sensor return counts", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const activeCv = makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living Room"],
      extract_units: ["Bath"],
      supply_flow: 35,
      extract_flow: 35,
    });
    const { card, push, callService } = await mountSubCrossVentCard(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", available: true }),
          makeUnit({ key: "slave_3", name: "Bedroom", available: false }),
          makeUnit({ key: "slave_4", name: "Bath", available: true, profile: "s_plain" }),
        ],
      }),
      { show_header: true },
      {},
      ".mv-cv-resume-btn",
    );

    // Partial outage targets only online unit device IDs so the offline unit does not abort the batch.
    const getResumeBtn = () => queryRequired<HTMLButtonElement>(card, ".mv-cv-resume-btn");
    expect(getResumeBtn().disabled).toBe(false);
    getResumeBtn().click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: ["dev_slave_2", "dev_slave_4"] },
      );
    });
    await settle(card);

    // Partial sensor return (1 of 2 sensor units already active) toasts partial count honestly.
    callService.mockClear();
    toasts.clear();
    push(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            profile: "ii_fc",
            operation_mode: "automatic",
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            profile: "s_f",
            operation_mode: "manual",
          }),
        ],
      }),
    );
    await card.updateComplete;
    clickButton(card, ".mv-cv-sensor-btn");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledTimes(1);
      expect(toasts.events.some((e) => e.message.includes("1/2"))).toBe(true);
    });
    await settle(card);

    // Partial outage where online unit lacks device_id or all units are offline disables balanced return.
    push(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", available: true, device_id: "   " }),
          makeUnit({ key: "slave_3", name: "Bedroom", available: false }),
        ],
      }),
    );
    await card.updateComplete;
    expect(getResumeBtn().disabled).toBe(true);
    expect(
      queryRequired<HTMLButtonElement>(card, '[data-unit-key="slave_2"] .role-supply').disabled,
    ).toBe(true);

    push(
      makePayload({
        active_cross_ventilation: activeCv,
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", available: false }),
          makeUnit({ key: "slave_3", name: "Bedroom", available: false }),
        ],
      }),
    );
    await card.updateComplete;
    expect(getResumeBtn().disabled).toBe(true);
  });

  it("refreshes via callWS after partial sensor failure and aborts mid-flight sensor/resume actions cleanly on unmount", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const step1 = createDeferred<void>();
    const lateStart = createDeferred<void>();
    const fallbackService = mockCallService()
      .mockResolvedValueOnce(undefined)
      .mockRejectedValueOnce(new Error("bus fail"))
      .mockReturnValueOnce(step1.promise)
      .mockReturnValueOnce(lateStart.promise);
    const fallbackWS = mockCallWS(async () =>
      makePayload({
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 35,
          extract_flow: 35,
        }),
        units: [
          makeUnit({ key: "slave_2", name: "Living", profile: "ii_fc", operation_mode: "manual" }),
          makeUnit({ key: "slave_3", name: "Bedroom", profile: "s_f", operation_mode: "manual" }),
          makeUnit({ key: "slave_4", name: "Bath", profile: "s_plain" }),
        ],
      }),
    );
    const fallbackCard = mountCard<MeltemCrossVentilationCard>(
      "mv-test-cross-vent-card",
      { show_header: true },
      makeMockHass({ callWS: fallbackWS, callService: fallbackService }),
    );

    await vi.waitFor(() => {
      expect(fallbackCard.shadowRoot?.querySelector(".mv-cv-sensor-btn")).not.toBeNull();
    });
    const wsBefore = fallbackWS.mock.calls.length;
    clickButton(fallbackCard, ".mv-cv-sensor-btn");
    await vi.waitFor(() => {
      expect(fallbackCard.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Bedroom failed (bus fail). Already updated: Living.",
      );
    });
    expect(fallbackWS.mock.calls.length).toBeGreaterThan(wsBefore);

    // Unmount mid-sensor batch aborts cleanly with no extra error toast.
    toasts.clear();
    clickButton(fallbackCard, ".mv-cv-sensor-btn");
    await fallbackCard.updateComplete;
    fallbackCard.remove();
    step1.resolve();
    await settle(fallbackCard);
    expect(toasts.events).toHaveLength(0);

    // Re-mount and reject an in-flight resume after disconnect -> late rejection is ignored without toasting.
    document.body.appendChild(fallbackCard);
    await fallbackCard.updateComplete;
    clickButton(fallbackCard, ".mv-cv-resume-btn");
    await fallbackCard.updateComplete;
    fallbackCard.remove();
    lateStart.reject(new Error("late failure after unmount"));
    await settle(fallbackCard);
    expect(toasts.events).toHaveLength(0);
  });
});
