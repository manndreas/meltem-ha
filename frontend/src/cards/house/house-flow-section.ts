/**
 * Stateless header, alerts, cross-ventilation banner, house airflow schematic,
 * balance readout, thermal chips, and empty-gateway templates for
 * `custom:meltem-house-control-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import type { AlertItemPayload, HouseOverviewPayload } from "../../generated/ws_types.ts";
import {
  formatDashSep,
  formatDecimal,
  formatPercent,
  formatTemperature,
  isFiniteNumber,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  renderAlertRow,
  renderCardHeader,
  renderEntityChip,
  renderLiveRegion,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import {
  computeHouseFlowAnimationRates,
  computeImbalanceStrokeWidths,
  formatCrossVentSideBreakdown,
  type HouseFlowAnimationRates,
} from "../house_flow/house-flow-logic.ts";
import { renderHouseFlowSvg } from "../house_flow/house-flow-svg.ts";
import {
  canNavigateRoom,
  DEFAULT_BALANCED_RETURN_AIRFLOW,
  dispatchMoreInfo,
  interpolateTemplate,
  navigateToLovelacePath,
} from "../shared.ts";
import {
  areMissingTotalsInitializingOnly,
  type CommonLabels,
  computeBalanceGauge,
  computeEffectiveHouseTotals,
  computeHouseAirflowCapacity,
  computeHouseFilterSoon,
  computeHouseIconBadgeTone,
  computeHouseSensorState,
  computeHouseStatusPill,
  type HouseLabels,
  hasSensorCapableUnits,
  resolveHouseAirflowCap,
  sortHouseAlerts,
} from "./house-logic.ts";

export const HOUSE_COLLAPSED_ALERT_LIMIT = 2;
const _MAINTENANCE_VIEW_PATH = "maintenance";

export function renderHouseEmptyGateway(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly showHeader: boolean;
  readonly allowRoomNav: boolean;
  readonly error: string | null;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly onRetryLoad: () => void;
}): TemplateResult {
  const { host, data, showHeader, allowRoomNav, error, house, common, onRetryLoad } = opts;
  const canNavMaintenance = canNavigateRoom(_MAINTENANCE_VIEW_PATH, allowRoomNav);
  return html`
    <ha-card>
      ${
        !showHeader
          ? nothing
          : renderCardHeader({
              icon:
                data.gateway_connected === false
                  ? "mdi:lan-disconnect"
                  : "mdi:home-thermometer-outline",
              badgeTone: data.gateway_connected === false ? "error" : "info",
              title: house.title,
              heading: true,
            })
      }
      <div class="mv-stack">
        ${renderPostLoadErrorBanner(error, common.retry, onRetryLoad)}
        <div class="mv-house-empty-gateway" role="status">
          <div class="mv-house-empty-head">
            <ha-icon icon="mdi:radio-tower" aria-hidden="true"></ha-icon>
            <h3 class="mv-house-empty-title">${house.empty_gateway_title}</h3>
          </div>
          <p class="mv-house-empty-body">${house.empty_gateway_body}</p>
          ${
            canNavMaintenance
              ? html`
                  <button
                    type="button"
                    class="mv-btn-primary"
                    @click=${() => navigateToLovelacePath(_MAINTENANCE_VIEW_PATH, { host })}
                  >
                    <ha-icon icon="mdi:wrench-cog" aria-hidden="true"></ha-icon>
                    <span>${house.empty_gateway_open_system}</span>
                  </button>
                `
              : nothing
          }
        </div>
      </div>
    </ha-card>
  `;
}

export function renderHouseHeader(opts: {
  readonly host: HTMLElement;
  readonly hass: HomeAssistant | null | undefined;
  readonly data: HouseOverviewPayload;
  readonly showHeader: boolean;
  readonly allowRoomNav: boolean;
  readonly lang: string;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
}): TemplateResult | typeof nothing {
  const { host, hass, data, showHeader, allowRoomNav, lang, house, common } = opts;
  if (!showHeader) return nothing;
  const statusPill = computeHouseStatusPill(data, house, common);
  const filterSoon = computeHouseFilterSoon(data, house, common, lang);
  const outdoorTemp = data.outdoor_air_temperature;
  const outdoorEntity = data.outdoor_temperature_entity_id;
  const outdoorLabel = isFiniteNumber(outdoorTemp)
    ? interpolateTemplate(common.outdoor_temp_chip, {
        temp: formatTemperature(outdoorTemp, 1, lang, resolveTemperatureUnit(hass, outdoorEntity)),
      })
    : null;
  const canNavMaintenance = canNavigateRoom(_MAINTENANCE_VIEW_PATH, allowRoomNav);

  return renderCardHeader({
    icon: data.gateway_connected === false ? "mdi:lan-disconnect" : "mdi:home-thermometer-outline",
    badgeTone: computeHouseIconBadgeTone(data),
    title: house.title,
    heading: true,
    trailing: html`
      <span class="mv-house-header-end">
        ${
          outdoorLabel !== null
            ? renderEntityChip(host, {
                icon: "mdi:thermometer",
                label: outdoorLabel,
                entityId: outdoorEntity,
              })
            : nothing
        }
        ${
          filterSoon !== null
            ? renderEntityChip(host, {
                icon: "mdi:air-filter",
                label: filterSoon.label,
                tone: "warn",
                title: filterSoon.tooltip,
                onClick: canNavigateRoom(filterSoon.navigationPath, allowRoomNav)
                  ? () => navigateToLovelacePath(filterSoon.navigationPath, { host })
                  : undefined,
              })
            : nothing
        }
        ${renderEntityChip(host, {
          icon: statusPill.icon,
          label: statusPill.label,
          tone: statusPill.tone,
          muted: statusPill.tone === "subtle" || statusPill.tone === "muted",
          onClick: canNavMaintenance
            ? () => navigateToLovelacePath(_MAINTENANCE_VIEW_PATH, { host })
            : undefined,
          entityId: canNavMaintenance ? undefined : data.gateway_entities.gateway_connectivity,
        })}
      </span>
    `,
  });
}

export function renderHouseAlerts(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly alerts: readonly AlertItemPayload[];
  readonly allowRoomNav: boolean;
  readonly compactAlerts: boolean;
  readonly alertsExpanded: boolean;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly lang: string;
  readonly onToggleExpanded: (expanded: boolean) => void;
}): TemplateResult {
  const {
    host,
    data,
    alerts,
    allowRoomNav,
    compactAlerts,
    alertsExpanded,
    house,
    common,
    lang,
    onToggleExpanded,
  } = opts;
  const sorted = alerts.length > 0 ? sortHouseAlerts(alerts) : [];

  if (compactAlerts && sorted.length > 0 && !alertsExpanded) {
    const top = sorted[0];
    const topSeverity =
      top.severity === "error" || top.severity === "warning" ? top.severity : "info";
    const topIcon =
      topSeverity === "error"
        ? "mdi:alert-circle-outline"
        : topSeverity === "warning"
          ? "mdi:alert-outline"
          : "mdi:information-outline";
    const summaryText = interpolateTemplate(
      sorted.length === 1 ? house.alerts_summary_one : house.alerts_summary_many,
      { count: sorted.length, first: top.title },
    );
    return html`
      <div class="mv-alert-stack" role="status" aria-live="polite">
        <button
          type="button"
          class="mv-alert-row sev-${topSeverity} mv-house-alerts-summary"
          aria-expanded="false"
          @click=${() => onToggleExpanded(true)}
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

  const visible = alertsExpanded ? sorted : sorted.slice(0, HOUSE_COLLAPSED_ALERT_LIMIT);
  const hiddenCount = sorted.length - visible.length;
  const showCollapseToggle =
    sorted.length > HOUSE_COLLAPSED_ALERT_LIMIT ||
    (compactAlerts && sorted.length > 0 && alertsExpanded);

  return html`
    <div
      class="mv-alert-stack ${sorted.length === 0 ? "is-empty" : ""}"
      role="status"
      aria-live="polite"
    >
      ${visible.map((alert) => {
        const actionLabel = `${common.open_details}${formatDashSep(lang)}${alert.title}`;
        const rawNavPath =
          alert.navigation_path ??
          (alert.code === "gateway_offline" ? _MAINTENANCE_VIEW_PATH : null);
        const navPath = canNavigateRoom(rawNavPath, allowRoomNav) ? rawNavPath : null;
        const entityId =
          alert.entity_id?.trim() ||
          (alert.code === "gateway_offline"
            ? data.gateway_entities.gateway_connectivity?.trim() || ""
            : "");
        const action = navPath
          ? html`
              <button
                type="button"
                class="mv-icon-btn mv-house-alert-action"
                aria-label=${actionLabel}
                @click=${() => navigateToLovelacePath(navPath, { host })}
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
                  @click=${() => dispatchMoreInfo(host, entityId)}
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
                aria-expanded=${alertsExpanded ? "true" : "false"}
                @click=${() => onToggleExpanded(!alertsExpanded)}
              >
                ${
                  alertsExpanded
                    ? house.alerts_less
                    : interpolateTemplate(house.alerts_more, { count: hiddenCount })
                }
              </button>
            `
          : nothing
      }
    </div>
  `;
}

export function renderHouseCrossVentBanner(opts: {
  readonly data: HouseOverviewPayload;
  readonly busy: boolean;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
  readonly controlsDisabled: boolean;
  readonly baseDisabled: boolean;
  readonly onReturnBalanced: (returnFlow: number) => void;
  readonly onReturnSensor: (returnFlow: number) => void;
}): TemplateResult {
  const {
    data,
    busy,
    house,
    common,
    controlsDisabled,
    baseDisabled,
    onReturnBalanced,
    onReturnSensor,
  } = opts;
  const cv = data.active_cross_ventilation;
  if (!cv.active) {
    return renderLiveRegion({
      content: nothing,
      role: "status",
      politeness: "polite",
      extraClass: "mv-house-cv-live",
    });
  }
  const cap = resolveHouseAirflowCap(data);
  const returnFlow = Math.min(cap, DEFAULT_BALANCED_RETURN_AIRFLOW);
  const showSensor = hasSensorCapableUnits(data);
  const sensorState = computeHouseSensorState(data);
  const promoteSensor = showSensor && sensorState.allUnitsCapable;
  const sensorBannerDisabled = baseDisabled || sensorState.onlineCapableCount === 0;
  const compactFlowText = `↑ ${Math.round(cv.supply_flow)} · ↓ ${Math.round(cv.extract_flow)}\u00a0${common.m3h_unit}`;

  const balancedBtn = html`
    <button
      type="button"
      class=${promoteSensor ? "mv-btn-secondary" : "mv-btn-tonal"}
      data-action="return-balanced"
      ?disabled=${controlsDisabled}
      aria-busy=${busy ? "true" : nothing}
      @click=${() => onReturnBalanced(returnFlow)}
    >
      <ha-icon icon="mdi:scale-balance" aria-hidden="true"></ha-icon>
      <span>${interpolateTemplate(house.cross_vent_return, { value: returnFlow })}</span>
    </button>
  `;

  const sensorBtn = showSensor
    ? html`
        <button
          type="button"
          class=${promoteSensor ? "mv-btn-tonal" : "mv-btn-secondary"}
          data-action="return-sensor"
          ?disabled=${sensorBannerDisabled}
          aria-busy=${busy ? "true" : nothing}
          @click=${() => onReturnSensor(returnFlow)}
        >
          <ha-icon icon="mdi:fan-auto" aria-hidden="true"></ha-icon>
          <span>${common.sensor_control}</span>
        </button>
      `
    : nothing;

  return renderLiveRegion({
    role: "status",
    politeness: "polite",
    extraClass: "mv-house-cv-live",
    content: html`
      <div class="mv-cross-banner">
        <div class="mv-cross-banner-info">
          <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
          <div class="mv-cross-banner-text">
            <span class="mv-cross-banner-title">${common.cross_vent_active}</span>
            <span class="mv-cross-banner-flow">${compactFlowText}</span>
          </div>
        </div>
        <div class="mv-cross-banner-actions">
          ${promoteSensor ? html`${balancedBtn}${sensorBtn}` : html`${sensorBtn}${balancedBtn}`}
        </div>
      </div>
    `,
  });
}

function _renderFlowStreamCell(opts: {
  readonly host: HTMLElement;
  readonly stream: "supply" | "extract";
  readonly icon: string;
  readonly label: string;
  readonly flow: number | null;
  readonly partialCountText: string | null;
  readonly pct: number | null;
  readonly maxTotalAirflow: number;
  readonly sideBreakdown: string | null;
  readonly entityId: string | undefined;
  readonly initializing?: boolean;
  readonly lang: string;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
}): TemplateResult {
  const knownFlow = isFiniteNumber(opts.flow) ? opts.flow : null;
  const pctText = opts.pct !== null ? formatPercent(opts.pct, 0, opts.lang) : null;
  const capTip =
    pctText !== null && opts.maxTotalAirflow > 0
      ? interpolateTemplate(opts.house.capacity_tooltip, {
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
                <span class="mv-sr-only">${opts.initializing ? opts.common.initializing : opts.common.unavailable}</span>
              `
        }
      </span>
      ${
        knownFlow !== null && opts.partialCountText !== null
          ? html`<span class="mv-flow-partial">(${opts.partialCountText})</span>`
          : nothing
      }
    </span>
    ${
      opts.sideBreakdown !== null || capTip !== null
        ? html`
            <span class="mv-flow-meta-wrap">
              ${
                opts.sideBreakdown !== null
                  ? html`
                      <span class="mv-flow-meta" title=${opts.sideBreakdown}
                        >${opts.sideBreakdown}</span
                      >
                      ${capTip !== null ? html`<span class="mv-sr-only">${capTip}</span>` : nothing}
                    `
                  : html`
                      <span class="mv-flow-meta" aria-hidden="true">${pctText}</span>
                      <span class="mv-sr-only">${capTip}</span>
                    `
              }
            </span>
          `
        : nothing
    }
  `;
  const entityId = opts.entityId?.trim() || "";
  const cellClass = `mv-flow-cell is-${opts.stream}`;
  if (entityId) {
    return html`
      <button
        type="button"
        class=${cellClass}
        title=${capTip ?? nothing}
        @click=${() => dispatchMoreInfo(opts.host, entityId)}
      >
        ${content}
      </button>
    `;
  }
  return html`<div class=${cellClass} title=${capTip ?? nothing}>${content}</div>`;
}

export function renderHouseFlowKpis(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly svgUid: number;
  readonly animPaused: boolean;
  readonly lang: string;
  readonly house: HouseLabels;
  readonly common: CommonLabels;
}): { readonly template: TemplateResult; readonly flowRates: HouseFlowAnimationRates } {
  const { host, data, svgUid, animPaused, lang, house, common } = opts;
  const gw = data.gateway_entities;
  const totals = computeEffectiveHouseTotals(data);
  const gauge = computeBalanceGauge(data, house, common);
  const capacity = computeHouseAirflowCapacity(data);
  const balanceEntityId = gw.gateway_airflow_delta?.trim() || "";
  const isCrossVent = data.active_cross_ventilation.active;
  const isCrossVentUnbalanced = isCrossVent && gauge.known && gauge.direction !== "balanced";
  const canAnimate =
    data.gateway_connected !== false &&
    data.available_unit_count > 0 &&
    (totals.complete || totals.partial);
  const houseMax =
    capacity.maxTotalAirflow > 0
      ? capacity.maxTotalAirflow
      : resolveHouseAirflowCap(data) * Math.max(1, data.configured_unit_count);
  const flowRates = computeHouseFlowAnimationRates({
    supplyFlow: totals.supply,
    extractFlow: totals.extract,
    supplyMax: houseMax,
    extractMax: houseMax,
    active: canAnimate,
  });
  const { supplyWidth, extractWidth } = computeImbalanceStrokeWidths(
    totals.supply,
    totals.extract,
    isCrossVentUnbalanced,
  );
  const houseSvg = renderHouseFlowSvg({
    uid: svgUid,
    variant: "overview",
    crossVent: isCrossVent,
    unbalanced: isCrossVentUnbalanced,
    supplyActive: flowRates.supplyRate > 0,
    extractActive: flowRates.extractRate > 0,
    interiorActive: flowRates.interiorRate > 0,
    supplyWidth,
    extractWidth,
    paused: animPaused,
  });
  const supplyBreakdown = isCrossVent
    ? formatCrossVentSideBreakdown(
        data.units,
        "supply",
        data.active_cross_ventilation.supply_units,
        lang,
      )
    : null;
  const extractBreakdown = isCrossVent
    ? formatCrossVentSideBreakdown(
        data.units,
        "extract",
        data.active_cross_ventilation.extract_units,
        lang,
      )
    : null;
  const partialCountText = totals.partial
    ? interpolateTemplate(house.partial_totals_count, {
        online: totals.reportingCount,
        total: totals.totalCount,
      })
    : null;

  const renderBalanceTrack = (): TemplateResult => html`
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
  `;

  const isStopped = gauge.known && totals.supply === 0 && totals.extract === 0 && !isCrossVent;
  const pillLabel =
    isCrossVent && gauge.direction === "balanced"
      ? house.cross_vent_studio_btn
      : isStopped
        ? common.mode_off
        : gauge.directionLabel;
  const pillToneClass =
    isCrossVent && gauge.direction === "balanced"
      ? "is-cross"
      : isStopped
        ? "is-off"
        : gauge.direction === "balanced"
          ? "is-balanced"
          : "is-imbalance";

  const initOnlyIncomplete = !totals.complete && areMissingTotalsInitializingOnly(data);

  const renderBalanceCell = (): TemplateResult => {
    if (!totals.complete) {
      const pillBaseLabel = initOnlyIncomplete
        ? house.totals_initializing
        : house.totals_incomplete;
      const incompleteTip = interpolateTemplate(
        initOnlyIncomplete ? house.totals_initializing_tooltip : house.totals_incomplete_tooltip,
        {
          units: data.unknown_units.join(", "),
        },
      );
      const incompleteChipLabel = partialCountText
        ? `${pillBaseLabel} (${partialCountText})`
        : pillBaseLabel;
      return html`
        <div class="mv-flow-cell mv-balance-cell mv-hf-center">
          <span class="mv-hf-stage">
            ${houseSvg}
            <span class="mv-hf-overlay">
              <span class="mv-sr-only">${house.total_balance}</span>
              ${
                gauge.known
                  ? html`
                      <span class="mv-hf-val-row">
                        <span class="mv-hf-val">${gauge.deltaValue}</span>
                        <span class="mv-hf-unit">${common.m3h_unit}</span>
                      </span>
                      <span class="mv-hf-dir ${pillToneClass}" title=${pillLabel}
                        >${pillLabel}</span
                      >
                    `
                  : html`<span class="mv-hf-val is-muted" aria-hidden="true">—</span>`
              }
            </span>
          </span>
          ${gauge.known ? renderBalanceTrack() : nothing}
          ${renderEntityChip(host, {
            label: incompleteChipLabel,
            tone: initOnlyIncomplete ? "" : "warn",
            muted: initOnlyIncomplete,
            compact: true,
            entityId: balanceEntityId || undefined,
            extraClass: "mv-incomplete-wrap",
            tooltip:
              data.unknown_units.length > 0
                ? { text: incompleteTip, label: pillBaseLabel }
                : undefined,
          })}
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
          <span class="mv-hf-dir ${pillToneClass}" title=${pillLabel}>${pillLabel}</span>
        </span>
      </span>
      ${renderBalanceTrack()}
    `;
    if (balanceEntityId) {
      return html`
        <button
          type="button"
          class="mv-flow-cell mv-balance-cell mv-hf-center"
          @click=${() => dispatchMoreInfo(host, balanceEntityId)}
        >
          ${balanceContent}
        </button>
      `;
    }
    return html`<div class="mv-flow-cell mv-balance-cell mv-hf-center">${balanceContent}</div>`;
  };

  return {
    flowRates,
    template: html`
      <div class="mv-house-kpis ${isCrossVent ? "is-crossvent" : ""}">
        <div class="mv-house-kpis-grid">
          ${_renderFlowStreamCell({
            host,
            stream: "supply",
            icon: "mdi:arrow-right-circle-outline",
            label: house.total_supply,
            flow: totals.supply,
            partialCountText,
            pct: capacity.supplyPct,
            maxTotalAirflow: capacity.maxTotalAirflow,
            sideBreakdown: supplyBreakdown,
            entityId: gw.gateway_supply_air_flow,
            initializing: initOnlyIncomplete,
            lang,
            house,
            common,
          })}
          ${renderBalanceCell()}
          ${_renderFlowStreamCell({
            host,
            stream: "extract",
            icon: "mdi:arrow-left-circle-outline",
            label: house.total_extract,
            flow: totals.extract,
            partialCountText,
            pct: capacity.extractPct,
            maxTotalAirflow: capacity.maxTotalAirflow,
            sideBreakdown: extractBreakdown,
            entityId: gw.gateway_extract_air_flow,
            initializing: initOnlyIncomplete,
            lang,
            house,
            common,
          })}
        </div>
      </div>
    `,
  };
}

export function renderHouseThermalChips(opts: {
  readonly host: HTMLElement;
  readonly data: HouseOverviewPayload;
  readonly lang: string;
  readonly common: CommonLabels;
}): TemplateResult | typeof nothing {
  const { host, data, lang, common } = opts;
  const gw = data.gateway_entities;
  const pairs: Array<{
    readonly powerW: number | null;
    readonly energyKwh: number | null;
    readonly icon: string;
    readonly label: string;
    readonly powerEntity: string | undefined;
    readonly energyEntity: string | undefined;
    readonly tone: "ok" | "warn";
  }> = [
    {
      powerW: data.heat_recovery_power_w,
      energyKwh: data.heat_recovery_energy_kwh,
      icon: "mdi:fire-circle",
      label: common.heat_recovery,
      powerEntity: gw.gateway_heat_recovery_power,
      energyEntity: gw.gateway_heat_recovery_energy,
      tone: "ok",
    },
    {
      powerW: data.heat_loss_power_w,
      energyKwh: data.heat_loss_energy_kwh,
      icon: "mdi:thermometer-minus",
      label: common.heat_loss,
      powerEntity: gw.gateway_heat_loss_power,
      energyEntity: gw.gateway_heat_loss_energy,
      tone: "warn",
    },
  ];
  const chips: TemplateResult[] = [];
  for (const pair of pairs) {
    const powerVal = isFiniteNumber(pair.powerW) ? pair.powerW : null;
    const energyVal = isFiniteNumber(pair.energyKwh) ? pair.energyKwh : null;
    if (powerVal === null && energyVal === null) continue;
    const parts: string[] = [];
    if (powerVal !== null) {
      parts.push(`${formatDecimal(powerVal, 0, lang)}\u00a0W`);
    }
    if (energyVal !== null) {
      parts.push(`${formatDecimal(energyVal, 1, lang)}\u00a0kWh`);
    }
    const powerEntity = pair.powerEntity?.trim() || undefined;
    const energyEntity = pair.energyEntity?.trim() || undefined;
    const entityId =
      powerVal !== null ? (powerEntity ?? energyEntity) : (energyEntity ?? powerEntity);
    chips.push(
      renderEntityChip(host, {
        icon: pair.icon,
        label: `${pair.label}: ${parts.join(" · ")}`,
        entityId,
        tone: pair.tone,
      }),
    );
  }
  if (!chips.length) return nothing;
  return html`<div class="mv-thermal-row">${chips}</div>`;
}
