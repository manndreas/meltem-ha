import { describe, expect, it } from "vitest";

import {
  buildSettingsPatch,
  computeDraftChanges,
  dinBaseNominal,
  draftFromPayload,
  listTemperatureSensors,
  moveRoomOrderItem,
  orderedDraftRooms,
  parseOptionalNumber,
  previewNominalAirflow,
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
        slave: 2,
        floor_name: "Erdgeschoss",
        has_humidity_sensor: true,
        volume_m3: 80,
        surface_temperature_entity: "sensor.wall_living",
      },
      {
        key: "bath",
        name: "Badezimmer",
        slave: 5,
        floor_name: "Obergeschoss",
        has_humidity_sensor: true,
        volume_m3: 25,
        surface_temperature_entity: null,
      },
      {
        key: "office",
        name: "Büro",
        slave: 3,
        floor_name: null,
        has_humidity_sensor: false,
        volume_m3: null,
        surface_temperature_entity: null,
      },
    ],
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
    expect(parseOptionalNumber("abc")).toBe("invalid");
    expect(parseOptionalNumber("12e3")).toBe("invalid");
  });

  it("moves room order items safely and respects bounds", () => {
    expect(moveRoomOrderItem(["a", "b", "c"], 1, -1)).toEqual(["b", "a", "c"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 1, 1)).toEqual(["a", "c", "b"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 0, -1)).toEqual(["a", "b", "c"]);
    expect(moveRoomOrderItem(["a", "b", "c"], 2, 1)).toEqual(["a", "b", "c"]);
  });

  it("previews room order across sort modes", () => {
    const payload = makePayload();
    const base = draftFromPayload(payload);
    expect(orderedDraftRooms(payload, base).map((r) => r.key)).toEqual([
      "living",
      "bath",
      "office",
    ]);
    expect(
      orderedDraftRooms(payload, { ...base, room_sort_mode: "name" }).map((r) => r.key),
    ).toEqual(["bath", "office", "living"]);
    expect(
      orderedDraftRooms(payload, { ...base, room_sort_mode: "slave" }).map((r) => r.key),
    ).toEqual(["living", "office", "bath"]);
    expect(
      orderedDraftRooms(payload, {
        ...base,
        room_sort_mode: "custom",
        room_order: ["office", "living"],
      }).map((r) => r.key),
    ).toEqual(["office", "living", "bath"]);
  });

  it("lists only sensor.* entities with device_class temperature sorted by label", () => {
    const hass = {
      states: {
        "sensor.zeta": {
          state: "18.5",
          attributes: { device_class: "temperature", friendly_name: "Außenfühler" },
        },
        "sensor.alpha": {
          state: "21.0",
          attributes: { device_class: "temperature" },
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
    ]);
  });

  it("validates bounds and DIN monotonicity FL <= RL <= NL <= IL", () => {
    const payload = makePayload();
    const draft = draftFromPayload(payload);
    expect(validateIntegrationSettingsDraft(payload, draft)).toEqual([]);

    const bad = {
      ...draft,
      living_area_m2: "5",
      planner_moisture_protection_m3h: "120",
      planner_nominal_m3h: "80",
      room_volumes_m3: { ...draft.room_volumes_m3, living: "0" },
      filter_check_days: "10",
      max_requests_per_second: "20",
    };
    const errors = validateIntegrationSettingsDraft(payload, bad);
    expect(errors.map((e) => e.kind)).toEqual([
      "living_area",
      "room_volume",
      "filter_days",
      "request_rate",
    ]);

    const badOrder = {
      ...draft,
      planner_moisture_protection_m3h: "150",
    };
    expect(validateIntegrationSettingsDraft(payload, badOrder).map((e) => e.kind)).toEqual([
      "planner_order",
    ]);
  });

  it("tracks dirty sections and emits minimal settings patches", () => {
    const payload = makePayload();
    const base = draftFromPayload(payload);
    expect(computeDraftChanges(payload, base).count).toBe(0);
    expect(buildSettingsPatch(payload, base)).toEqual({});

    const edited = {
      ...base,
      room_sort_mode: "custom" as const,
      room_order: ["bath", "living", "office"],
      living_area_m2: "",
      outdoor_temperature_entity: "",
      room_volumes_m3: { ...base.room_volumes_m3, office: "42,5" },
      surface_temperature_entities: { ...base.surface_temperature_entities, living: "" },
      filter_check_mode: "custom" as const,
      filter_check_days: "120",
      max_requests_per_second: "2,5",
    };
    const diff = computeDraftChanges(payload, edited);
    expect(diff.dirtySections).toEqual(new Set(["dashboard", "physics", "filters", "advanced"]));
    expect(diff.count).toBe(9);
    expect(buildSettingsPatch(payload, edited)).toEqual({
      room_sort_mode: "custom",
      room_order: ["bath", "living", "office"],
      living_area_m2: null,
      outdoor_temperature_entity: null,
      room_volumes_m3: { office: 42.5 },
      surface_temperature_entities: { living: null },
      filter_check_mode: "custom",
      filter_check_days: 120,
      max_requests_per_second: 2.5,
    });
  });

  it("computes DIN nominal preview consistently above and below 210 m²", () => {
    expect(Math.round(dinBaseNominal(140) * 10) / 10).toBe(132.8);
    expect(Math.round(dinBaseNominal(250) * 10) / 10).toBe(176.7);
    const payload = makePayload();
    const draft = draftFromPayload(payload);
    expect(previewNominalAirflow(draft)).toBe(132.8);
    expect(previewNominalAirflow({ ...draft, planner_nominal_m3h: "155" })).toBe(155);
  });
});
