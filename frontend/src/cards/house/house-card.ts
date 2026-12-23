/**
 * `custom:meltem-house-control-card` — Whole-house Meltem ventilation cockpit.
 *
 * Displays house-wide supply/extract/balance totals with a bidirectional
 * balance gauge, optional thermal recovery/loss chips (strictly opt-in),
 * active cross-ventilation banner, collapsible house alerts, and whole-house
 * presets with inline confirmation for All Off and an expandable custom slider.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, HOUSE_CARD_I18N } from "../../generated/card_i18n.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import { formatDecimal } from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
  MV_KPI_TILE_STYLES,
  MV_SEGMENTED_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import { cardMeta } from "../meta.ts";
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLabels,
  resolveCardLang,
} from "../shared.ts";
import {
  collectIntensiveEntityIds,
  collectPresetModeEntityIds,
  computeActiveHousePreset,
  computeBalanceGauge,
  computeHouseCardTone,
  computeHouseStatusPill,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  defaultHouseCustomAirflow,
  HOUSE_QUICK_PRESETS,
  type HouseCardConfig,
  type HouseQuickPresetSpec,
  housePresetLabel,
  isHouseIntensiveActive,
  sortHouseAlerts,
} from "./house-logic.ts";
import { HOUSE_CARD_STYLES } from "./house-styles.ts";

const _COLLAPSED_ALERT_LIMIT = 2;

export class MeltemHouseControlCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_SEGMENTED_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_CHIP_STYLES,
    MV_KPI_TILE_STYLES,
    MV_STATUS_TONE_STYLES,
    HOUSE_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _alertsExpanded: { state: true },
    _confirmAllOff: { state: true },
    _customOpen: { state: true },
    _customValue: { state: true },
    _busy: { state: true },
    _actionError: { state: true },
  };

  declare private _config: HouseCardConfig;
  declare private _alertsExpanded: boolean;
  declare private _confirmAllOff: boolean;
  declare private _customOpen: boolean;
  declare private _customValue: number;
  declare private _busy: boolean;
  declare private _actionError: string | null;

  private readonly _widget: WidgetDataController<HouseOverviewPayload>;

  constructor() {
    super();
    this._config = {};
    this._alertsExpanded = false;
    this._confirmAllOff = false;
    this._customOpen = false;
    this._customValue = DEFAULT_BALANCED_RETURN_AIRFLOW;
    this._busy = false;
    this._actionError = null;
    this._widget = new WidgetDataController<HouseOverviewPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      getParams: () => ({
        language: resolveCardLang(this._widget.hass, this._config.language),
      }),
      getWatchKey: () => this._watchKey(),
    });
  }

  static getStubConfig(): Record<string, unknown> {
    return cardMeta("meltem-house-control-card").stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-house-control-card").configForm?.() ?? {};
  }

  setConfig(config: HouseCardConfig): void {
    this._config = { ...config };
    this._widget.resetForConfig(false);
  }

  set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  getCardSize(): number {
    return cardMeta("meltem-house-control-card").cardSize;
  }

  getGridOptions(): Record<string, unknown> {
    return { ...cardMeta("meltem-house-control-card").gridOptions };
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._confirmAllOff = false;
  }

  private _watchKey(): string {
    const states = this._widget.hass?.states;
    const data = this._widget.data;
    if (!states || !data?.found) return "";
    return Object.values(data.gateway_entities)
      .map((id) => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_updated ?? ""}`)
      .join("|");
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language || this._widget.data?.language);
  }

  private async _applyHouseAirflow(
    data: HouseOverviewPayload,
    airflow: number,
    toastMessage: string,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || !data.gateway_device_id) return;
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const clamped = Math.min(cap, Math.max(0, Math.round(airflow)));
    this._busy = true;
    this._actionError = null;
    this._confirmAllOff = false;
    try {
      await callHaService(
        hass,
        "meltem_ventilation",
        "set_airflow",
        {
          supply_airflow: clamped,
          extract_airflow: clamped,
        },
        { device_id: data.gateway_device_id },
      );
      showToast(toastMessage, { host: this, kind: "info" });
    } catch (err: unknown) {
      const msg = extractHaErrorMessage(err);
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      this._busy = false;
    }
  }

  private async _applyHousePreset(
    data: HouseOverviewPayload,
    preset: HouseQuickPresetSpec,
    presetLabel: string,
    toastMessage: string,
  ): Promise<void> {
    const hass = this._widget.hass;
    const entityIds = collectPresetModeEntityIds(data);
    if (!hass || this._busy || entityIds.length === 0) return;
    this._busy = true;
    this._actionError = null;
    this._confirmAllOff = false;
    this._customOpen = false;
    try {
      await callHaService(hass, "select", "select_option", {
        entity_id: entityIds,
        option: preset.option,
      });
      showToast(toastMessage.replaceAll("{preset}", presetLabel), { host: this, kind: "info" });
    } catch (err: unknown) {
      const msg = extractHaErrorMessage(err);
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      this._busy = false;
    }
  }

  private async _toggleHouseIntensive(
    data: HouseOverviewPayload,
    currentlyActive: boolean,
    toastMessage: string,
  ): Promise<void> {
    const hass = this._widget.hass;
    const entityIds = collectIntensiveEntityIds(data);
    if (!hass || this._busy || entityIds.length === 0) return;
    this._busy = true;
    this._actionError = null;
    this._confirmAllOff = false;
    this._customOpen = false;
    try {
      await callHaService(hass, "switch", currentlyActive ? "turn_off" : "turn_on", {
        entity_id: entityIds,
      });
      showToast(toastMessage, { host: this, kind: "info" });
    } catch (err: unknown) {
      const msg = extractHaErrorMessage(err);
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
    } finally {
      this._busy = false;
    }
  }

  private _toggleCustomSlider(data: HouseOverviewPayload): void {
    this._confirmAllOff = false;
    if (!this._customOpen) {
      this._customValue = defaultHouseCustomAirflow(data);
    }
    this._customOpen = !this._customOpen;
  }

  private _renderAlerts(alerts: readonly AlertItemPayload[]): TemplateResult | typeof nothing {
    if (!alerts.length) return nothing;
    const lang = this._lang();
    const house = resolveCardLabels(HOUSE_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const sorted = sortHouseAlerts(alerts);
    const visible = this._alertsExpanded ? sorted : sorted.slice(0, _COLLAPSED_ALERT_LIMIT);
    const hiddenCount = sorted.length - visible.length;

    return html`
      <div class="mv-alert-stack" role="status" aria-live="polite">
        ${visible.map((alert) => {
          const icon =
            alert.severity === "error"
              ? "mdi:alert-circle-outline"
              : alert.severity === "warning"
                ? "mdi:alert-outline"
                : "mdi:information-outline";
          return html`
            <div class="mv-alert-row sev-${alert.severity}">
              <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
              <div class="mv-alert-row-text">
                <span class="mv-alert-row-title">${alert.title}</span>
                <span class="mv-alert-row-detail">${alert.detail}</span>
              </div>
              ${
                alert.navigation_path
                  ? html`
                      <button
                        type="button"
                        class="mv-icon-btn mv-house-alert-action"
                        aria-label=${common.open_details}
                        @click=${() => navigateToLovelacePath(alert.navigation_path ?? undefined)}
                      >
                        <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                      </button>
                    `
                  : alert.entity_id
                    ? html`
                        <button
                          type="button"
                          class="mv-icon-btn mv-house-alert-action"
                          aria-label=${common.open_details}
                          @click=${() => {
                            if (alert.entity_id) dispatchMoreInfo(this, alert.entity_id);
                          }}
                        >
                          <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                        </button>
                      `
                    : nothing
              }
            </div>
          `;
        })}
        ${
          sorted.length > _COLLAPSED_ALERT_LIMIT
            ? html`
                <button
                  type="button"
                  class="mv-btn-secondary mv-house-alerts-toggle"
                  @click=${() => {
                    this._alertsExpanded = !this._alertsExpanded;
                  }}
                >
                  ${
                    this._alertsExpanded
                      ? house.alerts_less
                      : house.alerts_more.replaceAll("{count}", String(hiddenCount))
                  }
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderCrossVentBanner(data: HouseOverviewPayload): TemplateResult | typeof nothing {
    const cv = data.active_cross_ventilation;
    if (!cv.active) return nothing;
    const lang = this._lang();
    const house = resolveCardLabels(HOUSE_CARD_I18N, lang);
    const flowLine = house.cross_vent_flow
      .replaceAll("{supply_units}", cv.supply_units.join(", "))
      .replaceAll("{supply_flow}", String(cv.supply_flow))
      .replaceAll("{extract_units}", cv.extract_units.join(", "))
      .replaceAll("{extract_flow}", String(cv.extract_flow));
    const cap = data.max_common_airflow > 0 ? data.max_common_airflow : 100;
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
    const toast = house.toast_balanced_restored.replaceAll("{value}", String(returnFlow));

    const cvPath = this._config.cross_ventilation_path?.trim();

    return html`
      <div class="mv-cross-banner" role="status">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${house.cross_vent_active}</span>
            <span class="mv-cross-banner-flow">${flowLine}</span>
          </div>
        </div>
        <div class="mv-cross-banner-actions">
          ${
            cvPath
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    @click=${() => navigateToLovelacePath(cvPath)}
                  >
                    <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                    <span>${house.cross_vent_open_studio}</span>
                  </button>
                `
              : nothing
          }
          <button
            type="button"
            class="mv-btn-tonal"
            ?disabled=${this._busy || !data.gateway_device_id || data.gateway_connected === false}
            @click=${() => void this._applyHouseAirflow(data, returnFlow, toast)}
          >
            <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
            <span>${house.cross_vent_return}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderThermalChips(data: HouseOverviewPayload): TemplateResult | typeof nothing {
    const lang = this._lang();
    const house = resolveCardLabels(HOUSE_CARD_I18N, lang);
    const chips: TemplateResult[] = [];
    const gw = data.gateway_entities;

    const addChip = (
      icon: string,
      label: string,
      value: string,
      entityId: string | undefined,
      toneClass: string,
    ): void => {
      if (entityId) {
        chips.push(html`
          <button
            type="button"
            class="mv-chip ${toneClass}"
            @click=${() => dispatchMoreInfo(this, entityId)}
          >
            <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
            <span>${label}: ${value}</span>
          </button>
        `);
      } else {
        chips.push(html`
          <span class="mv-chip ${toneClass}">
            <ha-icon icon=${icon} aria-hidden="true"></ha-icon>
            <span>${label}: ${value}</span>
          </span>
        `);
      }
    };

    if (data.heat_recovery_power_w !== null) {
      addChip(
        "mdi:fire-circle",
        house.thermal_recovery,
        `${formatDecimal(data.heat_recovery_power_w, 0, lang)} W`,
        gw.gateway_heat_recovery_power,
        "is-ok",
      );
    }
    if (data.heat_recovery_energy_kwh !== null) {
      addChip(
        "mdi:lightning-bolt-outline",
        house.thermal_recovery,
        `${formatDecimal(data.heat_recovery_energy_kwh, 1, lang)} kWh`,
        gw.gateway_heat_recovery_energy,
        "is-ok",
      );
    }
    if (data.heat_loss_power_w !== null) {
      addChip(
        "mdi:thermometer-minus",
        house.thermal_loss,
        `${formatDecimal(data.heat_loss_power_w, 0, lang)} W`,
        gw.gateway_heat_loss_power,
        "is-warn",
      );
    }
    if (data.heat_loss_energy_kwh !== null) {
      addChip(
        "mdi:chart-line-variant",
        house.thermal_loss,
        `${formatDecimal(data.heat_loss_energy_kwh, 1, lang)} kWh`,
        gw.gateway_heat_loss_energy,
        "is-warn",
      );
    }

    if (!chips.length) return nothing;
    return html`<div class="mv-thermal-row">${chips}</div>`;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const house = resolveCardLabels(HOUSE_CARD_I18N, lang);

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
            <div class="mv-skel-box" style="width: 42%; height: 20px;"></div>
            <div class="mv-skel-box" style="width: 100%; height: 54px;"></div>
            <div class="mv-skel-box" style="width: 85%; height: 34px;"></div>
          </div>
        </ha-card>
      `;
    }

    if (!data.found || data.configured_unit_count === 0) {
      return html`
        <ha-card class="is-chrome-state">
          <div class="mv-empty-state">
            <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
            <span>${common.no_units}</span>
          </div>
        </ha-card>
      `;
    }

    const showHeader = this._config.show_header !== false;
    const tone = computeHouseCardTone(data);
    const statusPill = computeHouseStatusPill(data, house);
    const gauge = computeBalanceGauge(data, house, common);
    const activePreset = computeActiveHousePreset(data);
    const presetEntityIds = collectPresetModeEntityIds(data);
    const intensiveEntityIds = collectIntensiveEntityIds(data);
    const intensiveActive = isHouseIntensiveActive(data);
    const gw = data.gateway_entities;
    const controlsDisabled =
      this._busy || !data.gateway_device_id || data.gateway_connected === false;
    const presetsDisabled =
      this._busy || data.gateway_connected === false || presetEntityIds.length === 0;
    const intensiveDisabled =
      this._busy || data.gateway_connected === false || intensiveEntityIds.length === 0;
    const cvPath = this._config.cross_ventilation_path?.trim();
    const incompleteTip = house.totals_incomplete_tooltip.replaceAll(
      "{units}",
      data.unknown_units.join(", "),
    );

    const supplyVal =
      data.totals_complete && data.total_supply_air_flow !== null
        ? `${data.total_supply_air_flow} ${common.m3h_unit}`
        : "—";
    const extractVal =
      data.totals_complete && data.total_extract_air_flow !== null
        ? `${data.total_extract_air_flow} ${common.m3h_unit}`
        : "—";

    return html`
      <ha-card class="tone-${tone}">
        ${
          showHeader
            ? html`
                <div class="mv-card-header">
                  <span class="mv-card-title">
                    <ha-icon
                      icon=${data.gateway_connected === false ? "mdi:lan-disconnect" : "mdi:home-thermometer-outline"}
                      aria-hidden="true"
                    ></ha-icon>
                    <span>${house.title}</span>
                  </span>
                  ${
                    gw.gateway_connectivity
                      ? html`
                          <button
                            type="button"
                            class="mv-chip is-${statusPill.tone}"
                            @click=${() => dispatchMoreInfo(this, gw.gateway_connectivity!)}
                          >
                            <ha-icon icon=${statusPill.icon} aria-hidden="true"></ha-icon>
                            <span>${statusPill.label}</span>
                          </button>
                        `
                      : html`
                          <span class="mv-chip is-${statusPill.tone}">
                            <ha-icon icon=${statusPill.icon} aria-hidden="true"></ha-icon>
                            <span>${statusPill.label}</span>
                          </span>
                        `
                  }
                </div>
              `
            : nothing
        }

        <div class="mv-stack">
          ${this._renderAlerts(data.alerts)}
          ${this._renderCrossVentBanner(data)}

          <div class="mv-kpi-grid mv-house-kpis">
            <button
              type="button"
              class="mv-kpi-tile"
              ?disabled=${!gw.gateway_supply_air_flow}
              @click=${() => {
                if (gw.gateway_supply_air_flow) dispatchMoreInfo(this, gw.gateway_supply_air_flow);
              }}
            >
              <span class="mv-kpi-head is-supply">
                <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
                <span>${house.total_supply}</span>
              </span>
              <span class="mv-kpi-val">${supplyVal}</span>
            </button>

            <button
              type="button"
              class="mv-kpi-tile"
              ?disabled=${!gw.gateway_extract_air_flow}
              @click=${() => {
                if (gw.gateway_extract_air_flow)
                  dispatchMoreInfo(this, gw.gateway_extract_air_flow);
              }}
            >
              <span class="mv-kpi-head is-extract">
                <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
                <span>${house.total_extract}</span>
              </span>
              <span class="mv-kpi-val">${extractVal}</span>
            </button>

            ${
              data.totals_complete
                ? html`
                    <button
                      type="button"
                      class="mv-kpi-tile mv-balance-tile"
                      ?disabled=${!gw.gateway_airflow_delta}
                      @click=${() => {
                        if (gw.gateway_airflow_delta) {
                          dispatchMoreInfo(this, gw.gateway_airflow_delta);
                        }
                      }}
                    >
                      <span class="mv-kpi-head is-balance">
                        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                        <span>${house.total_balance}</span>
                      </span>
                      <span class="mv-kpi-val-row">
                        <span class="mv-kpi-val">${gauge.deltaText}</span>
                        ${
                          gauge.known
                            ? html`<span class="mv-kpi-sub">${gauge.directionLabel}</span>`
                            : nothing
                        }
                      </span>
                      <span
                        class="mv-balance-track"
                        role="img"
                        aria-label=${`${house.total_balance}: ${gauge.deltaText} (${gauge.directionLabel})`}
                      >
                        <span class="mv-balance-center"></span>
                        ${
                          gauge.known && gauge.fillWidthPct > 0
                            ? html`
                                <span
                                  class="mv-balance-fill dir-${gauge.direction}"
                                  style=${`inset-inline-start: ${gauge.fillStartPct}%; width: ${gauge.fillWidthPct}%;`}
                                ></span>
                              `
                            : nothing
                        }
                      </span>
                    </button>
                  `
                : html`
                    <div class="mv-kpi-tile mv-balance-tile">
                      <span class="mv-kpi-head is-balance">
                        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                        <span>${house.total_balance}</span>
                      </span>
                      <span class="mv-incomplete-wrap">
                        ${
                          gw.gateway_airflow_delta
                            ? html`
                                <button
                                  type="button"
                                  class="mv-chip is-warn"
                                  @click=${() => dispatchMoreInfo(this, gw.gateway_airflow_delta!)}
                                >
                                  ${house.totals_incomplete}
                                </button>
                              `
                            : html`<span class="mv-chip is-warn">${house.totals_incomplete}</span>`
                        }
                        ${
                          data.unknown_units.length > 0
                            ? html`<mv-tooltip .text=${incompleteTip} .label=${house.totals_incomplete}></mv-tooltip>`
                            : nothing
                        }
                      </span>
                    </div>
                  `
            }
          </div>

          ${this._renderThermalChips(data)}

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

          <div class="mv-actions-block">
            <div class="mv-actions-head">
              <div class="mv-actions-head-left">
                <span>${house.quick_actions}</span>
                ${
                  this._busy
                    ? html`
                        <span class="mv-chip is-info">
                          <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                          <span>
                            ${house.applying.replaceAll(
                              "{count}",
                              String(data.configured_unit_count),
                            )}
                          </span>
                        </span>
                      `
                    : nothing
                }
              </div>
              ${
                cvPath && data.configured_unit_count >= 2
                  ? html`
                      <button
                        type="button"
                        class="mv-house-cv-link"
                        @click=${() => navigateToLovelacePath(cvPath)}
                      >
                        <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
                        <span>${house.cross_vent_studio_btn}</span>
                        <ha-icon
                          class="mv-house-cv-chevron"
                          icon="mdi:chevron-right"
                          aria-hidden="true"
                        ></ha-icon>
                      </button>
                    `
                  : nothing
              }
            </div>

            <div class="mv-presets-row">
              <div class="mv-presets-primary">
                <div
                  class="mv-segmented mv-house-presets-seg"
                  role="group"
                  aria-label=${house.quick_actions}
                >
                  ${HOUSE_QUICK_PRESETS.map((preset) => {
                    const title = housePresetLabel(preset.id, house);
                    const isActive = activePreset === preset.id;
                    return html`
                      <button
                        type="button"
                        class="mv-seg-btn mv-preset-btn ${isActive ? "is-active" : ""}"
                        aria-pressed=${isActive ? "true" : "false"}
                        title=${house.preset_all_hint}
                        ?disabled=${presetsDisabled}
                        @click=${() =>
                          void this._applyHousePreset(
                            data,
                            preset,
                            title,
                            house.toast_house_preset_sent,
                          )}
                      >
                        <ha-icon icon=${preset.icon} aria-hidden="true"></ha-icon>
                        <span>${title}</span>
                      </button>
                    `;
                  })}
                </div>
                ${
                  intensiveEntityIds.length > 0
                    ? html`
                        <button
                          type="button"
                          class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${
                            intensiveActive ? "is-active" : ""
                          }"
                          aria-pressed=${intensiveActive ? "true" : "false"}
                          title=${house.preset_intensive_tooltip}
                          ?disabled=${intensiveDisabled}
                          @click=${() =>
                            void this._toggleHouseIntensive(
                              data,
                              intensiveActive,
                              intensiveActive
                                ? house.toast_house_intensive_off
                                : house.toast_house_intensive_on,
                            )}
                        >
                          <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                          <span>${house.preset_intensive}</span>
                        </button>
                      `
                    : nothing
                }
                <button
                  type="button"
                  class="mv-btn-secondary mv-preset-btn mv-preset-custom ${this._customOpen ? "is-active" : ""}"
                  aria-expanded=${this._customOpen ? "true" : "false"}
                  ?disabled=${controlsDisabled}
                  @click=${() => this._toggleCustomSlider(data)}
                >
                  <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                  <span>${house.preset_custom}</span>
                  <ha-icon
                    class="mv-disclosure-chevron"
                    icon=${this._customOpen ? "mdi:chevron-up" : "mdi:chevron-down"}
                    aria-hidden="true"
                  ></ha-icon>
                </button>
              </div>
              <button
                type="button"
                class="mv-btn-secondary mv-preset-btn mv-preset-off ${this._confirmAllOff ? "is-confirming" : ""} ${activePreset === "off" ? "is-active" : ""}"
                aria-pressed=${activePreset === "off" ? "true" : "false"}
                ?disabled=${controlsDisabled}
                @click=${() => {
                  this._confirmAllOff = true;
                  this._customOpen = false;
                }}
              >
                <ha-icon icon="mdi:power-off" aria-hidden="true"></ha-icon>
                <span>${house.preset_all_off}</span>
              </button>
            </div>

            ${
              this._confirmAllOff
                ? html`
                    <div
                      class="mv-confirm-bar is-warn"
                      role="alert"
                      @keydown=${(ev: KeyboardEvent) => {
                        if (ev.key === "Escape") {
                          this._confirmAllOff = false;
                        }
                      }}
                    >
                      <span>
                        ${house.confirm_all_off.replaceAll(
                          "{count}",
                          String(data.configured_unit_count),
                        )}
                      </span>
                      <div class="mv-confirm-actions">
                        <button
                          type="button"
                          class="mv-btn-secondary"
                          @click=${() => {
                            this._confirmAllOff = false;
                          }}
                        >
                          ${common.cancel}
                        </button>
                        <button
                          type="button"
                          class="mv-btn-secondary is-danger"
                          ?disabled=${controlsDisabled}
                          @click=${() =>
                            void this._applyHouseAirflow(data, 0, house.toast_house_off)}
                        >
                          ${house.confirm_all_off_btn}
                        </button>
                      </div>
                    </div>
                  `
                : nothing
            }

            ${
              this._customOpen
                ? html`
                    <div class="mv-custom-panel">
                      <mv-airflow-slider
                        .value=${this._customValue}
                        .max=${data.max_common_airflow}
                        .tone=${"balanced"}
                        .disabled=${controlsDisabled}
                        .label=${house.preset_custom}
                        .unitLabel=${common.m3h_unit}
                        @airflow-preview=${(ev: CustomEvent<{ value: number }>) => {
                          this._customValue = ev.detail.value;
                        }}
                        @airflow-commit=${(ev: CustomEvent<{ value: number }>) => {
                          this._customValue = ev.detail.value;
                        }}
                      ></mv-airflow-slider>
                      <div class="mv-custom-actions">
                        <button
                          type="button"
                          class="mv-btn-secondary"
                          @click=${() => {
                            this._customOpen = false;
                          }}
                        >
                          ${common.cancel}
                        </button>
                        <button
                          type="button"
                          class="mv-btn-tonal"
                          ?disabled=${controlsDisabled}
                          @click=${() => {
                            const val = this._customValue;
                            const msg =
                              val === 0
                                ? house.toast_house_off
                                : house.toast_house_sent.replaceAll("{value}", String(val));
                            this._customOpen = false;
                            void this._applyHouseAirflow(data, val, msg);
                          }}
                        >
                          <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                          <span>
                            ${house.custom_apply.replaceAll("{value}", String(this._customValue))}
                          </span>
                        </button>
                      </div>
                    </div>
                  `
                : nothing
            }
          </div>
        </div>
      </ha-card>
    `;
  }
}
