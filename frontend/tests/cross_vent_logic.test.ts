import { describe, expect, it } from "vitest";

import {
  buildDefaultFavoriteName,
  type CrossVentLocalFavorite,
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
import { withLocalStorageDescriptor } from "./helpers/cross_vent.ts";
import {
  makeActiveCrossVentilation,
  makeCrossVentPayload as makePayload,
  makeCrossVentUnit as makeUnit,
} from "./helpers/fixtures.ts";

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

    // Offline assigned unit blocks starting with amber card tone so batch writes cannot partially fail
    const offlineOnlyPlan = computeCrossVentPlan(
      [{ ...living, available: false }, bedroom],
      { slave_2: "supply", slave_3: "extract" },
      30,
      true,
    );
    expect(offlineOnlyPlan.canStart).toBe(false);
    expect(offlineOnlyPlan.issues.find((i) => i.kind === "offline")).toMatchObject({
      blocking: true,
      severity: "warning",
      units: ["Living Room"],
    });
    expect(computeCrossVentCardTone(payload, offlineOnlyPlan)).toBe("amber");
    expect(
      computeCrossVentStatusPill(
        payload,
        offlineOnlyPlan,
        CROSS_VENT_CARD_I18N.en,
        COMMON_UI_I18N.en,
      ),
    ).toMatchObject({ label: "Check setup", tone: "warn" });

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
    expect(computeCrossVentStatusPill(payload, okPlan, CROSS_VENT_CARD_I18N.en, common)).toBeNull();
    expect(computeCrossVentCardTone(payload, capPlan)).toBe("amber");
    expect(
      computeCrossVentStatusPill(payload, capPlan, CROSS_VENT_CARD_I18N.en, common)?.tone,
    ).toBe("warn");
    expect(computeCrossVentCardTone(payload, singleSideGuarded)).toBe("red");
    expect(
      computeCrossVentStatusPill(payload, singleSideGuarded, CROSS_VENT_CARD_I18N.en, common)?.tone,
    ).toBe("warn");

    // Idle empty plan -> green card tone and omitted noise status pill
    const emptyPlan = computeCrossVentPlan(payload.units, {}, 30, true);
    expect(emptyPlan.canStart).toBe(false);
    expect(computeCrossVentCardTone(payload, emptyPlan)).toBe("green");
    expect(
      computeCrossVentStatusPill(payload, emptyPlan, CROSS_VENT_CARD_I18N.en, common),
    ).toBeNull();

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
      computeCrossVentStatusPill(activePayload, emptyPlan, CROSS_VENT_CARD_I18N.en, common)?.tone,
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

    // Uniform warm rooms (< 0.5 °C spread) with strong night-cooling potential (>= 2.0 °C cooler outdoor)
    // still produce a balanced cooling suggestion, while low outdoor delta (< 2.0 °C) + low spread returns [].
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
    ).toEqual([
      {
        kind: "summer_cooling",
        supplyKeys: ["slave_3"],
        extractKeys: ["slave_2"],
        warmestTemp: 25.0,
        outdoorTemp: 18.0,
      },
    ]);

    expect(
      computeSmartCrossVentSuggestions(
        makePayload({
          outdoor_air_temperature: 23.3,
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

    // Saving with an existing name (case-insensitive) overwrites in-place instead of spawning "(2)"
    const firstFav = createLocalFavorite(
      "Summer Night",
      units,
      { slave_2: "supply", slave_4: "extract" },
      40,
      true,
      [],
    );
    expect(firstFav?.favorite.name).toBe("Summer Night");
    expect(firstFav?.overwritten).toBe(false);
    const overwrittenFav = createLocalFavorite(
      "summer night",
      units,
      { slave_3: "supply", slave_4: "extract" },
      55,
      false,
      firstFav?.next ?? [],
    );
    expect(overwrittenFav?.overwritten).toBe(true);
    expect(overwrittenFav?.next).toHaveLength(1);
    expect(overwrittenFav?.favorite).toMatchObject({
      id: firstFav?.favorite.id,
      name: "summer night",
      supply_units: ["slave_3"],
      extract_units: ["slave_4"],
      airflow: 55,
      balance_airflow: false,
    });

    // Default favorite names still disambiguate cleanly across numbered suffixes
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
        {
          id: "f_default_2",
          name: "Living Room → Bath (2)",
          supply_units: ["slave_2"],
          extract_units: ["slave_4"],
          airflow: 35,
          balance_airflow: true,
        },
      ]),
    ).toBe("Living Room → Bath (3)");

    // Non-finite airflow falls back to DEFAULT_CROSS_VENT_AIRFLOW on new or overwritten entries
    const nanFallbackFav = createLocalFavorite(
      "Night",
      units,
      { slave_2: "supply", slave_3: "extract" },
      Number.NaN,
      false,
      [],
    );
    expect(nanFallbackFav?.favorite.name).toBe("Night");
    expect(nanFallbackFav?.favorite.airflow).toBe(30);

    // Validation, max cap, overwrite-at-cap, removeLocalFavorite, and entry_id isolation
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
    // Overwriting an existing favorite at max capacity updates in-place without exceeding MAX_LOCAL_FAVORITES
    const overwriteAtCap = createLocalFavorite(
      "Fav 2",
      units,
      { slave_3: "supply", slave_4: "extract" },
      45,
      false,
      list,
    );
    expect(overwriteAtCap?.overwritten).toBe(true);
    expect(overwriteAtCap?.next).toHaveLength(MAX_LOCAL_FAVORITES);
    expect(overwriteAtCap?.next[1]).toMatchObject({
      id: list[1].id,
      name: "Fav 2",
      airflow: 45,
      balance_airflow: false,
    });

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

  it("suppresses redundant per-unit offline draft issue when gatewayOffline is true while keeping canStart false", () => {
    const units = [
      makeUnit({ key: "slave_2", name: "Living", available: false }),
      makeUnit({ key: "slave_3", name: "Bath", available: false }),
    ];

    const singleSidePlan = computeCrossVentPlan(
      units,
      { slave_2: "supply" },
      30,
      true,
      "m³/h",
      true,
    );
    expect(singleSidePlan.canStart).toBe(false);
    expect(singleSidePlan.issues.some((i) => i.kind === "offline")).toBe(false);

    const bothSidesPlan = computeCrossVentPlan(
      units,
      { slave_2: "supply", slave_3: "extract" },
      30,
      true,
      "m³/h",
      true,
    );
    expect(bothSidesPlan.canStart).toBe(false);
    expect(bothSidesPlan.issues.some((i) => i.kind === "offline")).toBe(false);
  });
});
