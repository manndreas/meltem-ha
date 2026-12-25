/**
 * `custom:meltem-climate-matrix-card` — Compact multi-room live climate &
 * ventilation comparison table (1 row per room) for wall tablets and 4+ units.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import "../../components/tooltip.ts";
import { WidgetDataController } from "../../controllers/widget_data.ts";
import {
  CLIMATE_MATRIX_CARD_I18N,
  type ClimateMatrixCardI18nKey,
} from "../../generated/i18n/climate_matrix.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import type { ClimateMatrixPayload, ClimateMatrixUnitPayload } from "../../generated/ws_types.ts";
import {
  formatDashSep,
  formatDecimal,
  formatPercent,
  formatTemperature,
  resolveTemperatureUnit,
} from "../../shared/format.ts";
import {
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_STATUS_TONE_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import type { HomeAssistant } from "../../types.ts";
import {
  chipToneClass,
  renderCardChromeState,
  renderCardHeader,
  renderEntityChip,
  renderPostLoadErrorBanner,
} from "../chrome.ts";
import { cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  buildEntityWatchKey,
  type ChipTone,
  canNavigateRoom,
  co2ChipTone,
  dispatchMoreInfo,
  formatDehumTooltip,
  handleSpaLinkClick,
  resolveCardLabels,
  resolveCardLang,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  buildMatrixGridTemplate,
  type ClimateMatrixCardConfig,
  countMatrixColumns,
  detectMatrixColumns,
  formatMatrixAirflow,
  type MatrixColumns,
  matrixHumidityTone,
  matrixModeBadge,
  matrixVocTone,
  summarizeMatrix,
} from "./climate-matrix-logic.ts";
import { CLIMATE_MATRIX_CARD_STYLES } from "./climate-matrix-styles.ts";

const _META = cardMeta("meltem-climate-matrix-card");
const _WS_TYPE = "meltem_ventilation/climate_matrix";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_climate_matrix";

export class MeltemClimateMatrixCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
    CLIMATE_MATRIX_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
  };

  declare private _config: ClimateMatrixCardConfig;

  private readonly _widget: WidgetDataController<ClimateMatrixPayload>;

  constructor() {
    super();
    this._config = {};
    this._widget = new WidgetDataController<ClimateMatrixPayload>(this, {
      subscribeType: _WS_SUB_TYPE,
      fallbackType: _WS_TYPE,
      getParams: () => ({
        language: resolveCardLang(this._widget.hass, this._config.language),
      }),
      getWatchKey: () => this._watchKey(),
    });
  }

  static getStubConfig(): Record<string, unknown> {
    return _META.stubConfig();
  }

  static getConfigForm(): Record<string, unknown> {
    return _META.configForm ? _META.configForm() : { schema: [] };
  }

  public setConfig(config: ClimateMatrixCardConfig | null | undefined): void {
    const raw = (config && typeof config === "object" ? config : {}) as Record<string, unknown>;
    this._config = {
      ...(raw as ClimateMatrixCardConfig),
      room_navigation_enabled:
        typeof raw.room_navigation_enabled === "boolean" ? raw.room_navigation_enabled : undefined,
      language: typeof raw.language === "string" ? raw.language.trim() || undefined : undefined,
    };
    this._widget.resetForConfig(false);
  }

  public set hass(hass: HomeAssistant | undefined) {
    this._widget.setHass(hass);
  }

  public get hass(): HomeAssistant | undefined {
    return this._widget.hass ?? undefined;
  }

  public getCardSize(): number {
    return resolveCardSize(_META);
  }

  public getGridOptions(): Record<string, unknown> {
    return resolveGridOptions(_META);
  }

  private _watchKey(): string {
    const data = this._widget.data;
    if (!data?.found) return "";
    return buildEntityWatchKey(this._widget.hass?.states, [
      data.outdoor_temperature_entity_id,
      ...data.units.flatMap((unit) => Object.values(unit.entities ?? {})),
    ]);
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _t(key: ClimateMatrixCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(CLIMATE_MATRIX_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _renderHeader(
    data: ClimateMatrixPayload,
    offlineCount: number,
  ): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const lang = this._lang();
    const outdoor = data.outdoor_air_temperature;
    const outdoorEid = data.outdoor_temperature_entity_id;
    const tempUnit = resolveTemperatureUnit(this._widget.hass, outdoorEid);
    const outdoorText =
      outdoor !== null
        ? this._common("outdoor_temp_chip", {
            temp: formatTemperature(outdoor, 1, lang, tempUnit),
          })
        : null;

    return renderCardHeader({
      icon: "mdi:thermometer-lines",
      title: this._t("title"),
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
            offlineCount > 0
              ? renderEntityChip(this, {
                  icon: "mdi:lan-disconnect",
                  label: this._t("rooms_offline", { count: offlineCount }),
                  tone: "error",
                  compact: true,
                })
              : renderEntityChip(this, {
                  label:
                    data.units.length === 1
                      ? this._common("rooms_count_one")
                      : this._common("rooms_count", { count: data.units.length }),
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
    opts?: {
      tone?: ChipTone;
      pill?: boolean;
      subText?: string | null;
      srValueText?: string;
      srMetricLabel?: string;
      showMobileLabel?: boolean;
      extraCls?: string;
    },
  ): TemplateResult {
    const tone = opts?.tone ?? "neutral";
    const isMuted = valueText === "—";
    const toneCls = isMuted ? " is-muted" : chipToneClass(tone);
    const pillCls = opts?.pill && !isMuted ? " is-pill" : "";
    const isInteractive = Boolean(entityId && !isMuted);
    const fullMetricLabel = opts?.srMetricLabel ?? metricLabel;
    const openDetailsSr = this._t("open_details", { unit: unitName, metric: fullMetricLabel });
    const mobileLabelCls = opts?.showMobileLabel ? "cm-cell-lbl" : "cm-cell-lbl mv-sr-only";
    const dashSep = formatDashSep(this._lang());
    const inner = html`
      <span class="cm-val-inner">
        <span class=${mobileLabelCls}>${opts?.showMobileLabel ? metricLabel : fullMetricLabel} </span>
        ${
          opts?.srValueText
            ? html`
                <span class="cm-val-main${toneCls}${pillCls}" aria-hidden="true">${valueText}</span>
                <span class="mv-sr-only">${opts.srValueText}</span>
              `
            : html`<span class="cm-val-main${toneCls}${pillCls}">${valueText}</span>`
        }
        ${opts?.subText ? html` <span class="cm-val-sub">${opts.subText}</span>` : nothing}
        ${isInteractive ? html`<span class="mv-sr-only">${dashSep}${openDetailsSr}</span>` : nothing}
      </span>
    `;

    return html`
      <div class="cm-cell${opts?.extraCls ? ` ${opts.extraCls}` : ""}" role="cell">
        ${
          isInteractive && entityId
            ? html`
                <button
                  type="button"
                  class="cm-val-btn"
                  @click=${() => dispatchMoreInfo(this, entityId)}
                >
                  ${inner}
                </button>
              `
            : html`<span class="cm-val-static">${inner}</span>`
        }
      </div>
    `;
  }

  private _renderDehumCell(unit: ClimateMatrixUnitPayload): TemplateResult {
    const lang = this._lang();
    const labels = resolveCardLabels(CLIMATE_MATRIX_CARD_I18N, lang);
    const val = unit.dehumidification_possible;

    if (val === null) {
      return html`
        <div class="cm-cell cm-cell-dehum" role="cell">
          <span class="cm-val-static">
            <span class="cm-val-inner">
              <span class="cm-cell-lbl mv-sr-only">${labels.col_dehum_aria} </span>
              <span class="cm-val-main is-muted">—</span>
            </span>
          </span>
        </div>
      `;
    }

    const tipText = formatDehumTooltip(
      unit.dehumidification_possible,
      unit.absolute_humidity_supply_air,
      unit.absolute_humidity_extract_air,
      lang,
    );
    const statusLabel = val ? this._common("dehumidify_possible") : labels.dehum_not_possible;
    const icon = val ? "mdi:water-minus-outline" : "mdi:water-off-outline";

    return html`
      <div class="cm-cell cm-cell-dehum" role="cell">
        <span class="cm-dehum-wrap">
          <ha-icon
            class="cm-dehum-icon ${val ? "is-ok" : "is-muted"}"
            icon=${icon}
            aria-hidden="true"
          ></ha-icon>
          <span class="mv-sr-only">${statusLabel}</span>
          <mv-tooltip
            text=${tipText}
            label=${this._t("dehum_tooltip_aria", { unit: unit.name })}
          ></mv-tooltip>
        </span>
      </div>
    `;
  }

  private _renderRow(unit: ClimateMatrixUnitPayload, cols: MatrixColumns): TemplateResult {
    const lang = this._lang();
    const labels = resolveCardLabels(CLIMATE_MATRIX_CARD_I18N, lang);
    const common = resolveCardLabels(COMMON_UI_I18N, lang);
    const mode = matrixModeBadge(unit, labels, common);
    const airflow = formatMatrixAirflow(unit.supply_air_flow, unit.extract_air_flow);
    const canNav = canNavigateRoom(unit.navigation_path, this._config.room_navigation_enabled);
    const fallbackEntity =
      unit.entities.extract_air_temperature ??
      unit.entities.supply_air_flow ??
      unit.entities.connectivity;

    const vocValue = unit.voc_supply_air ?? unit.voc_extract_air;
    const vocEntity = unit.entities.voc_supply_air ?? unit.entities.voc_extract_air;

    const tempUnit = resolveTemperatureUnit(
      this._widget.hass,
      unit.entities.extract_air_temperature,
    );
    const tempText =
      unit.extract_air_temperature !== null
        ? formatTemperature(unit.extract_air_temperature, 1, lang, tempUnit)
        : "—";
    const rhText =
      unit.humidity_extract_air !== null ? formatPercent(unit.humidity_extract_air, 0, lang) : "—";
    const co2Text = unit.co2_extract_air !== null ? `${unit.co2_extract_air}\u00a0ppm` : "—";
    const vocText = vocValue !== null ? `${vocValue}\u00a0ppm` : "—";
    const hrvText =
      unit.heat_recovery_efficiency !== null
        ? formatPercent(unit.heat_recovery_efficiency, 0, lang)
        : "—";
    const hrvPowerSub =
      unit.heat_recovery_power_w !== null
        ? this._t("hrv_power_hint", {
            power: formatDecimal(unit.heat_recovery_power_w, 0, lang),
          })
        : null;

    const airflowSr =
      airflow.split && unit.supply_air_flow !== null && unit.extract_air_flow !== null
        ? this._t("airflow_aria", {
            supply: `${unit.supply_air_flow}\u00a0m³/h`,
            extract: `${unit.extract_air_flow}\u00a0m³/h`,
          })
        : undefined;

    return html`
      <div class="cm-row ${unit.available ? "" : "is-offline"}" role="row">
        <div class="cm-room-cell" role="rowheader">
          <div class="cm-room-head">
            ${
              canNav
                ? html`
                    <a
                      class="cm-room-link"
                      href=${resolveRoomHref(unit.navigation_path)}
                      aria-label=${this._common("open_room", { unit: unit.name })}
                      @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, unit.navigation_path)}
                    >
                      <span class="cm-room-name">${unit.name}</span>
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
                        <span class="cm-room-name">${unit.name}</span>
                        <span class="mv-sr-only"> (${common.open_details})</span>
                        <ha-icon
                          class="mv-drill-icon"
                          icon="mdi:information-outline"
                          aria-hidden="true"
                        ></ha-icon>
                      </button>
                    `
                  : html`<span class="cm-room-static">${unit.name}</span>`
            }
            ${renderEntityChip(this, {
              icon: mode.icon,
              label: mode.label,
              tone: mode.tone,
              compact: true,
              extraClass: "cm-mode-chip",
            })}
          </div>
        </div>

        ${this._renderMetricCell(
          unit.name,
          common.airflow,
          airflow.text,
          unit.entities.supply_air_flow ?? unit.entities.extract_air_flow,
          {
            srValueText: airflowSr,
            extraCls: "cm-cell-airflow",
          },
        )}

        ${
          cols.hasTemp
            ? this._renderMetricCell(
                unit.name,
                labels.col_temp,
                tempText,
                unit.entities.extract_air_temperature,
                { srMetricLabel: common.temperature },
              )
            : nothing
        }

        ${
          cols.hasHumidity
            ? this._renderMetricCell(
                unit.name,
                labels.col_humidity,
                rhText,
                unit.entities.humidity_extract_air,
                {
                  srMetricLabel: common.humidity,
                  tone: matrixHumidityTone(unit.humidity_extract_air),
                  pill: matrixHumidityTone(unit.humidity_extract_air) === "warn",
                },
              )
            : nothing
        }

        ${
          cols.hasCo2
            ? this._renderMetricCell(
                unit.name,
                common.co2,
                co2Text,
                unit.entities.co2_extract_air,
                {
                  tone: co2ChipTone(unit.co2_extract_air),
                  pill: unit.co2_extract_air !== null && unit.co2_extract_air >= 800,
                  showMobileLabel: true,
                },
              )
            : nothing
        }

        ${
          cols.hasVoc
            ? this._renderMetricCell(unit.name, common.voc, vocText, vocEntity, {
                tone: matrixVocTone(vocValue),
                pill: vocValue !== null && vocValue >= 500,
                showMobileLabel: true,
              })
            : nothing
        }

        ${
          cols.hasHrv
            ? this._renderMetricCell(
                unit.name,
                common.hrv,
                hrvText,
                unit.entities.heat_recovery_efficiency,
                {
                  subText: hrvPowerSub,
                  showMobileLabel: true,
                },
              )
            : nothing
        }

        ${cols.hasDehum ? this._renderDehumCell(unit) : nothing}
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
      onRetry: () => this._widget.retry(),
      emptyIcon: "mdi:thermometer-lines",
    });
    if (chrome) return chrome;
    const resolvedData = data as ClimateMatrixPayload;

    const cols = detectMatrixColumns(resolvedData.units);
    const colCount = countMatrixColumns(cols);
    const summary = summarizeMatrix(resolvedData.units);
    const gridTemplate = buildMatrixGridTemplate(cols);

    return html`
      <ha-card class="tone-${summary.tone}">
        ${this._renderHeader(resolvedData, summary.offline)}
        ${
          error
            ? html`
                <div class="cm-post-error">
                  ${renderPostLoadErrorBanner(error, tCard(COMMON_UI_I18N, lang, "retry"), () =>
                    this._widget.retry(),
                  )}
                </div>
              `
            : nothing
        }
        <div
          class="cm-table"
          role="table"
          data-cols=${colCount}
          aria-label=${this._t("title")}
          style="--cm-cols:${gridTemplate}"
        >
          <div class="cm-head-group" role="rowgroup">
            <div class="cm-head" role="row">
              <span class="cm-col-head is-room" role="columnheader">${this._common("room")}</span>
              <span class="cm-col-head" role="columnheader">${this._common("airflow")}</span>
              ${
                cols.hasTemp
                  ? html`<span class="cm-col-head" role="columnheader">${this._t("col_temp")}</span>`
                  : nothing
              }
              ${
                cols.hasHumidity
                  ? html`<span class="cm-col-head" role="columnheader">${this._t("col_humidity")}</span>`
                  : nothing
              }
              ${
                cols.hasCo2
                  ? html`<span class="cm-col-head" role="columnheader">${this._common("co2")}</span>`
                  : nothing
              }
              ${
                cols.hasVoc
                  ? html`<span class="cm-col-head" role="columnheader">${this._common("voc")}</span>`
                  : nothing
              }
              ${
                cols.hasHrv
                  ? html`<span class="cm-col-head" role="columnheader">${this._common("hrv")}</span>`
                  : nothing
              }
              ${
                cols.hasDehum
                  ? html`<span class="cm-col-head is-center" role="columnheader" title=${this._t("col_dehum_aria")}>${this._t("col_dehum")}</span>`
                  : nothing
              }
            </div>
          </div>
          <div class="cm-body" role="rowgroup">
            ${resolvedData.units.map((unit) => this._renderRow(unit, cols))}
          </div>
        </div>
      </ha-card>
    `;
  }
}
