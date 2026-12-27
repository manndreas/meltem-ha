/**
 * `custom:meltem-filter-maintenance-card` — Standalone resident-facing filter
 * replacement countdown and optional operating hours card for Meltem Modbus.
 */

import { html, LitElement, nothing, type TemplateResult } from "lit";

import { WidgetDataController } from "../../controllers/widget_data.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  FILTER_MAINTENANCE_CARD_I18N,
  type FilterMaintenanceCardI18nKey,
} from "../../generated/i18n/filter_maintenance.ts";
import type {
  FilterMaintenanceItemPayload,
  FilterMaintenancePayload,
} from "../../generated/ws_types.ts";
import { formatInteger } from "../../shared/format.ts";
import {
  MV_BORDERED_LIST_STYLES,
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
import { type CardConfigForm, cardMeta, resolveCardSize, resolveGridOptions } from "../meta.ts";
import {
  buildEntityWatchKey,
  type ChipTone,
  canNavigateRoom,
  dispatchMoreInfo,
  handleSpaLinkClick,
  resolveCardLang,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  type FilterSummaryCounts,
  type FilterUrgencyKind,
  filterBarPercent,
  filterCardTone,
  filterUrgency,
  formatEstimatedDueDate,
  formatOperatingHoursYears,
  summarizeFilters,
} from "./filter-maintenance-logic.ts";
import { FILTER_MAINTENANCE_CARD_STYLES } from "./filter-maintenance-styles.ts";

export interface FilterMaintenanceCardConfig {
  type?: string;
  show_header?: boolean;
  room_navigation_enabled?: boolean;
  language?: string;
}

interface HeaderBadgeSpec {
  readonly tone: ChipTone;
  readonly icon: string;
  readonly text: string;
}

interface HoursMetaSpec {
  readonly hours: number | null;
  readonly entityId: string | null;
  readonly exactKey: "filter_hours" | "filter_motor_hours";
  readonly exactVar: "op" | "fan";
  readonly yearsKey: "filter_hours_years" | "filter_motor_hours_years";
}

const _META = cardMeta("meltem-filter-maintenance-card");
const _WS_TYPE = "meltem_ventilation/filter_maintenance";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_filter_maintenance";

const _URGENCY_TONE: Readonly<Record<FilterUrgencyKind, ChipTone>> = {
  ok: "ok",
  soon: "warn",
  due: "error",
  unavailable: "neutral",
  unknown: "neutral",
};

function _cleanEntityId(entityId: string | null | undefined): string | null {
  if (typeof entityId !== "string") return null;
  const trimmed = entityId.trim();
  return trimmed || null;
}

function _finiteNonNegativeHours(hours: number | null | undefined): number | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) return null;
  return hours;
}

export class MeltemFilterMaintenanceCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_BORDERED_LIST_STYLES,
    MV_CHIP_STYLES,
    MV_STATUS_TONE_STYLES,
    FILTER_MAINTENANCE_CARD_STYLES,
  ];

  static override properties = {
    _config: { state: true },
  };

  declare private _config: FilterMaintenanceCardConfig;

  private readonly _widget: WidgetDataController<FilterMaintenancePayload>;

  constructor() {
    super();
    this._config = {};
    this._widget = new WidgetDataController<FilterMaintenancePayload>(this, {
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

  static getConfigForm(): CardConfigForm {
    return _META.configForm!();
  }

  public setConfig(config: FilterMaintenanceCardConfig | null | undefined): void {
    const raw =
      config && typeof config === "object" && !Array.isArray(config)
        ? (config as Record<string, unknown>)
        : {};
    const prevLang = resolveCardLang(this._widget.hass, this._config.language);
    const nextConfig: FilterMaintenanceCardConfig = {
      type: typeof raw.type === "string" ? raw.type : undefined,
      show_header: typeof raw.show_header === "boolean" ? raw.show_header : undefined,
      room_navigation_enabled:
        typeof raw.room_navigation_enabled === "boolean" ? raw.room_navigation_enabled : undefined,
      language: typeof raw.language === "string" ? raw.language.trim() || undefined : undefined,
    };
    this._config = nextConfig;
    if (resolveCardLang(this._widget.hass, nextConfig.language) !== prevLang) {
      this._widget.resetForConfig(false);
    }
  }

  public set hass(hass: HomeAssistant | null | undefined) {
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
    const ids: Array<string | null | undefined> = [];
    for (const flt of data.filters) {
      ids.push(
        flt.filter_entity_id,
        flt.days_entity_id,
        flt.operating_hours_entity_id,
        flt.fan_motor_hours_entity_id,
      );
    }
    return buildEntityWatchKey(this._widget.hass?.states, ids);
  }

  private _lang(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _t(key: FilterMaintenanceCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(FILTER_MAINTENANCE_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _resolveHeaderBadge(summary: FilterSummaryCounts): HeaderBadgeSpec {
    if (summary.due > 0) {
      return {
        tone: "error",
        icon: "mdi:alert-circle-outline",
        text: this._t("filters_due_count", { count: summary.due }),
      };
    }
    if (summary.soon > 0) {
      return {
        tone: "warn",
        icon: "mdi:alert-outline",
        text: this._t("filters_soon_count", { count: summary.soon }),
      };
    }
    const missing = summary.unavailable + summary.unknown;
    if (missing === summary.total) {
      return summary.unavailable === summary.total
        ? { tone: "neutral", icon: "mdi:alert-circle-outline", text: this._common("unavailable") }
        : { tone: "info", icon: "mdi:clock-outline", text: this._common("waiting") };
    }
    if (missing > 0) {
      return {
        tone: "neutral",
        icon: "mdi:clock-outline",
        text: this._t("filters_partial_ok", { ok: summary.ok, total: summary.total }),
      };
    }
    return {
      tone: "ok",
      icon: "mdi:check-circle-outline",
      text: this._t("filters_all_ok"),
    };
  }

  private _renderHeader(summary: FilterSummaryCounts): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const badge = this._resolveHeaderBadge(summary);
    return renderCardHeader({
      icon: "mdi:air-filter",
      title: this._t("title"),
      heading: true,
      trailing: renderEntityChip(this, {
        icon: badge.icon,
        label: badge.text,
        tone: badge.tone,
      }),
    });
  }

  private _formatRowStatus(
    item: FilterMaintenanceItemPayload,
    urgency: FilterUrgencyKind,
    nowMs: number,
    lang: string,
  ): string {
    if (urgency === "due") return this._t("filter_due");
    if (urgency === "unavailable") return this._common("unavailable");
    if (urgency === "unknown") return this._common("unknown");
    const baseStatus = this._t("filter_days_left", {
      days: formatInteger(item.days_until_filter_change, lang),
    });
    const estDate = formatEstimatedDueDate(item.days_until_filter_change, nowMs, lang);
    return estDate
      ? `${baseStatus} · ${this._t("filter_due_date", { date: estDate })}`
      : baseStatus;
  }

  private _renderHoursMeta(
    spec: HoursMetaSpec,
    unitLabel: string,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (spec.hours === null) return nothing;
    const exactText = this._t(spec.exactKey, {
      [spec.exactVar]: formatInteger(spec.hours, lang),
    });
    const years = formatOperatingHoursYears(spec.hours, lang);
    const displayText = years !== null ? this._t(spec.yearsKey, { years }) : exactText;
    const title = years !== null ? exactText : nothing;
    const entityId = spec.entityId;
    if (entityId) {
      return html`
        <button
          type="button"
          class="fm-meta-link"
          title=${title}
          aria-label=${unitLabel ? `${unitLabel}: ${displayText}` : nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${displayText}
        </button>
      `;
    }
    return html`<span title=${title}>${displayText}</span>`;
  }

  private _renderFilterRow(item: FilterMaintenanceItemPayload, nowMs: number): TemplateResult {
    const lang = this._lang();
    const urgency = filterUrgency(item);
    const pct = filterBarPercent(item);
    const statusText = this._formatRowStatus(item, urgency, nowMs, lang);
    const statusChipClass = `mv-chip fm-filter-status${chipToneClass(_URGENCY_TONE[urgency])}`;
    const daysEntityId = _cleanEntityId(item.days_entity_id);
    const filterEntityId = _cleanEntityId(item.filter_entity_id);
    const opEntityId = _cleanEntityId(item.operating_hours_entity_id);
    const fanEntityId = _cleanEntityId(item.fan_motor_hours_entity_id);
    const targetEntity = daysEntityId ?? filterEntityId;
    const fallbackNameEntity = targetEntity ?? opEntityId ?? fanEntityId;
    const opHours = _finiteNonNegativeHours(item.operating_hours);
    const fanHours = _finiteNonNegativeHours(item.fan_motor_hours);
    const hasHours = opHours !== null || fanHours !== null;
    const canNav = canNavigateRoom(item.navigation_path, this._config.room_navigation_enabled);
    const unitLabel = item.name.trim();
    const profileLabel = item.profile_label.trim();
    const nameText = html`
      <span class="fm-filter-name-text">
        <span>${item.name}</span>
        ${profileLabel ? html`<span class="fm-profile-tag">${profileLabel}</span>` : nothing}
      </span>
    `;

    return html`
      <div class="mv-bordered-row fm-filter-row" role="listitem">
        <div class="fm-filter-top">
          ${
            canNav
              ? html`
                  <a
                    class="fm-filter-name-btn"
                    href=${resolveRoomHref(item.navigation_path, this)}
                    @click=${(ev: MouseEvent) => handleSpaLinkClick(ev, item.navigation_path)}
                  >
                    ${nameText}
                    <ha-icon
                      class="mv-drill-icon"
                      icon="mdi:chevron-right"
                      aria-hidden="true"
                    ></ha-icon>
                  </a>
                `
              : fallbackNameEntity
                ? html`
                    <button
                      type="button"
                      class="fm-filter-name-btn"
                      @click=${() => dispatchMoreInfo(this, fallbackNameEntity)}
                    >
                      ${nameText}
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
                : html`<span class="fm-filter-name-static">${nameText}</span>`
          }
          ${
            targetEntity
              ? html`
                  <button
                    type="button"
                    class=${statusChipClass}
                    data-urgency=${urgency}
                    aria-label=${unitLabel ? `${unitLabel}: ${statusText}` : nothing}
                    @click=${() => dispatchMoreInfo(this, targetEntity)}
                  >
                    ${statusText}
                  </button>
                `
              : html`<span class=${statusChipClass} data-urgency=${urgency}>${statusText}</span>`
          }
        </div>
        <div
          class="fm-bar-track"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${pct ?? nothing}
          aria-valuetext=${statusText}
          aria-label=${unitLabel ? this._t("filter_bar_aria", { unit: unitLabel }) : this._t("title")}
        >
          <div class="fm-bar-fill ${urgency}" style="width: ${pct ?? 0}%"></div>
        </div>
        ${
          hasHours
            ? html`
                <div class="fm-filter-meta">
                  ${this._renderHoursMeta(
                    {
                      hours: opHours,
                      entityId: opEntityId,
                      exactKey: "filter_hours",
                      exactVar: "op",
                      yearsKey: "filter_hours_years",
                    },
                    unitLabel,
                    lang,
                  )}
                  ${this._renderHoursMeta(
                    {
                      hours: fanHours,
                      entityId: fanEntityId,
                      exactKey: "filter_motor_hours",
                      exactVar: "fan",
                      yearsKey: "filter_motor_hours_years",
                    },
                    unitLabel,
                    lang,
                  )}
                </div>
              `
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
      hasData: Boolean(data?.found && data.filters.length > 0),
      error,
      lang,
      skeletonHeights: [24, 54, 54],
      onRetry: this._widget.retry,
      emptyIcon: "mdi:air-filter",
    });
    if (chrome) return chrome;
    const resolvedData = data as FilterMaintenancePayload;

    const summary = summarizeFilters(resolvedData.filters);
    const tone = filterCardTone(summary);
    const nowMs = this._widget.serverNowMs(Date.now());
    const postLoadError = renderPostLoadErrorBanner(
      error,
      this._common("retry"),
      this._widget.retry,
    );

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(summary)}
        ${
          postLoadError !== nothing
            ? html`<div class="fm-post-error">${postLoadError}</div>`
            : nothing
        }
        <div class="mv-bordered-list" role="list">
          ${resolvedData.filters.map((item) => this._renderFilterRow(item, nowMs))}
        </div>
      </ha-card>
    `;
  }
}
