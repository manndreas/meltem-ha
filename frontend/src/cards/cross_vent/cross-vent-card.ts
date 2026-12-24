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
  MV_SEGMENTED_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  chipToneClass,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  buildEntityWatchKey,
  callHaService,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  focusShadowElement,
  isSensorCapableUnit,
  planSensorReturn,
  resolveCardLabels,
  resolveCardLang,
  runSequentialUnitWrites,
  type SequentialUnitWriteTarget,
} from "../shared.ts";
import { CrossVentFavoritesController } from "./cross-vent-favorites.ts";
import {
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
  DEFAULT_CROSS_VENT_AIRFLOW,
  draftFromActiveCrossVent,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  normalizeCrossVentConfig,
  rolesFromPreset,
  rolesFromSuggestion,
  rolesMatchSuggestion,
  summarizeCrossVentWriteState,
  swapRoles,
} from "./cross-vent-logic.ts";
import { CROSS_VENT_CARD_STYLES } from "./cross-vent-styles.ts";

const _META = cardMeta("meltem-cross-ventilation-card");

type CrossVentActiveSource =
  | { kind: "preset"; name: string }
  | { kind: "favorite"; id: string }
  | { kind: "suggestion"; kindName: CrossVentSuggestionKind }
  | null;

type CrossVentBusyAction = "start" | "resume" | "sensor";

export class MeltemCrossVentilationCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_SEGMENTED_STYLES,
    MV_STATUS_TONE_STYLES,
    CROSS_VENT_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _roles: { state: true },
    _airflow: { state: true },
    _balanceAirflow: { state: true },
    _activeSource: { state: true },
    _busyAction: { state: true },
    _actionError: { state: true },
  };

  declare private _config: CrossVentCardConfig;
  declare private _roles: Record<string, CrossVentRole>;
  declare private _airflow: number;
  declare private _balanceAirflow: boolean;
  declare private _activeSource: CrossVentActiveSource;
  declare private _busyAction: CrossVentBusyAction | null;
  declare private _actionError: string | null;

  private _userDirty = false;
  private _actionGen = 0;
  private readonly _widget: WidgetDataController<CrossVentilationPayload>;
  private readonly _favs: CrossVentFavoritesController;

  constructor() {
    super();
    this._config = {};
    this._roles = {};
    this._airflow = DEFAULT_CROSS_VENT_AIRFLOW;
    this._balanceAirflow = true;
    this._activeSource = null;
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
    this._favs = new CrossVentFavoritesController(this, {
      getEntryId: () => (this._widget.data?.found ? this._widget.data.entry_id : undefined),
      getLang: () => this._lang(),
      onSyncFavorites: (favorites) => {
        const activeSource = this._activeSource;
        if (activeSource?.kind === "favorite" && !favorites.some((f) => f.id === activeSource.id)) {
          this._activeSource = null;
        }
      },
      onSaved: (favoriteId) => {
        this._activeSource = { kind: "favorite", id: favoriteId };
      },
      onDeleted: (favoriteId) => {
        if (this._activeSource?.kind === "favorite" && this._activeSource.id === favoriteId) {
          this._activeSource = null;
        }
      },
    });
  }

  static getStubConfig(): Record<string, unknown> {
    return _META.stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return _META.configForm?.() ?? {};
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
    const activeSource = this._activeSource;
    if (activeSource?.kind === "preset" && !presets.some((p) => p.name === activeSource.name)) {
      this._activeSource = null;
    }
    if (
      (this._airflow !== prevAirflow || this._balanceAirflow !== prevBalance) &&
      (this._activeSource?.kind === "favorite" || this._activeSource?.kind === "suggestion")
    ) {
      this._activeSource = null;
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
    return resolveCardSize(_META);
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(_META);
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busyAction = null;
  }

  private _loadedUnitMaxAirflow(): number | null {
    const data = this._widget.data;
    if (!data?.found || data.units.length === 0) return null;
    return Math.max(1, ...data.units.map((u) => u.max_airflow));
  }

  private _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    return buildEntityWatchKey(this._widget.hass?.states, [
      ...Object.values(data.gateway_entities ?? {}),
      ...data.units.flatMap((unit) => [
        unit.operation_mode_entity_id,
        ...Object.values(unit.entities ?? {}),
      ]),
    ]);
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _onPayload(payload: CrossVentilationPayload): void {
    if (!payload.found) return;
    this._favs.syncForEntry(payload.entry_id);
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

  private _mutateDraft(patch: {
    roles?: Record<string, CrossVentRole>;
    airflow?: number;
    balanceAirflow?: boolean;
    source?: CrossVentActiveSource;
    closeSave?: boolean;
  }): void {
    this._userDirty = true;
    if (patch.roles !== undefined) this._roles = patch.roles;
    if (patch.airflow !== undefined) this._airflow = patch.airflow;
    if (patch.balanceAirflow !== undefined) this._balanceAirflow = patch.balanceAirflow;
    this._activeSource = patch.source ?? null;
    if (patch.closeSave) this._favs.closeSave();
    this._actionError = null;
  }

  private _setUnitRole(unitKey: string, role: CrossVentRole): void {
    const nextRoles = { ...this._roles, [unitKey]: role };
    const roleValues = Object.values(nextRoles);
    this._mutateDraft({
      roles: nextRoles,
      closeSave: !roleValues.includes("supply") || !roleValues.includes("extract"),
    });
  }

  private _applyPreset(
    units: readonly CrossVentilationUnitPayload[],
    preset: CrossVentPresetConfig,
  ): void {
    this._mutateDraft({
      roles: rolesFromPreset(units, preset),
      airflow:
        typeof preset.airflow === "number" && Number.isFinite(preset.airflow)
          ? Math.min(100, Math.max(1, Math.round(preset.airflow)))
          : undefined,
      balanceAirflow:
        typeof preset.balance_airflow === "boolean" ? preset.balance_airflow : undefined,
      source: { kind: "preset", name: preset.name },
      closeSave: true,
    });
  }

  private _applyFavorite(
    units: readonly CrossVentilationUnitPayload[],
    favorite: CrossVentLocalFavorite,
  ): void {
    this._mutateDraft({
      roles: rolesFromPreset(units, favorite),
      airflow: Math.min(100, Math.max(1, Math.round(favorite.airflow))),
      balanceAirflow: favorite.balance_airflow,
      source: { kind: "favorite", id: favorite.id },
      closeSave: true,
    });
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
    const nextRoles = rolesFromSuggestion(units, suggestion);
    const previewPlan = computeCrossVentPlan(units, nextRoles, this._airflow, this._balanceAirflow);
    this._mutateDraft({
      roles: nextRoles,
      airflow:
        previewPlan.maxFeasibleAirflow > 0 && this._airflow > previewPlan.maxFeasibleAirflow
          ? previewPlan.maxFeasibleAirflow
          : undefined,
      source: { kind: "suggestion", kindName: suggestion.kind },
      closeSave: true,
    });
  }

  private _dismissActionError(): void {
    this._actionError = null;
    focusShadowElement(this, [
      ".mv-cv-start-btn",
      ".mv-cv-resume-btn",
      ".mv-cv-sensor-btn",
      ".mv-cv-role-btn",
    ]);
  }

  private _onSwapDirection(): void {
    this._mutateDraft({ roles: swapRoles(this._roles) });
  }

  private _setAirflow(value: number): void {
    this._mutateDraft({ airflow: Math.max(1, Math.round(value)) });
  }

  private _toggleBalance(): void {
    this._mutateDraft({ balanceAirflow: !this._balanceAirflow });
  }

  private async _runAction(
    kind: CrossVentBusyAction,
    fn: (hass: HomeAssistant, isActive: () => boolean) => Promise<string | null>,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busyAction !== null) return;
    const gen = ++this._actionGen;
    const isActive = (): boolean => gen === this._actionGen && this.isConnected;
    this._busyAction = kind;
    this._actionError = null;
    try {
      const toast = await fn(hass, isActive);
      if (!isActive() || toast === null) return;
      showToast(toast, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (!isActive()) return;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      if (gen === this._actionGen) {
        this._busyAction = null;
      }
    }
  }

  private async _startCrossVentilation(plan: CrossVentPlan): Promise<void> {
    if (!plan.canStart) return;
    const supplyDevices = plan.supplyAssignments
      .map((entry) => entry.unit.device_id)
      .filter((id): id is string => Boolean(id));
    const extractDevices = plan.extractAssignments
      .map((entry) => entry.unit.device_id)
      .filter((id): id is string => Boolean(id));
    if (supplyDevices.length === 0 || extractDevices.length === 0) return;

    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    await this._runAction("start", async (hass) => {
      await callHaService(hass, "meltem_ventilation", "set_cross_ventilation", {
        supply_devices: supplyDevices,
        extract_devices: extractDevices,
        airflow: this._airflow,
        balance_airflow: this._balanceAirflow,
      });
      return labels.toast_started
        .replaceAll("{supply}", String(plan.totalSupply))
        .replaceAll("{extract}", String(plan.totalExtract));
    });
  }

  private async _resumeBalanced(data: CrossVentilationPayload): Promise<void> {
    if (!data.gateway_device_id) return;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    await this._runAction("resume", async (hass) => {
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
      return labels.toast_resumed.replaceAll("{value}", String(returnFlow));
    });
  }

  private async _resumeSensorAuto(data: CrossVentilationPayload): Promise<void> {
    if (!this._widget.hass || this._busyAction !== null || data.gateway_connected === false) return;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
    const lang = this._lang();
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const { sensorTargets, plainBalancedTargets } = planSensorReturn(data.units, returnFlow);
    if (sensorTargets.length === 0 && plainBalancedTargets.length === 0) {
      this._actionError = null;
      showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
      return;
    }

    await this._runAction("sensor", async (hass, isActive) => {
      const targets: SequentialUnitWriteTarget[] = [
        ...sensorTargets.map((target) => ({
          unitName: target.unitName,
          run: () =>
            callHaService(hass, "select", "select_option", {
              entity_id: target.entityId,
              option: target.option,
            }),
        })),
        ...plainBalancedTargets.map((target) => ({
          unitName: target.unitName,
          run: () =>
            callHaService(
              hass,
              "meltem_ventilation",
              "set_airflow",
              {
                supply_airflow: target.airflow,
                extract_airflow: target.airflow,
              },
              { device_id: target.deviceId },
            ),
        })),
      ];
      const res = await runSequentialUnitWrites(targets, lang, isActive);
      if (res.aborted) return null;
      if (!res.ok) {
        if (res.errorMessage) {
          this._actionError = res.errorMessage;
          showToast(res.errorMessage, { host: this, kind: "error" });
        }
        if (res.updated.length > 0 && !this._widget.isSubscribed) {
          void this._widget.refresh();
        }
        return null;
      }
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        return common.toast_sensor_mixed
          .replaceAll("{sensor_count}", String(sensorTargets.length))
          .replaceAll("{plain_count}", String(plainBalancedTargets.length))
          .replaceAll("{value}", String(returnFlow));
      }
      if (sensorTargets.length > 0) {
        return sensorTargets.length < data.units.length
          ? common.toast_sensor_sent_partial
              .replaceAll("{count}", String(sensorTargets.length))
              .replaceAll("{total}", String(data.units.length))
          : common.toast_sensor_sent;
      }
      return labels.toast_resumed.replaceAll("{value}", String(returnFlow));
    });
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

    return renderAlertRow({
      severity: issue.severity,
      title: text,
      action: hasFeasibleMax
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
        : nothing,
    });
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
                      <span class="mv-chip${chipToneClass(writeBadge.tone)}">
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
    return renderCardHeader({
      icon: "mdi:swap-horizontal-bold",
      title: labels.title,
      trailing: html`
        <span class="mv-cv-header-right">
          ${
            data.outdoor_air_temperature !== null
              ? renderEntityChip(this, {
                  icon: "mdi:thermometer",
                  label: common.outdoor_temp_chip.replaceAll(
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
                  ),
                })
              : nothing
          }
          ${renderEntityChip(this, {
            icon: statusPill.icon,
            label: statusPill.label,
            tone: statusPill.tone,
          })}
        </span>
      `,
    });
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
            ? renderAlertRow({
                severity: "error",
                icon: "mdi:lan-disconnect",
                title: labels.issue_gateway_offline,
                extraClass: "mv-cv-gateway-offline",
              })
            : nothing
        }
        ${
          hasWriteIssues
            ? renderAlertRow({
                severity: writeIssueSeverity,
                title: labels.issue_write_failed.replaceAll("{units}", writeIssueList),
                extraClass: "mv-cv-write-alert",
              })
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
              this._activeSource?.kind === "suggestion" &&
              this._activeSource.kindName === suggestion.kind &&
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
    const presets = this._config.presets ?? [];
    const favorites = this._favs.favorites;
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
            const selected =
              this._activeSource?.kind === "preset" && this._activeSource.name === preset.name;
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
            const selected =
              this._activeSource?.kind === "favorite" && this._activeSource.id === fav.id;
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
                  @click=${() => this._favs.deleteFavorite(data, fav)}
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
    const atFavoriteLimit = this._favs.favorites.length >= MAX_LOCAL_FAVORITES;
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
                            aria-expanded=${this._favs.saveOpen ? "true" : "false"}
                            ?disabled=${controlsBusy}
                            @click=${() =>
                              this._favs.saveOpen
                                ? this._favs.cancelSave()
                                : this._favs.openSave(data, this._roles)}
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
    if (
      !this._favs.saveOpen ||
      !hasBothSides ||
      this._favs.favorites.length >= MAX_LOCAL_FAVORITES
    ) {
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
            this._favs.cancelSave();
          }
        }}
      >
        <input
          type="text"
          class="mv-cv-save-input"
          maxlength=${MAX_FAVORITE_NAME_LENGTH}
          .value=${live(this._favs.saveName)}
          aria-label=${labels.favorite_name_label}
          placeholder=${labels.favorite_name_placeholder}
          ?disabled=${controlsBusy}
          @input=${(ev: InputEvent) => {
            this._favs.setSaveName((ev.target as HTMLInputElement).value);
          }}
          @keydown=${(ev: KeyboardEvent) => {
            if (ev.key === "Enter") {
              ev.preventDefault();
              this._favs.confirmSave(data, this._roles, this._airflow, this._balanceAirflow);
            }
          }}
        />
        <div class="mv-cv-save-actions">
          <button
            type="button"
            class="mv-btn-tonal mv-cv-save-confirm"
            ?disabled=${controlsBusy || !this._favs.saveName.trim()}
            @click=${() =>
              this._favs.confirmSave(data, this._roles, this._airflow, this._balanceAirflow)}
          >
            ${labels.favorite_save_confirm}
          </button>
          <button
            type="button"
            class="mv-btn-secondary mv-cv-save-cancel"
            ?disabled=${controlsBusy}
            @click=${() => this._favs.cancelSave()}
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
    const showSensor = data.units.some((u) => isSensorCapableUnit(u));
    const allSensor = showSensor && data.units.every((u) => isSensorCapableUnit(u));
    const sensorDisabled =
      controlsBusy ||
      data.gateway_connected === false ||
      !data.units.some((u) => u.available && isSensorCapableUnit(u));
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

    const rawData = this._widget.data;
    const chrome = renderCardChromeState({
      loading: !rawData,
      hasData: Boolean(rawData?.found && rawData.units.length >= 2),
      error: this._widget.error,
      lang,
      skeletonHeights: [20, 52, 52, 36],
      onRetry: this._widget.retry,
      errorFirst: true,
      emptyMessage:
        rawData && (!rawData.found || rawData.units.length < 2)
          ? rawData.found
            ? labels.need_two_units
            : common.no_units
          : undefined,
      emptyIcon: "mdi:swap-horizontal-bold",
    });
    if (chrome) return chrome;
    const data = rawData as CrossVentilationPayload;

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
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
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
                ? renderDismissibleErrorBox(
                    this._actionError,
                    common.close,
                    () => this._dismissActionError(),
                    null,
                  )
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
