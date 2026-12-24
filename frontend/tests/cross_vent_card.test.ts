import { afterEach, describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import {
  allCrossVentUnitsSensorCapable,
  buildDefaultFavoriteName,
  type CrossVentCardConfig,
  type CrossVentLocalFavorite,
  type CrossVentRole,
  type CrossVentStorageLike,
  computeCrossVentCardTone,
  computeCrossVentPlan,
  computeCrossVentStatusPill,
  computeMaxFeasibleAirflow,
  computeSmartCrossVentSuggestions,
  computeUnitWriteBadge,
  countMissingUnitRefs,
  createLocalFavorite,
  distributeAirflow,
  draftFromActiveCrossVent,
  hasCrossVentSensorUnits,
  hasOnlineCrossVentSensorUnits,
  loadLocalFavorites,
  localFavoritesStorageKey,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  matchUnitReference,
  normalizeCrossVentConfig,
  removeLocalFavorite,
  rolesFromActiveCrossVent,
  rolesFromPreset,
  rolesFromSuggestion,
  rolesMatchSuggestion,
  sanitizeLocalFavorites,
  saveLocalFavorites,
  summarizeCrossVentWriteState,
  swapRoles,
} from "../src/cards/cross_vent/cross-vent-logic.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { CROSS_VENT_CARD_I18N } from "../src/generated/i18n/cross_vent.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import { dismissFallbackToast } from "../src/toast.ts";
import type { HomeAssistant } from "../src/types.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

function makeUnit(
  overrides: Partial<CrossVentilationUnitPayload> & { key: string; name: string; profile?: string },
): CrossVentilationUnitPayload {
  const { profile = "ii_fc", ...unitOverrides } = overrides;
  const isPlain = profile.endsWith("_plain");
  const isCo2 = profile.includes("_fc");
  return {
    device_id: `dev_${unitOverrides.key}`,
    max_airflow: 100,
    available: true,
    frost_protection_active: false,
    supply_air_flow: 35,
    extract_air_flow: 35,
    level_source: "measured",
    operation_mode: "manual",
    operation_mode_entity_id: isPlain ? null : `select.${unitOverrides.key}_operation_mode`,
    default_sensor_mode: isPlain ? null : isCo2 ? "automatic" : "humidity_control",
    write_status: null,
    write_status_detail: null,
    extract_air_temperature: 21.6,
    humidity_extract_air: 52,
    co2_extract_air: 780,
    entities: {
      supply_level: `number.${unitOverrides.key}_supply`,
      extract_level: `number.${unitOverrides.key}_extract`,
      frost_protection_active: `binary_sensor.${unitOverrides.key}_frost`,
      connectivity: `binary_sensor.${unitOverrides.key}_conn`,
    },
    ...unitOverrides,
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
    gateway_entities: {
      gateway_connectivity: "binary_sensor.meltem_gateway_conn",
    },
    units: [
      makeUnit({ key: "slave_2", name: "Living Room", max_airflow: 100 }),
      makeUnit({ key: "slave_3", name: "Bedroom", max_airflow: 97, profile: "s_f" }),
      makeUnit({
        key: "slave_4",
        name: "Bath",
        max_airflow: 97,
        profile: "s_plain",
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
  let latest = payload;
  let pushCb: ((p: unknown) => void) | null = null;
  const hass: HomeAssistant = {
    language: payload.language,
    states: {},
    connection: {
      subscribeMessage: vi.fn(async (cb) => {
        pushCb = cb as (p: unknown) => void;
        pushCb(latest);
        return () => {};
      }),
    },
    callWS: vi.fn(async () => latest) as unknown as HomeAssistant["callWS"],
    callService: callService as unknown as HomeAssistant["callService"],
  };
  return {
    hass,
    push: (next) => {
      latest = next;
      pushCb?.(next);
    },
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
    // Impossible ratio: 0 capacity -> 0
    expect(computeMaxFeasibleAirflow([0], [100], true)).toBe(0);
  });

  it("normalizes YAML configs and guards malformed presets and references safely", () => {
    expect(() => normalizeCrossVentConfig(null)).toThrow("Invalid configuration");
    expect(() => normalizeCrossVentConfig("bad")).toThrow("Invalid configuration");
    expect(() => normalizeCrossVentConfig([])).toThrow("Invalid configuration");

    const normalized = normalizeCrossVentConfig({
      type: " custom:meltem-cross-ventilation-card ",
      show_header: false,
      default_airflow: 140.4,
      default_balance_airflow: false,
      language: " de ",
      presets: [
        null,
        "invalid",
        { name: "   " },
        {
          name: " Summer ",
          supply_units: " slave_2 ",
          extract_units: [42, null, "  slave_4  ", ""],
          airflow: 0,
          balance_airflow: true,
        },
        {
          name: "Minimal",
          supply_units: "   ",
          extract_units: 123,
        },
      ],
    });
    expect(normalized).toEqual({
      type: "custom:meltem-cross-ventilation-card",
      show_header: false,
      default_airflow: 100,
      default_balance_airflow: false,
      language: "de",
      presets: [
        {
          name: "Summer",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 1,
          balance_airflow: true,
        },
        {
          name: "Minimal",
          supply_units: [],
        },
      ],
    });

    expect(normalizeCrossVentConfig({ presets: { name: "NotAnArray" } }).presets).toBeUndefined();

    const living = makeUnit({ key: "slave_2", name: "Living Room" });
    expect(matchUnitReference(living, null)).toBe(false);
    expect(matchUnitReference(living, 2)).toBe(false);
    expect(matchUnitReference(living, "slave_2")).toBe(true);
    expect(matchUnitReference(living, "living room")).toBe(true);
    expect(matchUnitReference(living, "dev_slave_2")).toBe(true);
    expect(matchUnitReference(living, "   ")).toBe(false);
    expect(matchUnitReference(living, "unknown")).toBe(false);

    const payload = makePayload();
    expect(
      rolesFromPreset(payload.units, {
        name: "Scalar",
        supply_units: "slave_2" as unknown as string[],
        extract_units: [null, 99, "dev_slave_4"] as unknown as string[],
      }),
    ).toEqual({ slave_2: "supply", slave_3: "neutral", slave_4: "extract" });
  });

  it("handles live active draft derivation, single-side pre-validation, write badges, tones, and status pills", () => {
    const payload = makePayload();
    const [living, bedroom, bath] = payload.units;

    const activeUnits = [
      makeUnit({ key: "slave_2", name: "Living", supply_air_flow: 30, extract_air_flow: 0 }),
      makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 0 }),
      makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 60 }),
    ];
    expect(rolesFromActiveCrossVent(activeUnits)).toEqual({
      slave_2: "supply",
      slave_3: "supply",
      slave_4: "extract",
    });
    expect(swapRoles({ slave_2: "supply", slave_3: "neutral", slave_4: "extract" })).toEqual({
      slave_2: "extract",
      slave_3: "neutral",
      slave_4: "supply",
    });

    // Balanced 2:1 active draft preserves airflow = 30, balance = true
    expect(
      draftFromActiveCrossVent(activeUnits, {
        active: true,
        supply_units: ["Living", "Bedroom"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      }),
    ).toEqual({
      roles: { slave_2: "supply", slave_3: "supply", slave_4: "extract" },
      airflow: 30,
      balanceAirflow: true,
    });

    // Unbalanced 2:1 active draft preserves airflow = 30, balance = false
    const unbalUnits = [
      makeUnit({ key: "slave_2", name: "Living", supply_air_flow: 30, extract_air_flow: 0 }),
      makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 0 }),
      makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 30 }),
    ];
    expect(
      draftFromActiveCrossVent(unbalUnits, {
        active: true,
        supply_units: ["Living", "Bedroom"],
        extract_units: ["Bath"],
        supply_flow: 0,
        extract_flow: 0,
      }),
    ).toEqual({
      roles: { slave_2: "supply", slave_3: "supply", slave_4: "extract" },
      airflow: 30,
      balanceAirflow: false,
    });

    // Single-sided fallback in draftFromActiveCrossVent
    expect(
      draftFromActiveCrossVent(
        [makeUnit({ key: "slave_2", name: "Living", supply_air_flow: 45, extract_air_flow: 0 })],
        {
          active: true,
          supply_units: ["Living"],
          extract_units: [],
          supply_flow: 45,
          extract_flow: 0,
        },
      ).airflow,
    ).toBe(45);

    const presetRoles = rolesFromPreset(payload.units, {
      name: "Night",
      supply_units: ["Living Room", "slave_3"],
      extract_units: ["dev_slave_4"],
    });

    // Balanced 2 supply vs 1 extract at 30 m³/h -> Bath gets 60 m³/h
    const okPlan = computeCrossVentPlan(payload.units, presetRoles, 30, true);
    expect(okPlan.canStart).toBe(true);
    expect(okPlan.balanced).toBe(true);
    expect(okPlan.totalSupply).toBe(60);
    expect(okPlan.totalExtract).toBe(60);
    expect(okPlan.extractAssignments[0]?.flow).toBe(60);
    expect(computeCrossVentCardTone(payload, okPlan)).toBe("green");
    const common = COMMON_UI_I18N.en;
    expect(
      computeCrossVentStatusPill(payload, okPlan, CROSS_VENT_CARD_I18N.en, common),
    ).toMatchObject({
      label: "Ready",
      tone: "ok",
    });

    // Unbalanced 2 supply vs 1 extract at 30 m³/h -> 60 vs 30
    const unbalPlan = computeCrossVentPlan(payload.units, presetRoles, 30, false);
    expect(unbalPlan.canStart).toBe(true);
    expect(unbalPlan.balanced).toBe(false);
    expect(unbalPlan.totalSupply).toBe(60);
    expect(unbalPlan.totalExtract).toBe(30);

    // Capacity exceeded with custom unitLabel
    const capPlan = computeCrossVentPlan(payload.units, presetRoles, 55, true, "m³/h");
    expect(capPlan.canStart).toBe(false);
    expect(capPlan.issues.find((i) => i.kind === "capacity")?.suggestedMax).toBe(48);
    expect(computeCrossVentCardTone(payload, capPlan)).toBe("amber");
    expect(computeCrossVentStatusPill(payload, capPlan, CROSS_VENT_CARD_I18N.en, common).tone).toBe(
      "warn",
    );

    // Single-side pre-validation surfaces frost/device_missing/offline even before both sides are picked
    const singleSideGuarded = computeCrossVentPlan(
      [{ ...living, frost_protection_active: true, device_id: null, available: false }, bedroom],
      { slave_2: "supply" },
      30,
      true,
    );
    expect(singleSideGuarded.issues.map((i) => i.kind)).toEqual([
      "need_both",
      "frost",
      "device_missing",
      "offline",
    ]);
    expect(computeCrossVentCardTone(payload, singleSideGuarded)).toBe("red");
    expect(
      computeCrossVentStatusPill(payload, singleSideGuarded, CROSS_VENT_CARD_I18N.en, common).tone,
    ).toBe("warn");

    // Offline warning alone -> amber card tone (CV-7)
    const offlineOnlyPlan = computeCrossVentPlan(
      [{ ...living, available: false }, bedroom],
      { slave_2: "supply", slave_3: "extract" },
      30,
      true,
    );
    expect(offlineOnlyPlan.canStart).toBe(true);
    expect(computeCrossVentCardTone(payload, offlineOnlyPlan)).toBe("amber");

    // Idle empty plan -> green card tone (no resting grey stripe) & neutral "Select rooms" pill
    const emptyPlan = computeCrossVentPlan(
      payload.units,
      {} as Record<string, CrossVentRole>,
      30,
      true,
    );
    expect(emptyPlan.canStart).toBe(false);
    expect(computeCrossVentCardTone(payload, emptyPlan)).toBe("green");
    expect(
      computeCrossVentStatusPill(payload, emptyPlan, CROSS_VENT_CARD_I18N.en, common),
    ).toMatchObject({
      label: "Select rooms",
      tone: "neutral",
    });

    // Gateway offline takes priority over Ready AND Active in both tone and status pill (CV-1)
    const offlineActivePayload = makePayload({
      gateway_connected: false,
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living Room"],
        extract_units: ["Bath"],
        supply_flow: 40,
        extract_flow: 40,
      },
    });
    expect(computeCrossVentCardTone(offlineActivePayload, okPlan)).toBe("red");
    expect(
      computeCrossVentStatusPill(offlineActivePayload, okPlan, CROSS_VENT_CARD_I18N.en, common),
    ).toMatchObject({
      label: "Gateway offline",
      tone: "error",
      icon: "mdi:lan-disconnect",
    });

    // Active online payload -> blue tone & info pill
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
    expect(
      computeCrossVentStatusPill(activePayload, emptyPlan, CROSS_VENT_CARD_I18N.en, common).tone,
    ).toBe("info");

    // Per-unit write badges & summary (CV-2)
    expect(
      computeUnitWriteBadge(
        makeUnit({ key: "a", name: "A", write_status: "failed", write_status_detail: "Timeout" }),
        common,
      ),
    ).toMatchObject({
      kind: "failed",
      tone: "error",
      detail: "Timeout",
    });
    expect(
      computeUnitWriteBadge(
        makeUnit({
          key: "a",
          name: "A",
          write_status: "mismatch",
          write_status_detail: "40 vs 30",
        }),
        common,
      ),
    ).toMatchObject({
      kind: "mismatch",
      tone: "warn",
    });
    expect(
      computeUnitWriteBadge(makeUnit({ key: "a", name: "A", write_status: "unconfirmed" }), common),
    ).toMatchObject({
      kind: "unconfirmed",
      tone: "warn",
    });
    expect(
      computeUnitWriteBadge(
        makeUnit({ key: "a", name: "A", write_status: "unverifiable" }),
        common,
      ),
    ).toMatchObject({
      kind: "unverifiable",
      tone: "info",
    });
    expect(
      computeUnitWriteBadge(makeUnit({ key: "a", name: "A", write_status: "pending" }), common),
    ).toMatchObject({
      kind: "pending",
      tone: "info",
    });
    expect(
      computeUnitWriteBadge(
        makeUnit({ key: "a", name: "A", write_status: null, level_source: "pending" }),
        common,
      ),
    ).toMatchObject({
      kind: "pending",
      tone: "info",
    });
    expect(
      computeUnitWriteBadge(makeUnit({ key: "a", name: "A", write_status: "confirmed" }), common),
    ).toBeNull();

    const writeSummary = summarizeCrossVentWriteState(
      [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          level_source: "pending",
          supply_air_flow: 40,
          extract_air_flow: 0,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          write_status: "mismatch",
          write_status_detail: "Expected 40",
        }),
        makeUnit({
          key: "slave_4",
          name: "Bath",
          write_status: "failed",
          write_status_detail: "Bus error",
        }),
      ],
      activePayload.active_cross_ventilation,
    );
    expect(writeSummary.hasPending).toBe(true);
    expect(writeSummary.activePending).toBe(true);
    expect(writeSummary.failedUnits.map((u) => u.key)).toEqual(["slave_4"]);
    expect(writeSummary.warningUnits.map((u) => u.key)).toEqual(["slave_3"]);
    expect(writeSummary.issueUnits.map((u) => u.key)).toEqual(["slave_4", "slave_3"]);

    // Write failures/mismatches also elevate card tone
    expect(
      computeCrossVentCardTone(
        makePayload({
          units: [makeUnit({ key: "slave_2", name: "Living", write_status: "failed" }), bath],
        }),
        emptyPlan,
      ),
    ).toBe("red");
    expect(
      computeCrossVentCardTone(
        makePayload({
          units: [makeUnit({ key: "slave_2", name: "Living", write_status: "mismatch" }), bath],
        }),
        emptyPlan,
      ),
    ).toBe("amber");
  });
});

describe("MeltemCrossVentilationCard DOM & service interactions", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    dismissFallbackToast();
    window.localStorage.clear();
  });

  const settle = async (card: MeltemCrossVentilationCard): Promise<void> => {
    await Promise.resolve();
    await Promise.resolve();
    await card.updateComplete;
  };

  it("renders loading skeleton, error/retry, post-load banner, found:false, and < 2 units states", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    expect(MeltemCrossVentilationCard.getStubConfig().type).toBe(
      "custom:meltem-cross-ventilation-card",
    );
    expect(MeltemCrossVentilationCard.getConfigForm()).toBeDefined();
    expect(card.getCardSize()).toBe(5);
    expect(card.getGridOptions()).toEqual({ columns: "full", rows: "auto" });

    expect(() => card.setConfig(null as unknown as CrossVentCardConfig)).toThrow(
      "Invalid configuration",
    );

    card.setConfig({ show_header: true });
    document.body.appendChild(card);

    // Loading skeleton while initial callWS promise is pending (CV-12)
    let resolveFirst!: (p: CrossVentilationPayload) => void;
    let rejectFirst!: (err: Error) => void;
    let mode: "pending" | "not_found" | "one_unit" | "ok" | "post_error" = "pending";
    const callWS = vi.fn(
      () =>
        new Promise<CrossVentilationPayload>((resolve, reject) => {
          if (mode === "pending") {
            resolveFirst = resolve;
            rejectFirst = reject;
          } else if (mode === "not_found") {
            resolve(makePayload({ found: false, units: [] }));
          } else if (mode === "one_unit") {
            resolve(makePayload({ units: [makeUnit({ key: "slave_2", name: "Only" })] }));
          } else if (mode === "ok") {
            resolve(makePayload());
          } else {
            reject(new Error("post-load refresh failed"));
          }
        }),
    );

    card.hass = {
      language: "en",
      states: {
        "binary_sensor.meltem_gateway_conn": {
          state: "on",
          last_updated: "2026-12-22T20:00:00Z",
          attributes: {},
        },
      },
      callWS: callWS as unknown as HomeAssistant["callWS"],
    };
    await card.updateComplete;

    const skel = card.shadowRoot?.querySelector(".mv-skeleton");
    expect(skel).not.toBeNull();
    expect(skel?.getAttribute("aria-busy")).toBe("true");

    // Reject initial fetch -> full error chrome with retry
    rejectFirst(new Error("ws offline"));
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });

    // Retry -> found: false empty state
    mode = "not_found";
    (card.shadowRoot?.querySelector(".mv-retry-btn") as HTMLButtonElement | null)?.click();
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

    // Reload -> valid data, then state change triggers callWS fallback _watchKey refresh -> post-load error banner (CV-8, SH-5)
    mode = "ok";
    card.setConfig({ show_header: true, language: "en" });
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-unit-row").length).toBe(3);
    });

    mode = "post_error";
    card.hass = {
      ...card.hass,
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
    expect(resolveFirst).toBeTypeOf("function");
  });

  it("supports 3-way assignment, presets, capacity recovery, direction swap, start/update, and balanced return", async () => {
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

    // Persistent status live regions exist even when idle/empty (CV-11)
    expect(
      card.shadowRoot?.querySelector(".mv-cv-live-region.is-empty[role='status']"),
    ).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-alert-stack.is-empty[role='status']"),
    ).not.toBeNull();
    expect(card.shadowRoot?.querySelector("ha-card")?.className).toContain("tone-green");

    // Presets group and aria-pressed semantics (CV-10)
    const presetsRow = card.shadowRoot?.querySelector(".mv-cv-presets-row");
    expect(presetsRow?.getAttribute("role")).toBe("group");
    const presetBtn = card.shadowRoot?.querySelector(".mv-cv-preset-btn") as HTMLButtonElement;
    expect(presetBtn.getAttribute("aria-pressed")).toBe("false");

    // Tooltip label is distinct from switch label (CV-10)
    const balanceTooltip = card.shadowRoot?.querySelector(
      ".mv-cv-balance-wrap mv-tooltip",
    ) as HTMLElement & {
      label: string;
    };
    expect(balanceTooltip.label).not.toBe(CROSS_VENT_CARD_I18N.en.balance_toggle);

    // Apply preset that overloads Bath (2 * 60 = 120 > 97) -> capacity warning, aria-invalid on slider & quick-fix button
    presetBtn.click();
    await card.updateComplete;
    expect(presetBtn.getAttribute("aria-pressed")).toBe("true");
    const startBtn = card.shadowRoot?.querySelector(".mv-cv-start-btn") as HTMLButtonElement;
    expect(startBtn.disabled).toBe(true);
    expect(card.shadowRoot?.textContent).toContain("48 m³/h");

    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement & {
      invalid: boolean;
      description: string;
    };
    expect(slider.invalid).toBe(true);
    expect(slider.description).toContain("48");

    // Screen-reader text on overloaded preview pill & live flow (CV-10)
    expect(
      card.shadowRoot?.querySelector(".mv-cv-flow-pill.is-overloaded .mv-sr-only")?.textContent,
    ).toContain("exceeds max 97");
    expect(card.shadowRoot?.querySelector(".mv-cv-ctx-item .mv-sr-only")?.textContent).toContain(
      "Supply 35 m³/h, Extract 35 m³/h",
    );

    // Click "Use 48 m³/h" to fix capacity overflow and re-enable Start
    (card.shadowRoot?.querySelector(".mv-cv-issue-action") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(startBtn.disabled).toBe(false);
    expect(slider.invalid).toBe(false);

    // Direct role clicks on supply & extract buttons
    const livingRow = card.shadowRoot?.querySelector('[data-unit-key="slave_2"]');
    const bathRow = card.shadowRoot?.querySelector('[data-unit-key="slave_4"]');
    (livingRow?.querySelector(".role-extract") as HTMLButtonElement | null)?.click();
    (bathRow?.querySelector(".role-supply") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-flow-group")?.textContent).toContain("Bath");

    // Swap direction and toggle auto-balance off/on
    (card.shadowRoot?.querySelector(".mv-cv-swap-btn") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    const flowGroups = card.shadowRoot?.querySelectorAll(".mv-cv-flow-group");
    expect(flowGroups?.[1]?.textContent).toContain("Bath");

    const balanceBtn = card.shadowRoot?.querySelector(".mv-cv-balance-btn") as HTMLButtonElement;
    expect(balanceBtn.getAttribute("role")).toBe("switch");
    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("false");
    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("true");

    // Slider preview & commit update airflow live
    slider.dispatchEvent(new CustomEvent("airflow-preview", { detail: { value: 35 } }));
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 35 } }));
    await card.updateComplete;

    // Start cross-ventilation -> exact service call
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

    // Active banner (with pending readback chip!) & Update CTA wording (CV-2, CV-13)
    push(
      makePayload({
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living Room", "Bedroom"],
          extract_units: ["Bath"],
          supply_flow: 70,
          extract_flow: 70,
        },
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
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-banner")).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-banner-pending")).not.toBeNull();
    expect(card.shadowRoot?.querySelector('[data-write-kind="pending"]')).not.toBeNull();
    expect(startBtn.textContent).toContain("Update cross-ventilation");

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
    // write mismatch/failed surface unit badges + tooltip + system alert;
    // unchanged unit running unbalanced displays neutral-unbalanced note.
    const frostAndWritePayload = makePayload({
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
    });
    push(frostAndWritePayload);
    await card.updateComplete;
    const livingSupplyBtn = card.shadowRoot?.querySelector(
      '[data-unit-key="slave_2"] .role-supply',
    ) as HTMLButtonElement;
    expect(livingSupplyBtn.disabled).toBe(true);
    expect(startBtn.disabled).toBe(true);
    expect(
      card.shadowRoot?.querySelector('[data-write-kind="mismatch"] mv-tooltip'),
    ).not.toBeNull();
    expect(card.shadowRoot?.querySelector('[data-write-kind="failed"]')).not.toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-write-alert")?.textContent).toContain(
      "Modbus timeout",
    );

    // Clearing frost unit back to Neutral and assigning Bath as supply re-enables Start
    (
      card.shadowRoot?.querySelector(
        '[data-unit-key="slave_2"] .role-neutral',
      ) as HTMLButtonElement | null
    )?.click();
    (
      card.shadowRoot?.querySelector(
        '[data-unit-key="slave_4"] .role-supply',
      ) as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(startBtn.disabled).toBe(false);

    // Setting an unbalanced unit (slave_3) to Neutral renders the neutral-unbalanced note
    const livingSupplyAfterFrost = makePayload({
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
    });
    push(livingSupplyAfterFrost);
    await card.updateComplete;
    (
      card.shadowRoot?.querySelector(
        '[data-unit-key="slave_2"] .role-extract',
      ) as HTMLButtonElement | null
    )?.click();
    (
      card.shadowRoot?.querySelector(
        '[data-unit-key="slave_3"] .role-neutral',
      ) as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-neutral-note")?.textContent).toContain("Bedroom");

    // Service error renders dismissible error box, and slider adjustment clears stale error (CV-13)
    callService.mockRejectedValueOnce(new Error("Frost lock rejected"));
    startBtn.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Frost lock rejected",
      );
    });
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 30 } }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();

    // Resume error path & close button
    callService.mockRejectedValueOnce(new Error("Gateway busy"));
    (card.shadowRoot?.querySelector(".mv-cv-resume-btn") as HTMLButtonElement | null)?.click();
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Gateway busy",
      );
    });
    (
      card.shadowRoot?.querySelector(".mv-error-box .mv-retry-btn") as HTMLButtonElement | null
    )?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
  });

  it("handles gateway offline, busy locking, aria-busy, callWS refresh after actions, and unmount safety", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({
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
    });

    let resolveService!: () => void;
    const callService = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveService = resolve;
        }),
    );
    const callWS = vi.fn(async () => makePayload({ gateway_connected: false }));
    card.hass = {
      language: "en",
      states: {},
      callWS: callWS as unknown as HomeAssistant["callWS"],
      callService: callService as unknown as HomeAssistant["callService"],
    };
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-gateway-offline")).not.toBeNull();
    });
    const startBtn = card.shadowRoot?.querySelector(".mv-cv-start-btn") as HTMLButtonElement;
    const resumeBtn = card.shadowRoot?.querySelector(".mv-cv-resume-btn") as HTMLButtonElement;
    expect(startBtn.disabled).toBe(true);
    expect(resumeBtn.disabled).toBe(true);
    expect(card.shadowRoot?.querySelector("ha-card")?.className).toContain("tone-red");

    // Bring gateway back online via hass.states watchKey change (CV-8 callWS fallback)
    callWS.mockResolvedValue(makePayload({ gateway_connected: true }));
    card.hass = {
      ...card.hass,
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
    (card.shadowRoot?.querySelector(".mv-cv-preset-btn") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    const quickFix = card.shadowRoot?.querySelector(".mv-cv-issue-action") as HTMLButtonElement;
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

    resolveService();
    await vi.waitFor(() => {
      expect(resumeBtn.getAttribute("aria-busy")).toBe("false");
    });
    // Non-subscribed mode triggers callWS refresh after resume
    expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforeResume);

    // Fix capacity and verify Start busy + callWS refresh + unmount safety
    quickFix.click();
    await card.updateComplete;
    startBtn.click();
    await card.updateComplete;
    expect(startBtn.getAttribute("aria-busy")).toBe("true");
    // Unmount mid-flight safely cancels pending UI update
    card.remove();
    resolveService();
    await settle(card);
    expect(callService).toHaveBeenCalledTimes(2);
  });

  it("hydrates active roles, airflow, and balance mode cleanly without clobbering user edits", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({ show_header: false });
    const { hass, push } = makeSubHass(
      makePayload({
        language: "de",
        active_cross_ventilation: {
          active: true,
          supply_units: ["Wohnzimmer"],
          extract_units: ["Bad"],
          supply_flow: 50,
          extract_flow: 50,
        },
        units: [
          makeUnit({
            key: "slave_2",
            name: "Wohnzimmer",
            supply_air_flow: 50,
            extract_air_flow: 0,
          }),
          makeUnit({
            key: "slave_4",
            name: "Bad",
            supply_air_flow: 0,
            extract_air_flow: 50,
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
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("50 m³/h");
    const livingSupply = card.shadowRoot?.querySelector(
      '[data-unit-key="slave_2"] .role-supply',
    ) as HTMLButtonElement;
    expect(livingSupply.getAttribute("aria-pressed")).toBe("true");

    // User edits slider -> subsequent WS push must NOT clobber user's edited draft (CV-5)
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement;
    slider.dispatchEvent(new CustomEvent("airflow-commit", { detail: { value: 65 } }));
    await card.updateComplete;
    push(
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
          makeUnit({ key: "slave_4", name: "Bad", supply_air_flow: 0, extract_air_flow: 40 }),
        ],
      }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("65 m³/h");
  });

  it("syncs M-WRG-S 97 m³/h clamp, handles preset > 97, resets cleared defaults, and handles impossible capacity & missing gateway/device", async () => {
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({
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
    });
    const { hass, push } = makeSubHass(
      makePayload({
        gateway_device_id: null,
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
    await card.updateComplete;

    // Initial default_airflow: 100 clamps cleanly to 97 on all-M-WRG-S house (CV-4)
    const slider = card.shadowRoot?.querySelector("mv-airflow-slider") as HTMLElement & {
      max: number;
      value: number;
      softMax: number | null;
      invalid: boolean;
    };
    expect(slider.max).toBe(97);
    expect(slider.value).toBe(97);
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("97 m³/h");
    expect(
      (card.shadowRoot?.querySelector(".mv-cv-resume-btn") as HTMLButtonElement | null)?.disabled,
    ).toBe(true);

    // Preset with airflow 100 keeps slider, readout, and softMax=97 completely in sync (CV-4)
    (card.shadowRoot?.querySelector(".mv-cv-preset-btn") as HTMLButtonElement | null)?.click();
    await card.updateComplete;
    expect(slider.max).toBe(100);
    expect(slider.value).toBe(100);
    expect(slider.softMax).toBe(97);
    expect(slider.invalid).toBe(true);
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("100 m³/h");

    // Re-calling setConfig with cleared defaults resets airflow=30, balance=true, and activePreset=null (CV-3)
    card.setConfig({});
    await card.updateComplete;
    expect(slider.max).toBe(97);
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("30 m³/h");
    expect(card.shadowRoot?.querySelector(".mv-cv-balance-btn")?.getAttribute("aria-checked")).toBe(
      "true",
    );
    expect(card.shadowRoot?.querySelector(".mv-cv-presets")).toBeNull();

    // Missing device_id disables supply/extract; impossible 0-capacity does NOT render "0 m³/h" or quick-fix (CV-13)
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living", max_airflow: 0 }),
          makeUnit({ key: "slave_3", name: "Bath", max_airflow: 97, device_id: null }),
        ],
      }),
    );
    await card.updateComplete;
    expect(
      (
        card.shadowRoot?.querySelector(
          '[data-unit-key="slave_3"] .role-supply',
        ) as HTMLButtonElement | null
      )?.disabled,
    ).toBe(true);
    const alertText = card.shadowRoot?.querySelector(".mv-alert-stack")?.textContent ?? "";
    expect(alertText).not.toContain("0 m³/h");
    expect(card.shadowRoot?.querySelector(".mv-cv-issue-action")).toBeNull();

    // Outdoor temp context chip, Unchanged role label, and filled primary Start CTA when idle
    expect(card.shadowRoot?.querySelector(".mv-cv-header-right")?.textContent).toContain(
      "6.2\u00a0°C",
    );
    expect(card.shadowRoot?.querySelector(".role-neutral")?.textContent?.trim()).toBe("Unchanged");
    expect(card.shadowRoot?.querySelector(".mv-cv-start-btn")?.className).toContain(
      "mv-btn-primary",
    );
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-head")?.textContent).toContain(
      "auto-balanced",
    );
  });

  it("supports Sensor auto return in cross-vent footer across pure-sensor, mixed, plain-only, already-active, and partial-failure flows", async () => {
    const plainPayload = makePayload({
      units: [
        makeUnit({ key: "slave_2", name: "Hall", profile: "ii_plain" }),
        makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
      ],
    });
    expect(hasCrossVentSensorUnits(plainPayload)).toBe(false);
    expect(allCrossVentUnitsSensorCapable(plainPayload)).toBe(false);
    expect(hasOnlineCrossVentSensorUnits(plainPayload)).toBe(false);

    const mixedActivePayload = makePayload({
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living Room", "Bedroom"],
        extract_units: ["Bath"],
        supply_flow: 60,
        extract_flow: 60,
      },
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
          max_airflow: 97,
          supply_air_flow: 0,
          extract_air_flow: 60,
          operation_mode: "unbalanced",
        }),
      ],
    });
    expect(hasCrossVentSensorUnits(mixedActivePayload)).toBe(true);
    expect(allCrossVentUnitsSensorCapable(mixedActivePayload)).toBe(false);
    expect(hasOnlineCrossVentSensorUnits(mixedActivePayload)).toBe(true);

    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({ show_header: true });
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(plainPayload, callService);
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-cv-resume-btn")).not.toBeNull();
    });
    // Plain-only hides Sensor auto button.
    expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).toBeNull();

    // Mixed active setup shows Balanced (primary) + Sensor auto (tonal) and executes sensor + plain balanced sequentially.
    push(mixedActivePayload);
    await card.updateComplete;
    const getSensorBtn = () =>
      card.shadowRoot?.querySelector(".mv-cv-sensor-btn") as HTMLButtonElement;
    const getResumeBtn = () =>
      card.shadowRoot?.querySelector(".mv-cv-resume-btn") as HTMLButtonElement;
    expect(getSensorBtn()).not.toBeNull();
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
    const pureSensorActive = makePayload({
      active_cross_ventilation: {
        active: true,
        supply_units: ["Living Room"],
        extract_units: ["Bedroom"],
        supply_flow: 40,
        extract_flow: 40,
      },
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
    });
    expect(allCrossVentUnitsSensorCapable(pureSensorActive)).toBe(true);
    push(pureSensorActive);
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

    // When all sensor units are already in target sensor mode and plain units are balanced, 0 service calls are sent.
    push(
      makePayload({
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
    );
    await card.updateComplete;
    callService.mockClear();
    getSensorBtn().click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();

    // When sensor units are already in Auto while plain Bath is unbalanced, restores Bath cleanly.
    push(
      makePayload({
        active_cross_ventilation: {
          active: true,
          supply_units: ["Living Room"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        },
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
    push(mixedActivePayload);
    await card.updateComplete;
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("timeout"));
    getSensorBtn().click();
    await vi.waitFor(() => {
      const errText = card.shadowRoot?.querySelector(".mv-error-box")?.textContent ?? "";
      expect(errText).toContain("Bedroom failed (timeout). Already updated: Living Room.");
    });

    // Partial failure on plain unit restores error reporting with previously updated sensor units.
    callService.mockReset();
    callService.mockResolvedValueOnce(undefined);
    callService.mockResolvedValueOnce(undefined);
    callService.mockRejectedValueOnce(new Error("bath bus error"));
    getSensorBtn().click();
    await vi.waitFor(() => {
      const errText = card.shadowRoot?.querySelector(".mv-error-box")?.textContent ?? "";
      expect(errText).toContain(
        "Bath failed (bath bus error). Already updated: Living Room, Bedroom.",
      );
    });

    // Offline sensor units disable the Sensor auto button cleanly.
    push(
      makePayload({
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", profile: "ii_fc", available: false }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain", available: true }),
        ],
      }),
    );
    await card.updateComplete;
    expect(getSensorBtn().disabled).toBe(true);
    card.remove();
  });

  it("computes smart suggestions safely and persists per-entry local favorites", () => {
    // < 2 eligible units (frost-locked or offline) -> no suggestions
    const blockedPayload = makePayload({
      outdoor_air_temperature: 16.0,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living",
          extract_air_temperature: 25.5,
          co2_extract_air: 1200,
          frost_protection_active: true,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          extract_air_temperature: 22.0,
          co2_extract_air: 600,
        }),
        makeUnit({
          key: "slave_4",
          name: "Office",
          extract_air_temperature: 25.0,
          available: false,
        }),
      ],
    });
    expect(computeSmartCrossVentSuggestions(blockedPayload)).toEqual([]);

    // Winter conditions (outdoor 5.5 °C) never trigger summer cooling
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 5.5,
          units: [
            makeUnit({ key: "slave_2", name: "Living", extract_air_temperature: 23.5 }),
            makeUnit({ key: "slave_3", name: "Bedroom", extract_air_temperature: 20.5 }),
          ],
        }),
      ),
    ).toEqual([]);

    // Summer cooling + distinct air-quality purge -> both suggestions returned, frost/offline kept neutral
    const summerAndAqPayload = makePayload({
      outdoor_air_temperature: 17.5,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living",
          extract_air_temperature: 25.4,
          humidity_extract_air: 48,
          co2_extract_air: 650,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          extract_air_temperature: 22.6,
          humidity_extract_air: 52,
          co2_extract_air: 1180,
        }),
        makeUnit({
          key: "slave_4",
          name: "Office",
          extract_air_temperature: 22.9,
          humidity_extract_air: 69,
          co2_extract_air: 720,
        }),
        makeUnit({
          key: "slave_5",
          name: "Guest",
          extract_air_temperature: 27.0,
          co2_extract_air: 1600,
          frost_protection_active: true,
        }),
        makeUnit({
          key: "slave_6",
          name: "Attic",
          extract_air_temperature: 28.0,
          available: false,
        }),
      ],
    });
    const dualSuggestions = computeSmartCrossVentSuggestions(summerAndAqPayload);
    expect(dualSuggestions).toEqual([
      {
        kind: "summer_cooling",
        supplyKeys: ["slave_3", "slave_4"],
        extractKeys: ["slave_2"],
        warmestTemp: 25.4,
        outdoorTemp: 17.5,
      },
      {
        kind: "air_quality",
        supplyKeys: ["slave_2"],
        extractKeys: ["slave_3", "slave_4"],
        peakCo2: 1180,
        peakHumidity: 69,
      },
    ]);
    expect(rolesFromSuggestion(summerAndAqPayload.units, dualSuggestions[0])).toEqual({
      slave_2: "extract",
      slave_3: "supply",
      slave_4: "supply",
      slave_5: "neutral",
      slave_6: "neutral",
    });

    // Deduplication when both triggers recommend the exact same supply/extract split
    const sameSplitPayload = makePayload({
      outdoor_air_temperature: 17.0,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living",
          extract_air_temperature: 25.0,
          co2_extract_air: 1150,
          humidity_extract_air: 50,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          extract_air_temperature: 22.2,
          co2_extract_air: 580,
          humidity_extract_air: 48,
        }),
      ],
    });
    const deduped = computeSmartCrossVentSuggestions(sameSplitPayload);
    expect(deduped).toHaveLength(1);
    expect(deduped[0].kind).toBe("summer_cooling");

    // Air quality prefers sensor-verified clean room over plain unit, and falls back to plain unit in 2-unit house
    const mixedAq = computeSmartCrossVentSuggestions(
      makePayload({
        outdoor_air_temperature: 6.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            co2_extract_air: 1050,
            humidity_extract_air: 50,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            co2_extract_air: null,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_4",
            name: "Bath",
            profile: "s_plain",
            extract_air_temperature: null,
            humidity_extract_air: null,
            co2_extract_air: null,
          }),
        ],
      }),
    );
    expect(mixedAq).toEqual([
      {
        kind: "air_quality",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        peakCo2: 1050,
        peakHumidity: undefined,
      },
    ]);

    const twoUnitPlainFallback = computeSmartCrossVentSuggestions(
      makePayload({
        outdoor_air_temperature: 6.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Bath",
            co2_extract_air: null,
            humidity_extract_air: 72,
          }),
          makeUnit({
            key: "slave_3",
            name: "Hall",
            profile: "s_plain",
            extract_air_temperature: null,
            humidity_extract_air: null,
            co2_extract_air: null,
          }),
        ],
      }),
    );
    expect(twoUnitPlainFallback).toEqual([
      {
        kind: "air_quality",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        peakCo2: undefined,
        peakHumidity: 72,
      },
    ]);

    // All eligible units burdened -> no air quality suggestion
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 6.0,
          units: [
            makeUnit({ key: "slave_2", name: "Living", co2_extract_air: 1100 }),
            makeUnit({ key: "slave_3", name: "Bedroom", humidity_extract_air: 70 }),
          ],
        }),
      ),
    ).toEqual([]);

    // Local favorites storage & helpers
    expect(localFavoritesStorageKey("entry_a")).toBe("meltem_cross_vent_favorites_v1:entry_a");
    expect(localFavoritesStorageKey("  ")).toBe("meltem_cross_vent_favorites_v1:default");

    const map = new Map<string, string>();
    const memStorage: CrossVentStorageLike = {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => {
        map.set(k, v);
      },
    };
    const throwingStorage: CrossVentStorageLike = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("quota");
      },
    };

    expect(loadLocalFavorites("entry_a", null)).toEqual([]);
    expect(saveLocalFavorites("entry_a", [], null)).toBe(false);
    expect(loadLocalFavorites("entry_a", throwingStorage)).toEqual([]);
    expect(saveLocalFavorites("entry_a", [], throwingStorage)).toBe(false);

    // Corrupt JSON & malformed records
    map.set(localFavoritesStorageKey("entry_a"), "{not-json");
    expect(loadLocalFavorites("entry_a", memStorage)).toEqual([]);
    expect(sanitizeLocalFavorites("not-array")).toEqual([]);
    expect(
      sanitizeLocalFavorites([
        null,
        { id: "", name: "No ID", supply_units: ["a"], extract_units: ["b"] },
        { id: "1", name: "  ", supply_units: ["a"], extract_units: ["b"] },
        { id: "1", name: "Empty side", supply_units: [], extract_units: ["b"] },
        {
          id: "ok1",
          name: "  Night  ",
          supply_units: ["slave_2"],
          extract_units: ["slave_3"],
          airflow: 150,
          balance_airflow: false,
        },
        {
          id: "ok1",
          name: "Duplicate ID",
          supply_units: ["slave_2"],
          extract_units: ["slave_3"],
        },
      ]),
    ).toEqual([
      {
        id: "ok1",
        name: "Night",
        supply_units: ["slave_2"],
        extract_units: ["slave_3"],
        airflow: 100,
        balance_airflow: false,
      },
    ]);

    const units = makePayload().units;
    expect(buildDefaultFavoriteName(units, { slave_2: "supply" })).toBe("");
    expect(
      buildDefaultFavoriteName(units, {
        slave_2: "supply",
        slave_3: "supply",
        slave_4: "extract",
      }),
    ).toBe("Living Room +1 → Bath");
    expect(
      buildDefaultFavoriteName(
        [
          makeUnit({ key: "a", name: "Very Long Living Room Name North Wing" }),
          makeUnit({ key: "b", name: "Very Long Bathroom Name South Wing" }),
        ],
        { a: "supply", b: "extract" },
      ).length,
    ).toBeLessThanOrEqual(MAX_FAVORITE_NAME_LENGTH);

    // createLocalFavorite validation, unique IDs, max cap, removeLocalFavorite, and entry_id isolation
    expect(
      createLocalFavorite("   ", units, { slave_2: "supply", slave_3: "extract" }, 35, true, []),
    ).toBeNull();
    expect(createLocalFavorite("Bad", units, { slave_2: "supply" }, 35, true, [])).toBeNull();

    let list: CrossVentLocalFavorite[] = [];
    for (let i = 1; i <= MAX_LOCAL_FAVORITES; i += 1) {
      const created = createLocalFavorite(
        `Fav ${i}`,
        units,
        { slave_2: "supply", slave_4: "extract" },
        25 + i * 5,
        i % 2 === 0,
        list,
      );
      expect(created).not.toBeNull();
      list = created?.next ?? list;
    }
    expect(list).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(
      createLocalFavorite(
        "Overflow",
        units,
        { slave_2: "supply", slave_4: "extract" },
        35,
        true,
        list,
      ),
    ).toBeNull();

    expect(saveLocalFavorites("entry_a", list, memStorage)).toBe(true);
    expect(loadLocalFavorites("entry_a", memStorage)).toEqual(list);
    expect(loadLocalFavorites("entry_b", memStorage)).toEqual([]);
    const trimmed = removeLocalFavorite(list, list[0].id);
    expect(trimmed).toHaveLength(MAX_LOCAL_FAVORITES - 1);
  });

  it("renders suggestions (draft-only) and supports saving, applying, persisting, and deleting local favorites alongside YAML presets", async () => {
    const summerAqPayload = makePayload({
      entry_id: "house_alpha",
      outdoor_air_temperature: 17.2,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living Room",
          max_airflow: 100,
          extract_air_temperature: 25.4,
          humidity_extract_air: 48,
          co2_extract_air: 650,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          max_airflow: 97,
          extract_air_temperature: 22.6,
          humidity_extract_air: 50,
          co2_extract_air: 1140,
        }),
        makeUnit({
          key: "slave_4",
          name: "Bath",
          max_airflow: 97,
          extract_air_temperature: 22.8,
          humidity_extract_air: 71,
          co2_extract_air: 620,
        }),
        makeUnit({
          key: "slave_5",
          name: "Cellar",
          max_airflow: 97,
          frost_protection_active: true,
          extract_air_temperature: 26.5,
          co2_extract_air: 1400,
        }),
      ],
    });

    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({
      show_header: true,
      default_airflow: 70,
      presets: [
        {
          name: "YAML Night",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 35,
          balance_airflow: true,
        },
      ],
    });
    const callService = vi.fn(async () => {});
    const { hass, push } = makeSubHass(summerAqPayload, callService);
    card.hass = hass;
    document.body.appendChild(card);

    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-suggestion-btn").length).toBe(2);
    });
    await card.updateComplete;

    // Clicking summer cooling suggestion fills draft roles, clamps overloaded 70 -> 48 m³/h, leaves frost unit neutral, sends 0 commands!
    const coolingBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      '[data-suggestion-kind="summer_cooling"]',
    );
    expect(coolingBtn?.textContent).toContain("Cool warmest rooms");
    expect(coolingBtn?.textContent).toContain("25.4\u00a0°C vs. 17.2\u00a0°C");
    coolingBtn?.click();
    await card.updateComplete;

    expect(callService).not.toHaveBeenCalled();
    expect(coolingBtn?.getAttribute("aria-pressed")).toBe("true");
    expect(
      card.shadowRoot
        ?.querySelector('[data-unit-key="slave_2"] .role-extract')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      card.shadowRoot
        ?.querySelector('[data-unit-key="slave_3"] .role-supply')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      card.shadowRoot
        ?.querySelector('[data-unit-key="slave_5"] .role-neutral')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    // 2 supply (97, 97) vs 1 extract (100) -> maxFeasibleAirflow is 50; initial 70 clamped cleanly to 50
    expect(card.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("50 m³/h");

    // Air quality suggestion also works and sends 0 commands
    const aqBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
      '[data-suggestion-kind="air_quality"]',
    );
    expect(aqBtn?.textContent).toContain("1140 ppm");
    expect(aqBtn?.textContent).toContain("71%");
    aqBtn?.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(aqBtn?.getAttribute("aria-pressed")).toBe("true");

    // Open Save favorite inline bar, test Escape cancel, reopen, save with Enter
    const saveTrigger = card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger");
    expect(saveTrigger).not.toBeNull();
    saveTrigger?.click();
    await card.updateComplete;
    const saveBar = card.shadowRoot?.querySelector<HTMLElement>(".mv-cv-save-bar");
    expect(saveBar).not.toBeNull();
    const saveInput = card.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
    expect(saveInput?.value).toBe("Living Room → Bedroom +1");

    saveBar?.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();

    saveTrigger?.click();
    await card.updateComplete;
    const inputAgain = card.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
    if (inputAgain) {
      inputAgain.value = "Evening purge";
      inputAgain.dispatchEvent(new InputEvent("input", { bubbles: true }));
      await card.updateComplete;
      inputAgain.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    }
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-presets .mv-cv-section-label")?.textContent).toBe(
      "Presets & favorites",
    );
    // YAML preset stays read-only first; local favorite pill appears right after with sibling apply + delete buttons
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-preset-btn")).toHaveLength(1);
    const favPills = card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill");
    expect(favPills).toHaveLength(1);
    expect(favPills?.[0]?.querySelector(".mv-cv-fav-apply")?.textContent).toContain(
      "Evening purge",
    );
    expect(favPills?.[0]?.querySelector(".mv-cv-fav-apply")?.getAttribute("aria-pressed")).toBe(
      "true",
    );

    // Mount a second card with same entry_id (and NO YAML presets) -> loads persisted favorite from localStorage
    const card2 = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card2.setConfig({});
    const sub2 = makeSubHass(summerAqPayload);
    card2.hass = sub2.hass;
    document.body.appendChild(card2);
    await vi.waitFor(() => {
      expect(card2.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    });
    expect(
      card2.shadowRoot?.querySelector(".mv-cv-presets .mv-cv-section-label")?.textContent,
    ).toBe("Saved favorites");

    // Apply persisted favorite on card2 -> sets exact roles & airflow
    card2.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-apply")?.click();
    await card2.updateComplete;
    expect(
      card2.shadowRoot
        ?.querySelector('[data-unit-key="slave_2"] .role-supply')
        ?.getAttribute("aria-pressed"),
    ).toBe("true");
    expect(card2.shadowRoot?.querySelector(".mv-cv-slider-val")?.textContent).toContain("50 m³/h");

    // Different entry_id sees isolated (empty) favorites
    push({ ...summerAqPayload, entry_id: "house_beta" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(0);
    push(summerAqPayload);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

    // Delete favorite removes it cleanly from DOM & localStorage while keeping YAML preset untouched
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-delete")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(0);
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-preset-btn")).toHaveLength(1);
    expect(loadLocalFavorites("house_alpha")).toEqual([]);

    // Fill up to MAX_LOCAL_FAVORITES (5) -> displays max limit label instead of save button
    for (let i = 1; i <= MAX_LOCAL_FAVORITES; i += 1) {
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      const inp = card.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
      if (inp) {
        inp.value = `Scene ${i}`;
        inp.dispatchEvent(new InputEvent("input", { bubbles: true }));
      }
      await card.updateComplete;
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")?.click();
      await card.updateComplete;
    }
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(card.shadowRoot?.querySelector(".mv-cv-save-trigger")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-save-limit")?.textContent).toContain("Max 5");

    // Storage write error on delete shows honest error toast and preserves existing list
    const setItemSpy = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    try {
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-delete")?.click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
        MAX_LOCAL_FAVORITES,
      );
    } finally {
      setItemSpy.mockRestore();
    }

    // Delete one, then simulate storage write error on save
    card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-delete")?.click();
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
      MAX_LOCAL_FAVORITES - 1,
    );
    const saveErrSpy = vi.spyOn(window.localStorage, "setItem").mockImplementation(() => {
      throw new Error("QuotaExceededError");
    });
    try {
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")?.click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
        MAX_LOCAL_FAVORITES - 1,
      );
    } finally {
      saveErrSpy.mockRestore();
    }

    card.remove();
    card2.remove();
  });

  it("guards summer cooling physics, non-finite/offline telemetry, duplicate favorite names, missing units, cross-tab sync, and live suggestion highlight", async () => {
    // M6: Refuses to warm a cooler supply room (21.5 °C bedroom with 25 °C outdoor & 27 °C living).
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 25.0,
          units: [
            makeUnit({
              key: "slave_2",
              name: "Living",
              extract_air_temperature: 27.0,
              co2_extract_air: 550,
              humidity_extract_air: 45,
            }),
            makeUnit({
              key: "slave_3",
              name: "Bedroom",
              extract_air_temperature: 21.5,
              co2_extract_air: 550,
              humidity_extract_air: 45,
            }),
          ],
        }),
      ),
    ).toEqual([]);

    // M6: Excludes chilly cellar (< outdoor) while still cooling hallway (23 °C) -> living (27 °C) at 21 °C outdoor.
    const partialCooling = computeSmartCrossVentSuggestions(
      makePayload({
        outdoor_air_temperature: 21.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            extract_air_temperature: 27.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_3",
            name: "Hallway",
            extract_air_temperature: 23.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_4",
            name: "Cellar",
            extract_air_temperature: 19.5,
            co2_extract_air: 550,
            humidity_extract_air: 45,
          }),
        ],
      }),
    );
    expect(partialCooling).toEqual([
      {
        kind: "summer_cooling",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        warmestTemp: 27.0,
        outdoorTemp: 21.0,
      },
    ]);

    // Minor #2: gateway_connected === false and NaN/Infinity telemetry return no invalid suggestions.
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          gateway_connected: false,
          outdoor_air_temperature: 17.0,
          units: [
            makeUnit({ key: "slave_2", name: "Living", extract_air_temperature: 26.0 }),
            makeUnit({ key: "slave_3", name: "Bedroom", extract_air_temperature: 22.0 }),
          ],
        }),
      ),
    ).toEqual([]);
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: Number.NaN,
          units: [
            makeUnit({
              key: "slave_2",
              name: "Living",
              extract_air_temperature: Number.POSITIVE_INFINITY,
              co2_extract_air: Number.NaN,
              humidity_extract_air: Number.POSITIVE_INFINITY,
            }),
            makeUnit({
              key: "slave_3",
              name: "Bedroom",
              extract_air_temperature: 22.0,
              co2_extract_air: 500,
              humidity_extract_air: 45,
            }),
          ],
        }),
      ),
    ).toEqual([]);

    // Minor #3: Duplicate favorite names are disambiguated case-insensitively and missing unit refs are counted.
    const baseUnits = makePayload().units;
    const firstFav = createLocalFavorite(
      "Summer Night",
      baseUnits,
      { slave_2: "supply", slave_4: "extract" },
      40,
      true,
      [],
    );
    expect(firstFav?.favorite.name).toBe("Summer Night");
    const dupFav = createLocalFavorite(
      "summer night",
      baseUnits,
      { slave_2: "supply", slave_4: "extract" },
      40,
      true,
      firstFav?.next ?? [],
    );
    expect(dupFav?.favorite.name).toBe("summer night (2)");
    expect(
      buildDefaultFavoriteName(baseUnits, { slave_2: "supply", slave_4: "extract" }, [
        {
          id: "f_default",
          name: "Living Room → Bath",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 35,
          balance_airflow: true,
        },
      ]),
    ).toBe("Living Room → Bath (2)");
    expect(
      countMissingUnitRefs(baseUnits, {
        supply_units: ["slave_2", "slave_deleted"],
        extract_units: ["slave_99"],
      }),
    ).toBe(2);
    expect(
      rolesMatchSuggestion(
        baseUnits,
        { slave_2: "extract", slave_3: "supply", slave_4: "neutral" },
        partialCooling[0],
      ),
    ).toBe(true);

    // DOM checks: cross-tab storage sync, read-before-write, missing-unit toast, live suggestion highlight, disconnect cleanup.
    window.localStorage.clear();
    const toasts: string[] = [];
    const onToast = (ev: Event) => {
      toasts.push((ev as CustomEvent<{ message: string }>).detail.message);
    };
    window.addEventListener("hass-notification", onToast);

    const payload = makePayload({
      entry_id: "sync_house",
      outdoor_air_temperature: 17.0,
      units: [
        makeUnit({
          key: "slave_2",
          name: "Living",
          extract_air_temperature: 26.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
        makeUnit({
          key: "slave_3",
          name: "Bedroom",
          extract_air_temperature: 22.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
        makeUnit({
          key: "slave_4",
          name: "Bath",
          extract_air_temperature: 23.0,
          co2_extract_air: 550,
          humidity_extract_air: 45,
        }),
      ],
    });
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({ show_header: true, default_airflow: 40 });
    const { hass, push } = makeSubHass(payload);
    card.hass = hass;
    document.body.appendChild(card);

    try {
      await vi.waitFor(() => {
        expect(
          card.shadowRoot?.querySelector('[data-suggestion-kind="summer_cooling"]'),
        ).not.toBeNull();
      });

      // Click summer cooling suggestion -> highlighted; telemetry shift flips rooms -> highlight clears automatically!
      const coolingBtn = card.shadowRoot?.querySelector<HTMLButtonElement>(
        '[data-suggestion-kind="summer_cooling"]',
      );
      coolingBtn?.click();
      await card.updateComplete;
      expect(coolingBtn?.getAttribute("aria-pressed")).toBe("true");

      push({
        ...payload,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            extract_air_temperature: 22.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 26.5,
            co2_extract_air: 550,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_4",
            name: "Bath",
            extract_air_temperature: 23.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
          }),
        ],
      });
      await card.updateComplete;
      expect(
        card.shadowRoot
          ?.querySelector('[data-suggestion-kind="summer_cooling"]')
          ?.getAttribute("aria-pressed"),
      ).toBe("false");

      // Re-click suggestion, then setConfig changing default_airflow clears active suggestion highlight.
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-suggestion-kind="summer_cooling"]')
        ?.click();
      await card.updateComplete;
      expect(
        card.shadowRoot
          ?.querySelector('[data-suggestion-kind="summer_cooling"]')
          ?.getAttribute("aria-pressed"),
      ).toBe("true");
      card.setConfig({ show_header: true, default_airflow: 50 });
      await card.updateComplete;
      expect(
        card.shadowRoot
          ?.querySelector('[data-suggestion-kind="summer_cooling"]')
          ?.getAttribute("aria-pressed"),
      ).toBe("false");

      // Another tab writes a favorite directly to localStorage; storage event syncs it without reload.
      const otherTabFav: CrossVentLocalFavorite = {
        id: "fav_other_tab",
        name: "Other tab scene",
        supply_units: ["slave_2", "slave_removed"],
        extract_units: ["slave_3"],
        airflow: 35,
        balance_airflow: true,
      };
      saveLocalFavorites("sync_house", [otherTabFav]);
      window.dispatchEvent(
        new StorageEvent("storage", {
          key: localFavoritesStorageKey("sync_house"),
        }),
      );
      await card.updateComplete;
      expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

      // Applying favorite with removed unit key surfaces warning toast.
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-apply")?.click();
      await card.updateComplete;
      expect(toasts.some((m) => m.includes("Other tab scene") && m.includes("1"))).toBe(true);

      // Read-before-write: another tab appends a 2nd favorite silently before this tab saves -> both preserved!
      const silentTabFav: CrossVentLocalFavorite = {
        id: "fav_silent",
        name: "Silent tab",
        supply_units: ["slave_2"],
        extract_units: ["slave_4"],
        airflow: 45,
        balance_airflow: true,
      };
      saveLocalFavorites("sync_house", [otherTabFav, silentTabFav]);
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      const inp = card.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
      if (inp) {
        inp.value = "My tab";
        inp.dispatchEvent(new InputEvent("input", { bubbles: true }));
      }
      await card.updateComplete;
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")?.click();
      await card.updateComplete;
      expect(loadLocalFavorites("sync_house").map((f) => f.name)).toEqual([
        "Other tab scene",
        "Silent tab",
        "My tab",
      ]);

      // Disconnect resets open save bar cleanly.
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
      card.remove();
      document.body.appendChild(card);
      await card.updateComplete;
      expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
    } finally {
      window.removeEventListener("hass-notification", onToast);
      window.localStorage.clear();
      card.remove();
    }
  });

  it("M15 & M16: couples preview arrow with extract group, mounts persistent error live region, and restores focus across save/delete/error flows", async () => {
    window.localStorage.clear();
    const callService = vi.fn(async () => {
      throw new Error("Command failed");
    });
    const payload = makePayload({ entry_id: "focus_house" });
    const card = document.createElement("mv-test-cross-vent-card") as MeltemCrossVentilationCard;
    card.setConfig({ show_header: true });
    const { hass } = makeSubHass(payload, callService);
    card.hass = hass;
    document.body.appendChild(card);

    try {
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-cv-unit-row")).not.toBeNull();
      });

      // Persistent error alert live region is mounted with .is-empty initially.
      const errorLive = card.shadowRoot?.querySelector('.mv-cv-live-region[role="alert"]');
      expect(errorLive).not.toBeNull();
      expect(errorLive?.classList.contains("is-empty")).toBe(true);

      // Assign supply + extract -> M16 preview arrow sits inside .mv-cv-extract-flow alongside extract group.
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-unit-key="slave_2"] .role-supply')
        ?.click();
      card.shadowRoot
        ?.querySelector<HTMLButtonElement>('[data-unit-key="slave_3"] .role-extract')
        ?.click();
      await card.updateComplete;

      const extractFlow = card.shadowRoot?.querySelector(".mv-cv-extract-flow");
      expect(extractFlow?.querySelector(".mv-cv-preview-arrow")).not.toBeNull();
      expect(extractFlow?.querySelector('.mv-cv-flow-group[aria-label="Extract"]')).not.toBeNull();

      // Cancel Save favorite -> focus returns to .mv-cv-save-trigger.
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
      await card.updateComplete;
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-cancel")?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
      });

      // Confirm two favorites -> focus returns cleanly after save.
      for (const name of ["Fav One", "Fav Two"]) {
        card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-trigger")?.click();
        await card.updateComplete;
        const inp = card.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
        if (inp) {
          inp.value = name;
          inp.dispatchEvent(new InputEvent("input", { bubbles: true }));
        }
        await card.updateComplete;
        card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-save-confirm")?.click();
        await vi.waitFor(() => {
          expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(
            true,
          );
        });
      }

      // Delete first favorite -> focus moves to remaining adjacent favorite button.
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-delete")?.click();
      await vi.waitFor(() => {
        const active = card.shadowRoot?.activeElement;
        expect(active?.classList.contains("mv-cv-fav-apply")).toBe(true);
        expect(active?.textContent).toContain("Fav Two");
      });

      // Delete last favorite -> focus falls back to .mv-cv-save-trigger.
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-fav-delete")?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
      });

      // Trigger action error, then close -> persistent region returns to .is-empty and focus returns to enabled action button.
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-cv-start-btn")?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
      });
      expect(errorLive?.classList.contains("is-empty")).toBe(false);
      card.shadowRoot?.querySelector<HTMLButtonElement>(".mv-error-box .mv-retry-btn")?.click();
      await vi.waitFor(() => {
        expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
        expect(errorLive?.classList.contains("is-empty")).toBe(true);
        const active = card.shadowRoot?.activeElement as HTMLButtonElement | null;
        expect(active).not.toBeNull();
        expect(active?.disabled).toBe(false);
      });
    } finally {
      window.localStorage.clear();
      card.remove();
    }
  });
});
