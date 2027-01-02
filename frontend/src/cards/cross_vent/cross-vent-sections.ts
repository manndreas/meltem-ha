/**
 * Stateless render section templates for `custom:meltem-cross-ventilation-card`.
 */

import { html, nothing, type TemplateResult } from "lit";
import { live } from "lit/directives/live.js";

import type {
  CrossVentilationPayload,
  CrossVentilationUnitPayload,
} from "../../generated/ws_types.ts";
import {
  formatDashSep,
  formatPercent,
  formatTemperature,
  isFiniteNumber,
  isGermanLang,
  ownGet,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  type IconBadgeTone,
  renderAlertRow,
  renderCardHeader,
  renderEntityChip,
  renderLiveRegion,
} from "../chrome.ts";
import {
  computeCrossVentPressureSummary,
  computeFlowRatio,
  computeHouseFlowAnimationRates,
  computeImbalanceStrokeWidths,
  computePressureBalanceBar,
  type HouseFlowAnimationRates,
} from "../house_flow/house-flow-logic.ts";
import { renderHouseFlowSvg, renderPressureBalanceBar } from "../house_flow/house-flow-svg.ts";
import { type CardTone, interpolateTemplate, isSensorCapableUnit } from "../shared.ts";
import type { CrossVentFavoritesController } from "./cross-vent-favorites.ts";
import {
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
  computeCrossVentStatusPill,
  computeUnitWriteBadge,
  MAX_FAVORITE_NAME_LENGTH,
  MAX_LOCAL_FAVORITES,
  rolesMatchSuggestion,
} from "./cross-vent-logic.ts";

export type CrossVentActiveSource =
  | { kind: "preset"; name: string }
  | { kind: "favorite"; id: string }
  | { kind: "suggestion"; kindName: CrossVentSuggestionKind }
  | null;

export type CrossVentBusyAction = "start" | "resume" | "sensor";

export type VisibleCrossVentIssue = CrossVentIssue & {
  readonly kind: Exclude<CrossVentIssue["kind"], "need_both">;
};

function _cardToneToBadgeTone(tone: CardTone): IconBadgeTone {
  if (tone === "red") return "error";
  if (tone === "amber") return "warn";
  if (tone === "blue") return "info";
  if (tone === "grey") return "off";
  return "primary";
}

function _firstUnitEntity(
  units: readonly CrossVentilationUnitPayload[],
  key: string,
): string | undefined {
  for (const unit of units) {
    const id = ownGet(unit.entities, key)?.trim();
    if (id) return id;
  }
  return undefined;
}

export function renderCrossVentIssue(opts: {
  readonly issue: VisibleCrossVentIssue;
  readonly labels: CrossVentLabels;
  readonly controlsBusy: boolean;
  readonly onApplyMax: (max: number) => void;
}): TemplateResult | typeof nothing {
  const { issue, labels, controlsBusy, onApplyMax } = opts;
  const joinedUnits = issue.units.join(", ");
  const feasibleMax =
    issue.kind === "capacity" && isFiniteNumber(issue.suggestedMax) && issue.suggestedMax >= 1
      ? Math.floor(issue.suggestedMax)
      : null;

  let text: string;
  switch (issue.kind) {
    case "frost":
      text = labels.issue_frost.replaceAll("{units}", joinedUnits);
      break;
    case "capacity":
      text =
        feasibleMax !== null
          ? interpolateTemplate(labels.issue_capacity, { units: joinedUnits, max: feasibleMax })
          : labels.issue_capacity_impossible.replaceAll("{units}", joinedUnits);
      break;
    case "offline":
      text = labels.issue_offline.replaceAll("{units}", joinedUnits);
      break;
    case "device_missing":
      text = labels.issue_device_missing.replaceAll("{units}", joinedUnits);
      break;
  }

  return renderAlertRow({
    severity: issue.severity,
    title: text,
    action:
      feasibleMax !== null
        ? html`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-issue-action"
              ?disabled=${controlsBusy}
              @click=${() => onApplyMax(feasibleMax)}
            >
              ${labels.apply_max_btn.replaceAll("{max}", String(feasibleMax))}
            </button>
          `
        : nothing,
  });
}

export function renderCrossVentUnitRow(opts: {
  readonly host: HTMLElement;
  readonly hass: HomeAssistant | null | undefined;
  readonly units: readonly CrossVentilationUnitPayload[];
  readonly unit: CrossVentilationUnitPayload;
  readonly roles: Readonly<Record<string, CrossVentRole>>;
  readonly lang: string;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
  readonly controlsBusy: boolean;
  readonly gatewayOffline: boolean;
  readonly onSetUnitRole: (
    units: readonly CrossVentilationUnitPayload[],
    unitKey: string,
    role: CrossVentRole,
  ) => void;
}): TemplateResult {
  const {
    host,
    hass,
    units,
    unit,
    roles,
    lang,
    labels,
    common,
    controlsBusy,
    gatewayOffline,
    onSetUnitRole,
  } = opts;
  const role: CrossVentRole = ownGet(roles, unit.key) ?? "neutral";
  const frostLocked = unit.frost_protection_active === true;
  const roleDisabled = controlsBusy || frostLocked || !unit.available || !unit.device_id?.trim();
  const writeBadge = computeUnitWriteBadge(unit, common);
  const hasWriteError = writeBadge?.kind === "failed";
  const hasWriteWarn = writeBadge?.kind === "mismatch" || writeBadge?.kind === "unconfirmed";
  const showUnitInitializing = !unit.available && unit.initializing === true && !gatewayOffline;
  const showUnitOffline = !unit.available && !showUnitInitializing && !gatewayOffline;
  const rowTone =
    showUnitOffline || hasWriteError ? "is-error" : frostLocked || hasWriteWarn ? "is-warn" : "";
  const temp = isFiniteNumber(unit.extract_air_temperature) ? unit.extract_air_temperature : null;
  const humidity = isFiniteNumber(unit.humidity_extract_air) ? unit.humidity_extract_air : null;
  const co2 = isFiniteNumber(unit.co2_extract_air) ? Math.round(unit.co2_extract_air) : null;
  const supplyFlow = isFiniteNumber(unit.supply_air_flow) ? Math.round(unit.supply_air_flow) : null;
  const extractFlow = isFiniteNumber(unit.extract_air_flow)
    ? Math.round(unit.extract_air_flow)
    : null;
  const hasFlow = supplyFlow !== null && extractFlow !== null;
  const showContext = temp !== null || humidity !== null || co2 !== null || hasFlow;

  return html`
    <div class="mv-divider-item mv-cv-unit-row ${rowTone}" data-unit-key=${unit.key}>
      <div class="mv-cv-unit-meta">
        <div class="mv-cv-unit-title-row">
          <span class="mv-cv-unit-name">${unit.name}</span>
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
            showUnitInitializing
              ? html`
                  <span class="mv-chip is-muted">
                    <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                    <span>${common.initializing}</span>
                  </span>
                `
              : nothing
          }
          ${
            showUnitOffline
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
                    ${renderEntityChip(host, {
                      icon: writeBadge.icon,
                      label: writeBadge.label,
                      tone: writeBadge.tone,
                      tooltip: writeBadge.detail
                        ? {
                            text: writeBadge.detail,
                            label: `${unit.name}: ${writeBadge.label}`,
                          }
                        : undefined,
                    })}
                  </span>
                `
              : nothing
          }
        </div>

        ${
          showContext
            ? html`
                <div class="mv-cv-unit-context">
                  ${
                    temp !== null
                      ? html`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:thermometer" aria-hidden="true"></ha-icon>
                            <span>${formatTemperature(
                              temp,
                              1,
                              lang,
                              resolveTemperatureUnit(hass, unit.entities?.extract_air_temperature),
                            )}</span>
                          </span>
                        `
                      : nothing
                  }
                  ${
                    humidity !== null
                      ? html`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:water-percent" aria-hidden="true"></ha-icon>
                            <span>${formatPercent(humidity, 0, lang)}</span>
                          </span>
                        `
                      : nothing
                  }
                  ${
                    co2 !== null
                      ? html`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:molecule-co2" aria-hidden="true"></ha-icon>
                            <span>${co2}\u00a0ppm</span>
                          </span>
                        `
                      : nothing
                  }
                  ${
                    hasFlow
                      ? html`
                          <span class="mv-cv-ctx-item">
                            <ha-icon icon="mdi:fan" aria-hidden="true"></ha-icon>
                            <span aria-hidden="true">
                              ${supplyFlow} ↑ / ${extractFlow} ↓
                            </span>
                            <span class="mv-sr-only">
                              ${interpolateTemplate(labels.unit_live_flow_aria, {
                                supply: supplyFlow,
                                extract: extractFlow,
                              })}
                            </span>
                          </span>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }
      </div>

      <div class="mv-segmented mv-cv-role-group" role="group" aria-label=${unit.name}>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-supply ${role === "supply" ? "is-active" : ""}"
          aria-pressed=${role === "supply" ? "true" : "false"}
          ?disabled=${roleDisabled}
          @click=${() => onSetUnitRole(units, unit.key, "supply")}
        >
          <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
          <span>${common.supply}</span>
        </button>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-neutral ${role === "neutral" ? "is-active" : ""}"
          aria-pressed=${role === "neutral" ? "true" : "false"}
          ?disabled=${controlsBusy}
          @click=${() => onSetUnitRole(units, unit.key, "neutral")}
        >
          <span>${labels.role_neutral}</span>
        </button>
        <button
          type="button"
          class="mv-seg-btn mv-cv-role-btn role-extract ${role === "extract" ? "is-active" : ""}"
          aria-pressed=${role === "extract" ? "true" : "false"}
          ?disabled=${roleDisabled}
          @click=${() => onSetUnitRole(units, unit.key, "extract")}
        >
          <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
          <span>${common.extract}</span>
        </button>
      </div>
    </div>
  `;
}

export function renderCrossVentHeader(opts: {
  readonly host: HTMLElement;
  readonly hass: HomeAssistant | null | undefined;
  readonly showHeader: boolean;
  readonly data: CrossVentilationPayload;
  readonly plan: CrossVentPlan;
  readonly tone: CardTone;
  readonly lang: string;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
}): TemplateResult | typeof nothing {
  const { host, hass, showHeader, data, plan, tone, lang, labels, common } = opts;
  if (!showHeader) return nothing;
  const statusPill = computeCrossVentStatusPill(data, plan, labels, common);
  const outdoorTemp = isFiniteNumber(data.outdoor_air_temperature)
    ? data.outdoor_air_temperature
    : null;
  const outdoorEntity =
    outdoorTemp !== null ? _firstUnitEntity(data.units, "outdoor_air_temperature") : undefined;
  const statusEntity =
    data.gateway_connected === false ? data.gateway_entities?.gateway_connectivity : undefined;
  const hasTrailing = outdoorTemp !== null || statusPill !== null;

  return renderCardHeader({
    icon: "mdi:swap-horizontal-bold",
    badgeTone: _cardToneToBadgeTone(tone),
    title: labels.title,
    heading: true,
    trailing: hasTrailing
      ? html`
          <span class="mv-cv-header-right">
            ${
              outdoorTemp !== null
                ? renderEntityChip(host, {
                    icon: "mdi:thermometer",
                    entityId: outdoorEntity,
                    label: common.outdoor_temp_chip.replaceAll(
                      "{temp}",
                      formatTemperature(
                        outdoorTemp,
                        1,
                        lang,
                        resolveTemperatureUnit(hass, outdoorEntity),
                      ),
                    ),
                  })
                : nothing
            }
            ${
              statusPill !== null
                ? renderEntityChip(host, {
                    icon: statusPill.icon,
                    label: statusPill.label,
                    tone: statusPill.tone,
                    entityId: statusEntity,
                  })
                : nothing
            }
          </span>
        `
      : nothing,
  });
}

export function renderCrossVentSystemAlerts(opts: {
  readonly data: CrossVentilationPayload;
  readonly showHeader: boolean;
  readonly hasHass: boolean;
  readonly writeSummary: CrossVentWriteSummary;
  readonly retryHandler: (() => void) | null;
  readonly labels: CrossVentLabels;
  readonly controlsBusy: boolean;
}): TemplateResult {
  const { data, showHeader, hasHass, writeSummary, retryHandler, labels, controlsBusy } = opts;
  const gatewayOffline = data.gateway_connected === false;
  const showGatewayOfflineAlert = gatewayOffline && !showHeader;
  const hasWriteIssues = writeSummary.issueUnits.length > 0;
  const isEmpty = !showGatewayOfflineAlert && !hasWriteIssues;

  const writeIssueSeverity = writeSummary.failedUnits.length > 0 ? "error" : "warning";
  const writeIssueList = hasWriteIssues
    ? writeSummary.issueUnits
        .map((u) => {
          const detail = u.write_status_detail?.trim().replace(/\.+$/, "");
          return detail ? `${u.name} (${detail})` : u.name;
        })
        .join(", ")
    : "";

  return renderLiveRegion({
    role: "alert",
    politeness: "assertive",
    content: isEmpty
      ? nothing
      : html`
          <div class="mv-alert-stack">
            ${
              showGatewayOfflineAlert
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
                    action: html`
                      <button
                        type="button"
                        class="mv-retry-btn mv-cv-write-retry"
                        ?disabled=${controlsBusy || !hasHass || gatewayOffline || retryHandler === null}
                        @click=${() => retryHandler?.()}
                      >
                        <ha-icon icon="mdi:refresh" aria-hidden="true"></ha-icon>
                        <span>${labels.retry_write}</span>
                      </button>
                    `,
                  })
                : nothing
            }
          </div>
        `,
  });
}

export function renderCrossVentActiveBanner(opts: {
  readonly data: CrossVentilationPayload;
  readonly hasHass: boolean;
  readonly busyAction: CrossVentBusyAction | null;
  readonly animPaused: boolean;
  readonly hasBalancedTarget: boolean;
  readonly writeSummary: CrossVentWriteSummary;
  readonly returnFlow: number;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
  readonly controlsBusy: boolean;
  readonly onResumeBalanced: () => void;
  readonly onResumeSensorAuto: () => void;
}): TemplateResult {
  const {
    data,
    hasHass,
    busyAction,
    animPaused,
    hasBalancedTarget,
    writeSummary,
    returnFlow,
    labels,
    common,
    controlsBusy,
    onResumeBalanced,
    onResumeSensorAuto,
  } = opts;
  const activeCv = data.active_cross_ventilation;
  const supplyFlowText = isFiniteNumber(activeCv.supply_flow)
    ? String(Math.round(activeCv.supply_flow))
    : "—";
  const extractFlowText = isFiniteNumber(activeCv.extract_flow)
    ? String(Math.round(activeCv.extract_flow))
    : "—";

  const noHass = !hasHass;
  const resumingBusy = busyAction === "resume";
  const sensorBusy = busyAction === "sensor";
  const showSensor = data.units.some((u) => isSensorCapableUnit(u));
  const allSensor = showSensor && data.units.every((u) => isSensorCapableUnit(u));
  const sensorDisabled =
    controlsBusy ||
    noHass ||
    data.gateway_connected === false ||
    !data.units.some((u) => u.available && isSensorCapableUnit(u));

  const balancedBtn = html`
    <button
      type="button"
      class="${allSensor ? "mv-btn-secondary" : "mv-btn-primary"} mv-cv-resume-btn"
      aria-busy=${resumingBusy ? "true" : "false"}
      ?disabled=${controlsBusy || noHass || !hasBalancedTarget}
      @click=${onResumeBalanced}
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
          class="${allSensor ? "mv-btn-primary" : "mv-btn-tonal"} mv-cv-sensor-btn"
          aria-busy=${sensorBusy ? "true" : "false"}
          ?disabled=${sensorDisabled}
          @click=${onResumeSensorAuto}
        >
          <ha-icon
            icon=${sensorBusy ? "mdi:progress-clock" : "mdi:fan-auto"}
            aria-hidden="true"
          ></ha-icon>
          <span>${sensorBusy ? labels.resuming_sensor : common.sensor_control}</span>
        </button>
      `
    : nothing;

  return renderLiveRegion({
    role: "status",
    politeness: "polite",
    extraClass: "mv-cv-live-region",
    content: activeCv.active
      ? html`
          <div class="mv-cross-banner">
            <div class="mv-cross-banner-info">
              <ha-icon icon="mdi:swap-horizontal-bold" aria-hidden="true"></ha-icon>
              <div class="mv-cross-banner-text">
                <span class="mv-cv-banner-title-row">
                  <span class="mv-cross-banner-title">${common.cross_vent_active}</span>
                  ${
                    writeSummary.activePending
                      ? html`
                          <span
                            class="mv-chip is-info mv-cv-banner-pending mv-pending-pulse${
                              animPaused ? " is-paused" : ""
                            }"
                          >
                            <ha-icon icon="mdi:progress-clock" aria-hidden="true"></ha-icon>
                            <span>${labels.active_banner_pending}</span>
                          </span>
                        `
                      : nothing
                  }
                </span>
                <span class="mv-cross-banner-flow">
                  ${interpolateTemplate(common.cross_vent_flow, {
                    supply_units: activeCv.supply_units.join(", "),
                    supply_flow: supplyFlowText,
                    extract_units: activeCv.extract_units.join(", "),
                    extract_flow: extractFlowText,
                  })}
                </span>
              </div>
            </div>

            <div class="mv-cv-banner-actions">
              ${allSensor ? html`${balancedBtn}${sensorBtn}` : html`${sensorBtn}${balancedBtn}`}
            </div>
          </div>
        `
      : nothing,
  });
}

export function renderCrossVentSuggestions(opts: {
  readonly hass: HomeAssistant | null | undefined;
  readonly data: CrossVentilationPayload;
  readonly roles: Readonly<Record<string, CrossVentRole>>;
  readonly activeSource: CrossVentActiveSource;
  readonly suggestions: readonly CrossVentSuggestion[];
  readonly lang: string;
  readonly labels: CrossVentLabels;
  readonly controlsBusy: boolean;
  readonly onApplySuggestion: (suggestion: CrossVentSuggestion) => void;
}): TemplateResult | typeof nothing {
  const { hass, data, roles, activeSource, suggestions, lang, labels, controlsBusy } = opts;
  if (suggestions.length === 0) return nothing;

  return html`
    <div class="mv-cv-suggestions">
      <span class="mv-cv-section-label">${labels.suggestions_label}</span>
      <div class="mv-cv-suggestions-row" role="group" aria-label=${labels.suggestions_label}>
        ${suggestions.map((suggestion) => {
          const selected =
            activeSource?.kind === "suggestion" &&
            activeSource.kindName === suggestion.kind &&
            rolesMatchSuggestion(data.units, roles, suggestion);
          let icon: string;
          let title: string;
          let detail = "";
          if (suggestion.kind === "summer_cooling") {
            icon = "mdi:weather-windy";
            title = labels.suggestion_summer_cooling;
            const warmestTemp = isFiniteNumber(suggestion.warmestTemp)
              ? suggestion.warmestTemp
              : null;
            const outdoorTemp = isFiniteNumber(suggestion.outdoorTemp)
              ? suggestion.outdoorTemp
              : null;
            if (warmestTemp !== null && outdoorTemp !== null) {
              const tempUnit = resolveTemperatureUnit(
                hass,
                _firstUnitEntity(data.units, "extract_air_temperature") ??
                  _firstUnitEntity(data.units, "outdoor_air_temperature"),
              );
              detail = interpolateTemplate(labels.suggestion_summer_detail, {
                warmest: formatTemperature(warmestTemp, 1, lang, tempUnit),
                outdoor: formatTemperature(outdoorTemp, 1, lang, tempUnit),
              });
            }
          } else {
            const peakCo2 = isFiniteNumber(suggestion.peakCo2)
              ? Math.round(suggestion.peakCo2)
              : null;
            const peakHumidity = isFiniteNumber(suggestion.peakHumidity)
              ? suggestion.peakHumidity
              : null;
            icon = peakCo2 !== null ? "mdi:molecule-co2" : "mdi:water-percent";
            title = labels.suggestion_air_quality;
            if (peakCo2 !== null && peakHumidity !== null) {
              detail = interpolateTemplate(labels.suggestion_air_quality_both, {
                co2: peakCo2,
                humidity: formatPercent(peakHumidity, 0, lang),
              });
            } else if (peakCo2 !== null) {
              detail = labels.suggestion_air_quality_co2.replaceAll("{co2}", String(peakCo2));
            } else if (peakHumidity !== null) {
              detail = formatPercent(peakHumidity, 0, lang);
            }
          }
          return html`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-suggestion-btn ${selected ? "is-selected" : ""}"
              data-suggestion-kind=${suggestion.kind}
              aria-pressed=${selected ? "true" : "false"}
              ?disabled=${controlsBusy}
              @click=${() => opts.onApplySuggestion(suggestion)}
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

export function renderCrossVentPresets(opts: {
  readonly data: CrossVentilationPayload;
  readonly presets: readonly CrossVentPresetConfig[];
  readonly favs: CrossVentFavoritesController;
  readonly activeSource: CrossVentActiveSource;
  readonly lang: string;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
  readonly controlsBusy: boolean;
  readonly onApplyPreset: (preset: CrossVentPresetConfig) => void;
  readonly onApplyFavorite: (fav: CrossVentLocalFavorite) => void;
}): TemplateResult | typeof nothing {
  const {
    data,
    presets,
    favs,
    activeSource,
    lang,
    labels,
    common,
    controlsBusy,
    onApplyPreset,
    onApplyFavorite,
  } = opts;
  const favorites = favs.favorites;
  if (presets.length === 0 && favorites.length === 0) return nothing;

  const sectionLabel =
    presets.length > 0 && favorites.length > 0
      ? labels.presets_and_favorites_label
      : presets.length > 0
        ? labels.presets_label
        : labels.favorites_label;
  const pendingDeleteFav = favs.pendingDeleteFavorite;
  const deletePrompt = pendingDeleteFav
    ? labels.favorite_delete_confirm.replaceAll("{name}", pendingDeleteFav.name)
    : "";

  return html`
    <div class="mv-cv-presets">
      <div class="mv-cv-presets-head">
        <span class="mv-cv-section-label">${sectionLabel}</span>
        ${
          favorites.length > 0 && !favs.fromBackend
            ? html`<span class="mv-cv-fav-local-note">${labels.favorites_browser_local}</span>`
            : nothing
        }
      </div>
      <div class="mv-cv-presets-row" role="group" aria-label=${sectionLabel}>
        ${presets.map((preset) => {
          const selected = activeSource?.kind === "preset" && activeSource.name === preset.name;
          return html`
            <button
              type="button"
              class="mv-btn-secondary mv-cv-preset-btn ${selected ? "is-selected" : ""}"
              aria-pressed=${selected ? "true" : "false"}
              ?disabled=${controlsBusy}
              @click=${() => onApplyPreset(preset)}
            >
              <ha-icon icon="mdi:bookmark-outline" aria-hidden="true"></ha-icon>
              <span>${preset.name}</span>
            </button>
          `;
        })}
        ${favorites.map((fav) => {
          const selected = activeSource?.kind === "favorite" && activeSource.id === fav.id;
          const isConfirming = pendingDeleteFav?.id === fav.id;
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
                @click=${() => onApplyFavorite(fav)}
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
                aria-expanded=${isConfirming ? "true" : "false"}
                aria-controls=${isConfirming ? "mv-cv-fav-delete-bar" : nothing}
                ?disabled=${controlsBusy}
                @click=${() => favs.requestDelete(fav)}
              >
                <ha-icon icon="mdi:close" aria-hidden="true"></ha-icon>
              </button>
            </span>
          `;
        })}
      </div>
      ${
        pendingDeleteFav
          ? html`
              <div
                id="mv-cv-fav-delete-bar"
                class="mv-confirm-bar is-danger mv-cv-fav-confirm"
                role="group"
                aria-label=${deletePrompt}
                @keydown=${(ev: KeyboardEvent) => favs.handleDeleteConfirmKeyDown(ev, controlsBusy)}
              >
                <span>${deletePrompt}</span>
                <div class="mv-confirm-actions">
                  <button
                    type="button"
                    class="mv-btn-secondary mv-cv-fav-delete-cancel"
                    ?disabled=${controlsBusy}
                    @click=${() => favs.cancelDelete()}
                  >
                    ${common.cancel}
                  </button>
                  <button
                    type="button"
                    class="mv-btn-secondary is-danger mv-cv-fav-delete-confirm"
                    aria-label=${labels.favorite_delete_aria.replaceAll(
                      "{name}",
                      pendingDeleteFav.name,
                    )}
                    ?disabled=${controlsBusy}
                    @click=${() => favs.confirmDelete(data)}
                  >
                    <ha-icon icon="mdi:delete-outline" aria-hidden="true"></ha-icon>
                    <span>${isGermanLang(lang) ? "Löschen" : "Delete"}</span>
                  </button>
                </div>
              </div>
            `
          : nothing
      }
    </div>
  `;
}

export function renderCrossVentControls(opts: {
  readonly airflow: number;
  readonly displayAirflow: number;
  readonly balanceAirflow: boolean;
  readonly unitMaxSlider: number;
  readonly effectiveLimit: number | null;
  readonly hasAnyAssigned: boolean;
  readonly animPaused: boolean;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
  readonly controlsBusy: boolean;
  readonly onAirflowPreview: (ev: CustomEvent<{ value?: unknown }>) => void;
  readonly onAirflowCommit: (ev: CustomEvent<{ value?: unknown }>) => void;
  readonly onAirflowCancel: () => void;
  readonly onToggleBalance: () => void;
  readonly onSwapDirection: () => void;
}): TemplateResult {
  const {
    airflow,
    displayAirflow,
    balanceAirflow,
    unitMaxSlider,
    effectiveLimit,
    hasAnyAssigned,
    animPaused,
    labels,
    common,
    controlsBusy,
    onAirflowPreview,
    onAirflowCommit,
    onAirflowCancel,
    onToggleBalance,
    onSwapDirection,
  } = opts;
  const sliderMax = Math.max(unitMaxSlider, airflow, displayAirflow);
  const sliderSoftMax =
    effectiveLimit !== null ? effectiveLimit : sliderMax > unitMaxSlider ? unitMaxSlider : null;
  const limitExceeded = sliderSoftMax !== null && displayAirflow > sliderSoftMax;
  const sliderLabel = balanceAirflow ? labels.airflow_label_balanced : labels.airflow_label;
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
          <span class="mv-cv-slider-val">${displayAirflow}\u00a0${common.m3h_unit}</span>
        </span>
      </div>

      <mv-airflow-slider
        .value=${live(airflow)}
        .min=${1}
        .max=${sliderMax}
        .softMax=${sliderSoftMax}
        .tone=${"balanced"}
        .disabled=${controlsBusy}
        .invalid=${limitExceeded}
        .paused=${animPaused}
        .label=${sliderLabel}
        .description=${sliderDescription}
        .unitLabel=${common.m3h_unit}
        @airflow-preview=${onAirflowPreview}
        @airflow-commit=${onAirflowCommit}
        @airflow-cancel=${onAirflowCancel}
      ></mv-airflow-slider>

      <div class="mv-cv-options-row">
        <span
          class="mv-cv-balance-wrap ${balanceAirflow ? "is-active" : ""} ${
            controlsBusy ? "is-disabled" : ""
          }"
        >
          <button
            type="button"
            role="switch"
            class="mv-cv-balance-btn ${balanceAirflow ? "is-active" : ""}"
            aria-checked=${balanceAirflow ? "true" : "false"}
            ?disabled=${controlsBusy}
            @click=${onToggleBalance}
          >
            <span
              class="mv-switch is-compact ${balanceAirflow ? "is-checked" : ""}"
              aria-hidden="true"
            >
              <span class="mv-switch-thumb"></span>
            </span>
            <span>${labels.balance_toggle}</span>
          </button>
          <mv-tooltip
            class="mv-cv-balance-tip"
            .text=${labels.balance_tooltip}
            .label=${labels.balance_tooltip_label}
          ></mv-tooltip>
        </span>

        <button
          type="button"
          class="mv-btn-secondary mv-cv-swap-btn"
          ?disabled=${controlsBusy || !hasAnyAssigned}
          @click=${onSwapDirection}
        >
          <ha-icon icon="mdi:swap-horizontal" aria-hidden="true"></ha-icon>
          <span>${labels.swap_direction}</span>
        </button>
      </div>
    </div>
  `;
}

export function renderCrossVentPreview(opts: {
  readonly data: CrossVentilationPayload;
  readonly plan: CrossVentPlan;
  readonly roles: Readonly<Record<string, CrossVentRole>>;
  readonly favs: CrossVentFavoritesController;
  readonly svgUid: number;
  readonly dark: boolean;
  readonly animPaused: boolean;
  readonly neutralUnbalancedUnits: readonly string[];
  readonly saveBarOpen: boolean;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
  readonly controlsBusy: boolean;
}): { readonly template: TemplateResult; readonly flowRates: HouseFlowAnimationRates | null } {
  const {
    data,
    plan,
    roles,
    favs,
    svgUid,
    dark,
    animPaused,
    neutralUnbalancedUnits,
    saveBarOpen,
    labels,
    common,
    controlsBusy,
  } = opts;
  const hasBothSides = plan.supplyAssignments.length > 0 && plan.extractAssignments.length > 0;
  if (!hasBothSides) {
    return {
      flowRates: null,
      template: html`
        <div class="mv-cv-preview" role="region" aria-label=${labels.preview_heading}>
          <div class="mv-cv-preview-head">
            <span class="mv-cv-section-label">${labels.preview_heading}</span>
          </div>
          <span class="mv-cv-preview-empty">${labels.preview_empty}</span>
        </div>
      `,
    };
  }

  const atFavoriteLimit = favs.favorites.length >= MAX_LOCAL_FAVORITES;
  const pressure = computeCrossVentPressureSummary(plan.totalSupply, plan.totalExtract);
  const unbalanced = pressure.kind !== "balanced";
  const pressureLabel =
    pressure.kind === "balanced"
      ? common.balanced
      : pressure.kind === "overpressure"
        ? labels.preview_overpressure
        : labels.preview_underpressure;
  const sumSideCapacity = (assignments: CrossVentPlan["supplyAssignments"]): number =>
    assignments.reduce(
      (sum, entry) =>
        sum +
        (isFiniteNumber(entry.unit.max_airflow)
          ? Math.max(0, Math.floor(entry.unit.max_airflow))
          : 0),
      0,
    );
  const supplyMax = sumSideCapacity(plan.supplyAssignments);
  const extractMax = sumSideCapacity(plan.extractAssignments);
  const flowRates = computeHouseFlowAnimationRates({
    supplyFlow: plan.totalSupply,
    extractFlow: plan.totalExtract,
    supplyMax,
    extractMax,
    active: data.gateway_connected !== false,
  });
  const supplyActive = flowRates.supplyRate > 0;
  const extractActive = flowRates.extractRate > 0;
  const supplyRatio = computeFlowRatio(plan.totalSupply, supplyMax);
  const extractRatio = computeFlowRatio(plan.totalExtract, extractMax);
  const { supplyWidth, extractWidth } = computeImbalanceStrokeWidths(
    plan.totalSupply,
    plan.totalExtract,
    unbalanced,
  );
  const pressureScale = Math.max(40, Math.round(Math.max(supplyMax, extractMax, 100) * 0.6));
  const pressureBar = computePressureBalanceBar(pressure.delta, pressureScale);
  const pillToneClass =
    pressure.kind === "underpressure" ? "is-neg" : pressure.kind === "overpressure" ? "is-pos" : "";
  const pillSrText = (
    unitName: string,
    roleLabel: string,
    flow: number,
    maxAirflow: number,
    exceedsMax: boolean,
  ): string => {
    const safeMax = isFiniteNumber(maxAirflow) ? Math.max(0, Math.floor(maxAirflow)) : 0;
    return interpolateTemplate(
      exceedsMax ? labels.preview_pill_overloaded_aria : labels.preview_pill_aria,
      {
        unit: unitName,
        role: roleLabel,
        flow,
        max: safeMax,
      },
    );
  };

  const previewClasses = ["mv-cv-preview", dark ? "is-dark" : "", unbalanced ? "is-unbalanced" : ""]
    .filter(Boolean)
    .join(" ");

  return {
    flowRates,
    template: html`
      <div class=${previewClasses} role="region" aria-label=${labels.preview_heading}>
        <div class="mv-cv-preview-head">
          <span class="mv-cv-section-label">${labels.preview_heading}</span>
        </div>

        <div class="mv-cv-stage">
          <div class="mv-hf-canvas">
            <div class="mv-hf-top-row">
              <div class="mv-cv-stage-side mv-hf-side is-supply">
                <span class="mv-cv-stage-icon is-supply" aria-hidden="true">
                  <ha-icon icon="mdi:home-import-outline" aria-hidden="true"></ha-icon>
                </span>
                <span class="mv-cv-stage-stack">
                  <span class="mv-cv-stage-val-row">
                    <span class="mv-cv-stage-val">${plan.totalSupply}</span>
                    <span class="mv-cv-stage-unit">${common.m3h_unit}</span>
                  </span>
                  <span class="mv-cv-stage-label is-supply">${common.supply}</span>
                </span>
              </div>

              <div class="mv-cv-stage-side mv-hf-side is-extract">
                <span class="mv-cv-stage-stack">
                  <span class="mv-cv-stage-val-row">
                    <span class="mv-cv-stage-val">${plan.totalExtract}</span>
                    <span class="mv-cv-stage-unit">${common.m3h_unit}</span>
                  </span>
                  <span class="mv-cv-stage-label is-extract">${common.extract}</span>
                </span>
                <span class="mv-cv-stage-icon is-extract" aria-hidden="true">
                  <ha-icon icon="mdi:home-export-outline" aria-hidden="true"></ha-icon>
                </span>
              </div>
            </div>

            <div class="mv-cv-stage-house">
              <div class="mv-hf-stage">
                ${renderHouseFlowSvg({
                  uid: svgUid,
                  variant: "cross_vent",
                  dark,
                  crossVent: true,
                  unbalanced,
                  supplyActive,
                  extractActive,
                  interiorActive: flowRates.interiorRate > 0,
                  supplyRatio,
                  extractRatio,
                  supplyWidth,
                  extractWidth,
                  paused: animPaused,
                })}
              </div>
            </div>
          </div>

          ${renderPressureBalanceBar(pressureBar, supplyActive || extractActive)}

          <div class="mv-hf-balance-pill ${pillToneClass}" title=${pressureLabel}>
            ${
              pressure.kind === "balanced"
                ? html`
                    <span class="mv-cv-balance-prefix">${common.balanced}</span>
                    <span>0\u00a0${common.m3h_unit}</span>
                  `
                : html`
                    <span class="mv-sr-only">${pressureLabel}: </span>
                    <span>${pressure.deltaText}\u00a0${common.m3h_unit}</span>
                  `
            }
          </div>
        </div>

        <div class="mv-cv-preview-chips">
          <span class="mv-cv-flow-group is-supply" role="group" aria-label=${common.supply}>
            ${plan.supplyAssignments.map(
              (entry) => html`
                <span
                  class="mv-chip mv-cv-flow-pill is-supply ${
                    entry.exceedsMax ? "is-overloaded" : ""
                  }"
                  title=${entry.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${entry.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${entry.flow} ↑</span>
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
          <span class="mv-cv-flow-group is-extract" role="group" aria-label=${common.extract}>
            ${plan.extractAssignments.map(
              (entry) => html`
                <span
                  class="mv-chip mv-cv-flow-pill is-extract ${
                    entry.exceedsMax ? "is-overloaded" : ""
                  }"
                  title=${entry.unit.name}
                >
                  <span class="mv-cv-flow-pill-name" aria-hidden="true">${entry.unit.name}</span>
                  <span class="mv-cv-flow-pill-val" aria-hidden="true">${entry.flow} ↓</span>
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
        </div>

        <div class="mv-cv-preview-footer">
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
                    aria-expanded=${saveBarOpen ? "true" : "false"}
                    aria-controls=${saveBarOpen ? "mv-cv-save-bar" : nothing}
                    ?disabled=${controlsBusy}
                    @click=${() => (favs.saveOpen ? favs.cancelSave() : favs.openSave(data, roles))}
                  >
                    <ha-icon icon="mdi:star-plus-outline" aria-hidden="true"></ha-icon>
                    <span>${labels.favorite_save_btn}</span>
                  </button>
                `
          }
          ${
            unbalanced
              ? html`
                  <span class="mv-cv-imbalance-note">
                    <ha-icon icon="mdi:scale-unbalanced" aria-hidden="true"></ha-icon>
                    <span>${labels.preview_auto_balance_off}</span>
                  </span>
                `
              : nothing
          }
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
        </div>
      </div>
    `,
  };
}

export function renderCrossVentSaveBar(opts: {
  readonly data: CrossVentilationPayload;
  readonly roles: Readonly<Record<string, CrossVentRole>>;
  readonly favs: CrossVentFavoritesController;
  readonly saveBarOpen: boolean;
  readonly displayAirflow: number;
  readonly balanceAirflow: boolean;
  readonly labels: CrossVentLabels;
  readonly common: CrossVentCommonLabels;
  readonly controlsBusy: boolean;
}): TemplateResult | typeof nothing {
  const {
    data,
    roles,
    favs,
    saveBarOpen,
    displayAirflow,
    balanceAirflow,
    labels,
    common,
    controlsBusy,
  } = opts;
  if (!saveBarOpen) {
    return nothing;
  }
  return html`
    <div
      id="mv-cv-save-bar"
      class="mv-cv-save-bar"
      role="group"
      aria-label=${labels.favorite_save_btn}
      @keydown=${(ev: KeyboardEvent) => favs.handleSaveBarKeyDown(ev, controlsBusy)}
    >
      <input
        type="text"
        class="mv-cv-save-input"
        maxlength=${MAX_FAVORITE_NAME_LENGTH}
        .value=${live(favs.saveName)}
        aria-label=${labels.favorite_name_label}
        placeholder=${labels.favorite_name_placeholder}
        ?disabled=${controlsBusy}
        @input=${(ev: Event) => {
          if (ev.currentTarget instanceof HTMLInputElement) {
            favs.setSaveName(ev.currentTarget.value);
          }
        }}
        @keydown=${(ev: KeyboardEvent) =>
          favs.handleSaveInputKeyDown(
            ev,
            data,
            roles,
            displayAirflow,
            balanceAirflow,
            controlsBusy,
          )}
      />
      <div class="mv-cv-save-actions">
        <button
          type="button"
          class="mv-btn-tonal mv-cv-save-confirm"
          ?disabled=${controlsBusy || !favs.saveName.trim()}
          @click=${() => favs.confirmSave(data, roles, displayAirflow, balanceAirflow)}
        >
          ${labels.favorite_save_confirm}
        </button>
        <button
          type="button"
          class="mv-btn-secondary mv-cv-save-cancel"
          ?disabled=${controlsBusy}
          @click=${() => favs.cancelSave()}
        >
          ${common.cancel}
        </button>
      </div>
      <span class="mv-cv-fav-local-note mv-cv-save-note">${labels.favorites_browser_local}</span>
    </div>
  `;
}

export function renderCrossVentFooter(opts: {
  readonly data: CrossVentilationPayload;
  readonly plan: CrossVentPlan;
  readonly hasHass: boolean;
  readonly busyAction: CrossVentBusyAction | null;
  readonly userDirty: boolean;
  readonly labels: CrossVentLabels;
  readonly controlsBusy: boolean;
  readonly onStart: () => void;
  readonly onReset: () => void;
}): TemplateResult {
  const { data, plan, hasHass, busyAction, userDirty, labels, controlsBusy, onStart, onReset } =
    opts;
  const active = data.active_cross_ventilation.active;
  const startingBusy = busyAction === "start";
  const startLabel = startingBusy
    ? active
      ? labels.updating
      : labels.starting
    : active
      ? labels.update_btn
      : labels.start_btn;

  return html`
    <div class="mv-cv-footer-actions">
      <button
        type="button"
        class="${active ? "mv-btn-tonal" : "mv-btn-primary"} mv-cv-start-btn"
        aria-busy=${startingBusy ? "true" : "false"}
        ?disabled=${controlsBusy || !hasHass || !plan.canStart || data.gateway_connected === false}
        @click=${onStart}
      >
        <ha-icon
          icon=${startingBusy ? "mdi:progress-clock" : "mdi:play-circle-outline"}
          aria-hidden="true"
        ></ha-icon>
        <span>${startLabel}</span>
      </button>

      ${
        userDirty
          ? html`
              <button
                type="button"
                class="mv-btn-secondary mv-cv-reset-btn"
                ?disabled=${controlsBusy}
                @click=${onReset}
              >
                <ha-icon icon="mdi:restore" aria-hidden="true"></ha-icon>
                <span>${labels.reset_draft}</span>
              </button>
            `
          : nothing
      }
    </div>
  `;
}
