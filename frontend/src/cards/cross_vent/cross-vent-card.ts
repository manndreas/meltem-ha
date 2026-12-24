/**
 * `custom:meltem-cross-ventilation-card` — Interactive Cross-Ventilation Studio.
 *
 * Provides 3-way unit role assignment (Supply | Unchanged | Extract), real-time
 * frost-protection, gateway-offline, capacity, and write-confirmation guards,
 * live distribution preview matching `services._distribute_airflow`, direction
 * swapping, optional scene presets, and one-click balanced return.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { CROSS_VENT_CARD_I18N } from "../../generated/i18n/cross_vent.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import {
  formatDashSep,
  formatPercent,
  formatTemperature,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_DIVIDER_LIST_STYLES,
  MV_SEGMENTED_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  renderCardSkeleton,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import { callHaService, resolveCardLabels, resolveCardLang } from "../shared.ts";
import {
  allCrossVentUnitsSensorCapable,
  buildDefaultFavoriteName,
  type CrossVentCardConfig,
  type CrossVentCommonLabels,
  type CrossVentIssue,
  type CrossVentLabels,
  type CrossVentLocalFavorite,
  type CrossVentPlan,
  type CrossVentPresetConfig,
  type CrossVentRole,
  type CrossVentSuggestion,
  type CrossVentSuggestionKind,
  type CrossVentWriteSummary,
  computeCrossVentCardTone,
  computeCrossVentPlan,
  computeCrossVentStatusPill,
  computeSmartCrossVentSuggestions,
  computeUnitWriteBadge,
  countMissingUnitRefs,
  createLocalFavorite,
  DEFAULT_CROSS_VENT_AIRFLOW,
  DEFAULT_RESUME_BALANCED_AIRFLOW,
  draftFromActiveCrossVent,
  hasCrossVentSensorUnits,
  hasOnlineCrossVentSensorUnits,
  loadLocalFavorites,
  localFavoritesStorageKey,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  normalizeCrossVentConfig,
  planSensorReturn,
  removeLocalFavorite,
  rolesFromPreset,
  rolesFromSuggestion,
  rolesMatchSuggestion,
  saveLocalFavorites,
  summarizeCrossVentWriteState,
  swapRoles,
} from "./cross-vent-logic.ts";
import { CROSS_VENT_CARD_STYLES } from "./cross-vent-styles.ts";

export class MeltemCrossVentilationCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_DIVIDER_LIST_STYLES,
    MV_SEGMENTED_STYLES,
    MV_STATUS_TONE_STYLES,
    CROSS_VENT_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _roles: { state: true },
    _airflow: { state: true },
    _balanceAirflow: { state: true },
    _activePreset: { state: true },
    _activeFavoriteId: { state: true },
    _activeSuggestion: { state: true },
    _favorites: { state: true },
    _saveOpen: { state: true },
    _saveName: { state: true },
    _busyAction: { state: true },
    _actionError: { state: true },
  };

  declare private _config: CrossVentCardConfig;
  declare private _roles: Record<string, CrossVentRole>;
  declare private _airflow: number;
  declare private _balanceAirflow: boolean;
  declare private _activePreset: string | null;
  declare private _activeFavoriteId: string | null;
  declare private _activeSuggestion: CrossVentSuggestionKind | null;
  declare private _favorites: CrossVentLocalFavorite[];
  declare private _saveOpen: boolean;
  declare private _saveName: string;
  declare private _busyAction: "start" | "resume" | "sensor" | null;
  declare private _actionError: string | null;

  private _userDirty = false;
  private _actionGen = 0;
  private _loadedFavoritesEntryId: string | null = null;
  private readonly _widget: WidgetDataController<CrossVentilationPayload>;

  private readonly _onStorage = (ev: StorageEvent): void => {
    if (!this._loadedFavoritesEntryId) return;
    const expectedKey = localFavoritesStorageKey(this._loadedFavoritesEntryId);
    if (ev.key !== null && ev.key !== expectedKey) return;
    const fresh = loadLocalFavorites(this._loadedFavoritesEntryId);
    this._favorites = fresh;
    if (this._activeFavoriteId && !fresh.some((f) => f.id === this._activeFavoriteId)) {
      this._activeFavoriteId = null;
    }
  };

  constructor() {
    super();
    this._config = {};
    this._roles = {};
    this._airflow = DEFAULT_CROSS_VENT_AIRFLOW;
    this._balanceAirflow = true;
    this._activePreset = null;
    this._activeFavoriteId = null;
    this._activeSuggestion = null;
    this._favorites = [];
    this._saveOpen = false;
    this._saveName = "";
    this._busyAction = null;
    this._actionError = null;
    this._widget = new WidgetDataController<CrossVentilationPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_cross_ventilation",
      fallbackType: "meltem_ventilation/cross_ventilation",
      getParams: () => ({
        language: resolveCardLang(this._widget.hass, this._config.language),
      }),
      getWatchKey: () => this._watchKey(),
      onData: (payload) => this._onPayload(payload),
    });
  }

  static getStubConfig(): Record<string, unknown> {
    return cardMeta("meltem-cross-ventilation-card").stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-cross-ventilation-card").configForm?.() ?? {};
  }

  setConfig(config: CrossVentCardConfig): void {
    const normalized = normalizeCrossVentConfig(config);
    this._config = normalized;

    const prevAirflow = this._airflow;
    const prevBalance = this._balanceAirflow;
    const unitMax = this._loadedUnitMaxAirflow();
    const defaultFlow = normalized.default_airflow ?? DEFAULT_CROSS_VENT_AIRFLOW;
    this._airflow = unitMax !== null ? Math.min(unitMax, defaultFlow) : defaultFlow;
    this._balanceAirflow = normalized.default_balance_airflow ?? true;

    const presets = normalized.presets ?? [];
    if (this._activePreset && !presets.some((p) => p.name === this._activePreset)) {
      this._activePreset = null;
    }
    if (this._airflow !== prevAirflow || this._balanceAirflow !== prevBalance) {
      this._activeFavoriteId = null;
      this._activeSuggestion = null;
    }
    this._widget.resetForConfig(false);
  }

  set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  getCardSize(): number {
    return resolveCardSize(cardMeta("meltem-cross-ventilation-card"));
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(cardMeta("meltem-cross-ventilation-card"));
  }

  override connectedCallback(): void {
    super.connectedCallback();
    if (typeof window !== "undefined") {
      window.addEventListener("storage", this._onStorage);
    }
    const existingData = this._widget.data;
    if (existingData?.found) {
      const favScope = existingData.entry_id?.trim() || "default";
      this._loadedFavoritesEntryId = favScope;
      this._favorites = loadLocalFavorites(existingData.entry_id);
      if (this._activeFavoriteId && !this._favorites.some((f) => f.id === this._activeFavoriteId)) {
        this._activeFavoriteId = null;
      }
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    if (typeof window !== "undefined") {
      window.removeEventListener("storage", this._onStorage);
    }
    this._actionGen += 1;
    this._busyAction = null;
    this._loadedFavoritesEntryId = null;
    this._saveOpen = false;
    this._saveName = "";
  }

  private _loadedUnitMaxAirflow(): number | null {
    const data = this._widget.data;
    if (!data?.found || data.units.length === 0) return null;
    return Math.max(1, ...data.units.map((u) => u.max_airflow));
  }

  private _watchKey(): string {
    const states = this._widget.hass?.states;
    const data = this._widget.data;
    if (!states || !data?.found) return "";
    const idSet = new Set<string>();
    for (const id of Object.values(data.gateway_entities ?? {})) {
      if (id) idSet.add(id);
    }
    for (const unit of data.units) {
      if (unit.operation_mode_entity_id) idSet.add(unit.operation_mode_entity_id);
      for (const id of Object.values(unit.entities ?? {})) {
        if (id) idSet.add(id);
      }
    }
    return Array.from(idSet)
      .sort()
      .map((id) => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_updated ?? ""}`)
      .join("|");
  }

  private _lang(): string {
    return (
      this._config.language ||
      this._widget.hass?.locale?.language ||
      this._widget.hass?.language ||
      this._widget.data?.language ||
      "en"
    );
  }

  private _onPayload(payload: CrossVentilationPayload): void {
    if (!payload.found) return;

    const favScope = payload.entry_id?.trim() || "default";
    if (favScope !== this._loadedFavoritesEntryId) {
      this._loadedFavoritesEntryId = favScope;
      this._favorites = loadLocalFavorites(payload.entry_id);
      if (this._activeFavoriteId && !this._favorites.some((f) => f.id === this._activeFavoriteId)) {
        this._activeFavoriteId = null;
      }
      this._saveOpen = false;
      this._saveName = "";
    }

    if (this._userDirty) return;

    const unitMax =
      payload.units.length > 0 ? Math.max(1, ...payload.units.map((u) => u.max_airflow)) : 100;

    if (payload.active_cross_ventilation.active) {
      const draft = draftFromActiveCrossVent(payload.units, payload.active_cross_ventilation);
      this._roles = draft.roles;
      this._airflow = Math.min(unitMax, draft.airflow);
      this._balanceAirflow = draft.balanceAirflow;
    } else if (this._airflow > unitMax) {
      this._airflow = unitMax;
    }
  }

  private _setUnitRole(unitKey: string, role: CrossVentRole): void {
    this._userDirty = true;
    this._roles = { ...this._roles, [unitKey]: role };
    this._activePreset = null;
    this._activeFavoriteId = null;
    this._activeSuggestion = null;
    this._actionError = null;
    const roleValues = Object.values(this._roles);
    if (!roleValues.includes("supply") || !roleValues.includes("extract")) {
      this._saveOpen = false;
    }
  }

  private _applyPreset(
    units: readonly CrossVentilationUnitPayload[],
    preset: CrossVentPresetConfig,
  ): void {
    this._userDirty = true;
    this._roles = rolesFromPreset(units, preset);
    if (typeof preset.airflow === "number" && Number.isFinite(preset.airflow)) {
      this._airflow = Math.min(100, Math.max(1, Math.round(preset.airflow)));
    }
    if (typeof preset.balance_airflow === "boolean") {
      this._balanceAirflow = preset.balance_airflow;
    }
    this._activePreset = preset.name;
    this._activeFavoriteId = null;
    this._activeSuggestion = null;
    this._saveOpen = false;
    this._actionError = null;
  }

  private _applyFavorite(
    units: readonly CrossVentilationUnitPayload[],
    favorite: CrossVentLocalFavorite,
  ): void {
    this._userDirty = true;
    this._roles = rolesFromPreset(units, favorite);
    this._airflow = Math.min(100, Math.max(1, Math.round(favorite.airflow)));
    this._balanceAirflow = favorite.balance_airflow;
    this._activePreset = null;
    this._activeFavoriteId = favorite.id;
    this._activeSuggestion = null;
    this._saveOpen = false;
    this._actionError = null;
    const missingCount = countMissingUnitRefs(units, favorite);
    if (missingCount > 0) {
      const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
      showToast(
        labels.toast_favorite_missing_units
          .replaceAll("{name}", favorite.name)
          .replaceAll("{count}", String(missingCount)),
        { host: this, kind: "warning" },
      );
    }
  }

  private _applySuggestion(
    units: readonly CrossVentilationUnitPayload[],
    suggestion: CrossVentSuggestion,
  ): void {
    this._userDirty = true;
    const nextRoles = rolesFromSuggestion(units, suggestion);
    this._roles = nextRoles;
    const previewPlan = computeCrossVentPlan(units, nextRoles, this._airflow, this._balanceAirflow);
    if (previewPlan.maxFeasibleAirflow > 0 && this._airflow > previewPlan.maxFeasibleAirflow) {
      this._airflow = previewPlan.maxFeasibleAirflow;
    }
    this._activePreset = null;
    this._activeFavoriteId = null;
    this._activeSuggestion = suggestion.kind;
    this._saveOpen = false;
    this._actionError = null;
  }

  private _focusFirstAvailable(selectors: readonly string[], favoriteId?: string | null): void {
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      if (favoriteId) {
        const pills = Array.from(
          this.shadowRoot?.querySelectorAll<HTMLElement>(".mv-cv-fav-pill") ?? [],
        );
        const match = pills.find((el) => el.dataset.favoriteId === favoriteId);
        const btn = match?.querySelector<HTMLButtonElement>(".mv-cv-fav-apply");
        if (btn && !btn.disabled) {
          btn.focus();
          return;
        }
      }
      for (const selector of selectors) {
        const candidates = Array.from(
          this.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? [],
        );
        const target = candidates.find(
          (el) => !(el as HTMLButtonElement | HTMLInputElement).disabled,
        );
        if (target) {
          target.focus();
          return;
        }
      }
    });
  }

  private _dismissActionError(): void {
    this._actionError = null;
    this._focusFirstAvailable([
      ".mv-cv-start-btn",
      ".mv-cv-resume-btn",
      ".mv-cv-sensor-btn",
      ".mv-cv-role-btn",
    ]);
  }

  private _openSaveFavorite(data: CrossVentilationPayload): void {
    const latest = loadLocalFavorites(data.entry_id);
    this._favorites = latest;
    if (latest.length >= MAX_LOCAL_FAVORITES) return;
    this._saveName = buildDefaultFavoriteName(data.units, this._roles, latest);
    this._saveOpen = true;
    void this.updateComplete.then(() => {
      const input = this.shadowRoot?.querySelector<HTMLInputElement>(".mv-cv-save-input");
      input?.focus();
      input?.select();
    });
  }

  private _cancelSaveFavorite(): void {
    this._saveOpen = false;
    this._saveName = "";
    this._focusFirstAvailable([".mv-cv-save-trigger", ".mv-cv-start-btn", ".mv-cv-resume-btn"]);
  }

  private _confirmSaveFavorite(data: CrossVentilationPayload): void {
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    const latest = loadLocalFavorites(data.entry_id);
    const created = createLocalFavorite(
      this._saveName,
      data.units,
      this._roles,
      this._airflow,
      this._balanceAirflow,
      latest,
    );
    if (!created) {
      this._favorites = latest;
      if (latest.length >= MAX_LOCAL_FAVORITES) {
        this._saveOpen = false;
        this._saveName = "";
        this._focusFirstAvailable([".mv-cv-fav-apply", ".mv-cv-start-btn"]);
      }
      return;
    }
    if (!saveLocalFavorites(data.entry_id, created.next)) {
      showToast(labels.toast_favorite_storage_error, { host: this, kind: "error" });
      return;
    }
    this._favorites = created.next;
    this._activePreset = null;
    this._activeFavoriteId = created.favorite.id;
    this._activeSuggestion = null;
    this._saveOpen = false;
    this._saveName = "";
    showToast(labels.toast_favorite_saved.replaceAll("{name}", created.favorite.name), {
      host: this,
      kind: "info",
    });
    if (created.next.length < MAX_LOCAL_FAVORITES) {
      this._focusFirstAvailable([".mv-cv-save-trigger", ".mv-cv-start-btn"], null);
    } else {
      this._focusFirstAvailable([".mv-cv-fav-apply", ".mv-cv-start-btn"], created.favorite.id);
    }
  }

  private _deleteFavorite(data: CrossVentilationPayload, favorite: CrossVentLocalFavorite): void {
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    const latest = loadLocalFavorites(data.entry_id);
    const deletedIdx = latest.findIndex((f) => f.id === favorite.id);
    const next = removeLocalFavorite(latest, favorite.id);
    if (!saveLocalFavorites(data.entry_id, next)) {
      showToast(labels.toast_favorite_storage_error, { host: this, kind: "error" });
      return;
    }
    this._favorites = next;
    if (this._activeFavoriteId === favorite.id) {
      this._activeFavoriteId = null;
    }
    showToast(labels.toast_favorite_deleted.replaceAll("{name}", favorite.name), {
      host: this,
      kind: "info",
    });
    const adjacentId =
      next.length > 0
        ? (next[Math.min(Math.max(0, deletedIdx), next.length - 1)]?.id ?? null)
        : null;
    this._focusFirstAvailable(
      [".mv-cv-preset-btn", ".mv-cv-save-trigger", ".mv-cv-start-btn", ".mv-cv-resume-btn"],
      adjacentId,
    );
  }

  private _onSwapDirection(): void {
    this._userDirty = true;
    this._roles = swapRoles(this._roles);
    this._activePreset = null;
    this._activeFavoriteId = null;
    this._activeSuggestion = null;
    this._actionError = null;
  }

  private _setAirflow(value: number): void {
    this._userDirty = true;
    this._airflow = Math.max(1, Math.round(value));
    this._activePreset = null;
    this._activeFavoriteId = null;
    this._activeSuggestion = null;
    this._actionError = null;
  }

  private _toggleBalance(): void {
    this._userDirty = true;
    this._balanceAirflow = !this._balanceAirflow;
    this._activePreset = null;
    this._activeFavoriteId = null;
    this._activeSuggestion = null;
    this._actionError = null;
  }

  private async _startCrossVentilation(plan: CrossVentPlan): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busyAction !== null || !plan.canStart) return;
    const supplyDevices = plan.supplyAssignments
      .map((entry) => entry.unit.device_id)
      .filter((id): id is string => Boolean(id));
    const extractDevices = plan.extractAssignments
      .map((entry) => entry.unit.device_id)
      .filter((id): id is string => Boolean(id));
    if (supplyDevices.length === 0 || extractDevices.length === 0) return;

    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    const gen = ++this._actionGen;
    this._busyAction = "start";
    this._actionError = null;
    try {
      await callHaService(hass, "meltem_ventilation", "set_cross_ventilation", {
        supply_devices: supplyDevices,
        extract_devices: extractDevices,
        airflow: this._airflow,
        balance_airflow: this._balanceAirflow,
      });
      if (gen !== this._actionGen || !this.isConnected) return;
      const toast = labels.toast_started
        .replaceAll("{supply}", String(plan.totalSupply))
        .replaceAll("{extract}", String(plan.totalExtract));
      showToast(toast, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (gen !== this._actionGen || !this.isConnected) return;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      if (gen === this._actionGen) {
        this._busyAction = null;
      }
    }
  }

  private async _resumeBalanced(data: CrossVentilationPayload): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busyAction !== null || !data.gateway_device_id) return;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_RESUME_BALANCED_AIRFLOW);
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    const gen = ++this._actionGen;
    this._busyAction = "resume";
    this._actionError = null;
    try {
      await callHaService(
        hass,
        "meltem_ventilation",
        "set_airflow",
        {
          supply_airflow: returnFlow,
          extract_airflow: returnFlow,
        },
        { device_id: data.gateway_device_id },
      );
      if (gen !== this._actionGen || !this.isConnected) return;
      showToast(labels.toast_resumed.replaceAll("{value}", String(returnFlow)), {
        host: this,
        kind: "info",
      });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (gen !== this._actionGen || !this.isConnected) return;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      if (gen === this._actionGen) {
        this._busyAction = null;
      }
    }
  }

  private async _resumeSensorAuto(data: CrossVentilationPayload): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busyAction !== null || data.gateway_connected === false) return;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_RESUME_BALANCED_AIRFLOW);
    const lang = this._lang();
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const { sensorTargets, plainBalancedTargets } = planSensorReturn(data.units, returnFlow);
    if (sensorTargets.length === 0 && plainBalancedTargets.length === 0) {
      this._actionError = null;
      showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
      return;
    }

    const gen = ++this._actionGen;
    this._busyAction = "sensor";
    this._actionError = null;
    const updated: string[] = [];
    const reportPartialError = (unitName: string, err: unknown): void => {
      if (gen !== this._actionGen || !this.isConnected) return;
      const reason = extractHaErrorMessage(err, undefined, this._lang());
      const msg =
        updated.length > 0
          ? common.error_partial_write
              .replaceAll("{unit}", unitName)
              .replaceAll("{reason}", reason)
              .replaceAll("{updated_units}", updated.join(", "))
          : reason;
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
      if (updated.length > 0 && !this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    };
    try {
      for (const target of sensorTargets) {
        try {
          await callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: target.option,
          });
        } catch (err: unknown) {
          reportPartialError(target.unitName, err);
          return;
        }
        updated.push(target.unitName);
      }
      for (const target of plainBalancedTargets) {
        try {
          await callHaService(
            hass,
            "meltem_ventilation",
            "set_airflow",
            {
              supply_airflow: target.airflow,
              extract_airflow: target.airflow,
            },
            { device_id: target.deviceId },
          );
        } catch (err: unknown) {
          reportPartialError(target.unitName, err);
          return;
        }
        updated.push(target.unitName);
      }
      if (gen !== this._actionGen || !this.isConnected) return;
      let toast: string;
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        toast = common.toast_sensor_mixed
          .replaceAll("{sensor_count}", String(sensorTargets.length))
          .replaceAll("{plain_count}", String(plainBalancedTargets.length))
          .replaceAll("{value}", String(returnFlow));
      } else if (sensorTargets.length > 0) {
        toast =
          sensorTargets.length < data.units.length
            ? common.toast_sensor_sent_partial
                .replaceAll("{count}", String(sensorTargets.length))
                .replaceAll("{total}", String(data.units.length))
            : common.toast_sensor_sent;
      } else {
        toast = labels.toast_resumed.replaceAll("{value}", String(returnFlow));
      }
      showToast(toast, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._actionGen) {
        this._busyAction = null;
      }
    }
  }

  private _renderIssue(
    issue: CrossVentIssue,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const joinedUnits = issue.units.join(", ");
    let text = joinedUnits;
    const hasFeasibleMax =
      issue.kind === "capacity" &&
      typeof issue.suggestedMax === "number" &&
      issue.suggestedMax >= 1;

    if (issue.kind === "frost") {
      text = labels.issue_frost.replaceAll("{units}", joinedUnits);
    } else if (issue.kind === "capacity") {
      text = hasFeasibleMax
        ? labels.issue_capacity
            .replaceAll("{units}", joinedUnits)
            .replaceAll("{max}", String(issue.suggestedMax))
        : labels.issue_capacity_impossible.replaceAll("{units}", joinedUnits);
    } else if (issue.kind === "offline") {
      text = labels.issue_offline.replaceAll("{units}", joinedUnits);
    } else if (issue.kind === "device_missing") {
      text = labels.issue_device_missing.replaceAll("{units}", joinedUnits);
    }

    const icon =
      issue.severity === "error"
        ? "mdi:alert-circle-outline"
        : issue.severity === "warning"
          ? "mdi:alert-outline"
          : "mdi:information-outline";

    return html`
      <div class="mv-alert-row sev-${issue.severity}">
        <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
        <div class="mv-alert-row-text">
          <span class="mv-alert-row-title">${text}</span>
        </div>
        ${
          hasFeasibleMax
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-cv-issue-action"
                  ?disabled=${controlsBusy}
                  @click=${() => this._setAirflow(issue.suggestedMax as number)}
                >
                  ${labels.apply_max_btn.replaceAll("{max}", String(issue.suggestedMax))}
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderUnitRow(
    unit: CrossVentilationUnitPayload,
    lang: string,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const role: CrossVentRole = this._roles[unit.key] ?? "neutral";
    const frostLocked = unit.frost_protection_active === true;
    const roleDisabled = controlsBusy || frostLocked || !unit.device_id;
    const writeBadge = computeUnitWriteBadge(unit, common);
    const hasWriteError = writeBadge?.kind === "failed";
    const hasWriteWarn = writeBadge?.kind === "mismatch" || writeBadge?.kind === "unconfirmed";
    const rowTone =
      !unit.available || hasWriteError ? "is-error" : frostLocked || hasWriteWarn ? "is-warn" : "";

    return html`
      <div class="mv-divider-item mv-cv-unit-row ${rowTone}" data-unit-key=${unit.key}>
        <div class="mv-cv-unit-meta">
          <div class="mv-cv-unit-title-row">
            <span class="mv-cv-unit-name">${unit.name}</span>
            <span class="mv-cv-unit-cap">
              ${labels.unit_max.replaceAll("{max}", String(unit.max_airflow))} ${common.m3h_unit}
            </span>
            ${
              frostLocked
                ? html`
                    <span class="mv-chip is-warn">
                      <ha-icon icon="mdi:snowflake-alert" aria-hidden="true"></ha-icon>
                      <span>${labels.frost_badge}</span>
                    </span>
                  `
                : nothing
            }
            ${
              !unit.available
                ? html`
                    <span class="mv-chip is-error">
                      <ha-icon icon="mdi:lan-disconnect" aria-hidden="true"></ha-icon>
                      <span>${common.unavailable}</span>
                    </span>
                  `
                : nothing
            }
            ${
              writeBadge
                ? html`
                    <span class="mv-cv-write-badge" data-write-kind=${writeBadge.kind}>
                      <span class="mv-chip is-${writeBadge.tone}">
                        <ha-icon icon=${writeBadge.icon} aria-hidden="true"></ha-icon>
                        <span>${writeBadge.label}</span>
                      </span>
                      ${
                        writeBadge.detail
                          ? html`
                              <mv-tooltip
                                .text=${writeBadge.detail}
                                .label=${`${unit.name}: ${writeBadge.label}`}
                              ></mv-tooltip>
                            `
                          : nothing
                      }
                    </span>
                  `
                : nothing
            }
          </div>

          <div class="mv-cv-unit-context">
            ${
              unit.extract_air_temperature !== null
                ? html`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${formatTemperature(
                        unit.extract_air_temperature,
                        1,
                        lang,
                        resolveTemperatureUnit(
                          this._widget.hass,
                          unit.entities.extract_air_temperature,
                        ),
                      )}</span>
                    </span>
                  `
                : nothing
            }
            ${
              unit.humidity_extract_air !== null
                ? html`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                      <span>${formatPercent(unit.humidity_extract_air, 0, lang)}</span>
                    </span>
                  `
                : nothing
            }
            ${
              unit.co2_extract_air !== null
                ? html`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                      <span>${unit.co2_extract_air}\u00a0ppm</span>
                    </span>
                  `
                : nothing
            }
            ${
              unit.supply_air_flow !== null && unit.extract_air_flow !== null
                ? html`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                      <span aria-hidden="true">
                        ${unit.supply_air_flow} ↑ / ${unit.extract_air_flow} ↓
                      </span>
                      <span class="mv-sr-only">
                        ${labels.unit_live_flow_aria
                          .replaceAll("{supply}", String(unit.supply_air_flow))
                          .replaceAll("{extract}", String(unit.extract_air_flow))}
                      </span>
                    </span>
                  `
                : nothing
            }
          </div>
        </div>

        <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${unit.name}>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-supply ${role === "supply" ? "is-active" : ""}"
            aria-pressed=${role === "supply" ? "true" : "false"}
            ?disabled=${roleDisabled}
            @click=${() => this._setUnitRole(unit.key, "supply")}
          >
            <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
            <span>${common.supply}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-neutral ${role === "neutral" ? "is-active" : ""}"
            aria-pressed=${role === "neutral" ? "true" : "false"}
            ?disabled=${controlsBusy}
            @click=${() => this._setUnitRole(unit.key, "neutral")}
          >
            <span>${labels.role_neutral}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-extract ${role === "extract" ? "is-active" : ""}"
            aria-pressed=${role === "extract" ? "true" : "false"}
            ?disabled=${roleDisabled}
            @click=${() => this._setUnitRole(unit.key, "extract")}
          >
            <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
            <span>${common.extract}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderHeader(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    lang: string,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const statusPill = computeCrossVentStatusPill(data, plan, labels, common);
    return html`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <span>${labels.title}</span>
        </span>
        <span class="mv-cv-header-right">
          ${
            data.outdoor_air_temperature !== null
              ? html`
                  <span class="mv-chip">
                    <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                    <span>
                      ${common.outdoor_temp_chip.replaceAll(
                        "{temp}",
                        formatTemperature(
                          data.outdoor_air_temperature,
                          1,
                          lang,
                          resolveTemperatureUnit(
                            this._widget.hass,
                            data.units.find((u) => u.entities.outdoor_air_temperature)?.entities
                              .outdoor_air_temperature,
                          ),
                        ),
                      )}
                    </span>
                  </span>
                `
              : nothing
          }
          <span class="mv-chip ${statusPill.tone === "neutral" ? "" : `is-${statusPill.tone}`}">
            <ha-icon icon=${statusPill.icon} aria-hidden="true"></ha-icon>
            <span>${statusPill.label}</span>
          </span>
        </span>
      </div>
    `;
  }

  private _renderSystemAlerts(
    data: CrossVentilationPayload,
    writeSummary: CrossVentWriteSummary,
    labels: CrossVentLabels,
  ): TemplateResult {
    const gatewayOffline = data.gateway_connected === false;
    const hasWriteIssues = writeSummary.issueUnits.length > 0;
    const isEmpty = !gatewayOffline && !hasWriteIssues;

    const writeIssueSeverity = writeSummary.failedUnits.length > 0 ? "error" : "warning";
    const writeIssueIcon =
      writeIssueSeverity === "error" ? "mdi:alert-circle-outline" : "mdi:alert-outline";
    const writeIssueList = writeSummary.issueUnits
      .map((u) => (u.write_status_detail ? `${u.name} (${u.write_status_detail})` : u.name))
      .join(", ");

    return html`
      <div
        class="mv-alert-stack ${isEmpty ? "is-empty" : ""}"
        role="alert"
      >
        ${
          gatewayOffline
            ? html`
                <div class="mv-alert-row sev-error mv-cv-gateway-offline">
                  <ha-icon
                    class="mv-alert-row-icon"
                    icon="mdi:lan-disconnect"
                    aria-hidden="true"
                  ></ha-icon>
                  <div class="mv-alert-row-text">
                    <span class="mv-alert-row-title">${labels.issue_gateway_offline}</span>
                  </div>
                </div>
              `
            : nothing
        }
        ${
          hasWriteIssues
            ? html`
                <div class="mv-alert-row sev-${writeIssueSeverity} mv-cv-write-alert">
                  <ha-icon
                    class="mv-alert-row-icon"
                    icon=${writeIssueIcon}
                    aria-hidden="true"
                  ></ha-icon>
                  <div class="mv-alert-row-text">
                    <span class="mv-alert-row-title">
                      ${labels.issue_write_failed.replaceAll("{units}", writeIssueList)}
                    </span>
                  </div>
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderActiveBanner(
    data: CrossVentilationPayload,
    writeSummary: CrossVentWriteSummary,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
  ): TemplateResult {
    const activeCv = data.active_cross_ventilation;
    return html`
      <div
        class="mv-cv-live-region ${activeCv.active ? "" : "is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${
          activeCv.active
            ? html`
                <div class="mv-cv-banner">
                  <div class="mv-cv-banner-info">
                    <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                    <div class="mv-cv-banner-text">
                      <span class="mv-cv-banner-title-row">
                        <span class="mv-cv-banner-title">${common.cross_vent_active}</span>
                        ${
                          writeSummary.activePending
                            ? html`
                                <span class="mv-chip is-info mv-cv-banner-pending">
                                  <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                                  <span>${labels.active_banner_pending}</span>
                                </span>
                              `
                            : nothing
                        }
                      </span>
                      <span class="mv-cv-banner-flow">
                        ${common.cross_vent_flow
                          .replaceAll("{supply_units}", activeCv.supply_units.join(", "))
                          .replaceAll("{supply_flow}", String(activeCv.supply_flow))
                          .replaceAll("{extract_units}", activeCv.extract_units.join(", "))
                          .replaceAll("{extract_flow}", String(activeCv.extract_flow))}
                      </span>
                    </div>
                  </div>
                </div>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderSuggestions(
    data: CrossVentilationPayload,
    suggestions: readonly CrossVentSuggestion[],
    lang: string,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    if (suggestions.length === 0) return nothing;

    return html`
      <div class="mv-cv-suggestions">
        <span class="mv-cv-section-label">${labels.suggestions_label}</span>
        <div
          class="mv-cv-suggestions-row"
          role="group"
          aria-label=${labels.suggestions_label}
        >
          ${suggestions.map((suggestion) => {
            const selected =
              this._activeSuggestion === suggestion.kind &&
              rolesMatchSuggestion(data.units, this._roles, suggestion);
            let icon = "mdi:weather-windy";
            let title = labels.suggestion_summer_cooling;
            let detail = "";
            if (suggestion.kind === "summer_cooling") {
              const tempUnit = resolveTemperatureUnit(
                this._widget.hass,
                data.units.find((u) => u.entities.extract_air_temperature)?.entities
                  .extract_air_temperature ??
                  data.units.find((u) => u.entities.outdoor_air_temperature)?.entities
                    .outdoor_air_temperature,
              );
              const warmest =
                suggestion.warmestTemp !== undefined
                  ? formatTemperature(suggestion.warmestTemp, 1, lang, tempUnit)
                  : "";
              const outdoor =
                suggestion.outdoorTemp !== undefined
                  ? formatTemperature(suggestion.outdoorTemp, 1, lang, tempUnit)
                  : "";
              detail = labels.suggestion_summer_detail
                .replaceAll("{warmest}", warmest)
                .replaceAll("{outdoor}", outdoor);
            } else {
              icon = suggestion.peakCo2 !== undefined ? "mdi:molecule-co2" : "mdi:water-percent";
              title = labels.suggestion_air_quality;
              if (suggestion.peakCo2 !== undefined && suggestion.peakHumidity !== undefined) {
                detail = labels.suggestion_air_quality_both
                  .replaceAll("{co2}", String(suggestion.peakCo2))
                  .replaceAll("{humidity}", formatPercent(suggestion.peakHumidity, 0, lang));
              } else if (suggestion.peakCo2 !== undefined) {
                detail = labels.suggestion_air_quality_co2.replaceAll(
                  "{co2}",
                  String(suggestion.peakCo2),
                );
              } else if (suggestion.peakHumidity !== undefined) {
                detail = labels.suggestion_air_quality_humidity.replaceAll(
                  "{humidity}",
                  formatPercent(suggestion.peakHumidity, 0, lang),
                );
              }
            }
            return html`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-suggestion-btn ${selected ? "is-selected" : ""}"
                data-suggestion-kind=${suggestion.kind}
                aria-pressed=${selected ? "true" : "false"}
                ?disabled=${controlsBusy}
                @click=${() => this._applySuggestion(data.units, suggestion)}
              >
                <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
                <span>${title}</span>
                ${detail ? html`<span class="mv-cv-suggestion-detail">${detail}</span>` : nothing}
                <span class="mv-sr-only">${formatDashSep(lang)}${labels.suggestion_draft_only}</span>
              </button>
            `;
          })}
        </div>
      </div>
    `;
  }

  private _renderPresets(
    data: CrossVentilationPayload,
    labels: CrossVentLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    const presets = Array.isArray(this._config.presets)
      ? this._config.presets.filter((p): p is CrossVentPresetConfig =>
          Boolean(p && typeof p.name === "string" && p.name.trim()),
        )
      : [];
    const favorites = this._favorites;
    if (presets.length === 0 && favorites.length === 0) return nothing;

    const sectionLabel =
      presets.length > 0 && favorites.length > 0
        ? labels.presets_and_favorites_label
        : presets.length > 0
          ? labels.presets_label
          : labels.favorites_label;

    return html`
      <div class="mv-cv-presets">
        <span class="mv-cv-section-label">${sectionLabel}</span>
        <div class="mv-cv-presets-row" role="group" aria-label=${sectionLabel}>
          ${presets.map((preset) => {
            const selected = this._activePreset === preset.name;
            return html`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-preset-btn ${selected ? "is-selected" : ""}"
                aria-pressed=${selected ? "true" : "false"}
                ?disabled=${controlsBusy}
                @click=${() => this._applyPreset(data.units, preset)}
              >
                <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
                <span>${preset.name}</span>
              </button>
            `;
          })}
          ${favorites.map((fav) => {
            const selected = this._activeFavoriteId === fav.id;
            return html`
              <span
                class="mv-cv-fav-pill ${selected ? "is-selected" : ""}"
                data-favorite-id=${fav.id}
              >
                <button
                  type="button"
                  class="mv-cv-fav-apply"
                  aria-pressed=${selected ? "true" : "false"}
                  ?disabled=${controlsBusy}
                  @click=${() => this._applyFavorite(data.units, fav)}
                >
                  <ha-icon
                    icon=${selected ? "mdi:star" : "mdi:star-outline"}
                    aria-hidden="true"
                  ></ha-icon>
                  <span>${fav.name}</span>
                </button>
                <button
                  type="button"
                  class="mv-cv-fav-delete"
                  aria-label=${labels.favorite_delete_aria.replaceAll("{name}", fav.name)}
                  ?disabled=${controlsBusy}
                  @click=${() => this._deleteFavorite(data, fav)}
                >
                  <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
                </button>
              </span>
            `;
          })}
        </div>
      </div>
    `;
  }

  private _renderControls(
    unitMaxSlider: number,
    effectiveLimit: number | null,
    hasAnyAssigned: boolean,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const sliderMax = Math.max(unitMaxSlider, this._airflow);
    const sliderSoftMax =
      effectiveLimit !== null
        ? effectiveLimit
        : this._airflow > unitMaxSlider
          ? unitMaxSlider
          : null;
    const limitExceeded = sliderSoftMax !== null && this._airflow > sliderSoftMax;
    const sliderLabel = this._balanceAirflow ? labels.airflow_label_balanced : labels.airflow_label;
    const sliderDescription =
      sliderSoftMax !== null
        ? limitExceeded
          ? labels.slider_limit_exceeded.replaceAll("{max}", String(sliderSoftMax))
          : labels.slider_limit_hint.replaceAll("{max}", String(sliderSoftMax))
        : "";

    return html`
      <div class="mv-cv-controls">
        <div class="mv-cv-slider-head">
          <span class="mv-cv-section-label">${sliderLabel}</span>
          <span class="mv-cv-slider-readout">
            ${
              sliderSoftMax !== null
                ? html`
                    <span
                      class="mv-chip is-compact mv-cv-limit-pill ${
                        limitExceeded ? "is-warn is-exceeded" : ""
                      }"
                    >
                      ${labels.slider_limit_hint.replaceAll("{max}", String(sliderSoftMax))}
                    </span>
                  `
                : nothing
            }
            <span class="mv-cv-slider-val">${this._airflow} ${common.m3h_unit}</span>
          </span>
        </div>

        <mv-airflow-slider
          .value=${live(this._airflow)}
          .min=${1}
          .max=${sliderMax}
          .softMax=${sliderSoftMax}
          .tone=${"balanced"}
          .disabled=${controlsBusy}
          .invalid=${limitExceeded}
          .label=${sliderLabel}
          .description=${sliderDescription}
          .unitLabel=${common.m3h_unit}
          @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
            this._setAirflow(ev.detail.value);
          }}
          @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
            this._setAirflow(ev.detail.value);
          }}
        ></mv-airflow-slider>

        <div class="mv-cv-options-row">
          <span class="mv-cv-balance-wrap">
            <button
              type="button"
              role="switch"
              class="mv-cv-balance-btn ${this._balanceAirflow ? "is-active" : ""}"
              aria-checked=${this._balanceAirflow ? "true" : "false"}
              ?disabled=${controlsBusy}
              @click=${this._toggleBalance}
            >
              <span class="mv-cv-switch-track" aria-hidden="true">
                <span class="mv-cv-switch-thumb"></span>
              </span>
              <span>${labels.balance_toggle}</span>
            </button>
            <mv-tooltip
              .text=${labels.balance_tooltip}
              .label=${labels.balance_tooltip_label}
            ></mv-tooltip>
          </span>

          <button
            type="button"
            class="mv-btn-secondary mv-cv-swap-btn"
            ?disabled=${controlsBusy || !hasAnyAssigned}
            @click=${this._onSwapDirection}
          >
            <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
            <span>${labels.swap_direction}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderPreview(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    neutralUnbalancedUnits: readonly string[],
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const hasBothSides = plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0;
    const atFavoriteLimit = this._favorites.length >= MAX_LOCAL_FAVORITES;
    const pillSrText = (
      unitName: string,
      roleLabel: string,
      flow: number,
      maxAirflow: number,
      exceedsMax: boolean,
    ): string =>
      (exceedsMax ? labels.preview_pill_overloaded_aria : labels.preview_pill_aria)
        .replaceAll("{unit}", unitName)
        .replaceAll("{role}", roleLabel)
        .replaceAll("{flow}", String(flow))
        .replaceAll("{max}", String(maxAirflow));

    return html`
      <div class="mv-cv-preview" role="region" aria-label=${labels.preview_heading}>
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${labels.preview_heading}</span>
          ${
            hasBothSides
              ? html`
                  <span class="mv-chip ${plan.balanced ? "is-ok" : "is-info"}">
                    ${
                      plan.balanced
                        ? labels.preview_balanced.replaceAll("{total}", String(plan.totalSupply))
                        : labels.preview_unbalanced
                            .replaceAll("{supply}", String(plan.totalSupply))
                            .replaceAll("{extract}", String(plan.totalExtract))
                    }
                  </span>
                `
              : nothing
          }
        </div>

        ${
          hasBothSides
            ? html`
                <div class="mv-cv-preview-flow">
                  <span class="mv-cv-flow-group" role="group" aria-label=${common.supply}>
                    ${plan.supplyAssignments.map(
                      (entry) => html`
                        <span
                          class="mv-chip mv-cv-flow-pill is-supply ${
                            entry.exceedsMax ? "is-overloaded" : ""
                          }"
                        >
                          <span aria-hidden="true">${entry.unit.name} ${entry.flow} ↑</span>
                          <span class="mv-sr-only">
                            ${pillSrText(
                              entry.unit.name,
                              common.supply,
                              entry.flow,
                              entry.unit.max_airflow,
                              entry.exceedsMax,
                            )}
                          </span>
                        </span>
                      `,
                    )}
                  </span>
                  <span class="mv-cv-extract-flow">
                    <ha-icon
                      class="mv-cv-preview-arrow"
                      icon="mdi:arrow-right"
                      aria-hidden="true"
                    ></ha-icon>
                    <span class="mv-cv-flow-group" role="group" aria-label=${common.extract}>
                      ${plan.extractAssignments.map(
                        (entry) => html`
                          <span
                            class="mv-chip mv-cv-flow-pill is-extract ${
                              entry.exceedsMax ? "is-overloaded" : ""
                            }"
                          >
                            <span aria-hidden="true">${entry.unit.name} ${entry.flow} ↓</span>
                            <span class="mv-sr-only">
                              ${pillSrText(
                                entry.unit.name,
                                common.extract,
                                entry.flow,
                                entry.unit.max_airflow,
                                entry.exceedsMax,
                              )}
                            </span>
                          </span>
                        `,
                      )}
                    </span>
                  </span>
                </div>
                <div class="mv-cv-preview-footer">
                  ${
                    neutralUnbalancedUnits.length > 0
                      ? html`
                          <span class="mv-cv-neutral-note">
                            ${labels.neutral_unbalanced_note.replaceAll(
                              "{units}",
                              neutralUnbalancedUnits.join(", "),
                            )}
                          </span>
                        `
                      : nothing
                  }
                  ${
                    atFavoriteLimit
                      ? html`
                          <span class="mv-cv-save-limit">
                            ${labels.favorite_limit_reached.replaceAll(
                              "{max}",
                              String(MAX_LOCAL_FAVORITES),
                            )}
                          </span>
                        `
                      : html`
                          <button
                            type="button"
                            class="mv-btn-secondary mv-cv-save-trigger"
                            aria-expanded=${this._saveOpen ? "true" : "false"}
                            ?disabled=${controlsBusy}
                            @click=${() =>
                              this._saveOpen
                                ? this._cancelSaveFavorite()
                                : this._openSaveFavorite(data)}
                          >
                            <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                            <span>${labels.favorite_save_btn}</span>
                          </button>
                        `
                  }
                </div>
              `
            : html`<span class="mv-cv-preview-empty">${labels.preview_empty}</span>`
        }
      </div>
    `;
  }

  private _renderSaveBar(
    data: CrossVentilationPayload,
    hasBothSides: boolean,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult | typeof nothing {
    if (!this._saveOpen || !hasBothSides || this._favorites.length >= MAX_LOCAL_FAVORITES) {
      return nothing;
    }
    return html`
      <div
        class="mv-cv-save-bar"
        role="group"
        aria-label=${labels.favorite_save_btn}
        @keydown=${(ev: KeyboardEvent) => {
          if (ev.key === "Escape") {
            ev.stopPropagation();
            this._cancelSaveFavorite();
          }
        }}
      >
        <input
          type="text"
          class="mv-cv-save-input"
          maxlength=${MAX_FAVORITE_NAME_LENGTH}
          .value=${live(this._saveName)}
          aria-label=${labels.favorite_name_label}
          placeholder=${labels.favorite_name_placeholder}
          ?disabled=${controlsBusy}
          @input=${(ev: InputEvent) => {
            this._saveName = (ev.target as HTMLInputElement).value;
          }}
          @keydown=${(ev: KeyboardEvent) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              this._confirmSaveFavorite(data);
            }
          }}
        />
        <div class="mv-cv-save-actions">
          <button
            type="button"
            class="mv-btn-tonal mv-cv-save-confirm"
            ?disabled=${controlsBusy || !this._saveName.trim()}
            @click=${() => this._confirmSaveFavorite(data)}
          >
            ${labels.favorite_save_confirm}
          </button>
          <button
            type="button"
            class="mv-btn-secondary mv-cv-save-cancel"
            ?disabled=${controlsBusy}
            @click=${this._cancelSaveFavorite}
          >
            ${common.cancel}
          </button>
        </div>
      </div>
    `;
  }

  private _renderFooter(
    data: CrossVentilationPayload,
    plan: CrossVentPlan,
    returnFlow: number,
    labels: CrossVentLabels,
    common: CrossVentCommonLabels,
    controlsBusy: boolean,
  ): TemplateResult {
    const active = data.active_cross_ventilation.active;
    const startingBusy = this._busyAction === "start";
    const resumingBusy = this._busyAction === "resume";
    const sensorBusy = this._busyAction === "sensor";
    const showSensor = hasCrossVentSensorUnits(data);
    const allSensor = showSensor && allCrossVentUnitsSensorCapable(data);
    const sensorDisabled =
      controlsBusy || data.gateway_connected === false || !hasOnlineCrossVentSensorUnits(data);
    const startLabel = startingBusy
      ? active
        ? labels.updating
        : labels.starting
      : active
        ? labels.update_btn
        : labels.start_btn;

    const balancedBtnClass = active
      ? allSensor
        ? "mv-btn-secondary"
        : "mv-btn-primary"
      : "mv-btn-secondary";
    const sensorBtnClass = active
      ? allSensor
        ? "mv-btn-primary"
        : "mv-btn-tonal"
      : "mv-btn-secondary";

    const balancedBtn = html`
      <button
        type="button"
        class="${balancedBtnClass} mv-cv-resume-btn"
        aria-busy=${resumingBusy ? "true" : "false"}
        ?disabled=${controlsBusy || !data.gateway_device_id || data.gateway_connected === false}
        @click=${() => void this._resumeBalanced(data)}
      >
        <ha-icon
          icon=${resumingBusy ? "mdi:progress-clock" : "mdi:scale-balance"}
          aria-hidden="true"
        ></ha-icon>
        <span>
          ${
            resumingBusy
              ? labels.resuming
              : labels.resume_balanced_btn.replaceAll("{value}", String(returnFlow))
          }
        </span>
      </button>
    `;

    const sensorBtn = showSensor
      ? html`
          <button
            type="button"
            class="${sensorBtnClass} mv-cv-sensor-btn"
            aria-busy=${sensorBusy ? "true" : "false"}
            ?disabled=${sensorDisabled}
            @click=${() => void this._resumeSensorAuto(data)}
          >
            <ha-icon
              icon=${sensorBusy ? "mdi:progress-clock" : "mdi:fan-auto"}
              aria-hidden="true"
            ></ha-icon>
            <span>${sensorBusy ? labels.resuming_sensor : common.cross_vent_return_sensor}</span>
          </button>
        `
      : nothing;

    return html`
      <div class="mv-cv-footer-actions">
        <button
          type="button"
          class="${active ? "mv-btn-tonal" : "mv-btn-primary"} mv-cv-start-btn"
          aria-busy=${startingBusy ? "true" : "false"}
          ?disabled=${controlsBusy || !plan.canStart || data.gateway_connected === false}
          @click=${() => void this._startCrossVentilation(plan)}
        >
          <ha-icon
            icon=${startingBusy ? "mdi:progress-clock" : "mdi:play-circle-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span>${startLabel}</span>
        </button>

        <div class="mv-cv-footer-returns">
          ${allSensor ? html`${balancedBtn}${sensorBtn}` : html`${sensorBtn}${balancedBtn}`}
        </div>
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, lang);

    if (this._widget.error && !this._widget.data) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderErrorBox(this._widget.error, common.retry, this._widget.retry)}
        </ha-card>
      `;
    }

    const data = this._widget.data;
    if (!data) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderCardSkeleton([20, 52, 52, 36], common.loading)}
        </ha-card>
      `;
    }

    if (!data.found || data.units.length < 2) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(
            data.found ? labels.need_two_units : common.no_units,
            "mdi:swap-horizontal-bold",
          )}
        </ha-card>
      `;
    }

    const plan = computeCrossVentPlan(
      data.units,
      this._roles,
      this._airflow,
      this._balanceAirflow,
      common.m3h_unit,
    );
    const tone = computeCrossVentCardTone(data, plan);
    const writeSummary = summarizeCrossVentWriteState(data.units, data.active_cross_ventilation);
    const unitMaxSlider = Math.max(
      1,
      ...(data.units.length > 0 ? data.units.map((u) => u.max_airflow) : [100]),
    );
    const effectiveLimit =
      plan.maxFeasibleAirflow > 0 && plan.maxFeasibleAirflow < unitMaxSlider
        ? plan.maxFeasibleAirflow
        : null;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_RESUME_BALANCED_AIRFLOW);
    const neutralUnbalancedUnits = data.units
      .filter(
        (u) =>
          (this._roles[u.key] ?? "neutral") === "neutral" &&
          u.supply_air_flow !== null &&
          u.extract_air_flow !== null &&
          u.supply_air_flow !== u.extract_air_flow,
      )
      .map((u) => u.name);
    const hasAnyAssigned = plan.supplyAssignments.length > 0 || plan.extractAssignments.length > 0;
    const hasBothSides = plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0;
    const visibleIssues = plan.issues.filter((issue) => issue.kind !== "need_both");
    const suggestions = computeSmartCrossVentSuggestions(data);
    const controlsBusy = this._busyAction !== null;

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(data, plan, lang, labels, common)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${this._renderSystemAlerts(data, writeSummary, labels)}
          ${this._renderActiveBanner(data, writeSummary, labels, common)}

          <div
            class="mv-cv-live-region ${this._actionError ? "" : "is-empty"}"
            role="alert"
          >
            ${
              this._actionError
                ? html`
                    <div class="mv-error-box">
                      <span class="mv-error-msg">
                        <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                        <span>${this._actionError}</span>
                      </span>
                      <button
                        type="button"
                        class="mv-retry-btn"
                        @click=${() => this._dismissActionError()}
                      >
                        ${common.close}
                      </button>
                    </div>
                  `
                : nothing
            }
          </div>

          ${this._renderSuggestions(data, suggestions, lang, labels, controlsBusy)}
          ${this._renderPresets(data, labels, controlsBusy)}

          <div class="mv-cv-workspace">
            <div class="mv-cv-units-col">
              <div class="mv-divider-list">
                ${data.units.map((unit) =>
                  this._renderUnitRow(unit, lang, labels, common, controlsBusy),
                )}
              </div>
            </div>

            <div class="mv-cv-console-col">
              ${this._renderControls(
                unitMaxSlider,
                effectiveLimit,
                hasAnyAssigned,
                labels,
                common,
                controlsBusy,
              )}
              ${this._renderPreview(data, plan, neutralUnbalancedUnits, labels, common, controlsBusy)}
              ${this._renderSaveBar(data, hasBothSides, labels, common, controlsBusy)}

              <div
                class="mv-alert-stack ${visibleIssues.length === 0 ? "is-empty" : ""}"
                role="status"
                aria-live="polite"
              >
                ${visibleIssues.map((issue) => this._renderIssue(issue, labels, controlsBusy))}
              </div>

              ${this._renderFooter(data, plan, returnFlow, labels, common, controlsBusy)}
            </div>
          </div>
        </div>
      </ha-card>
    `;
  }
}
