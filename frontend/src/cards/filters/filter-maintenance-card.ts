/**
 * `custom:meltem-filter-maintenance-card` — Standalone resident-facing filter
 * replacement countdown, DIN 1946-6 half-year check reminders, heating-season
 * hints, maintenance history & admin logging, and curated Meltem reference
 * guide for Meltem Modbus.
 */

import { html, nothing, type PropertyDeclarations, type TemplateResult } from "lit";

import { extractHaErrorMessage } from "../../errors.ts";
import { COMMON_UI_I18N, type CommonUiI18nKey } from "../../generated/i18n/common.ts";
import {
  FILTER_MAINTENANCE_CARD_I18N,
  type FilterMaintenanceCardI18nKey,
} from "../../generated/i18n/filter_maintenance.ts";
import type {
  FilterHistoryEntryPayload,
  FilterMaintenanceItemPayload,
  FilterMaintenancePayload,
  FilterNoteKeyKind,
  FilterPositionKind,
  FilterReferenceGuidePayload,
  FilterReferenceItemPayload,
} from "../../generated/ws_types.ts";
import { formatInteger } from "../../shared/format.ts";
import {
  MV_BUTTON_STYLES,
  MV_CARD_CHROME_STYLES,
  MV_CHIP_STYLES,
  MV_TOKENS,
} from "../../styles/tokens.ts";
import { showToast } from "../../toast.ts";
import type { HassWebSocketMessage } from "../../types.ts";
import { cleanConfigString, cleanOptionalBoolean, MeltemWidgetCard } from "../base_card.ts";
import {
  renderCardChromeState,
  renderCardHeader,
  renderDismissibleErrorBox,
  renderEntityChip,
  renderLiveRegion,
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
  buildQuickArticleOptions,
  type FilterFormValidationError,
  type FilterSummaryCounts,
  type FilterUrgencyKind,
  filterBadgeTone,
  filterBarPercent,
  filterUrgency,
  findSeriesGuide,
  formatEstimatedDueDate,
  formatFilterChangeDate,
  formatOperatingHoursYears,
  hasMixedFilterProfiles,
  MAX_ARTICLE_NUMBER_LENGTH,
  MAX_NOTE_LENGTH,
  summarizeFilters,
  validateFilterFormInput,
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

interface UnitFormDraft {
  readonly articleNumber: string;
  readonly note: string;
  readonly annotateLatest: boolean;
}

const _EMPTY_DRAFT: UnitFormDraft = {
  articleNumber: "",
  note: "",
  annotateLatest: false,
};

const _WS_TYPE = "meltem_ventilation/filter_maintenance";
const _WS_SUB_TYPE = "meltem_ventilation/subscribe_filter_maintenance";
const _WS_ACK_CHECK_TYPE = "meltem_ventilation/acknowledge_filter_check";
const _WS_LOG_CHANGE_TYPE = "meltem_ventilation/log_filter_change";

const _POSITION_I18N: Readonly<Record<FilterPositionKind, FilterMaintenanceCardI18nKey>> = {
  outdoor: "guide_position_outdoor",
  extract: "guide_position_extract",
  both: "guide_position_both",
};

const _NOTE_I18N: Readonly<Record<FilterNoteKeyKind, FilterMaintenanceCardI18nKey>> = {
  outdoor_standard: "guide_note_outdoor_standard",
  outdoor_carbon: "guide_note_outdoor_carbon",
  extract_standard: "guide_note_extract_standard",
  s_standard_both: "guide_note_s_standard_both",
  s_outdoor_allergy: "guide_note_s_outdoor_allergy",
  s_outdoor_carbon: "guide_note_s_outdoor_carbon",
};

let _cardInstanceSeq = 0;

function _cleanEntityId(entityId: string | null | undefined): string | null {
  if (typeof entityId !== "string") return null;
  const trimmed = entityId.trim();
  return trimmed || null;
}

function _finiteNonNegativeHours(hours: number | null | undefined): number | null {
  if (typeof hours !== "number" || !Number.isFinite(hours) || hours < 0) return null;
  return hours;
}

function _isFiniteDays(value: number | null | undefined): value is number {
  return typeof value === "number" && Number.isFinite(value);
}

export class MeltemFilterMaintenanceCard extends MeltemWidgetCard<
  FilterMaintenanceCardConfig,
  FilterMaintenancePayload
> {
  protected static override _meta = cardMeta("meltem-filter-maintenance-card");

  static override properties: PropertyDeclarations = {
    ...MeltemWidgetCard.properties,
    _ackBusyUnits: { state: true },
    _formBusyUnits: { state: true },
    _formDrafts: { state: true },
    _actionError: { state: true },
    _statusAnnouncement: { state: true },
  };

  static override styles = [
    MV_TOKENS,
    MV_CARD_CHROME_STYLES,
    MV_CHIP_STYLES,
    MV_BUTTON_STYLES,
    FILTER_MAINTENANCE_CARD_STYLES,
  ];

  declare private _ackBusyUnits: ReadonlySet<string>;
  declare private _formBusyUnits: ReadonlySet<string>;
  declare private _formDrafts: Readonly<Record<string, UnitFormDraft>>;
  declare private _actionError: string | null;
  declare private _statusAnnouncement: string;

  private readonly _instanceId = ++_cardInstanceSeq;

  constructor() {
    super({
      subscribeType: _WS_SUB_TYPE,
      fallbackType: _WS_TYPE,
      initialConfig: {},
    });
    this._ackBusyUnits = new Set();
    this._formBusyUnits = new Set();
    this._formDrafts = {};
    this._actionError = null;
    this._statusAnnouncement = "";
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
        flt.check_entity_id,
        flt.last_change_entity_id,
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

  private _getDraft(unitKey: string): UnitFormDraft {
    return Object.hasOwn(this._formDrafts, unitKey) ? this._formDrafts[unitKey] : _EMPTY_DRAFT;
  }

  private _updateDraft(unitKey: string, patch: Partial<UnitFormDraft>): void {
    const current = this._getDraft(unitKey);
    this._formDrafts = {
      ...this._formDrafts,
      [unitKey]: { ...current, ...patch },
    };
    if (this._actionError) {
      this._actionError = null;
    }
  }

  private _applyQuickArticle(unitKey: string, value: string): void {
    this._updateDraft(unitKey, { articleNumber: value });
  }

  private _setAckBusy(unitKey: string, busy: boolean): void {
    const next = new Set(this._ackBusyUnits);
    if (busy) {
      next.add(unitKey);
    } else {
      next.delete(unitKey);
    }
    this._ackBusyUnits = next;
  }

  private _setFormBusy(unitKey: string, busy: boolean): void {
    const next = new Set(this._formBusyUnits);
    if (busy) {
      next.add(unitKey);
    } else {
      next.delete(unitKey);
    }
    this._formBusyUnits = next;
  }

  private _guardImeKeydown = (ev: KeyboardEvent): void => {
    if (ev.isComposing && ev.key === "Enter") {
      ev.preventDefault();
    }
  };

  private _validationErrorReason(code: FilterFormValidationError): string {
    switch (code) {
      case "article_too_long":
        return `article_number <= ${MAX_ARTICLE_NUMBER_LENGTH}`;
      case "article_invalid_chars":
        return "article_number";
      case "note_too_long":
        return `note <= ${MAX_NOTE_LENGTH}`;
      case "note_invalid_chars":
        return "note";
    }
  }

  private async _handleAcknowledgeCheck(
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
  ): Promise<void> {
    if (this._ackBusyUnits.has(item.unit_key)) return;
    const hass = this._widget.hass;
    if (typeof hass?.callWS !== "function") {
      this._actionError = this._t("filter_form_error", {
        reason: this._common("unavailable"),
      });
      return;
    }

    this._actionError = null;
    this._setAckBusy(item.unit_key, true);
    try {
      const msg: HassWebSocketMessage = {
        type: _WS_ACK_CHECK_TYPE,
        unit: item.unit_key,
      };
      const entryId = data.entry_id?.trim();
      if (entryId) msg.entry_id = entryId;

      await hass.callWS(msg);
      if (!this.isConnected) return;

      const unitName = item.name.trim() || item.unit_key;
      const toastText = this._t("filter_check_ack_toast", { unit: unitName });
      this._statusAnnouncement = toastText;
      showToast(toastText, { host: this, kind: "success" });

      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (!this.isConnected) return;
      const reason = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = this._t("filter_form_error", { reason });
    } finally {
      if (this.isConnected) {
        this._setAckBusy(item.unit_key, false);
      }
    }
  }

  private async _handleLogFormSubmit(
    ev: SubmitEvent,
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
  ): Promise<void> {
    ev.preventDefault();
    if (this._formBusyUnits.has(item.unit_key)) return;

    const draft = this._getDraft(item.unit_key);
    const validated = validateFilterFormInput(draft.articleNumber, draft.note);
    if (!validated.valid && validated.error) {
      this._actionError = this._t("filter_form_error", {
        reason: this._validationErrorReason(validated.error),
      });
      return;
    }

    const hass = this._widget.hass;
    if (typeof hass?.callWS !== "function") {
      this._actionError = this._t("filter_form_error", {
        reason: this._common("unavailable"),
      });
      return;
    }

    this._actionError = null;
    this._setFormBusy(item.unit_key, true);
    try {
      const msg: HassWebSocketMessage = {
        type: _WS_LOG_CHANGE_TYPE,
        unit: item.unit_key,
        annotate_latest: Boolean(draft.annotateLatest && item.history.length > 0),
      };
      const entryId = data.entry_id?.trim();
      if (entryId) msg.entry_id = entryId;
      if (validated.articleNumber !== null) msg.article_number = validated.articleNumber;
      if (validated.note !== null) msg.note = validated.note;

      await hass.callWS(msg);
      if (!this.isConnected) return;

      this._formDrafts = {
        ...this._formDrafts,
        [item.unit_key]: _EMPTY_DRAFT,
      };
      const unitName = item.name.trim() || item.unit_key;
      const toastText = this._t("filter_form_saved_toast", { unit: unitName });
      this._statusAnnouncement = toastText;
      showToast(toastText, { host: this, kind: "success" });

      if (!this._widget.isSubscribed) {
        void this._widget.refresh();
      }
    } catch (err: unknown) {
      if (!this.isConnected) return;
      const reason = extractHaErrorMessage(err, undefined, this._lang());
      this._actionError = this._t("filter_form_error", { reason });
    } finally {
      if (this.isConnected) {
        this._setFormBusy(item.unit_key, false);
      }
    }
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
    if (summary.check > 0) {
      return {
        tone: "info",
        icon: "mdi:calendar-check-outline",
        text: this._t("filters_check_count", { count: summary.check }),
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

  private _renderLastChangeMeta(
    item: FilterMaintenanceItemPayload,
    unitLabel: string,
    lang: string,
  ): TemplateResult | typeof nothing {
    const formattedDate = formatFilterChangeDate(item.last_changed_at, lang);
    if (!formattedDate) return nothing;
    const dateText = this._t("filter_last_changed", { date: formattedDate });
    const sourceText =
      item.last_change_source === "manual"
        ? this._t("filter_source_manual")
        : item.last_change_source === "auto_detected"
          ? this._t("filter_source_auto")
          : "";
    const article = item.last_change_article_number?.trim() || "";
    const entityId = _cleanEntityId(item.last_change_entity_id);
    const fullText = [dateText, sourceText, article].filter(Boolean).join(" ");
    const inner = html`
      <span>${dateText}</span>
      ${sourceText ? html`<span class="fm-source-tag">${sourceText}</span>` : nothing}
      ${article ? html`<span class="fm-article-code">${article}</span>` : nothing}
    `;

    if (entityId) {
      return html`
        <button
          type="button"
          class="fm-meta-link fm-meta-last-change"
          aria-label=${unitLabel ? `${unitLabel}: ${fullText}` : nothing}
          @click=${() => dispatchMoreInfo(this, entityId)}
        >
          ${inner}
        </button>
      `;
    }
    return html`<span class="fm-meta-last-change">${inner}</span>`;
  }

  private _renderCheckCallout(
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
  ): TemplateResult {
    const busy = this._ackBusyUnits.has(item.unit_key);
    return html`
      <div class="fm-check-callout">
        <div class="fm-check-callout-main">
          <ha-icon
            class="fm-check-callout-icon"
            icon="mdi:calendar-check-outline"
            aria-hidden="true"
          ></ha-icon>
          <div class="fm-check-callout-text">
            <span class="fm-check-callout-title">${this._t("filter_check_badge")}</span>
            <span class="fm-check-callout-hint">${this._t("filter_check_hint")}</span>
          </div>
        </div>
        ${
          data.can_manage
            ? html`
                <button
                  type="button"
                  class="mv-btn-tonal fm-ack-btn"
                  ?disabled=${busy}
                  @click=${() => void this._handleAcknowledgeCheck(item, data)}
                >
                  <ha-icon icon="mdi:check" aria-hidden="true"></ha-icon>
                  <span>${busy ? this._t("filter_check_ack_busy") : this._t("filter_check_ack_btn")}</span>
                </button>
              `
            : nothing
        }
      </div>
    `;
  }

  private _renderHistoryEntry(entry: FilterHistoryEntryPayload, lang: string): TemplateResult {
    const dateLabel = formatFilterChangeDate(entry.changed_at, lang) ?? entry.changed_at;
    const sourceText =
      entry.source === "manual" ? this._t("filter_source_manual") : this._t("filter_source_auto");
    const hasJump =
      _isFiniteDays(entry.previous_remaining_days) && _isFiniteDays(entry.new_remaining_days);
    const jumpText = hasJump
      ? this._t("filter_history_days_jump", {
          prev: formatInteger(entry.previous_remaining_days, lang),
          next: formatInteger(entry.new_remaining_days, lang),
        })
      : "";
    const article = entry.article_number?.trim() || "";
    const note = entry.note?.trim() || "";

    return html`
      <li class="fm-history-item">
        <div class="fm-history-item-head">
          <span class="fm-history-date">${dateLabel}</span>
          <span class="fm-source-tag">${sourceText}</span>
          ${jumpText ? html`<span class="fm-history-jump">${jumpText}</span>` : nothing}
          ${article ? html`<span class="fm-article-code">${article}</span>` : nothing}
        </div>
        ${note ? html`<p class="fm-history-note">${note}</p>` : nothing}
      </li>
    `;
  }

  private _renderRowHistory(
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
    rowIndex: number,
    lang: string,
  ): TemplateResult | typeof nothing {
    if (item.history.length === 0 && !data.can_manage) return nothing;
    const summaryLabel =
      item.history.length > 0
        ? this._t("filter_history_toggle", { count: item.history.length })
        : this._t("filter_history_toggle_empty");
    const draft = this._getDraft(item.unit_key);
    const formBusy = this._formBusyUnits.has(item.unit_key);
    const idPrefix = `fm-${this._instanceId}-${rowIndex}`;
    const headingId = `${idPrefix}-log-heading`;
    const articleId = `${idPrefix}-article`;
    const noteId = `${idPrefix}-note`;
    const annotateId = `${idPrefix}-annotate`;
    const quickOptions = buildQuickArticleOptions(
      findSeriesGuide(data.reference_guides, item.series),
    );

    return html`
      <details class="fm-row-history">
        <summary class="fm-row-history-summary">${summaryLabel}</summary>
        <div class="fm-row-history-body">
          ${
            item.history.length > 0
              ? html`
                  <ul class="fm-history-list">
                    ${item.history.map((entry) => this._renderHistoryEntry(entry, lang))}
                  </ul>
                `
              : html`<p class="fm-history-empty">${this._t("filter_history_empty")}</p>`
          }
          ${
            data.can_manage
              ? html`
                  <form
                    class="fm-log-form"
                    aria-labelledby=${headingId}
                    @submit=${(ev: SubmitEvent) => void this._handleLogFormSubmit(ev, item, data)}
                  >
                    <div id=${headingId} class="fm-log-form-heading">
                      ${this._t("filter_log_change_heading")}
                    </div>
                    ${
                      quickOptions.length > 0
                        ? html`
                            <div class="fm-quick-articles">
                              ${quickOptions.map(
                                (opt) => html`
                                  <button
                                    type="button"
                                    class="mv-btn-secondary fm-quick-article-btn"
                                    ?disabled=${formBusy}
                                    @click=${() => this._applyQuickArticle(item.unit_key, opt.value)}
                                  >
                                    <span>${
                                      opt.isKit
                                        ? this._t("filter_quick_kit_label", { articles: opt.value })
                                        : opt.label
                                    }</span>
                                  </button>
                                `,
                              )}
                            </div>
                          `
                        : nothing
                    }
                    <div class="fm-form-field">
                      <label class="fm-form-label" for=${articleId}>
                        ${this._t("filter_form_article_label")}
                      </label>
                      <input
                        class="fm-form-input"
                        type="text"
                        id=${articleId}
                        name="article_number"
                        maxlength=${MAX_ARTICLE_NUMBER_LENGTH}
                        autocorrect="off"
                        autocapitalize="none"
                        spellcheck="false"
                        enterkeyhint="next"
                        placeholder=${this._t("filter_form_article_placeholder")}
                        .value=${draft.articleNumber}
                        ?disabled=${formBusy}
                        @input=${(ev: Event) => {
                          const el = ev.currentTarget as HTMLInputElement;
                          this._updateDraft(item.unit_key, { articleNumber: el.value });
                        }}
                        @keydown=${this._guardImeKeydown}
                      />
                    </div>
                    <div class="fm-form-field">
                      <label class="fm-form-label" for=${noteId}>
                        ${this._t("filter_form_note_label")}
                      </label>
                      <input
                        class="fm-form-input"
                        type="text"
                        id=${noteId}
                        name="note"
                        maxlength=${MAX_NOTE_LENGTH}
                        enterkeyhint="done"
                        placeholder=${this._t("filter_form_note_placeholder")}
                        .value=${draft.note}
                        ?disabled=${formBusy}
                        @input=${(ev: Event) => {
                          const el = ev.currentTarget as HTMLInputElement;
                          this._updateDraft(item.unit_key, { note: el.value });
                        }}
                        @keydown=${this._guardImeKeydown}
                      />
                    </div>
                    ${
                      item.history.length > 0
                        ? html`
                            <div class="fm-form-checkbox-row">
                              <input
                                class="fm-form-checkbox"
                                type="checkbox"
                                id=${annotateId}
                                name="annotate_latest"
                                .checked=${draft.annotateLatest}
                                ?disabled=${formBusy}
                                @change=${(ev: Event) => {
                                  const el = ev.currentTarget as HTMLInputElement;
                                  this._updateDraft(item.unit_key, { annotateLatest: el.checked });
                                }}
                              />
                              <label class="fm-form-checkbox-label" for=${annotateId}>
                                ${this._t("filter_annotate_latest_toggle")}
                              </label>
                            </div>
                          `
                        : nothing
                    }
                    <div class="fm-form-actions">
                      <button
                        type="submit"
                        class="mv-btn-primary fm-form-submit"
                        ?disabled=${formBusy}
                      >
                        <span>${
                          formBusy ? this._t("filter_form_saving") : this._t("filter_form_save")
                        }</span>
                      </button>
                    </div>
                  </form>
                `
              : nothing
          }
        </div>
      </details>
    `;
  }

  private _renderFilterRow(
    item: FilterMaintenanceItemPayload,
    data: FilterMaintenancePayload,
    rowIndex: number,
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
    const lastChangeMeta = this._renderLastChangeMeta(item, item.name.trim(), lang);
    const showCheckedBadge =
      item.check_acknowledged === true && item.check_recommended === false && urgency !== "due";
    const hasMeta =
      opHours !== null || fanHours !== null || lastChangeMeta !== nothing || showCheckedBadge;
    const showCheckCallout = item.check_recommended === true && urgency !== "due";
    const showHeatingTip = item.heating_season_hint === true && urgency !== "due";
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
          hasMeta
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
                  ${lastChangeMeta}
                  ${
                    showCheckedBadge
                      ? html`
                          <span class="fm-checked-badge">
                            <ha-icon icon="mdi:check-circle-outline" aria-hidden="true"></ha-icon>
                            <span>${this._t("filter_check_acknowledged")}</span>
                          </span>
                        `
                      : nothing
                  }
                </div>
              `
            : nothing
        }
        ${showCheckCallout ? this._renderCheckCallout(item, data) : nothing}
        ${
          showHeatingTip
            ? html`
                <div class="fm-season-tip">
                  <ha-icon icon="mdi:weather-sunset" aria-hidden="true"></ha-icon>
                  <span>${this._t("filter_heating_season_hint")}</span>
                </div>
              `
            : nothing
        }
        ${this._renderRowHistory(item, data, rowIndex, lang)}
      </div>
    `;
  }

  private _renderReferenceFilterItem(flt: FilterReferenceItemPayload): TemplateResult {
    const positionLabel = this._t(_POSITION_I18N[flt.position]);
    const noteLabel = this._t(_NOTE_I18N[flt.note_key]);
    const discColor =
      flt.end_disc_color === "turquoise" || flt.end_disc_color === "yellow"
        ? flt.end_disc_color
        : null;
    const discLabel =
      discColor === "turquoise"
        ? this._t("guide_disc_turquoise")
        : discColor === "yellow"
          ? this._t("guide_disc_yellow")
          : "";

    return html`
      <li class="fm-ref-filter-item">
        <div class="fm-ref-filter-head">
          <span class="fm-article-code">${flt.article_number}</span>
          <span class="fm-ref-filter-type">${flt.filter_type}</span>
          <span class="fm-ref-filter-class">${flt.filter_class}</span>
          <span class="fm-ref-tag">${positionLabel}</span>
          <span class=${flt.standard ? "fm-ref-badge is-standard" : "fm-ref-badge"}>
            ${flt.standard ? this._t("guide_standard_badge") : this._t("guide_optional_badge")}
          </span>
          ${
            discColor
              ? html`
                  <span class="fm-disc-indicator">
                    <span class="fm-disc-dot is-${discColor}" aria-hidden="true"></span>
                    <span>${discLabel}</span>
                  </span>
                `
              : nothing
          }
        </div>
        <span class="fm-ref-filter-note">${noteLabel}</span>
      </li>
    `;
  }

  private _renderSeriesGuide(guide: FilterReferenceGuidePayload): TemplateResult {
    return html`
      <div class="fm-guide-section">
        <div class="fm-guide-subheading">
          ${this._t("guide_filters_heading", { series: guide.series_label })}
        </div>
        <ul class="fm-guide-bullets">
          ${guide.flaps_block_when_powered ? html`<li>${this._t("guide_safety_flaps_s")}</li>` : nothing}
          <li>
            ${this._t(guide.heat_exchanger_vacuum_allowed ? "guide_plan_a_ii" : "guide_plan_a_s")}
          </li>
          ${
            guide.legacy_soiling_monitor_possible
              ? html`<li>${this._t("guide_legacy_soiling_s")}</li>`
              : nothing
          }
        </ul>
        <ul class="fm-ref-filter-list">
          ${guide.filters.map((flt) => this._renderReferenceFilterItem(flt))}
        </ul>
      </div>
    `;
  }

  private _renderReferenceGuideFooter(
    guides: readonly FilterReferenceGuidePayload[],
  ): TemplateResult | typeof nothing {
    if (guides.length === 0) return nothing;
    return html`
      <details class="fm-guide-disclosure">
        <summary class="fm-guide-summary">
          <span class="fm-guide-summary-start">
            <ha-icon
              class="fm-guide-icon"
              icon="mdi:book-open-variant-outline"
              aria-hidden="true"
            ></ha-icon>
            <span>${this._t("guide_toggle_title")}</span>
          </span>
        </summary>
        <div class="fm-guide-body">
          <div class="fm-guide-section">
            <div class="fm-guide-subheading">${this._t("guide_intervals_heading")}</div>
            <ul class="fm-guide-bullets">
              <li>${this._t("guide_interval_din")}</li>
              <li>${this._t("guide_interval_max")}</li>
              <li>${this._t("guide_interval_both")}</li>
              <li>${this._t("guide_no_cleaning")}</li>
              <li>${this._t("guide_safety_mains")}</li>
            </ul>
          </div>
          ${guides.map((guide) => this._renderSeriesGuide(guide))}
        </div>
      </details>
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
    const actionErrorContent = this._actionError
      ? renderDismissibleErrorBox(
          this._actionError,
          this._common("close"),
          () => {
            this._actionError = null;
          },
          null,
        )
      : nothing;

    return html`
      <ha-card>
        ${this._renderHeader(summary)}
        ${renderPostLoadErrorBanner(
          error,
          this._common("retry"),
          this._widget.retry,
          "fm-post-error",
        )}
        ${renderLiveRegion({
          content: actionErrorContent,
          role: "alert",
          politeness: "assertive",
          extraClass: "fm-action-error",
        })}
        <div class="mv-sr-only" role="status" aria-live="polite" aria-atomic="true">
          ${this._statusAnnouncement}
        </div>
        <div class="fm-filter-list" role="list">
          ${resolvedData.filters.map((item, idx) =>
            this._renderFilterRow(item, resolvedData, idx, nowMs, showProfile),
          )}
        </div>
        ${this._renderReferenceGuideFooter(resolvedData.reference_guides)}
      </ha-card>
    `;
  }
}
