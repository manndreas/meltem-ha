/**
 * Reusable Lit `ReactiveController` managing two-phase unit-selection sync
 * (`DEVICE_CONFIG_SELECT_UNIT_EVENT` / `DEVICE_CONFIG_SIBLING_READY_EVENT`)
 * between `meltem-device-config-hub-card` and sibling config cards
 * (`meltem-unit-settings-card`, `meltem-schedule-card`).
 *
 * Tracks the exact `Window` instance where the listener was attached so
 * `hostDisconnected()` always detaches from the same window cleanly even
 * across document/iframe reparenting.
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import {
  DEVICE_CONFIG_SELECT_UNIT_EVENT,
  DEVICE_CONFIG_SIBLING_READY_EVENT,
  type DeviceConfigSelectUnitDetail,
} from "../shared/ws_commands.ts";

export type DeviceConfigUnitSyncHost = ReactiveControllerHost & {
  readonly isConnected?: boolean;
  readonly ownerDocument?: Document | null;
};

export interface DeviceConfigUnitSyncOptions {
  readonly isEnabled: () => boolean;
  readonly getConfigEntryId: () => string | null | undefined;
  readonly getConfigUnitKey: () => string | null | undefined;
  readonly getDataEntryId: () => string | null | undefined;
  readonly getDataUnitKey: () => string | null | undefined;
  readonly getDataUnitName: () => string | null | undefined;
  readonly isBlocked: () => boolean;
  readonly onUnitChanged: (unitKey: string, entryId: string | null) => void;
}

function _cleanString(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const trimmed = value.trim();
  return trimmed || undefined;
}

export class DeviceConfigUnitSyncController implements ReactiveController {
  private readonly _host: DeviceConfigUnitSyncHost;
  private readonly _opts: DeviceConfigUnitSyncOptions;
  private _connected: boolean;
  private _syncedUnitKey: string | null = null;
  private _syncedEntryId: string | null = null;
  private _selectUnitWindow: Window | null = null;

  constructor(host: DeviceConfigUnitSyncHost, options: DeviceConfigUnitSyncOptions) {
    this._host = host;
    this._opts = options;
    this._connected = typeof host.isConnected === "boolean" ? host.isConnected : false;
    host.addController(this);
  }

  /** Currently synced unit key overridden by hub selection, or `null`. */
  get unitKey(): string | null {
    return this._syncedUnitKey;
  }

  /** Currently synced config entry ID overridden by hub selection, or `null`. */
  get entryId(): string | null {
    return this._syncedEntryId;
  }

  /** Whether the window event listener is currently attached. */
  get attached(): boolean {
    return this._selectUnitWindow !== null;
  }

  private _resolveWindow(): Window | null {
    return this._host.ownerDocument?.defaultView ?? window;
  }

  private _dispatchSiblingReady(win: Window): void {
    const EventCtor = (win as { CustomEvent?: typeof CustomEvent }).CustomEvent ?? CustomEvent;
    win.dispatchEvent(new EventCtor(DEVICE_CONFIG_SIBLING_READY_EVENT));
  }

  private readonly _onSelectUnitEvent = (ev: Event): void => {
    if (!this._opts.isEnabled() || !(ev instanceof CustomEvent)) return;
    const detail = ev.detail as Partial<DeviceConfigSelectUnitDetail> | null | undefined;
    if (!detail) return;
    const nextUnitKey = _cleanString(detail.unitKey);
    if (!nextUnitKey) return;

    const nextEntryId = _cleanString(detail.entryId) ?? null;
    const ownEntryId =
      this._opts.getConfigEntryId() ?? this._syncedEntryId ?? this._opts.getDataEntryId() ?? null;
    if (nextEntryId !== null && ownEntryId !== null && nextEntryId !== ownEntryId) {
      return;
    }

    detail.handled = true;

    const currentUnitKey =
      this._syncedUnitKey ?? this._opts.getDataUnitKey() ?? this._opts.getConfigUnitKey() ?? null;
    const currentEntryId =
      this._syncedEntryId ?? this._opts.getConfigEntryId() ?? this._opts.getDataEntryId() ?? null;
    if (
      nextUnitKey === currentUnitKey &&
      (nextEntryId === null || nextEntryId === currentEntryId)
    ) {
      return;
    }

    if (this._opts.isBlocked() && detail.force !== true) {
      detail.blockedByUnitName ??=
        _cleanString(this._opts.getDataUnitName()) ?? _cleanString(currentUnitKey) ?? undefined;
      ev.preventDefault();
      return;
    }

    if (detail.checkOnly === true) {
      return;
    }

    this._syncedUnitKey = nextUnitKey;
    this._syncedEntryId = nextEntryId;
    this._opts.onUnitChanged(nextUnitKey, nextEntryId);
  };

  private _detach(): void {
    const win = this._selectUnitWindow;
    if (!win) return;
    this._selectUnitWindow = null;
    win.removeEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._onSelectUnitEvent);
    this._dispatchSiblingReady(win);
  }

  /** Reset any hub-synced unit and entry override. */
  clear(): void {
    this._syncedUnitKey = null;
    this._syncedEntryId = null;
  }

  /**
   * Synchronize listener attachment with current connection and config state.
   * Pass `notifyIfEntryChanged: true` when `entry_id` changed while remaining attached
   * so the hub can re-sync with the new entry scope.
   */
  sync(options?: { readonly notifyIfEntryChanged?: boolean }): void {
    const win = this._connected && this._opts.isEnabled() ? this._resolveWindow() : null;
    if (!win) {
      this._detach();
      return;
    }
    if (this._selectUnitWindow === win) {
      if (options?.notifyIfEntryChanged) {
        this._dispatchSiblingReady(win);
      }
      return;
    }
    this._detach();
    win.addEventListener(DEVICE_CONFIG_SELECT_UNIT_EVENT, this._onSelectUnitEvent);
    this._selectUnitWindow = win;
    this._dispatchSiblingReady(win);
  }

  hostConnected(): void {
    this._connected = true;
    this.sync();
  }

  hostDisconnected(): void {
    this._connected = false;
    this._detach();
  }
}
