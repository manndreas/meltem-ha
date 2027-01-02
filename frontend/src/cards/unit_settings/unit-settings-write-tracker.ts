/**
 * Headless Lit `ReactiveController` managing optimistic write overlays (20 s)
 * and transient confirmed write badges (4 s) for `custom:meltem-unit-settings-card`.
 *
 * Key invariants:
 * - Pre-existing `confirmed` write statuses on initial payload load are seeded
 *   silently so freshly opened rooms never flash stale confirmation checkmarks.
 * - While a multi-setting batch save is in flight (`beginBatchSave` ..
 *   `finishBatchSave`), confirmed badges stay visible without starting their
 *   4-second fade timer prematurely; timers start together once the batch ends.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { ownGet, ownSet } from "../../shared/format.ts";
import { unrefTimer } from "../../shared/timer.ts";
import type { UnitSettingsPayload } from "../../types.ts";
import { isTerminalWriteIssue } from "../shared.ts";
import {
  allSettingFields,
  allSwitchFields,
  findField,
  findSwitchField,
  type SettingDraftValue,
  type SettingWrite,
} from "./unit-settings-logic.ts";

const _APPLIED_EXPIRY_MS = 20_000;
const _CONFIRMED_DISPLAY_MS = 4_000;

interface AppliedSettingEntry {
  readonly value: SettingDraftValue;
  readonly preValue: SettingDraftValue | null;
  readonly at: number;
}

export type WriteTrackerHost = ReactiveControllerHost & {
  readonly isConnected: boolean;
};

function _isEffectiveAvailable(
  data: Pick<UnitSettingsPayload, "available" | "gateway_connected">,
): boolean {
  return data.available && data.gateway_connected !== false;
}

export class OptimisticWriteTrackerController implements ReactiveController {
  private readonly _host: WriteTrackerHost;
  private _appliedState: Record<string, AppliedSettingEntry> = {};
  private _visibleConfirmedKeys: ReadonlySet<string> = new Set();
  private _appliedExpiryTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly _confirmedSignatures = new Map<string, string>();
  private readonly _confirmedEpoch = new Map<string, number>();
  private readonly _confirmedTimers = new Map<string, ReturnType<typeof setTimeout>>();
  private _seeded = false;
  private _batchSaving = false;
  private readonly _deferredConfirmedKeys = new Set<string>();

  constructor(host: WriteTrackerHost) {
    this._host = host;
    host.addController(this);
  }

  get visibleConfirmedKeys(): ReadonlySet<string> {
    return this._visibleConfirmedKeys;
  }

  isConfirmedVisible(key: string): boolean {
    return this._visibleConfirmedKeys.has(key);
  }

  /** Return a flat map of currently active optimistic values for effective-value lookups. */
  appliedValues(): Record<string, SettingDraftValue> {
    const out: Record<string, SettingDraftValue> = {};
    for (const [key, entry] of Object.entries(this._appliedState)) {
      ownSet(out, key, entry.value);
    }
    return out;
  }

  hostConnected(): void {
    this.pruneExpiredApplied();
  }

  hostDisconnected(): void {
    this.clearTimers(false);
  }

  /**
   * Clear active timers and transient confirmation badges.
   * When `resetAll` is true (unit/config switch), also clears optimistic
   * overlays, confirmation epochs, and initial-load seed state.
   */
  clearTimers(resetAll: boolean): void {
    this._clearAppliedExpiryTimer();
    this._clearConfirmedTimers();
    this._batchSaving = false;
    this._deferredConfirmedKeys.clear();
    const hadVisible = this._visibleConfirmedKeys.size > 0;
    this._visibleConfirmedKeys = new Set();
    let changed = hadVisible;
    if (resetAll) {
      this._confirmedSignatures.clear();
      this._confirmedEpoch.clear();
      this._seeded = false;
      if (Object.keys(this._appliedState).length > 0) {
        this._appliedState = {};
        changed = true;
      }
    }
    if (changed) this._host.requestUpdate();
  }

  /** Sync optimistic overlays and confirmed-badge visibility from a fresh payload. */
  syncFromPayload(payload: UnitSettingsPayload): void {
    this._pruneAppliedFromPayload(payload);
    this._syncConfirmedVisibility(payload);
  }

  /** Mark the start of a batched save for `keys`, bumping epochs and pausing 4 s fade timers. */
  beginBatchSave(keys: Iterable<string>): void {
    this._batchSaving = true;
    this._seeded = true;
    for (const key of keys) {
      this._confirmedEpoch.set(key, (this._confirmedEpoch.get(key) ?? 0) + 1);
      this._confirmedSignatures.delete(key);
    }
  }

  /** Record optimistic overlays for saved `writes` that have not yet settled in `postData`. */
  recordSavedWrites(
    writes: readonly SettingWrite[],
    preValues: Readonly<Record<string, SettingDraftValue | null>>,
    preDataRef: UnitSettingsPayload,
    postData: UnitSettingsPayload | null,
    now = Date.now(),
  ): void {
    const nextApplied = { ...this._appliedState };
    let changed = false;

    for (const write of writes) {
      const liveField = postData?.found
        ? (findField(postData, write.key) ?? findSwitchField(postData, write.key))
        : undefined;
      const preVal = ownGet(preValues, write.key) ?? null;
      const settled =
        postData !== preDataRef &&
        (!postData?.found ||
          !_isEffectiveAvailable(postData) ||
          !liveField?.enabled ||
          isTerminalWriteIssue(liveField.write_status) ||
          liveField.value === write.value ||
          liveField.value !== preVal);
      if (settled) {
        if (Object.hasOwn(nextApplied, write.key)) {
          delete nextApplied[write.key];
          changed = true;
        }
      } else {
        ownSet(nextApplied, write.key, { value: write.value, preValue: preVal, at: now });
        changed = true;
      }
    }

    if (changed) {
      this._appliedState = nextApplied;
      this._host.requestUpdate();
    }
    this._syncAppliedExpiryTimer();
  }

  /** Finish an active batch save and start 4 s hide timers for any badges confirmed during it. */
  finishBatchSave(): void {
    if (!this._batchSaving) return;
    this._batchSaving = false;
    if (this._deferredConfirmedKeys.size === 0) return;
    const keys = [...this._deferredConfirmedKeys];
    this._deferredConfirmedKeys.clear();
    for (const key of keys) {
      if (this._visibleConfirmedKeys.has(key)) {
        this._scheduleHideConfirmed(key);
      }
    }
  }

  pruneExpiredApplied(): void {
    const entries = Object.entries(this._appliedState);
    if (entries.length === 0) return;
    const now = Date.now();
    const expired = entries
      .filter(([, entry]) => now - entry.at >= _APPLIED_EXPIRY_MS)
      .map(([key]) => key);
    if (expired.length > 0) {
      this._deleteAppliedKeys(expired);
    }
    this._syncAppliedExpiryTimer();
  }

  private _pruneAppliedFromPayload(payload: UnitSettingsPayload): void {
    const appliedEntries = Object.entries(this._appliedState);
    if (appliedEntries.length === 0) return;

    const now = Date.now();
    const toDelete: string[] = [];
    for (const [key, entry] of appliedEntries) {
      const numField = findField(payload, key);
      const swField = numField ? undefined : findSwitchField(payload, key);
      const field = numField ?? swField;
      if (
        !_isEffectiveAvailable(payload) ||
        !field?.enabled ||
        field.value === entry.value ||
        field.value !== entry.preValue ||
        isTerminalWriteIssue(field.write_status) ||
        now - entry.at >= _APPLIED_EXPIRY_MS
      ) {
        toDelete.push(key);
      }
    }
    if (toDelete.length > 0) {
      this._deleteAppliedKeys(toDelete);
    }
    this._syncAppliedExpiryTimer();
  }

  private _syncConfirmedVisibility(payload: UnitSettingsPayload): void {
    const activeConfirmed = new Map<string, string>();
    for (const field of allSettingFields(payload)) {
      if (field.write_status === "confirmed") {
        const epoch = this._confirmedEpoch.get(field.key) ?? 0;
        activeConfirmed.set(
          field.key,
          `${epoch}|${String(field.value)}|${field.write_status_detail ?? ""}`,
        );
      }
    }
    for (const field of allSwitchFields(payload)) {
      if (field.write_status === "confirmed") {
        const epoch = this._confirmedEpoch.get(field.key) ?? 0;
        activeConfirmed.set(
          field.key,
          `${epoch}|${String(field.value)}|${field.write_status_detail ?? ""}`,
        );
      }
    }

    // Seed initial confirmed signatures silently on first load so stale badges never flash.
    if (!this._seeded) {
      this._seeded = true;
      for (const [key, sig] of activeConfirmed) {
        this._confirmedSignatures.set(key, sig);
      }
      return;
    }

    let nextVisible: Set<string> | null = null;
    const ensureNext = (): Set<string> => {
      if (!nextVisible) nextVisible = new Set(this._visibleConfirmedKeys);
      return nextVisible;
    };

    for (const key of [...this._confirmedSignatures.keys()]) {
      if (!activeConfirmed.has(key)) {
        this._confirmedSignatures.delete(key);
        this._deferredConfirmedKeys.delete(key);
        const timer = this._confirmedTimers.get(key);
        if (timer !== undefined) {
          clearTimeout(timer);
          this._confirmedTimers.delete(key);
        }
        if (this._visibleConfirmedKeys.has(key)) {
          ensureNext().delete(key);
        }
      }
    }

    for (const [key, sig] of activeConfirmed) {
      if (this._confirmedSignatures.get(key) === sig) continue;
      this._confirmedSignatures.set(key, sig);
      ensureNext().add(key);
      if (this._batchSaving) {
        const prevTimer = this._confirmedTimers.get(key);
        if (prevTimer !== undefined) {
          clearTimeout(prevTimer);
          this._confirmedTimers.delete(key);
        }
        this._deferredConfirmedKeys.add(key);
      } else {
        this._scheduleHideConfirmed(key);
      }
    }

    if (nextVisible) {
      this._visibleConfirmedKeys = nextVisible;
      this._host.requestUpdate();
    }
  }

  private _scheduleHideConfirmed(key: string): void {
    const prevTimer = this._confirmedTimers.get(key);
    if (prevTimer !== undefined) {
      clearTimeout(prevTimer);
    }
    const timer = setTimeout(() => {
      this._confirmedTimers.delete(key);
      if (!this._visibleConfirmedKeys.has(key)) return;
      const updated = new Set(this._visibleConfirmedKeys);
      updated.delete(key);
      this._visibleConfirmedKeys = updated;
      this._host.requestUpdate();
    }, _CONFIRMED_DISPLAY_MS);
    unrefTimer(timer);
    this._confirmedTimers.set(key, timer);
  }

  private _deleteAppliedKeys(keys: Iterable<string>): void {
    const next = { ...this._appliedState };
    let changed = false;
    for (const key of keys) {
      if (Object.hasOwn(next, key)) {
        delete next[key];
        changed = true;
      }
    }
    if (changed) {
      this._appliedState = next;
      this._host.requestUpdate();
    }
  }

  private _clearAppliedExpiryTimer(): void {
    if (this._appliedExpiryTimer !== null) {
      clearTimeout(this._appliedExpiryTimer);
      this._appliedExpiryTimer = null;
    }
  }

  private _clearConfirmedTimers(): void {
    for (const timer of this._confirmedTimers.values()) {
      clearTimeout(timer);
    }
    this._confirmedTimers.clear();
  }

  private _syncAppliedExpiryTimer(): void {
    this._clearAppliedExpiryTimer();
    const entries = Object.values(this._appliedState);
    if (entries.length === 0 || !this._host.isConnected) return;
    const now = Date.now();
    let minRemaining = _APPLIED_EXPIRY_MS;
    for (const entry of entries) {
      const elapsed = now - entry.at;
      minRemaining = Math.min(minRemaining, Math.max(0, _APPLIED_EXPIRY_MS - elapsed));
    }
    this._appliedExpiryTimer = setTimeout(() => {
      this._appliedExpiryTimer = null;
      this.pruneExpiredApplied();
    }, minRemaining + 25);
    unrefTimer(this._appliedExpiryTimer);
  }
}
