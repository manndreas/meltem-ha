/**
 * Pure domain logic, comparison-matrix formatting, difference highlighting,
 * profile compatibility checks, and WebSocket payload builders for
 * `meltem-device-config-hub-card`.
 *
 * Kept free of Lit and DOM dependencies so every calculation can be unit-tested
 * directly and verified for prototype-pollution safety.
 */

import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { DEVICE_CONFIG_HUB_CARD_I18N } from "../../generated/i18n/device_config_hub.ts";
import type { DeviceConfigHubUnitPayload } from "../../generated/ws_types.ts";
import { formatInteger, isGermanLang, ownGet } from "../../shared/format.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import type { HassWebSocketMessage } from "../../types.ts";
import type { WidgetCardBaseConfig } from "../base_card.ts";
import { resolveCardLabels, tCard } from "../shared.ts";

export type HubColumnKey = "presets" | "intensive" | "schedule" | "standby";

export interface DeviceConfigHubCardConfig extends WidgetCardBaseConfig {
  readonly entry_id?: string;
  readonly show_header?: boolean;
  readonly room_navigation_enabled?: boolean;
}

export interface FormattedMatrixCell {
  readonly text: string;
  readonly synced: boolean;
}

export interface FormattedScheduleCell {
  readonly text: string;
  readonly tone: "ok" | "muted";
  readonly synced: boolean;
}

export interface FormattedSyncCell {
  readonly text: string;
  readonly isComplete: boolean;
  readonly isOffline: boolean;
  readonly isInitializing?: boolean;
  readonly isMuted?: boolean;
}

export interface AlignTargetInfo {
  readonly key: string;
  readonly name: string;
  readonly profile: string;
  readonly profileLabel: string;
  readonly available: boolean;
  readonly scheduleCompatibilityWarning: boolean;
}

const _KNOWN_DIFF_COLUMNS: Readonly<Record<HubColumnKey, true>> = {
  presets: true,
  intensive: true,
  schedule: true,
  standby: true,
};

/**
 * Capability rank for on-device weekly schedule modes:
 * - `2`: supports CO₂ / automatic + humidity + standard modes (`-FC`, `-FC-VOC`)
 * - `1`: supports humidity + standard modes (`-F`)
 * - `0`: supports standard modes only (plain)
 */
const _PROFILE_SCHEDULE_RANK: Readonly<Record<string, 0 | 1 | 2>> = {
  s_plain: 0,
  ii_plain: 0,
  s_f: 1,
  ii_f: 1,
  s_fc: 2,
  ii_fc: 2,
  ii_fc_voc: 2,
};

function _finiteInt(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) ? Math.round(value) : null;
}

function _minuteUnit(lang: string | null | undefined): string {
  return isGermanLang(lang) ? "Min." : "min";
}

/** Prototype-safe check whether `column` is flagged in `unit.differing_columns`. */
export function isDifferingColumn(
  unit: Pick<DeviceConfigHubUnitPayload, "differing_columns">,
  column: string | null | undefined,
): boolean {
  if (!column || !ownGet(_KNOWN_DIFF_COLUMNS, column)) return false;
  return Array.isArray(unit.differing_columns) && unit.differing_columns.includes(column);
}

/** Count how many configured units differ from the cross-room majority. */
export function countDifferingUnits(
  units: readonly Pick<DeviceConfigHubUnitPayload, "differs_from_majority">[],
): number {
  let count = 0;
  for (const unit of units) {
    if (unit.differs_from_majority === true) count += 1;
  }
  return count;
}

/** Keep `currentKey` selected if still present in `units`, otherwise fall back to `units[0]`. */
export function resolveSelectedUnitKey(
  units: readonly Pick<DeviceConfigHubUnitPayload, "key">[],
  currentKey: string | null | undefined,
): string | null {
  if (units.length === 0) return null;
  if (typeof currentKey === "string" && currentKey.trim().length > 0) {
    if (units.some((u) => u.key === currentKey)) return currentKey;
  }
  return units[0].key;
}

/** Find a hub unit by `key` safely, returning `null` when absent. */
export function findHubUnit(
  units: readonly DeviceConfigHubUnitPayload[],
  key: string | null | undefined,
): DeviceConfigHubUnitPayload | null {
  if (typeof key !== "string" || !key) return null;
  return units.find((u) => u.key === key) ?? null;
}

/** Format the `Low / Med / High` keypad presets cell (e.g. `10 / 30 / 60 m³/h`). */
export function formatPresetsCell(
  unit: Pick<DeviceConfigHubUnitPayload, "low_airflow" | "medium_airflow" | "high_airflow">,
  lang: string | null | undefined,
): FormattedMatrixCell {
  const low = _finiteInt(unit.low_airflow);
  const med = _finiteInt(unit.medium_airflow);
  const high = _finiteInt(unit.high_airflow);
  if (low === null && med === null && high === null) {
    return { text: "—", synced: false };
  }
  const common = resolveCardLabels(COMMON_UI_I18N, lang);
  const parts = [low, med, high].map((v) => (v === null ? "—" : formatInteger(v, lang)));
  return {
    text: `${parts.join(" / ")}\u00a0${common.m3h_unit}`,
    synced: true,
  };
}

/** Format the `Intensive` airflow & duration cell (e.g. `100 m³/h · 15 min`). */
export function formatIntensiveCell(
  unit: Pick<DeviceConfigHubUnitPayload, "intensive_airflow" | "intensive_duration">,
  lang: string | null | undefined,
): FormattedMatrixCell {
  const flow = _finiteInt(unit.intensive_airflow);
  const dur = _finiteInt(unit.intensive_duration);
  if (flow === null && dur === null) {
    return { text: "—", synced: false };
  }
  const common = resolveCardLabels(COMMON_UI_I18N, lang);
  const minUnit = _minuteUnit(lang);
  const parts: string[] = [];
  if (flow !== null) {
    parts.push(`${formatInteger(flow, lang)}\u00a0${common.m3h_unit}`);
  }
  if (dur !== null) {
    parts.push(`${formatInteger(dur, lang)}\u00a0${minUnit}`);
  }
  return { text: parts.join(" · "), synced: true };
}

/** Format the `Schedule` active/count cell (`On · 3 pts`, `Off · 0 pts`, or `Not synced`). */
export function formatScheduleCell(
  unit: Pick<
    DeviceConfigHubUnitPayload,
    "schedule_synced" | "time_program_active" | "schedule_count"
  >,
  lang: string | null | undefined,
): FormattedScheduleCell {
  if (!unit.schedule_synced) {
    return {
      text: tCard(DEVICE_CONFIG_HUB_CARD_I18N, lang, "schedule_unsynced"),
      tone: "muted",
      synced: false,
    };
  }
  const count = Math.max(0, _finiteInt(unit.schedule_count) ?? 0);
  const active = unit.time_program_active === true;
  return {
    text: tCard(
      DEVICE_CONFIG_HUB_CARD_I18N,
      lang,
      active ? "schedule_active_count" : "schedule_inactive_count",
      { count: formatInteger(count, lang) },
    ),
    tone: active ? "ok" : "muted",
    synced: true,
  };
}

/** Format the `Standby / Buzzer` summary cell (`Flaps closed · Buzzer on`). */
export function formatStandbyCell(
  unit: Pick<
    DeviceConfigHubUnitPayload,
    "standby_close_flaps" | "filter_buzzer_enabled" | "standby_pause_time"
  >,
  lang: string | null | undefined,
): FormattedMatrixCell {
  const parts: string[] = [];
  if (typeof unit.standby_close_flaps === "boolean") {
    parts.push(
      tCard(
        DEVICE_CONFIG_HUB_CARD_I18N,
        lang,
        unit.standby_close_flaps ? "standby_flaps_on" : "standby_flaps_off",
      ),
    );
  }
  if (typeof unit.filter_buzzer_enabled === "boolean") {
    parts.push(
      tCard(
        DEVICE_CONFIG_HUB_CARD_I18N,
        lang,
        unit.filter_buzzer_enabled ? "buzzer_on" : "buzzer_off",
      ),
    );
  }
  if (parts.length === 0) {
    const pause = _finiteInt(unit.standby_pause_time);
    if (pause !== null) {
      parts.push(`${formatInteger(pause, lang)}\u00a0${_minuteUnit(lang)}`);
    }
  }
  if (parts.length === 0) {
    return { text: "—", synced: false };
  }
  return { text: parts.join(" · "), synced: true };
}

/** Format the `Sync status` count cell (`26/26`, `Initializing…`, or `Unavailable`). */
export function formatSyncStatusCell(
  unit: Pick<DeviceConfigHubUnitPayload, "synced_tag_count" | "total_tag_count" | "available"> & {
    readonly initializing?: boolean;
  },
  lang: string | null | undefined,
  gatewayOffline = false,
): FormattedSyncCell {
  const synced = Math.max(0, _finiteInt(unit.synced_tag_count) ?? 0);
  const total = Math.max(0, _finiteInt(unit.total_tag_count) ?? 0);
  const isComplete = total > 0 && synced >= total;
  if (!unit.available) {
    if (gatewayOffline) {
      return {
        text:
          total > 0
            ? tCard(DEVICE_CONFIG_HUB_CARD_I18N, lang, "sync_counts", {
                synced: formatInteger(synced, lang),
                total: formatInteger(total, lang),
              })
            : "—",
        isComplete: false,
        isOffline: false,
        isMuted: true,
      };
    }
    if (unit.initializing === true) {
      return {
        text: tCard(COMMON_UI_I18N, lang, "initializing"),
        isComplete: false,
        isOffline: false,
        isInitializing: true,
        isMuted: true,
      };
    }
    return {
      text: tCard(COMMON_UI_I18N, lang, "unavailable"),
      isComplete: false,
      isOffline: true,
    };
  }
  if (total === 0) {
    return { text: "—", isComplete: false, isOffline: false };
  }
  return {
    text: tCard(DEVICE_CONFIG_HUB_CARD_I18N, lang, "sync_counts", {
      synced: formatInteger(synced, lang),
      total: formatInteger(total, lang),
    }),
    isComplete,
    isOffline: false,
  };
}

/** Prototype-safe lookup of a profile's schedule capability tier (`0`, `1`, or `2`). */
export function profileScheduleRank(profile: string | null | undefined): 0 | 1 | 2 {
  return ownGet(_PROFILE_SCHEDULE_RANK, profile) ?? 0;
}

/**
 * Return `true` when copying a weekly schedule from `referenceProfile` to
 * `targetProfile` may omit sensor modes unsupported by the target profile.
 */
export function hasScheduleProfileCompatibilityWarning(
  referenceProfile: string | null | undefined,
  targetProfile: string | null | undefined,
): boolean {
  return profileScheduleRank(referenceProfile) > profileScheduleRank(targetProfile);
}

/** Build the ordered list of align targets (all units excluding `referenceKey`). */
export function resolveAlignTargets(
  units: readonly DeviceConfigHubUnitPayload[],
  referenceKey: string | null | undefined,
): AlignTargetInfo[] {
  const refUnit = findHubUnit(units, referenceKey);
  if (!refUnit) return [];
  const targets: AlignTargetInfo[] = [];
  for (const unit of units) {
    if (unit.key === refUnit.key) continue;
    targets.push({
      key: unit.key,
      name: unit.name,
      profile: unit.profile,
      profileLabel: unit.profile_label,
      available: unit.available,
      scheduleCompatibilityWarning: hasScheduleProfileCompatibilityWarning(
        refUnit.profile,
        unit.profile,
      ),
    });
  }
  return targets;
}

/** Build the WebSocket request for syncing all units' device settings and schedules. */
export function buildSyncAllPayload(
  entryId: string | null | undefined,
  lang: string,
): HassWebSocketMessage {
  const msg: HassWebSocketMessage = {
    type: WS_COMMANDS.syncDeviceSettings,
    include_schedule: true,
    language: lang,
  };
  if (entryId) {
    msg.entry_id = entryId;
  }
  return msg;
}

/** Build a single-target WebSocket request to copy persistent device settings. */
export function buildAlignSettingsPayload(
  sourceUnit: string,
  targetUnit: string,
  entryId: string | null | undefined,
  lang: string,
): HassWebSocketMessage {
  const msg: HassWebSocketMessage = {
    type: WS_COMMANDS.copyDeviceSettings,
    source_unit: sourceUnit,
    target_units: [targetUnit],
    language: lang,
  };
  if (entryId) {
    msg.entry_id = entryId;
  }
  return msg;
}

/** Build a single-target WebSocket request to copy the weekly schedule. */
export function buildAlignSchedulePayload(
  sourceUnit: string,
  targetUnit: string,
  entryId: string | null | undefined,
  lang: string,
): HassWebSocketMessage {
  const msg: HassWebSocketMessage = {
    type: WS_COMMANDS.copySchedule,
    source_unit: sourceUnit,
    target_units: [targetUnit],
    language: lang,
  };
  if (entryId) {
    msg.entry_id = entryId;
  }
  return msg;
}

/** Format a localized toast summary for `meltem_ventilation/sync_device_settings` results. */
export function formatSyncAllSummary(
  result: unknown,
  fallbackRooms: number,
  lang: string | null | undefined,
): string {
  const record =
    result !== null && typeof result === "object" && !Array.isArray(result)
      ? (result as Record<string, unknown>)
      : null;
  const rawTags = record ? ownGet(record, "synced_tags") : undefined;
  const rawRooms = record ? ownGet(record, "synced_rooms") : undefined;
  const tags = typeof rawTags === "number" && Number.isFinite(rawTags) ? Math.max(0, rawTags) : 0;
  const rooms = Array.isArray(rawRooms) ? rawRooms.length : Math.max(0, fallbackRooms);
  return tCard(DEVICE_CONFIG_HUB_CARD_I18N, lang, "toast_synced_all", {
    tags: formatInteger(tags, lang),
    rooms: formatInteger(rooms, lang),
  });
}
