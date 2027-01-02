/**
 * Shared pure serialization, sanitization, and backend-conversion helpers for
 * cross-ventilation favorites across House Card and Cross-Ventilation Studio.
 */

import type { CrossVentFavoritePayload } from "../../generated/ws_types.ts";
import { isFiniteNumber } from "../../shared/format.ts";

export interface CrossVentFavoriteRecord {
  readonly id: string;
  readonly name: string;
  readonly supply_units: readonly string[];
  readonly extract_units: readonly string[];
  readonly airflow: number;
  readonly balance_airflow: boolean;
}

export interface FavoritesStorageReadLike {
  getItem(key: string): string | null;
}

export const CROSS_VENT_FAVORITES_STORAGE_PREFIX = "meltem_cross_vent_favorites_v1:";
export const MAX_CROSS_VENT_FAVORITES = 5;
export const MAX_CROSS_VENT_FAVORITE_NAME_LENGTH = 40;
export const DEFAULT_CROSS_VENT_FAVORITE_AIRFLOW = 30;
export const MAX_CROSS_VENT_FAVORITE_AIRFLOW = 100;

function _isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Normalize a string or array of strings into deduplicated non-empty room references. */
export function normalizeFavoriteUnitRefList(raw: unknown): string[] {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed ? [trimmed] : [];
  }
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    seen.add(trimmed);
    out.push(trimmed);
  }
  return out;
}

/** Sanitize a favorite name into a trimmed, bounded label. */
export function sanitizeFavoriteLabel(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw.trim().slice(0, MAX_CROSS_VENT_FAVORITE_NAME_LENGTH).trimEnd();
}

/** Return the per-entry `localStorage` key for browser-local favorites fallback. */
export function crossVentFavoritesStorageKey(entryId: string | null | undefined): string {
  const scope = entryId?.trim() || "default";
  return `${CROSS_VENT_FAVORITES_STORAGE_PREFIX}${scope}`;
}

/** Safely access `globalThis.localStorage` for reading without throwing in private contexts. */
export function safeBrowserReadStorage(): FavoritesStorageReadLike | null {
  try {
    const storage = globalThis.localStorage;
    if (storage && typeof storage.getItem === "function") {
      return storage;
    }
  } catch {
    // Ignore restricted iframe or private-browsing storage denial.
  }
  return null;
}

/**
 * Normalize backend `saved_favorites` payloads from Home Assistant storage into
 * sanitized `CrossVentFavoriteRecord` items.
 */
export function convertBackendCrossVentFavorites(
  rawList: readonly CrossVentFavoritePayload[] | null | undefined,
): CrossVentFavoriteRecord[] {
  if (!Array.isArray(rawList)) return [];
  const out: CrossVentFavoriteRecord[] = [];
  const seenIds = new Set<string>();
  for (const item of rawList) {
    if (!_isPlainRecord(item)) continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name = sanitizeFavoriteLabel(item.name);
    const supplyUnits = normalizeFavoriteUnitRefList(item.supply_rooms);
    const supplyLower = new Set(supplyUnits.map((ref) => ref.toLowerCase()));
    const extractUnits = normalizeFavoriteUnitRefList(item.extract_rooms).filter(
      (ref) => !supplyLower.has(ref.toLowerCase()),
    );
    if (!id || seenIds.has(id) || !name || supplyUnits.length === 0 || extractUnits.length === 0) {
      continue;
    }
    const airflow = isFiniteNumber(item.flow)
      ? Math.min(MAX_CROSS_VENT_FAVORITE_AIRFLOW, Math.max(1, Math.round(item.flow)))
      : DEFAULT_CROSS_VENT_FAVORITE_AIRFLOW;
    seenIds.add(id);
    out.push({
      id,
      name,
      supply_units: supplyUnits,
      extract_units: extractUnits,
      airflow,
      balance_airflow: true,
    });
    if (out.length >= MAX_CROSS_VENT_FAVORITES) break;
  }
  return out;
}

/**
 * Read and sanitize browser-local fallback favorites from `localStorage` when
 * backend `saved_favorites` are not present on a payload.
 */
export function loadLocalCrossVentFavorites(
  entryId: string | null | undefined,
  storage?: FavoritesStorageReadLike | null,
): CrossVentFavoriteRecord[] {
  const store = storage === undefined ? safeBrowserReadStorage() : storage;
  if (!store) return [];
  let raw: string | null;
  try {
    raw = store.getItem(crossVentFavoritesStorageKey(entryId));
  } catch {
    return [];
  }
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];
  const out: CrossVentFavoriteRecord[] = [];
  const seenIds = new Set<string>();
  for (const item of parsed) {
    if (!_isPlainRecord(item)) continue;
    const id = typeof item.id === "string" ? item.id.trim() : "";
    const name = sanitizeFavoriteLabel(item.name);
    const supplyUnits = normalizeFavoriteUnitRefList(item.supply_units);
    const supplyLower = new Set(supplyUnits.map((ref) => ref.toLowerCase()));
    const extractUnits = normalizeFavoriteUnitRefList(item.extract_units).filter(
      (ref) => !supplyLower.has(ref.toLowerCase()),
    );
    if (!id || seenIds.has(id) || !name || supplyUnits.length === 0 || extractUnits.length === 0) {
      continue;
    }
    const airflow = isFiniteNumber(item.airflow)
      ? Math.min(MAX_CROSS_VENT_FAVORITE_AIRFLOW, Math.max(1, Math.round(item.airflow)))
      : DEFAULT_CROSS_VENT_FAVORITE_AIRFLOW;
    const balanceAirflow = typeof item.balance_airflow === "boolean" ? item.balance_airflow : true;
    seenIds.add(id);
    out.push({
      id,
      name,
      supply_units: supplyUnits,
      extract_units: extractUnits,
      airflow,
      balance_airflow: balanceAirflow,
    });
    if (out.length >= MAX_CROSS_VENT_FAVORITES) break;
  }
  return out;
}
