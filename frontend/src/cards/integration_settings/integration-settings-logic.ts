/**
 * Pure draft state, room-order helpers, sensor discovery, and validation logic
 * for `custom:meltem-integration-settings-card`.
 */

import { ownGet, ownSet } from "../../shared/format.ts";
import type {
  DinInsulationLevelKind,
  FilterCheckModeKind,
  HomeAssistant,
  IntegrationSettingsPayload,
  IntegrationSettingsRoomPayload,
  RoomSortModeKind,
} from "../../types.ts";

export type IntegrationSettingsLayout = "compact" | "workspace";

export interface IntegrationSettingsCardConfig {
  readonly type?: string;
  readonly entry_id?: string;
  readonly show_header?: boolean;
  readonly layout?: IntegrationSettingsLayout;
  readonly room_navigation_enabled?: boolean;
  readonly show_support_links?: boolean;
  readonly language?: string;
}

export type IntegrationSettingsSectionId = "dashboard" | "physics" | "filters" | "advanced";

export const INTEGRATION_SETTINGS_SECTIONS: readonly IntegrationSettingsSectionId[] = [
  "dashboard",
  "physics",
  "filters",
  "advanced",
];

export const ROOM_SORT_MODES: readonly RoomSortModeKind[] = [
  "floor_and_name",
  "name",
  "slave",
  "custom",
];

export const FILTER_CHECK_MODES: readonly FilterCheckModeKind[] = ["off", "half_year", "custom"];

export const MIN_LIVING_AREA_M2 = 10;
export const MAX_LIVING_AREA_M2 = 1000;
export const MIN_PLANNER_AIRFLOW_M3H = 1;
export const MAX_PLANNER_AIRFLOW_M3H = 2000;
export const MIN_ROOM_VOLUME_M3 = 1;
export const MAX_ROOM_VOLUME_M3 = 2000;
export const MIN_FILTER_CHECK_DAYS = 30;
export const MAX_FILTER_CHECK_DAYS = 330;

const _DIN_STANDARD_AREA_MAX_M2 = 210;
const _DIN_BASE_AT_MAX_AREA = 164.3;
const _DIN_SLOPE_AT_MAX_AREA = 0.31;

export interface IntegrationSettingsDraft {
  readonly show_sidebar_dashboard: boolean;
  readonly room_sort_mode: RoomSortModeKind;
  readonly room_order: readonly string[];
  readonly living_area_m2: string;
  readonly din_insulation_level: DinInsulationLevelKind;
  readonly planner_moisture_protection_m3h: string;
  readonly planner_reduced_m3h: string;
  readonly planner_nominal_m3h: string;
  readonly planner_intensive_m3h: string;
  readonly outdoor_temperature_entity: string;
  readonly room_volumes_m3: Readonly<Record<string, string>>;
  readonly surface_temperature_entities: Readonly<Record<string, string>>;
  readonly filter_check_mode: FilterCheckModeKind;
  readonly filter_check_days: string;
  readonly filter_heating_season_hint: boolean;
  readonly max_requests_per_second: string;
}

export interface TemperatureSensorOption {
  readonly entityId: string;
  readonly label: string;
}

export type ValidationErrorKind =
  | "living_area"
  | "planner_range"
  | "planner_order"
  | "room_volume"
  | "filter_days"
  | "request_rate";

export interface IntegrationSettingsValidationError {
  readonly section: IntegrationSettingsSectionId;
  readonly field: string;
  readonly kind: ValidationErrorKind;
  readonly roomName?: string;
}

function _numToInput(value: number | null | undefined): string {
  if (typeof value !== "number" || !Number.isFinite(value)) return "";
  return String(value);
}

/** Parse a user-typed optional decimal number (accepting `.` or `,`). */
export function parseOptionalNumber(raw: string): number | null | "invalid" {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const normalized = trimmed.replace(",", ".");
  if (!/^[+-]?(?:\d+\.?\d*|\.\d+)$/.test(normalized)) {
    return "invalid";
  }
  const value = Number(normalized);
  return Number.isFinite(value) ? value : "invalid";
}

/** Build a fresh editable draft from a server payload. */
export function draftFromPayload(payload: IntegrationSettingsPayload): IntegrationSettingsDraft {
  const volumes: Record<string, string> = {};
  const surfaces: Record<string, string> = {};
  for (const room of payload.rooms) {
    ownSet(volumes, room.key, _numToInput(room.volume_m3));
    if (room.has_humidity_sensor) {
      ownSet(surfaces, room.key, room.surface_temperature_entity ?? "");
    }
  }
  const roomOrder =
    payload.room_order.length > 0
      ? [
          ...payload.room_order,
          ...payload.rooms
            .map((room) => room.key)
            .filter((key) => !payload.room_order.includes(key)),
        ]
      : payload.rooms.map((room) => room.key);

  return {
    show_sidebar_dashboard: payload.show_sidebar_dashboard,
    room_sort_mode: payload.room_sort_mode,
    room_order: roomOrder,
    living_area_m2: _numToInput(payload.living_area_m2),
    din_insulation_level: payload.din_insulation_level,
    planner_moisture_protection_m3h: _numToInput(payload.planner_moisture_protection_m3h),
    planner_reduced_m3h: _numToInput(payload.planner_reduced_m3h),
    planner_nominal_m3h: _numToInput(payload.planner_nominal_m3h),
    planner_intensive_m3h: _numToInput(payload.planner_intensive_m3h),
    outdoor_temperature_entity: payload.outdoor_temperature_entity ?? "",
    room_volumes_m3: volumes,
    surface_temperature_entities: surfaces,
    filter_check_mode: payload.filter_check_mode,
    filter_check_days: String(payload.filter_check_days),
    filter_heating_season_hint: payload.filter_heating_season_hint,
    max_requests_per_second: _numToInput(payload.max_requests_per_second),
  };
}

/** Return a new array with item at `index` swapped by `delta` (`-1` or `+1`). */
export function moveRoomOrderItem(
  order: readonly string[],
  index: number,
  delta: -1 | 1,
): string[] {
  const nextIndex = index + delta;
  if (index < 0 || index >= order.length || nextIndex < 0 || nextIndex >= order.length) {
    return [...order];
  }
  const copy = [...order];
  const item = copy[index];
  copy[index] = copy[nextIndex];
  copy[nextIndex] = item;
  return copy;
}

const _UNAUTHORIZED_MESSAGES: ReadonlySet<string> = new Set(["unauthorized", "nicht autorisiert"]);

/**
 * Return true when an integration-settings widget error or HA user object indicates
 * that the current viewer lacks administrator privileges required for the settings WS API.
 */
export function isUnauthorizedSettingsError(
  error: string | null | undefined,
  hass?: HomeAssistant | null,
): boolean {
  if (hass?.user?.is_admin === false) {
    return true;
  }
  if (typeof error !== "string") {
    return false;
  }
  const normalized = error.trim().toLowerCase().replace(/\.+$/, "");
  return _UNAUTHORIZED_MESSAGES.has(normalized);
}

/** Return rooms ordered according to the current draft sort mode for live preview. */
export function orderedDraftRooms(
  payload: IntegrationSettingsPayload,
  draft: IntegrationSettingsDraft,
): IntegrationSettingsRoomPayload[] {
  if (payload.rooms.length === 0) return [];
  if (draft.room_sort_mode === "custom") {
    const byKey = new Map(payload.rooms.map((room) => [room.key, room]));
    const ordered: IntegrationSettingsRoomPayload[] = [];
    for (const key of draft.room_order) {
      const match = byKey.get(key);
      if (match) {
        ordered.push(match);
        byKey.delete(key);
      }
    }
    for (const remaining of byKey.values()) {
      ordered.push(remaining);
    }
    return ordered;
  }
  if (draft.room_sort_mode === payload.room_sort_mode) {
    return [...payload.rooms];
  }
  if (draft.room_sort_mode === "slave") {
    return [...payload.rooms].sort((a, b) => a.slave - b.slave || a.key.localeCompare(b.key));
  }
  if (draft.room_sort_mode === "name") {
    return [...payload.rooms].sort(
      (a, b) =>
        a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.slave - b.slave,
    );
  }
  return [...payload.rooms].sort((a, b) => {
    const aHas = a.floor_name ? 0 : 1;
    const bHas = b.floor_name ? 0 : 1;
    if (aHas !== bHas) return aHas - bHas;
    if (a.floor_name && b.floor_name) {
      const floorCmp = a.floor_name.localeCompare(b.floor_name, undefined, { sensitivity: "base" });
      if (floorCmp !== 0) return floorCmp;
    }
    return a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || a.slave - b.slave;
  });
}

/** Collect Home Assistant `sensor.*` entities with `device_class: "temperature"`. */
export function listTemperatureSensors(
  hass: HomeAssistant | null | undefined,
): TemperatureSensorOption[] {
  const states = hass?.states;
  if (!states) return [];
  const options: TemperatureSensorOption[] = [];
  for (const [entityId, state] of Object.entries(states)) {
    if (!state || !entityId.startsWith("sensor.")) continue;
    const deviceClass = state.attributes?.device_class;
    if (deviceClass !== "temperature") continue;
    const friendly =
      typeof state.attributes?.friendly_name === "string"
        ? state.attributes.friendly_name.trim()
        : "";
    options.push({
      entityId,
      label: friendly ? `${friendly} (${entityId})` : entityId,
    });
  }
  options.sort((a, b) => a.label.localeCompare(b.label, undefined, { sensitivity: "base" }));
  return options;
}

export interface DinTargetPreview {
  readonly fl: number;
  readonly rl: number;
  readonly nl: number;
  readonly il: number;
}

export interface RoomVolumeSummary {
  readonly totalM3: number;
  readonly configured: number;
  readonly total: number;
}

/** Compute the DIN 1946-6 base nominal airflow in m³/h for a living area in m². */
export function dinBaseNominal(livingAreaM2: number): number {
  if (livingAreaM2 <= _DIN_STANDARD_AREA_MAX_M2) {
    return -0.002 * livingAreaM2 * livingAreaM2 + 1.15 * livingAreaM2 + 11.0;
  }
  return (
    _DIN_BASE_AT_MAX_AREA + _DIN_SLOPE_AT_MAX_AREA * (livingAreaM2 - _DIN_STANDARD_AREA_MAX_M2)
  );
}

function _computeDinLevels(
  area: number | null,
  insulation: DinInsulationLevelKind,
  planners: readonly [number | null, number | null, number | null, number | null],
): readonly [number | null, number | null, number | null, number | null] {
  const [pFl, pRl, pNl, pIl] = planners;
  if (typeof area === "number" && !(pFl !== null && pRl !== null && pNl !== null && pIl !== null)) {
    const base = dinBaseNominal(area);
    const fWs = insulation === "low" ? 0.4 : 0.3;
    return [
      pFl ?? Math.round(fWs * base * 10) / 10,
      pRl ?? Math.round(0.7 * base * 10) / 10,
      pNl ?? Math.round(base * 10) / 10,
      pIl ?? Math.round(1.3 * base * 10) / 10,
    ];
  }
  return [pFl, pRl, pNl, pIl];
}

/** Compute rounded 4-stage DIN 1946-6 target airflows for live form preview, or null if incomplete/invalid. */
export function previewDinTargets(draft: IntegrationSettingsDraft): DinTargetPreview | null {
  const area = parseOptionalNumber(draft.living_area_m2);
  if (
    area === "invalid" ||
    (area !== null && (area < MIN_LIVING_AREA_M2 || area > MAX_LIVING_AREA_M2))
  ) {
    return null;
  }
  const rawPlanners = [
    draft.planner_moisture_protection_m3h,
    draft.planner_reduced_m3h,
    draft.planner_nominal_m3h,
    draft.planner_intensive_m3h,
  ] as const;
  const parsed: (number | null)[] = [];
  for (const raw of rawPlanners) {
    const val = parseOptionalNumber(raw);
    if (
      val === "invalid" ||
      (val !== null && (val < MIN_PLANNER_AIRFLOW_M3H || val > MAX_PLANNER_AIRFLOW_M3H))
    ) {
      return null;
    }
    parsed.push(val);
  }
  const [fl, rl, nl, il] = _computeDinLevels(
    area,
    draft.din_insulation_level,
    parsed as [number | null, number | null, number | null, number | null],
  );
  if (fl === null || rl === null || nl === null || il === null) return null;
  if (fl > rl || rl > nl || nl > il) return null;
  return {
    fl: Math.round(fl),
    rl: Math.round(rl),
    nl: Math.round(nl),
    il: Math.round(il),
  };
}

/** Sum valid configured room volumes across `previewRooms`, or null when none are configured. */
export function previewTotalRoomVolume(
  previewRooms: readonly IntegrationSettingsRoomPayload[],
  draft: IntegrationSettingsDraft,
): RoomVolumeSummary | null {
  let sum = 0;
  let configured = 0;
  for (const room of previewRooms) {
    const raw = ownGet(draft.room_volumes_m3, room.key) ?? "";
    const parsed = parseOptionalNumber(raw);
    if (
      typeof parsed === "number" &&
      parsed >= MIN_ROOM_VOLUME_M3 &&
      parsed <= MAX_ROOM_VOLUME_M3
    ) {
      sum += parsed;
      configured += 1;
    }
  }
  if (configured === 0) return null;
  return {
    totalM3: Math.round(sum * 10) / 10,
    configured,
    total: previewRooms.length,
  };
}

/** Resolve preview nominal airflow from the current draft for section summaries. */
export function previewNominalAirflow(draft: IntegrationSettingsDraft): number | null {
  const plannerNl = parseOptionalNumber(draft.planner_nominal_m3h);
  if (typeof plannerNl === "number" && plannerNl >= MIN_PLANNER_AIRFLOW_M3H) {
    return Math.round(plannerNl * 10) / 10;
  }
  const area = parseOptionalNumber(draft.living_area_m2);
  if (typeof area === "number" && area >= MIN_LIVING_AREA_M2 && area <= MAX_LIVING_AREA_M2) {
    return Math.round(dinBaseNominal(area) * 10) / 10;
  }
  return null;
}

function _sameOptionalNumber(raw: string, baseline: number | null): boolean {
  const parsed = parseOptionalNumber(raw);
  if (parsed === "invalid") return false;
  if (parsed === null && baseline === null) return true;
  if (parsed === null || baseline === null) return false;
  return Math.abs(parsed - baseline) < 1e-6;
}

function _sameStringList(a: readonly string[], b: readonly string[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i += 1) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

/** Compute which sections have unsaved changes and total changed field count. */
export function computeDraftChanges(
  payload: IntegrationSettingsPayload,
  draft: IntegrationSettingsDraft,
): { readonly dirtySections: ReadonlySet<IntegrationSettingsSectionId>; readonly count: number } {
  const dirty = new Set<IntegrationSettingsSectionId>();
  let count = 0;

  if (draft.show_sidebar_dashboard !== payload.show_sidebar_dashboard) {
    dirty.add("dashboard");
    count += 1;
  }
  if (draft.room_sort_mode !== payload.room_sort_mode) {
    dirty.add("dashboard");
    count += 1;
  }
  const baselineOrder =
    payload.room_order.length > 0
      ? [
          ...payload.room_order,
          ...payload.rooms
            .map((room) => room.key)
            .filter((key) => !payload.room_order.includes(key)),
        ]
      : payload.rooms.map((room) => room.key);
  if (draft.room_sort_mode === "custom" && !_sameStringList(draft.room_order, baselineOrder)) {
    dirty.add("dashboard");
    count += 1;
  }

  if (!_sameOptionalNumber(draft.living_area_m2, payload.living_area_m2)) {
    dirty.add("physics");
    count += 1;
  }
  if (draft.din_insulation_level !== payload.din_insulation_level) {
    dirty.add("physics");
    count += 1;
  }
  if (
    !_sameOptionalNumber(
      draft.planner_moisture_protection_m3h,
      payload.planner_moisture_protection_m3h,
    )
  ) {
    dirty.add("physics");
    count += 1;
  }
  if (!_sameOptionalNumber(draft.planner_reduced_m3h, payload.planner_reduced_m3h)) {
    dirty.add("physics");
    count += 1;
  }
  if (!_sameOptionalNumber(draft.planner_nominal_m3h, payload.planner_nominal_m3h)) {
    dirty.add("physics");
    count += 1;
  }
  if (!_sameOptionalNumber(draft.planner_intensive_m3h, payload.planner_intensive_m3h)) {
    dirty.add("physics");
    count += 1;
  }
  if (draft.outdoor_temperature_entity.trim() !== (payload.outdoor_temperature_entity ?? "")) {
    dirty.add("physics");
    count += 1;
  }
  for (const room of payload.rooms) {
    const rawVol = ownGet(draft.room_volumes_m3, room.key) ?? "";
    if (!_sameOptionalNumber(rawVol, room.volume_m3)) {
      dirty.add("physics");
      count += 1;
    }
    if (room.has_humidity_sensor) {
      const rawSurf = (ownGet(draft.surface_temperature_entities, room.key) ?? "").trim();
      if (rawSurf !== (room.surface_temperature_entity ?? "")) {
        dirty.add("physics");
        count += 1;
      }
    }
  }

  if (draft.filter_check_mode !== payload.filter_check_mode) {
    dirty.add("filters");
    count += 1;
  }
  if (
    draft.filter_check_mode === "custom" &&
    !_sameOptionalNumber(draft.filter_check_days, payload.filter_check_days)
  ) {
    dirty.add("filters");
    count += 1;
  }
  if (draft.filter_heating_season_hint !== payload.filter_heating_season_hint) {
    dirty.add("filters");
    count += 1;
  }

  if (!_sameOptionalNumber(draft.max_requests_per_second, payload.max_requests_per_second)) {
    dirty.add("advanced");
    count += 1;
  }

  return { dirtySections: dirty, count };
}

/** Validate the full draft before saving; mirrors backend rules. */
export function validateIntegrationSettingsDraft(
  payload: IntegrationSettingsPayload,
  draft: IntegrationSettingsDraft,
): IntegrationSettingsValidationError[] {
  const errors: IntegrationSettingsValidationError[] = [];

  const area = parseOptionalNumber(draft.living_area_m2);
  const validArea =
    area === null ||
    (area !== "invalid" && area >= MIN_LIVING_AREA_M2 && area <= MAX_LIVING_AREA_M2);
  if (!validArea) {
    errors.push({ section: "physics", field: "living_area_m2", kind: "living_area" });
  }

  const plannerEntries: ReadonlyArray<readonly [string, string]> = [
    ["planner_moisture_protection_m3h", draft.planner_moisture_protection_m3h],
    ["planner_reduced_m3h", draft.planner_reduced_m3h],
    ["planner_nominal_m3h", draft.planner_nominal_m3h],
    ["planner_intensive_m3h", draft.planner_intensive_m3h],
  ];
  const parsedPlanners: (number | null)[] = [];
  let plannersValid = true;
  for (const [field, raw] of plannerEntries) {
    const val = parseOptionalNumber(raw);
    if (
      val === "invalid" ||
      (val !== null && (val < MIN_PLANNER_AIRFLOW_M3H || val > MAX_PLANNER_AIRFLOW_M3H))
    ) {
      errors.push({ section: "physics", field, kind: "planner_range" });
      plannersValid = false;
      parsedPlanners.push(null);
    } else {
      parsedPlanners.push(val);
    }
  }

  if (validArea && plannersValid) {
    const levels = _computeDinLevels(
      typeof area === "number" ? area : null,
      draft.din_insulation_level,
      parsedPlanners as [number | null, number | null, number | null, number | null],
    );
    const provided = levels.filter((v): v is number => v !== null);
    for (let i = 0; i < provided.length - 1; i += 1) {
      if (provided[i] > provided[i + 1]) {
        errors.push({ section: "physics", field: "planner_order", kind: "planner_order" });
        break;
      }
    }
  }

  for (const room of payload.rooms) {
    const rawVol = ownGet(draft.room_volumes_m3, room.key) ?? "";
    const parsedVol = parseOptionalNumber(rawVol);
    if (
      parsedVol === "invalid" ||
      (parsedVol !== null && (parsedVol < MIN_ROOM_VOLUME_M3 || parsedVol > MAX_ROOM_VOLUME_M3))
    ) {
      errors.push({
        section: "physics",
        field: `room_volume_${room.key}`,
        kind: "room_volume",
        roomName: room.name,
      });
    }
  }

  if (draft.filter_check_mode === "custom") {
    const parsedDays = parseOptionalNumber(draft.filter_check_days);
    if (
      typeof parsedDays !== "number" ||
      !Number.isInteger(parsedDays) ||
      parsedDays < MIN_FILTER_CHECK_DAYS ||
      parsedDays > MAX_FILTER_CHECK_DAYS
    ) {
      errors.push({ section: "filters", field: "filter_check_days", kind: "filter_days" });
    }
  }

  const parsedRate = parseOptionalNumber(draft.max_requests_per_second);
  if (
    typeof parsedRate !== "number" ||
    parsedRate < payload.min_requests_per_second ||
    parsedRate > payload.max_requests_per_second_limit
  ) {
    errors.push({ section: "advanced", field: "max_requests_per_second", kind: "request_rate" });
  }

  return errors;
}

/** Build a minimal validated patch object containing only modified settings. */
export function buildSettingsPatch(
  payload: IntegrationSettingsPayload,
  draft: IntegrationSettingsDraft,
): Record<string, unknown> {
  const patch: Record<string, unknown> = {};

  if (draft.show_sidebar_dashboard !== payload.show_sidebar_dashboard) {
    patch.show_sidebar_dashboard = draft.show_sidebar_dashboard;
  }
  const baselineOrder =
    payload.room_order.length > 0
      ? [
          ...payload.room_order,
          ...payload.rooms
            .map((room) => room.key)
            .filter((key) => !payload.room_order.includes(key)),
        ]
      : payload.rooms.map((room) => room.key);
  if (draft.room_sort_mode !== payload.room_sort_mode) {
    patch.room_sort_mode = draft.room_sort_mode;
  }
  if (
    draft.room_sort_mode === "custom" &&
    (draft.room_sort_mode !== payload.room_sort_mode ||
      !_sameStringList(draft.room_order, baselineOrder))
  ) {
    patch.room_order = [...draft.room_order];
  }

  if (!_sameOptionalNumber(draft.living_area_m2, payload.living_area_m2)) {
    const val = parseOptionalNumber(draft.living_area_m2);
    if (val !== "invalid") patch.living_area_m2 = val;
  }
  if (draft.din_insulation_level !== payload.din_insulation_level) {
    patch.din_insulation_level = draft.din_insulation_level;
  }
  const plannerPairs: ReadonlyArray<readonly [keyof IntegrationSettingsPayload, string]> = [
    ["planner_moisture_protection_m3h", draft.planner_moisture_protection_m3h],
    ["planner_reduced_m3h", draft.planner_reduced_m3h],
    ["planner_nominal_m3h", draft.planner_nominal_m3h],
    ["planner_intensive_m3h", draft.planner_intensive_m3h],
  ];
  for (const [key, raw] of plannerPairs) {
    const baseline = payload[key] as number | null;
    if (!_sameOptionalNumber(raw, baseline)) {
      const val = parseOptionalNumber(raw);
      if (val !== "invalid") patch[key] = val;
    }
  }
  const trimmedOutdoor = draft.outdoor_temperature_entity.trim();
  if (trimmedOutdoor !== (payload.outdoor_temperature_entity ?? "")) {
    patch.outdoor_temperature_entity = trimmedOutdoor || null;
  }

  const changedVolumes: Record<string, number | null> = {};
  const changedSurfaces: Record<string, string | null> = {};
  for (const room of payload.rooms) {
    const rawVol = ownGet(draft.room_volumes_m3, room.key) ?? "";
    if (!_sameOptionalNumber(rawVol, room.volume_m3)) {
      const parsedVol = parseOptionalNumber(rawVol);
      if (parsedVol !== "invalid") {
        ownSet(changedVolumes, room.key, parsedVol);
      }
    }
    if (room.has_humidity_sensor) {
      const rawSurf = (ownGet(draft.surface_temperature_entities, room.key) ?? "").trim();
      if (rawSurf !== (room.surface_temperature_entity ?? "")) {
        ownSet(changedSurfaces, room.key, rawSurf || null);
      }
    }
  }
  if (Object.keys(changedVolumes).length > 0) {
    patch.room_volumes_m3 = changedVolumes;
  }
  if (Object.keys(changedSurfaces).length > 0) {
    patch.surface_temperature_entities = changedSurfaces;
  }

  if (draft.filter_check_mode !== payload.filter_check_mode) {
    patch.filter_check_mode = draft.filter_check_mode;
  }
  if (
    draft.filter_check_mode === "custom" &&
    !_sameOptionalNumber(draft.filter_check_days, payload.filter_check_days)
  ) {
    const parsedDays = parseOptionalNumber(draft.filter_check_days);
    if (typeof parsedDays === "number" && Number.isInteger(parsedDays)) {
      patch.filter_check_days = parsedDays;
    }
  }
  if (draft.filter_heating_season_hint !== payload.filter_heating_season_hint) {
    patch.filter_heating_season_hint = draft.filter_heating_season_hint;
  }

  if (!_sameOptionalNumber(draft.max_requests_per_second, payload.max_requests_per_second)) {
    const parsedRate = parseOptionalNumber(draft.max_requests_per_second);
    if (typeof parsedRate === "number") {
      patch.max_requests_per_second = parsedRate;
    }
  }

  return patch;
}

/**
 * 3-way merge of an incoming backend payload (`nextPayload`) into an active
 * local draft (`draft`) relative to the last synced baseline (`baseline`).
 *
 * Fields unchanged by the user (`draft === baseline`) adopt fresh backend values;
 * user-edited fields (`draft !== baseline`) remain intact.
 */
export function mergeDraftWithPayload(
  baseline: IntegrationSettingsPayload,
  nextPayload: IntegrationSettingsPayload,
  draft: IntegrationSettingsDraft,
): IntegrationSettingsDraft {
  const baseDraft = draftFromPayload(baseline);
  const nextDraft = draftFromPayload(nextPayload);

  const pickScalar = <K extends keyof IntegrationSettingsDraft>(
    key: K,
  ): IntegrationSettingsDraft[K] => (draft[key] === baseDraft[key] ? nextDraft[key] : draft[key]);

  const orderChangedByUser =
    draft.room_sort_mode === "custom" &&
    (draft.room_order.length !== baseDraft.room_order.length ||
      draft.room_order.some((k, idx) => k !== baseDraft.room_order[idx]));

  let mergedOrder: readonly string[];
  if (orderChangedByUser) {
    const validKeys = new Set(nextPayload.rooms.map((r) => r.key));
    const kept = draft.room_order.filter((k) => validKeys.has(k));
    const keptSet = new Set(kept);
    const added = nextDraft.room_order.filter((k) => !keptSet.has(k));
    mergedOrder = [...kept, ...added];
  } else {
    mergedOrder = nextDraft.room_order;
  }

  const mergedVolumes: Record<string, string> = {};
  const mergedSurfaces: Record<string, string> = {};
  for (const room of nextPayload.rooms) {
    const key = room.key;
    const baseVol = ownGet(baseDraft.room_volumes_m3, key);
    const draftVol = ownGet(draft.room_volumes_m3, key);
    const nextVol = ownGet(nextDraft.room_volumes_m3, key) ?? "";
    ownSet(
      mergedVolumes,
      key,
      draftVol !== undefined && baseVol !== undefined && draftVol !== baseVol ? draftVol : nextVol,
    );

    if (room.has_humidity_sensor) {
      const baseSurf = ownGet(baseDraft.surface_temperature_entities, key);
      const draftSurf = ownGet(draft.surface_temperature_entities, key);
      const nextSurf = ownGet(nextDraft.surface_temperature_entities, key) ?? "";
      ownSet(
        mergedSurfaces,
        key,
        draftSurf !== undefined && baseSurf !== undefined && draftSurf !== baseSurf
          ? draftSurf
          : nextSurf,
      );
    }
  }

  return {
    show_sidebar_dashboard: pickScalar("show_sidebar_dashboard"),
    room_sort_mode: pickScalar("room_sort_mode"),
    room_order: mergedOrder,
    living_area_m2: pickScalar("living_area_m2"),
    din_insulation_level: pickScalar("din_insulation_level"),
    planner_moisture_protection_m3h: pickScalar("planner_moisture_protection_m3h"),
    planner_reduced_m3h: pickScalar("planner_reduced_m3h"),
    planner_nominal_m3h: pickScalar("planner_nominal_m3h"),
    planner_intensive_m3h: pickScalar("planner_intensive_m3h"),
    outdoor_temperature_entity: pickScalar("outdoor_temperature_entity"),
    room_volumes_m3: mergedVolumes,
    surface_temperature_entities: mergedSurfaces,
    filter_check_mode: pickScalar("filter_check_mode"),
    filter_check_days: pickScalar("filter_check_days"),
    filter_heating_season_hint: pickScalar("filter_heating_season_hint"),
    max_requests_per_second: pickScalar("max_requests_per_second"),
  };
}

/** Return true when `candidateIso` parses to an older UTC instant than `referenceIso`. */
export function isOlderServerTimestamp(candidateIso: string, referenceIso: string): boolean {
  const candidateMs = Date.parse(candidateIso);
  const referenceMs = Date.parse(referenceIso);
  if (Number.isFinite(candidateMs) && Number.isFinite(referenceMs)) {
    return candidateMs < referenceMs;
  }
  return candidateIso < referenceIso;
}

export interface ParsedWorkspaceHash {
  readonly node: string;
  readonly subpage?: string;
}

/** Parse a Settings Workspace URL hash (`#section=physics` or `#section=room&unit=living&page=schedule`). */
export function parseWorkspaceHash(rawHash: string | null | undefined): ParsedWorkspaceHash | null {
  if (!rawHash) return null;
  const trimmed = rawHash.startsWith("#") ? rawHash.slice(1).trim() : rawHash.trim();
  if (!trimmed?.includes("section=")) return null;
  const params = new URLSearchParams(trimmed);
  const section = params.get("section")?.trim();
  if (!section) return null;
  if (section === "room") {
    const unit = params.get("unit")?.trim();
    if (!unit) return null;
    const page = params.get("page")?.trim() || undefined;
    return { node: `room:${unit}`, subpage: page };
  }
  if (
    section === "dashboard" ||
    section === "physics" ||
    section === "filters" ||
    section === "advanced" ||
    section === "hub"
  ) {
    return { node: section };
  }
  return null;
}

/** Build a clean Settings Workspace URL hash for the active node and optional room subpage. */
export function buildWorkspaceHash(node: string, subpage?: string): string {
  if (node.startsWith("room:")) {
    const unit = node.slice(5);
    const params = new URLSearchParams();
    params.set("section", "room");
    params.set("unit", unit);
    if (subpage) params.set("page", subpage);
    return `#${params.toString()}`;
  }
  const params = new URLSearchParams();
  params.set("section", node);
  return `#${params.toString()}`;
}
