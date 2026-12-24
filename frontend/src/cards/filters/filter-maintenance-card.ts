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
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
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
  dispatchMoreInfo,
  navigateToLovelacePath,
  resolveCardLang,
  resolveNavigationPath,
  tCard,
} from "../shared.ts";
import {
  type FilterSummaryCounts,
  type FilterUrgencyKind,
  filterBarPercent,
  filterCardTone,
  filterUrgency,
  formatEstimatedDueDate,
  summarizeFilters,
} from "./filter-maintenance-logic.ts";
import { FILTER_MAINTENANCE_CARD_STYLES } from "./filter-maintenance-styles.ts";

export interface FilterMaintenanceCardConfig {
  type?: string;
  show_header?: boolean;
  room_navigation_enabled?: boolean;
  language?: string;
}

const _META = cardMeta("meltem-filter-maintenance-card");
const _WS_TYPE = "meltem_ventilation/filter_maintenance";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_filter_maintenance";

function _chipToneClass(
  tone: FilterUrgencyKind | "ok" | "warn" | "error" | "info" | "muted",
): string {
  switch (tone) {
    case "ok":
      return " is-ok";
    case "warn":
    case "soon":
      return " is-warn";
    case "error":
    case "due":
      return " is-error";
    case "info":
      return " is-info";
    default:
      return "";
  }
}

export class MeltemFilterMaintenanceCard extends LitElement {
  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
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

  static getConfigForm(): Record<string, unknown> {
    return _META.configForm ? _META.configForm() : { schema: [] };
  }

  public setConfig(config: FilterMaintenanceCardConfig | null | undefined): void {
    const raw = (config && typeof config === "object" ? config : {}) as FilterMaintenanceCardConfig;
    this._config = {
      ...raw,
      room_navigation_enabled:
        typeof raw.room_navigation_enabled === "boolean" ? raw.room_navigation_enabled : undefined,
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
    const hass = this._widget.hass;
    const data = this._widget.data;
    if (!hass?.states || !data) return "";
    const parts: string[] = [];
    for (const flt of data.filters) {
      for (const eid of [
        flt.filter_entity_id,
        flt.days_entity_id,
        flt.operating_hours_entity_id,
        flt.fan_motor_hours_entity_id,
      ]) {
        if (eid) parts.push(`${eid}=${hass.states[eid]?.state ?? ""}`);
      }
    }
    return parts.join("|");
  }

  private _locale(): string {
    return resolveCardLang(this._widget.hass, this._config.language, this._widget.data?.language);
  }

  private _lang(): string {
    return this._locale();
  }

  private _t(key: FilterMaintenanceCardI18nKey, vars?: Record<string, string | number>): string {
    return tCard(FILTER_MAINTENANCE_CARD_I18N, this._lang(), key, vars);
  }

  private _common(key: CommonUiI18nKey, vars?: Record<string, string | number>): string {
    return tCard(COMMON_UI_I18N, this._lang(), key, vars);
  }

  private _canNavigateRoom(path: string | null | undefined): path is string {
    if (!path) return false;
    return this._config.room_navigation_enabled === true || path.startsWith("/");
  }

  private _roomHref(path: string): string {
    const pathname = typeof window !== "undefined" ? (window.location?.pathname ?? "") : "";
    return resolveNavigationPath(pathname, path);
  }

  private _navigateLink(ev: MouseEvent, path: string | null): void {
    if (!path) return;
    if (ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey || ev.button !== 0) return;
    ev.preventDefault();
    navigateToLovelacePath(path);
  }

  private _renderHeader(summary: FilterSummaryCounts): TemplateResult | typeof nothing {
    if (this._config.show_header === false) return nothing;
    const missing = summary.unavailable + summary.unknown;
    let badgeTone: "ok" | "warn" | "error" | "info" | "muted" = "muted";
    let badgeIcon = "mdi:check-circle-outline";
    let badgeText: string;

    if (summary.due > 0) {
      badgeTone = "error";
      badgeIcon = "mdi:alert-circle-outline";
      badgeText = this._t("filters_due_count", { count: summary.due });
    } else if (summary.soon > 0) {
      badgeTone = "warn";
      badgeIcon = "mdi:alert-outline";
      badgeText = this._t("filters_soon_count", { count: summary.soon });
    } else if (summary.total > 0 && missing === summary.total) {
      badgeTone = summary.unavailable === summary.total ? "muted" : "info";
      badgeIcon =
        summary.unavailable === summary.total ? "mdi:alert-circle-outline" : "mdi:clock-outline";
      badgeText =
        summary.unavailable === summary.total
          ? this._common("unavailable")
          : this._common("waiting");
    } else if (missing > 0) {
      badgeTone = "muted";
      badgeIcon = "mdi:clock-outline";
      badgeText = this._t("filters_partial_ok", { ok: summary.ok, total: summary.total });
    } else {
      badgeTone = "ok";
      badgeIcon = "mdi:check-circle-outline";
      badgeText = this._t("filters_all_ok");
    }

    return html`
      <div class="mv-card-header">
        <h2 class="mv-card-title fm-title">
          <ha-icon icon="mdi:air-filter" aria-hidden="true"></ha-icon>
          <span>${this._t("title")}</span>
        </h2>
        <span class="mv-chip${_chipToneClass(badgeTone)}">
          <ha-icon icon=${badgeIcon} aria-hidden="true"></ha-icon>
          <span>${badgeText}</span>
        </span>
      </div>
    `;
  }

  private _renderFilterRow(item: FilterMaintenanceItemPayload, nowMs: number): TemplateResult {
    const lang = this._lang();
    const locale = this._locale();
    const urgency = filterUrgency(item);
    const pct = filterBarPercent(item);
    const estDate =
      urgency !== "due"
        ? formatEstimatedDueDate(item.days_until_filter_change, nowMs, locale)
        : null;
    const baseStatus =
      urgency === "due"
        ? this._t("filter_due")
        : urgency === "unavailable"
          ? tCard(COMMON_UI_I18N, lang, "unavailable")
          : item.days_until_filter_change !== null
            ? this._t("filter_days_left", {
                days: formatInteger(item.days_until_filter_change, locale),
              })
            : this._common("unknown");
    const statusText = estDate
      ? `${baseStatus} · ${this._t("filter_due_date", { date: estDate })}`
      : baseStatus;
    const statusChipClass = `mv-chip fm-filter-status${_chipToneClass(urgency)}`;
    const targetEntity = item.days_entity_id ?? item.filter_entity_id;
    const fallbackNameEntity =
      targetEntity ?? item.operating_hours_entity_id ?? item.fan_motor_hours_entity_id;
    const hasHours = item.operating_hours !== null || item.fan_motor_hours !== null;
    const opEntity = item.operating_hours_entity_id;
    const fanEntity = item.fan_motor_hours_entity_id;
    const canNav = this._canNavigateRoom(item.navigation_path);

    return html`
      <div class="fm-filter-row">
        <div class="fm-filter-top">
          ${
            canNav
              ? html`
                  <a
                    class="fm-filter-name-btn"
                    href=${this._roomHref(item.navigation_path)}
                    @click=${(ev: MouseEvent) => this._navigateLink(ev, item.navigation_path)}
                  >
                    <span class="fm-filter-name-text">
                      <span>${item.name}</span>
                      <span class="fm-profile-tag">${item.profile_label}</span>
                    </span>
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
                      <span class="fm-filter-name-text">
                        <span>${item.name}</span>
                        <span class="fm-profile-tag">${item.profile_label}</span>
                      </span>
                      <ha-icon
                        class="mv-drill-icon"
                        icon="mdi:information-outline"
                        aria-hidden="true"
                      ></ha-icon>
                    </button>
                  `
                : html`
                    <span class="fm-filter-name-static">
                      <span class="fm-filter-name-text">
                        <span>${item.name}</span>
                        <span class="fm-profile-tag">${item.profile_label}</span>
                      </span>
                    </span>
                  `
          }
          ${
            targetEntity
              ? html`
                  <button
                    type="button"
                    class=${statusChipClass}
                    data-urgency=${urgency}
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
          aria-label=${this._t("filter_bar_aria", { unit: item.name, status: statusText })}
        >
          <div class="fm-bar-fill ${urgency}" style="width: ${pct ?? 0}%"></div>
        </div>
        ${
          hasHours
            ? html`
                <div class="fm-filter-meta">
                  ${
                    item.operating_hours !== null
                      ? opEntity
                        ? html`
                            <button
                              type="button"
                              class="fm-meta-link"
                              @click=${() => dispatchMoreInfo(this, opEntity)}
                            >
                              ${this._t("filter_hours", {
                                op: formatInteger(item.operating_hours, locale),
                              })}
                            </button>
                          `
                        : html`
                            <span>
                              ${this._t("filter_hours", {
                                op: formatInteger(item.operating_hours, locale),
                              })}
                            </span>
                          `
                      : nothing
                  }
                  ${
                    item.fan_motor_hours !== null
                      ? fanEntity
                        ? html`
                            <button
                              type="button"
                              class="fm-meta-link"
                              @click=${() => dispatchMoreInfo(this, fanEntity)}
                            >
                              ${this._t("filter_motor_hours", {
                                fan: formatInteger(item.fan_motor_hours, locale),
                              })}
                            </button>
                          `
                        : html`
                            <span>
                              ${this._t("filter_motor_hours", {
                                fan: formatInteger(item.fan_motor_hours, locale),
                              })}
                            </span>
                          `
                      : nothing
                  }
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

    if (loading && !data) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderCardSkeleton([24, 54, 54], tCard(COMMON_UI_I18N, lang, "loading"))}
        </ha-card>
      `;
    }

    if (error && !data) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderErrorBox(error, tCard(COMMON_UI_I18N, lang, "retry"), () => this._widget.retry())}
        </ha-card>
      `;
    }

    if (!data?.found || data.filters.length === 0) {
      return html`
        <ha-card class="is-chrome-state">
          ${renderEmptyState(tCard(COMMON_UI_I18N, lang, "no_units"), "mdi:air-filter")}
        </ha-card>
      `;
    }

    const summary = summarizeFilters(data.filters);
    const tone = filterCardTone(summary);
    const nowMs = this._widget.serverNowMs(Date.now());

    return html`
      <ha-card class="tone-${tone}">
        ${this._renderHeader(summary)}
        ${
          error
            ? html`
                <div class="fm-post-error">
                  ${renderPostLoadErrorBanner(error, tCard(COMMON_UI_I18N, lang, "retry"), () =>
                    this._widget.retry(),
                  )}
                </div>
              `
            : nothing
        }
        <div class="fm-list">
          ${data.filters.map((item) => this._renderFilterRow(item, nowMs))}
        </div>
      </ha-card>
    `;
  }
}
