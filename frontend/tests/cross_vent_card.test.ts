import type { ReactiveController } from "lit";
import { describe, expect, it, vi } from "vitest";

import { MeltemCrossVentilationCard } from "../src/cards/cross_vent/cross-vent-card.ts";
import {
  CrossVentFavoritesController,
  type CrossVentFavoritesHost,
} from "../src/cards/cross_vent/cross-vent-favorites.ts";
import {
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
import type { MeltemAirflowSlider } from "../src/components/airflow_slider.ts";
import type { MeltemTooltip } from "../src/components/tooltip.ts";
import { COMMON_UI_I18N } from "../src/generated/i18n/common.ts";
import { CROSS_VENT_CARD_I18N } from "../src/generated/i18n/cross_vent.ts";
import type { CrossVentilationPayload } from "../src/generated/ws_types.ts";
import { defineElementOnce } from "../src/registry.ts";
import {
  makeActiveCrossVentilation,
  makeCrossVentPayload as makePayload,
  makeCrossVentUnit as makeUnit,
} from "./helpers/fixtures.ts";
import {
  captureEvents,
  createDeferred,
  type MockHomeAssistant,
  type MountedCardWithHass,
  makeMockHass,
  makeSubHass,
  mockCallService,
  mockCallWS,
  mountCard,
  type SubHassHandle,
  type SubHassOptions,
  settle,
} from "./helpers/hass.ts";

defineElementOnce("mv-test-cross-vent-card", MeltemCrossVentilationCard);

type MountedCrossVentCard = MountedCardWithHass<MeltemCrossVentilationCard>;

function queryRequired<T extends Element = HTMLElement>(
  host: { shadowRoot: ShadowRoot | null },
  selector: string,
): T {
  const el = host.shadowRoot?.querySelector<T>(selector);
  if (!el) {
    throw new Error(`Expected element matching "${selector}" in shadowRoot`);
  }
  return el;
}

function clickButton(host: { shadowRoot: ShadowRoot | null }, selector: string): HTMLButtonElement {
  const btn = queryRequired<HTMLButtonElement>(host, selector);
  btn.click();
  return btn;
}

async function setUnitRole(
  card: MeltemCrossVentilationCard,
  unitKey: string,
  role: CrossVentRole,
): Promise<void> {
  clickButton(card, `[data-unit-key="${unitKey}"] .role-${role}`);
  await card.updateComplete;
}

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

async function typeSaveName(
  card: MeltemCrossVentilationCard,
  value: string,
): Promise<HTMLInputElement> {
  const input = queryRequired<HTMLInputElement>(card, ".mv-cv-save-input");
  input.value = value;
  input.dispatchEvent(new InputEvent("input", { bubbles: true }));
  await card.updateComplete;
  return input;
}

async function saveFavoriteViaUi(card: MeltemCrossVentilationCard, name: string): Promise<void> {
  clickButton(card, ".mv-cv-save-trigger");
  await card.updateComplete;
  await typeSaveName(card, name);
  clickButton(card, ".mv-cv-save-confirm");
  await card.updateComplete;
}

async function mountSubCrossVentCard(
  payload: CrossVentilationPayload,
  config: CrossVentCardConfig = { show_header: true },
  options: SubHassOptions = {},
  waitSelector = ".mv-cv-unit-row",
): Promise<SubHassHandle<CrossVentilationPayload> & { card: MountedCrossVentCard }> {
  const sub = makeSubHass(payload, options);
  const card = mountCard<MeltemCrossVentilationCard>("mv-test-cross-vent-card", config, sub.hass);
  await vi.waitFor(() => {
    expect(card.shadowRoot?.querySelector(waitSelector)).not.toBeNull();
  });
  await card.updateComplete;
  return { card, ...sub };
}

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

function makeSeedFavorites(count: number, prefix = "Fav"): CrossVentLocalFavorite[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `fav_${idx + 1}`,
    name: `${prefix} ${idx + 1}`,
    supply_units: ["slave_2"],
    extract_units: ["slave_3"],
    airflow: 35,
    balance_airflow: true,
  }));
}

function withLocalStorageDescriptor(
  target: typeof globalThis | Window,
  descriptor: PropertyDescriptor,
  fn: () => void,
): void {
  const origDesc = Object.getOwnPropertyDescriptor(target, "localStorage");
  try {
    Object.defineProperty(target, "localStorage", { configurable: true, ...descriptor });
    fn();
  } finally {
    if (origDesc) {
      Object.defineProperty(target, "localStorage", origDesc);
    }
  }
}

describe("cross-vent-logic parity with Python services._distribute_airflow", () => {
  it("matches Python _distribute_airflow across symmetric, asymmetric, tie-breaking, and non-finite inputs", () => {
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
    // Non-finite and negative inputs stay safe.
    expect(distributeAirflow(Number.NaN, [97, 100])).toEqual([0, 0]);
    expect(distributeAirflow(Number.POSITIVE_INFINITY, [97, 100])).toEqual([0, 0]);
    expect(distributeAirflow(-20, [97, 100])).toEqual([0, 0]);
    expect(distributeAirflow(5, [Number.NaN, 100])).toEqual([2, 3]);
  });

  it("computes exact max feasible airflow for balanced, unbalanced, and non-finite inputs", () => {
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
    // Non-finite, fractional, and negative capacities stay safe.
    expect(computeMaxFeasibleAirflow([Number.POSITIVE_INFINITY], [100], true)).toBe(0);
    expect(computeMaxFeasibleAirflow([Number.NaN, 100], [100], false)).toBe(0);
    expect(computeMaxFeasibleAirflow([97.9], [100], false)).toBe(97);
    expect(computeMaxFeasibleAirflow([-5], [100], true)).toBe(0);
  });

  it("normalizes YAML configs, deduplicates refs, and guards malformed presets and references", () => {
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
        {
          name: "Extract only",
          extract_units: ["slave_4", " slave_4 "],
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
        {
          name: "Extract only",
          extract_units: ["slave_4"],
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
    expect(rolesFromPreset(payload.units, { name: "Empty" })).toEqual({
      slave_2: "neutral",
      slave_3: "neutral",
      slave_4: "neutral",
    });

    expect(
      countMissingUnitRefs(payload.units, {
        supply_units: ["slave_2", "slave_deleted"],
        extract_units: ["slave_99"],
      }),
    ).toBe(2);
    expect(
      countMissingUnitRefs(payload.units, {
        supply_units: ["ghost_a", "ghost_a"],
        extract_units: ["ghost_a"],
      }),
    ).toBe(1);
    expect(countMissingUnitRefs(payload.units, {})).toBe(0);
  });

  it("derives active drafts and single-sided fallbacks while ignoring non-finite or null flows", () => {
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
    expect(
      rolesFromActiveCrossVent([
        makeUnit({ key: "a", name: "A", supply_air_flow: null, extract_air_flow: 30 }),
        makeUnit({
          key: "b",
          name: "B",
          supply_air_flow: Number.POSITIVE_INFINITY,
          extract_air_flow: 0,
        }),
      ]),
    ).toEqual({ a: "neutral", b: "neutral" });
    expect(swapRoles({ slave_2: "supply", slave_3: "neutral", slave_4: "extract" })).toEqual({
      slave_2: "extract",
      slave_3: "neutral",
      slave_4: "supply",
    });

    // Balanced 2:1 active draft preserves airflow = 30, balance = true
    expect(
      draftFromActiveCrossVent(
        activeUnits,
        makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living", "Bedroom"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      ),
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
      draftFromActiveCrossVent(
        unbalUnits,
        makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living", "Bedroom"],
          extract_units: ["Bath"],
        }),
      ),
    ).toEqual({
      roles: { slave_2: "supply", slave_3: "supply", slave_4: "extract" },
      airflow: 30,
      balanceAirflow: false,
    });

    // Single-sided supply and extract fallbacks + zero-active-unit fallback
    expect(
      draftFromActiveCrossVent(
        [makeUnit({ key: "slave_2", name: "Living", supply_air_flow: 45, extract_air_flow: 0 })],
        makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          supply_flow: 45,
        }),
      ).airflow,
    ).toBe(45);

    expect(
      draftFromActiveCrossVent(
        [makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 52 })],
        makeActiveCrossVentilation({
          active: true,
          extract_units: ["Bath"],
          supply_flow: Number.NaN,
          extract_flow: Number.POSITIVE_INFINITY,
        }),
      ),
    ).toEqual({ roles: { slave_4: "extract" }, airflow: 52, balanceAirflow: true });

    expect(
      draftFromActiveCrossVent(
        [
          makeUnit({
            key: "slave_2",
            name: "Living",
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
        makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: 60,
          extract_flow: 60,
        }),
      ),
    ).toEqual({ roles: { slave_2: "neutral" }, airflow: 30, balanceAirflow: true });
  });

  it("plans balanced/unbalanced splits, capacity overflow, non-finite inputs, and pre-validation guards", () => {
    const payload = makePayload();
    const [living, bedroom] = payload.units;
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

    // Offline warning alone allows starting with amber card tone
    const offlineOnlyPlan = computeCrossVentPlan(
      [{ ...living, available: false }, bedroom],
      { slave_2: "supply", slave_3: "extract" },
      30,
      true,
    );
    expect(offlineOnlyPlan.canStart).toBe(true);
    expect(computeCrossVentCardTone(payload, offlineOnlyPlan)).toBe("amber");

    // Non-finite airflow, NaN max_airflow, 0-unit list, and whitespace device_id stay safe.
    expect(computeCrossVentPlan([], {}, Number.NaN, true)).toMatchObject({
      totalSupply: 0,
      totalExtract: 0,
      balanced: false,
      maxFeasibleAirflow: 0,
      canStart: false,
    });
    const badUnitsPlan = computeCrossVentPlan(
      [
        makeUnit({ key: "slave_2", name: "Living", max_airflow: Number.NaN, device_id: "   " }),
        makeUnit({ key: "slave_3", name: "Bath", max_airflow: 97 }),
      ],
      { slave_2: "supply", slave_3: "extract" },
      Number.NaN,
      true,
    );
    expect(badUnitsPlan.canStart).toBe(false);
    expect(badUnitsPlan.supplyAssignments[0]?.exceedsMax).toBe(true);
    expect(badUnitsPlan.issues.map((i) => i.kind)).toEqual(["device_missing", "capacity"]);
    expect(badUnitsPlan.issues.find((i) => i.kind === "capacity")?.units).toEqual([
      "Living (1/0\u00a0m³/h)",
    ]);
  });

  it("computes card tones and status pills across ready, idle, active, blocked, offline, and write-issue states", () => {
    const payload = makePayload();
    const [living, bedroom, bath] = payload.units;
    const common = COMMON_UI_I18N.en;
    const presetRoles = rolesFromPreset(payload.units, {
      name: "Night",
      supply_units: ["Living Room", "slave_3"],
      extract_units: ["dev_slave_4"],
    });
    const okPlan = computeCrossVentPlan(payload.units, presetRoles, 30, true);
    const capPlan = computeCrossVentPlan(payload.units, presetRoles, 55, true, "m³/h");
    const singleSideGuarded = computeCrossVentPlan(
      [{ ...living, frost_protection_active: true, device_id: null, available: false }, bedroom],
      { slave_2: "supply" },
      30,
      true,
    );

    expect(computeCrossVentCardTone(payload, okPlan)).toBe("green");
    expect(
      computeCrossVentStatusPill(payload, okPlan, CROSS_VENT_CARD_I18N.en, common),
    ).toMatchObject({ label: "Ready", tone: "ok" });
    expect(computeCrossVentCardTone(payload, capPlan)).toBe("amber");
    expect(computeCrossVentStatusPill(payload, capPlan, CROSS_VENT_CARD_I18N.en, common).tone).toBe(
      "warn",
    );
    expect(computeCrossVentCardTone(payload, singleSideGuarded)).toBe("red");
    expect(
      computeCrossVentStatusPill(payload, singleSideGuarded, CROSS_VENT_CARD_I18N.en, common).tone,
    ).toBe("warn");

    // Idle empty plan -> green card tone (no resting grey stripe) & neutral "Select rooms" pill
    const emptyPlan = computeCrossVentPlan(payload.units, {}, 30, true);
    expect(emptyPlan.canStart).toBe(false);
    expect(computeCrossVentCardTone(payload, emptyPlan)).toBe("green");
    expect(
      computeCrossVentStatusPill(payload, emptyPlan, CROSS_VENT_CARD_I18N.en, common),
    ).toMatchObject({ label: "Select rooms", tone: "neutral" });

    const activeCv = makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living Room"],
      extract_units: ["Bath"],
      supply_flow: 40,
      extract_flow: 40,
    });

    // Gateway offline takes priority over Ready AND Active in both tone and status pill
    const offlineActivePayload = makePayload({
      gateway_connected: false,
      active_cross_ventilation: activeCv,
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
    const activePayload = makePayload({ active_cross_ventilation: activeCv });
    expect(computeCrossVentCardTone(activePayload, emptyPlan)).toBe("blue");
    expect(
      computeCrossVentStatusPill(activePayload, emptyPlan, CROSS_VENT_CARD_I18N.en, common).tone,
    ).toBe("info");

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

  it("computes per-unit write badges and active write-state summaries", () => {
    const common = COMMON_UI_I18N.en;
    const activeCv = makeActiveCrossVentilation({
      active: true,
      supply_units: ["Living Room"],
      extract_units: ["Bath"],
      supply_flow: 40,
      extract_flow: 40,
    });

    expect(
      computeUnitWriteBadge(
        makeUnit({ key: "a", name: "A", write_status: "failed", write_status_detail: "Timeout" }),
        common,
      ),
    ).toMatchObject({ kind: "failed", tone: "error", detail: "Timeout" });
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
    ).toMatchObject({ kind: "mismatch", tone: "warn" });
    expect(
      computeUnitWriteBadge(makeUnit({ key: "a", name: "A", write_status: "unconfirmed" }), common),
    ).toMatchObject({ kind: "unconfirmed", tone: "warn" });
    expect(
      computeUnitWriteBadge(
        makeUnit({ key: "a", name: "A", write_status: "unverifiable" }),
        common,
      ),
    ).toMatchObject({ kind: "unverifiable", tone: "info" });
    expect(
      computeUnitWriteBadge(makeUnit({ key: "a", name: "A", write_status: "pending" }), common),
    ).toMatchObject({ kind: "pending", tone: "info" });
    expect(
      computeUnitWriteBadge(
        makeUnit({ key: "a", name: "A", write_status: null, level_source: "pending" }),
        common,
      ),
    ).toMatchObject({ kind: "pending", tone: "info" });
    expect(
      computeUnitWriteBadge(makeUnit({ key: "a", name: "A", write_status: "confirmed" }), common),
    ).toBeNull();

    // Write-state summary & activePending attribution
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
      activeCv,
    );
    expect(writeSummary.hasPending).toBe(true);
    expect(writeSummary.activePending).toBe(true);
    expect(writeSummary.failedUnits.map((u) => u.key)).toEqual(["slave_4"]);
    expect(writeSummary.warningUnits.map((u) => u.key)).toEqual(["slave_3"]);
    expect(writeSummary.issueUnits.map((u) => u.key)).toEqual(["slave_4", "slave_3"]);

    // Neutral pending unit does not mark activePending, while unnamed unit with live one-sided flow does.
    const activeNoMatch = summarizeCrossVentWriteState(
      [
        makeUnit({
          key: "slave_2",
          name: "Hall",
          write_status: "pending",
          supply_air_flow: 30,
          extract_air_flow: 30,
        }),
      ],
      activeCv,
    );
    expect(activeNoMatch.hasPending).toBe(true);
    expect(activeNoMatch.activePending).toBe(false);

    const activeFlowFallback = summarizeCrossVentWriteState(
      [
        makeUnit({
          key: "slave_2",
          name: "Hall",
          write_status: "pending",
          supply_air_flow: 0,
          extract_air_flow: 40,
        }),
      ],
      activeCv,
    );
    expect(activeFlowFallback.activePending).toBe(true);
  });

  it("computes summer cooling suggestions, winter suppression, and duplicate-split deduplication", () => {
    // < 2 eligible units (frost-locked or offline) -> no suggestions
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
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
        }),
      ),
    ).toEqual([]);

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
    const deduped = computeSmartCrossVentSuggestions(
      makePayload({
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
      }),
    );
    expect(deduped).toHaveLength(1);
    expect(deduped[0].kind).toBe("summer_cooling");
  });

  it("computes air-quality purge suggestions with multi-room peaks, sensor preference, and plain fallbacks", () => {
    // Air quality prefers sensor-verified clean room over plain unit, and falls back to plain unit in 2-unit house
    expect(
      computeSmartCrossVentSuggestions(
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
              profile: "s_f",
              humidity_extract_air: 45,
            }),
            makeUnit({ key: "slave_4", name: "Bath", profile: "s_plain" }),
          ],
        }),
      ),
    ).toEqual([
      {
        kind: "air_quality",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        peakCo2: 1050,
        peakHumidity: undefined,
      },
    ]);

    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 6.0,
          units: [
            makeUnit({ key: "slave_2", name: "Bath", profile: "s_f", humidity_extract_air: 72 }),
            makeUnit({ key: "slave_3", name: "Hall", profile: "s_plain" }),
          ],
        }),
      ),
    ).toEqual([
      {
        kind: "air_quality",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        peakCo2: undefined,
        peakHumidity: 72,
      },
    ]);

    // Multi-burdened rooms report exact peak CO₂ and humidity across all burdened rooms
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 6.0,
          units: [
            makeUnit({
              key: "slave_2",
              name: "Living",
              co2_extract_air: 1100,
              humidity_extract_air: 68,
            }),
            makeUnit({
              key: "slave_3",
              name: "Bedroom",
              co2_extract_air: 1450,
              humidity_extract_air: 74,
            }),
            makeUnit({
              key: "slave_4",
              name: "Office",
              co2_extract_air: 1020,
              humidity_extract_air: 66,
            }),
            makeUnit({
              key: "slave_5",
              name: "Hall",
              co2_extract_air: 520,
              humidity_extract_air: 45,
            }),
          ],
        }),
      ),
    ).toEqual([
      {
        kind: "air_quality",
        supplyKeys: ["slave_5"],
        extractKeys: ["slave_2", "slave_3", "slave_4"],
        peakCo2: 1450,
        peakHumidity: 74,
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
  });

  it("enforces summer cooling thermal physics, IEEE 754 boundaries, offline gateway guards, and non-finite safety", () => {
    // Refuses to warm a cooler supply room (21.5 °C bedroom with 25 °C outdoor & 27 °C living).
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

    // Excludes chilly cellar (< outdoor) while still cooling hallway (23 °C) -> living (27 °C) at 21 °C outdoor.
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
    expect(
      rolesMatchSuggestion(
        makePayload().units,
        { slave_2: "extract", slave_3: "supply", slave_4: "neutral" },
        partialCooling[0],
      ),
    ).toBe(true);

    // IEEE 754 exact boundary (32.3 - 30.8 = 1.4999999999999964, 32.3 - 31.8 = 0.49999999999999645)
    // still qualifies, while 0-capacity and whitespace-device units are excluded.
    const boundarySuggestions = computeSmartCrossVentSuggestions(
      makePayload({
        outdoor_air_temperature: 30.8,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            extract_air_temperature: 32.3,
            co2_extract_air: 500,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 31.8,
            co2_extract_air: 500,
            humidity_extract_air: 45,
          }),
          makeUnit({
            key: "slave_4",
            name: "ZeroCap",
            max_airflow: 0,
            extract_air_temperature: 35.0,
          }),
          makeUnit({
            key: "slave_5",
            name: "BlankDev",
            device_id: "   ",
            extract_air_temperature: 35.0,
          }),
        ],
      }),
    );
    expect(boundarySuggestions).toEqual([
      {
        kind: "summer_cooling",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        warmestTemp: 32.3,
        outdoorTemp: 30.8,
      },
    ]);
    // rolesMatchSuggestion defaults omitted role keys to "neutral".
    expect(
      rolesMatchSuggestion(
        makePayload().units,
        { slave_2: "extract", slave_3: "supply" },
        boundarySuggestions[0],
      ),
    ).toBe(true);

    // Insufficient spread (< 0.5 °C) returns no summer cooling suggestion.
    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 18.0,
          units: [
            makeUnit({
              key: "slave_2",
              name: "Living",
              extract_air_temperature: 25.0,
              co2_extract_air: 500,
              humidity_extract_air: 45,
            }),
            makeUnit({
              key: "slave_3",
              name: "Bedroom",
              extract_air_temperature: 24.7,
              co2_extract_air: 500,
              humidity_extract_air: 45,
            }),
          ],
        }),
      ),
    ).toEqual([]);

    // gateway_connected === false and NaN/Infinity telemetry return no invalid suggestions.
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
  });

  it("sanitizes corrupt local favorite records and enforces entry caps and non-overlapping sides", () => {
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

    const sanitized = sanitizeLocalFavorites([
      { id: 123, name: "Numeric id", supply_units: ["a"], extract_units: ["b"] },
      { id: "bad_name", name: 456, supply_units: ["a"], extract_units: ["b"] },
      { id: "missing_sides", name: "Missing" },
      {
        id: "self_overlap",
        name: "Overlap",
        supply_units: ["slave_2"],
        extract_units: ["SLAVE_2"],
      },
      {
        id: "partial_overlap",
        name: "123456789012345678901234567890123456789  extra",
        supply_units: ["slave_2", "slave_2"],
        extract_units: ["slave_2", "slave_3"],
        airflow: Number.NaN,
        balance_airflow: "yes",
      },
      { id: "f2", name: "F2", supply_units: ["a"], extract_units: ["b"] },
      { id: "f3", name: "F3", supply_units: ["a"], extract_units: ["b"] },
      { id: "f4", name: "F4", supply_units: ["a"], extract_units: ["b"] },
      { id: "f5", name: "F5", supply_units: ["a"], extract_units: ["b"] },
      { id: "f6", name: "F6", supply_units: ["a"], extract_units: ["b"] },
    ]);
    expect(sanitized).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(sanitized[0]).toEqual({
      id: "partial_overlap",
      name: "123456789012345678901234567890123456789",
      supply_units: ["slave_2"],
      extract_units: ["slave_3"],
      airflow: 30,
      balance_airflow: true,
    });
  });

  it("disambiguates favorite names, enforces max cap, and isolates per-entry storage safely", () => {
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

    // Corrupt JSON returns [] cleanly.
    map.set(localFavoritesStorageKey("entry_a"), "{not-json");
    expect(loadLocalFavorites("entry_a", memStorage)).toEqual([]);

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

    // Case-insensitive disambiguation and multi-suffix skipping + non-finite airflow fallback
    const firstFav = createLocalFavorite(
      "Summer Night",
      units,
      { slave_2: "supply", slave_4: "extract" },
      40,
      true,
      [],
    );
    expect(firstFav?.favorite.name).toBe("Summer Night");
    const dupFav = createLocalFavorite(
      "summer night",
      units,
      { slave_2: "supply", slave_4: "extract" },
      40,
      true,
      firstFav?.next ?? [],
    );
    expect(dupFav?.favorite.name).toBe("summer night (2)");
    expect(
      buildDefaultFavoriteName(units, { slave_2: "supply", slave_4: "extract" }, [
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

    const existingNumbered: CrossVentLocalFavorite[] = [
      { ...makeSeedFavorites(1, "Night")[0], id: "1", name: "Night", airflow: 30 },
      { ...makeSeedFavorites(1, "Night")[0], id: "2", name: "Night (2)", airflow: 30 },
    ];
    const thirdFav = createLocalFavorite(
      "Night",
      units,
      { slave_2: "supply", slave_3: "extract" },
      Number.NaN,
      false,
      existingNumbered,
    );
    expect(thirdFav?.favorite.name).toBe("Night (3)");
    expect(thirdFav?.favorite.airflow).toBe(30);

    // Validation, max cap, removeLocalFavorite, and entry_id isolation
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
    expect(removeLocalFavorite(list, list[0].id)).toHaveLength(MAX_LOCAL_FAVORITES - 1);

    // Default browser storage lookup tolerates throwing getter or broken stub globals.
    withLocalStorageDescriptor(
      globalThis,
      {
        get() {
          throw new Error("SecurityError");
        },
      },
      () => {
        expect(loadLocalFavorites("entry_sec")).toEqual([]);
        expect(saveLocalFavorites("entry_sec", [])).toBe(false);
      },
    );
    withLocalStorageDescriptor(globalThis, { value: {} }, () => {
      expect(loadLocalFavorites("entry_stub")).toEqual([]);
      expect(saveLocalFavorites("entry_stub", [])).toBe(false);
    });
  });
});

describe("MeltemCrossVentilationCard DOM & service interactions", () => {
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

    // Persistent status live regions exist even when idle/empty
    expect(
      card.shadowRoot?.querySelector(".mv-cv-live-region.is-empty[role='status']"),
    ).not.toBeNull();
    expect(
      card.shadowRoot?.querySelector(".mv-alert-stack.is-empty[role='status']"),
    ).not.toBeNull();
    expect(queryRequired(card, "ha-card").className).toContain("tone-green");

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

    // Apply preset that overloads Bath (2 * 60 = 120 > 97) -> capacity warning, aria-invalid on slider & quick-fix button
    overloadPresetBtn.click();
    await card.updateComplete;
    expect(overloadPresetBtn.getAttribute("aria-pressed")).toBe("true");
    const startBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn");
    expect(startBtn.disabled).toBe(true);
    expect(card.shadowRoot?.textContent).toContain("48 m³/h");

    const slider = sliderEl(card);
    expect(slider.invalid).toBe(true);
    expect(slider.description).toContain("48");

    // Screen-reader text on overloaded preview pill & live flow
    expect(queryRequired(card, ".mv-cv-flow-pill.is-overloaded .mv-sr-only").textContent).toContain(
      "exceeds max 97",
    );
    expect(queryRequired(card, ".mv-cv-ctx-item .mv-sr-only").textContent).toContain(
      "Supply 35 m³/h, Extract 35 m³/h",
    );

    // Click "Use 48 m³/h" to fix capacity overflow and re-enable Start
    clickButton(card, ".mv-cv-issue-action");
    await card.updateComplete;
    expect(startBtn.disabled).toBe(false);
    expect(slider.invalid).toBe(false);

    // Toggle auto-balance off, then apply a partial YAML preset omitting airflow & balance_airflow -> both preserved
    const balanceBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-balance-btn");
    expect(balanceBtn.getAttribute("role")).toBe("switch");
    balanceBtn.click();
    await card.updateComplete;
    expect(balanceBtn.getAttribute("aria-checked")).toBe("false");

    presetButtons?.[1]?.click();
    await card.updateComplete;
    expect(presetButtons?.[1]?.getAttribute("aria-pressed")).toBe("true");
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("48\u00a0m³/h");
    expect(balanceBtn.getAttribute("aria-checked")).toBe("false");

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
    expect(queryRequired(card, ".mv-cv-resume-btn").textContent).toContain("25 m³/h");

    // Balanced return clamps to max_common_airflow (25 < 35)
    clickButton(card, ".mv-cv-resume-btn");
    await vi.waitFor(() => {
      expect(callService).toHaveBeenCalledWith(
        "meltem_ventilation",
        "set_airflow",
        { supply_airflow: 25, extract_airflow: 25 },
        { device_id: "dev_gateway" },
      );
    });
    await settle(card);

    // Warning-only write issue (mismatch without detail) renders warning severity without empty "()"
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

    // Frost protection disables unit's supply/extract buttons & blocks start;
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
    expect(startBtn.disabled).toBe(true);
    expect(
      card.shadowRoot?.querySelector('[data-write-kind="mismatch"] mv-tooltip'),
    ).not.toBeNull();
    expect(card.shadowRoot?.querySelector('[data-write-kind="failed"]')).not.toBeNull();
    const failAlert = queryRequired(card, ".mv-cv-write-alert");
    expect(failAlert.className).toContain("sev-error");
    expect(failAlert.textContent).toContain("Modbus timeout");

    // Clearing frost unit back to Neutral and assigning Bath supply + Living extract -> re-enables Start
    await setUnitRole(card, "slave_2", "neutral");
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
    await setUnitRole(card, "slave_3", "neutral");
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

    // Resume error path & close button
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
    const callWS = mockCallWS(async () => makePayload({ gateway_connected: false }));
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
    callWS.mockResolvedValue(makePayload({ gateway_connected: true }));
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
    // Non-subscribed mode triggers callWS refresh after resume
    expect(callWS.mock.calls.length).toBeGreaterThan(callsBeforeResume);

    // Fix capacity and verify Start busy + unmount mid-flight safety
    quickFix.click();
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

    // User edits slider -> subsequent WS push must NOT clobber user's edited draft
    await dispatchSliderEvent(card, "airflow-commit", 65);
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

    // Initial default_airflow: 100 clamps cleanly to 97 on all-M-WRG-S house
    const slider = sliderEl(card);
    expect(slider.max).toBe(97);
    expect(slider.value).toBe(97);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("97\u00a0m³/h");
    expect(queryRequired<HTMLButtonElement>(card, ".mv-cv-resume-btn").disabled).toBe(true);

    // Preset with airflow 100 keeps slider, readout, and softMax=97 completely in sync
    clickButton(card, ".mv-cv-preset-btn");
    await card.updateComplete;
    expect(slider.max).toBe(100);
    expect(slider.value).toBe(100);
    expect(slider.softMax).toBe(97);
    expect(slider.invalid).toBe(true);
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("100\u00a0m³/h");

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

  it("adapts Sensor auto footer prominence across plain-only, mixed, and pure-sensor setups", async () => {
    const plainPayload = makePayload({
      units: [
        makeUnit({ key: "slave_2", name: "Hall", profile: "ii_plain" }),
        makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
      ],
    });
    const { card, push, callService } = await mountSubCrossVentCard(
      plainPayload,
      { show_header: true },
      {},
      ".mv-cv-resume-btn",
    );

    // Plain-only hides Sensor auto button.
    expect(card.shadowRoot?.querySelector(".mv-cv-sensor-btn")).toBeNull();

    // Mixed active setup shows Balanced (primary) + Sensor auto (tonal) and executes sensor + plain balanced sequentially.
    push(makeMixedActiveCrossVent());
    await card.updateComplete;
    const getSensorBtn = () => queryRequired<HTMLButtonElement>(card, ".mv-cv-sensor-btn");
    const getResumeBtn = () => queryRequired<HTMLButtonElement>(card, ".mv-cv-resume-btn");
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
    const { card, push, callService } = await mountSubCrossVentCard(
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
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living Room"],
          extract_units: ["Bath"],
          supply_flow: 40,
          extract_flow: 40,
        }),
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
        units: [
          makeUnit({ key: "slave_2", name: "Living Room", profile: "ii_fc", available: false }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
        ],
      }),
    );
    await card.updateComplete;
    expect(getSensorBtn().disabled).toBe(true);
  });

  it("renders draft-only smart suggestions without issuing service calls and clamps overloaded airflow", async () => {
    const summerAqPayload = makePayload({
      entry_id: "house_suggest",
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
    const { card, callService } = await mountSubCrossVentCard(
      summerAqPayload,
      { show_header: true, default_airflow: 70 },
      {},
      ".mv-cv-suggestion-btn",
    );
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-suggestion-btn")).toHaveLength(2);

    // Clicking summer cooling fills draft roles, clamps 70 -> 50 m³/h, leaves frost unit neutral, sends 0 commands.
    const coolingBtn = queryRequired<HTMLButtonElement>(
      card,
      '[data-suggestion-kind="summer_cooling"]',
    );
    expect(coolingBtn.textContent).toContain("Cool warmest rooms");
    expect(coolingBtn.textContent).toContain("25.4\u00a0°C (outdoor 17.2\u00a0°C)");
    coolingBtn.click();
    await card.updateComplete;

    expect(callService).not.toHaveBeenCalled();
    expect(coolingBtn.getAttribute("aria-pressed")).toBe("true");
    expect(
      queryRequired(card, '[data-unit-key="slave_2"] .role-extract').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      queryRequired(card, '[data-unit-key="slave_3"] .role-supply').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      queryRequired(card, '[data-unit-key="slave_5"] .role-neutral').getAttribute("aria-pressed"),
    ).toBe("true");
    // 2 supply (97, 97) vs 1 extract (100) -> maxFeasibleAirflow is 50; initial 70 clamps to 50.
    expect(queryRequired(card, ".mv-cv-slider-val").textContent).toContain("50\u00a0m³/h");

    // Air quality suggestion also fills draft only and sends 0 commands.
    const aqBtn = queryRequired<HTMLButtonElement>(card, '[data-suggestion-kind="air_quality"]');
    expect(aqBtn.textContent).toContain("1140 ppm");
    expect(aqBtn.textContent).toContain("71%");
    aqBtn.click();
    await card.updateComplete;
    expect(callService).not.toHaveBeenCalled();
    expect(aqBtn.getAttribute("aria-pressed")).toBe("true");
  });

  it("supports saving, applying, persisting, entry-isolating, deleting, capping, and storage-error toasting for local favorites", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const alphaPayload = makePayload({ entry_id: "house_alpha" });
    const { card, push, callService } = await mountSubCrossVentCard(alphaPayload, {
      show_header: true,
      default_airflow: 50,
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

    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");
    await setUnitRole(card, "slave_4", "extract");

    // Open Save favorite inline bar, verify default name, Escape cancel, reopen, save with Enter.
    const saveTrigger = clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    const saveBar = queryRequired(card, ".mv-cv-save-bar");
    expect(queryRequired<HTMLInputElement>(card, ".mv-cv-save-input").value).toBe(
      "Living Room → Bedroom +1",
    );

    saveBar.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }));
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();

    saveTrigger.click();
    await card.updateComplete;
    const saveInput = await typeSaveName(card, "Evening purge");
    saveInput.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    await card.updateComplete;

    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
    expect(queryRequired(card, ".mv-cv-presets .mv-cv-section-label").textContent).toBe(
      "Presets & favorites",
    );
    // YAML preset stays read-only first; local favorite pill appears right after with sibling apply + delete buttons.
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-preset-btn")).toHaveLength(1);
    const favPills = card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill");
    expect(favPills).toHaveLength(1);
    expect(favPills?.[0]?.querySelector(".mv-cv-fav-apply")?.textContent).toContain(
      "Evening purge",
    );
    expect(favPills?.[0]?.querySelector(".mv-cv-fav-apply")?.getAttribute("aria-pressed")).toBe(
      "true",
    );

    // Mount a second card with same entry_id (and NO YAML presets) -> loads persisted favorite from localStorage.
    const { card: card2 } = await mountSubCrossVentCard(alphaPayload, {}, {}, ".mv-cv-fav-pill");
    expect(card2.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    expect(queryRequired(card2, ".mv-cv-presets .mv-cv-section-label").textContent).toBe(
      "Saved favorites",
    );

    // Apply persisted favorite on card2 -> sets exact roles & airflow.
    clickButton(card2, ".mv-cv-fav-apply");
    await card2.updateComplete;
    expect(
      queryRequired(card2, '[data-unit-key="slave_2"] .role-supply').getAttribute("aria-pressed"),
    ).toBe("true");
    expect(queryRequired(card2, ".mv-cv-slider-val").textContent).toContain("50\u00a0m³/h");

    // Different entry_id sees isolated (empty) favorites AND clears any visible action error.
    callService.mockRejectedValueOnce(new Error("Entry A failure"));
    clickButton(card, ".mv-cv-start-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")?.textContent).toContain(
        "Entry A failure",
      );
    });
    push({ ...alphaPayload, entry_id: "house_beta" });
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(0);
    expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
    push(alphaPayload);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

    // Delete favorite removes it cleanly from DOM & localStorage while keeping YAML preset untouched.
    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(0);
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-preset-btn")).toHaveLength(1);
    expect(loadLocalFavorites("house_alpha")).toEqual([]);

    // Fill up to MAX_LOCAL_FAVORITES (5) -> displays max limit label instead of save button.
    for (let i = 1; i <= MAX_LOCAL_FAVORITES; i += 1) {
      await saveFavoriteViaUi(card, `Scene ${i}`);
    }
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(card.shadowRoot?.querySelector(".mv-cv-save-trigger")).toBeNull();
    expect(queryRequired(card, ".mv-cv-save-limit").textContent).toContain("Max 5");

    // Storage write error on delete shows honest error toast and preserves existing list.
    toasts.clear();
    vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(toasts.events.map((e) => e.message)).toContain(
      CROSS_VENT_CARD_I18N.en.toast_favorite_storage_error,
    );

    // Delete one, then simulate storage write error on save -> shows error toast and keeps count unchanged.
    clickButton(card, ".mv-cv-fav-delete");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
      MAX_LOCAL_FAVORITES - 1,
    );
    toasts.clear();
    vi.spyOn(window.localStorage, "setItem").mockImplementationOnce(() => {
      throw new Error("QuotaExceededError");
    });
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    clickButton(card, ".mv-cv-save-confirm");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(
      MAX_LOCAL_FAVORITES - 1,
    );
    expect(toasts.events.map((e) => e.message)).toContain(
      CROSS_VENT_CARD_I18N.en.toast_favorite_storage_error,
    );
  });

  it("handles live suggestion highlight, cross-tab storage sync, missing-unit warning, and disconnect cleanup", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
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
    const { card, push } = await mountSubCrossVentCard(
      payload,
      { show_header: true, default_airflow: 40 },
      {},
      '[data-suggestion-kind="summer_cooling"]',
    );

    // Click summer cooling suggestion -> highlighted; telemetry shift flips rooms -> highlight clears automatically!
    const coolingBtn = clickButton(card, '[data-suggestion-kind="summer_cooling"]');
    await card.updateComplete;
    expect(coolingBtn.getAttribute("aria-pressed")).toBe("true");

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
      queryRequired(card, '[data-suggestion-kind="summer_cooling"]').getAttribute("aria-pressed"),
    ).toBe("false");

    // Re-click suggestion, then setConfig changing default_airflow clears active suggestion highlight.
    clickButton(card, '[data-suggestion-kind="summer_cooling"]');
    await card.updateComplete;
    expect(
      queryRequired(card, '[data-suggestion-kind="summer_cooling"]').getAttribute("aria-pressed"),
    ).toBe("true");
    card.setConfig({ show_header: true, default_airflow: 50 });
    await card.updateComplete;
    expect(
      queryRequired(card, '[data-suggestion-kind="summer_cooling"]').getAttribute("aria-pressed"),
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
      new StorageEvent("storage", { key: localFavoritesStorageKey("sync_house") }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);

    // Applying favorite with removed unit key surfaces warning toast and marks favorite active.
    toasts.clear();
    clickButton(card, ".mv-cv-fav-apply");
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-fav-apply").getAttribute("aria-pressed")).toBe("true");
    expect(
      toasts.events.some((e) => e.message.includes("Other tab scene") && e.message.includes("1")),
    ).toBe(true);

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
    await saveFavoriteViaUi(card, "My tab");
    expect(loadLocalFavorites("sync_house").map((f) => f.name)).toEqual([
      "Other tab scene",
      "Silent tab",
      "My tab",
    ]);

    // Another tab removes the currently active favorite -> card clears stale active selection cleanly.
    saveLocalFavorites("sync_house", [otherTabFav]);
    window.dispatchEvent(
      new StorageEvent("storage", { key: localFavoritesStorageKey("sync_house") }),
    );
    await card.updateComplete;
    expect(card.shadowRoot?.querySelectorAll(".mv-cv-fav-pill")).toHaveLength(1);
    expect(queryRequired(card, ".mv-cv-fav-apply").getAttribute("aria-pressed")).toBe("false");

    // Disconnect resets open save bar cleanly.
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).not.toBeNull();
    card.remove();
    document.body.appendChild(card);
    await card.updateComplete;
    expect(card.shadowRoot?.querySelector(".mv-cv-save-bar")).toBeNull();
  });

  it("couples preview arrow with extract group, mounts persistent error live region, and restores focus across save/delete/error flows", async () => {
    const { card } = await mountSubCrossVentCard(
      makePayload({ entry_id: "focus_house" }),
      { show_header: true },
      {
        callService: () => {
          throw new Error("Command failed");
        },
      },
    );

    // Persistent error alert live region is mounted with .is-empty initially.
    const errorLive = queryRequired(card, '.mv-cv-live-region[role="alert"]');
    expect(errorLive.classList.contains("is-empty")).toBe(true);

    // Assign supply + extract -> architectural stage & aligned supply/extract chip groups mount.
    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");

    const stage = queryRequired(card, ".mv-cv-stage");
    expect(stage.querySelector(".mv-hf-svg")).not.toBeNull();
    const chipsGrid = queryRequired(card, ".mv-cv-preview-chips");
    expect(
      chipsGrid.querySelector('.mv-cv-flow-group.is-supply[aria-label="Supply"]'),
    ).not.toBeNull();
    expect(
      chipsGrid.querySelector('.mv-cv-flow-group.is-extract[aria-label="Extract"]'),
    ).not.toBeNull();

    // Cancel Save favorite -> focus returns to .mv-cv-save-trigger.
    clickButton(card, ".mv-cv-save-trigger");
    await card.updateComplete;
    clickButton(card, ".mv-cv-save-cancel");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Confirm two favorites -> focus returns cleanly after save.
    for (const name of ["Fav One", "Fav Two"]) {
      await saveFavoriteViaUi(card, name);
      await vi.waitFor(() => {
        expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
      });
    }

    // Delete first favorite -> focus moves to remaining adjacent favorite button.
    clickButton(card, ".mv-cv-fav-delete");
    await vi.waitFor(() => {
      const active = card.shadowRoot?.activeElement;
      expect(active?.classList.contains("mv-cv-fav-apply")).toBe(true);
      expect(active?.textContent).toContain("Fav Two");
    });

    // Delete last favorite -> focus falls back to .mv-cv-save-trigger.
    clickButton(card, ".mv-cv-fav-delete");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Trigger action error, then close -> persistent region returns to .is-empty and focus returns to Start button.
    clickButton(card, ".mv-cv-start-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).not.toBeNull();
    });
    expect(errorLive.classList.contains("is-empty")).toBe(false);
    clickButton(card, ".mv-error-box .mv-retry-btn");
    await vi.waitFor(() => {
      expect(card.shadowRoot?.querySelector(".mv-error-box")).toBeNull();
      expect(errorLive.classList.contains("is-empty")).toBe(true);
      const startBtn = queryRequired<HTMLButtonElement>(card, ".mv-cv-start-btn");
      expect(card.shadowRoot?.activeElement).toBe(startBtn);
      expect(startBtn.disabled).toBe(false);
    });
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

    // Clearing hass closes open save bar, disables footer service actions, and exposes undefined getter.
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

  it("filters balanced return to online units during partial outages and toasts partial sensor return counts", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { card, push, callService } = await mountSubCrossVentCard(
      makePayload({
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

  it("formats °F/K temperatures, falls back to outdoor entity units, and wires header more-info chips", async () => {
    const moreInfo = captureEvents<{ entityId: string }>(window, "hass-more-info");

    const { card, hass, push } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "units_house",
        outdoor_air_temperature: 15.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            extract_air_temperature: 25.0,
            humidity_extract_air: 45,
            co2_extract_air: 550,
            entities: {
              extract_air_temperature: "sensor.living_extract_temp",
              outdoor_air_temperature: "sensor.living_outdoor_temp",
            },
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 22.0,
            humidity_extract_air: 48,
            co2_extract_air: 550,
            entities: {
              extract_air_temperature: "sensor.bed_extract_temp",
            },
          }),
        ],
      }),
      { show_header: true },
      {
        states: {
          "sensor.living_extract_temp": {
            state: "77.0",
            last_updated: "2026-12-22T20:00:00Z",
            attributes: { unit_of_measurement: "°F" },
          },
          "sensor.living_outdoor_temp": {
            state: "59.0",
            last_updated: "2026-12-22T20:00:00Z",
            attributes: { unit_of_measurement: "°F" },
          },
        },
      },
      ".mv-cv-header-right",
    );

    // °F unit formatting in header chip, unit context, and summer cooling suggestion.
    const headerButtons = card.shadowRoot?.querySelectorAll<HTMLButtonElement>(
      ".mv-cv-header-right button.mv-chip",
    );
    expect(headerButtons).toHaveLength(1);
    expect(headerButtons?.[0]?.textContent).toContain("59.0\u00a0°F");
    expect(
      queryRequired(card, '[data-unit-key="slave_2"] .mv-cv-unit-context').textContent,
    ).toContain("77.0\u00a0°F");
    expect(queryRequired(card, '[data-suggestion-kind="summer_cooling"]').textContent).toContain(
      "77.0\u00a0°F (outdoor 59.0\u00a0°F)",
    );

    // Clicking outdoor temperature chip opens native hass-more-info.
    headerButtons?.[0]?.click();
    expect(moreInfo.events).toEqual([{ entityId: "sensor.living_outdoor_temp" }]);

    // Summer cooling suggestion falls back to outdoor_air_temperature entity unit when extract_air_temperature entity is absent.
    push(
      makePayload({
        entry_id: "units_house",
        outdoor_air_temperature: 15.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            extract_air_temperature: 25.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
            entities: { outdoor_air_temperature: "sensor.living_outdoor_temp" },
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 22.0,
            co2_extract_air: 550,
            humidity_extract_air: 45,
            entities: {},
          }),
        ],
      }),
    );
    await card.updateComplete;
    expect(queryRequired(card, '[data-suggestion-kind="summer_cooling"]').textContent).toContain(
      "77.0\u00a0°F (outdoor 59.0\u00a0°F)",
    );

    // Kelvin unit system fallback when entity states lack unit_of_measurement.
    card.hass = {
      ...hass,
      states: {},
      config: { unit_system: { temperature: "K" } },
    };
    push(makePayload({ entry_id: "units_house", outdoor_air_temperature: 5.0 }));
    await card.updateComplete;
    expect(queryRequired(card, ".mv-cv-header-right").textContent).toContain("278.1\u00a0K");

    // Offline gateway status pill opens gateway_connectivity more-info.
    moreInfo.clear();
    push(makePayload({ entry_id: "units_house", gateway_connected: false }));
    await card.updateComplete;
    clickButton(card, ".mv-cv-header-right button.mv-chip.is-error");
    expect(moreInfo.events).toEqual([{ entityId: "binary_sensor.meltem_gateway_conn" }]);
  });

  it("renders CO₂-only and RH-only air-quality suggestions and pluralizes missing-unit warnings", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "aq_plural_house",
        outdoor_air_temperature: 5.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            extract_air_temperature: 25.0,
            humidity_extract_air: 45,
            co2_extract_air: 1150,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bedroom",
            extract_air_temperature: 22.0,
            humidity_extract_air: 48,
            co2_extract_air: 550,
          }),
        ],
      }),
      { show_header: true },
      {},
      '[data-suggestion-kind="air_quality"]',
    );

    // CO₂-only air-quality suggestion (winter outdoor temp disables summer cooling).
    const co2OnlyBtn = queryRequired<HTMLButtonElement>(
      card,
      '[data-suggestion-kind="air_quality"]',
    );
    expect(co2OnlyBtn.textContent).toContain("1150 ppm");
    expect(co2OnlyBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:molecule-co2");

    // Humidity-only air-quality suggestion renders water-percent icon and RH%.
    push(
      makePayload({
        entry_id: "aq_plural_house",
        outdoor_air_temperature: 5.0,
        units: [
          makeUnit({
            key: "slave_2",
            name: "Bath",
            profile: "s_f",
            extract_air_temperature: 22.0,
            humidity_extract_air: 72,
          }),
          makeUnit({
            key: "slave_3",
            name: "Hall",
            profile: "s_f",
            extract_air_temperature: 21.0,
            humidity_extract_air: 45,
          }),
        ],
      }),
    );
    await card.updateComplete;
    const rhOnlyBtn = queryRequired<HTMLButtonElement>(
      card,
      '[data-suggestion-kind="air_quality"]',
    );
    expect(rhOnlyBtn.textContent).toContain("72%");
    expect(rhOnlyBtn.querySelector("ha-icon")?.getAttribute("icon")).toBe("mdi:water-percent");

    // Plural missing-unit warning toast when favorite references >= 2 missing units.
    saveLocalFavorites("aq_plural_house", [
      {
        id: "fav_plural_missing",
        name: "Old house",
        supply_units: ["ghost_a"],
        extract_units: ["ghost_b"],
        airflow: 35,
        balance_airflow: true,
      },
    ]);
    window.dispatchEvent(
      new StorageEvent("storage", { key: localFavoritesStorageKey("aq_plural_house") }),
    );
    await card.updateComplete;
    toasts.clear();
    clickButton(card, ".mv-cv-fav-apply");
    await card.updateComplete;
    expect(
      toasts.events.some(
        (e) => e.message.includes("Old house") && e.message.includes("2 saved units"),
      ),
    ).toBe(true);
  });

  it("guards non-finite telemetry, null unit flows with sensor context, and NaN max_airflow preview pills", async () => {
    const { card, push } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "nonfinite_house",
        gateway_connected: false,
        max_common_airflow: Number.NaN,
        outdoor_air_temperature: Number.NaN,
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Living"],
          extract_units: ["Bath"],
          supply_flow: Number.NaN,
          extract_flow: Number.POSITIVE_INFINITY,
        }),
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            max_airflow: Number.NaN,
            extract_air_temperature: Number.NaN,
            humidity_extract_air: Number.POSITIVE_INFINITY,
            co2_extract_air: Number.NaN,
            supply_air_flow: Number.NaN,
            extract_air_flow: Number.NaN,
          }),
          makeUnit({
            key: "slave_3",
            name: "Bath",
            profile: "s_plain",
            supply_air_flow: null,
            extract_air_flow: null,
          }),
        ],
      }),
    );

    expect(card.shadowRoot?.textContent).not.toContain("NaN");
    expect(card.shadowRoot?.textContent).not.toContain("Infinity");
    expect(card.shadowRoot?.querySelector(".mv-cv-unit-context")).toBeNull();
    expect(card.shadowRoot?.querySelector(".mv-cv-neutral-note")).toBeNull();
    const bannerFlow = queryRequired(card, ".mv-cross-banner-flow").textContent ?? "";
    expect(bannerFlow).toContain("Living (— m³/h)");
    expect(bannerFlow).toContain("Bath (— m³/h)");

    // Assigning roles with NaN max_airflow renders overloaded SR text with safe 0 m³/h cap (never "NaN").
    await setUnitRole(card, "slave_2", "supply");
    await setUnitRole(card, "slave_3", "extract");
    expect(queryRequired(card, ".mv-cv-flow-pill.is-overloaded .mv-sr-only").textContent).toContain(
      "exceeds max 0 m³/h",
    );

    // Unit with valid sensor context but null flows renders sensor context without the fan-flow chip.
    push(
      makePayload({
        entry_id: "nonfinite_house",
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living",
            extract_air_temperature: 22.4,
            humidity_extract_air: 51,
            co2_extract_air: 740,
            supply_air_flow: null,
            extract_air_flow: null,
          }),
          makeUnit({ key: "slave_3", name: "Bath", profile: "s_plain" }),
        ],
      }),
    );
    await card.updateComplete;
    const livingCtx = queryRequired(card, '[data-unit-key="slave_2"] .mv-cv-unit-context');
    expect(livingCtx.textContent).toContain("22.4\u00a0°C");
    expect(livingCtx.querySelector('ha-icon[icon="mdi:fan"]')).toBeNull();
  });

  it("renders architectural preview across balanced, overpressure, underpressure, 4+4 multi-room, offline, unique UID, and visibility-paused states", async () => {
    const ioCallbacks: IntersectionObserverCallback[] = [];
    class FakeIntersectionObserver {
      constructor(cb: IntersectionObserverCallback) {
        ioCallbacks.push(cb);
      }
      observe(): void {}
      unobserve(): void {}
      disconnect(): void {}
    }
    vi.stubGlobal("IntersectionObserver", FakeIntersectionObserver);

    const activePayload = makePayload({
      entry_id: "stage_house",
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
          supply_air_flow: 30,
          extract_air_flow: 0,
          write_status: "pending",
        }),
        makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 0 }),
        makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 0, extract_air_flow: 60 }),
      ],
    });

    const { card: cardA, push } = await mountSubCrossVentCard(activePayload, { show_header: true });
    const { card: cardB } = await mountSubCrossVentCard(activePayload, { show_header: true });

    // Balanced preview renders ok chip, non-unbalanced house SVG (zero <text>), and unique gradient IDs across 2 cards.
    const svgA = queryRequired<SVGSVGElement>(cardA, ".mv-cv-stage .mv-hf-svg");
    const svgB = queryRequired<SVGSVGElement>(cardB, ".mv-cv-stage .mv-hf-svg");
    expect(svgA.querySelectorAll("text")).toHaveLength(0);
    expect(svgA.getAttribute("viewBox")).toBe("0 0 264 106");
    expect(svgA.classList.contains("is-unbalanced")).toBe(false);
    expect(queryRequired(cardA, ".mv-cv-preview-head .mv-chip.is-ok").textContent).toContain(
      "Total 60 m³/h · Balanced",
    );
    expect(queryRequired(cardA, ".mv-cv-stage-house .mv-hf-overlay").textContent).toContain(
      "Balanced",
    );
    expect(cardA.shadowRoot?.querySelector(".mv-cv-imbalance-note")).toBeNull();

    const gradsA = Array.from(svgA.querySelectorAll("linearGradient")).map((el) => el.id);
    const gradsB = Array.from(svgB.querySelectorAll("linearGradient")).map((el) => el.id);
    expect(gradsA).toHaveLength(2);
    expect(gradsB).toHaveLength(2);
    expect(gradsA[0]).not.toBe(gradsB[0]);
    expect(gradsA[1]).not.toBe(gradsB[1]);

    // Toggling auto-balance OFF with 2 supply vs 1 extract switches to overpressure warn state + imbalance note.
    clickButton(cardA, ".mv-cv-balance-btn");
    await cardA.updateComplete;
    expect(queryRequired(cardA, ".mv-cv-preview").classList.contains("is-unbalanced")).toBe(true);
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-unbalanced")).toBe(true);
    expect(queryRequired(cardA, ".mv-cv-preview-head .mv-chip.is-warn").textContent).toContain(
      "+30 m³/h · Overpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-stage-house .mv-hf-overlay").textContent).toContain(
      "Overpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-imbalance-note").textContent).toContain("Auto-balance off");

    // Swapping direction switches to underpressure (−30 m³/h · Underpressure).
    clickButton(cardA, ".mv-cv-swap-btn");
    await cardA.updateComplete;
    expect(queryRequired(cardA, ".mv-cv-preview-head .mv-chip.is-warn").textContent).toContain(
      "\u221230 m³/h · Underpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-stage-house .mv-hf-overlay").textContent).toContain(
      "Underpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-stage-house .mv-hf-dir").getAttribute("title")).toBe(
      "Underpressure",
    );
    expect(queryRequired(cardA, ".mv-cv-flow-pill.is-supply").getAttribute("title")).toBe("Bath");

    // Auto-balance OFF with equal supply/extract groups (delta === 0) stays balanced with no warning note.
    await setUnitRole(cardA, "slave_2", "neutral");
    expect(queryRequired(cardA, ".mv-cv-preview").classList.contains("is-unbalanced")).toBe(false);
    expect(cardA.shadowRoot?.querySelector(".mv-cv-imbalance-note")).toBeNull();

    // Unbalanced draft alongside an already-unbalanced unchanged unit renders BOTH footer notes together.
    push(
      makePayload({
        entry_id: "stage_house",
        units: [
          makeUnit({
            key: "slave_2",
            name: "Living Room",
            supply_air_flow: 45,
            extract_air_flow: 20,
          }),
          makeUnit({ key: "slave_3", name: "Bedroom", supply_air_flow: 30, extract_air_flow: 30 }),
          makeUnit({ key: "slave_4", name: "Bath", supply_air_flow: 30, extract_air_flow: 30 }),
          makeUnit({ key: "slave_5", name: "Kitchen", supply_air_flow: 30, extract_air_flow: 30 }),
        ],
      }),
    );
    await cardA.updateComplete;
    await setUnitRole(cardA, "slave_5", "extract");
    expect(queryRequired(cardA, ".mv-cv-preview").classList.contains("is-unbalanced")).toBe(true);
    expect(queryRequired(cardA, ".mv-cv-imbalance-note").textContent).toContain("Auto-balance off");
    expect(queryRequired(cardA, ".mv-cv-neutral-note").textContent).toContain("Living Room");

    // Restore original active payload (with pending banner) before visibility pause checks.
    push(activePayload);
    await cardA.updateComplete;
    await setUnitRole(cardA, "slave_2", "supply");
    await setUnitRole(cardA, "slave_3", "supply");
    await setUnitRole(cardA, "slave_4", "extract");

    // IntersectionObserver & document visibilitychange pause both the stage SVG and pending banner chip.
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);
    expect(queryRequired(cardA, ".mv-cv-banner-pending").classList.contains("is-paused")).toBe(
      false,
    );
    ioCallbacks[0]?.(
      [{ isIntersecting: false } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);
    expect(queryRequired(cardA, ".mv-cv-banner-pending").classList.contains("is-paused")).toBe(
      true,
    );
    ioCallbacks[0]?.(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      {} as IntersectionObserver,
    );
    await cardA.updateComplete;
    expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);

    const origHidden = Object.getOwnPropertyDescriptor(document, "hidden");
    try {
      Object.defineProperty(document, "hidden", { configurable: true, get: () => true });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(true);
      Object.defineProperty(document, "hidden", { configurable: true, get: () => false });
      document.dispatchEvent(new Event("visibilitychange"));
      await cardA.updateComplete;
      expect(queryRequired(cardA, ".mv-hf-svg").classList.contains("is-paused")).toBe(false);
    } finally {
      if (origHidden) {
        Object.defineProperty(document, "hidden", origHidden);
      } else {
        Reflect.deleteProperty(document, "hidden");
      }
    }

    // Gateway offline switches preview SVG arrows to static idle lines.
    push({ ...activePayload, gateway_connected: false });
    await cardA.updateComplete;
    expect(cardA.shadowRoot?.querySelectorAll(".mv-hf-flow-line")).toHaveLength(0);
    expect(cardA.shadowRoot?.querySelectorAll(".mv-hf-idle")).toHaveLength(3);

    // Multi-room 4+4 assignment renders all 4 supply and 4 extract room chips in aligned groups.
    const eightUnits = Array.from({ length: 8 }, (_, idx) =>
      makeUnit({
        key: `slave_${idx + 2}`,
        name: `Room ${idx + 1}`,
        supply_air_flow: idx < 4 ? 25 : 0,
        extract_air_flow: idx < 4 ? 0 : 25,
      }),
    );
    const { card: bigCard } = await mountSubCrossVentCard(
      makePayload({
        entry_id: "big_house",
        active_cross_ventilation: makeActiveCrossVentilation({
          active: true,
          supply_units: ["Room 1", "Room 2", "Room 3", "Room 4"],
          extract_units: ["Room 5", "Room 6", "Room 7", "Room 8"],
          supply_flow: 100,
          extract_flow: 100,
        }),
        units: eightUnits,
      }),
      { show_header: true },
    );
    expect(bigCard.shadowRoot?.querySelectorAll(".mv-cv-flow-pill.is-supply")).toHaveLength(4);
    expect(bigCard.shadowRoot?.querySelectorAll(".mv-cv-flow-pill.is-extract")).toHaveLength(4);
    expect(queryRequired(bigCard, ".mv-cv-stage-side.is-supply .mv-cv-stage-val").textContent).toBe(
      "100",
    );
    expect(
      queryRequired(bigCard, ".mv-cv-stage-side.is-extract .mv-cv-stage-val").textContent,
    ).toBe("100");

    cardB.remove();
    bigCard.remove();
  });
});

class FakeFavoritesHost extends HTMLElement implements CrossVentFavoritesHost {
  public controllers: ReactiveController[] = [];
  public updates = 0;
  public nextUpdateComplete: Promise<boolean> = Promise.resolve(true);

  addController(controller: ReactiveController): void {
    this.controllers.push(controller);
  }

  removeController(controller: ReactiveController): void {
    this.controllers = this.controllers.filter((c) => c !== controller);
  }

  requestUpdate(): void {
    this.updates += 1;
  }

  get updateComplete(): Promise<boolean> {
    return this.nextUpdateComplete;
  }

  connectedCallback(): void {
    for (const c of this.controllers) c.hostConnected?.();
  }

  disconnectedCallback(): void {
    for (const c of this.controllers) c.hostDisconnected?.();
  }
}

defineElementOnce("mv-test-fav-host", FakeFavoritesHost);

function mountFavoritesController(options: {
  shadowHtml?: string;
  getEntryId: () => string | null | undefined;
  getLang?: () => string;
  attach?: boolean;
}) {
  const host = document.createElement("mv-test-fav-host") as FakeFavoritesHost;
  let shadow: ShadowRoot | null = null;
  if (options.shadowHtml !== undefined) {
    shadow = host.attachShadow({ mode: "open" });
    shadow.innerHTML = options.shadowHtml;
  }
  const onSyncFavorites = vi.fn();
  const onSaved = vi.fn();
  const onDeleted = vi.fn();
  const ctrl = new CrossVentFavoritesController(host, {
    getEntryId: options.getEntryId,
    getLang: options.getLang ?? (() => "en"),
    onSyncFavorites,
    onSaved,
    onDeleted,
  });
  if (options.attach !== false) {
    document.body.appendChild(host);
  }
  return { host, shadow, ctrl, onSyncFavorites, onSaved, onDeleted };
}

describe("CrossVentFavoritesController", () => {
  it("guards keyboard Escape/Enter against IME composition, modifiers, repeat, defaultPrevented, and disabled state", async () => {
    const payload = makePayload({ entry_id: "kbd_house" });
    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const { host, ctrl, onSaved } = mountFavoritesController({
      shadowHtml: `
        <div class="mv-cv-save-bar">
          <input class="mv-cv-save-input" />
        </div>
        <button class="mv-cv-save-trigger">Save</button>
      `,
      getEntryId: () => payload.entry_id,
    });

    // Handlers are no-ops when save bar is closed.
    expect(ctrl.handleSaveBarKeyDown(new KeyboardEvent("keydown", { key: "Escape" }))).toBe(false);
    expect(
      ctrl.handleSaveInputKeyDown(
        new KeyboardEvent("keydown", { key: "Enter" }),
        payload,
        roles,
        35,
        true,
      ),
    ).toBe(false);

    expect(ctrl.openSave(payload, roles)).toBe(true);
    expect(ctrl.saveOpen).toBe(true);

    // Non-plain or disabled Escape events never cancel.
    const ignoredEscapeOpts: KeyboardEventInit[] = [
      { key: "Tab" },
      { key: "Escape", isComposing: true },
      { key: "Escape", repeat: true },
      { key: "Escape", altKey: true },
      { key: "Escape", ctrlKey: true },
      { key: "Escape", metaKey: true },
      { key: "Escape", shiftKey: true },
    ];
    for (const init of ignoredEscapeOpts) {
      expect(ctrl.handleSaveBarKeyDown(new KeyboardEvent("keydown", init))).toBe(false);
    }
    const prePreventedEsc = new KeyboardEvent("keydown", { key: "Escape", cancelable: true });
    prePreventedEsc.preventDefault();
    expect(ctrl.handleSaveBarKeyDown(prePreventedEsc)).toBe(false);
    expect(ctrl.handleSaveBarKeyDown(new KeyboardEvent("keydown", { key: "Escape" }), true)).toBe(
      false,
    );
    expect(ctrl.saveOpen).toBe(true);

    // Non-plain or disabled Enter events never submit.
    const ignoredEnterOpts: KeyboardEventInit[] = [
      { key: "a" },
      { key: "Enter", isComposing: true },
      { key: "Enter", repeat: true },
      { key: "Enter", altKey: true },
      { key: "Enter", ctrlKey: true },
      { key: "Enter", metaKey: true },
      { key: "Enter", shiftKey: true },
    ];
    for (const init of ignoredEnterOpts) {
      expect(
        ctrl.handleSaveInputKeyDown(new KeyboardEvent("keydown", init), payload, roles, 35, true),
      ).toBe(false);
    }
    expect(
      ctrl.handleSaveInputKeyDown(
        new KeyboardEvent("keydown", { key: "Enter" }),
        payload,
        roles,
        35,
        true,
        true,
      ),
    ).toBe(false);
    expect(onSaved).not.toHaveBeenCalled();

    // Plain Escape prevents default, stops propagation, closes bar, and restores focus.
    const plainEsc = new KeyboardEvent("keydown", {
      key: "Escape",
      bubbles: true,
      cancelable: true,
    });
    const stopSpy = vi.spyOn(plainEsc, "stopPropagation");
    expect(ctrl.handleSaveBarKeyDown(plainEsc)).toBe(true);
    expect(plainEsc.defaultPrevented).toBe(true);
    expect(stopSpy).toHaveBeenCalledTimes(1);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Plain Enter prevents default and saves the favorite.
    expect(ctrl.openSave(payload, roles)).toBe(true);
    const plainEnter = new KeyboardEvent("keydown", { key: "Enter", cancelable: true });
    expect(ctrl.handleSaveInputKeyDown(plainEnter, payload, roles, 40, false)).toBe(true);
    expect(plainEnter.defaultPrevented).toBe(true);
    expect(onSaved).toHaveBeenCalledTimes(1);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.favorites).toHaveLength(1);
  });

  it("enforces save-state invariants, name clamping, blank/incomplete drafts, concurrent limits, and concurrent deletes", async () => {
    const toasts = captureEvents<{ message: string }>(window, "hass-notification");
    const payload = makePayload({ entry_id: "state_house" });
    const validRoles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const invalidRoles: Record<string, CrossVentRole> = { slave_2: "supply" };
    const { host, ctrl, onSaved, onDeleted } = mountFavoritesController({
      shadowHtml: `
        <span class="mv-cv-fav-pill" data-favorite-id="fav_other"><button class="mv-cv-fav-apply">Other</button></span>
        <span class="mv-cv-fav-pill" data-favorite-id="fav_1"><button class="mv-cv-fav-apply">Fav 1</button></span>
        <button class="mv-cv-save-trigger">Save</button>
        <button class="mv-cv-start-btn">Start</button>
      `,
      getEntryId: () => payload.entry_id,
    });

    // Closed-bar guards: closeSave, cancelSave, setSaveName, and confirmSave are safe no-ops.
    const updatesBefore = host.updates;
    ctrl.closeSave();
    ctrl.cancelSave();
    ctrl.setSaveName("Ignored while closed");
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");
    expect(host.updates).toBe(updatesBefore);

    // openSave rejects incomplete draft without both supply and extract.
    expect(ctrl.openSave(payload, invalidRoles)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);

    // setSaveName clamps overlong names and skips redundant updates on identical value.
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    const longName = "X".repeat(MAX_FAVORITE_NAME_LENGTH + 15);
    ctrl.setSaveName(longName);
    expect(ctrl.saveName).toHaveLength(MAX_FAVORITE_NAME_LENGTH);
    const updatesAfterClamp = host.updates;
    ctrl.setSaveName(longName);
    expect(host.updates).toBe(updatesAfterClamp);

    // Blank/whitespace name keeps save bar open without writing or toasting.
    ctrl.setSaveName("   ");
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(true);
    expect(onSaved).not.toHaveBeenCalled();

    // Draft losing supply/extract while save bar is open closes bar cleanly.
    ctrl.setSaveName("Still named");
    expect(ctrl.confirmSave(payload, invalidRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");

    // closeSave clears both saveOpen and saveName.
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    ctrl.setSaveName("Draft name");
    ctrl.closeSave();
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");

    // Another tab hits MAX_LOCAL_FAVORITES while save bar is open -> confirmSave closes & focuses favorite pill.
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    saveLocalFavorites(payload.entry_id, makeSeedFavorites(MAX_LOCAL_FAVORITES));
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.favorites).toHaveLength(MAX_LOCAL_FAVORITES);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-apply")).toBe(true);
    });

    // openSave while already at MAX_LOCAL_FAVORITES refuses to open and restores focus.
    expect(ctrl.openSave(payload, validRoles)).toBe(false);
    expect(ctrl.saveOpen).toBe(false);

    // Concurrent delete of a favorite already removed in another tab skips localStorage.setItem.
    const setItemSpy = vi.spyOn(window.localStorage, "setItem");
    const ghostFav: CrossVentLocalFavorite = {
      id: "fav_already_gone",
      name: "Ghost scene",
      supply_units: ["slave_2"],
      extract_units: ["slave_3"],
      airflow: 35,
      balance_airflow: true,
    };
    expect(ctrl.deleteFavorite(payload, ghostFav)).toBe(true);
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(onDeleted).toHaveBeenCalledWith("fav_already_gone");
    expect(toasts.events.some((e) => e.message.includes("Ghost scene"))).toBe(true);
    setItemSpy.mockRestore();

    // Save 5th favorite focuses newly created favorite pill when it exists, and falls back if missing.
    saveLocalFavorites(payload.entry_id, makeSeedFavorites(MAX_LOCAL_FAVORITES - 1));
    ctrl.syncForEntry("other_entry");
    ctrl.syncForEntry(payload.entry_id);
    expect(ctrl.openSave(payload, validRoles)).toBe(true);
    ctrl.setSaveName("Fifth scene");
    expect(ctrl.confirmSave(payload, validRoles, 35, true)).toBe(true);
    expect(ctrl.favorites).toHaveLength(MAX_LOCAL_FAVORITES);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-apply")).toBe(true);
    });

    // Matching pill exists ("fav_1") but its apply button is disabled -> falls back to .mv-cv-save-trigger.
    saveLocalFavorites(payload.entry_id, makeSeedFavorites(2));
    ctrl.syncForEntry("reset_entry");
    ctrl.syncForEntry(payload.entry_id);
    const fav1Btn = queryRequired<HTMLButtonElement>(
      host,
      '[data-favorite-id="fav_1"] .mv-cv-fav-apply',
    );
    fav1Btn.disabled = true;
    expect(ctrl.deleteFavorite(payload, ctrl.favorites[1])).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });
  });

  it("handles storageArea filtering, cross-tab limit closure, entry-ID focus return, and disabled save input", async () => {
    const payloadA = makePayload({ entry_id: "entry_a" });
    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const { host, ctrl, onSyncFavorites } = mountFavoritesController({
      shadowHtml: `
        <div class="mv-cv-save-bar">
          <input class="mv-cv-save-input" />
        </div>
        <span class="mv-cv-fav-pill" data-favorite-id="fav_1"><button class="mv-cv-fav-apply">Fav 1</button></span>
        <button class="mv-cv-save-trigger">Save</button>
        <button class="mv-cv-start-btn">Start</button>
      `,
      getEntryId: () => undefined,
      getLang: () => "de",
    });

    // Idempotent double hostConnected does not duplicate window storage listener.
    const addSpy = vi.spyOn(window, "addEventListener");
    ctrl.hostConnected();
    expect(addSpy).not.toHaveBeenCalled();
    addSpy.mockRestore();

    // Storage event before any scope is loaded is ignored.
    window.dispatchEvent(new StorageEvent("storage", { key: null }));
    expect(onSyncFavorites).not.toHaveBeenCalled();

    // Load entry_a (and verify whitespace-equivalent syncForEntry is a no-op).
    saveLocalFavorites("entry_a", makeSeedFavorites(1));
    ctrl.syncForEntry("entry_a");
    expect(ctrl.favorites).toHaveLength(1);
    const syncCountAfterLoad = onSyncFavorites.mock.calls.length;
    ctrl.syncForEntry("  entry_a  ");
    expect(onSyncFavorites).toHaveBeenCalledTimes(syncCountAfterLoad);

    // sessionStorage event (even with key: null) is ignored; unrelated key is ignored.
    window.dispatchEvent(
      new StorageEvent("storage", { key: null, storageArea: window.sessionStorage }),
    );
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: localFavoritesStorageKey("entry_other"),
        storageArea: window.localStorage,
      }),
    );
    expect(onSyncFavorites).toHaveBeenCalledTimes(syncCountAfterLoad);

    // Open save bar & focus input, then another tab pushes localStorage to MAX_LOCAL_FAVORITES -> closes bar & restores focus.
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-input")).toBe(true);
    });
    saveLocalFavorites("entry_a", makeSeedFavorites(MAX_LOCAL_FAVORITES));
    window.dispatchEvent(
      new StorageEvent("storage", {
        key: localFavoritesStorageKey("entry_a"),
        storageArea: window.localStorage,
      }),
    );
    expect(ctrl.saveOpen).toBe(false);
    expect(ctrl.saveName).toBe("");
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-fav-apply")).toBe(true);
    });

    // localStorage.clear() (key: null) reloads empty favorites cleanly.
    window.localStorage.clear();
    window.dispatchEvent(
      new StorageEvent("storage", { key: null, storageArea: window.localStorage }),
    );
    expect(ctrl.favorites).toEqual([]);

    // Switching entry while focus is inside .mv-cv-save-bar closes save bar and restores focus to trigger.
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-input")).toBe(true);
    });
    ctrl.syncForEntry(null);
    expect(ctrl.saveOpen).toBe(false);
    await vi.waitFor(() => {
      expect(host.shadowRoot?.activeElement?.classList.contains("mv-cv-save-trigger")).toBe(true);
    });

    // Disabled save input is never focused/selected by openSave.
    const saveInput = queryRequired<HTMLInputElement>(host, ".mv-cv-save-input");
    saveInput.disabled = true;
    const focusSpy = vi.spyOn(saveInput, "focus");
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await Promise.resolve();
    expect(focusSpy).not.toHaveBeenCalled();
  });

  it("handles reconnect resets, updateComplete races, null shadowRoot, restricted localStorage, and SSR", async () => {
    const payloadA = makePayload({ entry_id: "entry_a" });
    const roles: Record<string, CrossVentRole> = { slave_2: "supply", slave_3: "extract" };
    const { host, ctrl } = mountFavoritesController({
      shadowHtml: `
        <div class="mv-cv-save-bar">
          <input class="mv-cv-save-input" />
        </div>
        <button class="mv-cv-save-trigger">Save</button>
      `,
      getEntryId: () => undefined,
    });
    const saveInput = queryRequired<HTMLInputElement>(host, ".mv-cv-save-input");

    // Disconnect with open save bar and 0 favorites, then reconnect with getEntryId() === undefined -> flushes update.
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    const updatesBeforeDisconnect = host.updates;
    host.remove();
    expect(ctrl.saveOpen).toBe(false);
    document.body.appendChild(host);
    expect(host.updates).toBe(updatesBeforeDisconnect + 1);

    // Disconnect with non-empty favorites, then reconnect with getEntryId() === undefined -> clears stale favorites.
    saveLocalFavorites("entry_a", makeSeedFavorites(2));
    ctrl.syncForEntry("entry_a");
    expect(ctrl.favorites).toHaveLength(2);
    host.remove();
    document.body.appendChild(host);
    expect(ctrl.favorites).toEqual([]);

    // Stale focus generation & rejected updateComplete never throw or steal focus.
    const pendingUpdate = createDeferred<boolean>();
    host.nextUpdateComplete = pendingUpdate.promise;
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    ctrl.closeSave();
    const inputFocusSpy = vi.spyOn(saveInput, "focus");
    pendingUpdate.resolve(true);
    await Promise.resolve();
    expect(inputFocusSpy).not.toHaveBeenCalled();
    inputFocusSpy.mockRestore();

    host.nextUpdateComplete = Promise.reject(new Error("teardown"));
    expect(ctrl.openSave(payloadA, roles)).toBe(true);
    await Promise.resolve();
    ctrl.closeSave();

    // Host without shadowRoot never throws on openSave focus scheduling.
    host.nextUpdateComplete = Promise.resolve(true);
    const { ctrl: noShadowCtrl } = mountFavoritesController({ getEntryId: () => undefined });
    expect(noShadowCtrl.openSave(payloadA, roles)).toBe(true);
    await Promise.resolve();

    // Blocking/missing window.localStorage is handled safely.
    withLocalStorageDescriptor(
      window,
      {
        get() {
          throw new Error("SecurityError");
        },
      },
      () => {
        expect(ctrl.openSave(payloadA, roles)).toBe(true);
        expect(ctrl.confirmSave(payloadA, roles, 35, true)).toBe(false);
      },
    );
    withLocalStorageDescriptor(window, { value: undefined }, () => {
      expect(ctrl.confirmSave(payloadA, roles, 35, true)).toBe(false);
    });

    // Detached document with defaultView: null falls back to window while present, and SSR (window === undefined) is safe.
    const { host: ssrHost, ctrl: ssrCtrl } = mountFavoritesController({
      getEntryId: () => "ssr_entry",
      attach: false,
    });
    Object.defineProperty(ssrHost, "ownerDocument", {
      configurable: true,
      value: { defaultView: null },
    });
    ssrCtrl.hostConnected();
    ssrCtrl.hostDisconnected();
    try {
      vi.stubGlobal("window", undefined);
      ssrCtrl.hostConnected();
      expect(ssrCtrl.favorites).toEqual([]);
      ssrCtrl.hostDisconnected();
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
