/**
 * Reusable headless Lit `ReactiveController` for sequential room-to-room
 * bulk-copy operations (`unit_settings`, `schedule`, `device_config_hub`).
 *
 * Manages reactive progress and `cancelling` state, generation-guarded
 * cancellation and disconnect cleanup, typed inspection of backend
 * `copy_device_settings` / `copy_schedule` payloads (`aborted`, `clamped`,
 * `unsupported`, `skipped`, `warnings`, per-unit errors), and honest outcome
 * classification so partial, clamped, or aborted copies never emit misleading
 * all-succeeded toasts.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { tCard } from "../cards/shared.ts";
import { extractHaErrorMessage } from "../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../generated/i18n/common.ts";

function _tCommon(
  lang: string,
  key: CommonUiI18nKey,
  params?: Readonly<Record<string, string | number>>,
): string {
  return tCard(COMMON_UI_I18N, lang, key, params);
}

function _tCommonCount(
  lang: string,
  singularKey: CommonUiI18nKey,
  pluralKey: CommonUiI18nKey,
  count: number,
  extra?: Readonly<Record<string, string | number>>,
): string {
  return tCard(COMMON_UI_I18N, lang, count === 1 ? singularKey : pluralKey, {
    count,
    ...extra,
  });
}

export interface BulkCopyTarget {
  readonly key: string;
  readonly name: string;
}

export interface BulkCopyStepInspection {
  readonly aborted: boolean;
  readonly copiedCount: number;
  readonly clampedCount: number;
  readonly unsupportedCount: number;
  readonly skippedCount: number;
  readonly warningCount: number;
  readonly error: string | null;
  /** True when a multi-step runner stopped mid-target due to user cancellation. */
  readonly cancelledMidStep?: boolean;
}

export interface BulkCopyStepContext {
  readonly isCancelled: () => boolean;
}

export type BulkCopyOutcome =
  "success" | "partial_warnings" | "aborted" | "cancelled" | "error" | "reset";

export interface BulkCopySummaryStats {
  readonly total: number;
  readonly completedCount: number;
  readonly clampedCount: number;
  readonly unsupportedCount: number;
  readonly skippedCount: number;
  readonly warningCount: number;
}

export interface BulkCopyRunResult<T extends BulkCopyTarget = BulkCopyTarget>
  extends BulkCopySummaryStats {
  readonly outcome: BulkCopyOutcome;
  readonly completedTargets: readonly T[];
  readonly succeededTargets: readonly T[];
  readonly abortedTargets: readonly T[];
  readonly failedTarget: T | null;
  readonly error: unknown;
  /** True when the failed target had already completed an earlier sub-step (e.g. settings before schedule). */
  readonly failedTargetPartiallyUpdated: boolean;
}

export interface BulkCopyToastDescriptor {
  readonly message: string;
  readonly kind: "success" | "warning" | "info";
}

export const EMPTY_STEP_INSPECTION: BulkCopyStepInspection = Object.freeze({
  aborted: false,
  copiedCount: 0,
  clampedCount: 0,
  unsupportedCount: 0,
  skippedCount: 0,
  warningCount: 0,
  error: null,
});

function _isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function _nonEmptyString(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  return trimmed || null;
}

function _arrayLen(value: unknown): number {
  return Array.isArray(value) ? value.length : 0;
}

function _positiveInt(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? Math.trunc(value) : 0;
}

/**
 * Inspect a `copy_device_settings` WebSocket response payload into normalized
 * per-target counts (`aborted`, `clamped`, `unsupported`, `skipped`, errors).
 */
export function inspectCopyDeviceSettingsResponse(response: unknown): BulkCopyStepInspection {
  if (!_isRecord(response) || !Array.isArray(response.results)) {
    return EMPTY_STEP_INSPECTION;
  }
  let aborted = false;
  let copiedCount = 0;
  let clampedCount = 0;
  let unsupportedCount = 0;
  let skippedCount = 0;
  let error: string | null = null;

  for (const item of response.results) {
    if (!_isRecord(item)) continue;
    if (item.aborted === true) aborted = true;
    copiedCount += _arrayLen(item.copied);
    clampedCount += _arrayLen(item.clamped);
    unsupportedCount += _arrayLen(item.unsupported);
    skippedCount += _arrayLen(item.skipped);
    if (!error) {
      error = _nonEmptyString(item.error);
    }
  }

  return {
    aborted,
    copiedCount,
    clampedCount,
    unsupportedCount,
    skippedCount,
    warningCount: 0,
    error,
  };
}

/**
 * Inspect a `copy_schedule` WebSocket response payload into normalized
 * per-target counts (`aborted`, `skipped`, `warnings`, errors).
 */
export function inspectCopyScheduleResponse(response: unknown): BulkCopyStepInspection {
  if (!_isRecord(response) || !Array.isArray(response.results)) {
    return EMPTY_STEP_INSPECTION;
  }
  let aborted = false;
  let copiedCount = 0;
  let skippedCount = 0;
  let warningCount = 0;
  let error: string | null = null;

  for (const item of response.results) {
    if (!_isRecord(item)) continue;
    if (item.aborted === true) aborted = true;
    copiedCount += _positiveInt(item.copied_count);
    skippedCount += _positiveInt(item.skipped);
    warningCount += _arrayLen(item.warnings);
    if (!error) {
      error = _nonEmptyString(item.error);
    }
  }

  return {
    aborted,
    copiedCount,
    clampedCount: 0,
    unsupportedCount: 0,
    skippedCount,
    warningCount,
    error,
  };
}

/** Merge multiple sub-step inspections (e.g. settings + schedule for one target room). */
export function mergeStepInspections(
  ...parts: ReadonlyArray<BulkCopyStepInspection | null | undefined>
): BulkCopyStepInspection {
  let aborted = false;
  let copiedCount = 0;
  let clampedCount = 0;
  let unsupportedCount = 0;
  let skippedCount = 0;
  let warningCount = 0;
  let error: string | null = null;

  for (const part of parts) {
    if (!part) continue;
    if (part.aborted) aborted = true;
    copiedCount += part.copiedCount;
    clampedCount += part.clampedCount;
    unsupportedCount += part.unsupportedCount;
    skippedCount += part.skippedCount;
    warningCount += part.warningCount;
    if (!error && part.error) error = part.error;
  }

  return {
    aborted,
    copiedCount,
    clampedCount,
    unsupportedCount,
    skippedCount,
    warningCount,
    error,
  };
}

/** Format a localized summary of clamped/unsupported/skipped/warning counts. */
export function formatBulkCopyWarningDetails(stats: BulkCopySummaryStats, lang: string): string {
  const parts: string[] = [];
  if (stats.clampedCount > 0) {
    parts.push(_tCommon(lang, "copy_detail_clamped", { count: stats.clampedCount }));
  }
  if (stats.unsupportedCount > 0) {
    parts.push(_tCommon(lang, "copy_detail_unsupported", { count: stats.unsupportedCount }));
  }
  if (stats.skippedCount > 0) {
    parts.push(_tCommon(lang, "copy_detail_skipped", { count: stats.skippedCount }));
  }
  if (stats.warningCount > 0) {
    parts.push(
      _tCommonCount(lang, "copy_detail_warnings_one", "copy_detail_warnings", stats.warningCount),
    );
  }
  return parts.join(", ");
}

/**
 * Resolve an honest toast descriptor for a completed bulk-copy run.
 * Returns `null` when the outcome is `"error"` or `"reset"`.
 */
export function resolveBulkCopyToast<T extends BulkCopyTarget>(
  result: BulkCopyRunResult<T>,
  lang: string,
  messages: {
    readonly success: (count: number) => string;
    readonly cancelled: (done: number, total: number) => string;
  },
): BulkCopyToastDescriptor | null {
  switch (result.outcome) {
    case "success":
      return { message: messages.success(result.completedCount), kind: "success" };
    case "partial_warnings": {
      const details = formatBulkCopyWarningDetails(result, lang);
      return {
        message: _tCommonCount(
          lang,
          "copy_result_with_warnings_one",
          "copy_result_with_warnings",
          Math.max(1, result.completedCount),
          { details },
        ),
        kind: "warning",
      };
    }
    case "aborted":
      return {
        message: _tCommonCount(
          lang,
          "copy_result_aborted_one",
          "copy_result_aborted",
          Math.max(1, result.abortedTargets.length),
          { total: result.total },
        ),
        kind: "warning",
      };
    case "cancelled":
      return {
        message: messages.cancelled(result.completedCount, result.total),
        kind: "warning",
      };
    case "error":
    case "reset":
      return null;
  }
}

/** Format an inline error banner for a failed bulk-copy run, noting already-updated targets. */
export function formatBulkCopyError<T extends BulkCopyTarget>(
  result: BulkCopyRunResult<T>,
  lang: string,
): string {
  const reason = extractHaErrorMessage(result.error, undefined, lang);
  const updatedNames = result.completedTargets.map((target) => target.name);
  if (result.failedTargetPartiallyUpdated && result.failedTarget) {
    updatedNames.push(result.failedTarget.name);
  }
  if (updatedNames.length > 0 && result.failedTarget) {
    return _tCommon(lang, "error_partial_write", {
      unit: result.failedTarget.name,
      reason,
      updated_units: updatedNames.join(", "),
    });
  }
  return reason;
}

export class BulkCopyController implements ReactiveController {
  private readonly _host: ReactiveControllerHost;
  private _running = false;
  private _cancelling = false;
  private _done = 0;
  private _total = 0;
  private _currentTarget: BulkCopyTarget | null = null;
  private _runGen = 0;

  constructor(host: ReactiveControllerHost) {
    this._host = host;
    host.addController(this);
  }

  /** True while a sequential bulk-copy run is actively executing. */
  get running(): boolean {
    return this._running;
  }

  /** Reactive flag set immediately when the user requests cancellation. */
  get cancelling(): boolean {
    return this._cancelling;
  }

  /** Number of target rooms completed so far in the active run. */
  get done(): number {
    return this._done;
  }

  /** Total target rooms scheduled in the active run. */
  get total(): number {
    return this._total;
  }

  /** Target currently being processed, or `null` when idle. */
  get currentTarget(): BulkCopyTarget | null {
    return this._currentTarget;
  }

  /** 1-based step index clamped to `[1, total]` for progress indicators. */
  get currentStep(): number {
    if (this._total <= 0) return 0;
    return Math.min(this._done + 1, this._total);
  }

  hostDisconnected(): void {
    this.reset();
  }

  /** Request graceful cancellation after the current in-flight target finishes. */
  cancel(): void {
    if (!this._running || this._cancelling) return;
    this._cancelling = true;
    this._host.requestUpdate();
  }

  /** Immediately invalidate any in-flight run and clear reactive progress state. */
  reset(): void {
    this._runGen += 1;
    const changed =
      this._running ||
      this._cancelling ||
      this._done !== 0 ||
      this._total !== 0 ||
      this._currentTarget !== null;
    this._running = false;
    this._cancelling = false;
    this._done = 0;
    this._total = 0;
    this._currentTarget = null;
    if (changed) {
      this._host.requestUpdate();
    }
  }

  /**
   * Execute `executeTarget` sequentially across `targets`, inspecting each
   * step's structured result and classifying the final outcome accurately.
   */
  async run<T extends BulkCopyTarget>(
    targets: readonly T[],
    executeTarget: (
      target: T,
      ctx: BulkCopyStepContext,
    ) => Promise<BulkCopyStepInspection | undefined>,
  ): Promise<BulkCopyRunResult<T>> {
    const gen = ++this._runGen;
    const total = targets.length;
    const completedTargets: T[] = [];
    const succeededTargets: T[] = [];
    const abortedTargets: T[] = [];
    let clampedCount = 0;
    let unsupportedCount = 0;
    let skippedCount = 0;
    let warningCount = 0;

    if (total === 0) {
      this._running = false;
      this._cancelling = false;
      this._done = 0;
      this._total = 0;
      this._currentTarget = null;
      this._host.requestUpdate();
      return {
        outcome: "success",
        total: 0,
        completedCount: 0,
        clampedCount: 0,
        unsupportedCount: 0,
        skippedCount: 0,
        warningCount: 0,
        completedTargets,
        succeededTargets,
        abortedTargets,
        failedTarget: null,
        error: null,
        failedTargetPartiallyUpdated: false,
      };
    }

    this._running = true;
    this._cancelling = false;
    this._done = 0;
    this._total = total;
    this._currentTarget = targets[0] ?? null;
    this._host.requestUpdate();

    const stepCtx: BulkCopyStepContext = {
      isCancelled: () => this._cancelling || gen !== this._runGen,
    };

    try {
      for (const target of targets) {
        if (gen !== this._runGen) {
          return this._buildResult(
            "reset",
            total,
            completedTargets,
            succeededTargets,
            abortedTargets,
            clampedCount,
            unsupportedCount,
            skippedCount,
            warningCount,
            null,
            null,
            false,
          );
        }
        if (this._cancelling) {
          break;
        }

        this._currentTarget = target;
        this._host.requestUpdate();

        let inspection: BulkCopyStepInspection;
        try {
          const raw = await executeTarget(target, stepCtx);
          inspection = raw ?? EMPTY_STEP_INSPECTION;
        } catch (err: unknown) {
          if (gen !== this._runGen) {
            return this._buildResult(
              "reset",
              total,
              completedTargets,
              succeededTargets,
              abortedTargets,
              clampedCount,
              unsupportedCount,
              skippedCount,
              warningCount,
              null,
              null,
              false,
            );
          }
          const partiallyUpdated = _isPartialTargetError(err);
          const cause = partiallyUpdated ? err.cause : err;
          return this._buildResult(
            "error",
            total,
            completedTargets,
            succeededTargets,
            abortedTargets,
            clampedCount,
            unsupportedCount,
            skippedCount,
            warningCount,
            target,
            cause,
            partiallyUpdated,
          );
        }

        if (gen !== this._runGen) {
          return this._buildResult(
            "reset",
            total,
            completedTargets,
            succeededTargets,
            abortedTargets,
            clampedCount,
            unsupportedCount,
            skippedCount,
            warningCount,
            null,
            null,
            false,
          );
        }

        clampedCount += inspection.clampedCount;
        unsupportedCount += inspection.unsupportedCount;
        skippedCount += inspection.skippedCount;
        warningCount += inspection.warningCount;

        if (inspection.error) {
          return this._buildResult(
            "error",
            total,
            completedTargets,
            succeededTargets,
            abortedTargets,
            clampedCount,
            unsupportedCount,
            skippedCount,
            warningCount,
            target,
            new Error(inspection.error),
            inspection.copiedCount > 0,
          );
        }

        if (inspection.cancelledMidStep) {
          break;
        }

        if (inspection.aborted) {
          abortedTargets.push(target);
        } else {
          succeededTargets.push(target);
        }
        completedTargets.push(target);
        this._done = completedTargets.length;
        this._host.requestUpdate();
      }

      const wasCancelled = this._cancelling && completedTargets.length < total;
      const hasWarnings =
        clampedCount > 0 || unsupportedCount > 0 || skippedCount > 0 || warningCount > 0;
      let outcome: BulkCopyOutcome;
      if (wasCancelled) {
        outcome = "cancelled";
      } else if (abortedTargets.length > 0) {
        outcome = "aborted";
      } else if (hasWarnings) {
        outcome = "partial_warnings";
      } else {
        outcome = "success";
      }

      return this._buildResult(
        outcome,
        total,
        completedTargets,
        succeededTargets,
        abortedTargets,
        clampedCount,
        unsupportedCount,
        skippedCount,
        warningCount,
        null,
        null,
        false,
      );
    } finally {
      if (gen === this._runGen) {
        this._running = false;
        this._cancelling = false;
        this._currentTarget = null;
        this._host.requestUpdate();
      }
    }
  }

  private _buildResult<T extends BulkCopyTarget>(
    outcome: BulkCopyOutcome,
    total: number,
    completedTargets: readonly T[],
    succeededTargets: readonly T[],
    abortedTargets: readonly T[],
    clampedCount: number,
    unsupportedCount: number,
    skippedCount: number,
    warningCount: number,
    failedTarget: T | null,
    error: unknown,
    failedTargetPartiallyUpdated: boolean,
  ): BulkCopyRunResult<T> {
    return {
      outcome,
      total,
      completedCount: completedTargets.length,
      clampedCount,
      unsupportedCount,
      skippedCount,
      warningCount,
      completedTargets,
      succeededTargets,
      abortedTargets,
      failedTarget,
      error,
      failedTargetPartiallyUpdated,
    };
  }
}

/**
 * Sentinel wrapper allowing a multi-step runner (e.g. settings followed by
 * schedule) to indicate that the target was already partially updated before
 * the later sub-step threw.
 */
export class PartialTargetCopyError extends Error {
  readonly isPartialTargetCopyError = true;

  constructor(cause: unknown) {
    super("Partial target copy failure", { cause });
    this.name = "PartialTargetCopyError";
  }
}

function _isPartialTargetError(err: unknown): err is PartialTargetCopyError {
  return (
    err instanceof PartialTargetCopyError ||
    (_isRecord(err) && err.isPartialTargetCopyError === true)
  );
}
