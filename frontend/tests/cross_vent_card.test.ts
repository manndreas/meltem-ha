import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import {
  type CrossVentRole,
  computeCrossVentCardTone,
  computeCrossVentPlan,
  computeCrossVentStatusPill,
  computeMaxFeasibleAirflow,
  distributeAirflow,
  matchUnitReference,
  rolesFromActiveCrossVent,
  rolesFromPreset,
  swapRoles,
} from "../src/cards/cross_vent/cross-vent-logic.ts";
import { CROSS_VENT_CARD_I18N } from "../src/generated/card_i18n.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

function makeUnit(
  overrides: Partial<CrossVentilationUnitPayload> & { key: string; name: string },
): CrossVentilationUnitPayload {
  return {
    profile: "ii_fc",
    profile_label: "M-WRG-II (-FC)",
    slave: 2,
    device_id: `dev_${overrides.key}`,
    max_airflow: 100,
    available: true,
    frost_protection_active: false,
    supply_air_flow: 35,
    extract_air_flow: 35,
    level_source: "measured",
    write_status: null,
    write_status_detail: null,
    extract_air_temperature: 21.6,
    humidity_extract_air: 52,
    co2_extract_air: 780,
    entities: {},
    navigation_path: `room-${overrides.key}`,
    ...overrides,
  };
}

function makePayload(overrides: Partial<CrossVentilationPayload> = {}): CrossVentilationPayload {
  return {
    found: true,
    language: "en",
    server_now_utc: "2026-12-22T20:00:00Z",
    entry_id: "entry_1",
    gateway_device_id: "dev_gateway",
    gateway_connected: true,
    max_common_airflow: 97,
    outdoor_air_temperature: 6.2,
    active_cross_ventilation: {
      active: false,
      supply_units: [],
      extract_units: [],
      supply_flow: 0,
      extract_flow: 0,
    },
    gateway_entities: {},
    units: [
      makeUnit({ key: "slave_2", name: "Living Room", max_airflow: 100, slave: 2 }),
      makeUnit({ key: "slave_3", name: "Bedroom", max_airflow: 97, profile: "s_f", slave: 3 }),
      makeUnit({
        key: "slave_4",
        name: "Bath",
        max_airflow: 97,
        profile: "s_plain",
        slave: 4,
        extract_air_temperature: null,
        humidity_extract_air: null,
        co2_extract_air: null,
      }),
    ],
    ...overrides,
  };
}

function makeSubHass(
  payload: CrossVentilationPayload,
  callService = vi.fn(async () => {}),
): {
  hass: HomeAssistant;
  push: (next: CrossVentilationPayload) => void;
  callService: typeof callService;
} {
  let pushCb: ((p: unknown) => void) | null = null;
  const hass: HomeAssistant = {
    language: payload.language,
    states: {},
    connection: {
      subscribeMessage: vi.fn(async (cb) => {
        pushCb = cb as (p: unknown) => void;
        pushCb(payload);
        return () => {};
      }),
    },
    callWS: vi.fn(async () => payload) as unknown as HomeAssistant["callWS"],
    callService: callService as unknown as HomeAssistant["callService"],
  };
  return {
    hass,
    push: (next) => pushCb?.(next),
    callService,
  };
}

describe("cross-vent-logic parity with Python services._distribute_airflow", () => {
  it("matches Python _distribute_airflow across symmetric, asymmetric, and tie-breaking cases", () => {
    expect(distributeAirflow(60, [])).toEqual([]);
    expect(distributeAirflow(60, [100])).toEqual([60]);
    expect(distributeAirflow(60, [100, 100])).toEqual([30, 30]);
    // Remainder goes to highest-capacity unit first, regardless of input order.
    expect(distributeAirflow(91, [97, 100])).toEqual([45, 46]);
    expect(distributeAirflow(91, [100, 97])).toEqual([46, 45]);
    // Ties preserve input order.
    expect(distributeAirflow(100, [97, 97, 97])).toEqual([34, 33, 33]);
    expect(distributeAirflow(195, [97, 100])).toEqual([97, 98]);
    expect(distributeAirflow(101, [97, 100, 100])).toEqual([33, 34, 34]);
  });

  it("computes exact max feasible airflow for balanced and unbalanced groups", () => {
    expect(computeMaxFeasibleAirflow([], [100], true)).toBe(0);
    expect(computeMaxFeasibleAirflow([97, 100], [97], false)).toBe(97);
    // 2 supply (97, 97) vs 1 extract (100): max 50 -> total 100 -> [50, 50] & [100]
    expect(computeMaxFeasibleAirflow([97, 97], [100], true)).toBe(50);
    // 2 supply (100, 100) vs 1 extract (97): max 48 -> total 96 -> [48, 48] & [96]
    expect(computeMaxFeasibleAirflow([100, 100], [97], true)).toBe(48);
    // 3 supply (97, 100, 97) vs 2 extract (97, 100): max 65 -> total 195 -> extract [97, 98]
    expect(computeMaxFeasibleAirflow([97, 100, 97], [97, 100], true)).toBe(65);
  });

  it("handles unit reference matching, live role extraction, presets, swapping, and guards", () => {
    const payload = makePayload();
    const [living, bedroom, bath] = payload.units;

    expect(matchUnitReference(living, "slave_2")).toBe(true);
    expect(matchUnitReference(living, "living room")).toBe(true);
    expect(matchUnitReference(living, "dev_slave_2")).toBe(true);
    expect(matchUnitReference(living, "   ")).toBe(false);
    expect(matchUnitReference(living, "unknown")).toBe(false);

    const activeRoles = rolesFromActiveCrossVent([
      makeUnit({ key: "slave_2", name: "Living", supply_air_flow: 30, extract_air_flow: 0 }),
      makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 30 }),
      makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 30 }),
    ]);
    expect(activeRoles).toEqual({ slave_2: "supply", slave_3: "neutral", slave_4: "extract" });
    expect(swapRoles(activeRoles)).toEqual({
      slave_2: "extract",
      slave_3: "neutral",
      slave_4: "supply",
    });

    const presetRoles = rolesFromPreset(payload.units, {
      name: "Night",
      supply_units: ["Living Room", "slave_3"],
      extract_units: ["dev_slave_4"],
    });
    expect(presetRoles).toEqual({ slave_2: "supply", slave_3: "supply", slave_4: "extract" });

    // Balanced 2 supply vs 1 extract at 30 m³/h -> Bath gets 60 m³/h
    const okPlan = computeCrossVentPlan(payload.units, presetRoles, 30, true);
    expect(okPlan.canStart).toBe(true);
    expect(okPlan.balanced).toBe(true);
    expect(okPlan.totalSupply).toBe(60);
    expect(okPlan.totalExtract).toBe(60);
    expect(okPlan.extractAssignments[0]?.flow).toBe(60);
    expect(computeCrossVentCardTone(payload, okPlan)).toBe("green");
    expect(computeCrossVentStatusPill(payload, okPlan, CROSS_VENT_CARD_I18N.en).tone).toBe("ok");

    // Unbalanced 2 supply vs 1 extract at 30 m³/h -> 60 vs 30
    const unbalPlan = computeCrossVentPlan(payload.units, presetRoles, 30, false);
    expect(unbalPlan.canStart).toBe(true);
    expect(unbalPlan.balanced).toBe(false);
    expect(unbalPlan.totalSupply).toBe(60);
    expect(unbalPlan.totalExtract).toBe(30);

    // Capacity exceeded on Bath (max 97): 2x55 = 110 > 97 -> suggestedMax = 48
    const capPlan = computeCrossVentPlan(payload.units, presetRoles, 55, true);
    expect(capPlan.canStart).toBe(false);
    expect(capPlan.issues.find((i) => i.kind === "capacity")?.suggestedMax).toBe(48);
    expect(computeCrossVentCardTone(payload, capPlan)).toBe("amber");
    expect(computeCrossVentStatusPill(payload, capPlan, CROSS_VENT_CARD_I18N.en).tone).toBe("warn");

    // Frost protection, missing device_id, offline warning
    const guardedUnits = [
      { ...living, frost_protection_active: true },
      { ...bedroom, device_id: null },
      { ...bath, available: false },
    ];
    const guardPlan = computeCrossVentPlan(guardedUnits, presetRoles, 30, true);
    expect(guardPlan.canStart).toBe(false);
    expect(guardPlan.issues.map((i) => i.kind)).toEqual(["frost", "device_missing", "offline"]);

    // Gateway offline & active cross-ventilation card tones
    const emptyPlan = computeCrossVentPlan(
      payload.units,
      {} as Record<string, CrossVentRole>,
      30,
      true,
    );
    expect(emptyPlan.canStart).toBe(false);
    expect(computeCrossVentCardTone(payload, emptyPlan)).toBe("grey");
    expect(computeCrossVentCardTone(makePayload({ gateway_connected: false }), okPlan)).toBe("red");
    const activePayload = makePayload({
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living Room"],
        extract_units: ["Bath"],
        supply_flow: 40,
        extract_flow: 40,
      },
    });
    expect(computeCrossVentCardTone(activePayload, emptyPlan)).toBe("blue");
    expect(computeCrossVentStatusPill(activePayload, emptyPlan, CROSS_VENT_CARD_I18N.en).tone).toBe(
      "info",
    );
  });
});

describe("MeltemCrossVentilationCard DOM & service interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    dismissFallbackToast();
  });

  const settle = async (card: MeltemCrossVentilationCard): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    await card.updateComplete;
  };

  it("renders error/retry, loading skeleton, and < 2 units empty states", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    expect(MeltemCrossVentilationCard.getStubConfig().type).toBe(
      "custom:meltem-cross-ventilation-card",
    );
    expect(MeltemCrossVentilationCard.getConfigForm()).toBeDefined();
    expect(card.getCardSize()).toBe(5);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    card.setConfig({ show_header: true });
    document.body.appendChild(card);

    let fail = true;
    card.hass = {
      language: "en",
      callWS: vi.fn(async () => {
        if (fail) throw new Error("ws offline");
        return makePayload({ units: [makeUnit({ key: "slave_2", name: "Only" })] });
      }) as unknown as HomeAssistant["callWS"],
    };
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });

    fail = false;
    (card.shadowRoot?.querySelector(".mv-retry-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-empty-state")?.textContent).toContain(
        "at least two",
      );
    });
  });

  it("supports 3-way assignment, presets, capacity recovery, direction swap, start, and balanced return", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({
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
      ],
    });
    const { hass, push, callService } = makeSubHass(makePayload());
    card.hass = hass;
    expect(card.hass).toBe(hass);
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-unit-row").length).toBe(3);
    });
    await card.updateComplete;

    // Apply preset that overloads Bath (2 * 60 = 120 > 97) -> capacity warning & quick-fix button
    (card.shadowRoot?.querySelector(".mv-cv-preset-btn") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    const startBtn = card.shadowRoot?.querySelector(".mv-cv-start-btn") as HTMLButtonElement;
    expect(startBtn.disabled).toBe(true);
    expect(card.shadowRoot?.textContent).toContain("48 m³/h");

    // Click "Use 48 m³/h" to fix capacity overflow and re-enable Start
    (card.shadowRoot?.querySelector(".mv-cv-issue-action") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(startBtn.disabled).toBe(false);

    // Swap direction and toggle auto-balance off/on
    (card.shadowRoot?.querySelector(".mv-cv-swap-btn") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-flow-pill.is-supply")?.textContent).toContain(
      "Bath",
    );

    const balanceBtn = card.shadowRoot?.querySelector(".mv-cv-balance-btn") as HTMLButtonElement;
    expect(balanceBtn.getAttribute("role")).toBe("switch");
    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("false");
    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("true");

    // Slider preview & commit update airflow live
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 35 } }));
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 35 } }));
    await card.updateComplete;

    // Start cross-ventilation -> exact service call
    startBtn.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith("meltem_ventilation", "set_cross_ventilation", {
        supply_devices: ["dev_slave_4"],
        extract_devices: ["dev_slave_2", "dev_slave_3"],
        airflow: 35,
        balance_airflow: true,
      });
    });
    await settle(card);

    // Active banner & resume balanced
    push(
      makePayload({
        active_cross_ventilation: {
          active: true,
          supply_units: ["Bath"],
          extract_units: ["Living Room", "Bedroom"],
          supply_flow: 70,
          extract_flow: 70,
        },
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-banner")).not.toBeNull();

    (card.shadowRoot?.querySelector(".mv-cv-resume-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 35, extract_airflow: 35 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Frost protection disables unit's supply/extract buttons & blocks start;
    // an unchanged unit running unbalanced displays the neutral-unbalanced note.
    const frostPayload = makePayload({
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          frost_protection_active: true,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          available: false,
          supply_air_flow: 20,
          extract_air_flow: 35,
        }),
        makeUnit({ key: "slave_4", name: "Bath" }),
      ],
    });
    push(frostPayload);
    await card.updateComplete;
    const livingRow = card.shadowRoot?.querySelector('[data-unit-key="slave_2"]');
    const livingSupplyBtn = livingRow?.querySelector(".role-supply") as HTMLButtonElement;
    expect(livingSupplyBtn.disabled).toBe(true);
    expect(startBtn.disabled).toBe(true);

    // Clearing frost unit back to Neutral re-enables Start
    (livingRow?.querySelector(".role-neutral") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(startBtn.disabled).toBe(false);

    // Service error renders dismissible error box
    callService.mockRejectedValueOnce(new Error("Frost lock rejected"));
    startBtn.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Frost lock rejected",
      );
    });
    (
      card.shadowRoot?.querySelector(".mv-error-box .mv-retry-btn") as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("pre-populates roles when mounted while cross-ventilation is already active", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({ show_header: false });
    const { hass } = makeSubHass(
      makePayload({
        language: "de",
        active_cross_ventilation: {
          active: true,
          supply_units: ["Wohnzimmer"],
          extract_units: ["Bad"],
          supply_flow: 40,
          extract_flow: 40,
        },
        units: [
          makeUnit({
            key: "slave_2",
            name: "Wohnzimmer",
            supply_air_flow: 40,
            extract_air_flow: 0,
          }),
          makeUnit({
            key: "slave_4",
            name: "Bad",
            supply_air_flow: 0,
            extract_air_flow: 40,
          }),
        ],
      }),
    );
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-banner")).not.toBeNull();
    });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-card-header")).toBeNull();
    const livingSupply = card.shadowRoot?.querySelector(
      '[data-unit-key="slave_2"] .role-supply',
    ) as HTMLButtonElement;
    expect(livingSupply.getAttribute("aria-pressed")).toBe("true");
  });

  it("caps slider max at 97 m³/h on all-M-WRG-S houses", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({});
    const { hass } = makeSubHass(
      makePayload({
        max_common_airflow: 97,
        units: [
          makeUnit({ key: "slave_2", name: "Living", max_airflow: 97 }),
          makeUnit({ key: "slave_3", name: "Bath", max_airflow: 97 }),
        ],
      }),
    );
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector("mv-airflow-slider")).not.toBeNull();
    });
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement & {
      max: number;
    };
    expect(slider.max).toBe(97);
    // Outdoor temp context chip, Unchanged role label, and filled primary Start CTA when idle
    expect(card.shadowRoot?.querySelector(".mv-cv-header-right")?.textContent).toContain("6.2 °C");
    expect(card.shadowRoot?.querySelector(".role-neutral")?.textContent?.trim()).toBe("Unchanged");
    expect(card.shadowRoot?.querySelector(".mv-cv-start-btn")?.className).toContain(
      "mv-btn-primary",
    );
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-head")?.textContent).toContain(
      "auto-balanced",
    );
  });
});
