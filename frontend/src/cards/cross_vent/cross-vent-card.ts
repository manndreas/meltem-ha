/**
 * `custom:meltem-cross-ventilation-card` — Interactive Cross-Ventilation Studio.
 *
 * Provides 3-way unit role assignment (Supply | Neutral | Extract), real-time
 * frost-protection and capacity lockouts, live distribution preview matching
 * `services._distribute_airflow`, direction swapping, optional scene presets,
 * and one-click balanced return.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, CROSS_VENT_CARD_I18N } from "../../generated/card_i18n.ts";
import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import { formatDecimal, formatPercent } from "../../shared/format.ts";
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
import { cardMeta } from "../meta.ts";
import { callHaService, resolveCardLabels, resolveCardLang } from "../shared.ts";
import {
  type CrossVentCardConfig,
  type CrossVentIssue,
  type CrossVentPlan,
  type CrossVentPresetConfig,
  type CrossVentRole,
  computeCrossVentCardTone,
  computeCrossVentPlan,
  computeCrossVentStatusPill,
  DEFAULT_CROSS_VENT_AIRFLOW,
  DEFAULT_RESUME_BALANCED_AIRFLOW,
  rolesFromActiveCrossVent,
  rolesFromPreset,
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
    _busyAction: { state: true },
    _actionError: { state: true },
  };

  declare private _config: CrossVentCardConfig;
  declare private _roles: Record<string, CrossVentRole>;
  declare private _airflow: number;
  declare private _balanceAirflow: boolean;
  declare private _activePreset: string | null;
  declare private _busyAction: "start" | "resume" | null;
  declare private _actionError: string | null;

  private _initializedFromLive = false;
  private readonly _widget: WidgetDataController<CrossVentilationPayload>;

  constructor() {
    super();
    this._config = {};
    this._roles = {};
    this._airflow = DEFAULT_CROSS_VENT_AIRFLOW;
    this._balanceAirflow = true;
    this._activePreset = null;
    this._busyAction = null;
    this._actionError = null;
    this._widget = new WidgetDataController<CrossVentilationPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_cross_ventilation",
      fallbackType: "meltem_ventilation/cross_ventilation",
      getParams: () => ({
        language: resolveCardLang(this._widget.hass, this._config.language),
      }),
      getWatchKey: () => "",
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
    this._config = { ...config };
    if (typeof config.default_airflow === "number" && Number.isFinite(config.default_airflow)) {
      this._airflow = Math.min(100, Math.max(1, Math.round(config.default_airflow)));
    }
    if (typeof config.default_balance_airflow === "boolean") {
      this._balanceAirflow = config.default_balance_airflow;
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
    return cardMeta("meltem-cross-ventilation-card").cardSize;
  }

  getGridOptions(): Record<string, unknown> {
    return { ...cardMeta("meltem-cross-ventilation-card").gridOptions };
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language || this._widget.data?.language);
  }

  private _onPayload(payload: CrossVentilationPayload): void {
    if (!payload.found) return;
    if (!this._initializedFromLive) {
      this._initializedFromLive = true;
      if (payload.active_cross_ventilation.active) {
        this._roles = rolesFromActiveCrossVent(payload.units);
      }
    }
  }

  private _setUnitRole(unitKey: string, role: CrossVentRole): void {
    this._roles = { ...this._roles, [unitKey]: role };
    this._activePreset = null;
    this._actionError = null;
  }

  private _applyPreset(
    units: readonly CrossVentilationUnitPayload[],
    preset: CrossVentPresetConfig,
  ): void {
    this._roles = rolesFromPreset(units, preset);
    if (typeof preset.airflow === "number" && Number.isFinite(preset.airflow)) {
      this._airflow = Math.min(100, Math.max(1, Math.round(preset.airflow)));
    }
    if (typeof preset.balance_airflow === "boolean") {
      this._balanceAirflow = preset.balance_airflow;
    }
    this._activePreset = preset.name;
    this._actionError = null;
  }

  private _onSwapDirection(): void {
    this._roles = swapRoles(this._roles);
    this._activePreset = null;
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
    this._busyAction = "start";
    this._actionError = null;
    try {
      await callHaService(hass, "meltem_ventilation", "set_cross_ventilation", {
        supply_devices: supplyDevices,
        extract_devices: extractDevices,
        airflow: this._airflow,
        balance_airflow: this._balanceAirflow,
      });
      const toast = labels.toast_started
        .replaceAll("{supply}", String(plan.totalSupply))
        .replaceAll("{extract}", String(plan.totalExtract));
      showToast(toast, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      const msg = extractHaErrorMessage(err);
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      this._busyAction = null;
    }
  }

  private async _resumeBalanced(data: CrossVentilationPayload): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busyAction !== null || !data.gateway_device_id) return;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_RESUME_BALANCED_AIRFLOW);
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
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
      showToast(labels.toast_resumed.replaceAll("{value}", String(returnFlow)), {
        host: this,
        kind: "info",
      });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      const msg = extractHaErrorMessage(err);
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      this._busyAction = null;
    }
  }

  private _renderIssue(issue: CrossVentIssue): TemplateResult {
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, this._lang());
    const joinedUnits = issue.units.join(", ");
    let text = labels.issue_need_both;
    if (issue.kind === "frost") {
      text = labels.issue_frost.replaceAll("{units}", joinedUnits);
    } else if (issue.kind === "capacity") {
      text = labels.issue_capacity
        .replaceAll("{units}", joinedUnits)
        .replaceAll("{max}", String(issue.suggestedMax ?? 1));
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
          issue.kind === "capacity" && issue.suggestedMax && issue.suggestedMax >= 1
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-cv-issue-action"
                  @click=${() => {
                    this._airflow = issue.suggestedMax as number;
                    this._activePreset = null;
                  }}
                >
                  ${labels.apply_max_btn.replaceAll("{max}", String(issue.suggestedMax))}
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderUnitRow(unit: CrossVentilationUnitPayload): TemplateResult {
    const lang = this._lang();
    const labels = resolveCardLabels(CROSS_VENT_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const role: CrossVentRole = this._roles[unit.key] ?? "neutral";
    const frostLocked = unit.frost_protection_active === true;
    const roleDisabled = this._busyAction !== null || frostLocked || !unit.device_id;
    const rowTone = !unit.available ? "is-error" : frostLocked ? "is-warn" : "";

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
          </div>

          <div class="mv-cv-unit-context">
            ${
              unit.extract_air_temperature !== null
                ? html`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${formatDecimal(unit.extract_air_temperature, 1, lang)} °C</span>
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
                      <span>${unit.co2_extract_air} ppm</span>
                    </span>
                  `
                : nothing
            }
            ${
              unit.supply_air_flow !== null && unit.extract_air_flow !== null
                ? html`
                    <span class="mv-cv-ctx-item">
                      <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                      <span>${unit.supply_air_flow} ↑ / ${unit.extract_air_flow} ↓</span>
                    </span>
                  `
                : nothing
            }
          </div>
        </div>

        <div
          class="mv-segmented mv-cv-role-group"
          role="group"
          aria-label=${unit.name}
        >
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-supply ${role === "supply" ? "is-active" : ""}"
            aria-pressed=${role === "supply" ? "true" : "false"}
            ?disabled=${roleDisabled}
            @click=${() => this._setUnitRole(unit.key, "supply")}
          >
            <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
            <span>${labels.role_supply}</span>
          </button>
          <button
            type="button"
            class="mv-seg-btn mv-cv-role-btn role-neutral ${role === "neutral" ? "is-active" : ""}"
            aria-pressed=${role === "neutral" ? "true" : "false"}
            ?disabled=${this._busyAction !== null}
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
            <span>${labels.role_extract}</span>
          </button>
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
          <div class="mv-error-box" role="alert">
            <span class="mv-error-msg">
              <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
              <span>${this._widget.error}</span>
            </span>
            <button type="button" class="mv-retry-btn" @click=${this._widget.retry}>
              <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
              <span>${common.retry}</span>
            </button>
          </div>
        </ha-card>
      `;
    }

    const data = this._widget.data;
    if (!data) {
      return html`
        <ha-card class="is-chrome-state" aria-busy="true" aria-label=${common.loading}>
          <div class="mv-skeleton">
            <div class="mv-skel-box" style="width: 45%; height: 20px;"></div>
            <div class="mv-skel-box" style="width: 100%; height: 52px;"></div>
            <div class="mv-skel-box" style="width: 100%; height: 52px;"></div>
            <div class="mv-skel-box" style="width: 78%; height: 36px;"></div>
          </div>
        </ha-card>
      `;
    }

    if (!data.found || data.units.length < 2) {
      return html`
        <ha-card class="is-chrome-state">
          <div class="mv-empty-state">
            <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
            <span>${data.found ? labels.need_two_units : common.no_units}</span>
          </div>
        </ha-card>
      `;
    }

    const showHeader = this._config.show_header !== false;
    const plan = computeCrossVentPlan(data.units, this._roles, this._airflow, this._balanceAirflow);
    const tone = computeCrossVentCardTone(data, plan);
    const statusPill = computeCrossVentStatusPill(data, plan, labels);
    const maxSlider = Math.max(
      1,
      ...(data.units.length > 0 ? data.units.map((u) => u.max_airflow) : [100]),
    );
    const effectiveLimit =
      plan.maxFeasibleAirflow > 0 && plan.maxFeasibleAirflow < maxSlider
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
    const presets = (this._config.presets ?? []).filter((p): p is CrossVentPresetConfig =>
      Boolean(p && typeof p.name === "string" && p.name.trim()),
    );
    const activeCv = data.active_cross_ventilation;
    const controlsBusy = this._busyAction !== null;

    return html`
      <ha-card class="tone-${tone}">
        ${
          showHeader
            ? html`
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
                                ${labels.outdoor_temp_chip.replaceAll(
                                  "{temp}",
                                  `${formatDecimal(data.outdoor_air_temperature, 1, lang)} °C`,
                                )}
                              </span>
                            </span>
                          `
                        : nothing
                    }
                    <span
                      class="mv-chip ${statusPill.tone === "neutral" ? "" : `is-${statusPill.tone}`}"
                    >
                      <ha-icon icon=${statusPill.icon} aria-hidden="true"></ha-icon>
                      <span>${statusPill.label}</span>
                    </span>
                  </span>
                </div>
              `
            : nothing
        }

        <div class="mv-stack">
          ${
            activeCv.active
              ? html`
                  <div class="mv-cv-banner" role="status">
                    <div class="mv-cv-banner-info">
                      <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                      <div class="mv-cv-banner-text">
                        <span class="mv-cv-banner-title">${labels.active_banner_title}</span>
                        <span class="mv-cv-banner-flow">
                          ${labels.active_banner_flow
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

          ${
            this._actionError
              ? html`
                  <div class="mv-error-box" role="alert">
                    <span class="mv-error-msg">
                      <ha-icon icon="mdi:alert-circle-outline" aria-hidden="true"></ha-icon>
                      <span>${this._actionError}</span>
                    </span>
                    <button
                      type="button"
                      class="mv-retry-btn"
                      @click=${() => {
                        this._actionError = null;
                      }}
                    >
                      ${common.close}
                    </button>
                  </div>
                `
              : nothing
          }

          ${
            presets.length > 0
              ? html`
                  <div class="mv-cv-presets">
                    <span class="mv-cv-section-label">${labels.presets_label}</span>
                    <div class="mv-cv-presets-row">
                      ${presets.map(
                        (preset) => html`
                          <button
                            type="button"
                            class="mv-btn-secondary mv-cv-preset-btn ${
                              this._activePreset === preset.name ? "is-selected" : ""
                            }"
                            ?disabled=${controlsBusy}
                            @click=${() => this._applyPreset(data.units, preset)}
                          >
                            <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
                            <span>${preset.name}</span>
                          </button>
                        `,
                      )}
                    </div>
                  </div>
                `
              : nothing
          }

          <div class="mv-cv-workspace">
            <div class="mv-cv-units-col">
              <div class="mv-divider-list">
                ${data.units.map((unit) => this._renderUnitRow(unit))}
              </div>
            </div>

            <div class="mv-cv-console-col">
              <div class="mv-cv-controls">
            <div class="mv-cv-slider-head">
              <span class="mv-cv-section-label">
                ${this._balanceAirflow ? labels.airflow_label_balanced : labels.airflow_label}
              </span>
              <span class="mv-cv-slider-readout">
                ${
                  effectiveLimit !== null
                    ? html`
                        <span class="mv-cv-limit-pill ${this._airflow > effectiveLimit ? "is-exceeded" : ""}">
                          ${labels.slider_limit_hint.replaceAll("{max}", String(effectiveLimit))}
                        </span>
                      `
                    : nothing
                }
                <span class="mv-cv-slider-val">${this._airflow} ${common.m3h_unit}</span>
              </span>
            </div>

            <mv-airflow-slider
              .value=${this._airflow}
              .min=${1}
              .max=${maxSlider}
              .softMax=${effectiveLimit}
              .tone=${"balanced"}
              .disabled=${controlsBusy}
              .label=${this._balanceAirflow ? labels.airflow_label_balanced : labels.airflow_label}
              .unitLabel=${common.m3h_unit}
              @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
                this._airflow = Math.max(1, ev.detail.value);
                this._activePreset = null;
              }}
              @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
                this._airflow = Math.max(1, ev.detail.value);
                this._activePreset = null;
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
                  @click=${() => {
                    this._balanceAirflow = !this._balanceAirflow;
                    this._activePreset = null;
                  }}
                >
                  <span class="mv-cv-switch-track" aria-hidden="true">
                    <span class="mv-cv-switch-thumb"></span>
                  </span>
                  <span>${labels.balance_toggle}</span>
                </button>
                <mv-tooltip
                  .text=${labels.balance_tooltip}
                  .label=${labels.balance_toggle}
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

          <div class="mv-cv-preview" role="region" aria-label=${labels.preview_heading}>
            <div class="mv-cv-preview-head">
              <span class="mv-cv-section-label">${labels.preview_heading}</span>
              ${
                plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0
                  ? html`
                      <span class="mv-chip ${plan.balanced ? "is-ok" : "is-info"}">
                        ${
                          plan.balanced
                            ? labels.preview_balanced.replaceAll(
                                "{total}",
                                String(plan.totalSupply),
                              )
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
              plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0
                ? html`
                    <div class="mv-cv-preview-flow">
                      <span class="mv-cv-flow-group">
                        ${plan.supplyAssignments.map(
                          (entry) => html`
                            <span
                              class="mv-cv-flow-pill is-supply ${
                                entry.exceedsMax ? "is-overloaded" : ""
                              }"
                            >
                              ${entry.unit.name} ${entry.flow} ↑
                            </span>
                          `,
                        )}
                      </span>
                      <ha-icon
                        class="mv-cv-preview-arrow"
                        icon="mdi:arrow-right"
                        aria-hidden="true"
                      ></ha-icon>
                      <span class="mv-cv-flow-group">
                        ${plan.extractAssignments.map(
                          (entry) => html`
                            <span
                              class="mv-cv-flow-pill is-extract ${
                                entry.exceedsMax ? "is-overloaded" : ""
                              }"
                            >
                              ${entry.unit.name} ${entry.flow} ↓
                            </span>
                          `,
                        )}
                      </span>
                    </div>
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
                  `
                : html`<span class="mv-cv-preview-empty">${labels.preview_empty}</span>`
            }
          </div>

          ${
            plan.issues.filter((issue) => issue.kind !== "need_both").length > 0
              ? html`
                  <div class="mv-alert-stack" role="status" aria-live="polite">
                    ${plan.issues
                      .filter((issue) => issue.kind !== "need_both")
                      .map((issue) => this._renderIssue(issue))}
                  </div>
                `
              : nothing
          }

          <div class="mv-cv-footer-actions">
            <button
              type="button"
              class="${activeCv.active ? "mv-btn-tonal" : "mv-btn-primary"} mv-cv-start-btn"
              ?disabled=${controlsBusy || !plan.canStart || data.gateway_connected === false}
              @click=${() => void this._startCrossVentilation(plan)}
            >
              <ha-icon
                icon=${this._busyAction === "start" ? "mdi:progress-clock" : "mdi:play-circle-outline"}
                aria-hidden="true"
              ></ha-icon>
              <span>${this._busyAction === "start" ? labels.starting : labels.start_btn}</span>
            </button>

            <button
              type="button"
              class="${activeCv.active ? "mv-btn-primary" : "mv-btn-secondary"} mv-cv-resume-btn"
              ?disabled=${controlsBusy || !data.gateway_device_id || data.gateway_connected === false}
              @click=${() => void this._resumeBalanced(data)}
            >
              <ha-icon
                icon=${this._busyAction === "resume" ? "mdi:progress-clock" : "mdi:scale-balance"}
                aria-hidden="true"
              ></ha-icon>
              <span>
                ${
                  this._busyAction === "resume"
                    ? labels.resuming
                    : labels.resume_balanced_btn.replaceAll("{value}", String(returnFlow))
                }
              </span>
            </button>
          </div>
            </div>
          </div>
        </div>
      </ha-card>
    `;
  }
}
