/**
 * Browser-local `localStorage` persistence for user-toggled dashboard
 * disclosures / accordions (best-effort, zero-throw under private mode or SSR).
 */

const _STORAGE_PREFIX = "meltem_disclosure_v1:";

export interface DisclosureStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

function _resolveStorage(host?: Node | null): DisclosureStorageLike | null {
  try {
    return host?.ownerDocument?.defaultView?.localStorage ?? globalThis.localStorage ?? null;
  } catch {
    return null;
  }
}

/** Return the full `localStorage` key for a persisted disclosure identifier. */
export function disclosureStorageKey(id: string): string {
  return `${_STORAGE_PREFIX}${id}`;
}

/**
 * Load a persisted open/closed boolean for `id`, or `null` when unset,
 * malformed, or storage is unavailable.
 */
export function loadDisclosureOpen(
  id: string,
  host?: Node | null,
  storageOverride?: DisclosureStorageLike | null,
): boolean | null {
  const storage = storageOverride === undefined ? _resolveStorage(host) : storageOverride;
  if (!storage) return null;
  try {
    const raw = storage.getItem(disclosureStorageKey(id));
    if (raw === "1") return true;
    if (raw === "0") return false;
    return null;
  } catch {
    return null;
  }
}

/** Persist an explicit user-toggled open/closed boolean for `id` in `localStorage`. */
export function saveDisclosureOpen(
  id: string,
  open: boolean,
  host?: Node | null,
  storageOverride?: DisclosureStorageLike | null,
): void {
  const storage = storageOverride === undefined ? _resolveStorage(host) : storageOverride;
  if (!storage) return;
  try {
    storage.setItem(disclosureStorageKey(id), open ? "1" : "0");
  } catch {
    // Ignore storage quota or privacy-mode errors.
  }
}
