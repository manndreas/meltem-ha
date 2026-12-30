import { describe, expect, it } from "vitest";

import {
  buildAlignSchedulePayload,
  buildAlignSettingsPayload,
  buildSyncAllPayload,
  countDifferingUnits,
  findHubUnit,
  formatIntensiveCell,
  formatPresetsCell,
  formatScheduleCell,
  formatStandbyCell,
  formatSyncAllSummary,
  formatSyncStatusCell,
  hasScheduleProfileCompatibilityWarning,
  isDifferingColumn,
  profileScheduleRank,
  resolveAlignTargets,
  resolveSelectedUnitKey,
} from "../src/cards/device_config_hub/device-config-hub-logic.ts";
import { WS_COMMANDS } from "../src/shared/ws_commands.ts";
import { makeDeviceConfigHubUnit } from "./helpers/fixtures.ts";

describe("device-config-hub-logic pure helpers", () => {
  it("formats presets, intensive, schedule, standby, and sync-status cells in EN and DE", () => {
    const syncedUnit = makeDeviceConfigHubUnit({
      key: "slave_2",
      name: "Living room",
      low_airflow: 10,
      medium_airflow: 30,
      high_airflow: 60,
      intensive_airflow: 100,
      intensive_duration: 15,
      schedule_synced: true,
      time_program_active: true,
      schedule_count: 4,
      standby_close_flaps: true,
      filter_buzzer_enabled: false,
      synced_tag_count: 29,
      total_tag_count: 29,
    });

    expect(formatPresetsCell(syncedUnit, "en")).toEqual({
      text: "10 / 30 / 60\u00a0m³/h",
      synced: true,
    });
    expect(formatPresetsCell(syncedUnit, "de")).toEqual({
      text: "10 / 30 / 60\u00a0m³/h",
      synced: true,
    });
    expect(
      formatPresetsCell({ low_airflow: null, medium_airflow: null, high_airflow: null }, "en"),
    ).toEqual({ text: "—", synced: false });
    expect(
      formatPresetsCell({ low_airflow: 10, medium_airflow: null, high_airflow: 60 }, "en"),
    ).toEqual({ text: "10 / — / 60\u00a0m³/h", synced: true });

    expect(formatIntensiveCell(syncedUnit, "en")).toEqual({
      text: "100\u00a0m³/h · 15\u00a0min",
      synced: true,
    });
    expect(formatIntensiveCell(syncedUnit, "de")).toEqual({
      text: "100\u00a0m³/h · 15\u00a0Min.",
      synced: true,
    });
    expect(formatIntensiveCell({ intensive_airflow: 80, intensive_duration: null }, "en")).toEqual({
      text: "80\u00a0m³/h",
      synced: true,
    });
    expect(formatIntensiveCell({ intensive_airflow: null, intensive_duration: 20 }, "de")).toEqual({
      text: "20\u00a0Min.",
      synced: true,
    });
    expect(
      formatIntensiveCell({ intensive_airflow: null, intensive_duration: null }, "en"),
    ).toEqual({ text: "—", synced: false });

    expect(formatScheduleCell(syncedUnit, "en")).toEqual({
      text: "On · 4 pts",
      tone: "ok",
      synced: true,
    });
    expect(formatScheduleCell(syncedUnit, "de")).toEqual({
      text: "Ein · 4\u00a0Pkt.",
      tone: "ok",
      synced: true,
    });
    expect(
      formatScheduleCell(
        { schedule_synced: true, time_program_active: false, schedule_count: 0 },
        "en",
      ),
    ).toEqual({
      text: "Off · 0 pts",
      tone: "muted",
      synced: true,
    });
    expect(
      formatScheduleCell(
        { schedule_synced: false, time_program_active: null, schedule_count: 0 },
        "de",
      ),
    ).toEqual({
      text: "Nicht synchronisiert",
      tone: "muted",
      synced: false,
    });

    expect(formatStandbyCell(syncedUnit, "en")).toEqual({
      text: "Flaps closed · Buzzer off",
      synced: true,
    });
    expect(formatStandbyCell(syncedUnit, "de")).toEqual({
      text: "Klappen zu · Summer aus",
      synced: true,
    });
    expect(
      formatStandbyCell(
        { standby_close_flaps: false, filter_buzzer_enabled: true, standby_pause_time: 60 },
        "en",
      ),
    ).toEqual({
      text: "Flaps open · Buzzer on",
      synced: true,
    });
    expect(
      formatStandbyCell(
        { standby_close_flaps: null, filter_buzzer_enabled: null, standby_pause_time: 45 },
        "de",
      ),
    ).toEqual({
      text: "45\u00a0Min.",
      synced: true,
    });
    expect(
      formatStandbyCell(
        { standby_close_flaps: null, filter_buzzer_enabled: null, standby_pause_time: null },
        "en",
      ),
    ).toEqual({ text: "—", synced: false });

    expect(formatSyncStatusCell(syncedUnit, "en")).toEqual({
      text: "29/29",
      isComplete: true,
      isOffline: false,
    });
    expect(
      formatSyncStatusCell({ synced_tag_count: 14, total_tag_count: 29, available: true }, "en"),
    ).toEqual({
      text: "14/29",
      isComplete: false,
      isOffline: false,
    });
    expect(
      formatSyncStatusCell({ synced_tag_count: 0, total_tag_count: 0, available: true }, "en"),
    ).toEqual({
      text: "—",
      isComplete: false,
      isOffline: false,
    });
    expect(
      formatSyncStatusCell({ synced_tag_count: 29, total_tag_count: 29, available: false }, "de"),
    ).toEqual({
      text: "Nicht verfügbar",
      isComplete: false,
      isOffline: true,
    });
  });

  it("tracks differing columns, unit selection fallback, and align target compatibility", () => {
    const units = [
      makeDeviceConfigHubUnit({
        key: "slave_2",
        name: "Living room",
        profile: "ii_fc",
        profile_label: "M-WRG-II (-FC)",
        differs_from_majority: false,
        differing_columns: [],
      }),
      makeDeviceConfigHubUnit({
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profile_label: "M-WRG-II (-F)",
        differs_from_majority: true,
        differing_columns: ["presets", "intensive"],
      }),
      makeDeviceConfigHubUnit({
        key: "slave_4",
        name: "Bath",
        profile: "s_plain",
        profile_label: "M-WRG-S",
        available: false,
        differs_from_majority: true,
        differing_columns: ["standby"],
      }),
    ];

    expect(countDifferingUnits(units)).toBe(2);
    expect(isDifferingColumn(units[1], "presets")).toBe(true);
    expect(isDifferingColumn(units[1], "intensive")).toBe(true);
    expect(isDifferingColumn(units[1], "schedule")).toBe(false);
    expect(isDifferingColumn(units[1], "unknown_col")).toBe(false);
    expect(isDifferingColumn(units[1], null)).toBe(false);

    expect(resolveSelectedUnitKey([], "slave_2")).toBeNull();
    expect(resolveSelectedUnitKey(units, null)).toBe("slave_2");
    expect(resolveSelectedUnitKey(units, "missing")).toBe("slave_2");
    expect(resolveSelectedUnitKey(units, "slave_3")).toBe("slave_3");

    expect(findHubUnit(units, "slave_3")?.name).toBe("Bedroom");
    expect(findHubUnit(units, "missing")).toBeNull();
    expect(findHubUnit(units, null)).toBeNull();

    expect(profileScheduleRank("ii_fc_voc")).toBe(2);
    expect(profileScheduleRank("s_f")).toBe(1);
    expect(profileScheduleRank("ii_plain")).toBe(0);
    expect(hasScheduleProfileCompatibilityWarning("ii_fc", "ii_f")).toBe(true);
    expect(hasScheduleProfileCompatibilityWarning("ii_f", "s_plain")).toBe(true);
    expect(hasScheduleProfileCompatibilityWarning("ii_plain", "ii_fc")).toBe(false);
    expect(hasScheduleProfileCompatibilityWarning("ii_fc", "ii_fc_voc")).toBe(false);

    const targets = resolveAlignTargets(units, "slave_2");
    expect(targets).toEqual([
      {
        key: "slave_3",
        name: "Bedroom",
        profile: "ii_f",
        profileLabel: "M-WRG-II (-F)",
        available: true,
        scheduleCompatibilityWarning: true,
      },
      {
        key: "slave_4",
        name: "Bath",
        profile: "s_plain",
        profileLabel: "M-WRG-S",
        available: false,
        scheduleCompatibilityWarning: true,
      },
    ]);
    expect(resolveAlignTargets(units, "missing")).toEqual([]);
  });

  it("builds sync-all and per-target align WS payloads and formats sync summaries", () => {
    expect(buildSyncAllPayload("e1", "en")).toEqual({
      type: WS_COMMANDS.syncDeviceSettings,
      include_schedule: true,
      entry_id: "e1",
      language: "en",
    });
    expect(buildSyncAllPayload(null, "de")).toEqual({
      type: WS_COMMANDS.syncDeviceSettings,
      include_schedule: true,
      language: "de",
    });

    expect(buildAlignSettingsPayload("slave_2", "slave_3", "e1", "en")).toEqual({
      type: WS_COMMANDS.copyDeviceSettings,
      source_unit: "slave_2",
      target_units: ["slave_3"],
      entry_id: "e1",
      language: "en",
    });
    expect(buildAlignSettingsPayload("slave_2", "slave_3", null, "de")).toEqual({
      type: WS_COMMANDS.copyDeviceSettings,
      source_unit: "slave_2",
      target_units: ["slave_3"],
      language: "de",
    });

    expect(buildAlignSchedulePayload("slave_2", "slave_3", "e1", "en")).toEqual({
      type: WS_COMMANDS.copySchedule,
      source_unit: "slave_2",
      target_units: ["slave_3"],
      entry_id: "e1",
      language: "en",
    });
    expect(buildAlignSchedulePayload("slave_2", "slave_3", undefined, "de")).toEqual({
      type: WS_COMMANDS.copySchedule,
      source_unit: "slave_2",
      target_units: ["slave_3"],
      language: "de",
    });

    expect(
      formatSyncAllSummary({ synced_tags: 52, synced_rooms: ["slave_2", "slave_3"] }, 1, "en"),
    ).toBe("Synced 52 settings across 2 rooms");
    expect(
      formatSyncAllSummary({ synced_tags: 52, synced_rooms: ["slave_2", "slave_3"] }, 1, "de"),
    ).toBe("52 Einstellungen in 2 Räumen synchronisiert");
    expect(formatSyncAllSummary(null, 3, "en")).toBe("Synced 0 settings across 3 rooms");
    expect(formatSyncAllSummary({ synced_tags: Number.NaN, synced_rooms: "bad" }, 2, "en")).toBe(
      "Synced 0 settings across 2 rooms",
    );
    expect(
      formatScheduleCell(
        { schedule_synced: true, time_program_active: false, schedule_count: Number.NaN },
        "en",
      ),
    ).toEqual({ text: "Off · 0 pts", tone: "muted", synced: true });
    expect(
      formatSyncStatusCell(
        { synced_tag_count: Number.NaN, total_tag_count: Number.NaN, available: true },
        "en",
      ),
    ).toEqual({ text: "—", isComplete: false, isOffline: false });
  });
});
