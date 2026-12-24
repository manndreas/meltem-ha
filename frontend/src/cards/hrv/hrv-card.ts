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

import { html, LitElement, nothing, svg, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import { COMMON_UI_I18N } from "../../generated/i18n/common.ts";
import { HRV_CARD_I18N } from "../../generated/i18n/hrv.ts";
import type { RoomOverviewPayload } from "../../generated/ws_types.ts";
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
  MV_KPI_TILE_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  renderCardSkeleton,
  renderEmptyState,
  renderErrorBox,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  CLIMATE_CHART_SELECT_UNIT_EVENT,
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLabels,
  resolveCardLang,
} from "../shared.ts";
import {
  buildSchematicAriaLabel,
  computeDehumidifyDelta,
  computeHrvCardTone,
  computeHrvFlowMode,
  computeSupplyRoomDelta,
  computeTempGain,
  flowAnimationDurationSeconds,
  formatDehumidifyDeltaLabel,
  formatSignedTemp,
  type HrvCardConfig,
  hrvCoreSubLabel,
  hrvExplanationText,
  hrvFlowModeBadge,
  schematicAirflows,
} from "./hrv-logic.ts";
import { HRV_CARD_STYLES } from "./hrv-styles.ts";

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

function _normalizeRef(raw: unknown): string | undefined {
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    return trimmed || undefined;
  }
  if (typeof raw === "number" && Number.isFinite(raw)) {
    return String(raw);
  }
  return undefined;
}

export class MeltemHeatRecoveryCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    MV_KPI_TILE_STYLES,
    MV_STATUS_TONE_STYLES,
    HRV_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
    _isNarrow: { state: true },
    _isOffscreen: { state: true },
  };

  declare private _config: HrvCardConfig;
  declare private _isNarrow: boolean;
  declare private _isOffscreen: boolean;

  private readonly _svgUid: number;
  private readonly _widget: WidgetDataController<RoomOverviewPayload>;
  private _resizeObserver: ResizeObserver | null = null;
  private _observedCard: Element | null = null;
  private _intersectionObserver: IntersectionObserver | null = null;

  constructor() {
    super();
    this._svgUid = ++_hrvSvgSeq;
    this._config = {};
    this._isNarrow = false;
    this._isOffscreen = false;
    this._widget = new WidgetDataController<RoomOverviewPayload>(this, {
      subscribeType: "meltem_ventilation/subscribe_room_overview",
      fallbackType: "meltem_ventilation/room_overview",
      getParams: () => this._wsParams(),
      getWatchKey: () => this._watchKey(),
    });
  }

  override connectedCallback(): void {
    super.connectedCallback();
    // Estimate ha-card content-box width (minus default 16px inline padding per side)
    // before the first render so narrow mobile viewports avoid a one-frame wide-SVG flash.
    const hostW = this.clientWidth;
    if (Number.isFinite(hostW) && hostW > 0) {
      this._isNarrow = Math.max(0, hostW - 32) <= 420;
    }
    if (typeof IntersectionObserver !== "undefined" && !this._intersectionObserver) {
      this._intersectionObserver = new IntersectionObserver((entries) => {
        const entry = entries[entries.length - 1];
        if (entry) {
          this._isOffscreen = !entry.isIntersecting;
        }
      });
      this._intersectionObserver.observe(this);
    }
    this._syncCardObserver();
  }

  override updated(): void {
    this._syncCardObserver();
  }

  override disconnectedCallback(): void {
    this._resizeObserver?.disconnect();
    this._resizeObserver = null;
    this._observedCard = null;
    this._intersectionObserver?.disconnect();
    this._intersectionObserver = null;
    this._isOffscreen = false;
    super.disconnectedCallback();
  }

  /**
   * Observe `<ha-card>`'s content-box width so `_isNarrow` matches
   * `@container (max-width: 420px)` on `ha-card` pixel-for-pixel across all
   * card widths (including 421–454 px).
   */
  private _syncCardObserver(): void {
    const card = this.renderRoot.querySelector("ha-card");
    if (!card || card === this._observedCard) return;

    if (typeof ResizeObserver === "undefined") {
      this._observedCard = card;
      return;
    }

    if (!this._resizeObserver) {
      this._resizeObserver = new ResizeObserver((entries) => {
        const width = entries[entries.length - 1]?.contentRect.width ?? 0;
        if (width > 0) {
          this._isNarrow = width <= 420;
        }
      });
    } else if (this._observedCard) {
      this._resizeObserver.unobserve(this._observedCard);
    }
    this._resizeObserver.observe(card);
    this._observedCard = card;
  }

  static getStubConfig(): Record<string, unknown> {
    return cardMeta("meltem-heat-recovery-card").stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return cardMeta("meltem-heat-recovery-card").configForm?.() ?? {};
  }

  setConfig(config: HrvCardConfig | null | undefined): void {
    const raw = config && typeof config === "object" ? (config as Record<string, unknown>) : {};
    const prevUnit = this._config.unit ?? "";
    const prevEntity = this._config.entity ?? "";
    const normalized: HrvCardConfig = {
      type: typeof raw.type === "string" ? raw.type : undefined,
      unit: _normalizeRef(raw.unit),
      entity: _normalizeRef(raw.entity),
      language: typeof raw.language === "string" ? raw.language.trim() || undefined : undefined,
      show_header: typeof raw.show_header === "boolean" ? raw.show_header : undefined,
      show_unit_badge: typeof raw.show_unit_badge === "boolean" ? raw.show_unit_badge : undefined,
      room_navigation_enabled:
        typeof raw.room_navigation_enabled === "boolean" ? raw.room_navigation_enabled : undefined,
      chart_sync_enabled:
        typeof raw.chart_sync_enabled === "boolean" ? raw.chart_sync_enabled : undefined,
    };
    this._config = normalized;
    const targetChanged =
      (this._config.unit ?? "") !== prevUnit || (this._config.entity ?? "") !== prevEntity;
    this._widget.resetForConfig(targetChanged);
  }

  set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  getCardSize(): number {
    return resolveCardSize(cardMeta("meltem-heat-recovery-card"));
  }

  getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(cardMeta("meltem-heat-recovery-card"));
  }

  private _wsParams(): Record<string, unknown> {
    const params: Record<string, unknown> = {
      language: resolveCardLang(this._widget.hass, this._config.language),
    };
    if (this._config.unit) {
      params.unit = this._config.unit;
    }
    if (this._config.entity) {
      params.entity_id = this._config.entity;
    }
    return params;
  }

  private _watchKey(): string {
    const states = this._widget.hass?.states;
    const data = this._widget.data;
    if (!states || !data?.found) return "";
    const keys = [
      data.entities.connectivity,
      data.entities.outdoor_air_temperature,
      data.entities.supply_air_temperature,
      data.entities.extract_air_temperature,
      data.entities.exhaust_temperature,
      data.entities.supply_air_flow,
      data.entities.extract_air_flow,
      data.entities.supply_level,
      data.entities.extract_level,
      data.entities.humidity_supply_air,
      data.entities.humidity_extract_air,
      data.entities.absolute_humidity_supply_air,
      data.entities.absolute_humidity_extract_air,
      data.entities.dehumidification_possible,
      data.entities.frost_protection_active,
      data.entities.heat_recovery_efficiency,
      data.entities.heat_recovery_power,
      data.entities.heat_recovery_energy,
      data.entities.heat_loss_power,
      data.entities.heat_loss_energy,
    ].filter((id): id is string => Boolean(id));
    return keys
      .map((id) => `${id}:${states[id]?.state ?? ""}:${states[id]?.last_updated ?? ""}`)
      .join("|");
  }

  private _lang(): string {
    if (this._config.language) return this._config.language;
    const hassLang = this._widget.hass?.locale?.language || this._widget.hass?.language;
    return hassLang || this._widget.data?.language || "en";
  }

  private _focusClimateChart(unitKey: string): void {
    if (typeof window === "undefined") return;
    window.dispatchEvent(
      new CustomEvent(CLIMATE_CHART_SELECT_UNIT_EVENT, {
        detail: { unitKey, scroll: true },
      }),
    );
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
    const tempText = formatTemperature(opts.temp, 1, opts.lang, opts.tempUnit);
    const subParts: string[] = [];
    if (typeof opts.humidity === "number" && Number.isFinite(opts.humidity)) {
      subParts.push(formatPercent(opts.humidity, 0, opts.lang));
    }
    if (opts.showFlow && typeof opts.flow === "number" && Number.isFinite(opts.flow)) {
      subParts.push(`${opts.flow}\u00a0${opts.m3hUnit}`);
    }
    const content = html`
      <span class="mv-hrv-node-head">
        <span class="mv-hrv-node-head-main">
          <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
          <span>${opts.label}</span>
        </span>
        ${
          opts.entityId
            ? html`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`
            : nothing
        }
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

    const cls = `mv-hrv-node ${opts.areaClass} ${opts.idle ? "is-idle" : ""}`;
    if (opts.entityId) {
      const targetId = opts.entityId;
      return html`
        <button type="button" class=${cls} @click=${() => dispatchMoreInfo(this, targetId)}>
          ${content}
        </button>
      `;
    }
    return html`<div class=${cls}>${content}</div>`;
  }

  private _renderKpiTile(opts: {
    entityId?: string;
    extraClass?: string;
    ariaLabel?: string;
    content: TemplateResult;
  }): TemplateResult {
    const cls = opts.extraClass ? `mv-kpi-tile ${opts.extraClass}` : "mv-kpi-tile";
    if (opts.entityId) {
      const targetId = opts.entityId;
      return html`
        <button
          type="button"
          class=${cls}
          aria-label=${opts.ariaLabel || nothing}
          @click=${() => dispatchMoreInfo(this, targetId)}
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
      primaryText = `${formatDecimal(powerVal, 0, opts.lang)} W`;
    } else if (energyVal !== null) {
      primaryText = `${formatDecimal(energyVal, 1, opts.lang)} kWh`;
    } else {
      return nothing;
    }

    const targetEntity =
      powerVal !== null
        ? (opts.powerEntity ?? opts.energyEntity)
        : (opts.energyEntity ?? opts.powerEntity);

    return this._renderKpiTile({
      entityId: targetEntity,
      content: html`
        <span class="mv-hrv-kpi-head">
          <span class="mv-hrv-kpi-head-main">
            <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
            <span>${opts.label}</span>
          </span>
          ${
            targetEntity
              ? html`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`
              : nothing
          }
        </span>
        <span class="mv-kpi-val">${primaryText}</span>
        ${
          powerVal !== null && energyVal !== null
            ? html`
                <span class="mv-hrv-kpi-sub">
                  ${formatDecimal(energyVal, 1, opts.lang)} kWh
                </span>
              `
            : nothing
        }
      `,
    });
  }

  private _renderKpis(data: RoomOverviewPayload, tempUnit: string): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const labels = resolveCardLabels(HRV_CARD_I18N, lang);
    const tempGain = computeTempGain(data);
    const supplyRoomDelta = computeSupplyRoomDelta(data);
    const isCooling = tempGain !== null && tempGain < 0;
    const tempGainLabel = isCooling ? common.temp_cooling : common.temp_gain;
    const tempGainText = tempGain !== null ? formatSignedTemp(tempGain, lang, tempUnit) : "—";
    const dehumDelta = computeDehumidifyDelta(data);
    const dehumStatus = data.dehumidification_possible;
    const dehumTooltip =
      dehumStatus !== null &&
      typeof data.absolute_humidity_supply_air === "number" &&
      Number.isFinite(data.absolute_humidity_supply_air) &&
      typeof data.absolute_humidity_extract_air === "number" &&
      Number.isFinite(data.absolute_humidity_extract_air)
        ? (dehumStatus ? common.dehumidify_tooltip_yes : common.dehumidify_tooltip_no)
            .replaceAll("{supply}", formatDecimal(data.absolute_humidity_supply_air, 1, lang))
            .replaceAll("{extract}", formatDecimal(data.absolute_humidity_extract_air, 1, lang))
        : "";
    const dehumStatusText =
      dehumStatus === true
        ? labels.dehumidify_yes
        : dehumStatus === false
          ? labels.dehumidify_no
          : "—";
    const dehumDeltaLabel =
      dehumDelta !== null ? formatDehumidifyDeltaLabel(dehumDelta, labels, lang) : "";

    const tempEntity =
      data.entities.supply_air_temperature ?? data.entities.outdoor_air_temperature;
    const tempEntityName = data.entities.supply_air_temperature
      ? common.supply
      : common.outdoor_air;
    const tempAriaLabel = tempEntity
      ? labels.aria_temp_gain_open
          .replaceAll("{label}", tempGainLabel)
          .replaceAll("{value}", tempGainText)
          .replaceAll("{entity}", tempEntityName)
      : undefined;
    const dehumEntity = data.entities.dehumidification_possible;
    const dehumTileClasses = [
      dehumStatus === true ? "is-dehum-yes" : "",
      dehumTooltip ? "has-tip" : "",
    ]
      .filter(Boolean)
      .join(" ");

    return html`
      <div class="mv-kpi-grid mv-hrv-kpis">
        ${this._renderKpiTile({
          entityId: tempEntity,
          ariaLabel: tempAriaLabel,
          content: html`
            <span class="mv-hrv-kpi-head">
              <span class="mv-hrv-kpi-head-main">
                <ha-icon
                  icon=${isCooling ? "mdi:thermometer-minus" : "mdi:thermometer-plus"}
                  aria-hidden="true"
                ></ha-icon>
                <span>${tempGainLabel}</span>
              </span>
              ${
                tempEntity
                  ? html`<ha-icon class="mv-drill-icon" icon="mdi:chevron-right" aria-hidden="true"></ha-icon>`
                  : nothing
              }
            </span>
            <span class="mv-hrv-kpi-row">
              <span class="mv-kpi-val">${tempGainText}</span>
              ${
                supplyRoomDelta !== null
                  ? html`
                      <span class="mv-hrv-kpi-sub">
                        ${labels.kpi_vs_room.replaceAll(
                          "{delta}",
                          formatSignedTemp(supplyRoomDelta, lang, tempUnit),
                        )}
                      </span>
                    `
                  : nothing
              }
            </span>
          `,
        })}

        <div class="mv-hrv-kpi-tile-wrap">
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
          label: labels.kpi_recovery_power,
          powerW: data.heat_recovery_power_w,
          energyKwh: data.heat_recovery_energy_kwh,
          powerEntity: data.entities.heat_recovery_power,
          energyEntity: data.entities.heat_recovery_energy,
          lang,
        })}

        ${this._renderThermalKpi({
          icon: "mdi:thermometer-minus",
          label: common.heat_loss,
          powerW: data.heat_loss_power_w,
          energyKwh: data.heat_loss_energy_kwh,
          powerEntity: data.entities.heat_loss_power,
          energyEntity: data.entities.heat_loss_energy,
          lang,
        })}
      </div>
    `;
  }

  private _renderExchangerSvg(opts: {
    narrow: boolean;
    paused: boolean;
    ariaSchematic: string;
    gradSupplyId: string;
    gradExtractId: string;
    supplyDur: number | null;
    extractDur: number | null;
  }): TemplateResult {
    const geom = opts.narrow ? _SVG_GEOMETRY.narrow : _SVG_GEOMETRY.wide;
    const supplyIdle = opts.supplyDur === null;
    const extractIdle = opts.extractDur === null;
    const svgCls = `mv-hrv-svg ${opts.narrow ? "is-narrow" : ""} ${opts.paused ? "is-paused" : ""}`;

    return html`
      <svg
        class=${svgCls}
        viewBox=${geom.viewBox}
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
            <stop offset="0%" stop-color="var(--mv-outdoor-color, #26a69a)" />
            <stop offset="100%" stop-color="var(--mv-supply-color, #0288d1)" />
          </linearGradient>
          <linearGradient
            id=${opts.gradExtractId}
            x1=${geom.extractGrad.x1}
            y1=${geom.extractGrad.y1}
            x2=${geom.extractGrad.x2}
            y2=${geom.extractGrad.y2}
          >
            <stop offset="0%" stop-color="var(--mv-extract-color, #f57c00)" />
            <stop offset="100%" stop-color="var(--mv-exhaust-color, #78909c)" />
          </linearGradient>
        </defs>

        <path class="mv-hrv-box" d=${geom.boxPath} />
        ${geom.fins.map(
          (l) => svg`<line class="mv-hrv-fin" x1=${l.x1} y1=${l.y1} x2=${l.x2} y2=${l.y2} />`,
        )}
        ${geom.ports.map(
          (l) => svg`<line class="mv-hrv-port" x1=${l.x1} y1=${l.y1} x2=${l.x2} y2=${l.y2} />`,
        )}

        <path
          class="mv-hrv-track ${extractIdle ? "is-idle" : ""}"
          d=${geom.extractPath}
          stroke=${`url(#${opts.gradExtractId})`}
        />
        <path
          class="mv-hrv-arrow is-extract is-entry ${extractIdle ? "is-idle" : ""}"
          d=${geom.extractEntryArrow}
        />
        <path
          class="mv-hrv-arrow is-extract ${extractIdle ? "is-idle" : ""}"
          d=${geom.extractArrow}
        />
        ${
          opts.extractDur !== null
            ? svg`
                <path
                  class="mv-hrv-stream-flow is-extract"
                  d=${geom.extractPath}
                  stroke=${`url(#${opts.gradExtractId})`}
                  style=${`--mv-flow-dur: ${opts.extractDur}s`}
                />
              `
            : nothing
        }

        <path
          class="mv-hrv-track ${supplyIdle ? "is-idle" : ""}"
          d=${geom.supplyPath}
          stroke=${`url(#${opts.gradSupplyId})`}
        />
        <path
          class="mv-hrv-arrow is-supply is-entry ${supplyIdle ? "is-idle" : ""}"
          d=${geom.supplyEntryArrow}
        />
        <path
          class="mv-hrv-arrow is-supply ${supplyIdle ? "is-idle" : ""}"
          d=${geom.supplyArrow}
        />
        ${
          opts.supplyDur !== null
            ? svg`
                <path
                  class="mv-hrv-stream-flow is-supply"
                  d=${geom.supplyPath}
                  stroke=${`url(#${opts.gradSupplyId})`}
                  style=${`--mv-flow-dur: ${opts.supplyDur}s`}
                />
              `
            : nothing
        }
      </svg>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const labels = resolveCardLabels(HRV_CARD_I18N, lang);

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
        <ha-card class="is-chrome-state" aria-busy="true" aria-label=${common.loading}>
          ${renderCardSkeleton([20, 120, 42], common.loading)}
        </ha-card>
      `;
    }

    if (!data.found) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(common.unit_not_found, "mdi:swap-horizontal-circle-outline")}
        </ha-card>
      `;
    }

    if (!data.supports_hrv) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(labels.unsupported, "mdi:information-outline")}
        </ha-card>
      `;
    }

    const showHeader = this._config.show_header !== false;
    const showUnitBadge = this._config.show_unit_badge !== false;
    const tone = computeHrvCardTone(data);
    const flowMode = computeHrvFlowMode(data);
    const { supply, extract } = schematicAirflows(data);
    const balancedFlow = flowMode === "balanced" ? supply : null;
    const flowBadge = hrvFlowModeBadge(flowMode, labels, common, balancedFlow, common.m3h_unit);
    const showNodeFlow = flowMode !== "balanced";
    const supplyDur = flowAnimationDurationSeconds(supply, data.max_airflow);
    const extractDur = flowAnimationDurationSeconds(extract, data.max_airflow);
    const supplyIdle = supplyDur === null;
    const extractIdle = extractDur === null;

    const gradSupplyId = `mv-hrv-sup-${this._svgUid}`;
    const gradExtractId = `mv-hrv-ext-${this._svgUid}`;
    const eff =
      typeof data.heat_recovery_efficiency === "number" &&
      Number.isFinite(data.heat_recovery_efficiency)
        ? data.heat_recovery_efficiency
        : null;
    const hrvVal = eff !== null ? formatPercent(eff, 0, lang) : "—";
    const coreSub =
      eff === null ? hrvCoreSubLabel(data.heat_recovery_status, labels, data.available) : "";
    const isGoodHrv = eff !== null && Math.round(eff) >= 70;
    const hrvTip = hrvExplanationText(data.heat_recovery_status, labels, common, data.available);
    const hrvEntity = data.entities.heat_recovery_efficiency;
    const tempUnit = resolveTemperatureUnit(
      this._widget.hass,
      data.entities.extract_air_temperature ??
        data.entities.supply_air_temperature ??
        data.entities.outdoor_air_temperature,
    );
    const ariaSchematic = buildSchematicAriaLabel(data, labels, lang, tempUnit);

    const showOfflineAlert = !data.available && !showHeader;
    const showFrostAlert = data.frost_protection_active === true;
    const hasAlerts = showOfflineAlert || showFrostAlert;
    const canNavigateRoom =
      this._config.room_navigation_enabled === true && Boolean(data.navigation_path);
    const showChartSync = this._config.chart_sync_enabled === true && Boolean(data.unit_key);

    return html`
      <ha-card class="tone-${tone}">
        ${
          showHeader
            ? html`
                <div class="mv-card-header">
                  <span class="mv-card-title">
                    <ha-icon icon="mdi:swap-horizontal-circle-outline" aria-hidden="true"></ha-icon>
                    <span>${common.heat_recovery}</span>
                    ${
                      showUnitBadge && data.name
                        ? canNavigateRoom
                          ? html`
                              <button
                                type="button"
                                class="mv-chip is-compact mv-hrv-unit-pill"
                                aria-label=${common.open_room.replaceAll("{unit}", data.name)}
                                @click=${() => navigateToLovelacePath(data.navigation_path)}
                              >
                                <span class="mv-chip-truncate">${data.name}</span>
                                <ha-icon
                                  class="mv-drill-icon"
                                  icon="mdi:chevron-right"
                                  aria-hidden="true"
                                ></ha-icon>
                              </button>
                            `
                          : html`<span class="mv-chip is-compact mv-hrv-unit-pill"
                              ><span class="mv-chip-truncate">${data.name}</span></span
                            >`
                        : nothing
                    }
                  </span>
                  <span class="mv-hrv-header-actions">
                    ${
                      showChartSync && data.unit_key
                        ? html`
                            <button
                              type="button"
                              class="mv-icon-btn mv-hrv-chart-btn"
                              aria-label=${labels.show_in_chart.replaceAll("{unit}", data.name)}
                              title=${labels.show_in_chart.replaceAll("{unit}", data.name)}
                              @click=${() => this._focusClimateChart(data.unit_key!)}
                            >
                              <ha-icon icon="mdi:chart-areaspline" aria-hidden="true"></ha-icon>
                            </button>
                          `
                        : nothing
                    }
                    <span
                      class="mv-chip ${flowBadge.tone === "neutral" ? "" : `is-${flowBadge.tone}`}"
                    >
                      <ha-icon icon=${flowBadge.icon} aria-hidden="true"></ha-icon>
                      <span>${flowBadge.label}</span>
                    </span>
                  </span>
                </div>
              `
            : nothing
        }

        <div class="mv-stack">
          ${renderPostLoadErrorBanner(this._widget.error, common.retry, this._widget.retry)}

          <div
            class="mv-alert-stack ${hasAlerts ? "" : "is-empty"}"
            role="status"
            aria-live="polite"
          >
            ${
              showOfflineAlert
                ? html`
                    <div class="mv-alert-row sev-error">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:lan-disconnect"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">${common.unavailable}</span>
                        <span class="mv-alert-row-detail">${labels.status_unavailable}</span>
                      </div>
                    </div>
                  `
                : nothing
            }
            ${
              showFrostAlert
                ? html`
                    <div class="mv-alert-row sev-warning">
                      <ha-icon
                        class="mv-alert-row-icon"
                        icon="mdi:snowflake-alert"
                        aria-hidden="true"
                      ></ha-icon>
                      <div class="mv-alert-row-text">
                        <span class="mv-alert-row-title">${labels.frost_active}</span>
                      </div>
                    </div>
                  `
                : nothing
            }
          </div>

          <div class="mv-hrv-body">
            <div class="mv-hrv-schematic" role="group" aria-label=${common.heat_recovery}>
              <span class="mv-hrv-side-label mv-hrv-side-outside" aria-hidden="true">
                <ha-icon icon="mdi:tree-outline"></ha-icon>
                <span>${labels.side_outside}</span>
              </span>
              <span class="mv-hrv-side-label mv-hrv-side-room" aria-hidden="true">
                <ha-icon icon="mdi:home-outline"></ha-icon>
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
                entityId: data.entities.outdoor_air_temperature,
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
                entityId: data.entities.extract_air_temperature,
                lang,
                m3hUnit: common.m3h_unit,
                tempUnit,
              })}

              <div class="mv-hrv-core">
                ${this._renderExchangerSvg({
                  narrow: this._isNarrow,
                  paused: this._isOffscreen,
                  ariaSchematic,
                  gradSupplyId,
                  gradExtractId,
                  supplyDur,
                  extractDur,
                })}

                <div class="mv-hrv-core-badge-wrap">
                  <div
                    class="mv-hrv-core-badge ${isGoodHrv ? "is-good" : ""} ${hrvTip ? "has-tip" : ""}"
                  >
                    <button
                      type="button"
                      class="mv-hrv-core-btn"
                      ?disabled=${!hrvEntity}
                      @click=${() => {
                        if (hrvEntity) dispatchMoreInfo(this, hrvEntity);
                      }}
                    >
                      <span class="mv-hrv-core-label">${common.hrv}</span>
                      <span class="mv-hrv-core-val">${hrvVal}</span>
                      ${coreSub ? html`<span class="mv-hrv-core-sub">${coreSub}</span>` : nothing}
                    </button>
                    ${
                      hrvTip
                        ? html`<mv-tooltip .text=${hrvTip} .label=${common.hrv}></mv-tooltip>`
                        : nothing
                    }
                  </div>
                </div>
              </div>

              ${this._renderStreamNode({
                areaClass: "mv-hrv-node-exhaust",
                icon: "mdi:arrow-left-circle-outline",
                label: common.exhaust,
                temp: data.exhaust_temperature,
                flow: extract,
                showFlow: showNodeFlow,
                idle: extractIdle,
                entityId: data.entities.exhaust_temperature,
                lang,
                m3hUnit: common.m3h_unit,
                tempUnit,
              })}

              ${this._renderStreamNode({
                areaClass: "mv-hrv-node-supply",
                icon: "mdi:fan",
                label: common.supply,
                temp: data.supply_air_temperature,
                humidity: data.humidity_supply_air,
                flow: supply,
                showFlow: showNodeFlow,
                idle: supplyIdle,
                entityId: data.entities.supply_air_temperature,
                lang,
                m3hUnit: common.m3h_unit,
                tempUnit,
              })}
            </div>

            ${this._renderKpis(data, tempUnit)}
          </div>
        </div>
      </ha-card>
    `;
  }
}
