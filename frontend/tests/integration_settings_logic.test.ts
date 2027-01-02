import { describe, expect, it } from "vitest";

import {
  buildSettingsPatch,
  computeDraftChanges,
  dinBaseNominal,
  draftFromPayload,
  isUnauthorizedSettingsError,
  listTemperatureSensors,
  moveRoomOrderItem,
  orderedDraftRooms,
  parseOptionalNumber,
  previewDinTargets,
  previewNominalAirflow,
  previewTotalRoomVolume,
  validateIntegrationSettingsDraft,
} from "../src/cards/integration_settings/integration-settings-logic.ts";
import type { HomeAssistant, IntegrationSettingsPayload } from "../src/types.ts";

function makePayload(
  overrides: Partial<IntegrationSettingsPayload> = {},
): IntegrationSettingsPayload {
  return {
    found: true,
    language: "de",
    server_now_utc: "2026-12-31T18:00:00Z",
    entry_id: "entry_1",
    can_manage: true,
    integration_url: "/config/integrations/integration/meltem_ventilation",
    gateway_device_url: "/config/devices/device/dev_gateway",
    show_sidebar_dashboard: true,
    room_sort_mode: "floor_and_name",
    room_order: [],
    living_area_m2: 140,
    din_insulation_level: "high",
    planner_moisture_protection_m3h: null,
    planner_reduced_m3h: null,
    planner_nominal_m3h: null,
    planner_intensive_m3h: null,
    resolved_nominal_m3h: 132.8,
    outdoor_temperature_entity: "sensor.outdoor_temp",
    filter_check_mode: "half_year",
    filter_check_days: 182,
    filter_heating_season_hint: true,
    max_requests_per_second: 4.0,
    min_requests_per_second: 0.5,
    max_requests_per_second_limit: 10.0,
    rooms: [
      {
        key: "living",
        name: "Wohnzimmer",
        profile_label: "M-WRG-II (-FC)",
        slave: 2,
        floor_name: "Erdgeschoss",
        has_humidity_sensor: true,
        volume_m3: 80,
        surface_temperature_entity: "sensor.wall_living",
        device_url: "/config/devices/device/dev_living",
      },
      {
        key: "bath",
        name: "Badezimmer",
        profile_label: "M-WRG-II (-F)",
        slave: 5,
        floor_name: "Obergeschoss",
        has_humidity_sensor: true,
        volume_m3: 25,
        surface_temperature_entity: null,
        device_url: "/config/devices/device/dev_bath",
      },
      {
        key: "office",
        name: "Büro",
        profile_label: "M-WRG-S",
        slave: 3,
        floor_name: null,
        has_humidity_sensor: false,
        volume_m3: null,
        surface_temperature_entity: null,
        device_url: "/config/devices/device/dev_office",
      },
    ],
    gateway: {
      connected: true,
      model_id: "BRDG-02EM23",
      sw_version: "65332",
      sw_build_date: "2023-10-18",
      clock_status: "synced",
      free_slot_count: 12,
      free_slaves: [4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16],
      max_units: 15,
      self_test_running: false,
    },
    pairing: null,
    ...overrides,
  };
}

describe("integration-settings-logic", () => {
  it("parses optional localized decimal numbers strictly", () => {
    expect(parseOptionalNumber("")).toBeNull();
    expect(parseOptionalNumber("   ")).toBeNull();
    expect(parseOptionalNumber("140")).toBe(140);
    expect(parseOptionalNumber("140,5")).toBe(140.5);
    expect(parseOptionalNumber("0.5")).toBe(0.5);
    expect(parseOptionalNumber(".75")).toBe(0.75);
    expect(parseOptionalNumber("abc")).toBe("invalid");
    expect(parseOptionalNumber("12e3")).toBe("invalid");
    // Overflow to Infinity -> invalid
    expect(parseOptionalNumber(`1${"0".repeat(400)}`)).toBe("invalid");
  });

  it("builds draft from payload with existing room_order, null outdoor sensor, and non-finite numbers", () => {
    const payload = makePayload({
      room_order: ["office", "bath"],
      outdoor_temperature_entity: null,
      living_area_m2: Number.NaN,
    });
    const draft = draftFromPayload(payload);
    expect(draft.room_order).toEqual(["office", "bath", "living"]);
    expect(draft.outdoor_temperature_entity).toBe("");
    expect(draft.living_area_m2).toBe("");
    expect(draft.surface_temperature_entities).toEqual({
      living: "sensor.wall_living",
      bath: "",
    });
  });

  it("moves room order items safely and respects bounds", () => {
    expect(moveRoomOrderItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
    expect(moveRoomOrderItem(["a", "b", "c"], -1, 1)).toEqual(["a", "b", "c"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 5, -1)).toEqual(["a", "b", "c"]);
  });

  it("previews room order across all sort modes including empty rooms, ties, and floor_and_name", () => {
    const emptyPayload = makePayload({ rooms: [] });
    expect(orderedDraftRooms(emptyPayload, draftFromPayload(emptyPayload))).toEqual([]);

    const payload = makePayload({
      room_sort_mode: "slave",
      rooms: [
        {
          key: "z_none",
          name: "Zimmer",
          profile_label: "M-WRG-II",
          slave: 6,
          floor_name: null,
          has_humidity_sensor: false,
          volume_m3: null,
          surface_temperature_entity: null,
          device_url: null,
        },
        {
          key: "a_none",
          name: "Abstellraum",
          profile_label: "M-WRG-II",
          slave: 4,
          floor_name: null,
          has_humidity_sensor: false,
          volume_m3: null,
          surface_temperature_entity: null,
          device_url: null,
        },
        {
          key: "og_bath",
          name: "Bad",
          profile_label: "M-WRG-II (-F)",
          slave: 5,
          floor_name: "Obergeschoss",
          has_humidity_sensor: true,
          volume_m3: 25,
          surface_temperature_entity: null,
          device_url: null,
        },
        {
          key: "eg_living_2",
          name: "Wohnzimmer",
          profile_label: "M-WRG-II (-FC)",
          slave: 3,
          floor_name: "Erdgeschoss",
          has_humidity_sensor: true,
          volume_m3: 60,
          surface_temperature_entity: null,
          device_url: null,
        },
        {
          key: "eg_living_1",
          name: "Wohnzimmer",
          profile_label: "M-WRG-II (-FC)",
          slave: 2,
          floor_name: "Erdgeschoss",
          has_humidity_sensor: true,
          volume_m3: 80,
          surface_temperature_entity: null,
          device_url: null,
        },
        {
          key: "eg_kitchen",
          name: "Küche",
          profile_label: "M-WRG-II (-F)",
          slave: 2,
          floor_name: "Erdgeschoss",
          has_humidity_sensor: true,
          volume_m3: 30,
          surface_temperature_entity: null,
          device_url: null,
        },
      ],
    });
    const base = draftFromPayload(payload);

    // Same sort mode as payload returns copy in payload order
    expect(orderedDraftRooms(payload, base).map((r) => r.key)).toEqual(
      payload.rooms.map((r) => r.key),
    );

    // floor_and_name sorts floors first (Erdgeschoss before Obergeschoss), then name, then slave, then floorless
    expect(
      orderedDraftRooms(payload, { ...base, room_sort_mode: "floor_and_name" }).map((r) => r.key),
    ).toEqual(["eg_kitchen", "eg_living_1", "eg_living_2", "og_bath", "a_none", "z_none"]);

    // name sorts by name with slave tie-breaker
    expect(
      orderedDraftRooms(payload, { ...base, room_sort_mode: "name" }).map((r) => r.key),
    ).toEqual(["a_none", "og_bath", "eg_kitchen", "eg_living_1", "eg_living_2", "z_none"]);

    // slave sorts by slave with key tie-breaker when payload has different sort mode
    const namePayload = makePayload({ room_sort_mode: "name", rooms: payload.rooms });
    expect(
      orderedDraftRooms(namePayload, {
        ...draftFromPayload(namePayload),
        room_sort_mode: "slave",
      }).map((r) => r.key),
    ).toEqual(["eg_kitchen", "eg_living_1", "eg_living_2", "a_none", "og_bath", "z_none"]);

    // custom ignores unknown / duplicate keys and appends remaining rooms
    expect(
      orderedDraftRooms(payload, {
        ...base,
        room_sort_mode: "custom",
        room_order: ["ghost", "og_bath", "og_bath", "z_none"],
      }).map((r) => r.key),
    ).toEqual(["og_bath", "z_none", "a_none", "eg_living_2", "eg_living_1", "eg_kitchen"]);
  });

  it("lists only sensor.* entities with device_class temperature sorted by label", () => {
    expect(listTemperatureSensors(null)).toEqual([]);
    expect(listTemperatureSensors(undefined)).toEqual([]);
    expect(listTemperatureSensors({} as HomeAssistant)).toEqual([]);

    const hass = {
      states: {
        "sensor.broken": null,
        "sensor.zeta": {
          state: "18.5",
          attributes: { device_class: "temperature", friendly_name: "  Außenfühler  " },
        },
        "sensor.alpha": {
          state: "21.0",
          attributes: { device_class: "temperature" },
        },
        "sensor.blank_name": {
          state: "19.0",
          attributes: { device_class: "temperature", friendly_name: "   " },
        },
        "sensor.hum": {
          state: "50",
          attributes: { device_class: "humidity", friendly_name: "Feuchte" },
        },
        "climate.living": {
          state: "heat",
          attributes: { device_class: "temperature", friendly_name: "Heizung" },
        },
      },
    } as unknown as HomeAssistant;

    expect(listTemperatureSensors(hass)).toEqual([
      { entityId: "sensor.zeta", label: "Außenfühler (sensor.zeta)" },
      { entityId: "sensor.alpha", label: "sensor.alpha" },
      { entityId: "sensor.blank_name", label: "sensor.blank_name" },
    ]);
  });

  it("validates bounds, planner ranges, DIN monotonicity, low/high insulation, and planner-only cases", () => {
    const payload = makePayload();
    const draft = draftFromPayload(payload);
    expect(validateIntegrationSettingsDraft(payload, draft)).toEqual([]);

    // Invalid area, room volume, filter days (in custom mode), request rate
    const bad = {
      ...draft,
      living_area_m2: "5",
      planner_moisture_protection_m3h: "120",
      planner_nominal_m3h: "80",
      room_volumes_m3: { ...draft.room_volumes_m3, living: "0", bath: "abc" },
      filter_check_mode: "custom" as const,
      filter_check_days: "10.5",
      max_requests_per_second: "20",
    };
    const errors = validateIntegrationSettingsDraft(payload, bad);
    expect(errors.map((e) => e.kind)).toEqual([
      "living_area",
      "room_volume",
      "room_volume",
      "filter_days",
      "request_rate",
    ]);

    // Planner range errors (invalid / below min / above max)
    const badPlannerRange = {
      ...draft,
      planner_moisture_protection_m3h: "abc",
      planner_reduced_m3h: "0",
      planner_intensive_m3h: "5000",
    };
    expect(
      validateIntegrationSettingsDraft(payload, badPlannerRange).map((e) => [e.field, e.kind]),
    ).toEqual([
      ["planner_moisture_protection_m3h", "planner_range"],
      ["planner_reduced_m3h", "planner_range"],
      ["planner_intensive_m3h", "planner_range"],
    ]);

    // DIN monotonicity with high insulation
    const badOrderHigh = {
      ...draft,
      planner_moisture_protection_m3h: "150",
    };
    expect(validateIntegrationSettingsDraft(payload, badOrderHigh).map((e) => e.kind)).toEqual([
      "planner_order",
    ]);

    // DIN monotonicity with low insulation (fWs = 0.4)
    const badOrderLow = {
      ...draft,
      din_insulation_level: "low" as const,
      planner_reduced_m3h: "40", // below 0.4 * 132.8 = 53.1
    };
    expect(validateIntegrationSettingsDraft(payload, badOrderLow).map((e) => e.kind)).toEqual([
      "planner_order",
    ]);

    // All 4 planner values explicitly provided (bypasses DIN formula interpolation)
    const allPlannersInvalid = {
      ...draft,
      planner_moisture_protection_m3h: "40",
      planner_reduced_m3h: "90",
      planner_nominal_m3h: "80",
      planner_intensive_m3h: "140",
    };
    expect(
      validateIntegrationSettingsDraft(payload, allPlannersInvalid).map((e) => e.kind),
    ).toEqual(["planner_order"]);

    // No living area + partial planners
    const plannerOnlyValid = {
      ...draft,
      living_area_m2: "",
      planner_reduced_m3h: "70",
      planner_nominal_m3h: "110",
    };
    expect(validateIntegrationSettingsDraft(payload, plannerOnlyValid)).toEqual([]);

    // No living area + no planners + missing room_volumes_m3 keys
    const bareDraft = {
      ...draft,
      living_area_m2: "",
      room_volumes_m3: {},
    };
    expect(validateIntegrationSettingsDraft(payload, bareDraft)).toEqual([]);
  });

  it("tracks dirty sections across every field and emits minimal settings patches", () => {
    const payload = makePayload({
      room_order: ["living", "bath"],
      outdoor_temperature_entity: null,
    });
    const base = draftFromPayload(payload);
    expect(computeDraftChanges(payload, base).count).toBe(0);
    expect(buildSettingsPatch(payload, base)).toEqual({});

    // Edit every single setting field
    const edited = {
      ...base,
      show_sidebar_dashboard: false,
      room_sort_mode: "custom" as const,
      room_order: ["bath", "living"], // different length than baseline (3) -> tests _sameStringList length branch
      living_area_m2: "",
      din_insulation_level: "low" as const,
      planner_moisture_protection_m3h: "40",
      planner_reduced_m3h: "80",
      planner_nominal_m3h: "120",
      planner_intensive_m3h: "160",
      outdoor_temperature_entity: "sensor.outdoor_new",
      room_volumes_m3: { living: "80", bath: "25", office: "42,5" },
      surface_temperature_entities: { living: "", bath: "sensor.wall_bath" },
      filter_check_mode: "custom" as const,
      filter_check_days: "120",
      filter_heating_season_hint: false,
      max_requests_per_second: "2,5",
    };
    const diff = computeDraftChanges(payload, edited);
    expect(diff.dirtySections).toEqual(new Set(["dashboard", "physics", "filters", "advanced"]));
    expect(diff.count).toBe(17);
    expect(buildSettingsPatch(payload, edited)).toEqual({
      show_sidebar_dashboard: false,
      room_sort_mode: "custom",
      room_order: ["bath", "living"],
      living_area_m2: null,
      din_insulation_level: "low",
      planner_moisture_protection_m3h: 40,
      planner_reduced_m3h: 80,
      planner_nominal_m3h: 120,
      planner_intensive_m3h: 160,
      outdoor_temperature_entity: "sensor.outdoor_new",
      room_volumes_m3: { office: 42.5 },
      surface_temperature_entities: { living: null, bath: "sensor.wall_bath" },
      filter_check_mode: "custom",
      filter_check_days: 120,
      filter_heating_season_hint: false,
      max_requests_per_second: 2.5,
    });

    // Already in custom mode with empty payload.room_order and reordered items (same length, different elements)
    const customPayload = makePayload({ room_sort_mode: "custom", room_order: [] });
    const customBase = draftFromPayload(customPayload);
    expect(computeDraftChanges(customPayload, customBase).count).toBe(0);
    const reordered = {
      ...customBase,
      room_order: ["bath", "living", "office"],
      outdoor_temperature_entity: "",
    };
    expect(computeDraftChanges(customPayload, reordered).dirtySections).toEqual(
      new Set(["dashboard", "physics"]),
    );
    expect(buildSettingsPatch(customPayload, reordered)).toEqual({
      room_order: ["bath", "living", "office"],
      outdoor_temperature_entity: null,
    });

    // Invalid numeric values mark dirty in computeDraftChanges but are omitted from buildSettingsPatch
    const invalidNumericDraft = {
      ...base,
      living_area_m2: "bad",
      planner_nominal_m3h: "bad",
      outdoor_temperature_entity: "",
      room_volumes_m3: { living: "bad" }, // missing bath/office exercises ?? "" fallback
      surface_temperature_entities: {}, // missing living/bath exercises ?? "" fallback
      filter_check_mode: "custom" as const,
      filter_check_days: "120.5",
      max_requests_per_second: "bad",
    };
    const invalidDiff = computeDraftChanges(payload, invalidNumericDraft);
    expect(invalidDiff.dirtySections).toEqual(new Set(["physics", "filters", "advanced"]));
    const invalidPatch = buildSettingsPatch(payload, invalidNumericDraft);
    expect(invalidPatch.living_area_m2).toBeUndefined();
    expect(invalidPatch.planner_nominal_m3h).toBeUndefined();
    expect(invalidPatch.filter_check_days).toBeUndefined();
    expect(invalidPatch.max_requests_per_second).toBeUndefined();
    expect(invalidPatch.room_volumes_m3).toEqual({ bath: null });
    expect(invalidPatch.surface_temperature_entities).toEqual({ living: null });
  });

  it("computes DIN nominal preview consistently above, below, and outside bounds", () => {
    expect(Math.round(dinBaseNominal(140) * 10) / 10).toBe(132.8);
    expect(Math.round(dinBaseNominal(250) * 10) / 10).toBe(176.7);
    const payload = makePayload();
    const draft = draftFromPayload(payload);
    expect(previewNominalAirflow(draft)).toBe(132.8);
    expect(previewNominalAirflow({ ...draft, planner_nominal_m3h: "155" })).toBe(155);
    expect(previewNominalAirflow({ ...draft, living_area_m2: "" })).toBeNull();
    expect(previewNominalAirflow({ ...draft, living_area_m2: "5" })).toBeNull();
    expect(previewNominalAirflow({ ...draft, living_area_m2: "1500" })).toBeNull();
  });

  it("computes 4-stage DIN target preview for living area, insulation levels, planner overrides, and invalid inputs", () => {
    const payload = makePayload();
    const draft = draftFromPayload(payload);

    // High insulation (factor 0.30) and low insulation (factor 0.40) at 140 m² (base 132.8)
    expect(previewDinTargets(draft)).toEqual({ fl: 40, rl: 93, nl: 133, il: 173 });
    expect(previewDinTargets({ ...draft, din_insulation_level: "low" })).toEqual({
      fl: 53,
      rl: 93,
      nl: 133,
      il: 173,
    });

    // Partial planner override combined with living area
    expect(
      previewDinTargets({
        ...draft,
        planner_moisture_protection_m3h: "45",
        planner_intensive_m3h: "180",
      }),
    ).toEqual({ fl: 45, rl: 93, nl: 133, il: 180 });

    // All 4 planner values without living area
    expect(
      previewDinTargets({
        ...draft,
        living_area_m2: "",
        planner_moisture_protection_m3h: "35.4",
        planner_reduced_m3h: "75.6",
        planner_nominal_m3h: "110.2",
        planner_intensive_m3h: "145.8",
      }),
    ).toEqual({ fl: 35, rl: 76, nl: 110, il: 146 });

    // Incomplete or invalid drafts return null
    expect(previewDinTargets({ ...draft, living_area_m2: "" })).toBeNull();
    expect(
      previewDinTargets({ ...draft, living_area_m2: "", planner_nominal_m3h: "120" }),
    ).toBeNull();
    expect(previewDinTargets({ ...draft, living_area_m2: "5" })).toBeNull();
    expect(previewDinTargets({ ...draft, living_area_m2: "1200" })).toBeNull();
    expect(previewDinTargets({ ...draft, living_area_m2: "abc" })).toBeNull();
    expect(previewDinTargets({ ...draft, planner_reduced_m3h: "abc" })).toBeNull();
    expect(previewDinTargets({ ...draft, planner_reduced_m3h: "0" })).toBeNull();
    expect(previewDinTargets({ ...draft, planner_intensive_m3h: "5000" })).toBeNull();
    expect(previewDinTargets({ ...draft, planner_moisture_protection_m3h: "150" })).toBeNull();
  });

  it("summarizes configured positive room volumes and returns null when none are valid", () => {
    const payload = makePayload();
    const draft = draftFromPayload(payload);
    expect(previewTotalRoomVolume(payload.rooms, draft)).toEqual({
      totalM3: 105,
      configured: 2,
      total: 3,
    });

    // Fractional volumes round cleanly to 1 decimal; invalid/out-of-range/missing keys are ignored
    expect(
      previewTotalRoomVolume(payload.rooms, {
        ...draft,
        room_volumes_m3: {
          living: "80,4",
          bath: "25,2",
          office: "0",
        },
      }),
    ).toEqual({
      totalM3: 105.6,
      configured: 2,
      total: 3,
    });

    expect(
      previewTotalRoomVolume(payload.rooms, {
        ...draft,
        room_volumes_m3: { living: "abc", bath: "2500" },
      }),
    ).toBeNull();
    expect(previewTotalRoomVolume([], draft)).toBeNull();
  });

  it("ignores hidden filter_check_days when filter_check_mode is off or half_year", () => {
    const payload = makePayload({ filter_check_mode: "half_year", filter_check_days: 182 });
    const base = draftFromPayload(payload);

    // Entering an invalid custom day count and returning to half_year/off must not block saving
    // unrelated settings or mark filters dirty.
    for (const mode of ["half_year", "off"] as const) {
      for (const badDays of ["10", "", "10.5", "999"]) {
        const draft = {
          ...base,
          living_area_m2: "155",
          filter_check_mode: mode,
          filter_check_days: badDays,
        };
        expect(validateIntegrationSettingsDraft(payload, draft)).toEqual([]);
        const diff = computeDraftChanges(payload, draft);
        if (mode === "half_year") {
          expect(diff.dirtySections).toEqual(new Set(["physics"]));
          expect(diff.count).toBe(1);
          expect(buildSettingsPatch(payload, draft)).toEqual({ living_area_m2: 155 });
        } else {
          expect(diff.dirtySections).toEqual(new Set(["physics", "filters"]));
          expect(diff.count).toBe(2);
          expect(buildSettingsPatch(payload, draft)).toEqual({
            living_area_m2: 155,
            filter_check_mode: "off",
          });
        }
      }
    }

    // Starting from custom mode, editing to an invalid day value, then switching to half_year
    // clears the validation error and patches only filter_check_mode.
    const customPayload = makePayload({ filter_check_mode: "custom", filter_check_days: 120 });
    const switchedDraft = {
      ...draftFromPayload(customPayload),
      filter_check_days: "5",
      filter_check_mode: "half_year" as const,
    };
    expect(validateIntegrationSettingsDraft(customPayload, switchedDraft)).toEqual([]);
    expect(computeDraftChanges(customPayload, switchedDraft)).toEqual({
      dirtySections: new Set(["filters"]),
      count: 1,
    });
    expect(buildSettingsPatch(customPayload, switchedDraft)).toEqual({
      filter_check_mode: "half_year",
    });

    // While filter_check_mode stays custom, out-of-range days remain rejected.
    const stillCustom = { ...draftFromPayload(customPayload), filter_check_days: "5" };
    expect(validateIntegrationSettingsDraft(customPayload, stillCustom).map((e) => e.kind)).toEqual(
      ["filter_days"],
    );
  });

  it("detects unauthorized integration-settings errors and non-admin HA users", () => {
    expect(isUnauthorizedSettingsError("Unauthorized")).toBe(true);
    expect(isUnauthorizedSettingsError("  Nicht autorisiert. ")).toBe(true);
    expect(isUnauthorizedSettingsError("WS unavailable")).toBe(false);
    expect(isUnauthorizedSettingsError(null)).toBe(false);
    expect(isUnauthorizedSettingsError(undefined)).toBe(false);
    expect(
      isUnauthorizedSettingsError(null, { user: { is_admin: false } } as unknown as HomeAssistant),
    ).toBe(true);
    expect(
      isUnauthorizedSettingsError(null, { user: { is_admin: true } } as unknown as HomeAssistant),
    ).toBe(false);
  });
});
