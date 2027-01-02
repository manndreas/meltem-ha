/**
 * Headless Lit `ReactiveController` managing local draft edits, raw numeric
 * typing state, slider drag-cancel snapshots, and blur-gated validation for
 * `custom:meltem-unit-settings-card`.
 *
 * Suppressing premature `< min_value` range errors while the user is actively
 * typing a multi-digit number (before blur, Enter, or Save) eliminates typing
 * layout shift while still blocking saves until every edited field is valid.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { ownGet, ownSet } from "../../shared/format.ts";
import type {
  SettingFieldPayload,
  SwitchSettingFieldPayload,
  UnitSettingsPayload,
} from "../../types.ts";
import {
  computeDirtyKeys,
  effectiveSettingValue,
  effectiveSwitchValue,
  findField,
  isDecimalSettingField,
  normalizeSettingInput,
  parseLocalizedNumber,
  type SettingDraftValue,
  type SettingValidationIssue,
  sectionSettingKeys,
  stepSettingValue,
  type UnitSettingsSectionId,
  VOC_NUMBER_KEYS,
  validateSettingDrafts,
  visibleSectionIds,
} from "./unit-settings-logic.ts";

export class UnitSettingsDraftController implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private _drafts: Record<string, SettingDraftValue> = {};
  private _editingRaw: Record<string, string> = {};
  private _invalidRawKeys: ReadonlySet<string> = new Set();
  private _submitAttempted = false;
  private readonly _editingPreDraft = new Map<string, SettingDraftValue | undefined>();
  private readonly _sliderPreDrag = new Map<string, SettingDraftValue | undefined>();

  constructor(host: ReactiveControllerHost) {
    this._host = host;
    host.addController(this);
  }

  get drafts(): Readonly<Record<string, SettingDraftValue>> {
    return this._drafts;
  }

  get editingRaw(): Readonly<Record<string, string>> {
    return this._editingRaw;
  }

  get invalidRawKeys(): ReadonlySet<string> {
    return this._invalidRawKeys;
  }

  hostDisconnected(): void {
    this.clearTransientEditing();
  }

  /** Clear in-progress raw input and slider drag snapshots without touching committed drafts. */
  clearTransientEditing(): void {
    const changed =
      Object.keys(this._editingRaw).length > 0 ||
      this._invalidRawKeys.size > 0 ||
      this._submitAttempted;
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._submitAttempted = false;
    this._editingPreDraft.clear();
    this._sliderPreDrag.clear();
    if (changed) this._host.requestUpdate();
  }

  /** Discard all unsaved drafts and in-progress raw input state. */
  discardAll(): void {
    this._drafts = {};
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._submitAttempted = false;
    this._editingPreDraft.clear();
    this._sliderPreDrag.clear();
    this._host.requestUpdate();
  }

  /** Remove specific keys from drafts after a successful save batch. */
  removeDraftKeys(keys: Iterable<string>): void {
    const remaining = { ...this._drafts };
    let changed = false;
    for (const key of keys) {
      if (Object.hasOwn(remaining, key)) {
        delete remaining[key];
        changed = true;
      }
    }
    this._submitAttempted = false;
    if (changed) {
      this._drafts = remaining;
      this._host.requestUpdate();
    }
  }

  /** Mark that the user explicitly attempted to save, surfacing any deferred range issues. */
  markSubmitAttempted(): void {
    if (this._submitAttempted) return;
    this._submitAttempted = true;
    this._host.requestUpdate();
  }

  /** Return true when a decimal input currently holds only a lone decimal separator. */
  hasIncompleteRawEdit(): boolean {
    for (const raw of Object.values(this._editingRaw)) {
      const trimmed = raw.trim();
      if (trimmed === "." || trimmed === ",") return true;
    }
    return false;
  }

  /** Return true when any draft, invalid raw text, or incomplete decimal entry is unsaved. */
  hasUnsavedChanges(
    data: UnitSettingsPayload | null | undefined,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): boolean {
    if (this._invalidRawKeys.size > 0 || this.hasIncompleteRawEdit()) return true;
    return data?.found ? computeDirtyKeys(data, this._drafts, applied).length > 0 : false;
  }

  /** Return dirty setting keys for `data` against `applied`. */
  dirtyKeys(
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): readonly string[] {
    return computeDirtyKeys(data, this._drafts, applied);
  }

  /** Return section IDs containing at least one dirty or invalid field. */
  dirtySections(
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): readonly UnitSettingsSectionId[] {
    const dirtySet = new Set(computeDirtyKeys(data, this._drafts, applied));
    for (const key of this._invalidRawKeys) dirtySet.add(key);
    for (const key of Object.keys(this._editingRaw)) {
      const trimmed = ownGet(this._editingRaw, key)?.trim();
      if (trimmed === "." || trimmed === ",") dirtySet.add(key);
    }
    if (dirtySet.size === 0) return [];
    const out: UnitSettingsSectionId[] = [];
    for (const sectionId of visibleSectionIds(data)) {
      if (sectionSettingKeys(data, sectionId).some((k) => dirtySet.has(k))) {
        out.push(sectionId);
      }
    }
    return out;
  }

  /**
   * Compute all validation issues (strict) and visible validation issues (blur-gated).
   *
   * Mid-typing non-negative values below `min_value` (e.g. typing `"8"` on the way
   * to `"800"` in a `400–1600` field) still block saving (`strictIssues`) without
   * flashing an error banner before blur, Enter, or Save (`visibleIssues`).
   */
  computeValidation(
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): {
    readonly strictIssues: readonly SettingValidationIssue[];
    readonly visibleIssues: readonly SettingValidationIssue[];
  } {
    const baseIssues = validateSettingDrafts(data, this._drafts, applied);
    const strictIssues: SettingValidationIssue[] = [...baseIssues];
    const seenOutOfRange = new Set<string>();
    for (const issue of baseIssues) {
      if (issue.kind === "out_of_range") seenOutOfRange.add(issue.fieldKey);
    }
    if (data.can_manage) {
      for (const key of this._invalidRawKeys) {
        if (seenOutOfRange.has(key)) continue;
        const field = findField(data, key);
        if (!field?.enabled) continue;
        strictIssues.push({
          kind: "out_of_range",
          fieldKey: field.key,
          min: field.min_value,
          max: field.max_value,
          unit: field.unit,
        });
      }
    }

    if (this._submitAttempted) {
      return { strictIssues, visibleIssues: strictIssues };
    }

    const visibleIssues = strictIssues.filter((issue) => {
      if (issue.kind !== "out_of_range") return true;
      if (this._invalidRawKeys.has(issue.fieldKey)) return true;
      if (!Object.hasOwn(this._editingRaw, issue.fieldKey)) return true;
      const draftVal = ownGet(this._drafts, issue.fieldKey);
      // Defer premature "< min" errors while typing a valid prefix toward a multi-digit value.
      return !(typeof draftVal === "number" && draftVal >= 0 && draftVal < issue.min);
    });
    return { strictIssues, visibleIssues };
  }

  step(
    field: SettingFieldPayload,
    direction: -1 | 1,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    this._clearEditingKey(field.key);
    const current = effectiveSettingValue(field, this._drafts, applied);
    const next = stepSettingValue(field, current, direction);
    this.setDraftValue(field.key, field.value, next, applied);
  }

  applyQuickChip(
    field: SettingFieldPayload,
    value: number,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    this._clearEditingKey(field.key);
    this.setDraftValue(field.key, field.value, normalizeSettingInput(field, value), applied);
  }

  sliderPreview(
    field: SettingFieldPayload,
    value: number,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    if (!this._sliderPreDrag.has(field.key)) {
      this._sliderPreDrag.set(
        field.key,
        Object.hasOwn(this._drafts, field.key) ? ownGet(this._drafts, field.key) : undefined,
      );
    }
    const next = normalizeSettingInput(field, value);
    this.setDraftValue(field.key, field.value, next, applied);
  }

  sliderCommit(
    field: SettingFieldPayload,
    value: number,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    this._sliderPreDrag.delete(field.key);
    const next = normalizeSettingInput(field, value);
    this.setDraftValue(field.key, field.value, next, applied);
  }

  sliderCancel(field: SettingFieldPayload): void {
    if (!this._sliderPreDrag.has(field.key)) return;
    const prev = this._sliderPreDrag.get(field.key);
    this._sliderPreDrag.delete(field.key);
    const nextDrafts = { ...this._drafts };
    if (prev === undefined) {
      delete nextDrafts[field.key];
    } else {
      ownSet(nextDrafts, field.key, prev);
    }
    this._drafts = nextDrafts;
    this._host.requestUpdate();
  }

  toggleSwitch(
    field: SwitchSettingFieldPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    const current = effectiveSwitchValue(field, this._drafts, applied);
    const nextValue = !(current ?? false);
    this.setDraftValue(field.key, field.value, nextValue, applied);
    if (field.key === "two_sensor_voc_enabled" && !nextValue) {
      const nextDrafts = { ...this._drafts };
      let draftsChanged = false;
      for (const vocKey of VOC_NUMBER_KEYS) {
        this._clearEditingKey(vocKey);
        this._sliderPreDrag.delete(vocKey);
        if (Object.hasOwn(nextDrafts, vocKey)) {
          delete nextDrafts[vocKey];
          draftsChanged = true;
        }
      }
      if (draftsChanged) {
        this._drafts = nextDrafts;
        this._host.requestUpdate();
      }
    }
  }

  handleNumberTyping(
    field: SettingFieldPayload,
    inputEl: HTMLInputElement,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    if (!Object.hasOwn(this._editingRaw, field.key)) {
      this._editingPreDraft.set(
        field.key,
        Object.hasOwn(this._drafts, field.key) ? ownGet(this._drafts, field.key) : undefined,
      );
    }
    const raw = inputEl.value;
    const nextRaw = { ...this._editingRaw };
    ownSet(nextRaw, field.key, raw);
    this._editingRaw = nextRaw;

    const trimmed = raw.trim();
    const isBadInput = Boolean(inputEl.validity?.badInput);
    if (isBadInput) {
      this._setInvalidRawKey(field.key, true);
      this._host.requestUpdate();
      return;
    }
    if (trimmed === "") {
      this._setInvalidRawKey(field.key, false);
      this._restorePreEditDraft(field.key);
      this._host.requestUpdate();
      return;
    }
    if (isDecimalSettingField(field) && (trimmed === "." || trimmed === ",")) {
      this._setInvalidRawKey(field.key, false);
      this._restorePreEditDraft(field.key);
      this._host.requestUpdate();
      return;
    }
    const parsed = parseLocalizedNumber(trimmed);
    if (parsed === null) {
      this._setInvalidRawKey(field.key, true);
      this._host.requestUpdate();
      return;
    }
    this._setInvalidRawKey(field.key, false);
    const nextVal =
      parsed < field.min_value || parsed > field.max_value
        ? parsed
        : normalizeSettingInput(field, parsed);
    this.setDraftValue(field.key, field.value, nextVal, applied);
  }

  /**
   * Handle Escape reversion for an active raw numeric input.
   * Returns `true` when Escape was consumed and the input value reverted.
   */
  revertNumberEscape(
    field: SettingFieldPayload,
    inputEl: HTMLInputElement,
    applied: Readonly<Record<string, SettingDraftValue>>,
    formatInputValue: (field: SettingFieldPayload, value: number | null) => string,
  ): boolean {
    if (!Object.hasOwn(this._editingRaw, field.key)) return false;
    this._restorePreEditDraft(field.key);
    this._clearEditingKey(field.key);
    const current = effectiveSettingValue(field, this._drafts, applied);
    inputEl.value = formatInputValue(field, current);
    this._host.requestUpdate();
    return true;
  }

  commitNumberInput(
    field: SettingFieldPayload,
    inputEl: HTMLInputElement,
    applied: Readonly<Record<string, SettingDraftValue>>,
    formatInputValue: (field: SettingFieldPayload, value: number | null) => string,
  ): void {
    const raw = inputEl.value;
    const isBadInput = Boolean(inputEl.validity?.badInput);
    const parsed = isBadInput ? null : parseLocalizedNumber(raw);
    if (parsed === null) {
      this._restorePreEditDraft(field.key);
      this._clearEditingKey(field.key);
      const current = effectiveSettingValue(field, this._drafts, applied);
      inputEl.value = formatInputValue(field, current);
      this._host.requestUpdate();
      return;
    }
    this._clearEditingKey(field.key);
    const normalized = normalizeSettingInput(field, parsed);
    this.setDraftValue(field.key, field.value, normalized, applied);
    const formatted = formatInputValue(field, normalized);
    if (inputEl.value !== formatted) {
      inputEl.value = formatted;
    }
  }

  /** Flush any in-progress raw numeric inputs into drafts before saving. */
  flushPendingRaw(
    data: UnitSettingsPayload,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    const entries = Object.entries(this._editingRaw);
    if (entries.length === 0) return;
    const hadInvalid = new Set(this._invalidRawKeys);
    this._editingRaw = {};
    this._invalidRawKeys = new Set();
    this._editingPreDraft.clear();
    for (const [key, raw] of entries) {
      if (hadInvalid.has(key)) continue;
      const field = findField(data, key);
      if (!field?.enabled) continue;
      const parsed = parseLocalizedNumber(raw);
      if (parsed !== null) {
        this.setDraftValue(field.key, field.value, normalizeSettingInput(field, parsed), applied);
      }
    }
    this._host.requestUpdate();
  }

  setDraftValue(
    key: string,
    liveValue: SettingDraftValue | null,
    nextValue: SettingDraftValue,
    applied: Readonly<Record<string, SettingDraftValue>>,
  ): void {
    const nextDrafts = { ...this._drafts };
    const baseline = Object.hasOwn(applied, key) ? ownGet(applied, key) : liveValue;
    if (nextValue === baseline) {
      delete nextDrafts[key];
    } else {
      ownSet(nextDrafts, key, nextValue);
    }
    this._drafts = nextDrafts;
    this._host.requestUpdate();
  }

  private _clearEditingKey(key: string): void {
    this._editingPreDraft.delete(key);
    if (this._invalidRawKeys.has(key)) {
      const nextInvalid = new Set(this._invalidRawKeys);
      nextInvalid.delete(key);
      this._invalidRawKeys = nextInvalid;
    }
    if (!Object.hasOwn(this._editingRaw, key)) return;
    const next = { ...this._editingRaw };
    delete next[key];
    this._editingRaw = next;
  }

  private _setInvalidRawKey(key: string, invalid: boolean): void {
    if (this._invalidRawKeys.has(key) === invalid) return;
    const next = new Set(this._invalidRawKeys);
    if (invalid) next.add(key);
    else next.delete(key);
    this._invalidRawKeys = next;
  }

  private _restorePreEditDraft(key: string): void {
    if (!this._editingPreDraft.has(key)) return;
    const prev = this._editingPreDraft.get(key);
    const nextDrafts = { ...this._drafts };
    if (prev === undefined) {
      delete nextDrafts[key];
    } else {
      ownSet(nextDrafts, key, prev);
    }
    this._drafts = nextDrafts;
  }
}
