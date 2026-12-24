/**
 * `custom:meltem-house-control-card` — Whole-house Meltem ventilation cockpit.
 *
 * Displays house-wide supply/extract/balance totals with a bidirectional
 * balance gauge, optional thermal recovery/loss chips (strictly opt-in),
 * active cross-ventilation banner, collapsible house alerts, write-confirmation
 * status, and whole-house presets with inline confirmation for All Off and an
 * expandable custom slider.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../../generated/i18n/house.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import {
  formatDecimal,
  formatPercent,
  formatTemperature,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_CONFIRM_BAR_STYLES,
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
import {
  callHaService,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLabels,
  resolveCardLang,
} from "../shared.ts";
import {
  type CommonLabels,
  collectIntensiveTargets,
  collectPresetModeTargets,
  collectSensorModeTargets,
  computeActiveHousePreset,
  computeBalanceGauge,
  computeHouseAirflowCapacity,
  computeHouseCardTone,
  computeHouseFilterSoon,
  computeHouseIntensiveState,
  computeHouseSensorState,
  computeHouseStatusPill,
  computeHouseWriteStatus,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  defaultHouseCustomAirflow,
  HOUSE_QUICK_PRESETS,
  type HouseCardConfig,
  type HouseLabels,
  type HouseQuickPresetSpec,
  hasIntensiveCapableUnits,
  hasSensorCapableUnits,
  housePresetLabel,
  planSensorReturn,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  sortHouseAlerts,
} from "./house-logic.ts";
import { HOUSE_CARD_STYLES } from "./house-styles.ts";

const _COLLAPSED_ALERT_LIMIT = 2;

function _formatTargetToast(
  fullTemplate: string,
  partialTemplate: string,
  targetCount: number,
  totalCount: number,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const isPartial = targetCount < totalCount;
  let message = isPartial ? partialTemplate : fullTemplate;
  message = message
    .replaceAll("{count}", String(targetCount))
    .replaceAll("{total}", String(totalCount));
  for (const [key, val] of Object.entries(params)) {
    message = message.replaceAll(`{${key}}`, String(val));
  }
  return message;
}

export class MeltemHouseControlCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_SEGMENTED_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_CHIP_STYLES,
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
    _busyTargetCount: { state: true },
    _actionError: { state: true },
  };

  declare private _config: HouseCardConfig;
  declare private _alertsExpanded: boolean;
  declare private _confirmAllOff: boolean;
  declare private _customOpen: boolean;
  declare private _customValue: number;
  declare private _busy: boolean;
  declare private _busyTargetCount: number;
  declare private _actionError: string | null;

  private _actionGen = 0;
  private readonly _widget: WidgetDataController<HouseOverviewPayload>;

  constructor() {
    super();
    this._config = {};
    this._alertsExpanded = false;
    this._confirmAllOff = false;
    this._customOpen = false;
    this._customValue = DEFAULT_BALANCED_RETURN_AIRFLOW;
    this._busy = false;
    this._busyTargetCount = 0;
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
    const raw = (config || {}) as Record<string, unknown>;
    this._config = {
      ...(config || {}),
      show_header: typeof raw.show_header === "boolean" ? raw.show_header : undefined,
      room_navigation_enabled:
        typeof raw.room_navigation_enabled === "boolean" ? raw.room_navigation_enabled : undefined,
      cross_ventilation_path:
        typeof raw.cross_ventilation_path === "string"
          ? raw.cross_ventilation_path.trim() || undefined
          : undefined,
      language: typeof raw.language === "string" ? raw.language.trim() || undefined : undefined,
    };
    this._widget.resetForConfig(false);
  }

  set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  getCardSize(): number {
    return resolveCardSize(cardMeta("meltem-house-control-card"));
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(cardMeta("meltem-house-control-card"));
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busy = false;
    this._busyTargetCount = 0;
    this._confirmAllOff = false;
    this._customOpen = false;
  }

  private _watchKey(): string {
    const states = this._widget.hass?.states;
    const data = this._widget.data;
    if (!states || !data?.found) return "";
    const idSet = new Set<string>();
    for (const id of Object.values(data.gateway_entities)) {
      if (id) idSet.add(id);
    }
    if (data.outdoor_temperature_entity_id) {
      idSet.add(data.outdoor_temperature_entity_id);
    }
    for (const unit of data.units) {
      if (unit.preset_mode_entity_id) idSet.add(unit.preset_mode_entity_id);
      if (unit.operation_mode_entity_id) idSet.add(unit.operation_mode_entity_id);
      if (unit.intensive_entity_id) idSet.add(unit.intensive_entity_id);
    }
    for (const alert of data.alerts) {
      if (alert.entity_id) idSet.add(alert.entity_id);
    }
    return Array.from(idSet)
      .sort()
      .map((id) => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_updated ?? ""}`)
      .join("|");
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _focusElement(selector: string): void {
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      this.shadowRoot?.querySelector<HTMLElement>(selector)?.focus();
    });
  }

  private _focusFirstAvailable(selectors: readonly string[]): void {
    void this.updateComplete.then(() => {
      if (!this.isConnected) return;
      for (const selector of selectors) {
        const candidates = Array.from(
          this.shadowRoot?.querySelectorAll<HTMLElement>(selector) ?? [],
        );
        const target = candidates.find((el) => !(el as HTMLButtonElement).disabled);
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
      ".mv-house-presets-seg .mv-seg-btn",
      ".mv-preset-btn",
      ".mv-house-cv-link",
      ".mv-card-header button",
    ]);
  }

  private _onActionsKeyDown = (ev: KeyboardEvent): void => {
    if (ev.key !== "Escape") return;
    if (this._confirmAllOff) {
      ev.preventDefault();
      this._confirmAllOff = false;
      this._focusElement(".mv-preset-off");
    } else if (this._customOpen) {
      ev.preventDefault();
      this._customOpen = false;
      this._focusElement(".mv-preset-custom");
    }
  };

  private async _applyHouseAirflow(
    data: HouseOverviewPayload,
    airflow: number,
    toastTemplates: { full: string; partial: string },
    options: { closeCustomOnStart?: boolean; closeCustomOnSuccess?: boolean } = {},
  ): Promise<boolean> {
    const hass = this._widget.hass;
    const resolved = resolveHouseAirflowTarget(data);
    if (!hass || this._busy || !resolved) return false;
    const cap = resolveHouseAirflowCap(data);
    const clamped = Math.min(cap, Math.max(0, Math.round(airflow)));
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = resolved.targetCount;
    this._actionError = null;
    this._confirmAllOff = false;
    if (options.closeCustomOnStart) {
      this._customOpen = false;
    }
    try {
      await callHaService(
        hass,
        "meltem_ventilation",
        "set_airflow",
        {
          supply_airflow: clamped,
          extract_airflow: clamped,
        },
        resolved.target,
      );
      if (gen !== this._actionGen) return false;
      if (options.closeCustomOnSuccess) {
        this._customOpen = false;
      }
      const message = _formatTargetToast(
        toastTemplates.full,
        toastTemplates.partial,
        resolved.targetCount,
        data.configured_unit_count,
        { value: clamped },
      );
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
      return true;
    } catch (err: unknown) {
      if (gen !== this._actionGen) return false;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
      return false;
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
      }
    }
  }

  private async _applyHousePreset(
    data: HouseOverviewPayload,
    preset: HouseQuickPresetSpec,
    presetLabel: string,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._widget.hass;
    const targets = collectPresetModeTargets(data);
    if (!hass || this._busy || data.gateway_connected === false || targets.length === 0) return;
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = targets.length;
    this._actionError = null;
    this._confirmAllOff = false;
    this._customOpen = false;
    const updated: string[] = [];
    const common = resolveCardLabels(COMMON_UI_I18N, this._lang());
    try {
      for (const target of targets) {
        try {
          await callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: preset.option,
          });
        } catch (err: unknown) {
          if (gen !== this._actionGen) return;
          const reason = extractHaErrorMessage(err, undefined, this._lang());
          const msg =
            updated.length > 0
              ? common.error_partial_write
                  .replaceAll("{unit}", target.unitName)
                  .replaceAll("{reason}", reason)
                  .replaceAll("{updated_units}", updated.join(", "))
              : reason;
          this._actionError = msg;
          showToast(msg, { host: this, kind: "error" });
          if (updated.length > 0 && !this._widget.isSubscribed) {
            void this._widget.refresh();
          }
          return;
        }
        updated.push(target.unitName);
      }
      if (gen !== this._actionGen) return;
      const message = _formatTargetToast(
        house.toast_house_preset_sent,
        house.toast_house_preset_sent_partial,
        targets.length,
        data.configured_unit_count,
        { preset: presetLabel },
      );
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
      }
    }
  }

  private async _applyHouseSensorMode(
    data: HouseOverviewPayload,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || data.gateway_connected === false) return;
    const targets = collectSensorModeTargets(data);
    if (targets.length === 0) {
      this._actionError = null;
      this._confirmAllOff = false;
      this._customOpen = false;
      showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
      return;
    }
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = targets.length;
    this._actionError = null;
    this._confirmAllOff = false;
    this._customOpen = false;
    const updated: string[] = [];
    try {
      for (const target of targets) {
        try {
          await callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: target.option,
          });
        } catch (err: unknown) {
          if (gen !== this._actionGen) return;
          const reason = extractHaErrorMessage(err, undefined, this._lang());
          const msg =
            updated.length > 0
              ? common.error_partial_write
                  .replaceAll("{unit}", target.unitName)
                  .replaceAll("{reason}", reason)
                  .replaceAll("{updated_units}", updated.join(", "))
              : reason;
          this._actionError = msg;
          showToast(msg, { host: this, kind: "error" });
          if (updated.length > 0 && !this._widget.isSubscribed) {
            void this._widget.refresh();
          }
          return;
        }
        updated.push(target.unitName);
      }
      if (gen !== this._actionGen) return;
      const message = _formatTargetToast(
        common.toast_sensor_sent,
        common.toast_sensor_sent_partial,
        targets.length,
        data.configured_unit_count,
      );
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
      }
    }
  }

  private async _returnCrossVentToSensor(
    data: HouseOverviewPayload,
    returnFlow: number,
    house: HouseLabels,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._widget.hass;
    if (!hass || this._busy || data.gateway_connected === false) return;
    const { sensorTargets, plainBalancedTargets } = planSensorReturn(data.units, returnFlow);
    const totalTargets = sensorTargets.length + plainBalancedTargets.length;
    if (totalTargets === 0) {
      this._actionError = null;
      this._confirmAllOff = false;
      this._customOpen = false;
      showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
      return;
    }
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = totalTargets;
    this._actionError = null;
    this._confirmAllOff = false;
    this._customOpen = false;
    const updated: string[] = [];
    const reportPartialError = (unitName: string, err: unknown): void => {
      if (gen !== this._actionGen) return;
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
      if (gen !== this._actionGen) return;
      let message: string;
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        message = common.toast_sensor_mixed
          .replaceAll("{sensor_count}", String(sensorTargets.length))
          .replaceAll("{plain_count}", String(plainBalancedTargets.length))
          .replaceAll("{value}", String(returnFlow));
      } else if (sensorTargets.length > 0) {
        message = _formatTargetToast(
          common.toast_sensor_sent,
          common.toast_sensor_sent_partial,
          sensorTargets.length,
          data.configured_unit_count,
        );
      } else {
        message = _formatTargetToast(
          house.toast_balanced_restored,
          house.toast_balanced_restored_partial,
          plainBalancedTargets.length,
          data.configured_unit_count,
          { value: returnFlow },
        );
      }
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
      }
    }
  }

  private async _toggleHouseIntensive(
    data: HouseOverviewPayload,
    turnOff: boolean,
    house: HouseLabels,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._widget.hass;
    const targets = collectIntensiveTargets(data, !turnOff);
    if (!hass || this._busy || data.gateway_connected === false || targets.length === 0) return;
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = targets.length;
    this._actionError = null;
    this._confirmAllOff = false;
    this._customOpen = false;
    const updated: string[] = [];
    try {
      for (const target of targets) {
        try {
          await callHaService(hass, "switch", turnOff ? "turn_off" : "turn_on", {
            entity_id: target.entityId,
          });
        } catch (err: unknown) {
          if (gen !== this._actionGen) return;
          const reason = extractHaErrorMessage(err, undefined, this._lang());
          const msg =
            updated.length > 0
              ? common.error_partial_write
                  .replaceAll("{unit}", target.unitName)
                  .replaceAll("{reason}", reason)
                  .replaceAll("{updated_units}", updated.join(", "))
              : reason;
          this._actionError = msg;
          showToast(msg, { host: this, kind: "error" });
          if (updated.length > 0 && !this._widget.isSubscribed) {
            void this._widget.refresh();
          }
          return;
        }
        updated.push(target.unitName);
      }
      if (gen !== this._actionGen) return;
      const message = _formatTargetToast(
        turnOff ? house.toast_house_intensive_off : house.toast_house_intensive_on,
        turnOff ? house.toast_house_intensive_off_partial : house.toast_house_intensive_on_partial,
        targets.length,
        data.configured_unit_count,
      );
      showToast(message, { host: this, kind: "info" });
      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
      }
    }
  }

  private _toggleCustomSlider(data: HouseOverviewPayload): void {
    this._confirmAllOff = false;
    if (!this._customOpen) {
      this._customValue = defaultHouseCustomAirflow(data);
    }
    this._customOpen = !this._customOpen;
  }

  private _toggleConfirmAllOff(): void {
    const next = !this._confirmAllOff;
    this._confirmAllOff = next;
    this._customOpen = false;
    if (next) {
      this._focusElement(".mv-confirm-cancel");
    }
  }

  private _renderHeader(
    data: HouseOverviewPayload,
    lang: string,
    house: HouseLabels,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const statusPill = computeHouseStatusPill(data, house, common);
    const filterSoon = computeHouseFilterSoon(data, house, common, lang);
    const allowRoomNav = this._config.room_navigation_enabled === true;
    const gwConn = data.gateway_entities.gateway_connectivity;
    const outdoorTemp = data.outdoor_air_temperature;
    const outdoorEntity = data.outdoor_temperature_entity_id;
    const outdoorLabel =
      outdoorTemp !== null
        ? common.outdoor_temp_chip.replaceAll(
            "{temp}",
            formatTemperature(
              outdoorTemp,
              1,
              lang,
              resolveTemperatureUnit(this._widget.hass, outdoorEntity),
            ),
          )
        : null;
    return html`
      <div class="mv-card-header">
        <span class="mv-card-title">
          <ha-icon
            icon=${data.gateway_connected === false ? "mdi:lan-disconnect" : "mdi:home-thermometer-outline"}
            aria-hidden="true"
          ></ha-icon>
          <span>${house.title}</span>
        </span>
        <span class="mv-house-header-end">
          ${
            outdoorLabel !== null
              ? outdoorEntity
                ? html`
                    <button
                      type="button"
                      class="mv-chip"
                      @click=${() => dispatchMoreInfo(this, outdoorEntity)}
                    >
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${outdoorLabel}</span>
                    </button>
                  `
                : html`
                    <span class="mv-chip">
                      <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                      <span>${outdoorLabel}</span>
                    </span>
                  `
              : nothing
          }
          ${
            filterSoon !== null
              ? allowRoomNav && filterSoon.navigationPath
                ? html`
                    <button
                      type="button"
                      class="mv-chip is-warn"
                      title=${filterSoon.tooltip}
                      @click=${() => navigateToLovelacePath(filterSoon.navigationPath)}
                    >
                      <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
                      <span>${filterSoon.label}</span>
                    </button>
                  `
                : html`
                    <span class="mv-chip is-warn" title=${filterSoon.tooltip}>
                      <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
                      <span>${filterSoon.label}</span>
                    </span>
                  `
              : nothing
          }
          ${
            gwConn
              ? html`
                  <button
                    type="button"
                    class="mv-chip is-${statusPill.tone}"
                    @click=${() => dispatchMoreInfo(this, gwConn)}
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
        </span>
      </div>
    `;
  }

  private _renderAlerts(
    alerts: readonly AlertItemPayload[],
    house: HouseLabels,
    common: CommonLabels,
  ): TemplateResult {
    const allowRoomNav = this._config.room_navigation_enabled === true;
    const sorted = alerts.length > 0 ? sortHouseAlerts(alerts) : [];
    const visible = this._alertsExpanded ? sorted : sorted.slice(0, _COLLAPSED_ALERT_LIMIT);
    const hiddenCount = sorted.length - visible.length;

    return html`
      <div
        class="mv-alert-stack ${sorted.length === 0 ? "is-empty" : ""}"
        role="status"
        aria-live="polite"
      >
        ${visible.map((alert) => {
          const icon =
            alert.severity === "error"
              ? "mdi:alert-circle-outline"
              : alert.severity === "warning"
                ? "mdi:alert-outline"
                : "mdi:information-outline";
          const actionLabel = `${common.open_details}: ${alert.title}`;
          const canNavigate =
            Boolean(alert.navigation_path) &&
            (allowRoomNav || alert.navigation_path!.startsWith("/"));
          return html`
            <div class="mv-alert-row sev-${alert.severity}">
              <ha-icon class="mv-alert-row-icon" icon=${icon} aria-hidden="true"></ha-icon>
              <div class="mv-alert-row-text">
                <span class="mv-alert-row-title">${alert.title}</span>
                <span class="mv-alert-row-detail">${alert.detail}</span>
              </div>
              ${
                canNavigate
                  ? html`
                      <button
                        type="button"
                        class="mv-icon-btn mv-house-alert-action"
                        aria-label=${actionLabel}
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
                          aria-label=${actionLabel}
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
                  aria-expanded=${this._alertsExpanded ? "true" : "false"}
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

  private _renderCrossVentBanner(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
  ): TemplateResult | typeof nothing {
    const cv = data.active_cross_ventilation;
    if (!cv.active) return nothing;
    const flowLine = common.cross_vent_flow
      .replaceAll("{supply_units}", cv.supply_units.join(", "))
      .replaceAll("{supply_flow}", String(cv.supply_flow))
      .replaceAll("{extract_units}", cv.extract_units.join(", "))
      .replaceAll("{extract_flow}", String(cv.extract_flow));
    const cap = resolveHouseAirflowCap(data);
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
    const cvPath = this._config.cross_ventilation_path;
    const showSensor = hasSensorCapableUnits(data);
    const sensorState = computeHouseSensorState(data);
    const promoteSensor = showSensor && sensorState.allUnitsCapable;
    const sensorBannerDisabled =
      this._busy || data.gateway_connected === false || sensorState.onlineCapableCount === 0;

    const balancedBtn = html`
      <button
        type="button"
        class=${promoteSensor ? "mv-btn-secondary" : "mv-btn-tonal"}
        data-action="return-balanced"
        ?disabled=${controlsDisabled}
        @click=${() =>
          void this._applyHouseAirflow(
            data,
            returnFlow,
            {
              full: house.toast_balanced_restored,
              partial: house.toast_balanced_restored_partial,
            },
            { closeCustomOnStart: true },
          )}
      >
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span>${house.cross_vent_return.replaceAll("{value}", String(returnFlow))}</span>
      </button>
    `;

    const sensorBtn = showSensor
      ? html`
          <button
            type="button"
            class=${promoteSensor ? "mv-btn-tonal" : "mv-btn-secondary"}
            data-action="return-sensor"
            ?disabled=${sensorBannerDisabled}
            @click=${() => void this._returnCrossVentToSensor(data, returnFlow, house, common)}
          >
            <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
            <span>${common.cross_vent_return_sensor}</span>
          </button>
        `
      : nothing;

    return html`
      <div class="mv-cross-banner" role="status">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${common.cross_vent_active}</span>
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
                    data-action="open-studio"
                    @click=${() => navigateToLovelacePath(cvPath)}
                  >
                    <ha-icon icon="mdi:tune-variant" aria-hidden="true"></ha-icon>
                    <span>${house.cross_vent_open_studio}</span>
                  </button>
                `
              : nothing
          }
          ${promoteSensor ? html`${balancedBtn}${sensorBtn}` : html`${sensorBtn}${balancedBtn}`}
        </div>
      </div>
    `;
  }

  private _renderKpis(
    data: HouseOverviewPayload,
    lang: string,
    house: HouseLabels,
    common: CommonLabels,
  ): TemplateResult {
    const gw = data.gateway_entities;
    const gauge = computeBalanceGauge(data, house, common);
    const capacity = computeHouseAirflowCapacity(data);
    const incompleteTip = house.totals_incomplete_tooltip.replaceAll(
      "{units}",
      data.unknown_units.join(", "),
    );
    const supplyKnown = data.totals_complete && data.total_supply_air_flow !== null;
    const extractKnown = data.totals_complete && data.total_extract_air_flow !== null;
    const supplyPctText =
      capacity.supplyPct !== null ? formatPercent(capacity.supplyPct, 0, lang) : null;
    const extractPctText =
      capacity.extractPct !== null ? formatPercent(capacity.extractPct, 0, lang) : null;
    const supplyCapTip =
      supplyPctText !== null && capacity.maxTotalAirflow > 0
        ? house.capacity_tooltip
            .replaceAll("{pct}", supplyPctText)
            .replaceAll("{max}", String(capacity.maxTotalAirflow))
        : null;
    const extractCapTip =
      extractPctText !== null && capacity.maxTotalAirflow > 0
        ? house.capacity_tooltip
            .replaceAll("{pct}", extractPctText)
            .replaceAll("{max}", String(capacity.maxTotalAirflow))
        : null;

    const supplyContent = html`
      <span class="mv-flow-head is-supply">
        <ha-icon icon="mdi:arrow-right-circle-outline" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${house.total_supply}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${
            supplyKnown
              ? html`
                  <span class="mv-flow-num">${data.total_supply_air_flow}</span>
                  <span class="mv-flow-unit">${common.m3h_unit}</span>
                `
              : html`<span class="mv-flow-num is-muted">—</span>`
          }
        </span>
        ${
          supplyPctText !== null
            ? html`
                <span class="mv-flow-meta" aria-hidden="true">${supplyPctText}</span>
                ${supplyCapTip ? html`<span class="mv-sr-only">${supplyCapTip}</span>` : nothing}
              `
            : nothing
        }
      </span>
      <span class="mv-flow-track" aria-hidden="true">
        ${
          capacity.supplyFillPct > 0
            ? html`
                <span
                  class="mv-flow-fill is-supply"
                  style=${`width: ${capacity.supplyFillPct}%;`}
                ></span>
              `
            : nothing
        }
      </span>
    `;

    const extractContent = html`
      <span class="mv-flow-head is-extract">
        <ha-icon icon="mdi:arrow-left-circle-outline" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${house.total_extract}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${
            extractKnown
              ? html`
                  <span class="mv-flow-num">${data.total_extract_air_flow}</span>
                  <span class="mv-flow-unit">${common.m3h_unit}</span>
                `
              : html`<span class="mv-flow-num is-muted">—</span>`
          }
        </span>
        ${
          extractPctText !== null
            ? html`
                <span class="mv-flow-meta" aria-hidden="true">${extractPctText}</span>
                ${extractCapTip ? html`<span class="mv-sr-only">${extractCapTip}</span>` : nothing}
              `
            : nothing
        }
      </span>
      <span class="mv-flow-track" aria-hidden="true">
        ${
          capacity.extractFillPct > 0
            ? html`
                <span
                  class="mv-flow-fill is-extract"
                  style=${`width: ${capacity.extractFillPct}%;`}
                ></span>
              `
            : nothing
        }
      </span>
    `;

    const balanceContent = html`
      <span class="mv-flow-head is-balance">
        <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${house.total_balance}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          <span class="mv-flow-num">${gauge.deltaValue}</span>
          ${gauge.known ? html`<span class="mv-flow-unit">${common.m3h_unit}</span>` : nothing}
        </span>
        ${gauge.known ? html`<span class="mv-flow-meta">${gauge.directionLabel}</span>` : nothing}
      </span>
      <span class="mv-balance-track" aria-hidden="true">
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
    `;

    return html`
      <div class="mv-house-kpis">
        ${
          gw.gateway_supply_air_flow
            ? html`
                <button
                  type="button"
                  class="mv-flow-cell"
                  title=${supplyCapTip ?? nothing}
                  @click=${() => dispatchMoreInfo(this, gw.gateway_supply_air_flow!)}
                >
                  ${supplyContent}
                </button>
              `
            : html`<div class="mv-flow-cell" title=${supplyCapTip ?? nothing}>${supplyContent}</div>`
        }

        ${
          gw.gateway_extract_air_flow
            ? html`
                <button
                  type="button"
                  class="mv-flow-cell"
                  title=${extractCapTip ?? nothing}
                  @click=${() => dispatchMoreInfo(this, gw.gateway_extract_air_flow!)}
                >
                  ${extractContent}
                </button>
              `
            : html`<div class="mv-flow-cell" title=${extractCapTip ?? nothing}>${extractContent}</div>`
        }

        ${
          data.totals_complete
            ? gw.gateway_airflow_delta
              ? html`
                  <button
                    type="button"
                    class="mv-flow-cell mv-balance-cell"
                    @click=${() => dispatchMoreInfo(this, gw.gateway_airflow_delta!)}
                  >
                    ${balanceContent}
                  </button>
                `
              : html`<div class="mv-flow-cell mv-balance-cell">${balanceContent}</div>`
            : html`
                <div class="mv-flow-cell mv-balance-cell">
                  <span class="mv-flow-head is-balance">
                    <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
                    <span class="mv-flow-label">${house.total_balance}</span>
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
    `;
  }

  private _renderThermalChips(
    data: HouseOverviewPayload,
    lang: string,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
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
        common.heat_recovery,
        `${formatDecimal(data.heat_recovery_power_w, 0, lang)} W`,
        gw.gateway_heat_recovery_power,
        "is-ok",
      );
    }
    if (data.heat_recovery_energy_kwh !== null) {
      addChip(
        "mdi:lightning-bolt-outline",
        common.heat_recovery,
        `${formatDecimal(data.heat_recovery_energy_kwh, 1, lang)} kWh`,
        gw.gateway_heat_recovery_energy,
        "is-ok",
      );
    }
    if (data.heat_loss_power_w !== null) {
      addChip(
        "mdi:thermometer-minus",
        common.heat_loss,
        `${formatDecimal(data.heat_loss_power_w, 0, lang)} W`,
        gw.gateway_heat_loss_power,
        "is-warn",
      );
    }
    if (data.heat_loss_energy_kwh !== null) {
      addChip(
        "mdi:chart-line-variant",
        common.heat_loss,
        `${formatDecimal(data.heat_loss_energy_kwh, 1, lang)} kWh`,
        gw.gateway_heat_loss_energy,
        "is-warn",
      );
    }

    if (!chips.length) return nothing;
    return html`<div class="mv-thermal-row">${chips}</div>`;
  }

  private _renderActions(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
  ): TemplateResult {
    const activePreset = computeActiveHousePreset(data);
    const presetTargets = collectPresetModeTargets(data);
    const showSensor = hasSensorCapableUnits(data);
    const sensorState = computeHouseSensorState(data);
    const showIntensive = hasIntensiveCapableUnits(data);
    const intensiveState = computeHouseIntensiveState(data);
    const intensiveTargets = collectIntensiveTargets(data, !intensiveState.allOnlineActive);
    const presetsDisabled =
      this._busy ||
      data.gateway_connected === false ||
      data.available_unit_count === 0 ||
      presetTargets.length === 0;
    const sensorDisabled =
      this._busy ||
      data.gateway_connected === false ||
      data.available_unit_count === 0 ||
      sensorState.onlineCapableCount === 0;
    const intensiveDisabled =
      this._busy ||
      data.gateway_connected === false ||
      data.available_unit_count === 0 ||
      intensiveTargets.length === 0;
    const cvPath = this._config.cross_ventilation_path;
    const writeStatus = computeHouseWriteStatus(data, house);

    const hintParts: string[] = [house.preset_all_hint];
    if (showSensor) {
      hintParts.push(house.preset_sensor_tooltip);
      if (sensorState.state === "partial") {
        hintParts.push(
          house.preset_sensor_partial_hint
            .replaceAll("{active}", String(sensorState.activeCount))
            .replaceAll("{total}", String(sensorState.onlineCapableCount)),
        );
      }
    }
    if (showIntensive) {
      hintParts.push(house.preset_intensive_tooltip);
      if (intensiveState.state === "partial") {
        hintParts.push(
          house.preset_intensive_partial_hint
            .replaceAll("{active}", String(intensiveState.activeCount))
            .replaceAll("{total}", String(intensiveState.onlineCapableCount)),
        );
      }
    }
    const actionsHint = hintParts.join(" ");

    const sensorPressed =
      sensorState.state === "all" ? "true" : sensorState.state === "partial" ? "mixed" : "false";
    const sensorClass =
      sensorState.state === "all"
        ? "is-active"
        : sensorState.state === "partial"
          ? "is-partial"
          : "";

    const intensivePressed =
      intensiveState.state === "all"
        ? "true"
        : intensiveState.state === "partial"
          ? "mixed"
          : "false";
    const intensiveClass =
      intensiveState.state === "all"
        ? "is-active"
        : intensiveState.state === "partial"
          ? "is-partial"
          : "";

    return html`
      <div class="mv-actions-block">
        <div class="mv-actions-head">
          <div class="mv-actions-head-left">
            <span>${house.quick_actions}</span>
            <mv-tooltip .text=${actionsHint} .label=${house.quick_actions}></mv-tooltip>
            <span class="mv-house-status-live" role="status" aria-live="polite">
              ${
                this._busy
                  ? html`
                      <span class="mv-chip is-info">
                        <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                        <span>
                          ${house.applying.replaceAll("{count}", String(this._busyTargetCount))}
                        </span>
                      </span>
                    `
                  : writeStatus
                    ? html`
                        <span class="mv-chip is-${writeStatus.tone}">
                          <ha-icon icon=${writeStatus.icon} aria-hidden="true"></ha-icon>
                          <span>${writeStatus.label}</span>
                        </span>
                        <mv-tooltip
                          .text=${writeStatus.tooltip}
                          .label=${writeStatus.label}
                        ></mv-tooltip>
                      `
                    : nothing
              }
            </span>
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
          <div
            class="mv-segmented mv-house-presets-seg"
            role="group"
            aria-label=${house.quick_actions}
          >
            ${HOUSE_QUICK_PRESETS.map((preset) => {
              const title = housePresetLabel(preset.id, house, common);
              const isActive = activePreset === preset.id;
              return html`
                <button
                  type="button"
                  class="mv-seg-btn mv-preset-btn ${isActive ? "is-active" : ""}"
                  aria-pressed=${isActive ? "true" : "false"}
                  ?disabled=${presetsDisabled}
                  @click=${() => void this._applyHousePreset(data, preset, title, house)}
                >
                  <ha-icon icon=${preset.icon} aria-hidden="true"></ha-icon>
                  <span>${title}</span>
                </button>
              `;
            })}
          </div>
          ${
            showSensor
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-sensor ${sensorClass}"
                    aria-pressed=${sensorPressed}
                    ?disabled=${sensorDisabled}
                    @click=${() => void this._applyHouseSensorMode(data, common)}
                  >
                    <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
                    <span>${common.mode_automatic}</span>
                  </button>
                `
              : nothing
          }
          ${
            showIntensive
              ? html`
                  <button
                    type="button"
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${intensiveClass}"
                    aria-pressed=${intensivePressed}
                    ?disabled=${intensiveDisabled}
                    @click=${() =>
                      void this._toggleHouseIntensive(
                        data,
                        intensiveState.allOnlineActive,
                        house,
                        common,
                      )}
                  >
                    <ha-icon icon="mdi:fan-plus" aria-hidden="true"></ha-icon>
                    <span>${common.intensive}</span>
                  </button>
                `
              : nothing
          }
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-custom ${this._customOpen ? "is-active" : ""}"
            aria-expanded=${this._customOpen ? "true" : "false"}
            aria-controls=${this._customOpen ? "mv-house-custom-panel" : nothing}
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
          <button
            type="button"
            class="mv-btn-secondary mv-preset-btn mv-preset-off ${this._confirmAllOff ? "is-confirming" : ""} ${activePreset === "off" ? "is-active" : ""}"
            aria-pressed=${activePreset === "off" ? "true" : "false"}
            aria-expanded=${this._confirmAllOff ? "true" : "false"}
            aria-controls=${this._confirmAllOff ? "mv-house-confirm-bar" : nothing}
            ?disabled=${controlsDisabled}
            @click=${() => this._toggleConfirmAllOff()}
          >
            <ha-icon icon="mdi:power-off" aria-hidden="true"></ha-icon>
            <span>${housePresetLabel("off", house, common)}</span>
          </button>
        </div>
      </div>
    `;
  }

  private _renderActionDrawers(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
    airflowTargetCount: number,
  ): TemplateResult | typeof nothing {
    if (!this._confirmAllOff && !this._customOpen) return nothing;
    const cap = resolveHouseAirflowCap(data);
    const clampedCustom = Math.min(cap, Math.max(1, Math.round(this._customValue)));
    const confirmText =
      airflowTargetCount < data.configured_unit_count
        ? house.confirm_all_off_partial
            .replaceAll("{count}", String(airflowTargetCount))
            .replaceAll("{total}", String(data.configured_unit_count))
        : house.confirm_all_off.replaceAll("{count}", String(airflowTargetCount));

    return html`
      ${
        this._confirmAllOff
          ? html`
              <div
                id="mv-house-confirm-bar"
                class="mv-confirm-bar is-warn"
                role="region"
                aria-label=${house.confirm_all_off_label}
              >
                <span>${confirmText}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-confirm-cancel"
                    @click=${() => {
                      this._confirmAllOff = false;
                      this._focusElement(".mv-preset-off");
                    }}
                  >
                    ${common.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger"
                    ?disabled=${controlsDisabled}
                    @click=${() =>
                      void this._applyHouseAirflow(
                        data,
                        0,
                        {
                          full: house.toast_house_off,
                          partial: house.toast_house_off_partial,
                        },
                        { closeCustomOnStart: true },
                      )}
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
              <div
                id="mv-house-custom-panel"
                class="mv-custom-panel"
                role="region"
                aria-label=${house.custom_panel_label}
              >
                <mv-airflow-slider
                  .value=${live(clampedCustom)}
                  .min=${1}
                  .max=${cap}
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
                      this._focusElement(".mv-preset-custom");
                    }}
                  >
                    ${common.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-tonal"
                    ?disabled=${controlsDisabled}
                    @click=${() =>
                      void this._applyHouseAirflow(
                        data,
                        clampedCustom,
                        {
                          full: house.toast_house_sent,
                          partial: house.toast_house_sent_partial,
                        },
                        { closeCustomOnSuccess: true },
                      )}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>
                      ${house.custom_apply.replaceAll("{value}", String(clampedCustom))}
                    </span>
                  </button>
                </div>
              </div>
            `
          : nothing
      }
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const house = resolveCardLabels(HOUSE_CARD_I18N, lang);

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
          ${renderCardSkeleton([20, 54, 34], common.loading)}
        </ha-card>
      `;
    }

    if (!data.found || data.configured_unit_count === 0) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(common.no_units, "mdi:air-filter")}
        </ha-card>
      `;
    }

    const tone = computeHouseCardTone(data);
    const airflowTarget = resolveHouseAirflowTarget(data);
    const controlsDisabled =
      this._busy || data.gateway_connected === false || airflowTarget === null;

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(data, lang, house, common)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${this._renderAlerts(data.alerts, house, common)}
          ${this._renderCrossVentBanner(data, house, common, controlsDisabled)}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${this._renderKpis(data, lang, house, common)}
              ${this._renderActions(data, house, common, controlsDisabled)}
            </div>

            <div
              class="mv-house-error-live ${this._actionError ? "" : "is-empty"}"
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

            ${this._renderActionDrawers(
              data,
              house,
              common,
              controlsDisabled,
              airflowTarget?.targetCount ?? data.available_unit_count,
            )}
          </div>

          ${this._renderThermalChips(data, lang, common)}
        </div>
      </ha-card>
    `;
  }
}
