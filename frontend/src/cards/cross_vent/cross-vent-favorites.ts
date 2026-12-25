/**
 * Reactive controller for browser-local cross-ventilation studio favorites
 * (`localStorage` persistence, cross-tab `storage` syncing, inline save bar,
 * and accessible focus restoration).
 */

import type { ReactiveController, ReactiveControllerHost } from "lit";

import { CROSS_VENT_CARD_I18N } from "../../generated/i18n/cross_vent.ts";
import type { CrossVentilationPayload } from "../../generated/ws_types.ts";
import { showToast } from "../../toast.ts";
import { focusShadowElement, resolveCardLabels } from "../shared.ts";
import {
  buildDefaultFavoriteName,
  type CrossVentLocalFavorite,
  type CrossVentRole,
  createLocalFavorite,
  loadLocalFavorites,
  localFavoritesStorageKey,
  MAX_LOCAL_FAVORITES,
  removeLocalFavorite,
  saveLocalFavorites,
} from "./cross-vent-logic.ts";

export type CrossVentFavoritesHost = ReactiveControllerHost &
  HTMLElement & {
    readonly updateComplete: Promise<unknown>;
    readonly shadowRoot: ShadowRoot | null;
  };

export interface CrossVentFavoritesCallbacks {
  getEntryId: () => string | null | undefined;
  getLang: () => string;
  onSyncFavorites: (favorites: readonly CrossVentLocalFavorite[]) => void;
  onSaved: (favoriteId: string) => void;
  onDeleted: (favoriteId: string) => void;
}

export class CrossVentFavoritesController implements ReactiveController {
  private readonly _host: CrossVentFavoritesHost;
  private readonly _cb: CrossVentFavoritesCallbacks;
  private _loadedEntryId: string | null = null;

  public favorites: CrossVentLocalFavorite[] = [];
  public saveOpen = false;
  public saveName = "";

  private readonly _onStorage = (ev: StorageEvent): void => {
    if (!this._loadedEntryId) return;
    const expectedKey = localFavoritesStorageKey(this._loadedEntryId);
    if (ev.key !== null && ev.key !== expectedKey) return;
    const fresh = loadLocalFavorites(this._loadedEntryId);
    this.favorites = fresh;
    this._cb.onSyncFavorites(fresh);
    this._host.requestUpdate();
  };

  constructor(host: CrossVentFavoritesHost, callbacks: CrossVentFavoritesCallbacks) {
    this._host = host;
    this._cb = callbacks;
    host.addController(this);
  }

  hostConnected(): void {
    if (typeof window !== "undefined") {
      window.addEventListener("storage", this._onStorage);
    }
    const entryId = this._cb.getEntryId();
    if (entryId !== undefined) {
      this._loadScope(entryId);
    }
  }

  hostDisconnected(): void {
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", this._onStorage);
    }
    this._loadedEntryId = null;
    this.saveOpen = false;
    this.saveName = "";
  }

  public syncForEntry(entryId: string | null | undefined): void {
    const scope = entryId?.trim() || "default";
    if (scope === this._loadedEntryId) return;
    this._loadScope(entryId);
    this.saveOpen = false;
    this.saveName = "";
    this._host.requestUpdate();
  }

  public closeSave(): void {
    if (!this.saveOpen) return;
    this.saveOpen = false;
    this._host.requestUpdate();
  }

  public setSaveName(value: string): void {
    this.saveName = value;
    this._host.requestUpdate();
  }

  public openSave(
    data: CrossVentilationPayload,
    roles: Readonly<Record<string, CrossVentRole>>,
  ): void {
    const latest = loadLocalFavorites(data.entry_id);
    this.favorites = latest;
    if (latest.length >= MAX_LOCAL_FAVORITES) {
      this._host.requestUpdate();
      return;
    }
    this.saveName = buildDefaultFavoriteName(data.units, roles, latest);
    this.saveOpen = true;
    this._host.requestUpdate();
    void this._host.updateComplete.then(() => {
      if (!this._host.isConnected) return;
      const input = this._host.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
      input?.focus();
      input?.select();
    });
  }

  public cancelSave(): void {
    this.saveOpen = false;
    this.saveName = "";
    this._host.requestUpdate();
    focusShadowElement(this._host, [
      ".mv-cv-save-trigger",
      ".mv-cv-start-btn",
      ".mv-cv-resume-btn",
    ]);
  }

  public confirmSave(
    data: CrossVentilationPayload,
    roles: Readonly<Record<string, CrossVentRole>>,
    airflow: number,
    balanceAirflow: boolean,
  ): void {
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._cb.getLang());
    const latest = loadLocalFavorites(data.entry_id);
    const created = createLocalFavorite(
      this.saveName,
      data.units,
      roles,
      airflow,
      balanceAirflow,
      latest,
    );
    if (!created) {
      this.favorites = latest;
      if (latest.length >= MAX_LOCAL_FAVORITES) {
        this.saveOpen = false;
        this.saveName = "";
        this._focusFavoriteOr([".mv-cv-fav-apply", ".mv-cv-start-btn"]);
      }
      this._host.requestUpdate();
      return;
    }
    if (!saveLocalFavorites(data.entry_id, created.next)) {
      showToast(labels.toast_favorite_storage_error, { host: this._host, kind: "error" });
      return;
    }
    this.favorites = created.next;
    this.saveOpen = false;
    this.saveName = "";
    this._cb.onSaved(created.favorite.id);
    this._host.requestUpdate();
    showToast(labels.toast_favorite_saved.replaceAll("{name}", created.favorite.name), {
      host: this._host,
      kind: "info",
    });
    if (created.next.length < MAX_LOCAL_FAVORITES) {
      focusShadowElement(this._host, [".mv-cv-save-trigger", ".mv-cv-start-btn"]);
    } else {
      this._focusFavoriteOr([".mv-cv-fav-apply", ".mv-cv-start-btn"], created.favorite.id);
    }
  }

  public deleteFavorite(data: CrossVentilationPayload, favorite: CrossVentLocalFavorite): void {
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._cb.getLang());
    const latest = loadLocalFavorites(data.entry_id);
    const deletedIdx = latest.findIndex((f) => f.id === favorite.id);
    const next = removeLocalFavorite(latest, favorite.id);
    if (!saveLocalFavorites(data.entry_id, next)) {
      showToast(labels.toast_favorite_storage_error, { host: this._host, kind: "error" });
      return;
    }
    this.favorites = next;
    this._cb.onDeleted(favorite.id);
    this._host.requestUpdate();
    showToast(labels.toast_favorite_deleted.replaceAll("{name}", favorite.name), {
      host: this._host,
      kind: "info",
    });
    const adjacentId =
      next.length > 0
        ? (next[Math.min(Math.max(0, deletedIdx), next.length - 1)]?.id ?? null)
        : null;
    this._focusFavoriteOr(
      [".mv-cv-preset-btn", ".mv-cv-save-trigger", ".mv-cv-start-btn", ".mv-cv-resume-btn"],
      adjacentId,
    );
  }

  private _loadScope(entryId: string | null | undefined): void {
    const scope = entryId?.trim() || "default";
    this._loadedEntryId = scope;
    this.favorites = loadLocalFavorites(entryId);
    this._cb.onSyncFavorites(this.favorites);
  }

  private _focusFavoriteOr(selectors: readonly string[], favoriteId?: string | null): void {
    if (!favoriteId) {
      focusShadowElement(this._host, selectors);
      return;
    }
    void this._host.updateComplete.then(() => {
      if (!this._host.isConnected) return;
      const pills = Array.from(
        this._host.shadowRoot?.querySelectorAll<HTMLElement>(".mv-cv-fav-pill") ?? [],
      );
      const match = pills.find((el) => el.dataset.favoriteId === favoriteId);
      const btn = match?.querySelector<HTMLButtonElement>(".mv-cv-fav-apply");
      if (btn && !btn.disabled) {
        btn.focus();
        return;
      }
      focusShadowElement(this._host, selectors);
    });
  }
}
