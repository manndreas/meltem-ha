/**
 * `custom:meltem-filter-maintenance-card` — Standalone resident-facing filter
 * replacement countdown and optional operating hours card for Meltem Modbus.
 */

import { html, nothing, type TemplateResult } from "lit";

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
import { MV_CARD_CHROME_STYLES, MV_CHIP_STYLES, MV_TOKENS } from "../../styles/tokens.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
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
  dispatchMoreInfo,
  handleSpaLinkClick,
  resolveRoomHref,
  tCard,
} from "../shared.ts";
import {
  type FilterSummaryCounts,
  type FilterUrgencyKind,
  filterBadgeTone,
  filterBarPercent,
  filterUrgency,
  formatEstimatedDueDate,
  formatOperatingHoursYears,
  hasMixedFilterProfiles,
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

interface RowStatusSpec {
  readonly primary: string;
  readonly secondary: string | null;
  readonly accessibleText: string;
}

const _WS_TYPE = "meltem_ventilation/filter_maintenance";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_filter_maintenance";

function _cleanEntityId(entityId: string | null | undefined): string | null {
  if (typeof entityId !== "string") return null;
  const trimmed = entityId.trim();
  return trimmed || null;
}

function _finiteNonNegativeHours(hours: number | null | undefined): number | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) return null;
  return hours;
}

export class MeltemFilterMaintenanceCard extends MeltemWidgetCard<
  FilterMaintenanceCardConfig,
  FilterMaintenancePayload
> {
  protected static override _meta = cardMeta("meltem-filter-maintenance-card");

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_CHIP_STYLES,
    FILTER_MAINTENANCE_CARD_STYLES,
  ];

  constructor() {
    super({
      subscribeType: _WS_SUB_TYPE,
      fallbackType: _WS_TYPE,
      initialConfig: {},
    });
  }

  protected override _normalizeConfig(raw: Record<string, unknown>): FilterMaintenanceCardConfig {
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
      badgeTone: filterBadgeTone(summary),
      title: this._t("title"),
      heading: true,
      trailing: renderEntityChip(this, {
        icon: badge.icon,
        label: badge.text,
        tone: badge.tone,
      }),
    });
  }

  private _buildRowStatus(
    item: FilterMaintenanceItemPayload,
    urgency: FilterUrgencyKind,
    nowMs: number,
    lang: string,
  ): RowStatusSpec {
    if (urgency === "due") {
      const text = this._t("filter_due");
      return { primary: text, secondary: null, accessibleText: text };
    }
    if (urgency === "unavailable") {
      const text = this._common("unavailable");
      return { primary: text, secondary: null, accessibleText: text };
    }
    if (urgency === "unknown") {
      const text = this._common("unknown");
      return { primary: text, secondary: null, accessibleText: text };
    }
    const baseStatus = this._t("filter_days_left", {
      days: formatInteger(item.days_until_filter_change, lang),
    });
    const estDate = formatEstimatedDueDate(item.days_until_filter_change, nowMs, lang);
    const dueDate = estDate ? this._t("filter_due_date", { date: estDate }) : null;
    if (urgency === "soon") {
      const text = dueDate ? `${baseStatus} · ${dueDate}` : baseStatus;
      return { primary: text, secondary: null, accessibleText: text };
    }
    return {
      primary: baseStatus,
      secondary: dueDate,
      accessibleText: dueDate ? `${baseStatus} ${dueDate}` : baseStatus,
    };
  }

  private _renderRowStatusControl(
    urgency: FilterUrgencyKind,
    status: RowStatusSpec,
    targetEntity: string | null,
    unitLabel: string,
  ): TemplateResult {
    const ariaLabel = unitLabel ? `${unitLabel}: ${status.accessibleText}` : nothing;

    if (urgency === "due" || urgency === "soon") {
      const chipCls =
        urgency === "due"
          ? "mv-chip is-error fm-filter-status"
          : "mv-chip is-warn fm-filter-status";
      const icon = urgency === "due" ? "mdi:alert-circle-outline" : "mdi:alert-outline";
      const pillContent = html`<ha-icon icon=${icon} aria-hidden="true"></ha-icon><span>${status.primary}</span>`;
      if (targetEntity) {
        return html`
          <button
            type="button"
            class=${chipCls}
            data-urgency=${urgency}
            aria-label=${ariaLabel}
            @click=${() => dispatchMoreInfo(this, targetEntity)}
          >${pillContent}</button>
        `;
      }
      return html`<span class=${chipCls} data-urgency=${urgency}>${pillContent}</span>`;
    }

    const isMuted = urgency === "unavailable" || urgency === "unknown";
    const readoutCls = isMuted
      ? "fm-status-readout is-muted fm-filter-status"
      : "fm-status-readout fm-filter-status";
    const readoutContent = isMuted
      ? html`<span class="fm-status-secondary">${status.primary}</span>`
      : status.secondary
        ? html`<span class="fm-status-primary">${status.primary}</span> <span class="fm-status-secondary">${status.secondary}</span>`
        : html`<span class="fm-status-primary">${status.primary}</span>`;

    if (targetEntity) {
      return html`
        <button
          type="button"
          class=${readoutCls}
          data-urgency=${urgency}
          aria-label=${ariaLabel}
          @click=${() => dispatchMoreInfo(this, targetEntity)}
        >${readoutContent}</button>
      `;
    }
    return html`<span class=${readoutCls} data-urgency=${urgency}>${readoutContent}</span>`;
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

  private _renderFilterRow(
    item: FilterMaintenanceItemPayload,
    nowMs: number,
    showProfile: boolean,
  ): TemplateResult {
    const lang = this._lang();
    const urgency = filterUrgency(item);
    const pct = filterBarPercent(item);
    const status = this._buildRowStatus(item, urgency, nowMs, lang);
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
    const profileLabel = showProfile ? item.profile_label.trim() : "";
    const nameText = html`
      <span class="fm-filter-name-text">
        <span>${item.name}</span>
        ${profileLabel ? html`<span class="fm-profile-tag">${profileLabel}</span>` : nothing}
      </span>
    `;

    return html`
      <div class="fm-filter-row" role="listitem">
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
          ${this._renderRowStatusControl(urgency, status, targetEntity, unitLabel)}
        </div>
        <div
          class="fm-bar-track"
          role="progressbar"
          aria-valuemin="0"
          aria-valuemax="100"
          aria-valuenow=${pct ?? nothing}
          aria-valuetext=${status.accessibleText}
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
      errorFirst: true,
    });
    if (chrome) return chrome;
    const resolvedData = data as FilterMaintenancePayload;

    const summary = summarizeFilters(resolvedData.filters);
    const showProfile = hasMixedFilterProfiles(resolvedData.filters);
    const nowMs = this._widget.serverNowMs(Date.now());

    return html`
      <ha-card>
        ${this._renderHeader(summary)}
        ${renderPostLoadErrorBanner(
          error,
          this._common("retry"),
          this._widget.retry,
          "fm-post-error",
        )}
        <div class="fm-filter-list" role="list">
          ${resolvedData.filters.map((item) => this._renderFilterRow(item, nowMs, showProfile))}
        </div>
      </ha-card>
    `;
  }
}
