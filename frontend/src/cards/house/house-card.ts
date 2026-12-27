/**
 * `custom:meltem-house-control-card` — Whole-house Meltem ventilation cockpit.
 *
 * Displays house-wide supply/extract/balance totals with a bidirectional
 * balance gauge, optional thermal recovery/loss chips (strictly opt-in),
 * active cross-ventilation banner, collapsible house alerts, write-confirmation
 * status, and whole-house presets with inline confirmation for All Off and an
 * expandable custom slider.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import "../../components/airflow_slider.ts";
import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { EscapeController } from "../../controllers/escape.ts";
import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { HOUSE_CARD_I18N } from "../../generated/i18n/house.ts";
import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import {
  formatDashSep,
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
  MV_CROSS_BANNER_STYLES,
  MV_DISCLOSURE_STYLES,
  MV_SEGMENTED_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HomeAssistant } from "../../types.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import {
  computeHouseFlowAnimationDurations,
  computeImbalanceStrokeWidths,
  formatCrossVentSideBreakdown,
} from "../house_flow/house-flow-logic.ts";
import { MV_HOUSE_FLOW_STYLES } from "../house_flow/house-flow-styles.ts";
import { nextHouseFlowSvgUid, renderHouseFlowSvg } from "../house_flow/house-flow-svg.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  buildSensorReturnTargets,
  callHaService,
  canNavigateRoom,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  dispatchMoreInfo,
  focusShadowElement,
  navigateToLovelacePath,
  planSensorReturn,
  resolveCardLabels,
  runSequentialUnitWrites,
  type SequentialUnitWriteTarget,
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
  defaultHouseCustomAirflow,
  HOUSE_QUICK_PRESETS,
  type HouseCardConfig,
  type HouseLabels,
  type HouseQuickPresetSpec,
  type HouseToggleState,
  hasIntensiveCapableUnits,
  hasSensorCapableUnits,
  housePresetLabel,
  resolveHouseAirflowCap,
  resolveHouseAirflowTarget,
  sortHouseAlerts,
} from "./house-logic.ts";
import { HOUSE_CARD_STYLES } from "./house-styles.ts";

const _COLLAPSED_ALERT_LIMIT = 2;
const _TEMPLATE_PARAM_RE = /\{([^{}]+)\}/g;

function _isFiniteNumber(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

function _interpolate(template: string, params: Readonly<Record<string, string | number>>): string {
  return template.replace(_TEMPLATE_PARAM_RE, (match, key: string) =>
    Object.hasOwn(params, key) ? String(params[key]) : match,
  );
}

function _formatTargetToast(
  fullTemplate: string,
  partialTemplate: string,
  targetCount: number,
  totalCount: number,
  params: Readonly<Record<string, string | number>> = {},
): string {
  const safeTotal = Math.max(0, Math.round(totalCount));
  const template = targetCount < safeTotal ? partialTemplate : fullTemplate;
  return _interpolate(template, {
    ...params,
    count: targetCount,
    total: safeTotal,
  });
}

function _clampCustomAirflow(value: number, cap: number): number {
  return Math.min(cap, Math.max(1, Math.round(value)));
}

function _toggleAttrs(state: HouseToggleState): { readonly pressed: string; readonly cls: string } {
  if (state === "all") return { pressed: "true", cls: "is-active" };
  if (state === "partial") return { pressed: "mixed", cls: "is-partial" };
  return { pressed: "false", cls: "" };
}

export class MeltemHouseControlCard extends MeltemWidgetCard<
  HouseCardConfig,
  HouseOverviewPayload
> {
  protected static override _meta = cardMeta("meltem-house-control-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_SEGMENTED_STYLES,
    MV_CONFIRM_BAR_STYLES,
    MV_DISCLOSURE_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
    MV_CROSS_BANNER_STYLES,
    MV_HOUSE_FLOW_STYLES,
    HOUSE_CARD_STYLES,
  ];

  static override properties = {
    _alertsExpanded: { state: true },
    _confirmAllOff: { state: true },
    _customOpen: { state: true },
    _customValue: { state: true },
    _customPreview: { state: true },
    _busy: { state: true },
    _busyTargetCount: { state: true },
    _actionError: { state: true },
  };

  declare private _alertsExpanded: boolean;
  declare private _confirmAllOff: boolean;
  declare private _customOpen: boolean;
  declare private _customValue: number;
  declare private _customPreview: number | null;
  declare private _busy: boolean;
  declare private _busyTargetCount: number;
  declare private _actionError: string | null;

  private _actionGen = 0;
  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _escape: EscapeController;

  constructor() {
    super({
      subscribeType: "meltem_ventilation/subscribe_house_overview",
      fallbackType: "meltem_ventilation/house_overview",
      initialConfig: {},
    });
    this._svgUid = nextHouseFlowSvgUid();
    this._animVis = new AnimationVisibilityController(this);
    this._alertsExpanded = false;
    this._confirmAllOff = false;
    this._customOpen = false;
    this._customValue = DEFAULT_BALANCED_RETURN_AIRFLOW;
    this._customPreview = null;
    this._busy = false;
    this._busyTargetCount = 0;
    this._actionError = null;
    this._escape = new EscapeController(this);
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): HouseCardConfig {
    const rawCvPath = cleanConfigString(raw.cross_ventilation_path);
    return {
      type: cleanConfigString(raw.type),
      show_header: cleanOptionalBoolean(raw.show_header),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      compact_alerts: cleanOptionalBoolean(raw.compact_alerts),
      cross_ventilation_path: canNavigateRoom(rawCvPath, true) ? rawCvPath : undefined,
      language: cleanConfigString(raw.language),
    };
  }

  protected override _onHassChanged(
    _prevHass: HomeAssistant | null | undefined,
    nextHass: HomeAssistant | null | undefined,
  ): void {
    if (!nextHass) {
      this._closeDrawers();
    }
  }

  override disconnectedCallback(): void {
    super.disconnectedCallback();
    this._actionGen += 1;
    this._busy = false;
    this._busyTargetCount = 0;
    this._closeDrawers();
    this._escape.stop();
  }

  protected override updated(): void {
    const data = this._widget.data;
    const hasBody = Boolean(data?.found && data.configured_unit_count > 0);
    this._escape.sync(
      this.isConnected && hasBody && (this._confirmAllOff || this._customOpen),
      this._onActionsKeyDown,
    );
  }

  protected override _onPayload(payload: HouseOverviewPayload): void {
    if (
      !payload.found ||
      !(payload.configured_unit_count > 0) ||
      payload.gateway_connected === false ||
      resolveHouseAirflowTarget(payload) === null
    ) {
      this._closeDrawers();
    }
    if (payload.alerts.length <= _COLLAPSED_ALERT_LIMIT) {
      this._alertsExpanded = false;
    }
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const ids: Array<string | null | undefined> = [
      ...Object.values(data.gateway_entities),
      data.outdoor_temperature_entity_id,
    ];
    for (const unit of data.units) {
      ids.push(unit.preset_mode_entity_id, unit.operation_mode_entity_id, unit.intensive_entity_id);
    }
    for (const alert of data.alerts) {
      ids.push(alert.entity_id);
    }
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  private _readyHass(data: HouseOverviewPayload): HomeAssistant | null {
    const hass = this._widget.hass;
    if (!hass || this._busy || data.gateway_connected === false) return null;
    return hass;
  }

  private _closeDrawers(): void {
    this._confirmAllOff = false;
    this._customOpen = false;
    this._customPreview = null;
  }

  private _shouldRestoreDrawerFocus(): boolean {
    const active = this.shadowRoot?.activeElement ?? null;
    return active === null || active.closest(".mv-confirm-bar, .mv-custom-panel") !== null;
  }

  private _cancelConfirmAllOff(): void {
    if (this._busy) return;
    this._confirmAllOff = false;
    focusShadowElement(this, ".mv-preset-off");
  }

  private _cancelCustomPanel(): void {
    if (this._busy) return;
    this._customOpen = false;
    this._customPreview = null;
    focusShadowElement(this, ".mv-preset-custom");
  }

  private _dismissActionError(): void {
    this._actionError = null;
    focusShadowElement(this, [
      ".mv-house-presets-seg .mv-seg-btn",
      ".mv-preset-btn",
      ".mv-house-cv-link",
      ".mv-card-header button",
      ".mv-house-kpis button",
      ".mv-house-alert-action",
    ]);
  }

  private readonly _onActionsKeyDown = (ev: KeyboardEvent): void => {
    if (
      ev.key !== "Escape" ||
      ev.defaultPrevented ||
      ev.isComposing ||
      ev.repeat ||
      ev.altKey ||
      ev.ctrlKey ||
      ev.metaKey ||
      ev.shiftKey ||
      this._busy
    ) {
      return;
    }
    if (this._confirmAllOff) {
      ev.preventDefault();
      this._cancelConfirmAllOff();
    } else if (this._customOpen) {
      ev.preventDefault();
      this._cancelCustomPanel();
    }
  };

  private readonly _onCustomPreview = (ev: CustomEvent<{ value?: unknown }>): void => {
    const val = ev.detail?.value;
    if (_isFiniteNumber(val)) {
      this._customPreview = val;
    }
  };

  private readonly _onCustomCommit = (ev: CustomEvent<{ value?: unknown }>): void => {
    const val = ev.detail?.value;
    if (_isFiniteNumber(val)) {
      this._customValue = val;
      this._customPreview = null;
    }
  };

  private readonly _onCustomCancel = (): void => {
    this._customPreview = null;
  };

  private _notifySensorAlreadyActive(common: CommonLabels): void {
    this._actionError = null;
    this._closeDrawers();
    showToast(common.toast_sensor_already_active, { host: this, kind: "info" });
  }

  private async _runUnitWriteBatch(
    targets: readonly SequentialUnitWriteTarget[],
    buildSuccessToast: () => string,
  ): Promise<void> {
    const gen = ++this._actionGen;
    this._busy = true;
    this._busyTargetCount = targets.length;
    this._actionError = null;
    this._closeDrawers();
    try {
      const result = await runSequentialUnitWrites(
        targets,
        this._lang(),
        () => gen === this._actionGen && this.isConnected,
      );
      if (result.aborted) return;
      if (!result.ok) {
        const msg = result.errorMessage ?? "";
        this._actionError = msg;
        showToast(msg, { host: this, kind: "error" });
        if (result.updated.length > 0 && !this._widget.isSubscribed) {
          void this._widget.refresh();
        }
        return;
      }
      showToast(buildSuccessToast(), { host: this, kind: "info" });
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

  private async _applyHouseAirflow(
    data: HouseOverviewPayload,
    airflow: number,
    toastTemplates: { readonly full: string; readonly partial: string },
    options: {
      readonly closeCustomOnStart?: boolean;
      readonly closeCustomOnSuccess?: boolean;
      readonly restoreFocusSelector?: string;
    } = {},
  ): Promise<boolean> {
    const hass = this._readyHass(data);
    const resolved = hass ? resolveHouseAirflowTarget(data) : null;
    if (!hass || !resolved) return false;
    const cap = resolveHouseAirflowCap(data);
    const clamped = Math.min(cap, Math.max(0, Math.round(airflow)));
    const gen = ++this._actionGen;
    const closedConfirm = this._confirmAllOff;
    let closedCustom = false;
    this._busy = true;
    this._busyTargetCount = resolved.targetCount;
    this._actionError = null;
    this._confirmAllOff = false;
    if (options.closeCustomOnStart && this._customOpen) {
      this._customOpen = false;
      this._customPreview = null;
      closedCustom = true;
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
      if (gen !== this._actionGen || !this.isConnected) return false;
      if (options.closeCustomOnSuccess && this._customOpen) {
        this._customOpen = false;
        this._customPreview = null;
        closedCustom = true;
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
      if (gen !== this._actionGen || !this.isConnected) return false;
      const msg = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = msg;
      showToast(msg, { host: this, kind: "error" });
      return false;
    } finally {
      if (gen === this._actionGen) {
        this._busy = false;
        this._busyTargetCount = 0;
        if (
          options.restoreFocusSelector &&
          (closedConfirm || closedCustom) &&
          this._shouldRestoreDrawerFocus()
        ) {
          focusShadowElement(this, options.restoreFocusSelector);
        }
      }
    }
  }

  private async _applyHousePreset(
    data: HouseOverviewPayload,
    preset: HouseQuickPresetSpec,
    presetLabel: string,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    const targets = hass ? collectPresetModeTargets(data) : [];
    if (!hass || targets.length === 0) return;
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: preset.option,
          }),
      })),
      () =>
        _formatTargetToast(
          house.toast_house_preset_sent,
          house.toast_house_preset_sent_partial,
          targets.length,
          data.configured_unit_count,
          { preset: presetLabel },
        ),
    );
  }

  private async _applyHouseSensorMode(
    data: HouseOverviewPayload,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass || computeHouseSensorState(data).onlineCapableCount === 0) return;
    const targets = collectSensorModeTargets(data);
    if (targets.length === 0) {
      this._notifySensorAlreadyActive(common);
      return;
    }
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "select", "select_option", {
            entity_id: target.entityId,
            option: target.option,
          }),
      })),
      () =>
        _formatTargetToast(
          common.toast_sensor_sent,
          common.toast_sensor_sent_partial,
          targets.length,
          data.configured_unit_count,
        ),
    );
  }

  private async _returnCrossVentToSensor(
    data: HouseOverviewPayload,
    returnFlow: number,
    house: HouseLabels,
    common: CommonLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    if (!hass || computeHouseSensorState(data).onlineCapableCount === 0) return;
    const plan = planSensorReturn(data.units, returnFlow);
    const { sensorTargets, plainBalancedTargets } = plan;
    if (sensorTargets.length + plainBalancedTargets.length === 0) {
      this._notifySensorAlreadyActive(common);
      return;
    }
    const batchTargets = buildSensorReturnTargets(hass, plan);
    await this._runUnitWriteBatch(batchTargets, () => {
      if (sensorTargets.length > 0 && plainBalancedTargets.length > 0) {
        return _interpolate(common.toast_sensor_mixed, {
          sensor_count: sensorTargets.length,
          plain_count: plainBalancedTargets.length,
          value: returnFlow,
        });
      }
      if (sensorTargets.length > 0) {
        return _formatTargetToast(
          common.toast_sensor_sent,
          common.toast_sensor_sent_partial,
          sensorTargets.length,
          data.configured_unit_count,
        );
      }
      return _formatTargetToast(
        house.toast_balanced_restored,
        house.toast_balanced_restored_partial,
        plainBalancedTargets.length,
        data.configured_unit_count,
        { value: returnFlow },
      );
    });
  }

  private async _toggleHouseIntensive(
    data: HouseOverviewPayload,
    turnOff: boolean,
    house: HouseLabels,
  ): Promise<void> {
    const hass = this._readyHass(data);
    const targets = hass ? collectIntensiveTargets(data, !turnOff) : [];
    if (!hass || targets.length === 0) return;
    await this._runUnitWriteBatch(
      targets.map((target) => ({
        unitName: target.unitName,
        run: () =>
          callHaService(hass, "switch", turnOff ? "turn_off" : "turn_on", {
            entity_id: target.entityId,
          }),
      })),
      () =>
        _formatTargetToast(
          turnOff ? house.toast_house_intensive_off : house.toast_house_intensive_on,
          turnOff
            ? house.toast_house_intensive_off_partial
            : house.toast_house_intensive_on_partial,
          targets.length,
          data.configured_unit_count,
        ),
    );
  }

  private _toggleCustomSlider(data: HouseOverviewPayload): void {
    if (this._busy) return;
    this._confirmAllOff = false;
    this._customPreview = null;
    if (!this._customOpen) {
      this._customValue = defaultHouseCustomAirflow(data);
    }
    this._customOpen = !this._customOpen;
  }

  private _toggleConfirmAllOff(): void {
    if (this._busy) return;
    const next = !this._confirmAllOff;
    this._confirmAllOff = next;
    this._customOpen = false;
    this._customPreview = null;
    if (next) {
      focusShadowElement(this, ".mv-confirm-cancel");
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
    const outdoorTemp = data.outdoor_air_temperature;
    const outdoorEntity = data.outdoor_temperature_entity_id;
    const outdoorLabel = _isFiniteNumber(outdoorTemp)
      ? _interpolate(common.outdoor_temp_chip, {
          temp: formatTemperature(
            outdoorTemp,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, outdoorEntity),
          ),
        })
      : null;

    return renderCardHeader({
      icon:
        data.gateway_connected === false ? "mdi:lan-disconnect" : "mdi:home-thermometer-outline",
      title: house.title,
      trailing: html`
        <span class="mv-house-header-end">
          ${
            outdoorLabel !== null
              ? renderEntityChip(this, {
                  icon: "mdi:thermometer",
                  label: outdoorLabel,
                  entityId: outdoorEntity,
                })
              : nothing
          }
          ${
            filterSoon !== null
              ? renderEntityChip(this, {
                  icon: "mdi:air-filter",
                  label: filterSoon.label,
                  tone: "warn",
                  title: filterSoon.tooltip,
                  onClick: canNavigateRoom(filterSoon.navigationPath, allowRoomNav)
                    ? () => navigateToLovelacePath(filterSoon.navigationPath, { host: this })
                    : undefined,
                })
              : nothing
          }
          ${renderEntityChip(this, {
            icon: statusPill.icon,
            label: statusPill.label,
            tone: statusPill.tone,
            entityId: data.gateway_entities.gateway_connectivity,
          })}
        </span>
      `,
    });
  }

  private _renderAlerts(
    alerts: readonly AlertItemPayload[],
    house: HouseLabels,
    common: CommonLabels,
    lang: string,
  ): TemplateResult {
    const allowRoomNav = this._config.room_navigation_enabled === true;
    const compactAlerts = this._config.compact_alerts === true;
    const sorted = alerts.length > 0 ? sortHouseAlerts(alerts) : [];

    if (compactAlerts && sorted.length > 0 && !this._alertsExpanded) {
      const top = sorted[0];
      const topSeverity =
        top.severity === "error" || top.severity === "warning" ? top.severity : "info";
      const topIcon =
        topSeverity === "error"
          ? "mdi:alert-circle-outline"
          : topSeverity === "warning"
            ? "mdi:alert-outline"
            : "mdi:information-outline";
      const summaryText = _interpolate(
        sorted.length === 1 ? house.alerts_summary_one : house.alerts_summary_many,
        { count: sorted.length, first: top.title },
      );
      return html`
        <div class="mv-alert-stack" role="status" aria-live="polite">
          <button
            type="button"
            class="mv-alert-row sev-${topSeverity} mv-house-alerts-summary"
            aria-expanded="false"
            @click=${() => {
              this._alertsExpanded = true;
            }}
          >
            <ha-icon class="mv-alert-row-icon" icon=${topIcon} aria-hidden="true"></ha-icon>
            <span class="mv-house-alerts-summary-text">${summaryText}</span>
            <ha-icon
              class="mv-house-alerts-summary-chevron"
              icon="mdi:chevron-down"
              aria-hidden="true"
            ></ha-icon>
          </button>
        </div>
      `;
    }

    const visible = this._alertsExpanded ? sorted : sorted.slice(0, _COLLAPSED_ALERT_LIMIT);
    const hiddenCount = sorted.length - visible.length;
    const showCollapseToggle =
      sorted.length > _COLLAPSED_ALERT_LIMIT ||
      (compactAlerts && sorted.length > 0 && this._alertsExpanded);

    return html`
      <div
        class="mv-alert-stack ${sorted.length === 0 ? "is-empty" : ""}"
        role="status"
        aria-live="polite"
      >
        ${visible.map((alert) => {
          const actionLabel = `${common.open_details}${formatDashSep(lang)}${alert.title}`;
          const navPath = canNavigateRoom(alert.navigation_path, allowRoomNav)
            ? alert.navigation_path
            : null;
          const entityId = alert.entity_id?.trim() || "";
          const action = navPath
            ? html`
                <button
                  type="button"
                  class="mv-icon-btn mv-house-alert-action"
                  aria-label=${actionLabel}
                  @click=${() => navigateToLovelacePath(navPath, { host: this })}
                >
                  <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
                </button>
              `
            : entityId
              ? html`
                  <button
                    type="button"
                    class="mv-icon-btn mv-house-alert-action"
                    aria-label=${actionLabel}
                    @click=${() => dispatchMoreInfo(this, entityId)}
                  >
                    <ha-icon icon="mdi:open-in-new" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing;
          return renderAlertRow({
            severity: alert.severity,
            title: alert.title,
            detail: alert.detail,
            action,
          });
        })}
        ${
          showCollapseToggle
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
                      : _interpolate(house.alerts_more, { count: hiddenCount })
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
    baseDisabled: boolean,
  ): TemplateResult | typeof nothing {
    const cv = data.active_cross_ventilation;
    if (!cv.active) return nothing;
    const flowLine = _interpolate(common.cross_vent_flow, {
      supply_units: cv.supply_units.join(", "),
      supply_flow: cv.supply_flow,
      extract_units: cv.extract_units.join(", "),
      extract_flow: cv.extract_flow,
    });
    const cap = resolveHouseAirflowCap(data);
    const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
    const cvPath = this._config.cross_ventilation_path;
    const showSensor = hasSensorCapableUnits(data);
    const sensorState = computeHouseSensorState(data);
    const promoteSensor = showSensor && sensorState.allUnitsCapable;
    const sensorBannerDisabled = baseDisabled || sensorState.onlineCapableCount === 0;

    const balancedBtn = html`
      <button
        type="button"
        class=${promoteSensor ? "mv-btn-secondary" : "mv-btn-tonal"}
        data-action="return-balanced"
        ?disabled=${controlsDisabled}
        aria-busy=${this._busy ? "true" : nothing}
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
        <span>${_interpolate(house.cross_vent_return, { value: returnFlow })}</span>
      </button>
    `;

    const sensorBtn = showSensor
      ? html`
          <button
            type="button"
            class=${promoteSensor ? "mv-btn-tonal" : "mv-btn-secondary"}
            data-action="return-sensor"
            ?disabled=${sensorBannerDisabled}
            aria-busy=${this._busy ? "true" : nothing}
            @click=${() => void this._returnCrossVentToSensor(data, returnFlow, house, common)}
          >
            <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
            <span>${common.sensor_control}</span>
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
                    @click=${() => navigateToLovelacePath(cvPath, { host: this })}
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

  private _renderFlowStreamCell(opts: {
    stream: "supply" | "extract";
    icon: string;
    label: string;
    flow: number | null;
    totalsComplete: boolean;
    pct: number | null;
    fillPct: number;
    maxTotalAirflow: number;
    sideBreakdown: string | null;
    entityId: string | undefined;
    lang: string;
    house: HouseLabels;
    common: CommonLabels;
  }): TemplateResult {
    const knownFlow = opts.totalsComplete && _isFiniteNumber(opts.flow) ? opts.flow : null;
    const pctText = opts.pct !== null ? formatPercent(opts.pct, 0, opts.lang) : null;
    const capTip =
      pctText !== null && opts.maxTotalAirflow > 0
        ? _interpolate(opts.house.capacity_tooltip, {
            pct: pctText,
            max: opts.maxTotalAirflow,
          })
        : null;
    const content = html`
      <span class="mv-flow-head is-${opts.stream}">
        <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
        <span class="mv-flow-label">${opts.label}</span>
      </span>
      <span class="mv-flow-val-row">
        <span class="mv-flow-num-group">
          ${
            knownFlow !== null
              ? html`
                  <span class="mv-flow-num">${Math.round(knownFlow)}</span>
                  <span class="mv-flow-unit">${opts.common.m3h_unit}</span>
                `
              : html`
                  <span class="mv-flow-num is-muted" aria-hidden="true">—</span>
                  <span class="mv-sr-only">${opts.common.unavailable}</span>
                `
          }
        </span>
      </span>
      <span class="mv-flow-meta-wrap">
        ${
          opts.sideBreakdown !== null
            ? html`
                <span class="mv-flow-meta" title=${opts.sideBreakdown}>${opts.sideBreakdown}</span>
                ${capTip !== null ? html`<span class="mv-sr-only">${capTip}</span>` : nothing}
              `
            : capTip !== null
              ? html`
                  <span class="mv-flow-meta" aria-hidden="true">${pctText}</span>
                  <span class="mv-sr-only">${capTip}</span>
                `
              : nothing
        }
        <span class="mv-flow-track" aria-hidden="true">
          <span
            class="mv-flow-fill is-${opts.stream}"
            style=${`width: ${opts.fillPct}%;`}
          ></span>
        </span>
      </span>
    `;
    const entityId = opts.entityId?.trim() || "";
    const cellClass = `mv-flow-cell is-${opts.stream}`;
    if (entityId) {
      return html`
        <button
          type="button"
          class=${cellClass}
          title=${capTip ?? nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${content}
        </button>
      `;
    }
    return html`<div class=${cellClass} title=${capTip ?? nothing}>${content}</div>`;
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
    const balanceEntityId = gw.gateway_airflow_delta?.trim() || "";
    const isCrossVent = data.active_cross_ventilation.active;
    const isCrossVentUnbalanced = isCrossVent && gauge.known && gauge.direction !== "balanced";
    const canAnimate =
      data.gateway_connected !== false && data.totals_complete && data.available_unit_count > 0;
    const houseMax =
      capacity.maxTotalAirflow > 0
        ? capacity.maxTotalAirflow
        : resolveHouseAirflowCap(data) * Math.max(1, data.configured_unit_count);
    const { supplyDur, extractDur, interiorDur } = computeHouseFlowAnimationDurations({
      supplyFlow: data.total_supply_air_flow,
      extractFlow: data.total_extract_air_flow,
      supplyMax: houseMax,
      extractMax: houseMax,
      active: canAnimate,
    });
    const { supplyWidth, extractWidth } = computeImbalanceStrokeWidths(
      data.total_supply_air_flow,
      data.total_extract_air_flow,
      isCrossVentUnbalanced,
    );
    const houseSvg = renderHouseFlowSvg({
      uid: this._svgUid,
      variant: "overview",
      crossVent: isCrossVent,
      unbalanced: isCrossVentUnbalanced,
      supplyDur,
      extractDur,
      interiorDur,
      supplyWidth,
      extractWidth,
      paused: this._animVis.paused,
    });
    const supplyBreakdown =
      isCrossVent && data.totals_complete
        ? formatCrossVentSideBreakdown(
            data.units,
            "supply",
            data.active_cross_ventilation.supply_units,
            lang,
          )
        : null;
    const extractBreakdown =
      isCrossVent && data.totals_complete
        ? formatCrossVentSideBreakdown(
            data.units,
            "extract",
            data.active_cross_ventilation.extract_units,
            lang,
          )
        : null;

    const renderBalanceCell = (): TemplateResult => {
      if (!gauge.known) {
        const incompleteTip = _interpolate(house.totals_incomplete_tooltip, {
          units: data.unknown_units.join(", "),
        });
        return html`
          <div class="mv-flow-cell mv-balance-cell mv-hf-center">
            <span class="mv-hf-stage">
              ${houseSvg}
              <span class="mv-hf-overlay">
                <span class="mv-sr-only">${house.total_balance}</span>
                <span class="mv-hf-val is-muted" aria-hidden="true">—</span>
              </span>
            </span>
            <span class="mv-incomplete-wrap">
              ${renderEntityChip(this, {
                label: house.totals_incomplete,
                tone: "warn",
                compact: true,
                entityId: balanceEntityId || undefined,
              })}
              ${
                data.unknown_units.length > 0
                  ? html`<mv-tooltip .text=${incompleteTip} .label=${house.totals_incomplete}></mv-tooltip>`
                  : nothing
              }
            </span>
          </div>
        `;
      }
      const balanceContent = html`
        <span class="mv-hf-stage">
          ${houseSvg}
          <span class="mv-hf-overlay">
            <span class="mv-sr-only">${house.total_balance}</span>
            <span class="mv-hf-val-row">
              <span class="mv-hf-val">${gauge.deltaValue}</span>
              <span class="mv-hf-unit">${common.m3h_unit}</span>
            </span>
            <span class="mv-hf-dir" title=${gauge.directionLabel}>${gauge.directionLabel}</span>
            <span class="mv-balance-track" aria-hidden="true">
              <span class="mv-balance-center"></span>
              <span
                class="mv-balance-fill dir-negative"
                style=${`width: ${gauge.direction === "negative" ? gauge.fillWidthPct : 0}%;`}
              ></span>
              <span
                class="mv-balance-fill dir-positive"
                style=${`width: ${gauge.direction === "positive" ? gauge.fillWidthPct : 0}%;`}
              ></span>
            </span>
          </span>
        </span>
      `;
      if (balanceEntityId) {
        return html`
          <button
            type="button"
            class="mv-flow-cell mv-balance-cell mv-hf-center"
            @click=${() => dispatchMoreInfo(this, balanceEntityId)}
          >
            ${balanceContent}
          </button>
        `;
      }
      return html`<div class="mv-flow-cell mv-balance-cell mv-hf-center">${balanceContent}</div>`;
    };

    return html`
      <div class="mv-house-kpis ${isCrossVent ? "is-crossvent" : ""}">
        <div class="mv-house-kpis-grid">
          ${this._renderFlowStreamCell({
            stream: "supply",
            icon: "mdi:arrow-right-circle-outline",
            label: house.total_supply,
            flow: data.total_supply_air_flow,
            totalsComplete: data.totals_complete,
            pct: capacity.supplyPct,
            fillPct: capacity.supplyFillPct,
            maxTotalAirflow: capacity.maxTotalAirflow,
            sideBreakdown: supplyBreakdown,
            entityId: gw.gateway_supply_air_flow,
            lang,
            house,
            common,
          })}
          ${renderBalanceCell()}
          ${this._renderFlowStreamCell({
            stream: "extract",
            icon: "mdi:arrow-left-circle-outline",
            label: house.total_extract,
            flow: data.total_extract_air_flow,
            totalsComplete: data.totals_complete,
            pct: capacity.extractPct,
            fillPct: capacity.extractFillPct,
            maxTotalAirflow: capacity.maxTotalAirflow,
            sideBreakdown: extractBreakdown,
            entityId: gw.gateway_extract_air_flow,
            lang,
            house,
            common,
          })}
        </div>
      </div>
    `;
  }

  private _renderThermalChips(
    data: HouseOverviewPayload,
    lang: string,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
    const gw = data.gateway_entities;
    const specs: Array<{
      readonly value: number | null;
      readonly decimals: number;
      readonly unit: string;
      readonly icon: string;
      readonly label: string;
      readonly entityId: string | undefined;
      readonly tone: "ok" | "warn";
    }> = [
      {
        value: data.heat_recovery_power_w,
        decimals: 0,
        unit: "W",
        icon: "mdi:fire-circle",
        label: common.heat_recovery,
        entityId: gw.gateway_heat_recovery_power,
        tone: "ok",
      },
      {
        value: data.heat_recovery_energy_kwh,
        decimals: 1,
        unit: "kWh",
        icon: "mdi:lightning-bolt-outline",
        label: common.heat_recovery,
        entityId: gw.gateway_heat_recovery_energy,
        tone: "ok",
      },
      {
        value: data.heat_loss_power_w,
        decimals: 0,
        unit: "W",
        icon: "mdi:thermometer-minus",
        label: common.heat_loss,
        entityId: gw.gateway_heat_loss_power,
        tone: "warn",
      },
      {
        value: data.heat_loss_energy_kwh,
        decimals: 1,
        unit: "kWh",
        icon: "mdi:chart-line-variant",
        label: common.heat_loss,
        entityId: gw.gateway_heat_loss_energy,
        tone: "warn",
      },
    ];
    const chips = specs
      .filter((s): s is typeof s & { readonly value: number } => _isFiniteNumber(s.value))
      .map((s) =>
        renderEntityChip(this, {
          icon: s.icon,
          label: `${s.label}: ${formatDecimal(s.value, s.decimals, lang)}\u00a0${s.unit}`,
          entityId: s.entityId,
          tone: s.tone,
        }),
      );
    if (!chips.length) return nothing;
    return html`<div class="mv-thermal-row">${chips}</div>`;
  }

  private _renderActions(
    data: HouseOverviewPayload,
    house: HouseLabels,
    common: CommonLabels,
    controlsDisabled: boolean,
    baseDisabled: boolean,
  ): TemplateResult {
    const activePreset = computeActiveHousePreset(data);
    const presetTargets = collectPresetModeTargets(data);
    const showSensor = hasSensorCapableUnits(data);
    const sensorState = computeHouseSensorState(data);
    const showIntensive = hasIntensiveCapableUnits(data);
    const intensiveState = computeHouseIntensiveState(data);
    const intensiveTargets = collectIntensiveTargets(data, !intensiveState.allOnlineActive);
    const presetsDisabled = baseDisabled || presetTargets.length === 0;
    const sensorDisabled = baseDisabled || sensorState.onlineCapableCount === 0;
    const intensiveDisabled = baseDisabled || intensiveTargets.length === 0;
    const cvPath = this._config.cross_ventilation_path;
    const writeStatus = computeHouseWriteStatus(data, house);

    const hintParts: string[] = [house.preset_all_hint];
    if (showSensor) {
      hintParts.push(house.preset_sensor_tooltip);
      if (sensorState.state === "partial") {
        hintParts.push(
          _interpolate(house.preset_sensor_partial_hint, {
            active: sensorState.activeCount,
            total: sensorState.onlineCapableCount,
          }),
        );
      }
    }
    if (showIntensive) {
      hintParts.push(house.preset_intensive_tooltip);
      if (intensiveState.state === "partial") {
        hintParts.push(
          _interpolate(house.preset_intensive_partial_hint, {
            active: intensiveState.activeCount,
            total: intensiveState.onlineCapableCount,
          }),
        );
      }
    }
    const actionsHint = hintParts.join(" ");

    const sensorAttrs = _toggleAttrs(sensorState.state);
    const intensiveAttrs = _toggleAttrs(intensiveState.state);
    const pulseCls = this._animVis.paused ? "mv-pending-pulse is-paused" : "mv-pending-pulse";

    return html`
      <div class="mv-actions-block">
        <div class="mv-actions-head">
          <div class="mv-actions-head-left">
            <span>${house.quick_actions}</span>
            <mv-tooltip .text=${actionsHint} .label=${house.quick_actions}></mv-tooltip>
            <span class="mv-house-status-live" role="status" aria-live="polite">
              ${
                this._busy
                  ? renderEntityChip(this, {
                      icon: "mdi:progress-clock",
                      label: html`<span class="mv-chip-truncate"
                        >${_interpolate(
                          this._busyTargetCount === 1 ? house.applying_one : house.applying,
                          { count: this._busyTargetCount },
                        )}</span
                      >`,
                      tone: "info",
                      compact: true,
                      extraClass: pulseCls,
                    })
                  : writeStatus
                    ? html`
                        ${renderEntityChip(this, {
                          icon: writeStatus.icon,
                          label: html`<span class="mv-chip-truncate">${writeStatus.label}</span>`,
                          tone: writeStatus.tone,
                          compact: true,
                          extraClass: writeStatus.kind === "pending" ? pulseCls : undefined,
                        })}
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
                    @click=${() => navigateToLovelacePath(cvPath, { host: this })}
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

        <div class="mv-presets-row" aria-busy=${this._busy ? "true" : nothing}>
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
                    class="mv-btn-secondary mv-preset-btn mv-preset-sensor ${sensorAttrs.cls}"
                    aria-pressed=${sensorAttrs.pressed}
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
                    class="mv-btn-secondary mv-preset-btn mv-preset-intensive ${intensiveAttrs.cls}"
                    aria-pressed=${intensiveAttrs.pressed}
                    ?disabled=${intensiveDisabled}
                    @click=${() =>
                      void this._toggleHouseIntensive(data, intensiveState.allOnlineActive, house)}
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
              class="mv-disclosure-chevron ${this._customOpen ? "is-open" : ""}"
              icon="mdi:chevron-down"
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
    const clampedCommitted = _clampCustomAirflow(this._customValue, cap);
    const clampedDisplay = _clampCustomAirflow(this._customPreview ?? this._customValue, cap);
    const confirmText =
      airflowTargetCount < data.configured_unit_count
        ? _interpolate(house.confirm_all_off_partial, {
            count: airflowTargetCount,
            total: data.configured_unit_count,
          })
        : _interpolate(house.confirm_all_off, { count: airflowTargetCount });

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
                    @click=${() => this._cancelConfirmAllOff()}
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
                        { closeCustomOnStart: true, restoreFocusSelector: ".mv-preset-off" },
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
                  .value=${live(clampedCommitted)}
                  .min=${1}
                  .max=${cap}
                  .tone=${"balanced"}
                  .disabled=${controlsDisabled}
                  .label=${house.preset_custom}
                  .unitLabel=${common.m3h_unit}
                  @airflow-preview=${this._onCustomPreview}
                  @airflow-commit=${this._onCustomCommit}
                  @airflow-cancel=${this._onCustomCancel}
                ></mv-airflow-slider>
                <div class="mv-custom-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary"
                    ?disabled=${this._busy}
                    @click=${() => this._cancelCustomPanel()}
                  >
                    ${common.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-tonal"
                    ?disabled=${controlsDisabled}
                    aria-busy=${this._busy ? "true" : nothing}
                    @click=${() =>
                      void this._applyHouseAirflow(
                        data,
                        clampedDisplay,
                        {
                          full: house.toast_house_sent,
                          partial: house.toast_house_sent_partial,
                        },
                        {
                          closeCustomOnSuccess: true,
                          restoreFocusSelector: ".mv-preset-custom",
                        },
                      )}
                  >
                    <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                    <span>
                      ${_interpolate(house.custom_apply, { value: clampedDisplay })}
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
    const data = this._widget.data;
    const chrome = renderCardChromeState({
      loading: !data,
      hasData: Boolean(data),
      error: this._widget.error,
      errorFirst: true,
      lang,
      skeletonHeights: [20, 54, 34],
      onRetry: this._widget.retry,
      emptyMessage:
        data && (!data.found || !(data.configured_unit_count > 0)) ? common.no_units : null,
      emptyIcon: "mdi:air-filter",
    });
    if (chrome) return chrome;
    const resolvedData = data as HouseOverviewPayload;

    const tone = computeHouseCardTone(resolvedData);
    const airflowTarget = resolveHouseAirflowTarget(resolvedData);
    const baseDisabled =
      this._busy ||
      !this._widget.hass ||
      resolvedData.gateway_connected === false ||
      resolvedData.available_unit_count === 0;
    const controlsDisabled = this._busy || !this._widget.hass || airflowTarget === null;

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(resolvedData, lang, house, common)}

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}
          ${this._renderAlerts(resolvedData.alerts, house, common, lang)}
          ${this._renderCrossVentBanner(resolvedData, house, common, controlsDisabled, baseDisabled)}

          <div class="mv-house-body" @keydown=${this._onActionsKeyDown}>
            <div class="mv-house-main">
              ${this._renderKpis(resolvedData, lang, house, common)}
              ${this._renderActions(resolvedData, house, common, controlsDisabled, baseDisabled)}
            </div>

            <div
              class="mv-live-region mv-house-error-live ${this._actionError ? "" : "is-empty"}"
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

            ${this._renderActionDrawers(
              resolvedData,
              house,
              common,
              controlsDisabled,
              airflowTarget?.targetCount ?? resolvedData.available_unit_count,
            )}
          </div>

          ${this._renderThermalChips(resolvedData, lang, common)}
        </div>
      </ha-card>
    `;
  }
}
