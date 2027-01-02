/**
 * `custom:meltem-heat-recovery-card` — "Iso Glass Core" 4-Airstream Heat-Exchanger Card.
 *
 * Visualizes Outdoor → Supply (Teal/Sky) and Extract → Exhaust (Orange/Slate)
 * laminar 3-strand airflows through a frosted-glass regular-hexagon exchanger
 * core with dead-center `y = 42px` / `y = 106px` borderless metric alignment,
 * central HRV efficiency badge with direct `heat_recovery_status` tooltip,
 * ΔT gain/cooling + room comfort delta, dehumidification status tile, opt-in
 * room/chart navigation, and strictly opt-in thermal power/energy KPIs.
 */

import { html, nothing, svg, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { FlowAnimationController } from "../../controllers/flow_animation.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { HRV_CARD_I18N } from "../../generated/i18n/hrv.ts";
import type { RoomOverviewPayload } from "../../generated/ws_types.ts";
import {
  cleanEntityId,
  formatDashSep,
  formatDecimal,
  formatPercent,
  formatTemperature,
  ownGet,
  resolveAirflowUnit,
  resolvePowerUnit,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import { CLIMATE_CHART_SELECT_UNIT_EVENT, WS_COMMANDS } from "../../shared/ws_commands.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_KPI_TILE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  type ConfigResetAction,
  cleanConfigString,
  cleanOptionalBoolean,
  MeltemWidgetCard,
} from "../base_card.ts";
import {
  type IconBadgeTone,
  renderAlertRow,
  renderCardChromeState,
  renderCardHeader,
  renderEntityChip,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta } from "../meta.ts";
import {
  buildEntityWatchKey,
  canNavigateRoom,
  detectDarkTheme,
  dispatchMoreInfo,
  formatDehumTooltip,
  interpolateTemplate,
  navigateToLovelacePath,
  normalizeTargetRef,
  resolveCardLabels,
} from "../shared.ts";
import { nextHrvFlowSvgUid, renderHrvFlowSvg, syncHrvFlowAnimations } from "./hrv-flow-svg.ts";
import {
  buildSchematicAriaLabel,
  type CommonLabels,
  computeDehumidifyDelta,
  computeHrvBadgeTone,
  computeHrvCorePillTone,
  computeHrvFlowMode,
  computeSupplyRoomDelta,
  computeTempGain,
  flowPlaybackRate,
  formatDehumidifyDeltaLabel,
  formatSignedTemp,
  type HrvCardConfig,
  type HrvCorePillTone,
  type HrvFlowMode,
  type HrvFlowModeBadge,
  type HrvLabels,
  hrvContextualTooltip,
  hrvCoreSubLabel,
  hrvExplanationText,
  hrvFlowModeBadge,
  isHrvFlowInitializing,
  schematicAirflows,
} from "./hrv-logic.ts";
import { HRV_CARD_STYLES } from "./hrv-styles.ts";

const _WATCH_ENTITY_KEYS = [
  "connectivity",
  "data_health",
  "outdoor_air_temperature",
  "supply_air_temperature",
  "extract_air_temperature",
  "exhaust_temperature",
  "supply_air_flow",
  "extract_air_flow",
  "supply_level",
  "extract_level",
  "humidity_supply_air",
  "humidity_extract_air",
  "absolute_humidity_supply_air",
  "absolute_humidity_extract_air",
  "dehumidification_possible",
  "frost_protection_active",
  "heat_recovery_efficiency",
  "heat_recovery_power",
  "heat_recovery_energy",
  "heat_loss_power",
  "heat_loss_energy",
] as const;

export class MeltemHeatRecoveryCard extends MeltemWidgetCard<HrvCardConfig, RoomOverviewPayload> {
  protected static override _meta = cardMeta("meltem-heat-recovery-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_KPI_TILE_STYLES,
    HRV_CARD_STYLES,
  ];

  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeRoomOverview,
      fallbackType: WS_COMMANDS.roomOverview,
      initialConfig: {},
    });
    this._svgUid = nextHrvFlowSvgUid();
    this._animVis = new AnimationVisibilityController(this);
    this._flowAnim = new FlowAnimationController(this);
  }

  protected override updated(changed: Map<PropertyKey, unknown>): void {
    super.updated(changed);
    this._syncFlowAnimations();
  }

  private _syncFlowAnimations(): void {
    this._flowAnim.setPaused(this._animVis.paused);
    const data = this._widget.data;
    const root = this.shadowRoot;
    if (!data?.found || !data.supports_hrv || !root) {
      this._flowAnim.prune(new Set());
      return;
    }
    const { supply, extract } = schematicAirflows(data);
    syncHrvFlowAnimations(root, this._flowAnim, {
      supplyRate: flowPlaybackRate(supply, data.max_airflow),
      extractRate: flowPlaybackRate(extract, data.max_airflow),
    });
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): HrvCardConfig {
    return {
      type: cleanConfigString(raw.type),
      unit: normalizeTargetRef(raw.unit),
      entity: normalizeTargetRef(raw.entity),
      language: cleanConfigString(raw.language),
      show_header: cleanOptionalBoolean(raw.show_header),
      show_unit_badge: cleanOptionalBoolean(raw.show_unit_badge),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      chart_sync_enabled: cleanOptionalBoolean(raw.chart_sync_enabled),
    };
  }

  protected override _configResetAction(
    prevConfig: HrvCardConfig,
    nextConfig: HrvCardConfig,
    hadConfig: boolean,
  ): ConfigResetAction {
    if (nextConfig.unit !== prevConfig.unit || nextConfig.entity !== prevConfig.entity) {
      return "clear";
    }
    if (!hadConfig) {
      return "refetch";
    }
    return super._configResetAction(prevConfig, nextConfig, hadConfig);
  }

  protected override _wsParams(): Record<string, unknown> {
    const params = super._wsParams();
    if (this._config.unit) {
      params.unit = this._config.unit;
    }
    if (this._config.entity) {
      params.entity_id = this._config.entity;
    }
    return params;
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found || !data.entities) return "";
    return buildEntityWatchKey(
      this._widget.hass?.states,
      _WATCH_ENTITY_KEYS.map((key) => ownGet(data.entities, key)),
    );
  }

  protected override _hassReactivitySignature(hass: HomeAssistant | null | undefined): string {
    const data = this._widget.data;
    if (!hass || !data?.found) return "";
    const entities = data.entities ?? {};
    return [
      this._resolveTempUnit(entities),
      resolveAirflowUnit(hass, cleanEntityId(entities.supply_air_flow)),
      resolvePowerUnit(hass, cleanEntityId(entities.heat_recovery_power)),
      resolvePowerUnit(hass, cleanEntityId(entities.heat_loss_power)),
    ].join("|");
  }

  private _resolveTempUnit(entities: Readonly<Record<string, string>>): string {
    const states = this._widget.hass?.states;
    const candidates = [
      cleanEntityId(entities.extract_air_temperature),
      cleanEntityId(entities.supply_air_temperature),
      cleanEntityId(entities.outdoor_air_temperature),
      cleanEntityId(entities.exhaust_temperature),
    ];
    const unitEntity =
      candidates.find((id): id is string =>
        Boolean(id && ownGet(states, id)?.attributes?.unit_of_measurement),
      ) ?? candidates.find((id): id is string => Boolean(id));
    return resolveTemperatureUnit(this._widget.hass, unitEntity);
  }

  private _focusClimateChart(unitKey: string): void {
    const targetWin =
      this.ownerDocument?.defaultView ?? (typeof window !== "undefined" ? window : null);
    targetWin?.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, {
        detail: { unitKey, scroll: true },
      }),
    );
  }

  private _renderHeader(opts: {
    data: Readonly<RoomOverviewPayload>;
    badgeTone: IconBadgeTone;
    showUnitBadge: boolean;
    flowBadge: HrvFlowModeBadge;
    common: CommonLabels;
    labels: HrvLabels;
  }): TemplateResult {
    const { data, badgeTone, showUnitBadge, flowBadge, common, labels } = opts;
    const unitName = (data.name ?? "").trim();
    const unitKey = (data.unit_key ?? "").trim();
    const promoteUnitTitle = showUnitBadge && Boolean(unitName);
    const navPath =
      promoteUnitTitle &&
      canNavigateRoom(data.navigation_path, this._config.room_navigation_enabled)
        ? data.navigation_path
        : null;
    const showChartSync = this._config.chart_sync_enabled === true && Boolean(unitKey);
    const navLabel = navPath ? interpolateTemplate(common.open_room, { unit: unitName }) : "";

    const roomNavBtn = navPath
      ? html`
          <button
            type="button"
            class="mv-icon-btn mv-hrv-nav-btn"
            aria-label=${navLabel}
            title=${navLabel}
            @click=${() => navigateToLovelacePath(navPath, { host: this })}
          >
            <ha-icon icon="mdi:chevron-right" aria-hidden="true"></ha-icon>
          </button>
        `
      : nothing;

    const chartLabel = showChartSync
      ? interpolateTemplate(labels.show_in_chart, { unit: unitName || unitKey })
      : "";

    return renderCardHeader({
      icon: "mdi:swap-horizontal-circle-outline",
      badgeTone,
      title: promoteUnitTitle ? unitName : common.heat_recovery,
      titleSuffix: roomNavBtn,
      heading: true,
      trailing: html`
        <span class="mv-hrv-header-actions">
          ${
            showChartSync
              ? html`
                  <button
                    type="button"
                    class="mv-icon-btn mv-hrv-chart-btn"
                    aria-label=${chartLabel}
                    title=${chartLabel}
                    @click=${() => this._focusClimateChart(unitKey)}
                  >
                    <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
                  </button>
                `
              : nothing
          }
          ${renderEntityChip(this, {
            icon: flowBadge.icon,
            label: flowBadge.label,
            title: flowBadge.tooltip,
            ariaLabel: flowBadge.tooltip,
            tone: flowBadge.tone,
            extraClass: "mv-hrv-status-pill",
          })}
        </span>
      `,
    });
  }

  private _renderStreamNode(opts: {
    areaClass: string;
    side: "left" | "right";
    icon: string;
    label: string;
    temp: number | null;
    humidity?: number | null;
    idle: boolean;
    entityId?: string;
    lang: string;
    tempUnit: string;
  }): TemplateResult {
    const entityId = cleanEntityId(opts.entityId);
    const tempText = formatTemperature(opts.temp, 1, opts.lang, opts.tempUnit);
    const humidityText =
      typeof opts.humidity === "number" && Number.isFinite(opts.humidity)
        ? formatPercent(opts.humidity, 0, opts.lang)
        : null;
    const subText = humidityText ? `${opts.label} · ${humidityText}` : opts.label;

    const iconEl = html`
      <span class="mv-hrv-node-icon" aria-hidden="true">
        <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
      </span>
    `;
    const stackEl = html`
      <span class="mv-hrv-node-stack">
        <span class="mv-hrv-node-temp">${tempText}</span>
        <span class="mv-hrv-node-sub">${subText}</span>
      </span>
    `;
    const content = opts.side === "right" ? html`${stackEl}${iconEl}` : html`${iconEl}${stackEl}`;
    const cls = opts.idle
      ? `mv-hrv-node ${opts.areaClass} is-idle`
      : `mv-hrv-node ${opts.areaClass}`;

    if (entityId) {
      return html`
        <button type="button" class=${cls} @click=${() => dispatchMoreInfo(this, entityId)}>
          ${content}
        </button>
      `;
    }
    return html`<div class=${cls}>${content}</div>`;
  }

  private _renderCoreBadge(opts: {
    hrvEntity?: string;
    pillTone: HrvCorePillTone;
    efficiencyPct: number | null;
    hrvVal: string;
    hrvLabel: string;
  }): TemplateResult {
    const hrvEntity = cleanEntityId(opts.hrvEntity);
    const radius = 29;
    const circumference = 2 * Math.PI * radius;
    const clampedPct =
      opts.efficiencyPct !== null ? Math.max(0, Math.min(100, opts.efficiencyPct)) : 0;
    const dashOffset = (circumference * (1 - clampedPct / 100)).toFixed(2);
    const circStr = circumference.toFixed(2);
    const showArc = opts.efficiencyPct !== null && clampedPct > 0;

    const badgeContent = html`
      <span class="mv-hrv-core-label">${opts.hrvLabel}</span>
      <span class="mv-hrv-core-val">${opts.hrvVal}</span>
    `;
    const toneClass =
      opts.pillTone === "good" ? "is-good" : opts.pillTone === "low" ? "is-low" : "is-idle";

    return html`
      <div class="mv-hrv-core-badge ${toneClass}">
        <svg class="mv-hrv-ring-svg" viewBox="0 0 66 66" aria-hidden="true">
          <circle class="mv-hrv-ring-track" cx="33" cy="33" r=${radius} />
          ${
            showArc
              ? svg`
                  <circle
                    class="mv-hrv-ring-arc ${toneClass}"
                    cx="33"
                    cy="33"
                    r=${radius}
                    stroke-dasharray=${circStr}
                    stroke-dashoffset=${dashOffset}
                    transform="rotate(-90 33 33)"
                  />
                `
              : nothing
          }
        </svg>
        ${
          hrvEntity
            ? html`
                <button
                  type="button"
                  class="mv-hrv-core-btn"
                  @click=${() => dispatchMoreInfo(this, hrvEntity)}
                >
                  ${badgeContent}
                </button>
              `
            : html`<div class="mv-hrv-core-btn">${badgeContent}</div>`
        }
      </div>
    `;
  }

  private _renderKpiTile(opts: {
    entityId?: string;
    extraClass?: string;
    content: TemplateResult;
  }): TemplateResult {
    const entityId = cleanEntityId(opts.entityId);
    const cls = opts.extraClass ? `mv-kpi-tile ${opts.extraClass}` : "mv-kpi-tile";
    if (entityId) {
      return html`
        <button
          type="button"
          class=${cls}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${opts.content}
        </button>
      `;
    }
    return html`<div class=${cls}>${opts.content}</div>`;
  }

  private _renderThermalKpi(opts: {
    icon: string;
    label: string;
    powerW: number | null;
    energyKwh: number | null;
    powerEntity?: string;
    energyEntity?: string;
    lang: string;
  }): TemplateResult | typeof nothing {
    const powerVal =
      typeof opts.powerW === "number" && Number.isFinite(opts.powerW) ? opts.powerW : null;
    const energyVal =
      typeof opts.energyKwh === "number" && Number.isFinite(opts.energyKwh) ? opts.energyKwh : null;
    let primaryText: string;
    if (powerVal !== null) {
      primaryText = `${formatDecimal(powerVal, 0, opts.lang)}\u00a0W`;
    } else if (energyVal !== null) {
      primaryText = `${formatDecimal(energyVal, 1, opts.lang)}\u00a0kWh`;
    } else {
      return nothing;
    }

    const powerEntity = cleanEntityId(opts.powerEntity);
    const energyEntity = cleanEntityId(opts.energyEntity);
    const targetEntity =
      powerVal !== null ? (powerEntity ?? energyEntity) : (energyEntity ?? powerEntity);

    return this._renderKpiTile({
      entityId: targetEntity,
      content: html`
        <span class="mv-hrv-kpi-head">
          <span class="mv-hrv-kpi-head-main">
            <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
            <span>${opts.label}</span>
          </span>
        </span>
        <span class="mv-kpi-val">${primaryText}</span>
        ${
          powerVal !== null && energyVal !== null
            ? html`
                <span class="mv-hrv-kpi-sub">
                  ${formatDecimal(energyVal, 1, opts.lang)}\u00a0kWh
                </span>
              `
            : nothing
        }
      `,
    });
  }

  private _renderKpis(
    data: Readonly<RoomOverviewPayload>,
    entities: Readonly<Record<string, string>>,
    tempUnit: string,
    lang: string,
    common: CommonLabels,
    labels: HrvLabels,
  ): TemplateResult {
    const tempGain = computeTempGain(data);
    const supplyRoomDelta = computeSupplyRoomDelta(data);
    const isCooling = tempGain !== null && tempGain < 0;
    const tempGainLabel = isCooling ? common.temp_cooling : common.temp_gain;
    const tempGainText = tempGain !== null ? formatSignedTemp(tempGain, lang, tempUnit) : "—";
    const dehumDelta = computeDehumidifyDelta(data);
    const dehumStatus =
      data.available && data.gateway_connected !== false ? data.dehumidification_possible : null;
    const dehumTooltip =
      dehumStatus !== null && dehumDelta !== null
        ? formatDehumTooltip(
            dehumStatus,
            data.absolute_humidity_supply_air,
            data.absolute_humidity_extract_air,
            lang,
          )
        : "";
    const dehumStatusText =
      dehumStatus === true
        ? labels.dehumidify_yes
        : dehumStatus === false
          ? labels.dehumidify_no
          : "—";
    const dehumDeltaLabel =
      dehumDelta !== null ? formatDehumidifyDeltaLabel(dehumDelta, labels, lang) : "";

    const supplyTempEntity = cleanEntityId(entities.supply_air_temperature);
    const outdoorTempEntity = cleanEntityId(entities.outdoor_air_temperature);
    const tempEntity = supplyTempEntity ?? outdoorTempEntity;
    const tempEntityName = supplyTempEntity ? common.supply : common.outdoor_air;
    const dehumEntity = cleanEntityId(entities.dehumidification_possible);
    const isDehumYes = dehumStatus === true;
    const dehumTileClasses = [isDehumYes ? "is-dehum-yes" : "", dehumTooltip ? "has-tip" : ""]
      .filter(Boolean)
      .join(" ");

    return html`
      <div class="mv-kpi-grid mv-hrv-kpis">
        ${this._renderKpiTile({
          entityId: tempEntity,
          content: html`
            <span class="mv-hrv-kpi-head">
              <span class="mv-hrv-kpi-head-main">
                <ha-icon
                  icon=${isCooling ? "mdi:thermometer-minus" : "mdi:thermometer-plus"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${tempGainLabel}</span>
              </span>
            </span>
            <span class="mv-hrv-kpi-row">
              <span class="mv-kpi-val">${tempGainText}</span>
              ${
                supplyRoomDelta !== null
                  ? html`
                      <span class="mv-hrv-kpi-sub">
                        ${interpolateTemplate(labels.kpi_vs_room, {
                          delta: formatSignedTemp(supplyRoomDelta, lang, tempUnit),
                        })}
                      </span>
                    `
                  : nothing
              }
            </span>
            ${
              tempEntity
                ? html`<span class="mv-sr-only">${formatDashSep(lang)}${common.open_details}: ${tempEntityName}</span>`
                : nothing
            }
          `,
        })}

        <div class="mv-hrv-kpi-tile-wrap${isDehumYes ? " is-dehum-yes" : ""}">
          ${this._renderKpiTile({
            entityId: dehumEntity,
            extraClass: dehumTileClasses,
            content: html`
              <span class="mv-hrv-kpi-head">
                <span class="mv-hrv-kpi-head-main">
                  <ha-icon icon="mdi:water-minus-outline" aria-hidden="true"></ha-icon>
                  <span>${labels.kpi_dehumidify}</span>
                </span>
              </span>
              <span class="mv-hrv-kpi-row">
                <span class="mv-kpi-val">${dehumStatusText}</span>
                ${
                  dehumDeltaLabel
                    ? html`<span class="mv-hrv-kpi-sub">${dehumDeltaLabel}</span>`
                    : nothing
                }
              </span>
            `,
          })}
          ${
            dehumTooltip
              ? html`
                  <mv-tooltip
                    class="mv-hrv-kpi-tip"
                    .text=${dehumTooltip}
                    .label=${labels.kpi_dehumidify}
                  ></mv-tooltip>
                `
              : nothing
          }
        </div>

        ${this._renderThermalKpi({
          icon: "mdi:fire-circle",
          label: common.recovered_heat,
          powerW: data.heat_recovery_power_w,
          energyKwh: data.heat_recovery_energy_kwh,
          powerEntity: entities.heat_recovery_power,
          energyEntity: entities.heat_recovery_energy,
          lang,
        })}

        ${this._renderThermalKpi({
          icon: "mdi:thermometer-minus",
          label: common.heat_loss,
          powerW: data.heat_loss_power_w,
          energyKwh: data.heat_loss_energy_kwh,
          powerEntity: entities.heat_loss_power,
          energyEntity: entities.heat_loss_energy,
          lang,
        })}
      </div>
    `;
  }

  private _renderAlerts(opts: {
    showOfflineAlert: boolean;
    showFrostAlert: boolean;
    gatewayOffline: boolean;
    unitInitializing: boolean;
    common: CommonLabels;
    labels: HrvLabels;
  }): TemplateResult {
    const { showOfflineAlert, showFrostAlert, gatewayOffline, unitInitializing, common, labels } =
      opts;
    const hasAlerts = showOfflineAlert || showFrostAlert;

    return html`
      <div
        class="mv-alert-stack${hasAlerts ? "" : " is-empty"}"
        role="status"
        aria-live="polite"
      >
        ${
          showOfflineAlert
            ? renderAlertRow({
                severity: unitInitializing ? "info" : "error",
                icon: unitInitializing ? "mdi:progress-clock" : "mdi:lan-disconnect",
                title: gatewayOffline
                  ? common.gateway_offline
                  : unitInitializing
                    ? common.initializing
                    : common.unavailable,
                detail: gatewayOffline
                  ? labels.status_gateway_offline
                  : unitInitializing
                    ? common.initializing_detail
                    : labels.status_unavailable,
              })
            : nothing
        }
        ${
          showFrostAlert
            ? renderAlertRow({
                severity: "warning",
                icon: "mdi:snowflake-alert",
                title: labels.frost_active,
              })
            : nothing
        }
      </div>
    `;
  }

  private _renderSchematic(opts: {
    data: Readonly<RoomOverviewPayload>;
    entities: Readonly<Record<string, string>>;
    dark: boolean;
    flowMode: HrvFlowMode;
    supplyRate: number;
    extractRate: number;
    supplyRatio: number;
    extractRatio: number;
    effectiveAvailable: boolean;
    gatewayOffline: boolean;
    unitInitializing: boolean;
    lang: string;
    tempUnit: string;
    common: CommonLabels;
    labels: HrvLabels;
  }): TemplateResult {
    const {
      data,
      entities,
      dark,
      flowMode,
      supplyRate,
      extractRate,
      supplyRatio,
      extractRatio,
      effectiveAvailable,
      gatewayOffline,
      unitInitializing,
      lang,
      tempUnit,
      common,
      labels,
    } = opts;
    const supplyActive = supplyRate > 0;
    const extractActive = extractRate > 0;
    const eff =
      effectiveAvailable &&
      typeof data.heat_recovery_efficiency === "number" &&
      Number.isFinite(data.heat_recovery_efficiency)
        ? data.heat_recovery_efficiency
        : null;
    const hrvVal = eff !== null ? formatPercent(eff, 0, lang) : "—";
    const coreSub =
      eff === null ? hrvCoreSubLabel(data.heat_recovery_status, labels, effectiveAvailable) : "";
    const pillTone = computeHrvCorePillTone(eff);
    const hrvTip =
      eff === null
        ? hrvExplanationText(
            data.heat_recovery_status,
            labels,
            common,
            effectiveAvailable,
            gatewayOffline,
            unitInitializing,
          )
        : hrvContextualTooltip(data, flowMode, lang);
    const ariaSchematic = buildSchematicAriaLabel(data, labels, lang, tempUnit);

    return html`
      <div class="mv-hrv-schematic" role="group" aria-label=${common.heat_recovery}>
        <div class="mv-hrv-zone-row">
          <span class="mv-hrv-side-label mv-hrv-side-outside" aria-hidden="true">
            <span class="mv-hrv-side-icon">
              <ha-icon icon="mdi:tree-outline" aria-hidden="true"></ha-icon>
            </span>
            <span>${labels.side_outside}</span>
          </span>
          ${
            coreSub || hrvTip
              ? html`
                  <span class="mv-hrv-zone-status">
                    ${coreSub ? html`<span class="mv-hrv-core-sub">${coreSub}</span>` : nothing}
                    ${
                      hrvTip
                        ? html`
                            <mv-tooltip
                              class="mv-hrv-core-tip"
                              .text=${hrvTip}
                              .label=${common.hrv}
                            ></mv-tooltip>
                          `
                        : nothing
                    }
                  </span>
                `
              : nothing
          }
          <span class="mv-hrv-side-label mv-hrv-side-room" aria-hidden="true">
            <span>${common.room}</span>
            <span class="mv-hrv-side-icon">
              <ha-icon icon="mdi:home-outline" aria-hidden="true"></ha-icon>
            </span>
          </span>
        </div>

        <div class="mv-hrv-stage">
          ${this._renderStreamNode({
            areaClass: "mv-hrv-node-outdoor",
            side: "left",
            icon: "mdi:weather-windy",
            label: common.outdoor_air,
            temp: data.outdoor_air_temperature,
            idle: !supplyActive,
            entityId: entities.outdoor_air_temperature,
            lang,
            tempUnit,
          })}

          ${this._renderStreamNode({
            areaClass: "mv-hrv-node-exhaust",
            side: "left",
            icon: "mdi:home-export-outline",
            label: common.exhaust,
            temp: data.exhaust_temperature,
            idle: !extractActive,
            entityId: entities.exhaust_temperature,
            lang,
            tempUnit,
          })}

          <div class="mv-hrv-core">
            ${renderHrvFlowSvg({
              uid: this._svgUid,
              dark,
              paused: this._animVis.paused,
              ariaLabel: ariaSchematic,
              supplyActive,
              extractActive,
              supplyRatio,
              extractRatio,
            })}
          </div>

          ${this._renderCoreBadge({
            hrvEntity: entities.heat_recovery_efficiency,
            pillTone,
            efficiencyPct: eff,
            hrvVal,
            hrvLabel: common.hrv,
          })}

          ${this._renderStreamNode({
            areaClass: "mv-hrv-node-extract",
            side: "right",
            icon: "mdi:home-thermometer-outline",
            label: common.extract,
            temp: data.extract_air_temperature,
            humidity: data.humidity_extract_air,
            idle: !extractActive,
            entityId: entities.extract_air_temperature,
            lang,
            tempUnit,
          })}

          ${this._renderStreamNode({
            areaClass: "mv-hrv-node-supply",
            side: "right",
            icon: "mdi:home-import-outline",
            label: common.supply,
            temp: data.supply_air_temperature,
            humidity: data.humidity_supply_air,
            idle: !supplyActive,
            entityId: entities.supply_air_temperature,
            lang,
            tempUnit,
          })}
        </div>
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const labels = resolveCardLabels(HRV_CARD_I18N, lang);

    const rawData = this._widget.data;
    const chrome = renderCardChromeState({
      loading: !rawData,
      hasData: Boolean(rawData?.found && rawData.supports_hrv),
      error: this._widget.error,
      lang,
      skeletonHeights: [20, 120, 42],
      onRetry: this._widget.retry,
      errorFirst: true,
      emptyMessage:
        rawData && !rawData.found
          ? common.unit_not_found
          : rawData && !rawData.supports_hrv
            ? labels.unsupported
            : undefined,
      emptyIcon:
        rawData && !rawData.found
          ? "mdi:swap-horizontal-circle-outline"
          : "mdi:information-outline",
    });
    if (chrome) return chrome;
    const data = rawData as RoomOverviewPayload;
    const entities = data.entities ?? {};

    const showHeader = this._config.show_header !== false;
    const showUnitBadge = this._config.show_unit_badge !== false;
    const gatewayOffline = data.gateway_connected === false;
    const effectiveAvailable = data.available && !gatewayOffline;
    const unitInitializing = !data.available && data.initializing === true && !gatewayOffline;
    const flowInitializing = isHrvFlowInitializing(data);
    const badgeTone = computeHrvBadgeTone(data);
    const flowMode = computeHrvFlowMode(data);
    const { supply, extract } = schematicAirflows(data);
    const flowBadge = hrvFlowModeBadge(
      flowMode,
      labels,
      common,
      supply,
      common.m3h_unit,
      gatewayOffline,
      flowInitializing,
      extract,
    );
    const tempUnit = this._resolveTempUnit(entities);
    const dark = detectDarkTheme(this, this._widget.hass);

    return html`
      <ha-card class=${dark ? "is-dark" : ""}>
        ${
          showHeader
            ? this._renderHeader({
                data,
                badgeTone,
                showUnitBadge,
                flowBadge,
                common,
                labels,
              })
            : nothing
        }

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}

          ${this._renderAlerts({
            showOfflineAlert: !effectiveAvailable && !showHeader,
            showFrostAlert: effectiveAvailable && data.frost_protection_active === true,
            gatewayOffline,
            unitInitializing,
            common,
            labels,
          })}

          <div class="mv-hrv-body">
            ${this._renderSchematic({
              data,
              entities,
              dark,
              flowMode,
              supplyRate: flowPlaybackRate(supply, data.max_airflow),
              extractRate: flowPlaybackRate(extract, data.max_airflow),
              supplyRatio:
                supply !== null && supply > 0
                  ? Math.min(1, supply / (data.max_airflow > 0 ? data.max_airflow : 100))
                  : 0,
              extractRatio:
                extract !== null && extract > 0
                  ? Math.min(1, extract / (data.max_airflow > 0 ? data.max_airflow : 100))
                  : 0,
              effectiveAvailable,
              gatewayOffline,
              unitInitializing,
              lang,
              tempUnit,
              common,
              labels,
            })}

            ${this._renderKpis(data, entities, tempUnit, lang, common, labels)}
          </div>
        </div>
      </ha-card>
    `;
  }
}
