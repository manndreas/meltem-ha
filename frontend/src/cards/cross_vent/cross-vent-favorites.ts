/**
 * Reactive controller for browser-local cross-ventilation studio favorites
 * (`localStorage` persistence, cross-tab `storage` syncing, inline save bar,
 * keyboard handling, and accessible focus restoration).
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { CROSS_VENT_CARD_I18N } from "../../generated/i18n/cross_vent.ts";
import type { CrossVentilationPayload } from "../../generated/ws_types.ts";
import { showToast } from "../../toast.ts";
import { focusShadowElement, tCard } from "../shared.ts";
import {
  buildDefaultFavoriteName,
  type CrossVentLocalFavorite,
  type CrossVentRole,
  createLocalFavorite,
  loadLocalFavorites,
  localFavoritesStorageKey,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  removeLocalFavorite,
  saveLocalFavorites,
} from "./cross-vent-logic.ts";

export type CrossVentFavoritesHost = ReactiveControllerHost & HTMLElement;

export interface CrossVentFavoritesCallbacks {
  readonly getEntryId: () => string | null | undefined;
  readonly getLang: () => string;
  readonly onSyncFavorites: (favorites: readonly CrossVentLocalFavorite[]) => void;
  readonly onSaved: (favoriteId: string) => void;
  readonly onDeleted: (favoriteId: string) => void;
}

const _SAVE_TRIGGER_FALLBACK_SELECTORS: readonly string[] = [
  ".mv-cv-save-trigger",
  ".mv-cv-start-btn",
  ".mv-cv-resume-btn",
];
const _LIMIT_REACHED_FALLBACK_SELECTORS: readonly string[] = [
  ".mv-cv-fav-apply",
  ".mv-cv-start-btn",
  ".mv-cv-resume-btn",
];
const _DELETE_FALLBACK_SELECTORS: readonly string[] = [
  ".mv-cv-preset-btn",
  ".mv-cv-save-trigger",
  ".mv-cv-start-btn",
  ".mv-cv-resume-btn",
];

function _isPlainKeyPress(ev: KeyboardEvent, key: string): boolean {
  return (
    ev.key === key &&
    !ev.defaultPrevented &&
    !ev.isComposing &&
    !ev.repeat &&
    !ev.altKey &&
    !ev.ctrlKey &&
    !ev.metaKey &&
    !ev.shiftKey
  );
}

export class CrossVentFavoritesController implements ReactiveController {
  private readonly _host: CrossVentFavoritesHost;
  private readonly _cb: CrossVentFavoritesCallbacks;
  private _listeningWindow: Window | null = null;
  private _loadedStorageKey: string | null = null;
  private _loadedEntryId: string | null = null;
  private _favorites: readonly CrossVentLocalFavorite[] = [];
  private _saveOpen = false;
  private _saveName = "";
  private _pendingDeleteId: string | null = null;
  private _focusGen = 0;
  private _needsReconnectUpdate = false;

  get favorites(): readonly CrossVentLocalFavorite[] {
    return this._favorites;
  }

  get saveOpen(): boolean {
    return this._saveOpen;
  }

  get saveName(): string {
    return this._saveName;
  }

  get pendingDeleteId(): string | null {
    return this._pendingDeleteId;
  }

  get pendingDeleteFavorite(): CrossVentLocalFavorite | null {
    if (!this._pendingDeleteId) return null;
    return this._favorites.find((f) => f.id === this._pendingDeleteId) ?? null;
  }

  private readonly _onStorage = (ev: StorageEvent): void => {
    if (!this._loadedStorageKey) return;
    const storage = this._resolveStorage();
    if (ev.storageArea !== null && storage !== null && ev.storageArea !== storage) return;
    if (ev.key !== null && ev.key !== this._loadedStorageKey) return;
    const fresh = loadLocalFavorites(this._loadedEntryId, storage);
    this._favorites = fresh;
    const closedOpenSave = this._saveOpen && fresh.length >= MAX_LOCAL_FAVORITES;
    const restoreSaveFocus = closedOpenSave && this._isFocusInSaveBar();
    if (closedOpenSave) {
      this._resetSaveState();
    }
    const stalePendingDelete =
      this._pendingDeleteId !== null && !fresh.some((f) => f.id === this._pendingDeleteId);
    const restoreDeleteFocus = stalePendingDelete && this._isFocusInDeleteConfirm();
    if (stalePendingDelete) {
      this._pendingDeleteId = null;
      this._focusGen += 1;
    }
    this._cb.onSyncFavorites(fresh);
    this._host.requestUpdate();
    if (restoreSaveFocus) {
      this._focusFavoriteOr(_LIMIT_REACHED_FALLBACK_SELECTORS);
    } else if (restoreDeleteFocus) {
      this._focusFavoriteOr(_DELETE_FALLBACK_SELECTORS, fresh[0]?.id ?? null);
    }
  };

  constructor(host: CrossVentFavoritesHost, callbacks: CrossVentFavoritesCallbacks) {
    this._host = host;
    this._cb = callbacks;
    host.addController(this);
  }

  hostConnected(): void {
    this._attachStorageListener();
    const entryId = this._cb.getEntryId();
    if (entryId !== undefined) {
      this._favorites = this._readAndSyncScope(entryId);
      this._needsReconnectUpdate = false;
      this._cb.onSyncFavorites(this._favorites);
      this._host.requestUpdate();
      return;
    }
    if (this._favorites.length > 0 || this._needsReconnectUpdate) {
      this._needsReconnectUpdate = false;
      if (this._favorites.length > 0) {
        this._favorites = [];
        this._cb.onSyncFavorites(this._favorites);
      }
      this._host.requestUpdate();
    }
  }

  hostDisconnected(): void {
    this._detachStorageListener();
    this._loadedStorageKey = null;
    this._loadedEntryId = null;
    if (this._saveOpen || this._pendingDeleteId !== null) {
      this._needsReconnectUpdate = true;
    }
    this._pendingDeleteId = null;
    this._resetSaveState();
  }

  public syncForEntry(entryId: string | null | undefined): void {
    const key = localFavoritesStorageKey(entryId);
    if (key === this._loadedStorageKey) return;
    const restoreSaveFocus = this._saveOpen && this._isFocusInSaveBar();
    const restoreDeleteFocus = this._pendingDeleteId !== null && this._isFocusInDeleteConfirm();
    this._pendingDeleteId = null;
    this._resetSaveState();
    this._favorites = this._readAndSyncScope(entryId, key);
    this._cb.onSyncFavorites(this._favorites);
    this._host.requestUpdate();
    if (restoreSaveFocus) {
      this._focusFavoriteOr(_SAVE_TRIGGER_FALLBACK_SELECTORS);
    } else if (restoreDeleteFocus) {
      this._focusFavoriteOr(_DELETE_FALLBACK_SELECTORS);
    }
  }

  public closeSave(): void {
    if (!this._saveOpen) return;
    this._resetSaveState();
    this._host.requestUpdate();
  }

  public closeDeleteConfirm(): void {
    if (this._pendingDeleteId === null) return;
    this._pendingDeleteId = null;
    this._focusGen += 1;
    this._host.requestUpdate();
  }

  public requestDelete(favorite: CrossVentLocalFavorite): boolean {
    if (this._pendingDeleteId === favorite.id) {
      this.cancelDelete();
      return false;
    }
    if (!this._favorites.some((f) => f.id === favorite.id)) {
      return false;
    }
    if (this._saveOpen) {
      this._resetSaveState();
    }
    this._pendingDeleteId = favorite.id;
    this._host.requestUpdate();
    this._afterUpdate((root) => {
      const cancelBtn = root.querySelector<HTMLButtonElement>(".mv-cv-fav-delete-cancel");
      if (cancelBtn && !cancelBtn.disabled && !cancelBtn.hidden) {
        cancelBtn.focus();
        return;
      }
      const confirmBtn = root.querySelector<HTMLButtonElement>(".mv-cv-fav-delete-confirm");
      if (confirmBtn && !confirmBtn.disabled && !confirmBtn.hidden) {
        confirmBtn.focus();
      }
    });
    return true;
  }

  public cancelDelete(): void {
    if (this._pendingDeleteId === null) return;
    const targetId = this._pendingDeleteId;
    this._pendingDeleteId = null;
    this._host.requestUpdate();
    this._focusFavoriteDeleteOr(_DELETE_FALLBACK_SELECTORS, targetId);
  }

  public handleDeleteConfirmKeyDown(ev: KeyboardEvent, disabled = false): boolean {
    if (disabled || this._pendingDeleteId === null || !_isPlainKeyPress(ev, "Escape")) {
      return false;
    }
    ev.preventDefault();
    ev.stopPropagation();
    this.cancelDelete();
    return true;
  }

  public confirmDelete(data: CrossVentilationPayload): boolean {
    const target = this.pendingDeleteFavorite;
    if (!target) {
      this.closeDeleteConfirm();
      return false;
    }
    this._pendingDeleteId = null;
    return this.deleteFavorite(data, target);
  }

  public setSaveName(value: string): void {
    if (!this._saveOpen) return;
    const next = value.slice(0, MAX_FAVORITE_NAME_LENGTH);
    if (next === this._saveName) return;
    this._saveName = next;
    this._host.requestUpdate();
  }

  public openSave(
    data: CrossVentilationPayload,
    roles: Readonly<Record<string, CrossVentRole>>,
  ): boolean {
    const latest = this._readAndSyncScope(data.entry_id);
    this._favorites = latest;
    this._cb.onSyncFavorites(latest);
    if (latest.length >= MAX_LOCAL_FAVORITES) {
      this._resetSaveState();
      this._host.requestUpdate();
      this._focusFavoriteOr(_LIMIT_REACHED_FALLBACK_SELECTORS);
      return false;
    }
    const defaultName = buildDefaultFavoriteName(data.units, roles, latest);
    if (!defaultName) {
      this._resetSaveState();
      this._host.requestUpdate();
      return false;
    }
    this._pendingDeleteId = null;
    this._saveName = defaultName;
    this._saveOpen = true;
    this._host.requestUpdate();
    this._afterUpdate((root) => {
      const input = root.querySelector<HTMLInputElement>(".mv-cv-save-input");
      if (input && !input.disabled && !input.hidden) {
        input.focus();
        input.select();
      }
    });
    return true;
  }

  public cancelSave(): void {
    if (!this._saveOpen) return;
    this._resetSaveState();
    this._host.requestUpdate();
    this._focusFavoriteOr(_SAVE_TRIGGER_FALLBACK_SELECTORS);
  }

  public handleSaveBarKeyDown(ev: KeyboardEvent, disabled = false): boolean {
    if (disabled || !this._saveOpen || !_isPlainKeyPress(ev, "Escape")) {
      return false;
    }
    ev.preventDefault();
    ev.stopPropagation();
    this.cancelSave();
    return true;
  }

  public handleSaveInputKeyDown(
    ev: KeyboardEvent,
    data: CrossVentilationPayload,
    roles: Readonly<Record<string, CrossVentRole>>,
    airflow: number,
    balanceAirflow: boolean,
    disabled = false,
  ): boolean {
    if (disabled || !this._saveOpen || !_isPlainKeyPress(ev, "Enter")) {
      return false;
    }
    ev.preventDefault();
    return this.confirmSave(data, roles, airflow, balanceAirflow);
  }

  public confirmSave(
    data: CrossVentilationPayload,
    roles: Readonly<Record<string, CrossVentRole>>,
    airflow: number,
    balanceAirflow: boolean,
  ): boolean {
    if (!this._saveOpen) return false;
    const latest = this._readAndSyncScope(data.entry_id);
    const created = createLocalFavorite(
      this._saveName,
      data.units,
      roles,
      airflow,
      balanceAirflow,
      latest,
    );
    if (!created) {
      this._favorites = latest;
      const atLimit = latest.length >= MAX_LOCAL_FAVORITES;
      const missingDraftSides = !atLimit && this._saveName.trim().length > 0;
      if (atLimit || missingDraftSides) {
        this._resetSaveState();
      }
      this._cb.onSyncFavorites(latest);
      this._host.requestUpdate();
      if (atLimit || missingDraftSides) {
        this._focusFavoriteOr(
          atLimit ? _LIMIT_REACHED_FALLBACK_SELECTORS : _SAVE_TRIGGER_FALLBACK_SELECTORS,
        );
      }
      return false;
    }
    if (!saveLocalFavorites(data.entry_id, created.next, this._resolveStorage())) {
      this._handleStorageWriteError(latest);
      return false;
    }
    this._favorites = created.next;
    this._resetSaveState();
    this._cb.onSaved(created.favorite.id);
    this._host.requestUpdate();
    showToast(
      tCard(CROSS_VENT_CARD_I18N, this._cb.getLang(), "toast_favorite_saved", {
        name: created.favorite.name,
      }),
      { host: this._host, kind: "info" },
    );
    if (created.next.length < MAX_LOCAL_FAVORITES) {
      this._focusFavoriteOr(_SAVE_TRIGGER_FALLBACK_SELECTORS);
    } else {
      this._focusFavoriteOr(_LIMIT_REACHED_FALLBACK_SELECTORS, created.favorite.id);
    }
    return true;
  }

  public deleteFavorite(data: CrossVentilationPayload, favorite: CrossVentLocalFavorite): boolean {
    if (this._pendingDeleteId === favorite.id) {
      this._pendingDeleteId = null;
    }
    const latest = this._readAndSyncScope(data.entry_id);
    const deletedIdx = latest.findIndex((f) => f.id === favorite.id);
    const next = removeLocalFavorite(latest, favorite.id);
    if (deletedIdx !== -1 && !saveLocalFavorites(data.entry_id, next, this._resolveStorage())) {
      this._handleStorageWriteError(latest);
      return false;
    }
    this._favorites = next;
    this._cb.onSyncFavorites(next);
    this._cb.onDeleted(favorite.id);
    this._host.requestUpdate();
    showToast(
      tCard(CROSS_VENT_CARD_I18N, this._cb.getLang(), "toast_favorite_deleted", {
        name: favorite.name,
      }),
      { host: this._host, kind: "info" },
    );
    const adjacentId =
      next.length > 0 ? next[Math.min(Math.max(0, deletedIdx), next.length - 1)].id : null;
    this._focusFavoriteOr(_DELETE_FALLBACK_SELECTORS, adjacentId);
    return true;
  }

  private _handleStorageWriteError(latest: readonly CrossVentLocalFavorite[]): void {
    this._favorites = latest;
    this._cb.onSyncFavorites(latest);
    this._host.requestUpdate();
    showToast(tCard(CROSS_VENT_CARD_I18N, this._cb.getLang(), "toast_favorite_storage_error"), {
      host: this._host,
      kind: "error",
    });
  }

  private _resolveWindow(): Window | null {
    return this._host.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
  }

  private _resolveStorage(): Storage | null {
    const win = this._resolveWindow();
    if (!win) return null;
    try {
      return win.localStorage ?? null;
    } catch {
      return null;
    }
  }

  private _attachStorageListener(): void {
    const win = this._resolveWindow();
    if (!win) {
      this._detachStorageListener();
      return;
    }
    if (this._listeningWindow === win) return;
    this._detachStorageListener();
    win.addEventListener("storage", this._onStorage);
    this._listeningWindow = win;
  }

  private _detachStorageListener(): void {
    const win = this._listeningWindow;
    if (!win) return;
    this._listeningWindow = null;
    win.removeEventListener("storage", this._onStorage);
  }

  private _readAndSyncScope(
    entryId: string | null | undefined,
    storageKey = localFavoritesStorageKey(entryId),
  ): CrossVentLocalFavorite[] {
    this._loadedStorageKey = storageKey;
    this._loadedEntryId = entryId ?? null;
    return loadLocalFavorites(entryId, this._resolveStorage());
  }

  private _resetSaveState(): void {
    this._saveOpen = false;
    this._saveName = "";
    this._focusGen += 1;
  }

  private _isFocusInSaveBar(): boolean {
    const active = this._host.shadowRoot?.activeElement;
    return Boolean(active?.closest(".mv-cv-save-bar"));
  }

  private _isFocusInDeleteConfirm(): boolean {
    const active = this._host.shadowRoot?.activeElement;
    return Boolean(active?.closest(".mv-cv-fav-confirm"));
  }

  private _afterUpdate(fn: (root: ShadowRoot) => void): void {
    const gen = ++this._focusGen;
    void this._host.updateComplete.then(
      () => {
        if (gen !== this._focusGen || !this._host.isConnected) return;
        const root = this._host.shadowRoot;
        if (!root) return;
        fn(root);
      },
      () => {
        // Ignore rejected updateComplete promises (e.g. teardown mid-render).
      },
    );
  }

  private _focusFavoriteOr(selectors: readonly string[], favoriteId?: string | null): void {
    this._afterUpdate((root) => {
      if (favoriteId) {
        const pills = root.querySelectorAll<HTMLElement>(".mv-cv-fav-pill");
        for (const pill of pills) {
          if (pill.dataset.favoriteId !== favoriteId) continue;
          const btn = pill.querySelector<HTMLButtonElement>(".mv-cv-fav-apply");
          if (btn && !btn.disabled && !btn.hidden) {
            btn.focus();
            return;
          }
          break;
        }
      }
      focusShadowElement(this._host, selectors);
    });
  }

  private _focusFavoriteDeleteOr(selectors: readonly string[], favoriteId: string): void {
    this._afterUpdate((root) => {
      const pills = root.querySelectorAll<HTMLElement>(".mv-cv-fav-pill");
      for (const pill of pills) {
        if (pill.dataset.favoriteId !== favoriteId) continue;
        const delBtn = pill.querySelector<HTMLButtonElement>(".mv-cv-fav-delete");
        if (delBtn && !delBtn.disabled && !delBtn.hidden) {
          delBtn.focus();
          return;
        }
        const applyBtn = pill.querySelector<HTMLButtonElement>(".mv-cv-fav-apply");
        if (applyBtn && !applyBtn.disabled && !applyBtn.hidden) {
          applyBtn.focus();
          return;
        }
        break;
      }
      focusShadowElement(this._host, selectors);
    });
  }
}
