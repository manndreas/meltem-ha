/**
 * Pure headless Lit `ReactiveController` for inline confirmation flows.
 *
 * Manages armed/pending state, toggle-to-close, optional 32-bit clamped
 * auto-disarm timeout, host & document `Escape` dismissal, busy gating,
 * and post-render focus management (focusing Cancel on open, restoring
 * focus to the triggering control or fallback on close/cancel).
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { unrefTimer } from "../shared/timer.ts";

/** Maximum signed 32-bit delay (ms) accepted by `setTimeout` without overflowing to 1 ms. */
export const MAX_CONFIRM_TIMEOUT_MS = 2_147_483_647;

export type ConfirmActionHost = ReactiveControllerHost & {
  readonly isConnected: boolean;
  readonly shadowRoot: ShadowRoot | null;
  readonly ownerDocument?: Document | null;
};

export interface ConfirmFocusTargets {
  /** Selector(s) to focus after opening (typically Cancel so accidental Enter stays safe). */
  readonly open?: string | readonly string[] | null;
  /** Primary trigger selector to restore focus to when closing with `restoreFocus = true`. */
  readonly returnPrimary?: string | null;
  /** Fallback selector(s) when `returnPrimary` is missing or disabled after state change. */
  readonly returnFallback?: string | readonly string[] | null;
}

export interface ConfirmActionOptions<TAction> {
  /** Equality predicate for toggle-to-close and `is()` checks (defaults to `Object.is`). */
  readonly isEqual?: (a: TAction, b: TAction) => boolean;
  /** Restore focus when clicking the active trigger a second time to close (default `false`). */
  readonly restoreFocusOnToggle?: boolean;
  /** Attach document Escape listener only while host is connected (default `true`). */
  readonly requireConnected?: boolean;
  /** Optional auto-disarm timeout in ms (clamped to signed 32-bit max; disabled when <= 0). */
  readonly autoDisarmMs?: number;
  /** Optional busy predicate; blocks Escape / cancel / toggle-close / auto-disarm while in flight. */
  readonly isBusy?: (pending: TAction) => boolean;
  /** Called before closing on explicit cancel / Escape. */
  readonly onCancel?: (previous: TAction) => void;
  /** Called whenever a pending confirmation closes (for clearing companion card state). */
  readonly onClose?: (previous: TAction) => void;
}

function _toSelectorList(value: string | readonly string[] | null | undefined): readonly string[] {
  if (!value) return [];
  if (typeof value === "string") {
    return value ? [value] : [];
  }
  return value.filter((sel) => Boolean(sel));
}

export class ConfirmActionController<TAction> implements ReactiveController {
  private readonly _host: ConfirmActionHost;
  private readonly _options: ConfirmActionOptions<TAction>;
  private readonly _isEqual: (a: TAction, b: TAction) => boolean;
  private _pending: TAction | null = null;
  private _returnPrimary: string | null = null;
  private _returnFallback: readonly string[] = [];
  private _focusSeq = 0;
  private _escapeDoc: Document | null = null;
  private _disarmTimer: ReturnType<typeof setTimeout> | null = null;

  private readonly _onDocKeydown = (ev: KeyboardEvent): void => {
    if (this._options.requireConnected !== false && !this._host.isConnected) {
      this._detachEscapeListener();
      return;
    }
    if (this._canDismissOnKeydown(ev)) {
      ev.preventDefault();
      ev.stopImmediatePropagation();
      this.cancel();
    }
  };

  constructor(host: ConfirmActionHost, options: ConfirmActionOptions<TAction> = {}) {
    this._host = host;
    this._options = options;
    this._isEqual = options.isEqual ?? Object.is;
    host.addController(this);
  }

  /** Currently pending action awaiting confirmation, or `null` when closed. */
  get pending(): TAction | null {
    return this._pending;
  }

  /** True when any confirmation bar is open. */
  get isOpen(): boolean {
    return this._pending !== null;
  }

  /** Return true when `action` is the currently pending confirmation. */
  is(action: TAction): boolean {
    return this._pending !== null && this._isEqual(this._pending, action);
  }

  /**
   * Open confirmation for `action`, or toggle it closed if already active.
   * Returns `true` if a confirmation bar is open afterward, `false` if closed.
   */
  open(action: TAction, focus: ConfirmFocusTargets = {}): boolean {
    if (this._pending !== null && this._isEqual(this._pending, action)) {
      if (this._options.isBusy?.(this._pending)) {
        return true;
      }
      this.close(Boolean(this._options.restoreFocusOnToggle));
      return false;
    }
    const prev = this._pending;
    this._pending = action;
    this._returnPrimary = focus.returnPrimary ?? null;
    this._returnFallback = _toSelectorList(focus.returnFallback);
    // Increment before `onClose` so re-entrant calls inside `onClose` take precedence.
    const focusSeq = ++this._focusSeq;
    this._syncEscapeListener();
    this._armAutoDisarmTimer();
    this._host.requestUpdate();
    if (prev !== null) {
      this._options.onClose?.(prev);
    }
    const openSelectors = _toSelectorList(focus.open);
    if (openSelectors.length > 0 && focusSeq === this._focusSeq) {
      this._scheduleFocus(focusSeq, () => {
        this._focusFirstSelector(openSelectors);
      });
    }
    return this._pending !== null;
  }

  /** Close any active confirmation bar, optionally restoring focus to its trigger. */
  close(restoreFocus = false): void {
    const prev = this._pending;
    const primarySel = this._returnPrimary;
    const fallbackSels = this._returnFallback;
    this._pending = null;
    this._returnPrimary = null;
    this._returnFallback = [];
    const focusSeq = ++this._focusSeq;
    this._clearAutoDisarmTimer();
    this._syncEscapeListener();
    if (prev !== null) {
      this._host.requestUpdate();
      this._options.onClose?.(prev);
    }
    if (restoreFocus && focusSeq === this._focusSeq && (primarySel || fallbackSels.length > 0)) {
      this._scheduleFocus(focusSeq, () => {
        if (primarySel && this._focusSelector(primarySel)) {
          return;
        }
        if (fallbackSels.length > 0) {
          this._focusFirstSelector(fallbackSels);
        }
      });
    }
  }

  /** Silently clear pending confirmation without requesting a host render (for disconnect cleanup). */
  reset(): void {
    const prev = this._pending;
    this._pending = null;
    this._returnPrimary = null;
    this._returnFallback = [];
    this._focusSeq += 1;
    this._clearAutoDisarmTimer();
    this._detachEscapeListener();
    if (prev !== null) {
      this._options.onClose?.(prev);
    }
  }

  /** User-initiated cancel (Escape or Cancel button); invokes `onCancel` and restores focus. */
  readonly cancel = (): void => {
    const current = this._pending;
    if (current === null || this._options.isBusy?.(current)) return;
    const seq = this._focusSeq;
    try {
      this._options.onCancel?.(current);
    } finally {
      if (seq === this._focusSeq) {
        this.close(true);
      }
    }
  };

  /** Silently close if an external data push invalidated the pending confirmation. */
  reconcile(isStillValid: (pending: TAction) => boolean): void {
    if (this._pending !== null && !isStillValid(this._pending)) {
      this.close(false);
    }
  }

  /** Host-level `@keydown` handler for Escape inside Shadow DOM. Returns `true` when handled. */
  readonly handleKeydown = (ev: KeyboardEvent): boolean => {
    if (!this._canDismissOnKeydown(ev)) return false;
    ev.preventDefault();
    ev.stopPropagation();
    this.cancel();
    return true;
  };

  hostConnected(): void {
    this._syncEscapeListener();
    this._armAutoDisarmTimer();
  }

  hostDisconnected(): void {
    // Invalidate queued post-render focus callbacks and tear down timers/listeners on detach.
    this._focusSeq += 1;
    this._clearAutoDisarmTimer();
    this._detachEscapeListener();
  }

  private _canDismissOnKeydown(ev: KeyboardEvent): boolean {
    return (
      ev.key === "Escape" &&
      !ev.defaultPrevented &&
      !ev.isComposing &&
      !ev.repeat &&
      !ev.altKey &&
      !ev.ctrlKey &&
      !ev.metaKey &&
      !ev.shiftKey &&
      this._pending !== null &&
      !this._options.isBusy?.(this._pending)
    );
  }

  private _clearAutoDisarmTimer(): void {
    if (this._disarmTimer !== null) {
      clearTimeout(this._disarmTimer);
      this._disarmTimer = null;
    }
  }

  private _armAutoDisarmTimer(): void {
    this._clearAutoDisarmTimer();
    if (this._pending === null) return;
    const connectedOk = this._options.requireConnected === false || this._host.isConnected;
    if (!connectedOk) return;
    const rawMs = this._options.autoDisarmMs;
    if (typeof rawMs !== "number" || !Number.isFinite(rawMs) || rawMs <= 0) return;
    const delayMs = Math.min(rawMs, MAX_CONFIRM_TIMEOUT_MS);
    const seq = this._focusSeq;
    this._disarmTimer = unrefTimer(
      setTimeout(() => {
        this._disarmTimer = null;
        if (seq !== this._focusSeq || this._pending === null) return;
        if (this._options.isBusy?.(this._pending)) return;
        this.close(false);
      }, delayMs),
    );
  }

  private _scheduleFocus(focusSeq: number, callback: () => void): void {
    void this._host.updateComplete.then(
      () => {
        if (!this._host.isConnected || focusSeq !== this._focusSeq) {
          return;
        }
        callback();
      },
      () => {
        // Swallow rejected host updates so post-render focus never creates unhandled rejections.
      },
    );
  }

  private _focusSelector(selector: string): boolean {
    const root = this._host.shadowRoot;
    if (!root) return false;
    let candidates: NodeListOf<HTMLElement & { disabled?: boolean }>;
    try {
      candidates = root.querySelectorAll<HTMLElement & { disabled?: boolean }>(selector);
    } catch {
      return false;
    }
    for (const el of candidates) {
      if (!el.disabled && !el.hidden && typeof el.focus === "function") {
        el.focus();
        return true;
      }
    }
    return false;
  }

  private _focusFirstSelector(selectors: readonly string[]): boolean {
    for (const sel of selectors) {
      if (this._focusSelector(sel)) {
        return true;
      }
    }
    return false;
  }

  private _resolveDocument(): Document | null {
    const candidate =
      this._host.ownerDocument ?? (typeof document !== "undefined" ? document : null);
    return candidate && typeof candidate.addEventListener === "function" ? candidate : null;
  }

  private _syncEscapeListener(): void {
    const connectedOk = this._options.requireConnected === false || this._host.isConnected;
    const doc = connectedOk && this._pending !== null ? this._resolveDocument() : null;
    if (!doc) {
      this._detachEscapeListener();
      return;
    }
    if (this._escapeDoc === doc) return;
    this._detachEscapeListener();
    doc.addEventListener("keydown", this._onDocKeydown);
    this._escapeDoc = doc;
  }

  private _detachEscapeListener(): void {
    const doc = this._escapeDoc;
    if (doc !== null) {
      this._escapeDoc = null;
      doc.removeEventListener("keydown", this._onDocKeydown);
    }
  }
}
