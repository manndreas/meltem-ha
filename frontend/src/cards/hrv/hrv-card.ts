/**
 * `custom:meltem-heat-recovery-card` — 4-Airstream Heat-Exchanger Schematic.
 *
 * Visualizes Outdoor → Supply (Cyan) and Extract → Exhaust (Amber/Slate)
 * airflows through the central heat exchanger core with flow-proportional
 * animation honoring `prefers-reduced-motion` and off-screen pausing, central
 * HRV % badge with direct `heat_recovery_status` tooltip & inline standby/ΔT
 * sub-labels, ΔT gain/cooling + room comfort delta, human-friendly
 * dehumidification copy, opt-in room/chart navigation, and strictly opt-in
 * thermal power/energy KPIs.
 */

import { html, nothing, type SVGTemplateResult, svg, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import { AnimationVisibilityController } from "../../controllers/animation_visibility.ts";
import { CardWidthController } from "../../controllers/card_width.ts";
import { createDashFlowTrack, FlowAnimationController } from "../../controllers/flow_animation.ts";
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
  dispatchMoreInfo,
  formatDehumTooltip,
  interpolateTemplate,
  navigateToLovelacePath,
  normalizeTargetRef,
  resolveCardLabels,
} from "../shared.ts";
import {
  buildSchematicAriaLabel,
  type CommonLabels,
  computeDehumidifyDelta,
  computeHrvBadgeTone,
  computeHrvFlowMode,
  computeSupplyRoomDelta,
  computeTempGain,
  flowPlaybackRate,
  formatDehumidifyDeltaLabel,
  formatSignedTemp,
  type HrvCardConfig,
  type HrvFlowModeBadge,
  type HrvLabels,
  hrvCoreSubLabel,
  hrvExplanationText,
  hrvFlowModeBadge,
  isHrvFlowInitializing,
  schematicAirflows,
} from "./hrv-logic.ts";
import { HRV_CARD_STYLES } from "./hrv-styles.ts";

const _NARROW_BREAKPOINT_PX = 420;
const _HRV_DASH_TRACK = createDashFlowTrack(20);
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

let _hrvSvgSeq = 0;

interface SvgLine {
  readonly x1: number;
  readonly y1: number;
  readonly x2: number;
  readonly y2: number;
}

interface ExchangerGeometry {
  readonly viewBox: string;
  readonly supplyGrad: {
    readonly x1: string;
    readonly y1: string;
    readonly x2: string;
    readonly y2: string;
  };
  readonly extractGrad: {
    readonly x1: string;
    readonly y1: string;
    readonly x2: string;
    readonly y2: string;
  };
  readonly boxPath: string;
  readonly fins: readonly SvgLine[];
  readonly ports: readonly SvgLine[];
  readonly extractPath: string;
  readonly extractEntryArrow: string;
  readonly extractArrow: string;
  readonly supplyPath: string;
  readonly supplyEntryArrow: string;
  readonly supplyArrow: string;
}

const _SVG_GEOMETRY: Readonly<Record<"wide" | "narrow", ExchangerGeometry>> = {
  wide: {
    viewBox: "0 0 180 132",
    supplyGrad: { x1: "0%", y1: "0%", x2: "100%", y2: "100%" },
    extractGrad: { x1: "100%", y1: "0%", x2: "0%", y2: "100%" },
    boxPath:
      "M 66 18 L 114 18 Q 120 18 123.3 23 L 148.7 61 Q 152 66 148.7 71 L 123.3 109 Q 120 114 114 114 L 66 114 Q 60 114 56.7 109 L 31.3 71 Q 28 66 31.3 61 L 56.7 23 Q 60 18 66 18 Z",
    fins: [
      { x1: 59, y1: 28, x2: 121, y2: 28 },
      { x1: 54, y1: 36, x2: 126, y2: 36 },
      { x1: 54, y1: 96, x2: 126, y2: 96 },
      { x1: 59, y1: 104, x2: 121, y2: 104 },
    ],
    ports: [
      { x1: 43.5, y1: 42.8, x2: 50.7, y2: 32 },
      { x1: 129.3, y1: 32, x2: 136.5, y2: 42.8 },
      { x1: 43.5, y1: 89.2, x2: 50.7, y2: 100 },
      { x1: 129.3, y1: 100, x2: 136.5, y2: 89.2 },
    ],
    extractPath: "M 174 26 L 164 26 Q 150 26 138.4 33.8 L 41.6 98.2 Q 30 106 16 106 L 9 106",
    extractEntryArrow: "M 169 22.5 L 163.5 26 L 169 29.5",
    extractArrow: "M 15.5 100.5 L 6.5 106 L 15.5 111.5",
    supplyPath: "M 6 26 L 16 26 Q 30 26 41.6 33.8 L 138.4 98.2 Q 150 106 164 106 L 171 106",
    supplyEntryArrow: "M 11 22.5 L 16.5 26 L 11 29.5",
    supplyArrow: "M 164.5 100.5 L 173.5 106 L 164.5 111.5",
  },
  narrow: {
    viewBox: "0 0 260 96",
    supplyGrad: { x1: "20%", y1: "0%", x2: "80%", y2: "100%" },
    extractGrad: { x1: "80%", y1: "0%", x2: "20%", y2: "100%" },
    boxPath:
      "M 102 12 L 158 12 Q 164 12 167.5 16.9 L 186.5 43.1 Q 190 48 186.5 52.9 L 167.5 79.1 Q 164 84 158 84 L 102 84 Q 96 84 92.5 79.1 L 73.5 52.9 Q 70 48 73.5 43.1 L 92.5 16.9 Q 96 12 102 12 Z",
    fins: [
      { x1: 97, y1: 21, x2: 163, y2: 21 },
      { x1: 97, y1: 75, x2: 163, y2: 75 },
    ],
    ports: [
      { x1: 81, y1: 33, x2: 87.4, y2: 24 },
      { x1: 172.6, y1: 24, x2: 179, y2: 33 },
      { x1: 81, y1: 63, x2: 87.4, y2: 72 },
      { x1: 172.6, y1: 72, x2: 179, y2: 63 },
    ],
    // Vertical ports sit at exact 25% (x=65) and 75% (x=195) of 260 so they center on the 2x2 nodes.
    extractPath: "M 195 3 L 195 8 Q 195 20 184 24.7 L 76 71.3 Q 65 76 65 88 L 65 90",
    extractEntryArrow: "M 191.5 6.5 L 195 11.5 L 198.5 6.5",
    extractArrow: "M 60.5 84.5 L 65 92.5 L 69.5 84.5",
    supplyPath: "M 65 3 L 65 8 Q 65 20 76 24.7 L 184 71.3 Q 195 76 195 88 L 195 90",
    supplyEntryArrow: "M 61.5 6.5 L 65 11.5 L 68.5 6.5",
    supplyArrow: "M 190.5 84.5 L 195 92.5 L 199.5 84.5",
  },
};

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

  static override properties = {
    _isNarrow: { state: true },
  };

  declare private _isNarrow: boolean;

  private readonly _svgUid: number;
  private readonly _animVis: AnimationVisibilityController;
  private readonly _flowAnim: FlowAnimationController;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeRoomOverview,
      fallbackType: WS_COMMANDS.roomOverview,
      initialConfig: {},
    });
    this._svgUid = ++_hrvSvgSeq;
    this._isNarrow = false;
    new CardWidthController(this, (width) => {
      this._isNarrow = width <= _NARROW_BREAKPOINT_PX;
    });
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
    const supplyRate = flowPlaybackRate(supply, data.max_airflow);
    const extractRate = flowPlaybackRate(extract, data.max_airflow);
    const active = new Set<Element>();
    const supplyPath = root.querySelector(".mv-hrv-stream-flow.is-supply");
    if (supplyPath) {
      active.add(supplyPath);
      this._flowAnim.sync(supplyPath, supplyRate, _HRV_DASH_TRACK);
    }
    const extractPath = root.querySelector(".mv-hrv-stream-flow.is-extract");
    if (extractPath) {
      active.add(extractPath);
      this._flowAnim.sync(extractPath, extractRate, _HRV_DASH_TRACK);
    }
    this._flowAnim.prune(active);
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
            tone: flowBadge.tone,
          })}
        </span>
      `,
    });
  }

  private _renderStreamNode(opts: {
    areaClass: string;
    icon: string;
    label: string;
    temp: number | null;
    humidity?: number | null;
    flow?: number | null;
    showFlow: boolean;
    idle: boolean;
    entityId?: string;
    lang: string;
    m3hUnit: string;
    tempUnit: string;
  }): TemplateResult {
    const entityId = cleanEntityId(opts.entityId);
    const tempText = formatTemperature(opts.temp, 1, opts.lang, opts.tempUnit);
    const subParts: string[] = [];
    if (typeof opts.humidity === "number" && Number.isFinite(opts.humidity)) {
      subParts.push(formatPercent(opts.humidity, 0, opts.lang));
    }
    if (
      opts.showFlow &&
      typeof opts.flow === "number" &&
      Number.isFinite(opts.flow) &&
      opts.flow >= 0
    ) {
      subParts.push(`${Math.round(opts.flow) || 0}\u00a0${opts.m3hUnit}`);
    }
    const content = html`
      <span class="mv-hrv-node-head">
        <span class="mv-hrv-node-head-main">
          <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
          <span>${opts.label}</span>
        </span>
      </span>
      <span class="mv-hrv-node-temp">${tempText}</span>
      ${
        subParts.length > 0
          ? html`
              <span class="mv-hrv-node-sub">
                ${subParts.map(
                  (part, idx) => html`
                    ${idx > 0 ? html`<span class="mv-hrv-sub-sep" aria-hidden="true">·</span>` : nothing}
                    <span>${part}</span>
                  `,
                )}
              </span>
            `
          : nothing
      }
    `;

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
    isGoodHrv: boolean;
    hrvTip: string;
    hrvVal: string;
    coreSub: string;
    hrvLabel: string;
  }): TemplateResult {
    const hrvEntity = cleanEntityId(opts.hrvEntity);
    const badgeContent = html`
      <span class="mv-hrv-core-label">${opts.hrvLabel}</span>
      <span class="mv-hrv-core-val">${opts.hrvVal}</span>
      ${opts.coreSub ? html`<span class="mv-hrv-core-sub">${opts.coreSub}</span>` : nothing}
    `;

    return html`
      <div class="mv-hrv-core-badge-wrap">
        <div
          class="mv-hrv-core-badge${opts.isGoodHrv ? " is-good" : ""}${opts.hrvTip ? " has-tip" : ""}"
        >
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
          ${
            opts.hrvTip
              ? html`<mv-tooltip .text=${opts.hrvTip} .label=${opts.hrvLabel}></mv-tooltip>`
              : nothing
          }
        </div>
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

  private _renderSvgStream(opts: {
    kind: "extract" | "supply";
    path: string;
    entryArrow: string;
    exitArrow: string;
    gradId: string;
    rate: number;
  }): SVGTemplateResult {
    const active = opts.rate > 0;
    const idleCls = active ? "" : " is-idle";
    const kindCls = opts.kind === "extract" ? "is-extract" : "is-supply";
    const strokeUrl = `url(#${opts.gradId})`;

    return svg`
      <path class="mv-hrv-track${idleCls}" d=${opts.path} stroke=${strokeUrl} />
      <path class="mv-hrv-arrow ${kindCls} is-entry${idleCls}" d=${opts.entryArrow} />
      <path class="mv-hrv-arrow ${kindCls}${idleCls}" d=${opts.exitArrow} />
      ${
        active
          ? svg`
              <path
                class="mv-hrv-stream-flow ${kindCls}"
                d=${opts.path}
                stroke=${strokeUrl}
              />
            `
          : nothing
      }
    `;
  }

  private _renderExchangerSvg(opts: {
    narrow: boolean;
    paused: boolean;
    ariaSchematic: string;
    gradSupplyId: string;
    gradExtractId: string;
    supplyRate: number;
    extractRate: number;
  }): TemplateResult {
    const geom = opts.narrow ? _SVG_GEOMETRY.narrow : _SVG_GEOMETRY.wide;

    return html`
      <svg
        class="mv-hrv-svg${opts.narrow ? " is-narrow" : ""}${opts.paused ? " is-paused" : ""}"
        viewBox=${geom.viewBox}
        direction="ltr"
        role="img"
        aria-label=${opts.ariaSchematic}
      >
        <defs>
          <linearGradient
            id=${opts.gradSupplyId}
            x1=${geom.supplyGrad.x1}
            y1=${geom.supplyGrad.y1}
            x2=${geom.supplyGrad.x2}
            y2=${geom.supplyGrad.y2}
          >
            <stop offset="0%" stop-color="var(--mv-outdoor-accent, #26a69a)" />
            <stop offset="100%" stop-color="var(--mv-supply-accent, #0288d1)" />
          </linearGradient>
          <linearGradient
            id=${opts.gradExtractId}
            x1=${geom.extractGrad.x1}
            y1=${geom.extractGrad.y1}
            x2=${geom.extractGrad.x2}
            y2=${geom.extractGrad.y2}
          >
            <stop offset="0%" stop-color="var(--mv-extract-accent, #f57c00)" />
            <stop offset="100%" stop-color="var(--mv-exhaust-accent, #78909c)" />
          </linearGradient>
        </defs>

        <g aria-hidden="true">
          <path class="mv-hrv-box" d=${geom.boxPath} />
          ${geom.fins.map(
            (l) => svg`<line class="mv-hrv-fin" x1=${l.x1} y1=${l.y1} x2=${l.x2} y2=${l.y2} />`,
          )}
          ${geom.ports.map(
            (l) => svg`<line class="mv-hrv-port" x1=${l.x1} y1=${l.y1} x2=${l.x2} y2=${l.y2} />`,
          )}

          ${this._renderSvgStream({
            kind: "extract",
            path: geom.extractPath,
            entryArrow: geom.extractEntryArrow,
            exitArrow: geom.extractArrow,
            gradId: opts.gradExtractId,
            rate: opts.extractRate,
          })}
          ${this._renderSvgStream({
            kind: "supply",
            path: geom.supplyPath,
            entryArrow: geom.supplyEntryArrow,
            exitArrow: geom.supplyArrow,
            gradId: opts.gradSupplyId,
            rate: opts.supplyRate,
          })}
        </g>
      </svg>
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
    supply: number | null;
    extract: number | null;
    showNodeFlow: boolean;
    supplyRate: number;
    extractRate: number;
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
      supply,
      extract,
      showNodeFlow,
      supplyRate,
      extractRate,
      effectiveAvailable,
      gatewayOffline,
      unitInitializing,
      lang,
      tempUnit,
      common,
      labels,
    } = opts;
    const supplyIdle = supplyRate <= 0;
    const extractIdle = extractRate <= 0;
    const gradSupplyId = `mv-hrv-sup-${this._svgUid}`;
    const gradExtractId = `mv-hrv-ext-${this._svgUid}`;
    const eff =
      effectiveAvailable &&
      typeof data.heat_recovery_efficiency === "number" &&
      Number.isFinite(data.heat_recovery_efficiency)
        ? data.heat_recovery_efficiency
        : null;
    const hrvVal = eff !== null ? formatPercent(eff, 0, lang) : "—";
    const coreSub =
      eff === null ? hrvCoreSubLabel(data.heat_recovery_status, labels, effectiveAvailable) : "";
    const isGoodHrv = eff !== null && Math.round(eff) >= 70;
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
        : "";
    const ariaSchematic = buildSchematicAriaLabel(data, labels, lang, tempUnit);

    return html`
      <div class="mv-hrv-schematic" role="group" aria-label=${common.heat_recovery}>
        <span class="mv-hrv-side-label mv-hrv-side-outside" aria-hidden="true">
          <ha-icon icon="mdi:tree-outline" aria-hidden="true"></ha-icon>
          <span>${labels.side_outside}</span>
        </span>
        <span class="mv-hrv-side-label mv-hrv-side-room" aria-hidden="true">
          <ha-icon icon="mdi:home-outline" aria-hidden="true"></ha-icon>
          <span>${common.room}</span>
        </span>

        ${this._renderStreamNode({
          areaClass: "mv-hrv-node-outdoor",
          icon: "mdi:weather-windy",
          label: common.outdoor_air,
          temp: data.outdoor_air_temperature,
          flow: supply,
          showFlow: showNodeFlow,
          idle: supplyIdle,
          entityId: entities.outdoor_air_temperature,
          lang,
          m3hUnit: common.m3h_unit,
          tempUnit,
        })}

        ${this._renderStreamNode({
          areaClass: "mv-hrv-node-extract",
          icon: "mdi:home-thermometer-outline",
          label: common.extract,
          temp: data.extract_air_temperature,
          humidity: data.humidity_extract_air,
          flow: extract,
          showFlow: showNodeFlow,
          idle: extractIdle,
          entityId: entities.extract_air_temperature,
          lang,
          m3hUnit: common.m3h_unit,
          tempUnit,
        })}

        <div class="mv-hrv-core">
          ${this._renderExchangerSvg({
            narrow: this._isNarrow,
            paused: this._animVis.paused,
            ariaSchematic,
            gradSupplyId,
            gradExtractId,
            supplyRate,
            extractRate,
          })}

          ${this._renderCoreBadge({
            hrvEntity: entities.heat_recovery_efficiency,
            isGoodHrv,
            hrvTip,
            hrvVal,
            coreSub,
            hrvLabel: common.hrv,
          })}
        </div>

        ${this._renderStreamNode({
          areaClass: "mv-hrv-node-exhaust",
          icon: "mdi:home-export-outline",
          label: common.exhaust,
          temp: data.exhaust_temperature,
          flow: extract,
          showFlow: showNodeFlow,
          idle: extractIdle,
          entityId: entities.exhaust_temperature,
          lang,
          m3hUnit: common.m3h_unit,
          tempUnit,
        })}

        ${this._renderStreamNode({
          areaClass: "mv-hrv-node-supply",
          icon: "mdi:home-import-outline",
          label: common.supply,
          temp: data.supply_air_temperature,
          humidity: data.humidity_supply_air,
          flow: supply,
          showFlow: showNodeFlow,
          idle: supplyIdle,
          entityId: entities.supply_air_temperature,
          lang,
          m3hUnit: common.m3h_unit,
          tempUnit,
        })}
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
    const balancedFlow = flowMode === "balanced" ? supply : null;
    const flowBadge = hrvFlowModeBadge(
      flowMode,
      labels,
      common,
      balancedFlow,
      common.m3h_unit,
      gatewayOffline,
      flowInitializing,
    );
    const tempUnit = this._resolveTempUnit(entities);

    return html`
      <ha-card>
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
              supply,
              extract,
              showNodeFlow: flowMode !== "balanced",
              supplyRate: flowPlaybackRate(supply, data.max_airflow),
              extractRate: flowPlaybackRate(extract, data.max_airflow),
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
