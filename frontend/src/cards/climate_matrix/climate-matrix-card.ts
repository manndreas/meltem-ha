/**
 * `custom:meltem-climate-matrix-card` — Compact multi-room live climate &
 * ventilation comparison table (1 row per room) for wall tablets and 4+ units.
 */

import { html, nothing, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import {
  CLIMATE_MATRIX_CARD_I18N,
  type ClimateMatrixCardI18nKey,
} from "../../generated/i18n/climate_matrix.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { ClimateMatrixPayload, ClimateMatrixUnitPayload } from "../../generated/ws_types.ts";
import {
  cleanEntityId,
  finiteNumber,
  formatAirflow,
  formatDashSep,
  formatInteger,
  formatPercent,
  formatPower,
  formatTemperature,
  isGermanLang,
  ownGet,
  resolveAirflowUnit,
  resolvePowerUnit,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import { WS_COMMANDS } from "../../shared/ws_commands.ts";
import {
  MV_ALERT_STYLES,
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { HomeAssistant } from "../../types.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
  chipToneClass,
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
  type ChipTone,
  canNavigateRoom,
  co2ChipTone,
  dispatchMoreInfo,
  formatDehumTooltip,
  handleSpaLinkClick,
  resolveCardLabels,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  buildMatrixGridTemplate,
  type ClimateMatrixCardConfig,
  type ClimateMatrixLabels,
  type CommonLabels,
  countMatrixColumns,
  detectMatrixColumns,
  formatMatrixAirflow,
  formatMatrixDewPointTooltip,
  type MatrixColumns,
  type MatrixModeBadge,
  matrixHumidityTone,
  matrixModeBadge,
  matrixVocTone,
  prioritizeMatrixUnits,
  selectMatrixUnits,
  summarizeMatrix,
} from "./climate-matrix-logic.ts";
import { CLIMATE_MATRIX_CARD_STYLES } from "./climate-matrix-styles.ts";

const _MANY_ROOMS_COLLAPSE_LIMIT = 6;

const _ONLINE_FALLBACK_ENTITY_KEYS = [
  "extract_air_temperature",
  "supply_air_flow",
  "extract_air_flow",
  "connectivity",
  "data_health",
] as const;

const _OFFLINE_FALLBACK_ENTITY_KEYS = [
  "connectivity",
  "data_health",
  "extract_air_temperature",
  "supply_air_flow",
  "extract_air_flow",
] as const;

function _isAlertPillTone(tone: ChipTone): boolean {
  return tone === "warn" || tone === "error";
}

function _resolveRoomFallbackEntity(
  entities: Readonly<Record<string, string>>,
  isOnline: boolean,
): string | undefined {
  const keys = isOnline ? _ONLINE_FALLBACK_ENTITY_KEYS : _OFFLINE_FALLBACK_ENTITY_KEYS;
  for (const key of keys) {
    const entityId = cleanEntityId(ownGet(entities, key));
    if (entityId) return entityId;
  }
  return undefined;
}

export class MeltemClimateMatrixCard extends MeltemWidgetCard<
  ClimateMatrixCardConfig,
  ClimateMatrixPayload
> {
  protected static override _meta = cardMeta("meltem-climate-matrix-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_ALERT_STYLES,
    MV_BUTTON_STYLES,
    MV_CHIP_STYLES,
    CLIMATE_MATRIX_CARD_STYLES,
  ];

  static override properties = {
    _showAllRooms: { state: true },
  };

  declare private _showAllRooms: boolean;

  constructor() {
    super({
      subscribeType: WS_COMMANDS.subscribeClimateMatrix,
      fallbackType: WS_COMMANDS.climateMatrix,
      initialConfig: {},
    });
    this._showAllRooms = false;
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): ClimateMatrixCardConfig {
    return {
      type: cleanConfigString(raw.type),
      show_header: cleanOptionalBoolean(raw.show_header),
      room_navigation_enabled: cleanOptionalBoolean(raw.room_navigation_enabled),
      language: cleanConfigString(raw.language),
    };
  }

  protected override _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    return buildEntityWatchKey(this._widget.hass?.states, [
      data.outdoor_temperature_entity_id,
      ...data.units.flatMap((unit) => Object.values(unit.entities ?? {})),
    ]);
  }

  protected override _hassReactivitySignature(hass: HomeAssistant | null | undefined): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    const parts: string[] = [
      resolveTemperatureUnit(hass, cleanEntityId(data.outdoor_temperature_entity_id)),
    ];
    for (const unit of data.units) {
      parts.push(
        resolveTemperatureUnit(hass, cleanEntityId(unit.entities?.extract_air_temperature)),
        resolveTemperatureUnit(hass, cleanEntityId(unit.entities?.dew_point_extract_air)),
        resolveAirflowUnit(hass, cleanEntityId(unit.entities?.supply_air_flow)),
        resolvePowerUnit(hass, cleanEntityId(unit.entities?.heat_recovery_power)),
      );
    }
    return parts.join("|");
  }

  private _t(key: ClimateMatrixCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(CLIMATE_MATRIX_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _renderHeader(
    data: ClimateMatrixPayload,
    unitCount: number,
    offlineCount: number,
    initializingCount: number,
    badgeTone: IconBadgeTone,
    lang: string,
    labels: ClimateMatrixLabels,
    common: CommonLabels,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const outdoor = finiteNumber(data.outdoor_air_temperature);
    const outdoorEid = cleanEntityId(data.outdoor_temperature_entity_id);
    const tempUnit = resolveTemperatureUnit(this._widget.hass, outdoorEid);
    const outdoorText =
      outdoor !== null
        ? this._common("outdoor_temp_chip", {
            temp: formatTemperature(outdoor, 1, lang, tempUnit),
          })
        : null;
    const showInitializingChip =
      data.gateway_connected !== false &&
      offlineCount === 0 &&
      (initializingCount > 0 || data.initializing === true);

    return renderCardHeader({
      icon: "mdi:thermometer-lines",
      badgeTone,
      title: labels.title,
      heading: true,
      trailing: html`
        <div class="cm-header-meta">
          ${
            outdoorText
              ? renderEntityChip(this, {
                  entityId: outdoorEid,
                  icon: "mdi:weather-partly-cloudy",
                  label: outdoorText,
                  compact: true,
                })
              : nothing
          }
          ${
            data.gateway_connected === false
              ? renderEntityChip(this, {
                  icon: "mdi:lan-disconnect",
                  label: common.gateway_offline,
                  tone: "error",
                  compact: true,
                })
              : offlineCount > 0
                ? renderEntityChip(this, {
                    icon: "mdi:lan-disconnect",
                    label: this._t("rooms_offline", { count: formatInteger(offlineCount, lang) }),
                    tone: "error",
                    compact: true,
                  })
                : showInitializingChip
                  ? renderEntityChip(this, {
                      icon: "mdi:progress-clock",
                      label: common.initializing,
                      compact: true,
                      muted: true,
                    })
                  : renderEntityChip(this, {
                      label:
                        unitCount === 1
                          ? common.rooms_count_one
                          : this._common("rooms_count", {
                              count: formatInteger(unitCount, lang),
                            }),
                      compact: true,
                      muted: true,
                    })
          }
        </div>
      `,
    });
  }

  private _renderMetricCell(
    unitName: string,
    metricLabel: string,
    valueText: string,
    entityId: string | undefined,
    lang: string,
    opts?: {
      tone?: ChipTone;
      pill?: boolean;
      subText?: string | null;
      subAriaHidden?: boolean;
      title?: string | null;
      riskIcon?: string | null;
      riskSrText?: string | null;
      srValueText?: string;
      srMetricLabel?: string;
      showMobileLabel?: boolean;
      extraCls?: string;
    },
  ): TemplateResult {
    const tone = opts?.tone ?? "neutral";
    const isMuted = valueText === "—";
    const subText = opts?.subText ?? null;
    const title = opts?.title?.trim() || "";
    const riskIcon = !isMuted ? (opts?.riskIcon ?? null) : null;
    const riskSrText = !isMuted ? (opts?.riskSrText ?? null) : null;
    const toneCls = isMuted ? " is-muted" : chipToneClass(tone);
    const pillCls = opts?.pill && !isMuted ? " is-pill" : "";
    const targetEntityId = !isMuted || subText ? cleanEntityId(entityId) : undefined;
    const fullMetricLabel = opts?.srMetricLabel ?? metricLabel;
    const openDetailsSr = targetEntityId
      ? this._t("open_details", { unit: unitName, metric: fullMetricLabel })
      : null;
    const mobileLabelCls = opts?.showMobileLabel ? "cm-cell-lbl" : "cm-cell-lbl mv-sr-only";
    const riskIconEl = riskIcon
      ? html`<ha-icon class="cm-risk-icon" icon=${riskIcon} aria-hidden="true"></ha-icon>`
      : nothing;
    const inner = html`
      <span class="cm-val-inner">
        <span class=${mobileLabelCls}>${opts?.showMobileLabel ? metricLabel : fullMetricLabel} </span>
        ${
          opts?.srValueText
            ? html`
                <span class="cm-val-main${toneCls}${pillCls}" aria-hidden="true">${valueText}</span>
                <span class="mv-sr-only">${opts.srValueText}</span>
              `
            : html`<span class="cm-val-main${toneCls}${pillCls}">${riskIconEl}${valueText}</span>`
        }
        ${riskSrText ? html`<span class="mv-sr-only"> (${riskSrText})</span>` : nothing}
        ${
          subText
            ? html` <span class="cm-val-sub" aria-hidden=${opts?.subAriaHidden ? "true" : nothing}>${subText}</span>`
            : nothing
        }
        ${openDetailsSr ? html`<span class="mv-sr-only">${formatDashSep(lang)}${openDetailsSr}</span>` : nothing}
      </span>
    `;

    return html`
      <div class="cm-cell${opts?.extraCls ? ` ${opts.extraCls}` : ""}" role="cell">
        ${
          targetEntityId
            ? html`
                <button
                  type="button"
                  class="cm-val-btn"
                  title=${title || nothing}
                  @click=${() => dispatchMoreInfo(this, targetEntityId)}
                >
                  ${inner}
                </button>
              `
            : html`<span class="cm-val-static" title=${title || nothing}>${inner}</span>`
        }
      </div>
    `;
  }

  private _renderDehumCell(
    unit: ClimateMatrixUnitPayload,
    unitName: string,
    dehumPossible: boolean | null,
    lang: string,
    labels: ClimateMatrixLabels,
    common: CommonLabels,
  ): TemplateResult {
    if (dehumPossible === null) {
      return html`
        <div class="cm-cell cm-cell-dehum" role="cell">
          <span class="cm-val-static">
            <span class="cm-val-inner">
              <span class="cm-cell-lbl">${labels.col_dehum} </span>
              <span class="mv-sr-only">${labels.col_dehum_aria} </span>
              <span class="cm-val-main is-muted">—</span>
            </span>
          </span>
        </div>
      `;
    }

    const tipText = formatDehumTooltip(
      dehumPossible,
      unit.absolute_humidity_supply_air,
      unit.absolute_humidity_extract_air,
      lang,
    );
    const statusLabel = dehumPossible ? common.dehumidify_possible : labels.dehum_not_possible;
    const icon = dehumPossible ? "mdi:water-minus-outline" : "mdi:water-off-outline";

    return html`
      <div class="cm-cell cm-cell-dehum" role="cell">
        <span class="cm-dehum-wrap">
          <span class="cm-cell-lbl">${labels.col_dehum}</span>
          <ha-icon
            class="cm-dehum-icon ${dehumPossible ? "is-ok" : "is-muted"}"
            icon=${icon}
            aria-hidden="true"
          ></ha-icon>
          <span class="mv-sr-only">${statusLabel}</span>
          <mv-tooltip
            .text=${tipText}
            .label=${this._t("dehum_tooltip_aria", { unit: unitName })}
          ></mv-tooltip>
        </span>
      </div>
    `;
  }

  private _renderRoomCell(
    unit: ClimateMatrixUnitPayload,
    unitName: string,
    mode: MatrixModeBadge | null,
    canNav: boolean,
    fallbackEntity: string | undefined,
    common: CommonLabels,
  ): TemplateResult {
    return html`
      <div class="cm-room-cell" role="rowheader">
        <div class="cm-room-head">
          ${
            canNav
              ? html`
                  <a
                    class="cm-room-link"
                    href=${resolveRoomHref(unit.navigation_path, this)}
                    aria-label=${this._common("open_room", { unit: unitName })}
                    @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, unit.navigation_path)}
                  >
                    <span class="cm-room-name">${unitName}</span>
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `
              : fallbackEntity
                ? html`
                    <button
                      type="button"
                      class="cm-room-link"
                      @click=${() => dispatchMoreInfo(this, fallbackEntity)}
                    >
                      <span class="cm-room-name">${unitName}</span>
                      <span class="mv-sr-only"> (${common.open_details})</span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
                : html`<span class="cm-room-static">${unitName}</span>`
          }
          ${
            mode
              ? renderEntityChip(this, {
                  icon: mode.icon,
                  label: mode.label,
                  tone: mode.tone,
                  compact: true,
                  extraClass: "cm-mode-chip",
                })
              : nothing
          }
        </div>
      </div>
    `;
  }

  private _renderRow(
    unit: ClimateMatrixUnitPayload,
    cols: MatrixColumns,
    lang: string,
    labels: ClimateMatrixLabels,
    common: CommonLabels,
    gatewayOffline: boolean,
  ): TemplateResult {
    const isOnline = unit.available === true && !gatewayOffline;
    const entities = unit.entities ?? {};
    const unitName = unit.name.trim() || unit.key;
    const mode = matrixModeBadge(unit, labels, common, gatewayOffline);

    const supplyFlow = isOnline ? finiteNumber(unit.supply_air_flow) : null;
    const extractFlow = isOnline ? finiteNumber(unit.extract_air_flow) : null;
    const airflowEntity =
      supplyFlow === null && extractFlow !== null
        ? (cleanEntityId(entities.extract_air_flow) ?? cleanEntityId(entities.supply_air_flow))
        : (cleanEntityId(entities.supply_air_flow) ?? cleanEntityId(entities.extract_air_flow));
    const airflowUnit = resolveAirflowUnit(this._widget.hass, airflowEntity);
    const airflow = formatMatrixAirflow(supplyFlow, extractFlow, lang, airflowUnit);
    const airflowSr = airflow.split
      ? this._t("airflow_aria", {
          supply:
            supplyFlow !== null
              ? formatAirflow(supplyFlow, false, lang, airflowUnit)
              : common.unknown,
          extract:
            extractFlow !== null
              ? formatAirflow(extractFlow, false, lang, airflowUnit)
              : common.unknown,
        })
      : undefined;

    const canNav = canNavigateRoom(unit.navigation_path, this._config.room_navigation_enabled);
    const fallbackEntity = canNav ? undefined : _resolveRoomFallbackEntity(entities, isOnline);

    const roomTemp = isOnline ? finiteNumber(unit.extract_air_temperature) : null;
    const tempEntity = cleanEntityId(entities.extract_air_temperature);
    const tempText =
      roomTemp !== null
        ? formatTemperature(
            roomTemp,
            1,
            lang,
            resolveTemperatureUnit(this._widget.hass, tempEntity),
          )
        : "—";

    const humidity = isOnline ? finiteNumber(unit.humidity_extract_air) : null;
    const moldRisk = isOnline ? unit.mold_risk : null;
    const humidityTone = matrixHumidityTone(humidity, moldRisk);
    const rhText = humidity !== null ? formatPercent(humidity, 0, lang) : "—";
    const dewPoint =
      isOnline && humidity !== null ? finiteNumber(unit.dew_point_extract_air) : null;
    const dewPointUnit = resolveTemperatureUnit(
      this._widget.hass,
      cleanEntityId(entities.dew_point_extract_air),
    );
    const humidityTitle = formatMatrixDewPointTooltip(
      dewPoint,
      labels.dew_point_short,
      lang,
      dewPointUnit,
    );
    const dewPointSub = formatMatrixDewPointTooltip(
      dewPoint,
      labels.dew_point_compact,
      lang,
      dewPointUnit,
    );
    const moldRiskIcon =
      moldRisk === "high" ? "mdi:alert" : moldRisk === "elevated" ? "mdi:alert-outline" : null;
    const moldRiskSr =
      moldRisk === "high"
        ? labels.mold_risk_high_sr
        : moldRisk === "elevated"
          ? labels.mold_risk_elevated_sr
          : null;

    const co2 = isOnline ? finiteNumber(unit.co2_extract_air) : null;
    const co2Tone = co2ChipTone(co2);
    const co2Text = co2 !== null ? `${formatInteger(co2, lang)}\u00a0ppm` : "—";

    const supplyVoc = isOnline ? finiteNumber(unit.voc_supply_air) : null;
    const extractVoc = isOnline ? finiteNumber(unit.voc_extract_air) : null;
    const vocValue = supplyVoc ?? extractVoc;
    const vocEntity =
      supplyVoc !== null
        ? cleanEntityId(entities.voc_supply_air)
        : extractVoc !== null
          ? cleanEntityId(entities.voc_extract_air)
          : undefined;
    const vocTone = matrixVocTone(vocValue);
    const vocText = vocValue !== null ? `${formatInteger(vocValue, lang)}\u00a0ppm` : "—";

    const hrvEff = isOnline ? finiteNumber(unit.heat_recovery_efficiency) : null;
    const hrvPower = isOnline ? finiteNumber(unit.heat_recovery_power_w) : null;
    const hrvEntity =
      hrvEff !== null
        ? (cleanEntityId(entities.heat_recovery_efficiency) ??
          cleanEntityId(entities.heat_recovery_power))
        : hrvPower !== null
          ? cleanEntityId(entities.heat_recovery_power)
          : undefined;
    const hrvPowerUnit = resolvePowerUnit(
      this._widget.hass,
      cleanEntityId(entities.heat_recovery_power),
    );
    const hrvText = hrvEff !== null ? formatPercent(hrvEff, 0, lang) : "—";
    const hrvPowerSub =
      hrvPower !== null
        ? hrvPowerUnit !== "W"
          ? formatPower(hrvPower, 1, lang, hrvPowerUnit)
          : this._t("hrv_power_hint", { power: formatInteger(hrvPower, lang) })
        : null;

    const dehumPossible =
      isOnline && typeof unit.dehumidification_possible === "boolean"
        ? unit.dehumidification_possible
        : null;

    const isInitializing = !isOnline && unit.initializing === true && !gatewayOffline;
    const rowStateCls = isOnline ? "" : isInitializing ? "is-initializing" : "is-offline";

    return html`
      <div class="cm-row ${rowStateCls}" role="row">
        ${this._renderRoomCell(unit, unitName, mode, canNav, fallbackEntity, common)}

        ${this._renderMetricCell(unitName, common.airflow, airflow.text, airflowEntity, lang, {
          subText: airflow.split ? airflowUnit : null,
          subAriaHidden: airflow.split,
          srValueText: airflowSr,
          extraCls: "cm-cell-airflow",
        })}

        ${
          cols.hasTemp
            ? this._renderMetricCell(unitName, labels.col_temp, tempText, tempEntity, lang, {
                srMetricLabel: common.temperature,
                showMobileLabel: true,
              })
            : nothing
        }

        ${
          cols.hasHumidity
            ? this._renderMetricCell(
                unitName,
                labels.col_humidity,
                rhText,
                entities.humidity_extract_air,
                lang,
                {
                  srMetricLabel: common.humidity,
                  tone: humidityTone,
                  pill: _isAlertPillTone(humidityTone),
                  subText: dewPointSub,
                  title: humidityTitle,
                  riskIcon: moldRiskIcon,
                  riskSrText: moldRiskSr,
                  showMobileLabel: true,
                },
              )
            : nothing
        }

        ${
          cols.hasCo2
            ? this._renderMetricCell(
                unitName,
                common.co2,
                co2Text,
                entities.co2_extract_air,
                lang,
                {
                  tone: co2Tone,
                  pill: _isAlertPillTone(co2Tone),
                  showMobileLabel: true,
                },
              )
            : nothing
        }

        ${
          cols.hasVoc
            ? this._renderMetricCell(unitName, common.voc, vocText, vocEntity, lang, {
                tone: vocTone,
                pill: _isAlertPillTone(vocTone),
                showMobileLabel: true,
              })
            : nothing
        }

        ${
          cols.hasHrv
            ? this._renderMetricCell(unitName, common.hrv, hrvText, hrvEntity, lang, {
                subText: hrvPowerSub,
                showMobileLabel: true,
              })
            : nothing
        }

        ${
          cols.hasDehum
            ? this._renderDehumCell(unit, unitName, dehumPossible, lang, labels, common)
            : nothing
        }
      </div>
    `;
  }

  protected override render(): TemplateResult {
    const lang = this._lang();
    const { data, loading, error } = this._widget;
    const chrome = renderCardChromeState({
      loading,
      hasData: Boolean(data?.found && data.units.length > 0),
      error,
      lang,
      skeletonHeights: [24, 42, 42, 42],
      onRetry: this._widget.retry,
      emptyIcon: "mdi:thermometer-lines",
    });
    if (chrome) return chrome;
    const resolvedData = data as ClimateMatrixPayload;

    const labels = resolveCardLabels(CLIMATE_MATRIX_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const visibleUnits = selectMatrixUnits(resolvedData.units);
    const cols = detectMatrixColumns(visibleUnits);
    const colCount = countMatrixColumns(cols);
    const summary = summarizeMatrix(visibleUnits);
    const gatewayOffline = resolvedData.gateway_connected === false;
    const isManyRooms = visibleUnits.length > _MANY_ROOMS_COLLAPSE_LIMIT;
    const orderedUnits = isManyRooms
      ? prioritizeMatrixUnits(visibleUnits, gatewayOffline)
      : visibleUnits;
    const renderedUnits =
      isManyRooms && !this._showAllRooms
        ? orderedUnits.slice(0, _MANY_ROOMS_COLLAPSE_LIMIT)
        : orderedUnits;
    const hiddenRoomCount = orderedUnits.length - renderedUnits.length;
    const de = isGermanLang(lang);
    const allInitializing =
      !gatewayOffline && summary.total > 0 && summary.initializing === summary.total;
    const badgeTone: IconBadgeTone =
      gatewayOffline || summary.tone === "red"
        ? "error"
        : summary.tone === "amber"
          ? "warn"
          : allInitializing
            ? "off"
            : "primary";
    const gridTemplate = buildMatrixGridTemplate(cols);

    const showHeaderlessAlert = this._config.show_header === false && gatewayOffline;

    return html`
      <ha-card>
        ${this._renderHeader(resolvedData, visibleUnits.length, summary.offline, summary.initializing, badgeTone, lang, labels, common)}
        ${renderPostLoadErrorBanner(error, common.retry, this._widget.retry, "cm-post-error")}
        <div
          class="mv-alert-stack cm-offline-alert ${showHeaderlessAlert ? "" : "is-empty"}"
          role="status"
          aria-live="polite"
        >
          ${
            showHeaderlessAlert
              ? renderAlertRow({
                  severity: "error",
                  icon: "mdi:lan-disconnect",
                  title: common.gateway_offline,
                })
              : nothing
          }
        </div>
        <div
          class="cm-table${isManyRooms ? " is-many-rooms" : ""}"
          role="table"
          data-cols=${colCount}
          aria-label=${labels.title}
          style="--cm-cols:${gridTemplate}"
        >
          <div class="cm-head-group" role="rowgroup">
            <div class="cm-head" role="row">
              <span class="cm-col-head is-room" role="columnheader">${common.room}</span>
              <span class="cm-col-head" role="columnheader">${common.airflow}</span>
              ${
                cols.hasTemp
                  ? html`<span class="cm-col-head" role="columnheader" title=${common.temperature}>${labels.col_temp}</span>`
                  : nothing
              }
              ${
                cols.hasHumidity
                  ? html`<span class="cm-col-head" role="columnheader" title=${common.humidity}>${labels.col_humidity}</span>`
                  : nothing
              }
              ${
                cols.hasCo2
                  ? html`<span class="cm-col-head" role="columnheader">${common.co2}</span>`
                  : nothing
              }
              ${
                cols.hasVoc
                  ? html`<span class="cm-col-head" role="columnheader">${common.voc}</span>`
                  : nothing
              }
              ${
                cols.hasHrv
                  ? html`<span class="cm-col-head" role="columnheader" title=${common.heat_recovery}>${common.hrv}</span>`
                  : nothing
              }
              ${
                cols.hasDehum
                  ? html`<span class="cm-col-head is-center" role="columnheader" title=${labels.col_dehum_aria}>${labels.col_dehum}</span>`
                  : nothing
              }
            </div>
          </div>
          <div class="cm-body" role="rowgroup">
            ${renderedUnits.map((unit) =>
              this._renderRow(unit, cols, lang, labels, common, gatewayOffline),
            )}
          </div>
        </div>
        ${
          isManyRooms
            ? html`
                <div class="cm-overflow-row">
                  <button
                    type="button"
                    class="mv-btn-secondary cm-overflow-toggle"
                    aria-expanded=${this._showAllRooms ? "true" : "false"}
                    @click=${() => {
                      this._showAllRooms = !this._showAllRooms;
                    }}
                  >
                    <ha-icon
                      icon=${this._showAllRooms ? "mdi:chevron-up" : "mdi:chevron-down"}
                      aria-hidden="true"
                    ></ha-icon>
                    <span>
                      ${
                        this._showAllRooms
                          ? de
                            ? "Weniger anzeigen"
                            : "Show fewer rooms"
                          : de
                            ? `Alle ${formatInteger(orderedUnits.length, lang)} Räume anzeigen (+${formatInteger(hiddenRoomCount, lang)})`
                            : `Show all ${formatInteger(orderedUnits.length, lang)} rooms (+${formatInteger(hiddenRoomCount, lang)})`
                      }
                    </span>
                  </button>
                </div>
              `
            : nothing
        }
      </ha-card>
    `;
  }
}
