/**
 * Stateless KPI metrics, physics badges, and footer callout templates
 * for `custom:meltem-room-card`.
 */

import { html, nothing, type TemplateResult } from "lit";

import {
  cleanEntityId,
  finiteNumber,
  formatPercent,
  formatTemperature,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import type { HomeAssistant } from "../../types.ts";
import { type ChipToneOption, chipToneClass, renderEntityChip } from "../chrome.ts";
import { co2ChipTone, dispatchMoreInfo } from "../shared.ts";
import type { RoomRenderView } from "./room-controls.ts";
import {
  computeAirChangeRateChip,
  computeMoldRiskChip,
  filterChipTone,
  formatDehumidifyTooltip,
  formatDewPointShort,
  formatHumidityKpiTooltip,
  hrvStatusTooltip,
  humidityMoldTone,
} from "./room-logic.ts";

function _finiteRoundedNonNegative(value: unknown): number | null {
  const finite = finiteNumber(value);
  return finite !== null ? Math.max(0, Math.round(finite)) : null;
}

export function renderRoomEntityMetric(
  host: HTMLElement,
  opts: {
    baseClass: string;
    icon: string;
    label?: string;
    srLabel?: boolean;
    value?: string;
    subValue?: string;
    srStatus?: string;
    entityId?: string;
    tone?: ChipToneOption;
    extraClass?: string;
    title?: string;
    ariaLabel?: string;
  },
): TemplateResult {
  const entityId = cleanEntityId(opts.entityId);
  const title = opts.title?.trim() || "";
  const ariaLabel = opts.ariaLabel?.trim() || "";
  const extraCls = opts.extraClass?.trim() ? ` ${opts.extraClass.trim()}` : "";
  const cls = `${opts.baseClass}${chipToneClass(opts.tone)}${extraCls}`;
  const content = html`
    <ha-icon icon=${opts.icon} aria-hidden="true"></ha-icon>
    ${
      opts.label
        ? opts.srLabel
          ? entityId
            ? nothing
            : html`<span class="mv-sr-only">${opts.label}: </span>`
          : html`<span class="mv-kpi-chip-label">${opts.label}</span>`
        : nothing
    }
    ${opts.value ? html`<span class="mv-kpi-chip-val">${opts.value}</span>` : nothing}
    ${opts.subValue ? html`<span class="mv-kpi-chip-sub">· ${opts.subValue}</span>` : nothing}
    ${!entityId && opts.srStatus ? html`<span class="mv-sr-only"> (${opts.srStatus})</span>` : nothing}
  `;
  if (entityId) {
    return html`
      <button
        type="button"
        class=${cls}
        aria-label=${ariaLabel || nothing}
        title=${title || nothing}
        @click=${() => dispatchMoreInfo(host, entityId)}
      >
        ${content}
      </button>
    `;
  }
  return html`<span class=${cls} title=${title || nothing}>${content}</span>`;
}

function _renderMetricItem(
  host: HTMLElement,
  icon: string,
  label: string,
  value: string,
  entityId: string | undefined,
  tone: ChipToneOption = "neutral",
  title?: string,
  extraClass?: string,
  subValue?: string,
): TemplateResult {
  return renderRoomEntityMetric(host, {
    baseClass: "mv-metric-item mv-kpi-chip",
    icon,
    label,
    value,
    subValue,
    entityId,
    tone,
    extraClass,
    title,
  });
}

function _renderKpiChip(
  host: HTMLElement,
  icon: string,
  label: string,
  value: string,
  entityId: string | undefined,
  tone: ChipToneOption = "neutral",
  title?: string,
  extraClass?: string,
): TemplateResult {
  return renderRoomEntityMetric(host, {
    baseClass: "mv-chip mv-kpi-chip",
    icon,
    label,
    value,
    entityId,
    tone,
    extraClass,
    title,
  });
}

export function renderRoomKpisAndFooter(
  host: HTMLElement,
  hass: HomeAssistant | null | undefined,
  view: RoomRenderView,
): TemplateResult | typeof nothing {
  const { data, room, common, kpiMode, lang, compact } = view;
  const showCoreClimate = kpiMode === "all" || kpiMode === "overview";
  const showHrvKpis = kpiMode === "all";
  const showAqKpis = kpiMode === "all" || kpiMode === "overview" || kpiMode === "air_quality";
  const metrics: TemplateResult[] = [];
  const callouts: TemplateResult[] = [];

  const roomTemp = finiteNumber(data.extract_air_temperature);
  if (showCoreClimate && roomTemp !== null) {
    const roomTempEntity = cleanEntityId(data.entities.extract_air_temperature);
    metrics.push(
      _renderMetricItem(
        host,
        "mdi:home-thermometer-outline",
        common.room,
        formatTemperature(roomTemp, 1, lang, resolveTemperatureUnit(hass, roomTempEntity)),
        roomTempEntity,
      ),
    );
  }

  const supplyTemp = finiteNumber(data.supply_air_temperature);
  if (showHrvKpis && supplyTemp !== null) {
    const supplyTempEntity = cleanEntityId(data.entities.supply_air_temperature);
    metrics.push(
      _renderMetricItem(
        host,
        "mdi:thermometer-lines",
        common.supply,
        formatTemperature(supplyTemp, 1, lang, resolveTemperatureUnit(hass, supplyTempEntity)),
        supplyTempEntity,
      ),
    );
  }

  const outdoorTemp = finiteNumber(data.outdoor_air_temperature);
  if (!compact && showHrvKpis && outdoorTemp !== null) {
    const outdoorTempEntity = cleanEntityId(data.entities.outdoor_air_temperature);
    metrics.push(
      _renderMetricItem(
        host,
        "mdi:thermometer",
        room.kpi_outdoor_temp,
        formatTemperature(outdoorTemp, 1, lang, resolveTemperatureUnit(hass, outdoorTempEntity)),
        outdoorTempEntity,
      ),
    );
  }

  const dewPointEntity = cleanEntityId(data.entities.dew_point_extract_air);
  const dewPointUnit = resolveTemperatureUnit(hass, dewPointEntity);
  const moldRisk = kpiMode !== "none" ? computeMoldRiskChip(data, room, lang, dewPointUnit) : null;
  const suppressCompactElevatedMoldChip = compact && moldRisk?.level === "elevated";
  const humidity = finiteNumber(data.humidity_extract_air);
  if (showCoreClimate && data.supports_humidity && humidity !== null) {
    const baseHumidityTitle = formatHumidityKpiTooltip(
      data.dew_point_extract_air,
      room,
      lang,
      dewPointUnit,
    );
    const humidityTitle = suppressCompactElevatedMoldChip
      ? baseHumidityTitle
        ? `${moldRisk.label}: ${moldRisk.tooltip} (${baseHumidityTitle})`
        : `${moldRisk.label}: ${moldRisk.tooltip}`
      : baseHumidityTitle;
    const dewPointSub = !compact
      ? formatDewPointShort(data.dew_point_extract_air, room, lang, dewPointUnit)
      : null;
    const humidityTone = view.effectiveAvailable
      ? humidityMoldTone(data.mold_risk, data.mold_risk_extract_air_moving)
      : "neutral";
    const humidityIcon =
      humidityTone === "warn" || humidityTone === "error"
        ? "mdi:water-alert-outline"
        : "mdi:water-percent";
    metrics.push(
      _renderMetricItem(
        host,
        humidityIcon,
        common.humidity,
        formatPercent(humidity, 0, lang),
        data.entities.humidity_extract_air,
        humidityTone,
        humidityTitle ?? undefined,
        undefined,
        dewPointSub ?? undefined,
      ),
    );
  }

  const co2Val = _finiteRoundedNonNegative(data.co2_extract_air);
  if (showAqKpis && data.supports_co2 && co2Val !== null) {
    metrics.push(
      _renderMetricItem(
        host,
        "mdi:molecule-co2",
        common.co2,
        `${co2Val}\u00a0ppm`,
        data.entities.co2_extract_air,
        co2ChipTone(co2Val),
      ),
    );
  }

  const supplyVoc = _finiteRoundedNonNegative(data.voc_supply_air);
  const vocVal = supplyVoc ?? _finiteRoundedNonNegative(data.voc_extract_air);
  const vocEnt = supplyVoc !== null ? data.entities.voc_supply_air : data.entities.voc_extract_air;
  if (showAqKpis && data.supports_voc && vocVal !== null) {
    metrics.push(
      _renderMetricItem(host, "mdi:air-purifier", common.voc, `${vocVal}\u00a0ppm`, vocEnt),
    );
  }

  const hrvEff = finiteNumber(data.heat_recovery_efficiency);
  if (showHrvKpis && hrvEff !== null) {
    metrics.push(
      _renderMetricItem(
        host,
        "mdi:swap-horizontal-circle-outline",
        common.hrv,
        formatPercent(hrvEff, 0, lang),
        data.entities.heat_recovery_efficiency,
        Math.round(hrvEff) >= 75 ? "ok" : "neutral",
      ),
    );
  } else if (showHrvKpis && !compact && data.heat_recovery_status !== null) {
    const hrvTip = hrvStatusTooltip(data.heat_recovery_status, room, common);
    if (hrvTip) {
      callouts.push(
        renderEntityChip(host, {
          icon: "mdi:swap-horizontal-circle-outline",
          label: html`
            <span class="mv-kpi-chip-label">${common.hrv}</span>
            <span class="mv-kpi-chip-val">—</span>
          `,
          entityId: data.entities.heat_recovery_efficiency,
          tone: "neutral",
          extraClass: "mv-kpi-chip mv-dehum-wrap",
          tooltip: { text: hrvTip, label: common.hrv },
        }),
      );
    }
  }

  if (showHrvKpis && data.supports_humidity && data.dehumidification_possible === true) {
    const tipText = formatDehumidifyTooltip(data, lang, room.dehumidify_tooltip);
    const dehumChip = renderEntityChip(host, {
      icon: "mdi:water-minus-outline",
      label: html`<span class="mv-kpi-chip-val">${common.dehumidify_possible}</span>`,
      entityId: data.entities.dehumidification_possible,
      tone: "ok",
      extraClass: "mv-kpi-chip mv-dehum-wrap",
      tooltip: { text: tipText, label: common.dehumidify_possible },
    });
    if (compact) metrics.push(dehumChip);
    else callouts.push(dehumChip);
  }

  const achChip = showCoreClimate ? computeAirChangeRateChip(data, room, lang) : null;
  if (achChip) {
    const achEntity =
      cleanEntityId(data.entities.air_change_rate) ?? cleanEntityId(data.entities.supply_air_flow);
    metrics.push(
      renderRoomEntityMetric(host, {
        baseClass: "mv-metric-item mv-kpi-chip",
        icon: achChip.icon,
        label: achChip.heading,
        value: achChip.label,
        entityId: achEntity,
        tone: "neutral",
        title: achChip.tooltip ?? undefined,
        ariaLabel: achChip.tooltip
          ? `${achChip.heading} ${achChip.label} — ${achChip.tooltip}`
          : undefined,
      }),
    );
  }

  if (moldRisk && !suppressCompactElevatedMoldChip) {
    const moldEntity =
      cleanEntityId(data.entities.mold_risk) ??
      cleanEntityId(data.entities.dew_point_extract_air) ??
      cleanEntityId(data.entities.humidity_extract_air);
    const moldExtraClass = moldRisk.stopped
      ? "mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip is-stopped"
      : "mv-kpi-chip mv-mold-risk-wrap mv-mold-risk-chip";
    const moldChip = renderEntityChip(host, {
      icon: moldRisk.icon,
      label: html`<span class="mv-kpi-chip-val">${moldRisk.label}</span>`,
      entityId: moldEntity,
      tone: moldRisk.tone,
      extraClass: moldExtraClass,
      tooltip: { text: moldRisk.tooltip, label: moldRisk.label },
    });
    if (compact) metrics.push(moldChip);
    else callouts.push(moldChip);
  }

  // Both full and compact layouts surface filter chips ONLY when <= 14 d or due (and not duplicated by an alert).
  const filterTone = filterChipTone(data.days_until_filter_change, data.filter_change_due);
  const filterDays = finiteNumber(data.days_until_filter_change);
  const roundedFilterDays = filterDays !== null ? Math.round(filterDays) : null;
  const filterDue =
    data.filter_change_due === true || (roundedFilterDays !== null && roundedFilterDays <= 0);
  const hasFilter = filterDue || roundedFilterDays !== null;
  const filterLabel = filterDue
    ? room.filter_due
    : common.filter_days.replaceAll("{days}", String(roundedFilterDays ?? 0));
  const filterEntity =
    cleanEntityId(data.entities.days_until_filter_change) ??
    cleanEntityId(data.entities.filter_change_due);
  const hasFilterAlert = data.alerts.some((a) => a.code === "unit_filter");
  const showFilterChip = hasFilter && filterTone !== "neutral" && !hasFilterAlert;

  if (showFilterChip) {
    if (compact) {
      metrics.push(
        _renderMetricItem(host, "mdi:air-filter", "", filterLabel, filterEntity, filterTone),
      );
    } else {
      callouts.push(
        _renderKpiChip(host, "mdi:air-filter", "", filterLabel, filterEntity, filterTone),
      );
    }
  }

  if (!metrics.length && !callouts.length) return nothing;
  return html`
    <div class="mv-kpi-row">
      ${metrics.length ? html`<div class="mv-metrics-grid">${metrics}</div>` : nothing}
      ${callouts.length ? html`<div class="mv-callouts-row">${callouts}</div>` : nothing}
    </div>
  `;
}
